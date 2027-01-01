import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { and, asc, count, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification } from "web-push";
import { appName, atLeast, CUSTOM_REMINDERS_MAX, DAY_REMINDER_HOUR, iconText, REMINDER_TEXT_MAX, t, tIn, zonedInstant, type EmailKind, type Locale, type Reminder } from "@whispmind/shared";
import { currentTokenScope } from "./api-tokens.js";
import type { Db } from "./db/index.js";
import { pages, pushSubscriptions, reminders, users } from "./db/schema.js";
import { prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import { mayStillEnter } from "./guests.js";
import { HttpError } from "./http.js";
import { noteQuiet, quietEntries } from "./notifications.js";
import { once } from "./once.js";
import { getPageRole, pageReader } from "./permissions.js";
import { rateLimiter } from "./rate-limiter.js";
import type { Writers } from "./writers.js";

interface Found {
  mentionId: string;
  userId: string;
  date: string;
  remindAt: Date;
  text: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
/** Ids of the reminders people add themselves start with this; a date in a page can't take one. */
export const CUSTOM_PREFIX = "custom:";

/** The line of text a date is in, without the dates themselves (shown apart). */
const lineText = (block: ProseMirrorNode) =>
  prosemirrorToText({ ...block, content: (block.content ?? []).filter((c) => c.type !== "dateMention") })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, REMINDER_TEXT_MAX);

/** Dates with a reminder in a page's content, with the line of text each one is in. */
export function findReminders(content: ProseMirrorNode | null | undefined): Found[] {
  const out: Found[] = [];
  const textOf = once(lineText);
  const walk = (node: ProseMirrorNode, block: ProseMirrorNode) => {
    if (node.type === "dateMention") {
      const a = node.attrs ?? {};
      const remindAt = typeof a.remindAt === "string" ? new Date(a.remindAt) : null;
      if (
        typeof a.id === "string" &&
        a.id &&
        !a.id.startsWith(CUSTOM_PREFIX) &&
        typeof a.remindUser === "string" &&
        a.remindUser &&
        typeof a.date === "string" &&
        DATE.test(a.date) &&
        remindAt &&
        !isNaN(+remindAt)
      )
        out.push({ mentionId: a.id, userId: a.remindUser, date: a.date, remindAt, text: textOf(block) });
      return;
    }
    const inline = node.content?.some((c) => c.type === "text" || c.type === "dateMention");
    for (const c of node.content ?? []) walk(c, inline ? node : c);
  };
  if (content) walk(content, content);
  return out;
}

/**
 * Brings the reminders of a page's dates in line with its content: new dates get one, changed dates start again
 * (a "Later" ends with them), removed ones go. Pages used as templates have none, nor do dates set by somebody whose
 * account is gone: the date stays in the page. The reminders people added themselves about the page are left alone.
 * Nobody sets one for somebody else (`writers`); one that is there stays its person's, whoever moves its line or its day.
 * With null, the names in the content are believed.
 */
export function syncReminders(db: Db, pageId: string, content: ProseMirrorNode | null | undefined, writers: Writers | null) {
  const page = db.select({ template: pages.template }).from(pages).where(eq(pages.id, pageId)).get();
  const accounts = new Map<string, boolean>();
  const hasAccount = (id: string) => {
    if (!accounts.has(id)) accounts.set(id, !!db.select({ id: users.id }).from(users).where(eq(users.id, id)).get());
    return accounts.get(id);
  };
  const found = page && !page.template ? findReminders(content).filter((f) => hasAccount(f.userId)) : [];
  const existing = new Map(
    db
      .select()
      .from(reminders)
      .where(and(eq(reminders.pageId, pageId), eq(reminders.source, "mention")))
      .all()
      .map((r) => [r.mentionId, r]),
  );
  if (!found.length && !existing.size) return;
  db.transaction((tx) => {
    const seen = new Set<string>();
    for (const f of found) {
      // A date copied and pasted keeps its id: the first one counts.
      if (seen.has(f.mentionId)) continue;
      const old = existing.get(f.mentionId);
      if (writers && old?.userId !== f.userId && !writers.remindsSelf(f.mentionId, f.userId)) continue;
      seen.add(f.mentionId);
      if (!old) {
        tx.insert(reminders)
          .values({ id: randomUUID(), pageId, source: "mention", ...f })
          .run();
      } else if (old.remindAt.getTime() !== f.remindAt.getTime() || old.userId !== f.userId) {
        // It counts as set now: moved to a time long past, it was not missed (see the late summary).
        tx.update(reminders)
          .set({ ...f, notifiedAt: null, dismissedAt: null, snoozedUntil: null, createdAt: new Date() })
          .where(eq(reminders.id, old.id))
          .run();
      } else if (old.text !== f.text || old.date !== f.date) {
        tx.update(reminders).set({ text: f.text, date: f.date }).where(eq(reminders.id, old.id)).run();
      }
    }
    const gone = [...existing.values()].filter((r) => !seen.has(r.mentionId)).map((r) => r.id);
    // One value for all ids: more dates can go at once than a statement takes values.
    if (gone.length) tx.delete(reminders).where(sql`${reminders.id} IN (SELECT value FROM json_each(${JSON.stringify(gone)}))`).run();
  });
}

type ReminderRow = typeof reminders.$inferSelect;

/** The new reminders that an app or agent sets in a minute, at most: those that people add themselves have the same limit, on their route. */
export const AGENT_REMINDERS = 30;
const agentReminders = rateLimiter(AGENT_REMINDERS);

/**
 * Refuses a person's new reminder when they have as many open ones as there may be. Of a token's (`fresh` of them, and `more` than there were), those
 * on dates in pages that are still to come count as well, and so many a minute are taken: it could write any number of dates otherwise.
 */
export function limitReminders(db: Db, userId: string, fresh = 1, more = fresh) {
  if (fresh <= 0) return;
  const scope = currentTokenScope();
  const added = eq(reminders.source, "custom");
  const counted = scope ? or(added, gt(reminders.remindAt, new Date())) : added;
  const open = db
    .select({ n: count() })
    .from(reminders)
    .where(and(eq(reminders.userId, userId), counted, isNull(reminders.dismissedAt)))
    .get()!.n;
  if (open + more > CUSTOM_REMINDERS_MAX) throw new HttpError(409, "too_many_reminders", t("reminders.tooMany", { count: CUSTOM_REMINDERS_MAX }));
  if (scope && agentReminders(scope.tokenId, undefined, fresh) !== true) throw new HttpError(429, "too_many_requests", t("error.tooManyRequests"), { remindersPerMinute: AGENT_REMINDERS });
}

/** The same for what a token writes into a page, in place of the blocks `before`: a reminder that was there for the same time is no new one. */
export function limitRemindersIn(db: Db, userId: string, blocks: readonly ProseMirrorNode[] | undefined, before: readonly ProseMirrorNode[] = []) {
  if (!currentTokenScope()) return;
  const [now, was] = [blocks ?? [], before].map((content) => findReminders({ type: "doc", content: [...content] }).filter((r) => r.userId === userId)) as [Found[], Found[]];
  const there = new Map<number, number>();
  for (const { remindAt } of was) there.set(remindAt.getTime(), (there.get(remindAt.getTime()) ?? 0) + 1);
  const fresh = now.filter(({ remindAt }) => {
    const left = there.get(remindAt.getTime()) ?? 0;
    there.set(remindAt.getTime(), left - 1);
    return left <= 0;
  });
  limitReminders(db, userId, fresh.length, now.length - was.length);
}

/** The moment of a day, or of a day and a time, on the clock of a zone. A day alone is at the hour of the app's own reminders. */
export function remindsAt(date: string, zone: string): Date {
  const [y, m, d, hh = DAY_REMINDER_HOUR, mm = 0] = date.split(/[-T:]/).map(Number) as [number, number, number, number?, number?];
  return zonedInstant(y, m, d, hh, mm, zone);
}

/** When a reminder goes off: its time, or the end of its "Later" when that is after. */
export const goesOffAt = (r: Pick<ReminderRow, "remindAt" | "snoozedUntil">): number =>
  Math.max(r.remindAt.getTime(), r.snoozedUntil?.getTime() ?? 0);

/** The same of a reminder as its user sees it. */
export const goesOff = (r: Pick<Reminder, "remindAt" | "snoozedUntil">): number => Math.max(Date.parse(r.remindAt), Date.parse(r.snoozedUntil ?? r.remindAt));

/** Reminders to send at this time: neither sent nor done (the partial index reminders_pending_idx), and not put off. */
const pendingAt = (now: Date) =>
  and(
    lte(reminders.remindAt, now),
    isNull(reminders.notifiedAt),
    isNull(reminders.dismissedAt),
    or(isNull(reminders.snoozedUntil), lte(reminders.snoozedUntil, now)),
  );

/** A reminder as its user sees it. */
export function reminderOut(r: ReminderRow, page: { title: string; icon: string | null }, now = new Date()): Reminder {
  return {
    id: r.id,
    pageId: r.pageId,
    pageTitle: page.title,
    pageIcon: page.icon,
    date: r.date,
    remindAt: r.remindAt.toISOString(),
    text: r.text,
    source: r.source,
    snoozedUntil: r.snoozedUntil?.toISOString() ?? null,
    due: goesOffAt(r) <= now.getTime(),
  };
}

/** What a reminder says on a device, and what it opens there. */
export const reminderNotice = (r: ReminderRow, page: { title: string; icon: string | null }) => ({
  title: `${iconText(page.icon)}${page.title || appName()}`,
  // A note made for the reminder has its text as title: the date says more.
  body: r.text && r.text !== page.title ? r.text : r.date.replace("T", " "),
  url: `/page/${r.pageId}`,
});

/** Whether a reminder went off while its person might not use the server (tick), by the notes of `quietEntries`. Put off or moved since, it goes off again. */
export const wentQuietly = (r: Pick<ReminderRow, "id" | "notifiedAt">, quiet: ReadonlySet<string>): boolean => !!r.notifiedAt && quiet.has(r.id);

/** A user's reminders still to deal with, on pages they can still open (of one space, if one is given), soonest first. */
export function listReminders(db: Db, userId: string, now = new Date(), workspaceId?: string): Reminder[] {
  const reader = pageReader(db, userId);
  const quiet = quietEntries(db);
  return db
    .select({ r: reminders, title: pages.title, icon: pages.icon })
    .from(reminders)
    .innerJoin(pages, eq(pages.id, reminders.pageId))
    .where(and(eq(reminders.userId, userId), isNull(reminders.dismissedAt), workspaceId ? eq(pages.workspaceId, workspaceId) : undefined))
    .all()
    .filter(({ r }) => atLeast(reader.role(r.pageId), "viewer"))
    .sort((a, b) => goesOffAt(a.r) - goesOffAt(b.r))
    .map(({ r, title, icon }) => ({ ...reminderOut(r, { title, icon }, now), ...(wentQuietly(r, quiet) ? { quiet: true as const } : {}) }));
}

/** The server's keys for Web Push, made on first use and kept in the data folder. */
export function vapidKeys(dataDir: string): { publicKey: string; privateKey: string } {
  const file = path.join(dataDir, "vapid.json");
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    const keys = generateVAPIDKeys();
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
    return keys;
  }
}

/**
 * Reminders more than this late when first seen are not sent one by one. Those that were missed (the server was
 * stopped, or its clock was wrong) are named in one notification per person; those set on a time already long past
 * are only listed.
 */
const TOO_LATE = 24 * 3600_000;
/** Reminders a late summary names; it counts all of them. */
const LATE_NAMED = 3;
/** Tag of the late summary: a newer one replaces it on the device. */
const LATE_TAG = "late-reminders";
/**
 * A tick whose time is this far behind the newest reminder sent doesn't trust its clock: it went back, as on a board
 * without a clock battery that starts with an old time until it reaches a time server.
 */
const CLOCK_SLACK = 10 * 60_000;
/**
 * Reminders wait for the clock this long at most (on the process's own steady clock): past that, the stored time was
 * the wrong one (sent while the clock was ahead), and it is set back to the clock's time so the next start doesn't wait.
 */
const CLOCK_DOUBT_MAX = 30 * 60_000;
/** A push a device didn't take is tried again this long after the first failure, then dropped. */
const RETRY_AFTER = [60_000, 4 * 60_000, 10 * 60_000] as const;
/** Pushes waiting to be tried again; past this many, the oldest is dropped. */
const RETRIES_MAX = 100;

export type PushSender = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<unknown>;

interface Retry {
  userId: string;
  endpoint: string;
  body: string;
  /** Tries made again so far. */
  tries: number;
  first: number;
  at: number;
}

/**
 * Background job that sends reminders as they fall due to every device of their user that accepted notifications.
 * The app also shows them itself while it is open.
 */
export function createNotifier(
  db: Db,
  opts: {
    dataDir: string;
    appUrl: string;
    log: { warn: (o: unknown, msg: string) => void };
    send?: PushSender;
    /** Also e-mails the notification, when it has a kind (in the background). */
    email?: (userId: string, kind: EmailKind, payload: { title: string; body: string; url: string }) => void;
  },
) {
  let send = opts.send;
  const sender = (): PushSender => {
    if (send) return send;
    const keys = vapidKeys(opts.dataDir);
    // Push services want a way to reach the server's owner: its https address, or a placeholder address.
    const subject = opts.appUrl.startsWith("https://") ? opts.appUrl : `mailto:whispmind@${new URL(opts.appUrl).hostname || "localhost"}`;
    return (send = (sub, payload) => sendNotification(sub, payload, { vapidDetails: { subject, ...keys }, TTL: 3600 }));
  };

  /** Sends to one device. A device that is gone (unsubscribed, browser reset) is forgotten. */
  async function deliver(s: typeof pushSubscriptions.$inferSelect, body: string): Promise<"sent" | "gone" | "failed"> {
    try {
      await sender()({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body);
      return "sent";
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, s.endpoint)).run();
        return "gone";
      }
      opts.log.warn({ err }, "Couldn't send a notification");
      return "failed";
    }
  }

  /**
   * A device of this user, as it is now: another one may have taken long, and this one been signed out meanwhile. None while
   * the user may not use the server: a guest's sign-ins let nobody in while guests are off, and are kept for when they are not.
   */
  function deviceNow(userId: string, endpoint: string) {
    const found = db
      .select({ device: pushSubscriptions, role: users.role, disabled: users.disabled })
      .from(pushSubscriptions)
      .innerJoin(users, eq(users.id, pushSubscriptions.userId))
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)))
      .get();
    return mayStillEnter(db, found) ? found.device : undefined;
  }

  // Pushes a device didn't take, by device and notification (a newer one with the same tag takes the place).
  const retries = new Map<string, Retry>();

  /**
   * Sends a notification to every device of a user, and e-mails it when it has a kind. A device that fails is tried
   * again on later ticks, that device alone: the e-mail is never sent twice.
   */
  async function push(userId: string, payload: { title: string; body: string; url: string; tag: string }, kind?: EmailKind) {
    if (kind) opts.email?.(userId, kind, payload);
    const body = JSON.stringify(payload);
    for (const { endpoint } of db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).all()) {
      const s = deviceNow(userId, endpoint);
      if (!s || (await deliver(s, body)) !== "failed") continue;
      const key = `${s.endpoint}\n${payload.tag}`;
      retries.delete(key);
      if (retries.size >= RETRIES_MAX) retries.delete(retries.keys().next().value!);
      const now = Date.now();
      retries.set(key, { userId, endpoint: s.endpoint, body, tries: 0, first: now, at: now + RETRY_AFTER[0] });
    }
  }

  /** Tries again the pushes whose time has come, to the same device of the same user only. */
  async function retryFailed(now: number) {
    for (const [key, r] of [...retries]) {
      if (r.at > now || retries.get(key) !== r) continue;
      retries.delete(key);
      const s = deviceNow(r.userId, r.endpoint);
      if (!s || (await deliver(s, r.body)) !== "failed") continue;
      const tries = r.tries + 1;
      // Not if the same notification failed anew meanwhile (that one starts its own tries).
      if (tries < RETRY_AFTER.length && !retries.has(key)) retries.set(key, { ...r, tries, at: r.first + RETRY_AFTER[tries]! });
    }
  }

  // The newest time a reminder was sent at: read once, then kept up to date by the ticks.
  let newest: number | null | undefined;
  // When the clock was first found behind, on the steady clock; null while it is trusted.
  let doubtSince: number | null = null;
  /** Whether this tick's time is too far behind the newest reminder sent to be trusted (logged once each time). */
  function clockBehind(now: Date): boolean {
    if (newest === undefined)
      newest =
        db
          .select({ at: sql<number | null>`max(${reminders.notifiedAt})` })
          .from(reminders)
          .get()?.at ?? null;
    if (newest === null || now.getTime() >= newest - CLOCK_SLACK) {
      doubtSince = null;
      return false;
    }
    const steady = performance.now();
    if (doubtSince === null) {
      doubtSince = steady;
      opts.log.warn(
        { now: now.toISOString(), newest: new Date(newest).toISOString() },
        "The clock is behind the last reminder sent: reminders wait until it is right (30 minutes at most)",
      );
    }
    if (steady - doubtSince < CLOCK_DOUBT_MAX) return true;
    // The times stored are the wrong ones: without this, every start would wait half an hour again.
    db.update(reminders).set({ notifiedAt: now }).where(gt(reminders.notifiedAt, now)).run();
    opts.log.warn(
      { now: now.toISOString(), newest: new Date(newest).toISOString() },
      "The clock stayed behind the last reminder sent for 30 minutes: reminders go on, and the later times stored are set to now",
    );
    newest = now.getTime();
    doubtSince = null;
    return false;
  }

  /** One notification for the reminders a person missed, naming the first ones. */
  async function pushMissed(userId: string, labels: string[]) {
    const user = db.select({ locale: users.locale }).from(users).where(eq(users.id, userId)).get();
    if (!user) return;
    const locale = user.locale as Locale;
    const named = labels.slice(0, LATE_NAMED).join(" · ");
    await push(
      userId,
      {
        title: tIn(locale, "reminders.missedPush", { count: labels.length }),
        body: labels.length > LATE_NAMED ? `${named} …` : named,
        url: "/reminders",
        tag: LATE_TAG,
      },
      "reminders",
    );
  }

  let running = false;
  async function tick(now = new Date()) {
    if (running) return;
    running = true;
    try {
      if (clockBehind(now)) return;
      const due = db
        .select({ id: reminders.id, title: pages.title, icon: pages.icon })
        .from(reminders)
        .innerJoin(pages, eq(pages.id, reminders.pageId))
        .where(pendingAt(now))
        .orderBy(asc(reminders.remindAt))
        .all();
      const missed = new Map<string, string[]>();
      for (const { id, title, icon } of due) {
        // Each one is taken anew, as it is now: while an earlier push waits on the network, this one may have been
        // put off, done, moved to another time or deleted. Then it is left as it is.
        const r = db
          .update(reminders)
          .set({ notifiedAt: now })
          .where(and(eq(reminders.id, id), pendingAt(now)))
          .returning()
          .get();
        if (!r) continue;
        newest = Math.max(newest ?? 0, now.getTime());
        if (!atLeast(getPageRole(db, r.userId, r.pageId), "viewer")) continue;
        const user = db.select({ role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, r.userId)).get();
        const here = mayStillEnter(db, user);
        // What goes off while its person may not use the server is only listed: no summary brings it later, nor a device that
        // asks by itself (device-notices.ts).
        noteQuiet(db, r.id, !here, now);
        if (!here) continue;
        const at = goesOffAt(r);
        if (now.getTime() - at > TOO_LATE) {
          // Missed if it was set before its time (createdAt moves when its time changes); one set on a time already
          // long past is only listed.
          if (r.createdAt.getTime() <= at) {
            const labels = missed.get(r.userId) ?? [];
            labels.push(r.text || title || r.date.replace("T", " "));
            missed.set(r.userId, labels);
          }
          continue;
        }
        await push(r.userId, { ...reminderNotice(r, { title, icon }), tag: r.id }, "reminders");
      }
      for (const [userId, labels] of missed) await pushMissed(userId, labels);
      await retryFailed(now.getTime());
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => void tick().catch((err) => opts.log.warn({ err }, "Couldn't send reminders")), 30_000);
  timer.unref();
  return {
    publicKey: () => vapidKeys(opts.dataDir).publicKey,
    tick,
    push,
    stop: () => clearInterval(timer),
  };
}

export type Notifier = ReturnType<typeof createNotifier>;

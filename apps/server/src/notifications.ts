import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, asc, count, eq, gte, inArray, isNotNull, isNull, lt, ne, type SQL } from "drizzle-orm";
import { atLeast, iconText, tIn, type Locale, type NoticeKind } from "@whispmind/shared";
import type { Db, DbLike } from "./db/index.js";
import { automationNotices, pageMentions, pages, syncState, users } from "./db/schema.js";
import { mayStillEnter } from "./guests.js";
import { getPageRole } from "./permissions.js";

/**
 * Notices about a page in the notification feed: what an automation or a button tells someone, or what Whispmind tells
 * them itself. They are kept beside the mentions in pages (`page_mentions`, with a kind other than "mention"), so the
 * feed, its read state and its badge work for them as they do for mentions, and each goes out by Web Push and, unless
 * turned off, by e-mail ("notifications"). What a routine tells about no page, that it failed or was paused for example,
 * is kept in a table of its own by the same rules (routine-notices.ts).
 */

/** Read notices older than this many days go. */
export const NOTICE_KEEP_DAYS = 90;
/** At most this many notices are kept per user in each of the two tables: the newest. Mentions are not counted and never go. */
export const NOTICE_LIMIT = 500;
export const NOTICE_TITLE_MAX = 200;
export const NOTICE_BODY_MAX = 1000;

/**
 * "<source>:<id>", on one line. The ids the editor and the server give mentions are UUIDs, without a colon, so a
 * notice never takes the place of a mention.
 */
const KEY = /^[A-Za-z][\w-]*:.{1,200}$/;

/** Refuses a key that could be taken for something else: a mistake in the code, never something a person wrote. */
export function checkNoticeKey(key: string) {
  if (!KEY.test(key)) throw new Error(`Not a notice key: ${key}`);
}

/** Text written for the recipient, in their language when it is a function. */
export type NoticeText = string | ((locale: Locale) => string);

export interface Notice {
  /** Who is told. */
  userId: string;
  /** The page or row the notice is about; the entry opens it. */
  pageId: string;
  /**
   * Names the notice for this page and user: a newer notice with the same key replaces the older one, which comes back
   * unread at the top of the feed instead of piling up. "<source>:<id>", e.g. `automation:<id>` or `button:<id>`.
   */
  key: string;
  kind: NoticeKind;
  /** One line, at most NOTICE_TITLE_MAX characters (longer is cut). Empty: the page's name. */
  title: NoticeText;
  /** At most NOTICE_BODY_MAX characters (longer is cut); line breaks are kept. */
  body?: NoticeText;
  /** The person whose change led to the notice, if any; shown in the feed. The recipient is told even when it is them. */
  actorId?: string | null;
  /** Only the entry in the feed: nothing is sent to the person's devices or by e-mail. */
  quiet?: boolean;
  /**
   * Adds up: while the notice that this one would replace is unread, and from this time or later, what it said stays below the new text.
   * Left out: the new one takes its place.
   */
  since?: Date;
  /** With `since`: words that count what was done now ("3 new rows in Ideas"). Said before as well, they are said twice: it was done twice. */
  counted?: string;
}

/**
 * A title on one line. A no-break space stays one, also in the place of the white space around it: French puts one inside
 * its guillemets, and a title must not break there.
 */
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\s]+/g, (run) => /[\u00a0\u202f]/.exec(run)?.[0] ?? " ").trim();
const paragraphs = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .trim();

/** A notice's heading and text for someone who reads `locale`, as they are kept: plain text, cut to their greatest length. */
export function noticeTexts(notice: { title: NoticeText; body?: NoticeText }, locale: Locale): { title: string; body: string } {
  const text = (v: NoticeText | undefined) => (typeof v === "function" ? v(locale) : (v ?? ""));
  return { title: oneLine(text(notice.title)).slice(0, NOTICE_TITLE_MAX), body: paragraphs(text(notice.body)).slice(0, NOTICE_BODY_MAX) };
}

/**
 * The text of a notice with that of the one before it below, line by line: what the new one says too is left out there, and so are empty
 * lines. It is cut at the end of a line where it would get too long, and ends with "…" then. A heading that was another one is a line too.
 */
function addedUp(now: { title: string; body: string }, before: { title: string; body: string }, counted = ""): string {
  const again = (line: string) => !!counted && line.includes(counted);
  const said = new Set([now.title, ...now.body.split("\n")].map((line) => line.trim()).filter((line) => !again(line)));
  const lines = [before.title, ...before.body.split("\n")].filter((line) => line.trim() && !said.has(line.trim()));
  const whole = [...(now.body ? [now.body] : []), ...lines].join("\n");
  if (whole.length <= NOTICE_BODY_MAX) return whole;
  let text = now.body;
  for (const line of lines) {
    const next = text ? `${text}\n${line}` : line;
    // With room for the sign that says that there was more.
    if (next.length > NOTICE_BODY_MAX - 2) break;
    text = next;
  }
  return text.length <= NOTICE_BODY_MAX - 2 ? (text ? `${text}\n…` : "…") : text;
}

const HOUR = 3600_000;

/** How long an unread entry of the feed is news for a device that asks for them (device-notices.ts). */
export const NEWS_DAYS = 7;
/**
 * Which entries of the feed were sent quietly, for as long as they could be news: a device that asks by itself what is new
 * must not show them. Noted beside the sync's own state, which has a place for such notes, one row for each entry.
 */
const QUIET = "quiet:";
const quietNotes = and(gte(syncState.key, QUIET), lt(syncState.key, "quiet;"))!;

/** Notes whether an entry of the feed was sent quietly: a newer notice in its place may not be. */
export function noteQuiet(db: DbLike, id: string, quiet: boolean, now: Date) {
  db.delete(syncState).where(eq(syncState.key, QUIET + id)).run();
  if (!quiet) return;
  const old = new Date(now.getTime() - NEWS_DAYS * 24 * HOUR).toISOString();
  db.delete(syncState).where(and(quietNotes, lt(syncState.value, old))).run();
  db.insert(syncState).values({ key: QUIET + id, value: now.toISOString() }).run();
}

/** The entries of the feed that were sent quietly of late. */
export const quietEntries = (db: DbLike): Set<string> =>
  new Set(
    db
      .select({ key: syncState.key })
      .from(syncState)
      .where(quietNotes)
      .all()
      .map((r) => r.key.slice(QUIET.length)),
  );

/**
 * When each person was told something by an automation, a button or the engine over the past hour, per server (by its
 * database: routes get their own Fastify instance), to hold back more than NOTIFY_PER_HOUR. Kept in memory: a restart
 * forgets it.
 */
const toldAt = new WeakMap<Db, Map<string, number[]>>();

/** The times this person was told something in the past hour (the older ones are forgotten). */
export function toldLately(app: FastifyInstance, userId: string, now: number): number[] {
  let byUser = toldAt.get(app.db);
  if (!byUser) toldAt.set(app.db, (byUser = new Map()));
  const recent = (byUser.get(userId) ?? []).filter((at) => now - at < HOUR);
  if (recent.length) byUser.set(userId, recent);
  else byUser.delete(userId);
  return recent;
}

/** Counts a notice this person was given. */
export function countTold(app: FastifyInstance, userId: string, now: number) {
  let byUser = toldAt.get(app.db);
  if (!byUser) toldAt.set(app.db, (byUser = new Map()));
  byUser.set(userId, [...(byUser.get(userId) ?? []), now]);
  // Forgets those told nothing for an hour, so the map stays as small as the number of people told lately.
  if (byUser.size > 1000) for (const [id, times] of byUser) if (!times.some((at) => now - at < HOUR)) byUser.delete(id);
}

/**
 * Adds a notice to someone's feed and, unless it is `quiet`, sends it to their devices and, unless they turned it off, by
 * e-mail. Nothing is written, and null is returned, when the recipient is unknown, may not use the server now (guests.ts) or
 * can't read the page (in the trash, the page can't be read). Returns the id of the entry, the same one when it replaced an
 * older notice.
 */
export async function addNotification(app: FastifyInstance, notice: Notice): Promise<string | null> {
  const { db } = app;
  checkNoticeKey(notice.key);
  const target = db.select({ locale: users.locale, role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, notice.userId)).get();
  if (!mayStillEnter(db, target) || !atLeast(getPageRole(db, notice.userId, notice.pageId), "viewer")) return null;
  const page = db.select({ title: pages.title, icon: pages.icon }).from(pages).where(eq(pages.id, notice.pageId)).get();
  if (!page) return null;
  const locale = target.locale as Locale;
  const where = `${iconText(page.icon)}${page.title || tIn(locale, "common.untitled")}`;
  const texts = noticeTexts(notice, locale);
  const title = texts.title || where.slice(0, NOTICE_TITLE_MAX);
  let { body } = texts;
  const actorId = notice.actorId && db.select({ id: users.id }).from(users).where(eq(users.id, notice.actorId)).get() ? notice.actorId : null;
  const now = new Date();
  const id = db.transaction((tx) => {
    const { since } = notice;
    const before =
      since &&
      tx
        .select({ title: pageMentions.title, body: pageMentions.excerpt })
        .from(pageMentions)
        .where(
          and(
            eq(pageMentions.pageId, notice.pageId),
            eq(pageMentions.mentionId, notice.key),
            eq(pageMentions.userId, notice.userId),
            isNull(pageMentions.readAt),
            gte(pageMentions.createdAt, since),
          ),
        )
        .get();
    if (before) body = addedUp({ title, body }, { title: before.title ?? "", body: before.body ?? "" }, notice.counted);
    const fields = { kind: notice.kind, title, excerpt: body, actorId, readAt: null, createdAt: now };
    const row = tx
      .insert(pageMentions)
      .values({ id: randomUUID(), pageId: notice.pageId, mentionId: notice.key, userId: notice.userId, ...fields })
      .onConflictDoUpdate({ target: [pageMentions.pageId, pageMentions.mentionId, pageMentions.userId], set: fields })
      .returning({ id: pageMentions.id })
      .get();
    noteQuiet(tx, row.id, notice.quiet === true, now);
    pruneNotices(tx, notice.userId, now);
    return row.id;
  });
  if (notice.quiet) return id;
  // The id as the tag: on a device, a replaced notice takes the place of the older one too.
  await app.notifier.push(
    notice.userId,
    { title, body: body ? `${body}\n${where}` : where, url: `/page/${notice.pageId}`, tag: id },
    "notifications",
  );
  return id;
}

/**
 * Drops the user's read notices older than NOTICE_KEEP_DAYS, then the oldest beyond NOTICE_LIMIT: those about pages, and
 * those of routines about no page. Mentions stay.
 */
export function pruneNotices(db: DbLike, userId: string, now = new Date()) {
  pruneTable(db, pageMentions, and(eq(pageMentions.userId, userId), ne(pageMentions.kind, "mention"))!, now);
  pruneTable(db, automationNotices, eq(automationNotices.userId, userId), now);
}

function pruneTable(db: DbLike, table: typeof pageMentions | typeof automationNotices, notices: SQL, now: Date) {
  const old = new Date(now.getTime() - NOTICE_KEEP_DAYS * 24 * HOUR);
  db.delete(table)
    .where(and(notices, isNotNull(table.readAt), lt(table.createdAt, old)))
    .run();
  const total = db.select({ n: count() }).from(table).where(notices).get()?.n ?? 0;
  if (total <= NOTICE_LIMIT) return;
  const extra = db
    .select({ id: table.id })
    .from(table)
    .where(notices)
    .orderBy(asc(table.createdAt), asc(table.id))
    .limit(total - NOTICE_LIMIT)
    .all()
    .map((r) => r.id);
  for (let i = 0; i < extra.length; i += 500) db.delete(table).where(inArray(table.id, extra.slice(i, i + 500))).run();
}

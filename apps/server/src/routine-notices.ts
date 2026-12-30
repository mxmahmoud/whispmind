import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { NOTIFY_PER_HOUR, tIn, type CommentNotification, type Locale, type NoticeKind, type UserRole } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { automationNotices, automations, users } from "./db/schema.js";
import { isGuest, mayStillEnter } from "./guests.js";
import { checkNoticeKey, countTold, noteQuiet, noticeTexts, NOTICE_TITLE_MAX, pruneNotices, toldLately, type NoticeText } from "./notifications.js";

/**
 * What a routine tells someone about no page: the engine's own notices to its owner (it failed, it was paused), and the
 * notify steps of a personal routine, which has no database to lead to. They have a table of their own
 * (`automation_notices`) and stand in the notification feed beside the notices about pages (notifications.ts).
 *
 * Who it is for decides what it says of the routine. Its owner finds the routine's name and the way to its history. Anyone
 * else was chosen by name by the owner of a personal routine, which nobody but its owner may know anything of: they get
 * the text and who sent it. Nothing stores which of the two a notice is; it follows from who owns the routine now.
 */

export interface RoutineNotice {
  automationId: string;
  /** Who is told. */
  userId: string;
  /**
   * "<what>:<id of the run, or of the routine>", e.g. `failed:<run id>` or `paused:<routine id>`: a newer notice of the
   * routine with the same key for the same person replaces the older one, unread again.
   */
  key: string;
  /** "system" for the engine's own notices, "automation" for a notify step's. */
  kind: NoticeKind;
  /** One line, at most NOTICE_TITLE_MAX characters (longer is cut). */
  title: NoticeText;
  /** At most NOTICE_BODY_MAX characters (longer is cut); line breaks are kept. */
  body?: NoticeText;
  /** Only the entry in the feed: nothing is sent to the person's devices or by e-mail. Never for the engine's own notices. */
  quiet?: boolean;
}

/** Where a notice leads its routine's owner; one that says that a run failed, to that run, which the history marks. */
const historyOf = (automationId: string, key: string) => {
  const run = key.startsWith("failed:") ? key.slice("failed:".length) : null;
  return `/routines/${automationId}?tab=history${run ? `&run=${encodeURIComponent(run)}` : ""}`;
};
/** The page of the app with the notification feed, where a notice leads anyone else: it says nothing of the routine. */
export const FEED = "/reminders";
/** A guest has no page of routines: those they own are a database's, which lists them. */
const placeOf = ({ automationId, key }: Pick<RoutineNotice, "automationId" | "key">, databaseId: string | null, owner: { role: UserRole }) =>
  !isGuest(owner) ? historyOf(automationId, key) : databaseId ? `/page/${databaseId}` : FEED;

/** The routine a notice is of, with the person it runs as. */
const routineOf = (db: Db, automationId: string) =>
  db
    .select({ name: automations.name, databaseId: automations.databaseId, ownerId: automations.createdBy, owner: users.name })
    .from(automations)
    .innerJoin(users, eq(users.id, automations.createdBy))
    .where(eq(automations.id, automationId))
    .get();

/**
 * Adds a routine's notice to someone's feed and, unless it is `quiet`, sends it to their devices and, unless they turned
 * it off, by e-mail. Nothing is written, and null is returned, when the recipient is unknown or may not use the server now
 * (guests.ts), the routine is gone, or the person was told NOTIFY_PER_HOUR things in the past hour already. Returns the id of
 * the entry, the same one when it replaced an older notice.
 */
export async function addRoutineNotice(app: FastifyInstance, notice: RoutineNotice): Promise<string | null> {
  const { db } = app;
  checkNoticeKey(notice.key);
  const target = db.select({ locale: users.locale, disabled: users.disabled, role: users.role }).from(users).where(eq(users.id, notice.userId)).get();
  const routine = routineOf(db, notice.automationId);
  if (!mayStillEnter(db, target) || !routine) return null;
  const now = new Date();
  if (toldLately(app, notice.userId, now.getTime()).length >= NOTIFY_PER_HOUR) return null;
  const locale = target.locale as Locale;
  const owns = routine.ownerId === notice.userId;
  // What stands under the text on a device, as the page does for a notice about one.
  const from = owns ? routine.name || tIn(locale, "common.untitled") : tIn(locale, "routine.notice.from", { name: routine.owner });
  const texts = noticeTexts(notice, locale);
  const title = texts.title || from.slice(0, NOTICE_TITLE_MAX);
  const { body } = texts;
  const fields = { kind: notice.kind, title, excerpt: body, readAt: null, createdAt: now };
  const id = db.transaction((tx) => {
    const row = tx
      .insert(automationNotices)
      .values({ id: randomUUID(), automationId: notice.automationId, userId: notice.userId, key: notice.key, ...fields })
      .onConflictDoUpdate({ target: [automationNotices.automationId, automationNotices.key, automationNotices.userId], set: fields })
      .returning({ id: automationNotices.id })
      .get();
    noteQuiet(tx, row.id, notice.quiet === true, now);
    pruneNotices(tx, notice.userId, now);
    return row.id;
  });
  // Before it is sent, which takes a moment: another run may be telling the same person meanwhile.
  countTold(app, notice.userId, now.getTime());
  if (notice.quiet) return id;
  await app.notifier.push(
    notice.userId,
    { title, body: body ? `${body}\n${from}` : from, url: owns ? placeOf(notice, routine.databaseId, target) : FEED, tag: id },
    "notifications",
  );
  return id;
}

/** The person's latest notices from routines, as the feed lists them. */
export function listRoutineNotices(db: Db, userId: string): CommentNotification[] {
  return db
    .select({ n: automationNotices, name: automations.name, ownerId: automations.createdBy, owner: users.name })
    .from(automationNotices)
    .innerJoin(automations, eq(automations.id, automationNotices.automationId))
    .innerJoin(users, eq(users.id, automations.createdBy))
    .where(eq(automationNotices.userId, userId))
    .orderBy(desc(automationNotices.createdAt))
    .limit(50)
    .all()
    .map(({ n, name, ownerId, owner }) => ({
      id: n.id,
      kind: n.kind,
      pageId: null,
      link: ownerId === userId ? historyOf(n.automationId, n.key) : null,
      pageTitle: ownerId === userId ? name : "",
      pageIcon: null,
      threadId: null,
      actorName: owner,
      title: n.title,
      excerpt: n.excerpt,
      createdAt: n.createdAt.toISOString(),
      read: !!n.readAt,
    }));
}

/** Marks the person's own notices from routines read: these ones, or all of them. */
export function markRoutineNoticesRead(db: Db, userId: string, ids?: readonly string[]) {
  db.update(automationNotices)
    .set({ readAt: new Date() })
    .where(and(eq(automationNotices.userId, userId), isNull(automationNotices.readAt), ids ? inArray(automationNotices.id, [...ids]) : undefined))
    .run();
}

import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, asc, count, eq, inArray, isNotNull, lt, ne } from "drizzle-orm";
import { atLeast, iconText, tIn, type Locale, type NoticeKind } from "@whispmind/shared";
import type { DbLike } from "./db/index.js";
import { pageMentions, pages, users } from "./db/schema.js";
import { getPageRole } from "./permissions.js";

/**
 * Notices in the notification feed: what an automation or a button tells someone, or what Whispmind tells them itself
 * (an automation paused after repeated errors, for example). They are kept beside the mentions in pages
 * (`page_mentions`, with a kind other than "mention"), so the feed, its read state and its badge work for them as they
 * do for mentions, and each goes out by Web Push and, unless turned off, by e-mail ("notifications").
 */

/** Read notices older than this many days go. */
export const NOTICE_KEEP_DAYS = 90;
/** At most this many notices are kept per user: the newest. Mentions are not counted and never go. */
export const NOTICE_LIMIT = 500;
export const NOTICE_TITLE_MAX = 200;
export const NOTICE_BODY_MAX = 1000;

/**
 * "<source>:<id>", on one line. The ids the editor and the server give mentions are UUIDs, without a colon, so a
 * notice never takes the place of a mention.
 */
const KEY = /^[A-Za-z][\w-]*:.{1,200}$/;

/** Text written for the recipient, in their language when it is a function. */
type Text = string | ((locale: Locale) => string);

export interface Notice {
  /** Who is told. */
  userId: string;
  /** The page or row the notice is about; the entry opens it. */
  pageId: string;
  /**
   * Names the notice for this page and user: a newer notice with the same key replaces the older one, which comes back
   * unread at the top of the feed instead of piling up. "<source>:<id>", e.g. `automation:<id>` or `auto-paused:<id>`.
   */
  key: string;
  kind: NoticeKind;
  /** One line, at most NOTICE_TITLE_MAX characters (longer is cut). Empty: the page's name. */
  title: Text;
  /** At most NOTICE_BODY_MAX characters (longer is cut); line breaks are kept. */
  body?: Text;
  /** The person whose change led to the notice, if any; shown in the feed. The recipient is told even when it is them. */
  actorId?: string | null;
}

const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
const paragraphs = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .trim();

/**
 * Adds a notice to someone's feed and sends it to their devices and, unless they turned it off, by e-mail. Nothing is
 * written, and null is returned, when the recipient is disabled, unknown or can't read the page (in the trash, the
 * page can't be read). Returns the id of the entry, the same one when it replaced an older notice.
 */
export async function addNotification(app: FastifyInstance, notice: Notice): Promise<string | null> {
  const { db } = app;
  if (!KEY.test(notice.key)) throw new Error(`Not a notice key: ${notice.key}`);
  const target = db.select({ locale: users.locale, disabled: users.disabled }).from(users).where(eq(users.id, notice.userId)).get();
  if (!target || target.disabled || !atLeast(getPageRole(db, notice.userId, notice.pageId), "viewer")) return null;
  const page = db.select({ title: pages.title, icon: pages.icon }).from(pages).where(eq(pages.id, notice.pageId)).get();
  if (!page) return null;
  const locale = target.locale as Locale;
  const text = (v: Text | undefined) => (typeof v === "function" ? v(locale) : (v ?? ""));
  const where = `${iconText(page.icon)}${page.title || tIn(locale, "common.untitled")}`;
  const title = oneLine(text(notice.title)).slice(0, NOTICE_TITLE_MAX) || where.slice(0, NOTICE_TITLE_MAX);
  const body = paragraphs(text(notice.body)).slice(0, NOTICE_BODY_MAX);
  const actorId = notice.actorId && db.select({ id: users.id }).from(users).where(eq(users.id, notice.actorId)).get() ? notice.actorId : null;
  const now = new Date();
  const fields = { kind: notice.kind, title, excerpt: body, actorId, readAt: null, createdAt: now };
  const id = db.transaction((tx) => {
    const row = tx
      .insert(pageMentions)
      .values({ id: randomUUID(), pageId: notice.pageId, mentionId: notice.key, userId: notice.userId, ...fields })
      .onConflictDoUpdate({ target: [pageMentions.pageId, pageMentions.mentionId, pageMentions.userId], set: fields })
      .returning({ id: pageMentions.id })
      .get();
    pruneNotices(tx, notice.userId, now);
    return row.id;
  });
  // The id as the tag: on a device, a replaced notice takes the place of the older one too.
  await app.notifier.push(
    notice.userId,
    { title, body: body ? `${body}\n${where}` : where, url: `/page/${notice.pageId}`, tag: id },
    "notifications",
  );
  return id;
}

/** Drops the user's read notices older than NOTICE_KEEP_DAYS, then the oldest beyond NOTICE_LIMIT. Mentions stay. */
export function pruneNotices(db: DbLike, userId: string, now = new Date()) {
  const notices = and(eq(pageMentions.userId, userId), ne(pageMentions.kind, "mention"));
  const old = new Date(now.getTime() - NOTICE_KEEP_DAYS * 24 * 3600_000);
  db.delete(pageMentions)
    .where(and(notices, isNotNull(pageMentions.readAt), lt(pageMentions.createdAt, old)))
    .run();
  const total = db.select({ n: count() }).from(pageMentions).where(notices).get()?.n ?? 0;
  if (total <= NOTICE_LIMIT) return;
  const extra = db
    .select({ id: pageMentions.id })
    .from(pageMentions)
    .where(notices)
    .orderBy(asc(pageMentions.createdAt), asc(pageMentions.id))
    .limit(total - NOTICE_LIMIT)
    .all()
    .map((r) => r.id);
  for (let i = 0; i < extra.length; i += 500) db.delete(pageMentions).where(inArray(pageMentions.id, extra.slice(i, i + 500))).run();
}

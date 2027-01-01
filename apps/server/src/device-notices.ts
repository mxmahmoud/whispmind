import { and, eq, isNull, sql } from "drizzle-orm";
import { atLeast, iconText, tIn, type CommentNotification, type Locale } from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages, reminders, users } from "./db/schema.js";
import { isGuest } from "./guests.js";
import { listPageMentions } from "./mentions.js";
import { NEWS_DAYS, quietEntries } from "./notifications.js";
import { pageReader } from "./permissions.js";
import { goesOffAt, reminderNotice, wentQuietly } from "./reminders.js";
import { FEED, listRoutineNotices } from "./routine-notices.js";
import { listNotifications } from "./routes/comments.js";

/**
 * What a device shows by itself where no push service reaches it: the app for Android asks for this about every quarter of
 * an hour (apps/desktop/android/NoticeKeeper.kt). The texts are those that Web Push brings to the other devices.
 */

const DAY = 86_400_000;
/** Reminders this far ahead come along, so that they are on time without a connection. */
const AHEAD_DAYS = 14;
/** At most this many reminders, the next ones. */
const REMINDERS_MAX = 100;
/** At most this many unread entries of the feed, the newest. */
const NEWS_MAX = 20;

export interface DeviceNotice {
  id: string;
  /** When a reminder goes off, or an entry of the feed was made (ms). The same id with another time is told anew. */
  at: number;
  title: string;
  body: string;
  /** The place in the web app it opens. */
  url: string;
}

export interface DeviceNotices {
  /** Whose they are: a device may have been signed in to another account meanwhile. */
  user: string;
  /** The server's time (ms), by which `news` are dated. */
  now: number;
  /** What is older than this isn't listed, whatever became of it (ms): a device leaves it as it is. */
  remindersFrom: number;
  newsFrom: number;
  /** Those of the past day that are not done, and those of the days ahead, soonest first; without those that went off while the person was kept out. */
  reminders: DeviceNotice[];
  /** Unread mentions, replies and messages of routines and buttons, newest first, without those sent quietly. */
  news: DeviceNotice[];
}

/** An entry of the feed, as the push about it said it. */
function newsText(n: CommentNotification, locale: Locale, guest: boolean): Pick<DeviceNotice, "title" | "body" | "url"> {
  const page = `${iconText(n.pageIcon)}${n.pageTitle || tIn(locale, "common.untitled")}`;
  if (n.kind === "automation" || n.kind === "system") {
    const from = n.pageId || n.link ? page : tIn(locale, "routine.notice.from", { name: n.actorName });
    // A guest has no page of routines.
    const url = n.pageId ? `/page/${n.pageId}` : n.link && !guest ? n.link : FEED;
    return { title: n.title || from, body: n.excerpt ? `${n.excerpt}\n${from}` : from, url };
  }
  const key = n.kind === "page_mention" ? "mentions.push" : n.kind === "mention" ? "comments.pushMention" : "comments.pushReply";
  return {
    title: tIn(locale, key, { name: n.actorName, page }),
    body: n.excerpt,
    url: n.threadId ? `/page/${n.pageId}?comment=${n.threadId}` : `/page/${n.pageId}`,
  };
}

export function deviceNotices(db: Db, user: typeof users.$inferSelect, now = Date.now()): DeviceNotices {
  const locale = user.locale as Locale;
  const guest = isGuest(user);
  const reader = pageReader(db, user.id);
  const quiet = quietEntries(db);
  // As goesOffAt has it.
  const goesOff = sql<number>`max(${reminders.remindAt}, coalesce(${reminders.snoozedUntil}, 0))`;
  const next = db
    .select({ r: reminders, title: pages.title, icon: pages.icon })
    .from(reminders)
    .innerJoin(pages, eq(pages.id, reminders.pageId))
    .where(and(eq(reminders.userId, user.id), isNull(reminders.dismissedAt), sql`${goesOff} BETWEEN ${now - DAY} AND ${now + AHEAD_DAYS * DAY}`))
    .orderBy(goesOff)
    .all()
    .filter(({ r }) => !wentQuietly(r, quiet) && atLeast(reader.role(r.pageId), "viewer"))
    .slice(0, REMINDERS_MAX);
  const news = [...listNotifications(db, user.id, locale), ...listPageMentions(db, user.id, locale), ...listRoutineNotices(db, user.id)]
    .filter((n) => !n.read && !quiet.has(n.id) && Date.parse(n.createdAt) > now - NEWS_DAYS * DAY)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, NEWS_MAX);
  return {
    user: user.id,
    now,
    remindersFrom: now - DAY,
    newsFrom: news.length < NEWS_MAX ? now - NEWS_DAYS * DAY : Date.parse(news.at(-1)!.createdAt),
    reminders: next.map(({ r, title, icon }) => ({ id: r.id, at: goesOffAt(r), ...reminderNotice(r, { title, icon }) })),
    news: news.map((n) => ({ id: n.id, at: Date.parse(n.createdAt), ...newsText(n, locale, guest) })),
  };
}

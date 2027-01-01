import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { atLeast, iconText, tIn, type CommentNotification, type Locale } from "@whispmind/shared";
import { groups, pageMentions, pages, users } from "./db/schema.js";
import { groupMemberIds } from "./groups.js";
import type { Db } from "./db/index.js";
import { mayStillEnter } from "./guests.js";
import { noteQuiet } from "./notifications.js";
import { prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import { once } from "./once.js";
import { getPageRole } from "./permissions.js";
import { rateLimiter } from "./rate-limiter.js";
import type { Writers } from "./writers.js";

const EXCERPT = 200;
/**
 * New mentions one person is notified of (a push and an e-mail each) for one save of a page. All of them are in their list; past
 * so many at once, another message says nothing more. Routines have a limit of their own, by the hour (NOTIFY_PER_HOUR).
 */
const NOTIFIED_PER_SAVE = 30;
/** The same for one person from one writer in an hour, over all saves and pages: an app or agent may save hundreds of times a minute. */
const NOTIFIED_PER_HOUR = 120;
const notifiedLately = rateLimiter(NOTIFIED_PER_HOUR, 3600_000);

interface Found {
  mentionId: string;
  /** Someone mentioned, or… */
  userId: string | null;
  /** …a group: everyone in it is told. */
  groupId: string | null;
  by: string | null;
  excerpt: string;
}

/** People and groups mentioned in a page's content, each with the line they are in. */
export function findMentions(content: ProseMirrorNode | null | undefined): Found[] {
  const out: Found[] = [];
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const lineOf = once((block: ProseMirrorNode) => prosemirrorToText(block).replace(/\s+/g, " ").trim().slice(0, EXCERPT));
  const walk = (node: ProseMirrorNode, block: ProseMirrorNode) => {
    if (node.type === "userMention") {
      const a = node.attrs ?? {};
      const userId = str(a.userId);
      const groupId = userId ? null : str(a.groupId);
      if (str(a.id) && (userId || groupId))
        out.push({
          mentionId: a.id as string,
          userId,
          groupId,
          by: str(a.by),
          excerpt: lineOf(block),
        });
      return;
    }
    const inline = node.content?.some((c) => c.type === "text" || c.type === "userMention");
    for (const c of node.content ?? []) walk(c, inline ? node : c);
  };
  if (content) walk(content, content);
  return out;
}

/**
 * Tells people newly mentioned in a page (once per mention) that can read it, unless they mentioned themselves. A
 * group mentioned tells everyone in it who can read the page, once.
 * Templates tell nobody: the pages made from them do.
 * The mentions are written before it returns, or none of them is and it throws: called again for the same content, it
 * then tells everybody, and nobody twice. The notifications are sent after that, to each person at most NOTIFIED_PER_SAVE, and
 * NOTIFIED_PER_HOUR.
 * It is told as from who wrote it (`writers`), or from someone when that isn't known; with null, from whom the content names.
 */
export function syncMentions(app: FastifyInstance, pageId: string, content: ProseMirrorNode | null | undefined, writers: Writers | null) {
  const { db } = app;
  const page = db.select({ title: pages.title, icon: pages.icon, template: pages.template }).from(pages).where(eq(pages.id, pageId)).get();
  if (!page || page.template) return;
  const found = findMentions(content);
  if (!found.length) return;
  const known = new Set(
    db
      .select({ mentionId: pageMentions.mentionId })
      .from(pageMentions)
      .where(
        and(
          eq(pageMentions.pageId, pageId),
          // One value for all ids: a page can hold more of them than a statement takes values.
          sql`${pageMentions.mentionId} IN (SELECT value FROM json_each(${JSON.stringify(found.map((f) => f.mentionId))}))`,
        ),
      )
      .all()
      .map((r) => r.mentionId),
  );
  // Asked once for each person or group in this save, however often they are mentioned.
  const mayWrite = once((userId: string) => atLeast(getPageRole(db, userId, pageId), "editor"));
  const groupOf = once((id: string) => {
    const group = db.select({ name: groups.name }).from(groups).where(eq(groups.id, id)).get();
    return group && { ...group, members: groupMemberIds(db, id) };
  });
  /**
   * Somebody who can be told; null when their account is gone or disabled, or they can't read the page. A guest while guests are off
   * is not told (`here`): the mention is only listed, or a later save would tell them of it once guests are allowed again.
   */
  const readerOf = once((id: string) => {
    const user = db.select({ locale: users.locale, role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, id)).get();
    return user && !user.disabled && atLeast(getPageRole(db, id, pageId), "viewer") ? { locale: user.locale as Locale, here: mayStillEnter(db, user) } : null;
  });
  const nameOf = once((id: string) => db.select({ name: users.name }).from(users).where(eq(users.id, id)).get()?.name);
  const told: { userId: string; title: string; body: string; tag: string }[] = [];
  const timesTold = new Map<string, number>();
  db.transaction((tx) => {
    for (const f of found) {
      if (known.has(f.mentionId)) continue;
      known.add(f.mentionId);
      // Only someone who can write here can have written the mention.
      const by = writers ? writers.mentionBy(f.mentionId, f.userId ?? f.groupId!) : f.by;
      const actorId = by && mayWrite(by) ? by : null;
      // A mention of oneself is told to nobody, so it comes up again at every save, also when its writer isn't known any more:
      // that the content names them is enough to tell them nothing.
      const own = actorId ?? f.by;
      const group = f.groupId ? groupOf(f.groupId) : undefined;
      if (f.groupId && !group) continue;
      const targets = f.userId ? [f.userId] : group!.members;
      for (const userId of targets) {
        const reader = own === userId ? null : readerOf(userId);
        if (!reader) continue;
        const { locale } = reader;
        const inserted = tx
          .insert(pageMentions)
          .values({ id: randomUUID(), pageId, mentionId: f.mentionId, userId, actorId, excerpt: f.excerpt })
          .onConflictDoNothing()
          .returning({ id: pageMentions.id })
          .get();
        if (!inserted) continue;
        if (!reader.here) {
          noteQuiet(tx, inserted.id, true, new Date());
          continue;
        }
        const times = (timesTold.get(userId) ?? 0) + 1;
        timesTold.set(userId, times);
        if (times > NOTIFIED_PER_SAVE || notifiedLately(`${actorId}:${userId}`) !== true) continue;
        const vars = {
          name: (actorId && nameOf(actorId)) ?? tIn(locale, "mentions.someone"),
          page: `${iconText(page.icon)}${page.title || tIn(locale, "common.untitled")}`,
        };
        told.push({
          userId,
          title: group ? tIn(locale, "mentions.pushGroup", { ...vars, group: group.name }) : tIn(locale, "mentions.push", vars),
          body: f.excerpt,
          tag: inserted.id,
        });
      }
    }
  });
  void notify(app, pageId, told);
}

/** Tells them one after the other. The mention is in their list by now: a notification that fails keeps nothing else back. */
async function notify(app: FastifyInstance, pageId: string, told: { userId: string; title: string; body: string; tag: string }[]) {
  for (const { userId, ...text } of told) {
    try {
      await app.notifier.push(userId, { ...text, url: `/page/${pageId}` }, "mentions");
    } catch (err) {
      app.log.warn({ pageId, err }, "Couldn't notify somebody of a mention");
    }
  }
}

/**
 * The user's latest mentions in pages they can still read, as notifications, with the notices about those pages
 * (notifications.ts), which are kept in the same table.
 */
export function listPageMentions(db: Db, userId: string, locale: Locale): CommentNotification[] {
  return db
    .select({ m: pageMentions, title: pages.title, icon: pages.icon, actor: users.name })
    .from(pageMentions)
    .innerJoin(pages, eq(pages.id, pageMentions.pageId))
    .leftJoin(users, eq(users.id, pageMentions.actorId))
    .where(and(eq(pageMentions.userId, userId), isNull(pages.deletedAt)))
    .orderBy(desc(pageMentions.createdAt))
    .limit(50)
    .all()
    .filter((r) => atLeast(getPageRole(db, userId, r.m.pageId), "viewer"))
    .map((r) => ({
      id: r.m.id,
      kind: r.m.kind === "mention" ? ("page_mention" as const) : r.m.kind,
      pageId: r.m.pageId,
      pageTitle: r.title,
      pageIcon: r.icon,
      threadId: null,
      actorName: r.actor ?? tIn(locale, "mentions.someone"),
      title: r.m.title,
      excerpt: r.m.excerpt,
      createdAt: r.m.createdAt.toISOString(),
      read: !!r.m.readAt,
    }));
}

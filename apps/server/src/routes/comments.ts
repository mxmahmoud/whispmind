import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  atLeast,
  commentBodyInput,
  commentMentions,
  commentPlainText,
  createThreadInput,
  iconText,
  resolveThreadInput,
  t,
  tIn,
  type CommentNotification,
  type CommentThread,
  type Locale,
} from "@whispmind/shared";
import { currentTokenScope } from "../api-tokens.js";
import { attachments, commentNotifications, comments, commentThreads, pageMentions, pages, pdfHighlights, users } from "../db/schema.js";
import { pdfHomePage, pdfRefsForThreads } from "./pdf.js";
import { listPageMentions } from "../mentions.js";
import { listRoutineNotices, markRoutineNoticesRead } from "../routine-notices.js";
import { mayStillEnter } from "../guests.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { noteQuiet } from "../notifications.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { rateLimiter } from "../rate-limiter.js";
import { blockOf } from "../pages.js";
import { avatarUrl, knownUserIds } from "../users.js";
import type { Db, DbLike } from "../db/index.js";

const EXCERPT = 200;

/** Comments and answers that an app or agent writes or changes in a minute, at most: an answer tells everybody in the thread, and a change whoever it mentions now. */
const AGENT_COMMENTS = 20;
/** Whose text a comment is, beside its author's: the app or agent it was written with. */
const writtenWith = () => ({ agent: currentTokenScope()?.name ?? null });
/** Who wrote a comment, for the person told of it: "Mia (via Agent)" when an app or agent did in her name. */
const writerOf = (name: string, agent: string | null, locale: Locale) => (agent ? `${name} (${tIn(locale, "history.agent", { name: agent })})` : name);

/** Comment threads on pages, their replies, and the notifications they send to the people concerned. */
export const commentRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  /** Reading needs the page; writing needs at least the "commenter" role. */
  function pageAccess(userId: string, pageId: string, write: boolean) {
    const access = requirePageRole(db, userId, pageId, "viewer");
    if (access.page.kind === "database") throw new HttpError(400, "not_a_page", t("error.notAPage"));
    if (write && !atLeast(access.role, "commenter")) throw new HttpError(403, "forbidden", t("error.cannotComment"));
    return access;
  }

  function threadOf(threadId: string) {
    const thread = db.select().from(commentThreads).where(eq(commentThreads.id, threadId)).get();
    if (!thread) throw notFound();
    return thread;
  }

  const agentComments = rateLimiter(AGENT_COMMENTS);
  /** Refuses a comment beyond those that a token may write in a minute. People aren't counted. */
  function pace(req: FastifyRequest, reply: FastifyReply) {
    const allowed = req.tokenScope ? agentComments(req.tokenScope.tokenId) : true;
    if (allowed === true) return;
    reply.header("retry-after", String(allowed));
    throw new HttpError(429, "too_many_requests", t("error.tooManyRequests"));
  }

  /** The names of the people whom comments mention, by their id, as far as the reader knows them. */
  function mentionedIn(threads: CommentThread[], reader: Parameters<typeof knownUserIds>[1]): Record<string, string> {
    const ids = [...new Set(threads.flatMap((th) => th.comments.flatMap((c) => commentMentions(c.body))))];
    if (!ids.length) return {};
    const known = knownUserIds(db, reader);
    const names = userNames(db);
    return Object.fromEntries(ids.flatMap((id) => (names.has(id) && (!known || known.has(id)) ? [[id, names.get(id)!.name]] : [])));
  }

  app.get<{ Params: { pageId: string } }>("/pages/:pageId/comments", async (req) => {
    const user = requireUser(req);
    pageAccess(user.id, req.params.pageId, false);
    const threads = listThreads(db, req.params.pageId);
    return { threads, people: mentionedIn(threads, user) };
  });

  app.post<{ Params: { pageId: string } }>("/pages/:pageId/comments", async (req, reply) => {
    const user = requireUser(req);
    const { page } = pageAccess(user.id, req.params.pageId, true);
    const input = parseBody(createThreadInput, req.body);
    pace(req, reply);
    // A thread is about a passage of the page or about a highlight in one of its PDFs, not both.
    if (input.anchor && input.pdfHighlight) throw new HttpError(400, "invalid_input", t("error.invalidInput"));
    // Highlights belong to the web interface (routes/pdf.ts): a personal token doesn't start a thread on one.
    if (input.pdfHighlight && req.tokenScope) throw new HttpError(403, "token_not_allowed", t("error.tokenNotAllowed"));
    const id = randomUUID();
    // The thread, its link from the highlight and its first comment are written together; notifications follow.
    const commentId = db.transaction((tx) => {
      // About a highlight in a PDF of this page (or of a synced block that lives in it) that has no thread yet, in a
      // file the person can read: its words are the quote.
      const highlight = input.pdfHighlight
        ? tx
            .select({ id: pdfHighlights.id, text: pdfHighlights.text, threadId: pdfHighlights.threadId, filePage: attachments.pageId })
            .from(pdfHighlights)
            .innerJoin(attachments, eq(attachments.id, pdfHighlights.attachmentId))
            .where(eq(pdfHighlights.id, input.pdfHighlight))
            .get()
        : undefined;
      if (input.pdfHighlight && (!highlight || pdfHomePage(db, highlight.filePage) !== page.id)) throw notFound();
      if (highlight && highlight.filePage !== page.id) requirePageRole(db, user.id, highlight.filePage, "viewer");
      if (highlight?.threadId) throw new HttpError(409, "already_commented", t("pdf.alreadyCommented"));
      const quote = highlight ? highlight.text.slice(0, 1000) : input.anchor ? input.quote : "";
      tx.insert(commentThreads)
        .values({ id, pageId: page.id, anchorStart: input.anchor?.start ?? null, anchorEnd: input.anchor?.end ?? null, quote })
        .run();
      if (highlight) tx.update(pdfHighlights).set({ threadId: id }).where(eq(pdfHighlights.id, highlight.id)).run();
      return insertComment(tx, id, user.id, input.body);
    });
    await notify(commentId, user.id, input.body, id, { reply: false, skip: [] });
    return { thread: listThreads(db, page.id, id)[0] };
  });

  app.post<{ Params: { threadId: string } }>("/comments/threads/:threadId/replies", async (req, reply) => {
    const user = requireUser(req);
    const thread = threadOf(req.params.threadId);
    pageAccess(user.id, thread.pageId, true);
    const { body } = parseBody(commentBodyInput, req.body);
    pace(req, reply);
    // Answering a resolved thread opens it again.
    if (thread.resolvedAt) db.update(commentThreads).set({ resolvedAt: null, resolvedBy: null, resolvedAgent: null }).where(eq(commentThreads.id, thread.id)).run();
    await addComment(thread.id, user.id, body);
    return { thread: listThreads(db, thread.pageId, thread.id)[0] };
  });

  app.post<{ Params: { threadId: string } }>("/comments/threads/:threadId/resolve", async (req) => {
    const user = requireUser(req);
    const thread = threadOf(req.params.threadId);
    pageAccess(user.id, thread.pageId, true);
    const { resolved } = parseBody(resolveThreadInput, req.body);
    db.update(commentThreads)
      .set(resolved ? { resolvedAt: new Date(), resolvedBy: user.id, resolvedAgent: writtenWith().agent } : { resolvedAt: null, resolvedBy: null, resolvedAgent: null })
      .where(eq(commentThreads.id, thread.id))
      .run();
    return { thread: listThreads(db, thread.pageId, thread.id)[0] };
  });

  /** Only its author changes or deletes a comment. */
  function ownComment(userId: string, commentId: string) {
    const comment = db.select().from(comments).where(eq(comments.id, commentId)).get();
    if (!comment) throw notFound();
    const thread = threadOf(comment.threadId);
    pageAccess(userId, thread.pageId, true);
    if (comment.authorId !== userId) throw new HttpError(403, "forbidden", t("error.notYourComment"));
    return { comment, thread };
  }

  app.patch<{ Params: { id: string } }>("/comments/:id", async (req, reply) => {
    const user = requireUser(req);
    const { comment, thread } = ownComment(user.id, req.params.id);
    req.changedPage = thread.pageId;
    const { body } = parseBody(commentBodyInput, req.body);
    pace(req, reply);
    db.update(comments).set({ body, editedAt: new Date(), ...writtenWith() }).where(eq(comments.id, comment.id)).run();
    // Only the people newly mentioned hear about it.
    await notify(comment.id, user.id, body, thread.id, { reply: false, skip: commentMentions(comment.body) });
    return { thread: listThreads(db, thread.pageId, thread.id)[0] };
  });

  // The last comment of a thread takes the thread with it.
  app.delete<{ Params: { id: string } }>("/comments/:id", async (req) => {
    const user = requireUser(req);
    const { comment, thread } = ownComment(user.id, req.params.id);
    req.changedPage = thread.pageId;
    db.delete(comments).where(eq(comments.id, comment.id)).run();
    const left = db.select({ id: comments.id }).from(comments).where(eq(comments.threadId, thread.id)).get();
    if (!left) db.delete(commentThreads).where(eq(commentThreads.id, thread.id)).run();
    return { thread: left ? listThreads(db, thread.pageId, thread.id)[0] : null };
  });

  app.get("/comments/notifications", async (req) => {
    const user = requireUser(req);
    // Mentions in comments and in pages with the notices about pages, and the notices of routines, the latest first.
    const all = [...listNotifications(db, user.id, user.locale as Locale), ...listPageMentions(db, user.id, user.locale as Locale), ...listRoutineNotices(db, user.id)];
    return { notifications: all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50) };
  });

  app.post("/comments/notifications/read", async (req) => {
    const user = requireUser(req);
    const { ids } = parseBody(z.object({ ids: z.array(z.string()).max(500).optional() }), req.body ?? {});
    db.update(commentNotifications)
      .set({ readAt: new Date() })
      .where(and(eq(commentNotifications.userId, user.id), isNull(commentNotifications.readAt), ids ? inArray(commentNotifications.id, ids) : undefined))
      .run();
    db.update(pageMentions)
      .set({ readAt: new Date() })
      .where(and(eq(pageMentions.userId, user.id), isNull(pageMentions.readAt), ids ? inArray(pageMentions.id, ids) : undefined))
      .run();
    markRoutineNoticesRead(db, user.id, ids);
    return { ok: true };
  });

  async function addComment(threadId: string, authorId: string, body: string) {
    const reply = !!db.select({ id: comments.id }).from(comments).where(eq(comments.threadId, threadId)).get();
    const id = insertComment(db, threadId, authorId, body);
    await notify(id, authorId, body, threadId, { reply, skip: [] });
  }

  /**
   * Tells the people mentioned (and not already told for this comment), and on a reply, the others taking part in the
   * thread. Only people who can read the page, never the author. For somebody who may not use the server now (guests.ts), it is
   * only listed.
   */
  async function notify(commentId: string, authorId: string, body: string, threadId: string, opts: { reply: boolean; skip: string[] }) {
    const thread = threadOf(threadId);
    const targets = new Map<string, "mention" | "reply">();
    for (const id of commentMentions(body)) if (!opts.skip.includes(id)) targets.set(id, "mention");
    if (opts.reply) {
      for (const c of db.select({ authorId: comments.authorId }).from(comments).where(eq(comments.threadId, threadId)).all())
        if (!targets.has(c.authorId)) targets.set(c.authorId, "reply");
    }
    targets.delete(authorId);
    if (!targets.size) return;

    const page = db.select({ title: pages.title, icon: pages.icon }).from(pages).where(eq(pages.id, thread.pageId)).get()!;
    const names = userNames(db);
    const author = names.get(authorId)?.name ?? "?";
    const { agent } = writtenWith();
    const text = commentPlainText(body, (id) => names.get(id)?.name);
    for (const [userId, kind] of targets) {
      const target = names.get(userId);
      if (!target || !atLeast(getPageRole(db, userId, thread.pageId), "viewer")) continue;
      const inserted = db
        .insert(commentNotifications)
        .values({ id: randomUUID(), userId, commentId, kind })
        .onConflictDoNothing()
        .returning({ id: commentNotifications.id })
        .get();
      if (!inserted) continue;
      if (!mayStillEnter(db, target)) {
        noteQuiet(db, inserted.id, true, new Date());
        continue;
      }
      const locale = target.locale as Locale;
      await app.notifier.push(
        userId,
        {
          title: tIn(locale, kind === "mention" ? "comments.pushMention" : "comments.pushReply", {
            name: writerOf(author, agent, locale),
            page: `${iconText(page.icon)}${page.title || tIn(locale, "common.untitled")}`,
          }),
          body: text.slice(0, EXCERPT),
          url: `/page/${thread.pageId}?comment=${threadId}`,
          tag: commentId,
        },
        kind === "mention" ? "mentions" : "replies",
      );
    }
  }
};

function insertComment(db: DbLike, threadId: string, authorId: string, body: string): string {
  const id = randomUUID();
  db.insert(comments).values({ id, threadId, authorId, body, ...writtenWith() }).run();
  return id;
}

function userNames(db: Db) {
  return new Map(
    db
      .select({ id: users.id, name: users.name, avatar: users.avatar, locale: users.locale, role: users.role, disabled: users.disabled })
      .from(users)
      .all()
      .map((u) => [u.id, u]),
  );
}

/**
 * The threads of a page. Those kept on the hidden page of a synced block made in it are among them: that page never shows by
 * itself (earlier versions put the threads on the PDFs of a synced block there).
 */
function threadsOn(db: Db, pageId: string) {
  const blocks = db
    .select({ id: pages.id })
    .from(pages)
    .where(and(blockOf(pageId), eq(pages.kind, "block"), isNull(pages.deletedAt)))
    .all()
    .map((p) => p.id);
  return blocks.length ? inArray(commentThreads.pageId, [pageId, ...blocks]) : eq(commentThreads.pageId, pageId);
}

/** How many threads of a page aren't resolved. */
export const openThreads = (db: Db, pageId: string): number =>
  db.select({ n: count() }).from(commentThreads).where(and(threadsOn(db, pageId), isNull(commentThreads.resolvedAt))).get()!.n;

/** A page's threads (or one of them), the open ones first, each with its comments in order. */
export function listThreads(db: Db, pageId: string, onlyThread?: string): CommentThread[] {
  const onPage = threadsOn(db, pageId);
  const threads = db
    .select()
    .from(commentThreads)
    .where(onlyThread ? and(onPage, eq(commentThreads.id, onlyThread)) : onPage)
    .orderBy(asc(commentThreads.createdAt))
    .all();
  if (!threads.length) return [];
  const list = db
    .select()
    .from(comments)
    .where(
      inArray(
        comments.threadId,
        threads.map((th) => th.id),
      ),
    )
    .orderBy(asc(comments.createdAt))
    .all();
  const names = userNames(db);
  const pdf = pdfRefsForThreads(
    db,
    threads.map((th) => th.id),
  );
  return threads
    .map((th) => ({
      id: th.id,
      pageId: th.pageId,
      anchor: th.anchorStart && th.anchorEnd ? { start: th.anchorStart, end: th.anchorEnd } : null,
      quote: th.quote,
      pdf: pdf.get(th.id) ?? null,
      resolvedAt: th.resolvedAt?.toISOString() ?? null,
      resolvedByName: th.resolvedBy ? (names.get(th.resolvedBy)?.name ?? null) : null,
      resolvedByAgent: th.resolvedAgent,
      comments: list
        .filter((c) => c.threadId === th.id)
        .map((c) => {
          const author = names.get(c.authorId);
          return {
            id: c.id,
            authorId: c.authorId,
            authorName: author?.name ?? "?",
            authorAvatarUrl: author ? avatarUrl(author) : null,
            body: c.body,
            createdAt: c.createdAt.toISOString(),
            editedAt: c.editedAt?.toISOString() ?? null,
            agent: c.agent,
          };
        }),
    }))
    .sort((a, b) => Number(!!a.resolvedAt) - Number(!!b.resolvedAt));
}

/** The user's latest mentions and replies, on pages they can still read. */
export function listNotifications(db: Db, userId: string, locale: Locale): CommentNotification[] {
  const rows = db
    .select({
      n: commentNotifications,
      body: comments.body,
      agent: comments.agent,
      actorId: comments.authorId,
      threadId: comments.threadId,
      pageId: commentThreads.pageId,
      title: pages.title,
      icon: pages.icon,
    })
    .from(commentNotifications)
    .innerJoin(comments, eq(comments.id, commentNotifications.commentId))
    .innerJoin(commentThreads, eq(commentThreads.id, comments.threadId))
    .innerJoin(pages, eq(pages.id, commentThreads.pageId))
    .where(eq(commentNotifications.userId, userId))
    .orderBy(desc(commentNotifications.createdAt))
    .limit(50)
    .all();
  const names = userNames(db);
  return rows
    .filter((r) => atLeast(getPageRole(db, userId, r.pageId), "viewer"))
    .map((r) => ({
      id: r.n.id,
      kind: r.n.kind,
      pageId: r.pageId,
      pageTitle: r.title,
      pageIcon: r.icon,
      threadId: r.threadId,
      actorName: writerOf(names.get(r.actorId)?.name ?? "?", r.agent, locale),
      excerpt: commentPlainText(r.body, (id) => names.get(id)?.name).slice(0, EXCERPT),
      createdAt: r.n.createdAt.toISOString(),
      read: !!r.n.readAt,
    }));
}

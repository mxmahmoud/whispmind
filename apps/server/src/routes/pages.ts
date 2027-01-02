import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import {
  createPageInput,
  inviteGuestInput,
  isLocale,
  movePageInput,
  publicLinkInput,
  publicSiteInput,
  restoreBlockInput,
  type RestoreBlockResult,
  normalizeSiteDomain,
  isSiteDomain,
  type PublicSitePolicy,
  sharePageGroupInput,
  sharePageInput,
  updatePageInput,
  type Locale,
  type PageGroupShare,
  type PageShare,
  type PendingGuest,
  type PageSummary,
  type PublicLinkInfo,
  tIn,
} from "@whispmind/shared";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import * as Y from "yjs";
import { z } from "zod";
import { hashToken, newToken } from "../auth/tokens.js";
import { guestsAllowed, guestsOff, invitationUsable, isGuest } from "../guests.js";
import { INVITATION_TTL_MS } from "./admin.js";
import { protectionInfo, protectionUpdate } from "../public-access.js";
import { siteInfo } from "../sites.js";
import { getInstanceSettings } from "../settings.js";
import { attachments, effectivePagePermissions, groups, invitations, pageGroupPermissions, pagePermissions, pages, publicLinks, users } from "../db/schema.js";
import { findGroup, groupMemberIds, memberCounts, requireGroup } from "../groups.js";
import { assertConfirmed, removalGuard } from "../property-guard.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import {
  CAN_CREATE_ROOT_PAGES,
  getChain,
  getWorkspaceRole,
  inCircle,
  isPublic,
  isTrashed,
  linkReaches,
  memberWorkspaceIds,
  pageReader,
  requirePageRole,
  requireWorkspaceRole,
  sharedWith,
} from "../permissions.js";
import { breadcrumbFor, getPageMeta, inTree, letGoOfOtherSpaces, pageMeta, listDescendants, nextPosition, placeAmongSiblings, siblingsAt, sortPages, toDetail, toSummary, type PageMeta } from "../pages.js";
import { COVER_IMAGE_TYPES, READ_AGAIN_HEADER, t } from "@whispmind/shared";
import { rowPageCover } from "../databases.js";
import { homePageOf, recordVisit } from "../home.js";
import { assertBlankPage, copyTree, copyTreeCounted } from "../templates.js";
import { oneCallAtATime } from "../image-import.js";
import { isSyncedSpace, moveSubtreeToSpace, pagesMoving, subtreeIds } from "../spaces-move.js";
import { deleteForGood, restoreFromTrash, unlinkDeleted } from "../trash.js";
import { limitRemindersIn, syncReminders } from "../reminders.js";
import { noteCopies } from "../ai-outside.js";
import { carryWords } from "../ai-words.js";
import { listBacklinks } from "../backlinks.js";
import { blockIdsIn, copyLinkedViews, linkIdsIn, noteMoved, withoutBlockIds } from "../block-links.js";
import { openThreads } from "./comments.js";
import { getSnapshot, listVersions, recordAgentVersion, recordSnapshot } from "../history.js";
import { applyBlockPlan, planBlockRestore, type BlockPlan } from "../block-restore.js";
import { currentTokenScope } from "../api-tokens.js";
import { CONTENT_FIELD, editContent, hasLinkLine, yDocToProsemirrorJSON, linkChildPage, unlinkChildPage, readContent, readDoc, replaceRootBlocks, setProsemirrorJSON, writeContent, type ProseMirrorNode } from "../collab.js";
import { fromAutomation, removedRows, rowSnapshot } from "../automations.js";
import { changeOrigin } from "../origin.js";
import { parseSentMarkdown, readSentContent } from "../markdown-in.js";
import { blocksMarkdown, contentMarkdown, rewriteBlocks, rewriteFromJson, spliced, withOwnButtonIds, type Rewrite, type Splice } from "../markdown-keep.js";
import { conflict, contentRevision } from "../dashboard-blocks.js";
import { linksToTrash } from "../dead-lines.js";
import { headingsOf, sectionOf } from "./page-sections.js";
import { buttonsIn, checkButtons } from "../step-targets.js";
import { assertUnlocked, lockedError } from "../locks.js";
import { appendDocToPage } from "../attachments.js";
import { leftOutOfLink, readsAllShown } from "../synced-blocks.js";
import { audit, personTarget } from "../audit.js";
import { isInternal, writeCheck } from "../internal.js";
import { writtenBy } from "../writers.js";

const contentBody = z
  .object({
    markdown: z.string().max(2_000_000).optional(),
    content: z.unknown().optional(),
    // Adding (POST): before the empty line at the end of the page, as blocks moved there from the editor.
    beforeBlankLine: z.boolean().optional(),
    // Adding (POST): the page they were moved from, which whoever sends them takes them off. Links to them follow, and linked databases
    // keep their views (block-links.ts).
    movedFrom: z.string().max(100).optional(),
    // Replacing (PUT) with Markdown: what it can't say stays or is refused, unless its loss is confirmed (markdown-keep.ts).
    keep: z.boolean().optional(),
    confirmLoss: z.boolean().optional(),
    // Replacing: refused when the page isn't as it was read any more (`contentRevision` of read_page, `revision` of the last answer).
    expectedRevision: z.string().min(1).max(64).optional(),
  })
  .passthrough();

/** A page, as the activity log names it. */
const pageTarget = (p: { id: string; title: string }) => ({ type: "page" as const, id: p.id, label: p.title });
const personLabel = (u: { name: string; email: string }) => `${u.name} <${u.email}>`;

export const pageRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  app.post("/", async (req) => {
    const user = requireUser(req);
    const input = parseBody(createPageInput, req.body);
    if (input.parentId) {
      const { page: parent } = requirePageRole(db, user.id, input.parentId, "editor");
      if (parent.workspaceId !== input.workspaceId) throw notFound();
      if (parent.kind === "database") throw new HttpError(400, "database_parent", t("error.addRowInstead"));
    } else {
      requireWorkspaceRole(db, user.id, input.workspaceId, CAN_CREATE_ROOT_PAGES);
    }
    // Content given at once (API): Markdown or editor JSON. Read before the page is made: refused, it leaves none.
    const body = contentInput(req.body, user.id, true);
    if (body) {
      checkButtons(db, user.id, buttonsIn(body), { databaseId: null });
      limitRemindersIn(db, user.id, body.content);
    }
    const page = db.transaction((tx) => {
      const made = tx
        .insert(pages)
        .values({
          id: randomUUID(),
          workspaceId: input.workspaceId,
          parentId: input.parentId,
          title: input.title,
          icon: input.icon ?? null,
          fullWidth: input.fullWidth ?? user.fullWidthPages,
          position: nextPosition(db, input.workspaceId, input.parentId),
          createdBy: user.id,
        })
        .returning()
        .get();
      writeCheck(req.headers)?.([made.id]);
      return made;
    });
    if (body) {
      await writeContent(app.collab, db, page.id, body, user.id);
      recordAgentVersion(db, page.id, readContent(app.collab, db, page.id), user.id);
    }
    if (page.parentId && input.linkInParent) await linkChildPage(app.collab, db, page.parentId, page);
    return { page: toSummary(page) };
  });

  /** Content sent through the API: `markdown`, or `content` as the editor's JSON. Null when neither is given. */
  const contentInput = (raw: unknown, userId: string, optional = false): ProseMirrorNode | null => {
    const input = parseBody(contentBody, raw ?? {});
    if (input.markdown !== undefined) return parseSentMarkdown(input.markdown);
    if (input.content !== undefined) return readSentContent(input.content, userId);
    if (optional) return null;
    throw new HttpError(400, "invalid_input", t("error.contentMissing"));
  };

  /** Buttons that come with content sent for a page. Formulas in their steps have a row to read when the page is one. */
  const checkPageButtons = (userId: string, page: Pick<PageMeta, "id" | "kind" | "parentId">, doc: ProseMirrorNode) =>
    checkButtons(db, userId, buttonsIn(doc), { databaseId: page.kind === "row" ? page.parentId : null }, () => buttonsIn(readContent(app.collab, db, page.id)));

  /**
   * Writes what `decide` says of a page's content, as it is at that very moment, what somebody types meanwhile included. It also makes
   * the version to go back to, which so holds all that is replaced. Text at the root of a page, which was once taken as JSON, is no
   * block to write around: such a page is written whole.
   */
  const rewritePage = async (pageId: string, userId: string, decide: (current: ProseMirrorNode) => Splice[]) => {
    // A page that somebody has open is stored after each visit of the server's, as edited now, also when nothing was written.
    if (app.collab.documents.has(pageId) && !decide(readContent(app.collab, db, pageId)).length) return;
    let whole = false;
    await replaceRootBlocks(app.collab, db, pageId, (current) => {
      const root = readDoc(app.collab, db, pageId).getXmlFragment(CONTENT_FIELD).toArray();
      whole = root.some((block) => !(block instanceof Y.XmlElement));
      return whole ? [] : decide(current);
    }, userId);
    if (!whole) return;
    await editContent(app.collab, db, pageId, (d) => d.transact(() => {
      const current = yDocToProsemirrorJSON(d);
      const splices = decide(current);
      if (splices.length) setProsemirrorJSON(d, { type: "doc", content: spliced(current.content ?? [], splices) });
    }), userId);
  };

  // A page's content, as Markdown and as the editor's JSON (what people are typing included).
  app.get<{ Params: { id: string }; Querystring: { section?: string; headings?: string; trash?: string } }>("/:id/content", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    if (page.kind === "database") throw new HttpError(400, "not_a_page", t("error.notAPage"));
    const all = readContent(app.collab, db, page.id);
    // Only what stands under one heading, as PUT …/section takes it: with the place of its first block, and a revision of its own.
    const part = typeof req.query.section === "string" ? sectionOf(all, req.query.section.trim()) : undefined;
    const content = part?.section ?? all;
    // Synced blocks are written out in the Markdown; the JSON keeps them as they are.
    const ctx = { db, userId: user.id, appUrl: app.config.appUrl };
    const markdown = contentMarkdown(ctx, content);
    return {
      id: page.id, title: page.title, markdown, content,
      ...(part ? { from: part.from, revision: contentRevision(content) } : {}),
      ...(req.query.headings === "true" ? { headings: headingsOf(content, markdown, (blocks) => blocksMarkdown(ctx, blocks)) } : {}),
      ...(req.query.trash === "true" ? { inTrash: linksToTrash(db, user.id, content) } : {}),
    };
  });

  // Replaces the content (PUT) or adds to its end (POST).
  app.put<{ Params: { id: string } }>("/:id/content", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    if (page.kind === "database") throw new HttpError(400, "not_a_page", t("error.notAPage"));
    assertUnlocked(page);
    const doc = contentInput(req.body, user.id)!;
    const { markdown, content, keep, confirmLoss, expectedRevision } = parseBody(contentBody, req.body ?? {});
    const keeps = markdown !== undefined && keep;
    // With `keep`, its buttons are those it had.
    if (!keeps) checkPageButtons(user.id, page, doc);
    const next = doc.content ?? [];
    const sent = (content as { content?: unknown } | undefined)?.content;
    let done: Rewrite = { splices: [], length: 0, hidden: [] };
    let counted = false;
    await rewritePage(page.id, user.id, (current) => {
      if (expectedRevision && expectedRevision !== contentRevision(current)) throw conflict("Page content changed; read it again.");
      const blocks = current.content ?? [];
      if (keeps) done = rewriteBlocks({ db, userId: user.id, appUrl: app.config.appUrl }, blocks, doc, confirmLoss);
      else if (markdown === undefined) done = rewriteFromJson(blocks, Array.isArray(sent) ? (sent as ProseMirrorNode[]) : [], next);
      else done = { splices: [{ from: 0, to: blocks.length, nodes: next }], length: next.length, hidden: [] };
      // Once, though it is asked twice of a page that somebody has open.
      if (!counted) limitRemindersIn(db, user.id, done.splices.flatMap(({ nodes }) => nodes), done.splices.flatMap(({ from, to }) => blocks.slice(from, to)));
      counted = true;
      if (done.splices.length) recordSnapshot(db, page.id, { content: current, force: true });
      return done.splices;
    });
    const after = readContent(app.collab, db, page.id);
    if (done.splices.length) {
      recordAgentVersion(db, page.id, after, user.id);
      db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, page.id)).run();
    }
    return { ok: true, revision: contentRevision(after), ...(done.hidden.length ? { hiddenBlocks: done.hidden } : {}) };
  });

  app.post<{ Params: { id: string } }>("/:id/content", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    if (page.kind === "database") throw new HttpError(400, "not_a_page", t("error.notAPage"));
    assertUnlocked(page);
    const doc = contentInput(req.body, user.id)!;
    const { beforeBlankLine, movedFrom } = parseBody(contentBody, req.body ?? {});
    const from = movedFrom ? requirePageRole(db, user.id, movedFrom, "editor").page : null;
    if (from) {
      if (from.kind === "database" || from.id === page.id) throw new HttpError(400, "not_a_page", t("error.notAPage"));
      assertUnlocked(from);
    }
    checkPageButtons(user.id, page, doc);
    limitRemindersIn(db, user.id, doc.content);
    const check = writeCheck(req.headers);
    const current = readContent(app.collab, db, page.id);
    let added = withOwnButtonIds(doc.content ?? [], current);
    // Only what that page holds now has moved: nobody makes a link to it lead elsewhere for a block that it never had.
    const source = from && readContent(app.collab, db, from.id);
    const moved = (idsIn: typeof blockIdsIn) => {
      const held = source ? idsIn(source) : new Set<string>();
      return [...idsIn(doc)].filter((id) => held.has(id));
    };
    const [blockIds, linkIds] = [moved(blockIdsIn), moved(linkIdsIn)];
    if (from) added = withoutBlockIds(added, blockIdsIn(current));
    await appendDocToPage(app, page.id, user.id, added, {
      beforeBlankLine,
      before: () => {
        check?.([page.id]);
        if (!from) return;
        // Whose words they are goes with them, as with a copy: nothing tells here any more where they stood.
        noteCopies(db, from.id, new Map([[from.id, page.id]]));
        carryWords(db, user.id, [[from.id, page.id]]);
        // Before anybody sees the block, whose first sight would make it a view.
        copyLinkedViews(db, user.id, linkIds, from.id, page.id, linkIdsIn(current));
      },
    });
    if (from) noteMoved(db, blockIds, from.id, page.id);
    return { ok: true };
  });

  /**
   * Pages shared directly with the user, outside the workspaces they belong to, with their subpages.
   * Roots are the topmost shared pages (a shared page inside another shared page is not repeated).
   */
  app.get("/shared", async (req) => {
    const user = requireUser(req);
    // Spaces and pages shared with one of the user's groups count as shared with them.
    const memberOf = new Set(memberWorkspaceIds(db, user.id));
    const grants = db
      .selectDistinct({ pageId: effectivePagePermissions.pageId, workspaceId: pages.workspaceId })
      .from(effectivePagePermissions)
      .innerJoin(pages, eq(pages.id, effectivePagePermissions.pageId))
      .where(eq(effectivePagePermissions.userId, user.id))
      .all()
      .filter((g) => !memberOf.has(g.workspaceId));
    const grantedIds = new Set(grants.map((g) => g.pageId));

    const reader = pageReader(db, user.id);
    const result: (PageSummary & { shared: boolean })[] = [];
    /** Every page below a root, those that page trees leave out too. */
    const below = new Set<string>();
    for (const { pageId } of grants) {
      const chain = reader.chain(pageId);
      if (isTrashed(chain)) continue;
      // Shared pages of one circle are all below each other: the first of them is the root, and the others are below it.
      if (inCircle(chain) ? below.has(pageId) : chain.slice(1).some((c) => grantedIds.has(c.id))) continue;
      const root = getPageMeta(db, pageId)!;
      result.push({ ...toSummary(root), parentId: null, shared: true });
      for (const d of listDescendants(db, pageId)) {
        below.add(d.id);
        if (inTree(d)) result.push({ ...toSummary(d), shared: false });
      }
    }
    return { pages: result };
  });

  // Page templates the user can read, in all their spaces.
  app.get("/templates", async (req) => {
    const user = requireUser(req);
    const rows = db
      .select(pageMeta)
      .from(pages)
      .where(and(eq(pages.template, true), eq(pages.kind, "page"), isNull(pages.deletedAt)))
      .all();
    const reader = pageReader(db, user.id);
    return { pages: sortPages(rows.filter((p) => reader.role(p.id))).map(toSummary) };
  });

  // Fills a page with a copy of a template: its content, cover and icon, and its subpages and databases.
  app.post<{ Params: { id: string } }>("/:id/apply-template", async (req) => {
    const user = requireUser(req);
    const { templateId } = parseBody(z.object({ templateId: z.string().min(1) }), req.body);
    const { page, chain } = requirePageRole(db, user.id, req.params.id, "editor");
    const { page: template } = requirePageRole(db, user.id, templateId, "viewer");
    if (page.kind !== "page" || !template.template || template.kind !== "page" || chain.some((c) => c.id === template.id)) {
      throw new HttpError(400, "bad_template", t("error.badTemplate"));
    }
    assertUnlocked(page);
    assertBlankPage(app.collab, db, page.id);
    await copyTree(
      db,
      app.collab,
      app.config.dataDir,
      template.id,
      { workspaceId: page.workspaceId, parentId: page.id, position: 0, userId: user.id },
      { pageId: page.id, title: page.title, icon: page.icon, cover: page.cover },
    );
    return { ok: true };
  });

  // Copies a page with its subpages, right after it. Nothing limits how much that is: with a token, one copy at a time for each person.
  app.post<{ Params: { id: string } }>("/:id/duplicate", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    if (page.kind === "row" || page.id === homePageOf(db, user.id)) throw new HttpError(400, "not_a_page", t("error.notAPage"));
    if (page.parentId) requirePageRole(db, user.id, page.parentId, "editor");
    else requireWorkspaceRole(db, user.id, page.workspaceId, CAN_CREATE_ROOT_PAGES);
    const copyIt = () =>
      copyTreeCounted(db, app.collab, app.config.dataDir, page.id, {
        workspaceId: page.workspaceId,
        parentId: page.parentId,
        position: page.position + 1,
        userId: user.id,
        template: page.template,
      });
    const copied = await (req.tokenScope ? oneCallAtATime(app, `copy:${user.id}`, copyIt) : copyIt());
    if (!copied) throw new HttpError(429, "copy_running", "Another copy is being made for you. Try again once it is done.");
    const { pageId: id, automations, leftOut } = copied;
    db.transaction((tx) => {
      tx.update(pages)
        .set({ title: page.title ? t("page.copyTitle", { title: page.title }) : "" })
        .where(eq(pages.id, id))
        .run();
      const siblings = siblingsAt(tx, page).filter((p) => p.id !== id);
      placeAmongSiblings(tx, getPageMeta(tx, id)!, siblings.findIndex((p) => p.id === page.id) + 1);
    });
    const copy = getPageMeta(db, id)!;
    if (page.parentId && hasLinkLine(app.collab, db, page.parentId, page.id)) await linkChildPage(app.collab, db, page.parentId, copy);
    return { page: toSummary(copy), automations, ...(leftOut ? { leftOut } : {}) };
  });

  app.get<{ Params: { id: string } }>("/:id/backlinks", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "viewer");
    return { pages: listBacklinks(db, user.id, req.params.id) };
  });

  // --- History ---

  app.get<{ Params: { id: string } }>("/:id/history", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "viewer");
    return { versions: listVersions(db, req.params.id) };
  });

  app.get<{ Params: { id: string; versionId: string } }>("/:id/history/:versionId", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "viewer");
    const snapshot = getSnapshot(db, req.params.id, req.params.versionId);
    if (!snapshot) throw notFound();
    return { content: snapshot.content, title: snapshot.title };
  });

  // Puts an older version back. The current content is saved as a version first, so nothing is lost.
  app.post<{ Params: { id: string; versionId: string } }>("/:id/history/:versionId/restore", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    if (page.kind === "database") throw notFound();
    assertUnlocked(page);
    const snapshot = getSnapshot(db, req.params.id, req.params.versionId);
    if (!snapshot) throw notFound();
    const old = (snapshot.content as ProseMirrorNode).content ?? [];
    // Who wrote what in an older version isn't known: whoever puts it back is the writer of what it brings. The rest stays as it is.
    await rewritePage(page.id, user.id, (current) => {
      recordSnapshot(db, page.id, { content: current, force: true });
      return rewriteFromJson(current.content ?? [], old, old).splices;
    });
    db.update(pages).set({ title: snapshot.title, updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, page.id)).run();
    recordSnapshot(db, page.id, { content: snapshot.content as ProseMirrorNode, authors: [user.id], force: true, restoredFrom: snapshot.createdAt, agent: currentTokenScope()?.name });
    return { ok: true };
  });

  // Puts one block of an older version back, leaving the rest of the page as it is now. The content before is kept
  // as a version, so it can be undone from the history too.
  app.post<{ Params: { id: string; versionId: string } }>("/:id/history/:versionId/restore-block", async (req): Promise<RestoreBlockResult> => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    if (page.kind === "database") throw notFound();
    assertUnlocked(page);
    const input = parseBody(restoreBlockInput, req.body);
    const snapshot = getSnapshot(db, page.id, req.params.versionId);
    if (!snapshot) throw notFound();
    const later = input.replaces ? getSnapshot(db, page.id, input.replaces.versionId) : null;
    if (input.replaces && !later) throw notFound();
    const before = readContent(app.collab, db, page.id);
    const first = planBlockRestore(before, snapshot.content as ProseMirrorNode, input.path);
    if (!first) throw notFound();
    if (first.kind === "already") return { result: "already" };
    recordSnapshot(db, page.id, { content: before, force: true });
    let plan: BlockPlan | null = null;
    const putBack = (d: Y.Doc) => {
      // Worked out on the document being edited, so that what was typed meanwhile is taken into account.
      plan = planBlockRestore(
        yDocToProsemirrorJSON(d),
        snapshot.content as ProseMirrorNode,
        input.path,
        later ? { doc: later.content as ProseMirrorNode, path: input.replaces!.path } : undefined,
      );
      if (plan) applyBlockPlan(d, plan);
    };
    await editContent(app.collab, db, page.id, putBack, user.id);
    const done = plan as BlockPlan | null;
    if (!done || done.kind === "already") return { result: "already" };
    db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, page.id)).run();
    recordSnapshot(db, page.id, { content: readContent(app.collab, db, page.id), authors: [user.id], force: true });
    return { result: done.kind === "replace" ? "replaced" : "inserted" };
  });

  // With `backlinks=true`, also the pages that link to it, as GET /:id/backlinks gives them.
  app.get<{ Params: { id: string }; Querystring: { visit?: string; backlinks?: string; comments?: string } }>("/:id", async (req) => {
    const user = requireUser(req);
    const { page, chain, role } = requirePageRole(db, user.id, req.params.id, "viewer", { shownTo: req });
    const isMember = getWorkspaceRole(db, user.id, page.workspaceId) !== null;
    let visibleFrom = chain.length; // ancestors at index < visibleFrom are visible
    if (!isMember) {
      const shared = new Set(
        db
          .select({ id: effectivePagePermissions.pageId })
          .from(effectivePagePermissions)
          .where(
            and(
              eq(effectivePagePermissions.userId, user.id),
              inArray(
                effectivePagePermissions.pageId,
                chain.map((c) => c.id),
              ),
            ),
          )
          .all()
          .map((r) => r.id),
      );
      visibleFrom = Math.max(...chain.map((c, i) => (shared.has(c.id) ? i + 1 : 0)));
    }
    const breadcrumb = breadcrumbFor(chain, (c) => chain.indexOf(c) < visibleFrom);
    // Scripts reading pages with a token don't fill "Recently visited", nor does an open page that only looks again at what
    // it may do, or is read again after a change by somebody else.
    if (!req.tokenScope && req.query.visit !== "false" && !req.headers[READ_AGAIN_HEADER]) recordVisit(db, user.id, page.id);
    const journal = db.select({ id: users.journalPageId }).from(users).where(eq(users.id, user.id)).get()?.id === page.id;
    return {
      page: {
        ...toDetail(page, role, breadcrumb, homePageOf(db, user.id) === page.id, journal, rowPageCover(db, page)),
        ...(isPublic(db, chain) ? { public: true } : {}),
        ...(req.query.backlinks === "true" ? { backlinks: listBacklinks(db, user.id, page.id) } : {}),
        ...(req.query.comments === "true" ? { openComments: openThreads(db, page.id) } : {}),
      },
    };
  });

  app.patch<{ Params: { id: string } }>("/:id", async (req) => {
    const user = requireUser(req);
    const input = parseBody(updatePageInput, req.body);
    const { page: current } = requirePageRole(db, user.id, req.params.id, "editor");
    if (input.template !== undefined && current.kind !== "page") throw new HttpError(400, "not_a_page", t("error.templateKind"));
    if (input.description !== undefined && current.kind !== "database") throw new HttpError(400, "not_a_database", t("error.descriptionKind"));
    if (input.propertiesDisplay !== undefined && current.kind !== "row") throw new HttpError(400, "not_a_row", t("error.propertiesDisplayKind"));
    // A font of the server's own list (GET /api/fonts), not an id nobody added.
    if (input.font?.startsWith("font-") && !getInstanceSettings(db).customFonts.some((f) => f.id === input.font)) {
      throw new HttpError(400, "bad_font", t("error.fontUnknown"));
    }
    // A locked page keeps its title, icon and cover; the same request may unlock it first.
    const touchesContent =
      input.title !== undefined ||
      input.icon !== undefined ||
      input.description !== undefined ||
      input.cover !== undefined ||
      input.coverPosition !== undefined;
    if (current.locked && input.locked !== false && touchesContent) throw lockedError(current.kind);
    // An uploaded cover must be a file of this page: its access follows the page's.
    const coverFile = input.cover?.match(/^\/api\/attachments\/(.+)$/)?.[1];
    if (coverFile) {
      const file = db.select({ pageId: attachments.pageId, mimeType: attachments.mimeType }).from(attachments).where(eq(attachments.id, coverFile)).get();
      if (file?.pageId !== req.params.id) throw new HttpError(400, "bad_cover", t("error.badCover"));
      if (!(COVER_IMAGE_TYPES as readonly string[]).includes(file.mimeType)) throw new HttpError(400, "bad_cover", t("error.coverNotImage"));
    }
    // A row's title is one of its database's columns: automations may watch it.
    const rowBefore = current.kind === "row" && current.parentId && input.title !== undefined ? rowSnapshot(db, current.parentId, current.id) : null;
    // A credit goes with its cover: a cover changed without one has none.
    const set = input.cover !== undefined ? { ...input, coverCredit: input.coverCredit ?? null } : { ...input, coverCredit: undefined };
    const page = db
      .update(pages)
      .set({ ...set, updatedAt: new Date(), updatedBy: user.id })
      .where(eq(pages.id, req.params.id))
      .returning(pageMeta)
      .get();
    // A removed or replaced cover's file stays among the page's files (DELETE /attachments/:id deletes it). Once nothing shows
    // it any more, the sweep of unused files deletes it 7 days later, unless an administrator turned it off (attachment-uses.ts).
    // Open editors of the page reconnect, and open it read-only (or editable again).
    if (input.locked !== undefined && input.locked !== current.locked) app.collab.closePage(page.id);
    // A template's dates remind nobody; when it is a page again, those of whoever makes it one come back.
    if (input.template !== undefined) {
      const content = db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, page.id)).get()?.json as ProseMirrorNode | null;
      syncReminders(db, page.id, content, writtenBy(user.id));
    }
    if (rowBefore && current.parentId && !fromAutomation(req)) {
      const after = rowSnapshot(db, current.parentId, current.id);
      if (after) await app.automations.rowChanged({ databaseId: current.parentId, rowId: current.id, before: rowBefore, after, ...changeOrigin(req) });
    }
    return { page: toSummary(page) };
  });

  app.post<{ Params: { id: string } }>("/:id/move", async (req) => {
    const user = requireUser(req);
    const input = parseBody(movePageInput, req.body);
    const { page, chain: oldChain } = requirePageRole(db, user.id, req.params.id, "full");
    if (page.kind === "row") throw new HttpError(400, "row_move", t("error.rowMove"));
    const from = page.workspaceId;
    const to = input.workspaceId ?? from;
    const crossing = to !== from;
    if (crossing) {
      // Taking a page out of a space takes it away from its members: only those who can organise the space may,
      // not someone it was only shared with. And it goes only into a space where they can add pages.
      const fromRole = getWorkspaceRole(db, user.id, from);
      if (!fromRole || !CAN_CREATE_ROOT_PAGES.includes(fromRole)) {
        throw new HttpError(403, "space_move_source", t("error.moveSpaceSource"));
      }
      requireWorkspaceRole(db, user.id, to, CAN_CREATE_ROOT_PAGES);
      // The desktop app's sync would delete the page from the server's old space before adding it to the new one,
      // losing its history and shares: synced spaces are reorganised on the server, and the app follows.
      if (isSyncedSpace(db, from) || isSyncedSpace(db, to)) throw new HttpError(409, "space_move_synced", t("error.moveSpaceSynced"));
    }
    if (input.parentId) {
      const { page: parent } = requirePageRole(db, user.id, input.parentId, "editor");
      if (parent.workspaceId !== to) throw notFound();
      if (parent.kind === "database") throw new HttpError(400, "database_parent", t("error.moveIntoDatabase"));
      // Also by way of a page of another space, or further up than is looked: no circle is stored.
      if (getChain(db, parent.id, { beyondSpace: true }).some((c) => c.id === page.id || c.cut)) {
        throw new HttpError(400, "cycle", t("error.moveCycle"));
      }
    } else if (!crossing) {
      requireWorkspaceRole(db, user.id, page.workspaceId, CAN_CREATE_ROOT_PAGES);
    }
    const ids = crossing ? subtreeIds(db, page) : [];
    const guard = crossing ? removalGuard(req.query) : null;
    if (guard) {
      // Under a page with a public link it gets public itself.
      const getsPublic = !!input.parentId && isPublic(db, getChain(db, input.parentId)) && !isPublic(db, oldChain);
      assertConfirmed(guard, { name: page.title, pages: pagesMoving(db, page.id), from, to, ...(getsPublic ? { public: true } : {}) });
    }
    const home = homePageOf(db, user.id);
    db.transaction((tx) => {
      if (crossing) {
        // Pages of the space it goes to as well, before all of them are in one space; its rows and synced blocks come home.
        letGoOfOtherSpaces(tx, page, { to });
        moveSubtreeToSpace(tx, ids, from, to);
      }
      tx.update(pages).set({ parentId: input.parentId }).where(eq(pages.id, page.id)).run();
      const moved = getPageMeta(tx, page.id)!;
      // The index counts the pages that lists show there (GET /workspaces/:id/pages): not the person's home page, nor the hidden pages
      // of synced blocks. The page goes right before the one that has this place now, or last.
      const siblings = siblingsAt(tx, moved).filter((p) => p.id !== page.id);
      const next = input.index === undefined ? undefined : siblings.filter((p) => inTree(p) && p.id !== home)[input.index];
      placeAmongSiblings(tx, moved, next && siblings.indexOf(next));
    });
    // Open editors are checked again: members of the old space who lost access are cut off. First of all, since changing
    // the links below can fail, and the page has moved by then.
    if (crossing) app.collab.revalidateAll();
    else if (input.parentId !== page.parentId) {
      // Inside a space only shares matter, inherited from the pages above: those of the pages it is no longer under, or
      // is under now. Members keep their role.
      const above = oldChain.slice(1).map((c) => c.id);
      const now = input.parentId ? getChain(db, input.parentId).map((c) => c.id) : [];
      app.collab.closeUsers(sharedWith(db, [...above.filter((id) => !now.includes(id)), ...now.filter((id) => !above.includes(id))]));
    }
    // Its link moves with it: out of the old parent, to the end of the new one.
    if (input.parentId !== page.parentId) {
      if (page.parentId) await unlinkChildPage(app.collab, db, page.parentId, page.id);
      if (input.parentId && !hasLinkLine(app.collab, db, input.parentId, page.id)) await linkChildPage(app.collab, db, input.parentId, page);
    }
    // Under a page with a public link it is public itself, which whoever moves it may not know.
    return { page: toSummary(getPageMeta(db, page.id)!), moved: crossing ? ids.length : 0, ...(isPublic(db, getChain(db, page.id)) ? { public: true } : {}) };
  });

  /** Moves a page (and its subpages) to the trash; the caller has checked that this person may. */
  async function toTrash(req: FastifyRequest, user: { id: string }, page: PageMeta) {
    if (homePageOf(db, user.id) === page.id) throw new HttpError(400, "home_page", t("error.homePage"));
    // A database's row, as it is, for automations that run when a row is removed: read before it goes.
    const origin = changeOrigin(req);
    const database = page.kind === "row" && !fromAutomation(req) ? page.parentId : null;
    const [removed] = database ? removedRows(db, database, [page.id], origin.origin) : [];
    db.transaction((tx) => {
      letGoOfOtherSpaces(tx, page);
      tx.update(pages).set({ deletedAt: new Date(), deletedBy: user.id }).where(eq(pages.id, page.id)).run();
    });
    // Everybody's editors are closed (app.ts), also when what follows fails: the page is in the trash by now.
    req.pagesGone = true;
    audit(db, req, { action: "page.trashed", target: pageTarget(page) });
    if (database && removed) await app.automations.rowRemoved({ databaseId: database, rowId: page.id, row: removed, ...origin });
    return { ok: true };
  }

  app.delete<{ Params: { id: string } }>("/:id", async (req) => {
    const user = requireUser(req);
    return toTrash(req, user, requirePageRole(db, user.id, req.params.id, "full").page);
  });

  app.post<{ Params: { id: string } }>("/:id/restore", async (req) => {
    const user = requireUser(req);
    const { page, chain } = requirePageRole(db, user.id, req.params.id, "full", { includeTrashed: true });
    restoreFromTrash(app, req, user, page, chain);
    return { ok: true };
  });

  // How the server undoes a change of the assistant, or makes it again (ai-undo.ts): a page or row which that change made, or moved
  // to the trash, goes there or comes back. For its own requests only. Editors of the page or database above could make the change
  // without full access, which the two routes above ask for. While they still are editors there, they can take it back too, but only
  // what is their own doing.
  const editsAbove = (userId: string, page: PageMeta) => {
    if (!page.parentId) throw notFound();
    requirePageRole(db, userId, page.parentId, "editor");
  };

  app.post<{ Params: { id: string } }>("/:id/take-back/trash", async (req) => {
    const user = requireUser(req);
    if (!isInternal(req.headers)) throw notFound();
    const { page, role } = requirePageRole(db, user.id, req.params.id, "editor");
    if (role !== "full") {
      // Rows go by the route of their database, which asks for no more than an editor.
      if (page.kind !== "page" || page.createdBy !== user.id) throw notFound();
      editsAbove(user.id, page);
      // An editor may not move the pages of other people to the trash, so not along with their own either.
      const below = JSON.stringify(subtreeIds(db, page));
      const others = db.get(sql`SELECT 1 FROM pages WHERE id IN (SELECT value FROM json_each(${below})) AND deleted_at IS NULL AND created_by IS NOT ${user.id}`);
      if (others) throw new HttpError(403, "holds_others", t("error.aiUndoHoldsOthers"));
    }
    return toTrash(req, user, page);
  });

  app.post<{ Params: { id: string } }>("/:id/take-back/restore", async (req) => {
    const user = requireUser(req);
    if (!isInternal(req.headers)) throw notFound();
    const { page, chain, role } = requirePageRole(db, user.id, req.params.id, "editor", { includeTrashed: true });
    if (role !== "full") {
      // Somebody else put it there since, or it isn't theirs.
      if (page.deletedBy !== user.id || !(page.kind === "row" || (page.kind === "page" && page.createdBy === user.id))) throw notFound();
      // Not while that is in the trash itself: it would come back at the top of the space, where they may not add pages.
      editsAbove(user.id, page);
    }
    restoreFromTrash(app, req, user, page, chain);
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/:id/permanent", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "full", { includeTrashed: true });
    deleteForGood(app, req, page);
    await unlinkDeleted(app, [page]);
    return { ok: true };
  });

  // --- Sharing ---

  app.get<{ Params: { id: string } }>("/:id/shares", async (req) => {
    const user = requireUser(req);
    const { chain, role } = requirePageRole(db, user.id, req.params.id, "viewer");
    const rows = db
      .select({ pageId: pagePermissions.pageId, userId: users.id, name: users.name, email: users.email, role: pagePermissions.role, userRole: users.role })
      .from(pagePermissions)
      .innerJoin(users, eq(users.id, pagePermissions.userId))
      .where(
        inArray(
          pagePermissions.pageId,
          chain.map((c) => c.id),
        ),
      )
      .all();
    // Closest grant wins for display (the effective role is still the best of all of them).
    const depth = new Map(chain.map((c, i) => [c.id, i]));
    rows.sort((a, b) => depth.get(a.pageId)! - depth.get(b.pageId)!);
    const seen = new Set<string>();
    const shares: PageShare[] = [];
    for (const r of rows) {
      if (seen.has(r.userId)) continue;
      seen.add(r.userId);
      const from = chain[depth.get(r.pageId)!];
      shares.push({
        userId: r.userId,
        name: r.name,
        email: r.email,
        role: r.role,
        guest: r.userRole === "guest",
        inheritedFrom: from.id === req.params.id ? null : { id: from.id, title: from.title },
      });
    }
    // Guests invited on this page who haven't made their account yet, for those who manage its sharing.
    const pendingGuests: PendingGuest[] =
      role === "full" && !isGuest(user)
        ? db
            .select()
            .from(invitations)
            .where(and(eq(invitations.pageId, req.params.id), eq(invitations.role, "guest"), isNull(invitations.usedAt), gt(invitations.expiresAt, new Date())))
            .orderBy(invitations.createdAt)
            .all()
            .filter((i) => invitationUsable(db, i))
            .map(toPendingGuest)
        : [];
    // Groups the page is shared with, the closest grant first as for people.
    const groupRows = db
      .select({ pageId: pageGroupPermissions.pageId, groupId: groups.id, name: groups.name, role: pageGroupPermissions.role })
      .from(pageGroupPermissions)
      .innerJoin(groups, eq(groups.id, pageGroupPermissions.groupId))
      .where(
        inArray(
          pageGroupPermissions.pageId,
          chain.map((c) => c.id),
        ),
      )
      .all()
      .sort((a, b) => depth.get(a.pageId)! - depth.get(b.pageId)!);
    const counts = memberCounts(
      db,
      groupRows.map((r) => r.groupId),
    );
    const seenGroups = new Set<string>();
    const groupShares: PageGroupShare[] = [];
    for (const r of groupRows) {
      if (seenGroups.has(r.groupId)) continue;
      seenGroups.add(r.groupId);
      const from = chain[depth.get(r.pageId)!];
      groupShares.push({
        groupId: r.groupId,
        name: r.name,
        memberCount: counts.get(r.groupId) ?? 0,
        role: r.role,
        inheritedFrom: from.id === req.params.id ? null : { id: from.id, title: from.title },
      });
    }
    // A guest sees who else is on the page, not the groups of the team.
    return { shares, groupShares: isGuest(user) ? [] : groupShares, pendingGuests, guestsAllowed: guestsAllowed(db) };
  });

  // Shares the page (and its subpages) with a group, or changes its access.
  app.put<{ Params: { id: string } }>("/:id/group-shares", async (req) => {
    const user = requireUser(req);
    const input = parseBody(sharePageGroupInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const group = requireGroup(db, input.groupId);
    const was = db
      .select({ role: pageGroupPermissions.role })
      .from(pageGroupPermissions)
      .where(and(eq(pageGroupPermissions.pageId, req.params.id), eq(pageGroupPermissions.groupId, input.groupId)))
      .get()?.role;
    if (was !== input.role)
      audit(db, req, { action: "page.shared", target: pageTarget(page), details: { group: group.name, role: input.role, ...(was && { from: was }) } });
    db.insert(pageGroupPermissions)
      .values({ pageId: req.params.id, groupId: input.groupId, role: input.role, grantedBy: user.id })
      .onConflictDoUpdate({ target: [pageGroupPermissions.pageId, pageGroupPermissions.groupId], set: { role: input.role, grantedBy: user.id } })
      .run();
    // The open editors of those whose access changed are checked again; here and in the routes below.
    if (was !== input.role) app.collab.closeUsers(groupMemberIds(db, input.groupId));
    return { ok: true };
  });

  app.delete<{ Params: { id: string; groupId: string } }>("/:id/group-shares/:groupId", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const removed = db
      .delete(pageGroupPermissions)
      .where(and(eq(pageGroupPermissions.pageId, req.params.id), eq(pageGroupPermissions.groupId, req.params.groupId)))
      .run().changes;
    if (removed) {
      app.collab.closeUsers(groupMemberIds(db, req.params.groupId));
      audit(db, req, { action: "page.unshared", target: pageTarget(page), details: { group: findGroup(db, req.params.groupId)?.name ?? req.params.groupId } });
    }
    return { ok: true };
  });

  app.put<{ Params: { id: string } }>("/:id/shares", async (req) => {
    const user = requireUser(req);
    const input = parseBody(sharePageInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const target = db.select().from(users).where(eq(users.id, input.userId)).get();
    if (!target || target.disabled) throw new HttpError(404, "user_not_found", t("error.userNotFound"));
    if (isGuest(target) && input.role === "full") throw new HttpError(400, "guest_role", t("error.guestRole"));
    db.insert(pagePermissions)
      .values({ pageId: req.params.id, userId: input.userId, role: input.role, grantedBy: user.id })
      .onConflictDoUpdate({ target: [pagePermissions.pageId, pagePermissions.userId], set: { role: input.role, grantedBy: user.id } })
      .run();
    app.collab.closeUsers([input.userId]);
    audit(db, req, { action: "page.shared", target: pageTarget(page), details: { with: personLabel(target), role: input.role } });
    return { ok: true };
  });

  app.delete<{ Params: { id: string; userId: string } }>("/:id/shares/:userId", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const removed = db
      .delete(pagePermissions)
      .where(and(eq(pagePermissions.pageId, req.params.id), eq(pagePermissions.userId, req.params.userId)))
      .run().changes;
    if (removed) {
      app.collab.closeUsers([req.params.userId]);
      audit(db, req, { action: "page.unshared", target: pageTarget(page), details: { with: personTarget(db, req.params.userId).label ?? req.params.userId } });
    }
    return { ok: true };
  });

  // --- Guests ---

  const toPendingGuest = (i: typeof invitations.$inferSelect): PendingGuest => ({
    id: i.id,
    email: i.email ?? "",
    role: i.pageRole ?? "viewer",
    expiresAt: i.expiresAt.toISOString(),
  });

  /**
   * "Invite a guest": someone without an account gets a link by e-mail; once their account is made, the page is
   * shared with them, and only it. Someone who already has an account gets the page shared at once.
   */
  app.post<{ Params: { id: string } }>("/:id/guests", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req) => {
    const user = requireUser(req);
    const input = parseBody(inviteGuestInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    if (!guestsAllowed(db)) throw guestsOff();
    const existing = db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${input.email}`)
      .get();
    if (existing) {
      if (existing.disabled) throw new HttpError(404, "user_not_found", t("error.userNotFound"));
      db.insert(pagePermissions)
        .values({ pageId: page.id, userId: existing.id, role: input.role, grantedBy: user.id })
        .onConflictDoUpdate({ target: [pagePermissions.pageId, pagePermissions.userId], set: { role: input.role, grantedBy: user.id } })
        .run();
      // Their role may be lower than the one they had.
      app.collab.closeUsers([existing.id]);
      audit(db, req, { action: "page.shared", target: pageTarget(page), details: { with: personLabel(existing), role: input.role } });
      return { shared: true };
    }
    // One invitation per address and page: inviting again sends a new link.
    db.delete(invitations)
      .where(and(eq(invitations.pageId, page.id), eq(invitations.email, input.email), isNull(invitations.usedAt)))
      .run();
    const token = newToken();
    const invitation = db
      .insert(invitations)
      .values({
        id: randomUUID(),
        tokenHash: hashToken(token),
        email: input.email,
        role: "guest",
        pageId: page.id,
        pageRole: input.role,
        createdBy: user.id,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      })
      .returning()
      .get();
    const url = `${app.config.appUrl}/invite/${token}`;
    let emailed = false;
    if (app.mailer.enabled()) {
      const locale = (isLocale(user.locale) ? user.locale : "en") as Locale;
      const title = page.title || tIn(locale, "common.untitled");
      try {
        await app.mailer.send({
          to: input.email,
          locale,
          subject: tIn(locale, "mail.guestInviteSubject", { name: user.name, title }),
          text: tIn(locale, "mail.guestInviteBody", { name: user.name, title }),
          action: { label: tIn(locale, "mail.guestInviteAction"), url },
          footer: tIn(locale, "mail.inviteFooter"),
        });
        emailed = true;
      } catch (err) {
        req.log.warn({ err }, "Couldn't send a guest invitation e-mail");
      }
    }
    audit(db, req, { action: "page.guest_invited", target: pageTarget(page), details: { email: input.email, role: input.role } });
    // The link is shown once (only its hash is kept), to be sent another way when there is no e-mail.
    return { shared: false, invitation: toPendingGuest(invitation), url, emailed };
  });

  app.delete<{ Params: { id: string; invitationId: string } }>("/:id/guests/:invitationId", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "full");
    const gone = db
      .delete(invitations)
      .where(and(eq(invitations.id, req.params.invitationId), eq(invitations.pageId, req.params.id), isNull(invitations.usedAt)))
      .returning()
      .get();
    if (gone)
      audit(db, req, { action: "user.invitation_revoked", target: { type: "invitation", id: gone.id, label: gone.email }, details: { pageId: req.params.id } });
    return { ok: true };
  });

  // --- Public link ---

  const linkInfo = (l: typeof publicLinks.$inferSelect): PublicLinkInfo => ({
    token: l.token,
    includeSubpages: l.includeSubpages,
    url: `${app.config.appUrl}/p/${l.token}`,
    ...protectionInfo(l),
    site: siteInfo(db, app.config.appUrl, l),
    leftOut: leftOutOfLink(db, l),
  });

  const sitePolicy = (): PublicSitePolicy => {
    const s = getInstanceSettings(db);
    return { sites: s.publicSites, domains: s.publicSites && s.siteDomains };
  };

  /**
   * Whoever saves the link of an account that is disabled or gone takes it over: what it publishes of other pages goes by the rights
   * of whoever made it, who has none any more. Its address, its protection and its mini-site stay. But when the page, or one below it,
   * shows a block that this account couldn't read, the link stays as it is: that person may have put the block there and know the
   * address, and saving a setting would publish it without a word. Of an account that is gone nobody knows what it could read.
   */
  const takenOver = (link: typeof publicLinks.$inferSelect | undefined, page: PageMeta, userId: string): { createdBy?: string } => {
    if (!link) return {};
    const active = link.createdBy && db.select({ id: users.id }).from(users).where(and(eq(users.id, link.createdBy), eq(users.disabled, false))).get();
    if (active || !readsAllShown(db, link.createdBy, subtreeIds(db, page), (id) => linkReaches(db, link, id))) return {};
    return { createdBy: userId };
  };

  app.get<{ Params: { id: string } }>("/:id/public-link", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "full");
    const link = db.select().from(publicLinks).where(eq(publicLinks.pageId, req.params.id)).get();
    return { link: link ? linkInfo(link) : null, sitePolicy: sitePolicy() };
  });

  // The public link as a mini-site: on or off, its title, description, image, colour and domain.
  app.put<{ Params: { id: string } }>("/:id/public-link/site", async (req) => {
    const user = requireUser(req);
    const input = parseBody(publicSiteInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const link = db.select().from(publicLinks).where(eq(publicLinks.pageId, req.params.id)).get();
    if (!link) throw notFound();
    const policy = sitePolicy();
    if (input.enabled && !policy.sites) throw new HttpError(403, "sites_off", t("site.off"));
    const changes: Partial<typeof publicLinks.$inferInsert> = takenOver(link, page, user.id);
    if (input.enabled !== undefined) changes.site = input.enabled;
    // A site is made of the page and its subpages.
    if (input.enabled) changes.includeSubpages = true;
    if (input.title !== undefined) changes.siteTitle = input.title || null;
    if (input.description !== undefined) changes.siteDescription = input.description || null;
    if (input.accent !== undefined) changes.siteAccent = input.accent;
    if (input.imageId !== undefined) {
      if (input.imageId) {
        const a = db.select().from(attachments).where(eq(attachments.id, input.imageId)).get();
        // An image a browser shows, as for covers (SVG or HEIC files are only ever downloaded, see sendAttachment).
        if (!a || a.pageId !== req.params.id || !(COVER_IMAGE_TYPES as readonly string[]).includes(a.mimeType)) {
          throw new HttpError(400, "bad_image", t("site.badImage"));
        }
      }
      changes.siteImage = input.imageId;
    }
    if (input.domain !== undefined) {
      const domain = input.domain === null ? null : normalizeSiteDomain(input.domain);
      if (domain) {
        if (!policy.domains) throw new HttpError(403, "site_domains_off", t("site.domainsOff"));
        if (!isSiteDomain(domain) || domain === new URL(app.config.appUrl).hostname) throw new HttpError(400, "bad_domain", t("site.badDomain"));
        const other = db.select({ pageId: publicLinks.pageId }).from(publicLinks).where(eq(publicLinks.siteDomain, domain)).get();
        if (other && other.pageId !== req.params.id) throw new HttpError(409, "domain_taken", t("site.domainTaken"));
      }
      changes.siteDomain = domain;
    }
    const updated = Object.keys(changes).length ? db.update(publicLinks).set(changes).where(eq(publicLinks.pageId, req.params.id)).returning().get()! : link;
    if (Object.keys(changes).length) {
      audit(db, req, {
        action: "page.public_link_changed",
        target: pageTarget(page),
        details: {
          site: updated.site,
          siteDomain: updated.siteDomain,
          keys: Object.keys(changes).filter((key) => key !== "createdBy"),
          ...(changes.createdBy ? { takenOver: true } : {}),
        },
      });
    }
    return { link: linkInfo(updated) };
  });

  app.put<{ Params: { id: string } }>("/:id/public-link", async (req) => {
    const user = requireUser(req);
    const input = parseBody(publicLinkInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    const before = db.select().from(publicLinks).where(eq(publicLinks.pageId, req.params.id)).get();
    const protection = await protectionUpdate(input);
    const taken = takenOver(before, page, user.id);
    const changes = { ...taken, ...protection, ...(input.includeSubpages !== undefined && { includeSubpages: input.includeSubpages }) };
    const link = db
      .insert(publicLinks)
      .values({ pageId: req.params.id, token: newToken(), includeSubpages: input.includeSubpages ?? true, createdBy: user.id, ...protection })
      .onConflictDoUpdate({ target: publicLinks.pageId, set: Object.keys(changes).length ? changes : { pageId: req.params.id } })
      .returning()
      .get();
    const info = linkInfo(link);
    const facts = { includeSubpages: link.includeSubpages, password: info.hasPassword, expiresAt: info.expiresAt, ...(taken.createdBy ? { takenOver: true } : {}) };
    if (!before) audit(db, req, { action: "page.public_link_created", target: pageTarget(page), details: facts });
    else if (Object.keys(changes).length) audit(db, req, { action: "page.public_link_changed", target: pageTarget(page), details: facts });
    return { link: info };
  });

  app.delete<{ Params: { id: string } }>("/:id/public-link", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "full");
    if (db.delete(publicLinks).where(eq(publicLinks.pageId, req.params.id)).run().changes) {
      audit(db, req, { action: "page.public_link_removed", target: pageTarget(page) });
    }
    return { ok: true };
  });
};

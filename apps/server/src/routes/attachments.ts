import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { eq, inArray, like } from "drizzle-orm";
import type * as Y from "yjs";
import { countFileBlocks, listAttachments, removeDeletedFile, renameFileBlocks, sendAttachment, storeAttachment, type AttachmentRow } from "../attachments.js";
import { attachmentUses, removeFileBlocks, withoutFileCells, type AttachmentUses } from "../attachment-uses.js";
import { fromAutomation, rowSnapshot, type RowChange } from "../automations.js";
import { guestForbidden, isGuest } from "../guests.js";
import { changeOrigin } from "../origin.js";
import { attachments, pages } from "../db/schema.js";
import { CONTENT_FIELD, editContent, readContent } from "../collab.js";
import { MAX_TEXT } from "../extract.js";
import { importCaller } from "../image-import.js";
import { assertConfirmed, removalGuard } from "../property-guard.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { assertUnlocked, isLocked } from "../locks.js";
import { getPageRole, pageReader, requirePageRole } from "../permissions.js";
import { isSyncedSpace } from "../spaces-move.js";
import { audit } from "../audit.js";
import { atLeast, listText, plainFileName, renameAttachmentInput, renamedFilename, t } from "@whispmind/shared";

export const attachmentRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const dataDir = app.config.dataDir;

  app.get<{ Params: { id: string } }>("/pages/:id/attachments", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "viewer");
    return { attachments: listAttachments(db, req.params.id) };
  });

  app.post<{ Params: { id: string }; Querystring: { insert?: string } }>("/pages/:id/attachments", async (req) => {
    const user = requireUser(req);
    requirePageRole(db, user.id, req.params.id, "editor");
    const file = await req.file();
    if (!file) throw new HttpError(400, "no_file", t("error.noFile"));
    return storeAttachment(app, { pageId: req.params.id, userId: user.id, file, insert: req.query.insert === "true" });
  });

  /** The pages among `uses` the user can see, those in the trash included (they can be restored). */
  const shownPages = (userId: string, uses: AttachmentUses) => {
    const reader = pageReader(db, userId);
    return (uses.pageIds.size ? db.select({ id: pages.id, title: pages.title }).from(pages).where(inArray(pages.id, [...uses.pageIds])).all() : [])
      .filter((p) => atLeast(reader.role(p.id, { includeTrashed: true }), "viewer"))
      .map((p) => ({ ...p, trashed: !reader.role(p.id) }));
  };

  /**
   * In the desktop app, a space kept in sync with a server leaves its files to that server: only the server sees every
   * page that may show them, and a deletion made here would be made there too.
   */
  const refuseSynced = (page: { workspaceId: string }) => {
    if (isSyncedSpace(db, page.workspaceId)) throw new HttpError(409, "file_space_synced", t("error.fileSpaceSynced"));
  };

  /**
   * Deletes the file's row (its highlights and sweep notes go with it), then the stored file, and logs it. While a
   * backup or an export reads the files, the stored file is removed once it is done (files.ts); a file still being
   * written is left to the orphan cleaner.
   */
  async function removeAttachment(req: FastifyRequest, a: AttachmentRow, page: { id: string; title: string }) {
    db.delete(attachments).where(eq(attachments.id, a.id)).run();
    await removeDeletedFile(db, dataDir, a.id).catch((err) => req.log.warn({ err }, "Couldn't remove a deleted file"));
    audit(db, req, { action: "file.deleted", target: { type: "page", id: page.id, label: page.title }, details: { file: a.filename } });
  }

  /**
   * Both deletion routes read the whole database (attachmentUses): 30 a minute for each token or person, as agents'
   * calls (MCP) all come from this server's own address.
   */
  const deletionLimit = { config: { rateLimit: { max: 30, timeWindow: "1 minute", keyGenerator: importCaller } } };

  // Deletes a page's file for good, once nothing uses it any more: no page (its cover, its content as stored and as it
  // is being edited right now, a file cell, in the trash too), mini-site, shared template, comment… Older versions of
  // pages don't count. Kept for scripts and the MCP tool delete_attachment; the app uses DELETE /attachments/:id.
  app.delete<{ Params: { id: string; attachmentId: string } }>("/pages/:id/attachments/:attachmentId", deletionLimit, async (req) => {
    const user = requireUser(req);
    if (isGuest(user)) throw guestForbidden();
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.attachmentId)).get();
    if (!a || a.pageId !== page.id) throw notFound();
    assertUnlocked(page);
    refuseSynced(page);
    const uses = attachmentUses(db, app.collab, a.id, { history: false });
    if (uses.pageIds.size) {
      // Only pages the user can see are named.
      const seen = shownPages(user.id, uses);
      const names = seen.map((p) => `"${p.title}" (${p.id})`);
      if (seen.length < uses.pageIds.size) names.push(t("error.attachmentInUseHidden"));
      throw new HttpError(409, "attachment_in_use", t("error.attachmentInUse", { count: uses.pageIds.size, pages: listText(names) }));
    }
    if (uses.elsewhere) throw new HttpError(409, "attachment_in_use", t("error.fileInUseElsewhere"));
    assertConfirmed(removalGuard(req.query), { name: a.filename, page: page.title });
    await removeAttachment(req, a, page);
    return { ok: true, deleted: { id: a.id, filename: a.filename } };
  });

  // "?noredirect": sent from here even when downloads go straight to the bucket (see sendAttachment).
  app.get<{ Params: { id: string }; Querystring: { download?: string; noredirect?: string } }>("/attachments/:id", async (req, reply) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    requirePageRole(db, user.id, a.pageId, "viewer");
    return sendAttachment(reply, dataDir, a, req.query.download !== undefined, req.headers.range, { redirect: req.query.noredirect === undefined });
  });

  // What a link to a file is, so the app opens it the right way (PDF viewer, image viewer or download).
  app.get<{ Params: { id: string } }>("/attachments/:id/info", async (req) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    requirePageRole(db, user.id, a.pageId, "viewer");
    return { attachment: { id: a.id, filename: plainFileName(a.filename), mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}` } };
  });

  // The text that was read from a file for the search: null while it waits (pending), or when there is none to read.
  app.get<{ Params: { id: string } }>("/attachments/:id/text", async (req) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    requirePageRole(db, user.id, a.pageId, "viewer");
    return {
      attachment: { id: a.id, filename: plainFileName(a.filename), mimeType: a.mimeType, size: a.size, pageId: a.pageId },
      status: a.textStatus,
      text: a.text,
      cut: (a.text?.length ?? 0) >= MAX_TEXT,
    };
  });

  /**
   * Renames a file (an editor of its page): the name it downloads under, and the title of the blocks that show it
   * under its old name, in every page the user can edit. A block given a title of its own keeps it. The extension
   * stays (added back when left out). Limited per address, as the other routes that change things on a click.
   */
  app.patch<{ Params: { id: string } }>("/attachments/:id", { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } }, async (req) => {
    const user = requireUser(req);
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
    if (!a) throw notFound();
    const { page } = requirePageRole(db, user.id, a.pageId, "editor");
    assertUnlocked(page);
    const filename = renamedFilename(a.filename, parseBody(renameAttachmentInput, req.body).filename);
    if (!filename) throw new HttpError(400, "invalid_filename", t("error.fileNameRequired"));
    let blocks = 0;
    if (filename !== a.filename) {
      db.update(attachments).set({ filename }).where(eq(attachments.id, a.id)).run();
      const url = `/api/attachments/${a.id}`;
      // The pages that show the file: its own, the ones whose content links to it, and the ones being edited now.
      const stored = db
        .select({ id: pages.id })
        .from(pages)
        .where(like(pages.contentJson, `%${url}%`))
        .all()
        .map((p) => p.id);
      for (const pageId of new Set([a.pageId, ...stored, ...app.collab.documents.keys()])) {
        if (!atLeast(getPageRole(db, user.id, pageId), "editor") || isLocked(db, pageId)) continue;
        if (!countFileBlocks(readContent(app.collab, db, pageId), a.id, a.filename)) continue;
        const rename = (doc: Y.Doc) =>
          doc.transact(() => {
            blocks += renameFileBlocks(doc.getXmlFragment(CONTENT_FIELD), a.id, a.filename, filename);
          });
        await editContent(app.collab, db, pageId, rename, user.id);
      }
    }
    return { attachment: { id: a.id, filename, mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}` }, blocks };
  });

  /**
   * "Delete file": deletes a file for good, its row (with its highlights) and the stored file (an editor of its page).
   * `page`: the page it is deleted from (an editor of it too), whose blocks and file cells showing it go with it.
   * Refused (409 file_in_use) while anything else still shows it: another page, a cover, a template, a comment… naming
   * only the pages the user can see. Older versions of pages don't count: they show it missing afterwards. Refused to
   * guests and to API tokens (guests.ts, api-tokens.ts). A row's file cells changed this way set off its automations.
   */
  app.delete<{ Params: { id: string }; Querystring: { page?: string } }>(
    "/attachments/:id",
    deletionLimit,
    async (req, reply) => {
      const user = requireUser(req);
      if (isGuest(user)) throw guestForbidden();
      const a = db.select().from(attachments).where(eq(attachments.id, req.params.id)).get();
      if (!a) throw notFound();
      const { page: own } = requirePageRole(db, user.id, a.pageId, "editor");
      const from = req.query.page && req.query.page !== own.id ? requirePageRole(db, user.id, req.query.page, "editor").page : own;
      assertUnlocked(own);
      assertUnlocked(from);
      refuseSynced(own);
      const except = req.query.page ? from.id : null;
      const inUse = () => {
        const uses = attachmentUses(db, app.collab, a.id, { except, history: false });
        if (!uses.pageIds.size && !uses.elsewhere) return null;
        const shown = shownPages(user.id, uses);
        const names = shown.map((p) => {
          const title = p.title || t("common.untitled");
          return p.trashed ? t("error.fileInTrash", { title }) : title;
        });
        return {
          error: "file_in_use",
          message: names.length ? t("error.fileInUse", { pages: listText(names) }) : t("error.fileInUseElsewhere"),
          pages: shown,
          elsewhere: uses.pageIds.size - shown.length + uses.elsewhere,
        };
      };
      const refused = inUse();
      if (refused) return reply.status(409).send(refused);
      let blocks = 0;
      let cells = 0;
      let changedRow: RowChange | null = null;
      if (except) {
        const remove = (doc: Y.Doc) =>
          doc.transact(() => {
            blocks += removeFileBlocks(doc.getXmlFragment(CONTENT_FIELD), a.id);
          });
        if (JSON.stringify(readContent(app.collab, db, from.id)).includes(a.id)) await editContent(app.collab, db, from.id, remove, user.id);
        const props = db.select({ props: pages.props }).from(pages).where(eq(pages.id, from.id)).get()?.props;
        if (props) {
          const kept = withoutFileCells(props, a.id);
          if (kept.removed) {
            cells = kept.removed;
            // A row's cells, as automations see them before and after (not when an automation's step deletes the file).
            const database = from.kind === "row" && from.parentId && !fromAutomation(req) ? from.parentId : null;
            const before = database ? rowSnapshot(db, database, from.id) : null;
            db.update(pages).set({ props: kept.props, updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, from.id)).run();
            const after = database && before ? rowSnapshot(db, database, from.id) : null;
            if (database && before && after) changedRow = { databaseId: database, rowId: from.id, before, after, ...changeOrigin(req) };
          }
        }
      }
      // Looked for again right before it goes: something may have started showing it meanwhile.
      const late = inUse();
      if (!late) await removeAttachment(req, a, own);
      // The cell changed either way.
      if (changedRow) await app.automations.rowChanged(changedRow);
      if (late) return reply.status(409).send(late);
      return { deleted: true, blocks, cells };
    },
  );
};

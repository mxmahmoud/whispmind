import type { FastifyPluginAsync } from "fastify";
import { eq, like } from "drizzle-orm";
import { attachmentReferences, countFileBlocks, listAttachments, renameFileBlocks, sendAttachment, storeAttachment } from "../attachments.js";
import { attachments, pages } from "../db/schema.js";
import { CONTENT_FIELD, editContent, readContent } from "../collab.js";
import { fileStore, isFileBusy } from "../files.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { assertUnlocked, isLocked } from "../locks.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { audit } from "../audit.js";
import { atLeast, renameAttachmentInput, renamedFilename, t } from "@whispmind/shared";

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

  // Deletes a file for good, once no page uses it any more: not its cover, its content (as stored, and as it is being
  // edited right now) or a file cell, in the trash too.
  app.delete<{ Params: { id: string; attachmentId: string } }>("/pages/:id/attachments/:attachmentId", async (req) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "editor");
    const a = db.select().from(attachments).where(eq(attachments.id, req.params.attachmentId)).get();
    if (!a || a.pageId !== page.id) throw notFound();
    assertUnlocked(page);
    const users = attachmentReferences(db, a.id, 20, app.collab);
    if (users.length) {
      // Only pages the user can see are named.
      const seen = users.filter((p) => atLeast(getPageRole(db, user.id, p.id, { includeTrashed: true }), "viewer"));
      const names = seen.map((p) => `"${p.title}" (${p.id})`);
      if (seen.length < users.length) names.push(t("error.attachmentInUseHidden"));
      throw new HttpError(409, "attachment_in_use", t("error.attachmentInUse", { count: users.length, pages: names.join(", ") }));
    }
    db.delete(attachments).where(eq(attachments.id, a.id)).run();
    // A file still being written is left to the orphan cleaner.
    if (!isFileBusy(a.id)) await fileStore(dataDir).remove(a.id).catch((err) => req.log.warn({ err }, "Couldn't remove a deleted file"));
    audit(db, req, { action: "file.deleted", target: { type: "page", id: page.id, label: page.title }, details: { file: a.filename } });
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
    return { attachment: { id: a.id, filename: a.filename, mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}` } };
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
        await editContent(app.collab, db, pageId, (doc) =>
          doc.transact(() => {
            blocks += renameFileBlocks(doc.getXmlFragment(CONTENT_FIELD), a.id, a.filename, filename);
          }),
        );
      }
    }
    return { attachment: { id: a.id, filename, mimeType: a.mimeType, size: a.size, url: `/api/attachments/${a.id}` }, blocks };
  });
};

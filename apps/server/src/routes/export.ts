import type { FastifyPluginAsync } from "fastify";
import { t, WORKSPACE_ROLES } from "@whispmind/shared";
import { workspaces } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { aboutMe } from "../about-me.js";
import { exportPagesZip, safeName } from "../export.js";
import { fullBackupZip } from "../backups.js";
import { notFound, requireAdmin, requireUser } from "../http.js";
import { isInternal } from "../internal.js";
import { leftElsewhere, listWorkspacePages } from "../pages.js";
import { requirePageRole, requireWorkspaceRole } from "../permissions.js";
import { attachmentHeader } from "./databases.js";
import { audit } from "../audit.js";

const today = () => new Date().toISOString().slice(0, 10);

/** Markdown exports of pages and workspaces, and the admin's full backup. */
export const exportRoutes: FastifyPluginAsync = async (app) => {
  const { db } = app;

  // A page and its subpages (and databases), as Markdown / CSV files in a zip.
  app.get<{ Params: { id: string } }>("/pages/:id/export", async (req, reply) => {
    const user = requireUser(req);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    await app.collab.flushPendingStores();
    const zip = exportPagesZip(db, app.config.dataDir, user.id, [page]);
    audit(db, req, { action: "export.page", target: { type: "page", id: page.id, label: page.title } });
    return reply
      .header("content-type", "application/zip")
      .header("content-disposition", attachmentHeader(`${safeName(page.title)}.zip`))
      .send(zip.outputStream);
  });

  // Every page of a workspace the user can see.
  app.get<{ Params: { id: string } }>("/workspaces/:id/export", async (req, reply) => {
    const user = requireUser(req);
    requireWorkspaceRole(db, user.id, req.params.id, WORKSPACE_ROLES);
    const ws = db.select().from(workspaces).where(eq(workspaces.id, req.params.id)).get();
    if (!ws) throw notFound();
    await app.collab.flushPendingStores();
    // The pages at the top, and what an earlier version left below a page, or in a database, of another space: the export of that one
    // doesn't hold it, and so it would be in none. A row that names no database is one that such a database let go of (see
    // letGoOfOtherSpaces).
    const all = listWorkspacePages(db, ws.id, { rows: true });
    const own = new Set(all.map((p) => p.id));
    const roots = all.filter((p) => !p.parentId || (!own.has(p.parentId) && leftElsewhere(db, p.id)));
    // What they wrote about themselves is with their own pages, for them alone: not for a token, which can't read it elsewhere either.
    const about = ws.kind === "personal" && ws.createdBy === user.id && !req.tokenScope && !isInternal(req.headers) ? aboutMe(db, user.id) : "";
    const beside = about ? [{ name: safeName(t("ai.about.title")), text: about }] : [];
    const zip = exportPagesZip(db, app.config.dataDir, user.id, roots, { beside });
    audit(db, req, { action: "export.workspace", target: { type: "workspace", id: ws.id, label: ws.name } });
    const name = ws.kind === "personal" ? t("workspace.personal") : safeName(ws.name);
    return reply
      .header("content-type", "application/zip")
      .header("content-disposition", attachmentHeader(`${name} ${today()}.zip`))
      .send(zip.outputStream);
  });

  // Full backup: a consistent copy of the database and every file of /data. Restoring = unzipping into /data.
  app.get("/admin/backup", async (req, reply) => {
    requireAdmin(req);
    const { stream, cleanup } = await fullBackupZip(app);
    audit(db, req, { action: "export.backup" });
    reply.raw.on("close", cleanup);
    return reply
      .header("content-type", "application/zip")
      .header("content-disposition", attachmentHeader(`whispmind-backup-${today()}.zip`))
      .send(stream);
  });
};

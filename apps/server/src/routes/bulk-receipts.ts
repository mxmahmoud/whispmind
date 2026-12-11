import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireAdmin, HttpError, notFound, parseBody } from "../http.js";
import { LEGACY_SESSION_COOKIE, SESSION_COOKIE } from "../auth/sessions.js";
import { requirePageRole } from "../permissions.js";
import { eq } from "drizzle-orm";
import { pages } from "../db/schema.js";
import { findReceipt } from "../bulk-row-receipts.js";
import { bulkId, operationId, normalizeOperationId } from "../bulk-row-contract.js";

const closure = z.object({
  userId: bulkId, databaseId: bulkId, operationId,
  reason: z.enum(["outcome_unverifiable", "partial_effects_reconciled"]),
  acknowledgeUnknownEffects: z.literal(true),
  priorExecutorStopped: z.literal(true),
}).strict();

export const bulkReceiptAdminRoutes: FastifyPluginAsync = async app => {
  app.addHook("preHandler", async req => {
    requireAdmin(req);
    if (req.tokenScope || !(req.cookies[SESSION_COOKIE] ?? req.cookies[LEGACY_SESSION_COOKIE]))
      throw new HttpError(403, "admin_session_required", "Administrative session required.");
  });
  const lifecycle = () => {
    if (!app.bulkLifecycle) throw new HttpError(409, "bulk_admission_closed", "Bulk admission is closed.");
    return app.bulkLifecycle;
  };
  app.get("/", async (_req, reply) => {
    reply.header("Cache-Control", "no-store");
    return lifecycle().preview();
  });
  app.post("/compact", async req => {
    parseBody(z.object({ confirm: z.literal(true) }).strict(), req.body);
    return lifecycle().compact(requireAdmin(req).id);
  });
  app.post("/close-unknown", async req => {
    const admin = requireAdmin(req);
    const input = parseBody(closure, req.body);
    const key = { userId: input.userId, databaseId: input.databaseId, operationId: normalizeOperationId(input.operationId) };
    // Admin status alone does not grant content access. Database access is checked even when the row is absent.
    const database = requirePageRole(app.db, admin.id, key.databaseId, "editor").page;
    if (database.kind !== "database") throw notFound();
    const receipt = findReceipt(app.db, key);
    if (!receipt) throw notFound();
    const row = app.db.select().from(pages).where(eq(pages.id, receipt.rowId)).get();
    if (row) {
      const current = requirePageRole(app.db, admin.id, row.id, "editor").page;
      if (current.kind !== "row" || current.parentId !== key.databaseId || current.template) throw notFound();
    }
    return lifecycle().closeUnknown(admin.id, key, input.reason);
  });
};

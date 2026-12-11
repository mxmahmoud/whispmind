import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { atLeast } from "@whispmind/shared";
import { operationId as operationIdSchema, normalizeOperationId, MAX_BULK_ROWS } from "../bulk-row-contract.js";
import { findReceipt } from "../bulk-row-receipts.js";
import { parseBody, requireUser, notFound } from "../http.js";
import { getPageRole, requirePageRole } from "../permissions.js";

const statusInput = z.object({ operationIds: z.array(operationIdSchema).min(1).max(MAX_BULK_ROWS) }).strict();

/**
 * Read-only receipt status for the caller's own operations in one database. Never reserves, replays or issues.
 * "unknown" means no retained receipt: it does not prove the operation never ran.
 */
export const bulkReceiptStatusRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  app.post<{ Params: { id: string } }>("/:id/bulk-receipts/status", async (req, reply) => {
    const user = requireUser(req);
    const input = parseBody(statusInput, req.body);
    const { page } = requirePageRole(db, user.id, req.params.id, "viewer");
    if (page.kind !== "database") throw notFound();
    reply.header("Cache-Control", "no-store");
    return {
      databaseId: page.id,
      receipts: input.operationIds.map((operationId) => {
        const receipt = findReceipt(db, { userId: user.id, databaseId: page.id, operationId: normalizeOperationId(operationId) });
        if (!receipt) return { operationId, status: "unknown" };
        const visible = atLeast(getPageRole(db, user.id, receipt.rowId), "viewer");
        const row = visible ? { rowId: receipt.rowId } : {};
        const base = { operationId, kind: receipt.kind };
        if (receipt.phase === "committed") return { ...base, status: receipt.historicalRevision ? "committed" : "indeterminate", ...(receipt.historicalRevision ? {} : { code: "operation_incomplete" }), ...row };
        if (receipt.phase === "conflict") return { ...base, status: "conflict", code: "stale_revision" };
        if (receipt.phase === "closed_unknown") return { ...base, status: "indeterminate", code: "operation_reconciled_unknown", ...row };
        return { ...base, status: "indeterminate", code: "operation_incomplete", ...row };
      }),
    };
  });
};

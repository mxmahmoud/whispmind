import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { DatabaseProperty } from "@whispmind/shared";
import type { Db, DbLike } from "./db/index.js";
import { bulkRowReceipts, pages } from "./db/schema.js";
import { HttpError, notFound } from "./http.js";
import type { BulkResult } from "./bulk-row-contract.js";

import { type BulkLifecycle, RECEIPT_LIMIT, SCOPED_RECEIPT_LIMIT } from "./bulk-lifecycle.js";

type Receipt = typeof bulkRowReceipts.$inferSelect;
export type ReceiptKey = Pick<Receipt, "userId" | "databaseId" | "operationId">;
type Reservation = Pick<Receipt, "kind" | "rowId" | "digest"> & ReceiptKey;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}

export function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

function where(key: ReceiptKey) {
  return and(eq(bulkRowReceipts.userId, key.userId), eq(bulkRowReceipts.databaseId, key.databaseId), eq(bulkRowReceipts.operationId, key.operationId));
}

export function findReceipt(db: DbLike, key: ReceiptKey): Receipt | undefined {
  return db.select().from(bulkRowReceipts).where(where(key)).get();
}

/** Durable reservation before any native side effect. A unique key and immediate transaction exclude racing writers. */
export function reserveReceipt(db: Db, input: Reservation, lifecycle: BulkLifecycle): { fresh: boolean; receipt: Receipt } {
  return db.transaction(tx => {
    const prior = findReceipt(tx, input);
    if (prior) return { fresh: false, receipt: prior };
    const provenance = lifecycle.admit(tx, input, input.kind === "create" ? { kind: "create" } : { kind: "update", rowId: input.rowId });
    const total = tx.select({ n: sql<number>`count(*)` }).from(bulkRowReceipts).get()!.n;
    const scoped = tx.select({ n: sql<number>`count(*)` }).from(bulkRowReceipts)
      .where(and(eq(bulkRowReceipts.userId, input.userId), eq(bulkRowReceipts.databaseId, input.databaseId))).get()!.n;
    if (total >= RECEIPT_LIMIT || scoped >= SCOPED_RECEIPT_LIMIT) {
      throw new HttpError(409, "receipt_capacity", "Bulk receipt capacity reached; existing operation keys are retained.");
    }
    tx.insert(bulkRowReceipts).values({ ...input, ...provenance, phase: "reserved" }).run();
    return { fresh: true, receipt: findReceipt(tx, input)! };
  }, { behavior: "immediate" });
}

export function markCore(db: DbLike, key: ReceiptKey) {
  db.update(bulkRowReceipts).set({ phase: "core" }).where(where(key)).run();
}

export function markConflict(db: DbLike, key: ReceiptKey, lifecycle: BulkLifecycle) {
  lifecycle.resolve(db, key, "conflict");
}

export function completeReceipt(db: DbLike, key: ReceiptKey, historicalRevision: string, lifecycle: BulkLifecycle) {
  lifecycle.resolve(db, key, "committed", historicalRevision);
}

/** Stored editable state, not a millisecond timestamp or a calculated/display projection. */
export function rowRevision(db: DbLike, databaseId: string, rowId: string, properties: DatabaseProperty[]): string {
  const row = db.select({
    id: pages.id, parentId: pages.parentId, workspaceId: pages.workspaceId, kind: pages.kind,
    title: pages.title, props: pages.props, locked: pages.locked, template: pages.template,
    deletedAt: pages.deletedAt, syncClock: pages.syncClock,
  }).from(pages).where(eq(pages.id, rowId)).get();
  if (!row || row.parentId !== databaseId || row.kind !== "row" || row.template || row.deletedAt) throw notFound();
  return digest({ version: 1, row: { ...row, props: row.props ?? {} }, properties });
}

/** Only call after checking current native target and relation access. No receipt is a permission grant. */
export function priorResult(receipt: Receipt, expectedDigest: string, visibleRow: boolean): BulkResult {
  if (receipt.digest !== expectedDigest) return { status: "conflict", code: "operation_key_conflict" };
  if (receipt.phase === "conflict") return { status: "conflict", code: "stale_revision" };
  if (receipt.phase === "committed") {
    if (!visibleRow) throw notFound();
    // A receipt fault must not turn an incomplete historical result into a confirmed replay.
    if (!receipt.historicalRevision) return { status: "indeterminate", code: "operation_incomplete", rowId: receipt.rowId, retryable: false };
    return { status: "replayed", rowId: receipt.rowId, historicalRevision: receipt.historicalRevision };
  }
  if (receipt.phase === "closed_unknown") return { status: "indeterminate", code: "operation_reconciled_unknown", retryable: false, ...(visibleRow ? { rowId: receipt.rowId } : {}) };
  return { status: "indeterminate", code: "operation_incomplete", ...(visibleRow ? { rowId: receipt.rowId } : {}) };
}

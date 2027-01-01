import { z } from "zod";
import { V2_ID } from "./bulk-lifecycle.js";

export const MAX_BULK_ROWS = 100;
export const MAX_BULK_BYTES = 256 * 1024;
export const MAX_ITEM_BYTES = 32 * 1024;
export const MAX_MARKDOWN_BYTES = 16 * 1024;
export const BULK_BUDGET_MS = 15_000;
export const bulkId = z.string().min(1).max(64);
// A portable string schema, preserving Zod's UUID forms and a disjoint canonical V2 namespace.
export const operationId = z.string().regex(/^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|[fF]{8}-[fF]{4}-[fF]{4}-[fF]{4}-[fF]{12}|v2\.[0-9a-f]{32}\.[0-9a-f]{32}\.[0-9a-f]{64})(?![\s\S])/);
export const issuanceTarget = z.union([
  z.object({ kind: z.literal("create") }).strict(),
  z.object({ kind: z.literal("update"), rowId: bulkId }).strict(),
]);
export const issuanceTargets = z.array(issuanceTarget).min(1).max(MAX_BULK_ROWS);
export const issuanceRequest = z.object({ targets: issuanceTargets }).strict();
export const normalizeOperationId = (id: string) => V2_ID.test(id) ? id : id.toLowerCase();
export function identityStop(code: string | undefined): string | undefined {
  switch (code) {
    case "legacy_admission_closed":
    case "operation_identity_retired":
    case "invalid_operation_identity": return "previous_identity_refused";
    case "bulk_admission_closed": return "admission_closed";
  }
}
export const nonRetryableTail = (code: string) => ["previous_identity_refused", "admission_closed"].includes(code);
export const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const conflictPolicy = z.enum(["require_revision", "unconditional_patch"]);
export const bulkValues = z.record(z.string().min(1).max(200), z.unknown());
// As the row routes (rowInput): an emoji, or "icon:<id>" of an uploaded icon as query_database and read_page return it,
// so that a row's icon read can be written back; at most 64 characters. null clears it (on creation: no icon, even
// from a template).
export const bulkIcon = z.string().max(64).nullable().optional();
/** Only for a script that has to know what became of a write: without one, the row is written as by the tools for one row, and no receipt is kept. */
const ownIdentity = operationId.optional().describe("For scripts: from issue_bulk_operation_ids.");
export const bulkCreateItem = z.object({
  operationId: ownIdentity,
  values: bulkValues,
  icon: bulkIcon,
  markdown: z.string().max(MAX_MARKDOWN_BYTES).optional(),
}).strict();
export const bulkUpdateItem = z.object({
  operationId: ownIdentity,
  rowId: bulkId,
  values: bulkValues,
  icon: bulkIcon,
  expectedRevision: revision.optional(),
}).strict();
export const bulkOperation = z.object({
  operationId,
  expectedRevision: revision.optional(),
  conflictPolicy: conflictPolicy.optional(),
}).strict();

export type BulkOperation = z.infer<typeof bulkOperation>;
export type BulkResult = {
  status: "committed" | "replayed" | "rejected" | "conflict" | "indeterminate" | "not_attempted";
  rowId?: string;
  historicalRevision?: string;
  /** The row was made without the database's default template; not said again when the item is replayed. */
  templateLeftOut?: boolean;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
};

export function bytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value), "utf8");
}

export function itemLimitError(item: { values: Record<string, unknown>; icon?: string | null; markdown?: string }): string | null {
  // Native cell schemas accept shallow scalars, arrays and structured dates/files. Bound traversal
  // before digest canonicalization; deeply nested arbitrary JSON is not a supported cell value.
  const pending: { value: unknown; depth: number }[] = [{ value: item.values, depth: 0 }];
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (depth > 8) return "invalid_cell_shape";
    if (value !== null && typeof value === "object") {
      for (const child of Object.values(value)) pending.push({ value: child, depth: depth + 1 });
    }
  }
  if (bytes(item) > MAX_ITEM_BYTES) return "item_too_large";
  if (Object.keys(item.values).length > 100) return "too_many_properties";
  if (item.markdown !== undefined && Buffer.byteLength(item.markdown, "utf8") > MAX_MARKDOWN_BYTES) return "markdown_too_large";
  // Nested values are validated by the native cell schemas. Reject prototype-sensitive property keys before name resolution.
  if (Object.keys(item.values).some(k => k === "__proto__" || k === "constructor" || k === "prototype")) return "invalid_property_key";
  return null;
}

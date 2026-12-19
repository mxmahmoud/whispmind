import { createHash } from "node:crypto";

/** Source IDs are opaque except for UUID normalization at the API boundary. A scope distinguishes
 * properties and linked tabs whose IDs are not globally unique. Never key on a display name. */
export interface ImportIdentity {
  workspaceId: string;
  kind: "page" | "database" | "row" | "synced" | "property" | "attachment" | "view" | "linked_view";
  sourceId: string;
  scopeId?: string;
}

/** The expected local state before a pending unit, or the actual result of a completed unit.
 * No record is a legacy/unknown baseline, never permission to adopt current local state. */
export type ImportUnitState =
  | { status: "pending"; baseline: string }
  | { status: "complete"; baseline: string; sourceRevision: string };

/** A view's state may also record that an editor reviewed it. The flag never changes what a refresh import may
 * overwrite: the baseline still decides that. A refresh that applies the source again writes a new state, without it. */
export type ImportViewState = ImportUnitState & { reviewed?: true };

/** Internal durable page binding. Its location is the one actually created by the importer.
 * Files are reserved before writing storage and marked complete with the attachment row. */
export interface ImportFileState {
  slot: string;
  id: string;
  status: "pending" | "complete";
}

export interface ImportPageProvenance {
  version: 1;
  parentId: string | null;
  kind: "page" | "database" | "row" | "block";
  /** Bound only after verifying single-source ownership; not a local mutation baseline. */
  dataSourceId?: string;
  metadata: ImportUnitState;
  cells?: ImportUnitState;
  content?: ImportUnitState;
  files?: Record<string, ImportFileState>;
}

export type ImportUnit = "metadata" | "schema" | "cells" | "content" | "attachment" | "view";
export type ImportConflictReason =
  | "unavailable"
  | "moved"
  | "locked"
  | "legacy"
  | "local_edit"
  | "incomplete_source"
  | "interrupted"
  | "collaborative_replacement";

export type ImportMutationDecision =
  | { action: "create" }
  | { action: "apply" }
  | { action: "skip"; reason: "unchanged" }
  | { action: "conflict"; reason: ImportConflictReason };

export interface ImportDiagnostic {
  identity: ImportIdentity;
  unit: ImportUnit;
  outcome: "imported" | "converted" | "degraded" | "omitted" | "unresolved" | "conflict";
  code: string;
}

type Target =
  | { status: "new" }
  | { status: "blocked"; reason: "unavailable" | "moved" | "locked" }
  | { status: "existing"; state: ImportUnitState | null; current: string; legacyRevision?: string | null };

/** Fingerprint an explicit JSON projection, not a whole DB row or a raw remote response. Object key
 * order is immaterial; array order, null and missing values remain distinct. */
export function importFingerprint(value: unknown): string {
  const json = JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
  if (json === undefined) throw new Error("Missing import fingerprint value");
  return "v1:" + createHash("sha256").update(json).digest("hex");
}

export const viewFingerprint = (view: { name: string; type: string; config: unknown; position: number; databaseId: string;
  ownerPageId: string | null; ownerBlockId: string | null; orphanedAt: number | null }) =>
  importFingerprint({ name: view.name, type: view.type, config: view.config, position: view.position,
    databaseId: view.databaseId, ownerPageId: view.ownerPageId, ownerBlockId: view.ownerBlockId, orphanedAt: view.orphanedAt });

const validFingerprint = (value: string) => /^v1:[a-f0-9]{64}$/.test(value);

/** A decision is not a write permit. Resolve identity (including tombstones), check permissions,
 * locks and actual local state again at the mutation boundary. For SQL units, commit the result
 * and completed provenance together; after ambiguous interruption, do not certify a baseline.
 * A matching fingerprint does not fence offline Yjs updates. Existing collaborative content must
 * never be destructively replaced. Only non-destructive initialization of a pending unit is eligible. */
export function decideImportMutation(input: {
  target: Target;
  sourceRevision: string;
  sourceComplete: boolean;
  refresh: boolean;
  mode: "transactional" | "collaborative";
  canInitializeContent?: boolean;
}): ImportMutationDecision {
  const { target, sourceRevision, sourceComplete, refresh, mode } = input;
  if (!sourceComplete || !sourceRevision) return { action: "conflict", reason: "incomplete_source" };
  if (target.status === "blocked") return { action: "conflict", reason: target.reason };
  if (target.status === "new") return { action: "create" };
  const { state, current } = target;
  if (!state) {
    return !refresh && target.legacyRevision === sourceRevision
      ? { action: "skip", reason: "unchanged" }
      : { action: "conflict", reason: "legacy" };
  }
  if ((state.status !== "pending" && state.status !== "complete") || !validFingerprint(state.baseline) || !validFingerprint(current)) {
    return { action: "conflict", reason: "interrupted" };
  }
  if (state.status === "complete" && !refresh && state.sourceRevision === sourceRevision) return { action: "skip", reason: "unchanged" };
  if (state.baseline !== current) return { action: "conflict", reason: "local_edit" };
  if (mode === "collaborative" && (state.status !== "pending" || !input.canInitializeContent)) {
    return { action: "conflict", reason: "collaborative_replacement" };
  }
  return { action: "apply" };
}

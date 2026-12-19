import { and, eq } from "drizzle-orm";
import type { DatabaseProperty, DatabaseViewInfo } from "@whispmind/shared";
import type { DbLike } from "../db/index.js";
import { databaseViews, notionViewLinks } from "../db/schema.js";
import { viewFingerprint } from "./provenance.js";
import type { FilterEvidence } from "./view-convert.js";

type NativeView = typeof databaseViews.$inferSelect;
type Link = typeof notionViewLinks.$inferSelect;

function matches(view: NativeView, link: Link | null | undefined) {
  return !!link && view.orphanedAt === null && link.viewId === view.id && link.databaseId === view.databaseId &&
    link.ownerPageId === view.ownerPageId && link.ownerBlockId === view.ownerBlockId;
}

/** A non-sensitive projection only. No source IDs, operands or provenance leave the server here. */
export function importedViewState(view: NativeView, link: Link | null | undefined): DatabaseViewInfo["importState"] {
  if (!link || !matches(view, link)) return undefined;
  if (link.provenance.reviewed) return "converted";
  if (link.provenance.status !== "complete" || link.provenance.baseline !== viewFingerprint(view)) return "locally_modified";
  return link.diagnostics.length ? "degraded" : "converted";
}

/** An editor confirms the view's current settings: its warning stops. The stored baseline and diagnostics stay as they
 * are, so a refresh import still refuses to overwrite a view that differs from what it recorded. Nothing happens for a
 * view that was never imported. */
export function markImportedViewReviewed(db: DbLike, viewId: string) {
  const view = db.select().from(databaseViews).where(eq(databaseViews.id, viewId)).get();
  if (!view) return;
  const link = db.select().from(notionViewLinks).where(eq(notionViewLinks.viewId, view.id)).get();
  if (!link || !matches(view, link) || link.provenance.reviewed) return;
  db.update(notionViewLinks).set({ provenance: { ...link.provenance, reviewed: true } }).where(eq(notionViewLinks.viewId, view.id)).run();
}

/** Recheck property and option existence before disclosing even sanitized condition evidence. */
function redactEvidence(evidence: FilterEvidence, properties: DatabaseProperty[]): FilterEvidence {
  if (evidence.kind === "and" || evidence.kind === "or") return { ...evidence,
    conditions: evidence.conditions.map(condition => redactEvidence(condition, properties)) };
  if (evidence.kind !== "predicate") return evidence;
  const property = properties.find(p => p.id === evidence.propertyId);
  if (!property) {
    const { propertyId: _id, ...rest } = evidence;
    return { ...rest, operand: "redacted" };
  }
  const operand = evidence.operand;
  if (typeof operand === "object" && !property.config.options?.some(o => o.id === operand.nativeOptionId)) {
    return { ...evidence, operand: "redacted" };
  }
  return evidence;
}

/** Call only after the existing native read authorizes the source and actual linked host.
 * Return details to editors for remediation, not to public, desktop or generic export projections.
 * The caller's already projected native config is the effective filter, including identity redaction. */
export function describeImportedViews(db: DbLike, databaseId: string, views: DatabaseViewInfo[], properties: DatabaseProperty[],
  owner?: { pageId: string; blockId: string }) {
  return views.map(view => {
    const row = db.select().from(databaseViews).where(and(eq(databaseViews.id, view.id), eq(databaseViews.databaseId, databaseId))).get();
    const link = db.select().from(notionViewLinks).where(eq(notionViewLinks.viewId, view.id)).get();
    if (!row || !link || !matches(row, link) || row.ownerPageId !== (owner?.pageId ?? null) ||
        row.ownerBlockId !== (owner?.blockId ?? null) || !link.diagnostics.length) return view;
    return { ...view, importDiagnostics: {
      databaseId, ...(owner ? { hostPageId: owner.pageId, linkId: owner.blockId } : {}), viewId: view.id,
      locallyModified: link.provenance.baseline !== viewFingerprint(row),
      mayShowMoreAuthorizedRows: link.diagnostics.some(issue => issue.mayShowMoreRows),
      issues: link.diagnostics.map(issue => ({ ...issue,
        ...(issue.sourceConfiguration ? { sourceConfiguration: redactEvidence(issue.sourceConfiguration, properties) } : {}) })),
      effectiveFilter: { filters: view.config.filters ?? [], filterMode: view.config.filterMode ?? "and",
        ...(view.config.filterGroup ? { filterGroup: view.config.filterGroup } : {}), simpleFilters: view.config.simpleFilters ?? [] }, effectiveSorts: view.config.sorts ?? [],
    } };
  });
}

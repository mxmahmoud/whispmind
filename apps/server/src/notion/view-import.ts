import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { databaseViews, notionViewLinks } from "../db/schema.js";
import { canReadAs, listProperties, validateIdentityConfig, viewScope } from "../databases.js";
import { readContent } from "../collab.js";
import { pageBlocks } from "../dashboard-blocks.js";
import { viewSettingsError, validatePreviewSelection } from "../view-settings.js";
import { ImportGuard, ImportWriteConflict, complete, type ImportTarget } from "./import-guard.js";
import { decideImportMutation, importFingerprint, viewFingerprint, type ImportDiagnostic, type ImportIdentity } from "./provenance.js";
import { convertNotionView, type ViewConversionContext } from "./view-convert.js";
import { notionObjectId } from "./fidelity-api.js";

type SourceView = Record<string, unknown>;

export interface ViewImportScope {
  database: ImportTarget;
  containerId: string;
  dataSourceId: string;
  host?: ImportTarget;
  linkId?: string;
}

/** An importer-owned linked identity is opaque to native projections, and stable across retry.
 * It is not authority to create or recreate a collaborative block. */
export const importedLinkId = (hostId: string, sourceContainerId: string) =>
  importFingerprint(["notion-linked-block", hostId, sourceContainerId]).slice(3, 35);

function checkScope(guard: ImportGuard, scope: ViewImportScope) {
  const { database, host, linkId } = scope;
  const reason = guard.reason(database, !host);
  if (reason) throw new ImportWriteConflict(reason);
  if (guard.link(database.key)?.provenance?.dataSourceId !== scope.dataSourceId) throw new ImportWriteConflict("legacy");
  if (host) {
    const hostReason = guard.reason(host);
    if (hostReason) throw new ImportWriteConflict(hostReason);
    if (!linkId) throw new ImportWriteConflict("incomplete_source");
    const found = pageBlocks(readContent(guard.collab, guard.db, host.id))
      .filter(b => b.node.type === "databaseBlock" && b.node.attrs?.linkId === linkId);
    if (found.length !== 1 || found[0]!.node.attrs?.linked !== true || found[0]!.node.attrs?.pageId !== database.id) {
      throw new ImportWriteConflict("unavailable");
    }
  } else if (linkId) throw new ImportWriteConflict("incomplete_source");
}

/** All SQL mutations, native permission/lock checks, settings validation and completed provenance
 * share a transaction. A deleted or locally modified native tab is never recreated or adopted. */
export function persistImportedViews(guard: ImportGuard, scope: ViewImportScope, sourceViews: readonly SourceView[],
  context: () => ViewConversionContext, report: (diagnostic: ImportDiagnostic, index: number, name?: string) => void) {
  const { db } = guard;
  const owner = scope.host && scope.linkId ? { pageId: scope.host.id, blockId: scope.linkId } : undefined;
  const kind = owner ? "linked_view" as const : "view" as const;
  const scopeId = scope.containerId;
  const ids = new Set<string>();
  for (const [index, raw] of sourceViews.entries()) {
    const sourceId = notionObjectId(raw.id);
    const parent = raw.parent as { type?: string; database_id?: unknown } | undefined;
    const identity: ImportIdentity = { workspaceId: guard.workspaceId, kind, scopeId, sourceId: sourceId ?? "unresolved" };
    const emit = (outcome: ImportDiagnostic["outcome"], code: string, name?: string) => report({ identity, unit: "view", outcome, code }, index, name);
    if (!sourceId || ids.has(sourceId) || parent?.type !== "database_id" ||
        notionObjectId(parent.database_id) !== scopeId || notionObjectId(raw.data_source_id) !== scope.dataSourceId) {
      emit("unresolved", "incomplete_view_identity");
      continue;
    }
    ids.add(sourceId);
    // The documented retrieve response carries explicit nulls for absent filters/sorts/configuration.
    // An omitted field is incomplete coverage, not permission to certify an empty imported setting.
    if (!["filter", "sorts", "configuration"].every(key => Object.hasOwn(raw, key) && raw[key] !== undefined)) {
      emit("unresolved", "incomplete_view_metadata");
      continue;
    }
    try {
      const result = db.transaction(() => {
        checkScope(guard, scope);
        const ctx = context();
        const converted = convertNotionView(raw, ctx);
        if (converted.outcome === "omitted") return { outcome: "omitted" as const, code: converted.issues[0]?.reason ?? "unsupported_view" };
        const key = and(eq(notionViewLinks.workspaceId, guard.workspaceId), eq(notionViewLinks.kind, kind),
          eq(notionViewLinks.scopeId, scopeId), eq(notionViewLinks.sourceId, sourceId));
        const link = db.select().from(notionViewLinks).where(key).get();
        const current = link && db.select().from(databaseViews).where(eq(databaseViews.id, link.viewId)).get();
        if (link && (!current || current.orphanedAt !== null || current.databaseId !== scope.database.id ||
            current.ownerPageId !== (owner?.pageId ?? null) || current.ownerBlockId !== (owner?.blockId ?? null) ||
            link.databaseId !== current.databaseId || link.ownerPageId !== current.ownerPageId || link.ownerBlockId !== current.ownerBlockId)) {
          throw new ImportWriteConflict(current ? "moved" : "unavailable");
        }
        const config = converted.config;
        // Hash an explicit source settings projection, not raw API objects or credentials.
        const revision = importFingerprint({ name: raw.name, type: raw.type, filter: raw.filter, quick_filters: raw.quick_filters,
          sorts: raw.sorts, configuration: raw.configuration, converted: config, issues: converted.issues });
        const decision = decideImportMutation({
          target: current && link ? { status: "existing", state: link.provenance, current: viewFingerprint(current) } : { status: "new" },
          sourceRevision: revision, sourceComplete: true, refresh: guard.refresh, mode: "transactional",
        });
        if (decision.action === "conflict") throw new ImportWriteConflict(decision.reason);
        if (decision.action === "skip") {
          if (current && link && link.provenance.baseline !== viewFingerprint(current)) throw new ImportWriteConflict("local_edit");
          return null;
        }
        const properties = listProperties(db, scope.database.id);
        const invalid = viewSettingsError({ properties, rows: [] }, config);
        if (invalid) throw new ImportWriteConflict("incomplete_source");
        validatePreviewSelection(properties, converted.type, config.previewPropertyId);
        validateIdentityConfig(db, properties, config, canReadAs(db, guard.userId));
        const siblings = db.select().from(databaseViews).where(viewScope(scope.database.id, owner)).all();
        if (siblings.some(v => v.id !== current?.id && v.name.toLowerCase() === converted.name.toLowerCase())) {
          throw new ImportWriteConflict("local_edit");
        }
        const value = { name: converted.name, type: converted.type, config: { ...config } };
        const id = current?.id ?? randomUUID();
        if (current) db.update(databaseViews).set(value).where(eq(databaseViews.id, id)).run();
        else db.insert(databaseViews).values({ id, databaseId: scope.database.id, ...value,
          ownerPageId: owner?.pageId ?? null, ownerBlockId: owner?.blockId ?? null,
          position: Math.max(-1, ...siblings.map(v => v.position)) + 1 }).run();
        const saved = db.select().from(databaseViews).where(eq(databaseViews.id, id)).get()!;
        const record = { provenance: complete(viewFingerprint(saved), revision), diagnostics: converted.issues };
        if (link) db.update(notionViewLinks).set(record).where(key).run();
        else db.insert(notionViewLinks).values({ workspaceId: identity.workspaceId, kind, sourceId, scopeId, viewId: id, databaseId: saved.databaseId,
          ownerPageId: saved.ownerPageId, ownerBlockId: saved.ownerBlockId, ...record }).run();
        return { outcome: converted.outcome, code: converted.issues[0]?.reason ?? "native_view", name: converted.name };
      });
      if (result) emit(result.outcome, result.code, result.name);
    } catch (error) {
      if (!(error instanceof ImportWriteConflict)) throw error;
      emit("conflict", error.reason);
    }
  }
}

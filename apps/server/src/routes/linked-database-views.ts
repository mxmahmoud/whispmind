import { describeImportedViews, markImportedViewReviewed } from "../notion/view-diagnostics.js";
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { FastifyPluginAsync } from "fastify";
import { and, eq } from "drizzle-orm";
import { atLeast, canGroupBy, calcFunctionsFor, mergeViewConfig, t, viewConfigSchema, type DatabaseData, type DatabaseViewInfo, type ViewConfig, type ViewOwner } from "@whispmind/shared";
import { databaseViews, pages } from "../db/schema.js";
import { listViews, loadDatabase, canReadAs, listProperties, validateIdentityConfig, projectIdentityViews } from "../databases.js";
import { readContent, insertPageBlock, type ProseMirrorNode } from "../collab.js";
import { requirePageRole, getPageRole } from "../permissions.js";
import { assertUnlocked } from "../locks.js";
import { notFound, parseBody, requireUser } from "../http.js";
import { recordAgentVersion } from "../history.js";
import { linkedCreate, linkedAdd, linkedUpdate } from "../linked-view-contract.js";
import { viewSettings, viewSettingsError, validateBodyPreview, validateRowLimit, validatePreviewSelection, withOptionIds } from "../view-settings.js";
import { pageBlocks, placementTarget, checkNestedRetry, contentRevision, conflict, invalid, type BlockAddress } from "../dashboard-blocks.js";

import { visibleLayoutBlock } from "../dashboard-layout-access.js";

function linkedBlocks(doc: ProseMirrorNode) {
  return pageBlocks(doc).flatMap(({ node, path }) => {
    const a = node.attrs;
    if (node.type !== "databaseBlock" || a?.linked !== true || typeof a.linkId !== "string" || !a.linkId) return [];
    return [{ databaseId: typeof a.pageId === "string" ? a.pageId : null, linkId: a.linkId, blockId: typeof a.blockId === "string" ? a.blockId : null, path }];
  });
}

function verifiedBlock(doc: ProseMirrorNode, databaseId: string, linkId: string) {
  const matches = linkedBlocks(doc).filter(b => b.linkId === linkId);
  if (matches.length > 1 || (matches.length === 1 && matches[0]!.databaseId !== databaseId)) throw conflict("Linked block identity is ambiguous or already in use.");
  return matches[0];
}

/** Deterministic, bounded native view ID, scoped to the owner tuple and a creation key. */
function viewId(databaseId: string, owner: ViewOwner, key: string, first: boolean) {
  return createHash("sha256").update(JSON.stringify(["linked-mcp-v1", databaseId, owner.pageId, owner.blockId, first, key])).digest("hex").slice(0, 32);
}

function checkConfig(data: DatabaseData, config: ViewConfig) {
  // Validate supported settings using the same schema and native filter semantics as ordinary MCP views.
  const settings = parseBody(viewSettings, Object.fromEntries(Object.entries(config).filter(([key]) => key in viewSettings.shape)));
  const error = viewSettingsError(data, settings);
  if (error) throw invalid(error);
  if (settings.groupBy && !data.properties.some(p => p.id === settings.groupBy && canGroupBy(p.type))) throw invalid("Unsupported grouping property.");
  for (const entries of [settings.columns ?? [], settings.sorts ?? []]) {
    if (new Set(entries.map(e => e.propertyId)).size !== entries.length) throw invalid("Duplicate property in columns or sorts.");
  }
  for (const [propertyId, calculation] of Object.entries(settings.calculations ?? {})) {
    const prop = data.properties.find(p => p.id === propertyId)!;
    if (prop.type !== "rollup" && !calcFunctionsFor(prop.type).includes(calculation)) throw invalid("Unsupported calculation for this property.");
  }
}

function sameRequest(view: DatabaseViewInfo, input: { name?: string; type?: string; config?: ViewConfig }) {
  return (input.name === undefined || input.name === view.name) &&
    (input.type === undefined || input.type === view.type) &&
    Object.entries(input.config ?? {}).every(([k, v]) => isDeepStrictEqual(view.config[k as keyof ViewConfig], v));
}

export const linkedDatabaseViewRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;
  const source = (userId: string, databaseId: string) => {
    const access = requirePageRole(db, userId, databaseId, "viewer");
    if (access.page.kind !== "database") throw notFound();
    return access;
  };
  const host = (userId: string, pageId: string, edit: boolean) => {
    const access = requirePageRole(db, userId, pageId, edit ? "editor" : "viewer");
    if (access.page.kind === "database" || access.page.kind === "block") throw notFound();
    return access;
  };
  const context = (userId: string, databaseId: string, owner: ViewOwner) => {
    const access = source(userId, databaseId);
    const target = host(userId, owner.pageId, !atLeast(access.role, "editor"));
    assertUnlocked(target.page);
    const block = verifiedBlock(readContent(app.collab, db, owner.pageId), databaseId, owner.blockId);
    if (!block) throw notFound();
    return { data: loadDatabase(db, access.page, access.role, canReadAs(db, userId)), block };
  };
  const owned = (databaseId: string, owner: ViewOwner) => listViews(db, databaseId, owner);
  const projected = (userId: string, databaseId: string, views: DatabaseViewInfo[]) =>
    projectIdentityViews(db, listProperties(db, databaseId), views, canReadAs(db, userId)).views;
  const checkIdentityConfig = (userId: string, data: DatabaseData, config: ViewConfig) => {
    checkConfig(data, config);
    validateIdentityConfig(db, data.properties, config, canReadAs(db, userId));
  };
  const ownerRows = (owner: ViewOwner) => db.select().from(databaseViews).where(and(eq(databaseViews.ownerPageId, owner.pageId), eq(databaseViews.ownerBlockId, owner.blockId))).all();
  const checkOwner = (databaseId: string, owner: ViewOwner) => {
    const rows = ownerRows(owner);
    if (rows.some(v => v.databaseId !== databaseId)) throw conflict("Linked block identity is already in use.");
    return rows;
  };
  const checkName = (views: DatabaseViewInfo[], name: string, except?: string) => {
    if (views.some(v => v.id !== except && v.name.toLowerCase() === name.toLowerCase())) throw conflict("A local view with this name already exists.");
  };
  const insertView = (databaseId: string, owner: ViewOwner, view: DatabaseViewInfo) => {
    if (db.select({ id: databaseViews.id }).from(databaseViews).where(eq(databaseViews.id, view.id)).get()) throw conflict("View creation identity is already in use.");
    db.insert(databaseViews).values({ ...view, databaseId, ownerPageId: owner.pageId, ownerBlockId: owner.blockId, config: { ...view.config } }).run();
  };
  const result = (userId: string, doc: ProseMirrorNode, databaseId: string, owner: ViewOwner) => {
    const block = verifiedBlock(doc, databaseId, owner.blockId);
    if (!block) throw notFound();
    return { ...block, views: projected(userId, databaseId, owned(databaseId, owner)) };
  };

  app.get<{ Params: { id: string }; Querystring: { importDiagnostics?: string } }>("/:id/linked-database-views", async (req, reply) => {
    if (req.query.importDiagnostics === "1") reply.header("cache-control", "private, no-store");
    const user = requireUser(req);
    const { id } = req.params;
    const target = host(user.id, id, false);
    const doc = readContent(app.collab, db, id);
    const blocks = linkedBlocks(doc);
    const counts = new Map<string, number>();
    for (const block of blocks) counts.set(block.linkId, (counts.get(block.linkId) ?? 0) + 1);
    return {
      revision: contentRevision(doc),
      topLevelBlockCount: doc.content?.length ?? 0,
      blocks: blocks.flatMap(block => {
        if (!block.databaseId || counts.get(block.linkId) !== 1) return [];
        const role = getPageRole(db, user.id, block.databaseId);
        if (!atLeast(role, "viewer")) return [];
        const access = requirePageRole(db, user.id, block.databaseId, "viewer");
        if (access.page.kind !== "database") return [];
        const owner = { pageId: id, blockId: block.linkId };
        const projectedViews = projected(user.id, block.databaseId, owned(block.databaseId, owner));
        const canEditViews = !target.page.locked && (atLeast(access.role, "editor") || atLeast(target.role, "editor")) &&
          ownerRows(owner).every(view => view.databaseId === block.databaseId);
        const views = req.query.importDiagnostics === "1" && canEditViews
          ? describeImportedViews(db, block.databaseId, projectedViews, listProperties(db, block.databaseId), owner)
          : projectedViews;
        return [{ ...block, views, initialized: views.length > 0, canEditViews }];
      }),
    };
  });

  app.post<{ Params: { id: string } }>("/:id/linked-database-views", async (req) => {
    const user = requireUser(req);
    const input = parseBody(linkedCreate, req.body);
    const pageId = req.params.id;
    const { databaseId, linkId } = input;
    if (!/^[A-Za-z0-9_-]+$/.test(linkId)) throw invalid("Use letters, digits, hyphens or underscores for a new linked block ID.");
    const owner = { pageId, blockId: linkId };
    const prepare = () => {
      assertUnlocked(host(user.id, pageId, true).page);
      const access = source(user.id, databaseId);
      const data = loadDatabase(db, access.page, access.role, canReadAs(db, user.id));
      const first = listViews(db, databaseId)[0];
      const config = { ...first?.config, ...(input.config ? withOptionIds(data.properties, input.config) : {}) };
      checkIdentityConfig(user.id, data, config);
      validatePreviewSelection(data.properties, input.type ?? first?.type ?? "table", input.config?.previewPropertyId);
      validateBodyPreview(input.type ?? first?.type ?? "table", input.config?.bodyPreview);
      validateRowLimit(input.type ?? first?.type ?? "table", input.config?.rowLimit);
      return { id: viewId(databaseId, owner, "", true), name: input.name ?? first?.name ?? t("view.defaultTable"), type: input.type ?? first?.type ?? "table", config, position: 0 };
    };
    assertUnlocked(host(user.id, pageId, true).page);
    source(user.id, databaseId);
    const blockId = randomUUID();
    let inserted = false;
    await insertPageBlock(app.collab, db, pageId, { type: "databaseBlock", attrs: { pageId: databaseId, linked: true, linkId, blockId } }, (doc, verify) => {
      // Recheck access and current content at the mutation boundary, including in an open editor.
      assertUnlocked(host(user.id, pageId, true).page);
      source(user.id, databaseId);
      const blocks = pageBlocks(doc);
      const canAnchor = (block: BlockAddress) => visibleLayoutBlock(db, user.id, blocks, block);
      const existing = verifiedBlock(doc, databaseId, linkId);
      const rows = checkOwner(databaseId, owner);
      const views = owned(databaseId, owner);
      if (existing) {
        checkNestedRetry(doc, existing.path, input.placement, canAnchor);
        if (views.length) {
          if (!sameRequest(views[0]!, input)) throw conflict("Block already exists with different settings; list and update it explicitly.");
        } else {
          if (input.placement?.parentColumnId !== undefined && input.placement.expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; list again before initializing a nested view.");
          insertView(databaseId, owner, prepare());
        }
        return null;
      }
      const target = placementTarget(doc, input.placement, canAnchor);
      verify(target);
      if (blocks.some(b => b.node.attrs?.blockId === blockId)) throw conflict("Native block identity already in use.");
      const first = prepare();
      // Persist the first view before making the block visible to a live editor. An ambiguous missing block
      // must not be silently restored: native orphan markers are not a creation receipt.
      if (rows.length) {
        if (rows.length !== 1 || rows[0]!.orphanedAt !== null || views[0]?.id !== first.id || !sameRequest(views[0]!, input)) throw conflict("Existing linked-view state requires explicit reconciliation.");
        if (!input.recoverPending || input.placement?.expectedRevision !== contentRevision(doc)) throw conflict("Matching view exists without a block. List the page and explicitly recover with a fresh guarded placement.");
      } else {
        if (input.recoverPending) throw conflict("No matching pending view to recover.");
        insertView(databaseId, owner, first);
      }
      inserted = true;
      return target;
    });
    // The returned result is from the actual current document, not a reconstruction of the request.
    const doc = readContent(app.collab, db, pageId);
    assertUnlocked(host(user.id, pageId, true).page);
    source(user.id, databaseId);
    if (inserted) {
      recordAgentVersion(db, pageId, doc, user.id);
      db.update(pages).set({ updatedAt: new Date(), updatedBy: user.id }).where(eq(pages.id, pageId)).run();
    }
    return result(user.id, doc, databaseId, owner);
  });

  app.post<{ Params: { id: string } }>("/:id/linked-database-views/tabs", async (req) => {
    const user = requireUser(req);
    const input = parseBody(linkedAdd, req.body);
    const { databaseId, linkId, requestId, name, type } = input;
    const owner = { pageId: req.params.id, blockId: linkId };
    const { data } = context(user.id, databaseId, owner);
    const config = withOptionIds(data.properties, input.config ?? {});
    checkOwner(databaseId, owner);
    checkIdentityConfig(user.id, data, config);
    validatePreviewSelection(data.properties, type, config.previewPropertyId);
    validateBodyPreview(type, config.bodyPreview);
    validateRowLimit(type, config.rowLimit);
    const views = owned(databaseId, owner);
    const id = viewId(databaseId, owner, requestId, false);
    const existing = views.find(v => v.id === id);
    if (existing) {
      if (!sameRequest(existing, input)) throw conflict("View creation ID was used with different settings.");
      return projected(user.id, databaseId, [existing])[0]!;
    }
    checkName(views, name);
    insertView(databaseId, owner, { id, name, type, config, position: Math.max(-1, ...views.map(v => v.position)) + 1 });
    return projected(user.id, databaseId, owned(databaseId, owner)).find(v => v.id === id)!;
  });

  app.patch<{ Params: { id: string } }>("/:id/linked-database-views/tabs", async (req) => {
    const user = requireUser(req);
    const input = parseBody(linkedUpdate, req.body);
    const { databaseId, linkId, viewId: id, name, type } = input;
    const owner = { pageId: req.params.id, blockId: linkId };
    const { data } = context(user.id, databaseId, owner);
    const config = input.config ? withOptionIds(data.properties, input.config) : undefined;
    checkOwner(databaseId, owner);
    const views = owned(databaseId, owner);
    const view = views.find(v => v.id === id);
    if (!view) throw notFound();
    if (name === undefined && type === undefined && config === undefined && !input.markImportReviewed) throw invalid("Supply a name, type, configuration or markImportReviewed.");
    if (name !== undefined) checkName(views, name, id);
    const merged = { ...(config ? mergeViewConfig(view.config, config) : view.config) };
    parseBody(viewConfigSchema, merged);
    checkIdentityConfig(user.id, data, merged);
    validatePreviewSelection(data.properties, type ?? view.type, config?.previewPropertyId);
    validateBodyPreview(type ?? view.type, config?.bodyPreview);
    validateRowLimit(type ?? view.type, config?.rowLimit);
    db.update(databaseViews).set({ ...(name !== undefined ? { name } : {}), ...(type !== undefined ? { type } : {}), config: merged }).where(eq(databaseViews.id, id)).run();
    if (input.markImportReviewed) markImportedViewReviewed(db, id);
    return projected(user.id, databaseId, owned(databaseId, owner)).find(v => v.id === id)!;
  });
};

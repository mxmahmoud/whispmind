import path from "node:path";
import { pathToFileURL } from "node:url";
import type { FastifyPluginAsync } from "fastify";
import { eq } from "drizzle-orm";
import { pluginNodeName, type DatabaseProperty } from "@whispmind/shared";
import { insertPageBlock, readContent, updatePageBlockAttributes, type ProseMirrorNode } from "../collab.js";
import { checkNestedRetry, conflict, contentRevision, invalid, pageBlocks, placementTarget, samePath, type BlockAddress } from "../dashboard-blocks.js";
import { visibleLayoutBlock } from "../dashboard-layout-access.js";
import { listProperties, listViews } from "../databases.js";
import { pages } from "../db/schema.js";
import { recordAgentVersion, recordSnapshot } from "../history.js";
import { HttpError, notFound, parseBody, requireUser } from "../http.js";
import { assertUnlocked } from "../locks.js";
import { MAP_RADIUS, mapBlockCreate, mapBlockUpdate } from "../map-block-contract.js";
import { getPageRole, requirePageRole } from "../permissions.js";
import { builtinPluginsDir } from "../plugins.js";

/** The block of the Map plugin, which ships with Whispmind: no other plugin can take its id. */
const MAP_NODE = pluginNodeName("map", "map");

/** What a map shows, as the plugin keeps it: JSON in a string. */
function mapData(node: ProseMirrorNode): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(String(node.attrs?.data ?? "{}"));
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
const nativeId = (node: ProseMirrorNode) => (typeof node.attrs?.blockId === "string" ? node.attrs.blockId : null);

/** Lists, adds and sets up the maps of a page, for agents: in the app, the block does it itself. blocks/delete removes one. */
export const mapBlockRoutes: FastifyPluginAsync = async (app) => {
  const db = app.db;

  const host = (userId: string, pageId: string, edit: boolean) => {
    const { page } = requirePageRole(db, userId, pageId, edit ? "editor" : "viewer");
    // The hidden page of a synced block is read as any other, and read_page asks for its maps. They are added and set up on pages only.
    if (page.kind === "database" || (edit && page.kind === "block")) throw notFound();
    if (!edit) return;
    assertUnlocked(page);
    if (!app.plugins.propertyType("map", "place")) throw new HttpError(409, "plugin_disabled", "The Map plugin is off: an administrator can turn it on.");
  };

  /** The database that a map is to show: one this person can read, in which the plugin finds coordinates. */
  const checkSource = async (userId: string, databaseId: string) => {
    if (requirePageRole(db, userId, databaseId, "viewer").page.kind !== "database") throw notFound();
    const { detectColumns } = (await import(pathToFileURL(path.join(builtinPluginsDir(), "map", "columns.js")).href)) as { detectColumns: (properties: DatabaseProperty[]) => { sources: unknown[] } };
    if (!detectColumns(listProperties(db, databaseId)).sources.length)
      throw invalid("This database has no column for coordinates: add one of the type place, or two number columns named Latitude and Longitude.");
  };
  /** Whether a map can show the rows of a view: one of the database's own, not one of a linked view elsewhere. */
  const hasView = (databaseId: string, viewId: unknown) => listViews(db, databaseId).some((view) => view.id === viewId);
  const checkView = (userId: string, databaseId: unknown, viewId: string) => {
    if (typeof databaseId !== "string" || !requirePageRole(db, userId, databaseId, "viewer") || !hasView(databaseId, viewId)) throw invalid("This database has no such view.");
  };

  const list = (userId: string, pageId: string) => {
    const doc = readContent(app.collab, db, pageId);
    const maps = pageBlocks(doc).filter((b) => b.node.type === MAP_NODE);
    return {
      revision: contentRevision(doc),
      blocks: maps.map(({ node, path }) => {
        const { databaseId, viewId, radius } = mapData(node);
        const open = typeof databaseId === "string" && !!getPageRole(db, userId, databaseId);
        return {
          blockId: nativeId(node),
          path,
          // Null for a map that isn't set up, and for a database that this person can't open.
          databaseId: open ? databaseId : null,
          // Null when it shows every row, as it does once the view is gone.
          viewId: open && viewId !== undefined && hasView(databaseId, viewId) ? viewId : null,
          radius: typeof radius === "number" ? radius : MAP_RADIUS,
        };
      }),
    };
  };
  const answer = (userId: string, pageId: string, blockId: string) => {
    const { revision, blocks } = list(userId, pageId);
    return { ...blocks.find((block) => block.blockId === blockId), revision };
  };
  const record = (userId: string, pageId: string) => {
    recordAgentVersion(db, pageId, readContent(app.collab, db, pageId), userId);
    db.update(pages).set({ updatedAt: new Date(), updatedBy: userId }).where(eq(pages.id, pageId)).run();
  };

  app.get<{ Params: { id: string } }>("/:id/map-blocks", async (req) => {
    const user = requireUser(req);
    host(user.id, req.params.id, false);
    return list(user.id, req.params.id);
  });

  app.post<{ Params: { id: string } }>("/:id/map-blocks", async (req) => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const { blockId, expectedRevision, placement, ...data } = parseBody(mapBlockCreate, req.body);
    host(user.id, pageId, true);
    await checkSource(user.id, data.databaseId);
    if (data.viewId !== undefined) checkView(user.id, data.databaseId, data.viewId);
    if (placement?.expectedRevision !== undefined && placement.expectedRevision !== expectedRevision) throw invalid("Placement and page revisions differ.");
    const at = placement && { ...placement, expectedRevision };
    let inserted = false;
    await insertPageBlock(app.collab, db, pageId, { type: MAP_NODE, attrs: { data: JSON.stringify(data), blockId } }, (doc, verify) => {
      // Asked again as it is written: the first answer may be old by now.
      host(user.id, pageId, true);
      requirePageRole(db, user.id, data.databaseId, "viewer");
      const blocks = pageBlocks(doc);
      const canAnchor = (block: BlockAddress) => visibleLayoutBlock(db, user.id, blocks, block);
      const [existing, ...others] = blocks.filter((b) => b.node.attrs?.blockId === blockId);
      if (existing) {
        const now = mapData(existing.node);
        if (others.length || existing.node.type !== MAP_NODE || now.databaseId !== data.databaseId || now.viewId !== data.viewId || now.radius !== data.radius)
          throw conflict("This block ID is used already, for something else: read the page and reconcile.");
        checkNestedRetry(doc, existing.path, at, canAnchor);
        return null;
      }
      if (expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; read it again before adding.");
      const target = placementTarget(doc, at, canAnchor);
      verify(target);
      inserted = true;
      return target;
    });
    if (inserted) record(user.id, pageId);
    return answer(user.id, pageId, blockId);
  });

  app.patch<{ Params: { id: string } }>("/:id/map-blocks", async (req) => {
    const user = requireUser(req);
    const pageId = req.params.id;
    const { blockId, expectedRevision, path: at, viewId, ...changes } = parseBody(mapBlockUpdate, req.body);
    if (changes.databaseId === undefined && changes.radius === undefined && viewId === undefined) throw invalid("Give databaseId, radius or viewId.");
    if (at && !mapBlockCreate.shape.blockId.safeParse(blockId).success) throw invalid("A map without an ID takes a new UUID.");
    host(user.id, pageId, true);
    if (changes.databaseId !== undefined) await checkSource(user.id, changes.databaseId);
    let changed = false;
    await updatePageBlockAttributes(app.collab, db, pageId, (doc) => {
      host(user.id, pageId, true);
      if (changes.databaseId !== undefined) requirePageRole(db, user.id, changes.databaseId, "viewer");
      if (expectedRevision !== contentRevision(doc)) throw conflict("Page content changed; read it again before updating.");
      const blocks = pageBlocks(doc);
      const named = blocks.filter((b) => b.node.attrs?.blockId === blockId);
      const [block, ...others] = at ? blocks.filter((b) => samePath(b.path, at)) : named;
      if (!block || others.length || block.node.type !== MAP_NODE) throw conflict("There is no such map; read the page again.");
      if (at && (named.length || nativeId(block.node) !== null)) throw conflict("This map has an ID already, or the new one is in use.");
      const before = mapData(block.node);
      // What the plugin keeps besides stays as it is.
      const data: Record<string, unknown> = { ...before, ...changes };
      if (viewId) {
        checkView(user.id, data.databaseId, viewId);
        data.viewId = viewId;
      } else if (viewId === null || data.databaseId !== before.databaseId) delete data.viewId;
      changed = !!at || (["databaseId", "viewId", "radius"] as const).some((key) => data[key] !== before[key]);
      if (!changed) return null;
      recordSnapshot(db, pageId, { content: doc, force: true });
      return { path: block.path, attrs: { data: JSON.stringify(data), blockId } };
    });
    if (changed) record(user.id, pageId);
    return answer(user.id, pageId, blockId);
  });
};

/** Version candidate for the read-only fidelity path. The existing transport must send this header. */
export const FIDELITY_NOTION_VERSION = "2026-03-11" as const;

export class FidelityReadError extends Error {}

type Obj = Record<string, unknown>;
export type FidelityRequest = (method: "GET" | "POST", path: string, body?: Obj) => Promise<unknown>;
const record = (value: unknown): Obj | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Obj : undefined;

/** Only full object identities use UUID normalization; property IDs are opaque. */
export function notionObjectId(value: unknown): string | null {
  if (typeof value !== "string" || !/^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(value)) return null;
  return value.replace(/-/g, "").toLowerCase();
}

function requireId(value: unknown): string {
  const id = notionObjectId(value);
  if (!id) throw new FidelityReadError("Invalid Notion object identity.");
  return id;
}

/** Keep canonical UUID syntax on the wire; normalization is for internal comparisons. */
function apiId(value: unknown): string {
  const id = requireId(value);
  return [id.slice(0, 8), id.slice(8, 12), id.slice(12, 16), id.slice(16, 20), id.slice(20)].join("-");
}

function verifyObject(value: unknown, type: string, expectedId: string): Obj {
  const o = record(value);
  if (!o || o.object !== type || notionObjectId(o.id) !== requireId(expectedId)) {
    throw new FidelityReadError("Unexpected Notion object identity.");
  }
  return o;
}

/** A completed traversal is returned only when every page and continuation is coherent. */
async function readAll(load: (cursor: string | null) => Promise<unknown>, types: readonly string[]): Promise<Obj[]> {
  const out: Obj[] = [];
  const cursors = new Set<string>();
  const ids = new Set<string>();
  let cursor: string | null = null;
  do {
    const page = record(await load(cursor));
    if (!page || page.object !== "list" || typeof page.has_more !== "boolean" || !Array.isArray(page.results)) {
      throw new FidelityReadError("Invalid Notion list response.");
    }
    if (page.request_status !== undefined) {
      const status = record(page.request_status);
      if (!status || status.type !== "complete" || status.incomplete_reason != null) throw new FidelityReadError("Incomplete Notion list response.");
    }
    for (const value of page.results) {
      const o = record(value);
      if (!o || typeof o.object !== "string" || !types.includes(o.object)) throw new FidelityReadError("Unexpected Notion list item.");
      const id = requireId(o.id);
      const key = o.object + ":" + id;
      if (ids.has(key)) throw new FidelityReadError("Duplicate Notion list identity.");
      ids.add(key);
      out.push(o);
    }
    if (!page.has_more) {
      if (page.next_cursor !== null) throw new FidelityReadError("Inconsistent Notion list cursor.");
      return out;
    }
    if (typeof page.next_cursor !== "string" || !page.next_cursor || cursors.has(page.next_cursor)) {
      throw new FidelityReadError("Invalid Notion list continuation.");
    }
    cursor = page.next_cursor;
    cursors.add(cursor);
  } while (cursor);
  throw new FidelityReadError("Incomplete Notion traversal.");
}

/** Candidate endpoints, using the existing request transport, not a parallel HTTP client. */
export class FidelityReader {
  constructor(private readonly request: FidelityRequest) {}

  search() {
    return readAll(cursor => this.request("POST", "/search", { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }), ["page", "data_source"]);
  }

  async database(id: string) {
    return verifyObject(await this.request("GET", "/databases/" + apiId(id)), "database", id);
  }

  async dataSource(id: string) {
    return verifyObject(await this.request("GET", "/data_sources/" + apiId(id)), "data_source", id);
  }

  queryDataSource(id: string) {
    const path = "/data_sources/" + apiId(id) + "/query";
    return readAll(cursor => this.request("POST", path, { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }), ["page", "data_source"]);
  }

  /** Child block traversal is separate from source discovery: view metadata alone is not placement evidence. */
  children(parentId: string) {
    const path = "/blocks/" + apiId(parentId) + "/children?";
    return readAll(cursor => this.request("GET", path + new URLSearchParams({
      page_size: "100", ...(cursor ? { start_cursor: cursor } : {}),
    })), ["block"]);
  }

  async views(scope: { databaseId: string } | { dataSourceId: string }) {
    const byDatabase = "databaseId" in scope;
    const id = requireId(byDatabase ? scope.databaseId : scope.dataSourceId);
    const refs = await readAll(cursor => this.request("GET", "/views?" + new URLSearchParams({
      [byDatabase ? "database_id" : "data_source_id"]: apiId(id),
      page_size: "100", ...(cursor ? { start_cursor: cursor } : {}),
    })), ["view"]);
    const views: Obj[] = [];
    for (const ref of refs) {
      const viewId = requireId(ref.id);
      const v = verifyObject(await this.request("GET", "/views/" + apiId(viewId)), "view", viewId);
      const parent = record(v.parent);
      if (parent?.type !== "database_id" || !notionObjectId(parent.database_id) ||
          (byDatabase ? notionObjectId(parent.database_id) !== id : notionObjectId(v.data_source_id) !== id)) {
        throw new FidelityReadError("Conflicting Notion view ownership.");
      }
      views.push(v);
    }
    return views;
  }
}

/** Reuse the historical container identity only for a verified single owned source. */
export function ownedSourcePair(database: unknown, source: unknown): { databaseId: string; dataSourceId: string } | null {
  const db = record(database);
  const ds = record(source);
  if (!db || !ds || db.object !== "database" || ds.object !== "data_source" || db.in_trash !== false || ds.in_trash !== false) return null;
  const databaseId = notionObjectId(db.id);
  const dataSourceId = notionObjectId(ds.id);
  const parent = record(ds.parent);
  if (!databaseId || !dataSourceId || databaseId === dataSourceId || parent?.type !== "database_id" ||
      notionObjectId(parent.database_id) !== databaseId || !Array.isArray(db.data_sources) || db.data_sources.length !== 1 ||
      notionObjectId(record(db.data_sources[0])?.id) !== dataSourceId || !record(ds.properties)) return null;
  return { databaseId, dataSourceId };
}

/** Bind a linked container only to a single verified source; physical block placement is checked separately. */
export function linkedSourceId(containerId: string, views: readonly unknown[]): string | null {
  const container = notionObjectId(containerId);
  if (!container || !views.length) return null;
  const sources = new Set<string>();
  const viewIds = new Set<string>();
  for (const raw of views) {
    const v = record(raw);
    const parent = record(v?.parent);
    if (!v || v.object !== "view" || !notionObjectId(v.id) || parent?.type !== "database_id" || notionObjectId(parent.database_id) !== container) return null;
    const viewId = notionObjectId(v.id)!;
    if (viewIds.has(viewId)) return null;
    viewIds.add(viewId);
    const id = notionObjectId(v.data_source_id);
    if (!id) return null; // Mixed-source/dashboard containers are not inferred.
    sources.add(id);
  }
  return sources.size === 1 ? [...sources][0]! : null;
}

/** Require positive physical evidence before treating a container as a definitive omission.
 * An absent, incomplete or contradictory response is not proof of an unsupported source. */
function physicalContainer(input: {
  block: unknown; parent: { type: "page_id" | "block_id"; id: string }; container: unknown;
}): string | null {
  const block = record(input.block);
  const container = record(input.container);
  const parentId = notionObjectId(input.parent.id);
  const blockId = notionObjectId(block?.id);
  const blockParent = record(block?.parent);
  const containerParent = record(container?.parent);
  if (!parentId || !blockId || !container || container.object !== "database" || container.in_trash !== false ||
      block?.object !== "block" || block.type !== "child_database" || block.in_trash !== false ||
      notionObjectId(container.id) !== blockId ||
      blockParent?.type !== input.parent.type || notionObjectId(blockParent[input.parent.type]) !== parentId ||
      containerParent?.type !== input.parent.type || notionObjectId(containerParent[input.parent.type]) !== parentId) return null;
  return blockId;
}

export function unsupportedLinkedContainer(input: {
  block: unknown; parent: { type: "page_id" | "block_id"; id: string }; container: unknown; views: readonly unknown[];
}): "unsupported_multi_source_container" | "unsupported_mixed_source_views" | null {
  const containerId = physicalContainer(input);
  const container = record(input.container);
  if (!containerId || !Array.isArray(container?.data_sources)) return null;
  const owned = container.data_sources.map(value => notionObjectId(record(value)?.id));
  if (owned.some(id => !id) || new Set(owned).size !== owned.length) return null;
  if (owned.length > 1) return "unsupported_multi_source_container";
  const sources = new Set<string>();
  const ids = new Set<string>();
  for (const raw of input.views) {
    const view = record(raw);
    const id = notionObjectId(view?.id);
    const source = notionObjectId(view?.data_source_id);
    const parent = record(view?.parent);
    if (view?.object !== "view" || !id || ids.has(id) || !source || parent?.type !== "database_id" ||
        notionObjectId(parent.database_id) !== containerId) return null;
    ids.add(id);
    sources.add(source);
  }
  return sources.size > 1 ? "unsupported_mixed_source_views" : null;
}

/** Use an observed physical child block, not a matching display name or a source view URL.
 * Nested placement is supported only when the caller has independently verified the enclosing path.
 * The caller must still check native host and source authorization at persistence time. */
export function linkedPlacement(input: {
  block: unknown;
  parent: { type: "page_id" | "block_id"; id: string };
  container: unknown;
  views: readonly unknown[];
  owner: unknown;
  source: unknown;
}): { containerId: string; databaseId: string; dataSourceId: string } | null {
  const container = record(input.container);
  const pair = ownedSourcePair(input.owner, input.source);
  const blockId = physicalContainer(input);
  if (!pair || !blockId || !container || blockId === pair.databaseId ||
      linkedSourceId(blockId, input.views) !== pair.dataSourceId) return null;
  // A container can report no locally owned sources. Never allow a second or conflicting source.
  if (!Array.isArray(container.data_sources) || container.data_sources.length > 1 ||
      (container.data_sources.length === 1 && notionObjectId(record(container.data_sources[0])?.id) !== pair.dataSourceId)) return null;
  return { containerId: blockId, ...pair };
}

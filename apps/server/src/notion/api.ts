/** Minimal read client of Notion's public API, used by the importer. */
import { FidelityReader, FIDELITY_NOTION_VERSION, notionObjectId, ownedSourcePair } from "./fidelity-api.js";
import { outboundRequest } from "../net.js";

export const NOTION_VERSION = FIDELITY_NOTION_VERSION;

export interface RichText {
  type: "text" | "mention" | "equation";
  plain_text: string;
  href: string | null;
  annotations: { bold: boolean; italic: boolean; strikethrough: boolean; underline: boolean; code: boolean; color: string };
  text?: { content: string; link: { url: string } | null };
  mention?: {
    type: string;
    page?: { id: string };
    database?: { id: string };
    user?: { id: string; name?: string; person?: { email?: string } };
    date?: { start: string; end: string | null };
    link_preview?: { url: string };
  };
  equation?: { expression: string };
}

export type Parent =
  | { type: "workspace"; workspace: true }
  | { type: "page_id"; page_id: string }
  | { type: "database_id"; database_id: string }
  | { type: "data_source_id"; data_source_id: string; database_id?: string }
  | { type: "block_id"; block_id: string };

export type NotionIcon =
  | { type: "emoji"; emoji: string }
  | { type: "external"; external: { url: string } }
  | { type: "file"; file: { url: string } }
  | { type: "custom_emoji"; custom_emoji: { url: string; name?: string } }
  | null;

export interface NotionPage {
  object: "page";
  id: string;
  parent: Parent;
  created_time: string;
  last_edited_time: string;
  created_by?: { id: string };
  last_edited_by?: { id: string };
  archived?: boolean;
  in_trash?: boolean;
  icon: NotionIcon;
  cover: NotionCover;
  properties: Record<string, NotionPropertyValue>;
  url?: string;
}

export interface NotionDatabase {
  object: "database";
  id: string;
  /** Verified current source, distinct from the historical container identity. */
  dataSourceId?: string;
  parent: Parent;
  created_time: string;
  last_edited_time: string;
  archived?: boolean;
  in_trash?: boolean;
  is_inline?: boolean;
  icon: NotionIcon;
  cover?: NotionCover;
  title: RichText[];
  description?: RichText[];
  properties: Record<string, NotionPropertySchema>;
  url?: string;
}

export type NotionCover = { type: "external"; external: { url: string } } | { type: "file"; file: { url: string } } | null;

export interface NotionOption {
  id: string;
  name: string;
  color: string;
}

export interface NotionPropertySchema {
  id: string;
  name: string;
  type: string;
  number?: { format: string };
  select?: { options: NotionOption[] };
  multi_select?: { options: NotionOption[] };
  status?: { options: NotionOption[]; groups?: { id: string; name: string; color?: string; option_ids: string[] }[] };
  formula?: { expression: string };
  unique_id?: { prefix: string | null };
  relation?: { database_id: string; data_source_id?: string; type?: "single_property" | "dual_property"; dual_property?: { synced_property_id: string; synced_property_name: string } };
  rollup?: {
    relation_property_id: string;
    relation_property_name: string;
    rollup_property_id: string;
    rollup_property_name: string;
    function: string;
  };
}

export interface NotionUser {
  object: "user";
  id: string;
  name?: string;
  type?: "person" | "bot";
  person?: { email?: string };
}

export interface NotionFile {
  name: string;
  type: "file" | "external";
  file?: { url: string };
  external?: { url: string };
}

export interface NotionPropertyValue {
  id: string;
  type: string;
  title?: RichText[];
  rich_text?: RichText[];
  number?: number | null;
  select?: NotionOption | null;
  status?: NotionOption | null;
  multi_select?: NotionOption[];
  date?: { start: string; end: string | null } | null;
  checkbox?: boolean;
  url?: string | null;
  email?: string | null;
  phone_number?: string | null;
  people?: NotionUser[];
  files?: NotionFile[];
  relation?: { id: string }[];
  has_more?: boolean;
  formula?: {
    type: "string" | "number" | "boolean" | "date";
    string?: string | null;
    number?: number | null;
    boolean?: boolean | null;
    date?: { start: string; end: string | null } | null;
  };
  rollup?: unknown;
  unique_id?: { prefix: string | null; number: number | null };
  created_time?: string;
  last_edited_time?: string;
  created_by?: NotionUser;
  last_edited_by?: NotionUser;
}

export interface NotionBlock {
  object: "block";
  id: string;
  type: string;
  has_children: boolean;
  archived?: boolean;
  in_trash?: boolean;
  [type: string]: unknown;
}

interface ListResponse<T> {
  request_status?: { type?: string; incomplete_reason?: unknown };
  results: T[];
  has_more: boolean;
  next_cursor: string | null;
}

export class NotionError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class NotionClient {
  /** Requests sent, for the progress shown to the user. */
  requests = 0;
  private readonly sources = new Map<string, string>();
  private readonly containers = new Map<string, string>();
  readonly discoveryIssues: { reason: string }[] = [];
  readonly fidelity = new FidelityReader((method, path, body) => this.request(method, path, body));

  constructor(
    private token: string,
    private baseUrl = "https://api.notion.com",
    private opts: { minInterval?: number; retryDelay?: number } = {},
  ) {}

  private last = 0;

  /** One request, spaced to stay under Notion's limit (about 3 per second), retried when Notion asks to wait. */
  async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.last + (this.opts.minInterval ?? 340) - Date.now();
      if (wait > 0) await sleep(wait);
      this.last = Date.now();
      this.requests++;
      let res: Response;
      try {
        res = await fetch(`${this.baseUrl}/v1${path}`, {
          method,
          headers: { authorization: `Bearer ${this.token}`, "notion-version": NOTION_VERSION, ...(body ? { "content-type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(60_000),
        });
      } catch (e) {
        if (attempt < 4) {
          await sleep((this.opts.retryDelay ?? 1000) * 2 ** attempt);
          continue;
        }
        throw new NotionError(0, "network", e instanceof Error ? e.message : String(e));
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 6) {
        const after = Number(res.headers.get("retry-after"));
        await sleep(after > 0 ? after * 1000 : (this.opts.retryDelay ?? 1000) * 2 ** attempt);
        continue;
      }
      const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
      if (!res.ok) throw new NotionError(res.status, data.code ?? "error", data.message ?? `HTTP ${res.status}`);
      return data as T;
    }
  }

  /** Every result of a paginated list. */
  private async all<T>(method: "GET" | "POST", path: string, body: Record<string, unknown> = {}): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      const page: ListResponse<T> =
        method === "GET"
          ? await this.request("GET", `${path}${path.includes("?") ? "&" : "?"}page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ""}`)
          : await this.request("POST", path, { ...body, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) });
      if ((page.request_status !== undefined && (page.request_status?.type !== "complete" || page.request_status?.incomplete_reason != null)) ||
          !Array.isArray(page.results) || typeof page.has_more !== "boolean" ||
          (page.has_more ? typeof page.next_cursor !== "string" || !page.next_cursor || seen.has(page.next_cursor) : page.next_cursor !== null)) {
        throw new NotionError(502, "incomplete_list", "Incomplete or cyclic Notion list");
      }
      out.push(...page.results);
      cursor = page.has_more ? page.next_cursor : null;
      if (cursor) seen.add(cursor);
    } while (cursor);
    return out;
  }

  me() {
    return this.request<NotionUser & { bot?: { workspace_name?: string } }>("GET", "/users/me");
  }

  /** Preserve the existing importer's container keys, but only after proving single-source ownership.
   * No fallback to a legacy API or inference from names. A missing/inaccessible container is not deletion. */
  async search(): Promise<(NotionPage | NotionDatabase)[]> {
    this.sources.clear();
    this.containers.clear();
    this.discoveryIssues.length = 0;
    const found = await this.fidelity.search();
    const databases: NotionDatabase[] = [];
    const pages: NotionPage[] = [];
    for (const raw of found) {
      if (raw.in_trash === true) continue;
      if (raw.in_trash !== false) {
        this.discoveryIssues.push({ reason: "missing_trash_state" });
        continue;
      }
      if (raw.object === "page") {
        pages.push(raw as unknown as NotionPage);
        continue;
      }
      const parent = raw.parent as { type?: unknown; database_id?: unknown } | undefined;
      const containerId = parent?.type === "database_id" ? notionObjectId(parent.database_id) : null;
      const sourceId = notionObjectId(raw.id);
      if (!containerId || !sourceId) {
        this.discoveryIssues.push({ reason: "unresolved_data_source" });
        continue;
      }
      try {
        const container = await this.fidelity.database(containerId);
        const source = await this.fidelity.dataSource(sourceId);
        const pair = ownedSourcePair(container, source);
        if (!pair || this.sources.has(pair.dataSourceId) || this.containers.has(pair.databaseId)) {
          this.discoveryIssues.push({ reason: "unrepresentable_or_ambiguous_container" });
          continue;
        }
        this.sources.set(pair.dataSourceId, pair.databaseId);
        this.containers.set(pair.databaseId, pair.dataSourceId);
        // Schema and its revision come from the source, presentation and historical identity from the container.
        const combined = { ...container, properties: source.properties, dataSourceId: pair.dataSourceId,
          last_edited_time: container.last_edited_time } as unknown as NotionDatabase;
        databases.push(combined);
      } catch (error) {
        if (!(error instanceof NotionError) || ![403, 404].includes(error.status)) throw error;
        this.discoveryIssues.push({ reason: "unavailable_container_or_source" });
      }
    }
    for (const database of databases) database.parent = this.containerParent(database.parent);
    // A search hit with a data-source parent is a row, including when the source is unavailable.
    // Its authoritative coverage is the source query, never a search hit.
    return [...pages.filter(p => p.parent?.type !== "data_source_id"), ...databases];
  }

  private containerParent(parent: Parent): Parent {
    if (parent?.type !== "data_source_id") return parent;
    const source = notionObjectId(parent.data_source_id);
    const container = source && this.sources.get(source);
    if (!container || (parent.database_id != null && notionObjectId(parent.database_id) !== container)) {
      // Keep unresolved parents explicit for the importer to reject.
      return parent;
    }
    return { type: "database_id", database_id: container };
  }

  database(id: string) {
    return this.fidelity.database(id);
  }

  /** A relation must identify the same verified source as its claimed container. */
  relationDatabase(relation: NotionPropertySchema["relation"]): string | null {
    const sourceId = notionObjectId(relation?.data_source_id);
    const container = notionObjectId(relation?.database_id);
    return sourceId && container && this.sources.get(sourceId) === container ? container : null;
  }

  async queryDatabase(id: string): Promise<NotionPage[]> {
    const container = notionObjectId(id);
    const source = container && this.containers.get(container);
    if (!container || !source) throw new Error("Unverified Notion source query");
    const rows = await this.fidelity.queryDataSource(source);
    return rows.filter(raw => raw.object === "page").map(raw => {
      const row = raw as unknown as NotionPage;
      if (row.in_trash === true) return row;
      if (row.in_trash !== false || row.parent?.type !== "data_source_id" || notionObjectId(row.parent.data_source_id) !== source ||
          (row.parent.database_id != null && notionObjectId(row.parent.database_id) !== container)) {
        throw new Error("Ambiguous Notion row ownership");
      }
      return { ...row, parent: { type: "database_id", database_id: container } };
    });
  }

  blockChildren(id: string) {
    return this.all<NotionBlock>("GET", `/blocks/${id}/children`);
  }

  async block(id: string) {
    const block = await this.request<NotionBlock & { parent: Parent }>("GET", `/blocks/${id}`);
    return { ...block, parent: this.containerParent(block.parent) };
  }

  /** Every item of a page property; needed when a relation has more than 25 entries. */
  propertyItems(pageId: string, propertyId: string) {
    return this.all<{ relation?: { id: string } }>("GET", `/pages/${pageId}/properties/${encodeURIComponent(propertyId)}`);
  }

  users() {
    return this.all<NotionUser>("GET", "/users");
  }

  /** Downloads a file (Notion's own file addresses expire after an hour). */
  async download(url: string, maxBytes: number, allowed: (url: URL) => boolean): Promise<{ data: Buffer; type: string } | null> {
    try {
      let target = new URL(url);
      const deadline = Date.now() + 120_000;
      // Addresses come from the pages being imported: never the server's own network, except Notion's API address,
      // which the server sets (tests run a local one).
      const apiOrigin = new URL(this.baseUrl).origin;
      for (let redirects = 0; redirects <= 5; redirects++) {
        if (!allowed(target)) return null;
        const res = await outboundRequest(target, {
          timeoutMs: Math.max(1, deadline - Date.now()),
          maxBytes: maxBytes + 1,
          allowPrivate: target.origin === apiOrigin,
        });
        if ([301, 302, 303, 307, 308].includes(res.status)) {
          const location = res.headers.location;
          if (!location) return null;
          target = new URL(location, target);
          continue;
        }
        if (!res.ok || Number(res.headers["content-length"]) > maxBytes || res.body.length > maxBytes) return null;
        return { data: res.body, type: String(res.headers["content-type"] ?? "application/octet-stream").split(";")[0]!.trim() };
      }
      return null;
    } catch {
      return null;
    }
  }
}

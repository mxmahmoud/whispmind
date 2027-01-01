import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";

/**
 * What the answers of some tools look like, for programs: only what is always there, and what a program goes by. The answers hold more, and
 * may hold more still one day, so nothing else is ruled out. Written by hand, as each character of it is in the list of tools.
 */
type Json = Record<string, unknown>;
const text = { type: "string" };
const number = { type: "number" };
const maybe = { type: ["string", "null"] };
/** `always`: those that are in every answer. */
const object = (properties: Json, always?: string[]): Json => ({ type: "object", properties, ...(always ? { required: always } : {}) });
const list = (items: Json): Json => ({ type: "array", items });
const some = { type: "object" };
const made = object({ id: text, url: text }, ["id", "url"]);
const named = list(object({ id: text, name: text, type: text }));
const many = object({ results: list(object({ index: number, status: text, rowId: text })), summary: some }, ["results", "summary"]);

export const OUTPUTS: Readonly<Record<string, Json>> = {
  search: object({ results: list(object({ id: text, title: text, url: text, kind: text }, ["id", "title", "url"])), nextOffset: number }, ["results"]),
  list_spaces: object({ spaces: list(object({ id: text, name: text, role: text })) }, ["spaces"]),
  list_pages: object({ pages: list(object({ id: text, parentId: maybe, kind: text, title: text })), nextOffset: { type: ["number", "null"] } }, ["pages"]),
  get_database: object({ id: text, title: text, url: text, columns: named, views: named, rowCount: number }, ["id", "title", "columns"]),
  query_database: object({ total: number, nextCursor: maybe, rows: list(object({ id: text, title: text, values: some })) }, ["total", "rows"]),
  aggregate_database: object({ total: number, groups: list(object({ value: {}, count: number })), totals: some }, ["total"]),
  create_page: made,
  add_database_row: made,
  update_database_row: object({ ok: { type: "boolean" }, previous: some }, ["ok"]),
  add_database_rows: many,
  update_database_rows: many,
  upsert_database_rows: many,
  // For ChatGPT, whose research wants just these.
  fetch: object({ id: text, title: text, text, url: text, metadata: some }, ["id", "title", "text", "url"]),
};

/** As the protocol's package takes it. The answers aren't checked with it while the server runs: refused, a page that was made would be made again. Tests do. */
export const answers = (name: string): StandardSchemaWithJSON<unknown, unknown> | undefined => {
  const schema = Object.hasOwn(OUTPUTS, name) ? OUTPUTS[name] : undefined;
  return schema && { "~standard": { version: 1, vendor: "whispmind", validate: (value) => ({ value }), jsonSchema: { input: () => schema, output: () => schema } } };
};

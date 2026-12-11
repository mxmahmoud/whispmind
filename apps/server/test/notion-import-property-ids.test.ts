import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { DatabaseData, DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// A synthetic workspace whose data source schemas write property IDs URL-encoded ("EP%7Bw"), while the rollup
// definition refers to them in the raw form ("EP{w"), as the pinned Notion API does.
const TIME = "2024-01-03T09:00:00.000Z";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ITEMS = { db: id(1), src: id(2), rows: [id(11), id(12)] };
const GROUPS = { db: id(3), src: id(4), row: id(13) };
const USER = { id: id(99) };
const rt = (text: string) => ({
  type: "text", plain_text: text, href: null,
  annotations: { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" },
  text: { content: text, link: null },
});

const itemsSchema = {
  Name: { id: "title", name: "Name", type: "title", title: {} },
  Price: { id: "EP%7Bw", name: "Price", type: "number", number: { format: "number" } },
  Group: { id: "Rl%3Bn", name: "Group", type: "relation", relation: { database_id: GROUPS.db, data_source_id: GROUPS.src, type: "single_property", single_property: {} } },
};
const groupsSchema = {
  Name: { id: "title", name: "Name", type: "title", title: {} },
  Items: { id: "Is%3Am", name: "Items", type: "relation", relation: { database_id: ITEMS.db, data_source_id: ITEMS.src, type: "single_property", single_property: {} } },
  Total: {
    id: "To%3Dl", name: "Total", type: "rollup",
    rollup: { relation_property_id: "Is:m", relation_property_name: "Items", rollup_property_id: "EP{w", rollup_property_name: "Price", function: "sum" },
  },
};
const page = (pageId: string, src: string, db: string, properties: unknown) => ({
  object: "page", id: pageId, parent: { type: "data_source_id", data_source_id: src, database_id: db },
  created_time: TIME, last_edited_time: TIME, created_by: USER, last_edited_by: USER, icon: null, cover: null, in_trash: false, properties,
});
const itemRow = (i: number, price: number) => page(ITEMS.rows[i]!, ITEMS.src, ITEMS.db, {
  Name: { id: "title", type: "title", title: [rt(`Item ${i + 1}`)] },
  Price: { id: "EP%7Bw", type: "number", number: price },
  Group: { id: "Rl%3Bn", type: "relation", relation: [{ id: GROUPS.row }], has_more: false },
});
const groupRow = page(GROUPS.row, GROUPS.src, GROUPS.db, {
  Name: { id: "title", type: "title", title: [rt("Group 1")] },
  Items: { id: "Is%3Am", type: "relation", relation: ITEMS.rows.map((r) => ({ id: r })), has_more: false },
  Total: { id: "To%3Dl", type: "rollup", rollup: { type: "number", number: 30, function: "sum" } },
});
const dataSource = (src: string, db: string, title: string, properties: unknown) => ({
  object: "data_source", id: src, parent: { type: "database_id", database_id: db }, database_parent: { type: "workspace", workspace: true },
  created_time: TIME, last_edited_time: TIME, in_trash: false, title: [rt(title)], icon: null, properties,
});
const container = (db: string, src: string, title: string) => ({
  object: "database", id: db, parent: { type: "workspace", workspace: true }, created_time: TIME, last_edited_time: TIME, in_trash: false,
  title: [rt(title)], is_inline: false, icon: null, data_sources: [{ id: src, name: title }],
});

const list = (results: unknown[]) => ({ object: "list", results, has_more: false, next_cursor: null });
const items = [itemRow(0, 10), itemRow(1, 20)];
const sources = [dataSource(ITEMS.src, ITEMS.db, "Items", itemsSchema), dataSource(GROUPS.src, GROUPS.db, "Groups", groupsSchema)];

async function startSource() {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const p = new URL(req.url!, "http://x").pathname;
      const send = (status: number, data: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
      if (p === "/v1/users/me") return send(200, { object: "user", id: "bot", type: "bot", bot: {} });
      if (p === "/v1/users") return send(200, list([]));
      if (p === "/v1/search") return send(200, list([...sources, ...items, groupRow]));
      if (p === "/v1/views") return send(200, list([]));
      let m = /^\/v1\/databases\/([^/]+)$/.exec(p);
      if (m && m[1] === ITEMS.db) return send(200, container(ITEMS.db, ITEMS.src, "Items"));
      if (m && m[1] === GROUPS.db) return send(200, container(GROUPS.db, GROUPS.src, "Groups"));
      m = /^\/v1\/data_sources\/([^/]+)(\/query)?$/.exec(p);
      if (m) {
        if (m[1] === ITEMS.src) return send(200, m[2] ? list(items) : sources[0]);
        if (m[1] === GROUPS.src) return send(200, m[2] ? list([groupRow]) : sources[1]);
      }
      if (/^\/v1\/blocks\/[^/]+\/children$/.test(p)) return send(200, list([]));
      send(404, { code: "object_not_found", message: `Not found: ${p}` });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise<void>((r) => server.close(() => r())) };
}

let source: Awaited<ReturnType<typeof startSource>>;
let app: FastifyInstance;
let boris: Client;
let ws = "";

beforeEach(async () => {
  source = await startSource();
  app = await makeApp(undefined, { NOTION_API_URL: source.url, NOTION_REQUEST_INTERVAL: "0" });
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
  app.db.$client.close();
  await source.close();
});

describe("Notion import of properties with special characters in their IDs", () => {
  it("recreates a rollup whose relation and target IDs are encoded in the schema", async () => {
    expect((await boris.post("/api/import/notion", { workspaceId: ws, token: "secret_good_token" })).statusCode).toBe(200);
    for (let i = 0; i < 200; i++) {
      const { job } = (await boris.get(`/api/import/notion?workspaceId=${ws}`)).json();
      if (job.status !== "running") { expect(job.error).toBeNull(); expect(job.status).toBe("done"); break; }
      await new Promise((r) => setTimeout(r, 20));
    }
    const tree: { id: string; title: string }[] = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages;
    const groups: DatabaseData = (await boris.get(`/api/databases/${tree.find((p) => p.title === "Groups")!.id}`)).json().database;
    const total = groups.properties.find((p) => p.name === "Total") as DatabaseProperty;
    expect(total.type).toBe("rollup");
    expect(groups.rows[0]!.values[total.id]).toMatchObject({ value: 30 });
  });
});

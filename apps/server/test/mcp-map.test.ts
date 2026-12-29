import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";

let app: FastifyInstance;
let boris: Client;
let near: string;
let far: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  near = (await boris.post("/api/workspaces", { name: "Trips" })).json().workspace.id;
  far = (await boris.post("/api/workspaces", { name: "Office" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
  await plugin(true);
});
afterEach(async () => {
  await app.close();
});

const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
const plugin = async (enabled: boolean) => ok(await boris.patch("/api/admin/plugins/map", { enabled }));
type Tool = <T = any>(name: string, args?: Record<string, unknown>) => Promise<T>;
async function agent(workspaceIds = [near], readOnly = false): Promise<Tool> {
  const { token } = ok(await boris.post("/api/tokens", { name: "Agent", workspaceIds, readOnly, expiresInDays: null })) as { token: string };
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return async (name, args = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    const { text } = res.content[0]!;
    if (res.isError) throw new Error(text);
    return JSON.parse(name === "read_page" ? text.slice(0, text.indexOf("\n\n")) : text);
  };
}
const p = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const set = (id: string, ...content: ProseMirrorNode[]) => writeContent(app.collab, app.db, id, { type: "doc", content }, null);
const blocks = (id: string) => readContent(app.collab, app.db, id).content ?? [];
const maps = (id: string) => blocks(id).filter((n) => n.type === "plugin_map__map").map((n) => JSON.parse(String(n.attrs!.data)) as unknown);
const databases = async () => (ok(await boris.get("/api/databases")).databases as unknown[]).length;

describe("columns for a place", () => {
  it("are made and filled by an agent", async () => {
    const tool = await agent();
    const made = await tool("create_database", { spaceId: near, title: "Places", columns: [{ name: "Where", type: "place" }, { name: "Seen", type: "checkbox" }] });
    expect(made.columns.slice(1).map((c: { name: string; type: string }) => [c.name, c.type])).toEqual([["Where", "place"], ["Seen", "checkbox"]]);
    const added = await tool("create_database_property", { databaseId: made.id, name: "Start", type: "place", config: { description: "Where the walk begins" } });
    expect(added).toMatchObject({ type: "plugin", config: { plugin: { id: "map", type: "place" }, description: "Where the walk begins" } });
    await tool("add_database_row", { databaseId: made.id, values: { Where: "48.85837, 2.29448" } });
    expect((await tool("query_database", { databaseId: made.id })).rows[0].values).toMatchObject({ Where: "48.85837, 2.29448" });
    // The plugin reads them.
    expect(ok(await boris.get(`/api/plugins/map/places?db=${made.id}`)).places).toMatchObject([{ lat: 48.85837, lng: 2.29448 }]);
    await expect(tool("create_database_property", { databaseId: made.id, name: "Other", type: "place", config: { options: [] } })).rejects.toThrow("Unsupported setting");
  });

  it("leave nothing behind while the plugin is off", async () => {
    const tool = await agent();
    const { id } = await tool("create_database", { spaceId: near, title: "Places" });
    await plugin(false);
    const before = await databases();
    await expect(tool("create_database", { spaceId: near, title: "More", columns: [{ name: "Seen", type: "checkbox" }, { name: "Where", type: "place" }] })).rejects.toThrow("Nothing was made");
    expect(await databases()).toBe(before);
    await expect(tool("create_database_property", { databaseId: id, name: "Where", type: "place" })).rejects.toThrow();
  });
});

describe("maps on a page", () => {
  const places = async (title = "Places", space = near) => {
    const { id } = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title })).database as { id: string; properties: DatabaseProperty[] };
    ok(await boris.post(`/api/databases/${id}/properties`, { name: "GPS", type: "text" }));
    return id;
  };

  it("are put on it, told by read_page and changed", async () => {
    const [database, other] = [await places(), await places("Walks")];
    const page = await boris.createPage(near, "Trip");
    await set(page, p("Before"), p("After"));
    const tool = await agent();
    const revision = async () => (await tool("read_page", { pageId: page })).contentRevision as string;
    const blockId = randomUUID();
    const first = await revision();
    const map = { pageId: page, blockId, databaseId: database, radius: 20, expectedRevision: first, placement: { index: 1 } };
    const made = await tool("create_map_block", map);
    expect(made).toEqual({ blockId, path: [1], databaseId: database, radius: 20, revision: expect.any(String) });
    expect(blocks(page).map((n) => n.type)).toEqual(["paragraph", "plugin_map__map", "paragraph"]);
    // The same call again adds nothing, and the ID is good for nothing else.
    expect(await tool("create_map_block", map)).toEqual(made);
    await expect(tool("create_map_block", { ...map, databaseId: other })).rejects.toThrow("used already");
    await expect(tool("create_map_block", { ...map, blockId: randomUUID() })).rejects.toThrow("Page content changed");
    expect(maps(page)).toEqual([{ databaseId: database, radius: 20 }]);
    expect((await tool("read_page", { pageId: page })).hiddenBlocks).toEqual([{ type: "plugin_map__map", path: [1], blockId, databaseId: database, radius: 20 }]);

    expect(await tool("update_map_block", { pageId: page, blockId, expectedRevision: await revision(), radius: 0 })).toMatchObject({ databaseId: database, radius: 0 });
    expect(await tool("update_map_block", { pageId: page, blockId, expectedRevision: await revision(), databaseId: other })).toMatchObject({ databaseId: other, radius: 0 });
    await expect(tool("update_map_block", { pageId: page, blockId, expectedRevision: first, radius: 5 })).rejects.toThrow("Page content changed");
    await expect(tool("update_map_block", { pageId: page, blockId, expectedRevision: await revision() })).rejects.toThrow("Give databaseId");
    await expect(tool("update_map_block", { pageId: page, blockId, expectedRevision: await revision(), radius: 7 })).rejects.toThrow("Invalid");
    await tool("delete_page_block", { pageId: page, blockId, expectedRevision: await revision(), confirm: true });
    expect(maps(page)).toEqual([]);
  });

  it("that a person added are found by their path, with what else the plugin keeps", async () => {
    const database = await places();
    const page = await boris.createPage(near, "Trip");
    await set(page, { type: "callout", attrs: { emoji: "💡" }, content: [{ type: "plugin_map__map", attrs: { data: JSON.stringify({ databaseId: database, zoom: 4 }) } }] }, { type: "plugin_map__map", attrs: { data: "{" } });
    const tool = await agent();
    const { contentRevision, hiddenBlocks } = await tool("read_page", { pageId: page });
    expect(hiddenBlocks).toEqual([{ type: "plugin_map__map", path: [0, 0], blockId: null, databaseId: database, radius: 50 }, { type: "plugin_map__map", path: [1], blockId: null, databaseId: null, radius: 50 }]);
    const change = { pageId: page, expectedRevision: contentRevision, radius: 300 };
    await expect(tool("update_map_block", { ...change, blockId: "x", path: [0, 0] })).rejects.toThrow("new UUID");
    await expect(tool("update_map_block", { ...change, blockId: randomUUID() })).rejects.toThrow("no such map");
    await expect(tool("update_map_block", { ...change, blockId: randomUUID(), path: [0] })).rejects.toThrow("no such map");
    const blockId = randomUUID();
    expect(await tool("update_map_block", { ...change, blockId, path: [0, 0] })).toMatchObject({ blockId, path: [0, 0], radius: 300 });
    expect(JSON.parse(String(blocks(page)[0]!.content![0]!.attrs!.data))).toEqual({ databaseId: database, zoom: 4, radius: 300 });
  });

  it("are told in a synced block too, but not put into one or changed there", async () => {
    const database = await places();
    const page = await boris.createPage(near, "Trip");
    const content = [p("The way there"), { type: "plugin_map__map", attrs: { data: JSON.stringify({ databaseId: database }) } }];
    const { id } = ok(await boris.post(`/api/pages/${page}/synced-blocks`, { content })) as { id: string };
    const tool = await agent();
    const { contentRevision: expectedRevision, hiddenBlocks } = await tool("read_page", { pageId: id });
    expect(hiddenBlocks).toEqual([{ type: "plugin_map__map", path: [1], blockId: null, databaseId: database, radius: 50 }]);
    await expect(tool("create_map_block", { pageId: id, blockId: randomUUID(), databaseId: database, expectedRevision })).rejects.toThrow("Not found");
    await expect(tool("update_map_block", { pageId: id, blockId: randomUUID(), path: [1], radius: 5, expectedRevision })).rejects.toThrow("Not found");
  });

  it("show only what can be shown, and only where the agent may write", async () => {
    const [database, away] = [await places(), await places("Away", far)];
    const plain = ok(await boris.post("/api/databases", { workspaceId: near, parentId: null, title: "Shopping" })).database.id as string;
    const page = await boris.createPage(near, "Trip");
    await set(page, p("Here"), { type: "plugin_map__map", attrs: { data: JSON.stringify({ databaseId: away }) } });
    const tool = await agent();
    const { contentRevision: expectedRevision, hiddenBlocks } = await tool("read_page", { pageId: page });
    // A database out of its reach isn't named.
    expect(hiddenBlocks).toEqual([{ type: "plugin_map__map", path: [1], blockId: null, databaseId: null, radius: 50 }]);
    const map = (more: object = {}) => ({ pageId: page, blockId: randomUUID(), expectedRevision, databaseId: database, ...more });
    await expect(tool("create_map_block", map({ databaseId: plain }))).rejects.toThrow("no column for coordinates");
    for (const databaseId of [away, page, "none"]) await expect(tool("create_map_block", map({ databaseId }))).rejects.toThrow();
    await expect((await agent([far]))("create_map_block", map({ databaseId: away }))).rejects.toThrow();
    await expect((await agent([near], true))("create_map_block", map())).rejects.toThrow("not found");
    await plugin(false);
    await expect(tool("create_map_block", map())).rejects.toThrow("plugin is off");
    expect((await tool("read_page", { pageId: page })).hiddenBlocks).toHaveLength(1);
    await plugin(true);
    ok(await boris.patch(`/api/pages/${page}`, { locked: true }));
    await expect(tool("create_map_block", map())).rejects.toThrow();
    expect(maps(page)).toHaveLength(1);
  });
});

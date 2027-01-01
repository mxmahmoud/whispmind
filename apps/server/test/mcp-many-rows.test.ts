import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { bulkRowReceipts } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** Many rows at once, as a chat asks for it, and the way back. */
let app: FastifyInstance;
let boris: Client;
let hotel: string;
let other: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  hotel = ok(await boris.post("/api/workspaces", { name: "Hotel" })).workspace.id;
  other = ok(await boris.post("/api/workspaces", { name: "Other" })).workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
/** The tools of a token; one that refuses throws what it said. */
async function agent(workspaceIds = [hotel]) {
  const { token } = ok(await boris.post("/api/tokens", { name: "Agent", workspaceIds, readOnly: false, expiresInDays: null })) as { token: string };
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const { isError, content } = (await client.callTool({ name, arguments: args })) as unknown as { isError?: boolean; content: { text: string }[] };
    if (isError) throw new Error(content[0]!.text);
    return JSON.parse(content[0]!.text);
  };
}
const refused = (call: Promise<unknown>) => call.then(() => "not refused", (err: Error) => err.message);
type Tool = Awaited<ReturnType<typeof agent>>;
const orders = async (tool: Tool, spaceId = hotel) =>
  (await tool("create_database", { spaceId, title: "Orders", columns: [{ name: "State", type: "select", options: ["Open", "Done", "Cancelled"] }, { name: "Nights", type: "number" }] })).id as string;
const fill = async (tool: Tool, databaseId: string, n: number, values: Record<string, unknown> = { State: "Open" }) =>
  (await tool("add_database_rows", { databaseId, items: Array.from({ length: n }, (_, i) => ({ values: { Nom: `Order ${i + 1}`, ...values } })) })).results.map((r: { rowId: string }) => r.rowId) as string[];
const rowsOf = async (tool: Tool, databaseId: string) => (await tool("query_database", { databaseId, limit: 200, includeRowRevision: true })).rows as { id: string; title: string; values: Record<string, unknown>; revision: string }[];

describe("what a cell held before", () => {
  it("leaves out a linked row that is in the trash, so that the rest can go back", async () => {
    const tool = await agent();
    const guests = (await tool("create_database", { spaceId: hotel, title: "Guests" })).id as string;
    const [gone, there] = (await fill(tool, guests, 2, {})) as [string, string];
    const databaseId = await orders(tool);
    await tool("create_database_property", { databaseId, name: "Guest", type: "relation", config: { databaseId: guests } });
    const [one, two] = (await fill(tool, databaseId, 2, { Guest: [gone, there] })) as [string, string];
    await tool("trash_page", { pageId: gone });
    const { previous } = await tool("update_database_row", { databaseId, rowId: one, values: { Guest: null } });
    expect(previous).toEqual({ Guest: [there] });
    expect(await tool("update_database_row", { databaseId, rowId: one, values: previous, expected: { Guest: null } })).toMatchObject({ ok: true });
    await tool("trash_page", { pageId: there });
    expect((await tool("update_database_rows", { databaseId, items: [{ rowId: two, values: { Guest: [] } }] })).results[0].previous).toEqual({ Guest: null });
  });
});

describe("the trash", () => {
  it("takes many rows at once, by name, asks for a word above ten, and gives them back", async () => {
    const tool = await agent();
    const databaseId = await orders(tool);
    const ids = await fill(tool, databaseId, 14);
    const gone = ids.slice(0, 12);
    expect(await refused(tool("trash_page", { pageIds: gone }))).toContain("12 pages or rows");
    expect(await rowsOf(tool, databaseId)).toHaveLength(14);
    const answer = await tool("trash_page", { pageIds: [...gone, gone[0]], confirm: true });
    expect(answer.ok).toBe(true);
    expect(answer.trashed).toHaveLength(12);
    expect(answer.trashed[0]).toEqual({ id: gone[0], title: "Order 1" });
    expect((await rowsOf(tool, databaseId)).map(({ title }) => title)).toEqual(["Order 13", "Order 14"]);
    const back = await tool("restore_from_trash", { pageIds: gone });
    expect(back.restored[11]).toEqual({ id: gone[11], title: "Order 12", parentId: databaseId });
    expect(await rowsOf(tool, databaseId)).toHaveLength(14);
    // Ten go without a word, an eleventh has to be meant; more than a hundred never.
    expect((await tool("trash_page", { pageIds: ids.slice(0, 10) })).trashed).toHaveLength(10);
    expect(await refused(tool("trash_page", { pageIds: Array.from({ length: 101 }, (_, i) => `p${i}`), confirm: true }))).toContain("pageIds");
    expect(await refused(tool("trash_page", {}))).toContain("pageId for one");
    expect(await refused(tool("trash_page", { pageId: ids[11], pageIds: [ids[12]] }))).toContain("pageId for one");
  });

  it("says what it couldn't take, and lets what is under a page go with it", async () => {
    const tool = await agent();
    const [databaseId, second] = [await orders(tool), await orders(tool)];
    const [a, b] = [(await fill(tool, databaseId, 1))[0]!, (await fill(tool, second, 1))[0]!];
    const { id: page } = await tool("create_page", { spaceId: hotel, title: "Season" });
    const { id: child } = await tool("create_page", { parentId: page, title: "Prices" });
    await tool("create_page", { spaceId: hotel, title: "Plan", markdown: "x" });
    const hidden = await boris.createPage(other, "Secret");
    const answer = await tool("trash_page", { pageIds: [child, a, hidden, page, b, "none"] });
    expect(answer.ok).toBe(false);
    expect(answer.trashed.map(({ title }: { title: string }) => title).sort()).toEqual(["Order 1", "Order 1", "Prices", "Season"]);
    // What is out of reach has no name here, and the same answer as what isn't there.
    expect(answer.failed).toEqual([{ id: hidden, message: expect.stringContaining("Not found") }, { id: "none" }]);
    expect(JSON.stringify(answer)).not.toContain("Secret");
    // The page below wasn't put there on its own: it comes back with the one above.
    await tool("restore_from_trash", { pageId: page });
    expect((await tool("list_pages", { spaceId: hotel })).find(({ id }: { id: string }) => id === child)).toMatchObject({ parentId: page });
    expect(await refused(tool("trash_page", { pageIds: [hidden, "none"] }))).toContain("Nothing was moved");
    expect(await refused(tool("restore_from_trash", { pageIds: ["none"] }))).toContain("Nothing came back");
  });
});

describe("rows added and changed at once", () => {
  it("need no identity, and leave no receipt", async () => {
    const tool = await agent();
    const databaseId = await orders(tool);
    await tool("create_database_property", { databaseId, name: "Since", type: "date", config: { default: { kind: "today", plusDays: 0 } } });
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const { results, summary } = await tool("add_database_rows", { databaseId, today, items: [{ values: { Nom: "A", State: "Open" }, icon: "🛏", markdown: "For two" }, { values: { State: "Lost" } }, { values: { Nom: "B" } }] });
    expect(summary).toEqual({ committed: 2, rejected: 1 });
    expect(results[0]).toEqual({ index: 0, status: "committed", rowId: expect.any(String) });
    expect(results[1]).toMatchObject({ index: 1, code: "unknown_option", message: expect.stringContaining("Cancelled") });
    expect((await rowsOf(tool, databaseId)).map(({ values }) => values.Since)).toMatchObject([{ start: today }, { start: today }]);
    await tool("update_database_rows", { databaseId, items: [{ rowId: results[0].rowId, values: { State: "Done" } }] });
    expect(app.db.select().from(bulkRowReceipts).all()).toEqual([]);
  });

  it("say what the cells held, and go back where nobody changed them since", async () => {
    const tool = await agent();
    const databaseId = await orders(tool);
    const ids = await fill(tool, databaseId, 3, { State: "Open", Nights: 2 });
    const { results } = await tool("update_database_rows", { databaseId, items: ids.map((rowId) => ({ rowId, values: { State: "Done", Nights: 2 } })) });
    expect(results.map(({ previous }: { previous: unknown }) => previous)).toEqual(Array.from({ length: 3 }, () => ({ State: "Open" })));
    await tool("update_database_row", { databaseId, rowId: ids[1], values: { Nights: 5 } });
    const back = await tool("update_database_rows", { databaseId, items: results.map((r: any) => ({ rowId: r.rowId, values: r.previous, expectedRevision: r.historicalRevision })) });
    expect(back.summary).toEqual({ committed: 2, conflict: 1 });
    expect(back.results[1]).toMatchObject({ code: "stale_revision" });
    expect((await rowsOf(tool, databaseId)).map(({ values }) => values.State)).toEqual(["Open", "Done", "Open"]);
    // As before for a script: an identity wants a guard, or a word that none is meant.
    const { operationIds } = await tool("issue_bulk_operation_ids", { databaseId, targets: [{ kind: "update", rowId: ids[0] }] });
    const item = { operationId: operationIds[0], rowId: ids[0], values: { State: "Cancelled" } };
    expect(await refused(tool("update_database_rows", { databaseId, items: [item] }))).toContain("unconditional_patch");
    const first = await tool("update_database_rows", { databaseId, items: [item], conflictPolicy: "unconditional_patch" });
    expect(first.results[0]).toMatchObject({ operationId: operationIds[0], status: "committed", previous: { State: "Open" } });
    expect((await tool("update_database_rows", { databaseId, items: [item], conflictPolicy: "unconditional_patch" })).results[0]).not.toHaveProperty("previous");
  });

  it("don't fill an answer with long texts", async () => {
    const tool = await agent();
    const { id: databaseId } = await tool("create_database", { spaceId: hotel, title: "Texts", columns: [{ name: "Note", type: "text" }] });
    const ids = await fill(tool, databaseId, 8, { Note: "n".repeat(15_000) });
    const { results } = await tool("update_database_rows", { databaseId, items: ids.map((rowId) => ({ rowId, values: { Note: "" } })) });
    expect(results.filter((r: { previous?: unknown }) => r.previous)).toHaveLength(6);
    expect(results[7]).toMatchObject({ status: "committed", previousLeftOut: true });
  });

  it("say it for rows found by a key too", async () => {
    const tool = await agent();
    const databaseId = await orders(tool);
    const { properties } = await tool("get_database_schema", { databaseId });
    const nights = properties.find((p: { name: string }) => p.name === "Nights").id;
    const { uniqueConstraints } = await tool("set_database_unique_constraints", { databaseId, constraints: [{ propertyIds: [nights] }] });
    const upsert = async (State: string) => (await tool("upsert_database_rows", { databaseId, constraintId: uniqueConstraints[0].id, items: [{ values: { Nights: 7, State } }] })).results[0];
    expect(await upsert("Open")).toMatchObject({ status: "created" });
    expect(await upsert("Done")).toMatchObject({ status: "updated", previous: { State: "Open" } });
  });
});

describe("the cells of one row", () => {
  it("go back from what the answer said they held, whatever they hold", async () => {
    const mia = await inviteUser(app, boris, { name: "Mia Berger", email: "mia@example.com", password: "password-of-mia" });
    ok(await boris.put(`/api/workspaces/${hotel}/members`, { userId: await mia.id(), role: "editor" }));
    const tool = await agent();
    const { id: databaseId } = await tool("create_database", {
      spaceId: hotel, title: "Rooms",
      columns: [{ name: "Kind", type: "select", options: ["Single", "Double"] }, { name: "With", type: "multi_select", options: ["Bath", "View"] }, { name: "State", type: "status" }, { name: "Free", type: "date" }, { name: "Who", type: "person" }, { name: "Plan", type: "file" }, { name: "Clean", type: "checkbox" }],
    });
    await tool("create_database_property", { databaseId, name: "Next to", type: "relation", config: { databaseId } });
    const { id: neighbour } = await tool("add_database_row", { databaseId, values: { Nom: "12" } });
    const { id: rowId } = await tool("add_database_row", { databaseId, values: {} });
    const { id: plan } = await tool("upload_attachment", { pageId: rowId, filename: "plan.txt", mimeType: "text/plain", data: Buffer.from("plan").toString("base64") });
    const first = { Nom: "11", Kind: "Single", With: ["Bath", "View"], State: "Terminé", Free: { start: "2027-01-08", end: null }, Who: [await mia.id()], Plan: [plan], Clean: true, "Next to": [neighbour] };
    expect((await tool("update_database_row", { databaseId, rowId, values: first })).previous).toMatchObject({ Nom: "", Kind: null, With: null, Who: null, Plan: null, "Next to": null });
    const was = (await rowsOf(tool, databaseId))[1]!.values;
    const next = { Nom: "11a", Kind: "Double", With: ["View"], State: "En cours", Free: { start: "2027-02-01" }, Who: null, Plan: null, Clean: false, "Next to": null };
    const { previous } = await tool("update_database_row", { databaseId, rowId, values: next });
    expect(previous).toEqual(first);
    await tool("update_database_row", { databaseId, rowId, values: previous, expected: next });
    expect((await rowsOf(tool, databaseId))[1]!.values).toEqual(was);
    // The other way: what it held is known by the same form, files included. Changed since, nothing is written.
    await tool("update_database_row", { databaseId, rowId, values: { Kind: null }, expected: previous });
    expect(await refused(tool("update_database_row", { databaseId, rowId, values: { Nom: "x" }, expected: previous }))).toContain("nothing was written");
    expect((await rowsOf(tool, databaseId))[1]!.title).toBe("11");
    // A row template, which is no row of the list, has it too.
    const { id: template } = await tool("create_row_template", { databaseId, title: "Room" });
    expect(await tool("update_database_row", { databaseId, rowId: template, values: { Kind: "Double" } })).toEqual({ ok: true, previous: { Kind: null } });
  });
});

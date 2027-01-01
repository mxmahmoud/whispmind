import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pages } from "../src/db/schema.js";
import { OUTPUTS } from "../src/mcp-outputs.js";
import { PAGES_AT_ONCE } from "../src/mcp-parts.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { bothClients, newClient, oldClient, rawRequest, type Said } from "./mcp-clients.js";

// Answers as objects beside the text, for programs and for clients that go by them.

let app: FastifyInstance;
let boris: Client;
let personal: string;
let base: string;
let token: string;

beforeAll(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  base = await app.listen({ port: 0, host: "127.0.0.1" });
  token = (await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal], readOnly: false, expiresInDays: null })).json().token;
});
afterAll(() => app.close());

type Ask = (name: string, args?: object) => Promise<Said>;
/** Three rooms, two of them open. */
async function rooms(ask: Ask) {
  const does = async (name: string, args: object) => JSON.parse((await ask(name, args)).text);
  const { id: databaseId } = await does("create_database", { spaceId: personal, title: "Rooms", columns: [{ name: "State", type: "select", options: ["Open", "Closed"] }, { name: "Beds", type: "number" }, { name: "Number", type: "text" }] });
  const { properties } = await does("get_database_schema", { databaseId });
  const column = (name: string) => properties.find((p: { name: string }) => p.name === name).id as string;
  await does("set_database_unique_constraints", { databaseId, constraints: [{ propertyIds: [column("Number")] }] });
  const { uniqueConstraints } = await does("get_database_schema", { databaseId });
  return { databaseId, constraintId: uniqueConstraints[0].id as string, title: properties.find((p: { type: string }) => p.type === "title").name as string };
}

describe("an answer as an object", () => {
  it("fits what its tool says of it, in each of its forms, and is the text beside it", async () => {
    for (const { version, client, ask } of await bothClients(base, token)) {
      const { tools } = await client.listTools();
      const says = tools.filter((tool) => tool.outputSchema);
      expect(says.map((tool) => tool.name).sort(), version).toEqual(Object.keys(OUTPUTS).sort());
      for (const { outputSchema } of says) expect(outputSchema).toMatchObject({ type: "object" });

      const { databaseId, constraintId, title } = await rooms(ask);
      const seen = new Set<string>();
      // Having the list, both libraries refuse an answer that doesn't fit.
      const gives = async (name: string, args: object) => {
        const { refused, text, structured } = await ask(name, args);
        expect(refused, `${name}: ${text}`).toBe(false);
        seen.add(name);
        return { text: JSON.parse(text), structured };
      };
      const same = async (name: string, args: object) => {
        const { text, structured } = await gives(name, args);
        expect(structured, name).toEqual(text);
        return structured;
      };
      const row = await same("add_database_row", { databaseId, values: { [title]: "Blue", State: "Open", Beds: 2, Number: "1" } });
      expect(await same("add_database_rows", { databaseId, items: [{ values: { [title]: "Green", State: "Open", Number: "2" } }, { values: { [title]: "Red", State: "Nowhere" } }] })).toMatchObject({ results: [{ index: 0, status: "committed" }, { index: 1, status: "rejected" }] });
      expect(await same("update_database_rows", { databaseId, items: [{ rowId: row.id, values: { Beds: 3 } }] })).toMatchObject({ results: [{ rowId: row.id }] });
      expect(await same("upsert_database_rows", { databaseId, constraintId, items: [{ values: { Number: "1", State: "Closed" } }, { values: { Number: "3" } }] })).toMatchObject({ results: [{ status: "updated" }, { status: "created" }] });
      expect(await same("update_database_row", { databaseId, rowId: row.id, values: { Beds: 4 } })).toMatchObject({ ok: true, previous: { Beds: 3 } });
      await same("update_database_row", { databaseId, rowId: row.id, values: {} });
      expect((await same("get_database", { databaseId })).columns).toContainEqual(expect.objectContaining({ name: "State", options: ["Open", "Closed"] }));
      expect(await same("query_database", { databaseId })).toMatchObject({ total: 3, nextCursor: null });
      expect((await same("query_database", { databaseId, limit: 1 })).nextCursor).toBeTypeOf("string");
      expect((await same("aggregate_database", { databaseId, groupBy: "State" })).groups).toContainEqual(expect.objectContaining({ value: null, count: 1 }));
      await same("aggregate_database", { databaseId, measures: [{ propertyId: "Beds", fn: "sum" }] });
      await same("aggregate_database", { databaseId, groupBy: "State", measures: [{ propertyId: "Beds", fn: "sum" }] });
      const page = await same("create_page", { spaceId: personal, title: "House rules", markdown: "Closed at ten." });
      expect(await same("search", { query: "house" })).toMatchObject({ results: expect.arrayContaining([expect.objectContaining({ id: page.id, title: "House rules", url: `${app.config.appUrl}/page/${page.id}` })]) });
      expect(await same("search", { query: "nothing of the kind" })).toEqual({ results: [] });
      await same("search", { limit: 2 });
      await same("list_pages", { spaceId: personal, limit: 1 });
      await same("list_pages", { parentId: page.id });
      // Their text is the list alone, as it has always been.
      for (const [name, args, key] of [["list_spaces", {}, "spaces"], ["list_spaces", { includeMembers: true }, "spaces"], ["list_pages", { spaceId: personal }, "pages"]] as const) {
        const { text, structured } = await gives(name, args);
        expect(text.length, name).toBeGreaterThan(0);
        expect(structured, name).toEqual({ [key]: text });
      }
      expect([...seen].sort()).toEqual(Object.keys(OUTPUTS).sort());

      // A refusal has none, and both libraries take it.
      expect(await ask("query_database", { databaseId: "nope" })).toEqual({ refused: true, text: expect.stringContaining("Not found") });
      expect(await ask("read_page", { pageId: page.id })).not.toHaveProperty("structured");
      expect(await ask("whoami")).not.toHaveProperty("structured");
    }
  });

  it("would be refused by a client if it didn't fit", async () => {
    // So that the test above holds what it says.
    const broken: typeof fetch = async (url, init) => {
      const res = await fetch(url, init);
      return new Response((await res.text()).replaceAll('"structuredContent":{"spaces":', '"structuredContent":{"rooms":'), { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
    };
    for (const { client, ask } of [await oldClient(base, token, broken), await newClient(base, token, undefined, broken)]) {
      await client.listTools();
      await expect(ask("list_spaces")).rejects.toThrow(/schema/i);
    }
  });

  it("isn't given to a client that doesn't know it: one of an older version, or one that says none", async () => {
    for (const version of [undefined, "2025-03-26"]) {
      const { result } = await rawRequest(app, token, "tools/list", {}, { version });
      expect(JSON.stringify(result)).not.toContain("outputSchema");
      for (const [name, args] of [["list_spaces", {}], ["search", { query: "rooms" }]] as const)
        expect(Object.keys((await rawRequest(app, token, "tools/call", { name, arguments: args }, { version })).result), name).toEqual(["content"]);
    }
    for (const version of ["2025-06-18", "2025-11-25", "2026-07-28"])
      expect((await rawRequest(app, token, "tools/call", { name: "list_spaces", arguments: {} }, { version })).result.structuredContent, version).toMatchObject({ spaces: [{ id: personal }] });
  });

  it("is a list of pages also for a very large space", async () => {
    const team = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id as string;
    const large = (await boris.post("/api/tokens", { name: "Agent", workspaceIds: [team], readOnly: true, expiresInDays: null })).json().token as string;
    const now = new Date();
    for (let from = 0; from <= PAGES_AT_ONCE.whole; from += 251)
      app.db.insert(pages).values(Array.from({ length: 251 }, (_, i) => ({ id: `p${from + i}`, workspaceId: team, kind: "page" as const, title: `Page ${from + i}`, position: from + i, createdAt: now, updatedAt: now }))).run();
    for (const { client, ask } of await bothClients(base, large)) {
      await client.listTools();
      const { text, structured } = await ask("list_pages", { spaceId: team });
      expect(structured).toEqual(JSON.parse(text));
      expect(structured.pages).toHaveLength(PAGES_AT_ONCE.usual);
    }
  });
});

import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { tIn } from "@whispmind/shared";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { pages } from "../src/db/schema.js";
import { makeApp, setupAdmin } from "./helpers.js";

type Cell = Record<string, unknown>;
const apps: FastifyInstance[] = [];
const clients: McpClient[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
  for (const app of apps.splice(0)) {
    await app.close();
    if (app.db.$client.open) app.db.$client.close();
  }
});

async function setup() {
  const app = await makeApp();
  apps.push(app);
  const c = await setupAdmin(app);
  const ws = await c.personalWorkspace();
  const database = async (title: string) => (await c.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database;
  const property = async (db: string, name: string, type: string, config: Cell = {}) => {
    const res = await c.post(`/api/databases/${db}/properties`, { name, type, config });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().property as { id: string };
  };
  const add = (db: string, title: string, values: Cell = {}) => c.post(`/api/databases/${db}/rows`, { title, values });
  const rowsOf = async (db: string) => (await c.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string; values: Cell }[];
  const constrain = (db: string, constraints: Cell[]) => c.put(`/api/databases/${db}/unique-constraints`, { constraints });
  return { app, c, ws, database, property, add, rowsOf, constrain };
}

describe("unique constraints", () => {
  it("refuses a constraint while rows share a value, listing the groups, and accepts it once they are fixed", async () => {
    const { c, database, property, add, rowsOf, constrain } = await setup();
    const db = await database("Synthetic catalog");
    const code = await property(db.id, "Code", "text");
    for (let i = 0; i < 200; i++) {
      // Two groups of duplicates, one differing by case and spacing; every 7th row has no code at all.
      const value = i === 10 || i === 11 ? (i === 10 ? "dup-a" : "  DUP-A ") : i === 50 || i === 51 ? "dup-b" : i % 7 === 0 ? "" : `code-${i}`;
      expect((await add(db.id, `Item ${i}`, value ? { [code.id]: value } : {})).statusCode).toBe(200);
    }
    const refused = await constrain(db.id, [{ propertyIds: [code.id] }]);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error).toBe("unique_duplicates");
    expect(refused.json().details.total).toBe(2);
    expect(refused.json().details.groups.map((g: { rows: unknown[] }) => g.rows.length)).toEqual([2, 2]);
    expect(refused.json().message).toContain("Item 10");
    // Nothing was stored.
    expect((await c.get(`/api/databases/${db.id}`)).json().database.uniqueConstraints).toBeUndefined();

    const rows = await rowsOf(db.id);
    const byTitle = (t: string) => rows.find((r) => r.title === t)!.id;
    expect((await c.patch(`/api/databases/${db.id}/rows/${byTitle("Item 11")}`, { values: { [code.id]: "dup-a-2" } })).statusCode).toBe(200);
    expect((await c.patch(`/api/databases/${db.id}/rows/${byTitle("Item 51")}`, { values: { [code.id]: null } })).statusCode).toBe(200);
    const ok = await constrain(db.id, [{ propertyIds: [code.id] }]);
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await c.get(`/api/databases/${db.id}`)).json().database.uniqueConstraints).toEqual([expect.objectContaining({ propertyIds: [code.id], caseInsensitive: true, trim: true })]);
  });

  it("refuses single writes that repeat a value, naming the row, and never compares empty values", async () => {
    const { c, database, property, add, rowsOf, constrain } = await setup();
    const db = await database("Synthetic parts");
    const code = await property(db.id, "Code", "text");
    expect((await constrain(db.id, [{ propertyIds: [code.id] }])).statusCode).toBe(200);
    const first = await add(db.id, "First part", { [code.id]: "AB-1" });
    expect(first.statusCode).toBe(200);
    const repeated = await add(db.id, "Second part", { [code.id]: " ab-1 " });
    expect(repeated.statusCode).toBe(409);
    expect(repeated.json().error).toBe("unique_violation");
    // Words for people, in their language; the ids are beside them, for apps and agents.
    const { id } = first.json().row;
    expect(repeated.json().message).toBe(tIn("fr", "error.uniqueTaken", { columns: "Code", row: "First part" }));
    expect(repeated.json().details).toEqual({ constraintId: expect.any(String), propertyIds: [code.id], row: { id, title: "First part" } });
    expect(await rowsOf(db.id)).toHaveLength(1);
    // Empty values never conflict, however many.
    expect((await add(db.id, "No code 1")).statusCode).toBe(200);
    expect((await add(db.id, "No code 2", { [code.id]: "" })).statusCode).toBe(200);
    expect((await add(db.id, "No code 3", { [code.id]: "   " })).statusCode).toBe(200);
    const second = await add(db.id, "Second part", { [code.id]: "AB-2" });
    const secondId = second.json().row.id;
    expect((await c.patch(`/api/databases/${db.id}/rows/${secondId}`, { values: { [code.id]: "ab-1" } })).statusCode).toBe(409);
    // Keeping its own value, or changing another cell, is fine.
    expect((await c.patch(`/api/databases/${db.id}/rows/${secondId}`, { values: { [code.id]: "AB-2" } })).statusCode).toBe(200);
    expect((await c.patch(`/api/databases/${db.id}/rows/${secondId}`, { title: "Renamed" })).statusCode).toBe(200);
    // A copy of a row leaves the constrained cell empty.
    const copy = await c.post(`/api/databases/${db.id}/rows/${secondId}/duplicate`, {});
    expect(copy.statusCode, copy.body).toBe(200);
    expect(copy.json().row.values[code.id] ?? null).toBeNull();
  });

  it("follows caseInsensitive and trim, and combinations of columns", async () => {
    const { database, property, add, constrain } = await setup();
    const db = await database("Synthetic years");
    const code = await property(db.id, "Code", "text");
    const year = await property(db.id, "Year", "number");
    expect((await constrain(db.id, [{ propertyIds: [code.id], caseInsensitive: false, trim: false }])).statusCode).toBe(200);
    expect((await add(db.id, "a", { [code.id]: "Abc" })).statusCode).toBe(200);
    expect((await add(db.id, "b", { [code.id]: "abc" })).statusCode).toBe(200);
    expect((await add(db.id, "c", { [code.id]: "abc " })).statusCode).toBe(200);
    expect((await add(db.id, "d", { [code.id]: "abc" })).statusCode).toBe(409);
    const together = await database("Synthetic pairs");
    const c2 = await property(together.id, "Code", "text");
    const y2 = await property(together.id, "Year", "number");
    expect((await constrain(together.id, [{ propertyIds: [c2.id, y2.id] }])).statusCode).toBe(200);
    expect((await add(together.id, "x", { [c2.id]: "A", [y2.id]: 2030 })).statusCode).toBe(200);
    expect((await add(together.id, "y", { [c2.id]: "A", [y2.id]: 2031 })).statusCode).toBe(200);
    expect((await add(together.id, "z", { [c2.id]: "a", [y2.id]: 2030 })).statusCode).toBe(409);
    // One empty column: the pair is not compared.
    expect((await add(together.id, "w1", { [c2.id]: "A" })).statusCode).toBe(200);
    expect((await add(together.id, "w2", { [c2.id]: "A" })).statusCode).toBe(200);
    void year;
  });

  it("validates the constraints and protects the columns they read", async () => {
    const { c, database, property, add, constrain } = await setup();
    const db = await database("Synthetic rules");
    const code = await property(db.id, "Code", "text");
    const when = await property(db.id, "When", "date");
    const many = await property(db.id, "Tags", "multi_select", { options: [{ id: "a", name: "A", color: "red" }] });
    expect((await constrain(db.id, [{ propertyIds: [when.id] }])).statusCode).toBe(400);
    expect((await constrain(db.id, [{ propertyIds: [many.id] }])).statusCode).toBe(400);
    expect((await constrain(db.id, [{ propertyIds: ["missing"] }])).statusCode).toBe(400);
    expect((await constrain(db.id, [{ propertyIds: [code.id, code.id] }])).statusCode).toBe(400);
    expect((await constrain(db.id, [{ propertyIds: [code.id] }, { propertyIds: [code.id] }])).statusCode).toBe(400);
    expect((await constrain(db.id, Array.from({ length: 6 }, () => ({ propertyIds: [code.id] })))).statusCode).toBe(400);
    expect((await constrain(db.id, [{ propertyIds: [code.id] }])).statusCode).toBe(200);
    // The column cannot be deleted or retyped while a constraint reads it; removing the constraint frees it.
    expect((await c.delete(`/api/databases/${db.id}/properties/${code.id}`)).statusCode).toBe(409);
    expect((await c.patch(`/api/databases/${db.id}/properties/${code.id}`, { type: "select" })).statusCode).toBe(409);
    expect((await constrain(db.id, [])).statusCode).toBe(200);
    // A conversion that would make two values equal is refused: "Red" and "red" differ here, but become one option.
    expect((await constrain(db.id, [{ propertyIds: [code.id], caseInsensitive: false }])).statusCode).toBe(200);
    expect((await add(db.id, "r1", { [code.id]: "Red" })).statusCode).toBe(200);
    expect((await add(db.id, "r2", { [code.id]: "red" })).statusCode).toBe(200);
    const converted = await c.post(`/api/databases/${db.id}/properties/${code.id}/convert`, { type: "select" });
    expect(converted.statusCode).toBe(409);
    expect(converted.json().message).toContain("sharing a value");
    expect((await c.post(`/api/databases/${db.id}/properties/${code.id}/convert/preview`, { type: "select" })).json().blocked).toContain("sharing a value");
    expect((await constrain(db.id, [])).statusCode).toBe(200);
    expect((await add(db.id, "x", { [code.id]: "1" })).statusCode).toBe(200);
    expect((await c.delete(`/api/databases/${db.id}/properties/${code.id}`)).statusCode).toBe(200);
  });

  it("keeps a constrained select unique through an option merge", async () => {
    const { c, database, property, add, constrain, rowsOf } = await setup();
    const db = await database("Synthetic slots");
    const slot = await property(db.id, "Slot", "select", { options: [{ id: "a", name: "A", color: "red" }, { id: "b", name: "B", color: "blue" }] });
    expect((await add(db.id, "one", { [slot.id]: "a" })).statusCode).toBe(200);
    expect((await add(db.id, "two", { [slot.id]: "b" })).statusCode).toBe(200);
    expect((await constrain(db.id, [{ propertyIds: [slot.id] }])).statusCode).toBe(200);
    const merge = await c.post(`/api/databases/${db.id}/properties/${slot.id}/merge-options`, { from: ["b"], into: "a" });
    expect(merge.statusCode).toBe(409);
    expect(merge.json().error).toBe("unique_violation");
    expect((await rowsOf(db.id)).map((r) => r.values[slot.id]).sort()).toEqual(["a", "b"]);
  });

  it("lets only one of two parallel writers succeed", async () => {
    const { c, database, property, constrain, rowsOf } = await setup();
    const db = await database("Synthetic race");
    const code = await property(db.id, "Code", "text");
    expect((await constrain(db.id, [{ propertyIds: [code.id] }])).statusCode).toBe(200);
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => c.post(`/api/databases/${db.id}/rows`, { title: `Writer ${i}`, values: { [code.id]: "SAME" } })));
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409, 409, 409, 409, 409]);
    expect(await rowsOf(db.id)).toHaveLength(1);
  });
});

describe("unique constraints in bulk", () => {
  it("commits the rows that do not conflict and rejects the others with unique_violation", async () => {
    const app = await makeApp();
    apps.push(app);
    const admin = await setupAdmin(app);
    const space = await admin.personalWorkspace();
    const database = (await admin.post("/api/databases", { workspaceId: space, title: "Synthetic bulk" })).json().database;
    const code = (await admin.post(`/api/databases/${database.id}/properties`, { name: "Code", type: "text" })).json().property.id as string;
    expect((await admin.put(`/api/databases/${database.id}/unique-constraints`, { constraints: [{ propertyIds: [code] }] })).statusCode).toBe(200);
    await admin.post(`/api/databases/${database.id}/rows`, { values: { [code]: "taken-1" } });
    await admin.post(`/api/databases/${database.id}/rows`, { values: { [code]: "taken-2" } });
    const issued = (await admin.post("/api/tokens", { name: "Synthetic agent", workspaceIds: [space], readOnly: false, expiresInDays: null })).json();
    const base = await app.listen({ port: 0, host: "127.0.0.1" });
    const client = new McpClient({ name: "synthetic-unique", version: "1.0.0" });
    clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + issued.token } } }));
    const principal = await admin.id();
    const ids = app.bulkLifecycle!.issue({ userId: principal, databaseId: database.id }, Array.from({ length: 10 }, () => ({ kind: "create" as const }))).operationIds;
    // Two conflict with stored rows (one by case), and the last repeats a value of the same batch.
    const values = ["new-1", "TAKEN-1", "new-2", "new-3", "taken-2", "new-4", "new-5", "new-6", "new-7", "NEW-1"];
    const answer = await client.callTool({ name: "add_database_rows", arguments: { databaseId: database.id, items: ids.map((operationId, i) => ({ operationId, values: { [code]: values[i] } })) } }) as { isError?: boolean; content: { text: string }[] };
    expect(answer.isError ?? false, answer.content[0]?.text).toBe(false);
    const { results, summary } = JSON.parse(answer.content[0]!.text);
    expect(summary).toEqual({ committed: 7, rejected: 3 });
    expect(results.filter((r: { status: string }) => r.status === "rejected").map((r: { index: number; code: string }) => [r.index, r.code])).toEqual([[1, "unique_violation"], [4, "unique_violation"], [9, "unique_violation"]]);
    const rows = (await admin.get(`/api/databases/${database.id}`)).json().database.rows;
    expect(rows).toHaveLength(9);
    // The schema tool shows the constraint.
    const schema = JSON.parse(((await client.callTool({ name: "get_database_schema", arguments: { databaseId: database.id } })) as { content: { text: string }[] }).content[0]!.text);
    expect(schema.uniqueConstraints).toEqual([expect.objectContaining({ propertyIds: [code] })]);
    // The write tool replaces the list; a duplicate group is explained in its refusal.
    const set = await client.callTool({ name: "set_database_unique_constraints", arguments: { databaseId: database.id, constraints: [] } }) as { isError?: boolean; content: { text: string }[] };
    expect(set.isError ?? false).toBe(false);
    const dup = await admin.post(`/api/databases/${database.id}/rows`, { values: { [code]: "taken-1" } });
    expect(dup.statusCode).toBe(200);
    const again = await client.callTool({ name: "set_database_unique_constraints", arguments: { databaseId: database.id, constraints: [{ propertyIds: [code] }] } }) as { isError?: boolean; content: { text: string }[] };
    expect(again.isError).toBe(true);
    expect(again.content[0]!.text).toContain("already share a value");
    // One refused row: an agent is told which constraint and which row, by their ids too.
    const { row } = (await admin.post(`/api/databases/${database.id}/rows`, { values: { [code]: "alone" } })).json();
    await admin.delete(`/api/pages/${dup.json().row.id}`);
    expect((await admin.put(`/api/databases/${database.id}/unique-constraints`, { constraints: [{ propertyIds: [code] }] })).statusCode).toBe(200);
    const constraintId = (await admin.get(`/api/databases/${database.id}`)).json().database.uniqueConstraints[0].id;
    const refused = await client.callTool({ name: "add_database_row", arguments: { databaseId: database.id, values: { [code]: "alone" } } }) as { isError?: boolean; content: { text: string }[] };
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain(JSON.stringify({ constraintId, propertyIds: [code], row: { id: row.id, title: "" } }));
  });
});

describe("unique constraints and the trash", () => {
  it("bring a row back from the trash only while its value is still free", async () => {
    const { c, database, property, add, constrain } = await setup();
    const db = await database("Synthetic badges");
    const code = await property(db.id, "Code", "text");
    expect((await constrain(db.id, [{ propertyIds: [code.id] }])).statusCode).toBe(200);
    const first = (await add(db.id, "First", { [code.id]: "B-7" })).json().row.id as string;
    expect((await c.delete(`/api/pages/${first}`)).statusCode).toBe(200);
    // A row in the trash doesn't hold its value: another row can take it.
    const second = (await add(db.id, "Second", { [code.id]: "b-7 " })).json().row.id as string;
    const refused = await c.post(`/api/pages/${first}/restore`, {});
    expect(refused.statusCode, refused.body).toBe(409);
    expect(refused.json().error).toBe("unique_violation");
    expect(refused.json().message).toContain("Second");
    expect((await c.get(`/api/databases/${db.id}`)).json().database.rows.map((r: { id: string }) => r.id)).toEqual([second]);
    // Once the value is free again, the row comes back.
    expect((await c.delete(`/api/pages/${second}`)).statusCode).toBe(200);
    expect((await c.post(`/api/pages/${first}/restore`, {})).statusCode).toBe(200);
  });
});

describe("unique constraints and CSV imports", () => {
  it("refuse an import that repeats a value, against existing rows or within the file, and keep nothing of it", async () => {
    const { c, database, property, add, rowsOf, constrain } = await setup();
    const db = await database("Synthetic parts");
    const code = await property(db.id, "Code", "text");
    expect((await constrain(db.id, [{ propertyIds: [code.id] }])).statusCode).toBe(200);
    await add(db.id, "Existing", { [code.id]: "P-1" });

    // Against a row already there (case and spaces folded as for single writes).
    const clash = await c.post(`/api/databases/${db.id}/import`, { csv: "Name,Code\nNew one,p-1 \nOther,P-2\n" });
    expect(clash.statusCode, clash.body).toBe(409);
    expect(clash.json().error).toBe("unique_violation");
    expect(clash.json().message).toContain("Existing");
    // Within the file itself.
    const twice = await c.post(`/api/databases/${db.id}/import`, { csv: "Name,Code\nA,P-3\nB,P-3\n" });
    expect(twice.statusCode, twice.body).toBe(409);
    expect(twice.json().error).toBe("unique_violation");
    // Nothing of the refused imports was kept.
    expect((await rowsOf(db.id)).map((r) => r.title)).toEqual(["Existing"]);

    // Empty values are never compared; distinct values go in.
    const ok = await c.post(`/api/databases/${db.id}/import`, { csv: "Name,Code\nC,P-4\nD,\nE,\n" });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().imported).toBe(3);
    expect((await rowsOf(db.id)).map((r) => r.title).sort()).toEqual(["C", "D", "E", "Existing"]);
  });
});

describe("unique constraints at scale", () => {
  it("keeps a write on 10,000 rows quick", async () => {
    const db = openDb(":memory:");
    const dataDir = fs.mkdtempSync("/tmp/whispmind-test-");
    const app = await buildApp({ db, config: loadConfig({ APP_SECRET: "test-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false" }) });
    apps.push(app);
    const c = await setupAdmin(app);
    const ws = await c.personalWorkspace();
    const user = await c.id();
    const big = async (title: string) => {
      const database = (await c.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database as { id: string };
      const code = (await c.post(`/api/databases/${database.id}/properties`, { name: "Code", type: "text" })).json().property.id as string;
      db.transaction((tx) => {
        for (let i = 0; i < 10_000; i++) tx.insert(pages).values({ id: randomUUID(), kind: "row", workspaceId: ws, parentId: database.id, title: `Row ${i}`, props: { [code]: `code-${i}` }, position: i, createdBy: user }).run();
      });
      // The filled rows don't wait for the search index: working them off, 500 at a time between the writes below, would
      // take most of the test and be measured with the writes.
      db.$client.exec("DELETE FROM search_stale");
      return { id: database.id, code };
    };
    const plainDb = await big("Synthetic big");
    const checkedDb = await big("Synthetic big, unique");
    expect((await c.put(`/api/databases/${checkedDb.id}/unique-constraints`, { constraints: [{ propertyIds: [checkedDb.code] }] })).statusCode).toBe(200);
    const write = async (target: { id: string; code: string }, value: string) => {
      const start = performance.now();
      expect((await c.post(`/api/databases/${target.id}/rows`, { values: { [target.code]: value } })).statusCode).toBe(200);
      return performance.now() - start;
    };
    // Writes to the two databases alternate, so load from test files running alongside weighs on both alike,
    // and medians leave out the odd pause.
    for (let i = 0; i < 5; i++) {
      await write(plainDb, `warm-${i}`);
      await write(checkedDb, `warm-${i}`);
    }
    const plain: number[] = [];
    const checked: number[] = [];
    for (let i = 0; i < 31; i++) {
      plain.push(await write(plainDb, `fresh-${i}`));
      checked.push(await write(checkedDb, `fresh-${i}`));
    }
    const median = (times: number[]) => [...times].sort((a, b) => a - b)[times.length >> 1]!;
    expect(median(checked)).toBeLessThan(median(plain) + 250);
    expect((await c.post(`/api/databases/${checkedDb.id}/rows`, { values: { [checkedDb.code]: "CODE-9999" } })).statusCode).toBe(409);
  }, 120_000);
});

describe("matching a row by its key (the read half of an upsert)", () => {
  it("answers none, unchanged, changed, empty key and ambiguous, leaves the key as stored and writes nothing", async () => {
    const { app, c, database, property, add, rowsOf, constrain } = await setup();
    const db = await database("Keyed");
    const code = await property(db.id, "Code", "text");
    const stock = await property(db.id, "Stock", "number");
    expect((await constrain(db.id, [{ propertyIds: [code.id] }])).statusCode).toBe(200);
    const constraintId = (await c.get(`/api/databases/${db.id}`)).json().database.uniqueConstraints[0].id as string;
    const match = async (values: Cell, icon?: string | null) =>
      (await c.post(`/api/databases/${db.id}/rows/match`, { constraintId, values, ...(icon !== undefined ? { icon } : {}) })).json();
    await add(db.id, "One", { [code.id]: "A-1", [stock.id]: 3 });
    const [one] = await rowsOf(db.id);
    const stored = () => app.db.select().from(pages).where(eq(pages.id, one!.id)).get();
    const before = stored();

    expect(await match({ [code.id]: "B-2" })).toEqual({ match: "none" });
    expect(await match({ [code.id]: " a-1 ", [stock.id]: 3 })).toEqual({ match: "unchanged", rowId: one!.id });
    expect(await match({ Code: "A-1", Stock: 3 }, null)).toEqual({ match: "unchanged", rowId: one!.id });
    expect(await match({ [code.id]: "a-1", [stock.id]: 4 })).toEqual({ match: "changed", rowId: one!.id, patch: { [stock.id]: 4 } });
    expect(await match({ [code.id]: "A-1" }, "🍎")).toEqual({ match: "changed", rowId: one!.id, patch: {} });
    expect(await match({ [stock.id]: 4 })).toEqual({ match: "empty_key" });
    expect(await match({ [code.id]: "   ", [stock.id]: 4 })).toEqual({ match: "empty_key" });
    const unknown = await c.post(`/api/databases/${db.id}/rows/match`, { constraintId: "nope", values: {} });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error).toBe("unknown_constraint");
    expect((await c.post(`/api/databases/${db.id}/rows/match`, { constraintId, values: { Nope: 1, [code.id]: "A-1" } })).json().error).toBe("unknown_property");
    expect(stored()).toEqual(before);
    expect(await rowsOf(db.id)).toHaveLength(1);

    // Two rows holding one key (written without the check) are never guessed; a trashed row is no longer a row.
    await add(db.id, "Two", { [code.id]: "C-3" });
    const two = (await rowsOf(db.id)).find((r) => r.title === "Two")!;
    app.db.update(pages).set({ props: { [code.id]: "A-1" } }).where(eq(pages.id, two.id)).run();
    expect(await match({ [code.id]: "A-1" })).toEqual({ match: "ambiguous" });
    expect((await c.delete(`/api/pages/${two.id}`)).statusCode).toBe(200);
    expect(await match({ [code.id]: "A-1", [stock.id]: 3 })).toEqual({ match: "unchanged", rowId: one!.id });
  });
});

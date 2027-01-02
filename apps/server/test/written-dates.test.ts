import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { CellValue, DatabaseData, DatabaseProperty } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// A column of texts that becomes one of dates, and one read from a CSV file: what is written in words is kept. And what a change of a
// column would cost, asked before it is made.

let app: FastifyInstance;
let boris: Client;
let space: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
});
afterEach(async () => {
  await app.close();
});

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const createDb = async (title = "Stays"): Promise<DatabaseData> => ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title })).json().database;
const read = async (db: string): Promise<DatabaseData> => ok(await boris.get(`/api/databases/${db}`)).json().database;
const addProp = async (db: string, name: string, type: string, config: object = {}, more: object = {}): Promise<DatabaseProperty> =>
  ok(await boris.post(`/api/databases/${db}/properties`, { name, type, config, ...more })).json().property;
const addRows = async (db: string, prop: string, values: unknown[]) => {
  const ids: string[] = [];
  for (const [i, value] of values.entries()) ids.push(ok(await boris.post(`/api/databases/${db}/rows`, { title: `Row ${i}`, values: { [prop]: value } })).json().row.id);
  return ids;
};
const cells = async (db: string, prop: string): Promise<CellValue[]> => (await read(db)).rows.map((r) => r.values[prop] ?? null);
const column = async (db: string, name: string) => (await read(db)).properties.find((p) => p.name === name)!;

describe("a column of texts that becomes one of dates", () => {
  it("keeps the dates written in words, with their times and periods", async () => {
    const { id: db } = await createDb();
    const when = await addProp(db, "When", "text");
    await addRows(db, when.id, ["18 October 2018", "20. Oktober 2018", "2018/10/21", "October 22, 2018 3:00 PM", "October 23, 2018 → October 25, 2018", "no date"]);
    const url = `/api/databases/${db}/properties/${when.id}`;
    const before = await read(db);
    expect(ok(await boris.patch(url, { type: "date", dryRun: true })).json()).toEqual({ dryRun: true, rows: 6, cleared: 1, converted: 5 });
    expect(await read(db)).toEqual(before);

    expect(ok(await boris.patch(url, { type: "date" })).json().property).toMatchObject({ type: "date", config: { includeTime: true } });
    expect(await cells(db, when.id)).toEqual([
      { start: "2018-10-18", end: null },
      { start: "2018-10-20", end: null },
      { start: "2018-10-21", end: null },
      { start: "2018-10-22T15:00", end: null },
      { start: "2018-10-23", end: "2018-10-25" },
      null,
    ]);
  });

  it("has the month first where its dates show that, and days where no time says anything", async () => {
    const { id: db } = await createDb();
    const when = await addProp(db, "When", "text");
    await addRows(db, when.id, ["03/15/2026 12:00 AM", "04/05/2026 12:00 AM"]);
    const { property } = ok(await boris.patch(`/api/databases/${db}/properties/${when.id}`, { type: "date" })).json();
    expect(property.config).toEqual({});
    expect(await cells(db, when.id)).toEqual([{ start: "2026-03-15", end: null }, { start: "2026-04-05", end: null }]);
  });
});

describe("a change of a column that is only tried", () => {
  it("changes nothing: no cell, no option, no name in a formula", async () => {
    const { id: db } = await createDb();
    const kind = await addProp(db, "Kind", "select", { options: [{ id: "a", name: "Room", color: "red" }, { id: "b", name: "Suite", color: "blue" }] });
    const note = await addProp(db, "Note", "text");
    await addProp(db, "Twice", "formula", { expression: 'prop("Note") + prop("Note")' });
    await addRows(db, kind.id, ["a", "b", "a", null]);
    await addRows(db, note.id, ["12", "x"]);
    const before = await read(db);
    const tried = async (prop: string, body: object) => ok(await boris.patch(`/api/databases/${db}/properties/${prop}`, { ...body, dryRun: true })).json();

    // An option that is removed empties its cells; another type keeps the texts.
    expect(await tried(kind.id, { deleteOption: "a" })).toEqual({ dryRun: true, rows: 6, cleared: 2, converted: 0 });
    expect(await tried(kind.id, { type: "text" })).toEqual({ dryRun: true, rows: 6, cleared: 0, converted: 3 });
    expect(await tried(note.id, { type: "select" })).toMatchObject({ cleared: 0, converted: 2 });
    expect(await tried(note.id, { type: "number", name: "Count" })).toMatchObject({ cleared: 1, converted: 1 });
    // An "x" is a tick.
    expect(await tried(note.id, { type: "checkbox" })).toMatchObject({ cleared: 1, converted: 1 });
    expect(await tried(note.id, { type: "unique_id" })).toMatchObject({ cleared: 2, converted: 0 });
    expect(await tried(note.id, { description: "What the guest said" })).toMatchObject({ cleared: 0, converted: 0 });
    expect(await read(db)).toEqual(before);
  });

  it("is refused as the change would be", async () => {
    const { id: db, properties } = await createDb();
    const code = await addProp(db, "Code", "text");
    const url = `/api/databases/${db}/properties/${code.id}`;
    const title = properties.find((p) => p.type === "title")!;
    expect((await boris.patch(`/api/databases/${db}/properties/${title.id}`, { type: "text", dryRun: true })).statusCode).toBe(400);
    expect((await boris.patch(url, { type: "number", config: { default: "x" }, dryRun: true })).json().error).toBe("bad_default");
    ok(await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ name: "Code", propertyIds: [code.id] }] }));
    expect((await boris.patch(url, { type: "number", dryRun: true })).statusCode).toBe(409);
    expect((await boris.delete(`${url}?dryRun=true`)).statusCode).toBe(409);
    ok(await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [] }));
    ok(await boris.patch(`/api/pages/${db}`, { locked: true }));
    expect((await boris.patch(url, { type: "number", dryRun: true })).statusCode).toBe(423);
    expect((await boris.delete(`${url}?dryRun=true`)).statusCode).toBe(423);
  });

  it("says how many rows would lose a value with their column, those in the trash too, and what goes with it", async () => {
    const { id: db } = await createDb();
    const note = await addProp(db, "Note", "text");
    const [first] = await addRows(db, note.id, ["one", "two", null]);
    ok(await boris.post(`/api/databases/${db}/rows/delete`, { ids: [first] }));
    for (const said of ["true", "1", "True", ""]) expect(ok(await boris.delete(`/api/databases/${db}/properties/${note.id}?dryRun=${said}`)).json()).toEqual({ dryRun: true, rows: 3, cleared: 2 });
    expect(await cells(db, note.id)).toEqual(["two", null]);
    const other = await addProp(db, "Other", "text");
    ok(await boris.delete(`/api/databases/${db}/properties/${other.id}?dryRun=false`));
    expect(await column(db, "Other")).toBeUndefined();

    const { properties } = ok(await boris.put(`/api/databases/${db}/structure`, { subItems: true })).json() as { properties: DatabaseProperty[] };
    const [parent, children] = ["parent", "children"].map((role) => properties.find((p) => p.config.role === role)!);
    const [second, third] = (await read(db)).rows.map((r) => r.id);
    ok(await boris.patch(`/api/databases/${db}/rows/${third}`, { values: { [parent!.id]: [second] } }));
    expect(ok(await boris.delete(`/api/databases/${db}/properties/${parent!.id}?dryRun=true`)).json()).toEqual({ dryRun: true, rows: 3, cleared: 2, alsoDeletes: { id: children!.id, name: children!.name } });
    expect((await read(db)).properties).toHaveLength(properties.length);
  });

  it("isn't among the changes of a token", async () => {
    const { id: db } = await createDb();
    const note = await addProp(db, "Note", "text");
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json();
    const url = `/api/databases/${db}/properties/${note.id}`;
    const send = async (method: "PATCH" | "DELETE", path: string, payload?: object) => ok(await app.inject({ method, url: path, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${token}` } }));
    const changes = async () => (ok(await boris.get("/api/tokens/activity")).json().activity as unknown[]).length;
    await send("PATCH", url, { type: "number", dryRun: true });
    await send("DELETE", `${url}?dryRun=true`);
    expect(await changes()).toBe(0);
    await send("PATCH", url, { type: "number" });
    expect(await changes()).toBe(1);
  });
});

describe("dates in a CSV file", () => {
  const send = async (db: string, csv: string) => ok(await boris.post(`/api/databases/${db}/import`, { csv, own: true }));

  it("make a column of dates when all of them are, with their times", async () => {
    const { id: db, properties } = await createDb();
    const title = properties.find((p) => p.type === "title")!.name;
    await send(db, [`${title};Booked;Arrival;Stay;Note`, "A;18 October 2018;October 18, 2018 3:00 PM;18 Oct 2018 → 20 Oct 2018;18 October 2018", "B;19. Oktober 2018;;2018-10-21;soon"].join("\n"));
    const [booked, arrival, stay, note] = await Promise.all(["Booked", "Arrival", "Stay", "Note"].map((name) => column(db, name)));
    expect([booked, arrival, stay, note].map((p) => [p!.type, p!.config])).toEqual([["date", {}], ["date", { includeTime: true }], ["date", {}], ["text", {}]]);
    expect(await cells(db, booked!.id)).toEqual([{ start: "2018-10-18", end: null }, { start: "2018-10-19", end: null }]);
    expect(await cells(db, arrival!.id)).toEqual([{ start: "2018-10-18T15:00", end: null }, null]);
    expect(await cells(db, stay!.id)).toEqual([{ start: "2018-10-18", end: "2018-10-20" }, { start: "2018-10-21", end: null }]);
  });

  it("go into a column that is there as it holds them: days, or days with their time", async () => {
    const { id: db, properties } = await createDb();
    const title = properties.find((p) => p.type === "title")!.name;
    const day = await addProp(db, "Day", "date");
    const moment = await addProp(db, "Moment", "date", { includeTime: true });
    const at = "03/15/2026 08:00";
    await send(db, [`${title},Day,Moment`, `A,${at},${at}`, "B,04/05/2026,04/05/2026", "C,soon,"].join("\n"));
    expect(await cells(db, day.id)).toEqual([{ start: "2026-03-15", end: null }, { start: "2026-04-05", end: null }, null]);
    expect(await cells(db, moment.id)).toEqual([{ start: "2026-03-15T08:00", end: null }, { start: "2026-04-05", end: null }, null]);
  });

  it("are looked for in no time in a file of spaces", async () => {
    const { id: db, properties } = await createDb();
    const title = properties.find((p) => p.type === "title")!.name;
    await addProp(db, "Day", "date");
    const began = performance.now();
    await send(db, [`${title},Day,Other`, ...Array.from({ length: 120 }, (_, i) => `${i},"2026-01-05${" ".repeat(20_000)}x","${" ".repeat(20_000)}→"`)].join("\n"));
    expect(performance.now() - began).toBeLessThan(10_000);
  });
});

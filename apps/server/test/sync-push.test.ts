import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { databaseProperties, pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// What a push to a server (POST /api/sync/:space/push) leaves alone: everything outside the space it goes to, whatever the
// changes name. Robin pushes into a space of their own; "Office" is a space of the administrator, with a database of customers.
let app: FastifyInstance;
let admin: Client;
let robin: Client;
let own: string;
let office: string;
let clock = 0;

type Config = Record<string, unknown>;
type Column = { id: string; name: string; type: string; config: Config };
type Send = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: object) => Promise<{ statusCode: number; body: string; json: () => any }>;

const bySession = (c: Client): Send => (method, url, body) => c.request(method, url, body);
/** Requests with a token of Robin's that covers their own space only. */
async function byToken(): Promise<Send> {
  const res = await robin.post("/api/tokens", { name: "Computer", workspaceIds: [own], readOnly: false, expiresInDays: null });
  expect(res.statusCode, res.body).toBe(200);
  const authorization = `Bearer ${res.json().token}`;
  return async (method, url, body) => app.inject({ method, url, payload: body, headers: { authorization } });
}

const makeDatabase = async (c: Client, workspaceId: string, title: string) => {
  const res = await c.post("/api/databases", { workspaceId, parentId: null, title });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database.id as string;
};
const makeColumn = async (c: Client, database: string, name: string, type: string, config: Config = {}, more: Config = {}) => {
  const res = await c.post(`/api/databases/${database}/properties`, { name, type, config, ...more });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property as Column;
};
const makeRow = async (c: Client, database: string, title: string, values: Config = {}) => {
  const res = await c.post(`/api/databases/${database}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id as string;
};
const stored = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get();
const cells = (id: string) => stored(id)?.props ?? {};
const columnsOf = (database: string) => app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, database)).all();
const columnOf = (id: string) => app.db.select().from(databaseProperties).where(eq(databaseProperties.id, id)).get();

/** A pushed page, each later than the one before. `fields`: the ones besides its title and its place that changed too. */
function pageChange(id: string, parentId: string | null, more: { kind?: string; props?: Config; [field: string]: unknown } = {}, workspaceId = own) {
  const at = ++clock;
  const { props = null, ...fields } = more;
  const fieldClock: Record<string, number> = { parentId: at, title: at };
  for (const f of Object.keys(fields)) fieldClock[f] = at;
  for (const p of Object.keys(props ?? {})) fieldClock[`p:${p}`] = at;
  const base = { title: `Pushed ${id}`, icon: null, fullWidth: false, cover: null, coverPosition: 50, position: 0, createdBy: null, createdAt: at };
  const rest = { kind: "page", deletedAt: null, deletedBy: null, template: false, defaultTemplateId: null, content: null };
  return { entity: "page", id, data: { id, workspaceId, parentId, ...base, ...rest, props, ...fields, fieldClock } };
}
function columnChange(id: string, databaseId: string, type: string, config: Config = {}, name = "Pushed") {
  const at = ++clock;
  return { entity: "property", id, data: { id, databaseId, name, type, config, position: 9, createdAt: at, syncClock: at } };
}
const gone = (entity: string, id: string) => ({ entity, id, deleted: true });
/** How many of these changes the server took. */
async function push(send: Send, ...changes: object[]): Promise<number> {
  const res = await send("POST", `/api/sync/${own}/push`, { peer: "computer-0001", changes });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().applied;
}

beforeEach(async () => {
  clock = Date.now() + 60_000;
  app = await makeApp();
  admin = await setupAdmin(app);
  robin = await inviteUser(app, admin, { name: "Robin", email: "robin@example.com", password: "robin-password", locale: "en" });
  own = await robin.personalWorkspace();
  office = (await admin.post("/api/workspaces", { name: "Office" })).json().workspace.id;
});
const join = async (role: string) => expect((await admin.put(`/api/workspaces/${office}/members`, { userId: await robin.id(), role })).statusCode).toBe(200);

describe("a pushed page", () => {
  let customers: string;
  let notes: string;
  beforeEach(async () => {
    customers = await makeDatabase(admin, office, "Customers");
    notes = await robin.createPage(own, "Notes");
  });
  const rowsOf = async (c: Client, database: string) => ((await c.get(`/api/databases/${database}`)).json().database.rows as { id: string }[]).map((r) => r.id);

  it("stays in the space it is pushed to: with a parent elsewhere it is left out, and the rest goes through", async () => {
    const plans = await admin.createPage(office, "Plans");
    const send = bySession(robin);
    const applied = await push(
      send,
      pageChange("under-page", plans),
      pageChange("in-database", customers, { kind: "row" }),
      pageChange("in-block", plans, { kind: "block" }),
      // Under a page that is left out itself.
      pageChange("deeper", "under-page"),
      // Parents of the space itself are fine, one that this push adds after its child too.
      pageChange("child", "parent"),
      pageChange("parent", notes),
    );
    expect(applied).toBe(2);
    for (const id of ["under-page", "in-database", "in-block", "deeper"]) expect(stored(id), id).toBeUndefined();
    expect([stored("child")!.parentId, stored("parent")!.parentId]).toEqual(["parent", notes]);
    expect(await rowsOf(admin, customers)).toEqual([]);
    expect((await robin.get(`/api/databases/${customers}/rows/in-database`)).statusCode).toBe(404);
  });

  it("isn't let in by a push that calls the database elsewhere a page of its own", async () => {
    const own = pageChange(customers, null, { kind: "database" });
    expect(await push(bySession(robin), own, pageChange("in-database", customers, { kind: "row" }))).toBe(0);
    expect(stored("in-database")).toBeUndefined();
    expect(stored(customers)).toMatchObject({ workspaceId: office, title: "Customers" });
  });

  it("isn't moved out of the space, and keeps its other changes", async () => {
    const mine = await makeDatabase(robin, own, "Ideas");
    const row = await makeRow(robin, mine, "An idea");
    const send = bySession(robin);
    expect(await push(send, pageChange(row, customers, { title: "A better idea" }), pageChange(notes, customers, { title: "New notes" }))).toBe(2);
    expect(stored(row)).toMatchObject({ parentId: mine, title: "A better idea" });
    expect(stored(notes)).toMatchObject({ parentId: null, title: "New notes" });
    expect(await rowsOf(admin, customers)).toEqual([]);
    expect((await robin.get(`/api/databases/${customers}/rows/${row}`)).statusCode).toBe(404);
  });

  it("isn't put there with a token either, also when the person may edit that space", async () => {
    await join("editor");
    const send = await byToken();
    expect(await push(send, pageChange("in-database", customers, { kind: "row" }))).toBe(0);
    expect(await rowsOf(admin, customers)).toEqual([]);
    expect((await send("GET", `/api/databases/${customers}/rows/in-database`)).statusCode).toBe(404);
  });

  it("moves inside its space: under another page, and a row into another database", async () => {
    const [ideas, plans] = [await makeDatabase(robin, own, "Ideas"), await makeDatabase(robin, own, "Plans")];
    const row = await makeRow(robin, ideas, "An idea");
    const page = await robin.createPage(own, "Loose");
    expect(await push(bySession(robin), pageChange(row, plans), pageChange(page, notes))).toBe(2);
    expect([await rowsOf(robin, ideas), await rowsOf(robin, plans)]).toEqual([[], [row]]);
    expect(stored(page)!.parentId).toBe(notes);
  });

  it("that comes before its new parent, in an earlier push, waits at the top of the space with all that belongs to it", async () => {
    const send = bySession(robin);
    const title = columnChange("title-1", "database-1", "title", {}, "Name");
    const database = pageChange("database-1", "parent-1", { kind: "database" });
    const moved = pageChange(notes, "parent-1");
    // The computer sends 100 changes at a time: what moved under a page made later goes with the first ones, as it is now.
    expect(await push(send, database, title, pageChange("row-1", "database-1", { kind: "row" }), moved)).toBe(4);
    expect(stored("database-1")!.parentId).toBeNull();
    expect(stored(notes)!.parentId).toBeNull();
    // The move itself comes again, unchanged, with the page it leads to or after it.
    expect(await push(send, database, moved, pageChange("parent-1", null))).toBe(3);
    expect([stored("database-1")!.parentId, stored(notes)!.parentId]).toEqual(["parent-1", "parent-1"]);
    expect((await robin.get("/api/databases/database-1")).json().database).toMatchObject({ properties: [{ id: "title-1" }], rows: [{ id: "row-1" }] });
    // A row whose database is nowhere would show nowhere.
    expect(await push(send, pageChange("row-2", "nowhere", { kind: "row" }))).toBe(0);
    expect(stored("row-2")).toBeUndefined();
  });

  it("is credited to the person who pushes, whoever the computer names", async () => {
    const [me, other] = [await robin.id(), await admin.id()];
    const old = await robin.createPage(own, "Old");
    const deletedAt = Date.now();
    const send = bySession(robin);
    await push(
      send,
      pageChange("made", null, { createdBy: other }),
      pageChange("made-and-deleted", null, { createdBy: other, deletedAt, deletedBy: other }),
      pageChange("never-deleted", null, { deletedBy: other }),
      pageChange(old, null, { deletedAt, deletedBy: other }),
      pageChange(notes, null, { deletedAt, deletedBy: null }),
    );
    expect(stored("made")).toMatchObject({ createdBy: me, deletedBy: null });
    expect(stored("made-and-deleted")).toMatchObject({ createdBy: me, deletedBy: me });
    expect(stored("never-deleted")).toMatchObject({ deletedAt: null, deletedBy: null });
    expect(stored(old)).toMatchObject({ deletedAt: new Date(deletedAt), deletedBy: me });
    expect(stored(notes)).toMatchObject({ deletedAt: new Date(deletedAt), deletedBy: me });
    // Said to be deleted by somebody else, without being deleted again; then restored.
    await push(send, pageChange(old, null, { deletedAt, deletedBy: other }));
    expect(stored(old)!.deletedBy).toBe(me);
    await push(send, pageChange(old, null, { deletedAt: null, deletedBy: null }));
    expect(stored(old)).toMatchObject({ deletedAt: null, deletedBy: null });
  });
});

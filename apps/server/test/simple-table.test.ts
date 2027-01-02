import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseData, DatabaseProperty } from "@whispmind/shared";
import type { ProseMirrorNode } from "../src/collab.js";
import { noteOutside } from "../src/ai-outside.js";
import { carriedWords, outsidePages, pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A database block that becomes a simple table: the text of its rows, who may ask for it, and whose words the page then holds.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let space: string;
let host: string;
let db: DatabaseData;
let title: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const block = (attrs: object): ProseMirrorNode => ({ type: "databaseBlock", attrs: { pageId: db.id, ...attrs } });
const write = async (page: string, ...content: ProseMirrorNode[]) => ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: content.length ? content : [{ type: "paragraph" }] } }));
const addProp = async (name: string, type: string, config: object = {}): Promise<DatabaseProperty> => ok(await boris.post(`/api/databases/${db.id}/properties`, { name, type, config })).json().property;
const addRow = async (name: string, values: object = {}): Promise<string> => ok(await boris.post(`/api/databases/${db.id}/rows`, { title: name, values })).json().row.id;
const table = (query: object = {}, c: Client = boris) => c.get(`/api/databases/${db.id}/simple-table?${new URLSearchParams({ page: host, tz: "Europe/Berlin", ...query })}`);
const take = (body: object = {}, c: Client = boris) => c.post(`/api/databases/${db.id}/simple-table`, { page: host, tz: "Europe/Berlin", ...body });
const share = async (page: string, role: string) => ok(await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role }));

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ok(await boris.patch("/api/auth/me", { locale: "en" }));
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  space = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  host = ok(await boris.post("/api/pages", { workspaceId: space, title: "Rooms this week" })).json().page.id;
  db = ok(await boris.post("/api/databases", { workspaceId: space, parentId: host, title: "Rooms" })).json().database;
  title = db.properties.find((p) => p.type === "title")!.name;
  for (const p of db.properties) if (p.type !== "title") ok(await boris.delete(`/api/databases/${db.id}/properties/${p.id}`));
  await write(host, block({}));
});
afterEach(async () => {
  await app.close();
});

describe("the rows of a database as a simple table", () => {
  it("are written as the app shows them, every one, in the order and with the columns of the view", async () => {
    const kind = await addProp("Kind", "select", { options: [{ id: "a", name: "Suite", color: "red" }] });
    const price = await addProp("Price", "currency", { currency: "EUR", decimals: 2 });
    const from = await addProp("From", "date", { includeTime: true });
    const free = await addProp("Free", "checkbox");
    const note = await addProp("Note", "text");
    const secret = await addProp("Secret", "text");
    await addProp("Go", "button", { button: { label: "Go", steps: [] } });
    await addProp("Twice", "formula", { expression: 'prop("Price") * 2' });
    await addRow("Attic", { [kind.id]: "a", [price.id]: 80, [from.id]: { start: "2027-02-01T14:00", end: null }, [free.id]: true, [note.id]: "Quiet\nUnder the roof", [secret.id]: "hidden" });
    await addRow("Hall", { [price.id]: 20 });
    const view = db.views[0]!.id;
    const columns = [{ propertyId: note.id }, { propertyId: kind.id }, { propertyId: secret.id, hidden: true }, { propertyId: price.id }];
    ok(await boris.patch(`/api/databases/${db.id}/views/${view}`, { configPatch: { columns, sorts: [{ propertyId: price.id, direction: "asc" }], simpleFilters: [{ propertyId: kind.id, operator: "is", value: "a" }] } }));

    expect(ok(await table()).json()).toEqual({
      title: "Rooms",
      own: true,
      others: false,
      cells: [
        [title, "Note", "Kind", "Price", "From", "Free", "Twice"],
        ["Hall", "", "", "€20.00", "", "", "40"],
        ["Attic", "Quiet\nUnder the roof", "Suite", "€80.00", "Feb 1, 2027, 2:00 PM", "✓", "160"],
      ],
    });
    // Nothing was made or changed by asking.
    expect(app.db.select().from(outsidePages).all()).toEqual([]);
  });

  it("name linked rows, people and what a rollup reads", async () => {
    const other = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Guests" })).json().database as DatabaseData;
    const guest = ok(await boris.post(`/api/databases/${other.id}/rows`, { title: "A guest" })).json().row.id;
    const link = await addProp("Guest", "relation", { databaseId: other.id });
    await addProp("Name", "rollup", { relationPropertyId: link.id, targetPropertyId: other.properties.find((p) => p.type === "title")!.id, rollupFunction: "show_original" });
    const who = await addProp("Who", "person");
    await addRow("Attic", { [link.id]: [guest], [who.id]: [await boris.id()] });
    const shown = ok(await table()).json();
    expect(shown.cells[1]).toEqual(["Attic", "A guest", "A guest", "Boris"]);
    // Not everybody who reads the page may read that database: the question says so. Nor is anything shown of it to who can't.
    expect(shown.others).toBe(true);
    await share(host, "editor");
    const hers = ok(await table({}, alice)).json();
    expect([hers.cells[1], hers.others]).toEqual([["Attic", "", "", "Boris"], false]);
  });

  it("go by the view of a linked block, whose database stays", async () => {
    await addRow("Attic");
    const other = ok(await boris.post("/api/pages", { workspaceId: space, title: "Elsewhere" })).json().page.id as string;
    await write(other, block({ linked: true, linkId: "lv1" }));
    const note = await addProp("Note", "text");
    const view = ok(await boris.post(`/api/databases/${db.id}/views`, { name: "Names", type: "table", owner: { pageId: other, blockId: "lv1" } })).json().view.id;
    ok(await boris.patch(`/api/databases/${db.id}/views/${view}`, { configPatch: { columns: [{ propertyId: note.id, hidden: true }] } }));
    expect(ok(await table({ page: other, block: "lv1", view })).json()).toEqual({ title: "Rooms", own: false, others: false, cells: [[title], ["Attic"]] });
    // That page has no block of the database itself, nor another linked one.
    for (const query of [{ page: other }, { page: other, block: "lv2" }, { block: "lv1" }]) expect((await table(query)).statusCode).toBe(404);
  });

  it("are read again once the answer is yes, as somebody may have changed them meanwhile", async () => {
    const row = await addRow("Attic");
    const asked = ok(await table()).json();
    expect(asked.cells).toEqual([[title], ["Attic"]]);
    ok(await boris.patch(`/api/databases/${db.id}/rows/${row}`, { title: "Loft" }));
    await addRow("Hall");
    expect(ok(await take()).json()).toEqual({ ...asked, cells: [[title], ["Loft"], ["Hall"]] });
  });

  it("are refused when they are too many, or hold too much text to be sent in one piece", async () => {
    const refused = async () => [await table(), await take()].map((res) => `${res.statusCode} ${res.json().error}`);
    const note = await addProp("C0", "text");
    for (let i = 0; i < 60; i++) await addRow(`R${i}`, { [note.id]: "x".repeat(18_000) });
    expect(await refused()).toEqual(Array(2).fill("400 table_too_large"));
    ok(await boris.patch(`/api/databases/${db.id}/views/${db.views[0]!.id}`, { configPatch: { columns: [{ propertyId: note.id, hidden: true }] } }));
    expect(ok(await table()).json().cells).toHaveLength(61);
    for (const name of ["C1", "C2", "C3", "C4"]) await addProp(name, "text");
    ok(await boris.post(`/api/databases/${db.id}/import`, { csv: [title, ...Array.from({ length: 1000 }, (_, i) => `S${i}`)].join("\n"), own: true }));
    expect(await refused()).toEqual(Array(2).fill("400 table_too_large"));
  });
});

describe("who may turn a database into a simple table", () => {
  it("is whoever may read it and write in the page, which has that block", async () => {
    await addRow("Attic");
    const both = async (c: Client) => [(await table({}, c)).statusCode, (await take({}, c)).statusCode];
    expect(await both(alice)).toEqual([404, 404]);
    await share(host, "viewer");
    expect(await both(alice)).toEqual([404, 404]);
    await share(host, "editor");
    expect(await both(alice)).toEqual([200, 200]);
    // Only who may delete the database takes it away with the block.
    expect(ok(await table({}, alice)).json().own).toBe(false);
    ok(await boris.patch(`/api/pages/${host}`, { locked: true }));
    expect(await both(boris)).toEqual([423, 423]);
    ok(await boris.patch(`/api/pages/${host}`, { locked: false }));
    await write(host);
    expect(await both(boris)).toEqual([404, 404]);
  });

  it("isn't an app or agent with a token", async () => {
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json();
    const headers = { authorization: `Bearer ${token}` };
    for (const [method, payload] of [["GET"], ["POST", { page: host }]] as const) expect((await app.inject({ method, url: `/api/databases/${db.id}/simple-table?page=${host}`, headers, ...(payload ? { payload } : {}) })).statusCode).toBe(403);
  });
});

describe("the words that come into the page", () => {
  const way = () => app.db.select({ way: outsidePages.way }).from(outsidePages).where(eq(outsidePages.pageId, host)).get()?.way ?? null;
  const elsewhere = async () => {
    // Moved out of the page: what is above a database counts for it too.
    app.db.update(pages).set({ parentId: null }).where(eq(pages.id, db.id)).run();
    await write(host, block({ linked: true, linkId: "lv1" }));
  };

  it("are the person's own where nobody else wrote the rows", async () => {
    await addRow("Attic");
    ok(await take());
    expect([way(), app.db.select().from(carriedWords).all()]).toEqual([null, []]);
  });

  it("go on counting as a stranger's where a form fills the database", async () => {
    ok(await boris.put(`/api/databases/${db.id}/form`, { config: { questions: [{ propertyId: db.properties[0]!.id }] } }));
    await elsewhere();
    ok(await take({ block: "lv1" }));
    expect(way()).toBe("form");
  });

  it("and so do those of others who may write in one of its rows alone", async () => {
    await elsewhere();
    const row = await addRow("Attic");
    const carried = () => app.db.select({ page: carriedWords.pageId, space: carriedWords.workspaceId }).from(carriedWords).all();
    ok(await take({ block: "lv1" }));
    expect(carried()).toEqual([]);
    await share(row, "editor");
    ok(await take({ block: "lv1" }));
    expect([way(), carried()]).toEqual([null, [{ page: host, space }]]);
  });

  it("and those of the databases its columns lead to, whose titles it shows", async () => {
    const guests = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Guests" })).json().database as DatabaseData;
    ok(await boris.put(`/api/databases/${guests.id}/form`, { config: { questions: [{ propertyId: guests.properties[0]!.id }] } }));
    const guest = ok(await boris.post(`/api/databases/${guests.id}/rows`, { title: "A guest" })).json().row.id;
    const link = await addProp("Guest", "relation", { databaseId: guests.id });
    await addRow("Attic", { [link.id]: [guest] });
    const columns = (hidden: boolean) => boris.patch(`/api/databases/${db.id}/views/${db.views[0]!.id}`, { configPatch: { columns: [{ propertyId: link.id, hidden }] } });
    ok(await columns(true));
    ok(await take());
    expect(way()).toBeNull();
    ok(await columns(false));
    ok(await take());
    expect(way()).toBe("copy");
  });

  it("and as from outside where the database, or one of its rows, is", async () => {
    await elsewhere();
    const row = await addRow("From a file");
    ok(await take({ block: "lv1" }));
    expect(way()).toBeNull();
    noteOutside(app.db, [row], "import");
    ok(await take({ block: "lv1" }));
    expect(way()).toBe("copy");
  });
});

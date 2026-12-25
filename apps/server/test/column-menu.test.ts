import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { PROPERTY_DESCRIPTION_MAX, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";
import { databaseProperties, pages } from "../src/db/schema.js";
import { changeTargets, describeColumns } from "../src/ai-changes.js";
import { readDatabaseRows } from "../src/ai-databases.js";
import { fillColumns } from "../src/ai-step.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// What a column's menu offers beside its type and options: a description, wrapped text, and a copy of the column.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let space: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
});
afterEach(async () => {
  await app.close();
});

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const createDb = async (title = "Ideas"): Promise<DatabaseData> => ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title })).json().database;
const addProp = async (db: string, name: string, type: string, config: object = {}, more: object = {}): Promise<DatabaseProperty> =>
  ok(await boris.post(`/api/databases/${db}/properties`, { name, type, config, ...more })).json().property;
const read = async (db: string, c: Client = boris): Promise<DatabaseData> => ok(await c.get(`/api/databases/${db}`)).json().database;
const column = async (db: string, id: string) => (await read(db)).properties.find((p) => p.id === id);
const addRow = async (db: string, title: string, values: object = {}): Promise<string> => ok(await boris.post(`/api/databases/${db}/rows`, { title, values })).json().row.id;
const duplicate = (db: string, prop: string, body: object = { name: "Copy" }, c: Client = boris) => c.post(`/api/databases/${db}/properties/${prop}/duplicate`, body);

describe("the description of a column", () => {
  it("changes on its own, and an empty text removes it", async () => {
    const { id: db } = await createDb();
    const stage = await addProp(db, "Stage", "select", { options: [{ id: "a", name: "Open", color: "red" }] });
    const url = `/api/databases/${db}/properties/${stage.id}`;
    expect(ok(await boris.patch(url, { description: "  Where the work stands  " })).json().property.config).toEqual({ ...stage.config, description: "Where the work stands" });
    // Together with another setting that goes on its own.
    ok(await boris.patch(url, { pageVisibility: "hideEmpty", description: "Two\nlines" }));
    expect((await column(db, stage.id))!.config).toEqual({ ...stage.config, pageVisibility: "hideEmpty", description: "Two\nlines" });
    ok(await boris.patch(url, { description: "" }));
    expect((await column(db, stage.id))!.config).toEqual({ ...stage.config, pageVisibility: "hideEmpty" });
    expect((await boris.patch(url, { description: "x".repeat(PROPERTY_DESCRIPTION_MAX + 1) })).statusCode).toBe(400);
  });

  it("stays when the settings are sent without it, by a tab that doesn't know of it", async () => {
    const { id: db } = await createDb();
    const price = await addProp(db, "Price", "number", { decimals: 2, description: "Without tax" });
    const url = `/api/databases/${db}/properties/${price.id}`;
    ok(await boris.patch(url, { config: { decimals: 0 } }));
    expect((await column(db, price.id))!.config).toEqual({ decimals: 0, description: "Without tax" });
    ok(await boris.patch(url, { config: { decimals: 1, description: "" } }));
    expect((await column(db, price.id))!.config).toEqual({ decimals: 1 });
  });

  it("stays when the column takes another type, by either way, and when that is taken back", async () => {
    const { id: db } = await createDb();
    const note = await addProp(db, "Note", "text", { description: "First idea" });
    await addRow(db, "One", { [note.id]: "12" });
    const url = `/api/databases/${db}/properties/${note.id}`;
    ok(await boris.patch(url, { type: "number" }));
    expect((await column(db, note.id))!).toMatchObject({ type: "number", config: { description: "First idea" } });
    ok(await boris.patch(url, { type: "text" }));
    ok(await boris.post(`${url}/convert`, { type: "select" }));
    expect((await column(db, note.id))!).toMatchObject({ type: "select", config: { description: "First idea" } });
    ok(await boris.patch(url, { description: "Second idea" }));
    ok(await boris.post(`${url}/restore`));
    expect((await column(db, note.id))!).toMatchObject({ type: "text", config: { description: "Second idea" } });
  });

  it("isn't on public pages, neither the column's own nor that of a column a rollup computes", async () => {
    const other = await createDb("Suppliers");
    const phone = await addProp(other.id, "Phone", "text", { description: "INTERNAL-PHONE" });
    const { id: db } = await createDb();
    const note = await addProp(db, "Note", "text", { description: "INTERNAL-NOTE" });
    const link = await addProp(db, "From", "relation", { databaseId: other.id });
    await addProp(db, "Call", "rollup", { relationPropertyId: link.id, targetPropertyId: phone.id, rollupFunction: "show_original" });
    const row = await addRow(db, "One", { [note.id]: "Published" });
    const token = ok(await boris.put(`/api/pages/${db}/public-link`, {})).json().link.token;
    const visitor = new Client(app);
    for (const path of [`databases/${db}`, `pages/${row}`]) {
      const answer = ok(await visitor.get(`/api/public/${token}/${path}`));
      expect(answer.body).toContain("Note");
      expect(answer.body).not.toContain("INTERNAL");
    }
    expect((await column(db, note.id))!.config.description).toBe("INTERNAL-NOTE");
  });

  it("is told to the assistant with the column's name, cut short where there is little room", async () => {
    const { id: db } = await createDb("Orders");
    const due = await addProp(db, "Due", "date", { description: `Day the goods\nmust be there. ${"x".repeat(400)}` });
    await addProp(db, "Note", "text");
    const me = await boris.id();
    const about = /"Due": Day the goods must be there\. x+…/;
    expect(readDatabaseRows(app.db, me, db)!.text).toMatch(about);
    await addRow(db, "One", { [due.id]: { start: "2027-02-01" } });
    const { text } = readDatabaseRows(app.db, me, db)!;
    expect(text).toMatch(about);
    expect(text).not.toContain('- "Note":');
    // Where it may change rows, too, also in the AI step of a routine.
    const [target] = changeTargets(app.db, { userId: me, guest: false, locale: "en", request: "orders", current: null, pageIds: [db], tools: ["add_database_row"], templates: false });
    expect(target).toMatchObject({ kind: "database", id: db });
    const columns = target!.kind === "database" ? target!.columns : [];
    expect(describeColumns(columns).split("\n")).toEqual(expect.arrayContaining([expect.stringMatching(/^- Due \(date\): Day the goods must be there\. x+$/), "- Note (text)"]));
    expect(describeColumns(columns, { options: 4, columns: 0 })).toContain("- Due (date)\n");
    expect(fillColumns((await read(db)).properties, {}).find((c) => c.id === due.id)!.about).toContain("must be there");
  });
});

describe("the columns of a view", () => {
  it("can be as narrow as a checkbox, and wrap their text", async () => {
    const { id: db, views } = await createDb();
    const done = await addProp(db, "Done", "checkbox");
    const note = await addProp(db, "Note", "text");
    const url = `/api/databases/${db}/views/${views[0]!.id}`;
    const columns = [{ propertyId: done.id, width: 44 }, { propertyId: note.id, wrap: true, width: 200 }];
    ok(await boris.patch(url, { config: { columns } }));
    expect((await read(db)).views[0]!.config.columns).toEqual(columns);
    ok(await boris.patch(url, { configPatch: { columns: [...columns].reverse() } }));
    expect((await read(db)).views[0]!.config.columns).toEqual([...columns].reverse());
    for (const wrong of [{ width: 43 }, { wrap: "yes" }]) expect((await boris.patch(url, { config: { columns: [{ propertyId: done.id, ...wrong }] } })).statusCode).toBe(400);
  });

  it("keeps the settings of the original project that aren't offered here", async () => {
    const { id: db, properties, views } = await createDb();
    const url = `/api/databases/${db}/views/${views[0]!.id}`;
    const theirs = { frozenUntil: properties[0]!.id, showHiddenCount: false, toolLabels: false };
    ok(await boris.patch(url, { config: { ...theirs, columns: [{ propertyId: properties[0]!.id }] } }));
    ok(await boris.patch(url, { configPatch: { columns: [{ propertyId: properties[0]!.id, wrap: true }] } }));
    expect((await read(db)).views[0]!.config).toMatchObject({ ...theirs, columns: [{ propertyId: properties[0]!.id, wrap: true }] });
  });
});

describe("a copy of a column", () => {
  it("has its settings and its values, also those of rows in the trash and of row templates", async () => {
    const { id: db } = await createDb();
    const stage = await addProp(db, "Stage", "select", { options: [{ id: "a", name: "Open", color: "red" }], description: "Where it stands", pageVisibility: "hideEmpty" });
    const last = await addProp(db, "Note", "text");
    const row = await addRow(db, "One", { [stage.id]: "a" });
    const empty = await addRow(db, "Two");
    const trashed = await addRow(db, "Three", { [stage.id]: "a" });
    ok(await boris.post(`/api/databases/${db}/rows/delete`, { ids: [trashed] }));
    const template = ok(await boris.post(`/api/databases/${db}/templates`, { title: "Template" })).json();
    const templateId: string = template.template?.id ?? template.id;
    ok(await boris.patch(`/api/databases/${db}/rows/${templateId}`, { values: { [stage.id]: "a" } }));

    const before = (await read(db)).properties;
    const copy: DatabaseProperty = ok(await duplicate(db, stage.id, { name: "Stage (copy)" })).json().property;
    expect(copy).toMatchObject({ name: "Stage (copy)", type: "select", config: stage.config, position: last.position + 1 });
    const cell = (id: string) => app.db.select({ props: pages.props }).from(pages).where(eq(pages.id, id)).get()!.props?.[copy.id];
    expect([cell(row), cell(empty), cell(trashed), cell(templateId)]).toEqual(["a", undefined, "a", "a"]);
    // The other columns are as they were, their order too: nothing of them is changed for a computer that is offline.
    expect((await read(db)).properties).toEqual([...before, copy]);
    // A column of its own: the original can change without it.
    ok(await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [stage.id]: null } }));
    expect(cell(row)).toBe("a");
  });

  it("can come without the values", async () => {
    const { id: db } = await createDb();
    const note = await addProp(db, "Note", "text", { default: "To do" });
    const row = await addRow(db, "One", { [note.id]: "Mine" });
    const copy: DatabaseProperty = ok(await duplicate(db, note.id, { name: "Empty", values: false })).json().property;
    expect(copy.config).toEqual(note.config);
    expect((await read(db)).rows.find((r) => r.id === row)!.values).toMatchObject({ [note.id]: "Mine", [copy.id]: null });
  });

  it("of a relation is one-way, also of the columns of sub-items, and asks for the other database", async () => {
    const other = await createDb("Suppliers");
    const { id: db } = await createDb();
    const supplier = await addRow(other.id, "Nail & Co");
    const both = await addProp(db, "From", "relation", { databaseId: other.id }, { twoWay: true });
    const row = await addRow(db, "One", { [both.id]: [supplier] });
    const before = (await read(other.id)).properties;
    const copy: DatabaseProperty = ok(await duplicate(db, both.id)).json().property;
    expect(copy.config).toEqual({ databaseId: other.id, twinPropertyId: null });
    expect((await read(db)).rows.find((r) => r.id === row)!.values[copy.id]).toEqual([supplier]);
    expect((await read(other.id)).properties).toEqual(before);
    expect((await column(db, both.id))!.config).toEqual(both.config);

    ok(await boris.request("PUT", `/api/databases/${db}/structure`, { subItems: true, dependencies: true }));
    for (const role of ["parent", "children", "blocks", "blockedBy"] as const) {
      const special = (await read(db)).properties.find((p) => p.config.role === role)!;
      expect(ok(await duplicate(db, special.id, { name: `Copy of ${role}` })).json().property.config).toEqual({ databaseId: db, twinPropertyId: null });
    }

    // Somebody who may change these columns, but can't read the other database.
    ok(await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "editor" }));
    expect((await duplicate(db, both.id, { name: "Hers" }, alice)).statusCode).toBe(404);
    ok(await boris.put(`/api/pages/${other.id}/shares`, { userId: await alice.id(), role: "viewer" }));
    ok(await duplicate(db, both.id, { name: "Hers" }, alice));
  });

  it("of unique ids numbers the rows anew, and one of a formula or a rollup works out the same", async () => {
    const { id: db } = await createDb();
    const number = await addProp(db, "No", "unique_id", { prefix: "TASK" });
    const price = await addProp(db, "Price", "number");
    const twice = await addProp(db, "Twice", "formula", { expression: 'prop("Price") * 2' });
    const gone = await addRow(db, "Gone");
    ok(await boris.post(`/api/databases/${db}/rows/delete`, { ids: [gone] }));
    const row = await addRow(db, "One", { [price.id]: 21 });
    const ids: DatabaseProperty = ok(await duplicate(db, number.id, { name: "No 2" })).json().property;
    const formula: DatabaseProperty = ok(await duplicate(db, twice.id, { name: "Twice 2" })).json().property;
    const { values } = (await read(db)).rows.find((r) => r.id === row)!;
    expect([ids.config, values[number.id], values[ids.id]]).toEqual([{ prefix: "TASK" }, 2, 1]);
    expect(values[formula.id]).toMatchObject({ kind: "number", value: 42 });
  });

  it("may repeat what must not repeat in the original", async () => {
    const { id: db } = await createDb();
    const code = await addProp(db, "Code", "text");
    ok(await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ propertyIds: [code.id] }] }));
    await addRow(db, "One", { [code.id]: "A1" });
    const copy: DatabaseProperty = ok(await duplicate(db, code.id)).json().property;
    await addRow(db, "Two", { [code.id]: "A2", [copy.id]: "A1" });
    expect((await read(db)).uniqueConstraints).toMatchObject([{ propertyIds: [code.id] }]);
  });

  it("isn't made of the title, nor of a column that isn't there", async () => {
    const { id: db, properties } = await createDb();
    const title = properties.find((p) => p.type === "title")!;
    const refused = await duplicate(db, title.id);
    expect([refused.statusCode, refused.json().error]).toEqual([400, "title_duplicate"]);
    const other = await createDb("Other");
    const note = await addProp(other.id, "Note", "text");
    expect((await duplicate(db, note.id)).statusCode).toBe(404);
    expect((await duplicate(other.id, note.id, { name: "" })).statusCode).toBe(400);
  });

  it("is made by those who may change the columns, and nobody else; a guest's comes without steps that notify people", async () => {
    const { id: db } = await createDb();
    const step = { type: "notify", to: [{ kind: "runner" }], title: "Hello", body: "" };
    const button = await addProp(db, "Tell", "button", { button: { label: "Tell", steps: [step, { type: "open", url: "https://example.com" }] } });
    const kinds = (p: DatabaseProperty) => p.config.button!.steps.map((s) => s.type);
    expect(kinds(ok(await duplicate(db, button.id)).json().property)).toEqual(["notify", "open"]);

    const count = () => app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, db)).all().length;
    const before = count();
    expect((await duplicate(db, button.id, { name: "No" }, new Client(app))).statusCode).toBe(401);
    expect((await duplicate(db, button.id, { name: "No" }, alice)).statusCode).toBe(404);
    ok(await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "commenter" }));
    expect((await duplicate(db, button.id, { name: "No" }, alice)).statusCode).toBeGreaterThanOrEqual(403);
    ok(await boris.patch(`/api/pages/${db}`, { locked: true }));
    expect((await duplicate(db, button.id, { name: "No" })).statusCode).toBe(423);
    ok(await boris.patch(`/api/pages/${db}`, { locked: false }));
    expect(count()).toBe(before);

    const invited = ok(await boris.post(`/api/pages/${db}/guests`, { email: "gina@example.com", role: "editor" })).json();
    const guest = new Client(app);
    ok(await guest.post(`/api/invitations/${invited.url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "en" }));
    expect(kinds(ok(await duplicate(db, button.id, { name: "Guest" }, guest)).json().property)).toEqual(["open"]);
    // The original keeps them.
    expect(kinds((await column(db, button.id))!)).toEqual(["notify", "open"]);

    const token = async (readOnly: boolean, workspaceIds: string[]) => ok(await boris.post("/api/tokens", { name: "Script", workspaceIds, readOnly, expiresInDays: null })).json().token as string;
    const withToken = async (readOnly: boolean, workspaceIds: string[]) =>
      new Client(app).post(`/api/databases/${db}/properties/${button.id}/duplicate`, { name: "Token" }, { authorization: `Bearer ${await token(readOnly, workspaceIds)}` });
    expect((await withToken(true, [space])).statusCode).toBe(403);
    expect((await withToken(false, [await boris.personalWorkspace()])).statusCode).toBe(404);
    expect(kinds(ok(await withToken(false, [space])).json().property)).toEqual(["open"]);
    expect(app.db.select().from(databaseProperties).where(and(eq(databaseProperties.databaseId, db), eq(databaseProperties.name, "Token"))).all()).toHaveLength(1);
  });
});

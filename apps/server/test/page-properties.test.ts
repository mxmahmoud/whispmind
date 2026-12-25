import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { isEmptyCell, propertiesDisplayOf, splitRowProperties, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";
import { workspaceMembers, workspaces } from "../src/db/schema.js";
import { applyChanges, changesSince, type SyncChange } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

afterEach(async () => {
  await app.close();
});

async function createDb(c: Client, workspaceId?: string): Promise<DatabaseData> {
  const res = await c.post("/api/databases", { workspaceId: workspaceId ?? (await c.personalWorkspace()), parentId: null, title: "Abonnements" });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database;
}
async function addProp(c: Client, dbId: string, name: string, type: string, config = {}): Promise<DatabaseProperty> {
  const res = await c.post(`/api/databases/${dbId}/properties`, { name, type, config });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().property;
}
async function addRow(c: Client, dbId: string, values: Record<string, unknown> = {}): Promise<string> {
  const res = await c.post(`/api/databases/${dbId}/rows`, { values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id;
}

describe("visibility of a property on the pages of rows", () => {
  it("is kept in the property's settings, for every row of the database", async () => {
    const d = await createDb(boris);
    const notes = await addProp(boris, d.id, "Notes", "text");
    const res = await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { config: { pageVisibility: "hideEmpty" } });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().property.config.pageVisibility).toBe("hideEmpty");
    const row = await addRow(boris, d.id);
    const data = (await boris.get(`/api/databases/${d.id}/rows/${row}`)).json();
    expect(data.properties.find((p: DatabaseProperty) => p.id === notes.id).config.pageVisibility).toBe("hideEmpty");
  });

  it("refuses an unknown visibility", async () => {
    const d = await createDb(boris);
    const notes = await addProp(boris, d.id, "Notes", "text");
    expect((await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { config: { pageVisibility: "sometimes" } })).statusCode).toBe(400);
    expect((await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { pageVisibility: "sometimes" })).statusCode).toBe(400);
  });

  it("changes on its own, keeping the column's other settings as the server has them", async () => {
    const d = await createDb(boris);
    const priority = await addProp(boris, d.id, "Priorité", "select", { options: [{ id: "low", name: "Basse", color: "gray" }] });
    // An option added and used after a row's page loaded the column.
    const added = await boris.patch(`/api/databases/${d.id}/properties/${priority.id}`, {
      config: { ...priority.config, options: [...priority.config.options!, { id: "urgent", name: "Urgente", color: "red" }] },
    });
    expect(added.statusCode, added.body).toBe(200);
    const row = await addRow(boris, d.id, { [priority.id]: "urgent" });

    const res = await boris.patch(`/api/databases/${d.id}/properties/${priority.id}`, { pageVisibility: "hideEmpty" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().property.config.pageVisibility).toBe("hideEmpty");
    expect(res.json().property.config.options.map((o: { id: string }) => o.id)).toEqual(["low", "urgent"]);
    expect((await boris.get(`/api/databases/${d.id}/rows/${row}`)).json().row.values[priority.id]).toBe("urgent");

    // Back to "Always show": the setting goes, the others stay.
    const back = await boris.patch(`/api/databases/${d.id}/properties/${priority.id}`, { pageVisibility: "always" });
    expect(back.statusCode, back.body).toBe(200);
    expect(back.json().property.config).not.toHaveProperty("pageVisibility");
    expect(back.json().property.config.options).toHaveLength(2);
  });

  it("stays when the column becomes another type, by any way, and when that is taken back", async () => {
    const d = await createDb(boris);
    const note = await addProp(boris, d.id, "Note interne", "text");
    const row = await addRow(boris, d.id, { [note.id]: "SECRET" });
    const { token } = (await boris.put(`/api/pages/${row}/public-link`, {})).json().link;
    const published = async () => (await new Client(app).get(`/api/public/${token}/pages/${row}`)).body.includes("SECRET");
    const url = `/api/databases/${d.id}/properties/${note.id}`;
    const settings = async (): Promise<Record<string, unknown>> => (await boris.get(`/api/databases/${d.id}/rows/${row}`)).json().properties.find((p: DatabaseProperty) => p.id === note.id).config;
    expect(await published()).toBe(true);
    await boris.patch(url, { pageVisibility: "hide" });
    expect(await published()).toBe(false);

    expect((await boris.patch(url, { type: "select" })).statusCode).toBe(200);
    expect(await settings()).toMatchObject({ pageVisibility: "hide", options: [{ name: "SECRET" }] });
    expect((await boris.post(`${url}/convert`, { type: "text" })).statusCode).toBe(200);
    expect(await settings()).toMatchObject({ pageVisibility: "hide" });
    expect((await boris.post(`${url}/restore`, {})).statusCode).toBe(200);
    expect(await settings()).toMatchObject({ pageVisibility: "hide" });
    expect(await published()).toBe(false);

    // Hidden after a conversion, it stays so when the conversion is taken back.
    await boris.patch(url, { pageVisibility: "always" });
    expect((await boris.post(`${url}/convert`, { type: "text" })).statusCode).toBe(200);
    expect(await published()).toBe(true);
    await boris.patch(url, { pageVisibility: "hide" });
    expect((await boris.post(`${url}/restore`, {})).statusCode).toBe(200);
    expect(await published()).toBe(false);
    // Said with the new type, it is what is said.
    expect((await boris.patch(url, { type: "text", config: { pageVisibility: "hideEmpty" } })).statusCode).toBe(200);
    expect(await settings()).toMatchObject({ pageVisibility: "hideEmpty" });
  });

  it("can be changed from a row's page only by those who can change the columns", async () => {
    const d = await createDb(boris);
    const notes = await addProp(boris, d.id, "Notes", "text");
    const row = await addRow(boris, d.id);
    const read = async (c: Client) => (await c.get(`/api/databases/${d.id}/rows/${row}`)).json();
    expect(await read(boris)).toMatchObject({ propertiesEditable: true });

    // A row shared on its own: its cells can be filled in, the database's columns can't be changed.
    await boris.put(`/api/pages/${row}/shares`, { userId: await alice.id(), role: "editor" });
    expect(await read(alice)).toMatchObject({ role: "editor", propertiesEditable: false });
    expect((await alice.patch(`/api/databases/${d.id}/properties/${notes.id}`, { pageVisibility: "hide" })).statusCode).toBe(404);

    await boris.put(`/api/pages/${d.id}/shares`, { userId: await alice.id(), role: "editor" });
    expect(await read(alice)).toMatchObject({ propertiesEditable: true });

    // A locked database keeps its columns, whoever reads its rows.
    expect((await boris.patch(`/api/pages/${d.id}`, { locked: true })).statusCode).toBe(200);
    expect(await read(boris)).toMatchObject({ propertiesEditable: false });
    expect(await read(alice)).toMatchObject({ propertiesEditable: false });
    expect((await boris.patch(`/api/databases/${d.id}/properties/${notes.id}`, { pageVisibility: "hide" })).statusCode).toBe(423);
  });

  it("splits the properties between those listed and those under “N more properties”", () => {
    const prop = (id: string, type: string, pageVisibility?: "always" | "hideEmpty" | "hide") => ({ id, type, config: pageVisibility ? { pageVisibility } : {} });
    const props = [prop("a", "text"), prop("b", "text", "hideEmpty"), prop("c", "text", "hideEmpty"), prop("d", "number", "hide"), prop("e", "button", "hideEmpty")];
    const { shown, more } = splitRowProperties(props, { a: "", b: "rempli", c: "  ", d: 4 });
    expect(shown.map((p) => p.id)).toEqual(["a", "b", "e"]);
    expect(more.map((p) => p.id)).toEqual(["c", "d"]);
  });

  it("counts as empty what shows nothing", () => {
    for (const v of [null, undefined, "", "  ", [], false, {}]) expect(isEmptyCell(v)).toBe(true);
    for (const v of [0, "x", ["o"], true, { start: "2026-12-15" }]) expect(isEmptyCell(v)).toBe(false);
  });
});

describe("how the properties of a page show", () => {
  it("follows the page's choice, else the reader's, else lists them", () => {
    expect(propertiesDisplayOf("hidden", "collapsed")).toBe("hidden");
    expect(propertiesDisplayOf(null, "collapsed")).toBe("collapsed");
    expect(propertiesDisplayOf(null, undefined)).toBe("shown");
  });

  it("is a personal setting, listed by default", async () => {
    expect((await alice.get("/api/auth/me")).json().user.pageProperties).toBe("shown");
    const res = await alice.patch("/api/auth/me", { pageProperties: "collapsed" });
    expect(res.statusCode, res.body).toBe(200);
    expect((await alice.get("/api/auth/me")).json().user.pageProperties).toBe("collapsed");
    expect((await boris.get("/api/auth/me")).json().user.pageProperties).toBe("shown");
    expect((await alice.patch("/api/auth/me", { pageProperties: "sometimes" })).statusCode).toBe(400);
  });

  it("can be chosen by a row's page for everyone, and back to each reader's choice", async () => {
    const d = await createDb(boris);
    const row = await addRow(boris, d.id);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBeNull();
    expect((await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "hidden" })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBe("hidden");
    expect((await boris.patch(`/api/pages/${row}`, { propertiesDisplay: null })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBeNull();
  });

  it("is only for the pages of rows", async () => {
    const page = await boris.createPage(await boris.personalWorkspace(), "Notes");
    const res = await boris.patch(`/api/pages/${page}`, { propertiesDisplay: "hidden" });
    expect(res.statusCode).toBe(400);
    expect(res.json().code ?? res.json().error).toBeDefined();
  });

  it("is shown on public pages", async () => {
    const d = await createDb(boris);
    const row = await addRow(boris, d.id);
    await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "collapsed" });
    const link = await boris.put(`/api/pages/${d.id}/public-link`, {});
    expect(link.statusCode, link.body).toBe(200);
    const token = link.json().link.token;
    const res = await new Client(app).get(`/api/public/${token}/pages/${row}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().page.propertiesDisplay).toBe("collapsed");
  });

  it("publishes no property a page hides, nor its value", async () => {
    const d = await createDb(boris);
    const notes = await addProp(boris, d.id, "Notes internes", "text", { pageVisibility: "hide" });
    const budget = await addProp(boris, d.id, "Budget", "number", { pageVisibility: "hide" });
    const twice = await addProp(boris, d.id, "Double", "formula", { expression: 'prop("Budget") * 2' });
    const place = await addProp(boris, d.id, "Lieu", "text", { pageVisibility: "hideEmpty" });
    const linked = await addProp(boris, d.id, "Liée", "relation", { databaseId: d.id, pageVisibility: "hide" });
    const secret = (await boris.post(`/api/databases/${d.id}/rows`, { title: "Projet confidentiel" })).json().row.id;
    const row = await addRow(boris, d.id, { [notes.id]: "Ne pas publier", [budget.id]: 42, [place.id]: "Lyon", [linked.id]: [secret] });
    const token = (await boris.put(`/api/pages/${d.id}/public-link`, {})).json().link.token;
    const visitor = new Client(app);

    const published = (await visitor.get(`/api/public/${token}/pages/${row}`)).json().page.row;
    const ids = published.properties.map((p: DatabaseProperty) => p.id);
    expect(ids).toEqual(expect.arrayContaining([twice.id, place.id]));
    for (const hidden of [notes.id, budget.id, linked.id]) {
      expect(ids).not.toContain(hidden);
      expect(published.values).not.toHaveProperty(hidden);
    }
    expect(published.related).toEqual({});
    expect(JSON.stringify(published)).not.toContain("Ne pas publier");
    expect(JSON.stringify(published)).not.toContain("Projet confidentiel");
    // A formula shown is computed with the properties that are not.
    expect(published.values[twice.id]).toMatchObject({ kind: "number", value: 84 });
    expect(published.values[place.id]).toBe("Lyon");

    // A page that hides its properties publishes none.
    await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "hidden" });
    expect((await visitor.get(`/api/public/${token}/pages/${row}`)).json().page.row).toBeNull();
  });

  it("travels with the desktop sync like the other fields of a page", async () => {
    const local = await makeApp();
    const onLocal = await setupAdmin(local);
    const shared = (await boris.post("/api/workspaces", { name: "Famille" })).json().workspace.id;
    const me = await onLocal.id();
    local.db.insert(workspaces).values({ id: shared, name: "Famille", kind: "shared", createdBy: me }).run();
    local.db.insert(workspaceMembers).values({ workspaceId: shared, userId: me, role: "owner" }).run();
    const d = await createDb(boris, shared);
    const row = await addRow(boris, d.id);
    await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "collapsed" });

    const res = await boris.get(`/api/sync/${shared}/changes?since=0&peer=local-peer-0001`);
    await applyChanges(local.db, local.collab, shared, "server", (res.json() as { changes: SyncChange[] }).changes);
    expect((await onLocal.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBe("collapsed");

    await onLocal.patch(`/api/pages/${row}`, { propertiesDisplay: "hidden" });
    const mine = changesSince(local.db, shared, 0, "server", 10_000);
    expect((await boris.post(`/api/sync/${shared}/push`, { peer: "local-peer-0001", changes: mine.changes })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${row}`)).json().page.propertiesDisplay).toBe("hidden");
    await local.close();
  });
});

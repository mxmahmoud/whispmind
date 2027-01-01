import type { FastifyInstance } from "fastify";
import { beforeEach, describe, expect, it } from "vitest";
import { propertySnapshots } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// `?guard=removal`: what can't be undone, or shows a page to others, is refused until it is confirmed, with what it is about. The app
// calls the same routes without it.

let app: FastifyInstance;
let boris: Client;
let mia: Client;
let personal: string;
let hotel: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  hotel = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id;
  mia = await inviteUser(app, boris, { name: "Mia", email: "mia@example.com", password: "ein-langes-passwort" });
});

type Answer = { statusCode: number; body: string; json(): any };
const ok = (res: Answer) => {
  expect(res.statusCode, res.body).toBe(200);
  return res.json();
};
const refusal = (res: Answer) => [res.statusCode, res.json().error, res.json().details];
const GUARD = "?guard=removal";
const SURE = "?guard=removal&confirm=true";

/** Guests with a state, a phone number each but the last. */
async function guests() {
  const database = ok(await boris.post("/api/databases", { workspaceId: hotel, parentId: null, title: "Guests" })).database as { id: string; properties: { id: string; type: string }[]; views: { id: string; name: string }[] };
  const path = `/api/databases/${database.id}`;
  const column = async (name: string, type: string, config: object = {}) => ok(await boris.post(`${path}/properties`, { name, type, config })).property as { id: string; config: { options?: { id: string; name: string }[] } };
  const state = await column("State", "select", { options: [{ id: "open", name: "Open", color: "gray" }, { id: "done", name: "Done", color: "gray" }, { id: "late", name: "Late", color: "gray" }] });
  const phone = await column("Phone", "phone");
  const add = async (values: object) => ok(await boris.post(`${path}/rows`, { values })).row.id as string;
  const rows = [await add({ [state.id]: "open", [phone.id]: "1" }), await add({ [state.id]: "done", [phone.id]: "2" }), await add({ [state.id]: "open" })];
  const properties = async () => ok(await boris.get(path)).database.properties as { id: string; name: string; config: { role?: string; options?: { id: string }[] } }[];
  return { database, path, state, phone, add, rows, column, properties };
}

describe("a guarded request names what it would take", () => {
  it("a file, once nothing uses it", async () => {
    const page = await boris.createPage(hotel, "Rooms");
    const boundary = "----whispmind";
    const body = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="offer.txt"\r\nContent-Type: text/plain\r\n\r\nA double room\r\n--${boundary}--\r\n`;
    const { attachment } = ok(await boris.request("POST", `/api/pages/${page}/attachments`, Buffer.from(body), { "content-type": `multipart/form-data; boundary=${boundary}` }));
    const path = `/api/pages/${page}/attachments/${attachment.id}`;
    ok(await boris.put(`/api/pages/${page}/content`, { markdown: `[offer](${attachment.url})` }));
    // In use, it can't be deleted at all: that is said, and nothing is asked.
    expect(refusal(await boris.delete(path + GUARD)).slice(0, 2)).toEqual([409, "attachment_in_use"]);
    ok(await boris.put(`/api/pages/${page}/content`, { markdown: "None." }));
    expect(refusal(await boris.delete(path + GUARD))).toEqual([409, "not_confirmed", { name: "offer.txt", page: "Rooms" }]);
    expect((await mia.delete(path + GUARD)).statusCode).toBe(404);
    expect((await boris.get(attachment.url)).statusCode).toBe(200);
    ok(await boris.delete(path + SURE));
    expect((await boris.get(attachment.url)).statusCode).toBe(404);
  });

  it("a view and a routine", async () => {
    const { path, database } = await guests();
    const only = `${path}/views/${database.views[0]!.id}`;
    expect(refusal(await boris.delete(only + GUARD)).slice(0, 2)).toEqual([400, "last_view"]);
    const { view } = ok(await boris.post(`${path}/views`, { name: "Board", type: "board" }));
    expect(refusal(await boris.delete(`${path}/views/${view.id}${GUARD}`))).toEqual([409, "not_confirmed", { name: "Board" }]);
    ok(await boris.delete(`${path}/views/${view.id}`));
    expect((await boris.delete(only)).json().error).toBe("last_view");

    const made = async () => ok(await boris.post(`${path}/automations`, { name: "Welcome", trigger: { type: "row_added" }, steps: [{ type: "create_page", title: "Key", parentId: null }] })).automation.id as string;
    const routine = `/api/automations/${await made()}`;
    expect(refusal(await boris.delete(routine + GUARD))).toEqual([409, "not_confirmed", { name: "Welcome" }]);
    expect((await mia.delete(routine + GUARD)).statusCode).toBe(404);
    expect(ok(await boris.get(`${path}/automations`)).automations).toHaveLength(1);
    ok(await boris.delete(routine + SURE));
    ok(await boris.delete(`/api/automations/${await made()}`));
    expect(ok(await boris.get(`${path}/automations`)).automations).toEqual([]);
  });

  it("the entries of choices that are merged, if any has one", async () => {
    const { path, state, column, rows } = await guests();
    const merge = `${path}/properties/${state.id}/merge-options`;
    expect(ok(await boris.post(merge + GUARD, { from: ["late"], into: "open" }))).toMatchObject({ rows: 0 });
    expect(refusal(await boris.post(merge + GUARD, { from: ["Done"], into: "open" }))).toEqual([409, "not_confirmed", { rows: 1, from: ["Done"], into: "Open" }]);
    expect(ok(await boris.get(`${path}/rows/${rows[1]}`)).row.values[state.id]).toBe("done");
    const formula = await column("Short", "formula", { expression: 'prop("State")' });
    expect(refusal(await boris.post(merge + GUARD, { from: ["done"], into: "open" })).slice(0, 2)).toEqual([409, "property_in_use"]);
    ok(await boris.delete(`${path}/properties/${formula.id}`));
    expect(ok(await boris.post(merge + SURE, { from: ["done"], into: "open" }))).toMatchObject({ rows: 1 });
  });

  it("the entries of a column, of choices and of a conversion that is taken back", async () => {
    const { path, state, phone, add, column, rows, properties } = await guests();
    expect(refusal(await boris.delete(`${path}/properties/${phone.id}${GUARD}`))).toEqual([409, "values_present", { rows: 2 }]);
    const left = (await properties()).find((p) => p.id === state.id)!.config.options!.filter((o) => o.id !== "open");
    expect(refusal(await boris.patch(`${path}/properties/${state.id}${GUARD}`, { config: { options: left } }))).toEqual([409, "values_present", { rows: 2 }]);
    const floor = await column("Floor", "text");
    ok(await boris.patch(`${path}/rows/${rows[0]}`, { values: { [floor.id]: "First" } }));
    ok(await boris.post(`${path}/properties/${floor.id}/convert`, { type: "select", unmatched: "keep_as_option", confirm: true }));
    await add({ [floor.id]: ((await properties()).find((p) => p.id === floor.id)!.config.options ?? [])[0]!.id });
    expect(refusal(await boris.post(`${path}/properties/${floor.id}/restore`, {}))).toEqual([409, "rows_added", { rows: 1 }]);
  });

  it("the entries that got another value since a conversion, and no others", async () => {
    const { path, state, column, rows, properties } = await guests();
    const floor = await column("Floor", "text");
    const write = async (row: string, values: object) => ok(await boris.patch(`${path}/rows/${row}`, { values }));
    const cells = async () => Promise.all(rows.map(async (row) => ok(await boris.get(`${path}/rows/${row}`)).row.values[floor.id] ?? null));
    for (const [at, value] of ["First", "Second", "Third"].entries()) await write(rows[at]!, { [floor.id]: value });
    const convert = async (type: string, unmatched: string) => ok(await boris.post(`${path}/properties/${floor.id}/convert`, { type, unmatched, confirm: true }));
    const back = (body: object = {}) => boris.post(`${path}/properties/${floor.id}/restore`, body);
    const choice = async (name: string) => (await properties()).find((p) => p.id === floor.id)!.config.options!.find((o) => (o as { name?: string }).name === name)!.id;

    // One has another floor now, one has none any more, and of one something else was changed.
    await convert("select", "keep_as_option");
    await write(rows[0]!, { [floor.id]: await choice("Third") });
    await write(rows[1]!, { [floor.id]: null });
    await write(rows[2]!, { [state.id]: "done" });
    const converted = await cells();
    expect(refusal(await back())).toEqual([409, "rows_added", { rows: 1 }]);
    expect(await cells()).toEqual(converted);
    ok(await back({ confirm: true }));
    expect(await cells()).toEqual(["First", "Second", "Third"]);

    // Where the conversion cleared what somebody then filled in. With nothing changed, it goes back at once.
    await convert("number", "clear");
    await write(rows[1]!, { [floor.id]: 2 });
    expect(refusal(await back())).toEqual([409, "rows_added", { rows: 1 }]);
    await write(rows[1]!, { [floor.id]: null });
    ok(await back());
    expect(await cells()).toEqual(["First", "Second", "Third"]);

    // A snapshot from before this was kept: whatever row was changed since counts.
    await convert("select", "keep_as_option");
    app.db.update(propertySnapshots).set({ views: {} }).run();
    await write(rows[2]!, { [state.id]: "late" });
    expect(refusal(await back())).toEqual([409, "rows_added", { rows: 1 }]);
    ok(await back({ confirm: true }));
  });

  it("the entries of a column that a conversion emptied, which only go for good with it", async () => {
    const { path, column, rows } = await guests();
    const floor = await column("Floor", "text");
    for (const row of rows.slice(0, 2)) ok(await boris.patch(`${path}/rows/${row}`, { values: { [floor.id]: "First" } }));
    ok(await boris.post(`${path}/properties/${floor.id}/convert`, { type: "number", unmatched: "clear", confirm: true }));
    expect(ok(await boris.get(`${path}/rows/${rows[0]}`)).row.values[floor.id] ?? null).toBeNull();
    const refused = await boris.delete(`${path}/properties/${floor.id}${GUARD}`);
    expect([refusal(refused), refused.json().message]).toEqual([[409, "values_present", { rows: 2 }], expect.stringContaining("can still be put back")]);
    // A row in the trash may come back. Once they are gone for good, nothing is left to put back.
    for (const row of rows) ok(await boris.delete(`/api/pages/${row}`));
    expect(refusal(await boris.delete(`${path}/properties/${floor.id}${GUARD}`))).toEqual([409, "values_present", { rows: 2 }]);
    for (const row of rows) ok(await boris.delete(`/api/pages/${row}/permanent`));
    ok(await boris.delete(`${path}/properties/${floor.id}${GUARD}`));
  });

  it("the entries of rows in the trash, which would come back without them", async () => {
    const { path, state, phone, rows, properties } = await guests();
    ok(await boris.put(`${path}/structure`, { subItems: true }));
    const parent = (await properties()).find((p) => p.config.role === "parent")!;
    ok(await boris.patch(`${path}/rows/${rows[1]}`, { values: { [parent.id]: [rows[0]] } }));
    const trash = async (how: "delete" | "restore") => {
      for (const row of rows) ok(how === "delete" ? await boris.delete(`/api/pages/${row}`) : await boris.post(`/api/pages/${row}/restore`));
    };
    const choice = async () => ok(await boris.get(`${path}/rows/${rows[1]}`)).row.values[state.id];
    await trash("delete");
    const column = await boris.delete(`${path}/properties/${phone.id}${GUARD}`);
    expect([refusal(column), column.json().message]).toEqual([[409, "values_present", { rows: 2 }], expect.stringContaining("in the trash")]);
    const left = (await properties()).find((p) => p.id === state.id)!.config.options!.filter((o) => o.id !== "done");
    expect(refusal(await boris.patch(`${path}/properties/${state.id}${GUARD}`, { config: { options: left } }))).toEqual([409, "values_present", { rows: 1 }]);
    expect(refusal(await boris.put(`${path}/structure${GUARD}`, { subItems: false }))).toEqual([409, "values_present", expect.objectContaining({ rows: 2 })]);
    const merge = `${path}/properties/${state.id}/merge-options`;
    expect(refusal(await boris.post(merge + GUARD, { from: ["done"], into: "open" }))).toEqual([409, "not_confirmed", { rows: 1, from: ["Done"], into: "Open" }]);
    // Merged, they have the other choice when they come back, and no empty cell; so also in the app.
    expect(ok(await boris.post(merge, { from: ["done"], into: "open" }))).toMatchObject({ rows: 1 });
    await trash("restore");
    expect(await choice()).toBe("open");
  });

  it("all columns of sub-items and dependencies that go, at once", async () => {
    const { path, rows, properties } = await guests();
    ok(await boris.put(`${path}/structure`, { subItems: true, dependencies: true }));
    const byRole = async () => new Map((await properties()).filter((p) => p.config.role).map((p) => [p.config.role!, p]));
    const columns = await byRole();
    expect(columns.size).toBe(4);
    ok(await boris.patch(`${path}/rows/${rows[1]}`, { values: { [columns.get("parent")!.id]: [rows[0]] } }));
    const names = [...columns.values()].map((p) => p.name);
    const both = { subItems: false, dependencies: false };
    const refused = await boris.put(`${path}/structure${GUARD}`, both);
    expect(refusal(refused)).toEqual([409, "values_present", { rows: 2, names: expect.arrayContaining(names) }]);
    expect(refused.json().details.names).toHaveLength(4);
    // One of them without links goes without a word, the other names its own two.
    ok(await boris.put(`${path}/structure${GUARD}`, { dependencies: false }));
    const pair = [...(await byRole()).values()].map((p) => p.name);
    expect(refusal(await boris.put(`${path}/structure${GUARD}`, both))).toEqual([409, "values_present", { rows: 2, names: pair }]);
    ok(await boris.put(`${path}/structure${SURE}`, both));
    expect((await byRole()).size).toBe(0);
  });

  it("a page that goes to another space, with what is under it", async () => {
    const plan = await boris.createPage(personal, "Plan");
    const inner = await boris.createPage(personal, "Inner", plan);
    await boris.createPage(personal, "Innermost", inner);
    await boris.delete(`/api/pages/${await boris.createPage(personal, "Gone", plan)}`);
    ok(await boris.post(`/api/pages/${plan}/synced-blocks`, { content: [{ type: "paragraph" }] }));
    const move = (query: string, body: object, page = plan) => boris.post(`/api/pages/${page}/move${query}`, { parentId: null, ...body });
    // Neither the one in the trash nor the page that only holds a synced block.
    expect(refusal(await move(GUARD, { workspaceId: hotel }))).toEqual([409, "not_confirmed", { name: "Plan", pages: 3, from: personal, to: hotel }]);
    expect(ok(await boris.get(`/api/pages/${plan}`)).page.workspaceId).toBe(personal);
    // Within its space it can be moved back.
    ok(await move(GUARD, { workspaceId: personal }, inner));
    ok(await move(GUARD, {}, inner));
    // What can't be done is refused as such.
    const theirs = await mia.personalWorkspace();
    const away = await move(GUARD, { workspaceId: theirs });
    expect([away.statusCode === 409, JSON.stringify(away.json())]).toEqual([false, expect.not.stringContaining("Plan")]);
    expect((await move(GUARD, { workspaceId: hotel, parentId: inner })).statusCode).toBe(404);
    expect(ok(await move(SURE, { workspaceId: hotel })).page.workspaceId).toBe(hotel);
    ok(await move("", { workspaceId: personal }));
  });

  it("how many parts of a page a rewrite would spoil, also when it lists only some", async () => {
    const page = await boris.createPage(hotel, "Rooms");
    const columns = { type: "columns", content: [1, 2].map(() => ({ type: "column", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }] })) };
    ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: Array.from({ length: 30 }, () => columns) } }));
    const res = await boris.put(`/api/pages/${page}/content`, { markdown: "New.", keep: true });
    expect([res.statusCode, res.json().error, res.json().details.total]).toEqual([409, "content_loss", 30]);
    expect(res.json().details.blocks.length).toBeLessThan(30);
  });
});

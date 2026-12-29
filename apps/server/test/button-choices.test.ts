import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { buttonConfigSchema, storedChoices, type ButtonChoices, type DatabaseProperty } from "@whispmind/shared";
import { databaseProperties, pages } from "../src/db/schema.js";
import { templateToFile, useTemplateFile } from "../src/gallery.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * Questions of a button's form whose choices come from a column, several choices in one answer, and what a question starts with. Alex
 * has a list of errands, with their shops and kinds; Kim edits the page with the button, and can open what is shared with her.
 */

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let kim: Client;
let kimId: string;
let space: string;
let page: string;
let shops: Made;
let errands: Made;

interface Made {
  id: string;
  col: Record<string, string>;
}

const NOW = "2026-11-02T08:30";
const BLOCK = "btn-1";
/** A name with a comma, which would be two choices in a text. */
const COLOURS = ["Red", "Blue, dark", "Green"];
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const optionsOf = (names: string[]) => names.map((name) => ({ id: randomUUID().slice(0, 8), name, color: "gray" }));
async function newDatabase(title: string, columns: [name: string, type: string, config?: object][] = [], workspaceId = space): Promise<Made> {
  const { id, properties } = ok(await alex.post("/api/databases", { workspaceId, parentId: null, title })).json().database;
  const made: Made = { id, col: { title: properties.find((p: DatabaseProperty) => p.type === "title").id } };
  for (const [name, type, config = {}] of columns) made.col[name] = ok(await alex.post(`/api/databases/${id}/properties`, { name, type, config })).json().property.id;
  return made;
}
const newRow = async (db: Made, title: string) => ok(await alex.post(`/api/databases/${db.id}/rows`, { title, values: {} })).json().row.id as string;
const column = (db: Made, name: string) => app.db.select().from(databaseProperties).where(eq(databaseProperties.id, db.col[name]!)).get()!.config as { options: { id: string; name: string; color: string }[] };
const setOptions = async (db: Made, name: string, change: (options: { id: string; name: string; color: string }[]) => unknown[]) =>
  ok(await alex.patch(`/api/databases/${db.id}/properties/${db.col[name]}`, { config: { options: change(column(db, name).options) } }));

const from = (db: Made, name: string) => ({ databaseId: db.id, propertyId: db.col[name]! });
const question = (label: string, more: object = {}) => ({ id: label.toLowerCase(), label, type: "select", required: false, ...more });
const button = (fields: object[], values: Record<string, string>, more: object = {}) => ({ label: "Add", color: "default", form: { title: "New errand", fields }, steps: [{ type: "add_row", databaseId: errands.id, values }], ...more });
const doc = (config: object) => ({ type: "doc", content: [{ type: "buttonBlock", attrs: { id: BLOCK, config } }] });
const place = async (config: object, id = page) => ok(await alex.put(`/api/pages/${id}/content`, { content: doc(config) }));

const source = () => ({ kind: "block", pageId: page, blockId: BLOCK });
const press = (form: object, client = alex) => client.post("/api/buttons/run", { source: source(), form, now: NOW });
const choices = (fieldId: string, part: object = {}, client = alex) => client.post("/api/buttons/choices", { source: source(), fieldId, ...part });
const offered = async (fieldId: string, part: object = {}, client = alex) => ok(await choices(fieldId, part, client)).json() as ButtonChoices;
const rows = async () => ok(await alex.post(`/api/databases/${errands.id}/query`, {})).json().rows as { title: string; values: Record<string, unknown> }[];
/** What the last errand holds in a column, options by name. */
async function cell(name: string) {
  const value = (await rows()).at(-1)!.values[errands.col[name]!];
  const names = new Map((column(errands, name).options ?? []).map((o) => [o.id, o.name]));
  return Array.isArray(value) ? value.map((one) => names.get(one as string) ?? one) : (names.get(value as string) ?? value ?? null);
}
const refusal = async (res: Promise<{ statusCode: number; json: () => { error: string; message: string } }>) => {
  const answer = await res;
  return [answer.statusCode, answer.json().error, answer.json().message];
};

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  const member = (name: string) => inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
  [alex, kim] = [await member("Alex"), await member("Kim")];
  kimId = await kim.id();
  space = await alex.personalWorkspace();
  shops = await newDatabase("Shops", [["Kind", "status", { options: optionsOf(["Open", "Closed"]) }]]);
  errands = await newDatabase("Errands", [
    ["Note", "text"],
    ["Colours", "multi_select", { options: optionsOf(COLOURS) }],
    ["Colour", "select", { options: optionsOf(COLOURS) }],
    ["Shop", "relation", { databaseId: shops.id }],
    ["Day", "date"],
  ]);
  page = await alex.createPage(space, "Home");
});
afterEach(() => app.close());

const GONE = "The column these choices come from isn't there any more, or you can't open it.";

describe("the choices of a question that come from a column", () => {
  it("are its options, by their ids, as they are when the form opens and when the answer comes", async () => {
    await place(button([question("Colour", { source: from(errands, "Colour") })], { [errands.col.title!]: "{{form.Colour}}", [errands.col.Colour!]: "{{form.Colour}}", [errands.col.Note!]: "In {{form.Colour}}" }));
    const { kind, choices: list, more } = await offered("colour");
    expect([kind, list.map((c) => c.name), more]).toEqual(["options", COLOURS, false]);
    ok(await press({ colour: list[1]!.id }));
    expect([(await rows()).at(-1)!.title, await cell("Colour"), await cell("Note")]).toEqual(["Blue, dark", "Blue, dark", "In Blue, dark"]);

    // Renamed while the form was open, it is the same one. Taken away, nothing is written.
    await setOptions(errands, "Colour", (all) => all.map((o) => (o.name === "Red" ? { ...o, name: "Scarlet" } : o)));
    ok(await alex.patch(`/api/databases/${errands.id}/properties/${errands.col.Colour}`, { deleteOption: list[2]!.id }));
    ok(await press({ colour: list[0]!.id }));
    expect(await cell("Colour")).toBe("Scarlet");
    expect(await refusal(press({ colour: list[2]!.id }))).toEqual([400, "form_invalid", "“Colour” is not valid."]);
    // As an app from before sends it, which only knows the names stored with the button.
    ok(await press({ colour: "Blue, dark" }));
    expect((await rows()).map((r) => r.title)).toEqual(["Blue, dark", "Scarlet", "Blue, dark"]);
  });

  it("are the rows that a relation leads to, a part at a time, found by what is typed", async () => {
    await place(button([question("Shop", { source: from(errands, "Shop"), multiple: true, required: true })], { [errands.col.title!]: "To {{form.Shop}}", [errands.col.Shop!]: "{{form.Shop}}" }));
    const made = app.db.transaction((tx) =>
      Array.from({ length: 600 }, (_, i) => {
        const id = randomUUID();
        tx.insert(pages).values({ id, workspaceId: space, parentId: shops.id, kind: "row", title: i === 599 ? "Café, corner" : `Shop ${i + 1}`, position: i }).run();
        return id;
      }),
    );
    const first = await offered("shop");
    expect([first.kind, first.choices.length, first.choices[0]!.name, first.more]).toEqual(["rows", 50, "Shop 1", true]);
    expect((await offered("shop", { offset: 550 })).choices.map((c) => c.id)).toEqual(made.slice(550));
    expect((await offered("shop", { offset: 550 })).more).toBe(false);
    // Beyond the first hundreds, without the accent.
    expect((await offered("shop", { q: "cafe" })).choices).toEqual([{ id: made[599], name: "Café, corner", icon: null }]);
    ok(await press({ shop: [made[599], made[3], made[599]] }));
    expect([(await rows())[0]!.title, await cell("Shop")]).toEqual(["To Café, corner, Shop 4", [made[599], made[3]]]);

    // Neither a row of elsewhere, nor one in the trash, nor a name; and nothing where an answer is asked for.
    const elsewhere = app.db.select({ id: pages.id }).from(pages).where(eq(pages.parentId, errands.id)).get()!.id;
    ok(await alex.delete(`/api/pages/${made[0]}`));
    for (const shop of [[elsewhere], [made[3], made[0]], ["Shop 4"], [randomUUID()], [{ id: made[3] }]]) expect(await refusal(press({ shop })), JSON.stringify(shop)).toEqual([400, "form_invalid", "“Shop” is not valid."]);
    expect(await refusal(press({ shop: made.slice(1, 102) }))).toEqual([400, "form_invalid", "“Shop”: at most 100 choices."]);
    for (const shop of [[], null, undefined]) expect(await refusal(press({ shop }))).toEqual([400, "form_required", "“Shop” is required."]);
    expect(await rows()).toHaveLength(1);
  });

  it("says which of the rows chosen are still there, under their names of now, and of no others", async () => {
    await place(button([question("Shop", { source: from(errands, "Shop"), multiple: true })], { [errands.col.Shop!]: "{{form.Shop}}" }));
    const [bakery, harbour, market] = [await newRow(shops, "Bakery"), await newRow(shops, "Harbour"), await newRow(shops, "Market")];
    const elsewhere = await newRow(errands, "Bread");
    ok(await alex.delete(`/api/pages/${bakery}`));
    ok(await alex.patch(`/api/pages/${market}`, { title: "Fair" }));
    const left = await offered("shop", { ids: [bakery, market, elsewhere, "nothing"] });
    expect(left).toEqual({ kind: "rows", choices: [{ id: market, name: "Fair", icon: null }], more: false });
    expect((await offered("shop", { ids: [] })).choices).toEqual([]);
    expect((await offered("shop")).choices.map((c) => c.id)).toEqual([harbour, market]);
    expect((await choices("shop", { ids: Array.from({ length: 101 }, String) })).statusCode).toBe(400);
  });

  it("are read with the rights of whoever fills the form in", async () => {
    await newRow(shops, "Bakery");
    const share = async (id: string) => ok(await alex.put(`/api/pages/${id}/shares`, { userId: kimId, role: "editor" }));
    await share(page);
    await place(button([question("Shop", { source: from(errands, "Shop") }), question("Colour", { source: from(errands, "Colour") })], { [errands.col.title!]: "x" }));
    for (const id of ["shop", "colour"]) expect(await refusal(choices(id, {}, kim))).toEqual([404, "choices_gone", GONE]);
    // The errands open the colours, but not the shops of another database.
    await share(errands.id);
    expect((await offered("colour", {}, kim)).choices).toHaveLength(3);
    expect(await refusal(choices("shop", {}, kim))).toEqual([404, "choices_gone", GONE]);
    const bakery = (await offered("shop")).choices[0]!.id;
    expect(await refusal(press({ shop: bakery }, kim))).toEqual([404, "choices_gone", GONE]);
    expect(await rows()).toHaveLength(0);
    // Left out, the question holds nothing up.
    ok(await press({}, kim));
    await share(shops.id);
    expect((await offered("shop", {}, kim)).choices.map((c) => c.name)).toEqual(["Bakery"]);
    // Nor may somebody who can't open the page ask by way of the button, or for a question that has no column.
    expect((await choices("shop", {}, admin)).statusCode).toBe(404);
    expect((await choices("other")).statusCode).toBe(404);
    const token = ok(await alex.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json().token;
    expect((await new Client(app).post("/api/buttons/choices", { source: source(), fieldId: "shop" }, { authorization: `Bearer ${token}` })).statusCode).toBe(403);
  });

  it("are told to be gone with their column, and nothing is written", async () => {
    await place(button([question("Colour", { source: from(errands, "Colour"), required: true, options: COLOURS })], { [errands.col.title!]: "{{form.Colour}}" }));
    const [red] = (await offered("colour")).choices;
    ok(await alex.patch(`/api/databases/${errands.id}/properties/${errands.col.Colour}`, { type: "text" }));
    expect(await refusal(choices("colour"))).toEqual([404, "choices_gone", GONE]);
    for (const colour of [red!.id, "Red", undefined]) expect(await refusal(press({ colour }))).toEqual([404, "choices_gone", GONE]);
    expect(await rows()).toHaveLength(0);
  });

  it("stand in the button of a column as well, and go along with a copy", async () => {
    const fields = [question("Colours", { source: from(errands, "Colours"), multiple: true })];
    const steps = [{ type: "update_row", values: { [errands.col.Colours!]: "{{form.Colours}}" } }];
    const { id } = ok(await alex.post(`/api/databases/${errands.id}/properties`, { name: "Paint", type: "button", config: { button: { label: "Paint", form: { fields }, steps } } })).json().property;
    const row = await newRow(errands, "Fence");
    const at = { kind: "column", databaseId: errands.id, propertyId: id, rowId: row };
    const list = (ok(await alex.post("/api/buttons/choices", { source: at, fieldId: "colours" })).json() as ButtonChoices).choices;
    ok(await alex.post("/api/buttons/run", { source: at, form: { colours: [list[1]!.id, list[2]!.id] }, now: NOW }));
    expect(await cell("Colours")).toEqual(["Blue, dark", "Green"]);

    // In a page with its own list, the copy asks for the choices of the copied one, and a file of the page of those in the file.
    const office = await alex.createPage(space, "Office");
    const inside = ok(await alex.post("/api/databases", { workspaceId: space, parentId: office, title: "Inks" })).json().database;
    const ink = ok(await alex.post(`/api/databases/${inside.id}/properties`, { name: "Ink", type: "select", config: { options: optionsOf(["Black"]) } })).json().property.id;
    await place(button([question("Ink", { source: { databaseId: inside.id, propertyId: ink }, options: ["Black"] }), question("Colour", { source: from(errands, "Colour"), options: ["Red"], required: true }), question("Shop", { source: from(errands, "Shop"), required: true })], {}), office);
    const fieldsOf = async (pageId: string) => {
      const { content } = ok(await alex.get(`/api/pages/${pageId}/content`)).json();
      return content.content.find((n: { type: string }) => n.type === "buttonBlock").attrs.config.form.fields as { source?: { databaseId: string }; options?: string[]; required: boolean }[];
    };
    const copy = ok(await alex.post(`/api/pages/${office}/duplicate`)).json().page.id;
    const databaseBelow = (parentId: string) => app.db.select().from(pages).where(eq(pages.parentId, parentId)).all().find((p) => p.kind === "database")!.id;
    expect((await fieldsOf(copy)).map((f) => f.source?.databaseId)).toEqual([databaseBelow(copy), errands.id, errands.id]);
    const { file } = await templateToFile(app.db, app.config.dataDir, await alex.id(), office, { name: "Office" });
    const used = await useTemplateFile(app.db, app.collab, app.config.dataDir, file, { workspaceId: space, parentId: null, position: 0, userId: await alex.id() });
    // What comes from elsewhere goes on as the names stored with the button; rows, of which none are, can be left out.
    expect(await fieldsOf(used.pageId)).toMatchObject([{ source: { databaseId: databaseBelow(used.pageId) } }, { options: ["Red"], required: true }, { required: false }]);
    expect((await fieldsOf(used.pageId)).slice(1).some((f) => f.source)).toBe(false);
  });
});

describe("several choices in one answer", () => {
  it("fill a column that takes several as they are, and a text by their names", async () => {
    const fields = [question("Colours", { options: COLOURS, multiple: true }), question("Marks", { source: from(errands, "Colours"), multiple: true })];
    await place(button(fields, { [errands.col.title!]: "{{form.Colours}}", [errands.col.Colours!]: " {{ form.colours }} ", [errands.col.Note!]: "{{form.Marks}}" }));
    const [, dark, green] = (await offered("marks")).choices;
    ok(await press({ colours: ["Blue, dark", "Red"], marks: [green!.id, dark!.id] }));
    expect([(await rows())[0]!.title, await cell("Colours"), await cell("Note")]).toEqual(["Blue, dark, Red", ["Blue, dark", "Red"], "Green, Blue, dark"]);
    // One alone, as an app sends it that doesn't know that there may be several; and none.
    ok(await press({ colours: "Red" }));
    expect(await cell("Colours")).toEqual(["Red"]);
    ok(await press({ colours: [] }));
    expect(await cell("Colours")).toBeNull();
    expect(await refusal(press({ colours: ["Red", "Pink"] }))).toEqual([400, "form_invalid", "“Colours” is not valid."]);
  });

  it("don't fit where one choice is asked for, or a column that holds one", async () => {
    await place(button([question("Colour", { options: COLOURS })], { [errands.col.Colour!]: "{{form.Colour}}" }));
    expect(await refusal(press({ colour: ["Red", "Green"] }))).toEqual([400, "form_invalid", "“Colour” is not valid."]);
    await place(button([question("Colour", { options: COLOURS, multiple: true })], { [errands.col.Colour!]: "{{form.Colour}}" }));
    expect((await refusal(press({ colour: ["Red", "Green"] })))[0]).toBe(400);
    expect(await rows()).toHaveLength(0);
    ok(await press({ colour: ["Blue, dark"] }));
    expect(await cell("Colour")).toBe("Blue, dark");
  });

  it("reach a webhook as a list", async () => {
    ok(await admin.put("/api/admin/settings", { webhookPrivateNetworks: true }));
    const sent: { form: unknown }[] = [];
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => (sent.push(JSON.parse(body)), res.end("ok")));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      await place(button([question("Colours", { options: COLOURS, multiple: true }), question("Colour", { options: COLOURS })], {}, { steps: [{ type: "webhook", url }] }));
      ok(await press({ colours: ["Red", "Blue, dark"], colour: "Green" }));
      expect(sent[0]!.form).toEqual({ Colours: ["Red", "Blue, dark"], Colour: "Green" });
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
});

describe("a public form", () => {
  const visitor = () => new Client(app);
  const publish = (config?: object) => alex.put("/api/buttons/public-link", { pageId: page, blockId: BLOCK, ...(config ? { config } : {}) });
  const seen = async () => ok(await alex.get(`/api/buttons/public-link?pageId=${page}&blockId=${BLOCK}`)).json();

  it("shows the names of a column's options and nothing else of it, those added later too, and closes once it can't", async () => {
    const fields = [question("Colours", { source: from(errands, "Colours"), multiple: true, default: "all", options: COLOURS }), { id: "day", label: "Day", type: "date", required: false, default: "today" }];
    await place(button(fields, { [errands.col.title!]: "{{form.Colours}}", [errands.col.Colours!]: "{{form.Colours}}" }));
    const { token } = ok(await publish()).json().link;
    const read = async () => ok(await visitor().get(`/api/forms/${token}`));
    expect((await read()).json().fields).toEqual([
      { id: "colours", label: "Colours", type: "select", required: false, options: COLOURS, multiple: true, default: "all" },
      { id: "day", label: "Day", type: "date", required: false, default: "today" },
    ]);
    expect((await read()).body).not.toMatch(new RegExp([errands.id, errands.col.Colours, ...column(errands, "Colours").options.map((o) => o.id)].join("|")));
    await setOptions(errands, "Colours", (all) => [...all, ...optionsOf(["White"])]);
    expect((await read()).json().fields[0].options).toEqual([...COLOURS, "White"]);
    const send = (colours: unknown) => visitor().post(`/api/forms/${token}`, { now: NOW, form: { colours } });
    ok(await send(["White", "Blue, dark"]));
    expect(await cell("Colours")).toEqual(["White", "Blue, dark"]);
    expect(await refusal(send(["Pink"]))).toEqual([400, "form_invalid", "“Colours” is not valid."]);
    expect(await seen()).toMatchObject({ closed: false, changed: false });

    // The column is a text by now: there is nothing to choose from, and no word about why.
    ok(await alex.patch(`/api/databases/${errands.id}/properties/${errands.col.Colours}`, { type: "text" }));
    expect((await visitor().get(`/api/forms/${token}`)).statusCode).toBe(404);
    expect((await send(["White"])).statusCode).toBe(404);
    expect(await seen()).toMatchObject({ closed: true });
    expect(await refusal(publish(button(fields, {})))).toEqual([404, "choices_gone", GONE]);
    expect(await rows()).toHaveLength(1);
  });

  it("never shows rows: it isn't published with them, and closes when a column leads to some", async () => {
    await newRow(shops, "Secret shop");
    const rowsOf = button([question("Shop", { source: from(errands, "Shop") })], { [errands.col.title!]: "x" });
    await place(rowsOf);
    const refused = [400, "public_rows", "A public link can't show the rows of a database."];
    expect(await refusal(publish())).toEqual(refused);
    const fine = button([question("Colour", { source: from(errands, "Colour") })], { [errands.col.title!]: "x" });
    await place(fine);
    const { token } = ok(await publish()).json().link;
    expect(await refusal(publish(rowsOf))).toEqual(refused);
    // Other columns, which the same id leads to by now.
    app.db.update(databaseProperties).set({ type: "relation", config: { databaseId: shops.id } }).where(eq(databaseProperties.id, errands.col.Colour!)).run();
    for (const res of [await visitor().get(`/api/forms/${token}`), await visitor().post(`/api/forms/${token}`, { now: NOW, form: {} })]) {
      expect(res.statusCode).toBe(404);
      expect(res.body).not.toContain("Secret shop");
    }
    expect(await seen()).toMatchObject({ closed: true });
  });

  it("goes by what the person who published it can open", async () => {
    for (const id of [page, errands.id]) ok(await alex.put(`/api/pages/${id}/shares`, { userId: kimId, role: "editor" }));
    await place(button([question("Colour", { source: from(errands, "Colour") })], { [errands.col.title!]: "{{form.Colour}}" }));
    const { token } = ok(await kim.put("/api/buttons/public-link", { pageId: page, blockId: BLOCK })).json().link;
    ok(await visitor().post(`/api/forms/${token}`, { now: NOW, form: { colour: "Red" } }));
    ok(await alex.delete(`/api/pages/${errands.id}/shares/${kimId}`));
    expect((await visitor().get(`/api/forms/${token}`)).statusCode).toBe(404);
  });
});

describe("with an API token", () => {
  it("a question takes choices from the token's spaces alone, but for those a person set up", async () => {
    const team = ok(await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id;
    const lists = await newDatabase("Lists", [["Kind", "select", { options: optionsOf(["One"]) }], ["Outside", "relation", { databaseId: shops.id }]], team);
    const board = await alex.createPage(team, "Board");
    const token = ok(await alex.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token;
    const script = (method: string, url: string, body: unknown) => new Client(app).request(method, url, body, { authorization: `Bearer ${token}` });
    const put = (fields: object[], values: Record<string, string> = {}) => script("PUT", `/api/pages/${board}/content`, { content: doc({ ...button(fields, {}), steps: [{ type: "add_row", databaseId: lists.id, values }] }) });
    const REFUSED = "button_out_of_scope";
    ok(await put([question("Kind", { source: from(lists, "Kind") })]));
    // Elsewhere, over a relation, nowhere, and one that can't be read; also in a button that does nothing yet.
    const outside = [from(errands, "Colour"), from(lists, "Outside"), { databaseId: lists.id, propertyId: "nothing" }, { databaseId: randomUUID(), propertyId: "x" }, "column"];
    for (const one of outside) expect((await put([question("Kind", { source: one })])).json().error, JSON.stringify(one)).toBe(REFUSED);
    const idle = { content: doc({ ...button([question("Kind", { source: from(errands, "Colour") })], {}), steps: [] }) };
    expect((await script("PUT", `/api/pages/${board}/content`, idle)).json().error).toBe(REFUSED);
    const inColumn = { button: { ...button([question("Shop", { source: from(errands, "Shop") })], {}), steps: [] } };
    expect((await script("POST", `/api/databases/${lists.id}/properties`, { name: "Go", type: "button", config: inColumn })).json().error).toBe(REFUSED);

    // Set up by Alex, it may be written back with the page, also with another title.
    const theirs = [question("Colour", { source: from(errands, "Colour"), options: COLOURS }), question("Kind", { source: from(lists, "Kind") })];
    const steps = [{ type: "add_row", databaseId: lists.id, values: { [lists.col.title!]: "{{form.Kind}}" } }];
    await place({ ...button(theirs, {}), steps }, board);
    ok(await put([{ ...theirs[0]!, required: true }, theirs[1]!], steps[0]!.values));
    // Not under the name that the steps write into the token's space, nor with other steps.
    expect((await put([{ ...theirs[0]!, label: "Kind" }], steps[0]!.values)).json().error).toBe(REFUSED);
    expect((await put(theirs, { [lists.col.title!]: "{{form.Colour}}" })).json().error).toBe(REFUSED);

    // A copy that the script makes keeps the choices of its spaces, and goes on with the names stored for the others.
    const copied = ok(await script("POST", `/api/pages/${board}/duplicate`, {})).json();
    expect(copied.leftOut).toEqual({ steps: 0, choices: 1, columns: [] });
    const fieldsOf = async (pageId: string) => ok(await alex.get(`/api/pages/${pageId}/content`)).json().content.content.find((n: { type: string }) => n.type === "buttonBlock").attrs.config.form.fields;
    const [colour, kind] = await fieldsOf(copied.page.id);
    expect(colour).toMatchObject({ label: "Colour", options: COLOURS });
    expect(colour).not.toHaveProperty("source");
    expect(kind.source).toEqual(from(lists, "Kind"));
    // The copy that Alex makes keeps both.
    const whole = ok(await alex.post(`/api/pages/${board}/duplicate`)).json();
    expect(whole).not.toHaveProperty("leftOut");
    expect((await fieldsOf(whole.page.id)).map((f: { source?: unknown }) => f.source)).toEqual([from(errands, "Colour"), from(lists, "Kind")]);
  });
});

describe("the settings of a question", () => {
  const read = (field: object) => buttonConfigSchema.safeParse({ form: { fields: [{ id: "a", label: "A", ...field }] } }).success;
  it("fit its type", () => {
    const source = { databaseId: "d", propertyId: "p" };
    for (const field of [{ type: "select", source }, { type: "select", multiple: true, default: "all" }, { type: "select", source, multiple: true }, { type: "date", default: "today" }]) expect(read(field), JSON.stringify(field)).toBe(true);
    for (const field of [{ type: "text", source }, { type: "person", multiple: true }, { type: "select", default: "all" }, { type: "date", default: "all" }, { type: "select", multiple: true, default: "today" }, { type: "text", default: "today" }, { type: "select", source: { databaseId: "d" } }])
      expect(read(field), JSON.stringify(field)).toBe(false);
  });

  it("leave a question that an app of before can ask with the names stored, and that it knows it can't save as it is", () => {
    // The question as Whispmind 6.3.4 to 6.3.6 read it. What they don't know has them ask before they save (buttonConfig.ts).
    const before = z.object({
      id: z.string().min(1).max(64),
      label: z.string().trim().min(1).max(100),
      type: z.enum(["text", "long_text", "number", "date", "select", "checkbox", "person"]),
      required: z.boolean().default(false),
      options: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
    });
    const names = [" Red ", "", "Red", "x".repeat(101), ...Array.from({ length: 150 }, (_, i) => `Choice ${i}`)];
    const field = { id: "a", label: "A", type: "select", required: true, options: storedChoices(names.map((name) => ({ name }))), source: { databaseId: "d", propertyId: "p" }, multiple: true, default: "all" };
    expect(read(field)).toBe(true);
    const old = before.parse(field);
    expect([old.options!.length, old.options!.slice(0, 2)]).toEqual([100, ["Red", "Choice 0"]]);
    expect(Object.keys(field).filter((key) => !(key in old))).toEqual(["source", "multiple", "default"]);
  });

  it("stay out of one that has none of them", () => {
    const stored = { id: "a", label: "A", type: "select", required: false, options: ["One"] };
    expect(JSON.stringify(buttonConfigSchema.parse({ form: { fields: [stored] } }).form!.fields)).toBe(JSON.stringify([stored]));
  });
});

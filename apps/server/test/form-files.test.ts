import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { buttonConfigSchema, FORM_FILES_MAX, type DatabaseProperty, type RunButtonResult } from "@whispmind/shared";
import { attachments, databaseProperties, pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * Photos and files as an answer in a button's form. The answer holds their names; what comes back says which cell of which new row they
 * belong in, and they are sent there like any other file of a row. Mia has a list of receipts, and Gina is her guest, who may press the
 * button and only read the list.
 */

let app: FastifyInstance;
let admin: Client;
let mia: Client;
let gina: Client;
let page: string;
let receipts: Made;
let copies: Made;

interface Made {
  id: string;
  col: Record<string, string>;
}

const NOW = "2026-11-02T08:30";
const BLOCK = "receipt";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};

const photo = (more: object = {}) => ({ id: "q1", label: "Photo", type: "file", required: false, ...more });
const adding = (to: Made, values: Record<string, string>, more: object = {}) => ({
  type: "add_row",
  databaseId: to.id,
  values: Object.fromEntries(Object.entries({ Title: "Lunch", ...values }).map(([name, text]) => [to.col[name], text])),
  ...more,
});
async function place(fields: object[], steps: object[]) {
  const config = { label: "Receipt", color: "default", form: { title: "", fields }, steps };
  ok(await mia.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: BLOCK, config } }] } }));
}
const source = () => ({ kind: "block", pageId: page, blockId: BLOCK });
const press = (form: object, client = mia) => client.post("/api/buttons/run", { source: source(), form, now: NOW });
const pressed = async (form: object) => ok(await press(form)).json() as RunButtonResult;
const refusal = async (form: object, client = mia) => {
  const res = await press(form, client);
  return [res.statusCode, res.json().error, res.json().message];
};
const rowsIn = (db: Made) => app.db.select({ id: pages.id, title: pages.title, props: pages.props }).from(pages).where(eq(pages.parentId, db.id)).all();

beforeAll(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  mia = await inviteUser(app, admin, { name: "Mia", email: "mia@example.com", password: "a-long-password", locale: "en" });
  const space = await mia.personalWorkspace();
  const list = async (title: string): Promise<Made> => {
    const { id, properties } = ok(await mia.post("/api/databases", { workspaceId: space, parentId: null, title })).json().database;
    const made: Made = { id, col: { Title: properties.find((p: DatabaseProperty) => p.type === "title").id } };
    for (const [name, type] of [["Files", "file"], ["Note", "text"]] as const) made.col[name] = ok(await mia.post(`/api/databases/${id}/properties`, { name, type })).json().property.id;
    return made;
  };
  receipts = await list("Receipts");
  copies = await list("Copies");
  page = await mia.createPage(space, "Home");
  const invited = ok(await mia.post(`/api/pages/${page}/guests`, { email: "gina@outside.example", role: "viewer" })).json().url as string;
  gina = new Client(app);
  ok(await gina.post(`/api/invitations/${invited.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@outside.example", password: "a-long-password", locale: "en" }));
  ok(await mia.put(`/api/pages/${receipts.id}/shares`, { userId: await gina.id(), role: "viewer" }));
});
beforeEach(() => {
  for (const db of [receipts, copies]) app.db.delete(pages).where(eq(pages.parentId, db.id)).run();
});
afterAll(() => app.close());

describe("an answer with files", () => {
  it("is told the cell of the new row that they belong in, and the row takes them like any other", async () => {
    await place([photo()], [adding(receipts, { Files: " {{ form.photo }} " }, { open: true })]);
    const res = await pressed({ q1: ["a.png", "b.png"] });
    const [row] = rowsIn(receipts);
    expect(res).toMatchObject({ open: `/page/${row!.id}`, created: [{ id: row!.id, title: "Lunch" }], files: [{ fieldId: "q1", rowId: row!.id, databaseId: receipts.id, propertyId: receipts.col.Files }] });
    expect(row!.props).not.toHaveProperty(receipts.col.Files!);
    // What the app does then.
    const mark = "----whispmind";
    const body = Buffer.from(`--${mark}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\nx\r\n--${mark}--\r\n`);
    const { id } = ok(await mia.request("POST", `/api/pages/${row!.id}/attachments`, body, { "content-type": `multipart/form-data; boundary=${mark}` })).json().attachment;
    ok(await mia.patch(`/api/databases/${receipts.id}/rows/${row!.id}`, { values: { [receipts.col.Files!]: [{ id, name: "a.png" }] } }));
    expect(rowsIn(receipts)[0]!.props).toMatchObject({ [receipts.col.Files!]: [{ id, name: "a.png" }] });
  });

  it("gives their names in a text, clean, and tells of no cell but one that is the answer alone", async () => {
    await place([photo(), { ...photo(), id: "q2", label: "Invoice" }], [adding(receipts, { Title: "{{form.Photo}}", Note: "With {{form.Photo}} and {{form.Invoice}}", Files: "{{form.Photo}}" }), adding(copies, { Note: "{{form.Invoice}}", Files: "{{form.Invoice}}" })]);
    const { files } = await pressed({ q1: ["a\u0000\u202egnp.exe", "b.png"], q2: ["../c.pdf"] });
    const [row, copy] = [rowsIn(receipts)[0]!, rowsIn(copies)[0]!];
    expect([row.title, row.props]).toEqual(["agnp.exe, b.png", { [receipts.col.Note!]: "With agnp.exe, b.png and ../c.pdf" }]);
    expect(copy.props).toEqual({ [copies.col.Note!]: "../c.pdf" });
    expect(files!.map(({ fieldId, propertyId }) => [fieldId, propertyId])).toEqual([["q1", receipts.col.Files], ["q2", copies.col.Files]]);
  });

  it("goes to each row that is added with it, and to no row that is changed", async () => {
    await place([photo()], [adding(receipts, { Files: "{{form.Photo}}" }), adding(copies, { Files: "{{form.Photo}}" }), adding(copies, {})]);
    const { files } = await pressed({ q1: ["a.png"] });
    expect(files!.map(({ databaseId, rowId }) => [databaseId, rowId])).toEqual([[receipts.id, rowsIn(receipts)[0]!.id], [copies.id, rowsIn(copies)[0]!.id]]);

    // A button of a column, whose steps may change its row.
    const change = { type: "update_row", values: { [receipts.col.Files!]: "{{form.Photo}}", [receipts.col.Note!]: "{{form.Photo}}" } };
    const button = (steps: object[]) => ({ label: "Go", steps, form: { title: "", fields: [photo()] } });
    const { id } = ok(await mia.post(`/api/databases/${receipts.id}/properties`, { name: "Go", type: "button", config: { button: button([change, adding(copies, { Files: "{{form.Photo}}" })]) } })).json().property;
    const place2 = { kind: "column", databaseId: receipts.id, propertyId: id, rowId: rowsIn(receipts)[0]!.id };
    const go = () => mia.post("/api/buttons/run", { source: place2, form: { q1: ["b.png"] }, now: NOW });
    expect((ok(await go()).json() as RunButtonResult).files!.map(({ databaseId }) => databaseId)).toEqual([copies.id]);
    expect(rowsIn(receipts)[0]!.props).toEqual({ [receipts.col.Note!]: "b.png" });
    ok(await mia.patch(`/api/databases/${receipts.id}/properties/${id}`, { config: { button: button([change]) } }));
    expect((await go()).json()).toMatchObject({ error: "form_file_nowhere" });
    ok(await mia.delete(`/api/databases/${receipts.id}/properties/${id}`));
  });

  it("may be left out where it isn't required: the row is added, and nothing is told", async () => {
    await place([photo()], [adding(receipts, { Files: "{{form.Photo}}", Note: "With {{form.Photo}}." })]);
    for (const q1 of [[], null, undefined, ""]) expect(await pressed({ q1 })).not.toHaveProperty("files");
    expect(rowsIn(receipts).map((row) => row.props)).toEqual(Array(4).fill({ [receipts.col.Note!]: "With ." }));
  });

  it("is refused before anything is done when it is none, too long, or missing where it is required", async () => {
    await place([photo({ required: true }), { ...photo(), id: "q2", label: "More" }], [adding(receipts, { Files: "{{form.Photo}}" }), adding(copies, { Files: "{{form.More}}" })]);
    for (const q1 of [[], null, undefined, ""]) expect(await refusal({ q1 })).toEqual([400, "form_required", "“Photo” is required."]);
    for (const q1 of ["a.png", true, 7, { name: "a.png" }, [{ name: "a.png" }], ["a.png", null]]) expect(await refusal({ q1 }), JSON.stringify(q1)).toEqual([400, "form_invalid", "“Photo” is not valid."]);
    const names = (count: number) => Array.from({ length: count }, (_, i) => `${i}.png`);
    // All questions together.
    for (const form of [{ q1: names(FORM_FILES_MAX + 1) }, { q1: names(FORM_FILES_MAX), q2: names(1) }]) expect(await refusal(form)).toEqual([400, "form_invalid", "At most 10 files at once."]);
    expect([rowsIn(receipts), rowsIn(copies)]).toEqual([[], []]);
    expect((await pressed({ q1: names(FORM_FILES_MAX - 1), q2: names(1) })).files).toHaveLength(2);
  });

  it("is refused before anything is done when no step puts the files in a column for files", async () => {
    const nowhere = [400, "form_file_nowhere", "“Photo” asks for files, but no step puts them in a Files column. Nothing was done."];
    for (const values of [{}, { Files: "Photo: {{form.Photo}}" }, { Files: "{{form.Photo}}{{form.Photo}}" }, { Note: "{{form.Photo}}" }]) {
      await place([photo()], [adding(copies, {}), adding(receipts, values as Record<string, string>)]);
      expect(await refusal({ q1: ["a.png"] }), JSON.stringify(values)).toEqual(nowhere);
    }
    // Of two questions with one name, the steps mean the last one.
    await place([photo(), photo({ id: "q2" })], [adding(receipts, { Files: "{{form.Photo}}" })]);
    expect(await refusal({ q1: ["a.png"] })).toEqual(nowhere);
    expect((await pressed({ q2: ["a.png"] })).files).toMatchObject([{ fieldId: "q2" }]);
    app.db.delete(pages).where(eq(pages.parentId, receipts.id)).run();

    // As the columns are by now: another type, then none at all.
    const old = ok(await mia.post(`/api/databases/${receipts.id}/properties`, { name: "Old", type: "file" })).json().property.id as string;
    await place([photo()], [adding(copies, {}), { ...adding(receipts, {}), values: { [old]: "{{form.Photo}}" } }]);
    app.db.update(databaseProperties).set({ type: "text" }).where(eq(databaseProperties.id, old)).run();
    expect(await refusal({ q1: ["a.png"] })).toEqual(nowhere);
    ok(await mia.delete(`/api/databases/${receipts.id}/properties/${old}`));
    expect(await refusal({ q1: ["a.png"] })).toEqual(nowhere);
    expect([rowsIn(receipts), rowsIn(copies)]).toEqual([[], []]);
  });

  it("reaches a webhook as a list of names", async () => {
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
      await place([photo()], [adding(receipts, { Files: "{{form.Photo}}" }), { type: "webhook", url }]);
      await pressed({ q1: ["June, paid.pdf", "b.png"] });
      await pressed({});
      expect(sent.map(({ form }) => form)).toEqual([{ Photo: ["June, paid.pdf", "b.png"] }, { Photo: [] }]);
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
});

describe("who may send files", () => {
  it("is whoever may add the row: for a guest who only reads the list, the step fails as before", async () => {
    await place([photo()], [adding(receipts, { Files: "{{form.Photo}}" })]);
    const res = await press({ q1: ["a.png"] }, gina);
    expect(res.json()).toEqual({ error: "not_found", message: expect.stringMatching(/^Step 1: /) });
    expect([res.statusCode, rowsIn(receipts)]).toEqual([404, []]);
  });

  it("isn't a visitor of a public form: they aren't asked, and what they send all the same counts as no answer", async () => {
    await place([photo({ required: true }), { id: "q2", label: "What", type: "text", required: true }], [adding(receipts, { Title: "{{form.What}}", Note: "{{form.Photo}}", Files: "{{form.Photo}}" })]);
    const { token } = ok(await mia.put("/api/buttons/public-link", { pageId: page, blockId: BLOCK })).json().link;
    const visitor = new Client(app);
    expect(ok(await visitor.get(`/api/forms/${token}`)).json().fields).toEqual([{ id: "q2", label: "What", type: "text", required: true }]);
    for (const form of [{ q2: "Bread" }, { q1: ["a.png"], q2: "Milk" }]) expect(ok(await visitor.post(`/api/forms/${token}`, { form, now: NOW })).json()).toEqual({ ok: true });
    expect(rowsIn(receipts).map(({ title, props }) => [title, props])).toEqual([["Bread", {}], ["Milk", {}]]);
    ok(await mia.request("DELETE", "/api/buttons/public-link", { pageId: page, blockId: BLOCK }));
  });

  it("no file goes with the request that runs the button: it is JSON, and stores none", async () => {
    await place([photo()], [adding(receipts, { Files: "{{form.Photo}}" })]);
    const mark = "----whispmind";
    const body = Buffer.from(`--${mark}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\nx\r\n--${mark}--\r\n`);
    const before = app.db.select().from(attachments).all().length;
    const res = await mia.request("POST", "/api/buttons/run", body, { "content-type": `multipart/form-data; boundary=${mark}` });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    expect([app.db.select().from(attachments).all().length, rowsIn(receipts)]).toEqual([before, []]);
  });
});

it("a question for files takes no setting of another kind", () => {
  const read = (more: object) => buttonConfigSchema.safeParse({ form: { fields: [photo(more)] } }).success;
  expect(read({})).toBe(true);
  for (const more of [{ multiple: true }, { default: "today" }, { source: { databaseId: "d", propertyId: "p" } }]) expect(read(more), JSON.stringify(more)).toBe(false);
});

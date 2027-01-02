import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { TEMPLATE_ROWS_MAX, type DatabaseData, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";
import type { ProseMirrorNode } from "../src/collab.js";
import { noteOutside } from "../src/ai-outside.js";
import { attachments, carriedWords, outsidePages, pages } from "../src/db/schema.js";
import { fileStore } from "../src/files.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A row template for rows that are there: only what is empty in them is filled, and its content goes after theirs.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let space: string;
let db: string;
let title: string;
let template: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  space = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  ({ id: db, title } = await createDb("Rooms"));
  template = await addTemplate(db);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const createDb = async (name: string) => {
  const { database } = ok(await boris.post("/api/databases", { workspaceId: space, parentId: null, title: name })).json() as { database: DatabaseData };
  return { id: database.id, title: database.properties.find((p) => p.type === "title")!.id };
};
const addTemplate = async (database: string): Promise<string> => ok(await boris.post(`/api/databases/${database}/templates`)).json().template.id;
const addProp = async (name: string, type: string, config: object = {}, more: object = {}): Promise<DatabaseProperty> => ok(await boris.post(`/api/databases/${db}/properties`, { name, type, config, ...more })).json().property;
const addRow = async (name: string, values: object = {}, database = db): Promise<string> => ok(await boris.post(`/api/databases/${database}/rows`, { title: name, values, templateId: null })).json().row.id;
const fill = async (row: string, values: object) => ok(await boris.patch(`/api/databases/${db}/rows/${row}`, { values }));
const apply = (rowIds: string[], templateId = template, c: Client = boris, database = db) => c.post(`/api/databases/${database}/rows/apply-template`, { templateId, rowIds });
const read = async (database = db): Promise<DatabaseData> => ok(await boris.get(`/api/databases/${database}`)).json().database;
const rowOf = async (id: string, database = db): Promise<DatabaseRow> => (await read(database)).rows.find((r) => r.id === id)!;
const write = async (page: string, ...content: ProseMirrorNode[]) => ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content } }));
const line = (text: string): ProseMirrorNode => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
/** The lines of a page, an empty one as "", another block by its kind. */
const lines = async (page: string) => ((ok(await boris.get(`/api/pages/${page}/content`)).json().content.content ?? []) as ProseMirrorNode[]).map((b) => (b.type === "paragraph" || b.type === "heading" ? (b.content ?? []).map((c) => c.text ?? "").join("") : b.type));
const pageOf = (id: string) => app.db.select().from(pages).where(eq(pages.id, id)).get()!;
const upload = async (page: string, name: string) => {
  const boundary = "----whispmind";
  const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: image/png\r\n\r\n`), Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return ok(await boris.request("POST", `/api/pages/${page}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` })).json().attachment as { id: string; url: string };
};
/** What happens while the files of the template are copied for a row. */
const whileCopying = (happens: () => Promise<unknown>) => {
  const store = fileStore(app.config.dataDir);
  const copy = store.copy;
  return vi.spyOn(store, "copy").mockImplementation(async (from, to) => (await happens(), copy(from, to)));
};
const share = async (c: Client, page: string, role: string) => ok(await boris.put(`/api/pages/${page}/shares`, { userId: await c.id(), role }));

describe("a template applied to a row", () => {
  it("gives an empty one all it holds, with files of its own", async () => {
    const kind = await addProp("Kind", "select", { options: [{ id: "a", name: "Suite", color: "red" }] });
    const plan = await addProp("Plan", "file");
    const number = await addProp("No", "unique_id");
    const file = await upload(template, "plan.png");
    await fill(template, { [title]: "New room", [kind.id]: "a", [plan.id]: [{ id: file.id, name: "plan.png" }] });
    ok(await boris.patch(`/api/pages/${template}`, { icon: "🛏️", cover: file.url, coverPosition: 20, fullWidth: true }));
    await write(template, line("To prepare"), { type: "image", attrs: { src: file.url } }, line(""));
    const row = await addRow("");
    const { values } = await rowOf(row);

    expect(ok(await apply([row])).json()).toEqual({ applied: 1, skipped: 0 });
    const filled = await rowOf(row);
    const [copy] = app.db.select().from(attachments).where(eq(attachments.pageId, row)).all();
    expect(copy!.id).not.toBe(file.id);
    expect(filled.values).toMatchObject({ [title]: "New room", [kind.id]: "a", [plan.id]: [{ id: copy!.id, name: "plan.png" }], [number.id]: values[number.id] });
    expect(pageOf(row)).toMatchObject({ title: "New room", icon: "🛏️", cover: `/api/attachments/${copy!.id}`, coverPosition: 20, fullWidth: true, template: false });
    expect(await lines(row)).toEqual(["To prepare", "image", ""]);
    // Nothing was there to go back to.
    expect(ok(await boris.get(`/api/pages/${row}/history`)).json().versions).toEqual([]);
  });

  it("adds to one that holds something: its content after the row's own, and only what is empty is filled", async () => {
    const note = await addProp("Note", "text");
    const beds = await addProp("Beds", "number");
    const ready = await addProp("Ready", "checkbox");
    await fill(template, { [title]: "New room", [note.id]: "From the template", [beds.id]: 2, [ready.id]: true });
    ok(await boris.patch(`/api/pages/${template}`, { icon: "🛏️", cover: "gradient:ocean", fullWidth: true, compact: true }));
    await write(template, line("To prepare"), line("Towels"), line(""));
    const row = await addRow("Attic", { [note.id]: "Quiet" });
    ok(await boris.patch(`/api/pages/${row}`, { icon: "🏠", cover: "gradient:dusk", fullWidth: false }));
    await write(row, line("Under the roof"), line(""));

    ok(await apply([row]));
    expect((await rowOf(row)).values).toMatchObject({ [title]: "Attic", [note.id]: "Quiet", [beds.id]: 2, [ready.id]: true });
    expect(pageOf(row)).toMatchObject({ icon: "🏠", cover: "gradient:dusk", fullWidth: false, compact: false });
    expect(await lines(row)).toEqual(["Under the roof", "To prepare", "Towels", ""]);
    // The page's history has it as it was.
    const [before] = ok(await boris.get(`/api/pages/${row}/history`)).json().versions as { id: string }[];
    ok(await boris.post(`/api/pages/${row}/history/${before!.id}/restore`));
    expect(await lines(row)).toEqual(["Under the roof", ""]);
  });

  it("keeps a name typed while its files were copied", async () => {
    await upload(template, "plan.png");
    await fill(template, { [title]: "New room" });
    const row = await addRow("");
    whileCopying(async () => ok(await boris.patch(`/api/pages/${row}`, { title: "Attic" })));
    ok(await apply([row]));
    expect((await rowOf(row)).title).toBe("Attic");
    expect(app.db.select().from(attachments).where(eq(attachments.pageId, row)).all()).toHaveLength(1);
  });

  it("brings words that go on counting as those of whoever wrote it, also in the cells alone", async () => {
    const note = await addProp("Note", "text");
    await fill(template, { [note.id]: "Written by somebody" });
    const noted = async () => {
      const row = await addRow("");
      ok(await apply([row]));
      return [...app.db.select({ page: outsidePages.pageId, as: outsidePages.way }).from(outsidePages).all(), ...app.db.select({ page: carriedWords.pageId, as: carriedWords.workspaceId }).from(carriedWords).all()].flatMap(({ page, as }) => (page === row ? [as] : []));
    };
    expect(await noted()).toEqual([]);
    await share(alice, template, "editor");
    expect(await noted()).toEqual([space]);
    noteOutside(app.db, [template], "import");
    expect(await noted()).toEqual(["copy", space]);
  });

  it("writes nothing into one that is locked meanwhile", async () => {
    await upload(template, "plan.png");
    await write(template, line("To prepare"));
    const row = await addRow("");
    whileCopying(async () => ok(await boris.patch(`/api/pages/${row}`, { locked: true })));
    expect((await apply([row])).json()).toMatchObject({ error: "cannot_apply_template" });
    expect(await lines(row)).toEqual([]);
    expect(app.db.select().from(attachments).where(eq(attachments.pageId, row)).all()).toEqual([]);
  });

  it("leaves alone what must not repeat, parents, and links where the person can't write; other links show on both sides", async () => {
    const code = await addProp("Code", "text");
    const hidden = await createDb("Guests");
    const open = await createDb("Floors");
    const guest = await addProp("Guest", "relation", { databaseId: hidden.id }, { twoWay: true });
    const floor = await addProp("Floor", "relation", { databaseId: open.id }, { twoWay: true });
    const { properties } = ok(await boris.put(`/api/databases/${db}/structure`, { subItems: true })).json() as { properties: DatabaseProperty[] };
    const parent = properties.find((p) => p.config.role === "parent")!;
    const [row, other] = [await addRow("Attic"), await addRow("House")];
    const [theGuest, theFloor] = [await addRow("A guest", {}, hidden.id), await addRow("Third", {}, open.id)];
    await fill(template, { [code.id]: "R1", [guest.id]: [theGuest], [floor.id]: [theFloor], [parent.id]: [row] });
    ok(await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ propertyIds: [code.id] }] }));
    for (const id of [db, open.id]) await share(alice, id, "editor");

    ok(await apply([row, other], template, alice));
    for (const id of [row, other]) expect((await rowOf(id)).values).toMatchObject({ [code.id]: null, [guest.id]: null, [parent.id]: null, [floor.id]: [theFloor] });
    expect((await rowOf(theFloor, open.id)).values[floor.config.twinPropertyId!]).toEqual([row, other]);
    expect((await rowOf(theGuest, hidden.id)).values[guest.config.twinPropertyId!] ?? null).toBeNull();
  });

  it("sets off the routines that wait for the cells it fills, once for each row", async () => {
    const stage = await addProp("Stage", "select", { options: [{ id: "new", name: "New", color: "red" }] });
    const log = await addProp("Log", "text");
    await fill(template, { [stage.id]: "new" });
    const [filled, empty] = [await addRow("Attic", { [stage.id]: "new" }), await addRow("Hall")];
    ok(await boris.post(`/api/databases/${db}/automations`, { name: "New", trigger: { type: "property_changed", propertyId: stage.id, to: "new" }, steps: [{ type: "update_row", values: { [log.id]: "seen" } }] }));
    expect(ok(await apply([filled, empty])).json()).toEqual({ applied: 2, skipped: 0, automationsRan: true });
    expect([(await rowOf(filled)).values[log.id], (await rowOf(empty)).values[log.id]]).toEqual([null, "seen"]);
  });

  it("tells whom it mentions for one row, and not for each of several", async () => {
    await share(alice, db, "editor");
    await write(template, { type: "paragraph", content: [{ type: "userMention", attrs: { id: "m1", userId: await alice.id(), label: "Alice" } }] });
    const told = async () => (ok(await alice.get("/api/comments/notifications")).json().notifications as unknown[]).length;
    ok(await apply([await addRow("One")]));
    expect(await told()).toBe(1);
    ok(await apply([await addRow("Two"), await addRow("Three")]));
    expect(await told()).toBe(1);
  });
});

describe("the rows a template is applied to", () => {
  it("are left as they are when the person can't change them, without a word on why", async () => {
    await fill(template, { [title]: "New room" });
    const [open, locked, trashed] = [await addRow(""), await addRow(""), await addRow("")];
    ok(await boris.patch(`/api/pages/${locked}`, { locked: true }));
    ok(await boris.post(`/api/databases/${db}/rows/delete`, { ids: [trashed] }));
    const elsewhere = await addRow("", {}, (await createDb("Other")).id);
    const second = await addTemplate(db);
    const all = [open, locked, trashed, elsewhere, second, db, "nobody"];
    expect(ok(await apply(all)).json()).toEqual({ applied: 1, skipped: 6 });
    expect([open, locked, trashed, elsewhere, second].map((id) => pageOf(id).title)).toEqual(["New room", "", "", "", ""]);
    const refused = await Promise.all([locked, trashed, elsewhere, second, "nobody"].map((id) => apply([id])));
    expect(new Set(refused.map((res) => `${res.statusCode} ${res.body}`)).size).toBe(1);
    expect(refused[0]!.statusCode).toBe(403);
  });

  it("are for those who may edit them; the database and its template have to be there for the person", async () => {
    const row = await addRow("");
    expect((await apply([row], template, alice)).statusCode).toBe(404);
    await share(alice, db, "viewer");
    expect((await apply([row], template, alice)).json().error).toBe("cannot_apply_template");
    await share(alice, row, "editor");
    expect((await apply([row], template, alice)).statusCode).toBe(200);
    const other = await addTemplate((await createDb("Other")).id);
    for (const id of [other, row, "nobody"]) expect((await apply([row], id)).statusCode).toBe(404);
  });

  it("are at most a hundred, each once, in the app only, and one call at a time", async () => {
    const row = await addRow("");
    const many = Array.from({ length: TEMPLATE_ROWS_MAX + 1 }, (_, i) => `r${i}`);
    for (const ids of [many, [], [row, row]]) expect((await apply(ids)).statusCode).toBe(400);
    const { token } = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json();
    expect((await new Client(app).post(`/api/databases/${db}/rows/apply-template`, { templateId: template, rowIds: [row] }, { authorization: `Bearer ${token}` })).statusCode).toBe(403);
    await upload(template, "plan.png");
    const rows = [row, await addRow("")];
    const meanwhile: number[] = [];
    whileCopying(async () => void meanwhile.push((await apply(rows)).statusCode));
    ok(await apply(rows));
    expect(meanwhile).toEqual([429, 429]);
  });

  it("are fewer where the template has many pages or large files, which each of them gets", async () => {
    const answer = async (rowIds: string[]) => (await apply(rowIds)).json().error as string | undefined;
    const many = (n: number) => Array.from({ length: n }, (_, i) => `r${i}`);
    for (let i = 0; i < 9; i++) await boris.createPage(space, `Below ${i}`, template);
    expect(await answer(many(100))).toBe("cannot_apply_template");
    await boris.createPage(space, "One more", template);
    expect([await answer(many(91)), await answer(many(90))]).toEqual(["template_too_large", "cannot_apply_template"]);
    const { id } = await upload(template, "plan.png");
    app.db.update(attachments).set({ size: 600 * 1024 * 1024 }).where(eq(attachments.id, id)).run();
    expect(await answer(many(2))).toBe("template_too_large");
    expect(await answer([await addRow("")])).toBeUndefined();
  });

  it("let other requests have their turn in between", async () => {
    await write(template, line("To prepare"));
    const rows: string[] = [];
    for (let i = 0; i < 40; i++) rows.push(await addRow(""));
    let turns = 0;
    let running = true;
    const turn = () => void (running && (turns++, setImmediate(turn)));
    turn();
    ok(await apply(rows));
    running = false;
    expect(turns).toBeGreaterThanOrEqual(rows.length);
  });

  it("get it once when two people press it at the same time", async () => {
    await share(alice, db, "editor");
    await upload(template, "plan.png");
    await write(template, line("To prepare"));
    const [row, other] = [await addRow(""), await addRow("")];
    let hers: Promise<number[]> | undefined;
    whileCopying(async () => {
      if (!hers) await (hers = Promise.all([row, other].map(async (id) => (await apply([id], template, alice)).statusCode)));
    });
    ok(await apply([row]));
    expect(await hers).toEqual([429, 200]);
    for (const id of [row, other]) expect((await lines(id)).filter(Boolean)).toEqual(["To prepare"]);
  });
});

describe("the templates that a row names", () => {
  const named = async (row: string, c: Client = boris) => (ok(await c.get(`/api/databases/${db}/rows/${row}`)).json().templates as { id: string }[]).map(({ id }) => id);

  it("are those of its database, the one for new rows first, for who may open that", async () => {
    const second = await addTemplate(db);
    const row = await addRow("Attic");
    expect(await named(row)).toEqual([template, second]);
    ok(await boris.put(`/api/databases/${db}/default-template`, { templateId: second }));
    expect(await named(row)).toEqual([second, template]);
    expect(await named(template)).toEqual([]);
    await share(alice, row, "editor");
    expect(await named(row, alice)).toEqual([]);
  });
});

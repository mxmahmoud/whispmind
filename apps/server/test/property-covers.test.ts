import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseData, DatabaseProperty } from "@whispmind/shared";
import { databaseProperties, pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// A column of files that gives each row its cover: the first image in the cell, and without one the cover set by hand.

let app: FastifyInstance;
let boris: Client;
let db: string;
let photo: DatabaseProperty;
let row: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const PNG = "89504e470d0a1a0a";
const upload = async (pageId: string, name: string, type: string, hex = PNG) => {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    Buffer.from(hex, "hex"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const { attachment } = ok(await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` })).json();
  return { id: attachment.id as string, name };
};
const urlOf = (file: { id: string }) => `/api/attachments/${file.id}`;
const addProp = async (name: string, type: string, config: object = {}): Promise<DatabaseProperty> => ok(await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property;
const change = async (prop: DatabaseProperty, body: object): Promise<DatabaseProperty> => ok(await boris.patch(`/api/databases/${db}/properties/${prop.id}`, body)).json().property;
const addRow = async (title: string): Promise<string> => ok(await boris.post(`/api/databases/${db}/rows`, { title })).json().row.id;
const fill = async (rowId: string, prop: DatabaseProperty, files: object[]) => ok(await boris.patch(`/api/databases/${db}/rows/${rowId}`, { values: { [prop.id]: files } })).json().row as { cover: string | null };
const read = async (): Promise<DatabaseData> => ok(await boris.get(`/api/databases/${db}`)).json().database;
const page = async (id = row) => ok(await boris.get(`/api/pages/${id}`)).json().page;
const cover = async () => (await page()).cover;
/** As a sync push stores a cell: as it comes. */
const store = (rowId: string, prop: DatabaseProperty, cell: unknown) => app.db.update(pages).set({ props: { [prop.id]: cell } }).where(eq(pages.id, rowId)).run();

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  db = ok(await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Rooms" })).json().database.id;
  photo = await addProp("Photo", "file");
  row = await addRow("Attic");
});
afterEach(async () => {
  await app.close();
});

describe("a cover from a column of files", () => {
  it("is the first image in the cell wherever the cover is shown, and the one set by hand comes back", async () => {
    ok(await boris.patch(`/api/pages/${row}`, { cover: "gradient:ocean", coverPosition: 30 }));
    const plan = await upload(row, "plan.pdf", "application/pdf", "255044462d312e340a");
    const view = await upload(row, "view.png", "image/png");
    await fill(row, photo, [plan, view]);
    expect(await page()).toMatchObject({ cover: "gradient:ocean", coverProperty: null });

    await change(photo, { config: { cover: true } });
    expect(await page()).toMatchObject({ cover: urlOf(view), coverPosition: 30, coverCredit: null, coverProperty: { id: photo.id, name: "Photo" } });
    expect((await read()).rows[0]!.cover).toBe(urlOf(view));
    expect(ok(await boris.get(`/api/databases/${db}/rows/${row}`)).json().row.cover).toBe(urlOf(view));
    expect(ok(await boris.post(`/api/databases/${db}/query`, {})).json().rows[0].cover).toBe(urlOf(view));
    expect(ok(await boris.get("/api/recent")).json().pages.find((p: { id: string }) => p.id === row).cover).toBe(urlOf(view));
    // It is changed in the cell; what is set on the page waits behind it, and so does where it is moved to.
    ok(await boris.patch(`/api/pages/${row}`, { cover: "gradient:dusk", coverPosition: 70 }));
    expect(await page()).toMatchObject({ cover: urlOf(view), coverPosition: 70 });

    expect((await fill(row, photo, [plan])).cover).toBe("gradient:dusk");
    expect(await page()).toMatchObject({ cover: "gradient:dusk", coverProperty: null });
    expect((await fill(row, photo, [view])).cover).toBe(urlOf(view));
    await change(photo, { config: {} });
    expect(await page()).toMatchObject({ cover: "gradient:dusk", coverProperty: null });
  });

  it("is never a file of another page, nor a drawing that could hold code, whatever a cell says", async () => {
    await change(photo, { config: { cover: true } });
    const other = await addRow("Cellar");
    const theirs = await upload(other, "theirs.png", "image/png");
    const drawing = await upload(row, "drawing.svg", "image/svg+xml", "3c7376672f3e");
    const own = await upload(row, "own.png", "image/png");
    store(row, photo, [theirs, drawing]);
    expect([await cover(), (await read()).rows[0]!.cover]).toEqual([null, null]);
    store(row, photo, [theirs, { id: 7 }, null, drawing, own]);
    expect(await cover()).toBe(urlOf(own));
    for (const cell of ["text", 5, { id: own.id, name: "x" }, [[]]]) {
      store(row, photo, cell);
      expect(await cover()).toBeNull();
    }
  });

  it("is given by one column at most, and only by one of files", async () => {
    const scan = await addProp("Scan", "file", { cover: true });
    expect(scan.config.cover).toBe(true);
    await change(photo, { config: { cover: true } });
    const given = async () => (await read()).properties.filter((p) => "cover" in p.config).map((p) => p.name);
    expect(await given()).toEqual(["Photo"]);
    // Tried only, the other one keeps it.
    ok(await boris.patch(`/api/databases/${db}/properties/${scan.id}`, { config: { cover: true }, dryRun: true }));
    expect(await given()).toEqual(["Photo"]);

    expect((await addProp("Note", "text", { cover: true })).config).toEqual({});
    expect(ok(await boris.post(`/api/databases/${db}/properties/${photo.id}/duplicate`, { name: "Copy" })).json().property.config).toEqual({});
    expect((await change(photo, { description: "The view from the window" })).config.cover).toBe(true);
    expect((await change(scan, { config: { cover: false } })).config).toEqual({});
    expect((await change(photo, { type: "text", config: { cover: true } })).config.cover).toBeUndefined();
    expect(await given()).toEqual([]);

    // Two at once, as a sync may bring them: the first one counts.
    const [view] = [await upload(row, "view.png", "image/png")];
    await fill(row, scan, [view]);
    for (const p of await read().then((d) => d.properties.filter((p) => p.type === "file"))) app.db.update(databaseProperties).set({ config: { cover: true } }).where(eq(databaseProperties.id, p.id)).run();
    expect(await cover()).toBe(urlOf(view!));
  });

  it("is on gallery cards, before the first image of the text", async () => {
    await change(photo, { config: { cover: true } });
    const view = await upload(row, "view.png", "image/png");
    await fill(row, photo, [view]);
    const inText = await addRow("Hall");
    app.db.update(pages).set({ contentJson: { type: "doc", content: [{ type: "image", attrs: { src: "/api/attachments/in-text" } }] } }).where(eq(pages.id, inText)).run();
    ok(await boris.post(`/api/databases/${db}/views`, { name: "Cards", type: "gallery" }));
    expect((await read()).rows.map((r) => r.cover)).toEqual([urlOf(view), "/api/attachments/in-text"]);
  });

  it("makes the database another version, so that an open page shows it", async () => {
    const view = await upload(row, "view.png", "image/png");
    const version = async () => ok(await boris.get(`/api/databases/${db}`)).headers.etag;
    const before = await version();
    await change(photo, { config: { cover: true } });
    const on = await version();
    await fill(row, photo, [view]);
    expect(new Set([before, on, await version()]).size).toBe(3);
  });
});

describe("a cover from a column, on public pages", () => {
  const shown = async () => {
    const { token } = ok(await boris.put(`/api/pages/${row}/public-link`, {})).json().link;
    const visitor = new Client(app);
    const answer = ok(await visitor.get(`/api/public/${token}/pages/${row}`));
    const url = answer.json().page.cover as string | null;
    return { url: url?.replace(token, "TOKEN"), opens: url?.startsWith("/api/") ? (await visitor.get(url)).statusCode : null, body: answer.body };
  };
  let view: { id: string; name: string };
  beforeEach(async () => {
    ok(await boris.patch(`/api/pages/${row}`, { cover: "gradient:ocean" }));
    view = await upload(row, "view.png", "image/png");
    await change(photo, { config: { cover: true } });
    await fill(row, photo, [view]);
  });

  it("is served through the link", async () => {
    expect(await shown()).toMatchObject({ url: `/api/public/TOKEN/attachments/${view.id}`, opens: 200 });
  });

  it("isn't there when the page doesn't publish the column: its own cover is", async () => {
    await change(photo, { pageVisibility: "hide" });
    let answer = await shown();
    expect(answer.url).toBe("gradient:ocean");
    expect(answer.body).not.toContain(view.id);
    await change(photo, { pageVisibility: "always" });
    ok(await boris.patch(`/api/pages/${row}`, { propertiesDisplay: "hidden" }));
    answer = await shown();
    expect(answer.url).toBe("gradient:ocean");
    expect(answer.body).not.toContain(view.id);
    expect(answer.body).not.toContain("Photo");
  });
});

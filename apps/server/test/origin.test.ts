import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { RowChange } from "../src/automations.js";
import { INTERNAL_HEADER, INTERNAL_SECRET, ORIGIN_HEADER } from "../src/internal.js";
import { changedByPerson, changeOrigin, originHeader } from "../src/origin.js";
import type { ServerPluginApi } from "../src/plugins.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

describe("where a change comes from", () => {
  const request = (headers: Record<string, string>, more: Record<string, unknown> = {}) =>
    ({ headers, user: { id: "u1" }, tokenScope: null, ...more }) as unknown as FastifyRequest;
  const inside = { [INTERNAL_HEADER]: INTERNAL_SECRET };

  it("tells people, tokens and the server's own calls apart, and trusts the header only inside the process", () => {
    expect(changeOrigin(request({}))).toEqual({ origin: "person", actorId: "u1", pluginId: null });
    expect(changeOrigin(request({}, { tokenScope: { tokenId: "t1" } }))).toEqual({ origin: "agent", actorId: "u1", pluginId: null });
    expect(changeOrigin(request({ ...inside, ...originHeader("integration", "google_calendar") }))).toEqual({
      origin: "integration",
      actorId: "u1",
      pluginId: "google_calendar",
    });
    expect(changeOrigin(request({ ...inside, ...originHeader("form") }))).toMatchObject({ origin: "form", pluginId: null });
    expect(changeOrigin(request({ ...inside, ...originHeader("schedule") }))).toMatchObject({ origin: "schedule" });
    // A call of the server's own that names no origin, or an unknown one, is never a person's.
    expect(changeOrigin(request(inside))).toMatchObject({ origin: "agent" });
    expect(changeOrigin(request({ ...inside, [ORIGIN_HEADER]: "robot" }))).toMatchObject({ origin: "agent" });
    // From outside, the header names nothing.
    expect(changeOrigin(request({ [ORIGIN_HEADER]: "form" }))).toMatchObject({ origin: "person" });
    expect(changeOrigin(request({ [INTERNAL_HEADER]: "a guess", [ORIGIN_HEADER]: "schedule" }))).toMatchObject({ origin: "person" });

    expect(originHeader("integration", "not an id!")).toEqual({ [ORIGIN_HEADER]: "integration" });
    expect(() => originHeader("nobody" as never)).toThrow();
    // A notify step leaves out only a person who made the change themselves.
    expect(changedByPerson({ origin: "person", actorId: "u1" })).toBe("u1");
    for (const origin of ["form", "integration", "agent", "schedule"] as const) expect(changedByPerson({ origin, actorId: "u1" })).toBeNull();
  });
});

const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");

/** A stand-in image host that serves a PNG at any address. */
async function imageHost() {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "image/png" });
    res.end(PNG);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

// The test plugin hands the object it receives to the test, which then calls the API through it.
const PLUGIN = `export function activate(w) { globalThis.__wmOriginProbe = w; }`;
const plugin = () => (globalThis as { __wmOriginProbe?: ServerPluginApi }).__wmOriginProbe!;

let app: FastifyInstance;
let host: Awaited<ReturnType<typeof imageHost>>;
let boris: Client;
let borisId: string;
let ws: string;
let db: string;
let note: string;
let files: string;
let day: string;
let seen: RowChange[];

beforeEach(async () => {
  delete (globalThis as { __wmOriginProbe?: unknown }).__wmOriginProbe;
  host = await imageHost();
  app = await makeApp(
    (dataDir) => {
      const dir = path.join(dataDir, "plugins", "probe");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "probe", name: "Probe", version: "1.0.0", server: "server.js" }));
      fs.writeFileSync(path.join(dir, "server.js"), PLUGIN);
    },
    {},
    { testPrivateOrigins: [host.origin] },
  );
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
  db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Pièces" })).json().database.id;
  const prop = async (name: string, type: string) =>
    (await boris.post(`/api/databases/${db}/properties`, { name, type, config: {} })).json().property.id as string;
  note = await prop("Note", "text");
  files = await prop("Scans", "file");
  day = await prop("Jour", "date");
  // What each place reports, instead of running automations.
  seen = [];
  vi.spyOn(app.automations, "rowChanged").mockImplementation(async (change) => {
    seen.push(change);
    return false;
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
  await host.close();
});

/** The changes reported since the last call, as [origin, actor, plugin]. */
const reported = () => seen.splice(0).map((c) => [c.origin, c.actorId, c.pluginId]);

async function upload(pageId: string) {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="invoice.png"\r\nContent-Type: image/png\r\n\r\n`),
    fs.readFileSync(path.join(import.meta.dirname, "fixtures", "invoice.png")),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().attachment.id as string;
}

describe("row changes reported to automations", () => {
  it("name their origin at each of the six places that report them", async () => {
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const api = (method: string, url: string, body?: unknown) => new Client(app).request(method, url, body, { authorization: `Bearer ${token}` });

    // 1. A row added, in the app and with a token.
    const row = (await boris.post(`/api/databases/${db}/rows`, { title: "Loyer", values: {} })).json().row.id as string;
    expect((await api("POST", `/api/databases/${db}/rows`, { title: "Par script", values: {} })).statusCode).toBe(200);
    expect(reported()).toEqual([
      ["person", borisId, null],
      ["agent", borisId, null],
    ]);

    // 2. A row changed, in the app and with a token.
    expect((await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [note]: "à payer" } })).statusCode).toBe(200);
    expect((await api("PATCH", `/api/databases/${db}/rows/${row}`, { values: { [note]: "payé" } })).statusCode).toBe(200);
    expect(reported()).toEqual([
      ["person", borisId, null],
      ["agent", borisId, null],
    ]);

    // 3. A row duplicated.
    expect((await boris.post(`/api/databases/${db}/rows/${row}/duplicate`, {})).statusCode).toBe(200);
    expect(reported()).toEqual([["person", borisId, null]]);

    // 4. A row renamed as a page (its title is a column).
    expect((await boris.patch(`/api/pages/${row}`, { title: "Loyer de mars" })).statusCode).toBe(200);
    expect((await api("PATCH", `/api/pages/${row}`, { title: "Loyer d'avril" })).statusCode).toBe(200);
    expect(reported()).toEqual([
      ["person", borisId, null],
      ["agent", borisId, null],
    ]);

    // 5. A file deleted for good from a row's file cell.
    const file = await upload(row);
    expect((await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [files]: [{ id: file, name: "invoice.png" }] } })).statusCode).toBe(200);
    seen.splice(0);
    const deleted = await boris.request("DELETE", `/api/attachments/${file}?page=${row}`);
    expect(deleted.json()).toMatchObject({ deleted: true, cells: 1 });
    expect(reported()).toEqual([["person", borisId, null]]);

    // 6. Images imported into a file cell, in the app and with a token.
    expect((await boris.put("/api/admin/settings", { imageImports: true })).statusCode).toBe(200);
    const item = (key: string) => ({ rowId: row, url: `${host.origin}/${key}.png`, propertyId: files, operationKey: key });
    expect((await boris.post(`/api/databases/${db}/image-imports`, { items: [item("a")] })).json().summary).toEqual({ attached: 1 });
    expect((await api("POST", `/api/databases/${db}/image-imports`, { items: [item("b")] })).json().summary).toEqual({ attached: 1 });
    expect(reported()).toEqual([
      ["person", borisId, null],
      ["agent", borisId, null],
    ]);
  });

  it("from forms, integrations and schedules", async () => {
    const title = (await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;

    // A public form of the database: the row is added as its author.
    const { form } = (await boris.put(`/api/databases/${db}/form`, {})).json();
    const answered = await new Client(app).post(`/api/database-forms/${form.token}`, { now: "2027-01-04T10:00", answers: { [title]: "Réponse" } });
    expect(answered.statusCode, answered.body).toBe(200);
    expect(reported()).toEqual([["form", borisId, null]]);

    // A form button's public link, whose step adds a row.
    const page = await boris.createPage(ws, "Idées");
    const button = {
      label: "Ajouter",
      form: { title: "Idée", fields: [{ id: "f1", label: "Idée", type: "text", required: true }] },
      steps: [{ type: "add_row", databaseId: db, values: { [title]: "{{form.Idée}}" } }],
    };
    const content = { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config: button } }] };
    expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
    const { link } = (await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json();
    expect((await new Client(app).post(`/api/forms/${link.token}`, { now: "2027-01-04T10:00", form: { f1: "Cinéma" } })).statusCode).toBe(200);
    expect(reported()).toEqual([["form", borisId, null]]);

    // A plugin calling the API for someone: an integration, with its id.
    expect((await boris.patch("/api/admin/plugins/probe", { enabled: true })).statusCode).toBe(200);
    const { row } = await plugin().request(borisId, "POST", `/databases/${db}/rows`, { title: "Rendez-vous", values: {} });
    await plugin().request(borisId, "PATCH", `/databases/${db}/rows/${row.id}`, { values: { [note]: "synchronisé" } });
    expect(reported()).toEqual([
      ["integration", borisId, "probe"],
      ["integration", borisId, "probe"],
    ]);

    // A recurring row template: the row is added, then named, on a schedule.
    const template = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    const rule = {
      frequency: "daily",
      interval: 1,
      weekdays: [],
      monthDay: 1,
      time: "08:00",
      timeZone: "Europe/Paris",
      startDate: "2026-01-01",
      dateProperty: day,
      enabled: true,
    };
    const scheduled = await boris.put(`/api/pages/${template}/recurrence`, rule);
    expect(scheduled.statusCode, scheduled.body).toBe(200);
    seen.splice(0);
    await app.recurrences.tick(new Date(new Date(scheduled.json().recurrence.nextRunAt).getTime() + 60_000));
    expect(reported()).toEqual([
      ["schedule", borisId, null],
      ["schedule", borisId, null],
    ]);
  });
});

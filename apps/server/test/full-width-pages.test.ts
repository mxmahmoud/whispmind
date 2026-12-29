import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let space: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  space = await alice.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

const startFullWidth = async (c: Client, on: boolean) => {
  const res = await c.patch("/api/auth/me", { fullWidthPages: on });
  expect(res.statusCode, res.body).toBe(200);
};
const isWide = async (id: string) => (await alice.get(`/api/pages/${id}`)).json().page.fullWidth as boolean;
const newPage = async (body: object = {}) => (await alice.post("/api/pages", { workspaceId: space, title: "Shopping list", ...body })).json().page.id as string;
const newDatabase = async () => (await alice.post("/api/databases", { workspaceId: space, title: "Shopping" })).json().database.id as string;
const newRow = async (database: string, body: object = {}) => (await alice.post(`/api/databases/${database}/rows`, { values: {}, ...body })).json().row.id as string;
const dailyNote = async (date: string) => (await alice.post("/api/journal/day", { date })).json().page.id as string;

describe("starting pages full width, a personal setting", () => {
  it("is off at first, and one person's choice leaves another's alone", async () => {
    const setting = async (c: Client) => (await c.get("/api/auth/me")).json().user.fullWidthPages;
    expect(await setting(alice)).toBe(false);
    expect(await isWide(await newPage())).toBe(false);
    await startFullWidth(boris, true);
    expect(await setting(boris)).toBe(true);
    expect(await setting(alice)).toBe(false);
    expect(await isWide(await newPage())).toBe(false);
    expect((await alice.patch("/api/auth/me", { fullWidthPages: "yes" })).statusCode).toBe(400);
  });

  it("goes for the pages, databases, rows, row templates, inbox notes and daily notes the person creates", async () => {
    await startFullWidth(alice, true);
    const database = await newDatabase();
    const template = (await alice.post(`/api/databases/${database}/templates`)).json().template.id;
    const created = {
      page: await newPage(),
      database,
      row: await newRow(database),
      template,
      "row of the template": await newRow(database, { templateId: template }),
      note: (await alice.post("/api/inbox", { text: "Buy milk" })).json().page.id,
      "daily note": await dailyNote("2026-03-02"),
    };
    for (const [what, id] of Object.entries(created)) expect(await isWide(id), what).toBe(true);
  });

  it("gives way to what the request says", async () => {
    expect(await isWide(await newPage({ fullWidth: true }))).toBe(true);
    await startFullWidth(alice, true);
    expect(await isWide(await newPage({ fullWidth: false }))).toBe(false);
  });

  it("keeps the width of a template, and leaves alone what is there already", async () => {
    const page = await newPage();
    const template = await newPage();
    await alice.patch(`/api/pages/${template}`, { template: true });
    const database = await newDatabase();
    const rowTemplate = (await alice.post(`/api/databases/${database}/templates`)).json().template.id;
    expect((await alice.put("/api/journal/settings", { templateId: template })).statusCode).toBe(200);
    await startFullWidth(alice, true);
    expect(await isWide(page)).toBe(false);
    expect(await isWide(await newRow(database, { templateId: rowTemplate }))).toBe(false);
    expect(await isWide(await dailyNote("2026-03-03"))).toBe(false);
  });

  it("can't be changed with a token, whose pages follow it", async () => {
    await startFullWidth(alice, true);
    const { token } = (await alice.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: 30 })).json();
    const send = (method: "PATCH" | "POST", url: string, payload: object) => app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
    expect((await send("PATCH", "/api/auth/me", { fullWidthPages: false })).statusCode).toBe(403);
    expect(await isWide((await send("POST", "/api/pages", { workspaceId: space, title: "Pool" })).json().page.id)).toBe(true);
  });
});

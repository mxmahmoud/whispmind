import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AUTOMATION_HEADER, removedRows } from "../src/automations.js";
import { automationRuns, pages } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { originHeader } from "../src/origin.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let ws: string;
let db: string;
let statut: string;
let qui: string;
let journal: string;
let journalTitle: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
  db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Rendez-vous" })).json().database.id;
  const prop = async (name: string, type: string, config = {}) =>
    (await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property.id as string;
  statut = await prop("Statut", "select", {
    options: [
      { id: "a", name: "Prévu" },
      { id: "b", name: "Confirmé" },
    ],
  });
  qui = await prop("Qui", "person");
  // Where the automations write down what their runs read.
  const log = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Journal" })).json().database;
  journal = log.id;
  journalTitle = (log.properties as { id: string; type: string }[]).find((p) => p.type === "title")!.id;
});

afterEach(async () => {
  await app.close();
});

const addRow = async (title: string, values: Record<string, unknown> = {}) =>
  (await boris.post(`/api/databases/${db}/rows`, { title, values })).json().row.id as string;
/** A step that adds a row named `text` (with the run's variables) to the journal. */
const note = (text: string) => ({ type: "add_row", databaseId: journal, values: { [journalTitle]: text } });
const made = async (body: Record<string, unknown>) => {
  const res = await boris.post(`/api/databases/${db}/automations`, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().automation.id as string;
};
/** A row condition: the status is "Confirmé". */
const isConfirmed = () => ({ type: "row", filter: { mode: "and", children: [{ propertyId: statut, operator: "is", value: "b" }] } });
const logged = async () => ((await boris.get(`/api/databases/${journal}`)).json().database.rows as { title: string }[]).map((r) => r.title);
const liveRows = async () => ((await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string }[]).map((r) => r.id);
type Run = { status: string; rowId: string | null; rowTitle: string };
const runsOf = async (id: string) =>
  (await boris.get(`/api/databases/${db}/automations?runs=20`)).json().automations.find((a: { id: string }) => a.id === id).runs as Run[];
const removeRows = (ids: string[], c: Client = boris) => c.post(`/api/databases/${db}/rows/delete`, { ids });
const settle = () => app.automations.idle();
/** The server calling its own API for Boris, as plugins and automations do, with the headers given. */
const inside = (method: "POST" | "DELETE", url: string, headers: Record<string, string>, body?: unknown) =>
  app.inject({
    method,
    url,
    headers: {
      [ACT_AS_HEADER]: borisId,
      [INTERNAL_HEADER]: INTERNAL_SECRET,
      ...headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
  });

describe("when a row is removed", () => {
  it("runs for each row moved to the trash, as it was, for several rows at once and for a row removed as a page", async () => {
    const id = await made({ trigger: { type: "row_removed" }, steps: [note(`Retiré : {{row.title}} ({{row.Statut}}, {{row.${statut}}})`)] });
    const dentiste = await addRow("Dentiste", { [statut]: "b" });
    const coiffeur = await addRow("Coiffeur", { [statut]: "a" });
    const garage = await addRow("Garage");
    // A row named twice counts once. The answer comes once the runs are done.
    expect((await removeRows([dentiste, coiffeur, garage, dentiste])).statusCode).toBe(200);
    expect(await logged()).toEqual(["Retiré : Dentiste (Confirmé, Confirmé)", "Retiré : Coiffeur (Prévu, Prévu)", "Retiré : Garage (, )"]);
    expect(await liveRows()).toEqual([]);
    // The log names the rows, read from the trash.
    expect((await runsOf(id)).map((r) => [r.status, r.rowId, r.rowTitle])).toEqual([
      ["ok", garage, "Garage"],
      ["ok", coiffeur, "Coiffeur"],
      ["ok", dentiste, "Dentiste"],
    ]);

    // Back from the trash, changed, and removed again as a page: it runs again, with the row as it was then.
    expect((await boris.post(`/api/pages/${coiffeur}/restore`)).statusCode).toBe(200);
    await boris.patch(`/api/databases/${db}/rows/${coiffeur}`, { title: "Coiffeur reporté", values: { [statut]: "b" } });
    expect((await boris.delete(`/api/pages/${coiffeur}`)).statusCode).toBe(200);
    await settle();
    expect((await logged()).at(-1)).toBe("Retiré : Coiffeur reporté (Confirmé, Confirmé)");
    expect((await runsOf(id)).map((r) => [r.rowId, r.rowTitle])[0]).toEqual([coiffeur, "Coiffeur reporté"]);
  });

  it("checks conditions on the row as it was, and leaves no trace for rows that don't meet them", async () => {
    const id = await made({ trigger: { type: "row_removed" }, conditions: [isConfirmed()], steps: [note("{{row.title}}")] });
    const yes = await addRow("Confirmé", { [statut]: "b" });
    const no = await addRow("Prévu", { [statut]: "a" });
    expect((await removeRows([yes, no])).statusCode).toBe(200);
    await settle();
    expect(await logged()).toEqual(["Confirmé"]);
    expect((await runsOf(id)).map((r) => r.rowId)).toEqual([yes]);
  });

  it("knows where a removal came from, follows the trigger's origins, and tells everyone but a person who removed the row in the app", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${db}/shares`, { userId: aliceId, role: "viewer" });
    const tell = { type: "notify", to: [{ kind: "people", propertyId: qui }], title: "{{row.title}} annulé" };
    const byPeople = await made({ enabled: true, trigger: { type: "row_removed", from: ["person"] }, steps: [note("personne : {{row.title}}"), tell] });
    const byOthers = await made({ enabled: true, trigger: { type: "row_removed", from: ["agent", "integration"] }, steps: [note("autre : {{row.title}}"), tell] });
    const both = { [qui]: [borisId, aliceId] };

    // In the app.
    const inApp = await addRow("Dans l'appli", both);
    expect((await removeRows([inApp])).statusCode).toBe(200);
    // With an API token: an agent's, as rows and as pages.
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const bearer = { authorization: `Bearer ${token}` };
    const script = new Client(app);
    const byToken = await addRow("Par script", both);
    expect((await script.request("POST", `/api/databases/${db}/rows/delete`, { ids: [byToken] }, bearer)).statusCode).toBe(200);
    const pageByToken = await addRow("Page par script", both);
    expect((await script.request("DELETE", `/api/pages/${pageByToken}`, undefined, bearer)).statusCode).toBe(200);
    // Through a plugin, such as a calendar sync: an integration's.
    const synced = await addRow("Synchronisé", both);
    expect((await inside("POST", `/api/databases/${db}/rows/delete`, originHeader("integration", "google_calendar"), { ids: [synced] })).statusCode).toBe(200);
    // An automation's own call sets nothing off.
    const byAutomation = { ...originHeader("integration", "google_calendar"), [AUTOMATION_HEADER]: "1" };
    const own = await addRow("Par une automatisation", both);
    expect((await inside("POST", `/api/databases/${db}/rows/delete`, byAutomation, { ids: [own] })).statusCode).toBe(200);
    const ownPage = await addRow("Page par une automatisation", both);
    expect((await inside("DELETE", `/api/pages/${ownPage}`, byAutomation)).statusCode).toBe(200);
    await settle();

    expect(await liveRows()).toEqual([]);
    expect(await logged()).toEqual(["personne : Dans l'appli", "autre : Par script", "autre : Page par script", "autre : Synchronisé"]);
    expect((await runsOf(byPeople)).map((r) => r.rowId)).toEqual([inApp]);
    expect((await runsOf(byOthers)).map((r) => r.rowId)).toEqual([synced, pageByToken, byToken]);

    // The notices lead to the database, one for each row. Boris isn't told about the row he removed himself in the app.
    const told = async (c: Client) =>
      ((await c.get("/api/comments/notifications")).json().notifications as { kind: string; pageId: string; title: string }[])
        .filter((n) => n.kind === "automation")
        .map((n) => `${n.pageId === db ? "base" : n.pageId} : ${n.title}`)
        .sort();
    expect(await told(alice)).toEqual(["base : Dans l'appli annulé", "base : Page par script annulé", "base : Par script annulé", "base : Synchronisé annulé"]);
    expect(await told(boris)).toEqual(["base : Page par script annulé", "base : Par script annulé", "base : Synchronisé annulé"]);
  });

  it("counts only live rows removed by someone allowed to: not pages, databases, row templates, rows in the trash, nor while paused", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
    const id = await made({ trigger: { type: "row_removed" }, steps: [note("{{row.title}}")] });

    // A page; row templates, removed with the rows or as pages.
    expect((await boris.delete(`/api/pages/${await boris.createPage(ws, "Notes")}`)).statusCode).toBe(200);
    const template = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    expect((await removeRows([template])).statusCode).toBe(200);
    const other = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    expect((await boris.delete(`/api/pages/${other}`)).statusCode).toBe(200);

    // Someone who may only read is refused as before; a row already in the trash can't be removed again.
    const row = await addRow("Réunion");
    expect((await removeRows([row], alice)).statusCode).toBe(404);
    expect((await alice.delete(`/api/pages/${row}`)).statusCode).toBe(404);
    expect(await liveRows()).toEqual([row]);
    expect((await removeRows([row])).statusCode).toBe(200);
    expect((await removeRows([row])).statusCode).toBe(404);
    expect((await boris.delete(`/api/pages/${row}`)).statusCode).toBe(404);
    await settle();
    expect(await logged()).toEqual(["Réunion"]);

    // Paused.
    await boris.post(`/api/automations/${id}/enabled`, { enabled: false });
    expect((await removeRows([await addRow("En pause")])).statusCode).toBe(200);
    await boris.post(`/api/automations/${id}/enabled`, { enabled: true });
    // The whole database moved to the trash: its rows go with it, but none is removed from it.
    await addRow("Avec la base");
    expect((await boris.delete(`/api/pages/${db}`)).statusCode).toBe(200);
    await settle();
    expect(await logged()).toEqual(["Réunion"]);
  });

  it("reads rows before they go only when an automation waits for rows removed that way", async () => {
    const row = await addRow("Visite", { [statut]: "a" });
    const template = (await boris.post(`/api/databases/${db}/templates`)).json().template.id as string;
    const elsewhere = (await boris.post(`/api/databases/${journal}/rows`, { title: "Ailleurs", values: {} })).json().row.id as string;
    expect(removedRows(app.db, db, [row], "person")).toEqual([]);

    const id = await made({ trigger: { type: "row_removed", from: ["integration"] }, steps: [note("{{row.title}}")] });
    expect(removedRows(app.db, db, [row], "person")).toEqual([]);
    // Each row once, only live rows of the database.
    const read = removedRows(app.db, db, [row, row, template, elsewhere, "nothing"], "integration");
    expect(read.map((r) => [r.id, r.title, r.values[statut]])).toEqual([[row, "Visite", "a"]]);

    await boris.post(`/api/automations/${id}/enabled`, { enabled: false });
    expect(removedRows(app.db, db, [row], "integration")).toEqual([]);
  });

  it("runs a removal that a stop left queued once the server is back, reading the row in the trash", async () => {
    const id = await made({ trigger: { type: "row_removed" }, steps: [note("{{row.title}} ({{row.Statut}})")] });
    const kept = await addRow("Banque", { [statut]: "b" });
    const gone = await addRow("Notaire", { [statut]: "a" });
    // As the last stop left them: both rows in the trash, their runs still queued; one row deleted for good since.
    for (const rowId of [kept, gone]) {
      app.db.update(pages).set({ deletedAt: new Date(), deletedBy: borisId }).where(eq(pages.id, rowId)).run();
      app.db.insert(automationRuns).values({ id: randomUUID(), automationId: id, rowId, status: "queued" }).run();
    }
    app.db.delete(pages).where(eq(pages.id, gone)).run();

    await app.automations.tick(new Date());
    await settle();
    expect(await logged()).toEqual(["Banque (Confirmé)"]);
    expect((await runsOf(id)).map((r) => [r.status, r.rowId])).toEqual([["ok", kept]]);
  });
});

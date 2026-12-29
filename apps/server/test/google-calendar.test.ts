import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { isSynced } from "../src/ai-outside.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startFakeGoogle, type FakeGoogle } from "./google-fake.js";
// @ts-expect-error: the plugin is plain JavaScript
import { TEXTS as SERVER_TEXTS, eventIdFor, eventState, localTime, plainText, retryAfterMs } from "../plugins/google_calendar/server.js";
// @ts-expect-error: the plugin is plain JavaScript
import { TEXTS as CLIENT_TEXTS } from "../plugins/google_calendar/client.js";

let app: FastifyInstance;
let g: FakeGoogle;
let boris: Client;
let db: string;
let due: string;
let team: string;
const CAL = "famille@group.calendar.google.com";

beforeEach(async () => {
  g = await startFakeGoogle();
  process.env.GOOGLE_AUTH_URL = `${g.url}/auth`;
  process.env.GOOGLE_OAUTH_URL = g.url;
  process.env.GOOGLE_API_URL = g.url;
  // The waits between two tries of a request, kept short.
  process.env.GOOGLE_BACKOFF_MS = "1";
  app = await makeApp();
  boris = await setupAdmin(app);
  team = (await boris.post("/api/workspaces", { name: "Maison" })).json().workspace.id;
  const database = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Tâches" })).json().database;
  db = database.id;
  due = (await boris.post(`/api/databases/${db}/properties`, { name: "Échéance", type: "date", config: {} })).json().property.id;
});

afterEach(async () => {
  await app.close();
  await g.close();
  delete process.env.GOOGLE_AUTH_URL;
  delete process.env.GOOGLE_OAUTH_URL;
  delete process.env.GOOGLE_API_URL;
  delete process.env.GOOGLE_BACKOFF_MS;
});

async function connect(c: Client) {
  await boris.patch("/api/admin/plugins/google_calendar", { enabled: true, values: { clientId: "client-id", clientSecret: "client-secret" } });
  const start = await c.get("/api/plugins/google_calendar/oauth/start?return=/page/abc");
  expect(start.statusCode).toBe(302);
  const to = new URL(start.headers.location as string);
  expect(to.origin + to.pathname).toBe(`${g.url}/auth`);
  expect(to.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/plugins/google_calendar/oauth/callback");
  expect(to.searchParams.get("access_type")).toBe("offline");
  const back = await c.get(`/api/plugins/google_calendar/oauth/callback?code=good-code&state=${to.searchParams.get("state")}`);
  expect(back.statusCode).toBe(302);
  expect(back.headers.location).toBe("/page/abc?google=connected");
}

const addRow = async (title: string, date: { start: string; end?: string } | null) =>
  (await boris.post(`/api/databases/${db}/rows`, { title, values: date ? { [due]: date } : {}, templateId: null })).json().row.id as string;
const rows = async () =>
  Object.fromEntries(
    ((await boris.get(`/api/databases/${db}`)).json().database.rows as { title: string; values: Record<string, unknown> }[]).map((r) => {
      const v = r.values[due] as { start: string; end?: string | null } | null;
      return [r.title, v ? { start: v.start, end: v.end ?? null } : null];
    }),
  );
const live = () => [...g.events.values()].filter((e) => e.status === "confirmed");
const eventNamed = (summary: string) => live().find((e) => e.summary === summary);
const EVENTS = `/calendar/v3/calendars/${encodeURIComponent(CAL)}/events`;
/** Requests that changed something in Google's calendar since the call numbered `from`. */
const written = (from = 0) => g.calls.slice(from).filter((c) => c.includes("/calendar/v3/") && !c.startsWith("GET"));
const runSync = async (id: string) => (await boris.post(`/api/plugins/google_calendar/syncs/${id}/run`)).json().sync;
const startSync = async (more: Record<string, unknown> = {}) => {
  const res = await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL, ...more });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().sync;
};
const textColumn = async (name: string) => (await boris.post(`/api/databases/${db}/properties`, { name, type: "text", config: {} })).json().property.id as string;
const rowNamed = async (title: string) =>
  ((await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string; values: Record<string, unknown> }[]).find((r) => r.title === title);

describe("google calendar plugin", () => {
  it("connects each person's Google account with OAuth", async () => {
    await connect(boris);
    expect((await boris.get("/api/plugins/google_calendar/status")).json()).toMatchObject({
      configured: true,
      connected: true,
      email: "boris@gmail.com",
      ownClientAllowed: false,
      ownClientId: null,
    });
    const stored = app.db.$client.prepare("select value from plugin_user_data where plugin_id = 'google_calendar'").all() as { value: string }[];
    expect(stored[0]!.value).not.toContain("refresh-1");
    expect((await boris.get("/api/plugins/google_calendar/calendars")).json().calendars).toEqual([
      { id: CAL, name: "Famille", color: "#7986cb", timeZone: "Europe/Paris", primary: false, writable: true },
    ]);

    // A state that isn't theirs, or used twice, is refused.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const start = new URL((await boris.get("/api/plugins/google_calendar/oauth/start")).headers.location as string);
    expect((await alice.get(`/api/plugins/google_calendar/oauth/callback?code=good-code&state=${start.searchParams.get("state")}`)).statusCode).toBe(400);
    expect((await alice.get("/api/plugins/google_calendar/status")).json().connected).toBe(false);
    // Going back to the app after signing in only goes to a page of Whispmind.
    // Browsers read a backslash as "/" and drop tabs: those leave the site too.
    for (const away of ["//evil.example", "/%5Cevil.example", "/%09/evil.example"]) {
      const evil = new URL((await alice.get(`/api/plugins/google_calendar/oauth/start?return=${away}`)).headers.location as string);
      expect((await alice.get(`/api/plugins/google_calendar/oauth/callback?code=good-code&state=${evil.searchParams.get("state")}`)).headers.location).toBe(
        "/?google=connected",
      );
    }

    expect((await boris.get("/api/plugins/accounts")).json().accounts).toEqual([{ pluginId: "google_calendar", name: "Google Agenda", account: "boris@gmail.com" }]);
    expect((await boris.request("DELETE", "/api/plugins/accounts/google_calendar")).statusCode).toBe(200);
    expect(g.revoked).toEqual(["refresh-1"]);
    expect((await boris.get("/api/plugins/google_calendar/calendars")).statusCode).toBe(409);
  });

  it("syncs rows and events both ways", async () => {
    await connect(boris);
    const dentist = await addRow("Dentiste", { start: "2026-11-05T09:30" });
    await addRow("Vacances", { start: "2026-12-20", end: "2026-12-24" });
    await addRow("Sans date", null);
    g.put({ id: "bday", summary: "Anniversaire Léa", start: { date: "2026-11-10" }, end: { date: "2026-11-11" } });

    const created = await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL });
    // What it brings in is somebody else's text: the assistant changes nothing without a look because of it.
    expect(isSynced(app.db, db)).toBe(true);
    expect(created.statusCode, created.body).toBe(200);
    const sync = created.json().sync;
    expect(sync).toMatchObject({
      databaseTitle: "Tâches",
      propertyName: "Échéance",
      calendarName: "Famille",
      ownerName: "Boris",
      mine: true,
      error: null,
      events: 3,
    });

    // Rows with a date became events (in the calendar's time zone, all-day events end the day after)…
    expect(eventNamed("Dentiste")).toMatchObject({
      start: { dateTime: "2026-11-05T09:30:00", timeZone: "Europe/Paris" },
      end: { dateTime: "2026-11-05T10:30:00", timeZone: "Europe/Paris" },
      // The tag keeps its name from Nootion: events already in Google calendars carry it.
      extendedProperties: { private: { nootionRow: dentist } },
      description: `Ouvrir dans Whispmind : http://localhost:3000/page/${dentist}`,
    });
    expect(eventNamed("Vacances")).toMatchObject({ start: { date: "2026-12-20" }, end: { date: "2026-12-25" } });
    // …and events became rows.
    expect(await rows()).toEqual({
      Dentiste: { start: "2026-11-05T09:30", end: null },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Anniversaire Léa": { start: "2026-11-10", end: null },
    });

    // Nothing changed: nothing is written, in Google or in the database.
    const before = g.calls.length;
    const again = await boris.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`);
    expect(again.json().sync).toMatchObject({ error: null, result: { received: 0, sent: 0, failed: 0, problem: null } });
    expect(g.calls.slice(before).filter((c) => !c.startsWith("GET"))).toEqual([]);
    expect((await rows()).Dentiste).toEqual({ start: "2026-11-05T09:30", end: null });

    // Changes in Google: an event moved (with a time zone offset), one deleted, one added.
    g.put({
      id: eventNamed("Dentiste")!.id,
      summary: "Dentiste (Dr Martin)",
      start: { dateTime: "2026-11-06T13:00:00Z" },
      end: { dateTime: "2026-11-06T14:30:00Z" },
    });
    g.remove("bday");
    g.put({ id: "meeting", summary: "Réunion école", start: { dateTime: "2026-11-12T18:00:00+01:00" }, end: { dateTime: "2026-11-12T19:00:00+01:00" } });
    await boris.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`);
    expect(await rows()).toEqual({
      "Dentiste (Dr Martin)": { start: "2026-11-06T14:00", end: "2026-11-06T15:30" },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Réunion école": { start: "2026-11-12T18:00", end: null },
    });
    // The deleted event's row went to the trash.
    const trash = (await boris.get(`/api/workspaces/${team}/trash`)).json();
    expect(JSON.stringify(trash)).toContain("Anniversaire Léa");

    // Changes in Whispmind: a row renamed, a date removed, a row trashed, a new dated row.
    const all = (await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string }[];
    const id = (title: string) => all.find((r) => r.title === title)!.id;
    await boris.patch(`/api/databases/${db}/rows/${id("Vacances")}`, { title: "Vacances au ski" });
    await boris.patch(`/api/databases/${db}/rows/${id("Dentiste (Dr Martin)")}`, { values: { [due]: null } });
    await boris.post(`/api/databases/${db}/rows/delete`, { ids: [id("Réunion école")] });
    await addRow("Courses", { start: "2026-11-07" });
    const res = (await boris.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`)).json().sync;
    expect(res).toMatchObject({ error: null, events: 2 });
    expect(
      live()
        .map((e) => e.summary)
        .sort(),
    ).toEqual(["Courses", "Vacances au ski"]);

    // The events the sync deleted come back from Google as deleted, still tagged with their rows: the row without a
    // date stays, and so does the row restored from the trash, which gets an event again.
    expect((await boris.post(`/api/pages/${id("Réunion école")}/restore`)).statusCode).toBe(200);
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 3, result: { received: 0, sent: 1, failed: 0 } });
    expect(await rows()).toEqual({
      "Dentiste (Dr Martin)": null,
      "Vacances au ski": { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Réunion école": { start: "2026-11-12T18:00", end: null },
      Courses: { start: "2026-11-07", end: null },
    });
    expect(eventNamed("Réunion école")).toMatchObject({ start: { dateTime: "2026-11-12T18:00:00", timeZone: "Europe/Paris" } });

    // Then nothing more to do on either side.
    const n = g.calls.length;
    await boris.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`);
    expect(g.calls.slice(n).filter((c) => !c.startsWith("GET"))).toEqual([]);
    expect(Object.keys(await rows()).sort()).toEqual(["Courses", "Dentiste (Dr Martin)", "Réunion école", "Sans date", "Vacances au ski"]);
    expect(live()).toHaveLength(3);
  });

  it("sets off automations as a connected service's changes: rows of new events, and rows of cancelled events removed, once", async () => {
    await connect(boris);
    // A journal where each automation writes what set it off.
    const journal = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Journal" })).json().database;
    const journalTitle = (journal.properties as { id: string; type: string }[]).find((p) => p.type === "title")!.id;
    const automation = async (trigger: Record<string, unknown>, text: string) => {
      const res = await boris.post(`/api/databases/${db}/automations`, {
        trigger,
        steps: [{ type: "add_row", databaseId: journal.id, values: { [journalTitle]: text } }],
      });
      expect(res.statusCode, res.body).toBe(200);
    };
    await automation({ type: "row_added", from: ["integration"] }, "Ajouté par la synchro : {{row.title}}");
    await automation({ type: "row_added", from: ["person"] }, "Ajouté : {{row.title}}");
    await automation({ type: "row_removed", from: ["integration"] }, "Annulé dans Google : {{row.title}}");
    await automation({ type: "row_removed", from: ["person"] }, "Retiré : {{row.title}}");
    const logged = async () => {
      await app.automations.idle();
      return ((await boris.get(`/api/databases/${journal.id}`)).json().database.rows as { title: string }[]).map((r) => r.title);
    };

    const dentiste = await addRow("Dentiste", { start: "2026-11-05T09:30" });
    g.put({ id: "bday", summary: "Anniversaire Léa", start: { date: "2026-11-10" }, end: { date: "2026-11-11" } });
    const sync = await startSync();
    expect(await logged()).toEqual(["Ajouté : Dentiste", "Ajouté par la synchro : Anniversaire Léa"]);

    // Cancelled in Google: the sync moves its row to the trash, as a connected service's change.
    g.remove("bday");
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 1, failed: 0 } });
    expect((await logged()).slice(2)).toEqual(["Annulé dans Google : Anniversaire Léa"]);

    // Removed in Whispmind: the sync deletes the event, which comes back from Google cancelled and sets nothing off again.
    expect((await boris.post(`/api/databases/${db}/rows/delete`, { ids: [dentiste] })).statusCode).toBe(200);
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 0 });
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 0, sent: 0, failed: 0 } });
    expect(live()).toEqual([]);
    expect((await logged()).slice(2)).toEqual(["Annulé dans Google : Anniversaire Léa", "Retiré : Dentiste"]);
  });

  it("starts over when Google's sync token expires, and shows errors on the sync", async () => {
    await connect(boris);
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    const sync = (await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL })).json().sync;
    // Forget the token: the next run reads everything again without making duplicates.
    const file = `${(app as unknown as { config: { dataDir: string } }).config.dataDir}/plugin-data/google_calendar/syncs.json`;
    const fs = await import("node:fs");
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    saved[sync.id].syncToken = "expired";
    fs.writeFileSync(file, JSON.stringify(saved));
    await boris.patch("/api/admin/plugins/google_calendar", { enabled: true });
    await boris.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`);
    expect(live()).toHaveLength(1);
    expect(Object.keys(await rows())).toEqual(["Dentiste"]);

    // An event deleted in Google while the token was no longer known isn't listed any more: its row goes to the trash.
    const piano = await addRow("Piano", { start: "2026-11-08" });
    await runSync(sync.id);
    expect(live()).toHaveLength(2);
    g.events.delete(eventNamed("Piano")!.id);
    const again = JSON.parse(fs.readFileSync(file, "utf8"));
    again[sync.id].syncToken = "expired";
    fs.writeFileSync(file, JSON.stringify(again));
    await boris.patch("/api/admin/plugins/google_calendar", { enabled: true });
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 1 });
    expect(Object.keys(await rows())).toEqual(["Dentiste"]);
    expect(piano).toBeTruthy();
    expect(JSON.stringify((await boris.get(`/api/workspaces/${team}/trash`)).json())).toContain("Piano");
    expect(live()).toHaveLength(1);

    // Access removed in the Google account: the sync says so, stays, and its owner is asked to connect again.
    g.revoked.push("refresh-1");
    await boris.patch("/api/admin/plugins/google_calendar", { enabled: true });
    const failed = (await boris.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`)).json().sync;
    expect(failed.error).toBe("Le compte Google de Boris n'est plus connecté\u00a0: il faut le reconnecter.");
    expect(failed).toMatchObject({ reconnect: true, mine: true, retryAt: null });
    expect((await boris.get("/api/plugins/google_calendar/status")).json()).toMatchObject({ configured: true, connected: false });
    // Nothing is asked of Google while the account is not connected.
    const quiet = g.calls.length;
    expect((await runSync(sync.id)).reconnect).toBe(true);
    expect(g.calls.length).toBe(quiet);

    // Connected again: the same sync goes on, with what changed meanwhile.
    g.revoked.length = 0;
    await addRow("Coiffeur", { start: "2026-11-09" });
    await connect(boris);
    expect(await runSync(sync.id)).toMatchObject({ error: null, reconnect: false, events: 2 });
    expect(
      live()
        .map((e) => e.summary)
        .sort(),
    ).toEqual(["Coiffeur", "Dentiste"]);

    // A refused OAuth client says nothing about the account: it stays connected, and the error is Google's.
    g.tokenError = { status: 401, error: "invalid_client" };
    g.fail(1, 401);
    const refused = await runSync(sync.id);
    expect(refused).toMatchObject({ error: "Google a répondu\u00a0: invalid_client", reconnect: false });
    expect((await boris.get("/api/plugins/google_calendar/status")).json().connected).toBe(true);
    g.tokenError = null;
    expect((await runSync(sync.id)).error).toBeNull();

    // The calendar deleted in Google, or no longer shared.
    g.gone = true;
    expect((await runSync(sync.id)).error).toBe("Cet agenda Google n'existe plus, ou Boris ne peut plus l'ouvrir.");
    g.gone = false;
    expect((await runSync(sync.id)).error).toBeNull();
  });

  it("reads a long calendar page after page, and writes a row's instant in the calendar's time zone", async () => {
    await connect(boris);
    for (let i = 1; i <= 7; i++) g.put({ id: `e${i}`, summary: `Événement ${i}`, start: { date: `2026-11-0${i}` }, end: { date: `2026-11-0${i + 1}` } });
    g.pageSize = 3;
    // A date written through the API as an instant, with seconds: 08:30 UTC is 09:30 in Paris.
    await addRow("Appel", { start: "2026-11-05T08:30:00Z", end: "2026-11-05T09:00:00.000+00:00" });
    const sync = await startSync();
    expect(sync).toMatchObject({ error: null, events: 8, result: { received: 7, sent: 1, failed: 0, problem: null } });
    expect(g.calls.filter((c) => c === `GET ${EVENTS}`)).toHaveLength(3);
    expect(eventNamed("Appel")).toMatchObject({
      start: { dateTime: "2026-11-05T09:30:00", timeZone: "Europe/Paris" },
      end: { dateTime: "2026-11-05T10:00:00", timeZone: "Europe/Paris" },
    });
    // Changes are read page after page too, and nothing is written twice.
    for (let i = 1; i <= 4; i++) g.put({ id: `e${i}`, summary: `Changé ${i}` });
    const before = g.calls.length;
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 4, sent: 0, failed: 0 } });
    expect(written(before)).toEqual([]);
    expect(Object.keys(await rows()).filter((t) => t.startsWith("Changé"))).toHaveLength(4);
    // The row keeps its date as it was written.
    expect((await rowNamed("Appel"))!.values[due]).toMatchObject({ start: "2026-11-05T08:30:00Z" });
  });

  it("syncs one way only when asked: to Google, or from Google", async () => {
    await connect(boris);
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    g.put({ id: "bday", summary: "Anniversaire Léa", start: { date: "2026-11-10" }, end: { date: "2026-11-11" } });
    expect((await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL, direction: "sideways" })).statusCode).toBe(400);

    // To Google only: rows become events, and the calendar's other events are not imported. The calendar is read
    // once, to find the events an earlier sync made for these rows: they are not made again.
    const old = await addRow("Ancien", { start: "2026-11-03" });
    g.put({ id: "old", summary: "Ancien", start: { date: "2026-11-03" }, end: { date: "2026-11-04" }, extendedProperties: { private: { nootionRow: old } } });
    const out = await startSync({ direction: "export" });
    expect(out).toMatchObject({ direction: "export", error: null, events: 2, result: { received: 0, sent: 1 } });
    expect(written()).toEqual([`POST ${EVENTS}`]);
    expect(Object.keys(await rows()).sort()).toEqual(["Ancien", "Dentiste"]);
    // A change made to the event in Google isn't read; the row's next change is sent.
    g.put({ id: eventNamed("Dentiste")!.id, summary: "Dentiste (changé dans Google)" });
    await runSync(out.id);
    expect(g.calls.filter((c) => c === `GET ${EVENTS}`)).toHaveLength(1);
    expect(Object.keys(await rows()).sort()).toEqual(["Ancien", "Dentiste"]);
    await boris.patch(`/api/databases/${db}/rows/${(await rowNamed("Dentiste"))!.id}`, { title: "Dentiste 10 h", values: { [due]: { start: "2026-11-05T10:00" } } });
    await runSync(out.id);
    expect(eventNamed("Dentiste 10 h")).toMatchObject({ start: { dateTime: "2026-11-05T10:00:00", timeZone: "Europe/Paris" } });
    // The same column and calendar can't be synced twice.
    const twice = await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL, direction: "import" });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().message).toBe("Boris synchronise déjà cette colonne avec cet agenda.");
    expect((await boris.request("DELETE", `/api/plugins/google_calendar/syncs/${out.id}`)).statusCode).toBe(200);

    // From Google only: events become rows, and nothing is ever written in the calendar.
    const before = g.calls.length;
    const read = await startSync({ direction: "import" });
    expect(read).toMatchObject({ direction: "import", error: null, events: 3 });
    expect(Object.keys(await rows()).sort()).toEqual(["Ancien", "Anniversaire Léa", "Dentiste 10 h"]);
    await addRow("Courses", { start: "2026-11-07" });
    await boris.patch(`/api/databases/${db}/rows/${(await rowNamed("Anniversaire Léa"))!.id}`, { title: "Renommé dans Whispmind" });
    await runSync(read.id);
    expect(written(before)).toEqual([]);
    expect(eventNamed("Courses")).toBeUndefined();
    // When the event changes, Google's version replaces the row's, whichever changed last.
    g.put({ id: "bday", summary: "Anniversaire de Léa", start: { date: "2026-11-11" }, end: { date: "2026-11-12" } });
    await runSync(read.id);
    expect((await rows())["Anniversaire de Léa"]).toEqual({ start: "2026-11-11", end: null });
    expect(written(before)).toEqual([]);
    expect((await boris.request("DELETE", `/api/plugins/google_calendar/syncs/${read.id}`)).statusCode).toBe(200);

    // A calendar that can only be read is listed as such, and can only be read.
    g.calendars.push({ id: "feries", summary: "Jours fériés", timeZone: "Europe/Paris", accessRole: "reader" });
    expect((await boris.get("/api/plugins/google_calendar/calendars")).json().calendars.map((c: { name: string; writable: boolean }) => [c.name, c.writable])).toEqual([
      ["Famille", true],
      ["Jours fériés", false],
    ]);
    const refused = await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: "feries" });
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ error: "google_read_only" });
  });

  it("syncs the location and the description with text columns", async () => {
    await connect(boris);
    const place = await textColumn("Lieu");
    const notes = await textColumn("Notes");
    const dentist = (await boris.post(`/api/databases/${db}/rows`, { title: "Dentiste", values: { [due]: { start: "2026-11-05T09:30" }, [place]: "Cabinet  du Dr Martin ", [notes]: "Apporter la carte\r\net l'ordonnance" }, templateId: null })).json().row.id;
    // Google's own editor writes descriptions as HTML.
    g.put({
      id: "meeting",
      summary: "Réunion",
      location: "Salle A",
      description: "Ordre du jour :<br>1. Budget &amp; planning<br><b>2.</b> Divers",
      start: { dateTime: "2026-11-12T18:00:00+01:00" },
      end: { dateTime: "2026-11-12T19:00:00+01:00" },
    });
    // Only text columns, and not the same one twice.
    for (const bad of [{ locationPropertyId: due }, { locationPropertyId: place, descriptionPropertyId: place }]) {
      expect((await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL, ...bad })).statusCode).toBe(400);
    }
    const sync = await startSync({ locationPropertyId: place, descriptionPropertyId: notes });
    expect(sync).toMatchObject({ error: null, locationName: "Lieu", descriptionName: "Notes", events: 2 });
    expect(eventNamed("Dentiste")).toMatchObject({
      location: "Cabinet du Dr Martin",
      description: `Apporter la carte\net l'ordonnance\n\nOuvrir dans Whispmind : http://localhost:3000/page/${dentist}`,
    });
    expect((await rowNamed("Réunion"))!.values).toMatchObject({ [place]: "Salle A", [notes]: "Ordre du jour :\n1. Budget & planning\n2. Divers" });

    // Nothing more to do: the events as Google gives them back are the rows as they are.
    const before = g.calls.length;
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 0, sent: 0, failed: 0 } });
    expect(written(before)).toEqual([]);
    expect((await rowNamed("Dentiste"))!.values[notes]).toBe("Apporter la carte\r\net l'ordonnance");

    // Changed in Google: the row follows, without the link back to it.
    g.put({ id: eventNamed("Dentiste")!.id, location: "Nouveau cabinet", description: `Apporter la radio\n\nOuvrir dans Whispmind : http://localhost:3000/page/${dentist}` });
    await runSync(sync.id);
    expect((await rowNamed("Dentiste"))!.values).toMatchObject({ [place]: "Nouveau cabinet", [notes]: "Apporter la radio" });
    // Changed in Whispmind: the event follows, and keeps its link.
    await boris.patch(`/api/databases/${db}/rows/${dentist}`, { values: { [place]: null, [notes]: "Rien à apporter" } });
    await runSync(sync.id);
    const event = eventNamed("Dentiste")!;
    expect(event.location).toBe("");
    expect(event.description).toBe(`Rien à apporter\n\nOuvrir dans Whispmind : http://localhost:3000/page/${dentist}`);
    let n = g.calls.length;
    await runSync(sync.id);
    expect(written(n)).toEqual([]);

    // A description written in Google's editor: its links keep their address in the row…
    const html = `Visio : <a href="https://meet.example/abc?x=1&amp;y=2">Rejoindre</a><br>Code <b>42</b><br><br><a href="http://localhost:3000/page/${dentist}">http://localhost:3000/page/${dentist}</a>`;
    g.put({ id: event.id, description: html });
    await runSync(sync.id);
    expect((await rowNamed("Dentiste"))!.values[notes]).toBe("Visio : Rejoindre (https://meet.example/abc?x=1&y=2)\nCode 42");
    // …and a new title or date leaves it as Google holds it.
    await boris.patch(`/api/databases/${db}/rows/${dentist}`, { title: "Dentiste (contrôle)", values: { [due]: { start: "2026-11-05T10:00" } } });
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { sent: 1, failed: 0 } });
    expect(g.events.get(event.id)).toMatchObject({ summary: "Dentiste (contrôle)", start: { dateTime: "2026-11-05T10:00:00" }, location: "", description: html });

    // An event moved in Google changes the row's date only: the row's own text stays as written, on several lines and
    // longer than what is sent to Google.
    const long = `${"Une ligne de notes.\n".repeat(500)}Fin`;
    await boris.patch(`/api/databases/${db}/rows/${dentist}`, { values: { [place]: "12 rue des Lilas\n75000 Paris", [notes]: long } });
    await runSync(sync.id);
    expect(g.events.get(event.id)!.location).toBe("12 rue des Lilas 75000 Paris");
    expect(g.events.get(event.id)!.description).toBe(`${long.slice(0, 8000).trim()}\n\nOuvrir dans Whispmind : http://localhost:3000/page/${dentist}`);
    g.put({ id: event.id, start: { dateTime: "2026-11-05T11:00:00+01:00" }, end: { dateTime: "2026-11-05T12:00:00+01:00" } });
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 1, sent: 0, failed: 0 } });
    expect((await rowNamed("Dentiste (contrôle)"))!.values).toMatchObject({
      [due]: { start: "2026-11-05T11:00" },
      [place]: "12 rue des Lilas\n75000 Paris",
      [notes]: long,
    });

    // Both sides changed, other fields: each keeps the other's change.
    await boris.patch(`/api/databases/${db}/rows/${dentist}`, { title: "Dentiste (Dr Martin)" });
    g.put({ id: event.id, location: "Cabinet 2" });
    await runSync(sync.id);
    expect((await rowNamed("Dentiste (Dr Martin)"))!.values[place]).toBe("Cabinet 2");
    expect(g.events.get(event.id)).toMatchObject({ summary: "Dentiste (Dr Martin)", location: "Cabinet 2" });

    // A description written in Google comes whole into the row, up to the column's limit.
    const fromGoogle = `${"Préparer le dossier.\n".repeat(450)}Fin`;
    g.put({ id: event.id, description: fromGoogle });
    await runSync(sync.id);
    expect((await rowNamed("Dentiste (Dr Martin)"))!.values[notes]).toBe(fromGoogle);
    n = g.calls.length;
    await runSync(sync.id);
    expect(written(n)).toEqual([]);
  });

  it("goes on when one event or row can't be synced, says which, and tries it again", async () => {
    await connect(boris);
    const place = await textColumn("Lieu");
    // Two rows can't have the same place.
    expect((await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ propertyIds: [place] }] })).statusCode).toBe(200);
    g.put({ id: "a", summary: "Atelier", location: "Salle A", start: { date: "2026-11-10" }, end: { date: "2026-11-11" } });
    g.put({ id: "b", summary: "Bilan", location: "Salle A", start: { date: "2026-11-11" }, end: { date: "2026-11-12" } });
    g.put({ id: "c", summary: "Conseil", location: "Salle C", start: { date: "2026-11-12" }, end: { date: "2026-11-13" } });
    const sync = await startSync({ locationPropertyId: place });
    // The second one is refused by the database; the third one is still imported.
    expect(sync).toMatchObject({ error: null, events: 2, result: { received: 2, failed: 1 } });
    expect(sync.result.problem).toContain("Bilan");
    expect(Object.keys(await rows()).sort()).toEqual(["Atelier", "Conseil"]);
    // It waits for its turn to be read again (in 2 minutes, then longer each time): another person's "Sync now" leaves
    // it for later, and still counts it.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBeLessThan(300);
    const aliceRun = async () => (await alice.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`)).json().sync;
    let n = g.calls.length;
    const later = await aliceRun();
    expect(later).toMatchObject({ error: null, events: 2, result: { received: 0, failed: 1 } });
    expect(later.result.problem).toContain("Bilan");
    expect(g.calls.slice(n)).not.toContain(`GET ${EVENTS}/b`);
    // Its owner's "Sync now" reads it again on its own, at once. When Google refuses to give it, the sync goes on all
    // the same and it is asked again next time.
    g.fail(1, 403, { reason: "forbidden", match: (c) => c === `GET ${EVENTS}/b` });
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 2, result: { received: 0, failed: 1, problem: "Bilan: Google a répondu\u00a0: forbidden" } });
    // Once it can be imported, it is.
    g.events.get("b")!.location = "Salle B";
    const before = g.calls.length;
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 3, result: { received: 1, failed: 0, problem: null } });
    expect(g.calls.slice(before)).toContain(`GET ${EVENTS}/b`);
    expect(Object.keys(await rows()).sort()).toEqual(["Atelier", "Bilan", "Conseil"]);

    // Google refuses the change of one event: the other rows are sent, and that one again next time.
    const ids = Object.fromEntries(await Promise.all(["Atelier", "Conseil"].map(async (t) => [t, (await rowNamed(t))!.id])));
    await boris.patch(`/api/databases/${db}/rows/${ids.Atelier}`, { title: "Atelier bois" });
    await boris.patch(`/api/databases/${db}/rows/${ids.Conseil}`, { title: "Conseil d'école" });
    g.fail(1, 403, { reason: "forbiddenForNonOrganizer", match: (c) => c === `PATCH ${EVENTS}/a` });
    const partly = await runSync(sync.id);
    expect(partly).toMatchObject({ error: null, result: { sent: 1, failed: 1 } });
    expect(partly.result.problem).toBe("Atelier bois: Google a répondu\u00a0: forbiddenForNonOrganizer");
    expect(g.events.get("c")!.summary).toBe("Conseil d'école");
    expect(g.events.get("a")!.summary).toBe("Atelier");
    // Another person's "Sync now" doesn't send it again before its turn…
    n = g.calls.length;
    expect(await aliceRun()).toMatchObject({ error: null, result: { sent: 0, failed: 1, problem: partly.result.problem } });
    expect(written(n)).toEqual([]);
    // …unless the row changes again…
    g.fail(1, 403, { reason: "forbiddenForNonOrganizer", match: (c) => c === `PATCH ${EVENTS}/a` });
    await boris.patch(`/api/databases/${db}/rows/${ids.Atelier}`, { title: "Atelier en bois" });
    expect(await aliceRun()).toMatchObject({ error: null, result: { sent: 0, failed: 1 } });
    expect(written(n)).toEqual([`PATCH ${EVENTS}/a`]);
    // …and its owner's sends it at once.
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { sent: 1, failed: 0, problem: null } });
    expect(g.events.get("a")!.summary).toBe("Atelier en bois");
  });

  it("reads events whose import failed again later and later, a few in one sync", async () => {
    await connect(boris);
    const place = await textColumn("Lieu");
    expect((await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ propertyIds: [place] }] })).statusCode).toBe(200);
    // 26 events in the same room: the first one is imported, the database refuses the others.
    for (let i = 1; i <= 26; i++) g.put({ id: `e${i}`, summary: `Cours ${i}`, location: "Salle A", start: { date: "2026-11-10" }, end: { date: "2026-11-11" } });
    const sync = await startSync({ locationPropertyId: place });
    expect(sync).toMatchObject({ error: null, events: 1, result: { received: 1, failed: 25 } });
    const file = `${(app as unknown as { config: { dataDir: string } }).config.dataDir}/plugin-data/google_calendar/syncs.json`;
    const fs = await import("node:fs");
    const retry = () => JSON.parse(fs.readFileSync(file, "utf8"))[sync.id].retry as { id: string; failures: number; nextAt: number }[];
    expect(retry()).toHaveLength(25);
    for (const r of retry()) {
      expect(r.failures).toBe(1);
      expect(r.nextAt - Date.now()).toBeGreaterThan(60_000);
      expect(r.nextAt - Date.now()).toBeLessThanOrEqual(2 * 60_000);
    }
    // Its owner's "Sync now" reads them again at once, 20 at most; each one that fails again waits twice as long.
    const reads = (from: number) => g.calls.slice(from).filter((c) => /^GET .*\/events\/e\d+$/.test(c)).length;
    let n = g.calls.length;
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 0, failed: 25 } });
    expect(reads(n)).toBe(20);
    const twice = retry().filter((r) => r.failures === 2);
    expect(twice).toHaveLength(20);
    for (const r of twice) expect(r.nextAt - Date.now()).toBeGreaterThan(3 * 60_000);
    // The next time, those that waited longest come first.
    n = g.calls.length;
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { failed: 25 } });
    expect(reads(n)).toBe(20);
    expect(retry().filter((r) => r.failures === 1)).toHaveLength(0);
  });

  it("tries again when Google is busy or limits the rate, then waits longer, and never makes an event twice", async () => {
    await connect(boris);
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    // Busy twice while listing, rate limited twice while creating: the sync still goes through.
    g.fail(2, 503, { match: (c) => c === `GET ${EVENTS}` });
    g.fail(2, 403, { reason: "rateLimitExceeded", match: (c) => c === `POST ${EVENTS}` });
    const sync = await startSync();
    expect(sync).toMatchObject({ error: null, events: 1, retryAt: null });
    expect(g.calls.filter((c) => c === `GET ${EVENTS}`)).toHaveLength(3);
    expect(g.calls.filter((c) => c === `POST ${EVENTS}`)).toHaveLength(3);
    expect(live()).toHaveLength(1);

    // The answer to a creation is lost: asked again, Google says the event is there, and it is not made twice.
    const piano = await addRow("Piano", { start: "2026-11-08" });
    g.drop((c) => c === `POST ${EVENTS}`);
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 2 });
    expect(live().map((e) => e.summary).sort()).toEqual(["Dentiste", "Piano"]);
    expect(eventNamed("Piano")!.id).toBe(eventIdFor(piano, due));
    expect(eventNamed("Piano")!.id).toMatch(/^[0-9a-f]{40}$/);
    // Deleted in Google, its row goes to the trash; restored, the row gets the same event back.
    g.remove(eventNamed("Piano")!.id);
    await runSync(sync.id);
    expect(Object.keys(await rows())).toEqual(["Dentiste"]);
    expect((await boris.post(`/api/pages/${piano}/restore`)).statusCode).toBe(200);
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 2 });
    expect(live().map((e) => e.id)).toContain(eventIdFor(piano, due));
    expect(live()).toHaveLength(2);

    // Google keeps limiting the rate: after a few tries the sync stops, says so, and is left alone for a while.
    g.fail(100, 429);
    const before = g.calls.length;
    const limited = await runSync(sync.id);
    expect(limited.error).toBe("Google limite les demandes pour l'instant\u00a0: la synchronisation reprendra d'elle-même plus tard.");
    expect(g.calls.length - before).toBe(4);
    expect(Date.parse(limited.retryAt) - Date.now()).toBeGreaterThan(60_000);
    expect(limited.lastTry > limited.lastSync).toBe(true);
    // Meanwhile, someone else who can see the database can't make it ask Google again; its owner can (below).
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBeLessThan(300);
    const quiet = g.calls.length;
    expect((await alice.post(`/api/plugins/google_calendar/syncs/${sync.id}/run`)).json().sync).toMatchObject({ mine: false, retryAt: limited.retryAt });
    expect(g.calls.length).toBe(quiet);
    // Google says how long to wait: when that is long, it isn't asked again right away.
    g.calm();
    g.fail(100, 503, { retryAfter: "1800" });
    const at = g.calls.length;
    const asked = await runSync(sync.id);
    expect(g.calls.length - at).toBe(1);
    expect(Date.parse(asked.retryAt) - Date.now()).toBeGreaterThan(25 * 60_000);
  });

  it("writes its texts in every language, and reads dates, descriptions and waits as said", () => {
    for (const texts of [SERVER_TEXTS, CLIENT_TEXTS] as Record<string, Record<string, string>>[]) {
      expect(Object.keys(texts).sort()).toEqual(["ar", "de", "en", "es", "fr", "it", "tr"]);
      for (const lang of Object.keys(texts)) {
        expect(Object.keys(texts[lang]!).sort(), lang).toEqual(Object.keys(texts.en!).sort());
        for (const [key, text] of Object.entries(texts[lang]!)) {
          // The same values to fill in, in every language.
          expect((text.match(/\{\w+\}/g) ?? []).sort(), `${lang}.${key}`).toEqual((texts.en![key]!.match(/\{\w+\}/g) ?? []).sort());
        }
      }
    }
    // From right to left each name stands by itself, or two Latin ones would turn round and the arrow point the other way.
    expect(CLIENT_TEXTS.ar.synced).toBe("\u2068{database}\u2069 {arrow} \u2068{calendar}\u2069");
    expect(localTime("2026-11-05", "Europe/Paris")).toBe("2026-11-05");
    expect(localTime("2026-11-05T09:30", "Europe/Paris")).toBe("2026-11-05T09:30");
    expect(localTime("2026-11-05T09:30:45", "Europe/Paris")).toBe("2026-11-05T09:30");
    expect(localTime("2026-11-05T23:30:00Z", "Europe/Paris")).toBe("2026-11-06T00:30");
    expect(localTime("2026-07-01T09:30:00-04:00", "Europe/Paris")).toBe("2026-07-01T15:30");
    // An all-day event keeps its days whatever the time zone; a timed one is told in the calendar's.
    for (const tz of ["Pacific/Auckland", "America/Los_Angeles", "UTC"]) {
      expect(eventState({ summary: "Férié", start: { date: "2026-11-01" }, end: { date: "2026-11-03" } }, tz)).toEqual({ title: "Férié", start: "2026-11-01", end: "2026-11-02" });
    }
    expect(eventState({ summary: "Tard", start: { dateTime: "2026-11-01T23:30:00Z" }, end: { dateTime: "2026-11-02T01:00:00Z" } }, "Pacific/Auckland")).toEqual({
      title: "Tard",
      start: "2026-11-02T12:30",
      end: "2026-11-02T14:00",
    });
    // Written without an offset, a time is a wall-clock time in the event's own time zone (the calendar's, if none).
    expect(eventState({ summary: "Ici", start: { dateTime: "2026-11-05T09:30:00", timeZone: "Europe/Paris" } }, "Europe/Paris")!.start).toBe("2026-11-05T09:30");
    expect(eventState({ summary: "Ici", start: { dateTime: "2026-11-05T09:30:00" } }, "Europe/Paris")!.start).toBe("2026-11-05T09:30");
    expect(eventState({ summary: "Là-bas", start: { dateTime: "2026-07-01T09:30:00", timeZone: "America/New_York" } }, "Europe/Paris")!.start).toBe("2026-07-01T15:30");
    expect(eventState({ summary: "x".repeat(600), start: { date: "2026-11-01" } }, "UTC")!.title).toHaveLength(500);
    expect(plainText("<p>Un</p><p>Deux &lt;3</p><ul><li>a</li><li>b &#233;</li></ul>")).toBe("Un\nDeux <3\na\nb é");
    // A text that only looks like HTML is kept as written.
    expect(plainText("si x<y et y>z, alors &amp; reste")).toBe("si x<y et y>z, alors &amp; reste");
    expect(plainText("  a  \n\n\n\nb\n")).toBe("a\n\nb");
    // A link keeps its address, unless its text already shows it; other addresses than web and mail ones are dropped.
    expect(
      plainText(
        `<a href="https://a.example/?x=1&amp;y=2">Lien</a> · <a target="_blank" href='https://b.example'>https://b.example</a> · <a href="mailto:lea@example.org">lea@example.org</a> · <a href="javascript:alert(1)">Clic</a> · <a href="https://c.example"><b>Gras</b></a>`,
      ),
    ).toBe("Lien (https://a.example/?x=1&y=2) · https://b.example · lea@example.org · Clic · Gras (https://c.example)");
    expect(retryAfterMs("120", 0)).toBe(120_000);
    expect(retryAfterMs("Wed, 21 Oct 2026 07:28:30 GMT", Date.parse("2026-10-21T07:28:00Z"))).toBe(30_000);
    expect(retryAfterMs(undefined, 0)).toBeNull();
    expect(retryAfterMs("bientôt", 0)).toBeNull();
  });

  it("only shows a sync to people who can see the database, and only its owner stops it", async () => {
    await connect(boris);
    const sync = (await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: due, calendarId: CAL })).json().sync;
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get(`/api/plugins/google_calendar/syncs/${sync.id}`)).statusCode).toBe(404);
    expect((await alice.request("DELETE", `/api/plugins/google_calendar/syncs/${sync.id}`)).statusCode).toBe(403);
    // A column that isn't a date is refused.
    const title = (await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;
    expect((await boris.post("/api/plugins/google_calendar/syncs", { databaseId: db, propertyId: title, calendarId: CAL })).statusCode).toBe(400);
    expect((await boris.request("DELETE", `/api/plugins/google_calendar/syncs/${sync.id}`)).statusCode).toBe(200);
    expect((await boris.get(`/api/plugins/google_calendar/syncs/${sync.id}`)).statusCode).toBe(404);
  });

  it("lets each person use their own OAuth client when the administrator hasn't set one", async () => {
    await boris.patch("/api/admin/plugins/google_calendar", { enabled: true });
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get("/api/plugins/google_calendar/status")).json()).toMatchObject({
      configured: false,
      ownClientAllowed: true,
      redirectUri: "http://localhost:3000/api/plugins/google_calendar/oauth/callback",
    });
    expect((await alice.put("/api/plugins/google_calendar/own-client", { clientId: "client-id", clientSecret: "" })).statusCode).toBe(400);
    expect((await alice.put("/api/plugins/google_calendar/own-client", { clientId: "client-id", clientSecret: "client-secret" })).statusCode).toBe(200);
    expect((await alice.get("/api/plugins/google_calendar/status")).json()).toMatchObject({ configured: true, connected: false, ownClientId: "client-id" });
    // Hers only: Boris still has none.
    expect((await boris.get("/api/plugins/google_calendar/status")).json().configured).toBe(false);

    const start = new URL((await alice.get("/api/plugins/google_calendar/oauth/start")).headers.location as string);
    expect(start.searchParams.get("client_id")).toBe("client-id");
    await alice.get(`/api/plugins/google_calendar/oauth/callback?code=good-code&state=${start.searchParams.get("state")}`);
    expect((await alice.get("/api/plugins/google_calendar/status")).json()).toMatchObject({ connected: true, email: "boris@gmail.com" });
    expect((await alice.get("/api/plugins/google_calendar/calendars")).json().calendars).toHaveLength(1);
    const stored = app.db.$client.prepare("select value from plugin_user_data where plugin_id = 'google_calendar'").all() as { value: string }[];
    expect(JSON.stringify(stored)).not.toContain("client-secret");

    // Disconnecting keeps her client; forgetting it removes everything.
    await alice.delete("/api/plugins/google_calendar/account");
    expect((await alice.get("/api/plugins/google_calendar/status")).json()).toMatchObject({ configured: true, connected: false });
    await alice.delete("/api/plugins/google_calendar/own-client");
    expect((await alice.get("/api/plugins/google_calendar/status")).json()).toMatchObject({ configured: false, ownClientId: null });

    // Once the administrator sets a client, everyone uses it and nobody can set their own.
    await boris.patch("/api/admin/plugins/google_calendar", { values: { clientId: "client-id", clientSecret: "client-secret" } });
    expect((await alice.put("/api/plugins/google_calendar/own-client", { clientId: "other", clientSecret: "x" })).statusCode).toBe(400);
    expect((await alice.get("/api/plugins/google_calendar/status")).json()).toMatchObject({ configured: true, ownClientAllowed: false });
  });
});

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { isSynced } from "../src/ai-outside.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { startCalDav, startIcs, type CalServer, type IcsServer } from "./caldav-fake.js";
// @ts-expect-error: the plugin is plain JavaScript
import { TEXTS as SERVER_TEXTS, cleanFeedUrl, eventState, feedKey, localTime, masterEvent, masterEvents, parseMultistatus, tzidOf, updateEvent, xmlText, zonedToUtc } from "../plugins/caldav/server.js";
// @ts-expect-error: the plugin is plain JavaScript
import { TEXTS as CLIENT_TEXTS } from "../plugins/caldav/client.js";

let app: FastifyInstance;
let cal: CalServer;
let boris: Client;
let db: string;
let due: string;
let team: string;
const TZ = "Europe/Paris";

beforeEach(async () => {
  cal = await startCalDav();
  app = await makeApp();
  boris = await setupAdmin(app);
  team = (await boris.post("/api/workspaces", { name: "Maison" })).json().workspace.id;
  const database = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Tâches" })).json().database;
  db = database.id;
  due = (await boris.post(`/api/databases/${db}/properties`, { name: "Échéance", type: "date", config: {} })).json().property.id;
}, 30000);

afterEach(async () => {
  await app.close();
  await cal.close();
});

/** The administrator sets the server for everyone, then Boris connects his account. */
async function connect(c: Client = boris) {
  await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { url: cal.url } });
  const res = await c.post("/api/plugins/caldav/account", { username: cal.username, password: cal.password });
  expect(res.statusCode, res.body).toBe(200);
}

const ics = (uid: string, lines: string[]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Test//EN",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTAMP:20261101T080000Z",
    ...lines,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");

const addRow = async (title: string, date: { start: string; end?: string } | null) =>
  (await boris.post(`/api/databases/${db}/rows`, { title, values: date ? { [due]: date } : {}, templateId: null })).json().row.id as string;
const rows = async () =>
  Object.fromEntries(
    ((await boris.get(`/api/databases/${db}`)).json().database.rows as { title: string; values: Record<string, unknown> }[]).map((r) => {
      const v = r.values[due] as { start: string; end?: string | null } | null;
      return [r.title, v ? { start: v.start, end: v.end ?? null } : null];
    }),
  );
/** The calendar's events, by title: their dates as Whispmind would store them. */
const events = async () =>
  Object.fromEntries(
    (await cal.events()).map(({ ics }) => {
      const e = masterEvent(ics);
      const s = eventState(e, TZ);
      return [s.title, { start: s.start, end: s.end }];
    }),
  );
const rawEvent = async (title: string) => (await cal.events()).find((e) => masterEvent(e.ics).summary === title)?.ics ?? "";
const writes = (from: number) => cal.calls.slice(from).filter((c) => !/^(GET|PROPFIND|REPORT) /.test(c));
const runSync = async (id: string) => (await boris.post(`/api/plugins/caldav/syncs/${id}/run`)).json().sync;
const idOf = async (title: string) =>
  ((await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string }[]).find((r) => r.title === title)!.id;

describe("caldav plugin", () => {
  it("connects each person's account and lists the calendars where events can be written", async () => {
    await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { url: cal.url } });
    expect((await boris.get("/api/plugins/caldav/status")).json()).toMatchObject({ connected: false, fixedUrl: `${cal.url}/` });
    // Malformed escapes never become server errors: the router refuses "%ZZ" itself, and "%25ZZ", which reaches the
    // plugin as "%ZZ", matches no route of the plugin.
    expect((await boris.get("/api/plugins/caldav/%ZZ")).statusCode).toBe(400);
    expect((await boris.get("/api/plugins/caldav/%25ZZ")).statusCode).toBe(404);
    // A wrong password is refused.
    const bad = await boris.post("/api/plugins/caldav/account", { username: cal.username, password: "nope" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().message).toBe("Le serveur a refusé ce nom d'utilisateur ou ce mot de passe.");

    await connect();
    expect((await boris.get("/api/plugins/caldav/status")).json()).toMatchObject({ connected: true, account: `boris · ${new URL(cal.url).host}` });
    const stored = app.db.$client.prepare("select value from plugin_user_data where plugin_id = 'caldav'").all() as { value: string }[];
    expect(stored[0]!.value).not.toContain(cal.password);
    // The task list isn't offered.
    expect((await boris.get("/api/plugins/caldav/calendars")).json().calendars).toEqual([
      { id: cal.calendarUrl, name: "Famille", color: "#7986cb", timeZone: null },
    ]);

    expect((await boris.get("/api/plugins/accounts")).json().accounts).toEqual([
      { pluginId: "caldav", name: "Agenda CalDAV", account: `boris · ${new URL(cal.url).host}` },
    ]);
    expect((await boris.request("DELETE", "/api/plugins/accounts/caldav")).statusCode).toBe(200);
    expect((await boris.get("/api/plugins/caldav/calendars")).statusCode).toBe(409);
  });

  it("refuses addresses of the local network that people type, unless the administrator allows them", async () => {
    await boris.patch("/api/admin/plugins/caldav", { enabled: true });
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const typed = { url: cal.url, username: cal.username, password: cal.password };
    const refused = await alice.post("/api/plugins/caldav/account", typed);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("caldav_private");
    expect((await alice.post("/api/plugins/caldav/account", { ...typed, url: "ftp://example.org" })).statusCode).toBe(400);

    await boris.patch("/api/admin/plugins/caldav", { values: { allowPrivate: true } });
    // The address of the server's root is enough: the calendars are found from there.
    const ok = await alice.post("/api/plugins/caldav/account", typed);
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await alice.get("/api/plugins/caldav/calendars")).json().calendars.map((c: { name: string }) => c.name)).toEqual(["Famille"]);
  });

  it("syncs rows and events both ways", async () => {
    await connect();
    const dentist = await addRow("Dentiste", { start: "2026-11-05T09:30" });
    await addRow("Vacances", { start: "2026-12-20", end: "2026-12-24" });
    await addRow("Sans date", null);
    await cal.put("bday.ics", ics("bday", ["SUMMARY:Anniversaire Léa", "DTSTART;VALUE=DATE:20261110", "DTEND;VALUE=DATE:20261111"]));
    // A repeating event, in another time zone, with a changed occurrence: one row, at its first date.
    await cal.put(
      "yoga.ics",
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "BEGIN:VEVENT",
        "UID:yoga",
        "DTSTAMP:20261101T080000Z",
        "SUMMARY:Yoga\\, salle 2",
        "DTSTART;TZID=America/New_York:20261103T120000",
        "DURATION:PT1H30M",
        "RRULE:FREQ=WEEKLY",
        "END:VEVENT",
        "BEGIN:VEVENT",
        "UID:yoga",
        "DTSTAMP:20261101T080000Z",
        "RECURRENCE-ID;TZID=America/New_York:20261110T120000",
        "SUMMARY:Yoga (annulé)",
        "DTSTART;TZID=America/New_York:20261110T130000",
        "DTEND;TZID=America/New_York:20261110T140000",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
    );

    const created = await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ });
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
      events: 4,
    });

    // Rows with a date became events (times in UTC, all-day events end the day after)…
    const raw = await rawEvent("Dentiste");
    expect(raw).toContain("DTSTART:20261105T083000Z");
    expect(raw).toContain("DTEND:20261105T093000Z");
    // The row tag keeps its name from Nootion: events already in calendars carry it.
    expect(raw).toContain(`X-NOOTION-ROW:${dentist}`);
    expect(raw.replace(/\r\n /g, "")).toContain(`DESCRIPTION:Ouvrir dans Whispmind : http://localhost:3000/page/${dentist}`);
    expect(await rawEvent("Vacances")).toContain("DTEND;VALUE=DATE:20261225");
    // …and events became rows.
    expect(await rows()).toEqual({
      Dentiste: { start: "2026-11-05T09:30", end: null },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Anniversaire Léa": { start: "2026-11-10", end: null },
      "Yoga, salle 2": { start: "2026-11-03T18:00", end: "2026-11-03T19:30" },
    });

    // Nothing changed: nothing is written, and the events aren't even listed again.
    const before = cal.calls.length;
    const again = await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(again.json().sync.error).toBeNull();
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(writes(before)).toEqual([]);
    expect(cal.calls.slice(before).filter((c) => c.startsWith("REPORT"))).toEqual([]);

    // Changes in the calendar: an event moved (in UTC) and renamed, keeping its alarm; one deleted; one added.
    const dentistFile = (await cal.events()).find((e) => masterEvent(e.ics).summary === "Dentiste")!.name;
    await cal.put(
      dentistFile,
      ics(masterEvent(raw).uid, [
        "SUMMARY:Dentiste (Dr Martin)",
        "LAST-MODIFIED:20261102T080000Z",
        "DTSTART:20261106T130000Z",
        "DTEND:20261106T143000Z",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        "DESCRIPTION:Rappel",
        "TRIGGER:-PT15M",
        "END:VALARM",
      ]),
    );
    await cal.remove("bday.ics");
    await cal.put(
      "meeting.ics",
      ics("meeting", ["SUMMARY:Réunion école", "DTSTART;TZID=Europe/Paris:20261112T180000", "DTEND;TZID=Europe/Paris:20261112T190000"]),
    );
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(await rows()).toEqual({
      "Dentiste (Dr Martin)": { start: "2026-11-06T14:00", end: "2026-11-06T15:30" },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      "Sans date": null,
      "Yoga, salle 2": { start: "2026-11-03T18:00", end: "2026-11-03T19:30" },
      "Réunion école": { start: "2026-11-12T18:00", end: null },
    });
    // The deleted event's row went to the trash.
    expect(JSON.stringify((await boris.get(`/api/workspaces/${team}/trash`)).json())).toContain("Anniversaire Léa");

    // Changes in Whispmind: a row renamed and moved, a date removed, a row trashed, a new dated row.
    const all = (await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string }[];
    const id = (title: string) => all.find((r) => r.title === title)!.id;
    await boris.patch(`/api/databases/${db}/rows/${id("Dentiste (Dr Martin)")}`, {
      title: "Dentiste; contrôle",
      values: { [due]: { start: "2026-11-09T10:00", end: "2026-11-09T10:45" } },
    });
    await boris.patch(`/api/databases/${db}/rows/${id("Vacances")}`, { values: { [due]: null } });
    await boris.post(`/api/databases/${db}/rows/delete`, { ids: [id("Réunion école")] });
    await addRow("Courses", { start: "2026-11-07" });
    const res = (await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`)).json().sync;
    expect(res).toMatchObject({ error: null, events: 3 });
    expect(await events()).toEqual({
      "Dentiste; contrôle": { start: "2026-11-09T10:00", end: "2026-11-09T10:45" },
      "Yoga, salle 2": { start: "2026-11-03T18:00", end: "2026-11-03T19:30" },
      Courses: { start: "2026-11-07", end: null },
    });
    // The changed event kept what the other app put in it, and its address.
    const changed = await rawEvent("Dentiste; contrôle");
    expect(changed).toContain("SUMMARY:Dentiste\\; contrôle");
    expect(changed).toContain("BEGIN:VALARM");
    expect(changed).toContain("TRIGGER:-PT15M");
    expect(changed).toContain("SEQUENCE:1");
    expect((await cal.events()).some((e) => e.name === dentistFile)).toBe(true);

    // Then nothing more to do on either side.
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    const n = cal.calls.length;
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(writes(n)).toEqual([]);
    expect(Object.keys(await rows()).sort()).toEqual(["Courses", "Dentiste; contrôle", "Sans date", "Vacances", "Yoga, salle 2"]);
  });

  it("lets the latest change win when both sides changed", async () => {
    await connect();
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    const sync = (await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ })).json().sync;
    const file = (await cal.events())[0]!;
    const uid = masterEvent(file.ics).uid;
    // Changed in the calendar long ago (by its LAST-MODIFIED), then in Whispmind: Whispmind's change wins.
    await cal.put(file.name, ics(uid, ["SUMMARY:Ancien", "LAST-MODIFIED:20200101T000000Z", "DTSTART:20261105T083000Z"]));
    const rowId = (await boris.get(`/api/databases/${db}`)).json().database.rows[0].id;
    await boris.patch(`/api/databases/${db}/rows/${rowId}`, { title: "Récent" });
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(Object.keys(await events())).toEqual(["Récent"]);
    expect(Object.keys(await rows())).toEqual(["Récent"]);
    // Changed in Whispmind, then in the calendar later on: the calendar's change wins.
    await boris.patch(`/api/databases/${db}/rows/${rowId}`, { title: "Whispmind" });
    await cal.put(file.name, ics(uid, ["SUMMARY:Agenda", "LAST-MODIFIED:20991231T000000Z", "DTSTART:20261105T083000Z"]));
    await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`);
    expect(Object.keys(await rows())).toEqual(["Agenda"]);
    expect(Object.keys(await events())).toEqual(["Agenda"]);
  });

  it("goes on when one row can't be written, says which, and tries it again", async () => {
    await connect();
    await addRow("Atelier", { start: "2026-11-10" });
    await addRow("Bilan", { start: "2026-11-11" });
    // A date written through the API as an instant, with seconds: 08:30 UTC is 09:30 in Paris.
    await addRow("Appel", { start: "2026-11-05T08:30:00Z", end: "2026-11-05T09:00:00.000+00:00" });
    const sync = (await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ })).json().sync;
    expect(sync).toMatchObject({ error: null, events: 3, result: { received: 0, sent: 3, failed: 0, problem: null } });
    const call = await rawEvent("Appel");
    expect(call).toContain("DTSTART:20261105T083000Z");
    expect(call).toContain("DTEND:20261105T090000Z");
    // Nothing more to do: the row keeps its date as it was written.
    let n = cal.calls.length;
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { received: 0, sent: 0, failed: 0 } });
    expect(writes(n)).toEqual([]);

    // The server refuses the change of one event: the other rows are written, and that one again next time. A 403
    // on one event isn't a refused login.
    const atelier = (await cal.events()).find((e) => masterEvent(e.ics).summary === "Atelier")!.name;
    await boris.patch(`/api/databases/${db}/rows/${await idOf("Atelier")}`, { title: "Atelier bois" });
    await boris.patch(`/api/databases/${db}/rows/${await idOf("Bilan")}`, { title: "Bilan annuel" });
    cal.refuse(1, 403, (c) => c === `PUT /boris/famille/${atelier}`);
    const partly = await runSync(sync.id);
    expect(partly).toMatchObject({ error: null, reconnect: false, result: { sent: 1, failed: 1 } });
    expect(partly.result.problem).toBe("Atelier bois: Le serveur CalDAV a refusé la demande (403).");
    expect(Object.keys(await events()).sort()).toEqual(["Appel", "Atelier", "Bilan annuel"]);
    expect(await runSync(sync.id)).toMatchObject({ error: null, result: { sent: 1, failed: 0, problem: null } });
    expect(Object.keys(await events()).sort()).toEqual(["Appel", "Atelier bois", "Bilan annuel"]);
    n = cal.calls.length;
    await runSync(sync.id);
    await runSync(sync.id);
    expect(writes(n)).toEqual([]);

    // An event changed in the calendar that can't be brought into its row (the row is locked) is read again; deleted
    // meanwhile, it still sends its row to the trash.
    const bilan = await idOf("Bilan annuel");
    const bilanFile = (await cal.events()).find((e) => masterEvent(e.ics).summary === "Bilan annuel")!.name;
    expect((await boris.patch(`/api/pages/${bilan}`, { locked: true })).statusCode).toBe(200);
    await cal.put(bilanFile, ics("bilan", ["SUMMARY:Bilan reporté", "DTSTART;VALUE=DATE:20261112"]));
    const refused = await runSync(sync.id);
    expect(refused).toMatchObject({ error: null, result: { received: 0, failed: 1 } });
    expect(refused.result.problem).toContain("Bilan reporté");
    await cal.remove(bilanFile);
    expect((await boris.patch(`/api/pages/${bilan}`, { locked: false })).statusCode).toBe(200);
    expect(await runSync(sync.id)).toMatchObject({ error: null, events: 2, result: { received: 1, failed: 0 } });
    expect(Object.keys(await rows()).sort()).toEqual(["Appel", "Atelier bois"]);
    expect(JSON.stringify((await boris.get(`/api/workspaces/${team}/trash`)).json())).toContain("Bilan annuel");
  });

  it("tries a refused login again later and later, and goes on with every sync of the account once one signs in", async () => {
    await connect();
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    const first = (await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ })).json().sync;
    // Another database, synced with the same account.
    const other = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Rendez-vous" })).json().database.id;
    const when = (await boris.post(`/api/databases/${other}/properties`, { name: "Quand", type: "date", config: {} })).json().property.id;
    const second = (await boris.post("/api/plugins/caldav/syncs", { databaseId: other, propertyId: when, calendarId: cal.calendarUrl, timeZone: TZ })).json().sync;
    expect([first.error, second.error]).toEqual([null, null]);

    // The server refuses the login for a while: scheduled syncs wait 15 minutes before signing in again, then longer.
    cal.setPassword("down");
    for (const id of [first.id, second.id]) {
      const refused = await runSync(id);
      expect(refused).toMatchObject({ reconnect: true });
      const wait = Date.parse(refused.retryAt) - Date.now();
      expect(wait).toBeGreaterThan(14 * 60_000);
      expect(wait).toBeLessThanOrEqual(15 * 60_000);
    }
    expect(Date.parse((await runSync(first.id)).retryAt) - Date.now()).toBeGreaterThan(59 * 60_000);

    // It accepts the login again: once one sync signs in, the account's other syncs no longer wait.
    cal.setPassword(cal.password);
    expect(await runSync(first.id)).toMatchObject({ error: null, reconnect: false, retryAt: null });
    expect((await boris.get(`/api/plugins/caldav/syncs/${second.id}`)).json().sync).toMatchObject({ error: null, reconnect: false, retryAt: null });

    // A 403 on its calendar (no longer shared…) is about that calendar, not the account: another sync signing in
    // doesn't make it try again sooner.
    cal.refuse(1, 403, (c) => c === "PROPFIND /boris/famille/");
    expect(await runSync(second.id)).toMatchObject({ reconnect: true });
    expect(await runSync(first.id)).toMatchObject({ error: null });
    const waiting = (await boris.get(`/api/plugins/caldav/syncs/${second.id}`)).json().sync;
    expect(waiting.reconnect).toBe(true);
    expect(Date.parse(waiting.retryAt) - Date.now()).toBeGreaterThan(14 * 60_000);
  });

  it("shows errors on the sync, only shows it to people who can see the database, and only its owner stops it", async () => {
    await connect();
    await addRow("Dentiste", { start: "2026-11-05T09:30" });
    const title = (await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;
    const body = { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ };
    // A column that isn't a date, an unknown time zone, a calendar that isn't one of the account's are refused.
    expect((await boris.post("/api/plugins/caldav/syncs", { ...body, propertyId: title })).statusCode).toBe(400);
    expect((await boris.post("/api/plugins/caldav/syncs", { ...body, timeZone: "Mars/Olympus" })).statusCode).toBe(400);
    expect((await boris.post("/api/plugins/caldav/syncs", { ...body, calendarId: "http://169.254.169.254/latest/" })).statusCode).toBe(404);
    const sync = (await boris.post("/api/plugins/caldav/syncs", body)).json().sync;

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get(`/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(404);
    expect((await alice.request("DELETE", `/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(403);

    // The password changed on the server: the sync says so, and its owner is asked to connect again.
    cal.setPassword("changed");
    const failed = (await boris.post(`/api/plugins/caldav/syncs/${sync.id}/run`)).json().sync;
    expect(failed.error).toBe("Le serveur CalDAV refuse la connexion de Boris\u00a0: il faut reconnecter le compte.");
    expect(failed).toMatchObject({ reconnect: true, mine: true });
    // The form to connect again knows the server and the user name (never the password).
    const status = (await boris.get("/api/plugins/caldav/status")).json();
    expect(status).toMatchObject({ connected: true, serverUrl: `${cal.url}/`, username: cal.username });
    expect(JSON.stringify(status)).not.toContain(cal.password);
    // Alice, who can see the database, can't make it sign in again with the refused password; its owner can.
    expect((await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBeLessThan(300);
    const quiet = cal.calls.length;
    expect((await alice.post(`/api/plugins/caldav/syncs/${sync.id}/run`)).json().sync).toMatchObject({ reconnect: true, mine: false, error: failed.error });
    expect(cal.calls.length).toBe(quiet);
    expect(await runSync(sync.id)).toMatchObject({ reconnect: true, mine: true });
    expect(cal.calls.slice(quiet).some((c) => c.startsWith("PROPFIND"))).toBe(true);
    // Connected again with the new password: the same sync goes on.
    await addRow("Coiffeur", { start: "2026-11-09" });
    expect((await boris.post("/api/plugins/caldav/account", { username: cal.username, password: "changed" })).statusCode).toBe(200);
    expect(await runSync(sync.id)).toMatchObject({ error: null, reconnect: false, events: 2 });
    expect(Object.keys(await events()).sort()).toEqual(["Coiffeur", "Dentiste"]);

    // The date column deleted: the sync says so.
    expect((await boris.request("DELETE", `/api/databases/${db}/properties/${due}`)).statusCode).toBe(200);
    expect((await runSync(sync.id)).error).toBe("La colonne date de cette synchronisation n'existe plus.");

    expect((await boris.request("DELETE", `/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(200);
    expect((await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(404);
  });
});

describe("caldav calendar by address (.ics)", () => {
  let feed: IcsServer;
  beforeEach(async () => {
    feed = await startIcs();
  });
  afterEach(async () => {
    await feed.close();
  });

  /** A calendar file from events, each given as the lines of its VEVENT. */
  const calendar = (...events: string[][]) =>
    ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//EN", ...events.flatMap((lines) => ["BEGIN:VEVENT", "DTSTAMP:20261101T080000Z", ...lines, "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n");
  const allowFeeds = async () => {
    const res = await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { allowPrivate: true } });
    expect(res.statusCode, res.body).toBe(200);
  };
  /** The answer of a request to follow an address; the rows are made in the background, so a good one is waited for. */
  const follow = async (extra: Record<string, unknown> = {}) => {
    const res = await boris.post("/api/plugins/caldav/feeds", { url: feed.feedUrl, databaseId: db, propertyId: due, timeZone: TZ, ...extra });
    if (res.statusCode !== 200) return res;
    let sync = res.json().sync;
    for (let i = 0; i < 100 && sync.running; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      sync = (await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).json().sync;
    }
    expect(sync.running).toBe(false);
    return { statusCode: 200, body: res.body, json: () => ({ sync }) } as unknown as typeof res;
  };
  /** What the plugin keeps for people, as stored (encrypted). */
  const stored = () => app.db.$client.prepare("select value from plugin_user_data where plugin_id = 'caldav'").all();
  const host = () => new URL(feed.url).host;

  it("follows a calendar address into a database, read only, and keeps up with it", async () => {
    await allowFeeds();
    await addRow("Ma note", { start: "2026-12-01" });
    feed.set(
      calendar(
        ["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z", "DTEND:20261105T103000Z"],
        ["UID:b", "SUMMARY:Vacances", "DTSTART;VALUE=DATE:20261220", "DTEND;VALUE=DATE:20261225"],
        ["UID:c", "SUMMARY:Annulé", "DTSTART;VALUE=DATE:20261201", "STATUS:CANCELLED"],
        ["UID:d", "SUMMARY:Dentiste", "DTSTART;VALUE=DATE:20261109"],
      ),
    );
    const res = await follow({ name: "Famille" });
    expect(res.statusCode, res.body).toBe(200);
    const sync = res.json().sync;
    expect(sync).toMatchObject({ kind: "feed", calendarName: "Famille", events: 3, mine: true, error: null, result: { received: 3, sent: 0, failed: 0 } });
    expect(sync.address).toBe(`http://${host()}/…`);
    expect(await rows()).toEqual({
      "Ma note": { start: "2026-12-01", end: null },
      Réunion: { start: "2026-11-05T09:30", end: "2026-11-05T11:30" },
      Vacances: { start: "2026-12-20", end: "2026-12-24" },
      Dentiste: { start: "2026-11-09", end: null },
    });

    // The address is a secret: nothing the plugin answers holds it, and it is kept encrypted.
    for (const body of [
      res.body,
      (await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).body,
      (await boris.get("/api/plugins/caldav/status")).body,
      (await boris.get("/api/plugins/accounts")).body,
    ]) {
      expect(body).not.toContain(feed.secret);
    }
    expect(JSON.stringify(stored())).not.toContain(feed.secret);
    expect((await boris.get("/api/plugins/accounts")).json().accounts).toEqual([{ pluginId: "caldav", name: "Agenda CalDAV", account: `.ics · ${host()}` }]);
    // Read only: the calendar is only ever read.
    expect(feed.requests.map((r) => `${r.method} ${r.ifNoneMatch}`)).toEqual(["GET null"]);

    // Nothing changed: the server answers "not modified" and no row is touched.
    const before = feed.requests.length;
    expect((await runSync(sync.id)).result).toMatchObject({ unchanged: true, received: 0, failed: 0 });
    // (The fake's first ETag is "v2": its file was set once before the first read.)
    expect(feed.requests.slice(before).map((r) => r.ifNoneMatch)).toEqual(['"v2"']);

    // A row edited here keeps its edit while its event stays the same; an event that moved moves its row; a new event
    // adds a row; an event that is gone sends its row to the trash.
    await boris.patch(`/api/databases/${db}/rows/${await idOf("Dentiste")}`, { title: "Dentiste (Léa)" });
    feed.set(
      calendar(
        ["UID:a", "SUMMARY:Réunion", "DTSTART:20261106T090000Z", "DTEND:20261106T113000Z"],
        ["UID:d", "SUMMARY:Dentiste", "DTSTART;VALUE=DATE:20261109"],
        ["UID:e", "SUMMARY:Nouveau", "DTSTART;VALUE=DATE:20261111"],
      ),
    );
    expect((await runSync(sync.id)).result).toMatchObject({ received: 3, failed: 0 });
    expect(await rows()).toEqual({
      "Ma note": { start: "2026-12-01", end: null },
      Réunion: { start: "2026-11-06T10:00", end: "2026-11-06T12:30" },
      "Dentiste (Léa)": { start: "2026-11-09", end: null },
      Nouveau: { start: "2026-11-11", end: null },
    });
    expect((await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).json().sync.events).toBe(3);

    // A row deleted here is not brought back while its event stays in the calendar.
    expect((await boris.post(`/api/databases/${db}/rows/delete`, { ids: [await idOf("Nouveau")] })).statusCode).toBe(200);
    feed.set(
      calendar(
        ["UID:a", "SUMMARY:Réunion", "DTSTART:20261106T090000Z", "DTEND:20261106T113000Z"],
        ["UID:d", "SUMMARY:Dentiste", "DTSTART;VALUE=DATE:20261109"],
        ["UID:e", "SUMMARY:Nouveau", "DTSTART;VALUE=DATE:20261111"],
        ["UID:f", "SUMMARY:Autre", "DTSTART;VALUE=DATE:20261112"],
      ),
    );
    expect((await runSync(sync.id)).result).toMatchObject({ received: 1 });
    expect(Object.keys(await rows()).sort()).toEqual(["Autre", "Dentiste (Léa)", "Ma note", "Réunion"]);

    // The calendar can't be read for a while: the sync says so and keeps its rows; it goes on when it can.
    feed.fail(500);
    expect(await runSync(sync.id)).toMatchObject({ error: "L'adresse de l'agenda a répondu par une erreur (500)." });
    expect(Object.keys(await rows())).toHaveLength(4);
    feed.fail(null);
    expect(await runSync(sync.id)).toMatchObject({ error: null });
    expect(Object.keys(await rows())).toHaveLength(4);
  });

  it("answers once the address is checked and makes the rows in the background", async () => {
    await allowFeeds();
    feed.set(calendar(["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z"], ["UID:b", "SUMMARY:Dentiste", "DTSTART;VALUE=DATE:20261109"]));
    const res = await boris.post("/api/plugins/caldav/feeds", { url: feed.feedUrl, databaseId: db, propertyId: due, timeZone: TZ });
    // What it brings in is somebody else's text: the assistant changes nothing without a look because of it.
    expect(isSynced(app.db, db)).toBe(true);
    expect(res.statusCode, res.body).toBe(200);
    // The sync and its address are kept already, and the answer doesn't wait for the rows.
    const sync = res.json().sync;
    expect(sync).toMatchObject({ kind: "feed", running: true, error: null });
    expect(stored()).toHaveLength(1);
    let now = sync;
    for (let i = 0; i < 100 && now.running; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      now = (await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).json().sync;
    }
    expect(now).toMatchObject({ running: false, events: 2, error: null, result: { received: 2, failed: 0 } });
    expect(Object.keys(await rows()).sort()).toEqual(["Dentiste", "Réunion"]);
    // The address was read once, and the next read finds nothing new (no second row for an event).
    expect(feed.requests).toHaveLength(1);
    expect((await runSync(sync.id)).result).toMatchObject({ unchanged: true });
    expect(Object.keys(await rows())).toHaveLength(2);
  });

  it("answers without reading again when nothing changed, also from servers that give no ETag", async () => {
    await allowFeeds();
    feed.etags(false);
    feed.set(calendar(["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z"]));
    const sync = (await follow()).json().sync;
    expect(sync).toMatchObject({ calendarName: host(), events: 1 });
    const stamps = async () => ((await boris.get(`/api/databases/${db}`)).json().database.rows as { updatedAt: string }[]).map((r) => r.updatedAt);
    const stamped = await stamps();
    const again = await runSync(sync.id);
    expect(again.result).toMatchObject({ unchanged: true, received: 0 });
    // Without an ETag nothing can be asked conditionally: the file is read, found the same, and no row is touched.
    expect(feed.requests.map((r) => r.ifNoneMatch)).toEqual([null, null]);
    expect(await stamps()).toEqual(stamped);
  });

  it("refuses addresses of the local network unless the administrator allows them for typed addresses", async () => {
    // A server fixed for CalDAV doesn't open the local network to calendar addresses.
    await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { url: cal.url } });
    feed.set(calendar(["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z"]));
    const port = new URL(feed.url).port;
    const refused = await follow({ url: `https://127.0.0.1:${port}/cal/${feed.secret}.ics` });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("caldav_private");
    expect(refused.json().message).toBe("Cette adresse est sur le réseau local du serveur, ce que l'administrateur n'a pas autorisé.");
    // Plain http is not accepted for an address that is a secret, either.
    const plain = await follow();
    expect(plain.statusCode).toBe(400);
    expect(plain.json().error).toBe("caldav_bad_url");
    expect((await follow({ url: "https://10.0.0.5/cal.ics" })).json().error).toBe("caldav_private");
    expect(feed.requests).toHaveLength(0);
    expect(stored()).toEqual([]);
    expect(await rows()).toEqual({});

    await allowFeeds();
    const ok = await follow();
    expect(ok.statusCode, ok.body).toBe(200);
    expect(await rows()).toEqual({ Réunion: { start: "2026-11-05T09:30", end: null } });
  });

  it("refuses what is not a calendar, a file too big or cut short, and an address that can't be reached, without keeping it", async () => {
    await allowFeeds();
    const error = async (url: string, status: number, code: string) => {
      const res = await follow({ url });
      expect(res.statusCode, res.body).toBe(status);
      expect(res.json().error).toBe(code);
      // An error never tells the address, which is a secret.
      expect(res.body).not.toContain(feed.secret);
      expect(stored()).toEqual([]);
      return res.json().message as string;
    };
    expect(await error(`${feed.url}/page.html`, 400, "caldav_not_calendar")).toBe("Cette adresse ne donne pas un agenda (un fichier .ics).");
    expect(await error(`${feed.url}/cut.ics`, 400, "caldav_not_calendar")).toBe("Cette adresse ne donne pas un agenda (un fichier .ics).");
    expect(await error(`${feed.url}/big.ics`, 400, "caldav_too_big")).toBe("Ce fichier d'agenda est trop gros (plus de 2 Mo).");
    expect(await error(`${feed.url}/nothing.ics`, 502, "caldav_refused")).toBe("L'adresse de l'agenda a répondu par une erreur (404).");
    expect(await error(`http://127.0.0.1:1/${feed.secret}.ics`, 502, "caldav_unreachable")).toContain("Impossible de joindre l'adresse de l'agenda");
    expect(await error("ftp://example.org/a.ics", 400, "caldav_bad_url")).toBe("Indiquez l'adresse de l'agenda, qui commence par https:// ou webcal://.");
    expect(await error("https://user:password@example.org/a.ics", 400, "caldav_bad_url")).toContain("https://");
    expect(await error("", 400, "caldav_bad_url")).toContain("https://");
    // A column that isn't a date, an unknown time zone.
    const title = (await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;
    expect((await follow({ propertyId: title })).statusCode).toBe(400);
    expect((await follow({ timeZone: "Mars/Olympus" })).statusCode).toBe(400);
    expect((await follow({ databaseId: "nope" })).statusCode).toBeGreaterThanOrEqual(400);
    expect(stored()).toEqual([]);

    // Redirections are followed.
    feed.set(calendar(["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z"]));
    expect((await follow({ url: `${feed.url}/moved.ics` })).statusCode).toBe(200);
    expect(Object.keys(await rows())).toEqual(["Réunion"]);
  });

  it("needs the right to edit the database, and lets only the owner read it again and stop it", async () => {
    await allowFeeds();
    feed.set(calendar(["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z"]));
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    // Without access to the database, nothing is followed.
    expect((await alice.post("/api/plugins/caldav/feeds", { url: feed.feedUrl, databaseId: db, propertyId: due, timeZone: TZ })).statusCode).toBeGreaterThanOrEqual(400);
    expect(feed.requests).toHaveLength(0);
    expect((await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBeLessThan(300);
    expect((await alice.post("/api/plugins/caldav/feeds", { url: feed.feedUrl, databaseId: db, propertyId: due, timeZone: TZ })).statusCode).toBe(403);
    expect(feed.requests).toHaveLength(0);

    const sync = (await follow()).json().sync;
    expect(feed.requests).toHaveLength(1);
    // Alice can see the sync, but can't have the address read again nor stop it.
    const seen = await alice.get(`/api/plugins/caldav/syncs/${sync.id}`);
    expect(seen.json().sync).toMatchObject({ kind: "feed", mine: false });
    expect(seen.body).not.toContain(feed.secret);
    expect((await alice.post(`/api/plugins/caldav/syncs/${sync.id}/run`)).statusCode).toBe(200);
    expect(feed.requests).toHaveLength(1);
    expect((await alice.request("DELETE", `/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(403);

    // Stopping forgets the address; the rows stay.
    expect((await boris.request("DELETE", `/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(200);
    expect((await boris.get(`/api/plugins/caldav/syncs/${sync.id}`)).statusCode).toBe(404);
    expect(stored()).toEqual([]);
    expect(Object.keys(await rows())).toEqual(["Réunion"]);

    // "Connected services" lists the addresses and forgets them all, with their syncs.
    const second = (await follow()).json().sync;
    expect((await boris.get("/api/plugins/accounts")).json().accounts).toHaveLength(1);
    expect((await boris.request("DELETE", "/api/plugins/accounts/caldav")).statusCode).toBe(200);
    expect(stored()).toEqual([]);
    expect((await boris.get(`/api/plugins/caldav/syncs/${second.id}`)).statusCode).toBe(404);
  });

  it("lives next to a CalDAV account: disconnecting the account keeps the followed addresses", async () => {
    await boris.patch("/api/admin/plugins/caldav", { enabled: true, values: { url: cal.url, allowPrivate: true } });
    feed.set(calendar(["UID:a", "SUMMARY:Réunion", "DTSTART:20261105T083000Z"]));
    const feedSync = (await follow()).json().sync;
    const connected = await boris.post("/api/plugins/caldav/account", { username: cal.username, password: cal.password });
    expect(connected.statusCode, connected.body).toBe(200);
    const calSync = (await boris.post("/api/plugins/caldav/syncs", { databaseId: db, propertyId: due, calendarId: cal.calendarUrl, timeZone: TZ })).json().sync;
    expect(calSync).toMatchObject({ kind: "caldav", address: null, error: null });
    // Both are listed, as disconnecting there forgets both.
    expect((await boris.get("/api/plugins/accounts")).json().accounts[0].account).toBe(`boris · ${new URL(cal.url).host} · .ics · ${host()}`);

    expect((await boris.request("DELETE", "/api/plugins/caldav/account")).statusCode).toBe(200);
    expect((await boris.get(`/api/plugins/caldav/syncs/${calSync.id}`)).statusCode).toBe(404);
    expect(await runSync(feedSync.id)).toMatchObject({ kind: "feed", error: null });
    expect((await boris.get("/api/plugins/caldav/status")).json()).toMatchObject({ connected: false });
    // Connecting an account again keeps the addresses too.
    expect((await boris.post("/api/plugins/caldav/account", { username: cal.username, password: cal.password })).statusCode).toBe(200);
    expect(await runSync(feedSync.id)).toMatchObject({ error: null });
  });

  it("has every text the browser side uses", () => {
    const source = readFileSync(new URL("../plugins/caldav/client.js", import.meta.url), "utf8");
    const used = new Set([...source.matchAll(/\bT\.(\w+)/g)].map((m) => m[1]!));
    expect(used.size).toBeGreaterThan(30);
    const missing = [...used].filter((key) => !(key in (CLIENT_TEXTS as Record<string, Record<string, string>>).en!));
    expect(missing).toEqual([]);
  });

  it("reads calendar addresses and the events of a calendar file", () => {
    expect(cleanFeedUrl("webcal://calendar.example.org/a/b.ics?x=1#top")).toBe("https://calendar.example.org/a/b.ics?x=1");
    expect(cleanFeedUrl("WEBCALS://calendar.example.org/a.ics")).toBe("https://calendar.example.org/a.ics");
    expect(cleanFeedUrl("  calendar.example.org/a.ics ")).toBe("https://calendar.example.org/a.ics");
    expect(cleanFeedUrl("http://calendar.example.org/a.ics")).toBeNull();
    expect(cleanFeedUrl("http://192.168.1.5/a.ics", true)).toBe("http://192.168.1.5/a.ics");
    expect(cleanFeedUrl("https://user:password@example.org/a.ics")).toBeNull();
    expect(cleanFeedUrl("ftp://example.org/a.ics")).toBeNull();
    expect(cleanFeedUrl("javascript:alert(1)")).toBeNull();
    expect(cleanFeedUrl("")).toBeNull();
    expect(cleanFeedUrl(`https://example.org/${"a".repeat(2000)}`)).toBeNull();

    const file = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VTODO",
      "UID:todo",
      "SUMMARY:Not an event",
      "END:VTODO",
      "BEGIN:VEVENT",
      "UID:one",
      "SUMMARY:First",
      "DTSTART:20261105T083000Z",
      "STATUS:CANCELLED",
      "BEGIN:VALARM",
      "SUMMARY:Alarm",
      "TRIGGER:-PT10M",
      "END:VALARM",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:one",
      "RECURRENCE-ID:20261112T083000Z",
      "SUMMARY:Moved occurrence",
      "DTSTART:20261113T083000Z",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "SUMMARY:Without UID",
      "DTSTART;VALUE=DATE:20261201",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n");
    const found = masterEvents(file) as { uid: string | null; summary: string; status: string | null }[];
    expect(found.map((e) => e.summary)).toEqual(["First", "Without UID"]);
    expect(found.map((e) => e.status)).toEqual(["CANCELLED", null]);
    expect(masterEvent(file).summary).toBe("First");
    expect(masterEvents("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n")).toEqual([]);
    expect(feedKey(found[0]!)).toBe("uid:one");
    expect(feedKey(found[1]!)).toMatch(/^none:[0-9a-f]{40}$/);
  });
});

describe("caldav iCalendar and WebDAV helpers", () => {
  it("writes its texts in every language, and reads a row's dates as written", () => {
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
    expect(localTime("2026-11-05", TZ)).toBe("2026-11-05");
    expect(localTime("2026-11-05T09:30", TZ)).toBe("2026-11-05T09:30");
    expect(localTime("2026-11-05T09:30:45", TZ)).toBe("2026-11-05T09:30");
    expect(localTime("2026-11-05T23:30:00Z", TZ)).toBe("2026-11-06T00:30");
    expect(localTime("2026-07-01T09:30:00-04:00", TZ)).toBe("2026-07-01T15:30");
    // An event title longer than a row's is cut.
    expect(eventState(masterEvent(ics("x", [`SUMMARY:${"x".repeat(600)}`, "DTSTART:20260101"])), TZ).title).toHaveLength(500);
  });

  it("reads dates in UTC, in a time zone, floating, with a duration, and all-day ones", () => {
    const e = (lines: string[]) => eventState(masterEvent(ics("x", ["SUMMARY:T", ...lines])), TZ);
    expect(e(["DTSTART:20260701T100000Z", "DTEND:20260701T113000Z"])).toEqual({ title: "T", start: "2026-07-01T12:00", end: "2026-07-01T13:30" });
    expect(e(["DTSTART;TZID=/mozilla.org/20050126_1/Europe/London:20260101T090000"])).toEqual({ title: "T", start: "2026-01-01T10:00", end: null });
    expect(e(['DTSTART;TZID="Romance Standard Time":20260101T090000', "DURATION:PT2H"])).toEqual({
      title: "T",
      start: "2026-01-01T09:00",
      end: "2026-01-01T11:00",
    });
    expect(e(["DTSTART:20260101T090000", "DTEND:20260101T100000"])).toEqual({ title: "T", start: "2026-01-01T09:00", end: null });
    expect(e(["DTSTART;VALUE=DATE:20260101", "DURATION:P3D"])).toEqual({ title: "T", start: "2026-01-01", end: "2026-01-03" });
    expect(e(["DTSTART:20260101"])).toEqual({ title: "T", start: "2026-01-01", end: null });
    // Folded lines and escaped text.
    expect(
      masterEvent(
        "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Une très longue\r\n  ligne\\, pliée\\nen deux\r\nDTSTART:20260101\r\nEND:VEVENT\r\nEND:VCALENDAR",
      ).summary,
    ).toBe("Une très longue ligne, pliée\nen deux");
    expect(masterEvent("BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nUID:1\r\nEND:VTODO\r\nEND:VCALENDAR")).toBeNull();
  });

  it("handles daylight saving changes", () => {
    expect(new Date(zonedToUtc("2026-03-29T03:30", TZ)).toISOString()).toBe("2026-03-29T01:30:00.000Z");
    expect(new Date(zonedToUtc("2026-10-25T12:00", TZ)).toISOString()).toBe("2026-10-25T11:00:00.000Z");
    expect(new Date(zonedToUtc("2026-07-01T12:00", "UTC")).toISOString()).toBe("2026-07-01T12:00:00.000Z");
  });

  it("only replaces the main event's title and dates, and folds long lines", () => {
    const before = [
      "BEGIN:VCALENDAR",
      "BEGIN:VTIMEZONE",
      "TZID:Europe/Paris",
      "BEGIN:STANDARD",
      "DTSTART:19701025T030000",
      "END:STANDARD",
      "END:VTIMEZONE",
      "BEGIN:VEVENT",
      "UID:r",
      "SUMMARY:Old",
      "SEQUENCE:4",
      "LOCATION:Lyon",
      "DTSTART;TZID=Europe/Paris:20260101T090000",
      "DURATION:PT1H",
      "RRULE:FREQ=DAILY",
      "BEGIN:VALARM",
      "TRIGGER:-PT5M",
      "DESCRIPTION:Alarm",
      "END:VALARM",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:r",
      "RECURRENCE-ID;TZID=Europe/Paris:20260102T090000",
      "SUMMARY:Override",
      "DTSTART;TZID=Europe/Paris:20260102T100000",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const title = "A".repeat(100) + "é";
    const after = updateEvent(before, { title, start: "2026-01-01T10:00", end: null }, TZ);
    const unfolded = after.replace(/\r\n /g, "");
    expect(after.split("\r\n").every((l: string) => Buffer.byteLength(l) <= 75)).toBe(true);
    expect(unfolded).toContain(`SUMMARY:${title}`);
    expect(unfolded).toContain("DTSTART:20260101T090000Z\r\nDTEND:20260101T100000Z");
    expect(unfolded).toContain("SEQUENCE:5");
    expect(unfolded).not.toContain("DURATION");
    for (const kept of [
      "LOCATION:Lyon",
      "RRULE:FREQ=DAILY",
      "TRIGGER:-PT5M",
      "DESCRIPTION:Alarm",
      "SUMMARY:Override",
      "DTSTART:19701025T030000",
      "DTSTART;TZID=Europe/Paris:20260102T100000",
    ]) {
      expect(unfolded).toContain(kept);
    }
    expect(masterEvent(after).summary).toBe(title);
  });

  it("reads multistatus answers whatever their namespace prefixes", () => {
    const xml = `<?xml version="1.0"?><multistatus xmlns="DAV:" xmlns:X="urn:ietf:params:xml:ns:caldav"><response><href>/cal/a%20b.ics</href><propstat><prop><getetag>"1"</getetag><X:calendar-data><![CDATA[BEGIN:VCALENDAR]]></X:calendar-data></prop><status>HTTP/1.1 200 OK</status></propstat><propstat><prop><displayname/></prop><status>HTTP/1.1 404 Not Found</status></propstat></response></multistatus>`;
    const [r] = parseMultistatus(xml, "https://dav.example.org/cal/");
    expect(r.url).toBe("https://dav.example.org/cal/a%20b.ics");
    expect(r.props.getetag).toBe('"1"');
    expect(r.props["calendar-data"]).toContain("BEGIN:VCALENDAR");
    expect(r.props.displayname).toBeUndefined();
    expect(tzidOf("BEGIN:VCALENDAR\r\nBEGIN:VTIMEZONE\r\nTZID:Europe/Brussels\r\nEND:VTIMEZONE")).toBe("Europe/Brussels");
    expect(tzidOf("Nowhere/Land")).toBeNull();
    expect(tzidOf("/mozilla.org/20050126_1/Europe/Paris")).toBe("Europe/Paris");
  });

  it("reads each entity once, and keeps one that stands for no character", () => {
    expect(xmlText("<b>Pool</b> &amp;lt; &lt;5 &#38;gt; &#x2013; &#9999999;")).toBe("Pool &lt; <5 &gt; \u2013 &#9999999;");
    expect(xmlText("a<![CDATA[<b> &amp; ]]>b &amp;<![CDATA[c")).toBe("a<b> &amp; b &<![CDATA[c");
  });

  it("don't hold up the server with an answer that is made to be read slowly", () => {
    const answer = (inner: string) => `<multistatus><response><href>/a.ics</href><propstat><status>HTTP/1.1 200 OK</status><prop>${inner}</prop></propstat></response></multistatus>`;
    const names = Array.from({ length: 20_000 }, (_, i) => `<x${i}>1</x${i}>`).join("");
    const slow: [string, () => unknown][] = [
      ["answers without an end", () => parseMultistatus("<response>".repeat(60_000), "https://dav.example.org/")],
      ["a great many properties", () => expect(Object.keys(parseMultistatus(answer(names), "https://dav.example.org/")[0]!.props)).toHaveLength(20_000)],
      ["tags without an end", () => xmlText("<".repeat(300_000))],
      ["CDATA without an end", () => xmlText("<![CDATA[".repeat(60_000))],
      ["a long name of a time zone", () => tzidOf("a".repeat(300_000))],
    ];
    for (const [what, read] of slow) {
      const at = performance.now();
      read();
      expect(performance.now() - at, what).toBeLessThan(3_000);
    }
  });
});

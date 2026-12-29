import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance, InjectOptions } from "fastify";
import { and, asc, eq, like } from "drizzle-orm";
import { dateRunKey, type WeatherForecast } from "@whispmind/shared";
import { createAutomations, LOOP_RUNS, PAUSE_AFTER, PAUSE_TIME, SCAN_MAX, SLOW_WAITING_MAX } from "../src/automations.js";
import { listRowPages } from "../src/databases.js";
import { aiRuns, auditEvents, automationRuns, automations } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Counts how often the minute check reads a database's rows (see "reads a date automation's rows again…").
vi.mock("../src/databases.js", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../src/databases.js")>();
  return { ...mod, listRowPages: vi.fn(mod.listRowPages) };
});

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let ws: string;
let db: string;
let statut: string;
let echeance: string;
let note: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
  db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Factures" })).json().database.id;
  const prop = async (name: string, type: string, config = {}) =>
    (await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property.id;
  statut = await prop("Statut", "select", {
    options: [
      { id: "a", name: "À payer" },
      { id: "b", name: "Payé" },
    ],
  });
  echeance = await prop("Échéance", "date");
  note = await prop("Note", "text");
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await app.close();
});

const settle = () => app.automations.idle();
const addRow = async (title: string, values: Record<string, unknown> = {}) => {
  const res = await boris.post(`/api/databases/${db}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().row.id as string;
};
const values = async (row: string) => (await boris.get(`/api/databases/${db}/rows/${row}`)).json().row.values as Record<string, unknown>;
const made = async (body: Record<string, unknown>) => {
  const res = await boris.post(`/api/databases/${db}/automations`, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().automation.id as string;
};
/** Made long ago: its dates and schedules aren't held back as already due when it was set up. */
const madeLongAgo = (id: string) =>
  app.db
    .update(automations)
    .set({ createdAt: new Date(0) })
    .where(eq(automations.id, id))
    .run();
const lines = (id: string) =>
  app.db
    .select({ id: automationRuns.id, rowId: automationRuns.rowId, key: automationRuns.key, status: automationRuns.status, error: automationRuns.error })
    .from(automationRuns)
    .where(eq(automationRuns.automationId, id))
    .all();
const listed = async (id: string) =>
  (await boris.get(`/api/databases/${db}/automations?runs=20`)).json().automations.find((a: { id: string }) => a.id === id) as {
    enabled: boolean;
    pausedReason: string | null;
    runs: { status: string; reason: string | null; error: string | null; note: string | null; rowId: string | null }[];
  };
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** A day ten days ahead, with times on it in UTC. */
const day = utcDay(Date.now() + 10 * 86_400_000);
const at = (hhmm: string) => new Date(`${day}T${hhmm}:00Z`);
const change = (rowId: string) => ({ databaseId: db, rowId, before: null, after: {}, origin: "person" as const, actorId: borisId, pluginId: null });

const lyon = { name: "Lyon", latitude: 45.76, longitude: 4.84 };
const rain = { type: "weather", place: lyon, day: 0, is: "rain" };
const rainy: WeatherForecast = {
  current: { temperature: 4, apparentTemperature: 2, weatherCode: 61, windSpeed: 10 },
  days: [{ date: "2027-01-01", weatherCode: 61, max: 6, min: 1 }],
};

/** A promise and what opens it. */
function gate() {
  let open!: () => void;
  const closed = new Promise<void>((resolve) => (open = resolve));
  return { closed, open };
}

describe("automation queue", () => {
  it("runs a person's change and a run asked for by hand before the minute check's waiting runs", async () => {
    const r1 = await addRow("Un", { [echeance]: { start: `${day}T08:00`, end: null } });
    const r2 = await addRow("Deux", { [echeance]: { start: `${day}T08:00`, end: null } });
    const r3 = await addRow("Trois", { [echeance]: { start: `${day}T08:00`, end: null } });
    const x = await addRow("Changée");
    const dated = await made({
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance },
      steps: [{ type: "update_row", values: { [note]: "échue" } }],
    });
    madeLongAgo(dated);
    const changed = await made({
      trigger: { type: "property_changed", propertyId: statut, to: null },
      steps: [{ type: "update_row", values: { [note]: "changée" } }],
    });
    const weekly = await made({
      trigger: { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2099-01-05" },
      steps: [{ type: "add_row", databaseId: db, values: { [note]: "maintenant" } }],
    });

    // The automations' own calls, in order; the first waits until it is let through.
    const order: string[] = [];
    const held = gate();
    const inject = app.inject.bind(app);
    vi.spyOn(app, "inject").mockImplementation((async (opts: InjectOptions) => {
      if ((opts.headers as Record<string, string> | undefined)?.["x-whispmind-automation"] === "1") {
        order.push([r1, r2, r3, x].find((id) => String(opts.url).includes(id)) ?? "maintenant");
        if (order.length === 1) await held.closed;
      }
      return inject(opts);
    }) as never);

    const ticked = app.automations.tick(at("08:01"));
    await vi.waitFor(() => expect(order).toEqual([r1]));
    // Logged at once: one under way, two waiting their turn.
    expect((await listed(dated)).runs.map((r) => r.status).sort()).toEqual(["queued", "queued", "running"]);
    const edited = boris.patch(`/api/databases/${db}/rows/${x}`, { values: { [statut]: "b" } });
    await vi.waitFor(() => expect(lines(changed)).toMatchObject([{ status: "queued" }]));
    const asked = boris.post(`/api/automations/${weekly}/run`, {});
    await vi.waitFor(() => expect(lines(weekly)).toMatchObject([{ status: "queued" }]));
    held.open();
    await ticked;
    expect((await edited).statusCode).toBe(200);
    expect((await asked).statusCode).toBe(200);
    await settle();

    expect(order).toEqual([r1, x, "maintenant", r2, r3]);
    expect(await values(x)).toMatchObject({ [note]: "changée", [statut]: "b" });
    expect((await listed(dated)).runs.map((r) => r.status)).toEqual(["ok", "ok", "ok"]);
  });

  it("queues a run asked for by hand only for those who may ask for it", async () => {
    const weekly = await made({
      enabled: false,
      trigger: { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2099-01-05" },
      steps: [{ type: "add_row", databaseId: db, values: { [note]: "maintenant" } }],
    });
    // Another editor, an API token and a reader are refused before anything is logged.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "editor" });
    expect((await alice.post(`/api/automations/${weekly}/run`, {})).statusCode).toBe(403);
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    expect((await new Client(app).post(`/api/automations/${weekly}/run`, {}, { authorization: `Bearer ${token}` })).statusCode).toBe(403);
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/automations/${weekly}/run`, {})).statusCode).toBe(404);
    expect(lines(weekly)).toEqual([]);
    // The person it runs as may, even while it is off.
    expect((await boris.post(`/api/automations/${weekly}/run`, {})).statusCode).toBe(200);
    await settle();
    expect(lines(weekly)).toMatchObject([{ status: "ok", rowId: null }]);
  });

  it("skips runs past the slow lane's limit as busy, and leaves dates for a later check", async () => {
    expect((await boris.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
    const held = gate();
    let first = true;
    vi.spyOn(app.weather, "forecast").mockImplementation(async () => {
      if (first) {
        first = false;
        await held.closed;
      }
      return rainy;
    });
    const rows: string[] = [];
    for (let i = 0; i <= SLOW_WAITING_MAX + 1; i++) rows.push(await addRow(`Ligne ${i}`));
    const d = await addRow("Datée", { [echeance]: { start: `${day}T08:00`, end: null } });
    // Both check the forecast: they run in the slow lane.
    const wet = await made({ trigger: { type: "row_added" }, conditions: [rain], steps: [{ type: "update_row", values: { [note]: "pluie" } }] });
    const dated = await made({
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance },
      conditions: [rain],
      steps: [{ type: "update_row", values: { [note]: "échue" } }],
    });
    madeLongAgo(dated);

    // One under way (it waits for the forecast), twenty waiting, and one too many.
    for (const row of rows) await app.automations.rowChanged(change(row), 0);
    const logged = lines(wet);
    expect(logged.filter((l) => l.status === "queued")).toHaveLength(SLOW_WAITING_MAX + 1);
    expect(logged.filter((l) => l.status === "skipped")).toEqual([expect.objectContaining({ rowId: rows[rows.length - 1], error: "busy" })]);
    expect((await listed(wet)).runs.find((r) => r.status === "skipped")).toMatchObject({ reason: "busy", error: null });
    // A date isn't claimed while the lane is full: a later check sets it off.
    await app.automations.tick(at("08:01"));
    expect(lines(dated)).toEqual([]);

    held.open();
    await settle();
    for (const row of rows.slice(0, -1)) expect((await values(row))[note]).toBe("pluie");
    expect((await values(rows[rows.length - 1]!))[note]).toBeNull();
    await app.automations.tick(at("08:02"));
    expect(lines(dated)).toMatchObject([{ rowId: d, status: "ok" }]);
    expect((await values(d))[note]).toBe("échue");
  });

  it("logs runs a restart cut off as failed, runs those still queued, and ends those waiting for an AI run that is gone", async () => {
    const r1 = await addRow("Changée");
    const start = `${day}T08:00`;
    const r2 = await addRow("Datée", { [echeance]: { start, end: null } });
    const again = await made({ trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "relancée" } }] });
    const cut = await made({
      trigger: { type: "property_changed", propertyId: statut, to: null },
      steps: [{ type: "update_row", values: { [note]: "coupée" } }],
    });
    const dated = await made({
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance },
      steps: [{ type: "update_row", values: { [statut]: "Payé" } }],
    });
    madeLongAgo(dated);
    const weekly = await made({
      enabled: false,
      trigger: { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2099-01-05" },
      steps: [{ type: "add_row", databaseId: db, values: { [note]: "maintenant" } }],
    });
    const off = await made({ enabled: false, trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "jamais" } }] });
    // What a stop left behind.
    app.db
      .insert(automationRuns)
      .values([
        { id: "queued-change", automationId: again, rowId: r1, status: "queued" },
        { id: "queued-date", automationId: dated, rowId: r2, key: dateRunKey(r2, start, undefined), status: "queued" },
        { id: "queued-by-hand", automationId: weekly, rowId: null, status: "queued" },
        { id: "queued-off", automationId: off, rowId: r1, status: "queued" },
        { id: "cut-short", automationId: cut, rowId: r1, status: "running" },
        { id: "on-hold", automationId: cut, rowId: r1, status: "waiting" },
      ])
      .run();

    const engine = createAutomations(app);
    try {
      // At the first check, the queued ones run (once: the date's key stays claimed), but for those turned off. A run
      // under way may have done part of its steps: it isn't run again.
      await engine.tick(new Date());
      await engine.idle();
      expect(lines(cut)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: "cut-short", status: "error", error: expect.stringMatching(/serveur s'est arrêté/) }),
          expect.objectContaining({ id: "on-hold", status: "error", error: expect.stringMatching(/serveur s'est arrêté/) }),
        ]),
      );
      expect(await values(r1)).toMatchObject({ [note]: "relancée" });
      expect((await values(r2))[statut]).toBe("b");
      expect(lines(dated)).toEqual([expect.objectContaining({ id: "queued-date", status: "ok" })]);
      expect(lines(weekly)).toEqual([expect.objectContaining({ id: "queued-by-hand", status: "ok" })]);
      expect(lines(off)).toEqual([]);
      const rows = (await boris.get(`/api/databases/${db}`)).json().database.rows as { values: Record<string, unknown> }[];
      expect(rows.map((r) => r.values[note])).toContain("maintenant");
      expect(rows.map((r) => r.values[note])).not.toContain("jamais");
      const runs = (await listed(cut)).runs;
      expect(runs.find((r) => r.status === "error")).toMatchObject({ error: expect.stringMatching(/serveur s'est arrêté/), reason: null });
    } finally {
      await engine.stop();
    }
  });

  it("logs a run a restart cut off in its author's language, whoever's change sets off the recovery", async () => {
    const row = await addRow("Coupée");
    const cut = await made({
      trigger: { type: "property_changed", propertyId: statut, to: null },
      steps: [{ type: "update_row", values: { [note]: "reprise" } }],
    });
    app.db.insert(automationRuns).values({ id: "cut-short", automationId: cut, rowId: row, status: "running" }).run();
    const lena = await inviteUser(app, boris, { name: "Lena", email: "lena@example.com", password: "lena-password", locale: "de" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await lena.id(), role: "editor" });

    // Her change is the first run this process logs: the recovery runs in her request, in German.
    expect((await lena.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "b" } })).statusCode).toBe(200);
    await settle();
    expect(lines(cut)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "cut-short", status: "error", error: expect.stringMatching(/serveur s'est arrêté/) }),
        expect.objectContaining({ rowId: row, status: "ok" }),
      ]),
    );
    expect(await values(row)).toMatchObject({ [note]: "reprise" });
  });

  it("pauses an automation after five failures in a row over half an hour, counts no skips, and tells its author", async () => {
    expect((await boris.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
    const forecast = vi.spyOn(app.weather, "forecast").mockResolvedValue(rainy);
    const failing = await made({
      name: "Relances",
      trigger: { type: "row_added" },
      conditions: [rain],
      steps: [{ type: "add_row", databaseId: "nowhere", values: {} }],
    });
    type Notice = { kind: string; pageId: string | null; link: string | null; title: string | null; excerpt: string; read: boolean };
    const told = async () => ((await boris.get("/api/comments/notifications")).json().notifications as Notice[]).filter((n) => n.kind === "system");
    const fail = async (title: string) => {
      await addRow(title);
      await settle();
    };
    const skip = async (title: string) => {
      forecast.mockRejectedValueOnce(new Error("offline"));
      await fail(title);
    };

    // The first failure tells the author, once.
    const first = await addRow("Un");
    await settle();
    expect(await told()).toMatchObject([
      { pageId: null, link: `/routines/${failing}?tab=history&run=${lines(failing)[0]!.id}`, title: "La routine «\u00a0Relances\u00a0» a échoué", excerpt: expect.stringContaining(`Après ${PAUSE_AFTER} échecs d'affilée`), read: false },
    ]);
    await fail("Deux");
    await skip("Sans prévision");
    await fail("Trois");
    await fail("Quatre");
    await skip("Toujours sans");
    // Five within a moment are no reason yet: a service may be away for a few minutes.
    await fail("Cinq");
    expect(await listed(failing)).toMatchObject({ enabled: true, pausedReason: null });
    expect(await told()).toHaveLength(1);
    expect((await listed(failing)).runs.filter((r) => r.status === "skipped")).toHaveLength(2);

    // A run a restart cut off doesn't count, and a restart doesn't forget the failures before it, nor when the first was.
    app.db.update(automationRuns).set({ createdAt: new Date(Date.now() - PAUSE_TIME) }).where(and(eq(automationRuns.automationId, failing), eq(automationRuns.rowId, first))).run();
    app.db.insert(automationRuns).values({ id: "cut-short", automationId: failing, rowId: null, status: "error", error: "cut" }).run();
    const engine = createAutomations(app);
    try {
      await engine.rowChanged(change(first), 0);
      await engine.idle();
      expect(await listed(failing)).toMatchObject({ enabled: false, pausedReason: "errors" });
      expect((await told()).map((n) => n.title)).toEqual(["La routine «\u00a0Relances\u00a0» a été mise en pause", "La routine «\u00a0Relances\u00a0» a échoué"]);
      expect((await told())[0]!.excerpt).toContain("Elle a échoué 6 fois d'affilée");
      const logged = () =>
        app.db
          .select({
            action: auditEvents.action,
            actorId: auditEvents.actorId,
            targetType: auditEvents.targetType,
            targetId: auditEvents.targetId,
            details: auditEvents.details,
          })
          .from(auditEvents)
          .where(like(auditEvents.action, "automation.%"))
          .orderBy(asc(auditEvents.createdAt), asc(auditEvents.id))
          .all();
      expect(logged().at(-1)).toEqual({ action: "automation.paused", actorId: null, targetType: "automation", targetId: failing, details: { database: db, reason: "errors" } });

      // Turned on again, it counts from zero: the next failure tells the author again (an entry of its own, unread),
      // and doesn't pause it.
      expect((await boris.post(`/api/automations/${failing}/enabled`, { enabled: true })).json().automation).toMatchObject({
        enabled: true,
        pausedReason: null,
      });
      expect(logged().at(-1)).toMatchObject({ action: "automation.enabled", actorId: borisId });
      await boris.post("/api/comments/notifications/read", {});
      await engine.rowChanged(change(first), 0);
      await engine.idle();
      expect(await listed(failing)).toMatchObject({ enabled: true, pausedReason: null });
      expect((await told()).map((n) => [n.title, n.read])).toEqual([
        ["La routine «\u00a0Relances\u00a0» a échoué", false],
        ["La routine «\u00a0Relances\u00a0» a été mise en pause", true],
        ["La routine «\u00a0Relances\u00a0» a échoué", true],
      ]);

      // Saved turned on in the automation window, a paused automation is no longer marked as paused either.
      app.db.update(automations).set({ enabled: false, pausedReason: "errors" }).where(eq(automations.id, failing)).run();
      const saved = await boris.put(`/api/automations/${failing}`, {
        name: "Relances",
        enabled: true,
        trigger: { type: "row_added" },
        steps: [{ type: "add_row", databaseId: "nowhere", values: {} }],
      });
      expect(saved.statusCode, saved.body).toBe(200);
      expect(saved.json().automation).toMatchObject({ enabled: true, pausedReason: null });
    } finally {
      await engine.stop();
    }
  });

  it("stops a loop on one row after six runs in an hour, and keeps running on the others", async () => {
    const watcher = await made({
      trigger: { type: "property_changed", propertyId: statut, to: null },
      steps: [{ type: "update_row", values: { [note]: "vu" } }],
    });
    const row = await addRow("Synchronisée");
    const other = await addRow("Autre");
    for (let i = 0; i <= LOOP_RUNS; i++) {
      await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: i % 2 ? "a" : "b" } });
      await settle();
    }
    await boris.patch(`/api/databases/${db}/rows/${other}`, { values: { [statut]: "b" } });
    await settle();
    const statuses = (id: string) =>
      lines(watcher)
        .filter((l) => l.rowId === id)
        .map((l) => `${l.status}${l.status === "skipped" ? `:${l.error}` : ""}`)
        .sort();
    expect(statuses(row)).toEqual([...Array<string>(LOOP_RUNS).fill("ok"), "skipped:loop_guard"]);
    expect(statuses(other)).toEqual(["ok"]);
    expect((await listed(watcher)).runs.find((r) => r.status === "skipped")).toMatchObject({ rowId: row, reason: "loop_guard", error: null });

    // An hour later, it runs on that row again.
    app.db
      .update(automationRuns)
      .set({ createdAt: new Date(Date.now() - 61 * 60_000) })
      .where(eq(automationRuns.automationId, watcher))
      .run();
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "a" } });
    await settle();
    expect(statuses(row)).toEqual([...Array<string>(LOOP_RUNS + 1).fill("ok"), "skipped:loop_guard"]);
  });

  it("stops loops on many rows at once, as a sync that rewrites them all would set off", async () => {
    const watcher = await made({
      trigger: { type: "property_changed", propertyId: statut, to: null },
      steps: [{ type: "update_row", values: { [note]: "vu" } }],
    });
    // More rows than the latest runs kept hold LOOP_RUNS runs of each.
    const rows: string[] = [];
    for (let i = 0; i < 5; i++) rows.push(await addRow(`Synchronisée ${i}`));
    for (let i = 0; i <= LOOP_RUNS; i++)
      for (const row of rows) {
        await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: i % 2 ? "a" : "b" } });
        await settle();
      }
    const statuses = (id: string) =>
      lines(watcher)
        .filter((l) => l.rowId === id)
        .map((l) => `${l.status}${l.status === "skipped" ? `:${l.error}` : ""}`)
        .sort();
    for (const row of rows) expect(statuses(row)).toEqual([...Array<string>(LOOP_RUNS).fill("ok"), "skipped:loop_guard"]);

    // An hour later, the runs kept for the guard go at the daily clean-up (the automation hasn't run since), but for
    // the latest; then it runs on those rows again.
    app.db
      .update(automationRuns)
      .set({ createdAt: new Date(Date.now() - 61 * 60_000) })
      .where(eq(automationRuns.automationId, watcher))
      .run();
    await app.automations.tick(new Date());
    expect(lines(watcher)).toHaveLength(20);
    const before = new Set(lines(watcher).map((l) => l.id));
    await boris.patch(`/api/databases/${db}/rows/${rows[0]}`, { values: { [statut]: "a" } });
    await settle();
    expect(lines(watcher).filter((l) => !before.has(l.id))).toEqual([expect.objectContaining({ rowId: rows[0], status: "ok" })]);
    expect(lines(watcher)).toHaveLength(20);
  });

  it("reads a date automation's rows again only after a change, when a time it waits for comes, or now and then", async () => {
    const row = await addRow("Contrat", { [echeance]: { start: `${day}T10:00`, end: null } });
    await addRow("Plus tard", { [echeance]: { start: utcDay(Date.now() + 200 * 86_400_000), end: null } });
    const dated = await made({
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance },
      steps: [{ type: "update_row", values: { [note]: "échue" } }],
    });
    madeLongAgo(dated);
    const reads = vi.mocked(listRowPages);
    /** How often a check at this time read the database's rows. */
    const check = async (hhmm: string) => {
      const before = reads.mock.calls.filter((c) => c[1] === db).length;
      await app.automations.tick(at(hhmm));
      return reads.mock.calls.filter((c) => c[1] === db).length - before;
    };
    expect(await check("09:50")).toBe(1);
    // Nothing changed, nothing due before 10:00.
    expect(await check("09:51")).toBe(0);
    // A row changed.
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "a" } });
    expect(await check("09:52")).toBe(1);
    expect(await check("09:53")).toBe(0);
    // A row added.
    await addRow("Nouvelle");
    expect(await check("09:54")).toBe(1);
    expect(await check("09:59")).toBe(0);
    // Its time came: read, and run.
    expect(await check("10:00")).toBe(1);
    expect((await values(row))[note]).toBe("échue");
    // The run changed the row: read once more, which claims nothing new.
    expect(await check("10:01")).toBe(1);
    expect(await check("10:02")).toBe(0);
    // An edit of the automation counts as a change; and it reads again at least every SCAN_MAX.
    await boris.put(`/api/automations/${dated}`, {
      name: "Échue",
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance },
      steps: [{ type: "update_row", values: { [note]: "échue" } }],
    });
    expect(await check("10:03")).toBe(1);
    expect(await check("10:04")).toBe(0);
    const later = new Date(at("10:03").getTime() + SCAN_MAX);
    expect(await check(later.toISOString().slice(11, 16))).toBe(1);
    expect(lines(dated)).toHaveLength(1);
  });

  it("waits for the process's clock while it is behind the runs logged, half an hour at most", async () => {
    const now = Date.now();
    const start = new Date(now - 2 * 3600_000).toISOString().slice(0, 16) + "Z";
    const row = await addRow("Échue il y a deux heures", { [echeance]: { start, end: null } });
    const dated = await made({
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance },
      steps: [{ type: "update_row", values: { [note]: "échue" } }],
    });
    madeLongAgo(dated);
    const other = await made({ trigger: { type: "row_added" }, steps: [{ type: "update_row", values: {} }] });
    app.db
      .insert(automationRuns)
      .values({ id: "newest", automationId: other, rowId: row, status: "ok", createdAt: new Date(now) })
      .run();
    const steady = vi.spyOn(performance, "now").mockReturnValue(1_000);
    vi.useFakeTimers({ toFake: ["Date"] });
    // The clock went back an hour (a board that just started): the minute check waits.
    vi.setSystemTime(now - 3600_000);
    await app.automations.tick();
    expect(lines(dated)).toEqual([]);
    // Still behind half an hour later on the steady clock: the times logged were the wrong ones, set back to now.
    steady.mockReturnValue(1_000 + 31 * 60_000);
    await app.automations.tick();
    await settle();
    expect(lines(dated)).toMatchObject([{ rowId: row, status: "ok" }]);
    expect(app.db.select({ at: automationRuns.createdAt }).from(automationRuns).where(eq(automationRuns.id, "newest")).get()!.at.getTime()).toBe(
      now - 3600_000,
    );
  });

  it("leaves lines from more than a day ahead as they are, and goes on beside them", async () => {
    const now = Date.now();
    const ahead = (days: number) => new Date(now + days * 86_400_000);
    const row = await addRow("Piscine");
    const watcher = await made({
      trigger: { type: "property_changed", propertyId: statut, to: null },
      steps: [{ type: "update_row", values: { [note]: "vu" } }],
    });
    const daily = await made({
      trigger: { type: "schedule", frequency: "daily", time: new Date(now - 3600_000).toISOString().slice(11, 16), timeZone: "UTC", startDate: "2026-01-01" },
      steps: [{ type: "add_row", databaseId: db, values: {} }],
    });
    // Its time was three days ago: by a clock like this, nobody can tell whether it was missed.
    const gone = new Date(now - 3 * 86_400_000);
    const weekly = await made({
      trigger: { type: "schedule", frequency: "weekly", weekdays: [gone.getUTCDay()], time: gone.toISOString().slice(11, 16), timeZone: "UTC", startDate: "2026-01-01" },
      steps: [{ type: "add_row", databaseId: db, values: {} }],
    });
    madeLongAgo(daily);
    madeLongAgo(weekly);
    app.db
      .insert(automationRuns)
      .values(Array.from({ length: 20 }, (_, i) => ({ id: `ahead-${i}`, automationId: watcher, rowId: row, status: "ok", createdAt: ahead(365 + i / 100) })))
      .run();
    const times = () => app.db.select({ id: automationRuns.id, at: automationRuns.createdAt }).from(automationRuns).where(like(automationRuns.id, "ahead-%")).all();
    const before = times();
    const failed = vi.spyOn(app.log, "error");
    const steady = vi.spyOn(performance, "now").mockReturnValue(1_000);
    await app.automations.tick();
    expect(lines(daily)).toEqual([]);
    steady.mockReturnValue(1_000 + 31 * 60_000);
    await app.automations.tick();
    await settle();
    expect(lines(daily)).toMatchObject([{ status: "ok" }]);
    expect(lines(weekly)).toEqual([]);
    expect(times()).toEqual(before);
    expect(failed).toHaveBeenCalledTimes(1);
    // Once is enough: nothing waits any more.
    await app.automations.tick();
    expect(failed).toHaveBeenCalledTimes(1);

    // Whichever clock was wrong, the run of now is the latest: it is kept and stands first, and the loop guard doesn't count the others.
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "a" } });
    await settle();
    const { runs } = await listed(watcher);
    expect(runs).toHaveLength(20);
    expect(runs[0]).toMatchObject({ id: expect.not.stringContaining("ahead"), status: "ok" });

    // Nor do failures from then stand above those of the last days, below the latest runs.
    const ago = (days: number) => ahead(-days);
    app.db.delete(automationRuns).where(eq(automationRuns.automationId, watcher)).run();
    app.db
      .insert(automationRuns)
      .values([
        ...Array.from({ length: 20 }, (_, i) => ({ id: `today-${i}`, automationId: watcher, rowId: row, status: "ok", createdAt: new Date(now - i) })),
        { id: "ahead", automationId: watcher, rowId: row, status: "error", error: "x", createdAt: ahead(365) },
        { id: "days-ago", automationId: watcher, rowId: row, status: "error", error: "x", createdAt: ago(2) },
      ])
      .run();
    expect((await listed(watcher)).runs.slice(20)).toMatchObject([{ id: "days-ago" }, { id: "ahead" }]);
  });

  it("writes who created, changed, turned off and on, and deleted an automation in the activity log", async () => {
    const body = { name: "Relance", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "nouvelle" } }] };
    // Open to the database's editors, as someone else changes it below.
    const id = await made({ ...body, access: { edit: "editors", ask: false } });
    const put = (more: Record<string, unknown>) => boris.put(`/api/automations/${id}`, { ...body, ...more });
    expect((await put({ name: "Relance douce", steps: [{ type: "update_row", values: { [note]: "à voir" } }] })).statusCode).toBe(200);
    // Saved as it was: nothing to write.
    expect((await put({ name: "Relance douce", steps: [{ type: "update_row", values: { [note]: "à voir" } }] })).statusCode).toBe(200);
    await boris.post(`/api/automations/${id}/enabled`, { enabled: false });
    await boris.post(`/api/automations/${id}/enabled`, { enabled: false });
    await boris.post(`/api/automations/${id}/enabled`, { enabled: true });
    // Changed by someone else, it runs as them.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${db}/shares`, { userId: aliceId, role: "editor" });
    expect(
      (await alice.put(`/api/automations/${id}`, { ...body, name: "Relance douce", steps: [{ type: "update_row", values: { [note]: "à voir" } }] })).statusCode,
    ).toBe(200);
    // With a token, the line names it.
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const scripted = await new Client(app).post(`/api/databases/${db}/automations`, body, { authorization: `Bearer ${token}` });
    expect(scripted.statusCode, scripted.body).toBe(200);
    expect((await boris.delete(`/api/automations/${id}`)).statusCode).toBe(200);

    const logged = app.db
      .select({
        action: auditEvents.action,
        actorId: auditEvents.actorId,
        targetType: auditEvents.targetType,
        targetId: auditEvents.targetId,
        label: auditEvents.targetLabel,
        details: auditEvents.details,
      })
      .from(auditEvents)
      .where(like(auditEvents.action, "automation.%"))
      .orderBy(asc(auditEvents.createdAt), asc(auditEvents.id))
      .all();
    const target = { targetType: "automation", targetId: id };
    expect(logged).toEqual([
      { action: "automation.created", actorId: borisId, ...target, label: "Relance", details: { database: db } },
      { action: "automation.changed", actorId: borisId, ...target, label: "Relance douce", details: { database: db, keys: ["name", "steps"] } },
      { action: "automation.disabled", actorId: borisId, ...target, label: "Relance douce", details: { database: db } },
      { action: "automation.enabled", actorId: borisId, ...target, label: "Relance douce", details: { database: db } },
      {
        action: "automation.changed",
        actorId: aliceId,
        ...target,
        label: "Relance douce",
        details: { database: db, keys: ["access", "runsAs"], ranAs: borisId },
      },
      {
        action: "automation.created",
        actorId: borisId,
        targetType: "automation",
        targetId: scripted.json().automation.id,
        label: "Relance",
        details: { database: db, token: "Script" },
      },
      { action: "automation.deleted", actorId: borisId, ...target, label: "Relance douce", details: { database: db } },
    ]);
    // Never the steps themselves: a webhook's address or body may hold a secret.
    expect(JSON.stringify(logged)).not.toContain("à voir");
  });

  it("keeps the latest runs and a date's runs, and drops any run older than 400 days", async () => {
    const row = await addRow("Ancienne");
    const added = await made({ trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "vue" } }] });
    const old = new Date(Date.now() - 401 * 86_400_000);
    const recent = new Date(Date.now() - 300 * 86_400_000);
    app.db
      .insert(automationRuns)
      .values([
        { id: "old-date", automationId: added, rowId: row, key: `${row}:2020-01-01`, status: "ok", createdAt: old },
        { id: "recent-date", automationId: added, rowId: row, key: `${row}:2021-01-01`, status: "ok", createdAt: recent },
        { id: "old-waiting", automationId: added, rowId: row, status: "waiting", createdAt: old },
      ])
      .run();
    // The AI run it waits for isn't over.
    app.db
      .insert(aiRuns)
      .values({ id: "ai-run", userId: borisId, origin: "automation", originId: added, originKey: "old-waiting", recipe: "task", input: {} })
      .run();
    // Runs from more than an hour ago: the loop guard no longer counts them.
    const earlier = Date.now() - 2 * 3600_000;
    app.db
      .insert(automationRuns)
      .values(
        Array.from({ length: 21 }, (_, i) => ({ id: `earlier-${i}`, automationId: added, rowId: row, status: "ok", createdAt: new Date(earlier + i * 1000) })),
      )
      .run();
    await addRow("Nouvelle");
    await settle();
    const kept = lines(added).map((l) => l.id);
    expect(kept).toEqual(expect.arrayContaining(["recent-date", "old-waiting", "earlier-20", "earlier-2"]));
    expect(kept).not.toContain("old-date");
    expect(kept).not.toContain("earlier-1");
    expect(kept).not.toContain("earlier-0");
    // The latest twenty, the date's run and the one still waiting.
    expect(kept).toHaveLength(22);
  });
});

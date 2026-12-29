import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { asc, eq, like } from "drizzle-orm";
import { dateRunKey, dateTriggerTimes, dateTriggerWindow, dayIn, NOTIFY_TITLE_MAX, zonedInstant, type ChangeOrigin, type WeatherForecast } from "@whispmind/shared";
import { PAUSE_TIME, removedRow } from "../src/automations.js";
import { aiRuns, auditEvents, automationNotices, automationRuns, automations, pages, users } from "../src/db/schema.js";
import { HttpError } from "../src/http.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;
let db: string;
let statut: string;
let payeLe: string;
let echeance: string;
let note: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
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
  payeLe = await prop("Payé le", "date");
  echeance = await prop("Échéance", "date");
  note = await prop("Note", "text");
});

const addRow = async (title: string, values: Record<string, unknown> = {}) =>
  (await boris.post(`/api/databases/${db}/rows`, { title, values })).json().row.id as string;
const values = async (row: string) => (await boris.get(`/api/databases/${db}/rows/${row}`)).json().row.values;
const automation = (body: unknown) => boris.post(`/api/databases/${db}/automations`, body);
const settle = () => app.automations.idle();

describe("automations", () => {
  it("runs steps on the row when one is added, or when a column takes a value", async () => {
    expect(
      (await automation({ name: "Nouvelle", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [statut]: "À payer" } }] })).statusCode,
    ).toBe(200);
    const paid = (
      await automation({
        name: "Payée",
        trigger: { type: "property_changed", propertyId: statut, to: "payé" },
        steps: [{ type: "update_row", values: { [payeLe]: "2026-11-02", [note]: "{{row.title}} réglée" } }],
      })
    ).json().automation;
    // Its own changes set nothing off: this one would loop otherwise.
    await automation({ trigger: { type: "property_changed", propertyId: note, to: null }, steps: [{ type: "update_row", values: { [note]: "boucle" } }] });

    const row = await addRow("EDF");
    await settle();
    expect(await values(row)).toMatchObject({ [statut]: "a", [payeLe]: null });

    // Another value doesn't count; "Payé" does.
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "a" } });
    await settle();
    expect((await values(row))[payeLe]).toBeNull();
    // The answer already holds what the automation changed.
    const res = await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "b" } });
    expect(res.json().row.values[payeLe]).toEqual({ start: "2026-11-02", end: null });
    await settle();
    expect(await values(row)).toMatchObject({ [payeLe]: { start: "2026-11-02", end: null }, [note]: "EDF réglée" });

    const list = (await boris.get(`/api/databases/${db}/automations`)).json().automations;
    expect(list.find((a: { id: string }) => a.id === paid.id).runs).toMatchObject([{ rowId: row, rowTitle: "EDF", error: null }]);
    // The loop one never ran: changes made by automations don't count.
    expect(list[2].runs).toEqual([]);

    // Paused, it does nothing.
    await boris.post(`/api/automations/${paid.id}/enabled`, { enabled: false });
    const other = await addRow("Eau");
    await boris.patch(`/api/databases/${db}/rows/${other}`, { values: { [statut]: "b" } });
    await settle();
    expect((await values(other))[payeLe]).toBeNull();
  });

  it("sees a person column take someone, named by id or by name", async () => {
    const qui = (await boris.post(`/api/databases/${db}/properties`, { name: "Qui", type: "person" })).json().property.id as string;
    const join = async (name: string, email: string) => (await inviteUser(app, boris, { name, email, password: "a-long-password" })).id();
    const bo = await join("Bo Ferreira", "bo@example.com");
    const lea = await join("Léa Martin", "lea@example.com");
    const made: Record<string, string> = {};
    for (const [name, to] of [["id", bo], ["name", " bo ferreira "], ["any", null], ["both", `${lea}, ${bo}`]] as const) {
      const res = await automation({ name, trigger: { type: "property_changed", propertyId: qui, to }, steps: [{ type: "append_page", content: "x" }] });
      expect(res.statusCode, res.body).toBe(200);
      made[name] = res.json().automation.id;
    }
    const row = await addRow("Tâche");
    /** Which of them ran for this change, by name. */
    const change = async (people: string[] | null) => {
      const count = () => Object.entries(made).map(([name, id]) => [name, app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).all().length] as const);
      const before = new Map(count());
      expect((await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [qui]: people } })).statusCode).toBe(200);
      await settle();
      return count().flatMap(([name, n]) => (n > before.get(name)! ? [name] : []));
    };
    expect(await change([lea])).toEqual(["any"]);
    // Added next to someone else; an automation that names several people by id still wants exactly them.
    expect(await change([lea, bo])).toEqual(["id", "name", "any", "both"]);
    // Already there: someone else came.
    expect(await change([lea, bo, await boris.id()])).toEqual(["any"]);
    // Now the only one, as before.
    expect(await change([bo])).toEqual(["id", "name", "any"]);
    expect(await change(null)).toEqual(["any"]);
    expect(await change([bo])).toEqual(["id", "name", "any"]);
  });

  it("tells the app when steps ran for a change, as other rows may have changed too", async () => {
    await automation({
      name: "Suivante",
      trigger: { type: "property_changed", propertyId: statut, to: "b" },
      conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: note, operator: "contains", value: "mensuel" }] } }],
      steps: [{ type: "add_row", databaseId: db, values: { [note]: "suite" } }],
    });
    const patch = async (row: string, cells: Record<string, unknown>) => (await boris.patch(`/api/databases/${db}/rows/${row}`, { values: cells })).json();
    const monthly = await addRow("Loyer", { [note]: "mensuel" });
    const once = await addRow("Cadeau");
    expect(await patch(monthly, { [note]: "mensuel, 700" })).not.toHaveProperty("automationsRan");
    expect(await patch(monthly, { [statut]: "a" })).not.toHaveProperty("automationsRan");
    // Set off, but its conditions don't hold: nothing else changed.
    expect(await patch(once, { [statut]: "b" })).not.toHaveProperty("automationsRan");
    expect(await patch(monthly, { [statut]: "b" })).toMatchObject({ row: { id: monthly }, automationsRan: true });

    // A row added, or copied, that sets one off.
    expect((await boris.post(`/api/databases/${db}/rows`, { title: "Eau" })).json()).not.toHaveProperty("automationsRan");
    await automation({ name: "Nouvelle", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "vue" } }] });
    expect((await boris.post(`/api/databases/${db}/rows`, { title: "Gaz" })).json()).toMatchObject({ row: { values: { [note]: "vue" } }, automationsRan: true });
    expect((await boris.post(`/api/databases/${db}/rows/${once}/duplicate`, {})).json()).toMatchObject({ automationsRan: true });
  });

  it("waits for a number whatever its decimal mark", async () => {
    const number = async (name: string, type: string) => (await boris.post(`/api/databases/${db}/properties`, { name, type, config: {} })).json().property.id;
    const [amount, share, sum] = [await number("Amount", "number"), await number("Share", "percent"), await number("Sum", "currency")];
    const waits = (propertyId: string, to: string) =>
      automation({ trigger: { type: "property_changed", propertyId, to }, steps: [{ type: "update_row", values: { [note]: "{{row.Note}}|" + to } }] });
    for (const to of ["1234,5", "1.234,5", "1.234", "a few"]) expect((await waits(amount, to)).statusCode).toBe(200);
    await waits(share, "12,5 %");
    await waits(sum, "3.50");
    const row = await addRow("Pool");
    const set = async (cells: Record<string, unknown>) => {
      expect((await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [note]: "", ...cells } })).statusCode).toBe(200);
      await settle();
      return (((await values(row))[note] ?? "") as string).split("|").filter(Boolean).sort();
    };
    expect(await set({ [amount]: 1234.5 })).toEqual(["1.234,5", "1234,5"]);
    // One mark alone never groups: it was the cell's own text before.
    expect(await set({ [amount]: 1.234 })).toEqual(["1.234"]);
    expect(await set({ [amount]: 1234 })).toEqual([]);
    expect(await set({ [amount]: null })).toEqual([]);
    expect(await set({ [share]: 12.5 })).toEqual(["12,5 %"]);
    expect(await set({ [sum]: 3.5 })).toEqual(["3.50"]);
  });

  it("computes formulas in step values: a task that repeats once done", async () => {
    // A repeating task: when the status becomes "Payé", the due date moves on a month and the status goes back.
    await automation({
      name: "Mensuelle",
      trigger: { type: "property_changed", propertyId: statut, to: "Payé" },
      steps: [
        {
          type: "update_row",
          values: {
            [echeance]: '{{= dateAdd(prop("Échéance"), 1, "mois")}}',
            [statut]: "À payer",
            [note]: '{{=prop("Note") + "+"}}{{row.title}}',
          },
        },
      ],
    });
    const row = await addRow("Loyer", { [echeance]: { start: "2027-01-31", end: null }, [statut]: "a" });
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "b" } });
    await settle();
    expect(await values(row)).toMatchObject({ [echeance]: { start: "2027-02-28", end: null }, [statut]: "a", [note]: "+Loyer" });
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "b" } });
    await settle();
    expect(await values(row)).toMatchObject({ [echeance]: { start: "2027-03-28", end: null }, [note]: "+Loyer+Loyer" });

    // A time stays the same local time.
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [echeance]: { start: "2027-03-28T09:30", end: null } } });
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "b" } });
    await settle();
    expect((await values(row))[echeance]).toEqual({ start: "2027-04-28T09:30", end: null });

    // A formula that fails is logged as the run's error, and changes nothing.
    const broken = (
      await automation({
        trigger: { type: "property_changed", propertyId: note, to: "boom" },
        steps: [{ type: "update_row", values: { [payeLe]: '{{= prop("Nope")}}' } }],
      })
    ).json().automation;
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [note]: "boom" } });
    await settle();
    const runs = (await boris.get(`/api/databases/${db}/automations`)).json().automations.find((a: { id: string }) => a.id === broken.id).runs;
    expect(runs[0].error).toMatch(/Nope/);
    expect((await values(row))[payeLe]).toBeNull();
  });

  it("runs on a schedule, once per time, from when it was made until its last day", async () => {
    const pad = (n: number) => String(n).padStart(2, "0");
    const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    // Days ahead, so that the time of day the test runs at doesn't matter.
    const first = new Date(Date.now() + 10 * 86_400_000);
    const schedule = {
      type: "schedule",
      frequency: "daily",
      time: "08:00",
      timeZone: "Europe/Paris",
      startDate: day(first),
      endDate: day(new Date(first.getTime() + 86_400_000)),
    };
    // No row to change on a schedule.
    const noRow = await automation({ trigger: schedule, steps: [{ type: "update_row", values: { [note]: "x" } }] });
    expect(noRow.statusCode).toBe(400);
    expect((await automation({ trigger: { ...schedule, endDate: "2000-01-01" }, steps: [{ type: "add_row", databaseId: db, values: {} }] })).statusCode).toBe(
      400,
    );

    const daily = (
      await automation({
        name: "Quotidienne",
        trigger: schedule,
        steps: [{ type: "add_row", databaseId: db, values: { [note]: "Arroser {{today}}", [echeance]: '{{= dateAdd(today(), 1, "jour")}}' } }],
      })
    ).json().automation;
    expect(daily.trigger).toMatchObject({ type: "schedule", interval: 1, endDate: schedule.endDate });
    const rows = async () => (await boris.get(`/api/databases/${db}`)).json().database.rows as { title: string; values: Record<string, unknown> }[];

    // Before its time on its first day, nothing; at 8:00 (Paris) it runs once, however often the clock ticks.
    const at = (d: Date, hh: number, mm: number) => zonedInstant(d.getFullYear(), d.getMonth() + 1, d.getDate(), hh, mm, "Europe/Paris");
    await app.automations.tick(at(first, 7, 59));
    expect(await rows()).toHaveLength(0);
    await app.automations.tick(at(first, 8, 0));
    await app.automations.tick(at(first, 9, 30));
    const made = await rows();
    expect(made).toHaveLength(1);
    expect(made[0]!.values[note]).toMatch(/^Arroser \d{4}-\d{2}-\d{2}$/);
    expect(made[0]!.values[echeance]).toMatchObject({ start: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    const runs = (await boris.get(`/api/databases/${db}/automations`)).json().automations.find((a: { id: string }) => a.id === daily.id).runs;
    expect(runs).toMatchObject([{ rowId: null, error: null }]);

    // Past its last day, it stops.
    const later = new Date(first.getTime() + 3 * 86_400_000);
    await app.automations.tick(at(later, 8, 5));
    expect(await rows()).toHaveLength(1);
  });

  it("goes off once when a date arrives", async () => {
    await automation({
      name: "Relance",
      trigger: { type: "date_reached", propertyId: echeance },
      steps: [{ type: "update_row", values: { [note]: "À relancer" } }],
    });
    const pad = (n: number) => String(n).padStart(2, "0");
    const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date(Date.now() + 2 * 86_400_000);
    now.setHours(10, 0, 0, 0);
    const due = await addRow("Loyer", { [echeance]: { start: day(now), end: null } });
    const later = await addRow("Assurance", { [echeance]: { start: `${day(now)}T11:30`, end: null } });
    await app.automations.tick(now);
    await app.automations.tick(now);
    expect((await values(due))[note]).toBe("À relancer");
    expect((await values(later))[note]).toBeNull();
    const runs = (await boris.get(`/api/databases/${db}/automations`)).json().automations[0].runs;
    expect(runs).toHaveLength(1);

    // Moving the date sets it off again, once it arrives.
    await boris.patch(`/api/databases/${db}/rows/${due}`, { values: { [note]: "", [echeance]: { start: `${day(now)}T09:45`, end: null } } });
    await app.automations.tick(now);
    expect((await values(due))[note]).toBe("À relancer");
  });

  it("logs failed steps, checks the trigger, and is only for the database's editors", async () => {
    const failing = (await automation({ trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [payeLe]: "pas une date" } }] })).json()
      .automation;
    await addRow("Gaz");
    await settle();
    const [run] = (await boris.get(`/api/databases/${db}/automations`)).json().automations[0].runs;
    expect(run.error).toMatch(/pas une date/);

    expect((await automation({ trigger: { type: "date_reached", propertyId: note }, steps: [{ type: "update_row", values: {} }] })).statusCode).toBe(400);
    expect(
      (await automation({ trigger: { type: "property_changed", propertyId: "nope", to: null }, steps: [{ type: "update_row", values: {} }] })).statusCode,
    ).toBe(400);
    expect((await automation({ trigger: { type: "row_added" }, steps: [] })).statusCode).toBe(400);

    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
    // A reader may list them (the runs, for an agent with a read-only token), but never changes one, and never sees a webhook's address.
    const hook = (await automation({ enabled: true, trigger: { type: "row_added" }, steps: [{ type: "webhook", url: "https://example.org/secret-path", body: "{}" }] })).json().automation;
    const seen = await alice.get(`/api/databases/${db}/automations`);
    expect(seen.statusCode).toBe(200);
    expect(JSON.stringify(seen.json())).not.toContain("secret-path");
    expect((await alice.post(`/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [{ type: "open", url: "/page/x" }] })).statusCode).toBe(404);
    expect((await alice.put(`/api/automations/${hook.id}`, { trigger: { type: "row_added" }, steps: [{ type: "open", url: "/page/x" }] })).statusCode).toBe(404);
    expect((await boris.delete(`/api/automations/${hook.id}`)).statusCode).toBe(200);
    expect((await alice.delete(`/api/automations/${failing.id}`)).statusCode).toBe(404);
    // Rows Alice can't edit stay out of her reach through an automation she can't set up.
    expect((await boris.delete(`/api/automations/${failing.id}`)).statusCode).toBe(200);
    expect((await boris.get(`/api/databases/${db}/automations`)).json().automations).toEqual([]);
  });
});

describe("automation triggers, conditions and time zones", () => {
  afterEach(() => vi.restoreAllMocks());

  const utcDay = (d: Date) => d.toISOString().slice(0, 10);
  /** As if it had been set up long ago: dates and schedules then count from the start. */
  const madeLongAgo = (id: string) =>
    app.db
      .update(automations)
      .set({ createdAt: new Date(0) })
      .where(eq(automations.id, id))
      .run();
  type Run = { status: string; reason: string | null; rowId: string | null; error: string | null };
  const runsOf = async (id: string) =>
    (await boris.get(`/api/databases/${db}/automations?runs=20`)).json().automations.find((a: { id: string }) => a.id === id).runs as Run[];
  const keysOf = (id: string) =>
    app.db
      .select({ key: automationRuns.key })
      .from(automationRuns)
      .where(eq(automationRuns.automationId, id))
      .all()
      .map((r) => r.key);
  const made = async (body: Record<string, unknown>) => {
    const res = await automation(body);
    expect(res.statusCode, res.body).toBe(200);
    return res.json().automation.id as string;
  };
  const rows = async () => (await boris.get(`/api/databases/${db}`)).json().database.rows as { id: string; title: string; values: Record<string, unknown> }[];

  it("counts days before a date on the calendar of its time zone, and hours off the instant, across a change of summer time", async () => {
    // Paris leaves summer time on October 31, 2027 at 3:00, back to 2:00.
    const dayBefore = await made({
      trigger: { type: "date_reached", propertyId: echeance, offset: { n: 1, unit: "days" } },
      timeZone: "Europe/Paris",
      steps: [{ type: "update_row", values: { [note]: "veille" } }],
    });
    const hoursBefore = await made({
      trigger: { type: "date_reached", propertyId: payeLe, offset: { n: 2, unit: "hours" } },
      timeZone: "Europe/Paris",
      steps: [{ type: "update_row", values: { [statut]: "Payé" } }],
    });
    madeLongAgo(dayBefore);
    madeLongAgo(hoursBefore);
    const row = await addRow("Loyer", { [echeance]: { start: "2027-10-31", end: null }, [payeLe]: { start: "2027-10-31T03:30", end: null } });

    // The day before at 9:00, still summer time (7:00 UTC), though the date itself is at 8:00 UTC.
    await app.automations.tick(new Date("2027-10-30T06:59:00Z"));
    expect((await values(row))[note]).toBeNull();
    await app.automations.tick(new Date("2027-10-30T07:00:00Z"));
    expect((await values(row))[note]).toBe("veille");
    expect(keysOf(dayBefore)).toEqual([`${row}:2027-10-31@1d`]);

    // 3:30 comes after the change (2:30 UTC): two hours before is 0:30 UTC, not 1:30 on the clock.
    await app.automations.tick(new Date("2027-10-31T00:29:00Z"));
    expect((await values(row))[statut]).toBeNull();
    await app.automations.tick(new Date("2027-10-31T00:30:00Z"));
    expect((await values(row))[statut]).toBe("b");
    expect(keysOf(hoursBefore)).toEqual([`${row}:2027-10-31T03:30@2h`]);

    // A week before stays at the time of day too.
    const week = dateTriggerTimes("2027-11-03", { offset: { n: 1, unit: "weeks" } }, "Europe/Paris")!;
    expect(week.at.toISOString()).toBe("2027-11-03T08:00:00.000Z");
    expect(week.fireAt.toISOString()).toBe("2027-10-27T07:00:00.000Z");
    // A time of day for days, and a start written with an offset.
    expect(dateTriggerTimes("2027-11-03", { time: "18:15" }, "Europe/Paris")!.fireAt.toISOString()).toBe("2027-11-03T17:15:00.000Z");
    expect(dateTriggerTimes("2027-11-03T10:00Z", { offset: { n: 1, unit: "days" } }, "Europe/Paris")!.fireAt.toISOString()).toBe("2027-11-02T10:00:00.000Z");
    // At most a year before.
    const yearAndMore = await automation({
      trigger: { type: "date_reached", propertyId: echeance, offset: { n: 53, unit: "weeks" } },
      steps: [{ type: "update_row", values: {} }],
    });
    expect(yearAndMore.statusCode).toBe(400);
  });

  it("keeps the run keys of dates without an offset, so nothing goes off again after an update", async () => {
    const id = await made({ trigger: { type: "date_reached", propertyId: echeance }, steps: [{ type: "update_row", values: { [note]: "relance" } }] });
    madeLongAgo(id);
    const row = await addRow("Assurance", { [echeance]: { start: "2027-03-10", end: null } });
    // The run an older version made for this date.
    app.db
      .insert(automationRuns)
      .values({ id: "older-run", automationId: id, rowId: row, key: `${row}:2027-03-10`, status: "ok" })
      .run();
    await app.automations.tick(new Date(2027, 2, 10, 9, 5));
    expect((await values(row))[note]).toBeNull();
    expect(keysOf(id)).toEqual([`${row}:2027-03-10`]);
    expect(dateRunKey(row, "2027-03-10", { n: 0, unit: "days" })).toBe(`${row}:2027-03-10`);

    // Another date is another key, which goes off once.
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [echeance]: { start: "2027-03-11", end: null } } });
    await app.automations.tick(new Date(2027, 2, 11, 9, 5));
    await app.automations.tick(new Date(2027, 2, 11, 9, 6));
    expect((await values(row))[note]).toBe("relance");
    expect(keysOf(id).sort()).toEqual([`${row}:2027-03-10`, `${row}:2027-03-11`].sort());
  });

  it("goes off ahead of a date once in its window, never for windows already open when it is set up or changed", async () => {
    const now = new Date();
    const day = (days: number) => utcDay(new Date(now.getTime() + days * 86_400_000));
    const body = {
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance, offset: { n: 3, unit: "days" as const } },
      steps: [{ type: "update_row", values: { [note]: "bientôt" } }],
    };
    const old = await made(body);
    madeLongAgo(old);
    const fresh = await made(body);
    const edited = await made(body);
    madeLongAgo(edited);
    expect((await boris.put(`/api/automations/${edited}`, { ...body, name: "Changée" })).statusCode).toBe(200);

    // Due in two days, so three days before has passed; and due yesterday, too late for "before".
    const open = await addRow("Bientôt", { [echeance]: { start: day(2), end: null } });
    await addRow("Passée", { [echeance]: { start: day(-1), end: null } });
    const soon = new Date(now.getTime() + 60_000);
    await app.automations.tick(soon);
    await app.automations.tick(soon);
    // Only the one set up long ago goes off, once: neither a new nor a changed one sends what was already due.
    expect(keysOf(old)).toEqual([`${open}:${day(2)}@3d`]);
    expect(keysOf(fresh)).toEqual([]);
    expect(keysOf(edited)).toEqual([]);

    // A window that opens later goes off for each of them, once.
    const later = await addRow("Plus tard", { [echeance]: { start: day(10), end: null } });
    const { fireAt } = dateTriggerTimes(day(10), body.trigger, "UTC")!;
    await app.automations.tick(new Date(fireAt.getTime() - 60_000));
    expect(keysOf(fresh)).toEqual([]);
    await app.automations.tick(fireAt);
    await app.automations.tick(new Date(fireAt.getTime() + 3600_000));
    for (const id of [old, fresh, edited]) expect(keysOf(id)).toContain(`${later}:${day(10)}@3d`);
    expect(keysOf(fresh)).toHaveLength(1);
    expect(keysOf(old)).toHaveLength(2);
  });

  it("still goes off for a time that came just before a change, and on the date itself whenever it was changed", async () => {
    const body = (offset?: { n: number; unit: string }) => ({
      timeZone: "UTC",
      trigger: { type: "date_reached", propertyId: echeance, ...(offset ? { offset } : {}) },
      steps: [{ type: "update_row", values: { [note]: "{{now}}" } }],
    });
    const changedAt = (id: string, at: string) =>
      app.db
        .update(automations)
        .set({ createdAt: new Date(0), updatedAt: new Date(at) })
        .where(eq(automations.id, id))
        .run();
    const onDay = await made(body());
    const dayBefore = await made(body({ n: 1, unit: "days" }));
    const changedLate = await made(body({ n: 1, unit: "days" }));
    const row = await addRow("Contrat", { [echeance]: { start: "2027-06-10", end: null } });
    // Renamed half a minute after its time, before the minute check read it: that time still counts.
    changedAt(dayBefore, "2027-06-09T09:00:30Z");
    // Changed two hours after its window opened: no burst for it.
    changedAt(changedLate, "2027-06-09T11:00:00Z");
    // On the date itself, a change never counts, as before offsets existed.
    changedAt(onDay, "2027-06-10T12:00:00Z");
    await app.automations.tick(new Date("2027-06-09T09:01:00Z"));
    await app.automations.tick(new Date("2027-06-09T11:01:00Z"));
    expect(keysOf(dayBefore)).toEqual([`${row}:2027-06-10@1d`]);
    expect(keysOf(changedLate)).toEqual([]);
    await app.automations.tick(new Date("2027-06-10T12:01:00Z"));
    expect(keysOf(onDay)).toEqual([`${row}:2027-06-10`]);

    // Only starts near the window are read in a time zone: two days around it, whatever the zone.
    expect(dateTriggerWindow({}, new Date("2027-06-10T12:00:00Z"))).toEqual({ from: "2027-06-08", to: "2027-06-12" });
    expect(dateTriggerWindow({ offset: { n: 1, unit: "weeks" } }, new Date("2027-06-10T12:00:00Z"))).toEqual({ from: "2027-06-08", to: "2027-06-19" });
    // A start written with an offset far from UTC, a day ahead of UTC by its own clock, still goes off.
    const edge = await made({ ...body(), timeZone: "Pacific/Kiritimati" });
    madeLongAgo(edge);
    const far = await addRow("Loin", { [echeance]: { start: "2027-06-12T01:00+14:00", end: null } });
    await app.automations.tick(new Date("2027-06-11T11:00:00Z"));
    expect(keysOf(edge)).toEqual([`${far}:2027-06-12T01:00+14:00`]);
  });

  it("runs only if its row conditions hold, read as filters with options by id and me for its author", async () => {
    const qui = (await boris.post(`/api/databases/${db}/properties`, { name: "Qui", type: "person", config: {} })).json().property.id as string;
    const borisId = await boris.id();
    const mineUnpaid = {
      type: "row",
      filter: {
        mode: "and",
        children: [
          { propertyId: statut, operator: "is_not", value: "b" },
          { propertyId: qui, operator: "contains", value: "me" },
        ],
      },
    };
    const added = await made({ trigger: { type: "row_added" }, conditions: [mineUnpaid], steps: [{ type: "update_row", values: { [note]: "à suivre" } }] });
    const paid = await addRow("Payée", { [statut]: "b", [qui]: [borisId] });
    const nobody = await addRow("Personne", { [statut]: "a" });
    const mine = await addRow("À moi", { [statut]: "a", [qui]: [borisId] });
    await settle();
    expect((await values(paid))[note]).toBeNull();
    expect((await values(nobody))[note]).toBeNull();
    expect((await values(mine))[note]).toBe("à suivre");
    // A change that doesn't meet them leaves no line in the log.
    expect(await runsOf(added)).toMatchObject([{ rowId: mine, status: "ok", reason: null }]);

    // A date's run that doesn't meet them is logged as skipped, once for that date.
    const due = await made({
      trigger: { type: "date_reached", propertyId: echeance },
      conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: statut, operator: "is_not", value: "b" }] } }],
      steps: [{ type: "update_row", values: { [note]: "relancée" } }],
    });
    madeLongAgo(due);
    await boris.patch(`/api/databases/${db}/rows/${paid}`, { values: { [echeance]: { start: "2027-05-03", end: null } } });
    await app.automations.tick(new Date(2027, 4, 3, 9, 1));
    await app.automations.tick(new Date(2027, 4, 3, 9, 2));
    expect(await runsOf(due)).toMatchObject([{ rowId: paid, status: "skipped", reason: "conditions", error: null }]);
    expect((await values(paid))[note]).toBeNull();

    // Conditions name columns that hold their own value, with an operator and a value that fit; not on a schedule.
    const formula = (await boris.post(`/api/databases/${db}/properties`, { name: "Calcul", type: "formula", config: { expression: "1" } })).json().property.id;
    const tried = (filter: unknown) =>
      automation({ trigger: { type: "row_added" }, conditions: [{ type: "row", filter }], steps: [{ type: "update_row", values: {} }] });
    const only = (leaf: unknown) => ({ mode: "and", children: [leaf] });
    expect((await tried(only({ propertyId: "nope", operator: "is_empty" }))).json().error).toBe("bad_condition");
    expect((await tried(only({ propertyId: formula, operator: "is_empty" }))).json().error).toBe("bad_condition");
    expect((await tried(only({ propertyId: statut, operator: "is" }))).json().error).toBe("bad_condition");
    expect((await tried(only({ propertyId: statut, operator: "contains_id", value: "6f1d1f80-7d3a-4f63-a3c1-0f2b6c0d9e11" }))).statusCode).toBe(400);
    const tooMany = await automation({ trigger: { type: "row_added" }, conditions: Array(6).fill(mineUnpaid), steps: [{ type: "update_row", values: {} }] });
    expect(tooMany.statusCode).toBe(400);
    const scheduled = await automation({
      trigger: { type: "schedule", frequency: "daily", time: "08:00", timeZone: "Europe/Paris", startDate: "2027-01-04" },
      conditions: [mineUnpaid],
      steps: [{ type: "add_row", databaseId: db, values: {} }],
    });
    expect(scheduled.json().error).toBe("bad_condition");
  });

  it("checks the weather forecast at a place, offers it to the steps, and skips when there is none", async () => {
    const lyon = { name: "Lyon", latitude: 45.76, longitude: 4.84 };
    const rain = { type: "weather", place: lyon, day: 1, is: "rain" };
    const body = {
      trigger: { type: "row_added" },
      conditions: [rain],
      steps: [{ type: "update_row", values: { [note]: "{{weather.summary}} à {{weather.place}} le {{weather.date}} : {{weather.min}} à {{weather.max}} °C" } }],
    };
    // Only while administrators have the weather on.
    const off = await automation(body);
    expect(off.statusCode).toBe(400);
    expect(off.json().error).toBe("weather_off");
    expect((await boris.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);

    const forecast: WeatherForecast = {
      current: { temperature: 4, apparentTemperature: 2, weatherCode: 3, windSpeed: 10 },
      days: [
        { date: "2027-01-01", weatherCode: 3, max: 6, min: 1 },
        { date: "2027-01-02", weatherCode: 61, max: 9.6, min: 3.4 },
      ],
    };
    const asked = vi.spyOn(app.weather, "forecast").mockResolvedValue(forecast);
    const wet = await made(body);
    const today = await made({ ...body, conditions: [{ ...rain, day: 0 }] });
    const row = await addRow("Pique-nique");
    await settle();
    expect((await values(row))[note]).toBe("Pluie à Lyon le 2027-01-02 : 3 à 10 °C");
    expect(asked).toHaveBeenCalledWith(45.76, 4.84);
    // Cloudy today: no rain, no line.
    expect(await runsOf(today)).toEqual([]);
    // A temperature needs a value.
    expect((await automation({ ...body, conditions: [{ ...rain, is: "max_above" }] })).statusCode).toBe(400);
    expect((await automation({ ...body, conditions: [{ ...rain, is: "max_above", value: 8 }] })).statusCode).toBe(200);

    // No answer from the forecast, or the weather turned off since: skipped, which is no failure.
    asked.mockRejectedValue(new Error("offline"));
    await addRow("Sans réseau");
    await settle();
    expect((await runsOf(wet))[0]).toMatchObject({ status: "skipped", reason: "weather_unavailable", error: null });
    asked.mockResolvedValue(forecast);
    await boris.put("/api/admin/settings", { weather: false });
    await addRow("Météo coupée");
    await settle();
    expect((await runsOf(wet)).map((r) => r.reason)).toEqual(["weather_unavailable", "weather_unavailable", null]);

    // Readers see that it checks the weather, not where.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
    const seen = (await alice.get(`/api/databases/${db}/automations`)).json().automations;
    // Someone who may not change it learns that there is a condition, and nothing of what it asks.
    expect(seen[0].conditions).toEqual([{ type: "weather" }]);
    expect(JSON.stringify(seen)).not.toContain("Lyon");
  });

  it("reads {{today}}, {{now}} and relative dates in its own time zone, whatever the server's", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      // 1:00 on January 2 at Kiritimati (UTC+14) is still January 1 in UTC.
      const at = zonedInstant(2027, 1, 2, 1, 0, "Pacific/Kiritimati");
      expect(at.toISOString()).toBe("2027-01-01T11:00:00.000Z");
      // A schedule that names no other zone reads its own.
      const daily = await made({
        trigger: { type: "schedule", frequency: "daily", time: "01:00", timeZone: "Pacific/Kiritimati", startDate: "2027-01-02" },
        steps: [{ type: "add_row", databaseId: db, values: { [note]: "{{today}} {{now}}" } }],
      });
      madeLongAgo(daily);
      // "Is today" in a condition is today there.
      const dated = await made({
        timeZone: "Pacific/Kiritimati",
        trigger: { type: "date_reached", propertyId: payeLe },
        conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: echeance, operator: "is", value: "today" }] } }],
        steps: [{ type: "update_row", values: { [statut]: "Payé" } }],
      });
      madeLongAgo(dated);
      const row = await addRow("Aujourd'hui là-bas", { [payeLe]: { start: "2027-01-02T01:00", end: null }, [echeance]: { start: "2027-01-02", end: null } });
      await app.automations.tick(at);
      expect((await rows()).find((r) => r.id !== row)?.values[note]).toBe("2027-01-02 2027-01-02T01:00");
      expect((await values(row))[statut]).toBe("b");

      // A change's run reads the automation's zone too.
      await made({
        timeZone: "Pacific/Kiritimati",
        trigger: { type: "property_changed", propertyId: statut, to: null },
        steps: [{ type: "update_row", values: { [note]: "{{today}}" } }],
      });
      const before = dayIn(new Date(), "Pacific/Kiritimati");
      const other = await addRow("Maintenant");
      await boris.patch(`/api/databases/${db}/rows/${other}`, { values: { [statut]: "a" } });
      await settle();
      expect([before, dayIn(new Date(), "Pacific/Kiritimati")]).toContain((await values(other))[note]);
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });

  it("counts only changes from the origins its trigger names", async () => {
    await made({ trigger: { type: "row_added", from: ["form"] }, steps: [{ type: "update_row", values: { [note]: "formulaire" } }] });
    await made({ trigger: { type: "row_added", from: ["person"] }, steps: [{ type: "update_row", values: { [statut]: "À payer" } }] });
    const title = (await boris.get(`/api/databases/${db}`)).json().database.properties.find((p: { type: string }) => p.type === "title").id;
    const { form } = (await boris.put(`/api/databases/${db}/form`, {})).json();
    const answered = await new Client(app).post(`/api/database-forms/${form.token}`, { now: "2027-01-01T10:00", answers: { [title]: "Réponse" } });
    expect(answered.statusCode, answered.body).toBe(200);
    const byHand = await addRow("À la main");
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const scripted = await new Client(app).post(`/api/databases/${db}/rows`, { title: "Script", values: {} }, { authorization: `Bearer ${token}` });
    expect(scripted.statusCode, scripted.body).toBe(200);
    await settle();
    const answer = (await rows()).find((r) => r.title === "Réponse")!;
    expect(answer.values).toMatchObject({ [note]: "formulaire", [statut]: null });
    expect(await values(byHand)).toMatchObject({ [note]: null, [statut]: "a" });
    expect(await values(scripted.json().row.id)).toMatchObject({ [note]: null, [statut]: null });
  });

  it("runs a scheduled automation now, for the person it runs as alone", async () => {
    const schedule = { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2027-01-04" };
    const weekly = await made({ enabled: false, trigger: schedule, steps: [{ type: "add_row", databaseId: db, values: { [note]: "maintenant" } }] });
    const res = await boris.post(`/api/automations/${weekly}/run`, {});
    expect(res.statusCode, res.body).toBe(200);
    await settle();
    expect(await runsOf(weekly)).toMatchObject([{ status: "ok", rowId: null }]);
    expect((await rows()).map((r) => r.values[note])).toEqual(["maintenant"]);
    // Only a schedule.
    const onRow = await made({ trigger: { type: "row_added" }, steps: [{ type: "update_row", values: {} }] });
    expect((await boris.post(`/api/automations/${onRow}/run`, {})).json().error).toBe("not_scheduled");

    // Another editor may not run it as its author, nor an administrator theirs.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "editor" });
    expect((await alice.post(`/api/automations/${weekly}/run`, {})).statusCode).toBe(403);
    const theirs = { trigger: schedule, steps: [{ type: "add_row", databaseId: db, values: {} }] };
    const hers = (await alice.post(`/api/databases/${db}/automations`, theirs)).json().automation.id;
    expect((await alice.post(`/api/automations/${hers}/run`, {})).statusCode).toBe(200);
    expect((await boris.post(`/api/automations/${hers}/run`, {})).json().error).toBe("not_author");
    // Not with an API token, nor for a reader.
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    expect((await new Client(app).post(`/api/automations/${weekly}/run`, {}, { authorization: `Bearer ${token}` })).statusCode).toBe(403);
    await boris.put(`/api/pages/${db}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/automations/${hers}/run`, {})).statusCode).toBe(404);
  });

  it("tells someone who runs them too often so in their language", async () => {
    const schedule = { type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2027-01-04" };
    const again = async (client: Client, id: string) => {
      for (let i = 0; i < 6; i++) expect((await client.post(`/api/automations/${id}/run`, {})).statusCode).toBe(200);
      const res = await client.post(`/api/automations/${id}/run`, {});
      return { status: res.statusCode, body: res.json(), wait: res.headers["retry-after"] };
    };
    const steps = [{ type: "add_row", databaseId: db, values: {} }];
    const said = await again(boris, await made({ trigger: schedule, steps }));
    expect(said).toMatchObject({ status: 429, body: { error: "too_many_requests", message: "Trop de requêtes\u00a0: attendez une minute et réessayez." } });
    expect(Number(said.wait)).toBeGreaterThan(0);
    const dora = await inviteUser(app, boris, { name: "Dora", email: "dora@example.com", password: "dora-password", locale: "de" });
    await boris.put(`/api/pages/${db}/shares`, { userId: await dora.id(), role: "editor" });
    const hers = (await dora.post(`/api/databases/${db}/automations`, { trigger: schedule, steps })).json().automation.id;
    expect((await again(dora, hers)).body.message).toBe("Zu viele Anfragen: Warte eine Minute und versuche es erneut.");
  });

  it("watches options by id, offers columns by id, and keeps conditions and the time zone an update leaves out", async () => {
    const empty = { type: "row", filter: { mode: "and", children: [{ propertyId: note, operator: "is_empty" }] } };
    const body = {
      trigger: { type: "property_changed", propertyId: statut, to: "b" },
      steps: [{ type: "update_row", values: { [note]: `{{row.${statut}}} ({{row.Statut}})` } }],
    };
    const id = await made({ ...body, timeZone: "Europe/Paris", conditions: [empty] });
    // Renaming the option changes nothing to what it watches.
    const renamed = await boris.patch(`/api/databases/${db}/properties/${statut}`, {
      config: {
        options: [
          { id: "a", name: "À payer" },
          { id: "b", name: "Réglée" },
        ],
      },
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    const row = await addRow("Gaz", { [statut]: "a" });
    await boris.patch(`/api/databases/${db}/rows/${row}`, { values: { [statut]: "b" } });
    await settle();
    expect((await values(row))[note]).toBe("Réglée (Réglée)");

    // Left out, conditions and the time zone stay; [] and null remove them.
    const put = (more: Record<string, unknown>) => boris.put(`/api/automations/${id}`, { ...body, ...more });
    expect((await put({})).json().automation).toMatchObject({ timeZone: "Europe/Paris", conditions: [empty] });
    expect((await put({ conditions: [], timeZone: null })).json().automation).toMatchObject({ timeZone: null, conditions: [] });
    expect((await put({ timeZone: "Mars/Olympus_Mons" })).json().error).toBe("bad_time_zone");
    expect(app.db.select({ updatedAt: automations.updatedAt }).from(automations).where(eq(automations.id, id)).get()?.updatedAt).toBeInstanceOf(Date);

    // A removed row can be read, not changed.
    expect((await automation({ trigger: { type: "row_removed" }, steps: [{ type: "update_row", values: {} }] })).json().error).toBe("bad_step");
    const removed = await automation({ trigger: { type: "row_removed", from: ["integration"] }, steps: [{ type: "add_row", databaseId: db, values: {} }] });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json().automation.trigger).toEqual({ type: "row_removed", from: ["integration"] });
  });

  it("reads a removed row as it was, for its conditions, {{row.*}} and the people of its columns, and never writes into it", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    await boris.put(`/api/pages/${db}/shares`, { userId: aliceId, role: "viewer" });
    const qui = (await boris.post(`/api/databases/${db}/properties`, { name: "Qui", type: "person", config: {} })).json().property.id as string;
    const id = await made({
      enabled: true,
      trigger: { type: "row_removed", from: ["person"] },
      conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: statut, operator: "is", value: "b" }] } }],
      steps: [
        { type: "add_row", databaseId: db, values: { [note]: `{{row.title}} : {{row.Statut}} ({{row.${statut}}})` } },
        { type: "notify", to: [{ kind: "people", propertyId: qui }], title: "{{row.title}} retirée" },
      ],
    });
    const borisId = await boris.id();
    // As the routes that move rows to the trash report it (automation-removed.test.ts): the row is taken first, then
    // trashed, here with any origin.
    const remove = async (rowId: string, origin: ChangeOrigin = "person") => {
      const row = removedRow(app.db, db, rowId)!;
      app.db.update(pages).set({ deletedAt: new Date(), deletedBy: borisId }).where(eq(pages.id, rowId)).run();
      await app.automations.rowRemoved({ databaseId: db, rowId, row, origin, actorId: borisId, pluginId: null });
      await settle();
    };
    const paid = await addRow("Facture payée", { [statut]: "b", [qui]: [aliceId] });
    await remove(await addRow("Facture due", { [statut]: "a", [qui]: [aliceId] }));
    await remove(await addRow("Synchronisée", { [statut]: "b", [qui]: [aliceId] }), "integration");
    await remove(paid);
    // Only the paid row removed by a person meets them; the steps read it as it was.
    expect((await rows()).map((r) => r.values[note])).toEqual(["Facture payée : Payé (Payé)"]);
    expect(await runsOf(id)).toMatchObject([{ rowId: paid, status: "ok", reason: null }]);
    // The notice leads to the database, as the row is in the trash.
    const told = ((await alice.get("/api/comments/notifications")).json().notifications as { kind: string; pageId: string; title: string }[]).filter(
      (n) => n.kind === "automation",
    );
    expect(told).toMatchObject([{ pageId: db, title: "Facture payée retirée" }]);

    // Nothing writes into it: neither a change of the row nor text added to it.
    const into = await automation({ trigger: { type: "row_removed" }, steps: [{ type: "append_page", content: "Retirée" }] });
    expect(into.json().error).toBe("bad_step");
    const elsewhere = await automation({ trigger: { type: "row_removed" }, steps: [{ type: "append_page", pageId: db, content: "{{row.title}}" }] });
    expect(elsewhere.statusCode, elsewhere.body).toBe(200);
  });
});

describe("routines without a database", () => {
  let alex: Client;
  let alexId: string;
  let ideas: string;
  let title: string;

  beforeEach(async () => {
    alex = await inviteUser(app, boris, { name: "Alex", email: "alex@example.com", password: "a-long-password", locale: "en" });
    alexId = await alex.id();
    const made = (await alex.post("/api/databases", { workspaceId: await alex.personalWorkspace(), parentId: null, title: "Ideas" })).json().database;
    ideas = made.id;
    title = (made.properties as { id: string; type: string }[]).find((p) => p.type === "title")!.id;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const daily = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
  /** The day after its first one, at this time: what the minute check is told. */
  const at = (day: number, hhmm = "08:00") => new Date(`2027-01-0${day}T${hhmm}:00Z`);
  /** A routine of Alex's, as it is stored: made before its schedule begins. */
  function personal(values: Partial<typeof automations.$inferInsert> = {}): string {
    const id = randomUUID();
    app.db.insert(automations).values({ id, databaseId: null, name: "Morning", trigger: daily, steps: [], createdBy: alexId, createdAt: new Date(0), ...values }).run();
    return id;
  }
  const addsIdea = (text: string) => ({ type: "add_row", databaseId: ideas, values: { [title]: text } });
  const titles = async () => ((await alex.get(`/api/databases/${ideas}`)).json().database.rows as { title: string }[]).map((r) => r.title);
  const stored = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
  const lines = (id: string) => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).orderBy(asc(automationRuns.createdAt)).all();
  type Entry = { kind: string; pageId: string | null; link: string | null; pageTitle: string; title: string; excerpt: string };
  const feed = async (c: Client) => (await c.get("/api/comments/notifications")).json().notifications as Entry[];
  const inFeed = (id: string) => app.db.select().from(automationNotices).where(eq(automationNotices.automationId, id)).all();

  it("runs one on its schedule, once per time, into a database its owner can edit", async () => {
    const id = personal({ steps: [addsIdea("{{today}} {{now}}{{row.title}}")] });
    await app.automations.tick(at(4, "07:59"));
    expect(lines(id)).toEqual([]);
    await app.automations.tick(at(4));
    await app.automations.tick(at(4, "08:01"));
    expect(await titles()).toEqual(["2027-01-04 2027-01-04T08:00"]);
    expect(lines(id)).toMatchObject([{ status: "ok", rowId: null, key: "schedule:2027-01-04T08:00:00.000Z", error: null }]);
    await app.automations.tick(at(5, "08:01"));
    expect(await titles()).toHaveLength(2);
    // It tells nobody by itself, and no database lists it.
    expect(await feed(alex)).toEqual([]);
    expect((await alex.get(`/api/databases/${ideas}/automations`)).json().automations).toEqual([]);

    // Its owner's rights are read when it runs: a database that isn't theirs any more fails the step.
    app.db.update(automations).set({ steps: [{ type: "add_row", databaseId: db, values: {} }] }).where(eq(automations.id, id)).run();
    await app.automations.tick(at(6, "08:02"));
    expect(lines(id).at(-1)).toMatchObject({ status: "error", error: expect.stringMatching(/^Step 1/) });
  });

  it("goes on with a run that a stop left in the queue", async () => {
    const id = personal({ steps: [addsIdea("Queued")] });
    app.db.insert(automationRuns).values({ id: "left", automationId: id, rowId: null, key: "schedule:2027-01-04T08:00:00.000Z", status: "queued", createdAt: at(4) }).run();
    app.db.insert(automationRuns).values({ id: "by-hand", automationId: id, rowId: null, status: "queued", createdAt: at(4) }).run();
    app.db.insert(automationRuns).values({ id: "cut", automationId: id, rowId: null, status: "running", createdAt: at(4) }).run();
    await app.automations.tick(at(4, "08:01"));
    expect(await titles()).toEqual(["Queued", "Queued"]);
    expect(Object.fromEntries(lines(id).map((l) => [l.id, l.status]))).toEqual({ left: "ok", "by-hand": "ok", cut: "error" });
  });

  it("fails while its owner is disabled or a guest, which is told in the feed and opens the routine", async () => {
    const id = personal({ steps: [addsIdea("Never")] });
    app.db.update(users).set({ disabled: true }).where(eq(users.id, alexId)).run();
    await app.automations.tick(at(4));
    expect(lines(id)).toMatchObject([{ status: "error", error: expect.stringContaining("no longer has an account") }]);
    expect(inFeed(id)).toEqual([]);

    app.db.update(users).set({ disabled: false, role: "guest" }).where(eq(users.id, alexId)).run();
    // Counted from here, as after a good run.
    app.db.update(automations).set({ updatedAt: new Date() }).where(eq(automations.id, id)).run();
    const failed = await app.automations.runNow(stored(id));
    await settle();
    expect(lines(id).find((l) => l.id === failed)).toMatchObject({ status: "error", error: "Guests can't have routines of their own." });
    expect(inFeed(id)).toMatchObject([{ userId: alexId, key: `failed:${failed}`, kind: "system" }]);
    expect(await feed(alex)).toMatchObject([
      { kind: "system", pageId: null, link: `/routines/${id}?tab=history&run=${failed}`, pageTitle: "Morning", title: "Routine “Morning” failed", excerpt: expect.stringContaining("Guests can't have routines") },
    ]);

    // After five in a row over half an hour it is paused, says so without naming a database, and the log says it is somebody's own.
    for (let i = 0; i < 3; i++) await app.automations.runNow(stored(id));
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + PAUSE_TIME });
    await app.automations.runNow(stored(id));
    await settle();
    expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "errors" });
    const paused = (await feed(alex)).find((n) => n.title.includes("paused"))!;
    expect(paused).toMatchObject({ kind: "system", pageId: null, link: `/routines/${id}?tab=history` });
    expect(paused.excerpt).toContain("failed 5 times in a row");
    expect(paused.excerpt).not.toContain("database");
    expect(inFeed(id).map((n) => n.key).sort()).toEqual([`failed:${failed}`, `paused:${id}`]);
    const logged = app.db.select().from(auditEvents).where(like(auditEvents.action, "automation.%")).all();
    // Its name is its owner's alone.
    expect(logged).toMatchObject([{ action: "automation.paused", targetId: id, targetLabel: null, details: { personal: true } }]);
    expect(await titles()).toEqual([]);
    expect(await feed(boris)).toEqual([]);
  });

  it("still tells about a page when a database's routine has one, and its owner of its failures in the feed", async () => {
    const res = await automation({ name: "Relance", enabled: true, trigger: { type: "row_added" }, steps: [{ type: "notify", to: [{ kind: "users", userIds: [alexId] }, { kind: "runner" }], title: "Ajoutée : {{row.title}}" }] });
    const id = res.json().automation.id as string;
    await boris.put(`/api/pages/${db}/shares`, { userId: alexId, role: "viewer" });
    // By a script: the author of the change is told nothing of it otherwise.
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
    const added = await new Client(app).post(`/api/databases/${db}/rows`, { title: "EDF", values: {} }, { authorization: `Bearer ${token}` });
    const row = added.json().row.id as string;
    await settle();
    for (const c of [alex, boris]) expect(await feed(c)).toMatchObject([{ kind: "automation", pageId: row, title: "Ajoutée : EDF" }]);
    expect(inFeed(id)).toEqual([]);

    app.db.update(automations).set({ steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] }).where(eq(automations.id, id)).run();
    await addRow("Eau");
    await settle();
    expect((await feed(boris))[0]).toMatchObject({ kind: "system", pageId: null, link: expect.stringContaining(`/routines/${id}?tab=history&run=`), pageTitle: "Relance", title: "La routine «\u00a0Relance\u00a0» a échoué" });
    expect(await feed(alex)).toHaveLength(1);
  });

  it("lists a routine whose trigger it doesn't know as off, and never runs it", async () => {
    const good = (await automation({ name: "Bonne", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "vue" } }] })).json().automation.id;
    const odd = (await automation({ name: "Autre", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "jamais" } }] })).json().automation.id;
    app.db.update(automations).set({ trigger: { type: "full_moon", at: 3 }, access: { edit: "someone" } }).where(eq(automations.id, odd)).run();
    app.db.update(automations).set({ access: { edit: "owner", ask: false }, runCounts: { day: [1, 2] } }).where(eq(automations.id, good)).run();
    const line = { id: "past", automationId: odd, rowId: null, status: "error", error: "x", outcome: { rows: 2 }, held: { ai: { text: "Not for the list" }, at: "2027-01-04" } };
    app.db.insert(automationRuns).values(line).run();
    const row = await addRow("EDF");
    await settle();
    await app.automations.tick(new Date());
    expect((await values(row))[note]).toBe("vue");

    const res = await boris.get(`/api/databases/${db}/automations`);
    expect(res.statusCode, res.body).toBe(200);
    const list = res.json().automations;
    expect(list).toMatchObject([
      { id: good, enabled: true, trigger: { type: "row_added" }, access: { edit: "owner", ask: false }, runs: [{ status: "ok", outcome: { updated: 1 } }] },
      // What can't be read of who may change it lets nobody but the owner in.
      { id: odd, enabled: false, trigger: { type: "unreadable" }, access: { edit: "owner", ask: true }, runs: [{ id: "past", status: "error", outcome: { rows: 2 } }] },
    ]);
    // Neither how often it ran nor a result that waits is anything the list says.
    expect(res.body).not.toMatch(/runCounts|held|Not for the list/);

    // By hand, a past run of it runs nothing either, and sending the trigger back is refused.
    expect((await boris.post(`/api/automations/${odd}/run`, { runId: "past" })).statusCode).toBe(200);
    expect(lines(odd).at(-1)).toMatchObject({ status: "skipped", error: "nothing" });
    expect((await boris.put(`/api/automations/${odd}`, { name: "Autre", trigger: list[1].trigger, steps: list[1].steps })).statusCode).toBe(400);
    expect(stored(odd).trigger).toEqual({ type: "full_moon", at: 3 });
  });

  it("lists a step it can't read in its place, and refuses to save it back instead of losing it", async () => {
    const short = (await boris.post(`/api/databases/${db}/properties`, { name: "A", type: "text", config: {} })).json().property.id as string;
    const steps = [
      { type: "add_row", databaseId: db, values: {} },
      { type: "notify", to: [{ kind: "users", userIds: [alexId] }], title: "{{row.A}}".repeat(20) },
      { type: "update_row", values: { [note]: "vue" } },
    ];
    const body = { name: "Relance", enabled: true, trigger: { type: "row_added" }, steps };
    const id = (await automation(body)).json().automation.id as string;
    // The steps follow the column's new name, which makes the title longer than a title may be.
    const renamed = await boris.patch(`/api/databases/${db}/properties/${short}`, { name: "A column with a much longer name than before" });
    expect(renamed.statusCode, renamed.body).toBe(200);
    const kept = stored(id).steps as { type: string; title?: string }[];
    expect(kept[1]!.title!.length).toBeGreaterThan(NOTIFY_TITLE_MAX);

    const listed = async (c: Client) => (await c.get(`/api/databases/${db}/automations`)).json().automations[0];
    const seen = await listed(boris);
    expect(seen).toMatchObject({ id, enabled: true, trigger: { type: "row_added" } });
    // Nothing of what is stored goes with it, to an editor either.
    expect(seen.steps).toEqual([expect.objectContaining({ type: "add_row" }), { type: "unreadable" }, expect.objectContaining({ type: "update_row" })]);
    await boris.put(`/api/pages/${db}/shares`, { userId: alexId, role: "viewer" });
    expect((await listed(alex)).steps.map((s: { type: string }) => s.type)).toEqual(["add_row", "unreadable", "update_row"]);

    const refused = await boris.put(`/api/automations/${id}`, { name: "Renamed", trigger: seen.trigger, steps: seen.steps });
    expect([refused.statusCode, refused.json().error]).toEqual([400, "invalid_input"]);
    expect(stored(id)).toMatchObject({ name: "Relance", steps: kept });
    // Turning it off and on keeps the step too, and other steps take its place when someone says so.
    for (const enabled of [false, true]) expect((await boris.post(`/api/automations/${id}/enabled`, { enabled })).statusCode).toBe(200);
    expect(stored(id).steps).toEqual(kept);
    expect((await boris.put(`/api/automations/${id}`, { ...body, steps: [seen.steps[0], seen.steps[2]] })).statusCode).toBe(200);
    expect((await listed(boris)).steps.map((s: { type: string }) => s.type)).toEqual(["add_row", "update_row"]);
  });

  it("tells its owner of rain at a place, only when it is forecast", async () => {
    expect((await boris.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
    const day = (weatherCode: number) => ({ date: "2027-01-04", weatherCode, max: 9.6, min: 3.4 });
    const forecast = (weatherCode: number): WeatherForecast => ({ current: { temperature: 4, apparentTemperature: 2, weatherCode, windSpeed: 10 }, days: [day(weatherCode)] });
    const asked = vi.spyOn(app.weather, "forecast").mockResolvedValue(forecast(61));
    const id = personal({
      name: "Umbrella",
      conditions: [{ type: "weather", place: { name: "Lyon", latitude: 45.76, longitude: 4.84 }, day: 0, is: "rain" }],
      steps: [{ type: "notify", to: [{ kind: "runner" }], title: "{{weather.summary}} in {{weather.place}}", body: "{{weather.min}} to {{weather.max}} °C" }],
    });
    await app.automations.tick(at(4));
    expect(asked).toHaveBeenCalledWith(45.76, 4.84);
    expect(await feed(alex)).toMatchObject([{ kind: "automation", pageId: null, link: `/routines/${id}?tab=history`, pageTitle: "Umbrella", title: "Rain in Lyon", excerpt: "3 to 10 °C" }]);

    // Dry the next day, and no answer the day after: skipped, which is no failure, and nothing is sent.
    asked.mockResolvedValue(forecast(0));
    await app.automations.tick(at(5, "08:01"));
    asked.mockRejectedValue(new Error("offline"));
    // The clock is the test's too: whether a further try comes in time is asked of it, not of the day the test runs on.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now: at(6, "08:02") });
    await app.automations.tick(at(6, "08:02"));
    // A forecast that doesn't answer is asked again three times, in case the network is only away for a moment.
    expect(lines(id).at(-1)).toMatchObject({ status: "queued" });
    for (const minutes of [5, 15, 45]) {
      await vi.advanceTimersByTimeAsync(minutes * 60_000);
      await settle();
    }
    vi.useRealTimers();
    expect(lines(id).map((l) => [l.status, l.error])).toEqual([
      ["ok", null],
      ["skipped", "conditions"],
      ["skipped", "weather_unavailable"],
    ]);
    expect(await feed(alex)).toHaveLength(1);
    // A condition about a row never holds where there is none.
    const odd = personal({ conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: note, operator: "is_empty" }] } }], steps: [addsIdea("Never")] });
    await app.automations.tick(at(4));
    expect(lines(odd)).toMatchObject([{ status: "skipped", error: "conditions" }]);
  });

  it("gives the id of the line of a run by hand, and none when there is nothing to run", async () => {
    const id = personal({ enabled: false, steps: [addsIdea("By hand")] });
    const first = await app.automations.runNow(stored(id));
    expect(lines(id)).toMatchObject([{ id: first, status: "ok" }]);
    const again = await app.automations.runAgain(stored(id), { rowId: null });
    expect(again).not.toBe(first);
    expect(lines(id).map((l) => l.id).sort()).toEqual([first, again].sort());
    expect(await titles()).toEqual(["By hand", "By hand"]);
    // A run that finds its condition unmet has a line all the same.
    app.db.update(automations).set({ conditions: "unreadable" }).where(eq(automations.id, id)).run();
    const skipped = await app.automations.runNow(stored(id));
    expect(lines(id).find((l) => l.id === skipped)).toMatchObject({ status: "skipped", error: "conditions" });
    // There is no row without a database.
    expect(await app.automations.runAgain(stored(id), { rowId: "row" })).toBeNull();

    const onRow = (await automation({ trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { [note]: "vue" } }] })).json().automation.id;
    const row = await addRow("EDF");
    await settle();
    const [ran] = lines(onRow);
    const more = await app.automations.runAgain(stored(onRow), ran!);
    expect(lines(onRow).find((l) => l.id === more)).toMatchObject({ rowId: row, status: "ok" });
    await boris.delete(`/api/pages/${row}`);
    const count = lines(onRow).length;
    expect(await app.automations.runAgain(stored(onRow), ran!)).toBeNull();
    expect(lines(onRow)).toHaveLength(count);
  });

  it("asks an AI step with nothing of a row or a database, and joins a run by hand to the one that waits its turn", async () => {
    expect((await boris.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
    const sources = { row: true, rowUrl: "p", viewId: null, workspace: false, web: false, domains: [] };
    const steps = [{ type: "ai", instructions: "Write a line for {{today}}.", sources, depth: "quick", output: { kind: "text" } }, { type: "notify", to: [{ kind: "runner" }], title: "{{ai.text}}" }];
    const id = personal({ steps });
    const start = vi.spyOn(app.aiRuns, "start").mockResolvedValue({} as never);
    const first = await app.automations.runNow(stored(id));
    expect(lines(id)).toMatchObject([{ id: first, status: "waiting", rowId: null }]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(start.mock.calls[0]![0]).toBe(alexId);
    expect(start.mock.calls[0]![1]).toMatchObject({ origin: "automation", originId: id, originKey: first, request: { data: [], rowUrl: null } });

    // The service wants a moment between two runs: the next one waits its turn, and one more by hand is that same run.
    start.mockRejectedValue(new HttpError(429, "ai_run_limit", "Later", { limit: "cool_down", retryAfter: 60 }));
    const second = await app.automations.runNow(stored(id));
    expect(lines(id).find((l) => l.id === second)).toMatchObject({ status: "queued" });
    expect(await app.automations.runNow(stored(id))).toBe(second);
    expect(lines(id)).toHaveLength(2);
  });

  it("is changed, turned off, run and deleted by its owner in the app, and does not exist for anyone else", async () => {
    const id = personal({ steps: [addsIdea("Mine")] });
    const body = { name: "Evening", trigger: daily, steps: [addsIdea("Mine too")] };
    const spaces = [await alex.personalWorkspace()];
    const token = (await alex.post("/api/tokens", { name: "Script", workspaceIds: spaces, readOnly: false, expiresInDays: null })).json().token as string;
    expect(token).toBeTruthy();
    const script = { authorization: `Bearer ${token}` };
    for (const [who, client, headers] of [["an administrator", boris, {}], ["a token", new Client(app), script]] as const) {
      expect((await client.request("PUT", `/api/automations/${id}`, body, headers)).statusCode, who).toBe(404);
      expect((await client.request("POST", `/api/automations/${id}/enabled`, { enabled: false }, headers)).statusCode, who).toBe(404);
      expect((await client.request("DELETE", `/api/automations/${id}`, undefined, headers)).statusCode, who).toBe(404);
    }
    expect((await boris.post(`/api/automations/${id}/run`, {})).statusCode).toBe(404);
    expect(stored(id)).toMatchObject({ name: "Morning", enabled: true, createdBy: alexId });

    const saved = await alex.put(`/api/automations/${id}`, body);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json().automation).toMatchObject({ databaseId: null, name: "Evening", access: { edit: "editors", ask: false } });
    // Nothing about rows, which it doesn't have.
    for (const change of [{ trigger: { type: "row_added" } }, { trigger: { type: "date_reached", propertyId: echeance } }, { steps: [{ type: "update_row", values: {} }] }])
      expect((await alex.put(`/api/automations/${id}`, { ...body, ...change })).statusCode).toBe(400);
    expect((await alex.post(`/api/automations/${id}/run`, {})).statusCode).toBe(200);
    await settle();
    expect(await titles()).toEqual(["Mine too"]);
    expect((await alex.post(`/api/automations/${id}/enabled`, { enabled: false })).json().automation.enabled).toBe(false);
    expect((await alex.delete(`/api/automations/${id}`)).statusCode).toBe(200);
    expect(app.db.select().from(automations).where(eq(automations.id, id)).get()).toBeUndefined();
    const logged = app.db.select().from(auditEvents).where(like(auditEvents.action, "automation.%")).orderBy(asc(auditEvents.createdAt), asc(auditEvents.id)).all();
    expect(logged.map((e) => [e.action, e.details])).toEqual([
      ["automation.changed", { personal: true, keys: expect.arrayContaining(["name", "steps"]) }],
      ["automation.disabled", { personal: true }],
      ["automation.deleted", { personal: true }],
    ]);
    // Administrators read the log: it doesn't tell them what somebody's own routine is called.
    expect(logged.map((e) => [e.targetId, e.targetLabel])).toEqual(logged.map(() => [id, null]));
    expect((await boris.get("/api/admin/audit/export")).body).not.toMatch(/Morning|Evening/);
  });

  it("names its AI runs to its owner, with no page to open", async () => {
    const mine = personal();
    const theirs = personal({ name: "Not Alex's", createdBy: await boris.id() });
    const run = (originId: string, key: string) =>
      app.db.insert(aiRuns).values({ id: key, userId: alexId, origin: "automation", originId, originKey: key, recipe: "task", input: {}, status: "done" }).run();
    run(mine, "r1");
    run(theirs, "r2");
    const res = await alex.get("/api/ai/runs");
    expect(res.statusCode, res.body).toBe(200);
    const list = res.json().runs as { id: string; title: string | null; pageId: string | null }[];
    expect(Object.fromEntries(list.map((r) => [r.id, [r.title, r.pageId]]))).toEqual({ r1: ["Morning", null], r2: [null, null] });
  });
});

describe("calculations in the steps a token saves", () => {
  let team: string;
  let shared: string;
  /** A database of the team's space with its view, and the view of the database "Factures", in another space. */
  let near: string;
  let far: string;
  let bearer: { authorization: string };

  beforeEach(async () => {
    team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
    const made = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Journal" })).json().database;
    shared = made.id;
    near = made.views[0].id;
    far = (await boris.get(`/api/databases/${db}`)).json().database.views[0].id;
    // A token for the team's space alone, whose routines all the same run with every right of its owner.
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json();
    bearer = { authorization: `Bearer ${token}` };
  });

  const body = (view: string, more: Record<string, unknown> = {}) => ({
    trigger: { type: "row_added" },
    steps: [{ type: "append_page", pageId: null, content: `Total: {{ CALC.${view}.count_all }}` }],
    ...more,
  });
  const byToken = async (method: string, url: string, sent: unknown) => {
    const res = await new Client(app).request(method, url, sent, bearer);
    return [res.statusCode, res.json().error];
  };
  const NOT_FOUND = [404, "not_found"];
  const OK = [200, undefined];
  const stored = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
  /** Set up by the person themselves, in the app, who may name a view of any database they can read. */
  const inApp = async (view: string, more: Record<string, unknown> = {}) => {
    const res = await boris.post(`/api/databases/${shared}/automations`, body(view, more));
    expect(res.statusCode, res.body).toBe(200);
    return res.json().automation.id as string;
  };

  it("name views of its own spaces only when it creates an automation", async () => {
    const url = `/api/databases/${shared}/automations`;
    expect(await byToken("POST", url, body(far))).toEqual(NOT_FOUND);
    // Also behind one that it may name.
    const both = { type: "append_page", pageId: null, content: `{{calc.${near}.count_all}} of {{calc.${far}.count_all}}` };
    expect(await byToken("POST", url, body(near, { steps: [both] }))).toEqual(NOT_FOUND);
    expect(app.db.select().from(automations).all()).toEqual([]);
    expect(await byToken("POST", url, body(near))).toEqual(OK);
  });

  it("name views of its own spaces only when it changes one", async () => {
    const id = await inApp(near);
    const { steps } = stored(id);
    expect(await byToken("PUT", `/api/automations/${id}`, body(far))).toEqual(NOT_FOUND);
    expect(stored(id).steps).toEqual(steps);
    expect(await byToken("PUT", `/api/automations/${id}`, body(near, { name: "Total" }))).toEqual(OK);
  });

  it("name views of its own spaces only when it turns one on", async () => {
    const beyond = await inApp(far, { enabled: false });
    expect(await byToken("POST", `/api/automations/${beyond}/enabled`, { enabled: true })).toEqual(NOT_FOUND);
    expect(stored(beyond).enabled).toBe(false);
    const within = await inApp(near, { enabled: false });
    expect(await byToken("POST", `/api/automations/${within}/enabled`, { enabled: true })).toEqual(OK);
    // The person turns on what they may read themselves.
    expect((await boris.post(`/api/automations/${beyond}/enabled`, { enabled: true })).statusCode).toBe(200);
  });
});

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { asc, eq } from "drizzle-orm";
import {
  automationTriggerSchema,
  lastScheduledRun,
  nextScheduledRun,
  parseTemplateFile,
  SCHEDULE_TIMES_MAX,
  type Automation,
  type RoutineDetail,
  type RoutineSummary,
  type ScheduleTime,
  type ScheduleTrigger,
  type TemplateFile,
} from "@whispmind/shared";
import { createAutomations } from "../src/automations.js";
import { auditEvents, automationRuns, automations } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A routine with several times: when it runs, what is stored of it, and who passes its times on.

const daily: ScheduleTrigger = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
/** Every day at 8, 12 and 15. */
const thrice: ScheduleTrigger = { ...daily, alsoAt: [{ time: "12:00" }, { time: "15:00" }] };
/** Every day at 8, and on Saturdays also at 12. */
const saturdays: ScheduleTrigger = { ...daily, alsoAt: [{ time: "12:00", frequency: "weekly", weekdays: [6] }] };

/** The runs after a moment, one after the other. */
function runs(trigger: ScheduleTrigger, after: string, count: number): string[] {
  const found: string[] = [];
  let at: Date | null = new Date(after);
  while (found.length < count && (at = nextScheduledRun(trigger, at))) found.push(at.toISOString().slice(0, 16));
  return found;
}

describe("when a schedule with several times runs", () => {
  it("is the earliest of its times", () => {
    expect(runs(thrice, "2027-01-04T07:00:00Z", 4)).toEqual(["2027-01-04T08:00", "2027-01-04T12:00", "2027-01-04T15:00", "2027-01-05T08:00"]);
    // 2027-01-09 is a Saturday.
    expect(runs(saturdays, "2027-01-08T08:00:00Z", 3)).toEqual(["2027-01-09T08:00", "2027-01-09T12:00", "2027-01-10T08:00"]);
    // Whatever the order they were added in.
    expect(runs({ ...daily, time: "15:00", alsoAt: [{ time: "08:00" }] }, "2027-01-04T00:00:00Z", 3)).toEqual(["2027-01-04T08:00", "2027-01-04T15:00", "2027-01-05T08:00"]);
  });

  it("takes the days and the interval of the first one, or days of its own, every week or month", () => {
    const fortnight: ScheduleTrigger = { ...daily, frequency: "weekly", interval: 2, weekdays: [1], alsoAt: [{ time: "12:00" }, { time: "18:00", frequency: "monthly", monthDay: 31 }] };
    expect(runs(fortnight, "2027-01-04T00:00:00Z", 6)).toEqual([
      "2027-01-04T08:00", "2027-01-04T12:00", "2027-01-18T08:00", "2027-01-18T12:00", "2027-01-31T18:00", "2027-02-01T08:00",
    ]);
    expect(runs({ ...fortnight, alsoAt: [{ time: "09:00", frequency: "daily" }] }, "2027-01-04T00:00:00Z", 3)).toEqual(["2027-01-04T08:00", "2027-01-04T09:00", "2027-01-05T09:00"]);
  });

  it("is one moment where two of them meet", () => {
    expect(runs({ ...daily, alsoAt: [{ time: "08:00", frequency: "weekly", weekdays: [1] }, { time: "08:00" }] }, "2027-01-04T07:00:00Z", 2)).toEqual(["2027-01-04T08:00", "2027-01-05T08:00"]);
  });

  it("shares the first and the last day", () => {
    const one = { ...thrice, endDate: "2027-01-04" };
    expect(runs(one, "2026-12-01T00:00:00Z", 9)).toEqual(["2027-01-04T08:00", "2027-01-04T12:00", "2027-01-04T15:00"]);
    expect(lastScheduledRun(one, new Date("2027-01-04T10:00:00Z"), new Date("2027-01-05T09:00:00Z"))?.toISOString()).toBe("2027-01-04T15:00:00.000Z");
  });

  it("keeps the time of day over a change of the clocks, and runs once for times that it brings together", () => {
    const paris = (...times: string[]): ScheduleTrigger => ({ ...daily, timeZone: "Europe/Paris", time: times[0]!, alsoAt: times.slice(1).map((time) => ({ time })) });
    // From 2 to 3 o'clock on March 28, 2027.
    expect(runs(paris("08:00", "12:00"), "2027-03-27T08:00:00Z", 3)).toEqual(["2027-03-27T11:00", "2027-03-28T06:00", "2027-03-28T10:00"]);
    // 2:30 doesn't exist that night.
    const night = runs(paris("01:30", "02:30", "03:30"), "2027-03-27T12:00:00Z", 9).filter((at) => at < "2027-03-28T12:00");
    expect(night).toEqual(["2027-03-28T00:30", "2027-03-28T01:30"]);
    // Back from 3 to 2 o'clock on October 31: each time once, although 2:30 comes twice.
    const autumn = runs(paris("02:30", "03:30"), "2027-10-30T12:00:00Z", 9).filter((at) => at < "2027-10-31T12:00");
    expect(autumn).toHaveLength(2);
    expect(autumn[1]).toBe("2027-10-31T02:30");
  });
});

describe("a stored schedule", () => {
  it("is read as it is, with and without further times", () => {
    for (const trigger of [daily, thrice, saturdays, { ...daily, alsoAt: [{ time: "12:00", frequency: "monthly", monthDay: 31 }] }]) expect(automationTriggerSchema.parse(trigger)).toStrictEqual(trigger);
  });

  it("holds at most ten times, and no days that wouldn't count", () => {
    const ok = (...alsoAt: unknown[]) => automationTriggerSchema.safeParse({ ...daily, alsoAt }).success;
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ time: `${10 + i}:00` }));
    expect([ok(...many(SCHEDULE_TIMES_MAX - 1)), ok(...many(SCHEDULE_TIMES_MAX))]).toEqual([true, false]);
    expect([ok({ time: "25:00" }), ok({ frequency: "daily" }), ok({ time: "12:00", frequency: "hourly" })]).toEqual([false, false, false]);
    expect([ok({ time: "12:00", weekdays: [6] }), ok({ time: "12:00", frequency: "daily", weekdays: [6] }), ok({ time: "12:00", monthDay: 3 })]).toEqual([false, false, false]);
  });
});

let app: FastifyInstance;
let alex: Client;
let alexId: string;
let home: string;
let ideas: string;
let title: string;

beforeEach(async () => {
  app = await makeApp();
  const admin = await setupAdmin(app);
  alex = await inviteUser(app, admin, { name: "Alex", email: "alex@example.com", password: "a-long-password", locale: "en" });
  alexId = await alex.id();
  home = await alex.personalWorkspace();
  const made = (await alex.post("/api/databases", { workspaceId: home, parentId: null, title: "Ideas" })).json().database;
  ideas = made.id;
  title = (made.properties as { id: string; type: string }[]).find((p) => p.type === "title")!.id;
});
afterEach(() => app.close());

const adds = () => ({ type: "add_row", databaseId: ideas, values: { [title]: "{{now}}" } });
/** As it is stored, made long ago. */
function stored(trigger: unknown, values: Partial<typeof automations.$inferInsert> = {}): string {
  const id = randomUUID();
  app.db.insert(automations).values({ id, databaseId: null, name: "Look", trigger, steps: [adds()], createdBy: alexId, createdAt: new Date(0), ...values }).run();
  return id;
}
const triggerOf = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!.trigger as ScheduleTrigger;
/** The times it ran for, in order. */
const ran = (id: string) =>
  app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).orderBy(asc(automationRuns.key)).all().map((r) => [r.key!.slice("schedule:".length, -8), r.status]);
const at = (day: number, time: string) => new Date(`2027-01-0${day}T${time}:00Z`);
const tick = (day: number, ...times: string[]) => times.reduce((before, time) => before.then(() => app.automations.tick(at(day, time))), Promise.resolve());

/** What an engine of its own does, as after a restart. */
async function restarted(does: (engine: ReturnType<typeof createAutomations>) => Promise<void>) {
  const engine = createAutomations(app);
  try {
    await does(engine);
  } finally {
    await engine.stop();
  }
}

describe("the minute check", () => {
  it("runs at each time once, also where two of them meet", async () => {
    const id = stored({ ...thrice, alsoAt: [...thrice.alsoAt!, { time: "12:00", frequency: "weekly", weekdays: [1] }] });
    await tick(4, "07:59", "08:00", "08:01", "11:59", "12:00", "12:01", "15:00", "15:01", "23:59");
    await tick(5, "07:59", "08:00");
    expect(ran(id)).toEqual([["2027-01-04T08:00", "ok"], ["2027-01-04T12:00", "ok"], ["2027-01-04T15:00", "ok"], ["2027-01-05T08:00", "ok"]]);
  });

  it("makes up once for what was missed in a day, with the last of the times, and then goes on as usual", async () => {
    const id = stored(thrice);
    await tick(4, "08:00");
    // The server was off from nine until the evening.
    await tick(4, "20:00", "20:01");
    expect(ran(id)).toEqual([["2027-01-04T08:00", "ok"], ["2027-01-04T15:00", "ok"]]);
    await tick(5, "08:00", "12:00");
    expect(ran(id).slice(2)).toEqual([["2027-01-05T08:00", "ok"], ["2027-01-05T12:00", "ok"]]);
    // Off for days: once too.
    await tick(9, "09:00", "09:01");
    expect(ran(id).slice(4)).toEqual([["2027-01-09T08:00", "ok"]]);
  });

  it("says that a time was missed which is too late to make up for, once, and runs nothing", async () => {
    // 2027-01-04 is a Monday.
    const monday: ScheduleTrigger = { ...daily, frequency: "weekly", weekdays: [1] };
    const [weekly, ranThen, off, later, moved, every] = [
      stored(monday),
      stored(monday),
      stored(monday, { enabled: false }),
      stored(monday, { createdAt: at(4, "09:00") }),
      stored(monday, { updatedAt: at(4, "08:30") }),
      stored(daily),
    ];
    const missed = [["2027-01-04T08:00", "skipped"]];
    app.db.insert(automationRuns).values({ id: "then", automationId: ranThen, key: "schedule:2027-01-04T08:00:00.000Z", status: "ok", createdAt: at(4, "08:00") }).run();
    // Off since before Monday, on again on Wednesday.
    await tick(6, "10:00", "10:01");
    expect(ran(weekly)).toEqual(missed);
    const line = app.db.select().from(automationRuns).where(eq(automationRuns.automationId, weekly)).get()!;
    expect(line).toMatchObject({ rowId: null, error: "missed", durationMs: null, outcome: null, createdAt: at(4, "08:00") });
    expect(ran(ranThen)).toEqual([["2027-01-04T08:00", "ok"]]);
    for (const id of [off, later, moved]) expect(ran(id)).toEqual([]);
    // Of several times only the last one counts, which is made up for here.
    expect(ran(every)).toEqual([["2027-01-06T08:00", "ok"]]);
    // Another start says nothing more, and the next Monday runs.
    await restarted((engine) => engine.tick(at(7, "10:00")));
    expect(ran(weekly)).toEqual(missed);
    await app.automations.tick(new Date("2027-01-11T08:00:00Z"));
    expect(ran(weekly)).toEqual([...missed, ["2027-01-11T08:00", "ok"]]);
    // Whoever wants the one that was missed does it by hand.
    const again = await alex.post(`/api/automations/${weekly}/run`, { runId: line.id });
    expect(again.statusCode, again.body).toBe(200);
    expect(app.db.select().from(automationRuns).where(eq(automationRuns.id, again.json().run.id)).get()).toMatchObject({ key: null, status: "ok" });
  });

  it("looks for one after a start or a while without a check only, a week back at most", async () => {
    const monday: ScheduleTrigger = { ...daily, frequency: "weekly", weekdays: [1] };
    await tick(6, "10:00");
    // Written while the server was up: its database was in the trash, say, and is back.
    const id = stored(monday);
    await tick(6, "10:01", "10:05");
    expect(ran(id)).toEqual([]);
    // The computer slept.
    await tick(6, "10:11");
    expect(ran(id)).toHaveLength(1);
    // Longer ago, it is past caring.
    const old = stored({ ...monday, endDate: "2027-01-04" });
    await restarted((engine) => engine.tick(new Date("2027-01-12T10:00:00Z")));
    expect(ran(old)).toEqual([]);
  });

  it("doesn't make up for a time that was added, or moved, after it had passed", async () => {
    const id = stored(daily);
    await tick(4, "08:00");
    const change = (trigger: ScheduleTrigger, time: string) => app.db.update(automations).set({ trigger, updatedAt: at(4, time) }).where(eq(automations.id, id)).run();
    change(thrice, "16:00");
    await tick(4, "16:01");
    expect(ran(id)).toHaveLength(1);
    // Nor for one that comes to light when a later one goes.
    change({ ...thrice, alsoAt: [{ time: "12:00" }] }, "16:05");
    await tick(4, "16:06");
    change({ ...daily, time: "09:00" }, "16:10");
    await tick(4, "16:11");
    expect(ran(id)).toHaveLength(1);
    // Saved in the very minute of a time, it still runs for it.
    change({ ...daily, time: "17:00" }, "17:01");
    await tick(4, "17:02");
    expect(ran(id).at(-1)).toEqual(["2027-01-04T17:00", "ok"]);
  });

  it("doesn't make up for what came while it was turned off, however it is turned on again", async () => {
    // By the clock of the server, which is also what turning on is noted with.
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().slice(11, 16);
    const missed = (first: number, further: number): ScheduleTrigger => ({ ...daily, startDate: "2020-01-01", time: ago(first), alsoAt: [{ time: ago(further) }] });
    const trigger = missed(300, 120);
    const [on, switched, saved, fresh] = [stored(trigger), stored(trigger, { enabled: false }), stored(trigger, { enabled: false }), stored(missed(300, 5), { enabled: false })];
    const turnOn = async (id: string) => expect((await alex.post(`/api/automations/${id}/enabled`, { enabled: true })).statusCode).toBe(200);
    // For one that is on already, it is no change.
    for (const id of [on, switched, fresh]) await turnOn(id);
    expect((await alex.put(`/api/automations/${saved}`, { name: "Look", trigger, steps: [adds()], enabled: true })).statusCode).toBe(200);
    await app.automations.tick(new Date());
    expect([on, switched, saved, fresh].map((id) => ran(id).length)).toEqual([1, 0, 0, 1]);
    // From then on it runs as usual.
    await app.automations.tick(new Date(Date.now() + 22.5 * 3600_000));
    expect(ran(switched)).toHaveLength(1);
  });

  it("runs at its time on the day summer time begins, which is only 23 hours after the day before", async () => {
    const id = stored({ ...daily, timeZone: "Europe/Paris" });
    for (const now of ["2027-03-27T07:00:00Z", "2027-03-28T05:59:00Z", "2027-03-28T06:00:00Z", "2027-03-28T07:30:00Z"]) await app.automations.tick(new Date(now));
    expect(ran(id)).toEqual([["2027-03-27T07:00", "ok"], ["2027-03-28T06:00", "ok"]]);
  });

  it("leaves one alone whose times can't be read, and says so in place of its schedule", async () => {
    const id = stored({ ...daily, alsoAt: [{ time: "12:00", frequency: "hourly" }] });
    await tick(4, "08:00", "12:00");
    expect(ran(id)).toEqual([]);
    const { automation, nextRunAt } = (await alex.get(`/api/automations/${id}`)).json() as RoutineDetail;
    expect([automation.trigger, automation.enabled, nextRunAt]).toEqual([{ type: "unreadable" }, false, null]);
    expect((await alex.put(`/api/automations/${id}`, { trigger: automation.trigger, steps: [adds()] })).statusCode).toBe(400);
    expect(triggerOf(id).alsoAt).toHaveLength(1);
  });
});

describe("saving", () => {
  const save = async (sent: ReturnType<Client["post"]>): Promise<Automation> => {
    const res = await sent;
    expect(res.statusCode, res.body).toBe(200);
    return res.json().automation;
  };
  const create = (trigger: unknown) => save(alex.post("/api/automations", { name: "Look", trigger, steps: [adds()] }));
  const put = (id: string, trigger: unknown) => save(alex.put(`/api/automations/${id}`, { name: "Look", trigger, steps: [adds()] }));

  it("answers with the times, and the list and the detail with the next one of them", async () => {
    const { id, trigger } = await create({ ...saturdays, startDate: "2099-01-03", timeZone: "Europe/Paris" });
    // 2099-01-03 is a Saturday; its first time is at eight.
    expect(trigger).toMatchObject({ alsoAt: saturdays.alsoAt });
    await put(id, { ...saturdays, time: "13:00", startDate: "2099-01-03", timeZone: "Europe/Paris" });
    expect(((await alex.get(`/api/automations/${id}`)).json() as RoutineDetail).nextRunAt).toBe("2099-01-03T11:00:00.000Z");
    const line = ((await alex.get("/api/automations")).json().routines as RoutineSummary[]).find((r) => r.id === id)!;
    expect(line).toMatchObject({ nextRunAt: "2099-01-03T11:00:00.000Z", trigger: { alsoAt: saturdays.alsoAt } });
  });

  it("keeps the further times of an app that doesn't know them, and says so in its answer", async () => {
    const { id } = await create(thrice);
    const { alsoAt, ...known } = thrice;
    expect((await put(id, { ...known, time: "09:00" })).trigger).toEqual({ ...known, time: "09:00", alsoAt });
    // The same routine sent back is no change: neither in the log nor for results that wait.
    const before = app.db.select().from(auditEvents).where(eq(auditEvents.targetId, id)).all().length;
    await put(id, { ...known, time: "09:00" });
    const log = () => app.db.select().from(auditEvents).where(eq(auditEvents.targetId, id)).orderBy(asc(auditEvents.createdAt)).all();
    expect(log()).toHaveLength(before);
    // Taken away with an empty list, which isn't stored, and which the log calls a change of when it runs.
    expect((await put(id, { ...known, time: "09:00", alsoAt: [] })).trigger).toEqual({ ...known, time: "09:00" });
    expect(triggerOf(id)).not.toHaveProperty("alsoAt");
    expect(log().at(-1)).toMatchObject({ action: "automation.changed", details: { keys: ["trigger"] } });
    // Another kind of trigger has none to keep.
    await put(id, thrice);
    expect((await put(id, { type: "manual" })).trigger).toEqual({ type: "manual" });
    expect((await put(id, known)).trigger).toEqual(known);
    expect((await create({ ...daily, alsoAt: [] })).trigger).toEqual(daily);
  });

  it("refuses a further time on weekdays without any, as it does for the first", async () => {
    const res = await alex.post("/api/automations", { trigger: { ...daily, alsoAt: [{ time: "12:00", frequency: "weekly", weekdays: [] }] }, steps: [adds()] });
    expect([res.statusCode, res.json().error]).toEqual([400, "no_weekday"]);
  });
});

describe("what passes them on", () => {
  it("are a copy of its page and a template file, there and back", async () => {
    const page = await alex.createPage(home, "Plans");
    const database = (await alex.post("/api/databases", { workspaceId: home, parentId: page, title: "Outings" })).json().database.id as string;
    const steps = [{ type: "add_row", databaseId: database, values: {} }];
    expect((await alex.post(`/api/databases/${database}/automations`, { name: "Look", trigger: saturdays, steps })).statusCode).toBe(200);
    const others = () => app.db.select().from(automations).all().filter((a) => a.databaseId !== database).map((a) => a.trigger as ScheduleTrigger);

    expect((await alex.post(`/api/pages/${page}/duplicate`)).statusCode).toBe(200);
    expect(others().map((trigger) => trigger.alsoAt)).toEqual([saturdays.alsoAt]);

    expect((await alex.patch(`/api/pages/${page}`, { template: true })).statusCode).toBe(200);
    const file = (await alex.get(`/api/gallery/${page}/file`)).json() as TemplateFile;
    expect(file.automations!.map((a) => (a.trigger as ScheduleTrigger).alsoAt)).toEqual([saturdays.alsoAt]);
    expect(parseTemplateFile(JSON.stringify(file))).not.toBeNull();

    const form = new FormData();
    form.set("workspaceId", home);
    form.set("timeZone", "America/New_York");
    form.set("file", new Blob([JSON.stringify(file)]), "plans.json");
    const request = new Request("http://localhost", { method: "POST", body: form });
    const res = await alex.request("POST", "/api/gallery/import", Buffer.from(await request.arrayBuffer()), { "content-type": request.headers.get("content-type")! });
    expect(res.statusCode, res.body).toBe(200);
    // In the zone of the person using it, which all its times share.
    expect(others().find((trigger) => trigger.timeZone === "America/New_York")).toMatchObject({ time: "08:00", alsoAt: saturdays.alsoAt });
  });

  it("are the tools for agents, whose changes keep them unless they say otherwise", async () => {
    const base = await app.listen({ port: 0, host: "127.0.0.1" });
    const bearer = (await alex.post("/api/tokens", { name: "Agent", workspaceIds: [home], readOnly: false, expiresInDays: null })).json().token as string;
    const client = new McpClient({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = (await client.callTool({ name, arguments: { databaseId: ideas, ...args } })) as { isError?: boolean; content: { text: string }[] };
      expect(res.isError ?? false, res.content[0]!.text).toBe(false);
      return JSON.parse(res.content[0]!.text);
    };
    try {
      const tool = (await client.listTools()).tools.find((one) => one.name === "create_database_automation")!;
      expect(JSON.stringify(tool.inputSchema)).toContain('"alsoAt"');
      expect(tool.description).toContain("alsoAt");

      const first = { type: "schedule", frequency: "daily", time: "08:00", timeZone: "UTC", startDate: "2027-01-04" };
      const alsoAt: ScheduleTime[] = [{ time: "12:00" }, { time: "15:00", frequency: "weekly", weekdays: [6] }];
      const { automation } = await call("create_database_automation", { trigger: { ...first, alsoAt }, steps: [adds()] });
      expect(automation.trigger).toMatchObject({ ...first, alsoAt });
      const automationId = automation.id as string;
      const listed = async () => (await call("list_database_automations", {})).automations.find((a: Automation) => a.id === automationId).trigger;
      expect(await listed()).toMatchObject({ alsoAt });
      expect((await call("update_database_automation", { automationId, name: "Renamed" })).automation.trigger).toMatchObject({ alsoAt });
      expect((await call("update_database_automation", { automationId, trigger: { ...first, time: "09:00" } })).automation.trigger).toMatchObject({ time: "09:00", alsoAt });
      expect((await call("update_database_automation", { automationId, trigger: { ...first, alsoAt: [] } })).automation.trigger).not.toHaveProperty("alsoAt");
    } finally {
      await client.close();
    }
  });
});

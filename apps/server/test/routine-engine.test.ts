import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, asc, eq, gt } from "drizzle-orm";
import { AI_RUN_LIMITS, NOTIFY_PER_HOUR, NOTIFY_RECIPIENTS_MAX, ROUTINE_LIMITS, tIn, type AutomationRunOutcome, type ChangeOrigin, type DatabaseProperty } from "@whispmind/shared";
import type { AiProvider } from "../src/ai-types.js";
import { AUTOMATION_HEADER, createAutomations, LOOP_RUNS, PAUSE_AFTER, PAUSE_AT_ONCE, PAUSE_TIME, rowSnapshot, SLOW_WAITING_MAX } from "../src/automations.js";
import { aiRuns, auditEvents, automationNotices, automationRuns, automations, pageMentions, users, workspaceMembers } from "../src/db/schema.js";
import { HttpError } from "../src/http.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { countTold } from "../src/notifications.js";
import { originHeader } from "../src/origin.js";
import { addRoutineNotice } from "../src/routine-notices.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * What the engine does for routines beyond running steps: the triggers "by hand" and "a row changes", what it keeps of a run,
 * whom a run tells about what, how deep an AI step is asked, and how much a routine may run. The routes don't offer all of
 * it yet, so most routines here are written as they are stored.
 */

const HOUR = 3600_000;
const DAY = 24 * HOUR;

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let alexId: string;
let home: string;
/** The database most routines here belong to, and another one of the same space. */
let tasks: string;
let ideas: string;
let col: Record<string, string>;
let ideaTitle: string;
let pushes: { endpoint: string; payload: Record<string, string> }[];
let fake: ReturnType<typeof fakeProvider>;

const REVIEWED = '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":false}';

/** A stand-in for the AI service: its answers in turn (the last one is kept), what it was asked, and what happens meanwhile. */
function fakeProvider() {
  const calls: { system: string; text: string }[] = [];
  const state = { replies: ["Summed up."], budget: { limit: 0, used: 0 }, meanwhile: async () => {} };
  const provider: AiProvider = {
    info: () => ({
      available: true,
      provider: "anthropic",
      model: "test-model",
      service: "anthropic",
      guests: false,
      efforts: ["default"],
      search: true,
      searchHost: null,
    }),
    budget: () => state.budget,
    async complete(req) {
      calls.push({ system: req.system, text: req.messages.map((m) => m.content).join("\n") });
      await state.meanwhile();
      return { text: state.replies.length > 1 ? state.replies.shift()! : state.replies[0]!, ended: "ok" };
    },
    retrieve: async () => ({ sources: [], passages: [] }),
    search: async () => ({ results: [] }),
  };
  return { provider, calls, state };
}

const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;

const person = async (name: string) => {
  const client = await inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
  const id = await client.id();
  await client.post("/api/reminders/push-subscriptions", { endpoint: `https://push.example.com/${name.toLowerCase()}`, keys: { p256dh: "k", auth: "a" } });
  return { client, id };
};
const share = async (page: string, userId: string, role: string) =>
  expect((await alex.put(`/api/pages/${page}/shares`, { userId, role })).statusCode).toBe(200);
const newDatabase = async (title: string, columns: [name: string, type: string, config?: Record<string, unknown>][], by = alex, workspaceId = home) => {
  const made = (await by.post("/api/databases", { workspaceId, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[]; views: { id: string }[] };
  const ids: Record<string, string> = { title: made.properties.find((p) => p.type === "title")!.id, view: made.views[0]!.id };
  for (const [name, type, config = {}] of columns) {
    const res = await by.post(`/api/databases/${made.id}/properties`, { name, type, config });
    expect(res.statusCode, res.body).toBe(200);
    ids[name] = res.json().property.id;
  }
  return { id: made.id, ids };
};

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  pushes = [];
  app = await makeApp(undefined, {}, { pushSender: async (sub, payload) => void pushes.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) }) });
  admin = await setupAdmin(app);
  expect((await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
  fake = fakeProvider();
  app.aiRuns.provide(fake.provider);
  ({ client: alex, id: alexId } = await person("Alex"));
  home = (await alex.post("/api/workspaces", { name: "Home" })).json().workspace.id;
  const options = [
    { id: "open", name: "Open" },
    { id: "done", name: "Done" },
  ];
  ({ id: tasks, ids: col } = await newDatabase("Tasks", [
    ["Status", "select", { options }],
    ["Note", "text"],
    ["Link", "url"],
    ["Who", "person"],
    ["Edited", "last_edited_time"],
    ["Made", "created_time"],
    ["Twice", "formula", { expression: "1 + 1" }],
  ]));
  const other = await newDatabase("Ideas", [["Summary", "text"]]);
  ideas = other.id;
  ideaTitle = other.ids.title!;
});
afterEach(async () => {
  limits.automationCoolDownMs = coolDown;
  await app.close();
});

/** A routine of Alex's on the tasks, as it is stored; `databaseId: null` for a personal one. */
function routine(values: Partial<typeof automations.$inferInsert> = {}): string {
  const id = randomUUID();
  app.db
    .insert(automations)
    .values({ id, databaseId: tasks, name: "Tidy up", trigger: { type: "row_added" }, steps: [], createdBy: alexId, createdAt: new Date(0), ...values })
    .run();
  return id;
}
const personal = (values: Partial<typeof automations.$inferInsert> = {}) => routine({ databaseId: null, trigger: { type: "manual" }, ...values });
const stored = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
const change = (id: string, values: Partial<typeof automations.$inferInsert>) => app.db.update(automations).set(values).where(eq(automations.id, id)).run();
const lines = (id: string) => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).orderBy(asc(automationRuns.createdAt)).all();
const states = (id: string) => lines(id).map((l) => (l.error ? `${l.status}: ${l.error}` : l.status));
/** Everything set off is over: the runs, the AI runs they started, and the steps after them. */
async function settle() {
  for (let i = 0; i < 4; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}
/** Runs a routine by hand and gives its line. */
async function run(id: string) {
  const line = await app.automations.runNow(stored(id));
  await settle();
  return lines(id).find((l) => l.id === line)!;
}
const outcome = async (id: string) => (await run(id)).outcome;
/** Runs a routine by hand as if the time given had passed. */
async function runAfter(ms: number, id: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
  try {
    return await run(id);
  } finally {
    vi.useRealTimers();
  }
}
/** Has one that fails do so in a row, and again half an hour later: it is paused then. */
async function failsOn(id: string, before = PAUSE_AFTER - 1) {
  for (let i = 0; i < before; i++) await run(id);
  await runAfter(PAUSE_TIME, id);
}
const addRow = async (title: string, values: Record<string, unknown> = {}, by = alex) => {
  const res = await by.post(`/api/databases/${tasks}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  await settle();
  return res.json().row.id as string;
};
const setCells = async (row: string, values: Record<string, unknown>) => {
  expect((await alex.patch(`/api/databases/${tasks}/rows/${row}`, { values })).statusCode).toBe(200);
  await settle();
};
const titlesOf = async (database: string) => ((await alex.get(`/api/databases/${database}`)).json().database.rows as { title: string }[]).map((r) => r.title);
/** A change as the routes report it, with where it came from. */
async function reported(row: string, origin: ChangeOrigin, changed: Record<string, unknown> | null) {
  const after = rowSnapshot(app.db, tasks, row)!;
  await app.automations.rowChanged({ databaseId: tasks, rowId: row, before: changed && { ...after, ...changed }, after, origin, actorId: alexId, pluginId: null }, 0);
}
type Entry = { kind: string; pageId: string | null; link: string | null; pageTitle: string; actorName: string; title: string; excerpt: string; read: boolean };
const feed = async (c: Client) => (await c.get("/api/comments/notifications")).json().notifications as Entry[];
const told = async (c: Client) => (await feed(c)).filter((n) => n.kind === "automation");

const addsIdea = (text = "An idea") => ({ type: "add_row", databaseId: ideas, values: { [ideaTitle]: text } });
const setsNote = (text = "seen") => ({ type: "update_row", values: { [col.Note!]: text } });
const tell = (more: Record<string, unknown> = {}) => ({ type: "notify", to: [{ kind: "runner" }], title: "Done", ...more });
const toPeople = (...ids: string[]) => ({ to: [{ kind: "users", userIds: ids }] });
const ask = (more: Record<string, unknown> = {}) => ({
  type: "ai",
  instructions: "Sum it up.",
  sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] },
  depth: "quick",
  output: { kind: "text" },
  ...more,
});
const reads = (sources: Record<string, unknown>) => ({ sources: { ...ask().sources, ...sources } });
/** What an AI step of rows into the ideas asks for, and an answer to it. */
const intoIdeas = () => ({ output: { kind: "rows", databaseId: ideas, max: 5, values: {} } });
const suggests = (...names: string[]) => JSON.stringify({ rows: names.map((Name) => ({ Name })) });
const daily = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
/** A time in the days after the schedule's first one: what the minute check is told. */
const at = (day: number, hhmm = "08:01") => new Date(`2027-01-0${day}T${hhmm}:00Z`);

describe("the trigger \"a row changes\"", () => {
  const onChange = (more: Record<string, unknown> = {}) => routine({ trigger: { type: "row_changed", propertyIds: [], ...more }, steps: [addsIdea()] });

  it("counts any column a person fills in, or the ones it names, and no new row", async () => {
    const any = onChange();
    const status = onChange({ propertyIds: [col.Status!] });
    const row = await addRow("Bins");
    expect([lines(any), lines(status)]).toEqual([[], []]);

    await setCells(row, { [col.Note!]: "tonight" });
    expect([lines(any).length, lines(status).length]).toEqual([1, 0]);
    await setCells(row, { [col.Status!]: "done" });
    expect([lines(any).length, lines(status).length]).toEqual([2, 1]);
    // The title is a column too, changed as a cell or as the page's name.
    expect((await alex.patch(`/api/pages/${row}`, { title: "Bins, blue" })).statusCode).toBe(200);
    await settle();
    expect([lines(any).length, lines(status).length]).toEqual([3, 1]);
    expect(states(any)).toEqual(["ok", "ok", "ok"]);
    expect(lines(any).every((l) => l.rowId === row)).toBe(true);
  });

  it("is not set off by what the server writes itself: times and people of a change, formulas", async () => {
    const id = onChange();
    const row = await addRow("Bins");
    await reported(row, "person", {});
    for (const column of ["Edited", "Made", "Twice"]) await reported(row, "person", { [col[column]!]: "2020-01-01T00:00:00.000Z" });
    await settle();
    expect(lines(id)).toEqual([]);
    // One that comes with it does.
    await reported(row, "person", { [col.Edited!]: "2020-01-01T00:00:00.000Z", [col.Note!]: "before" });
    await settle();
    expect(lines(id)).toHaveLength(1);
    // What the cell held before is kept nowhere.
    expect(JSON.stringify([lines(id), stored(id)])).not.toContain("before");
  });

  it("follows the origins it names, and never what a routine changes", async () => {
    const synced = onChange({ from: ["integration"] });
    const all = onChange();
    const row = await addRow("Bins");
    await reported(row, "person", { [col.Note!]: "x" });
    await reported(row, "integration", { [col.Note!]: "x" });
    await settle();
    expect([lines(synced).length, lines(all).length]).toEqual([1, 2]);

    const writes = routine({ steps: [setsNote("by a routine")] });
    await addRow("Glass");
    expect(states(writes)).toEqual(["ok"]);
    expect([lines(synced).length, lines(all).length]).toEqual([1, 2]);
  });
});

describe("changes by a calendar sync", () => {
  const synced = async (title: string, headers: Record<string, string> = {}) => {
    const res = await app.inject({
      method: "POST",
      url: `/api/databases/${tasks}/rows`,
      headers: { [ACT_AS_HEADER]: alexId, [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader("integration", "calendar"), "content-type": "application/json", ...headers },
      payload: JSON.stringify({ title, values: { [col.Link!]: "https://calendar.example.org/entry" } }),
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json().row.id as string;
  };

  it("set off a routine that names no origin, and not one for people in the app", async () => {
    const any = routine({ steps: [addsIdea()] });
    const people = routine({ trigger: { type: "row_added", from: ["person"] }, steps: [addsIdea()] });
    const row = await synced("Dentist");
    // A routine's own call sets nothing off, wherever it says it comes from.
    await synced("By a routine", { [AUTOMATION_HEADER]: "1" });
    await settle();
    expect(lines(any)).toMatchObject([{ rowId: row, status: "ok" }]);
    expect(lines(people)).toEqual([]);
  });

  it("start no more than an hour's runs at a first import, which pauses nothing and tells no more than an hour's notices", async () => {
    const id = routine({ steps: [tell({ title: "New: {{row.title}}" })] });
    for (let i = 0; i < 100; i++) await synced(`Entry ${i}`);
    await settle();
    const { runCounts, enabled } = stored(id);
    expect(runCounts).toMatchObject({ day: [expect.any(Number), ROUTINE_LIMITS.runsPerHour], hour: [expect.any(Number), ROUTINE_LIMITS.runsPerHour] });
    expect(enabled).toBe(true);
    expect(lines(id).filter((l) => l.status === "ok")).toHaveLength(ROUTINE_LIMITS.runsPerHour);
    expect(lines(id).filter((l) => l.status !== "ok")).toMatchObject([{ status: "skipped", error: "hourly_limit", key: `limit:hour:${runCounts!.hour![0]}` }]);
    expect(await told(alex)).toHaveLength(NOTIFY_PER_HOUR);
    // The runs past that say that nobody was told.
    expect(lines(id).filter((l) => l.outcome?.untold)).toHaveLength(ROUTINE_LIMITS.runsPerHour - NOTIFY_PER_HOUR);
  }, 60_000);

  it("have the address they bring read by no AI step", async () => {
    const id = routine({ steps: [ask(reads({ row: true, rowUrl: col.Link })), setsNote("{{ai.text}}")] });
    const byHand = await addRow("Mine", { [col.Link!]: "https://example.org/mine" });
    await synced("Dentist");
    await settle();
    const asked = app.db.select().from(aiRuns).where(eq(aiRuns.originId, id)).orderBy(asc(aiRuns.createdAt)).all();
    expect(asked.map((r) => (r.input as { request: { rowUrl: unknown } }).request.rowUrl)).toEqual(["https://example.org/mine", null]);
    expect(lines(id)[0]!.rowId).toBe(byHand);
  });

  it("add no rows from that address, which is said as the reason and brings no call to look at the web search", async () => {
    const id = routine({ name: "From the link", steps: [ask({ ...reads({ row: true, rowUrl: col.Link }), ...intoIdeas() })] });
    for (const title of ["Dentist", "Meeting", "Lunch"]) {
      await synced(title);
      await settle();
    }
    expect(states(id)).toEqual(Array(3).fill("skipped: link_not_read"));
    expect(fake.calls).toEqual([]);
    expect(await titlesOf(ideas)).toEqual([]);
    // Three in a row, and no notice: the address is never opened, whatever its owner or an administrator sets up.
    expect(await feed(alex)).toEqual([]);
  });

  const readsLink = (more: Partial<typeof automations.$inferInsert> = {}) => routine({ steps: [ask(reads({ row: true, rowUrl: col.Link }))], ...more });
  /** The links the AI runs of a routine were given to read, in turn. */
  const linksGiven = (id: string) =>
    app.db
      .select()
      .from(aiRuns)
      .where(eq(aiRuns.originId, id))
      .orderBy(asc(aiRuns.createdAt), asc(aiRuns.id))
      .all()
      .map((r) => (r.input as { request: { rowUrl: unknown } }).request.rowUrl);
  const again = async (id: string, line: { id: string; rowId: string | null }) => {
    expect(await app.automations.runAgain(stored(id), line)).not.toBeNull();
    await settle();
    return linksGiven(id).at(-1);
  };

  it("have it read neither by a run left by the last stop, nor by one that is run again", async () => {
    const row = await synced("Dentist");
    const id = readsLink();
    // Where the change of a run in the queue came from is known to nobody after a restart.
    app.db.insert(automationRuns).values({ id: "left", automationId: id, rowId: row, status: "queued" }).run();
    await app.automations.tick(at(4));
    await settle();
    expect(lines(id)).toMatchObject([{ id: "left", status: "ok" }]);
    expect(linksGiven(id)).toEqual([null]);
    expect(await again(id, lines(id)[0]!)).toBeNull();

    await synced("Meeting");
    await settle();
    expect(await again(id, lines(id).at(-1)!)).toBeNull();
    expect(linksGiven(id)).toEqual([null, null, null, null]);
  });

  it("don't keep a run that is run again from the link its first run was given, as long as it is that one", async () => {
    const id = readsLink();
    const row = await addRow("Mine", { [col.Link!]: "https://example.org/mine" });
    const [first] = lines(id);
    expect(await again(id, first!)).toBe("https://example.org/mine");
    await setCells(row, { [col.Link!]: "https://calendar.example.org/entry" });
    expect(await again(id, first!)).toBeNull();
  });

  it("don't count for a date that comes: its row's link is read, whoever wrote it", async () => {
    const day = (await alex.post(`/api/databases/${tasks}/properties`, { name: "Due", type: "date", config: {} })).json().property.id as string;
    const row = await synced("Dentist");
    await setCells(row, { [day]: { start: "2027-01-04", end: null } });
    const id = readsLink({ trigger: { type: "date_reached", propertyId: day }, timeZone: "UTC" });
    await app.automations.tick(at(4, "09:00"));
    await settle();
    expect(linksGiven(id)).toEqual(["https://calendar.example.org/entry"]);
    // Once the routine waits for changes instead, that run's row is one of unknown origin like any other.
    change(id, { trigger: { type: "row_added" } });
    app.db.insert(automationRuns).values({ id: "left", automationId: id, rowId: row, key: `${row}:2027-01-05`, status: "queued" }).run();
    expect(await again(id, { id: "left", rowId: row })).toBeNull();
  });

  it("have it read by no run of a person's change that still waits its turn", async () => {
    const [first, second] = [await addRow("Bins"), await addRow("Glass")];
    const id = readsLink({ trigger: { type: "row_changed", propertyIds: [] } });
    limits.automationCoolDownMs = 1000;
    await setCells(first, { [col.Link!]: "https://example.org/first" });
    await setCells(second, { [col.Link!]: "https://example.org/second" });
    const statuses = () => lines(id).map((l) => l.status);
    expect(statuses()).toEqual(["ok", "queued"]);
    const res = await app.inject({
      method: "PATCH",
      url: `/api/databases/${tasks}/rows/${second}`,
      headers: { [ACT_AS_HEADER]: alexId, [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader("integration", "calendar"), "content-type": "application/json" },
      payload: JSON.stringify({ values: { [col.Link!]: "https://calendar.example.org/entry" } }),
    });
    expect(res.statusCode, res.body).toBe(200);
    // It has a turn already, which reads the row as it is by then.
    await vi.waitFor(async () => {
      await settle();
      expect(statuses()).toEqual(["ok", "ok"]);
    }, 10_000);
    expect(linksGiven(id)).toEqual(["https://example.org/first", null]);
  }, 20_000);
});

describe("the trigger \"only by hand\"", () => {
  it("never goes off by itself, and runs by hand while it is on and while it is off", async () => {
    const id = personal({ steps: [addsIdea("By hand")] });
    const onTasks = routine({ trigger: { type: "manual" }, steps: [addsIdea("By hand")] });
    for (const day of [4, 5, 6]) await app.automations.tick(at(day));
    const row = await addRow("Bins");
    await setCells(row, { [col.Note!]: "x" });
    await alex.post(`/api/databases/${tasks}/rows/delete`, { ids: [row] });
    await settle();
    expect([lines(id), lines(onTasks), await titlesOf(ideas)]).toEqual([[], [], []]);

    expect(await run(id)).toMatchObject({ status: "ok", key: null, rowId: null });
    change(id, { enabled: false });
    expect(await run(id)).toMatchObject({ status: "ok" });
    expect(await run(onTasks)).toMatchObject({ status: "ok" });
    expect(await titlesOf(ideas)).toHaveLength(3);
  });

  it("leaves a scheduled run of a routine turned off without a line, so that its time comes again once it is on", async () => {
    const id = personal({ trigger: daily, steps: [addsIdea("At eight")] });
    // Turned off while its run waits its turn behind another one.
    const first = personal({ trigger: daily, steps: [addsIdea("Before")], createdAt: new Date(0) });
    app.db.insert(automationRuns).values({ id: "waits", automationId: id, rowId: null, key: "schedule:2027-01-04T08:00:00.000Z", status: "queued" }).run();
    change(id, { enabled: false });
    await app.automations.tick(at(4));
    expect(lines(first)).toHaveLength(1);
    expect(lines(id)).toEqual([]);
    change(id, { enabled: true });
    await app.automations.tick(at(4, "08:05"));
    expect(lines(id)).toMatchObject([{ key: "schedule:2027-01-04T08:00:00.000Z", status: "ok" }]);
    await app.automations.tick(at(4, "08:06"));
    expect(lines(id)).toHaveLength(1);
  });
});

describe("what a run did", () => {
  it("is kept as counts, for each kind of step", async () => {
    const page = await alex.createPage(home, "Summary");
    const other = await alex.createPage(home, "Archive");
    const append = (pageId: string | null, content = "More") => ({ type: "append_page", pageId, content });
    expect(await outcome(personal({ steps: [addsIdea("One"), addsIdea("Two")] }))).toEqual({ rows: 2 });
    expect(await outcome(personal({ steps: [{ type: "create_page", parentId: page, title: "New" }] }))).toEqual({ pages: 1 });
    // The same page twice is one page; a text that comes out empty adds nothing.
    expect(await outcome(personal({ steps: [append(page), append(page), append(other), append(other, "{{row.title}}")] }))).toEqual({ appended: 2 });
    expect(await outcome(personal({ steps: [tell()] }))).toEqual({ told: 1 });
    // A run that did nothing says so; one that was skipped has nothing to say.
    expect(await outcome(personal({ steps: [append(other, "{{row.title}}")] }))).toEqual({});
    expect(await outcome(personal({ steps: [{ type: "open", url: "https://example.org" }] }))).toBeNull();

    const id = routine({ steps: [setsNote(), setsNote("{{row.title}}!"), append(null)] });
    const empty = routine({ steps: [setsNote("{{row.Note}}")] });
    await addRow("Bins");
    expect(lines(id)[0]!.outcome).toEqual({ updated: 1, appended: 1 });
    expect(lines(empty)).toMatchObject([{ status: "ok" }]);
  });

  it("is kept of a run that failed halfway too, and is listed", async () => {
    const id = routine({ steps: [addsIdea("SECRET-TITLE"), { type: "add_row", databaseId: "nowhere", values: {} }] });
    await addRow("Bins");
    expect(lines(id)).toMatchObject([{ status: "error", outcome: { rows: 1 } }]);
    const [listed] = (await alex.get(`/api/databases/${tasks}/automations`)).json().automations;
    expect(listed.runs[0]).toMatchObject({ status: "error", outcome: { rows: 1 } });
    expect(listed).not.toHaveProperty("runCounts");
  });

  it("counts the rows an AI step added, the sources it couldn't read, and holds nothing but numbers", async () => {
    const { id: samId } = await person("Sam");
    const gone = await alex.createPage(home, "SECRET-GONE");
    const kept = await alex.createPage(home, "Plans");
    const id = personal({
      name: "SECRET-NAME",
      steps: [
        ask({ ...intoIdeas(), ...reads({ pages: [{ id: kept, subpages: false }, { id: gone, subpages: false }] }) }),
        tell({ to: [{ kind: "runner" }, { kind: "users", userIds: [samId] }], title: "SECRET-TEXT" }),
      ],
    });
    await alex.delete(`/api/pages/${gone}`);
    fake.state.replies = [suggests("SECRET-ONE", "SECRET-TWO"), REVIEWED];
    const line = await run(id);
    expect(line).toMatchObject({ status: "ok" });
    expect(line.outcome).toEqual({ rows: 2, told: 1, untold: 1, unread: 1 } satisfies AutomationRunOutcome);
    const json = app.db.$client.prepare("SELECT outcome FROM automation_runs WHERE id = ?").pluck().get(line.id) as string;
    expect(json).not.toContain("SECRET");
    for (const value of Object.values(JSON.parse(json))) expect(typeof value).toBe("number");
  });
});

describe("what a notify step tells about", () => {
  it("is the row that set the routine off, whatever its steps wrote", async () => {
    const { client: sam, id: samId } = await person("Sam");
    await share(tasks, samId, "viewer");
    const id = routine({ steps: [addsIdea(), tell({ ...toPeople(samId), title: "{{row.title}}: {{result}}" })] });
    const row = await addRow("Bins");
    // What was written is counted for someone who can't read where, and not named.
    expect(await told(sam)).toMatchObject([{ pageId: row, title: "Bins: 1 row added", actorName: "Alex" }]);
    expect(lines(id)[0]!.outcome).toEqual({ rows: 1, told: 1 });
  });

  it("is the place its steps wrote to last, for those who can read it", async () => {
    const { client: sam, id: samId } = await person("Sam");
    const { client: eve, id: eveId } = await person("Eve");
    await share(ideas, samId, "viewer");
    await share(tasks, eveId, "viewer");
    const id = routine({
      trigger: daily,
      steps: [ask(intoIdeas()), tell({ to: [{ kind: "runner" }, { kind: "users", userIds: [samId, eveId] }], title: "{{result}}" })],
    });
    fake.state.replies = [suggests("One", "Two", "Three")];
    await app.automations.tick(at(4));
    await settle();
    expect(lines(id)).toMatchObject([{ status: "ok", outcome: { rows: 3, told: 2, untold: 1 } }]);
    // The database written to, and not the one the routine belongs to, which Eve can read.
    for (const c of [alex, sam]) expect(await told(c)).toMatchObject([{ pageId: ideas, title: "3 new rows in Ideas" }]);
    expect(await told(eve)).toEqual([]);

    // Each other kind of place: the row, the page made and the page added to; else the routine's own database.
    const journal = await alex.createPage(home, "Journal");
    const placeOf = async (steps: unknown[]) => {
      await alex.post("/api/comments/notifications/read", {});
      expect(await run(routine({ trigger: { type: "manual" }, steps: [...steps, tell()] }))).toMatchObject({ status: "ok", outcome: { told: 1 } });
      return (await told(alex)).find((n) => !n.read)!;
    };
    expect(await placeOf([addsIdea("Kites")])).toMatchObject({ pageTitle: "Kites" });
    expect(await placeOf([addsIdea("Boats"), { type: "create_page", parentId: journal, title: "Week 1" }])).toMatchObject({ pageTitle: "Week 1" });
    expect(await placeOf([{ type: "append_page", pageId: journal, content: "x" }])).toMatchObject({ pageId: journal });
    expect(await placeOf([])).toMatchObject({ pageId: tasks });
  });

  it("is nothing for a personal routine that wrote nothing: people chosen by name get the author's words alone", async () => {
    const [sam, eve, zoe] = [await person("Sam"), await person("Eve"), await person("Zoe")];
    for (const { id } of [sam, eve, zoe]) expect((await alex.put(`/api/workspaces/${home}/members`, { userId: id, role: "viewer" })).statusCode).toBe(200);
    const everyone = { to: [{ kind: "runner" }, { kind: "users", userIds: [sam.id, eve.id, zoe.id] }] };
    const id = personal({ name: "SECRET-NAME", steps: [tell({ ...everyone, title: "Bins out tonight", body: "The blue one" })] });
    expect(await outcome(id)).toEqual({ told: 4 });
    expect(await told(alex)).toMatchObject([{ title: "Bins out tonight", pageId: null, link: `/routines/${id}?tab=history`, pageTitle: "SECRET-NAME" }]);
    for (const { client } of [sam, eve]) {
      const [notice] = await told(client);
      expect(notice).toMatchObject({ title: "Bins out tonight", excerpt: "The blue one", pageId: null, link: null, pageTitle: "", actorName: "Alex" });
      expect(JSON.stringify(notice)).not.toMatch(new RegExp(`SECRET-NAME|${id}`));
    }

    // Someone Alex no longer shares anything with, and someone whose account was disabled.
    expect((await alex.delete(`/api/workspaces/${home}/members/${zoe.id}`)).statusCode).toBe(200);
    app.db.update(users).set({ disabled: true }).where(eq(users.id, eve.id)).run();
    expect(await outcome(id)).toEqual({ told: 2, untold: 2 });
    const kept = (userId: string) => app.db.select().from(automationNotices).where(eq(automationNotices.userId, userId)).all();
    expect([sam, eve, zoe].map((p) => kept(p.id).length)).toEqual([2, 1, 1]);

    // What the run did, and what a model wrote, stay with the owner.
    for (const title of ["{{result}}", "{{ai.text}}", "{{ AI.Text }}", "{{ Result }}"]) {
      const quiet = personal({ steps: [ask(), tell({ ...everyone, title: `News: ${title}` })] });
      expect(await outcome(quiet), title).toEqual({ told: 1, untold: 3 });
    }
    expect((await told(alex)).slice(0, 4).map((n) => n.title).sort()).toEqual(["News:", "News:", "News: Summed up.", "News: Summed up."]);
    expect(kept(sam.id)).toHaveLength(2);
  });

  it("reaches twenty of the people a column names, and counts the others", async () => {
    const ids = Array.from({ length: NOTIFY_RECIPIENTS_MAX + 5 }, (_, i) => `reader-${i}`);
    app.db.insert(users).values(ids.map((id) => ({ id, name: id, email: `${id}@example.com`, passwordHash: "-" }))).run();
    app.db.insert(workspaceMembers).values(ids.map((userId) => ({ userId, workspaceId: home, role: "viewer" as const }))).run();
    const id = routine({ steps: [tell({ to: [{ kind: "people", propertyId: col.Who, fallback: "none" }] })] });
    // Alex adds the row, and is none of those it names: nobody is left out for having done it.
    const row = await addRow("Party", { [col.Who!]: ids });
    expect(lines(id)).toMatchObject([{ status: "ok", outcome: { told: 20, untold: 5 }, error: tIn("en", "button.notifyCapped", { count: 5, max: 20 }) }]);
    const reached = app.db.select().from(pageMentions).where(and(eq(pageMentions.pageId, row), eq(pageMentions.kind, "automation"))).all();
    expect(new Set(reached.map((n) => n.userId))).toEqual(new Set(ids.slice(0, 20)));
    expect(reached).toHaveLength(20);
  });

  it("is told quietly where the step says so, with a page and without one", async () => {
    const { id: samId } = await person("Sam");
    await alex.put(`/api/workspaces/${home}/members`, { userId: samId, role: "viewer" });
    const both = { to: [{ kind: "runner" }, { kind: "users", userIds: [samId] }] };
    for (const id of [personal({ steps: [tell({ ...both, quiet: true })] }), personal({ steps: [addsIdea(), tell({ ...both, quiet: true })] })])
      expect(await run(id)).toMatchObject({ outcome: { told: 2 } });
    // One that goes to the runner instead keeps it.
    expect(await outcome(personal({ steps: [ask(), tell({ ...both, title: "{{ai.text}}", quiet: true })] }))).toEqual({ told: 1, untold: 1 });
    expect(pushes).toEqual([]);
    await run(personal({ steps: [tell(both)] }));
    expect(pushes.map((p) => p.endpoint).sort()).toEqual(["https://push.example.com/alex", "https://push.example.com/sam"]);
  });

  it("adds up during a day of the routine's own time zone while it is unread, where the step says so", async () => {
    const midnight = Math.ceil(Date.now() / DAY) * DAY;
    /** Runs it at this hour after the next midnight in Greenwich; five hours less in Lima. */
    const at = (hour: number, id: string) => runAfter(midnight + hour * HOUR - Date.now(), id);
    const steps = (more: object) => [ask(), tell({ title: "Due", body: "{{ai.text}}", ...more })];
    const [adding, plain] = [{ daily: true }, {}].map((more) => routine({ trigger: { type: "manual" }, timeZone: "America/Lima", steps: steps(more) }));
    const said = async () => Object.fromEntries((await told(alex)).map((n) => [n.excerpt, n.read]));
    for (const id of [adding!, plain!]) {
      fake.state.replies = ["Milk"];
      await at(20, id);
      fake.state.replies = ["Bread"];
      // The next day in Greenwich, and still the same one in Lima.
      await at(27, id);
    }
    expect(await said()).toEqual({ "Bread\nMilk": false, Bread: false });
    fake.state.replies = ["Salt"];
    await at(30, adding!);
    expect(await said()).toEqual({ Salt: false, Bread: false });
    await alex.post("/api/comments/notifications/read", {});
    fake.state.replies = ["Eggs"];
    await at(31, adding!);
    expect(await said()).toEqual({ Eggs: false, Bread: true });
  });

  it("is skipped when the step waits for something new and the run wrote nothing", async () => {
    const page = await alex.createPage(home, "Summary");
    const news = (...steps: unknown[]) => personal({ steps: [...steps, tell({ when: "changed", title: "{{result}}" })] });
    expect(await outcome(news())).toEqual({});
    expect(await outcome(news({ type: "append_page", pageId: page, content: "{{row.title}}" }))).toEqual({});
    fake.state.replies = [suggests()];
    const rows = ask(intoIdeas());
    expect(await outcome(news(rows))).toEqual({});
    expect(await told(alex)).toEqual([]);
    fake.state.replies = [suggests("One")];
    expect(await outcome(news(rows))).toEqual({ rows: 1, told: 1 });
    expect(await told(alex)).toMatchObject([{ title: "1 new row in Ideas" }]);
    // Telling someone is no news by itself.
    expect(await outcome(personal({ steps: [tell(), tell({ when: "changed" })] }))).toEqual({ told: 1 });
    expect(await outcome(personal({ steps: [tell({ when: "always" })] }))).toEqual({ told: 1 });
  });
});

describe("{{result}}", () => {
  const says = async (steps: unknown[], more: Partial<typeof automations.$inferInsert> = {}) => {
    const id = personal({ steps: [...steps, tell({ title: "[{{result}}]" })], ...more });
    await alex.post("/api/comments/notifications/read", {});
    expect(await run(id)).toMatchObject({ status: "ok" });
    return (await told(alex)).find((n) => !n.read)!.title;
  };

  it("names what the run wrote and where, in the owner's language, and is empty when that is nothing", async () => {
    const page = await alex.createPage(home, "Weekly summary");
    const append = { type: "append_page", pageId: page, content: "x" };
    const create = { type: "create_page", parentId: page, title: "Week of {{today}}" };
    expect(await says([])).toBe("[]");
    expect(await says([addsIdea("One")])).toBe("[1 new row in Ideas]");
    expect(await says([append])).toBe("[Text added to Weekly summary]");
    expect(await says([create])).toMatch(/^\[New page Week of \d{4}-\d\d-\d\d\]$/);
    expect(await says([addsIdea("Two"), addsIdea("Three"), append])).toBe("[2 new rows in Ideas, text added to Weekly summary]");
    expect(await says([create, create])).toBe("[2 pages created]");
    const nameless = await alex.createPage(home, "");
    expect(await says([{ ...append, pageId: nameless }])).toBe("[Text added to Untitled]");
    app.db.update(users).set({ locale: "de" }).where(eq(users.id, alexId)).run();
    expect(await says([addsIdea("Vier"), addsIdea("Fünf")])).toBe("[2 neue Zeilen in Ideas]");
    expect(await says([create])).toMatch(/^\[Neue Seite Week of /);
  });

  it("never says what a model wrote", async () => {
    fake.state.replies = ["MODEL-TEXT"];
    const page = await alex.createPage(home, "Weekly summary");
    expect(await says([ask(), { type: "append_page", pageId: page, content: "{{ai.text}}" }])).toBe("[Text added to Weekly summary]");
    // A page the model gave its title to, as steps saved before that was refused may.
    expect(await says([ask(), { type: "create_page", parentId: page, title: "{{ai.text}}", content: "" }])).toBe("[1 page created]");
    expect(await says([ask(), addsIdea("{{ai.text}}")])).toBe("[1 new row in Ideas]");
  });
});

describe("a notify step that holds what a model wrote", () => {
  it("reaches the runner only, whomever a step saved before names", async () => {
    const { client: sam, id: samId } = await person("Sam");
    const { client: eve, id: eveId } = await person("Eve");
    for (const id of [samId, eveId]) await alex.put(`/api/workspaces/${home}/members`, { userId: id, role: "viewer" });
    const id = routine({ trigger: { type: "manual" }, steps: [ask(), tell({ ...toPeople(samId, eveId), title: "Digest", body: "{{ai.text}}" })] });
    expect(await outcome(id)).toEqual({ told: 1, untold: 2 });
    expect(await told(alex)).toMatchObject([{ title: "Digest", excerpt: "Summed up." }]);
    expect([await told(sam), await told(eve)]).toEqual([[], []]);
    // The author's own words, and what the run did, still reach them.
    const plain = routine({ trigger: { type: "manual" }, steps: [ask(), tell({ ...toPeople(samId, eveId), title: "Digest is ready" })] });
    expect(await outcome(plain)).toEqual({ told: 2 });
    expect(await told(sam)).toMatchObject([{ title: "Digest is ready", pageId: tasks }]);
  });

  it("reaches the owner after their own change too, which any other notice is not sent for", async () => {
    const { client: sam, id: samId } = await person("Sam");
    await alex.put(`/api/workspaces/${home}/members`, { userId: samId, role: "editor" });
    const onChange = (...steps: unknown[]) => routine({ trigger: { type: "row_changed", propertyIds: [col.Note!] }, steps });
    const row = await addRow("Bins");
    const heard = async (id: string, by = alex) => {
      expect((await by.patch(`/api/databases/${tasks}/rows/${row}`, { values: { [col.Note!]: randomUUID() } })).statusCode).toBe(200);
      await settle();
      change(id, { enabled: false });
      const { status, outcome } = lines(id).at(-1)!;
      const said = await Promise.all([alex, sam].map(async (c) => (await told(c)).filter((n) => !n.read).map((n) => `${n.title}: ${n.excerpt}`)));
      for (const c of [alex, sam]) await c.post("/api/comments/notifications/read", {});
      return { status, outcome, alex: said[0], sam: said[1] };
    };
    const both = { to: [{ kind: "runner" }, { kind: "users", userIds: [samId] }] };
    const answer = { title: "Digest", body: "{{ai.text}}" };
    expect(await heard(onChange(ask(), tell(answer)))).toEqual({ status: "ok", outcome: { told: 1 }, alex: ["Digest: Summed up."], sam: [] });
    expect(pushes.map((p) => p.endpoint)).toEqual(["https://push.example.com/alex"]);
    // The author's own words say nothing new to whoever made the change, with an AI step before them or not.
    for (const before of [[ask()], []]) expect(await heard(onChange(...before, tell({ body: "Look" })))).toEqual({ status: "ok", outcome: {}, alex: [], sam: [] });
    // The others hear those words, and never the answer: a step saved before that was refused tells the owner in their place.
    expect(await heard(onChange(ask(), tell(both)))).toEqual({ status: "ok", outcome: { told: 1 }, alex: [], sam: ["Done: "] });
    for (const to of [both, toPeople(samId)])
      expect(await heard(onChange(ask(), tell({ ...to, ...answer })))).toEqual({ status: "ok", outcome: { told: 1, untold: 1 }, alex: ["Digest: Summed up."], sam: [] });
    // After Sam's change the owner is told as ever, and Sam not.
    expect(await heard(onChange(ask(), tell({ ...both, ...answer })), sam)).toMatchObject({ alex: ["Digest: Summed up."], sam: [] });
    expect(await heard(onChange(tell(both)), sam)).toEqual({ status: "ok", outcome: { told: 1 }, alex: ["Done: "], sam: [] });
  });

  it("is not made by a cell that names its variable: a formula's result is put in as it is", async () => {
    const { client: sam, id: samId } = await person("Sam");
    await share(tasks, samId, "viewer");
    fake.state.replies = ["MODEL-SECRET"];
    const page = await alex.createPage(home, "Journal");
    const cell = '{{= prop("Note")}}';
    const id = routine({
      steps: [
        ask(),
        { type: "append_page", pageId: page, content: `Read: ${cell}` },
        tell({ ...toPeople(samId), title: `N: ${cell}`, body: `${cell} {{row.Note}}` }),
      ],
    });
    await addRow("Bins", { [col.Note!]: "{{ai.text}} {{user.email}}" });
    expect(lines(id)).toMatchObject([{ status: "ok", outcome: { told: 1 } }]);
    const literal = "{{ai.text}} {{user.email}}";
    expect(await told(sam)).toMatchObject([{ title: `N: ${literal}`, excerpt: `${literal} ${literal}` }]);
    const written = (await alex.get(`/api/pages/${page}/content`)).json().markdown as string;
    expect(written).toContain("Read: ");
    expect(written).not.toMatch(/MODEL-SECRET|alex@example\.com/);
  });

  it("is one that holds the title a model gave to what was made: the others hear what was made instead", async () => {
    const { client: sam, id: samId } = await person("Sam");
    const { client: eve, id: eveId } = await person("Eve");
    // Sam can't read the ideas; Eve can, and is not told the title either.
    for (const id of [samId, eveId]) await share(tasks, id, "viewer");
    await share(ideas, eveId, "viewer");
    const everyone = { to: [{ kind: "runner" }, { kind: "users", userIds: [samId, eveId] }] };
    const heard = async (steps: unknown[], replies: string[], more: Record<string, unknown> = {}) => {
      fake.state.replies = replies;
      const row = await addRow("Bins");
      const id = routine({ steps: [...steps, tell({ ...everyone, title: "N: {{created.title}}", ...more })] });
      // Added by a script: nobody is told about what they did themselves.
      await reported(row, "agent", null);
      await settle();
      change(id, { enabled: false });
      const last = async (c: Client) => (await told(c))[0]!.title;
      return [await last(alex), await last(sam), await last(eve)];
    };
    const secret = ["MODEL-SECRET"];
    expect(await heard([ask(), addsIdea("{{ai.text}}")], secret)).toEqual(["N: MODEL-SECRET", "N: 1 row added", "N: 1 new row in Ideas"]);
    expect(await heard([ask(intoIdeas())], [suggests("MODEL-ONE", "MODEL-TWO")])).toEqual(["N: MODEL-TWO", "N: 2 rows added", "N: 2 new rows in Ideas"]);
    // It says so once.
    expect(await heard([ask(), addsIdea("{{ AI.text }}")], secret, { title: "{{result}}. {{ Created.Title }}" })).toEqual([
      "1 new row in Ideas. MODEL-SECRET",
      "1 row added.",
      "1 new row in Ideas.",
    ]);
    // Handed on from one to the next, it stays the model's.
    const page = await alex.createPage(home, "Journal");
    await share(page, eveId, "viewer");
    const copied = { type: "create_page", parentId: page, title: "On {{created.title}}" };
    expect(await heard([ask(), addsIdea("{{ai.text}}"), copied], secret)).toEqual(["N: On MODEL-SECRET", "N: 1 row added, 1 page created", "N: 1 new row in Ideas, 1 page created"]);
    // The author's own titles are told as they are.
    expect(await heard([ask(), addsIdea("{{ai.text}}"), addsIdea("Kites")], secret)).toEqual(["N: Kites", "N: Kites", "N: Kites"]);
    expect(JSON.stringify([await feed(sam), await feed(eve)])).not.toContain("MODEL");
  });
});

describe("how deep an AI step is asked", () => {
  const depths = (id: string) =>
    app.db
      .select()
      .from(aiRuns)
      .where(and(eq(aiRuns.origin, "automation"), eq(aiRuns.originId, id)))
      .all()
      .map((r) => (r.input as { request: { depth: string } }).request.depth);

  it("is checked when it reads more than its row and others see the result, whatever the step says", async () => {
    fake.state.replies = [suggests("One"), REVIEWED];
    const page = await alex.createPage(home, "Plans");
    const writes = ask({ ...reads({ viewId: col.view }), ...intoIdeas() });
    const id = routine({ trigger: { type: "manual" }, steps: [writes] });
    expect(await run(id)).toMatchObject({ status: "ok", outcome: { rows: 1 } });
    expect(depths(id)).toEqual(["checked"]);
    expect(fake.calls).toHaveLength(2);
    // What is stored stays as its author chose it.
    expect(stored(id).steps).toMatchObject([{ depth: "quick" }]);

    fake.state.replies = ["Summed up.", REVIEWED];
    const appends = personal({ steps: [ask(reads({ pages: [{ id: page, subpages: false }] })), { type: "append_page", pageId: page, content: "{{ai.text}}" }] });
    expect(await run(appends)).toMatchObject({ status: "ok" });
    expect(depths(appends)).toEqual(["checked"]);
  });

  it("stays as chosen for a step that reads its own row, and for a message to the owner alone", async () => {
    const cell = routine({ steps: [ask(reads({ row: true })), setsNote("{{ai.text}}")] });
    await addRow("Bins");
    expect(lines(cell)).toMatchObject([{ status: "ok", outcome: { updated: 1 } }]);
    expect(depths(cell)).toEqual(["quick"]);
    expect(fake.calls).toHaveLength(1);

    const message = routine({ trigger: { type: "manual" }, steps: [ask(reads({ viewId: col.view })), tell({ title: "{{ai.text}}" })] });
    expect(await run(message)).toMatchObject({ status: "ok", outcome: { told: 1 } });
    expect(depths(message)).toEqual(["quick"]);
    expect(fake.calls).toHaveLength(2);
  });
});

describe("a row that goes to the trash while the AI works", () => {
  const about = () => [ask(reads({ row: true })), addsIdea("{{row.title}}: {{ai.text}}"), tell()];
  const rowsOf = async () => (await alex.get(`/api/databases/${tasks}`)).json().database.rows as { id: string }[];
  beforeEach(() => {
    fake.state.meanwhile = async () => {
      for (const { id } of await rowsOf()) expect((await alex.delete(`/api/pages/${id}`)).statusCode).toBe(200);
    };
  });

  it("is written nothing about, and neither asked about nor a failure of the routine", async () => {
    const id = routine({ steps: about() });
    const asks = routine({ steps: about(), access: { edit: "owner", ask: true } });
    for (let i = 0; i < PAUSE_AFTER; i++) await addRow(`Dentist ${i}`);
    expect(await rowsOf()).toEqual([]);
    for (const each of [id, asks]) {
      expect(states(each)).toEqual(Array(PAUSE_AFTER).fill("error: The row of this run no longer exists."));
      // Without a duration, a run counts for nothing after a restart either.
      expect(lines(each).map((l) => [l.durationMs, l.held, l.outcome])).toEqual(Array(PAUSE_AFTER).fill([null, null, null]));
      expect(stored(each)).toMatchObject({ enabled: true, pausedReason: null });
    }
    expect(await titlesOf(ideas)).toEqual([]);
    expect(await feed(alex)).toEqual([]);
  });

  it("is what a routine about removed rows is for", async () => {
    const id = routine({ trigger: { type: "row_removed" }, steps: about() });
    const row = await addRow("Dentist");
    expect((await alex.delete(`/api/pages/${row}`)).statusCode).toBe(200);
    await settle();
    expect(states(id)).toEqual(["ok"]);
    expect(await titlesOf(ideas)).toEqual(["Dentist: Summed up."]);
  });
});

describe("how much a routine may run", () => {
  const { runsPerDay, runsPerHour } = ROUTINE_LIMITS;

  it("skips what comes after a day's runs, says so once, and is neither paused nor failing", async () => {
    const start = Date.now() - HOUR;
    const updatedAt = new Date(start - DAY);
    const id = personal({ steps: [addsIdea()], updatedAt, runCounts: { day: [start, runsPerDay - 1] } });
    expect(await run(id)).toMatchObject({ status: "ok" });
    const said = await run(id);
    expect(said).toMatchObject({ status: "skipped", error: "daily_limit", key: `limit:day:${start}`, outcome: null });
    // Each later one is that line again.
    for (let i = 0; i < 50; i++) expect((await run(id)).id).toBe(said.id);
    expect(lines(id)).toHaveLength(2);
    expect(await titlesOf(ideas)).toHaveLength(1);
    expect(stored(id)).toMatchObject({ enabled: true, pausedReason: null, updatedAt, runCounts: { day: [start, runsPerDay] } });
    expect(await feed(alex)).toEqual([]);

    // A day after it began, the count starts again with the next run; what is said then is another line.
    change(id, { runCounts: { day: [start - DAY, runsPerDay] } });
    expect(await run(id)).toMatchObject({ status: "ok" });
    const [began, runs] = stored(id).runCounts!.day!;
    expect(runs).toBe(1);
    expect(began).toBeGreaterThan(start);
    change(id, { runCounts: { day: [began, runsPerDay] } });
    expect((await run(id)).key).toBe(`limit:day:${began}`);
    // Begun by a clock that was ahead: it would never be over.
    change(id, { runCounts: { day: [Date.now() + 300 * DAY, runsPerDay] } });
    expect(await run(id)).toMatchObject({ status: "ok" });
  });

  it("counts apart from the log, which keeps fewer runs, and leaves the time of the last change alone", async () => {
    const id = personal({ steps: [addsIdea()] });
    for (let i = 0; i < 25; i++) await run(id);
    expect(lines(id)).toHaveLength(20);
    expect(stored(id)).toMatchObject({ updatedAt: null, runCounts: { day: [expect.any(Number), 25] } });
    // Only a trigger about rows has an hour's count.
    expect(stored(id).runCounts).not.toHaveProperty("hour");
  });

  it("keeps the lines that say so no longer than other runs", async () => {
    const id = personal({ steps: [addsIdea()] });
    const old = (i: number) => new Date(Date.now() - (30 - i) * DAY);
    app.db
      .insert(automationRuns)
      .values(Array.from({ length: 25 }, (_, i) => ({ id: `old-${i}`, automationId: id, key: `limit:day:${i}`, status: "skipped", error: "daily_limit", createdAt: old(i) })))
      .run();
    await run(id);
    expect(lines(id)).toHaveLength(20);
    expect(lines(id).map((l) => l.id)).not.toContain("old-5");
  });

  it("stops a trigger about rows after an hour's runs, and goes on in the next hour", async () => {
    const id = routine({ trigger: { type: "row_changed", propertyIds: [] }, steps: [addsIdea()], runCounts: { day: [Date.now() - 1000, 5], hour: [Date.now() - 1000, runsPerHour - 1] } });
    const row = await addRow("Bins");
    for (let i = 0; i < 4; i++) await setCells(row, { [col.Note!]: `${i}` });
    expect(states(id)).toEqual(["ok", "skipped: hourly_limit"]);
    // The line keeps the row, so that it can be run again for it.
    expect(lines(id)[1]).toMatchObject({ rowId: row });
    const { day, hour } = stored(id).runCounts!;
    change(id, { runCounts: { day: day!, hour: [hour![0] - HOUR, hour![1]] } });
    await setCells(row, { [col.Note!]: "next" });
    expect(stored(id).runCounts).toEqual({ day: [day![0], 7], hour: [expect.any(Number), 1] });
    expect(states(id)).toEqual(["ok", "skipped: hourly_limit", "ok"]);
  });

  it("doesn't count a change that didn't meet the conditions", async () => {
    const done = { type: "row", filter: { mode: "and", children: [{ propertyId: col.Status, operator: "is", value: "done" }] } };
    const id = routine({ trigger: { type: "row_changed", propertyIds: [] }, conditions: [done], steps: [addsIdea()] });
    const row = await addRow("Bins");
    for (let i = 0; i < 5; i++) await setCells(row, { [col.Note!]: `${i}` });
    expect(lines(id)).toEqual([]);
    expect(stored(id).runCounts).toBeNull();
    await setCells(row, { [col.Status!]: "done" });
    expect(stored(id).runCounts).toMatchObject({ day: [expect.any(Number), 1], hour: [expect.any(Number), 1] });
    // Nor does one say that a limit held it back.
    const now = Date.now();
    change(id, { runCounts: { day: [now, runsPerHour], hour: [now, runsPerHour] } });
    await setCells(row, { [col.Status!]: "open" });
    expect(states(id)).toEqual(["ok"]);
    await setCells(row, { [col.Status!]: "done" });
    expect(states(id)).toEqual(["ok", "skipped: hourly_limit"]);
  });

  const isDone = () => ({ type: "row", filter: { mode: "and", children: [{ propertyId: col.Status, operator: "is", value: "done" }] } });
  /** That many tasks, of which only the last one is done. */
  const manyRows = async (n: number, values: Record<string, unknown> = {}) => {
    const rows: string[] = [];
    for (let i = 1; i <= n; i++) rows.push(await addRow(`Task ${i}`, { ...values, [col.Status!]: i === n ? "done" : "open" }));
    return rows;
  };

  it("runs for the one row that meets the conditions among many removed at once", async () => {
    const rows = await manyRows(runsPerHour + 10);
    const some = routine({ trigger: { type: "row_removed" }, conditions: [isDone()], steps: [addsIdea("Gone: {{row.title}}")] });
    const all = routine({ trigger: { type: "row_removed" }, steps: [{ type: "append_page", pageId: ideas, content: "{{row.none}}" }] });
    expect((await alex.post(`/api/databases/${tasks}/rows/delete`, { ids: rows })).statusCode).toBe(200);
    await settle();
    expect(lines(some)).toMatchObject([{ status: "ok", rowId: rows.at(-1) }]);
    expect(await titlesOf(ideas)).toEqual([`Gone: Task ${rows.length}`]);
    expect(stored(some).runCounts).toMatchObject({ day: [expect.any(Number), 1], hour: [expect.any(Number), 1] });
    // One without conditions stops at the limit all the same, and says so once.
    expect(lines(all).filter((l) => l.status === "ok")).toHaveLength(runsPerHour);
    expect(lines(all).filter((l) => l.status !== "ok")).toMatchObject([{ status: "skipped", error: "hourly_limit", rowId: rows[runsPerHour] }]);
    expect(stored(all).runCounts).toMatchObject({ day: [expect.any(Number), runsPerHour], hour: [expect.any(Number), runsPerHour] });
  }, 60_000);

  it("reads the conditions when a run's turn comes, after what the routines before it changed", async () => {
    routine({ steps: [{ type: "update_row", values: { [col.Status!]: "Done" } }] });
    const next = routine({ conditions: [isDone()], steps: [addsIdea()] });
    const row = await addRow("Bins");
    expect(lines(next)).toMatchObject([{ status: "ok", rowId: row }]);
    expect(stored(next).runCounts).toMatchObject({ hour: [expect.any(Number), 1] });
  });

  it("counts neither the dates that don't meet the conditions, nor what the loop guard or the budget stops", async () => {
    const day = (await alex.post(`/api/databases/${tasks}/properties`, { name: "Due", type: "date", config: {} })).json().property.id as string;
    const rows = await manyRows(5, { [day]: { start: "2027-01-04", end: null } });
    const now = Date.now();
    const dated = routine({
      trigger: { type: "date_reached", propertyId: day },
      timeZone: "UTC",
      conditions: [isDone()],
      steps: [addsIdea("{{row.title}}")],
      runCounts: { day: [now, runsPerDay - 1] },
    });
    await app.automations.tick(at(4, "09:00"));
    expect(states(dated).sort()).toEqual(["ok", ...Array(4).fill("skipped: conditions")]);
    expect(lines(dated).find((l) => l.status === "ok")!.rowId).toBe(rows.at(-1));
    expect(stored(dated).runCounts).toEqual({ day: [now, runsPerDay] });

    const loops = routine({ trigger: { type: "row_changed", propertyIds: [] }, steps: [setsNote("again")] });
    for (let i = 0; i < LOOP_RUNS + 3; i++) await setCells(rows[0]!, { [col.Note!]: `${i}` });
    expect(states(loops).filter((s) => s === "skipped: loop_guard")).toHaveLength(3);
    expect(stored(loops).runCounts).toMatchObject({ hour: [expect.any(Number), LOOP_RUNS] });

    const asks = personal({ steps: [ask(), tell({ title: "{{ai.text}}" })] });
    fake.state.budget = { limit: 5, used: 5 };
    expect(await run(asks)).toMatchObject({ status: "skipped", error: "budget" });
    expect(stored(asks).runCounts).toBeNull();
    fake.state.budget = { limit: 5, used: 0 };
    expect(await run(asks)).toMatchObject({ status: "ok" });
    expect(stored(asks).runCounts).toMatchObject({ day: [expect.any(Number), 1] });
  });

  it("holds back dates and schedules too, once for all of them, and only those that didn't run yet", async () => {
    const day = (await alex.post(`/api/databases/${tasks}/properties`, { name: "Due", type: "date", config: {} })).json().property.id as string;
    for (let i = 0; i < 5; i++) await addRow(`Task ${i}`, { [day]: { start: "2027-01-04", end: null } });
    const now = Date.now();
    const dated = routine({ trigger: { type: "date_reached", propertyId: day }, timeZone: "UTC", steps: [setsNote()], runCounts: { day: [now, runsPerDay - 2] } });
    await app.automations.tick(at(4, "09:00"));
    await app.automations.tick(at(4, "09:20"));
    expect(states(dated).sort()).toEqual(["ok", "ok", "skipped: daily_limit"]);
    // A date has no hour's count: all of a day's reminders go off together.
    expect(stored(dated).runCounts).not.toHaveProperty("hour");
    // The window is over in time: the others go off after all.
    change(dated, { runCounts: { day: [now - DAY, runsPerDay] } });
    await app.automations.tick(at(4, "09:40"));
    expect(lines(dated).filter((l) => l.status === "ok")).toHaveLength(5);

    const ran = personal({ trigger: daily, steps: [addsIdea("At eight")] });
    await app.automations.tick(at(4, "10:00"));
    change(ran, { runCounts: { day: [now, runsPerDay] } });
    await app.automations.tick(at(4, "10:01"));
    expect(states(ran)).toEqual(["ok"]);
    await app.automations.tick(at(5));
    await app.automations.tick(at(5, "08:02"));
    expect(states(ran)).toEqual(["ok", "skipped: daily_limit"]);
  });

  it("runs with its owner's rights, not with those of a token whose request set it off", async () => {
    const own = await alex.createPage(await alex.personalWorkspace(), "Private notes");
    const id = routine({ steps: [{ type: "append_page", pageId: own, content: "{{row.title}}" }] });
    const token = (await alex.post("/api/tokens", { name: "Script", workspaceIds: [home], readOnly: false, expiresInDays: null })).json().token as string;
    const added = await new Client(app).post(`/api/databases/${tasks}/rows`, { title: "By a script", values: {} }, { authorization: `Bearer ${token}` });
    expect(added.statusCode, added.body).toBe(200);
    await settle();
    expect(states(id)).toEqual(["ok"]);
    expect((await alex.get(`/api/pages/${own}/content`)).json().markdown).toContain("By a script");
  });
});

describe("dates and set times that something stands in the way of", () => {
  const dueColumn = async () => (await alex.post(`/api/databases/${tasks}/properties`, { name: "Due", type: "date", config: {} })).json().property.id as string;
  const timed = (id: string) => lines(id).filter((l) => l.key?.startsWith("schedule:"));
  const noteOf = async (row: string) => (await alex.get(`/api/databases/${tasks}/rows/${row}`)).json().row.values[col.Note!] as unknown;

  it("are known to have run for a week, however many runs came after them", async () => {
    const id = personal({ trigger: daily, steps: [addsIdea("At eight")] });
    await app.automations.tick(at(4, "08:00"));
    await settle();
    const [first] = lines(id);
    expect(first).toMatchObject({ key: "schedule:2027-01-04T08:00:00.000Z", status: "ok" });
    // The runs by hand come later in the day: more of them than the history keeps.
    app.db.update(automationRuns).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(automationRuns.id, first!.id)).run();
    for (let i = 0; i < 21; i++) await run(id);
    await app.automations.tick(at(4, "15:00"));
    await settle();
    expect(timed(id).map((l) => l.id)).toEqual([first!.id]);
    expect(await titlesOf(ideas)).toHaveLength(22);

    // For some days it is still looked for, to say when a time was missed.
    const aged = async (ms: number) => {
      app.db.update(automationRuns).set({ createdAt: new Date(Date.now() - ms) }).where(eq(automationRuns.id, first!.id)).run();
      await run(id);
      return timed(id).length;
    };
    expect(await aged(6 * DAY)).toBe(1);
    // Later no check looks back that far, and the line goes like any other.
    expect(await aged(7 * DAY + HOUR)).toBe(0);
  });

  it("come again at the next check when too many runs waited for their AI turn", async () => {
    const onRows = routine({ steps: [ask(), tell({ title: "{{ai.text}}" })] });
    const morning = personal({ name: "Morning", trigger: daily, steps: [ask(), tell({ title: "{{ai.text}}" })] });
    // Every start meets the routine's pause between two AI runs, as all but the first of rows added together do.
    const start = vi.spyOn(app.aiRuns, "start").mockRejectedValue(new HttpError(429, "ai_run_limit", "Later", { limit: "cool_down", retryAfter: 60 }));
    for (let i = 0; i < SLOW_WAITING_MAX; i++) await addRow(`Row ${i}`);
    expect(lines(onRows).map((l) => l.status)).toEqual(Array(SLOW_WAITING_MAX).fill("queued"));
    await app.automations.tick(at(4, "08:00"));
    await settle();
    // Nothing says that it ran, or that it was skipped: its time is still to come.
    expect(lines(morning)).toEqual([]);

    start.mockRestore();
    await app.automations.tick(at(4, "08:01"));
    await settle();
    expect(lines(morning)).toMatchObject([{ key: "schedule:2027-01-04T08:00:00.000Z", status: "ok" }]);
  });

  it("are left to the check when a stop left their run queued more than a day ago", async () => {
    const due = await dueColumn();
    const row = await addRow("Rent", { [due]: { start: "2027-01-04", end: null } });
    const id = routine({ trigger: { type: "date_reached", propertyId: due }, timeZone: "UTC", steps: [setsNote("due")] });
    app.db.insert(automationRuns).values({ id: "left", automationId: id, rowId: row, key: `${row}:2027-01-04`, status: "queued", createdAt: at(4, "09:00") }).run();
    // Two days on, the date is too long ago to set anything off: so says the check, and no line is left.
    await app.automations.tick(at(6, "09:30"));
    await settle();
    expect(lines(id)).toEqual([]);
    expect(await noteOf(row)).toBeNull();
  });

  it("are passed over while their database is in the trash, and come by the usual rules once it is back", async () => {
    const due = await dueColumn();
    await addRow("Rent", { [due]: { start: "2027-01-05", end: null } });
    const timedOne = routine({ name: "Daily", trigger: daily, steps: [addsIdea("At eight")] });
    const dated = routine({ name: "On the date", trigger: { type: "date_reached", propertyId: due }, timeZone: "UTC", steps: [addsIdea("Due")] });
    expect((await alex.delete(`/api/pages/${tasks}`)).statusCode).toBe(200);
    for (const day of [4, 5]) {
      await app.automations.tick(at(day, "09:01"));
      await settle();
    }
    expect([lines(timedOne), lines(dated), await feed(alex)]).toEqual([[], [], []]);
    expect(stored(timedOne)).toMatchObject({ enabled: true, pausedReason: null });

    // Back the same day: the set time of that morning runs once, and so does the date that came.
    expect((await alex.post(`/api/pages/${tasks}/restore`, {})).statusCode).toBe(200);
    await app.automations.tick(at(5, "09:02"));
    await settle();
    expect(lines(timedOne)).toMatchObject([{ key: "schedule:2027-01-05T08:00:00.000Z", status: "ok" }]);
    expect(states(dated)).toEqual(["ok"]);
    expect((await titlesOf(ideas)).sort()).toEqual(["At eight", "Due"]);
  });

  it("are looked at for every other routine when one of them can't be checked", async () => {
    // A time zone this system doesn't know, as a backup from a newer one may bring it.
    const odd = personal({ name: "Elsewhere", trigger: { ...daily, timeZone: "Mars/Olympus" }, steps: [addsIdea("Never")] });
    const good = personal({ name: "Morning", trigger: daily, steps: [addsIdea("At eight")] });
    await app.automations.tick(at(4));
    await settle();
    expect([states(odd), states(good)]).toEqual([[], ["ok"]]);
    // Its owner's list still opens, and says no next time for it.
    const list = await alex.get("/api/automations");
    expect(list.statusCode, list.body).toBe(200);
    expect((list.json().routines as { id: string; nextRunAt: string | null }[]).find((r) => r.id === odd)).toMatchObject({ enabled: true, nextRunAt: null });
    const one = await alex.get(`/api/automations/${odd}`);
    expect([one.statusCode, one.json().nextRunAt]).toEqual([200, null]);
  });
});

describe("a date or a set time that meets a passing outage", () => {
  const key = "schedule:2027-01-04T08:00:00.000Z";
  const rain = { type: "weather", place: { name: "Lyon", latitude: 45.76, longitude: 4.84 }, day: 0, is: "rain" };
  const wet = { current: { temperature: 4, apparentTemperature: 2, weatherCode: 61, windSpeed: 10 }, days: [{ date: "2027-01-04", weatherCode: 61, max: 9, min: 3 }] };
  const noService = () => new HttpError(409, "ai_unavailable", "No service");
  const umbrella = () => personal({ name: "Umbrella", trigger: daily, conditions: [rain], steps: [tell({ title: "Rain" })] });
  const digest = () => personal({ name: "Digest", trigger: daily, steps: [ask(), tell({ title: "{{ai.text}}" })] });
  const minutes = async (n: number) => {
    await vi.advanceTimersByTimeAsync(n * 60_000);
    await settle();
  };
  /**
   * The timers and the clock are the test's from here on, at the time the check is told: whether a further try comes in time
   * is asked of the clock, which is otherwise the machine's, on any day.
   */
  const clockAt = (now: Date) => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], now });
  beforeEach(async () => {
    expect((await admin.put("/api/admin/settings", { weather: true })).statusCode).toBe(200);
  });
  afterEach(() => vi.useRealTimers());

  it("is tried again a few minutes later, under the same key", async () => {
    const forecast = vi.spyOn(app.weather, "forecast").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(wet as never);
    const start = vi.spyOn(app.aiRuns, "start").mockRejectedValueOnce(noService()).mockResolvedValue({} as never);
    const [forecastOne, aiOne] = [umbrella(), digest()];
    clockAt(at(4, "08:00"));
    await app.automations.tick(at(4, "08:00"));
    await settle();
    // Not skipped: both wait, and their time is taken.
    expect([lines(forecastOne), lines(aiOne)].map((l) => l.map(({ key, status }) => [key, status]))).toEqual([[[key, "queued"]], [[key, "queued"]]]);
    await app.automations.tick(at(4, "08:01"));
    await settle();
    expect([forecast.mock.calls.length, start.mock.calls.length]).toEqual([1, 1]);

    await minutes(4);
    expect([forecast.mock.calls.length, start.mock.calls.length]).toEqual([1, 1]);
    await minutes(1);
    expect(lines(forecastOne)).toMatchObject([{ key, status: "ok" }]);
    expect((await told(alex)).map((n) => n.title)).toEqual(["Rain"]);
    // The AI run is started for the same line as before.
    const [line] = lines(aiOne);
    expect(line).toMatchObject({ key, status: "waiting" });
    expect(start.mock.calls.map(([, asked]) => asked.originKey)).toEqual([line!.id, line!.id]);
    expect(await feed(alex)).toHaveLength(1);
  });

  it("is skipped when nothing answers after three more tries, about an hour on", async () => {
    const forecast = vi.spyOn(app.weather, "forecast").mockRejectedValue(new Error("offline"));
    const start = vi.spyOn(app.aiRuns, "start").mockRejectedValue(noService());
    const [forecastOne, aiOne] = [umbrella(), digest()];
    clockAt(at(4, "08:00"));
    await app.automations.tick(at(4, "08:00"));
    await settle();
    for (const [tries, wait] of [5, 15, 45].entries()) {
      expect([states(forecastOne), states(aiOne)]).toEqual([["queued"], ["queued"]]);
      expect([forecast.mock.calls.length, start.mock.calls.length]).toEqual([tries + 1, tries + 1]);
      await minutes(wait);
    }
    expect([states(forecastOne), states(aiOne)]).toEqual([["skipped: weather_unavailable"], ["skipped: provider_unavailable"]]);
    await minutes(180);
    expect([forecast.mock.calls.length, start.mock.calls.length]).toEqual([4, 4]);
    vi.useRealTimers();

    // A run by hand has no time that could be lost: it says at once why it didn't run.
    expect(await run(aiOne)).toMatchObject({ key: null, status: "skipped", error: "provider_unavailable" });
    expect(start).toHaveBeenCalledTimes(5);
    // Turned off by an administrator, the weather is no outage: nothing is asked, and nothing tried again.
    expect((await admin.put("/api/admin/settings", { weather: false })).statusCode).toBe(200);
    await app.automations.tick(at(5, "08:00"));
    await settle();
    expect(states(forecastOne)).toEqual(["skipped: weather_unavailable", "skipped: weather_unavailable"]);
    expect(forecast).toHaveBeenCalledTimes(4);
  });

  it("gives way to a later time of its schedule that came while it was put off: of the two, one runs", async () => {
    const twice = { ...daily, alsoAt: [{ time: "09:00" }] };
    const later = "schedule:2027-01-04T09:00:00.000Z";
    const byTime = (id: string) => lines(id).map(({ key, status, error }) => [key, status, error]).sort();
    // The forecast and the AI service are away from before eight until just after nine: neither time finds them.
    const forecast = vi.spyOn(app.weather, "forecast").mockRejectedValue(new Error("offline"));
    const start = vi.spyOn(app.aiRuns, "start").mockRejectedValue(noService());
    const forecastOne = personal({ name: "Umbrella", trigger: twice, conditions: [rain], steps: [tell({ title: "Rain" })] });
    const aiOne = personal({ name: "Digest", trigger: twice, steps: [ask(), tell({ title: "{{ai.text}}" })] });
    const once = digest();
    clockAt(at(4, "08:00"));
    await app.automations.tick(at(4, "08:00"));
    await settle();
    // Tried at 08:05 and 08:20, and put off until 09:05; nine o'clock comes first, and is put off as well.
    for (const wait of [5, 15, 40]) await minutes(wait);
    await app.automations.tick(at(4, "09:00"));
    await settle();
    for (const id of [forecastOne, aiOne]) {
      expect(byTime(id)).toEqual([
        [key, "queued", null],
        [later, "queued", null],
      ]);
    }
    forecast.mockResolvedValue(wet as never);
    start.mockReset().mockResolvedValue({} as never);
    await minutes(5);
    // The time of eight is over: what it was for is done by the run of nine, once.
    expect(byTime(forecastOne)).toEqual([
      [key, "skipped", "weather_unavailable"],
      [later, "ok", null],
    ]);
    expect(byTime(aiOne)).toEqual([
      [key, "skipped", "provider_unavailable"],
      [later, "waiting", null],
    ]);
    // With one time only, there is nothing to give way to: it runs on its last try.
    expect(byTime(once)).toEqual([[key, "waiting", null]]);
    const asked = start.mock.calls.map(([, run]) => run.originKey);
    expect(asked.sort()).toEqual([lines(aiOne).find((l) => l.key === later)!.id, lines(once)[0]!.id].sort());
    expect((await told(alex)).map((n) => n.title)).toEqual(["Rain"]);
  });

  it("is not made after all when the routine was changed or turned off while it was put off", async () => {
    const forecast = vi.spyOn(app.weather, "forecast").mockRejectedValue(new Error("offline"));
    const start = vi.spyOn(app.aiRuns, "start").mockRejectedValue(noService());
    const [rewritten, paused] = [umbrella(), digest()];
    clockAt(at(4, "08:00"));
    await app.automations.tick(at(4, "08:00"));
    await settle();
    expect([states(rewritten), states(paused)]).toEqual([["queued"], ["queued"]]);
    // Two minutes on its owner writes another message for the one, and turns the other off and on again.
    await minutes(2);
    const saved = await alex.put(`/api/automations/${rewritten}`, { name: "Umbrella", trigger: daily, steps: [tell({ title: "Take a coat" })] });
    expect(saved.statusCode, saved.body).toBe(200);
    for (const enabled of [false, true]) {
      const turned = await alex.post(`/api/automations/${paused}/enabled`, { enabled });
      expect(turned.statusCode, turned.body).toBe(200);
    }
    expect([states(rewritten), states(paused)]).toEqual([["skipped: changed"], ["skipped: changed"]]);

    // Everything answers again, and nothing is asked: the try was for the routine as it was at eight.
    forecast.mockResolvedValue(wet as never);
    start.mockResolvedValue({} as never);
    await minutes(180);
    expect([forecast.mock.calls.length, start.mock.calls.length]).toEqual([1, 1]);
    // Nor does the time come again for the change, which the check looks ten minutes back from: its line is still there.
    await app.automations.tick(at(4, "08:03"));
    await settle();
    expect([lines(rewritten), lines(paused)]).toMatchObject([[{ key, status: "skipped", error: "changed" }], [{ key, status: "skipped", error: "changed" }]]);
    expect(await feed(alex)).toEqual([]);
  });

  it("is not tried again when the next try would come too late", async () => {
    vi.spyOn(app.weather, "forecast").mockRejectedValue(new Error("offline"));
    const due = (await alex.post(`/api/databases/${tasks}/properties`, { name: "Due", type: "date", config: {} })).json().property.id as string;
    // A reminder ten minutes ahead of a date that is a minute or two away: five minutes on, the date has passed.
    const soon = new Date(Date.now() + 2 * 60_000).toISOString().slice(0, 16);
    await addRow("Call", { [due]: { start: soon, end: null } });
    const id = routine({ trigger: { type: "date_reached", propertyId: due, offset: { n: 10, unit: "minutes" } }, timeZone: "UTC", conditions: [rain], steps: [tell()] });
    await app.automations.tick(new Date());
    await settle();
    expect(states(id)).toEqual(["skipped: weather_unavailable"]);
  });

  it("stays queued when the server stops before the next try, and runs at the next start", async () => {
    const forecast = vi.spyOn(app.weather, "forecast").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(wet as never);
    const id = umbrella();
    clockAt(at(4, "08:00"));
    const engine = createAutomations(app);
    await engine.tick(at(4, "08:00"));
    await engine.stop();
    await minutes(60);
    const [left] = lines(id);
    expect(left).toMatchObject({ key, status: "queued" });
    expect(forecast).toHaveBeenCalledTimes(1);
    vi.useRealTimers();

    // Logged at the time of the check, as it is when the clock is not a test's.
    app.db.update(automationRuns).set({ createdAt: at(4, "08:00") }).where(eq(automationRuns.id, left!.id)).run();
    const next = createAutomations(app);
    try {
      await next.tick(at(4, "09:10"));
      await next.idle();
      expect(lines(id)).toMatchObject([{ id: left!.id, key, status: "ok" }]);
    } finally {
      await next.stop();
    }
  });
});

describe("a row that goes to the trash while its run waits its turn", () => {
  it("has no fixed steps done about it, which is no failure of the routine", async () => {
    const row = await addRow("Dentist");
    const copies = routine({ name: "Copy", steps: [addsIdea("Got {{row.title}}")] });
    const marks = routine({ name: "Mark", steps: [setsNote()] });
    // As a stop, or a slow run before them, leaves them: queued, and the row goes before their turn.
    for (const id of [copies, marks]) app.db.insert(automationRuns).values({ id: `left-${id}`, automationId: id, rowId: row, status: "queued" }).run();
    expect((await alex.delete(`/api/pages/${row}`)).statusCode).toBe(200);
    await app.automations.tick();
    await settle();
    for (const id of [copies, marks]) {
      expect(states(id)).toEqual(["error: The row of this run no longer exists."]);
      expect(lines(id).map((l) => [l.durationMs, l.outcome])).toEqual([[null, null]]);
      expect(stored(id)).toMatchObject({ enabled: true, pausedReason: null });
    }
    expect(await titlesOf(ideas)).toEqual([]);
    expect(await feed(alex)).toEqual([]);
  });
});

describe("a routine that waits for a column that was deleted or became another type", () => {
  const column = async (name: string) => (await alex.post(`/api/databases/${tasks}/properties`, { name, type: "date", config: {} })).json().property.id as string;
  const gone = async (id: string) => expect((await alex.delete(`/api/databases/${tasks}/properties/${id}`)).statusCode).toBe(200);
  const logged = (id: string) => app.db.select().from(auditEvents).where(eq(auditEvents.targetId, id)).all();

  it("is paused at the next check of its date, and its owner told once, without the column's name", async () => {
    const { client: sam, id: samId } = await person("Sam");
    await share(tasks, samId, "editor");
    const [due, paid, start] = [await column("Due"), await column("Paid"), await column("Start")];
    const day = { start: "2027-01-04", end: null };
    await addRow("Rent", { [due]: day, [paid]: day, [start]: day });
    const on = (name: string, propertyId: string) => routine({ name, trigger: { type: "date_reached", propertyId }, timeZone: "UTC", steps: [addsIdea(name)] });
    const [reminder, receipt, fine] = [on("Reminder", due), on("Receipt", paid), on("Begin", start)];
    // Another editor of the database deletes one column and makes text of another.
    expect((await sam.delete(`/api/databases/${tasks}/properties/${due}`)).statusCode).toBe(200);
    expect((await sam.patch(`/api/databases/${tasks}/properties/${paid}`, { type: "text" })).statusCode).toBe(200);
    await app.automations.tick(at(4, "09:01"));
    await settle();
    for (const id of [reminder, receipt]) {
      expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "column" });
      expect(lines(id)).toEqual([]);
      expect(logged(id)).toMatchObject([{ action: "automation.paused", actorId: null, details: { database: tasks, reason: "column" } }]);
    }
    expect(states(fine)).toEqual(["ok"]);
    const notices = await feed(alex);
    expect(notices.map((n) => [n.kind, n.title, n.link, n.read]).sort()).toEqual([
      ["system", "Routine “Receipt” was paused", `/routines/${receipt}?tab=history`, false],
      ["system", "Routine “Reminder” was paused", `/routines/${reminder}?tab=history`, false],
    ]);
    for (const n of notices) {
      expect(n.excerpt).toBe("A column that sets it off was deleted or has another type now.\nChoose a column under “When”, then turn it on again.");
      expect(n.excerpt).not.toMatch(/Due|Paid/);
    }
    expect(await feed(sam)).toEqual([]);
    // The lists say why it is off.
    const listed = (await alex.get(`/api/automations?database=${tasks}`)).json().routines as { id: string; pausedReason: string | null }[];
    expect(listed.find((r) => r.id === reminder)).toMatchObject({ enabled: false, pausedReason: "column" });

    // Said once: it is off from then on, until its owner chooses a column and turns it on.
    await alex.post("/api/comments/notifications/read", {});
    await app.automations.tick(at(4, "09:02"));
    await settle();
    expect((await feed(alex)).map((n) => n.read)).toEqual([true, true]);
    expect((await alex.post(`/api/automations/${reminder}/enabled`, { enabled: true })).json().error).toBe("incomplete");
  });

  it("is paused by the next change in its database when it waits for changes", async () => {
    const becomes = routine({ name: "Done", trigger: { type: "property_changed", propertyId: col.Status!, to: "done" }, steps: [addsIdea("Done")] });
    const edited = routine({ name: "Edited", trigger: { type: "row_changed", propertyIds: [col.Note!, col.Link!] }, steps: [addsIdea("Edited")] });
    const any = routine({ name: "Any", trigger: { type: "row_changed", propertyIds: [] }, steps: [addsIdea("Any")] });
    const row = await addRow("Bins");
    await gone(col.Status!);
    await gone(col.Link!);
    // Nothing tells the engine of a column: the next change of a row does.
    expect(stored(becomes)).toMatchObject({ enabled: true, pausedReason: null });
    await setCells(row, { [col.Note!]: "tonight" });
    for (const id of [becomes, edited]) expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "column" });
    expect(stored(any)).toMatchObject({ enabled: true, pausedReason: null });
    expect([states(becomes), states(edited), states(any)]).toEqual([[], [], ["ok"]]);
    expect((await feed(alex)).map((n) => n.title).sort()).toEqual(["Routine “Done” was paused", "Routine “Edited” was paused"]);
  });
});

describe("what the owner hears of runs that don't work", () => {
  const looks = async () => (await feed(alex)).filter((n) => n.title.includes("needs a look"));

  it("is to have a look, once after three runs skipped for the same outside reason, until one goes well", async () => {
    const id = personal({ name: "Digest", steps: [ask(), tell({ title: "{{ai.text}}" })] });
    fake.state.budget = { limit: 5, used: 5 };
    for (let i = 0; i < 2; i++) expect(await run(id)).toMatchObject({ status: "skipped", error: "budget" });
    expect(await looks()).toEqual([]);
    await run(id);
    const [first] = await looks();
    expect(first).toMatchObject({ kind: "system", title: "“Digest” needs a look", excerpt: expect.stringContaining("AI budget"), link: `/routines/${id}?tab=history`, read: false });
    await alex.post("/api/comments/notifications/read", {});
    for (let i = 0; i < 4; i++) await run(id);
    expect(await looks()).toMatchObject([{ read: true }]);
    expect(stored(id)).toMatchObject({ enabled: true });

    // One that goes well ends it: three more are news again, in the same entry.
    fake.state.budget = { limit: 5, used: 0 };
    expect(await run(id)).toMatchObject({ status: "ok" });
    fake.state.budget = { limit: 5, used: 5 };
    await run(id);
    await run(id);
    expect(await looks()).toMatchObject([{ read: true }]);
    await run(id);
    expect(await looks()).toMatchObject([{ read: false }]);
    expect(app.db.select().from(automationNotices).where(eq(automationNotices.key, `look:${id}`)).all()).toHaveLength(1);
  });

  it("is to have a look also when the clock was ahead before: neither runs nor a hint from then stand in the way", async () => {
    const id = personal({ name: "Digest", steps: [ask(), tell({ title: "{{ai.text}}" })] });
    const ahead = new Date(Date.now() + 30 * DAY);
    app.db.insert(automationRuns).values(Array.from({ length: 3 }, (_, i) => ({ id: `ahead-${i}`, automationId: id, status: "ok", createdAt: ahead }))).run();
    fake.state.budget = { limit: 5, used: 5 };
    for (let i = 0; i < 3; i++) await run(id);
    expect(await looks()).toMatchObject([{ read: false }]);
    // Said once, whatever went well at that later time.
    await alex.post("/api/comments/notifications/read", {});
    await run(id);
    expect(await looks()).toMatchObject([{ read: true }]);

    // One that was itself said then is said again now, once.
    app.db.update(automationNotices).set({ createdAt: ahead }).where(eq(automationNotices.key, `look:${id}`)).run();
    await run(id);
    expect(await looks()).toMatchObject([{ read: false }]);
    await alex.post("/api/comments/notifications/read", {});
    await run(id);
    expect(await looks()).toMatchObject([{ read: true }]);
  });

  it("is to have a look when results pile up unseen, and when no web page can be read for the rows to add", async () => {
    const collector = personal({ name: "Collector", steps: [ask(), tell({ title: "{{ai.text}}" })], access: { edit: "owner", ask: true } });
    // As many results wait as may: the AI is asked for no more until some of them are decided.
    const hold = { proposed: 1, until: new Date(Date.now() + DAY).toISOString(), why: "ask" as const, state: "open" as const };
    const waiting = Array.from({ length: ROUTINE_LIMITS.openHolds }, (_, i) => ({ id: `held-${i}`, automationId: collector, status: "held", outcome: { hold }, held: { ai: {}, at: new Date().toISOString() } }));
    app.db.insert(automationRuns).values(waiting).run();
    for (let i = 0; i < 2; i++) expect(await run(collector)).toMatchObject({ status: "skipped", error: "holds_full" });
    expect(await looks()).toEqual([]);
    await run(collector);
    expect(await looks()).toMatchObject([
      { kind: "system", title: "“Collector” needs a look", excerpt: expect.stringContaining("too many results wait for your OK"), link: `/routines/${collector}?tab=history` },
    ]);

    // The search finds nothing to read: rows from the model's memory are not added, run after run.
    const finder = personal({ name: "Finder", steps: [ask({ ...reads({ web: true }), ...intoIdeas() })] });
    for (let i = 0; i < 3; i++) expect(await run(finder)).toMatchObject({ status: "skipped", error: "no_web" });
    expect((await looks()).map((n) => [n.title, n.excerpt])).toContainEqual(["“Finder” needs a look", expect.stringContaining("no web page could be read")]);
    expect(fake.calls).toEqual([]);
  });

  it("is nothing at all when there was nothing to report, for a routine that says nothing then", async () => {
    const quiet = { output: { kind: "text", mayBeEmpty: true } };
    const id = personal({ name: "Due today", steps: [ask(quiet), addsIdea("{{ai.text}}"), tell({ title: "{{ai.text}}" })] });
    fake.state.replies = ["NOTHING"];
    for (let i = 0; i < ROUTINE_LIMITS.looksAfterSkips + 1; i++) expect(await run(id)).toMatchObject({ status: "skipped", error: "nothing_to_say" });
    // The steps after it did nothing, and nobody is told to have a look.
    expect(await titlesOf(ideas)).toEqual([]);
    expect(await feed(alex)).toEqual([]);
    expect((await alex.get(`/api/automations/${id}?runs=20`)).json().automation.runs[0]).toMatchObject({ status: "skipped", reason: "nothing_to_say" });
    // Something to say is said.
    fake.state.replies = ["The bin goes out."];
    expect(await run(id)).toMatchObject({ status: "ok" });
    expect(await titlesOf(ideas)).toEqual(["The bin goes out."]);
    expect(await told(alex)).toMatchObject([{ title: "The bin goes out." }]);
    // It has nothing to decide on either where it asks first.
    fake.state.replies = ["Nothing."];
    change(id, { access: { edit: "owner", ask: true } });
    expect(await run(id)).toMatchObject({ status: "skipped", error: "nothing_to_say", held: null });
  });

  it("is that nothing came of the web, when a routine has nothing to report because the web wasn't there", async () => {
    // The web isn't allowed on this server.
    const id = personal({ name: "Finder", steps: [ask({ ...reads({ web: true }), output: { kind: "text", mayBeEmpty: true } }), tell({ title: "{{ai.text}}" })] });
    fake.state.replies = ["NOTHING"];
    for (let i = 0; i < ROUTINE_LIMITS.looksAfterSkips; i++) expect(await run(id)).toMatchObject({ status: "skipped", error: "no_web" });
    expect((await looks()).map((n) => n.title)).toEqual(["“Finder” needs a look"]);
  });

  it("is not that failures were in a row between which the routine had nothing to report", async () => {
    const id = personal({ steps: [ask({ output: { kind: "text", mayBeEmpty: true } }), { type: "add_row", databaseId: "nowhere", values: {} }] });
    const replies = (...texts: string[]) => void (fake.state.replies = texts);
    replies("Something");
    for (let i = 0; i < PAUSE_AFTER; i++) await run(id);
    replies("NOTHING");
    await run(id);
    replies("Something");
    await runAfter(PAUSE_TIME, id);
    expect(stored(id)).toMatchObject({ enabled: true, pausedReason: null });

    // So it is where only the log knows of them, after a restart.
    const logged = personal({ steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    const line = (i: number, status: string, error: string) => ({ id: `line-${i}`, automationId: logged, status, error, durationMs: 1, createdAt: new Date(Date.now() - DAY + i) });
    app.db.insert(automationRuns).values([...Array.from({ length: PAUSE_AFTER }, (_, i) => line(i, "error", "x")), line(PAUSE_AFTER, "skipped", "nothing_to_say")]).run();
    await run(logged);
    expect(stored(logged)).toMatchObject({ enabled: true, pausedReason: null });
  });

  it("is not that for skips of different reasons, or that need nobody", async () => {
    const lyon = { name: "Lyon", latitude: 45.76, longitude: 4.84 };
    const weather = personal({ conditions: [{ type: "weather", place: lyon, day: 0, is: "rain" }], steps: [ask()] });
    const nothing = personal({ steps: [{ type: "open", url: "https://example.org" }] });
    for (let i = 0; i < 3; i++) await run(nothing);
    await run(weather);
    await run(weather);
    change(weather, { conditions: null });
    fake.state.budget = { limit: 5, used: 5 };
    await run(weather);
    expect(states(weather)).toEqual(["skipped: weather_unavailable", "skipped: weather_unavailable", "skipped: budget"]);
    expect(await looks()).toEqual([]);
    await run(weather);
    await run(weather);
    expect(await looks()).toHaveLength(1);
  });

  it("is why it failed, also without a step that tells anyone", async () => {
    const { client: sam, id: samId } = await person("Sam");
    await share(tasks, samId, "editor");
    const id = routine({ name: "Copy", steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    await addRow("Bins");
    expect(await feed(alex)).toMatchObject([{ kind: "system", title: "Routine “Copy” failed", excerpt: expect.stringContaining("Step 1"), link: `/routines/${id}?tab=history&run=${lines(id)[0]!.id}` }]);
    expect(await feed(sam)).toEqual([]);
    // A message to its owner alone that can't be made fails the same way.
    const message = personal({ name: "Morning", steps: [tell({ title: "{{= nonsense(}}" })] });
    expect(await run(message)).toMatchObject({ status: "error" });
    expect((await feed(alex)).map((n) => n.title)).toContain("Routine “Morning” failed");
  });

  it("leads to the run that failed, which stays for a week however busy the routine is", async () => {
    const id = routine({ name: "Copy", steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    await addRow("Bins");
    const failed = lines(id)[0]!.id;
    expect(await feed(alex)).toMatchObject([{ title: "Routine “Copy” failed", link: `/routines/${id}?tab=history&run=${failed}` }]);
    expect(pushes.filter((p) => p.payload.title === "Routine “Copy” failed").map((p) => p.payload.url)).toEqual([`/routines/${id}?tab=history&run=${failed}`]);
    const add = (name: string, status: string, count: number, from: number) =>
      app.db
        .insert(automationRuns)
        .values(Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, automationId: id, status, createdAt: new Date(from + i * 1000) })))
        .run();
    const now = Date.now();
    app.db.update(automationRuns).set({ createdAt: new Date(now - 2 * DAY) }).where(eq(automationRuns.id, failed)).run();
    add("gone", "error", 2, now - 7 * DAY - HOUR);
    add("well", "ok", 30, now - 3 * HOUR);
    change(id, { steps: [addsIdea()] });
    await addRow("Glass");
    const shown = async (runs: number) => ((await alex.get(`/api/automations/${id}?runs=${runs}`)).json().automation.runs as { id: string }[]).map((r) => r.id);
    expect(lines(id)).toHaveLength(21);
    const all = await shown(20);
    expect(all).toHaveLength(21);
    expect(all.at(-1)).toBe(failed);
    expect(await shown(5)).toHaveLength(5);

    // Twenty of them at most, the latest ones.
    add("often", "error", 25, now - DAY);
    await addRow("Paper");
    const many = await shown(20);
    expect(many).toHaveLength(40);
    expect(many.slice(20)).toEqual(Array.from({ length: 20 }, (_, i) => `often-${24 - i}`));
    expect(lines(id)).toHaveLength(40);
  });

  it("is that a stop cut a run off, which is no failure of the routine", async () => {
    const id = personal({ name: "Morning", steps: [addsIdea()] });
    // As a stop leaves a run whose steps were under way: part of them may have happened.
    app.db.insert(automationRuns).values({ id: "cut", automationId: id, rowId: null, status: "running" }).run();
    await app.automations.tick(at(4));
    await settle();
    expect(states(id)).toEqual([expect.stringMatching(/^error: The server stopped while this run was under way/)]);
    expect(await feed(alex)).toMatchObject([
      { kind: "system", title: "Routine “Morning” failed", excerpt: expect.stringContaining("Check whether its steps were done"), link: `/routines/${id}?tab=history&run=cut`, read: false },
    ]);
    expect(app.db.select().from(automationNotices).where(eq(automationNotices.automationId, id)).all()).toMatchObject([{ userId: alexId, key: "failed:cut" }]);
    // It counts for nothing: the routine is paused after five failures of its own, as ever.
    change(id, { steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    for (let i = 0; i < PAUSE_AFTER - 2; i++) await run(id);
    await runAfter(PAUSE_TIME, id);
    expect(stored(id)).toMatchObject({ enabled: true, pausedReason: null });
    await runAfter(PAUSE_TIME, id);
    expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "errors" });
  });

  it("is that it was paused: after five failures in a row over half an hour, or twenty at once", async () => {
    const broken = [{ type: "add_row", databaseId: "nowhere", values: {} }];
    const said = async () => (await feed(alex)).filter((n) => n.title.includes("paused")).map((n) => n.excerpt.split(".")[0]);
    const slow = personal({ steps: broken });
    for (let i = 0; i < PAUSE_AFTER + 1; i++) await run(slow);
    expect(stored(slow)).toMatchObject({ enabled: true, pausedReason: null });
    await runAfter(PAUSE_TIME, slow);
    expect(stored(slow)).toMatchObject({ enabled: false, pausedReason: "errors" });
    expect(await said()).toEqual(["It failed 7 times in a row"]);

    const busy = personal({ steps: broken });
    for (let i = 0; i < PAUSE_AT_ONCE - 1; i++) await run(busy);
    expect(stored(busy)).toMatchObject({ enabled: true });
    await run(busy);
    expect(stored(busy)).toMatchObject({ enabled: false, pausedReason: "errors" });
    expect((await said()).sort()).toEqual(["It failed 20 times in a row", "It failed 7 times in a row"]);
  });

  it("is that it failed, not that it was paused again, once it is turned on after a restart", async () => {
    const id = personal({ steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    await failsOn(id);
    expect(stored(id)).toMatchObject({ enabled: false });
    const age = (ms: number) => {
      for (const { id: line, createdAt } of lines(id)) app.db.update(automationRuns).set({ createdAt: new Date(createdAt.getTime() - ms) }).where(eq(automationRuns.id, line)).run();
    };
    age(3 * HOUR);
    app.db.update(automationNotices).set({ createdAt: new Date(Date.now() - 2 * HOUR) }).where(eq(automationNotices.automationId, id)).run();
    change(id, { enabled: true, pausedReason: null });
    const restarted = createAutomations(app);
    try {
      await restarted.runNow(stored(id));
      await restarted.idle();
      expect(stored(id)).toMatchObject({ enabled: true });
      // Those since then count, over the restart after it too.
      for (let i = 0; i < PAUSE_AFTER - 2; i++) await restarted.runNow(stored(id));
      await restarted.idle();
    } finally {
      await restarted.stop();
    }
    app.db.update(automationRuns).set({ createdAt: new Date(Date.now() - PAUSE_TIME) }).where(and(eq(automationRuns.automationId, id), gt(automationRuns.createdAt, new Date(Date.now() - HOUR)))).run();
    const again = createAutomations(app);
    try {
      await again.runNow(stored(id));
      await again.idle();
      expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "errors" });
    } finally {
      await again.stop();
    }
  });

  it("is not that older failures were in a row, between which the good runs are gone from the log", async () => {
    const id = personal({ steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    const values = (name: string, status: string, count: number, from: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, automationId: id, status, durationMs: 1, error: status === "error" ? "x" : "busy", createdAt: new Date(from + i) }));
    app.db.insert(automationRuns).values([...values("old", "error", 20, Date.now() - DAY), ...values("skip", "skipped", 19, Date.now() - HOUR)]).run();
    await run(id);
    expect(stored(id)).toMatchObject({ enabled: true, pausedReason: null });
    expect((await feed(alex)).map((n) => n.title)).toEqual(["Routine “Tidy up” failed"]);
  });

  it("is told in the owner's language when they are the reason", async () => {
    const { client: sam, id: samId } = await person("Sam");
    const role = (as: string) => alex.put(`/api/workspaces/${home}/members`, { userId: samId, role: as });
    await role("editor");
    const id = routine({ name: "Copie", createdBy: samId, trigger: { type: "manual" }, steps: [addsIdea()] });
    app.db.update(users).set({ locale: "fr" }).where(eq(users.id, samId)).run();
    await role("viewer");
    expect(await run(id)).toMatchObject({ status: "error", error: "Sam ne peut plus modifier cette base." });
    expect(await feed(sam)).toMatchObject([{ kind: "system", excerpt: expect.stringContaining("Sam ne peut plus modifier cette base.") }]);
    app.db.update(users).set({ disabled: true }).where(eq(users.id, samId)).run();
    expect(await run(id)).toMatchObject({ status: "error", error: "La personne qui a configuré cette routine n'a plus de compte." });
  });

  it("goes on to those with the full role on the database when the owner can't run it any more, without the reason", async () => {
    const [sam, eve, zoe, max] = [await person("Sam"), await person("Eve"), await person("Zoe"), await person("Max")];
    // Sam owns it. Alex has the full role as an owner of the space, Eve by a share; Zoe may only edit, and Max is disabled.
    await alex.put(`/api/workspaces/${home}/members`, { userId: sam.id, role: "editor" });
    await share(tasks, eve.id, "full");
    await share(tasks, zoe.id, "editor");
    await share(tasks, max.id, "full");
    app.db.update(users).set({ disabled: true }).where(eq(users.id, max.id)).run();
    const id = routine({ name: "Copy", createdBy: sam.id, trigger: { type: "manual" }, steps: [addsIdea()] });
    app.db.update(users).set({ disabled: true }).where(eq(users.id, sam.id)).run();
    await failsOn(id);
    await run(id);
    expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "errors" });
    for (const client of [alex, eve.client]) {
      const notices = await feed(client);
      expect(notices).toMatchObject([{ kind: "system", pageId: tasks, title: "Routine “Copy” was paused", excerpt: expect.stringContaining("take it over") }]);
      expect(JSON.stringify(notices)).not.toContain("no longer has an account");
    }
    expect(await feed(zoe.client)).toEqual([]);
    const keys = app.db.select().from(pageMentions).where(eq(pageMentions.pageId, tasks)).all().map((m) => m.mentionId);
    expect(keys).toEqual([`paused-owner:${id}`, `paused-owner:${id}`]);

    // One that fails for another reason is its owner's to know alone.
    const failing = routine({ name: "Broken", trigger: { type: "manual" }, steps: [{ type: "add_row", databaseId: "nowhere", values: {} }] });
    await failsOn(failing);
    expect(stored(failing)).toMatchObject({ enabled: false });
    expect(await feed(eve.client)).toHaveLength(1);
  });

  it("offers them to take over only a routine that others than its owner may change", async () => {
    const [sam, eve] = [await person("Sam"), await person("Eve")];
    await alex.put(`/api/workspaces/${home}/members`, { userId: sam.id, role: "viewer" });
    await share(tasks, eve.id, "full");
    const advice = async (access: { edit: "owner" | "editors"; ask: boolean }) => {
      const id = routine({ createdBy: sam.id, trigger: { type: "manual" }, steps: [addsIdea()], access });
      await failsOn(id);
      expect(stored(id)).toMatchObject({ enabled: false });
      return (await feed(eve.client))[0]!.excerpt;
    };
    expect(await advice({ edit: "editors", ask: false })).toContain("save it yourself to take it over, or delete it");
    const alone = await advice({ edit: "owner", ask: false });
    expect(alone).toContain("delete it, and set it up again");
    expect(alone).not.toContain("take it over");
  });

  it("counts for the hour of those told that a routine was paused, as any notice", async () => {
    const sam = await person("Sam");
    await alex.put(`/api/workspaces/${home}/members`, { userId: sam.id, role: "viewer" });
    // Sam can only read the database now.
    const pausing = () => routine({ createdBy: sam.id, trigger: { type: "manual" }, steps: [addsIdea()] });
    for (let i = 0; i < NOTIFY_PER_HOUR - 1; i++) countTold(app, alexId, Date.now());
    for (const id of [pausing(), pausing()]) await failsOn(id);
    expect(await feed(alex)).toHaveLength(1);
  });

  it("is that a guest can't tell people, or use AI, while what a guest may set up goes on", async () => {
    const sam = await person("Sam");
    await share(tasks, sam.id, "editor");
    await share(ideas, sam.id, "editor");
    const own = { createdBy: sam.id, trigger: { type: "manual" } };
    const adds = routine({ ...own, steps: [addsIdea()] });
    const tells = routine({ ...own, steps: [addsIdea(), tell()] });
    const asks = routine({ ...own, steps: [ask(), setsNote("{{ai.text}}")] });
    app.db.update(users).set({ role: "guest" }).where(eq(users.id, sam.id)).run();
    expect(await run(adds)).toMatchObject({ status: "ok", outcome: { rows: 1 } });
    expect(await run(tells)).toMatchObject({ status: "error", error: "Guests can't notify people: nobody was told." });
    expect(await run(asks)).toMatchObject({ status: "error", error: expect.stringContaining("Guests can't do this") });
    // Nothing of a run that fails this way happened.
    expect(await titlesOf(ideas)).toHaveLength(1);
    expect(fake.calls).toEqual([]);

    // Guests have no page of routines: on their devices, what fails leads to the database.
    const sent = pushes.filter((p) => p.endpoint.endsWith("/sam")).map((p) => p.payload.url);
    expect(sent).toEqual([`/page/${tasks}`, `/page/${tasks}`]);
    const none = personal({ createdBy: sam.id });
    await addRoutineNotice(app, { automationId: none, userId: sam.id, key: "failed:r1", kind: "system", title: "x" });
    expect(pushes.at(-1)!.payload.url).toBe("/reminders");

    // Paused after five, someone who can take it over hears of it.
    await failsOn(tells, 3);
    expect(await feed(alex)).toMatchObject([{ pageId: tasks, title: "Routine “Tidy up” was paused" }]);
  });
});

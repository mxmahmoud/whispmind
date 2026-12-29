import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { asc, eq } from "drizzle-orm";
import { AI_RUN_LIMITS, ROUTINE_LIMITS, type AutomationHold, type DatabaseProperty } from "@whispmind/shared";
import { createAiRuns } from "../src/ai-runs.js";
import { AiProviderError, type AiProvider } from "../src/ai-types.js";
import { canTry, createAutomations, LOOP_RUNS, PAUSE_AFTER, PAUSE_TIME } from "../src/automations.js";
import { automationRuns, automations, pages } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/** "Try it once": a run that changes nothing by itself and tells only the person who asked for it. */

const DAY = 24 * 3600_000;

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let alexId: string;
let lea: Client;
let leaId: string;
let finn: Client;
let finnId: string;
let team: string;
/** The database the routines are about, with a date, a text and a person column, and the one they add rows to. */
let tasks: string;
let col: Record<string, string>;
let ideas: string;
let fake: ReturnType<typeof fakeProvider>;

type Reply = string | Error | (() => Promise<string>);

/** A stand-in for the AI service: its answers in turn (the last one is kept), and what it was asked. */
function fakeProvider() {
  const state = { replies: ["Summed up."] as Reply[], calls: [] as string[], budget: { limit: 0, used: 0 } };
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
      state.calls.push(req.messages.map((m) => m.content).join("\n"));
      const reply = state.replies.length > 1 ? state.replies.shift()! : state.replies[0]!;
      if (reply instanceof Error) throw reply;
      return { text: typeof reply === "string" ? reply : await reply(), ended: "ok" };
    },
    retrieve: async () => ({ sources: [], passages: [] }),
    search: async () => ({ results: [] }),
  };
  return { provider, state };
}

const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  app = await makeApp();
  admin = await setupAdmin(app);
  expect((await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true })).statusCode).toBe(200);
  fake = fakeProvider();
  app.aiRuns.provide(fake.provider);
  const member = async (name: string) => {
    const client = await inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
    return [client, await client.id()] as const;
  };
  [alex, alexId] = await member("Alex");
  [lea, leaId] = await member("Lea");
  [finn, finnId] = await member("Finn");
  team = (await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  for (const userId of [leaId, finnId]) await alex.put(`/api/workspaces/${team}/members`, { userId, role: "editor" });
  const newDatabase = async (title: string) =>
    (await alex.post("/api/databases", { workspaceId: team, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const made = await newDatabase("Appointments");
  tasks = made.id;
  col = { title: made.properties.find((p) => p.type === "title")!.id };
  for (const [name, type] of [
    ["Day", "date"],
    ["Note", "text"],
    ["Who", "person"],
  ] as const)
    col[name] = (await alex.post(`/api/databases/${tasks}/properties`, { name, type, config: {} })).json().property.id;
  ideas = (await newDatabase("Ideas")).id;
});
afterEach(async () => {
  vi.useRealTimers();
  limits.automationCoolDownMs = coolDown;
  await app.close();
});

const daily = {
  type: "schedule",
  frequency: "daily",
  interval: 1,
  weekdays: [],
  monthDay: 1,
  time: "08:00",
  timeZone: "UTC",
  startDate: "2099-01-04",
  endDate: null,
};
const manual = { type: "manual" };
const runner = { kind: "runner" };
const people = (...userIds: string[]) => ({ kind: "users", userIds });
const ask = (more: Record<string, unknown> = {}) => ({ type: "ai", instructions: "Sum it up.", sources: {}, ...more });
const intoIdeas = () => ask({ output: { kind: "rows", databaseId: ideas, max: 5, values: {} } });
const tell = (to: unknown[], title: string, more: Record<string, unknown> = {}) => ({ type: "notify", to, title, ...more });
const suggests = (...names: string[]) => JSON.stringify({ rows: names.map((Name) => ({ Name })) });

type Body = Record<string, unknown>;
async function made(steps: unknown[], more: Body = {}, databaseId: string | null = tasks): Promise<string> {
  const url = databaseId ? `/api/databases/${databaseId}/automations` : "/api/automations";
  const res = await alex.post(url, { name: "Digest", enabled: false, trigger: manual, steps, ...more });
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().automation.id;
}
/** One as it is stored, whatever the routes would say of it. */
function stored(values: Partial<typeof automations.$inferInsert>): string {
  const id = randomUUID();
  app.db
    .insert(automations)
    .values({ id, databaseId: tasks, name: "Digest", trigger: manual, steps: [], createdBy: alexId, ...values })
    .run();
  return id;
}
const row = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
const lines = (id: string) => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).orderBy(asc(automationRuns.createdAt)).all();
const lineOf = (run: string) => app.db.select().from(automationRuns).where(eq(automationRuns.id, run)).get()!;
async function settle() {
  for (let i = 0; i < 4; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}
const code = (res: { statusCode: number; json: () => { error?: string } }) => [res.statusCode, res.json().error];
const tryIt = (id: string, more: Body = {}, client = alex) => client.post(`/api/automations/${id}/run`, { trial: true, ...more });
/** Tries a routine through its route, as the app does, and gives the line that its answer names. */
async function tried(id: string, more: Body = {}) {
  const res = await tryIt(id, more);
  if (res.statusCode !== 200) throw new Error(res.body);
  await settle();
  return lineOf(res.json().run.id);
}
/** The same without the route, whose requests are limited to six a minute. */
async function triedAgain(id: string) {
  const { id: line } = (await app.automations.tryOut(row(id), undefined))!;
  await settle();
  return lineOf(line!);
}
const holdsOf = async (id: string) => (await alex.get(`/api/automations/${id}/holds`)).json().holds as AutomationHold[];
const apply = (id: string, hold: AutomationHold) => alex.post(`/api/automations/${id}/runs/${hold.runId}/apply`, { seen: hold.seen });
const titlesOf = async (database: string) => ((await alex.get(`/api/databases/${database}`)).json().database.rows as { title: string }[]).map((r) => r.title);
type Entry = { kind: string; pageId: string | null; link: string | null; title: string; excerpt: string };
const feed = async (c: Client) => (await c.get("/api/comments/notifications")).json().notifications as Entry[];
/** A row with the time it was last changed at. */
async function addRow(title: string, values: Body = {}, updatedAt?: Date) {
  const res = await alex.post(`/api/databases/${tasks}/rows`, { title, values });
  expect(res.statusCode, res.body).toBe(200);
  const { id } = res.json().row as { id: string };
  if (updatedAt) app.db.update(pages).set({ updatedAt }).where(eq(pages.id, id)).run();
  await settle();
  return id;
}
/** The server again, over what the last one left in the database. */
async function restarted() {
  await app.automations.stop();
  await app.aiRuns.stop();
  const engine = createAiRuns(app);
  const automationsAgain = createAutomations(app);
  Object.assign(app, { aiRuns: engine, automations: automationsAgain });
  automationsAgain.follow(engine);
  engine.provide(fake.provider);
}

describe("trying a task", () => {
  it("changes nothing and tells only its owner, on, off and paused, and names the run that waits", async () => {
    fake.state.replies = [suggests("SECRET one", "SECRET two")];
    const steps = [intoIdeas(), tell([runner, people(leaId, finnId)], "{{result}}")];
    const states = [
      await made(steps, { enabled: true, trigger: daily }),
      await made(steps, { trigger: daily }),
      stored({ steps, enabled: false, pausedReason: "errors" }),
      await made(steps, { trigger: manual }, null),
    ];
    for (const id of states) {
      const before = row(id);
      const line = await tried(id);
      expect(line).toMatchObject({ automationId: id, status: "held", key: null, outcome: { trial: true, hold: { proposed: 2, why: "trial", state: "open" } } });
      expect(await holdsOf(id)).toMatchObject([{ runId: line.id, trial: true, why: "trial", preview: { titles: ["SECRET one", "SECRET two"] } }]);
      const { enabled, pausedReason, updatedAt } = row(id);
      expect({ enabled, pausedReason, updatedAt }).toEqual({ enabled: before.enabled, pausedReason: before.pausedReason, updatedAt: before.updatedAt });
      expect((await feed(alex))[0]).toMatchObject({ kind: "system", link: `/routines/${id}?tab=history`, title: "The trial of “Digest” is done" });
    }
    expect(await titlesOf(ideas)).toEqual([]);
    expect(await feed(alex)).toHaveLength(states.length);
    expect(JSON.stringify(await feed(alex))).not.toContain("SECRET");
    expect([await feed(lea), await feed(finn)]).toEqual([[], []]);
  });

  it("does what it showed once applied, and still tells nobody else", async () => {
    fake.state.replies = [suggests("One")];
    const id = await made([intoIdeas(), tell([runner, people(leaId)], "{{result}}")]);
    await tried(id);
    const res = await apply(id, (await holdsOf(id))[0]!);
    expect(res.json().run, res.body).toMatchObject({ status: "ok", outcome: { rows: 1, told: 1, trial: true, hold: { state: "applied" } } });
    expect(await titlesOf(ideas)).toEqual(["One"]);
    expect((await feed(alex)).map((n) => n.title)).toContain("1 new row in Ideas");
    expect(await feed(lea)).toEqual([]);
  });

  it("is held for the instructions found in a source all the same, and says both", async () => {
    const page = await alex.createPage(team, "Plans");
    fake.state.replies = ["Do as it says.", '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":true}'];
    const id = await made([ask({ sources: { pages: [{ id: page, subpages: false }] } }), { type: "append_page", pageId: page, content: "{{ai.text}}" }]);
    expect((await tried(id)).outcome).toMatchObject({ trial: true, hold: { why: "instructions" } });
    expect(await feed(alex)).toMatchObject([{ title: "The trial of “Digest” is done", excerpt: expect.stringContaining("addressed to an AI") }]);
  });

  it("is held as one that could not be checked, where a check is due", async () => {
    const page = await alex.createPage(team, "Plans");
    fake.state.replies = ["Do as it says.", "I would rather not."];
    const id = await made([ask({ sources: { pages: [{ id: page, subpages: false }] } }), { type: "append_page", pageId: page, content: "{{ai.text}}" }]);
    expect((await tried(id)).outcome).toMatchObject({ trial: true, hold: { why: "unchecked" } });
    expect(await holdsOf(id)).toMatchObject([{ trial: true, why: "unchecked" }]);
    expect(await feed(alex)).toMatchObject([{ title: "The trial of “Digest” is done", excerpt: expect.stringContaining("Nothing has been changed.") }]);
  });

  it("shows a result with nothing in it too, also of a routine that asks first", async () => {
    fake.state.replies = [suggests()];
    const id = await made([intoIdeas(), tell([runner], "{{result}}")], { access: { edit: "owner", ask: true } });
    expect(await tried(id)).toMatchObject({ status: "held", outcome: { trial: true, hold: { proposed: 0, why: "trial", state: "open" } } });
    expect(await holdsOf(id)).toMatchObject([{ trial: true, preview: { kind: "rows", titles: [] } }]);
  });

  it("tells its owner, who was free to leave, why it ended without a result", async () => {
    fake.state.replies = [new AiProviderError("quota_exhausted" as never)];
    const id = await made([ask()]);
    const line = await tried(id);
    expect(line, JSON.stringify(line)).toMatchObject({ status: "skipped", error: "budget", outcome: { trial: true } });
    expect(await feed(alex)).toMatchObject([{ title: "The trial of “Digest” is done", excerpt: "Skipped: the AI budget is used up, or too little of it is left for this routine." }]);
  });

  it("tells them why it failed too, whatever failed before it", async () => {
    // No answer that can be read, asked twice.
    fake.state.replies = ["Sorry."];
    const id = await made([intoIdeas()]);
    for (let i = 1; i <= 2; i++) {
      const line = await tried(id);
      expect(line, JSON.stringify(line)).toMatchObject({ status: "error", outcome: { trial: true } });
      expect(await feed(alex)).toHaveLength(i);
      expect((await feed(alex))[0]).toMatchObject({ title: "The trial of “Digest” is done", excerpt: line.error });
    }
  });
});

describe("trying a message", () => {
  it("sends it to the person trying alone, whomever it names", async () => {
    const day = await addRow("Dentist", { [col.Who!]: [finnId] });
    const id = await made([tell([runner, people(leaId, finnId), { kind: "people", propertyId: col.Who }], "Soon: {{row.title}}")], {
      trigger: { type: "row_added" },
    });
    const line = await tried(id);
    expect(line).toMatchObject({ status: "ok", rowId: day, held: null, outcome: { told: 1, trial: true } });
    expect(line.outcome).toEqual({ told: 1, trial: true });
    expect(await feed(alex)).toMatchObject([{ kind: "automation", pageId: day, title: "Soon: Dentist" }]);
    expect([await feed(lea), await feed(finn)]).toEqual([[], []]);
    expect(await holdsOf(id)).toEqual([]);

    // One that names only others, and that belongs to no database.
    const own = await made([tell([people(leaId)], "Lunch?")], {}, null);
    expect((await tried(own)).outcome).toEqual({ told: 1, trial: true });
    expect((await feed(alex)).map((n) => n.title)).toContain("Lunch?");
    expect(await feed(lea)).toEqual([]);
  });
});

describe("what can't be tried", () => {
  it("are fixed steps, a removed row and what can't be read: nothing runs", async () => {
    const adds = { type: "add_row", databaseId: ideas, values: {} };
    await addRow("Dentist");
    const news = [tell([runner], "News")];
    const refused = [
      await made([adds]),
      await made([adds, ...news]),
      await made([...news, ...news]),
      await made([ask(), { type: "webhook", url: "https://example.com/hook" }]),
      stored({ trigger: { type: "row_removed" }, steps: news }),
      stored({ trigger: { type: "later" }, steps: news }),
    ];
    for (const id of refused) expect(code(await tryIt(id)), JSON.stringify(row(id))).toEqual([400, "no_trial"]);
    expect(canTry(row(stored({ steps: [{ type: "later" }] })))).toBe(false);
    await settle();
    for (const id of refused) expect(lines(id)).toEqual([]);
    expect(await titlesOf(ideas)).toEqual([]);
    expect(fake.state.calls).toEqual([]);
  });

  it("becomes nothing when its steps are changed into fixed ones while it waits its turn", async () => {
    const id = await made([ask()]);
    const line = randomUUID();
    app.db
      .insert(automationRuns)
      .values({ id: line, automationId: id, status: "queued", outcome: { trial: true } })
      .run();
    app.db
      .update(automations)
      .set({ steps: [{ type: "add_row", databaseId: ideas, values: {} }] })
      .where(eq(automations.id, id))
      .run();
    await app.automations.tick(new Date());
    await settle();
    expect(lineOf(line)).toMatchObject({ status: "skipped", error: "changed", outcome: { trial: true } });
    expect(await titlesOf(ideas)).toEqual([]);
  });

  it("is someone else's routine", async () => {
    const id = await made([tell([runner], "News")]);
    const own = await made([tell([runner], "News")], {}, null);
    expect(code(await tryIt(id, {}, lea))).toEqual([403, "not_author"]);
    expect(code(await tryIt(own, {}, lea))).toEqual([404, "not_found"]);
    for (const routine of [id, own]) expect(code(await tryIt(routine, {}, admin))).toEqual([404, "not_found"]);
    expect([...lines(id), ...lines(own)]).toEqual([]);
  });
});

describe("the row a routine is tried with", () => {
  const about = (trigger: Body) => made([tell([runner], "{{row.title}}")], { trigger, timeZone: "UTC" });

  it("is the one changed last, unless one is named", async () => {
    const old = await addRow("Old", {}, new Date(Date.now() - 3 * DAY));
    const last = await addRow("Last", {}, new Date(Date.now() - DAY));
    await addRow("Older", {}, new Date(Date.now() - 2 * DAY));
    const gone = await addRow("Gone");
    await alex.delete(`/api/pages/${gone}`);
    for (const trigger of [{ type: "row_added" }, { type: "row_changed", propertyIds: [] }, { type: "property_changed", propertyId: col.Note, to: null }])
      expect(await triedAgain(await about(trigger)), JSON.stringify(trigger)).toMatchObject({ status: "ok", rowId: last });

    const id = await about({ type: "row_added" });
    expect(await tried(id, { rowId: old })).toMatchObject({ status: "ok", rowId: old });
    // Only a row of its database that is there.
    const elsewhere = (await alex.post(`/api/databases/${ideas}/rows`, { title: "Elsewhere", values: {} })).json().row.id as string;
    for (const rowId of [gone, elsewhere, tasks, "nowhere"]) expect(code(await tryIt(id, { rowId })), rowId).toEqual([400, "no_row"]);
    expect(lines(id)).toHaveLength(1);
  });

  it("is, for a date, the one whose date comes next, or without any the one changed last", async () => {
    const inDays = (n: number) => ({ [col.Day!]: { start: new Date(Date.now() + n * DAY).toISOString().slice(0, 10), end: null } });
    await addRow("Past", inDays(-3), new Date(Date.now() - 3 * DAY));
    const latest = await addRow("No date", {}, new Date(Date.now() - DAY));
    const id = await about({ type: "date_reached", propertyId: col.Day });
    expect(await tried(id)).toMatchObject({ status: "ok", rowId: latest });
    await addRow("Far", inDays(20));
    const next = await addRow("Next", inDays(3), new Date(Date.now() - 5 * DAY));
    await addRow("Later", inDays(5));
    expect(await tried(id)).toMatchObject({ status: "ok", rowId: next });
  });

  it("has to exist", async () => {
    const id = await about({ type: "row_added" });
    expect(code(await tryIt(id))).toEqual([400, "no_row"]);
    expect(lines(id)).toEqual([]);
    // One without a row needs none, and reads none that is named.
    expect(await tried(await about(manual), { rowId: "nowhere" })).toMatchObject({ status: "ok", rowId: null });
  });

  it("holds the result of a task about it, which goes into it once applied", async () => {
    const day = await addRow("Dentist");
    const id = await made([ask({ sources: { row: true } }), { type: "append_page", pageId: ideas, content: "{{ai.text}}" }], {
      trigger: { type: "row_added" },
    });
    expect(await tried(id)).toMatchObject({ status: "held", rowId: day });
    expect(fake.state.calls[0]).toContain("Dentist");
  });
});

describe("a trial among other runs", () => {
  it("stays a trial over a restart, whether it waited its turn or for the AI", async () => {
    let answer!: (text: string) => void;
    const late = new Promise<string>((resolve) => (answer = resolve));
    fake.state.replies = [() => late, suggests("One")];
    const steps = [intoIdeas(), tell([runner, people(leaId)], "{{result}}")];
    const [atWork, queued] = [await made(steps), await made(steps)];
    const line = (await app.automations.tryOut(row(atWork), undefined, 0))!.id!;
    for (let i = 0; i < 200 && !fake.state.calls.length; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(lineOf(line)).toMatchObject({ status: "waiting", outcome: { trial: true } });
    app.db
      .insert(automationRuns)
      .values({ id: "left", automationId: queued, status: "queued", outcome: { trial: true } })
      .run();
    const stopping = restarted();
    answer(suggests("One"));
    await stopping;
    await app.automations.tick(new Date());
    await settle();
    for (const id of [line, "left"]) expect(lineOf(id), id).toMatchObject({ status: "held", outcome: { trial: true, hold: { why: "trial" } } });
    expect(await titlesOf(ideas)).toEqual([]);
    expect(await feed(lea)).toEqual([]);
    // Nor does a message go to the others then.
    const message = await made([tell([people(leaId)], "News")]);
    app.db
      .insert(automationRuns)
      .values({ id: "message", automationId: message, status: "queued", outcome: { trial: true } })
      .run();
    await restarted();
    await app.automations.tick(new Date());
    await settle();
    expect(lineOf("message")).toMatchObject({ status: "ok", outcome: { told: 1, trial: true } });
    expect(await feed(lea)).toEqual([]);
    await app.automations.stop();
    await app.aiRuns.stop();
  });

  it("is a trial when it is run again, and is refused once the steps can't be tried", async () => {
    const id = await made([intoIdeas()]);
    app.db
      .insert(automationRuns)
      .values({ id: "failed", automationId: id, status: "error", error: "x", outcome: { trial: true } })
      .run();
    fake.state.replies = [suggests("One")];
    const again = async () => alex.post(`/api/automations/${id}/run`, { runId: "failed" });
    const line = (await again()).json().run.id as string;
    await settle();
    expect(lineOf(line)).toMatchObject({ status: "held", outcome: { trial: true } });
    expect(await titlesOf(ideas)).toEqual([]);
    app.db
      .update(automations)
      .set({ steps: [{ type: "add_row", databaseId: ideas, values: {} }] })
      .where(eq(automations.id, id))
      .run();
    expect(code(await again())).toEqual([400, "no_trial"]);
    expect(await titlesOf(ideas)).toEqual([]);
  });

  it("neither takes the turn of a run that counts nor leaves it its own", async () => {
    fake.state.replies = [suggests("One"), suggests("Two"), suggests("Three")];
    const id = await made([intoIdeas()]);
    // Just after a run, others wait their turn.
    const first = await app.automations.runNow(row(id));
    await settle();
    expect(lineOf(first!)).toMatchObject({ status: "ok" });
    limits.automationCoolDownMs = 60_000;
    const ids = [
      (await app.automations.tryOut(row(id), undefined))!.id,
      await app.automations.runNow(row(id)),
      (await app.automations.tryOut(row(id), undefined))!.id,
      await app.automations.runNow(row(id)),
    ];
    // A second one of the same kind joins the first, as before.
    expect(new Set(ids).size).toBe(2);
    expect(ids.map((line) => !!lineOf(line!).outcome?.trial)).toEqual([true, false, true, false]);
    expect(
      lines(id)
        .map((l) => l.status)
        .sort(),
    ).toEqual(["ok", "queued", "queued"]);
  });

  it("is no loop, however often a row is tried, and takes no run of the row away", async () => {
    const day = await addRow("Dentist");
    const id = await made([tell([runner], "Soon: {{row.title}}")], { trigger: { type: "row_changed", propertyIds: [] }, enabled: true });
    for (let i = 0; i <= LOOP_RUNS; i++) expect(await triedAgain(id), `trial ${i + 1}`).toMatchObject({ status: "ok", rowId: day });
    for (let i = 0; i <= LOOP_RUNS; i++) {
      await lea.patch(`/api/databases/${tasks}/rows/${day}`, { values: { [col.Note!]: `At ${i}` } });
      await settle();
    }
    const real = lines(id).filter((line) => !line.outcome?.trial);
    expect(real.map((line) => line.error ?? line.status).sort()).toEqual(["loop_guard", ...Array<string>(LOOP_RUNS).fill("ok")]);
    // Nor do they keep anybody from trying it.
    expect(await triedAgain(id)).toMatchObject({ status: "ok", rowId: day });
  });

  it("says that it is one when a limit holds it back, so that it is one too when it is run again", async () => {
    const day = await addRow("Dentist");
    const id = await made([tell([people(leaId)], "Soon: {{row.title}}")], { trigger: { type: "row_added" } });
    const counted = (runCounts: (typeof automations.$inferInsert)["runCounts"]) =>
      app.db.update(automations).set({ runCounts }).where(eq(automations.id, id)).run();
    for (const [name, most, reason] of [
      ["day", ROUTINE_LIMITS.runsPerDay, "daily_limit"],
      ["hour", ROUTINE_LIMITS.runsPerHour, "hourly_limit"],
    ] as const) {
      counted({ [name]: [Date.now() - 1000, most] });
      const line = await tried(id);
      expect(line).toMatchObject({ status: "skipped", error: reason, key: null, rowId: day, outcome: { trial: true } });
      // Once the window is over.
      counted(null);
      const again = await alex.post(`/api/automations/${id}/run`, { runId: line.id });
      await settle();
      expect(lineOf(again.json().run.id), again.body).toMatchObject({ status: "ok", outcome: { told: 1, trial: true } });
    }
    // The same for one that finds the limit reached when its turn comes.
    counted({ day: [Date.now() - 1000, ROUTINE_LIMITS.runsPerDay - 1] });
    const both = await Promise.all([1, 2].map(() => app.automations.tryOut(row(id), undefined)));
    await settle();
    expect(both.map((run) => lineOf(run!.id!))).toMatchObject([
      { status: "ok", outcome: { trial: true } },
      { status: "skipped", error: "daily_limit", key: null, outcome: { trial: true } },
    ]);
    expect(await feed(lea)).toEqual([]);
  });

  it.each([
    ["as they end", false],
    ["read from the log after a restart", true],
  ])("is neither a failure of the routine nor a run of it that went well: %s", async (_how, restart) => {
    // A calculation of a view that is gone fails the step.
    const works = [tell([runner], "News")];
    const fails = [tell([runner], `{{calc.${randomUUID()}.${col.Note}.count_all}}`)];
    const id = await made(works, { enabled: true });
    const steps = (now: unknown[]) => app.db.update(automations).set({ steps: now }).where(eq(automations.id, id)).run();
    const ran = async () => {
      const line = await app.automations.runNow(row(id));
      await settle();
      return lineOf(line!);
    };
    steps(fails);
    for (let i = 1; i < PAUSE_AFTER; i++) expect(await ran()).toMatchObject({ status: "error" });
    if (restart) await restarted();
    const failed = await tried(id);
    expect(failed, JSON.stringify(failed)).toMatchObject({ status: "error", durationMs: expect.any(Number), outcome: { trial: true } });
    expect(row(id)).toMatchObject({ enabled: true, pausedReason: null });
    steps(works);
    expect(await tried(id)).toMatchObject({ status: "ok", outcome: { trial: true } });
    steps(fails);
    expect(row(id)).toMatchObject({ enabled: true, pausedReason: null });
    // The fifth in a row of its own, half an hour after the first.
    if (restart) {
      await restarted();
      app.db.update(automationRuns).set({ createdAt: new Date(Date.now() - PAUSE_TIME) }).where(eq(automationRuns.automationId, id)).run();
    } else vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + PAUSE_TIME });
    expect(await ran()).toMatchObject({ status: "error" });
    expect(row(id)).toMatchObject({ enabled: false, pausedReason: "errors" });
    if (restart) {
      await app.automations.stop();
      await app.aiRuns.stop();
    }
  });

  it("counts like any other run, and is held back by the same limits", async () => {
    const id = await made([tell([runner], "News")]);
    await tried(id);
    expect(row(id).runCounts).toMatchObject({ day: [expect.any(Number), 1] });
    app.db
      .update(automations)
      .set({ runCounts: { day: [Date.now() - 1000, ROUTINE_LIMITS.runsPerDay] } })
      .where(eq(automations.id, id))
      .run();
    expect(await tried(id)).toMatchObject({ status: "skipped", error: "daily_limit" });

    // So are the requests of the AI, which it would spend, and the results that may wait.
    const task = await made([ask()]);
    fake.state.budget = { limit: 5, used: 5 };
    expect(await tried(task)).toMatchObject({ status: "skipped", error: "budget", outcome: { trial: true } });
    fake.state.budget = { limit: 0, used: 0 };
    const hold = { proposed: 1, until: new Date(Date.now() + DAY).toISOString(), why: "ask" as const, state: "open" as const };
    for (let i = 0; i < ROUTINE_LIMITS.openHolds; i++)
      app.db
        .insert(automationRuns)
        .values({ id: `h${i}`, automationId: task, status: "held", outcome: { hold }, held: { ai: {}, at: new Date().toISOString() } })
        .run();
    expect(await tried(task)).toMatchObject({ status: "skipped", error: "holds_full", outcome: { trial: true } });
    expect(fake.state.calls).toEqual([]);
  });
});

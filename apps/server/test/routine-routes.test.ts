import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, asc, eq, like } from "drizzle-orm";
import { ROUTINE_LIMITS, type Automation, type RoutineDetail, type RoutineRefs, type RoutineSummary, type ScheduleTrigger } from "@whispmind/shared";
import { aiRuns, auditEvents, automationRuns, automations, databaseViews } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET, ORIGIN_HEADER } from "../src/internal.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let alexId: string;
let lea: Client;
let leaId: string;
/** A space of Alex and Lea, both of whom edit it. */
let team: string;
/** A database of that space, with its columns by name. */
let db: string;
let cols: Record<string, string>;
let view: string;
/** A page of that space. */
let page: string;

beforeEach(async () => {
  app = await makeApp();
  admin = await setupAdmin(app);
  const member = (name: string) => inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: "a-long-password", locale: "en" });
  alex = await member("Alex");
  lea = await member("Lea");
  [alexId, leaId] = [await alex.id(), await lea.id()];
  team = (await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  await alex.put(`/api/workspaces/${team}/members`, { userId: leaId, role: "editor" });
  const made = (await alex.post("/api/databases", { workspaceId: team, parentId: null, title: "Appointments" })).json().database;
  db = made.id;
  view = made.views[0].id;
  cols = { title: (made.properties as { id: string; type: string }[]).find((p) => p.type === "title")!.id };
  for (const [name, type] of [["Day", "date"], ["Note", "text"], ["Who", "person"], ["Added", "created_time"], ["Link", "url"]] as const)
    cols[name] = (await alex.post(`/api/databases/${db}/properties`, { name, type, config: {} })).json().property.id;
  page = await alex.createPage(team, "Weekly summary");
  expect((await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true, weather: true })).statusCode).toBe(200);
});
afterEach(() => vi.restoreAllMocks());

const schedule: ScheduleTrigger = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2027-01-04", endDate: null };
const manual = { type: "manual" };
const runner = { kind: "runner" };
const people = (...userIds: string[]) => ({ kind: "users", userIds });
const adds = (text = "New") => ({ type: "add_row", databaseId: db, values: { [cols.title!]: text } });
const tell = (to: unknown[], title = "News", more: Record<string, unknown> = {}) => ({ type: "notify", to, title, ...more });
const ai = (sources: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({ type: "ai", instructions: "Sum it up.", sources, ...more });

type Body = Record<string, unknown>;
const answer = async (sent: ReturnType<Client["post"]>) => {
  const res = await sent;
  return [res.statusCode, res.json().error] as [number, string | undefined];
};
const OK = [200, undefined];
const own = (body: Body, client = alex) => client.post("/api/automations", { trigger: schedule, ...body });
const inDatabase = (body: Body, client = alex) => client.post(`/api/databases/${db}/automations`, { trigger: { type: "row_added" }, ...body });
async function made(sent: ReturnType<Client["post"]>): Promise<Automation> {
  const res = await sent;
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().automation;
}
/** One as it is stored, whatever the routes would say of it. */
function stored(values: Partial<typeof automations.$inferInsert> = {}): string {
  const id = randomUUID();
  app.db.insert(automations).values({ id, databaseId: null, name: "Morning", trigger: schedule, steps: [adds()], createdBy: alexId, ...values }).run();
  return id;
}
const row = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
const lines = (id: string) => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).orderBy(asc(automationRuns.createdAt)).all();
const logged = (id: string) =>
  app.db
    .select()
    .from(auditEvents)
    .where(and(like(auditEvents.action, "automation.%"), eq(auditEvents.targetId, id)))
    .orderBy(asc(auditEvents.createdAt), asc(auditEvents.id))
    .all();
const tokenOf = async (client: Client, readOnly = false) => {
  const res = await client.post("/api/tokens", { name: "Script", workspaceIds: [team, await client.personalWorkspace()], readOnly, expiresInDays: null });
  return { authorization: `Bearer ${res.json().token}` };
};
const script = (method: string, url: string, headers: Record<string, string>, body?: unknown) => new Client(app).request(method, url, body, headers);
async function guest(role = "editor") {
  const res = await alex.post(`/api/pages/${db}/guests`, { email: "gina@example.org", role });
  if (res.statusCode !== 200) throw new Error(res.body);
  const gina = new Client(app);
  await gina.post(`/api/invitations/${res.json().url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.org", password: "a-long-password", locale: "en" });
  return gina;
}

describe("personal routines", () => {
  it("are made by a member in the app, for themselves alone", async () => {
    const automation = await made(own({ name: "Morning", steps: [adds()], access: { edit: "owner", ask: false } }));
    expect(automation).toMatchObject({ databaseId: null, name: "Morning", enabled: true, createdBy: alexId, access: { edit: "owner", ask: false }, runs: [] });
    expect(logged(automation.id)).toMatchObject([{ action: "automation.created", targetLabel: null, details: { personal: true } }]);
    expect(await answer(lea.get(`/api/automations/${automation.id}`))).toEqual([404, "not_found"]);
    const detail = (await alex.get(`/api/automations/${automation.id}`)).json() as RoutineDetail;
    expect(detail).toMatchObject({ reduced: false, can: { edit: true, pause: true, turnOn: true, run: true, delete: true } });
    // It runs next at eight, UTC, on or after its first day.
    expect(detail.nextRunAt).toMatch(/T08:00:00\.000Z$/);

    // Only by hand, with nothing that comes by itself.
    const byHand = await made(own({ trigger: manual, steps: [tell([runner])] }));
    expect((await alex.get(`/api/automations/${byHand.id}`)).json()).toMatchObject({ nextRunAt: null, can: { run: true } });
  });

  it("are refused to guests, tokens and calls the server makes for someone", async () => {
    const body = { trigger: schedule, steps: [adds()] };
    const gina = await guest();
    expect(await answer(gina.post("/api/automations", body))).toEqual([403, "guest_forbidden"]);
    expect(await answer(gina.get("/api/automations"))).toEqual([403, "guest_forbidden"]);
    expect(await answer(new Client(app).post("/api/automations", body))).toEqual([401, "unauthorized"]);
    for (const origin of ["person", "integration:calendar"]) {
      const inside = { [INTERNAL_HEADER]: INTERNAL_SECRET, [ACT_AS_HEADER]: alexId, [ORIGIN_HEADER]: origin };
      expect(await answer(script("POST", "/api/automations", inside, body)), origin).toEqual([403, "forbidden"]);
      expect(await answer(script("GET", "/api/automations", inside)), origin).toEqual([403, "forbidden"]);
    }
    expect(app.db.select().from(automations).all()).toEqual([]);
  });

  it("tell people chosen by name, not those of a column, nor with what only their owner may read", async () => {
    // Sam works with nobody here.
    const samId = await (await inviteUser(app, admin, { name: "Sam", email: "sam@example.com", password: "a-long-password" })).id();
    const two = [people(leaId, alexId), runner];
    expect(await answer(own({ steps: [tell(two, "Lunch?")] }))).toEqual(OK);
    expect(await answer(own({ steps: [tell([{ kind: "people", propertyId: cols.Who }], "Lunch?")] }))).toEqual([400, "needs_database"]);
    expect(await answer(own({ steps: [ai(), tell(two, "{{ai.text}}")] }))).toEqual([400, "ai_text_to_others"]);
    // Whether it is someone they don't know or nobody at all isn't told apart.
    const refused = await Promise.all([samId, randomUUID()].map((id) => own({ steps: [tell([people(leaId, id)])] })));
    expect(refused.map((res) => [res.statusCode, res.body])).toEqual([[400, refused[0]!.body], [400, refused[0]!.body]]);
    expect(refused[0]!.json().error).toBe("unknown_person");
  });
});

describe("what saving checks", () => {
  const everything = { workspace: true };
  const mayAsk = { access: { edit: "owner", ask: true } };

  /** Each code of a refusal by what is wrong, and the same request once that is put right. */
  const cases: [code: string, status: number, wrong: () => Promise<[number, string | undefined]>, right?: () => Promise<[number, string | undefined]>][] = [
    ["invalid_input", 400, () => answer(own({ steps: [] })), () => answer(own({ steps: [adds()] }))],
    ["needs_database", 400, () => answer(own({ trigger: { type: "row_added" }, steps: [adds()] })), () => answer(own({ trigger: manual, steps: [adds()] }))],
    ["unknown_source", 400, () => answer(own({ steps: [ai({ pages: [{ id: "nowhere" }] })] })), () => answer(own({ steps: [ai({ pages: [{ id: page }] })] }))],
    ["unknown_person", 400, () => answer(inDatabase({ steps: [tell([people(randomUUID())])] })), () => answer(inDatabase({ steps: [tell([people(leaId)])] }))],
    ["ask_needs_ai", 400, () => answer(own({ steps: [adds()], ...mayAsk })), () => answer(own({ steps: [ai()], ...mayAsk }))],
    [
      "ask_needs_ai",
      400,
      () => answer(inDatabase({ trigger: { type: "row_removed" }, steps: [ai({ row: true }), adds()], ...mayAsk })),
      () => answer(inDatabase({ trigger: { type: "row_added" }, steps: [ai({ row: true }), adds()], ...mayAsk })),
    ],
    [
      "ask_required",
      400,
      () => answer(own({ steps: [ai(everything), { type: "append_page", pageId: page, content: "{{ai.text}}" }] })),
      () => answer(own({ steps: [ai(everything), { type: "append_page", pageId: page, content: "{{ai.text}}" }], ...mayAsk })),
    ],
    [
      "ai_text_to_others",
      400,
      () => answer(inDatabase({ steps: [ai({ row: true }), tell([runner, people(leaId)], "Done", { body: "It says {{ AI.text }}" })] })),
      () => answer(inDatabase({ steps: [ai({ row: true }), tell([runner], "Done", { body: "It says {{ AI.text }}" })] })),
    ],
    [
      "ai_text_to_others",
      400,
      () => answer(own({ steps: [tell([people(leaId)], "{{result}}"), adds()] })),
      () => answer(own({ steps: [adds(), tell([people(leaId)], "{{result}}")] })),
    ],
    [
      "ai_in_title",
      400,
      () => answer(own({ steps: [ai(), { type: "create_page", parentId: page, title: "{{ai.text}}" }] })),
      () => answer(own({ steps: [ai(), { type: "create_page", parentId: page, title: "Summary {{today}}", content: "{{ai.text}}" }] })),
    ],
    [
      "incomplete",
      409,
      () => answer(own({ enabled: true, steps: [{ type: "webhook", url: " " }] })),
      () => answer(own({ enabled: true, steps: [{ type: "webhook", url: "https://example.com/hook" }] })),
    ],
  ];
  it("answers every problem with its own code, and saves once it is put right", async () => {
    for (const [code, status, wrong, right] of cases) {
      expect(await wrong(), code).toEqual([status, code]);
      if (right) expect(await right(), code).toEqual(OK);
    }
    // In the language of the person, in words.
    expect((await own({ trigger: { type: "row_added" }, steps: [adds()] })).json().message).toContain("no database");
  });

  it("refuses a personal routine everything that needs a row, a page or a view of a database", async () => {
    const filter = { mode: "and", children: [{ propertyId: cols.Note, operator: "is_empty" }] };
    for (const body of [
      { trigger: { type: "date_reached", propertyId: cols.Day } },
      { trigger: { type: "row_changed", propertyIds: [] } },
      { conditions: [{ type: "row", filter }] },
      { steps: [{ type: "update_row", values: {} }] },
      { steps: [{ type: "create_page", title: "Summary" }] },
      { steps: [{ type: "append_page", content: "x" }] },
      { steps: [ai({ row: true })] },
      { steps: [ai({ rowUrl: cols.Link })] },
      { steps: [ai({ viewId: view })] },
    ])
      expect(await answer(own({ steps: [adds()], ...body })), JSON.stringify(body)).toEqual([400, "needs_database"]);
    const place = { name: "Lisbon", latitude: 38.72, longitude: -9.14 };
    expect(await answer(own({ steps: [adds()], conditions: [{ type: "weather", place, day: 0, is: "rain" }] }))).toEqual(OK);
  });

  it("answers a source that is gone, hidden, a template or another database's view in one way", async () => {
    const theirs = await lea.createPage(await lea.personalWorkspace(), "Diary");
    const trashed = await alex.createPage(team, "Old notes");
    await alex.delete(`/api/pages/${trashed}`);
    const other = (await alex.post("/api/databases", { workspaceId: team, parentId: null, title: "Ideas" })).json().database;
    const refused = [];
    for (const sources of [{ pages: [{ id: theirs }] }, { pages: [{ id: trashed }] }, { pages: [{ id: db }] }, { databases: [{ id: db, viewId: other.views[0].id }] }]) {
      const res = await own({ steps: [ai(sources)] });
      expect(res.statusCode).toBe(400);
      refused.push(res.body);
    }
    expect(new Set(refused).size).toBe(1);
    expect(JSON.parse(refused[0]!).error).toBe("unknown_source");
    expect(await answer(own({ steps: [ai({ pages: [{ id: page, subpages: true }], databases: [{ id: db, viewId: view }] })] }))).toEqual(OK);
  });

  it("lets a script and a guest send back only the access that is stored, and nobody but the owner any", async () => {
    const steps = [adds()];
    const access = { edit: "owner", ask: false };
    const token = await tokenOf(alex);
    const gina = await guest();
    const url = `/api/databases/${db}/automations`;
    const body = { trigger: { type: "row_added" }, steps };
    expect(await answer(script("POST", url, token, { ...body, access }))).toEqual([403, "access_token"]);
    expect(await answer(gina.post(url, { ...body, access }))).toEqual([403, "access_token"]);
    // Without it, both still set up a routine of fixed steps, as before.
    expect(await answer(script("POST", url, token, body))).toEqual(OK);
    expect(await answer(gina.post(url, body))).toEqual(OK);

    const { id } = await made(inDatabase({ steps, access: { edit: "editors", ask: false } }));
    const put = (send: (sent: Body) => ReturnType<Client["post"]>, sent: Body) => answer(send({ ...body, ...sent }));
    const byToken = (sent: Body) => script("PUT", `/api/automations/${id}`, token, sent);
    expect(await put(byToken, { access })).toEqual([403, "access_token"]);
    expect(await put(byToken, { access: { edit: "editors", ask: false } })).toEqual(OK);
    expect(await put((sent) => gina.put(`/api/automations/${id}`, sent), { access })).toEqual([403, "access_token"]);
    expect(await put((sent) => lea.put(`/api/automations/${id}`, sent), { access })).toEqual([403, "not_owner_access"]);
    expect(await put((sent) => lea.put(`/api/automations/${id}`, sent), { access: { edit: "editors", ask: false } })).toEqual([403, "not_owner_access"]);
    expect(row(id)).toMatchObject({ createdBy: alexId, access: { edit: "editors", ask: false } });
    expect(await put((sent) => alex.put(`/api/automations/${id}`, sent), { access })).toEqual(OK);
    expect(row(id).access).toEqual(access);
    // Who may set up steps that ask an AI or tell people is said first, whatever else is sent.
    expect(await answer(script("POST", url, token, { ...body, steps: [ai()], access }))).toEqual([403, "ai_token"]);
    expect(await answer(script("POST", url, token, { ...body, steps: [tell([runner])], access }))).toEqual([403, "notify_token"]);
    expect(await answer(gina.post(url, { ...body, steps: [ai()], access }))).toEqual([403, "guest_forbidden"]);
  });

  it("lets a call the server makes for the owner, a plugin's say, send back only the access that is stored", async () => {
    const access = { edit: "owner", ask: false };
    const { id } = await made(inDatabase({ steps: [adds()], access }));
    const before = row(id);
    const inside = { [INTERNAL_HEADER]: INTERNAL_SECRET, [ACT_AS_HEADER]: alexId, [ORIGIN_HEADER]: "integration:calendar" };
    const put = (more: Body) => answer(script("PUT", `/api/automations/${id}`, inside, { name: "By a plugin", trigger: { type: "row_added" }, steps: [adds()], ...more }));
    expect(await put({ access: { edit: "editors", ask: false } })).toEqual([403, "access_token"]);
    expect(row(id)).toEqual(before);
    expect(await put({ access })).toEqual(OK);
    expect(row(id)).toMatchObject({ name: "By a plugin", access, createdBy: alexId });
  });

  it("stops at a hundred routines of one person, for new ones only", async () => {
    const id = stored();
    for (let i = 1; i < ROUTINE_LIMITS.perPerson; i++) stored({ name: `Routine ${i}` });
    const body = { trigger: schedule, steps: [adds()] };
    const res = await alex.post("/api/automations", body);
    expect([res.statusCode, res.json()]).toEqual([409, expect.objectContaining({ error: "too_many", message: expect.stringContaining("100") })]);
    expect(await answer(inDatabase({ steps: [adds()] }))).toEqual([409, "too_many"]);
    expect(await answer(alex.put(`/api/automations/${id}`, body))).toEqual(OK);
    // Another person's count is their own.
    expect(await answer(own({ steps: [adds()] }, lea))).toEqual(OK);
    expect(await answer(alex.delete(`/api/automations/${id}`))).toEqual(OK);
    expect(await answer(alex.post("/api/automations", body))).toEqual(OK);
  });

  it("counts a routine that is taken over as one more of the person who takes it", async () => {
    const id = stored({ databaseId: db });
    app.db.insert(automationRuns).values({ id: "failed", automationId: id, status: "error", error: "For Alex" }).run();
    const hers = Array.from({ length: ROUTINE_LIMITS.perPerson }, (_, i) => stored({ name: `Hers ${i}`, createdBy: leaId }));
    const body = { name: "Evening", trigger: schedule, steps: [adds()] };
    const before = [row(id), lines(id)];
    const res = await lea.put(`/api/automations/${id}`, body);
    expect([res.statusCode, res.json()]).toEqual([409, expect.objectContaining({ error: "too_many", message: expect.stringContaining("100") })]);
    // It is Alex's as it was, with what its log tells him.
    expect([row(id), lines(id)]).toEqual(before);
    expect(await answer(alex.put(`/api/automations/${id}`, body))).toEqual(OK);
    expect(await answer(lea.put(`/api/automations/${hers[0]}`, body))).toEqual(OK);

    expect(await answer(lea.delete(`/api/automations/${hers[0]}`))).toEqual(OK);
    expect(await answer(lea.put(`/api/automations/${id}`, body))).toEqual(OK);
    expect(row(id)).toMatchObject({ createdBy: leaId, name: "Evening" });
  });

  it("turns none on for a person who has more than a hundred, as copies may bring", async () => {
    const off = stored({ enabled: false });
    const on = stored();
    for (let i = 2; i < ROUTINE_LIMITS.perPerson; i++) stored({ name: `Routine ${i}`, enabled: false });
    const turn = (enabled: boolean) => answer(alex.post(`/api/automations/${off}/enabled`, { enabled }));
    // A hundred may all be on.
    expect(await turn(true)).toEqual(OK);
    expect(await turn(false)).toEqual(OK);

    const over = stored({ enabled: false });
    expect(await turn(true)).toEqual([409, "too_many"]);
    const body = { trigger: schedule, steps: [adds()] };
    expect(await answer(alex.put(`/api/automations/${off}`, { ...body, enabled: true }))).toEqual([409, "too_many"]);
    expect(row(off).enabled).toBe(false);
    // What is on may stay on, be changed and be paused, and one that is off may be changed.
    expect(await answer(alex.put(`/api/automations/${on}`, { ...body, enabled: true }))).toEqual(OK);
    expect(await answer(alex.put(`/api/automations/${off}`, body))).toEqual(OK);
    expect(await answer(alex.post(`/api/automations/${on}/enabled`, { enabled: true }))).toEqual(OK);
    expect(await answer(alex.post(`/api/automations/${on}/enabled`, { enabled: false }))).toEqual(OK);

    expect(await answer(alex.delete(`/api/automations/${over}`))).toEqual(OK);
    expect(await turn(true)).toEqual(OK);
  });

  it("leaves a new one to its owner alone when nobody says who may change it, whichever door made it", async () => {
    const token = await tokenOf(alex);
    const gina = await guest();
    const hook = { type: "webhook", url: "https://example.com/secret-path" };
    const body = { trigger: { type: "row_added" }, steps: [hook] };
    const url = `/api/databases/${db}/automations`;
    const ids = [
      (await made(alex.post(url, body))).id,
      (await made(script("POST", url, token, body))).id,
      (await made(gina.post(url, body))).id,
      (await made(own({ steps: [adds()] }))).id,
    ];
    for (const id of ids) expect(row(id).access).toEqual({ edit: "owner", ask: false });
    // Another editor sees that it calls out, and not where to.
    const seen = await lea.get(url);
    expect(seen.json().automations.map((a: Automation) => a.steps)).toEqual([[{ type: "webhook" }], [{ type: "webhook" }], [{ type: "webhook" }]]);
    expect(seen.body).not.toContain("secret-path");
    expect(await answer(lea.put(`/api/automations/${ids[1]}`, body))).toEqual([404, "not_found"]);
    // A script changes it further without a word on that, and it stays so.
    expect(await answer(script("PUT", `/api/automations/${ids[1]}`, token, { ...body, name: "Renamed" }))).toEqual(OK);
    expect(row(ids[1]!)).toMatchObject({ name: "Renamed", access: { edit: "owner", ask: false } });
    // One from before is the editors' as it was.
    const legacy = stored({ databaseId: db });
    expect(await answer(alex.put(`/api/automations/${legacy}`, { trigger: schedule, steps: [adds()] }))).toEqual(OK);
    expect(row(legacy).access).toBeNull();
    expect((await lea.get(`/api/automations/${legacy}`)).json()).toMatchObject({ reduced: false, can: { edit: true } });
  });

  it("knows the two new triggers and the columns they may name", async () => {
    const onChange = (propertyIds: string[]) => answer(inDatabase({ trigger: { type: "row_changed", propertyIds }, steps: [{ type: "update_row", values: {} }] }));
    expect(await onChange([])).toEqual(OK);
    expect(await onChange([cols.title!, cols.Day!, cols.Who!])).toEqual(OK);
    // Nobody fills in when a row was added, and a column that doesn't exist changes never.
    expect(await onChange([cols.Note!, cols.Added!])).toEqual([400, "bad_trigger"]);
    expect(await onChange(["nope"])).toEqual([400, "bad_trigger"]);

    const byHand = (body: Body) => answer(inDatabase({ trigger: manual, steps: [adds()], ...body }));
    expect(await byHand({})).toEqual(OK);
    for (const step of [{ type: "update_row", values: {} }, { type: "append_page", content: "x" }, tell([{ kind: "people", propertyId: cols.Who }]), ai({ row: true })])
      expect(await byHand({ steps: [step] }), JSON.stringify(step)).toEqual([400, "bad_step"]);
    const filter = { mode: "and", children: [{ propertyId: cols.Note, operator: "is_empty" }] };
    expect(await byHand({ conditions: [{ type: "row", filter }] })).toEqual([400, "bad_condition"]);
    // A page can only be created in one that is named, since there is no row's.
    expect(await byHand({ steps: [{ type: "create_page", title: "Summary" }] })).toEqual([409, "incomplete"]);
    expect(await byHand({ enabled: false, steps: [{ type: "create_page", title: "Summary" }] })).toEqual(OK);
  });
});

describe("turned on and off", () => {
  it("starts off what uses AI, tells others or calls out, unless somebody says otherwise", async () => {
    const enabled = async (steps: unknown[], more: Body = {}) => (await made(inDatabase({ steps, ...more }))).enabled;
    expect(await enabled([adds()])).toBe(true);
    expect(await enabled([tell([runner])])).toBe(true);
    expect(await enabled([ai({ row: true })])).toBe(false);
    expect(await enabled([{ type: "webhook", url: "https://example.com/hook" }])).toBe(false);
    expect(await enabled([tell([people(leaId)])])).toBe(false);
    expect(await enabled([tell([people(leaId)])], { enabled: true })).toBe(true);
    expect(await enabled([adds()], { enabled: false })).toBe(false);
  });

  it("keeps `enabled` and why it was paused when a change leaves them out", async () => {
    const id = stored({ enabled: false, pausedReason: "errors" });
    const body = { name: "Evening", trigger: schedule, steps: [adds()] };
    expect(await made(alex.put(`/api/automations/${id}`, body))).toMatchObject({ name: "Evening", enabled: false, pausedReason: "errors" });
    expect(await made(alex.put(`/api/automations/${id}`, { ...body, enabled: true }))).toMatchObject({ enabled: true, pausedReason: null });
    // A step that would start a new one off doesn't turn off one that is on.
    expect(await made(alex.put(`/api/automations/${id}`, { ...body, steps: [ai(), tell([runner], "{{ai.text}}")] }))).toMatchObject({ enabled: true });
    // One that never ran, as its trigger could not be read, isn't started by a change that says nothing about it.
    const odd = stored({ trigger: { type: "full_moon" } });
    expect(await made(alex.put(`/api/automations/${odd}`, body))).toMatchObject({ enabled: false, trigger: { type: "schedule" } });
  });

  it("runs the checks of saving again when it is turned on, and asks for what is missing", async () => {
    const on = (id: string) => answer(alex.post(`/api/automations/${id}/enabled`, { enabled: true }));
    const off = (values: Partial<typeof automations.$inferInsert>) => stored({ enabled: false, ...values });
    const reads = { type: "ai", instructions: "x", sources: { row: false, rowUrl: null, viewId: null, workspace: true, web: false, domains: [] }, depth: "quick", output: { kind: "text" } };
    const appends = { type: "append_page", pageId: page, content: "{{ai.text}}" };
    // As it came, or was stored, before these rules.
    const loose = off({ steps: [reads, appends] });
    expect(await on(loose)).toEqual([400, "ask_required"]);
    app.db.update(automations).set({ access: { edit: "owner", ask: true } }).where(eq(automations.id, loose)).run();
    expect(await on(loose)).toEqual(OK);
    expect(await on(off({ steps: [reads, tell([people(leaId)], "{{ai.text}}")], access: { edit: "owner", ask: true } }))).toEqual([400, "ai_text_to_others"]);
    expect(await on(off({ steps: [tell([people(randomUUID())])] }))).toEqual([400, "unknown_person"]);
    expect(await on(off({ steps: [{ type: "update_row", values: {} }] }))).toEqual([400, "needs_database"]);

    expect(await on(off({ steps: [{ type: "webhook", url: "" }] }))).toEqual([409, "incomplete"]);
    expect(await on(off({ trigger: { type: "full_moon" } }))).toEqual([409, "incomplete"]);
    // A schedule in a time zone this system doesn't know, as a backup from a newer one may bring it.
    expect(await on(off({ trigger: { ...schedule, timeZone: "Mars/Olympus" } }))).toEqual([400, "bad_time_zone"]);
    const waits = off({ databaseId: db, trigger: { type: "date_reached", propertyId: cols.Day }, steps: [{ type: "update_row", values: {} }] });
    await alex.delete(`/api/databases/${db}/properties/${cols.Day}`);
    expect(await on(waits)).toEqual([409, "incomplete"]);
    expect(row(waits).enabled).toBe(false);
    expect((await alex.post(`/api/automations/${waits}/enabled`, {})).statusCode).toBe(400);
  });

  it("is turned on by its owner, and paused by every editor of the database", async () => {
    const { id } = await made(inDatabase({ steps: [adds()], access: { edit: "owner", ask: false } }));
    expect(await answer(lea.post(`/api/automations/${id}/enabled`, { enabled: false }))).toEqual(OK);
    expect(await answer(lea.post(`/api/automations/${id}/enabled`, { enabled: true }))).toEqual([409, "not_owner"]);
    expect(row(id)).toMatchObject({ enabled: false, createdBy: alexId });
    expect(await answer(alex.post(`/api/automations/${id}/enabled`, { enabled: true }))).toEqual(OK);
    expect(logged(id).map((e) => [e.action, e.actorId])).toEqual([
      ["automation.created", alexId],
      ["automation.disabled", leaId],
      ["automation.enabled", alexId],
    ]);
  });
});

describe("choices that were deleted", () => {
  it("go when a routine is saved, as long as a kind is left, and dismiss nothing that waits", async () => {
    const options = (...ids: string[]) => ({ config: { options: ids.map((id) => ({ id, name: id, color: "red" })) } });
    const column = async (name: string, type: string, config: object = {}) => (await alex.post(`/api/databases/${db}/properties`, { name, type, ...config })).json().property.id as string;
    const kind = await column("Kind", "select", options("music", "food"));
    const opinion = await column("Opinion", "select", options("good", "bad"));
    const rating = await column("Rating", "number");
    const finds = (kinds: string[], liked: string[], disliked: string[]) =>
      ai({ web: false }, { output: { kind: "rows", databaseId: db, max: 3, values: {}, each: { propertyId: kind, optionIds: kinds }, rate: { propertyId: rating, marks: { propertyId: opinion, liked, disliked } } } });
    const named = (id: string) => {
      const { each, rate } = (row(id).steps as { output: { each: { optionIds: string[] }; rate: { marks: { liked: string[]; disliked: string[] } } } }[])[0]!.output;
      return [each.optionIds, rate.marks.liked, rate.marks.disliked];
    };
    const { id } = await made(own({ steps: [finds(["music", "food"], ["good"], ["bad"])] }));
    for (const [column, left] of [[kind, "food"], [opinion, "good"]] as const) expect((await alex.patch(`/api/databases/${db}/properties/${column}`, options(left))).statusCode).toBe(200);
    expect(named(id)).toEqual([["music", "food"], ["good"], ["bad"]]);
    app.db.insert(automationRuns).values({ id: "held", automationId: id, status: "held", held: { ai: {}, at: new Date().toISOString() } as never }).run();
    const saved = await made(alex.put(`/api/automations/${id}`, { name: "Renamed", trigger: schedule, steps: [finds(["music", "food"], ["good"], ["bad"])] }));
    expect(named(id)).toEqual([["food"], ["good"], []]);
    expect(saved.steps).toEqual(row(id).steps);
    expect(lines(id)).toMatchObject([{ status: "held" }]);
    expect(logged(id).at(-1)!.details).toEqual({ personal: true, keys: ["name"] });

    expect(named((await made(own({ steps: [finds(["music", "food"], ["bad"], [])] }))).id)).toEqual([["food"], [], []]);
    // None left: another routine would look for all there are. It is refused, as before.
    expect(await answer(own({ steps: [finds(["music"], [], [])] }))).toEqual([400, "bad_finds"]);
  });
});

describe("taking a routine over", () => {
  it("doesn't go by the text of the new owner about themselves unless they say so", async () => {
    const steps = [ai({ web: false, about: true }), tell([runner], "{{ai.text}}")];
    const about = (id: string) => (row(id).steps as { sources?: { about?: boolean } }[])[0]!.sources!.about;
    const theirs = async () => (await made(inDatabase({ steps, access: { edit: "editors", ask: false } }))).id;
    const [quiet, meant, kept] = [await theirs(), await theirs(), await theirs()];
    // As an app from before 6.3.1 sends it back.
    const saved = await made(lea.put(`/api/automations/${quiet}`, { trigger: { type: "row_added" }, steps }));
    expect(saved).toMatchObject({ createdBy: leaId });
    expect(saved.steps[0]).not.toHaveProperty("sources.about");
    expect(row(quiet).steps).toEqual(saved.steps);
    await made(lea.put(`/api/automations/${meant}`, { trigger: { type: "row_added" }, steps, ownAbout: true }));
    expect(row(meant)).toMatchObject({ createdBy: leaId });
    expect(about(meant)).toBe(true);
    // Its owner's own save keeps it, and so does hers once it is hers.
    await made(alex.put(`/api/automations/${kept}`, { name: "Mine", trigger: { type: "row_added" }, steps }));
    await made(lea.put(`/api/automations/${quiet}`, { trigger: { type: "row_added" }, steps }));
    expect([about(kept), about(quiet)]).toEqual([true, true]);
  });

  it("makes who saves it the owner, alone, keeps whether it asks, ends what waits and writes both names down", async () => {
    const steps = [ai({ row: true }), { type: "update_row", values: { [cols.Note!]: "{{ai.text}}" } }];
    const { id } = await made(inDatabase({ enabled: true, steps, access: { edit: "editors", ask: true } }));
    app.db.insert(automationRuns).values({ id: "waits", automationId: id, rowId: null, status: "waiting" }).run();
    app.db.insert(aiRuns).values({ id: "ai-run", userId: alexId, origin: "automation", originId: id, originKey: "waits", recipe: "task", input: {}, status: "running" }).run();
    const saved = await made(lea.put(`/api/automations/${id}`, { trigger: { type: "row_added" }, steps }));
    expect(saved).toMatchObject({ createdBy: leaId, enabled: true, access: { edit: "owner", ask: true } });
    expect(lines(id)).toMatchObject([{ id: "waits", status: "skipped", error: "changed" }]);
    expect(logged(id).at(-1)).toMatchObject({ action: "automation.changed", actorId: leaId, details: { database: db, keys: ["access", "runsAs"], ranAs: alexId } });
    // It is no longer Alex's to change, though the space is theirs, and to read only in outline.
    expect(await answer(alex.put(`/api/automations/${id}`, { trigger: { type: "row_added" }, steps }))).toEqual([404, "not_found"]);
    expect((await alex.get(`/api/automations/${id}`)).json()).toMatchObject({ reduced: true, automation: { steps: [{ type: "ai" }, { type: "update_row" }] } });
    // Saved again by its owner, nothing is taken over.
    await made(lea.put(`/api/automations/${id}`, { name: "Digest", trigger: { type: "row_added" }, steps }));
    expect(logged(id).at(-1)!.details).toEqual({ database: db, keys: ["name"] });
  });

  it("leaves the new owner how earlier runs went, and not why they failed: that was for the person they ran as", async () => {
    const MARKER = "A row of a database that Lea can't open";
    const id = stored({ databaseId: db, access: { edit: "editors", ask: false } });
    const at = (n: number) => new Date(1_000 * n);
    app.db
      .insert(automationRuns)
      .values([
        // From before the log held how a run went: told from its error alone.
        { id: "old-failed", automationId: id, error: MARKER, createdAt: at(1) },
        { id: "old-ok", automationId: id, createdAt: at(2) },
        { id: "failed", automationId: id, status: "error", error: MARKER, durationMs: 3, outcome: { rows: 1 }, createdAt: at(3) },
        { id: "noted", automationId: id, status: "ok", error: MARKER, durationMs: 4, createdAt: at(4) },
        { id: "skipped", automationId: id, status: "skipped", error: "budget", createdAt: at(5) },
      ])
      .run();
    const went = [
      { id: "skipped", status: "skipped", reason: "budget", durationMs: null, outcome: null },
      { id: "noted", status: "ok", reason: null, durationMs: 4, outcome: null },
      { id: "failed", status: "error", reason: null, durationMs: 3, outcome: { rows: 1 } },
      { id: "old-ok", status: "ok", reason: null, durationMs: null, outcome: null },
      { id: "old-failed", status: "error", reason: null, durationMs: null, outcome: null },
    ];
    const none = went.map((run) => ({ ...run, error: null, note: null }));
    /** The runs as this person is answered them, in the list of the database and with the routine alone. */
    const seenBy = async (client: Client) => {
      const answers = [await client.get(`/api/databases/${db}/automations?runs=20`), await client.get(`/api/automations/${id}?runs=20`)];
      const [list, one] = [answers[0]!.json().automations[0].runs, answers[1]!.json().automation.runs];
      expect(list).toEqual(one);
      return { runs: one, bodies: answers.map((res) => res.body).join() };
    };

    const hers = await seenBy(lea);
    expect(hers.bodies).not.toContain(MARKER);
    expect(hers.runs).toMatchObject(none);
    // A script of hers is told no more.
    const asScript = await script("GET", `/api/databases/${db}/automations?runs=20`, await tokenOf(lea));
    expect(asScript.json().automations[0].runs).toMatchObject(none);
    expect(asScript.body).not.toContain(MARKER);
    expect((await seenBy(alex)).runs).toMatchObject(went.map((run) => ({ ...run, error: run.status === "error" ? MARKER : null, note: run.id === "noted" ? MARKER : null })));
    // Saved by Alex, it stays Alex's, and so does why it failed.
    const body = { trigger: schedule, steps: [adds()] };
    await made(alex.put(`/api/automations/${id}`, body));
    expect((await seenBy(alex)).bodies).toContain(MARKER);

    const saved = await lea.put(`/api/automations/${id}`, body);
    expect([saved.statusCode, saved.json().automation.createdBy]).toEqual([200, leaId]);
    const after = await seenBy(lea);
    expect(saved.body + after.bodies).not.toContain(MARKER);
    expect(after.runs).toMatchObject(none);
    expect(JSON.stringify(lines(id))).not.toContain(MARKER);
  });

  it("leaves out why a run failed that was still under way for the former owner", async () => {
    expect((await admin.put("/api/admin/settings", { webhookPrivateNetworks: true })).statusCode).toBe(200);
    // A webhook that answers, and fails, once Lea has taken the routine over.
    let answer = () => {};
    let called = () => {};
    const waits = new Promise<void>((resolve) => (called = resolve));
    const server = http.createServer((_, res) => {
      answer = () => res.writeHead(500).end();
      called();
    });
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    try {
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
      const { id } = await made(inDatabase({ trigger: manual, steps: [adds(), { type: "webhook", url }], access: { edit: "editors", ask: false } }));
      const run = app.automations.runNow(row(id));
      await waits;
      await made(lea.put(`/api/automations/${id}`, { trigger: manual, steps: [adds()] }));
      answer();
      await run;
      await app.automations.idle();
      expect(lines(id)).toMatchObject([{ status: "error", error: null, durationMs: expect.any(Number), outcome: { rows: 1 } }]);
      // Neither is Lea told of it, whose routine it was not yet.
      expect((await lea.get("/api/comments/notifications")).json().notifications).toEqual([]);
    } finally {
      server.close();
    }
  });

  it("turns asking on where it has to be, and off where nothing is left to ask about", async () => {
    const everything = [ai({ workspace: true }), { type: "append_page", pageId: page, content: "{{ai.text}}" }];
    const legacy = stored({ databaseId: db, steps: [adds()] });
    expect(await answer(alex.put(`/api/automations/${legacy}`, { trigger: schedule, steps: everything }))).toEqual([400, "ask_required"]);
    expect((await made(lea.put(`/api/automations/${legacy}`, { trigger: schedule, steps: everything }))).access).toEqual({ edit: "owner", ask: true });

    const asks = await made(inDatabase({ trigger: schedule, steps: everything, access: { edit: "editors", ask: true } }));
    expect((await made(lea.put(`/api/automations/${asks.id}`, { trigger: schedule, steps: [adds()] }))).access).toEqual({ edit: "owner", ask: false });
  });

  it("checks the steps against the person who takes it over", async () => {
    const mine = await alex.createPage(await alex.personalWorkspace(), "Diary");
    const steps = [ai({ pages: [{ id: mine }] }), tell([runner], "{{ai.text}}")];
    const { id } = await made(inDatabase({ steps, access: { edit: "editors", ask: false } }));
    expect(await answer(lea.put(`/api/automations/${id}`, { trigger: { type: "row_added" }, steps }))).toEqual([400, "unknown_source"]);
    expect(row(id).createdBy).toBe(alexId);
  });

  it("logs a wider or narrower reach by keys, and never what it reads", async () => {
    const put = async (id: string, steps: unknown[], more: Body = {}) => {
      await made(alex.put(`/api/automations/${id}`, { trigger: schedule, steps, ...more }));
      return logged(id).at(-1)!.details as { keys: string[] };
    };
    const told = tell([runner], "{{ai.text}}");
    const { id } = await made(own({ steps: [ai(), told] }));
    expect(await put(id, [ai({ pages: [{ id: page }] }), told])).toEqual({ personal: true, keys: ["readScope", "steps"] });
    expect((await put(id, [ai({ workspace: true }), told])).keys).toEqual(["readScope", "readsAll", "steps"]);
    expect((await put(id, [ai(), told])).keys).toEqual(["readScope", "steps"]);
    expect((await put(id, [ai(), told], { access: { edit: "owner", ask: true } })).keys).toEqual(["access"]);
    expect(JSON.stringify(logged(id))).not.toContain(page);
  });
});

describe("run by hand", () => {
  it("starts for its owner while it is off, and gives the id of its line in the log", async () => {
    for (const trigger of [schedule, manual]) {
      const { id } = await made(inDatabase({ enabled: false, trigger, steps: [adds("By hand")] }));
      const res = await alex.post(`/api/automations/${id}/run`, {});
      expect(res.statusCode, res.body).toBe(200);
      await app.automations.idle();
      const { automation, run } = res.json();
      expect(automation).toMatchObject({ id, enabled: false });
      expect(lines(id)).toMatchObject([{ id: run.id, status: "ok" }]);
    }
  });

  it("does a run that failed again under a line of its own", async () => {
    const { id } = await made(inDatabase({ steps: [{ type: "update_row", values: { [cols.Day!]: "no date" } }] }));
    await alex.post(`/api/databases/${db}/rows`, { title: "One", values: {} });
    await app.automations.idle();
    const [failed] = lines(id);
    expect(failed).toMatchObject({ status: "error" });
    const res = await alex.post(`/api/automations/${id}/run`, { runId: failed!.id });
    await app.automations.idle();
    expect(res.json().run.id).not.toBe(failed!.id);
    expect(lines(id).map((l) => l.id).sort()).toEqual([failed!.id, res.json().run.id].sort());
    // Without a line to repeat, one about a row has nothing to run on.
    expect(await answer(alex.post(`/api/automations/${id}/run`, {}))).toEqual([400, "not_scheduled"]);
    expect(await answer(alex.post(`/api/automations/${id}/run`, { runId: "none" }))).toEqual([404, "not_found"]);
  });

  it("is refused to everyone else, an administrator included, and never does a trial for real", async () => {
    await alex.put(`/api/pages/${db}/shares`, { userId: await admin.id(), role: "full" });
    const { id } = await made(inDatabase({ trigger: schedule, steps: [adds()] }));
    expect(await answer(admin.post(`/api/automations/${id}/run`, {}))).toEqual([403, "not_author"]);
    expect(await answer(lea.post(`/api/automations/${id}/run`, {}))).toEqual([403, "not_author"]);
    expect(await answer(alex.post(`/api/automations/${id}/run`, { trial: true }))).toEqual([400, "no_trial"]);
    await app.automations.idle();
    expect(lines(id)).toEqual([]);
  });
});

describe("one routine", () => {
  it("comes with the names behind the ids it holds, as far as the reader may know them", async () => {
    const diary = await alex.createPage(await alex.personalWorkspace(), "Diary");
    const trashed = await alex.createPage(team, "Old notes");
    const { id } = await made(
      inDatabase({
        trigger: { type: "property_changed", propertyId: cols.Who, to: leaId },
        steps: [
          ai({ pages: [{ id: page }, { id: diary }], databases: [{ id: db, viewId: view }] }),
          { type: "create_page", parentId: trashed, title: "Summary" },
          { type: "append_page", pageId: page, content: `{{ai.text}} {{calc.${view}.count_all}}` },
          tell([people(leaId, alexId)], "Done"),
        ],
        access: { edit: "editors", ask: false },
      }),
    );
    await alex.delete(`/api/pages/${trashed}`);
    const refs = async (client: Client) => ((await client.get(`/api/automations/${id}`)).json() as RoutineDetail).refs;
    expect(await refs(alex)).toEqual({
      pages: {
        [db]: { title: "Appointments", icon: null, kind: "database" },
        [page]: { title: "Weekly summary", icon: null, kind: "page" },
        [diary]: { title: "Diary", icon: null, kind: "page" },
      },
      views: { [view]: { name: app.db.select().from(databaseViews).where(eq(databaseViews.id, view)).get()!.name, databaseId: db } },
      people: { [alexId]: { name: "Alex" }, [leaId]: { name: "Lea" } },
    } satisfies RoutineRefs);
    // Lea may change it, and still isn't told what a page of Alex's own space is called.
    const hers = await refs(lea);
    expect(Object.keys(hers.pages).sort()).toEqual([db, page].sort());
    expect(JSON.stringify(hers)).not.toContain("Diary");
  });

  it("names the view of a calculation whose name stands after a line break in its braces", async () => {
    const { id } = await made(inDatabase({ steps: [adds(`{{\ncalc.${view}.count_all}}`)] }));
    expect(((await alex.get(`/api/automations/${id}`)).json() as RoutineDetail).refs.views).toEqual({ [view]: { name: expect.any(String), databaseId: db } });
  });

  it("gives as many runs as asked for, up to those kept", async () => {
    const id = stored();
    for (let i = 0; i < 22; i++) app.db.insert(automationRuns).values({ id: `run-${i}`, automationId: id, status: "ok", createdAt: new Date(1_000 * i) }).run();
    const runs = async (query: string) => ((await alex.get(`/api/automations/${id}${query}`)).json() as RoutineDetail).automation.runs.map((r) => r.id);
    expect(await runs("")).toHaveLength(5);
    expect(await runs("?runs=7")).toHaveLength(7);
    expect(await runs("?runs=500")).toHaveLength(20);
    expect((await runs("?runs=x"))[0]).toBe("run-21");
  });
});

describe("the list", () => {
  type Page = { routines: RoutineSummary[]; refs: RoutineRefs; nextCursor: string | null };
  const list = async (query = "", client = alex) => {
    const res = await client.get(`/api/automations${query}`);
    if (res.statusCode !== 200) throw new Error(res.body);
    return res.json() as Page;
  };

  it("holds the person's own, a database's only while they can read it, and those of one database for its readers", async () => {
    // Lea's own space, with a database shared with Alex.
    const hers = (await lea.post("/api/databases", { workspaceId: await lea.personalWorkspace(), parentId: null, title: "Ideas" })).json().database.id as string;
    const share = (role: string) => lea.put(`/api/pages/${hers}/shares`, { userId: alexId, role });
    await share("editor");
    const personal = stored({ name: "Mine" });
    const there = stored({ name: "There", databaseId: hers });
    stored({ name: "Lea's", createdBy: leaId });
    const inHers = stored({ name: "Lea's there", databaseId: hers, createdBy: leaId });

    const { routines, refs, nextCursor } = await list();
    expect(routines.map((r) => [r.id, r.databaseId, r.mine, r.ownerName])).toEqual([[personal, null, true, "Alex"], [there, hers, true, "Alex"]]);
    expect(refs).toEqual({ pages: { [hers]: { title: "Ideas", icon: null, kind: "database" } }, views: {}, people: {} });
    expect(nextCursor).toBeNull();
    expect((await list(`?database=${hers}`)).routines.map((r) => [r.id, r.mine, r.ownerName])).toEqual([[inHers, false, "Lea"], [there, true, "Alex"]]);

    await share("viewer");
    expect((await list()).routines.find((r) => r.id === there)).toMatchObject({ reduced: true, trigger: { type: "schedule" }, can: { edit: false, run: false, delete: true } });
    await lea.delete(`/api/pages/${hers}/shares/${alexId}`);
    expect((await list()).routines.map((r) => r.id)).toEqual([personal]);
    expect(await answer(alex.get(`/api/automations?database=${hers}`))).toEqual([404, "not_found"]);
    expect(await answer(alex.get(`/api/automations/${there}`))).toEqual([404, "not_found"]);
    // A page is no database, and an empty name asks for nothing.
    expect(await answer(alex.get(`/api/automations?database=${page}`))).toEqual([404, "not_found"]);
    expect(await answer(alex.get("/api/automations?database="))).toEqual([400, "invalid_input"]);
  });

  it("serves a guest the routines of a database they may open", async () => {
    const id = stored({ databaseId: db });
    const gina = await guest("viewer");
    expect((await list(`?database=${db}`, gina)).routines).toMatchObject([{ id, reduced: true, mine: false }]);
    expect(await answer(gina.get(`/api/automations/${id}`))).toEqual(OK);
  });

  it("says when each runs next, how its last run went and how many results wait for the person", async () => {
    const id = stored({ databaseId: db, access: { edit: "editors", ask: true } });
    const off = stored({ databaseId: db, name: "Off", enabled: false });
    const hold = { proposed: 2, until: "2027-01-18T08:00:00.000Z", why: "ask" as const, state: "open" as const };
    app.db
      .insert(automationRuns)
      .values([
        { id: "ok", automationId: id, status: "ok", createdAt: new Date(1_000), outcome: { rows: 1 } },
        { id: "held-1", automationId: id, status: "held", createdAt: new Date(2_000), outcome: { hold }, held: { ai: "Not for the list", at: "x" } },
        { id: "held-2", automationId: id, status: "held", createdAt: new Date(3_000), outcome: { hold }, held: { ai: "Not for the list", at: "x" } },
        { id: "skipped", automationId: off, status: "skipped", error: "budget", createdAt: new Date(4_000) },
      ])
      .run();
    const res = await alex.get("/api/automations");
    expect(res.body).not.toMatch(/Not for the list|"held":|runCounts/);
    const [first, second] = (res.json() as Page).routines;
    expect(first).toEqual({
      id,
      name: "Morning",
      databaseId: db,
      enabled: true,
      pausedReason: null,
      mine: true,
      ownerName: "Alex",
      trigger: schedule,
      nextRunAt: expect.stringMatching(/T08:00:00\.000Z$/),
      lastRun: { id: "held-2", at: new Date(3_000).toISOString(), status: "held", reason: null, outcome: { hold } },
      holds: 2,
      can: { edit: true, pause: true, turnOn: true, run: true, delete: true },
      reduced: false,
      usesAi: false,
      usesWeather: false,
    } satisfies RoutineSummary);
    expect(second).toMatchObject({ id: off, enabled: false, nextRunAt: null, lastRun: { id: "skipped", status: "skipped", reason: "budget", outcome: null }, holds: 0 });
    // Results wait for their owner: nobody else is told how many.
    expect((await list(`?database=${db}`, lea)).routines.find((r) => r.id === id)).toMatchObject({ holds: 0, lastRun: { status: "held" } });
    // One whose trigger can't be read is off.
    const odd = stored({ name: "Zed", trigger: { type: "full_moon" } });
    expect((await list()).routines.at(-1)).toMatchObject({ id: odd, enabled: false, trigger: { type: "unreadable" }, nextRunAt: null, can: { run: false } });
  });

  it("goes by the runs of now before any that were logged while the server's date was ahead", async () => {
    const later = new Date(Date.now() + 30 * 86_400_000);
    const id = stored({ databaseId: db, name: "Zed" });
    const good = stored({ databaseId: db, name: "Ann" });
    const lines = (automationId: string) => [
      { id: `${automationId}-ahead`, automationId, status: "error", error: "Not for the list", createdAt: later },
      { id: `${automationId}-first`, automationId, status: "error", error: "Not for the list", createdAt: new Date(1_000) },
    ];
    app.db.insert(automationRuns).values(lines(id)).run();
    // It ran well since: nothing about it needs a look any more.
    app.db.insert(automationRuns).values([...lines(good), { id: "now", automationId: good, status: "ok", createdAt: new Date() }]).run();
    const shown = async () => (await list()).routines.map((r) => [r.name, r.lastRun?.id]);
    expect(await shown()).toEqual([["Zed", `${id}-first`], ["Ann", "now"]]);
    expect((await alex.get(`/api/automations/${good}`)).json().automation.runs[0].id).toBe("now");
    // Where there is no other, that line is the last run after all.
    app.db.delete(automationRuns).where(eq(automationRuns.id, `${id}-first`)).run();
    expect(await shown()).toEqual([["Zed", `${id}-ahead`], ["Ann", "now"]]);
  });

  it("says which ask an AI, also to those who may not change them, and nothing else of the steps", async () => {
    const secret = "Not for the list";
    const own = (values: Parameters<typeof stored>[0]) => stored({ databaseId: db, access: { edit: "owner", ask: false }, ...values });
    own({ name: "1 asks", steps: [ai({}, { instructions: secret }), tell([runner])] });
    // The word alone, where it is not the type of a step, says nothing.
    own({ name: "2 only says so", steps: [tell([runner], "ai", { body: '{"type":"ai"}' }), { ...adds("ai"), values: { type: "ai" } }] });
    own({ name: "3 empty", steps: [] });
    own({ name: "4 of a later version", steps: ["ai", null, 7, { kind: "ai" }, { type: "ai", later: secret }] });
    for (const client of [alex, lea]) {
      const res = await client.get(`/api/automations?database=${db}`);
      expect(res.body).not.toContain(secret);
      const reduced = client === lea;
      expect((res.json() as Page).routines.map((r) => [r.name, r.usesAi, r.reduced])).toEqual([
        ["1 asks", true, reduced],
        ["2 only says so", false, reduced],
        ["3 empty", false, reduced],
        ["4 of a later version", true, reduced],
      ]);
    }
  });

  it("says which wait for a forecast, also to those who may not change them, and nothing else of the conditions", async () => {
    const forecast = { type: "weather", place: { name: "PLACE-NAME", latitude: 48.2, longitude: 16.4 }, day: 1, is: "rain" };
    const word = (value: string) => ({ type: "row", filter: { mode: "and", children: [{ propertyId: cols.Note!, operator: "contains", value }] } });
    const own = (values: Parameters<typeof stored>[0]) => stored({ databaseId: db, access: { edit: "owner", ask: false }, ...values });
    own({ name: "1 waits", conditions: [word("x"), forecast] });
    // The word alone, where it is not the type of a condition, says nothing.
    own({ name: "2 only says so", conditions: [word("weather")], steps: [tell([runner], "weather")] });
    own({ name: "3 empty", conditions: [] });
    own({ name: "4 none stored", conditions: null });
    own({ name: "5 of a later version", conditions: ["weather", null, 7, { kind: "weather" }] });
    for (const client of [alex, lea]) {
      const res = await client.get(`/api/automations?database=${db}`);
      expect(res.body).not.toContain("PLACE-NAME");
      const reduced = client === lea;
      expect((res.json() as Page).routines.map((r) => [r.name, r.usesWeather, r.reduced])).toEqual([
        ["1 waits", true, reduced],
        ["2 only says so", false, reduced],
        ["3 empty", false, reduced],
        ["4 none stored", false, reduced],
        ["5 of a later version", false, reduced],
      ]);
    }
    // The same people read as much of the routine itself.
    const id = (await list(`?database=${db}`, lea)).routines[0]!.id;
    expect(((await lea.get(`/api/automations/${id}`)).json() as RoutineDetail).automation.conditions).toEqual([{ type: "row" }, { type: "weather" }]);

    // One of no database, and what a save changes about it at once.
    const mine = stored({ name: "Umbrella", conditions: [forecast] });
    const said = async () => (await list()).routines.find((r) => r.id === mine)!.usesWeather;
    expect(await said()).toBe(true);
    app.db.update(automations).set({ conditions: [] }).where(eq(automations.id, mine)).run();
    expect(await said()).toBe(false);
  });

  it("puts what needs a look first, then goes by name, and pages through more than a hundred", async () => {
    const names = Array.from({ length: 116 }, (_, i) => `Routine ${i + 1}`);
    for (const name of [...names].reverse()) stored({ name });
    const paused = stored({ name: "Z paused", enabled: false, pausedReason: "errors" });
    const failed = stored({ name: "Y failed" });
    const waits = stored({ name: "X waits" });
    const missed = stored({ name: "W missed" });
    const skipped = stored({ name: "a skipped" });
    const better = stored({ name: "b better" });
    const at = (n: number) => new Date(1_000 * n);
    app.db
      .insert(automationRuns)
      .values([
        { id: "f", automationId: failed, status: "error", error: "x", createdAt: at(1) },
        { id: "h", automationId: waits, status: "held", createdAt: at(1) },
        { id: "h-later", automationId: waits, status: "ok", createdAt: at(2) },
        { id: "m", automationId: missed, status: "skipped", error: "missed", createdAt: at(1) },
        { id: "s", automationId: skipped, status: "skipped", error: "conditions", createdAt: at(1) },
        { id: "b", automationId: better, status: "error", error: "x", createdAt: at(1) },
        { id: "b-later", automationId: better, status: "ok", createdAt: at(2) },
      ])
      .run();
    const pages: Page[] = [];
    let cursor: string | null = null;
    do {
      pages.push(await list(cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""));
      cursor = pages.at(-1)!.nextCursor;
    } while (cursor && pages.length < 9);
    expect(pages.map((p) => p.routines.length)).toEqual([50, 50, 22]);
    const all = pages.flatMap((p) => p.routines);
    // Numbers in names count as numbers, and capitals as small letters.
    expect(all.map((r) => r.name)).toEqual(["W missed", "X waits", "Y failed", "Z paused", "a skipped", "b better", ...names]);
    expect(all.slice(0, 4).map((r) => r.id)).toEqual([missed, waits, failed, paused]);
    for (const bad of ["x", Buffer.from("[2]").toString("base64url"), Buffer.from('["a","b","c"]').toString("base64url")])
      expect(await answer(alex.get(`/api/automations?cursor=${bad}`)), bad).toEqual([400, "invalid_input"]);
  });

  it("orders routines of the same name by their id, on both sides of a page", async () => {
    for (let i = 0; i < 60; i++) stored({ name: "Same" });
    const first = await list();
    const second = await list(`?cursor=${first.nextCursor}`);
    const all = [...first.routines, ...second.routines].map((r) => r.id);
    expect(all).toEqual([...all].sort());
    expect(new Set(all).size).toBe(60);
  });

  it("asks the database as often for fifty routines as for two", async () => {
    const queries = async () => {
      const asked = vi.spyOn(app.db.$client, "prepare");
      const { routines } = await list(`?database=${db}`, lea);
      const count = asked.mock.calls.length;
      asked.mockRestore();
      return { count, lines: routines.length };
    };
    const more = (n: number) => {
      for (let i = 0; i < n; i++) {
        const id = stored({ databaseId: db, name: `Routine ${i}` });
        app.db.insert(automationRuns).values({ id: randomUUID(), automationId: id, status: "ok" }).run();
      }
    };
    more(2);
    const few = await queries();
    more(48);
    const many = await queries();
    expect([few.lines, many.lines]).toEqual([2, 50]);
    expect(few.count).toBeGreaterThan(3);
    expect(many.count).toBe(few.count);
  });
});

describe("a token limited to one space, and formulas that go by relations", () => {
  /**
   * Appointments has two relations: Part leads to Parts, in the same space, which has a text column Owner; Far leads to a
   * database of Lea's that Alex could open for a while. It has a relation of that name too, into another one of hers.
   */
  async function related() {
    const newDatabase = async (client: Client, workspaceId: string, title: string) =>
      (await client.post("/api/databases", { workspaceId, parentId: null, title })).json().database as { id: string; views: { id: string }[] };
    const column = async (client: Client, of: string, name: string, type: string, config: Record<string, unknown> = {}) => {
      const res = await client.post(`/api/databases/${of}/properties`, { name, type, config });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().property.id as string;
    };
    const hers = await lea.personalWorkspace();
    const { id: far } = await newDatabase(lea, hers, "Far");
    const { id: deep } = await newDatabase(lea, hers, "Deep");
    for (const name of ["Owner", "Boss"]) await column(lea, far, name, "relation", { databaseId: deep });
    await column(lea, far, "Chief", "formula", { expression: 'prop("Boss")' });
    await column(lea, far, "Plain", "text");
    const { id: parts } = await newDatabase(alex, team, "Parts");
    await column(alex, parts, "Owner", "text");
    expect((await lea.put(`/api/pages/${far}/shares`, { userId: alexId, role: "viewer" })).statusCode).toBe(200);
    await column(alex, db, "Far", "relation", { databaseId: far });
    expect((await lea.delete(`/api/pages/${far}/shares/${alexId}`)).statusCode).toBe(200);
    for (const id of [far, deep]) expect((await alex.get(`/api/databases/${id}`)).statusCode).toBe(404);
    await column(alex, db, "Part", "relation", { databaseId: parts });
    const res = await alex.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null });
    const token = { authorization: `Bearer ${res.json().token}` };
    const save = (text: string) => answer(script("POST", `/api/databases/${db}/automations`, token, { name: "Parts", trigger: { type: "row_changed", propertyIds: [] }, steps: [{ type: "update_row", values: { [cols.Note!]: text } }] }));
    return { parts, newDatabase, column, save };
  }
  const ofPart = (name: string) => `prop("Part").map(current.prop("${name}")).join()`;

  it("saves one that reads only what the token covers, and says nothing of columns that nobody there can open", async () => {
    const { column, save } = await related();
    for (const name of ["Owner", "Boss", "Chief", "Plain", "Nothing"]) expect(await save(`{{= ${ofPart(name)}}}`), name).toEqual(OK);
    // The same of a calculation over a column that is worked out that way.
    const whose = await column(alex, db, "Whose", "formula", { expression: ofPart("Owner") });
    expect(await save(`{{calc.${view}.${whose}.count_values}}`)).toEqual(OK);
  });

  it("still refuses one that leads out of the token's spaces, whether its person can go there or not", async () => {
    const { parts, newDatabase, column, save } = await related();
    const refused = [404, "not_found"];
    // Alex can't open where this one leads.
    expect(await save('{{= prop("Far")}}')).toEqual(refused);
    // Alex can, and the token can't: straight, by way of a database that it covers, and by way of a rollup.
    const { id: firms } = await newDatabase(alex, await alex.personalWorkspace(), "Firms");
    const firm = await column(alex, db, "Firm", "relation", { databaseId: firms });
    await column(alex, parts, "Maker", "relation", { databaseId: firms });
    const phones = await column(alex, db, "Phones", "rollup", { relationPropertyId: firm, targetPropertyId: await column(alex, firms, "Phone", "text"), rollupFunction: "show_original" });
    for (const text of ['{{= prop("Firm")}}', `{{= ${ofPart("Maker")}}}`, '{{= prop("Phones")}}', `{{calc.${view}.${phones}.count_values}}`]) expect(await save(text), text).toEqual(refused);
    expect(await save(`{{= ${ofPart("Owner")}}}`)).toEqual(OK);
  });
});

describe("a routine made under an id its sender chose", () => {
  const body = (more: Body = {}) => ({ name: "Morning", steps: [tell([runner])], ...more });
  const all = () => app.db.select().from(automations).orderBy(asc(automations.id)).all();
  /** Status and text of an answer, to compare byte for byte. */
  const whole = async (sent: ReturnType<Client["post"]>) => {
    const res = await sent;
    return [res.statusCode, res.body];
  };

  it.each([
    ["of a database", (more: Body, client?: Client) => inDatabase(body(more), client)],
    ["of the person's own", (more: Body, client?: Client) => own(body(more), client)],
  ])("is made once however often it is sent, and every answer is the same: %s", async (_, send) => {
    const id = randomUUID();
    const [first, second] = await Promise.all([whole(send({ id })), whole(send({ id }))]);
    expect(first[0]).toBe(200);
    expect(JSON.parse(first[1] as string).automation).toMatchObject({ id, name: "Morning", createdBy: alexId, runs: [] });
    expect(second).toEqual(first);
    expect(await whole(send({ id }))).toEqual(first);
    expect(all()).toHaveLength(1);
    expect(logged(id).map((line) => line.action)).toEqual(["automation.created"]);
    // Without an id, each request makes one, as before, and its id has the form that is asked for.
    const others = [await made(send({})), await made(send({}))];
    expect(new Set([id, ...others.map((a) => a.id)]).size).toBe(3);
    await alex.delete(`/api/automations/${others[0]!.id}`);
    expect(await answer(send({ id: others[0]!.id }))).toEqual(OK);
  });

  it("is answered as it is stored, and never changed by being sent again", async () => {
    const id = randomUUID();
    await made(inDatabase(body({ id })));
    // Whatever the second one asks for, also what would be refused by itself.
    const before = all();
    expect(await made(inDatabase(body({ id, name: "Evening", enabled: false })))).toMatchObject({ id, name: "Morning", enabled: true });
    expect(await made(inDatabase(body({ id, trigger: { type: "date_reached", propertyId: "gone" } })))).toMatchObject({ id, name: "Morning" });
    expect(all()).toEqual(before);
    await alex.put(`/api/automations/${id}`, { ...body({ name: "Noon" }), trigger: { type: "row_added" } });
    const changed = all();
    expect(await made(inDatabase(body({ id })))).toMatchObject({ id, name: "Noon" });
    expect(all()).toEqual(changed);
    expect(logged(id).map((line) => line.action)).toEqual(["automation.created", "automation.changed"]);
  });

  it("is answered too when it was the last the person can have", async () => {
    for (let i = 1; i < ROUTINE_LIMITS.perPerson; i++) stored({ name: `Routine ${i}` });
    const id = randomUUID();
    const first = await whole(own(body({ id })));
    expect(first[0]).toBe(200);
    expect(await whole(own(body({ id })))).toEqual(first);
    expect(await answer(own(body({ id: randomUUID() })))).toEqual([409, "too_many"]);
  });

  it("refuses every other id that is taken in one way, whoever has it and wherever, and changes nothing", async () => {
    const newDatabase = async (client: Client, workspaceId: string) => (await client.post("/api/databases", { workspaceId, parentId: null, title: "Plans" })).json().database.id as string;
    const [mine, hers] = [await newDatabase(alex, await alex.personalWorkspace()), await newDatabase(lea, await lea.personalWorkspace())];
    const notify = { trigger: { type: "row_added" }, steps: [tell([runner])] };
    const taken = {
      "somebody else's in this database": stored({ databaseId: db, createdBy: leaId, ...notify }),
      "somebody else's here that the editors may change": stored({ databaseId: db, createdBy: leaId, access: { edit: "editors", ask: false }, ...notify }),
      "one's own in another database": stored({ databaseId: mine, ...notify }),
      "somebody else's in a space that can't be opened": stored({ databaseId: hers, createdBy: leaId, ...notify }),
      "somebody else's personal one": stored({ createdBy: leaId }),
    };
    const before = all();
    const answers = new Map<string, unknown>();
    for (const [whose, id] of Object.entries(taken)) answers.set(whose, await whole(inDatabase(body({ id }))));
    // One's own personal one, sent as one of the database, and one's own of the database, sent as a personal one.
    answers.set("one's own personal one", await whole(inDatabase(body({ id: stored() }))));
    answers.set("one's own of a database", await whole(own(body({ id: taken["one's own in another database"] }))));
    answers.set("somebody else's, as a personal one", await whole(own(body({ id: taken["somebody else's personal one"] }))));
    // A token that covers this space alone, and one of its own that lies outside.
    const res = await alex.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null });
    const token = { authorization: `Bearer ${res.json().token}` };
    const byToken = (id: string) => script("POST", `/api/databases/${db}/automations`, token, { ...notify, steps: [adds()], id });
    for (const [whose, id] of Object.entries(taken)) answers.set(`${whose}, with a token`, await whole(byToken(id)));
    const [one] = answers.values();
    expect(one).toEqual([409, expect.any(String)]);
    expect(JSON.parse((one as [number, string])[1])).toEqual({ error: "id_taken", message: expect.any(String) });
    for (const [whose, refused] of answers) expect(refused, whose).toEqual(one);
    expect(all().filter((a) => before.some((b) => b.id === a.id))).toEqual(before);
    expect(all()).toHaveLength(before.length + 1);
    // What the token may make, it may send again.
    const id = randomUUID();
    const first = await whole(byToken(id));
    expect(first[0]).toBe(200);
    expect(await whole(byToken(id))).toEqual(first);
  });

  it("tells who may not make one here nothing about an id", async () => {
    await alex.put(`/api/workspaces/${team}/members`, { userId: leaId, role: "viewer" });
    const ids = [stored({ databaseId: db }), stored({ databaseId: db, createdBy: leaId }), stored({ createdBy: leaId }), randomUUID()];
    const before = all();
    const answers = await Promise.all(ids.map((id) => whole(inDatabase(body({ id }), lea))));
    expect(answers[0]![0]).toBe(404);
    for (const refused of answers) expect(refused).toEqual(answers[0]);
    // Nor somebody who can't open the database, nor a read-only token.
    const sam = await inviteUser(app, admin, { name: "Sam", email: "sam@example.com", password: "a-long-password" });
    const closed = await Promise.all(ids.map((id) => whole(inDatabase(body({ id }), sam))));
    expect(closed[0]![0]).toBe(404);
    for (const refused of closed) expect(refused).toEqual(closed[0]);
    const token = await tokenOf(alex, true);
    const read = await Promise.all(ids.map((id) => whole(script("POST", `/api/databases/${db}/automations`, token, body({ id, trigger: { type: "row_added" } })))));
    expect(read[0]![0]).toBe(403);
    for (const refused of read) expect(refused).toEqual(read[0]);
    expect(all()).toEqual(before);
  });

  it("refuses the first sender too once somebody else has taken it over", async () => {
    const id = randomUUID();
    await made(inDatabase(body({ id, access: { edit: "editors", ask: false } })));
    expect((await lea.put(`/api/automations/${id}`, { ...body({ name: "Hers" }), trigger: { type: "row_added" } })).statusCode).toBe(200);
    const before = all();
    expect(await answer(inDatabase(body({ id })))).toEqual([409, "id_taken"]);
    expect(await made(inDatabase(body({ id }), lea))).toMatchObject({ id, name: "Hers", createdBy: leaId });
    expect(all()).toEqual(before);
  });

  it("takes an id only in the form that the server gives them", async () => {
    const id = randomUUID();
    const wrong = [id.toUpperCase(), "", "new", `${id} `, `{${id}}`, id.replaceAll("-", ""), "00000000-0000-0000-0000-000000000000", "018f3c9e-5b7a-7c3d-8e2f-1a2b3c4d5e6f", null, 7, [id]];
    for (const bad of wrong) {
      expect(await answer(inDatabase(body({ id: bad }))), String(bad)).toEqual([400, "invalid_input"]);
      expect(await answer(own(body({ id: bad }))), String(bad)).toEqual([400, "invalid_input"]);
    }
    expect(all()).toEqual([]);
    // One that is stored is not reached by other letter cases of its id either.
    await made(inDatabase(body({ id })));
    expect(await answer(inDatabase(body({ id: id.toUpperCase() })))).toEqual([400, "invalid_input"]);
    // A change goes by its address alone.
    expect((await made(alex.put(`/api/automations/${id}`, { ...body({ id: randomUUID() }), trigger: { type: "row_added" } }))).id).toBe(id);
    expect(all()).toHaveLength(1);
  });

  it("starts afresh under the id of one that was deleted", async () => {
    const id = stored({ databaseId: db, createdBy: leaId, trigger: { type: "row_added" } });
    app.db.insert(automationRuns).values({ id: "failed", automationId: id, status: "error", error: "For Lea" }).run();
    expect(await answer(lea.delete(`/api/automations/${id}`))).toEqual(OK);
    expect(await made(inDatabase(body({ id })))).toMatchObject({ id, name: "Morning", createdBy: alexId, runs: [] });
    expect(lines(id)).toEqual([]);
  });
});

describe("tokens and guests on the routes of routines", () => {
  it("answers a token that these requests aren't its to make, whoever's routine it is", async () => {
    const id = stored({ databaseId: db });
    for (const readOnly of [false, true]) {
      const token = await tokenOf(alex, readOnly);
      for (const [method, url] of [
        ["GET", "/api/automations"],
        ["GET", `/api/automations?database=${db}`],
        ["POST", "/api/automations"],
        ["GET", `/api/automations/${id}`],
        ["POST", `/api/automations/${id}/run`],
        ["GET", `/api/automations/${id}/holds`],
        ["POST", `/api/automations/${id}/runs/x/apply`],
        ["POST", `/api/automations/${id}/runs/x/dismiss`],
      ] as const)
        expect(await answer(script(method, url, token, method === "POST" ? {} : undefined)), `${method} ${url}`).toEqual([403, "token_not_allowed"]);
    }
  });
});

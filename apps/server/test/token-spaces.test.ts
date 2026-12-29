import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { asc, eq } from "drizzle-orm";
import { AI_RUN_LIMITS, type AutomationHold, type AutomationRun, type DatabaseProperty, type RecurrenceRule, type RoutineDetail } from "@whispmind/shared";
import type { AiProvider } from "../src/ai-types.js";
import { spacesForLater, withinSpaces, withoutTokenScope, withTokenScope } from "../src/api-tokens.js";
import { automations, pages, recurrences } from "../src/db/schema.js";
import { getPageRole } from "../src/permissions.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * What is set up with an API token and runs later, as its owner, keeps to the token's spaces then too, whoever sets it off.
 * Alex's token covers the space Team. Tickets is there, with a relation to Customers in Alex's own space.
 */

let app: FastifyInstance;
let admin: Client;
let alex: Client;
let alexId: string;
let team: string;
let own: string;
let token: string;
let tickets: Made;
let ideas: Made;
let customers: Made;
let ticket: string;

interface Made {
  id: string;
  view: string;
  col: Record<string, string>;
}
const PHONE = "0123-456";

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
async function newDatabase(title: string, workspaceId: string, columns: [name: string, type: string, config?: object][] = []): Promise<Made> {
  const { id, properties, views } = ok(await alex.post("/api/databases", { workspaceId, parentId: null, title })).json().database;
  const made: Made = { id, view: views[0].id, col: { title: properties.find((p: DatabaseProperty) => p.type === "title").id } };
  for (const [name, type, config = {}] of columns) made.col[name] = ok(await alex.post(`/api/databases/${id}/properties`, { name, type, config })).json().property.id;
  return made;
}
const newRow = async (db: Made, title: string, values: object = {}) => ok(await alex.post(`/api/databases/${db.id}/rows`, { title, values })).json().row.id as string;
/** A request with the token. */
const script = (method: string, url: string, body?: unknown) => new Client(app).request(method, url, body, { authorization: `Bearer ${token}` });

const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  app = await makeApp();
  admin = await setupAdmin(app);
  alex = await inviteUser(app, admin, { name: "Alex", email: "alex@example.com", password: "a-long-password", locale: "en" });
  alexId = await alex.id();
  own = await alex.personalWorkspace();
  team = ok(await alex.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  customers = await newDatabase("Customers", own, [["Phone", "text"]]);
  ideas = await newDatabase("Ideas", team);
  tickets = await newDatabase("Tickets", team, [
    ["Note", "text"],
    ["Summary", "text"],
    ["Info", "formula", { expression: 'prop("Note")' }],
    ["Customer", "relation", { databaseId: customers.id }],
  ]);
  const customer = await newRow(customers, "Ms Brown", { [customers.col.Phone!]: PHONE });
  ticket = await newRow(tickets, "Ticket", { [tickets.col.Note!]: "NOTE", [tickets.col.Customer!]: [customer] });
  token = ok(await alex.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token;
});
afterEach(async () => {
  limits.automationCoolDownMs = coolDown;
  await app.close();
});

const setSummary = (text: string) => ({ type: "update_row", values: { [tickets.col.Summary!]: text } });
const onNote = () => ({ type: "property_changed", propertyId: tickets.col.Note, to: null });
const routine = (steps: unknown[], trigger: object = onNote()) => ({ name: "Sum up", enabled: true, trigger, steps });
const byToken = async (body: object) => ok(await script("POST", `/api/databases/${tickets.id}/automations`, body)).json().automation.id as string;
const byAlex = async (body: object) => ok(await alex.post(`/api/databases/${tickets.id}/automations`, body)).json().automation.id as string;
const saveInApp = async (id: string, body: object) => ok(await alex.put(`/api/automations/${id}`, body));
const stored = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
const detail = async (id: string) => ok(await alex.get(`/api/automations/${id}`)).json() as RoutineDetail;
const lastRun = async (id: string) => (await detail(id)).automation.runs[0] as AutomationRun;
const summary = async () => (await alex.get(`/api/databases/${tickets.id}/rows/${ticket}`)).json().row.values[tickets.col.Summary!] ?? null;
const titles = async (db: Made) => (ok(await alex.get(`/api/databases/${db.id}`)).json().database.rows as { title: string }[]).map((r) => r.title);
async function settle() {
  for (let i = 0; i < 3; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}
/** Changes the ticket's note, in the app or with the token. */
async function change(note: string, how: "app" | "token" = "app") {
  const values = { [tickets.col.Note!]: note };
  ok(how === "app" ? await alex.patch(`/api/databases/${tickets.id}/rows/${ticket}`, { values }) : await script("PATCH", `/api/databases/${tickets.id}/rows/${ticket}`, { values }));
  await settle();
}
const moveTo = async (id: string, workspaceId: string) => ok(await alex.post(`/api/pages/${id}/move`, { parentId: null, workspaceId, index: 0 }));

describe("a routine set up with a token", () => {
  it("fetches nothing from another space once somebody changes a column that it reads, whoever sets it off", async () => {
    const steps = [setSummary('{{= prop("Info")}}')];
    const id = await byToken(routine(steps));
    await change("one");
    expect([await summary(), (await lastRun(id)).status]).toEqual(["one", "ok"]);

    // The token may change the column. The relation is there, and Alex can open both databases.
    ok(await script("PATCH", `/api/databases/${tickets.id}/properties/${tickets.col.Info}`, { config: { expression: 'prop("Customer").map(current.prop("Phone")).join(", ")' } }));
    for (const how of ["token", "app"] as const) {
      await change(`two, ${how}`, how);
      expect((await lastRun(id)).status, how).toBe("error");
      expect(await summary(), how).toBe("one");
    }

    // Saved by Alex in the app, it is one of theirs.
    await saveInApp(id, routine(steps));
    await change("three", "token");
    expect([await summary(), (await lastRun(id)).status]).toEqual([PHONE, "ok"]);
    // And again one of the token's.
    ok(await script("PUT", `/api/automations/${id}`, routine([setSummary("{{row.Note}}")])));
    expect(stored(id).spaces).toEqual([team]);
  });

  it("is told apart from a person's, which a change made with the token sets off with all rights", async () => {
    const steps = [setSummary('{{= prop("Customer").map(current.prop("Phone")).join(", ")}}'), { type: "add_row", databaseId: customers.id, values: { [customers.col.title!]: "{{row.Note}}" } }];
    const id = await byAlex(routine(steps));
    await change("one", "token");
    expect((await lastRun(id)).error).toBeNull();
    expect([await summary(), await titles(customers)]).toEqual([PHONE, ["Ms Brown", "one"]]);
    expect([stored(id).spaces, (await detail(id)).limitedTo]).toEqual([null, null]);
  });

  it("writes only into those spaces, also run by hand, and stays so when it is paused and turned on in the app", async () => {
    const steps = [{ type: "add_row", databaseId: ideas.id, values: { [ideas.col.title!]: "From a routine" } }];
    const id = await byToken(routine(steps, { type: "manual" }));
    const run = async () => {
      ok(await alex.post(`/api/automations/${id}/run`, {}));
      await settle();
      return (await lastRun(id)).status;
    };
    expect([await run(), await titles(ideas)]).toEqual(["ok", ["From a routine"]]);
    await moveTo(ideas.id, own);
    for (const enabled of [false, true]) ok(await alex.post(`/api/automations/${id}/enabled`, { enabled }));
    expect([await run(), await titles(ideas)]).toEqual(["error", ["From a routine"]]);
    expect(await detail(id)).toMatchObject({ limitedTo: ["Team"] });
    await saveInApp(id, routine(steps, { type: "manual" }));
    expect([await run(), await titles(ideas)]).toEqual(["ok", ["From a routine", "From a routine"]]);
    expect((await detail(id)).limitedTo).toBeNull();
  });

  it("says why it fails when its database is in another space by now, and that its owner sets it right", async () => {
    const steps = [setSummary("{{row.Note}}")];
    const id = await byToken(routine(steps));
    await moveTo(tickets.id, own);
    await change("one");
    expect(await lastRun(id)).toMatchObject({
      status: "error",
      error: "It was set up with an API token and only reaches the token's spaces, but a page it needs is in another one. Saving it again in the app lifts that.",
    });
    await saveInApp(id, routine(steps));
    await change("two");
    expect(await summary()).toBe("two");
  });

  it("keeps to them in its AI step and when a result is applied later", async () => {
    ok(await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true }));
    const asked: string[] = [];
    const provider: AiProvider = {
      info: () => ({ available: true, provider: "anthropic", model: "test-model", service: "anthropic", guests: false, efforts: ["default"], search: false, searchHost: null }),
      budget: () => ({ limit: 0, used: 0 }),
      complete: async ({ messages }) => {
        asked.push(JSON.stringify(messages));
        return { text: "Summed up.", ended: "ok" };
      },
      retrieve: async () => ({ sources: [], passages: [] }),
      search: async () => ({ results: [] }),
    };
    app.aiRuns.provide(provider);
    const board = await alex.createPage(team, "Board");
    const ai = { type: "ai", instructions: "Sum it up.", sources: { databases: [{ id: tickets.id, viewId: null }] } };
    // As one that a template brought with a token, and that Alex turned on.
    const id = await byAlex({ ...routine([ai, { type: "append_page", pageId: board, content: "{{ai.text}}" }], { type: "manual" }), access: { edit: "owner", ask: true } });
    app.db.update(automations).set({ spaces: [team] }).where(eq(automations.id, id)).run();
    const run = async () => {
      ok(await alex.post(`/api/automations/${id}/run`, {}));
      await settle();
      return (await alex.get(`/api/automations/${id}/holds`)).json().holds as AutomationHold[];
    };
    const [hold] = await run();
    expect(asked.join()).toContain("NOTE");
    const apply = (one: AutomationHold) => alex.post(`/api/automations/${id}/runs/${one.runId}/apply`, { seen: one.seen });
    await moveTo(board, own);
    expect(ok(await apply(hold!)).json().run).toMatchObject({ status: "error" });
    expect((await alex.get(`/api/pages/${board}/content`)).json().markdown).not.toContain("Summed up.");
    // What it reads, too.
    asked.length = 0;
    await moveTo(board, team);
    const read = await newDatabase("Diary", team, [["Text", "text"]]);
    await newRow(read, "Dear diary");
    app.db.update(automations).set({ steps: [{ ...ai, sources: { databases: [{ id: read.id, viewId: null }] } }, { type: "append_page", pageId: board, content: "{{ai.text}}" }] }).where(eq(automations.id, id)).run();
    await moveTo(read.id, own);
    await run();
    expect(asked.join()).not.toContain("Dear diary");
  });
});

describe("a copy of routines", () => {
  const routinesOf = (databaseId: string) => app.db.select().from(automations).where(eq(automations.databaseId, databaseId)).orderBy(asc(automations.createdAt)).all();
  const databaseIn = (parentId: string) => app.db.select().from(pages).where(eq(pages.parentId, parentId)).all().find((p) => p.kind === "database")!.id;
  async function template(save: (databaseId: string) => Promise<unknown>) {
    const page = await alex.createPage(team, "Office");
    const { id } = ok(await alex.post("/api/databases", { workspaceId: team, parentId: page, title: "Tasks" })).json().database;
    await save(id);
    ok(await alex.patch(`/api/pages/${page}`, { template: true }));
    return page;
  }
  const manual = () => routine([{ type: "add_row", databaseId: ideas.id, values: {} }], { type: "manual" });

  it("made with the token keeps to its spaces, and one that Alex makes in the app doesn't", async () => {
    const page = await template(async (id) => ok(await alex.post(`/api/databases/${id}/automations`, manual())));
    const made = ok(await script("POST", "/api/gallery/use", { id: page, workspaceId: team })).json().pageId;
    expect(routinesOf(databaseIn(made)).map((a) => a.spaces)).toEqual([[team]]);
    const mine = ok(await alex.post("/api/gallery/use", { id: page, workspaceId: own })).json().pageId;
    expect(routinesOf(databaseIn(mine)).map((a) => a.spaces)).toEqual([null]);
  });

  it("of one that a token set up goes on keeping to them, and to the space it is put in", async () => {
    const page = await template(async (id) => ok(await script("POST", `/api/databases/${id}/automations`, manual())));
    const here = ok(await alex.post(`/api/pages/${page}/duplicate`)).json().page.id;
    expect(routinesOf(databaseIn(here)).map((a) => a.spaces)).toEqual([[team]]);
    const there = ok(await alex.post("/api/gallery/use", { id: page, workspaceId: own })).json().pageId;
    const [copy] = routinesOf(databaseIn(there));
    expect([...copy!.spaces!].sort()).toEqual([team, own].sort());
    expect((await detail(copy!.id)).limitedTo).toEqual(["Personal space", "Team"]);
  });
});

describe("a recurring template set up with a token", () => {
  const rule = (parentId: string | null): RecurrenceRule => ({
    frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "08:00", timeZone: "UTC", startDate: "2026-01-01", parentId, dateProperty: null, enabled: true,
  });
  const tomorrow = (days = 2) => new Date(Date.now() + days * 86_400_000);
  const below = (parentId: string) => app.db.select().from(pages).where(eq(pages.parentId, parentId)).all().length;
  const keepsTo = (id: string) => app.db.select().from(recurrences).where(eq(recurrences.templateId, id)).get()!.spaces;

  it("makes nothing in another space, and what it brings keeps to the token's as well", async () => {
    const reports = await alex.createPage(team, "Reports");
    const page = await alex.createPage(team, "Report");
    const { id } = ok(await alex.post("/api/databases", { workspaceId: team, parentId: page, title: "Tasks" })).json().database;
    ok(await alex.post(`/api/databases/${id}/automations`, routine([{ type: "add_row", databaseId: ideas.id, values: {} }], { type: "manual" })));
    ok(await alex.patch(`/api/pages/${page}`, { template: true }));
    ok(await script("PUT", `/api/pages/${page}/recurrence`, rule(reports)));
    expect(keepsTo(page)).toEqual([team]);

    await app.recurrences.tick(tomorrow());
    expect(below(reports)).toBe(1);
    expect(app.db.select().from(automations).all().map((a) => a.spaces)).toEqual([null, [team]]);

    await moveTo(reports, own);
    await app.recurrences.tick(tomorrow(4));
    expect(below(reports)).toBe(1);
    expect(ok(await alex.get(`/api/pages/${page}/recurrence`)).json().recurrence.lastError).toMatch(/^It was set up with an API token/);

    // Saved in the app, it goes where Alex can.
    ok(await alex.put(`/api/pages/${page}/recurrence`, rule(reports)));
    expect(keepsTo(page)).toBeNull();
    await app.recurrences.tick(tomorrow(6));
    expect(below(reports)).toBe(2);
  });

  it("and a routine bring buttons only as a copy made with the token does, and a person's own bring them whole", async () => {
    const colours = await newDatabase("Colours", own, [["Kind", "select", { options: [{ id: "red", name: "Red", color: "red" }] }]]);
    const add = ({ id }: Made) => ({ type: "add_row", databaseId: id, values: {} });
    const phone = { type: "update_row", values: { [tickets.col.Summary!]: '{{= prop("Customer").map(current.prop("Phone")).join(", ")}}' } };
    const question = { id: "kind", label: "Kind", type: "select", required: false, options: ["Red"], source: { databaseId: colours.id, propertyId: colours.col.Kind } };
    const reports = await alex.createPage(team, "Reports");
    const page = await alex.createPage(team, "Round");
    ok(await alex.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "b1", config: { label: "Add", color: "default", form: { title: "New", fields: [question] }, steps: [add(ideas), add(customers)] } } }] } }));
    // The column's button is one that Alex set up on the tickets. It tells people as well, which a token can set up nowhere.
    const tell = { type: "notify", to: [{ kind: "runner" }], title: "Called" };
    ok(await alex.post(`/api/databases/${tickets.id}/properties`, { name: "Call", type: "button", config: { button: { label: "Call", color: "default", steps: [setSummary("{{row.Note}}"), phone, tell] } } }));
    ok(await alex.post(`/api/pages/${tickets.id}/move`, { parentId: page, index: 0 }));
    ok(await alex.patch(`/api/pages/${page}`, { template: true }));

    /** Of the last copy, or the one named: how many steps its button has, whether its question still takes choices from the column, and the steps of the column. */
    const brought = async (named?: string) => {
      const copy = named ?? app.db.select().from(pages).where(eq(pages.parentId, reports)).orderBy(asc(pages.position)).all().at(-1)!.id;
      const { config } = ok(await alex.get(`/api/pages/${copy}/content`)).json().content.content.find((n: { type: string }) => n.type === "buttonBlock").attrs;
      const table = app.db.select().from(pages).where(eq(pages.parentId, copy)).get()!.id;
      const call = ok(await alex.get(`/api/databases/${table}`)).json().database.properties.find((p: DatabaseProperty) => p.name === "Call");
      return [config.steps.length, "source" in config.form.fields[0], call.config.button.steps.length];
    };
    const [held, whole] = [[1, false, 1], [2, true, 3]];
    expect(await brought(ok(await script("POST", `/api/pages/${page}/duplicate`)).json().page.id)).toEqual(held);
    ok(await script("PUT", `/api/pages/${page}/recurrence`, rule(reports)));
    await app.recurrences.tick(tomorrow());
    expect(await brought()).toEqual(held);
    ok(await alex.put(`/api/pages/${page}/recurrence`, rule(reports)));
    await app.recurrences.tick(tomorrow(4));
    expect(await brought()).toEqual(whole);

    const steps = [{ type: "create_page", parentId: reports, templateId: page, title: "Round" }];
    const last = async (id: string) => {
      ok(await alex.post(`/api/automations/${id}/run`, {}));
      await settle();
      expect((await lastRun(id)).error).toBeNull();
      return brought();
    };
    const to = `/api/databases/${ideas.id}/automations`;
    expect(await last(ok(await script("POST", to, routine(steps, { type: "manual" }))).json().automation.id)).toEqual(held);
    expect(await last(ok(await alex.post(to, routine(steps, { type: "manual" }))).json().automation.id)).toEqual(whole);
  });

  it("sets off a person's routine with all of their rights", async () => {
    const row = ok(await alex.post(`/api/databases/${ideas.id}/templates`, {})).json().template.id;
    ok(await alex.post(`/api/databases/${ideas.id}/automations`, routine([{ type: "add_row", databaseId: customers.id, values: { [customers.col.title!]: "New idea" } }], { type: "row_added" })));
    ok(await script("PUT", `/api/pages/${row}/recurrence`, rule(null)));
    await app.recurrences.tick(tomorrow());
    await settle();
    expect(await titles(ideas)).toHaveLength(1);
    expect(await titles(customers)).toEqual(["Ms Brown", "New idea"]);
  });
});

describe("the limit of a run", () => {
  const role = (id: string) => getPageRole(app.db, alexId, id);
  const scope = { tokenId: "t", name: "Script", readOnly: false };

  it("holds through the server's own requests and whatever leaves a token's scope, and another run's takes its place", async () => {
    const inside = async () => {
      const ask = (id: string) => app.inject({ url: `/api/databases/${id}`, headers: { cookie: alex.cookie } });
      return [(await ask(tickets.id)).statusCode, (await ask(customers.id)).statusCode, withoutTokenScope(() => role(customers.id))];
    };
    expect(await withinSpaces([team], inside)).toEqual([200, 404, null]);
    expect(await withinSpaces([team], () => withinSpaces(null, inside))).toEqual([200, 200, "full"]);
    expect(await inside()).toEqual([200, 200, "full"]);
  });

  it("and the scope of a token hold together, also for what they set up", () => {
    withTokenScope({ ...scope, workspaceIds: [team, own] }, () => {
      expect(spacesForLater()).toEqual([team, own]);
      expect(spacesForLater([own])).toEqual([own]);
      withinSpaces([team], () => {
        expect([role(tickets.id), role(customers.id)]).toEqual(["full", null]);
        expect(spacesForLater()).toEqual([team]);
        expect(spacesForLater([own])).toEqual([]);
      });
    });
    expect(spacesForLater()).toBeNull();
    expect(spacesForLater([team])).toEqual([team]);
  });
});

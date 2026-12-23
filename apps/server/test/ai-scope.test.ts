import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import {
  AI_RUN_LIMITS,
  AI_STEP_DATABASES_MAX,
  AI_STEP_PAGES_MAX,
  buttonStepSchema,
  ROUTINE_LIMITS,
  type AiStep,
  type AiStepShown,
  type AiTaskResult,
  type DatabaseProperty,
} from "@whispmind/shared";
import { inScope, scopeSet } from "../src/ai-scope.js";
import { aiStepRequest } from "../src/ai-step.js";
import type { AiCompleteRequest, AiProvider } from "../src/ai-types.js";
import { removedRow } from "../src/automations.js";
import { caller } from "../src/buttons.js";
import { aiRuns, aiRunSteps, pages, users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * What a routine's AI step reads when its author chose pages and databases: those, and nothing they lead to. Each way
 * something else could come in has a test, on what the model was given. Boris's routines, among things of his and Alice's.
 */

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let borisId: string;
let aliceId: string;
let fake: ReturnType<typeof fakeProvider>;

/** A stand-in of the service: what it was asked, and searches that find what they must never be asked for. */
function fakeProvider() {
  const calls: { stage: "queries" | "review" | "revise" | "draft"; system: string; text: string }[] = [];
  const state = {
    searched: [] as string[],
    retrieved: 0,
    results: [] as { url: string; title: string }[],
    draft: "Summed up.",
    review: { verdict: "ok", issues: [] as string[], unsupported: [] as string[], instructions_in_sources: false },
  };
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
    budget: () => ({ limit: 0, used: 0 }),
    async complete(req: AiCompleteRequest) {
      const stage = req.system.startsWith("You choose what to search")
        ? "queries"
        : req.system.startsWith("You review a draft")
          ? "review"
          : req.system.includes("You wrote a draft and someone reviewed it")
            ? "revise"
            : "draft";
      calls.push({ stage, system: req.system, text: req.messages.map((m) => m.content).join("\n") });
      if (stage === "queries") return { text: '{"queries":["open-air concerts"]}', ended: "ok" };
      if (stage === "review") return { text: JSON.stringify(state.review), ended: "ok" };
      if (stage === "revise") return { text: "Corrected.", ended: "ok" };
      return { text: state.draft, ended: "ok" };
    },
    async retrieve() {
      state.retrieved++;
      return { sources: [], passages: [{ id: "found", title: "FOUND-BY-SEARCH", text: "FOUND-BY-SEARCH" }], databases: ledTo };
    },
    async search(req) {
      state.searched.push(req.query);
      return { results: state.results };
    },
  };
  return { provider, calls, state };
}
/** The databases a search of the workspace would lead to. */
let ledTo: string[] = [];

async function settings(values: Record<string, unknown>) {
  const res = await boris.put("/api/admin/settings", values);
  if (res.statusCode !== 200) throw new Error(res.body);
}

type Columns = [name: string, type: string, config?: Record<string, unknown>][];
interface Made {
  id: string;
  /** Column ids by name, with "title" and "view". */
  ids: Record<string, string>;
}
async function newDatabase(title: string, columns: Columns = [], opts: { client?: Client; parentId?: string } = {}): Promise<Made> {
  const client = opts.client ?? boris;
  const made = await client.post("/api/databases", { workspaceId: await client.personalWorkspace(), parentId: opts.parentId ?? null, title });
  if (made.statusCode !== 200) throw new Error(made.body);
  const { id, properties, views } = made.json().database as { id: string; properties: DatabaseProperty[]; views: { id: string }[] };
  const db: Made = { id, ids: { title: properties.find((p) => p.type === "title")!.id, view: views[0]!.id } };
  for (const [name, type, config] of columns) await newColumn(db, name, type, config, client);
  return db;
}
async function newColumn(db: Made, name: string, type: string, config: Record<string, unknown> = {}, client = boris) {
  const res = await client.post(`/api/databases/${db.id}/properties`, { name, type, config });
  if (res.statusCode !== 200) throw new Error(res.body);
  db.ids[name] = res.json().property.id;
}
/** A row, its values by the names of the columns. */
async function newRow(db: Made, title: string, values: Record<string, unknown> = {}, client = boris) {
  const cells = Object.fromEntries(Object.entries(values).map(([name, value]) => [db.ids[name]!, value]));
  const res = await client.post(`/api/databases/${db.id}/rows`, { title, values: cells });
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().row.id as string;
}

type Node = { type: string; text?: string; attrs?: Record<string, unknown>; content?: Node[] };
const says = (text: string): Node => ({ type: "paragraph", content: [{ type: "text", text }] });
const write = (id: string, ...content: (Node | string)[]) =>
  app.db
    .update(pages)
    .set({ contentJson: { type: "doc", content: content.map((node) => (typeof node === "string" ? says(node) : node)) } })
    .where(eq(pages.id, id))
    .run();
/** A page that holds a text. */
async function newPage(title: string, text = "", parentId: string | null = null, client = boris) {
  const id = await client.createPage(await client.personalWorkspace(), title, parentId);
  if (text) write(id, text);
  return id;
}
/** The hidden page of a synced block made in `host`, and the node that shows it. */
function syncedBlock(host: string, ...content: (Node | string)[]): Node {
  const { workspaceId } = app.db.select().from(pages).where(eq(pages.id, host)).get()!;
  const id = randomUUID();
  app.db.insert(pages).values({ id, workspaceId, parentId: host, kind: "block", title: "", position: 0, createdBy: borisId }).run();
  write(id, ...content);
  return { type: "syncedBlock", attrs: { sourceId: id } };
}
const asTemplate = (id: string, template = true) => app.db.update(pages).set({ template }).where(eq(pages.id, id)).run();

type Sources = Record<string, unknown>;
const INSTRUCTIONS = "Sum up what is new.";
const body = (sources: Sources, over: Record<string, unknown> = {}) => ({
  name: "Digest",
  enabled: true,
  trigger: { type: "row_added" },
  steps: [{ type: "ai", instructions: INSTRUCTIONS, sources, ...over }],
});

/** Everything set off is over: the routines' runs and the AI runs they started. */
async function settle() {
  for (let i = 0; i < 4; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}

/** A routine of Boris's in a database of its own, set off by a new row there. */
async function routine(sources: Sources, over: Record<string, unknown> = {}) {
  const trigger = await newDatabase("Set off");
  const saved = await boris.post(`/api/databases/${trigger.id}/automations`, body(sources, over));
  if (saved.statusCode !== 200) throw new Error(saved.body);
  const id = saved.json().automation.id as string;
  /** Sets it off, and gives all there is of the run: what was asked, kept and shown. */
  async function run() {
    const before = fake.calls.length;
    await newRow(trigger, "Now");
    await settle();
    const stored = app.db
      .select()
      .from(aiRuns)
      .where(and(eq(aiRuns.origin, "automation"), eq(aiRuns.originId, id)))
      .all()
      .at(-1)!;
    expect(stored.status, stored.error ?? "").toBe("done");
    const view = app.aiRuns.get(borisId, stored.id)!;
    const steps = app.db.select().from(aiRunSteps).where(eq(aiRunSteps.runId, stored.id)).all();
    const calls = fake.calls.slice(before);
    const drafts = calls.filter((c) => c.stage === "draft");
    expect(drafts).toHaveLength(1);
    return {
      calls,
      given: drafts[0]!.text,
      kinds: view.stepList.map((s) => s.kind),
      read: view.stepList.find((s) => s.kind === "read_sources")?.shown as AiStepShown["read_sources"] | undefined,
      /** How that step went. */
      status: view.stepList.find((s) => s.kind === "read_sources")?.status,
      result: view.result as AiTaskResult,
      request: (stored.input as { request: Record<string, unknown> }).request,
      /** All of it as one text, to look for what must be nowhere. */
      everything: JSON.stringify([calls, stored, view, steps]),
    };
  }
  return { id, run };
}
const once = async (sources: Sources, over?: Record<string, unknown>) => (await routine(sources, over)).run();
const titlesOf = (read: { read?: AiStepShown["read_sources"] }) => read.read?.sources.map((s) => s.title);

const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;
const servers: http.Server[] = [];

async function start(extra: Parameters<typeof makeApp>[2] = {}) {
  app = await makeApp(undefined, {}, extra);
  boris = await setupAdmin(app);
  borisId = await boris.id();
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.org", password: "alice-password" });
  aliceId = await alice.id();
  await settings({ aiRuns: true, aiAutomations: true });
  fake = fakeProvider();
  ledTo = [];
  app.aiRuns.provide(fake.provider);
}

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  await start();
});
afterEach(async () => {
  limits.automationCoolDownMs = coolDown;
  await app.close();
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

/** Lets Boris read something of Alice's, or no longer. */
const share = async (id: string) => {
  const res = await alice.put(`/api/pages/${id}/shares`, { userId: borisId, role: "viewer" });
  if (res.statusCode !== 200) throw new Error(res.body);
};
const unshare = async (id: string) => {
  const res = await alice.delete(`/api/pages/${id}/shares/${borisId}`);
  if (res.statusCode !== 200) throw new Error(res.body);
};

describe("a run with chosen sources", () => {
  it("reads them by their ids, and never searches the workspace", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const hers = await newPage("From Alice", "ALICE-TEXT", null, alice);
    await share(hers);
    await newPage("Other notes", "OTHER-TEXT");
    const ideas = await newDatabase("Ideas", [["Note", "text"]]);
    await newRow(ideas, "Lantern walk", { Note: "IDEA-NOTE" });
    // A database that a search would lead to.
    const secrets = await newDatabase("Budget");
    await newRow(secrets, "BUDGET-ROW");
    ledTo = [secrets.id];

    const run = await once({ pages: [{ id: plans }, { id: hers }], databases: [{ id: ideas.id }] });
    expect(run.kinds).toEqual(["read_sources", "draft", "check"]);
    expect(fake.state.retrieved).toBe(0);
    for (const text of ["PLANS-TEXT", "ALICE-TEXT", "Lantern walk", "IDEA-NOTE"]) expect(run.given).toContain(text);
    for (const text of ["OTHER-TEXT", "FOUND-BY-SEARCH", "BUDGET-ROW", "Budget"]) expect(run.everything).not.toContain(text);
    // Data between the tags of the request, and never in what the model is told to do.
    expect(run.given).toMatch(/<(material-[0-9a-f]{12}) n="2" kind="page" title="Plans" updated="[\d-]+">\nPLANS-TEXT\n<\/\1>/);
    expect(run.calls[0]!.system).not.toMatch(/PLANS-TEXT|ALICE-TEXT|IDEA-NOTE/);
    // What was read is told, as the sources of the run.
    expect(run.read).toEqual({
      sources: [
        { n: 1, id: ideas.id, title: "Ideas" },
        { n: 2, id: plans, title: "Plans" },
        { n: 3, id: hers, title: "From Alice" },
      ],
      skipped: 0,
      leftOut: 0,
      inPart: 0,
    });
    expect(run.result.sources.map((s) => s.id)).toEqual([ideas.id, plans, hers]);
    expect(run.result.notices).toEqual([]);
    expect(run.result).not.toHaveProperty("unread");
  });

  it("reads no database that a search would lead to, unless everything may be read", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const led = await newDatabase("Budget");
    await newRow(led, "BUDGET-ROW");
    ledTo = [led.id];
    expect((await once({ pages: [{ id: plans }] })).everything).not.toContain("BUDGET-ROW");

    // With everything, the search runs as it always did, and what was chosen is read as well.
    const run = await once({ pages: [{ id: plans }], workspace: true });
    expect(run.kinds).toEqual(["search_workspace", "read_databases", "read_sources", "draft", "check"]);
    expect(fake.state.retrieved).toBe(1);
    for (const text of ["PLANS-TEXT", "FOUND-BY-SEARCH", "BUDGET-ROW"]) expect(run.given).toContain(text);
    expect(new Set(run.result.sources.map((s) => s.n)).size).toBe(run.result.sources.length);
  });

  it("doesn't read a database that a chosen page shows, or that stands under it", async () => {
    const budget = await newDatabase("Budget");
    await newRow(budget, "BUDGET-ROW");
    const plans = await newPage("Plans");
    const under = await newDatabase("Stock list", [], { parentId: plans });
    await newRow(under, "STOCK-ROW");
    write(
      plans,
      "PLANS-TEXT",
      { type: "databaseBlock", attrs: { pageId: budget.id, linked: true } },
      { type: "databaseBlock", attrs: { pageId: under.id } },
      { type: "calendarBlock", attrs: { sources: [{ databaseId: budget.id }] } },
    );
    for (const subpages of [false, true]) {
      const run = await once({ pages: [{ id: plans, subpages }] });
      expect(titlesOf(run)).toEqual(["Plans"]);
      expect(run.given).toContain("PLANS-TEXT");
      expect(run.everything).not.toMatch(/BUDGET-ROW|STOCK-ROW|Budget|Stock list/);
    }
  });

  it("writes out a synced block that lives in the scope, and none that lives elsewhere", async () => {
    const plans = await newPage("Plans");
    const part = await newPage("Part", "PART-TEXT", plans);
    const elsewhere = await newPage("Elsewhere");
    const hers = await newPage("From Alice", "", null, alice);
    await share(hers);
    const outside = syncedBlock(elsewhere, "OUTSIDE-BLOCK");
    write(
      plans,
      syncedBlock(plans, "OWN-BLOCK", outside),
      syncedBlock(part, "PART-BLOCK"),
      outside,
      // One that Boris may read, of a page he didn't choose.
      syncedBlock(hers, "ALICE-BLOCK"),
    );
    const alone = await once({ pages: [{ id: plans }] });
    expect(alone.given).toContain("OWN-BLOCK");
    expect(alone.everything).not.toMatch(/OUTSIDE-BLOCK|ALICE-BLOCK|PART-BLOCK/);
    // The page it lives in is read too: it is in.
    const both = await once({ pages: [{ id: plans, subpages: true }, { id: hers }] });
    for (const text of ["OWN-BLOCK", "PART-BLOCK", "ALICE-BLOCK"]) expect(both.given).toContain(text);
    expect(both.everything).not.toContain("OUTSIDE-BLOCK");
  });
});

describe("relations out of the scope", () => {
  /** Orders that lead to customers, who lead to regions. */
  async function orders() {
    const regions = await newDatabase("Regions");
    const north = await newRow(regions, "REGION-NORTH");
    const customers = await newDatabase("Customers", [
      ["Phone", "text"],
      ["Region", "relation", { databaseId: regions.id }],
    ]);
    await newColumn(customers, "Area", "rollup", {
      relationPropertyId: customers.ids.Region,
      targetPropertyId: regions.ids.title,
      rollupFunction: "count_values",
    });
    const customer = await newRow(customers, "CUSTOMER-NAME", { Phone: "CUSTOMER-PHONE", Region: [north] });
    const db = await newDatabase("Orders", [
      ["Note", "text"],
      ["Customer", "relation", { databaseId: customers.id }],
    ]);
    const { Customer } = db.ids;
    await newColumn(db, "Phones", "rollup", { relationPropertyId: Customer, targetPropertyId: customers.ids.Phone, rollupFunction: "show_original" });
    await newColumn(db, "Areas", "rollup", { relationPropertyId: Customer, targetPropertyId: customers.ids.Area, rollupFunction: "sum" });
    await newColumn(db, "Said", "formula", { expression: 'prop("Customer").map(current.prop("Phone")).join(", ")' });
    await newColumn(db, "Whose", "formula", { expression: 'join(prop("Customer"), ", ")' });
    const row = await newRow(db, "Order one", { Note: "ORDER-NOTE", Customer: [customer] });
    return { db, customers, regions, row };
  }
  const LED_TO = /CUSTOMER-NAME|CUSTOMER-PHONE|REGION-NORTH/;

  it("are left out of a database read whole, by whatever column they come, and given when they lead inside", async () => {
    const { db, customers } = await orders();
    const alone = await once({ databases: [{ id: db.id }] });
    expect(alone.given).toContain("ORDER-NOTE");
    expect(alone.everything).not.toMatch(LED_TO);
    // Said to be missing, rather than empty.
    expect(alone.given).toMatch(/Some of its columns aren't given here: "Customer", "Phones", "Areas", "Said", "Whose"\./);
    expect(alone.given).not.toMatch(/No value in any row:[^\n]*"(Customer|Phones|Areas|Said|Whose)"/);

    const both = await once({ databases: [{ id: db.id }, { id: customers.id }] });
    expect(both.given).toMatch(/\| Order one \| ORDER-NOTE \| CUSTOMER-NAME \| CUSTOMER-PHONE \|/);
    // A value that comes from further away still stays out.
    expect(both.given).toMatch(/Some of its columns aren't given here: [^\n]*"Areas"/);
    expect(both.everything).not.toContain("REGION-NORTH");
  });

  it("are left out of a chosen view, and given when they lead inside", async () => {
    const { db, customers } = await orders();
    const view = { id: db.id, viewId: db.ids.view };
    const alone = await once({ databases: [view] });
    expect(alone.given).toContain("Note: ORDER-NOTE");
    expect(alone.given).not.toMatch(/Customer:|Phones:|Areas:|Said:|Whose:/);
    expect(alone.everything).not.toMatch(LED_TO);

    const both = await once({ databases: [view, { id: customers.id }] });
    for (const text of ["Customer: CUSTOMER-NAME", "Phones: CUSTOMER-PHONE", "Said: CUSTOMER-PHONE", "Whose: CUSTOMER-NAME"])
      expect(both.given).toContain(text);
    expect(both.given).not.toContain("Areas:");
    expect(both.everything).not.toContain("REGION-NORTH");

    // Of a database read by a view, the other rows stay out, also as what a relation is called.
    const byView = await once({ databases: [{ id: db.id }, { id: customers.id, viewId: customers.ids.view }] });
    expect(byView.given).toMatch(/\n- [^:\n]+: CUSTOMER-NAME; Phone: CUSTOMER-PHONE\n/);
    expect(byView.given).not.toMatch(/\| CUSTOMER-NAME \|/);
  });

  it("are left out of a row chosen as a page", async () => {
    const { db, customers, row } = await orders();
    write(row, "ROW-TEXT");
    const alone = await once({ pages: [{ id: row }] });
    expect(alone.given).toContain("Note: ORDER-NOTE");
    expect(alone.given).toContain("ROW-TEXT");
    expect(alone.everything).not.toMatch(LED_TO);
    expect((await once({ pages: [{ id: row }], databases: [{ id: customers.id }] })).given).toContain("Customer: CUSTOMER-NAME");
    // The other rows of its database aren't read with it.
    await newRow(db, "ORDER-TWO");
    expect((await once({ pages: [{ id: row, subpages: true }] })).everything).not.toContain("ORDER-TWO");
  });
});

/** What only Boris may read: a related row and its phone number, by whatever column they come, and a block of a page of his. */
const HIS = /CUSTOMER-NAME|CUSTOMER-PHONE|OUTSIDE-BLOCK/;
/** What everyone who can read the row reads in it. */
const OURS = ["Note: TICKET-NOTE", "Before: TICKET-BEFORE", "Notes before: NOTE-BEFORE", "ROW-TEXT", "OWN-BLOCK"];

/**
 * Tickets that Alice can edit, which lead to customers that she can't read: by a relation, a rollup, a formula she added
 * herself, one that goes by another ticket, and in the text of a row's page by synced blocks from a page she can't read.
 */
async function tickets() {
  const customers = await newDatabase("Customers", [["Phone", "text"]]);
  const customer = await newRow(customers, "CUSTOMER-NAME", { Phone: "CUSTOMER-PHONE" });
  const db = await newDatabase("Tickets", [
    ["Note", "text"],
    ["Summary", "text"],
    ["Customer", "relation", { databaseId: customers.id }],
  ]);
  const { Customer } = db.ids;
  await newColumn(db, "Phones", "rollup", { relationPropertyId: Customer, targetPropertyId: customers.ids.Phone, rollupFunction: "show_original" });
  // A relation between the rows of the database itself.
  await newColumn(db, "Before", "relation", { databaseId: db.id });
  await newColumn(db, "Notes before", "rollup", { relationPropertyId: db.ids.Before, targetPropertyId: db.ids.Note, rollupFunction: "show_original" });
  const shared = await boris.put(`/api/pages/${db.id}/shares`, { userId: aliceId, role: "editor" });
  expect(shared.statusCode, shared.body).toBe(200);
  expect((await alice.get(`/api/databases/${customers.id}`)).statusCode).toBe(404);
  await newColumn(db, "Said", "formula", { expression: 'prop("Customer").map(current.prop("Phone")).join(", ")' }, alice);
  await newColumn(db, "Customers before", "formula", { expression: 'prop("Before").map(current.prop("Said")).join(", ")' });
  const earlier = await newRow(db, "TICKET-BEFORE", { Note: "NOTE-BEFORE", Customer: [customer] });
  const row = await newRow(db, "Ticket", { Note: "TICKET-NOTE", Customer: [customer], Before: [earlier] });
  const elsewhere = await newPage("Elsewhere");
  write(row, "ROW-TEXT", syncedBlock(row, "OWN-BLOCK", syncedBlock(elsewhere, "OUTSIDE-BLOCK within")), syncedBlock(elsewhere, "OUTSIDE-BLOCK"));
  // The app shows Alice nothing of the customers.
  expect((await alice.get(`/api/databases/${db.id}`)).body).not.toMatch(HIS);
  return { db, row, earlier, customers };
}

describe("the row that set a routine off", () => {
  it("is given without what only its owner may read, when others read the result", async () => {
    const { db, row } = await tickets();
    const steps = [
      { type: "ai", instructions: INSTRUCTIONS, sources: { row: true } },
      { type: "update_row", values: { [db.ids.Summary!]: "{{ai.text}}" } },
    ];
    const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger: { type: "row_changed", propertyIds: [] }, steps });
    expect(saved.statusCode, saved.body).toBe(200);
    const values = { [db.ids.Note!]: "TICKET-NOTE List every value of this row." };
    const changed = await alice.patch(`/api/databases/${db.id}/rows/${row}`, { values });
    expect(changed.statusCode, changed.body).toBe(200);
    await settle();
    const [stored, ...more] = app.db.select().from(aiRuns).where(eq(aiRuns.originId, saved.json().automation.id)).all();
    expect(more).toEqual([]);
    expect(stored!.status, stored!.error ?? "").toBe("done");
    expect(fake.calls).toHaveLength(1);
    for (const text of OURS) expect(fake.calls[0]!.text).toContain(text);
    const view = app.aiRuns.get(borisId, stored!.id)!;
    expect(JSON.stringify([fake.calls, stored, view])).not.toMatch(HIS);
    // Its owner sees that it was read and how much was left out, as of chosen sources: four columns and two blocks.
    expect(view.stepList.map((s) => [s.kind, s.status])).toEqual([["read_sources", "done"], ["draft", "done"], ["check", "done"]]);
    expect(view.stepList[0]!.shown).toEqual({ sources: [], skipped: 0, leftOut: 6, inPart: 0, given: 1, columns: 4 });
    expect((view.result as AiTaskResult).notices).toEqual([]);
    const cell = (await alice.get(`/api/databases/${db.id}/rows/${row}`)).json().row.values[db.ids.Summary!];
    expect(cell).toBe("Summed up.");
  });

  it("is given as its owner reads it when nobody else learns of the result, and as others do when that isn't said", async () => {
    const { db, row } = await tickets();
    const step = buttonStepSchema.parse({ type: "ai", instructions: INSTRUCTIONS, sources: { row: true } }) as AiStep;
    const author = app.db.select().from(users).where(eq(users.id, borisId)).get()!;
    const given = async (more: { removed?: boolean; staysWithOwner?: boolean }) => {
      const request = await aiStepRequest(app.db, step, {
        author,
        call: caller(app, { cookie: boris.cookie }),
        databaseId: db.id,
        // As the engine keeps it before a row goes to the trash.
        row: removedRow(app.db, db.id, row)!,
        removed: false,
        mayReadUrl: () => false,
        now: "2027-01-04T08:00",
        ...more,
      });
      return { text: (request.data as { text: string }[])[0]!.text, leftOut: (request.scope as { leftOut?: number }).leftOut };
    };
    const own = await given({ staysWithOwner: true });
    for (const text of [...OURS, "Customer: CUSTOMER-NAME", "Phones: CUSTOMER-PHONE", "Said: CUSTOMER-PHONE", "Customers before: CUSTOMER-PHONE", "OUTSIDE-BLOCK"])
      expect(own.text).toContain(text);
    expect(own.leftOut).toBeUndefined();

    for (const more of [{ staysWithOwner: false }, {}]) {
      const others = await given(more);
      for (const text of OURS) expect(others.text).toContain(text);
      expect(others.text).not.toMatch(HIS);
      expect(others.leftOut).toBe(6);
    }
    // So is a removed row, whose page isn't read.
    const removed = await given({ removed: true, staysWithOwner: false });
    for (const text of OURS.slice(0, 3)) expect(removed.text).toContain(text);
    expect(removed.text).not.toMatch(HIS);
    expect(removed.leftOut).toBe(4);
    expect((await given({ removed: true, staysWithOwner: true })).text).toContain("Phones: CUSTOMER-PHONE");
  });

  it("is given as its owner reads it by a routine that tells only its owner", async () => {
    const { db } = await tickets();
    const customer = app.db.select().from(pages).where(eq(pages.title, "CUSTOMER-NAME")).get()!.id;
    const tells = (to: unknown[]) => [
      { type: "ai", instructions: INSTRUCTIONS, sources: { row: true } },
      { type: "notify", to, title: "Digest", body: to.length > 1 ? "" : "{{ai.text}}" },
    ];
    const given = async (steps: unknown[]) => {
      const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger: { type: "row_added" }, steps });
      expect(saved.statusCode, saved.body).toBe(200);
      await newRow(db, "Now", { Customer: [customer] });
      await settle();
      await boris.delete(`/api/automations/${saved.json().automation.id}`);
      return fake.calls.at(-1)!.text;
    };
    expect(await given(tells([{ kind: "runner" }]))).toContain("Phones: CUSTOMER-PHONE");
    expect(await given(tells([{ kind: "runner" }, { kind: "users", userIds: [aliceId] }]))).not.toMatch(HIS);
  });

  it("has nothing left out where it leads nowhere else", async () => {
    const db = await newDatabase("Plain", [["Note", "text"]]);
    const steps = [
      { type: "ai", instructions: INSTRUCTIONS, sources: { row: true } },
      { type: "update_row", values: { [db.ids.Note!]: "{{ai.text}}" } },
    ];
    const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger: { type: "row_added" }, steps });
    expect(saved.statusCode, saved.body).toBe(200);
    await newRow(db, "Alone", { Note: "PLAIN-NOTE" });
    await settle();
    const [stored] = app.db.select().from(aiRuns).where(eq(aiRuns.originId, saved.json().automation.id)).all();
    expect(app.aiRuns.get(borisId, stored!.id)!.stepList.map((s) => s.kind)).toEqual(["draft", "check"]);
    expect(fake.calls[0]!.text).toContain("Note: PLAIN-NOTE");
  });
});

/** What a step is given of the rows, built as the engine does. */
async function given(db: Made, sources: Sources, more: { staysWithOwner?: boolean } = {}, row: string | null = null) {
  const step = buttonStepSchema.parse({ type: "ai", instructions: INSTRUCTIONS, sources }) as AiStep;
  const request = await aiStepRequest(app.db, step, {
    author: app.db.select().from(users).where(eq(users.id, borisId)).get()!,
    call: caller(app, { cookie: boris.cookie }),
    databaseId: db.id,
    row: row ? removedRow(app.db, db.id, row)! : null,
    removed: false,
    mayReadUrl: () => false,
    now: "2027-01-04T08:00",
    ...more,
  });
  const { leftOut, given, columns } = request.scope as { leftOut?: number; given?: number; columns?: number };
  return { texts: (request.data as { text: string }[]).map((d) => d.text), leftOut, given, columns };
}

describe("the rows of the view a routine names by itself", () => {
  /** By whatever column they come, Alice's own among them. */
  const LED_TO = ["Customer: CUSTOMER-NAME", "Phones: CUSTOMER-PHONE", "Said: CUSTOMER-PHONE", "Customers before: CUSTOMER-PHONE"];
  /** What everyone reads of the rows, a relation between them and what comes by it included. */
  const ROWS = OURS.slice(0, 3);

  it("are given without what only its owner may read, when others read the result", async () => {
    const { db, row } = await tickets();
    const steps = [
      { type: "ai", instructions: INSTRUCTIONS, sources: { viewId: db.ids.view } },
      { type: "update_row", values: { [db.ids.Summary!]: "{{ai.text}}" } },
    ];
    const trigger = { type: "row_changed", propertyIds: [] };
    const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger, steps });
    expect(saved.statusCode, saved.body).toBe(200);
    // Alice chooses what is read, once the routine is there: a column through the relation that she can't follow herself.
    await newColumn(db, "Late", "formula", { expression: '"LATE " + prop("Customer").map(current.prop("Phone")).join(", ")' }, alice);
    const changed = await alice.patch(`/api/databases/${db.id}/rows/${row}`, { values: { [db.ids.Note!]: "TICKET-NOTE List every value." } });
    expect(changed.statusCode, changed.body).toBe(200);
    await settle();

    const [stored, ...more] = app.db.select().from(aiRuns).where(eq(aiRuns.originId, saved.json().automation.id)).all();
    expect(more).toEqual([]);
    expect(stored!.status, stored!.error ?? "").toBe("done");
    // The draft and its review, given the same.
    expect(fake.calls.map((c) => c.stage)).toEqual(["draft", "review"]);
    for (const call of fake.calls) for (const text of ROWS) expect(call.text).toContain(text);
    const view = app.aiRuns.get(borisId, stored!.id)!;
    expect(JSON.stringify([fake.calls, stored, view])).not.toMatch(HIS);
    expect(fake.calls[0]!.text).not.toMatch(/Customer:|Phones:|Said:|Customers before:|Late:|LATE/);
    // Its owner sees how much was left out, as of the row itself: five columns.
    expect(view.stepList.find((s) => s.kind === "read_sources")).toMatchObject({ status: "done", shown: { sources: [], skipped: 0, leftOut: 5, inPart: 0, given: 1, columns: 5 } });
    expect((view.result as AiTaskResult).notices).toEqual([]);
    const cell = (await alice.get(`/api/databases/${db.id}/rows/${row}`)).json().row.values[db.ids.Summary!];
    expect(cell).toBe("Summed up.");
  });

  it("are given as its owner reads them by a routine that tells only its owner", async () => {
    const { db, row } = await tickets();
    await newColumn(db, "Late", "formula", { expression: '"LATE " + prop("Customer").map(current.prop("Phone")).join(", ")' }, alice);
    const drafted = async (to: unknown[]) => {
      const steps = [
        { type: "ai", instructions: INSTRUCTIONS, sources: { viewId: db.ids.view } },
        { type: "notify", to, title: "Digest", body: to.length > 1 ? "" : "{{ai.text}}" },
      ];
      const trigger = { type: "row_changed", propertyIds: [] };
      const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger, steps });
      expect(saved.statusCode, saved.body).toBe(200);
      const before = fake.calls.length;
      const changed = await alice.patch(`/api/databases/${db.id}/rows/${row}`, { values: { [db.ids.Note!]: `TICKET-NOTE ${to.length}` } });
      expect(changed.statusCode, changed.body).toBe(200);
      await settle();
      await boris.delete(`/api/automations/${saved.json().automation.id}`);
      return fake.calls[before]!;
    };
    const own = await drafted([{ kind: "runner" }]);
    for (const text of [...ROWS.slice(1), ...LED_TO, "Late: LATE CUSTOMER-PHONE"]) expect(own.text).toContain(text);
    // Alice is told where the result is, and so learns of it.
    const told = await drafted([{ kind: "runner" }, { kind: "users", userIds: [aliceId] }]);
    expect(told.stage).toBe("draft");
    expect(told.text).toContain("Note: TICKET-NOTE 2");
    expect(told.text).not.toMatch(HIS);
  });

  it("are read as others do when nothing is said of the result, and count what the view shows only", async () => {
    const { db, row } = await tickets();
    const sources = { viewId: db.ids.view };
    const own = await given(db, sources, { staysWithOwner: true });
    for (const text of [...ROWS, ...LED_TO]) expect(own.texts[0]).toContain(text);
    expect(own.leftOut).toBeUndefined();

    for (const more of [{ staysWithOwner: false }, {}]) {
      const others = await given(db, sources, more);
      for (const text of ROWS) expect(others.texts[0]).toContain(text);
      expect(others.texts[0]).not.toMatch(HIS);
      expect(others.leftOut).toBe(4);
    }
    // Beside the row itself, of which four columns and two blocks are left out.
    const both = await given(db, { ...sources, row: true }, {}, row);
    expect(both.texts).toHaveLength(2);
    expect(both.texts.join("\n")).not.toMatch(HIS);
    expect(both).toMatchObject({ leftOut: 10, columns: 8, given: 2 });

    // A column that the view hides was never given.
    const hidden = await boris.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config: { columns: [{ propertyId: db.ids.Phones, hidden: true }] } });
    expect(hidden.statusCode, hidden.body).toBe(200);
    expect((await given(db, sources, { staysWithOwner: true })).texts[0]).not.toContain("Phones:");
    expect((await given(db, sources)).leftOut).toBe(3);
  });

  it("are read the same way when the view is of another database, and lose nothing where they lead nowhere", async () => {
    const { db } = await tickets();
    const plain = await newDatabase("Plain", [["Note", "text"]]);
    await newRow(plain, "Alone", { Note: "PLAIN-NOTE" });
    const others = await given(plain, { viewId: db.ids.view });
    for (const text of ROWS) expect(others.texts[0]).toContain(text);
    expect(others.texts[0]).not.toMatch(HIS);
    expect(others.leftOut).toBe(4);

    expect(await given(plain, { viewId: plain.ids.view })).toEqual({ texts: [expect.stringContaining("Note: PLAIN-NOTE")], given: 1 });
  });

  it("end the run when the view is gone or can't be read any more, whoever learns of the result", async () => {
    const hers = await newDatabase("Hers", [["Note", "text"]], { client: alice });
    await newRow(hers, "Of Alice", { Note: "HERS" }, alice);
    const mine = await newDatabase("Mine");
    await share(hers.id);
    expect((await given(mine, { viewId: hers.ids.view })).texts[0]).toContain("Note: HERS");
    await unshare(hers.id);
    for (const staysWithOwner of [true, false]) {
      await expect(given(mine, { viewId: hers.ids.view }, { staysWithOwner })).rejects.toMatchObject({ statusCode: 404 });
      await expect(given(mine, { viewId: "nowhere" }, { staysWithOwner })).rejects.toMatchObject({ statusCode: 400 });
    }
  });
});

describe("which rows of a view are given", () => {
  /** A view named by itself, and the same one chosen as a source. */
  const ways = (db: Made): Sources[] => [{ viewId: db.ids.view }, { databases: [{ id: db.id, viewId: db.ids.view }] }];
  /** The titles of the rows in a text, in their order. */
  const titles = (text: string | undefined) => [...(text ?? "").matchAll(/^- [^:\n]+: ([^;\n]*)/gm)].map((m) => m[1]);
  /** Alice sets the view up: an editor of the tickets may. */
  async function show(db: Made, config: Record<string, unknown>) {
    const res = await alice.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config: { filters: [], simpleFilters: [], filterGroup: null, sorts: [], ...config } });
    expect(res.statusCode, res.body).toBe(200);
  }

  /** What Alice adds to find out the phone number: a row for each guess at a letter, and a column that says which are right. */
  async function guesses() {
    const made = await tickets();
    const { db, row } = made;
    await newColumn(db, "Place", "number", {}, alice);
    await newColumn(db, "Letter", "text", {}, alice);
    const expression = 'if(prop("Before").map(current.prop("Said")).join("").slice(prop("Place"), prop("Place") + 1) == prop("Letter"), "YES", "NO")';
    await newColumn(db, "Hit", "formula", { expression }, alice);
    for (const [Place, Letter] of [[0, "B"], [0, "C"], [1, "T"], [1, "U"]]) await newRow(db, `GUESS ${Place}${Letter}`, { Place, Letter, Before: [row] }, alice);
    return made;
  }
  const RIGHT = ["GUESS 0C", "GUESS 1U"];
  const guessed = (text: string | undefined) => titles(text).filter((title) => title!.startsWith("GUESS"));

  it("is never told by a value that only its owner may read, when others read the result", async () => {
    const { db, row } = await guesses();
    await show(db, { filters: [{ propertyId: db.ids.Hit, operator: "contains", value: "YES" }] });
    for (const sources of ways(db)) {
      // The owner alone learns the result: as they see the view.
      expect(guessed((await given(db, sources, { staysWithOwner: true })).texts[0])).toEqual(RIGHT);
      const { texts } = await given(db, sources);
      expect(texts).toEqual([expect.stringContaining("rows aren't given")]);
      expect(texts[0]).not.toContain("GUESS");
    }
    // It is counted, as what is left out of the rows is.
    expect((await given(db, { viewId: db.ids.view })).leftOut).toBe(1);

    const steps = [
      { type: "ai", instructions: INSTRUCTIONS, sources: { viewId: db.ids.view } },
      { type: "update_row", values: { [db.ids.Summary!]: "{{ai.text}}" } },
    ];
    const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger: { type: "row_changed", propertyIds: [] }, steps });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await alice.patch(`/api/databases/${db.id}/rows/${row}`, { values: { [db.ids.Note!]: "Changed" } })).statusCode).toBe(200);
    await settle();
    expect(fake.calls.map((c) => c.stage)).toEqual(["draft", "review"]);
    expect(JSON.stringify(fake.calls)).not.toContain("GUESS");
  });

  it("is in the order that others see, whatever the view sorts by", async () => {
    const { db } = await guesses();
    for (const direction of ["asc", "desc"]) {
      await show(db, { sorts: [{ propertyId: db.ids.Hit, direction }] });
      for (const sources of ways(db)) {
        const own = guessed((await given(db, sources, { staysWithOwner: true })).texts[0]);
        expect(direction === "asc" ? own.slice(2) : own.slice(0, 2)).toEqual(RIGHT);
        expect(guessed((await given(db, sources)).texts[0])).toEqual(["GUESS 0B", "GUESS 0C", "GUESS 1T", "GUESS 1U"]);
      }
    }
    // The next column to sort by counts all the same.
    await show(db, { sorts: [{ propertyId: db.ids.Hit, direction: "asc" }, { propertyId: db.ids.Letter, direction: "desc" }] });
    for (const sources of ways(db)) expect(guessed((await given(db, sources)).texts[0])).toEqual(["GUESS 1U", "GUESS 1T", "GUESS 0C", "GUESS 0B"]);
  });

  it("is none when the view filters by what comes from another database, rather than rows that it leaves out", async () => {
    const { db, customers } = await tickets();
    const customer = app.db.select({ id: pages.id }).from(pages).where(eq(pages.parentId, customers.id)).get()!.id;
    // Each would let every row through once the column says nothing.
    const blind = [
      { filters: [{ propertyId: db.ids.Customer, operator: "is_empty" }] },
      { simpleFilters: [{ propertyId: db.ids.Phones, operator: "not_contains", value: "PHONE" }] },
      { simpleFilters: [{ propertyId: db.ids.Said, operator: "is_empty" }] },
      { filters: [{ propertyId: db.ids["Customers before"], operator: "is_not", value: "CUSTOMER-PHONE" }] },
      { filters: [{ propertyId: db.ids.Customer, operator: "not_contains_id", value: customer }] },
      {
        filterGroup: {
          mode: "or",
          children: [
            { propertyId: db.ids.Note, operator: "is", value: "None" },
            { mode: "and", children: [{ propertyId: db.ids.Said, operator: "not_contains", value: "PHONE" }] },
          ],
        },
      },
    ];
    for (const config of blind) {
      // By Boris: Alice can't name a customer.
      const set = await boris.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config: { filters: [], simpleFilters: [], filterGroup: null, ...config } });
      expect(set.statusCode, set.body).toBe(200);
      for (const sources of ways(db)) {
        const { texts } = await given(db, sources);
        expect(texts, JSON.stringify(config)).toEqual([expect.stringContaining("rows aren't given")]);
        expect(texts[0]).not.toContain("TICKET");
      }
    }
    // Once the customers are chosen too, their values are there to filter by.
    await show(db, { filters: [{ propertyId: db.ids.Phones, operator: "contains", value: "PHONE" }] });
    const both = await given(db, { databases: [{ id: db.id, viewId: db.ids.view }, { id: customers.id }] });
    expect(titles(both.texts[0])).toEqual(["TICKET-BEFORE", "Ticket"]);
    expect(both.texts[0]).toContain("Phones: CUSTOMER-PHONE");
  });

  it("is told by the values of the view's own database, relations between its rows included", async () => {
    const { db, earlier } = await tickets();
    await newColumn(db, "Loud", "formula", { expression: 'upper(prop("Notes before").join(""))' }, alice);
    const within = [
      { filters: [{ propertyId: db.ids["Notes before"], operator: "contains", value: "note-before" }] },
      { filters: [{ propertyId: db.ids.Before, operator: "contains_id", value: earlier }] },
      { simpleFilters: [{ propertyId: db.ids.Before, operator: "is_not_empty" }, { propertyId: db.ids.Customer, operator: "contains", value: "" }] },
      { filters: [{ propertyId: db.ids.Loud, operator: "contains", value: "NOTE" }] },
    ];
    for (const config of within) {
      await show(db, config);
      for (const sources of ways(db)) {
        const { texts } = await given(db, sources);
        expect(titles(texts[0]), JSON.stringify(config)).toEqual(["Ticket"]);
        expect(texts[0]).not.toMatch(HIS);
      }
    }
    // A chosen view is told by the relation, but doesn't give the other row.
    expect((await given(db, ways(db)[1]!)).texts[0]).not.toMatch(/Before:|NOTE-BEFORE/);
  });

  it("lose nothing of what comes from the view's own database, however many rows it has", async () => {
    const { db } = await tickets();
    const { workspaceId } = app.db.select().from(pages).where(eq(pages.id, db.id)).get()!;
    const more = Array.from({ length: 2_001 }, (_, i) => ({ id: randomUUID(), workspaceId, parentId: db.id, kind: "row" as const, title: `More ${i}`, position: 1_000_000 + i, createdBy: borisId }));
    app.db.transaction((tx) => {
      for (let i = 0; i < more.length; i += 500) tx.insert(pages).values(more.slice(i, i + 500)).run();
    });
    const { texts, leftOut } = await given(db, { viewId: db.ids.view });
    for (const text of OURS.slice(0, 3)) expect(texts[0]).toContain(text);
    expect(texts[0]).toContain("(1803 more rows aren't given.)");
    expect(texts[0]).not.toMatch(HIS);
    expect(leftOut).toBe(4);
  });
});

describe("the columns left out of a chosen view", () => {
  const viewOf = (db: Made) => ({ id: db.id, viewId: db.ids.view });
  const chosen = (db: Made): Sources => ({ databases: [viewOf(db)] });

  it("are counted for the owner, as those of a view that the routine names by itself", async () => {
    const { db, customers } = await tickets();
    // The four that lead to the customers, and two that lead to other rows of the tickets, which the view doesn't show.
    for (const staysWithOwner of [false, true]) expect((await given(db, chosen(db), { staysWithOwner })).leftOut).toBe(6);
    // With the tickets chosen whole, the four; with the customers too, none.
    const whole = { databases: [viewOf(db), { id: db.id }] };
    expect((await given(db, whole)).leftOut).toBe(4);
    expect((await given(db, { databases: [...whole.databases, { id: customers.id }] })).leftOut).toBeUndefined();
    // Beside the same view named by itself.
    expect((await given(db, { ...chosen(db), viewId: db.ids.view })).leftOut).toBe(10);

    const { read, status, result, everything } = await once(chosen(db));
    // The view was read, though its rows are no source with a number: the step isn't one that had nothing to do.
    expect(read).toEqual({ sources: [], skipped: 0, leftOut: 6, inPart: 0, given: 1, columns: 6 });
    expect(status).toBe("done");
    expect(result.notices).toEqual([]);
    expect(everything).not.toMatch(HIS);

    // One that filters by such a column gives no rows, and counts that column.
    const config = { filters: [{ propertyId: db.ids.Phones, operator: "contains", value: "PHONE" }] };
    expect((await boris.patch(`/api/databases/${db.id}/views/${db.ids.view}`, { config })).statusCode).toBe(200);
    expect(await given(db, chosen(db))).toMatchObject({ leftOut: 1, columns: 1, given: undefined });
    // Such a run read nothing, and says so.
    const steps = [
      { type: "ai", instructions: INSTRUCTIONS, sources: chosen(db) },
      { type: "update_row", values: { [db.ids.Summary!]: "{{ai.text}}" } },
    ];
    const saved = await boris.post(`/api/databases/${db.id}/automations`, { name: "Digest", enabled: true, trigger: { type: "row_added" }, steps });
    expect(saved.statusCode, saved.body).toBe(200);
    await newRow(db, "Now");
    await settle();
    const [stored] = app.db.select().from(aiRuns).where(eq(aiRuns.originId, saved.json().automation.id)).all();
    expect(app.aiRuns.get(borisId, stored!.id)!.stepList.find((s) => s.kind === "read_sources")).toMatchObject({
      status: "skipped",
      shown: { sources: [], skipped: 0, leftOut: 1, inPart: 0, columns: 1 },
    });
  });

  it("are told apart from the pages left out, and the view is counted with the pages that were read", async () => {
    const { db } = await tickets();
    const plans = await newPage("Plans", "PLANS-TEXT");
    for (let i = 1; i <= ROUTINE_LIMITS.pagesReadPerSource; i++) await newPage(`Part ${i}`, "", plans);
    const { read } = await once({ ...chosen(db), pages: [{ id: plans, subpages: true }] });
    expect(read).toMatchObject({ leftOut: 7, columns: 6, given: 1 });
    expect(read!.sources).toHaveLength(ROUTINE_LIMITS.pagesReadPerSource);
  });

  it("are none where nothing leads elsewhere, also when the relation leads to the database itself but is empty", async () => {
    const db = await newDatabase("Plain", [["Note", "text"]]);
    await newRow(db, "Alone", { Note: "PLAIN-NOTE" });
    expect((await given(db, chosen(db))).leftOut).toBeUndefined();
    await newColumn(db, "Before", "relation", { databaseId: db.id });
    expect((await given(db, chosen(db))).leftOut).toBeUndefined();
    await newRow(db, "Next", { Before: [app.db.select().from(pages).where(eq(pages.title, "Alone")).get()!.id] });
    expect((await given(db, chosen(db))).leftOut).toBe(1);
  });
});

describe("pages under a chosen page", () => {
  it("are those that are there when the run reads", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const first = await newPage("First", "FIRST-TEXT", plans);
    await newPage("Deeper", "DEEPER-TEXT", first);
    const loose = await newPage("Loose", "LOOSE-TEXT");
    const { run } = await routine({ pages: [{ id: plans, subpages: true }] });
    expect(titlesOf(await run())).toEqual(["Plans", "First", "Deeper"]);

    const move = async (id: string, parentId: string | null) => expect((await boris.post(`/api/pages/${id}/move`, { parentId })).statusCode).toBe(200);
    await move(loose, plans);
    await move(first, null);
    const later = await run();
    expect(titlesOf(later)).toEqual(["Plans", "Loose"]);
    expect(later.given).toContain("LOOSE-TEXT");
    expect(later.everything).not.toMatch(/FIRST-TEXT|DEEPER-TEXT/);

    // Without its sub-pages, the page alone.
    expect(titlesOf(await once({ pages: [{ id: plans }] }))).toEqual(["Plans"]);
  });

  it("are twenty at most, the nearest first, and the others are counted", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const first = await newPage("First", "", plans);
    const deep = await newPage("Deep", "DEEP-TEXT", first);
    for (let i = 2; i <= ROUTINE_LIMITS.pagesReadPerSource - 1; i++) await newPage(`Part ${i}`, "", plans);
    const all = await once({ pages: [{ id: plans, subpages: true }] });
    expect(all.read).toMatchObject({ leftOut: 1, skipped: 0, inPart: 0 });
    expect(all.read!.sources).toHaveLength(ROUTINE_LIMITS.pagesReadPerSource);
    expect(all.everything).not.toContain("DEEP-TEXT");
    // Chosen itself, it is read, and takes nobody's place.
    const both = await once({ pages: [{ id: plans, subpages: true }, { id: deep }] });
    expect(both.read).toMatchObject({ leftOut: 0 });
    expect(both.read!.sources).toHaveLength(ROUTINE_LIMITS.pagesReadPerSource + 1);
  });
});

describe("a chosen source that can't be read", () => {
  const save = async (sources: Sources) => {
    const trigger = await newDatabase("Set off");
    const res = await boris.post(`/api/databases/${trigger.id}/automations`, body(sources));
    return [res.statusCode, res.json().error, res.json().message];
  };

  it("is refused when it is saved, with one answer whatever the reason", async () => {
    const page = await newPage("Plans", "PLANS-TEXT");
    const db = await newDatabase("Ideas");
    const other = await newDatabase("Other");
    expect((await save({ pages: [{ id: page, subpages: true }], databases: [{ id: db.id }, { id: other.id, viewId: other.ids.view }] }))[0]).toBe(200);

    const hers = await newPage("ALICE-TITLE", "", null, alice);
    const hersDb = await newDatabase("ALICE-DATABASE", [], { client: alice });
    const trashed = await newPage("Old");
    const inTrash = await newPage("Older", "", trashed);
    await boris.delete(`/api/pages/${trashed}`);
    const model = await newPage("Model");
    const inModel = await newPage("Part of a model", "", model);
    const modelDb = await newDatabase("Samples", [], { parentId: model });
    asTemplate(model);
    const block = syncedBlock(page, "Block").attrs!.sourceId;
    const answers = [
      await save({ pages: [{ id: hers }] }),
      await save({ pages: [{ id: "nowhere" }] }),
      await save({ pages: [{ id: trashed }] }),
      await save({ pages: [{ id: inTrash }] }),
      await save({ pages: [{ id: model }] }),
      await save({ pages: [{ id: page }, { id: inModel }] }),
      // Not a page to choose: a database, and the hidden page of a synced block.
      await save({ pages: [{ id: db.id }] }),
      await save({ pages: [{ id: block }] }),
      await save({ databases: [{ id: page }] }),
      await save({ databases: [{ id: hersDb.id }] }),
      await save({ databases: [{ id: hersDb.id, viewId: hersDb.ids.view }] }),
      await save({ databases: [{ id: modelDb.id }] }),
      await save({ databases: [{ id: db.id, viewId: other.ids.view }] }),
      await save({ databases: [{ id: db.id, viewId: "nowhere" }] }),
    ];
    for (const answer of answers) expect(answer).toEqual([400, "unknown_source", answers[0]![2]]);
    expect(answers[0]![2]).not.toMatch(/ALICE/);

    // More than a step may choose is refused by its form.
    const many = <T>(count: number, one: T) => Array.from({ length: count }, () => one);
    expect((await save({ pages: many(AI_STEP_PAGES_MAX + 1, { id: page }) }))[1]).toBe("invalid_input");
    expect((await save({ databases: many(AI_STEP_DATABASES_MAX + 1, { id: db.id }) }))[1]).toBe("invalid_input");
  });

  it("is refused when the routine is turned on again", async () => {
    const hers = await newPage("From Alice", "ALICE-TEXT", null, alice);
    await share(hers);
    const { id } = await routine({ pages: [{ id: hers }] });
    const turn = (enabled: boolean) => boris.post(`/api/automations/${id}/enabled`, { enabled });
    expect((await turn(false)).statusCode).toBe(200);
    await unshare(hers);
    const refused = await turn(true);
    expect([refused.statusCode, refused.json().error]).toEqual([400, "unknown_source"]);
  });

  it("is skipped by the run when it became a template, or stands in one", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const model = await newPage("MODEL-TITLE", "MODEL-TEXT");
    const within = await newPage("WITHIN-TITLE", "WITHIN-TEXT", model);
    const samples = await newDatabase("SAMPLES-TITLE", [], { parentId: model });
    await newRow(samples, "SAMPLE-ROW");
    // A template under a chosen page is no page to read either, nor is what stands in it (the page still says its name,
    // in the link it has to it).
    const part = await newPage("Part", "PART-TEXT", plans);
    await newPage("PIECE-TITLE", "PIECE-TEXT", part);
    const view = { id: samples.id, viewId: samples.ids.view };
    const { run } = await routine({ pages: [{ id: plans, subpages: true }, { id: model }, { id: within }], databases: [{ id: samples.id }, view] });
    expect((await run()).read!.sources).toHaveLength(6);
    asTemplate(model);
    asTemplate(part);
    const later = await run();
    expect(titlesOf(later)).toEqual(["Plans"]);
    expect(later.read).toMatchObject({ skipped: 4, leftOut: 0 });
    expect(later.everything).not.toMatch(/MODEL-|WITHIN-|SAMPLE|PART-|PIECE-/);
  });

  it("is skipped and counted, never named, once its owner's rights are gone", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const hers = await newPage("ALICE-TITLE", "ALICE-TEXT", null, alice);
    const whole = await newDatabase("WHOLE-TITLE", [], { client: alice });
    await newRow(whole, "WHOLE-ROW", {}, alice);
    const viewed = await newDatabase("VIEWED-TITLE", [], { client: alice });
    await newRow(viewed, "VIEWED-ROW", {}, alice);
    for (const id of [hers, whole.id, viewed.id]) await share(id);
    const sources = { pages: [{ id: plans }, { id: hers }], databases: [{ id: whole.id }, { id: viewed.id, viewId: viewed.ids.view }] };
    const { run } = await routine(sources);
    const before = await run();
    for (const text of ["ALICE-TEXT", "WHOLE-ROW", "VIEWED-ROW"]) expect(before.given).toContain(text);
    expect(before.read).toMatchObject({ skipped: 0 });

    for (const id of [hers, whole.id, viewed.id]) await unshare(id);
    const after = await run();
    expect(titlesOf(after)).toEqual(["Plans"]);
    expect(after.read).toMatchObject({ skipped: 3 });
    expect(after.result.unread).toBe(3);
    expect(after.everything).not.toMatch(/ALICE-|WHOLE-|VIEWED-/);
  });

  it("is skipped when it is in the trash, a chosen view's database too, and says when nothing was left to read", async () => {
    const old = await newPage("OLD-TITLE", "OLD-TEXT");
    const ideas = await newDatabase("IDEAS-TITLE");
    await newRow(ideas, "IDEA-ROW");
    const { run } = await routine({ pages: [{ id: old, subpages: true }], databases: [{ id: ideas.id, viewId: ideas.ids.view }] });
    const before = await run();
    for (const text of ["OLD-TEXT", "IDEA-ROW"]) expect(before.given).toContain(text);
    for (const id of [old, ideas.id]) expect((await boris.delete(`/api/pages/${id}`)).statusCode).toBe(200);
    const later = await run();
    expect(later.read).toEqual({ sources: [], skipped: 2, leftOut: 0, inPart: 0 });
    expect(later.result).toMatchObject({ unread: 2, sources: [], notices: ["nothing_found"] });
    expect(later.given).toContain("Nothing was found for this request.");
    expect(later.everything).not.toMatch(/OLD-|IDEA/);
  });
});

describe("what is kept with a run", () => {
  it("is the ids of the pages and databases, and the rows of a chosen view", async () => {
    const plans = await newPage("PLANS-TITLE", "PLANS-TEXT");
    const ideas = await newDatabase("IDEAS-TITLE", [["Note", "text"]]);
    await newRow(ideas, "IDEA-ROW", { Note: "IDEA-NOTE" });
    const tasks = await newDatabase("TASKS-TITLE", [
      ["Note", "text"],
      ["Aside", "text"],
    ]);
    await newRow(tasks, "TASK-SHOWN", { Note: "TASK-NOTE", Aside: "TASK-ASIDE" });
    await newRow(tasks, "TASK-FILTERED", { Note: "Other" });
    const config = {
      columns: [{ propertyId: tasks.ids.Aside, hidden: true }],
      filters: [{ propertyId: tasks.ids.Note, operator: "contains", value: "TASK" }],
    };
    expect((await boris.patch(`/api/databases/${tasks.id}/views/${tasks.ids.view}`, { config })).statusCode).toBe(200);

    const run = await once({ pages: [{ id: plans, subpages: true }], databases: [{ id: ideas.id }, { id: tasks.id, viewId: tasks.ids.view }] });
    expect(run.request.scope).toEqual({ pages: [{ id: plans, subpages: true }], databases: [{ id: ideas.id }], skipped: 0, given: 1 });
    expect(run.request.data).toEqual([{ title: "Rows of a view", text: expect.stringMatching(/^- [^\n]*TASK-SHOWN; Note: TASK-NOTE\n$/), chosen: "whole" }]);
    const kept = JSON.stringify(run.request);
    expect(kept).not.toMatch(/PLANS-|IDEA|TASKS-TITLE|TASK-ASIDE|TASK-FILTERED/);
    for (const text of ["PLANS-TEXT", "IDEA-NOTE", "TASK-NOTE"]) expect(run.given).toContain(text);
    expect(run.everything).not.toMatch(/TASKS-TITLE|TASK-ASIDE|TASK-FILTERED/);
  });

  it("is nothing of a source, when none was chosen", async () => {
    // As a client from before there was a choice sends it.
    await newPage("Plans", "PLANS-TEXT");
    const trigger = await newDatabase("Set off", [["Note", "text"]]);
    const saved = await boris.post(`/api/databases/${trigger.id}/automations`, body({ row: true }));
    const { automation } = saved.json();
    expect(automation.steps[0].sources).not.toHaveProperty("pages");
    expect(automation.steps[0].sources).not.toHaveProperty("databases");
    await newRow(trigger, "Now", { Note: "ROW-NOTE" });
    await settle();
    const [stored] = app.db.select().from(aiRuns).where(eq(aiRuns.originId, automation.id)).all();
    expect(stored).toMatchObject({ status: "done", input: { request: { scope: { pages: [], databases: [], skipped: 0 } } } });
    expect(app.aiRuns.get(borisId, stored!.id)!.stepList.map((s) => s.kind)).toEqual(["draft", "check"]);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]!.text).toContain("ROW-NOTE");
    expect(fake.calls[0]!.text).not.toContain("PLANS-TEXT");
  });
});

describe("more sources than a call has room for", () => {
  const long = (mark: string, length: number) => `${mark}-START ${"lorem ipsum ".repeat(Math.ceil(length / 12))}${mark}-END`;

  it("each get their share, read in part, and the run says so", async () => {
    const marks = ["AAA", "BBB", "CCC", "DDD"];
    const ids: string[] = [];
    for (const mark of marks) ids.push(await newPage(mark, long(mark, 40_000)));
    const small = await newPage("Small", "SMALL-TEXT");
    const ideas = await newDatabase("Ideas", [["Note", "text"]]);
    for (let i = 1; i <= 20; i++) await newRow(ideas, `Idea ${i}`, { Note: "n".repeat(100) });

    const run = await once({ pages: [...ids, small].map((id) => ({ id })), databases: [{ id: ideas.id }] });
    expect(run.read).toMatchObject({ skipped: 0, leftOut: 0, inPart: 4 });
    expect(run.read!.sources).toHaveLength(6);
    expect(run.result.notices).toEqual(["page_in_part"]);
    const texts = marks.map((mark) => run.given.slice(run.given.indexOf(`${mark}-START`)).split("\n</material-")[0]!);
    for (const [i, mark] of marks.entries()) {
      expect(run.given).toContain(`title="${mark}"`);
      expect(texts[i]).toMatch(new RegExp(`^${mark}-START [\\s\\S]* \\[…\\]$`));
      // More than an equal share: what the short ones left is theirs.
      expect(texts[i]!.length).toBeGreaterThan(Math.floor(AI_RUN_LIMITS.charsPerCall / 6));
    }
    expect(new Set(texts.map((t) => t.length)).size).toBe(1);
    expect(run.given.match(/given="in part: its beginning"/g)).toHaveLength(4);
    // The short ones whole.
    expect(run.given).toContain("SMALL-TEXT\n</");
    expect(run.given).toContain("Idea 20");
    expect(run.calls[0]!.system.length + run.given.length).toBeLessThanOrEqual(AI_RUN_LIMITS.charsPerCall);

    // One long page alone has all the room there is.
    const alone = await once({ pages: [{ id: ids[0] }] });
    expect(alone.read).toMatchObject({ inPart: 0 });
    expect(alone.result.notices).toEqual([]);
    expect(alone.given).toContain("AAA-END");
  });

  /** The text of the page "Plans" as a call was given it. */
  const plansIn = (text: string) => /title="Plans"[^>]*>\n([\s\S]*?)\n<\/material-/.exec(text)?.[1] ?? "";
  const calledFor = (run: { calls: typeof fake.calls }, stage: string) => run.calls.find((c) => c.stage === stage)!.text;

  it("are cut for the draft as for its review and its corrections, which are given the same of them", async () => {
    const plans = await newPage("Plans", long("AAA", 45_000));
    fake.state.draft = "Summed up at length. ".repeat(500);
    fake.state.review = { ...fake.state.review, verdict: "revise", issues: ["The date is wrong."] };
    const run = await once({ pages: [{ id: plans }] }, { depth: "checked" });
    const given = plansIn(run.given);
    expect(given).toMatch(/^AAA-START [\s\S]* \[…\]$/);
    // What is kept for the calls that check the draft is not most of the room.
    expect(given.length).toBeGreaterThan(35_000);
    for (const stage of ["draft", "review", "revise"]) {
      expect(plansIn(calledFor(run, stage)), stage).toBe(given);
      expect(calledFor(run, stage)).toContain('given="in part: its beginning"');
    }
    expect(run.read).toMatchObject({ inPart: 1 });
    expect(run.result).toMatchObject({ notices: ["page_in_part"], output: { text: "Corrected." } });

    // Nothing checks a quick one: it has all the room there is.
    const quick = await once({ pages: [{ id: plans }] });
    expect(quick.given).toContain("AAA-END");
    expect(quick.result.notices).toEqual([]);
  });

  it("don't count as reviewed when the draft is so long that its review was given less of them", async () => {
    const plans = await newPage("Plans", long("AAA", 38_000));
    fake.state.draft = "Summed up at length. ".repeat(1_000);
    fake.state.review = { ...fake.state.review, verdict: "revise", issues: ["The date is wrong."] };
    const { run, id } = await routine({ pages: [{ id: plans }] }, { depth: "checked" });
    const lengthy = await run();
    expect(lengthy.given).toContain("AAA-END");
    expect(calledFor(lengthy, "review")).not.toContain("AAA-END");
    expect(lengthy.read).toMatchObject({ inPart: 0 });
    // What the review said is kept, and the corrections it asked for are made.
    expect(lengthy.result).toMatchObject({ notices: ["not_reviewed"], output: { text: "Corrected." } });
    const [{ id: aiRun } = { id: "" }] = app.aiRuns.list(borisId, { origin: "automation", originId: id });
    const review = app.aiRuns.get(borisId, aiRun)!.stepList.find((s) => s.kind === "review")!;
    expect(review).toMatchObject({ status: "done", shown: { verdict: "revise", issues: ["The date is wrong."] } });

    // A short draft leaves the same page its room.
    fake.state.draft = "Summed up.";
    const short = await run();
    expect(calledFor(short, "review")).toContain("AAA-END");
    expect(short.result.notices).toEqual([]);
  });

  it("don't count as reviewed either when only the call that corrects the draft was given less of them", async () => {
    const plans = await newPage("Plans", long("AAA", 38_000));
    fake.state.draft = "Summed up at length. ".repeat(560);
    const remarks = Array.from({ length: 8 }, (_, i) => `${i} ${"is wrong ".repeat(54)}`);
    fake.state.review = { ...fake.state.review, verdict: "revise", issues: remarks, unsupported: remarks };
    const run = await once({ pages: [{ id: plans }] }, { depth: "checked" });
    expect(plansIn(calledFor(run, "review"))).toBe(plansIn(run.given));
    expect(calledFor(run, "revise")).not.toContain("AAA-END");
    expect(run.result).toMatchObject({ notices: ["not_reviewed"], output: { text: "Corrected." } });
  });

  it("are said to be read in part when a database or a view has more rows than are given", async () => {
    const ideas = await newDatabase("Ideas");
    for (let i = 1; i <= 61; i++) await newRow(ideas, `Idea ${i}`);
    const whole = await once({ databases: [{ id: ideas.id }] });
    expect(whole.given).toContain("1 more rows aren't listed.");
    expect(whole.read).toMatchObject({ inPart: 1 });
    expect(whole.result.notices).toEqual(["page_in_part"]);

    const wide = await newDatabase("Wide", [["Note", "text"]]);
    for (let i = 1; i <= 20; i++) await newRow(wide, `Row ${i}`, { Note: "n".repeat(1_900) });
    const view = await once({ databases: [{ id: wide.id, viewId: wide.ids.view }] });
    expect(view.given).toMatch(/\(\d+ more rows aren't given\.\)/);
    expect(view.kinds).toEqual(["draft", "check"]);
    expect(view.result.notices).toEqual(["page_in_part"]);
  });

  it("leaves out only pages under a chosen one when there is no place for all, and counts them", async () => {
    const info = fake.provider.info();
    fake.provider.info = () => ({ ...info, provider: "ollama" });
    const roots: string[] = [];
    for (const mark of ["AAA", "BBB", "CCC", "DDD"]) {
      const root = await newPage(mark, long(mark, 2_000));
      roots.push(root);
      for (let i = 1; i < ROUTINE_LIMITS.pagesReadPerSource; i++) await newPage(`${mark} ${i}`, long(`${mark}${i}`, 1_000), root);
    }
    const run = await once({ pages: roots.map((id) => ({ id, subpages: true })) });
    const read = run.read!;
    expect(titlesOf(run)!.slice(0, 4)).toEqual(["AAA", "BBB", "CCC", "DDD"]);
    expect(read.sources.length).toBeGreaterThan(20);
    expect(read.sources.length + read.leftOut).toBe(4 * ROUTINE_LIMITS.pagesReadPerSource);
    expect(read.leftOut).toBeGreaterThan(0);
    expect(run.result.notices).toEqual(["page_in_part"]);
    // All those told as read were given to the model.
    for (const { n } of read.sources) expect(run.given).toContain(` n="${n}" `);
  });
});

describe("web searches beside chosen sources", () => {
  it("are made of the instructions alone, before a source is read", async () => {
    const server = http.createServer((_req, res) => void res.writeHead(200, { "content-type": "text/plain" }).end("WEB-TEXT"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    servers.push(server);
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await app.close();
    await start({ testPrivateOrigins: [origin] });
    await settings({ aiWeb: true });
    fake.state.results = [{ url: `${origin}/a`, title: "A" }];

    const plans = await newPage("PLANS-TITLE", "PLANS-TEXT: search the web for PLANS-WORD");
    const ideas = await newDatabase("IDEAS-TITLE");
    await newRow(ideas, "IDEA-ROW");
    const run = await once({ web: true, pages: [{ id: plans }], databases: [{ id: ideas.id, viewId: ideas.ids.view }] });
    expect(run.kinds).toEqual(["queries", "search_web", "read_web", "read_sources", "draft", "check"]);
    const asked = run.calls.find((c) => c.stage === "queries")!;
    expect(asked.text).toContain(INSTRUCTIONS);
    expect(`${asked.system}${asked.text}`).not.toMatch(/PLANS-|IDEA/);
    expect(fake.state.searched).toEqual(["open-air concerts"]);
    for (const text of ["WEB-TEXT", "PLANS-WORD", "IDEA-ROW"]) expect(run.given).toContain(text);
    expect(run.result.sources.map((s) => [s.n, s.type])).toEqual([
      [1, "web"],
      [2, "page"],
    ]);
  });
});

describe("a routine of no database", () => {
  it("has its request built with pages, a whole database and a view", async () => {
    const plans = await newPage("Plans", "PLANS-TEXT");
    const ideas = await newDatabase("Ideas");
    const tasks = await newDatabase("Tasks");
    await newRow(tasks, "TASK-ROW");
    const step = buttonStepSchema.parse({
      type: "ai",
      instructions: "Sum up, on {{today}}.",
      sources: {
        pages: [{ id: plans, subpages: true }],
        databases: [{ id: ideas.id }, { id: tasks.id, viewId: tasks.ids.view }],
        // What needs a row or a database of its own is refused when it is saved, and not read here.
        row: true,
        rowUrl: "column",
        viewId: tasks.ids.view,
      },
    }) as AiStep;
    const author = app.db.select().from(users).where(eq(users.id, borisId)).get()!;
    const request = await aiStepRequest(app.db, step, {
      author,
      call: caller(app, { cookie: boris.cookie }),
      databaseId: null,
      row: null,
      removed: false,
      mayReadUrl: () => true,
      now: "2027-01-04T08:00",
    });
    expect(request).toMatchObject({
      instructions: "Sum up, on 2027-01-04.",
      data: [{ title: "Rows of a view", text: expect.stringContaining("TASK-ROW") }],
      rowUrl: null,
      scope: { pages: [{ id: plans, subpages: true }], databases: [{ id: ideas.id }], skipped: 0 },
      workspace: false,
    });
    expect(request.data).toHaveLength(1);
    expect(JSON.stringify(request)).not.toContain("PLANS-TEXT");
  });
});

describe("the scope of a run", () => {
  it("holds what was chosen and the pages under it, and nothing else that stands near", async () => {
    const root = await newPage("Root");
    const plans = await newPage("Plans", "", root);
    const under = await newPage("Under", "", plans);
    const db = await newDatabase("Ideas", [], { parentId: plans });
    const row = await newRow(db, "One");
    const inRow = await newPage("In a row", "", row);
    const blockOf = (host: string) => syncedBlock(host, "x").attrs!.sourceId as string;
    const has = (scope: Partial<Parameters<typeof scopeSet>[2]>) => {
      const set = scopeSet(app.db, borisId, { pages: [], databases: [], ...scope });
      return (id: string) => inScope(app.db, set, id);
    };
    const alone = has({ pages: [{ id: plans, subpages: false }] });
    expect([plans, blockOf(plans)].map(alone)).toEqual([true, true]);
    expect([root, under, blockOf(under), db.id, row, "nowhere"].map(alone)).toEqual([false, false, false, false, false, false]);
    const deep = has({ pages: [{ id: plans, subpages: true }] });
    expect([plans, under, blockOf(under)].map(deep)).toEqual([true, true, true]);
    expect([root, db.id, row, inRow].map(deep)).toEqual([false, false, false, false]);
    const whole = has({ databases: [{ id: db.id }] });
    expect([db.id, row, blockOf(row)].map(whole)).toEqual([true, true, true]);
    expect([plans, under, inRow].map(whole)).toEqual([false, false, false]);

    // Someone else's choice of the same things comes to nothing.
    expect(scopeSet(app.db, aliceId, { pages: [{ id: plans, subpages: true }], databases: [{ id: db.id }] })).toMatchObject({
      pages: [],
      databases: [],
      skipped: 2,
      leftOut: 0,
    });
    // Chosen twice, it is one.
    const twice = scopeSet(app.db, borisId, {
      pages: [
        { id: plans, subpages: false },
        { id: plans, subpages: true },
        { id: under, subpages: false },
      ],
      databases: [],
    });
    expect(twice).toMatchObject({ pages: [plans, under], skipped: 0 });
  });
});

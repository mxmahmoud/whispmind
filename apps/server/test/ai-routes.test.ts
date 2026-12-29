import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ServerResponse } from "node:http";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { AUDIT_ACTIONS, AUDIT_CATEGORIES, chosenEffort, LOCALES, tIn, type AiAdminRun, type AiInfo, type AiRunView, type AuditEvent, type MessageKey } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { watchAiRuns } from "../src/ai-run-log.js";
import { createAiRuns } from "../src/ai-runs.js";
import type { AiCompleteRequest, AiCompleteResult, AiErrorKind, AiProvider, AiProviderInfo, AiRecipe, AiRunStart } from "../src/ai-types.js";
import { aiRunTarget } from "../src/audit.js";
import { aiRunProposals, aiRuns, automations } from "../src/db/schema.js";
import { HttpError } from "../src/http.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let aliceId: string;
let borisId: string;
let pushes: { endpoint: string; payload: { title: string; body: string; url: string; tag: string } }[];
let mails: unknown[];
let script: ((req: AiCompleteRequest) => Promise<AiCompleteResult> | AiCompleteResult) | null;
let asked: AiCompleteRequest[];
let info: AiProviderInfo;

const SECRET = "Where do we hide the presents?";
const ANSWER = "In the cellar, behind the shelves.";

/** Two steps, one model call; a request with `propose` suggests that many changes. */
const recipe: AiRecipe = {
  request(input) {
    if (typeof (input as { question?: unknown } | null)?.question !== "string") throw new HttpError(400, "invalid_input", "No question");
    return input as Record<string, unknown>;
  },
  steps: () => [{ kind: "draft", label: "Draft" }, { kind: "check" }],
  estimate: () => ({ minCalls: 1, maxCalls: 99 }),
  async run(ctx) {
    if (ctx.step.kind === "check") return { output: { ok: true } };
    const { question, propose = 0 } = ctx.run.input.request as { question: string; propose?: number };
    const { text } = await ctx.call({ system: "Answer.", messages: [{ role: "user", content: question }] });
    return {
      output: { text },
      detail: "What was read.",
      proposals: Array.from({ length: propose }, (_, i) => ({ tool: "create_page", targetId: "page-1", arguments: { title: `Idea ${i}`, content: "Long text" }, summary: `Create the page Idea ${i}` })),
    };
  },
  result: (steps) => ({ text: (steps[0]?.output as { text?: string } | undefined)?.text }),
};

const provider: AiProvider = {
  info: () => info,
  budget: () => ({ limit: 50, used: 7 }),
  async complete(req) {
    asked.push(req);
    return script ? script(req) : { text: ANSWER, ended: "ok" };
  },
};

/** A model call that waits until the run is stopped. */
const untilStopped = (req: AiCompleteRequest) =>
  new Promise<AiCompleteResult>((_resolve, reject) => req.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));

/** A refusal of the service, with its own words. */
const refused = (kind: AiErrorKind, message: string) => Object.assign(new Error(message), { kind });

let chats = 0;
const question = (more: Partial<AiRunStart> = {}, propose = 0): AiRunStart => ({
  origin: "chat",
  originId: `chat-${++chats}`,
  recipe: "answer",
  request: { question: SECRET, propose },
  ...more,
});

/** Starts a run and waits until it is over. */
async function ran(userId: string, more: Partial<AiRunStart> = {}, propose = 0) {
  const { id } = await app.aiRuns.start(userId, question(more, propose));
  await app.aiRuns.idle();
  return id;
}

/** Starts a run whose model never answers, and waits until it asks. */
async function atWork(userId: string, more: Partial<AiRunStart> = {}) {
  script = untilStopped;
  const before = asked.length;
  const { id } = await app.aiRuns.start(userId, question(more));
  while (asked.length === before) await new Promise((resolve) => setTimeout(resolve, 2));
  return id;
}

async function settings(values: Record<string, unknown>) {
  const res = await boris.put("/api/admin/settings", values);
  if (res.statusCode !== 200) throw new Error(res.body);
}

async function inviteGuest() {
  const ws = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
  const page = await boris.createPage(ws, "Project");
  const res = await boris.post(`/api/pages/${page}/guests`, { email: "gina@example.org", role: "editor" });
  const gina = new Client(app);
  const accepted = await gina.post(`/api/invitations/${res.json().url.split("/invite/")[1]}/accept`, {
    name: "Gina",
    email: "gina@example.org",
    password: "gina-password",
    locale: "fr",
  });
  expect(accepted.json().user.role).toBe("guest");
  return gina;
}

/** An automation of `userId`, so that its runs have one. */
async function automation(userId: string, name = "Ideas for the week") {
  const ws = await boris.personalWorkspace();
  const database = (await boris.post("/api/databases", { workspaceId: ws, title: "Events" })).json().database.id as string;
  const id = randomUUID();
  app.db
    .insert(automations)
    .values({ id, databaseId: database, name, trigger: { type: "row_added" }, steps: [], createdBy: userId })
    .run();
  return id;
}

const code = (res: { statusCode: number; json(): { error?: string } }) => [res.statusCode, res.json().error];
const log = async (query = "category=ai") => ((await boris.get(`/api/admin/audit?${query}`)).json() as { events: AuditEvent[] }).events;

/** The routes that need AI runs to be on, with a body where one is needed. */
const RUNNING_ROUTES = (id: string): [method: string, url: string, body?: unknown][] => [
  ["GET", "/api/ai/info"],
  ["POST", "/api/ai/runs/preview", { request: { question: "Why?" } }],
  ["POST", `/api/ai/runs/${id}/cancel`, {}],
];
/** Every route of a person's. */
const ROUTES = (id: string): [method: string, url: string, body?: unknown][] => [
  ...RUNNING_ROUTES(id),
  ["GET", "/api/ai/runs"],
  ["GET", `/api/ai/runs/${id}`],
  ["DELETE", `/api/ai/runs/${id}`],
  ["DELETE", "/api/ai/runs"],
];
const ADMIN_ROUTES = (id: string): [method: string, url: string, body?: unknown][] => [
  ["GET", "/api/admin/ai/runs"],
  ["POST", `/api/admin/ai/runs/${id}/cancel`, {}],
];

beforeEach(async () => {
  pushes = [];
  mails = [];
  asked = [];
  script = null;
  info = {
    available: true,
    provider: "anthropic",
    model: "test-model",
    service: "anthropic",
    guests: false,
    efforts: ["default", "fast", "thorough"],
    runEffort: "medium",
    search: true,
    searchHost: "search.example.org",
  };
  app = await makeApp(
    undefined,
    {},
    { pushSender: async (sub, payload) => void pushes.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) }), mailSender: async (m) => void mails.push(m) },
  );
  // The server's engine with the test's recipe, so that these tests don't depend on what the real ones do.
  await app.aiRuns.stop();
  app.aiRuns = createAiRuns(app, { recipes: { answer: recipe, task: recipe } });
  watchAiRuns(app);
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  borisId = await boris.id();
  await settings({ aiRuns: true });
  app.aiRuns.provide(provider);
});
afterEach(async () => {
  await app.close();
});

describe("who may use the AI routes", () => {
  it("answers 404 while AI runs are off, but for one's own earlier runs, and 401 without an account", async () => {
    const id = await ran(aliceId, {}, 1);
    const other = await ran(aliceId);
    const [proposal] = (await alice.get(`/api/ai/runs/${id}`)).json().proposals as { id: string }[];
    const suggested = `/api/ai/runs/${id}/proposals/${proposal!.id}`;
    const applying: [method: string, url: string, body?: unknown][] = [
      ["GET", `${suggested}/preview`],
      ["POST", `${suggested}/apply`, {}],
      ["POST", `${suggested}/dismiss`, {}],
    ];
    const nobody = new Client(app);
    for (const [method, url, body] of [...ROUTES(id), ...ADMIN_ROUTES(id)]) expect([url, ...code(await nobody.request(method, url, body))]).toEqual([url, 401, "unauthorized"]);
    await settings({ aiRuns: false });
    for (const who of [alice, boris]) {
      for (const [method, url, body] of [...RUNNING_ROUTES(id), ...applying, ...ADMIN_ROUTES(id)]) {
        expect([method, url, ...code(await who.request(method, url, body))]).toEqual([method, url, 404, "ai_runs_off"]);
      }
    }
    expect((await alice.post("/api/ai/runs/preview", { request: { question: "Why?" } })).json().message).toBe(tIn("fr", "ai.runError.runs_off"));
    // What the dot of the chat asks on every page is no error.
    for (const query of ["origin=chat&open=1&limit=5", "origin=chat&unseen=1&limit=5"]) expect((await boris.get(`/api/ai/runs?${query}`)).json()).toEqual({ runs: [] });
    // Nobody else gets at them now either.
    expect(code(await boris.get(`/api/ai/runs/${id}`))).toEqual([404, "not_found"]);
    expect(code(await boris.delete(`/api/ai/runs/${id}`))).toEqual([404, "not_found"]);
    expect((await boris.get("/api/ai/runs")).json()).toEqual({ runs: [] });
    expect((await boris.delete("/api/ai/runs")).json()).toEqual({ deleted: 0 });
    expect(app.db.select().from(aiRuns).all()).toHaveLength(2);

    // Their owner lists, reads and deletes them.
    expect((await alice.get("/api/ai/runs")).json().runs.map((r: { id: string }) => r.id)).toEqual([other, id]);
    const read = (await alice.get(`/api/ai/runs/${id}`)).json();
    expect(read).toMatchObject({ run: { id, result: { text: ANSWER } }, proposals: [{ status: "open" }], runsOn: false });
    expect((await alice.delete(`/api/ai/runs/${id}`)).json()).toEqual({ ok: true });
    expect((await alice.delete("/api/ai/runs")).json()).toEqual({ deleted: 1 });
    expect(app.db.select().from(aiRuns).all()).toEqual([]);
  });

  it("shows a run to its owner only, not to administrators either", async () => {
    const id = await ran(aliceId);
    expect((await alice.get(`/api/ai/runs/${id}`)).statusCode).toBe(200);
    for (const [method, url] of [
      ["GET", `/api/ai/runs/${id}`],
      ["POST", `/api/ai/runs/${id}/cancel`],
      ["DELETE", `/api/ai/runs/${id}`],
      ["GET", `/api/ai/runs/${randomUUID()}`],
    ] as const) {
      expect([method, ...code(await boris.request(method, url))]).toEqual([method, 404, "not_found"]);
    }
    expect((await boris.get("/api/ai/runs")).json()).toEqual({ runs: [] });
    expect((await boris.get(`/api/ai/runs?originId=${app.db.select().from(aiRuns).get()!.originId}`)).json()).toEqual({ runs: [] });
    expect((await boris.delete("/api/ai/runs")).json()).toEqual({ deleted: 0 });
    expect((await alice.get(`/api/ai/runs/${id}`)).statusCode).toBe(200);
  });

  it("keeps API tokens out, whatever they may do elsewhere", async () => {
    const id = await ran(borisId);
    const ws = await boris.personalWorkspace();
    const made = await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null });
    expect(made.statusCode, made.body).toBe(200);
    const headers = { authorization: `Bearer ${made.json().token}` };
    for (const [method, url, body] of [...ROUTES(id), ...ADMIN_ROUTES(id)]) {
      expect([method, url, ...code(await new Client(app).request(method, url, body, headers))]).toEqual([method, url, 403, "token_not_allowed"]);
    }
    expect(app.db.select().from(aiRuns).all()).toHaveLength(1);
  });

  it("lets guests in only where guests may start runs, and never gives them the web", async () => {
    await settings({ aiWeb: true });
    const gina = await inviteGuest();
    const body = { request: { question: "Why?" }, effort: "thorough" };
    expect(code(await gina.get("/api/ai/info"))).toEqual([403, "guest_forbidden"]);
    expect(code(await gina.post("/api/ai/runs/preview", body))).toEqual([403, "guest_forbidden"]);

    // Allowed by administrators, not by the assistant plugin.
    await settings({ aiRunGuests: true });
    expect((await gina.get("/api/ai/info")).json()).toMatchObject({ available: false, service: null, efforts: [], budget: null, web: false, searchHost: null });
    expect(code(await gina.post("/api/ai/runs/preview", body))).toEqual([403, "guest_forbidden"]);

    info = { ...info, guests: true };
    await settings({ aiAutomations: true });
    expect((await gina.get("/api/ai/info")).json()).toMatchObject({ available: true, service: "anthropic", efforts: ["default"], web: false, searchHost: null, automations: false });
    const preview = await gina.post("/api/ai/runs/preview", body);
    expect(preview.statusCode, preview.body).toBe(200);
    expect(preview.json()).toMatchObject({ web: false, searchHost: null, effort: "medium" });
    expect(code(await gina.post("/api/ai/runs/preview", { ...body, origin: "automation" }))).toEqual([403, "guest_forbidden"]);

    // What they ran stays theirs once guests may no longer start runs.
    const id = await ran(await gina.id());
    await settings({ aiRunGuests: false });
    expect((await gina.get("/api/ai/runs")).json().runs).toMatchObject([{ id, status: "done" }]);
    expect((await gina.get(`/api/ai/runs/${id}`)).json().run.result).toEqual({ text: ANSWER });
    expect((await gina.delete(`/api/ai/runs/${id}`)).json()).toEqual({ ok: true });
    expect(code(await gina.get("/api/admin/ai/runs"))).toEqual([403, "forbidden"]);
  });

  it("keeps the administrators' routes to administrators", async () => {
    const id = await ran(borisId);
    for (const [method, url, body] of ADMIN_ROUTES(id)) expect(code(await alice.request(method, url, body))).toEqual([403, "forbidden"]);
  });
});

describe("what a person may start", () => {
  it("says the service, the efforts, the limits and what is left, but not the model", async () => {
    await settings({ aiRunsPerDay: 4, aiRunCalls: 9, aiRunMinutes: 15 });
    await ran(aliceId);
    const res = await alice.get("/api/ai/info");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.json()).toEqual({
      available: true,
      service: "anthropic",
      efforts: ["default", "fast", "thorough"],
      effort: "medium",
      web: false,
      searchHost: null,
      automations: false,
      about: false,
      automationsPerDay: 10,
      limits: { calls: 9, minutes: 15 },
      usage: { perDay: 4, usedDay: 1, perHour: 6, usedHour: 1, open: 0, openMax: 2 },
      budget: { limit: 50, used: 7, scope: "person" },
    } satisfies AiInfo);
    // The web once administrators allow it and a search service is set.
    await settings({ aiWeb: true, aiAutomations: true });
    expect((await alice.get("/api/ai/info")).json()).toMatchObject({ web: true, searchHost: "search.example.org", automations: true });
    info = { ...info, search: false };
    expect((await alice.get("/api/ai/info")).json()).toMatchObject({ web: false, searchHost: null });
    // Everyone's requests, once those of the whole server are used up.
    app.aiRuns.provide({ ...provider, budget: () => ({ limit: 200, used: 200, scope: "server" }) });
    expect((await alice.get("/api/ai/info")).json()).toMatchObject({ budget: { limit: 200, used: 200, scope: "server" } });
  });

  it("says that nothing can be started without a service that is set up", async () => {
    const nothing = { available: false, service: null, efforts: [], effort: "default", web: false, searchHost: null, budget: null };
    info = { ...info, available: false };
    expect((await alice.get("/api/ai/info")).json()).toMatchObject(nothing);
    app.aiRuns.withdraw(provider);
    expect((await alice.get("/api/ai/info")).json()).toMatchObject({ ...nothing, usage: { usedDay: 0 } });
    expect(code(await alice.post("/api/ai/runs/preview", { request: { question: "Why?" } }))).toEqual([409, "ai_unavailable"]);
    // A service that fails to say what it is counts as none.
    app.aiRuns.provide({
      ...provider,
      info: () => {
        throw new Error("broken");
      },
    });
    expect((await alice.get("/api/ai/info")).json()).toMatchObject(nothing);
  });

  it("previews a run without starting it or asking the model", async () => {
    await settings({ aiWeb: true });
    const res = await alice.post("/api/ai/runs/preview", { request: { question: SECRET }, effort: "thorough" });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({
      recipe: "answer",
      steps: [
        { kind: "draft", label: "Draft" },
        { kind: "check", label: "" },
      ],
      minCalls: 1,
      maxCalls: 12,
      maxMs: 40 * 60_000,
      effort: "high",
      web: true,
      searchHost: "search.example.org",
      usage: { perDay: 10, usedDay: 0, perHour: 6, usedHour: 0, open: 0, openMax: 2 },
    });
    expect(asked).toEqual([]);
    expect(app.db.select().from(aiRuns).all()).toEqual([]);
    expect(await log()).toEqual([]);
    // Nobody chose, or an effort the service doesn't offer: the administrators' level for runs.
    for (const effort of [undefined, "default", "max", "nonsense"]) {
      expect((await alice.post("/api/ai/runs/preview", { request: { question: "Why?" }, effort })).json()).toMatchObject({ effort: "medium", maxMs: 30 * 60_000 });
    }
    // Automations have to be allowed as well.
    expect(code(await alice.post("/api/ai/runs/preview", { origin: "automation", request: { question: "Why?" } }))).toEqual([404, "not_found"]);
    await settings({ aiAutomations: true });
    expect((await alice.post("/api/ai/runs/preview", { origin: "automation", request: { question: "Why?" } })).json()).toMatchObject({ recipe: "task" });
    for (const body of [{}, { request: {} }, { request: { question: "Why?" }, origin: "mail" }, { request: { question: "Why?" }, userId: borisId }])
      expect(code(await alice.post("/api/ai/runs/preview", body))).toEqual([400, "invalid_input"]);
  });

  it("reads the names of efforts as levels", () => {
    expect(["fast", "thorough", "max", "low", "off"].map(chosenEffort)).toEqual(["low", "high", "max", "low", "off"]);
    expect([undefined, null, "", "default", "constructor", "toString"].map(chosenEffort)).toEqual(Array(6).fill(undefined));
  });
});

describe("a person's own runs", () => {
  it("gives a run with its steps, its answer and what it suggests, and marks it seen once it is over", async () => {
    const id = await atWork(aliceId);
    let res = (await alice.get(`/api/ai/runs/${id}`)).json() as { run: AiRunView };
    expect(res.run).toMatchObject({ id, status: "running", seenAt: null, result: null, live: { phase: "working" } });
    expect((await alice.get("/api/ai/runs?open=1")).json().runs).toMatchObject([{ id }]);
    expect((await alice.post(`/api/ai/runs/${id}/cancel`)).json()).toMatchObject({ cancelled: true, run: { id, cancelRequested: true } });
    await app.aiRuns.idle();
    expect((await alice.post(`/api/ai/runs/${id}/cancel`)).json()).toMatchObject({ cancelled: false, run: { status: "cancelled", error: "cancelled" } });
    script = null;

    const other = await ran(aliceId, {}, 2);
    expect((await alice.get("/api/ai/runs?unseen=true")).json().runs.map((r: { id: string }) => r.id)).toEqual([other, id]);
    const got = await alice.get(`/api/ai/runs/${other}`);
    expect(got.headers["cache-control"]).toBe("private, no-store");
    res = got.json();
    expect(res.run).toMatchObject({ status: "done", steps: 2, calls: 1, result: { text: ANSWER } });
    expect(res.run.seenAt).not.toBeNull();
    expect(got.json().proposals).toEqual(
      [0, 1].map((seq) => ({
        id: expect.any(String),
        seq,
        tool: "create_page",
        targetId: "page-1",
        // No page of that name (any more).
        place: null,
        summary: `Create the page Idea ${seq}`,
        leftOut: null,
        status: "open",
        appliedRef: null,
        added: 0,
        error: null,
        createdAt: expect.any(String),
        decidedAt: null,
        waits: [],
        undo: null,
        left: [],
        trust: [],
        stays: [],
      })),
    );
    // What was read stays on the server.
    expect(got.body).not.toContain("What was read.");
    expect((await alice.get("/api/ai/runs?unseen=true")).json().runs.map((r: { id: string }) => r.id)).toEqual([id]);
    expect((await alice.get("/api/ai/runs?limit=1")).json().runs.map((r: { id: string }) => r.id)).toEqual([other]);
    expect((await alice.get(`/api/ai/runs?origin=chat&originId=${res.run.originId}`)).json().runs).toHaveLength(1);
    expect((await alice.get("/api/ai/runs?origin=automation")).json().runs).toEqual([]);
    for (const query of ["limit=0", "limit=1000", "open=maybe", "origin=mail"]) expect(code(await alice.get(`/api/ai/runs?${query}`))).toEqual([400, "invalid_input"]);
  });

  it("names each run, and says where it came from while that can be read", async () => {
    await settings({ aiAutomations: true });
    const ws = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const page = await boris.createPage(ws, "Plans");
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "viewer" });
    const about = (text: string) => ({ request: { question: text, page: { id: page, title: "Plans" } } });
    const long = await ran(aliceId, about(`  What is\n\nplanned ${"and when ".repeat(200)}?`));
    const everything = await ran(aliceId);
    const own = await automation(aliceId, "Ideas for the week");
    const database = app.db.select().from(automations).where(eq(automations.id, own)).get()!.databaseId;
    const read = (role: string) => boris.put(`/api/pages/${database}/shares`, { userId: aliceId, role });
    expect((await read("viewer")).statusCode).toBe(200);
    const auto = await ran(aliceId, { origin: "automation", originId: own, originKey: "1", recipe: "task" });
    const removed = await automation(aliceId, "Not there any more");
    const gone = await ran(aliceId, { origin: "automation", originId: removed, originKey: "1", recipe: "task" });
    app.db.delete(automations).where(eq(automations.id, removed)).run();
    type Named = { id: string; title: string | null; pageId: string | null };
    const list = async () => new Map(((await alice.get("/api/ai/runs")).json().runs as Named[]).map((r) => [r.id, [r.title, r.pageId]]));

    let runs = await list();
    const [title, pageId] = runs.get(long)!;
    expect(title).toMatch(/^What is planned and when .*…$/);
    expect(title!.length).toBeLessThanOrEqual(120);
    expect(pageId).toBe(page);
    expect(runs.get(everything)).toEqual([SECRET, null]);
    expect(runs.get(auto)).toEqual(["Ideas for the week", database]);
    expect(runs.get(gone)).toEqual([null, null]);

    // In the trash, nothing opens any more. The name says what the run was.
    await boris.delete(`/api/pages/${database}`);
    expect((await list()).get(auto)).toEqual(["Ideas for the week", null]);
    // Without access, neither the name nor the address of the automation is given; one's own question still is.
    await boris.post(`/api/pages/${database}/restore`);
    expect((await list()).get(auto)).toEqual(["Ideas for the week", database]);
    for (const id of [page, database]) expect((await boris.delete(`/api/pages/${id}/shares/${aliceId}`)).statusCode).toBe(200);
    runs = await list();
    expect(runs.get(auto)).toEqual([null, null]);
    expect(runs.get(long)).toEqual([title, null]);

    // Administrators see none of it.
    const seen = await boris.get("/api/admin/ai/runs");
    expect(seen.body).not.toContain("planned");
    expect(seen.body).not.toContain(page);
  });

  it("deletes one run, those of a conversation, or all of them", async () => {
    const [a, b, c] = [await ran(aliceId, { originId: "chat-a" }, 1), await ran(aliceId, { originId: "chat-b" }), await ran(aliceId, { originId: "chat-c" })];
    const mine = await ran(borisId);
    const left = () =>
      app.db
        .select({ id: aiRuns.id })
        .from(aiRuns)
        .all()
        .map((r) => r.id)
        .sort();
    expect((await alice.delete(`/api/ai/runs/${a}`)).json()).toEqual({ ok: true });
    expect(code(await alice.delete(`/api/ai/runs/${a}`))).toEqual([404, "not_found"]);
    expect(app.db.select().from(aiRunProposals).all()).toEqual([]);
    // A filter that is misspelt or wrong deletes nothing.
    for (const query of ["orginId=chat-b", "origin=chat-b", "originId="]) expect(code(await alice.delete(`/api/ai/runs?${query}`))).toEqual([400, "invalid_input"]);
    expect(left()).toEqual([b, c, mine].sort());
    expect((await alice.delete("/api/ai/runs?origin=chat&originId=chat-b")).json()).toEqual({ deleted: 1 });
    expect(left()).toEqual([c, mine].sort());

    // All of them, one still at work included: its model call is stopped.
    const open = await atWork(aliceId);
    expect((await alice.delete("/api/ai/runs")).json()).toEqual({ deleted: 2 });
    expect(asked.at(-1)!.signal.aborted).toBe(true);
    await app.aiRuns.idle();
    expect(left()).toEqual([mine]);
    // The log says that it ended, once.
    expect((await log("action=ai.run_finished")).filter((e) => e.target!.id === open)).toMatchObject([{ details: { status: "cancelled", error: "cancelled", calls: 1 } }]);
  });
});

describe("everyone's runs, for administrators", () => {
  it("lists whose runs there are and how they go, without a word of them", async () => {
    await settings({ aiAutomations: true });
    const done = await ran(aliceId, {}, 1);
    app.db.update(aiRuns).set({ createdAt: new Date(Date.now() - 60_000), tokensIn: 1200, tokensOut: 90 }).where(eq(aiRuns.id, done)).run();
    const own = await automation(borisId, "Hidden name");
    const open = await atWork(borisId, { origin: "automation", originId: own, recipe: "task" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    const res = await boris.get("/api/admin/ai/runs");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    const { runs } = res.json() as { runs: AiAdminRun[] };
    expect(runs).toEqual([
      {
        id: open,
        person: { id: borisId, name: "Boris", email: "boris@example.com" },
        origin: "automation",
        status: "running",
        error: null,
        cancelRequested: false,
        calls: 1,
        maxCalls: 12,
        tokensIn: null,
        tokensOut: null,
        durationMs: expect.any(Number),
        createdAt: expect.any(String),
        startedAt: expect.any(String),
        finishedAt: null,
      },
      {
        id: done,
        person: { id: aliceId, name: "Alice", email: "alice@example.com" },
        origin: "chat",
        status: "done",
        error: null,
        cancelRequested: false,
        calls: 1,
        maxCalls: 12,
        tokensIn: 1200,
        tokensOut: 90,
        durationMs: expect.any(Number),
        createdAt: expect.any(String),
        startedAt: expect.any(String),
        finishedAt: expect.any(String),
      },
    ]);
    // The time of the step under way counts too.
    expect(runs[0]!.durationMs).toBeGreaterThan(0);
    for (const text of [SECRET, ANSWER, "Idea", "Hidden name", "What was read."]) expect(res.body).not.toContain(text);
    expect((await boris.get("/api/admin/ai/runs?open=1")).json().runs.map((r: AiAdminRun) => r.id)).toEqual([open]);
    expect((await boris.get("/api/admin/ai/runs?limit=1")).json().runs).toHaveLength(1);
    expect(code(await boris.get("/api/admin/ai/runs?limit=0"))).toEqual([400, "invalid_input"]);
  });

  it("stops anyone's run, and the log says who did", async () => {
    const id = await atWork(aliceId);
    const res = await boris.post(`/api/admin/ai/runs/${id}/cancel`);
    expect(res.json()).toMatchObject({ cancelled: true, run: { id, person: { name: "Alice" } } });
    await app.aiRuns.idle();
    expect((await boris.post(`/api/admin/ai/runs/${id}/cancel`)).json()).toMatchObject({ cancelled: false, run: { status: "cancelled" } });
    expect(code(await boris.post(`/api/admin/ai/runs/${randomUUID()}/cancel`))).toEqual([404, "not_found"]);
    expect((await alice.get(`/api/ai/runs/${id}`)).json().run).toMatchObject({ status: "cancelled", error: "cancelled" });
    const events = await log();
    expect(events.map((e) => e.action).sort()).toEqual(["ai.run_finished", "ai.run_started", "ai.run_stopped"]);
    expect(events.find((e) => e.action === "ai.run_stopped")).toMatchObject({ actor: { name: "Boris" }, target: { type: "ai_run", id, label: null }, details: { via: "chat", member: "Alice" }, ip: "127.0.0.1" });
    expect(events.find((e) => e.action === "ai.run_finished")).toMatchObject({ actor: { name: "Alice" }, details: { status: "cancelled" } });
  });
});

describe("the activity log", () => {
  it("records that a run started and ended, never what was asked or answered", async () => {
    await settings({ aiAutomations: true });
    const chat = await ran(aliceId);
    const own = await automation(aliceId);
    script = () => {
      throw refused("key", `The key is wrong for: ${SECRET}`);
    };
    const failed = await ran(aliceId, { origin: "automation", originId: own, originKey: "row-1", recipe: "task" });
    // A second start with the same key is the same run: no new line.
    expect(await app.aiRuns.start(aliceId, question({ origin: "automation", originId: own, originKey: "row-1", recipe: "task" }))).toEqual({ id: failed, created: false });

    const events = await log();
    const actor = { id: aliceId, name: "Alice", email: "alice@example.com" };
    expect(events.map(({ id: _id, createdAt: _at, ...e }) => e)).toEqual([
      {
        action: "ai.run_finished",
        actor,
        target: { type: "ai_run", id: failed, label: "Ideas for the week" },
        details: { via: "automation", automation: own, status: "failed", error: "key", calls: 0, durationMs: expect.any(Number) },
        ip: null,
      },
      { action: "ai.run_started", actor, target: { type: "ai_run", id: failed, label: "Ideas for the week" }, details: { via: "automation", automation: own }, ip: null },
      { action: "ai.run_finished", actor, target: { type: "ai_run", id: chat, label: null }, details: { via: "chat", status: "done", calls: 1, durationMs: expect.any(Number) }, ip: null },
      { action: "ai.run_started", actor, target: { type: "ai_run", id: chat, label: null }, details: { via: "chat" }, ip: null },
    ]);
    const all = (await boris.get("/api/admin/audit/export")).body;
    for (const text of [SECRET, ANSWER]) expect(all).not.toContain(text);
    // One can look for them by family, and by the name of the automation.
    expect((await log("category=automations")).filter((e) => e.action.startsWith("ai."))).toEqual([]);
    expect(await log("category=ai&q=Ideas")).toHaveLength(2);
  });

  it("doesn't name a routine that is somebody's own", async () => {
    await settings({ aiAutomations: true });
    const own = await automation(aliceId, "Hidden name");
    app.db.update(automations).set({ databaseId: null }).where(eq(automations.id, own)).run();
    const id = await ran(aliceId, { origin: "automation", originId: own, originKey: "line-1", recipe: "task" });
    const events = await log();
    expect(events.map((e) => e.action)).toEqual(["ai.run_finished", "ai.run_started"]);
    for (const e of events) expect(e).toMatchObject({ actor: { name: "Alice" }, target: { type: "ai_run", id, label: null }, details: { via: "automation", automation: own } });
    expect((await boris.get("/api/admin/audit/export")).body).not.toContain("Hidden name");
  });

  it("names its lines in all five languages", () => {
    expect([...AUDIT_CATEGORIES.ai]).toEqual(["ai.run_started", "ai.run_finished", "ai.run_stopped", "ai.proposal_applied", "ai.proposal_undone", "ai.own_words"]);
    for (const locale of LOCALES) {
      const texts = [...AUDIT_CATEGORIES.ai.map((a) => `audit.action.${a}`), "audit.category.ai", "audit.via.chat", "audit.via.automation"].map((key) => tIn(locale, key as MessageKey));
      expect(texts.filter((text) => text.startsWith("audit."))).toEqual([]);
      expect(new Set(texts).size).toBe(texts.length);
    }
    for (const action of AUDIT_CATEGORIES.ai) expect(AUDIT_ACTIONS).toContain(action);
    expect(aiRunTarget({ id: "r1" }, "")).toEqual({ type: "ai_run", id: "r1", label: null });
  });
});

describe("the notice that a run is over", () => {
  const subscribe = (who: Client, name: string) =>
    who.post("/api/reminders/push-subscriptions", { endpoint: `https://push.example.com/${name}`, keys: { p256dh: "key", auth: "secret" } });
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

  it("goes to the owner's devices in their language, without e-mail and without the text", async () => {
    await boris.put("/api/admin/mail", { provider: "smtp", from: "Whispmind <whispmind@example.com>", smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "u", password: "p" } });
    expect((await subscribe(alice, "alice")).statusCode).toBe(200);
    expect((await subscribe(boris, "boris")).statusCode).toBe(200);
    await ran(aliceId, { originId: "chat-x" });
    await ran(aliceId, { originId: "chat-y" }, 2);
    script = () => {
      throw refused("quota_exhausted", "No credit");
    };
    await ran(aliceId, { originId: "chat-z" });
    await settled();
    await app.mailer.idle();
    expect(pushes.map((p) => p.endpoint)).toEqual(Array(3).fill("https://push.example.com/alice"));
    expect(pushes.map((p) => p.payload)).toEqual([
      { title: "Votre réponse est prête", body: "L'assistant IA a fini de traiter votre question.", url: "/", tag: "ai-run:chat-x" },
      { title: "L'assistant IA suggère 2 modifications", body: "Votre réponse est prête. Rien ne change tant que vous n'appliquez rien.", url: "/", tag: "ai-run:chat-y" },
      { title: "L'assistant IA n'a pas pu traiter votre question jusqu'au bout", body: tIn("fr", "ai.runError.quota_exhausted"), url: "/", tag: "ai-run:chat-z" },
    ]);
    expect(mails).toEqual([]);
  });

  it("isn't sent while a tab is open, for a run that was stopped, or for an automation's", async () => {
    await settings({ aiAutomations: true });
    await subscribe(alice, "alice");
    const close = app.liveEvents.connect(aliceId, { write() {}, end() {} } as unknown as ServerResponse);
    await ran(aliceId);
    close();
    const id = await atWork(aliceId);
    await alice.post(`/api/ai/runs/${id}/cancel`);
    await app.aiRuns.idle();
    const deleted = await atWork(aliceId);
    await alice.delete(`/api/ai/runs/${deleted}`);
    await app.aiRuns.idle();
    script = null;
    await ran(aliceId, { origin: "automation", originId: await automation(aliceId), recipe: "task" });
    await settled();
    expect(pushes).toEqual([]);
    await ran(aliceId);
    await settled();
    expect(pushes).toHaveLength(1);
  });
});

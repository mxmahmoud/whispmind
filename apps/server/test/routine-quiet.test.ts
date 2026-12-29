import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { desc, eq } from "drizzle-orm";
import { AI_RUN_LIMITS, ROUTINE_LIMITS, type AiTaskResult, type DatabaseProperty } from "@whispmind/shared";
import type { AiCompleteRequest, AiProvider } from "../src/ai-types.js";
import { PAUSE_AFTER, PAUSE_TIME } from "../src/automations.js";
import { aiRuns, automationRuns, automations } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * A routine that says nothing when there is nothing to report: when "nothing to report" is true, and what is said instead when
 * something that it was to read couldn't be read, or when the check found words addressed to an AI.
 */

const DAY = 24 * 3600_000;
const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
const coolDown = limits.automationCoolDownMs;

let app: FastifyInstance;
let alex: Client;
let alexId: string;
let home: string;
/** A page to read, and one in the trash. */
let plans: string;
let gone: string;
/** One that a routine writes on. */
let summary: string;
let server: http.Server;
let site: string;

/** The searches that a run makes, and what each finds: null for one that fails. */
let searches: Record<string, { url: string; title: string; snippet?: string }[] | null>;
let draft: string;
/** What the review says of the draft, and the corrected draft. */
let review: string;
let revised: string;
let calls: string[];

const FINE = '{"verdict":"ok","issues":[],"unsupported":[],"instructions_in_sources":false}';

const provider: AiProvider = {
  info: () => ({ available: true, provider: "anthropic", model: "test", service: "anthropic", guests: false, efforts: ["default"], search: true, searchHost: null }),
  budget: () => ({ limit: 0, used: 0 }),
  async complete({ system }: AiCompleteRequest) {
    const reply = (kind: string, text: string) => (calls.push(kind), { text, ended: "ok" as const });
    if (system.startsWith("You choose what to search")) return reply("queries", JSON.stringify({ queries: Object.keys(searches) }));
    if (system.startsWith("You review a draft")) return reply("review", review);
    return calls.includes("review") ? reply("revise", revised) : reply("draft", draft);
  },
  retrieve: async () => ({ sources: [], passages: [] }),
  search: async ({ query }) => {
    const results = searches[query];
    if (!results) throw new Error("The search service is down.");
    return { results };
  },
};

beforeEach(async () => {
  limits.automationCoolDownMs = 0;
  // Pages under /ok can be read, any other refuses the reader.
  server = http.createServer((req, res) =>
    req.url!.startsWith("/ok") ? res.writeHead(200, { "content-type": "text/html" }).end("<p>The harbour tour starts at noon.</p>") : res.writeHead(403).end("No."),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app = await makeApp(undefined, {}, { testPrivateOrigins: [site] });
  const admin = await setupAdmin(app);
  expect((await admin.put("/api/admin/settings", { aiRuns: true, aiAutomations: true, aiWeb: true })).statusCode).toBe(200);
  app.aiRuns.provide(provider);
  alex = await inviteUser(app, admin, { name: "Alex", email: "alex@example.com", password: "a-long-password", locale: "en" });
  alexId = await alex.id();
  home = await alex.personalWorkspace();
  plans = await alex.createPage(home, "Plans");
  summary = await alex.createPage(home, "Summary");
  gone = await alex.createPage(home, "Tasks");
  expect((await alex.delete(`/api/pages/${gone}`)).statusCode).toBe(200);
  [searches, draft, review, revised, calls] = [{}, "NOTHING", FINE, "NOTHING", []];
});
afterEach(async () => {
  limits.automationCoolDownMs = coolDown;
  await app.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const page = (path: string) => ({ url: `${site}/${path}`, title: path, snippet: "Harbour tour, says the search." });
const WEB = {
  read: () => ({ "harbour tours": [page("ok/tours"), page("no/tours")], "boat trips": [page("ok/boats")] }),
  partly: () => ({ "harbour tours": [page("ok/tours")], "boat trips": [page("no/boats"), page("no/trips")] }),
  "not at all": () => ({ "harbour tours": [page("no/tours")], "boat trips": [page("no/boats")] }),
};
const reads = (id: string) => ({ pages: [{ id, subpages: false }] });
const quiet = (sources: Record<string, unknown>) => ({ type: "ai", instructions: "Tell me what is new.", sources, output: { kind: "text", mayBeEmpty: true } });
const tells = { type: "notify", to: [{ kind: "runner" }], title: "{{ai.text}}" };
/** What follows the AI step: with a text on a page, which others may read, the result has to be checked. */
const then = (checked: boolean) => [...(checked ? [{ type: "append_page", pageId: summary, content: "{{ai.text}}" }] : []), tells];

/** A personal routine of Alex's, run by hand, as it is stored. */
function routine(steps: unknown[], values: Partial<typeof automations.$inferInsert> = {}): string {
  const id = randomUUID();
  app.db
    .insert(automations)
    .values({ id, databaseId: null, name: "News", trigger: { type: "manual" }, steps: steps as never, createdBy: alexId, createdAt: new Date(0), ...values })
    .run();
  return id;
}
const stored = (id: string) => app.db.select().from(automations).where(eq(automations.id, id)).get()!;
/** Everything set off is over: the runs, the AI runs they started, and the steps after them. */
async function settle() {
  for (let i = 0; i < 4; i++) {
    await app.automations.idle();
    await app.aiRuns.idle();
  }
}
/** Runs a routine by hand and gives its line. */
async function run(id: string) {
  calls = [];
  const line = await app.automations.runNow(stored(id));
  await settle();
  return app.db.select().from(automationRuns).where(eq(automationRuns.id, line!)).get()!;
}
const lastResult = () => app.db.select().from(aiRuns).orderBy(desc(aiRuns.createdAt)).all()[0]!.result as AiTaskResult;
const feed = async () => (await alex.get("/api/comments/notifications")).json().notifications as { title: string; excerpt: string; kind: string }[];
const looks = async () => (await feed()).filter((one) => one.kind === "system");

describe("a routine that says nothing when there is nothing to report", () => {
  const table = [true, false].flatMap((readable) =>
    (Object.keys(WEB) as (keyof typeof WEB)[]).map((web) => {
      const why = web === "not at all" ? "no_web" : web === "partly" || !readable ? "sources_missing" : "nothing_to_say";
      return { page: readable ? "readable" : "in the trash", web, why };
    }),
  );
  it.each(table)("with its page $page and the web read $web, ends as $why, and a text comes as ever", async ({ page: state, web, why }) => {
    searches = WEB[web]();
    const chosen = state === "readable" ? plans : gone;
    const unread = state === "readable" ? {} : { unread: 1 };
    for (const checked of [false, true]) {
      const id = routine([quiet({ web: true, ...reads(chosen) }), ...then(checked)]);
      draft = "NOTHING";
      expect(await run(id), `checked: ${checked}`).toMatchObject({ status: "skipped", error: why, held: null, outcome: state === "readable" ? null : unread });
      // There is nothing to check then.
      expect(calls).toEqual(["queries", "draft"]);
      // A run that has something to say goes as before, whatever it went without.
      draft = "The harbour tour is new.";
      const said = await run(id);
      expect(said, `checked: ${checked}`).toMatchObject({ status: "ok", error: null });
      expect(said.outcome).toEqual({ ...(checked ? { appended: 1 } : {}), told: 1, ...unread });
      expect(calls).toEqual(["queries", "draft", ...(checked ? ["review"] : [])]);
    }
    expect((await feed()).map((one) => one.title)).toEqual(Array(2).fill("The harbour tour is new."));
  });

  it("knows that a page its author named, one of its searches or the rows of a view weren't there, though all else was", async () => {
    const [closed, open] = [`${site}/no/hours`, `${site}/ok/hours`];
    const why = async (sources: Record<string, unknown>, checked = false) => {
      const line = await run(routine([quiet(sources), ...then(checked)]));
      return [line.error, lastResult().notices];
    };
    searches = WEB.read();
    expect(await why({ web: true, addresses: [closed] })).toEqual(["sources_missing", ["nothing_to_say", "sources_missing"]]);
    expect(await why({ web: true, addresses: [open] })).toEqual(["nothing_to_say", ["nothing_to_say"]]);
    // A search that found nothing is an answer, one that failed is none.
    searches = { "harbour tours": [page("ok/tours")], "boat trips": [] };
    expect(await why({ web: true })).toEqual(["nothing_to_say", ["nothing_to_say"]]);
    searches = { "harbour tours": [page("ok/tours")], "boat trips": null };
    expect(await why({ web: true })).toEqual(["sources_missing", ["nothing_to_say", "sources_missing"]]);
    // So it is when only the page that is always read was there to read.
    searches = { "harbour tours": null };
    expect(await why({ web: true, addresses: [open] })).toEqual(["sources_missing", ["nothing_to_say", "sources_missing", "web_failed"]]);
    expect(await why({ web: true })).toEqual(["no_web", ["nothing_to_say", "web_failed"]]);
    searches = { "harbour tours": [] };
    expect(await why({ web: true })).toEqual(["nothing_to_say", ["nothing_to_say"]]);

    // A view whose rows go by what another database holds gives none of them when others may read the result.
    const database = async (title: string) => (await alex.post("/api/databases", { workspaceId: home, parentId: null, title })).json().database as { id: string; properties: DatabaseProperty[]; views: { id: string }[] };
    const [tasks, people] = [await database("Appointments"), await database("People")];
    const add = async (name: string, type: string, config: object) =>
      (await alex.post(`/api/databases/${tasks.id}/properties`, { name, type, config })).json().property.id as string;
    const relation = await add("Who", "relation", { databaseId: people.id });
    const names = await add("Names", "rollup", { relationPropertyId: relation, targetPropertyId: people.properties[0]!.id, rollupFunction: "show_original" });
    const filtered = await alex.patch(`/api/databases/${tasks.id}/views/${tasks.views[0]!.id}`, {
      config: { filters: [{ propertyId: names, operator: "is_not_empty", value: null }] },
    });
    expect(filtered.statusCode, filtered.body).toBe(200);
    const view = { databases: [{ id: tasks.id, viewId: tasks.views[0]!.id }] };
    expect((await why(view))[0]).toBe("nothing_to_say");
    expect((await why(view, true))[0]).toBe("sources_missing");
  });

  it("has its owner look after three runs in a row that couldn't read everything, whatever was missing", async () => {
    const id = routine([quiet({ web: true, ...reads(gone) }), tells]);
    searches = WEB.read();
    await run(id);
    searches = WEB["not at all"]();
    await run(id);
    expect(await looks()).toEqual([]);
    searches = WEB.read();
    expect(await run(id)).toMatchObject({ error: "sources_missing" });
    expect(await looks()).toMatchObject([{ title: "“News” needs a look", excerpt: expect.stringContaining("could not read everything") }]);
    // Said once, until a run goes well.
    for (let i = 0; i < ROUTINE_LIMITS.looksAfterSkips; i++) await run(id);
    expect(await looks()).toHaveLength(1);
    expect((await alex.get(`/api/automations/${id}?runs=20`)).json().automation.runs[0]).toMatchObject({ reason: "sources_missing", outcome: { unread: 1 } });
  });

  it("ends no row of failures with a run that couldn't read everything", async () => {
    const fails = { type: "add_row", databaseId: "nowhere", values: {} };
    const id = routine([quiet(reads(gone)), fails]);
    draft = "Something";
    for (let i = 0; i < PAUSE_AFTER - 1; i++) expect(await run(id)).toMatchObject({ status: "error" });
    draft = "NOTHING";
    expect(await run(id)).toMatchObject({ status: "skipped", error: "sources_missing" });
    draft = "Something";
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + PAUSE_TIME });
    await run(id);
    vi.useRealTimers();
    expect(stored(id)).toMatchObject({ enabled: false, pausedReason: "errors" });
    // So it is where only the log knows of them, after a restart.
    for (const reason of ["nothing_to_say", "sources_missing", "no_web", "link_not_read", "instructions"]) {
      const id = routine([fails]);
      const line = (i: number, status: string, error: string) => ({ id: randomUUID(), automationId: id, status, error, durationMs: 1, createdAt: new Date(Date.now() - DAY + i) });
      app.db.insert(automationRuns).values([...Array.from({ length: PAUSE_AFTER - 1 }, (_, i) => line(i, "error", "x")), line(PAUSE_AFTER, "skipped", reason)]).run();
      await run(id);
      expect([reason, stored(id).pausedReason]).toEqual([reason, reason === "nothing_to_say" ? null : "errors"]);
    }
  });

  it("says in a trial what it couldn't read", async () => {
    const id = routine([quiet(reads(gone)), tells]);
    expect((await alex.post(`/api/automations/${id}/run`, { trial: true })).statusCode).toBe(200);
    await settle();
    expect(app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).get()).toMatchObject({ status: "skipped", error: "sources_missing", outcome: { trial: true, unread: 1 } });
    expect(await looks()).toMatchObject([{ title: "The trial of “News” is done", excerpt: expect.stringContaining("not everything") }]);
  });

  it("tells its owner when the check found words addressed to an AI and nothing was left to report", async () => {
    draft = "The harbour tour is new.";
    review = '{"verdict":"revise","issues":["There is nothing new."],"unsupported":[],"instructions_in_sources":true}';
    const id = routine([quiet(reads(plans)), ...then(true)]);
    expect(await run(id)).toMatchObject({ status: "skipped", error: "instructions", held: null });
    expect(calls).toEqual(["draft", "review", "revise"]);
    expect(await looks()).toMatchObject([{ title: "“News” needs a look", excerpt: expect.stringContaining("addressed to an AI") }]);
    // Run after run in one entry.
    await run(id);
    expect(await looks()).toHaveLength(1);
    // With something left to report, the result waits as ever.
    revised = "The boat trip is new.";
    expect(await run(id)).toMatchObject({ status: "held", outcome: { hold: { why: "instructions" } } });
  });
});

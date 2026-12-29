import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import type { ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { aiRunsOf, createAiRuns, type AiRuns } from "../src/ai-runs.js";
import { aiRunProposals, aiRunSteps, aiRuns, instanceSettings, users } from "../src/db/schema.js";
import { getInstanceSettings } from "../src/settings.js";
import { HttpError } from "../src/http.js";
import { AI_RUN_LIMITS } from "@whispmind/shared";
import {
  AiProviderError,
  type AiCompleteRequest,
  type AiCompleteResult,
  type AiProvider,
  type AiProviderInfo,
  type AiRecipe,
  type AiRecipes,
  type AiRunInput,
  type AiRunStart,
} from "../src/ai-types.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let aliceId: string;
let borisId: string;
let engine: AiRuns;
let fake: ReturnType<typeof fakeProvider>;
const engines: AiRuns[] = [];

type Request = {
  question: string;
  propose?: boolean;
  calls?: number;
  skipCheck?: boolean;
  noDetail?: boolean;
  /** The draft makes its calls at once: it waits for all, for the first, for each whatever becomes of it, or for one after the other. */
  together?: "all" | "first" | "each" | "in turn";
};

/** The input each step was given, in the order they ran. */
const given: { step: string; input: AiRunInput }[] = [];

/** Three steps: a plan (one call), a draft (`calls` calls, maybe a suggested change), a check (no call). */
const recipe: AiRecipe = {
  request(input) {
    if (!input || typeof input !== "object" || typeof (input as Request).question !== "string") throw new HttpError(400, "invalid_input", "No question");
    return input as Record<string, unknown>;
  },
  steps: () => [{ kind: "plan", label: "Plan" }, { kind: "draft" }, { kind: "check" }],
  estimate: () => ({ minCalls: 2, maxCalls: 3 }),
  async run(ctx) {
    const req = ctx.run.input.request as Request;
    given.push({ step: ctx.step.kind, input: ctx.run.input });
    if (ctx.step.kind === "plan") {
      const answer = await ctx.call({ system: "Plan.", messages: [{ role: "user", content: req.question }] });
      return { output: { plan: answer.text }, detail: req.noDetail ? null : "What the plan read." };
    }
    if (ctx.step.kind === "draft") {
      const plan = (ctx.output("plan") as { plan: string }).plan;
      let text = "";
      if (req.together) {
        const asked = Array.from({ length: req.calls ?? 1 }, (_, i) => ctx.call({ system: "Draft.", messages: [{ role: "user", content: `${plan} ${i}` }] }));
        if (req.together === "all") await Promise.all(asked);
        else if (req.together === "first") await Promise.race(asked);
        else if (req.together === "in turn") for (const one of asked) await one;
        else await Promise.allSettled(asked);
        return { output: { text: "Together" } };
      }
      for (let i = 0; i < (req.calls ?? 1); i++) text = (await ctx.call({ system: "Draft.", messages: [{ role: "user", content: plan }] })).text;
      return { output: { text }, proposals: req.propose ? [{ tool: "create_page", arguments: { title: "Idea" }, summary: "Create the page Idea" }] : [] };
    }
    return req.skipCheck ? { skipped: true } : { output: { ok: true } };
  },
  result: (steps) => ({ text: (steps.find((s) => s.kind === "draft")?.output as { text: string } | undefined)?.text }),
  shown: (step) => (step.kind === "plan" ? { plan: (step.output as { plan: string }).plan } : null),
};
const RECIPES: AiRecipes = { answer: recipe, task: recipe };

type Script = (req: AiCompleteRequest) => Promise<AiCompleteResult> | AiCompleteResult;

/** A stand-in of the assistant plugin's service: answers at once, or as the queued scripts say. */
function fakeProvider(info: Partial<AiProviderInfo> = {}) {
  const calls: AiCompleteRequest[] = [];
  const queue: Script[] = [];
  const state = { budget: { limit: 0, used: 0 }, info: { available: true, provider: "anthropic", model: "test-model", service: "anthropic", guests: false, efforts: ["default"], search: false, ...info } as AiProviderInfo };
  const provider: AiProvider = {
    info: () => state.info,
    budget: () => state.budget,
    async complete(req) {
      calls.push(req);
      const next = queue.shift();
      if (next) return next(req);
      req.onProgress?.({ thinking: true });
      req.onProgress?.({ text: "Answer " });
      return { text: `Answer ${calls.length}`, ended: "ok" };
    },
  };
  return { provider, calls, queue, state };
}

/** A call that waits until it is released (or aborted, as a service's request is). */
function held() {
  const h: { release: (text?: string) => void; signal: AbortSignal | null; script: Script } = {
    release: () => {},
    signal: null,
    script: (req) =>
      new Promise<AiCompleteResult>((resolve, reject) => {
        h.signal = req.signal;
        h.release = (text = "Released") => resolve({ text, ended: "ok" });
        req.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
  };
  return h;
}

/** Answers after a while; a call told to stop takes `stopMs` to do so. Counts the calls at work at once. */
function slow(ms = 20, stopMs = 0) {
  const s = { now: 0, most: 0, stopped: 0, script: null as unknown as Script };
  s.script = (req) =>
    new Promise<AiCompleteResult>((resolve, reject) => {
      s.most = Math.max(s.most, ++s.now);
      const timer = setTimeout(() => {
        s.now--;
        resolve({ text: "Slow", ended: "ok" });
      }, ms);
      req.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        setTimeout(() => {
          s.now--;
          s.stopped++;
          reject(new Error("aborted"));
        }, stopMs);
      });
    });
  return s;
}

const refuse = (kind: AiProviderError["kind"], retryAfterMs?: number): Script => () => {
  throw new AiProviderError(kind, kind, retryAfterMs);
};

/** The same after a while, once the calls made with it are at work. */
const refuseLater =
  (kind: AiProviderError["kind"]): Script =>
  async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    throw new AiProviderError(kind);
  };

async function until(check: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("Timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const row = (id: string) => app.db.select().from(aiRuns).where(eq(aiRuns.id, id)).get()!;
const stepsOf = (id: string) => app.db.select().from(aiRunSteps).where(eq(aiRunSteps.runId, id)).orderBy(aiRunSteps.seq).all();

let chats = 0;
/** A question in a new conversation (or in `chat`). */
const ask = (request: Partial<Request> = {}, more: Partial<AiRunStart> = {}): AiRunStart => ({
  origin: "chat",
  originId: `chat-${++chats}`,
  originKey: `message-${chats}`,
  recipe: "answer",
  request: { question: "What should we plan this week?", ...request },
  ...more,
});

function newEngine() {
  const e = createAiRuns(app, { recipes: RECIPES });
  engines.push(e);
  return e;
}

/** A fake open tab of a person: keeps the AI run messages it is sent. */
function tab(userId: string) {
  const got: unknown[] = [];
  const keep = (event: { type: string }) => event.type === "ai_run" && got.push(event);
  const res = { write: (chunk: string) => void keep(JSON.parse(chunk.replace(/^data: /, ""))), end() {} } as unknown as ServerResponse;
  app.liveEvents.connect(userId, res);
  return got;
}

async function settings(values: Record<string, unknown>) {
  const res = await boris.put("/api/admin/settings", values);
  if (res.statusCode !== 200) throw new Error(res.body);
}

beforeEach(async () => {
  given.length = 0;
  app = await makeApp();
  // The test's engine, with its recipes, works on the runs instead of the server's.
  await app.aiRuns.stop();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  borisId = await boris.id();
  await settings({ aiRuns: true, aiAutomations: true });
  engine = newEngine();
  fake = fakeProvider();
  engine.provide(fake.provider);
});
afterEach(async () => {
  vi.useRealTimers();
  for (const e of engines.splice(0)) await e.stop();
  await app.close();
});

describe("AI runs", () => {
  it("adds up the tokens that the service counted over the calls of a run, and keeps none where it counted none", async () => {
    const counted = (usage?: unknown): Script => () => ({ text: "Fine.", ended: "ok", ...(usage ? { usage: usage as object } : {}) });
    fake.queue.push(counted({ inputTokens: 1200, outputTokens: 30 }), counted(), counted({ inputTokens: 300 }), counted({ inputTokens: -1, outputTokens: "12" }), counted({ inputTokens: 0, outputTokens: 7 }));
    const run = await engine.start(aliceId, ask({ calls: 4 }));
    await engine.idle();
    expect(row(run.id)).toMatchObject({ status: "done", calls: 5, tokensIn: 1500, tokensOut: 37 });
    const silent = await engine.start(aliceId, ask());
    await engine.idle();
    expect(row(silent.id)).toMatchObject({ status: "done", calls: 2, tokensIn: null, tokensOut: null });
  });

  it("works through a recipe's steps, and shows the run to its owner only", async () => {
    const aliceTab = tab(aliceId);
    const borisTab = tab(borisId);
    const { id, created } = await engine.start(aliceId, ask({ propose: true }));
    expect(created).toBe(true);
    expect(aiRunsOf(app.db)).toBe(engine);
    await engine.idle();

    const run = engine.get(aliceId, id)!;
    expect(run).toMatchObject({ status: "done", error: null, stepIndex: 3, steps: 3, calls: 2, maxCalls: 12, effort: "default", origin: "chat", recipe: "answer" });
    expect(run.result).toEqual({ text: "Answer 2" });
    expect(run.stepList.map((s) => [s.kind, s.status, s.calls])).toEqual([
      ["plan", "done", 1],
      ["draft", "done", 1],
      ["check", "done", 0],
    ]);
    expect(run.stepList[0]!.shown).toEqual({ plan: "Answer 1" });
    expect(run.stepList[1]!.shown).toBeNull();
    expect(run.live).toBeNull();
    expect(run.maxMs).toBe(20 * 60_000);
    // What the steps read is kept apart, for a while; the suggested change waits for its owner.
    expect(stepsOf(id)[0]!.detail).toBe("What the plan read.");
    const proposals = app.db.select().from(aiRunProposals).where(eq(aiRunProposals.runId, id)).all();
    expect(proposals).toMatchObject([{ seq: 0, tool: "create_page", arguments: { title: "Idea" }, summary: "Create the page Idea", status: "open" }]);
    expect(row(id).charsIn).toBeGreaterThan(0);
    expect(row(id).charsOut).toBe("Answer 1".length + "Answer 2".length);

    // Each call is the owner's, for a run, until the run's deadline.
    expect(fake.calls).toHaveLength(2);
    expect(fake.calls[0]).toMatchObject({ userId: aliceId, use: "run", system: "Plan.", effort: "default", maxChars: 30_000 });
    expect(fake.calls[0]!.deadlineMs).toBe(row(id).startedAt!.getTime() + 20 * 60_000);

    // Nobody else sees it, or hears of it.
    expect(engine.get(borisId, id)).toBeNull();
    expect(engine.list(borisId)).toEqual([]);
    expect(engine.list(aliceId).map((r) => r.id)).toEqual([id]);
    // A list says the same of it as the run itself.
    const { stepList: _steps, result: _result, live: _live, maxMs: _maxMs, ...summary } = run;
    expect(engine.list(aliceId)).toEqual([summary]);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect(aliceTab.length).toBeGreaterThanOrEqual(1);
    // Many changes, at most one message a second: at once, then once more a second later.
    expect(aliceTab.length).toBeLessThanOrEqual(2);
    expect(new Set(aliceTab.map((e) => JSON.stringify(e)))).toEqual(new Set([JSON.stringify({ type: "ai_run", runId: id })]));
    expect(borisTab).toEqual([]);

    // Seen once its owner opened it.
    expect(engine.list(aliceId, { unseen: true })).toHaveLength(1);
    expect(engine.get(aliceId, id, { seen: true })!.seenAt).not.toBeNull();
    expect(engine.list(aliceId, { unseen: true })).toEqual([]);
    expect(engine.usage(aliceId)).toMatchObject({ perDay: 10, usedDay: 1, perHour: 6, usedHour: 1, open: 0, openMax: 2 });
  });

  it("starts once per origin key, with the effort and limits of when it started", async () => {
    const start = ask({}, { effort: "max" });
    const first = await engine.start(aliceId, start);
    const again = await engine.start(aliceId, start);
    expect(again).toEqual({ id: first.id, created: false });
    expect(app.db.select().from(aiRuns).all()).toHaveLength(1);
    // Another person can't reach it through its key.
    await expect(engine.start(borisId, start)).rejects.toMatchObject({ statusCode: 404 });
    await engine.idle();
    expect(fake.calls.every((c) => c.effort === "max")).toBe(true);
    expect(engine.get(aliceId, first.id)!.maxMs).toBe(60 * 60_000);

    // Without a choice, the service's effort for runs; the limits as administrators set them then.
    fake.state.info = { ...fake.state.info, runEffort: "high" };
    await settings({ aiRunCalls: 5, aiRunMinutes: 10 });
    const second = await engine.start(aliceId, ask());
    await engine.idle();
    expect(engine.get(aliceId, second.id)).toMatchObject({ effort: "high", maxCalls: 5, maxMs: 20 * 60_000 });
    await settings({ aiRunCalls: 12 });
    expect(engine.get(aliceId, second.id)!.maxCalls).toBe(5);

    expect(engine.preview(aliceId, ask())).toMatchObject({ steps: [{ kind: "plan", label: "Plan" }, { kind: "draft" }, { kind: "check" }], minCalls: 2, maxCalls: 3, effort: "high", web: false });
    await expect(engine.start(aliceId, ask({ question: 3 as unknown as string }))).rejects.toMatchObject({ statusCode: 400 });
    await expect(engine.start(aliceId, { ...ask(), recipe: "unknown" as "answer" })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("keeps to the limits per person, conversation and automation", async () => {
    // Two at work at once, one per conversation.
    const h = held();
    fake.queue.push(h.script);
    const first = ask();
    const a = await engine.start(aliceId, first);
    await until(() => fake.calls.length === 1);
    await expect(engine.start(aliceId, { ...ask(), originId: first.originId })).rejects.toMatchObject({ statusCode: 409, code: "ai_run_busy" });
    const b = await engine.start(aliceId, ask());
    expect(row(b.id).status).toBe("queued");
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 429, code: "ai_run_limit", details: { limit: "open", max: 2 } });
    // Others have their own.
    expect((await engine.start(borisId, ask())).created).toBe(true);
    h.release();
    await engine.idle();
    expect(row(a.id).status).toBe("done");
    expect(row(b.id).status).toBe("done");

    // So many a day, even when the runs are deleted.
    await settings({ aiRunsPerDay: 3 });
    await engine.start(aliceId, ask());
    await engine.idle();
    const refused = await engine.start(aliceId, ask()).catch((e: HttpError) => e);
    expect(refused).toMatchObject({ statusCode: 429, code: "ai_run_limit", details: { limit: "per_day", max: 3 } });
    expect((refused as HttpError & { details: { retryAfter: number } }).details.retryAfter).toBeGreaterThan(23 * 3600);
    expect(engine.delete(aliceId)).toBe(3);
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ details: { limit: "per_day" } });

    // Six an hour.
    await settings({ aiRunsPerDay: 100 });
    const older = new Date(Date.now() - 30 * 60_000);
    for (let i = 0; i < 6; i++) insertRun(borisId, { createdAt: older, status: "done" });
    await expect(engine.start(borisId, ask())).rejects.toMatchObject({ details: { limit: "per_hour", max: 6 } });

    // An automation: one a minute.
    const automation = await newAutomation();
    expect((await engine.start(borisId, { ...ask(), origin: "automation", originId: automation, recipe: "task" })).created).toBe(true);
    await expect(engine.start(borisId, { ...ask(), origin: "automation", originId: automation, recipe: "task" })).rejects.toMatchObject({
      statusCode: 429,
      details: { limit: "cool_down" },
    });
    await engine.idle();
  });

  it("keeps the time between two runs of an automation when the server's clock is set back", async () => {
    const automation = await newAutomation();
    const start = () => engine.start(borisId, { ...ask(), origin: "automation", originId: automation, recipe: "task" });
    const limits = AI_RUN_LIMITS as unknown as { automationCoolDownMs: number };
    const coolDown = limits.automationCoolDownMs;
    const real = Date.now;
    let back = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => real() - back);
    try {
      expect((await start()).created).toBe(true);
      back = 3 * 3600_000;
      // Not over yet: a minute at most, not the three hours as well.
      const refused = (await start().catch((e: HttpError) => e)) as HttpError & { details: { retryAfter: number } };
      expect(refused).toMatchObject({ statusCode: 429, details: { limit: "cool_down" } });
      expect(refused.details.retryAfter).toBeLessThanOrEqual(60);
      limits.automationCoolDownMs = 50;
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect((await start()).created).toBe(true);
      await engine.idle();

      // After a restart only the runs' dates are left: one that is still to come tells nothing.
      limits.automationCoolDownMs = coolDown;
      const other = await newAutomation();
      insertRun(borisId, { status: "done", origin: "automation", originId: other, createdAt: new Date(real()) });
      expect((await engine.start(borisId, { ...ask(), origin: "automation", originId: other, recipe: "task" })).created).toBe(true);
      await engine.idle();
    } finally {
      clock.mockRestore();
      limits.automationCoolDownMs = coolDown;
    }
  });

  it("doesn't start for a routine with fewer requests of the day left than it needs", async () => {
    // The recipe says that it makes two calls at least.
    const routine = async () => engine.start(borisId, { ...ask(), origin: "automation", originId: await newAutomation(), recipe: "task" });
    fake.state.budget = { limit: 5, used: 4 };
    await expect(routine()).rejects.toMatchObject({ statusCode: 429, code: "ai_daily_limit", details: { limit: 5, scope: "person" } });
    expect(app.db.select().from(aiRuns).all()).toEqual([]);
    fake.state.budget = { limit: 5, used: 3 };
    expect((await routine()).created).toBe(true);
    // Somebody who asks in the chat is told what became of it: there the last one may be used. And without a limit, nothing is counted.
    fake.state.budget = { limit: 5, used: 4 };
    expect((await engine.start(borisId, ask())).created).toBe(true);
    fake.state.budget = { limit: 0, used: 100 };
    expect((await routine()).created).toBe(true);
    await engine.idle();
  });

  it("is refused with runs off, without a service, past the day's requests, and to guests unless allowed", async () => {
    // The person's requests of the day, as the service counts them.
    fake.state.budget = { limit: 5, used: 5 };
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 429, code: "ai_daily_limit" });
    fake.state.budget = { limit: 5, used: 4 };
    await settings({ aiAutomations: false });
    const automation = await newAutomation();
    await expect(engine.start(borisId, { ...ask(), origin: "automation", originId: automation, recipe: "task" })).rejects.toMatchObject({ statusCode: 404, code: "not_found" });
    await settings({ aiRuns: false, aiAutomations: true });
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 404, code: "ai_runs_off" });
    await settings({ aiRuns: true });

    engine.withdraw(fake.provider);
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 409, code: "ai_unavailable" });
    const unset = fakeProvider({ available: false });
    engine.provide(unset.provider);
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 409, code: "ai_unavailable" });
    engine.provide(fake.provider);

    app.db.update(users).set({ role: "guest" }).where(eq(users.id, aliceId)).run();
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 403, code: "guest_forbidden" });
    await settings({ aiRunGuests: true });
    // The plugin must let guests in too.
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 403 });
    fake.state.info = { ...fake.state.info, guests: true };
    const { id } = await engine.start(aliceId, ask());
    await engine.idle();
    // Never the web for a guest.
    expect(row(id).input).toMatchObject({ guest: true, web: false });
    await expect(engine.start(aliceId, { ...ask(), origin: "automation", originId: automation, recipe: "task" })).rejects.toMatchObject({ statusCode: 403 });

    // Disabled before its turn came.
    app.db.update(users).set({ role: "member", disabled: true }).where(eq(users.id, aliceId)).run();
    const queued = insertRun(aliceId, { status: "queued" });
    engine.wake();
    expect(row(queued)).toMatchObject({ status: "failed", error: "forbidden" });
  });

  it("cancels a run: at once while it waits its turn, and its call under way", async () => {
    const h = held();
    fake.queue.push(h.script);
    const a = await engine.start(aliceId, ask());
    await until(() => h.signal !== null);
    const b = await engine.start(aliceId, ask());
    expect(row(b.id).status).toBe("queued");

    expect(engine.cancel(borisId, a.id)).toBe(false);
    expect(engine.cancel(aliceId, b.id)).toBe(true);
    expect(row(b.id)).toMatchObject({ status: "cancelled", error: "cancelled", cancelRequested: true });

    expect(engine.cancel(aliceId, a.id)).toBe(true);
    expect(h.signal!.aborted).toBe(true);
    await engine.idle();
    expect(row(a.id)).toMatchObject({ status: "cancelled", error: "cancelled" });
    expect(stepsOf(a.id).map((s) => s.status)).toEqual(["failed", "pending", "pending"]);
    // Over: nothing more to stop.
    expect(engine.cancel(aliceId, a.id)).toBe(false);

    // An administrator may stop anyone's.
    const h2 = held();
    fake.queue.push(h2.script);
    const c = await engine.start(aliceId, ask({}, { originKey: null }));
    expect(row(c.id).status).toBe("running");
    expect(engine.adminCancel(c.id)).toBe(true);
    await engine.idle();
    expect(row(c.id).status).toBe("cancelled");
  });

  it("tries a step again when the service asks to wait, and fails on refusals that don't pass", async () => {
    // Too many requests: the step waits 5 s, then goes on; the refused call isn't counted.
    fake.queue.push(refuse("rate_limited"));
    const a = await engine.start(aliceId, ask());
    await engine.idle();
    const run = row(a.id);
    expect(run).toMatchObject({ status: "waiting", error: "rate_limited", calls: 0 });
    expect(run.notBefore!.getTime() - Date.now()).toBeGreaterThan(3_000);
    expect(run.notBefore!.getTime() - Date.now()).toBeLessThanOrEqual(5_000);
    expect(stepsOf(a.id)[0]).toMatchObject({ status: "pending", error: "rate_limited" });
    expect(engine.state().timerAt).toBe(run.notBefore!.getTime());
    due(a.id);
    await engine.idle();
    expect(row(a.id)).toMatchObject({ status: "done", calls: 2, error: null });

    // The wait the service asks for, up to two minutes; asked for longer, the run fails.
    fake.queue.push(refuse("too_fast", 50_000));
    const b = await engine.start(aliceId, ask());
    await engine.idle();
    expect(row(b.id).notBefore!.getTime() - Date.now()).toBeGreaterThan(45_000);
    fake.queue.push(refuse("rate_limited", 200_000));
    due(b.id);
    await engine.idle();
    expect(row(b.id)).toMatchObject({ status: "failed", error: "rate_limited" });

    // Twice at most, after 5 then 30 seconds.
    fake.queue.push(refuse("down"), refuse("down"), refuse("down"));
    const c = await engine.start(aliceId, ask());
    await engine.idle();
    due(c.id);
    await engine.idle();
    expect(row(c.id).notBefore!.getTime() - Date.now()).toBeGreaterThan(25_000);
    due(c.id);
    await engine.idle();
    expect(row(c.id)).toMatchObject({ status: "failed", error: "down" });
    expect(stepsOf(c.id)[0]).toMatchObject({ status: "failed", error: "down" });

    // What waiting doesn't help: at once (Boris's runs, as Alice's are six an hour).
    for (const kind of ["quota_exhausted", "key", "model", "daily_limit", "refused"] as const) {
      fake.queue.push(refuse(kind));
      const { id } = await engine.start(borisId, ask());
      await engine.idle();
      expect(row(id)).toMatchObject({ status: "failed", error: kind });
    }
    fake.queue.push(() => {
      throw new TypeError("A bug");
    });
    const d = await engine.start(borisId, ask());
    await engine.idle();
    expect(row(d.id)).toMatchObject({ status: "failed", error: "error" });
  });

  it("waits longer for a busy service in a routine's run, which nobody waits for, but not after a call that timed out", async () => {
    const task = async (): Promise<AiRunStart> => ({ ...ask(), origin: "automation", originId: await newAutomation(), recipe: "task" });
    /** Starts a routine's run and lets each of its waits pass: how long each was (ms). */
    const waitsOf = async (refusals: Script[]) => {
      fake.queue.push(...refusals);
      const { id } = await engine.start(borisId, await task());
      const waits: number[] = [];
      for (;;) {
        await engine.idle();
        if (row(id).status !== "waiting") return { id, waits };
        waits.push(row(id).notBefore!.getTime() - Date.now());
        due(id);
      }
    };
    const about = (waits: number[], expected: number[]) => {
      expect(waits).toHaveLength(expected.length);
      expected.forEach((ms, i) => {
        expect(waits[i]).toBeGreaterThan(ms - 3_000);
        expect(waits[i]).toBeLessThanOrEqual(ms + 2_000);
      });
    };
    // Four more tries, after 5 s, 30 s, 3 min and 15 min: the service is back at the last one.
    const a = await waitsOf([refuse("down"), refuse("down"), refuse("rate_limited"), refuse("down")]);
    expect(row(a.id)).toMatchObject({ status: "done", error: null });
    about(a.waits, [5_000, 30_000, 180_000, 900_000]);
    // Then it fails, and its routine's line says that the service was not there.
    const b = await waitsOf(Array.from({ length: 5 }, () => refuse("down")));
    expect(row(b.id)).toMatchObject({ status: "failed", error: "down" });
    expect(b.waits).toHaveLength(4);

    // The wait the service asks for, up to 15 minutes; asked for longer, the run fails.
    const c = await waitsOf([refuse("rate_limited", 300_000)]);
    expect(row(c.id)).toMatchObject({ status: "done", error: null });
    about(c.waits, [300_000]);
    const d = await waitsOf([refuse("too_fast", 901_000)]);
    expect(row(d.id)).toMatchObject({ status: "failed", error: "too_fast" });
    expect(d.waits).toEqual([]);

    // A call that timed out was paid for: twice at most, as in the chat, also after other refusals.
    const e = await waitsOf(Array.from({ length: 3 }, () => refuse("timeout")));
    expect(row(e.id)).toMatchObject({ status: "failed", error: "timeout" });
    about(e.waits, [5_000, 30_000]);
    const f = await waitsOf([refuse("down"), refuse("down"), refuse("timeout")]);
    expect(row(f.id)).toMatchObject({ status: "failed", error: "timeout" });
    expect(f.waits).toHaveLength(2);

    // A run of the chat, where someone waits, keeps its two tries and its two minutes.
    fake.queue.push(refuse("rate_limited", 300_000));
    const g = await engine.start(aliceId, ask());
    await engine.idle();
    expect(row(g.id)).toMatchObject({ status: "failed", error: "rate_limited" });
  });

  it("keeps a run within its calls, its text and its time", async () => {
    await settings({ aiRunCalls: 3 });
    const a = await engine.start(aliceId, ask({ calls: 4 }));
    await engine.idle();
    expect(row(a.id)).toMatchObject({ status: "failed", error: "call_limit", calls: 3 });
    expect(fake.calls).toHaveLength(3);

    const b = await engine.start(aliceId, ask({ question: "x".repeat(60_000) }));
    await engine.idle();
    expect(row(b.id)).toMatchObject({ status: "failed", error: "too_long", calls: 0 });

    // Its turn didn't come within a day (the server was off): it neither starts nor goes on.
    const yesterday = new Date(Date.now() - 25 * 3600_000);
    const late = insertRun(aliceId, { status: "queued", createdAt: yesterday });
    const cut = insertRun(borisId, { status: "queued", createdAt: yesterday, startedAt: yesterday });
    engine.wake();
    expect(row(late)).toMatchObject({ status: "expired", error: "too_late" });
    expect(row(cut)).toMatchObject({ status: "expired", error: "time_limit" });
  });

  it("counts the time a run works, not the time it waits", async () => {
    const minutes = (id: string, seq: number, n: number) =>
      app.db
        .update(aiRunSteps)
        .set({ durationMs: n * 60_000 })
        .where(and(eq(aiRunSteps.runId, id), eq(aiRunSteps.seq, seq)))
        .run();
    /** A run that worked a moment, then waits for the service; it started two hours ago. */
    const waiting = async () => {
      const h = held();
      fake.queue.push(h.script);
      const { id } = await engine.start(aliceId, ask());
      await until(() => h.signal !== null);
      await new Promise((resolve) => setTimeout(resolve, 20));
      engine.withdraw(fake.provider);
      await engine.idle();
      app.db.update(aiRuns).set({ startedAt: new Date(Date.now() - 2 * 3600_000) }).where(eq(aiRuns.id, id)).run();
      return id;
    };

    // Two hours of waiting, and hardly any work of its twenty minutes: it goes on.
    const a = await waiting();
    expect(stepsOf(a)[0]).toMatchObject({ status: "pending", calls: 1 });
    expect(stepsOf(a)[0]!.durationMs).toBeGreaterThanOrEqual(15);
    // The time of a try counts for the next: fifteen minutes so far leave five.
    minutes(a, 0, 15);
    fake.calls.length = 0;
    const before = Date.now();
    engine.provide(fake.provider);
    await engine.idle();
    expect(row(a)).toMatchObject({ status: "done", error: null });
    expect(fake.calls[0]!.deadlineMs - before).toBeGreaterThan(4.9 * 60_000);
    expect(fake.calls[0]!.deadlineMs - before).toBeLessThan(5.1 * 60_000);
    expect(stepsOf(a)[0]).toMatchObject({ status: "done", calls: 2 });
    expect(stepsOf(a)[0]!.durationMs).toBeGreaterThanOrEqual(15 * 60_000);

    // Its twenty minutes of work used up, over all its steps.
    const b = await waiting();
    minutes(b, 0, 12);
    minutes(b, 1, 8);
    engine.provide(fake.provider);
    expect(row(b)).toMatchObject({ status: "expired", error: "time_limit" });

    // Used up during a call.
    const c = await waiting();
    app.db
      .update(aiRunSteps)
      .set({ durationMs: 20 * 60_000 - 50 })
      .where(and(eq(aiRunSteps.runId, c), eq(aiRunSteps.seq, 0)))
      .run();
    const h = held();
    fake.queue.push(h.script);
    engine.provide(fake.provider);
    await engine.idle();
    expect(h.signal!.aborted).toBe(true);
    expect(row(c)).toMatchObject({ status: "expired", error: "time_limit" });
  });

  it("doesn't stop the step that only puts the result together when its time ends", async () => {
    await engine.stop();
    const closing: AiRecipe = {
      ...recipe,
      closes: ({ kind }) => kind === "check",
      async run(ctx) {
        if (ctx.step.kind === "check") await new Promise((resolve) => setTimeout(resolve, Math.max(0, ctx.deadlineMs - Date.now()) + 50));
        return recipe.run(ctx);
      },
    };
    engine = createAiRuns(app, { recipes: { answer: closing, task: closing } });
    engines.push(engine);
    engine.provide(fake.provider);
    fake.queue.push(refuse("down"));
    const { id } = await engine.start(aliceId, ask());
    await engine.idle();
    app.db
      .update(aiRunSteps)
      .set({ durationMs: 20 * 60_000 - 500 })
      .where(and(eq(aiRunSteps.runId, id), eq(aiRunSteps.seq, 0)))
      .run();
    due(id);
    await engine.idle();
    expect(row(id)).toMatchObject({ status: "done", error: null, result: { text: "Answer 3" } });
  });

  it("makes so many calls at once, and one with Ollama", async () => {
    const two = slow();
    fake.queue.push(() => ({ text: "The plan", ended: "ok" }), ...Array.from({ length: 5 }, () => two.script));
    const a = await engine.start(aliceId, ask({ together: "all", calls: 5 }));
    await engine.idle();
    expect(row(a.id)).toMatchObject({ status: "done", calls: 6 });
    expect(two.most).toBe(2);

    fake.state.info = { ...fake.state.info, provider: "ollama" };
    const one = slow();
    fake.queue.push(() => ({ text: "The plan", ended: "ok" }), ...Array.from({ length: 5 }, () => one.script));
    const b = await engine.start(aliceId, ask({ together: "all", calls: 5 }));
    await engine.idle();
    expect(row(b.id)).toMatchObject({ status: "done", calls: 6 });
    expect(one.most).toBe(1);
  });

  it("stops a step's other calls when one is refused, before the run ends or waits", async () => {
    // Five calls, two at a time; the first is refused while the second is at work, which takes a moment to stop.
    const other = slow(5_000, 100);
    const plan: Script = () => ({ text: "The plan", ended: "ok" });
    fake.queue.push(plan, refuseLater("quota_exhausted"), other.script);
    const a = await engine.start(aliceId, ask({ together: "all", calls: 5 }));
    const b = await engine.start(aliceId, ask());
    await until(() => fake.calls.length === 3);
    expect(fake.calls[2]!.signal.aborted).toBe(false);
    await until(() => fake.calls[2]!.signal.aborted);
    // Not over, and its place not free, until the other call has stopped.
    expect(row(a.id).status).toBe("running");
    expect(row(b.id).status).toBe("queued");
    expect(other.stopped).toBe(0);
    await until(() => row(a.id).status !== "running");
    expect(other.stopped).toBe(1);
    expect(row(a.id)).toMatchObject({ status: "failed", error: "quota_exhausted", calls: 2 });
    expect(stepsOf(a.id)[1]).toMatchObject({ status: "failed", error: "quota_exhausted", calls: 1 });
    await engine.idle();
    // The three that waited were never sent: after the plan and two calls, the next run's two.
    expect(row(b.id).status).toBe("done");
    expect(fake.calls.map((c) => c.system)).toEqual(["Plan.", "Draft.", "Draft.", "Plan.", "Draft."]);

    // Asked to slow down: the step waits with no call left at work, and starts again with all of them.
    fake.calls.length = 0;
    const slowed = slow(5_000, 20);
    fake.queue.push(plan, slowed.script, refuseLater("rate_limited"));
    const c = await engine.start(aliceId, ask({ together: "all", calls: 4 }));
    await engine.idle();
    expect(row(c.id)).toMatchObject({ status: "waiting", error: "rate_limited" });
    expect(slowed).toMatchObject({ now: 0, stopped: 1 });
    expect(fake.calls).toHaveLength(3);
    due(c.id);
    await engine.idle();
    expect(row(c.id).status).toBe("done");
    expect(fake.calls).toHaveLength(7);

    // A step that goes on without the refused call sends no other either.
    fake.calls.length = 0;
    fake.queue.push(plan, refuseLater("key"), slow(80).script);
    const d = await engine.start(aliceId, ask({ together: "each", calls: 5 }));
    await engine.idle();
    expect(row(d.id)).toMatchObject({ status: "done", calls: 2 });
    expect(fake.calls).toHaveLength(3);

    // One that no longer looks at its other calls leaves no error behind (the test run fails on an unhandled one).
    fake.queue.push(plan, refuseLater("key"), slow(5_000).script);
    const e = await engine.start(aliceId, ask({ together: "in turn", calls: 4 }));
    await engine.idle();
    expect(row(e.id)).toMatchObject({ status: "failed", error: "key", calls: 2 });
  });

  it("stops the calls a step didn't wait for, and doesn't wait forever for one that won't stop", async () => {
    const left = slow(5_000, 20);
    fake.queue.push(() => ({ text: "The plan", ended: "ok" }), slow(10).script, left.script, left.script, left.script, left.script);
    const a = await engine.start(aliceId, ask({ together: "first", calls: 5 }));
    await engine.idle();
    expect(row(a.id)).toMatchObject({ status: "done", stepIndex: 3 });
    // After the plan and the one that answered: the other at work, and at most the one that took its place.
    expect(fake.calls.length).toBeLessThanOrEqual(4);
    expect(left).toMatchObject({ now: 0, stopped: fake.calls.length - 2 });
    fake.queue.length = 0;

    // A service that ignores being told to stop: the run is over a few seconds later all the same.
    let deaf: AbortSignal | null = null;
    fake.queue.push(
      (req) =>
        new Promise<AiCompleteResult>(() => {
          deaf = req.signal;
        }),
    );
    const b = await engine.start(aliceId, ask());
    await until(() => deaf !== null);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    expect(engine.cancel(aliceId, b.id)).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(row(b.id)).toMatchObject({ status: "running", cancelRequested: true });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(row(b.id)).toMatchObject({ status: "cancelled", error: "cancelled" });
    expect(engine.state().active).toEqual([]);
  });

  it("waits for the AI service when its plugin restarts, up to ten minutes", async () => {
    const h = held();
    fake.queue.push(h.script);
    const a = await engine.start(aliceId, ask());
    await until(() => h.signal !== null);
    engine.withdraw(fake.provider);
    expect(h.signal!.aborted).toBe(true);
    await engine.idle();
    const run = row(a.id);
    expect(run).toMatchObject({ status: "waiting", error: "provider_unavailable", attempts: 0 });
    expect(run.notBefore!.getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
    expect(stepsOf(a.id)[0]).toMatchObject({ status: "pending" });
    expect(engine.state()).toMatchObject({ active: [], provider: false, timerAt: run.notBefore!.getTime() });

    // Back (its settings changed): the run goes on at once.
    const next = fakeProvider();
    engine.provide(next.provider);
    await engine.idle();
    expect(row(a.id).status).toBe("done");
    expect(next.calls).toHaveLength(2);

    // A new service while a call is under way: the call is made again with it.
    const h2 = held();
    next.queue.push(h2.script);
    const b = await engine.start(aliceId, ask());
    await until(() => h2.signal !== null);
    const third = fakeProvider();
    engine.provide(third.provider);
    await engine.idle();
    expect(row(b.id).status).toBe("done");
    expect(third.calls).toHaveLength(2);

    // Gone for good: after ten minutes the run fails.
    const h3 = held();
    third.queue.push(h3.script);
    const c = await engine.start(aliceId, ask());
    await until(() => h3.signal !== null);
    engine.withdraw(third.provider);
    await engine.idle();
    due(c.id);
    engine.wake();
    expect(row(c.id)).toMatchObject({ status: "failed", error: "provider_unavailable" });
  });

  it("goes on after a restart where it stopped, and gives up after three", async () => {
    const h = held();
    fake.queue.push(() => ({ text: "The plan", ended: "ok" }), h.script);
    const a = await engine.start(aliceId, ask());
    await until(() => h.signal !== null);
    // Stopping the server puts the run back in the queue, without counting it as a restart.
    await engine.stop();
    expect(row(a.id)).toMatchObject({ status: "queued", attempts: 0, stepIndex: 1 });
    expect(stepsOf(a.id).map((s) => s.status)).toEqual(["done", "pending", "pending"]);

    // A crash leaves it as it was under way.
    app.db.update(aiRuns).set({ status: "running" }).where(eq(aiRuns.id, a.id)).run();
    app.db
      .update(aiRunSteps)
      .set({ status: "running" })
      .where(and(eq(aiRunSteps.runId, a.id), eq(aiRunSteps.seq, 1)))
      .run();
    const delivered: string[] = [];
    const worn = insertRun(aliceId, { status: "running", attempts: 2 });
    const cut = insertRun(borisId, { status: "delivering", origin: "automation", originId: await newAutomation() });
    const waiting = insertRun(aliceId, { status: "waiting", error: "rate_limited", notBefore: new Date(Date.now() + 60_000) });

    const restarted = newEngine();
    restarted.deliverWith("automation", async (run) => void delivered.push(run.id));
    const finished: string[] = [];
    restarted.on((e) => e.type === "finished" && finished.push(`${e.run.id}:${e.run.status}`));
    const service = fakeProvider();
    restarted.provide(service.provider);
    await restarted.idle();

    // The plan isn't asked again: the run goes on with its draft.
    expect(row(a.id)).toMatchObject({ status: "done", attempts: 1 });
    expect(service.calls.map((c) => c.system)).toEqual(["Draft."]);
    expect(restarted.get(aliceId, a.id)!.result).toEqual({ text: "Answer 1" });
    expect(row(worn)).toMatchObject({ status: "failed", error: "interrupted", attempts: 3 });
    expect(stepsOf(worn)[0]).toMatchObject({ status: "failed", error: "interrupted" });
    // Handed over or not, it never is twice.
    expect(row(cut)).toMatchObject({ status: "failed", error: "delivery_interrupted" });
    expect(delivered).toEqual([]);
    expect(row(waiting)).toMatchObject({ status: "waiting", error: "rate_limited" });
    expect(finished).toEqual(expect.arrayContaining([`${worn}:failed`, `${cut}:failed`, `${a.id}:done`]));
  });

  it("hands an automation's result over once before it is done", async () => {
    const automation = await newAutomation();
    const delivered: { id: string; status: string; result: unknown }[] = [];
    engine.deliverWith("automation", async (run) => void delivered.push({ id: run.id, status: run.status, result: run.result }));
    const events: string[] = [];
    engine.on((e) => events.push(`${e.type}:${e.run.status}`));
    const a = await engine.start(borisId, { ...ask(), origin: "automation", originId: automation, originKey: "claim-1", recipe: "task" });
    await engine.idle();
    expect(delivered).toEqual([{ id: a.id, status: "delivering", result: { text: "Answer 2" } }]);
    expect(row(a.id).status).toBe("done");
    expect(events).toEqual(["started:queued", "finished:done"]);

    // The automation couldn't take it.
    engine.deliverWith("automation", async () => {
      throw new Error("No");
    });
    const b = await engine.start(borisId, { ...ask(), origin: "automation", originId: await newAutomation(), originKey: "claim-2", recipe: "task" });
    await engine.idle();
    expect(row(b.id)).toMatchObject({ status: "failed", error: "delivery_failed" });

    // Its automation deleted before its turn came: cancelled, then deleted with the automation's other runs.
    const ended: unknown[] = [];
    engine.on((e) => e.type === "finished" && ended.push(e.run));
    const gone = insertRun(borisId, { status: "queued", origin: "automation", originId: randomUUID() });
    engine.wake();
    expect(ended).toMatchObject([{ id: gone, status: "cancelled", error: "gone" }]);
    expect(app.db.select().from(aiRuns).where(eq(aiRuns.id, gone)).get()).toBeUndefined();
  });

  it("deletes runs with their steps and proposals, and with their owner", async () => {
    const a = await engine.start(aliceId, ask({ propose: true }));
    const b = await engine.start(aliceId, ask({ propose: true }));
    await engine.idle();
    expect(engine.delete(borisId, { id: a.id })).toBe(0);
    expect(engine.delete(aliceId, { id: a.id })).toBe(1);
    expect(stepsOf(a.id)).toEqual([]);
    expect(app.db.select().from(aiRunProposals).where(eq(aiRunProposals.runId, a.id)).all()).toEqual([]);

    // A run under way is stopped first.
    const h = held();
    fake.queue.push(h.script);
    const c = await engine.start(aliceId, ask());
    await until(() => h.signal !== null);
    const chat = row(c.id).originId;
    expect(engine.delete(aliceId, { origin: "chat", originId: chat })).toBe(1);
    expect(h.signal!.aborted).toBe(true);
    await engine.idle();
    expect(app.db.select().from(aiRuns).where(eq(aiRuns.id, c.id)).get()).toBeUndefined();

    // Deleting the account deletes the rest.
    expect((await alice.request("DELETE", "/api/auth/me", { password: "alice-password" })).statusCode).toBe(200);
    expect(app.db.select().from(aiRuns).where(eq(aiRuns.userId, aliceId)).all()).toEqual([]);
    expect(stepsOf(b.id)).toEqual([]);
    expect(app.db.select().from(aiRunProposals).all()).toEqual([]);
  });

  it("keeps the last runs of each automation and clears what finished runs read", async () => {
    const automation = await newAutomation();
    const now = Date.now();
    const kept: string[] = [];
    for (let i = 0; i < 25; i++) {
      const id = insertRun(borisId, { status: "done", origin: "automation", originId: automation, createdAt: new Date(now - (25 - i) * 60_000), finishedAt: new Date(now - 1000) });
      if (i >= 5) kept.push(id);
    }
    const open = insertRun(borisId, { status: "waiting", origin: "automation", originId: automation, createdAt: new Date(now - 3600_000), notBefore: new Date(now + 60_000) });
    const orphan = insertRun(borisId, { status: "failed", origin: "automation", originId: randomUUID() });
    const old = insertRun(aliceId, { status: "done", finishedAt: new Date(now - 8 * 24 * 3600_000), detail: "Read long ago" });
    const recent = insertRun(aliceId, { status: "done", finishedAt: new Date(now - 24 * 3600_000), detail: "Read yesterday" });

    newEngine().wake();
    const left = app.db
      .select({ id: aiRuns.id })
      .from(aiRuns)
      .where(eq(aiRuns.originId, automation))
      .all()
      .map((r) => r.id);
    expect(left.sort()).toEqual([...kept, open].sort());
    expect(app.db.select().from(aiRuns).where(eq(aiRuns.id, orphan)).get()).toBeUndefined();
    expect(stepsOf(old)[0]).toMatchObject({ detail: null, output: { plan: "kept" } });
    expect(stepsOf(recent)[0]!.detail).toBe("Read yesterday");

    expect(engine.forget("automation", automation)).toBe(21);
  });

  it("clears by its timer what a finished run read, once its days are over", async () => {
    // The engine has long started: only its timer can do it.
    const { id } = await engine.start(aliceId, ask());
    await engine.idle();
    const DAY = 24 * 3600_000;
    const finished = row(id).finishedAt!.getTime();
    expect(stepsOf(id)[0]!.detail).toBe("What the plan read.");
    expect(engine.state().timerAt).toBe(finished + 7 * DAY);

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    engine.wake();
    vi.advanceTimersByTime(7 * DAY - 60_000);
    expect(stepsOf(id)[0]!.detail).toBe("What the plan read.");
    expect(engine.state().timerAt).not.toBeNull();
    vi.advanceTimersByTime(10 * 60_000);
    expect(stepsOf(id)[0]).toMatchObject({ detail: null, output: { plan: "Answer 1" } });
    expect(row(id).status).toBe("done");
    expect(engine.state().timerAt).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    // It couldn't be cleared: tried again minutes later, not at once.
    const stuck = insertRun(aliceId, { status: "done", finishedAt: new Date(Date.now() - 8 * DAY), detail: "Read long ago" });
    app.db.run(sql`CREATE TRIGGER keep_detail BEFORE UPDATE OF detail ON ai_run_steps BEGIN SELECT RAISE(ABORT, 'no'); END`);
    const warn = vi.spyOn(app.log, "warn").mockImplementation(() => {});
    engine.wake();
    expect(engine.state().timerAt! - Date.now()).toBe(5 * 60_000);
    vi.advanceTimersByTime(16 * 60_000);
    expect(warn).toHaveBeenCalledTimes(4);
    app.db.run(sql`DROP TRIGGER keep_detail`);
    vi.advanceTimersByTime(5 * 60_000);
    expect(stepsOf(stuck)[0]!.detail).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    // With runs off too, and at once when administrators keep it for fewer days.
    vi.useRealTimers();
    const recent = insertRun(aliceId, { status: "done", finishedAt: new Date(Date.now() - 3 * DAY), detail: "Read three days ago" });
    await settings({ aiRuns: false });
    expect(stepsOf(recent)[0]!.detail).toBe("Read three days ago");
    expect(engine.state().timerAt).not.toBeNull();
    await settings({ aiRunKeepDays: 2 });
    expect(stepsOf(recent)[0]!.detail).toBeNull();
    expect(engine.state().timerAt).toBeNull();
  });

  it("clears what an automation gave a run to read as well", async () => {
    const DAY = 24 * 3600_000;
    const input = (request: Record<string, unknown>) => ({
      request,
      effort: "default",
      locale: "fr",
      guest: false,
      web: false,
      limits: { calls: 12, ms: 20 * 60_000, charsPerCall: 60_000, callsParallel: 2 },
    });
    const originId = await newAutomation();
    const task = { instructions: "Sum up.", data: [{ title: "Row", text: "Private words" }], rowUrl: "https://example.org/", web: true };
    const run = (finishedAt: Date | null, status: "done" | "failed" | "waiting" = "done") =>
      insertRun(borisId, { origin: "automation", originId, recipe: "task", status, input: input(task), finishedAt, notBefore: finishedAt ? null : new Date(Date.now() + DAY) });
    const now = Date.now();
    const old = run(new Date(now - 8 * DAY));
    const failed = run(new Date(now - 7 * DAY - 1000), "failed");
    const recent = run(new Date(now - 6 * DAY));
    const open = run(null, "waiting");
    engine.wake();
    for (const id of [old, failed]) expect(row(id).input).toEqual(input({ instructions: "Sum up.", web: true }));
    for (const id of [recent, open]) expect(row(id).input).toEqual(input(task));
    // The next one has its time, without any step that kept something.
    expect(engine.state().timerAt).toBe(row(recent).finishedAt!.getTime() + 7 * DAY);
  });

  it("arms no timer while nothing waits, and none with runs off", async () => {
    engine.wake();
    expect(engine.state()).toMatchObject({ active: [], timerAt: null, provider: true });
    const done = await engine.start(aliceId, ask({ noDetail: true }));
    await engine.idle();
    expect(row(done.id).status).toBe("done");
    expect(engine.state().timerAt).toBeNull();

    fake.queue.push(refuse("rate_limited"));
    const waiting = await engine.start(aliceId, ask({ noDetail: true }));
    await engine.idle();
    expect(engine.state().timerAt).toBe(row(waiting.id).notBefore!.getTime());

    // Runs turned off: what waits is cancelled, and nothing is set.
    await settings({ aiRuns: false });
    expect(row(waiting.id)).toMatchObject({ status: "cancelled", error: "runs_off" });
    expect(engine.state().timerAt).toBeNull();
  });

  it("has its settings off by default, and refuses web domains that aren't one", async () => {
    const fresh = await makeApp();
    try {
      expect(getInstanceSettings(fresh.db)).toMatchObject({
        aiRuns: false,
        aiAutomations: false,
        aiRunGuests: false,
        aiWeb: false,
        aiWebAllow: [],
        aiWebDeny: [],
        aiRunsPerDay: 10,
        aiAutomationsPerDay: 10,
        aiRunCalls: 12,
        aiRunMinutes: 20,
        aiRunsParallel: 1,
        aiCallsParallel: 2,
        aiRunKeepDays: 7,
      });
    } finally {
      await fresh.close();
    }
    const refused = await boris.put("/api/admin/settings", { aiWebDeny: ["example.org", "203.0.113.0/24"] });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().message).toContain("203.0.113.0/24");
    expect(getInstanceSettings(app.db).aiWebDeny).toEqual([]);
    const saved = await boris.put("/api/admin/settings", { aiWeb: true, aiWebAllow: ["*.example.org", "https://news.example.com/a"], aiWebDeny: ["2001:db8::1"] });
    expect(saved.statusCode).toBe(200);
    expect(saved.json().settings).toMatchObject({ aiWeb: true, aiWebAllow: ["*.example.org", "https://news.example.com/a"], aiWebDeny: ["2001:db8::1"] });
    expect((await boris.put("/api/admin/settings", { aiRunsParallel: 4 })).statusCode).toBe(400);
    // Settings that can't be read keep runs off.
    app.db
      .update(instanceSettings)
      .set({ config: { aiRuns: true, aiWeb: true, aiRunsPerDay: "many" } })
      .run();
    expect(getInstanceSettings(app.db)).toMatchObject({ aiRuns: false, aiAutomations: false, aiWeb: false, aiRunGuests: false });
    await expect(engine.start(aliceId, ask())).rejects.toMatchObject({ statusCode: 404 });
  });

  it("stops the runs under way and those waiting as soon as administrators turn runs off", async () => {
    const h = held();
    fake.queue.push(h.script);
    const a = await engine.start(aliceId, ask());
    await until(() => h.signal !== null);
    const b = await engine.start(borisId, ask());
    await settings({ aiRuns: false });
    expect(h.signal!.aborted).toBe(true);
    expect(row(b.id)).toMatchObject({ status: "cancelled", error: "runs_off" });
    // On again at once: what was stopped stays so.
    await settings({ aiRuns: true });
    await engine.idle();
    expect(row(a.id)).toMatchObject({ status: "cancelled", error: "runs_off", stepIndex: 0 });
    expect(row(b.id).status).toBe("cancelled");
    expect(fake.calls).toHaveLength(1);

    // AI automations alone: their runs, not those of the chat.
    const h2 = held();
    fake.queue.push(h2.script);
    const task = async (): Promise<AiRunStart> => ({ ...ask(), origin: "automation", originId: await newAutomation(), recipe: "task" });
    const c = await engine.start(borisId, await task());
    await until(() => h2.signal !== null);
    const d = await engine.start(borisId, await task());
    const e = await engine.start(aliceId, ask());
    await settings({ aiAutomations: false });
    expect(h2.signal!.aborted).toBe(true);
    expect(row(d.id)).toMatchObject({ status: "cancelled", error: "runs_off" });
    await engine.idle();
    expect(row(c.id)).toMatchObject({ status: "cancelled", error: "runs_off" });
    expect(row(e.id).status).toBe("done");

    // A stopped engine no longer listens.
    await engine.stop();
    await settings({ aiRuns: false });
    expect(engine.state().stopped).toBe(true);
  });

  it("stops a run whose owner may no longer have it", async () => {
    const person = (values: Partial<typeof users.$inferInsert>) => app.db.update(users).set(values).where(eq(users.id, aliceId)).run();
    /** A run held at its first call while `change` happens. */
    const during = async (change: () => unknown) => {
      const h = held();
      fake.queue.push(h.script);
      fake.calls.length = 0;
      const { id } = await engine.start(aliceId, ask());
      await until(() => h.signal !== null);
      await change();
      h.release();
      await engine.idle();
      return id;
    };

    // Disabled, or made a guest where guests have no runs: before the next step.
    const a = await during(() => person({ disabled: true }));
    expect(row(a)).toMatchObject({ status: "failed", error: "forbidden", stepIndex: 1, result: null });
    expect(fake.calls).toHaveLength(1);
    person({ disabled: false });
    const b = await during(() => person({ role: "guest" }));
    expect(row(b)).toMatchObject({ status: "failed", error: "forbidden", stepIndex: 1 });
    person({ role: "member" });

    // And before the next call of a step.
    fake.queue.push(() => ({ text: "The plan", ended: "ok" }), () => {
      person({ disabled: true });
      return { text: "Drafted", ended: "ok" };
    });
    fake.calls.length = 0;
    const c = await engine.start(aliceId, ask({ calls: 3 }));
    await engine.idle();
    expect(row(c.id)).toMatchObject({ status: "failed", error: "forbidden", stepIndex: 1 });
    expect(fake.calls).toHaveLength(2);
    person({ disabled: false });

    // Guests may have runs, but never the web: also when they became one after the start.
    await settings({ aiRunGuests: true, aiWeb: true });
    fake.state.info = { ...fake.state.info, guests: true };
    given.length = 0;
    const d = await during(() => person({ role: "guest" }));
    expect(row(d)).toMatchObject({ status: "done", input: { guest: false, web: true } });
    expect(given.map((g) => [g.step, g.input.guest, g.input.web])).toEqual([
      ["plan", false, true],
      ["draft", true, false],
      ["check", true, false],
    ]);
    // Nor any run while guests are turned off.
    const e = await during(() => settings({ allowGuests: false }));
    expect(row(e)).toMatchObject({ status: "failed", error: "forbidden", stepIndex: 1 });
    await settings({ allowGuests: true });
    // Nor anyone once administrators turned it off.
    person({ role: "member" });
    given.length = 0;
    await during(() => settings({ aiWeb: false }));
    expect(given.map((g) => g.input.web)).toEqual([true, false, false]);
  });
});

/** A run written as the engine would have, in some state. */
function insertRun(
  userId: string,
  values: Partial<typeof aiRuns.$inferInsert> & { detail?: string } = {},
): string {
  const id = randomUUID();
  const { detail, ...run } = values;
  const input = { request: { question: "Earlier" }, effort: "default", locale: "fr", guest: false, web: false, limits: { calls: 12, ms: 20 * 60_000, charsPerCall: 60_000, callsParallel: 2 } };
  app.db
    .insert(aiRuns)
    .values({ id, userId, origin: "chat", originId: `chat-${randomUUID()}`, recipe: "answer", input, ...run })
    .run();
  app.db
    .insert(aiRunSteps)
    .values(
      ["plan", "draft", "check"].map((kind, seq) => ({
        id: randomUUID(),
        runId: id,
        seq,
        kind,
        status: values.status === "running" && seq === 0 ? ("running" as const) : values.status === "done" ? ("done" as const) : ("pending" as const),
        ...(seq === 0 && detail ? { detail, output: { plan: "kept" } } : {}),
      })),
    )
    .run();
  return id;
}

/** Makes a run due now, as if its wait were over, and wakes the engine. */
function due(id: string) {
  app.db
    .update(aiRuns)
    .set({ notBefore: new Date(Date.now() - 1) })
    .where(eq(aiRuns.id, id))
    .run();
  engine.wake();
}

/** An automation of Boris's, on a new database. */
async function newAutomation(): Promise<string> {
  const space = await boris.personalWorkspace();
  const db = (await boris.post("/api/databases", { workspaceId: space, parentId: null, title: "Sorties" })).json().database.id;
  const res = await boris.post(`/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [{ type: "open", url: "/page/x" }] });
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json().automation.id;
}

import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, max, min, notInArray, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  AI_EFFORT_LEVELS,
  AI_RECIPES,
  AI_RUN_LIMITS,
  AI_RUN_OPEN_STATUSES,
  AI_RUN_ORIGINS,
  aiRunMs,
  DEFAULT_LOCALE,
  isAiEffortLevel,
  isLocale,
  isOpenAiRun,
  LOCALES,
  t,
  type AiEffortLevel,
  type AiRunLive,
  type AiRunOrigin,
  type AiRunStatus,
  type AiRunStepStatus,
  type AiRunStepView,
  type AiRunSummary,
  type AiRunUsage,
  type AiRunView,
  type InstanceSettings,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { aiRunProposals, aiRunSteps, aiRuns, automations, users } from "./db/schema.js";
import { HttpError, notFound, parseBody } from "./http.js";
import { guestForbidden } from "./guests.js";
import { getInstanceSettings } from "./settings.js";
import { aiFence } from "./ai-fence.js";
import { pageFetcher } from "./ai-web.js";
import { AI_RECIPES as DEFAULT_RECIPES } from "./ai-recipes.js";
import {
  AI_PASSING_ERRORS,
  AiRunLimitError,
  providerErrorOf,
  type AiProgress,
  type AiProposalDraft,
  type AiProvider,
  type AiRecipe,
  type AiRecipes,
  type AiRunInput,
  type AiRunRecord,
  type AiRunStart,
  type AiStepContext,
  type AiStepPlan,
  type AiStepRecord,
} from "./ai-types.js";

/**
 * AI runs: a model's work on a request in several steps (see the recipes, ai-recipes.ts), on the server, so that it
 * goes on when the tab is closed and survives a restart.
 *
 * - One worker, woken by events (a run started or ended, the AI service came back) and by one timer for the earliest
 *   run that waits: no timer while nothing waits (and none at all with runs off).
 * - `aiRunsParallel` runs at once; inside a run, `aiCallsParallel` model calls at once (one with Ollama).
 * - A step's output and the run's next step are written together. A restart sends the runs that were under way back
 *   to the queue (the step they were on starts again: steps don't change the workspace); after AI_RUN_LIMITS.attempts
 *   restarts a run fails ("interrupted"). A run found handing over its result is failed, never handed over twice.
 * - A refusal that passes (the service asks to slow down, is down, took too long) tries the step again twice, after 5 s
 *   and 30 s or the wait the service asked for (up to 2 minutes), while the run waits and leaves its place to others.
 *   The others (no credit, a refused key, an unknown model, the day's requests used up) fail the run.
 * - The AI service is provided by the assistant plugin, which restarts when its settings change: its calls under way
 *   are stopped, the step goes back to the queue without counting, and the run waits up to 10 minutes for it.
 * - Progress goes to the owner's open tabs (LiveEvent "ai_run", at most once a second); what the model is writing is
 *   kept in memory only (AiRunView.live).
 */

const DAY = 24 * 3600_000;
const HOUR = 3600_000;
/** The longest a model's answer is kept by default, in characters. */
const ANSWER_CHARS = 30_000;
/** The longest the worker's timer is set for (a later time is checked again then). */
const TIMER_MAX = 6 * HOUR;
/** The most runs a list gives. */
const LIST_MAX = 200;

/** Why a run under way is stopped (the reason of its AbortSignal). */
class RunStop extends Error {
  constructor(
    public why: "cancel" | "off" | "provider" | "deadline" | "stop" | "deleted",
    public code: string | null,
  ) {
    super(code ?? why);
  }
}

/** A run being worked on. */
interface Active {
  userId: string;
  origin: AiRunOrigin;
  controller: AbortController;
  provider: AiProvider;
  live: AiRunLive | null;
}

/** Something that happened to a run, for the activity log and notices. */
export type AiRunEvent = { type: "started"; run: AiRunRecord } | { type: "finished"; run: AiRunRecord };

/** What a run's `input` column holds (an unreadable one fails the run). */
const runInputSchema = z.object({
  request: z.record(z.string(), z.unknown()),
  effort: z.enum(AI_EFFORT_LEVELS),
  locale: z.enum(LOCALES),
  guest: z.boolean(),
  web: z.boolean(),
  limits: z.object({
    calls: z.number().int().min(1),
    ms: z.number().int().min(1),
    charsPerCall: z.number().int().min(1),
    callsParallel: z.number().int().min(1),
  }),
});

const startSchema = z.object({
  origin: z.enum(AI_RUN_ORIGINS),
  originId: z.string().min(1).max(200),
  originKey: z.string().min(1).max(200).nullable().optional(),
  recipe: z.enum(AI_RECIPES),
  request: z.unknown(),
  effort: z.enum(AI_EFFORT_LEVELS).optional(),
  locale: z.enum(LOCALES).optional(),
});

const proposalSchema = z.object({
  tool: z.string().min(1).max(64),
  targetId: z.string().max(200).nullable().optional(),
  arguments: z.record(z.string(), z.unknown()),
  summary: z.string().max(1000).optional(),
});

const OPEN = AI_RUN_OPEN_STATUSES as unknown as AiRunStatus[];
const WAITING: AiRunStatus[] = ["queued", "waiting"];

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Whether an error is SQLite's refusal of a second row with the same unique key. */
const isUniqueError = (err: unknown) => err instanceof Error && /UNIQUE constraint failed/i.test(err.message);

/** At most `size` at once; a wait is given up when the signal aborts. */
function gate(size: number) {
  let free = size;
  const queue: (() => void)[] = [];
  return {
    async take(signal: AbortSignal) {
      if (signal.aborted) throw signal.reason;
      if (free > 0) {
        free--;
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          signal.removeEventListener("abort", stop);
          resolve();
        };
        const stop = () => {
          const i = queue.indexOf(go);
          if (i >= 0) queue.splice(i, 1);
          reject(signal.reason);
        };
        queue.push(go);
        signal.addEventListener("abort", stop, { once: true });
      });
    },
    give() {
      const next = queue.shift();
      if (next) next();
      else free++;
    },
  };
}

/** Start times kept in memory, so that deleting runs doesn't give back the right to start new ones. */
function startLog() {
  const times = new Map<string, number[]>();
  return {
    add(key: string, at: number) {
      const list = (times.get(key) ?? []).filter((t) => at - t < DAY);
      list.push(at);
      times.set(key, list);
      if (times.size > 5000) for (const [k, l] of times) if (!l.some((t) => at - t < DAY)) times.delete(k);
    },
    /** Starts since `since`, the earliest and the latest of them. */
    since(key: string, since: number): { n: number; first: number | null; last: number | null } {
      const list = (times.get(key) ?? []).filter((t) => t >= since);
      return { n: list.length, first: list.length ? Math.min(...list) : null, last: list.length ? Math.max(...list) : null };
    },
  };
}

const engines = new WeakMap<Db, AiRuns>();

/** The run engine of the server using this database (for code that has no `app`, such as the plugin manager). */
export function aiRunsOf(db: Db): AiRuns | null {
  return engines.get(db) ?? null;
}

export function createAiRuns(app: FastifyInstance, opts: { recipes?: AiRecipes } = {}) {
  const { db } = app;
  const recipes = opts.recipes ?? DEFAULT_RECIPES;
  let provider: AiProvider | null = null;
  const active = new Map<string, Active>();
  // Work set off and not over: what idle() and stop() wait for.
  const pending = new Set<Promise<unknown>>();
  // Times a run's step was tried again after a refusal that passes: { step, n }.
  const retries = new Map<string, { seq: number; n: number }>();
  const starts = startLog();
  const pings = new Map<string, { last: number; timer: NodeJS.Timeout | null }>();
  const listeners = new Set<(event: AiRunEvent) => void>();
  const deliverers = new Map<AiRunOrigin, (run: AiRunRecord) => Promise<void>>();
  let timer: NodeJS.Timeout | null = null;
  let timerAt: number | null = null;
  let recovered = false;
  let stopped = false;
  let pumping = false;
  let again = false;

  function track<T>(p: Promise<T>): Promise<T> {
    pending.add(p);
    const forget = () => pending.delete(p);
    p.then(forget, forget);
    return p;
  }

  function emit(event: AiRunEvent) {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (err) {
        app.log.warn({ err }, "An AI run listener failed");
      }
    }
  }

  /** Tells the owner's tabs that a run moved on: at once, or a second after the last time. */
  function ping(runId: string, userId: string) {
    if (stopped) return;
    const now = Date.now();
    // Runs not told of for a second are forgotten now and then.
    if (pings.size > 100) for (const [id, e] of pings) if (!e.timer && now - e.last >= 1000) pings.delete(id);
    let entry = pings.get(runId);
    if (!entry) pings.set(runId, (entry = { last: 0, timer: null }));
    if (entry.timer) return;
    const send = () => {
      entry!.timer = null;
      entry!.last = Date.now();
      app.liveEvents.notify(userId, { type: "ai_run", runId });
    };
    const wait = entry.last + 1000 - now;
    if (wait <= 0) send();
    else {
      entry.timer = setTimeout(send, wait);
      entry.timer.unref();
    }
  }

  /** A usable service: provided and set up. */
  function usable(): AiProvider | null {
    if (!provider) return null;
    try {
      return provider.info().available ? provider : null;
    } catch {
      return null;
    }
  }

  function readInput(run: AiRunRecord): AiRunInput | null {
    const parsed = runInputSchema.safeParse(run.input);
    return parsed.success ? parsed.data : null;
  }

  const runRow = (id: string) => db.select().from(aiRuns).where(eq(aiRuns.id, id)).get();

  /**
   * Ends a run that is in one of `from` (not under way): with its status and error, its step under way failed. Gives
   * the run as it ends, or null when it was no longer in those states (or is gone).
   */
  function settle(runId: string, from: AiRunStatus[], status: AiRunStatus, error: string | null): AiRunRecord | null {
    const now = new Date();
    const ended = db
      .update(aiRuns)
      .set({ status, error, notBefore: null, finishedAt: now })
      .where(and(eq(aiRuns.id, runId), inArray(aiRuns.status, from)))
      .returning()
      .get();
    if (!ended) return null;
    db.update(aiRunSteps)
      .set({ status: "failed", error: error ?? status, finishedAt: now })
      .where(and(eq(aiRunSteps.runId, runId), eq(aiRunSteps.status, "running")))
      .run();
    retries.delete(runId);
    emit({ type: "finished", run: ended });
    ping(runId, ended.userId);
    prune(ended);
    return ended;
  }

  // --- Recovery and retention ------------------------------------------------------------------------------------------

  /** After a start of the server: the runs that were under way go back to the queue, or fail. Once. */
  function recover() {
    if (recovered) return;
    recovered = true;
    const now = new Date();
    const ended = db.transaction((tx) => {
      tx.update(aiRuns)
        .set({ attempts: sql`${aiRuns.attempts} + 1` })
        .where(eq(aiRuns.status, "running"))
        .run();
      const worn = tx
        .update(aiRuns)
        .set({ status: "failed", error: "interrupted", notBefore: null, finishedAt: now })
        .where(and(eq(aiRuns.status, "running"), gte(aiRuns.attempts, AI_RUN_LIMITS.attempts)))
        .returning()
        .all();
      tx.update(aiRuns).set({ status: "queued" }).where(eq(aiRuns.status, "running")).run();
      // Its result may or may not have been handed over: it never is twice.
      const cut = tx
        .update(aiRuns)
        .set({ status: "failed", error: "delivery_interrupted", notBefore: null, finishedAt: now })
        .where(eq(aiRuns.status, "delivering"))
        .returning()
        .all();
      const failed = [...worn, ...cut];
      for (let i = 0; i < failed.length; i += 500) {
        const ids = failed.slice(i, i + 500).map((r) => r.id);
        tx.update(aiRunSteps)
          .set({ status: "failed", error: "interrupted", finishedAt: now })
          .where(and(inArray(aiRunSteps.runId, ids), eq(aiRunSteps.status, "running")))
          .run();
      }
      tx.update(aiRunSteps).set({ status: "pending", startedAt: null }).where(eq(aiRunSteps.status, "running")).run();
      return failed;
    });
    for (const run of ended) emit({ type: "finished", run });
    prune(null);
  }

  /**
   * Clears what finished runs read and noted after `aiRunKeepDays`, deletes the runs of automations that are gone and
   * keeps the last AI_RUN_LIMITS.keptPerAutomation finished runs of each automation (of `run`'s only, after a run).
   */
  function prune(run: AiRunRecord | null) {
    try {
      const keepDays = getInstanceSettings(db).aiRunKeepDays;
      const cutoff = new Date(Date.now() - keepDays * DAY);
      db.update(aiRunSteps)
        .set({ detail: null })
        .where(
          and(
            isNotNull(aiRunSteps.detail),
            inArray(
              aiRunSteps.runId,
              db
                .select({ id: aiRuns.id })
                .from(aiRuns)
                .where(and(isNotNull(aiRuns.finishedAt), lt(aiRuns.finishedAt, cutoff))),
            ),
          ),
        )
        .run();
      if (run && run.origin !== "automation") return;
      const finished = sql`${aiRuns.status} NOT IN ('queued', 'running', 'waiting', 'delivering')`;
      db.delete(aiRuns)
        .where(and(eq(aiRuns.origin, "automation"), finished, notInArray(aiRuns.originId, db.select({ id: automations.id }).from(automations))))
        .run();
      const scope = run ? sql`AND origin_id = ${run.originId}` : sql``;
      db.run(sql`DELETE FROM ai_runs WHERE id IN (
        SELECT id FROM (
          SELECT id, ROW_NUMBER() OVER (PARTITION BY origin_id ORDER BY created_at DESC, rowid DESC) AS n
          FROM ai_runs WHERE origin = 'automation' AND ${finished} ${scope}
        ) WHERE n > ${AI_RUN_LIMITS.keptPerAutomation})`);
    } catch (err) {
      app.log.warn({ err }, "Couldn't prune the AI runs");
    }
  }

  // --- The worker --------------------------------------------------------------------------------------------------

  function disarm() {
    if (timer) clearTimeout(timer);
    timer = null;
    timerAt = null;
  }

  /** Sets the timer for the earliest run that waits, or for the next long texts to clear; none when there is none. */
  function arm(now: number, settings: InstanceSettings) {
    const busy = [...active.keys()];
    const waiting = db
      .select({ at: min(aiRuns.notBefore) })
      .from(aiRuns)
      .where(and(inArray(aiRuns.status, WAITING), gt(aiRuns.notBefore, new Date(now)), busy.length ? notInArray(aiRuns.id, busy) : undefined))
      .get()?.at;
    const oldest = db
      .select({ at: min(aiRuns.finishedAt) })
      .from(aiRuns)
      .where(and(isNotNull(aiRuns.finishedAt), sql`EXISTS (SELECT 1 FROM ai_run_steps s WHERE s.run_id = ${aiRuns.id} AND s.detail IS NOT NULL)`))
      .get()?.at;
    const times = [waiting?.getTime(), oldest ? oldest.getTime() + settings.aiRunKeepDays * DAY + 1000 : undefined].filter((x): x is number => x !== undefined);
    if (!times.length) return;
    const at = Math.min(...times);
    timerAt = at;
    timer = setTimeout(pump, Math.min(TIMER_MAX, Math.max(0, at - now)));
    timer.unref();
  }

  /** The next run whose turn it is: people's questions before automations, the oldest first. */
  function nextDue(now: number, withProvider: boolean, skip: Set<string>): AiRunRecord | undefined {
    const left = [...active.keys(), ...skip];
    const due = or(
      isNull(aiRuns.notBefore),
      lt(aiRuns.notBefore, new Date(now + 1)),
      // Waiting for the AI service, which is back.
      withProvider ? and(eq(aiRuns.status, "waiting"), eq(aiRuns.error, "provider_unavailable")) : undefined,
    );
    return db
      .select()
      .from(aiRuns)
      .where(and(inArray(aiRuns.status, WAITING), due, left.length ? notInArray(aiRuns.id, left) : undefined))
      .orderBy(sql`CASE WHEN ${aiRuns.origin} = 'chat' THEN 0 ELSE 1 END`, asc(aiRuns.createdAt))
      .limit(1)
      .get();
  }

  /** Looks for runs whose turn came, starts those it can, and sets the timer. */
  function pump() {
    if (stopped) return;
    if (pumping) {
      again = true;
      return;
    }
    pumping = true;
    try {
      do {
        again = false;
        pumpOnce();
      } while (again && !stopped);
    } catch (err) {
      app.log.warn({ err }, "Couldn't go on with the AI runs");
    } finally {
      pumping = false;
    }
  }

  function pumpOnce() {
    recover();
    disarm();
    const settings = getInstanceSettings(db);
    if (!settings.aiRuns) return closeAll("runs_off");
    const now = Date.now();
    const service = usable();
    const seen = new Set<string>();
    while (active.size < settings.aiRunsParallel) {
      const run = nextDue(now, !!service, seen);
      if (!run) break;
      seen.add(run.id);
      claim(run, settings, service, now);
    }
    arm(now, settings);
  }

  /** Runs turned off: those not over are cancelled (and those under way stopped). */
  function closeAll(code: string) {
    for (const a of active.values()) a.controller.abort(new RunStop("off", code));
    const busy = [...active.keys()];
    const open = db
      .select({ id: aiRuns.id })
      .from(aiRuns)
      .where(and(inArray(aiRuns.status, WAITING), busy.length ? notInArray(aiRuns.id, busy) : undefined))
      .all();
    for (const { id } of open) settle(id, WAITING, "cancelled", code);
  }

  /** Starts a run whose turn came, or ends it when it can't go on (cancelled, out of time, no service for too long…). */
  function claim(run: AiRunRecord, settings: InstanceSettings, service: AiProvider | null, now: number) {
    if (run.cancelRequested) return void settle(run.id, WAITING, "cancelled", "cancelled");
    const input = readInput(run);
    const recipe = recipes[run.recipe as keyof AiRecipes] as AiRecipe | undefined;
    if (!input || !recipe) return void settle(run.id, WAITING, "failed", "error");
    const owner = db.select({ role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, run.userId)).get();
    const guest = owner?.role === "guest";
    if (!owner || owner.disabled || (guest && (run.origin !== "chat" || !settings.aiRunGuests))) return void settle(run.id, WAITING, "failed", "forbidden");
    if (run.origin === "automation") {
      if (!settings.aiAutomations) return void settle(run.id, WAITING, "cancelled", "runs_off");
      if (!db.select({ id: automations.id }).from(automations).where(eq(automations.id, run.originId)).get()) {
        return void settle(run.id, WAITING, "cancelled", "gone");
      }
    }
    if (!run.startedAt && now - run.createdAt.getTime() > AI_RUN_LIMITS.startWithinMs) return void settle(run.id, WAITING, "expired", "too_late");
    if (run.startedAt && now >= run.startedAt.getTime() + input.limits.ms) return void settle(run.id, WAITING, "expired", "time_limit");
    if (!service) {
      if (run.status === "waiting" && run.error === "provider_unavailable") {
        // Its wait is over (it is only due then without a service).
        if (run.notBefore && run.notBefore.getTime() <= now) settle(run.id, WAITING, "failed", "provider_unavailable");
        return;
      }
      waitForService(run.id, now);
      return;
    }
    if (guest && !service.info().guests) return void settle(run.id, WAITING, "failed", "forbidden");
    const claimed = db
      .update(aiRuns)
      .set({ status: "running", startedAt: run.startedAt ?? new Date(now), notBefore: null, error: null })
      .where(and(eq(aiRuns.id, run.id), inArray(aiRuns.status, WAITING)))
      .returning()
      .get();
    if (!claimed) return;
    const a: Active = { userId: claimed.userId, origin: claimed.origin, controller: new AbortController(), provider: service, live: null };
    active.set(claimed.id, a);
    ping(claimed.id, claimed.userId);
    void track(execute(claimed, input, recipe, a));
  }

  /** A run without an AI service waits for it, up to AI_RUN_LIMITS.providerWaitMs. */
  function waitForService(runId: string, now: number) {
    const run = db
      .update(aiRuns)
      .set({ status: "waiting", error: "provider_unavailable", notBefore: new Date(now + AI_RUN_LIMITS.providerWaitMs) })
      .where(and(eq(aiRuns.id, runId), inArray(aiRuns.status, [...WAITING, "running"])))
      .returning({ userId: aiRuns.userId })
      .get();
    if (run) ping(runId, run.userId);
  }

  /** Whether the run must stop between two steps: cancelled, or runs (or AI automations) turned off since. */
  function checkpoint(runId: string, a: Active) {
    const row = db.select({ cancel: aiRuns.cancelRequested }).from(aiRuns).where(eq(aiRuns.id, runId)).get();
    if (!row) a.controller.abort(new RunStop("deleted", null));
    else if (row.cancel) a.controller.abort(new RunStop("cancel", "cancelled"));
    else {
      const settings = getInstanceSettings(db);
      if (!settings.aiRuns || (a.origin === "automation" && !settings.aiAutomations)) a.controller.abort(new RunStop("off", "runs_off"));
    }
    if (a.controller.signal.aborted) throw a.controller.signal.reason;
  }

  function stepRecords(runId: string): (AiStepRecord & { id: string })[] {
    return db
      .select({ id: aiRunSteps.id, seq: aiRunSteps.seq, kind: aiRunSteps.kind, label: aiRunSteps.label, status: aiRunSteps.status, output: aiRunSteps.output })
      .from(aiRunSteps)
      .where(eq(aiRunSteps.runId, runId))
      .orderBy(asc(aiRunSteps.seq))
      .all()
      .map((s) => ({ ...s, output: s.output ?? null }));
  }

  /** Works on a run from its next step to its end, or until it must stop. */
  async function execute(run: AiRunRecord, input: AiRunInput, recipe: AiRecipe, a: Active) {
    const { signal } = a.controller;
    const deadlineMs = run.startedAt!.getTime() + input.limits.ms;
    const deadline = setTimeout(() => a.controller.abort(new RunStop("deadline", "time_limit")), Math.max(0, deadlineMs - Date.now()));
    deadline.unref();
    let ollama = false;
    try {
      ollama = a.provider.info().provider === "ollama";
    } catch {}
    const calls = gate(ollama ? 1 : input.limits.callsParallel);
    let current: { id: string; seq: number; startedAt: number } | null = null;
    let stepCalls = 0;
    try {
      const steps = stepRecords(run.id);
      for (const step of steps) {
        if (step.seq < run.stepIndex || step.status === "done" || step.status === "skipped") continue;
        checkpoint(run.id, a);
        current = { id: step.id, seq: step.seq, startedAt: Date.now() };
        stepCalls = 0;
        db.update(aiRunSteps).set({ status: "running", startedAt: new Date(), error: null }).where(eq(aiRunSteps.id, step.id)).run();
        step.status = "running";
        a.live = { phase: "working", chars: 0, tail: "" };
        ping(run.id, run.userId);
        const ctx: AiStepContext = {
          run: { id: run.id, userId: run.userId, origin: run.origin, originId: run.originId, recipe: run.recipe as AiStepContext["run"]["recipe"], input },
          step: { seq: step.seq, kind: step.kind, label: step.label },
          steps: steps.map(({ id: _id, ...s }) => s),
          output: (kind) => [...steps].reverse().find((s) => s.kind === kind && s.status === "done")?.output,
          provider: a.provider,
          signal,
          deadlineMs,
          settings: getInstanceSettings(db),
          fence: aiFence,
          web: pageFetcher(app),
          phase: (name) => {
            if (a.live && !signal.aborted) {
              a.live.phase = name;
              ping(run.id, run.userId);
            }
          },
          log: { warn: (obj, msg) => app.log.warn(obj, msg) },
          call: async (req) => {
            const size = req.system.length + req.messages.reduce((n, m) => n + m.content.length, 0);
            if (size > input.limits.charsPerCall) throw new AiRunLimitError("too_long");
            await calls.take(signal);
            try {
              if (signal.aborted) throw signal.reason;
              const counted = db
                .update(aiRuns)
                .set({ calls: sql`${aiRuns.calls} + 1` })
                .where(and(eq(aiRuns.id, run.id), lt(aiRuns.calls, input.limits.calls)))
                .returning({ calls: aiRuns.calls })
                .get();
              if (!counted) throw new AiRunLimitError("call_limit");
              stepCalls++;
              let answer;
              try {
                answer = await a.provider.complete({
                  userId: run.userId,
                  use: "run",
                  system: req.system,
                  messages: req.messages,
                  effort: req.effort ?? input.effort,
                  signal,
                  deadlineMs,
                  maxChars: req.maxChars ?? ANSWER_CHARS,
                  onProgress: (p) => progress(run, a, p),
                });
              } catch (err) {
                // A refusal of the service: nothing was answered, so it doesn't count against the run.
                if (!signal.aborted && providerErrorOf(err)) {
                  db.update(aiRuns)
                    .set({ calls: sql`MAX(${aiRuns.calls} - 1, 0)` })
                    .where(eq(aiRuns.id, run.id))
                    .run();
                  stepCalls--;
                }
                throw err;
              }
              if (signal.aborted) throw signal.reason;
              const text = typeof answer?.text === "string" ? answer.text : "";
              db.update(aiRuns)
                .set({ charsIn: sql`${aiRuns.charsIn} + ${size}`, charsOut: sql`${aiRuns.charsOut} + ${text.length}` })
                .where(eq(aiRuns.id, run.id))
                .run();
              return { ...answer, text };
            } finally {
              calls.give();
            }
          },
        };
        const result = await recipe.run(ctx);
        if (signal.aborted) throw signal.reason;
        const status: AiRunStepStatus = result?.skipped ? "skipped" : "done";
        const output = result?.output ?? null;
        const proposals = (result?.proposals ?? []).map((p: AiProposalDraft) => proposalSchema.parse(p));
        const now = new Date();
        const written = db.transaction((tx) => {
          const moved = tx
            .update(aiRuns)
            .set({ stepIndex: step.seq + 1 })
            .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
            .returning({ id: aiRuns.id })
            .get();
          if (!moved) return false;
          tx.update(aiRunSteps)
            .set({
              status,
              output,
              detail: typeof result?.detail === "string" ? result.detail : null,
              calls: sql`${aiRunSteps.calls} + ${stepCalls}`,
              durationMs: now.getTime() - current!.startedAt,
              finishedAt: now,
              error: null,
            })
            .where(eq(aiRunSteps.id, step.id))
            .run();
          if (proposals.length) {
            const first = tx.select({ n: count() }).from(aiRunProposals).where(eq(aiRunProposals.runId, run.id)).get()?.n ?? 0;
            tx.insert(aiRunProposals)
              .values(
                proposals.map((p, i) => ({
                  id: randomUUID(),
                  runId: run.id,
                  seq: first + i,
                  tool: p.tool,
                  targetId: p.targetId ?? null,
                  arguments: p.arguments,
                  summary: p.summary ?? "",
                  createdAt: now,
                })),
              )
              .run();
          }
          return true;
        });
        // Gone, or ended meanwhile (an administrator's cancel of a run that no longer listened).
        if (!written) throw signal.aborted ? signal.reason : new RunStop("deleted", null);
        step.status = status;
        step.output = output;
        current = null;
        retries.delete(run.id);
      }
      checkpoint(run.id, a);
      a.live = null;
      await finish(run, recipe.result(steps.map(({ id: _id, ...s }) => s)));
    } catch (err) {
      halt(run, a, err, current, stepCalls);
    } finally {
      clearTimeout(deadline);
      active.delete(run.id);
      ping(run.id, run.userId);
      pump();
    }
  }

  /** What the model wrote or does now, for the run's progress. */
  function progress(run: AiRunRecord, a: Active, p: AiProgress) {
    if (!a.live || a.controller.signal.aborted) return;
    if (typeof p?.text === "string" && p.text) {
      a.live.phase = "writing";
      a.live.chars += p.text.length;
      a.live.tail = (a.live.tail + p.text).slice(-AI_RUN_LIMITS.liveChars);
    } else if (p?.thinking && a.live.phase !== "writing") a.live.phase = "thinking";
    ping(run.id, run.userId);
  }

  /** The steps are done: the result is handed over (once) when its origin takes it, then the run is done. */
  async function finish(run: AiRunRecord, result: unknown) {
    const deliver = deliverers.get(run.origin);
    const now = new Date();
    if (!deliver) {
      const done = db
        .update(aiRuns)
        .set({ status: "done", result: result ?? null, finishedAt: now })
        .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
        .returning()
        .get();
      if (done) {
        emit({ type: "finished", run: done });
        prune(done);
      }
      return;
    }
    const delivering = db
      .update(aiRuns)
      .set({ status: "delivering", result: result ?? null })
      .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
      .returning()
      .get();
    if (!delivering) return;
    ping(run.id, run.userId);
    try {
      await deliver(delivering);
    } catch (err) {
      app.log.warn({ err, run: run.id }, "Couldn't hand over an AI run's result");
      settle(run.id, ["delivering"], "failed", "delivery_failed");
      return;
    }
    const done = db
      .update(aiRuns)
      .set({ status: "done", finishedAt: new Date() })
      .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "delivering")))
      .returning()
      .get();
    if (done) {
      emit({ type: "finished", run: done });
      prune(done);
    }
  }

  /** A run stopped before its end: why, and what becomes of it and of its step. */
  function halt(run: AiRunRecord, a: Active, err: unknown, step: { id: string; seq: number; startedAt: number } | null, stepCalls: number) {
    const reason = a.controller.signal.aborted ? a.controller.signal.reason : err instanceof RunStop ? err : null;
    const now = Date.now();
    /** The step goes back to the queue (it starts again from its beginning). */
    const stepPending = (error: string | null) => {
      if (step) {
        db.update(aiRunSteps)
          .set({ status: "pending", startedAt: null, error, calls: sql`${aiRunSteps.calls} + ${stepCalls}` })
          .where(eq(aiRunSteps.id, step.id))
          .run();
      }
    };
    const fail = (status: AiRunStatus, code: string) => {
      if (step) {
        db.update(aiRunSteps)
          .set({ status: "failed", error: code, calls: sql`${aiRunSteps.calls} + ${stepCalls}`, durationMs: now - step.startedAt, finishedAt: new Date(now) })
          .where(eq(aiRunSteps.id, step.id))
          .run();
      }
      settle(run.id, ["running"], status, code);
    };
    if (reason instanceof RunStop) {
      if (reason.why === "deleted") return;
      if (reason.why === "stop") {
        // The server stops: the run starts again at its next start, as if it had waited its turn.
        stepPending(null);
        db.update(aiRuns)
          .set({ status: "queued" })
          .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
          .run();
        return;
      }
      if (reason.why === "provider") {
        stepPending(null);
        waitForService(run.id, now);
        return;
      }
      if (reason.why === "deadline") return fail("expired", "time_limit");
      return fail("cancelled", reason.code ?? "cancelled");
    }
    if (err instanceof AiRunLimitError) return fail("failed", err.code);
    const refusal = providerErrorOf(err);
    if (refusal) {
      if (AI_PASSING_ERRORS.includes(refusal.kind) && step && refusal.retryAfterMs <= AI_RUN_LIMITS.retryMaxMs) {
        const last = retries.get(run.id);
        const n = last?.seq === step.seq ? last.n + 1 : 1;
        if (n <= AI_RUN_LIMITS.retries) {
          retries.set(run.id, { seq: step.seq, n });
          const wait = refusal.retryAfterMs || AI_RUN_LIMITS.retryDelaysMs[n - 1]!;
          stepPending(refusal.kind);
          const waiting = db
            .update(aiRuns)
            .set({ status: "waiting", error: refusal.kind, notBefore: new Date(now + wait) })
            .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
            .returning({ id: aiRuns.id })
            .get();
          if (waiting) ping(run.id, run.userId);
          return;
        }
      }
      return fail("failed", refusal.kind);
    }
    app.log.warn({ err, run: run.id }, "An AI run failed");
    fail("failed", "error");
  }

  // --- Starting runs -----------------------------------------------------------------------------------------------

  const limitError = (limit: string, max: number, message: string, retryAfterMs?: number) =>
    new HttpError(429, "ai_run_limit", message, { limit, max, ...(retryAfterMs && retryAfterMs > 0 ? { retryAfter: Math.ceil(retryAfterMs / 1000) } : {}) });

  /** Runs of a person (or of an origin) since a time, counted in the table and in memory (deleted runs still count). */
  function startedSince(where: SQL, key: string, since: number): { n: number; first: number | null } {
    const row = db
      .select({ n: count(), first: min(aiRuns.createdAt) })
      .from(aiRuns)
      .where(and(where, gte(aiRuns.createdAt, new Date(since))))
      .get();
    const kept = starts.since(key, since);
    const stored = { n: row?.n ?? 0, first: row?.first?.getTime() ?? null };
    return stored.n >= kept.n ? stored : kept;
  }

  function openCount(where: SQL): number {
    return db.select({ n: count() }).from(aiRuns).where(and(where, inArray(aiRuns.status, OPEN))).get()?.n ?? 0;
  }

  /** Refuses a run past the limits of its origin (HttpError 429 ai_run_limit, or 409 ai_run_busy). */
  function checkLimits(userId: string, origin: AiRunOrigin, originId: string, settings: InstanceSettings, now: number) {
    const mine = and(eq(aiRuns.userId, userId), eq(aiRuns.origin, origin))!;
    if (origin === "chat") {
      const day = startedSince(mine, `user:chat:${userId}`, now - DAY);
      if (day.n >= settings.aiRunsPerDay) {
        throw limitError("per_day", settings.aiRunsPerDay, t("error.aiRunsPerDay", { max: settings.aiRunsPerDay }), (day.first ?? now) + DAY - now);
      }
      const hour = startedSince(mine, `user:chat:${userId}`, now - HOUR);
      if (hour.n >= AI_RUN_LIMITS.perHour) {
        throw limitError("per_hour", AI_RUN_LIMITS.perHour, t("error.aiRunsPerHour", { max: AI_RUN_LIMITS.perHour }), (hour.first ?? now) + HOUR - now);
      }
      if (openCount(mine) >= AI_RUN_LIMITS.openPerUser) {
        throw limitError("open", AI_RUN_LIMITS.openPerUser, t("error.aiRunsOpen", { max: AI_RUN_LIMITS.openPerUser }));
      }
      if (openCount(and(eq(aiRuns.origin, "chat"), eq(aiRuns.originId, originId))!) >= AI_RUN_LIMITS.openPerConversation) {
        throw new HttpError(409, "ai_run_busy", t("error.aiRunBusy"));
      }
      return;
    }
    const day = startedSince(mine, `user:automation:${userId}`, now - DAY);
    if (day.n >= settings.aiAutomationsPerDay) {
      throw limitError("per_day", settings.aiAutomationsPerDay, t("error.aiAutomationRuns"), (day.first ?? now) + DAY - now);
    }
    const one = and(eq(aiRuns.origin, "automation"), eq(aiRuns.originId, originId))!;
    const own = startedSince(one, `automation:${originId}`, now - DAY);
    if (own.n >= AI_RUN_LIMITS.perAutomationDay) {
      throw limitError("automation_day", AI_RUN_LIMITS.perAutomationDay, t("error.aiAutomationRuns"), (own.first ?? now) + DAY - now);
    }
    const lastStored = db.select({ at: max(aiRuns.createdAt) }).from(aiRuns).where(one).get()?.at?.getTime() ?? 0;
    const last = Math.max(lastStored, starts.since(`automation:${originId}`, now - AI_RUN_LIMITS.automationCoolDownMs).last ?? 0);
    if (last && now - last < AI_RUN_LIMITS.automationCoolDownMs) {
      throw limitError("cool_down", 1, t("error.aiAutomationRuns"), last + AI_RUN_LIMITS.automationCoolDownMs - now);
    }
  }

  /** Checks who asks and that runs are on: the person, as a row. */
  function asker(userId: string, origin: AiRunOrigin, settings: InstanceSettings) {
    if (!settings.aiRuns || (origin === "automation" && !settings.aiAutomations)) throw notFound();
    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user || user.disabled) throw notFound();
    if (user.role === "guest" && (origin !== "chat" || !settings.aiRunGuests)) throw guestForbidden();
    return user;
  }

  /** What a run would be: its input as it would be stored, its recipe and its steps (no model call). */
  function prepare(user: { id: string; role: string; locale: string }, s: z.infer<typeof startSchema>, settings: InstanceSettings) {
    const service = usable();
    if (!service) throw new HttpError(409, "ai_unavailable", t("error.aiUnavailable"));
    const info = service.info();
    const guest = user.role === "guest";
    if (guest && !info.guests) throw guestForbidden();
    const recipe = recipes[s.recipe];
    const request = recipe.request(s.request);
    if (Buffer.byteLength(JSON.stringify(request)) > AI_RUN_LIMITS.requestBytes) throw new HttpError(400, "invalid_input", t("error.invalidInput"));
    const effort: AiEffortLevel = s.effort ?? (isAiEffortLevel(info.runEffort) ? info.runEffort : "default");
    const input: AiRunInput = {
      request,
      effort,
      locale: s.locale ?? (isLocale(user.locale) ? user.locale : DEFAULT_LOCALE),
      guest,
      web: settings.aiWeb && !guest,
      limits: {
        calls: settings.aiRunCalls,
        ms: aiRunMs(settings.aiRunMinutes, effort),
        charsPerCall: AI_RUN_LIMITS.charsPerCall,
        callsParallel: settings.aiCallsParallel,
      },
    };
    const steps: AiStepPlan[] = recipe.steps(input);
    if (!steps.length) throw new Error(`The recipe ${s.recipe} has no steps`);
    return { service, recipe, input, steps };
  }

  /**
   * Starts a run for a person (with their rights and limits): it is queued and works on its own. A start with the
   * origin key of an existing run of theirs gives that run (`created` false), whatever the limits say now. Throws an
   * HttpError: 400 for a bad request, 404 with runs off (or AI automations, for an automation) or for an unknown or
   * disabled person, 403 guest_forbidden, 409 ai_unavailable (no AI service), 429 ai_run_limit (details.limit:
   * per_day, per_hour, open, automation_day, cool_down) or ai_daily_limit (the person's requests of the day are used
   * up), 409 ai_run_busy (the conversation has a run at work).
   */
  async function start(userId: string, raw: AiRunStart): Promise<{ id: string; created: boolean }> {
    if (stopped) throw new HttpError(409, "ai_unavailable", t("error.aiUnavailable"));
    recover();
    const s = parseBody(startSchema, raw);
    const settings = getInstanceSettings(db);
    const user = asker(userId, s.origin, settings);
    const key = s.originKey ?? null;
    const findKey = () =>
      key
        ? db
            .select({ id: aiRuns.id, userId: aiRuns.userId })
            .from(aiRuns)
            .where(and(eq(aiRuns.origin, s.origin), eq(aiRuns.originId, s.originId), eq(aiRuns.originKey, key)))
            .get()
        : undefined;
    const found = findKey();
    if (found) {
      if (found.userId !== userId) throw notFound();
      return { id: found.id, created: false };
    }
    const { service, input, steps } = prepare(user, s, settings);
    const now = Date.now();
    checkLimits(userId, s.origin, s.originId, settings, now);
    const budget = service.budget(userId);
    if (budget.limit > 0 && budget.used >= budget.limit) throw new HttpError(429, "ai_daily_limit", t("error.aiDailyLimit"), { limit: budget.limit });
    const id = randomUUID();
    const at = new Date(now);
    try {
      db.transaction((tx) => {
        tx.insert(aiRuns)
          .values({ id, userId, origin: s.origin, originId: s.originId, originKey: key, recipe: s.recipe, input: input as unknown as Record<string, unknown>, createdAt: at })
          .run();
        tx.insert(aiRunSteps)
          .values(steps.map((step, seq) => ({ id: randomUUID(), runId: id, seq, kind: step.kind, label: (step.label ?? "").slice(0, 500), createdAt: at })))
          .run();
      });
    } catch (err) {
      // Started twice at once with the same key: the other one.
      const other = isUniqueError(err) ? findKey() : undefined;
      if (other && other.userId === userId) return { id: other.id, created: false };
      throw err;
    }
    starts.add(`user:${s.origin}:${userId}`, now);
    if (s.origin === "automation") starts.add(`automation:${s.originId}`, now);
    const created = runRow(id);
    if (created) emit({ type: "started", run: created });
    ping(id, userId);
    pump();
    return { id, created: true };
  }

  /** What a run would do, without starting it: its steps, its model calls and its time at most. Same refusals as start. */
  function preview(userId: string, raw: AiRunStart) {
    const s = parseBody(startSchema, raw);
    const settings = getInstanceSettings(db);
    const { input, steps, recipe, service } = prepare(asker(userId, s.origin, settings), s, settings);
    const estimate = recipe.estimate(input);
    return {
      recipe: s.recipe,
      steps: steps.map((step) => ({ kind: step.kind, label: step.label ?? "" })),
      minCalls: Math.min(estimate.minCalls, input.limits.calls),
      maxCalls: Math.min(estimate.maxCalls, input.limits.calls),
      maxMs: input.limits.ms,
      effort: input.effort,
      web: input.web,
      searchHost: service.info().searchHost ?? null,
      usage: usage(userId),
    };
  }

  // --- Reading, stopping and deleting runs ---------------------------------------------------------------------------

  function summary(run: AiRunRecord, steps: number): AiRunSummary {
    const input = readInput(run);
    return {
      id: run.id,
      origin: run.origin,
      originId: run.originId,
      recipe: run.recipe as AiRunSummary["recipe"],
      status: run.status,
      error: run.error,
      stepIndex: run.stepIndex,
      steps,
      calls: run.calls,
      maxCalls: input?.limits.calls ?? 0,
      effort: input?.effort ?? "default",
      cancelRequested: run.cancelRequested,
      notBefore: iso(run.notBefore),
      createdAt: run.createdAt.toISOString(),
      startedAt: iso(run.startedAt),
      finishedAt: iso(run.finishedAt),
      seenAt: iso(run.seenAt),
    };
  }

  /** A person's run with its steps, or null when it isn't theirs (or is gone). `seen`: marks a finished run seen. */
  function get(userId: string, id: string, opts: { seen?: boolean } = {}): AiRunView | null {
    let run = db
      .select()
      .from(aiRuns)
      .where(and(eq(aiRuns.id, id), eq(aiRuns.userId, userId)))
      .get();
    if (!run) return null;
    if (opts.seen && !run.seenAt && !isOpenAiRun(run.status)) {
      run = db.update(aiRuns).set({ seenAt: new Date() }).where(eq(aiRuns.id, id)).returning().get() ?? run;
    }
    const recipe = recipes[run.recipe as keyof AiRecipes] as AiRecipe | undefined;
    const steps = db.select().from(aiRunSteps).where(eq(aiRunSteps.runId, id)).orderBy(asc(aiRunSteps.seq)).all();
    const stepList: AiRunStepView[] = steps.map((s) => {
      let shown: unknown = null;
      if (recipe?.shown && (s.status === "done" || s.status === "skipped")) {
        try {
          shown = recipe.shown({ seq: s.seq, kind: s.kind, label: s.label, status: s.status, output: s.output ?? null }) ?? null;
        } catch {}
      }
      return {
        seq: s.seq,
        kind: s.kind,
        label: s.label,
        status: s.status,
        shown,
        calls: s.calls,
        durationMs: s.durationMs,
        error: s.error,
        startedAt: iso(s.startedAt),
        finishedAt: iso(s.finishedAt),
      };
    });
    const live = active.get(id)?.live;
    return {
      ...summary(run, steps.length),
      stepList,
      result: run.status === "done" || run.status === "delivering" ? (run.result ?? null) : null,
      live: live ? { ...live } : null,
      maxMs: readInput(run)?.limits.ms ?? 0,
    };
  }

  /**
   * A person's runs, newest first (at most `limit`, 50 by default): of an origin, a conversation or automation, only
   * those not over (`open`) or finished and not seen yet (`unseen`).
   */
  function list(userId: string, filter: { origin?: AiRunOrigin; originId?: string; open?: boolean; unseen?: boolean; limit?: number } = {}): AiRunSummary[] {
    const where = and(
      eq(aiRuns.userId, userId),
      filter.origin ? eq(aiRuns.origin, filter.origin) : undefined,
      filter.originId ? eq(aiRuns.originId, filter.originId) : undefined,
      filter.open ? inArray(aiRuns.status, OPEN) : undefined,
      filter.unseen ? and(notInArray(aiRuns.status, OPEN), isNull(aiRuns.seenAt)) : undefined,
    );
    const limit = Math.min(LIST_MAX, Math.max(1, Math.floor(filter.limit ?? 50)));
    const runs = db.select().from(aiRuns).where(where).orderBy(desc(aiRuns.createdAt), desc(aiRuns.id)).limit(limit).all();
    if (!runs.length) return [];
    const counts = new Map(
      db
        .select({ runId: aiRunSteps.runId, n: count() })
        .from(aiRunSteps)
        .where(
          inArray(
            aiRunSteps.runId,
            runs.map((r) => r.id),
          ),
        )
        .groupBy(aiRunSteps.runId)
        .all()
        .map((r) => [r.runId, r.n]),
    );
    return runs.map((r) => summary(r, counts.get(r.id) ?? 0));
  }

  /** What a person may still start from the chat. */
  function usage(userId: string): AiRunUsage {
    const settings = getInstanceSettings(db);
    const now = Date.now();
    const mine = and(eq(aiRuns.userId, userId), eq(aiRuns.origin, "chat"))!;
    return {
      perDay: settings.aiRunsPerDay,
      usedDay: startedSince(mine, `user:chat:${userId}`, now - DAY).n,
      perHour: AI_RUN_LIMITS.perHour,
      usedHour: startedSince(mine, `user:chat:${userId}`, now - HOUR).n,
      open: openCount(mine),
      openMax: AI_RUN_LIMITS.openPerUser,
    };
  }

  /** Stops a run that isn't over (one handing over its result can't be stopped). Whether it is (being) stopped. */
  function cancelRun(run: AiRunRecord | undefined): boolean {
    if (!run || !isOpenAiRun(run.status) || run.status === "delivering") return false;
    db.update(aiRuns).set({ cancelRequested: true }).where(eq(aiRuns.id, run.id)).run();
    const a = active.get(run.id);
    if (a) a.controller.abort(new RunStop("cancel", "cancelled"));
    else if (!settle(run.id, WAITING, "cancelled", "cancelled")) return false;
    return true;
  }

  /** The owner stops their run: false when it isn't theirs or is over. */
  function cancel(userId: string, id: string): boolean {
    return cancelRun(
      db
        .select()
        .from(aiRuns)
        .where(and(eq(aiRuns.id, id), eq(aiRuns.userId, userId)))
        .get(),
    );
  }

  /** An administrator stops anyone's run (the route checks who asks). */
  function adminCancel(id: string): boolean {
    return cancelRun(runRow(id));
  }

  /** Deletes runs (stopped first when under way). */
  function remove(where: SQL | undefined): number {
    const ids = db.select({ id: aiRuns.id }).from(aiRuns).where(where).all().map((r) => r.id);
    for (const id of ids) {
      active.get(id)?.controller.abort(new RunStop("deleted", null));
      retries.delete(id);
    }
    for (let i = 0; i < ids.length; i += 500) db.delete(aiRuns).where(inArray(aiRuns.id, ids.slice(i, i + 500))).run();
    return ids.length;
  }

  /**
   * Deletes a person's runs: one (`id`), those of an origin or of one conversation or automation, or all of them
   * (`{}`). How many were deleted.
   */
  function deleteRuns(userId: string, by: { id?: string; origin?: AiRunOrigin; originId?: string } = {}): number {
    return remove(
      and(
        eq(aiRuns.userId, userId),
        by.id ? eq(aiRuns.id, by.id) : undefined,
        by.origin ? eq(aiRuns.origin, by.origin) : undefined,
        by.originId ? eq(aiRuns.originId, by.originId) : undefined,
      ),
    );
  }

  /** Deletes the runs of a conversation or an automation that is gone, whoever's they are. */
  function forget(origin: AiRunOrigin, originId: string): number {
    return remove(and(eq(aiRuns.origin, origin), eq(aiRuns.originId, originId)));
  }

  // --- The AI service ----------------------------------------------------------------------------------------------

  /** The service to use from now on (the assistant plugin's). Runs that waited for one go on. Gives a way to withdraw it. */
  function provide(next: AiProvider): () => void {
    if (provider !== next) {
      const old = provider;
      provider = next;
      if (old) for (const a of active.values()) if (a.provider === old) a.controller.abort(new RunStop("provider", "provider_unavailable"));
      pump();
    }
    return () => withdraw(next);
  }

  /** The service stops (its plugin stops or restarts): its calls under way are stopped, and their runs wait for it. */
  function withdraw(old: AiProvider) {
    if (provider !== old) return;
    provider = null;
    for (const a of active.values()) if (a.provider === old) a.controller.abort(new RunStop("provider", "provider_unavailable"));
  }

  /** Resolves once the runs under way have stopped or ended (for tests). */
  async function idle() {
    while (pending.size) await Promise.allSettled([...pending]);
  }

  /** Stops the worker: runs under way go back to the queue (they start again at the next start), without counting a restart. */
  async function stop() {
    if (stopped) return;
    stopped = true;
    disarm();
    for (const a of active.values()) a.controller.abort(new RunStop("stop", null));
    await Promise.race([Promise.allSettled([...pending]), new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
    for (const entry of pings.values()) if (entry.timer) clearTimeout(entry.timer);
    pings.clear();
    if (engines.get(db) === api) engines.delete(db);
  }

  const api = {
    provide,
    withdraw,
    /** The service runs use now, or null. */
    provider: () => provider,
    /**
     * Sets how the runs of an origin hand over their result before they are done (an automation resumes its steps).
     * Called once per run, never again after a crash: a run found handing over is failed.
     */
    deliverWith(origin: AiRunOrigin, deliver: (run: AiRunRecord) => Promise<void>) {
      deliverers.set(origin, deliver);
    },
    /** Listens to runs starting and finishing (the activity log, notices). Gives a way to stop listening. */
    on(listener: (event: AiRunEvent) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    preview,
    get,
    list,
    usage,
    cancel,
    adminCancel,
    delete: deleteRuns,
    forget,
    /** Looks for work: after the server is ready, and when something changed that the engine wasn't told of. */
    wake: () => pump(),
    idle,
    /** What the worker holds now (for tests and Administration). */
    state: () => ({ active: [...active.keys()], timerAt, provider: !!provider, stopped }),
    stop,
  };
  engines.set(db, api);
  return api;
}

export type AiRuns = ReturnType<typeof createAiRuns>;

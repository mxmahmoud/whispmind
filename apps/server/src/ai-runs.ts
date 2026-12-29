import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, max, min, ne, notInArray, or, sql, sum, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  AI_QUICK,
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
import { guestForbidden, mayStillEnter } from "./guests.js";
import { getInstanceSettings, watchInstanceSettings } from "./settings.js";
import { withinSpaces, withoutTokenScope } from "./api-tokens.js";
import { aiFence } from "./ai-fence.js";
import { pageFetcher } from "./ai-web.js";
import { answerChanges, answerIdOf, answerRead, quickTurn, resultWithWords } from "./ai-quick.js";
import { AI_RECIPES as DEFAULT_RECIPES } from "./ai-recipes.js";
import {
  AI_PASSING_ERRORS,
  AiAnswerError,
  AiProviderError,
  AiRunLimitError,
  providerErrorOf,
  type AiCallRequest,
  type AiCompleteResult,
  type AiErrorKind,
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
  type AiStepResult,
} from "./ai-types.js";

/**
 * AI runs: a model's work on a request in several steps (see the recipes, ai-recipes.ts), on the server, so that it
 * goes on when the tab is closed and survives a restart.
 *
 * - One worker, woken by events (a run started or ended, the AI service came back, the settings were saved) and by one
 *   timer, for the earliest run that waits or the next long texts to clear: no timer while there is neither.
 * - `aiRunsParallel` runs at once; inside a run, `aiCallsParallel` model calls at once (one with Ollama). When a step
 *   ends, its calls still open are stopped before the run goes on or gives its place to another.
 * - A run's time is the time it works: waiting (its turn, a try again, the AI service, a restart) doesn't count.
 * - Before each step and each model call, the run must still be allowed: not cancelled, runs on, its owner able to have
 *   runs. Turning runs off stops those under way at once.
 * - A step's output and the run's next step are written together. A restart sends the runs that were under way back
 *   to the queue (the step they were on starts again: steps don't change the workspace); after AI_RUN_LIMITS.attempts
 *   restarts a run fails ("interrupted"). A run found handing over its result is failed, never handed over twice.
 * - A refusal that passes (the service asks to slow down, is down, took too long) tries the step again twice, after 5 s
 *   and 30 s or the wait the service asked for (up to 2 minutes), while the run waits and leaves its place to others.
 *   The others (no credit, a refused key, an unknown model, the day's requests used up) fail the run.
 * - A step the recipe can do without (AiRecipe.without: what comes after the answer is written) doesn't take the run
 *   with it: when it fails for good, the run goes on without it. A run whose time is up, or whose AI service stays
 *   away, once only such steps are left comes to its end all the same: they make no model call any more.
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
/** The soonest it is set for to clear long texts: were they not cleared, it would otherwise fire without end. */
const CLEAR_MIN = 5 * 60_000;
/** How long the model calls left open by a step that is over are waited for (less than `stop` waits for the runs). */
const CLOSE_MS = 3_000;
/** With less time than this left, a run's time counts as up when a step fails: no call would be answered in it. */
const TIME_UP_MS = 1_000;
/** The most runs a list gives. */
const LIST_MAX = 200;

/** Stands for the AI service in a run that ends without one, with the text it has: its steps left make no call. */
const NO_SERVICE: AiProvider = {
  info: () => ({ available: false, provider: "", model: "", service: "", guests: true, efforts: [], search: false }),
  budget: () => ({ limit: 0, used: 0 }),
  complete: () => Promise.reject(new AiProviderError("down")),
};

/** Why the steps left of a run make no model call any more: its time is up, or it has no AI service (AI_RUN_ERRORS). */
type Closing = "time_limit" | "provider_unavailable";

/** Why a run under way is stopped (the reason of its AbortSignal). */
class RunStop extends Error {
  constructor(
    public why: "cancel" | "off" | "forbidden" | "provider" | "deadline" | "stop" | "deleted",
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

/** The step a run is on. */
interface Current {
  id: string;
  seq: number;
  startedAt: number;
  calls: { made(): number; close(): Promise<void> };
}

/**
 * The columns a list of runs needs. Not `input` and `result`: a request may be 256 KB, and the lists of a person's tabs
 * are read again each time one of their runs moves on.
 */
const SUMMARY = {
  id: aiRuns.id,
  origin: aiRuns.origin,
  originId: aiRuns.originId,
  recipe: aiRuns.recipe,
  status: aiRuns.status,
  error: aiRuns.error,
  stepIndex: aiRuns.stepIndex,
  calls: aiRuns.calls,
  maxCalls: sql<number | null>`json_extract(${aiRuns.input}, '$.limits.calls')`,
  effort: sql<string | null>`json_extract(${aiRuns.input}, '$.effort')`,
  cancelRequested: aiRuns.cancelRequested,
  notBefore: aiRuns.notBefore,
  createdAt: aiRuns.createdAt,
  startedAt: aiRuns.startedAt,
  finishedAt: aiRuns.finishedAt,
  seenAt: aiRuns.seenAt,
};
type SummaryRow = Pick<AiRunRecord, Extract<keyof typeof SUMMARY, keyof AiRunRecord>> & { maxCalls: number | null; effort: string | null };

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

/** What someone is answered who asks for something of AI runs while administrators have them turned off. */
export const aiRunsOff = () => new HttpError(404, "ai_runs_off", t("ai.runError.runs_off"));

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** A count of tokens as the provider gave it, null when it is none: a provider is plain JavaScript and may give anything. */
const tokensOf = (n: unknown): number | null => (typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null);

/** Quick answers are kept beside the runs, for their changes, but neither count nor are listed as runs (ai-quick.ts). */
const isRun = ne(aiRuns.recipe, AI_QUICK);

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
    /** Starts since `since`, and the earliest of them. */
    since(key: string, since: number): { n: number; first: number | null } {
      const list = (times.get(key) ?? []).filter((t) => t >= since);
      return { n: list.length, first: list.length ? Math.min(...list) : null };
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
  // When each automation last started a run, on the clock that only moves forward (performance.now).
  const lastStarts = new Map<string, number>();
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
   * What an automation gave its run to read (rows, their pages, an address), kept with the request of the recipe `task`.
   * A request always has `data`, until it is cleared.
   */
  const givenToRead = sql`${aiRuns.recipe} = 'task' AND json_type(${aiRuns.input}, '$.request.data') IS NOT NULL`;

  /** When the next long texts (what finished runs read and noted) are to be cleared, or null when none are left. */
  function nextClear(settings: InstanceSettings): number | null {
    const oldest = db
      .select({ at: min(aiRuns.finishedAt) })
      .from(aiRuns)
      .where(
        and(isNotNull(aiRuns.finishedAt), or(sql`EXISTS (SELECT 1 FROM ai_run_steps s WHERE s.run_id = ${aiRuns.id} AND s.detail IS NOT NULL)`, givenToRead)),
      )
      .get()?.at;
    return oldest ? oldest.getTime() + settings.aiRunKeepDays * DAY : null;
  }

  /** Clears what the runs finished `aiRunKeepDays` ago or before were given, read and noted. */
  function clearDetails(settings: InstanceSettings, now: number) {
    try {
      const cutoff = new Date(now - settings.aiRunKeepDays * DAY);
      db.update(aiRuns)
        .set({ input: sql`json_remove(${aiRuns.input}, '$.request.data', '$.request.rowUrl')` })
        .where(and(isNotNull(aiRuns.finishedAt), lte(aiRuns.finishedAt, cutoff), givenToRead))
        .run();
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
                .where(and(isNotNull(aiRuns.finishedAt), lte(aiRuns.finishedAt, cutoff))),
            ),
          ),
        )
        .run();
    } catch (err) {
      app.log.warn({ err }, "Couldn't clear what old AI runs read");
    }
  }

  /**
   * Deletes the runs of automations that are gone and keeps the last AI_RUN_LIMITS.keptPerAutomation finished runs of
   * each automation (of `run`'s only, after a run).
   */
  function prune(run: AiRunRecord | null) {
    if (run && run.origin !== "automation") return;
    try {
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

  /**
   * Sets the timer for the earliest run that waits, or for the next long texts to clear; none when there is none. Long
   * texts whose time has come are cleared first.
   */
  function arm(now: number, settings: InstanceSettings) {
    const busy = [...active.keys()];
    const waiting = db
      .select({ at: min(aiRuns.notBefore) })
      .from(aiRuns)
      .where(and(inArray(aiRuns.status, WAITING), gt(aiRuns.notBefore, new Date(now)), busy.length ? notInArray(aiRuns.id, busy) : undefined))
      .get()?.at;
    let clear = nextClear(settings);
    if (clear !== null && clear <= now) {
      clearDetails(settings, now);
      clear = nextClear(settings);
    }
    const times: number[] = [];
    if (waiting) times.push(waiting.getTime());
    if (clear !== null) times.push(Math.max(clear, now + CLEAR_MIN));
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
    const now = Date.now();
    if (!settings.aiRuns) turnedOff();
    else {
      if (!settings.aiAutomations) turnedOff("automation");
      const service = usable();
      const seen = new Set<string>();
      while (active.size < settings.aiRunsParallel) {
        const run = nextDue(now, !!service, seen);
        if (!run) break;
        seen.add(run.id);
        claim(run, settings, service, now);
      }
    }
    arm(now, settings);
  }

  /** Runs (or those of one origin) are off: those not over are cancelled, and those under way stopped. */
  function turnedOff(origin?: AiRunOrigin) {
    for (const a of active.values()) if (!origin || a.origin === origin) a.controller.abort(new RunStop("off", "runs_off"));
    const busy = [...active.keys()];
    const open = db
      .select({ id: aiRuns.id })
      .from(aiRuns)
      .where(and(inArray(aiRuns.status, WAITING), origin ? eq(aiRuns.origin, origin) : undefined, busy.length ? notInArray(aiRuns.id, busy) : undefined))
      .all();
    for (const { id } of open) settle(id, WAITING, "cancelled", "runs_off");
  }

  /**
   * Whether a run's owner may have it work now, and whether they are a guest: not once their account is disabled, nor
   * for a guest while guests are off or may not start runs (or the AI service doesn't let them in).
   */
  function ownerOf(run: AiRunRecord, settings: InstanceSettings, service: AiProvider | null): { allowed: boolean; guest: boolean } {
    const owner = db.select({ role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, run.userId)).get();
    if (!mayStillEnter(db, owner)) return { allowed: false, guest: false };
    if (owner.role !== "guest") return { allowed: true, guest: false };
    return { allowed: run.origin === "chat" && settings.aiRunGuests && (!service || service.info().guests), guest: true };
  }

  /** Whether the automation a run works for is gone (its database deleted for good, say): nobody waits for its result. */
  const orphaned = (run: AiRunRecord): boolean =>
    run.origin === "automation" && !db.select({ id: automations.id }).from(automations).where(eq(automations.id, run.originId)).get();

  /** How long a run has worked, in ms: the time of its steps, those tried again included. */
  function workedMs(runId: string): number {
    const row = db.select({ ms: sum(aiRunSteps.durationMs) }).from(aiRunSteps).where(eq(aiRunSteps.runId, runId)).get();
    return Number(row?.ms ?? 0);
  }

  /**
   * Whether a run has written its text: the steps left are those its recipe can do without, and those that only put
   * together what is there.
   */
  const written = (run: AiRunRecord, recipe: AiRecipe): boolean => {
    if (!recipe.without) return false;
    const steps = stepRecords(run.id);
    return steps.every((s) => {
      if (s.seq < run.stepIndex || s.status === "done" || s.status === "skipped") return true;
      const step = { kind: s.kind, label: s.label, seq: s.seq };
      return !!recipe.without!(step, steps) || !!recipe.closes?.(step);
    });
  };

  /**
   * Starts a run whose turn came, or ends it when it can't go on (cancelled, out of time, no service for too long…). Out
   * of time or of a service, a run that has written its text still ends with it.
   */
  function claim(run: AiRunRecord, settings: InstanceSettings, service: AiProvider | null, now: number) {
    if (run.cancelRequested) return void settle(run.id, WAITING, "cancelled", "cancelled");
    const input = readInput(run);
    const recipe = recipes[run.recipe as keyof AiRecipes] as AiRecipe | undefined;
    if (!input || !recipe) return void settle(run.id, WAITING, "failed", "error");
    if (!ownerOf(run, settings, service).allowed) return void settle(run.id, WAITING, "failed", "forbidden");
    if (orphaned(run)) return void settle(run.id, WAITING, "cancelled", "gone");
    const leftMs = input.limits.ms - workedMs(run.id);
    let closing: Closing | null = null;
    if (now - run.createdAt.getTime() > AI_RUN_LIMITS.startWithinMs || leftMs <= 0) {
      if (!written(run, recipe)) return void settle(run.id, WAITING, "expired", leftMs <= 0 || run.startedAt ? "time_limit" : "too_late");
      closing = "time_limit";
    } else if (!service) {
      if (run.status !== "waiting" || run.error !== "provider_unavailable") return waitForService(run.id, now);
      // Its wait isn't over (without a service, it is only due then).
      if (!run.notBefore || run.notBefore.getTime() > now) return;
      if (!written(run, recipe)) return void settle(run.id, WAITING, "failed", "provider_unavailable");
      closing = "provider_unavailable";
    }
    const claimed = db
      .update(aiRuns)
      .set({ status: "running", startedAt: run.startedAt ?? new Date(now), notBefore: null, error: null })
      .where(and(eq(aiRuns.id, run.id), inArray(aiRuns.status, WAITING)))
      .returning()
      .get();
    if (!claimed) return;
    const a: Active = { userId: claimed.userId, origin: claimed.origin, controller: new AbortController(), provider: service ?? NO_SERVICE, live: null };
    active.set(claimed.id, a);
    ping(claimed.id, claimed.userId);
    // With its owner's own rights: what woke the worker may be a request made with a token, limited to some spaces. The AI step of a
    // routine that was set up with one reads within its spaces, as the steps after it write.
    const routine = claimed.origin === "automation" ? db.select({ keepsTo: automations.spaces }).from(automations).where(eq(automations.id, claimed.originId)).get() : null;
    void track(withoutTokenScope(() => withinSpaces(routine?.keepsTo ?? null, () => execute(claimed, input, recipe, a, now + leftMs, closing))));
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

  /**
   * Stops a run under way (throwing why) that may not go on: deleted, cancelled, its automation gone, runs (or AI
   * automations) turned off, or its owner no longer allowed to have runs. Gives the settings of now, and whether its
   * owner is a guest.
   */
  function checkpoint(run: AiRunRecord, a: Active): { settings: InstanceSettings; guest: boolean } {
    const settings = getInstanceSettings(db);
    const owner = ownerOf(run, settings, a.provider);
    const row = db.select({ cancel: aiRuns.cancelRequested }).from(aiRuns).where(eq(aiRuns.id, run.id)).get();
    if (!row) a.controller.abort(new RunStop("deleted", null));
    else if (row.cancel) a.controller.abort(new RunStop("cancel", "cancelled"));
    else if (orphaned(run)) a.controller.abort(new RunStop("cancel", "gone"));
    else if (!settings.aiRuns || (run.origin === "automation" && !settings.aiAutomations)) a.controller.abort(new RunStop("off", "runs_off"));
    else if (!owner.allowed) a.controller.abort(new RunStop("forbidden", "forbidden"));
    if (a.controller.signal.aborted) throw a.controller.signal.reason;
    return { settings, guest: owner.guest };
  }

  function stepRecords(runId: string): (AiStepRecord & { id: string })[] {
    return db
      .select({ id: aiRunSteps.id, seq: aiRunSteps.seq, kind: aiRunSteps.kind, label: aiRunSteps.label, status: aiRunSteps.status, output: aiRunSteps.output, detail: aiRunSteps.detail })
      .from(aiRunSteps)
      .where(eq(aiRunSteps.runId, runId))
      .orderBy(asc(aiRunSteps.seq))
      .all()
      .map((s) => ({ ...s, output: s.output ?? null }));
  }

  /**
   * The model calls of one step of a run. Once the service refused one, no other is sent: the step is tried again or
   * the run fails, so their answers would be lost, but still count for the person. `close` ends the step: its calls
   * still open are stopped, and waited for a moment, so that they don't add to those of the next step or run.
   */
  function callsOfStep(run: AiRunRecord, input: AiRunInput, a: Active, turns: ReturnType<typeof gate>, deadlineMs: number) {
    const over = new AbortController();
    const { signal } = over;
    // A call is given up at once when it must stop, even if the service is slow to stop.
    const givenUp = new Promise<never>((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
    givenUp.catch(() => {});
    const runStops = () => over.abort(a.controller.signal.reason);
    if (a.controller.signal.aborted) runStops();
    else a.controller.signal.addEventListener("abort", runStops, { once: true });
    const open = new Set<Promise<AiCompleteResult>>();
    let refusal: unknown = null;
    let made = 0;

    async function send(req: AiCallRequest): Promise<AiCompleteResult> {
      const size = req.system.length + req.messages.reduce((n, m) => n + m.content.length, 0);
      if (size > input.limits.charsPerCall) throw new AiRunLimitError("too_long");
      await turns.take(signal);
      try {
        if (signal.aborted) throw signal.reason;
        if (refusal) throw refusal;
        checkpoint(run, a);
        const counted = db
          .update(aiRuns)
          .set({ calls: sql`${aiRuns.calls} + 1` })
          .where(and(eq(aiRuns.id, run.id), lt(aiRuns.calls, input.limits.calls)))
          .returning({ calls: aiRuns.calls })
          .get();
        if (!counted) throw new AiRunLimitError("call_limit");
        made++;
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
            onProgress: (p) => {
              if (!signal.aborted) progress(run, a, p);
            },
          });
        } catch (err) {
          // A refusal of the service: nothing was answered, so it doesn't count against the run.
          if (!signal.aborted && providerErrorOf(err)) {
            refusal ??= err;
            db.update(aiRuns)
              .set({ calls: sql`MAX(${aiRuns.calls} - 1, 0)` })
              .where(eq(aiRuns.id, run.id))
              .run();
            made--;
          }
          throw err;
        }
        if (signal.aborted) throw signal.reason;
        const text = typeof answer?.text === "string" ? answer.text : "";
        const read = tokensOf(answer?.usage?.inputTokens);
        const written = tokensOf(answer?.usage?.outputTokens);
        db.update(aiRuns)
          .set({
            charsIn: sql`${aiRuns.charsIn} + ${size}`,
            charsOut: sql`${aiRuns.charsOut} + ${text.length}`,
            // Only what the service counted: a run without a count keeps none, instead of a zero.
            ...(read === null ? {} : { tokensIn: sql`COALESCE(${aiRuns.tokensIn}, 0) + ${read}` }),
            ...(written === null ? {} : { tokensOut: sql`COALESCE(${aiRuns.tokensOut}, 0) + ${written}` }),
          })
          .where(eq(aiRuns.id, run.id))
          .run();
        return { ...answer, text };
      } finally {
        turns.give();
      }
    }

    return {
      signal,
      /** Calls made and not refused. */
      made: () => made,
      call(req: AiCallRequest): Promise<AiCompleteResult> {
        const sent = send(req);
        open.add(sent);
        const forget = () => open.delete(sent);
        sent.then(forget, forget);
        const answer = Promise.race([sent, givenUp]);
        // A step that failed no longer looks at its other calls: their errors must not count as unhandled.
        answer.catch(() => {});
        return answer;
      },
      async close() {
        over.abort(new Error("The step is over"));
        a.controller.signal.removeEventListener("abort", runStops);
        if (!open.size) return;
        let late: NodeJS.Timeout | undefined;
        await Promise.race([
          Promise.allSettled([...open]),
          new Promise((resolve) => {
            late = setTimeout(resolve, CLOSE_MS);
            late.unref();
          }),
        ]);
        clearTimeout(late);
        if (open.size) app.log.warn({ run: run.id, calls: open.size }, "Model calls of an AI run didn't stop when told to");
      },
    };
  }

  /**
   * Works on a run from its next step to its end, until it must stop, or until its time is up (`deadlineMs`). `closing`:
   * its text is written, and the steps left make no model call any more, for this reason; also set here once the time is
   * up in a step the run can do without.
   */
  async function execute(run: AiRunRecord, input: AiRunInput, recipe: AiRecipe, a: Active, deadlineMs: number, closing: Closing | null) {
    const deadline = setTimeout(() => a.controller.abort(new RunStop("deadline", "time_limit")), Math.max(0, deadlineMs - Date.now()));
    deadline.unref();
    if (closing) clearTimeout(deadline);
    let ollama = false;
    try {
      ollama = a.provider.info().provider === "ollama";
    } catch {}
    const turns = gate(ollama ? 1 : input.limits.callsParallel);
    let current: Current | null = null;
    try {
      const steps = stepRecords(run.id);
      for (const step of steps) {
        if (step.seq < run.stepIndex || step.status === "done" || step.status === "skipped") continue;
        const { settings, guest } = checkpoint(run, a);
        const planned: AiStepPlan = { kind: step.kind, label: step.label, seq: step.seq };
        // Hardly any work, and nothing to wait for: the end of the run's time doesn't stop it.
        if (recipe.closes?.(planned)) clearTimeout(deadline);
        /** Why the run goes on without this step. */
        let failure: string | null = null;
        const calls = callsOfStep(run, input, a, turns, deadlineMs);
        const { signal } = calls;
        current = { id: step.id, seq: step.seq, startedAt: Date.now(), calls };
        db.update(aiRunSteps).set({ status: "running", startedAt: new Date(), error: null }).where(eq(aiRunSteps.id, step.id)).run();
        step.status = "running";
        a.live = { phase: "working", chars: 0, tail: "" };
        ping(run.id, run.userId);
        // The web only as long as administrators allow it and its owner isn't a guest: both may have changed since the start.
        const stepInput: AiRunInput = { ...input, guest: input.guest || guest, web: input.web && !guest && settings.aiWeb };
        const ctx: AiStepContext = {
          run: { id: run.id, userId: run.userId, origin: run.origin, originId: run.originId, recipe: run.recipe as AiStepContext["run"]["recipe"], input: stepInput },
          step: { seq: step.seq, kind: step.kind, label: step.label },
          steps: steps.map(({ id: _id, ...s }) => s),
          output: (kind) => [...steps].reverse().find((s) => s.kind === kind && s.status === "done")?.output,
          provider: a.provider,
          signal,
          deadlineMs,
          settings,
          fence: aiFence,
          web: pageFetcher(app),
          phase: (name) => {
            if (a.live && !signal.aborted) {
              a.live.phase = name;
              ping(run.id, run.userId);
            }
          },
          log: { warn: (obj, msg) => app.log.warn(obj, msg) },
          call: calls.call,
          callsLeft: () => {
            if (closing) {
              // The step wants a call, and does without.
              failure = closing;
              return 0;
            }
            const made = db.select({ calls: aiRuns.calls }).from(aiRuns).where(eq(aiRuns.id, run.id)).get()?.calls;
            return Math.max(0, input.limits.calls - (made ?? input.limits.calls));
          },
          db,
          appUrl: app.config.appUrl,
        };
        let result: AiStepResult;
        try {
          result = await recipe.run(ctx);
          // Calls the step didn't wait for.
          await calls.close();
          if (a.controller.signal.aborted) throw a.controller.signal.reason;
        } catch (err) {
          const stop = stopOf(a, err);
          const retry = stop ? null : retryOf(run, step.seq, err);
          // The service ends its calls at the same time as the run does, and may be the first to say so.
          const timeUp = stop ? stop.why === "deadline" : !!retry && Date.now() >= deadlineMs - TIME_UP_MS;
          const without = timeUp || !(stop || retry) ? recipe.without?.(planned, steps) : null;
          if (!without) throw err;
          await calls.close();
          result = without;
          failure = timeUp ? "time_limit" : failureOf(run, err);
          // Its time may also have ended while the calls stopped.
          const ended = a.controller.signal.aborted && stopOf(a, err)?.why === "deadline";
          if (timeUp || ended) {
            closing ??= "time_limit";
            clearTimeout(deadline);
            // The run goes on: what stops it from here on is new.
            if (ended) a.controller = new AbortController();
          }
        }
        const status: AiRunStepStatus = result?.skipped ? "skipped" : "done";
        const output = result?.output ?? null;
        const detail = typeof result?.detail === "string" ? result.detail : null;
        const proposals = (result?.proposals ?? []).map((p: AiProposalDraft) => proposalSchema.parse(p));
        const ended = new Date();
        const spent = workedOn(current);
        const written = db.transaction((tx) => {
          const moved = tx
            .update(aiRuns)
            .set({ stepIndex: step.seq + 1 })
            .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
            .returning({ id: aiRuns.id })
            .get();
          if (!moved) return false;
          tx.update(aiRunSteps)
            .set({ status, output, detail, ...spent, finishedAt: ended, error: failure })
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
                  createdAt: ended,
                })),
              )
              .run();
          }
          return true;
        });
        // Gone, or ended meanwhile (an administrator's cancel of a run that no longer listened).
        if (!written) throw a.controller.signal.aborted ? a.controller.signal.reason : new RunStop("deleted", null);
        step.status = status;
        step.output = output;
        step.detail = detail;
        current = null;
        retries.delete(run.id);
      }
      checkpoint(run, a);
      a.live = null;
      await finish(run, resultWithWords(app, run, recipe.result(steps.map(({ id: _id, ...s }) => s))));
    } catch (err) {
      // Why it stops is known: running out of time while its other calls stop doesn't change it.
      clearTimeout(deadline);
      await current?.calls.close();
      halt(run, a, err, current);
    } finally {
      clearTimeout(deadline);
      active.delete(run.id);
      ping(run.id, run.userId);
      pump();
    }
  }

  /** What a try of a step adds to its calls and to the time worked on it. */
  function workedOn(step: Current) {
    return {
      calls: sql`${aiRunSteps.calls} + ${step.calls.made()}`,
      durationMs: sql`COALESCE(${aiRunSteps.durationMs}, 0) + ${Math.max(0, Date.now() - step.startedAt)}`,
    };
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

  /**
   * How a step is tried again after this error: how often it was by then, and how long the run waits before. Null when
   * it isn't: the error doesn't pass, or the step was tried often enough. The run of a routine, which nobody waits for,
   * is more patient with a service that is too busy or down; a call that timed out was paid for, and counts as in the chat.
   */
  function retryOf(run: Pick<AiRunRecord, "id" | "origin">, seq: number, err: unknown): { n: number; wait: number; kind: AiErrorKind } | null {
    const refusal = providerErrorOf(err);
    if (!refusal || !AI_PASSING_ERRORS.includes(refusal.kind)) return null;
    const patient = run.origin === "automation" && refusal.kind !== "timeout";
    const most = patient ? AI_RUN_LIMITS.automationRetries : AI_RUN_LIMITS.retries;
    const delays = patient ? AI_RUN_LIMITS.automationRetryDelaysMs : AI_RUN_LIMITS.retryDelaysMs;
    if (refusal.retryAfterMs > (patient ? AI_RUN_LIMITS.automationRetryMaxMs : AI_RUN_LIMITS.retryMaxMs)) return null;
    const last = retries.get(run.id);
    const n = last?.seq === seq ? last.n + 1 : 1;
    if (n > most) return null;
    return { n, wait: refusal.retryAfterMs || delays[n - 1]!, kind: refusal.kind };
  }

  /** The code (AI_RUN_ERRORS) of an error that ends a step for good. One that nobody foresaw is logged. */
  function failureOf(run: AiRunRecord, err: unknown): string {
    if (err instanceof AiRunLimitError || err instanceof AiAnswerError) return err.code;
    const refusal = providerErrorOf(err);
    if (refusal) return refusal.kind;
    app.log.warn({ err, run: run.id }, "An AI run, or a step of it, failed");
    return "error";
  }

  /** Why a run under way was told to stop, or null when it wasn't: something in it failed. */
  const stopOf = (a: Active, err: unknown): RunStop | null => {
    const reason: unknown = a.controller.signal.aborted ? a.controller.signal.reason : err;
    return reason instanceof RunStop ? reason : null;
  };

  /** A run stopped before its end: why, and what becomes of it and of its step. */
  function halt(run: AiRunRecord, a: Active, err: unknown, step: Current | null) {
    const reason = stopOf(a, err);
    const now = Date.now();
    /** The step goes back to the queue (it starts again from its beginning). */
    const stepPending = (error: string | null) => {
      if (step) {
        db.update(aiRunSteps)
          .set({ status: "pending", startedAt: null, error, ...workedOn(step) })
          .where(eq(aiRunSteps.id, step.id))
          .run();
      }
    };
    const fail = (status: AiRunStatus, code: string) => {
      if (step) {
        db.update(aiRunSteps)
          .set({ status: "failed", error: code, ...workedOn(step), finishedAt: new Date(now) })
          .where(eq(aiRunSteps.id, step.id))
          .run();
      }
      settle(run.id, ["running"], status, code);
    };
    if (reason) {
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
      if (reason.why === "forbidden") return fail("failed", "forbidden");
      return fail("cancelled", reason.code ?? "cancelled");
    }
    const retry = step && retryOf(run, step.seq, err);
    if (!retry) return fail("failed", failureOf(run, err));
    retries.set(run.id, { seq: step.seq, n: retry.n });
    stepPending(retry.kind);
    const waiting = db
      .update(aiRuns)
      .set({ status: "waiting", error: retry.kind, notBefore: new Date(now + retry.wait) })
      .where(and(eq(aiRuns.id, run.id), eq(aiRuns.status, "running")))
      .returning({ id: aiRuns.id })
      .get();
    if (waiting) ping(run.id, run.userId);
  }

  // --- Starting runs -----------------------------------------------------------------------------------------------

  const limitError = (limit: string, max: number, message: string, retryAfterMs?: number) =>
    new HttpError(429, "ai_run_limit", message, { limit, max, ...(retryAfterMs && retryAfterMs > 0 ? { retryAfter: Math.ceil(retryAfterMs / 1000) } : {}) });

  /** Runs of a person (or of an origin) since a time, counted in the table and in memory (deleted runs still count). */
  function startedSince(where: SQL, key: string, since: number): { n: number; first: number | null } {
    const row = db
      .select({ n: count(), first: min(aiRuns.createdAt) })
      .from(aiRuns)
      .where(and(where, isRun, gte(aiRuns.createdAt, new Date(since))))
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
    const passed = sinceLastStart(originId, one, now);
    if (passed !== null && passed < AI_RUN_LIMITS.automationCoolDownMs) {
      throw limitError("cool_down", 1, t("error.aiAutomationRuns"), AI_RUN_LIMITS.automationCoolDownMs - passed);
    }
  }

  /**
   * The time in ms since an automation last started a run, or null when none is known. Setting the server's clock back
   * doesn't make it longer to wait; after a restart, only the dates of its runs tell, and one still to come tells nothing.
   */
  function sinceLastStart(automationId: string, runs: SQL, now: number): number | null {
    const known = lastStarts.get(automationId);
    if (known !== undefined) return performance.now() - known;
    const stored = db.select({ at: max(aiRuns.createdAt) }).from(aiRuns).where(runs).get()?.at?.getTime();
    return stored === undefined || stored > now ? null : now - stored;
  }

  /** Checks who asks and that runs are on: the person, as a row. */
  function asker(userId: string, origin: AiRunOrigin, settings: InstanceSettings) {
    if (!settings.aiRuns) throw aiRunsOff();
    if (origin === "automation" && !settings.aiAutomations) throw notFound();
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
   * HttpError: 400 for a bad request, 404 ai_runs_off with runs off, 404 not_found with AI automations off (for an
   * automation) or for an unknown or disabled person, 403 guest_forbidden, 409 ai_unavailable (no AI service), 429
   * ai_run_limit (details.limit: per_day, per_hour, open, automation_day, cool_down) or ai_daily_limit (the requests of
   * the day are used up, or too few are left for an automation: details.scope person or server, for everyone's), 409
   * ai_run_busy (the conversation has a run at work).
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
    const { service, recipe, input, steps } = prepare(user, s, settings);
    const now = Date.now();
    checkLimits(userId, s.origin, s.originId, settings, now);
    const budget = service.budget(userId);
    // A routine with fewer requests left than its run needs would spend them and fail: it is skipped, as with none left.
    const needed = s.origin === "automation" ? Math.min(recipe.estimate(input, !!service.search).minCalls, input.limits.calls) : 1;
    if (budget.limit > 0 && budget.limit - budget.used < needed) {
      const everyone = budget.scope === "server";
      const message = t(everyone ? "error.aiDailyLimitAll" : "error.aiDailyLimit");
      throw new HttpError(429, "ai_daily_limit", message, { limit: budget.limit, scope: everyone ? "server" : "person" });
    }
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
    if (s.origin === "automation") {
      starts.add(`automation:${s.originId}`, now);
      const steady = performance.now();
      lastStarts.set(s.originId, steady);
      if (lastStarts.size > 5000) for (const [id, at] of lastStarts) if (steady - at >= AI_RUN_LIMITS.automationCoolDownMs) lastStarts.delete(id);
    }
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
    const estimate = recipe.estimate(input, !!service.search);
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

  function summary(run: SummaryRow, steps: number): AiRunSummary {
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
      maxCalls: run.maxCalls ?? 0,
      effort: isAiEffortLevel(run.effort) ? run.effort : "default",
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
          shown = recipe.shown({ seq: s.seq, kind: s.kind, label: s.label, status: s.status, output: s.output ?? null, detail: null }) ?? null;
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
    const input = readInput(run);
    return {
      ...summary({ ...run, maxCalls: input?.limits.calls ?? null, effort: input?.effort ?? null }, steps.length),
      stepList,
      result: run.status === "done" || run.status === "delivering" ? (run.result ?? null) : null,
      live: live ? { ...live } : null,
      maxMs: input?.limits.ms ?? 0,
    };
  }

  /**
   * A person's runs, newest first (at most `limit`, 50 by default): of an origin, a conversation or automation, only
   * those not over (`open`) or finished and not seen yet (`unseen`).
   */
  function list(userId: string, filter: { origin?: AiRunOrigin; originId?: string; open?: boolean; unseen?: boolean; limit?: number } = {}): AiRunSummary[] {
    const where = and(
      eq(aiRuns.userId, userId),
      isRun,
      filter.origin ? eq(aiRuns.origin, filter.origin) : undefined,
      filter.originId ? eq(aiRuns.originId, filter.originId) : undefined,
      filter.open ? inArray(aiRuns.status, OPEN) : undefined,
      filter.unseen ? and(notInArray(aiRuns.status, OPEN), isNull(aiRuns.seenAt)) : undefined,
    );
    const limit = Math.min(LIST_MAX, Math.max(1, Math.floor(filter.limit ?? 50)));
    const runs = db.select(SUMMARY).from(aiRuns).where(where).orderBy(desc(aiRuns.createdAt), desc(aiRuns.id)).limit(limit).all();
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

  /** Deletes runs (stopped first when under way). Those not over are told to the listeners as cancelled. */
  function remove(where: SQL | undefined): number {
    const ids = db.select({ id: aiRuns.id }).from(aiRuns).where(where).all().map((r) => r.id);
    const open = db
      .select()
      .from(aiRuns)
      .where(and(where, inArray(aiRuns.status, OPEN)))
      .all();
    for (const id of ids) {
      active.get(id)?.controller.abort(new RunStop("deleted", null));
      retries.delete(id);
    }
    for (let i = 0; i < ids.length; i += 500) db.delete(aiRuns).where(inArray(aiRuns.id, ids.slice(i, i + 500))).run();
    const finishedAt = new Date();
    for (const run of open) emit({ type: "finished", run: { ...run, status: "cancelled", error: "cancelled", notBefore: null, finishedAt } });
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

  // Runs turned off stop at once; other limits (runs at once, days kept) hold from now on.
  const unwatch = watchInstanceSettings(db, () => pump());

  /** Stops the worker: runs under way go back to the queue (they start again at the next start), without counting a restart. */
  async function stop() {
    if (stopped) return;
    stopped = true;
    unwatch();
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
    /**
     * Listens to runs starting and finishing (the activity log, notices; a run deleted before it was over finishes as
     * cancelled). Gives a way to stop listening.
     */
    on(listener: (event: AiRunEvent) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    preview,
    /** Prepares a quick answer of the chat, which isn't a run: see ai-quick.ts. */
    quick: (...args: Parameters<typeof quickTurn> extends [unknown, ...infer Rest] ? Rest : never) => quickTurn(app, ...args),
    /** What an answer of the chat that isn't a quick one was given that isn't the person's own: see ai-quick.ts. */
    answerRead: (...args: Parameters<typeof answerRead> extends [unknown, ...infer Rest] ? Rest : never) => answerRead(app, ...args),
    /** The changes of an answer as they are now, for its owner. */
    changes: (userId: string, answer: string) => answerChanges(app, userId, answer),
    /** The id its changes are kept under, by the id the browser gave the question; null when it changed nothing. */
    asked: (userId: string, askId: string): string | null => {
      const answer = answerIdOf(userId, askId);
      return answerChanges(app, userId, answer).length ? answer : null;
    },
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

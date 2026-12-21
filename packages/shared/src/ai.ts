import type { MessageKey } from "./i18n/types.js";

/**
 * AI runs: work a model does in several steps on the server (plan, gather, draft, review…), for a person's question in
 * the chat or for an automation. A run goes on when its tab is closed, survives a restart of the server, and keeps to
 * limits set by administrators (Administration › AI). The engine is apps/server/src/ai-runs.ts.
 */

/** Where a run comes from: a conversation of the AI assistant, or an automation's `ai` step. */
export const AI_RUN_ORIGINS = ["chat", "automation"] as const;
export type AiRunOrigin = (typeof AI_RUN_ORIGINS)[number];

/** The ways a run works: `answer` (a question in the chat), `task` (an automation's instructions). */
export const AI_RECIPES = ["answer", "task"] as const;
export type AiRecipeName = (typeof AI_RECIPES)[number];

/**
 * - queued: waits for its turn (or to start again after a restart);
 * - running: a step is under way;
 * - waiting: waits to try a step again (the service asked to slow down) or for the AI service to come back;
 * - delivering: done, its result being handed over (to the automation that started it): never done twice;
 * - done, failed (see `error`), cancelled (stopped by its owner or an administrator), expired (ran out of time).
 */
export const AI_RUN_STATUSES = ["queued", "running", "waiting", "delivering", "done", "failed", "cancelled", "expired"] as const;
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];
/** Runs not over yet. */
export const AI_RUN_OPEN_STATUSES = ["queued", "running", "waiting", "delivering"] as const satisfies readonly AiRunStatus[];
export const isOpenAiRun = (status: AiRunStatus) => (AI_RUN_OPEN_STATUSES as readonly AiRunStatus[]).includes(status);

export const AI_RUN_STEP_STATUSES = ["pending", "running", "done", "failed", "skipped"] as const;
export type AiRunStepStatus = (typeof AI_RUN_STEP_STATUSES)[number];

export const AI_PROPOSAL_STATUSES = ["open", "applying", "applied", "dismissed", "failed"] as const;
export type AiProposalStatus = (typeof AI_PROPOSAL_STATUSES)[number];

/**
 * How much the model thinks, as the assistant plugin names it (apps/server/plugins/assistant/effort.js): "default"
 * sends nothing and leaves it to the service.
 */
export const AI_EFFORT_LEVELS = ["default", "off", "low", "medium", "high", "max"] as const;
export type AiEffortLevel = (typeof AI_EFFORT_LEVELS)[number];
export const isAiEffortLevel = (value: unknown): value is AiEffortLevel => (AI_EFFORT_LEVELS as readonly unknown[]).includes(value);

/** How much longer a run may take at an effort: the more the model thinks, the longer each answer takes. */
export const AI_EFFORT_FACTORS: Readonly<Record<AiEffortLevel, number>> = { default: 1, off: 1, low: 1, medium: 1.5, high: 2, max: 4 };

/** One level below (sub-steps, such as the notes of a thorough answer, think a little less than the run). */
export function lowerEffort(level: AiEffortLevel): AiEffortLevel {
  return level === "max" ? "high" : level === "high" ? "medium" : level === "medium" ? "low" : level;
}

/** The efforts a person chooses by name in the assistant, as levels (the plugin's PRESETS, effort.js). */
const AI_EFFORT_CHOICES: Readonly<Record<string, AiEffortLevel>> = { fast: "low", thorough: "high", max: "max" };

/**
 * The level of what a person chose ("fast", "thorough", "max", or a level): undefined for "default", nothing or
 * anything unknown, which leaves it to the administrators' setting for runs.
 */
export function chosenEffort(choice: string | null | undefined): AiEffortLevel | undefined {
  if (!choice || choice === "default") return undefined;
  if (Object.hasOwn(AI_EFFORT_CHOICES, choice)) return AI_EFFORT_CHOICES[choice];
  return isAiEffortLevel(choice) ? choice : undefined;
}

/** The fixed bounds of runs; the others are instance settings (`aiRunsPerDay`, `aiRunCalls`…). */
export const AI_RUN_LIMITS = {
  /** Runs a person may start in an hour, from the chat. */
  perHour: 6,
  /** Runs of a person from the chat at work (not over) at once, and of one conversation. */
  openPerUser: 2,
  openPerConversation: 1,
  /** Runs one automation may start in 24 hours, and the time between two. */
  perAutomationDay: 20,
  automationCoolDownMs: 60_000,
  /** The longest a run may work, whatever its effort, in minutes. */
  maxMinutes: 60,
  /** Characters a model call may send (instructions and messages together). */
  charsPerCall: 60_000,
  /** Restarts of the server a run survives; at the next, it fails ("interrupted"). */
  attempts: 3,
  /** Times a step is tried again after the service asked to slow down or was down, and the waits between. */
  retries: 2,
  retryDelaysMs: [5_000, 30_000] as readonly number[],
  /** The longest wait a service may ask for before a step is tried again; asked for longer, the run fails. */
  retryMaxMs: 120_000,
  /** How long a run waits for the AI service to come back (it restarts when its settings change). */
  providerWaitMs: 10 * 60_000,
  /** A run whose turn comes later than this after it was asked for (the server was off) neither starts nor goes on. */
  startWithinMs: 24 * 3600_000,
  /** Finished runs kept per automation. */
  keptPerAutomation: 20,
  /** The last characters of the text being written that a run's progress shows. */
  liveChars: 4_000,
  /** Largest request a run may be started with (its JSON). */
  requestBytes: 256 * 1024,
} as const;

/**
 * How long a run may work, in ms: the administrators' minutes times the effort's factor, at most AI_RUN_LIMITS.maxMinutes.
 * The time it waits (for its turn, to try a step again, for the AI service, for the server to start) doesn't count.
 */
export function aiRunMs(minutes: number, effort: AiEffortLevel): number {
  return Math.round(Math.min(AI_RUN_LIMITS.maxMinutes, Math.max(1, minutes) * AI_EFFORT_FACTORS[effort]) * 60_000);
}

/**
 * Why a run failed, was cancelled or expired (its `error`), each with a text (`ai.runError.<code>`):
 * - interrupted: the server stopped during it more than AI_RUN_LIMITS.attempts times;
 * - delivery_interrupted: the server stopped while its result was being handed over (it is never handed over twice);
 * - delivery_failed: the automation could not take the result;
 * - provider_unavailable: no AI service for AI_RUN_LIMITS.providerWaitMs;
 * - quota_exhausted, key, model, daily_limit, rate_limited, too_fast, down, timeout, refused: what the service said
 *   (the last four only once the step was tried again AI_RUN_LIMITS.retries times);
 * - call_limit, time_limit: the run's bounds (time_limit also for a run cut off that couldn't go on within
 *   AI_RUN_LIMITS.startWithinMs); too_late: it couldn't start in that time; too_long: a step sent too much text;
 * - runs_off: administrators turned runs off; forbidden: its owner may no longer start runs (disabled, or a guest);
 * - gone: what it was for (its automation) no longer exists;
 * - cancelled: stopped by its owner or an administrator; error: anything else.
 */
export const AI_RUN_ERRORS = [
  "interrupted",
  "delivery_interrupted",
  "delivery_failed",
  "provider_unavailable",
  "quota_exhausted",
  "key",
  "model",
  "daily_limit",
  "rate_limited",
  "too_fast",
  "down",
  "timeout",
  "refused",
  "call_limit",
  "time_limit",
  "too_late",
  "too_long",
  "runs_off",
  "forbidden",
  "gone",
  "cancelled",
  "error",
] as const;
export type AiRunError = (typeof AI_RUN_ERRORS)[number];

/** The text of a run's error code; an unknown code reads as "error". */
export function aiRunErrorKey(code: string | null | undefined): MessageKey {
  const known = (AI_RUN_ERRORS as readonly string[]).includes(code ?? "") ? (code as AiRunError) : "error";
  return `ai.runError.${known}`;
}

/** What a run is doing now (not stored): the step's phase, and the end of the text the model is writing. */
export interface AiRunLive {
  /** The step's kind, "thinking" while the model thinks before writing, or "writing". */
  phase: string;
  /** Characters written in the current step. */
  chars: number;
  /** The last AI_RUN_LIMITS.liveChars of them: raw model text, to show as plain text only. */
  tail: string;
}

/** A step of a run, as its owner sees it. */
export interface AiRunStepView {
  seq: number;
  kind: string;
  label: string;
  status: AiRunStepStatus;
  /** What the timeline may show of it (sub-questions, sources, issues), as the recipe chose; never page text. */
  shown: unknown;
  calls: number;
  /** The time worked on it, over all its tries (without the waits between); null before the first. */
  durationMs: number | null;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

/** A run in a list (no steps). Dates are ISO strings. */
export interface AiRunSummary {
  id: string;
  origin: AiRunOrigin;
  originId: string;
  recipe: AiRecipeName;
  status: AiRunStatus;
  /** A code of AI_RUN_ERRORS once it failed; while waiting, why it waits (rate_limited, provider_unavailable…). */
  error: string | null;
  stepIndex: number;
  steps: number;
  calls: number;
  maxCalls: number;
  effort: AiEffortLevel;
  cancelRequested: boolean;
  notBefore: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  seenAt: string | null;
}

/** A run with its steps, as its owner sees it. */
export interface AiRunView extends AiRunSummary {
  stepList: AiRunStepView[];
  /** What the run produced once done (the recipe's result), else null. */
  result: unknown;
  /** Only while a step is under way. */
  live: AiRunLive | null;
  /** The time it may work at most, in ms (its waits don't count): compare it with the sum of its steps' `durationMs`. */
  maxMs: number;
}

/** A change a run suggests, as its owner sees it in the run (what exactly it would write comes with its preview). */
export interface AiRunProposalView {
  id: string;
  seq: number;
  /** The kind of change: a tool name of the closed list (create_page, add_database_row…). */
  tool: string;
  /** The page, row or database it is about, if any. */
  targetId: string | null;
  /** One line, written by the model: to show as plain text only. */
  summary: string;
  status: AiProposalStatus;
  /** What applying it made (the id of the new page…). */
  appliedRef: string | null;
  error: string | null;
  createdAt: string;
  /** When it was applied or dismissed, or failed. */
  decidedAt: string | null;
}

/** GET /api/ai/info: whether the person may start a run now, with what, and how much they have left. */
export interface AiInfo {
  /** An AI service is set up, and lets this person in. False: nothing can be started; the lists below are empty. */
  available: boolean;
  /** Which kind of service answers (anthropic, openai, deepseek, ollama…); null when unavailable. */
  service: string | null;
  /** The efforts the person may choose, "default" (the administrators' setting) first. One: nothing to choose. */
  efforts: string[];
  /** The level runs use when nobody chooses. */
  effort: AiEffortLevel;
  /** Runs may search the web for them: administrators allow it, a search service is set, and they aren't a guest. */
  web: boolean;
  /** The host of the search service, for the consent; null without the web. */
  searchHost: string | null;
  /** Their automations may have an `ai` step. */
  automations: boolean;
  /** The bounds of one run: model calls, and minutes of work before the effort's factor (see aiRunMs). */
  limits: { calls: number; minutes: number };
  /** Runs started and at work, and the most of each. */
  usage: AiRunUsage;
  /** Their requests to the AI service today (chat, quick actions and runs together; limit 0: none), or null when unavailable. */
  budget: { limit: number; used: number } | null;
}

/** POST /api/ai/runs/preview: what a run would do, for the consent shown before it starts. No model call is made for it. */
export interface AiRunPreview {
  recipe: AiRecipeName;
  steps: { kind: string; label: string }[];
  minCalls: number;
  maxCalls: number;
  maxMs: number;
  effort: AiEffortLevel;
  /** Whether administrators let this person's runs read the web (the request says whether it is wanted). */
  web: boolean;
  searchHost: string | null;
  usage: AiRunUsage;
}

/** GET /api/admin/ai/runs: a run as administrators see it: whose, where from and how it goes; never its text. */
export interface AiAdminRun {
  id: string;
  person: { id: string; name: string; email: string };
  origin: AiRunOrigin;
  status: AiRunStatus;
  /** A code of AI_RUN_ERRORS (see aiRunErrorKey). */
  error: string | null;
  cancelRequested: boolean;
  calls: number;
  maxCalls: number;
  /** The time it worked so far, in ms, without its waits. */
  durationMs: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** What a person may still start, for the chat's offer and Administration. */
export interface AiRunUsage {
  perDay: number;
  usedDay: number;
  perHour: number;
  usedHour: number;
  open: number;
  openMax: number;
}

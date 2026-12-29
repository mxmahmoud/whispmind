import type { AiEffortLevel, AiRecipeName, AiRunOrigin, InstanceSettings, Locale } from "@whispmind/shared";
import type { AiFence } from "./ai-fence.js";
import type { PageFetcher } from "./ai-web.js";
import type { Db } from "./db/index.js";
import type { aiRuns } from "./db/schema.js";

/**
 * The pieces of AI runs (ai-runs.ts): the AI service a plugin provides, the recipes that say what a run does, and what
 * a recipe's step may use.
 */

// --- The AI service ----------------------------------------------------------------------------------------------------

/** A message of a model call. */
export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

/** What the service is, for the engine and the routes; never its key. */
export interface AiProviderInfo {
  /** False while it isn't set up (no key, no address): runs wait for it as if there were none. */
  available: boolean;
  /** The plugin's provider id: anthropic, openai, mistral, ollama. Ollama gets one model call at a time. */
  provider: string;
  model: string;
  /** Which kind of service answers (the provider, or "deepseek" for a DeepSeek address…). */
  service: string;
  /** Whether the plugin lets guests use it. */
  guests: boolean;
  /** The efforts people may choose, "default" first, as the plugin names them (fast, thorough, max: see its effort.js). */
  efforts: string[];
  /**
   * The characters that one call may hold, system text and messages together, with room left for its answer: set where the
   * administrator said how much context the model has. Absent: the run's own bound, and little for Ollama.
   */
  callChars?: number;
  /** The effort runs use when the person chose none (the plugin's `effortRuns`). */
  runEffort?: AiEffortLevel;
  /** The lowest effort administrators chose for any use (none chosen: absent): a lighter step doesn't go below it. */
  lowestEffort?: AiEffortLevel;
  /** Whether it can search the web (a search service is set in the plugin). */
  search: boolean;
  /** The host of the search service, for the consent card ("searches through search.example.org"). */
  searchHost?: string | null;
}

/** Progress of a model call: the model thinks (nothing is said of what), or wrote more text. */
export interface AiProgress {
  thinking?: boolean;
  /** The text written since the last progress (not all of it). */
  text?: string;
}

export interface AiCompleteRequest {
  userId: string;
  use: "run";
  system: string;
  messages: AiMessage[];
  /** The level to use; the provider lowers it to what its service and administrators allow. Absent: its setting for runs. */
  effort?: AiEffortLevel;
  /**
   * Aborted when the run is cancelled or runs out of time, when the server or the provider stops, and when the step the
   * call is for is over (another of its calls was refused). The call must then stop and reject soon: the run waits for
   * it a few seconds before it gives its place to another.
   */
  signal: AbortSignal;
  /** The time (ms since 1970, as Date.now()) at which the call must be over, whatever the service does. */
  deadlineMs: number;
  /** The longest answer to keep, in characters: past it, the answer ends "cut". */
  maxChars: number;
  onProgress?: (progress: AiProgress) => void;
}

export interface AiCompleteResult {
  text: string;
  /** ok: the model finished; cut: it stopped at a limit (length, time); declined: it refused to answer. */
  ended: "ok" | "cut" | "declined";
  /** The tokens the service said it read and wrote for the call, as far as it gave them: never an estimate. */
  usage?: { inputTokens?: number; outputTokens?: number };
}

/** A passage of a page or of the app's help, found by `retrieve`. */
export interface AiPassage {
  /** The page's id, or the help section's. */
  id: string;
  title: string;
  text: string;
  /** For a page: the title of the database or page it belongs to (when the person may read that one), "" for none. */
  in?: string;
  /** For a page: the day it was last changed (2027-03-04). */
  updated?: string;
}

export interface AiRetrieveRequest {
  userId: string;
  query: string;
  /** Only this page (and what is under it). */
  pageId?: string;
  source: "workspace" | "help";
  /** The language the person reads ("de"): the titles of the help are given in it. */
  language?: string;
  signal?: AbortSignal;
}

export interface AiRetrieveResult {
  sources: unknown[];
  passages: AiPassage[];
  /**
   * The databases whose rows may answer the question (their ids), best first: those it names, and those its passages led
   * to. The run reads their rows itself, with the person's rights then. Absent where the workspace may not be searched:
   * a run then reads no database but those of the page it is about.
   */
  databases?: string[];
}

export interface AiSearchRequest {
  userId: string;
  query: string;
  max: number;
  /** The language the person reads ("de"): the results are wanted in it where the service can tell. */
  language?: string;
  signal: AbortSignal;
}

/**
 * The AI service, as the assistant plugin provides it (ServerPluginApi.ai.provide). Its key never leaves the plugin.
 * Every call is counted against the person's daily limit and the server's, as a request of the chat is.
 */
export interface AiProvider {
  info(): AiProviderInfo;
  /**
   * The person's requests of the day: their limit (0: none) and how many they used; everyone's (`scope` "server"), once
   * those of the whole server are used up. No scope: the person's.
   */
  budget(userId: string): { limit: number; used: number; scope?: "person" | "server" };
  /** Asks the model. Throws an error with a `kind` (AiErrorKind) and maybe `retryAfterMs` when the service refuses. */
  complete(req: AiCompleteRequest): Promise<AiCompleteResult>;
  /** Passages of the pages the person may read, or of the app's help (rights checked for each page). */
  retrieve?(req: AiRetrieveRequest): Promise<AiRetrieveResult>;
  /** Results of the web search service (addresses the run may then read). */
  search?(req: AiSearchRequest): Promise<{ results: { url: string; title: string; snippet?: string }[] }>;
}

/**
 * The kinds of refusal a provider throws (as `error.kind`), as the assistant plugin types them, plus `timeout` (the
 * service took too long). rate_limited, too_fast, down and timeout pass: the step is tried again; the others don't.
 */
export const AI_ERROR_KINDS = ["rate_limited", "quota_exhausted", "daily_limit", "too_fast", "key", "model", "down", "timeout", "refused"] as const;
export type AiErrorKind = (typeof AI_ERROR_KINDS)[number];
export const AI_PASSING_ERRORS: readonly AiErrorKind[] = ["rate_limited", "too_fast", "down", "timeout"];

/** An error a provider may throw; any error with a known `kind` is read the same way. */
export class AiProviderError extends Error {
  constructor(
    public kind: AiErrorKind,
    message = kind,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** The kind of a provider's error and the wait it asks for, or null when it isn't one. */
export function providerErrorOf(error: unknown): { kind: AiErrorKind; retryAfterMs: number } | null {
  if (!error || typeof error !== "object") return null;
  const kind = (error as { kind?: unknown }).kind;
  if (typeof kind !== "string" || !(AI_ERROR_KINDS as readonly string[]).includes(kind)) return null;
  const wait = Number((error as { retryAfterMs?: unknown }).retryAfterMs);
  return { kind: kind as AiErrorKind, retryAfterMs: Number.isFinite(wait) && wait > 0 ? wait : 0 };
}

// --- Runs --------------------------------------------------------------------------------------------------------------

/** A run as stored (table ai_runs). */
export type AiRunRecord = typeof aiRuns.$inferSelect;

/** What starts a run (ai-runs.ts `start`). */
export interface AiRunStart {
  origin: AiRunOrigin;
  /** The conversation or the automation. */
  originId: string;
  /**
   * The chat message, or the automation's claim key: starting again with the same key gives the same run, without
   * counting it twice. Null or absent: a new run each time.
   */
  originKey?: string | null;
  recipe: AiRecipeName;
  /** The recipe's own input (the question and what may be read, the instructions…), checked by its `request` schema. */
  request: unknown;
  /** The effort the person chose, already limited by the plugin; absent: the service's setting for runs. */
  effort?: AiEffortLevel;
  /** The language the run writes in; absent: its owner's. */
  locale?: Locale;
}

/** The bounds of a run, taken from the instance settings when it starts (they hold for it however these change). */
export interface AiRunLimits {
  calls: number;
  /** How long it may work, in ms: the time of its steps, without the time it waits. */
  ms: number;
  /** Characters a model call may send. */
  charsPerCall: number;
  /** Model calls at the same time. */
  callsParallel: number;
}

/** A run's `input` column. */
export interface AiRunInput {
  request: Record<string, unknown>;
  effort: AiEffortLevel;
  locale: Locale;
  /** Whether its owner was a guest when it started (guests never get the web). For a step: or has become one since. */
  guest: boolean;
  /**
   * Whether administrators allowed the web when it started (the request says whether it is wanted). For a step: and
   * still do, and its owner isn't a guest now. A step must check this one before it searches or reads the web.
   */
  web: boolean;
  limits: AiRunLimits;
}

/** A step as a recipe plans it. */
export interface AiStepPlan {
  kind: string;
  label?: string;
  /** Its place among the steps, once the run has them. */
  seq?: number;
}

/** A step done before, for the steps after it. */
export interface AiStepRecord {
  seq: number;
  kind: string;
  label: string;
  status: "pending" | "running" | "done" | "failed" | "skipped";
  output: unknown;
  /** The long text it gave (AiStepResult.detail), while the run works; null where the run is shown to its owner. */
  detail: string | null;
}

/** A change a step suggests (see ai-proposals.ts): checked by the step, stored with its output. */
export interface AiProposalDraft {
  tool: string;
  targetId?: string | null;
  arguments: Record<string, unknown>;
  summary?: string;
}

/** What a step gives back. */
export interface AiStepResult {
  /** For the next steps and the result (stored as JSON). */
  output?: unknown;
  /** The long text behind it (what was read, notes), also for the next steps: cleared after `aiRunKeepDays`. */
  detail?: string | null;
  /** Nothing to do (no web asked for, the review found nothing…). */
  skipped?: boolean;
  proposals?: AiProposalDraft[];
}

/** A model call of a step, through the engine. */
export interface AiCallRequest {
  system: string;
  messages: AiMessage[];
  /** Absent: the run's effort. */
  effort?: AiEffortLevel;
  /** The longest answer to keep, in characters (default 30,000). */
  maxChars?: number;
}

/** A run's bound was reached during a step (see AiRunError codes call_limit and too_long). */
export class AiRunLimitError extends Error {
  constructor(public code: "call_limit" | "too_long") {
    super(code);
  }
}

/**
 * The model gave nothing a step can use, and asking again didn't help: ends the run (AiRunError bad_answer, or no_room when the
 * length of the answer was used up before its first word).
 */
export class AiAnswerError extends Error {
  constructor(readonly code: "bad_answer" | "no_room" = "bad_answer") {
    super(code);
  }
}

/** What a recipe's step may use. */
export interface AiStepContext {
  run: {
    id: string;
    userId: string;
    origin: AiRunOrigin;
    originId: string;
    recipe: AiRecipeName;
    input: AiRunInput;
  };
  step: { seq: number; kind: string; label: string };
  /** All the steps of the run, in order, with the outputs of those done. */
  steps: AiStepRecord[];
  /** The output of the last done step of this kind, or undefined. */
  output(kind: string): unknown;
  /** The service, for retrieve and search (a model call goes through `call`). */
  provider: AiProvider;
  /**
   * Asks the model: counted against the run's calls (it throws AiRunLimitError past them, or when the text is longer
   * than the run's charsPerCall), at most `callsParallel` at once, ended at the run's deadline. A refusal of the service
   * is thrown as it came, and ends the step's calls: those waiting for their turn, and any made later in the step, throw
   * the same one without being sent. The engine decides whether to try the step again. Calls still open when the step
   * throws or gives its result are stopped.
   */
  call(req: AiCallRequest): Promise<AiCompleteResult>;
  /** The model calls the run may still make. */
  callsLeft(): number;
  /** Aborted when the run must stop or the step is over: no work should go on after it. */
  signal: AbortSignal;
  /** The time the run must be over (ms since 1970). */
  deadlineMs: number;
  /** The instance settings as they are now (web lists…). */
  settings: InstanceSettings;
  fence: AiFence;
  /** The database, to read what the run's owner may (permissions.ts); a step never writes to it. */
  db: Db;
  /** This server's address (config.appUrl), for the sanitizer. */
  appUrl: string;
  /** The page reader for web steps (pageFetcher(app)). */
  web: PageFetcher;
  /** Says what the step does now ("searching"…), for its progress. */
  phase(name: string): void;
  log: { warn(obj: unknown, msg?: string): void };
}

/**
 * What a run does: its steps, fixed when it starts, and how each is done. Steps run one after another; a run that
 * stops (a restart, a pause after an error) starts again at the first step not done, so a step must not change the
 * workspace (proposals are applied by their owner, an automation's result is handed over once the run is done).
 */
export interface AiRecipe {
  /** Checks and shapes the request when a run starts: throws (an HttpError 400) when it can't be used. */
  request(input: unknown): Record<string, unknown>;
  steps(input: AiRunInput): AiStepPlan[];
  /**
   * The fewest calls with which a run comes to a result, and the most it may make: for the estimate shown before it starts, and for a
   * routine, which isn't started with fewer requests of the day left. `search`: whether there is a service that searches the web.
   */
  estimate(input: AiRunInput, search?: boolean): { minCalls: number; maxCalls: number };
  run(ctx: AiStepContext): Promise<AiStepResult>;
  /** The run's result from its steps, once they are all done. */
  result(steps: AiStepRecord[]): unknown;
  /**
   * What stands for a step that failed for good when the run can go on without it; null (or absent) when it can't: the
   * run then fails with it. `steps`: all of the run's, as far as they are done.
   */
  without?(step: AiStepPlan, steps: AiStepRecord[]): AiStepResult | null;
  /**
   * Whether a step only puts together what the others gave, asking neither the service nor the web: it is done even when
   * the run's time is up or its service is away.
   */
  closes?(step: AiStepPlan): boolean;
  /** What its owner may see of a step in the timeline (no page text); absent: nothing. */
  shown?(step: AiStepRecord): unknown;
}

export type AiRecipes = Record<AiRecipeName, AiRecipe>;

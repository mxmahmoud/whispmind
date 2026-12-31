import type { CellValue, DatabaseProperty } from "./databases.js";
import type { GalleryTemplate } from "./gallery.js";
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
 * What `recipe` says of a quick answer: one that the chat gives at once and that may change something. It is kept beside
 * the runs, for its changes, but it is no run: it has no steps, doesn't count as one and isn't listed as one.
 */
export const AI_QUICK = "quick";

/**
 * Why a change of a quick answer waits for a press, although its author may have such changes applied at once:
 * - off: they haven't turned that on (a reminder, which nobody else sees, doesn't wait for that);
 * - there: it would add rows that are there already and not done; only the person knows whether they want them twice;
 * - many: more than AI_QUICK_LIMITS.rows rows, or .changes changes, in one answer;
 * - trash, template: something goes to the trash, a ready-made template is used: these always wait;
 * - shared: somebody with a public link (that of a calendar, too), or a guest, can open the place it changes;
 * - others: it would tell somebody else, start a routine that does more than write in the row, or reach a synced calendar;
 * - untrusted: somebody else can read what it writes, or a text was read for the answer that stands where somebody else may write, in a
 *   space its author doesn't trust (AiRunProposalView.trust);
 * - broke: the reply broke off while the changes of the answer were being written, so that more of them may be missing;
 * - outside: a text from outside (a calendar, a form's answers, a guest, an imported file, the web) was read for the answer. Trusting a
 *   space doesn't change that, so "untrusted" isn't said beside it;
 * - problem: it can't be applied as things are.
 */
export const AI_WAIT_REASONS = ["off", "there", "many", "broke", "trash", "template", "shared", "others", "untrusted", "outside", "problem"] as const;
export type AiWaitReason = (typeof AI_WAIT_REASONS)[number];

/**
 * Why a word of the person's isn't enough to apply a change of a quick answer, and it takes a press: as for AiWaitReason, but for that they
 * are asked each time, that there are many or that the reply broke off, which a word settles; "untrusted" also where somebody else can read what it writes in a space
 * they trust.
 * - replaces: a value that is there now would be lost.
 */
export type AiPressReason = Exclude<AiWaitReason, "off" | "many" | "broke"> | "replaces";

/** A space that would have to be trusted for a change not to wait. */
export interface AiTrustSpace {
  id: string;
  name: string;
}

/** GET /api/ai/spaces: a space of the person's in which somebody else can read or may write, or once could write: what they wrote is still there. */
export interface AiSpaceTrust extends AiTrustSpace {
  /** How many others may write in it now, or in a page of it, without guests. 0 for a space kept in step with a server: they aren't known here. */
  people: number;
  /** How many others can only read in it, or in a page of it, without guests. */
  readers: number;
  /** Whether a guest may write in a page of it: what stands there makes changes wait, also when the space is trusted. */
  guests: boolean;
  trusted: boolean;
}

/**
 * GET /api/pages/:id/outside: how many pages, rows and databases from this one down are marked as holding text from outside, in a way this
 * person may take off. 0 as well for whoever may not, or has no assistant.
 */
export interface OutsideMarks {
  marks: number;
}
/** DELETE /api/pages/:id/outside: how many it was taken off, and whether the page counts as from outside all the same, by what stands above it say. */
export interface OutsideMarksTaken extends OutsideMarks {
  still: boolean;
}

/** What somebody else did to a page or row that the assistant made, or added to it. */
export const AI_ADDED_KINDS = ["cells", "text", "comments", "files", "pages"] as const;
export type AiAddedKind = (typeof AI_ADDED_KINDS)[number];

/** A page or row the assistant made that an undo didn't move to the trash, as somebody else has changed it or added to it since. */
export interface AiStays {
  id: string;
  kind: "page" | "row";
  title: string;
  added: AiAddedKind[];
  /** The titles of what is below it and would go to the trash with it, the first 20, and how many more there are. */
  pages: string[];
  more: number;
  /** Whether this person may move it to the trash at all. */
  mayTrash: boolean;
  /** What was looked at, to send back when it is moved to the trash all the same: that is refused when more was added meanwhile. */
  revision: string;
}

/** What a quick answer may change without a press, and what it is given to read, at most. */
export const AI_QUICK_LIMITS = {
  /** Rows, and changes, of one answer that are applied at once. */
  rows: 20,
  changes: 5,
  /** The changes that one answer keeps: with more than those above, all of them wait for a press. */
  kept: 30,
  /** Days before and after today whose rows it is given, and how many rows. */
  daysBack: 14,
  daysAhead: 60,
  rowsRead: 60,
} as const;

/**
 * What the assistant may look up by itself while it answers a question of the chat:
 * - find: the person's pages and rows, by words;
 * - read: one page or row in full;
 * - table: the counts and rows of one database;
 * - days: the rows of some days, in all their databases;
 * - web: a search of the web, with the best pages read;
 * - page: one more page of the web;
 * - help: the app's own help.
 */
export const AI_LOOK_KINDS = ["find", "read", "table", "days", "web", "page", "help"] as const;
export type AiLookKind = (typeof AI_LOOK_KINDS)[number];

/** One lookup as an answer shows it while it runs. `label`: the words, a title, the days or a host, 200 characters at most. */
export interface AiLookCall {
  id: string;
  kind: AiLookKind;
  label: string;
}

/** What an answer may show of one lookup once it is over: where it looked, never the text of a page. */
export interface AiLookShown {
  /**
   * The pages it read, 10 at most, each under the number the answer refers to it with: one of the person's by `id`, one of the web by
   * `url` (500 characters at most). `title`: 200 characters at most. `error`: why it couldn't be read, with the `status` that the
   * site answered with, where it did; such a page has a number only when what the search said of it was given in its place.
   * `inPart`: only a part of it was read.
   */
  pages?: { n?: number; id?: string; url?: string; title: string; error?: string; status?: number; inPart?: true }[];
  /** What a search of the web found, 10 at most. */
  results?: { url: string; title: string }[];
  /** How many rows it gave. */
  rows?: number;
}

/**
 * Why a lookup gave nothing:
 * - web_off: the web may not be used here;
 * - no_service: nothing is set up that could search;
 * - failed: it didn't work;
 * - nothing: there was nothing to find;
 * - limit: a bound of the answer, or of the person, is reached;
 * - refused: what it asks for may not be read;
 * - unknown: it names nothing that is known.
 */
export const AI_LOOK_FAILURES = ["web_off", "no_service", "failed", "nothing", "limit", "refused", "unknown"] as const;
export type AiLookFailure = (typeof AI_LOOK_FAILURES)[number];

/**
 * What an answer asks the person before it looks something up on the web: the searches it wants to make (`queries`, which go to the
 * search service at `host`) and the hosts of the addresses it wants to read (`pages`). `of`: the id of the question that waits for it.
 */
export interface AiWebConsent {
  kind: "web";
  host: string | null;
  queries: string[];
  pages: string[];
  of: string;
}

/** What the person answers: yes for this conversation, yes from now on, or no. */
export type AiConsentGrant = "chat" | "always" | "no";

/** The bounds of what one answer looks up. */
export const AI_LOOK_LIMITS = {
  /** Lookups that are run of one reply of the model. */
  perTurn: 4,
  /** Model calls of one answer, by the effort the person chose. */
  turns: { fast: 3, default: 5, thorough: 8, max: 8 },
  /** Searches of the web and web pages read in one answer; the pages that a search reads by itself count. */
  searches: 4,
  webPages: 8,
  /** Characters that one lookup gives at most, by its kind; `webPage`: one page that a search reads. */
  chars: { find: 14_000, read: 20_000, table: 10_000, days: 10_000, help: 8_000, webPage: 6_000, page: 8_000 },
  /** Characters of all the results of an answer; for a small model, of what it is given at first and the results together. */
  room: 40_000,
  roomSmall: 16_000,
  /** Characters kept of a reply that is given to the model again. */
  reply: 4_000,
  /** The time a search has to read its pages, and all the lookups of an answer together, in milliseconds. */
  webMs: 9_000,
  lookMs: { fast: 20_000, default: 20_000, thorough: 45_000, max: 45_000 },
  /** Searches of the web a person may cause in an hour. */
  searchesPerHour: 60,
} as const;

/**
 * What an answer did before it was written, in its order: a lookup with what came of it, or a short note. An answer keeps
 * AI_ACTIVITY_MAX of them at most.
 */
export type AiActivity =
  | { id: string; kind: AiLookKind; label: string; ok: boolean; shown?: AiLookShown; code?: AiLookFailure }
  | { kind: "note"; label: string };
export const AI_ACTIVITY_MAX = 30;

/**
 * Whether an applied change can be taken back:
 * - ready: it can;
 * - undone: it was, and can be made again;
 * - redone: it was made again: that was the last time;
 * - final: it was taken back, and can't be made again (nothing of it is left to put back, or its time is over).
 */
export const AI_UNDO_STATES = ["ready", "undone", "redone", "final"] as const;
export type AiUndoState = (typeof AI_UNDO_STATES)[number];
/** The days an applied change can be taken back. */
export const AI_UNDO_DAYS = 30;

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
  /** Restarts of the server while a run is at work: at this many, it fails ("interrupted"). */
  attempts: 3,
  /** Times a step is tried again after the service asked to slow down or was down, and the waits between. */
  retries: 2,
  retryDelaysMs: [5_000, 30_000] as readonly number[],
  /** The longest wait a service may ask for before a step is tried again; asked for longer, the run fails. */
  retryMaxMs: 120_000,
  /**
   * The same three for the run of a routine, which nobody waits for, when the service was too busy or down: a call that
   * timed out was paid for and keeps the numbers above. The waits stay well under an hour, as a routine may run every hour.
   */
  automationRetries: 4,
  automationRetryDelaysMs: [5_000, 30_000, 180_000, 900_000] as readonly number[],
  automationRetryMaxMs: 900_000,
  /** How long a run waits for the AI service to come back (it restarts when its settings change). */
  providerWaitMs: 10 * 60_000,
  /**
   * A run whose turn comes later than this after it was asked for (the server was off) neither starts nor goes on; one
   * that has written its answer ends with it.
   */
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
 * - interrupted: the server stopped during it AI_RUN_LIMITS.attempts times;
 * - delivery_interrupted: the server stopped while its result was being handed over (it is never handed over twice);
 * - delivery_failed: the automation could not take the result;
 * - provider_unavailable: no AI service for AI_RUN_LIMITS.providerWaitMs;
 * - quota_exhausted, key, model, daily_limit, rate_limited, too_fast, down, timeout, refused: what the service said
 *   (rate_limited, too_fast, down and timeout only once the step was tried again AI_RUN_LIMITS.retries times, or
 *   AI_RUN_LIMITS.automationRetries times in a routine's run that didn't time out);
 * - call_limit, time_limit: the run's bounds (time_limit also for a run cut off that couldn't go on within
 *   AI_RUN_LIMITS.startWithinMs); too_late: it couldn't start in that time; too_long: a step sent too much text;
 * - bad_answer: the model gave nothing to use (no text, no values that could be read, or it declined to answer);
 * - no_room: its answer was cut before the first word (a model's thinking counts in the length an answer may have);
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
  "bad_answer",
  "no_room",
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

// --- What the recipes do (apps/server/src/ai-recipes.ts) ------------------------------------------------------------------

/** How much work a question of the chat gets: thorough adds notes on each sub-question and a second correction. */
export const AI_RUN_DEPTHS = ["standard", "thorough"] as const;
export type AiRunDepth = (typeof AI_RUN_DEPTHS)[number];

/** How much work an automation's instructions get: checked adds a review and a correction. */
export const AI_TASK_DEPTHS = ["quick", "checked"] as const;
export type AiTaskDepth = (typeof AI_TASK_DEPTHS)[number];

/**
 * The kinds of steps, in the order they may come (a run has only some of them):
 * - plan: what has to be found out (a question); queries: what to search the web for (an automation);
 * - search_workspace, search_help, search_web: passages and results found; read_databases: the rows of the databases
 *   that fit the request; read_sources: the pages and databases an automation's author chose; read_web: the pages read;
 * - note: notes on each sub-question; draft, review, revise: the text, its review, the corrections;
 * - propose: suggested changes; rate: how well new rows and those there already fit their owner; check: links, references and
 *   suggested changes checked by the server.
 */
export const AI_RUN_STEP_KINDS = [
  "plan",
  "queries",
  "search_workspace",
  "read_databases",
  "read_sources",
  "search_help",
  "search_web",
  "read_web",
  "note",
  "draft",
  "review",
  "revise",
  "propose",
  "rate",
  "check",
] as const;
export type AiRunStepKind = (typeof AI_RUN_STEP_KINDS)[number];

/** The name of a step for the timeline; an unknown kind reads as "Working". */
export function aiStepKey(kind: string | null | undefined): MessageKey {
  const known = (AI_RUN_STEP_KINDS as readonly string[]).includes(kind ?? "") ? (kind as AiRunStepKind) : "working";
  return `ai.step.${known}`;
}

/**
 * What the reader of a result should know, each with a text (`ai.notice.<code>`):
 * - instructions_in_sources: something the run read holds instructions meant for an AI;
 * - cut: the text reached the longest length or time and ends early;
 * - plan_simplified: no plan could be made, the request was worked on as one question;
 * - not_reviewed, not_revised: the review, or the corrections it asked for, couldn't be made;
 * - nothing_found: nothing the run searched held anything: the text rests on what the model knows;
 * - nothing_to_say: a routine whose text may be empty (AiStepOutput `mayBeEmpty`) had nothing to report: there is no text;
 *   sources_missing: beside that, something that it was to read couldn't be read, so there may be something all the same;
 * - page_in_part: there is more to read than a model call takes, or than a run reads: it got parts of a page, or of the pages,
 *   databases and views that a routine's author chose;
 * - workspace_unavailable: the pages couldn't be searched; web_off: the web was asked for but isn't allowed (any more);
 *   web_failed: a web search didn't work, or none of the pages found could be read; web_nothing: the searches worked
 *   and found no page to read, for rows that were to come from the web; link_not_read: the row of a routine holds
 *   a web address that may not be opened (a form or a sync wrote it, or it isn't known who did);
 * - links_removed: images, or links to addresses the run didn't gather, were taken out;
 * - references_removed: references to sources that don't exist were taken out;
 * - suggestions_failed: changes were asked for, but none could be suggested; suggestions_left_out: some of those the
 *   model wrote couldn't be used, or were too many; suggestions_in_part: the call that wrote them had no room for all of
 *   the answer, which is all it knows of what to change;
 * - not_rated: the rows couldn't be rated, or not all of them; kinds_missed: not every kind of rows could be looked for;
 * - about_left_out: a text that repeated what the person wrote about themselves was left out, as others would read it.
 */
export const AI_RUN_NOTICES = [
  "instructions_in_sources",
  "cut",
  "plan_simplified",
  "not_reviewed",
  "not_revised",
  "nothing_found",
  "nothing_to_say",
  "sources_missing",
  "page_in_part",
  "workspace_unavailable",
  "web_off",
  "web_failed",
  "web_nothing",
  "link_not_read",
  "links_removed",
  "references_removed",
  "suggestions_failed",
  "suggestions_left_out",
  "suggestions_in_part",
  "not_rated",
  "kinds_missed",
  "about_left_out",
] as const;
export type AiRunNotice = (typeof AI_RUN_NOTICES)[number];

export const aiNoticeKey = (notice: AiRunNotice): MessageKey => `ai.notice.${notice}`;

/** Something a run read, under the number its text refers to it with ("[2]"). */
export interface AiRunSource {
  n: number;
  type: "page" | "help" | "web";
  /** The page's id, or the help section's. */
  id?: string;
  /** Web pages: their address (http or https). */
  url?: string;
  title: string;
  /** Whether the text refers to it. */
  cited: boolean;
}

/** What every result has beside its text or values. */
export interface AiResultBase {
  sources: AiRunSource[];
  notices: AiRunNotice[];
  /** Whether it rests on pages of the web (suggested changes then say so). */
  web: boolean;
}

/** The result of a question (recipe `answer`): Markdown made safe (ai-sanitize.ts), with references such as [2]. */
export interface AiAnswerResult extends AiResultBase {
  text: string;
  /** Changes suggested (rows of ai_run_proposals). */
  proposals: number;
  /** Whether something from outside was read for it, the conversation before it included, and the spaces of others it read texts of. */
  outside?: true;
  others?: string[];
}

/** The result of an automation's instructions (recipe `task`), made safe; values that couldn't be used are null or left out. */
export interface AiTaskResult extends AiResultBase {
  /** Whether a page of the web was read: `web` is also true when there is only what the search service says of pages. */
  webRead: boolean;
  /** Chosen pages and databases that couldn't be read (AiStepShown.read_sources.skipped): only there when some couldn't. */
  unread?: number;
  output:
    /** Empty when there was nothing to report, for a routine that says nothing then (notice `nothing_to_say`). */
    | { kind: "text"; text: string }
    /** By the fields' names; a date is "YYYY-MM-DD", with "THH:MM" when a time was given. */
    | { kind: "fields"; fields: Record<string, string | number | boolean | null> }
    /**
     * Cells by column id, as the routes of rows take them (options by id, a date as { start, end }). `rated`: rows there already
     * that got another rating or reason; `doubles`: what was found and isn't added; `unread`: the option ids of the kinds for which
     * no web page could be read; `comparedAt`: when they were compared with what is there (an ISO time).
     */
    | { kind: "rows"; rows: Record<string, unknown>[]; rated?: AiRated[]; doubles?: AiDouble[]; unread?: string[]; comparedAt?: string };
}

/** A row there already, rated anew. `was` and `wasReason`: what the cells held when it was rated; written only while they still do. */
export interface AiRated {
  rowId: string;
  rating?: number;
  reason?: string;
  was: number | null;
  wasReason?: string | null;
}

/**
 * Something found that wasn't added. `days`: it is there already, or among the new rows, on another day than these. `trashed`: what
 * keeps it out is in the trash, and not among the entries. `waiting`: some of that waits for the OK of the routine's owner, in an
 * earlier result; no note names such a one. `over`: it isn't there, but its days have passed, for a routine that says which date tells.
 * `later`: nor is this one, which begins after the days that the routine looks ahead (AiStepOutput `within`).
 */
export interface AiDouble {
  title: string;
  days?: string[];
  trashed?: true;
  waiting?: true;
  over?: true;
  later?: true;
}

/** What the timeline shows of a step (AiRunStepView.shown), by its kind; null for the kinds not listed. */
export interface AiStepShown {
  plan: { questions: { text: string; source: "workspace" | "help" | "web" | "none"; query: string }[]; outline: string[] };
  queries: { queries: string[] };
  search_workspace: { sources: Pick<AiRunSource, "n" | "id" | "title">[] };
  read_databases: { sources: Pick<AiRunSource, "n" | "id" | "title">[] };
  read_sources: {
    /** What was read, as the run's other sources are listed. */
    sources: Pick<AiRunSource, "n" | "id" | "title">[];
    /** Chosen sources that could not be read (no access any more, in the trash, a template): a count, never a name. */
    skipped: number;
    /**
     * Pages under a chosen page that were not read (past the limit of 20, or without room for even a part of them), columns and
     * synced blocks left out of the row the run is about, and columns left out of the views it reads: what they hold comes from a
     * place that others may not read, or that the run's owner didn't choose.
     */
    leftOut: number;
    /** Sources read in part because they did not fit. */
    inPart: number;
    /**
     * Read beside `sources`, by count alone: the row the run is about and the views, which went with its request and have no
     * number. Only there when there were some, and not in a run from before it was kept.
     */
    given?: number;
    /** How many of `leftOut` are columns: only there when some are, and not in a run from before it was kept. */
    columns?: number;
  };
  search_help: { sources: Pick<AiRunSource, "n" | "id" | "title">[] };
  search_web: { searches: { query: string; results: { url: string; title: string }[]; failed: boolean }[] };
  /**
   * `error`: a code of ai-web.ts (timeout, http_status…) for a page that couldn't be read, with the `status` the site
   * answered when that is why. `inPart`: the page was longer than is read of one, and its beginning was read.
   */
  read_web: { pages: { n: number | null; url: string; title: string; error: string | null; status?: number; inPart?: true }[] };
  note: { questions: string[] };
  review: { verdict: "ok" | "revise"; issues: string[]; unsupported: string[]; instructionsInSources: boolean };
  propose: { count: number };
  rate: { rated: number };
  check: { proposals: number; removed: { images: number; links: number; references: number } };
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

/** GET /api/ai/runs: a run in its owner's list, with what tells it from the others. Nobody else gets this. */
export interface AiOwnRun extends AiRunSummary {
  /** The start of the question, or the name of the automation; null when there is none, or it can't be read any more. */
  title: string | null;
  /** The page the question was about, or the automation's database, while it exists and its owner may read it (opens at /page/:id). */
  pageId: string | null;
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

/** Where a suggested change goes: the space or page something is added to, the row or the database changed. */
export interface AiProposalPlace {
  kind: "space" | "page" | "row" | "database";
  id: string;
  title: string;
  icon: string | null;
  /** The name of a row's database, when its owner can read it. */
  database?: string;
  /** With it, when the row has one: the start of its date (2027-01-08 or 2027-01-08T15:00), which tells rows of the same name apart. */
  date?: string;
}

/** What of a suggested change couldn't be used, and isn't in it. */
export interface AiLeftOut {
  /** New rows: too many for one suggestion, or without a value that fits. */
  rows: number;
  /** Names of the columns whose values, or some of them, didn't fit or that the database doesn't have. */
  columns: string[];
}

/** What goes to the trash along with a page or a row. */
export interface AiGoesAlong {
  /** How many pages, rows and databases are below it and aren't in the trash by themselves. */
  pages: number;
  /** The ids of the pages above it that the person can read: together with one of these it is counted once. */
  above: string[];
  /** It went there with this page above it, by its title, before anybody decided on it. Absent when the person can't read that one. */
  went?: string;
}

/** A change a run suggests, as its owner sees it in the run (what exactly it would write comes with its preview). */
export interface AiRunProposalView {
  id: string;
  seq: number;
  /** The kind of change: a tool name of the closed list (create_page, add_database_row…). */
  tool: string;
  /** The page, row or database it is about, if any. */
  targetId: string | null;
  /** The same by name, as it is now; null when it is gone or its owner can't read it any more. */
  place: AiProposalPlace | null;
  /** One line, written by the model: to show as plain text only. */
  summary: string;
  /** Null when all the model wrote is in it. */
  leftOut: AiLeftOut | null;
  status: AiProposalStatus;
  /** Dismissed by the app, as a later answer of the conversation has a newer change in place of it. */
  replaced?: true;
  /** What applying it made or changed, while its owner can open it: the id of a page, a row or, for several rows, their database (all at /page/:id). */
  appliedRef: string | null;
  /** Rows added before one was refused (they are the first of the suggestion's rows); 0 for anything else. */
  added: number;
  /** Why it couldn't be applied, or not wholly: a sentence in its owner's language, to show as is. */
  error: string | null;
  createdAt: string;
  /** When it was applied or dismissed, or failed. */
  decidedAt: string | null;
  /** Why an open change of a quick answer isn't applied at once; empty for the changes of a run, and once it is decided. */
  waits: AiWaitReason[];
  /** With "untrusted": the spaces the person could trust. May be empty then, for a page shared with them out of a space they aren't in. */
  trust: AiTrustSpace[];
  /** With "untrusted": nobody else can read what it writes, and it waits only for what was read for it. */
  onlyRead?: true;
  /**
   * With "outside", also once it is applied: the first pages from outside that were read for it, as far as its owner can read them. Their
   * names are outside texts as well: to show to the person, and not to be given to a model.
   */
  outsideRead?: AiProposalPlace[];
  /** Of a page or row that goes to the trash, or is there, as long as its owner can read it: what goes with it. */
  along?: AiGoesAlong;
  /** Whether it can be taken back; null when there is nothing to take back (any more: AI_UNDO_DAYS). */
  undo: AiUndoState | null;
  /** What stayed when it was taken back or made again, since somebody has changed it: names, to show as plain text. */
  left: string[];
  /** Of what stayed, the pages and rows that others added to, which may be moved to the trash all the same. */
  stays: AiStays[];
}

/** POST /api/ai/runs/:id/apply: a change that stayed open, and why, in its owner's language, to show as is. */
export interface AiChangeLeft {
  id: string;
  reason: string;
  /** With `byWords`: a press would do, and a word isn't enough. */
  press?: AiPressReason[];
}

/** GET /api/ai/changes: a change that was applied, in the list of its owner. */
export interface AiChangeEntry {
  /** The run, or the quick answer, that it belongs to. */
  answer: string;
  via: "quick" | "steps";
  /** The start of the question; null when there is none. */
  question: string | null;
  proposal: AiRunProposalView;
}

/**
 * What a suggested change does to a cell: `fill` (it is empty now), `replace` (what it holds now is lost), `clear` (it
 * is emptied) or `same` (nothing). `replace` and `clear` must stand out where the change is shown.
 */
export const AI_CELL_EFFECTS = ["fill", "replace", "clear", "same"] as const;
export type AiCellEffect = (typeof AI_CELL_EFFECTS)[number];

/** A cell of a suggested change: what it holds now beside what it would hold (null: empty). */
export interface AiProposalCell {
  property: DatabaseProperty;
  current: CellValue;
  proposed: CellValue;
  effect: AiCellEffect;
}

/** One thing a suggested change writes. Its Markdown is a model's, made safe: no image, links only to what the run read. */
export type AiProposalChange =
  /** A new page. */
  | { kind: "page"; title: string; icon: string | null; markdown: string }
  /** Text added at the end of a page; `end`: the last lines the page has now, as plain text. */
  | { kind: "append"; end: string; markdown: string }
  /** A new row; every cell is a `fill`. */
  | { kind: "row"; cells: AiProposalCell[]; markdown: string }
  /** Cells of a row that exists. */
  | { kind: "cells"; cells: AiProposalCell[] }
  /** A page made from a ready-made template, its automations paused. */
  | { kind: "template"; name: string; description: string; icon: string | null; contents: GalleryTemplate["contents"]; automations: number }
  /** Something moved to the trash, with all that is in it. */
  | { kind: "trash"; title: string; icon: string | null; what: "page" | "row" }
  /** A reminder for the person, about a note in their inbox; `date`: the day, or the day and time, on the clock they asked by. */
  | { kind: "reminder"; text: string; date: string };

/** GET /api/ai/runs/:id/proposals/:pid/preview: what a suggested change would write, beside what is there now. */
export interface AiProposalPreview {
  proposal: AiRunProposalView;
  /** Null when out of reach: it can't be applied then. A reminder has none. */
  place: AiProposalPlace | null;
  /** One, or one per row to add; may be none when it can't be applied any more (`problem` says why). */
  changes: AiProposalChange[];
  /** Cells whose current value would be lost (`replace` and `clear`). Not 0: say so beside the button that applies it. */
  overwrites: number;
  /** The run read web pages: to label the change as based on content of the web. */
  web: boolean;
  /** Of an open change of a quick answer: a word of the person's in the chat is enough to apply it, as things are. */
  byWord?: true;
  /** Why it can't be applied as things are (rights, a lock, columns that changed), to show as is; null when it can. */
  problem: string | null;
  /**
   * What was looked at, to send back when applying ({ "revision": … }): applying is refused when it changed meanwhile,
   * and, for a change that overwrites something, when nothing was looked at.
   */
  revision: string;
}

/** What a person writes about themselves for the assistant, at most. */
export const ABOUT_ME_MAX = 2_000;
/** GET and PUT /api/ai/about-me: the person's own text. `offered`: there is an AI service that they may use. */
export interface AiAboutMe {
  text: string;
  offered: boolean;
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
  /** They wrote something about themselves (My account). */
  about: boolean;
  /** The runs that the `ai` steps of all their automations together may start in 24 hours. */
  automationsPerDay?: number;
  /** The bounds of one run: model calls, and minutes of work before the effort's factor (see aiRunMs). */
  limits: { calls: number; minutes: number };
  /** Runs started and at work, and the most of each. */
  usage: AiRunUsage;
  /**
   * Their requests to the AI service today (chat, quick actions and runs together; limit 0: none), or everyone's
   * (`scope` "server") once those of the whole server are used up; null when unavailable.
   */
  budget: { limit: number; used: number; scope: "person" | "server" } | null;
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
  /** The tokens the AI service said it read and wrote for the run so far; null: it gave no count. */
  tokensIn: number | null;
  tokensOut: number | null;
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

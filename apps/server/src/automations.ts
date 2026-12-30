import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, like, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import {
  AI_RUN_OPEN_STATUSES,
  aiRunErrorKey,
  aiStepProblem,
  atLeast,
  AUTOMATION_PAUSED_REASONS,
  AUTOMATION_RUN_STATUSES,
  AUTOMATION_SKIP_REASONS,
  automationAccessSchema,
  automationTriggerSchema,
  buttonStepSchema,
  COMPUTED_TYPES,
  dateRunKey,
  dateTriggerTimes,
  dateTriggerWindow,
  DEFAULT_LOCALE,
  filterGroupLeaves,
  isActiveFilter,
  isLocale,
  isRelationIdentityOperator,
  isRowTrigger,
  isTimeZone,
  LEGACY_ACCESS,
  matchesNode,
  mustCheck,
  lastScheduledRun,
  notifiesPeople,
  NOTIFY_PER_HOUR,
  PEOPLE_TYPES,
  readConditions,
  resultStaysWithOwner,
  ROUTINE_LIMITS,
  routineFormOf,
  t,
  targetNumber,
  tIn,
  usesAi,
  weatherHolds,
  zonedMinute,
  type AiStep,
  type AiTaskResult,
  type Automation,
  type AutomationAccess,
  type AutomationPausedReason,
  type AutomationRun,
  type AutomationRunOutcome,
  type AutomationRunStatus,
  type AutomationSkipReason,
  type AutomationTrigger,
  type ButtonStep,
  type ChangeOrigin,
  type DatabaseProperty,
  type DatabaseRow,
  type DateOffset,
  type Locale,
  type MessageKey,
  type PropertyType,
  type RowCondition,
  type ViewContext,
  type WeatherCondition,
  type WeatherForecast,
} from "@whispmind/shared";
import { z } from "zod";
import type { Db } from "./db/index.js";
import {
  aiRuns,
  automationNotices,
  automationRuns,
  automations,
  effectivePagePermissions,
  effectiveWorkspaceMembers,
  pages,
  users,
} from "./db/schema.js";
import { listProperties, getRowPage, listRowPages, toRow } from "./databases.js";
import { getChain, getPageRole, isTrashed } from "./permissions.js";
import { rowOf } from "./pages.js";
import { actingAs, caller, cellText, countsOf, nothingDone, peopleNames, publicFormFills, runButton, type StepsDone } from "./buttons.js";
import type { AiRuns } from "./ai-runs.js";
import type { AiRunRecord } from "./ai-types.js";
import { AI_STEP_PROBLEMS, aiFailure, aiOutcome, aiStepRequest, aiStepsAllowed, lacksWeb, onlyLinkLeft, whyQuiet, type AiOutcome } from "./ai-step.js";
import { guestForbidden, isGuest, mayStillEnter } from "./guests.js";
import { HttpError } from "./http.js";
import { withLocale } from "./i18n.js";
import { withinSpaces, withoutTokenScope } from "./api-tokens.js";
import { INTERNAL_HEADER, INTERNAL_SECRET } from "./internal.js";
import { changedByPerson, type Origin } from "./origin.js";
import { getInstanceSettings } from "./settings.js";
import { addNotification, countTold, toldLately } from "./notifications.js";
import { addRoutineNotice } from "./routine-notices.js";
import { dismissHolds, dismissTaken, expireHolds, holdResult, holdsFull, mayHold, takeHold, whyHeld, type TakenHold } from "./routine-holds.js";
import { audit, automationTarget } from "./audit.js";
import { whyNotCopied } from "./templates.js";
import type { UserRow } from "./users.js";

/** Marks the API calls automations make: what they change doesn't set off automations again. */
export const AUTOMATION_HEADER = "x-whispmind-automation";

/** Whether a request comes from an automation's steps. */
export function fromAutomation(req: FastifyRequest): boolean {
  return req.headers[AUTOMATION_HEADER] === "1" && req.headers[INTERNAL_HEADER] === INTERNAL_SECRET;
}

const KEPT_RUNS = 20;
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Runs that failed are kept this long past the latest ones, KEPT_RUNS of them at most: on a busy routine they would be gone within the hour. */
const KEPT_FAILURES = 7 * DAY;
/** A date that arrived longer ago than this (the server was off) doesn't set anything off any more. */
const TOO_LATE = DAY;
/** How far back a set time that is too late by then is looked for, to say that it was missed (noteMissed). */
const MISSED_BACK = 7 * DAY;
/** Checks further apart than this may have missed a time between them: the server was off, or the computer slept. */
const CHECK_GAP = 5 * 60_000;
/**
 * How long a date's or a set time's run waits before each further try, when the forecast or the AI service didn't answer:
 * three tries within about an hour, for a network or a service that is away for a moment.
 */
const TRY_AGAIN_AFTER = [5 * 60_000, 15 * 60_000, 45 * 60_000];
/**
 * A time this long before an automation was changed still sets it off: the minute check may not have read it yet, and
 * renaming an automation must not swallow it.
 */
const EDIT_GRACE = 10 * 60_000;
/** Runs in the log older than this go, whatever they were (a date's run is long past by then and can't come back). */
const KEPT_DAYS = 400;
/** Runs of automations that call out (a webhook, the forecast) waiting their turn; past this many, more are skipped. */
export const SLOW_WAITING_MAX = 20;
/** At most this many runs of one automation on one row in an hour: more are skipped, which stops loops with a sync. */
export const LOOP_RUNS = 6;
/**
 * After this many failed runs in a row, an automation is paused (turned off) and its author told: once they reach over
 * PAUSE_TIME, as a service that is away for a few minutes fails a busy one many times, and nobody would turn it on again.
 * PAUSE_AT_ONCE of them are too many however close together.
 */
export const PAUSE_AFTER = 5;
export const PAUSE_TIME = 30 * 60_000;
export const PAUSE_AT_ONCE = 20;
/**
 * What the owner is told when its latest runs were skipped for one of these reasons: somebody has to act for it to run again.
 * Not for an address in the row that may not be opened (link_not_read): that is a rule, and nothing is to be set right. Nor for words
 * addressed to an AI (instructions): the owner is told of these at once (resume).
 */
const LOOKS: Partial<Record<AutomationSkipReason, MessageKey>> = {
  budget: "routine.look.budget",
  ai_off: "routine.look.ai_off",
  weather_unavailable: "routine.look.weather_unavailable",
  provider_unavailable: "routine.look.provider_unavailable",
  holds_full: "routine.look.holds_full",
  no_web: "routine.look.no_web",
  sources_missing: "routine.look.sources_missing",
};
/** Reasons that count as one in a row of skips: what couldn't be read is one page today and all of them tomorrow. */
const UNREAD: readonly (string | null)[] = ["no_web", "sources_missing"] satisfies AutomationSkipReason[];
/** At most this many of those with the full role on its database are told that it was paused, when its owner can't run it. */
const HOLDERS_TOLD_MAX = 20;
/**
 * The windows an automation's runs are counted in (`run_counts`), each with the most it may start and the reason a run past
 * them is skipped for. The hour is for the triggers about rows, which a sync or an import can set off by the hundred.
 */
const RUN_WINDOWS = [
  { name: "day", span: DAY, most: ROUTINE_LIMITS.runsPerDay, reason: "daily_limit" },
  { name: "hour", span: HOUR, most: ROUTINE_LIMITS.runsPerHour, reason: "hourly_limit" },
] as const;
/** Where values come from that somebody outside wrote: a link they bring into a row is not opened. */
const FROM_OUTSIDE: readonly ChangeOrigin[] = ["form", "integration"];
/**
 * The minute check reads a date automation's rows again only when they or it changed, or when a time it waits for comes;
 * at least this often anyway, for the rare ways a row's values change without its time of change (an import, say).
 * Rows outside the days it reads closely (dateTriggerWindow) are many hours from being due, far longer than this.
 */
export const SCAN_MAX = 15 * 60_000;
/**
 * A minute check whose time is this far behind the newest run logged doesn't trust the clock: it went back, as on a
 * board without a clock battery that starts with an old time until it reaches a time server.
 */
const CLOCK_SLACK = 10 * 60_000;
/** The time after which a line of the run log is from later than now, whichever clock was wrong: it comes after all others (latestRuns). */
export const loggedAhead = () => new Date(Date.now() + CLOCK_SLACK);
/**
 * The minute check waits for the clock this long at most (on the process's own steady clock): past that, the times
 * logged were the wrong ones (written while the clock was ahead), and they are set back to the clock's time. Not where they
 * are more than a day ahead (clockBehind).
 */
const CLOCK_DOUBT_MAX = 30 * 60_000;
/** A run in these states is still to come, under way or waiting for its owner's OK: never pruned, never counted as done. */
const PENDING: readonly string[] = ["queued", "running", "waiting", "held"] satisfies AutomationRunStatus[];
/** The runs the loop guard counts (skips don't): kept for an hour, even past the latest ones, so that it can count them. */
const LOOP_COUNTED: readonly string[] = ["ok", "error", "running", "waiting", "held"] satisfies AutomationRunStatus[];

type AutomationRow = typeof automations.$inferSelect;
type RunLine = typeof automationRuns.$inferSelect;

/** The server's own time zone (TZ, or the system's): the one of automations that name none. */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

/**
 * The time zone an automation reads its days and times in: its own; for a schedule that names none, the schedule's;
 * else the server's.
 */
export function automationZone(a: Pick<AutomationRow, "timeZone">, trigger?: AutomationTrigger | null): string {
  if (a.timeZone && isTimeZone(a.timeZone)) return a.timeZone;
  if (trigger?.type === "schedule" && isTimeZone(trigger.timeZone)) return trigger.timeZone;
  return serverTimeZone();
}

/**
 * Column types a row condition can't read: their values come from formulas, other rows or nothing, which an automation
 * doesn't compute for one row.
 */
export const CONDITION_REFUSED_TYPES: readonly PropertyType[] = ["formula", "rollup", "relation", "button"];

/** Column types that hold what a person entered, rather than what the server or a plugin works out. */
const isFilledIn = (type: PropertyType) => !COMPUTED_TYPES.includes(type) && type !== "plugin";

/**
 * Whether the columns a trigger names exist and fit it: a date to wait for, or one that people fill in to change. Asked when
 * an automation is saved or turned on, and again when it would go off: a column may be deleted or become another type since.
 */
export function triggerFits(properties: readonly Pick<DatabaseProperty, "id" | "type">[], trigger: AutomationTrigger): boolean {
  const typeOf = (id: string) => properties.find((p) => p.id === id)?.type;
  switch (trigger.type) {
    case "row_added":
    case "row_removed":
    case "schedule":
    case "manual":
      return true;
    case "property_changed":
      return typeOf(trigger.propertyId) !== undefined;
    case "date_reached":
      return typeOf(trigger.propertyId) === "date";
    case "row_changed": {
      const types = trigger.propertyIds.map(typeOf);
      return types.every((type) => type !== undefined && !COMPUTED_TYPES.includes(type));
    }
  }
}

/** How many of the latest runs the app shows; the API may ask for up to the number kept. */
export const SHOWN_RUNS = 5;

/**
 * Who may change an automation, and whether its results wait for an OK. Saved values that can't be read count as the
 * strictest: its owner alone, and nothing without their OK.
 */
export function accessOf(a: Pick<AutomationRow, "access">): AutomationAccess {
  if (a.access === null || a.access === undefined) return LEGACY_ACCESS;
  const access = automationAccessSchema.safeParse(a.access);
  return access.success ? access.data : { edit: "owner", ask: true };
}

/** Where an automation belongs, for the activity log: its database's id, or that it is somebody's own. */
export const auditPlace = (a: Pick<AutomationRow, "databaseId">): { database: string } | { personal: true } =>
  a.databaseId ? { database: a.databaseId } : { personal: true };

/**
 * What stands for a trigger that can't be read (a later version wrote it, say). It is no trigger of this version, so that
 * an app that sends it back is refused instead of saving another one in its place.
 */
const UNREADABLE_TRIGGER = { type: "unreadable" } as unknown as AutomationTrigger;
/** An automation's trigger, or what stands for one that can't be read (UNREADABLE_TRIGGER). */
export const triggerOf = (a: Pick<AutomationRow, "trigger">): AutomationTrigger => automationTriggerSchema.safeParse(a.trigger).data ?? UNREADABLE_TRIGGER;

/**
 * The same for a step, in its place among the others: left out of the list, it would be gone for good with the next save.
 * It says nothing of what is stored, which may hold an address or name people.
 */
const UNREADABLE_STEP = { type: "unreadable" } as unknown as ButtonStep;

const STATUSES = new Set<string>(AUTOMATION_RUN_STATUSES);
const REASONS = new Set<string>(AUTOMATION_SKIP_REASONS);

/** A run's status as stored; runs from before the log held one are told apart by their error. */
export function runStatus(r: { status: string | null; error: string | null }): AutomationRunStatus {
  return r.status && STATUSES.has(r.status) ? (r.status as AutomationRunStatus) : r.error ? "error" : "ok";
}

/** Why a run was skipped, which its error column keeps; null for any other run. */
export const skipReason = (r: { status: string | null; error: string | null }): AutomationSkipReason | null =>
  runStatus(r) !== "skipped" ? null : r.error && REASONS.has(r.error) ? (r.error as AutomationSkipReason) : "nothing";

/** Why the server paused an automation, as far as this version knows the reason. */
export const pausedReasonOf = (a: Pick<AutomationRow, "pausedReason">): AutomationPausedReason | null =>
  (AUTOMATION_PAUSED_REASONS as readonly string[]).includes(a.pausedReason ?? "") ? (a.pausedReason as AutomationPausedReason) : null;

/** What is read of a run to show it: not the result that waits for an OK (`held`), only that it does (`outcome`). */
const RUN_SHOWN = {
  id: automationRuns.id,
  rowId: automationRuns.rowId,
  error: automationRuns.error,
  durationMs: automationRuns.durationMs,
  status: automationRuns.status,
  outcome: automationRuns.outcome,
  createdAt: automationRuns.createdAt,
};

/**
 * The latest lines of an automation's log, the last one first. Those from later than now come after all others, whichever clock
 * was wrong: they were written before it went back (clockBehind), or the runs of today would stand under them, and be pruned.
 * `which`: only the lines it picks.
 */
function latestRuns(db: Db, automationId: string, limit: number, which?: SQL): Pick<RunLine, keyof typeof RUN_SHOWN>[] {
  const until = loggedAhead();
  const read = (when: SQL, most: number) =>
    db
      .select(RUN_SHOWN)
      .from(automationRuns)
      .where(and(eq(automationRuns.automationId, automationId), when, which))
      .orderBy(desc(automationRuns.createdAt), desc(sql`rowid`))
      .limit(most)
      .all();
  const runs = read(lte(automationRuns.createdAt, until), limit);
  return runs.length < limit ? [...runs, ...read(gt(automationRuns.createdAt, until), limit - runs.length)] : runs;
}

/** The runs of an automation that failed lately, past its latest ones (KEPT_FAILURES), in their order. `latest`: the ids of all of those kept. */
function olderFailures(db: Db, automationId: string, latest: readonly string[]): Pick<RunLine, keyof typeof RUN_SHOWN>[] {
  return db
    .select(RUN_SHOWN)
    .from(automationRuns)
    .where(
      and(
        eq(automationRuns.automationId, automationId),
        eq(automationRuns.status, "error"),
        gte(automationRuns.createdAt, new Date(Date.now() - KEPT_FAILURES)),
        notInArray(automationRuns.id, [...latest]),
      ),
    )
    .orderBy(gt(automationRuns.createdAt, loggedAhead()), desc(automationRuns.createdAt))
    .limit(KEPT_RUNS)
    .all();
}

/**
 * Runs of an automation as `viewerId` sees them. Its owner alone is told why one failed, or what is noted of one that went
 * well: the text comes from steps that ran with the owner's rights, and may name what nobody else can read. The others get
 * how it went, in codes and counts. The AI runs of its AI step, too, are named to their owner only.
 */
function shownRuns(db: Db, a: Pick<AutomationRow, "id" | "createdBy">, viewerId: string, runs: Pick<RunLine, keyof typeof RUN_SHOWN>[]): AutomationRun[] {
  if (!runs.length) return [];
  const mine = a.createdBy === viewerId;
  const ids = runs.map((r) => r.rowId).filter((id): id is string => !!id);
  const titles = new Map(
    ids.length
      ? db
          .select({ id: pages.id, title: pages.title })
          .from(pages)
          .where(inArray(pages.id, ids))
          .all()
          .map((p) => [p.id, p.title])
      : [],
  );
  const asked = db
    .select({ id: aiRuns.id, line: aiRuns.originKey })
    .from(aiRuns)
    .where(
      and(
        eq(aiRuns.origin, "automation"),
        eq(aiRuns.originId, a.id),
        eq(aiRuns.userId, viewerId),
        inArray(
          aiRuns.originKey,
          runs.map((r) => r.id),
        ),
      ),
    )
    .all();
  return runs.map((r) => {
    const status = runStatus(r);
    return {
      id: r.id,
      aiRunId: asked.find((run) => run.line === r.id)?.id ?? null,
      at: r.createdAt.toISOString(),
      rowId: r.rowId,
      rowTitle: (r.rowId && titles.get(r.rowId)) || "",
      // The error column also keeps a good run's note (e.g. people not notified, over the hourly limit) and why a
      // run was skipped.
      error: mine && status === "error" ? r.error : null,
      note: mine && status === "ok" ? r.error : null,
      reason: skipReason(r),
      status,
      durationMs: r.durationMs,
      outcome: r.outcome ?? null,
    };
  });
}

/**
 * An automation is about to run as someone else: why its runs failed, and what was noted of them, goes from its log, as that
 * was for the person they ran as (shownRuns). How they went stays, and so do the codes of those skipped. A run from before the
 * log held how it went is told by its error alone, so that is written down first.
 */
export function forgetRunTexts(db: Db, automationId: string) {
  db.update(automationRuns)
    .set({ status: sql`CASE WHEN ${inArray(automationRuns.status, [...AUTOMATION_RUN_STATUSES])} THEN ${automationRuns.status} ELSE 'error' END`, error: null })
    .where(
      and(
        eq(automationRuns.automationId, automationId),
        ne(automationRuns.error, ""),
        or(isNull(automationRuns.status), notInArray(automationRuns.status, ["skipped", ...PENDING])),
      ),
    )
    .run();
}

/**
 * An automation with its latest runs, as `viewerId` sees it. Asked for all that are kept, it has the older ones that failed below
 * them. One whose trigger can't be read is off, whatever is saved, as it never runs.
 */
export function toAutomation(db: Db, a: AutomationRow, viewerId: string, runLimit = SHOWN_RUNS): Automation {
  const trigger = automationTriggerSchema.safeParse(a.trigger);
  const steps = Array.isArray(a.steps) ? (a.steps as unknown[]) : [];
  const runs = latestRuns(db, a.id, Math.min(Math.max(runLimit, 1), KEPT_RUNS));
  if (runs.length === KEPT_RUNS) runs.push(...olderFailures(db, a.id, runs.map((r) => r.id)));
  const author = db.select({ name: users.name }).from(users).where(eq(users.id, a.createdBy)).get();
  return {
    id: a.id,
    databaseId: a.databaseId,
    name: a.name,
    enabled: a.enabled && trigger.success,
    pausedReason: pausedReasonOf(a),
    trigger: trigger.success ? trigger.data : UNREADABLE_TRIGGER,
    conditions: readConditions(a.conditions) ?? [],
    timeZone: a.timeZone ?? null,
    // The run of an automation with a step that can't be read fails (stepsOf).
    steps: steps.map((step) => buttonStepSchema.safeParse(step).data ?? UNREADABLE_STEP),
    access: accessOf(a),
    createdBy: a.createdBy,
    createdByName: author?.name ?? "?",
    runs: shownRuns(db, a, viewerId, runs),
  };
}

/**
 * Whether an automation can be tried out: one message, which only the person trying it gets, or a task in words, whose result
 * waits (routineFormOf). Fixed steps could only be tried by doing them; and of a removed row nothing is left to choose from.
 */
export function canTry(a: Pick<AutomationRow, "trigger" | "steps">): boolean {
  const trigger = automationTriggerSchema.safeParse(a.trigger);
  const steps = z.array(buttonStepSchema).safeParse(a.steps);
  return trigger.success && trigger.data.type !== "row_removed" && steps.success && routineFormOf(steps.data) !== "steps";
}

/** The steps of a trial, which tell nobody but the person trying it: also when its result is applied. */
const triedSteps = (steps: readonly ButtonStep[]): ButtonStep[] =>
  steps.map((step) => (step.type === "notify" ? { ...step, to: [{ kind: "runner" as const }] } : step));

/** Whether an automation still does the same work for the same person: what an AI step works out answers one that does. */
const sameWork = (a: AutomationRow, b: AutomationRow) =>
  JSON.stringify([a.trigger, a.steps, a.createdBy]) === JSON.stringify([b.trigger, b.steps, b.createdBy]);

/** A row's values by column id (title included), to compare before and after a change. */
export function rowSnapshot(db: Db, databaseId: string, rowId: string): Record<string, unknown> | null {
  const page = getRowPage(db, databaseId, rowId);
  return page ? toRow(page, listProperties(db, databaseId)).values : null;
}

/** A row as it is, kept before it goes to the trash: what rowRemoved reads. Null for no such row in the database. */
export function removedRow(db: Db, databaseId: string, rowId: string): DatabaseRow | null {
  const page = getRowPage(db, databaseId, rowId);
  return page ? toRow(page, listProperties(db, databaseId)) : null;
}

/** The automations of a database that are on and run when one of its rows is removed, by where the removal came from. */
function removalAutomations(db: Db, databaseId: string, origin: ChangeOrigin): AutomationRow[] {
  return db
    .select()
    .from(automations)
    .where(and(eq(automations.databaseId, databaseId), eq(automations.enabled, true)))
    .all()
    .filter((a) => {
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      return trigger.success && trigger.data.type === "row_removed" && (!trigger.data.from || trigger.data.from.includes(origin));
    });
}

/**
 * Rows about to go to the trash, as they are: what rowsRemoved reads. They are read only when an automation of the
 * database waits for rows removed this way, so that removing many rows costs nothing more otherwise. An id named
 * twice counts once; a row template, or no live row of the database, gives nothing.
 */
export function removedRows(db: Db, databaseId: string, rowIds: readonly string[], origin: ChangeOrigin): DatabaseRow[] {
  if (!removalAutomations(db, databaseId, origin).length) return [];
  const properties = listProperties(db, databaseId);
  return [...new Set(rowIds)].flatMap((id) => {
    const page = getRowPage(db, databaseId, id);
    return page ? [toRow(page, properties)] : [];
  });
}

/** A row as it was before a change, and after, and where the change came from (origin.ts). */
export interface RowChange extends Origin {
  databaseId: string;
  rowId: string;
  /** Values by column id; null for a new row. */
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
}

/** A row moved to the trash, as it was just before (removedRow), and where the change came from. */
export interface RowRemoval extends Origin {
  databaseId: string;
  rowId: string;
  row: DatabaseRow;
}

/** What sets a run apart. */
interface RunOptions {
  /** The person whose own change set it off: a notify step doesn't tell them about it. */
  actor?: string | null;
  /** The time it runs at, for {{today}}, {{now}} and relative dates in conditions: now, or the check's time. */
  at?: Date;
  /** A row change's run leaves no line in the log when its conditions don't hold. */
  quiet?: boolean;
  /** A removed row, as it was: its conditions and steps read it, as the row itself is in the trash. */
  removed?: DatabaseRow;
  /** "Run now": it runs even while the automation is off (to try it before turning it on again). */
  manual?: boolean;
  /** Where the change came from (origin.ts); not known for a date, a schedule, a run by hand, or after a restart. */
  origin?: ChangeOrigin;
  /** "Run again": the row's link that the AI step of the first run was given to read, if any. */
  link?: string | null;
  /** "Try it once": the run changes nothing by itself and tells only its owner. Its line says so from the start (`outcome`). */
  trial?: boolean;
  /** A date's or a set time's run: from when on it would start too late (see due). Not known after a restart. */
  until?: Date;
  /** How often it was put off because the forecast or the AI service didn't answer (tryLater). */
  tries?: number;
  /** What it was put off for: why it is skipped after all when it gives way to a later time (overtaken). */
  putOffFor?: AutomationSkipReason;
}

/** A run set off and waiting its turn (or under way) in a lane. */
interface Job {
  /** Its line in the run log, written "queued" when it was set off ("waiting" while its AI step works). */
  lineId: string;
  automationId: string;
  rowId: string | null;
  opts: RunOptions;
  /** The AI run of its first step, once it has its result: the steps after it are left to run. */
  resume?: AiRunRecord;
  /** Runs in its place, for a result that waited and that its owner applies: the steps after the AI step. */
  apply?: () => Promise<void>;
  /** Set off by a person, who may be waiting for it (a change, "Run now"): it goes before the minute check's runs. */
  urgent: boolean;
  /** Runs a function in the async context the job was set off in (a request's language), as runs always did. */
  enter: <R>(fn: () => R) => R;
  /** Tells those waiting for it that it is done (or won't run in this process). */
  done: () => void;
}

/**
 * One worker over the runs waiting: a person's first, then the minute check's. One lane runs the automations that call
 * out (a webhook, the forecast, an AI step), which may take seconds each; the other everything else, so that people's edits never
 * wait behind a slow call or a catch-up batch.
 */
interface Lane {
  urgent: Job[];
  later: Job[];
  busy: boolean;
}

/**
 * Whether the steps may run, with the variables the conditions offer them; or why not. `outage`: the forecast was asked
 * for and didn't answer, which may be over a moment later.
 */
type Verdict = { skip: null; vars: Record<string, string> } | { skip: "conditions" | "weather_unavailable"; outage?: true };

/** A wall-clock time as a local Date, so that filters (which read local days) read the days of `zone`. */
function wallDate(at: Date, zone: string): Date {
  const [y, m, d, hh, mm] = zonedMinute(at, zone).split(/[-T:]/).map(Number) as [number, number, number, number, number];
  return new Date(y, m - 1, d, hh, mm);
}

/** Times written with an offset ("Z", "+02:00"), read as the wall-clock time they are in `zone`. */
function inZone(value: string, zone: string): string {
  if (!value.includes("T") || !/(Z|[+-]\d{2}:\d{2})$/.test(value)) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : zonedMinute(d, zone);
}

/** A row's dates as the wall-clock times of `zone`, so that "is today" means today there. */
function zonedRow(row: DatabaseRow, properties: DatabaseProperty[], zone: string): DatabaseRow {
  const values = { ...row.values };
  for (const p of properties) {
    const v = values[p.id];
    if ((p.type === "created_time" || p.type === "last_edited_time") && typeof v === "string") values[p.id] = inZone(v, zone);
    if (p.type === "date" && v && typeof v === "object" && "start" in v) {
      const date = v as { start: string; end?: string | null };
      values[p.id] = { start: inZone(date.start, zone), end: date.end ? inZone(date.end, zone) : (date.end ?? null) };
    }
  }
  return { ...row, values };
}

/** The label of a WMO weather code, as the weather widget shows it. */
function weatherLabel(code: number): MessageKey {
  if (code === 0) return "weather.clear";
  if (code <= 2) return "weather.partly";
  if (code === 3) return "weather.cloudy";
  if (code <= 48) return "weather.fog";
  if (code <= 57) return "weather.drizzle";
  if (code <= 67) return "weather.rain";
  if (code <= 77) return "weather.snow";
  if (code <= 82) return "weather.showers";
  if (code <= 86) return "weather.snow";
  return "weather.storm";
}

/** Live rows of a database, as listRowPages reads them (not templates, not in the trash). */
const liveRows = (databaseId: string) => and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));

/**
 * Runs database automations: on row changes the API reports, and every minute for dates reached and schedules. Each
 * run is logged at once as "queued", runs in its lane in the background ("running") and ends ok, failed, or skipped
 * with why. After a restart, runs still queued run after all; runs a stop cut off are logged as failed and not run
 * again, since part of their steps may have happened.
 *
 * An automation whose first step is an AI step starts an AI run (ai-runs.ts, under its line's id) and is "waiting"
 * without holding its lane; when the AI run has its result, the steps after it run in the lane (follow). They run at
 * most once: the line leaves "waiting" before the first of them. Where the result has to wait for its owner's OK first, the
 * line is "held" until they decide (routine-holds.ts), and its steps run when they apply it (applyHold).
 */
export function createAutomations(app: FastifyInstance) {
  const { db } = app;
  const light: Lane = { urgent: [], later: [], busy: false };
  const slow: Lane = { urgent: [], later: [], busy: false };
  // Runs set off and not done yet, and notices on their way: what idle() waits for.
  const pending = new Set<Promise<unknown>>();
  let stopped = false;

  /**
   * Whether a row (or a removed row as it was) matches row conditions, read in the automation's time zone, with "me"
   * for its author.
   */
  function rowMatches(databaseId: string, rowId: string, conditions: RowCondition[], me: string, zone: string, at: Date, removed?: DatabaseRow): boolean {
    const properties = listProperties(db, databaseId);
    const page = removed ? undefined : getRowPage(db, databaseId, rowId);
    const current = removed ?? (page ? toRow(page, properties) : null);
    if (!current) return false;
    const row = zonedRow(current, properties, zone);
    const ctx: ViewContext = { properties, rows: [row], people: {}, related: {}, rollupTargets: {}, me };
    const now = wallDate(at, zone);
    return conditions.every((c) => {
      // A condition that can't be read any more (its column is gone or became computed) doesn't hold.
      const readable = filterGroupLeaves(c.filter).every((f) => {
        const prop = properties.find((p) => p.id === f.propertyId);
        return !!prop && !CONDITION_REFUSED_TYPES.includes(prop.type) && !isRelationIdentityOperator(f.operator) && isActiveFilter(f, ctx);
      });
      return readable && matchesNode(row, c.filter, ctx, now);
    });
  }

  /** The forecast's variables for the steps: {{weather.date}}, .summary, .max, .min (°C) and .place. */
  function weatherVars(c: WeatherCondition, day: WeatherForecast["days"][number], author: UserRow) {
    const locale = isLocale(author.locale) ? author.locale : "en";
    return {
      "weather.date": day.date,
      "weather.summary": tIn(locale, weatherLabel(day.weatherCode)),
      "weather.max": String(Math.round(day.max)),
      "weather.min": String(Math.round(day.min)),
      "weather.place": c.place.name,
    };
  }

  /**
   * Checks an automation's conditions before its steps: the row's first (no request needed), then the forecast,
   * which administrators may have turned off since, and which may not answer.
   */
  async function checkConditions(a: AutomationRow, rowId: string | null, author: UserRow, zone: string, at: Date, removed?: DatabaseRow): Promise<Verdict> {
    const conditions = readConditions(a.conditions);
    // Saved conditions that can't be read any more never hold.
    if (!conditions) return { skip: "conditions" };
    const rows = conditions.filter((c): c is RowCondition => c.type === "row");
    if (rows.length && (!rowId || !a.databaseId || !rowMatches(a.databaseId, rowId, rows, author.id, zone, at, removed))) return { skip: "conditions" };
    let vars: Record<string, string> | null = null;
    for (const c of conditions) {
      if (c.type !== "weather") continue;
      if (!getInstanceSettings(db).weather) return { skip: "weather_unavailable" };
      let day: WeatherForecast["days"][number] | undefined;
      try {
        day = (await app.weather.forecast(c.place.latitude, c.place.longitude)).days[c.day];
      } catch {
        return { skip: "weather_unavailable", outage: true };
      }
      if (!day) return { skip: "weather_unavailable" };
      vars ??= weatherVars(c, day, author);
      if (!weatherHolds(c, day)) return { skip: "conditions" };
    }
    return { skip: null, vars: vars ?? {} };
  }

  /** The lane of an automation's runs: the slow one when a step or a condition calls out (a webhook, an AI step, the forecast). */
  function laneOf(a: AutomationRow): Lane {
    const steps = Array.isArray(a.steps) ? (a.steps as { type?: unknown }[]) : [];
    const callsOut = steps.some((s) => s?.type === "webhook" || s?.type === "ai") || (readConditions(a.conditions) ?? []).some((c) => c.type === "weather");
    return callsOut ? slow : light;
  }

  /** Whether a lane takes no more runs: only the slow one has a limit. */
  const full = (lane: Lane) => lane === slow && lane.urgent.length + lane.later.length >= SLOW_WAITING_MAX;

  function track<T>(p: Promise<T>): Promise<T> {
    pending.add(p);
    const forget = () => pending.delete(p);
    p.then(forget, forget);
    return p;
  }

  /** Puts a run logged "queued" in its lane and wakes the lane's worker. Resolves once it is done. */
  function enqueue(
    lane: Lane,
    lineId: string,
    automationId: string,
    rowId: string | null,
    opts: RunOptions,
    urgent: boolean,
    rest: Pick<Job, "resume" | "apply"> = {},
  ): Promise<void> {
    // Stopping: it stays queued in the log and runs at the next start.
    if (stopped) return Promise.resolve();
    let done!: () => void;
    const finished = track(new Promise<void>((resolve) => (done = resolve)));
    (urgent ? lane.urgent : lane.later).push({ lineId, automationId, rowId, opts, ...rest, urgent, enter: AsyncLocalStorage.snapshot(), done });
    void work(lane);
    return finished;
  }

  /** A lane's worker: one run at a time, people's first. */
  async function work(lane: Lane) {
    if (lane.busy) return;
    lane.busy = true;
    try {
      let job: Job | undefined;
      while (!stopped && (job = lane.urgent.shift() ?? lane.later.shift())) {
        const current = job;
        try {
          // With its author's rights, not with those of a token whose request set it off; and within the spaces of the one it was saved
          // with, whoever set it off. Read as its turn comes: it may have been saved anew while it waited.
          const spaces = db.select({ keepsTo: automations.spaces }).from(automations).where(eq(automations.id, current.automationId)).get()?.keepsTo ?? null;
          await current.enter(() =>
            withoutTokenScope(() =>
              withinSpaces(spaces, () => (current.apply ? current.apply() : current.resume ? resume(current, current.resume) : execute(current))),
            ),
          );
        } catch (err) {
          app.log.warn({ err, automation: current.automationId }, "An automation failed");
        } finally {
          current.done();
        }
      }
    } finally {
      lane.busy = false;
    }
  }

  /** A run whose turn came: with its automation as it is now, unless that is gone, or off (and the run not asked for by hand). */
  async function execute(job: Job) {
    const line = db.select({ status: automationRuns.status }).from(automationRuns).where(eq(automationRuns.id, job.lineId)).get();
    // Deleted with its automation, or already dealt with.
    if (line?.status !== "queued") return;
    const a = db.select().from(automations).where(eq(automations.id, job.automationId)).get();
    if (!a) return;
    if (!a.enabled && !job.opts.manual) {
      // Turned off while it waited: nothing ran, so nothing is logged, and a date may set it off again once it is on.
      db.delete(automationRuns).where(eq(automationRuns.id, job.lineId)).run();
      scans.delete(a.id);
      return;
    }
    await run(a, job.rowId, job.lineId, job.opts);
  }

  /**
   * The person an automation runs as, who must still have an account and be able to edit its database. A member who became
   * a guest keeps those of a database that neither tell people nor use AI, as a guest may set up; and none of their own.
   */
  function authorOf(a: AutomationRow): UserRow {
    const author = db.select().from(users).where(eq(users.id, a.createdBy)).get();
    if (!author || author.disabled) throw new Error(tIn(author ? localeOf(author) : DEFAULT_LOCALE, "routine.notice.noAccount"));
    if (!a.databaseId) {
      if (isGuest(author)) throw new Error(tIn(localeOf(author), "routine.notice.guestOwner"));
      return author;
    }
    const edits = () => atLeast(getPageRole(db, author.id, a.databaseId!), "editor");
    if (!edits()) {
      // They may, but it was moved out of the spaces of the token that the automation was saved with.
      const beyond = a.spaces && withinSpaces(null, edits);
      throw new Error(tIn(localeOf(author), beyond ? "routine.notice.beyondToken" : "routine.notice.noEdit", { name: author.name }));
    }
    if (isGuest(author)) {
      const steps = Array.isArray(a.steps) ? (a.steps as ({ type: string } | null)[]).filter((step) => step !== null) : [];
      if (notifiesPeople(steps)) throw new Error(tIn(localeOf(author), "button.notifyGuest"));
      if (usesAi(steps)) throw new Error(tIn(localeOf(author), "error.guestForbidden"));
    }
    return author;
  }

  /** Whether the person an automation runs as is a guest while administrators have turned guests off. A disabled account is a failure (authorOf). */
  function keptOut(a: AutomationRow): boolean {
    const author = db.select({ role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, a.createdBy)).get();
    return !!author && !author.disabled && !mayStillEnter(db, author);
  }

  /** Whether this version knows the automation's trigger. One it can't read is shown as off (toAutomation) and never runs. */
  const readable = (a: AutomationRow) => automationTriggerSchema.safeParse(a.trigger).success;

  const zoneOf = (a: AutomationRow) => {
    const trigger = automationTriggerSchema.safeParse(a.trigger);
    return automationZone(a, trigger.success ? trigger.data : null);
  };

  /** An automation's steps that a server can run: not links to open. */
  const stepsOf = (a: AutomationRow): ButtonStep[] =>
    z
      .array(buttonStepSchema)
      .parse(a.steps)
      .filter((s) => s.type !== "open");

  /**
   * Stops a run whose steps would copy a template where not everybody who may edit it can write, before anything is done:
   * `pageId` is where a step without a place of its own creates its page.
   */
  function checkTemplates(author: UserRow, steps: readonly ButtonStep[], pageId: string | null) {
    for (const step of steps) {
      const target = step.type === "create_page" && step.templateId ? (step.parentId ?? pageId) : null;
      const why = target && whyNotCopied(db, author, localeOf(author), (step as { templateId: string }).templateId, target);
      if (why) throw new HttpError(400, "template_editors", why);
    }
  }

  /** The automation's author, for the calls its steps make. */
  function runnerOf(author: UserRow) {
    // What it changes sets nothing off (the automation header), so the origin its calls carry is never read.
    const runner = actingAs(author, author.locale);
    runner.anonymous = false;
    runner.headers[AUTOMATION_HEADER] = "1";
    return runner;
  }

  /**
   * Runs the steps as the automation's author, at `opts.at`. Gives what is to be noted of a run that went well; `done` holds
   * what the steps did, also those before one that failed.
   */
  async function act(
    a: AutomationRow,
    author: UserRow,
    rowId: string | null,
    lineId: string,
    opts: RunOptions & { at: Date },
    vars: Record<string, string>,
    done: StepsDone,
    ai?: AiOutcome,
  ): Promise<string | null> {
    // A removed row is in the trash: its notices lead to the database. A personal routine has neither.
    const pageId = rowId && !opts.removed ? rowId : a.databaseId;
    const saved = stepsOf(a);
    checkTemplates(author, saved, pageId);
    const result = await runButton(
      app,
      runnerOf(author),
      {
        config: { label: a.name, color: "default", steps: opts.trial ? triedSteps(saved) : saved, form: null },
        pageId,
        place: a.databaseId,
        // A trial tells only its owner, and still fails where the run itself would.
        saved,
        row: rowId && a.databaseId ? { databaseId: a.databaseId, id: rowId, ...(opts.removed ? { removed: opts.removed } : {}) } : null,
        // Notices about removed rows all lead to the database: named by the row too, each keeps its own entry in
        // the feed instead of replacing the one about the row removed before.
        source: opts.removed && rowId ? `automation:${a.id}:${rowId}` : `automation:${a.id}`,
        actor: opts.actor ?? null,
        fromForm: opts.origin === "form",
        routine: { automationId: a.id, runId: lineId },
        done,
        vars,
        ...(ai ? { ai } : {}),
      },
      { source: { kind: "block", pageId: pageId ?? "", blockId: "" }, form: {}, now: zonedMinute(opts.at, zoneOf(a)) },
    );
    return result.notes?.join(" ") || null;
  }

  /**
   * Writes how a run ended on its line. `counts` false: an error that is no fault of the automation (a stop of the
   * server, a person who stopped its AI run); it has no duration and isn't counted among its failures in a row. Nor is a
   * trial, which somebody starts to see what comes of it: it isn't counted as a run that went well either.
   * `outcome`: what it did, or what it couldn't read when it was skipped for that; in counts only, as everyone who reads the
   * database sees them.
   * `keep`: the older runs past those kept stay until the next one ends, as this one may be among them.
   * Someone may have taken the automation over while it ran: they are not told why it failed (forgetRunTexts), and it says
   * nothing of the automation as they saved it.
   */
  function end(
    a: AutomationRow,
    lineId: string,
    ms: number,
    how: {
      error?: string | null;
      reason?: AutomationSkipReason | null;
      note?: string | null;
      counts?: boolean;
      outcome?: AutomationRunOutcome;
      keep?: boolean;
    },
  ) {
    const { error = null, reason = null, note = null, counts = true } = how;
    const status: AutomationRunStatus = error ? "error" : reason ? "skipped" : "ok";
    const owner = db.select({ id: automations.createdBy }).from(automations).where(eq(automations.id, a.id)).get();
    const takenOver = !!owner && owner.id !== a.createdBy;
    // The error column holds the error, else why it was skipped, else a good run's note.
    const text = takenOver && status !== "skipped" ? null : (error ?? reason ?? note);
    const logged = db
      .update(automationRuns)
      .set({ status, error: text, durationMs: counts ? ms : null, ...(how.outcome ? { outcome: how.outcome } : {}) })
      .where(eq(automationRuns.id, lineId))
      .returning({ outcome: automationRuns.outcome })
      .get();
    // Not when its line went with the automation, deleted meanwhile.
    if (!logged) return;
    if (!takenOver) {
      if (!error && reason) afterSkip(a, reason);
      // Nothing to report is what a run came to, not a reason that kept it from working.
      if ((error || !reason || reason === "nothing_to_say") && counts && !logged.outcome?.trial) afterRun(a, lineId, error);
    }
    if (!how.keep) prune(a.id);
  }

  /** Runs an automation's steps on a row, or on none (on a schedule), and logs how it went on its line. */
  async function run(a: AutomationRow, rowId: string | null, lineId: string, opts: RunOptions) {
    let error: string | null = null;
    let note: string | null = null;
    let reason: AutomationSkipReason | null = null;
    const done = nothingDone();
    const started = Date.now();
    // Queued by a version that could read its trigger, or run again by hand: nothing runs.
    if (!readable(a)) return end(a, lineId, 0, { reason: "nothing" });
    // Changed into steps that would be done for real while the trial waited its turn.
    if (opts.trial && !canTry(a)) return end(a, lineId, 0, { reason: "changed" });
    // Put off after an outage, and a later time of its schedule has come since: that one runs, and this one never did.
    if (opts.putOffFor && overtaken(a.id, lineId)) return end(a, lineId, 0, { reason: opts.putOffFor });
    // Nor in the name of a guest while guests are off, which is no failure. The line keeps the key of its date or time: what came
    // meanwhile isn't made up for once guests are allowed again.
    if (keptOut(a)) return end(a, lineId, 0, { reason: "guests_off" });
    try {
      const author = authorOf(a);
      const zone = zoneOf(a);
      const at = opts.at ?? new Date();
      const verdict = await checkConditions(a, rowId, author, zone, at, opts.removed);
      if (verdict.skip) {
        // A change that doesn't meet them leaves no trace; a date, a schedule or "Run now" says why nothing ran.
        if (verdict.skip === "conditions" && opts.quiet) {
          db.delete(automationRuns).where(eq(automationRuns.id, lineId)).run();
          return;
        }
        // The forecast didn't answer: a date or a set time, which doesn't come again, asks once more in a while.
        if (verdict.skip === "weather_unavailable" && verdict.outage && tryLater(a, rowId, lineId, { ...opts, at }, verdict.skip)) return;
        reason = verdict.skip;
      } else if (rowId && !opts.trial && loops(a.id, rowId)) reason = "loop_guard";
      else {
        const steps = stepsOf(a);
        const limit = limitReached(a);
        // Nothing left to run (only links to open): logged as skipped, not as a success.
        if (!steps.length) reason = "nothing";
        // Said on its own line, which knows that it is one (setOff).
        else if (limit && opts.trial) reason = limit.reason;
        else if (limit) {
          // Reached by the runs before it in the lane. Its line goes, so that a date or a schedule can still come later (claim).
          db.delete(automationRuns).where(eq(automationRuns.id, lineId)).run();
          logLimit(a, rowId, limit, lineId);
          return;
        } else if (usesAi(steps)) {
          reason = await asAuthor(author, () => askAi(a, author, steps, rowId, lineId, { ...opts, at }, verdict.vars));
          // The rest comes with the AI run's result; or its turn comes later.
          if (!reason) return;
        } else if (rowGone(a, rowId, opts)) {
          // Removed while the run waited its turn (behind a slow one, or through a stop): its steps have no row to work on.
          return endWithoutRow(a, lineId);
        } else {
          countRun(a);
          db.update(automationRuns).set({ status: "running" }).where(eq(automationRuns.id, lineId)).run();
          note = await act(a, author, rowId, lineId, { ...opts, at }, verdict.vars, done);
        }
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      app.log.warn({ err, automation: a.id }, "An automation failed");
    }
    const outcome = reason ? undefined : { ...countsOf(done), ...(opts.trial ? { trial: true as const } : {}) };
    // A stop during the run refused its calls: cut off, as after a restart (no fault of its own, and no duration).
    if (error && stopped) end(a, lineId, 0, { error: interrupted(a.id), counts: false, outcome });
    else end(a, lineId, Date.now() - started, { error, reason, note, outcome });
  }

  // --- AI steps ----------------------------------------------------------------------------------------------------------

  const localeOf = (author: UserRow): Locale => (isLocale(author.locale) ? author.locale : DEFAULT_LOCALE);
  /**
   * In the author's language, and with their own rights: not with those of a token whose request set the automation off,
   * or let the AI run go on.
   */
  const asAuthor = <T>(author: UserRow, fn: () => Promise<T>): Promise<T> => withLocale(localeOf(author), () => withoutTokenScope(fn));

  // What sets apart the runs waiting for their AI run; a restart forgets it (see resume).
  const asked = new Map<string, { opts: RunOptions; vars: Record<string, string> }>();
  // Runs whose AI run has to wait a moment, since the automation started one just before: queued in the log.
  const turns = new Map<string, { automationId: string; rowId: string | null; removed: boolean; opts: RunOptions; timer: NodeJS.Timeout }>();
  /**
   * Whether a run that waits this way will read this row too, as it is then: another run on it needs no turn of its own. A
   * trial and a run that counts never stand in for one another.
   */
  const sharesTurn = (
    turn: { automationId: string; rowId: string | null; removed: boolean; opts: RunOptions },
    automationId: string,
    rowId: string | null,
    trial = false,
  ) => turn.automationId === automationId && turn.rowId === rowId && !turn.removed && !!turn.opts.trial === trial;

  /**
   * Whether the AI step of a run may open its row's link: never one that a form's answer or a sync brought. Where a change came
   * from is not kept, so that a run that goes on after a restart doesn't know it, nor does one that is run again: only the very
   * link that the first run was given is opened then. A date that comes is no change, and nothing tells who wrote in its row: its
   * link is opened, as it is when a person changes something else in a row that a sync made.
   */
  function mayOpenLink(a: AutomationRow, { origin, link }: RunOptions, address: unknown): boolean {
    const trigger = automationTriggerSchema.safeParse(a.trigger);
    if (trigger.success && trigger.data.type === "date_reached") return true;
    if (origin) return !FROM_OUTSIDE.includes(origin);
    return !!link && typeof address === "string" && address.trim() === link;
  }

  /** The row's link that the AI step of a run was given to read. */
  function linkGiven(automationId: string, lineId: string): string | null {
    const input = aiRunOf(automationId, lineId)?.input as { request?: { rowUrl?: unknown } } | undefined;
    const link = input?.request?.rowUrl;
    return typeof link === "string" ? link : null;
  }

  /**
   * Starts the AI run of an automation's first step, with its author's rights and budget. The run is "waiting" from
   * then on, and holds nothing up. Gives why it was skipped, or null.
   */
  async function askAi(
    a: AutomationRow,
    author: UserRow,
    steps: ButtonStep[],
    rowId: string | null,
    lineId: string,
    opts: RunOptions & { at: Date },
    vars: Record<string, string>,
  ): Promise<AutomationSkipReason | null> {
    // Checked when it was saved, but not when it came with a template or a copy.
    const problem = aiStepProblem(steps);
    if (problem) throw new Error(t(AI_STEP_PROBLEMS[problem]));
    if (isGuest(author)) throw guestForbidden();
    if (!aiStepsAllowed(db)) return "ai_off";
    // Not only after the AI's work is paid for.
    checkTemplates(author, steps, rowId && !opts.removed ? rowId : a.databaseId);
    // Nobody looked at the last results: another one is not paid for before somebody does.
    if (mayHold(steps, { ask: accessOf(a).ask, trial: !!opts.trial }) && holdsFull(db, a.id)) return "holds_full";
    const step = steps[0] as AiStep;
    const { databaseId } = a;
    let row: DatabaseRow | null = opts.removed ?? null;
    if (databaseId && rowId && !row) {
      const page = getRowPage(db, databaseId, rowId);
      if (!page) return "nothing";
      row = toRow(page, listProperties(db, databaseId));
    }
    // What it reads beyond its own row may hold instructions, and its result reaches others: such a run is reviewed, whatever
    // the step says.
    const request = await aiStepRequest(db, mustCheck(steps) ? { ...step, depth: "checked" } : step, {
      author,
      call: caller(app, runnerOf(author).headers),
      databaseId,
      row,
      removed: !!opts.removed,
      staysWithOwner: resultStaysWithOwner(steps),
      // Never an address that somebody typed in a public form, or that a sync brought from elsewhere. A row keeps no trace of
      // where its values came from (someone may add a copy of an answer): while a form fills in the column, no address in it
      // is read.
      mayReadUrl: () =>
        databaseId !== null && mayOpenLink(a, opts, row?.values[step.sources.rowUrl!]) && !publicFormFills(app, databaseId, step.sources.rowUrl!),
      now: zonedMinute(opts.at, zoneOf(a)),
    });
    // Changed, turned off, taken over or deleted while the row and the view were read: `abandon` ends only the runs that
    // wait for the AI by then.
    const current = db.select().from(automations).where(eq(automations.id, a.id)).get();
    if (!current || (!current.enabled && !opts.manual) || !sameWork(current, a)) return "changed";
    // Before it starts: it may end at once.
    asked.set(lineId, { opts, vars });
    db.update(automationRuns).set({ status: "waiting" }).where(eq(automationRuns.id, lineId)).run();
    try {
      await app.aiRuns.start(author.id, { origin: "automation", originId: a.id, originKey: lineId, recipe: "task", request, locale: localeOf(author) });
      countRun(a);
      return null;
    } catch (err) {
      asked.delete(lineId);
      if (stopped) {
        // No AI run was started: it runs at the next start.
        db.update(automationRuns).set({ status: "queued" }).where(eq(automationRuns.id, lineId)).run();
        return null;
      }
      if (!(err instanceof HttpError)) throw err;
      const details = err.details as { limit?: unknown; retryAfter?: unknown } | undefined;
      if (err.code === "ai_run_limit" && details?.limit === "cool_down") return waitTurn(a, rowId, lineId, opts, Number(details.retryAfter) * 1000 || 1000);
      if (err.statusCode === 429) return "budget";
      // No AI run was started. A date or a set time asks again in a while: the service may only be away for a moment.
      if (err.code === "ai_unavailable") return tryLater(a, rowId, lineId, opts, "provider_unavailable") ? null : "provider_unavailable";
      // Turned off, or its author disabled, since the checks above.
      if (err.statusCode === 404) return aiStepsAllowed(db) ? "provider_unavailable" : "ai_off";
      throw err;
    }
  }

  /**
   * An automation starts one AI run at a time, a moment apart (AI_RUN_LIMITS.automationCoolDownMs): rows added
   * together take turns instead of being skipped. A second change to a row that has a turn already needs none: the
   * row is read when its turn comes. When too many wait already, a change is skipped (busy); a date or a schedule's time
   * gives its key back instead, and the next minute check sets it off again, as it does when its lane is full (claim).
   */
  function waitTurn(a: AutomationRow, rowId: string | null, lineId: string, opts: RunOptions, wait: number): AutomationSkipReason | null {
    const line = db.select({ key: automationRuns.key }).from(automationRuns).where(eq(automationRuns.id, lineId)).get();
    if (!line) return null;
    const turn = line.key ? undefined : [...turns.values()].find((other) => sharesTurn(other, a.id, rowId, opts.trial));
    if (turn) {
      // That turn reads what this change wrote too, such as a link brought from outside.
      if (opts.origin && FROM_OUTSIDE.includes(opts.origin)) turn.opts.origin = opts.origin;
      db.delete(automationRuns).where(eq(automationRuns.id, lineId)).run();
      return null;
    }
    if (turns.size >= SLOW_WAITING_MAX) {
      if (!line.key) return "busy";
      // Nothing ran: without its line, the key is free again, and the rows of a date are read at the next check.
      db.delete(automationRuns).where(eq(automationRuns.id, lineId)).run();
      scans.delete(a.id);
      return null;
    }
    db.update(automationRuns).set({ status: "queued" }).where(eq(automationRuns.id, lineId)).run();
    const timer = setTimeout(() => {
      turns.delete(lineId);
      void enqueue(laneOf(a), lineId, a.id, rowId, opts, false);
    }, wait);
    timer.unref();
    turns.set(lineId, { automationId: a.id, rowId, removed: !!opts.removed, opts, timer });
    return null;
  }

  // Runs of dates and set times put off after an outage, with the timer of their next try: queued in the log.
  const retries = new Map<string, NodeJS.Timeout>();

  /**
   * Puts off a run that found no forecast or no AI service, which may be a network or a service away for a moment: its
   * line is queued again and tried after 5, 15 and 45 minutes (TRY_AGAIN_AFTER), then it is skipped. Only for a date or a
   * set time, whose key stays with its line so that it never comes again; a change or a run by hand says at once why
   * nothing ran. Not when the next try would come too late for it. Tells whether it was put off. `why`: what it is skipped
   * for if no try is made after all.
   */
  function tryLater(a: AutomationRow, rowId: string | null, lineId: string, opts: RunOptions & { at: Date }, why: AutomationSkipReason): boolean {
    const line = db.select({ key: automationRuns.key }).from(automationRuns).where(eq(automationRuns.id, lineId)).get();
    if (!line?.key) return false;
    const tries = opts.tries ?? 0;
    const wait = TRY_AGAIN_AFTER[tries];
    const until = opts.until ?? new Date(opts.at.getTime() + TOO_LATE);
    if (wait === undefined || Date.now() + wait > until.getTime()) return false;
    db.update(automationRuns).set({ status: "queued" }).where(eq(automationRuns.id, lineId)).run();
    const timer = setTimeout(() => {
      retries.delete(lineId);
      void enqueue(laneOf(a), lineId, a.id, rowId, { ...opts, tries: tries + 1, putOffFor: why }, false);
    }, wait);
    timer.unref();
    retries.set(lineId, timer);
    return true;
  }

  /**
   * Whether a later time of the automation's schedule was set off since this line's. A run that was put off gives way to
   * it: the tries reach over an hour, and a schedule may have times closer than that, of which only the last one missed
   * is to run (scan). The keys of set times sort by their time. A date is a row's own, and gives way to nothing.
   */
  function overtaken(automationId: string, lineId: string): boolean {
    const line = db.select({ key: automationRuns.key }).from(automationRuns).where(eq(automationRuns.id, lineId)).get();
    if (!line?.key?.startsWith("schedule:")) return false;
    const later = and(eq(automationRuns.automationId, automationId), like(automationRuns.key, "schedule:%"), gt(automationRuns.key, line.key));
    return !!db.select({ id: automationRuns.id }).from(automationRuns).where(later).get();
  }

  /** The run waiting for this AI run, if it still does. */
  const waitingFor = (run: AiRunRecord): RunLine | undefined =>
    run.originKey
      ? db
          .select()
          .from(automationRuns)
          .where(and(eq(automationRuns.id, run.originKey), eq(automationRuns.automationId, run.originId), eq(automationRuns.status, "waiting")))
          .get()
      : undefined;

  /** The AI run of a waiting run ended without a result: so does the run, skipped or failed. */
  function aiEnded(line: RunLine, run: AiRunRecord) {
    const a = db.select().from(automations).where(eq(automations.id, line.automationId)).get();
    if (!a) return;
    const { reason, counts } = aiFailure(run.error);
    const error = reason ? null : inAuthorsLanguage(a.id, aiRunErrorKey(run.error));
    end(a, line.id, Date.now() - run.createdAt.getTime(), reason ? { reason } : { error, counts });
    // Whoever stopped it knows.
    if (line.outcome?.trial && (reason || counts)) trialEnded(a, line.id, { reason, error });
  }

  /**
   * Runs the steps after the AI step with what it worked out, once its turn in the lane comes, or keeps the result until the
   * owner says so. The line leaves "waiting" first, so that the steps never run twice: neither when the result comes again,
   * nor after a stop.
   */
  async function resume(job: Job, run: AiRunRecord) {
    const taken = db
      .update(automationRuns)
      .set({ status: "running" })
      .where(and(eq(automationRuns.id, job.lineId), eq(automationRuns.status, "waiting")))
      .run();
    const known = asked.get(job.lineId);
    asked.delete(job.lineId);
    const a = db.select().from(automations).where(eq(automations.id, job.automationId)).get();
    if (!taken.changes || !a) return;
    const { opts, rowId, lineId } = job;
    const trial = !!opts.trial;
    let error: string | null = null;
    let note: string | null = null;
    let reason: AutomationSkipReason | null = null;
    let ai: AiOutcome | null = null;
    let quiet: AutomationSkipReason | null = null;
    const done = nothingDone();
    try {
      const author = authorOf(a);
      // Turned off or taken over meanwhile (see abandon, which ends those it can at once).
      if ((!a.enabled && !opts.manual) || author.id !== run.userId || !readable(a)) reason = "changed";
      else if (isGuest(author)) throw guestForbidden();
      else if (lacksWeb(stepsOf(a)[0], run.result)) reason = onlyLinkLeft(stepsOf(a)[0], run.result) ? "link_not_read" : "no_web";
      else if ((quiet = whyQuiet(stepsOf(a)[0], run.result))) reason = quiet;
      else {
        const at = opts.at ?? new Date();
        const result = (ai = aiOutcome(run.result, app.config.appUrl));
        if (!result) throw new Error(inAuthorsLanguage(a.id, "ai.runError.delivery_failed"));
        // The conditions held when it was set off: after a restart, they are read again for the forecast's variables only.
        const verdict: Verdict = known ? { skip: null, vars: known.vars } : await checkConditions(a, rowId, author, zoneOf(a), at, opts.removed);
        const vars = verdict.skip === null ? verdict.vars : {};
        // As it is by now: whether it asks may have changed since the AI step began, and all of it while the forecast was read.
        const current = db.select().from(automations).where(eq(automations.id, a.id)).get();
        if (!current || !sameWork(current, a)) reason = "changed";
        else if (rowGone(a, rowId, opts)) return endWithoutRow(a, lineId);
        else {
          const why = whyHeld(stepsOf(a), { ask: accessOf(current).ask, trial }, result);
          if (why) return keepForOk(current, lineId, { ai: result, at, vars, why, trial, ms: Date.now() - run.createdAt.getTime() });
          note = await asAuthor(author, () => act(a, author, rowId, lineId, { ...opts, at }, vars, done, result));
        }
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      app.log.warn({ err, automation: a.id }, "An automation failed after its AI step");
    }
    // Also of a run that ends without a word: how many of the chosen sources weren't there is said as for any other.
    const unread = quiet ? (run.result as Partial<AiTaskResult>).unread : ai?.result.unread;
    const outcome = reason && !(quiet && unread) ? undefined : { ...countsOf(done), ...(unread ? { unread } : {}), ...(trial ? { trial } : {}) };
    if (error && stopped) end(a, job.lineId, 0, { error: interrupted(a.id), counts: false, outcome });
    else end(a, job.lineId, Date.now() - run.createdAt.getTime(), { error, reason, note, outcome });
    if (trial && (reason || (error && !stopped))) trialEnded(a, lineId, { reason, error });
    // Told as a result that waits for such words is, though there is none to look at. One entry, whichever run it was.
    else if (reason === "instructions") tellAuthor(a, `instructions:${a.id}`, (l) => lookTitle(a, l), (l) => tIn(l, "routine.look.instructions"));
  }

  /**
   * Whether the row of a run went to the trash since it was set off. What an AI step worked out about it has nowhere to go then,
   * unless the run is about just that.
   */
  const rowGone = (a: AutomationRow, rowId: string | null, { removed }: RunOptions): boolean =>
    !!rowId && !removed && !(a.databaseId && getRowPage(db, a.databaseId, rowId));

  /** Ends a run without its row (rowGone): somebody removed that, which is no failure of the automation, and nobody is told. */
  const endWithoutRow = (a: AutomationRow, lineId: string, keep = false) =>
    end(a, lineId, 0, { error: inAuthorsLanguage(a.id, "automation.runAgainRow"), counts: false, keep });

  // --- Results that wait for an OK ---------------------------------------------------------------------------------------------

  /** Keeps a result until its owner decides, and tells them that it waits: nothing of what it says, as a device may show it. */
  function keepForOk(a: AutomationRow, lineId: string, result: Parameters<typeof holdResult>[3]) {
    if (!holdResult(db, lineId, stepsOf(a), result)) return;
    const { trial, why } = result;
    const advice: MessageKey = why === "instructions" ? "routine.hold.instructions" : trial ? "routine.hold.trialBody" : "routine.hold.body";
    tellAuthor(a, `${trial ? "trial" : "held"}:${lineId}`, holdTitle(a, trial), (l) => tIn(l, advice, { days: ROUTINE_LIMITS.holdDays }));
    prune(a.id);
  }

  const holdTitle = (a: AutomationRow, trial: boolean) => (l: Locale) =>
    tIn(l, trial ? "routine.hold.trialTitle" : "routine.hold.title", { name: a.name || tIn(l, "routine.list.untitled") });

  /**
   * Says why a trial ended without a result once its AI step had begun, skipped or failed: that may take minutes, which nobody
   * has to wait for.
   */
  function trialEnded(a: AutomationRow, lineId: string, how: { reason: AutomationSkipReason | null; error: string | null }) {
    const skipped: MessageKey = !how.reason || how.reason === "nothing" ? "automation.skipped" : `automation.skip.${how.reason}`;
    tellAuthor(a, `trial:${lineId}`, holdTitle(a, true), (l) => how.error ?? tIn(l, skipped));
  }

  /**
   * Applies a result that waited, for its owner, who looked at it: the steps after the AI step run as they would have then, on
   * the day the run was set off, and tell people now. `seen`: that of the preview (takeHold, which refuses what can't be
   * applied, at once). They take their turn with the other runs that call out: the rows a run adds are compared with those
   * there before (ai-rows.ts), and two at the same time would both add what neither finds. `begins` is called once, just before
   * the first of them, and never for a result that isn't applied after all. Resolves with the run once it is over; null when it
   * went with its automation meanwhile.
   */
  async function applyHold(a: AutomationRow, runId: string, seen: string, begins: () => void = () => {}): Promise<AutomationRun | null> {
    // Before its line says "running", which after a start is what the last stop cut off.
    recover();
    const hold = takeHold(db, a, runId, seen);
    await enqueue(laneOf(a), runId, a.id, hold.line.rowId, {}, true, { apply: () => applied(a, hold, begins) });
    // Read apart from the latest runs: it may be older than those.
    const read = () => db.select(RUN_SHOWN).from(automationRuns).where(eq(automationRuns.id, runId)).get();
    let line = read();
    // The server stops, and its turn never came: cut off, as after a restart.
    if (line?.status === "running") {
      end(a, runId, 0, { error: interrupted(a.id), counts: false, keep: true });
      line = read();
    }
    if (line?.status === "skipped") throw new HttpError(409, "changed", t("error.routine.changed"));
    return line ? shownRuns(db, a, a.createdBy, [line])[0]! : null;
  }

  /** The turn of a result that is applied. `approved`: the automation as its owner had it before them when they applied it. */
  async function applied(approved: AutomationRow, hold: TakenHold, begins: () => void) {
    const { line, ai, at, vars } = hold;
    const a = db.select().from(automations).where(eq(automations.id, approved.id)).get();
    // Deleted, with its line.
    if (!a) return;
    if (!sameWork(a, approved)) {
      dismissTaken(db, hold);
      return;
    }
    // Who changed the row, and how, isn't kept: like a run that a stop left.
    const opts = optionsOf(line, a);
    if (!opts || rowGone(a, line.rowId, opts)) return endWithoutRow(a, line.id, true);
    let error: string | null = null;
    let note: string | null = null;
    const done = nothingDone();
    const started = Date.now();
    try {
      const author = authorOf(a);
      if (isGuest(author)) throw guestForbidden();
      note = await asAuthor(author, async () => {
        const result = aiOutcome(ai, app.config.appUrl);
        if (!result) throw new Error(t("ai.runError.delivery_failed"));
        begins();
        return act(a, author, line.rowId, line.id, { ...opts, at }, vars, done, result);
      });
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      app.log.warn({ err, automation: a.id }, "An automation failed when its result was applied");
    }
    const outcome = { ...line.outcome, ...countsOf(done) };
    if (error && stopped) end(a, line.id, 0, { error: interrupted(a.id), counts: false, outcome });
    else end(a, line.id, (line.durationMs ?? 0) + Date.now() - started, { error, note, outcome, keep: true });
  }

  let unfollow: (() => void) | null = null;
  /**
   * Has the AI runs of automations hand their result over to this engine, and hears of those that end without one.
   * Called once, before any AI run can go on (app.ts). An AI run of the last stop may end while the server still
   * starts: the steps, which call its API, wait until it is `ready`.
   */
  function follow(runs: AiRuns, ready: Promise<void> = Promise.resolve()) {
    runs.deliverWith("automation", async (run) => {
      await ready;
      recover();
      const line = waitingFor(run);
      // Ended meanwhile (the automation was changed or turned off), or gone: there is nobody to hand it to.
      if (line) await requeue(line, run);
    });
    unfollow = runs.on(({ type, run }) => {
      if (type !== "finished" || run.origin !== "automation" || run.status === "done" || stopped) return;
      recover();
      if (run.originKey) asked.delete(run.originKey);
      const line = waitingFor(run);
      if (line) aiEnded(line, run);
    });
  }

  /**
   * An automation was turned off, or its trigger, its steps or the person it runs as changed: its runs waiting for the
   * AI end here, and their AI runs are stopped. What they work out would answer a question nobody asks any more. Its runs
   * put off after an outage (tryLater) end too, as they would be tried with the automation as it is by then: their lines
   * stay, skipped, so that the change doesn't set their date or time off again. Results that wait for an OK stay when it is
   * only turned off (dismissHolds).
   */
  function abandon(automationId: string) {
    recover();
    const lines = db
      .select({ id: automationRuns.id })
      .from(automationRuns)
      .where(and(eq(automationRuns.automationId, automationId), eq(automationRuns.status, "waiting")))
      .all();
    for (const { id } of lines) {
      asked.delete(id);
      db.update(automationRuns).set({ status: "skipped", error: "changed" }).where(eq(automationRuns.id, id)).run();
      const run = aiRunOf(automationId, id);
      if (run) app.aiRuns.adminCancel(run.id);
    }
    const queued = db
      .select({ id: automationRuns.id })
      .from(automationRuns)
      .where(and(eq(automationRuns.automationId, automationId), eq(automationRuns.status, "queued")))
      .all();
    for (const { id } of queued) {
      const retry = retries.get(id);
      // Queued for its turn in a lane: that comes in a moment, with the automation as it is then (execute).
      if (!retry) continue;
      clearTimeout(retry);
      retries.delete(id);
      db.update(automationRuns).set({ status: "skipped", error: "changed" }).where(eq(automationRuns.id, id)).run();
    }
  }

  const aiRunOf = (automationId: string, lineId: string): AiRunRecord | undefined =>
    db
      .select()
      .from(aiRuns)
      .where(and(eq(aiRuns.origin, "automation"), eq(aiRuns.originId, automationId), eq(aiRuns.originKey, lineId)))
      .get();

  // --- The log -------------------------------------------------------------------------------------------------------------

  const notATrial = sql`json_extract(${automationRuns.outcome}, '$.trial') is null`;

  /**
   * Whether this automation ran LOOP_RUNS times on this row in the past hour already. Trials are left out: a person starts each,
   * and however often they do, the row's next change still counts.
   */
  function loops(automationId: string, rowId: string): boolean {
    const ran = db
      .select({ n: count() })
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, automationId),
          eq(automationRuns.rowId, rowId),
          gte(automationRuns.createdAt, new Date(Date.now() - HOUR)),
          // Not those from before the clock went back: they would count until that time comes.
          lte(automationRuns.createdAt, loggedAhead()),
          inArray(automationRuns.status, [...LOOP_COUNTED]),
          notATrial,
        ),
      )
      .get();
    return (ran?.n ?? 0) >= LOOP_RUNS;
  }

  /** The windows an automation's runs count in, as they stand: one that is over starts again, empty, with the next run. */
  function windowsOf(a: AutomationRow) {
    const now = Date.now();
    const trigger = automationTriggerSchema.safeParse(a.trigger);
    const aboutRows = trigger.success && isRowTrigger(trigger.data);
    return RUN_WINDOWS.filter(({ name }) => name === "day" || aboutRows).map((window) => {
      const [start, runs] = a.runCounts?.[window.name] ?? [now, 0];
      // One that starts well after now was begun while the clock was ahead: it would last until that time comes.
      const open = now < start + window.span && start <= now + CLOCK_SLACK;
      return { ...window, start: open ? start : now, runs: open ? runs : 0 };
    });
  }

  /** The limit that keeps an automation from starting one more run now, or null. `key`: that of the line that says so. */
  function limitReached(a: AutomationRow): { key: string; reason: AutomationSkipReason } | null {
    const full = windowsOf(a).find(({ runs, most }) => runs >= most);
    return full ? { key: `limit:${full.name}:${full.start}`, reason: full.reason } : null;
  }

  /**
   * Counts a run as its steps start, or its AI run: not when it is set off, or the changes that don't meet the conditions, and
   * the runs skipped for another reason, would use up the limit of those that do run. Only this column is written:
   * `updated_at` says when a person last changed the automation, and the failures in a row are counted from there. The counts
   * are not taken from the log, which keeps too few lines.
   */
  function countRun(a: AutomationRow) {
    const runCounts = Object.fromEntries(windowsOf(a).map(({ name, start, runs }) => [name, [start, runs + 1]]));
    db.update(automations).set({ runCounts }).where(eq(automations.id, a.id)).run();
  }

  /** Says once per window that runs are skipped, as many as they may be: the key is the window's. */
  function logLimit(a: AutomationRow, rowId: string | null, { key, reason }: { key: string; reason: AutomationSkipReason }, id: string) {
    const logged = db.insert(automationRuns).values({ id, automationId: a.id, rowId, key, status: "skipped", error: reason }).onConflictDoNothing().run();
    if (!logged.changes) return;
    written();
    prune(a.id);
  }

  // Failed runs in a row of each automation since it was last saved, and when the first of them was: counted as runs end, read
  // from the log after a start.
  const failures = new Map<string, { since: number; n: number; first: number }>();
  /** Whether a run went well: also one that had nothing to report and says nothing then. */
  const wentWell = (r: { status: string | null; error: string | null }) => r.status === "ok" || skipReason(r) === "nothing_to_say";

  /**
   * The failed runs in a row at the end of the log, since the automation was last saved or paused. Only runs that ended count:
   * those a stop cut off have no duration. Trials are left out, as when they end. Of the latest runs alone: between older
   * failures, the runs that went well are gone (prune).
   */
  function failuresLogged(a: AutomationRow): { n: number; first: number } | null {
    const paused = db
      .select({ at: automationNotices.createdAt })
      .from(automationNotices)
      .where(and(eq(automationNotices.automationId, a.id), eq(automationNotices.key, `paused:${a.id}`), eq(automationNotices.userId, a.createdBy)))
      .get();
    const ended = latestRuns(db, a.id, KEPT_RUNS).filter(
      (r) =>
        (wentWell(r) || r.status === "error") &&
        r.durationMs !== null &&
        !r.outcome?.trial &&
        (!a.updatedAt || r.createdAt >= a.updatedAt) &&
        (!paused || r.createdAt > paused.at),
    );
    const well = ended.findIndex(wentWell);
    const failed = well === -1 ? ended : ended.slice(0, well);
    return failed.length ? { n: failed.length, first: failed.at(-1)!.createdAt.getTime() } : null;
  }

  /**
   * Counts a run that went well or failed (a skip counts for nothing: no work to do, no forecast, too busy, the loop
   * guard; but one that had nothing to report went well; nor does a trial count, see end). The first failure after a good
   * run tells the author; too many in a row (PAUSE_AFTER) pause the automation, tell them and go into the activity log.
   * Counting starts again after each pause, and after each change to it. `lineId`: the run's line.
   */
  function afterRun(a: AutomationRow, lineId: string, error: string | null) {
    const since = a.updatedAt?.getTime() ?? 0;
    const now = Date.now();
    const none = { n: 0, first: now };
    if (!error) return void failures.set(a.id, { since, ...none });
    const known = failures.get(a.id);
    // In a row so far, this run included. After a start, the log tells (which holds this run too, unless the automation was
    // changed after it was set off).
    const { n, first } =
      known?.since === since ? { n: known.n + 1, first: known.n ? known.first : now } : (failuresLogged(a) ?? { n: 1, first: now });
    const enough = n >= PAUSE_AT_ONCE || (n >= PAUSE_AFTER && now - first >= PAUSE_TIME);
    failures.set(a.id, { since, ...(enough ? none : { n, first }) });
    if (n === 1) tellAuthor(a, `failed:${lineId}`, (l) => failedTitle(a, l), (l) => tIn(l, "automation.notice.failedBody", { error, count: PAUSE_AFTER }));
    if (enough) pause(a, error, n);
  }

  /** Turns off an automation that failed `count` times in a row (unless someone did already), and says so. */
  function pause(a: AutomationRow, error: string, count: number) {
    const paused = db
      .update(automations)
      .set({ enabled: false, pausedReason: "errors" })
      .where(and(eq(automations.id, a.id), eq(automations.enabled, true)))
      .returning()
      .get();
    if (!paused) return;
    app.log.warn({ automation: a.id }, "An automation failed too many times in a row and was paused");
    audit(db, null, { action: "automation.paused", actor: null, target: automationTarget(paused), details: { ...auditPlace(paused), reason: "errors" } });
    tellAuthor(
      paused,
      `paused:${paused.id}`,
      (l) => pausedTitle(paused, l),
      (l) => tIn(l, paused.databaseId ? "automation.notice.pausedBody" : "routine.notice.pausedBody", { error, count }),
    );
    // Its owner can't set it right any more: someone else has to know that it stopped. That it keeps to some spaces has no part in
    // this: they save it anew.
    withinSpaces(null, () => {
      if (paused.databaseId && !canRun(paused))
        track(
          withoutTokenScope(() => tellHolders(paused, paused.databaseId!)).catch((err) =>
            app.log.warn({ err, automation: a.id }, "Couldn't tell those who can take over a paused automation"),
          ),
        );
    });
  }

  /**
   * Turns off an automation whose trigger names a column that was deleted, or that became a type it can't wait for
   * (triggerFits): it would stay on and never go off again, without a line or a word. Its owner is told once, as it is off
   * from then on; the notice names no column, and the editor shows which one is missing.
   */
  function pauseForColumn(a: AutomationRow) {
    const paused = db
      .update(automations)
      .set({ enabled: false, pausedReason: "column" })
      .where(and(eq(automations.id, a.id), eq(automations.enabled, true)))
      .returning()
      .get();
    if (!paused) return;
    scans.delete(a.id);
    app.log.warn({ automation: a.id }, "An automation's trigger names a column that is gone or of another type: it was paused");
    audit(db, null, { action: "automation.paused", actor: null, target: automationTarget(paused), details: { ...auditPlace(paused), reason: "column" } });
    tellAuthor(paused, `paused:${paused.id}`, (l) => pausedTitle(paused, l), (l) => tIn(l, "routine.notice.pausedColumn"));
  }

  /** Whether an automation still has an owner who may run it. */
  function canRun(a: AutomationRow): boolean {
    try {
      authorOf(a);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Tells those with the full role on a paused automation's database, the owners of its space first, so that one of them
   * takes it over or, where nobody but its owner may change it, deletes it. The notice is about the database's page and names
   * the automation, which they find listed there; why it failed is its owner's to know.
   */
  async function tellHolders(a: AutomationRow, databaseId: string) {
    const chain = getChain(db, databaseId);
    if (!chain.length) return;
    const members = db
      .select({ id: effectiveWorkspaceMembers.userId, role: effectiveWorkspaceMembers.role })
      .from(effectiveWorkspaceMembers)
      .where(eq(effectiveWorkspaceMembers.workspaceId, chain[0]!.workspaceId))
      .all();
    const shared = db
      .select({ id: effectivePagePermissions.userId })
      .from(effectivePagePermissions)
      .where(
        and(
          eq(effectivePagePermissions.role, "full"),
          inArray(
            effectivePagePermissions.pageId,
            chain.map((page) => page.id),
          ),
        ),
      )
      .all();
    const people = new Set([...members.filter((m) => m.role === "owner"), ...members, ...shared].map(({ id }) => id));
    people.delete(a.createdBy);
    const advice: MessageKey = accessOf(a).edit === "editors" ? "routine.look.owner" : "routine.look.ownerOnly";
    let told = 0;
    for (const userId of people) {
      if (told >= HOLDERS_TOLD_MAX) return;
      if (getPageRole(db, userId, databaseId) !== "full" || toldLately(app, userId, Date.now()).length >= NOTIFY_PER_HOUR) continue;
      const sent = await addNotification(app, {
        userId,
        pageId: databaseId,
        key: `paused-owner:${a.id}`,
        kind: "system",
        title: (l) => pausedTitle(a, l),
        body: (l) => tIn(l, advice),
      });
      if (!sent) continue;
      countTold(app, userId, Date.now());
      told++;
    }
  }

  /**
   * Has the owner look at an automation whose latest runs were all skipped for the same outside reason (LOOKS), which they
   * would otherwise only find in its history. Said once, until a run goes well again.
   */
  function afterSkip(a: AutomationRow, reason: AutomationSkipReason) {
    const advice = LOOKS[reason];
    if (!advice) return;
    const latest = latestRuns(db, a.id, ROUTINE_LIMITS.looksAfterSkips, inArray(automationRuns.status, ["ok", "error", "skipped"]));
    const alike = (one: string | null) => one === reason || (UNREAD.includes(one) && UNREAD.includes(reason));
    if (latest.length < ROUTINE_LIMITS.looksAfterSkips || latest.some((r) => r.status !== "skipped" || !alike(r.error))) return;
    const key = `look:${a.id}`;
    const told = db
      .select({ at: automationNotices.createdAt })
      .from(automationNotices)
      .where(and(eq(automationNotices.automationId, a.id), eq(automationNotices.key, key), eq(automationNotices.userId, a.createdBy)))
      .get();
    const until = loggedAhead();
    const ran = (status: AutomationRunStatus) => and(eq(automationRuns.automationId, a.id), eq(automationRuns.status, status));
    const wellSince = (at: Date) =>
      db
        .select({ id: automationRuns.id })
        .from(automationRuns)
        .where(and(or(ran("ok"), and(ran("skipped"), eq(automationRuns.error, "nothing_to_say"))), gte(automationRuns.createdAt, at), lte(automationRuns.createdAt, until)))
        .get();
    // Said while the clock was ahead, what went well since can't be told by its time: once more, then.
    if (told && told.at <= until && !wellSince(told.at)) return;
    tellAuthor(a, key, (l) => lookTitle(a, l), (l) => tIn(l, advice));
  }

  const lookTitle = (a: AutomationRow, l: Locale) => tIn(l, "routine.look.title", { name: a.name || tIn(l, "routine.list.untitled") });

  const failedTitle = (a: AutomationRow, l: Locale) =>
    a.name ? tIn(l, "automation.notice.failed", { name: a.name }) : tIn(l, "automation.notice.failedUnnamed");

  const pausedTitle = (a: AutomationRow, l: Locale) =>
    a.name ? tIn(l, "automation.notice.paused", { name: a.name }) : tIn(l, "automation.notice.pausedUnnamed");

  /**
   * What the engine says of a run, in its author's language, as its steps' errors are: not in that of whoever's request
   * happens to set off the recovery after a restart.
   */
  function inAuthorsLanguage(automationId: string, key: MessageKey): string {
    const author = db
      .select({ locale: users.locale })
      .from(automations)
      .innerJoin(users, eq(users.id, automations.createdBy))
      .where(eq(automations.id, automationId))
      .get();
    return tIn(author && isLocale(author.locale) ? author.locale : DEFAULT_LOCALE, key);
  }

  /** What a run a stop cut off says. */
  const interrupted = (automationId: string) => inAuthorsLanguage(automationId, "automation.runInterrupted");

  /**
   * Writes onto a line that the last stop cut its run off, and tells the automation's owner, who would otherwise only find
   * it in the history: part of the steps may have happened, and nobody else can say which.
   */
  function cutOff(line: Pick<RunLine, "id" | "automationId">) {
    db.update(automationRuns)
      .set({ status: "error", error: interrupted(line.automationId) })
      .where(eq(automationRuns.id, line.id))
      .run();
    const a = db.select().from(automations).where(eq(automations.id, line.automationId)).get();
    if (!a) return;
    tellAuthor(a, `failed:${line.id}`, (l) => failedTitle(a, l), (l) => tIn(l, "automation.runInterrupted"));
  }

  /**
   * Tells an automation's author something about it, in their feed (and by push and e-mail), in their language. The entry
   * opens the automation's history, whether or not it has a database. `key`: "<what>:<id of the run or the automation>".
   */
  function tellAuthor(a: AutomationRow, key: string, title: (locale: Locale) => string, body: (locale: Locale) => string) {
    track(
      addRoutineNotice(app, { automationId: a.id, userId: a.createdBy, key, kind: "system", title, body }).catch((err) =>
        app.log.warn({ err, automation: a.id }, "Couldn't tell the author of an automation"),
      ),
    );
  }

  /**
   * Keeps an automation's latest runs, those that failed for some days more (KEPT_FAILURES), its dates' runs (so a date
   * doesn't go off again) for KEPT_DAYS, and for an hour the runs the loop guard counts: when many rows loop at once (a sync
   * that rewrites them all), the latest runs alone would hold too few of each row's for it to stop them. Runs still to come or
   * under way stay, and results that wait for an OK. A schedule's run stays for MISSED_BACK, as long as the check looks back
   * to its time: without its line, the time would run again, or pass for one that was missed.
   */
  function prune(automationId: string) {
    const now = Date.now();
    const latest = latestRuns(db, automationId, KEPT_RUNS).map((r) => r.id);
    const shown = [...latest, ...olderFailures(db, automationId, latest).map((r) => r.id)];
    db.delete(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, automationId),
          or(isNull(automationRuns.status), notInArray(automationRuns.status, [...PENDING])),
          or(
            lt(automationRuns.createdAt, new Date(now - KEPT_DAYS * DAY)),
            and(
              // Past those shown: runs without a key (a change, "Run now"), a schedule's times that no check looks back to
              // any more and the lines that say that a limit was reached.
              or(
                isNull(automationRuns.key),
                and(like(automationRuns.key, "schedule:%"), lt(automationRuns.createdAt, new Date(now - MISSED_BACK))),
                like(automationRuns.key, "limit:%"),
              ),
              shown.length ? notInArray(automationRuns.id, shown) : undefined,
              // But for those the loop guard counts (loops).
              or(
                isNull(automationRuns.rowId),
                isNull(automationRuns.status),
                notInArray(automationRuns.status, [...LOOP_COUNTED]),
                lt(automationRuns.createdAt, new Date(now - HOUR)),
              ),
            ),
          ),
        ),
      )
      .run();
  }

  let swept = 0;
  let expired = 0;
  /**
   * Once an hour, results that waited too long for an OK expire. Once a day, runs logged more than KEPT_DAYS ago go, also those
   * of automations that no longer run; and the runs the loop guard no longer needs, of automations that haven't run since.
   */
  function sweep() {
    const now = Date.now();
    if (now - expired >= HOUR) {
      expired = now;
      expireHolds(db);
    }
    if (now - swept < DAY) return;
    swept = now;
    db.delete(automationRuns)
      .where(
        and(lt(automationRuns.createdAt, new Date(now - KEPT_DAYS * DAY)), or(isNull(automationRuns.status), notInArray(automationRuns.status, [...PENDING]))),
      )
      .run();
    const crowded = db
      .select({ id: automationRuns.automationId })
      .from(automationRuns)
      .groupBy(automationRuns.automationId)
      .having(sql`count(*) > ${KEPT_RUNS}`)
      .all();
    for (const { id } of crowded) prune(id);
  }

  /**
   * Sets off a run without a key (a change to a row, "Run now"): logged "queued" at once, then run in its lane. When
   * the lane is full, it is logged as skipped instead (busy); past the automation's own limit, nothing starts (logLimit; those
   * set off together before it is reached find it when their turn comes). A trial says that on a line of its own: run again, the
   * one of all the runs skipped would be no trial. Resolves once it is done. `id`: the run's line in the log. `a`: as just
   * read, for its counts.
   */
  function setOff(a: AutomationRow, rowId: string | null, opts: RunOptions, id: string = randomUUID()): Promise<void> {
    recover();
    // A change to a row that has conditions to meet finds it at its turn: one that doesn't meet them wouldn't have run anyway.
    const limit = opts.quiet && readConditions(a.conditions)?.length !== 0 ? null : limitReached(a);
    if (limit && !opts.trial) {
      logLimit(a, rowId, limit, id);
      return Promise.resolve();
    }
    const lane = laneOf(a);
    // Known from its line alone after a restart, which must not turn a trial into a run like any other (optionsOf).
    const outcome: AutomationRunOutcome | null = opts.trial ? { trial: true } : null;
    const reason: AutomationSkipReason | null = limit?.reason ?? (full(lane) ? "busy" : null);
    if (reason) {
      db.insert(automationRuns).values({ id, automationId: a.id, rowId, status: "skipped", error: reason, outcome }).run();
      written();
      prune(a.id);
      return Promise.resolve();
    }
    db.insert(automationRuns).values({ id, automationId: a.id, rowId, status: "queued", outcome }).run();
    written();
    return enqueue(lane, id, a.id, rowId, opts, true);
  }

  /**
   * Sets off a run for a key (a date, a schedule's time) unless one was already: the key is claimed with the run's
   * line, written "queued", so that it runs once, even if two checks overlap or the server restarts. Deferred when its
   * lane is full: nothing is claimed, and the next minute check tries again. Limited past the automation's own limit: the
   * key isn't claimed either, so the run can still come once the window is over, if it isn't too late by then.
   * `until`: from when on it is too late (see due), for a run that is put off (tryLater).
   */
  function claim(a: AutomationRow, rowId: string | null, key: string, at: Date, until: Date): Promise<void> | "taken" | "deferred" | "limited" {
    const lane = laneOf(a);
    if (full(lane)) return "deferred";
    const limit = limitReached(a);
    if (limit) {
      // One that ran already is not held up by anything.
      const ran = db
        .select({ id: automationRuns.id })
        .from(automationRuns)
        .where(and(eq(automationRuns.automationId, a.id), eq(automationRuns.key, key)))
        .get();
      if (ran) return "taken";
      logLimit(a, rowId, limit, randomUUID());
      return "limited";
    }
    const id = randomUUID();
    const claimed = db
      .insert(automationRuns)
      .values({ id, automationId: a.id, rowId, key, status: "queued" })
      .onConflictDoNothing()
      .returning({ id: automationRuns.id })
      .get();
    if (!claimed) return "taken";
    written();
    return enqueue(lane, id, a.id, rowId, { at, until }, false);
  }

  /** Resolves once the runs are done, or after `wait` ms: a request answers with their changes when they are quick. */
  const waitFor = (runs: Promise<void>[], wait: number) => Promise.race([Promise.all(runs), new Promise((resolve) => setTimeout(resolve, wait).unref())]);

  const enabledFor = (databaseId: string) =>
    db
      .select()
      .from(automations)
      .where(and(eq(automations.databaseId, databaseId), eq(automations.enabled, true)))
      .all();

  /**
   * Whether a person column took the person a trigger names, by id or (typed by hand, or through the API) by name: they
   * weren't in the cell before, or the cell now holds just what was written, however many people that is.
   */
  function takesPerson(prop: DatabaseProperty, before: unknown, after: unknown, to: string): boolean {
    const wanted = to.trim().toLowerCase();
    const is = (text: string | undefined) => text?.trim().toLowerCase() === wanted;
    const had = Array.isArray(before) ? (before as string[]) : [];
    const has = Array.isArray(after) ? (after as string[]) : [];
    const names = peopleNames(db, has);
    return has.some((id) => !had.includes(id) && (is(id) || is(names.get(id)))) || is(cellText(prop, after, names)) || is(cellText(prop, after, new Map()));
  }

  /** The automations a change sets off: by trigger, and by where the change came from when the trigger says. */
  function matching(change: RowChange): AutomationRow[] {
    const list = enabledFor(change.databaseId);
    if (!list.length) return [];
    const properties = listProperties(db, change.databaseId);
    return list.filter((a) => {
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      if (!trigger.success) return false;
      const tr: AutomationTrigger = trigger.data;
      // A column it names went, or is of another type now: no change could set it off any more.
      if (!triggerFits(properties, tr)) {
        pauseForColumn(a);
        return false;
      }
      if (isRowTrigger(tr) && tr.from && !tr.from.includes(change.origin)) return false;
      if (tr.type === "row_added") return change.before === null;
      if (change.before === null) return false;
      const { before: old } = change;
      const changed = (id: string) => JSON.stringify(old[id] ?? null) !== JSON.stringify(change.after[id] ?? null);
      // The columns named, or any that a person fills in: the time of the last change alone would set it off every time.
      if (tr.type === "row_changed")
        return properties.some((p) => (tr.propertyIds.length ? tr.propertyIds.includes(p.id) : isFilledIn(p.type)) && changed(p.id));
      if (tr.type !== "property_changed" || !changed(tr.propertyId)) return false;
      const before = old[tr.propertyId] ?? null;
      const after = change.after[tr.propertyId] ?? null;
      if (tr.to === null) return true;
      const prop = properties.find((p) => p.id === tr.propertyId);
      if (!prop) return false;
      // An option named by its id: the cell takes it (a multi-select gains it). Renaming the option changes nothing.
      if (prop.config.options?.some((o) => o.id === tr.to)) {
        if (prop.type === "multi_select") return Array.isArray(after) && after.includes(tr.to) && !(Array.isArray(before) && before.includes(tr.to));
        if (prop.type === "select" || prop.type === "status") return after === tr.to;
      }
      if (PEOPLE_TYPES.includes(prop.type)) return takesPerson(prop, before, after, tr.to);
      // By the number, as "1234,5" is typed for what the cell holds as 1234.5.
      const number = targetNumber(prop.type, tr.to);
      if (number !== null) return after === number;
      return cellText(prop, after, new Map()).trim().toLowerCase() === tr.to.trim().toLowerCase();
    });
  }

  /**
   * Reports rows added or changed by someone (not by an automation), each on its own. Resolves when the automations they
   * set off are done, or after `wait` ms, once for all of them: the request answers with their changes when they are quick,
   * and doesn't hang otherwise. Their runs go before those of the minute check. Tells whether steps ran by then: other rows
   * may have changed too.
   */
  async function rowsChanged(changes: readonly RowChange[], wait = 2000): Promise<boolean> {
    const runs = changes.flatMap((change) => {
      // A notify step leaves out the person who made the change, only when they made it themselves in the app.
      const actor = changedByPerson(change);
      return matching(change).map((a) => ({ a, id: randomUUID(), rowId: change.rowId, opts: { actor, origin: change.origin, quiet: true } }));
    });
    if (!runs.length) return false;
    await waitFor(
      runs.map(({ a, id, rowId, opts }) => setOff(a, rowId, opts, id)),
      wait,
    );
    // Not when the conditions didn't hold (no line is left), nor while a run is still to come or waits for its AI step.
    return !!db
      .select({ id: automationRuns.id })
      .from(automationRuns)
      .where(
        and(
          sql`${automationRuns.id} IN (SELECT value FROM json_each(${JSON.stringify(runs.map(({ id }) => id))}))`,
          inArray(automationRuns.status, ["running", "ok", "error"]),
        ),
      )
      .get();
  }

  /** Reports one row added or changed, as rowsChanged does. */
  const rowChanged = (change: RowChange, wait = 2000) => rowsChanged([change], wait);

  /**
   * Reports rows moved to the trash by someone (not by an automation), each as it was (removedRows): "when a row is
   * removed" automations read it, and can't change it. Resolves when the automations they set off are done, or after
   * `wait` ms, as rowChanged does: once for all the rows, however many were removed at once.
   */
  async function rowsRemoved(removals: readonly RowRemoval[], wait = 2000) {
    const runs: Promise<void>[] = [];
    // Removed together, rows come from one database, the same way: its automations are read once.
    const lists = new Map<string, AutomationRow[]>();
    for (const removal of removals) {
      const key = `${removal.databaseId}:${removal.origin}`;
      let list = lists.get(key);
      if (!list) lists.set(key, (list = removalAutomations(db, removal.databaseId, removal.origin)));
      if (!list.length) continue;
      // As for a change: a notify step leaves out the person who removed the row, only when they did it in the app.
      const actor = changedByPerson(removal);
      for (const a of list) runs.push(setOff(a, removal.rowId, { actor, origin: removal.origin, quiet: true, removed: removal.row }));
    }
    if (runs.length) await waitFor(runs, wait);
  }

  /** Reports one row moved to the trash, as rowsRemoved does. */
  const rowRemoved = (removal: RowRemoval, wait = 2000) => rowsRemoved([removal], wait);

  /**
   * Sets off a run by hand (even while the automation is off) and gives the id of its line in the log. That is another
   * run's when it was left to one of the same row that waits its turn already (waitTurn), the one that says so when the
   * automation reached its limit (but for a trial, see setOff), and null when there is no line, the automation having been
   * deleted meanwhile.
   */
  async function byHand(a: AutomationRow, rowId: string | null, opts: RunOptions, wait: number): Promise<string | null> {
    const id = randomUUID();
    await waitFor([setOff(a, rowId, { ...opts, manual: true }, id)], wait);
    const lineOf = (which: SQL | undefined) => db.select({ id: automationRuns.id }).from(automationRuns).where(which).get();
    const now = db.select().from(automations).where(eq(automations.id, a.id)).get();
    const limit = now && !opts.trial && limitReached(now);
    const line = lineOf(eq(automationRuns.id, id)) ?? (limit && lineOf(and(eq(automationRuns.automationId, a.id), eq(automationRuns.key, limit.key))));
    if (line) return line.id;
    return [...turns].find(([, turn]) => sharesTurn(turn, a.id, rowId, opts.trial))?.[0] ?? null;
  }

  /**
   * "Run now": the steps of an automation without a row, once, without a key: one that only runs this way (`manual`), or a
   * scheduled one, whose own times are unchanged. See byHand.
   */
  const runNow = (a: AutomationRow, wait = 2000): Promise<string | null> => byHand(a, null, {}, wait);

  /**
   * "Try it once": a run that changes nothing by itself, of an automation that can be tried (canTry), which may be off. A
   * message goes to its owner alone; the result of a task waits for their OK. One about rows is tried on the row named, or on
   * one picked here. Gives the id of its line, as byHand does; null when there is no such row, and nothing was set off.
   */
  async function tryOut(a: AutomationRow, named: string | undefined, wait = 2000): Promise<{ id: string | null } | null> {
    const trigger = automationTriggerSchema.parse(a.trigger);
    const aboutRow = isRowTrigger(trigger) || trigger.type === "date_reached";
    const rowId = aboutRow && a.databaseId ? rowToTry(a.databaseId, trigger, zoneOf(a), named) : null;
    if (aboutRow && !rowId) return null;
    return { id: await byHand(a, rowId, { trial: true }, wait) };
  }

  /**
   * The row to try with: the one named, if it is a row of the database (whoever can read the database reads its rows). Else,
   * for a date, the row whose date comes next; without one, and for any other trigger, the row changed last.
   */
  function rowToTry(databaseId: string, trigger: AutomationTrigger, zone: string, named: string | undefined): string | null {
    if (named !== undefined) return getRowPage(db, databaseId, named)?.id ?? null;
    if (trigger.type === "date_reached") {
      const now = new Date();
      const today = zonedMinute(now, zone).slice(0, 10);
      const properties = listProperties(db, databaseId);
      const next = listRowPages(db, databaseId)
        .map((page) => ({ id: page.id, start: (toRow(page, properties).values[trigger.propertyId] as { start?: string } | null)?.start ?? "" }))
        .filter(({ start }) => start.slice(0, 10) >= today)
        .sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0))
        .find(({ start }) => {
          const at = dateTriggerTimes(start, trigger, zone)?.at;
          return !!at && at >= now;
        });
      if (next) return next.id;
    }
    const last = db.select({ id: pages.id }).from(pages).where(liveRows(databaseId)).orderBy(desc(pages.updatedAt), desc(pages.createdAt)).limit(1).get();
    return last?.id ?? null;
  }

  /**
   * "Run again": does a run of an automation that failed or was skipped once more, on the same row, as a run of its own; a
   * trial as a trial. Null when its row is gone, and nothing was set off. See byHand; and mayOpenLink for the row's link, for
   * which it needs the line's id.
   */
  async function runAgain(a: AutomationRow, line: Pick<RunLine, "rowId"> & Partial<Pick<RunLine, "id" | "outcome">>, wait = 2000): Promise<string | null> {
    const { rowId } = line;
    const trial = line.outcome?.trial === true;
    if (!rowId) return byHand(a, null, { trial }, wait);
    if (!a.databaseId) return null;
    const trigger = automationTriggerSchema.safeParse(a.trigger);
    const removed = trigger.success && trigger.data.type === "row_removed" ? rowAsItWas(a.databaseId, rowId) : null;
    if (!removed && !getRowPage(db, a.databaseId, rowId)) return null;
    return byHand(a, rowId, { ...(removed ? { removed } : {}), link: line.id ? linkGiven(a.id, line.id) : null, trial }, wait);
  }

  /** A row as it is now, in the trash or not: what a removed row's run reads when it runs after a restart. */
  function rowAsItWas(databaseId: string, rowId: string): DatabaseRow | null {
    const page = db
      .select({
        id: pages.id,
        title: pages.title,
        icon: pages.icon,
        props: pages.props,
        cover: pages.cover,
        coverPosition: pages.coverPosition,
        createdAt: pages.createdAt,
        updatedAt: pages.updatedAt,
        createdBy: pages.createdBy,
        updatedBy: pages.updatedBy,
        position: pages.position,
      })
      .from(pages)
      .where(and(eq(pages.id, rowId), rowOf(databaseId), eq(pages.kind, "row")))
      .get();
    return page ? toRow(page, listProperties(db, databaseId)) : null;
  }

  // Runs the last stop left queued, run from the first minute check on (the app is ready by then).
  let stale: RunLine[] | null = null;

  /**
   * Sets right what the last stop left in the run log, once, before this process logs a run. Runs it cut off while they
   * ran may have done part of their steps: they are logged as failed, and not run again; without a duration, they don't
   * count among failures in a row (failuresLogged), as a restart is no fault of theirs. Runs still queued had not
   * started: they run after all. Runs waiting for an AI run follow it: they go on when it has its result, end when it
   * ended without one or is gone, and keep waiting while it still works. Results that wait for an OK go on waiting.
   * The owner of a run that was cut off is told (cutOff).
   */
  function recover() {
    if (stale) return;
    const cut = db
      .select({ id: automationRuns.id, automationId: automationRuns.automationId })
      .from(automationRuns)
      .where(eq(automationRuns.status, "running"))
      .all();
    for (const line of cut) cutOff(line);
    const left = db
      .select()
      .from(automationRuns)
      .where(inArray(automationRuns.status, ["queued", "waiting"]))
      .orderBy(asc(automationRuns.createdAt))
      .all();
    stale = left.filter((line) => line.status === "queued");
    for (const line of left) {
      if (line.status !== "waiting") continue;
      const run = aiRunOf(line.automationId, line.id);
      if (!run) cutOff(line);
      else if (run.status === "done") stale.push(line);
      else if (!(AI_RUN_OPEN_STATUSES as readonly string[]).includes(run.status)) aiEnded(line, run);
    }
  }

  /**
   * What set a run apart, as far as its line tells after a restart: who made the change isn't kept (notices may tell
   * them), nor where it came from (mayOpenLink). Null when it was about a removed row that is gone for good.
   */
  function optionsOf(line: RunLine, a: AutomationRow): RunOptions | null {
    // Before all else: a trial goes on as one.
    if (line.outcome?.trial) return { manual: true, trial: true };
    if (line.key) return { at: line.createdAt };
    if (!line.rowId) return { manual: true };
    const trigger = automationTriggerSchema.safeParse(a.trigger);
    if (!a.databaseId || !trigger.success || trigger.data.type !== "row_removed") return { quiet: true };
    const removed = rowAsItWas(a.databaseId, line.rowId);
    return removed ? { quiet: true, removed } : null;
  }

  /**
   * A run the last stop left queued, set off again as it was; or one that waited for its AI run (`run`, which has its
   * result now), for the steps that are left.
   */
  function requeue(line: RunLine, run?: AiRunRecord): Promise<void> | null {
    const a = db.select().from(automations).where(eq(automations.id, line.automationId)).get();
    if (!a) return null;
    const opts = asked.get(line.id)?.opts ?? optionsOf(line, a);
    if (!opts) {
      db.delete(automationRuns).where(eq(automationRuns.id, line.id)).run();
      return null;
    }
    return enqueue(laneOf(a), line.id, a.id, line.rowId, run ? { at: line.createdAt, ...opts } : opts, !!run, { resume: run });
  }

  // The newest time a run was logged at: read once, then kept up to date (see clockBehind).
  let newest: number | null | undefined;
  // When the clock was first found behind, on the steady clock; null while it is trusted.
  let doubtSince: number | null = null;
  // The time of the last check, by a clock that was trusted; null before the first one.
  let checked: number | null = null;
  const written = () => {
    if (newest !== undefined) newest = Math.max(newest ?? 0, Date.now());
  };

  /**
   * Whether the process's clock is too far behind the newest run logged to be trusted (logged once each time). It isn't waited
   * for without end; whether it was the clock or the times logged that were wrong can't be told then.
   */
  function clockBehind(now: Date): boolean {
    if (newest === undefined)
      newest =
        db
          .select({ at: sql<number | null>`max(${automationRuns.createdAt})` })
          .from(automationRuns)
          .get()?.at ?? null;
    if (newest === null || now.getTime() >= newest - CLOCK_SLACK) {
      doubtSince = null;
      return false;
    }
    const steady = performance.now();
    if (doubtSince === null) {
      doubtSince = steady;
      app.log.warn(
        { now: now.toISOString(), newest: new Date(newest).toISOString() },
        "The clock is behind the last automation run: dates and schedules wait until it is right (30 minutes at most)",
      );
    }
    if (steady - doubtSince < CLOCK_DOUBT_MAX) return true;
    // What came and went meanwhile can't be told by a clock like this (noteMissed).
    checked = now.getTime();
    if (newest - now.getTime() > DAY) {
      // A board without a clock and without a network, most likely. Set back, the lines would all be swept away as too old once
      // the clock is right, and with them the keys that keep the dates of the last day from going off again.
      app.log.error(
        { now: now.toISOString(), newest: new Date(newest).toISOString() },
        "The clock is more than a day behind the last automation run: check the server's date. Automations go on by it, and the times logged stay",
      );
      newest = now.getTime();
      doubtSince = null;
      return false;
    }
    // The times logged are the wrong ones: without this, every start would wait half an hour again.
    db.update(automationRuns).set({ createdAt: now }).where(gt(automationRuns.createdAt, now)).run();
    app.log.warn(
      { now: now.toISOString(), newest: new Date(newest).toISOString() },
      "The clock stayed behind the last automation run for 30 minutes: automations go on, and the later times logged are set to now",
    );
    newest = now.getTime();
    doubtSince = null;
    return false;
  }

  /**
   * Whether a date trigger goes off now: once its time has come, never for a time from before `since` (no burst for
   * what is already due when it is set up), and not too late: within a day for the date itself, before the date for a
   * time ahead of it.
   */
  function due(times: { at: Date; fireAt: Date }, offset: DateOffset | undefined, now: Date, since: Date): boolean {
    if (times.fireAt > now || times.fireAt < since) return false;
    return offset?.n ? now <= times.at : now.getTime() - times.fireAt.getTime() <= TOO_LATE;
  }

  /**
   * Logs that a set time of an automation was missed for good, once: too late to make up for (TOO_LATE), a weekly or monthly
   * one would otherwise lose its turn without a trace. The line stands at that time, and nothing runs.
   */
  function noteMissed(a: AutomationRow, at: Date) {
    db.insert(automationRuns)
      .values({ id: randomUUID(), automationId: a.id, key: `schedule:${at.toISOString()}`, status: "skipped", error: "missed", createdAt: at })
      .onConflictDoNothing()
      .run();
  }

  // What the minute check last read of each date automation: valid until `until`, unless its rows or it changed (`sig`).
  const scans = new Map<string, { sig: string; at: number; until: number }>();

  /**
   * Sets off "date reached" automations whose date (or the time before it) arrived, and scheduled ones whose time came,
   * and returns their runs. A date automation's rows are read only when they or it changed since the last check, or
   * when a time it waits for came (or SCAN_MAX passed). On the process's own clock (`clock`), the check waits while
   * that clock is behind the runs logged.
   */
  function scan(now: Date, clock: boolean): Promise<void>[] {
    const runs: Promise<void>[] = [];
    recover();
    for (const line of stale!.splice(0)) {
      if (line.status === "queued" && line.key && now.getTime() - line.createdAt.getTime() > TOO_LATE) {
        // A date or a time from before a long stop: nothing ran, and whether it still sets anything off is the check's to say.
        db.delete(automationRuns).where(eq(automationRuns.id, line.id)).run();
        scans.delete(line.automationId);
        continue;
      }
      const queued = requeue(line, line.status === "waiting" ? aiRunOf(line.automationId, line.id) : undefined);
      if (queued) runs.push(queued);
    }
    if (clock && clockBehind(now)) return runs;
    sweep();
    const t = now.getTime();
    const resumed = checked === null || t - checked > CHECK_GAP;
    checked = t;
    const list = db.select().from(automations).where(eq(automations.enabled, true)).all();
    // Whether a database is in the trash, itself or with a page above it: asked once for each in a check.
    const trash = new Map<string, boolean>();
    const trashed = (databaseId: string) => {
      if (!trash.has(databaseId)) trash.set(databaseId, isTrashed(getChain(db, databaseId)));
      return trash.get(databaseId)!;
    };
    /** One automation's part of the check. */
    const check = (a: AutomationRow) => {
      // Like one that is off, while its database is in the trash: nothing is claimed, and nothing fails. Once the database is
      // back, its dates and times come by the rules below.
      if (a.databaseId && trashed(a.databaseId)) return;
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      if (!trigger.success) return;
      const tr = trigger.data;
      if (tr.type === "schedule") {
        // The last time it was due, unless long gone (the server was off) or from before the automation was made or, allowing
        // for the minute check, last changed or turned on: a time added in the evening doesn't make up for the morning. Of
        // several times missed only the last one runs.
        const since = (back: number) => new Date(Math.max(t - back, a.createdAt.getTime(), a.updatedAt ? a.updatedAt.getTime() - EDIT_GRACE : 0));
        const at = lastScheduledRun(tr, since(TOO_LATE), now);
        if (!at) {
          const gone = resumed ? lastScheduledRun(tr, since(MISSED_BACK), new Date(t - TOO_LATE)) : null;
          if (gone) noteMissed(a, gone);
          return;
        }
        const claimed = claim(a, null, `schedule:${at.toISOString()}`, now, new Date(at.getTime() + TOO_LATE));
        if (claimed instanceof Promise) runs.push(claimed);
        return;
      }
      // The others wait for a change to a row, or for someone who starts them ("manual"). A date is a row's: a personal
      // routine has none.
      const { databaseId } = a;
      if (tr.type !== "date_reached" || !databaseId) return;
      const properties = listProperties(db, databaseId);
      // Its column went, or holds no dates any more: there is nothing left to wait for.
      if (!triggerFits(properties, tr)) {
        pauseForColumn(a);
        return;
      }
      const zone = automationZone(a, tr);
      const rows = db
        .select({ n: count(), newest: sql<number | null>`max(${pages.updatedAt})` })
        .from(pages)
        .where(liveRows(databaseId))
        .get();
      const sig = JSON.stringify([rows?.n ?? 0, rows?.newest ?? null, a.createdAt.getTime(), a.updatedAt?.getTime() ?? null, zone, tr]);
      const memo = scans.get(a.id);
      if (memo && memo.sig === sig && t >= memo.at && t < memo.until) return;
      // On the date itself, as always: not for dates from before the automation was made. Ahead of it, not for times
      // from before it was made or (allowing for the minute check) last changed either: a new offset or column opens
      // no burst of windows that are already open.
      const since = tr.offset?.n && a.updatedAt ? new Date(Math.max(a.createdAt.getTime(), a.updatedAt.getTime() - EDIT_GRACE)) : a.createdAt;
      // Reading a start in a time zone costs more than comparing its day: only starts near the window are read.
      const near = dateTriggerWindow(tr, now);
      let until = t + SCAN_MAX;
      let limited = false;
      for (const page of listRowPages(db, databaseId)) {
        const value = toRow(page, properties).values[tr.propertyId] as { start?: string } | null;
        if (!value?.start) continue;
        const day = value.start.slice(0, 10);
        if (day < near.from || day > near.to) continue;
        const times = dateTriggerTimes(value.start, tr, zone);
        if (!times) continue;
        if (times.fireAt > now) {
          until = Math.min(until, times.fireAt.getTime());
          continue;
        }
        if (limited || !due(times, tr.offset, now, since)) continue;
        const tooLate = tr.offset?.n ? times.at : new Date(times.fireAt.getTime() + TOO_LATE);
        const claimed = claim(a, page.id, dateRunKey(page.id, value.start, tr.offset), now, tooLate);
        // Its lane is full: tried again at the next check.
        if (claimed === "deferred") until = t;
        else if (claimed === "limited") limited = true;
        else if (claimed !== "taken") runs.push(claimed);
      }
      scans.set(a.id, { sig, at: t, until });
    };
    for (const a of list) {
      // One that can't be checked (a schedule in a time zone this system doesn't know, say) must not hold up those after it.
      try {
        check(a);
      } catch (err) {
        app.log.warn({ err, automation: a.id }, "Couldn't check an automation");
      }
    }
    return runs;
  }

  /**
   * The minute check, at `now`; by default at the process's clock, which is then checked first. Resolves once the runs
   * it set off are done (the timer doesn't wait for them).
   */
  async function tick(now?: Date) {
    await Promise.all(scan(now ?? new Date(), !now));
  }

  const timer = setInterval(() => {
    try {
      scan(new Date(), true);
    } catch (err) {
      app.log.warn({ err }, "Couldn't check the automations");
    }
  }, 60_000);
  timer.unref();

  /** Resolves once the runs set off so far are done, and those they set off (for tests). */
  async function idle() {
    while (pending.size) await Promise.allSettled([...pending]);
  }

  /**
   * Stops the minute check and the lanes. Runs not started stay queued in the log for the next start; those under way
   * get a few seconds to end.
   */
  async function stop() {
    stopped = true;
    clearInterval(timer);
    unfollow?.();
    for (const { timer: turn } of turns.values()) clearTimeout(turn);
    turns.clear();
    for (const retry of retries.values()) clearTimeout(retry);
    retries.clear();
    for (const lane of [light, slow]) for (const job of [...lane.urgent.splice(0), ...lane.later.splice(0)]) job.done();
    await Promise.race([Promise.allSettled([...pending]), new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
  }

  return {
    rowChanged,
    rowsChanged,
    rowRemoved,
    rowsRemoved,
    runNow,
    runAgain,
    tryOut,
    follow,
    abandon,
    applyHold,
    dismissHolds: (automationId: string) => dismissHolds(db, automationId),
    tick,
    idle,
    stop,
  };
}

export type Automations = ReturnType<typeof createAutomations>;

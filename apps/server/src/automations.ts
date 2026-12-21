import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, like, lt, notInArray, or, sql } from "drizzle-orm";
import {
  atLeast,
  AUTOMATION_PAUSED_REASONS,
  AUTOMATION_RUN_STATUSES,
  AUTOMATION_SKIP_REASONS,
  automationTriggerSchema,
  buttonStepSchema,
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
  matchesNode,
  nextScheduledRun,
  readConditions,
  tIn,
  weatherHolds,
  zonedMinute,
  type Automation,
  type AutomationPausedReason,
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
import { automationRuns, automations, pages, users } from "./db/schema.js";
import { listProperties, getRowPage, listRowPages, toRow } from "./databases.js";
import { getPageRole } from "./permissions.js";
import { actingAs, cellText, runButton } from "./buttons.js";
import { INTERNAL_HEADER, INTERNAL_SECRET } from "./internal.js";
import { changedByPerson, type Origin } from "./origin.js";
import { getInstanceSettings } from "./settings.js";
import { addNotification } from "./notifications.js";
import { audit, automationTarget } from "./audit.js";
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
/** A date that arrived longer ago than this (the server was off) doesn't set anything off any more. */
const TOO_LATE = DAY;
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
/** After this many failed runs in a row, an automation is paused (turned off) and its author told. */
export const PAUSE_AFTER = 5;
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
/**
 * The minute check waits for the clock this long at most (on the process's own steady clock): past that, the times
 * logged were the wrong ones (written while the clock was ahead), and they are set back to the clock's time.
 */
const CLOCK_DOUBT_MAX = 30 * 60_000;
/** A run in these states is still to come or under way: never pruned, never counted as done. */
const PENDING: readonly string[] = ["queued", "running", "waiting"] satisfies AutomationRunStatus[];
/** The runs the loop guard counts (skips don't): kept for an hour, even past the latest ones, so that it can count them. */
const LOOP_COUNTED: readonly string[] = ["ok", "error", "running", "waiting"] satisfies AutomationRunStatus[];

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

/** How many of the latest runs the app shows; the API may ask for up to the number kept. */
export const SHOWN_RUNS = 5;

const STATUSES = new Set<string>(AUTOMATION_RUN_STATUSES);
const REASONS = new Set<string>(AUTOMATION_SKIP_REASONS);

/** A run's status as stored; runs from before the log held one are told apart by their error. */
function runStatus(r: { status: string | null; error: string | null }): AutomationRunStatus {
  return r.status && STATUSES.has(r.status) ? (r.status as AutomationRunStatus) : r.error ? "error" : "ok";
}

export function toAutomation(db: Db, a: AutomationRow, runLimit = SHOWN_RUNS): Automation {
  const runs = db
    .select()
    .from(automationRuns)
    .where(eq(automationRuns.automationId, a.id))
    .orderBy(desc(automationRuns.createdAt))
    .limit(Math.min(Math.max(runLimit, 1), KEPT_RUNS))
    .all();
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
  const author = db.select({ name: users.name }).from(users).where(eq(users.id, a.createdBy)).get();
  return {
    id: a.id,
    databaseId: a.databaseId,
    name: a.name,
    enabled: a.enabled,
    pausedReason: (AUTOMATION_PAUSED_REASONS as readonly string[]).includes(a.pausedReason ?? "") ? (a.pausedReason as AutomationPausedReason) : null,
    trigger: automationTriggerSchema.parse(a.trigger),
    conditions: readConditions(a.conditions) ?? [],
    timeZone: a.timeZone ?? null,
    steps: z.array(buttonStepSchema).parse(a.steps),
    createdBy: a.createdBy,
    createdByName: author?.name ?? "?",
    runs: runs.map((r) => {
      const status = runStatus(r);
      return {
        at: r.createdAt.toISOString(),
        rowId: r.rowId,
        rowTitle: (r.rowId && titles.get(r.rowId)) || "",
        // The error column also keeps a good run's note (e.g. people not notified, over the hourly limit) and why a
        // run was skipped.
        error: status === "error" ? r.error : null,
        note: status === "ok" ? r.error : null,
        reason: status === "skipped" ? (r.error && REASONS.has(r.error) ? (r.error as AutomationSkipReason) : "nothing") : null,
        status,
        durationMs: r.durationMs,
      };
    }),
  };
}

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
}

/** A run set off and waiting its turn (or under way) in a lane. */
interface Job {
  /** Its line in the run log, written "queued" when it was set off. */
  lineId: string;
  automationId: string;
  rowId: string | null;
  opts: RunOptions;
  /** Set off by a person, who may be waiting for it (a change, "Run now"): it goes before the minute check's runs. */
  urgent: boolean;
  /** Runs a function in the async context the job was set off in (a request's language), as runs always did. */
  enter: <R>(fn: () => R) => R;
  /** Tells those waiting for it that it is done (or won't run in this process). */
  done: () => void;
}

/**
 * One worker over the runs waiting: a person's first, then the minute check's. One lane runs the automations that call
 * out (a webhook, the forecast), which may take seconds each; the other everything else, so that people's edits never
 * wait behind a slow call or a catch-up batch.
 */
interface Lane {
  urgent: Job[];
  later: Job[];
  busy: boolean;
}

/** Whether the steps may run, with the variables the conditions offer them; or why not. */
type Verdict = { skip: null; vars: Record<string, string> } | { skip: "conditions" | "weather_unavailable" };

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
const liveRows = (databaseId: string) => and(eq(pages.parentId, databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));

/**
 * Runs database automations: on row changes the API reports, and every minute for dates reached and schedules. Each
 * run is logged at once as "queued", runs in its lane in the background ("running") and ends ok, failed, or skipped
 * with why. After a restart, runs still queued run after all; runs a stop cut off are logged as failed and not run
 * again, since part of their steps may have happened.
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
    if (rows.length && (!rowId || !rowMatches(a.databaseId, rowId, rows, author.id, zone, at, removed))) return { skip: "conditions" };
    let vars: Record<string, string> | null = null;
    for (const c of conditions) {
      if (c.type !== "weather") continue;
      if (!getInstanceSettings(db).weather) return { skip: "weather_unavailable" };
      let day: WeatherForecast["days"][number] | undefined;
      try {
        day = (await app.weather.forecast(c.place.latitude, c.place.longitude)).days[c.day];
      } catch {
        return { skip: "weather_unavailable" };
      }
      if (!day) return { skip: "weather_unavailable" };
      vars ??= weatherVars(c, day, author);
      if (!weatherHolds(c, day)) return { skip: "conditions" };
    }
    return { skip: null, vars: vars ?? {} };
  }

  /** The lane of an automation's runs: the slow one when a step or a condition calls out (a webhook, the forecast). */
  function laneOf(a: AutomationRow): Lane {
    const steps = Array.isArray(a.steps) ? (a.steps as { type?: unknown }[]) : [];
    const callsOut = steps.some((s) => s?.type === "webhook") || (readConditions(a.conditions) ?? []).some((c) => c.type === "weather");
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
  function enqueue(lane: Lane, lineId: string, automationId: string, rowId: string | null, opts: RunOptions, urgent: boolean): Promise<void> {
    // Stopping: it stays queued in the log and runs at the next start.
    if (stopped) return Promise.resolve();
    let done!: () => void;
    const finished = track(new Promise<void>((resolve) => (done = resolve)));
    (urgent ? lane.urgent : lane.later).push({ lineId, automationId, rowId, opts, urgent, enter: AsyncLocalStorage.snapshot(), done });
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
          await current.enter(() => execute(current));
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

  /** Runs an automation's steps on a row, or on none (on a schedule), and logs how it went on its line. */
  async function run(a: AutomationRow, rowId: string | null, lineId: string, opts: RunOptions) {
    let error: string | null = null;
    let note: string | null = null;
    let reason: AutomationSkipReason | null = null;
    const started = Date.now();
    try {
      const author = db.select().from(users).where(eq(users.id, a.createdBy)).get();
      if (!author || author.disabled) throw new Error("The person who set up this automation no longer has an account.");
      if (!atLeast(getPageRole(db, author.id, a.databaseId), "editor")) throw new Error(`${author.name} can no longer edit this database.`);
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      const zone = automationZone(a, trigger.success ? trigger.data : null);
      const at = opts.at ?? new Date();
      const verdict = await checkConditions(a, rowId, author, zone, at, opts.removed);
      if (verdict.skip) {
        // A change that doesn't meet them leaves no trace; a date, a schedule or "Run now" says why nothing ran.
        if (verdict.skip === "conditions" && opts.quiet) {
          db.delete(automationRuns).where(eq(automationRuns.id, lineId)).run();
          return;
        }
        reason = verdict.skip;
      } else if (rowId && loops(a.id, rowId)) reason = "loop_guard";
      else {
        // What it changes sets nothing off (the automation header), so the origin its calls carry is never read.
        const runner = actingAs(author, author.locale);
        runner.anonymous = false;
        runner.headers[AUTOMATION_HEADER] = "1";
        const steps = z
          .array(buttonStepSchema)
          .parse(a.steps)
          .filter((s: ButtonStep) => s.type !== "open");
        // Nothing left to run (only links to open): logged as skipped, not as a success.
        if (!steps.length) reason = "nothing";
        else {
          db.update(automationRuns).set({ status: "running" }).where(eq(automationRuns.id, lineId)).run();
          // A removed row is in the trash: its notices lead to the database.
          const pageId = rowId && !opts.removed ? rowId : a.databaseId;
          const result = await runButton(
            app,
            runner,
            {
              config: { label: a.name, color: "default", steps, form: null },
              pageId,
              row: rowId ? { databaseId: a.databaseId, id: rowId, ...(opts.removed ? { removed: opts.removed } : {}) } : null,
              // Notices about removed rows all lead to the database: named by the row too, each keeps its own entry in
              // the feed instead of replacing the one about the row removed before.
              source: opts.removed && rowId ? `automation:${a.id}:${rowId}` : `automation:${a.id}`,
              actor: opts.actor ?? null,
              vars: verdict.vars,
            },
            { source: { kind: "block", pageId, blockId: "" }, form: {}, now: zonedMinute(at, zone) },
          );
          note = result.notes?.join(" ") || null;
        }
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      app.log.warn({ err, automation: a.id }, "An automation failed");
    }
    // A stop during the run refused its calls: cut off, as after a restart (no fault of its own, and no duration).
    const cut = !!error && stopped;
    const status: AutomationRunStatus = error ? "error" : reason ? "skipped" : "ok";
    // The error column holds the error, else why it was skipped, else a good run's note.
    const logged = db
      .update(automationRuns)
      .set(cut ? { status, error: interrupted(a.id), durationMs: null } : { status, error: error ?? reason ?? note, durationMs: Date.now() - started })
      .where(eq(automationRuns.id, lineId))
      .run();
    // Not when its line went with the automation, deleted meanwhile.
    if (!logged.changes) return;
    if (status !== "skipped" && !cut) afterRun(a, error);
    prune(a.id);
  }

  /** Whether this automation ran LOOP_RUNS times on this row in the past hour already. */
  function loops(automationId: string, rowId: string): boolean {
    const ran = db
      .select({ n: count() })
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, automationId),
          eq(automationRuns.rowId, rowId),
          gte(automationRuns.createdAt, new Date(Date.now() - HOUR)),
          inArray(automationRuns.status, [...LOOP_COUNTED]),
        ),
      )
      .get();
    return (ran?.n ?? 0) >= LOOP_RUNS;
  }

  // Failed runs in a row of each automation since it was last saved, counted as runs end; read from the log after a start.
  const failures = new Map<string, { since: number; n: number }>();

  /**
   * The failed runs in a row at the end of the log, since the automation was last saved. Only runs that ended count:
   * those a stop cut off have no duration.
   */
  function failuresLogged(a: AutomationRow): number {
    const ended = db
      .select({ status: automationRuns.status })
      .from(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, a.id),
          inArray(automationRuns.status, ["ok", "error"]),
          isNotNull(automationRuns.durationMs),
          ...(a.updatedAt ? [gte(automationRuns.createdAt, a.updatedAt)] : []),
        ),
      )
      .orderBy(desc(automationRuns.createdAt), desc(sql`rowid`))
      .limit(KEPT_RUNS)
      .all();
    const n = ended.findIndex((r) => r.status !== "error");
    return n === -1 ? ended.length : n;
  }

  /**
   * Counts a run that went well or failed (a skip counts for nothing: no work to do, no forecast, too busy, the loop
   * guard). The first failure after a good run tells the author; the PAUSE_AFTER-th in a row pauses the automation,
   * tells them and goes into the activity log. Counting starts again after each pause, and after each change to it.
   */
  function afterRun(a: AutomationRow, error: string | null) {
    const since = a.updatedAt?.getTime() ?? 0;
    const known = failures.get(a.id);
    // In a row so far, this run included. After a start, the log tells, but for failures before a pause they caused (the
    // log holds this run too, unless the automation was changed after it was set off).
    let n = 0;
    if (known && known.since === since) n = error ? known.n + 1 : 0;
    else if (error) {
      const logged = failuresLogged(a);
      n = logged % PAUSE_AFTER || (logged ? PAUSE_AFTER : 1);
    }
    failures.set(a.id, { since, n: n % PAUSE_AFTER });
    if (!error) return;
    if (n === 1)
      tellAuthor(
        a,
        "automation-failed",
        (l) => (a.name ? tIn(l, "automation.notice.failed", { name: a.name }) : tIn(l, "automation.notice.failedUnnamed")),
        (l) => tIn(l, "automation.notice.failedBody", { error, count: PAUSE_AFTER }),
      );
    if (n >= PAUSE_AFTER) pause(a, error);
  }

  /** Turns off an automation that failed PAUSE_AFTER times in a row (unless someone did already), and says so. */
  function pause(a: AutomationRow, error: string) {
    const paused = db
      .update(automations)
      .set({ enabled: false, pausedReason: "errors" })
      .where(and(eq(automations.id, a.id), eq(automations.enabled, true)))
      .returning()
      .get();
    if (!paused) return;
    app.log.warn({ automation: a.id }, "An automation failed too many times in a row and was paused");
    audit(db, null, { action: "automation.paused", actor: null, target: automationTarget(paused), details: { database: paused.databaseId } });
    tellAuthor(
      paused,
      "auto-paused",
      (l) => (paused.name ? tIn(l, "automation.notice.paused", { name: paused.name }) : tIn(l, "automation.notice.pausedUnnamed")),
      (l) => tIn(l, "automation.notice.pausedBody", { error, count: PAUSE_AFTER }),
    );
  }

  /**
   * What a run a stop cut off says, in its author's language, as its steps' errors are: not in that of whoever's request
   * happens to set off the recovery after a restart.
   */
  function interrupted(automationId: string): string {
    const author = db
      .select({ locale: users.locale })
      .from(automations)
      .innerJoin(users, eq(users.id, automations.createdBy))
      .where(eq(automations.id, automationId))
      .get();
    return tIn(author && isLocale(author.locale) ? author.locale : DEFAULT_LOCALE, "automation.runInterrupted");
  }

  /** Tells an automation's author something about it, in their feed (and by push and e-mail), in their language. */
  function tellAuthor(a: AutomationRow, source: string, title: (locale: Locale) => string, body: (locale: Locale) => string) {
    track(
      addNotification(app, { userId: a.createdBy, pageId: a.databaseId, key: `${source}:${a.id}`, kind: "system", title, body }).catch((err) =>
        app.log.warn({ err, automation: a.id }, "Couldn't tell the author of an automation"),
      ),
    );
  }

  /**
   * Keeps an automation's latest runs, its dates' runs (so a date doesn't go off again) for KEPT_DAYS, and for an hour
   * the runs the loop guard counts: when many rows loop at once (a sync that rewrites them all), the latest runs alone
   * would hold too few of each row's for it to stop them. Runs still to come or under way stay.
   */
  function prune(automationId: string) {
    const now = Date.now();
    const latest = db
      .select({ id: automationRuns.id })
      .from(automationRuns)
      .where(eq(automationRuns.automationId, automationId))
      .orderBy(desc(automationRuns.createdAt))
      .limit(KEPT_RUNS)
      .all()
      .map((r) => r.id);
    db.delete(automationRuns)
      .where(
        and(
          eq(automationRuns.automationId, automationId),
          or(isNull(automationRuns.status), notInArray(automationRuns.status, [...PENDING])),
          or(
            lt(automationRuns.createdAt, new Date(now - KEPT_DAYS * DAY)),
            and(
              // Past the latest: runs without a key (a change, "Run now") and a schedule's past times.
              or(isNull(automationRuns.key), like(automationRuns.key, "schedule:%")),
              latest.length ? notInArray(automationRuns.id, latest) : undefined,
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
  /**
   * Once a day, runs logged more than KEPT_DAYS ago go, also those of automations that no longer run; and the runs the
   * loop guard no longer needs, of automations that haven't run since.
   */
  function sweep() {
    const now = Date.now();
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
   * the lane is full, it is logged as skipped instead (busy). Resolves once it is done.
   */
  function setOff(a: AutomationRow, rowId: string | null, opts: RunOptions): Promise<void> {
    recover();
    const lane = laneOf(a);
    const id = randomUUID();
    if (full(lane)) {
      db.insert(automationRuns).values({ id, automationId: a.id, rowId, status: "skipped", error: "busy" }).run();
      written();
      prune(a.id);
      return Promise.resolve();
    }
    db.insert(automationRuns).values({ id, automationId: a.id, rowId, status: "queued" }).run();
    written();
    return enqueue(lane, id, a.id, rowId, opts, true);
  }

  /**
   * Sets off a run for a key (a date, a schedule's time) unless one was already: the key is claimed with the run's
   * line, written "queued", so that it runs once, even if two checks overlap or the server restarts. Deferred when its
   * lane is full: nothing is claimed, and the next minute check tries again.
   */
  function claim(a: AutomationRow, rowId: string | null, key: string, at: Date): Promise<void> | "taken" | "deferred" {
    const lane = laneOf(a);
    if (full(lane)) return "deferred";
    const id = randomUUID();
    const claimed = db
      .insert(automationRuns)
      .values({ id, automationId: a.id, rowId, key, status: "queued" })
      .onConflictDoNothing()
      .returning({ id: automationRuns.id })
      .get();
    if (!claimed) return "taken";
    written();
    return enqueue(lane, id, a.id, rowId, { at }, false);
  }

  /** Resolves once the runs are done, or after `wait` ms: a request answers with their changes when they are quick. */
  const waitFor = (runs: Promise<void>[], wait: number) => Promise.race([Promise.all(runs), new Promise((resolve) => setTimeout(resolve, wait).unref())]);

  const enabledFor = (databaseId: string) =>
    db
      .select()
      .from(automations)
      .where(and(eq(automations.databaseId, databaseId), eq(automations.enabled, true)))
      .all();

  /** The automations a change sets off: by trigger, and by where the change came from when the trigger says. */
  function matching(change: RowChange): AutomationRow[] {
    const list = enabledFor(change.databaseId);
    if (!list.length) return [];
    const properties = listProperties(db, change.databaseId);
    return list.filter((a) => {
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      if (!trigger.success) return false;
      const tr: AutomationTrigger = trigger.data;
      if (isRowTrigger(tr) && tr.from && !tr.from.includes(change.origin)) return false;
      if (tr.type === "row_added") return change.before === null;
      if (tr.type !== "property_changed" || change.before === null) return false;
      const before = change.before[tr.propertyId] ?? null;
      const after = change.after[tr.propertyId] ?? null;
      if (JSON.stringify(before) === JSON.stringify(after)) return false;
      if (tr.to === null) return true;
      const prop = properties.find((p) => p.id === tr.propertyId);
      if (!prop) return false;
      // An option named by its id: the cell takes it (a multi-select gains it). Renaming the option changes nothing.
      if (prop.config.options?.some((o) => o.id === tr.to)) {
        if (prop.type === "multi_select") return Array.isArray(after) && after.includes(tr.to) && !(Array.isArray(before) && before.includes(tr.to));
        if (prop.type === "select" || prop.type === "status") return after === tr.to;
      }
      return cellText(prop, after, new Map()).trim().toLowerCase() === tr.to.trim().toLowerCase();
    });
  }

  /**
   * Reports a row added or changed by someone (not by an automation). Resolves when the automations it set off are
   * done, or after `wait` ms: the request answers with their changes when they are quick, and doesn't hang otherwise.
   * Its runs go before those of the minute check.
   */
  async function rowChanged(change: RowChange, wait = 2000) {
    const list = matching(change);
    if (!list.length) return;
    // A notify step leaves out the person who made the change, only when they made it themselves in the app.
    const actor = changedByPerson(change);
    await waitFor(
      list.map((a) => setOff(a, change.rowId, { actor, quiet: true })),
      wait,
    );
  }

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
      for (const a of list) runs.push(setOff(a, removal.rowId, { actor, quiet: true, removed: removal.row }));
    }
    if (runs.length) await waitFor(runs, wait);
  }

  /** Reports one row moved to the trash, as rowsRemoved does. */
  const rowRemoved = (removal: RowRemoval, wait = 2000) => rowsRemoved([removal], wait);

  /** "Run now": a scheduled automation's steps, once, without a key (the schedule's own runs are unchanged), even while off. */
  async function runNow(a: AutomationRow, wait = 2000) {
    await waitFor([setOff(a, null, { manual: true })], wait);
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
      .where(and(eq(pages.id, rowId), eq(pages.parentId, databaseId), eq(pages.kind, "row")))
      .get();
    return page ? toRow(page, listProperties(db, databaseId)) : null;
  }

  // Runs the last stop left queued, run from the first minute check on (the app is ready by then).
  let stale: RunLine[] | null = null;

  /**
   * Sets right what the last stop left in the run log, once, before this process logs a run. Runs it cut off while they
   * ran may have done part of their steps: they are logged as failed, and not run again; without a duration, they don't
   * count among failures in a row (failuresLogged), as a restart is no fault of theirs. Runs still queued had not
   * started: they run after all. Runs waiting on work done apart keep waiting for it.
   */
  function recover() {
    if (stale) return;
    const cut = db
      .select({ id: automationRuns.id, automationId: automationRuns.automationId })
      .from(automationRuns)
      .where(eq(automationRuns.status, "running"))
      .all();
    for (const line of cut)
      db.update(automationRuns)
        .set({ status: "error", error: interrupted(line.automationId) })
        .where(eq(automationRuns.id, line.id))
        .run();
    stale = db.select().from(automationRuns).where(eq(automationRuns.status, "queued")).orderBy(asc(automationRuns.createdAt)).all();
  }

  /** A run the last stop left queued, set off again as it was, but for who made the change (not kept: notices may tell them). */
  function requeue(line: RunLine): Promise<void> | null {
    const a = db.select().from(automations).where(eq(automations.id, line.automationId)).get();
    if (!a) return null;
    let opts: RunOptions;
    if (line.key) opts = { at: line.createdAt };
    else if (!line.rowId) opts = { manual: true };
    else {
      opts = { quiet: true };
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      if (trigger.success && trigger.data.type === "row_removed") {
        const row = rowAsItWas(a.databaseId, line.rowId);
        if (!row) {
          db.delete(automationRuns).where(eq(automationRuns.id, line.id)).run();
          return null;
        }
        opts.removed = row;
      }
    }
    return enqueue(laneOf(a), line.id, a.id, line.rowId, opts, false);
  }

  // The newest time a run was logged at: read once, then kept up to date (see clockBehind).
  let newest: number | null | undefined;
  // When the clock was first found behind, on the steady clock; null while it is trusted.
  let doubtSince: number | null = null;
  const written = () => {
    if (newest !== undefined) newest = Math.max(newest ?? 0, Date.now());
  };

  /** Whether the process's clock is too far behind the newest run logged to be trusted (logged once each time). */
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
      const queued = requeue(line);
      if (queued) runs.push(queued);
    }
    if (clock && clockBehind(now)) return runs;
    sweep();
    const t = now.getTime();
    const list = db.select().from(automations).where(eq(automations.enabled, true)).all();
    for (const a of list) {
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      if (!trigger.success) continue;
      const tr = trigger.data;
      if (tr.type === "schedule") {
        // The last time it was due, unless before the automation existed or long gone (the server was off).
        const since = new Date(Math.max(t - TOO_LATE, a.createdAt.getTime()));
        const at = nextScheduledRun(tr, new Date(since.getTime() - 1));
        if (!at || at > now) continue;
        const claimed = claim(a, null, `schedule:${at.toISOString()}`, now);
        if (claimed instanceof Promise) runs.push(claimed);
        continue;
      }
      if (tr.type !== "date_reached") continue;
      const properties = listProperties(db, a.databaseId);
      if (!properties.some((p) => p.id === tr.propertyId && p.type === "date")) {
        scans.delete(a.id);
        continue;
      }
      const zone = automationZone(a, tr);
      const rows = db
        .select({ n: count(), newest: sql<number | null>`max(${pages.updatedAt})` })
        .from(pages)
        .where(liveRows(a.databaseId))
        .get();
      const sig = JSON.stringify([rows?.n ?? 0, rows?.newest ?? null, a.createdAt.getTime(), a.updatedAt?.getTime() ?? null, zone, tr]);
      const memo = scans.get(a.id);
      if (memo && memo.sig === sig && t >= memo.at && t < memo.until) continue;
      // On the date itself, as always: not for dates from before the automation was made. Ahead of it, not for times
      // from before it was made or (allowing for the minute check) last changed either: a new offset or column opens
      // no burst of windows that are already open.
      const since = tr.offset?.n && a.updatedAt ? new Date(Math.max(a.createdAt.getTime(), a.updatedAt.getTime() - EDIT_GRACE)) : a.createdAt;
      // Reading a start in a time zone costs more than comparing its day: only starts near the window are read.
      const near = dateTriggerWindow(tr, now);
      let until = t + SCAN_MAX;
      for (const page of listRowPages(db, a.databaseId)) {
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
        if (!due(times, tr.offset, now, since)) continue;
        const claimed = claim(a, page.id, dateRunKey(page.id, value.start, tr.offset), now);
        // Its lane is full: tried again at the next check.
        if (claimed === "deferred") until = t;
        else if (claimed !== "taken") runs.push(claimed);
      }
      scans.set(a.id, { sig, at: t, until });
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
    for (const lane of [light, slow]) for (const job of [...lane.urgent.splice(0), ...lane.later.splice(0)]) job.done();
    await Promise.race([Promise.allSettled([...pending]), new Promise((resolve) => setTimeout(resolve, 5000).unref())]);
  }

  return { rowChanged, rowRemoved, rowsRemoved, runNow, tick, idle, stop };
}

export type Automations = ReturnType<typeof createAutomations>;

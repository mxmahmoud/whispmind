import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, desc, eq, inArray } from "drizzle-orm";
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
  type DatabaseProperty,
  type DatabaseRow,
  type DateOffset,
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
import type { UserRow } from "./users.js";

/** Marks the API calls automations make: what they change doesn't set off automations again. */
export const AUTOMATION_HEADER = "x-whispmind-automation";

/** Whether a request comes from an automation's steps. */
export function fromAutomation(req: FastifyRequest): boolean {
  return req.headers[AUTOMATION_HEADER] === "1" && req.headers[INTERNAL_HEADER] === INTERNAL_SECRET;
}

const KEPT_RUNS = 20;
/** A date that arrived longer ago than this (the server was off) doesn't set anything off any more. */
const TOO_LATE = 24 * 3600_000;
/**
 * A time this long before an automation was changed still sets it off: the minute check may not have read it yet, and
 * renaming an automation must not swallow it.
 */
const EDIT_GRACE = 10 * 60_000;

type AutomationRow = typeof automations.$inferSelect;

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

/**
 * Runs database automations: on row changes the API reports, and every minute for dates reached. Steps run one
 * automation after the other, in the background, and each run is logged with its error if a step failed.
 */
export function createAutomations(app: FastifyInstance) {
  const { db } = app;
  let queue: Promise<void> = Promise.resolve();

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

  /** Runs an automation's steps on a row, or on none (on a schedule). `key` makes it run once for that key. */
  async function run(a: AutomationRow, rowId: string | null, key: string | null = null, opts: RunOptions = {}) {
    const runId = randomUUID();
    if (key) {
      // Claimed first: a date sets an automation off only once, even if two checks overlap.
      const claimed = db.insert(automationRuns).values({ id: runId, automationId: a.id, rowId, key }).onConflictDoNothing().returning().get();
      if (!claimed) return;
    }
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
        if (verdict.skip === "conditions" && !key && opts.quiet) return;
        reason = verdict.skip;
      } else {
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
          // A removed row is in the trash: its notices lead to the database.
          const pageId = rowId && !opts.removed ? rowId : a.databaseId;
          const result = await runButton(
            app,
            runner,
            {
              config: { label: a.name, color: "default", steps, form: null },
              pageId,
              row: rowId ? { databaseId: a.databaseId, id: rowId, ...(opts.removed ? { removed: opts.removed } : {}) } : null,
              source: `automation:${a.id}`,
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
    // The error column holds the error, else why it was skipped, else a good run's note.
    const log = { error: error ?? reason ?? note, durationMs: Date.now() - started, status: error ? "error" : reason ? "skipped" : "ok" };
    if (key) db.update(automationRuns).set(log).where(eq(automationRuns.id, runId)).run();
    else
      db.insert(automationRuns)
        .values({ id: runId, automationId: a.id, rowId, ...log })
        .run();
    // Only the latest runs are kept (dates reached stay, so they don't go off again; a schedule only needs its last one).
    const old = db
      .select({ id: automationRuns.id, key: automationRuns.key })
      .from(automationRuns)
      .where(eq(automationRuns.automationId, a.id))
      .orderBy(desc(automationRuns.createdAt))
      .all()
      .slice(KEPT_RUNS)
      .filter((r) => !r.key || r.key.startsWith("schedule:"));
    if (old.length)
      db.delete(automationRuns)
        .where(
          inArray(
            automationRuns.id,
            old.map((r) => r.id),
          ),
        )
        .run();
  }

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
   */
  async function rowChanged(change: RowChange, wait = 2000) {
    const list = matching(change);
    if (!list.length) return;
    // A notify step leaves out the person who made the change, only when they made it themselves in the app.
    const actor = changedByPerson(change);
    const done = (queue = queue.then(async () => {
      for (const a of list) await run(a, change.rowId, null, { actor, quiet: true });
    }));
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, wait).unref())]);
  }

  /**
   * Reports a row moved to the trash by someone (not by an automation), with the row as it was: "when a row is
   * removed" automations read it, and can't change it. Resolves as rowChanged does.
   */
  async function rowRemoved(removal: RowRemoval, wait = 2000) {
    const list = enabledFor(removal.databaseId).filter((a) => {
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      return trigger.success && trigger.data.type === "row_removed" && (!trigger.data.from || trigger.data.from.includes(removal.origin));
    });
    if (!list.length) return;
    const actor = changedByPerson(removal);
    const done = (queue = queue.then(async () => {
      for (const a of list) await run(a, removal.rowId, null, { actor, quiet: true, removed: removal.row });
    }));
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, wait).unref())]);
  }

  /** "Run now": a scheduled automation's steps, once, without a key (the schedule's own runs are unchanged). */
  async function runNow(a: AutomationRow, wait = 2000) {
    const done = (queue = queue.then(() => run(a, null, null, { at: new Date() })));
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, wait).unref())]);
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

  /** Sets off "date reached" automations whose date (or the time before it) arrived, and scheduled ones whose time came. */
  async function tick(now = new Date()) {
    const list = db.select().from(automations).where(eq(automations.enabled, true)).all();
    for (const a of list) {
      const trigger = automationTriggerSchema.safeParse(a.trigger);
      if (!trigger.success) continue;
      const tr = trigger.data;
      if (tr.type === "schedule") {
        // The last time it was due, unless before the automation existed or long gone (the server was off).
        const since = new Date(Math.max(now.getTime() - TOO_LATE, a.createdAt.getTime()));
        const at = nextScheduledRun(tr, new Date(since.getTime() - 1));
        if (at && at <= now) await run(a, null, `schedule:${at.toISOString()}`, { at: now });
        continue;
      }
      if (tr.type !== "date_reached") continue;
      const properties = listProperties(db, a.databaseId);
      if (!properties.some((p) => p.id === tr.propertyId && p.type === "date")) continue;
      const zone = automationZone(a, tr);
      // On the date itself, as always: not for dates from before the automation was made. Ahead of it, not for times
      // from before it was made or (allowing for the minute check) last changed either: a new offset or column opens
      // no burst of windows that are already open.
      const since = tr.offset?.n && a.updatedAt ? new Date(Math.max(a.createdAt.getTime(), a.updatedAt.getTime() - EDIT_GRACE)) : a.createdAt;
      // Reading a start in a time zone costs more than comparing its day: only starts near the window are read.
      const near = dateTriggerWindow(tr, now);
      for (const page of listRowPages(db, a.databaseId)) {
        const value = toRow(page, properties).values[tr.propertyId] as { start?: string } | null;
        if (!value?.start) continue;
        const day = value.start.slice(0, 10);
        if (day < near.from || day > near.to) continue;
        const times = dateTriggerTimes(value.start, tr, zone);
        if (!times || !due(times, tr.offset, now, since)) continue;
        await run(a, page.id, dateRunKey(page.id, value.start, tr.offset), { at: now });
      }
    }
  }

  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void tick()
      .catch((err) => app.log.warn({ err }, "Couldn't check the automations"))
      .finally(() => (running = false));
  }, 60_000);
  timer.unref();

  return {
    rowChanged,
    rowRemoved,
    runNow,
    tick,
    /** Resolves once the runs set off so far are done (for tests). */
    idle: () => queue,
    stop: () => clearInterval(timer),
  };
}

export type Automations = ReturnType<typeof createAutomations>;

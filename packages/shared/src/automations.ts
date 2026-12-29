import { z } from "zod";
import { buttonStepSchema } from "./buttons.js";
import { dayIn, nextOccurrence, recurrenceInput, zonedInstant, type RecurrenceRule } from "./recurrence.js";
import type { PropertyType } from "./databases.js";
import { readTypedNumber } from "./typedNumber.js";
import { filterGroupLeaves, filterGroupSchema, isRelationIdentityOperator } from "./views.js";

/**
 * Database automations: when something happens to a row, run steps, the same steps as buttons, on that row
 * ({{row.<column>}} and "change the current row" refer to it). They run as the person who set them up, and what they
 * change doesn't set off other automations.
 */

/**
 * Where a change to a row came from: a person in the app, a form's answer (a public form or a form button), an
 * integration (a plugin, such as a calendar sync), an agent or a script (an API token), or a schedule (recurring
 * templates).
 */
export const CHANGE_ORIGINS = ["person", "form", "integration", "agent", "schedule"] as const;
export type ChangeOrigin = (typeof CHANGE_ORIGINS)[number];

/** Row triggers may only count changes from some origins; absent, they count all. */
const fromOrigins = z.array(z.enum(CHANGE_ORIGINS)).min(1).max(CHANGE_ORIGINS.length).optional();

/** "N minutes, hours, days or weeks before" a date: at most a year (366 days). */
export const DATE_OFFSET_UNITS = ["minutes", "hours", "days", "weeks"] as const;
export type DateOffsetUnit = (typeof DATE_OFFSET_UNITS)[number];
export const DATE_OFFSET_MAX_DAYS = 366;
const UNIT_MINUTES: Record<DateOffsetUnit, number> = { minutes: 1, hours: 60, days: 1440, weeks: 10080 };
export const dateOffsetSchema = z
  .object({
    n: z
      .number()
      .int()
      .min(0)
      .max(DATE_OFFSET_MAX_DAYS * 1440),
    unit: z.enum(DATE_OFFSET_UNITS),
  })
  .refine((o) => o.n * UNIT_MINUTES[o.unit] <= DATE_OFFSET_MAX_DAYS * 1440, { message: "At most a year before the date." });
export type DateOffset = z.infer<typeof dateOffsetSchema>;
/** The time a day without one counts at, unless the trigger names another. */
export const DATE_TRIGGER_TIME = "09:00";
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** The times one schedule may have in all, the first one included. */
export const SCHEDULE_TIMES_MAX = 10;
/**
 * A further time of a schedule: on the days of the first one when it names none, whatever those are, or on days of its
 * own, every day, on `weekdays` or on the `monthDay` of every month.
 */
export const scheduleTimeSchema = z
  .object({
    time: hhmm,
    frequency: recurrenceInput.shape.frequency.optional().describe("Left out: the same days as the first time."),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional().describe("Only with frequency weekly: 0 = Sunday to 6 = Saturday."),
    monthDay: z.number().int().min(1).max(31).optional().describe("Only with frequency monthly (default 1)."),
  })
  // Days without their frequency would be passed over in silence, and the time run on other days than those meant.
  .refine((at) => at.frequency === "weekly" || !at.weekdays?.length, { path: ["weekdays"], message: "Weekdays need the frequency weekly." })
  .refine((at) => at.frequency === "monthly" || at.monthDay === undefined, { path: ["monthDay"], message: "A day of the month needs the frequency monthly." });
export type ScheduleTime = z.infer<typeof scheduleTimeSchema>;

export const automationTriggerSchema = z.discriminatedUnion("type", [
  /** A row is added to the database. */
  z.object({ type: z.literal("row_added"), from: fromOrigins }),
  /**
   * A column's value changes; with `to`, only when it becomes that: an option's id (or, as older automations
   * saved it, its name), "true"/"false", a text.
   */
  z.object({ type: z.literal("property_changed"), propertyId: z.string().min(1).max(64), to: z.string().max(500).nullable().default(null), from: fromOrigins }),
  /**
   * The date in a date column arrives: at its time, or at `time` (9:00 unless set) for a day; `offset` sets it off
   * that long before. Days and weeks are counted on the calendar of the automation's time zone, so "1 day before"
   * stays at the same time of day across a change of summer time.
   */
  z.object({ type: z.literal("date_reached"), propertyId: z.string().min(1).max(64), offset: dateOffsetSchema.optional(), time: hhmm.optional() }),
  /**
   * On a schedule, as recurring templates: every N days, weeks (on some days) or months (on a day), at a time, from
   * a day and until one. Its steps act on no row: they add rows, create pages or call webhooks.
   */
  recurrenceInput.pick({ frequency: true, interval: true, weekdays: true, monthDay: true, time: true, timeZone: true, startDate: true }).extend({
    type: z.literal("schedule"),
    /** The last day it may run, or null for no end. */
    endDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .default(null),
    /**
     * Further times, beside the first one that the fields above say. Stored only when there are any. A change that leaves
     * them out keeps those saved (an older app doesn't know them); [] removes them.
     */
    alsoAt: z
      .array(scheduleTimeSchema)
      .max(SCHEDULE_TIMES_MAX - 1)
      .optional()
      .describe("Further times of a schedule. On an update, left out keeps those saved and [] removes them."),
  }),
  /** A row is removed (moved to the trash). Its values are those it had just before. */
  z.object({ type: z.literal("row_removed"), from: fromOrigins }),
  // New types go at the end, so that the place of the older ones never moves.
  /** Never by itself: only when its owner starts it. Like a schedule, it has no row. */
  z.object({ type: z.literal("manual") }),
  /** A row changes: any column a person fills in, or one of `propertyIds`. No value to reach, no old values. */
  z.object({ type: z.literal("row_changed"), propertyIds: z.array(z.string().min(1).max(64)).max(10).default([]), from: fromOrigins }),
]);
export type AutomationTrigger = z.infer<typeof automationTriggerSchema>;
export const AUTOMATION_TRIGGERS = ["row_added", "property_changed", "date_reached", "schedule", "row_removed", "manual", "row_changed"] as const;
export type ScheduleTrigger = Extract<AutomationTrigger, { type: "schedule" }>;
export type DateTrigger = Extract<AutomationTrigger, { type: "date_reached" }>;
/** Triggers set off by a change to a row, which may filter on where the change came from. */
export type RowTrigger = Extract<AutomationTrigger, { type: "row_added" | "property_changed" | "row_removed" | "row_changed" }>;
export const isRowTrigger = (trigger: AutomationTrigger): trigger is RowTrigger =>
  trigger.type === "row_added" || trigger.type === "property_changed" || trigger.type === "row_removed" || trigger.type === "row_changed";

/** Column types that hold a number. */
const NUMBER_TYPES: readonly PropertyType[] = ["number", "currency", "percent"];

/**
 * The number a trigger waits for in a column of numbers (its `to`), however the decimal mark was typed: "1234,5" is 1234.5.
 * Without the language it was typed in, a single mark never groups: "1.234" is 1.234, as the cell's own text. NaN for a text
 * that is no number; null for another column, or no text.
 */
export const targetNumber = (type: PropertyType | undefined, to: string): number | null =>
  type && NUMBER_TYPES.includes(type) ? readTypedNumber(to, null) : null;

/** The rules of a schedule, one for each of its times, the first one first. The zone and the first day are shared. */
export function scheduleRules({ frequency, interval, weekdays, monthDay, time, timeZone, startDate, alsoAt = [] }: ScheduleTrigger): RecurrenceRule[] {
  const first: RecurrenceRule = { frequency, interval, weekdays, monthDay, time, timeZone, startDate, parentId: null, dateProperty: null, enabled: true };
  const further = alsoAt.map((at): RecurrenceRule =>
    at.frequency
      ? { ...first, frequency: at.frequency, interval: 1, weekdays: at.weekdays ?? [], monthDay: at.monthDay ?? 1, time: at.time }
      : { ...first, time: at.time },
  );
  return [first, ...further];
}

/** The next time one rule of a schedule comes, strictly after `after`; null once past the schedule's last day. */
function nextOfRule(rule: RecurrenceRule, endDate: string | null, after: Date): Date | null {
  const at = nextOccurrence(rule, after);
  return at && endDate && dayIn(at, rule.timeZone) > endDate ? null : at;
}

/** The next time a scheduled automation runs, strictly after `after`: the earliest of its times. Null once past its last day. */
export function nextScheduledRun(trigger: ScheduleTrigger, after: Date): Date | null {
  return scheduleRules(trigger).reduce<Date | null>((next, rule) => {
    const at = nextOfRule(rule, trigger.endDate, after);
    return at && (!next || at < next) ? at : next;
  }, null);
}

/** The last time a scheduled automation was due between two moments, both included; null for none. */
export function lastScheduledRun(trigger: ScheduleTrigger, from: Date, to: Date): Date | null {
  let last: Date | null = null;
  for (const rule of scheduleRules(trigger)) {
    let at = nextOfRule(rule, trigger.endDate, new Date(from.getTime() - 1));
    while (at && at <= to) {
      if (!last || at > last) last = at;
      at = nextOfRule(rule, trigger.endDate, at);
    }
  }
  return last;
}

/* ---------- Conditions ("only if") ---------- */

/** What a weather condition asks of a day's forecast; the last three compare a temperature (°C) with `value`. */
export const WEATHER_CONDITIONS = ["rain", "snow", "storm", "wet", "dry", "max_above", "max_below", "min_below"] as const;
export type WeatherIs = (typeof WEATHER_CONDITIONS)[number];
const TEMPERATURE_CONDITIONS: readonly WeatherIs[] = ["max_above", "max_below", "min_below"];
/** Days ahead a weather condition may look at: today (0) and the next four. */
export const WEATHER_DAYS_MAX = 4;
export const AUTOMATION_CONDITIONS_MAX = 5;

export const weatherPlaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const automationConditionSchema = z.discriminatedUnion("type", [
  /**
   * The row matches a filter, read as a view's filters read it, with "me" for the person the automation runs as.
   * Only for triggers with a row; exact relation row conditions are not allowed.
   */
  z.object({ type: z.literal("row"), filter: filterGroupSchema }),
  /** The forecast at a place for a day (0 = today there, up to 4 days ahead). Needs the weather turned on. */
  z.object({
    type: z.literal("weather"),
    place: weatherPlaceSchema,
    day: z.number().int().min(0).max(WEATHER_DAYS_MAX).default(0),
    is: z.enum(WEATHER_CONDITIONS),
    value: z.number().min(-90).max(90).nullable().optional(),
  }),
]);
export type AutomationCondition = z.infer<typeof automationConditionSchema>;
export type RowCondition = Extract<AutomationCondition, { type: "row" }>;
export type WeatherCondition = Extract<AutomationCondition, { type: "weather" }>;

/** At most five conditions, which must all hold. */
export const automationConditionsSchema = z
  .array(automationConditionSchema)
  .max(AUTOMATION_CONDITIONS_MAX)
  .superRefine((list, ctx) => {
    for (const [i, c] of list.entries()) {
      if (c.type === "row" && filterGroupLeaves(c.filter).some((f) => isRelationIdentityOperator(f.operator)))
        ctx.addIssue({ code: "custom", path: [i, "filter"], message: "Conditions can't use exact relation row conditions." });
      if (c.type === "weather" && TEMPERATURE_CONDITIONS.includes(c.is) && (c.value === null || c.value === undefined))
        ctx.addIssue({ code: "custom", path: [i, "value"], message: "This weather condition needs a temperature." });
    }
  });

/** Saved conditions, read defensively: a malformed list counts as one that never holds (see automations.ts). */
export function readConditions(value: unknown): AutomationCondition[] | null {
  if (value === null || value === undefined) return [];
  const parsed = automationConditionsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** WMO weather codes (as Open-Meteo gives them) by what a condition asks. */
export function weatherKind(code: number): "rain" | "snow" | "storm" | "dry" {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "dry";
}

/** Whether a day of the forecast is as a weather condition asks. */
export function weatherHolds(condition: Pick<WeatherCondition, "is" | "value">, day: { weatherCode: number; max: number; min: number }): boolean {
  const kind = weatherKind(day.weatherCode);
  const value = condition.value ?? 0;
  switch (condition.is) {
    case "rain":
    case "snow":
    case "storm":
      return kind === condition.is;
    case "wet":
      return kind !== "dry";
    case "dry":
      return kind === "dry";
    case "max_above":
      return day.max > value;
    case "max_below":
      return day.max < value;
    case "min_below":
      return day.min < value;
  }
}

/* ---------- Time zones and date triggers ---------- */

/** Whether the runtime knows this IANA time zone (the formatter is kept for zonedMinute). */
export function isTimeZone(zone: string): boolean {
  try {
    minuteFormat(zone);
    return true;
  } catch {
    return false;
  }
}

/** One formatter per time zone, kept: building one costs far more than using it (see recurrence.ts). */
const minuteFormats = new Map<string, Intl.DateTimeFormat>();
function minuteFormat(timeZone: string): Intl.DateTimeFormat {
  let format = minuteFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    if (minuteFormats.size >= 100) minuteFormats.clear();
    minuteFormats.set(timeZone, format);
  }
  return format;
}

/** The wall-clock minute of an instant in a time zone: "2026-11-02T08:30". */
export function zonedMinute(at: Date, timeZone: string): string {
  const parts = minuteFormat(timeZone).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${String(Number(get("hour")) % 24).padStart(2, "0")}:${get("minute")}`;
}

const DATE_VALUE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;

/**
 * When a date trigger goes off for a cell's start: `at` is the date itself (its time, or the trigger's time of day for
 * a day, as a wall-clock time in `timeZone`; a start written with an offset is that instant), `fireAt` is `offset`
 * before it. Minutes and hours are taken off the instant; days and weeks off the calendar, at the same time of day.
 * Null for a start that isn't a date.
 */
export function dateTriggerTimes(start: string, trigger: Pick<DateTrigger, "offset" | "time">, timeZone: string): { at: Date; fireAt: Date } | null {
  const m = DATE_VALUE.exec(start);
  if (!m) return null;
  let y = Number(m[1]);
  let mo = Number(m[2]);
  let d = Number(m[3]);
  let hh: number;
  let mm: number;
  let at: Date;
  if (m[6]) {
    // An instant: its wall clock in the zone gives the day to count back from.
    at = new Date(start);
    if (Number.isNaN(at.getTime())) return null;
    const wall = zonedMinute(at, timeZone);
    const part = (from: number, to: number) => Number(wall.slice(from, to));
    [y, mo, d, hh, mm] = [part(0, 4), part(5, 7), part(8, 10), part(11, 13), part(14, 16)];
  } else {
    [hh, mm] = m[4] ? [Number(m[4]), Number(m[5])] : ((trigger.time ?? DATE_TRIGGER_TIME).split(":").map(Number) as [number, number]);
    at = zonedInstant(y, mo, d, hh, mm, timeZone);
    if (Number.isNaN(at.getTime())) return null;
  }
  const offset = trigger.offset;
  if (!offset?.n) return { at, fireAt: at };
  if (offset.unit === "minutes" || offset.unit === "hours") return { at, fireAt: new Date(at.getTime() - offset.n * UNIT_MINUTES[offset.unit] * 60_000) };
  const day = new Date(Date.UTC(y, mo - 1, d - offset.n * (offset.unit === "weeks" ? 7 : 1)));
  return { at, fireAt: zonedInstant(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hh, mm, timeZone) };
}

const DAY_MS = 86_400_000;

/**
 * The days (YYYY-MM-DD) a cell's start must fall on for a date trigger to be due at `now`, whatever the time zone:
 * from two days ago (a date goes off within a day of it) to two days past the longest offset ahead. The minute check
 * compares a start's first ten characters with them before it reads the start in a time zone, which costs more.
 */
export function dateTriggerWindow(trigger: Pick<DateTrigger, "offset">, now: Date): { from: string; to: string } {
  const ahead = trigger.offset?.n ? trigger.offset.n * UNIT_MINUTES[trigger.offset.unit] * 60_000 : 0;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: day(now.getTime() - 2 * DAY_MS), to: day(now.getTime() + ahead + 2 * DAY_MS) };
}

/**
 * The key that makes a date trigger run once per row and date: "<row>:<start>" without an offset (as automations
 * always stored it), "<row>:<start>@<n><m|h|d|w>" with one, so changing the offset sets it off again.
 */
export function dateRunKey(rowId: string, start: string, offset: DateOffset | undefined): string {
  return offset?.n ? `${rowId}:${start}@${offset.n}${offset.unit[0]}` : `${rowId}:${start}`;
}

/* ---------- Saving and reading ---------- */

export const automationInput = z.object({
  name: z.string().trim().max(100).default(""),
  enabled: z.boolean().default(true),
  trigger: automationTriggerSchema,
  steps: z.array(buttonStepSchema).min(1).max(20),
  /** Only if: all must hold. A change that leaves them out keeps those saved; [] removes them. */
  conditions: automationConditionsSchema.optional(),
  /**
   * The IANA time zone of {{today}}, {{now}}, relative dates in conditions and the days of date triggers, filled
   * from the browser. Null for the server's own zone. A change that leaves it out keeps the one saved.
   */
  timeZone: z.string().min(1).max(64).nullable().optional(),
});
export type AutomationInput = z.input<typeof automationInput>;

/**
 * Who may change an automation (`edit`: its owner, or everyone who can edit its database), and whether the result of
 * its AI step waits for the owner's OK before the steps after it run (`ask`).
 */
export const automationAccessSchema = z.object({ edit: z.enum(["owner", "editors"]), ask: z.boolean() }).strict();
export type AutomationAccess = z.infer<typeof automationAccessSchema>;
/** A row from before `access` existed: the database's editors may change it, nothing is held. */
export const LEGACY_ACCESS: AutomationAccess = { edit: "editors", ask: false };

/** What the routes take. `automationInput` itself stays as it is (templates and older code read it). */
export const automationSaveInput = automationInput.extend({
  /** Left out on a change: kept. Left out on a new one: see startsOff() (routines.ts). */
  enabled: z.boolean().optional(),
  /** Left out: kept, and on a new one its owner's alone, without asking. Never taken from a token or a guest. */
  access: automationAccessSchema.optional(),
  /**
   * With a change that takes over somebody else's: its AI step is to go by what the sender wrote about themselves (`about`). Left
   * out, `about` is dropped then, as it was the choice of the owner before; an older app sends it back without a word.
   */
  ownAbout: z.literal(true).optional(),
});
export type AutomationSaveInput = z.input<typeof automationSaveInput>;

/** What the routes that make one take. */
export const automationCreateInput = automationSaveInput.extend({
  /**
   * Chosen by the sender, in the form the server gives ids itself (randomUUID): the same request sent again, by a person
   * or a browser that got no answer, then finds what the first one made. Left out: the server chooses one.
   */
  id: z
    .uuidv4()
    .refine((id) => id === id.toLowerCase())
    .optional(),
});

/**
 * POST /api/automations/:id/run: runs an automation without a row now, or, with `runId`, does a run that failed or was
 * skipped again, whatever set it off, on the same row.
 */
export const runAutomationInput = z.object({
  runId: z.string().min(1).max(64).optional(),
  /** One run that changes nothing by itself: its result is held, or its message goes to the caller only. */
  trial: z.boolean().optional(),
  /** For a trial of a routine about rows: the row to try with; left out, the server picks one. */
  rowId: z.string().min(1).max(64).optional(),
});

/**
 * ok, error, skipped (it ran to nothing: see `reason`), queued (waiting its turn), running, waiting (on work done
 * apart, such as an AI step), held (its AI result waits for the owner's OK: see AutomationRunOutcome.hold).
 */
export const AUTOMATION_RUN_STATUSES = ["ok", "error", "skipped", "queued", "running", "waiting", "held"] as const;
export type AutomationRunStatus = (typeof AUTOMATION_RUN_STATUSES)[number];

/**
 * Why a run was skipped. None counts as a failure: nothing left to run (only links to open), the conditions didn't
 * hold, no forecast, too much waiting work, no AI service, AI steps turned off by an administrator, a spent budget, too
 * many runs for one row, the automation was changed or turned off while its AI step was at work or its run waited for
 * another try, no web page could be read for the rows it was to add, its AI step had nothing to report and says nothing
 * then (AiStepOutput `mayBeEmpty`): nothing_to_say when all that it was to read was there, sources_missing when some of it
 * wasn't, instructions when the check found words addressed to an AI in it; the rows were to come from an address in its row
 * that may not be opened (a form or a sync may have written it, or it was a trial), its own limit of runs in a day or in
 * an hour (ROUTINE_LIMITS), too many results waiting for an OK, a result that waited was dismissed or not applied in
 * time, its set time had passed by more than a day when the server came to look (missed), or it runs as a guest while
 * administrators have turned guests off.
 */
export const AUTOMATION_SKIP_REASONS = [
  "nothing",
  "conditions",
  "weather_unavailable",
  "busy",
  "provider_unavailable",
  "ai_off",
  "budget",
  "loop_guard",
  "changed",
  "no_web",
  "nothing_to_say",
  "sources_missing",
  "instructions",
  "link_not_read",
  "daily_limit",
  "hourly_limit",
  "holds_full",
  "dismissed",
  "expired",
  "missed",
  "guests_off",
] as const;
export type AutomationSkipReason = (typeof AUTOMATION_SKIP_REASONS)[number];

/**
 * Why an automation was paused by Whispmind rather than by a person: repeated errors, or a column its trigger names that was
 * deleted or became a type it can't wait for.
 */
export const AUTOMATION_PAUSED_REASONS = ["errors", "column"] as const;
export type AutomationPausedReason = (typeof AUTOMATION_PAUSED_REASONS)[number];

/** What a run did: counts and codes only, never a title, a name or a value. */
export interface AutomationRunOutcome {
  /** Rows added. */
  rows?: number;
  /** Pages created. */
  pages?: number;
  /** Pages added to. */
  appended?: number;
  /** Rows changed. */
  updated?: number;
  /** People told. */
  told?: number;
  /** People left out: no access to the place, or the hourly limit. */
  untold?: number;
  /** Chosen sources that could not be read (no access any more, in the trash, a template). */
  unread?: number;
  /** Rows added for each choice of the column looked for by kind, by the choice's id; 0 for one without any. */
  kinds?: Record<string, number>;
  /** Rows there already whose rating or reason was written anew. */
  rated?: number;
  trial?: true;
  /** Its AI result waited, or waits, for an OK until `until` (ISO): how much it holds, and how many rows it rates anew, why it waited, what became of it. */
  hold?: { proposed: number; rated?: number; until: string; why: "ask" | "trial" | "instructions" | "unchecked"; state: "open" | "applied" | "dismissed" | "expired" };
}

export interface AutomationRun {
  id: string;
  /**
   * The AI run its AI step started, for the person it works for only (GET /api/ai/runs/:id); null for anyone else,
   * without such a step, or once that run was deleted.
   */
  aiRunId: string | null;
  at: string;
  rowId: string | null;
  rowTitle: string;
  /** Null unless it failed. */
  error: string | null;
  /** What went differently in a run that went well (e.g. people not notified, over the hourly limit); null otherwise. */
  note: string | null;
  status: AutomationRunStatus;
  /** Why it was skipped; null unless skipped. */
  reason: AutomationSkipReason | null;
  /** How long the steps took, in milliseconds; null for runs from before it was recorded. */
  durationMs: number | null;
  /** What it did, in counts; null for runs from before it was recorded. */
  outcome: AutomationRunOutcome | null;
}

export interface Automation {
  id: string;
  /** Null for a personal routine, which belongs to no database and which only its owner sees. */
  databaseId: string | null;
  name: string;
  enabled: boolean;
  /** Set when Whispmind paused it (AUTOMATION_PAUSED_REASONS); turning it on again clears it. */
  pausedReason: AutomationPausedReason | null;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  /** Null: the server's time zone. */
  timeZone: string | null;
  steps: z.infer<typeof buttonStepSchema>[];
  access: AutomationAccess;
  /** The person it runs as: whoever saved it last. */
  createdBy: string;
  createdByName: string;
  /** The last runs, latest first. */
  runs: AutomationRun[];
}

/* ---------- Routines: automations as their lists and their overlay read them ---------- */

/**
 * What the caller may do with a routine, decided on the server. `run`: the owner, and a trigger without a row
 * (`schedule`, `manual`); it does not depend on the routine being on. `turnOn`: the owner.
 */
export interface RoutineRights {
  edit: boolean;
  pause: boolean;
  turnOn: boolean;
  run: boolean;
  delete: boolean;
}

/** Names the caller may see for the ids a routine holds; an id they may not read is left out. */
export interface RoutineRefs {
  pages: Record<string, { title: string; icon: string | null; kind: "page" | "database" | "row" }>;
  views: Record<string, { name: string; databaseId: string }>;
  people: Record<string, { name: string }>;
  /** Choices of columns, for those who may read their database. */
  options?: Record<string, { name: string }>;
}

/** One line of GET /api/automations. */
export interface RoutineSummary {
  id: string;
  name: string;
  databaseId: string | null;
  enabled: boolean;
  pausedReason: AutomationPausedReason | null;
  mine: boolean;
  /** Null when the caller does not know that person. */
  ownerName: string | null;
  /** The whole trigger for those who may change it; the type alone in the reduced view. */
  trigger: AutomationTrigger | { type: AutomationTrigger["type"] };
  nextRunAt: string | null;
  lastRun: Pick<AutomationRun, "id" | "at" | "status" | "reason" | "outcome"> | null;
  /** Results waiting for the caller's OK (0 for someone else's). */
  holds: number;
  can: RoutineRights;
  /** The caller may not change it, and is shown its name, state, type of trigger and runs in counts only. */
  reduced: boolean;
  /** One of its steps asks an AI. Also said in the reduced view, which shows the types of the steps to the same people. */
  usesAi: boolean;
  /** It runs only with a certain forecast. Said in the reduced view for the same reason: it shows the types of the conditions. */
  usesWeather: boolean;
}

/** GET /api/automations/:id. */
export interface RoutineDetail {
  automation: Automation;
  can: RoutineRights;
  reduced: boolean;
  nextRunAt: string | null;
  refs: RoutineRefs;
  /**
   * Saved with an API token, it reaches only the spaces that the token had: their names, of those the caller is in. Null, or left out by
   * an older server: it reaches all that its owner does, or the caller may not see it whole.
   */
  limitedTo?: string[] | null;
}

/**
 * A result that waits, as its owner sees it: all that applying it writes, never cut. Plain text only. `sources`: the list of what
 * was read, when a step writes that too.
 */
export type AutomationHoldPreview = { sources?: string } & (
  /**
   * `cells`: the other cells filled in, row by row in the same order as the titles, each with the name of its column. `rated`: rows
   * there already that get another rating, from and to (null: none), or another reason.
   */
  | {
      kind: "rows";
      databaseId: string;
      titles: string[];
      cells?: { name: string; value: string }[][];
      rated?: { title: string; from: number | null; to: number | null; reason?: string }[];
    }
  | { kind: "text"; to: "append" | "page" | "message"; pageId: string | null; text: string }
  /** `values`: what each of them holds, in the same order. */
  | { kind: "fields"; names: string[]; values?: string[] }
);

/** One of GET /api/automations/:id/holds. Applying it sends `seen` back: refused when the routine changed since. */
export interface AutomationHold {
  runId: string;
  at: string;
  until: string;
  trial: boolean;
  why: "ask" | "trial" | "instructions" | "unchecked";
  preview: AutomationHoldPreview;
  seen: string;
}

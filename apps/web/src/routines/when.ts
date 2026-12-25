import {
  dateTimeFormat,
  isRowTrigger,
  SCHEDULE_TIMES_MAX,
  scheduleRules,
  t,
  type AutomationCondition,
  type AutomationTrigger,
  type DatabaseProperty,
  type DateOffset,
  type MessageKey,
  type NotifyStep,
  type ScheduleTime,
  type ScheduleTrigger,
  type WeatherCondition,
} from "@whispmind/shared";
import { choicePatch, startPatch, type FrequencyChoice } from "../components/recurrenceChoice";
import {
  browserTimeZone,
  choiceOffset,
  conditionsFor,
  defaultTrigger,
  hasRow,
  newWeatherCondition,
  offsetChoice,
  stepsFor,
} from "../database/automationForm";
import type { RoutineForm } from "./form";

/*
 * The five choices of the row "When", and what each stores: a trigger, and for the weather a condition beside it. Every
 * function takes a form and gives a new one. No React here, so they can be tested alone.
 */

export const WHEN_CHOICES = ["times", "date", "change", "weather", "manual"] as const;
export type WhenChoice = (typeof WHEN_CHOICES)[number];

/** A routine's "when" is stored as its trigger. */
export type WhenForm = AutomationTrigger;

/** The ways a database can change, as the choices under "When something changes in a database". */
export const CHANGE_KINDS = ["row_added", "row_changed", "property_changed", "row_removed"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/**
 * Which choice a stored trigger is. A schedule every day whose first condition looks at the weather is the weather
 * choice. A trigger of which only the type is given (the reduced view) reads by that type.
 */
export function whenChoiceOf(trigger: AutomationTrigger, conditions: readonly AutomationCondition[] = []): WhenChoice {
  if (trigger.type === "manual") return "manual";
  if (trigger.type === "date_reached") return "date";
  if (trigger.type !== "schedule") return "change";
  const first = conditionsFor(trigger, [...conditions])[0];
  return trigger.frequency === "daily" && trigger.interval === 1 && first?.type === "weather" ? "weather" : "times";
}

/** The choices that are about a database, so a routine without one has to choose it first. */
export const needsDatabase = (choice: WhenChoice): boolean => choice === "date" || choice === "change";

export const whenChoiceLabel = (choice: WhenChoice): string => t(`routine.line.choice.${choice}` as MessageKey);

/** People of a column of the row can't be told without a row; with nobody left, the person the routine runs as is told. */
function withoutColumnPeople(step: NotifyStep): NotifyStep {
  if (!step.to.some((target) => target.kind === "people")) return step;
  const to = step.to.filter((target) => target.kind !== "people");
  return { ...step, to: to.length ? to : [{ kind: "runner" }] };
}

/** The form with another trigger: its time zone, its fixed steps and its recipients follow where they have to. */
function retrigger(form: RoutineForm, trigger: AutomationTrigger, conditions = form.conditions): RoutineForm {
  // A schedule keeps its zone in the trigger; any other trigger counts days in the routine's.
  const timeZone = trigger.type !== "schedule" && form.when.type === "schedule" ? (form.timeZone ?? form.when.timeZone) : form.timeZone;
  const next: RoutineForm = { ...form, when: trigger, conditions, timeZone };
  if (form.kind === "steps") return { ...next, steps: stepsFor(form.steps, form.when, trigger, form.databaseId) };
  if (hasRow(trigger)) return next;
  return {
    ...next,
    message: withoutColumnPeople(form.message),
    task: { ...form.task, told: form.task.told && withoutColumnPeople(form.task.told) },
  };
}

/** The same form under another choice, keeping what can be kept. `properties`: the columns of the routine's database. */
export function withWhenChoice(form: RoutineForm, choice: WhenChoice, properties: DatabaseProperty[] = [], now = new Date()): RoutineForm {
  const was = whenChoiceOf(form.when, form.conditions);
  if (was === choice) return form;
  // The forecast is what made the weather choice: it goes with it.
  const conditions = was === "weather" ? form.conditions.filter((c) => c.type !== "weather") : form.conditions;
  const zone = form.when.type === "schedule" ? form.when.timeZone : (form.timeZone ?? browserTimeZone());
  const schedule =
    form.when.type === "schedule" ? form.when : (defaultTrigger("schedule", properties, undefined, now, zone) as ScheduleTrigger);
  switch (choice) {
    case "times":
      return retrigger(form, schedule, conditions);
    case "weather": {
      const time = form.when.type === "schedule" ? form.when.time : "07:00";
      const forecast: WeatherCondition =
        conditions.find((c): c is WeatherCondition => c.type === "weather") ?? { ...newWeatherCondition(), day: 1 };
      return retrigger(form, { ...schedule, frequency: "daily", interval: 1, time }, [forecast, ...conditions.filter((c) => c !== forecast)]);
    }
    case "date":
      return retrigger(form, defaultTrigger("date_reached", properties, form.when, now), conditions);
    case "change":
      return retrigger(form, isRowTrigger(form.when) ? form.when : defaultTrigger("row_added", properties, form.when, now), conditions);
    case "manual":
      return retrigger(form, { type: "manual" }, conditions);
  }
}

/** Another way the database changes; "changes made by" and a chosen column are kept. */
export function withChangeKind(form: RoutineForm, kind: ChangeKind, properties: DatabaseProperty[] = []): RoutineForm {
  if (form.when.type === kind) return form;
  let trigger = defaultTrigger(kind, properties, form.when);
  if (trigger.type === "row_changed" && form.when.type === "property_changed" && form.when.propertyId)
    trigger = { ...trigger, propertyIds: [form.when.propertyId] };
  if (trigger.type === "property_changed" && form.when.type === "row_changed" && form.when.propertyIds[0])
    trigger = { ...trigger, propertyId: form.when.propertyIds[0] };
  return retrigger(form, trigger);
}

/* ---------- Schedules ---------- */

/**
 * A change to the fields of a schedule; a form that is not on a schedule stays as it is. Everything not named is kept,
 * the interval and the start day included: "More options" edits those.
 */
export function withSchedule(form: RoutineForm, patch: Partial<Omit<ScheduleTrigger, "type">>): RoutineForm {
  return form.when.type === "schedule" ? { ...form, when: { ...form.when, ...patch } } : form;
}

/** Daily, weekly, monthly, quarterly or yearly, stored as the recurrence form stores them. */
export function withFrequency(form: RoutineForm, choice: FrequencyChoice, was?: FrequencyChoice): RoutineForm {
  return form.when.type === "schedule" ? withSchedule(form, choicePatch(choice, form.when, was)) : form;
}

export function withStartDate(form: RoutineForm, startDate: string): RoutineForm {
  return form.when.type === "schedule" ? withSchedule(form, startPatch(form.when, startDate)) : form;
}

/** A weekday chip switched on or off (0 is Sunday). Without any day the form says that one is missing. */
export function toggleWeekday(form: RoutineForm, day: number): RoutineForm {
  if (form.when.type !== "schedule") return form;
  const { weekdays } = form.when;
  return withSchedule(form, { weekdays: weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day] });
}

/* ---------- Further times ---------- */

/** The days a further time may have: those of the first one, or its own. */
export const FURTHER_DAYS = ["same", "daily", "weekly", "monthly"] as const;
export type FurtherDays = (typeof FURTHER_DAYS)[number];

export const furtherDays = (at: ScheduleTime): FurtherDays => at.frequency ?? "same";

const furtherTimes = (form: RoutineForm): ScheduleTime[] => (form.when.type === "schedule" ? (form.when.alsoAt ?? []) : []);

/** Without any, the schedule is stored as one that never had further times. */
function withFurtherTimes(form: RoutineForm, times: ScheduleTime[]): RoutineForm {
  if (form.when.type !== "schedule") return form;
  const { alsoAt: _before, ...first } = form.when;
  return { ...form, when: times.length ? { ...first, alsoAt: times } : first };
}

/** The times offered for a new line, those most likely wanted first. */
const LIKELY_TIMES = ["12:00", "15:00", "18:00", "20:00", "22:00", "08:00", "10:00", "06:00", "14:00", "16:00"];

/** One more time, on the same days: a later one than those there are, if there is one. */
export function addTime(form: RoutineForm): RoutineForm {
  const times = furtherTimes(form);
  if (form.when.type !== "schedule" || times.length + 1 >= SCHEDULE_TIMES_MAX) return form;
  const taken = [form.when.time, ...times.map((at) => at.time)];
  const free = LIKELY_TIMES.filter((time) => !taken.includes(time));
  const time = free.find((one) => taken.every((other) => other < one)) ?? free[0]!;
  return withFurtherTimes(form, [...times, { time }]);
}

export const changeTime = (form: RoutineForm, index: number, patch: Partial<ScheduleTime>): RoutineForm =>
  withFurtherTimes(form, furtherTimes(form).map((at, i) => (i === index ? { ...at, ...patch } : at)));

export const removeTime = (form: RoutineForm, index: number): RoutineForm => withFurtherTimes(form, furtherTimes(form).filter((_, i) => i !== index));

/** Other days for a further time. Only what those days need is kept, so that nothing is stored that doesn't count. */
export function withFurtherDays(form: RoutineForm, index: number, days: FurtherDays): RoutineForm {
  const { when } = form;
  if (when.type !== "schedule") return form;
  const own: Record<FurtherDays, Omit<ScheduleTime, "time">> = {
    same: {},
    daily: { frequency: "daily" },
    weekly: { frequency: "weekly", weekdays: [] },
    monthly: { frequency: "monthly", monthDay: when.monthDay },
  };
  return withFurtherTimes(form, furtherTimes(form).map((at, i) => (i === index ? { time: at.time, ...own[days] } : at)));
}

/** How often a schedule runs on its fullest day. Times that meet count once, as they run once. */
export function runsOnFullestDay(when: ScheduleTrigger): number {
  const rules = scheduleRules(when);
  const on = (weekday: number, monthDay: number) =>
    new Set(
      rules
        .filter((r) => r.frequency === "daily" || (r.frequency === "weekly" ? r.weekdays.includes(weekday) : r.monthDay === monthDay))
        .map((r) => r.time),
    ).size;
  let most = 0;
  for (let weekday = 0; weekday < 7; weekday++) for (let day = 1; day <= 31; day++) most = Math.max(most, on(weekday, day));
  return most;
}

/** The time zone as "More options" chooses it; null is the server's, which a schedule's own field cannot say. */
export function withTimeZone(form: RoutineForm, zone: string | null): RoutineForm {
  const next = { ...form, timeZone: zone };
  return zone ? withSchedule(next, { timeZone: zone }) : next;
}

/* ---------- "Before a date" ---------- */

export const DATE_OFFSET_CHOICES = ["day", "15m", "1h", "1d", "2d", "1w", "custom"] as const;
export type DateOffsetChoice = (typeof DATE_OFFSET_CHOICES)[number];

export function dateOffsetChoice(offset: DateOffset | undefined): DateOffsetChoice {
  if (offset?.n === 15 && offset.unit === "minutes") return "15m";
  if (offset?.n === 1 && offset.unit === "hours") return "1h";
  return offsetChoice(offset);
}

export function dateChoiceOffset(choice: DateOffsetChoice, current?: DateOffset): DateOffset | undefined {
  if (choice === "15m") return { n: 15, unit: "minutes" };
  if (choice === "1h") return { n: 1, unit: "hours" };
  // "Another time" must not read as one of the named ones again.
  if (choice === "custom" && current?.n && dateOffsetChoice(current) !== "custom") return { n: 3, unit: "days" };
  return choiceOffset(choice, current);
}

/** How long before the date, and at what time of day a date without one counts. Left undefined: on the day, 9:00. */
export function withDateTrigger(form: RoutineForm, patch: { propertyId?: string; offset?: DateOffset; time?: string }): RoutineForm {
  if (form.when.type !== "date_reached") return form;
  const when = { ...form.when, ...patch };
  if (when.offset === undefined) delete when.offset;
  if (when.time === undefined) delete when.time;
  return { ...form, when };
}

/* ---------- The next run ---------- */

/** "Next: Thu, Dec 24, 08:00" from what the server says; null when it says nothing. */
export function nextRunText(nextRunAt: string | null | undefined, now = new Date()): string | null {
  const at = nextRunAt ? new Date(nextRunAt) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  const when = dateTimeFormat({
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(at.getFullYear() !== now.getFullYear() ? { year: "numeric" as const } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
  return t("routine.line.next", { when });
}

import { currentLocale, intlLocale, t, type RecurrenceRule } from "@whispmind/shared";

/*
 * "Quarterly" and "yearly" are not frequencies of their own: a rule that repeats every 3 or every 12 months is stored
 * as a monthly one with that interval, so the server, the schedules of automations and old data need no change. The
 * pure parts of the choice live here, apart from the dialog, so they can be tested alone.
 */

export const FREQUENCY_CHOICES = ["daily", "weekly", "monthly", "quarterly", "yearly"] as const;
export type FrequencyChoice = (typeof FREQUENCY_CHOICES)[number];

export const QUARTER_MONTHS = 3;
export const YEAR_MONTHS = 12;

type Frequency = Pick<RecurrenceRule, "frequency" | "interval">;

/** What a rule is called in the choice: every 3 months is quarterly and every 12 months yearly. */
export function frequencyChoice(rule: Frequency): FrequencyChoice {
  if (rule.frequency !== "monthly") return rule.frequency;
  if (rule.interval === QUARTER_MONTHS) return "quarterly";
  if (rule.interval === YEAR_MONTHS) return "yearly";
  return "monthly";
}

/**
 * What the choice shows while a rule is being changed. Monthly, once `chosen`, stays monthly: its interval is typed, and
 * passes by 3 on the way to 36.
 */
export const shownChoice = (chosen: FrequencyChoice, rule: Frequency): FrequencyChoice =>
  chosen === "monthly" && rule.frequency === "monthly" ? "monthly" : frequencyChoice(rule);

/** A number typed in a field, kept between 1 and `max`; null when it is none (an emptied field). */
export function clampCount(typed: string, max: number): number | null {
  const n = typed.trim() ? Math.round(Number(typed)) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : null;
}

/** Whether the interval is part of the choice (so it is not asked for). */
export const fixedInterval = (choice: FrequencyChoice) => choice === "quarterly" || choice === "yearly";

/** The day of the month of a YYYY-MM-DD day, or null for anything else (a cleared date field). */
export function dayOfMonth(day: string): number | null {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(day);
  const n = m ? Number(m[2]) : 0;
  return n >= 1 && n <= 31 ? n : null;
}

/** The month (1-12) of a YYYY-MM-DD day, or null. */
export function monthOf(day: string): number | null {
  const m = /^\d{4}-(\d{2})-\d{2}$/.exec(day);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 12 ? n : null;
}

type Fields = Pick<RecurrenceRule, "frequency" | "interval" | "monthDay" | "startDate">;

/**
 * What changes when another choice is made. Quarterly and yearly are monthly with an interval of 3 or 12; yearly
 * repeats on the day of its start date, in that month. Leaving one of them starts again from an interval of 1.
 * `was` is the choice shown until now.
 */
export function choicePatch(choice: FrequencyChoice, rule: Fields, was = frequencyChoice(rule)): Partial<Fields> {
  if (choice === was) return {};
  const interval = fixedInterval(was) ? 1 : rule.interval;
  if (choice === "quarterly") return { frequency: "monthly", interval: QUARTER_MONTHS };
  if (choice === "yearly") {
    const day = dayOfMonth(rule.startDate);
    return { frequency: "monthly", interval: YEAR_MONTHS, ...(day ? { monthDay: day } : {}) };
  }
  return { frequency: choice, interval };
}

/** A new start day: a yearly rule runs on its day of the month, so that follows. */
export function startPatch(rule: Fields, startDate: string, choice = frequencyChoice(rule)): Partial<Fields> {
  const day = choice === "yearly" ? dayOfMonth(startDate) : null;
  return day ? { startDate, monthDay: day } : { startDate };
}

/** Weekday names, 0 = Sunday, in the interface language. */
export function weekdayName(day: number, width: "long" | "short") {
  // 2023-01-01 was a Sunday.
  return new Date(Date.UTC(2023, 0, 1 + day)).toLocaleDateString(intlLocale(), { weekday: width, timeZone: "UTC" });
}

/** A day of the month within a sentence: French says "le 1er", and only for the first. */
export const monthDayText = (day: number) => (day === 1 && currentLocale() === "fr" ? "1er" : String(day));

/** "Every week on Monday and Thursday at 08:00", "Every year on 15 March at 08:00". */
export function recurrenceText(rule: RecurrenceRule): string {
  const choice = frequencyChoice(rule);
  const every = t(`recurrence.every.${choice === "quarterly" || choice === "yearly" ? choice : rule.frequency}`, { count: rule.interval });
  if (rule.frequency === "daily") return t("recurrence.summary.daily", { every, time: rule.time });
  if (choice === "yearly") {
    // The month is the one of the start date. A short month has its last day; for February that is the 28th or the 29th.
    const month = monthOf(rule.startDate) ?? 1;
    if (month === 2 && rule.monthDay >= 29) return t("recurrence.summary.yearlyLastFebruary", { every, time: rule.time });
    // 2023 is not a leap year, so no day is read as one that exists only in some years.
    const day = Math.min(rule.monthDay, new Date(Date.UTC(2023, month, 0)).getUTCDate());
    const date = new Date(Date.UTC(2023, month - 1, day)).toLocaleDateString(intlLocale(), { day: "numeric", month: "long", timeZone: "UTC" });
    return t("recurrence.summary.yearly", { every, date, time: rule.time });
  }
  if (rule.frequency === "monthly") return t("recurrence.summary.monthly", { every, day: monthDayText(rule.monthDay), time: rule.time });
  // Monday first.
  const days = [...rule.weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => weekdayName(d, "long"));
  return t("recurrence.summary.weekly", { every, days: new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(days), time: rule.time });
}

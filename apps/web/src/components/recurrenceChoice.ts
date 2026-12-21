import type { RecurrenceRule } from "@whispmind/shared";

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
 */
export function choicePatch(choice: FrequencyChoice, rule: Fields): Partial<Fields> {
  const was = frequencyChoice(rule);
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
export function startPatch(rule: Fields, startDate: string): Partial<Fields> {
  const day = frequencyChoice(rule) === "yearly" ? dayOfMonth(startDate) : null;
  return day ? { startDate, monthDay: day } : { startDate };
}

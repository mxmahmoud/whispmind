import { afterEach, describe, expect, it } from "vitest";
import { setLocaleResolver, type AutomationCondition, type AutomationTrigger, type DatabaseProperty, type ScheduleTrigger } from "@whispmind/shared";
import type { FrequencyChoice } from "../src/components/recurrenceChoice";
import { bodyOf, newForm, withKind, type RoutineForm } from "../src/routines/form";
import type { Offers } from "../src/routines/offers";
import { closedLine, sentence } from "../src/routines/summary";
import {
  dateChoiceOffset,
  dateOffsetChoice,
  nextRunText,
  toggleWeekday,
  whenChoiceOf,
  withChangeKind,
  withDateTrigger,
  withFrequency,
  withSchedule,
  withStartDate,
  withTimeZone,
  withWhenChoice,
  WHEN_CHOICES,
} from "../src/routines/when";

// The five choices of "When", and that a schedule stays what it is while something else is edited.

afterEach(() => setLocaleResolver(() => "en"));

const ALEX = { id: "u1", role: "member" as const };
const ALL: Offers = { ai: true, web: true, weather: true };
const NOW = new Date(2026, 11, 22, 10, 0);
const NO_REFS = { pages: {}, views: {}, people: {} };

const properties: DatabaseProperty[] = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_due", name: "Due", type: "date", config: {}, position: 1 },
  { id: "p_status", name: "Status", type: "select", config: {}, position: 2 },
];
const row: AutomationCondition = { type: "row", filter: { mode: "and", children: [{ propertyId: "p_status", operator: "is_not", value: "o_done" }] } };

const message = () => withKind(newForm(ALEX, ALL, { databaseId: "db1", now: NOW }), "message");
const schedule = (form: RoutineForm) => form.when as ScheduleTrigger;

describe("the five choices", () => {
  it("read from a trigger and its first condition", () => {
    const form = message();
    expect(whenChoiceOf(form.when)).toBe("times");
    expect(whenChoiceOf({ type: "date_reached", propertyId: "p_due" })).toBe("date");
    for (const type of ["row_added", "row_changed", "property_changed", "row_removed"]) expect(whenChoiceOf({ type } as AutomationTrigger)).toBe("change");
    expect(whenChoiceOf({ type: "manual" })).toBe("manual");
    const forecast = withWhenChoice(form, "weather", properties, NOW);
    expect(whenChoiceOf(forecast.when, forecast.conditions)).toBe("weather");
    // Every day is part of it, and a row condition, which a schedule can't use, is not the first that counts.
    expect(whenChoiceOf({ ...forecast.when, frequency: "weekly" } as AutomationTrigger, forecast.conditions)).toBe("times");
    expect(whenChoiceOf({ ...forecast.when, interval: 2 } as AutomationTrigger, forecast.conditions)).toBe("times");
    expect(whenChoiceOf(forecast.when, [row, ...forecast.conditions])).toBe("weather");
  });

  it("can each be chosen from each other, and write what section 1.4 says", () => {
    for (const from of WHEN_CHOICES)
      for (const to of WHEN_CHOICES) {
        const form = withWhenChoice(withWhenChoice(message(), from, properties, NOW), to, properties, NOW);
        expect([from, to, whenChoiceOf(form.when, form.conditions)]).toEqual([from, to, to]);
      }
    const weather = withWhenChoice(message(), "weather", properties, NOW);
    expect(weather.when).toMatchObject({ type: "schedule", frequency: "daily", interval: 1, time: "08:00" });
    expect(weather.conditions).toMatchObject([{ type: "weather", is: "rain", day: 1 }]);
    expect(withWhenChoice(message(), "date", properties, NOW).when).toEqual({ type: "date_reached", propertyId: "p_due" });
    expect(withWhenChoice(message(), "change", properties, NOW).when).toEqual({ type: "row_added" });
    expect(withWhenChoice(message(), "manual", properties, NOW).when).toEqual({ type: "manual" });
    // The forecast goes with the choice it made.
    expect(withWhenChoice(weather, "times", properties, NOW).conditions).toEqual([]);
    expect(withWhenChoice(weather, "manual", properties, NOW).conditions).toEqual([]);
  });

  it("keep what can be kept", () => {
    const form = withSchedule(message(), { time: "17:30", timeZone: "Europe/Paris" });
    const dated = withWhenChoice(form, "date", properties, NOW);
    // A date counts its days in the zone the schedule had, when the routine had none of its own.
    expect(withWhenChoice({ ...form, timeZone: null }, "date", properties, NOW).timeZone).toBe("Europe/Paris");
    expect(withWhenChoice(dated, "times", properties, NOW).when).toMatchObject({ type: "schedule", timeZone: dated.timeZone });
    expect(withWhenChoice(form, "weather", properties, NOW).when).toMatchObject({ time: "17:30" });
    const same = withWhenChoice(form, "times", properties, NOW);
    expect(same).toBe(form);
  });

  it("leave a manual routine without row conditions and without the row as a source", () => {
    const task = newForm(ALEX, ALL, { databaseId: "db1", now: NOW });
    const changed = withWhenChoice({ ...task, conditions: [row] }, "change", properties, NOW);
    const reading = { ...changed, task: { ...changed.task, instructions: "x", sources: { ...changed.task.sources, row: true, rowUrl: "p_link" } } };
    const manual = withWhenChoice(reading, "manual", properties, NOW);
    const body = bodyOf(manual);
    expect(body.conditions).toEqual([]);
    expect(body.steps[0]).toMatchObject({ type: "ai", sources: { row: false, rowUrl: null } });
    // The form remembers them for a trigger that has a row again.
    expect(manual.conditions).toEqual([row]);
    expect(bodyOf(withWhenChoice(manual, "change", properties, NOW)).steps[0]).toMatchObject({ sources: { row: true, rowUrl: "p_link" } });
  });

  it("do not leave the people of a column to a routine without a row", () => {
    const form = { ...message(), message: { type: "notify" as const, to: [{ kind: "people" as const, propertyId: "p_who", fallback: "none" as const }], title: "" } };
    const changed = { ...form, when: { type: "row_added" as const } };
    expect(withWhenChoice(changed, "manual", properties, NOW).message.to).toEqual([{ kind: "runner" }]);
  });

  it("replace the empty step to start from in fixed steps", () => {
    const steps: RoutineForm = { ...message(), kind: "steps", steps: [{ type: "add_row", databaseId: "db1", values: {}, open: false }] };
    const changed = withWhenChoice(steps, "change", properties, NOW);
    expect(changed.steps).toEqual([{ type: "update_row", values: {} }]);
    const written: RoutineForm = { ...steps, steps: [{ type: "add_row", databaseId: "db2", values: {}, open: false }] };
    expect(withWhenChoice(written, "change", properties, NOW).steps).toEqual(written.steps);
  });

  it("keep the chosen column between the two changes of a column", () => {
    const form = withWhenChoice(message(), "change", properties, NOW);
    const column = withChangeKind(form, "property_changed", properties);
    const changed = withChangeKind({ ...column, when: { type: "property_changed", propertyId: "p_status", to: "o_done", from: ["form"] } }, "row_changed", properties);
    expect(changed.when).toEqual({ type: "row_changed", propertyIds: ["p_status"], from: ["form"] });
    expect(withChangeKind(changed, "property_changed", properties).when).toMatchObject({ propertyId: "p_status", from: ["form"] });
    expect(withChangeKind(form, "row_added", properties)).toBe(form);
  });
});

describe("a schedule", () => {
  it("switches its weekdays on and off and back", () => {
    let form = withSchedule(message(), { weekdays: [1] });
    form = toggleWeekday(form, 4);
    expect(schedule(form).weekdays).toEqual([1, 4]);
    expect(closedLine("when", form, NO_REFS)).toBe("Every Monday and Thursday at 08:00");
    form = toggleWeekday(toggleWeekday(form, 1), 4);
    expect(schedule(form).weekdays).toEqual([]);
    expect(closedLine("when", form, NO_REFS)).toBe("Choose a weekday");
    expect(schedule(toggleWeekday(form, 2)).weekdays).toEqual([2]);
  });

  it.each<[string, Partial<ScheduleTrigger>, FrequencyChoice, string]>([
    ["every 2 weeks", { frequency: "weekly", interval: 2, weekdays: [4] }, "weekly", "Every 2 weeks on Thursday at 08:00"],
    ["every quarter", { frequency: "monthly", interval: 3, monthDay: 1 }, "quarterly", "Every quarter on day 1 at 08:00"],
    ["every year", { frequency: "monthly", interval: 12, monthDay: 15, startDate: "2026-03-15" }, "yearly", "Every year on March 15 at 08:00"],
  ])("reads %s and comes back unchanged after other edits", (_name, fields, choice, text) => {
    const form = withSchedule(message(), { startDate: "2026-01-01", ...fields });
    expect(withFrequency(form, choice)).toEqual(form);
    expect(closedLine("when", form, NO_REFS, { now: NOW })).toBe(text);
    expect(sentence({ ...form, message: { ...form.message, title: "x" } }, NO_REFS, { now: NOW })).toBe(`${text}: sends you a message.`);

    const edited = withSchedule({ ...form, name: "New name", message: { ...form.message, title: "Other" } }, { time: "09:15" });
    expect(schedule(edited)).toEqual({ ...schedule(form), time: "09:15" });
    expect(bodyOf(edited).trigger).toEqual(edited.when);
  });

  it("keeps a start day in the future, and names it", () => {
    const form = withSchedule(message(), { startDate: "2027-03-01", weekdays: [1] });
    const edited = withSchedule({ ...form, name: "Later" }, { time: "09:00" });
    expect(schedule(edited).startDate).toBe("2027-03-01");
    expect(closedLine("when", edited, NO_REFS, { now: NOW })).toBe("Every Monday at 09:00, from Mar 1, 2027");
    expect(closedLine("when", withSchedule(edited, { startDate: "2026-01-05" }), NO_REFS, { now: NOW })).toBe("Every Monday at 09:00");
  });

  it("is edited with the helpers of the recurrence form", () => {
    const form = withSchedule(message(), { startDate: "2026-03-15", interval: 1 });
    expect(schedule(withFrequency(form, "quarterly"))).toMatchObject({ frequency: "monthly", interval: 3 });
    expect(schedule(withFrequency(form, "yearly"))).toMatchObject({ frequency: "monthly", interval: 12, monthDay: 15 });
    expect(schedule(withFrequency(withFrequency(form, "quarterly"), "daily"))).toMatchObject({ frequency: "daily", interval: 1 });
    expect(schedule(withStartDate(withFrequency(form, "yearly"), "2026-05-07"))).toMatchObject({ startDate: "2026-05-07", monthDay: 7 });
  });

  it("keeps its zone in the trigger and in the routine", () => {
    const form = withTimeZone(message(), "Asia/Tokyo");
    expect([form.timeZone, schedule(form).timeZone]).toEqual(["Asia/Tokyo", "Asia/Tokyo"]);
    const server = withTimeZone(form, null);
    expect([server.timeZone, schedule(server).timeZone]).toEqual([null, "Asia/Tokyo"]);
    const dated = withWhenChoice(message(), "date", properties, NOW);
    expect(withTimeZone(dated, null).timeZone).toBeNull();
  });

  it("is left alone by the others", () => {
    const manual = withWhenChoice(message(), "manual", properties, NOW);
    expect(withSchedule(manual, { time: "01:00" })).toBe(manual);
    expect(toggleWeekday(manual, 1)).toBe(manual);
  });
});

describe("before a date", () => {
  it("offers 15 minutes and an hour beside the days and weeks", () => {
    expect(dateChoiceOffset("15m")).toEqual({ n: 15, unit: "minutes" });
    expect(dateChoiceOffset("1h")).toEqual({ n: 1, unit: "hours" });
    expect(dateChoiceOffset("2d")).toEqual({ n: 2, unit: "days" });
    expect(dateChoiceOffset("day", { n: 2, unit: "days" })).toBeUndefined();
    expect(dateOffsetChoice({ n: 15, unit: "minutes" })).toBe("15m");
    expect(dateOffsetChoice({ n: 1, unit: "hours" })).toBe("1h");
    expect(dateOffsetChoice({ n: 1, unit: "weeks" })).toBe("1w");
    expect(dateOffsetChoice({ n: 3, unit: "hours" })).toBe("custom");
    expect(dateOffsetChoice(dateChoiceOffset("custom", { n: 1, unit: "hours" }))).toBe("custom");
  });

  it("writes and removes the offset and the time", () => {
    const dated = withWhenChoice(message(), "date", properties, NOW);
    const set = withDateTrigger(dated, { offset: { n: 1, unit: "hours" }, time: "07:00" });
    expect(set.when).toEqual({ type: "date_reached", propertyId: "p_due", offset: { n: 1, unit: "hours" }, time: "07:00" });
    expect(withDateTrigger(set, { offset: undefined, time: undefined }).when).toEqual({ type: "date_reached", propertyId: "p_due" });
    expect(withDateTrigger(message(), { time: "07:00" })).toEqual(message());
  });
});

describe("the next run", () => {
  const at = new Date(2026, 11, 24, 8, 0).toISOString();

  it("is said as the server gave it, and not at all when it gave none", () => {
    expect(nextRunText(at, NOW)).toBe("Next: Thu, Dec 24, 08:00");
    setLocaleResolver(() => "de");
    expect(nextRunText(at, NOW)).toBe("Nächste Ausführung: Do., 24. Dez., 08:00");
    expect(nextRunText(null, NOW)).toBeNull();
    expect(nextRunText("not a date", NOW)).toBeNull();
  });

  it("names the year when it is another one", () => {
    expect(nextRunText(new Date(2027, 0, 7, 8, 0).toISOString(), NOW)).toContain("2027");
  });
});

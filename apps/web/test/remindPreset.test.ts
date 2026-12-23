import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  automationInput,
  LEGACY_ACCESS,
  nextOccurrence,
  recurrenceInput,
  t,
  type Automation,
  type AutomationCondition,
  type ButtonStep,
  type DatabaseProperty,
  type RecurrenceRule,
} from "@whispmind/shared";
import {
  FREQUENCY_CHOICES,
  choicePatch,
  clampCount,
  dayOfMonth,
  fixedInterval,
  frequencyChoice,
  monthOf,
  shownChoice,
  startPatch,
} from "../src/components/recurrenceChoice";
import { recurrenceText, ScheduleFields } from "../src/components/RecurrenceDialog";
import { automationsKey, isReminder, peopleColumns, remindBody, remindChanged, remindForm, reminderName, reminderOf, withWho } from "../src/database/remindPreset";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

const prop = (id: string, name: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty => ({
  id,
  name,
  type,
  config,
  position: 0,
});

const title = prop("p_title", "Name", "title");
const due = prop("p_due", "Due", "date");
const other = prop("p_other", "Paid on", "date");
const owner = prop("p_owner", "Owner", "person");
const creator = prop("p_creator", "Added by", "created_by");
const properties = [title, due, other, owner, creator];
const database = { properties };

const notify = (to: Extract<ButtonStep, { type: "notify" }>["to"], text: Partial<Extract<ButtonStep, { type: "notify" }>> = {}): ButtonStep => ({
  type: "notify",
  to,
  title: "",
  ...text,
});
const saved = (over: Partial<Automation> = {}): Automation => ({
  id: "a1",
  databaseId: "db1",
  name: "Reminder: Due",
  enabled: true,
  pausedReason: null,
  trigger: { type: "date_reached", propertyId: "p_due", offset: { n: 2, unit: "days" }, time: "07:30" },
  conditions: [],
  timeZone: "Europe/Paris",
  steps: [notify([{ kind: "runner" }], { title: "Mine: {{row.Name}}", body: "Edited" })],
  access: LEGACY_ACCESS,
  createdBy: "u1",
  createdByName: "Sam",
  runs: [],
  ...over,
});

const rule = (over: Partial<RecurrenceRule> = {}): RecurrenceRule => ({
  frequency: "monthly",
  interval: 1,
  weekdays: [],
  monthDay: 15,
  time: "08:00",
  timeZone: "UTC",
  startDate: "2026-03-15",
  parentId: null,
  dateProperty: null,
  enabled: true,
  ...over,
});

describe("yearly and quarterly", () => {
  it("are monthly rules with an interval of 12 or 3", () => {
    expect(frequencyChoice({ frequency: "daily", interval: 1 })).toBe("daily");
    expect(frequencyChoice({ frequency: "weekly", interval: 12 })).toBe("weekly");
    expect(frequencyChoice({ frequency: "monthly", interval: 1 })).toBe("monthly");
    expect(frequencyChoice({ frequency: "monthly", interval: 2 })).toBe("monthly");
    expect(frequencyChoice({ frequency: "monthly", interval: 3 })).toBe("quarterly");
    expect(frequencyChoice({ frequency: "monthly", interval: 12 })).toBe("yearly");
    expect(FREQUENCY_CHOICES).toEqual(["daily", "weekly", "monthly", "quarterly", "yearly"]);
    expect(fixedInterval("quarterly")).toBe(true);
    expect(fixedInterval("yearly")).toBe(true);
    expect(fixedInterval("monthly")).toBe(false);
  });

  it("are stored as a rule the server accepts", () => {
    for (const choice of ["quarterly", "yearly"] as const) {
      const patch = choicePatch(choice, rule());
      expect(patch.frequency).toBe("monthly");
      expect(recurrenceInput.safeParse({ ...rule(), ...patch }).success).toBe(true);
    }
  });

  it("choosing yearly keeps the day of the start date, and choosing it back starts from every month", () => {
    const yearly = { ...rule({ startDate: "2026-03-20", monthDay: 1 }), ...choicePatch("yearly", rule({ startDate: "2026-03-20", monthDay: 1 })) };
    expect(yearly).toMatchObject({ frequency: "monthly", interval: 12, monthDay: 20 });
    expect(frequencyChoice(yearly)).toBe("yearly");
    expect(choicePatch("yearly", yearly)).toEqual({});
    // Another start day moves the day of the month along; for the other choices it does not.
    expect(startPatch(yearly, "2026-05-02")).toEqual({ startDate: "2026-05-02", monthDay: 2 });
    expect(startPatch(rule(), "2026-05-02")).toEqual({ startDate: "2026-05-02" });
    expect(startPatch(yearly, "")).toEqual({ startDate: "" });
    expect(choicePatch("monthly", yearly)).toEqual({ frequency: "monthly", interval: 1 });
    expect(choicePatch("weekly", yearly)).toEqual({ frequency: "weekly", interval: 1 });
    expect(choicePatch("daily", rule({ interval: 5 }))).toEqual({ frequency: "daily", interval: 5 });
    expect(choicePatch("quarterly", yearly)).toEqual({ frequency: "monthly", interval: 3 });
  });

  it("reads days and months of a start date, and nothing else", () => {
    expect(dayOfMonth("2026-03-20")).toBe(20);
    expect(dayOfMonth("")).toBeNull();
    expect(dayOfMonth("2026-03-00")).toBeNull();
    expect(monthOf("2026-11-02")).toBe(11);
    expect(monthOf("2026-13-02")).toBeNull();
  });

  it("run once a year and once a quarter, counting from the start date", () => {
    const yearly = rule({ interval: 12, monthDay: 15, startDate: "2026-03-15" });
    const first = nextOccurrence(yearly, new Date("2026-01-01T00:00:00Z"))!;
    expect(first.toISOString()).toBe("2026-03-15T08:00:00.000Z");
    expect(nextOccurrence(yearly, first)!.toISOString()).toBe("2027-03-15T08:00:00.000Z");
    const quarterly = rule({ interval: 3, monthDay: 31, startDate: "2026-01-31" });
    const days: string[] = [];
    let at = new Date("2026-01-01T00:00:00Z");
    for (let i = 0; i < 5; i++) {
      at = nextOccurrence(quarterly, at)!;
      days.push(at.toISOString().slice(0, 10));
    }
    // A short month has its last day.
    expect(days).toEqual(["2026-01-31", "2026-04-30", "2026-07-31", "2026-10-31", "2027-01-31"]);
    // A day the year has only in some years falls on the last day of the month in the others.
    const leap = rule({ interval: 12, monthDay: 29, startDate: "2028-02-29" });
    expect(nextOccurrence(leap, new Date("2028-03-01T00:00:00Z"))!.toISOString().slice(0, 10)).toBe("2029-02-28");
  });

  it("are told in words", () => {
    expect(recurrenceText(rule({ interval: 3 }))).toBe(t("recurrence.summary.monthly", { every: t("recurrence.every.quarterly"), day: 15, time: "08:00" }));
    const yearly = recurrenceText(rule({ interval: 12, startDate: "2026-02-10", monthDay: 31 }));
    expect(yearly).toContain(t("recurrence.every.yearly"));
    // A day that February has only in some years: the last day of the month, whichever it is that year.
    expect(yearly).toBe(t("recurrence.summary.yearlyLastFebruary", { every: t("recurrence.every.yearly"), time: "08:00" }));
    // A 30-day month with the 31st: its last day.
    const april = recurrenceText(rule({ interval: 12, startDate: "2026-04-10", monthDay: 31 }));
    expect(april).toContain("30");
    expect(april).not.toContain("31");
    // A day every year has is named as it is.
    expect(recurrenceText(rule({ interval: 12, startDate: "2026-02-10", monthDay: 28 }))).toContain("28");
    expect(recurrenceText(rule({ interval: 2 }))).toContain(t("recurrence.every.monthly", { count: 2 }));
  });

  it("stay out of the way while the months of a monthly rule are typed", () => {
    // 36 passes by 3, and 12 is a number of months like any other once "monthly" was chosen.
    for (const interval of [3, 36, 12, 1]) expect(shownChoice("monthly", rule({ interval }))).toBe("monthly");
    // A rule that is opened says what it is, and another choice is shown at once.
    expect(shownChoice("quarterly", rule({ interval: 3 }))).toBe("quarterly");
    expect(shownChoice("weekly", rule({ interval: 12 }))).toBe("yearly");
    expect(shownChoice("monthly", rule({ frequency: "weekly", interval: 3 }))).toBe("weekly");
    // From "every 3 months" typed by hand: to quarterly, or on to weekly with the number kept.
    const typed = rule({ interval: 3 });
    expect(choicePatch("quarterly", typed, "monthly")).toEqual({ frequency: "monthly", interval: 3 });
    expect(choicePatch("weekly", typed, "monthly")).toEqual({ frequency: "weekly", interval: 3 });
    expect(choicePatch("monthly", typed, "monthly")).toEqual({});
    // Every 12 months on a day chosen by hand: another start day leaves that day alone.
    expect(startPatch(rule({ interval: 12 }), "2026-05-02", "monthly")).toEqual({ startDate: "2026-05-02" });
  });

  it("read a typed number, in range, and nothing from an emptied field", () => {
    expect(clampCount("36", 52)).toBe(36);
    expect(clampCount("60", 52)).toBe(52);
    expect(clampCount("0", 52)).toBe(1);
    expect(clampCount("-4", 31)).toBe(1);
    expect(clampCount("", 52)).toBeNull();
    expect(clampCount(" ", 52)).toBeNull();
    expect(clampCount("x", 52)).toBeNull();
  });

  it("show the interval only for the choices that need it", () => {
    const render = (r: RecurrenceRule) => renderToStaticMarkup(createElement(ScheduleFields, { rule: r, set: () => {} }));
    expect(render(rule({ interval: 2 }))).toContain('name="interval"');
    expect(render(rule({ interval: 3 }))).not.toContain('name="interval"');
    const yearly = render(rule({ interval: 12 }));
    expect(yearly).not.toContain('name="interval"');
    // The day follows the start date, so it is not asked for.
    expect(yearly).not.toContain('name="monthDay"');
    expect(render(rule({ interval: 3 }))).toContain('name="monthDay"');
    expect(yearly).toContain(t("recurrence.yearly"));
    expect(yearly).toContain(t("recurrence.quarterly"));
  });
});

describe("the reminder of a date column", () => {
  it("finds the automation that tells people when the column's date arrives", () => {
    const mine = saved();
    expect(isReminder(mine, due)).toBe(true);
    expect(isReminder(mine, other)).toBe(false);
    expect(reminderOf([saved({ id: "x", trigger: { type: "row_added" } }), mine], due, "u1")).toBe(mine);
    expect(reminderOf([mine], other, "u1")).toBeNull();
    expect(reminderOf(undefined, due, "u1")).toBeNull();
    expect(reminderOf([mine], due, undefined)).toBeNull();
    // Someone else's reminder ("tell me" means them) is not the one to edit; a new one starts instead.
    const theirs = saved({ id: "t1", createdBy: "u2", createdByName: "Alex" });
    expect(reminderOf([theirs], due, "u1")).toBeNull();
    expect(reminderOf([theirs, mine], due, "u1")).toBe(mine);
    expect(reminderOf([theirs], due, "u2")).toBe(theirs);
    expect(automationsKey("db1")).toEqual(["automations", "db1"]);
  });

  it("leaves automations it cannot show alone: other steps, several steps, chosen people", () => {
    const set = (steps: ButtonStep[]) => isReminder(saved({ steps }), due);
    expect(set([{ type: "update_row", values: {} }])).toBe(false);
    expect(set([notify([{ kind: "runner" }]), notify([{ kind: "runner" }])])).toBe(false);
    expect(set([notify([{ kind: "runner" }, { kind: "runner" }])])).toBe(false);
    expect(set([notify([{ kind: "users", userIds: ["u2"] }])])).toBe(false);
    expect(set([notify([{ kind: "people", propertyId: "p_owner", fallback: "none" }])])).toBe(true);
  });

  it("starts a new one telling me the day before", () => {
    expect(remindForm(null, properties)).toEqual({ who: { kind: "runner" }, offset: { n: 1, unit: "days" }, time: undefined, conditions: [], enabled: true });
  });

  it("shows a saved one as it is, and falls back to me when its column of people is gone", () => {
    const people = saved({ steps: [notify([{ kind: "people", propertyId: "p_owner", fallback: "runner" }])], enabled: false });
    expect(remindForm(people, properties)).toMatchObject({
      who: { kind: "people", propertyId: "p_owner", fallback: "runner" },
      offset: { n: 2, unit: "days" },
      time: "07:30",
      enabled: false,
    });
    expect(remindForm(people, [title, due]).who).toEqual({ kind: "runner" });
    // On the day itself has no offset.
    expect(remindForm(saved({ trigger: { type: "date_reached", propertyId: "p_due" } }), properties).offset).toBeUndefined();
  });

  it("offers the columns of people, and keeps me when there are none", () => {
    expect(peopleColumns(properties).map((p) => p.id)).toEqual(["p_owner", "p_creator"]);
    const form = remindForm(null, properties);
    expect(withWho(form, "people", properties).who).toEqual({ kind: "people", propertyId: "p_owner", fallback: "runner" });
    expect(withWho(withWho(form, "people", properties), "runner", properties).who).toEqual({ kind: "runner" });
    expect(withWho(form, "people", [title, due])).toBe(form);
  });

  it("makes a new automation the server accepts", () => {
    const body = remindBody(remindForm(null, properties), due, database, null);
    expect(automationInput.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      name: reminderName(due),
      enabled: true,
      trigger: { type: "date_reached", propertyId: "p_due", offset: { n: 1, unit: "days" } },
      conditions: [],
    });
    expect(body.name).toBe(t("remind.name", { column: "Due" }));
    expect(body.timeZone).not.toBeUndefined();
    expect(body.steps).toEqual([
      { type: "notify", to: [{ kind: "runner" }], title: t("remind.notice", { title: "{{row.Name}}" }), body: t("remind.noticeBody", { column: "Due" }) },
    ]);
    expect("time" in body.trigger).toBe(false);
  });

  it("names the row by column id when its title has braces, and leaves such a column's name out of the text", () => {
    const braces = prop("p_title", "{{x}}", "title");
    const column = prop("p_due", "{{Due}}", "date");
    const body = remindBody(remindForm(null, [braces, column]), column, { properties: [braces, column] }, null);
    const step = body.steps[0] as Extract<ButtonStep, { type: "notify" }>;
    expect(step.title).toContain("{{row.p_title}}");
    expect(step.body).toBeUndefined();
    expect(automationInput.safeParse(body).success).toBe(true);
  });

  it("changes a saved one in place: its name, time zone and notice text stay, who is told and when change", () => {
    const existing = saved();
    const form = { ...remindForm(existing, properties), who: { kind: "people", propertyId: "p_creator", fallback: "none" } as const, offset: undefined, time: "10:15" };
    const body = remindBody(form, due, database, existing);
    expect(automationInput.safeParse(body).success).toBe(true);
    expect(body.name).toBe("Reminder: Due");
    expect(body.timeZone).toBe("Europe/Paris");
    expect(body.trigger).toEqual({ type: "date_reached", propertyId: "p_due", time: "10:15" });
    expect(body.steps).toEqual([notify([{ kind: "people", propertyId: "p_creator", fallback: "none" }], { title: "Mine: {{row.Name}}", body: "Edited" })]);
  });

  it("keeps the conditions and the on-off switch", () => {
    const condition: AutomationCondition = { type: "row", filter: { mode: "and", children: [{ propertyId: "p_title", operator: "contains", value: "tax" }] } };
    const body = remindBody({ ...remindForm(null, properties), conditions: [condition], enabled: false }, due, database, null);
    expect(body.enabled).toBe(false);
    expect(body.conditions).toEqual([condition]);
    expect(automationInput.safeParse(body).success).toBe(true);
  });

  it("is changed once something in it would be saved otherwise, and not by the default written out", () => {
    const form = remindForm(null, properties);
    expect(remindChanged(form, { ...form })).toBe(false);
    // No time and the default time are saved as the same time of day.
    expect(remindChanged(form, { ...form, time: "09:00" })).toBe(false);
    expect(remindChanged(form, { ...form, offset: { unit: "days", n: 1 } })).toBe(false);
    for (const other of [
      { time: "07:30" },
      { offset: undefined },
      { offset: { n: 2, unit: "days" as const } },
      { enabled: false },
      { who: { kind: "people" as const, propertyId: "p_owner", fallback: "runner" as const } },
      { conditions: [{ type: "row" as const, filter: { mode: "and" as const, children: [] } }] },
    ])
      expect(remindChanged(form, { ...form, ...other }), JSON.stringify(other)).toBe(true);
    const people = { ...form, who: { kind: "people" as const, propertyId: "p_owner", fallback: "runner" as const } };
    expect(remindChanged(people, { ...people, who: { ...people.who, fallback: "none" as const } })).toBe(true);
  });
});

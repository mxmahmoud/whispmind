import { describe, expect, it } from "vitest";
import {
  AUTOMATION_CONDITIONS_MAX,
  automationConditionsSchema,
  automationInput,
  automationTriggerSchema,
  LEGACY_ACCESS,
  NO_AI_SOURCES,
  t,
  type Automation,
  type AutomationRun,
  type AutomationTrigger,
  type ButtonStep,
  type DatabaseData,
  type DatabaseProperty,
  type RowTrigger,
} from "@whispmind/shared";
import {
  STARTERS,
  automationBody,
  canAddCondition,
  canRunNow,
  choiceOffset,
  clampOffset,
  conditionColumns,
  conditionsFor,
  conditionsProblem,
  conditionVariables,
  defaultTrigger,
  durationText,
  hasLiveRun,
  hasRow,
  incompleteProblem,
  initialSteps,
  initialZone,
  namedPeople,
  newRowCondition,
  newWeatherCondition,
  offsetChoice,
  offsetMax,
  offsetText,
  optionName,
  originChoices,
  originsOf,
  personLabel,
  personOf,
  REMOVING_ORIGINS,
  runStateKey,
  starterDraft,
  stepsFor,
  takesOver,
  toggleOrigin,
  triggerStepsProblem,
  validTime,
  whenText,
  withOrigins,
  withWeatherIs,
  zoneChoices,
} from "../src/database/automationForm";

const prop = (id: string, name: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty => ({
  id,
  name,
  type,
  config,
  position: 0,
});

const title = prop("p_title", "Name", "title");
const status = prop("p_status", "Status", "select", {
  options: [
    { id: "o_open", name: "Open", color: "gray" },
    { id: "o_done", name: "Done", color: "green" },
  ],
});
const due = prop("p_due", "Due", "date");
const total = prop("p_total", "Total", "formula");
const owner = prop("p_owner", "Owner", "person");
const properties = [title, total, status, due, owner];
const database = { id: "db1", properties, rows: [] } as unknown as DatabaseData;

const rowAdded: RowTrigger = { type: "row_added" };
const schedule = defaultTrigger("schedule", properties, undefined, new Date(2026, 10, 2, 9, 30), "Europe/Paris") as Extract<AutomationTrigger, { type: "schedule" }>;
const notify: ButtonStep = { type: "notify", to: [{ kind: "runner" }], title: "" };
const toPeople: ButtonStep = { type: "notify", to: [{ kind: "people", propertyId: "p_owner", fallback: "none" }], title: "" };
const run = (over: Partial<AutomationRun> = {}): AutomationRun => ({
  id: "r1",
  aiRunId: null,
  at: "2026-11-02T08:00:00.000Z",
  rowId: null,
  rowTitle: "",
  error: null,
  note: null,
  status: "ok",
  reason: null,
  durationMs: 5,
  outcome: null,
  ...over,
});
const saved = (over: Partial<Automation> = {}): Automation => ({
  id: "a1",
  databaseId: "db1",
  name: "",
  enabled: true,
  pausedReason: null,
  trigger: rowAdded,
  conditions: [],
  timeZone: null,
  steps: [notify],
  access: LEGACY_ACCESS,
  createdBy: "u1",
  createdByName: "Sam",
  runs: [],
  ...over,
});

describe("how long before a date", () => {
  it("names the shortcuts and leaves anything else to a custom time", () => {
    expect(offsetChoice(undefined)).toBe("day");
    expect(offsetChoice({ n: 0, unit: "days" })).toBe("day");
    expect(offsetChoice({ n: 1, unit: "days" })).toBe("1d");
    expect(offsetChoice({ n: 2, unit: "days" })).toBe("2d");
    expect(offsetChoice({ n: 1, unit: "weeks" })).toBe("1w");
    expect(offsetChoice({ n: 24, unit: "hours" })).toBe("custom");
    expect(offsetChoice({ n: 7, unit: "days" })).toBe("custom");
  });

  it("sets the offset a shortcut stands for, and keeps a custom one already there", () => {
    expect(choiceOffset("day")).toBeUndefined();
    expect(choiceOffset("1d")).toEqual({ n: 1, unit: "days" });
    expect(choiceOffset("1w")).toEqual({ n: 1, unit: "weeks" });
    expect(choiceOffset("custom", { n: 5, unit: "hours" })).toEqual({ n: 5, unit: "hours" });
    expect(choiceOffset("custom")).toEqual({ n: 3, unit: "days" });
    // A shortcut's offset is not a custom one: choosing "custom" afterwards starts afresh.
    expect(choiceOffset("custom", { n: 0, unit: "days" })).toEqual({ n: 3, unit: "days" });
  });

  it("keeps a typed offset within a year, whatever the unit", () => {
    expect(offsetMax("days")).toBe(366);
    expect(offsetMax("weeks")).toBe(52);
    expect(offsetMax("hours")).toBe(8784);
    expect(offsetMax("minutes")).toBe(527040);
    expect(clampOffset(1000, "days")).toEqual({ n: 366, unit: "days" });
    expect(clampOffset(0, "hours")).toEqual({ n: 1, unit: "hours" });
    expect(clampOffset(Number.NaN, "weeks")).toEqual({ n: 1, unit: "weeks" });
    expect(clampOffset(2.9, "days")).toEqual({ n: 2, unit: "days" });
    // Changing the unit of a large number brings it back inside the limit.
    expect(clampOffset(300, "weeks")).toEqual({ n: 52, unit: "weeks" });
    for (const unit of ["minutes", "hours", "days", "weeks"] as const) {
      const biggest = clampOffset(Number.MAX_SAFE_INTEGER, unit);
      expect(automationTriggerSchema.safeParse({ type: "date_reached", propertyId: "p_due", offset: biggest }).success).toBe(true);
    }
  });

  it("says it in words, with the right plural", () => {
    expect(offsetText({ n: 1, unit: "days" })).toBe("1 day");
    expect(offsetText({ n: 3, unit: "hours" })).toBe("3 hours");
    expect(offsetText({ n: 2, unit: "weeks" })).toBe("2 weeks");
  });

  it("takes a time only when the field holds one", () => {
    expect(validTime("09:00")).toBe(true);
    expect(validTime("23:59")).toBe(true);
    expect(validTime("")).toBe(false);
    expect(validTime("24:00")).toBe(false);
  });
});

describe("fresh triggers", () => {
  it("pick a column of the right kind", () => {
    expect(defaultTrigger("date_reached", properties)).toEqual({ type: "date_reached", propertyId: "p_due" });
    // A formula is computed: nobody changes it, so it can't be the first column to watch.
    expect(defaultTrigger("property_changed", [total, status, title])).toEqual({ type: "property_changed", propertyId: "p_status", to: null });
    expect(defaultTrigger("date_reached", [title])).toEqual({ type: "date_reached", propertyId: "" });
  });

  it("start a schedule on the weekday and day of the month it is set up on", () => {
    // 2 November 2026 is a Monday.
    expect(schedule).toMatchObject({ frequency: "weekly", interval: 1, weekdays: [1], monthDay: 2, time: "08:00", timeZone: "Europe/Paris", startDate: "2026-11-02", endDate: null });
    expect(automationTriggerSchema.safeParse(schedule).success).toBe(true);
  });

  it("keep who may set off a row trigger when the person moves to another row trigger, and only then", () => {
    const forms: RowTrigger = { type: "row_added", from: ["form"] };
    // A form never removes a row: moving to "a row is removed" keeps only the origins that can.
    expect(defaultTrigger("row_removed", properties, forms)).toEqual({ type: "row_removed" });
    expect(defaultTrigger("row_removed", properties, { type: "row_added", from: ["person", "form"] })).toEqual({ type: "row_removed", from: ["person"] });
    expect(defaultTrigger("row_removed", properties, { type: "row_added", from: ["person", "agent"] })).toEqual({ type: "row_removed", from: ["person", "agent"] });
    expect(defaultTrigger("property_changed", properties, forms)).toMatchObject({ from: ["form"] });
    expect(defaultTrigger("date_reached", properties, forms)).not.toHaveProperty("from");
    expect(defaultTrigger("row_added", properties, schedule)).toEqual({ type: "row_added" });
  });

  it("start a change of any column with none chosen, and a routine by hand with nothing at all", () => {
    expect(defaultTrigger("manual", properties, rowAdded)).toEqual({ type: "manual" });
    expect(defaultTrigger("row_changed", properties)).toEqual({ type: "row_changed", propertyIds: [] });
    expect(defaultTrigger("row_changed", properties, { type: "row_added", from: ["form"] })).toEqual({ type: "row_changed", propertyIds: [], from: ["form"] });
  });
});

describe("with or without a row", () => {
  it("has a row for every trigger but a schedule and a start by hand", () => {
    expect(["row_added", "row_removed", "property_changed", "row_changed", "date_reached"].map((type) => hasRow({ type } as AutomationTrigger))).toEqual([true, true, true, true, true]);
    expect([hasRow(schedule), hasRow({ type: "manual" })]).toEqual([false, false]);
  });

  it("drops what needs a row from a routine started by hand", () => {
    const body = automationBody({
      name: "",
      enabled: true,
      trigger: { type: "manual" },
      conditions: [{ type: "row", filter: { mode: "and", children: [{ propertyId: "p_status", operator: "is", value: "o_open" }] } }],
      timeZone: "Europe/Paris",
      steps: [{ type: "ai", instructions: "x", sources: { ...NO_AI_SOURCES, row: true, rowUrl: "p_link" }, depth: "quick", output: { kind: "text" } }],
    });
    expect(body.conditions).toEqual([]);
    expect(body.steps[0]).toMatchObject({ sources: { row: false, rowUrl: null } });
    // Only a schedule keeps its zone in the trigger.
    expect(body.timeZone).toBe("Europe/Paris");
  });

  it("starts without a database with a message to the person, which needs none", () => {
    for (const trigger of [schedule, { type: "manual" } as const]) {
      expect(initialSteps(undefined, trigger, null)).toEqual([{ type: "notify", to: [{ kind: "runner" }], title: "" }]);
      expect(stepsFor(initialSteps(undefined, schedule, null), schedule, trigger, null)).toEqual(initialSteps(undefined, trigger, null));
    }
  });

  it("says what a change of some columns, of any, and a start by hand set off", () => {
    const says = (trigger: AutomationTrigger) => whenText(trigger, properties);
    expect(says({ type: "manual" })).toBe(t("automation.trigger.manual"));
    expect(says({ type: "row_changed", propertyIds: [] })).toBe(t("routine.line.rowChanged"));
    expect(says({ type: "row_changed", propertyIds: ["p_status", "p_due"] })).toBe(t("automation.when.changes", { column: "Status or Due" }));
  });
});

describe("changes made by", () => {
  it("counts every origin when none is named", () => {
    expect(originsOf(rowAdded)).toEqual(["person", "form", "integration", "agent", "schedule"]);
  });

  it("names the others once one is switched off, and names none again when all are back", () => {
    const withoutForms = toggleOrigin(rowAdded, "form");
    expect(withoutForms).toEqual({ type: "row_added", from: ["person", "integration", "agent", "schedule"] });
    expect(automationTriggerSchema.safeParse(withoutForms).success).toBe(true);
    expect(toggleOrigin(withoutForms, "form")).toEqual({ type: "row_added" });
  });

  it("keeps the last origin switched on", () => {
    const only = withOrigins(rowAdded, ["person"]);
    expect(only).toEqual({ type: "row_added", from: ["person"] });
    expect(toggleOrigin(only, "person")).toEqual(only);
  });

  it("keeps the other settings of the trigger", () => {
    const changed: RowTrigger = { type: "property_changed", propertyId: "p_status", to: "o_done" };
    expect(toggleOrigin(changed, "agent")).toMatchObject({ propertyId: "p_status", to: "o_done", from: ["person", "form", "integration", "schedule"] });
  });
});

describe("changes made by a removed row", () => {
  const removed: RowTrigger = { type: "row_removed" };

  it("offers only the origins that can remove a row", () => {
    expect(REMOVING_ORIGINS).toEqual(["person", "integration", "agent"]);
    expect(originChoices(removed)).toEqual(REMOVING_ORIGINS);
    expect(originChoices(rowAdded)).toEqual(["person", "form", "integration", "agent", "schedule"]);
    expect(originChoices({ type: "property_changed", propertyId: "p_status", to: null })).toHaveLength(5);
    expect(originsOf(removed)).toEqual(["person", "integration", "agent"]);
  });

  it("names none while all of them count, and names the rest once one is switched off", () => {
    const withoutAgents = toggleOrigin(removed, "agent");
    expect(withoutAgents).toEqual({ type: "row_removed", from: ["person", "integration"] });
    expect(automationTriggerSchema.safeParse(withoutAgents).success).toBe(true);
    expect(toggleOrigin(withoutAgents, "agent")).toEqual(removed);
    // Origins that can't remove a row are ignored.
    expect(withOrigins(removed, ["form", "schedule"])).toEqual(removed);
    expect(withOrigins(removed, ["person", "form"])).toEqual({ type: "row_removed", from: ["person"] });
  });

  it("says only what was asked for, and nothing when all that can remove a row count", () => {
    expect(whenText(removed, properties)).toBe(t("automation.when.row_removed"));
    expect(whenText({ type: "row_removed", from: ["person", "integration", "agent"] }, properties)).toBe(t("automation.when.row_removed"));
    expect(whenText({ type: "row_removed", from: ["person"] }, properties)).toBe(t("automation.when.by", { when: t("automation.when.row_removed"), who: t("automation.origin.person") }));
    // Saved through the API with an origin that never removes rows: the summary still names it.
    expect(whenText({ type: "row_removed", from: ["form"] }, properties)).toBe(t("automation.when.by", { when: t("automation.when.row_removed"), who: t("automation.origin.form") }));
  });
});

describe("what a trigger says", () => {
  it("names the option by its name when the trigger holds its id, and by what was saved otherwise", () => {
    expect(optionName(status, "o_done")).toBe("Done");
    // A name saved by an older automation counts the way the server reads it: without case or outer spaces.
    expect(optionName(status, " done ")).toBe("Done");
    // The option was deleted: no name to give, and never its id.
    expect(optionName(status, "o_gone")).toBe(t("automation.optionGone"));
    expect(whenText({ type: "property_changed", propertyId: "p_status", to: "o_gone" }, properties)).toBe(t("automation.when.becomes", { column: "Status", value: t("automation.optionGone") }));
    // A column without options holds free text: shown as written.
    expect(optionName(prop("p_note", "Note", "text"), "Paid")).toBe("Paid");
    expect(optionName(undefined, "o_done")).toBe("o_done");
    expect(whenText({ type: "property_changed", propertyId: "p_status", to: "o_done" }, properties)).toBe(t("automation.when.becomes", { column: "Status", value: "Done" }));
    expect(whenText({ type: "property_changed", propertyId: "p_status", to: null }, properties)).toBe(t("automation.when.changes", { column: "Status" }));
  });

  it("names the person a person column takes, never by an id", () => {
    const lea = { id: "1f0d5c1e-8a53-4b52-9a0e-2f7b1f2c3d4e", name: "Léa Martin", email: "lea@example.com" };
    const gone = "9b7a6c5d-1111-4222-8333-abcdefabcdef";
    const becomes = (to: string, people = [lea]) => whenText({ type: "property_changed", propertyId: "p_owner", to }, properties, people);
    expect(becomes(lea.id)).toBe(t("automation.when.becomes", { column: "Owner", value: "Léa Martin" }));
    // Saved as a name typed by hand: read as the server reads it.
    expect(becomes(" léa martin ")).toBe(t("automation.when.becomes", { column: "Owner", value: "Léa Martin" }));
    // Nobody the reader can see, or a name that is nobody's.
    expect(becomes(gone)).toBe(t("automation.when.becomes", { column: "Owner", value: t("automation.unknownPerson") }));
    expect(becomes(lea.id, [])).toBe(t("automation.when.becomes", { column: "Owner", value: t("automation.unknownPerson") }));
    expect(becomes("Somebody")).toBe(t("automation.when.becomes", { column: "Owner", value: "Somebody" }));
    expect(personOf([lea], "Somebody")).toBeUndefined();
  });

  it("knows the people listed and those in the rows, and tells two of the same name apart", () => {
    const listed = [
      { id: "u1", name: "Léa Martin", email: "lea@example.com" },
      { id: "u2", name: "Léa Martin", email: "lea.martin@example.org" },
      { id: "u3", name: "Bo Ferreira", email: "bo@example.com" },
    ];
    expect(namedPeople(listed, { u3: "Bo Ferreira", u9: "Someone who left" })).toEqual([...listed, { id: "u9", name: "Someone who left" }]);
    expect(namedPeople(undefined, undefined)).toEqual([]);
    expect(listed.map((p) => personLabel(listed, p))).toEqual(["Léa Martin (lea@example.com)", "Léa Martin (lea.martin@example.org)", "Bo Ferreira"]);
  });

  it("says how long before a date", () => {
    expect(whenText({ type: "date_reached", propertyId: "p_due" }, properties)).toBe(t("automation.when.date_reached", { column: "Due" }));
    expect(whenText({ type: "date_reached", propertyId: "p_due", offset: { n: 2, unit: "days" } }, properties)).toBe("2 days before the date in Due");
  });

  it("tells when only some origins count", () => {
    expect(whenText({ type: "row_added", from: ["person", "form"] }, properties)).toBe("When a row is added (People, Forms only)");
    expect(whenText(rowAdded, properties)).toBe(t("automation.when.row_added"));
    expect(whenText({ type: "row_removed" }, properties)).toBe(t("automation.when.row_removed"));
  });

  it("does not fail on a column that is gone", () => {
    expect(whenText({ type: "date_reached", propertyId: "gone" }, properties)).toContain("?");
  });
});

describe("only if", () => {
  it("leaves out the columns a condition can't read", () => {
    expect(conditionColumns(properties).map((p) => p.id)).toEqual(["p_title", "p_status", "p_due", "p_owner"]);
    expect(conditionColumns([prop("r", "Related", "relation"), prop("b", "Go", "button"), prop("u", "Sum", "rollup")])).toEqual([]);
  });

  it("starts a row condition on the first column that can be tested, as the server will accept it once filled in", () => {
    const first = newRowCondition(database)!;
    expect(first.filter.children).toHaveLength(1);
    expect(first.filter.children[0]).toMatchObject({ propertyId: "p_title" });
    // No column of its own to test: no row condition.
    expect(newRowCondition({ ...database, properties: [total] })).toBeNull();
  });

  it("holds a problem until a rule has its value", () => {
    const row = newRowCondition(database)!;
    expect(conditionsProblem([row], database)).toBe("automation.badCondition");
    const filled = { ...row, filter: { ...row.filter, children: [{ propertyId: "p_title", operator: "contains", value: "tax" }] } };
    expect(conditionsProblem([filled as typeof row], database)).toBeNull();
    // A rule on a computed column can't be read by the server.
    const onFormula = { ...filled, filter: { ...filled.filter, children: [{ propertyId: "p_total", operator: "equals", value: 3 }] } };
    expect(conditionsProblem([onFormula as typeof row], database)).toBe("automation.badCondition");
  });

  it("holds a problem for a weather condition without a place", () => {
    const weather = newWeatherCondition();
    expect(conditionsProblem([weather], database)).toBe("automation.weather.noPlace");
    expect(conditionsProblem([{ ...weather, place: { name: "Lyon", latitude: 45.76, longitude: 4.84 } }], database)).toBeNull();
    expect(conditionsProblem([], database)).toBeNull();
  });

  it("gives a temperature a value and takes it away from the rest, so the server takes the condition", () => {
    const place = { name: "Lyon", latitude: 45.76, longitude: 4.84 };
    const warm = withWeatherIs({ ...newWeatherCondition(), place }, "max_above");
    expect(warm.value).toBe(0);
    expect(automationConditionsSchema.safeParse([warm]).success).toBe(true);
    // The value is kept while it stays a temperature, and dropped for a kind of weather.
    expect(withWeatherIs({ ...warm, value: 25 }, "min_below").value).toBe(25);
    const rain = withWeatherIs({ ...warm, value: 25 }, "rain");
    expect(rain).not.toHaveProperty("value");
    expect(automationConditionsSchema.safeParse([rain]).success).toBe(true);
    // Without its value a temperature condition is refused.
    expect(automationConditionsSchema.safeParse([{ ...newWeatherCondition(), place, is: "max_above" }]).success).toBe(false);
  });

  it("drops the row conditions of a schedule, which has no row", () => {
    const weather = { ...newWeatherCondition(), place: { name: "Lyon", latitude: 45.76, longitude: 4.84 } };
    const list = [newRowCondition(database)!, weather];
    expect(conditionsFor(schedule, list)).toEqual([weather]);
    expect(conditionsFor(rowAdded, list)).toEqual(list);
  });

  it("gives the steps the variables of the forecast once the weather is checked", () => {
    expect(conditionVariables([])).toEqual([]);
    expect(conditionVariables([newRowCondition(database)!])).toEqual([]);
    expect(conditionVariables([newRowCondition(database)!, newWeatherCondition()])).toEqual(["weather.summary", "weather.max", "weather.min", "weather.date", "weather.place"]);
  });

  it("allows five conditions", () => {
    const list = Array.from({ length: AUTOMATION_CONDITIONS_MAX }, () => newWeatherCondition());
    expect(canAddCondition(list.slice(1))).toBe(true);
    expect(canAddCondition(list)).toBe(false);
  });
});

describe("steps that fit the trigger", () => {
  const updateRow: ButtonStep = { type: "update_row", values: {} };
  const appendHere: ButtonStep = { type: "append_page", pageId: null, content: "x" };
  const appendThere: ButtonStep = { type: "append_page", pageId: "page1", content: "x" };

  it("refuses steps that change a removed row, as the server does", () => {
    expect(triggerStepsProblem({ type: "row_removed" }, [updateRow])).toBe("automation.removedNoChange");
    expect(triggerStepsProblem({ type: "row_removed" }, [notify, appendHere])).toBe("automation.removedNoChange");
    expect(triggerStepsProblem({ type: "row_removed" }, [notify, appendThere, toPeople])).toBeNull();
  });

  it("refuses steps that need a row on a schedule", () => {
    expect(triggerStepsProblem(schedule, [updateRow])).toBe("automation.scheduleNoRow");
    expect(triggerStepsProblem(schedule, [toPeople])).toBe("automation.scheduleNoRow");
    expect(triggerStepsProblem(schedule, [notify, appendThere])).toBeNull();
    expect(triggerStepsProblem(rowAdded, [updateRow, toPeople, appendHere])).toBeNull();
  });

  it("says what is still missing, before the server refuses it", () => {
    const problem = (...steps: ButtonStep[]) => incompleteProblem(rowAdded, steps);
    const webhook = (url: string): ButtonStep => ({ type: "webhook", url });
    expect(problem()).toBe("automation.noSteps");
    expect(problem({ type: "add_row", databaseId: "", values: {}, open: false })).toBe("automation.stepNoDatabase");
    expect(problem(notify, webhook(""))).toBe("automation.stepNoAddress");
    expect(problem(webhook("https://"))).toBe("automation.stepNoAddress");
    expect(problem(webhook("example.com/hook"))).toBe("automation.stepNoAddress");
    expect(problem({ ...notify, to: [] })).toBe("automation.stepNobody");
    expect(problem({ ...notify, to: [{ kind: "people", propertyId: "", fallback: "runner" }] })).toBe("button.notifyNoPeopleColumn");
    expect(problem({ type: "add_row", databaseId: "db1", values: {}, open: false }, webhook(" https://example.com/hook "), webhook("{{row.Link}}"), notify, toPeople, updateRow)).toBeNull();
    // A trigger without its column (the database has none of the right type).
    expect(incompleteProblem({ type: "date_reached", propertyId: "" }, [notify])).toBe("automation.badTrigger");
    expect(incompleteProblem(schedule, [notify])).toBeNull();
  });

  it("starts with the steps saved, else with one that fits", () => {
    const addRow = { type: "add_row", databaseId: "db1", values: {}, open: false } as const;
    expect(initialSteps(undefined, rowAdded, "db1")).toEqual([updateRow]);
    expect(initialSteps([], { type: "row_removed" }, "db1")).toEqual([notify]);
    expect(initialSteps(undefined, schedule, "db1")).toEqual([addRow]);
    expect(initialSteps([notify, toPeople], rowAdded, "db1")).toEqual([notify, toPeople]);
  });

  it("keeps what was written when another trigger is chosen, and starts over from an empty step only", () => {
    const addRow = { type: "add_row", databaseId: "db1", values: {}, open: false } as const;
    const written: ButtonStep = { type: "update_row", values: { p_status: "Done" } };
    const removed: AutomationTrigger = { type: "row_removed" };
    // The step to start from, untouched, makes way for the one of the new trigger, there and back.
    expect(stepsFor([updateRow], rowAdded, schedule, "db1")).toEqual([addRow]);
    expect(stepsFor([addRow], schedule, rowAdded, "db1")).toEqual([updateRow]);
    expect(stepsFor([updateRow], rowAdded, removed, "db1")).toEqual([notify]);
    expect(stepsFor([updateRow, toPeople], rowAdded, schedule, "db1")).toEqual([toPeople]);
    // Steps the new trigger can't have stay too: saving says so.
    expect(stepsFor([written, toPeople], rowAdded, schedule, "db1")).toEqual([written, toPeople]);
    expect(triggerStepsProblem(schedule, [written, toPeople])).toBe("automation.scheduleNoRow");
    expect(stepsFor([written], rowAdded, removed, "db1")).toEqual([written]);
    expect(triggerStepsProblem(removed, [written])).toBe("automation.removedNoChange");
    // Another trigger of rows changes nothing, not even an empty step.
    expect(stepsFor([updateRow, notify], rowAdded, { type: "date_reached", propertyId: "p_due" }, "db1")).toEqual([updateRow, notify]);
  });
});

describe("run states", () => {
  it("tell where a run stands or why it was skipped, and nothing for runs that went through or failed", () => {
    expect(runStateKey(run({ status: "queued" }))).toBe("automation.state.queued");
    expect(runStateKey(run({ status: "running" }))).toBe("automation.state.running");
    expect(runStateKey(run({ status: "waiting" }))).toBe("automation.state.waiting");
    expect(runStateKey(run({ status: "ok" }))).toBeNull();
    expect(runStateKey(run({ status: "error", error: "boom" }))).toBeNull();
  });

  it("give every skip reason its own text, and the old one for a skip without a reason", () => {
    expect(runStateKey(run({ status: "skipped", reason: null }))).toBe("automation.skipped");
    expect(runStateKey(run({ status: "skipped", reason: "nothing" }))).toBe("automation.skipped");
    for (const reason of ["conditions", "weather_unavailable", "busy", "provider_unavailable", "ai_off", "budget", "loop_guard", "changed", "no_web"] as const) {
      const key = runStateKey(run({ status: "skipped", reason }));
      expect(key).toBe(`automation.skip.${reason}`);
      expect(t(key!)).not.toBe(key);
    }
  });

  it("give the time of a run in the unit one would say it in", () => {
    expect([0, 92, 999].map(durationText)).toEqual(["0 ms", "92 ms", "999 ms"]);
    expect([1000, 4240, 9949].map(durationText)).toEqual(["1 sec", "4.2 sec", "9.9 sec"]);
    expect([9950, 48_213, 59_600, 102_000, 3_725_000].map(durationText)).toEqual(["10 sec", "48 sec", "1 min", "1 min 42 sec", "62 min 5 sec"]);
  });

  it("keep the list refreshing while the latest run of any automation is on its way", () => {
    expect(hasLiveRun(undefined)).toBe(false);
    expect(hasLiveRun([saved({ runs: [run()] }), saved({ runs: [] })])).toBe(false);
    expect(hasLiveRun([saved({ runs: [run({ status: "ok" }), run({ status: "queued" })] })])).toBe(false);
    expect(hasLiveRun([saved({ runs: [run()] }), saved({ runs: [run({ status: "waiting" })] })])).toBe(true);
  });
});

describe("who an automation runs as", () => {
  const me = { id: "u1", role: "member" as const };
  const admin = { id: "u9", role: "admin" as const };

  it("offers Run now for a schedule, to its author and to an administrator", () => {
    const timed = saved({ trigger: schedule });
    expect(canRunNow(timed, me)).toBe(true);
    expect(canRunNow(timed, admin)).toBe(true);
    expect(canRunNow(timed, { id: "u2", role: "member" })).toBe(false);
    expect(canRunNow(timed, null)).toBe(false);
    expect(canRunNow(saved({ trigger: rowAdded }), me)).toBe(false);
  });

  it("asks before saving makes the person saving the one it runs as", () => {
    expect(takesOver(saved(), me)).toBe(false);
    expect(takesOver(saved(), admin)).toBe(true);
    expect(takesOver(null, admin)).toBe(false);
  });
});

describe("what is saved", () => {
  it("always sends the conditions, and the zone as chosen", () => {
    const body = automationBody({ name: " Remind ", enabled: true, trigger: { type: "date_reached", propertyId: "p_due" }, conditions: [], timeZone: "Europe/Paris", steps: [notify] });
    expect(body).toMatchObject({ name: "Remind", conditions: [], timeZone: "Europe/Paris" });
    expect(automationInput.safeParse(body).success).toBe(true);
    // Null is the server's zone: sent as it is, so that an edit can go back to it.
    expect(automationBody({ name: "", enabled: true, trigger: rowAdded, conditions: [], timeZone: null, steps: [notify] }).timeZone).toBeNull();
  });

  it("sends a schedule without row conditions and without a zone of its own", () => {
    const weather = { ...newWeatherCondition(), place: { name: "Lyon", latitude: 45.76, longitude: 4.84 } };
    const body = automationBody({ name: "", enabled: false, trigger: schedule, conditions: [newRowCondition(database)!, weather], timeZone: "Europe/Paris", steps: [notify] });
    expect(body.conditions).toEqual([weather]);
    expect(body.timeZone).toBeNull();
    expect(body.enabled).toBe(false);
    expect(automationInput.safeParse(body).success).toBe(true);
  });

  it("offers the server's zone, this device's, and the one saved", () => {
    expect(zoneChoices(null, "Europe/Paris")).toEqual([null, "Europe/Paris"]);
    expect(zoneChoices("Europe/Paris", "Europe/Paris")).toEqual([null, "Europe/Paris"]);
    expect(zoneChoices("Asia/Tokyo", "Europe/Paris")).toEqual([null, "Europe/Paris", "Asia/Tokyo"]);
  });

  it("starts a new automation in this device's zone and leaves an edited one where it is", () => {
    expect(initialZone(null, "Europe/Paris")).toBe("Europe/Paris");
    expect(initialZone(saved({ timeZone: null }), "Europe/Paris")).toBeNull();
    expect(initialZone(saved({ timeZone: "Asia/Tokyo" }), "Europe/Paris")).toBe("Asia/Tokyo");
  });
});

describe("examples to start from", () => {
  it("are accepted by the server's schema, filled in", () => {
    for (const id of STARTERS) {
      const draft = starterDraft(id, database, new Date(2026, 10, 2), "Europe/Paris")!;
      expect(draft, id).not.toBeNull();
      const body = automationBody({ ...draft, enabled: true, conditions: [], timeZone: "Europe/Paris" });
      expect(automationInput.safeParse(body).success, id).toBe(true);
      expect(triggerStepsProblem(draft.trigger, draft.steps), id).toBeNull();
    }
  });

  it("remind a day before the first date column, naming the row by its title column", () => {
    const draft = starterDraft("remind", database)!;
    expect(draft.trigger).toEqual({ type: "date_reached", propertyId: "p_due", offset: { n: 1, unit: "days" } });
    expect(draft.steps).toEqual([{ type: "notify", to: [{ kind: "runner" }], title: "Tomorrow: {{row.Name}}" }]);
  });

  it("need a date column to remind, and nothing for the others", () => {
    const noDate = { properties: [title, status] };
    expect(starterDraft("remind", noDate)).toBeNull();
    expect(starterDraft("added", noDate)).not.toBeNull();
    expect(starterDraft("weekly", noDate)).not.toBeNull();
  });

  it("refer to a column whose name would break a placeholder by its id", () => {
    const odd = { properties: [prop("p_odd", "A {b}", "title"), due] };
    expect(starterDraft("added", odd)!.steps[0]).toMatchObject({ title: "New row: {{row.p_odd}}" });
  });

  it("run a weekly one on Monday morning, on this device's clock", () => {
    const draft = starterDraft("weekly", database, new Date(2026, 10, 4), "Asia/Tokyo")!;
    expect(draft.trigger).toMatchObject({ type: "schedule", frequency: "weekly", weekdays: [1], time: "08:00", timeZone: "Asia/Tokyo", startDate: "2026-11-04" });
  });
});

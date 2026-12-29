import { describe, expect, it } from "vitest";
import {
  automationSaveInput,
  NO_AI_SOURCES,
  type Automation,
  type AutomationAccess,
  type AutomationCondition,
  type AutomationTrigger,
  type ButtonStep,
  type DatabaseData,
  type DatabaseProperty,
} from "@whispmind/shared";
import { browserTimeZone } from "../src/database/automationForm";
import {
  bodyOf,
  canUseKind,
  formOf,
  keptAfterSave,
  leftToDo,
  ratedDatabaseOf,
  newForm,
  rowsFor,
  sourcesOf,
  stepsOf,
  toldOf,
  withKind,
  withoutDatabase,
  withResult,
  withSources,
  withTold,
  type RoutineForm,
} from "../src/routines/form";
import type { Offers } from "../src/routines/offers";

// What the form reads and writes, and what it says is missing. Stored routines of every shape must come back as they
// were: a form never changes what it was not asked to.

const ALEX = { id: "u1", role: "member" as const };
const GUEST = { id: "u2", role: "guest" as const };
const ALL: Offers = { ai: true, web: true, weather: true };
const NONE: Offers = { ai: false, web: false, weather: false };

const runner = { kind: "runner" } as const;
const notify = (over: Partial<Extract<ButtonStep, { type: "notify" }>> = {}): ButtonStep => ({ type: "notify", to: [runner], title: "Hello", ...over });
const weekly = (over: Partial<Extract<AutomationTrigger, { type: "schedule" }>> = {}): AutomationTrigger => ({
  type: "schedule",
  frequency: "weekly",
  interval: 1,
  weekdays: [1],
  monthDay: 1,
  time: "08:00",
  timeZone: "Europe/Paris",
  startDate: "2026-01-05",
  endDate: null,
  ...over,
});
const ai = (over: Partial<Extract<ButtonStep, { type: "ai" }>> = {}): ButtonStep => ({
  type: "ai",
  instructions: "Sum up.",
  sources: { ...NO_AI_SOURCES },
  depth: "quick",
  output: { kind: "text" },
  ...over,
});
const rain: AutomationCondition = { type: "weather", place: { name: "Lyon", latitude: 45.76, longitude: 4.83 }, day: 1, is: "rain" };
const notDone: AutomationCondition = { type: "row", filter: { mode: "and", children: [{ propertyId: "p_status", operator: "is_not", value: "o_done" }] } };

const stored = (
  trigger: AutomationTrigger,
  steps: ButtonStep[],
  over: { databaseId?: string | null; conditions?: AutomationCondition[]; timeZone?: string | null; access?: AutomationAccess; enabled?: boolean; createdBy?: string } = {},
): Automation => ({
  id: "a1",
  databaseId: "db1",
  name: "A routine",
  enabled: true,
  pausedReason: null,
  trigger,
  conditions: [],
  timeZone: null,
  steps,
  access: { edit: "owner", ask: false },
  createdBy: "u1",
  createdByName: "Alex",
  runs: [],
  ...over,
});

/** Every shape a stored routine comes in, by name. */
const ROUTINES: [string, Automation][] = [
  // Today's starters.
  ["the reminder before a date", stored({ type: "date_reached", propertyId: "p_due", offset: { n: 1, unit: "days" } }, [notify({ title: "Tomorrow: {{row.Name}}" })], { timeZone: "Europe/Paris" })],
  ["the notice about new rows", stored({ type: "row_added" }, [notify({ title: "New row: {{row.Name}}" })])],
  ["the weekly notice", stored(weekly(), [notify({ title: "Weekly reminder" })])],
  // The hub's four.
  ["the hub's assignment notice", stored({ type: "property_changed", propertyId: "p_who", to: null }, [notify({ to: [{ kind: "people", propertyId: "p_who", fallback: "none" }] })])],
  [
    "the hub's notice a day before",
    stored({ type: "date_reached", propertyId: "p_due", offset: { n: 1, unit: "days" } }, [notify({ to: [{ kind: "people", propertyId: "p_who", fallback: "none" }] })], {
      conditions: [notDone],
    }),
  ],
  [
    "the hub's weekly row",
    stored(weekly(), [{ type: "add_row", databaseId: "db1", values: { p_title: "Weekly review", p_due: "{{today}}" }, open: false }], { enabled: false }),
  ],
  [
    "the hub's AI summary",
    stored(weekly({ time: "07:30" }), [ai({ sources: { ...NO_AI_SOURCES, viewId: "v_soon" } }), notify({ title: "AI summary", body: "{{ai.text}}" })], {
      enabled: false,
    }),
  ],
  // Messages.
  ["a message by hand to chosen people", stored({ type: "manual" }, [notify({ to: [{ kind: "users", userIds: ["u2", "u3"] }] })], { databaseId: null })],
  ["a quiet message only after a change", stored(weekly(), [notify({ quiet: true, when: "changed", body: "Look" })])],
  // Tasks in words.
  [
    "a task that adds rows",
    stored(weekly(), [ai({ sources: { ...NO_AI_SOURCES, web: true }, output: { kind: "rows", databaseId: "db2", max: 5, values: { p_tag: "web" } } }), notify({ body: "{{result}}" })]),
  ],
  ["a task that adds to a page", stored(weekly(), [ai(), { type: "append_page", pageId: "pg1", content: "{{ai.text}}" }])],
  [
    "a task that makes a page",
    stored(weekly(), [ai(), { type: "create_page", parentId: "pg1", templateId: null, title: "Summary {{today}}", content: "{{ai.text}}", open: false }]),
  ],
  ["a task that only tells", stored(weekly(), [ai(), notify({ body: "{{ai.text}}" })], { databaseId: null })],
  ["a task without a notice", stored(weekly(), [ai()], { databaseId: null })],
  [
    "a task that reads chosen pages and asks first",
    stored(
      weekly(),
      [
        ai({ sources: { ...NO_AI_SOURCES, pages: [{ id: "pg1", subpages: true }], databases: [{ id: "db2", viewId: null }] } }),
        { type: "append_page", pageId: "pg2", content: "{{ai.text}}" },
      ],
      { access: { edit: "owner", ask: true } },
    ),
  ],
  ["a task with a deeper answer", stored(weekly(), [ai({ depth: "checked" }), notify({ body: "{{ai.text}}" })])],
  // Each newer choice by itself.
  ["a task that may have nothing to say", stored(weekly(), [ai({ output: { kind: "text", mayBeEmpty: true } }), notify({ body: "{{ai.text}}" })], { databaseId: null })],
  ["a task that writes to a page only when there is something", stored(weekly(), [ai({ output: { kind: "text", mayBeEmpty: true } }), { type: "append_page", pageId: "pg1", content: "{{ai.text}}" }])],
  ["a task for the next four weeks", stored(weekly(), [ai({ output: { kind: "rows", databaseId: "db2", max: 5, values: {}, within: 28 } })])],
  ["a task that takes a story once", stored(weekly(), [ai({ output: { kind: "rows", databaseId: "db2", max: 5, values: {}, oneStory: true } })])],
  ["a task that rates only new entries", stored(weekly(), [ai({ output: { kind: "rows", databaseId: "db2", max: 5, values: {}, rate: { propertyId: "p_rating", onlyNew: true } } })])],
  ["a task told once for the day", stored(weekly(), [ai({ output: { kind: "rows", databaseId: "db2", max: 5, values: {} } }), notify({ body: "{{result}}", daily: true })])],
  ["a message that adds up during the day", stored(weekly(), [notify({ daily: true })])],
  // Fixed steps.
  ["a call to another service", stored(weekly(), [{ type: "webhook", url: "https://example.org/hook", body: "{}" }])],
  [
    "steps with conditions",
    stored({ type: "row_added" }, [{ type: "update_row", values: { p_status: "o_done" } }, notify()], { conditions: [notDone, rain] }),
  ],
  ["a step with a field a later version adds", stored(weekly(), [{ type: "add_row", databaseId: "db1", values: {}, open: false, later: "x" } as unknown as ButtonStep])],
  ["a notice with a field a later version adds", stored(weekly(), [{ ...notify(), later: "x" } as unknown as ButtonStep])],
  ["a page that is opened after it is made", stored(weekly(), [ai(), { type: "create_page", parentId: "pg1", templateId: null, title: "T", content: "{{ai.text}}", open: true }])],
  [
    "an AI step that gives values",
    stored({ type: "row_added" }, [ai({ sources: { ...NO_AI_SOURCES, row: true }, output: { kind: "fields", fields: [{ name: "city", type: "text", hint: "" }] } }), { type: "update_row", values: { p_city: "{{ai.field.city}}" } }]),
  ],
  // Triggers.
  ["a removed row", stored({ type: "row_removed", from: ["person", "agent"] }, [notify()])],
  ["changed columns", stored({ type: "row_changed", propertyIds: ["p_status"], from: ["form"] }, [notify()])],
  ["any change of a row", stored({ type: "row_changed", propertyIds: [] }, [{ type: "update_row", values: { p_note: "seen" } }])],
  ["a column that becomes a value", stored({ type: "property_changed", propertyId: "p_status", to: "o_done" }, [notify()], { timeZone: "America/Lima" })],
  ["every two weeks with an end", stored(weekly({ interval: 2, endDate: "2027-06-30" }), [notify()], { databaseId: null })],
  ["every year", stored(weekly({ frequency: "monthly", interval: 12, monthDay: 15, startDate: "2027-03-15" }), [notify()], { databaseId: null })],
  ["a forecast", stored(weekly({ frequency: "daily" }), [notify()], { conditions: [rain], databaseId: null })],
  ["by hand", stored({ type: "manual" }, [{ type: "add_row", databaseId: "db1", values: {}, open: false }])],
  ["from before access", stored(weekly(), [notify()], { access: { edit: "editors", ask: false } })],
];

describe("a stored routine", () => {
  it("is among at least 24 shapes", () => {
    expect(ROUTINES.length).toBeGreaterThanOrEqual(24);
  });

  it.each(ROUTINES)("comes back as it was: %s", (_name, a) => {
    const body = bodyOf(formOf(a, ALEX));
    expect(body).toStrictEqual({
      name: a.name,
      enabled: a.enabled,
      trigger: a.trigger,
      steps: a.steps,
      conditions: a.conditions,
      timeZone: a.timeZone,
      access: a.access,
    });
  });

  it("is still a valid request where the schema knows all of it", () => {
    for (const [name, a] of ROUTINES) if (!name.includes("later version")) expect([name, automationSaveInput.safeParse(bodyOf(formOf(a, ALEX))).success]).toEqual([name, true]);
  });

  it("opens in the form that can carry all of it", () => {
    const kinds = Object.fromEntries(ROUTINES.map(([name, a]) => [name, formOf(a, ALEX).kind]));
    expect(kinds).toMatchObject({
      "the reminder before a date": "message",
      "the weekly notice": "message",
      "a quiet message only after a change": "message",
      "the hub's AI summary": "task",
      "a task that adds rows": "task",
      "a task that makes a page": "task",
      "a task with a deeper answer": "task",
      "a task that may have nothing to say": "task",
      "a task that writes to a page only when there is something": "task",
      "a task for the next four weeks": "task",
      "a task that takes a story once": "task",
      "a task that rates only new entries": "task",
      "a task told once for the day": "task",
      "a message that adds up during the day": "message",
      "the hub's weekly row": "steps",
      "a call to another service": "steps",
      "steps with conditions": "steps",
      "a step with a field a later version adds": "steps",
      "a page that is opened after it is made": "steps",
      "an AI step that gives values": "steps",
    });
  });

  it("keeps access to itself for a guest, and for someone who would take it over", () => {
    const a = stored(weekly(), [notify()], { access: { edit: "editors", ask: false } });
    expect(bodyOf(formOf(a, GUEST))).not.toHaveProperty("access");
    expect(bodyOf(formOf(a, { id: "u9", role: "member" }))).not.toHaveProperty("access");
    expect(bodyOf(formOf({ ...a, createdBy: "u2" }, GUEST))).not.toHaveProperty("access");
  });

  it("reads a routine of which only the types are given without failing", () => {
    const reduced = stored({ type: "schedule" } as AutomationTrigger, [{ type: "ai" } as ButtonStep, { type: "notify" } as ButtonStep]);
    expect(formOf(reduced, ALEX).kind).toBe("steps");
  });
});

describe("a new routine", () => {
  const today = new Date(2026, 11, 22, 10, 0);

  it("is owned alone, off, and weekly on today's weekday at 8:00 on this device's clock", () => {
    const form = newForm(ALEX, ALL, { now: today });
    expect(form).toMatchObject({ id: null, databaseId: null, enabled: false, access: { edit: "owner", ask: false }, timeZone: browserTimeZone() });
    expect(form.when).toMatchObject({ type: "schedule", frequency: "weekly", interval: 1, weekdays: [2], time: "08:00", timeZone: browserTimeZone() });
  });

  it("goes by what the person wrote about themselves when there is something, which nothing else turns on", () => {
    expect(newForm(ALEX, ALL).task.sources).not.toHaveProperty("about");
    const told = newForm(ALEX, { ...ALL, about: true });
    expect(told.task.sources.about).toBe(true);
    expect(newForm(ALEX, { ...ALL, about: true }, { starter: "web" }).task.sources).toMatchObject({ web: true, about: true });
    // Alone it is nothing to do: switched to fixed steps, an empty task still becomes a message.
    expect(withKind(told, "steps").steps).toEqual([{ type: "notify", to: [runner], title: "" }]);
  });

  it("is a task in words with AI and a message without, and only tells the person", () => {
    const task = newForm(ALEX, ALL);
    expect(task.kind).toBe("task");
    expect(task.task.result).toEqual({ to: "message" });
    expect(task.task.told).toEqual({ type: "notify", to: [runner], title: "", body: "{{ai.text}}" });
    expect(newForm(ALEX, NONE).kind).toBe("message");
    expect(toldOf(newForm(ALEX, NONE))).toEqual({ type: "notify", to: [runner], title: "" });
  });

  it("is fixed steps that add a row for a guest, who sends no access", () => {
    const form = newForm(GUEST, NONE, { databaseId: "db1" });
    expect(form.kind).toBe("steps");
    expect(stepsOf(form)).toEqual([{ type: "add_row", databaseId: "db1", values: {}, open: false }]);
    expect(bodyOf(form)).not.toHaveProperty("access");
    // Only the starter a guest may save is used.
    expect(newForm(GUEST, ALL, { databaseId: "db1", starter: "times" }).kind).toBe("steps");
    expect(newForm(GUEST, ALL, { databaseId: "db1", starter: "weekly" }).name).toBe("Add a row every week");
  });

  it("ignores a starter the server can't run", () => {
    expect(newForm(ALEX, NONE, { starter: "web" }).name).toBe("");
    expect(newForm(ALEX, ALL, { starter: "nothing" }).name).toBe("");
  });
});

describe("somebody else's routine", () => {
  it("opens without what its owner wrote about themselves, and with all the rest", () => {
    const sources = { ...NO_AI_SOURCES, web: true, about: true };
    const step = { type: "ai", instructions: "Look.", sources, depth: "quick", output: { kind: "rows", databaseId: "d", max: 3, values: {}, each: { propertyId: "k" }, rate: { propertyId: "r" } } } as const;
    const stored = (createdBy: string, more: ButtonStep[] = []) =>
      ({ id: "r1", databaseId: null, name: "", enabled: false, trigger: { type: "manual" }, conditions: [], timeZone: null, access: { edit: "editors", ask: false }, createdBy, steps: [step as unknown as ButtonStep, ...more] }) as unknown as Automation;
    const page: ButtonStep = { type: "append_page", pageId: "p", content: "x" };
    for (const more of [[], [page]]) {
      const [mine, theirs] = [formOf(stored(ALEX.id, more), ALEX), formOf(stored("u9", more), ALEX)];
      expect(stepsOf(mine)).toStrictEqual([step, ...more]);
      expect(stepsOf(theirs)).toStrictEqual([{ ...step, sources: { ...NO_AI_SOURCES, web: true } }, ...more]);
      // What a save sends has both settings.
      expect((bodyOf(mine).steps[0] as typeof step).output).toStrictEqual(step.output);
    }
  });
});

describe("what the form does", () => {
  it("switches between the three forms, and back from fixed steps only while they have a short form's shape", () => {
    const task = newForm(ALEX, ALL);
    const written = { ...task, task: { ...task.task, instructions: "Sum up." } };
    const steps = withKind(written, "steps");
    expect(steps.steps).toEqual(stepsOf(written));
    expect(canUseKind(steps, "task")).toBe(true);
    expect(canUseKind(steps, "message")).toBe(false);
    expect(withKind(steps, "message")).toBe(steps);
    expect(withKind(steps, "task").task).toEqual(written.task);

    const message = { ...task, kind: "message" as const, message: notify() as Extract<ButtonStep, { type: "notify" }> };
    const one = withKind(message, "steps");
    expect(one.steps).toEqual([notify()]);
    expect(canUseKind(one, "message")).toBe(true);
    expect(canUseKind(one, "task")).toBe(false);

    const own = { ...one, steps: [notify(), notify()] };
    expect(canUseKind(own, "message")).toBe(false);
    expect(canUseKind(own, "task")).toBe(false);
  });

  it("turns a task that holds nothing into the one step a new message has", () => {
    const empty = newForm(ALEX, ALL);
    const steps = withKind(empty, "steps");
    expect(steps.steps).toEqual(stepsOf(withKind(empty, "message")));
    // Nothing was filled in, so nothing is lost on the way back.
    expect(canUseKind(steps, "task")).toBe(true);
    expect(withKind(steps, "task")).toMatchObject({ kind: "task", task: empty.task });
    const told = { ...steps, steps: [notify()] };
    expect(canUseKind(told, "task")).toBe(false);
    // A step of a message that was written before is kept.
    const message = notify() as Extract<ButtonStep, { type: "notify" }>;
    expect(withKind({ ...empty, message }, "steps").steps).toEqual([message]);
  });

  it("keeps the AI step of a task that holds words, something to read or a place", () => {
    const empty = newForm(ALEX, ALL);
    const { task } = empty;
    const held = [
      { ...empty, task: { ...task, instructions: "Sum up." } },
      { ...empty, task: { ...task, sources: { ...task.sources, web: true } } },
      withResult(empty, { to: "append", pageId: "pg1" }),
      newForm(ALEX, ALL, { starter: "web" }),
    ];
    for (const form of held) expect(withKind(form, "steps").steps).toEqual(stepsOf(form));
  });

  it("says what was done, not what the model wrote, once the result has a place", () => {
    const task = newForm(ALEX, ALL);
    const placed = withResult(task, { to: "append", pageId: "pg1" });
    expect(toldOf(placed)).toMatchObject({ body: "{{result}}" });
    const others = withTold(placed, { type: "notify", to: [runner, { kind: "users", userIds: ["u2"] }], title: "", body: "{{result}}" });
    // Back to the message: the model's text is the owner's alone.
    expect(toldOf(withResult(others, { to: "message" }))).toEqual({ type: "notify", to: [runner], title: "", body: "{{ai.text}}" });
    expect(stepsOf(withResult(others, { to: "message" }))).toHaveLength(2);
  });

  it("keeps how a notice is told whatever the result is", () => {
    const form = newForm(ALEX, ALL);
    const told = { type: "notify" as const, to: [runner], title: "", body: "{{result}}", quiet: true, daily: true as const };
    const placed = { ...form, task: { ...form.task, result: { to: "append" as const, pageId: "pg1" }, told } };
    expect(withResult(placed, { to: "message" }).task.told).toStrictEqual({ ...told, body: "{{ai.text}}" });
    expect(withResult(placed, { to: "page", parentId: "pg1", title: "" }).task.told).toStrictEqual(told);
  });

  it("names a new page after the routine and the day", () => {
    const form = withResult({ ...newForm(ALEX, ALL), name: "Weekly summary" }, { to: "page", parentId: "pg1", title: "" });
    expect(bodyOf(form).steps[1]).toMatchObject({ type: "create_page", title: "Weekly summary {{today}}", content: "{{ai.text}}" });
    const saved = withResult({ ...form, id: "a1" }, { to: "page", parentId: "pg2", title: "" });
    expect(saved.task.result).toMatchObject({ title: "Weekly summary {{today}}" });
  });

  it("asks first where everything is read and the result leaves the owner", () => {
    const task = newForm(ALEX, ALL);
    const all = withSources(task, { ...task.task.sources, workspace: true });
    expect(all.access.ask).toBe(true);
    expect(leftToDo({ ...all, task: { ...all.task, instructions: "x" } })).toEqual([]);
    const placed = { ...withResult(all, { to: "append", pageId: "pg1" }), access: { edit: "owner" as const, ask: false } };
    expect(bodyOf(placed).access).toEqual({ edit: "owner", ask: true });
    // With the result kept to the owner it is the person's choice.
    expect(bodyOf({ ...all, access: { edit: "owner", ask: false } }).access).toEqual({ edit: "owner", ask: false });
    // Nothing is asked without an AI step.
    expect(bodyOf({ ...task, kind: "message", access: { edit: "owner", ask: true } }).access).toEqual({ edit: "owner", ask: false });
  });

  it("turns Ask me first on when another result or another reader of it makes it required", () => {
    const task = newForm(ALEX, ALL);
    const everything = { ...task, task: { ...task.task, sources: { ...task.task.sources, workspace: true } } };
    expect(withResult(everything, { to: "append", pageId: "pg1" }).access.ask).toBe(true);
    const told = withTold(everything, { type: "notify", to: [{ kind: "users", userIds: ["u2"] }], title: "", body: "{{ai.text}}" });
    expect(told.access.ask).toBe(true);
    // Where it was required before and is turned off all the same, nothing turns it on again.
    const placed = { ...withResult(everything, { to: "append", pageId: "pg1" }), access: { edit: "owner" as const, ask: false } };
    expect(withResult(placed, { to: "append", pageId: "pg2" }).access.ask).toBe(false);
    expect(withResult(task, { to: "append", pageId: "pg1" }).access.ask).toBe(false);
  });

  it("edits the sources of fixed steps that begin with an AI step", () => {
    const task = newForm(ALEX, ALL);
    const steps = withKind({ ...task, task: { ...task.task, instructions: "Sum up." } }, "steps");
    const changed = withSources(steps, { ...NO_AI_SOURCES, web: true });
    expect(sourcesOf(changed)).toMatchObject({ web: true });
    expect(changed.steps[0]).toMatchObject({ sources: { web: true } });
    expect(sourcesOf({ ...steps, steps: [notify()] })).toBeNull();
  });
});

describe("what is left to do", () => {
  const base = newForm(ALEX, ALL);
  const properties: DatabaseProperty[] = [
    { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
    { id: "p_due", name: "Due", type: "date", config: {}, position: 1 },
  ];
  const keys = (form: RoutineForm, database?: { properties: DatabaseProperty[] }) => leftToDo(form, { database }).map((l) => `${l.section}:${l.key.replace("routine.left.", "")}`);

  it("asks for the columns of the kinds and of the rating, in a task and in fixed steps", () => {
    const rate = { propertyId: "" };
    const chosen = withResult({ ...base, task: { ...base.task, instructions: "Look." } }, { to: "rows", databaseId: "d", max: 5, values: {}, rate });
    expect(keys(chosen)).toEqual(["result:rating"]);
    expect(leftToDo(withKind(chosen, "steps"), {}).map((l) => [l.section, l.key])).toEqual([["what", "routine.left.rating"]]);
    expect(ratedDatabaseOf(chosen)).toBe("d");
    expect(ratedDatabaseOf(base)).toBeNull();
  });

  it("asks again for what is gone of a rating: a column, or the view of the entries rated anew", () => {
    const column = (id: string, type: DatabaseProperty["type"]) => ({ id, name: id, type, config: {}, position: 0 });
    const target = { properties: [column("n", "number"), column("why", "text"), column("day", "date"), column("state", "status")], views: [{ id: "v" }] as DatabaseData["views"] };
    const rate = { propertyId: "n", reasonId: "why", overId: "day", viewId: "v", marks: { propertyId: "state", liked: [], disliked: [] } };
    const chosen = withResult({ ...base, task: { ...base.task, instructions: "Look." } }, { to: "rows", databaseId: "d", max: 5, values: {}, rate });
    const left = (over: Partial<typeof target>, form = chosen) => leftToDo(form, { target: { ...target, ...over } }).map((l) => [l.section, l.key]);
    expect(left({})).toEqual([]);
    for (const id of ["n", "why", "day", "state"]) expect([id, left({ properties: target.properties.filter((p) => p.id !== id) })]).toEqual([id, [["result", "routine.left.rating"]]]);
    expect(left({ views: [] })).toEqual([["result", "routine.left.rateView"]]);
    expect(left({ views: [] }, withKind(chosen, "steps"))).toEqual([["what", "routine.left.rateView"]]);
    // Nothing is missing as long as the database, or its views, aren't known.
    expect(leftToDo(chosen, { target: { properties: target.properties } })).toEqual([]);
    expect(leftToDo(chosen, {})).toEqual([]);
  });

  it("lists the instruction, the message and the places that are not chosen", () => {
    expect(keys(base)).toEqual(["what:instructions"]);
    expect(keys(withKind(base, "message"))).toEqual(["what:message"]);
    expect(keys(withResult(base, { to: "rows", databaseId: "", max: 5, values: {} }))).toEqual(["what:instructions", "result:database"]);
    expect(keys(withResult(base, { to: "append", pageId: "" }))).toEqual(["what:instructions", "result:page"]);
    expect(keys(withResult(base, { to: "page", parentId: "", title: "" }))).toEqual(["what:instructions", "result:page"]);
  });

  it("does not ask for a message's words where there is a row to name", () => {
    const form = { ...withKind(base, "message"), when: { type: "row_added" as const }, databaseId: "db1" };
    expect(keys(form)).toEqual([]);
  });

  it("asks for the database and the column a trigger needs, and checks the column once the database is loaded", () => {
    const form: RoutineForm = { ...withKind(base, "message"), when: { type: "date_reached", propertyId: "" } };
    expect(keys(form)).toEqual(["when:database", "when:column"]);
    const chosen: RoutineForm = { ...form, databaseId: "db1", when: { type: "date_reached", propertyId: "p_title" } };
    expect(keys(chosen, { properties })).toEqual(["when:column"]);
    expect(keys({ ...chosen, when: { type: "date_reached", propertyId: "p_due" } }, { properties })).toEqual([]);
    expect(keys({ ...chosen, when: { type: "row_changed", propertyIds: ["p_gone"] } }, { properties })).toEqual(["when:column"]);
  });

  it("asks for a weekday, a place, people and whatever a step lacks", () => {
    const written = { ...base, task: { ...base.task, instructions: "x" } };
    expect(keys({ ...written, when: weekly({ weekdays: [] }) })).toEqual(["when:weekday"]);
    const nowhere: AutomationCondition = { ...(rain as Extract<AutomationCondition, { type: "weather" }>), place: { name: "", latitude: 0, longitude: 0 } };
    expect(keys({ ...written, when: weekly({ frequency: "daily" }), conditions: [nowhere] })).toEqual(["when:place"]);
    expect(keys({ ...written, conditions: [nowhere] })).toEqual(["more:place"]);
    expect(keys(withTold(written, { type: "notify", to: [], title: "" }))).toEqual(["told:person"]);

    const steps = (list: ButtonStep[]) => keys({ ...written, kind: "steps", steps: list });
    expect(steps([])).toEqual(["what:step"]);
    expect(steps([{ type: "add_row", databaseId: "", values: {}, open: false }, { type: "webhook", url: "" }])).toEqual(["what:database", "what:address"]);
    expect(steps([ai({ instructions: " " }), notify({ to: [] })])).toEqual(["what:instructions", "what:person"]);
    expect(steps([{ type: "update_row", values: {} }])).toEqual(["what:stepFits"]);
    // What an AI step reads of a row is left out without one, so it is not held against the routine.
    expect(steps([ai({ sources: { ...NO_AI_SOURCES, row: true } })])).toEqual([]);
  });

  const written: RoutineForm = { ...base, task: { ...base.task, instructions: "x" } };
  const fixed = (list: ButtonStep[], over: Partial<RoutineForm> = {}): RoutineForm => ({ ...written, kind: "steps", steps: list, ...over });

  it("asks who is told while people chosen by name are none", () => {
    const form = fixed([notify({ to: [{ kind: "users", userIds: [] }] })]);
    expect(automationSaveInput.safeParse({ ...bodyOf(form), name: "A routine" }).success).toBe(false);
    expect(keys(form)).toEqual(["what:person"]);
    // One missing thing, one line.
    expect(keys(fixed([notify({ to: [] })]))).toEqual(["what:person"]);
  });

  it("asks for the words of a notice in fixed steps as it does for those of a message", () => {
    // "Set fixed steps" from scratch, before anything is written.
    const started = withKind(base, "steps");
    expect(started.steps).toEqual([{ type: "notify", to: [runner], title: "" }]);
    expect(leftToDo(started)).toEqual(leftToDo(withKind(base, "message")));
    expect(keys(started)).toEqual(["what:message"]);
    const hook: ButtonStep = { type: "webhook", url: "https://example.org/hook" };
    const silent = notify({ title: " " });
    expect(keys(fixed([hook, silent]))).toEqual(["what:message"]);
    expect(keys(fixed([silent], { databaseId: "db1" }))).toEqual(["what:message"]);
    // Each of them, and one that tells nobody lacks its people too.
    expect(keys(fixed([silent, { ...silent }]))).toEqual(["what:message", "what:message"]);
    expect(keys(fixed([notify({ title: "", to: [] })]))).toEqual(["what:person", "what:message"]);
    for (const words of [{ title: "Hello" }, { title: "", body: "Look" }]) expect(keys(fixed([notify(words)]))).toEqual([]);
  });

  it("doesn't ask for the words of a notice that is called by its row, or by what a step before it wrote", () => {
    const silent = notify({ title: "" });
    expect(keys(fixed([silent, { type: "update_row", values: {} }], { databaseId: "db1", when: { type: "row_added" } }))).toEqual([]);
    const row: ButtonStep = { type: "add_row", databaseId: "db2", values: {}, open: false };
    expect(keys(fixed([row, silent]))).toEqual([]);
    expect(keys(fixed([silent, row]))).toEqual(["what:message"]);
  });

  it("asks where a new page goes in a routine of no database, which has no current page", () => {
    const page: ButtonStep = { type: "create_page", parentId: null, templateId: null, title: "", open: false };
    expect(keys(fixed([page]))).toEqual(["what:page"]);
    expect(keys(fixed([{ ...page, parentId: "pg1" }]))).toEqual([]);
    expect(keys(fixed([page], { databaseId: "db1" }))).toEqual([]);
    // Until the database is chosen, only that is asked for.
    expect(keys(fixed([page], { when: { type: "row_added" } }))).toEqual(["when:database"]);
  });

  it("does not call an AI step finished that gives a value without a name", () => {
    const form = fixed([ai({ output: { kind: "fields", fields: [{ name: "", type: "text", hint: "" }] } })]);
    expect(automationSaveInput.safeParse({ ...bodyOf(form), name: "A routine" }).success).toBe(false);
    expect(keys(form)).toEqual(["what:step"]);
  });

  it("does not call steps finished whose AI step is not the first", () => {
    expect(keys(fixed([notify(), ai()]))).toEqual(["what:step"]);
  });
});

describe("the rows drawn", () => {
  const rows = (form: RoutineForm) => rowsFor(form).join(" ");
  const personal = newForm(ALEX, ALL);

  it("follows the kind", () => {
    expect(rows(withKind(personal, "message"))).toBe("when what told more");
    expect(rows(personal)).toBe("when what read result told more");
    expect(rows({ ...personal, kind: "steps", steps: [notify()] })).toBe("when what more");
    expect(rows({ ...personal, kind: "steps", steps: [ai(), notify()] })).toBe("when what read more");
    expect(rows({ ...personal, kind: "steps", steps: [notify(), ai()] })).toBe("when what more");
  });

  it("adds Permissions to a database's routine only", () => {
    expect(rows({ ...withKind(personal, "message"), databaseId: "db1" })).toBe("when what told permissions more");
    expect(rows({ ...personal, databaseId: "db1" })).toBe("when what read result told permissions more");
    expect(rows(newForm(GUEST, NONE, { databaseId: "db1" }))).toBe("when what permissions more");
  });
});

describe("an unsaved routine without its database again", () => {
  it("keeps no condition, reading or right that needs one", () => {
    const form: RoutineForm = {
      ...newForm(ALEX, ALL, { databaseId: "db1" }),
      conditions: [rain, notDone],
      access: { edit: "editors", ask: true },
    };
    const read = withSources(form, { ...NO_AI_SOURCES, domains: [], row: true, rowUrl: "p_url", viewId: "v1", web: true });
    const without = withoutDatabase(read);
    expect(without).toMatchObject({ databaseId: null, conditions: [rain], access: { edit: "owner", ask: true } });
    expect(sourcesOf(without)).toMatchObject({ row: false, rowUrl: null, viewId: null, web: true });
  });
});

describe("what was typed while a save was on its way", () => {
  it("stays, with the id of the routine and the title its new page got", () => {
    const sent: RoutineForm = withResult({ ...newForm(ALEX, ALL), name: "Week" }, { to: "page", parentId: "p1", title: "" });
    const saved: RoutineForm = { ...withResult(sent, { to: "page", parentId: "p1", title: "Week {{today}}" }), id: "made" };
    const kept = keptAfterSave({ ...sent, name: "Week and month" }, saved, sent);
    expect(kept).toMatchObject({ id: "made", name: "Week and month", task: { result: { title: "Week {{today}}" } } });
  });
});

import { describe, expect, it } from "vitest";
import {
  AI_RUN_STEP_KINDS,
  AI_STEP_DATABASES_MAX,
  AI_STEP_PAGES_MAX,
  aiStepKey,
  askRequired,
  AUTOMATION_RUN_STATUSES,
  AUTOMATION_SKIP_REASONS,
  AUTOMATION_TRIGGERS,
  automationInput,
  automationSaveInput,
  automationTriggerSchema,
  BUTTON_STEP_TYPES,
  buttonStepSchema,
  isMessageKey,
  isRowTrigger,
  LEGACY_ACCESS,
  LOCALES,
  mustCheck,
  namesAiResult,
  NO_AI_SOURCES,
  portableAutomation,
  readsBeyondRow,
  resultStaysWithOwner,
  routineFormOf,
  runAutomationInput,
  scopeOf,
  startsOff,
  rowsEachMax,
  taskOf,
  taskSteps,
  templateAutomationProblem,
  templateFileAutomationSchema,
  withoutChosenSources,
  type AiStep,
  type AiStepSources,
  type AutomationTrigger,
  type ButtonStep,
  type NotifyStep,
} from "@whispmind/shared";
import { CATALOGUES } from "../../../packages/shared/src/i18n/index.js";
import { builtinTemplate } from "../src/gallery-builtins.js";

/*
 * What the server, the web app and the templates agree on about routines (packages/shared): the shapes that are stored,
 * the forms a list of steps can be shown in, and what the steps say about how far a run reads and whom it reaches.
 */

const ai = (over: Partial<Omit<AiStep, "type" | "sources">> & { sources?: Partial<AiStepSources> } = {}): AiStep => ({
  type: "ai",
  instructions: "Sum up what is new.",
  depth: "quick",
  output: { kind: "text" },
  ...over,
  sources: { ...NO_AI_SOURCES, ...over.sources },
});
const rows = (over: Partial<Extract<AiStep["output"], { kind: "rows" }>> = {}): AiStep["output"] => ({
  kind: "rows",
  databaseId: "ideas",
  max: 5,
  values: {},
  ...over,
});
const tell = (to: NotifyStep["to"] = [{ kind: "runner" }], over: Partial<NotifyStep> = {}): NotifyStep => ({
  type: "notify",
  to,
  title: "News",
  body: "{{ai.text}}",
  ...over,
});
const append = (over: Partial<Extract<ButtonStep, { type: "append_page" }>> = {}): ButtonStep => ({
  type: "append_page",
  pageId: "summary",
  content: "{{ai.text}}",
  ...over,
});
const newPage = (over: Partial<Extract<ButtonStep, { type: "create_page" }>> = {}): ButtonStep => ({
  type: "create_page",
  parentId: "reports",
  templateId: null,
  title: "Report {{today}}",
  content: "{{ai.text}}",
  open: false,
  ...over,
});
const addRow: ButtonStep = { type: "add_row", databaseId: "ideas", values: { name: "Weekly review" }, open: false };
const updateRow: ButtonStep = { type: "update_row", values: { summary: "{{ai.text}}" } };
const webhook: ButtonStep = { type: "webhook", url: "https://example.org/hook" };
const alex: NotifyStep["to"] = [{ kind: "users", userIds: ["alex"] }];

/** The two routines with an AI step that come with the ready-made hub: a weekly summary, and ideas from the web. */
const hub = builtinTemplate("hub", "en").automations!.filter((a) => a.steps[0]?.type === "ai");
const hubSummary = hub.find((a) => (a.steps[0] as AiStep).output.kind === "text")!.steps;
const hubIdeas = hub.find((a) => (a.steps[0] as AiStep).output.kind === "rows")!.steps;

describe("the triggers of a routine", () => {
  const schedule = {
    type: "schedule",
    frequency: "weekly",
    interval: 2,
    weekdays: [5],
    monthDay: 1,
    time: "16:00",
    timeZone: "Europe/Paris",
    startDate: "2026-11-02",
    endDate: null,
  };
  const stored: Record<string, unknown>[] = [
    { type: "row_added" },
    { type: "row_added", from: ["form", "integration"] },
    { type: "property_changed", propertyId: "status", to: null },
    { type: "property_changed", propertyId: "status", to: "done", from: ["person"] },
    { type: "date_reached", propertyId: "due" },
    { type: "date_reached", propertyId: "due", offset: { n: 1, unit: "days" }, time: "07:30" },
    schedule,
    { ...schedule, frequency: "monthly", interval: 3, weekdays: [], endDate: "2027-06-30" },
    { type: "row_removed" },
    { type: "row_removed", from: ["agent"] },
  ];

  it("reads every shape stored so far as it is, and the two new ones", () => {
    for (const trigger of stored) expect(automationTriggerSchema.parse(trigger)).toStrictEqual(trigger);
    // Saved before a column's change could name a value.
    expect(automationTriggerSchema.parse({ type: "property_changed", propertyId: "status" })).toStrictEqual({
      type: "property_changed",
      propertyId: "status",
      to: null,
    });

    expect(automationTriggerSchema.parse({ type: "manual" })).toStrictEqual({ type: "manual" });
    expect(automationTriggerSchema.parse({ type: "row_changed" })).toStrictEqual({ type: "row_changed", propertyIds: [] });
    const some = { type: "row_changed", propertyIds: ["status", "due"], from: ["integration"] };
    expect(automationTriggerSchema.parse(some)).toStrictEqual(some);
    expect(automationTriggerSchema.safeParse({ type: "row_changed", propertyIds: Array.from({ length: 11 }, (_, i) => `p${i}`) }).success).toBe(false);
  });

  it("keeps the older types in their place, the new ones last", () => {
    const types = automationTriggerSchema.options.map((option) => option.shape.type.value);
    expect(types).toEqual(["row_added", "property_changed", "date_reached", "schedule", "row_removed", "manual", "row_changed"]);
    expect([...AUTOMATION_TRIGGERS]).toEqual(types);
  });

  it("tells which ones a change to a row sets off", () => {
    const about = [...stored, { type: "manual" }, { type: "row_changed" }]
      .map((trigger) => automationTriggerSchema.parse(trigger))
      .filter((trigger) => isRowTrigger(trigger));
    expect([...new Set(about.map((trigger) => trigger.type))]).toEqual(["row_added", "property_changed", "row_removed", "row_changed"]);
  });
});

describe("the steps of a routine", () => {
  it("keep their order: an agent is offered the first three by their place", () => {
    const types = ["add_row", "update_row", "create_page", "open", "webhook", "notify", "append_page", "ai"];
    expect(buttonStepSchema.options.map((option) => option.shape.type.value)).toEqual(types);
    expect([...BUTTON_STEP_TYPES]).toEqual(types);
  });

  it("read what was saved before there were chosen pages and databases, adding nothing to it", () => {
    const before = { type: "ai", instructions: "Sum up.", sources: { ...NO_AI_SOURCES, web: true }, depth: "quick", output: { kind: "text" } };
    const read = buttonStepSchema.parse(before);
    expect(read).toStrictEqual(before);
    expect(scopeOf([read])).toEqual({ pages: [], databases: [] });
    expect(scopeOf([tell()])).toEqual({ pages: [], databases: [] });
    expect(scopeOf([])).toEqual({ pages: [], databases: [] });
  });

  it("take a few chosen pages and databases, by id", () => {
    const chosen = (sources: Record<string, unknown>) => buttonStepSchema.safeParse({ type: "ai", instructions: "Sum up.", sources });
    const read = chosen({ pages: [{ id: "notes" }, { id: "reports", subpages: true }], databases: [{ id: "ideas" }, { id: "tasks", viewId: "open" }] });
    expect(scopeOf([read.data!])).toEqual({
      pages: [
        { id: "notes", subpages: false },
        { id: "reports", subpages: true },
      ],
      databases: [
        { id: "ideas", viewId: null },
        { id: "tasks", viewId: "open" },
      ],
    });
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `id${i}` }));
    expect(chosen({ pages: many(AI_STEP_PAGES_MAX), databases: many(AI_STEP_DATABASES_MAX) }).success).toBe(true);
    expect(chosen({ pages: many(AI_STEP_PAGES_MAX + 1) }).success).toBe(false);
    expect(chosen({ databases: many(AI_STEP_DATABASES_MAX + 1) }).success).toBe(false);
  });

  it("read a notify step without its newer choices as it is, and keep them when they are there", () => {
    const plain = { type: "notify", to: [{ kind: "runner" }], title: "News" };
    expect(buttonStepSchema.parse(plain)).toStrictEqual(plain);
    const chosen = { ...plain, when: "changed", quiet: true };
    expect(buttonStepSchema.parse(chosen)).toStrictEqual(chosen);
    expect(buttonStepSchema.safeParse({ ...plain, when: "never" }).success).toBe(false);
  });
});

describe("the form a routine's steps are shown in", () => {
  /** A field a later version adds, which no form here knows. */
  const later = <T extends object>(value: T): T => ({ ...value, later: 1 });

  const cases: [name: string, steps: ButtonStep[], form: "message" | "task" | "steps"][] = [
    // The short forms.
    ["a message", [tell(undefined, { body: "Bring the list." })], "message"],
    ["a message to other people, only after a change", [tell(alex, { when: "changed" })], "message"],
    ["a message without a text", [{ type: "notify", to: [{ kind: "runner" }], title: "" }], "message"],
    ["a task that only answers", [ai()], "task"],
    ["a task into a message", [ai(), tell()], "task"],
    ["a task into new rows", [ai({ output: rows() })], "task"],
    ["a task into new rows, told", [ai({ output: rows({ max: 3, values: { status: "new" } }) }), tell(alex, { body: "{{result}}" })], "task"],
    ["a task at the end of a page", [ai(), append()], "task"],
    ["a task at the end of a page, told", [ai(), append(), tell()], "task"],
    ["a task on a new page", [ai(), newPage()], "task"],
    ["a task on a new page, told", [ai(), newPage({ title: "" }), tell()], "task"],
    ["the hub's weekly summary", hubSummary, "task"],
    ["the hub's ideas from the web", hubIdeas, "task"],
    // Values without a control are carried, not dropped.
    ["a depth", [ai({ depth: "checked" }), append()], "task"],
    ["websites to search", [ai({ sources: { web: true, domains: ["example.org"] } }), tell()], "task"],
    ["everything else it may read", [ai({ sources: { row: true, rowUrl: "link", viewId: "open", workspace: true } }), tell()], "task"],
    [
      "chosen pages and databases",
      [ai({ sources: { pages: [{ id: "notes", subpages: true }], databases: [{ id: "tasks", viewId: "open" }] } }), append()],
      "task",
    ],
    ["rows for each kind", [ai({ output: rows({ each: { propertyId: "kind", optionIds: ["music", "food"] } }) }), tell()], "task"],
    [
      "rows for all kinds, rated by what their owner likes",
      [
        ai({
          sources: { web: true, about: true },
          output: rows({
            each: { propertyId: "kind" },
            rate: { propertyId: "rating", reasonId: "why", viewId: "best", overId: "day", marks: { propertyId: "kind", liked: ["music"], disliked: [] } },
          }),
        }),
      ],
      "task",
    ],
    ["told only after a change", [ai({ output: rows() }), tell(undefined, { when: "changed" })], "task"],
    ["told quietly", [ai(), append(), tell(undefined, { quiet: true })], "task"],
    // Each choice by itself, wherever it can stand.
    ["a message that may have nothing to say", [ai({ output: { kind: "text", mayBeEmpty: true } }), tell()], "task"],
    ["a text for a page that may be none", [ai({ output: { kind: "text", mayBeEmpty: true } }), append()], "task"],
    ["a new page only when there is something for it", [ai({ output: { kind: "text", mayBeEmpty: true } }), newPage(), tell()], "task"],
    ["rows of the next four weeks", [ai({ output: rows({ within: 28 }) })], "task"],
    ["one story of several websites", [ai({ output: rows({ oneStory: true }) })], "task"],
    ["only new entries rated", [ai({ output: rows({ rate: { propertyId: "rating", onlyNew: true } }) })], "task"],
    ["a message that adds up during the day", [tell(undefined, { daily: true })], "message"],
    ["told once for the day", [ai({ output: rows() }), tell(alex, { body: "{{result}}", daily: true })], "task"],
    ["told with a field of a later version", [ai(), later(tell())], "task"],
    // Near misses: shown as fixed steps, whole.
    ["no steps", [], "steps"],
    ["two messages", [tell(), tell(alex)], "steps"],
    ["a task with two messages", [ai(), tell(), tell(alex)], "steps"],
    ["a message before the page", [ai(), tell(), append()], "steps"],
    ["the end of the current page", [ai(), append({ pageId: null })], "steps"],
    ["words around the text", [ai(), append({ content: "News: {{ai.text}}" })], "steps"],
    ["the text and its sources", [ai(), newPage({ content: "{{ai.text}}\n\n{{ai.sources}}" })], "steps"],
    ["a new page without a text", [ai(), newPage({ content: undefined })], "steps"],
    ["a new page under the current one", [ai(), newPage({ parentId: null })], "steps"],
    ["a title by the model", [ai(), newPage({ title: "{{ai.text}}" })], "steps"],
    ["a title by the model, written another way", [ai(), newPage({ title: "Report {{ AI.count }}" })], "steps"],
    ["a page that opens", [ai(), newPage({ open: true })], "steps"],
    ["a page from a template", [ai(), newPage({ templateId: "letter" })], "steps"],
    ["values of the model", [ai({ output: { kind: "fields", fields: [{ name: "Place", type: "text", hint: "" }] } }), updateRow], "steps"],
    ["values of the model, only told", [ai({ output: { kind: "fields", fields: [{ name: "Place", type: "text", hint: "" }] } }), tell()], "steps"],
    ["new rows and a page", [ai({ output: rows() }), append()], "steps"],
    ["two places", [ai(), append(), newPage()], "steps"],
    ["another step", [ai(), updateRow], "steps"],
    ["another step after the message", [ai(), tell(), webhook], "steps"],
    ["a step before the task", [addRow, ai()], "steps"],
    ["steps without AI", [addRow, tell()], "steps"],
    ["one step that is no message", [addRow], "steps"],
    ["a task with a field of a later version", [later(ai()), append()], "steps"],
    ["an output with a field of a later version", [ai({ output: later(rows()) })], "steps"],
    ["a place with a field of a later version", [ai(), later(append())], "steps"],
    ["a new page with a field of a later version", [ai(), later(newPage())], "steps"],
  ];

  it.each(cases)("%s", (_name, steps, form) => {
    const before = structuredClone(steps);
    expect(routineFormOf(steps)).toBe(form);
    const task = taskOf(steps);
    expect(task === null).toBe(form !== "task");
    // Never a third outcome: no form, or one that gives back the very same steps.
    if (task) expect(taskSteps(task)).toStrictEqual(steps);
    expect(steps).toStrictEqual(before);
  });

  it("is read back by the server as it was stored, without a word added", () => {
    for (const [name, steps] of cases) {
      if (name.includes("later version") || !steps.length) continue;
      const stored = JSON.parse(JSON.stringify(steps)) as ButtonStep[];
      const read = automationInput.parse({ trigger: { type: "manual" }, steps: stored }).steps;
      expect(read, name).toStrictEqual(stored);
      const task = taskOf(read);
      if (task) expect(JSON.parse(JSON.stringify(taskSteps(task))), name).toStrictEqual(stored);
    }
  });

  it("gives a task's parts by name", () => {
    expect(taskOf([ai(), append(), tell()])).toMatchObject({
      instructions: "Sum up what is new.",
      depth: "quick",
      result: { to: "append", pageId: "summary" },
      told: tell(),
    });
    expect(taskOf([ai(), newPage()])).toMatchObject({ result: { to: "page", parentId: "reports", title: "Report {{today}}" }, told: null });
    expect(taskOf([ai({ output: rows({ max: 3 }) })])).toMatchObject({ result: { to: "rows", databaseId: "ideas", max: 3, values: {} } });
    expect(taskOf([ai(), tell()])).toMatchObject({ result: { to: "message" } });
  });

  it("reads the same steps whatever the order of their keys", () => {
    const { type, ...rest } = append() as Extract<ButtonStep, { type: "append_page" }>;
    expect(routineFormOf([ai(), { ...rest, type }])).toBe("task");
  });

  it("finds a variable of the model however it is written", () => {
    for (const text of ["{{ai.text}}", "x {{ ai.count }}", "{{AI.field.Place}}", "{{{ai.sources}}}"]) expect(namesAiResult(text), text).toBe(true);
    for (const text of [undefined, "", "ai.text", "{{today}}", "{{row.ai.text}}", "{{aim}}"]) expect(namesAiResult(text), String(text)).toBe(false);
  });
});

describe("how far a routine reads, and whom its result reaches", () => {
  const people: NotifyStep["to"] = [{ kind: "people", propertyId: "owner", fallback: "runner" }];
  const pages = { pages: [{ id: "notes", subpages: false }] };
  const databases = { databases: [{ id: "tasks", viewId: null }] };
  const table: [name: string, steps: ButtonStep[], stays: boolean, beyond: boolean, check: boolean, ask: boolean, off: boolean][] = [
    ["the hub's weekly summary: a view, told to the owner", hubSummary, true, true, false, false, true],
    ["the hub's ideas from the web, as new rows", hubIdeas, false, false, false, false, true],
    ["its row, into a cell of it", [ai({ sources: { row: true, rowUrl: "link" } }), updateRow], false, false, false, false, true],
    ["a view, into a cell", [ai({ sources: { row: true, viewId: "open" } }), updateRow], false, true, true, false, true],
    ["the web, to the owner", [ai({ sources: { web: true } }), tell()], true, false, false, false, true],
    ["chosen pages, to the owner", [ai({ sources: pages }), tell()], true, true, false, false, true],
    ["chosen pages, to a page", [ai({ sources: pages }), append()], false, true, true, false, true],
    ["chosen databases, as new rows", [ai({ sources: databases, output: rows() })], false, true, true, false, true],
    ["lists with nothing chosen", [ai({ sources: { pages: [], databases: [] } }), append()], false, false, false, false, true],
    ["chosen pages, to the owner and Alex", [ai({ sources: pages }), tell([{ kind: "runner" }, ...alex])], false, true, true, false, true],
    ["chosen pages, to a column of people", [ai({ sources: pages }), tell(people)], false, true, true, false, true],
    ["everything, to the owner", [ai({ sources: { workspace: true } }), tell()], true, true, false, false, true],
    ["everything, kept in the run", [ai({ sources: { workspace: true } })], true, true, false, false, true],
    ["everything, to a page", [ai({ sources: { workspace: true } }), append(), tell()], false, true, true, true, true],
    ["everything, as new rows", [ai({ sources: { workspace: true }, output: rows() }), tell()], false, true, true, true, true],
    ["everything, to Alex", [ai({ sources: { workspace: true } }), tell(alex)], false, true, true, true, true],
    ["everything, to an address", [ai({ sources: { workspace: true } }), webhook], false, true, true, true, true],
    ["a message to the owner", [tell()], false, false, false, false, false],
    ["a message to Alex", [tell(alex)], false, false, false, false, true],
    ["a message to a column of people", [tell(people)], false, false, false, false, true],
    ["a message to the owner and Alex", [tell([{ kind: "runner" }, ...alex])], false, false, false, false, true],
    ["a row, and a message to the owner", [addRow, tell()], false, false, false, false, false],
    ["a row, and an address", [addRow, webhook], false, false, false, false, true],
    ["a page added to", [append({ content: "Checked on {{today}}" })], false, false, false, false, false],
    ["no steps", [], false, false, false, false, false],
  ];

  it.each(table)("%s", (_name, steps, stays, beyond, check, ask, off) => {
    expect({
      stays: resultStaysWithOwner(steps),
      beyond: readsBeyondRow(steps),
      check: mustCheck(steps),
      ask: askRequired(steps),
      off: startsOff(steps),
    }).toEqual({ stays, beyond, check, ask, off });
  });
});

describe("saving a routine", () => {
  const input = { trigger: { type: "manual" }, steps: [tell()] };

  it("leaves it to the server whether it is on, where templates keep their default", () => {
    expect(automationInput.parse(input).enabled).toBe(true);
    const saved = automationSaveInput.parse(input);
    expect(saved.enabled).toBeUndefined();
    expect(saved.access).toBeUndefined();
    expect(automationSaveInput.parse({ ...input, enabled: false, access: LEGACY_ACCESS })).toMatchObject({
      enabled: false,
      access: { edit: "editors", ask: false },
    });
  });

  it("adds nothing to steps from before there were kinds, ratings and a text about oneself", () => {
    const before = { type: "ai", instructions: "Look for news.", sources: { ...NO_AI_SOURCES, web: true }, depth: "quick", output: rows() };
    expect(automationInput.parse({ ...input, steps: [before] }).steps).toStrictEqual([before]);
    // Ten kinds at most, at least one, and 30 rows in all: more kinds, fewer rows of each.
    const each = (optionIds: string[]) => automationInput.safeParse({ ...input, steps: [{ ...before, output: rows({ each: { propertyId: "kind", optionIds } }) }] }).success;
    expect([each([]), each(["a"]), each(Array.from({ length: 11 }, (_, i) => `k${i}`))]).toEqual([false, true, false]);
    expect([1, 3, 4, 5, 6, 10, 0].map(rowsEachMax)).toEqual([10, 10, 7, 6, 5, 3, 10]);
  });

  it("takes each newer choice as true or a number, or left out, and nothing else", () => {
    const takes = (...steps: unknown[]) => automationInput.safeParse({ ...input, steps }).success;
    const step = (output: unknown) => ({ type: "ai", instructions: "Look for news.", output });
    expect([1, 28, 366].map((within) => takes(step({ ...rows(), within })))).toEqual([true, true, true]);
    expect([0, 367, 1.5, "28", null].map((within) => takes(step({ ...rows(), within })))).toEqual([false, false, false, false, false]);
    const flags = (value: unknown) => [
      takes(step({ kind: "text", mayBeEmpty: value })),
      takes(step({ ...rows(), oneStory: value })),
      takes(step({ ...rows(), rate: { propertyId: "rating", onlyNew: value } })),
      takes({ ...tell(), daily: value }),
    ];
    expect(flags(true)).toEqual([true, true, true, true]);
    expect(flags(false)).toEqual([false, false, false, false]);
  });

  it("takes who may change it whole, and nothing more", () => {
    for (const access of [{ edit: "owner" }, { edit: "everyone", ask: false }, { edit: "owner", ask: true, run: true }, null])
      expect(automationSaveInput.safeParse({ ...input, access }).success).toBe(false);
  });

  it("runs once more, or as a trial", () => {
    expect(runAutomationInput.parse({})).toEqual({});
    expect(runAutomationInput.parse({ runId: "r1" })).toEqual({ runId: "r1" });
    expect(runAutomationInput.parse({ trial: true, rowId: "row1" })).toEqual({ trial: true, rowId: "row1" });
  });
});

describe("a routine in a copy or a template file", () => {
  const chosen = { pages: [{ id: "notes", subpages: true }], databases: [{ id: "tasks", viewId: "open" }] };

  it("loses the pages and databases its owner chose, and who may change it", () => {
    const steps = [ai({ sources: { web: true, ...chosen } }), append(), tell([{ kind: "runner" }, ...alex])];
    const original = { name: "Weekly summary", access: { edit: "owner", ask: true }, conditions: [], steps };
    const before = structuredClone(original);
    const kept = portableAutomation(original)!;
    expect(kept).toStrictEqual({ name: "Weekly summary", conditions: [], steps: [ai({ sources: { web: true } }), append(), tell()] });
    expect(scopeOf(kept.steps)).toEqual({ pages: [], databases: [] });
    expect(original).toStrictEqual(before);
  });

  it("keeps any other step as it is", () => {
    for (const step of [ai({ sources: { row: true } }), addRow, append(), tell(alex)]) expect(withoutChosenSources(step)).toBe(step);
    expect(withoutChosenSources(ai({ sources: { row: true, pages: [], databases: [] } }))).toStrictEqual(ai({ sources: { row: true } }));
    // What its owner wrote about themselves is theirs; which kinds and what rating it has goes with the columns.
    const rated = ai({ sources: { web: true }, output: rows({ each: { propertyId: "kind" }, rate: { propertyId: "rating" } }) });
    expect(withoutChosenSources(ai({ ...rated, sources: { web: true, about: true } }))).toStrictEqual(rated);
  });

  it("loses the web pages its owner named to be read at every run, and keeps the websites it is limited to", () => {
    const sources = { web: true, domains: ["example.org"], addresses: ["https://example.org/pool/hours", "https://example.org/pool/prices"] };
    const kept = portableAutomation({ name: "Pool", conditions: [], steps: [ai({ sources }), tell()] })!;
    expect(kept.steps).toStrictEqual([ai({ sources: { web: true, domains: ["example.org"] } }), tell()]);
    expect(JSON.stringify(kept)).not.toContain("/pool/");
    // An empty list goes too, and one that was never there changes nothing.
    expect(withoutChosenSources(ai({ sources: { web: true, addresses: [] } }))).toStrictEqual(ai({ sources: { web: true } }));
    const plain = ai({ sources: { web: true, domains: ["example.org"] } });
    expect(withoutChosenSources(plain)).toBe(plain);
    // In its own place it is the task in words it was: the short form carries the list, and gives the same steps back.
    const steps = [ai({ sources }), tell()];
    expect(routineFormOf(steps)).toBe("task");
    expect(taskSteps(taskOf(steps)!)).toStrictEqual(steps);
    // The list has five places, and an address the length of one.
    const five = Array.from({ length: 5 }, (_, i) => `https://example.org/${i}`);
    expect(buttonStepSchema.safeParse(ai({ sources: { web: true, addresses: five } })).success).toBe(true);
    expect(buttonStepSchema.safeParse(ai({ sources: { web: true, addresses: [...five, "https://example.org/5"] } })).success).toBe(false);
    expect(buttonStepSchema.safeParse(ai({ sources: { web: true, addresses: [`https://example.org/${"a".repeat(2048)}`] } })).success).toBe(false);
    expect((buttonStepSchema.parse(ai({ sources: { web: true } })) as AiStep).sources).not.toHaveProperty("addresses");
  });

  it("is refused by a file that brings them", () => {
    const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const [database, status, notes] = [uuid(1), uuid(2), uuid(3)];
    const file = {
      pages: [
        { id: database, kind: "database" },
        { id: notes, kind: "page" },
      ],
      properties: [{ id: status, databaseId: database, name: "Status", type: "text", config: {} }],
      views: [],
      files: [],
    } as unknown as Parameters<typeof templateAutomationProblem>[0];
    const automation = (over: Record<string, unknown> = {}) => ({
      id: uuid(9),
      databaseId: database,
      trigger: { type: "row_added" },
      steps: [tell()],
      ...over,
    });
    const problem = (over: { trigger?: AutomationTrigger; steps?: ButtonStep[]; conditions?: unknown[] }) =>
      templateAutomationProblem(file, templateFileAutomationSchema.parse(automation(over)));

    expect(templateFileAutomationSchema.safeParse(automation()).success).toBe(true);
    for (const access of [LEGACY_ACCESS, { edit: "owner", ask: true }, null])
      expect(templateFileAutomationSchema.safeParse(automation({ access })).success).toBe(false);

    // Even pages of the file itself: what a run reads is chosen by whoever it runs as.
    expect(problem({ steps: [ai({ sources: { web: true } }), tell()] })).toBeNull();
    expect(problem({ steps: [ai({ sources: { pages: [{ id: notes, subpages: false }] } }), tell()] })).toBe("Routine step not allowed in a file");
    expect(problem({ steps: [ai({ sources: { databases: [{ id: database, viewId: null }] } }), tell()] })).toBe("Routine step not allowed in a file");

    expect(problem({ steps: [ai({ sources: { web: true, about: true } }), tell()] })).toBe("Routine step not allowed in a file");
    // Nor an address to read at every run: a file never has the server of whoever uses it ask for a page.
    const named = ai({ sources: { web: true, addresses: ["https://example.org/pool/hours"] } });
    expect(problem({ steps: [named, tell()] })).toBe("Routine step not allowed in a file");
    expect(problem({ steps: [ai({ sources: { web: true, domains: ["example.org"], addresses: [] } }), tell()] })).toBeNull();

    // The kinds that are looked for and the rating name columns, options and a view of the database the rows go to.
    const [kind, music, rating, day, best] = [uuid(4), uuid(5), uuid(6), uuid(8), uuid(10)];
    file.properties.push(
      { id: kind, databaseId: database, name: "Kind", type: "select", config: { options: [{ id: music, name: "Music", color: "blue" }] }, position: 1 },
      { id: rating, databaseId: database, name: "Rating", type: "number", config: {}, position: 2 },
      { id: day, databaseId: database, name: "Date", type: "date", config: {}, position: 3 },
    );
    file.views.push({ id: best, databaseId: database, name: "Best first", type: "table", config: {}, position: 0, ownerPageId: null, ownerBlockId: null } as never);
    const finds = (over: object) => problem({ steps: [ai({ output: rows({ databaseId: database, ...over }) })] });
    const rate = { propertyId: rating, reasonId: status, viewId: best, overId: day, marks: { propertyId: kind, liked: [music], disliked: [] } };
    expect(finds({ each: { propertyId: kind, optionIds: [music] }, rate })).toBeNull();
    for (const over of [
      { each: { propertyId: "kind" } },
      { each: { propertyId: kind, optionIds: ["music"] } },
      { rate: { ...rate, propertyId: "rating" } },
      { rate: { ...rate, reasonId: "why" } },
      { rate: { ...rate, viewId: "best" } },
      { rate: { ...rate, overId: "day" } },
      { rate: { ...rate, marks: { propertyId: "kind", liked: [], disliked: [] } } },
      { rate: { ...rate, marks: { propertyId: kind, liked: [], disliked: ["theatre"] } } },
    ])
      expect(finds(over), JSON.stringify(over)).toBe("Routine outside the file");

    // The new triggers are held to the rules of the others: columns of the file, and no row where there is none.
    const update: ButtonStep = { type: "update_row", values: { [status]: "seen" } };
    expect(problem({ trigger: { type: "row_changed", propertyIds: [status] }, steps: [update] })).toBeNull();
    expect(problem({ trigger: { type: "row_changed", propertyIds: [uuid(7)] } })).toBe("Routine outside the file");
    expect(problem({ trigger: { type: "manual" } })).toBeNull();
    expect(problem({ trigger: { type: "manual" }, steps: [update] })).toBe("Routine step needs a row");
    const condition = { type: "row", filter: { mode: "and", children: [{ propertyId: status, operator: "is_empty" }] } };
    expect(problem({ trigger: { type: "row_changed", propertyIds: [] }, conditions: [condition] })).toBeNull();
    expect(problem({ trigger: { type: "manual" }, conditions: [condition] })).toBe("Routine condition needs a row");
  });
});

describe("the texts of routines", () => {
  it("name every trigger, state, reason and step the code looks up", () => {
    for (const type of AUTOMATION_TRIGGERS) expect([type, isMessageKey(`automation.trigger.${type}`)]).toEqual([type, true]);
    // These show nothing of their own: how the run went, or why it was skipped, says it.
    const silent = ["ok", "error", "skipped"];
    for (const status of AUTOMATION_RUN_STATUSES) expect([status, isMessageKey(`automation.state.${status}`)]).toEqual([status, !silent.includes(status)]);
    for (const reason of AUTOMATION_SKIP_REASONS)
      expect([reason, isMessageKey(reason === "nothing" ? "automation.skipped" : `automation.skip.${reason}`)]).toEqual([reason, true]);
    for (const kind of AI_RUN_STEP_KINDS) expect([kind, isMessageKey(aiStepKey(kind))]).toEqual([kind, true]);
    expect(AI_RUN_STEP_KINDS.indexOf("read_sources")).toBe(AI_RUN_STEP_KINDS.indexOf("read_databases") + 1);
  });

  it("name each starter in words that fit a routine's name", () => {
    for (const id of ["times", "remind", "added", "weekly", "rain", "web", "summary"]) {
      for (const locale of LOCALES) {
        const name = CATALOGUES[locale][`routine.starter.${id}` as keyof (typeof CATALOGUES)["en"]];
        expect([id, locale, automationInput.shape.name.safeParse(name).success]).toEqual([id, locale, true]);
      }
    }
  });
});

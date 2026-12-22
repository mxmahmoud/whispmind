import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type Automation, type AutomationTrigger, type RoutineSummary } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { ApiError } from "../src/lib/api";
import { secondLine } from "../src/routines/listText";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import {
  address, all, automation, button, choose, chosen, click, doc, draw, one, openRows, radio, rows, section, setup, standIn, status, store, summary, teardown, toggleRow, type, value,
} from "./routineStandIn";

const close = vi.fn();

beforeEach(() => {
  setup();
  close.mockClear();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
  setLocaleResolver(() => "en");
});

const create = (props: Partial<Parameters<typeof RoutineEditor>[0]> = {}) => draw(<RoutineEditor id="new" onClose={close} {...props} />);
const open = async (stored: Automation, at = `/routines/${stored.id}`) => {
  store(stored);
  await draw(<RoutineEditor id={stored.id} onClose={close} />, at);
};
const name = () => one("[data-routine-name]");
const save = () => click(one("[data-routine-save]"));
const menu = async (entry: "run-now" | "delete") => {
  await click(one("[data-routine-menu]"));
  await click(one(`[data-routine-${entry}]`));
};
const theSwitch = () => one("[role='switch']");
const body = () => standIn.calls.filter((c) => c.method !== "GET").at(-1)!.body;
/** Writes a message's title, through the row. */
const writeTitle = async (text: string) => {
  if (openRows()[0] !== "what") await toggleRow("what");
  await type(all("input", section("what")).find((i) => i.getAttribute("aria-label") === t("routine.what.title")), text);
};

describe("a new routine", () => {
  it("has every row closed, the name in focus, and nothing of a saved one", async () => {
    await create();
    expect(one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("new");
    expect(doc.activeElement).toBe(name());
    expect(rows()).toEqual(["when", "what", "read", "result", "told", "more"]);
    expect(openRows()).toEqual([]);
    for (const absent of ["[role='switch']", "[data-routine-menu]", "[role='tab']", "[data-routine-status]"]) expect(all(absent)).toHaveLength(0);
    expect(all("button", one("[data-overlay-actions]")).map((b) => b.textContent)).toEqual([t("common.cancel"), t("common.save")]);
    expect(summary()).toContain(t("routine.sentence.left", { count: 1 }));
    expect(value("what")).toBe(t("routine.left.instructions"));
    expect(one("[data-routine-value]", section("what")).getAttribute("class")).toContain("text-amber-700");
  });

  it("starts as a message without AI", async () => {
    standIn.ai = false;
    await create();
    expect(rows()).toEqual(["when", "what", "told", "more"]);
  });

  it("of a database has the permissions before the other options", async () => {
    await create({ databaseId: "db1" });
    expect(rows()).toEqual(["when", "what", "read", "result", "told", "permissions", "more"]);
  });

  it("opens one row at a time", async () => {
    await create();
    await toggleRow("when");
    expect(openRows()).toEqual(["when"]);
    await toggleRow("what");
    expect(openRows()).toEqual(["what"]);
    await toggleRow("what");
    expect(openRows()).toEqual([]);
  });

  it("shows what a starter leaves blank, and drops it as it is filled in", async () => {
    standIn.ai = false;
    await create({ starter: "times" });
    expect(value("what")).toBe(t("routine.left.message"));
    expect(one("[data-routine-left]").textContent.trim()).toBe(t("routine.sentence.left", { count: 1 }));
    await writeTitle("Water the plants");
    await toggleRow("what");
    expect(value("what")).toBe(t("routine.line.message"));
    expect(all("[data-routine-left]")).toHaveLength(0);
  });
});

describe("saving", () => {
  it("saves a message that tells only its owner as on, and stays with the switch, menu, tabs and status", async () => {
    standIn.ai = false;
    await create();
    await type(name(), "Plants");
    await writeTitle("Water the plants");
    await save();
    const [post] = standIn.sent("POST");
    expect(post!.path).toBe("/automations");
    expect(post!.body).toMatchObject({ name: "Plants", enabled: true, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Water the plants" }], access: { edit: "owner", ask: false } });
    expect(address()).toBe("/routines/made");
    expect(one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("made");
    expect(all("[role='switch']")).toHaveLength(1);
    expect(all("[data-routine-menu]")).toHaveLength(1);
    expect(all("[role='tab']").map((tab) => tab.getAttribute("data-routine-tab"))).toEqual(["settings", "history"]);
    expect(close).not.toHaveBeenCalled();
  });

  it("saves a task as off and says so, to its database", async () => {
    await create({ databaseId: "db1" });
    await toggleRow("what");
    await type(all("textarea", section("what"))[0], "Sum up the week");
    await save();
    const [post] = standIn.sent("POST");
    expect(post!.path).toBe("/databases/db1/automations");
    expect(post!.body.enabled).toBe(false);
    expect(post!.body.steps[0]).toMatchObject({ type: "ai", instructions: "Sum up the week" });
    expect(status()).toBe(t("routine.editor.savedOff"));
  });

  it("saves one that runs only by hand as on, with Run now in the switch's place", async () => {
    standIn.ai = false;
    await create();
    await toggleRow("when");
    await choose(radio("manual"));
    await writeTitle("Go");
    await save();
    expect(body()).toMatchObject({ enabled: true, trigger: { type: "manual" } });
    expect(all("[role='switch']")).toHaveLength(0);
    expect(all("[data-routine-run-now]")).toHaveLength(1);
    expect(status()).toBe(t("routine.editor.manual"));
  });

  it("saves fixed steps as they are", async () => {
    standIn.user = { ...standIn.user, role: "guest" };
    await create({ databaseId: "db1" });
    await save();
    expect(body()).toMatchObject({ enabled: false, steps: [{ type: "add_row", databaseId: "db1" }] });
    expect(body()).not.toHaveProperty("access");
  });

  it("shows a refusal at its row and keeps what was typed", async () => {
    standIn.ai = false;
    await create();
    await type(name(), "Plants");
    await writeTitle("Water");
    await toggleRow("what");
    standIn.refusal = new ApiError(400, "no_weekday", "Choose a weekday.");
    await save();
    expect(openRows()).toEqual(["when"]);
    expect(one("[role='alert']", section("when")).textContent).toBe("Choose a weekday.");
    expect(name().getAttribute("value") ?? name().value).toBe("Plants");
    await toggleRow("when");
    expect(value("when")).toBe("Choose a weekday.");
    await save();
    expect(standIn.sent("POST").at(-1)!.body).toMatchObject({ name: "Plants", steps: [{ title: "Water" }] });
  });

  it("shows a refusal of no row at the action row", async () => {
    standIn.ai = false;
    await create();
    standIn.refusal = new ApiError(409, "too_many", "Too many routines.");
    await save();
    expect(one("[role='alert']", one("[data-overlay-actions]")).textContent).toBe("Too many routines.");
    expect(openRows()).toEqual([]);
  });

  it("closes after saving a routine that was there before", async () => {
    await open(automation());
    await type(name(), "Plants");
    await save();
    expect(standIn.sent("PUT")[0]!.path).toBe("/automations/r1");
    expect(body()).toMatchObject({ name: "Plants", enabled: false });
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("a saved routine", () => {
  it("says why it is not running", async () => {
    await open(automation());
    expect(openRows()).toEqual([]);
    expect(status()).toBe(t("routine.editor.off"));
    await teardown();
    setup();
    await open(automation({ pausedReason: "failures" as Automation["pausedReason"] }));
    expect(status()).toBe(t("routine.editor.paused"));
    await teardown();
    setup();
    await open(automation({ enabled: true }));
    expect(all("[data-routine-status]")).toHaveLength(0);
    expect(theSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("turns on with the switch", async () => {
    await open(automation());
    await click(theSwitch());
    expect(standIn.sent("POST")[0]).toMatchObject({ path: "/automations/r1/enabled", body: { enabled: true } });
    expect(theSwitch().getAttribute("aria-checked")).toBe("true");
    expect(all("[data-routine-status]")).toHaveLength(0);
  });

  it("opens the first row that lacks something rather than turning on", async () => {
    await open(automation({ steps: [{ type: "notify", to: [{ kind: "users", userIds: [] }], title: "Water" }] }));
    await click(theSwitch());
    expect(openRows()).toEqual(["told"]);
    expect(standIn.sent("POST")).toHaveLength(0);
  });

  it("says that someone else's routine has to be saved first, and asks before the save takes it over", async () => {
    store(automation({ createdBy: "u2", createdByName: "Sam", access: { edit: "editors", ask: false } }));
    standIn.detail.set("r1", { can: { edit: true, pause: true, turnOn: false, run: false, delete: true } });
    await draw(<RoutineEditor id="r1" onClose={close} />, "/routines/r1");
    await click(theSwitch());
    expect(standIn.alerts).toEqual([t("routine.editor.takeover", { name: "Sam" })]);
    standIn.answers.push(false);
    await save();
    expect(standIn.questions).toEqual([t("routine.editor.takeover", { name: "Sam" })]);
    expect(standIn.sent("PUT")).toHaveLength(0);
    await save();
    expect(standIn.sent("PUT")).toHaveLength(1);
    expect(body()).not.toHaveProperty("access");
  });

  it("asks before Run now while it is off, then shows the history", async () => {
    await open(automation());
    standIn.answers.push(false);
    await menu("run-now");
    expect(standIn.questions).toEqual([t("routine.editor.runOnce")]);
    expect(standIn.sent("POST")).toHaveLength(0);
    await menu("run-now");
    expect(standIn.sent("POST")[0]!.path).toBe("/automations/r1/run");
    expect(all("[role='tab']").map((tab) => tab.getAttribute("aria-selected"))).toEqual(["false", "true"]);
    expect(rows()).toEqual([]);
  });

  it("runs one that is on without asking", async () => {
    await open(automation({ enabled: true }));
    await menu("run-now");
    expect(standIn.questions).toEqual([]);
    expect(standIn.sent("POST")[0]!.path).toBe("/automations/r1/run");
  });

  it("is deleted only after asking", async () => {
    await open(automation());
    standIn.answers.push(false);
    await menu("delete");
    expect(standIn.sent("DELETE")).toHaveLength(0);
    await menu("delete");
    expect(standIn.questions).toEqual([t("routine.editor.confirmDelete"), t("routine.editor.confirmDelete")]);
    expect(standIn.sent("DELETE")[0]!.path).toBe("/automations/r1");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("opens at its history when the address says so", async () => {
    await open(automation(), "/routines/r1?tab=history");
    expect(rows()).toEqual([]);
    await click(one("[data-routine-tab='settings']"));
    expect(rows()).toEqual(["when", "what", "told", "more"]);
  });
});

describe("leaving", () => {
  it("asks once when something was changed", async () => {
    await open(automation());
    await type(name(), "Other");
    standIn.answers.push(false);
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([t("common.discardChanges")]);
    expect(close).not.toHaveBeenCalled();
    await click(one("[data-routine-cancel]"));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("does not ask when nothing was changed", async () => {
    await open(automation());
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

/** One stored routine for each trigger there was before this overlay, and what it must show. */
const rule = automation().trigger;
const OLD: [string, AutomationTrigger, string][] = [
  ["schedule", rule, "times"],
  ["date_reached", { type: "date_reached", propertyId: "date", offset: { n: 1, unit: "days" } }, "date"],
  ["row_added", { type: "row_added" }, "change"],
  ["property_changed", { type: "property_changed", propertyId: "status", to: "done" }, "change"],
  ["row_removed", { type: "row_removed" }, "change"],
];

describe("a routine from before", () => {
  it.each(OLD)("with %s opens with its choice and saves back unchanged", async (type_, trigger, choice) => {
    const stored = automation({
      databaseId: "db1",
      trigger,
      timeZone: trigger.type === "schedule" ? "UTC" : null,
      access: { edit: "editors", ask: false },
      enabled: true,
      steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Note" }],
    });
    await open(stored);
    expect(summary()).not.toContain("routine.");
    for (const id of rows()) expect(value(id!)).not.toContain("routine.");
    await toggleRow("when");
    expect(chosen()).toEqual([choice]);
    await save();
    expect(body()).toMatchObject({ name: stored.name, enabled: true, trigger, steps: stored.steps, conditions: [], timeZone: stored.timeZone, access: stored.access });
    expect(type_).toBe(trigger.type);
  });
});

describe("what this version can't read", () => {
  it("is said to be so, stays as it is, and can be replaced", async () => {
    await open(automation({ trigger: { type: "unreadable" } as unknown as AutomationTrigger }));
    expect(summary()).toContain(t("routine.editor.unreadable"));
    expect(value("when")).toBe(t("automation.trigger.unreadable"));
    // The list's line says it too, rather than showing a key.
    const listed = { id: "r1", name: "Weekly note", databaseId: null, enabled: false, pausedReason: null, mine: true, reduced: false, trigger: { type: "unreadable" }, lastRun: null };
    expect(secondLine(listed as unknown as RoutineSummary, { refs: { pages: {}, views: {}, people: {} }, inDatabase: false })).toContain(t("automation.trigger.unreadable"));
    await toggleRow("when");
    expect(section("when").textContent).toContain(t("automation.trigger.unreadable"));
    await choose(radio("times"));
    expect(summary()).not.toContain(t("routine.editor.unreadable"));
    expect(button(t("common.save"))).toBeDefined();
  });
});

describe("the reduced view", () => {
  it("shows the name, the sentence and the history, and no field", async () => {
    store(automation({ createdBy: "u2", createdByName: "Sam", trigger: { type: "schedule" } as AutomationTrigger, steps: [{ type: "notify" } as Automation["steps"][number]] }));
    standIn.detail.set("r1", { reduced: true, can: { edit: false, pause: false, turnOn: false, run: false, delete: false } });
    await draw(<RoutineEditor id="r1" onClose={close} />, "/routines/r1");
    expect(name().textContent).toBe("Weekly note");
    expect(summary()).toContain("Sam");
    expect(all("input")).toHaveLength(0);
    expect(rows()).toEqual([]);
    for (const absent of ["[role='switch']", "[data-routine-menu]", "[role='tab']", "[data-routine-save]"]) expect(all(absent)).toHaveLength(0);
    await click(one("[data-routine-cancel]"));
    expect(close).toHaveBeenCalledTimes(1);
  });
});

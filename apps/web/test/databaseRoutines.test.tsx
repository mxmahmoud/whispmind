import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type AiStep, type Automation, type ButtonStep } from "@whispmind/shared";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { ApiError } from "../src/lib/api";
import { DatabaseRoutines } from "../src/routines/DatabaseRoutines";
import { FakeNode, propsOf } from "./fakeDom";
import { more, restore, serve } from "./routineServer";
import { all, automation, choose, click, does, doc, draw, history, key, one, radio, radios, section, setup, standIn, store, teardown, toggleRow, type } from "./routineStandIn";

// The dialog of a database's view bar: its routines, and one of them in the editor, which took over from the old dialog.

const close = vi.fn();
beforeEach(() => {
  setup();
  serve();
  close.mockReset();
});
afterEach(async () => {
  await teardown();
  restore();
});

const ask: AiStep = {
  type: "ai",
  instructions: "Sum up what is new.",
  sources: { row: true, rowUrl: "p_link", viewId: null, workspace: false, web: false, domains: [] },
  depth: "quick",
  output: { kind: "text" },
};
const tell: ButtonStep = { type: "notify", to: [{ kind: "runner" }], title: "News", body: "{{ai.text}}" };
const hook: ButtonStep = { type: "webhook", url: "https://example.org/hook" };
/** Three steps, which no short form holds: they are shown as fixed steps. */
const steps: ButtonStep[] = [ask, tell, hook];

const stored = (patch: Partial<Automation> = {}) =>
  automation({ databaseId: "db1", name: "News", trigger: { type: "row_added" }, steps, enabled: true, ...patch });

/** The dialog as the app draws it: who is signed in is known to the requests' cache, which the steps ask. */
function Dialog() {
  const queries = useQueryClient();
  useState(() => queries.setQueryData(["me"], standIn.user));
  return <DatabaseRoutines databaseId="db1" canAdd onClose={close} />;
}
const dialog = () => draw(<Dialog />, "/page/db1");
const rowOf = (id: string) => one(`[data-routine='${id}']`);
/** The dialog with one routine, opened to edit. */
async function edit(patch: Partial<Automation> = {}) {
  store(stored(patch));
  await dialog();
  await click(all("button", rowOf("r1"))[0]);
}

const named = (label: string, within: FakeNode = doc.body) =>
  within.all().find((n) => n.nodeName === "BUTTON" && (n.textContent.trim() === label || n.getAttribute("aria-label") === label));
const field = (label: string) => doc.body.all().find((n) => ["INPUT", "TEXTAREA", "SELECT"].includes(n.nodeName) && n.getAttribute("aria-label") === label);
const stepTypes = () => all("[data-step]").map((n) => n.getAttribute("data-step"));
const head = (i: number) => one("[data-step-head]", all("[data-step]")[i]!);
const focused = () => doc.activeElement as FakeNode;
const save = () => click(one("[data-routine-save]"));
const sent = () => standIn.sent("PUT")[0]?.body;

describe("the list of a database", () => {
  it("shows the routines of that database alone", async () => {
    store(stored(), automation({ id: "r2", name: "Personal" }));
    await dialog();
    expect(all("[data-database-routines]")).toHaveLength(1);
    expect(all("[data-routine]").map((n) => n.getAttribute("data-routine"))).toEqual(["r1"]);
    expect(standIn.calls.map((c) => c.path)).toContain("/automations?database=db1");
  });

  it("gives way to the routine chosen, and comes back with the arrow", async () => {
    await edit();
    expect(all("[data-routine-editor='r1']")).toHaveLength(1);
    expect(all("[data-database-routines]")).toHaveLength(0);
    await click(one("[data-overlay-back]"));
    expect(all("[data-database-routines]")).toHaveLength(1);
    expect(all("[data-routine-editor]")).toHaveLength(0);
    expect(close).not.toHaveBeenCalled();
  });

  it("opens the history of a routine at the run Run now started", async () => {
    store(stored({ trigger: { type: "manual" }, steps: [hook] }));
    await dialog();
    await click(one("[data-routine-run-now]"));
    expect(all("[data-routine-editor='r1']")).toHaveLength(1);
    expect(one("[data-routine-run='run1']").getAttribute("class")).toContain("bg-blue-50");
  });

  it("opens the history of a routine whose result waits for an OK", async () => {
    store(stored());
    const real = standIn.api;
    standIn.api = async (path, init) => {
      const answer = (await real(path, init)) as { routines?: { holds: number }[] };
      if (path.startsWith("/automations?")) answer.routines!.forEach((r) => (r.holds = 1));
      return answer;
    };
    await dialog();
    await click(all("button", rowOf("r1"))[0]);
    expect(one("[data-routine-tab='history']").getAttribute("aria-selected")).toBe("true");
  });

  it("leaves the choice of a new routine where it is when Run now is answered late", async () => {
    store(stored({ trigger: { type: "manual" }, steps: [hook] }));
    let release = () => {};
    more.run = new Promise<void>((done) => (release = done));
    await dialog();
    await click(one("[data-routine-run-now]"));
    await click(one("[data-routine-new]"));
    await does(release);
    expect(all("[data-routine-chooser]")).toHaveLength(1);
    expect(all("[data-routine-editor]")).toHaveLength(0);
  });

  it("makes a new routine for its database", async () => {
    standIn.ai = false;
    store(stored());
    await dialog();
    await click(one("[data-routine-new]"));
    await click(one("[data-routine-scratch]"));
    await toggleRow("what");
    await type(field(t("routine.what.title")), "Look at this");
    await save();
    expect(standIn.sent("POST").map((c) => c.path)).toEqual(["/databases/db1/automations"]);
  });

  it("lets a guest make one of fixed steps, without AI, a choice of kind or one of permissions", async () => {
    standIn.user = { ...standIn.user, role: "guest" };
    store(stored({ createdBy: "u2" }));
    await dialog();
    await click(one("[data-routine-new]"));
    await click(one("[data-routine-scratch]"));
    await toggleRow("what");
    expect(radios(section("what"))).toHaveLength(0);
    expect(stepTypes()).toEqual(["add_row"]);
    await click(named(t("button.addStep")));
    expect(named(t("button.step.ai"))).toBeUndefined();
    await toggleRow("permissions");
    expect(radios(section("permissions")).every((r) => r.hasAttribute("disabled"))).toBe(true);
    await save();
    const body = standIn.sent("POST")[0]!.body;
    expect(body).not.toHaveProperty("access");
    expect(body.steps.map((s: ButtonStep) => s.type)).toEqual(["add_row"]);
  });
});

describe("what can be put into the texts of a step", () => {
  const total = { id: "total", name: "Total", type: "formula", config: { expression: "1 + 1" }, position: 3 };
  const listed = async (trigger: Automation["trigger"]) => {
    const real = standIn.api;
    standIn.api = async (path, init) => {
      const answer = (await real(path, init)) as { database?: { properties: object[] } };
      return path === "/databases/db1" ? { database: { ...answer.database!, properties: [...answer.database!.properties, total] } } : answer;
    };
    await edit({ trigger, steps: [tell, hook] });
    await toggleRow("what");
    await click(head(0));
    await does(() => propsOf(field(t("button.notifyTitle"))).onFocus());
    await click(one("[data-insert-variable]"));
    return { names: all("[data-variable]").map((n) => n.getAttribute("data-variable")!), formulas: all("[data-formula-variable]").length };
  };

  it("is a computed column as a formula", async () => {
    const { names, formulas } = await listed({ type: "row_added" });
    expect(names).toEqual(expect.arrayContaining(["row.Status", '= prop("Total")']));
    expect(names).not.toContain("row.Total");
    expect(formulas).toBe(1);
  });

  it("is nothing worked out from a row that was removed, which would only fail", async () => {
    const { names, formulas } = await listed({ type: "row_removed" });
    expect(names).toContain("row.Status");
    expect(names.filter((name) => name.includes("Total"))).toEqual([]);
    expect(formulas).toBe(0);
  });
});

describe("the steps of a routine, as the old dialog kept them", () => {
  const when = async (choice: "times" | "change") => {
    await toggleRow("when");
    await choose(radio(choice));
    await toggleRow("when");
  };

  it("are kept when the trigger becomes a schedule, and saved with what a schedule can run", async () => {
    await edit();
    await when("times");
    await toggleRow("what");
    expect(stepTypes()).toEqual(["ai", "notify", "webhook"]);
    await save();
    expect(sent().trigger.type).toBe("schedule");
    expect(sent().steps).toEqual([{ ...ask, sources: { ...ask.sources, row: false, rowUrl: null } }, tell, hook]);
    expect(standIn.alerts).toEqual([]);
  });

  it("read the row again once the trigger has one again", async () => {
    await edit();
    await when("times");
    await when("change");
    await save();
    expect(sent().steps).toEqual(steps);
  });

  it("stay when the new trigger can't have one, which is said before and at the refusal", async () => {
    const change: ButtonStep = { type: "update_row", values: { title: "Done" } };
    await edit({ steps: [change] });
    await when("times");
    expect(one("[data-routine-left]").textContent).toContain("1");
    await toggleRow("what");
    expect(stepTypes()).toEqual(["update_row"]);
    standIn.refusal = new ApiError(400, "bad_step", t("automation.scheduleNoRow"));
    await save();
    expect(section("what").textContent).toContain(t("automation.scheduleNoRow"));
    expect(all("[data-routine-editor='r1']")).toHaveLength(1);
  });

  it("are not saved with a value the AI step no longer gives", async () => {
    await edit({ steps: [ask, { ...tell, body: "{{ai.field.Count}}" }, hook] });
    await save();
    expect(standIn.sent("PUT")).toEqual([]);
    expect(section("what").textContent).toContain(t("automation.aiUnknownVariable", { step: 2, variable: "Count" }));
  });

  it("keep the keyboard where a step was added or removed", async () => {
    await edit({ steps: [hook] });
    await toggleRow("what");
    await click(named(t("button.addStep")));
    expect(focused().textContent).toBe(t("button.step.ai"));
    await click(named(t("button.step.ai")));
    expect(stepTypes()).toEqual(["ai", "webhook"]);
    expect(focused().getAttribute("aria-label")).toBe(t("automation.aiInstructions"));
    await click(named(t("button.removeStep")));
    expect(stepTypes()).toEqual(["webhook"]);
    expect(focused().textContent.trim()).toBe(t("button.addStep"));
  });

  it("give an added step the keyboard itself on a touch screen, where a field would bring up the keys", async () => {
    await teardown();
    setup({ small: true });
    serve();
    await edit({ steps: [hook] });
    await toggleRow("what");
    await click(named(t("button.addStep")));
    await click(named(t("button.step.notify")));
    expect(focused().getAttribute("data-step")).toBe("notify");
  });

  it("keep the keyboard where a value of the AI step was added or removed", async () => {
    await edit({ steps: [{ ...ask, output: { kind: "fields", fields: [{ name: "Price", type: "number", hint: "" }] } }, hook] });
    await toggleRow("what");
    await click(head(0));
    await click(named(t("automation.aiAddField")));
    const values = all("[data-ai-field]");
    expect(values).toHaveLength(2);
    expect(values[1]!.contains(focused())).toBe(true);
    expect(focused().getAttribute("aria-label")).toBe(t("automation.aiFieldName"));
    await click(named(t("automation.aiRemoveField")));
    expect(all("[data-ai-field]")).toHaveLength(1);
    expect(focused().textContent.trim()).toBe(t("automation.aiAddField"));
  });
});

describe("what an AI step that can't run says", () => {
  it.each([true, false])("of fixed steps, with an AI step: %s", async (withAi) => {
    standIn.ai = false;
    await edit({ steps: withAi ? [ask, tell, hook] : [hook, hook] });
    await toggleRow("what");
    await click(head(0));
    expect(section("what").textContent.includes(t("automation.aiOff"))).toBe(withAi);
  });

  it("of a task in words", async () => {
    standIn.ai = false;
    await edit({ steps: [{ ...ask, sources: { ...ask.sources, row: false, rowUrl: null } }, tell] });
    await toggleRow("what");
    expect(section("what").textContent).toContain(t("routine.what.aiOff"));
  });
});

describe("leaving the editor of the database's dialog", () => {
  const backdrop = () => one("[data-routine-editor]").parentNode!;
  const pressAt = (inside = false) => {
    const at = { clientWidth: 1280 };
    return does(() => propsOf(backdrop()).onMouseDown({ target: inside ? {} : at, currentTarget: at, clientX: 1, preventDefault: () => {} }));
  };
  const back = {
    Escape: () => key("Escape"),
    "the browser's Back": () => does(() => history.back()),
    "the arrow": () => click(one("[data-overlay-back]")),
    Cancel: () => click(one("[data-routine-cancel]")),
  };
  const name = () => one("[data-routine-name]");
  /** Whether the list is on screen again, and the dialog still open. */
  const atList = () => all("[data-database-routines]").length === 1 && all("[data-routine-editor]").length === 0 && !close.mock.calls.length;

  it.each(Object.entries(back))("by %s leads back to the list, and from there out of the dialog", async (way, leave) => {
    await edit();
    await leave();
    expect(atList()).toBe(true);
    expect(standIn.questions).toEqual([]);
    if (way !== "Escape" && way !== "the browser's Back") return;
    await leave();
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("by a press beside it closes the dialog", async () => {
    await edit();
    await pressAt();
    expect(close).toHaveBeenCalledTimes(1);
    expect(standIn.questions).toEqual([]);
  });

  it.each(Object.entries(back))("by %s asks about what was changed, and stays when the answer is no", async (_way, leave) => {
    await edit();
    await type(name(), "Digest");
    standIn.answers.push(false);
    await leave();
    expect(standIn.questions).toEqual([t("common.discardChanges")]);
    expect(propsOf(name()).value).toBe("Digest");
    await leave();
    expect(standIn.questions).toHaveLength(2);
    expect(atList()).toBe(true);
  });

  it("is not asked for by a press inside the dialog", async () => {
    await edit();
    await type(name(), "Digest");
    await pressAt(true);
    expect(close).not.toHaveBeenCalled();
    expect(standIn.questions).toEqual([]);
  });

  it("asks when a step was changed", async () => {
    await edit({ steps: [hook] });
    await toggleRow("what");
    await click(head(0));
    await type(field(t("button.webhookUrl")), "https://example.org/other");
    standIn.answers.push(false);
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([t("common.discardChanges")]);
    expect(close).not.toHaveBeenCalled();
  });

  it("asks nothing once a change is taken back", async () => {
    await edit();
    await type(name(), "Digest");
    await type(name(), "News");
    await toggleRow("when");
    await choose(radio("times"));
    await choose(radio("change"));
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([]);
    expect(atList()).toBe(true);
  });

  it("asks nothing of a text typed into an empty field and taken out again", async () => {
    await edit({ steps: [hook] });
    await toggleRow("what");
    await click(head(0));
    await type(field(t("button.webhookBody")), "x");
    await type(field(t("button.webhookBody")), "");
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([]);
  });

  it("asks nothing of a new routine left as it was offered", async () => {
    store(stored());
    await dialog();
    await click(one("[data-routine-new]"));
    await click(one("[data-routine-scratch]"));
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([]);
    expect(atList()).toBe(true);
  });
});

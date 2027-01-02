import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_AI_SOURCES, setLocaleResolver, t, type Automation, type AutomationTrigger, type RoutineSummary } from "@whispmind/shared";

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
import { FakeNode, pressBeside, propsOf } from "./fakeDom";
import {
  address, all, automation, button, choose, chosen, click, does, doc, draw, history, key, one, openRows, radio, radios, rows, section, setup, standIn, status, store, summary, teardown, toggleRow, type, value, DATABASE,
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
const shownName = () => propsOf(name()).value;
const alertIn = (row: string) => one("[role='alert']", section(row))?.textContent;
/** Holds back the server's answer to the next save; the function given back lets it come. */
const holdSave = () => {
  let answer = () => {};
  standIn.held = new Promise<void>((done) => (answer = done));
  return () => does(answer);
};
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

  it("makes one routine when the answer to the first save was lost, as it was asked for last", async () => {
    standIn.ai = false;
    await create();
    await type(name(), "Plants");
    await writeTitle("Water the plants");
    standIn.lost = true;
    await save();
    expect(one("[role='alert']", one("[data-overlay-actions]")).textContent).toBe("You're offline");
    expect(address()).toBe("/routines/new");
    await type(name(), "Garden");
    await save();
    const [first, second] = standIn.sent("POST");
    expect(first!.body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second!.body.id).toBe(first!.body.id);
    expect(standIn.sent("PUT")).toMatchObject([{ path: `/automations/${first!.body.id}`, body: { name: "Garden" } }]);
    expect([...standIn.routines.values()].map((r) => r.name)).toEqual(["Garden"]);
    expect(address()).toBe(`/routines/${first!.body.id}`);
    expect(shownName()).toBe("Garden");
  });

  it("sends the same id again after a refusal, and nothing more when it was not stored", async () => {
    standIn.ai = false;
    await create();
    await writeTitle("Water the plants");
    for (const refusal of [new ApiError(0, "offline", "You're offline"), new ApiError(409, "too_many", "Too many")]) {
      standIn.refusal = refusal;
      await save();
    }
    await save();
    expect(standIn.calls.filter((c) => c.method !== "GET").map((c) => c.method)).toEqual(["POST", "POST", "POST"]);
    expect(new Set(standIn.sent("POST").map((c) => c.body.id)).size).toBe(1);
    // Another new routine has an id of its own.
    const before = standIn.sent("POST")[0]!.body.id;
    await teardown();
    setup();
    standIn.ai = false;
    await create();
    await writeTitle("Water the plants");
    await save();
    expect(body().id).not.toBe(before);
  });

  it("says at its row what is blank, not what the schema calls it", async () => {
    await create();
    await type(name(), "Plants");
    await save();
    expect(standIn.sent("POST")).toHaveLength(1);
    expect(openRows()).toEqual(["what"]);
    expect(alertIn("what")).toBe(t("routine.left.instructions"));
    expect(all("[role='alert']", one("[data-overlay-actions]"))).toHaveLength(0);
    await teardown();
    setup();
    await create({ starter: "rain" });
    await save();
    expect(openRows()).toEqual(["when"]);
    expect(alertIn("when")).toBe(t("routine.left.place"));
  });

  it("keeps what is typed while the first save is on its way, still to be saved", async () => {
    standIn.ai = false;
    await create();
    await type(name(), "One");
    await writeTitle("Water the plants");
    const answer = holdSave();
    await save();
    await type(name(), "One and two");
    await answer();
    expect(one("[data-routine-editor]").getAttribute("data-routine-editor")).toBe("made");
    expect(shownName()).toBe("One and two");
    standIn.answers.push(false);
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([t("common.discardChanges")]);
    standIn.held = null;
    await save();
    expect(standIn.sent("PUT")[0]).toMatchObject({ path: "/automations/made", body: { name: "One and two" } });
  });

  it("does not close over what is typed while a change is on its way", async () => {
    await open(automation());
    await type(name(), "Plants");
    const answer = holdSave();
    await save();
    await type(name(), "Plants and herbs");
    await answer();
    expect(standIn.sent("PUT")[0]!.body).toMatchObject({ name: "Plants" });
    expect(close).not.toHaveBeenCalled();
    expect(shownName()).toBe("Plants and herbs");
  });

  it("shows an end day before the start where both days are", async () => {
    await open(automation());
    await type(name(), "Plants");
    standIn.refusal = new ApiError(400, "bad_trigger", t("automation.badEndDate"));
    await save();
    expect(openRows()).toEqual(["more"]);
    expect(alertIn("more")).toBe(t("automation.badEndDate"));
  });

  it("turns a routine that gets a time on only when it tells nobody but its owner", async () => {
    for (const [to, on] of [[{ kind: "runner" }, true], [{ kind: "users", userIds: ["u2"] }, false]] as const) {
      await open(automation({ trigger: { type: "manual" }, enabled: true, steps: [{ type: "notify", to: [to as { kind: "runner" }], title: "Water" }] }));
      await toggleRow("when");
      await choose(radio("times"));
      await save();
      expect(body().enabled).toBe(on);
      await teardown();
      setup();
    }
  });

  it("leaves a routine by hand on whose notice has no words: the server calls it by the routine's name", async () => {
    const steps: Automation["steps"] = [
      { type: "webhook", url: "https://example.org/hook" },
      { type: "notify", to: [{ kind: "runner" }], title: "" },
    ];
    await open(automation({ trigger: { type: "manual" }, enabled: true, steps }));
    await type(name(), "Renamed");
    await save();
    expect(body()).toMatchObject({ name: "Renamed", enabled: true, steps });
  });

  it("turns a routine by hand off where more than the words is missing", async () => {
    const steps: Automation["steps"] = [
      { type: "webhook", url: "" },
      { type: "notify", to: [{ kind: "runner" }], title: "" },
    ];
    await open(automation({ trigger: { type: "manual" }, enabled: true, steps }));
    await type(name(), "Renamed");
    await save();
    expect(body().enabled).toBe(false);
  });

  it("does not turn on a routine by hand that was off while its notice has no words", async () => {
    const steps: Automation["steps"] = [
      { type: "webhook", url: "https://example.org/hook" },
      { type: "notify", to: [{ kind: "runner" }], title: "" },
    ];
    await open(automation({ trigger: { type: "manual" }, enabled: false, steps }));
    await type(name(), "Renamed");
    await save();
    expect(body().enabled).toBe(false);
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
    await open(automation({ pausedReason: "column" }));
    expect(status()).toBe(t("routine.editor.pausedColumn"));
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
  });

  it("keeps its line, and the trial in it, when it is turned on here: nothing under the switch moves", async () => {
    await open(automation());
    const tries = () => all("[data-routine-try]", one("[data-routine-status]"));
    expect(tries()).toHaveLength(1);
    await click(theSwitch());
    expect([status(), tries().length]).toEqual([t("routine.editor.on"), 1]);
    await click(one("[data-routine-menu]"));
    expect(all("[data-routine-try]")).toHaveLength(1);
    await click(theSwitch());
    expect(status()).toBe(t("routine.editor.off"));
  });

  it("gets no line when it is turned off here: the trial stays in the menu, and nothing under the switch moves", async () => {
    await open(automation({ enabled: true }));
    const inMenu = async () => {
      await click(one("[data-routine-menu]"));
      const found = all("[data-routine-try]").length;
      await click(one("[data-routine-menu]"));
      return found;
    };
    for (const on of ["false", "true", "false"]) {
      await click(theSwitch());
      expect(theSwitch().getAttribute("aria-checked")).toBe(on);
      expect(all("[data-routine-status]")).toHaveLength(0);
      expect(await inMenu()).toBe(1);
    }
    // Off when it is opened, it says so.
    await teardown();
    setup();
    await open(automation());
    expect(status()).toBe(t("routine.editor.off"));
  });

  it("opens the first row that lacks something rather than turning on", async () => {
    await open(automation({ steps: [{ type: "notify", to: [{ kind: "users", userIds: [] }], title: "Water" }] }));
    await click(theSwitch());
    expect(openRows()).toEqual(["told"]);
    expect(standIn.sent("POST")).toHaveLength(0);
  });

  it("that needs AI says that it is skipped while AI is off, and keeps its switch", async () => {
    const steps = [
      { type: "ai", instructions: "Sum up", sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false }, depth: "quick", output: { kind: "text" } },
      { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" },
    ] as Automation["steps"];
    standIn.ai = false;
    await open(automation({ enabled: true, steps }));
    expect(status()).toBe(t("routine.editor.aiOff"));
    expect(theSwitch().getAttribute("aria-checked")).toBe("true");
    // A trial would be skipped too.
    expect(all("[data-routine-try]")).toHaveLength(0);
    await teardown();
    setup();
    standIn.ai = false;
    await open(automation({ steps }));
    expect(status()).toBe(t("routine.editor.off"));
    await teardown();
    setup();
    standIn.ai = false;
    await open(automation({ enabled: true }));
    expect(all("[data-routine-status]")).toHaveLength(0);
    await teardown();
    setup();
    await open(automation({ enabled: true, steps }));
    expect(all("[data-routine-status]")).toHaveLength(0);
  });

  it("that needs the weather says that it is skipped while the weather is off, and no next time", async () => {
    const conditions = [{ type: "weather", place: { name: "Harbour", latitude: 1, longitude: 2 }, day: 1, is: "rain" }] as Automation["conditions"];
    const trigger = { type: "schedule", frequency: "daily", interval: 1, weekdays: [], monthDay: 1, time: "07:00", startDate: "2020-01-06", endDate: null, timeZone: "UTC" } as Automation["trigger"];
    const next = { nextRunAt: "2027-01-04T07:00:00.000Z" };
    const show = async (patch: Partial<Automation>, weather: boolean) => {
      standIn.weather = weather;
      standIn.detail.set("r1", next);
      await open(automation({ enabled: true, trigger, conditions, ...patch }));
    };
    await show({}, false);
    expect(status()).toBe(t("routine.editor.weatherOff"));
    // A trial would be skipped too.
    expect(all("[data-routine-try]")).toHaveLength(0);
    await toggleRow("when");
    expect(section("when").textContent).toContain(t("widget.weatherOff"));
    expect(all("[data-routine-next]")).toHaveLength(0);
    await teardown();
    setup();
    await show({ enabled: false }, false);
    expect(status()).toBe(t("routine.editor.off"));
    await teardown();
    setup();
    // One that doesn't ask for the weather goes on as before.
    await show({ conditions: [] }, false);
    expect(all("[data-routine-status]")).toHaveLength(0);
    await toggleRow("when");
    expect(all("[data-routine-next]")).toHaveLength(1);
    await teardown();
    setup();
    await show({}, true);
    expect(all("[data-routine-status]")).toHaveLength(0);
    await toggleRow("when");
    expect(all("[data-routine-next]")).toHaveLength(1);
  });

  it("gives the sentence the room of its longest form only while it can grow", async () => {
    const room = () => one("[data-routine-summary]").style;
    await open(automation());
    expect([!!room().height, room().minHeight]).toEqual([false, "22px"]);
    await type(name(), "Plants");
    expect(room().height).toBe("44px");
    await teardown();
    setup({ small: true });
    await open(automation());
    expect(room().height).toBeFalsy();
    await type(name(), "Plants");
    expect(room().height).toBeFalsy();
  });

  it("opens with the focus on the dialog, not in its name", async () => {
    await open(automation());
    expect(doc.activeElement).toBe(one("[role='dialog']"));
  });

  it("has its name on the edge of the sentence, except behind a back arrow", async () => {
    const moved = () => name().parentNode!.getAttribute("class")!.includes("-ms-[13px]");
    await open(automation());
    expect(moved()).toBe(true);
    await teardown();
    setup();
    store(automation());
    await draw(<RoutineEditor id="r1" onClose={close} onBack={() => {}} />, "/routines/r1");
    expect(moved()).toBe(false);
    await teardown();
    setup();
    await create();
    expect(moved()).toBe(false);
  });

  it("names the chosen pages this browser knows, where the server gave no name", async () => {
    const sources = { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [], pages: [{ id: "p1", subpages: false }, { id: "p2", subpages: false }] };
    store(automation({ steps: [{ type: "ai", instructions: "Sum up", sources, depth: "quick", output: { kind: "text" } }, { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" }] }));
    await draw(<RoutineEditor id="r1" onClose={close} />, "/routines/r1", (client) => client.setQueryData(["page", "p1"], { id: "p1", title: "Weekly plan", icon: null }));
    await toggleRow("read");
    expect(one("[data-source-page='p1']").textContent).toContain("Weekly plan");
    expect(one("[data-source-page='p2']").textContent).toContain(t("routine.place.unknown"));
    // Asking for a page counts as a visit: nothing is asked for its name.
    expect(standIn.calls.filter((c) => c.path.startsWith("/pages/p"))).toEqual([]);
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

describe("the sentence on a phone", () => {
  const line = () => one("[data-routine-summary]");
  /** How high the sentence is drawn. */
  const height = () => (line() as unknown as Element).getBoundingClientRect().height;
  let perLine: number;
  const needs = () => 22 * Math.min(3, Math.ceil(summary().length / perLine));
  beforeEach(async () => {
    perLine = 50;
    await teardown();
    setup({ small: true });
    // As a browser would: as many lines as the words need, up to three, unless a height is set.
    Object.assign(FakeNode.prototype, {
      getBoundingClientRect(this: FakeNode) {
        const height = this.hasAttribute("data-routine-summary") ? parseInt(String(this.style.height || needs())) : 0;
        return { top: 0, bottom: height, left: 0, right: 0, width: 0, height };
      },
    });
  });

  it("keeps the height the sentence has when a row opens, however much is typed there", async () => {
    await open(automation());
    expect(summary().length).toBeLessThan(50);
    expect(height()).toBe(22);
    await toggleRow("told");
    expect(height()).toBe(22);
    await choose(radios(section("told")).at(-1) ?? all("input", section("told"))[0]);
    expect([line().style.height, line().style.WebkitLineClamp]).toEqual(["22px", "1"]);
    await toggleRow("told");
    expect(line().style.height).toBeFalsy();
  });

  it("leaves no room under the sentence of a new routine either, and shows all of it again at the next row", async () => {
    await create();
    // It fills one line now, and grows to a second one with the message.
    perLine = summary().length;
    expect(height()).toBe(22);
    await toggleRow("what");
    expect(height()).toBe(22);
    await type(all("textarea", section("what"))[0], "Look for events nearby");
    expect([height(), needs()]).toEqual([22, 44]);
    // Another row opens in its place: the page moves anyway, and the sentence takes what it needs by now.
    await toggleRow("told");
    expect(height()).toBe(44);
    await toggleRow("told");
    expect([!!line().style.height, height()]).toEqual([false, 44]);
  });
});

describe("a routine set up with an API token", () => {
  const limited = () => all("[data-routine-limited]").map((n) => n.textContent);

  it("says which spaces it reaches, until it is saved here", async () => {
    standIn.detail.set("r1", { limitedTo: ["Personal space", "Team"] });
    await open(automation());
    expect(limited()).toEqual([t("routine.editor.limited", { spaces: "Personal space, Team" })]);
    // The server answers so once it is saved in the app.
    standIn.detail.set("r1", { limitedTo: null });
    await save();
    expect(standIn.sent("PUT")).toHaveLength(1);
    await teardown();
    setup();
    standIn.detail.set("r1", { limitedTo: null });
    await open(automation());
    expect(limited()).toEqual([]);
  });

  it("says so also to who is in none of them", async () => {
    standIn.detail.set("r1", { limitedTo: [] });
    await open(automation());
    expect(limited()).toEqual([t("routine.editor.limitedUnnamed")]);
  });
});

describe("someone else's routine", () => {
  const question = () => t("routine.editor.takeover", { name: "Sam" });
  const openTheirs = (patch: Partial<Automation> = {}) => {
    standIn.detail.set("r1", { can: { edit: true, pause: true, turnOn: false, run: false, delete: true } });
    return open(automation({ createdBy: "u2", createdByName: "Sam", access: { edit: "editors", ask: false }, ...patch }));
  };

  it("says whom it runs as and how to take it over before anything is done, on or off", async () => {
    for (const enabled of [false, true]) {
      await openTheirs({ enabled });
      expect(status()).toBe(question());
      expect(summary()).toBe("Every Monday at 08:00: sends Sam a message.");
      await teardown();
      setup();
    }
  });

  it("is taken over and turned on by the switch, in one request, and stays open", async () => {
    await openTheirs();
    standIn.answers.push(false);
    await click(theSwitch());
    expect(standIn.questions).toEqual([question()]);
    expect(standIn.calls.filter((c) => c.method !== "GET")).toEqual([]);
    await click(theSwitch());
    expect(standIn.calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.path}`)).toEqual(["PUT /automations/r1"]);
    expect(body()).toMatchObject({ enabled: true });
    expect(body()).not.toHaveProperty("access");
    expect(standIn.alerts).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    expect(theSwitch().getAttribute("aria-checked")).toBe("true");
    expect(status()).toBe(t("routine.editor.on"));
    expect(summary()).toBe("Every Monday at 08:00: sends you a message.");
  });

  it("opens the row that lacks something rather than being taken over by the switch", async () => {
    await openTheirs({ steps: [{ type: "notify", to: [{ kind: "users", userIds: [] }], title: "Water" }] });
    await click(theSwitch());
    expect(openRows()).toEqual(["told"]);
    expect(standIn.questions).toEqual([]);
    expect(standIn.sent("PUT")).toHaveLength(0);
  });

  it("goes by the person's own text about themselves only where they turn it on, and says so to the server", async () => {
    const steps = [{ type: "ai", instructions: "Look.", sources: { ...NO_AI_SOURCES, about: true }, depth: "quick", output: { kind: "text" } }, { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" }] as Automation["steps"];
    standIn.about = true;
    await openTheirs({ steps });
    await save();
    expect(body()).not.toHaveProperty("ownAbout");
    expect(body().steps[0].sources).not.toHaveProperty("about");
    await teardown();
    setup();
    standIn.about = true;
    await openTheirs({ steps });
    await toggleRow("read");
    await click(one("[role='switch']", one("[data-routine-option='about']")));
    await save();
    expect(body()).toMatchObject({ ownAbout: true, steps: [{ sources: { about: true } }, {}] });
    // From then on it is theirs, like any other.
    await type(name(), "Plants");
    await save();
    expect(body()).toMatchObject({ name: "Plants", steps: [{ sources: { about: true } }, {}] });
    expect(body()).not.toHaveProperty("ownAbout");
  });

  it("stays open after the save that takes it over, with the switch at hand", async () => {
    await openTheirs();
    standIn.answers.push(false);
    await save();
    expect(standIn.sent("PUT")).toHaveLength(0);
    await save();
    expect(standIn.questions).toEqual([question(), question()]);
    expect(body()).toMatchObject({ enabled: false });
    expect(body()).not.toHaveProperty("access");
    expect(close).not.toHaveBeenCalled();
    expect(status()).toBe(t("routine.editor.savedOff"));
    await click(theSwitch());
    expect(standIn.sent("POST")).toMatchObject([{ path: "/automations/r1/enabled", body: { enabled: true } }]);
    // The next save is one like any other.
    await type(name(), "Plants");
    await save();
    expect(standIn.questions).toHaveLength(2);
    expect(close).toHaveBeenCalledTimes(1);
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

  const ways: [string, () => Promise<unknown>][] = [
    ["Escape", () => key("Escape")],
    ["the browser's Back", () => does(() => history.back())],
    ["a press beside the dialog", () => does(() => void pressBeside(one("[data-routine-editor]")))],
    ["the back arrow", () => click(one("[data-overlay-back]"))],
  ];

  it.each(ways)("asks in the same way on %s", async (_way, leave) => {
    const back = vi.fn();
    store(automation());
    await draw(<RoutineEditor id="r1" onClose={close} onBack={back} />, "/routines/r1");
    await type(name(), "Other");
    standIn.answers.push(false);
    await leave();
    expect(standIn.questions).toEqual([t("common.discardChanges")]);
    expect(close.mock.calls.length + back.mock.calls.length).toBe(0);
    expect(shownName()).toBe("Other");
    await leave();
    expect(standIn.questions).toHaveLength(2);
    expect(close.mock.calls.length + back.mock.calls.length).toBe(1);
  });

  it("does not ask when nothing was changed", async () => {
    await open(automation());
    await click(one("[data-routine-cancel]"));
    expect(standIn.questions).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("more options", () => {
  const field = (selector: string) => one(selector, section("more"));

  it("of a schedule has every N, both days and the time zone", async () => {
    await open(automation());
    await toggleRow("more");
    await type(all("input", section("more")).find((i) => propsOf(i).name === "interval"), "3");
    await type(all("input", section("more")).find((i) => propsOf(i).name === "endDate"), "2031-12-31");
    await type(field("[data-routine-zone]"), "");
    await type(field("[data-routine-zone]"), "UTC");
    await save();
    expect(body()).toMatchObject({ trigger: { interval: 3, endDate: "2031-12-31", timeZone: "UTC" }, timeZone: "UTC" });
  });

  it("does not offer a forecast where it would become the choice under When", async () => {
    const daily = { ...(automation().trigger as Extract<AutomationTrigger, { type: "schedule" }>), frequency: "daily" as const };
    await open(automation({ trigger: daily }));
    await toggleRow("more");
    expect(all("[data-add-weather-condition]", section("more"))).toHaveLength(0);
    await teardown();
    setup();
    // Of a weekly one it stays a condition of this row.
    await open(automation());
    await toggleRow("more");
    await click(field("[data-add-weather-condition]"));
    expect(all("[data-automation-condition='weather']", section("more"))).toHaveLength(1);
    await toggleRow("when");
    expect(chosen()).toEqual(["times"]);
  });

  it("of a change of a row says whose changes count", async () => {
    await open(automation({ databaseId: "db1", trigger: { type: "row_added" }, timeZone: null }));
    await toggleRow("more");
    const before = all("[data-origin]", section("more"));
    const off = before.find((b) => b.getAttribute("aria-pressed") === "false") ?? before.at(-1)!;
    const origin = off.getAttribute("data-origin")!;
    const was = off.getAttribute("aria-pressed") === "true";
    await click(off);
    await save();
    expect((body().trigger.from as string[]).includes(origin)).toBe(!was);
  });

  it("of a task has its websites and what every new row gets", async () => {
    const steps: Automation["steps"] = [
      {
        type: "ai",
        instructions: "Find news",
        sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: true, domains: [] },
        depth: "quick",
        output: { kind: "rows", databaseId: "db1", max: 5, values: {} },
      },
    ];
    await open(automation({ databaseId: "db1", steps, access: { edit: "owner", ask: true } }));
    await toggleRow("more");
    await type(field("[data-routine-domains]"), "example.org");
    await click(field("[data-add-value-toggle]"));
    await click(field("[data-add-value-of='date']"));
    await type(all("input", section("more")).find((i) => i.getAttribute("aria-label") === "Date"), "{{today}}");
    await save();
    expect(body().steps[0]).toMatchObject({ sources: { domains: ["example.org"] }, output: { values: { date: "{{today}}" } } });
    // No page to read always was named: the step is saved without such a list.
    expect(body().steps[0].sources).not.toHaveProperty("addresses");
  });

  it("of a task that searches the web has the pages to read at every run", async () => {
    const sources = { row: false, rowUrl: null, viewId: null, workspace: false, web: true, domains: [] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: {} };
    const steps: Automation["steps"] = [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }];
    await open(automation({ databaseId: "db1", steps, access: { edit: "owner", ask: true } }));
    await toggleRow("more");
    expect(section("more").textContent).toContain(t("automation.aiAddressesHint"));
    await type(field("[data-routine-addresses]"), "https://example.org/pool/hours\nhttps://example.org/pool/prices");
    await save();
    expect(body().steps[0].sources).toEqual({ ...sources, addresses: ["https://example.org/pool/hours", "https://example.org/pool/prices"] });
    // The closed row says so.
    await toggleRow("more");
    expect(value("more")).toContain(t("routine.line.addresses", { count: 2 }));
    // Emptied, the list is left out again.
    await toggleRow("more");
    await type(field("[data-routine-addresses]"), "");
    await save();
    expect(body().steps[0].sources).toEqual(sources);
    expect(body().steps[0].sources).not.toHaveProperty("addresses");
  });

  it("of a task says under the box what is wrong with the pages to read, and saves nothing until it is right", async () => {
    const sources = { row: false, rowUrl: null, viewId: null, workspace: false, web: true, domains: [] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: {} };
    const steps: Automation["steps"] = [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }];
    await open(automation({ databaseId: "db1", steps, access: { edit: "owner", ask: true } }));
    const box = () => field("[data-routine-addresses]");
    const problem = () => all("[data-ai-addresses-problem]", section("more"))[0]?.textContent;
    const writes = () => standIn.calls.filter((c) => c.method !== "GET").length;
    await toggleRow("more");
    // Nothing is said of an entry that is still being typed.
    await type(box(), "h");
    expect(problem()).toBeUndefined();
    await does(() => void propsOf(box()).onBlur());
    expect(problem()).toBe(t("error.aiWebAddress", { entry: "h" }));
    expect(propsOf(box())["aria-invalid"]).toBe(true);

    // More than are read: all of them stay, and a word says so at once.
    const seven = Array.from({ length: 7 }, (_, i) => `https://example.org/${i + 1}`);
    await type(box(), seven.join("\n"));
    const tooMany = t("automation.aiAddressesTooMany", { count: 7, max: 5 });
    expect(problem()).toBe(tooMany);
    await toggleRow("what");
    await save();
    expect(writes()).toBe(0);
    expect(openRows()).toEqual(["more"]);
    expect(alertIn("more")).toBe(tooMany);
    expect(propsOf(box()).value).toBe(seven.join("\n"));

    // Two on a line with a comma between them.
    await type(box(), "https://example.org/x, https://example.com/y");
    await save();
    expect(writes()).toBe(0);
    expect(alertIn("more")).toBe(t("automation.aiAddressesSplit", { entry: "https://example.org/x," }));

    await type(box(), "https://example.org/x\nhttps://example.com/y");
    expect(problem()).toBeUndefined();
    await save();
    expect(body().steps[0].sources).toEqual({ ...sources, addresses: ["https://example.org/x", "https://example.com/y"] });
  });

  it("of a task that adds rows holds them to the next days and takes a story once, where the database has what that goes by", async () => {
    const sources = { row: false, rowUrl: null, viewId: null, workspace: false, web: true, domains: [] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: {} };
    const steps: Automation["steps"] = [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }];
    const columns = DATABASE.properties as unknown as object[];
    columns.push({ id: "link", name: "Link", type: "url", config: {} });
    try {
      await open(automation({ databaseId: "db1", steps, access: { edit: "owner", ask: true } }));
      await toggleRow("more");
      const days = () => all("input", section("more")).find((i) => propsOf(i).name === "within");
      const story = () => field("[data-routine-option='oneStory']").querySelector("[role='switch']")!;
      expect(section("more").textContent).toContain(t("routine.more.withinHint", { column: "Date" }));
      expect(propsOf(days()).value).toBe("");
      await type(days(), "28");
      await click(story());
      await save();
      expect(body().steps[0].output).toEqual({ ...output, within: 28, oneStory: true });
      await toggleRow("more");
      expect(value("more")).toBe("Only the next 28 days · the same story only once");
      // More than a year is a year; emptied, there is no limit and nothing is written.
      await toggleRow("more");
      await type(days(), "9999");
      await save();
      expect(body().steps[0].output).toEqual({ ...output, within: 366, oneStory: true });
      await type(days(), "");
      await click(story());
      await save();
      expect(body().steps[0].output).toStrictEqual(output);
    } finally {
      columns.pop();
    }
  });

  it("of a task asks nothing of websites where entries have no page, and nothing of days where they have no date", async () => {
    const sources = { row: false, rowUrl: null, viewId: null, workspace: false, web: true, domains: [] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: { date: "{{today}}" } };
    await open(automation({ databaseId: "db1", steps: [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }], access: { edit: "owner", ask: true } }));
    await toggleRow("more");
    expect(all("[data-routine-option='oneStory']", section("more"))).toHaveLength(0);
    expect(all("[data-routine-kept='within']", section("more"))).toHaveLength(0);
  });

  it("of a task keeps every website that is typed, says when they are too many, and saves nothing until some are gone", async () => {
    const sources = { row: false, rowUrl: null, viewId: null, workspace: false, web: true, domains: [] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: {} };
    const steps: Automation["steps"] = [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }];
    await open(automation({ databaseId: "db1", steps, access: { edit: "owner", ask: true } }));
    const problem = () => all("[data-routine-domains-problem]", section("more"))[0]?.textContent;
    const sites = Array.from({ length: 21 }, (_, i) => `site${i + 1}.example`);
    const tooMany = t("automation.aiDomainsTooMany", { count: 21, max: 20 });
    await toggleRow("more");
    await type(field("[data-routine-domains]"), sites.slice(0, 20).join("\n"));
    expect(problem()).toBeUndefined();
    await type(field("[data-routine-domains]"), sites.join("\n"));
    expect(problem()).toBe(tooMany);
    await toggleRow("what");
    await save();
    expect(standIn.calls.filter((c) => c.method !== "GET")).toHaveLength(0);
    expect(openRows()).toEqual(["more"]);
    expect(alertIn("more")).toBe(tooMany);
    expect(propsOf(field("[data-routine-domains]")).value).toBe(sites.join("\n"));
    await type(field("[data-routine-domains]"), sites.slice(1).join("\n"));
    await save();
    expect(body().steps[0].sources.domains).toEqual(sites.slice(1));
  });

  it("of a task opens where the pages to read are when the server refuses one, also with the web turned off", async () => {
    const sources = { row: true, rowUrl: null, viewId: null, workspace: false, web: false, domains: [], addresses: ["http://10.0.0.8/status"] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: {} };
    const steps: Automation["steps"] = [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }];
    await open(automation({ databaseId: "db1", trigger: { type: "row_added" }, timeZone: null, steps, access: { edit: "owner", ask: true } }));
    const text = t("error.aiWebAddress", { entry: "http://10.0.0.8/status" });
    standIn.refusal = new ApiError(400, "bad_step", text, { address: "http://10.0.0.8/status" });
    await type(name(), "Another name");
    await save();
    expect(openRows()).toEqual(["more"]);
    expect(alertIn("more")).toBe(text);
    await type(field("[data-routine-addresses]"), "");
    await save();
    expect(body().steps[0].sources).not.toHaveProperty("addresses");
  });

  it("of a task that doesn't use the web asks for no page to read, and shows a list that is there", async () => {
    const sources = { row: true, rowUrl: null, viewId: null, workspace: false, web: false, domains: [], addresses: ["https://example.org/pool/hours"] };
    const output = { kind: "rows" as const, databaseId: "db1", max: 5, values: {} };
    const steps: Automation["steps"] = [{ type: "ai", instructions: "Find news", sources, depth: "quick", output }];
    await open(automation({ databaseId: "db1", trigger: { type: "row_added" }, timeZone: null, steps, access: { edit: "owner", ask: true } }));
    expect(value("more")).not.toContain(t("routine.line.addresses", { count: 1 }));
    await toggleRow("more");
    expect(propsOf(field("[data-routine-addresses]")).value).toBe("https://example.org/pool/hours");
    expect(section("more").textContent).toContain(t("automation.aiAddressesOff"));
    expect(section("more").textContent).not.toContain(t("automation.aiAddressesHint"));
    expect(all("[data-routine-domains]", section("more"))).toHaveLength(0);
    await type(field("[data-routine-addresses]"), "");
    expect(all("[data-routine-addresses]", section("more"))).toHaveLength(0);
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

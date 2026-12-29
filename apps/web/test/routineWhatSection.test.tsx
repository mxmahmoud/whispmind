import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type ButtonStep } from "@whispmind/shared";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { RoutineEditor } from "../src/routines/RoutineEditor";
import { all, automation, choose, chosen, click, draw, one, radio, section, setup, standIn, store, teardown, toggleRow, type, value } from "./routineStandIn";

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
  setLocaleResolver(() => "en");
});

const create = async () => {
  await draw(<RoutineEditor id="new" onClose={() => {}} />);
  await toggleRow("what");
};
const open = async (steps: ButtonStep[]) => {
  store(automation({ steps }));
  await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
  await toggleRow("what");
};
const folded = () => all("[data-routine-step]");
const fiveSteps: ButtonStep[] = [
  { type: "add_row", databaseId: "db1", values: {}, open: false },
  { type: "create_page", parentId: "p1", templateId: null, title: "Week", open: false },
  { type: "append_page", pageId: "p1", content: "Line" },
  { type: "add_row", databaseId: "db1", values: {}, open: false },
  { type: "notify", to: [{ kind: "runner" }], title: "Done" },
];

describe("the three choices", () => {
  it("are a message, a task in words and fixed steps, each with one line", async () => {
    await create();
    expect(chosen().filter((v) => v !== "times")).toContain("task");
    for (const key of ["routine.what.message", "routine.what.task", "routine.what.steps", "routine.what.messageHelp", "routine.what.taskHelp", "routine.what.stepsHelp"] as const)
      expect(section("what").textContent).toContain(t(key));
    expect(all("textarea", section("what"))).toHaveLength(1);
    await choose(radio("message"));
    expect(all("input", section("what")).map((i) => i.getAttribute("aria-label")).filter(Boolean)).toEqual([t("routine.what.title")]);
  });

  it("has the task switched off, and says why, while AI is off", async () => {
    standIn.ai = false;
    await create();
    expect(radio("task")!.hasAttribute("disabled")).toBe(true);
    // AI may well be on for the rest of the app: only what is said of routines is true in both cases.
    expect(section("what").textContent).toContain("AI in routines is off on this server.");
    expect(radio("steps")!.hasAttribute("disabled")).toBe(false);
  });

  it("turns a task that holds nothing into one step that tells you, and back while that is untouched", async () => {
    await create();
    await choose(radio("steps"));
    expect(folded().map((s) => s.getAttribute("data-step"))).toEqual(["notify"]);
    expect(one("[data-step-head]").textContent).toContain("Notify you");
    expect(radio("task")!.hasAttribute("disabled")).toBe(false);
    await choose(radio("task"));
    await type(one("textarea"), "Sum up what is new.");
    await choose(radio("steps"));
    expect(folded().map((s) => s.getAttribute("data-step"))).toEqual(["ai", "notify"]);
  });

  it("gives a guest no choice, only the steps", async () => {
    standIn.user = { ...standIn.user, role: "guest" };
    await create();
    expect(radio("steps")).toBeUndefined();
    expect(folded()).toHaveLength(1);
  });

  it("only goes back to a short form while the steps have its shape", async () => {
    await open(fiveSteps);
    expect(radio("message")!.hasAttribute("disabled")).toBe(true);
    expect(radio("task")!.hasAttribute("disabled")).toBe(true);
    expect(section("what").textContent).toContain(t("routine.what.onlySteps"));
    expect(chosen()).toContain("steps");
  });
});

describe("a task's words", () => {
  it("take no variable of a row, and the row says so before a save is refused", async () => {
    await create();
    await type(one("textarea"), "Sum up {{row.Name}}");
    expect(section("what").textContent).toContain(t("routine.what.onlyTodayNow"));
    await toggleRow("what");
    expect(value("what")).toBe(t("routine.what.onlyTodayNow"));
    expect(value("what")).toContain(t("value.today"));
  });
});

describe("fixed steps", () => {
  it("offer to collect the day's news for a row that is added, and not for one that is removed", async () => {
    for (const [when, shown] of [["row_added", 1], ["row_removed", 0]] as const) {
      store(automation({ trigger: { type: when }, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Done" }, { type: "webhook", url: "https://example.org/hook" }] }));
      await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
      await toggleRow("what");
      await click(one("[data-step-head]"));
      expect([when, all("[data-notify-quiet]").length, all("[data-notify-daily]").length]).toEqual([when, 1, shown]);
      await teardown();
      setup();
    }
  });

  it("are one line each, and open one at a time", async () => {
    await open(fiveSteps);
    expect(folded()).toHaveLength(5);
    expect(folded().map((s) => s.getAttribute("data-open"))).toEqual(Array(5).fill("false"));
    const heads = all("[data-step-head]");
    for (const head of heads.slice(0, 2)) await click(head);
    expect(folded().map((s) => s.getAttribute("data-open"))).toEqual(["false", "true", "false", "false", "false"]);
    expect(one("[data-step-head]").textContent).toContain("Appointments");
  });

  it("that can't be read are said to be so", async () => {
    await open([{ type: "unreadable" } as unknown as ButtonStep]);
    expect(section("what").textContent).toContain(t("button.step.unreadable"));
  });
});

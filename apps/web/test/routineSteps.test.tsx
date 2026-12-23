import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type ButtonStep, type DatabaseData } from "@whispmind/shared";

// Fixed steps and column values inside a routine's overlay: a step that opens stays in sight, a wide database takes no
// more room than a narrow one, and what is taken off is gone from the save. And where "New routine" puts its menu.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: object) => {
    if (path === "/databases/db1" && gone) throw new ApiError(404, "not_found", "Not found");
    return path === "/databases/wide" ? { database: WIDE } : standIn.api(path, init);
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { ApiError } from "../src/lib/api";
import { NewRoutineButton } from "../src/routines/NewRoutineChooser";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import { FakeNode } from "./fakeDom";
import { all, automation, button, click, DATABASE, draw, one, section, setup, standIn, store, teardown, toggleRow, type } from "./routineStandIn";

const WIDE = {
  ...DATABASE,
  id: "wide",
  title: "Ideas",
  properties: Array.from({ length: 15 }, (_, i) => ({ id: `c${i}`, name: i ? `Column ${i}` : "Name", type: i ? "text" : "title", config: {}, position: i })),
} as unknown as DatabaseData;

/** The routine's own database was deleted, or is no longer shared with the person. */
let gone = false;

beforeEach(() => {
  gone = false;
  setup();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
});

const open = async (steps: ButtonStep[], row: string) => {
  store(automation({ steps }));
  await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
  await toggleRow(row);
};
const addRow = (values: Record<string, string>): ButtonStep => ({ type: "add_row", databaseId: "wide", values, open: false });
const head = (i: number) => one("[data-step-head]", one(`[data-routine-step='${i}']`));
const save = () => click(button(t("common.save")));
const saved = () => standIn.sent("PUT").at(-1)!.body;

describe("a step that opens", () => {
  /** Of the overlay's body, in the window. */
  const BODY = { top: 100, height: 300 };
  const HEAD = 52;
  const FIELDS = 600;

  /** Heads one under the other, 200 px down in the row, and the fields of the open one under its head. */
  function layOut() {
    Object.assign(FakeNode.prototype, {
      getBoundingClientRect(this: FakeNode) {
        const body = one("[data-overlay-body]");
        const steps = all("[data-routine-step]");
        const at = steps.indexOf(this);
        const box = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 0, width: 0, height });
        if (at < 0) return box(BODY.top, this === body ? BODY.height : 0);
        const above = steps.slice(0, at).reduce((sum, step) => sum + HEAD + (step.getAttribute("data-open") === "true" ? FIELDS : 0), 0);
        return box(BODY.top + 200 + above - body.scrollTop, HEAD);
      },
    });
  }
  const top = (i: number) => (one(`[data-routine-step='${i}']`) as unknown as Element).getBoundingClientRect().top;

  it("has its head line in sight, also when one above it folds away", async () => {
    await open([addRow({}), addRow({}), addRow({}), addRow({}), { type: "notify", to: [{ kind: "runner" }], title: "Done" }], "what");
    layOut();
    await click(head(2));
    expect(top(2)).toBe(BODY.top);
    // Scrolled to the fifth, whose head is in sight under the open third.
    one("[data-overlay-body]").scrollTop = 900;
    expect(top(4)).toBeLessThan(BODY.top + BODY.height);
    await click(head(4));
    expect(one("[data-routine-step='2']").getAttribute("data-open")).toBe("false");
    expect(top(4)).toBeGreaterThanOrEqual(BODY.top);
    expect(top(4)).toBeLessThan(BODY.top + BODY.height);
  });

  it("does not move anything when it closes", async () => {
    await open([addRow({}), addRow({})], "what");
    layOut();
    await click(head(1));
    const body = one("[data-overlay-body]");
    const was = body.scrollTop;
    await click(head(1));
    expect(body.scrollTop).toBe(was);
  });
});

describe("adding a step", () => {
  const BODY = { top: 100, height: 300 };
  const area = () => one("[data-add-step-toggle]").parentNode!.parentNode!;

  /** The button at `at` px of what scrolls, with its choices under it. */
  function layOut(at: number, height: number) {
    Object.assign(FakeNode.prototype, {
      getBoundingClientRect(this: FakeNode) {
        const body = one("[data-overlay-body]");
        const [top, size] = this === body ? [BODY.top, BODY.height] : this === area() ? [BODY.top + at - body.scrollTop, height] : [0, 0];
        return { top, bottom: top + size, left: 0, right: 0, width: 0, height: size };
      },
    });
  }
  const seen = () => {
    const { top, bottom } = (area() as unknown as Element).getBoundingClientRect();
    return top >= BODY.top && bottom <= BODY.top + BODY.height;
  };

  it("shows the button with all its choices, wherever it stood", async () => {
    await open([addRow({}), { type: "notify", to: [{ kind: "runner" }], title: "Done" }], "what");
    const body = one("[data-overlay-body]");
    const toggle = one("[data-add-step-toggle]");
    // At the lower edge, its choices would open under it.
    layOut(280, 240);
    body.scrollTop = 0;
    await click(toggle);
    expect(all("[data-add-step]")).toHaveLength(1);
    expect(body.scrollTop).toBe(220);
    expect(seen()).toBe(true);
    await click(toggle);
    // The step that folds for it was above it: it moves up, out of sight.
    layOut(280, 240);
    body.scrollTop = 900;
    await click(toggle);
    expect(seen()).toBe(true);
    await click(toggle);
    // In sight already: nothing moves.
    layOut(280, 240);
    body.scrollTop = 250;
    await click(toggle);
    expect(body.scrollTop).toBe(250);
  });
});

describe("a routine whose database can't be opened", () => {
  it("says so in the step that changes the row, and does not load for good", async () => {
    gone = true;
    store(automation({ databaseId: "db1", trigger: { type: "row_added" }, steps: [{ type: "update_row", values: { title: "New" } }, addRow({})] }));
    await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
    await toggleRow("what");
    await click(head(0));
    const step = one("[data-routine-step='0']");
    expect(step.textContent).toContain(t("routine.step.noDatabase"));
    expect(step.textContent).not.toContain(t("common.loading"));
  });
});

describe("a database with 15 columns", () => {
  const task = (values: Record<string, string>): ButtonStep[] => [
    {
      type: "ai",
      instructions: "Find news",
      sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] },
      depth: "quick",
      output: { kind: "rows", databaseId: "wide", max: 5, values },
    },
  ];
  const values = (row: string) => one("[data-column-values]", section(row));

  it.each([
    ["what", addRow({})],
    ["more", task({})],
  ])("adds one control and no field to the row %s", async (row, steps) => {
    await open([steps].flat(), row);
    if (row === "what") await click(head(0));
    expect(all("input", values(row))).toHaveLength(0);
    expect(all("button", values(row))).toHaveLength(1);
  });

  it("draws the two columns that have a value", async () => {
    await open(task({ c3: "Three", c0: "New" }), "more");
    expect(all("[data-value-line]", values("more")).map((n) => n.getAttribute("data-value-line"))).toEqual(["c0", "c3"]);
    expect(all("input", values("more"))).toHaveLength(2);
    expect(all("[data-add-value-toggle]", values("more"))).toHaveLength(1);
  });

  it("saves a value that is added, and none that is taken off", async () => {
    await open([addRow({ c0: "New", c3: "Three" })], "what");
    await click(head(0));
    await click(one("[data-add-value-toggle]"));
    await click(one("[data-add-value-of='c5']"));
    await type(all("input", one("[data-value-line='c5']"))[0], "Five");
    const remove = all("button", one("[data-value-line='c3']")).find((b) => b.getAttribute("aria-label") === t("routine.read.remove", { name: "Column 3" }));
    await click(remove);
    await save();
    expect(saved().steps).toEqual([addRow({ c0: "New", c5: "Five" })]);
  });

  it("does not count a line still empty as a change", async () => {
    await open(task({}), "more");
    await click(one("[data-add-value-toggle]"));
    await click(one("[data-add-value-of='c5']"));
    await click(button(t("common.cancel")));
    expect(standIn.questions).toEqual([]);
  });
});

describe("a step that opened what it made", () => {
  it("is saved as it was stored", async () => {
    const page: ButtonStep = { type: "create_page", parentId: "p1", templateId: null, title: "Week", open: true };
    await open([page, addRow({})], "what");
    await click(head(0));
    expect(section("what").textContent).toContain(t("routine.step.opens"));
    await type(all("input", section("what")).find((i) => i.getAttribute("aria-label") === t("button.pageTitle")), "Month");
    await save();
    expect(saved().steps[0]).toEqual({ ...page, title: "Month" });
  });
});

describe("the menu of New routine", () => {
  it("ends where its button does", async () => {
    await draw(<NewRoutineButton onOpen={() => {}} />, "/routines");
    Object.assign(one("[data-routine-new]"), { getBoundingClientRect: () => ({ top: 48, bottom: 92, left: 999, right: 1120 }) });
    await click(one("[data-routine-new]"));
    const panel = one("[data-routine-chooser]").parentNode!.parentNode!;
    expect(panel.getAttribute("class")).toContain("nt-pop");
    expect([panel.style.left, panel.style.width]).toEqual(["700px", "420px"]);
  });
});

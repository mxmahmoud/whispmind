import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, type Locale } from "@whispmind/shared";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { RoutineEditor } from "../src/routines/RoutineEditor";
import { FakeNode } from "./fakeDom";
import { all, automation, doc, draw, one, rows, setup, standIn, store, teardown } from "./routineStandIn";

beforeEach(() => setup({ small: true }));
afterEach(async () => {
  await teardown();
  setLocaleResolver(() => "en");
});

/** Everything in the overlay that can be tapped or typed into, as a list to read. */
function tappable(): string[] {
  const found = one("[role='dialog']").all().filter((n: FakeNode) =>
    ["BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(n.nodeName) ||
    (n.nodeName === "A" && n.hasAttribute("href")) ||
    ["switch", "tab", "radio"].includes(n.getAttribute("role") ?? "") ||
    n.getAttribute("tabindex") === "0",
  );
  return found.map((n) => `${n.nodeName} ${n.getAttribute("aria-label") ?? n.textContent}`);
}

/** How many characters of the closed line's size fit one line of a row on a 390 px screen. */
const PER_LINE = 40;

/** A closed row holds its title and one line: no paragraph, no field, no second line of help. */
function closedRowsAreBare() {
  for (const row of all("[data-routine-section]")) {
    const inside = row.all();
    expect(inside.filter((n: FakeNode) => ["P", "INPUT", "SELECT", "TEXTAREA"].includes(n.nodeName))).toEqual([]);
    expect(all("button", row)).toHaveLength(1);
    expect(all("[data-routine-value]", row)).toHaveLength(1);
    const value = one("[data-routine-value]", row);
    // Cut off with dots rather than wrapped, and never more than two lines' worth of words to cut.
    expect(value.getAttribute("class")).toContain("truncate");
    expect(value.textContent.length).toBeLessThanOrEqual(2 * PER_LINE);
  }
}

const fresh = (databaseId?: string) => draw(<RoutineEditor id="new" databaseId={databaseId} onClose={() => {}} />);

const busy = () =>
  automation({
    databaseId: "db1",
    name: "Weekly digest",
    steps: [
      { type: "ai", instructions: "Sum up the week", sources: { workspace: false, web: true, row: false, rowUrl: false, pages: [], databases: ["db1"] }, output: { kind: "text" }, depth: "quick" },
      { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" },
    ] as never,
  });

const saved = async () => {
  store(busy());
  await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
};

describe.each(["en", "de", "fr", "es", "it"] as Locale[])("a closed routine on a phone (%s)", (language) => {
  beforeEach(() => setLocaleResolver(() => language));

  it("has nine things to tap when new: the name, six rows, Cancel and Save", async () => {
    await fresh();
    expect(rows()).toHaveLength(6);
    expect(tappable(), tappable().join("\n")).toHaveLength(9);
    closedRowsAreBare();
  });

  it("has at most eleven when new from a database's door", async () => {
    await draw(<RoutineEditor id="new" databaseId="db1" onClose={() => {}} onBack={() => {}} />);
    expect(rows()).toContain("permissions");
    expect(tappable().length, tappable().join("\n")).toBeLessThanOrEqual(11);
    closedRowsAreBare();
  });

  it("adds no more than the switch, the menu, two tabs and one status control when saved", async () => {
    await saved();
    expect(all("[role='switch']")).toHaveLength(1);
    expect(tappable().length, tappable().join("\n")).toBeLessThanOrEqual(16);
    closedRowsAreBare();
  });
});

describe("a closed routine", () => {
  it("holds nothing in the body but its rows", async () => {
    standIn.ai = true;
    await fresh();
    const body = one("[data-overlay-body]", doc.body);
    const content = body.children[0]!.children;
    expect(content.every((n) => n.hasAttribute("data-routine-section"))).toBe(true);
  });
});

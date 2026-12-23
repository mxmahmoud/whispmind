import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type Automation, type AutomationHold, type ButtonStep, type DatabaseRow } from "@whispmind/shared";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { ApiError } from "../src/lib/api";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import { more, restore, serve } from "./routineServer";
import { all, automation, click, doc, draw, one, section, setup, standIn, store, teardown, toggleRow, type } from "./routineStandIn";

beforeEach(() => {
  setup();
  serve();
});
afterEach(async () => {
  await teardown();
  restore();
});

const open = async (patch: Partial<Automation> = {}, at = "/routines/r1") => {
  store(automation(patch));
  await draw(<RoutineEditor id="r1" onClose={() => {}} />, at);
};

const tries = () => all("[data-routine-try]", doc.body);
const runs = () => standIn.sent("POST").filter((c) => c.path.endsWith("/run"));
const openMenu = () => click(one("[data-routine-menu]"));

const task: ButtonStep[] = [
  { type: "ai", instructions: "Sum up the week", sources: { workspace: false, web: true, row: false, rowUrl: null, pages: [], databases: [] }, output: { kind: "text" }, depth: "quick" },
  { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" },
] as never;

const rows = [
  { id: "row1", title: "Older", createdAt: "2030-01-01T00:00:00.000Z" },
  { id: "row2", title: "Newer", createdAt: "2030-02-01T00:00:00.000Z" },
] as unknown as DatabaseRow[];

const onRows = { databaseId: "db1", trigger: { type: "row_added" } as const, steps: task, enabled: false };

describe("where the trial stands", () => {
  it("is in the status line while the routine is off, and nowhere else", async () => {
    await open({ steps: task });
    expect(all("[data-routine-try]", one("[data-routine-status]"))).toHaveLength(1);
    expect(tries()).toHaveLength(1);
    await openMenu();
    expect(tries()).toHaveLength(1);
    expect(all("[role='menuitem']").filter((n) => n.hasAttribute("data-routine-try"))).toHaveLength(0);
  });

  it("is in the menu while the routine is on", async () => {
    await open({ enabled: true });
    expect(all("[data-routine-status]")).toHaveLength(0);
    expect(tries()).toHaveLength(0);
    await openMenu();
    expect(all("[role='menuitem']").filter((n) => n.hasAttribute("data-routine-try"))).toHaveLength(1);
    await click(one("[data-routine-try]"));
    expect(runs().map((c) => c.body)).toEqual([{ trial: true }]);
    expect(one("[data-routine-tab='history']").getAttribute("aria-selected")).toBe("true");
  });

  it("is in the status line of one that only runs by hand", async () => {
    await open({ trigger: { type: "manual" }, enabled: true });
    expect(all("[data-routine-try]", one("[data-routine-status]"))).toHaveLength(1);
  });

  it.each([
    ["fixed steps", { steps: [{ type: "webhook", url: "https://example.org/hook" }] as ButtonStep[] }],
    ["another person's routine", { createdBy: "u2", createdByName: "Sam" }],
    ["a removed row", { databaseId: "db1", trigger: { type: "row_removed" } as const }],
  ])("is not offered for %s", async (_what, patch) => {
    await open(patch as Partial<Automation>);
    expect(tries()).toHaveLength(0);
  });

  it("is not offered to a guest", async () => {
    standIn.user = { ...standIn.user, role: "guest" };
    await open();
    expect(tries()).toHaveLength(0);
  });
});

describe("trying it", () => {
  it("asks for a trial and shows its line with what a trial does, one at a time", async () => {
    await open({ steps: task });
    await click(one("[data-routine-try]"));
    expect(runs().map((c) => [c.path, c.body])).toEqual([["/automations/r1/run", { trial: true }]]);
    const line = one("[data-routine-run='run1']");
    expect(line.textContent).toContain(t("routine.trial.note"));
    expect(line.textContent).toContain(t("routine.trial.working"));
    expect(one("[data-routine-try]").hasAttribute("disabled")).toBe(true);
  });

  it("saves what was changed first, and leaves it off as it was", async () => {
    await open();
    await toggleRow("what");
    await type(all("input", section("what")).find((i) => i.getAttribute("aria-label") === t("routine.what.title")), "Water the herbs");
    await click(one("[data-routine-try]"));
    expect(standIn.calls.filter((c) => c.method !== "GET").map((c) => c.method + " " + c.path)).toEqual(["PUT /automations/r1", "POST /automations/r1/run"]);
    expect(standIn.sent("PUT")[0]!.body.enabled).toBe(false);
  });

  it("leaves a routine that is on as it is, on", async () => {
    await open({ enabled: true });
    await toggleRow("what");
    await type(all("input", section("what")).find((i) => i.getAttribute("aria-label") === t("routine.what.title")), "Water the herbs");
    await openMenu();
    await click(one("[data-routine-try]"));
    expect(standIn.sent("PUT")[0]!.body.enabled).toBe(true);
    expect(runs()).toHaveLength(1);
  });

  it("does not run when the save is refused", async () => {
    await open();
    await toggleRow("what");
    await type(all("input", section("what")).find((i) => i.getAttribute("aria-label") === t("routine.what.title")), "Water the herbs");
    standIn.refusal = new ApiError(400, "bad_step", "Not like this");
    await click(one("[data-routine-try]"));
    expect(runs()).toHaveLength(0);
  });

  it("asks which row for a routine about rows, and says which one it takes otherwise", async () => {
    more.rows = rows;
    await open(onRows);
    await click(one("[data-routine-try]"));
    expect(runs()).toHaveLength(0);
    const list = one("select", one("[data-routine-try-row]"));
    expect(list.options.map((o) => o.textContent)).toEqual(["The row changed last", "Newer", "Older"]);
    await click(one("[data-routine-try-start]"));
    expect(runs().map((c) => c.body)).toEqual([{ trial: true }]);
  });

  it("says that a routine about a date takes the row with the next one", async () => {
    more.rows = rows;
    await open({ ...onRows, trigger: { type: "date_reached", propertyId: "date" } });
    await click(one("[data-routine-try]"));
    expect(one("select", one("[data-routine-try-row]")).options[0]!.textContent).toBe("The row with the next date");
  });

  it("tries with the row that was chosen", async () => {
    more.rows = rows;
    await open(onRows);
    await click(one("[data-routine-try]"));
    await type(one("select", one("[data-routine-try-row]")), "row1");
    await click(one("[data-routine-try-start]"));
    expect(runs().map((c) => c.body)).toEqual([{ trial: true, rowId: "row1" }]);
    expect(all("[data-routine-try-row]")).toHaveLength(0);
  });

  it("says in words that there is no row to try with", async () => {
    await open(onRows);
    standIn.refusal = new ApiError(400, "no_row", t("common.errorStatus", { status: 400 }));
    await click(one("[data-routine-try]"));
    await click(one("[data-routine-try-start]"));
    expect(standIn.alerts).toEqual([t("error.routine.no_row")]);
    expect(tries()).toHaveLength(1);
  });

  it("is taken away where the server has no trial, after saying so", async () => {
    await open({ steps: task });
    standIn.refusal = new ApiError(400, "no_trial", t("common.errorStatus", { status: 400 }));
    await click(one("[data-routine-try]"));
    expect(standIn.alerts).toEqual([t("error.routine.no_trial")]);
    expect(tries()).toHaveLength(0);
  });
});

describe("its result", () => {
  it("waits in the history when the routine is opened again", async () => {
    const hold: AutomationHold = {
      runId: "h1",
      at: "2030-01-01T10:00:00.000Z",
      until: "2030-01-15T10:00:00.000Z",
      trial: true,
      why: "trial",
      preview: { kind: "text", to: "message", pageId: null, text: "All quiet." },
      seen: "v1",
    };
    more.holds = [hold];
    await open(
      { steps: task, runs: [{ id: "h1", aiRunId: null, at: hold.at, rowId: null, rowTitle: "", error: null, note: null, status: "held", reason: null, durationMs: 5, outcome: { trial: true } }] },
      "/routines/r1?tab=history&run=h1",
    );
    const card = one("[data-routine-hold='h1']");
    expect(card.textContent).toContain("Trial result: A message for you.");
    expect(card.textContent).toContain("All quiet.");
    expect(all("[data-routine-hold-apply]", card)).toHaveLength(1);
    expect(all("[data-routine-hold-dismiss]", card)).toHaveLength(1);
  });
});

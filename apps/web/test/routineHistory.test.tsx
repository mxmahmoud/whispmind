import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type AutomationHold, type AutomationRun } from "@whispmind/shared";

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
import { RoutinesList } from "../src/routines/RoutinesList";
import { RoutinesPage } from "../src/routines/RoutinesPage";
import { FakeNode } from "./fakeDom";
import { more, restore, serve } from "./routineServer";
import { address, all, automation, click, draw, one, setup, standIn, store, teardown } from "./routineStandIn";

beforeEach(() => {
  setup();
  serve();
});
afterEach(async () => {
  await teardown();
  restore();
});

const run = (id: string, over: Partial<AutomationRun> = {}): AutomationRun => ({
  id,
  aiRunId: null,
  at: "2030-01-01T10:00:00.000Z",
  rowId: null,
  rowTitle: "",
  error: null,
  note: null,
  status: "ok",
  reason: null,
  durationMs: 48_213,
  outcome: null,
  ...over,
});

const history = (runs: AutomationRun[], patch = {}, at = "/routines/r1?tab=history") => {
  store(automation({ runs, ...patch }));
  return draw(<RoutineEditor id="r1" onClose={() => {}} />, at);
};

const line = (id: string) => one(`[data-routine-run='${id}']`);

const hold = (over: Partial<AutomationHold> = {}): AutomationHold => ({
  runId: "h1",
  at: "2030-01-01T10:00:00.000Z",
  until: "2030-01-15T10:00:00.000Z",
  trial: false,
  why: "ask",
  preview: { kind: "rows", databaseId: "ideas", titles: ["First", "<b>Second</b>"] },
  seen: "v1",
  ...over,
});
const held = run("h1", { status: "held", outcome: { hold: { proposed: 2, until: "2030-01-15T10:00:00.000Z", why: "ask", state: "open" } } });

describe("the runs", () => {
  it("say each state and reason in words, and how long they took", async () => {
    await history([
      run("ok", { outcome: { rows: 3 } }),
      run("queued", { status: "queued", durationMs: null }),
      run("running", { status: "running", durationMs: null }),
      run("waiting", { status: "waiting", durationMs: null }),
      held,
      run("conditions", { status: "skipped", reason: "conditions" }),
      run("skipped", { status: "skipped" }),
      run("failed", { status: "error", error: "The address answered 500", outcome: { rows: 1 } }),
    ]);
    expect(all("[data-routine-run]")).toHaveLength(8);
    expect(line("ok").getAttribute("data-run-status")).toBe("ok");
    expect(line("ok").textContent).toContain("3 rows added");
    // Seconds and no milliseconds: words one can read.
    expect(line("ok").textContent).toContain("48 sec");
    for (const status of ["queued", "running", "waiting"] as const) {
      expect(line(status).textContent.toLowerCase()).toContain(t(`automation.state.${status}`).toLowerCase().replace(/\.$/, ""));
      expect(line(status).all().some((n) => (n.getAttribute("class") ?? "").includes("animate-spin"))).toBe(true);
    }
    expect(line("h1").textContent).toContain("2 suggestions waiting");
    expect(line("conditions").textContent.toLowerCase()).toContain(t("automation.skip.conditions").toLowerCase().replace(/\.$/, ""));
    expect(line("skipped").textContent.toLowerCase()).toContain(t("automation.skipped").toLowerCase().replace(/\.$/, ""));
    expect(line("failed").textContent).toContain(t("routine.line.failed").replace(/^./, (c) => c.toUpperCase()));
    expect(line("failed").textContent).toContain("1 row added");
    expect(line("failed").textContent).toContain("The address answered 500");
    expect(one("[data-routine-editor]").textContent).toContain(t("routine.history.kept"));
  });

  it("say that there are none yet", async () => {
    await history([]);
    expect(one("[data-routine-editor]").textContent).toContain(t("ai.admin.runsNone"));
  });

  it("show the AI run on request, to the person it ran as", async () => {
    await history([run("a", { aiRunId: "ai1" })]);
    const toggle = one("[data-ai-run-toggle]", line("a"));
    expect(toggle.textContent).toBe(t("automation.aiRunShow"));
    expect(all("[data-routine-ai-run]")).toHaveLength(0);
    await click(toggle);
    expect(all("[data-routine-ai-run]")).toHaveLength(1);
    expect(one("[data-ai-run-toggle]").textContent).toBe(t("automation.aiRunHide"));
  });

  it("offer Run again for a failed or skipped run, to its owner only, and show the run that started", async () => {
    await history([run("bad", { status: "error" }), run("skip", { status: "skipped" }), run("fine")]);
    expect(all("[data-routine-run-again]")).toHaveLength(2);
    await click(one("[data-routine-run-again]", line("bad")));
    expect(standIn.sent("POST").map((c) => [c.path, c.body])).toEqual([["/automations/r1/run", { runId: "bad" }]]);
    expect(line("run1").getAttribute("class")).toContain("bg-blue-50");
  });

  it("give an administrator looking at another person's routine no Run again, no error text and no results", async () => {
    standIn.user = { ...standIn.user, id: "u9", name: "Sam", role: "admin" };
    more.holds = [hold()];
    await history([run("bad", { status: "error", error: "secret" }), held], { createdBy: "u1", createdByName: "Alex" });
    expect(all("[data-routine-run]")).toHaveLength(2);
    expect(all("[data-routine-run-again]")).toHaveLength(0);
    expect(all("[data-routine-hold]")).toHaveLength(0);
    expect(standIn.calls.some((c) => c.path.endsWith("/holds"))).toBe(false);
    expect(one("[data-routine-editor]").textContent).not.toContain("secret");
  });

  it("show the reduced view codes and counts alone", async () => {
    standIn.detail.set("r1", { reduced: true, can: { edit: false, pause: false, turnOn: false, run: false, delete: false } });
    await history([run("a", { status: "error", aiRunId: "ai1", rowTitle: "", error: "secret" })], { createdBy: "u2" });
    expect(line("a").textContent).toContain(t("routine.line.failed").replace(/^./, (c) => c.toUpperCase()));
    expect(all("[data-ai-run-toggle]")).toHaveLength(0);
    expect(one("[data-routine-editor]").textContent).not.toContain("secret");
  });

  it("bring the run the address names into sight and mark it", async () => {
    Object.assign(FakeNode.prototype, {
      scrollTop: 0,
      getBoundingClientRect(this: FakeNode) {
        const top = this.getAttribute?.("data-overlay-body") != null ? 100 : this.getAttribute?.("data-routine-run") === "b" ? 500 : 0;
        return { top, bottom: top, left: 0, right: 0, width: 0, height: 0 };
      },
    });
    await history([run("a"), run("b")], {}, "/routines/r1?tab=history&run=b");
    expect(line("b").getAttribute("class")).toContain("bg-blue-50");
    expect(line("a").getAttribute("class")).not.toContain("bg-blue-50");
    expect((one("[data-overlay-body]") as unknown as { scrollTop: number }).scrollTop).toBe(392);
    delete (FakeNode.prototype as unknown as { scrollTop?: number }).scrollTop;
  });
});

describe("a result that waits", () => {
  const waiting = async (over: Partial<AutomationHold> = {}) => {
    more.holds = [hold(over)];
    await history([held]);
  };
  const card = () => one("[data-routine-hold='h1']");

  it("stands above the runs with its rows as text, where they would go and until when", async () => {
    await waiting();
    expect(card().textContent).toContain("2 new rows for a page you can't open");
    expect(card().textContent).toContain("First");
    // Text, never markup.
    expect(card().textContent).toContain("<b>Second</b>");
    expect(all("b", card())).toHaveLength(0);
    expect(card().textContent).toContain("Can be applied until Jan 15, 2030");
    expect(card().textContent).not.toContain(t("routine.history.instructions"));
  });

  it("names the database, counts the rows the preview leaves out and says that a source held instructions", async () => {
    standIn.detail.set("r1", { refs: { pages: { ideas: { title: "Ideas", icon: null, kind: "database" } }, views: {}, people: {} } });
    more.holds = [hold({ why: "instructions" })];
    await history([run("h1", { status: "held", outcome: { hold: { proposed: 12, until: "2030-01-15T10:00:00.000Z", why: "instructions", state: "open" } } })]);
    expect(card().textContent).toContain("12 new rows for Ideas");
    expect(card().textContent).toContain("and 10 more");
    expect(card().textContent).toContain(t("routine.history.instructions"));
  });

  it("says that a result could not be checked, and nothing of instructions", async () => {
    await waiting({ why: "unchecked" });
    expect(all("[role='note']", card()).map((note) => note.textContent)).toEqual(["This result could not be checked, so it waits for your OK."]);
  });

  it("shows a text in a box of its own height, as text", async () => {
    await waiting({ preview: { kind: "text", to: "append", pageId: "p1", text: "# not a heading\n[not](https://example.org) a link" } });
    const box = one("[data-routine-hold-text]", card());
    expect(box.getAttribute("class")).toContain("max-h-60");
    expect(box.getAttribute("class")).toContain("overflow-y-auto");
    expect(box.textContent).toBe("# not a heading\n[not](https://example.org) a link");
    expect(all("[data-routine-hold-sources]", card())).toHaveLength(0);
    expect(all("a", card())).toHaveLength(0);
    expect(card().textContent).toContain("Text for the end of a page you can't open");
  });

  it("names the values a change of the row would write", async () => {
    await waiting({ preview: { kind: "fields", names: ["Status", "Date"] } });
    expect(card().textContent).toContain("New values: Status and Date");
  });

  it("shows what each value would be where the server says it, as text", async () => {
    await waiting({ preview: { kind: "fields", names: ["Status", "Note"], values: ["Done", "<i>late</i>"] } as AutomationHold["preview"] });
    expect(card().textContent).toContain("Status: Done");
    expect(card().textContent).toContain("Note: <i>late</i>");
    expect(all("i", card())).toHaveLength(0);
  });

  it("shows every cell a row would have under its title, as text, in the box that scrolls", async () => {
    const link = "[here](https://example.org/x) and **more**";
    const cells = [
      [
        { name: "Details", value: `${"A long way. ".repeat(300)}LAST` },
        { name: "Kind", value: "Trip" },
      ],
      [],
      [{ name: "Note", value: `<a href="https://example.org">${link}</a>` }],
    ];
    more.holds = [hold({ preview: { kind: "rows", databaseId: "ideas", titles: ["Boat", "Bare", ""], cells } })];
    await history([run("h1", { status: "held", outcome: { hold: { proposed: 3, until: "2030-01-15T10:00:00.000Z", why: "ask", state: "open" } } })]);
    const box = one("[data-routine-hold-rows]", card());
    for (const name of ["max-h-60", "overflow-y-auto"]) expect(box.getAttribute("class")).toContain(name);
    expect(box.getAttribute("tabindex") ?? box.getAttribute("tabIndex")).toBe("0");
    expect(all("li", box).map((row) => row.textContent)).toEqual([
      `BoatDetails: ${cells[0]![0]!.value}Kind: Trip`,
      "Bare",
      `${t("common.untitled")}Note: ${cells[2]![0]!.value}`,
    ]);
    // Plain text whatever a cell holds, and nothing left to count.
    expect([...all("a", card()), ...all("strong", card())]).toEqual([]);
    expect(card().textContent).not.toMatch(/and \d+ more/);
  });

  const sources = "- Trains (https://example.org/a)\n- [Plans](https://example.org/b)";
  it.each<[string, AutomationHold["preview"]]>([
    ["a text", { kind: "text", to: "append", pageId: "p1", text: "Earlier.", sources }],
    ["named values", { kind: "fields", names: ["Status"], values: ["Done"], sources }],
    ["rows", { kind: "rows", databaseId: "ideas", titles: ["Boat"], cells: [[]], sources }],
    ["no row at all", { kind: "rows", databaseId: "ideas", titles: [], cells: [], sources }],
  ])("shows the sources a step would write with %s, as text, in the same box", async (_, preview) => {
    await waiting({ preview });
    const list = one("[data-routine-hold-sources]", one(`[data-routine-hold-${preview.kind}]`, card()));
    expect(list.textContent).toBe(`${t("ai.card.sources")}${sources}`);
    expect(all("a", card())).toHaveLength(0);
  });

  it("is applied with what was seen, and then is gone", async () => {
    await waiting();
    await click(one("[data-routine-hold-apply]", card()));
    expect(standIn.sent("POST").map((c) => [c.path, c.body])).toEqual([["/automations/r1/runs/h1/apply", { seen: "v1" }]]);
    expect(all("[data-routine-hold]")).toHaveLength(0);
  });

  it("is dismissed", async () => {
    await waiting();
    await click(one("[data-routine-hold-dismiss]", card()));
    expect(standIn.sent("POST").map((c) => c.path)).toEqual(["/automations/r1/runs/h1/dismiss"]);
    expect(all("[data-routine-hold]")).toHaveLength(0);
  });

  it.each([
    [409, "changed"],
    [409, "decided"],
    [410, "expired"],
  ] as const)("says in words why applying was refused (%s %s) and reads the list again", async (status, code) => {
    await waiting();
    standIn.refusal = new ApiError(status, code, t("common.errorStatus", { status }));
    more.holds = [hold()];
    const before = standIn.calls.filter((c) => c.path.endsWith("/holds")).length;
    await click(one("[data-routine-hold-apply]", card()));
    expect(one("[role='alert']").textContent).toBe(t(`error.routine.${code}`));
    expect(standIn.calls.filter((c) => c.path.endsWith("/holds")).length).toBeGreaterThan(before);
  });
});

describe("Run now from the list", () => {
  it("tells the page which run started", async () => {
    store(automation({ trigger: { type: "manual" } }));
    const ran = vi.fn();
    await draw(<RoutinesList onOpen={() => {}} onRan={ran} />, "/routines");
    await click(one("[data-routine-run-now]"));
    expect(ran).toHaveBeenCalledWith("r1", "run1");
  });

  it("opens the history of the routine at the new run", async () => {
    store(automation({ trigger: { type: "manual" } }));
    await draw(<RoutinesPage />, "/routines");
    await click(one("[data-routine-run-now]"));
    expect(address()).toBe("/routines/r1?tab=history&run=run1");
    expect(line("run1").getAttribute("class")).toContain("bg-blue-50");
  });
});

describe("Run now in the menu", () => {
  it("shows the history at the run it started", async () => {
    store(automation({ enabled: true, runs: [run("old")] }));
    await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
    await click(one("[data-routine-menu]"));
    await click(one("[data-routine-run-now]"));
    expect(line("run1").getAttribute("class")).toContain("bg-blue-50");
    expect(one("[data-routine-tab='history']").getAttribute("aria-selected")).toBe("true");
  });
});

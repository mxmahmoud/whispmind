import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, tIn, type AutomationHold, type AutomationRun } from "@whispmind/shared";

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
import { address, all, automation, click, does, draw, one, section, setup, standIn, status, store, teardown, toggleRow, type } from "./routineStandIn";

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
/** One line of History as it is read: when, for how long and what about, then what it came to. */
const said = (id: string) => all("p", line(id)).map((p) => p.textContent);
const actions = () => all("button", one("[data-overlay-actions]")).map((b) => b.textContent);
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
    // Its turn may be a minute away, or a further try after an outage, which comes far later: the line says both.
    expect(line("queued").textContent).toContain(
      "Waiting for its turn. This can take a minute, or up to about an hour when the forecast or the AI service was not available and the run is tried again.",
    );
    for (const [locale, hour] of [["en", "an hour"], ["de", "einer Stunde"], ["fr", "une heure"], ["es", "una hora"], ["it", "un'ora"]] as const) {
      expect(tIn(locale, "routine.history.queued")).toContain(hour);
    }
    for (const status of ["queued", "running", "waiting"] as const) {
      if (status !== "queued") expect(line(status).textContent.toLowerCase()).toContain(t(`automation.state.${status}`).toLowerCase().replace(/\.$/, ""));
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

  it("are a line with when and for how long, in whole seconds from one on, and a line with what they came to", async () => {
    const at = "Jan 1, 2030, 10:00 AM";
    await history([
      run("quick", { durationMs: 80, outcome: { appended: 1 } }),
      run("one", { durationMs: 1400, outcome: { appended: 1 } }),
      run("slow", { durationMs: 7600, rowId: "row1", rowTitle: "Dentist", outcome: { appended: 1 } }),
      run("old", { durationMs: null }),
      run("waiting", { status: "waiting", durationMs: 5000 }),
    ]);
    const when = (id: string) => said(id)[0]!.replace(/\u202f/g, " ");
    expect(["quick", "one", "slow", "old", "waiting"].map(when)).toEqual([at, `${at} · 1 sec`, `${at} · 8 sec · Dentist`, at, at]);
    expect(said("quick")).toHaveLength(2);
  });

  it("have one button that covers the line, and Run again beside it, not under it", async () => {
    await history([run("bad", { aiRunId: "ai1", status: "error", error: "The address answered 500" })]);
    const toggle = one("[data-ai-run-toggle]", line("bad"));
    expect(toggle.getAttribute("class")).toContain("absolute -inset-2");
    const again = one("[data-routine-run-again]", line("bad"));
    expect(again.getAttribute("class")).toContain("z-10");
    // In one row with the words and the sign that something opens.
    const parts = again.parentNode!.children;
    expect([parts.length, parts.indexOf(again), parts[2]!.nodeName]).toEqual([3, 1, "svg"]);
    // The reason is in the part that is covered, at its full width.
    expect(toggle.parentNode!.textContent).toContain("The address answered 500");
    expect(again.parentNode!.textContent).not.toContain("The address answered 500");
    // Nothing in the line stands in from the edge of the tabs.
    expect(line("bad").getAttribute("class")).toContain("-mx-3 px-3");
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

  it("make the controls of an opened AI run as high as a finger on a phone, not the links in its answer", async () => {
    const text = "Two trains run, see [the timetable](https://example.org/a).\n\n- [Plans](https://example.org/b)\n\n```\ncode\n```";
    const result = { output: { kind: "text", text }, sources: [{ n: 1, type: "web", url: "https://example.org/a", title: "Trains", cited: true }], notices: [], web: true };
    const stepList = [{ seq: 0, kind: "draft", label: "", status: "done", shown: null, calls: 1, durationMs: 1, error: null, startedAt: null, finishedAt: null }];
    Object.assign(window, { clearTimeout });
    const served = standIn.api;
    standIn.api = async (path, init) => (path === "/ai/runs/ai1" ? { run: { id: "ai1", status: "done", stepList, result }, proposals: [], runsOn: true } : served(path, init));
    await history([run("a", { aiRunId: "ai1" })]);
    await click(one("[data-ai-run-toggle]", line("a")));
    const opened = one("[data-routine-ai-run]");
    const inAnswer = (n: FakeNode | null): boolean => !!n && ((n.getAttribute("class") ?? "").split(" ").includes("wm-markdown") || inAnswer(n.parentNode));
    const buttons = (answer: boolean) => all("button", opened).filter((b) => inAnswer(b) === answer);
    expect(buttons(true).map((b) => b.textContent)).toEqual(["the timetable", "Plans", t("common.copy")]);
    expect(buttons(false).map((b) => b.textContent)).toEqual([t("ai.card.showSteps"), "Trains(example.org)"]);
    // The page here has no styles: what they leave out is read from them.
    const rules = opened.getAttribute("class")!.split(" ").filter((c) => /^max-md:.*(min-h-11|-mt-3)$/.test(c));
    expect(rules).toHaveLength(2);
    for (const rule of rules) expect(rule).toContain(":not(.wm-markdown_*)");
    // "Details" of a step: 16 px of text with 22 above and 6 under it, which take no room of their own and lie over the
    // names of the steps there.
    const details = opened.getAttribute("class")!.split(" ").filter((c) => c.includes("summary"));
    expect(details.map((c) => c.slice(c.lastIndexOf(":") + 1)).sort()).toEqual(["-mb-1.5", "-mt-5.5", "pb-1.5", "pt-5.5", "relative"]);
    for (const rule of details) expect(rule).toMatch(/^max-md:\[&_\[data-step-state\]_summary\]:/);
  });

  it("bring an AI run that opens past the end of the list into sight, with its line", async () => {
    Object.assign(FakeNode.prototype, {
      scrollTop: 0,
      getBoundingClientRect(this: FakeNode) {
        const holds = this.children.some((n) => n.hasAttribute("data-routine-ai-run"));
        const [top, bottom] = this.hasAttribute("data-overlay-body") ? [100, 500] : holds ? [400, 700] : [0, 0];
        return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top };
      },
    });
    await history([run("a", { aiRunId: "ai1" })]);
    await click(one("[data-ai-run-toggle]", line("a")));
    expect((one("[data-overlay-body]") as unknown as { scrollTop: number }).scrollTop).toBe(200);
    delete (FakeNode.prototype as unknown as { scrollTop?: number }).scrollTop;
  });

  it("offer Run again for a failed or skipped run, to its owner only, and show the run that started", async () => {
    await history([run("bad", { status: "error" }), run("skip", { status: "skipped" }), run("fine")]);
    expect(all("[data-routine-run-again]")).toHaveLength(2);
    await click(one("[data-routine-run-again]", line("bad")));
    expect(standIn.sent("POST").map((c) => [c.path, c.body])).toEqual([["/automations/r1/run", { runId: "bad" }]]);
    expect(line("run1").getAttribute("class")).toContain("bg-blue-50");
  });

  it("ask before a failed run that did part of its work is done again, with what it did", async () => {
    const failed = (outcome: AutomationRun["outcome"]) => history([run("bad", { status: "error", outcome })]);
    const again = () => click(one("[data-routine-run-again]", line("bad")));
    const counts = { rows: 1, told: 2 };
    await failed({ ...counts, unread: 1 });
    standIn.answers = [false];
    await again();
    expect(standIn.questions).toEqual(["1 row added, 2 people told before it failed. Do all steps again?"]);
    expect(standIn.sent("POST")).toEqual([]);
    await again();
    expect(standIn.sent("POST")).toHaveLength(1);
    // Nothing done yet, or a trial, which changes nothing by itself.
    for (const outcome of [{ unread: 1 }, { ...counts, trial: true as const }]) {
      await teardown();
      setup();
      await failed(outcome);
      await again();
      expect([standIn.questions.length, standIn.sent("POST").length]).toEqual([0, 1]);
    }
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
    // The usual grey is too weak on that blue, also in the AI run opened there, which has greys of its own.
    const stronger = "[&_.text-neutral-500]:text-neutral-600";
    expect(line("b").getAttribute("class")!.split(" ")).toContain(stronger);
    expect(line("a").getAttribute("class")).not.toContain(stronger);
    expect((one("[data-overlay-body]") as unknown as { scrollTop: number }).scrollTop).toBe(392);
    delete (FakeNode.prototype as unknown as { scrollTop?: number }).scrollTop;
  });
});

describe("the action row of History", () => {
  it("has Close alone while there is nothing to save, and Cancel and Save when there is", async () => {
    await history([run("a")]);
    expect(actions()).toEqual([t("common.close")]);
    await type(one("[data-routine-name]"), "Digest");
    expect(actions()).toEqual([t("common.cancel"), t("common.save")]);
    await click(one("[data-routine-tab='settings']"));
    await type(one("[data-routine-name]"), "Weekly note");
    expect(actions()).toEqual([t("common.cancel"), t("common.save")]);
  });
});

describe("a result that waits", () => {
  const waiting = async (over: Partial<AutomationHold> = {}) => {
    more.holds = [hold(over)];
    await history([held]);
  };
  const card = () => one("[data-routine-hold='h1']");
  const title = () => all("input", section("what")).find((i) => i.getAttribute("aria-label") === t("routine.what.title"));

  it("is not listed a second time as a run, nor are the others left out", async () => {
    more.holds = [hold()];
    await history([held, run("a")]);
    expect(all("[data-routine-run]").map((r) => r.getAttribute("data-routine-run"))).toEqual(["a"]);
    expect(all("[data-routine-hold]")).toHaveLength(1);
  });

  it("opens the AI run it is from by its head", async () => {
    more.holds = [hold()];
    await history([{ ...held, aiRunId: "ai1" }]);
    await click(one("[data-ai-run-toggle]", card()));
    expect(all("[data-routine-ai-run]", card())).toHaveLength(1);
  });

  it("has Apply as the one strong button, and says on the button pressed that the answer is on its way", async () => {
    for (const [how, label] of [
      ["apply", "Applying…"],
      ["dismiss", "Dismissing…"],
    ] as const) {
      more.holds = [hold()];
      await history([held]);
      const [no, yes] = [one("[data-routine-hold-dismiss]", card()), one("[data-routine-hold-apply]", card())];
      expect([no.textContent, yes.textContent]).toEqual([t("ai.changes.dismiss"), t("ai.changes.apply")]);
      expect(yes.getAttribute("class")).toContain("bg-neutral-900");
      expect(no.getAttribute("class")).not.toContain("bg-neutral-900");
      let answer = () => {};
      more.decide = new Promise<void>((done) => (answer = done));
      await click(how === "apply" ? yes : no);
      expect((how === "apply" ? yes : no).textContent).toBe(label);
      expect((how === "apply" ? no : yes).textContent).toBe(t(how === "apply" ? "ai.changes.dismiss" : "ai.changes.apply"));
      expect([no, yes].map((b) => b.hasAttribute("disabled"))).toEqual([true, true]);
      await does(answer);
      await teardown();
      setup();
      serve();
    }
  });

  it("is said on Settings, which leads to its card, with the trial in the menu meanwhile", async () => {
    more.holds = [hold()];
    await history([held], {}, "/routines/r1");
    const waits = one("[data-routine-waits]");
    expect(waits.textContent).toBe("1 result waits for your OK");
    expect(all("[data-routine-try]")).toHaveLength(0);
    await click(one("[data-routine-menu]"));
    expect(all("[data-routine-try]")).toHaveLength(1);
    await click(waits);
    expect(card().textContent).toContain("First");
    expect(all("[data-routine-waits]")).toHaveLength(0);
    // There, the line says what it said before.
    expect(status()).toBe(t("routine.editor.off"));
  });

  it("counts them all on Settings", async () => {
    more.holds = [hold(), hold({ runId: "h2" })];
    await history([held], { enabled: true }, "/routines/r1");
    expect(one("[data-routine-status]").textContent).toBe("2 results wait for your OK");
  });

  it("is asked about before a save that dismisses it, and stays when the answer is no", async () => {
    more.holds = [hold()];
    await history([held], {}, "/routines/r1");
    await toggleRow("what");
    await type(title(), "Water the herbs");
    standIn.answers.push(false);
    await click(one("[data-routine-save]"));
    expect(standIn.questions).toEqual(["1 result still waits for your OK. Saving this change dismisses it."]);
    expect(standIn.sent("PUT")).toHaveLength(0);
    await click(one("[data-routine-save]"));
    expect(standIn.sent("PUT")).toHaveLength(1);
  });

  it("is not asked about for a change that leaves it, nor where none waits", async () => {
    more.holds = [hold()];
    await history([held], {}, "/routines/r1");
    await type(one("[data-routine-name]"), "Plants");
    await click(one("[data-routine-save]"));
    expect(standIn.sent("PUT")).toHaveLength(1);
    expect(standIn.questions).toEqual([]);
    await teardown();
    setup();
    serve();
    await history([run("a")], {}, "/routines/r1");
    await toggleRow("what");
    await type(title(), "Water the herbs");
    await click(one("[data-routine-save]"));
    expect(standIn.sent("PUT")).toHaveLength(1);
    expect(standIn.questions).toEqual([]);
  });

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
    expect(all("[role='note']", card()).map((note) => note.textContent)).toEqual(["This result could not be checked or corrected, so it waits for your OK."]);
    // After what it is about, before the buttons.
    const parts = one("[role='note']", card()).parentNode!.children;
    const at = (mark: string) => parts.findIndex((n) => n.hasAttribute(mark) || all(`[${mark}]`, n).length > 0);
    expect(at("data-routine-hold-rows")).toBeLessThan(parts.indexOf(one("[role='note']", card())));
    expect(parts.indexOf(one("[role='note']", card()))).toBeLessThan(at("data-routine-hold-apply"));
  });

  it("shows a text in a box of its own height, as text", async () => {
    await waiting({ preview: { kind: "text", to: "append", pageId: "p1", text: "# not a heading\n[not](https://example.org) a link" } });
    const box = one("[data-routine-hold-text]", card());
    expect(box.getAttribute("class")).toContain("max-h-[");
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
    for (const name of ["max-h-[", "overflow-y-auto"]) expect(box.getAttribute("class")).toContain(name);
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

  it("shows every entry that would be rated anew, from which number to which and why, and ratings alone", async () => {
    standIn.detail.set("r1", { refs: { pages: { ideas: { title: "Ideas", icon: null, kind: "database" } }, views: {}, people: {} } });
    const rated = [
      { title: "Regatta", from: 40, to: 75, reason: "On the <b>water</b>" },
      { title: "Lecture", from: null, to: 0 },
      { title: "Choir", from: 60, to: 60, reason: "A new reason" },
    ];
    more.holds = [hold({ preview: { kind: "rows", databaseId: "ideas", titles: [], cells: [], rated } })];
    await history([run("h1", { status: "held", outcome: { hold: { proposed: 0, rated: 3, until: "2030-01-15T10:00:00.000Z", why: "ask", state: "open" } } })]);
    expect(card().textContent).toContain("3 entries rated anew in Ideas");
    const box = one("[data-routine-hold-rated]", card());
    expect(box.textContent).toContain("Rated anew (3)");
    expect(all("li", box).map((n) => n.textContent)).toEqual(["Regatta: 40 → 75On the <b>water</b>", "Lecture: – → 0", "Choir: 60A new reason"]);
    expect(all("b", card())).toHaveLength(0);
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

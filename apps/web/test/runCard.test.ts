import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  LOCALES,
  setLocaleResolver,
  type AiProposalPreview,
  type AiRunProposalView,
  type AiRunStepView,
  type AiRunView,
  type DatabaseProperty,
} from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { Button, ErrorText } from "../src/components/ui";
import { ProposalPreviewBody } from "../src/ai/ChangeParts";
import { appliesAtOnce, giveFocusBack, ProposalItem } from "../src/ai/ProposalList";
import { watchRuns, WATCH_GAP_MS } from "../src/ai/hooks";
import { RunCard, RunTimeline } from "../src/ai/RunCard";
import { stepDetails } from "../src/ai/StepDetails";
import { aiRunKey } from "../src/lib/live";
import { announcement, answerResult, elapsedMs, formatElapsed, headline, runActivity, runState, sourceHref, stepState } from "../src/ai/runState";

const NOW = Date.parse("2030-01-01T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const step = (seq: number, kind: string, status: AiRunStepView["status"], over: Partial<AiRunStepView> = {}): AiRunStepView => ({
  seq,
  kind,
  label: "",
  status,
  shown: null,
  calls: 0,
  durationMs: status === "done" ? 10_000 : null,
  error: null,
  startedAt: status === "pending" ? null : ago(5_000),
  finishedAt: null,
  ...over,
});

const run = (over: Partial<AiRunView> = {}): AiRunView => ({
  id: "r1",
  origin: "chat",
  originId: "c1",
  recipe: "answer",
  status: "running",
  error: null,
  stepIndex: 1,
  steps: 3,
  calls: 1,
  maxCalls: 12,
  effort: "high",
  cancelRequested: false,
  notBefore: null,
  createdAt: ago(60_000),
  startedAt: ago(50_000),
  finishedAt: null,
  seenAt: null,
  stepList: [step(0, "plan", "done"), step(1, "draft", "running"), step(2, "check", "pending")],
  result: null,
  live: null,
  maxMs: 40 * 60_000,
  ...over,
});

describe("what a run's card shows, from what the server says", () => {
  it("counts the step under way and the time worked, not the time since it was asked", () => {
    const state = runState(run(), NOW);
    expect([state.current, state.total, state.open, state.canStop, state.canRetry]).toEqual([2, 3, true, true, false]);
    expect(state.elapsedMs).toBe(15_000);
    expect(state.activeSeq).toBe(1);
    expect(state.activity).toEqual({ kind: "working" });
    expect(headline(state)).toBe("Working in steps · 2 of 3 · 0:15");
    // A device whose clock runs ahead never shows more than the run may take.
    expect(elapsedMs(run({ maxMs: 12_000 }), NOW + 3600_000)).toBe(12_000);
    // A clock behind the server's counts nothing rather than less than nothing.
    expect(elapsedMs(run(), NOW - 60_000)).toBe(10_000);
  });

  it("says whether the model thinks or writes", () => {
    expect(runState(run({ live: { phase: "thinking", chars: 0, tail: "" } }), NOW).activity).toEqual({ kind: "thinking" });
    expect(runState(run({ live: { phase: "writing", chars: 1240, tail: "x" } }), NOW).activity).toEqual({ kind: "writing", chars: 1240 });
  });

  it("maps every status", () => {
    const waiting = runState(run({ status: "waiting", error: "rate_limited", stepList: [step(0, "plan", "done"), step(1, "draft", "pending")] }), NOW);
    expect([waiting.current, waiting.activeSeq, waiting.activity, waiting.waitingKey]).toEqual([2, 1, null, "ai.waiting.rate_limited"]);
    expect(headline(waiting)).toBe("Waiting to go on…");

    const queued = runState(run({ status: "queued", stepList: [step(0, "plan", "pending")] }), NOW);
    expect([queued.current, queued.activeSeq, queued.canStop]).toEqual([1, null, true]);
    expect(headline(queued)).toBe("Waiting for its turn…");

    const stopping = runState(run({ cancelRequested: true }), NOW);
    expect([stopping.stopping, stopping.canStop, headline(stopping)]).toEqual([true, false, "Stopping…"]);

    const delivering = runState(run({ status: "delivering" }), NOW);
    expect([delivering.open, delivering.canStop]).toEqual([true, false]);

    const done = runState(run({ status: "done", stepList: [step(0, "plan", "done"), step(1, "draft", "done"), step(2, "search_web", "skipped")] }), NOW);
    expect([done.open, done.current, done.total, done.canRetry, done.errorKey, done.activeSeq]).toEqual([false, 3, 3, false, null, null]);
    expect(headline(done)).toBe("Worked in 3 steps · 0:20");

    const failed = runState(run({ status: "failed", error: "key" }), NOW);
    expect([failed.canRetry, failed.canStop, failed.errorKey]).toEqual([true, false, "ai.runError.key"]);
    expect(runState(run({ status: "cancelled", error: "cancelled" }), NOW).errorKey).toBe("ai.runError.cancelled");
    // Stopped by an administrator who turned runs off, not by its owner.
    expect(runState(run({ status: "cancelled", error: "runs_off" }), NOW).errorKey).toBe("ai.runError.runs_off");
    expect(runState(run({ status: "cancelled", error: null }), NOW).errorKey).toBe("ai.runError.cancelled");
    expect(runState(run({ status: "expired", error: "time_limit" }), NOW).errorKey).toBe("ai.runError.time_limit");
    // A code of a newer server still reads as something.
    expect(runState(run({ status: "failed", error: "new_thing" }), NOW).errorKey).toBe("ai.runError.error");
  });

  it("asks nothing of the person while a run waits: it goes on by itself", () => {
    const text = (code: string) => card(run({ status: "waiting", error: code }));
    for (const code of ["rate_limited", "too_fast", "down", "timeout", "provider_unavailable", "new_thing"]) {
      expect(text(code)).toContain("by itself");
      expect(text(code)).not.toMatch(/Try again/);
    }
    expect(text("rate_limited")).toContain("takes no more requests for the moment");
  });

  it("marks a step that was under way when the run ended as not active", () => {
    const failed = run({ status: "failed" });
    expect(stepState(step(1, "draft", "failed"), failed, null)).toBe("failed");
    expect(stepState(step(2, "check", "pending"), failed, 2)).toBe("pending");
    expect(stepState(step(1, "draft", "running"), run(), 1)).toBe("active");
  });

  it("writes times, and tells a screen reader of steps, not of seconds", () => {
    expect([formatElapsed(0), formatElapsed(102_000), formatElapsed(3_723_000), formatElapsed(-5)]).toEqual(["0:00", "1:42", "1:02:03", "0:00"]);
    const at = (now: number) => announcement(run(), runState(run(), now));
    expect(at(NOW)).toBe("Step 2 of 3: Writing");
    expect(at(NOW + 30_000)).toBe(at(NOW));
    const done = run({ status: "done" });
    expect(announcement(done, runState(done, NOW))).toBe("The answer is ready.");
    const failed = run({ status: "failed", error: "key" });
    expect(announcement(failed, runState(failed, NOW))).toContain("refused the key");
  });

  it("reads the result of a question, and only of one", () => {
    expect(answerResult(null)).toBeNull();
    expect(answerResult({ output: { kind: "text", text: "x" } })).toBeNull();
    expect(answerResult({ text: "A [1]", sources: [{ n: 1, type: "web", title: "T", cited: true }, null], notices: ["cut", "nonsense"], web: true, proposals: 2 })).toEqual({
      text: "A [1]",
      sources: [{ n: 1, type: "web", title: "T", cited: true }],
      notices: ["cut"],
      web: true,
      proposals: 2,
    });
  });

  it("opens only pages of this server and web addresses", () => {
    const source = { n: 1, title: "T", cited: true };
    expect(sourceHref({ ...source, type: "page", id: "abc-1" })).toEqual({ kind: "page", href: "/page/abc-1" });
    expect(sourceHref({ ...source, type: "page", id: "../admin" })).toBeNull();
    expect(sourceHref({ ...source, type: "web", url: "https://example.org/a" })).toEqual({ kind: "web", href: "https://example.org/a" });
    expect(sourceHref({ ...source, type: "web", url: "javascript:alert(1)" })).toBeNull();
    expect(sourceHref({ ...source, type: "help", id: "s1" })).toBeNull();
  });

  it("says whether there is something to show a dot for", () => {
    expect(runActivity([], [])).toEqual({ working: false, unseen: false });
    expect(runActivity([{ status: "queued" }], [{ status: "done", seenAt: null }])).toEqual({ working: true, unseen: true });
    expect(runActivity([], [{ status: "done", seenAt: ago(0) }])).toEqual({ working: false, unseen: false });
  });
});

const card = (view: AiRunView, over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(RunTimeline, { run: view, now: NOW, onStop: () => {}, onRetry: () => {}, ...over }));
const count = (html: string, part: string) => html.split(part).length - 1;

describe("the card of a run", () => {
  it("lists the steps under a label, each with words beside its icon, and one live region", () => {
    const html = card(run({ live: { phase: "writing", chars: 1240, tail: "<b>secret</b>" } }));
    expect(count(html, "aria-live=")).toBe(1);
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/<ol id="[^"]+" aria-label="Steps"/);
    expect(count(html, "<li")).toBe(3);
    expect(html).toContain(": done</span>");
    expect(html).toContain(": under way</span>");
    expect(html).toContain('aria-current="step"');
    expect(html).toContain("Writing… 1,240 characters");
    expect(html).toContain(">Stop</button>");
    // The text being written is the model's, unchecked: it is only counted.
    expect(html).not.toContain("secret");
    // On a phone only the step under way shows until opened.
    expect(count(html, 'class="max-md:hidden"')).toBe(2);
  });

  it("folds its steps once over, and draws the answer with its sources and notices", () => {
    const html = card(
      run({
        status: "done",
        stepList: [step(0, "plan", "done"), step(1, "draft", "done")],
        result: {
          text: "See [1] and [7]. <img src=x onerror=alert(1)>",
          sources: [
            { n: 1, type: "page", id: "p9", title: "Notes", cited: true },
            { n: 2, type: "web", url: "https://example.org/x", title: "Elsewhere", cited: false },
          ],
          notices: ["instructions_in_sources"],
          web: true,
          proposals: 0,
        },
      }),
    );
    expect(html).toMatch(/<ol id="[^"]+" aria-label="Steps" hidden=""/);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain(">Stop</button>");
    expect(html).toContain('aria-label="Source 1: Notes"');
    expect(html).toContain("[7]");
    expect(html).not.toContain("<img");
    expect(html).toContain("Also read (1)");
    expect(html).toContain("instructions meant for an AI");
  });

  it("offers to try again after a failure, and shows what a step found as plain text", () => {
    const html = card(
      run({
        status: "failed",
        error: "down",
        stepList: [
          step(0, "plan", "done", { shown: { questions: [{ text: "<script>x</script>", source: "web", query: "q" }], outline: [] } }),
          step(1, "draft", "failed"),
        ],
      }),
    );
    expect(html).toContain(">Try again</button>");
    expect(html).toContain("overloaded or unavailable");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt; (web)");
    expect(html).not.toContain("<script>");
    expect(card(run())).not.toContain(">Try again</button>");
  });
});

describe("a source in a list", () => {
  it("keeps its number, its title and its site together: the site is part of the link, the number has its own column", () => {
    const pages = [
      { n: 3, url: "https://example.org/a", title: "A long title", error: null },
      { n: null, url: "https://example.org/b", title: "", error: "timeout" },
    ];
    const html = renderToStaticMarkup(createElement("div", null, stepDetails({ kind: "read_web", shown: { pages } })));
    expect(html).toMatch(/<span class="flex[^"]*"><span[^>]*>\[3\]<\/span><button[^>]*title="https:\/\/example.org\/a"[^>]*><span[^>]*>A long title<\/span><span[^>]*>\(example.org\)<\/span><\/button><\/span>/);
    expect(html).toContain("https://example.org/b</span>");
    expect(html).toContain("took too long");
    expect(count(html, "[")).toBe(1);

    const answer = { text: "x", sources: [{ n: 1, type: "help", id: "s1", title: "Pages", cited: true }], notices: [], web: false, proposals: 0 };
    const listed = card(run({ status: "done", result: answer }));
    expect(listed).toMatch(/\[1\]<\/span><span[^>]*>Pages<span[^>]*>\(help\)<\/span><\/span>/);
  });

  it("says which web pages were read in part", () => {
    const pages = [
      { n: 1, url: "https://example.org/long", title: "Calendar", error: null, inPart: true },
      { n: 2, url: "https://example.org/short", title: "Note", error: null },
    ];
    const html = renderToStaticMarkup(createElement("div", null, stepDetails({ kind: "read_web", shown: { pages } })));
    expect(count(html, "read in part")).toBe(1);
    expect(html).toMatch(/Calendar.*read in part.*Note/);
  });

  it("says why a web page wasn't read, and of a search that worked that it found nothing", () => {
    const said = (error: string, status?: number) => {
      const pages = [{ n: null, url: "https://example.org/x", title: "X", error, ...(status ? { status } : {}) }];
      const html = renderToStaticMarkup(createElement("div", null, stepDetails({ kind: "read_web", shown: { pages } })));
      return /<span class="text-red-600">([^<]*)<\/span>/.exec(html)?.[1];
    };
    const unread = "couldn&#x27;t be read";
    expect([401, 403, 429].map((status) => said("http_status", status))).toEqual(["refused by the site", "refused by the site", "refused by the site"]);
    expect([404, 410].map((status) => said("http_status", status))).toEqual(["not found on the site", "not found on the site"]);
    expect([said("http_status", 500), said("http_status")]).toEqual([unread, unread]);
    expect([said("timeout"), said("busy")]).toEqual(["took too long", "took too long"]);
    expect(said("unsupported_type")).toBe("not a web page");
    expect(said("host_not_allowed")).toBe("outside the allowed websites");
    expect(said("unreadable")).toBe("no text to read");
    // Any other code, also one of a newer server.
    for (const code of ["unreachable", "private_address", "bad_address", "too_many_redirects", "new_code"]) expect(said(code), code).toBe(unread);

    const searches = [
      { query: "flea market Springfield", results: [], failed: false },
      { query: "markets", results: [{ url: "https://example.org/m", title: "Markets" }], failed: false },
      { query: "fairs", results: [], failed: true },
    ];
    const html = renderToStaticMarkup(createElement("div", null, stepDetails({ kind: "search_web", shown: { searches } })));
    expect(html).toMatch(/flea market Springfield<\/p><p[^>]*>Nothing found\.<\/p>/);
    expect(count(html, "Nothing found.")).toBe(1);
    expect(count(html, "This search didn&#x27;t work.")).toBe(1);
  });
});

describe("what a check took out", () => {
  const text = (images: number, links: number, references: number) => {
    const details = stepDetails({ kind: "check", shown: { removed: { images, links, references } } });
    return details ? renderToStaticMarkup(createElement("div", null, details)) : null;
  };

  it("names only the kinds removed, one or several of each", () => {
    expect(text(0, 1, 0)).toBe("<div><p>Removed: 1 link.</p></div>");
    expect(text(2, 0, 1)).toBe("<div><p>Removed: 2 images, 1 reference.</p></div>");
    expect(text(1, 3, 2)).toBe("<div><p>Removed: 1 image, 3 links, 2 references.</p></div>");
    expect(text(0, 0, 0)).toBeNull();
  });
});

const column = (id: string, name: string, type: DatabaseProperty["type"] = "text"): DatabaseProperty => ({ id, name, type, config: {}, position: 0 });
const proposal: AiRunProposalView = {
  id: "p1",
  seq: 0,
  tool: "update_database_row",
  targetId: "row1",
  place: { kind: "row", id: "row1", title: "Roof", icon: null, database: "House <i>jobs</i>" },
  summary: "<b>Tidy</b> the row",
  leftOut: null,
  status: "open",
  appliedRef: null,
  added: 0,
  error: null,
  createdAt: ago(0),
  decidedAt: null,
  waits: [],
  undo: null,
  left: [],
  trust: [],
  stays: [],
};
const preview = (over: Partial<AiProposalPreview> = {}): AiProposalPreview => ({
  proposal,
  place: proposal.place,
  changes: [
    {
      kind: "cells",
      cells: [
        { property: column("a", "Note"), current: "Keep the receipt", proposed: null, effect: "clear" },
        { property: column("b", "Paid", "checkbox"), current: true, proposed: false, effect: "replace" },
        { property: column("c", "Who"), current: null, proposed: "Someone", effect: "fill" },
      ],
    },
  ],
  overwrites: 2,
  web: true,
  problem: null,
  revision: "abc",
  ...over,
});

describe("suggested changes", () => {
  const item = (over: Partial<AiRunProposalView>, locked = false) =>
    renderToStaticMarkup(createElement(ProposalItem, { proposal: { ...proposal, ...over }, locked, busy: false, error: null, onPreview: () => {}, onApply: () => {}, onDismiss: () => {} }));
  const body = (over: Partial<AiProposalPreview> = {}) => renderToStaticMarkup(createElement(ProposalPreviewBody, { preview: preview(over) }));

  it("shows a value that would be lost beside what takes its place", () => {
    const html = body();
    expect(html).toContain("2 values that are there now would be lost.");
    expect(html).toContain("<del>Keep the receipt</del>");
    expect(html).toContain('data-effect="clear"');
    expect(html).toContain("will be emptied");
    expect(html).toContain("will be replaced");
    expect(html).toContain(">empty</td>");
    // An unticked box is a value, not an empty cell.
    expect(html).toContain("<del>Yes</del>");
    expect(html).toContain(">No</td>");
    expect(html).toContain("Based on web content");
  });

  it("says where a change goes, in the list and in the preview", () => {
    for (const html of [item({}), body()]) {
      expect(html).toContain("In the row </span>");
      expect(html).toContain("Roof</span>");
      expect(html).toContain("(House &lt;i&gt;jobs&lt;/i&gt;)");
    }
    // The name of the database is left out when its reader can't open it.
    expect(item({ place: { kind: "row", id: "row1", title: "Roof", icon: null } })).not.toContain("(");
    expect(item({ place: { kind: "space", id: "s1", title: "", icon: null } })).toContain("In the space </span>");
  });

  it("offers only to look or to dismiss once the place is gone", () => {
    const gone = item({ place: null });
    expect(gone).toContain("What this change was meant for is gone or no longer shared with you.");
    expect(gone).toContain(">Preview</button>");
    expect(gone).toContain(">Dismiss</button>");
    expect(gone).not.toContain(">Apply</button>");
    // Kept without a target, or dismissed since: nothing to say.
    expect(item({ place: null, targetId: null })).not.toContain("is gone");
    expect(item({ place: null, status: "dismissed" })).not.toContain("is gone");
  });

  it("says what was left out of a change", () => {
    const left = { leftOut: { rows: 5, columns: ["Due", "<b>Who</b>"] } };
    for (const html of [item(left), body({ proposal: { ...proposal, ...left } })]) {
      expect(html).toContain("5 more rows were left out.");
      expect(html).toContain("Values that don&#x27;t fit were left out of: Due, &lt;b&gt;Who&lt;/b&gt;.");
    }
    expect(item({ leftOut: { rows: 0, columns: ["Due"] } })).not.toContain("more row");
    expect(item({})).not.toContain("left out");
  });

  const rows: AiProposalPreview["changes"] = ["Dig", "Sow", "Water"].map((name) => ({
    kind: "row",
    cells: [{ property: column("t", "Name"), current: null, proposed: name, effect: "fill" }],
    markdown: "",
  }));

  it("counts the rows, and marks those added before one was refused", () => {
    const open = body({ changes: rows, overwrites: 0 });
    expect(open).toContain("3 rows");
    expect(open).not.toContain("Already added");
    const failed = { ...proposal, status: "failed" as const, error: "1 of 3 added.", added: 1 };
    const partly = body({ proposal: failed, changes: rows, overwrites: 0 });
    expect(partly).toContain("1 of 3 added.");
    expect(partly.match(/Already added/g)).toHaveLength(1);
    expect(partly.indexOf("Already added")).toBeLessThan(partly.indexOf("Dig"));
    expect(partly.indexOf("Dig")).toBeLessThan(partly.indexOf("Sow"));
    // It can be looked at from the list, and no more than that.
    const listed = item({ ...failed });
    expect(listed).toContain(">Preview</button>");
    for (const label of ["Apply", "Dismiss"]) expect(listed).not.toContain(`>${label}</button>`);
    expect(item({ ...failed }, true)).not.toContain("</button>");
    // Nothing is lost any more by a change that was refused.
    expect(body({ proposal: failed })).not.toContain("would be lost");
    expect(body({ proposal: failed })).not.toContain("<del>");
  });

  it("keeps what a cell would hold in sight on a phone, and can be read in the dark", () => {
    const html = body({ problem: "Locked" });
    expect(html).toMatch(/<table class="[^"]*table-fixed[^"]*overflow-wrap:anywhere/);
    for (const markup of [html, item({ status: "failed", error: "No." }), item({ place: null }), body({ changes: rows })]) {
      for (const [, classes] of markup.matchAll(/class="([^"]*)"/g)) {
        if (/(^| )text-neutral-500/.test(classes!)) expect(classes).toContain("dark:text-neutral-400");
        if (/(^| )text-red-600/.test(classes!)) expect(classes).toContain("dark:text-red-400");
      }
    }
    expect(renderToStaticMarkup(createElement(Button, { variant: "danger" }, "Delete"))).toContain("dark:text-red-400");
    expect(renderToStaticMarkup(createElement(ErrorText, { error: new Error("No.") }))).toContain("dark:text-red-400");
  });

  it("is applied from the list only when nothing is lost and nothing stands in the way", () => {
    expect(appliesAtOnce(preview())).toBe(false);
    expect(appliesAtOnce(preview({ overwrites: 0 }))).toBe(false);
    expect(appliesAtOnce(preview({ overwrites: 0, changes: [{ kind: "append", end: "", markdown: "x" }] }))).toBe(true);
    expect(appliesAtOnce(preview({ overwrites: 0, changes: [], problem: "Locked" }))).toBe(false);
  });

  it("gives a lost focus back to the button pressed, or to the item once the button can't take it", () => {
    const body = {};
    const focused: string[] = [];
    const item = { focus: () => focused.push("item") } as unknown as HTMLElement;
    const button = (isConnected: boolean, disabled: boolean) => ({ isConnected, disabled, focus: () => focused.push("button") }) as unknown as HTMLButtonElement;
    Object.assign(document, { body, activeElement: body });
    giveFocusBack(button(true, false), item);
    // Applied or dismissed: the buttons are gone, or still switched off.
    giveFocusBack(button(false, false), item);
    giveFocusBack(button(true, true), item);
    expect(focused).toEqual(["button", "item", "item"]);
    // The person has moved on: the focus stays where it is.
    Object.assign(document, { activeElement: {} });
    giveFocusBack(button(true, false), item);
    expect(focused).toHaveLength(3);
    Object.assign(document, { body: undefined, activeElement: undefined });
  });

  it("lists a change with its buttons while open, and what became of it after", () => {
    const open = item({});
    expect(open).toContain("Change a row");
    expect(open).toContain("&lt;b&gt;Tidy&lt;/b&gt; the row");
    for (const label of ["Preview", "Apply", "Dismiss"]) expect(open).toContain(`>${label}</button>`);
    expect(item({}, true)).toContain("Change a row");
    expect(item({}, true)).not.toContain("</button>");
    const applied = item({ status: "applied", appliedRef: "row1" });
    expect(applied).toContain("Applied");
    expect(applied).toContain('href="/page/row1"');
    expect(applied).not.toContain(">Apply</button>");
    expect(item({ status: "failed", error: "No longer allowed." })).toContain("No longer allowed.");
    expect(item({ tool: "something_new" })).toContain(">Change<");
  });
});

describe("a run as a message of the conversation", () => {
  const message = (data: unknown) => {
    const client = new QueryClient();
    if (data !== undefined) client.setQueryData(aiRunKey("r1"), data);
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(RunCard, { runId: "r1" })));
  };

  it("draws the run it reads, with its suggested changes, and says when it is gone", () => {
    expect(message(undefined)).toContain("Loading…");
    expect(message(null)).toContain("This run isn&#x27;t here any more.");
    const done = run({ status: "done", stepList: [step(0, "propose", "done")], result: { text: "Done.", sources: [], notices: [], web: true, proposals: 1 } });
    const html = message({ run: done, proposals: [proposal], runsOn: true });
    expect(html).toContain("Suggested changes (1)");
    expect(html).toContain("Based on web content");
    expect(html).toContain(">Preview</button>");
    expect(html).not.toContain("AI runs are turned off");
  });

  it("still shows its answer while AI runs are turned off, and offers nothing that would be refused", () => {
    const result = { text: "The answer.", sources: [], notices: [], web: false, proposals: 1 };
    const done = run({ status: "done", stepList: [step(0, "propose", "done")], result });
    const html = message({ run: done, proposals: [proposal], runsOn: false });
    expect(html).toContain("The answer.");
    expect(html).toContain("Suggested changes (1)");
    expect(html).toContain("AI runs are turned off: these can be read, but not applied.");
    for (const label of ["Preview", "Apply", "Dismiss"]) expect(html).not.toContain(`>${label}</button>`);
    // Nothing is left to apply: nothing to say about it.
    expect(message({ run: done, proposals: [{ ...proposal, status: "dismissed" }], runsOn: false })).not.toContain("AI runs are turned off");
  });
});

describe("the dot of the round button", () => {
  it("is told of changes only, and reads no more often than it must during a run", async () => {
    vi.useFakeTimers({ now: NOW });
    const events = new EventTarget();
    vi.stubGlobal("window", { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), setTimeout, clearTimeout });
    Object.assign(document, { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
    let open = [{ status: "running" }];
    let unseen: { status: string; seenAt: null }[] = [];
    const fetched = vi.fn(async (path: string) => Response.json({ runs: path.includes("open=1") ? open : unseen }));
    vi.stubGlobal("fetch", fetched);
    const told: unknown[] = [];
    const stop = watchRuns((activity) => told.push(activity));
    await vi.advanceTimersByTimeAsync(0);
    expect(told).toEqual([{ working: true, unseen: false }]);
    expect(fetched).toHaveBeenCalledTimes(2);

    // Events every second while it works: one read each gap, and nothing said while nothing changes.
    for (let i = 0; i < 6; i++) {
      events.dispatchEvent(new Event("whispmind:ai-run"));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(fetched.mock.calls.length).toBeLessThanOrEqual(2 + 2 * Math.ceil(6_000 / WATCH_GAP_MS));
    expect(told).toHaveLength(1);

    open = [];
    unseen = [{ status: "done", seenAt: null }];
    events.dispatchEvent(new Event("whispmind:ai-run"));
    await vi.advanceTimersByTimeAsync(WATCH_GAP_MS);
    expect(told.at(-1)).toEqual({ working: false, unseen: true });

    // Looked at: the card says so, and the dot goes.
    unseen = [];
    events.dispatchEvent(new Event("whispmind:ai-seen"));
    await vi.advanceTimersByTimeAsync(WATCH_GAP_MS);
    expect(told.at(-1)).toEqual({ working: false, unseen: false });

    const reads = fetched.mock.calls.length;
    stop();
    events.dispatchEvent(new Event("whispmind:ai-run"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetched).toHaveBeenCalledTimes(reads);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});

describe("what a routine was given to read", () => {
  const text = (shown: unknown) => renderToStaticMarkup(createElement("div", null, stepDetails({ kind: "read_sources", shown } as never)));
  const source = (n: number) => ({ n, id: `p${n}`, title: `Page <${n}>` });

  it("says how much was read, lists it, and only counts what could not be read", () => {
    const all = text({ sources: [source(1), source(2), source(3)], skipped: 0, leftOut: 0, inPart: 0 });
    expect(all).toContain("<p>Read 3 sources</p>");
    expect(count(all, "<button")).toBe(3);
    // Titles are text, as everywhere in the card.
    expect(all).toContain("Page &lt;1&gt;");

    expect(text({ sources: [source(1)], skipped: 2, leftOut: 4, inPart: 1 })).toContain("<p>Read 1 source · 2 could not be opened · 1 read in part · 4 left out</p>");
    expect(text({ sources: [], skipped: 1, leftOut: 0, inPart: 0 })).toBe("<div><p>Read 0 sources · 1 could not be opened</p></div>");
  });

  it("counts the row and the views it was given as read, and calls the columns left out columns, in every language", () => {
    const said = {
      en: ["Read 1 source · 1 column left out", "Read 3 sources · 3 left out · 2 columns left out"],
      de: ["Gelesen: 1 Quelle · 1 Spalte ausgelassen", "Gelesen: 3 Quellen · 3 ausgelassen · 2 Spalten ausgelassen"],
      fr: ["Lu\u00a0: 1 source · 1 colonne ignorée", "Lu\u00a0: 3 sources · 3 ignorées · 2 colonnes ignorées"],
      es: ["Leído: 1 fuente · 1 columna omitida", "Leído: 3 fuentes · 3 omitidas · 2 columnas omitidas"],
      it: ["Letto: 1 fonte · 1 colonna tralasciata", "Letto: 3 fonti · 3 tralasciate · 2 colonne tralasciate"],
      tr: ["Okunan: 1 kaynak · 1 sütun dışarıda bırakıldı", "Okunan: 3 kaynak · 3 dışarıda bırakıldı · 2 sütun dışarıda bırakıldı"],
      ar: ["تمت قراءة مصدر واحد · استُبعد عمود واحد", "تمت قراءة 3 مصادر · استُبعدت 3 عناصر · استُبعد عمودان"],
    };
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const line = (shown: object) => text({ skipped: 0, inPart: 0, ...shown }).match(/<p>(.*?)<\/p>/)![1];
      const lines = [line({ sources: [], leftOut: 1, given: 1, columns: 1 }), line({ sources: [source(1), source(2)], leftOut: 5, given: 1, columns: 2 })];
      expect([locale, lines]).toEqual([locale, said[locale]]);
    }
    setLocaleResolver(() => "en");
  });

  it("names the sources once, and only counts after that, in every language", () => {
    const said = {
      en: "Read 1 source · 2 could not be opened · 1 read in part · 4 left out",
      de: "Gelesen: 1 Quelle · 2 ließen sich nicht öffnen · 1 nur teilweise gelesen · 4 ausgelassen",
      fr: "Lu\u00a0: 1 source · 2 n'ont pas pu être ouvertes · 1 lue en partie · 4 ignorées",
      es: "Leído: 1 fuente · 2 no se pudieron abrir · 1 leída en parte · 4 omitidas",
      it: "Letto: 1 fonte · 2 non si sono potute aprire · 1 letta in parte · 4 tralasciate",
      tr: "Okunan: 1 kaynak · 2 kaynak açılamadı · 1 kaynak kısmen okundu · 4 dışarıda bırakıldı",
      ar: "تمت قراءة مصدر واحد · تعذّر فتح مصدرين · مصدر واحد قُرئ جزئيًا · استُبعدت 4 عناصر",
    };
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const line = text({ sources: [source(1)], skipped: 2, leftOut: 4, inPart: 1 }).replaceAll("&#x27;", "'");
      expect([locale, line.match(/<p>(.*?)<\/p>/)![1]]).toEqual([locale, said[locale]]);
    }
    setLocaleResolver(() => "en");
  });
});

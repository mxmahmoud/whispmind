import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiInfo, AiRunStepView, AiRunView } from "@whispmind/shared";
import { FakeDocument, press, type FakeNode } from "./fakeDom";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AI_INFO_KEY } from "../src/ai/hooks";
import { RunCard, RunTimeline, type RunTimelineProps } from "../src/ai/RunCard";
import { RunOffer } from "../src/ai/RunOffer";
import { aiRunKey } from "../src/lib/live";
import { ApiError } from "../src/lib/api";

// The card of a run as it moves on, drawn for real into a page that is just enough for React: what it keeps, and where
// the focus goes. What it says is in runCard.test.ts and runOffer.test.ts.
let doc: FakeDocument;
let box: FakeNode;
let leave = async () => {};
beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", Object.assign(doc, { visibilityState: "visible" }));
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout, setInterval, clearInterval, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }),
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await leave();
  vi.unstubAllGlobals();
});

async function act(fn: () => void) {
  await React.act(async () => fn());
  await React.act(async () => void (await new Promise((r) => setTimeout(r, 0))));
}
async function draw(first: React.ReactElement) {
  const { createRoot } = await import("react-dom/client");
  box = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(box as unknown as Element);
  leave = () => act(() => root.unmount());
  const show = (element: React.ReactElement) => act(() => root.render(element));
  await show(first);
  return show;
}
/** Waits until the page shows it, or the test fails for it. */
async function until(check: () => boolean) {
  for (let i = 0; i < 50 && !check(); i++) await act(() => {});
  expect(check()).toBe(true);
}
const button = (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent === label);

const step = (seq: number, status: AiRunStepView["status"]): AiRunStepView => ({
  seq,
  kind: "draft",
  label: "",
  status,
  shown: null,
  calls: 0,
  durationMs: null,
  error: null,
  startedAt: null,
  finishedAt: null,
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
  createdAt: "2030-01-01T12:00:00.000Z",
  startedAt: null,
  finishedAt: null,
  seenAt: null,
  maxMs: 60_000,
  stepList: [step(0, "done"), step(1, "running"), step(2, "pending")],
  live: null,
  result: null,
  ...over,
});

describe("the card of a run as it moves on", () => {
  const timeline = (over: Partial<RunTimelineProps> = {}) => <RunTimeline run={run()} now={0} onStop={() => {}} {...over} />;
  const steps = () => box.all().find((n) => n.nodeName === "OL")!;
  /** The steps a phone doesn't show. */
  const left = () => steps().childNodes.filter((n) => n.getAttribute("class") === "max-md:hidden").length;

  it("folds to one line once over, also when all steps were asked for on a phone while it worked", async () => {
    const show = await draw(timeline());
    expect(left()).toBe(2);
    await act(() => press(button("Show all steps")));
    expect(left()).toBe(0);

    await show(timeline({ run: run({ status: "done", stepList: [step(0, "done")] }) }));
    expect(steps().hasAttribute("hidden")).toBe(true);
    await act(() => press(button("Show steps")));
    expect(steps().hasAttribute("hidden")).toBe(false);
  });

  it("takes the focus of Stop, which goes once it is pressed", async () => {
    const onStop = vi.fn();
    await draw(timeline({ onStop }));
    button("Stop")!.focus();
    await act(() => press(button("Stop")));
    expect(onStop).toHaveBeenCalledOnce();
    expect(doc.activeElement.getAttribute("data-ai-run")).toBe("running");
    // It has a name to be told by.
    const name = doc.activeElement.getAttribute("aria-labelledby");
    expect(box.all().find((n) => n.getAttribute("id") === name)?.textContent).toContain("Working in steps");
  });

  it("says whether its run is at work, each time that changes", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const told: boolean[] = [];
    const set = (view: AiRunView | null) => client.setQueryData(aiRunKey("r1"), view && { run: view, proposals: [], runsOn: true });
    set(run({ status: "queued" }));
    await draw(
      <QueryClientProvider client={client}>
        <RunCard runId="r1" onWorking={(working) => told.push(working)} />
      </QueryClientProvider>,
    );
    await act(() => set(run()));
    expect(told).toEqual([true]);
    await act(() => set(run({ status: "done" })));
    expect(told).toEqual([true, false]);
    client.clear();
  });
});

describe("the consent while an administrator turns AI runs off", () => {
  const info: AiInfo = {
    available: true,
    service: "anthropic",
    efforts: ["default"],
    effort: "default",
    web: false,
    searchHost: null,
    automations: false,
    limits: { calls: 12, minutes: 20 },
    usage: { perDay: 10, usedDay: 0, perHour: 6, usedHour: 0, open: 0, openMax: 2 },
    budget: null,
  };
  const preview = { recipe: "answer", steps: [{ kind: "draft", label: "" }], minCalls: 1, maxCalls: 1, maxMs: 60_000, effort: "default", web: false, searchHost: null, usage: info.usage };

  it("says so when Start is pressed, and asks again what is offered", async () => {
    let off = false;
    const refusal = { error: "ai_runs_off", message: "An administrator turned AI runs off." };
    vi.stubGlobal("fetch", async (path: string) => (off ? Response.json(refusal, { status: 404 }) : Response.json(path.endsWith("/info") ? info : preview)));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onStart = vi.fn(async () => {
      throw new ApiError(404, refusal.error, refusal.message);
    });
    const onCancel = vi.fn();
    await draw(
      <QueryClientProvider client={client}>
        <RunOffer question="Plan the year" page={null} scope="all" canEdit onStart={onStart} onCancel={onCancel} />
      </QueryClientProvider>,
    );
    await until(() => button("Start")?.hasAttribute("disabled") === false);

    off = true;
    await act(() => press(button("Start")));
    expect(onStart).toHaveBeenCalledOnce();
    await until(() => client.getQueryData(AI_INFO_KEY) === null);
    expect(box.textContent.split(refusal.message)).toHaveLength(2);
    expect(button("Start")!.hasAttribute("disabled")).toBe(true);
    await act(() => press(button("Cancel")));
    expect(onCancel).toHaveBeenCalledOnce();
    client.clear();
  });
});

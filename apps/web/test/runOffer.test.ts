import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type { AiInfo, AiRunPreview } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { consentMemory, needsConsent, runAvailability, runChoice, startChoice, type RunChoice } from "../src/ai/availability";
import { complexitySignals, looksComplex } from "../src/ai/complexity";
import { EffortPicker } from "../src/ai/EffortPicker";
import { aiInfoQuery, BLOCKED_POLL_MS, followRuns, INFO_GAP_MS } from "../src/ai/hooks";
import { RunMode, StepsButton } from "../src/ai/RunMode";
import { RunOfferCard, type RunOfferCardProps } from "../src/ai/RunOffer";

describe("whether a request looks complex", () => {
  it("leaves a short, single question alone", () => {
    expect(complexitySignals({ text: "What is left to do?" })).toEqual([]);
    expect(looksComplex({ text: "What is left to do?" })).toBe(false);
    expect(complexitySignals({ text: "   " })).toEqual([]);
    // One signal is not enough.
    expect(looksComplex({ text: "What is left to do?", scope: "all" })).toBe(false);
  });

  it("counts each signal, and shows the hint from two", () => {
    expect(complexitySignals({ text: "a".repeat(401) })).toEqual(["long"]);
    expect(complexitySignals({ text: "Look at this. Then that. Compare them. Tell me." })).toEqual(["sentences"]);
    expect(complexitySignals({ text: "Who comes? When do they leave?" })).toEqual(["questions"]);
    expect(complexitySignals({ text: "Plan:\n- rooms\n- food" })).toEqual(["list"]);
    expect(complexitySignals({ text: "Compare these", mentions: 2 })).toEqual(["mentions"]);
    expect(complexitySignals({ text: "Compare /page/a1 with /page/b2" })).toEqual(["mentions"]);
    expect(complexitySignals({ text: "Compare /page/a1 with /page/a1" })).toEqual([]);
    expect(looksComplex({ text: "Who comes? When do they leave?", scope: "all" })).toBe(true);
    expect(looksComplex({ text: "We meet on Friday.\n1. Book a room\n2. Order food\nWhat else? How much?" })).toBe(true);
  });

  it("is not fooled by addresses, abbreviations or full-width punctuation", () => {
    expect(complexitySignals({ text: "Read https://example.org/a?b=1&c=2.x?d and https://example.org/?q" })).toEqual([]);
    expect(complexitySignals({ text: "Name some tools, e.g. a saw, i.e. the usual ones, etc. and so on" })).toEqual([]);
    expect(complexitySignals({ text: "誰が来ますか？いつ帰りますか？" })).toEqual(["questions"]);
    expect(complexitySignals({ text: "Really??!" })).toEqual([]);
  });

  it("takes neither the number of a day nor an abbreviation for the end of a sentence", () => {
    // One question about three days, in a chat about everything: no hint.
    expect(complexitySignals({ text: "Was steht am 3. Mai, am 5. Juni und am 9. Juli an?", scope: "all" })).toEqual(["everything"]);
    expect(looksComplex({ text: "Was steht am 3. Mai, am 5. Juni und am 9. Juli an?", scope: "all" })).toBe(false);
    expect(complexitySignals({ text: "Zeig mir z. B. Hamburg, ca. 20 Orte, Nr. 5 und Dr. Müller." })).toEqual([]);
    expect(complexitySignals({ text: "Écris à M. Dupont, à Mme. Martin et au 12. étage (p. ex. B. Morel)." })).toEqual([]);
    expect(complexitySignals({ text: "Escribe al Sr. García y a la Sra. López." })).toEqual([]);
    expect(complexitySignals({ text: "Scrivi al Sig. Rossi e alla Sig.ra Bianchi." })).toEqual([]);
    // Short sentences are still sentences.
    expect(complexitySignals({ text: "Do it. Then go. Ask me. Tell us." })).toEqual(["sentences"]);
    expect(complexitySignals({ text: "Mach das. Dann geh. Frag ihn. Sag es mir." })).toEqual(["sentences"]);
    expect(complexitySignals({ text: "Read it now. Sum it up. Say why. Send it to me." })).toEqual(["sentences"]);
  });
});

const info: AiInfo = {
  available: true,
  service: "anthropic",
  efforts: ["default", "fast", "thorough", "max"],
  effort: "high",
  web: true,
  searchHost: "search.example.test",
  automations: true,
  about: false,
  limits: { calls: 12, minutes: 20 },
  usage: { perDay: 10, usedDay: 1, perHour: 6, usedHour: 0, open: 0, openMax: 2 },
  budget: { limit: 100, used: 7, scope: "person" },
};

describe("what may be chosen", () => {
  it("offers nothing without a service, and says why a run can't start", () => {
    expect(runAvailability(null)).toEqual({ offered: false, blocked: null });
    expect(runAvailability(undefined)).toEqual({ offered: false, blocked: null });
    expect(runAvailability({ ...info, available: false })).toEqual({ offered: false, blocked: null });
    expect(runAvailability(info)).toEqual({ offered: true, blocked: null });
    expect(runAvailability({ ...info, budget: { limit: 5, used: 5, scope: "person" } }).blocked).toBe("Your AI requests for today are used up.");
    expect(runAvailability({ ...info, budget: { limit: 5, used: 9, scope: "server" } }).blocked).toBe("Today's AI requests for everyone are used up.");
    expect(runAvailability({ ...info, budget: { limit: 0, used: 9, scope: "person" } }).blocked).toBeNull();
    expect(runAvailability({ ...info, usage: { ...info.usage, open: 2 } }).blocked).toContain("2");
    expect(runAvailability({ ...info, usage: { ...info.usage, usedDay: 10 } }).blocked).toContain("24 hours");
    expect(runAvailability({ ...info, usage: { ...info.usage, usedHour: 6 } }).blocked).toContain("in an hour");
  });

  it("keeps a choice to what is allowed now", () => {
    const wanted: RunChoice = { depth: "thorough", web: true, proposals: true, effort: "max" };
    expect(runChoice(wanted, info, true)).toEqual(wanted);
    expect(runChoice(wanted, { ...info, web: false, efforts: ["default"] }, false)).toEqual({ depth: "thorough", web: false, proposals: false, effort: "default" });
    expect(runChoice({}, info, true)).toEqual({ depth: "standard", web: false, proposals: false, effort: "default" });
  });

  it("sends \"don't ask again\" only while its box is shown", () => {
    const choice: RunChoice = { depth: "standard", web: false, proposals: false, effort: "default" };
    expect(startChoice(choice, true)).toEqual({ ...choice, dontAskAgain: true });
    // Ticked, then the web switched on: the box is gone, and so is the tick.
    expect(startChoice({ ...choice, web: true }, true).dontAskAgain).toBe(false);
  });

  it("asks before each run unless told not to, and always with the web", () => {
    expect(needsConsent(false, false)).toBe(true);
    expect(needsConsent(true, false)).toBe(false);
    expect(needsConsent(true, true)).toBe(true);
    expect(consentMemory.has("c1")).toBe(false);
    consentMemory.remember("c1");
    expect(consentMemory.has("c1")).toBe(true);
    expect(consentMemory.has("c2")).toBe(false);
    consentMemory.forget("c1");
    expect(consentMemory.has("c1")).toBe(false);
  });
});

const preview: AiRunPreview = {
  recipe: "answer",
  steps: [
    { kind: "plan", label: "" },
    { kind: "draft", label: "" },
  ],
  minCalls: 3,
  maxCalls: 5,
  maxMs: 40 * 60_000,
  effort: "high",
  web: true,
  searchHost: "search.example.test",
  usage: info.usage,
};

function offer(over: Partial<RunOfferCardProps> = {}) {
  const noop = () => {};
  const props: RunOfferCardProps = {
    info,
    preview,
    loading: false,
    error: null,
    scope: "page",
    canEdit: true,
    choice: { depth: "standard", web: false, proposals: false, effort: "default" },
    onChoice: noop,
    dontAskAgain: false,
    onDontAskAgain: noop,
    starting: false,
    onStart: noop,
    onCancel: noop,
    framed: true,
    ...over,
  };
  return renderToStaticMarkup(createElement(RunOfferCard, props));
}
const count = (html: string, part: string) => html.split(part).length - 1;
const startDisabled = (html: string) => /<button[^>]*disabled=""[^>]*>Start<\/button>/.test(html);

describe("the consent before a run", () => {
  it("shows the steps, what is read, the cost and the switches", () => {
    const html = offer();
    expect(html).toContain("<ol");
    expect(html).toContain("Planning");
    expect(html).toContain("This page and what is under it");
    expect(html).toContain("Model calls: 3–5. At most 40 min");
    expect(html).toContain("AI requests used today: 7 of 100.");
    expect(count(html, 'role="switch"')).toBe(2);
    expect(html).toContain("Standard (High)");
    expect(html).toContain("Don&#x27;t ask again in this conversation");
    expect(html).not.toContain("The web, through");
    expect(startDisabled(html)).toBe(false);
  });

  it("names the search host once the web is chosen, and then always asks", () => {
    const html = offer({ choice: { depth: "standard", web: true, proposals: false, effort: "default" } });
    expect(html).toContain("The web, through search.example.test");
    expect(html).toContain("Search words leave this server");
    expect(html).not.toContain("Don&#x27;t ask again");
  });

  it("says plainly that runs were turned off, with nothing left to start", () => {
    const html = offer({ info: null, preview: undefined, error: new Error("An administrator turned AI runs off.") });
    expect(count(html, "An administrator turned AI runs off.")).toBe(1);
    expect(html).not.toContain("<ol");
    expect(startDisabled(html)).toBe(true);
    expect(html).toContain(">Cancel</button>");
    // Another reason: no service to ask.
    expect(offer({ info: { ...info, available: false }, preview: undefined })).toContain("isn&#x27;t available at the moment");
  });

  it("names the depth in sight, beside the effort, and leaves room for step numbers of two digits", () => {
    const html = offer();
    expect(html).toMatch(/<legend class="(?![^"]*sr-only)[^"]*">Depth<\/legend>/);
    expect(html).toContain(">Effort</label>");
    expect(html).toMatch(/<ol class="[^"]*\bps-7\b/);
  });

  it("has no web switch where the web isn't offered, and no changes for a reader", () => {
    const html = offer({ info: { ...info, web: false }, canEdit: false, scope: "all" });
    expect(count(html, 'role="switch"')).toBe(0);
    expect(html).toContain("Every page you can read");
  });

  it("can't be started while blocked, without a preview or while starting", () => {
    expect(startDisabled(offer({ info: { ...info, budget: { limit: 1, used: 1, scope: "person" } } }))).toBe(true);
    expect(startDisabled(offer({ preview: undefined }))).toBe(true);
    expect(startDisabled(offer({ starting: true }))).toBe(true);
    expect(offer({ error: new Error("No luck") })).toContain("No luck");
  });

  it("is a named group that can take the focus", () => {
    expect(offer()).toMatch(/role="group" aria-labelledby="[^"]+" tabindex="-1"/);
    expect(offer({ framed: false })).toContain('aria-label="Work in steps"');
  });
});

describe("the controls of the composer", () => {
  it("switch off working in steps with the reason", () => {
    const html = renderToStaticMarkup(createElement(RunMode, { mode: "steps", depth: "standard", onChange: () => {}, blocked: "Used up" }));
    expect(html).toContain('disabled=""');
    expect(html).toContain("Used up");
    expect(html).not.toContain("<select");
    const open = renderToStaticMarkup(createElement(RunMode, { mode: "steps", depth: "thorough", onChange: () => {} }));
    expect(open).toContain('aria-pressed="true"');
    expect(open).toMatch(/<label[^>]*>Depth<select/);
  });

  it("show the effort only when there is something to choose", () => {
    expect(renderToStaticMarkup(createElement(EffortPicker, { efforts: ["default"], value: "default", onChange: () => {} }))).toBe("");
    expect(renderToStaticMarkup(createElement(EffortPicker, { efforts: info.efforts, value: "max", onChange: () => {} }))).toContain("Maximum");
  });

  it("offer the steps as a button, never by themselves", () => {
    expect(renderToStaticMarkup(createElement(StepsButton, { kind: "hint", onClick: () => {} }))).toContain("work in steps?");
    expect(renderToStaticMarkup(createElement(StepsButton, { kind: "after", onClick: () => {} }))).toContain("Work this out in steps");
  });
});

describe("what is left, while something offers runs", () => {
  const every = (data: AiInfo | null) => (aiInfoQuery.refetchInterval as (q: unknown) => number | false)({ state: { data } });

  it("asks again now and then only while a limit blocks runs", () => {
    expect(every(info)).toBe(false);
    expect(every(null)).toBe(false);
    expect(every({ ...info, usage: { ...info.usage, usedHour: 6 } })).toBe(BLOCKED_POLL_MS);
    expect(every({ ...info, budget: { limit: 5, used: 5, scope: "person" } })).toBe(BLOCKED_POLL_MS);
  });

  it("is read again when a run moves on: room made by one that ended is offered", async () => {
    vi.useFakeTimers();
    const events = new EventTarget();
    vi.stubGlobal("window", { addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events), setTimeout, clearTimeout });
    let open = 2;
    // An answer takes a moment, as over a network.
    const fetched = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return Response.json({ ...info, usage: { ...info.usage, open } });
    });
    vi.stubGlobal("fetch", fetched);
    const client = new QueryClient();
    const observer = new QueryObserver(client, aiInfoQuery);
    const unsubscribe = observer.subscribe(() => {});
    // Two things on screen follow the runs: one request between them.
    const stops = [followRuns(client), followRuns(client)];
    const blocked = () => runAvailability(observer.getCurrentResult().data).blocked;
    await vi.advanceTimersByTimeAsync(100);
    expect(blocked()).toContain("2");

    // A run of another conversation works, then ends: its last event is not lost in the gap.
    events.dispatchEvent(new Event("whispmind:ai-run"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetched).toHaveBeenCalledTimes(2);
    open = 1;
    events.dispatchEvent(new Event("whispmind:ai-run"));
    await vi.advanceTimersByTimeAsync(INFO_GAP_MS);
    expect(fetched).toHaveBeenCalledTimes(3);
    expect(blocked()).toBeNull();

    for (const stop of stops) stop();
    events.dispatchEvent(new Event("whispmind:ai-run"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetched).toHaveBeenCalledTimes(3);
    unsubscribe();
    client.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});

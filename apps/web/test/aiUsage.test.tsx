import { act, createElement, type FunctionComponent } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES, setLocaleResolver, t, type Locale } from "@whispmind/shared";
import { FakeDocument, inSight, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// The tokens of the AI: to each person their own numbers in the account, to administrators everyone's, with a sum of money
// only where they typed a price.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AiUsage } from "../src/admin/AiUsage";
import { MyUsage } from "../src/ai/MyUsage";
import { costOf, sumOf, type AllUsage, type OwnUsage, type TokenUse, type UsageDay } from "../src/ai/usage";

let locale: Locale = "en";
setLocaleResolver(() => locale);

const use = (calls = 0, read = 0, written = 0, more: Partial<TokenUse> = {}): TokenUse => ({ calls, in: read, out: written, cached: 0, unknown: 0, ...more });
const day = (at: string, chat: TokenUse, runs: TokenUse = use()): UsageDay => ({ day: at, chat, runs });
const today = "2027-03-10";

let box: FakeNode;
let answers: Record<string, unknown>;
let asked: string[];
let leave = async () => {};
beforeEach(() => {
  const doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  box = doc.body.appendChild(doc.createElement("div"));
  asked = [];
  answers = {};
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return url in answers ? Response.json(answers[url]) : Response.json({ error: "not_found", message: "Nothing." }, { status: 404 });
  });
});
afterEach(async () => {
  await leave();
  locale = "en";
  vi.unstubAllGlobals();
});
async function draw(what: FunctionComponent) {
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(box as unknown as Element);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(createElement(QueryClientProvider, { client }, createElement(what))));
  await settled();
  leave = async () => {
    await act(async () => root.unmount());
    leave = async () => {};
  };
}

describe("the tokens of the AI", () => {
  it("adds up the days of a window, today included, and the uses that are asked for", () => {
    const days = [day(today, use(1, 10, 1), use(2, 20, 2, { cached: 5, unknown: 1 })), day("2027-03-04", use(1, 100, 10)), day("2027-03-03", use(1, 1000, 100)), day("2027-02-08", use(1, 7, 7))];
    expect(sumOf(days, today, 1)).toEqual(use(3, 30, 3, { cached: 5, unknown: 1 }));
    expect(sumOf(days, today, 7)).toEqual(use(4, 130, 13, { cached: 5, unknown: 1 }));
    expect(sumOf(days, today, 30, ["chat"])).toEqual(use(3, 1110, 111));
    expect(sumOf([], today, 30)).toEqual(use());
  });

  it("writes a cost with its sign where the language has it", () => {
    const price = { in: 3, out: 15, sign: "$" };
    expect(costOf({ in: 2_000_000, out: 500_000 }, price)).toBe("$13.50");
    expect(costOf({ in: 1000, out: 100 }, price)).toBe("$0.0045");
    expect(costOf({ in: 0, out: 0 }, price)).toBe("$0.00");
    expect(costOf({ in: 2_000_000, out: 0 }, { ...price, sign: "CHF" })).toBe("CHF\u00a06.00");
    locale = "de";
    expect(costOf({ in: 2_000_000, out: 500_000 }, { ...price, sign: "€" })).toBe("13,50\u00a0€");
  });

  it("shows people their own numbers, and no money", async () => {
    answers["/api/plugins/assistant/usage"] = { days: [day(today, use(2, 1500, 90), use(1, 500, 10, { unknown: 1 })), day("2027-02-20", use(4, 10_000, 1000))], kept: 35, today } satisfies OwnUsage;
    await draw(MyUsage);
    expect(asked).toEqual(["/api/plugins/assistant/usage"]);
    expect(box.textContent).toContain("The assistant, today: 3 requests, 2,000 tokens read, 100 written.");
    expect(box.textContent).toContain("Last 30 days: 7 requests, 12,000 tokens read, 1,100 written.");
    expect(box.textContent).toContain("Requests of the last 30 days without a count: 1");
    expect(inSight(box)).toContain("Administrators see these numbers too.");
    expect(box.textContent).toContain("Only the numbers are kept, for 35 days.");
    expect(box.textContent).not.toContain("$");
  });

  it("shows nothing before the first question, nor while the assistant is off", async () => {
    await draw(MyUsage);
    expect(box.textContent).toBe("");
    await leave();
    answers["/api/plugins/assistant/usage"] = { days: [], kept: 35, today } satisfies OwnUsage;
    await draw(MyUsage);
    expect(box.textContent).toBe("");
    await leave();
    await draw(AiUsage);
    expect(asked.at(-1)).toBe("/api/plugins/assistant/usage/all");
    expect(box.textContent).toBe("");
  });

  const everyone = (more: Partial<AllUsage> = {}): AllUsage => ({
    people: [
      { userId: "a", days: [day(today, use(1, 100, 10))] },
      { userId: "b", days: [day(today, use(1, 1000, 100), use(1, 2000, 200)), day("2027-03-01", use(1, 1_000_000, 0, { unknown: 1 }))] },
    ],
    kept: 35,
    today,
    price: null,
    ...more,
  });
  /** The second number never goes to the next line with the stroke before it. */
  const line = (id: string) => box.all().find((n) => n.getAttribute("data-ai-usage-of") === id)!.textContent.replaceAll("\u00a0/ ", " / ");

  it("shows administrators a line a person and one for everyone, the uses apart on demand", async () => {
    answers["/api/plugins/assistant/usage/all"] = everyone();
    answers["/api/admin/users"] = { users: [{ id: "a", name: "Ada", email: "ada@example.com" }, { id: "b", name: "", email: "bea@example.com" }] };
    await draw(AiUsage);
    expect(line("all")).toBe("Everyone3,100 / 3103,100 / 3101,003,100 / 310");
    expect(line("a")).toBe("Ada100 / 10100 / 10100 / 10");
    expect(line("b")).toBe("bea@example.com3,000 / 3003,000 / 3001,003,000 / 300");
    // Whoever used the most stands first.
    expect(box.all().map((n) => n.getAttribute("data-ai-usage-of")).filter(Boolean)).toEqual(["all", "b", "a"]);
    expect(box.textContent).toContain("Requests of the last 30 days without a count: 1");
    expect(box.querySelector("[data-ai-usage-price]")).toBeNull();

    await act(async () => propsOf(box.querySelector("[data-ai-usage-apart]")!).onChange({ target: { checked: true } }));
    expect(line("a")).toBe("Ada100 / 10100 / 10100 / 10Menu and chat100 / 10100 / 10100 / 10Routines–––");
    expect(line("b")).toContain("Routines2,000 / 2002,000 / 2002,000 / 200");
    // On a phone the rest is scrolled sideways under the names.
    const first = box.all().filter((n) => n.nodeName === "TR").map((n) => n.children[0]!.getAttribute("class")!.split(" "));
    expect(first).toHaveLength(10);
    for (const classes of first) expect(classes).toEqual(expect.arrayContaining(["sticky", "start-0", "bg-white", "dark:bg-neutral-900"]));
  });

  it("says about what a month cost once a price was typed", async () => {
    answers["/api/plugins/assistant/usage/all"] = everyone({ price: { in: 3, out: 15, sign: "$" } });
    await draw(AiUsage);
    expect(inSight(box.querySelector("[data-ai-usage-price]")!).trim()).toBe("About $3.01 in 30 days, at your prices.");
    expect(box.querySelector("[data-ai-usage-price]")!.textContent).toContain("(cached input counted in full)");
    await leave();
    // Nobody asked anything yet.
    answers["/api/plugins/assistant/usage/all"] = everyone({ people: [], price: { in: 3, out: 15, sign: "$" } });
    await draw(AiUsage);
    expect(box.textContent).toContain(t("ai.admin.usageNone"));
    expect(box.querySelector("[data-ai-usage-price]")).toBeNull();
  });

  it("has its texts in every language, with all that they name", () => {
    for (const one of LOCALES) {
      locale = one;
      expect(t("ai.usage.used", { count: 5, in: 3, out: 4 }), one).toMatch(/5.*3.*4/);
      // Turkish says the days first, and Arabic two of a thing in one word.
      expect(t("ai.usage.unknown", { count: 5, days: 30 }), one).toMatch(/5.*30|30.*5/);
      expect(t("ai.admin.usagePrice", { sum: "12 €", days: 30 }), one).toMatch(/12 €.*30|30.*12 €/);
    }
  });
});

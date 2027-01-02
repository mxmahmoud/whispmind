import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_INSTANCE_SETTINGS, instanceSettingsInput, LOCALES, setLocaleResolver, t, tIn, type AiAdminRun, type AiOwnRun, type MessageKey } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { AI_LIMIT_FIELDS, AI_SERVICE_KEY, AI_SWITCHES, AI_WEB_LISTS, AiAdmin, limitBounds, limitPatch, listPatch, SaveResult } from "../src/admin/AiAdmin";
import { AiActivity, canStopRun, runProblemText, runStatusText } from "../src/ai/AiActivity";
import { AI_INFO_KEY } from "../src/ai/hooks";
import { refreshPluginData } from "../src/pages/PluginsAdmin";

function render<P extends object>(node: FunctionComponent<P>, props: P, data: [readonly unknown[], unknown][] = []) {
  const client = new QueryClient();
  for (const [key, value] of data) client.setQueryData(key, value);
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(node, props))));
}

const summary = (over: Partial<AiOwnRun>): AiOwnRun => ({
  id: "r1",
  title: "What is planned?",
  pageId: null,
  origin: "chat",
  originId: "c1",
  recipe: "answer",
  status: "done",
  error: null,
  stepIndex: 3,
  steps: 3,
  calls: 4,
  maxCalls: 12,
  effort: "high",
  cancelRequested: false,
  notBefore: null,
  createdAt: "2030-01-01T10:00:00.000Z",
  startedAt: "2030-01-01T10:00:00.000Z",
  finishedAt: "2030-01-01T10:01:00.000Z",
  seenAt: null,
  ...over,
});

const adminRun = (over: Partial<AiAdminRun>): AiAdminRun => ({
  id: "r1",
  person: { id: "u1", name: "Sam", email: "sam@example.com" },
  origin: "automation",
  status: "running",
  error: null,
  cancelRequested: false,
  calls: 2,
  maxCalls: 12,
  tokensIn: null,
  tokensOut: null,
  durationMs: 75_000,
  createdAt: "2030-01-01T10:00:00.000Z",
  startedAt: "2030-01-01T10:00:00.000Z",
  finishedAt: null,
  ...over,
});

const adminData = (aiRuns: boolean, service: unknown, runs: AiAdminRun[] = []): [readonly unknown[], unknown][] => [
  [["admin", "settings"], { ...DEFAULT_INSTANCE_SETTINGS, aiRuns }],
  [AI_SERVICE_KEY, service],
  [["admin", "ai", "runs"], runs],
];

const count = (html: string, part: string) => html.split(part).length - 1;

describe("Administration › AI", () => {
  const keys = [...AI_SWITCHES, ...AI_WEB_LISTS, ...AI_LIMIT_FIELDS].map((f) => f.key);

  it("has a control for every AI setting of the server", () => {
    const ai = Object.keys(instanceSettingsInput.shape).filter((k) => k.startsWith("ai"));
    expect([...keys].sort()).toEqual(ai.sort());
    const html = render(AiAdmin, {}, adminData(true, { configured: true, web: null }));
    for (const key of keys) expect(count(html, `data-ai-setting="${key}"`), key).toBe(1);
  });

  it("says what each switch opens for the chat, which goes by them as routines do", () => {
    const html = render(AiAdmin, {}, adminData(true, { configured: true, web: null }));
    /** Of a switch: its name, the line in sight, and what waits behind the help sign, if anything. */
    const help = (key: string) => {
      const own = html.split(`data-ai-setting="${key}"`)[1]!.split("data-ai-setting=")[0]!;
      const [name, line] = [...own.matchAll(/<label[^>]*>([^<]*)<\/label>/g)].map((m) => m[1]!);
      return [name, line, /data-help-text="true"[^>]*>([^<]*)</.exec(own)?.[1]];
    };
    // The first switch is the one the chat's changes and its use of the web hang on, not only the runs of routines.
    expect(help("aiRuns")).toEqual([
      "Allow AI runs",
      "Turning it off cancels unfinished runs.",
      expect.stringMatching(/^The chat may then make the changes a person asks for.* cancels the runs.* Off: the chat only answers, nothing is looked up on the web and no run starts/),
    ]);
    // The web is the chat's too: each person is asked there, and a search counts as a request of the day.
    const [web, webHelp, webMore] = help("aiWeb");
    expect(web).toBe("Let the chat and routines search and read the web");
    expect(webHelp).toBe("Search words and page addresses leave this server.");
    expect(webMore).toContain("In the chat each person is asked first, and each search there counts as one request of the day. Never for guests.");
    expect(webMore).toContain("may also answer “Always”");
    // Who may do what is said by the name.
    expect(help("aiRunGuests")).toEqual(["Let the chat make changes for guests too", undefined, t("ai.admin.guestsHelp")]);
    // The chat starts no run any more: what bounds its answers and searches is named where the runs of a day are set.
    expect(html).toContain("from a plugin, or from a tab that was open before the update. A person can also start at most 6 an hour and have 2 under way.");
    expect(html).toContain("The answers and web searches of the chat count toward the daily request limits of the AI assistant plugin instead.");
    expect(html).toContain("What the AI may do beyond answering: make changes, search the web and work for routines.");
    // What a run is called, which the switches and limits below speak of, is behind the sign of the title.
    expect(html.split("data-help-sign")[1]).toContain("Its work for a routine is called an AI run.");
    // No language still says that only runs use the web, or that the chat starts runs.
    for (const locale of LOCALES) {
      const said = (key: MessageKey) => tIn(locale, key, { perHour: 6, open: 2 });
      expect(said("ai.admin.web"), locale).toMatch(/chat|discussion|sohbet|محادثة/i);
      expect(said("ai.admin.webHelp"), locale).toMatch(/Always|Immer|Toujours|Siempre|Sempre|Her zaman|دائمًا/);
      expect(said("ai.admin.runsPerDayHelp"), locale).toMatch(/plugin|eklenti|المكوّن/i);
      expect(said("ai.admin.runsPerDayHelp"), locale).not.toMatch(/[{}]/);
      expect(said("ai.admin.intro"), locale).toMatch(/web|الويب/i);
      expect(said("ai.admin.intro"), locale).toMatch(/AI run\.|KI-Ausführung\.|exécution d'IA\.|ejecución de IA\.|esecuzione di IA\.|yapay zekâ çalıştırması denir\.|«عملية تشغيل للذكاء الاصطناعي»\./);
    }
  });

  it("takes the bounds of the limits from the settings", () => {
    expect(limitBounds("aiRunCalls")).toEqual({ min: 3, max: 40 });
    expect(limitBounds("aiRunsParallel")).toEqual({ min: 1, max: 3 });
    for (const { key } of AI_LIMIT_FIELDS) {
      const { min, max } = limitBounds(key);
      expect(DEFAULT_INSTANCE_SETTINGS[key]).toBeGreaterThanOrEqual(min);
      expect(DEFAULT_INSTANCE_SETTINGS[key]).toBeLessThanOrEqual(max);
    }
  });

  it("saves only what was typed", () => {
    expect(limitPatch({ aiRunCalls: "20", aiRunMinutes: " " })).toEqual({ aiRunCalls: 20 });
    expect(listPatch({ aiWebDeny: "Example.org\n\n *.example.net , example.com" })).toEqual({
      aiWebDeny: ["example.org", "*.example.net", "example.com"],
    });
    // Words that are no domain stay together: the server refuses them as they were typed, instead of saving each.
    expect(listPatch({ aiWebDeny: "not a domain!!\nexample.org" })).toEqual({ aiWebDeny: ["not a domain!!", "example.org"] });
    // Emptying a list is a change too.
    expect(listPatch({ aiWebAllow: "" })).toEqual({ aiWebAllow: [] });
    expect(listPatch({})).toEqual({});
  });

  it("warns when no run can start, and shows what is wrong with the search service", () => {
    expect(render(AiAdmin, {}, adminData(true, null))).toContain("data-ai-no-service");
    expect(render(AiAdmin, {}, adminData(true, { configured: false }))).toContain("data-ai-no-service");
    const html = render(AiAdmin, {}, adminData(true, { configured: true, web: { service: "searx", host: "search.example.org", ready: false, error: "no address" } }));
    expect(html).not.toContain("data-ai-no-service");
    expect(html).toContain("search.example.org: no address");
    // The plugin's page is where the service and the model are chosen: the link opens the assistant's row there.
    expect(html).toContain("data-ai-plugin-link");
    expect(html).toContain('href="/admin/plugins#assistant"');
  });

  it("says what is wrong with the search service in the reader's language, also when it has no address", () => {
    const status = (web: object) => /data-ai-search[^>]*>([^<]*)</.exec(render(AiAdmin, {}, adminData(true, { configured: true, web })))![1];
    setLocaleResolver(() => "de");
    try {
      const none = { service: "searx", host: "", ready: false, error: "the search service has no address", reason: { code: "no_address" } };
      expect(status(none)).toBe("Suchdienst SearXNG: Er hat noch keine Adresse.");
      const down = { service: "searx", host: "search.example.org", ready: true, error: "the search service is unavailable (HTTP 503)", reason: { code: "unavailable", detail: "HTTP 503" } };
      expect(status(down)).toBe("Suchdienst search.example.org: Er ist nicht verfügbar (HTTP 503).");
      // One without a text here is shown as the plugin words it.
      expect(status({ ...down, error: "odd", reason: { code: "toString" } })).toBe("Suchdienst search.example.org: odd");
    } finally {
      setLocaleResolver(() => "en");
    }
  });

  it("reads the assistant's state again after a change of plugins", async () => {
    const client = new QueryClient();
    const keys = [AI_SERVICE_KEY, AI_INFO_KEY, ["admin", "plugins"], ["plugins"]];
    for (const key of keys) client.setQueryData(key, null);
    await refreshPluginData(client);
    for (const key of keys) expect(client.getQueryState(key)?.isInvalidated, key.join(" ")).toBe(true);
  });

  it("words the link to the plugin in the language of the moment", () => {
    setLocaleResolver(() => "de");
    try {
      expect(render(AiAdmin, {}, adminData(true, { configured: true }))).toContain("Einstellungen des Plugins");
    } finally {
      setLocaleResolver(() => "en");
    }
  });

  it("tells how a save went beside what was saved only", () => {
    const failed = { part: "aiWeb" as const, error: new Error("Not a domain") };
    expect(render(SaveResult, { outcome: failed, part: "aiWeb" })).toContain("Not a domain");
    expect(render(SaveResult, { outcome: failed, part: "limits" })).toBe("");
    expect(render(SaveResult, { outcome: { part: "lists", error: null }, part: "lists" })).toContain("Saved");
    expect(render(SaveResult, { outcome: null, part: "lists" })).toBe("");
  });

  it("lists everyone's runs only while runs are on, with a stop for those that can be stopped", () => {
    expect(render(AiAdmin, {}, adminData(false, null))).not.toContain("data-ai-admin-runs");
    const runs = [
      adminRun({ id: "a" }),
      adminRun({ id: "b", status: "delivering", tokensIn: 12_345, tokensOut: 678 }),
      // Half a count is none.
      adminRun({ id: "c", cancelRequested: true, tokensIn: 99 }),
      adminRun({ id: "d", status: "failed", error: "call_limit" }),
    ];
    const html = render(AiAdmin, {}, adminData(true, { configured: true }, runs));
    expect(count(html, "data-ai-admin-run=")).toBe(4);
    expect(count(html, "data-ai-admin-stop")).toBe(1);
    expect(html).toContain("sam@example.com");
    // Read without what is beside it, the button says whose run it stops.
    expect(html).toContain('aria-label="Stop the run of Sam"');
    expect(html).toContain("2 of 12");
    expect(html).toContain("1:15");
    expect(html).toContain("12,345 tokens read, 678 written");
    expect(count(html, " tokens read")).toBe(1);
    expect(html).toContain("The run reached the most model calls a run may make.");
  });
});

describe("My account › AI activity", () => {
  it("lists one's runs, each to delete and those under way to stop", () => {
    const runs = [summary({ id: "a" }), summary({ id: "b", status: "queued", effort: "default" }), summary({ id: "c", status: "failed", error: "timeout" })];
    const html = render(AiActivity, { runs, usage: { perDay: 10, usedDay: 3, perHour: 6, usedHour: 1, open: 1, openMax: 2 } });
    expect(count(html, "data-ai-activity-run=")).toBe(3);
    expect(count(html, "data-ai-activity-delete=")).toBe(3);
    expect(count(html, "data-ai-activity-stop")).toBe(1);
    expect(count(html, "data-ai-activity-delete-all")).toBe(1);
    // Only those of the chat are counted.
    expect(html).toContain("From the chat in the last 24 hours: 3 of 10");
    expect(html).toContain("The AI service took too long to answer.");
  });

  it("names each run, with a link to where it came from while that can be opened", () => {
    const runs = [
      summary({ id: "a", title: "What is <b>planned</b>?", pageId: "p1" }),
      summary({ id: "b", origin: "automation", title: "Ideas for the week", pageId: null }),
      summary({ id: "c", origin: "automation", title: null }),
    ];
    const html = render(AiActivity, { runs });
    expect(count(html, "<a ")).toBe(1);
    expect(html).toMatch(/<a [^>]*href="\/page\/p1"[^>]*>What is &lt;b&gt;planned&lt;\/b&gt;\?<\/a>/);
    expect(html).toContain("Chat · Done");
    expect(html).toContain("Ideas for the week");
    // Without a name, where it came from stands in for it, once.
    expect(count(html, "Routine")).toBe(2);
  });

  it("says so when there are none", () => {
    const html = render(AiActivity, { runs: [] });
    expect(html).toContain("No AI runs yet.");
    expect(html).not.toContain("data-ai-activity-delete-all");
  });

  it("says of a run that waits that it goes on by itself, and why one was cancelled when that is known", () => {
    const problem = (status: AiOwnRun["status"], error: string | null, over: Partial<AiOwnRun> = {}) => runProblemText(summary({ status, error, ...over }));
    expect(problem("waiting", "down")).toBe(t("ai.waiting.down"));
    expect(problem("waiting", "rate_limited")).toBe(t("ai.waiting.rate_limited"));
    expect(problem("waiting", "something_new")).toBe(t("ai.waiting.other"));
    // One asked to stop won't go on.
    expect(problem("waiting", "down", { cancelRequested: true })).toBeNull();
    expect(problem("cancelled", "runs_off")).toBe(t("ai.runError.runs_off"));
    expect(problem("cancelled", "gone")).toBe(t("ai.runError.gone"));
    expect(problem("cancelled", null)).toBeNull();
    expect(problem("expired", "time_limit")).toBe(t("ai.runError.time_limit"));
    expect(problem("done", null)).toBeNull();
    const html = render(AiActivity, { runs: [summary({ status: "waiting", error: "too_fast" })] });
    expect(html).toContain("The run goes on by itself.");
    expect(html).not.toContain("Try again");
  });

  it("words a run by its state", () => {
    expect(runStatusText(summary({ status: "running", cancelRequested: true }))).toBe("Stopping…");
    expect(runStatusText(summary({ status: "cancelled", cancelRequested: true }))).toBe("Stopped");
    expect(runProblemText(summary({ status: "cancelled", error: "cancelled" }))).toBeNull();
    expect(canStopRun(summary({ status: "delivering" }))).toBe(false);
  });
});

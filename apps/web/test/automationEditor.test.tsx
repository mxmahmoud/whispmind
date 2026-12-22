import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type AiInfo, type AiOwnRun, type AiStep, type Automation, type ButtonStep, type DatabaseData } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";

// The editor of an automation and the list of one's AI runs, drawn for real into a page that is just enough for React:
// what stays when the trigger changes, and where the focus goes when the button pressed is gone.

const { doc, asked, alerts } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { doc: { page: null as unknown as FakeDocument }, asked: [] as { path: string; method: string; body: any }[], alerts: [] as string[] };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: { method?: string; body?: unknown }) => {
    asked.push({ path, method: init?.method ?? "GET", body: init?.body });
    if (path === "/ai/info") return offered;
    if (path.startsWith("/ai/runs")) return { runs: ownRuns, deleted: 1 };
    if (path === "/databases") return { databases: [{ id: "db1", title: "Tasks", icon: null }] };
    if (path === "/databases/db1") return { database };
    if (path.endsWith("/automations")) return { automations: [] };
    return { users: [], pages: [], results: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Sam", role: "member" } }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: async () => true, showAlert: async (text: string) => void alerts.push(text) }));

import { AiActivity } from "../src/ai/AiActivity";
import { AutomationsDialog } from "../src/database/Automations";

const database = {
  id: "db1",
  title: "Tasks",
  properties: [
    { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
    { id: "p_link", name: "Address", type: "url", config: {}, position: 1 },
  ],
  views: [],
  rows: [],
} as unknown as DatabaseData;
const info = {
  available: true,
  automations: true,
  web: true,
  budget: null,
  usage: { open: 0, openMax: 2, usedHour: 0, perHour: 10, usedDay: 0, perDay: 20 },
} as unknown as AiInfo;
/** What the server says of AI steps. */
let offered = info;
let ownRuns: AiOwnRun[] = [];

const ask: AiStep = {
  type: "ai",
  instructions: "Sum up what is new.",
  sources: { row: true, rowUrl: "p_link", viewId: null, workspace: false, web: false, domains: [] },
  depth: "quick",
  output: { kind: "text" },
};
const tell: ButtonStep = { type: "notify", to: [{ kind: "runner" }], title: "News", body: "{{ai.text}}" };
const automation = (steps: ButtonStep[], over: Partial<Automation> = {}): Automation => ({
  id: "a1",
  databaseId: "db1",
  name: "News",
  enabled: true,
  trigger: { type: "row_added" },
  steps,
  conditions: [],
  timeZone: null,
  createdBy: "u1",
  createdByName: "Sam",
  pausedReason: null,
  runs: [],
  ...over,
});

let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
let touch = false;
beforeEach(() => {
  doc.page = new FakeDocument();
  asked.length = alerts.length = 0;
  touch = false;
  offered = info;
  vi.stubGlobal("document", doc.page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc.page, matchMedia: () => ({ matches: !touch }) }));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));
async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

async function draw(node: ReactNode, data: [readonly unknown[], unknown][] = []) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["ai-info"], offered);
  client.setQueryData(["database", "db1"], database);
  for (const [key, value] of data) client.setQueryData(key, value);
  const box = doc.page.body.appendChild(doc.page.createElement("div"));
  root = createRoot(box as unknown as Element);
  await does(() =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const find = (what: string) =>
    what.startsWith("[") ? box.querySelectorAll(what)[0] : box.all().find((n) => n.nodeName === "BUTTON" && (n.textContent.trim() === what || n.getAttribute("aria-label") === what));
  return { box, find, press: (what: string, detail?: number) => does(() => press(find(what), detail)) };
}

/** The list of automations with one, opened to edit. */
async function edit(steps: ButtonStep[], over: Partial<Automation> = {}) {
  const page = await draw(<AutomationsDialog data={database} onClose={() => {}} />, [[["automations", "db1"], [automation(steps, over)]]]);
  await page.press(t("automation.edit"));
  const select = (label: string) => page.box.all().find((n) => n.nodeName === "SELECT" && n.getAttribute("aria-label") === label);
  return {
    ...page,
    choose: (label: string, value: string) => does(() => propsOf(select(label)).onChange({ target: { value } })),
    steps: () => page.box.querySelectorAll("[data-step]").map((n) => n.getAttribute("data-step")),
    field: (label: string) => page.box.all().find((n) => (n.nodeName === "INPUT" || n.nodeName === "TEXTAREA") && n.getAttribute("aria-label") === label),
    save: async () => {
      asked.length = 0;
      await page.press(t("common.save"));
      return asked.find((a) => a.method === "PUT")?.body;
    },
  };
}

const focused = () => doc.page.activeElement as FakeNode;

describe("the editor of an automation", () => {
  it("keeps the steps when the trigger becomes a schedule, and saves what the schedule can run", async () => {
    const editor = await edit([ask, tell]);
    await editor.choose(t("automation.trigger"), "schedule");
    expect(editor.steps()).toEqual(["ai", "notify"]);
    expect(propsOf(editor.field(t("automation.aiInstructions"))).value).toBe("Sum up what is new.");
    const sent = await editor.save();
    expect(sent.steps).toEqual([{ ...ask, sources: { ...ask.sources, row: false, rowUrl: null } }, tell]);
    expect(alerts).toEqual([]);
  });

  it("reads the row again once the trigger has one again", async () => {
    const editor = await edit([ask, tell]);
    await editor.choose(t("automation.trigger"), "schedule");
    await editor.choose(t("automation.trigger"), "row_added");
    expect((await editor.save()).steps).toEqual([ask, tell]);
  });

  it("keeps a filled in step the new trigger can't have, and says so when it is saved", async () => {
    const editor = await edit([{ type: "update_row", values: { p_title: "Done" } }]);
    await editor.choose(t("automation.trigger"), "schedule");
    expect(editor.steps()).toEqual(["update_row"]);
    expect(await editor.save()).toBeUndefined();
    expect(alerts).toEqual([t("automation.scheduleNoRow")]);
  });

  it("doesn't save a step with a variable the AI step no longer gives", async () => {
    const editor = await edit([ask, { ...tell, body: "{{ai.field.Count}}" }]);
    expect(await editor.save()).toBeUndefined();
    expect(alerts).toEqual([t("automation.aiUnknownVariable", { step: 2, variable: "{{ai.field.Count}}" })]);
  });

  it("goes on with the keyboard where a step was added or removed", async () => {
    const editor = await edit([tell]);
    await editor.press(t("button.addStep"));
    expect(focused().textContent).toBe(t("button.step.ai"));
    await editor.press(t("button.step.ai"));
    expect(editor.steps()).toEqual(["ai", "notify"]);
    expect(focused().getAttribute("aria-label")).toBe(t("automation.aiInstructions"));
    await editor.press(t("button.removeStep"));
    expect(editor.steps()).toEqual(["notify"]);
    expect(focused().textContent.trim()).toBe(t("button.addStep"));
    // On a touch screen a field would bring up the keyboard: the step itself has the focus.
    touch = true;
    await editor.press(t("button.addStep"));
    await editor.press(t("button.step.webhook"));
    expect(focused().getAttribute("data-step")).toBe("webhook");
  });

  it("goes on with the keyboard where a value of the AI step was added or removed", async () => {
    const editor = await edit([{ ...ask, output: { kind: "fields", fields: [{ name: "Price", type: "number", hint: "" }] } }]);
    await editor.press(t("automation.aiAddField"));
    const rows = editor.box.querySelectorAll("[data-ai-field]");
    expect(rows).toHaveLength(2);
    expect(rows[1]!.contains(focused())).toBe(true);
    expect(focused().getAttribute("aria-label")).toBe(t("automation.aiFieldName"));
    await editor.press(t("automation.aiRemoveField"));
    expect(editor.box.querySelectorAll("[data-ai-field]")).toHaveLength(1);
    expect(focused().textContent.trim()).toBe(t("automation.aiAddField"));
  });

  it("inserts a variable by a key press as by the mouse, once", async () => {
    const editor = await edit([ask, { ...tell, body: "" }]);
    const body = () => propsOf(editor.field(t("button.notifyBody")));
    await does(() => body().onFocus());
    await editor.press("ai.text", 0);
    expect(body().value).toBe("{{ai.text}}");
    // The mouse has inserted it as it went down: its click adds nothing.
    await does(() => propsOf(editor.find("today")).onMouseDown({ preventDefault: () => {} }));
    await editor.press("today", 1);
    expect(body().value).toBe("{{ai.text}}{{today}}");
  });

  it("lists the variables of the AI step first", async () => {
    const editor = await edit([ask, tell]);
    expect(editor.box.querySelectorAll("[data-variables]")[0]!.children.slice(0, 3).map((n) => n.textContent)).toEqual(["ai.text", "ai.sources", "today"]);
  });
});

describe("the list of automations", () => {
  const list = (a: Automation) => draw(<AutomationsDialog data={database} onClose={() => {}} />, [[["automations", "db1"], [a]]]);
  const warning = (page: { box: FakeNode }) => page.box.querySelectorAll("[data-automation-ai]")[0]?.textContent;

  it("says beforehand that an AI step can't run", async () => {
    offered = { ...info, automations: false };
    expect(warning(await list(automation([ask])))).toBe(t("automation.aiOff"));
  });

  it("says so only of automations with an AI step", async () => {
    offered = { ...info, automations: false };
    expect(warning(await list(automation([tell])))).toBeUndefined();
  });

  it("gives the time of the last run in words one can read", async () => {
    const run = { id: "r1", rowId: null, rowTitle: null, at: "2030-01-01T10:00:00.000Z", status: "ok", reason: null, error: null, note: null, durationMs: 48_213, aiRunId: null };
    const page = await list(automation([ask], { runs: [run as never] }));
    expect(page.box.querySelectorAll("[data-automation-run]")[0]!.textContent).toContain("(48 sec)");
  });
});

describe("one's AI runs", () => {
  const run = (id: string, over: Partial<AiOwnRun> = {}) =>
    ({ id, title: id, pageId: null, origin: "chat", status: "done", error: null, calls: 1, maxCalls: 3, effort: "default", cancelRequested: false, createdAt: "2030-01-01T10:00:00.000Z", ...over }) as AiOwnRun;
  const entry = () => focused().children[0]?.children[0]?.textContent;

  it("keep the focus when one is stopped or deleted", async () => {
    ownRuns = [run("first"), run("second", { status: "running" }), run("third")];
    const page = await draw(<AiActivity runs={ownRuns} />);
    await page.press("[data-ai-activity-stop]");
    expect(entry()).toBe("second");
    // Deleted: the next one, which takes its place.
    await does(() => press(page.box.querySelectorAll("[data-ai-activity-delete]")[0]));
    expect(entry()).toBe("second");
    // The last one of the list: the one before it.
    await does(() => press(page.box.querySelectorAll("[data-ai-activity-delete]")[2]));
    expect(entry()).toBe("second");
    await page.press("[data-ai-activity-delete-all]");
    expect(focused().hasAttribute("data-ai-activity")).toBe(true);
  });
});

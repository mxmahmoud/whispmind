import { act, createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayString, t, type TaskEntry, type TasksResponse } from "@whispmind/shared";
import { FakeDocument, press } from "./fakeDom";
import { settled } from "./settled";

// The switch "Planned" of Tasks: off until somebody turns it on, remembered on the device, and it says what it leaves out.

const { kept, server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  const kept = new Map<string, string>();
  g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  return { kept, server: { asked: [] as string[], sent: [] as unknown[], days: [] as unknown[], answer: (_: string): unknown => null } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, options?: { body?: unknown; headers?: Record<string, string> }) => {
    if (options?.headers) server.days.push(options.headers["x-whispmind-today"]);
    if (options?.body) return void server.sent.push(options.body);
    if (!path.startsWith("/tasks")) return { workspaces: [] };
    server.asked.push(path);
    return server.answer(path);
  },
}));
vi.mock("../src/editor/HomeWidgets", () => ({
  empty: "",
  tool: "",
  isPublic: () => false,
  Widget: ({ title, children }: { title: string; children: ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock("@tiptap/react", async (original) => ({ ...(await original<object>()), NodeViewWrapper: ({ children }: { children?: ReactNode }) => <div>{children}</div> }));

import { TasksPage } from "../src/tasks/TasksPage";
import { useCheckTask } from "../src/tasks/queries";
import { TasksListView } from "../src/tasks/TasksWidget";

const task = (text: string, over: Partial<TaskEntry> = {}): TaskEntry => ({
  pageId: "p1", pageTitle: "Home", pageIcon: null, workspaceId: "w1", key: `i:${text}`, text, checked: false, date: null, mentionsMe: false, repeat: null, checkedAt: null, canEdit: true, ...over,
});
const answer = (path: string): TasksResponse =>
  path.includes("planned=1")
    ? { tasks: [task("Call Alex", { date: "2027-02-01" })], done: [task("Milk", { checked: true })], truncated: false, hidden: 2 }
    : { tasks: [task("Call Alex", { date: "2027-02-01" }), task("Cinnamon"), task("Cloves")], done: [task("Milk", { checked: true })], truncated: false, hidden: 0 };

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
  kept.clear();
  server.asked.length = server.days.length = 0;
  server.answer = answer;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});
async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  await act(async () => root?.unmount());
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}
const says = () => doc.body.textContent;
const button = (label: string) => doc.body.querySelectorAll("button").find((b) => b.textContent.trim() === label)!;
const click = async (label: string) => {
  await act(async () => press(button(label)));
  await settled();
};
const hidden = () => doc.body.querySelector("[data-tasks-hidden]");

describe("the switch for planned to-dos", () => {
  it("is off at first: nothing is left out", async () => {
    await draw(<TasksPage />);
    // The day goes beside the address, by which the copy for offline use is kept.
    expect([server.asked, server.days]).toEqual([["/tasks"], [dayString(new Date())]]);
    expect(button(t("tasks.planned")).getAttribute("aria-pressed")).toBe("false");
    for (const text of ["Call Alex", "Cinnamon", "Cloves"]) expect(says()).toContain(text);
    expect(hidden()).toBeNull();
  });

  it("asks for them alone once it is on, says how many others there are, and is remembered", async () => {
    await draw(<TasksPage />);
    await click(t("tasks.planned"));
    expect(server.asked.at(-1)).toBe("/tasks?planned=1");
    expect(says()).not.toContain("Cinnamon");
    expect(hidden()!.textContent).toContain(t("tasks.plannedHidden", { count: 2 }));
    // What was ticked lately is there as before.
    expect(says()).toContain("Milk");

    await draw(<TasksPage />);
    expect(server.asked.at(-1)).toBe("/tasks?planned=1");
    // The others are one press away.
    await click(t("tasks.plannedShow"));
    expect(says()).toContain("Cinnamon");
    expect([kept.size, button(t("tasks.planned")).getAttribute("aria-pressed")]).toEqual([0, "false"]);
  });

  it("says when nothing is planned, and stays quiet with a server that doesn't count the others", async () => {
    server.answer = () => ({ tasks: [], done: [], truncated: false });
    kept.set("whispmind.tasks.planned", "1");
    await draw(<TasksPage />);
    expect(doc.body.querySelector("[data-tasks-empty]")!.textContent).toBe(t("tasks.plannedEmpty"));
    expect(hidden()).toBeNull();
  });

  it("holds for the widget too, whose title says so", async () => {
    const widget = createElement(TasksListView, { node: { attrs: { limit: 5 } }, extension: {} } as never);
    await draw(widget);
    expect([doc.body.querySelector("h2")!.textContent, server.asked.at(-1)]).toEqual([t("tasks.title"), "/tasks"]);
    kept.set("whispmind.tasks.planned", "1");
    await draw(widget);
    expect([doc.body.querySelector("h2")!.textContent, server.asked.at(-1)]).toEqual([`${t("tasks.title")} · ${t("tasks.planned")}`, "/tasks?planned=1"]);
    expect(says()).not.toContain("Cinnamon");
  });
});

describe("ticking a to-do in the list", () => {
  // Several to-dos often have the same text: the server holds the date against the one that stands there by now.
  it("says which date the to-do had", async () => {
    let check: ReturnType<typeof useCheckTask>;
    const Ticker = () => {
      check = useCheckTask();
      return null;
    };
    await draw(<Ticker />);
    for (const date of ["2027-02-01", null]) await act(async () => check(task("Training", { date }), true));
    expect(server.sent).toEqual(["2027-02-01", null].map((date) => expect.objectContaining({ key: "i:Training", text: "Training", date, checked: true })));
  });
});

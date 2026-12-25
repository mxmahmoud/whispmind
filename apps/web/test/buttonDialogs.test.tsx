import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type AiOwnRun, type ButtonConfig, type RunButtonResult } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// The button editor and the list of one's AI runs, drawn for real into a page that is just enough for React: what
// closing asks, and where the focus goes when the button pressed is gone.

const { doc, questions } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    doc: { page: null as unknown as FakeDocument },
    questions: { asked: [] as { message: string; options: unknown }[], told: [] as string[], answer: true },
  };
});
let ownRuns: AiOwnRun[] = [];
let ran: RunButtonResult = { open: null, created: [] };
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => (path === "/buttons/run" ? ran : path.startsWith("/ai/runs") ? { runs: ownRuns, deleted: 1 } : { users: [], pages: [], results: [] }),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", () => ({
  askConfirm: async (message: string, options?: unknown) => (questions.asked.push({ message, options }), questions.answer),
  showAlert: async (message: string) => void questions.told.push(message),
}));
// There is no layout here to place it by.
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: ReactNode }) => children }));

import { AiActivity } from "../src/ai/AiActivity";
import { ButtonAction } from "../src/buttons/ButtonAction";
import { ButtonEditor } from "../src/buttons/ButtonEditor";

let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc.page = new FakeDocument();
  questions.asked.length = 0;
  questions.answer = true;
  vi.stubGlobal("document", doc.page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc.page, matchMedia: () => ({ matches: true }) }));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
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
  return { box, find, press: (what: string) => does(() => press(find(what))) };
}

const focused = () => doc.page.activeElement as FakeNode;

describe("closing the button editor", () => {
  type Editor = Awaited<ReturnType<typeof draw>>;
  const escape = () => does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
  /** A press on the backdrop, or on something in the dialog. */
  const pressAt = (page: Editor, inside = false) => {
    const backdrop = page.box.all().find((n) => n.hasAttribute("data-peek-keep"));
    const at = { clientWidth: 800 };
    return does(() => propsOf(backdrop).onMouseDown({ target: inside ? {} : at, currentTarget: at, clientX: 10, preventDefault: () => {} }));
  };
  it("asks only when something was changed", async () => {
    let closed = 0;
    const button = () => (
      <ButtonEditor initial={{ label: "Go", color: "default", steps: [], form: null }} rowDatabaseId={null} pageId={null} defaultLabel="" onSave={() => {}} onClose={() => closed++} />
    );
    const unchanged = await draw(button());
    await escape();
    expect([closed, questions.asked.length]).toEqual([1, 0]);
    await does(() => root!.unmount());
    unchanged.box.textContent = "";

    const changed = await draw(button());
    const label = () => changed.box.all().find((n) => n.nodeName === "INPUT");
    await does(() => propsOf(label()).onChange({ target: { value: "Stop" } }));
    questions.answer = false;
    await escape();
    await changed.press(t("common.cancel"));
    await pressAt(changed);
    expect([closed, questions.asked.length]).toEqual([1, 3]);
    questions.answer = true;
    await escape();
    expect([closed, questions.asked.length]).toEqual([2, 4]);
  });
});

describe("a button that was pressed", () => {
  const config: ButtonConfig = { label: "Go", color: "default", form: null, steps: [{ type: "append_page", pageId: null, content: "x" }] };
  const go = () => draw(<ButtonAction config={config} label="" source={{ kind: "block", pageId: "p", blockId: "b" }} />);
  const said = () => doc.page.body.querySelectorAll("[data-button-notes]").map((n) => n.textContent);

  it("says what its steps left empty, though all of them ran", async () => {
    ran = { open: null, created: [], notes: ["One.", "Two."] };
    const page = await go();
    await page.press("Go");
    expect(said()).toEqual(["One.Two."]);
    ran = { open: null, created: [] };
    await page.press("Go");
    expect(said()).toEqual([]);
  });

  it("says it over the page that it opens", async () => {
    ran = { open: "/page/x", created: [], notes: ["One."] };
    const page = await go();
    await page.press("Go");
    expect([said(), questions.told]).toEqual([[], ["One."]]);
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

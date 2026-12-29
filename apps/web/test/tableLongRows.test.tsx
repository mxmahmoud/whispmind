import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sliceDatabase, t, type DatabaseData, type DatabaseRow, type DatabaseViewInfo, type ViewConfig, type ViewOwner } from "@whispmind/shared";
import { FakeDocument, FakeNode, press as click, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The keys of a table with more rows than it draws at first. Nothing is ever in sight here, as there is no layout: the
// rows that come are those the keys bring.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  /** `asked`: every request, by its address. */
  return { server: { data: null as unknown, asked: [] as string[] } };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  isOnline: () => true,
  useOnline: () => true,
  api: async (path: string) => (server.asked.push(path), {}),
  apiIfChanged: async (path: string) => {
    server.asked.push(path);
    const data = structuredClone(server.data) as DatabaseData;
    const query = new URL(path, "http://localhost").searchParams;
    // A linked view asks for its first rows, or for every row.
    const database = query.has("view") ? sliceDatabase(data, { ...data, me: "u1" }, data.views[0], Number(query.get("shown")) || undefined) : data;
    return { data: { database }, etag: null, fromOffline: false, nativeGeneration: 1 };
  },
}));

import { DatabaseTable } from "../src/database/DatabaseTable";

const plain = FakeNode.prototype.focus;
let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  server.asked = [];
  page = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" } } });
  Object.assign(FakeNode.prototype, {
    focus(this: FakeNode) {
      if (["INPUT", "BUTTON", "A"].includes(this.nodeName) || this.hasAttribute("tabindex")) plain.call(this);
    },
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, innerWidth: 1200, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  FakeNode.prototype.focus = plain;
  vi.unstubAllGlobals();
});

const KINDS = ["a", "b", "c"].map((id) => ({ id, name: id, color: "gray" }));
const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_note", name: "Note", type: "text", config: {}, position: 1 },
  { id: "p_kind", name: "Kind", type: "select", config: { options: KINDS }, position: 2 },
];
const SUB_ITEMS = [
  { id: "p_parent", name: "Parent", type: "relation", config: { databaseId: "db1", role: "parent" }, position: 3 },
  { id: "p_children", name: "Sub-items", type: "relation", config: { databaseId: "db1", role: "children" }, position: 4 },
];
/** r1 to r<count>, with the cells that `values` gives the row of a number. */
const rowsOf = (count: number, values: (n: number) => DatabaseRow["values"] = () => ({})) =>
  Array.from({ length: count }, (_, i) => {
    const time = "2026-01-01T00:00:00.000Z";
    return { id: `r${i + 1}`, title: `Idea ${i + 1}`, icon: null, cover: null, coverPosition: 50, values: values(i + 1), createdAt: time, updatedAt: time, createdBy: "u2" } as DatabaseRow;
  });
let blocks = 0;
async function draw(config: Partial<ViewConfig> = {}, { rows = rowsOf(250), columns = properties as object[], linked = false } = {}) {
  const view = { id: "v1", name: "All", type: "table", config, position: 0 } as unknown as DatabaseViewInfo;
  server.data = { id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties: columns, views: [view], rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null };
  // What a linked view asks for is kept by its block: each test has its own.
  const owner: ViewOwner | null = linked ? { pageId: "page1", blockId: `block${++blocks}` } : null;
  if (owner) Object.assign(server.data as object, { linked: { ...owner, canEditViews: true } });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DatabaseTable id="db1" owner={owner} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
  server.asked = [];
}

const all = (selector: string) => page.body.querySelectorAll(selector);
const lines = () => all("[data-row-id]");
const drawn = () => lines().length;
const lineOf = (rowId: string) => lines().find((n) => n.getAttribute("data-row-id") === rowId)!;
const cellOf = (rowId: string, col: number) => lineOf(rowId).querySelectorAll("[data-nav-col]")[col]!.querySelector("[data-nav-cell]")!;
/** The cell that has the focus: its row and its column. */
const focused = () => {
  const slot = page.activeElement.closest("[data-nav-col]");
  const line = page.activeElement.closest("[data-row-id]");
  return slot && line ? [line.getAttribute("data-row-id"), line.querySelectorAll("[data-nav-col]").indexOf(slot)] : null;
};
/** The groups drawn, by their names. */
const groups = () => all("[role='row']").flatMap((n) => KINDS.filter((k) => n.getAttribute("aria-label") === t("table.group", { name: k.name })).map((k) => k.name));
const goTo = (rowId: string, col: number) => act(async () => cellOf(rowId, col).focus());

/** Presses a key on what has the focus; `held`: down since before, with Ctrl or Cmd. */
async function press(key: string, held: { ctrlKey?: boolean; metaKey?: boolean; repeat?: boolean } = {}) {
  const on = page.activeElement;
  const e = {
    code: "",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...held,
    key,
    defaultPrevented: false,
    target: on,
    currentTarget: on,
    nativeEvent: { isComposing: false, keyCode: 0 },
    getModifierState: () => false,
    preventDefault: () => void (e.defaultPrevented = true),
    stopPropagation: () => {},
  };
  await act(async () => {
    for (let node: FakeNode | null = on; node; node = node.parentNode) {
      e.currentTarget = node;
      propsOf(node).onKeyDown?.(e);
    }
  });
  return e.defaultPrevented;
}
it("leaves nothing in the margin on paper, where it would shift the whole sheet", async () => {
  await draw({}, { rows: rowsOf(3) });
  const handles = all("[data-row-handle]");
  expect(handles).toHaveLength(3);
  for (const handle of handles) expect(handle.hasAttribute("data-print-hide")).toBe(true);
  const around = all("[role='grid']")[0]!.parentNode!.getAttribute("class")!.split(" ");
  expect(around).toEqual(expect.arrayContaining(["-ms-12", "ps-12", "print:ms-0", "print:ps-0"]));
});

const TO_LAST = [
  ["Ctrl+End", "End", { ctrlKey: true }, 2],
  ["Cmd+End", "End", { metaKey: true }, 2],
  ["Ctrl+Arrow Down", "ArrowDown", { ctrlKey: true }, 1],
] as const;

describe("the keys of a table that has not drawn all its rows", () => {
  it("lead from the last row drawn to the next one", async () => {
    await draw();
    expect(drawn()).toBe(100);
    await goTo("r100", 1);
    await press("ArrowDown");
    expect(focused()).toEqual(["r101", 1]);
    expect(drawn()).toBe(200);
  });

  it("go on to the last row while Arrow Down is held, a row with every step", async () => {
    await draw();
    await goTo("r90", 1);
    for (let n = 91; n <= 250; n++) {
      await press("ArrowDown", { repeat: true });
      expect(focused()).toEqual([`r${n}`, 1]);
    }
    expect(await press("ArrowDown", { repeat: true })).toBe(true);
    expect(focused()).toEqual(["r250", 1]);
    expect(server.asked).toEqual([]);
  });

  it.each(TO_LAST)("go to the last row of the view with %s", async (_, key, held, col) => {
    await draw();
    await goTo("r3", 1);
    await press(key, held);
    expect(focused()).toEqual(["r250", col]);
    expect(drawn()).toBe(250);
    await press("ArrowUp");
    expect(focused()).toEqual(["r249", col]);
  });

  it("draw no more than they need", async () => {
    await draw();
    await goTo("r99", 1);
    for (const [key, held] of [["ArrowDown", {}], ["ArrowRight", {}], ["End", {}], ["Home", {}], ["ArrowUp", {}], ["ArrowUp", { ctrlKey: true }], ["Home", { ctrlKey: true }]] as const) await press(key, held);
    expect(focused()).toEqual(["r1", 0]);
    expect(drawn()).toBe(100);
  });

  it("lead from one group to the next, past a collapsed one", async () => {
    // The first group fills the first hundred rows to the last one.
    const rows = rowsOf(250, (n) => ({ p_kind: n <= 100 ? "a" : n <= 130 ? "b" : "c" }));
    await draw({ groupBy: "p_kind", collapsedGroups: ["b"] }, { rows });
    await goTo("r100", 1);
    await press("ArrowDown");
    expect(focused()).toEqual(["r131", 1]);
    await press("End", { ctrlKey: true });
    expect(focused()).toEqual(["r250", 2]);
  });

  it("go through the sub-items of a tree as it shows them", async () => {
    // The last row is a sub-item of the first.
    const links: Record<number, DatabaseRow["values"]> = { 1: { p_children: ["r250"] }, 250: { p_parent: ["r1"] } };
    const rows = rowsOf(250, (n) => links[n] ?? {});
    await draw({}, { rows, columns: [...properties, ...SUB_ITEMS] });
    await goTo("r99", 1);
    await press("ArrowDown");
    expect(focused()).toEqual(["r100", 1]);
    await press("ArrowDown", { ctrlKey: true });
    expect(focused()).toEqual(["r249", 1]);
  });

  it("are not the only way past a group that fills the first hundred rows: the next one is there, with \"Show more\"", async () => {
    const rows = rowsOf(250, (n) => ({ p_kind: n <= 100 ? "a" : n <= 130 ? "b" : "c" }));
    await draw({ groupBy: "p_kind", collapsedGroups: ["b"] }, { rows });
    expect(drawn()).toBe(100);
    expect(groups()).toEqual(["a", "b", "c"]);
    const more = all("[data-show-more]");
    expect(more.map((n) => n.textContent)).toEqual([t("view.showMore", { count: 120 })]);
    await act(async () => click(more[0]));
    expect(drawn()).toBe(200);
    expect(lineOf("r131")).toBeDefined();
    await act(async () => click(all("[data-show-more]")[0]));
    expect(drawn()).toBe(220);
    expect(all("[data-show-more]")).toHaveLength(0);
  });
});

describe.each([
  ["a linked view", true],
  ["the database itself", false],
])("the keys of a view that limits its rows (%s)", (_, linked) => {
  it("end at the last row shown and ask the server for nothing; Tab leads to the button that brings more", async () => {
    await draw({ rowLimit: 10 }, { linked });
    expect(drawn()).toBe(10);
    await goTo("r10", 1);
    expect(await press("ArrowDown")).toBe(true);
    expect(focused()).toEqual(["r10", 1]);
    for (const [, key, held, col] of TO_LAST) {
      await goTo("r3", 1);
      await press(key, held);
      expect(focused()).toEqual(["r10", col]);
    }
    await settled();
    expect(drawn()).toBe(10);
    expect(server.asked).toEqual([]);

    // What Tab stops at, in the order of the page.
    const stops = all("button, input, a, [tabindex]").filter((n) => !n.isOff && n.getAttribute("tabindex") !== "-1");
    const lastInRows = stops.filter((n) => lineOf("r10").contains(n)).at(-1)!;
    const afterRows = stops[stops.indexOf(lastInRows) + 1]!;
    expect(afterRows.hasAttribute("data-show-more")).toBe(true);
    expect(afterRows.textContent).toBe(t("view.showNext", { count: 10 }));
    await act(async () => click(afterRows));
    await settled();
    expect(drawn()).toBe(20);
    await goTo("r10", 1);
    await press("ArrowDown");
    expect(focused()).toEqual(["r11", 1]);
  });

  it("find the name of the next group under one that ends exactly at the limit, and its rows with the button that brings more", async () => {
    const rows = rowsOf(30, (n) => ({ p_kind: n <= 10 ? "a" : n <= 25 ? "b" : "c" }));
    await draw({ groupBy: "p_kind", rowLimit: 10 }, { rows, linked });
    expect(drawn()).toBe(10);
    expect(groups()).toEqual(["a", "b"]);
    // One button for the whole view, and its counter.
    const more = all("[data-show-more]");
    expect(more.map((n) => n.textContent)).toEqual([t("view.showNext", { count: 10 })]);
    expect(page.body.textContent).toContain(t("view.rowsShown", { count: 10, total: 30 }));
    await act(async () => click(more[0]));
    await settled();
    expect(drawn()).toBe(20);
    expect(groups()).toEqual(["a", "b"]);
  });
});

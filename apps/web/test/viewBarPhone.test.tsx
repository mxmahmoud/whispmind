import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseViewInfo, type ViewConfig, type ViewType } from "@whispmind/shared";
import { FakeDocument, FakeNode, press } from "./fakeDom";

// A database's view bar drawn for real into a page that is just enough for React, on a phone and on a wider screen.

const { screen, doc } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  // The editor, which the row templates reach through the row preview, looks at the style of the page too.
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { screen: { phone: true }, doc: { page: null as unknown as FakeDocument } };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => screen.phone }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    if (path.startsWith("/automations")) return { routines: [], refs: { pages: {}, views: {}, people: {} }, nextCursor: null };
    if (path.endsWith("/form")) return { form: null, available: true };
    return { users: [], pages: [], results: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { ViewBar } from "../src/database/ViewBar";
// The view bar loads it when the tool is first used; loaded here already, so that no test waits for that.
import "../src/routines/DatabaseRoutines";

// The fake page looks for attributes and tags only; menus and dialogs are also found by their class.
const matches = FakeNode.prototype.matches;
FakeNode.prototype.matches = function (this: FakeNode, selector: string) {
  return selector
    .split(/,\s*/)
    .some((one) => (one.startsWith(".") ? (this.getAttribute("class") ?? "").split(" ").includes(one.slice(1)) : matches.call(this, one)));
};
/** What a popover was placed under, latest last. */
const anchored: FakeNode[] = [];
Object.assign(FakeNode.prototype, {
  getAttributeNames(this: FakeNode) {
    return [...this.attributes.keys()];
  },
  getBoundingClientRect(this: FakeNode) {
    anchored.push(this);
    return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  },
});

const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_status", name: "Status", type: "select", config: { options: [] }, position: 1 },
  { id: "p_due", name: "Due", type: "date", config: {}, position: 2 },
];

function database(over: Partial<DatabaseData> = {}): DatabaseData {
  return {
    id: "db1",
    title: "Ideas",
    role: "full",
    locked: false,
    properties,
    views: [],
    rows: [],
    templates: [],
    defaultTemplateId: null,
    ...over,
  } as unknown as DatabaseData;
}

const viewOf = (type: ViewType, config: Partial<ViewConfig> = {}) => ({ id: "v1", name: "All", type, config, position: 0 }) as unknown as DatabaseViewInfo;

const actions = { updateView: { mutate: () => {} }, refresh: async () => {} } as never;

let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  screen.phone = true;
  doc.page = new FakeDocument();
  anchored.length = 0;
  vi.stubGlobal("document", doc.page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc.page, innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: false }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));

async function draw({
  type = "table",
  config = {},
  data = database(),
  editable = true,
  rowsEditable = true,
}: { type?: ViewType; config?: Partial<ViewConfig>; data?: DatabaseData; editable?: boolean; rowsEditable?: boolean } = {}) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const view = viewOf(type, config);
  const box = doc.page.body.appendChild(doc.page.createElement("div"));
  root = createRoot(box as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ViewBar data={{ ...data, views: [view] }} view={view} onSelect={() => {}} actions={actions} editable={editable} rowsEditable={rowsEditable} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();

  const all = (selector: string) => doc.page.body.querySelectorAll(selector);
  const one = (selector: string) => all(selector)[0];
  const click = async (node: FakeNode | undefined) => {
    await act(async () => press(node));
    await settled();
  };
  const strip = () => one("[data-view-tools]")!;
  const more = () => strip().children.at(-1)!;
  return {
    strip,
    more,
    all,
    one,
    click,
    /** The words on the buttons of the strip. */
    buttons: () => strip().children.map((n) => n.textContent.trim()),
    /** The tool rows of the list behind the last button. */
    rows: () => all("[data-view-tool]"),
    kinds: () => all("[data-view-tool]").map((n) => n.getAttribute("data-view-tool")),
    row: (kind: string) => one(`[data-view-tool='${kind}']`),
    openMore: () => click(more()),
    popovers: () => all(".nt-pop"),
    dialogs: () => all("[role='dialog']"),
  };
}

const classes = (node: FakeNode | undefined) => (node?.getAttribute("class") ?? "").split(" ");
const BLUE = "text-blue-600";

describe("a database's tools on a phone", () => {
  it("keeps filter, sort and More in the strip, which never scrolls sideways", async () => {
    const bar = await draw();
    expect(bar.buttons()).toEqual([t("view.filter"), t("view.sort"), t("view.more")]);
    expect(bar.more().hasAttribute("data-view-more")).toBe(true);
    // Named by the word on it.
    expect(bar.more().hasAttribute("aria-label")).toBe(false);
    expect(classes(bar.strip())).not.toContain("overflow-x-auto");
    for (const button of bar.strip().children) expect(classes(button)).toContain("min-h-11");
  });

  it("lists the other tools first behind More, then what the list held before", async () => {
    const bar = await draw();
    await bar.openMore();
    expect(bar.kinds()).toEqual(["group", "format", "props", "templates", "automations", "form"]);
    expect(bar.rows().map((n) => n.textContent.trim())).toEqual([
      t("view.group"),
      t("format.button"),
      t("row.properties"),
      t("template.button"),
      t("routine.nav.title"),
      t("dbForm.button"),
    ]);
    for (const row of bar.rows()) expect(classes(row)).toContain("min-h-11");
    expect(bar.row("format")!.hasAttribute("data-format-button")).toBe(true);
    expect(bar.row("automations")!.hasAttribute("data-automations-button")).toBe(true);
    expect(bar.row("form")!.hasAttribute("data-database-form-button")).toBe(true);

    const list = bar.popovers()[0]!;
    const text = list.textContent;
    expect(text.indexOf(t("dbForm.button"))).toBeLessThan(text.indexOf(t("subItems.title")));
    expect(text.indexOf(t("subItems.title"))).toBeLessThan(text.indexOf(t("view.exportCsv")));
    expect(text).toContain(t("view.exportJson"));
    expect(text).toContain(t("view.importCsv"));
  });

  it("offers each view type its own tools", async () => {
    const board = await draw({ type: "board" });
    await board.openMore();
    expect(board.row("group")!.textContent.trim()).toBe(t("view.columns"));
    await act(async () => root?.unmount());
    doc.page.body.textContent = "";

    const calendar = await draw({ type: "calendar", config: { dateProperty: "p_due" } });
    await calendar.openMore();
    expect(calendar.kinds()).toEqual(["date", "format", "props", "templates", "automations", "form"]);
    expect(calendar.row("date")!.textContent.trim()).toBe("Due");
    await act(async () => root?.unmount());
    doc.page.body.textContent = "";

    const timeline = await draw({ type: "timeline" });
    await timeline.openMore();
    expect(timeline.kinds()).toEqual(["date", "props", "templates", "automations", "form"]);
  });

  it("offers the form to those who may edit the database only", async () => {
    // A linked view: the page's editor may change the views of a database they can only read.
    const bar = await draw({ data: database({ role: "viewer" }) });
    await bar.openMore();
    expect(bar.kinds()).not.toContain("form");
  });

  it.each(["automations", "form"])("opens the dialog of the %s row and closes the list", async (kind) => {
    const bar = await draw();
    await bar.openMore();
    await bar.click(bar.row(kind));
    expect(bar.popovers()).toHaveLength(0);
    expect(bar.dialogs()).toHaveLength(1);
    // The row is gone: closing the dialog gives the keyboard back to More.
    await act(async () => {
      window.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
      await new Promise((done) => setTimeout(done, 200));
    });
    expect(bar.dialogs()).toHaveLength(0);
    expect(doc.page.activeElement).toBe(bar.more());
  });

  it.each([
    ["group", "view.groupBy"],
    ["format", "format.title"],
    ["props", "view.shownProperties"],
    ["templates", "template.new"],
  ] as const)("opens the popover of the %s row at More", async (kind, words) => {
    const bar = await draw();
    await bar.openMore();
    anchored.length = 0;
    await bar.click(bar.row(kind));
    expect(bar.rows()).toHaveLength(0);
    expect(bar.popovers()).toHaveLength(1);
    expect(bar.popovers()[0]!.textContent).toContain(t(words));
    expect(anchored.at(-1)).toBe(bar.more());
  });

  it("carries counts and the colour of a tool in use over to the strip and the rows", async () => {
    const filter = { propertyId: "p_title", operator: "contains", value: "a" };
    const bar = await draw({
      config: {
        simpleFilters: [filter, filter],
        sorts: [{ propertyId: "p_title", direction: "asc" }],
        groupBy: "p_status",
        formatRules: [{}, {}, {}],
      } as unknown as Partial<ViewConfig>,
      data: database({ templates: [{ id: "tpl1", title: "Empty", icon: null }] }),
    });
    const [filterButton, sortButton] = bar.strip().children;
    expect(filterButton!.textContent.trim()).toBe(`${t("view.filter")} (2)`);
    expect(sortButton!.textContent.trim()).toBe(`${t("view.sort")} (1)`);
    expect(classes(filterButton)).toContain(BLUE);
    expect(classes(sortButton)).toContain(BLUE);

    await bar.openMore();
    expect(bar.row("format")!.textContent.trim()).toBe(`${t("format.button")} (3)`);
    for (const kind of ["group", "format", "templates"]) expect(classes(bar.row(kind))).toContain(BLUE);
    for (const kind of ["props", "automations", "form"]) expect(classes(bar.row(kind))).not.toContain(BLUE);
  });

  it("leaves a viewer's strip with the list button alone", async () => {
    const bar = await draw({ data: database({ role: "viewer" }), editable: false, rowsEditable: false });
    expect(bar.buttons()).toEqual([""]);
    expect(bar.more().getAttribute("aria-label")).toBe(t("view.exportImport"));
    expect(bar.more().hasAttribute("data-view-more")).toBe(false);
    await bar.openMore();
    expect(bar.rows()).toHaveLength(0);
    expect(bar.popovers()[0]!.textContent).toContain(t("view.exportCsv"));
  });

  it("leaves a locked database's strip with its routines and the list button", async () => {
    const bar = await draw({ data: database({ locked: true }), editable: false });
    expect(bar.buttons()).toEqual([t("routine.nav.title"), ""]);
    expect(bar.strip().children[0]!.hasAttribute("data-automations-button")).toBe(true);
    expect(bar.more().hasAttribute("data-view-more")).toBe(false);
    await bar.openMore();
    expect(bar.rows()).toHaveLength(0);
  });
});

describe("a database's tools on a wider screen", () => {
  beforeEach(() => {
    screen.phone = false;
  });

  it("keeps every tool in the strip and none in the list", async () => {
    const bar = await draw();
    expect(bar.buttons()).toEqual([
      t("view.filter"),
      t("view.sort"),
      t("view.group"),
      t("format.button"),
      t("row.properties"),
      t("template.button"),
      t("routine.nav.title"),
      t("dbForm.button"),
      "",
    ]);
    expect(bar.more().getAttribute("aria-label")).toBe(t("view.exportImport"));
    expect(bar.more().hasAttribute("data-view-more")).toBe(false);
    expect(classes(bar.strip())).toContain("overflow-x-auto");
    for (const button of bar.strip().children) expect(classes(button)).not.toContain("min-h-11");
    expect(bar.one("[data-format-button]")).toBeDefined();
    expect(bar.one("[data-automations-button]")).toBeDefined();
    expect(bar.one("[data-database-form-button]")).toBeDefined();

    await bar.openMore();
    expect(bar.rows()).toHaveLength(0);
    expect(bar.popovers()[0]!.textContent).toContain(t("view.exportCsv"));
  });

  it("opens a tool's popover at its own button", async () => {
    const bar = await draw();
    const button = bar.strip().children[4]!;
    anchored.length = 0;
    await bar.click(button);
    expect(bar.popovers()[0]!.textContent).toContain(t("view.shownProperties"));
    expect(anchored.at(-1)).toBe(button);
  });
});

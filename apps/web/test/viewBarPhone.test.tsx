import { act, useState, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseViewInfo, type ViewConfig, type ViewType } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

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
  scrollIntoView() {},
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

/** The bar with its search box, whose words are held outside it, as a database holds them. */
function Searched({ search = "", onSearch, ...bar }: ComponentProps<typeof ViewBar>) {
  const [words, setWords] = useState(search);
  return (
    <ViewBar
      {...bar}
      search={words}
      onSearch={(query) => {
        onSearch?.(query);
        setWords(query);
      }}
    />
  );
}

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

async function draw({
  type = "table",
  config = {},
  data = database(),
  editable = true,
  rowsEditable = true,
  search,
  onSearch,
  actions: given = actions,
}: {
  type?: ViewType;
  config?: Partial<ViewConfig>;
  data?: DatabaseData;
  editable?: boolean;
  rowsEditable?: boolean;
  search?: string;
  /** Draws the bar with its search box. */
  onSearch?: (query: string) => void;
  actions?: ComponentProps<typeof ViewBar>["actions"] | null;
} = {}) {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const view = viewOf(type, config);
  const Bar = onSearch ? Searched : ViewBar;
  const box = doc.page.body.appendChild(doc.page.createElement("div"));
  root = createRoot(box as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Bar
            data={{ ...data, views: given ? [view] : [view, { ...view, id: "v2" }] }}
            view={view}
            onSelect={() => {}}
            actions={given ?? undefined}
            editable={editable}
            rowsEditable={rowsEditable}
            search={search}
            onSearch={onSearch}
          />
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
  const field = () => one("[data-view-search]")?.querySelectorAll("input")[0];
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
    magnifier: () => one("[data-view-search-button]"),
    box: () => one("[data-view-search]"),
    field,
    cross: () => one("[data-view-search-clear]"),
    type: (value: string) => act(async () => propsOf(field()).onChange({ target: { value } })),
    /** What the field does when the focus comes (onFocus) or goes (onBlur). */
    feel: (what: "onFocus" | "onBlur") => act(async () => propsOf(field())[what]({ currentTarget: field() })),
    /** Presses a key in the field; tells what became of it. */
    key: async (key: string, native: { isComposing: boolean; keyCode: number } = { isComposing: false, keyCode: 0 }) => {
      const at = field()!;
      const event = { key, nativeEvent: native, currentTarget: at, target: at, preventDefault: vi.fn(), stopPropagation: vi.fn() };
      await act(async () => propsOf(at).onKeyDown(event));
      return { prevented: event.preventDefault.mock.calls.length > 0, stopped: event.stopPropagation.mock.calls.length > 0 };
    },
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

/** The mouse button goes down or up somewhere on the page (a finger's tap does both). */
const mouse = (what: "mousedown" | "mouseup") => act(async () => void window.dispatchEvent(new Event(what)));

/** A page whose box can be brought to the top, a field that can lose the focus, and the part of the screen in sight. */
function phoneScreen() {
  const toTop = vi.fn();
  const left = vi.fn();
  const inSight = new EventTarget();
  Object.assign(window, { visualViewport: inSight });
  Object.assign(FakeNode.prototype, {
    scrollIntoView(this: FakeNode, options: unknown) {
      toTop(this, options);
    },
    blur(this: FakeNode) {
      left(this);
    },
  });
  return { toTop, left, keyboardComes: () => act(async () => void inSight.dispatchEvent(new Event("resize"))) };
}

describe("the line with the filters of a view", () => {
  const filter = { propertyId: "p_title", operator: "contains", value: "a" };
  const config = { simpleFilters: [filter] } as unknown as Partial<ViewConfig>;
  const KEY = "whispmind-hidden-filter-bars";
  let kept: Map<string, string>;
  beforeEach(() => {
    kept = new Map();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  const line = (bar: Awaited<ReturnType<typeof draw>>) => bar.all("[role='toolbar']").length;
  const button = (bar: Awaited<ReturnType<typeof draw>>) => bar.strip().children.find((n) => n.textContent.includes(t("view.filter")))!;
  const again = async (of: Parameters<typeof draw>[0]) => {
    await act(async () => root?.unmount());
    return draw(of);
  };

  it("goes with a press on Filter and comes back with another, and is remembered for the view", async () => {
    let bar = await draw({ config });
    expect([line(bar), button(bar).getAttribute("aria-expanded"), button(bar).getAttribute("title")]).toEqual([1, "true", t("view.barHide")]);
    await bar.click(button(bar));
    expect(bar.popovers()).toEqual([]);
    expect([line(bar), button(bar).getAttribute("aria-expanded"), button(bar).getAttribute("title")]).toEqual([0, "false", t("view.barShow")]);
    // The filters still apply, and the button says so.
    expect([button(bar).textContent.trim(), classes(button(bar)).includes(BLUE)]).toEqual([`${t("view.filter")} (1)`, true]);
    bar = await again({ config });
    expect(line(bar)).toBe(0);
    await bar.click(button(bar));
    expect([line(bar), kept.get(KEY)]).toEqual([1, "[]"]);
  });

  it("stays for who has no such button", async () => {
    kept.set(KEY, JSON.stringify(["v1"]));
    expect(line(await draw({ config, editable: false }))).toBe(1);
  });

  it("opens the list of columns while there is no filter, and shows one that is added", async () => {
    kept.set(KEY, JSON.stringify(["v0", "v1"]));
    const bar = await draw();
    expect(button(bar).getAttribute("aria-expanded")).toBeNull();
    await bar.click(button(bar));
    expect(bar.popovers()).toHaveLength(1);
    await bar.click(bar.popovers()[0]!.querySelectorAll("button").find((n) => n.textContent.includes("Name")));
    expect(kept.get(KEY)).toBe(JSON.stringify(["v0"]));
  });

  it("keeps the last 500 views, and takes what it can't read for none", async () => {
    kept.set(KEY, JSON.stringify(Array.from({ length: 500 }, (_, i) => `x${i}`)));
    let bar = await draw({ config });
    await bar.click(button(bar));
    const stored = JSON.parse(kept.get(KEY)!) as string[];
    expect([stored.length, stored[0], stored.at(-1)]).toEqual([500, "x1", "v1"]);
    for (const broken of ["{", "7", '[7,null]']) {
      kept.set(KEY, broken);
      bar = await again({ config });
      expect(line(bar)).toBe(1);
    }
  });

  it("works where nothing can be stored", async () => {
    const refuse = () => {
      throw new Error("refused");
    };
    vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
    const bar = await draw({ config });
    await bar.click(button(bar));
    expect(line(bar)).toBe(0);
    await bar.click(button(bar));
    expect(line(bar)).toBe(1);
  });
});

describe("the search box of a view on a phone", () => {
  it("puts the magnifier first in the strip, 44 px, and keeps Filter, Sort and More", async () => {
    const bar = await draw({ onSearch: () => {} });
    expect(bar.buttons()).toEqual(["", t("view.filter"), t("view.sort"), t("view.more")]);
    const first = bar.strip().children[0]!;
    expect(first.hasAttribute("data-view-search-button")).toBe(true);
    expect(first.getAttribute("aria-label")).toBe(t("view.search"));
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(classes(first)).toEqual(expect.arrayContaining(["min-h-11", "min-w-11"]));
    expect(classes(bar.strip())).not.toContain("overflow-x-auto");
    for (const button of bar.strip().children) expect(classes(button)).toContain("min-h-11");
    expect(bar.box()).toBeUndefined();
  });

  it("opens the field in a row of its own, outside the strip, with the focus in it", async () => {
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    expect(bar.strip().children).toHaveLength(4);
    expect(bar.strip().contains(bar.box()!)).toBe(false);
    expect(classes(bar.box())).toContain("w-full");
    expect(bar.box()!.getAttribute("role")).toBe("search");
    expect(doc.page.activeElement).toBe(bar.field());
    expect(classes(bar.field())).toContain("min-h-11");
    expect(classes(bar.cross())).toEqual(expect.arrayContaining(["min-h-11", "min-w-11"]));
    expect(bar.magnifier()!.getAttribute("aria-expanded")).toBe("true");
    expect(classes(bar.magnifier())).toContain(BLUE);
  });

  it("puts the focus in the field again when the magnifier is pressed while the box is open", async () => {
    const bar = await draw({ onSearch: () => {}, search: "plan" });
    expect(propsOf(bar.field()).value).toBe("plan");
    bar.more().focus();
    await bar.click(bar.magnifier());
    expect(doc.page.activeElement).toBe(bar.field());
  });

  it("calls onSearch with what is typed", async () => {
    const onSearch = vi.fn();
    const bar = await draw({ onSearch });
    await bar.click(bar.magnifier());
    await bar.type("Garden ");
    expect(onSearch.mock.calls).toEqual([["Garden "]]);
  });

  it("Escape empties, closes, is not passed on, and gives the focus back to the magnifier", async () => {
    const onSearch = vi.fn();
    const bar = await draw({ onSearch });
    await bar.click(bar.magnifier());
    await bar.type("plan");
    expect(await bar.key("Escape")).toEqual({ prevented: true, stopped: true });
    expect(onSearch).toHaveBeenLastCalledWith("");
    expect(bar.box()).toBeUndefined();
    expect(doc.page.activeElement).toBe(bar.magnifier());
  });

  it("leaves Escape and Enter to an input method that is composing", async () => {
    const { left } = phoneScreen();
    const onSearch = vi.fn();
    const bar = await draw({ onSearch });
    await bar.click(bar.magnifier());
    await bar.type("にわ");
    for (const native of [{ isComposing: true, keyCode: 0 }, { isComposing: false, keyCode: 229 }])
      for (const key of ["Escape", "Enter"]) expect(await bar.key(key, native)).toEqual({ prevented: false, stopped: false });
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(left).not.toHaveBeenCalled();
    expect(bar.box()).toBeDefined();
  });

  it("the cross empties and closes", async () => {
    const onSearch = vi.fn();
    const bar = await draw({ onSearch, search: "plan" });
    expect(bar.cross()!.getAttribute("aria-label")).toBe(t("view.searchClear"));
    await bar.click(bar.cross());
    expect(onSearch.mock.calls).toEqual([[""]]);
    expect(bar.box()).toBeUndefined();
    expect(doc.page.activeElement).toBe(bar.magnifier());
  });

  it("brings the whole bar back in sight when it closes, below the app's own bar", async () => {
    const { toTop } = phoneScreen();
    const bar = await draw({ onSearch: () => {}, search: "plan" });
    await bar.click(bar.cross());
    const whole = bar.strip().parentNode!;
    expect(whole.contains(bar.one("[role='tablist']")!)).toBe(true);
    expect(toTop.mock.calls).toEqual([[whole, { block: "nearest" }]]);
    // The page itself keeps clear of the app's bar (pageHeader.test.tsx): a distance of its own would come on top of that.
    expect(classes(whole).filter((c) => c.includes("scroll-m"))).toEqual([]);
  });

  it("stays open while it holds words, closes when left empty", async () => {
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    await bar.type("plan");
    await bar.feel("onBlur");
    expect(bar.box()).toBeDefined();
    await bar.type("");
    expect(bar.box()).toBeDefined();
    bar.more().focus();
    await bar.feel("onBlur");
    expect(bar.box()).toBeUndefined();
    // Left for another control: the focus stays there.
    expect(doc.page.activeElement).toBe(bar.more());
  });

  it("left empty by a press, closes with its release, and the click still hits what was pressed", async () => {
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    await mouse("mousedown");
    bar.more().focus();
    await bar.feel("onBlur");
    // Nothing moves between the press and the release: both hit the same button.
    expect(bar.box()).toBeDefined();
    const pressed = bar.more();
    await mouse("mouseup");
    expect(bar.box()).toBeUndefined();
    expect(bar.more()).toBe(pressed);
    await bar.click(pressed);
    expect(bar.popovers()).toHaveLength(1);
    expect(anchored.at(-1)).toBe(pressed);
    expect(doc.page.activeElement).not.toBe(bar.magnifier());
  });

  it("a press on the magnifier leaves the empty box open, with the focus in it", async () => {
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    await mouse("mousedown");
    bar.magnifier()!.focus();
    await bar.feel("onBlur");
    await mouse("mouseup");
    await bar.click(bar.magnifier());
    expect(bar.box()).toBeDefined();
    expect(doc.page.activeElement).toBe(bar.field());
    // Left with the keyboard afterwards, it closes at once.
    await bar.feel("onBlur");
    expect(bar.box()).toBeUndefined();
  });

  it("brings the box to the top when it takes the focus, and once more when the keyboard is up", async () => {
    const { toTop, keyboardComes } = phoneScreen();
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    await bar.feel("onFocus");
    expect(toTop.mock.calls).toEqual([[bar.box(), { block: "start" }]]);
    // The app's own bar stays at the top of the screen, and the page keeps clear of it.
    expect(classes(bar.box()).filter((c) => c.includes("scroll-m"))).toEqual([]);
    await keyboardComes();
    expect(toTop).toHaveBeenCalledTimes(2);
    await keyboardComes();
    expect(toTop).toHaveBeenCalledTimes(2);

    // Left before the keyboard came: nothing moves any more.
    await bar.type("plan");
    await bar.feel("onBlur");
    await bar.feel("onFocus");
    await bar.feel("onBlur");
    toTop.mockClear();
    await keyboardComes();
    expect(toTop).not.toHaveBeenCalled();
  });

  it("puts the keyboard away with its Search key and keeps the words", async () => {
    const { left } = phoneScreen();
    const onSearch = vi.fn();
    const bar = await draw({ onSearch, search: "plan" });
    expect(propsOf(bar.field()).enterKeyHint).toBe("search");
    await bar.key("Enter");
    expect(left.mock.calls).toEqual([[bar.field()]]);
    expect(onSearch).not.toHaveBeenCalled();
    expect(bar.box()).toBeDefined();
  });

  it("a viewer gets the magnifier too", async () => {
    const bar = await draw({ data: database({ role: "viewer" }), editable: false, rowsEditable: false, onSearch: () => {} });
    expect(bar.buttons()).toEqual(["", ""]);
    expect(bar.magnifier()).toBe(bar.strip().children[0]);
  });

  it("draws nothing of the search without actions", async () => {
    const bar = await draw({ actions: null, onSearch: () => {}, search: "plan", editable: false, rowsEditable: false });
    expect(bar.all("[role='tab']")).toHaveLength(2);
    expect(bar.magnifier()).toBeUndefined();
    expect(bar.box()).toBeUndefined();
  });

  it("drawn with words in it, as on the way back to a page, leaves the cursor alone and stays open when emptied by hand", async () => {
    const bar = await draw({ onSearch: () => {}, search: "plan" });
    // With the cursor in it the box would go to the top of the screen, away from the place the page was left at.
    expect(doc.page.activeElement === doc.page.body).toBe(true);
    await bar.type("");
    expect(bar.box()).toBeDefined();
    await bar.feel("onBlur");
    expect(bar.box()).toBeUndefined();
  });
});

describe("the search box of a view on a wider screen", () => {
  beforeEach(() => {
    screen.phone = false;
  });

  it("puts the field in the strip in place of the magnifier, without phone sizes", async () => {
    const bar = await draw({ onSearch: () => {} });
    expect(bar.strip().children[0]).toBe(bar.magnifier());
    expect(classes(bar.magnifier())).not.toContain("min-h-11");
    await bar.click(bar.magnifier());
    expect(bar.magnifier()).toBeUndefined();
    expect(bar.strip().children[0]).toBe(bar.box());
    expect(bar.strip().children).toHaveLength(10);
    expect(doc.page.activeElement).toBe(bar.field());
    expect(classes(bar.field())).not.toContain("min-h-11");
    // The cross comes with the first letter.
    expect(bar.cross()).toBeUndefined();
    await bar.type("plan");
    expect(classes(bar.cross())).not.toContain("min-h-11");
  });

  it("Escape and the cross give the focus to the magnifier, drawn again", async () => {
    const bar = await draw({ onSearch: () => {} });
    for (const close of [() => bar.key("Escape"), () => bar.click(bar.cross())]) {
      await bar.click(bar.magnifier());
      await bar.type("plan");
      await close();
      expect(bar.box()).toBeUndefined();
      expect(bar.magnifier()).toBeDefined();
      expect(doc.page.activeElement).toBe(bar.magnifier());
    }
  });

  it("left empty, keeps its place in the strip until the press that left it is over", async () => {
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    await mouse("mousedown");
    await bar.feel("onBlur");
    expect(bar.strip().children[0]).toBe(bar.box());
    await mouse("mouseup");
    expect(bar.strip().children[0]).toBe(bar.magnifier());
    // Left with the keyboard, it closes at once.
    await bar.click(bar.magnifier());
    await bar.feel("onBlur");
    expect(bar.box()).toBeUndefined();
  });

  it("does not close at the release of a press that gave the field the focus again", async () => {
    const bar = await draw({ onSearch: () => {} });
    await bar.click(bar.magnifier());
    await mouse("mousedown");
    await bar.feel("onBlur");
    await bar.feel("onFocus");
    await mouse("mouseup");
    expect(bar.box()).toBeDefined();
  });

  it("scrolls nothing and leaves Enter alone", async () => {
    const { toTop, left } = phoneScreen();
    const bar = await draw({ onSearch: () => {}, search: "plan" });
    await bar.feel("onFocus");
    await bar.key("Enter");
    await bar.key("Escape");
    expect(toTop).not.toHaveBeenCalled();
    expect(left).not.toHaveBeenCalled();
  });
});

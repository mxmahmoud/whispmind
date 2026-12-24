import { act, StrictMode, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseData, DatabaseRow, DatabaseViewInfo, FormatRule, ViewColumn, ViewConfig } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";

// A table's columns moved by their headers: with a mouse or a pen the column follows the pointer, a finger keeps the
// browser's own drag. What is shown and saved on the way, and what is shown when the save fails.

const { screen, server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    /** Whether the system asks to reduce motion: a dropped column is then in its place at once. */
    screen: { still: true },
    server: {
      /** The settings of the view, as the server has them. */
      config: {} as object,
      sent: [] as unknown[],
      alerts: [] as string[],
      /** What a save waits for, and what it ends with. */
      save: null as null | (() => Promise<unknown>),
      /** The same of a read of the database. */
      read: null as null | (() => Promise<unknown>),
    },
  };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
// A menu is drawn in its place, without measuring the page.
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  Popover: ({ children }: { children: ReactNode }) => <div className="nt-pop">{children}</div>,
}));
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void server.alerts.push(message) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: unknown } = {}) => {
    if (init.method !== "PATCH" || path !== "/databases/db1/views/v1") return {};
    server.sent.push(init.body);
    await server.save?.();
    server.config = { ...server.config, ...(init.body as { configPatch: object }).configPatch };
    return {};
  },
  apiIfChanged: async () => {
    await server.read?.();
    return { data: { database: structuredClone(databaseOf(server.config as ViewConfig)) }, etag: null, nativeGeneration: 0 };
  },
}));

import { ApiError } from "../src/lib/api";
import { dbKey, useDatabase, useDatabaseActions } from "../src/database/hooks";
import { RowFormatProvider } from "../src/database/formatting";
import { TableView } from "../src/database/DatabaseTable";

const properties = [
  { id: "t", name: "Title", type: "title", config: {}, position: 0 },
  { id: "a", name: "A", type: "text", config: {}, position: 1 },
  { id: "h", name: "H", type: "text", config: {}, position: 2 },
  { id: "b", name: "B", type: "text", config: {}, position: 3 },
];
const COLUMNS: ViewColumn[] = [{ propertyId: "t" }, { propertyId: "a" }, { propertyId: "h", hidden: true }, { propertyId: "b" }];
/** The database with one view, whose column H is hidden. The title is 260 wide, the others 180. */
const databaseOf = (config: ViewConfig, over: object = {}, rows: DatabaseRow[] = []) =>
  ({
    id: "db1",
    title: "Ideas",
    role: "editor",
    locked: false,
    properties,
    views: [{ id: "v1", name: "All", type: "table", position: 0, config }],
    rows,
    people: {},
    related: {},
    rollupTargets: {},
    ...over,
  }) as unknown as DatabaseData;

/** The window as a browser has it for a field that loses the focus: only what listens while capturing hears of it. */
class FakeWindow extends EventTarget {
  innerWidth = 1280;
  innerHeight = 800;
  capturing = new Set<string>();
  constructor(public document: FakeDocument) {
    super();
  }
  override addEventListener(type: string, fn: any, options?: any) {
    if (options === true || options?.capture) this.capturing.add(type);
    super.addEventListener(type, fn, options);
  }
  matchMedia = () => ({ matches: screen.still, addEventListener: () => {}, removeEventListener: () => {} });
  getSelection = () => ({ removeAllRanges: () => {} });
  passes(type: string) {
    if (this.capturing.has(type)) this.dispatchEvent(new Event(type));
  }
}

let doc: FakeDocument;
let win: FakeWindow;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
/** What waits for the next frame. */
let frames: (() => void)[] = [];
/** The classes of the page's body. */
let bodyClasses: Set<string>;

beforeEach(() => {
  doc = new FakeDocument();
  win = new FakeWindow(doc);
  frames = [];
  bodyClasses = new Set();
  // As the app sets it up (main.tsx): a request that fails is not repeated.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" }, mutations: { networkMode: "always" } } });
  Object.assign(screen, { still: true });
  Object.assign(server, { config: { columns: COLUMNS }, save: null, read: null });
  server.sent.length = 0;
  server.alerts.length = 0;
  Object.assign(doc.body, { classList: { add: (name: string) => bodyClasses.add(name), remove: (name: string) => bodyClasses.delete(name) } });
  Object.assign(FakeNode.prototype, {
    type: "text",
    blur(this: FakeNode) {
      if (doc.activeElement !== this) return;
      doc.activeElement = doc.body;
      win.passes("blur");
      propsOf(this).onBlur?.({ target: this, currentTarget: this });
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => frames.push(fn));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => (frames[id - 1] = () => {}));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  for (const added of ["type", "blur"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

const settled = (ms = 10) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));

/** The grid's own style and the scrolled part around it, as far as a moved column needs them. */
let grid: FakeNode;
let scroller: FakeNode & { scrollLeft: number };
let vars: Record<string, string>;
async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  // As the app draws it: every effect is undone and done again once.
  await act(async () =>
    root!.render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <MemoryRouter>{node}</MemoryRouter>
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
  await settled();
  grid = doc.body.querySelector("[role='grid']")!;
  vars = {};
  Object.assign(grid.style, { setProperty: (name: string, value: string) => (vars[name] = value), removeProperty: (name: string) => delete vars[name] });
  // 400 pixels of a table that is wider.
  scroller = Object.assign(grid.parentNode!, { scrollLeft: 0, getBoundingClientRect: () => ({ left: 0, right: 400 }) });
}

const updateView = { mutate: vi.fn(), mutateAsync: vi.fn() };
const updateCell = { mutate: vi.fn() };
beforeEach(() => {
  updateView.mutate.mockReset();
  updateView.mutateAsync.mockReset().mockResolvedValue({});
  updateCell.mutate.mockReset();
});
/** A table whose data stays as it is, whatever is saved. */
async function table({ over = {}, config = {}, rows = [], writes = true }: { over?: object; config?: object; rows?: DatabaseRow[]; writes?: boolean } = {}) {
  const data = databaseOf({ columns: COLUMNS, ...config } as ViewConfig, over, rows);
  const view = data.views[0] as DatabaseViewInfo;
  await draw(
    <RowFormatProvider rows={rows} view={view} ctx={data}>
      <TableView data={data} actions={writes ? ({ updateView, updateCell } as never) : undefined} view={view} ctx={data} rows={rows} rowHref={(r) => `/page/${r.id}`} />
    </RowFormatProvider>,
  );
}

const headers = () => doc.body.querySelectorAll("[role='columnheader']");
const header = (name: string) => headers().find((h) => h.textContent === name)!;
/** The names of the columns, as they stand. */
const shown = () => headers().map((h) => h.textContent).join(" ");
const classOf = (node: FakeNode | undefined) => (node?.getAttribute("class") ?? "").split(" ");
const lifted = () => headers().filter((h) => classOf(h).includes("nt-col-lifted")).map((h) => h.textContent);

/** What a handler did with an event. */
const event = (over: object = {}) => {
  const e = { prevented: false, stopped: false, preventDefault: () => void (e.prevented = true), stopPropagation: () => void (e.stopped = true), ...over };
  return e;
};
/** Presses on a column's header at 500. A finger's press comes without the mouse's: a browser sends that after a tap only. */
async function press(name: string, { pointerType = "mouse", pointerId = 1, button = 0 }: { pointerType?: string; pointerId?: number; button?: number } = {}) {
  const e = event({ clientX: 500, pointerType, pointerId, button });
  const node = header(name);
  await act(async () => {
    propsOf(node).onPointerDownCapture(e);
    propsOf(node).onPointerDown(e);
    if (pointerType !== "touch") propsOf(node).onMouseDown(event());
  });
}
const send = (type: string, over: object = {}) => act(async () => void win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, buttons: 1, ...over })));
/** The pointer goes that far from where it pressed. */
const move = (dx: number, over: object = {}) => send("pointermove", { clientX: 500 + dx, ...over });
const release = (dx = 0) => send("pointerup", { clientX: 500 + dx, buttons: 0 });
/** Moves a column by its header, from press to release. */
async function drag(name: string, dx: number) {
  await press(name);
  await move(dx);
  await release(dx);
}
const ids = (columns: ViewColumn[] | undefined) => columns?.map((c) => c.propertyId).join(" ");
/** The columns of each save asked for, as the ids in their order. */
const saves = () => updateView.mutateAsync.mock.calls.map(([change]) => ids(change.config.columns));

describe("a column moved with a mouse or a pen", () => {
  it.each(["mouse", "pen"])("is saved in its new place: a press, a move and a release (%s)", async (pointerType) => {
    await table();
    expect(shown()).toBe("Title A B");
    await press("A", { pointerType });
    await move(120);
    expect(lifted()).toEqual(["A"]);
    expect(vars["--nt-col-dx"]).toBe("120px");
    // B makes room; nothing is saved yet.
    expect((header("B").style as Record<string, unknown>).transform).toBe("translateX(-180px)");
    expect(bodyClasses.has("nt-dragging-column")).toBe(true);
    expect(saves()).toEqual([]);
    await release(120);
    expect(shown()).toBe("Title B A");
    expect(lifted()).toEqual([]);
    expect(vars).toEqual({});
    expect(bodyClasses.size).toBe(0);
    // Only the columns are sent, and H is still beside its neighbour.
    expect(updateView.mutateAsync.mock.calls).toEqual([[{ viewId: "v1", config: { columns: expect.any(Array) } }]]);
    expect(saves()).toEqual(["t h b a"]);
    expect(updateView.mutateAsync.mock.calls[0]![0].config.columns[1]).toEqual({ propertyId: "h", hidden: true, width: undefined });
  });

  it("can go right after the title, and never before it", async () => {
    await table();
    await press("B");
    await move(-3000);
    expect(vars["--nt-col-dx"]).toBe("-440px");
    expect((header("Title").style as Record<string, unknown>).transform).toBeFalsy();
    await release(-3000);
    expect(shown()).toBe("Title B A");
    expect(saves()).toEqual(["t b a h"]);
  });

  it("saves nothing when it is released where it was, or never lifted", async () => {
    await table();
    await drag("A", 20);
    await drag("A", 3);
    expect(shown()).toBe("Title A B");
    expect(updateView.mutateAsync).not.toHaveBeenCalled();
  });

  it("lifts with its cells and its calculation, and a coloured cell keeps what colours it", async () => {
    const rows = [{ id: "r1", title: "First", icon: null, values: { a: "Garden", b: "House" } }] as unknown as DatabaseRow[];
    const rule: FormatRule = { id: "f1", condition: { propertyId: "a", operator: "is", value: "Garden" }, target: { cell: "a" }, style: { background: "red" } };
    await table({ rows, config: { formatRules: [rule], calculations: { a: "count_all" } } });
    const slots = () => doc.body.querySelectorAll("[data-nav-col]");
    const calcs = () => doc.body.querySelectorAll("[role='row']").at(-1)!.querySelectorAll("button");
    const coloured = slots().map((s) => s.getAttribute("data-fmt-bg"));
    await press("A");
    await move(120);
    for (const part of [slots(), calcs()]) expect(part.map((p) => classOf(p).filter((c) => c.startsWith("nt-col")))).toEqual([["nt-col-shift"], ["nt-col-lifted"], ["nt-col-shift"]]);
    expect(slots().map((s) => s.getAttribute("data-fmt-bg"))).toEqual(coloured);
    expect(coloured).toEqual([null, "red", null]);
    await release(120);
    expect(slots().map((s) => s.getAttribute("data-fmt-bg"))).toEqual([null, null, "red"]);
    expect(slots().flatMap((s) => classOf(s).filter((c) => c.startsWith("nt-col")))).toEqual([]);
  });

  it("makes a table wider than the page scroll along near its edges", async () => {
    await table();
    await press("A");
    const frame = () => act(async () => frames.splice(0).forEach((fn) => fn()));
    // Away from the edges it stays.
    await move(-300);
    await frame();
    expect(scroller.scrollLeft).toBe(0);
    // 40 pixels into the 48 beside the right edge.
    await move(-108);
    await frame();
    expect(scroller.scrollLeft).toBe(10);
    // The column goes along with what is under the pointer.
    expect(vars["--nt-col-dx"]).toBe("-98px");
    await move(-490);
    await frame();
    expect(scroller.scrollLeft).toBe(0);
    await release(-490);
    await frame();
    expect(frames).toHaveLength(0);
  });

  it("is put back by Escape, by a cancelled pointer and by the window losing the focus, and nothing is saved", async () => {
    await table();
    for (const [type, over] of [
      ["keydown", { key: "Escape" }],
      ["pointercancel", {}],
      ["blur", {}],
    ] as const) {
      await press("A");
      await move(120);
      expect(lifted(), type).toEqual(["A"]);
      await send(type, over);
      expect(lifted(), type).toEqual([]);
      expect(bodyClasses.size).toBe(0);
      await release(120);
      expect(shown(), type).toBe("Title A B");
    }
    expect(updateView.mutateAsync).not.toHaveBeenCalled();
  });

  it("takes the focus out of a cell being edited, which saves, and goes on", async () => {
    const rows = [{ id: "r1", title: "First", icon: null, values: { a: "Garden", b: "House" } }] as unknown as DatabaseRow[];
    await table({ rows });
    await act(async () => propsOf(doc.body.querySelectorAll("[data-nav-cell]")[2]).onClick());
    const field = doc.body.querySelectorAll("[data-nav-col]")[2]!.querySelector("input")!;
    expect(doc.activeElement).toBe(field);
    await act(async () => propsOf(field).onChange({ target: { value: "Attic" } }));
    await press("A");
    await move(2);
    expect(updateCell.mutate).not.toHaveBeenCalled();
    await move(120);
    expect(updateCell.mutate.mock.calls).toEqual([[{ rowId: "r1", propId: "b", value: "Attic" }]]);
    expect(doc.activeElement).toBe(doc.body);
    expect(lifted()).toEqual(["A"]);
    await release(120);
    expect(saves()).toEqual(["t h b a"]);
  });

  it("leaves the focus alone elsewhere on the page", async () => {
    await table();
    const other = doc.body.appendChild(doc.createElement("input"));
    other.focus();
    await drag("A", 120);
    expect(doc.activeElement).toBe(other);
  });
});

describe("one column at a time", () => {
  it("a press while a column glides starts nothing", async () => {
    screen.still = false;
    await table();
    await press("A");
    await move(120);
    // Nor does one while it is lifted, of another pointer.
    await press("B", { pointerId: 2 });
    await move(-60, { pointerId: 2 });
    expect(lifted()).toEqual(["A"]);
    await release(120);
    // It glides to its place; the order changes once it is there.
    expect(classOf(header("A"))).toContain("nt-col-settling");
    expect(vars["--nt-col-dx"]).toBe("180px");
    expect(saves()).toEqual([]);
    await press("B");
    await move(-120);
    expect(lifted()).toEqual(["A"]);
    await release(-120);
    await settled(250);
    expect(shown()).toBe("Title B A");
    expect(lifted()).toEqual([]);
    expect(vars).toEqual({});
    expect(saves()).toEqual(["t h b a"]);
    // The next one moves again.
    await drag("A", -120);
    await settled(250);
    expect(saves()).toEqual(["t h b a", "t h a b"]);
  });

  it("unmounting during a move saves nothing", async () => {
    screen.still = false;
    for (const released of [false, true]) {
      await table();
      await press("A");
      await move(120);
      if (released) await release(120);
      await act(async () => root!.unmount());
      root = null;
      expect(bodyClasses.size).toBe(0);
      await release(120);
      await settled(250);
      expect(updateView.mutateAsync).not.toHaveBeenCalled();
    }
  });
});

describe("a new order on its way to the server", () => {
  /** A save that ends, or fails, when it is told to. */
  const later = () => {
    let end!: () => void;
    let fail!: (error: Error) => void;
    const promise = new Promise<void>((resolve, reject) => ((end = resolve), (fail = reject)));
    return { promise, end: () => act(async () => end()), fail: () => act(async () => fail(new Error("Locked."))) };
  };

  it("a refused save puts the old order back", async () => {
    await table();
    const save = later();
    updateView.mutateAsync.mockReturnValueOnce(save.promise);
    await drag("A", 120);
    expect(shown()).toBe("Title B A");
    await save.fail();
    expect(shown()).toBe("Title A B");
  });

  it("a second move before the first is answered starts from the order shown", async () => {
    await table({ config: { columns: [{ propertyId: "t" }, { propertyId: "a" }, { propertyId: "h" }, { propertyId: "b" }] } });
    expect(shown()).toBe("Title A H B");
    const first = later();
    const second = later();
    updateView.mutateAsync.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await drag("A", 120);
    await drag("B", -120);
    expect(shown()).toBe("Title H B A");
    // From "t h a b", not from "t a h b".
    expect(saves()).toEqual(["t h a b", "t h b a"]);
    // The first one's failure takes nothing from the second.
    await first.fail();
    expect(shown()).toBe("Title H B A");
    await second.fail();
    expect(shown()).toBe("Title A H B");
  });

  it("another change of the columns made meanwhile holds the order shown", async () => {
    await table();
    updateView.mutateAsync.mockReturnValueOnce(later().promise);
    await drag("A", 120);
    // Here a resize: like hiding a column, it saves the whole list.
    const grip = header("B").children.at(-1)!;
    await act(async () => propsOf(grip).onPointerDown(event({ clientX: 100 })));
    await send("pointermove", { clientX: 140 });
    await send("pointerup", { clientX: 140 });
    const { config } = updateView.mutate.mock.calls[0]![0];
    expect(ids(config.columns)).toBe("t h b a");
    expect(config.columns[2]).toEqual({ propertyId: "b", width: 220 });
  });
});

describe("the browser's own drag of a header", () => {
  it("a touch press lifts nothing; the browser's drag still moves the column", async () => {
    await table();
    await press("A", { pointerType: "touch" });
    await move(120);
    expect(lifted()).toEqual([]);
    await release(120);
    expect(updateView.mutateAsync).not.toHaveBeenCalled();
    expect(propsOf(header("B")).draggable).toBe(true);
    const start = event();
    await act(async () => propsOf(header("B")).onDragStart(start));
    const over = event();
    await act(async () => propsOf(header("A")).onDragOver(over));
    expect(over.prevented).toBe(true);
    await act(async () => {
      propsOf(header("A")).onDrop(event());
      propsOf(header("B")).onDragEnd(event());
    });
    expect(updateView.mutate.mock.calls.map(([change]) => ids(change.config.columns))).toEqual(["t b a h"]);
  });

  it("is not started by a mouse press on a header, but still by a touch", async () => {
    await table();
    for (const [name, pointerType, prevented] of [
      ["A", "mouse", true],
      ["A", "pen", true],
      ["A", "touch", false],
      ["Title", "mouse", false],
    ] as const) {
      const node = header(name);
      const down = event();
      await act(async () => {
        propsOf(node).onPointerDownCapture(event({ pointerType }));
        propsOf(node).onMouseDown(down);
      });
      expect(down.prevented, `${name}, ${pointerType}`).toBe(prevented);
    }
  });

  it("never reaches the block around the table", async () => {
    for (const over of [{}, { locked: true }, { linked: { pageId: "p1", blockId: "b1", canEditViews: false } }]) {
      await table({ over });
      const start = event();
      await act(async () => propsOf(header("A")).onDragStart(start));
      expect(start.stopped).toBe(true);
      // A cancelled drag never ends for lib/dragGuard.ts.
      expect(start.prevented).toBe(false);
      await act(async () => root!.unmount());
      root = null;
    }
  });
});

describe("moving a column is not offered", () => {
  const linked = (canEditViews: boolean) => ({ linked: { pageId: "p1", blockId: "b1", canEditViews } });
  it.each([
    ["on a locked database", { over: { locked: true } }, false],
    ["to a viewer", { over: { role: "viewer" } }, false],
    ["on a public page", { writes: false }, false],
    ["in a linked view whose page is locked", { over: linked(false) }, true],
  ])("%s", async (_, props, draggable) => {
    await table(props);
    expect(propsOf(header("A")).draggable).toBe(draggable);
    await drag("A", 120);
    // Neither with the browser's drag: no other header takes it.
    const over = event();
    await act(async () => {
      propsOf(header("B")).onDragStart(event());
      propsOf(header("A")).onDragOver(over);
      propsOf(header("A")).onDrop(event());
    });
    expect(over.prevented).toBe(false);
    expect(shown()).toBe("Title A B");
    expect(updateView.mutateAsync).not.toHaveBeenCalled();
    expect(updateView.mutate).not.toHaveBeenCalled();
  });

  it("lifts nothing there", async () => {
    await table({ over: linked(false) });
    await press("A");
    await move(120);
    expect(lifted()).toEqual([]);
  });

  it("is offered in a linked view whose page can be changed", async () => {
    await table({ over: linked(true) });
    await drag("A", 120);
    expect(saves()).toEqual(["t h b a"]);
  });

  it("for the title, or with another button of the mouse", async () => {
    await table();
    expect(propsOf(header("Title")).draggable).toBe(false);
    await press("Title");
    await move(300);
    expect(lifted()).toEqual([]);
    await release(300);
    await press("A", { button: 2 });
    await move(120);
    expect(lifted()).toEqual([]);
    expect(updateView.mutateAsync).not.toHaveBeenCalled();
  });
});

let actions: ReturnType<typeof useDatabaseActions>;
/** The table on the real data and the real saves. */
function Live() {
  const { data } = useDatabase("db1");
  actions = useDatabaseActions("db1");
  if (!data) return null;
  return <TableView data={data} actions={actions} view={data.views[0]} ctx={data} rows={[]} rowHref={(r) => `/page/${r.id}`} />;
}
const cached = () => ids(client.getQueryData<DatabaseData>(dbKey("db1"))?.views[0]?.config.columns);

describe("columns that could not be saved", () => {
  const STORED = "t a h b";
  const listOf = (order: string) => order.split(" ").map((propertyId) => (propertyId === "h" ? { propertyId, hidden: true } : { propertyId }));
  const unreachable = async () => {
    throw new ApiError(0, "offline", "You're offline.");
  };
  /** Asks for other columns; the answer comes when the returned one is told to. */
  const save = async (order: string) => {
    let end!: () => void;
    let fail!: (error: Error) => void;
    const answer = new Promise<void>((resolve, reject) => ((end = resolve), (fail = reject)));
    server.save = () => answer;
    await act(async () => actions.updateView.mutate({ viewId: "v1", config: { columns: listOf(order) } }));
    await settled();
    const then = async (tell: () => void) => {
      await act(async () => tell());
      await settled();
    };
    return { end: () => then(end), fail: () => then(() => fail(new ApiError(0, "offline", "You're offline."))) };
  };

  it("go back when they are refused, with the server's message", async () => {
    await draw(<Live />);
    server.save = async () => {
      throw new ApiError(423, "locked", "This database is locked.");
    };
    await drag("A", 120);
    await settled();
    expect(server.sent).toHaveLength(1);
    expect(server.alerts).toEqual(["This database is locked."]);
    expect(shown()).toBe("Title A B");
    expect(cached()).toBe(STORED);
  });

  it("go back even when the database cannot be read again", async () => {
    await draw(<Live />);
    server.save = unreachable;
    server.read = unreachable;
    await act(async () => void (await expect(actions.updateView.mutateAsync({ viewId: "v1", config: { columns: listOf("t h b a") } })).rejects.toThrow("You're offline.")));
    expect(server.alerts).toEqual(["You're offline."]);
    expect(cached()).toBe(STORED);
    expect(shown()).toBe("Title A B");
  });

  it("go back in a view whose identity filter keeps the new order out of the copy held here", async () => {
    const filters = [{ propertyId: "r", operator: "contains_id", value: "x" }];
    server.config = { columns: COLUMNS, filters };
    await draw(<Live />);
    let refuse!: () => void;
    server.save = () => new Promise((_, reject) => (refuse = () => reject(new ApiError(423, "locked", "This page is locked."))));
    await drag("A", 120);
    await settled();
    // Shown at once by the table, which alone knows it.
    expect(shown()).toBe("Title B A");
    expect(cached()).toBe(STORED);
    await act(async () => refuse());
    await settled();
    expect(server.alerts).toEqual(["This page is locked."]);
    expect(shown()).toBe("Title A B");
    // Saved, it comes back with the view.
    server.save = null;
    await drag("A", 120);
    await settled();
    expect(shown()).toBe("Title B A");
    expect(cached()).toBe("t h b a");
  });

  const FIRST = "t h b a";
  const SECOND = "t b h a";
  // Nothing can be read again meanwhile: what shows is what the answers to the two saves leave.
  it.each([
    ["the first fails, then the second", ["first", "fail", SECOND], ["second", "fail", STORED]],
    ["the second fails, then the first", ["second", "fail", FIRST], ["first", "fail", STORED]],
    ["the first fails, then the second is saved", ["first", "fail", SECOND], ["second", "end", SECOND]],
    ["the first is saved, then the second fails", ["first", "end", SECOND], ["second", "fail", FIRST]],
  ] as [string, ...["first" | "second", "end" | "fail", string][]][])("leave those of another save alone, and go back to what the server has when %s", async (_, ...answers) => {
    await draw(<Live />);
    server.read = unreachable;
    const both = { first: await save(FIRST), second: await save(SECOND) };
    expect(cached()).toBe(SECOND);
    for (const [which, how, left] of answers) {
      await both[which][how]();
      expect(cached()).toBe(left);
    }
  });

  it("don't go back over columns that came meanwhile", async () => {
    await draw(<Live />);
    const one = await save(FIRST);
    // Somebody else's order, read before the answer.
    server.config = { columns: listOf("t b a h") };
    await act(async () => void (await client.refetchQueries({ queryKey: dbKey("db1") })));
    server.read = unreachable;
    await one.fail();
    expect(cached()).toBe("t b a h");
  });

  it("leave the other settings of the view as they were changed meanwhile", async () => {
    await draw(<Live />);
    const one = await save(FIRST);
    // Not answered yet either.
    server.save = () => new Promise(() => {});
    await act(async () => actions.updateView.mutate({ viewId: "v1", config: { calculations: { a: "count_all" } } }));
    await settled();
    server.read = unreachable;
    await one.fail();
    expect(cached()).toBe(STORED);
    expect(client.getQueryData<DatabaseData>(dbKey("db1"))?.views[0]?.config.calculations).toEqual({ a: "count_all" });
  });
});

describe("the view read again while a new order is being saved", () => {
  const SHOWN: ViewColumn[] = COLUMNS.map(({ propertyId }) => ({ propertyId }));
  const STORED = "t a h b";
  /** Every save is answered in the end: one still under way would be known to the next test. */
  const waiting: (() => void)[] = [];
  afterEach(async () => {
    await act(async () => waiting.splice(0).forEach((end) => end()));
    await settled();
  });
  /** Moves a column, or changes the columns another way; its save is answered, or refused, when the returned one is told to. */
  const saved = async (change: () => Promise<unknown>) => {
    let end!: () => void;
    let fail!: (error: Error) => void;
    const answer = new Promise<void>((resolve, reject) => ((end = resolve), (fail = reject)));
    waiting.push(end);
    server.save = () => answer;
    await change();
    await settled();
    server.save = null;
    const then = async (tell: () => void) => {
      await act(async () => tell());
      await settled();
    };
    return { end: () => then(end), fail: () => then(() => fail(new ApiError(423, "locked", "This database is locked."))) };
  };
  const dragged = (name: string, dx: number) => saved(() => drag(name, dx));
  /** The next poll: it reads what the server has by now. */
  const readAgain = async () => {
    await act(async () => void (await client.refetchQueries({ queryKey: dbKey("db1") })));
    await settled();
  };
  const sent = () => (server.sent as { configPatch: ViewConfig }[]).map((body) => ids(body.configPatch.columns));
  /** Presses on the edge of a column's header. What it gives back pulls that 40 pixels to the right and lets go. */
  const pressEdge = async (name: string) => {
    await act(async () => propsOf(header(name).children.at(-1)!).onPointerDown(event({ clientX: 100 })));
    return async () => {
      await send("pointermove", { clientX: 140 });
      await send("pointerup", { clientX: 140 });
      await settled();
    };
  };
  /** Makes a column 40 pixels wider by the edge of its header. */
  const widen = async (name: string) => (await pressEdge(name))();

  describe("two moves, the first one saved and read", () => {
    let second: Awaited<ReturnType<typeof saved>>;
    beforeEach(async () => {
      server.config = { columns: SHOWN };
      await draw(<Live />);
      const first = await dragged("A", 120);
      expect(shown()).toBe("Title H A B");
      second = await dragged("B", -120);
      expect(shown()).toBe("Title H B A");
      await first.end();
      // The view as it is held here knows nothing of the second move.
      expect(cached()).toBe("t h a b");
    });

    it("keep the second one's order on screen, also once that is saved", async () => {
      expect(shown()).toBe("Title H B A");
      await second.end();
      expect(cached()).toBe("t h b a");
      expect(shown()).toBe("Title H B A");
    });

    it("go back to the first one's order when the second is refused", async () => {
      expect(shown()).toBe("Title H B A");
      await second.fail();
      expect(server.alerts).toEqual(["This database is locked."]);
      expect(shown()).toBe("Title H A B");
    });

    it("a third one starts from the order shown", async () => {
      const third = await dragged("H", 120);
      expect(sent()).toEqual(["t h a b", "t h b a", "t b h a"]);
      expect(shown()).toBe("Title B H A");
      await second.end();
      expect(shown()).toBe("Title B H A");
      await third.end();
      expect(shown()).toBe("Title B H A");
    });

    it("a resize sends the order shown", async () => {
      await widen("B");
      expect(sent().at(-1)).toBe("t h b a");
      await second.end();
      expect(shown()).toBe("Title H B A");
    });
  });

  it("keeps the order of a single move, until it is refused", async () => {
    await draw(<Live />);
    const save = await dragged("A", 120);
    await readAgain();
    expect(cached()).toBe(STORED);
    expect(shown()).toBe("Title B A");
    await save.fail();
    expect(shown()).toBe("Title A B");
  });

  it("shows what the server says once the move is saved: somebody else moved a column since", async () => {
    await draw(<Live />);
    const save = await dragged("A", 120);
    await readAgain();
    expect(shown()).toBe("Title B A");
    // Between the answer and the read that follows it.
    server.read = async () => void (server.config = { columns: COLUMNS });
    await save.end();
    expect(shown()).toBe("Title A B");
  });

  it("shows the first order when the second is refused before the first is answered", async () => {
    server.config = { columns: SHOWN };
    await draw(<Live />);
    const first = await dragged("A", 120);
    const second = await dragged("B", -120);
    await second.fail();
    // The server has neither.
    expect(cached()).toBe(STORED);
    expect(shown()).toBe("Title H A B");
    await first.end();
    expect(shown()).toBe("Title H A B");
  });

  it("shows what the server says when the second is answered before the first", async () => {
    server.config = { columns: SHOWN };
    await draw(<Live />);
    await dragged("A", 120);
    const second = await dragged("B", -120);
    await second.end();
    expect(cached()).toBe("t h b a");
    expect(shown()).toBe("Title H B A");
  });

  it("keeps what else was changed since the move", async () => {
    server.config = { columns: SHOWN };
    await draw(<Live />);
    await dragged("A", 120);
    expect(shown()).toBe("Title H A B");
    // Hidden in the view's settings, then another column made wider: both saves hold the whole list.
    const hide: ViewColumn[] = [{ propertyId: "t" }, { propertyId: "h", hidden: true }, { propertyId: "a" }, { propertyId: "b" }];
    await saved(() => act(async () => actions.updateView.mutate({ viewId: "v1", config: { columns: hide } })));
    expect(shown()).toBe("Title A B");
    await saved(() => widen("B"));
    const { columns } = (server.sent.at(-1) as { configPatch: ViewConfig }).configPatch;
    expect(columns).toEqual([{ propertyId: "t" }, { propertyId: "h", hidden: true }, { propertyId: "a" }, { propertyId: "b", width: 220 }]);
  });

  it("gives way at once to a move with the finger", async () => {
    server.config = { columns: SHOWN };
    await draw(<Live />);
    await dragged("A", 120);
    await saved(async () => {
      await act(async () => propsOf(header("B")).onDragStart(event()));
      await act(async () => propsOf(header("H")).onDrop(event()));
    });
    expect(sent()).toEqual(["t h a b", "t b h a"]);
    expect(shown()).toBe("Title B H A");
  });

  it("goes back as soon as it is refused, however long the view takes to be read", async () => {
    await draw(<Live />);
    const save = await dragged("A", 120);
    server.read = () => new Promise(() => {});
    await save.fail();
    expect(shown()).toBe("Title A B");
  });

  describe("refused after such a read, and not read since", () => {
    let save: Awaited<ReturnType<typeof saved>>;
    beforeEach(async () => {
      server.config = { columns: SHOWN };
      await draw(<Live />);
      save = await dragged("A", 120);
      await readAgain();
      expect(cached()).toBe(STORED);
      expect(shown()).toBe("Title H A B");
    });
    /** No read ends any more: what is shown and sent from here on follows from the refusal alone. */
    const refuse = async (which = save) => {
      server.read = () => new Promise(() => {});
      await which.fail();
      expect(server.alerts).toEqual(["This database is locked."]);
    };

    it("the order from before the move is shown at once", async () => {
      await refuse();
      expect(shown()).toBe("Title A H B");
    });

    it("a resize sends that order", async () => {
      await refuse();
      await widen("B");
      expect(sent()).toEqual(["t h a b", "t a h b"]);
      expect(shown()).toBe("Title A H B");
    });

    it("hiding a column from its menu sends that order", async () => {
      await refuse();
      const opener = header("H").querySelector("button")!;
      await act(async () => propsOf(opener).onClick(event({ currentTarget: opener })));
      const hide = doc.body.querySelectorAll("button").find((b) => b.textContent.trim() === "Hide in this view")!;
      await act(async () => propsOf(hide).onClick(event()));
      await settled();
      expect(sent()).toEqual(["t h a b", "t a h b"]);
      expect(shown()).toBe("Title A B");
    });

    it("another move starts from that order", async () => {
      await refuse();
      await dragged("B", -120);
      expect(sent()).toEqual(["t h a b", "t a b h"]);
      expect(shown()).toBe("Title A B H");
    });

    it("the order of an earlier move that is still being saved is shown", async () => {
      const second = await dragged("B", -120);
      expect(shown()).toBe("Title H B A");
      await readAgain();
      expect(shown()).toBe("Title H B A");
      await refuse(second);
      expect(shown()).toBe("Title H A B");
      await widen("B");
      expect(sent()).toEqual(["t h a b", "t h b a", "t h a b"]);
    });

    it("the order of an earlier move that is saved and read is shown", async () => {
      const second = await dragged("B", -120);
      await save.end();
      expect(cached()).toBe("t h a b");
      expect(shown()).toBe("Title H B A");
      await refuse(second);
      expect(shown()).toBe("Title H A B");
    });
  });

  describe.each([
    ["read again meanwhile", true],
    ["not read meanwhile", false],
  ])("a press that began before the refusal, the view %s", (_, read) => {
    /** A move that is refused between the press and its release. */
    const refusedDuring = async (press: () => Promise<() => Promise<unknown>>) => {
      server.config = { columns: SHOWN };
      await draw(<Live />);
      const save = await dragged("A", 120);
      if (read) await readAgain();
      expect(shown()).toBe("Title H A B");
      const letGo = await press();
      server.read = () => new Promise(() => {});
      await save.fail();
      expect(shown()).toBe("Title A H B");
      await letGo();
      await settled();
    };

    it("sends the order shown when a column was made wider", async () => {
      await refusedDuring(() => pressEdge("B"));
      expect(sent()).toEqual(["t h a b", "t a h b"]);
      expect((server.sent.at(-1) as { configPatch: ViewConfig }).configPatch.columns?.at(-1)).toEqual({ propertyId: "b", width: 220 });
    });

    it("starts from the order shown when a column was moved", async () => {
      await refusedDuring(async () => {
        await press("B");
        await move(-120);
        return () => release(-120);
      });
      expect(sent()).toEqual(["t h a b", "t a b h"]);
      expect(shown()).toBe("Title A B H");
    });
  });

  it("a press that ends after another view was opened changes the view it began in", async () => {
    const two = databaseOf({ columns: COLUMNS });
    const views = [two.views[0]!, { ...two.views[0]!, id: "v2", config: { columns: [...SHOWN].reverse() } }];
    let open!: (index: number) => void;
    function Tabs() {
      const [index, setIndex] = useState(0);
      open = setIndex;
      return <TableView data={two} actions={{ updateView, updateCell } as never} view={views[index]} ctx={two} rows={[]} rowHref={(r) => `/page/${r.id}`} />;
    }
    await draw(<Tabs />);
    const letGo = await pressEdge("B");
    await act(async () => open(1));
    expect(shown()).toBe("Title B H A");
    await letGo();
    expect(updateView.mutate.mock.calls.map(([change]) => [change.viewId, ids(change.config.columns)])).toEqual([["v1", STORED]]);
  });

  it("is the order of its own view only", async () => {
    const two = databaseOf({ columns: COLUMNS });
    const views = [two.views[0]!, { ...two.views[0]!, id: "v2", config: { columns: SHOWN } }];
    updateView.mutateAsync.mockReturnValue(new Promise(() => {}));
    let open!: (index: number) => void;
    function Tabs() {
      const [index, setIndex] = useState(0);
      open = setIndex;
      return <TableView data={two} actions={{ updateView, updateCell } as never} view={views[index]} ctx={two} rows={[]} rowHref={(r) => `/page/${r.id}`} />;
    }
    await draw(<Tabs />);
    await drag("A", 120);
    expect(shown()).toBe("Title B A");
    await act(async () => open(1));
    expect(shown()).toBe("Title A H B");
    await act(async () => open(0));
    expect(shown()).toBe("Title B A");
  });

  it("stays once saved also when somebody else changed the columns during the press, and nothing is read any more", async () => {
    // With such a filter the copy held here takes no new order: only the table knows it.
    const filters = [{ propertyId: "r", operator: "contains_id", value: "x" }];
    server.config = { columns: SHOWN, filters };
    await draw(<Live />);
    await press("B");
    await move(-120);
    server.config = { columns: SHOWN.map((c) => (c.propertyId === "a" ? { ...c, width: 200 } : c)), filters };
    await readAgain();
    server.read = async () => {
      throw new ApiError(0, "offline", "You're offline.");
    };
    await release(-120);
    await settled();
    expect(sent()).toEqual(["t a b h"]);
    expect(cached()).toBe(STORED);
    expect(shown()).toBe("Title A B H");
  });
});

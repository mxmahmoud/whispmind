import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type CellValue, type DatabaseData, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";

// Where the focus is while the menu of a cell is open, and whether it shows, in a table drawn for real with its menus. The
// page here does what a browser does by itself: Enter and Space press a button, a click focuses what is under it, and the
// ring shows after a key, or as each browser decides once the code moves the focus.

const { picker, plugin, server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    /** The files chosen on the device, and what storing one waits for. */
    picker: { files: [] as { name: string }[], stored: Promise.resolve() as Promise<void> },
    /** The other places a file can come from. */
    plugin: { sources: [] as { label: string; pick: () => Promise<{ id: string; filename: string }[]> }[] },
    /** Whether a file is deleted as in the app, which asks first; and what a change of the database ends with. */
    server: { asks: false, change: null as null | (() => Promise<never>) },
  };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  isOnline: () => true,
  api: async (path: string) => {
    if (server.change && path.startsWith("/databases/")) return server.change();
    return path === "/users" ? { users: [{ id: "u1", name: "Alex" }, { id: "u2", name: "Robin" }, { id: "u3", name: "Sam" }] } : { pages: [] };
  },
}));
vi.mock("../src/plugins/registry", async (original) => ({ ...(await original<object>()), fileSources: () => plugin.sources }));
vi.mock("../src/lib/deleteFile", async (original) => {
  const { deleteFile } = await original<typeof import("../src/lib/deleteFile")>();
  return { deleteFile: async (...file: Parameters<typeof deleteFile>) => (server.asks ? deleteFile(...file) : true) };
});
vi.mock("../src/editor/upload", async (original) => ({
  ...(await original<object>()),
  pickFiles: async () => picker.files,
  uploadFile: async (_: string, file: { name: string }) => (await picker.stored, { id: `new-${file.name}`, filename: file.name }),
}));

import { Cell } from "../src/database/Cell";
import { TableView } from "../src/database/DatabaseTable";
import { RowFormatProvider } from "../src/database/formatting";
import { useDatabaseActions } from "../src/database/hooks";
import { ApiError } from "../src/lib/api";
import { askConfirm, askText, showAlert } from "../src/lib/confirm";
import { notePress } from "../src/lib/mobile";

type Listener = (e: object) => void;
/**
 * How a browser decides whether a focus given by the code shows: "auto" after a key, whatever had the focus before
 * (Chromium, WebKit); "kept" only if the focus before it showed (Firefox). `asked`: it knows the option `focusVisible`.
 */
let browser: { rule: "auto" | "kept"; asked: boolean };
let lastPress: "key" | "pointer";
/** What has the focus and shows it, by the browser's own rule. */
let shown: FakeNode | null;
let doc: FakeDocument;
let onPage: { keydown: Listener[]; mousedown: Listener[]; focusin: Listener[] };
let leaving: Map<FakeNode, Listener[]>;
let followed: string[];
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
const plain = { focus: FakeNode.prototype.focus, blur: FakeNode.prototype.blur, matches: FakeNode.prototype.matches, addEventListener: FakeNode.prototype.addEventListener };
const canFocus = (node: FakeNode) => !node.isOff && (["INPUT", "BUTTON", "SELECT", "TEXTAREA"].includes(node.nodeName) || (node.nodeName === "A" && node.hasAttribute("href")) || node.hasAttribute("tabindex"));

/** An element and what is around it for React, which passes the events of a menu on to the cell that opened it. */
function around(node: FakeNode): FakeNode[] {
  const key = Object.keys(node).find((k) => k.startsWith("__reactFiber$"));
  const found: FakeNode[] = [];
  type Fiber = { tag: number; stateNode: FakeNode; return: Fiber | null };
  for (let fiber = key ? (node as unknown as Record<string, Fiber>)[key]! : null; fiber; fiber = fiber.return) if (fiber.tag === 5) found.push(fiber.stateNode);
  return found;
}
const tell = (target: FakeNode, handler: "onFocus" | "onBlur", relatedTarget: FakeNode | null) => {
  for (const node of around(target)) propsOf(node)[handler]?.({ target, currentTarget: node, relatedTarget });
};
function focusOn(node: FakeNode | null, ring: boolean) {
  const before = doc.activeElement;
  if (node === before) return void (shown = ring || shown === node ? node : shown);
  doc.activeElement = node ?? doc.body;
  shown = ring ? node : null;
  if (before !== doc.body) {
    for (const listener of leaving.get(before) ?? []) listener({ target: before });
    leaving.delete(before);
    tell(before, "onBlur", node);
  }
  if (!node) return;
  tell(node, "onFocus", before);
  for (const listener of [...onPage.focusin]) listener({ target: node, relatedTarget: before === doc.body ? null : before });
}

beforeEach(() => {
  browser = { rule: "auto", asked: true };
  lastPress = "key";
  shown = null;
  doc = new FakeDocument();
  onPage = { keydown: [], mousedown: [], focusin: [] };
  leaving = new Map();
  followed = [];
  picker.files = [];
  picker.stored = Promise.resolve();
  plugin.sources = [];
  Object.assign(server, { asks: false, change: null });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  Object.assign(doc, {
    addEventListener: (type: keyof typeof onPage, listener: Listener) => void onPage[type]?.push(listener),
    removeEventListener: (type: keyof typeof onPage, listener: Listener) => void (onPage[type] &&= onPage[type].filter((l) => l !== listener)),
    querySelectorAll: (selector: string) => doc.body.querySelectorAll(selector),
  });
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
    matches(this: FakeNode, selector: string) {
      return selector.split(/,\s*/).some((one) => {
        if (one === ":focus-visible") return shown === this;
        return one === "a[href]" ? this.nodeName === "A" && this.hasAttribute("href") : plain.matches.call(this, one);
      });
    },
    focus(this: FakeNode, how: FocusOptions & { focusVisible?: boolean } = {}) {
      if (!this.isConnected || !canFocus(this)) return;
      const byItself = browser.rule === "auto" ? lastPress === "key" : !!shown;
      focusOn(this, browser.asked && how.focusVisible !== undefined ? how.focusVisible : byItself);
    },
    blur(this: FakeNode) {
      if (doc.activeElement === this) focusOn(null, false);
    },
    addEventListener(this: FakeNode, type: string, listener: Listener) {
      if (type === "blur") leaving.set(this, [...(leaving.get(this) ?? []), listener]);
    },
    click(this: FakeNode) {
      clicked(this);
    },
    // What a question of the app does: it marks the text it starts with, and takes itself off the page.
    select() {},
    remove(this: FakeNode) {
      this.parentNode?.removeChild(this);
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("Element", FakeNode);
  vi.stubGlobal("Node", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  // Left unanswered by a test that failed: it would keep the next ones waiting.
  for (const dialog of asked()) doc.body.removeChild(dialog.parentNode!);
  client.clear();
  Object.assign(FakeNode.prototype, plain);
  for (const added of ["getBoundingClientRect", "click", "select", "remove"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));

/** What a click does: to the element, to what is around it, and for a link. */
function clicked(target: FakeNode) {
  if (target.isOff) return;
  let stopped = false;
  const e = { target, currentTarget: target, detail: 1, preventDefault: () => {}, stopPropagation: () => void (stopped = true) };
  for (const node of around(target)) {
    if (stopped) break;
    e.currentTarget = node;
    propsOf(node).onClick?.(e);
  }
  if (target.nodeName === "A") followed.push(target.getAttribute("href")!);
}

interface Held {
  repeat?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
}
/** Presses a key on what has the focus, and does what the browser does with it unless it is told not to. */
async function press(key: string, held: Held = {}) {
  const at = doc.activeElement;
  const prevent = (): void => {
    e.defaultPrevented = native.defaultPrevented = true;
  };
  const native = { key, target: at, isComposing: !!held.isComposing, keyCode: 0, defaultPrevented: false, preventDefault: prevent };
  const e = {
    code: "",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...held,
    key,
    target: at,
    currentTarget: at,
    defaultPrevented: false,
    stopped: false,
    nativeEvent: native,
    getModifierState: () => false,
    preventDefault: prevent,
    stopPropagation: (): void => {
      e.stopped = true;
    },
  };
  lastPress = "key";
  notePress({ type: "keydown" });
  await act(async () => {
    const path = around(at);
    for (const node of [...path].reverse()) propsOf(node).onKeyDownCapture?.(e);
    for (const node of path) {
      if (e.stopped) break;
      e.currentTarget = node;
      propsOf(node).onKeyDown?.(e);
    }
    if (!e.stopped) for (const listener of [...onPage.keydown]) listener(native);
  });
  const presses = key === "Enter" ? ["BUTTON", "A"].includes(at.nodeName) : key === " " && !held.repeat && at.nodeName === "BUTTON";
  if (presses && !e.defaultPrevented) await act(async () => clicked(at));
  await settled();
  return e.defaultPrevented;
}
/** Presses and lets go on an element, with the mouse or a finger: the focus goes to it, or to what is around it. */
async function pointAt(target: FakeNode, pointerType = "mouse") {
  lastPress = "pointer";
  notePress({ type: "pointerdown", pointerType });
  await act(async () => {
    for (const listener of [...onPage.mousedown]) listener({ target });
  });
  await act(async () => {
    let to: FakeNode | null = target;
    while (to && !canFocus(to)) to = to.parentNode;
    if (to !== doc.activeElement) focusOn(to, false);
  });
  await act(async () => clicked(target));
  await settled();
}

const OPTIONS = [
  { id: "g", name: "Garden", color: "gray" },
  { id: "h", name: "House", color: "blue" },
];
const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_who", name: "Who", type: "person", config: {}, position: 1 },
  { id: "p_files", name: "Files", type: "file", config: {}, position: 2 },
  { id: "p_kind", name: "Kind", type: "select", config: { options: OPTIONS }, position: 3 },
] as unknown as DatabaseProperty[];
const [TITLE, WHO, FILES, KIND] = [0, 1, 2, 3] as const;
let saved: unknown[] = [];

/** A table of three rows that keeps what is changed in it, and the order given to the options of a column. */
function Table({ actions }: { actions?: ReturnType<typeof useDatabaseActions> }) {
  const [order, setOrder] = useState<string[]>([]);
  const [rows, setRows] = useState(() =>
    ["First", "Second", "Third"].map(
      (title, i) => ({ id: `r${i + 1}`, title, icon: null, values: { p_who: ["u1"], p_files: [{ id: "f1", name: "plan.pdf" }, { id: "f2", name: "list.txt" }], p_kind: "g" } }) as unknown as DatabaseRow,
    ),
  );
  const mutate = ({ rowId, propId, value }: { rowId: string; propId: string; value: CellValue }) => {
    saved.push([rowId, propId, value]);
    setRows((now) => now.map((r) => (r.id !== rowId ? r : propId === "p_title" ? { ...r, title: String(value) } : { ...r, values: { ...r.values, [propId]: value } })));
  };
  const reorder = ({ propId, optionOrder }: { propId: string; optionOrder: string[] }) => {
    saved.push([propId, optionOrder]);
    setOrder(optionOrder);
  };
  const columns = order.length ? properties.map((p, i) => (i === KIND ? { ...p, config: { options: order.map((id) => OPTIONS.find((o) => o.id === id)!) } } : p)) : properties;
  const data = { id: "db1", title: "Ideas", role: "editor", locked: false, properties: columns, views: [], rows, people: { u1: "Alex" }, related: {}, rollupTargets: {} } as unknown as DatabaseData;
  return (
    <RowFormatProvider rows={rows} view={undefined} ctx={data}>
      <TableView data={data} actions={actions ?? ({ updateCell: { mutate }, updateProperty: { mutate: reorder } } as never)} view={undefined} ctx={data} rows={rows} rowHref={(r) => `/page/${r.id}`} />
    </RowFormatProvider>
  );
}
/** The same table, whose changes go to the server as in the app. */
const Sent = () => <Table actions={useDatabaseActions("db1")} />;
async function draw(node: ReactNode = <Table />) {
  saved = [];
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}

const all = (selector: string) => doc.body.querySelectorAll(selector);
const at = (row: number, col: number) => all("[data-row-id]")[row]!.querySelectorAll("[data-nav-col]")[col]!.querySelector("[data-nav-cell]")!;
const menus = () => all(".nt-pop");
const menu = () => menus()[0]!;
/** The app's own questions and messages on the page. */
const asked = () => all("[data-app-dialog]");
/** Whether the only one on the page has the focus. */
const askedHasFocus = () => asked().length === 1 && asked()[0]!.contains(doc.activeElement);
/** Waits until the one answered has faded out: the next one is drawn only then. */
const faded = async () => {
  await act(async () => void (await new Promise((done) => setTimeout(done, 200))));
  expect(asked()).toHaveLength(0);
};
const nameOf = (node: FakeNode) => node.getAttribute("aria-label") ?? node.textContent.trim();
/** What can be pressed in the menu, in its order. */
const controls = () => menu().querySelectorAll("button, a[href]");
/** Where the focus is: [row, column] of a cell, the name of a control of the menu, or in words. */
const focused = () => {
  const now = doc.activeElement;
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) if (at(row, col) === now) return [row, col];
  if (now === doc.body) return "the page";
  if (!menus()[0]?.contains(now)) return "elsewhere";
  return controls().includes(now) ? nameOf(now) : now.nodeName === "INPUT" ? "the field of the menu" : "the menu";
};
/** Whether anything shows where the focus is: the browser's ring, or the one of the style sheet for a browser without it. */
const ringed = () => shown === doc.activeElement || doc.activeElement.hasAttribute("data-focus-ring");
/** Goes to a cell with the arrow keys and opens it. */
async function openWithKeys(row: number, col: number) {
  await act(async () => at(row, col).focus());
  await press("Enter");
}

const PEOPLE = ["Alex", "Robin", "Sam"];
const DIALOGS: [string, () => Promise<unknown>][] = [
  ["a question", () => askConfirm("Delete this file?")],
  ["a message", () => showAlert("That did not work.")],
  ["a line of text", () => askText("Address")],
];
const files = () => [...["plan.pdf", "list.txt"].flatMap((name) => [name, t("common.remove"), t("cell.deleteFile")]), t("cell.addFile")];
const KINDS = [
  ["a person cell", WHO, () => PEOPLE],
  ["a file cell", FILES, files],
] as const;

/** What Tab stops at between two cells, or after the last one, by its name. */
const BESIDE: Record<string, () => FakeNode> = {
  "the row's +": () => all("[data-row-handle]")[1]!.querySelectorAll("button")[0]!,
  "the row's handle": () => all("[data-row-handle]")[1]!.querySelectorAll("button")[1]!,
  "the row's checkbox": () => all("[data-row-id]")[1]!.querySelectorAll("input").find((n) => nameOf(n) === t("table.selectRow"))!,
  "the title's link": () => all("[data-row-open]")[1]!,
  "a calculation": () => all("button").find((n) => nameOf(n) === t("table.calcOf", { name: "Kind" }))!,
  "New row": () => all("button").find((n) => nameOf(n) === t("table.newRow"))!,
};

describe.each(KINDS)("the menu of %s", (_, col, names) => {
  it("has the focus once it is opened with a key, and shows it", async () => {
    for (const key of ["Enter", "F2"]) {
      await draw();
      await act(async () => at(0, col).focus());
      await press(key);
      expect(menus()).toHaveLength(1);
      expect(focused()).toBe("the menu");
      expect(ringed()).toBe(true);
      await act(async () => root!.unmount());
    }
  });

  it("changes nothing with the Enter that opened it, held down or pressed once more, nor with Space", async () => {
    await draw();
    await openWithKeys(0, col);
    await press("Enter", { repeat: true });
    await press("Enter");
    expect(await press(" ")).toBe(true);
    expect(saved).toEqual([]);
    expect(menus()).toHaveLength(1);
    expect(focused()).toBe("the menu");
  });

  it("is gone through with the arrow keys, round and round, and never the table", async () => {
    await draw();
    await openWithKeys(0, col);
    for (const name of [...names(), names()[0]!]) {
      expect(await press("ArrowDown")).toBe(true);
      expect(focused()).toBe(name);
      expect(ringed()).toBe(true);
    }
    for (const name of [names().at(-1)!, names().at(-2)!]) {
      expect(await press("ArrowUp")).toBe(true);
      expect(focused()).toBe(name);
    }
    expect(menus()).toHaveLength(1);
    expect(saved).toEqual([]);
  });

  it("begins at its end with Arrow Up", async () => {
    await draw();
    await openWithKeys(0, col);
    await press("ArrowUp");
    expect(focused()).toBe(names().at(-1));
  });

  it("leaves Home, End, F2 and letters without an effect on the table", async () => {
    await draw();
    await openWithKeys(1, col);
    await press("ArrowDown");
    for (const key of ["Home", "End", "ArrowLeft", "ArrowRight", "F2", "x"]) {
      await press(key);
      expect(focused(), key).toBe(names()[0]);
    }
    expect(menus()).toHaveLength(1);
    expect(all("[data-nav-col]").flatMap((slot) => slot.querySelectorAll("input"))).toEqual([]);
  });

  it("closes with Escape, back to its cell, which shows it and hears the next key", async () => {
    await draw();
    for (const steps of [0, 1, names().length]) {
      await openWithKeys(0, col);
      for (let i = 0; i < steps; i++) await press("ArrowDown");
      await press("Escape");
      expect(menus()).toHaveLength(0);
      expect(focused()).toEqual([0, col]);
      expect(ringed()).toBe(true);
    }
    await press("ArrowDown");
    expect(focused()).toEqual([1, col]);
  });

  it.each(["mouse", "touch"])("opened with a %s, takes the same keys from the first one on", async (pointer) => {
    await draw();
    await pointAt(at(0, col), pointer);
    expect(menus()).toHaveLength(1);
    // Not on a field, which would bring up the keyboard of a phone.
    expect(focused()).toBe("the menu");
    expect(ringed()).toBe(false);
    await press("ArrowDown");
    expect(focused()).toBe(names()[0]);
    expect(ringed()).toBe(true);
    await press("Escape");
    expect(focused()).toEqual([0, col]);
    expect(menus()).toHaveLength(0);
    expect(ringed()).toBe(true);
  });

  it("takes the keys pressed on its own cell, after a click there: the table takes none, and no second menu opens", async () => {
    await draw();
    await pointAt(at(0, col));
    for (const [key, to] of [
      ["ArrowDown", names()[0]],
      ["ArrowUp", names().at(-1)],
      ["Enter", "the menu"],
      ["F2", "the menu"],
      ["Home", "the menu"],
      ["End", "the menu"],
      ["ArrowRight", "the menu"],
      ["x", "the menu"],
      [" ", "the menu"],
    ] as const) {
      await pointAt(at(0, col));
      expect(focused()).toEqual([0, col]);
      expect(await press(key), key).toBe(true);
      expect(focused(), key).toBe(to);
      expect(menus()).toHaveLength(1);
    }
    expect(saved).toEqual([]);
    // Escape on the cell too, which then shows that it has the focus.
    await pointAt(at(0, col));
    await press("Escape");
    expect(menus()).toHaveLength(0);
    expect(focused()).toEqual([0, col]);
    expect(ringed()).toBe(true);
  });

  it("takes the keys also after a click on its edge", async () => {
    await draw();
    await pointAt(at(0, col));
    await pointAt(menu());
    expect(doc.activeElement === menu()).toBe(true);
    await press("ArrowDown");
    expect(focused()).toBe(names()[0]);
    await pointAt(menu());
    await press("Escape");
    expect(focused()).toEqual([0, col]);
  });

  it("leaves Tab to the browser, as the option menu does, which stops at every control", async () => {
    await draw();
    await openWithKeys(0, col);
    for (const shiftKey of [false, true]) expect(await press("Tab", { shiftKey })).toBe(false);
    for (const control of controls()) expect(control.hasAttribute("tabindex")).toBe(false);
    // Where Tab went, the arrow keys go on.
    await act(async () => controls()[1]!.focus());
    await press("ArrowDown");
    expect(focused()).toBe(names()[2]);
  });

  it("closes when Tab has led to another cell, whose own menu would open over it", async () => {
    await draw();
    await openWithKeys(0, col);
    await act(async () => at(2, col).focus());
    expect(menus()).toHaveLength(0);
    expect(focused()).toEqual([2, col]);
    await press("Enter");
    expect(menus()).toHaveLength(1);
    await press("Escape");
    expect(focused()).toEqual([2, col]);
  });

  it("has a name, and so has each of its controls, which all show the focus", async () => {
    await draw();
    await openWithKeys(0, col);
    expect(nameOf(doc.activeElement)).toBe(properties[col]!.name);
    expect(controls().map(nameOf)).toEqual(names());
    for (const control of controls()) expect(control.getAttribute("class"), nameOf(control)).toMatch(/(^| )focus-visible:ring-2( |$)/);
  });

  it("does not take the arrow keys of an input method", async () => {
    await draw();
    await openWithKeys(0, col);
    expect(await press("ArrowDown", { isComposing: true })).toBe(false);
    expect(focused()).toBe("the menu");
  });

  it.each(Object.keys(BESIDE))("closes when Tab has led to what is no cell (%s), so that the next cell opens the only menu", async (stop) => {
    await draw();
    await openWithKeys(0, col);
    const control = BESIDE[stop]!();
    await act(async () => control.focus());
    expect(menus()).toHaveLength(0);
    expect(doc.activeElement === control).toBe(true);
    await act(async () => at(2, col).focus());
    await press("Enter");
    expect(menus()).toHaveLength(1);
    await press("Escape");
    expect(menus()).toHaveLength(0);
    expect(focused()).toEqual([2, col]);
    expect(saved).toEqual([]);
  });

  it.each(DIALOGS)("stays open while the app shows %s over it, and has the focus back once that is answered", async (_, show) => {
    await draw();
    await openWithKeys(0, col);
    await press("ArrowDown");
    await act(async () => void show());
    expect(askedHasFocus()).toBe(true);
    expect(menus()).toHaveLength(1);
    await press("Enter");
    expect(menus()).toHaveLength(1);
    expect(focused()).toBe(names()[0]);
    await faded();
  });

  it("stays open when the whole page loses the focus", async () => {
    await draw();
    await openWithKeys(0, col);
    await act(async () => focusOn(null, false));
    expect(menus()).toHaveLength(1);
  });

  it.each(Object.keys(BESIDE))("closes when Tab has led out of the page and round to something beside the cell (%s), which keeps the focus", async (stop) => {
    await draw();
    await openWithKeys(0, col);
    // The menu is the last thing on the page: from its last button, Tab leads to the browser's own bars.
    await act(async () => controls().at(-1)!.focus());
    await act(async () => focusOn(null, false));
    expect(menus()).toHaveLength(1);
    const control = BESIDE[stop]!();
    await act(async () => control.focus());
    expect(menus()).toHaveLength(0);
    expect(doc.activeElement === control).toBe(true);
    await act(async () => at(2, col).focus());
    await press("Enter");
    expect(menus()).toHaveLength(1);
    await press("Escape");
    expect(focused()).toEqual([2, col]);
    expect(saved).toEqual([]);
  });

  it("stays open when Tab has led out of the page and Shift+Tab back into it, or the focus comes back to its own cell", async () => {
    await draw();
    await openWithKeys(0, col);
    for (const back of [controls().at(-1)!, at(0, col)]) {
      await act(async () => focusOn(null, false));
      await act(async () => back.focus());
      expect(menus()).toHaveLength(1);
      expect(doc.activeElement === back).toBe(true);
    }
  });

  it.each(DIALOGS)("stays open when %s of the app shows while the page has no focus", async (_, show) => {
    await draw();
    await openWithKeys(0, col);
    await act(async () => focusOn(null, false));
    await act(async () => void show());
    expect(askedHasFocus()).toBe(true);
    expect(menus()).toHaveLength(1);
    await press("Enter");
    expect(menus()).toHaveLength(1);
    await faded();
  });
});

describe("choosing people with the keyboard", () => {
  it.each(["Enter", " "])("takes and leaves the one that has the focus, once per press (%j)", async (key) => {
    await draw();
    await openWithKeys(0, WHO);
    await press("ArrowDown");
    await press("ArrowDown");
    await press(key);
    await press(key, { repeat: true });
    expect(saved).toEqual([["r1", "p_who", ["u1", "u2"]]]);
    expect(controls().map((c) => c.getAttribute("aria-selected"))).toEqual(["true", "true", "false"]);
    expect(focused()).toBe("Robin");
    await press("ArrowUp");
    await press(key);
    expect(saved.at(-1)).toEqual(["r1", "p_who", ["u2"]]);
    await press("Escape");
    expect(focused()).toEqual([0, WHO]);
  });
});

describe("the files of a cell with the keyboard", () => {
  /** Goes down to a control of the menu by its place. */
  const goTo = async (place: number) => {
    for (let i = 0; i <= place; i++) await press("ArrowDown");
  };

  it("opens the file that has the focus, with Enter and with Space", async () => {
    await draw();
    await openWithKeys(0, FILES);
    await goTo(3);
    await press("Enter");
    expect(await press(" ")).toBe(true);
    await press(" ", { repeat: true });
    expect(followed).toEqual(["/api/attachments/f2", "/api/attachments/f2"]);
    expect(saved).toEqual([]);
  });

  it.each([
    ["taken out", 1],
    ["deleted", 2],
  ])("keeps the keyboard in the menu when a file is %s, and takes no other file with the next Enter", async (_, place) => {
    await draw();
    await openWithKeys(0, FILES);
    await goTo(place);
    await press("Enter");
    expect(saved).toEqual([["r1", "p_files", [{ id: "f2", name: "list.txt" }]]]);
    expect(focused()).toBe("the menu");
    expect(ringed()).toBe(true);
    await press("Enter");
    expect(saved).toHaveLength(1);
    await press("ArrowDown");
    expect(focused()).toBe("list.txt");
    await press("Escape");
    expect(focused()).toEqual([0, FILES]);
  });

  it("keeps the menu while it asks whether to delete a file, and after the answer, whatever it is", async () => {
    server.asks = true;
    await draw();
    await openWithKeys(0, FILES);
    await goTo(2);
    await press("Enter");
    expect(askedHasFocus()).toBe(true);
    expect(menus()).toHaveLength(1);
    await press("Tab");
    expect(nameOf(doc.activeElement)).toBe(t("common.cancel"));
    await press("Enter");
    expect(menus()).toHaveLength(1);
    expect(focused()).toBe(t("cell.deleteFile"));
    expect(saved).toEqual([]);
    await faded();
    await press("Enter");
    expect(askedHasFocus()).toBe(true);
    await press("Enter");
    expect(saved).toEqual([["r1", "p_files", [{ id: "f2", name: "list.txt" }]]]);
    expect(focused()).toBe("the menu");
    await faded();
    await press("Escape");
    expect(focused()).toEqual([0, FILES]);
  });

  it.each([
    ["the device", () => t("cell.addFile")],
    ["a plugin", () => t("cell.addFileFrom", { source: "Photos" })],
  ])("keeps the menu when a file from %s can't be added, which a message says", async (from, name) => {
    let refuse = () => {};
    const refused = new Promise<never>((_, fail) => (refuse = () => fail(new Error("This file is too large."))));
    picker.files = [{ name: "sketch.png" }];
    picker.stored = refused;
    if (from === "a plugin") plugin.sources = [{ label: "Photos", pick: () => refused }];
    await draw();
    await openWithKeys(0, FILES);
    await press("ArrowUp");
    await press("Enter");
    expect(asked()).toHaveLength(0);
    await act(async () => refuse());
    await settled();
    expect(askedHasFocus()).toBe(true);
    expect(asked()[0]!.textContent).toContain("This file is too large.");
    expect(menus()).toHaveLength(1);
    await press("Enter");
    expect(menus()).toHaveLength(1);
    expect(doc.activeElement.textContent).toContain(name());
    expect(saved).toEqual([]);
    await faded();
    await press("Escape");
    expect(focused()).toEqual([0, FILES]);
  });

  it("adds a file from the device, with the focus on that button the whole time", async () => {
    let store = () => {};
    picker.files = [{ name: "sketch.png" }];
    picker.stored = new Promise((done) => (store = done));
    await draw();
    await openWithKeys(0, FILES);
    await press("ArrowUp");
    await press("Enter");
    expect(focused()).toBe(t("common.uploading"));
    // Not twice.
    await press("Enter");
    store();
    await settled();
    expect(saved).toEqual([["r1", "p_files", [{ id: "f1", name: "plan.pdf" }, { id: "f2", name: "list.txt" }, { id: "new-sketch.png", name: "sketch.png" }]]]);
    expect(focused()).toBe(t("cell.addFile"));
    await press("Escape");
    expect(focused()).toEqual([0, FILES]);
  });

  it("reaches the other places a file can come from", async () => {
    plugin.sources = [{ label: "Photos", pick: async () => [{ id: "f9", filename: "tree.jpg" }] }];
    await draw();
    await openWithKeys(0, FILES);
    await press("ArrowUp");
    expect(doc.activeElement.textContent).toContain(t("cell.addFileFrom", { source: "Photos" }));
    await press("Enter");
    expect(saved).toEqual([["r1", "p_files", [{ id: "f1", name: "plan.pdf" }, { id: "f2", name: "list.txt" }, { id: "f9", name: "tree.jpg" }]]]);
  });
});

describe("the option menu, once its own cell was clicked again", () => {
  const search = () => menu().querySelector("input")!;

  it("has its field back with the first key, and the table takes none", async () => {
    await draw();
    await pointAt(at(0, KIND));
    for (const key of ["ArrowDown", "ArrowUp", "Home", "End", "Enter", "F2", " "]) {
      await pointAt(at(0, KIND));
      expect(focused()).toEqual([0, KIND]);
      expect(await press(key), key).toBe(true);
      expect(focused(), key).toBe("the field of the menu");
      expect(menus()).toHaveLength(1);
    }
    await pointAt(at(0, KIND));
    // Left to the browser, which types it into the field that has the focus by then.
    expect(await press("h")).toBe(false);
    expect(doc.activeElement === search()).toBe(true);
    expect(saved).toEqual([]);
  });

  it("closes when Tab has led to another cell", async () => {
    await draw();
    await openWithKeys(0, KIND);
    await act(async () => at(1, WHO).focus());
    expect(menus()).toHaveLength(0);
    expect(focused()).toEqual([1, WHO]);
  });

  it.each(Object.keys(BESIDE))("closes when Tab has led to what is no cell (%s), so that the next cell opens the only menu", async (stop) => {
    await draw();
    await pointAt(at(0, KIND));
    await pointAt(at(0, KIND));
    expect(focused()).toEqual([0, KIND]);
    const control = BESIDE[stop]!();
    await act(async () => control.focus());
    expect(menus()).toHaveLength(0);
    expect(doc.activeElement === control).toBe(true);
    await act(async () => at(1, WHO).focus());
    await press("Enter");
    expect(menus()).toHaveLength(1);
    expect(saved).toEqual([]);
  });

  it("stays open, with the text typed, when a new option is refused, which a message says", async () => {
    server.change = () => Promise.reject(new ApiError(423, "locked", "This database is locked."));
    await draw(<Sent />);
    await openWithKeys(0, KIND);
    await act(async () => void propsOf(search()).onChange({ target: { value: "Kitchen" } }));
    await press("Enter");
    expect(askedHasFocus()).toBe(true);
    expect(asked()[0]!.textContent).toContain("This database is locked.");
    expect(menus()).toHaveLength(1);
    await press("Enter");
    expect(focused()).toBe("the field of the menu");
    expect(propsOf(search()).value).toBe("Kitchen");
    await faded();
  });

  it("stays open, with the text typed, when a change of another cell is refused meanwhile", async () => {
    let refuse = () => {};
    const refused = new Promise<never>((_, fail) => (refuse = () => fail(new ApiError(403, "forbidden", "You may only read this database."))));
    server.change = () => refused;
    await draw(<Sent />);
    await openWithKeys(0, WHO);
    await press("ArrowDown");
    await press("Enter");
    await press("Escape");
    await openWithKeys(1, KIND);
    await act(async () => void propsOf(search()).onChange({ target: { value: "Kitchen" } }));
    expect(asked()).toHaveLength(0);
    await act(async () => refuse());
    await settled();
    expect(askedHasFocus()).toBe(true);
    expect(menus()).toHaveLength(1);
    await press("Enter");
    expect(focused()).toBe("the field of the menu");
    expect(propsOf(search()).value).toBe("Kitchen");
    await faded();
    await press("Escape");
    expect(focused()).toEqual([1, KIND]);
  });

  it("still takes a click on an option, whether its field or its cell has the focus", async () => {
    await draw();
    const row = () => menu().querySelectorAll("[role='option']")[1]!;
    await pointAt(at(0, KIND));
    await pointAt(row());
    await pointAt(at(0, KIND));
    await pointAt(row());
    // The second click on the same option empties the cell.
    expect(saved).toEqual([["r1", "p_kind", "h"], ["r1", "p_kind", null]]);
    expect(menus()).toHaveLength(1);
  });

  it("closes when Tab has led out of the page and round to another cell, whose own menu is then the only one", async () => {
    await draw();
    await openWithKeys(0, KIND);
    await act(async () => focusOn(null, false));
    expect(menus()).toHaveLength(1);
    await act(async () => at(1, WHO).focus());
    expect(menus()).toHaveLength(0);
    expect(focused()).toEqual([1, WHO]);
    await press("Enter");
    expect(menus()).toHaveLength(1);
    expect(saved).toEqual([]);
  });
});

describe("the ring of a cell that gets the focus back", () => {
  it.each([
    ["Chromium and WebKit", { rule: "auto", asked: false }],
    ["Firefox", { rule: "kept", asked: true }],
    ["a browser that goes by the focus before and can't be asked", { rule: "kept", asked: false }],
  ] as const)("shows after a click and Escape, or Enter, in %s", async (_, kind) => {
    for (const col of [TITLE, WHO, FILES, KIND]) {
      browser = kind;
      await draw();
      await pointAt(at(0, col));
      expect(ringed()).toBe(false);
      await press("Escape");
      expect(focused()).toEqual([0, col]);
      expect(ringed(), `column ${col}`).toBe(true);
      // It goes with the focus.
      await press("ArrowDown");
      expect(focused()).toEqual([1, col]);
      expect(ringed()).toBe(true);
      expect(at(0, col).hasAttribute("data-focus-ring")).toBe(false);
      await act(async () => root!.unmount());
    }
    await draw();
    await pointAt(at(0, TITLE));
    await press("Enter");
    expect(focused()).toEqual([0, TITLE]);
    expect(ringed()).toBe(true);
  });

  it("does not show after clicks alone", async () => {
    for (const asked of [true, false]) {
      browser = { rule: "kept", asked };
      await draw();
      await pointAt(at(0, WHO));
      // Closed with a click beside it, on something that takes no focus.
      lastPress = "pointer";
      notePress({ type: "pointerdown", pointerType: "mouse" });
      await act(async () => {
        for (const listener of [...onPage.mousedown]) listener({ target: doc.body });
      });
      expect(menus()).toHaveLength(0);
      expect(focused()).toEqual([0, WHO]);
      expect(ringed()).toBe(false);
      await act(async () => root!.unmount());
    }
  });
});

describe("the option menu after one of its options was dragged by its grip", () => {
  /** The same cell among the properties of a row opened as a page: there is no table around it. */
  const Panel = () => <Cell prop={properties[KIND]!} value="g" rowId="r1" people={{}} editable variant="panel" onChange={() => {}} onReorderOptions={(order) => saved.push([properties[KIND]!.id, order])} />;
  const PLACES = [
    ["a table", () => draw(), () => at(0, KIND)],
    ["a row's page", () => draw(<Panel />), () => all("[role='gridcell']")[0]!],
  ] as const;

  it.each(PLACES)("takes the next letter in its field (in %s)", async (_, show, cell) => {
    await show();
    await pointAt(cell());
    const field = menu().querySelector("input")!;
    expect(doc.activeElement === field).toBe(true);
    const row = (id: number) => menu().querySelectorAll("[role='option']")[id]!.parentNode!;
    const grip = row(0).querySelector("[data-option-grip]")!;
    // The press that begins the drag gives the focus to what is around the grip: the panel of the menu.
    await act(async () => {
      let to: FakeNode | null = grip;
      while (to && !canFocus(to)) to = to.parentNode;
      lastPress = "pointer";
      notePress({ type: "pointerdown", pointerType: "mouse" });
      focusOn(to, false);
    });
    expect(doc.activeElement === menu()).toBe(true);
    const drag = { preventDefault: () => {}, dataTransfer: { effectAllowed: "", dropEffect: "", setData: () => {} } };
    await act(async () => propsOf(grip).onDragStart(drag));
    await act(async () => propsOf(row(1)).onDragOver(drag));
    await act(async () => propsOf(row(1)).onDrop(drag));
    await act(async () => propsOf(grip).onDragEnd(drag));
    expect(saved).toEqual([["p_kind", ["h", "g"]]]);
    // Left to the browser, which types it into the field that has the focus by then.
    expect(await press("h")).toBe(false);
    expect(doc.activeElement === field).toBe(true);
    expect(menus()).toHaveLength(1);
  });
});

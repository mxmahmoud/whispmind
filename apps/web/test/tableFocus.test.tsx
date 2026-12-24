import { act, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseData, DatabaseRow, DatabaseViewInfo, ViewConfig } from "@whispmind/shared";
import { FakeDocument, FakeNode, press as click, propsOf } from "./fakeDom";

// Where the focus is in a table when an edit takes the row of its cell away: out of a search, out of the view's filter,
// or into another group. The table is drawn for real over a server that takes the change.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { server: { data: null as unknown } };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  isOnline: () => true,
  useOnline: () => true,
  api: async (path: string, init: { method?: string; body?: { values: DatabaseRow["values"] } } = {}) => {
    const id = /\/rows\/([^/]+)$/.exec(path)?.[1];
    if (init.method !== "PATCH" || !id) return { users: [], pages: [] };
    const data = server.data as DatabaseData;
    data.rows = data.rows.map((r) => {
      if (r.id !== id) return r;
      const { p_title, ...values } = init.body!.values;
      return { ...r, title: p_title === undefined ? r.title : String(p_title), values: { ...r.values, ...values } };
    });
    return { row: data.rows.find((r) => r.id === id), related: {}, people: {} };
  },
  apiIfChanged: async () => ({ data: { database: structuredClone(server.data) }, etag: null, fromOffline: false, nativeGeneration: 1 }),
}));
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  // Drawn at the end of the page, as the real one.
  Popover: ({ children }: { children: ReactNode }) => createPortal(<div className="nt-pop">{children}</div>, document.body),
}));

import { DatabaseTable } from "../src/database/DatabaseTable";
import { forgetPlaces } from "../src/lib/scrollMemory";

const plain = { focus: FakeNode.prototype.focus, matches: FakeNode.prototype.matches };
/** Whether the focus comes from the mouse, where a browser draws no ring around it. */
let mouse = false;
let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

/** Tells an element and what is around it, as React does, that the focus came or went. */
const tell = (target: FakeNode, handler: "onFocus" | "onBlur", relatedTarget: FakeNode | null) => {
  for (let node: FakeNode | null = target; node; node = node.parentNode) propsOf(node)[handler]?.({ target, currentTarget: node, relatedTarget });
};

beforeEach(() => {
  // The first entry of every router here has the same key, and would bring the words of the test before.
  forgetPlaces();
  mouse = false;
  page = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" }, mutations: { networkMode: "always" } } });
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
    getAnimations: () => [],
    matches(this: FakeNode, selector: string) {
      return selector === ":focus-visible" ? !mouse : plain.matches.call(this, selector);
    },
    focus(this: FakeNode) {
      const focusable = ["INPUT", "BUTTON", "A", "SELECT", "TEXTAREA"].includes(this.nodeName) || this.hasAttribute("tabindex");
      const before = this.ownerDocument.activeElement;
      if (!focusable || !this.isConnected || this.isOff || before === this) return;
      this.ownerDocument.activeElement = this;
      if (before !== this.ownerDocument.body) tell(before, "onBlur", this);
      tell(this, "onFocus", before);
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
  Object.assign(FakeNode.prototype, plain);
  for (const added of ["getBoundingClientRect", "getAnimations"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));

const KINDS = [
  { id: "a", name: "Indoors", color: "gray" },
  { id: "b", name: "Outdoors", color: "green" },
];
const TAGS = [{ id: "t", name: "Soon", color: "blue" }];
const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_note", name: "Note", type: "text", config: {}, position: 1 },
  { id: "p_done", name: "Done", type: "checkbox", config: {}, position: 2 },
  { id: "p_kind", name: "Kind", type: "select", config: { options: KINDS }, position: 3 },
  { id: "p_tags", name: "Tags", type: "multi_select", config: { options: TAGS }, position: 4 },
];
/** The columns, by their place in the table. */
const [TITLE, NOTE, DONE, KIND, TAG] = [0, 1, 2, 3, 4] as const;
const row = (id: string, title: string, values: DatabaseRow["values"] = {}) =>
  ({ id, title, icon: null, cover: null, coverPosition: 50, values, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", createdBy: "u2" }) as DatabaseRow;
const three = () => [row("r1", "Garden shed", { p_kind: "a" }), row("r2", "Kitchen", { p_kind: "a" }), row("r3", "Garden path", { p_kind: "b" })];

/** Draws the database with a view of this setting; `tables`: how often it is on the page. */
async function draw(config: Partial<ViewConfig> = {}, { rows = three(), tables = 1, columns = properties as object[] } = {}) {
  const view = { id: "v1", name: "All", type: "table", config, position: 0 } as unknown as DatabaseViewInfo;
  server.data = { id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties: columns, views: [view], rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          {Array.from({ length: tables }, (_, i) => (
            <DatabaseTable key={i} id="db1" />
          ))}
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}

const all = (selector: string) => page.body.querySelectorAll(selector);
const one = (selector: string) => all(selector)[0];
const grid = (table = 0) => all("[role='grid']")[table]!;
const rowsOf = (table = 0) => grid(table).querySelectorAll("[data-row-id]").map((n) => n.getAttribute("data-row-id"));
const at = (rowId: string, col: number, table = 0) => {
  const line = grid(table).querySelectorAll("[data-row-id]").find((n) => n.getAttribute("data-row-id") === rowId)!;
  return line.querySelectorAll("[data-nav-col]")[col]!.querySelector("[data-nav-cell]")!;
};
/** Where the focus is: the cell, as [row, column, table], or in words. */
const focused = () => {
  for (let table = 0; table < all("[role='grid']").length; table++)
    for (const id of rowsOf(table)) for (let col = 0; col < properties.length; col++) if (at(id!, col, table) === page.activeElement) return [id, col, table];
  if (page.activeElement === page.body) return "the page";
  if (page.activeElement === searchField()) return "the search box";
  if (page.activeElement === one("[data-view-search-button]")) return "the magnifier";
  return page.activeElement.nodeName;
};
const searchField = (table = 0) => all("[data-view-search]")[table]?.querySelector("input");

async function press(on: FakeNode, key: string) {
  const e = {
    key,
    code: "",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    defaultPrevented: false,
    target: on,
    currentTarget: on,
    stopped: false,
    nativeEvent: { isComposing: false, keyCode: 0 },
    getModifierState: () => false,
    preventDefault: () => void (e.defaultPrevented = true),
    stopPropagation: () => void (e.stopped = true),
  };
  await act(async () => {
    // First from the top down, as React does for those who ask to hear a key before anything below them.
    const path: FakeNode[] = [];
    for (let node: FakeNode | null = on; node; node = node.parentNode) path.unshift(node);
    for (const node of path) propsOf(node).onKeyDownCapture?.(e);
    for (let node: FakeNode | null = on; node && !e.stopped; node = node.parentNode) {
      e.currentTarget = node;
      propsOf(node).onKeyDown?.(e);
    }
  });
  await settled();
}
const focus = async (element: FakeNode) => {
  await act(async () => element.focus());
  await settled();
};
const write = (into: FakeNode, text: string) => act(async () => void propsOf(into).onChange({ target: { value: text } }));
/** Types a text into a cell's field, which Enter opens. */
async function typeInto(cell: FakeNode, text: string) {
  await focus(cell);
  await press(cell, "Enter");
  await write(cell.querySelector("input")!, text);
  return cell.querySelector("input")!;
}
/** Edits a cell and saves with Enter. */
const edit = async (cell: FakeNode, text: string) => press(await typeInto(cell, text), "Enter");
async function search(words: string, table = 0) {
  await act(async () => click(all("[data-view-search-button]")[table]));
  await write(searchField(table)!, words);
  await settled();
}
/** A change that somebody else made, read by the next poll. */
async function changedElsewhere(change: (rows: DatabaseRow[]) => DatabaseRow[]) {
  const data = server.data as DatabaseData;
  data.rows = change(data.rows);
  await act(async () => client.refetchQueries({ queryKey: ["database", "db1"] }));
  await settled();
}

describe("a cell edited so that its row no longer matches the search", () => {
  it("leaves the focus on the cell of the row that now stands at that place", async () => {
    await draw();
    await search("garden");
    expect(rowsOf()).toEqual(["r1", "r3"]);
    await edit(at("r1", TITLE), "Shed");
    expect(rowsOf()).toEqual(["r3"]);
    expect(focused()).toEqual(["r3", TITLE, 0]);
    // The table hears the next key.
    await press(page.activeElement, "ArrowRight");
    expect(focused()).toEqual(["r3", NOTE, 0]);
  });

  it("goes to the last row when none stands at that place", async () => {
    await draw();
    await search("garden");
    await edit(at("r3", TITLE), "Path");
    expect(focused()).toEqual(["r1", TITLE, 0]);
  });

  it("goes to the search box when no row is left, never to another table", async () => {
    await draw({}, { rows: [row("r1", "Garden shed"), row("r2", "Kitchen")], tables: 2 });
    await search("garden");
    expect(rowsOf(1)).toEqual(["r1", "r2"]);
    await edit(at("r1", TITLE), "Shed");
    expect(rowsOf()).toEqual([]);
    expect(focused()).toBe("the search box");
  });

  it("keeps the column after Tab to the next cell of that row", async () => {
    await draw();
    await search("garden");
    await typeInto(at("r1", TITLE), "Shed");
    // Where Tab goes: the field saves as it is left.
    const field = at("r1", TITLE).querySelector("input")!;
    await act(async () => {
      const blur = propsOf(field).onBlur;
      at("r1", NOTE).focus();
      blur({ target: field, currentTarget: field });
    });
    await settled();
    expect(rowsOf()).toEqual(["r3"]);
    expect(focused()).toEqual(["r3", NOTE, 0]);
  });

  it("stays on a cell whose row still matches", async () => {
    await draw();
    await search("garden");
    await edit(at("r1", NOTE), "Paint");
    expect(focused()).toEqual(["r1", NOTE, 0]);
  });
});

describe("a cell edited so that its row leaves the view's filter", () => {
  const gardens = { filters: [{ propertyId: "p_title", operator: "contains", value: "Garden" }] } as Partial<ViewConfig>;

  it("leaves the focus on the row now at that place, and on the magnifier when none is left", async () => {
    await draw(gardens);
    expect(rowsOf()).toEqual(["r1", "r3"]);
    await edit(at("r1", TITLE), "Shed");
    expect(focused()).toEqual(["r3", TITLE, 0]);
    await edit(at("r3", TITLE), "Path");
    expect(rowsOf()).toEqual([]);
    expect(focused()).toBe("the magnifier");
  });

  it("does so when its checkbox is ticked", async () => {
    await draw({ filters: [{ propertyId: "p_done", operator: "unchecked" }] } as Partial<ViewConfig>);
    await focus(at("r2", DONE));
    await press(at("r2", DONE), " ");
    expect(rowsOf()).toEqual(["r1", "r3"]);
    expect(focused()).toEqual(["r3", DONE, 0]);
  });

  it("does so when an option is picked in the cell's menu, which Enter closes", async () => {
    await draw({ filters: [{ propertyId: "p_kind", operator: "is", value: "a" }] } as Partial<ViewConfig>);
    await focus(at("r1", KIND));
    await press(at("r1", KIND), "u");
    await press(one(".nt-pop")!.querySelector("input")!, "Enter");
    expect(rowsOf()).toEqual(["r2"]);
    expect(focused()).toEqual(["r2", KIND, 0]);
  });

  it("does so when the row takes its menu with it", async () => {
    await draw({ filters: [{ propertyId: "p_tags", operator: "is_empty" }] } as Partial<ViewConfig>);
    await focus(at("r1", TAG));
    await press(at("r1", TAG), "s");
    await press(one(".nt-pop")!.querySelector("input")!, "Enter");
    expect(rowsOf()).toEqual(["r2", "r3"]);
    expect(one(".nt-pop")).toBeUndefined();
    expect(focused()).toEqual(["r2", TAG, 0]);
  });
});

describe("a cell that is drawn anew", () => {
  it("has the focus again when its row moves to another group", async () => {
    await draw({ groupBy: "p_kind" } as Partial<ViewConfig>);
    expect(rowsOf()).toEqual(["r1", "r2", "r3"]);
    await focus(at("r1", KIND));
    await press(at("r1", KIND), "u");
    await press(one(".nt-pop")!.querySelector("input")!, "Enter");
    expect(rowsOf()).toEqual(["r2", "r1", "r3"]);
    expect(focused()).toEqual(["r1", KIND, 0]);
  });

  it("has the focus again when a rule puts a badge beside it", async () => {
    const rule = { id: "f1", condition: { propertyId: "p_note", operator: "is", value: "Late" }, target: { cell: "p_note" }, style: { badge: { icon: "flag", label: "Late" } } };
    await draw({ formatRules: [rule] } as unknown as Partial<ViewConfig>);
    await edit(at("r2", NOTE), "Late");
    expect(one("[data-format-badge]")).toBeDefined();
    expect(focused()).toEqual(["r2", NOTE, 0]);
  });
});

describe("a row that leaves while the focus is somewhere else", () => {
  const without = (id: string) => (rows: DatabaseRow[]) => rows.filter((r) => r.id !== id);

  it("moves the focus when the cell has it, whoever made the change", async () => {
    await draw();
    await focus(at("r2", NOTE));
    await changedElsewhere(without("r2"));
    expect(focused()).toEqual(["r3", NOTE, 0]);
  });

  it("does not take it from a button outside the table, or from the page after a click beside it", async () => {
    await draw();
    await focus(at("r2", NOTE));
    const elsewhere = page.body.appendChild(page.createElement("button"));
    await focus(elsewhere);
    await changedElsewhere(without("r2"));
    expect(focused()).toBe("BUTTON");
    expect(page.activeElement === elsewhere).toBe(true);

    await focus(at("r3", NOTE));
    await act(async () => {
      page.activeElement = page.body;
      tell(at("r3", NOTE), "onBlur", null);
    });
    await changedElsewhere(without("r3"));
    expect(focused()).toBe("the page");
  });

  it("does not move to the next row after a tick with the mouse, where Space would tick that one unseen", async () => {
    await draw({ filters: [{ propertyId: "p_done", operator: "unchecked" }] } as Partial<ViewConfig>);
    mouse = true;
    const box = at("r2", DONE).querySelector("input")!;
    await focus(box);
    await act(async () => propsOf(box).onChange({ target: { checked: true } }));
    await settled();
    expect(rowsOf()).toEqual(["r1", "r3"]);
    expect(focused()).toBe("the page");
  });

  it("moves it once a key was pressed on a cell that was clicked", async () => {
    await draw({ filters: [{ propertyId: "p_done", operator: "unchecked" }] } as Partial<ViewConfig>);
    mouse = true;
    await focus(at("r2", DONE));
    await press(at("r2", DONE), " ");
    expect(focused()).toEqual(["r3", DONE, 0]);
  });

  it("does not take what is being typed into the cell of another row", async () => {
    // Still there, but not in this view: a text typed in a row that was deleted is refused, and the message has the focus.
    await draw({ filters: [{ propertyId: "p_done", operator: "unchecked" }] } as Partial<ViewConfig>);
    await typeInto(at("r2", NOTE), "Pai");
    await changedElsewhere((rows) => rows.map((r) => (r.id === "r2" ? { ...r, values: { ...r.values, p_done: true } } : r)));
    expect(rowsOf()).toEqual(["r1", "r3"]);
    expect(focused()).toBe("the page");
  });
});

describe("the page while the focus moves on from a row that is gone", () => {
  const without = (id: string) => (rows: DatabaseRow[]) => rows.filter((r) => r.id !== id);
  /** What the page was scrolled to. */
  let scrolledTo: FakeNode[];
  beforeEach(() => {
    scrolledTo = [];
    const { focus } = FakeNode.prototype;
    Object.assign(FakeNode.prototype, {
      // As a browser does, unless it is told not to.
      focus(this: FakeNode, how?: FocusOptions) {
        if (!how?.preventScroll) scrolledTo.push(this);
        focus.call(this);
      },
      scrollIntoView(this: FakeNode) {
        scrolledTo.push(this);
      },
    });
  });
  afterEach(() => {
    delete (FakeNode.prototype as unknown as Record<string, unknown>).scrollIntoView;
  });

  it("stays where it was read to when somebody else took the row away", async () => {
    await draw();
    await focus(at("r1", NOTE));
    // The last key in the table may be long ago.
    await press(at("r1", NOTE), "ArrowDown");
    scrolledTo = [];
    await changedElsewhere(without("r2"));
    expect(focused()).toEqual(["r3", NOTE, 0]);
    expect(scrolledTo.length).toBe(0);
  });

  it("stays there too after an edit that is long saved", async () => {
    await draw();
    await edit(at("r2", NOTE), "Paint");
    await changedElsewhere((rows) => rows);
    scrolledTo = [];
    await changedElsewhere(without("r2"));
    expect(focused()).toEqual(["r3", NOTE, 0]);
    expect(scrolledTo.length).toBe(0);
  });

  it("follows the person's own edit", async () => {
    await draw({ filters: [{ propertyId: "p_title", operator: "contains", value: "Garden" }] } as Partial<ViewConfig>);
    const field = await typeInto(at("r1", TITLE), "Shed");
    scrolledTo = [];
    await press(field, "Enter");
    expect(focused()).toEqual(["r3", TITLE, 0]);
    expect(scrolledTo.at(-1) === at("r3", TITLE)).toBe(true);
  });

  it("follows it also where the server picks the rows, which leaves the row out of its next answer", async () => {
    await draw();
    (server.data as DatabaseData).slice = { viewId: "v1", shown: 50, total: 3 } as DatabaseData["slice"];
    await changedElsewhere((rows) => rows);
    await edit(at("r1", NOTE), "Done");
    expect(focused()).toEqual(["r1", NOTE, 0]);
    scrolledTo = [];
    await changedElsewhere(without("r1"));
    expect(focused()).toEqual(["r2", NOTE, 0]);
    expect(scrolledTo.at(-1) === at("r2", NOTE)).toBe(true);
  });
});

describe("a cell whose column is gone while its row is still shown", () => {
  /** Somebody else deletes the last columns, read by the next poll. */
  const cutTo = (columns: number, change: (rows: DatabaseRow[]) => DatabaseRow[] = (rows) => rows) => {
    const data = server.data as DatabaseData;
    data.properties = data.properties.slice(0, columns);
    return changedElsewhere(change);
  };

  it("leaves the focus on the last column of that row", async () => {
    await draw();
    await focus(at("r2", TAG));
    await cutTo(4);
    expect(page.activeElement === at("r2", KIND)).toBe(true);
    // Also when more than one is gone.
    await cutTo(2);
    expect(page.activeElement === at("r2", NOTE)).toBe(true);
  });

  it("leaves it on the last column of the next row when the row is gone too", async () => {
    await draw();
    await focus(at("r2", TAG));
    await cutTo(3, (rows) => rows.filter((r) => r.id !== "r2"));
    expect(page.activeElement === at("r3", DONE)).toBe(true);
  });

  it("goes to the magnifier only when no row is left", async () => {
    await draw();
    await focus(at("r2", TAG));
    await cutTo(4, () => []);
    expect(focused()).toBe("the magnifier");
  });
});

describe("typing on a cell the focus came to by itself", () => {
  const without = (id: string) => (rows: DatabaseRow[]) => rows.filter((r) => r.id !== id);
  const notes = () => [row("r1", "First", { p_note: "Draft 1", p_kind: "a" }), row("r2", "Second", { p_note: "Draft 2", p_kind: "a" }), row("r3", "Third", { p_note: "Draft 3", p_kind: "b" })];
  const stored = (id: string) => (server.data as DatabaseData).rows.find((r) => r.id === id)!.values;
  /** The field open in a note. */
  const field = () => rowsOf().flatMap((id) => at(id!, NOTE).querySelectorAll("input"))[0];
  /** How the focus was given, each time. */
  let given: unknown[];
  beforeEach(() => {
    given = [];
    const { focus } = FakeNode.prototype;
    Object.assign(FakeNode.prototype, {
      focus(this: FakeNode, how?: FocusOptions) {
        given.push(how);
        focus.call(this);
      },
    });
  });
  /** Somebody else deletes the second row while its note has the focus, reached with an arrow key. */
  async function taken() {
    await draw({}, { rows: notes() });
    await focus(at("r1", NOTE));
    await press(at("r1", NOTE), "ArrowDown");
    await changedElsewhere(without("r2"));
    expect(focused()).toEqual(["r3", NOTE, 0]);
  }
  const drawAnew = async () => {
    await act(async () => root!.unmount());
    client.clear();
  };

  it("does not replace its value, and the ring shows where the focus is", async () => {
    await taken();
    expect(given.at(-1)).toEqual({ preventScroll: true, focusVisible: true });
    // A capital letter comes with its Shift, a space between the words.
    for (const key of ["7", "7", "Shift", "A", " ", "b"]) {
      await press(page.activeElement, key);
      expect(field(), key).toBeUndefined();
    }
    await press(page.activeElement, "Enter");
    // Enter opens the field, with the value that the row has.
    expect(propsOf(field()!).value).toBe("Draft 3");
    await press(field()!, "Enter");
    expect(stored("r3").p_note).toBe("Draft 3");
    // From here on it is the person's cell.
    await press(at("r3", NOTE), "9");
    expect(propsOf(field()!).value).toBe("9");
  });

  it("does not search the options of one either", async () => {
    await draw({}, { rows: notes() });
    await focus(at("r2", KIND));
    await changedElsewhere(without("r2"));
    await press(at("r3", KIND), "i");
    expect(one(".nt-pop")).toBeUndefined();
  });

  it("works as before after an arrow key, also one that leads nowhere", async () => {
    await taken();
    await press(at("r3", NOTE), "ArrowDown");
    expect(focused()).toEqual(["r3", NOTE, 0]);
    await press(at("r3", NOTE), "7");
    expect(propsOf(field()!).value).toBe("7");
    await drawAnew();

    await taken();
    await press(at("r3", NOTE), "ArrowUp");
    await press(at("r1", NOTE), "7");
    expect(propsOf(field()!).value).toBe("7");
  });

  it("works as before once the person has come back to the cell, but not after another window", async () => {
    await taken();
    const cell = at("r3", NOTE);
    // To another window and back: the page keeps what has the focus.
    await act(async () => {
      tell(cell, "onBlur", null);
      tell(cell, "onFocus", null);
    });
    await press(cell, "7");
    expect(field()).toBeUndefined();
    const elsewhere = page.body.appendChild(page.createElement("button"));
    await focus(elsewhere);
    await focus(cell);
    await press(cell, "7");
    expect(propsOf(field()!).value).toBe("7");
  });

  it("works as before after a click on the cell", async () => {
    await taken();
    await act(async () => click(at("r3", NOTE)));
    await press(field()!, "Escape");
    await press(at("r3", NOTE), "7");
    expect(propsOf(field()!).value).toBe("7");
  });

  it("waits also when the next row is taken away, or drawn anew, before a key was pressed", async () => {
    await taken();
    await changedElsewhere(without("r3"));
    expect(focused()).toEqual(["r1", NOTE, 0]);
    await press(at("r1", NOTE), "7");
    expect(field()).toBeUndefined();
    await drawAnew();

    await draw({ groupBy: "p_kind" } as Partial<ViewConfig>, { rows: notes() });
    await focus(at("r2", NOTE));
    await changedElsewhere(without("r2"));
    await changedElsewhere((rows) => rows.map((r) => ({ ...r, values: { ...r.values, p_kind: r.id === "r3" ? "a" : "b" } })));
    expect(focused()).toEqual(["r3", NOTE, 0]);
    await press(at("r3", NOTE), "7");
    expect(field()).toBeUndefined();
  });

  it.each(["deleted", "hidden"])("waits too on the next column of the same row when somebody else has the cell's own %s", async (way) => {
    const MORE = NOTE + 1;
    const columns = [...properties.slice(0, MORE), { id: "p_more", name: "More", type: "text", config: {}, position: 2 }, ...properties.slice(MORE)];
    await draw({}, { rows: notes().map((r) => ({ ...r, values: { ...r.values, p_more: "Keep me" } })), columns });
    await focus(at("r1", NOTE));
    await press(at("r1", NOTE), "ArrowDown");
    const next = at("r2", MORE);
    const data = server.data as DatabaseData;
    if (way === "deleted") data.properties = data.properties.filter((p) => p.id !== "p_note");
    else data.views[0]!.config = { columns: columns.map(({ id }) => ({ propertyId: id, hidden: id === "p_note" })) };
    await changedElsewhere((rows) => rows);
    // It stands at the place of the cell that is gone.
    expect(at("r2", NOTE) === next && page.activeElement === next).toBe(true);
    await press(next, "7");
    expect(propsOf(field() ?? next).value).toBeUndefined();
    await press(next, "Enter");
    expect(propsOf(field()!).value).toBe("Keep me");
    await press(field()!, "Enter");
    expect(stored("r2").p_more).toBe("Keep me");
  });

  it("works as before after an arrow key there too", async () => {
    const columns = [...properties.slice(0, NOTE), { id: "p_first", name: "First", type: "text", config: {}, position: 1 }, ...properties.slice(NOTE)];
    await draw({}, { rows: notes(), columns });
    await focus(at("r1", NOTE));
    await press(at("r1", NOTE), "ArrowDown");
    const data = server.data as DatabaseData;
    data.properties = data.properties.filter((p) => p.id !== "p_first");
    await changedElsewhere((rows) => rows);
    expect(page.activeElement === at("r2", NOTE)).toBe(true);
    await press(at("r2", NOTE), "ArrowDown");
    await press(at("r3", NOTE), "7");
    expect(propsOf(field()!).value).toBe("7");
  });

  it("waits too after the person's own edit took the row away", async () => {
    await draw({ filters: [{ propertyId: "p_note", operator: "contains", value: "Draft" }] } as Partial<ViewConfig>, { rows: notes() });
    await edit(at("r1", NOTE), "Done");
    expect(focused()).toEqual(["r2", NOTE, 0]);
    await press(at("r2", NOTE), "7");
    expect(field()).toBeUndefined();
    expect(stored("r2").p_note).toBe("Draft 2");
  });

  it("is not held back on the same cell drawn anew", async () => {
    const rule = { id: "f1", condition: { propertyId: "p_note", operator: "is", value: "Late" }, target: { cell: "p_note" }, style: { badge: { icon: "flag", label: "Late" } } };
    await draw({ formatRules: [rule] } as unknown as Partial<ViewConfig>, { rows: notes() });
    await edit(at("r2", NOTE), "Late");
    expect(focused()).toEqual(["r2", NOTE, 0]);
    await press(at("r2", NOTE), "7");
    expect(propsOf(field()!).value).toBe("7");
  });

  it("is not held back where the person moved the focus", async () => {
    await draw({}, { rows: notes() });
    await focus(at("r1", NOTE));
    await press(at("r1", NOTE), "ArrowDown");
    // Another row goes, the cell stays.
    await changedElsewhere(without("r3"));
    await press(at("r2", NOTE), "7");
    expect(propsOf(field()!).value).toBe("7");
  });
});

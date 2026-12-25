import { act, StrictMode, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sliceDatabase, t, type CellValue, type DatabaseData, type DatabaseRow, type DatabaseViewInfo, type ViewConfig, type ViewOwner } from "@whispmind/shared";
import { FakeDocument, FakeNode, press as click, propsOf } from "./fakeDom";

// Two people in one database: what one of them has open, typed, ticked or made wider when the other's change arrives,
// and when the answers of a slow server cross. The table is drawn for real over a server that takes the changes.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      data: null as unknown,
      /** Counts the changes: each gives its row a newer time. */
      clock: 0,
      sent: [] as { path: string; method?: string; body?: unknown }[],
      /** How often the database was read. */
      reads: 0,
      alerts: [] as string[],
      questions: [] as string[],
      /** What the person's answer to a question waits for. */
      question: null as null | (() => Promise<void>),
      /** What the answer to a saved cell waits for, and what a read waits for: both hold what the server had before. */
      answer: null as null | (() => Promise<void>),
      read: null as null | (() => Promise<void>),
      /** What a saved cell waits for on its way there: the server has the old value until then. */
      arrival: null as null | (() => Promise<void>),
      /** What the server says of a change it does not take, and as what. */
      refuses: null as null | string,
      refusal: { status: 400, code: "invalid_input" },
      /** Whether steps of the database's automations ran for a change. */
      automationsRan: false,
    },
  };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  showAlert: async (message: string) => void server.alerts.push(message),
  askConfirm: async (message: string) => {
    server.questions.push(message);
    await server.question?.();
    return true;
  },
}));
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    isOnline: () => true,
    useOnline: () => true,
    api: async (path: string, init: { method?: string; body?: Record<string, never> } = {}) => {
      if (init.method) server.sent.push({ path, method: init.method, body: init.body });
      const data = server.data as DatabaseData;
      const [, rowId] = /\/rows\/([^/]+)$/.exec(path) ?? [];
      const [, viewId] = /\/views\/([^/]+)$/.exec(path) ?? [];
      if (init.method === "PATCH" && rowId) {
        await server.arrival?.();
        const row = data.rows.find((r) => r.id === rowId);
        if (!row) throw new real.ApiError(404, "not_found", "Not found");
        if (server.refuses) throw new real.ApiError(server.refusal.status, server.refusal.code, server.refuses);
        change(row, init.body!.values);
        const answer = structuredClone({ row, related: {}, people: {}, automationsRan: server.automationsRan });
        await server.answer?.();
        return answer;
      }
      if (init.method === "POST" && path.endsWith("/rows")) {
        const made = row("new", init.body!.values, "");
        data.rows = [...data.rows, made];
        const answer = structuredClone({ row: made, related: {}, people: {} });
        await server.answer?.();
        return answer;
      }
      if (init.method === "PATCH" && viewId) {
        const view = data.views.find((v) => v.id === viewId)!;
        view.config = { ...view.config, ...(init.body!.configPatch as ViewConfig) };
      }
      // The row opened as a page, or in the side panel.
      if (!init.method && rowId) return structuredClone({ properties: data.properties, row: stored(rowId), role: "editor", propertiesEditable: true, people: {}, related: {}, rollupTargets: {} });
      if (path.endsWith("/rows/delete")) data.rows = data.rows.filter((r) => !(init.body!.ids as string[]).includes(r.id));
      return {};
    },
    apiIfChanged: async (path: string) => {
      server.reads++;
      const data = structuredClone(server.data) as DatabaseData;
      const query = new URL(path, "http://localhost").searchParams;
      // A linked view asks for its first rows, or for every row.
      const database = query.has("view") ? sliceDatabase(data, { ...data, me: "u1" }, data.views[0], Number(query.get("shown")) || undefined) : data;
      await server.read?.();
      return { data: { database }, etag: null, fromOffline: false, nativeGeneration: 1 };
    },
  };
});
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  // Drawn at the end of the page, as the real one.
  Popover: ({ children }: { children: ReactNode }) => createPortal(<div className="nt-pop">{children}</div>, document.body),
}));

import { Cell } from "../src/database/Cell";
import { DatabaseTable } from "../src/database/DatabaseTable";
import { RowProperties } from "../src/database/RowProperties";
import { claimOfflineData, clearOfflineData, personLeft } from "../src/lib/offline";
import { forgetPlaces } from "../src/lib/scrollMemory";

const plain = { focus: FakeNode.prototype.focus, matches: FakeNode.prototype.matches };
let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

/** Tells an element and what is around it, as React does, that the focus came or went. */
const tell = (target: FakeNode, handler: "onFocus" | "onBlur", relatedTarget: FakeNode | null) => {
  for (let node: FakeNode | null = target; node; node = node.parentNode) propsOf(node)[handler]?.({ target, currentTarget: node, relatedTarget });
};

beforeEach(async () => {
  // The first entry of every router here has the same key, and would bring the words of the test before.
  forgetPlaces();
  Object.assign(server, { data: null, clock: 0, sent: [], reads: 0, alerts: [], questions: [], question: null, answer: null, read: null, arrival: null, refuses: null, refusal: { status: 400, code: "invalid_input" }, automationsRan: false });
  page = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" }, mutations: { networkMode: "always" } } });
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
    getAnimations: () => [],
    matches(this: FakeNode, selector: string) {
      return selector === ":focus-visible" ? true : plain.matches.call(this, selector);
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
  vi.stubGlobal("indexedDB", {});
  // As the app does before it draws anything.
  await claimOfflineData("u1");
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  Object.assign(FakeNode.prototype, plain);
  for (const added of ["getBoundingClientRect", "getAnimations"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

// Waits by turns, not only by the clock: what a save sets off comes one timer after the other, and on a busy machine
// a single timer of 5 ms can be over before them.
const settled = () =>
  act(async () => {
    await new Promise((done) => setTimeout(done, 5));
    for (let turn = 0; turn < 10; turn++) await new Promise((done) => setTimeout(done, 0));
  });

const TAGS = ["Aa", "Bb", "Cc"].map((name) => ({ id: name, name, color: "gray" }));
const KINDS = [
  { id: "in", name: "Indoors", color: "gray" },
  { id: "out", name: "Outdoors", color: "green" },
];
const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_note", name: "Note", type: "text", config: {}, position: 1 },
  { id: "p_num", name: "Num", type: "number", config: {}, position: 2 },
  { id: "p_tags", name: "Tags", type: "multi_select", config: { options: TAGS }, position: 3 },
  { id: "p_kind", name: "Kind", type: "select", config: { options: KINDS }, position: 4 },
  { id: "p_day", name: "Day", type: "date", config: {}, position: 5 },
];
const timeOf = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const row = (id: string, values: DatabaseRow["values"] = {}, title = id) =>
  ({ id, title, icon: null, cover: null, coverPosition: 50, values, createdAt: timeOf(0), updatedAt: timeOf(0), createdBy: "u2" }) as DatabaseRow;
/** r1 to r8, whose number is that of the row. */
const eight = () => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => row(`r${n}`, { p_num: n }));
const viewOf = (id: string, config: Partial<ViewConfig> = {}) => ({ id, name: id, type: "table", config, position: 0 }) as unknown as DatabaseViewInfo;
/** The rows whose number is above `value`. */
const above = (value: number) => ({ filters: [{ propertyId: "p_num", operator: "gt", value }] }) as unknown as Partial<ViewConfig>;

/** Changes some cells of a row the server has. */
function change(at: DatabaseRow, values: Record<string, CellValue>) {
  const { p_title, ...others } = values;
  if (p_title !== undefined) at.title = String(p_title ?? "");
  Object.assign(at.values, others);
  at.updatedAt = timeOf(++server.clock);
}
const database = () => server.data as DatabaseData;
const stored = (rowId: string) => database().rows.find((r) => r.id === rowId)!;

/**
 * Draws the database, as the app does when it is developed if `strict`: every effect is then undone and done again.
 * `shown`: something else over the same database.
 */
async function draw({ rows = eight(), views = [viewOf("v1")], columns = properties as object[], strict = false, owner = null as ViewOwner | null, shown = null as ReactNode } = {}) {
  server.data = { id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties: columns, views, rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null };
  if (owner) Object.assign(server.data as object, { linked: { ...owner, canEditViews: true } });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  const app = (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        {shown ?? <DatabaseTable id="db1" owner={owner} />}
      </MemoryRouter>
    </QueryClientProvider>
  );
  await act(async () => root!.render(strict ? <StrictMode>{app}</StrictMode> : app));
  await settled();
}

const all = (selector: string) => page.body.querySelectorAll(selector);
const shownRows = () => all("[data-row-id]").map((n) => n.getAttribute("data-row-id"));
const lineOf = (rowId: string) => all("[data-row-id]").find((n) => n.getAttribute("data-row-id") === rowId)!;
const slot = (rowId: string, propId: string) => lineOf(rowId).querySelectorAll("[data-nav-col]").find((n) => n.getAttribute("data-nav-col") === propId)!;
const cell = (rowId: string, propId: string) => slot(rowId, propId).querySelector("[data-nav-cell]")!;
const field = (rowId: string, propId: string) => cell(rowId, propId).querySelector("input");
const button = (words: string) => all("button").find((n) => n.textContent.trim() === words);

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
    for (let node: FakeNode | null = on; node && !e.stopped; node = node.parentNode) {
      e.currentTarget = node;
      propsOf(node).onKeyDown?.(e);
    }
  });
  await settled();
}
/** Opens the field of a cell with Enter, or with the character typed on it. */
async function open(rowId: string, propId: string, key = "Enter") {
  await act(async () => cell(rowId, propId).focus());
  await press(cell(rowId, propId), key);
  return field(rowId, propId)!;
}
const write = (into: FakeNode, text: string) => act(async () => void propsOf(into).onChange({ target: { value: text } }));
/** The focus goes elsewhere: with Tab, or a click. */
async function leave() {
  await act(async () => {
    const left = page.activeElement;
    page.activeElement = page.body;
    tell(left, "onBlur", null);
  });
  await settled();
}
/** What the next poll does. */
async function poll() {
  await act(async () => client.refetchQueries({ queryKey: ["database", "db1"] }));
  await settled();
}
/** Somebody else's change of a row, read by the next poll. */
async function changedElsewhere(rowId: string, values: Record<string, CellValue>) {
  change(stored(rowId), values);
  await poll();
}
/** The cells saved, in the order they were sent. */
const saves = () => server.sent.filter((s) => s.method === "PATCH" && s.path.includes("/rows/")).map((s) => [s.path.split("/").at(-1), (s.body as { values: unknown }).values]);
/** Holds back answers. Each is let go on its own, by its place in the order they were asked for. */
function hold(which: "answer" | "read" | "question" | "arrival") {
  const waiting: (() => void)[] = [];
  server[which] = () => new Promise((done) => waiting.push(done));
  return async (index: number) => {
    await act(async () => waiting[index]!());
    await settled();
  };
}
/**
 * The page is closed, loaded anew or left for another address. Returns what was sent in time: a browser goes on until
 * nothing more can be done at once, and waits for no timer.
 */
async function pageGoes() {
  let inTime: unknown[] = [];
  await act(async () => {
    window.dispatchEvent(new Event("pagehide"));
    for (let i = 0; i < 100; i++) await null;
    inTime = saves();
  });
  await settled();
  return inTime;
}
/** The browser has kept the page, and shows it again. */
const pageIsBack = () => act(async () => void window.dispatchEvent(new Event("pageshow")));
const tab = async (name: string) => {
  await act(async () => click(all("[role='tab']").find((n) => n.textContent.trim() === name)));
  await settled();
};

describe("a field left without typing, after somebody else changed the cell", () => {
  const kinds = [
    ["a text", "p_note", "Draft", "Final"],
    ["a title", "p_title", "Draft", "Final"],
    ["a number", "p_num", 1, 2],
  ] as const;
  const now = (propId: string) => (propId === "p_title" ? stored("r1").title : stored("r1").values[propId]);
  const start = async (propId: string, value: CellValue) => {
    await draw({ rows: [propId === "p_title" ? row("r1", {}, String(value)) : row("r1", { [propId]: value })] });
    return open("r1", propId);
  };

  it.each(kinds)("sends nothing, and the cell shows the new value (%s)", async (_, propId, before, after) => {
    for (const how of ["Enter", "Escape", "leaving"]) {
      const opened = await start(propId, before);
      expect(propsOf(opened).value).toBe(String(before));
      await changedElsewhere("r1", { [propId]: after });
      // What the person sees there is not changed under their hands.
      expect(propsOf(field("r1", propId)!).value).toBe(String(before));
      if (how === "leaving") await leave();
      else await press(field("r1", propId)!, how);
      expect(saves(), how).toEqual([]);
      expect(now(propId), how).toBe(after);
      expect(cell("r1", propId).textContent, how).toBe(String(after));
      await act(async () => root!.unmount());
      client.clear();
    }
  });

  it.each(kinds)("still saves what was typed (%s)", async (_, propId, before, after) => {
    await start(propId, before);
    await changedElsewhere("r1", { [propId]: after });
    await write(field("r1", propId)!, "37");
    await leave();
    expect(saves()).toEqual([["r1", { [propId]: propId === "p_num" ? 37 : "37" }]]);
  });

  it("saves a character typed on the cell, which stands in place of the value", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    await open("r1", "p_note", "x");
    await leave();
    expect(saves()).toEqual([["r1", { p_note: "x" }]]);
  });
});

describe("a field with typed text that is taken off the page", () => {
  const rows = () => [row("r1", { p_num: 9, p_kind: "in", p_note: "Draft" }), row("r2", { p_num: 9, p_kind: "out" })];
  const TEXT = "A long text";
  const typing = async (config: Partial<ViewConfig>, strict = false) => {
    await draw({ rows: rows(), views: [viewOf("v1", config)], strict });
    await write(await open("r1", "p_note"), TEXT);
  };

  it.each([false, true])("saves it once when somebody else's change takes the row out of the filter (effects done twice: %s)", async (strict) => {
    await typing(above(5), strict);
    expect(saves()).toEqual([]);
    await changedElsewhere("r1", { p_num: 1 });
    expect(shownRows()).toEqual(["r2"]);
    expect(saves()).toEqual([["r1", { p_note: TEXT }]]);
    expect(stored("r1").values).toMatchObject({ p_note: TEXT, p_num: 1 });
    await poll();
    expect(saves()).toHaveLength(1);
    expect(server.alerts).toEqual([]);
  });

  it("saves it once when the row is drawn anew in another group, which shows it", async () => {
    await typing({ groupBy: "p_kind" });
    await changedElsewhere("r1", { p_kind: "out" });
    expect(shownRows()).toEqual(["r1", "r2"]);
    expect(field("r1", "p_note")).toBeNull();
    expect(cell("r1", "p_note").textContent).toBe(TEXT);
    expect(saves()).toEqual([["r1", { p_note: TEXT }]]);
  });

  it("saves it when the whole table goes", async () => {
    await typing({});
    await act(async () => root!.unmount());
    root = null;
    await settled();
    expect(saves()).toEqual([["r1", { p_note: TEXT }]]);
  });

  it("says so when the row is gone for good", async () => {
    await typing({});
    database().rows = database().rows.filter((r) => r.id !== "r1");
    await poll();
    expect(saves()).toHaveLength(1);
    expect(server.alerts).toEqual([t("error.rowGone")]);
  });

  it("sends nothing of a text given up with Escape", async () => {
    await typing(above(5));
    await press(field("r1", "p_note")!, "Escape");
    await changedElsewhere("r1", { p_num: 1 });
    expect(shownRows()).toEqual(["r2"]);
    expect(saves()).toEqual([]);
    expect(stored("r1").values.p_note).toBe("Draft");
  });

  it.each(["Enter", "leaving"])("sends nothing more of a text saved before (%s)", async (how) => {
    await typing(above(5));
    if (how === "leaving") await leave();
    else await press(field("r1", "p_note")!, how);
    expect(saves()).toHaveLength(1);
    await changedElsewhere("r1", { p_num: 1 });
    expect(shownRows()).toEqual(["r2"]);
    expect(saves()).toEqual([["r1", { p_note: TEXT }]]);
  });

  it("sends nothing when nothing was typed, or no number in a number cell", async () => {
    await draw({ rows: rows(), views: [viewOf("v1", above(5))] });
    await open("r1", "p_note");
    await changedElsewhere("r1", { p_num: 1, p_note: "Final" });
    expect(shownRows()).toEqual(["r2"]);
    await write(await open("r2", "p_num"), "soon");
    await changedElsewhere("r2", { p_num: 2 });
    expect(shownRows()).toEqual([]);
    expect(saves()).toEqual([]);
    expect(stored("r1").values.p_note).toBe("Final");
    expect(server.alerts).toEqual([]);
  });

  it("sends nothing of a character just typed on a cell while its field stays, though effects are done twice", async () => {
    await draw({ rows: rows(), strict: true });
    await open("r1", "p_note", "x");
    expect(propsOf(field("r1", "p_note")!).value).toBe("x");
    expect(saves()).toEqual([]);
    await press(field("r1", "p_note")!, "Escape");
    expect(saves()).toEqual([]);
    expect(cell("r1", "p_note").textContent).toBe("Draft");
  });
});

describe("a text in an open cell as the page is closed or loaded anew", () => {
  const start = (...options: Parameters<typeof draw>) => draw({ rows: [row("r1", { p_num: 9, p_note: "Draft" })], ...options[0] });

  it.each([
    ["a text", "p_note", "Final", "Final"],
    ["a title", "p_title", "Final", "Final"],
    ["a number", "p_num", "12", 12],
  ])("is saved, in time and once (%s)", async (_, propId, typed, value) => {
    await start();
    await write(await open("r1", propId), typed);
    expect(await pageGoes()).toEqual([["r1", { [propId]: value }]]);
    // Some browsers also take the focus from the field, others don't. And the page may be kept, and shown again.
    await leave();
    await pageIsBack();
    expect(saves()).toHaveLength(1);
    expect(field("r1", propId)).toBeNull();
    expect(cell("r1", propId).textContent).toBe(typed);
  });

  it("is not saved a second time when the field was left just before", async () => {
    await start();
    await write(await open("r1", "p_note"), "Final");
    await leave();
    await pageGoes();
    expect(saves()).toEqual([["r1", { p_note: "Final" }]]);
  });

  it("is not saved once it was given up with Escape", async () => {
    await start();
    await write(await open("r1", "p_note"), "Final");
    await press(field("r1", "p_note")!, "Escape");
    await pageGoes();
    expect(saves()).toEqual([]);
  });

  it("is not saved when it is no number, or as the field opened with it", async () => {
    await start();
    await write(await open("r1", "p_num"), "soon");
    await pageGoes();
    await pageIsBack();
    expect(propsOf(field("r1", "p_num")!).value).toBe("soon");
    await press(field("r1", "p_num")!, "Escape");
    await open("r1", "p_note");
    await pageGoes();
    expect(saves()).toEqual([]);
    expect(server.alerts).toEqual([]);
  });

  /** The first cell of the row opened as a page, whose cells are in no table. */
  const inPage = () => all("[role='gridcell']")[0]!;
  const typeInPage = async (text: string) => {
    await act(async () => click(inPage()));
    await write(inPage().querySelector("input")!, text);
  };

  it("is saved, in time and once, on the page of a row and in the side panel too", async () => {
    await start({ shown: <RowProperties databaseId="db1" rowId="r1" /> });
    await typeInPage("Final");
    expect(await pageGoes()).toEqual([["r1", { p_note: "Final" }]]);
    await pageIsBack();
    expect(inPage().textContent).toBe("Final");
    expect(saves()).toHaveLength(1);
  });

  it("is not saved as somebody else, who has signed in in another tab: this one is then loaded anew", async () => {
    await start();
    await write(await open("r1", "p_note"), "Final");
    personLeft();
    await pageGoes();
    expect(saves()).toEqual([]);
    expect(server.alerts).toEqual([]);
  });

  it("is not saved as somebody else either where it is no cell of a row, as a column's default value", async () => {
    const changes: CellValue[] = [];
    const one = <Cell prop={properties[1] as never} value="Draft" rowId="" people={{}} editable variant="panel" onChange={(value) => changes.push(value)} />;
    await start({ shown: one });
    await typeInPage("Mine");
    await pageGoes();
    expect(changes).toEqual(["Mine"]);
    await pageIsBack();
    await typeInPage("Mine too");
    personLeft();
    await pageGoes();
    expect(changes).toEqual(["Mine"]);
  });
});

describe("saves and reads of a slow server that cross", () => {
  const option = (name: string) => all("[role='option']").find((o) => o.textContent.includes(name))!;
  const tick = async (name: string) => {
    await act(async () => void propsOf(option(name)).onClick({ target: option(name), currentTarget: option(name), stopPropagation: () => {} }));
    await settled();
  };
  const ticked = () => all("[role='option']").filter((o) => o.getAttribute("aria-selected") === "true").map((o) => o.textContent);
  const openTags = async () => {
    await act(async () => cell("r1", "p_tags").focus());
    await press(cell("r1", "p_tags"), "Enter");
  };

  it("keep every one of three quick ticks", async () => {
    await draw({ rows: [row("r1")] });
    const answer = hold("answer");
    await openTags();
    await tick("Aa");
    await tick("Bb");
    await answer(0);
    // The answer to the first knows nothing of the second, which is still being saved.
    expect(ticked()).toEqual(["Aa", "Bb"]);
    await tick("Cc");
    await answer(1);
    expect(ticked()).toEqual(["Aa", "Bb", "Cc"]);
    await answer(2);
    expect(stored("r1").values.p_tags).toEqual(["Aa", "Bb", "Cc"]);
    expect(ticked()).toEqual(["Aa", "Bb", "Cc"]);
  });

  it("keep the later one, also while the one before it is answered and it is not", async () => {
    await draw({ rows: [row("r1")] });
    const answer = hold("answer");
    await openTags();
    await tick("Aa");
    await tick("Bb");
    await answer(0);
    expect(ticked()).toEqual(["Aa", "Bb"]);
    await answer(1);
    expect(ticked()).toEqual(["Aa", "Bb"]);
  });

  it("keep what is being saved in another cell of the row, its title too, and take the rest from the answer", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft", p_num: 1 }), row("r2", { p_note: "Draft" })] });
    const answer = hold("answer");
    const save = async (rowId: string, propId: string, text: string) => {
      await write(await open(rowId, propId), text);
      await press(field(rowId, propId)!, "Enter");
    };
    // Somebody else's, not read yet: the answer brings it.
    change(stored("r1"), { p_num: 5 });
    await save("r1", "p_note", "Final");
    await save("r1", "p_title", "Shed");
    await save("r2", "p_note", "Path");
    await answer(0);
    expect(["p_title", "p_note", "p_num"].map((id) => cell("r1", id).textContent)).toEqual(["Shed", "Final", "5"]);
    expect(cell("r2", "p_note").textContent).toBe("Path");
    await answer(1);
    await answer(2);
    expect(["p_title", "p_note", "p_num"].map((id) => cell("r1", id).textContent)).toEqual(["Shed", "Final", "5"]);
  });

  it("show the saved value, not the older one of a read that was on its way", async () => {
    await draw({ rows: [row("r1", { p_note: "Old" })] });
    const read = hold("read");
    let reading!: Promise<unknown>;
    await act(async () => void (reading = client.refetchQueries({ queryKey: ["database", "db1"] })));
    await write(await open("r1", "p_note"), "New");
    await press(field("r1", "p_note")!, "Enter");
    expect(cell("r1", "p_note").textContent).toBe("New");
    await read(0);
    await act(async () => void (await reading));
    expect(cell("r1", "p_note").textContent).toBe("New");
    expect(stored("r1").values.p_note).toBe("New");
    // The read that was given up is made again, once the server has the new value.
    expect(server.reads).toBe(3);
  });

  it("read the other rows all the same when the read that a change of them asked for was given up", async () => {
    await draw({ rows: [row("r1", { p_day: { start: "2026-05-04", end: null } }), row("r2", { p_note: "Before" })] });
    const read = hold("read");
    // A date can move the rows waiting on it, so the answer to its save is followed by a read.
    const day = { start: "2026-05-05", end: null };
    await act(async () => cell("r1", "p_day").focus());
    await press(cell("r1", "p_day"), "Enter");
    await write(all(".nt-pop")[0]!.querySelector("input")!, day.start);
    await settled();
    expect(stored("r1").values.p_day).toEqual(day);
    expect(server.reads).toBe(2);
    change(stored("r2"), { p_note: "After" });
    // Another cell saved before that read is answered.
    await write(await open("r1", "p_note"), "New");
    await press(field("r1", "p_note")!, "Enter");
    expect(server.reads).toBe(3);
    await read(0);
    expect(cell("r2", "p_note").textContent).toBe("Before");
    await read(1);
    expect(cell("r2", "p_note").textContent).toBe("After");
    expect(cell("r1", "p_note").textContent).toBe("New");
  });

  /** Saves a cell with a text field. */
  const save = async (rowId: string, propId: string, text: string) => {
    await write(await open(rowId, propId), text);
    await press(field(rowId, propId)!, "Enter");
  };
  const texts = (rowId: string, ...propIds: string[]) => propIds.map((id) => cell(rowId, id).textContent);
  /** Starts what the next poll does, without waiting for its answer. */
  const startPoll = async () => {
    await act(async () => void client.refetchQueries({ queryKey: ["database", "db1"] }));
    await settled();
  };

  it("keep a change of another cell made before the one that is answered first", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft", p_num: 1 })] });
    const arrive = hold("arrival");
    await save("r1", "p_note", "Final");
    await save("r1", "p_num", "5");
    // The server gets, and answers, the later one first: it has no "Final" yet.
    await arrive(1);
    expect(stored("r1").values).toMatchObject({ p_note: "Draft", p_num: 5 });
    expect(texts("r1", "p_note", "p_num")).toEqual(["Final", "5"]);
    await arrive(0);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Final", "5"]);
    expect(stored("r1").values).toMatchObject({ p_note: "Final", p_num: 5 });
  });

  it("show of two changes of one cell the later, also once another cell of the row is answered before both", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft", p_num: 1 })] });
    const answer = hold("answer");
    await save("r1", "p_note", "Second draft");
    await save("r1", "p_note", "Final");
    await save("r1", "p_num", "5");
    await answer(1);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Final", "5"]);
    await poll();
    expect(texts("r1", "p_note", "p_num")).toEqual(["Final", "5"]);
    // The later one is sent now.
    await answer(0);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Final", "5"]);
    await answer(2);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Final", "5"]);
  });

  it("show what is being saved, its title too, over a read that knows nothing of it yet", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft", p_num: 1 }, "Boat"), row("r2", { p_note: "Before" })] });
    const arrive = hold("arrival");
    await save("r1", "p_note", "Final");
    await save("r1", "p_title", "Shed");
    // Read by the next poll, with somebody else's changes.
    change(stored("r1"), { p_num: 7 });
    await changedElsewhere("r2", { p_note: "After" });
    expect(stored("r1").values.p_note).toBe("Draft");
    expect(texts("r1", "p_title", "p_note", "p_num")).toEqual(["Shed", "Final", "7"]);
    expect(texts("r2", "p_note")).toEqual(["After"]);
    await arrive(0);
    await arrive(1);
    expect(texts("r1", "p_title", "p_note", "p_num")).toEqual(["Shed", "Final", "7"]);
  });

  it("show the saved value when a read made before the server had it is answered after the save", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" }), row("r2", { p_note: "Before" })] });
    const arrive = hold("arrival");
    const read = hold("read");
    await save("r1", "p_note", "Final");
    await startPoll();
    expect(server.reads).toBe(2);
    change(stored("r2"), { p_note: "After" });
    await arrive(0);
    await read(0);
    expect(texts("r1", "p_note")).toEqual(["Final"]);
    // It is made again, and brings what others have changed.
    expect(server.reads).toBe(3);
    expect(texts("r2", "p_note")).toEqual(["Before"]);
    await read(1);
    expect(texts("r1", "p_note")).toEqual(["Final"]);
    expect(texts("r2", "p_note")).toEqual(["After"]);
  });

  it("show what the server made of a saved value, not what was sent, as soon as that is read", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft", p_num: 1 })] });
    server.automationsRan = true;
    const read = hold("read");
    await save("r1", "p_note", "Final");
    // The answer is there, and the read that follows it is under way: the save is over all the same.
    expect(server.reads).toBe(2);
    change(stored("r1"), { p_note: "Filed", p_num: 2 });
    server.automationsRan = false;
    await save("r1", "p_num", "3");
    expect(texts("r1", "p_note", "p_num")).toEqual(["Filed", "3"]);
    expect(server.reads).toBe(3);
    await read(1);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Filed", "3"]);
  });

  it("show what somebody else made of the cell after the save, though that is read before the save is answered", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const answer = hold("answer");
    await save("r1", "p_note", "Final");
    await changedElsewhere("r1", { p_note: "Filed" });
    // The server may not have had the save when it answered the read.
    expect(texts("r1", "p_note")).toEqual(["Final"]);
    await answer(0);
    expect(texts("r1", "p_note")).toEqual(["Filed"]);
  });

  it("show the value the server has once a change is refused, and keep another one under way", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft", p_num: 1 })] });
    const arrive = hold("arrival");
    await save("r1", "p_note", "Final");
    await save("r1", "p_num", "5");
    server.refuses = "Too long";
    await arrive(0);
    expect(server.alerts).toEqual(["Too long"]);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Draft", "5"]);
    server.refuses = null;
    await arrive(1);
    expect(texts("r1", "p_note", "p_num")).toEqual(["Draft", "5"]);
  });

  it("show the earlier of two changes of a cell once the later is refused", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const arrive = hold("arrival");
    await save("r1", "p_note", "Final");
    await save("r1", "p_note", "Too long a text");
    await arrive(0);
    expect(stored("r1").values.p_note).toBe("Final");
    expect(texts("r1", "p_note")).toEqual(["Too long a text"]);
    server.refuses = "Too long";
    await arrive(1);
    expect(server.alerts).toEqual(["Too long"]);
    expect(texts("r1", "p_note")).toEqual(["Final"]);
  });

  it("lose none of three quick ticks when the first takes longest on its way", async () => {
    await draw({ rows: [row("r1")] });
    const took = [40, 20, 1];
    server.arrival = () => new Promise((done) => setTimeout(done, took.shift()));
    await openTags();
    for (const name of ["Aa", "Bb", "Cc"]) await tick(name);
    expect(ticked()).toEqual(["Aa", "Bb", "Cc"]);
    await act(async () => void (await new Promise((done) => setTimeout(done, 120))));
    expect(stored("r1").values.p_tags).toEqual(["Aa", "Bb", "Cc"]);
    expect(ticked()).toEqual(["Aa", "Bb", "Cc"]);
  });

  it("are sent one after another when they are of one cell, and at once when they are of others", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" }), row("r2")] });
    const arrive = hold("arrival");
    const answer = hold("answer");
    const [one, two, three] = [["Aa"], ["Aa", "Bb"], ["Aa", "Bb", "Cc"]].map((p_tags) => ["r1", { p_tags }]);
    await openTags();
    for (const name of ["Aa", "Bb", "Cc"]) await tick(name);
    expect(saves()).toEqual([one]);
    // Another column of that row, and the same column of another row.
    await save("r1", "p_note", "Final");
    await act(async () => cell("r2", "p_tags").focus());
    await press(cell("r2", "p_tags"), "Enter");
    await tick("Cc");
    const others = [["r1", { p_note: "Final" }], ["r2", { p_tags: ["Cc"] }]];
    expect(saves()).toEqual([one, ...others]);
    // Not when the server has it, but when it has answered.
    await arrive(0);
    expect(saves()).toHaveLength(3);
    await answer(0);
    expect(saves()).toEqual([one, ...others, two]);
    expect(texts("r1", "p_tags", "p_note")).toEqual(["AaBbCc", "Final"]);
    // One that waits is being saved, for a read too.
    await poll();
    expect(texts("r1", "p_tags", "p_note")).toEqual(["AaBbCc", "Final"]);
    await arrive(3);
    await answer(1);
    expect(saves()).toEqual([one, ...others, two, three]);
    await arrive(4);
    await answer(2);
    expect(stored("r1").values.p_tags).toEqual(["Aa", "Bb", "Cc"]);
    expect(texts("r1", "p_tags")).toEqual(["AaBbCc"]);
  });

  it("are still sent when the one before them of the same cell is refused", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const arrive = hold("arrival");
    await save("r1", "p_note", "Too long a text");
    await save("r1", "p_note", "Final");
    server.refuses = "Too long";
    await arrive(0);
    server.refuses = null;
    expect(server.alerts).toEqual(["Too long"]);
    expect(saves()).toEqual([["r1", { p_note: "Too long a text" }], ["r1", { p_note: "Final" }]]);
    expect(texts("r1", "p_note")).toEqual(["Final"]);
    await arrive(1);
    expect(stored("r1").values.p_note).toBe("Final");
    expect(texts("r1", "p_note")).toEqual(["Final"]);
  });

  const TICKS = [["Aa"], ["Aa", "Bb"], ["Aa", "Bb", "Cc"]].map((p_tags) => ["r1", { p_tags }]);

  it("go out at once as the page is left, of those that wait only the last of each cell", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const answer = hold("answer");
    const [one, , three] = TICKS;
    await openTags();
    for (const name of ["Aa", "Bb", "Cc"]) await tick(name);
    await save("r1", "p_note", "Second draft");
    await save("r1", "p_note", "Final");
    const sent = [one, ["r1", { p_note: "Second draft" }]];
    expect(saves()).toEqual(sent);
    const all = [...sent, three, ["r1", { p_note: "Final" }]];
    expect(await pageGoes()).toEqual(all);
    // The browser has kept the page: what was passed over is not sent late, over the newer one.
    await pageIsBack();
    for (const n of [0, 1, 2, 3]) await answer(n);
    expect(saves()).toEqual(all);
    expect(stored("r1").values).toMatchObject({ p_tags: ["Aa", "Bb", "Cc"], p_note: "Final" });
    expect(texts("r1", "p_tags", "p_note")).toEqual(["AaBbCc", "Final"]);
    expect(server.alerts).toEqual([]);
  });

  it("go out at once also when they are made as the page is left, and wait for each other again once it is back", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const answer = hold("answer");
    await save("r1", "p_note", "Second draft");
    await write(await open("r1", "p_note"), "Final");
    const sent = [["r1", { p_note: "Second draft" }], ["r1", { p_note: "Final" }]];
    expect(await pageGoes()).toEqual(sent);
    await pageIsBack();
    await save("r1", "p_note", "Filed");
    expect(saves()).toEqual(sent);
    await answer(0);
    expect(saves()).toEqual(sent);
    await answer(1);
    expect(saves()).toEqual([...sent, ["r1", { p_note: "Filed" }]]);
    expect(texts("r1", "p_note")).toEqual(["Filed"]);
  });

  it.each([
    ["not sent any more when somebody else has signed in", "u2", false],
    ["not sent any more while nobody is signed in", null, false],
    ["still sent when the same person has signed in again", "u1", true],
  ])("are %s before it is their turn", async (_, next, sent) => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const answer = hold("answer");
    await save("r1", "p_note", "Second draft");
    await save("r1", "p_note", "Final");
    await clearOfflineData();
    if (next) await claimOfflineData(next);
    await answer(0);
    expect(saves()).toEqual([["r1", { p_note: "Second draft" }], ...(sent ? [["r1", { p_note: "Final" }]] : [])]);
    expect(server.alerts).toEqual([]);
  });

  it("are not sent, and no message shows, once the sign-in has ended by itself: a text in an open cell goes with the table", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    await write(await open("r1", "p_note"), "Final");
    personLeft();
    await act(async () => root!.unmount());
    root = null;
    await settled();
    expect(saves()).toEqual([]);
    expect(server.alerts).toEqual([]);
  });

  it("say what the server says when they are refused, and of a row that is gone that it is, and that nothing was saved", async () => {
    await draw({ rows: [row("r1", { p_note: "Draft" })] });
    const cases = [
      [400, "invalid_input", "Too long", "Too long"],
      // Of a proxy in front of the server: it says nothing about the row.
      [404, "error", "Error 404", "Error 404"],
      [404, "not_found", "Not found.", t("error.rowGone")],
    ] as const;
    for (const [status, code, says, shown] of cases) {
      Object.assign(server, { alerts: [], refuses: says, refusal: { status, code } });
      await save("r1", "p_note", "Final");
      expect(server.alerts, says).toEqual([shown]);
      expect(texts("r1", "p_note")).toEqual(["Draft"]);
    }
  });

  it("say no more than the server when a relation is refused as not found: that can be about the related database, not the row", async () => {
    const links = { id: "p_links", name: "Projects", type: "relation", config: { databaseId: "db2" }, position: 6 };
    await draw({ rows: [row("r1"), row("r2")], columns: [...properties, links] });
    Object.assign(server, { refuses: "Not found.", refusal: { status: 404, code: "not_found" } });
    await act(async () => cell("r1", "p_links").focus());
    await press(cell("r1", "p_links"), "Enter");
    await act(async () => click(all(".nt-pop")[0]!.querySelectorAll("button").find((b) => b.textContent.trim() === "r2")));
    await settled();
    expect(saves()).toEqual([["r1", { p_links: ["r2"] }]]);
    expect(server.alerts).toEqual(["Not found."]);
    expect(shownRows()).toEqual(["r1", "r2"]);
    expect(texts("r1", "p_links")).toEqual([""]);
  });
});

describe("the next rows of a linked view, asked for just before a cell is saved", () => {
  let blocks = 0;
  /** The first two of eight rows, in a view that shows two at a time. What it asks for is kept by its block. */
  const linked = () => draw({ views: [viewOf("v1", { rowLimit: 2 })], owner: { pageId: "page1", blockId: `block${++blocks}` } });
  const ask = async (words: string) => {
    await act(async () => click(button(words)));
    await settled();
  };
  const MORE = [
    ["Show more", () => t("view.showNext", { count: 2 }), ["r1", "r2", "r3", "r4"]],
    ["Show all", () => t("view.showAll"), ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"]],
  ] as const;

  it.each(MORE)("come once the cell is saved, not only with the next poll (%s)", async (_, words, rows) => {
    await linked();
    expect(shownRows()).toEqual(["r1", "r2"]);
    const read = hold("read");
    await ask(words());
    expect(server.reads).toBe(2);
    await write(await open("r1", "p_note"), "New");
    const answer = hold("answer");
    await press(field("r1", "p_note")!, "Enter");
    // Not before the answer: until then the server may not have the new value.
    expect(server.reads).toBe(2);
    await answer(0);
    expect(server.reads).toBe(3);
    await read(0);
    await read(1);
    expect(shownRows()).toEqual(rows);
    expect(cell("r1", "p_note").textContent).toBe("New");
    expect(server.reads).toBe(3);
  });

  it("come also when the cell is refused", async () => {
    await linked();
    const read = hold("read");
    await ask(t("view.showAll"));
    server.refuses = "Too long";
    await write(await open("r1", "p_note"), "New");
    await press(field("r1", "p_note")!, "Enter");
    expect(server.reads).toBe(3);
    await read(1);
    expect(shownRows()).toHaveLength(8);
    expect(cell("r1", "p_note").textContent).toBe("");
  });
});

describe("a row added by hand that a poll brings before the server's answer", () => {
  const add = async () => {
    await act(async () => click(button(t("table.newRow"))));
    await settled();
  };

  it("shows once, with what was typed in it meanwhile", async () => {
    await draw({ rows: [row("r1")] });
    const answer = hold("answer");
    await add();
    expect(shownRows()).toEqual(["r1"]);
    await poll();
    expect(shownRows()).toEqual(["r1", "new"]);
    await write(await open("new", "p_note"), "Boat");
    await press(field("new", "p_note")!, "Enter");
    await answer(0);
    expect(shownRows()).toEqual(["r1", "new"]);
    expect(cell("new", "p_note").textContent).toBe("Boat");
    await answer(1);
    await poll();
    expect(shownRows()).toEqual(["r1", "new"]);
    expect(cell("new", "p_note").textContent).toBe("Boat");
  });

  it("stays shown during a search that it does not match", async () => {
    await draw({ rows: [row("r1", {}, "Garden"), row("r2", {}, "Boat")] });
    await act(async () => click(all("[data-view-search-button]")[0]));
    await write(all("[data-view-search]")[0]!.querySelector("input")!, "garden");
    await settled();
    const answer = hold("answer");
    await add();
    await poll();
    // Not known yet as one added here.
    expect(shownRows()).toEqual(["r1"]);
    await answer(0);
    expect(shownRows()).toEqual(["r1", "new"]);
    await poll();
    expect(shownRows()).toEqual(["r1", "new"]);
  });
});

describe("the rows ticked in a table", () => {
  const box = (rowId: string) => lineOf(rowId).querySelectorAll("input").find((n) => n.getAttribute("aria-label") === t("table.selectRow"))!;
  const tickRows = async (...ids: string[]) => {
    for (const id of ids) await act(async () => propsOf(box(id)).onChange());
  };
  const count = () => [1, 2, 3, 4].find((n) => page.body.textContent.includes(t("table.selected", { count: n }))) ?? 0;
  const checked = () => shownRows().filter((id) => propsOf(box(id!)).checked);
  const trash = async () => {
    await act(async () => click(button(t("common.delete"))));
    await settled();
  };
  const deleted = () => server.sent.filter((s) => s.path.endsWith("/rows/delete")).map((s) => (s.body as { ids: string[] }).ids);

  it("are let go by another view that hides them, and kept by one that shows them", async () => {
    await draw({ views: [viewOf("v1"), viewOf("v2", above(5)), viewOf("v3", above(2))] });
    await tickRows("r1", "r2", "r3", "r4");
    await tab("v3");
    expect(checked()).toEqual(["r3", "r4"]);
    expect(count()).toBe(2);
    await tab("v2");
    expect(shownRows()).toEqual(["r6", "r7", "r8"]);
    expect(count()).toBe(0);
    expect(button(t("common.delete"))).toBeUndefined();
    // Nor are they ticked again on the way back.
    await tab("v1");
    expect(checked()).toEqual([]);
    expect(server.questions).toEqual([]);
  });

  it("are let go by a changed filter: 'Delete' takes those still shown", async () => {
    await draw();
    await tickRows("r1", "r2", "r7", "r8");
    database().views[0]!.config = above(5) as ViewConfig;
    await poll();
    expect(count()).toBe(2);
    await trash();
    expect(server.questions).toEqual([t("table.confirmTrash", { count: 2 })]);
    expect(deleted()).toEqual([["r7", "r8"]]);
  });

  it("are let go one by one as somebody else's change takes them out, also while the question is open", async () => {
    await draw({ views: [viewOf("v1", above(0))] });
    await tickRows("r1", "r2", "r3");
    await changedElsewhere("r1", { p_num: -1 });
    expect(count()).toBe(2);
    const confirm = hold("question");
    await trash();
    expect(server.questions).toEqual([t("table.confirmTrash", { count: 2 })]);
    await changedElsewhere("r2", { p_num: -1 });
    await confirm(0);
    expect(deleted()).toEqual([["r3"]]);
  });

  it("stay through a poll and a change that leaves them in the view, collapsed or folded away too", async () => {
    const parents = [
      { id: "p_parent", name: "Parent", type: "relation", config: { databaseId: "db1", role: "parent" }, position: 6 },
      { id: "p_children", name: "Sub-items", type: "relation", config: { databaseId: "db1", role: "children" }, position: 7 },
    ];
    // r1 and r2 are outside the filter: the tree shows them above r6 for its sake.
    const rows = eight();
    Object.assign(rows[0]!.values, { p_children: ["r2"] });
    Object.assign(rows[1]!.values, { p_parent: ["r1"], p_children: ["r6"] });
    Object.assign(rows[5]!.values, { p_parent: ["r2"] });
    await draw({ rows, columns: [...properties, ...parents], views: [viewOf("v1", above(5)), viewOf("v2", { groupBy: "p_kind", collapsedGroups: ["out"] })] });
    expect(shownRows()).toEqual(["r1", "r2", "r6", "r7", "r8"]);
    await tickRows("r2", "r6", "r7");
    await poll();
    await changedElsewhere("r7", { p_num: 70 });
    expect(checked()).toEqual(["r2", "r6", "r7"]);
    const arrow = () => lineOf("r1").querySelectorAll("button").find((n) => n.hasAttribute("aria-expanded") && n.getAttribute("aria-label") !== t("rowMenu.label"))!;
    await act(async () => click(arrow()));
    expect(shownRows()).toEqual(["r1", "r7", "r8"]);
    expect(count()).toBe(3);
    await poll();
    await act(async () => click(arrow()));
    expect(checked()).toEqual(["r2", "r6", "r7"]);
    // A collapsed group is part of its view, too.
    change(stored("r6"), { p_kind: "out" });
    await poll();
    await tab("v2");
    expect(shownRows()).not.toContain("r6");
    expect(count()).toBe(3);
  });

  /** "Move to trash" in the menu of a row, opened by its handle. */
  const trashFromMenu = async (rowId: string) => {
    await act(async () => click(lineOf(rowId).querySelector("[data-row-handle]")!.querySelectorAll("button").at(-1)));
    await settled();
    await act(async () => click(all("[role='menuitem']").find((n) => n.textContent.includes(t("page.trash")))));
    await settled();
  };

  it("are let go while the question of the row's menu is open, too", async () => {
    await draw({ views: [viewOf("v1", above(0))] });
    await tickRows("r1", "r2", "r3");
    const confirm = hold("question");
    await trashFromMenu("r3");
    expect(server.questions).toEqual([t("table.confirmTrash", { count: 3 })]);
    await changedElsewhere("r2", { p_num: -1 });
    await confirm(0);
    expect(deleted()).toEqual([["r1", "r3"]]);
    expect(count()).toBe(0);
  });

  it("are all let go meanwhile: the row's menu then trashes nothing", async () => {
    await draw({ views: [viewOf("v1", above(0))] });
    await tickRows("r1", "r2");
    const confirm = hold("question");
    await trashFromMenu("r1");
    change(stored("r1"), { p_num: -1 });
    await changedElsewhere("r2", { p_num: -1 });
    await confirm(0);
    expect(deleted()).toEqual([]);
  });

  it("leave the menu of a row that is not ticked to that row alone, without a question", async () => {
    await draw();
    await tickRows("r1", "r2");
    await trashFromMenu("r5");
    expect(server.questions).toEqual([]);
    expect(deleted()).toEqual([["r5"]]);
  });

  it.each([
    ["are let go", "a linked view, which has only its first rows here", true, []],
    ["stay", "the database itself, whose rows are all here", false, ["r2"]],
  ])("%s when a new row pushes them past the row limit of %s", async (_, __, linked, ticked) => {
    const config = { rowLimit: 2, sorts: [{ propertyId: "p_num", direction: "asc" }] } as unknown as Partial<ViewConfig>;
    await draw({ views: [viewOf("v1", config)], owner: linked ? { pageId: "page1", blockId: "ticked" } : null });
    await tickRows("r2");
    expect(count()).toBe(1);
    database().rows = [...database().rows, row("r0", { p_num: 0 })];
    await poll();
    expect(shownRows()).toEqual(["r0", "r1"]);
    expect(count()).toBe(ticked.length);
    // "Show more" doesn't tick one again: "Delete" may take fewer rows than were ticked, never others.
    await act(async () => click(button(t("view.showNext", { count: 2 }))));
    await settled();
    expect(shownRows()).toContain("r2");
    expect(checked()).toEqual(ticked);
  });
});

describe("the width of a column", () => {
  const columns = (note: number) => ({ columns: [{ propertyId: "p_title" }, { propertyId: "p_note", width: note }, { propertyId: "p_num" }, { propertyId: "p_tags" }, { propertyId: "p_kind" }, { propertyId: "p_day" }] }) as Partial<ViewConfig>;
  const heads = () => all("[role='columnheader']");
  const widths = () => heads().map((h) => (h.style as { width: string }).width);
  const pointer = (type: string, clientX: number) => act(async () => void window.dispatchEvent(Object.assign(new Event(type), { clientX })));
  /** Presses on the edge of a header, pulls it that far and lets go; `meanwhile`: before that. */
  const widen = async (index: number, dx: number, meanwhile?: () => Promise<unknown>) => {
    await act(async () => propsOf(heads()[index]!.children.at(-1)).onPointerDown({ clientX: 0, preventDefault: () => {}, stopPropagation: () => {} }));
    await pointer("pointermove", dx);
    await meanwhile?.();
    await pointer("pointermove", dx);
    await pointer("pointerup", dx);
    await settled();
  };
  const saved = () => server.sent.filter((s) => s.path.includes("/views/")).map((s) => [s.path.split("/").at(-1), (s.body as { configPatch: ViewConfig }).configPatch.columns!.find((c) => c.propertyId === "p_note")!.width]);
  const two = () => draw({ views: [viewOf("v1", columns(100)), viewOf("v2", columns(150))] });

  it("is that of its view, and no other view shows or saves it", async () => {
    await two();
    await widen(1, 300);
    expect(widths()[1]).toBe("400px");
    await tab("v2");
    expect(widths()[1]).toBe("150px");
    await widen(2, 20);
    expect(saved()).toEqual([
      ["v1", 400],
      ["v2", 150],
    ]);
    await tab("v1");
    expect(widths().slice(1, 3)).toEqual(["400px", "180px"]);
    await tab("v2");
    expect(widths().slice(1, 3)).toEqual(["150px", "200px"]);
  });

  it("goes to the view the press began in when another one is opened before the release", async () => {
    await two();
    await widen(1, 300, () => tab("v2"));
    expect(widths()[1]).toBe("150px");
    expect(saved()).toEqual([["v1", 400]]);
    await tab("v1");
    expect(widths()[1]).toBe("400px");
  });
});

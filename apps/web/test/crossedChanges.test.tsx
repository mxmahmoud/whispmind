import { act, StrictMode, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type CellValue, type DatabaseData, type DatabaseRow, type DatabaseViewInfo, type ViewConfig } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";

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
        const row = data.rows.find((r) => r.id === rowId);
        if (!row) throw new real.ApiError(404, "not_found", "Not found");
        change(row, init.body!.values);
        const answer = structuredClone({ row, related: {}, people: {} });
        await server.answer?.();
        return answer;
      }
      if (init.method === "PATCH" && viewId) {
        const view = data.views.find((v) => v.id === viewId)!;
        view.config = { ...view.config, ...(init.body!.configPatch as ViewConfig) };
      }
      if (path.endsWith("/rows/delete")) data.rows = data.rows.filter((r) => !(init.body!.ids as string[]).includes(r.id));
      return {};
    },
    apiIfChanged: async () => {
      server.reads++;
      const database = structuredClone(server.data);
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

import { DatabaseTable } from "../src/database/DatabaseTable";

const plain = { focus: FakeNode.prototype.focus, matches: FakeNode.prototype.matches };
let page: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

/** Tells an element and what is around it, as React does, that the focus came or went. */
const tell = (target: FakeNode, handler: "onFocus" | "onBlur", relatedTarget: FakeNode | null) => {
  for (let node: FakeNode | null = target; node; node = node.parentNode) propsOf(node)[handler]?.({ target, currentTarget: node, relatedTarget });
};

beforeEach(() => {
  Object.assign(server, { data: null, clock: 0, sent: [], reads: 0, alerts: [], questions: [], question: null, answer: null, read: null });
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

/** Draws the database, as the app does when it is developed if `strict`: every effect is then undone and done again. */
async function draw({ rows = eight(), views = [viewOf("v1")], columns = properties as object[], strict = false } = {}) {
  server.data = { id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties: columns, views, rows, people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null };
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  const app = (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DatabaseTable id="db1" />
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
function hold(which: "answer" | "read" | "question") {
  const waiting: (() => void)[] = [];
  server[which] = () => new Promise((done) => waiting.push(done));
  return async (index: number) => {
    await act(async () => waiting[index]!());
    await settled();
  };
}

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
    expect(server.alerts).toEqual(["Not found"]);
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

  it("keep the later one when its answer comes first", async () => {
    await draw({ rows: [row("r1")] });
    const answer = hold("answer");
    await openTags();
    await tick("Aa");
    await tick("Bb");
    await answer(1);
    await answer(0);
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
    // Only a poll was given up: the next one comes by itself.
    expect(server.reads).toBe(2);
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
});

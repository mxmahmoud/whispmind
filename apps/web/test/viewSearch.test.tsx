import { act, type ComponentProps, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canSliceView, sliceDatabase, t, type DatabaseData, type DatabaseRow, type DatabaseViewInfo, type ViewConfig, type ViewOwner, type ViewType } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// The search box of a database's views, drawn for real over a server that answers a linked view with its first rows
// (a slice) as ours does, or with every row when it is asked for them. Without a connection, an address read before is
// answered from its offline copy, as the service worker does, and any other read fails at once.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const server = {
    data: null as unknown,
    /** Whether the server can be reached. */
    up: true,
    /** Whether the app believes so: it learns it from the browser, or from what its last request met. */
    online: true,
    /** The database was deleted, or is no longer shared. */
    gone: false,
    /** The last answer of each address. */
    kept: new Map<string, unknown>(),
    listeners: new Set<() => void>(),
    listen(heard: () => void) {
      server.listeners.add(heard);
      return () => void server.listeners.delete(heard);
    },
    tell(online: boolean) {
      server.online = online;
      for (const heard of server.listeners) heard();
    },
    phone: false,
    /** The reads of the database, latest last. */
    asked: [] as string[],
    /** Everything else sent. */
    sent: [] as { path: string; method?: string; body?: unknown }[],
    /** What an answer with every row waits for. */
    hold: null as null | Promise<void>,
    /** The row the next "New row" makes. */
    made: null as unknown,
  };
  return { server };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => server.phone }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  const { useSyncExternalStore } = await import("react");
  return {
    ...real,
    isOnline: () => server.online,
    useOnline: () => useSyncExternalStore(server.listen, () => server.online),
    api: async (path: string, init: { method?: string; body?: unknown } = {}) => {
      server.sent.push({ path, method: init.method, body: init.body });
      if (["/databases/db1/rows", "/databases/db1/rows/r1/duplicate"].includes(path) && init.method === "POST") {
        const row = server.made as DatabaseRow;
        const data = server.data as DatabaseData;
        data.rows = [...data.rows, row];
        return { row, related: {}, people: {} };
      }
      return {};
    },
    apiIfChanged: async (path: string) => {
      server.asked.push(path);
      const query = new URL(path, "http://localhost").searchParams;
      const data = structuredClone(server.data) as DatabaseData;
      // Two linked views on one page: each is answered as its own.
      if (data.linked) data.linked.blockId = query.get("block") ?? data.linked.blockId;
      const view = data.views.find((v) => v.id === query.get("view")) ?? data.views[0];
      const sliced = query.has("view") && canSliceView(data, view, true);
      if (!sliced && server.up) await server.hold;
      server.tell(server.up);
      if (!server.up) {
        const copy = server.kept.get(path);
        if (!copy) throw new real.ApiError(0, "offline", t("offline.unavailable"));
        return { data: { database: structuredClone(copy) }, etag: null, fromOffline: true, nativeGeneration: null };
      }
      if (server.gone) throw new real.ApiError(404, "not_found", "Not found");
      const database = sliced ? sliceDatabase(data, { ...data, me: "u1" }, view, Number(query.get("shown")) || undefined) : data;
      server.kept.set(path, structuredClone(database));
      return { data: { database }, etag: null, fromOffline: false, nativeGeneration: 1 };
    },
  };
});

import { DatabaseBlockView } from "../src/database/DatabaseBlockView";
import { DatabaseTable, DatabaseViews } from "../src/database/DatabaseTable";
import { forgetPlaces } from "../src/lib/scrollMemory";

// What the board's cards read before they glide (they don't here: the page asks for no motion).
Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }), getAnimations: () => [] });

const KINDS = [
  { id: "a", name: "Indoors", color: "gray" },
  { id: "b", name: "Outdoors", color: "green" },
];
const properties = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_amount", name: "Hours", type: "number", config: {}, position: 1 },
  { id: "p_kind", name: "Kind", type: "select", config: { options: KINDS }, position: 2 },
  { id: "p_day", name: "Day", type: "date", config: {}, position: 3 },
];
const SUB_ITEMS = [
  { id: "p_parent", name: "Parent", type: "relation", config: { databaseId: "db1", role: "parent" }, position: 4 },
  { id: "p_children", name: "Sub-items", type: "relation", config: { databaseId: "db1", role: "children" }, position: 5 },
];
const row = (id: string, title: string, values: DatabaseRow["values"] = {}, createdBy = "u2"): DatabaseRow => ({
  id,
  title,
  icon: null,
  cover: null,
  coverPosition: 50,
  values,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy,
});
const viewOf = (id: string, config: Partial<ViewConfig> = {}, type: ViewType = "table") => ({ id, name: id, type, config, position: 0 }) as unknown as DatabaseViewInfo;
/** r1 to r50, of one hour each; those of `matching` are about the garden. */
const fifty = (matching: (n: number) => boolean, values: (n: number) => DatabaseRow["values"] = () => ({}), createdBy = "u2") =>
  Array.from({ length: 50 }, (_, i) => row(`r${i + 1}`, matching(i + 1) ? `Garden ${i + 1}` : `Task ${i + 1}`, { p_amount: 1, ...values(i + 1) }, createdBy));
const database = (over: Partial<DatabaseData>): DatabaseData =>
  ({ id: "db1", title: "Ideas", icon: null, role: "editor", locked: false, properties, views: [viewOf("v1")], rows: [], people: {}, related: {}, rollupTargets: {}, templates: [], defaultTemplateId: null, ...over }) as unknown as DatabaseData;

/** What the browser remembers. */
const stored = new Map<string, string>();
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
let page: FakeDocument;
let client: QueryClient;
let blocks = 0;
beforeEach(() => {
  // The first entry of every router here has the same key.
  forgetPlaces();
  Object.assign(server, { data: null, up: true, online: true, gone: false, phone: false, asked: [], sent: [], hold: null, made: null });
  server.kept.clear();
  stored.clear();
  page = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, networkMode: "always" } } });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, innerWidth: 1200, innerHeight: 800, matchMedia: (query: string) => ({ matches: query.includes("reduced-motion"), addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("localStorage", { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) });
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
});

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));

/** Draws the database: on its own page, or in a linked view of another page. */
async function draw(data: DatabaseData, { linked = false, node }: { linked?: boolean; node?: (owner: ViewOwner | null) => ReactNode } = {}) {
  // What a linked view asks for is kept by its block: each test has its own.
  const owner = linked ? { pageId: "page1", blockId: `block${++blocks}` } : null;
  server.data = owner ? { ...data, linked: { ...owner, canEditViews: true } } : data;
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>{node ? node(owner) : <DatabaseTable id="db1" owner={owner} />}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();

  const all = (selector: string) => page.body.querySelectorAll(selector);
  const one = (selector: string) => all(selector)[0];
  const click = async (target: FakeNode | undefined) => {
    await act(async () => press(target));
    await settled();
  };
  const button = (words: string) => all("button").find((n) => n.textContent.trim() === words);
  return {
    all,
    one,
    click,
    button,
    rows: () => all("[data-row-id]").map((n) => n.getAttribute("data-row-id")!),
    text: () => page.body.textContent,
    status: () => one("[data-view-search-status]")?.textContent,
    offline: () => one("[data-view-search-offline]")?.textContent,
    loading: () => all(".nt-skeleton").length > 0,
    tab: (name: string) => click(all("[role='tab']").find((n) => n.textContent.trim() === name)),
    search: async (words: string) => {
      const field = () => one("[data-view-search]")?.querySelectorAll("input")[0];
      if (!field()) await click(one("[data-view-search-button]"));
      await act(async () => propsOf(field()).onChange({ target: { value: words } }));
      await settled();
    },
    close: () => click(one("[data-view-search-clear]")),
    /** What the next poll does. */
    read: async () => {
      await act(async () => client.refetchQueries({ queryKey: ["database", "db1"] }));
      await settled();
    },
    /** The words in the search box, if it is open. */
    typed: () => (one("[data-view-search]") ? (propsOf(one("[data-view-search]")!.querySelectorAll("input")[0]).value as string) : undefined),
    /** The connection goes or comes back, and the browser says so. */
    connection: async (online: boolean) => {
      server.up = online;
      await act(async () => server.tell(online));
      await settled();
    },
  };
}

/** Holds back every answer with all the rows, until it is let go. */
function holdAnswers() {
  let go = () => {};
  server.hold = new Promise((done) => (go = done));
  return async () => {
    server.hold = null;
    go();
    await settled();
  };
}
const forSlice = (path: string) => path.includes("view=");
const words = (query: string, count: number) => (count ? t("view.searchCount", { count, query }) : t("view.searchEmpty", { query }));

describe("a search in a linked view that holds only its first rows", () => {
  const ten = [viewOf("v1", { rowLimit: 10 })];

  it("finds a match in row 40 of a view limited to 10", async () => {
    const db = await draw(database({ views: ten, rows: fifty((n) => n === 40) }), { linked: true });
    expect(db.rows()).toHaveLength(10);
    expect(server.asked.every(forSlice)).toBe(true);
    await db.search("garden");
    expect(db.rows()).toEqual(["r40"]);
    expect(db.status()).toBe(words("garden", 1));
  });

  it("does not take the rows the server had not sent yet for rows added meanwhile", async () => {
    // All made by the person who searches, whose new rows stay shown.
    const db = await draw(database({ views: ten, rows: fifty((n) => n === 40, undefined, "u1") }), { linked: true });
    await db.search("garden");
    expect(db.rows()).toEqual(["r40"]);
  });

  it("shows no row, no count and no 'no row matches' line before every row is there", async () => {
    const db = await draw(database({ views: ten, rows: fifty((n) => n === 2 || n === 40) }), { linked: true });
    const letGo = holdAnswers();
    for (const typed of ["garden", "nothing like it"]) {
      await db.search(typed);
      expect(db.loading()).toBe(true);
      expect(db.rows()).toEqual([]);
      expect(db.status()).toBeUndefined();
      expect(db.text()).not.toContain(t("table.countOf", { count: 50, total: 50 }));
      expect(db.offline()).toBeUndefined();
    }
    await letGo();
    expect(db.loading()).toBe(false);
    expect(db.status()).toBe(words("nothing like it", 0));
    await db.search("garden");
    expect(db.rows()).toEqual(["r2", "r40"]);
  });

  it("offline, says that a connection is needed, and has the first rows back once the box is empty", async () => {
    const db = await draw(database({ views: ten, rows: fifty((n) => n === 2 || n === 40) }), { linked: true });
    await db.read();
    await db.connection(false);
    await db.read();
    expect(db.rows()).toHaveLength(10);
    const waits = () => {
      expect(db.offline()).toBe(t("offline.unavailable"));
      expect(db.typed()).toBe("garden");
      expect(db.loading()).toBe(false);
      expect(db.rows()).toEqual([]);
      expect(db.status()).toBeUndefined();
    };
    await db.search("garden");
    waits();
    // Read again and again meanwhile.
    await db.read();
    waits();
    expect(server.asked.filter((path) => !forSlice(path))).toEqual([]);

    await db.close();
    expect(db.offline()).toBeUndefined();
    expect(db.rows()).toHaveLength(10);
    await db.read();
    expect(db.rows()).toHaveLength(10);

    // The search goes on by itself once the server answers.
    await db.search("garden");
    await db.connection(true);
    expect(db.rows()).toEqual(["r2", "r40"]);
    expect(db.status()).toBe(words("garden", 2));
  });

  it("a connection lost while the rows are on their way takes neither the view nor the box away", async () => {
    const db = await draw(database({ views: ten, rows: fifty((n) => n === 2 || n === 40) }), { linked: true });
    await db.read();
    const letGo = holdAnswers();
    await db.search("garden");
    expect(db.loading()).toBe(true);
    // Nobody says so: the read that is under way finds out.
    server.up = false;
    await letGo();
    const waits = () => {
      expect(db.text()).not.toContain(t("database.notFound"));
      expect(db.offline()).toBe(t("offline.unavailable"));
      expect(db.typed()).toBe("garden");
    };
    waits();
    await db.read();
    waits();
    // Asked for the rows whose copy the browser keeps: that read doesn't fail.
    expect(forSlice(server.asked.at(-1)!)).toBe(true);
    expect(client.getQueryCache().getAll().map((q) => q.state.status)).toEqual(["success"]);

    await db.close();
    expect(db.rows()).toHaveLength(10);
    await db.search("garden");
    waits();
    await db.connection(true);
    await db.read();
    expect(db.rows()).toEqual(["r2", "r40"]);
  });

  it("'Show all' without a connection keeps the first rows, and brings the others once there is one", async () => {
    const db = await draw(database({ views: ten, rows: fifty(() => false) }), { linked: true });
    await db.read();
    await db.connection(false);
    await db.click(db.button(t("view.showAll")));
    await db.read();
    expect(db.rows()).toHaveLength(10);
    await db.connection(true);
    await db.read();
    expect(server.asked.at(-1)).not.toContain("view=");
    expect(db.text()).toContain(t("view.rowsShown", { count: 50, total: 50 }));
  });

  it("'Show more' during a search stays within the matches and asks the server for no slice", async () => {
    const db = await draw(database({ views: ten, rows: fifty((n) => n % 2 === 0) }), { linked: true });
    server.asked.length = 0;
    await db.search("garden");
    expect(db.rows()).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((n) => `r${n}`));
    expect(db.text()).toContain(t("view.rowsShown", { count: 10, total: 25 }));
    await db.click(db.one("[data-show-more]"));
    await db.read();
    expect(db.rows()).toHaveLength(20);
    expect(db.rows().every((id) => Number(id.slice(1)) % 2 === 0)).toBe(true);
    expect(db.text()).toContain(t("view.rowsShown", { count: 20, total: 25 }));
    expect(server.asked.length).toBeGreaterThan(0);
    expect(server.asked.filter(forSlice)).toEqual([]);
  });

  it("the count line, a group's count and a column's calculation are those of the matches", async () => {
    const config = { rowLimit: 10, groupBy: "p_kind", calculations: { p_amount: "sum" } } as Partial<ViewConfig>;
    const rows = fifty((n) => n > 40 && n !== 50, (n) => ({ p_kind: n % 3 === 0 ? "a" : "b" }));
    const db = await draw(database({ views: [viewOf("v1", config)], rows }), { linked: true });
    const heads = () => db.all("button").filter((n) => n.hasAttribute("aria-expanded") && KINDS.some((k) => n.textContent.startsWith(k.name))).map((n) => n.textContent);
    const sums = () => db.all(`[aria-label='${t("table.calcOf", { name: "Hours" })}']`).map((n) => /\d+$/.exec(n.textContent)?.[0]);
    // The first group alone has more rows than the view shows at first.
    expect(heads()).toEqual(["Indoors16"]);
    expect(sums()).toEqual(["16"]);
    await db.search("garden");
    // Rows 41 to 49: three can be divided by three.
    expect(heads()).toEqual(["Indoors3", "Outdoors6"]);
    expect(sums()).toEqual(["3", "6"]);
    expect(db.text()).toContain(t("table.countOf", { count: 9, total: 50 }));
    expect(db.status()).toBe(words("garden", 9));
  });

  const twoTabs = () => database({ views: [viewOf("v1", { rowLimit: 10 }), viewOf("v2", { rowLimit: 10, sorts: [{ propertyId: "p_title", direction: "desc" }], filters: [{ propertyId: "p_kind", operator: "is", value: "b" }] })], rows: fifty((n) => [3, 30, 31, 45].includes(n), (n) => ({ p_kind: n % 2 ? "b" : "a" })) });

  it("another tab picked before every row is there: loading lines, no count, then the matches of that tab", async () => {
    const db = await draw(twoTabs(), { linked: true });
    const letGo = holdAnswers();
    await db.search("garden");
    await db.tab("v2");
    expect(db.loading()).toBe(true);
    expect(db.status()).toBeUndefined();
    expect(db.rows()).toEqual([]);
    await letGo();
    expect(db.loading()).toBe(false);
    expect(db.rows()).toEqual(["r45", "r31", "r3"]);
    expect(db.status()).toBe(words("garden", 3));
  });

  it("another tab picked offline: the text, not loading lines", async () => {
    const db = await draw(twoTabs(), { linked: true });
    await db.read();
    await db.connection(false);
    await db.search("garden");
    await db.tab("v2");
    expect(db.offline()).toBe(t("offline.unavailable"));
    expect(db.loading()).toBe(false);
    expect(db.status()).toBeUndefined();
    await db.tab("v1");
    await db.close();
    expect(db.rows()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `r${n}`));
  });

  it("offline without a search, a tab never read says so and one read before shows its rows", async () => {
    const db = await draw(twoTabs(), { linked: true });
    await db.read();
    await db.connection(false);
    await db.tab("v2");
    expect(db.offline()).toBe(t("offline.unavailable"));
    expect(db.loading()).toBe(false);
    expect(db.rows()).toEqual([]);
    expect(db.all("[role='tab']")).toHaveLength(2);
    await db.tab("v1");
    expect(db.rows()).toHaveLength(10);

    await db.connection(true);
    await db.tab("v2");
    await db.tab("v1");
    await db.connection(false);
    await db.tab("v2");
    expect(db.offline()).toBeUndefined();
    expect(db.rows()[0]).toBe("r49");
  });

  it("goes on offline, in another tab too, once every row is here", async () => {
    const db = await draw(twoTabs(), { linked: true });
    await db.read();
    await db.tab("v2");
    await db.tab("v1");
    await db.search("garden");
    await db.connection(false);
    await db.read();
    expect(db.rows()).toEqual(["r3", "r30", "r31", "r45"]);
    await db.tab("v2");
    await db.read();
    expect(db.rows()).toEqual(["r45", "r31", "r3"]);
    expect(db.status()).toBe(words("garden", 3));
  });

  describe("in a page", () => {
    const block = (owner: ViewOwner | null) => {
      const props = { node: { attrs: { pageId: "db1", linked: true, linkId: owner!.blockId } }, extension: { options: { pageId: owner!.pageId, publicToken: null } }, editor: { isEditable: true }, updateAttributes: () => {} };
      return <DatabaseBlockView {...(props as unknown as ComponentProps<typeof DatabaseBlockView>)} />;
    };

    it("the block stays when the connection is lost during a search", async () => {
      const db = await draw(database({ views: ten, rows: fifty((n) => n === 40) }), { linked: true, node: block });
      await db.read();
      const letGo = holdAnswers();
      await db.search("garden");
      server.up = false;
      await letGo();
      expect(db.text()).not.toContain(t("linkedView.unavailable"));
      expect(db.text()).toContain("Ideas");
      expect(db.offline()).toBe(t("offline.unavailable"));
      expect(db.typed()).toBe("garden");
    });

    it("the block goes when the server says that the database is gone", async () => {
      const db = await draw(database({ views: ten, rows: fifty((n) => n === 40) }), { linked: true, node: block });
      server.gone = true;
      await db.read();
      expect(db.text()).toContain(t("linkedView.unavailable"));
      expect(db.rows()).toEqual([]);
    });
  });

  it("a search, then another tab with a row limit: every request still asks for every row", async () => {
    const db = await draw(twoTabs(), { linked: true });
    server.asked.length = 0;
    await db.search("garden");
    await db.tab("v2");
    await db.read();
    expect(server.asked.length).toBeGreaterThan(1);
    expect(server.asked.filter(forSlice)).toEqual([]);
    expect(db.rows()).toEqual(["r45", "r31", "r3"]);
  });

  it("asks for every row at once when the words come before the rows of a tab just picked", async () => {
    const db = await draw(twoTabs(), { linked: true });
    // The slice of the other tab is still on its way.
    let go = () => {};
    const answer = new Promise<void>((done) => (go = done));
    const read = client.getQueryCache().find({ queryKey: ["database", "db1"], exact: false })!;
    const ask = read.options.queryFn;
    read.options.queryFn = (async (...args: never[]) => (await answer, (ask as (...a: never[]) => unknown)(...args))) as never;
    await act(async () => press(db.all("[role='tab']").find((n) => n.textContent.trim() === "v2")));
    expect(db.loading()).toBe(true);
    read.options.queryFn = ask;
    server.asked.length = 0;
    await db.search("garden");
    expect(server.asked.filter((path) => !forSlice(path))).toHaveLength(1);
    expect(db.rows()).toEqual(["r45", "r31", "r3"]);
    go();
    await settled();
    expect(db.rows()).toEqual(["r45", "r31", "r3"]);
  });

  it("emptying the box leaves the rows loaded", async () => {
    const db = await draw(database({ views: ten, rows: fifty((n) => n === 40) }), { linked: true });
    await db.search("garden");
    server.asked.length = 0;
    await db.close();
    expect(db.rows()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `r${n}`));
    expect(db.status()).toBeUndefined();
    await db.read();
    expect(server.asked).toHaveLength(1);
    expect(server.asked.filter(forSlice)).toEqual([]);
    expect(db.text()).toContain(t("view.rowsShown", { count: 10, total: 50 }));
  });
});

describe("a search in a database that is all there", () => {
  const few = [row("r1", "Garden plan"), row("r2", "Boat"), row("r3", "Garden gate")];

  it("filters the rows as the words change, says how many match, and shows them all once the box is empty", async () => {
    const db = await draw(database({ rows: few }));
    await db.search("garden");
    expect(db.rows()).toEqual(["r1", "r3"]);
    const line = db.one("[data-view-search-status]")!;
    expect(line.getAttribute("role")).toBe("status");
    // On paper too, where a status is otherwise left out (see the print styles in index.css).
    expect(line.hasAttribute("data-print-hide")).toBe(false);
    expect(line.getAttribute("class")!.split(" ")).toContain("print:block!");
    expect(line.textContent).toBe(words("garden", 2));
    await db.search(" <b>gate</b> ");
    expect(db.rows()).toEqual([]);
    expect(db.status()).toBe(words("<b>gate</b>", 0));
    // The view is still there, with the button that adds a row.
    expect(db.button(t("table.newRow"))).toBeDefined();
    await db.close();
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
    expect(db.status()).toBeUndefined();
  });

  it("sends and stores nothing of what is typed", async () => {
    const db = await draw(database({ rows: few, views: [viewOf("v1"), viewOf("v2")] }));
    await db.search("zanzibar");
    await db.tab("v2");
    // Another view of the database keeps the words.
    expect(db.status()).toBe(words("zanzibar", 0));
    await db.read();
    await db.close();
    expect(JSON.stringify([server.asked, server.sent, [...stored]])).not.toContain("zanzibar");
    expect(server.sent.filter((s) => s.method)).toEqual([]);
  });

  it("shows a match under a folded parent and saves no fold", async () => {
    stored.set("whispmind-folded-db1", '["r1"]');
    const rows = [row("r1", "House", { p_children: ["r2"] }), row("r2", "Garden plan", { p_parent: ["r1"] }), row("r3", "Boat")];
    const db = await draw(database({ rows, properties: [...properties, ...SUB_ITEMS] as DatabaseData["properties"] }));
    const arrow = () => db.all("button").find((n) => [t("subItems.collapse"), t("subItems.expand")].includes(n.getAttribute("aria-label") ?? ""))!;
    expect(db.rows()).toEqual(["r1", "r3"]);
    expect(arrow().hasAttribute("disabled")).toBe(false);
    await db.search("garden");
    expect(db.rows()).toEqual(["r1", "r2"]);
    expect(db.one("[data-row-id='r1']")!.getAttribute("title")).toBe(t("subItems.context"));
    expect(arrow().getAttribute("aria-label")).toBe(t("subItems.collapse"));
    expect(arrow().hasAttribute("disabled")).toBe(true);
    expect(stored.get("whispmind-folded-db1")).toBe('["r1"]');
    await db.close();
    expect(db.rows()).toEqual(["r1", "r3"]);
  });

  it("shows a match in a collapsed group and does not save the view", async () => {
    const rows = [row("r1", "Garden plan", { p_kind: "a" }), row("r2", "Garden gate", { p_kind: "b" })];
    const db = await draw(database({ rows, views: [viewOf("v1", { groupBy: "p_kind", collapsedGroups: ["a"] })] }));
    const head = () => db.all("button").find((n) => n.hasAttribute("aria-expanded") && n.textContent.startsWith("Indoors"))!;
    expect(db.rows()).toEqual(["r2"]);
    expect(head().hasAttribute("disabled")).toBe(false);
    await db.search("garden");
    expect(db.rows()).toEqual(["r1", "r2"]);
    expect(head().getAttribute("aria-expanded")).toBe("true");
    expect(head().hasAttribute("disabled")).toBe(true);
    // A click the browser lets through all the same.
    await act(async () => propsOf(head()).onClick({ currentTarget: head() }));
    await db.close();
    expect(db.rows()).toEqual(["r2"]);
    expect(server.sent.filter((s) => s.method)).toEqual([]);
  });

  it("drops the rows the search hides from the selection", async () => {
    const db = await draw(database({ rows: few }));
    const tick = async (id: string) => {
      const box = db.one(`[data-row-id='${id}']`)!.querySelectorAll("input").find((n) => n.getAttribute("aria-label") === t("table.selectRow"));
      await act(async () => propsOf(box).onChange());
    };
    await tick("r1");
    await tick("r2");
    expect(db.text()).toContain(t("table.selected", { count: 2 }));
    await db.search("garden");
    expect(db.text()).toContain(t("table.selected", { count: 1 }));
    // Emptying the box doesn't tick it again.
    await db.close();
    expect(db.text()).toContain(t("table.selected", { count: 1 }));
  });

  it("keeps a selected parent that is shown for its sub-item only", async () => {
    const rows = [row("r1", "House", { p_children: ["r2"] }), row("r2", "Garden plan", { p_parent: ["r1"] })];
    const db = await draw(database({ rows, properties: [...properties, ...SUB_ITEMS] as DatabaseData["properties"] }));
    const box = db.one("[data-row-id='r1']")!.querySelectorAll("input").find((n) => n.getAttribute("aria-label") === t("table.selectRow"));
    await act(async () => propsOf(box).onChange());
    await db.search("garden");
    expect(db.rows()).toEqual(["r1", "r2"]);
    expect(db.text()).toContain(t("table.selected", { count: 1 }));
  });

  it("keeps a row added while searching, and not one that someone else adds", async () => {
    const db = await draw(database({ rows: few }));
    await db.search("garden");
    server.made = row("r90", "", {}, "u1");
    await db.click(db.button(t("table.newRow")));
    expect(db.rows()).toEqual(["r1", "r3", "r90"]);
    const data = server.data as DatabaseData;
    data.rows = [...data.rows, row("r91", ""), row("r92", "Garden shed")];
    await db.read();
    expect(db.rows()).toEqual(["r1", "r3", "r90", "r92"]);
    expect(db.status()).toBe(words("garden", 3));
  });

  it("says how many rows match in a calendar whose month shows none of them", async () => {
    const rows = [row("r1", "Garden plan", { p_day: { start: "2001-02-03" } }), row("r2", "Boat")];
    const db = await draw(database({ rows, views: [viewOf("v1", { dateProperty: "p_day" }, "calendar")] }));
    await db.search("garden");
    expect(db.status()).toBe(words("garden", 1));
    expect(db.text()).not.toContain("Garden plan");
  });

  it("filters the cards of a phone too", async () => {
    server.phone = true;
    const rows = few.map((r, i) => ({ ...r, values: { p_kind: i ? "a" : "b" } }));
    const db = await draw(database({ rows, views: [viewOf("v1", { groupBy: "p_kind", collapsedGroups: ["b"] })] }));
    expect(db.text()).toContain("Boat");
    await db.search("garden");
    expect(db.text()).toContain("Garden plan");
    expect(db.text()).toContain("Garden gate");
    expect(db.text()).not.toContain("Boat");
    expect(db.status()).toBe(words("garden", 2));
  });

  it.each(["board", "list", "gallery", "timeline"] as const)("filters a %s too", async (type) => {
    const rows = few.map((r) => ({ ...r, values: { p_kind: "a", p_day: { start: "2026-05-04" } } }));
    const db = await draw(database({ rows, views: [viewOf("v1", { groupBy: "p_kind", dateProperty: "p_day" }, type)] }));
    expect(db.text()).toContain("Boat");
    await db.search("garden");
    expect(db.text()).toContain("Garden plan");
    expect(db.text()).toContain("Garden gate");
    expect(db.text()).not.toContain("Boat");
    expect(db.status()).toBe(words("garden", 2));
  });

  it("leaves the 'relation filter unavailable' message alone", async () => {
    const filters = [{ propertyId: "p_parent", operator: "contains_id", value: "00000000-0000-4000-8000-000000000001" }] as unknown as ViewConfig["filters"];
    const db = await draw(database({ rows: few, properties: [...properties, ...SUB_ITEMS] as DatabaseData["properties"], views: [viewOf("v1", { filters })] }));
    await db.connection(false);
    const message = () => db.one("[data-relation-filter-unavailable]")?.textContent;
    expect(message()).toContain(t("filter.identityUnavailable"));
    const before = message();
    await db.search("garden");
    expect(message()).toBe(before);
    expect(db.status()).toBeUndefined();
    expect(db.offline()).toBeUndefined();
  });

  it("stays without a connection and without a copy, and goes when the server says it is gone", async () => {
    const db = await draw(database({ rows: few }));
    await db.search("garden");
    server.kept.clear();
    await db.connection(false);
    await db.read();
    expect(db.rows()).toEqual(["r1", "r3"]);
    await db.connection(true);
    server.gone = true;
    await db.read();
    expect(db.rows()).toEqual([]);
    expect(db.text()).toBe(t("database.notFound"));
  });

  it("draws no search on a public page", async () => {
    const data = database({ role: "viewer", rows: few, views: [viewOf("v1"), viewOf("v2")] });
    const db = await draw(data, { node: () => <DatabaseViews data={data} rowHref={(r) => `/p/${r.id}`} /> });
    expect(db.all("[role='tab']")).toHaveLength(2);
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
    expect(db.one("[data-view-search-button]")).toBeUndefined();
    expect(db.one("[data-view-search]")).toBeUndefined();
  });

  /** Rows that this person made, but not in this table: in another tab of the browser, or by an import. */
  const madeElsewhere = async (db: Awaited<ReturnType<typeof draw>>, count: number, name = "Import") => {
    const data = server.data as DatabaseData;
    data.rows = [...data.rows, ...Array.from({ length: count }, (_, i) => row(`${name}${i + 1}`, `${name} ${i + 1}`, {}, "u1"))];
    await db.read();
  };

  it("shows of the rows this person imports, or adds in another tab, only those that match", async () => {
    const db = await draw(database({ rows: few }));
    await db.search("garden");
    await madeElsewhere(db, 30);
    expect(db.rows()).toEqual(["r1", "r3"]);
    expect(db.status()).toBe(words("garden", 2));
    await madeElsewhere(db, 1, "Garden import");
    expect(db.rows()).toEqual(["r1", "r3", "Garden import1"]);
    expect(db.status()).toBe(words("garden", 3));
    // One added by hand stays beside them, also when the words change and the rows are read again.
    server.made = row("r90", "", {}, "u1");
    await db.click(db.button(t("table.newRow")));
    await db.search("garden gate");
    await db.read();
    expect(db.rows()).toEqual(["r3", "r90"]);
    // The next search takes it for one that was there.
    await db.close();
    await db.search("garden gate");
    expect(db.rows()).toEqual(["r3"]);
  });

  it.each(["below another one", "as a copy", "from a template"])("keeps a row added %s while searching", async (how) => {
    const db = await draw(database({ rows: few, templates: [{ id: "t1", title: "Plain", icon: null }] as unknown as DatabaseData["templates"] }));
    await db.search("garden");
    server.made = row("r90", "", {}, "u1");
    const line = () => db.one("[data-row-id='r1']")!;
    if (how === "from a template") {
      await db.click(db.button(t("template.button")));
      await db.click(db.one("[data-template='t1']")!.querySelector("button")!);
    } else if (how === "as a copy") {
      await db.click(line().querySelectorAll("button").find((n) => n.getAttribute("aria-label") === t("rowMenu.label")));
      await db.click(db.all("button").find((n) => n.textContent.includes(t("page.duplicate"))));
    } else await db.click(line().querySelectorAll("button").find((n) => n.getAttribute("aria-label") === t("table.addRowBelow")));
    expect([...db.rows()].sort()).toEqual(["r1", "r3", "r90"]);
    expect(db.status()).toBe(words("garden", 2));
  });
});

describe("the words of a search, when the page is left and shown again", () => {
  const few = [row("r1", "Garden plan"), row("r2", "Boat"), row("r3", "Garden gate")];
  let go: NavigateFunction;
  let key = "";
  function Way() {
    go = useNavigate();
    key = useLocation().key;
    return null;
  }
  /** The database at "/"; every other address is another page. */
  const drawPages = (data: DatabaseData, tables: ReactNode = <DatabaseTable id="db1" />, linked = false) =>
    draw(data, {
      linked,
      node: () => (
        <>
          <Way />
          <Routes>
            <Route path="/" element={tables} />
            <Route path="*" element={<p>Another page</p>} />
          </Routes>
        </>
      ),
    });
  const moves = async (...ways: (() => void)[]) => {
    for (const way of ways) {
      await act(async () => way());
      await settled();
    }
  };
  const back = () => void go(-1);
  const follow = (to: string) => () => void go(to);
  /** As closing the side panel does: its entry becomes one without it. */
  const closePanel = () => void go("/", { replace: true });

  it("are there again with Back, with the count and the rows found, and the cursor stays out of the box", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    await moves(follow("/page/r1"));
    expect(db.text()).toBe("Another page");
    await moves(back);
    expect(db.typed()).toBe("garden");
    expect(db.status()).toBe(words("garden", 2));
    expect(db.rows()).toEqual(["r1", "r3"]);
    expect(page.activeElement === page.body).toBe(true);
    // Forward and Back once more.
    await moves(() => void go(1), back);
    expect(db.rows()).toEqual(["r1", "r3"]);
  });

  it("are there again after a row was looked at in the side panel", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    // Opened, closed, then on to another page.
    await moves(follow("/?peek=r1"), closePanel, follow("/page/r2"), back);
    expect(db.typed()).toBe("garden");
    expect(db.rows()).toEqual(["r1", "r3"]);
    // Opened, and from there to its full page.
    await moves(follow("/?peek=r3"), follow("/page/r3"), back);
    expect(db.typed()).toBe("garden");
    expect(db.rows()).toEqual(["r1", "r3"]);
  });

  it("are not there again once they were emptied, also while the side panel was open", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    await moves(follow("/?peek=r1"));
    await db.close();
    await moves(back);
    expect(db.typed()).toBeUndefined();
    await moves(follow("/page/r2"), back);
    expect(db.typed()).toBeUndefined();
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
  });

  it("are not there when a link leads to the page", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    await moves(follow("/page/r1"), follow("/"));
    expect(db.typed()).toBeUndefined();
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
  });

  it("are each view's own where two linked views are on one page", async () => {
    const tables = ["left", "right"].map((blockId) => <DatabaseTable key={blockId} id="db1" owner={{ pageId: "page1", blockId }} />);
    const ten = [viewOf("v1", { rowLimit: 10 })];
    const db = await drawPages(database({ views: ten, rows: fifty((n) => n === 2 || n === 40) }), tables, true);
    const [left, right] = ["garden", "task 50"];
    for (const typed of [left, right]) {
      // The box of the first one stands in place of its magnifier by then.
      await db.click(db.one("[data-view-search-button]"));
      await act(async () => propsOf(db.all("[data-view-search]").at(-1)!.querySelector("input")!).onChange({ target: { value: typed } }));
      await settled();
    }
    const typed = () => db.all("[data-view-search]").map((box) => propsOf(box.querySelector("input")!).value);
    const counts = () => db.all("[data-view-search-status]").map((line) => line.textContent);
    const found = [words(left, 2), words(right, 1)];
    expect([typed(), counts()]).toEqual([[left, right], found]);
    // Only the first rows of each are here again when the page comes back.
    await moves(follow("/page/r1"));
    client.clear();
    await moves(back);
    expect([typed(), counts()]).toEqual([[left, right], found]);
  });

  it("can be emptied by hand then: the box stays open under the cursor until it is left", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    await moves(follow("/page/r1"), back);
    expect(db.typed()).toBe("garden");
    await db.search("");
    expect(db.typed()).toBe("");
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
    await act(async () => propsOf(db.one("[data-view-search]")!.querySelector("input")!).onBlur());
    expect(db.typed()).toBeUndefined();
    // Opened again by its button, it takes the cursor as ever.
    await db.click(db.one("[data-view-search-button]"));
    expect(page.activeElement === db.one("[data-view-search]")!.querySelector("input")).toBe(true);
  });

  it("are there again in a tab of the tab bar, and stay away once they were emptied there", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    const left = key;
    await moves(follow("/page/r1"), () => void go("/", { state: { leftAs: left } }));
    expect(db.typed()).toBe("garden");
    expect(db.rows()).toEqual(["r1", "r3"]);
    await db.close();
    await moves(follow("/page/r1"), back);
    expect(db.typed()).toBeUndefined();
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
  });

  it("are gone with the person's sign-in", async () => {
    const db = await drawPages(database({ rows: few }));
    await db.search("garden");
    await moves(follow("/page/r1"));
    forgetPlaces();
    await moves(back);
    expect(db.typed()).toBeUndefined();
    expect(db.rows()).toEqual(["r1", "r2", "r3"]);
  });
});

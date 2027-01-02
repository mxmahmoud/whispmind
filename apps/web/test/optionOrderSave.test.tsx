import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseData, DatabaseProperty, DatabaseRow, PageRole } from "@whispmind/shared";
import { FakeDocument, FakeNode } from "./fakeDom";
import { settled } from "./settled";
import type { CellProps } from "../src/database/Cell";

// The order of a column's options, and that of the views, on its way to the server: what is sent, what is shown meanwhile, and what is
// shown when it is refused or the server can't be reached.

const { server, cells } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      /** The order the server has. */
      order: ["low", "mid", "high"],
      /** The same of a second column. */
      sizes: ["small", "large"],
      views: ["a", "b", "c"],
      sent: [] as { path: string; method: string; body: unknown }[],
      reads: 0,
      alerts: [] as string[],
      /** What a change of the column waits for, and what it ends with. */
      save: null as null | (() => Promise<unknown>),
      /** What a read of the database or of the row waits for: it holds what was stored when it was asked. */
      read: null as null | (() => Promise<unknown>),
      row: { role: "editor" as string, propertiesEditable: true as boolean | undefined },
    },
    cells: new Map<string, unknown>(),
  };
});
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void server.alerts.push(message) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/database/Cell", () => ({
  // Keeps what it is given, by its column.
  Cell: (props: CellProps) => {
    cells.set(props.prop.id, props);
    return null;
  },
}));
vi.mock("../src/lib/api", async (original) => {
  const column = () => ({
    id: "p1",
    name: "Priority",
    type: "select",
    position: 1,
    config: { options: server.order.map((id) => ({ id, name: id, color: "gray" })) },
  });
  const second = () => ({ ...column(), id: "p2", name: "Size", position: 2, config: { options: server.sizes.map((id) => ({ id, name: id, color: "gray" })) } });
  const title = { id: "p0", name: "Name", type: "title", position: 0, config: {} };
  const row = { id: "r1", title: "First", icon: null, values: { p1: "mid" } };
  const answer = async (make: () => unknown) => {
    server.reads++;
    const found = make();
    await server.read?.();
    return found;
  };
  return {
    ...(await original<object>()),
    api: async (path: string, init: { method?: string; body?: unknown } = {}) => {
      if (path.endsWith("/views/order")) {
        const { ids } = init.body as { ids: string[] };
        server.sent.push({ path, method: init.method!, body: init.body });
        await server.save?.();
        if ([...ids].sort().join() !== [...server.views].sort().join()) throw new ApiError(400, "incomplete_order", "Name each exactly once.");
        server.views = ids;
        return { ok: true };
      }
      if (path === "/databases/db1") return { database: { views: server.views.map((id) => ({ id })) } };
      if (init.method === "PATCH") {
        server.sent.push({ path, method: init.method, body: init.body });
        await server.save?.();
        const { optionOrder } = init.body as { optionOrder?: string[] };
        if (optionOrder && path.endsWith("/p2")) server.sizes = optionOrder;
        else if (optionOrder) server.order = optionOrder;
        return { property: path.endsWith("/p2") ? second() : column() };
      }
      if (path === "/databases/db1/rows/r1")
        return answer(() => ({ properties: [title, column(), second()], row, people: {}, related: {}, rollupTargets: {}, ...server.row }));
      return {};
    },
    apiIfChanged: (path: string) =>
      answer(() => {
        if (!path.startsWith("/databases/db1")) throw new Error(`nobody answers ${path}`);
        return { data: { database: { id: "db1", title: "Ideas", role: "editor", locked: false, properties: [title, column(), second()], views: server.views.map((id) => ({ id, name: id, type: "table", config: {} })), rows: [row], people: {}, related: {}, rollupTargets: {}, templates: [] } }, etag: null, nativeGeneration: 0 };
      }),
  };
});

import { ApiError } from "../src/lib/api";
import { dbKey, useDatabase, useDatabaseActions } from "../src/database/hooks";
import { RowProperties } from "../src/database/RowProperties";
import { TableView } from "../src/database/DatabaseTable";

let doc: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  doc = new FakeDocument();
  // As the app sets it up (main.tsx): a request that fails is not repeated.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" }, mutations: { networkMode: "always" } } });
  Object.assign(server, { order: ["low", "mid", "high"], sizes: ["small", "large"], views: ["a", "b", "c"], reads: 0, save: null, read: null, row: { role: "editor", propertiesEditable: true } });
  server.sent.length = 0;
  server.alerts.length = 0;
  cells.clear();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  vi.unstubAllGlobals();
});

async function draw(node: ReactNode) {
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
/** Something that ends, or fails as without a connection, when it is told to. */
const later = () => {
  let end!: () => void;
  let fail!: (error: Error) => void;
  const promise = new Promise<void>((resolve, reject) => ((end = resolve), (fail = reject)));
  const then = (answer: () => void) => (answer(), settled());
  return { wait: () => promise, end: () => then(end), fail: () => then(() => fail(new ApiError(0, "offline", "You're offline."))) };
};
const refuses = (status: number, code: string, message: string) => async () => {
  throw new ApiError(status, code, message);
};
const orderOf = (properties: DatabaseProperty[] | undefined, propId = "p1") => properties?.find((p) => p.id === propId)?.config.options?.map((o) => o.id);

let actions: ReturnType<typeof useDatabaseActions>;
function Actions() {
  useDatabase("db1");
  actions = useDatabaseActions("db1");
  return null;
}

describe("a new order saved from the database", () => {
  const shown = () => orderOf(client.getQueryData<DatabaseData>(dbKey("db1"))?.properties);
  const reorder = async (optionOrder: string[]) => {
    await act(async () => actions.updateProperty.mutate({ propId: "p1", optionOrder }));
    await settled();
  };

  it("shows before the server answers, and is all that is sent", async () => {
    await draw(<Actions />);
    expect(shown()).toEqual(["low", "mid", "high"]);
    const save = later();
    server.save = save.wait;
    await reorder(["high", "low", "mid"]);
    expect(shown()).toEqual(["high", "low", "mid"]);
    expect(server.sent).toEqual([{ path: "/databases/db1/properties/p1", method: "PATCH", body: { optionOrder: ["high", "low", "mid"] } }]);
    await save.end();
    expect(shown()).toEqual(["high", "low", "mid"]);
    expect(server.alerts).toEqual([]);
  });

  it("is not undone by a read that was under way", async () => {
    await draw(<Actions />);
    const read = later();
    server.read = read.wait;
    await act(async () => void client.refetchQueries({ queryKey: dbKey("db1") }));
    const save = later();
    server.save = save.wait;
    await reorder(["mid", "low", "high"]);
    // The answer, with the order as it was, comes only now.
    await read.end();
    expect(shown()).toEqual(["mid", "low", "high"]);
    server.read = null;
    await save.end();
    expect(shown()).toEqual(["mid", "low", "high"]);
  });

  it("goes back when it is refused, with the server's message", async () => {
    await draw(<Actions />);
    const before = server.reads;
    server.save = refuses(423, "locked", "This database is locked.");
    await reorder(["high", "low", "mid"]);
    expect(server.alerts).toEqual(["This database is locked."]);
    expect(shown()).toEqual(["low", "mid", "high"]);
    expect(server.reads).toBeGreaterThan(before);
  });

  it("goes back when the server can't be reached, neither to save it nor to read the database again", async () => {
    await draw(<Actions />);
    server.save = refuses(0, "offline", "You're offline.");
    server.read = refuses(0, "offline", "You're offline.");
    await reorder(["high", "low", "mid"]);
    expect(server.alerts).toEqual(["You're offline."]);
    expect(shown()).toEqual(["low", "mid", "high"]);
  });
});

describe("another setting of a column", () => {
  const configNow = () => client.getQueryData<DatabaseData>(dbKey("db1"))?.properties.find((p) => p.id === "p1")?.config;

  it("is sent without the options and the description as this page last read them, which show on", async () => {
    await draw(<Actions />);
    const save = later();
    server.save = save.wait;
    const settings = { options: [{ id: "low", name: "Low", color: "blue" as const }], pageVisibility: "hide" as const };
    await act(async () => actions.updateProperty.mutate({ propId: "p1", config: { ...settings, description: "As it was" } }));
    await settled();
    expect(server.sent.map((s) => JSON.parse(JSON.stringify(s.body)))).toStrictEqual([{ config: { pageVisibility: "hide" } }]);
    expect(configNow()).toEqual({ ...settings, description: "As it was" });
    await save.end();
    // Written on purpose, it is sent, on its own.
    await act(async () => actions.updateProperty.mutate({ propId: "p1", description: "New words" }));
    await settled();
    expect(server.sent.at(-1)!.body).toStrictEqual({ description: "New words" });
  });
});

/** The stand-in for the cell of the column, as it was last drawn. */
const cell = () => cells.get("p1") as CellProps;

describe("a new order saved from a row's page", () => {
  const open = (props: { locked?: boolean } = {}) => draw(<RowProperties databaseId="db1" rowId="r1" {...props} />);
  const drag = async (ids: string[]) => {
    await act(async () => cell().onReorderOptions!(ids));
    await settled();
  };

  it("is offered to those who can change the columns", async () => {
    await open();
    expect(cell().editable).toBe(true);
    expect(cell().onReorderOptions).toBeTypeOf("function");
  });

  it.each([
    ["with a share of the row alone, or on a locked database", { role: "editor", propertiesEditable: false }, false, true],
    ["on a locked row", { role: "editor", propertiesEditable: true }, true, false],
    ["to a viewer", { role: "viewer", propertiesEditable: true }, false, false],
  ])("is not offered %s", async (_, row, locked, editable) => {
    server.row = row;
    await open({ locked });
    expect(cell().editable).toBe(editable);
    expect(cell().onReorderOptions).toBeUndefined();
  });

  it("is all that is sent, and shows before the server answers", async () => {
    await open();
    const save = later();
    server.save = save.wait;
    await drag(["high", "mid", "low"]);
    expect(server.sent).toEqual([{ path: "/databases/db1/properties/p1", method: "PATCH", body: { optionOrder: ["high", "mid", "low"] } }]);
    expect(orderOf([cell().prop])).toEqual(["high", "mid", "low"]);
    await save.end();
    expect(orderOf([cell().prop])).toEqual(["high", "mid", "low"]);
  });

  it("goes back when it is refused, with the server's message", async () => {
    await open();
    server.save = refuses(404, "not_found", "Not found.");
    await drag(["high", "mid", "low"]);
    expect(server.alerts).toEqual(["Not found."]);
    expect(orderOf([cell().prop])).toEqual(["low", "mid", "high"]);
  });

  it("goes back when the row can't be read again either", async () => {
    await open();
    server.save = refuses(0, "offline", "You're offline.");
    server.read = refuses(0, "offline", "You're offline.");
    await drag(["high", "mid", "low"]);
    expect(server.alerts).toEqual(["You're offline."]);
    expect(orderOf([cell().prop])).toEqual(["low", "mid", "high"]);
  });
});

/** The two places that save an order: how each is drawn, asked for another order, and shows the one it has. */
const PLACES = {
  "the database": {
    node: <Actions />,
    reorder: (propId: string, optionOrder: string[]) => actions.updateProperty.mutate({ propId, optionOrder }),
    shown: (propId?: string) => orderOf(client.getQueryData<DatabaseData>(dbKey("db1"))?.properties, propId),
  },
  "a row's page": {
    node: <RowProperties databaseId="db1" rowId="r1" />,
    reorder: (propId: string, optionOrder: string[]) => (cells.get(propId) as CellProps).onReorderOptions!(optionOrder),
    shown: (propId = "p1") => orderOf([(cells.get(propId) as CellProps).prop], propId),
  },
};

describe.each(Object.entries(PLACES))("new orders saved at the same time from %s", (_, { node, reorder, shown }) => {
  const STORED = ["low", "mid", "high"];
  const FIRST = ["mid", "low", "high"];
  const SECOND = ["mid", "high", "low"];
  /** Asks for another order; the answer comes when the returned one is told to. */
  const save = async (optionOrder: string[], propId = "p1") => {
    const answer = later();
    server.save = answer.wait;
    await act(async () => reorder(propId, optionOrder));
    await settled();
    return answer;
  };
  const unreachable = refuses(0, "offline", "You're offline.");

  // Nothing can be read again meanwhile: what shows is what the answers to the two saves leave.
  it.each([
    ["the first fails, then the second", ["first", "fail", SECOND], ["second", "fail", STORED]],
    ["the second fails, then the first", ["second", "fail", FIRST], ["first", "fail", STORED]],
    ["the first fails, then the second is saved", ["first", "fail", SECOND], ["second", "end", SECOND]],
    ["the second is saved, then the first fails", ["second", "end", SECOND], ["first", "fail", SECOND]],
    ["the first is saved, then the second fails", ["first", "end", SECOND], ["second", "fail", FIRST]],
    ["the second fails, then the first is saved", ["second", "fail", FIRST], ["first", "end", FIRST]],
  ] as [string, ...["first" | "second", "end" | "fail", string[]][]][])("show what the server has, or may still get, when %s", async (_, ...answers) => {
    await draw(node);
    server.read = unreachable;
    const saves = { first: await save(FIRST), second: await save(SECOND) };
    expect(shown()).toEqual(SECOND);
    for (const [which, how, left] of answers) {
      await saves[which][how]();
      expect(shown()).toEqual(left);
    }
    // One message for each that failed.
    expect(server.alerts).toEqual(answers.filter(([, how]) => how === "fail").map(() => "You're offline."));
  });

  it("do not touch each other when they are of two columns", async () => {
    await draw(node);
    server.read = unreachable;
    const priority = await save(FIRST);
    const size = await save(["large", "small"], "p2");
    await priority.fail();
    expect(shown()).toEqual(STORED);
    expect(shown("p2")).toEqual(["large", "small"]);
    await size.fail();
    expect(shown("p2")).toEqual(["small", "large"]);
    expect(shown()).toEqual(STORED);
  });

  it("leave nothing behind: a later one that fails goes back to the order read since", async () => {
    await draw(node);
    const saves = [await save(FIRST), await save(SECOND)];
    await saves[1]!.fail();
    await saves[0]!.end();
    expect(shown()).toEqual(FIRST);
    // Somebody else puts them in another order.
    server.order = ["high", "mid", "low"];
    await act(async () => void (await client.refetchQueries()));
    await settled();
    expect(shown()).toEqual(["high", "mid", "low"]);
    server.read = unreachable;
    await (await save(STORED)).fail();
    expect(shown()).toEqual(["high", "mid", "low"]);
  });
});

describe("a new order saved from a table", () => {
  const saves: unknown[] = [];
  const actions = { updateProperty: { mutate: (change: unknown) => saves.push(change) } } as unknown as ReturnType<typeof useDatabaseActions>;
  const open = async (role: PageRole, { locked = false, writes = true } = {}) => {
    saves.length = 0;
    const properties = [
      { id: "p0", name: "Name", type: "title", position: 0, config: {} },
      { id: "p1", name: "Priority", type: "select", position: 1, config: { options: [{ id: "low", name: "Low", color: "gray" }, { id: "high", name: "High", color: "red" }] } },
    ];
    const rows = [{ id: "r1", title: "First", icon: null, values: { p1: "low" } }] as unknown as DatabaseRow[];
    const data = { id: "db1", title: "Ideas", role, locked, properties, views: [], rows, people: {}, related: {}, rollupTargets: {}, templates: [] } as unknown as DatabaseData;
    await draw(<TableView data={data} actions={writes ? actions : undefined} view={undefined} ctx={data} rows={rows} rowHref={(r) => `/page/${r.id}`} />);
  };

  it("is offered to an editor, and sends the ids alone", async () => {
    await open("editor");
    cell().onReorderOptions!(["high", "low"]);
    expect(saves).toEqual([{ propId: "p1", optionOrder: ["high", "low"] }]);
  });

  it.each([
    ["on a locked database", "full", { locked: true }],
    ["to a viewer", "viewer", {}],
    ["to a commenter", "commenter", {}],
    ["on a public page", "editor", { writes: false }],
  ] as [string, PageRole, { locked?: boolean; writes?: boolean }][])("is not offered %s", async (_, role, over) => {
    await open(role, over);
    expect(cell()).toBeDefined();
    expect(cell().onReorderOptions).toBeUndefined();
  });
});

describe("a new order of the views", () => {
  const shown = () => client.getQueryData<DatabaseData>(dbKey("db1"))?.views.map((v) => v.id).join("");
  const reorder = async (ids: string) => {
    await act(async () => actions.reorderViews.mutate([...ids]));
    await settled();
  };
  const sent = () => server.sent.map(({ body }) => (body as { ids: string[] }).ids.join(""));

  it("shows before the server answers", async () => {
    await draw(<Actions />);
    const save = later();
    server.save = save.wait;
    await reorder("cab");
    expect(shown()).toBe("cab");
    await save.end();
    expect([shown(), sent(), server.alerts]).toEqual(["cab", ["cab"], []]);
  });

  it("is kept when somebody added and deleted one meanwhile", async () => {
    await draw(<Actions />);
    server.views = ["a", "c", "new"];
    await reorder("cab");
    expect([sent(), server.views.join(" "), server.alerts]).toEqual([["cab", "canew"], "c a new", []]);
    expect(client.getQueryData<DatabaseData>(dbKey("db1"))?.views.map((v) => v.id)).toEqual(["c", "a", "new"]);
  });

  it("goes back when the server can't be reached", async () => {
    await draw(<Actions />);
    server.save = refuses(0, "offline", "You're offline.");
    server.read = refuses(0, "offline", "You're offline.");
    await reorder("cab");
    expect([shown(), server.alerts]).toEqual(["abc", ["You're offline."]]);
  });
});

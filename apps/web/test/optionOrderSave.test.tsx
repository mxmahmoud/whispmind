import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseData, DatabaseProperty, DatabaseRow, PageRole } from "@whispmind/shared";
import { FakeDocument, FakeNode } from "./fakeDom";
import type { CellProps } from "../src/database/Cell";

// The order of a column's options on its way to the server: what is sent, what is shown meanwhile, and what is shown
// when it is refused or the server can't be reached.

const { server, cells } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      /** The order the server has. */
      order: ["low", "mid", "high"],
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
      if (init.method === "PATCH") {
        server.sent.push({ path, method: init.method, body: init.body });
        await server.save?.();
        server.order = (init.body as { optionOrder: string[] }).optionOrder;
        return { property: column() };
      }
      if (path === "/databases/db1/rows/r1")
        return answer(() => ({ properties: [title, column()], row, people: {}, related: {}, rollupTargets: {}, ...server.row }));
      return {};
    },
    apiIfChanged: (path: string) =>
      answer(() => {
        if (!path.startsWith("/databases/db1")) throw new Error(`nobody answers ${path}`);
        return { data: { database: { id: "db1", title: "Ideas", role: "editor", locked: false, properties: [title, column()], views: [], rows: [row], people: {}, related: {}, rollupTargets: {} } }, etag: null, nativeGeneration: 0 };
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
  Object.assign(server, { order: ["low", "mid", "high"], reads: 0, save: null, read: null, row: { role: "editor", propertiesEditable: true } });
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

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 10))));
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
/** Something that ends when it is told to. */
const later = () => {
  let end!: () => void;
  const promise = new Promise<void>((resolve) => (end = resolve));
  return { wait: () => promise, end: () => act(async () => (end(), await new Promise((done) => setTimeout(done, 10)))) };
};
const refuses = (status: number, code: string, message: string) => async () => {
  throw new ApiError(status, code, message);
};
const orderOf = (properties: DatabaseProperty[] | undefined) => properties?.find((p) => p.id === "p1")?.config.options?.map((o) => o.id);

describe("a new order saved from the database", () => {
  let actions: ReturnType<typeof useDatabaseActions>;
  function Actions() {
    useDatabase("db1");
    actions = useDatabaseActions("db1");
    return null;
  }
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
    const data = { id: "db1", title: "Ideas", role, locked, properties, views: [], rows, people: {}, related: {}, rollupTargets: {} } as unknown as DatabaseData;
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

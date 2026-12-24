import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type CellValue, type DatabaseData, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";
import { FakeDocument, FakeNode } from "./fakeDom";
import type { CellProps } from "../src/database/Cell";

// The cells of a row opened as a page or in the side panel, over a slow server: what shows when its answers, and reads
// of the row, cross with other changes of the same row, made there or in the table beside it.

const { server, cells } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      row: null as unknown as DatabaseRow,
      /** Counts the changes: each gives the row a newer time. */
      clock: 0,
      sent: [] as unknown[],
      /** How often the row was read. */
      reads: 0,
      alerts: [] as string[],
      /** What a saved cell waits for on its way to the server, and what its answer and a read wait for on their way back. */
      arrival: null as null | (() => Promise<void>),
      answer: null as null | (() => Promise<void>),
      read: null as null | (() => Promise<void>),
      /** What the server says of a change it does not take. */
      refuses: null as null | string,
      /** Whether a change can't reach the server. */
      down: false,
      /** Whether somebody has deleted the row: the server then only says that it finds nothing. */
      gone: false,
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
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    isOnline: () => true,
    api: async (path: string, init: { method?: string; body?: { values: Record<string, CellValue> } } = {}) => {
      if (path !== "/databases/db1/rows/r1") return {};
      if (init.method === "PATCH") {
        server.sent.push(init.body!.values);
        await server.arrival?.();
        if (server.down) throw new real.ApiError(0, "offline", "You're offline.");
        if (server.gone) throw new real.ApiError(404, "not_found", "Not found.");
        if (server.refuses) throw new real.ApiError(400, "invalid_input", server.refuses);
        change(init.body!.values);
        const answer = structuredClone({ row: server.row, related: {}, people: {} });
        await server.answer?.();
        return answer;
      }
      server.reads++;
      const found = structuredClone({ properties: PROPERTIES, row: server.row, role: "editor", propertiesEditable: true, people: {}, related: {}, rollupTargets: {} });
      await server.read?.();
      return found;
    },
    apiIfChanged: async () => {
      const database = structuredClone({ id: "db1", title: "Ideas", role: "editor", locked: false, properties: PROPERTIES, views: [], rows: [server.row], people: {}, related: {}, rollupTargets: {} });
      return { data: { database }, etag: null, fromOffline: false, nativeGeneration: 1 };
    },
  };
});

import { dbKey, useDatabase, useDatabaseActions } from "../src/database/hooks";
import { RowProperties } from "../src/database/RowProperties";
import { flush } from "../src/lib/offline";

const PROPERTIES = [
  { id: "p_title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "p_note", name: "Note", type: "text", config: {}, position: 1 },
  { id: "p_num", name: "Num", type: "number", config: {}, position: 2 },
  { id: "p_tags", name: "Tags", type: "multi_select", config: { options: ["Aa", "Bb", "Cc"].map((name) => ({ id: name, name, color: "gray" })) }, position: 3 },
] as unknown as DatabaseProperty[];
const timeOf = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
/** Changes cells of the row the server has: by a save, or by somebody else. */
function change(values: Record<string, CellValue>) {
  server.row = { ...server.row, values: { ...server.row.values, ...values }, updatedAt: timeOf(++server.clock) };
}

let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  const doc = new FakeDocument();
  // As the app sets it up (main.tsx): a request that fails is not repeated.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" }, mutations: { networkMode: "always" } } });
  const row = { id: "r1", title: "First", icon: null, values: { p_note: "Draft", p_num: 1, p_tags: [] }, createdAt: timeOf(0), updatedAt: timeOf(0) } as unknown as DatabaseRow;
  Object.assign(server, { row, clock: 0, sent: [], reads: 0, alerts: [], arrival: null, answer: null, read: null, refuses: null, down: false, gone: false });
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

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));

let table: ReturnType<typeof useDatabaseActions>;
/** The table of the same database, beside the row's side panel. */
function Table() {
  useDatabase("db1");
  table = useDatabaseActions("db1");
  return null;
}
/** Opens the row, `beside`: next to its table. */
async function open({ beside = false } = {}) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root!.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          {beside && <Table />}
          <RowProperties databaseId="db1" rowId="r1" />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
}
const cell = (propId: string) => cells.get(propId) as CellProps;
/** What the row's page shows in some cells. */
const shown = (...propIds: string[]) => propIds.map((id) => cell(id).value);
const save = async (propId: string, value: CellValue) => {
  await act(async () => cell(propId).onChange(value));
  await settled();
};
/** Ticks an option in the menu of the tags: the new choice is made of the one shown. */
const tick = (tag: string) => save("p_tags", [...(cell("p_tags").value as string[]), tag]);
/** The row is read again, as when its page is told of somebody else's change. */
const readAgain = async () => {
  await act(async () => void client.invalidateQueries({ queryKey: ["database-row", "r1"] }));
  await settled();
};
/** Holds back what comes from the server or goes there. Each is let go on its own, by its place in their order. */
function hold(which: "arrival" | "answer" | "read") {
  const waiting: (() => void)[] = [];
  server[which] = () => new Promise((done) => waiting.push(done));
  return async (index: number) => {
    await act(async () => waiting[index]!());
    await settled();
  };
}

describe("changes of a row on its own page, and a slow server", () => {
  it("keeps every one of three quick ticks", async () => {
    await open();
    const answer = hold("answer");
    await tick("Aa");
    await tick("Bb");
    await answer(0);
    // The answer to the first knows nothing of the second, which is still being saved.
    expect(shown("p_tags")).toEqual([["Aa", "Bb"]]);
    await tick("Cc");
    await answer(1);
    expect(shown("p_tags")).toEqual([["Aa", "Bb", "Cc"]]);
    await answer(2);
    expect(server.row.values.p_tags).toEqual(["Aa", "Bb", "Cc"]);
    expect(shown("p_tags")).toEqual([["Aa", "Bb", "Cc"]]);
  });

  it("keeps the later change, also while the one before it is answered and it is not", async () => {
    await open();
    const answer = hold("answer");
    await save("p_note", "Second draft");
    await save("p_note", "Final");
    await answer(0);
    expect(shown("p_note")).toEqual(["Final"]);
    await answer(1);
    expect(shown("p_note")).toEqual(["Final"]);
  });

  it("keeps a change of another cell made before the one that is answered first", async () => {
    await open();
    const arrive = hold("arrival");
    await save("p_note", "Final");
    await save("p_num", 5);
    await arrive(1);
    expect(server.row.values).toMatchObject({ p_note: "Draft", p_num: 5 });
    expect(shown("p_note", "p_num")).toEqual(["Final", 5]);
    await arrive(0);
    expect(shown("p_note", "p_num")).toEqual(["Final", 5]);
  });

  it("takes from an answer what somebody else changed", async () => {
    await open();
    change({ p_num: 7 });
    await save("p_note", "Final");
    expect(shown("p_note", "p_num")).toEqual(["Final", 7]);
  });

  it("gives up a read that was on its way, and makes it again after the answer", async () => {
    await open();
    const read = hold("read");
    await readAgain();
    const answer = hold("answer");
    await save("p_note", "Final");
    await read(0);
    expect(shown("p_note")).toEqual(["Final"]);
    // Not before the answer: until then the server may not have the new value.
    expect(server.reads).toBe(2);
    change({ p_num: 7 });
    await answer(0);
    expect(shown("p_note", "p_num")).toEqual(["Final", 1]);
    // The row is not read every few seconds, as a table is: without this read, somebody else's change would not show.
    expect(server.reads).toBe(3);
    await read(1);
    expect(shown("p_note", "p_num")).toEqual(["Final", 7]);
  });

  it("shows what is being saved over a read that knows nothing of it yet", async () => {
    await open();
    const arrive = hold("arrival");
    await save("p_note", "Final");
    await readAgain();
    expect(server.reads).toBe(2);
    expect(shown("p_note")).toEqual(["Final"]);
    await arrive(0);
    expect(shown("p_note")).toEqual(["Final"]);
  });

  it("shows the saved value when a read made before the server had it is answered after the save", async () => {
    await open();
    const arrive = hold("arrival");
    const read = hold("read");
    await save("p_note", "Final");
    await readAgain();
    await arrive(0);
    await read(0);
    expect(shown("p_note")).toEqual(["Final"]);
    await read(1);
    expect(shown("p_note")).toEqual(["Final"]);
    expect(server.reads).toBe(3);
  });

  it("shows what somebody else made of the cell after the save, though that is read before the save is answered", async () => {
    await open();
    const answer = hold("answer");
    await save("p_note", "Final");
    change({ p_note: "Filed" });
    await readAgain();
    await answer(0);
    expect(shown("p_note")).toEqual(["Filed"]);
  });

  it("shows the value the server has once a change is refused, and keeps another one under way", async () => {
    await open();
    const arrive = hold("arrival");
    await save("p_note", "Final");
    await save("p_num", 5);
    server.refuses = "Too long";
    await arrive(0);
    expect(server.alerts).toEqual(["Too long"]);
    expect(shown("p_note", "p_num")).toEqual(["Draft", 5]);
    server.refuses = null;
    await arrive(1);
    expect(shown("p_note", "p_num")).toEqual(["Draft", 5]);
  });

  it("makes the read it gave up again also when the change has to wait for the connection", async () => {
    await open();
    const read = hold("read");
    await readAgain();
    server.down = true;
    await save("p_note", "Final");
    expect(server.reads).toBe(3);
    await read(1);
    expect(shown("p_note")).toEqual(["Final"]);
    // Kept on the device until the server can be reached.
    server.down = false;
    await act(async () => flush());
    expect(server.sent).toEqual([{ p_note: "Final" }, { p_note: "Final" }]);
    expect(server.row.values.p_note).toBe("Final");
  });

  it("sends the saves of one cell one after another, so that none of three quick ticks is lost on the way", async () => {
    await open();
    const took = [40, 20, 1];
    server.arrival = () => new Promise((done) => setTimeout(done, took.shift()));
    for (const tag of ["Aa", "Bb", "Cc"]) await tick(tag);
    expect(server.sent).toEqual([{ p_tags: ["Aa"] }]);
    expect(shown("p_tags")).toEqual([["Aa", "Bb", "Cc"]]);
    await act(async () => void (await new Promise((done) => setTimeout(done, 120))));
    expect(server.sent).toEqual([{ p_tags: ["Aa"] }, { p_tags: ["Aa", "Bb"] }, { p_tags: ["Aa", "Bb", "Cc"] }]);
    expect(server.row.values.p_tags).toEqual(["Aa", "Bb", "Cc"]);
    expect(shown("p_tags")).toEqual([["Aa", "Bb", "Cc"]]);
  });

  it("keeps the last of several changes of a cell for later when the connection goes while they are on their way", async () => {
    await open();
    const arrive = hold("arrival");
    await save("p_note", "Second draft");
    await save("p_note", "Final");
    server.down = true;
    server.arrival = null;
    await arrive(0);
    // Both are kept on the device, as the one change they come to.
    expect(shown("p_note")).toEqual(["Final"]);
    expect(server.row.values.p_note).toBe("Draft");
    server.sent = [];
    server.down = false;
    await act(async () => flush());
    await settled();
    expect(server.sent).toEqual([{ p_note: "Final" }]);
    expect(server.row.values.p_note).toBe("Final");
    expect(server.alerts).toEqual([]);
  });

  it("says that the row is gone, and the change not saved, when somebody has deleted it meanwhile", async () => {
    await open();
    server.gone = true;
    await save("p_note", "Final");
    expect(server.alerts).toEqual([t("error.rowGone")]);
  });
});

describe("changes of a row in its side panel and in the table beside it", () => {
  const inTable = () => client.getQueryData<DatabaseData>(dbKey("db1"))!.rows[0]!.values;

  it("stay over each other's answers", async () => {
    await open({ beside: true });
    const arrive = hold("arrival");
    await save("p_note", "Final");
    await act(async () => table.updateCell.mutate({ rowId: "r1", propId: "p_num", value: 5 }));
    await settled();
    // The table's is answered first.
    await arrive(1);
    expect(server.row.values).toMatchObject({ p_note: "Draft", p_num: 5 });
    expect(inTable()).toMatchObject({ p_note: "Final", p_num: 5 });
    await arrive(0);
    expect(shown("p_note", "p_num")).toEqual(["Final", 5]);
    expect(inTable()).toMatchObject({ p_note: "Final", p_num: 5 });
  });

  it("a refused one of the panel does not stay in the table", async () => {
    await open({ beside: true });
    const arrive = hold("arrival");
    await save("p_note", "Final");
    await act(async () => void client.refetchQueries({ queryKey: dbKey("db1") }));
    await settled();
    expect(inTable().p_note).toBe("Final");
    server.refuses = "Too long";
    await arrive(0);
    expect(inTable().p_note).toBe("Draft");
    expect(shown("p_note")).toEqual(["Draft"]);
  });

  it("wait for each other when they are of the same cell", async () => {
    await open({ beside: true });
    const arrive = hold("arrival");
    await act(async () => table.updateCell.mutate({ rowId: "r1", propId: "p_note", value: "Second draft" }));
    await settled();
    await save("p_note", "Final");
    expect(server.sent).toEqual([{ p_note: "Second draft" }]);
    await arrive(0);
    expect(server.sent).toEqual([{ p_note: "Second draft" }, { p_note: "Final" }]);
    await arrive(1);
    expect(server.row.values.p_note).toBe("Final");
    expect(inTable().p_note).toBe("Final");
    expect(shown("p_note")).toEqual(["Final"]);
  });

  it("a refused one of the table does not stay in the panel", async () => {
    await open({ beside: true });
    const arrive = hold("arrival");
    await act(async () => table.updateCell.mutate({ rowId: "r1", propId: "p_note", value: "Final" }));
    await settled();
    // The panel is read again meanwhile, and shows what is being saved.
    await readAgain();
    expect(shown("p_note")).toEqual(["Final"]);
    server.refuses = "Too long";
    await arrive(0);
    expect(server.alerts).toEqual(["Too long"]);
    expect(inTable().p_note).toBe("Draft");
    expect(shown("p_note")).toEqual(["Draft"]);
  });
});

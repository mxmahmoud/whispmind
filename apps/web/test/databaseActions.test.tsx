import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, type DatabaseData, type DatabaseProperty, type SelectOption } from "@whispmind/shared";
import { FakeDocument } from "./fakeDom";
import { settled } from "./settled";

// What the app sends to change a database, and what it shows meanwhile: many rows deleted at once, one option of a column, and a
// column or a view that is deleted.

const { server } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      data: null as unknown,
      sent: [] as { path: string; body: Record<string, unknown> }[],
      alerts: [] as string[],
      /** Called before a request is answered: with it a test fails one, or looks at the page meanwhile. */
      before: null as null | ((nth: number) => Promise<void> | void),
    },
  };
});
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void server.alerts.push(message) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { body?: Record<string, unknown> } = {}) => {
    const data = server.data as DatabaseData;
    // As it goes over the wire.
    const body = JSON.parse(JSON.stringify(init.body ?? {})) as Record<string, unknown>;
    server.sent.push({ path, body });
    await server.before?.(server.sent.length);
    if (path.endsWith("/rows/delete")) {
      const ids = new Set(body.ids as string[]);
      if (ids.size > 1000) throw new Error("Too many");
      data.rows = data.rows.filter((row) => !ids.has(row.id));
    }
    return {};
  },
  apiIfChanged: async () => ({ data: { database: structuredClone(server.data) }, etag: null, nativeGeneration: 0 }),
}));

import { useDatabase, useDatabaseActions } from "../src/database/hooks";

const option = (id: string, color: SelectOption["color"] = "gray"): SelectOption => ({ id, name: id, color });
const column = { id: "p1", name: "Priority", type: "select", position: 1, config: { options: [option("low"), option("mid"), option("high")], pageVisibility: "hideEmpty" } } as DatabaseProperty;

let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
let actions: ReturnType<typeof useDatabaseActions>;
let shown: DatabaseData | undefined;
function Database() {
  shown = useDatabase("db1").data;
  actions = useDatabaseActions("db1");
  return null;
}
const rowsShown = () => shown!.rows.length;

beforeEach(async () => {
  setLocaleResolver(() => "en");
  const rows = Array.from({ length: 2_600 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}`, icon: null, values: {} }));
  Object.assign(server, { data: { id: "db1", title: "Ideas", role: "editor", locked: false, properties: [column], views: [{ id: "v1", name: "All", type: "table", config: {}, position: 0 }], rows, people: {}, related: {}, rollupTargets: {} }, before: null });
  server.sent.length = server.alerts.length = 0;
  const doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: false }) }));
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" }, mutations: { networkMode: "always" } } });
  await act(async () => root!.render(<QueryClientProvider client={client}><Database /></QueryClientProvider>));
  await settled();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

describe("many rows deleted at once", () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `r${i}`);
  const parts = () => server.sent.map(({ body }) => (body.ids as string[]).length);
  const trash = async (count: number) => {
    act(() => actions.deleteRows.mutate(ids(count)));
    await settled();
    await settled();
  };

  it("go in parts of as many as the server takes, one after the other", async () => {
    expect(rowsShown()).toBe(2_600);
    await trash(2_500);
    expect(parts()).toEqual([1000, 1000, 500]);
    expect(new Set(server.sent.flatMap(({ body }) => body.ids as string[])).size).toBe(2_500);
    expect(rowsShown()).toBe(100);
    expect(server.alerts).toEqual([]);
  });

  it("say how many went when a part fails, and show the others again", async () => {
    server.before = (nth) => {
      if (nth === 2) throw new Error("The server is away.");
    };
    await trash(2_500);
    expect(parts()).toEqual([1000, 1000]);
    expect(server.alerts).toEqual(["1,000 of 2,500 rows are in the trash, then something went wrong: The server is away. The rows you still see weren't deleted. You can select them again."]);
    expect(rowsShown()).toBe(1_600);
  });

  it("say what the server said when few of them fail", async () => {
    server.before = () => {
      throw new Error("Not found.");
    };
    await trash(3);
    expect(server.alerts).toEqual(["Not found."]);
    expect(rowsShown()).toBe(2_600);
  });
});

describe("a column or a view that is deleted", () => {
  it.each([
    ["column", () => actions.deleteProperty.mutate("p1"), () => shown!.properties],
    ["view", () => actions.deleteView.mutate("v1"), () => shown!.views],
  ])("comes back when the server does not take it, and the person hears why (%s)", async (_, remove, left) => {
    let meanwhile = -1;
    server.before = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      meanwhile = left().length;
      throw new Error("Its values must stay unique.");
    };
    act(() => remove());
    await settled();
    expect(meanwhile).toBe(0);
    expect(left()).toHaveLength(1);
    expect(server.alerts).toEqual(["Its values must stay unique."]);
  });
});

describe("one option of a column", () => {
  const options = () => shown!.properties[0]!.config.options!;
  /** Changes the column, and says what was shown before the server had answered. */
  const change = async (what: Omit<Parameters<typeof actions.updateProperty.mutate>[0], "propId">) => {
    let meanwhile: SelectOption[] = [];
    server.before = async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      meanwhile = options();
    };
    act(() => actions.updateProperty.mutate({ propId: "p1", ...what }));
    await settled();
    return { meanwhile, body: server.sent.at(-1)!.body };
  };

  it("is sent alone as it changes, and shown so at once", async () => {
    const { meanwhile, body } = await change({ updateOption: { id: "mid", color: "red" } });
    expect(body).toEqual({ updateOption: { id: "mid", color: "red" } });
    expect(meanwhile).toEqual([option("low"), option("mid", "red"), option("high")]);
  });

  it("is sent as its id alone as it is deleted", async () => {
    const { meanwhile, body } = await change({ deleteOption: "mid" });
    expect(body).toEqual({ deleteOption: "mid" });
    expect(meanwhile).toEqual([option("low"), option("high")]);
  });

  it("doesn't go along with another setting of the column", async () => {
    const { meanwhile, body } = await change({ config: { ...column.config, default: "low" } });
    expect(body).toEqual({ config: { pageVisibility: "hideEmpty", default: "low" } });
    expect(meanwhile).toHaveLength(3);
  });
});

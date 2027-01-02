import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseProperty, type PropertyConfig, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// A new option on its way to the server, from the menu of a cell and from a column's settings: it is sent on its own,
// so that the options somebody else added meanwhile stay, and the cell gets the option that the server answers.

const { server } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    server: {
      type: "select" as string,
      options: [] as SelectOption[],
      /** The value of the one cell. */
      value: null as unknown,
      sent: [] as { path: string; body: Record<string, unknown> }[],
      alerts: [] as string[],
      /** Nothing can be read again. */
      offline: false,
      /** What happens once the entries were counted. */
      counted: null as null | (() => void),
      /** What a change of the column waits for, and what it ends with. */
      save: null as null | (() => Promise<unknown>),
    },
  };
});
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void server.alerts.push(message) }));
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  const properties = () => [
    { id: "p0", name: "Name", type: "title", position: 0, config: {} },
    { id: "p1", name: "Kind", type: server.type, position: 1, config: { options: structuredClone(server.options) } },
  ];
  const row = () => ({ id: "r1", title: "First", icon: null, values: { p1: server.value } });
  return {
    ...real,
    api: async (path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
      if (init.method === "PATCH" && init.body) {
        server.sent.push({ path, body: init.body });
        if (path.split("?")[0] === "/databases/db1/properties/p1") {
          await server.save?.();
          const gone = init.body.deleteOption;
          if (gone && path.endsWith("?guard=removal") && server.value === gone) throw new real.ApiError(409, "values_present", "1 row holds values that would be erased.");
          if (gone) server.options = server.options.filter((o) => o.id !== gone);
          const { addOption, config } = init.body as { addOption?: SelectOption; config?: PropertyConfig };
          // As the server does: an option of that id or name is the one to use.
          const there = addOption && server.options.find((o) => o.id === addOption.id || o.name.toLowerCase() === addOption.name.toLowerCase());
          if (addOption && !there) server.options = [...server.options, addOption];
          // Settings replace the options, whoever added them.
          if (config?.options) server.options = config.options;
          return { property: properties()[1], ...(addOption ? { option: there ?? addOption } : {}) };
        }
        server.value = (init.body.values as Record<string, unknown>).p1;
        return { row: row(), related: {}, people: {} };
      }
      if (path === "/databases/db1/query") {
        const total = server.value === (init.body as { filters: { value: string }[] }).filters[0]!.value ? 1 : 0;
        server.counted?.();
        return { total };
      }
      if (server.offline) throw new Error("You're offline.");
      if (path === "/databases/db1/rows/r1") return { properties: properties(), row: row(), role: "editor", propertiesEditable: true, people: {}, related: {}, rollupTargets: {} };
      return { users: [], pages: [], results: [] };
    },
    apiIfChanged: async () => {
      if (server.offline) throw new Error("You're offline.");
      return {
        data: { database: { id: "db1", title: "Ideas", role: "editor", locked: false, properties: properties(), views: [], rows: [row()], people: {}, related: {}, rollupTargets: {}, templates: [] } },
        etag: null,
        nativeGeneration: 0,
      };
    },
  };
});

import { ApiError } from "../src/lib/api";
import { useDatabase, useDatabaseActions } from "../src/database/hooks";
import { PropertySettings } from "../src/database/PropertySettings";
import { RowProperties } from "../src/database/RowProperties";
import { TableView } from "../src/database/DatabaseTable";
import { notePress } from "../src/lib/mobile";

const option = (id: string, name: string, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });

let doc: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  doc = new FakeDocument();
  // As the app sets it up (main.tsx): a request that fails is not repeated.
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" }, mutations: { networkMode: "always" } } });
  Object.assign(server, { type: "select", options: [option("a", "Aa"), option("b", "Bb")], value: null, save: null, offline: false, counted: null });
  server.sent.length = 0;
  server.alerts.length = 0;
  notePress({ type: "keydown" });
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  delete (FakeNode.prototype as unknown as Record<string, unknown>).getBoundingClientRect;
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
/** The database as its page has it: read once, then changed here. */
function Opened({ children }: { children: (data: DatabaseData, actions: ReturnType<typeof useDatabaseActions>) => ReactNode }) {
  const { data } = useDatabase("db1");
  const actions = useDatabaseActions("db1");
  return data ? children(data, actions) : null;
}
const PLACES = {
  "a table": () => <Opened>{(data, actions) => <TableView data={data} actions={actions} view={undefined} ctx={data} rows={data.rows} rowHref={(r) => `/page/${r.id}`} />}</Opened>,
  "a row's page": () => <RowProperties databaseId="db1" rowId="r1" />,
};

const all = (selector: string) => doc.body.querySelectorAll(selector);
const menu = () => all(".nt-pop")[0]!;
const field = () => menu().querySelector("input")!;
const rows = () => all("[role='option']");
const names = () => rows().map((r) => r.textContent.trim());
/** The cell of the column: the last one of the row. */
const cell = () => all("[role='gridcell']").at(-1)!;
const type = (text: string) => act(async () => void propsOf(field()).onChange({ target: { value: text } }));
const enter = () => act(async () => void propsOf(field()).onKeyDown({ key: "Enter", repeat: false, nativeEvent: { isComposing: false, keyCode: 13 }, preventDefault: () => {} }));
const click = (node: FakeNode | undefined) => act(async () => press(node));
const toColumn = () => server.sent.filter((s) => s.path === "/databases/db1/properties/p1").map((s) => s.body);
const toCell = () => server.sent.filter((s) => s.path === "/databases/db1/rows/r1").map((s) => (s.body.values as Record<string, unknown>).p1);
/** Something that ends when it is told to. */
const later = () => {
  let end!: () => void;
  const promise = new Promise<void>((resolve) => (end = resolve));
  return { wait: () => promise, end: () => (end(), settled()) };
};
const refuses = (status: number, code: string, message: string) => async () => {
  throw new ApiError(status, code, message);
};
/** Opens the menu of the cell and types a name in it. */
const typeInMenu = async (name: string) => {
  await click(cell());
  await type(name);
};

describe.each(Object.entries(PLACES))("an option created in a cell of %s", (_, place) => {
  it("is sent on its own, and leaves the one somebody else added since the column was read", async () => {
    await draw(place());
    server.options = [...server.options, option("d", "Dd")];
    await typeInMenu("Zz");
    await click(rows().find((r) => r.textContent.trim() === t("option.create", { name: "Zz" })));
    await settled();
    expect(toColumn()).toEqual([{ addOption: { id: expect.any(String), name: "Zz", color: expect.any(String) } }]);
    expect(server.options.map((o) => o.name)).toEqual(["Aa", "Bb", "Dd", "Zz"]);
    // The cell holds the new option, and the menu lists it, with the other one read by now.
    const made = server.options.at(-1)!;
    expect(toCell()).toEqual([made.id]);
    expect(names()).toEqual(["Aa", "Bb", "Dd", "Zz"]);
    expect(rows().filter((r) => r.getAttribute("aria-selected") === "true").map((r) => r.textContent.trim())).toEqual(["Zz"]);
  });

  it("is the option of that name when somebody else has just added one: the cell gets the id the server answers", async () => {
    server.type = "multi_select";
    server.value = ["a"];
    await draw(place());
    server.options = [...server.options, option("theirs", "ZZ")];
    await typeInMenu("Zz");
    await enter();
    await settled();
    expect(toColumn()).toHaveLength(1);
    expect(toCell()).toEqual([["a", "theirs"]]);
    expect(names().filter((n) => n.toLowerCase() === "zz")).toEqual(["ZZ"]);
  });

  it("changes neither the column nor the cell when it is refused, and the text stays in the menu", async () => {
    await draw(place());
    server.save = refuses(423, "locked", "This database is locked.");
    await typeInMenu("Zz");
    await enter();
    await settled();
    expect(toColumn()).toHaveLength(1);
    expect(toCell()).toEqual([]);
    expect(propsOf(field()).value).toBe("Zz");
    expect(server.options.map((o) => o.name)).toEqual(["Aa", "Bb"]);
  });
});

describe("an option created in a cell of a table, before the server answers", () => {
  it("shows at once, and gives way to the one the server answers", async () => {
    // A multi-select, whose menu stays open.
    server.type = "multi_select";
    await draw(PLACES["a table"]());
    const save = later();
    server.save = save.wait;
    server.options = [...server.options, option("theirs", "ZZ")];
    await typeInMenu("Zz");
    await enter();
    await settled();
    await type("");
    expect(names()).toEqual(["Aa", "Bb", "Zz"]);
    await save.end();
    expect(names()).toEqual(["Aa", "Bb", "ZZ"]);
    expect(server.value).toEqual(["theirs"]);
  });

  it("is not lost to a message: a refusal is told", async () => {
    await draw(PLACES["a table"]());
    server.save = refuses(423, "locked", "This database is locked.");
    await typeInMenu("Zz");
    await enter();
    await settled();
    expect(server.alerts).toEqual(["This database is locked."]);
  });
});

describe("options added in the settings of a column", () => {
  const settings = () => (
    <Opened>{(data, actions) => <PropertySettings data={data} prop={data.properties.find((p) => p.id === "p1") as DatabaseProperty} actions={actions} onDeleted={() => {}} />}</Opened>
  );
  /** The menu of the property on the row's own page, opened from its name. */
  const rowMenu = async () => {
    await draw(PLACES["a row's page"]());
    await click(all("[data-property-label]")[0]);
  };
  const place = (group?: "todo" | "in_progress" | "done") =>
    all("[data-new-option]").find((n) => n.getAttribute("aria-label") === (group ? `${t("option.add")} (${t(`status.group.${group}`)})` : t("option.add")))!;
  const write = (field: FakeNode, text: string) => act(async () => void propsOf(field).onChange({ target: { value: text } }));
  const pressEnter = (field: FakeNode, composing = false) =>
    act(async () => void propsOf(field).onKeyDown({ key: "Enter", nativeEvent: { isComposing: composing, keyCode: 13 }, preventDefault: () => {} }));
  const added = (...names: string[]) => names.map((name) => ({ addOption: { id: expect.any(String), name, color: expect.any(String) } }));
  const listed = () => all("[data-option-row]").map((r) => propsOf(r.querySelectorAll("input")[0]!).defaultValue);

  it.each([
    ["a column's menu", () => draw(settings())],
    ["a row's page", rowMenu],
  ])("go one after the other with Enter, each on its own, in %s", async (_, open) => {
    server.options = [];
    await open();
    expect(all("[data-options-editor]")[0]!.textContent).toContain(t("option.help"));
    // Somebody else's, not read here yet.
    server.options = [option("d", "Dd")];
    for (const name of ["Music", " Food "]) {
      await write(place(), name);
      await pressEnter(place());
      expect(propsOf(place()).value).toBe("");
      await settled();
    }
    await pressEnter(place());
    expect(toColumn()).toEqual(added("Music", "Food"));
    expect(server.options.map((o) => o.name)).toEqual(["Dd", "Music", "Food"]);
    expect(listed()).toEqual(["Dd", "Music", "Food"]);
    expect(all("[data-options-editor]")[0]!.textContent).not.toContain(t("option.help"));
    expect(toCell()).toEqual([]);
  });

  it.each([
    ["a column's menu", () => draw(settings())],
    ["a row's page", rowMenu],
  ])("all show while the server has not answered, also when the first is answered before the second, in %s", async (_, open) => {
    server.options = [];
    await open();
    const first = later();
    const second = later();
    server.save = first.wait;
    await write(place(), "Music");
    await pressEnter(place());
    await settled();
    server.save = second.wait;
    await write(place(), "Food");
    await pressEnter(place());
    await settled();
    expect(listed()).toEqual(["Music", "Food"]);
    await first.end();
    expect(listed()).toEqual(["Music", "Food"]);
    await second.end();
    expect(listed()).toEqual(["Music", "Food"]);
    expect(server.options.map((o) => o.name)).toEqual(["Music", "Food"]);
  });

  it("are not made twice, and the person is told", async () => {
    await draw(settings());
    await write(place(), " aA ");
    await pressEnter(place());
    expect(toColumn()).toEqual([]);
    expect(all("[data-options-editor]")[0]!.textContent).toContain(t("option.isThere", { name: "Aa" }));
  });

  it("are added as the field is left or its button is pressed, and not by the Enter of an input method", async () => {
    await draw(settings());
    await write(place(), "日記");
    await pressEnter(place(), true);
    expect(toColumn()).toEqual([]);
    place().focus();
    await act(async () => place().blur());
    await write(place(), "Zz");
    await click(all("[data-new-option-add]")[0]);
    await settled();
    expect(toColumn()).toEqual(added("日記", "Zz"));
    // For the next one.
    expect(doc.activeElement).toBe(place());
  });

  it("are not added half typed, when another window comes to the front", async () => {
    await draw(settings());
    place().focus();
    await write(place(), "Mus");
    // The browser tells the field, which stays the one in use on its page.
    await act(async () => void propsOf(place()).onBlur({ target: place() }));
    expect(toColumn()).toEqual([]);
    expect(propsOf(place()).value).toBe("Mus");
  });

  it.each([
    ["a column's menu", () => draw(settings())],
    ["a row's page", rowMenu],
  ])("don't stay in the list when they could not be saved, in %s", async (_, open) => {
    await open();
    server.save = async () => {
      server.offline = true;
      throw new Error("You're offline.");
    };
    await write(place(), "Zz");
    await pressEnter(place());
    await settled();
    expect(server.alerts).toEqual(["You're offline."]);
    expect(listed()).toEqual(["Aa", "Bb"]);
  });

  it.each([
    ["a column's menu", () => draw(settings())],
    ["a row's page", rowMenu],
  ])("stay when an entry got one after they were counted, and the person is told, in %s", async (_, open) => {
    await open();
    server.counted = () => void (server.value = "a");
    await click(all("[data-option-delete='a']")[0]);
    await settled();
    expect(server.sent.map((s) => s.path)).toEqual(["/databases/db1/properties/p1?guard=removal"]);
    expect(server.sent[0]!.body).toEqual({ deleteOption: "a" });
    expect(server.alerts).toEqual([t("option.usedNow")]);
    expect(server.value).toBe("a");
    expect(listed()).toEqual(["Aa", "Bb"]);
    // Nobody has the other one.
    await click(all("[data-option-delete='b']")[0]);
    await settled();
    expect(listed()).toEqual(["Aa"]);
  });

  it("have the category of a status they are typed under", async () => {
    server.type = "status";
    server.options = [option("new", "New", "todo"), option("done", "Finished", "done")];
    await draw(settings());
    await write(place("in_progress"), "Under way");
    await pressEnter(place("in_progress"));
    await settled();
    expect(toColumn()).toEqual([{ addOption: { id: expect.any(String), name: "Under way", color: expect.any(String), group: "in_progress" } }]);
    expect(all("[data-option-row]")).toHaveLength(3);
  });
});

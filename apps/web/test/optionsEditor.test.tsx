import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPTION_NAME_MAX, t, type DatabaseData, type DatabaseProperty, type OptionChange, type PropertyConfig, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// The options in a column's settings: the arrows and the grip that put them in order.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the button editor, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
/** How many entries have an option, as the server says; null: it doesn't. */
const used = vi.hoisted(() => ({ total: null as number | null, asked: [] as { path: string; body: unknown }[] }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init?: { body?: unknown }) => {
    if (!path.endsWith("/query")) return { users: [], pages: [], results: [] };
    used.asked.push({ path, body: init?.body });
    if (used.total === null) throw new Error("You're offline.");
    return { total: used.total };
  },
}));
const confirmed = vi.hoisted(() => ({ answer: true, asked: [] as string[] }));
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), askConfirm: async (message: string) => (confirmed.asked.push(message), confirmed.answer) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { PropertyMenu } from "../src/database/PropertyMenu";

const option = (id: string, name: string, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });
const PRIORITIES = [option("low", "Low"), option("mid", "Medium"), option("high", "High")];
const STAGES = [option("new", "New", "todo"), option("later", "Later", "todo"), option("doing", "Under way", "in_progress"), option("done", "Finished", "done")];

let doc: FakeDocument;
let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
let orders: string[][] = [];
let configs: PropertyConfig[] = [];
let changes: OptionChange[] = [];
let deleted: string[] = [];
/** Whether each was to go only while no entry has it. */
let ifUnused: boolean[] = [];

beforeEach(() => {
  doc = new FakeDocument();
  orders = [];
  configs = [];
  changes = [];
  deleted = [];
  ifUnused = [];
  used.total = null;
  used.asked.length = 0;
  confirmed.asked.length = 0;
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function open(type: "select" | "status" | "multi_select", options: SelectOption[], { ordered = true, config = {} }: { ordered?: boolean; config?: PropertyConfig } = {}) {
  const { createRoot } = await import("react-dom/client");
  const prop = { id: "p1", name: "Column", type, position: 1, config: { options, ...config } } as unknown as DatabaseProperty;
  const data = { id: "db1", title: "Ideas", properties: [prop], views: [], rows: [], people: {} } as unknown as DatabaseData;
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <PropertyMenu
            prop={prop}
            properties={[prop]}
            databaseId="db1"
            data={data}
            onRename={() => {}}
            onChangeType={() => {}}
            onChangeConfig={(c) => configs.push(c)}
            onChangeOption={(change) => changes.push(change)}
            onDeleteOption={(id, unused) => (deleted.push(id), ifUnused.push(unused))}
            onAddOption={() => {}}
            onReorderOptions={ordered ? (ids) => orders.push(ids) : undefined}
            onDelete={() => {}}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
}

const all = (selector: string, within: FakeNode = doc.body) => within.querySelectorAll(selector);
const labelled = (label: string) => all("button").find((b) => b.getAttribute("aria-label") === label);
const up = (name: string) => labelled(t("option.moveUp", { name }))!;
const down = (name: string) => labelled(t("option.moveDown", { name }))!;
const rowOf = (id: string) => all(`[data-option-row='${id}']`)[0]!;
const classes = (node: FakeNode) => (node.getAttribute("class") ?? "").split(" ");
const click = (node: FakeNode) => act(async () => press(node));

describe("the arrows of an option", () => {
  it("are there only where the order can be changed, and for more than one option", async () => {
    await open("select", PRIORITIES, { ordered: false });
    expect(up("Medium")).toBeUndefined();
    expect(all("[data-option-grip]")).toHaveLength(0);
    await act(async () => root?.unmount());
    await open("select", [PRIORITIES[0]!]);
    expect(up("Low")).toBeUndefined();
    expect(all("[data-option-grip]")).toHaveLength(0);
    await act(async () => root?.unmount());
    await open("select", PRIORITIES);
    expect(up("Medium")).toBeDefined();
    expect(down("Medium")).toBeDefined();
    expect(all("[data-option-grip]")).toHaveLength(3);
  });

  it("send every id in the new order, and never the settings of the column", async () => {
    await open("select", PRIORITIES);
    await click(up("High"));
    await click(down("Low"));
    expect(orders).toEqual([
      ["low", "high", "mid"],
      ["mid", "low", "high"],
    ]);
    expect(configs).toEqual([]);
  });

  it("do nothing at the ends, where they keep the keyboard's focus", async () => {
    await open("multi_select", PRIORITIES);
    for (const end of [up("Low"), down("High")]) {
      expect(end.getAttribute("aria-disabled")).toBe("true");
      expect(propsOf(end).disabled).toBeUndefined();
      await click(end);
    }
    expect(orders).toEqual([]);
    for (const other of [down("Low"), up("Medium"), down("Medium"), up("High")]) expect(other.getAttribute("aria-disabled")).toBe("false");
  });

  it("move a status option within its category", async () => {
    await open("status", STAGES);
    expect(down("Later").getAttribute("aria-disabled")).toBe("true");
    expect(up("Under way").getAttribute("aria-disabled")).toBe("true");
    expect(down("Under way").getAttribute("aria-disabled")).toBe("true");
    await click(down("Later"));
    await click(up("Finished"));
    expect(orders).toEqual([]);
    await click(up("Later"));
    expect(orders).toEqual([["later", "new", "doing", "done"]]);
    expect(configs).toEqual([]);
  });

  it("are 44 px high and wide on a phone, as the other buttons of the option, and submit nothing", async () => {
    await open("select", PRIORITIES);
    for (const arrow of [up("Medium"), down("Medium")]) {
      expect(classes(arrow)).toEqual(expect.arrayContaining(["max-md:min-h-11", "max-md:min-w-11", "touch:min-h-11", "touch:min-w-11"]));
      expect(propsOf(arrow).type).toBe("button");
      expect(propsOf(arrow).title).toBe(arrow.getAttribute("aria-label"));
    }
    for (const other of [all("[data-option-delete='mid']")[0]!, all("select", rowOf("mid"))[0]!.parentNode!]) expect(classes(other)).toEqual(expect.arrayContaining(["max-md:size-11", "touch:size-11"]));
  });
});

describe("the grip of an option", () => {
  const event = (at: FakeNode, to: FakeNode | null = null) => {
    const data: Record<string, string> = {};
    const e = { currentTarget: at, relatedTarget: to, taken: false, data, dataTransfer: { effectAllowed: "", dropEffect: "", setData: (kind: string, value: string) => (data[kind] = value) } };
    return Object.assign(e, { preventDefault: () => (e.taken = true) });
  };
  const start = async (id: string) => {
    const grip = all("[data-option-grip]", rowOf(id))[0]!;
    const e = event(grip);
    await act(async () => propsOf(grip).onDragStart(e));
    return e;
  };
  const over = async (id: string) => {
    const e = event(rowOf(id));
    await act(async () => propsOf(rowOf(id)).onDragOver?.(e));
    return e.taken;
  };
  const drop = (id: string) => act(async () => propsOf(rowOf(id)).onDrop?.(event(rowOf(id))));
  const marked = () => all("[data-option-row]").filter((r) => classes(r).includes("ring-blue-400")).map((r) => r.getAttribute("data-option-row"));

  it("carries the option's id under a type of the app's own, and no text a field would take", async () => {
    await open("select", PRIORITIES);
    const e = await start("mid");
    expect(e.data).toEqual({ "application/x-whispmind-option": "mid" });
    // A finger uses the arrows.
    expect(classes(all("[data-option-grip]")[0]!)).toContain("touch:hidden");
  });

  it("puts the option in the place of the one it is dropped on", async () => {
    await open("select", PRIORITIES);
    await start("low");
    expect(await over("low")).toBe(false);
    expect(await over("high")).toBe(true);
    expect(marked()).toEqual(["high"]);
    await drop("high");
    expect(orders).toEqual([["mid", "high", "low"]]);
    expect(configs).toEqual([]);
    expect(marked()).toEqual([]);
  });

  it("marks the row only while the option is over it", async () => {
    await open("select", PRIORITIES);
    await start("low");
    await over("mid");
    // Onto the name in the same row, then onto another row.
    await act(async () => propsOf(rowOf("mid")).onDragLeave(event(rowOf("mid"), rowOf("mid").children[0]!)));
    expect(marked()).toEqual(["mid"]);
    await act(async () => propsOf(rowOf("mid")).onDragLeave(event(rowOf("mid"), rowOf("high"))));
    expect(marked()).toEqual([]);
    await act(async () => propsOf(all("[data-option-grip]", rowOf("low"))[0]).onDragEnd());
    expect(await over("mid")).toBe(false);
  });

  it("changes nothing on an option of another category", async () => {
    await open("status", STAGES);
    await start("new");
    expect(await over("done")).toBe(false);
    await drop("done");
    expect(orders).toEqual([]);
    expect(await over("later")).toBe(true);
    await drop("later");
    expect(orders).toEqual([["later", "new", "doing", "done"]]);
    expect(configs).toEqual([]);
  });
});

describe("the default value of the column", () => {
  it.each([
    ["select", "mid"],
    ["multi_select", ["low", "mid"]],
  ] as const)("stays when its menu is opened with Enter and Enter is pressed again (%s)", async (type, value) => {
    await open(type, PRIORITIES, { config: { default: value as never } });
    const cell = all("[role='gridcell']", all("[data-default-value]")[0]!)[0]!;
    await act(async () => propsOf(cell).onKeyDown({ key: "Enter", preventDefault: () => {} }));
    const menu = all(".nt-pop")[0]!;
    const field = all("input", menu)[0]!;
    expect(propsOf(field).placeholder).toBe(t("option.search"));
    const enter = { key: "Enter", repeat: false, nativeEvent: { isComposing: false, keyCode: 13 }, preventDefault: () => {} };
    await act(async () => propsOf(field).onKeyDown(enter));
    await act(async () => propsOf(field).onKeyDown({ ...enter, repeat: true }));
    expect(configs).toEqual([]);
    // The order is changed above it, not here.
    expect(all("[data-option-grip]", menu)).toHaveLength(0);
    // A click still chooses.
    await click(all("[role='option']", menu).find((r) => r.textContent.trim() === "High")!);
    expect(configs).toHaveLength(1);
  });
});

describe("one option changed or deleted", () => {
  const field = (label: string, id: string) => all("select, input", rowOf(id)).find((f) => f.getAttribute("aria-label") === label)!;

  it("is sent as what changes of that one, and never with the others as this menu knows them", async () => {
    await open("status", STAGES);
    await act(async () => propsOf(field(t("option.colorOf", { name: "Later" }), "later")).onChange({ target: { value: "red" } }));
    await act(async () => propsOf(field(t("status.groupOf", { name: "Later" }), "later")).onChange({ target: { value: "done" } }));
    const name = { value: "Later" };
    await act(async () => propsOf(field(t("option.name"), "later")).onFocus({ target: name }));
    name.value = " Some day ";
    await act(async () => propsOf(field(t("option.name"), "later")).onBlur({ target: name }));
    expect(changes).toEqual([
      { id: "later", color: "red" },
      { id: "later", group: "done" },
      { id: "later", name: "Some day" },
    ]);
    expect(configs).toEqual([]);
  });

  it("is deleted by its id, once the question is answered", async () => {
    await open("select", PRIORITIES);
    confirmed.answer = false;
    const bin = () => all("button", rowOf("mid")).find((b) => b.getAttribute("title") === t("option.delete"))!;
    await click(bin());
    // Without a connection nobody can say how many have it.
    expect(confirmed.asked).toEqual([t("option.confirmDelete", { name: "Medium" })]);
    expect(deleted).toEqual([]);
    confirmed.answer = true;
    await click(bin());
    expect(deleted).toEqual(["mid"]);
    expect(configs).toEqual([]);
  });
});

describe("an option about to be deleted", () => {
  const bin = (id: string) => all(`[data-option-delete='${id}']`)[0]!;

  it("goes at once when no entry has it", async () => {
    used.total = 0;
    await open("select", PRIORITIES);
    bin("mid").focus();
    await click(bin("mid"));
    expect(confirmed.asked).toEqual([]);
    expect(deleted).toEqual(["mid"]);
    expect(used.asked).toEqual([{ path: "/databases/db1/query", body: { filters: [{ propertyId: "p1", operator: "is", value: "mid" }], limit: 1, columns: ["p1"] } }]);
    // The keyboard goes on from the next one.
    expect(doc.activeElement).toBe(bin("high"));
    // The server looks once more: an entry may have got it since.
    expect(ifUnused).toEqual([true]);
  });

  it("leaves the keyboard in the field for a new one when it was the last", async () => {
    used.total = 0;
    await open("select", [PRIORITIES[0]!]);
    bin("low").focus();
    await click(bin("low"));
    expect(doc.activeElement).toBe(all("[data-new-option]")[0]);
  });

  it.each([1, 12])("is asked about with the number of entries that have it (%i)", async (total) => {
    used.total = total;
    confirmed.answer = false;
    await open("multi_select", PRIORITIES);
    await click(bin("low"));
    expect(used.asked[0]!.body).toMatchObject({ filters: [{ operator: "contains", value: "low" }] });
    expect(confirmed.asked).toEqual([t("option.confirmDeleteUsed", { name: "Low", count: total })]);
    expect(confirmed.asked[0]).toContain(`${total} entr`);
    expect(deleted).toEqual([]);
    confirmed.answer = true;
    await click(bin("low"));
    expect(deleted).toEqual(["low"]);
    expect(ifUnused).toEqual([false]);
  });
});

describe("the name of an option", () => {
  const field = () => all("input", rowOf("mid"))[0]!;
  const type = async (text: string) => {
    propsOf(field()).onFocus({ target: field() });
    field().value = text;
    await act(async () => void propsOf(field()).onKeyDown({ key: "Enter", nativeEvent: { isComposing: false, keyCode: 13 }, currentTarget: field(), preventDefault: () => {} }));
    await act(async () => void propsOf(field()).onBlur({ target: field() }));
  };

  it("is saved with Enter, once", async () => {
    await open("select", PRIORITIES);
    await type("Middle");
    expect(changes).toEqual([{ id: "mid", name: "Middle" }]);
  });

  it("shows again when it was emptied", async () => {
    await open("select", PRIORITIES);
    await type("  ");
    expect(changes).toEqual([]);
    expect(field().value).toBe("Medium");
  });

  it("can't be that of another one", async () => {
    await open("select", PRIORITIES);
    await type("HIGH");
    expect(changes).toEqual([]);
    expect(field().value).toBe("Medium");
    expect(all("[data-options-editor]")[0]!.textContent).toContain(t("option.isThere", { name: "High" }));
  });

  it("can't be typed longer than an option's name may be", async () => {
    await open("select", PRIORITIES);
    const fields = all("input").filter((i) => i.getAttribute("aria-label") === t("option.name"));
    expect(fields.map((f) => propsOf(f).maxLength)).toEqual([OPTION_NAME_MAX, OPTION_NAME_MAX, OPTION_NAME_MAX]);
  });
});

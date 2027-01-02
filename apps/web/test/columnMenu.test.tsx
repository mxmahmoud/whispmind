import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseProperty, type DatabaseRow, type DatabaseViewInfo, type ViewColumn, type ViewConfig } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// What a table's column offers from its header: how narrow it can be, text that wraps, a column inserted beside it, a copy
// of it, and what it is for.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
// A menu is drawn in its place, without measuring the page.
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  Popover: ({ children }: { children: ReactNode }) => <div className="nt-pop">{children}</div>,
}));
vi.mock("../src/plugins/registry", async (original) => ({ ...(await original<object>()), usePluginPropertyTypes: () => [] }));

import { columnWidth, draggedWidth, isNarrow, placeBeside, placeCopy } from "../src/database/columnWidth";
import { RowFormatProvider } from "../src/database/formatting";
import { TableView } from "../src/database/DatabaseTable";
import { PropertyLabel } from "../src/database/RowProperties";
import { ViewBar } from "../src/database/ViewBar";

const prop = (id: string, name: string, type: string, config: object = {}) => ({ id, name, type, config, position: 0 }) as unknown as DatabaseProperty;
const ABOUT = "When the work\nis over";
const properties = [prop("t", "Title", "title"), prop("n", "Note", "text"), prop("d", "Done", "checkbox", { description: ABOUT }), prop("p", "Price", "number")];
const COLUMNS: ViewColumn[] = [{ propertyId: "t" }, { propertyId: "n", width: 200 }, { propertyId: "d" }, { propertyId: "p", hidden: true }];
const LONG = "a long note that goes on";
const row = { id: "r1", title: "One", icon: null, values: { n: LONG, d: false, p: 5 }, cover: null, coverPosition: 50, createdAt: "", updatedAt: "", createdBy: null } as unknown as DatabaseRow;

let doc: FakeDocument;
let win: EventTarget;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
const actions = {
  updateView: { mutate: vi.fn(), mutateAsync: vi.fn() },
  updateCell: { mutate: vi.fn() },
  updateProperty: { mutate: vi.fn(), mutateAsync: vi.fn() },
  deleteProperty: { mutate: vi.fn() },
  addProperty: { mutateAsync: vi.fn() },
  duplicateProperty: { mutateAsync: vi.fn(), isPending: false },
};

beforeEach(() => {
  vi.useFakeTimers();
  doc = new FakeDocument();
  win = Object.assign(new EventTarget(), {
    document: doc,
    innerWidth: 1280,
    innerHeight: 800,
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  });
  actions.duplicateProperty.isPending = false;
  for (const { mutate, mutateAsync } of Object.values(actions) as { mutate?: ReturnType<typeof vi.fn>; mutateAsync?: ReturnType<typeof vi.fn> }[]) {
    mutate?.mockReset();
    mutateAsync?.mockReset().mockResolvedValue({ property: prop("new", "New", "text") });
  }
  Object.assign(FakeNode.prototype, { offsetHeight: 20, offsetWidth: 100, getBoundingClientRect: () => ({ left: 10, right: 110, top: 20, bottom: 40, width: 100, height: 20 }) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  for (const added of ["offsetHeight", "offsetWidth", "getBoundingClientRect"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{node}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
}
async function table({ config = {}, over = {} }: { config?: ViewConfig; over?: object } = {}) {
  const data = {
    id: "db1",
    title: "Ideas",
    role: "editor",
    locked: false,
    properties,
    views: [{ id: "v1", name: "All", type: "table", position: 0, config: { columns: COLUMNS, ...config } }],
    rows: [row],
    people: {},
    related: {},
    rollupTargets: {},
    templates: [],
    ...over,
  } as unknown as DatabaseData;
  const view = data.views[0] as DatabaseViewInfo;
  await draw(
    <RowFormatProvider rows={data.rows} view={view} ctx={data}>
      <TableView data={data} actions={actions as never} view={view} ctx={data} rows={data.rows} rowHref={(r) => `/page/${r.id}`} />
    </RowFormatProvider>,
  );
}

const all = (selector: string) => doc.body.querySelectorAll(selector);
const headerOf = (id: string) => all("[role='columnheader']")[["t", "n", "d"].indexOf(id)]!;
const nameOf = (id: string) => headerOf(id).querySelector("button")!;
const cellOf = (id: string) => doc.body.querySelector(`[data-nav-col='${id}']`)!;
const widthOf = (node: FakeNode) => propsOf(node).style.width as number;
const click = (node: FakeNode | null) => act(async () => press(node ?? undefined));
const openMenu = (id: string) => click(nameOf(id));
/** The columns of the last save. */
const saved = () => actions.updateView.mutate.mock.lastCall?.[0].config.columns as ViewColumn[] | undefined;
const note = () => doc.body.querySelector("[data-column-note]");
const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

describe("the width of a column", () => {
  it("is that of its box for a checkbox, unless the column holds more", () => {
    const box = { id: "d", type: "checkbox" } as const;
    expect([columnWidth(box, undefined, {}), columnWidth({ id: "n", type: "text" }, undefined, {}), columnWidth({ id: "t", type: "title" }, undefined, {})]).toEqual([44, 180, 260]);
    expect(columnWidth(box, undefined, { calculations: { d: "percent_checked" } })).toBe(180);
    const rule = { id: "f", condition: { propertyId: "n", operator: "is_empty" }, target: { cell: "d" }, style: { badge: { icon: "flag" } } } as const;
    expect(columnWidth(box, undefined, { formatRules: [rule] } as ViewConfig)).toBe(180);
    expect(columnWidth(box, undefined, { formatRules: [{ ...rule, style: { background: "red" } }, { ...rule, target: "row" }] } as ViewConfig)).toBe(44);
    // As somebody has set it; a column that isn't one of checkboxes any more is wide enough for its name again.
    expect([columnWidth(box, 60, {}), columnWidth(box, 300, {}), columnWidth({ id: "d", type: "text" }, 44, {})]).toEqual([60, 300, 80]);
    expect([draggedWidth("checkbox", 3), draggedWidth("text", 3), draggedWidth("text", 9999), draggedWidth("checkbox", 90.4)]).toEqual([44, 80, 1200, 90]);
    expect([isNarrow(44), isNarrow(79), isNarrow(80)]).toEqual([true, true, false]);
  });

  it("shows in the table: the icon alone with its name for a screen reader, and keys that work as before", async () => {
    await table();
    expect([widthOf(headerOf("d")), widthOf(cellOf("d"))]).toEqual([44, 44]);
    expect(nameOf("d").textContent).toBe("");
    expect(nameOf("d").getAttribute("aria-label")).toBe("Done");
    expect(cellOf("d").getAttribute("class")).toContain("justify-center");
    expect(nameOf("n").textContent).toBe("Note");
    expect(cellOf("n").getAttribute("class")).not.toContain("justify-center");
    const cell = cellOf("d").querySelector("[data-checkbox-cell]")!;
    for (const key of [" ", "Enter"]) {
      const e = { key, repeat: false, target: cell, currentTarget: cell, preventDefault: vi.fn(), nativeEvent: {} };
      await act(async () => propsOf(cell).onKeyDown(e));
      expect(e.preventDefault).toHaveBeenCalled();
    }
    expect(actions.updateCell.mutate.mock.calls).toEqual([[{ rowId: "r1", propId: "d", value: true }], [{ rowId: "r1", propId: "d", value: true }]]);
  });

  it("goes down to the box as the edge is dragged, and is saved", async () => {
    await table({ config: { columns: COLUMNS.map((c) => (c.propertyId === "d" ? { ...c, width: 200 } : c)) } });
    expect(nameOf("d").textContent).toBe("Done");
    const edge = headerOf("d").children.at(-1)!;
    await act(async () => propsOf(edge).onPointerDown({ clientX: 500, preventDefault: () => {}, stopPropagation: () => {} }));
    await act(async () => void win.dispatchEvent(Object.assign(new Event("pointermove"), { clientX: 100 })));
    expect([widthOf(headerOf("d")), nameOf("d").textContent]).toEqual([44, ""]);
    await act(async () => void win.dispatchEvent(new Event("pointerup")));
    expect(saved()).toContainEqual({ propertyId: "d", width: 44 });
  });
});

describe("a column that wraps", () => {
  const text = () => cellOf("n").querySelectorAll("span").find((el) => el.textContent === LONG)!;

  it("shows long values on several lines, by a press in its menu", async () => {
    await table();
    expect(text().getAttribute("class")).toContain("truncate");
    await openMenu("n");
    await click(doc.body.querySelector("[data-wrap-column]"));
    expect(saved()).toContainEqual({ propertyId: "n", width: 200, wrap: true });
  });

  it("goes back to one line in the same way", async () => {
    await table({ config: { columns: COLUMNS.map((c) => (c.propertyId === "n" ? { ...c, wrap: true } : c)) } });
    expect(text().getAttribute("class")).toContain("whitespace-pre-wrap");
    expect(text().getAttribute("class")).not.toContain("truncate");
    await openMenu("n");
    const entry = doc.body.querySelector("[data-wrap-column]")!;
    expect(entry.getAttribute("aria-pressed")).toBe("true");
    await click(entry);
    expect(saved()!.find((c) => c.propertyId === "n")!.wrap).toBeUndefined();
  });

  it.each([false, true])("shows the whole names of the options of a multi-select, or cuts them (%s)", async (wrap) => {
    const options = [{ id: "o1", name: "Donaudampfschifffahrtsgesellschaft", color: "blue" }];
    const long = { ...row, values: { ...row.values, m: ["o1"] } };
    await table({ over: { properties: [...properties, prop("m", "Tags", "multi_select", { options })], rows: [long] }, config: { columns: [...COLUMNS, { propertyId: "m", wrap }] } });
    const chip = cellOf("m").querySelectorAll("span").find((el) => el.textContent.startsWith("Donau"))!;
    expect(chip.getAttribute("class")!.split(" ").includes("truncate")).toBe(!wrap);
  });

  it("leaves the box of a checkbox on the first line of a tall row", async () => {
    await table();
    const classes = cellOf("d").querySelector("[data-checkbox-cell]")!.getAttribute("class")!.split(" ");
    expect([classes.includes("items-start"), classes.includes("items-center")]).toEqual([true, false]);
  });

  it.each([false, true])("lets the chips of related rows share the line, unless they wrap (%s)", async (wrap) => {
    const links = { ...row, values: { r: ["r8", "r9"] } } as unknown as DatabaseRow;
    const related = { r8: { title: LONG, icon: null }, r9: { title: LONG, icon: null } };
    await table({ over: { properties: [...properties, prop("r", "Ideas", "relation", { databaseId: "db2" })], rows: [links], related }, config: { columns: [...COLUMNS, { propertyId: "r", wrap }] } });
    const chips = cellOf("r").querySelectorAll("a");
    expect(chips.map((chip) => chip.textContent.trim())).toEqual([LONG, LONG]);
    // Cut itself, and not only its title: a chip that isn't takes its full width, and the ones after it are out of sight.
    for (const chip of chips) expect([chip, chip.querySelector("span")!].map((el) => el.getAttribute("class")!.split(" ").includes("truncate"))).toEqual([!wrap, !wrap]);
  });

  it("isn't offered where it would change nothing, nor on a page whose views can't be changed", async () => {
    await table();
    for (const id of ["t", "d"]) {
      await openMenu(id);
      expect(doc.body.querySelector("[data-wrap-column]")).toBeNull();
    }
  });
});

describe("a column beside another one", () => {
  it("is placed by the server's order of the view, whether the view knows it yet or not", () => {
    const columns: ViewColumn[] = [{ propertyId: "a", wrap: true }, { propertyId: "h", hidden: true }, { propertyId: "b", width: 90 }];
    expect(placeBeside(columns, "x", "b", "left")).toEqual([columns[0], columns[1], { propertyId: "x" }, columns[2]]);
    expect(placeBeside(columns, "x", "b", "right")).toEqual([...columns, { propertyId: "x" }]);
    expect(placeBeside([...columns, { propertyId: "x" }], "x", "a", "right")).toEqual([columns[0], { propertyId: "x" }, columns[1], columns[2]]);
    expect(placeBeside(columns, "x", "gone", "left")).toBe(columns);
    // A copy looks like the column it was made of in this view, but is never hidden.
    expect(placeCopy([{ propertyId: "a", width: 300, wrap: true, hidden: true }, columns[2]!], "x", "a")[1]).toEqual({ propertyId: "x", width: 300, wrap: true });
    expect(placeCopy(columns, "x", "h")[2]).toEqual({ propertyId: "x" });
  });

  it.each([["left", "t new n d p"], ["right", "t n new d p"]] as const)("is inserted on the %s, once its type is picked", async (side, order) => {
    await table();
    await openMenu("n");
    await click(all(`[data-insert-column='${side}']`)[0]!);
    const picker = doc.body.querySelector("[data-new-property]")!;
    await click(picker.querySelectorAll("button")[0]!);
    expect(actions.addProperty.mutateAsync).toHaveBeenCalledTimes(1);
    expect(saved()!.map((c) => c.propertyId).join(" ")).toBe(order);
    // The settings of the others are as they were.
    expect(saved()).toEqual(expect.arrayContaining(COLUMNS));
    expect(doc.body.querySelector("[data-new-property]")).toBeNull();
  });

  it("isn't offered on the left of the title, nor in a linked view that can't be changed here", async () => {
    await table();
    await openMenu("t");
    expect(all("[data-insert-column]").map((el) => el.getAttribute("data-insert-column"))).toEqual(["right"]);
    expect(doc.body.querySelector("[data-duplicate-column]")).toBeNull();
    await act(async () => root!.unmount());
    await table({ over: { linked: { pageId: "p1", blockId: "b1", canEditViews: false } } });
    await openMenu("n");
    expect([all("[data-insert-column]").length, all("[data-wrap-column]").length, all("[data-duplicate-column]").length]).toEqual([0, 0, 1]);
    await click(doc.body.querySelector("[data-duplicate-column]"));
    expect(actions.duplicateProperty.mutateAsync).toHaveBeenCalledTimes(1);
    expect(actions.updateView.mutate).not.toHaveBeenCalled();
  });

  it("can be a copy, with the values or without", async () => {
    await table({ over: { properties: [...properties, prop("c", t("property.copyName", { name: "Note" }), "text")] } });
    await openMenu("n");
    await click(doc.body.querySelector("[data-duplicate-column]"));
    const name = `${t("property.copyName", { name: "Note" })} 2`;
    expect(actions.duplicateProperty.mutateAsync).toHaveBeenLastCalledWith({ propId: "n", name, values: true });
    expect(saved()!.map((c) => c.propertyId).join(" ")).toBe("t n new d p c");
    expect(saved()).toContainEqual({ propertyId: "new", width: 200 });
    await openMenu("d");
    await click(doc.body.querySelector("[data-duplicate-empty]"));
    expect(actions.duplicateProperty.mutateAsync.mock.lastCall![0]).toMatchObject({ propId: "d", values: false });
  });

  it("stays away when the server refuses it, and can be asked for again", async () => {
    actions.duplicateProperty.mutateAsync.mockRejectedValue(new Error("no"));
    await table();
    await openMenu("n");
    await click(doc.body.querySelector("[data-duplicate-column]"));
    expect(actions.updateView.mutate).not.toHaveBeenCalled();
    await click(doc.body.querySelector("[data-duplicate-column]"));
    expect(actions.duplicateProperty.mutateAsync).toHaveBeenCalledTimes(2);
  });

  /** The copies asked for wait for this answer. */
  const slowCopy = () => {
    let answer!: () => Promise<void>;
    const copy = new Promise((resolve) => (answer = () => act(async () => resolve({ property: prop("new", "New", "text") }))));
    actions.duplicateProperty.mutateAsync.mockReturnValue(copy);
    return () => answer();
  };

  it("is copied once, however often it is pressed before the answer", async () => {
    const answer = slowCopy();
    await table();
    await openMenu("n");
    const entries = () => ["[data-duplicate-column]", "[data-duplicate-empty]"].map((entry) => doc.body.querySelector(entry)!);
    expect(entries().map((entry) => entry.hasAttribute("aria-disabled"))).toEqual([false, false]);
    // As Enter held down does it, before the menu is drawn again.
    await act(async () => {
      for (const entry of [entries()[0]!, entries()[0]!, entries()[1]!]) press(entry);
    });
    expect(actions.duplicateProperty.mutateAsync).toHaveBeenCalledTimes(1);
    // The menu of another column, opened while the copy is made: it says so, and stays open when the copy is there.
    actions.duplicateProperty.isPending = true;
    await openMenu("d");
    expect(entries().map((entry) => entry.getAttribute("aria-disabled"))).toEqual(["true", "true"]);
    await click(entries()[0]!);
    expect(actions.duplicateProperty.mutateAsync).toHaveBeenCalledTimes(1);
    await answer();
    expect(saved()!.map((c) => c.propertyId).join(" ")).toBe("t n new d p");
    expect(all(".nt-pop")).toHaveLength(1);
  });

  it("copied in the Properties menu, leaves what is changed there meanwhile", async () => {
    const answer = slowCopy();
    function Bar() {
      const [config, setConfig] = useState<ViewConfig>({ columns: COLUMNS });
      actions.updateView.mutate.mockImplementation(({ config: patch }) => setConfig((now) => ({ ...now, ...patch })));
      const view = { id: "v1", name: "All", type: "table", position: 0, config } as unknown as DatabaseViewInfo;
      const data = { id: "db1", title: "Ideas", role: "editor", locked: false, properties, views: [view], rows: [row], templates: [], defaultTemplateId: null } as unknown as DatabaseData;
      return <ViewBar data={data} view={view} onSelect={() => {}} actions={actions as never} editable rowsEditable />;
    }
    await draw(<Bar />);
    const button = (name: string) => all("button").find((el) => el.textContent.trim() === name || el.getAttribute("aria-label") === name)!;
    await click(button(t("row.properties")));
    await click(button(t("property.settingsOf", { name: "Note" })));
    await click(doc.body.querySelector("[data-duplicate-column]"));
    await click(doc.body.querySelector("[data-properties-back]"));
    await click(button("Done"));
    expect(saved()).toContainEqual({ propertyId: "d", hidden: true });
    await answer();
    expect(saved()!.map((c) => c.propertyId).join(" ")).toBe("t n new d p");
    expect(saved()).toContainEqual({ propertyId: "d", hidden: true });
    // The list is still open, not the settings of the copy.
    expect(doc.body.querySelector("[data-properties-back]")).toBeNull();
  });
});

describe("what a column is for", () => {
  const enter = (node: FakeNode, pointerType: string) => act(async () => propsOf(node).onPointerEnter({ pointerType, currentTarget: node }));

  it("shows when the mouse rests on the name, and goes when it leaves", async () => {
    await table();
    await enter(headerOf("d"), "mouse");
    await wait(200);
    expect(note()).toBeNull();
    await wait(300);
    expect(note()!.textContent).toBe(`Done${ABOUT}`);
    await act(async () => propsOf(headerOf("d")).onPointerLeave({ pointerType: "mouse" }));
    // Time to go into the note, whose text can be long.
    await act(async () => propsOf(note()!).onPointerEnter({}));
    await wait(1000);
    expect(note()).not.toBeNull();
    await act(async () => propsOf(note()!).onPointerLeave({}));
    expect(note()).toBeNull();
    // A finger can't rest on it.
    await enter(headerOf("d"), "touch");
    await wait(1000);
    expect(note()).toBeNull();
    expect(propsOf(headerOf("n")).onPointerEnter).toBeUndefined();
  });

  it("shows with the keyboard's focus, is said to a screen reader, and makes way for the menu", async () => {
    await table();
    const name = nameOf("d");
    expect(name.getAttribute("aria-description")).toBe(ABOUT);
    name.focus();
    await act(async () => propsOf(headerOf("d")).onFocus({ target: name, currentTarget: headerOf("d") }));
    expect(note()!.textContent).toContain(ABOUT);
    await openMenu("d");
    expect(note()).toBeNull();
    // The focus scrolls the table to the column: the note goes along, and goes once its column is out of sight.
    await act(async () => root!.unmount());
    await table();
    await act(async () => propsOf(headerOf("d")).onFocus({ target: nameOf("d"), currentTarget: headerOf("d") }));
    nameOf("d").focus();
    await act(async () => propsOf(headerOf("d")).onFocus({ target: nameOf("d"), currentTarget: headerOf("d") }));
    const at = (left: number) => Object.assign(headerOf("d"), { getBoundingClientRect: () => ({ left, right: left + 44, top: 20, bottom: 40, width: 44, height: 20 }) });
    at(300);
    await act(async () => void win.dispatchEvent(new Event("scroll")));
    expect(note()!.style.left).toBe("300px");
    at(-90);
    await act(async () => void win.dispatchEvent(new Event("scroll")));
    expect(note()).toBeNull();
    await openMenu("d");
    // The menu has it, for a finger too.
    expect(propsOf(doc.body.querySelector("[data-column-description]")!).value).toBe(ABOUT);
  });

  it("shows at a tap to those who can't change the columns", async () => {
    await table({ over: { role: "viewer" } });
    expect(propsOf(nameOf("n")).disabled).toBe(true);
    await openMenu("d");
    expect(note()!.textContent).toContain(ABOUT);
    expect(all(".nt-pop")).toHaveLength(0);
    await openMenu("d");
    expect(note()).toBeNull();
  });

  it("is written in the column's menu, and saved as the field is left", async () => {
    await table();
    await openMenu("n");
    expect(doc.body.querySelector("[data-column-description]")).toBeNull();
    await click(doc.body.querySelector("[data-add-description]"));
    const field = () => doc.body.querySelector("[data-column-description]")!;
    await act(async () => propsOf(field()).onBlur({ target: field() }));
    expect(actions.updateProperty.mutate).not.toHaveBeenCalled();
    await act(async () => propsOf(field()).onChange({ target: { value: "  Anything  " } }));
    await act(async () => propsOf(field()).onBlur({ target: field() }));
    expect(actions.updateProperty.mutate.mock.calls).toEqual([[{ propId: "n", description: "Anything" }]]);
    // Emptied, it goes.
    await openMenu("d");
    await act(async () => propsOf(field()).onChange({ target: { value: " " } }));
    await act(async () => propsOf(field()).onBlur({ target: field() }));
    expect(actions.updateProperty.mutate).toHaveBeenLastCalledWith({ propId: "d", description: "" });
  });

  it("shows beside the name on a row's page, at a tap where that opens nothing else", async () => {
    await draw(<PropertyLabel prop={properties[2]!} />);
    await click(doc.body.querySelector("[data-property-label]"));
    expect(note()!.textContent).toContain(ABOUT);
    await act(async () => root!.unmount());
    const onOpen = vi.fn();
    await draw(<PropertyLabel prop={properties[2]!} onOpen={onOpen} />);
    await click(doc.body.querySelector("[data-property-label]"));
    expect([onOpen.mock.calls.length, note()]).toEqual([1, null]);
    await act(async () => root!.unmount());
    // Without one, a name that opens nothing is no button.
    await draw(<PropertyLabel prop={properties[1]!} />);
    expect(all("button")).toHaveLength(0);
  });
});

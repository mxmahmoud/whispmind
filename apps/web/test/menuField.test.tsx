import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { NodeViewProps } from "@tiptap/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CellValue, DatabaseData, DatabaseProperty, DatabaseRow, DatabaseViewInfo, SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// Where the focus goes as a menu that is a list to pick from opens: into its field, or, after a tap, on its panel.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => (path === "/databases" ? { databases: [{ id: "db2", title: "Projects", icon: null }] } : { users: [], pages: [], results: [] }),
  apiIfChanged: async () => ({
    data: { database: { id: "db2", title: "Projects", properties: [], views: [], rows: [{ id: "r9", title: "Garden", icon: null, values: {} }] } },
    etag: null,
    nativeGeneration: 0,
  }),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { Cell } from "../src/database/Cell";
import { DatabaseBlockView } from "../src/database/DatabaseBlockView";
import { AddFilterMenu } from "../src/database/Filters";
import { typeLabel } from "../src/database/format";
import { GridNavContext } from "../src/database/gridNav";
import { OptionPicker } from "../src/database/OptionPicker";
import { Popover } from "../src/database/Popover";
import { PropertyMenu } from "../src/database/PropertyMenu";
import { NewPropertyPicker } from "../src/database/PropertySettings";
import { RowMenu } from "../src/database/RowMenu";
import { ViewBar } from "../src/database/ViewBar";
import { CodeBlockView } from "../src/editor/CodeBlockView";
import { menuField, notePress } from "../src/lib/mobile";

const finger = () => notePress({ type: "pointerdown", pointerType: "touch" });
const pen = () => notePress({ type: "pointerdown", pointerType: "pen" });
const mouse = () => notePress({ type: "pointerdown", pointerType: "mouse" });
const key = () => notePress({ type: "keydown" });

describe("menuField", () => {
  type Listener = (e: object) => void;
  /** A field in a menu's panel, or in none, and what was done with the two. */
  function drawn({ panel: inPanel = true } = {}) {
    const listeners: Listener[] = [];
    const panel = { focus: vi.fn(), addEventListener: vi.fn((_: string, listener: Listener) => void listeners.push(listener)) };
    const field = { isConnected: true, focus: vi.fn(), blur: vi.fn(), closest: vi.fn((selector: string) => (inPanel && selector === ".nt-pop" ? panel : null)) };
    menuField(field as unknown as HTMLElement);
    return { panel, field, listeners };
  }

  it("focuses the field after a key or a mouse press", () => {
    for (const pressed of [key, mouse]) {
      pressed();
      const { panel, field } = drawn();
      expect(field.focus).toHaveBeenCalledOnce();
      expect(panel.focus).not.toHaveBeenCalled();
      expect(panel.addEventListener).not.toHaveBeenCalled();
    }
  });

  it("after a finger or a pen gives the focus to the menu's panel", () => {
    for (const pressed of [finger, pen]) {
      pressed();
      const { panel, field } = drawn();
      expect(panel.focus.mock.calls).toEqual([[{ preventScroll: true }]]);
      expect(field.focus).not.toHaveBeenCalled();
      expect(field.blur).not.toHaveBeenCalled();
    }
  });

  it("a field that is not in a panel is only left unfocused", () => {
    finger();
    const { panel, field } = drawn({ panel: false });
    for (const done of [field.focus, field.blur, panel.focus]) expect(done).not.toHaveBeenCalled();
  });

  it("does nothing as the field goes", () => {
    finger();
    expect(() => menuField(null)).not.toThrow();
  });

  it("a key pressed while the panel has the focus goes on in the field", () => {
    finger();
    const { panel, field, listeners } = drawn();
    expect(panel.addEventListener.mock.calls.map(([type]) => type)).toEqual(["keydown"]);
    const keydown = (pressed: string, over: object = {}) => {
      field.focus.mockClear();
      listeners[0]!({ key: pressed, target: panel, ctrlKey: false, metaKey: false, altKey: false, ...over });
      return field.focus.mock.calls.length > 0;
    };
    expect(keydown("g")).toBe(true);
    expect(keydown("ArrowDown")).toBe(true);
    // Tab goes there by itself, Escape closes the menu, and the others are no typing yet, or a shortcut.
    for (const other of ["Tab", "Escape", "Shift"]) expect(keydown(other)).toBe(false);
    expect(keydown("d", { ctrlKey: true })).toBe(false);
    expect(keydown("d", { metaKey: true })).toBe(false);
    expect(keydown("d", { altKey: true })).toBe(false);
    // Pressed on a button of the menu.
    expect(keydown("Enter", { target: {} })).toBe(false);
    // The menu shows something else by now.
    field.isConnected = false;
    expect(keydown("g")).toBe(false);
  });
});

const OPTIONS: SelectOption[] = [
  { id: "g", name: "Garden", color: "gray" },
  { id: "h", name: "House", color: "blue" },
];
const TITLE = { id: "p_title", databaseId: "db1", name: "Name", type: "title", config: {}, position: 0 } as DatabaseProperty;
const TAGS = { id: "p_tags", databaseId: "db1", name: "Tags", type: "select", config: { options: OPTIONS }, position: 1 } as DatabaseProperty;
const LINKS = { id: "p_links", databaseId: "db1", name: "Projects", type: "relation", config: { databaseId: "db2" }, position: 2 } as DatabaseProperty;
const ROW = { id: "r1", title: "Plans", icon: null, values: {}, createdAt: "2030-01-02T10:00:00.000Z", updatedAt: "2030-01-02T10:00:00.000Z" } as unknown as DatabaseRow;
const VIEW = { id: "v1", name: "All", type: "table", config: {}, position: 0 } as unknown as DatabaseViewInfo;
const DATA = {
  id: "db1",
  title: "Ideas",
  role: "full",
  locked: false,
  properties: [TITLE, TAGS, LINKS],
  views: [VIEW],
  rows: [ROW],
  people: {},
  templates: [],
  defaultTemplateId: null,
} as unknown as DatabaseData;
const nothing = () => {};
const actions = { updateView: { mutate: nothing }, updateProperty: { mutate: nothing }, refresh: async () => {} } as never;

const plain = { focus: FakeNode.prototype.focus, addEventListener: FakeNode.prototype.addEventListener, setSelectionRange: FakeNode.prototype.setSelectionRange };
let doc: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
/** What listens for keys on an element, beside React. */
let listeners: Map<FakeNode, ((e: object) => void)[]>;
/** Where the caret was put: the text of the field, and the place. */
let carets: [string, number][] = [];

beforeEach(() => {
  doc = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  listeners = new Map();
  carets = [];
  Object.assign(FakeNode.prototype, {
    // As in a browser: only what can take the focus takes it, and what loses it is told.
    focus(this: FakeNode) {
      if (!["INPUT", "BUTTON", "A", "SELECT", "TEXTAREA"].includes(this.nodeName) && !this.hasAttribute("tabindex")) return;
      const before = this.ownerDocument.activeElement;
      plain.focus.call(this);
      if (before !== this && this.ownerDocument.activeElement === this) propsOf(before).onBlur?.({ target: before, currentTarget: before });
    },
    addEventListener(this: FakeNode, type: string, listener: (e: object) => void) {
      if (type === "keydown") listeners.set(this, [...(listeners.get(this) ?? []), listener]);
    },
    setSelectionRange(this: FakeNode, start: number) {
      carets.push([this.value, start]);
    },
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
    scrollIntoView: nothing,
    // Read by vitest, to show an element that is not the expected one.
    getAttributeNames(this: FakeNode) {
      return [...this.attributes.keys()];
    },
  });
  Object.defineProperty(FakeNode.prototype, "type", {
    configurable: true,
    get(this: FakeNode) {
      return this.getAttribute("type") ?? "text";
    },
    set(this: FakeNode, type: string) {
      this.setAttribute("type", type);
    },
  });
  vi.stubGlobal("document", doc);
  // A device without hover, as a phone or a tablet, whatever is pressed on it.
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), { document: doc, innerWidth: 820, innerHeight: 1100, matchMedia: () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }) }),
  );
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  Object.assign(FakeNode.prototype, plain);
  for (const added of ["type", "getBoundingClientRect", "scrollIntoView", "getAttributeNames"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

const all = (selector: string) => doc.body.querySelectorAll(selector);
const panel = () => all(".nt-pop")[0];
const field = () => panel()!.querySelectorAll("input")[0]!;
const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));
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
const click = async (node: FakeNode | undefined) => {
  await act(async () => press(node));
  await settled();
};
const anchor = () => doc.body.appendChild(doc.createElement("button")) as unknown as HTMLElement;
const inPopover = (node: ReactNode) => (
  <Popover anchor={anchor()} onClose={nothing}>
    {node}
  </Popover>
);
const options = (seed?: string) => inPopover(<OptionPicker prop={TAGS} selected={[]} multi={false} onChange={nothing} initialQuery={seed} />);

/** The menus that are a list to pick from, each opened as a person does. */
const MENUS: [string, () => Promise<void>][] = [
  ["add a filter", () => draw(<AddFilterMenu anchor={anchor()} data={DATA} config={{}} onClose={nothing} onAdd={nothing} onAdvanced={nothing} />)],
  ["the options of a select cell", () => draw(options())],
  [
    "the rows of a relation",
    async () => {
      await draw(<Cell prop={LINKS} value={null} rowId="r1" people={{}} editable onChange={nothing} />);
      await click(all("[role='gridcell']")[0]);
      expect(panel()!.textContent).toContain("Garden");
    },
  ],
  ["the menu of a row", () => draw(<RowMenu data={DATA} rows={[ROW]} anchor={anchor()} actions={actions} editable rowHref={() => "/page/r1"} onClose={nothing} />)],
  [
    "the menu of a view",
    async () => {
      await draw(<ViewBar data={DATA} view={VIEW} onSelect={nothing} actions={actions} editable rowsEditable />);
      await click(all("[role='tab']")[0]);
    },
  ],
  [
    "the menu of a property",
    () => draw(inPopover(<PropertyMenu prop={TAGS} properties={DATA.properties} databaseId="db1" data={DATA} onRename={nothing} onChangeType={nothing} onChangeConfig={nothing} onDelete={nothing} />)),
  ],
  [
    "the database of a relation",
    async () => {
      await draw(inPopover(<NewPropertyPicker data={DATA} actions={actions} onAdded={nothing} />));
      await click(all("[data-new-property]")[0]!.querySelectorAll("button").find((b) => b.textContent.includes(typeLabel("relation"))));
    },
  ],
  [
    "the language of a code block",
    async () => {
      const editor = { isEditable: true, on: nothing, off: nothing };
      const view = { node: { attrs: { language: null, wrap: false }, textContent: "" }, updateAttributes: nothing, editor, decorations: [], getPos: () => 0 };
      await draw(<CodeBlockView {...(view as unknown as NodeViewProps)} />);
      await click(all("[aria-haspopup='listbox']")[0]);
    },
  ],
];

describe("a menu that is a list to pick from", () => {
  it.each(MENUS)("opens without its field focused after a finger: %s", async (_, open) => {
    finger();
    await open();
    expect(field().nodeName).toBe("INPUT");
    expect(doc.activeElement).not.toBe(field());
    expect(doc.activeElement).toBe(panel());
    expect(panel()!.getAttribute("tabindex")).toBe("-1");
  });

  it.each(MENUS)("has its field ready to type into after a key, also on a device without hover: %s", async (_, open) => {
    key();
    await open();
    expect(doc.activeElement).toBe(field());
  });

  it("leads from the panel into the field with the first key", async () => {
    finger();
    await draw(options());
    const [listener] = listeners.get(panel()!) ?? [];
    await act(async () => listener!({ key: "ArrowDown", target: panel() }));
    expect(doc.activeElement).toBe(field());
  });

  it("stays without a keyboard while options are picked with a finger", async () => {
    finger();
    await draw(options());
    await click(all("[role='option']")[1]);
    expect(doc.activeElement).toBe(panel());
  });
});

describe("the option menu opened by a character typed on the cell", () => {
  // The character came from a key, whatever was noted before it.
  it.each([
    ["a key", key],
    ["a finger", finger],
  ])("takes the next one, after it, on a device without hover (after %s)", async (_, pressed) => {
    pressed();
    await draw(options("h"));
    expect(doc.activeElement).toBe(field());
    expect(propsOf(field()).value).toBe("h");
    expect(carets).toEqual([["h", 1]]);
  });
});

describe("the option menu of a table's cell, opened by a typed character and then used", () => {
  const cell = () => all("[role='gridcell']")[0]!;
  const row = (name: string) => all("[role='option']").find((o) => o.textContent.trim() === name)!;
  /** A click in the menu goes on to the cell, which holds the menu for React though not in the page: it forgets the character. */
  const passedUp = async (from: FakeNode) => {
    await act(async () => propsOf(cell()).onClick({ target: from, currentTarget: cell() }));
    await settled();
  };
  let changes: unknown[];

  beforeEach(async () => {
    changes = [];
    const Tags = () => {
      const [value, setValue] = useState<CellValue>(null);
      const change = (next: CellValue) => {
        changes.push(next);
        setValue(next);
      };
      return <Cell prop={{ ...TAGS, type: "multi_select" }} value={value} rowId="r1" people={{}} editable onChange={change} />;
    };
    key();
    await draw(
      <GridNavContext.Provider value={true}>
        <Tags />
      </GridNavContext.Provider>,
    );
    const typed = { key: "e", code: "KeyE", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, getModifierState: () => false, nativeEvent: { isComposing: false, keyCode: 69 } };
    await act(async () => propsOf(cell()).onKeyDown({ ...typed, target: cell(), currentTarget: cell(), preventDefault: nothing }));
    await settled();
    expect(propsOf(field()).value).toBe("e");
    expect(doc.activeElement).toBe(field());
  });

  it("leaves the focus in its field when that is tapped", async () => {
    finger();
    field().focus();
    await passedUp(field());
    expect(doc.activeElement).toBe(field());
    expect(propsOf(field()).value).toBe("e");
  });

  // Such a click comes without a press on the option: from a screen reader, say. A press of the mouse is in optionMenuField.
  it.each([
    ["a key", key],
    ["a click that is no press of the mouse", mouse],
  ])("leaves the focus on an option ticked with %s, to go on to the next one from there", async (_, pressed) => {
    for (const name of ["Garden", "House"]) {
      pressed();
      row(name).focus();
      await click(row(name));
      await passedUp(row(name));
      expect(doc.activeElement).toBe(row(name));
    }
    expect(changes).toEqual([["g"], ["g", "h"]]);
    expect(carets).toEqual([["e", 1]]);
  });
});

describe("a cell being edited while a menu is opened with a finger", () => {
  it("is saved, as its field loses the focus to the menu", async () => {
    const changes: unknown[] = [];
    const Page = ({ menu }: { menu: boolean }) => (
      <>
        <Cell prop={TITLE} value="Plans" rowId="r1" people={{}} editable onChange={(value) => changes.push(value)} />
        {menu && <AddFilterMenu anchor={anchor()} data={DATA} config={{}} onClose={nothing} onAdd={nothing} onAdvanced={nothing} />}
      </>
    );
    await draw(<Page menu={false} />);
    await click(all("[role='gridcell']")[0]);
    const inline = all("input")[0]!;
    expect(doc.activeElement).toBe(inline);
    await act(async () => propsOf(inline).onChange({ target: { value: "Ideas" } }));
    finger();
    await act(async () =>
      root!.render(
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <Page menu />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    expect(doc.activeElement).toBe(panel());
    expect(changes).toEqual(["Ideas"]);
  });
});

describe("choosing the database of a linked view, in the page itself", () => {
  const setup = () => {
    const view = { node: { attrs: { linked: true, pageId: null, linkId: null } }, extension: { options: { publicToken: null, pageId: "p1" } }, editor: { isEditable: true }, updateAttributes: nothing };
    return draw(<DatabaseBlockView {...(view as unknown as NodeViewProps)} />);
  };

  it("takes nothing from where the person is after a finger", async () => {
    const text = doc.body.appendChild(doc.createElement("div"));
    text.setAttribute("tabindex", "0");
    text.focus();
    finger();
    await setup();
    expect(all("input")).toHaveLength(1);
    expect(doc.activeElement).toBe(text);
  });

  it("has its field ready to type into after a key", async () => {
    key();
    await setup();
    expect(doc.activeElement).toBe(all("input")[0]);
  });
});

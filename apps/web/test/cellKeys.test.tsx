import { act, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type CellValue, type DatabaseData, type DatabaseProperty, type DatabaseRow, type DatabaseViewInfo, type FormatRule, type PropertyType, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";

// The keys of a cell, in a table and elsewhere, and those of the table around it.

const { sent, popup, plugin } = vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return {
    /** What was asked of the server, by address. */
    sent: [] as string[],
    popup: { close: () => {} },
    /** The component of a plugin's column type, while the plugin is on. */
    plugin: { Cell: undefined as undefined | (() => ReactNode) },
  };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    sent.push(path);
    return { users: [], pages: [], open: null, created: [] };
  },
}));
vi.mock("../src/plugins/registry", async (original) => ({ ...(await original<object>()), propertyCell: () => plugin.Cell }));
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  // Drawn at the end of the page, as the real one; Escape or a click beside it is `popup.close()`.
  Popover: ({ children, onClose }: { children: ReactNode; onClose: () => void }) => {
    popup.close = onClose;
    return createPortal(<div className="nt-pop">{children}</div>, document.body);
  },
}));

import { Cell, type CellProps } from "../src/database/Cell";
import { TableView } from "../src/database/DatabaseTable";
import { RowFormatProvider } from "../src/database/formatting";
import { GridNavContext } from "../src/database/gridNav";
import { notePress } from "../src/lib/mobile";

const plain = { matches: FakeNode.prototype.matches, focus: FakeNode.prototype.focus, setSelectionRange: FakeNode.prototype.setSelectionRange };
/** Where the caret was put: the text of the field, and the place. */
let carets: [string, number][] = [];
let doc: FakeDocument;
let client: QueryClient;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  doc = new FakeDocument();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  sent.length = 0;
  carets = [];
  plugin.Cell = undefined;
  // As the app notes it (watchPresses): the menus opened here are opened with a key.
  notePress({ type: "keydown" });
  // What the fake page lacks of a browser: the type of a field, the fields whose caret can't be set, elements that can't
  // take the focus, and the one that loses it being told.
  Object.defineProperty(FakeNode.prototype, "type", {
    configurable: true,
    get(this: FakeNode) {
      return this.getAttribute("type") ?? "text";
    },
    set(this: FakeNode, type: string) {
      this.setAttribute("type", type);
    },
  });
  Object.assign(FakeNode.prototype, {
    setSelectionRange(this: FakeNode & { type: string }, start: number) {
      if (!["text", "search", "url", "tel", "password"].includes(this.type)) throw new Error(`InvalidStateError: a field of the type ${this.type} has no selection`);
      carets.push([this.value, start]);
    },
    focus(this: FakeNode) {
      if (!["INPUT", "BUTTON", "A", "SELECT", "TEXTAREA"].includes(this.nodeName) && !this.hasAttribute("tabindex")) return;
      const before = this.ownerDocument.activeElement;
      plain.focus.call(this);
      if (before !== this && this.ownerDocument.activeElement === this) propsOf(before).onBlur?.({ target: before, currentTarget: before });
    },
    click(this: FakeNode) {
      if (!this.hasAttribute("disabled")) propsOf(this).onClick?.({ target: this, currentTarget: this, detail: 0, stopPropagation: () => {}, preventDefault: () => {} });
    },
    matches(this: FakeNode, selector: string) {
      return selector.split(/,\s*/).some((one) => (one === "a[href]" ? this.nodeName === "A" && this.hasAttribute("href") : plain.matches.call(this, one)));
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  Object.assign(FakeNode.prototype, plain);
  for (const added of ["type", "click"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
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
}

interface Held {
  code?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  altGraph?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  /** Already dealt with by something below the first element that is told. */
  defaultPrevented?: boolean;
}
/** Presses a key on an element: it is told, then what is around it, up to where somebody stops the key. */
async function press(at: FakeNode | undefined, key: string, held: Held = {}, from = at) {
  if (!at || !from) throw new Error("there is nothing to press a key on");
  const e = {
    code: "",
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    defaultPrevented: false,
    ...held,
    key,
    target: at,
    currentTarget: at,
    stopped: false,
    nativeEvent: { isComposing: held.isComposing ?? false, keyCode: held.keyCode ?? 0 },
    getModifierState: (name: string) => name === "AltGraph" && !!held.altGraph,
    preventDefault: () => void (e.defaultPrevented = true),
    stopPropagation: () => void (e.stopped = true),
  };
  await act(async () => {
    for (let node: FakeNode | null = from; node && !e.stopped; node = node.parentNode) {
      e.currentTarget = node;
      propsOf(node).onKeyDown?.(e);
    }
  });
  return { prevented: e.defaultPrevented, stopped: e.stopped };
}

const all = (selector: string) => doc.body.querySelectorAll(selector);
const one = (selector: string) => all(selector)[0];
const cell = () => one("[role='gridcell']")!;
const menu = () => one(".nt-pop");
const field = () => cell().querySelector("input");
const type = (into: FakeNode | null | undefined, text: string) => act(async () => void propsOf(into!).onChange({ target: { value: text } }));
/** The focus goes elsewhere: with Tab, or a click. */
const leave = () =>
  act(async () => {
    const left = doc.activeElement;
    doc.activeElement = doc.body;
    propsOf(left).onBlur?.({ target: left, currentTarget: left });
  });

const OPTIONS: SelectOption[] = [
  { id: "g", name: "Garden", color: "gray", group: "todo" },
  { id: "h", name: "House", color: "blue", group: "done" },
];
const column = (type: PropertyType, config: DatabaseProperty["config"] = {}): DatabaseProperty =>
  ({ id: `p_${type}`, databaseId: "db1", name: "Column", type, position: 0, config: ["select", "multi_select", "status"].includes(type) ? { options: OPTIONS, ...config } : config }) as DatabaseProperty;
const VALUES: Partial<Record<PropertyType, unknown>> = {
  title: "Plans",
  text: "Plans",
  number: 12,
  currency: 12,
  percent: 12,
  url: "https://example.com",
  email: "alex@example.com",
  phone: "+15550100",
  plugin: "3",
  select: "g",
  multi_select: ["g"],
  status: "g",
  date: { start: "2030-01-02", end: null },
  person: ["u1"],
  relation: ["r9"],
  file: [{ id: "f1", name: "plan.pdf" }],
  checkbox: false,
  formula: { kind: "text", value: "Ideas" },
  rollup: { kind: "number", value: 3 },
  created_time: "2030-01-02T10:00:00.000Z",
  last_edited_time: "2030-01-02T10:00:00.000Z",
  created_by: ["u1"],
  last_edited_by: ["u1"],
  unique_id: 7,
};
const INLINE = ["title", "text", "number", "currency", "percent", "url", "email", "phone", "plugin"] as const;
const COMPUTED = ["formula", "rollup", "created_time", "last_edited_time", "created_by", "last_edited_by", "unique_id"] as const;

/** What the cell asked to save. */
let changes: CellValue[] = [];
function Alone({ prop, start, ...over }: { prop: DatabaseProperty; start: CellValue } & Partial<CellProps>) {
  const [value, setValue] = useState(start);
  return (
    <Cell
      rowId="r1"
      databaseId="db1"
      people={{ u1: "Alex" }}
      related={{}}
      editable
      {...over}
      prop={prop}
      value={value}
      onChange={(next) => {
        changes.push(next);
        setValue(next);
      }}
    />
  );
}
/** Draws one cell: in a table, or (`grid: false`) as a row's page does. */
async function open(kind: PropertyType | DatabaseProperty, { grid = true, value, ...over }: { grid?: boolean; value?: CellValue } & Partial<CellProps> = {}) {
  const prop = typeof kind === "string" ? column(kind) : kind;
  changes = [];
  const start = value === undefined ? ((VALUES[prop.type] ?? null) as CellValue) : value;
  const node = <Alone prop={prop} start={start} {...(grid ? {} : { variant: "panel" as const })} {...over} />;
  await draw(grid ? <GridNavContext.Provider value={true}>{node}</GridNavContext.Provider> : node);
  await act(async () => cell().focus());
}
const closeAll = async () => {
  await act(async () => root?.unmount());
  root = null;
};

describe("editing an e-mail cell", () => {
  // Browsers throw when the caret of such a field is set, and an error there takes the whole app off the page.
  it.each([
    ["in a table", {}],
    ["on a row's page", { grid: false }],
    ["as a column's default value", { grid: false, rowId: "", databaseId: undefined, people: {}, related: undefined, value: null }],
  ])("opens its field %s", async (_, over) => {
    await open("email", over);
    await press(cell(), "Enter");
    expect(propsOf(field()!).type).toBe("email");
    expect(doc.activeElement).toBe(field());
    expect(carets).toEqual([]);
  });

  it("starts with the character typed on it", async () => {
    await open("email");
    await press(cell(), "s");
    expect(propsOf(field()!).value).toBe("s");
    expect(doc.activeElement).toBe(field());
  });
});

describe("a cell with a text field, in a table", () => {
  it.each(INLINE)("opens with Enter or F2 and its value, with a character in its place, and not with Space (%s)", async (kind) => {
    const shown = kind === "number" || kind === "currency" || kind === "percent" ? "12" : (VALUES[kind] as string);
    for (const [key, text] of [
      ["Enter", shown],
      ["F2", shown],
      ["x", "x"],
    ] as const) {
      await open(kind);
      expect((await press(cell(), key)).prevented).toBe(true);
      expect(propsOf(field()!).value).toBe(text);
      expect(doc.activeElement).toBe(field());
      await closeAll();
    }
    await open(kind);
    await press(cell(), " ");
    expect(field()).toBeNull();
    expect(changes).toEqual([]);
  });

  it("has the caret after its text", async () => {
    await open("text");
    await press(cell(), "Enter");
    expect(carets).toEqual([["Plans", 5]]);
    await closeAll();
    await open("phone");
    await press(cell(), "+");
    expect(carets.at(-1)).toEqual(["+", 1]);
  });

  it("gives the old value back with Escape after a character was typed on it, and keeps the focus", async () => {
    await open("text");
    await press(cell(), "x");
    await type(field(), "xy");
    // Neither a side panel nor a dialog around the table hears of it.
    expect(await press(field()!, "Escape")).toEqual({ prevented: true, stopped: true });
    expect(changes).toEqual([]);
    expect(field()).toBeNull();
    expect(cell().textContent).toBe("Plans");
    expect(doc.activeElement).toBe(cell());
    // The character is gone with it.
    await press(cell(), "Enter");
    expect(propsOf(field()!).value).toBe("Plans");
  });

  it("saves once with Enter, and keeps the focus", async () => {
    await open("text");
    await press(cell(), "I");
    await type(field(), "Ideas");
    // The field loses the focus to the cell while it is still there: `focus` above tells it.
    const last = field()!;
    const blur = propsOf(last).onBlur;
    expect(await press(last, "Enter")).toEqual({ prevented: true, stopped: true });
    await act(async () => blur({ target: last, currentTarget: last }));
    expect(changes).toEqual(["Ideas"]);
    expect(field()).toBeNull();
    expect(cell().textContent).toBe("Ideas");
    expect(doc.activeElement).toBe(cell());
  });

  it("saves nothing when the value stays the same", async () => {
    await open("number", { value: 5 });
    await press(cell(), "5");
    await press(field()!, "Enter");
    expect(changes).toEqual([]);
    expect(doc.activeElement).toBe(cell());
  });

  it("leaves Tab to the browser, which saves and does not take the focus back", async () => {
    await open("text");
    await press(cell(), "Enter");
    await type(field(), "Ideas");
    for (const shiftKey of [false, true]) expect((await press(field()!, "Tab", { shiftKey })).prevented).toBe(false);
    await leave();
    expect(changes).toEqual(["Ideas"]);
    expect(field()).toBeNull();
    expect(doc.activeElement).toBe(doc.body);
  });

  it("stays open with a text that is no number, and can be gone back into", async () => {
    await open("number");
    await press(cell(), "x");
    await press(field()!, "Enter");
    expect(doc.activeElement).toBe(field());
    await leave();
    expect(changes).toEqual([]);
    expect(propsOf(field()!).title).toBe(t("cell.invalidNumber"));
    // Reached again with the arrow keys.
    await act(async () => cell().focus());
    await press(cell(), "7");
    expect(propsOf(field()!).value).toBe("x");
    await press(cell(), "Enter");
    expect(doc.activeElement).toBe(field());
    await press(field()!, "Escape");
    expect(cell().textContent).toBe("12");
  });

  it("opens and saves once per press: a key held down does no more", async () => {
    await open("text");
    await press(cell(), "Enter", { repeat: true });
    expect(field()).toBeNull();
    await press(cell(), "Enter");
    // Still held: it doesn't close at once what it has opened.
    expect((await press(field()!, "Enter", { repeat: true })).prevented).toBe(true);
    expect(field()).not.toBeNull();
    await press(field()!, "Enter");
    expect(field()).toBeNull();
    await press(cell(), "F2", { repeat: true });
    expect(field()).toBeNull();
  });

  it("leaves the keys of an input method alone", async () => {
    await open("text");
    // WebKit says isComposing false for the key that ends a word; its code still tells.
    await press(cell(), "a", { keyCode: 229 });
    await press(cell(), "a", { isComposing: true });
    expect(field()).toBeNull();
    await press(cell(), "Enter");
    await type(field(), "漢字");
    for (const how of [{ keyCode: 229 }, { isComposing: true }])
      for (const key of ["Enter", "Escape"]) expect(await press(field()!, key, how)).toEqual({ prevented: false, stopped: true });
    expect(changes).toEqual([]);
    expect(propsOf(field()!).value).toBe("漢字");
    await press(field()!, "Enter");
    expect(changes).toEqual(["漢字"]);
  });

  it("is not typed into by the app's shortcuts", async () => {
    await open("text");
    for (const [key, held] of [
      ["k", { ctrlKey: true, code: "KeyK" }],
      ["n", { ctrlKey: true, altKey: true, code: "KeyN" }],
      ["j", { ctrlKey: true, altKey: true, code: "KeyJ" }],
    ] as [string, Held][])
      expect(await press(cell(), key, held), key).toEqual({ prevented: false, stopped: false });
    expect(field()).toBeNull();
    // While it is being changed they are the app's too, and what else is typed stays in it.
    await press(cell(), "Enter");
    expect(await press(field()!, "k", { ctrlKey: true, code: "KeyK" })).toEqual({ prevented: false, stopped: false });
    expect(await press(field()!, "k", { code: "KeyK" })).toEqual({ prevented: false, stopped: true });
    await press(field()!, "Escape");
    for (const [key, code] of [["@", "KeyQ"], ["ñ", "KeyN"], ["\\", "Minus"]] as const) {
      await open("text");
      await press(cell(), key, { ctrlKey: true, altKey: true, altGraph: true, code });
      expect(propsOf(field()!).value).toBe(key);
    }
  });

  it("leaves Enter on a link in it to the link", async () => {
    for (const grid of [true, false]) {
      await open("url", { grid });
      const link = one("a")!;
      expect((await press(link, "Enter")).prevented).toBe(false);
      await press(link, "x");
      expect(field()).toBeNull();
      await closeAll();
    }
  });

  describe("for a number", () => {
    afterEach(() => setLocaleResolver(() => "en"));
    /** What a screen reader and the eye are told of how the text is read. */
    const hint = () => {
      const id = field()!.getAttribute("aria-describedby");
      return id ? cell().querySelectorAll("[id]").find((n) => n.getAttribute("id") === id)?.textContent : undefined;
    };

    it.each(["number", "currency", "percent"] as const)("reads what is typed as German writes it (%s)", async (kind) => {
      setLocaleResolver(() => "de");
      await open(kind);
      await press(cell(), "1");
      await type(field(), "1.234,5");
      await press(field()!, "Enter");
      expect(changes).toEqual([1234.5]);
    });

    it("opens with the decimal mark of the language, so that a digit changed is no more than that", async () => {
      for (const [locale, shown, next] of [
        ["en", "1.234", "1.235"],
        ["de", "1,234", "1,235"],
        ["fr", "1,234", "1,235"],
      ] as const) {
        setLocaleResolver(() => locale);
        await open("number", { value: 1.234 });
        await press(cell(), "Enter");
        expect(propsOf(field()!).value).toBe(shown);
        await type(field(), next);
        await press(field()!, "Enter");
        expect(changes, locale).toEqual([1.235]);
        await closeAll();
      }
    });

    it("says how it reads a text whose only mark groups", async () => {
      setLocaleResolver(() => "de");
      await open("number");
      await press(cell(), "Enter");
      expect(hint()).toBe("");
      // Without a mark, as "= 1.234" would say nothing.
      for (const [text, says] of [
        ["1.234", "= 1234"],
        ["1.234,5", ""],
        ["-1.234", "= -1234"],
        ["12.34", ""],
        ["1.2.3", ""],
        ["1.234 €", "= 1234"],
      ]) {
        await type(field(), text!);
        expect(hint(), text).toBe(says);
      }
      await press(field()!, "Enter");
      expect(changes).toEqual([1234]);
      expect(cell().textContent).toBe("1.234");
      await closeAll();
      // The hint is for numbers only.
      await open("text");
      await press(cell(), "Enter");
      await type(field(), "1.234");
      expect(hint()).toBeUndefined();
      expect(cell().textContent).toBe("");
    });

    it("types the decimal mark of the language with the decimal key of the number pad", async () => {
      // As a browser does it: into the field that has the focus, where the caret is, and tells it.
      const execCommand = vi.fn((_command: string, _ui: boolean, text: string) => {
        propsOf(doc.activeElement).onChange({ target: { value: propsOf(doc.activeElement).value + text } });
        return true;
      });
      Object.assign(doc, { execCommand });
      for (const [locale, mark, other] of [
        ["de", ",", "."],
        ["en", ".", ","],
      ] as const) {
        setLocaleResolver(() => locale);
        await open("number");
        await press(cell(), "Enter");
        expect((await press(field()!, other, { code: "NumpadDecimal" })).prevented).toBe(true);
        expect(propsOf(field()!).value).toBe(`12${mark}`);
        expect(execCommand).toHaveBeenCalledExactlyOnceWith("insertText", false, mark);
        // Left to the browser: the right mark, the key beside the letters, one that deletes, a shortcut, an input method.
        for (const [key, held] of [
          [mark, { code: "NumpadDecimal" }],
          [other, { code: "Period" }],
          ["Delete", { code: "NumpadDecimal", shiftKey: true }],
          [other, { code: "NumpadDecimal", ctrlKey: true }],
          [other, { code: "NumpadDecimal", isComposing: true }],
          [other, { code: "NumpadDecimal", keyCode: 229 }],
        ] as [string, Held][])
          expect((await press(field()!, key, held)).prevented, `${key} ${JSON.stringify(held)}`).toBe(false);
        expect(execCommand).toHaveBeenCalledTimes(1);
        execCommand.mockClear();
        await closeAll();
      }
      // In a field for a text the key is what the keyboard says.
      setLocaleResolver(() => "de");
      await open("text");
      await press(cell(), "Enter");
      expect((await press(field()!, ".", { code: "NumpadDecimal" })).prevented).toBe(false);
      expect(execCommand).not.toHaveBeenCalled();
    });
  });
});

describe("a cell with a menu, in a table", () => {
  const search = () => menu()?.querySelector("input");

  it.each(["select", "multi_select", "status"] as const)("opens its options with Enter, and searches them with a character (%s)", async (kind) => {
    for (const [key, text] of [
      ["Enter", ""],
      ["F2", ""],
      ["h", "h"],
    ] as const) {
      // Also without the right to create options (a locked database).
      await open(kind, { onCreateOption: undefined });
      expect((await press(cell(), key)).prevented).toBe(true);
      expect(propsOf(search()!).value).toBe(text);
      expect(doc.activeElement).toBe(search());
      await closeAll();
    }
    await open(kind);
    await press(cell(), " ");
    expect(menu()).toBeUndefined();
    expect(changes).toEqual([]);
  });

  it("takes the option found with Enter, closes, and keeps the focus", async () => {
    await open("select");
    await press(cell(), "h");
    expect(carets).toEqual([["h", 1]]);
    // React passes the keys of the menu up to the cell too.
    await press(search()!, "Enter");
    expect(changes).toEqual(["h"]);
    expect(menu()).toBeUndefined();
    expect(doc.activeElement).toBe(cell());
    // Opened anew, the search is empty.
    await press(cell(), "Enter");
    expect(propsOf(search()!).value).toBe("");
  });

  it("keeps the option it has when its own first letter is typed", async () => {
    await open("status");
    await press(cell(), "g");
    await press(search()!, "Enter");
    expect(changes).toEqual([]);
    expect(menu()).toBeUndefined();
    expect(cell().textContent).toBe("Garden");
  });

  it("does nothing with a key pressed in its menu", async () => {
    await open("select");
    await press(cell(), "Enter");
    for (const key of ["F2", "a", " "]) expect(await press(search()!, key, {}, cell())).toEqual({ prevented: false, stopped: false });
    expect(propsOf(search()!).value).toBe("");
  });

  it("takes the focus back when its menu closes", async () => {
    await open("select");
    await press(cell(), "Enter");
    await act(async () => popup.close());
    expect(menu()).toBeUndefined();
    expect(doc.activeElement).toBe(cell());
  });

  it("does not take the focus from what a click has given it to", async () => {
    await open("select");
    await press(cell(), "Enter");
    const elsewhere = doc.body.appendChild(doc.createElement("button"));
    await act(async () => {
      elsewhere.focus();
      popup.close();
    });
    expect(menu()).toBeUndefined();
    expect(doc.activeElement).toBe(elsewhere);
  });

  it("does not take the focus back once a new option exists, after its menu was closed", async () => {
    let create = (_: SelectOption) => {};
    await open("select", { onCreateOption: () => new Promise((made) => (create = made)) });
    await press(cell(), "z");
    await press(search()!, "Enter");
    await act(async () => popup.close());
    const elsewhere = doc.body.appendChild(doc.createElement("button"));
    await act(async () => elsewhere.focus());
    await act(async () => create({ id: "z", name: "z", color: "gray" }));
    expect(changes).toEqual(["z"]);
    expect(doc.activeElement).toBe(elsewhere);
  });

  it.each(["date", "person", "relation", "file"] as const)("opens with Enter, not by typing (%s)", async (kind) => {
    await open(kind, { value: null });
    await press(cell(), "2");
    await press(cell(), " ");
    expect(menu()).toBeUndefined();
    await press(cell(), "Enter");
    expect(menu()).toBeDefined();
    expect(changes).toEqual([]);
  });
});

describe("a cell that can't be edited, in a table", () => {
  const KEYS = ["Enter", "F2", "x", " "];

  it.each(COMPUTED)("takes no key (%s)", async (kind) => {
    await open(kind);
    for (const key of KEYS) expect((await press(cell(), key)).prevented, key).toBe(false);
    expect(field()).toBeNull();
    expect(menu()).toBeUndefined();
  });

  it("takes none from a viewer", async () => {
    for (const kind of [...INLINE, "select", "multi_select", "status", "date", "person"] as const) {
      await open(kind, { editable: false });
      for (const key of KEYS) expect((await press(cell(), key)).prevented, `${kind} ${key}`).toBe(false);
      expect(field(), kind).toBeNull();
      expect(menu(), kind).toBeUndefined();
      await closeAll();
    }
  });
});

describe("a checkbox cell in a table", () => {
  it("is ticked with Space or Enter, once however long the key is held", async () => {
    await open("checkbox");
    expect((await press(cell(), " ")).prevented).toBe(true);
    await press(cell(), " ", { repeat: true });
    await press(cell(), " ", { repeat: true });
    expect(changes).toEqual([true]);
    await press(cell(), "Enter");
    await press(cell(), "Enter", { repeat: true });
    expect(changes).toEqual([true, false]);
    await press(cell(), "x");
    expect(changes).toHaveLength(2);
  });

  it("is not ticked by a viewer, and does not scroll the page", async () => {
    await open("checkbox", { editable: false });
    expect((await press(cell(), " ")).prevented).toBe(true);
    await press(cell(), "Enter");
    expect(changes).toEqual([]);
  });

  it("leaves its box a stop of Tab, with its own keys", async () => {
    await open("checkbox");
    const box = field()!;
    expect(box.hasAttribute("tabindex")).toBe(false);
    expect((await press(box, " ")).prevented).toBe(false);
    expect(changes).toEqual([]);
  });

  it("has no keys of its own elsewhere", async () => {
    await draw(<Alone prop={column("checkbox")} start={false} variant="panel" />);
    expect(all("[role='gridcell']")).toEqual([]);
    const box = one("input")!;
    expect(box.parentNode!.hasAttribute("tabindex")).toBe(false);
    expect(propsOf(box.parentNode!).onKeyDown).toBeUndefined();
  });

  /** Presses a key on the box itself, and ticks it as a browser does by itself: with Space only. */
  async function pressBox(key: string, held: Held = {}) {
    const box = field()!;
    const { prevented } = await press(box, key, held);
    if (key === " " && !held.repeat && !prevented && !box.hasAttribute("disabled")) await act(async () => void propsOf(box).onChange({ target: { checked: !propsOf(box).checked } }));
    return prevented;
  }

  it("is ticked once per press also when its box has the focus, with Enter as with Space", async () => {
    for (const key of ["Enter", " "]) {
      await open("checkbox");
      await act(async () => field()!.focus());
      expect(doc.activeElement).toBe(field());
      expect(await pressBox(key), key).toBe(key === "Enter");
      expect(changes, key).toEqual([true]);
      await pressBox(key, { repeat: true });
      await pressBox(key, { repeat: true });
      expect(changes, key).toEqual([true]);
      await pressBox(key);
      expect(changes, key).toEqual([true, false]);
      expect(doc.activeElement).toBe(field());
      await closeAll();
    }
  });

  it("is not ticked by the Enter of an input method, nor by a viewer on its box", async () => {
    await open("checkbox");
    for (const at of [cell(), field()!]) for (const how of [{ keyCode: 229 }, { isComposing: true }]) expect((await press(at, "Enter", how)).prevented).toBe(false);
    expect(changes).toEqual([]);
    await closeAll();
    await open("checkbox", { editable: false });
    expect(field()!.hasAttribute("disabled")).toBe(true);
    await pressBox("Enter");
    expect(changes).toEqual([]);
  });
});

describe("a button cell in a table", () => {
  const button = column("button", { button: { label: "Send", color: "default", steps: [{ type: "open", url: "/page/r1" }], form: null } });
  const runs = () => sent.filter((path) => path === "/buttons/run").length;

  it.each(["Enter", " "])("is pressed once, however long the key is held (%j)", async (key) => {
    await open(button);
    expect((await press(cell(), key)).prevented).toBe(true);
    await press(cell(), key, { repeat: true });
    expect(runs()).toBe(1);
    await press(cell(), key);
    expect(runs()).toBe(2);
    expect(one("[data-button-run]")!.hasAttribute("tabindex")).toBe(false);
  });

  it("can be pressed by a viewer too, as with the mouse: the server decides", async () => {
    await open(button, { editable: false });
    await press(cell(), "Enter");
    expect(runs()).toBe(1);
  });

  it("does nothing where its button is off (a public page)", async () => {
    await open(button, { editable: false, fileUrl: (id) => `/${id}` });
    expect((await press(cell(), " ")).prevented).toBe(true);
    expect(runs()).toBe(0);
  });
});

describe("a cell drawn by a plugin, in a table", () => {
  const rating = column("plugin", { plugin: { id: "rating", type: "stars" } } as DatabaseProperty["config"]);
  const stars = () => all("[data-star]");
  beforeEach(() => {
    plugin.Cell = () => (
      <span>
        <button disabled>0</button>
        <button data-star>1</button>
        <button data-star>2</button>
      </span>
    );
  });

  it("is a cell, and gives the focus to its first control with Enter or F2", async () => {
    for (const key of ["Enter", "F2"]) {
      await open(rating);
      expect(doc.activeElement).toBe(cell());
      expect((await press(cell(), key)).prevented).toBe(true);
      expect(doc.activeElement).toBe(stars()[0]);
      await closeAll();
    }
    await open(rating);
    for (const key of ["x", " "]) expect((await press(cell(), key)).prevented).toBe(false);
    expect(doc.activeElement).toBe(cell());
  });

  /** Draws the cell with these controls, presses Enter and says which one has the focus: its `data-at`. */
  async function entered(controls: ReactNode) {
    plugin.Cell = () => <span>{controls}</span>;
    await open(rating);
    await press(cell(), "Enter");
    const at = doc.activeElement === cell() ? "the cell" : doc.activeElement.getAttribute("data-at");
    await closeAll();
    return at;
  }

  it("goes to the chosen item of a group whose others are taken out of the tab order", async () => {
    for (const Item of ["button", "div"] as const) {
      const items = [1, 2, 3].map((n) => <Item key={n} role="radio" data-at={`item ${n}`} tabIndex={n === 2 ? 0 : -1} />);
      expect(await entered(items), Item).toBe("item 2");
    }
  });

  it("goes past what is hidden, where the focus would not go", async () => {
    expect(
      await entered(
        <>
          <input type="hidden" />
          <input data-at="name" />
        </>,
      ),
    ).toBe("name");
    expect(
      await entered(
        <>
          <button hidden data-at="hidden" />
          <button aria-hidden="true" data-at="unsaid" />
          <span hidden>
            <button data-at="inside hidden" />
          </span>
          <span aria-hidden>
            <input data-at="inside unsaid" />
          </span>
          <span aria-hidden={false}>
            <button data-at="shown" />
          </span>
        </>,
      ),
    ).toBe("shown");
    expect(await entered(<button hidden data-at="hidden" />)).toBe("the cell");
  });

  it("goes to the first control where all are reached by script only", async () => {
    expect(
      await entered(
        <>
          <input type="hidden" tabIndex={-1} />
          <button disabled tabIndex={0} data-at="off" />
          <button tabIndex={-1} data-at="first" />
          <button tabIndex={-1} data-at="second" />
        </>,
      ),
    ).toBe("first");
  });

  it("takes a field to write in, and one that is later in the tab order", async () => {
    expect(
      await entered(
        <>
          <button tabIndex={-1} data-at="by script" />
          <div contentEditable suppressContentEditableWarning tabIndex={0} data-at="field" />
        </>,
      ),
    ).toBe("field");
    expect(
      await entered(
        <>
          <button tabIndex={-1} data-at="by script" />
          <button tabIndex={2} data-at="later" />
        </>,
      ),
    ).toBe("later");
  });

  it("does not press that control when Enter is held down", async () => {
    await open(rating);
    await press(cell(), "Enter");
    // Prevented: a browser presses a button again for every repeat of the key.
    expect((await press(stars()[0], "Enter", { repeat: true })).prevented).toBe(true);
    // Pressed anew, the key is the plugin's, held down or not.
    expect((await press(stars()[0], "Enter")).prevented).toBe(false);
    expect((await press(stars()[0], "Enter", { repeat: true })).prevented).toBe(false);
  });

  it("takes the focus back with Escape", async () => {
    await open(rating);
    await press(cell(), "Enter");
    expect((await press(stars()[0], "Escape")).prevented).toBe(true);
    expect(doc.activeElement).toBe(cell());
    // On the cell itself it is free: for the side panel the table may be in.
    expect((await press(cell(), "Escape")).prevented).toBe(false);
  });

  it("leaves an Escape alone that the plugin has dealt with, or an input method", async () => {
    await open(rating);
    await press(cell(), "Enter");
    await press(stars()[0], "Escape", { defaultPrevented: true });
    expect((await press(stars()[0], "Escape", { keyCode: 229 })).prevented).toBe(false);
    expect(doc.activeElement).toBe(stars()[0]);
  });

  it("leaves an Escape alone that was pressed in something the plugin opened elsewhere on the page", async () => {
    await open(rating);
    const dialog = doc.body.appendChild(doc.createElement("button"));
    await act(async () => dialog.focus());
    // React passes it up to the cell; were it taken, the dialog would stay open.
    expect((await press(dialog, "Escape", {}, cell())).prevented).toBe(false);
    expect(doc.activeElement).toBe(dialog);
  });

  it("is drawn as before elsewhere", async () => {
    await draw(<Alone prop={rating} start="3" variant="panel" />);
    expect(all("[role='gridcell']")).toEqual([]);
    expect(one("[data-plugin-cell]")!.parentNode!.parentNode).toBe(doc.body);
  });
});

describe("a cell outside a table", () => {
  it("opens with Enter or F2 as before, and not by typing", async () => {
    for (const kind of ["text", "select"] as const) {
      await open(kind, { grid: false });
      expect((await press(cell(), "x")).prevented).toBe(false);
      expect(field() ?? menu()).toBeFalsy();
      await press(cell(), "F2");
      expect(field() ?? menu()).toBeTruthy();
      await closeAll();
    }
  });

  it("keeps the focus after Enter and Escape in its field", async () => {
    for (const key of ["Enter", "Escape"]) {
      await open("text", { grid: false });
      await press(cell(), "Enter");
      await press(field()!, key);
      expect(doc.activeElement).toBe(cell());
      await closeAll();
    }
  });
});

describe("what a screen reader is told of a cell", () => {
  const told = () => [cell().getAttribute("aria-label"), cell().getAttribute("aria-readonly"), cell().getAttribute("tabindex")];

  it("is its value in a table, and whether it can be edited", async () => {
    for (const [kind, over, expected] of [
      ["text", {}, [null, null, "0"]],
      ["select", {}, [null, null, "0"]],
      ["text", { editable: false }, [null, "true", "-1"]],
      ["formula", {}, [null, "true", "-1"]],
      ["button", {}, [null, null, "-1"]],
      ["button", { editable: false }, [null, null, "-1"]],
      ["checkbox", { value: true }, [t("cell.checked"), null, "-1"]],
      ["checkbox", { value: null }, [t("cell.unchecked"), null, "-1"]],
      ["checkbox", { editable: false }, [t("cell.unchecked"), "true", "-1"]],
    ] as [PropertyType, Partial<CellProps>, (string | null)[]][]) {
      await open(kind, over);
      expect(told(), `${kind} ${JSON.stringify(over)}`).toEqual(expected);
      await closeAll();
    }
  });

  it("is the name of its column elsewhere, as no header says it there", async () => {
    await open("text", { grid: false });
    expect(told()).toEqual(["Column", null, "0"]);
    expect(cell().hasAttribute("data-nav-cell")).toBe(false);
  });

  it("is the name of its column in the field that edits it", async () => {
    await open("text");
    await press(cell(), "Enter");
    expect(field()!.getAttribute("aria-label")).toBe("Column");
  });
});

describe("a table", () => {
  const properties = [
    { id: "name", name: "Name", type: "title", config: {}, position: 0 },
    { id: "note", name: "Note", type: "text", config: {}, position: 1 },
    { id: "done", name: "Done", type: "checkbox", config: {}, position: 2 },
    { id: "sum", name: "Sum", type: "formula", config: {}, position: 3 },
  ] as unknown as DatabaseProperty[];
  const rows = ["First", "Second"].map((title, i) => ({ id: `r${i + 1}`, title, icon: null, values: { note: `Note ${i + 1}`, done: false, sum: { kind: "number", value: i } } })) as unknown as DatabaseRow[];
  const saved: unknown[] = [];
  const actions = { updateCell: { mutate: (change: unknown) => saved.push(change) } } as never;
  const shown: unknown[] = [];

  async function table({ view, role = "editor", locked = false, writes = true }: { view?: DatabaseViewInfo; role?: string; locked?: boolean; writes?: boolean } = {}) {
    saved.length = 0;
    shown.length = 0;
    const data = { id: "db1", title: "Ideas", role, locked, properties, views: view ? [view] : [], rows, people: {}, related: {}, rollupTargets: {}, templates: [] } as unknown as DatabaseData;
    await draw(
      <RowFormatProvider rows={rows} view={view} ctx={data}>
        <TableView data={data} actions={writes ? actions : undefined} view={view} ctx={data} rows={rows} rowHref={(r) => `/page/${r.id}`} />
      </RowFormatProvider>,
    );
  }
  /** The cell of a row in a column, both counted from 0. */
  const at = (row: number, col: number) => all("[data-row-id]")[row]!.querySelectorAll("[data-nav-col]")[col]!.querySelector("[data-nav-cell]")!;
  const focused = () => {
    for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) if (at(row, col) === doc.activeElement) return [row, col];
    return null;
  };
  const start = (row: number, col: number) => act(async () => at(row, col).focus());

  it("is gone through with the arrow keys, which the browser never gets", async () => {
    await table();
    await start(0, 0);
    for (const [key, held, to] of [
      ["ArrowRight", {}, [0, 1]],
      ["ArrowRight", {}, [0, 2]],
      ["ArrowRight", {}, [0, 3]],
      ["ArrowRight", {}, [0, 3]],
      ["ArrowDown", {}, [1, 3]],
      ["ArrowDown", {}, [1, 3]],
      ["Home", {}, [1, 0]],
      // Back in the history of the browser, on a Mac.
      ["ArrowLeft", { metaKey: true }, [1, 0]],
      ["Home", { ctrlKey: true }, [0, 0]],
      ["End", { ctrlKey: true }, [1, 3]],
      ["ArrowUp", {}, [0, 3]],
    ] as [string, Held, number[]][]) {
      expect((await press(doc.activeElement, key, held)).prevented, key).toBe(true);
      expect(focused(), key).toEqual(to);
    }
    expect(saved).toEqual([]);
  });

  it("brings the cell into view, without the jump of a plain focus", async () => {
    const asked: unknown[] = [];
    const { focus } = FakeNode.prototype;
    Object.assign(FakeNode.prototype, {
      focus(this: FakeNode, how: unknown) {
        asked.push(how);
        (focus as () => void).call(this);
      },
      scrollIntoView(this: FakeNode, how: unknown) {
        shown.push([this === doc.activeElement, how]);
      },
    });
    try {
      await table();
      await start(0, 0);
      asked.length = 0;
      await press(at(0, 0), "ArrowDown");
      expect(asked).toEqual([{ preventScroll: true, focusVisible: true }]);
      // Without the glide of the page, which each step of a key held down would start anew and the cell run away from.
      expect(shown).toEqual([[true, { block: "nearest", inline: "nearest", behavior: "instant" }]]);
    } finally {
      delete (FakeNode.prototype as unknown as Record<string, unknown>).scrollIntoView;
    }
  });

  it("goes on from a cell once it is edited, and from its checkbox", async () => {
    await table();
    await start(0, 1);
    await press(at(0, 1), "x");
    const input = at(0, 1).querySelector("input")!;
    // In the field the arrow keys move the caret.
    expect(await press(input, "ArrowLeft")).toEqual({ prevented: false, stopped: true });
    await press(input, "Enter");
    expect(saved).toEqual([{ rowId: "r1", propId: "note", value: "x" }]);
    await press(doc.activeElement, "ArrowRight");
    expect(focused()).toEqual([0, 2]);
    await press(at(0, 2).querySelector("input")!, "ArrowDown");
    expect(focused()).toEqual([1, 2]);
    await press(at(1, 2), " ");
    expect(saved.at(-1)).toEqual({ rowId: "r2", propId: "done", value: true });
  });

  it("does not scroll the page with Space on a cell", async () => {
    await table();
    for (const col of [0, 1, 3]) expect((await press(at(0, col), " ")).prevented).toBe(true);
    // On a link or a button in a cell the key is theirs.
    expect((await press(one("[data-row-open]"), " ")).prevented).toBe(false);
    expect(saved).toEqual([]);
  });

  it("leaves alone a key that somebody has dealt with, or an input method", async () => {
    await table();
    await start(0, 0);
    for (const held of [{ defaultPrevented: true }, { keyCode: 229 }, { isComposing: true }]) {
      expect((await press(at(0, 0), "ArrowDown", held)).prevented).toBe(!!held.defaultPrevented);
      expect(focused()).toEqual([0, 0]);
    }
  });

  it("leaves the arrow keys alone outside its cells", async () => {
    await table();
    for (const control of [one("[data-row-handle]")!.querySelector("button"), one("[data-row-open]"), one("[role='columnheader']")!.querySelector("button")])
      expect((await press(control!, "ArrowDown")).prevented).toBe(false);
  });

  it("leaves Tab to the browser, which stops at everything it stopped at before", async () => {
    await table();
    for (const shiftKey of [false, true]) expect((await press(at(0, 1), "Tab", { shiftKey })).prevented).toBe(false);
    for (const row of all("[data-row-id]")) {
      // The button that adds a row, the handle, the row's checkbox, the "Open" link and the checkbox of the cell.
      const stops = [...row.querySelector("[data-row-handle]")!.querySelectorAll("button"), ...row.querySelectorAll("input"), row.querySelector("[data-row-open]")!];
      expect(stops).toHaveLength(5);
      for (const stop of stops) expect(stop.hasAttribute("tabindex")).toBe(false);
      expect(row.querySelectorAll("[data-nav-cell]").map((c) => c.getAttribute("tabindex"))).toEqual(["0", "0", "-1", "-1"]);
    }
  });

  it("gives every column of a row one cell, under its header", async () => {
    await table();
    // A column of checkboxes is as narrow as its boxes: its name is only said.
    expect(all("[role='columnheader']").map((h) => h.textContent || h.querySelector("button")!.getAttribute("aria-label"))).toEqual(properties.map((p) => p.name));
    for (const row of all("[data-row-id]")) expect(row.querySelectorAll("[role='gridcell']")).toHaveLength(properties.length);
  });

  it("can be filled in by typing when its columns are locked, as with a click", async () => {
    await table({ locked: true });
    await press(at(0, 0), "x");
    await press(at(0, 0).querySelector("input")!, "Enter");
    expect(saved).toEqual([{ rowId: "r1", propId: "name", value: "x" }]);
  });

  it("is gone through by somebody who may only read it, and changed by no key", async () => {
    for (const over of [{ role: "viewer" }, { role: "viewer", writes: false }]) {
      await table(over);
      await start(0, 0);
      await press(at(0, 0), "ArrowRight");
      expect(focused()).toEqual([0, 1]);
      await press(at(0, 1), "ArrowRight");
      for (const key of ["Enter", "x", " "])
        for (const col of [1, 2]) await press(at(0, col), key);
      expect(at(0, 1).querySelector("input")).toBeNull();
      expect(saved).toEqual([]);
      expect(one("[data-row-open]")!.hasAttribute("tabindex")).toBe(false);
      await closeAll();
    }
  });

  it("keeps the colours and badges that a rule gives a cell", async () => {
    const rule: FormatRule = {
      id: "f1",
      condition: { propertyId: "note", operator: "is", value: "Note 2" },
      target: { cell: "note" },
      style: { background: "red", text: "blue", badge: { icon: "flag", label: "Late" } },
    };
    await table({ view: { id: "v1", name: "All", type: "table", position: 0, config: { formatRules: [rule] } } as unknown as DatabaseViewInfo });
    const slot = all("[data-row-id]")[1]!.querySelectorAll("[data-nav-col]")[1]!;
    expect([slot.getAttribute("data-fmt-bg"), slot.getAttribute("data-fmt-text")]).toEqual(["red", "blue"]);
    expect(slot.querySelector("[data-format-badge]")!.textContent).toContain("Late");
    // Beside a badge the cell is reached all the same.
    await start(0, 1);
    await press(at(0, 1), "ArrowDown");
    expect(focused()).toEqual([1, 1]);
  });
});

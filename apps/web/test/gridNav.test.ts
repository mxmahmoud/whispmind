import { afterEach, describe, expect, it, vi } from "vitest";
import { caretToEnd, focusCell, gridMove, gridTarget, isGridKey, typesIntoCell, type GridKey } from "../src/database/gridNav";
import { setHotkeys } from "../src/lib/hotkeys";
import { FakeDocument, FakeNode } from "./fakeDom";

// The keys of a table on their own: where they lead, what they type, and which of them are the table's.

describe("moving through a grid of three rows and four columns", () => {
  const move = (row: number, col: number, key: string, held: Omit<GridKey, "key"> = {}) => gridMove({ row, col }, { rows: 3, cols: 4 }, { key, ...held });

  it("goes one cell with an arrow key", () => {
    expect(move(1, 1, "ArrowUp")).toEqual({ row: 0, col: 1 });
    expect(move(1, 1, "ArrowDown")).toEqual({ row: 2, col: 1 });
    expect(move(1, 1, "ArrowLeft")).toEqual({ row: 1, col: 0 });
    expect(move(1, 1, "ArrowRight")).toEqual({ row: 1, col: 2 });
  });

  it("goes the way the columns go: the arrow to the left is the next one where they go to the left", () => {
    const rtl = (col: number, key: string, held: Omit<GridKey, "key"> = {}) => gridMove({ row: 1, col }, { rows: 3, cols: 4 }, { key, ...held }, -1);
    expect(rtl(1, "ArrowLeft")).toEqual({ row: 1, col: 2 });
    expect(rtl(1, "ArrowRight")).toEqual({ row: 1, col: 0 });
    expect(rtl(1, "ArrowLeft", { ctrlKey: true })).toEqual({ row: 1, col: 3 });
    expect(rtl(3, "ArrowLeft")).toBeNull();
    expect(rtl(1, "Home")).toEqual({ row: 1, col: 0 });
    expect(rtl(1, "ArrowDown")).toEqual({ row: 2, col: 1 });
  });

  it("stops at the edges", () => {
    expect(move(0, 1, "ArrowUp")).toBeNull();
    expect(move(2, 1, "ArrowDown")).toBeNull();
    expect(move(1, 0, "ArrowLeft")).toBeNull();
    expect(move(1, 3, "ArrowRight")).toBeNull();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }])("goes to the edge with Ctrl or Cmd (%j)", (held) => {
    expect(move(2, 1, "ArrowUp", held)).toEqual({ row: 0, col: 1 });
    expect(move(0, 1, "ArrowDown", held)).toEqual({ row: 2, col: 1 });
    expect(move(1, 2, "ArrowLeft", held)).toEqual({ row: 1, col: 0 });
    expect(move(1, 0, "ArrowRight", held)).toEqual({ row: 1, col: 3 });
    expect(move(0, 1, "ArrowUp", held)).toBeNull();
  });

  it("goes to the ends of the row with Home and End, of the grid with Ctrl or Cmd", () => {
    expect(move(1, 2, "Home")).toEqual({ row: 1, col: 0 });
    expect(move(1, 2, "End")).toEqual({ row: 1, col: 3 });
    expect(move(1, 0, "Home")).toBeNull();
    expect(move(1, 2, "Home", { ctrlKey: true })).toEqual({ row: 0, col: 0 });
    expect(move(1, 2, "End", { metaKey: true })).toEqual({ row: 2, col: 3 });
    expect(move(2, 3, "End", { ctrlKey: true })).toBeNull();
  });

  it("leaves every other key alone, Tab and whatever is pressed with Alt included", () => {
    for (const e of [{ key: "a" }, { key: "Enter" }, { key: "Tab" }, { key: "Tab", shiftKey: true }, { key: "ArrowLeft", altKey: true }, { key: "Home", altKey: true }]) {
      expect(isGridKey(e)).toBe(false);
      expect(gridMove({ row: 1, col: 1 }, { rows: 3, cols: 4 }, e)).toBeNull();
    }
  });

  it.each(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"])("leaves %s with Shift to the browser, which selects text with it", (key) => {
    for (const held of [{}, { ctrlKey: true }, { metaKey: true }]) {
      expect(isGridKey({ key, shiftKey: true, ...held })).toBe(false);
      expect(gridMove({ row: 1, col: 1 }, { rows: 3, cols: 4 }, { key, shiftKey: true, ...held })).toBeNull();
      expect(isGridKey({ key, shiftKey: false, ...held })).toBe(true);
    }
  });

  it("goes nowhere in an empty grid", () => {
    expect(gridMove({ row: 0, col: 0 }, { rows: 0, cols: 4 }, { key: "ArrowDown", ctrlKey: true })).toBeNull();
    expect(gridMove({ row: 0, col: 0 }, { rows: 3, cols: 0 }, { key: "End" })).toBeNull();
  });
});

describe("a key that types into a cell", () => {
  it("is a character, with Shift or without", () => {
    expect(typesIntoCell({ key: "a" })).toBe(true);
    expect(typesIntoCell({ key: "É", shiftKey: true })).toBe(true);
    expect(typesIntoCell({ key: "5" })).toBe(true);
  });

  it("is no shortcut, no named key, no space, and nothing an input method composes", () => {
    expect(typesIntoCell({ key: "k", ctrlKey: true })).toBe(false);
    expect(typesIntoCell({ key: "v", metaKey: true })).toBe(false);
    expect(typesIntoCell({ key: "x", altKey: true })).toBe(false);
    expect(typesIntoCell({ key: "b", ctrlKey: true, altKey: true, code: "KeyB" })).toBe(false);
    for (const key of ["Enter", "F2", "Tab", "Escape", "Backspace", "Delete", "ArrowDown", "Dead", "Process", " "]) expect(typesIntoCell({ key }), key).toBe(false);
    expect(typesIntoCell({ key: "a", composing: true })).toBe(false);
  });

  it("can take AltGr (@ or €), which Windows reports as Ctrl and Alt", () => {
    expect(typesIntoCell({ key: "@", code: "KeyQ", ctrlKey: true, altKey: true, altGraph: true })).toBe(true);
    expect(typesIntoCell({ key: "€", code: "KeyE", altGraph: true })).toBe(true);
  });

  it("is not one of the app's shortcuts, as the person has them, and those alone", () => {
    const altGr = { ctrlKey: true, altKey: true, altGraph: true };
    for (const code of ["KeyN", "KeyJ"]) {
      expect(typesIntoCell({ key: "n", code, ctrlKey: true, altKey: true })).toBe(false);
      expect(typesIntoCell({ key: "n", code, metaKey: true, altKey: true })).toBe(false);
      // By itself it is a letter, and so is what AltGr makes of it, which the app leaves alone.
      expect(typesIntoCell({ key: "n", code })).toBe(true);
      expect(typesIntoCell({ key: "ń", code, altGraph: true })).toBe(true);
      expect(typesIntoCell({ key: "ñ", code, ...altGr })).toBe(true);
    }
    // Ctrl and a sign that takes AltGr, on a German keyboard.
    expect(typesIntoCell({ key: "\\", code: "Minus", ...altGr })).toBe(false);
    expect(typesIntoCell({ key: "{", code: "Digit7", ...altGr })).toBe(true);
    setHotkeys({ sidebar: "Mod+{" });
    expect(typesIntoCell({ key: "\\", code: "Minus", ...altGr })).toBe(true);
    expect(typesIntoCell({ key: "{", code: "Digit7", ...altGr })).toBe(false);
    setHotkeys({});
  });
});

describe("the caret of a field", () => {
  const field = (type: string, setSelectionRange: HTMLInputElement["setSelectionRange"] = vi.fn()) => ({ type, value: "Garden", setSelectionRange });

  it("goes after the text, in the fields that allow it", () => {
    for (const type of ["text", "tel", "search", "url", "password"]) {
      const el = field(type);
      caretToEnd(el);
      expect(el.setSelectionRange).toHaveBeenCalledExactlyOnceWith(6, 6);
    }
  });

  it("is left alone in the others, where a browser throws", () => {
    for (const type of ["email", "number", "date", "checkbox"]) {
      const el = field(type);
      caretToEnd(el);
      expect(el.setSelectionRange).not.toHaveBeenCalled();
    }
  });

  it("is not worth an error", () => {
    const el = field("text", () => {
      throw new Error("InvalidStateError");
    });
    expect(() => caretToEnd(el)).not.toThrow();
  });
});

describe("the cell a key leads to on the page", () => {
  const doc = new FakeDocument();
  const add = (parent: FakeNode, tag: string, attributes: Record<string, string> = {}) => {
    const node = parent.appendChild(doc.createElement(tag));
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  };
  const grid = add(doc.body, "div");
  const header = add(grid, "div");
  for (let i = 0; i < 3; i++) add(header, "div", { role: "columnheader" });
  /** A row of three cells; the second one is wrapped, as a badge beside it does. */
  const row = (id: string) => {
    const line = add(grid, "div", { "data-row-id": id });
    const box = add(add(line, "div"), "input", { type: "checkbox" });
    const cells = [0, 1, 2].map((i) => {
      let slot = add(line, "div", { "data-nav-col": "" });
      if (i === 1) slot = add(add(slot, "div"), "div");
      return add(slot, "div", { "data-nav-cell": "" });
    });
    return { line, box, cells };
  };
  const first = row("r1");
  add(add(grid, "div", { role: "row" }), "button");
  const second = row("r2");
  const go = (from: FakeNode, key: string, held: Omit<GridKey, "key"> = {}) =>
    gridTarget(grid as unknown as HTMLElement, from as unknown as HTMLElement, { key, ...held }) as unknown as FakeNode | null | undefined;

  it("is the next one shown, past the row that heads a group", () => {
    expect(go(first.cells[1]!, "ArrowDown")).toBe(second.cells[1]);
    expect(go(second.cells[1]!, "ArrowUp")).toBe(first.cells[1]);
    expect(go(first.cells[0]!, "ArrowRight")).toBe(first.cells[1]);
    expect(go(first.cells[2]!, "Home")).toBe(first.cells[0]);
    expect(go(first.cells[0]!, "End", { ctrlKey: true })).toBe(second.cells[2]);
  });

  it("is none at an edge, and not asked for by a key that is not the table's", () => {
    expect(go(first.cells[0]!, "ArrowUp")).toBeNull();
    expect(go(second.cells[2]!, "ArrowRight")).toBeNull();
    for (const key of ["Tab", "Enter", " ", "a"]) expect(go(first.cells[0]!, key), key).toBeUndefined();
    expect(go(first.cells[1]!, "ArrowLeft", { altKey: true })).toBeUndefined();
    expect(go(first.cells[1]!, "ArrowRight", { shiftKey: true })).toBeUndefined();
  });

  it("is not asked for in a cell's field, on a link in a cell or on a control of a plugin", () => {
    expect(go(add(first.cells[0]!, "input", { type: "text" }), "ArrowRight")).toBeUndefined();
    expect(go(add(first.cells[0]!, "a", { href: "/page/r1" }), "ArrowDown")).toBeUndefined();
    expect(go(add(first.cells[2]!, "button"), "ArrowDown")).toBeUndefined();
  });

  it("is found from a cell's checkbox and from the button of a button column", () => {
    expect(go(add(first.cells[1]!, "input", { type: "checkbox" }), "ArrowDown")).toBe(second.cells[1]);
    expect(go(add(first.cells[2]!, "button", { "data-button-run": "" }), "ArrowLeft")).toBe(first.cells[1]);
  });

  it("is not asked for outside the cells: on a row's checkbox, or in what is drawn elsewhere on the page", () => {
    expect(go(first.box, "ArrowDown")).toBeUndefined();
    const elsewhere = add(add(doc.body, "div", { "data-row-id": "r9" }), "div", { "data-nav-cell": "" });
    expect(go(elsewhere, "ArrowDown")).toBeUndefined();
  });
});

describe("giving the focus to a cell", () => {
  /** A cell on a page whose browser shows the focus of its own accord, or only when it is asked and knows how to be. */
  function cell({ byItself = false, asked = false } = {}) {
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    const el = doc.body.appendChild(doc.createElement("div"));
    const given: unknown[] = [];
    const left: (() => void)[] = [];
    let ring = false;
    Object.assign(el, {
      focus(how?: { focusVisible?: boolean }) {
        given.push(how);
        ring = byItself || (asked && !!how?.focusVisible);
        doc.activeElement = el;
      },
      matches: (selector: string) => selector === ":focus-visible" && ring,
      addEventListener: (type: string, listener: () => void) => void (type === "blur" && left.push(listener)),
    });
    return { given, left, marked: () => el.hasAttribute("data-focus-ring"), give: (ring?: boolean) => focusCell(el as unknown as HTMLElement, ring) };
  }
  afterEach(() => void vi.unstubAllGlobals());

  it("asks the browser to show it, and never to scroll", () => {
    const { give, given, marked } = cell({ asked: true });
    give();
    expect(given).toEqual([{ preventScroll: true, focusVisible: true }]);
    expect(marked()).toBe(false);
  });

  it("marks the cell for the style sheet where the browser shows nothing, until the focus leaves it", () => {
    const { give, left, marked } = cell();
    give();
    expect(marked()).toBe(true);
    left.forEach((listener) => listener());
    expect(marked()).toBe(false);
  });

  it("does not mark it where the browser shows the focus anyway", () => {
    const { give, marked } = cell({ byItself: true });
    give();
    expect(marked()).toBe(false);
  });

  it("leaves it to the browser after a click", () => {
    const { give, given, marked } = cell();
    give(false);
    expect(given).toEqual([{ preventScroll: true }]);
    expect(marked()).toBe(false);
  });
});

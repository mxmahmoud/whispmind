import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusOnOpen, keepEditorUnfocused, notePress, useKeepEditorUnfocused, watchPresses } from "../src/lib/mobile";
import { FakeDocument, FakeNode } from "./fakeDom";

// What a tap on a block of a page does with the focus, and whether the field of a menu takes it: both go by what the
// person pressed with, not by the kind of device.

/** The selectors the guard looked with, in order. */
let selectors: string[] = [];

/** An element with the parts of the DOM the guard reads. `editable`: its contenteditable attribute, if it has one. */
class El {
  parentElement: El | null = null;
  constructor(
    public tag: string,
    public editable: "true" | "false" | null = null,
    public type: string | null = null,
  ) {}
  /** Puts elements in it, each in the one before, and returns the innermost. */
  holds(...inside: El[]): El {
    return inside.reduce<El>((around, el) => ((el.parentElement = around), el), this);
  }
  getAttribute(name: string) {
    return name === "contenteditable" ? this.editable : name === "type" ? this.type : null;
  }
  contains(el: El | null): boolean {
    for (let at = el; at; at = at.parentElement) if (at === this) return true;
    return false;
  }
  matches(selector: string): boolean {
    if (selector === "[contenteditable]") return this.editable !== null;
    if (selector === "[contenteditable='true']") return this.editable === "true";
    // Any other selector is the guard's own, for a field that takes typing.
    if (this.tag === "input") return !["checkbox", "radio", "button", "submit", "reset"].includes(this.type ?? "text");
    return ["textarea", "select"].includes(this.tag) || this.editable === "true";
  }
  closest(selector: string): El | null {
    selectors.push(selector);
    return this.above(selector);
  }
  private above(selector: string): El | null {
    return this.matches(selector) ? this : (this.parentElement?.above(selector) ?? null);
  }
}

const page = (editable: "true" | "false" = "true") => new El("div", editable);
const block = () => new El("div", "false");
const button = () => new El("button");

const finger = () => notePress({ type: "pointerdown", pointerType: "touch" });
const pen = () => notePress({ type: "pointerdown", pointerType: "pen" });
const mouse = () => notePress({ type: "pointerdown", pointerType: "mouse" });
const key = () => notePress({ type: "keydown" });

/** Whether the guard keeps a press on an element from moving the focus. */
function guarded(target: El, guard = keepEditorUnfocused): boolean {
  selectors = [];
  const preventDefault = vi.fn();
  guard({ target, preventDefault } as unknown as MouseEvent);
  return preventDefault.mock.calls.length > 0;
}

/** The device, as its media queries tell it. */
const device = (...holds: string[]) => vi.stubGlobal("window", Object.assign(new EventTarget(), { matchMedia: (query: string) => ({ matches: holds.includes(query) }) }));
const TABLET = ["(hover: none)", "(pointer: coarse)", "(hover: none) and (pointer: coarse)"];
const LAPTOP = ["(hover: hover)", "(pointer: fine)"];

beforeEach(() => device(...TABLET));
afterEach(() => vi.unstubAllGlobals());

describe("keepEditorUnfocused", () => {
  it("keeps the editor from taking the focus when a button, a link or a card of a block is tapped", () => {
    finger();
    for (const el of [button(), new El("a"), new El("div")]) expect(guarded(page().holds(block(), el))).toBe(true);
    // On the block itself too, beside what is in it.
    expect(guarded(page().holds(block()))).toBe(true);
  });

  it("hears of a tap on a button that is turned off, as the tap goes to the block below it", () => {
    // Such a button has no press for the guard to hear: by its styles it takes none where the first pointer is a finger, with a mouse or not.
    const source = readFileSync(join(__dirname, "../src/buttons/ButtonAction.tsx"), "utf8");
    const [styles] = /className=\{`inline-flex[^`]*disabled:cursor-default[^`]*`/.exec(source) ?? [];
    expect(styles).toContain(" pointer-coarse:disabled:pointer-events-none ");
    expect(styles).not.toContain("touch:");
    finger();
    expect(guarded(page().holds(block()))).toBe(true);
  });

  it("treats a pen as a finger", () => {
    pen();
    expect(guarded(page().holds(block(), button()))).toBe(true);
  });

  it("leaves a text field of the block alone", () => {
    finger();
    for (const el of [new El("input"), new El("input", null, "search"), new El("textarea"), new El("select")]) expect(guarded(page().holds(block(), el))).toBe(false);
    // Nor what lies in the field, as an option in its list does.
    expect(guarded(page().holds(block(), new El("select"), new El("option")))).toBe(false);
  });

  it("looks only for fields that take typing, not for buttons, links or checkboxes", () => {
    finger();
    expect(guarded(page().holds(block(), new El("input", null, "checkbox")))).toBe(true);
    const selector = selectors.at(-1)!;
    expect(selector).toContain("textarea");
    expect(selector).toContain("[contenteditable='true']");
    expect(selector).not.toMatch(/(^|,\s*)(button|a\[href\])/);
    expect(selector).toContain("input:not([type='checkbox'], [type='radio'], [type='button'], [type='submit'], [type='reset'])");
  });

  it("is not stopped by the editor around the block, which is a contenteditable too", () => {
    finger();
    const root = page();
    const target = root.holds(block(), button());
    // The page's root is what a search for a field finds above the button.
    expect(target.closest("textarea, select, [contenteditable='true']")).toBe(root);
    expect(guarded(target)).toBe(true);
  });

  it("leaves the text of the page alone", () => {
    finger();
    expect(guarded(page())).toBe(false);
    expect(guarded(page().holds(new El("p"), new El("a")))).toBe(false);
    // Nor the text of a synced block, an editor of its own in a block.
    expect(guarded(page().holds(block(), page(), new El("p")))).toBe(false);
  });

  it("leaves a page that cannot be edited alone", () => {
    finger();
    expect(guarded(page("false").holds(new El("p")))).toBe(false);
    expect(guarded(page("false").holds(block(), button()))).toBe(false);
  });

  it("guards a read-only synced block of a page that can be edited", () => {
    finger();
    expect(guarded(page().holds(block(), page("false"), new El("p")))).toBe(true);
    expect(guarded(page().holds(block(), page("false"), block(), button()))).toBe(true);
  });

  it("does nothing after a mouse press, also on a device whose first pointer is coarse", () => {
    finger();
    mouse();
    expect(guarded(page().holds(block(), button()))).toBe(false);
  });

  it("guards a tap where the first pointer is a mouse", () => {
    device(...LAPTOP);
    finger();
    expect(guarded(page().holds(block(), button()))).toBe(true);
  });

  it("does nothing after a key, nor before any press", async () => {
    key();
    expect(guarded(page().holds(block(), button()))).toBe(false);
    vi.resetModules();
    const fresh = await import("../src/lib/mobile");
    expect(guarded(page().holds(block(), button()), fresh.keepEditorUnfocused)).toBe(false);
  });

  it("leaves a press in a menu drawn elsewhere in the document alone", () => {
    finger();
    const menu = new El("div");
    expect(guarded(menu.holds(button()))).toBe(false);
    expect(guarded(menu.holds(new El("input")))).toBe(false);
  });
});

describe("where the guard listens", () => {
  it("the hook listens for presses on its element while it is drawn", async () => {
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("HTMLElement", FakeNode);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const added = vi.fn();
    const removed = vi.fn();
    const make = doc.createElement;
    doc.createElement = (name) => {
      const el = make(name);
      if (name === "section") Object.assign(el, { addEventListener: added, removeEventListener: removed });
      return el;
    };
    const Guarded = () => createElement("section", { ref: useKeepEditorUnfocused() });
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
    await act(async () => root.render(createElement(Guarded)));
    // No third argument: in the capture phase the editor would find the press prevented, and ignore it.
    expect(added.mock.calls).toEqual([["mousedown", keepEditorUnfocused]]);
    expect(removed).not.toHaveBeenCalled();

    finger();
    expect(guarded(page().holds(block(), button()), added.mock.calls[0]![1])).toBe(true);

    await act(async () => root.unmount());
    expect(removed.mock.calls).toEqual([["mousedown", keepEditorUnfocused]]);
  });

  it("the page editor carries the guard", () => {
    const source = readFileSync(join(__dirname, "../src/editor/PageEditor.tsx"), "utf8");
    const name = /const (\w+) = useKeepEditorUnfocused\(\);/.exec(source)?.[1];
    expect(name).toBeTruthy();
    // On the element around the editor, which React's own handlers on EditorContent would not hear for a block.
    expect(source).toContain(`<div ref={${name}}>`);
    expect(source.indexOf(`<div ref={${name}}>`)).toBeLessThan(source.indexOf("<EditorContent"));
    expect(source).not.toMatch(/<EditorContent[^>]*onMouseDown/);
  });
});

describe("focusOnOpen", () => {
  it("after a mouse or a key the field is focused, after a finger or a pen it is not, whatever the device", () => {
    for (const kind of [TABLET, LAPTOP]) {
      device(...kind);
      for (const [press, focused] of [[mouse, true], [finger, false], [key, true], [pen, false]] as const) {
        press();
        expect(focusOnOpen()).toBe(focused);
      }
    }
  });

  it("a key after a tap counts", () => {
    // Enter, F2 or a letter on a cell that was reached with a tap.
    finger();
    key();
    expect(focusOnOpen()).toBe(true);
  });

  it("before any press it goes by the device", async () => {
    vi.resetModules();
    const fresh = await import("../src/lib/mobile");
    device(...LAPTOP);
    expect(fresh.focusOnOpen()).toBe(true);
    device(...TABLET);
    expect(fresh.focusOnOpen()).toBe(false);
  });
});

describe("what was pressed", () => {
  it("watchPresses listens on the document in the capture phase", () => {
    const addEventListener = vi.fn();
    vi.stubGlobal("document", { addEventListener });
    watchPresses();
    expect(addEventListener.mock.calls).toEqual([
      ["pointerdown", notePress, true],
      ["keydown", notePress, true],
    ]);
  });

  it("the app starts the watch before it draws", () => {
    const main = readFileSync(join(__dirname, "../src/main.tsx"), "utf8");
    expect(main.indexOf("\nwatchPresses();")).toBeGreaterThan(0);
    expect(main.indexOf("\nwatchPresses();")).toBeLessThan(main.indexOf("createRoot("));
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import type { Node } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Plugin, type Selection, type Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";

// The editor's modules read the page they are loaded in (its site name, its settings): an empty one.
vi.stubGlobal("document", { querySelector: () => null, documentElement: {}, addEventListener: () => {}, createElement: () => ({}) });

const { baseExtensions } = await import("../src/editor/extensions");
const { BlockSelection, selectBlocks } = await import("../src/editor/blockSelection");
const { HandleTargets } = await import("../src/editor/handleTargets");
const { SelectionScroll, followSelection, selectionTo } = await import("../src/editor/selectionScroll");

// Text is selected with the mouse, which is held past an edge. The state of the editor is a real one; the window, the page and what
// stands where on it are stand-ins: every line is 20 pixels high, and every letter 10 wide.

const schema = getSchema([StarterKit, TableKit]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** An element, with what the code asks of it. */
class Box {
  nodeType = 1;
  scrollTop = 0;
  scrollLeft = 0;
  clientWidth = 0;
  scrollWidth = 0;
  scrollHeight = 0;
  constructor(
    public parentElement: Box | null,
    readonly is: "main" | "panel" | "pre" | "div",
    readonly rect: () => Rect,
  ) {}
  closest(selector: string): Box | null {
    expect(["pre", "[data-row-peek] .nt-smooth-scroll, main"]).toContain(selector);
    const found = selector === "pre" ? this.is === "pre" : this.is === "main" || this.is === "panel";
    return found ? this : (this.parentElement?.closest(selector) ?? null);
  }
  contains(other: Box | null): boolean {
    return !!other && (other === this || this.contains(other.parentElement));
  }
  getBoundingClientRect() {
    const { left, right, top, bottom } = this.rect();
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  }
  scrollBy({ top = 0, left = 0, behavior }: ScrollToOptions) {
    expect(behavior).toBe("instant");
    const { bottom, top: start } = this.rect();
    this.scrollTop = Math.max(0, Math.min(this.scrollTop + top, this.scrollHeight - (bottom - start)));
    this.scrollLeft = Math.max(0, Math.min(this.scrollLeft + left, this.scrollWidth - this.clientWidth));
  }
}

let win: EventTarget & { heard: () => number };
let clock: number;
let frames: Map<number, FrameRequestCallback>;
/** What lies under the pointer. */
let under: Box | null;
/** The page: 800 pixels of it are seen, the first 50 under its bar. */
let main: Box;
let text: Box;
let stop = () => {};
let scrolls = () => false;

beforeEach(() => {
  clock = 1000;
  frames = new Map();
  under = null;
  let asked = 0;
  let listening = 0;
  const target = new EventTarget();
  win = Object.assign(target, {
    heard: () => listening,
    addEventListener: (...args: Parameters<EventTarget["addEventListener"]>) => (listening++, EventTarget.prototype.addEventListener.apply(target, args)),
    removeEventListener: (...args: Parameters<EventTarget["removeEventListener"]>) => (listening--, EventTarget.prototype.removeEventListener.apply(target, args)),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", { elementFromPoint: () => under });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => (frames.set(++asked, fn), asked));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void frames.delete(id));
  vi.stubGlobal("getComputedStyle", (el: Box) => ({ position: "static", getPropertyValue: () => (el.is === "main" ? "50px" : "0px") }));
  main = new Box(null, "main", () => ({ left: 200, right: 1200, top: 40, bottom: 840 }));
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

/** An editor with these blocks in the page (or in the panel of a row), each of them a line; or with one block of code. */
function open(content: Node, around: Box = main, inCode?: Box) {
  const lines: { start: number; length: number }[] = [];
  if (inCode) for (const [i, line] of content.textContent.split("\n").entries()) lines.push({ start: i ? lines[i - 1]!.start + lines[i - 1]!.length + 1 : 1, length: line.length });
  else content.forEach((node, offset) => lines.push({ start: offset + 1, length: node.content.size }));
  const height = lines.length * 20;
  around.scrollHeight = height + (around.is === "main" ? 50 : 0);
  text = new Box(around, "div", () => {
    const top = around.rect().top + (around.is === "main" ? 50 : 0) - around.scrollTop;
    return { left: 300, right: 1100, top, bottom: top + height };
  });
  if (inCode) inCode.parentElement = text;
  const view = {
    dom: text,
    state: EditorState.create({ doc: content }),
    dispatch(tr: Transaction) {
      view.state = view.state.apply(tr);
    },
    posAtCoords({ left, top }: { left: number; top: number }) {
      const { top: first, bottom } = text.rect();
      // As the editor's library: nothing outside of what it draws. And only what is seen is asked for.
      if (left < 300 || left > 1100 || top < first || top > bottom) return null;
      expect(top).toBeGreaterThan(around.is === "main" ? 90 : around.rect().top);
      expect(top).toBeLessThan(around.rect().bottom);
      const line = lines[Math.min(lines.length - 1, Math.floor((top - first) / 20))]!;
      return { pos: line.start + Math.max(0, Math.min(line.length, Math.round((left - 300 + (inCode?.scrollLeft ?? 0)) / 10))), inside: 0 };
    },
  };
  return view as typeof view & EditorView;
}

const tell = (name: string, e: object = {}) => void win.dispatchEvent(Object.assign(new Event(name), e));
/** Presses in the text, and moves there: what the editor's library selects by then is `from` … `to`. */
function press(view: EditorView, from: number, to: number, target: Box = text) {
  ({ stop, scrolls } = followSelection(view, { target: target as unknown as EventTarget, clientX: 400, clientY: 400 }));
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
}
const move = (x: number, y: number, buttons = 1) => tell("pointermove", { clientX: x, clientY: y, buttons });
function draw(ms: number, hz = 60) {
  for (const until = clock + ms; clock < until - 0.001; ) {
    clock += 1000 / hz;
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run(clock);
  }
}
/** The pointer goes there, and rests: the browser says nothing more. */
const hold = (x: number, y: number, ms: number, hz = 60) => (move(x, y), draw(ms, hz));
const chosen = (view: EditorView) => view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, "|");

const LINES = Array.from({ length: 200 }, (_, i) => p(`Line ${i + 1}`));

describe("text selected with the mouse past the end of the page", () => {
  it("scrolls it after a moment, and the selection goes on from where it began to what comes into view", () => {
    const view = open(doc(...LINES));
    press(view, 6, 60);
    hold(600, 860, 190);
    expect(main.scrollTop).toBe(0);
    hold(600, 860, 1000);
    expect(main.scrollTop).toBeGreaterThan(300);
    expect(view.state.selection.anchor).toBe(6);
    // The last line that is seen: 750 pixels of the text are, below the bar.
    expect(chosen(view).endsWith(`|Line ${Math.ceil((main.scrollTop + 749) / 20)}`)).toBe(true);
    // To the very end, and no further.
    draw(20_000);
    expect(chosen(view).endsWith("|Line 200")).toBe(true);
    expect(main.scrollTop).toBe(200 * 20 + 50 - 800);
  });

  it("goes back above the beginning, past its anchor, while the button is held", () => {
    const view = open(doc(...LINES));
    main.scrollTop = 1000;
    const start = view.posAtCoords({ left: 300, top: 400 })!.pos;
    press(view, start, start + 4);
    hold(600, 20, 100);
    // The selection is nothing for a moment on its way.
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start)));
    draw(8000);
    expect(main.scrollTop).toBe(0);
    expect(view.state.selection.anchor).toBe(start);
    expect(view.state.selection.head).toBeLessThan(start);
    expect(chosen(view).startsWith("|Line 2|")).toBe(true);
  });

  it("is as fast at 120 pictures a second as at 60, and faster the further past the edge", () => {
    const way = (y: number, hz: number) => {
      const view = open(doc(...LINES));
      main.scrollTop = 0;
      press(view, 6, 60);
      hold(600, y, 1200, hz);
      stop();
      return main.scrollTop;
    };
    expect(Math.abs(way(850, 60) - way(850, 120))).toBeLessThan(way(850, 60) * 0.03);
    expect(way(835, 60)).toBeLessThan(way(850, 60));
    expect(way(850, 60)).toBeLessThan(way(880, 60));
  });

  it("leaves the last line in peace, and counts from below the bar", () => {
    const view = open(doc(...LINES));
    main.scrollTop = 1000;
    press(view, 1006, 1060);
    for (const y of [827, 103]) hold(600, y, 1000);
    expect([main.scrollTop, frames.size]).toEqual([1000, 0]);
    hold(600, 95, 1000);
    expect(main.scrollTop).toBeLessThan(1000);
  });

  it("scrolls the panel of a row beside its page, and not the page", () => {
    const panel = new Box(main, "panel", () => ({ left: 250, right: 1150, top: 100, bottom: 700 }));
    const view = open(doc(...LINES), panel);
    press(view, 6, 60);
    hold(600, 730, 1000);
    expect(panel.scrollTop).toBeGreaterThan(300);
    expect(main.scrollTop).toBe(0);
  });

  it("does nothing while nothing or whole blocks are selected", () => {
    const view = open(doc(...LINES));
    press(view, 6, 6);
    hold(600, 860, 1000);
    // The rectangle around blocks.
    view.dispatch(selectBlocks(view.state.tr, 0, view.state.doc.child(0).nodeSize * 2));
    hold(600, 861, 1000);
    expect([main.scrollTop, frames.size]).toEqual([0, 0]);
  });

  it.each(["pointerup", "pointercancel", "dragstart", "blur", "pointermove"])("ends with %s, and leaves nothing behind", (name) => {
    const view = open(doc(...LINES));
    press(view, 6, 60);
    hold(600, 860, 500);
    expect(frames.size).toBe(1);
    const { scrollTop } = main;
    // The last: a movement without the button, which was let go elsewhere.
    tell(name, { buttons: 2 });
    expect([frames.size, win.heard()]).toEqual([0, 0]);
    hold(600, 860, 500);
    expect(main.scrollTop).toBe(scrollTop);
  });
});

describe("text selected with the mouse past the edge of a block of code", () => {
  const LONG = `${"abcdefghij".repeat(30)}\nshort`;
  const code = () => {
    const pre = new Box(null, "pre", () => ({ left: 300, right: 900, top: 103, bottom: 130 }));
    Object.assign(pre, { clientWidth: 600, scrollWidth: 3000 });
    const view = open(doc(schema.node("codeBlock", null, [schema.text(LONG)])), main, pre);
    return { pre, view };
  };

  it("scrolls the lines sideways, there and back, with the selection", () => {
    const { pre, view } = code();
    press(view, 11, 20, pre);
    hold(930, 106, 150);
    expect(pre.scrollLeft).toBe(0);
    hold(930, 106, 1000);
    expect(pre.scrollLeft).toBeGreaterThan(300);
    expect(view.state.selection.anchor).toBe(11);
    expect(Math.abs(view.state.selection.head - 1 - (pre.scrollLeft + 600) / 10)).toBeLessThanOrEqual(1);
    draw(8000);
    expect([pre.scrollLeft, view.state.selection.head]).toEqual([2400, 301]);
    hold(250, 106, 8000);
    expect([pre.scrollLeft, view.state.selection.anchor, view.state.selection.head]).toEqual([0, 11, 1]);
    expect(main.scrollTop).toBe(0);
  });

  it("scrolls nothing where the lines are wrapped or short, above and below them, and near the edge inside", () => {
    const { pre, view } = code();
    press(view, 11, 20, pre);
    for (const [x, y] of [[930, 102.5], [930, 135], [885, 106], [315, 106]] as const) hold(x, y, 1000);
    pre.scrollWidth = 600;
    hold(930, 106, 1000);
    expect([pre.scrollLeft, frames.size]).toEqual([0, 0]);
    expect(view.state.selection.head).toBe(20);
  });

  it("lets the selection go on in the text of another column, but not in what lies beside the page", () => {
    const { pre, view } = code();
    press(view, 11, 20, pre);
    under = new Box(new Box(text, "div", () => main.rect()), "div", () => main.rect());
    hold(960, 106, 1000);
    expect(pre.scrollLeft).toBe(0);
    // The gap between the columns holds both; the sidebar neither.
    for (under of [text, new Box(null, "div", () => main.rect())]) {
      pre.scrollLeft = 0;
      hold(940, 106, 1000);
      expect(pre.scrollLeft).toBeGreaterThan(0);
    }
  });
});

describe("a selection that goes on to another place", () => {
  const cell = (words: string) => schema.node("tableCell", null, [p(words)]);
  const rows = [["Room 1", "40"], ["Room 2", "50"], ["Room 3", "60"]].map((row) => schema.node("tableRow", null, row.map(cell)));
  const page = doc(p("Before"), schema.node("table", null, rows), p("After"));
  const at = (words: string) => {
    let found = 0;
    page.descendants((node, pos) => void (node.isText && node.text === words && (found = pos)));
    return page.resolve(found + 1);
  };
  const cells = (selection: Selection | null) => {
    const found: string[] = [];
    expect(selection).toBeInstanceOf(CellSelection);
    (selection as CellSelection).forEachCell((node) => found.push(node.textContent));
    return found;
  };

  it("is of whole cells between two cells of a table, and stays so back in the first", () => {
    const first = TextSelection.create(page, at("Room 1").pos);
    const more = selectionTo(first, at("50"));
    expect(cells(more)).toEqual(["Room 1", "40", "Room 2", "50"]);
    expect(cells(selectionTo(more!, at("Room 3")))).toEqual(["Room 1", "Room 2", "Room 3"]);
    expect(cells(selectionTo(more!, at("Room 1")))).toEqual(["Room 1"]);
    // Below the table the cells stay as they were.
    expect(selectionTo(more!, at("After"))).toBeNull();
  });

  it("is of text everywhere else", () => {
    const inCell = TextSelection.create(page, at("Room 1").pos, at("Room 1").pos + 2);
    expect(selectionTo(inCell, page.resolve(at("Room 1").pos + 4))).toBeInstanceOf(TextSelection);
    const before = selectionTo(TextSelection.create(page, 2), at("After"))!;
    expect(before).toBeInstanceOf(TextSelection);
    expect([before.anchor, before.head]).toEqual([2, at("After").pos]);
    // Between two blocks: the text next to it.
    expect(selectionTo(TextSelection.create(page, 2), page.resolve(0))!.head).toBe(1);
  });
});

describe("the place that the editor's library would scroll to with each movement of the mouse", () => {
  it("is left alone where the page scrolls here, only while the mouse is on its way with the button held", () => {
    const view = open(doc(...LINES));
    press(view, 6, 60);
    // Pressed, and nothing more: a line that is seen in part may come into view whole.
    expect(scrolls()).toBe(false);
    for (const [y, here] of [[835, true], [860, true], [820, false], [95, true], [110, false], [835, true]] as const) {
      move(600, y);
      expect([y, scrolls()]).toEqual([y, here]);
    }
    tell("pointerup");
    expect(scrolls()).toBe(false);
  });

  it("is left alone beside the lines of the code", () => {
    const pre = new Box(null, "pre", () => ({ left: 300, right: 900, top: 103, bottom: 130 }));
    Object.assign(pre, { clientWidth: 600, scrollWidth: 3000 });
    const view = open(doc(schema.node("codeBlock", null, [schema.text("abcdefghij".repeat(30))])), main, pre);
    press(view, 11, 20, pre);
    move(600, 106);
    expect(scrolls()).toBe(false);
    move(930, 106);
    expect(scrolls()).toBe(true);
  });

  it("is told to the library", () => {
    const [plugin] = SelectionScroll.config.addProseMirrorPlugins!.call({} as never) as Plugin[];
    const { handleDOMEvents: on, handleScrollToSelection } = plugin!.props as unknown as { handleDOMEvents: Record<string, (view: EditorView, e: object) => boolean>; handleScrollToSelection: () => boolean };
    const view = open(doc(...LINES));
    const e = { pointerType: "mouse", button: 0, target: text, clientX: 400, clientY: 835 };
    expect(handleScrollToSelection()).toBe(false);
    on.pointerdown!(view, e);
    on.mousedown!(view, e);
    expect(handleScrollToSelection()).toBe(false);
    move(400, 836);
    expect(handleScrollToSelection()).toBe(true);
    tell("pointerup");
    expect(handleScrollToSelection()).toBe(false);
  });
});

describe("what begins it", () => {
  const props = () => (SelectionScroll.config.addProseMirrorPlugins!.call({} as never) as Plugin[])[0]!;
  type Handlers = Record<"pointerdown" | "mousedown", (view: EditorView, e: object) => boolean>;
  const pressed = (pointerType: string, button = 0) => {
    const { handleDOMEvents } = props().props as unknown as { handleDOMEvents: Handlers };
    const view = open(doc(...LINES));
    const e = { pointerType, button, target: text, clientX: 400, clientY: 400 };
    // Neither is kept from the editor's library, which makes the selection.
    expect([handleDOMEvents.pointerdown(view, e), handleDOMEvents.mousedown(view, e)]).toEqual([false, false]);
    const heard = win.heard();
    tell("pointerup");
    return heard;
  };

  it("is the main button of a mouse, not a finger, a pen or another button", () => {
    expect(pressed("mouse")).toBeGreaterThan(0);
    expect([pressed("touch"), pressed("pen"), pressed("mouse", 2)]).toEqual([0, 0, 0]);
  });

  it.each([true, false])("comes after all that may take a press for itself, such as the edge of a table's column (a page that is written in: %s)", (collaborative) => {
    vi.stubGlobal("document", { createElement: () => ({}) });
    const content = { type: "doc", content: [{ type: "paragraph" }] };
    const editor = new Editor({ element: null, content, extensions: [...baseExtensions({ collaborative, plugins: [] }), BlockSelection] });
    const handlers = editor.extensionManager.plugins.map((plugin) => (plugin.props.handleDOMEvents ?? {}) as Partial<Handlers>);
    const taking = handlers.filter((one) => one.mousedown).map((one) => !!one.pointerdown);
    expect(taking.length).toBeGreaterThan(2);
    expect(taking.indexOf(true)).toBe(taking.length - 1);
  });
});

describe("the handle of a block, while the page scrolls", () => {
  it("is placed again by a made-up movement, but not while the mouse selects text: the selection would end", () => {
    const page = new EventTarget();
    vi.stubGlobal("document", page);
    vi.stubGlobal("MouseEvent", Event);
    const [plugin] = HandleTargets.config.addProseMirrorPlugins!.call({ storage: { shown: null } } as never) as Plugin[];
    const dom = Object.assign(new EventTarget(), { getBoundingClientRect: () => ({ top: 0, bottom: 800 }), querySelectorAll: () => [], closest: () => null });
    const state = EditorState.create({ doc: doc(p("Line")) });
    const view = { dom, state, editable: true, isDestroyed: false, dispatch: vi.fn(), posAtCoords: () => null } as unknown as EditorView;
    const shown = plugin!.spec.view!(view);
    let made = 0;
    dom.addEventListener("mousemove", () => made++);
    vi.stubGlobal("getComputedStyle", () => ({ direction: "ltr", getPropertyValue: () => "1" }));
    const handlers = plugin!.props.handleDOMEvents as unknown as { mousemove: (view: EditorView, e: object) => boolean };
    handlers.mousemove(view, { isTrusted: true, clientX: 400, clientY: 400 });
    const scrolled = () => {
      made = 0;
      page.dispatchEvent(new Event("scroll"));
      draw(20);
      return made;
    };
    expect(scrolled()).toBe(1);
    page.dispatchEvent(new Event("mousedown"));
    expect(scrolled()).toBe(0);
    // Hidden all the same: it would stand beside another block.
    expect(view.dispatch).toHaveBeenCalledTimes(2);
    page.dispatchEvent(new Event("mouseup"));
    expect(scrolled()).toBe(1);
    // A block that is dragged is dropped without a mouseup.
    for (const name of ["mousedown", "dragstart", "dragend"]) page.dispatchEvent(new Event(name));
    expect(scrolled()).toBe(1);
    shown.destroy!();
    expect(scrolled()).toBe(0);
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { Node } from "@tiptap/pm/model";
import { EditorState, NodeSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import {
  BlockRangeSelection,
  BlockSelection,
  blockRange,
  blocksIn,
  deleteRange,
  dropGroup,
  duplicateRange,
  extendTo,
  moveRange,
  selectBlocks,
} from "../src/editor/blockSelection";

const schema = getSchema([StarterKit, TaskList, TaskItem]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const hr = () => schema.node("horizontalRule");
const li = (text: string) => schema.node("listItem", null, [p(text)]);
const ul = (...items: string[]) => schema.node("bulletList", null, items.map(li));
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** Where the index-th block of the page starts. */
const at = (d: Node, index: number) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += d.child(i).nodeSize;
  return pos;
};
/** The text of each block of the page, "—" for a divider. */
const texts = (d: Node) => {
  const out: string[] = [];
  d.forEach((n) => out.push(n.type.name === "horizontalRule" ? "—" : n.type.name === "bulletList" ? `[${n.textContent}]` : n.textContent));
  return out;
};
const stateOf = (d: Node, from: number, to: number) => {
  const state = EditorState.create({ doc: d, schema });
  return state.apply(selectBlocks(state.tr, from, to));
};

describe("block selection", () => {
  it("takes exactly the blocks between its ends, not a divider beside them", () => {
    const d = doc(hr(), p("a"), p("b"), hr());
    const sel = BlockRangeSelection.create(d, at(d, 1), at(d, 3), 0);
    expect(sel.ranges.map((r) => d.nodeAt(r.$from.pos)?.textContent)).toEqual(["a", "b"]);
    expect(sel.content().content.childCount).toBe(2);
  });

  it("keeps its blocks when the page changes elsewhere", () => {
    const d = doc(p("a"), hr(), p("b"), p("c"), hr());
    const state = stateOf(d, at(d, 2), at(d, 4));
    const next = state.apply(state.tr.insert(0, p("new")));
    const r = blockRange(next.selection)!;
    expect(blocksIn(next.doc, r).map((b) => b.node.textContent)).toEqual(["b", "c"]);
  });

  it("moves the blocks up and down together", () => {
    const d = doc(p("a"), p("b"), p("c"), p("d"));
    const state = stateOf(d, at(d, 1), at(d, 3));
    const up = state.apply(moveRange(state, blockRange(state.selection)!, -1)!);
    expect(texts(up.doc)).toEqual(["b", "c", "a", "d"]);
    expect(blocksIn(up.doc, blockRange(up.selection)!).map((b) => b.node.textContent)).toEqual(["b", "c"]);
    const down = state.apply(moveRange(state, blockRange(state.selection)!, 1)!);
    expect(texts(down.doc)).toEqual(["a", "d", "b", "c"]);
    expect(moveRange(up, blockRange(up.selection)!, -1)).toBeNull();
  });

  it("duplicates the blocks below them and selects the copy", () => {
    const d = doc(p("a"), p("b"), p("c"));
    const state = stateOf(d, at(d, 0), at(d, 2));
    const next = state.apply(duplicateRange(state, blockRange(state.selection)!));
    expect(texts(next.doc)).toEqual(["a", "b", "a", "b", "c"]);
    expect(blockRange(next.selection)).toMatchObject({ from: at(next.doc, 2), to: at(next.doc, 4) });
  });

  it("deletes the blocks, and a list whose items are all selected", () => {
    const d = doc(p("a"), ul("x", "y"), p("b"));
    const listStart = at(d, 1);
    const list = d.child(1);
    const state = stateOf(d, listStart + 1, listStart + list.nodeSize - 1);
    const next = state.apply(deleteRange(state, blockRange(state.selection)!));
    expect(texts(next.doc)).toEqual(["a", "b"]);

    const all = stateOf(d, 0, d.content.size);
    expect(all.apply(deleteRange(all, blockRange(all.selection)!)).doc.childCount).toBe(1);
  });

  it("reaches the clicked block with Shift+click, out of a list too", () => {
    const d = doc(p("a"), ul("x", "y", "z"), p("b"));
    const listStart = at(d, 1);
    const firstItem = listStart + 1;
    const state = stateOf(d, firstItem, firstItem + d.child(1).child(0).nodeSize);
    // An item further down the same list: items of that list.
    const third = firstItem + d.child(1).child(0).nodeSize + d.child(1).child(1).nodeSize;
    const inList = extendTo(state.doc, state.selection, third + 2)!;
    expect(inList.$from.depth).toBe(1);
    expect(inList.ranges.length).toBe(3);
    // The paragraph after the list: blocks of the page.
    const out = extendTo(state.doc, state.selection, at(d, 2) + 1)!;
    expect(out.$from.depth).toBe(0);
    expect(out.ranges.map((r) => d.nodeAt(r.$from.pos)?.type.name)).toEqual(["bulletList", "paragraph"]);
    // From a block picked by its handle.
    const node = EditorState.create({ doc: d, schema, selection: NodeSelection.create(d, at(d, 2)) });
    expect(extendTo(d, node.selection, 1)!.ranges.length).toBe(3);
  });

  it("drops the dragged blocks elsewhere and keeps them selected", () => {
    const d = doc(p("a"), p("b"), p("c"), p("d"));
    const state = stateOf(d, at(d, 0), at(d, 2));
    const r = blockRange(state.selection)!;
    const tr = dropGroup(state.tr, r, at(d, 4));
    const next = state.apply(tr);
    expect(texts(next.doc)).toEqual(["c", "d", "a", "b"]);
    expect(blocksIn(next.doc, blockRange(next.selection)!).map((b) => b.node.textContent)).toEqual(["a", "b"]);
  });

  it("drops list items into another list, or as a list of their own between blocks", () => {
    const d = doc(ul("x", "y", "z"), p("a"), ul("m"));
    const items = 1;
    const two = items + d.child(0).child(0).nodeSize + d.child(0).child(1).nodeSize;
    const state = stateOf(d, items, two);
    const r = blockRange(state.selection)!;
    // Into the other list, before its item.
    const into = state.apply(dropGroup(state.tr, r, at(d, 2) + 1));
    expect(texts(into.doc)).toEqual(["[z]", "a", "[xym]"]);
    expect(blocksIn(into.doc, blockRange(into.selection)!).map((b) => b.node.textContent)).toEqual(["x", "y"]);
    // Between the paragraph and the list: a list of their own.
    const between = state.apply(dropGroup(state.tr, r, at(d, 2)));
    expect(texts(between.doc)).toEqual(["[z]", "a", "[xy]", "[m]"]);
    expect(blocksIn(between.doc, blockRange(between.selection)!).map((b) => b.node.textContent)).toEqual(["x", "y"]);
  });
});

describe("the rectangle drawn from the margin", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** An element, with what the rectangle asks of it. */
  class Box {
    style: Record<string, string> = {};
    classList = { add: () => {}, remove: () => {} };
    scrollTop = 1000;
    scrollHeight = 9000;
    clientHeight = 800;
    asked: ScrollToOptions[] = [];
    constructor(
      readonly parentElement: Box | null,
      private place: () => { left: number; right: number; top: number; bottom: number },
    ) {}
    getBoundingClientRect() {
      const { left, right, top, bottom } = this.place();
      return { left, right, top, bottom, height: bottom - top };
    }
    scrollBy(to: ScrollToOptions) {
      this.asked.push(to);
      this.scrollTop += to.top!;
    }
    contains = () => true;
    setAttribute() {}
    append() {}
    remove() {}
  }

  it("scrolls the page near its lower end, as fast at 60 as at 120 pictures a second, and takes the blocks it reaches", () => {
    const way = (hz: number) => {
      const scroller = new Box(null, () => ({ left: 0, right: 1000, top: 0, bottom: 800 }));
      // Forty blocks of 100 pixels each, the first at the top of what is seen.
      const d = doc(...Array.from({ length: 40 }, (_, i) => p(`${i}`)));
      const top = (pos: number) => 1000 - scroller.scrollTop + 100 * d.resolve(pos).index(0);
      const dom = Object.assign(new Box(scroller, () => ({ left: 100, right: 900, top: top(0), bottom: top(0) + 4000 })), { blur: () => {} });
      const heard: Record<string, (e: object) => void> = {};
      let frame: FrameRequestCallback | null = null;
      vi.stubGlobal("HTMLElement", Box);
      vi.stubGlobal("window", { innerHeight: 800, getSelection: () => null, addEventListener: () => {}, setTimeout: () => 0 });
      vi.stubGlobal("document", {
        scrollingElement: null,
        body: scroller,
        createElement: () => new Box(null, () => ({ left: 0, right: 0, top: 0, bottom: 0 })),
        addEventListener: (name: string, fn: (e: object) => void) => void (heard[name] = fn),
        removeEventListener: () => {},
      });
      vi.stubGlobal("getComputedStyle", (el: Box) => ({ overflowY: el === scroller ? "auto" : "visible", paddingLeft: "50px", paddingRight: "50px" }));
      vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => ((frame = fn), 1));
      vi.stubGlobal("cancelAnimationFrame", () => (frame = null));

      const [plugin] = BlockSelection.config.addProseMirrorPlugins!.call({ editor: { isEditable: true } } as never) as Plugin[];
      const view = {
        dom,
        isDestroyed: false,
        state: EditorState.create({ doc: d, schema }),
        dispatch(tr: Transaction) {
          this.state = this.state.apply(tr);
        },
        nodeDOM: (pos: number) => new Box(null, () => ({ left: 150, right: 850, top: top(pos), bottom: top(pos) + 100 })),
        hasFocus: () => true,
        focus: () => {},
      };
      plugin!.spec.view!(view as never);
      const mouse = (x: number, y: number) => ({ button: 0, target: dom, clientX: x, clientY: y, preventDefault: () => {} });
      heard.mousedown!(mouse(110, 350));
      heard.mousemove!(mouse(300, 790));
      for (let i = 0; i <= hz; i++) {
        const run = frame as FrameRequestCallback | null;
        frame = null;
        run?.((i * 1000) / hz);
      }
      // At once each time: <main> scrolls softly, and would begin another glide with every picture.
      expect(scroller.asked.length).toBeGreaterThan(20);
      expect(new Set(scroller.asked.map((to) => to.behavior))).toEqual(new Set(["instant"]));
      const taken = blocksIn(view.state.doc, blockRange(view.state.selection)!).map((b) => Number(b.node.textContent));
      const scrolled = scroller.scrollTop - 1000;
      expect([taken[0], taken.at(-1)]).toEqual([3, Math.floor((789 + scrolled) / 100)]);
      heard.mouseup!(mouse(300, 790));
      return scrolled;
    };
    const [at60, at120] = [way(60), way(120)];
    expect(at60).toBeGreaterThan(500);
    expect(Math.abs(at60 - at120)).toBeLessThanOrEqual(1);
  });
});

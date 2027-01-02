import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

// Several blocks turned into another kind at once, and the blocks that marked text runs across. The editor is the real one, without a view.

vi.hoisted(() => {
  // The editor's modules and the shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { currentKindOf, turnInto, turnIntoBlocks, type Block, type TurnInto } from "../src/editor/blockActions";
import { BlockRangeSelection, blockRange, blocksIn, textSelectionBlocks } from "../src/editor/blockSelection";
import { baseExtensions } from "../src/editor/extensions";

const p = (text: string, attrs?: object): JSONContent => ({ type: "paragraph", ...(attrs ? { attrs } : {}), content: text ? [{ type: "text", text }] : [] });
const li = (text: string, attrs?: object, ...more: JSONContent[]): JSONContent => ({ type: "listItem", ...(attrs ? { attrs } : {}), content: [p(text), ...more] });
const list = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content });
const ul = (...items: JSONContent[]) => list("bulletList", ...items);
const hr = { type: "horizontalRule" };

let editor: Editor;
const open = (...content: JSONContent[]) =>
  (editor = new Editor({ element: null, content: { type: "doc", content }, extensions: baseExtensions({ collaborative: false, plugins: [] }) }));
afterEach(() => editor.destroy());

/** A block in short: its kind, with its level, color and id where it has them, and its text or what is in it. */
function short(n: JSONContent): string {
  const { level, color, blockId } = n.attrs ?? {};
  const name = `${n.type === "heading" ? `h${level}` : n.type}${color ? `.${color}` : ""}${blockId ? `#${blockId}` : ""}`;
  const inner = n.content ?? [];
  return inner.length ? `${name}(${inner.map((c) => (c.type === "text" ? c.text : short(c))).join(" ")})` : name;
}
/** The blocks of the page; the editor keeps an empty line after a last block that isn't text. */
const page = () => {
  const all = editor.getJSON().content!.map(short);
  return all.at(-1) === "paragraph" ? all.slice(0, -1) : all;
};
/** Where the block with this text in its first line begins: the block of the page, or its `up`-th ancestor from the text. */
function block(text: string, type: string): Block {
  let found: Block | null = null;
  editor.state.doc.descendants((node, pos) => void (node.type.name === type && node.textContent.startsWith(text) && (found = { node, pos })));
  return found!;
}
function turn(from: Block, to: Block, kind: TurnInto) {
  const { doc } = editor.state;
  const sel = BlockRangeSelection.create(doc, from.pos, to.pos + to.node.nodeSize, doc.resolve(from.pos).depth);
  editor.view.dispatch(editor.state.tr.setSelection(sel));
  turnIntoBlocks(editor, blocksIn(doc, blockRange(sel)!), kind);
}
const selected = () => blocksIn(editor.state.doc, blockRange(editor.state.selection)!).map((b) => short(b.node.toJSON() as JSONContent));

describe("several blocks turned into another kind", () => {
  it("are all of that kind, by one change to undo, and still selected", () => {
    open(p("a"), p("b"), p("c"), p("d"));
    let changes = 0;
    editor.on("transaction", ({ transaction }) => void (transaction.docChanged && changes++));
    turn(block("a", "paragraph"), block("c", "paragraph"), "h4");
    expect(page()).toEqual(["h4(a)", "h4(b)", "h4(c)", "paragraph(d)"]);
    expect(selected()).toEqual(["h4(a)", "h4(b)", "h4(c)"]);
    expect(changes).toBe(1);
  });

  it("become one list, whatever they were", () => {
    open(p("a"), { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "b" }] }, ul(li("c"), li("d")), { type: "blockquote", content: [p("e")] }, p("f"));
    turn(block("a", "paragraph"), block("e", "blockquote"), "orderedList");
    expect(page()).toEqual(["orderedList(listItem(paragraph(a)) listItem(paragraph(b)) listItem(paragraph(c)) listItem(paragraph(d)) listItem(paragraph(e)))", "paragraph(f)"]);
    expect(selected()).toHaveLength(5);
  });

  it("join a list that stands right above, and only they are selected", () => {
    open(ul(li("a")), p("b"), p("c"), ul(li("d")));
    turn(block("b", "paragraph"), block("c", "paragraph"), "bulletList");
    expect(page()).toEqual([`bulletList(${["a", "b", "c", "d"].map((t) => `listItem(paragraph(${t}))`).join(" ")})`]);
    expect(selected()).toEqual(["listItem(paragraph(b))", "listItem(paragraph(c))"]);
  });

  it("can be items of a list: to-dos, and text again", () => {
    open(ul(li("a"), li("b"), li("c"), li("d")));
    turn(block("b", "listItem"), block("c", "listItem"), "taskList");
    expect(page()).toEqual(["bulletList(listItem(paragraph(a)))", "taskList(taskItem(paragraph(b)) taskItem(paragraph(c)))", "bulletList(listItem(paragraph(d)))"]);
    expect(selected()).toEqual(["taskItem(paragraph(b))", "taskItem(paragraph(c))"]);
    turn(block("b", "taskItem"), block("c", "taskItem"), "paragraph");
    expect(page()).toEqual(["bulletList(listItem(paragraph(a)))", "paragraph(b)", "paragraph(c)", "bulletList(listItem(paragraph(d)))"]);
    expect(selected()).toEqual(["paragraph(b)", "paragraph(c)"]);
  });

  it("keep each their color and the links to them, the items of a list too", () => {
    open(p("a", { color: "red", blockId: "A" }), ul(li("b", { color: "blue-bg", blockId: "B" }), li("c", { blockId: "C" })), p("d", { blockId: "D" }));
    turn(block("a", "paragraph"), block("d", "paragraph"), "h1");
    expect(page()).toEqual(["h1.red#A(a)", "h1.blue-bg#B(b)", "h1#C(c)", "h1#D(d)"]);
    turn(block("a", "heading"), block("d", "heading"), "taskList");
    expect(page()).toEqual(["taskList(taskItem.red#A(paragraph(a)) taskItem.blue-bg#B(paragraph(b)) taskItem#C(paragraph(c)) taskItem#D(paragraph(d)))"]);
  });

  it("keep them one by one too, below the first item of a list", () => {
    open(ul(li("a"), li("b", { color: "red", blockId: "B" }), li("c")));
    turnInto(editor, block("b", "listItem"), "h2");
    expect(page()).toEqual(["bulletList(listItem(paragraph(a)))", "h2.red#B(b)", "bulletList(listItem(paragraph(c)))"]);
    turnInto(editor, block("b", "heading"), "callout");
    expect(page()[1]).toBe("callout.red#B(paragraph(b))");
  });

  it("keep those of what was within them: items under an item, and the lines of a callout", () => {
    const nested = ul(li("a", { blockId: "A" }, ul(li("b", { blockId: "B", color: "red" }), li("c"))), li("d", { blockId: "D" }));
    open(nested);
    turnInto(editor, block("a", "listItem"), "taskList");
    expect(page()).toEqual(["taskList(taskItem#A(paragraph(a)) taskItem.red#B(paragraph(b)) taskItem(paragraph(c)))", "bulletList(listItem#D(paragraph(d)))"]);
    editor.destroy();
    open(nested, p("e", { blockId: "E" }));
    turn({ node: editor.state.doc.child(0), pos: 0 }, block("e", "paragraph"), "h2");
    expect(page()).toEqual(["h2#A(a)", "h2.red#B(b)", "h2(c)", "h2#D(d)", "h2#E(e)"]);
    editor.destroy();
    open({ type: "callout", attrs: { blockId: "K", color: "red" }, content: [p("a", { blockId: "A" }), p("", { blockId: "B" })] });
    turnInto(editor, block("a", "callout"), "bulletList");
    expect(page()).toEqual(["bulletList(listItem.red#K(paragraph#A(a)) listItem#B(paragraph))"]);
  });

  it("leave what isn't text among them as it is", () => {
    open(hr, p("a"), hr, p("b"), { type: "image", attrs: { src: "/api/files/1" } });
    const { doc } = editor.state;
    const all = blocksIn(doc, { from: 0, to: doc.content.size, depth: 0 });
    expect(all.map((b) => b.node.type.name)).toEqual(["horizontalRule", "paragraph", "horizontalRule", "paragraph", "image"]);
    turnIntoBlocks(editor, all, "blockquote");
    expect(page()).toEqual(["horizontalRule", "blockquote(paragraph(a))", "horizontalRule", "blockquote(paragraph(b))", "image"]);
    expect(selected()).toHaveLength(5);
  });

  it("change only the line that others are indented under", () => {
    open({ type: "nestedBlock", content: [p("a"), p("under a")] }, p("b"));
    const nested = editor.state.doc.child(0);
    turnIntoBlocks(editor, [{ node: nested.firstChild!, pos: 1 }, { node: editor.state.doc.child(1), pos: nested.nodeSize }], "h3");
    expect(page()).toEqual(["nestedBlock(h3(a) paragraph(under a))", "h3(b)"]);
    expect(selected()).toEqual(page());
  });

  it("have a tick in the menu only where they are all the same", () => {
    open(p("a"), p("b"), { type: "codeBlock", content: [{ type: "text", text: "c" }] });
    const [a, b, c] = blocksIn(editor.state.doc, { from: 0, to: 9, depth: 0 });
    expect([currentKindOf([a!, b!]), currentKindOf([a!, c!]), currentKindOf([])]).toEqual(["paragraph", null, null]);
  });
});

describe("text marked across lines", () => {
  /** Marks from before the first of these words to after the second, with so many letters left out at each end. */
  function marked(from: string, to: string, skip = 0, end = to.length) {
    const at = (word: string) => {
      let found = -1;
      editor.state.doc.descendants((n, pos) => void (n.isText && n.text!.includes(word) && (found = pos + n.text!.indexOf(word))));
      return found;
    };
    const sel = textSelectionBlocks(editor.state.doc, TextSelection.create(editor.state.doc, at(from) + skip, at(to) + end));
    return sel && blocksIn(editor.state.doc, blockRange(sel)!).map((b) => short(b.node.toJSON() as JSONContent));
  }

  it("is the blocks it runs across, whole", () => {
    open(p("one"), p("two"), hr, p("three"), p("four"));
    expect(marked("one", "two", 1, 1)).toEqual(["paragraph(one)", "paragraph(two)"]);
    expect(marked("two", "three")).toEqual(["paragraph(two)", "horizontalRule", "paragraph(three)"]);
  });

  it("is not the line whose start is only reached", () => {
    open(p("one"), p("two"), hr, p("three"));
    expect(marked("one", "two", 0, 0)).toBeNull();
    expect(marked("one", "three", 0, 0)).toEqual(["paragraph(one)", "paragraph(two)", "horizontalRule"]);
  });

  it("is none within one block", () => {
    open(p("one two"), ul(li("three", {}, ul(li("four")))));
    expect(marked("one", "two")).toBeNull();
    expect(marked("three", "four")).toBeNull();
  });

  it("is items while it stays in one list, and the whole list beyond it", () => {
    open(ul(li("one"), li("two"), li("three")), p("four"));
    expect(marked("one", "two", 1)).toEqual(["listItem(paragraph(one))", "listItem(paragraph(two))"]);
    expect(marked("three", "four")).toEqual(["bulletList(listItem(paragraph(one)) listItem(paragraph(two)) listItem(paragraph(three)))", "paragraph(four)"]);
  });

  it("is the lines of a column, and nothing across two columns", () => {
    open({ type: "columns", content: [{ type: "column", content: [p("one"), p("two")] }, { type: "column", content: [p("three")] }] });
    expect(marked("one", "two")).toEqual(["paragraph(one)", "paragraph(two)"]);
    expect(marked("two", "three")).toBeNull();
  });
});

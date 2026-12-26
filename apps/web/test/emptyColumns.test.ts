import { describe, expect, it } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { backspaceInColumn, closeEmptiedColumns } from "../src/editor/emptyColumns";

const Columns = TiptapNode.create({ name: "columns", group: "block", content: "column+", isolating: true, defining: true });
const Column = TiptapNode.create({ name: "column", content: "block+", isolating: true, defining: true });
const schema = getSchema([StarterKit, Columns, Column]);
const p = (text = "") => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const cols = (...columns: Node[][]) => schema.node("columns", null, columns.map((blocks) => schema.node("column", null, blocks)));
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** A page in short: the columns in braces, each between bars, an empty line as a dot. */
const short = (node: Node): string => {
  const inside = node.children.map(short);
  if (node.type.name === "columns") return `{${inside.join("|")}}`;
  return node.isTextblock ? node.textContent || "·" : inside.join(" ");
};
const at = (page: Node, text: string) => {
  let found = -1;
  page.descendants((node, pos) => {
    if (node.isTextblock && node.textContent === text) found = pos;
  });
  return found;
};
/** The page after these blocks were dropped at its end. */
function drop(page: Node, texts: string[], how = "drop") {
  const state = EditorState.create({ doc: page, plugins: [closeEmptiedColumns()] });
  const from = at(page, texts[0]!);
  const last = at(page, texts.at(-1)!);
  const to = last + page.nodeAt(last)!.nodeSize;
  const tr = state.tr.insert(page.content.size, page.slice(from, to).content).delete(from, to);
  return state.apply(tr.setMeta("uiEvent", how)).doc;
}

describe("the column that dragged blocks leave empty", () => {
  it("goes, and the others keep their blocks", () => {
    const page = doc(p("top"), cols([p("a")], [p("b")], [p("c"), p("d")]));
    expect(short(drop(page, ["b"]))).toBe("top {a|c d} b");
    expect(short(drop(page, ["c", "d"]))).toBe("top {a|b} c d");
  });

  it("goes beside a single one, whose blocks are not made anew", () => {
    const page = doc(p("top"), cols([p("a"), p("z")], [p("b")]));
    const after = drop(page, ["b"]);
    expect(short(after)).toBe("top {a z} b");
    // The same node: the shared page isn't written there, and nor is anybody who is typing in it.
    expect(after.child(1).child(0)).toBe(page.child(1).child(0));
  });

  it("takes the columns along when it was the last", () => {
    expect(short(drop(doc(p("top"), cols([p("a")])), ["a"]))).toBe("top a");
    expect(short(drop(doc(cols([p("a")]), p("end")), ["a"]))).toBe("end a");
  });

  it("stays when a block is left in it, when it was empty before, or when it wasn't a drag", () => {
    expect(short(drop(doc(cols([p("a"), p("b")], [p("c")])), ["a"]))).toBe("{b|c} a");
    expect(short(drop(doc(cols([p()], [p("b")], [p("c")])), ["c"]))).toBe("{·|b} c");
    expect(short(drop(doc(cols([p("a")], [p("b")])), ["b"], "paste"))).toBe("{a|·} b");
  });

  it("stays when only its text was dragged out: its line is there to write in", () => {
    const page = doc(cols([p("a")], [p("b")]), p("end"));
    const state = EditorState.create({ doc: page, plugins: [closeEmptiedColumns()] });
    const from = at(page, "b") + 1;
    expect(short(state.apply(state.tr.insertText("b", page.content.size - 1).delete(from, from + 1).setMeta("uiEvent", "drop")).doc)).toBe("{a|·} endb");
  });
});

describe("Backspace at the start of a column", () => {
  const press = (page: Node, text: string) => {
    const tr = backspaceInColumn(EditorState.create({ doc: page, selection: TextSelection.create(page, at(page, text) + 1) }));
    return tr && [short(tr.doc), tr.selection.$from.parent.textContent];
  };

  it("removes an empty one, and with a single one left the columns", () => {
    expect(press(doc(cols([p("a")], [p()], [p("c")])), "")).toEqual(["{a|c}", "a"]);
    expect(press(doc(cols([p()], [p("b")], [p("c")])), "")).toEqual(["{b|c}", "b"]);
    expect(press(doc(cols([p("a"), p("z")], [p()])), "")).toEqual(["a z", "a"]);
  });

  it("takes the blocks out of the only column that a drag has left", () => {
    expect(press(doc(p("top"), cols([p("a"), p("z")])), "a")).toEqual(["top a z", "a"]);
    expect(press(doc(p("top"), cols([p()])), "")).toEqual(["top ·", ""]);
  });

  it("is no matter of the columns elsewhere", () => {
    expect(press(doc(cols([p("a")], [p("b")])), "b")).toBeNull();
    expect(press(doc(cols([p("a"), p("z")])), "z")).toBeNull();
    expect(press(doc(p("top")), "top")).toBeNull();
  });
});

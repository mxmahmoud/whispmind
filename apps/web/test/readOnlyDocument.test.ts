import { describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";

// The editor's modules read the page they are loaded in (its site name, its settings): an empty one.
vi.stubGlobal("document", { querySelector: () => null, documentElement: {}, addEventListener: () => {}, createElement: () => ({}) });

const { baseExtensions } = await import("../src/editor/extensions");
const { ReadOnlyDocument } = await import("../src/editor/readOnlyDocument");

// A page's editor, with all that it is made of but its view: what it makes of a change, by itself included.

const text = (type: string) => ({ type, content: [{ type: "text", text: "Ideas" }] });
const cell = { type: "tableCell", content: [text("paragraph")] };
const LAST: Record<string, JSONContent> = {
  heading: { ...text("heading"), attrs: { level: 1 } },
  list: { type: "bulletList", content: [{ type: "listItem", content: [text("paragraph")] }] },
  table: { type: "table", content: [{ type: "tableRow", content: [cell, cell] }] },
  "code block": text("codeBlock"),
};

function open(last: JSONContent, editable: boolean) {
  const editor = new Editor({
    element: null,
    editable,
    content: { type: "doc", content: [last] },
    extensions: [...baseExtensions({ collaborative: true, plugins: [] }), Collaboration.configure({ document: new Y.Doc() }), ReadOnlyDocument],
  });
  let state = EditorState.create({ doc: editor.state.doc, plugins: editor.extensionManager.plugins });
  const blocks = () => state.doc.content.content.map((node) => node.type.name);
  return { blocks, first: blocks()[0]!, change: (make: (tr: Transaction) => Transaction) => void (state = state.apply(make(state.tr))) };
}
const line = (tr: Transaction) => tr.insert(0, tr.doc.type.schema.node("paragraph"));

describe("an editor that takes no input", () => {
  it.each(Object.entries(LAST))("adds no empty line after a last %s, as one that takes input does", (_, last) => {
    const read = open(last, false);
    read.change((tr) => tr.setMeta("anything", true));
    expect(read.blocks()).toEqual([read.first]);

    const written = open(last, true);
    written.change((tr) => tr.setMeta("anything", true));
    expect(written.blocks()).toEqual([written.first, "paragraph"]);
  });

  it("shows what others write, and takes no other change", () => {
    const read = open(LAST.heading!, false);
    read.change((tr) => line(tr).setMeta(ySyncPluginKey, { isChangeOrigin: true }));
    expect(read.blocks()).toEqual(["paragraph", "heading"]);
    read.change(line);
    expect(read.blocks()).toEqual(["paragraph", "heading"]);
  });
});

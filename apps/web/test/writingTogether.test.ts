import { expect, it, vi } from "vitest";
import { Editor, type AnyExtension, type JSONContent } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import { EditorState, TextSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { prosemirrorJSONToYXmlFragment, ySyncPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";

// Two people who write in the same block at the same moment. The caret of each has to go along with what the other writes before it:
// set back to where it was, it gave the letters in reverse order (@tiptap/y-tiptap before 3.3.3). The editors have no view.

vi.hoisted(() => {
  // The editor's modules read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { baseExtensions } from "../src/editor/extensions";

const text = (value: string): JSONContent[] => [{ type: "text", text: value }];
const para = (value: string): JSONContent => ({ type: "paragraph", content: text(value) });
const editorWith = (extensions: AnyExtension[]) => new Editor({ element: null, content: { type: "doc", content: [{ type: "paragraph" }] }, extensions });

/** Somebody's editor on a shared document, with the caret in the block that says "Middle". */
class Person {
  readonly doc = new Y.Doc();
  /** What the others wrote, and hasn't arrived here yet. */
  readonly coming: Uint8Array[] = [];
  state!: EditorState;
  private shown: { update?: (view: EditorView, before: EditorState) => void } = {};

  constructor(readonly name: string, start: Uint8Array, caret: number) {
    Y.applyUpdate(this.doc, start, "network");
    const editor = editorWith([...baseExtensions({ collaborative: true, plugins: [] }), Collaboration.configure({ document: this.doc })]);
    // The toggles' plugin asks the view what is folded.
    const plugins = editor.extensionManager.plugins.filter((p) => !(p as unknown as { key: string }).key.startsWith("detailsSelection"));
    this.state = EditorState.create({ schema: editor.schema, plugins });
    const sync = plugins.find((p) => p.spec.key === ySyncPluginKey) as Plugin;
    this.shown = sync.spec.view!(this as unknown as EditorView);
    this.state.doc.descendants((node, pos) => {
      if (node.isTextblock && node.textContent === "Middle") this.dispatch(this.state.tr.setSelection(TextSelection.create(this.state.doc, pos + 1 + caret)));
    });
  }
  hasFocus() {
    return false;
  }
  dispatch(tr: Transaction) {
    const before = this.state;
    this.state = this.state.apply(tr);
    this.shown.update?.(this as unknown as EditorView, before);
  }
  /** Types a letter, and notes on the block who changed it, as the app does (EditTracking). */
  type(letter: string, now: number) {
    this.dispatch(this.state.tr.insertText(letter));
    const { $from } = this.state.selection;
    const { attrs } = $from.parent;
    if ("editedBy" in attrs && attrs.editedBy !== this.name) this.dispatch(this.state.tr.setNodeMarkup($from.before(), undefined, { ...attrs, editedBy: this.name, editedAt: now }));
  }
  receive() {
    for (const update of this.coming.splice(0)) Y.applyUpdate(this.doc, update, "network");
  }
  sees() {
    return this.state.doc.textBetween(0, this.state.doc.content.size, "|");
  }
}

it.each<[string, JSONContent[]]>([
  ["a paragraph", [para("First"), para("Middle"), para("Last")]],
  ["a heading", [{ type: "heading", attrs: { level: 2 }, content: text("Middle") }]],
  ["a code block", [para("First"), { type: "codeBlock", content: text("Middle") }]],
  ["a list", [{ type: "bulletList", content: [{ type: "listItem", content: [para("Middle")] }] }]],
  ["a to-do list", [{ type: "taskList", content: ["First", "Middle"].map((value) => ({ type: "taskItem", content: [para(value)] })) }]],
  ["a callout", [{ type: "callout", content: [para("Middle")] }]],
  ["a toggle", [{ type: "details", content: [{ type: "detailsSummary", content: text("Title") }, { type: "detailsContent", content: [para("Middle")] }] }]],
  ["a table", [{ type: "table", content: [{ type: "tableRow", content: ["Middle", "Next"].map((value) => ({ type: "tableCell", content: [para(value)] })) }] }]],
])("keeps the letters of two people who write in %s at the same moment in order", (_, content) => {
  const { schema } = editorWith(baseExtensions({ collaborative: true, plugins: [] }));
  const start = new Y.Doc();
  prosemirrorJSONToYXmlFragment(schema, { type: "doc", content }, start.getXmlFragment("default"));

  // Each a letter in turn, which reach the other one at once, or a few at a time.
  for (const every of [1, 2, 3]) {
    const ada = new Person("ada", Y.encodeStateAsUpdate(start), 1);
    const ben = new Person("ben", Y.encodeStateAsUpdate(ada.doc), 4);
    for (const [from, to] of [[ada, ben], [ben, ada]] as const) from.doc.on("update", (update: Uint8Array, origin: unknown) => void (origin !== "network" && to.coming.push(update)));
    for (let i = 0; i < 9; i++) {
      ada.type("123456789"[i]!, 1_000 + 2 * i);
      ben.type("ABCDEFGHJ"[i]!, 1_001 + 2 * i);
      if (i % every === 0) {
        ada.receive();
        ben.receive();
      }
    }
    ada.receive();
    ben.receive();
    expect(ada.sees()).toContain("M123456789iddABCDEFGHJle");
    expect(ben.sees()).toBe(ada.sees());
  }
});

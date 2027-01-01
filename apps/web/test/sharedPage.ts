import { Editor, Extension, Node as TiptapNode, type AnyExtension, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import { EditorState, NodeSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { prosemirrorJSONToYXmlFragment, redo, undo, ySyncPluginKey, yUndoPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { closeEmptiedColumns } from "../src/editor/emptyColumns";
import { dragOf, dropNow } from "../src/editor/sharedDrag";

// A page that two people write in: two editors, each joined to its own copy of it as in the app, without a view.

const Callout = TiptapNode.create({ name: "callout", group: "block", content: "block+" });
const Mention = TiptapNode.create({ name: "mention", group: "inline", inline: true, atom: true, addAttributes: () => ({ id: { default: null } }) });
const Columns = TiptapNode.create({ name: "columns", group: "block", content: "column+", isolating: true, addProseMirrorPlugins: () => [closeEmptiedColumns()] });
const Column = TiptapNode.create({ name: "column", content: "block+", isolating: true });
/** Who changed a block last, as the app notes it on the block (EditTracking). */
const EditedBy = Extension.create({ name: "editedBy", addGlobalAttributes: () => [{ types: ["paragraph"], attributes: { editedBy: { default: null } } }] });

export function open(document: Y.Doc, more: AnyExtension[] = []) {
  const editor = new Editor({
    element: null,
    content: { type: "doc", content: [{ type: "paragraph" }] },
    extensions: [StarterKit.configure({ undoRedo: false, trailingNode: false }), Callout, Mention, Columns, Column, EditedBy, ...more, Collaboration.configure({ document })],
  });
  const plugins = editor.extensionManager.plugins;
  const viewOf = (key: unknown) => (plugins.find((plugin) => plugin.spec.key === key) as Plugin).spec.view!(view as unknown as EditorView);
  let shown: { update?: (view: EditorView, before: EditorState) => void } = {};
  const heard = new Set<(told: { transaction: Transaction }) => void>();
  const view = {
    isDestroyed: false,
    state: EditorState.create({ schema: editor.schema, plugins }),
    hasFocus: () => false,
    dispatch(tr: Transaction) {
      const before = this.state;
      this.state = this.state.apply(tr);
      shown.update?.(this as unknown as EditorView, before);
      for (const hear of heard) hear({ transaction: tr });
    },
  };
  shown = viewOf(ySyncPluginKey);
  viewOf(yUndoPluginKey);
  const short = (node = view.state.doc): string =>
    node.isTextblock ? node.children.map((one) => (one.isText ? one.text : "@")).join("") || "·" : node.type.name === "doc" ? node.children.map(short).join(" ") : `[${node.children.map(short).join(" ")}]`;
  const at = (words: string) => {
    let found = -1;
    view.state.doc.descendants((node, pos) => {
      if (found < 0 && node.isTextblock && node.textContent === words) found = pos;
    });
    if (found < 0) throw new Error(`no "${words}" in ${short()}`);
    return found;
  };
  return {
    view: view as unknown as EditorView,
    /** For what is given the editor itself. */
    on: (_: "transaction", hear: (told: { transaction: Transaction }) => void) => void heard.add(hear),
    off: (_: "transaction", hear: (told: { transaction: Transaction }) => void) => void heard.delete(hear),
    get state() {
      return view.state;
    },
    dispatch: (tr: Transaction) => view.dispatch(tr),
    short: () => short(),
    at,
    write: (after: string, words: string) => view.dispatch(view.state.tr.insertText(words, at(after) + 1 + after.length)),
    remove: (words: string) => view.dispatch(view.state.tr.delete(at(words), at(words) + view.state.doc.nodeAt(at(words))!.nodeSize)),
    /** Takes hold of the block at `pos`, as its handle does. */
    take(pos: number) {
      const node = NodeSelection.create(view.state.doc, pos);
      view.dispatch(view.state.tr.setSelection(node));
      return dragOf(view.state, node)!;
    },
    drop(drag: ReturnType<typeof dragOf>, place: number) {
      const tr = dropNow(view.state, drag!, place);
      if (tr) view.dispatch(tr.setMeta("uiEvent", "drop"));
      return !!tr;
    },
    undo: () => undo(view.state),
    redo: () => redo(view.state),
    end: () => view.state.doc.content.size,
  };
}

/** The page open twice: what one of them writes the other has at once, but for `apart`, where it comes at the end. */
export function two(content: JSONContent[], more: AnyExtension[] = []) {
  const one = new Y.Doc();
  const other = new Y.Doc();
  const first = open(new Y.Doc(), more);
  prosemirrorJSONToYXmlFragment(first.state.schema, { type: "doc", content }, one.getXmlFragment("default"));
  Y.applyUpdate(other, Y.encodeStateAsUpdate(one));
  let joined = true;
  const join = (from: Y.Doc, to: Y.Doc) => from.on("update", (update: Uint8Array, origin: unknown) => void (joined && origin !== "other" && Y.applyUpdate(to, update, "other")));
  join(one, other);
  join(other, one);
  return {
    me: open(one, more),
    them: open(other, more),
    shared: one,
    apart(work: () => void) {
      joined = false;
      work();
      const [mine, theirs] = [Y.encodeStateAsUpdate(one), Y.encodeStateAsUpdate(other)];
      Y.applyUpdate(one, theirs, "other");
      Y.applyUpdate(other, mine, "other");
      joined = true;
    },
  };
}

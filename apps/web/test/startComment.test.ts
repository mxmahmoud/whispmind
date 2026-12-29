import { expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import { AllSelection, EditorState, TextSelection, type Plugin, type Selection, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";

// A comment on a passage. The menu at the selection stands as long as something is selected: it must not lie over the page while
// the comment is written in the panel. The editor has no view.

vi.hoisted(() => {
  // The editor's modules read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import type { DraftAnchor } from "../src/comments/CommentsPanel";
import { selectText } from "../src/editor/blockActions";
import { baseExtensions } from "../src/editor/extensions";
import { startComment } from "../src/editor/PageEditor";

function open(select: (state: EditorState) => Selection, menu?: (editor: Editor) => void) {
  const editor = new Editor({
    element: null,
    content: { type: "doc", content: [{ type: "paragraph" }] },
    extensions: [...baseExtensions({ collaborative: true, plugins: [] }), Collaboration.configure({ document: new Y.Doc() })],
  });
  // The toggles' plugin asks the view what is folded.
  const plugins = editor.extensionManager.plugins.filter((p) => !(p as unknown as { key: string }).key.startsWith("detailsSelection"));
  const page = {
    state: EditorState.create({ schema: editor.schema, plugins }),
    hasFocus: () => false,
    focus: vi.fn(),
    dispatch: (tr: Transaction) => {
      const before = page.state;
      page.state = page.state.apply(tr);
      shown.update?.(page as unknown as EditorView, before);
    },
  };
  let shown: { update?: (view: EditorView, before: EditorState) => void } = {};
  shown = (plugins.find((p) => p.spec.key === ySyncPluginKey) as Plugin).spec.view!(page as unknown as EditorView);
  page.dispatch(page.state.tr.insertText("The fair opens at ten."));
  page.dispatch(page.state.tr.setSelection(select(page.state)));
  const drafts: DraftAnchor[] = [];
  const shownEditor = {
    view: page,
    get state() {
      return page.state;
    },
  } as unknown as Editor;
  menu?.(shownEditor);
  startComment(shownEditor, { onComment: (draft) => void drafts.push(draft) });
  return { quotes: drafts.map((d) => d.quote), selection: page.state.selection, focus: page.focus };
}

it.each<[string, (state: EditorState) => Selection, string]>([
  ["some words", ({ doc }) => TextSelection.create(doc, 5, 9), "fair"],
  ["the whole page", ({ doc }) => new AllSelection(doc), "The fair opens at ten."],
])("takes %s and leaves nothing selected, so that the menu goes", (_, select, quote) => {
  const { quotes, selection } = open(select);
  expect(quotes.map((q) => q.trim())).toEqual([quote]);
  expect(selection.empty).toBe(true);
});

it("takes the whole block from the block's menu, and leaves the focus to the comment's field", async () => {
  const { quotes, selection, focus } = open(
    ({ doc }) => TextSelection.create(doc, 5),
    (editor) => selectText(editor, { node: editor.state.doc.firstChild!, pos: 0 }),
  );
  expect(quotes).toEqual(["The fair opens at ten."]);
  expect(selection.empty).toBe(true);
  // Nor a moment later, when the field has it.
  await new Promise((done) => setTimeout(done, 30));
  expect(focus).not.toHaveBeenCalled();
});

it("is none where nothing is selected", () => {
  expect(open(({ doc }) => TextSelection.create(doc, 5)).quotes).toEqual([]);
});

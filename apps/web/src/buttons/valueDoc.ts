import { baseKeymap, splitBlock } from "@tiptap/pm/commands";
import { history, redo, undo } from "@tiptap/pm/history";
import { keymap } from "@tiptap/pm/keymap";
import { Fragment, Schema, Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { EditorState, Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import { read } from "./values";

/*
 * The document of a field whose values stand as names (ValueField.tsx): lines of text and values, and nothing else. A value keeps
 * its braces as they were written, so that the text comes out as it went in. No page is needed here: everything works on the
 * editor's state alone.
 */

const schemaOf = (lines: "paragraph" | "paragraph+") =>
  new Schema({
    nodes: {
      doc: { content: lines },
      paragraph: {
        content: "inline*",
        // Spaces, and line breaks in a field of one line, stay as they were stored.
        whitespace: "pre",
        parseDOM: [{ tag: "p" }],
        toDOM: () => ["p", 0],
      },
      text: { group: "inline" },
      value: {
        group: "inline",
        inline: true,
        atom: true,
        // The cursor goes past it as past a letter.
        selectable: false,
        attrs: { raw: {} },
        toDOM: (node) => ["span", { "data-value": node.attrs.raw as string }, node.attrs.raw as string],
      },
    },
  });
const ONE_LINE = schemaOf("paragraph");
const LINES = schemaOf("paragraph+");

const inlineOf = (schema: Schema, text: string): ProseMirrorNode[] =>
  read(text).map((part) => ("raw" in part ? schema.nodes.value!.create({ raw: part.raw }) : schema.text(part.text)));
const linesOf = (schema: Schema, text: string) => text.split("\n").map((line) => schema.nodes.paragraph!.create(null, inlineOf(schema, line)));

export const docOf = (text: string, multiline: boolean): ProseMirrorNode => {
  const schema = multiline ? LINES : ONE_LINE;
  return schema.nodes.doc!.create(null, multiline ? linesOf(schema, text) : schema.nodes.paragraph!.create(null, inlineOf(schema, text)));
};

/** The text of a document, or of a part of one, with the values as they are written. */
export function textOf(content: Fragment): string {
  const lines: string[] = [];
  let inline = "";
  content.forEach((node) => {
    if (node.type.name === "paragraph") lines.push(textOf(node.content));
    else inline += node.isText ? node.text! : (node.attrs.raw as string);
  });
  return lines.length ? lines.join("\n") : inline;
}

/** What the plugins ask of the field around the editor. */
export interface FieldHost {
  /** The most characters the text may have. */
  max?: number;
  /** Something that would have gone past them was left out. */
  onFull?: () => void;
  /** Whether the list has something for these words. */
  finds: (words: string) => boolean;
  /** An input method is still at work on a word: nothing may be changed around it. */
  composing?: () => boolean;
}

/** On a change that comes from elsewhere, and isn't to be reported. */
export const OUTSIDE = "valueOutside";
const PASTED = "paste";
const fromHistory = (tr: Transaction) => tr.getMeta("history$") !== undefined;

/** Braces that were closed, by typing or in what was pasted, become a value at once. */
function closedBraces(state: EditorState): Transaction | null {
  const found: { from: number; raw: string }[] = [];
  state.doc.descendants((node, pos) => {
    if (!node.isText || !node.text!.includes("{{")) return;
    let from = pos;
    for (const part of read(node.text!)) {
      if ("raw" in part) found.push({ from, raw: part.raw });
      from += ("raw" in part ? part.raw : part.text).length;
    }
  });
  if (!found.length) return null;
  const tr = state.tr;
  for (const { from, raw } of found.reverse()) tr.replaceWith(from, from + raw.length, state.schema.nodes.value!.create({ raw }));
  return tr;
}

const braces = (host: FieldHost) =>
  new Plugin({
    // Also after a change of nothing, with which the field tells that an input method is done. Not after an undo, which may
    // have brought back the very braces.
    appendTransaction: (trs, _old, state) => (host.composing?.() || trs.some(fromHistory) ? null : closedBraces(state)),
  });

/** Refuses what would make the text longer than it may be: cut off, it could end in the middle of a value. */
const limit = (host: FieldHost) =>
  new Plugin({
    filterTransaction(tr, state) {
      if (host.max === undefined || !tr.docChanged || tr.getMeta(OUTSIDE) || fromHistory(tr)) return true;
      const length = textOf(tr.doc.content).length;
      if (length <= host.max || length <= textOf(state.doc.content).length) return true;
      host.onFull?.();
      return false;
    },
  });

/** What was typed after an "@", up to the cursor; null where it isn't one any more. */
function wordsAt(state: EditorState, at: number): string | null {
  const { empty, $head } = state.selection;
  if (!empty || $head.pos <= at || $head.start() > at) return null;
  const text = state.doc.textBetween(at, $head.pos, "\n", "\uffff");
  return text.startsWith("@") && !/^@\s|\uffff/.test(text) ? text.slice(1) : null;
}

/** Whether a change was an "@" typed at the start, or after a space or a line break. */
function typedAt(tr: Transaction, state: EditorState): boolean {
  if (tr.steps.length !== 1 || tr.getMeta(PASTED) || tr.getMeta(OUTSIDE) || fromHistory(tr)) return false;
  const { slice } = tr.steps[0] as { slice?: Slice };
  const { empty, $head } = state.selection;
  if (slice?.size !== 1 || !empty || !$head.parentOffset) return false;
  const before = $head.parent.textBetween(0, $head.parentOffset, undefined, "\uffff");
  return /(?:^|\s)@$/.test(before);
}

const atKey = new PluginKey<number | null>("valueAt");
const openKey = new PluginKey<number | null>("valueOpen");

/** The "@" that opened the list, while what is typed after it finds something. */
const atList = (host: FieldHost) =>
  new Plugin<number | null>({
    key: atKey,
    state: {
      init: () => null,
      apply(tr, at, _old, state) {
        if (tr.getMeta(atKey) === "close" || tr.getMeta(OUTSIDE)) return null;
        if (at === null) return typedAt(tr, state) && host.finds("") ? state.selection.head - 1 : null;
        const { pos, deleted } = tr.mapping.mapResult(at);
        const words = deleted ? null : wordsAt(state, pos);
        return words !== null && host.finds(words) ? pos : null;
      },
    },
  });

/** The value whose panel is open, by its place. A change of the text closes it. */
const openValue = new Plugin<number | null>({
  key: openKey,
  state: {
    init: () => null,
    apply(tr, open) {
      const asked = tr.getMeta(openKey) as number | "close" | undefined;
      return asked === "close" || (asked === undefined && tr.docChanged) ? null : (asked ?? open);
    },
  },
});

/** The "@…" at the cursor for which the list is open: what is searched, and what a chosen value takes the place of. */
export function atOf(state: EditorState): { words: string; from: number; to: number } | null {
  const from = atKey.getState(state) ?? null;
  const words = from === null ? null : wordsAt(state, from);
  return words === null ? null : { words, from: from!, to: state.selection.head };
}
export const closeAt = (state: EditorState): Transaction => state.tr.setMeta(atKey, "close");

/** The value whose panel is open. */
export function openOf(state: EditorState): { raw: string; from: number; to: number } | null {
  const from = openKey.getState(state) ?? null;
  const node = from === null ? null : state.doc.nodeAt(from);
  return node?.type.name === "value" ? { raw: node.attrs.raw as string, from: from!, to: from! + 1 } : null;
}
/** Opens the panel of the value at a place, or closes it. */
export const setOpen = (state: EditorState, pos: number | null): Transaction => state.tr.setMeta(openKey, pos ?? "close");

/** The place of the one value that is selected, and nothing else with it. */
export function selectedValue(state: EditorState): number | null {
  const { from, to } = state.selection;
  return to === from + 1 && state.doc.nodeAt(from)?.type.name === "value" ? from : null;
}

/**
 * Puts a text in place of the selection, or of a part of the document; the cursor goes behind it. A field of one line takes the
 * line breaks as spaces.
 */
export function insertText(state: EditorState, text: string, range: { from: number; to: number } = state.selection): Transaction {
  const { schema } = state;
  const lines = text.replace(/\r\n?/g, "\n");
  const slice =
    schema === LINES && lines.includes("\n") ? new Slice(Fragment.from(linesOf(schema, lines)), 1, 1) : new Slice(Fragment.from(inlineOf(schema, lines.replace(/\n/g, " "))), 0, 0);
  const tr = state.tr;
  tr.setSelection(TextSelection.create(tr.doc, range.from, range.to));
  return tr.replaceSelection(slice).scrollIntoView();
}
/** The same for what was pasted or dropped, which opens no list. */
export const pasteText = (state: EditorState, text: string, range?: { from: number; to: number }): Transaction => insertText(state, text, range).setMeta(PASTED, true);

/** The whole text anew, as it was changed elsewhere: nothing to undo, nor to report. */
export function replaceAll(state: EditorState, text: string): Transaction {
  const doc = docOf(text, state.schema === LINES);
  return state.tr.replaceWith(0, state.doc.content.size, doc.content).setMeta(OUTSIDE, true).setMeta("addToHistory", false);
}

export function createState(text: string, multiline: boolean, host: FieldHost): EditorState {
  return EditorState.create({
    doc: docOf(text, multiline),
    plugins: [
      atList(host),
      openValue,
      braces(host),
      limit(host),
      history(),
      // Enter makes a new line, or nothing where there is one only: never what else the usual keys do with it.
      keymap({ "Mod-z": undo, "Mod-Shift-z": redo, "Mod-y": redo, Enter: multiline ? splitBlock : () => true, "Shift-Enter": multiline ? splitBlock : () => true }),
      keymap(baseKeymap),
    ],
  });
}

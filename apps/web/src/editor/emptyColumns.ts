import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";

/** Nothing is in it but one empty line. */
const isEmptyColumn = (column: Node) => column.childCount === 1 && column.firstChild!.type.name === "paragraph" && column.firstChild!.content.size === 0;

/** Where the columns start (`at`) whose blocks were all taken out between two states of a page, in its later one. The last one first. */
export function emptiedColumns(before: Node, after: Node, mapping: Mapping): number[] {
  const found: number[] = [];
  before.descendants((node, pos) => {
    if (node.type.name !== "column") return !node.isTextblock;
    const column = mapping.mapResult(pos, 1);
    // Its first block went as a whole. One whose text alone was dragged out stays, as an empty line to write in.
    if (column.deleted || !mapping.mapResult(pos + 1, 1).deleted) return true;
    const now = after.nodeAt(column.pos);
    if (now?.type.name === "column" && isEmptyColumn(now) && !isEmptyColumn(node)) found.push(column.pos);
    return true;
  });
  return found.sort((a, b) => b - a);
}

/**
 * The column that dragged blocks leave empty goes, and the columns with their last one. The others keep their blocks as they are: also
 * a single one that is left, over the whole width. Taking its blocks out of it would make them anew in the shared page, and the words that
 * somebody else is writing there at that moment would be lost.
 */
export const closeEmptiedColumns = () =>
  new Plugin({
    key: new PluginKey("closeEmptiedColumns"),
    appendTransaction(transactions, before, after) {
      if (!transactions.some((tr) => tr.docChanged && tr.getMeta("uiEvent") === "drop")) return null;
      const mapping = new Mapping();
      for (const tr of transactions) mapping.appendMapping(tr.mapping);
      const tr = after.tr;
      for (const at of emptiedColumns(before.doc, after.doc, mapping)) {
        const $column = tr.doc.resolve(at);
        const [from, to] = $column.parent.childCount > 1 ? [at, at + $column.nodeAfter!.nodeSize] : [$column.before(), $column.after()];
        tr.delete(from, to);
      }
      return tr.docChanged ? tr : null;
    },
  });

/**
 * Backspace at the start of a column. An empty one goes; with a single one left, its blocks take the place of the columns, and
 * so do those of a column that already is the only one. Null when the key has nothing to do with columns there.
 */
export function backspaceInColumn(state: EditorState): Transaction | null {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.depth < 3) return null;
  const column = $from.node(-1);
  if (column.type.name !== "column" || $from.index(-1) !== 0) return null;
  const columns = $from.node(-2);
  if (columns.childCount > 1 && !isEmptyColumn(column)) return null;
  const index = $from.index(-2);
  const tr = state.tr;
  if (columns.childCount <= 2) {
    const start = $from.before(-2);
    const rest = columns.childCount === 1 ? column : columns.child(1 - index);
    tr.replaceWith(start, start + columns.nodeSize, rest.content);
    return tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)));
  }
  const from = $from.before(-1);
  tr.delete(from, from + column.nodeSize);
  // The cursor goes to the end of the previous column, or the start of the next one.
  return tr.setSelection(TextSelection.near(tr.doc.resolve(index > 0 ? from - 1 : from + 1), index > 0 ? -1 : 1));
}

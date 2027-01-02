import type { Editor, JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { t } from "@whispmind/shared";
import { pickedView } from "../database/hooks";
import { api } from "../lib/api";
import { askConfirm, showAlert } from "../lib/confirm";
import { focusIsLost } from "../lib/dialogFocus";

// A database block that becomes a simple table: the text of its rows, which the server writes, in the place of the block.

interface Shown {
  title: string;
  cells: string[][];
  /** The database is this page's own and goes with the block. */
  own: boolean;
  /** It shows something of other databases. */
  others: boolean;
}

/** The table that holds these lines, the first of them as its header. */
export function simpleTableJson(cells: string[][]): JSONContent {
  const paragraph = (text: string): JSONContent => ({
    type: "paragraph",
    content: text.split(/\r?\n/).flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]),
  });
  return { type: "table", content: cells.map((line, i) => ({ type: "tableRow", content: line.map((text) => ({ type: i ? "tableCell" : "tableHeader", content: [paragraph(text)] })) })) };
}

/** Where the block stands now: the page may have changed while the question was open. Of several that show the same, the nearest. */
export function findDatabaseBlock(doc: Node, { node, pos }: { node: Node; pos: number }): number | null {
  const same = (other: Node) => other.type === node.type && ["pageId", "linked", "linkId"].every((name) => (other.attrs[name] ?? null) === (node.attrs[name] ?? null));
  let found: number | null = null;
  doc.descendants((other, at) => {
    if (same(other) && (found === null || Math.abs(at - pos) < Math.abs(found - pos))) found = at;
  });
  return found;
}

/** Asks, and puts the table in the place of the block. `pageId`: the page that is edited. */
export async function turnIntoSimpleTable(editor: Editor, pageId: string, block: { node: Node; pos: number }): Promise<void> {
  const { pageId: databaseId, linked, linkId } = block.node.attrs as { pageId: string; linked?: boolean; linkId?: string | null };
  const link = linked && linkId ? linkId : undefined;
  const path = `/databases/${databaseId}/simple-table`;
  const asked = { page: pageId, ...(link ? { block: link } : {}), view: pickedView(databaseId, link) ?? "", tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
  const { title, own, others } = await api<Shown>(`${path}?${new URLSearchParams(asked)}`);
  const name = title.trim() || t("common.untitled");
  const question = own ? [t("block.simpleTableOwn", { title: name }), ...(others ? [t("block.simpleTableOthers")] : [])].join(" ") : t("block.simpleTableKeep", { title: name });
  // The menu is gone: in the page, which gets the focus back from the question, so that Undo is a press away.
  if (!editor.isDestroyed && focusIsLost()) editor.view.focus();
  if (!(await askConfirm(question, { danger: own }))) return;
  if (editor.isDestroyed || findDatabaseBlock(editor.state.doc, block) === null) return;
  // Read once more: somebody may have changed a row while the question was open.
  const now = await api<Shown>(path, { method: "POST", body: asked });
  const pos = editor.isDestroyed ? null : findDatabaseBlock(editor.state.doc, block);
  if (pos === null) return;
  const { doc, tr, schema } = editor.state;
  editor.view.dispatch(tr.replaceWith(pos, pos + doc.nodeAt(pos)!.nodeSize, schema.nodeFromJSON(simpleTableJson(now.cells))).scrollIntoView());
  if (!own || !now.own) return;
  try {
    await api(`/pages/${databaseId}`, { method: "DELETE" });
  } catch (err) {
    void showAlert(t("block.simpleTableStays", { title: name, error: err instanceof Error ? err.message : String(err) }));
  }
}

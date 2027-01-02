import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { foldText, t, type PageSummary } from "@whispmind/shared";
import { Modal } from "../components/ui";
import { dirFor } from "../lib/direction";
import { focusIsLost } from "../lib/dialogFocus";
import { forInputMethod } from "../lib/focus";
import { PageGlyph } from "../lib/icons";
import { pageTitle } from "../lib/tree";
import { blocksToMove, linksTo, moveBlocksTo } from "./moveToPage";
import { followBlocks } from "./sharedDrag";

/** Where blocks between `from` and `to` are after a change of a page that nobody else writes in. Null once they are gone. */
function followed({ from, to }: { from: number; to: number }, { mapping }: Transaction) {
  const [start, end] = [mapping.mapResult(from, 1), mapping.mapResult(to, -1)];
  return (start.deleted && end.deleted) || end.pos <= start.pos ? null : { from: start.pos, to: end.pos };
}

/**
 * "Move to…" in the menu of one block or several: a page of the same space is chosen, and they go to its end, as when they are dropped on
 * a link to it. Whether the person may write there is for the server to say.
 */
export function MoveBlocksDialog({ editor, pageId, pages, range, onClose }: { editor: Editor; pageId: string; pages: PageSummary[]; range: { from: number; to: number }; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const where = useRef(range);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const find = followBlocks(editor.state, where.current);
    const follow = ({ transaction }: { transaction: Transaction }) => {
      if (!transaction.docChanged) return;
      const now = find ? find(editor.state) : followed(where.current, transaction);
      if (now) where.current = now;
      else close.current();
    };
    editor.on("transaction", follow);
    return () => {
      editor.off("transaction", follow);
    };
  }, [editor]);

  const [moved] = useState(() => blocksToMove(editor.state.doc, range.from, range.to) ?? []);
  const q = foldText(query.trim());
  const choices = pages.filter((p) => p.kind === "page" && p.id !== pageId && foldText(pageTitle(p.title)).includes(q) && !linksTo(moved, p.id)).slice(0, 50);

  const move = (target: string) => {
    onClose();
    const { from, to } = where.current;
    // As they are by now.
    const nodes = blocksToMove(editor.state.doc, from, to);
    const { view } = editor;
    if (nodes && !linksTo(nodes, target))
      void moveBlocksTo(view, { target, from, to, nodes }, pageId).then(() => {
        // The blocks are gone, and the menu with them: in the page again, so that Undo is a press away.
        if (!view.isDestroyed && focusIsLost()) view.focus();
      });
  };

  return (
    <Modal title={t("page.moveTo")} onClose={onClose}>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.repeat || forInputMethod(e.nativeEvent) || !choices[0]) return;
          e.preventDefault();
          move(choices[0].id);
        }}
        placeholder={t("page.moveSearch")}
        aria-label={t("page.moveSearch")}
        className="mb-2 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900"
      />
      <div className="max-h-72 overflow-y-auto" data-move-blocks>
        {choices.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => move(p.id)}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-neutral-100 touch:min-h-11 dark:hover:bg-neutral-800"
          >
            <span className="w-4 shrink-0 text-center">
              <PageGlyph icon={p.icon} kind={p.kind} />
            </span>
            <span dir={dirFor(pageTitle(p.title))} className="truncate">{pageTitle(p.title)}</span>
          </button>
        ))}
        {choices.length === 0 && <p className="px-2 py-1.5 text-sm text-neutral-500">{t("page.moveNone")}</p>}
      </div>
    </Modal>
  );
}

import { Extension } from "@tiptap/core";
import { Fragment, type Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { t } from "@whispmind/shared";
import { api } from "../lib/api";
import { blockSelectionKey } from "./blockSelection";
import { draggedRange, followBlocks } from "./sharedDrag";
import { showAlert } from "../lib/confirm";

/**
 * Blocks dragged by their handle (one, or all the selected ones) and dropped on a link to a page: they move to the end
 * of that page, and leave this one, without leaving it. The link lights up while they're over it.
 *
 * The blocks are sent to the page first; they leave this one once it has them (faded meanwhile), and stay if it can't
 * take them (no right to edit it, locked, a database): the server checks that as for any addition to a page. When they
 * can't leave this one then (the page was left meanwhile, or they were deleted or changed here), a message says so.
 */

/** The blocks being moved: where they are on the page (followed through the edits made meanwhile). */
interface PluginState {
  moving: { from: number; to: number } | null;
}

export const moveToPageKey = new PluginKey<PluginState>("moveToPage");

/** The class of the link the blocks are over, and of the page while they are (it hides the line where they'd land). */
const TARGET = "nt-drop-target";
const OVER_LINK = "nt-dragging-over-link";
const DONE = "nt-drop-done";

/** What a page id looks like (as in the page addresses links are read from): anything else is not a page to send to. */
const PAGE_ID = /^[A-Za-z0-9_-]+$/;

/** The page a link leads to, when it can take blocks from `pageId` (the page being edited). */
export function targetPage(link: { dataset: DOMStringMap } | null, pageId: string): string | null {
  const target = link?.dataset.pageLink;
  return target && target !== pageId && PAGE_ID.test(target) ? target : null;
}

/**
 * The blocks between `from` and `to` as they can stand at the top of a page: items of a list in a list like theirs, a
 * column in columns. Null when there are none.
 */
export function blocksToMove(doc: Node, from: number, to: number): Node[] | null {
  if (to <= from) return null;
  const $from = doc.resolve(from);
  let content = doc.slice(from, to).content;
  if (!content.childCount) return null;
  for (let depth = $from.depth; depth > 0 && !doc.type.validContent(content); depth--) {
    content = Fragment.from($from.node(depth).copy(content));
  }
  if (!doc.type.validContent(content)) return null;
  const nodes: Node[] = [];
  content.forEach((n) => nodes.push(n));
  return nodes;
}

/** Whether the blocks hold a link to the page (a line dropped on its own link). */
export function linksTo(nodes: Node[], pageId: string): boolean {
  let found = false;
  for (const n of nodes) {
    n.descendants((child) => {
      if (child.type.name === "pageLink" && child.attrs.pageId === pageId) found = true;
      return !found;
    });
  }
  return found;
}

/** Removes the moved blocks from the page; a list left empty goes with them. */
export function removeMoved(state: EditorState, range: { from: number; to: number }) {
  const tr = state.tr.deleteRange(range.from, range.to).setMeta(moveToPageKey, { moving: null });
  return tr.setMeta("uiEvent", "drop");
}

type Range = { from: number; to: number };

/**
 * Takes the moved blocks off the page, once the other page has them. False when they can't be: the page was left
 * meanwhile, or the blocks were deleted since, or aren't what was `sent`: what was written in them would be lost. `find`: where they
 * are by now, where others write in the page too.
 */
export function takeOffMoved(view: Pick<EditorView, "isDestroyed" | "state" | "dispatch">, sent?: Fragment, find?: (now: EditorState) => Range | null): boolean {
  if (view.isDestroyed) return false;
  const { state } = view;
  const range = find ? find(state) : moveToPageKey.getState(state)?.moving;
  const same = range && (!sent || state.doc.slice(range.from, range.to).content.eq(sent));
  view.dispatch(same ? removeMoved(state, range) : notMoving(state));
  return !!same;
}

/** Nothing is on its way any more. */
const notMoving = (state: EditorState) => state.tr.setMeta(moveToPageKey, { moving: null }).setMeta("addToHistory", false);

/** The link to a page under the pointer, in this editor. */
function linkAt(view: EditorView, target: EventTarget | null): HTMLElement | null {
  const el = target instanceof Element ? target.closest<HTMLElement>("a[data-page-link]") : null;
  return el && view.dom.contains(el) && el.dataset.pageLink ? el : null;
}

/**
 * Sends the blocks to the page, then takes them off this one (faded meanwhile); they stay if it can't take them. Links to them follow, and
 * linked databases keep their views: for that the server is told where they come from. Says whether they left.
 */
export function moveBlocksTo(view: EditorView, drag: { target: string; from: number; to: number; nodes: Node[] }, sourcePageId: string): Promise<boolean> {
  // One move at a time: the first would lose its place.
  if (moveToPageKey.getState(view.state)?.moving) return Promise.resolve(false);
  const content = drag.nodes.map((n) => n.toJSON());
  const sent = view.state.doc.slice(drag.from, drag.to).content;
  const find = followBlocks(view.state, drag);
  const tr = view.state.tr
    .setMeta(moveToPageKey, { moving: { from: drag.from, to: drag.to } })
    .setMeta(blockSelectionKey, { drag: null })
    .setMeta("addToHistory", false);
  // Nothing selected any more.
  tr.setSelection(TextSelection.near(tr.doc.resolve(drag.from), -1));
  view.dispatch(tr);
  return api(`/pages/${encodeURIComponent(drag.target)}/content`, { method: "POST", body: { content: { type: "doc", content }, beforeBlankLine: true, movedFrom: sourcePageId } })
    .then(() => {
      const left = takeOffMoved(view, sent, find);
      // They are on both pages.
      if (!left) void showAlert(t("block.moveToPageKept"));
      return left;
    })
    .catch((err: Error) => {
      if (!view.isDestroyed) view.dispatch(notMoving(view.state));
      void showAlert(`${t("block.moveToPageFailed")} ${err.message}`);
      return false;
    });
}

export const MoveToPage = Extension.create<{ pageId: string | null }>({
  name: "moveToPage",
  // Ahead of the drop line and of the moves within the page.
  priority: 1000,
  addOptions() {
    return { pageId: null };
  },

  addProseMirrorPlugins() {
    const pageId = this.options.pageId;
    if (!pageId) return [];
    let over: HTMLElement | null = null;
    const highlight = (link: HTMLElement | null) => {
      if (link === over) return;
      over?.classList.remove(TARGET);
      over = link;
      link?.classList.add(TARGET);
      document.body.classList.toggle(OVER_LINK, !!link);
    };
    /** The blocks being dragged by their handle, when they can go to the page the link leads to. */
    const dragged = (view: EditorView, link: HTMLElement | null) => {
      const target = targetPage(link, pageId);
      if (!target || !view.editable || !view.dragging?.move) return null;
      if (moveToPageKey.getState(view.state)?.moving) return null;
      // As they are now: somebody else may have changed the page since the drag began, or deleted them.
      const range = draggedRange(view);
      if (range === null) return null;
      const { from, to } = range ?? view.state.selection;
      const nodes = blocksToMove(view.state.doc, from, to);
      if (!nodes || linksTo(nodes, target)) return null;
      return { target, from, to, nodes };
    };

    return [
      new Plugin<PluginState>({
        key: moveToPageKey,
        state: {
          init: () => ({ moving: null }),
          apply(tr, value) {
            const meta = tr.getMeta(moveToPageKey) as PluginState | undefined;
            let moving = meta ? meta.moving : value.moving;
            if (moving && tr.docChanged) {
              const from = tr.mapping.mapResult(moving.from, 1);
              const to = tr.mapping.mapResult(moving.to, -1);
              moving = from.deleted && to.deleted ? null : to.pos <= from.pos ? null : { from: from.pos, to: to.pos };
            }
            return moving === value.moving ? value : { moving };
          },
        },
        props: {
          decorations(state) {
            const moving = moveToPageKey.getState(state)?.moving;
            if (!moving) return null;
            const decos: Decoration[] = [];
            state.doc.nodesBetween(moving.from, moving.to, (node, pos) => {
              if (pos < moving.from || pos + node.nodeSize > moving.to) return true;
              decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "nt-block-moving" }));
              return false;
            });
            return DecorationSet.create(state.doc, decos);
          },
          handleDOMEvents: {
            // Here rather than in handleDrop: the editor's own drop would forget what is dragged first.
            drop(view, event) {
              const link = linkAt(view, event.target);
              highlight(null);
              const drag = dragged(view, link);
              if (!drag || !link) return false;
              event.preventDefault();
              view.dragging = null;
              void moveBlocksTo(view, drag, pageId).then((left) => {
                // The link shows it took them.
                if (!left || !link.isConnected) return;
                link.classList.add(DONE);
                window.setTimeout(() => link.classList.remove(DONE), 900);
              });
              return true;
            },
          },
        },
        view(view) {
          // On the page's own element: a link draws itself (a node view), and the editor doesn't see what's dragged over it.
          // The pointer left the page (no "dragover" since): the link goes back as it was.
          let leaving = 0;
          const onDragOver = (event: DragEvent) => {
            window.clearTimeout(leaving);
            const link = linkAt(view, event.target);
            if (!link || !dragged(view, link)) return highlight(null);
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
            highlight(link);
          };
          // Leaving the link (or the page from it) is often told with no relatedTarget: only a pause in "dragover" says
          // the pointer is gone. Leaving any other element is entering the next one, which says where it is.
          const onDragLeave = (event: DragEvent) => {
            if (!over || !(event.target instanceof globalThis.Node) || !over.contains(event.target)) return;
            window.clearTimeout(leaving);
            leaving = window.setTimeout(() => highlight(null), 120);
          };
          const onDragEnd = () => highlight(null);
          view.dom.addEventListener("dragenter", onDragOver, true);
          view.dom.addEventListener("dragover", onDragOver, true);
          view.dom.addEventListener("dragleave", onDragLeave, true);
          document.addEventListener("dragend", onDragEnd);
          return {
            destroy() {
              view.dom.removeEventListener("dragenter", onDragOver, true);
              view.dom.removeEventListener("dragover", onDragOver, true);
              view.dom.removeEventListener("dragleave", onDragLeave, true);
              document.removeEventListener("dragend", onDragEnd);
              window.clearTimeout(leaving);
              highlight(null);
            },
          };
        },
      }),
    ];
  },
});

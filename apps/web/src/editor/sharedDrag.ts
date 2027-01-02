import { Extension } from "@tiptap/core";
import { NodeRangeSelection } from "@tiptap/extension-node-range";
import { Slice, type Node } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { dropPoint } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";
import { ySyncPluginKey } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { blocksIn, dropGroup } from "./blockSelection";

/*
 * What is dragged, when somebody else changes it before it is dropped. The editor puts down what it took up: the words written there
 * since were lost, and where the block was deleted meanwhile, the one after it went in its place. So a dragged block is known by its
 * place in the shared page, looked up again at the drop, and moved as it is then.
 */

type Elements = Y.XmlElement[];
interface Drag {
  /** The page as the drag began. */
  doc: Node;
  /** The dragged blocks; null for a passage of text, which is the selection. */
  elements: Elements | null;
  /** What stood beside them and isn't dragged. */
  beside: Node[];
}

const contentOf = (state: EditorState) => (ySyncPluginKey.getState(state) as { type?: Y.XmlFragment } | undefined)?.type ?? null;
/** The blocks and the like in one: its texts are divided otherwise in the shared page than in the editor. */
const elementsIn = (parent: Y.XmlFragment) => parent.toArray().filter((child) => child instanceof Y.XmlElement);

/** The shared element of the node at a position, or null when there is none. */
export function elementAt(content: Y.XmlFragment, doc: Node, pos: number): Y.XmlElement | null {
  const $pos = doc.resolve(pos);
  let element: Y.XmlFragment = content;
  for (let depth = 0; depth <= $pos.depth; depth++) {
    const parent = $pos.node(depth);
    let nth = 0;
    for (let i = 0; i < $pos.index(depth); i++) if (!parent.child(i).isText) nth++;
    const next = elementsIn(element)[nth];
    if (!next) return null;
    element = next;
  }
  return element instanceof Y.XmlElement && element.nodeName === $pos.nodeAfter?.type.name ? element : null;
}

/** Where the node of a shared element is now, or null once it was deleted. */
export function positionOf(content: Y.XmlFragment, doc: Node, element: Y.XmlElement): number | null {
  const path: number[] = [];
  for (let at: Y.XmlFragment = element; at !== content; at = at.parent as Y.XmlFragment) {
    const nth = at.parent instanceof Y.XmlFragment ? elementsIn(at.parent).indexOf(at as Y.XmlElement) : -1;
    if (nth < 0) return null;
    path.unshift(nth);
  }
  let node = doc;
  let pos = -1;
  for (let nth of path) {
    pos++;
    let i = 0;
    for (; i < node.childCount && (node.child(i).isText || nth-- > 0); i++) pos += node.child(i).nodeSize;
    if (i === node.childCount) return null;
    node = node.child(i);
  }
  return node.type.name === element.nodeName ? pos : null;
}

/** Where the dragged blocks are now, from the first to the last; null when they are all gone. */
function rangeOf(state: EditorState, elements: Elements, beside: Node[]): { from: number; to: number } | null {
  const content = contentOf(state);
  // Of two pictures side by side, the first deleted: the library may write that the first is now as the second, and take that one out.
  const isOther = (pos: number) => {
    const node = state.doc.nodeAt(pos)!;
    return node.isLeaf && beside.some((other) => other.eq(node));
  };
  const at = content ? elements.map((element) => positionOf(content, state.doc, element)).filter((pos): pos is number => pos !== null && !isOther(pos)) : [];
  if (!at.length) return null;
  const last = Math.max(...at);
  return { from: Math.min(...at), to: last + state.doc.nodeAt(last)!.nodeSize };
}

const drags = new WeakMap<EditorView, Drag>();

/** Where the blocks dragged in this editor are now. Null when somebody deleted them meanwhile, undefined when it knows of none. */
export function draggedRange(view: EditorView): { from: number; to: number } | null | undefined {
  const drag = drags.get(view);
  return drag?.elements ? rangeOf(view.state, drag.elements, drag.beside) : undefined;
}

/** The blocks that begin at these places, by what is known of them in the shared page; null when one of them isn't known there. */
function heldAt(state: EditorState, starts: number[]): { elements: Elements; beside: Node[] } | null {
  const { doc } = state;
  const content = contentOf(state);
  const elements = content ? starts.map((pos) => elementAt(content, doc, pos)).filter((element) => element !== null) : [];
  const held = starts.map((pos) => doc.nodeAt(pos)!);
  const beside = starts.length ? doc.resolve(starts[0]!).parent.children.filter((node) => !held.some((other) => other.eq(node))) : [];
  return elements.length === starts.length ? { elements, beside } : null;
}

/**
 * Says where the blocks between `from` and `to` are in a later state of this editor, null once they are gone. What somebody else writes
 * comes as a new list or column around them, in which no place can be followed. Undefined where the page isn't shared.
 */
export function followBlocks(state: EditorState, { from, to }: { from: number; to: number }): ((now: EditorState) => { from: number; to: number } | null) | undefined {
  const held = contentOf(state) && heldAt(state, blocksIn(state.doc, { from, to, depth: state.doc.resolve(from).depth }).map(({ pos }) => pos));
  return held?.elements.length ? (now) => rangeOf(now, held.elements, held.beside) : undefined;
}

/** What the drag that just began takes with it. `node`: the block or the like, unless it was selected before: then it is the selection. */
export function dragOf(state: EditorState, node: NodeSelection | undefined): Drag | null {
  const { doc, selection } = state;
  const one = node ?? (selection instanceof NodeSelection ? selection : null);
  const starts = one ? [one.from] : selection instanceof NodeRangeSelection ? selection.ranges.map((range) => range.$from.pos) : null;
  if (!starts) return { doc, elements: null, beside: [] };
  const held = heldAt(state, starts);
  return held && { doc, ...held };
}

/** Moves what is dragged, as it is now, to a place in the page. Null when nothing moves: it is gone, or dropped onto itself. */
export function dropNow(state: EditorState, { elements, beside }: Drag, place: number) {
  const { doc, selection } = state;
  const range = elements ? rangeOf(state, elements, beside) : selection.empty ? null : { from: selection.from, to: selection.to };
  if (!range) return null;
  const { from, to } = range;
  const slice = elements ? new Slice(doc.slice(from, to).content, 0, 0) : selection.content();
  const target = dropPoint(doc, place, slice) ?? place;
  if (target >= from && target <= to) return null;
  const tr = state.tr;
  if (elements && elements.length > 1) return dropGroup(tr, range, target);
  if (!elements) {
    tr.deleteSelection();
    const at = tr.mapping.map(target);
    tr.replaceRange(at, at, slice);
    return tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(target)), -1));
  }
  const node = doc.nodeAt(from)!;
  NodeSelection.create(doc, from).replace(tr);
  const at = tr.mapping.map(target);
  tr.replaceRangeWith(at, at, node);
  const moved = tr.doc.resolve(at).nodeAfter;
  return tr.setSelection(moved?.sameMarkup(node) && NodeSelection.isSelectable(moved) ? NodeSelection.create(tr.doc, at) : TextSelection.near(tr.doc.resolve(tr.mapping.map(target)), -1));
}

export const SharedDrag = Extension.create({
  name: "sharedDrag",
  // After the drag of several blocks (blockSelection.ts), which says first what it takes.
  priority: 900,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("sharedDrag"),
        props: {
          handleDrop(view, event, _slice, moved) {
            const drag = drags.get(view);
            // Nothing changed meanwhile: the editor's own way.
            if (!moved || !drag || drag.doc === view.state.doc) return false;
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            const tr = at && dropNow(view.state, drag, at.pos);
            if (tr) {
              view.focus();
              view.dispatch(tr.setMeta("uiEvent", "drop"));
            }
            return true;
          },
        },
        view(view) {
          // On the window: once the editor and the handle of a block have said what is dragged.
          const onDragStart = () => {
            const dragging = view.dragging as { move: boolean; node?: NodeSelection } | null;
            const drag = dragging && view.editable ? dragOf(view.state, dragging.node) : null;
            if (drag) drags.set(view, drag);
            else drags.delete(view);
          };
          const onDragEnd = () => void drags.delete(view);
          window.addEventListener("dragstart", onDragStart);
          document.addEventListener("dragend", onDragEnd);
          return {
            destroy() {
              onDragEnd();
              window.removeEventListener("dragstart", onDragStart);
              document.removeEventListener("dragend", onDragEnd);
            },
          };
        },
      }),
    ];
  },
});

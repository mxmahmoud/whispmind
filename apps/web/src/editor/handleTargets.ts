import { Extension } from "@tiptap/core";
import type { DragHandleRule, NestedOptions } from "@tiptap/extension-drag-handle";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { Block } from "./blockActions";
import { inlineSign, isRtl } from "../lib/direction";

interface HandleTargetsStorage {
  /** The block whose handle is shown, kept by BlockHandle. */
  shown: { current: Block | null } | null;
}
declare module "@tiptap/core" {
  interface Storage {
    handleTargets: HandleTargetsStorage;
  }
}

/**
 * The block handle finds the block under the pointer with ProseMirror's posAtCoords, which misses a block drawn by
 * its own view (drawing, widget, database…) inside a list item: below the block's middle it gives the position after
 * it, and from the margin, where the handle sits, the list item wins. So the handle jumped to the to-do around it.
 *
 * When the pointer is over such a block, or in the margin on its left, the handle is told the pointer is near the
 * block's top-left corner, where it finds the block.
 *
 * "Left" here is the side the handles stand on: that where a line of the interface starts, so the right one in Arabic, whatever the
 * direction of the block itself.
 *
 * The same goes for text in a column: near its top or left edge, and in the gap between the columns where its
 * handle sits, the handle used to jump to the whole columns block.
 *
 * And for a block in a callout: left of its text, over the callout's emoji and in the margin where its handle sits,
 * the handle went to the whole callout. (Its first line is the callout itself: wholeBlocks below.)
 *
 * And once a handle is shown, it stays while the pointer goes to it (onTheWay).
 *
 * It also places the handle again when the page scrolls.
 */
export const HandleTargets = Extension.create<object, HandleTargetsStorage>({
  name: "handleTargets",
  // Before the block handle's own plugin.
  priority: 1000,
  addStorage() {
    return { shown: null };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    /** Where the pointer last was over the page. */
    let pointer: { x: number; y: number } | null = null;
    return [
      new Plugin({
        key: new PluginKey("handleTargets"),
        view(view) {
          // The handle is placed when the pointer moves, and doesn't follow the page when it scrolls: it stayed where
          // it was, beside another block. On scroll it is hidden, then placed again by the block under the pointer.
          let frame = 0;
          let dragging = false;
          let pressed = false;
          const onScroll = () => {
            if (dragging || frame || !pointer || !view.editable) return;
            frame = requestAnimationFrame(() => {
              frame = 0;
              if (view.isDestroyed || !pointer) return;
              view.dispatch(view.state.tr.setMeta("hideDragHandle", true).setMeta("addToHistory", false));
              const r = view.dom.getBoundingClientRect();
              // Not while text is selected with the mouse: a movement without a button would end that.
              if (!pressed && pointer.y >= r.top && pointer.y <= r.bottom)
                view.dom.dispatchEvent(new MouseEvent("mousemove", { clientX: pointer.x, clientY: pointer.y, bubbles: true }));
            });
          };
          const onDrag = (e: DragEvent) => (dragging = e.type === "dragstart");
          const onPress = (e: Event) => (pressed = e.type === "mousedown");
          // What is dragged isn't let go by a mouseup.
          const presses = ["mousedown", "mouseup", "dragend"];
          const onLeave = () => (pointer = null);
          document.addEventListener("scroll", onScroll, { capture: true, passive: true });
          document.addEventListener("dragstart", onDrag, true);
          document.addEventListener("dragend", onDrag, true);
          for (const type of presses) document.addEventListener(type, onPress, true);
          view.dom.addEventListener("mouseleave", onLeave);
          return {
            destroy() {
              cancelAnimationFrame(frame);
              document.removeEventListener("scroll", onScroll, { capture: true });
              document.removeEventListener("dragstart", onDrag, true);
              document.removeEventListener("dragend", onDrag, true);
              for (const type of presses) document.removeEventListener(type, onPress, true);
              view.dom.removeEventListener("mouseleave", onLeave);
            },
          };
        },
        props: {
          handleDOMEvents: {
            mousemove(view, event) {
              if (event.isTrusted) pointer = { x: event.clientX, y: event.clientY };
              // Not told to the handle, which stays where it is.
              if (onTheWay(view, storage.shown?.current ?? null, event.clientX, event.clientY)) return true;
              const block = atomBlockBeside(view, event.clientX, event.clientY);
              const r =
                block?.getBoundingClientRect() ??
                columnTextBeside(view, event.clientX, event.clientY) ??
                calloutBlockBeside(view, event.clientX, event.clientY);
              if (r) {
                // Far enough from the edges for the handle not to prefer the block around it.
                const x = inlineSign(view.dom) > 0 ? Math.max(event.clientX, r.left + 16) : Math.min(event.clientX, r.right - 16);
                Object.defineProperty(event, "clientX", { value: x, configurable: true });
                Object.defineProperty(event, "clientY", {
                  value: block ? r.top + Math.min(16, r.height / 2) : Math.max(event.clientY, r.top + Math.min(14, r.height / 2)),
                  configurable: true,
                });
                // Only for the handle, which reads them in this same dispatch: once ProseMirror is done, the event
                // gets its real position back for the listeners further up (a map being dragged in a widget follows
                // document mousemoves, and froze or jumped when it got the corner of its block instead).
                queueMicrotask(() => {
                  delete (event as { clientX?: number }).clientX;
                  delete (event as { clientY?: number }).clientY;
                });
              }
              return false;
            },
          },
        },
      }),
    ];
  },
});

/**
 * The innermost block with its own view whose row the pointer is on: over it, or on its left. Of several side by side (columns, buttons on
 * one line) the one it is over, else the nearest.
 */
function atomBlockBeside(view: EditorView, x: number, y: number): HTMLElement | null {
  const leftHand = inlineSign(view.dom) > 0;
  let best: HTMLElement | null = null;
  let bestAway = Infinity;
  let bestWidth = Infinity;
  for (const el of view.dom.querySelectorAll<HTMLElement>("div.react-renderer")) {
    const r = el.getBoundingClientRect();
    const away = Math.max(0, leftHand ? r.left - x : x - r.right);
    if (y < r.top || y > r.bottom || (leftHand ? x > r.right : x < r.left) || away > bestAway || (away === bestAway && r.width >= bestWidth)) continue;
    let pos: number;
    try {
      pos = view.posAtDOM(el, 0);
    } catch {
      continue;
    }
    const node = view.state.doc.nodeAt(pos);
    if (!node?.isBlock || !node.isAtom || view.nodeDOM(pos) !== el) continue;
    best = el;
    bestAway = away;
    bestWidth = r.width;
  }
  return best;
}

/**
 * The text block in a column that the pointer is on: over it, or up to the width of the handle on its left (the gap
 * between columns). Near its top or its left edge, the handle would otherwise pick the whole columns block.
 */
function columnTextBeside(view: EditorView, x: number, y: number): DOMRect | null {
  const sign = inlineSign(view.dom);
  for (let d = 0; d <= 64; d += 8) {
    const at = x + sign * d;
    const found = view.posAtCoords({ left: at, top: y });
    if (!found) continue;
    const $pos = view.state.doc.resolve(found.pos);
    if (!$pos.parent.isTextblock || $pos.depth < 2) continue;
    let inColumn = false;
    for (let depth = $pos.depth - 1; depth > 0; depth--) if ($pos.node(depth).type.name === "column") inColumn = true;
    if (!inColumn) return null;
    const dom = view.nodeDOM($pos.before());
    if (!(dom instanceof HTMLElement)) return null;
    const r = dom.getBoundingClientRect();
    if (y < r.top || y > r.bottom || (sign > 0 ? at < r.left : at > r.right)) return null;
    // A line further left (in the column before): look further right.
    if (sign > 0 ? x > r.right : x < r.left) continue;
    return r;
  }
  return null;
}

/** How far left of a block its handle reaches (the "+" and the dots). */
const HANDLE_WIDTH = 56;

/**
 * The block of a callout whose row the pointer is on, at the left of its text: over the emoji, in the margin where the
 * block's handle sits, or at the very start of the text.
 */
function calloutBlockBeside(view: EditorView, x: number, y: number): DOMRect | null {
  const leftHand = inlineSign(view.dom) > 0;
  let best: DOMRect | null = null;
  let bestWidth = Infinity;
  for (const callout of view.dom.querySelectorAll<HTMLElement>(".callout")) {
    const box = callout.getBoundingClientRect();
    if (y < box.top || y > box.bottom || box.width >= bestWidth) continue;
    const { paddingLeft, paddingRight } = getComputedStyle(callout);
    // A little into the text too: at its very edge, the handle also picked the callout.
    const beside = leftHand
      ? x >= box.left - HANDLE_WIDTH && x < box.left + parseFloat(paddingLeft) + 16
      : x <= box.right + HANDLE_WIDTH && x > box.right - parseFloat(paddingRight) - 16;
    if (!beside) continue;
    for (const child of callout.children) {
      const r = child.getBoundingClientRect();
      if (y < r.top || y > r.bottom) continue;
      best = r;
      bestWidth = box.width;
      break;
    }
  }
  return best;
}

/**
 * Whether the pointer is between a block's text and its handle, on the line of the handle. Near the left edge of a block, the handle
 * goes to the block around it: that of a line in a quote or a toggle, or of an item in a list in another one, ran away from the pointer
 * that came to take it, and the whole quote, toggle or list was dragged.
 */
function onTheWay(view: EditorView, block: Block | null, x: number, y: number): boolean {
  if (!block || view.state.doc.nodeAt(block.pos) !== block.node) return false;
  const handle = view.dom.parentElement?.querySelector<HTMLElement>(".drag-handle");
  const dom = view.nodeDOM(block.pos);
  // In a table, the edge between two columns is there, which resizes them.
  if (!handle || handle.style.visibility === "hidden" || !(dom instanceof HTMLElement) || dom.closest("td, th")) return false;
  const h = handle.getBoundingClientRect();
  const text = dom.getBoundingClientRect();
  return y >= h.top - 4 && y <= h.bottom + 4 && (inlineSign(view.dom) > 0 ? x >= h.left && x <= text.left + 16 : x <= h.right && x >= text.right - 16);
}

/** Blocks whose first block stands for them: the text of a highlighted block, of a quote, and of what others are indented under. */
const FIRST_LINE = ["callout", "blockquote", "nestedBlock"];

/**
 * The handle beside the first line of a highlighted block or a quote, or the title of a toggle, is that of the whole block. Dragged alone,
 * the line left its block as plain text, and a title left a toggle without one. The blocks after it keep their own handle.
 */
export const wholeBlocks: DragHandleRule = {
  id: "wholeBlocks",
  evaluate: ({ node, parent, isFirst }) => {
    const part = node.type.name === "detailsSummary" || node.type.name === "detailsContent" || (isFirst && !!parent && FIRST_LINE.includes(parent.type.name));
    return part ? 1000 : 0;
  },
};

/**
 * For which blocks inside others there is a handle. Near the edge it stands at, the handle prefers the block around. Asked for each editor:
 * the language of the account, and with it the side, is known only after this file was loaded.
 */
export const nestedHandles = (): NestedOptions => ({ rules: [wholeBlocks], edgeDetection: isRtl() ? "right" : "left" });

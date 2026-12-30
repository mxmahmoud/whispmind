import { Extension } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type Selection } from "@tiptap/pm/state";
import { CellSelection, cellAround, inSameTable } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import { edgeSpeed, patience, scrolledAround, steadyScroll } from "../lib/dragScroll";
import { headerOver } from "../lib/pageHeader";

/*
 * Text that is selected with the mouse past an edge scrolls: long lines of code sideways, the page (or the row beside it) up and down.
 * The selection goes on to what comes into view. Browsers do so by themselves, but not in an editor, nor in a page that is only read:
 * the editor's library takes the press of the mouse, and makes the selection itself as the mouse moves.
 */

/** Where it begins, in pixels before the edge: hardly any, as the text there is to be selected, too. And how far past the edge it is fastest. */
const BEFORE = 12;
const PAST = 36;

const speedAt = (at: number, from: number, to: number) => edgeSpeed(at, from - PAST, to + PAST, BEFORE + PAST);
const within = (at: number, from: number, to: number) => Math.max(from + 1, Math.min(at, to - 1));

/** The selection, from where it began to another place. Between two cells of a table it is of whole cells, as the table has it. */
export function selectionTo(selection: Selection, $head: ResolvedPos): Selection | null {
  const cells = selection instanceof CellSelection;
  const from = cells ? selection.$anchorCell : cellAround(selection.$anchor);
  const to = cellAround($head);
  if (from && to && inSameTable(from, to) && (cells || from.pos !== to.pos)) return new CellSelection(from, to);
  return selection instanceof TextSelection ? TextSelection.between(selection.$anchor, $head) : null;
}

/**
 * From a press of the mouse in the text until the button is let go. Gives what ends it before, and whether the pointer is where the
 * text scrolls here.
 */
export function followSelection(view: EditorView, press: Pick<MouseEvent, "target" | "clientX" | "clientY">): { stop: () => void; scrolls: () => boolean } {
  const page = scrolledAround(press.target);
  const code = (press.target as Element | null)?.closest?.("pre") ?? null;
  const pointer = { x: press.clientX, y: press.clientY };
  const down = { held: patience(), scroll: steadyScroll() };
  const along = { held: patience(), scroll: steadyScroll("left") };
  let frame = 0;
  /** Whether something was selected already. On its way back it may be nothing for a moment. */
  let begun = false;
  /** Whether the pointer has left the place of the press, and the button is still held. */
  let underWay = false;

  /** Whether the pointer is beside the lines of the code, not over other text there (another column): the selection goes on in that. */
  const besideCode = (lines: DOMRect) => {
    if (!code || code.scrollWidth <= code.clientWidth || pointer.y < lines.top || pointer.y > lines.bottom) return false;
    const under = document.elementFromPoint(pointer.x, pointer.y);
    return !under || !view.dom.contains(under) || under.contains(code) || code.contains(under);
  };

  /** What is seen of the text and of the code, and how fast they are to scroll there. */
  const look = () => {
    const text = view.dom.getBoundingClientRect();
    const lines = code?.getBoundingClientRect() ?? text;
    const seen = page?.getBoundingClientRect() ?? text;
    const top = seen.top + headerOver(page);
    const wanted = { along: besideCode(lines) ? speedAt(pointer.x, lines.left, lines.right) : 0, down: page ? speedAt(pointer.y, top, seen.bottom) : 0 };
    return { text, lines, seen, top, wanted };
  };

  const tick = (now: number) => {
    frame = 0;
    const { selection } = view.state;
    // Whole blocks: the rectangle around them scrolls by itself (blockSelection.ts).
    if (!(selection instanceof TextSelection || selection instanceof CellSelection)) return;
    if (!(begun ||= !selection.empty)) return;
    const { text, lines, seen, top, wanted } = look();
    const speed = { along: along.held(wanted.along, now), down: down.held(wanted.down, now) };
    if (code) along.scroll(code, speed.along, now);
    if (page) down.scroll(page, speed.down, now);
    if (speed.along || speed.down) {
      // The text under the pointer, or the nearest to it that can be seen.
      const { left, right } = speed.along ? lines : text;
      const moved = view.dom.getBoundingClientRect();
      const at = view.posAtCoords({ left: within(pointer.x, left, right), top: within(pointer.y, Math.max(moved.top, top), Math.min(moved.bottom, seen.bottom)) });
      const next = at && selectionTo(selection, view.state.doc.resolve(at.pos));
      if (next && !next.eq(selection)) view.dispatch(view.state.tr.setSelection(next).setMeta("pointer", true));
    }
    if (wanted.along || wanted.down) frame = requestAnimationFrame(tick);
  };

  const move = (e: PointerEvent) => {
    // Let go where nobody heard of it.
    if (!(e.buttons & 1)) return stop();
    underWay = true;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    frame ||= requestAnimationFrame(tick);
  };
  const ends = ["pointerup", "pointercancel", "dragstart"];
  const stop = () => {
    underWay = false;
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", move, true);
    for (const end of ends) window.removeEventListener(end, stop, true);
    window.removeEventListener("blur", stop);
  };
  window.addEventListener("pointermove", move, true);
  for (const end of ends) window.addEventListener(end, stop, true);
  // Of the window itself: that of a field in it doesn't come here.
  window.addEventListener("blur", stop);
  const scrolls = () => {
    if (!underWay) return false;
    const { along, down } = look().wanted;
    return !!(along || down);
  };
  return { stop, scrolls };
}

export const SelectionScroll = Extension.create({
  name: "selectionScroll",
  // The last one: a press that another takes (at the edge of a table's column, with Shift on selected blocks) selects no text.
  priority: 1,
  addProseMirrorPlugins() {
    let mouse = false;
    let followed: ReturnType<typeof followSelection> | null = null;
    return [
      new Plugin({
        key: new PluginKey("selectionScroll"),
        view: () => ({ destroy: () => followed?.stop() }),
        props: {
          // With each movement of the mouse, the library brings the end of the selection into view. At an edge the page would leap with
          // every one of them, and the whole window with it.
          handleScrollToSelection: () => !!followed?.scrolls(),
          handleDOMEvents: {
            pointerdown(_view, event) {
              mouse = event.pointerType === "mouse";
              return false;
            },
            mousedown(view, event) {
              followed?.stop();
              followed = mouse && event.button === 0 ? followSelection(view, event) : null;
              return false;
            },
          },
        },
      }),
    ];
  },
});

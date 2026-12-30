import { posToDOMRect, type Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { scrolledAround } from "../lib/dragScroll";

/** The room that the menu at a selection takes above or below it, in pixels. */
const ROOM = 54;

type Sides = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/**
 * Where the menu at a selection stands: above what is given here, or below it, and in its middle. Of a long line of code that was
 * scrolled that is the part inside the text; else the menu would stand over the sidebar. And where the selection fills all that is
 * seen from `top` to `bottom`, the menu stands over its end; else it would be out of sight.
 */
export function menuPlace(selection: Sides, text: Pick<Sides, "left" | "right">, { top, bottom }: Pick<Sides, "top" | "bottom">): DOMRect {
  const inside = (x: number) => Math.max(text.left, Math.min(x, text.right));
  const [left, right] = [inside(selection.left), inside(selection.right)];
  const fills = selection.top < top + ROOM && selection.bottom > bottom - ROOM;
  const end = fills ? Math.max(selection.top, bottom - ROOM) : selection.bottom;
  const place = { x: left, y: selection.top, left, right, top: selection.top, bottom: end, width: right - left, height: end - selection.top };
  return { ...place, toJSON: () => place };
}

/** That place for the text selected in an editor. Null for anything else: the menu finds its own then. */
export function menuPlaceIn(editor: Editor) {
  const { selection } = editor.state;
  if (!(selection instanceof TextSelection)) return null;
  const { view } = editor;
  const seen = scrolledAround(view.dom)?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  const place = menuPlace(posToDOMRect(view, selection.from, selection.to), view.dom.getBoundingClientRect(), seen);
  return { getBoundingClientRect: () => place, getClientRects: () => [place] };
}

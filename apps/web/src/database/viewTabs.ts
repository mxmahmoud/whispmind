// A view's tab moved with a mouse or a pen (ViewBar.tsx): between which others it lands, and what the pointer and the keyboard do
// meanwhile. On a wide screen the tabs go on over several lines, so that a place is looked for in two directions. No React here.

import { COLUMN_LIFT_PX, swallowClick, swallowRelease, type Listens } from "./columnDrag";

export type TabRect = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** Between which tabs the pointer is: before the one at `index` (after the last one, their number), and where on the screen that is. */
export interface TabPlace {
  index: number;
  x: number;
  top: number;
  bottom: number;
}

/**
 * The place nearest to a point, `rects` being the tabs in their order. `sign`: 1 where a line runs to the right, -1 where it runs to the
 * left (lib/direction.ts). Between two lines, or beside the last tab of one, it is the line that counts.
 */
export function tabPlace(rects: TabRect[], x: number, y: number, sign: 1 | -1): TabPlace | null {
  const lines: { from: number; tabs: TabRect[] }[] = [];
  rects.forEach((rect, i) => {
    const line = lines.at(-1);
    // Below the middle of the tab before it: a new line.
    if (line && rect.top < (line.tabs.at(-1)!.top + line.tabs.at(-1)!.bottom) / 2) line.tabs.push(rect);
    else lines.push({ from: i, tabs: [rect] });
  });
  const beside = ({ tabs }: { tabs: TabRect[] }) => Math.max(tabs[0]!.top - y, y - tabs[0]!.bottom, 0);
  const line = lines.reduce<(typeof lines)[number] | undefined>((best, one) => (best && beside(best) <= beside(one) ? best : one), undefined);
  if (!line) return null;
  const { from, tabs } = line;
  const passed = tabs.filter((tab) => sign * (x - (tab.left + tab.right) / 2) > 0).length;
  const next = tabs[passed];
  const { top, bottom } = next ?? tabs.at(-1)!;
  const [start, end] = sign === 1 ? (["left", "right"] as const) : (["right", "left"] as const);
  return { index: from + passed, x: next ? next[start] : tabs.at(-1)![end], top, bottom };
}

/** The ids with the one at `from` put before the one at `index`; null when it is there already. */
export function movedTab(ids: string[], from: number, index: number): string[] | null {
  if (index === from || index === from + 1 || ids[from] === undefined) return null;
  const order = ids.filter((_, i) => i !== from);
  order.splice(index > from ? index - 1 : index, 0, ids[from]);
  return order;
}

export interface TabDragOptions {
  /** The tabs as they stand now, in their order. */
  rects: () => TabRect[];
  /** Where the pointer pressed, and which one it is: no other moves or drops the tab. */
  x: number;
  y: number;
  pointerId: number;
  sign: 1 | -1;
  onMove: (place: TabPlace | null) => void;
  /** The move is over: dropped there, or given up (null). Called once, and only after onMove. */
  onEnd: (place: TabPlace | null) => void;
  /** Where the pointer and the keys are listened to: the window. */
  target?: Listens;
}

/**
 * Follows a press on a tab until it is released, with the ways out of a column that is moved (see trackColumnDrag): Escape, a pointer that
 * the browser takes, a window that loses the focus and a button that isn't down any more leave the tab where it was.
 */
export function trackTabDrag({ rects, x: x0, y: y0, pointerId, sign, onMove, onEnd, target = window }: TabDragOptions): { cancel: () => void } {
  let lifted = false;
  let place: TabPlace | null = null;

  const end = (at: TabPlace | null) => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", release);
    target.removeEventListener("pointercancel", cancelled);
    target.removeEventListener("blur", interrupted);
    target.removeEventListener("keydown", key, true);
    if (!lifted) return;
    lifted = false;
    onEnd(at);
  };
  const cancel = () => end(null);

  function move(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    if (e.buttons === 0) return cancel();
    if (!lifted && Math.hypot(e.clientX - x0, e.clientY - y0) < COLUMN_LIFT_PX) return;
    lifted = true;
    place = tabPlace(rects(), e.clientX, e.clientY, sign);
    onMove(place);
  }
  function release(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    if (lifted) swallowClick(target);
    end(place);
  }
  function cancelled(e: PointerEvent) {
    if (e.pointerId === pointerId) cancel();
  }
  function interrupted() {
    if (lifted) swallowRelease(target, pointerId);
    cancel();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== "Escape" || !lifted) return;
    e.preventDefault();
    e.stopPropagation();
    interrupted();
  }

  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", release);
  target.addEventListener("pointercancel", cancelled);
  target.addEventListener("blur", interrupted);
  target.addEventListener("keydown", key, true);
  return { cancel };
}

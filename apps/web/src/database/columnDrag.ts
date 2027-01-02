// A table column moved by its header with a mouse or a pen (DatabaseTable.tsx): where it lands, how the others make room,
// and what the pointer and the keyboard do meanwhile. Places and distances are counted along the line, from its start: "left" is
// before and "right" after, whichever way it runs. No React and nothing of the page is read as this file loads.

/** Left edge of each column, from their widths. */
export function columnLefts(widths: number[]): number[] {
  const lefts: number[] = [];
  let x = 0;
  for (const w of widths) {
    lefts.push(x);
    x += w;
  }
  return lefts;
}

/** How far the moved column can go: from the table's left edge to its right edge. */
export function clampOffset(widths: number[], from: number, dx: number): number {
  const left = columnLefts(widths)[from];
  const total = widths.reduce((sum, w) => sum + w, 0);
  return Math.max(-left, Math.min(total - left - widths[from], dx));
}

/**
 * The place the column at `from` would take, moved by `dx` pixels. It takes a neighbour's place once its leading edge
 * (the right one going right, the left one going left) is past that neighbour's middle: held at the table's edge, which
 * it can't go beyond, it is then in the first or the last place whatever the widths. A column that stays where it is
 * (`fixed`, the title) is never passed.
 */
export function dropIndex(widths: number[], from: number, dx: number, fixed = -1): number {
  const lefts = columnLefts(widths);
  const left = lefts[from] + dx;
  const right = left + widths[from];
  let to = from;
  widths.forEach((w, i) => {
    const middle = lefts[i] + w / 2;
    if (dx > 0 && i > from && right > middle) to++;
    if (dx < 0 && i < from && left < middle) to--;
  });
  if (fixed < 0 || fixed === from) return to;
  return from > fixed ? Math.max(to, fixed + 1) : Math.min(to, fixed - 1);
}

/** How far the column at `from` moves to stand in place `to`. */
export function slotOffset(widths: number[], from: number, to: number): number {
  const lefts = columnLefts(widths);
  return to > from ? lefts[to] + widths[to] - lefts[from] - widths[from] : lefts[to] - lefts[from];
}

/** How far the column at `i` slides aside while the one at `from`, `width` wide, is over place `to`. */
export function shiftOf(i: number, from: number, to: number, width: number): number {
  if (from < i && i <= to) return -width;
  if (to <= i && i < from) return width;
  return 0;
}

/**
 * Moves a column to another place among those shown. `cols` is the view's whole list, `visible` the ids shown, in their
 * order: the hidden columns between them keep their neighbours. Gives the new list and the new order of the ids shown,
 * or null when nothing moves. `cols` is left as it is.
 */
export function moveVisibleColumn<T extends { propertyId: string }>(cols: T[], visible: string[], id: string, to: number): { columns: T[]; order: string[] } | null {
  const from = visible.indexOf(id);
  const neighbour = visible[to];
  const moved = cols.find((c) => c.propertyId === id);
  if (from < 0 || neighbour === undefined || to === from || !moved) return null;
  const columns = cols.filter((c) => c !== moved);
  const at = columns.findIndex((c) => c.propertyId === neighbour);
  if (at < 0) return null;
  columns.splice(to > from ? at + 1 : at, 0, moved);
  const order = visible.filter((other) => other !== id);
  order.splice(to, 0, id);
  return { columns, order };
}

/** How far the pointer goes before the column lifts. Less than that is a click, which opens the column's menu. */
export const COLUMN_LIFT_PX = 4;

export interface ColumnDragOptions {
  /** Widths of the columns shown, as the press began. */
  widths: number[];
  /** The place of the column pressed. */
  from: number;
  /** The place of the title, which stays first; -1 when there is none. */
  fixed: number;
  /** Where the pointer pressed. */
  x: number;
  /** The pointer that pressed: no other one moves or drops the column. */
  pointerId: number;
  /** 1 where the columns go to the right, -1 where they go to the left (lib/direction.ts). */
  sign?: 1 | -1;
  /** How far the table has scrolled sideways since the press, on the screen: below zero to the left. */
  scrolled: () => number;
  /** The press has become a move. */
  onLift: () => void;
  /** The column is `dx` pixels from its place, over place `to`. */
  onMove: (dx: number, to: number) => void;
  /** The move is over: dropped at place `to`, or given up (null). Called once, and only after onLift. */
  onEnd: (to: number | null) => void;
  /** Where the pointer and the keys are listened to: the window. */
  target?: Pick<Window, "addEventListener" | "removeEventListener">;
}

/**
 * Follows a press on a column's header until it is released. Only a release drops the column: Escape, a pointer the
 * browser takes for itself (`pointercancel`: it scrolls, or starts a drag of its own) and the window losing the focus
 * put it back.
 */
export function trackColumnDrag({ widths, from, fixed, x: x0, pointerId, sign = 1, scrolled, onLift, onMove, onEnd, target = window }: ColumnDragOptions) {
  let x = x0;
  let to = from;
  let lifted = false;

  const update = () => {
    if (!lifted) return;
    const dx = clampOffset(widths, from, sign * (x - x0 + scrolled()));
    to = dropIndex(widths, from, dx, fixed);
    onMove(dx, to);
  };

  const stop = () => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", release);
    target.removeEventListener("pointercancel", cancelled);
    target.removeEventListener("blur", interrupted);
    target.removeEventListener("keydown", key, true);
  };
  const end = (place: number | null) => {
    stop();
    if (!lifted) return;
    lifted = false;
    onEnd(place);
  };
  const cancel = () => end(null);

  function move(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    // The button was released where nobody could tell (over the browser's own menu): no column follows a free pointer.
    if (e.buttons === 0) return cancel();
    x = e.clientX;
    if (!lifted) {
      if (Math.abs(x - x0) < COLUMN_LIFT_PX) return;
      lifted = true;
      onLift();
    }
    update();
  }
  function release(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    if (lifted) swallowClick(target);
    end(to);
  }
  function cancelled(e: PointerEvent) {
    if (e.pointerId === pointerId) cancel();
  }
  /** Given up with the button still down: its release is no click on the header either. */
  function interrupted() {
    if (lifted) swallowRelease(target, pointerId);
    cancel();
  }
  function key(e: KeyboardEvent) {
    if (e.key !== "Escape" || !lifted) return;
    // Neither a side panel nor a dialog around the table closes with it.
    e.preventDefault();
    e.stopPropagation();
    interrupted();
  }

  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", release);
  target.addEventListener("pointercancel", cancelled);
  // Not while capturing: a field of the page that loses the focus, as one does when the column lifts, would be heard too.
  target.addEventListener("blur", interrupted);
  // Before anything else of the page hears of it.
  target.addEventListener("keydown", key, true);

  return {
    /** Where the pointer is. */
    x: () => x,
    /** The table has scrolled under the pointer. */
    update,
    /** Gives the press up, and the move it has become. */
    cancel,
  };
}

export type Listens = NonNullable<ColumnDragOptions["target"]>;

/** The click that comes with the release of a moved column doesn't open a menu. */
export function swallowClick(target: Listens) {
  const swallow = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  target.addEventListener("click", swallow, { capture: true, once: true });
  // It comes right after the release, or not at all.
  setTimeout(() => target.removeEventListener("click", swallow, { capture: true }), 0);
}

/**
 * The same for a release still to come. A new press before it means that it happened outside the window: the click of
 * that press is meant.
 */
export function swallowRelease(target: Listens, pointerId: number) {
  const done = () => {
    target.removeEventListener("pointerup", release);
    target.removeEventListener("pointercancel", cancelled);
    target.removeEventListener("pointerdown", done, true);
  };
  function release(e: PointerEvent) {
    if (e.pointerId !== pointerId) return;
    done();
    swallowClick(target);
  }
  function cancelled(e: PointerEvent) {
    if (e.pointerId === pointerId) done();
  }
  target.addEventListener("pointerup", release);
  target.addEventListener("pointercancel", cancelled);
  // Capturing: some handlers stop the press before it gets to the window.
  target.addEventListener("pointerdown", done, true);
}

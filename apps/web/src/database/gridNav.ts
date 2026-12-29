import { createContext, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { forInputMethod } from "../lib/focus";
import { inlineKey, inlineSign } from "../lib/direction";

// The keys of a table, as in a spreadsheet: the arrow keys, Home and End go from cell to cell, and a character typed on
// a cell starts editing it. Tab is no key of the table: it stops at the cells that can be edited, and at the buttons and
// links in between, as everywhere else on the page.

export interface GridPos {
  row: number;
  col: number;
}

export interface GridKey {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

const GRID_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];

/**
 * Whether a key moves between cells. With Alt it is the browser's (Alt and an arrow go through its history), and with
 * Shift too: it extends a selection of text, to copy part of a cell.
 */
export const isGridKey = (e: GridKey) => GRID_KEYS.includes(e.key) && !e.altKey && !e.shiftKey;

/** The cell a key moves to, in a grid of `rows` rows of `cols` cells; null when it moves nowhere. `sign`: -1 where the columns go to the left. */
export function gridMove(pos: GridPos, size: { rows: number; cols: number }, e: GridKey, sign: 1 | -1 = 1): GridPos | null {
  if (!isGridKey(e) || size.rows <= 0 || size.cols <= 0) return null;
  const toEdge = !!(e.ctrlKey || e.metaKey);
  const last = { row: size.rows - 1, col: size.cols - 1 };
  let { row, col } = pos;
  const key = inlineKey(e.key, sign);
  if (e.key === "ArrowUp") row = toEdge ? 0 : Math.max(0, row - 1);
  if (e.key === "ArrowDown") row = toEdge ? last.row : Math.min(last.row, row + 1);
  if (key === "ArrowLeft") col = toEdge ? 0 : Math.max(0, col - 1);
  if (key === "ArrowRight") col = toEdge ? last.col : Math.min(last.col, col + 1);
  if (e.key === "Home") {
    col = 0;
    if (toEdge) row = 0;
  }
  if (e.key === "End") {
    col = last.col;
    if (toEdge) row = last.row;
  }
  return row === pos.row && col === pos.col ? null : { row, col };
}

/** The keys that Ctrl+Alt make a shortcut of the app: quick capture (useCaptureShortcut), today's note (useJournalShortcut). */
const SHORTCUT_CODES = ["KeyN", "KeyJ"];

/**
 * Whether a key pressed on a cell types a character into it: a character other than the space, without the modifier of
 * a shortcut. AltGr types too (@ or € on many keyboards). As Windows reports it as Ctrl+Alt, the keys that open quick
 * capture and today's note are left to them: the dialog would take the focus, and the cell would save the letter. They
 * don't take Shift.
 *
 * `composing`: the key belongs to an input method (see forInputMethod), which types only in a field.
 */
export function typesIntoCell(e: GridKey & { code?: string; altGraph?: boolean; composing?: boolean }): boolean {
  if (e.composing || e.key.length !== 1 || e.key === " ") return false;
  if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && SHORTCUT_CODES.includes(e.code ?? "")) return false;
  return !!e.altGraph || !(e.ctrlKey || e.metaKey || e.altKey);
}

/** Whether a key press typed a character into the cell it was pressed on (see typesIntoCell). */
export const typedOnCell = (e: KeyboardEvent): boolean =>
  typesIntoCell({
    key: e.key,
    code: e.code,
    shiftKey: e.shiftKey,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    altGraph: e.getModifierState("AltGraph"),
    composing: forInputMethod(e.nativeEvent),
  });

/**
 * Gives the focus to a cell, or to something in its menu, after a key press: the one place where the code does so. The
 * ring shows there, whatever was clicked before: Firefox alone would go on without it, and nobody could tell where the
 * next key goes. A browser that can't be asked for it gets the ring from the style sheet, by `data-focus-ring`.
 *
 * `ring`: false after a click, where the browser decides as for any other click.
 */
export function focusCell(el: HTMLElement, ring = true): void {
  if (!ring) return el.focus({ preventScroll: true });
  el.focus({ preventScroll: true, focusVisible: true });
  if (document.activeElement !== el || el.matches(":focus-visible")) return;
  el.setAttribute("data-focus-ring", "");
  el.addEventListener("blur", () => el.removeAttribute("data-focus-ring"), { once: true });
}

/** The types of field whose caret a page may set. In any other one (an e-mail address, a number) browsers throw. */
const CARET_TYPES = ["text", "search", "url", "tel", "password"];

/** Puts the caret after the text of a field, where the browser allows it. */
export function caretToEnd(el: Pick<HTMLInputElement, "type" | "value" | "setSelectionRange">): void {
  if (!CARET_TYPES.includes(el.type)) return;
  try {
    el.setSelectionRange(el.value.length, el.value.length);
  } catch {
    // Only the place of the caret: the field works without it, whereas an error here would take the app off the page.
  }
}

/** The rows a table shows, and the cells of one of them, in the order of the page. */
const rowsOf = (grid: HTMLElement) => [...grid.querySelectorAll<HTMLElement>("[data-row-id]")];
const colsOf = (row: HTMLElement | undefined) => [...(row?.querySelectorAll<HTMLElement>("[data-nav-col]") ?? [])];

/**
 * The cell that a key pressed in a table moves the focus to; null when there is none that way, undefined when the key is
 * not the table's. It is only when pressed on a cell itself, or on its checkbox or its button: in a cell's field, on a
 * link or in a plugin's cell the arrow keys have a use of their own.
 *
 * Read from the page: the rows and columns are those shown, whatever groups, folded sub-items and hidden columns make
 * of them.
 */
export function gridTarget(grid: HTMLElement, target: HTMLElement, e: GridKey): HTMLElement | null | undefined {
  if (!isGridKey(e)) return undefined;
  const cell = target.closest<HTMLElement>("[data-nav-cell]");
  const control = (target.tagName === "INPUT" && target.getAttribute("type") === "checkbox") || (target.tagName === "BUTTON" && target.hasAttribute("data-button-run"));
  if (!cell || !grid.contains(cell) || (target !== cell && !control)) return undefined;
  const rows = rowsOf(grid);
  const row = rows.findIndex((r) => r.contains(cell));
  const cols = colsOf(rows[row]);
  const to = gridMove({ row, col: cols.findIndex((c) => c.contains(cell)) }, { rows: rows.length, cols: cols.length }, e, inlineSign(cell));
  return (to && colsOf(rows[to.row])[to.col]?.querySelector<HTMLElement>("[data-nav-cell]")) ?? null;
}

/** What has the focus in a table, and the place of its cell. */
interface Held {
  el: HTMLElement;
  rowId: string | null;
  /** The property of its column. */
  colId: string | null;
  row: number;
  col: number;
  /** A field something is written in. */
  writing: boolean;
  /** The keyboard is in use there: the focus is shown, or a key was pressed. Not after a click or a tap alone. */
  keyboard: boolean;
}

function heldAt(grid: HTMLElement, el: HTMLElement, keyboard: boolean): Held | null {
  const slot = el.closest<HTMLElement>("[data-nav-col]");
  if (!slot || !grid.contains(slot)) return null;
  const rows = rowsOf(grid);
  const row = rows.findIndex((r) => r.contains(slot));
  const kind = el.getAttribute("type");
  return {
    el,
    rowId: rows[row]?.getAttribute("data-row-id") ?? null,
    colId: slot.getAttribute("data-nav-col"),
    row,
    col: colsOf(rows[row]).indexOf(slot),
    writing: el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && kind !== "checkbox" && kind !== "radio"),
    keyboard,
  };
}

/**
 * Keeps the keyboard in a table when the cell that has it is taken off the page: an edit can take its row out of a
 * search or of the view's filter, or into another group. The browser then puts the focus on the page, where the table
 * hears no key. It goes to the same column of the same row if that is still shown, else of the row now at its place,
 * else of the last row; to the last column if that one is gone. With no row left, it goes to the search box of the
 * view, or the button that opens it.
 *
 * `changedHere`: what the table shows holds a change made in it that was not read from the server since. The page only
 * scrolls to the new cell after such a change. Somebody else's may come at any time, also while the person has scrolled
 * on from the cell to read further down.
 *
 * What is typed then was meant for the cell that is gone, and a replaced value can't be undone: on another cell than the
 * one the person was on, characters do nothing until the person has pressed one of the other keys of a cell there,
 * clicked it, or come to it anew.
 *
 * Returns what the grid must be told.
 */
export function useKeptFocus(gridRef: RefObject<HTMLElement | null>, changedHere: boolean) {
  const held = useRef<Held | null>(null);
  const changedBefore = useRef(false);
  /** The cell the focus came to by itself, until the person does something there. */
  const cameTo = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    // The first read after a change made here counts too: where the server picks the rows, only that leaves the row out.
    const own = changedHere || changedBefore.current;
    changedBefore.current = changedHere;
    const grid = gridRef.current;
    const was = held.current;
    if (!grid || !was) return;
    if (grid.contains(was.el)) {
      // Its row may have moved.
      held.current = heldAt(grid, was.el, was.keyboard);
      return;
    }
    held.current = null;
    // Not from where the person has gone meanwhile. Nor out of a field: what is typed next was meant for that row, and
    // must not replace the value of another one. Nor after a tick with the mouse: Space, to scroll on, would tick the
    // next row without anything showing that it has the focus.
    if (!was.keyboard || was.writing || (document.activeElement && document.activeElement !== document.body)) return;
    const rows = rowsOf(grid);
    const row = rows.find((r) => r.getAttribute("data-row-id") === was.rowId) ?? rows[Math.min(was.row, rows.length - 1)];
    const cols = colsOf(row);
    const col = Math.min(was.col, cols.length - 1);
    const cell = cols[col]?.querySelector<HTMLElement>("[data-nav-cell]");
    // The same cell drawn anew is still the person's, unless the focus had only come to it. Its place does not tell: when
    // a column goes, the next one stands there.
    const same = row?.getAttribute("data-row-id") === was.rowId && cols[col]?.getAttribute("data-nav-col") === was.colId && cameTo.current !== was.el;
    const view = grid.closest("[data-database-view]");
    const to = cell ?? view?.querySelector("[data-view-search]")?.querySelector("input") ?? view?.querySelector<HTMLElement>("[data-view-search-button]");
    if (to) focusCell(to);
    cameTo.current = cell && !same ? cell : null;
    if (own) cell?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  });

  return {
    onFocus: (e: { target: EventTarget }) => {
      const grid = gridRef.current;
      const target = e.target as HTMLElement;
      if (target !== cameTo.current) cameTo.current = null;
      // What a cell draws elsewhere on the page (its menu) is heard here too: the cell is still the one.
      if (grid?.contains(target)) held.current = heldAt(grid, target, target.matches(":focus-visible"));
    },
    // Before a cell, its field or its menu can stop the key.
    onKeyDownCapture: (e: KeyboardEvent) => {
      if (held.current) held.current.keyboard = true;
      if (!cameTo.current || e.target !== cameTo.current) return;
      if (isGridKey(e) || ["Enter", "F2", "Tab"].includes(e.key)) cameTo.current = null;
      // The cell takes no key that is dealt with.
      else if (typedOnCell(e)) e.preventDefault();
    },
    onBlur: (e: { target: EventTarget; relatedTarget: EventTarget | null }) => {
      const next = e.relatedTarget as HTMLElement | null;
      // Not when the whole window loses it, to come back to the same cell.
      if (document.activeElement !== e.target) cameTo.current = null;
      // To somewhere else than the table or a cell's menu, or nowhere after a click: the person has left.
      if (!next || (!gridRef.current?.contains(next) && !next.closest(".nt-pop"))) held.current = null;
    },
  };
}

/** Whether a cell is drawn in a table, whose keys reach it. */
export const GridNavContext = createContext(false);

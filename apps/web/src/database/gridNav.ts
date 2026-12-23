import { createContext } from "react";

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

/** The cell a key moves to, in a grid of `rows` rows of `cols` cells; null when it moves nowhere. */
export function gridMove(pos: GridPos, size: { rows: number; cols: number }, e: GridKey): GridPos | null {
  if (!isGridKey(e) || size.rows <= 0 || size.cols <= 0) return null;
  const toEdge = !!(e.ctrlKey || e.metaKey);
  const last = { row: size.rows - 1, col: size.cols - 1 };
  let { row, col } = pos;
  if (e.key === "ArrowUp") row = toEdge ? 0 : Math.max(0, row - 1);
  if (e.key === "ArrowDown") row = toEdge ? last.row : Math.min(last.row, row + 1);
  if (e.key === "ArrowLeft") col = toEdge ? 0 : Math.max(0, col - 1);
  if (e.key === "ArrowRight") col = toEdge ? last.col : Math.min(last.col, col + 1);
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
  const rows = [...grid.querySelectorAll<HTMLElement>("[data-row-id]")];
  const colsOf = (row: HTMLElement | undefined) => [...(row?.querySelectorAll<HTMLElement>("[data-nav-col]") ?? [])];
  const row = rows.findIndex((r) => r.contains(cell));
  const cols = colsOf(rows[row]);
  const to = gridMove({ row, col: cols.findIndex((c) => c.contains(cell)) }, { rows: rows.length, cols: cols.length }, e);
  return (to && colsOf(rows[to.row])[to.col]?.querySelector<HTMLElement>("[data-nav-cell]")) ?? null;
}

/** Whether a cell is drawn in a table, whose keys reach it. */
export const GridNavContext = createContext(false);

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { t, type DatabaseData, type DatabaseRow } from "@whispmind/shared";
import { usePrinting } from "../lib/print";

/**
 * Rows are shown a batch at a time: a database of thousands of rows only puts on the page what is close to the screen,
 * and the next batch comes as the reader scrolls down (or clicks "Show more").
 */
export const ROWS_BATCH = 100;

/** A view's own row limit: pages of `step` rows, shown with a counter, "Show all" and "Collapse". */
export type RowPaging = { step: number; all: () => void; collapse: () => void } | null;

/**
 * Rows the server sent only the first of (see useViewSlice): how many the view shows in all, whether they come in
 * groups, and how to ask for the first n (Infinity: all of them).
 */
export const RowSliceContext = createContext<{ total: number; grouped: boolean; request: (shown: number) => void } | null>(null);

/**
 * How many rows a view shows; back to one batch when `reset` changes (another view, other filters).
 * With the view's `rowLimit`, a batch is that many rows and the next ones come only on request.
 */
export function useShownRows(reset: unknown, batch = ROWS_BATCH, rowLimit: number | null = null) {
  const step = rowLimit ?? batch;
  const key = `${String(reset)}|${rowLimit ?? ""}`;
  const [state, setState] = useState({ key, limit: step });
  // Adjusting state during render (not in an effect), so a changed view never paints with the old limit.
  let current = state;
  if (state.key !== key) {
    current = { key, limit: step };
    setState(current);
  }
  // When the server sent only the first rows, a click asks for those it now has to show.
  const remote = useContext(RowSliceContext);
  const show = (limit: number) => {
    setState((s) => ({ ...s, limit }));
    if (remote && rowLimit) remote.request(limit);
  };
  const more = () => show(current.limit + step);
  const all = () => show(Infinity);
  const printing = usePrinting();
  const paging: RowPaging = rowLimit ? { step: rowLimit, all, collapse: () => show(rowLimit) } : null;
  // On paper there is no scrolling down for the next batch: every row is printed, unless the view limits its rows.
  return { limit: printing && !rowLimit ? Infinity : current.limit, more, all, paging };
}

/**
 * Shows the first `limit` rows of groups, in order: later groups wait until earlier ones are shown in full. After groups
 * that hold just as many rows the next one is begun all the same, without any: with nothing cut, "Show more" would be
 * nowhere, and the reader would take the view to end there.
 */
export function limitGroups<G extends { rows: unknown[] }>(
  groups: G[],
  limit: number,
  isOpen: (g: G) => boolean = () => true,
  sizeOf: (g: G) => number = (g) => g.rows.length,
): { group: G; rows: G["rows"] }[] {
  const out: { group: G; rows: G["rows"] }[] = [];
  let left = limit;
  let cut = false;
  for (const g of groups) {
    if (!isOpen(g)) {
      out.push({ group: g, rows: [] });
      continue;
    }
    if (cut && left <= 0) break;
    const rows = g.rows.length > left ? g.rows.slice(0, left) : g.rows;
    // A group the server sent only the first rows of counts as all those it has, until the next ones come.
    left -= Math.min(sizeOf(g), left);
    cut = rows.length < sizeOf(g);
    out.push({ group: g, rows });
  }
  return out;
}

/**
 * Placed after the rows shown: loads the next batch when it comes near the screen, and is a button too
 * (keyboard, or a browser without IntersectionObserver). With a view's row limit (`paging`), nothing loads by itself:
 * a counter, "Show more", "Show all" and "Collapse".
 */
export function ShowMoreRows({ shown, total, onMore, className = "", paging = null }: { shown: number; total: number; onMore: () => void; className?: string; paging?: RowPaging }) {
  const ref = useRef<HTMLButtonElement>(null);
  const remote = useContext(RowSliceContext);
  // Grouped rows are counted by their view, group by group.
  if (paging && remote && !remote.grouped) total = remote.total;
  const visible = Math.min(shown, total);
  const left = total - visible;
  const onMoreRef = useRef(onMore);
  onMoreRef.current = onMore;
  useEffect(() => {
    const el = ref.current;
    if (paging || !el || left <= 0 || typeof IntersectionObserver === "undefined") return;
    // "Near" counts from the window's edge, and from that of the area the page scrolls in, which would cut the button off.
    // A browser that doesn't know the second margin loads the rows once the button is in sight.
    const near = "600px 0px";
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onMoreRef.current(), { rootMargin: near, scrollMargin: near });
    io.observe(el);
    return () => io.disconnect();
    // A new observer after each batch: it fires again if the button is still near the screen.
  }, [left, shown, paging]);
  const button = "rounded px-2 py-1.5 text-sm text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200";
  const box = useRef<HTMLDivElement>(null);
  if (paging) {
    if (total <= paging.step) return null;
    const collapse = () => {
      paging.collapse();
      // The rows above shrink: bring the reader back to the end of the view instead of leaving them far below it.
      requestAnimationFrame(() => box.current?.scrollIntoView({ block: "nearest" }));
    };
    return (
      // On paper the counter says that there are more rows than these; the buttons are left out.
      <div ref={box} data-row-paging className={`flex flex-wrap items-center gap-x-1 ${className}`}>
        <span className="px-2 py-1.5 text-xs text-neutral-400" aria-live="polite">{t("view.rowsShown", { count: visible, total })}</span>
        {left > 0 && (
          <button type="button" onClick={onMore} data-show-more className={button}>
            {t("view.showNext", { count: Math.min(paging.step, left) })}
          </button>
        )}
        {left > paging.step && (
          <button type="button" onClick={paging.all} data-print-hide className={button}>
            {t("view.showAll")}
          </button>
        )}
        {visible > paging.step && (
          <button type="button" onClick={collapse} data-print-hide className={button}>
            {t("view.showLess")}
          </button>
        )}
      </div>
    );
  }
  if (left <= 0) return null;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onMore}
      data-show-more
      className={`flex items-center gap-1 ${button} ${className}`}
    >
      {t("view.showMore", { count: left })}
    </button>
  );
}

/** "12 rows", or "12 of 340" when the view's filters leave some out (counted by the server for a slice). */
export function countLine(data: DatabaseData, rows: DatabaseRow[]) {
  const count = data.slice?.total ?? rows.length;
  const total = data.slice?.rowCount ?? data.rows.length;
  return count !== total ? t("table.countOf", { count, total }) : t("table.count", { count });
}

import { createContext, useContext, useMemo, useState } from "react";
import { searchRows, type DatabaseData, type DatabaseProperty, type DatabaseRow, type TreeRow } from "@whispmind/shared";

// The search box of a database's view bar: which rows it shows, and when it can tell.

/** Whether the rows given to a view are those a search found. */
export const ViewSearchContext = createContext(false);
export const useViewSearching = () => useContext(ViewSearchContext);

/**
 * What a search shows of a view's rows, in their order, and how many of them match. A row this person (`me`) adds
 * while searching stays there although it doesn't match yet, or it would vanish as it is made: one that is not among
 * the rows `known` when the search began. A row somebody else adds is shown only when it matches.
 */
export function searchView(
  viewRows: DatabaseRow[],
  properties: DatabaseProperty[],
  query: string,
  known: ReadonlySet<string> | null,
  me: string | null,
): { rows: DatabaseRow[]; matches: number } {
  const found = searchRows(viewRows, properties, query);
  const matching = new Set(found);
  const addedHere = (row: DatabaseRow) => !!known && !known.has(row.id) && me !== null && row.createdBy === me;
  return { rows: viewRows.filter((row) => matching.has(row) || addedHere(row)), matches: found.length };
}

/**
 * How far a search is. `partial`: the browser holds only the first rows of a view, so nothing can be said about the
 * others before they are here ("loading"), or before there is a connection again ("offline").
 */
export type SearchPhase = "off" | "loading" | "offline" | "ready";
export const searchPhase = (searching: boolean, partial: boolean, online: boolean): SearchPhase =>
  !searching ? "off" : !partial ? "ready" : online ? "loading" : "offline";

/**
 * The rows that were there when the search first had every row, until the box is emptied. Null before that: rows the
 * server had not sent yet are not new ones.
 */
export function useKnownRows(data: Pick<DatabaseData, "rows" | "slice">, searching: boolean): ReadonlySet<string> | null {
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const complete = searching && !data.slice;
  if (complete === !!known) return known;
  // Set while drawing (not in an effect), so that no row added meanwhile counts as one that was there.
  const next = complete ? new Set(data.rows.map((row) => row.id)) : null;
  setKnown(next);
  return next;
}

/** The selected rows that are among those shown: the same set when all are. */
export function keepShown(selected: Set<string>, shown: ReadonlySet<string>): Set<string> {
  const kept = [...selected].filter((id) => shown.has(id));
  return kept.length === selected.size ? selected : new Set(kept);
}

/**
 * Takes the rows a search hides out of a table's selection, whose menu and "Delete" act on every selected row. Parents
 * shown above a sub-item (`tree`) stay, and so do rows further down that "Show more" brings.
 */
export function useSearchSelection(
  searching: boolean,
  selected: Set<string>,
  setSelected: (selected: Set<string>) => void,
  rows: DatabaseRow[],
  tree: TreeRow[] | null,
): void {
  const kept = useMemo(() => {
    if (!searching || !selected.size) return selected;
    return keepShown(selected, new Set([...rows, ...(tree ?? []).map((node) => node.row)].map((row) => row.id)));
  }, [searching, selected, rows, tree]);
  // While drawing, so that a hidden row is never on the page as a selected one.
  if (kept !== selected) setSelected(kept);
}

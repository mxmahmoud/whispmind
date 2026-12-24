import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { nestRows, searchRows, type DatabaseData, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";
import { keepWords, keptWords } from "../lib/scrollMemory";

// The search box of a database's view bar: which rows it shows, and when it can tell.

/** Whether the rows given to a view are those a search found. */
export const ViewSearchContext = createContext(false);
export const useViewSearching = () => useContext(ViewSearchContext);

/**
 * The words in a view's search box. Back, Forward and a tab of the tab bar bring them again with the page; a link to it and
 * a reload don't. `view` tells the views of one page apart.
 */
export function useViewWords(view: string): [words: string, setWords: (words: string) => void] {
  const location = useLocation();
  const { key } = location;
  const [words, setWords] = useState(() => keptWords(location, view));
  // Also when only the entry has changed: a row opened beside the page adds one, and closing it puts another in its place,
  // while the page stays as it is.
  useEffect(() => keepWords(key, view, words), [key, view, words]);
  return [words, setWords];
}

/**
 * What a search shows of a view's rows, in their order, and how many of them match. A row added by hand here (`added`)
 * while searching stays there although it doesn't match yet, or it would vanish as it is made: one that is not among
 * the rows `known` when the search began. Any other new row is shown only when it matches: somebody else's, and also
 * those the same person imports or adds in another tab.
 */
export function searchView(
  viewRows: DatabaseRow[],
  properties: DatabaseProperty[],
  query: string,
  known: ReadonlySet<string> | null,
  added: ReadonlySet<string>,
): { rows: DatabaseRow[]; matches: number } {
  const found = searchRows(viewRows, properties, query);
  const matching = new Set(found);
  const addedMeanwhile = (row: DatabaseRow) => added.has(row.id) && !!known && !known.has(row.id);
  return { rows: viewRows.filter((row) => matching.has(row) || addedMeanwhile(row)), matches: found.length };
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
 * Takes the rows a table's view no longer shows out of its selection, whose menu and "Delete" act on every selected
 * row: those that a search, another view, a changed filter or somebody else's change leaves out. Rows of the view that
 * are out of sight stay: further down ("Show more"), in a collapsed group or under a folded parent. So do the parents
 * that a tree shows above their sub-items although the view leaves them out: `parentId` is the column that holds a
 * row's parent, null in a table that is no tree, and `all` are the database's rows.
 *
 * A linked view with a row limit may have only its first rows here (see useViewSlice). One that somebody else's change
 * pushes past them can't be told from one that left the view, and is let go too: "Delete" may take fewer rows than were
 * ticked, never others.
 */
export function useShownSelection(
  selected: Set<string>,
  setSelected: (selected: Set<string>) => void,
  rows: DatabaseRow[],
  all: DatabaseRow[],
  parentId: string | null,
): void {
  const kept = useMemo(() => {
    if (!selected.size) return selected;
    const shown = new Set(rows.map((row) => row.id));
    if (parentId !== null && [...selected].some((id) => !shown.has(id))) for (const { row } of nestRows(rows, all, parentId)) shown.add(row.id);
    return keepShown(selected, shown);
  }, [selected, rows, all, parentId]);
  // While drawing, so that a hidden row is never on the page as a selected one.
  if (kept !== selected) setSelected(kept);
}

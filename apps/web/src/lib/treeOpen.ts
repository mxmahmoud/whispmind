import { useSyncExternalStore } from "react";
import type { PageSummary } from "@whispmind/shared";

/*
 * Which pages of the sidebar's tree are unfolded, and which of its sections are folded. Those a person unfolds are kept on this device, by their ids, until the
 * sign-in ends (clearOfflineData). The way down to the page that is open is unfolded only for the time being: kept too, it
 * would leave a branch unfolded for good for each page ever opened.
 */

const KEY = "whispmind-tree-open";
/** A page deleted since is never folded again: only the last ones unfolded are kept. */
const KEPT = 500;

/** What the device keeps, as it is now: another tab may have changed it, or cleared it at a sign-out. */
function kept(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function keep(ids: string[]) {
  try {
    if (ids.length) localStorage.setItem(KEY, JSON.stringify(ids.slice(-KEPT)));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage full or blocked: unfolded until the app is loaded anew.
  }
}

/** What the tree shows unfolded. */
let open: ReadonlySet<string> = new Set(kept());
const listeners = new Set<() => void>();
function show(ids: Iterable<string>) {
  open = new Set(ids);
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useTreeOpen = (id: string) => useSyncExternalStore(subscribe, () => open.has(id));

/** The person folds or unfolds a page. */
export function setTreeOpen(id: string, on: boolean) {
  const without = (ids: Iterable<string>) => [...ids].filter((other) => other !== id);
  keep(on ? [...without(kept()), id] : without(kept()));
  show(on ? [...open, id] : without(open));
}

/** Sections are unfolded until somebody folds them, so these are what is kept, among the pages, under names no page has. */
const sectionName = (section: string) => `folded:${section}`;
export const useSectionFolded = (section: string) => useTreeOpen(sectionName(section));
export const foldSection = (section: string, on: boolean) => setTreeOpen(sectionName(section), on);

/** Unfolds the pages above the one that is open. */
export const showWayTo = (ids: string[]) => show([...open, ...ids]);

/** Folds everything, and keeps nothing: the sign-in is over, or somebody else is signed in. */
export function forgetTree() {
  keep([]);
  show([]);
}

/** Shows what the device keeps by now: another tab has taken it over for the person signed in here. */
export const readTreeAnew = () => show(kept());

/** The pages above one, from the nearest up, as far as they are in the list. */
export function ancestorsOf(all: Pick<PageSummary, "id" | "parentId">[], id: string): string[] {
  const parents = new Map(all.map((p) => [p.id, p.parentId]));
  const above: string[] = [];
  for (let up = parents.get(id); up && parents.has(up) && !above.includes(up); up = parents.get(up)) above.push(up);
  return above;
}

import { useLayoutEffect, useRef, type RefObject } from "react";
import { useLocation, useNavigationType, type Location } from "react-router-dom";

// Pages scroll inside the app's <main>, which stays where it is from one page to the next. A browser only remembers how
// far the window itself was scrolled, so it can't show a page where it was left: that is done here. What is kept is a
// number for each entry of the history, in memory, for as long as the app stays open and the same person is signed in.
// Nothing is stored on the device, and nothing here says which page a number belongs to. The words searched in a view of
// a database (database/viewSearch.ts) are kept beside the number, under the same rule: without them, the page would come
// back with all its rows, at the place it had with those found. So is the number of a row opened beside its page
// (RowPeek.tsx), which scrolls in a panel of its own.

/** How far down the page of each entry was left, by the key the router gives the entry, and the row beside it (`rowAt`). */
const leftAt = new Map<string, number>();
/** Whether the page was put back there when the entry was last arrived at. */
const putBack = new Map<string, boolean>();
/** The words searched on the page of each entry, by its key and the view they were searched in. */
const searchedAt = new Map<string, string>();

/** Forgets where the pages were left, and what was searched there: that is one person's, and the next one in this tab has not left any. */
export function forgetPlaces(): void {
  leftAt.clear();
  putBack.clear();
  searchedAt.clear();
}

/**
 * What the state of a new entry holds when its page is to open as an earlier entry left it: that one's key. A tab of the
 * tab bar opens its page so; it adds an entry like a followed link, which opens a page at its top.
 */
export interface LeftAs {
  leftAs: string;
}
const leftAsOf = (state: unknown): string => (state as Partial<LeftAs> | null)?.leftAs ?? "";

const viewAt = (key: string, view: string) => `${key} ${view}`;
const rowAt = (key: string) => `${key} peek`;

/** The words that were searched in a view as the page of an entry was left; none is "". */
export const keptWords = ({ key, state }: Pick<Location, "key" | "state">, view: string): string =>
  searchedAt.get(viewAt(key, view)) ?? searchedAt.get(viewAt(leftAsOf(state), view)) ?? "";

/** An emptied box is kept too: the words of the entry this one was opened as must not come back. */
export const keepWords = (key: string, view: string, words: string) => void searchedAt.set(viewAt(key, view), words);

/** What the person does to move the page themselves: from then on, the page is left where they put it. */
export const TAKE_OVER = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** A page comes in pieces (its rows, its pictures): it is held at its place until its height stood still for this long. */
const CALM_MS = 500;
/** No page is held for longer: one that never stands still, or is shorter than it was, stays where it got to. */
const HOLD_MS = 5000;

/**
 * The place an address shows. Going from one address to another of the same place leaves the page where it is: the list
 * of routines is still there behind a routine that opens over it (/routines/<id>).
 */
export function scrollPlace(pathname: string): string {
  return pathname.startsWith("/routines/") ? "/routines" : pathname;
}

interface Arrival {
  /** Back and Forward are "POP", and so is the first page of a visit; a followed link is "PUSH". */
  type: "POP" | "PUSH" | "REPLACE";
  /** The page shown before is the same place: only what follows ? or # changed. */
  samePlace: boolean;
  hash: string;
  /** Where the page was left, if it was shown before. */
  saved: number | undefined;
}

/** What is known of an entry (`at` in `leftAt`) as it is arrived at; `as`: the earlier entry it is opened as. */
function knownOf(at: string, as: string, type: Arrival["type"]): Pick<Arrival, "type" | "saved"> {
  const own = leftAt.get(at);
  const earlier = own === undefined ? leftAt.get(as) : undefined;
  // The entry's own from now on: going through the tabs quickly, a page is left while it is still held.
  if (earlier !== undefined) leftAt.set(at, earlier);
  // Opened as an earlier entry left it, it counts as a way back.
  return { type: earlier === undefined ? type : "POP", saved: own ?? earlier };
}

/** Where the page was left, when this arrival goes back there. */
function wayBack({ type, hash, saved }: Arrival): number | undefined {
  // A link to a block or a to-do goes to it, also when coming back: the editor scrolls there by itself.
  return type === "POP" && !/^#(block|task)-/.test(hash) ? saved : undefined;
}

/** How far down a page is shown on arriving at it, or null to leave it as it is. */
export function whereToArrive(arrival: Arrival): number | null {
  return wayBack(arrival) ?? (arrival.samePlace ? null : 0);
}

/**
 * For what moves the page to a part of it by itself (a section or a row the address names): whether the page was put
 * back where the person left it, and must stay there. To be asked in an effect, not while drawing: it is decided in a
 * layout effect of the frame around the page, and those all run before the first effect does.
 */
export function wasPutBack(key: string): boolean {
  return putBack.get(key) ?? false;
}

/**
 * Puts what `el` scrolls at `target` (null: it stays where it is) and holds it there while it comes in pieces, until the
 * person takes over. Remembers from then on, under `at`, how far down it is. Returns what ends all that.
 */
function holdAt(el: HTMLElement, target: number | null, at: string): () => void {
  // The next picture that was asked for, while the page is held.
  let frame = 0;
  // What moves the page while it is held is not the person, and is not where they left it.
  const remember = () => {
    if (!frame) leftAt.set(at, el.scrollTop);
  };
  const letGo = () => {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    for (const e of TAKE_OVER) window.removeEventListener(e, letGo, true);
  };
  if (target !== null) {
    const place = target;
    // At once: what pages scroll in scrolls smoothly (index.css), and the page would be seen running there.
    const jump = () => el.scrollTo({ top: place, behavior: "instant" });
    const isThere = () => Math.abs(el.scrollTop - place) <= 1;
    jump();
    if (place > 0) {
      let start: number | undefined;
      let calmSince = 0;
      let height = el.scrollHeight;
      const hold = (now: number) => {
        if (start === undefined) start = calmSince = now;
        if (el.scrollHeight !== height) {
          height = el.scrollHeight;
          calmSince = now;
        }
        if (!isThere()) jump();
        if (now - start >= HOLD_MS || (isThere() && now - calmSince >= CALM_MS)) return letGo();
        frame = requestAnimationFrame(hold);
      };
      frame = requestAnimationFrame(hold);
      for (const e of TAKE_OVER) window.addEventListener(e, letGo, { capture: true, passive: true });
    }
  }
  // Also known when the page is never scrolled. Nothing yet while it is held.
  remember();
  el.addEventListener("scroll", remember, { passive: true });
  return () => {
    letGo();
    el.removeEventListener("scroll", remember);
  };
}

/**
 * For the element the pages scroll in: Back, Forward and a tab of the tab bar show a page where it was left, a followed
 * link opens it at the top.
 */
export function useScrollMemory(scroller: RefObject<HTMLElement | null>): void {
  const { key, pathname, hash, state } = useLocation();
  // Only read when the address changes. What opens over a page and adds an entry to the history (a routine, a reminder)
  // copies the router's state into it, and goes away through Back: for the router that is a "POP" to the entry it is at
  // already. Nobody moved then, so a change of the type alone must not run the effect.
  const navigation = useNavigationType();
  const type = useRef(navigation);
  type.current = navigation;
  const leftAs = useRef("");
  leftAs.current = leftAsOf(state);
  /**
   * The last arrival and what was decided for it. React's strict mode runs the effect twice as the frame is first drawn;
   * by the second time a height is known for the entry, and a first visit would look like a way back.
   */
  const last = useRef<{ key: string; pathname: string; hash: string; target: number | null } | null>(null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const before = last.current;
    let target: number | null;
    if (before && before.key === key && before.pathname === pathname && before.hash === hash) target = before.target;
    else {
      const samePlace = !!before && scrollPlace(before.pathname) === scrollPlace(pathname);
      const arrival: Arrival = { ...knownOf(key, leftAs.current, type.current), samePlace, hash };
      target = whereToArrive(arrival);
      putBack.set(key, wayBack(arrival) !== undefined);
      last.current = { key, pathname, hash, target };
    }

    return holdAt(el, target, key);
  }, [scroller, key, pathname, hash]);
}

/**
 * The same for the box in which a row opened beside its page scrolls, while the panel shows that row. The page has its own
 * place at the same entry of the history: neither moves the other, and `wasPutBack` speaks of the page alone.
 */
export function useRowScrollMemory(scroller: RefObject<HTMLElement | null>): void {
  const { key, state } = useLocation();
  // As for the page, neither is a reason to run the effect.
  const navigation = useNavigationType();
  const type = useRef(navigation);
  type.current = navigation;
  const leftAs = useRef("");
  leftAs.current = leftAsOf(state);
  /** The last arrival and what was decided for it, once (see useScrollMemory). */
  const last = useRef<{ key: string; target: number | null } | null>(null);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (last.current?.key !== key) {
      // A panel that is there already shows the same row. What the address names after # is on the page beside.
      const arrival: Arrival = { ...knownOf(rowAt(key), rowAt(leftAs.current), type.current), samePlace: !!last.current, hash: "" };
      last.current = { key, target: whereToArrive(arrival) };
    }
    return holdAt(el, last.current.target, rowAt(key));
  }, [scroller, key]);
}

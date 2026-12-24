import { useEffect, useRef } from "react";

// Ways to another page while something over the page holds what is not saved yet (a routine that was changed): it would be
// gone with the page without a word. What lies there says so here, and is asked before the app goes anywhere.
//
// What has nothing to lose (a picture, the search) hears of the browser's Back here too: Back closes it, and the page stays.

/** Something over the page that is asked before the page under it changes. */
export interface PageKeeper {
  /** A link is followed: `go` goes there, now or once the person has agreed. Left out by what has nothing to lose. */
  link?: (href: string, go: () => void) => void;
  /**
   * The browser has moved in its history, and nobody else has heard of it yet: true holds that back from the app. `ours`:
   * nobody pressed anything, it is the step forward that was taken for a layer Back has closed.
   */
  moved: (ours: boolean) => boolean;
}

/** The one opened last is at the end, and is the one asked. */
const keepers: PageKeeper[] = [];

/** Returns how to stop being asked. */
export function keepPage(keeper: PageKeeper): () => void {
  keepers.push(keeper);
  return () => {
    const at = keepers.indexOf(keeper);
    if (at >= 0) keepers.splice(at, 1);
  };
}

/** The router numbers the entries of the history. */
const place = () => Number(window.history?.state?.idx);

/** The step forward the browser was asked for and has not taken yet, and the numbers the entry it ends at can have. */
let coming: { steps: number; ends: number[] } | null = null;

/** Takes the browser forward again to the entry with the number `here`. */
function stepForward(here: number) {
  // Back pressed twice at once: the step for the first one is still to come, and counts.
  const from = place() + (coming?.steps ?? 0);
  // At least one: what adds an entry of its own over the page (a routine) gives it the number of the page's, and go(0)
  // would load the app again. An entry the router knows nothing of has no number.
  const steps = Math.max(1, here - from) || 1;
  const step = { steps, ends: [here, from + steps] };
  coming = step;
  // Where there is nothing to go forward to, the browser says nothing, and the next step is the person's.
  setTimeout(() => {
    if (coming === step) coming = null;
  }, 1000);
  window.history.go(steps);
}

/**
 * The browser's Back calls `close` for what lies over the page, and the page stays: the steps the browser took are taken
 * forward again. Forward leads to what was open before, so the app goes there, and this closes too. `on`: false while
 * Back is the page's, because this is on its way out already or holds something typed.
 */
export function useBackCloses(close: () => void, on = true): void {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!on) return;
    const here = place();
    const stop = keepPage({
      moved: (ours) => {
        // The layer that lay over this one is closed, and the browser is back where it was.
        if (ours) return false;
        stop();
        latest.current();
        if (place() > here) return false;
        stepForward(here);
        return true;
      },
    });
    return stop;
  }, [on]);
}

/** Goes to another page of the app, once what lies over this one lets it. */
export function leaveFor(href: string, go: () => void) {
  const keeper = keepers.filter((k) => k.link).at(-1);
  if (keeper?.link) keeper.link(href, go);
  else go();
}

/**
 * Hears of the browser's Back and Forward before the router does, which would take the page away at once. Called before the
 * app is drawn: of the listeners on the window, browsers call the one that was there first.
 */
export function watchHistory() {
  window.addEventListener(
    "popstate",
    (e) => {
      // The layer the step was taken for is gone by now, so what lies under it would take the step for the person's Back.
      const ours = !!coming?.ends.includes(place());
      if (ours) coming = null;
      if (keepers.at(-1)?.moved(ours)) e.stopImmediatePropagation();
    },
    true,
  );
}

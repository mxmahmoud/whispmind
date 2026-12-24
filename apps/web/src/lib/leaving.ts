import { useEffect, useRef } from "react";

// Ways to another page while something over the page holds what is not saved yet (a routine that was changed): it would be
// gone with the page without a word. What lies there says so here, and is asked before the app goes anywhere.
//
// What has nothing to lose (a picture, the search) hears of the browser's Back here too: Back closes it, and the page stays.

/** Something over the page that is asked before the page under it changes. */
export interface PageKeeper {
  /** A link is followed: `go` goes there, now or once the person has agreed. Left out by what has nothing to lose. */
  link?: (href: string, go: () => void) => void;
  /** The browser has moved in its history, and nobody else has heard of it yet: true holds that back from the app. */
  moved: () => boolean;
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
    /** The router numbers the entries of the history. */
    const place = () => Number(window.history?.state?.idx);
    const here = place();
    let closed = false;
    return keepPage({
      moved: () => {
        if (closed) return false;
        closed = true;
        latest.current();
        const now = place();
        if (now > here) return false;
        // At least one: what adds an entry of its own over the page (a routine) gives it the number of the page's, and
        // go(0) would load the app again. An entry the router knows nothing of has no number.
        window.history.go(Math.max(1, here - now) || 1);
        return true;
      },
    });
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
  window.addEventListener("popstate", (e) => keepers.at(-1)?.moved() && e.stopImmediatePropagation(), true);
}

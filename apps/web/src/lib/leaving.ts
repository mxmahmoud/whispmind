// Ways to another page while something over the page holds what is not saved yet (a routine that was changed): it would be
// gone with the page without a word. What lies there says so here, and is asked before the app goes anywhere.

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

import { useEffect, useRef, useState } from "react";

// Where the keyboard goes on when the button just pressed leaves the page with what it changed (a step removed, a run
// deleted): the browser would put the focus back at the top of the page. As the focus of a dialog in lib/dialogFocus.ts.

/** An entry of a list that can take the focus itself (tabIndex -1): its ring shows for the keyboard only. */
export const FOCUS_RING = "outline-none focus-visible:ring-2 focus-visible:ring-blue-500";

/**
 * A part just added, ready to be filled in: its first field. On a touch screen the part itself (which needs
 * tabIndex -1), as a field would bring up the keyboard over it.
 */
export function fieldToFill(part: Element | null | undefined): HTMLElement | null {
  const field = window.matchMedia?.("(hover: hover)").matches ? part?.querySelector<HTMLElement>("input, textarea, select, [role='textbox']") : null;
  return field ?? (part as HTMLElement | null | undefined) ?? null;
}

/** Notes where the focus goes once the change made with it has been drawn: `find` looks for it then. */
export function useNextFocus(): (find: () => HTMLElement | null | undefined) => void {
  const next = useRef<(() => HTMLElement | null | undefined) | null>(null);
  const [, redraw] = useState(0);
  useEffect(() => {
    const find = next.current;
    next.current = null;
    find?.()?.focus();
  });
  return (find) => {
    next.current = find;
    redraw((n) => n + 1);
  };
}

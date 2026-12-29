import { useEffect, useState } from "react";

/** How long an opened menu may wait for what decides about its entries, in milliseconds. */
export const MENU_WAIT_MS = 250;

/**
 * No entry of a menu comes or goes under the finger. A menu is shown (`ready`) once all that decides which entries it has is `known`, or
 * after a moment without the entries that depend on the rest, and keeps those it was shown with until it closes: what is learnt later is
 * for the next time. To be used by what is there only while the menu is open; its Popover takes `waiting={!ready}`.
 */
export function useSettledMenu<T>(now: T, known: boolean): { entries: T; ready: boolean } {
  const [shown, show] = useState<{ entries: T } | null>(null);
  const [late, setLate] = useState(false);
  if (!shown && (known || late)) show({ entries: now });
  useEffect(() => {
    if (shown) return;
    const timer = setTimeout(() => setLate(true), MENU_WAIT_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  return { entries: shown ? shown.entries : now, ready: !!shown };
}

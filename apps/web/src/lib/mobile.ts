import { useSyncExternalStore, type MouseEvent as ReactMouseEvent } from "react";

function useMedia(query: string): boolean {
  const media = window.matchMedia(query);
  return useSyncExternalStore(
    (onChange) => {
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => media.matches,
  );
}

/** Phone-sized screen: the sidebar becomes a drawer and database tables show as cards. */
export const useIsMobile = () => useMedia("(max-width: 767px)");

/** Touch screen without a mouse: no hover, so actions shown on hover stay visible. */
export const useIsTouch = () => useMedia("(hover: none) and (pointer: coarse)");

/** What takes typing: a press on it must focus it. A checkbox, a radio or an input button is pressed, not typed into. */
const TEXT_ENTRY = "textarea, select, [contenteditable='true'], input:not([type='checkbox'], [type='radio'], [type='button'], [type='submit'], [type='reset'])";

/**
 * For a press inside a block of a page (a database, a calendar): on a touch screen, a press anywhere but on a text
 * field would otherwise hand the focus to the editor around the block. A button, a link or a checkbox is no exception:
 * Safari does not focus them, so the focus goes to the nearest focusable element around them, the editor. The press is
 * part of the tap, so the phone opens its keyboard and selects text under whatever the tap opens. The click still
 * happens.
 */
export function keepEditorUnfocused(e: ReactMouseEvent) {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  const target = e.target as HTMLElement;
  // A press in a menu or a popover the block opened elsewhere in the document (React still brings it here) is not
  // the block's: its fields must take the focus.
  if (!e.currentTarget.contains(target)) return;
  // Only a field inside the block: the editor around it is a contenteditable too.
  const field = target.closest?.(TEXT_ENTRY);
  if (field && e.currentTarget.contains(field)) return;
  e.preventDefault();
}

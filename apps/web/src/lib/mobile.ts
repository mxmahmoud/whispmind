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

/**
 * For a press inside a block of a page (a database, a calendar): on a touch screen, a press on plain text or a card
 * that isn't a field, a button or a link would otherwise hand the focus to the editor around the block. The press
 * is part of the tap, so the phone opens its keyboard and selects text under the panel the tap opens.
 */
export function keepEditorUnfocused(e: ReactMouseEvent) {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  const control = (e.target as HTMLElement).closest?.("input, textarea, select, button, a[href], [contenteditable='true'], [tabindex]:not([tabindex='-1'])");
  // Only what is inside the block: the editor around it is a contenteditable too.
  if (control && e.currentTarget.contains(control)) return;
  e.preventDefault();
}

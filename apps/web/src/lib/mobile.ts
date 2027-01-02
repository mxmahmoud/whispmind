import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isPrinting, onPrinting } from "./print";

/**
 * Whether the screen matches a query. While the page is printed the browser gives the size of the paper instead, and an upright
 * sheet is as narrow as a phone. By then it has counted the sheets: what is drawn anew would be cut off after the last of them. So
 * the answer stays the one from before until the printing is over.
 */
function useMedia(query: string): boolean {
  const media = window.matchMedia(query);
  const screen = useRef(media.matches);
  return useSyncExternalStore(
    (onChange) => {
      const offPrinting = onPrinting(onChange);
      media.addEventListener("change", onChange);
      return () => {
        offPrinting();
        media.removeEventListener("change", onChange);
      };
    },
    () => {
      if (!isPrinting()) screen.current = media.matches;
      return screen.current;
    },
  );
}

const PHONE = "(max-width: 767px)";

/** Phone-sized screen: the sidebar becomes a drawer and database tables show as cards. */
export const useIsMobile = () => useMedia(PHONE);
/** The same at the moment of a press, for what is drawn alike on both. */
export const isMobileNow = () => !!window.matchMedia?.(PHONE).matches;

/** Touch screen without a mouse: no hover, so actions shown on hover stay visible. */
export const useIsTouch = () => useMedia("(hover: none) and (pointer: coarse)");

/** Distance between the bottom of the window and the top of the on-screen keyboard. */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * What the person pressed last. The kind of device doesn't tell it: a tablet can have a mouse or a keyboard, and a
 * laptop a touch screen.
 */
let lastPress: "touch" | "mouse" | "key" | null = null;

/** Notes what the person pressed with. A pen counts as a finger: on a tablet, its tap brings up the keyboard too. */
export function notePress(e: { type: string; pointerType?: string }): void {
  lastPress = e.type === "keydown" ? "key" : e.pointerType === "mouse" ? "mouse" : "touch";
}

/** Called once, as the app starts (main.tsx). In the capture phase, so that nothing below can keep a press from being noted. */
export function watchPresses(): void {
  document.addEventListener("pointerdown", notePress, true);
  document.addEventListener("keydown", notePress, true);
}

/**
 * Whether a field takes the focus as it appears, ready to type into: not after a tap, where the keyboard would come up
 * over the list that the field is for. Before the first press, the device decides (see dialogFocus.ts).
 */
export const focusOnOpen = () => (lastPress ? lastPress !== "touch" : !!window.matchMedia?.("(hover: hover)").matches);

/** Whether the last press was a key: what the code gives the focus to then has to show that it has it (see focusCell). */
export const pressedKey = () => lastPress === "key";

/** What takes typing: a press on it must focus it. A checkbox, a radio or an input button is pressed, not typed into. */
const TEXT_ENTRY = "textarea, select, [contenteditable='true'], input:not([type='checkbox'], [type='radio'], [type='button'], [type='submit'], [type='reset'])";

/**
 * For a press inside the editor of a page: a tap on a block that is not text (a database, a button, a widget) would
 * otherwise hand the focus to the editor around the block, unless it is on a text field of the block. A button, a link
 * or a checkbox is no exception: Safari does not focus them, so the focus goes to the nearest focusable element around
 * them, the editor. The press is part of the tap, so the phone opens its keyboard and selects text under whatever the
 * tap opens. The click still happens.
 *
 * Only after a finger or a pen: with a mouse, a press also begins a selection of text or a drag inside the block.
 */
export function keepEditorUnfocused(e: MouseEvent): void {
  if (lastPress !== "touch") return;
  const target = e.target as HTMLElement;
  // The text of the page is the editor's own.
  const block = target.closest?.("[contenteditable]");
  if (!block || block.getAttribute("contenteditable") !== "false") return;
  // On a page that can't be edited no editor takes the focus, and its root says "false" like a block: its text must
  // stay selectable, for a comment.
  if (!block.parentElement?.closest("[contenteditable='true']")) return;
  // Only a field inside the block: the editor around it is a contenteditable too.
  const field = target.closest?.(TEXT_ENTRY);
  if (field && block.contains(field)) return;
  e.preventDefault();
}

/**
 * Ref for the element around a page's editor, which guards every block in it (see keepEditorUnfocused).
 *
 * A listener of the page's own, not React's onMouseDown: a block is drawn through a portal, and React passes its presses
 * on to the component that holds the portals, never to the element around the editor. In the bubble phase, because the
 * editor ignores a press that is prevented already: it must have seen it, to select a block that is tapped.
 */
export function useKeepEditorUnfocused() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.addEventListener("mousedown", keepEditorUnfocused);
    return () => el?.removeEventListener("mousedown", keepEditorUnfocused);
  }, []);
  return ref;
}

/**
 * Ref for the field of a menu that is a list to pick from. The field takes the focus as the menu opens, except after a
 * tap: the menu's panel (Popover) then takes it, so that a keyboard that was up closes, a cell that was being edited is
 * saved, and nothing typed goes into the page behind the menu. A tap on the field brings the keyboard.
 *
 * On a laptop with a touch screen the person may type after the tap: the first key leads into the field.
 */
export function menuField(field: HTMLElement | null): void {
  if (!field) return;
  if (focusOnOpen()) return field.focus();
  const panel = field.closest<HTMLElement>(".nt-pop");
  if (!panel) return;
  panel.focus({ preventScroll: true });
  // Goes with the panel, which leaves the page as the menu closes.
  panel.addEventListener("keydown", (e) => {
    if (e.target !== panel || !field.isConnected) return;
    // Tab goes on to the field by itself and Escape closes the menu; the rest are shortcuts.
    if (e.key === "Tab" || e.key === "Escape" || e.key === "Shift" || e.ctrlKey || e.metaKey || e.altKey) return;
    field.focus();
  });
}

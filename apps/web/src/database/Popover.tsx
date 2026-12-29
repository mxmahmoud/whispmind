import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { focusIsLost, openedFrom } from "../lib/dialogFocus";
import { forInputMethod } from "../lib/focus";
import { pressedKey } from "../lib/mobile";
import { focusCell } from "./gridNav";
import { isRtl } from "../lib/direction";

/** The top of a panel: under its anchor, or above it when there is no room below. */
export function panelTop(anchor: Pick<DOMRect, "top" | "bottom">, height: number, windowHeight: number): number {
  return anchor.bottom + 4 + height > windowHeight ? Math.max(8, anchor.top - height - 4) : anchor.bottom + 4;
}

/**
 * Whether a panel that has grown needs another place: it runs out of the window, or, above its anchor, over it. One
 * that only got smaller stays where it is: a list that shortens as one types must not jump away.
 */
export function outgrown(top: number, height: number, anchor: Pick<DOMRect, "top" | "bottom">, windowHeight: number): boolean {
  const bottom = top + height;
  return bottom > windowHeight || (top < anchor.top && bottom > anchor.top);
}

/**
 * The left of a panel: it begins where its anchor does, or (`end`) ends where its anchor does. In a right-to-left interface (`rtl`) a line
 * begins at the right. Never out of the window.
 */
export function panelLeft(anchor: Pick<DOMRect, "left" | "right">, width: number, windowWidth: number, align: "start" | "end" = "start", rtl = false): number {
  return Math.max(8, Math.min((align === "end") !== rtl ? anchor.right - width : anchor.left, windowWidth - width - 8));
}

/** The side of its anchor a panel is on. */
export type PanelSide = "below" | "above";

/**
 * Where a panel that hugs its anchor goes (see Popover's `hug`), and on which side. It opens as any other does, under
 * the anchor or above it when there is no room below. Once above (`previous`) it stays there and only its top moves, so
 * that its bottom edge stays against the anchor whatever its height; it goes back under the anchor only when it has
 * grown too tall for the room above and there is room below.
 */
export function hugPlace(anchor: Pick<DOMRect, "top" | "bottom">, height: number, windowHeight: number, previous?: PanelSide): { top: number; side: PanelSide } {
  const fitsBelow = anchor.bottom + 4 + height <= windowHeight;
  const fitsAbove = anchor.top - 4 - height >= 8;
  const above = previous === "above" ? fitsAbove || !fitsBelow : !fitsBelow;
  return above ? { top: Math.max(8, anchor.top - height - 4), side: "above" } : { top: anchor.bottom + 4, side: "below" };
}

const SideContext = createContext<PanelSide>("below");
/**
 * The side of its anchor the panel around it is on. Always "below" in a panel that doesn't hug its anchor: content
 * turns around only where the panel follows its height.
 */
export const usePopoverSide = () => useContext(SideContext);

/** A phone or a tablet, where a tap in a field brings up a keyboard over the lower part of the window. */
const touchScreen = () => !!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;

/**
 * Floating panel anchored under an element. Closes on outside click and Escape. Closed with a key, it gives the focus back
 * to its anchor.
 */
export function Popover({
  anchor,
  onClose,
  children,
  width: wanted = 260,
  align = "start",
  hug = false,
  waiting = false,
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  /** `end`: the ends line up (the right edges in English), for a button at the end of its line. */
  align?: "start" | "end";
  /**
   * The content keeps a field against the anchor (see usePopoverSide): opened above, the panel follows its own height,
   * so that its bottom edge stays there while a list gets shorter or longer. Not on a touch screen, where the keyboard
   * would cover a field at the bottom first.
   */
  hug?: boolean;
  /** Its content isn't settled yet (see useSettledMenu): it closes like any other, but isn't seen, and nothing in it can be pressed. */
  waiting?: boolean;
}) {
  // Never wider than a phone screen.
  const width = Math.min(wanted, window.innerWidth - 16);
  const hugging = hug && !touchScreen();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; side: PanelSide } | null>(null);
  const side = useRef<PanelSide | undefined>(undefined);

  useLayoutEffect(() => {
    if (!anchor) return;
    // Another anchor: the side is chosen anew.
    side.current = undefined;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const height = ref.current?.offsetHeight ?? 200;
      const placed = hugging ? hugPlace(r, height, window.innerHeight, side.current) : { top: panelTop(r, height, window.innerHeight), side: "below" as const };
      side.current = placed.side;
      setPos((p) => {
        const left = panelLeft(r, width, window.innerWidth, align, isRtl());
        return p && p.left === left && p.top === placed.top && p.side === placed.side ? p : { left, ...placed };
      });
    };
    place();
    // The browser tells of a new size after it has measured the page and before it draws it: what is set then and there
    // is drawn at once. Left to React's next turn, one frame would show the panel at its old place.
    const placeNow = () => flushSync(place);
    // The anchor can grow while the panel is open (an equation drawn as it is typed): the panel follows it.
    // Only a real element: the block menu anchors to a fixed spot (an object with a rectangle), not observable.
    const observer = typeof ResizeObserver === "undefined" || !(anchor instanceof Element) ? null : new ResizeObserver(placeNow);
    observer?.observe(anchor);
    // The panel itself can grow too (a list that has loaded, a field that opens in it).
    const panel = ref.current;
    const growth =
      typeof ResizeObserver === "undefined" || !panel
        ? null
        : new ResizeObserver(() => {
            // Above, a panel that hugs its anchor follows its height, smaller or larger.
            const follows = hugging && side.current === "above";
            if (follows || outgrown(parseFloat(panel.style.top), panel.offsetHeight, anchor.getBoundingClientRect(), window.innerHeight)) placeNow();
          });
    if (panel) growth?.observe(panel);
    return () => {
      observer?.disconnect();
      growth?.disconnect();
    };
    // Placed anew once it is seen: it may have grown meanwhile.
  }, [anchor, width, align, hugging, waiting]);

  useEffect(() => {
    const panel = ref.current;
    if (!panel || !(anchor instanceof HTMLElement)) return;
    openedFrom(panel, anchor);
    return () => {
      // Only when the focus went with the panel: what opened after it, or the cell it was for, may have it by now. Not after
      // the mouse or a finger: tools that show while they have the focus (over an image) would stay, and Space, to scroll
      // on, would press the anchor.
      if (!panel.isConnected && pressedKey() && focusIsLost()) focusCell(anchor);
    };
  }, [anchor]);

  useEffect(() => {
    // A popover opened from this one (a menu inside a filter) sits later in the page: it is not "outside",
    // and it closes first on Escape.
    const openedLater = (el: Element | null) =>
      !!el && !!ref.current && el !== ref.current && !!(ref.current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (target instanceof Element && openedLater(target.closest(".nt-pop"))) return;
      if (!ref.current || ref.current.contains(target) || anchor?.contains(target)) return;
      // The browser takes the focus from a field in here only after this, when the panel is off the page already and the
      // field no longer hears of it. What is typed there is often saved as the field is left: so it is left now.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && ref.current.contains(focused)) focused.blur();
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || forInputMethod(e)) return;
      const pops = document.querySelectorAll(".nt-pop");
      if (openedLater(pops[pops.length - 1] ?? null)) return;
      // A dialog opened from this panel, and drawn in it, closes first (see useDialogFocus).
      if (ref.current?.querySelector("[role='dialog']")) return;
      // Only this popover closes, not a dialog it sits in.
      e.preventDefault();
      onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }}
      // Can hold the focus when the field of a menu does not take it (see menuField).
      tabIndex={-1}
      data-waiting={waiting || undefined}
      className="nt-pop fixed z-50 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-xl outline-none dark:border-neutral-700 dark:bg-neutral-900"
    >
      <SideContext.Provider value={hugging ? (pos?.side ?? "below") : "below"}>{children}</SideContext.Provider>
    </div>,
    document.body,
  );
}

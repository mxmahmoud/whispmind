import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import { t } from "@whispmind/shared";
import { focusIsLost, keepTab, openedFrom } from "../lib/dialogFocus";
import { forInputMethod } from "../lib/focus";
import { useBackCloses } from "../lib/leaving";
import { pressedKey, useIsMobile, useKeyboardInset } from "../lib/mobile";
import { focusCell } from "./gridNav";
import { dirFor, isRtl } from "../lib/direction";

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

const SideContext = createContext<PanelSide | "sheet">("below");
/**
 * The side of its anchor the panel around it is on. Always "below" in a panel that doesn't hug its anchor: content
 * turns around only where the panel follows its height. "sheet" on a phone, where it comes from below (see Popover's `sheet`).
 */
export const usePopoverSide = () => useContext(SideContext);

/** A phone or a tablet, where a tap in a field brings up a keyboard over the lower part of the window. */
const touchScreen = () => !!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;

/** A popover opened from a panel (a menu inside a filter) sits later in the page: it is not "outside", and closes first. */
const openedLater = (panel: Element | null, el: Element | null | undefined) =>
  !!el && !!panel && el !== panel && !!(panel.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);

/** Closes a panel with Escape, and gives the focus back to its anchor when it was closed with a key. */
function usePanelKeys(ref: RefObject<HTMLElement | null>, anchor: HTMLElement | null, onClose: () => void) {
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
  }, [ref, anchor]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || forInputMethod(e)) return;
      const pops = document.querySelectorAll(".nt-pop");
      if (openedLater(ref.current, pops[pops.length - 1])) return;
      // A dialog opened from this panel, and drawn in it, closes first (see useDialogFocus).
      if (ref.current?.querySelector("[role='dialog']")) return;
      // Only this popover closes, not a dialog it sits in.
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ref, onClose]);
}

interface PopoverProps {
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
}

/**
 * Floating panel anchored under an element. Closes on outside click and Escape. Closed with a key, it gives the focus back
 * to its anchor. `sheet`: its title, where on a phone it comes up from the bottom edge instead, over the full width.
 */
export function Popover({ sheet, ...props }: PopoverProps & { sheet?: string }) {
  return sheet === undefined ? <Floating {...props} /> : <SheetOnPhone title={sheet} {...props} />;
}

function SheetOnPhone({ title, ...props }: PopoverProps & { title: string }) {
  return useIsMobile() ? <Sheet title={title} {...props} /> : <Floating {...props} />;
}

/** Closes with Done, a tap on the page behind, Escape and the phone's Back. It stays above the keyboard. */
function Sheet({ title, anchor, onClose, children }: PopoverProps & { title: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const keyboard = useKeyboardInset();
  usePanelKeys(ref, anchor, onClose);
  useBackCloses(onClose);
  return createPortal(
    // A click goes no further: React would pass it on to the cell, which would open this again. It closes only as it ends, as
    // what is behind would get the rest of it.
    <div onClick={(e) => e.stopPropagation()}>
      <div aria-hidden onClick={onClose} onMouseDown={(e) => e.stopPropagation()} className="nt-backdrop fixed inset-0 z-50 touch-none bg-black/40" data-sheet-beside />
      <div
        ref={ref}
        role="dialog"
        aria-modal
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(e) => e.key === "Tab" && keepTab(e, e.currentTarget)}
        style={{ bottom: keyboard, "--keyboard": `${keyboard}px` } as CSSProperties}
        className="nt-pop nt-sheet fixed inset-x-0 z-50 flex max-h-[calc(100dvh-var(--keyboard)-3rem)] flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] text-sm shadow-2xl outline-none dark:bg-neutral-900"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 ps-4 pe-1 pt-1">
          <h2 dir={dirFor(title)} className="truncate font-medium text-neutral-500">{title}</h2>
          <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded px-3 font-medium text-blue-600 dark:text-blue-400" data-sheet-done>
            {t("common.done")}
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-2">
          <SideContext.Provider value="sheet">{children}</SideContext.Provider>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Floating({ anchor, onClose, children, width: wanted = 260, align = "start", hug = false, waiting = false }: PopoverProps) {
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

  usePanelKeys(ref, anchor, onClose);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (target instanceof Element && openedLater(ref.current, target.closest(".nt-pop"))) return;
      if (!ref.current || ref.current.contains(target) || anchor?.contains(target)) return;
      // The browser takes the focus from a field in here only after this, when the panel is off the page already and the
      // field no longer hears of it. What is typed there is often saved as the field is left: so it is left now.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && ref.current.contains(focused)) focused.blur();
      onClose();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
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

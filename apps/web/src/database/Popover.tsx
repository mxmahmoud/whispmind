import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { openedFrom } from "../lib/dialogFocus";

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

/** Floating panel anchored under an element. Closes on outside click and Escape. */
export function Popover({ anchor, onClose, children, width: wanted = 260 }: { anchor: HTMLElement | null; onClose: () => void; children: ReactNode; width?: number }) {
  // Never wider than a phone screen.
  const width = Math.min(wanted, window.innerWidth - 16);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const top = panelTop(r, ref.current?.offsetHeight ?? 200, window.innerHeight);
      setPos((p) => {
        const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
        return p && p.left === left && p.top === top ? p : { left, top };
      });
    };
    place();
    // The anchor can grow while the panel is open (an equation drawn as it is typed): the panel follows it.
    // Only a real element: the block menu anchors to a fixed spot (an object with a rectangle), not observable.
    const observer = typeof ResizeObserver === "undefined" || !(anchor instanceof Element) ? null : new ResizeObserver(place);
    observer?.observe(anchor);
    // The panel itself can grow too (a list that has loaded, a field that opens in it).
    const panel = ref.current;
    const growth =
      typeof ResizeObserver === "undefined" || !panel
        ? null
        : new ResizeObserver(() => outgrown(parseFloat(panel.style.top), panel.offsetHeight, anchor.getBoundingClientRect(), window.innerHeight) && place());
    if (panel) growth?.observe(panel);
    return () => {
      observer?.disconnect();
      growth?.disconnect();
    };
  }, [anchor, width]);

  useEffect(() => {
    if (ref.current && anchor instanceof HTMLElement) openedFrom(ref.current, anchor);
  }, [anchor]);

  useEffect(() => {
    // A popover opened from this one (a menu inside a filter) sits later in the page: it is not "outside",
    // and it closes first on Escape.
    const openedLater = (el: Element | null) =>
      !!el && !!ref.current && el !== ref.current && !!(ref.current.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (target instanceof Element && openedLater(target.closest(".nt-pop"))) return;
      if (ref.current && !ref.current.contains(target) && !anchor?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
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
      className="nt-pop fixed z-50 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-xl dark:border-neutral-700 dark:bg-neutral-900"
    >
      {children}
    </div>,
    document.body,
  );
}

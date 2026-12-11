import { useEffect, useState, type RefObject } from "react";

/**
 * The nearest element above `el` that scrolls it up and down (the page's main area, the viewer's pages): the one whose
 * edges a margin must widen. Elements that only scroll sideways have no more height than they show.
 */
export function scrollParent(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === "auto" || overflowY === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Whether an element is on the screen or within `margin` pixels of it, above or below, while `enabled`. Seen through
 * the area that scrolls it: an observer of the whole window would clip the element to that area first, margin or not.
 * Without IntersectionObserver, always.
 */
export function useNearScreen(ref: RefObject<Element | null>, margin: number, enabled = true): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), {
      root: scrollParent(el),
      rootMargin: `${margin}px 0px`,
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin, enabled]);
  return enabled && near;
}

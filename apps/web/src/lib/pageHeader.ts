import { useLayoutEffect, type RefObject } from "react";

// The bar at the top of a page stays in view while the page scrolls, and so lies over what goes by under it. How high it is
// is measured and noted on the part that scrolls: a jump to a heading, the caret, and what stands still below the bar stop
// where it ends. A row in the side panel has no such bar over it, though the panel is inside the page (RowPeek.tsx).

/** The height, as a style of the scrolling part and all that is in it (0px where no bar stays in view). */
const HEIGHT = "--page-header-h";
/** Between the bar and what a jump leads to, in pixels. */
const GAP = 8;

/** Notes the height of a page's bar, now and whenever it changes, and marks the bar with data-scrolled once the page is off its top. */
export function usePageHeader(header: RefObject<HTMLElement | null>, on = true) {
  useLayoutEffect(() => {
    const bar = header.current;
    const page = bar?.closest("main");
    if (!on || !bar || !page) return;
    const measure = () => {
      // On a low window it goes with the page (index.css, `low`), and is in nothing's way.
      const height = getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
      page.style.setProperty(HEIGHT, `${height}px`);
      page.style.scrollPaddingTop = height ? `${height + GAP}px` : "";
    };
    // An attribute, not a state: the whole page would be drawn again for a line under the bar.
    const mark = () => void bar.toggleAttribute("data-scrolled", page.scrollTop > 0);
    measure();
    mark();
    page.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", measure);
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    sizes?.observe(bar);
    return () => {
      page.removeEventListener("scroll", mark);
      window.removeEventListener("resize", measure);
      sizes?.disconnect();
      page.style.removeProperty(HEIGHT);
      page.style.scrollPaddingTop = "";
    };
  }, [header, on]);
}

/** How much of the top of the page around an element a bar covers, in pixels. */
export const headerOver = (el: Element | null | undefined): number => (el ? parseFloat(getComputedStyle(el).getPropertyValue(HEIGHT)) || 0 : 0);

/** Where on the screen the page around an element begins to be seen: below its bar. */
export function seenFrom(el: Element): number {
  const height = headerOver(el);
  return height ? (el.closest("main")?.getBoundingClientRect().top ?? 0) + height : 0;
}

/** How high the formatting bar of a touch screen is, which lies over the lower end of the page while something is written (0: none). */
const toolbarHeight = () => document.querySelector<HTMLElement>(".mobile-toolbar")?.offsetHeight ?? 0;

/**
 * For an editor (`dom`: what it is drawn in), which scrolls to the caret by itself and knows nothing of the bars: the caret
 * stops below the page's, and above the formatting bar. Measured at each time, as they come, go and change their height. The
 * keyboard under the formatting bar is not counted: the editor goes by the part of the window that it leaves free.
 */
export function clearOfHeader(dom: () => Element | null | undefined) {
  const sides = (gap: number) => ({
    get top() {
      return gap + headerOver(dom());
    },
    right: gap,
    get bottom() {
      return gap + toolbarHeight();
    },
    left: gap,
  });
  return { scrollThreshold: sides(0), scrollMargin: sides(5) };
}

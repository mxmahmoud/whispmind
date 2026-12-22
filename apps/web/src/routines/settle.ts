/**
 * Puts a part of the overlay's body in its place, and again each time it grows (fields and runs that load late), until the
 * person scrolls, presses or types there. Returns how to stop.
 */
export function settle(part: HTMLElement | null, place: (part: HTMLElement) => void): (() => void) | undefined {
  const body = part?.closest<HTMLElement>("[data-overlay-body]");
  if (!part || !body?.getBoundingClientRect) return undefined;
  let placed = 0;
  const put = () => {
    place(part);
    placed = body.scrollTop;
  };
  put();
  if (typeof ResizeObserver === "undefined") return undefined;
  // When something above it closes at the same moment, the browser moves the body by itself, to keep what it shows in
  // place. That is not the person scrolling.
  body.style.overflowAnchor = "none";
  const grown = new ResizeObserver(() => (body.scrollTop === placed ? put() : stop()));
  const stop = () => {
    grown.disconnect();
    body.style.overflowAnchor = "";
    for (const type of ["pointerdown", "keydown"]) body.removeEventListener(type, stop);
  };
  grown.observe(part);
  for (const type of ["pointerdown", "keydown"]) body.addEventListener(type, stop);
  return stop;
}

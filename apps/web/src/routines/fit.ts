import { useLayoutEffect, useRef, useState } from "react";
import { useIsMobile } from "../lib/mobile";

/**
 * Whether a text is cut where it stands, so that a shorter one can be drawn in its place. Each text is tried once at each
 * width it is given (a phone can be turned and stay in the same layout), before the whole one could be seen cut. A page
 * that can't say how large things are keeps the whole one. `away`: it isn't drawn now, or in less room than it will have
 * again, so that its size says nothing: until then the last answer holds, also for another text.
 */
export function useTight<E extends HTMLElement>(text: string, away = false) {
  const ref = useRef<E>(null);
  const phone = useIsMobile();
  const [width, setWidth] = useState(0);
  const tried = `${phone} ${width} ${text}`;
  const [cut, setCut] = useState<string | null>(null);
  const last = useRef(false);
  if (!away || cut === tried) last.current = cut === tried;
  const tight = last.current;
  // The two layouts draw it in elements of their own.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || away) return undefined;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    return () => resized.disconnect();
  }, [phone, away]);
  useLayoutEffect(() => {
    const el = ref.current;
    // At the width it has now: `width` says so from the next drawing on, and by then it can be away.
    if (el && !tight && !away && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1)) setCut(`${phone} ${el.clientWidth} ${text}`);
  }, [phone, width, text, tight, away]);
  return { ref, tight };
}

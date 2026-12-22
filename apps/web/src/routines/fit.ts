import { useLayoutEffect, useRef, useState } from "react";
import { useIsMobile } from "../lib/mobile";

/**
 * Whether a text is cut where it stands, so that a shorter one can be drawn in its place. Each text is tried once in each
 * layout, before anything is painted. A page that can't say how large things are keeps the whole one. `away`: it isn't
 * drawn now, or in less room than it will have again, so that its size says nothing.
 */
export function useTight<E extends HTMLElement>(text: string, away = false) {
  const ref = useRef<E>(null);
  const tried = `${useIsMobile()} ${text}`;
  const [cut, setCut] = useState<string | null>(null);
  const tight = cut === tried;
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !tight && !away && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1)) setCut(tried);
  }, [tried, tight, away]);
  return { ref, tight };
}

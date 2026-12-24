import { createContext, useContext } from "react";
import type { PageDetail } from "@whispmind/shared";

/**
 * Whether the page around is a compact one (its setting "Compact"). Its look is a matter of style: the page's box has
 * `data-compact`, and classes that begin with `compact:` apply inside it (index.css). This is for what a style can't
 * say: how a widget writes a day, or how many of its rows it shows.
 */
export const CompactPage = createContext(false);
export const useCompact = () => useContext(CompactPage);

/** The page's box: how wide it is, and the room around it. Used for its public view too. */
export function pageBox(page: Partial<Pick<PageDetail, "kind" | "cover" | "fullWidth" | "compact">>): string {
  const width = page.fullWidth ? "max-w-none" : page.kind === "database" ? "max-w-6xl" : "max-w-3xl";
  // The handles beside the blocks need the margin; a touch screen has none.
  if (page.compact) return `mx-auto px-5 pb-4 pt-1 sm:px-12 touch:pb-2 sm:touch:px-6 ${width}`;
  return `mx-auto px-5 pb-24 ${page.cover ? "pt-6" : "pt-8 sm:pt-16"} sm:px-12 ${width} ${page.fullWidth ? "sm:px-24" : ""}`;
}

/** Opening what a run names: a page of this server inside the app, another site only after a question that names it. */
import { t } from "@whispmind/shared";
import { randomId } from "../lib/browser";
import { askConfirm } from "../lib/confirm";
import { leaveFor } from "../lib/leaving";

/**
 * What the router writes into the entries it adds to the history, for one that is added beside it. Without a key, every
 * entry would count as the first one of the visit, and one page would open where another was left (lib/scrollMemory.ts).
 * The number says how many entries of the app lie before this one.
 */
function routerState() {
  const state = window.history.state as { idx?: unknown } | null | undefined;
  return { usr: null, key: randomId(), ...(typeof state?.idx === "number" ? { idx: state.idx + 1 } : {}) };
}

export function goToPage(href: string) {
  leaveFor(href, () => {
    window.history.pushState(routerState(), "", href);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

export function openExternal(url: string) {
  void askConfirm(t("markdown.openExternal", { url }), { confirmLabel: t("common.open") }).then((ok) => ok && window.open(url, "_blank", "noopener,noreferrer"));
}

/** The host of an address, shown beside a link to another site. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

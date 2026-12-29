/** Opening what a run names: a page of this server inside the app, another site only after a question that names it. */
import { t } from "@whispmind/shared";
import { randomId } from "../lib/browser";
import { askConfirm } from "../lib/confirm";
import { leaveFor } from "../lib/leaving";
import { switchServer } from "../lib/whispmindApp";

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

/**
 * For a link to a page of the app that opens in a tab of its own, because something here is not saved yet. The apps for
 * phones have no tabs and would load that page in the place of this one: there it is a way within the app, which asks first.
 */
export function inTabOfItsOwn(href: string) {
  return {
    href,
    target: "_blank",
    rel: "noopener",
    onClick: (e: { preventDefault: () => void }) => {
      if (!switchServer()) return;
      e.preventDefault();
      goToPage(href);
    },
  };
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

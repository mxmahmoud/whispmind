/** Opening what a run names: a page of this server inside the app, another site only after a question that names it. */
import { t } from "@whispmind/shared";
import { askConfirm } from "../lib/confirm";
import { leaveFor } from "../lib/leaving";

export function goToPage(href: string) {
  leaveFor(href, () => {
    window.history.pushState(null, "", href);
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

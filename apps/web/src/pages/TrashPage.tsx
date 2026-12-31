import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { formatMoment, t, type TrashedPage } from "@whispmind/shared";
import { workspaceName } from "../lib/labels";
import { RotateCcw, Trash2, X } from "lucide-react";
import { api } from "../lib/api";
import { useRefreshPages, useWorkspaces } from "../lib/queries";
import { dirFor } from "../lib/direction";
import { changeTrash } from "../lib/trash";
import { pageTitle } from "../lib/tree";
import { Button } from "../components/ui";
import { pageIcon } from "../lib/icons";
import { askConfirm, showAlert } from "../lib/confirm";

/** Only the icon on a phone, and large enough for a finger. */
const action = "touch:min-h-11 touch:min-w-11 max-sm:px-2";

export function TrashPage() {
  const workspaces = useWorkspaces();
  const refresh = useRefreshPages();
  const trash = useQueries({
    queries: (workspaces.data ?? []).map((ws) => ({
      queryKey: ["trash", ws.id],
      queryFn: async () => (await api<{ pages: TrashedPage[] }>(`/workspaces/${ws.id}/trash`)).pages,
    })),
  });
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  /** Why an entry is still there, by its id. */
  const [reasons, setReasons] = useState<ReadonlyMap<string, string>>(new Map());
  const [busy, setBusy] = useState(false);

  const sections = (workspaces.data ?? []).map((ws, i) => ({ ws, pages: trash[i]?.data ?? [] })).filter((s) => s.pages.length > 0);
  // In the order of the lists. One that somebody else restored meanwhile isn't there any more.
  const chosen = sections.flatMap(({ pages }) => pages.filter((p) => ticked.has(p.id)));
  const failed = chosen.filter((p) => reasons.has(p.id)).length;

  const tick = (pages: readonly TrashedPage[], on: boolean) => {
    const next = new Set(ticked);
    for (const { id } of pages) if (on) next.add(id);
    else next.delete(id);
    setTicked(next);
  };

  /**
   * Restores entries, or deletes them for good. What stays keeps its tick, and says why. They go in the order of the lists, the latest first:
   * a page went to the trash after what was in it, so it is back before that.
   */
  async function change(what: "restore" | "delete", pages: readonly TrashedPage[]) {
    setBusy(true);
    const [left, why] = [new Set(ticked), new Map(reasons)];
    try {
      const { failed } = await changeTrash(what, pages.map(({ id }) => id));
      const stays = new Map(failed.map(({ id, reason }) => [id, reason]));
      for (const { id } of pages) {
        why.delete(id);
        if (stays.has(id)) why.set(id, stays.get(id)!);
        else left.delete(id);
      }
    } catch (err) {
      void showAlert(err instanceof Error ? err.message : String(err));
    }
    await refresh();
    setTicked(left);
    setReasons(why);
    setBusy(false);
  }
  async function destroy(pages: readonly TrashedPage[]) {
    const [only] = pages;
    const question = pages.length === 1 ? t("trash.confirmDelete", { title: pageTitle(only!.title) }) : t("trash.confirmDeleteMany", { count: pages.length });
    if (await askConfirm(question, { danger: true })) await change("delete", pages);
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="mb-6 text-2xl font-bold">{t("trash.title")}</h1>
      {sections.length === 0 && <p className="text-neutral-500">{t("trash.empty")}</p>}
      {sections.map(({ ws, pages }) => {
        const on = pages.filter((p) => ticked.has(p.id)).length;
        return (
          <section key={ws.id} className="mb-8">
            <div className="mb-2 flex items-center justify-between gap-2 text-sm text-neutral-500">
              <h2 className="min-w-0 truncate font-medium uppercase tracking-wide">{workspaceName(ws)}</h2>
              <label className="flex shrink-0 cursor-pointer items-center gap-2 px-3 touch:min-h-11">
                {t("table.selectAll")}
                <input
                  type="checkbox"
                  className="size-4 accent-blue-600"
                  checked={on === pages.length}
                  ref={(box) => void (box && (box.indeterminate = on > 0 && on < pages.length))}
                  disabled={busy}
                  onChange={(e) => tick(pages, e.target.checked)}
                />
              </label>
            </div>
            <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {pages.map((p) => (
                <li key={p.id} className={`flex items-center gap-1 pe-2 text-sm sm:pe-3 ${ticked.has(p.id) ? "bg-blue-50/60 dark:bg-blue-950/30" : ""}`} data-trash-entry={p.id}>
                  {/* The whole of the name is its box's label. */}
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 ps-3">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-blue-600"
                      checked={ticked.has(p.id)}
                      disabled={busy}
                      aria-label={t("trash.select", { title: pageTitle(p.title) })}
                      onChange={(e) => tick([p], e.target.checked)}
                    />
                    <span className="min-w-0 sm:truncate">
                      <span dir={dirFor(pageTitle(p.title))} className="max-sm:block max-sm:truncate">
                        {pageIcon(p.icon)} {pageTitle(p.title)}
                      </span>{" "}
                      <span className="text-neutral-400 max-sm:block max-sm:text-xs">
                        <span className="max-sm:hidden">· </span>
                        {t("trash.deletedOn", { date: formatMoment(p.deletedAt) })}
                      </span>
                      {reasons.has(p.id) && <span className="mt-1 block whitespace-normal text-red-600 dark:text-red-400">{reasons.get(p.id)}</span>}
                    </span>
                  </label>
                  <Button variant="ghost" className={action} disabled={busy} onClick={() => void change("restore", [p])} title={t("trash.restore")} aria-label={t("trash.restore")}>
                    <RotateCcw size={14} /> <span className="max-sm:hidden">{t("trash.restore")}</span>
                  </Button>
                  <Button variant="danger" className={action} disabled={busy} onClick={() => void destroy([p])} title={t("trash.deleteForever")} aria-label={t("trash.deleteForever")}>
                    <Trash2 size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {chosen.length > 0 && (
        <div
          role="toolbar"
          aria-label={t("trash.title")}
          className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-x-1 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-sm shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
          data-trash-bar
        >
          <span role="status" className="px-1 font-medium">
            {t("trash.selected", { count: chosen.length })}
          </span>
          {/* On a phone below the count, one beside the other. */}
          <div className="ms-auto flex max-sm:order-1 max-sm:basis-full">
            <Button variant="ghost" className={`max-sm:flex-1 ${action}`} disabled={busy} onClick={() => void change("restore", chosen)}>
              <RotateCcw size={14} /> {t("trash.restore")}
            </Button>
            <Button variant="danger" className={`max-sm:flex-1 ${action}`} disabled={busy} onClick={() => void destroy(chosen)}>
              <Trash2 size={14} /> {t("trash.deleteForever")}
            </Button>
          </div>
          <Button variant="ghost" className={`max-sm:ms-auto ${action}`} disabled={busy} onClick={() => setTicked(new Set())} title={t("common.cancel")} aria-label={t("common.cancel")}>
            <X size={14} />
          </Button>
          {failed > 0 && (
            <p role="alert" className="order-2 basis-full px-1 pb-1 text-red-600 dark:text-red-400">
              {t("trash.failed", { count: failed })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

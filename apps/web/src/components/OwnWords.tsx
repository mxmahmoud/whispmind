import { useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserRoundCheck } from "lucide-react";
import { t, type OutsideMarks, type OutsideMarksTaken } from "@whispmind/shared";
import { api } from "../lib/api";
import { askConfirm, showAlert } from "../lib/confirm";
import { useSession } from "../lib/session";
import { pageTitle } from "../lib/tree";

// Texts from outside make the AI assistant's changes wait. Whoever knows better says so here: of what they import, and of what is there.

/** The tick of an import, off at first: the person wrote it themselves. Not for a guest, whose words are from outside here. */
export function OwnWordsTick({ checked, onChange, disabled }: { checked: boolean; onChange: (own: boolean) => void; disabled?: boolean }) {
  const help = useId();
  if (useSession().user?.role === "guest") return null;
  return (
    <label className="flex items-start gap-2 text-sm" data-own-words>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
        checked={checked}
        disabled={disabled}
        aria-describedby={help}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {t("ownWords.tick")}
        <span id={help} className="block text-xs text-neutral-500">
          {t("ownWords.tickHelp")}
        </span>
      </span>
    </label>
  );
}

const marksKey = (pageId: string) => ["outside-marks", pageId];

/**
 * How many pages and rows from this one down the person can have no longer count as from outside, asked each time a menu opens: 0 without
 * full access to the page, and where there is no assistant for them. `ask`: whether they may change the page at all.
 */
export function useOutsideMarks(pageId: string, ask: boolean): { marks: number; known: boolean } {
  const asks = useSession().user?.role !== "guest" && ask;
  const { data, isFetchedAfterMount } = useQuery({
    queryKey: marksKey(pageId),
    queryFn: () => api<OutsideMarks>(`/pages/${pageId}/outside`),
    enabled: asks,
    refetchOnMount: "always",
  });
  return { marks: (asks && data?.marks) || 0, known: !asks || isFetchedAfterMount };
}

/** The entry of a page's menu that takes the mark off the page and all below it, after a question. `marks`: see useOutsideMarks. */
export function OwnWordsItem({ page, marks, onClose }: { page: { id: string; title: string }; marks: number; onClose: () => void }) {
  const qc = useQueryClient();
  if (!marks) return null;
  const take = async () => {
    onClose();
    const title = pageTitle(page.title);
    const asked = [t("ownWords.ask", { title }), t("ownWords.marked", { count: marks }), t("ownWords.means")].join("\n\n");
    if (!(await askConfirm(asked, { confirmLabel: t("ownWords.confirm"), danger: true }))) return;
    try {
      const { still } = await api<OutsideMarksTaken>(`/pages/${page.id}/outside`, { method: "DELETE" });
      qc.setQueryData<OutsideMarks>(marksKey(page.id), { marks: 0 });
      void showAlert(t(still ? "ownWords.still" : "ownWords.done", { title }));
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => void take()}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-neutral-100 dark:hover:bg-neutral-800"
      data-own-words-item
    >
      <span className="flex w-4 shrink-0 justify-center text-neutral-500">
        <UserRoundCheck size={15} />
      </span>
      {t("ownWords.menu")}
    </button>
  );
}

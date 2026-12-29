import { useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserRoundCheck } from "lucide-react";
import { t, type OutsideMarks, type OutsideMarksTaken } from "@whispmind/shared";
import { aiInfoQuery } from "../ai/hooks";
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

/**
 * The entry of a page's menu that has the page and all below it no longer count as from outside, after a question. For whoever has full
 * access to the page, where something is marked and there is an assistant for them.
 */
export function OwnWordsItem({ page, onClose }: { page: { id: string; title: string }; onClose: () => void }) {
  const qc = useQueryClient();
  const available = !!useQuery(aiInfoQuery).data?.available;
  const queryKey = ["outside-marks", page.id];
  const { data } = useQuery({ queryKey, queryFn: () => api<OutsideMarks>(`/pages/${page.id}/outside`), enabled: available, refetchOnMount: "always" });
  if (!available || !data?.marks) return null;
  const take = async () => {
    onClose();
    const title = pageTitle(page.title);
    const asked = [t("ownWords.ask", { title }), t("ownWords.marked", { count: data.marks }), t("ownWords.means")].join("\n\n");
    if (!(await askConfirm(asked, { confirmLabel: t("ownWords.confirm"), danger: true }))) return;
    try {
      const { still } = await api<OutsideMarksTaken>(`/pages/${page.id}/outside`, { method: "DELETE" });
      void showAlert(t(still ? "ownWords.still" : "ownWords.done", { title }));
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    }
    void qc.invalidateQueries({ queryKey });
  };
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => void take()}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
      data-own-words-item
    >
      <span className="flex w-4 shrink-0 justify-center text-neutral-500">
        <UserRoundCheck size={15} />
      </span>
      {t("ownWords.menu")}
    </button>
  );
}

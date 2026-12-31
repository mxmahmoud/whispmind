import { useId } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserRoundCheck } from "lucide-react";
import { t, type OutsideMarks, type OutsideMarksTaken } from "@whispmind/shared";
import { api } from "../lib/api";
import { askConfirm, showAlert } from "../lib/confirm";
import { useSession } from "../lib/session";
import { pageTitle } from "../lib/tree";
import { Button } from "./ui";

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
const readMarks = (pageId: string) => api<OutsideMarks>(`/pages/${pageId}/outside`);

/**
 * How many pages and rows from this one down the person can have no longer count as from outside, asked each time a menu opens: 0 without
 * full access to the page, and where there is no assistant for them. `ask`: whether they may change the page at all.
 */
export function useOutsideMarks(pageId: string, ask: boolean): { marks: number; known: boolean } {
  const asks = useSession().user?.role !== "guest" && ask;
  const { data, isFetchedAfterMount } = useQuery({
    queryKey: marksKey(pageId),
    queryFn: () => readMarks(pageId),
    enabled: asks,
    refetchOnMount: "always",
  });
  return { marks: (asks && data?.marks) || 0, known: !asks || isFetchedAfterMount };
}

/**
 * Takes the mark off a page and all below it, after a question that says what it means. `marks`: see useOutsideMarks. `onTaken`: it is
 * off, and the button that was pressed goes with it.
 */
function useTakeMarks() {
  const qc = useQueryClient();
  return async (page: { id: string; title: string }, marks: number, onTaken?: () => void) => {
    const title = pageTitle(page.title);
    const asked = [t("ownWords.ask", { title }), t("ownWords.marked", { count: marks }), t("ownWords.means")].join("\n\n");
    if (!(await askConfirm(asked, { confirmLabel: t("ownWords.confirm"), danger: true }))) return;
    try {
      const { still } = await api<OutsideMarksTaken>(`/pages/${page.id}/outside`, { method: "DELETE" });
      onTaken?.();
      qc.setQueryData<OutsideMarks>(marksKey(page.id), { marks: 0 });
      void showAlert(t(still ? "ownWords.still" : "ownWords.done", { title }));
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    }
  };
}

/** The entry of a page's menu that takes the mark off the page and all below it. */
export function OwnWordsItem({ page, marks, onClose }: { page: { id: string; title: string }; marks: number; onClose: () => void }) {
  const take = useTakeMarks();
  if (!marks) return null;
  return (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        onClose();
        void take(page, marks);
      }}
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

/**
 * Under changes of the assistant that rested on texts from outside: the same for each of these pages that has a mark the person may take
 * off, as what rests on them waits again the next time.
 */
export function OwnWordsOffer({ pages, onTaken }: { pages: readonly { id: string; title: string }[]; onTaken: () => void }) {
  const why = useId();
  const take = useTakeMarks();
  const asks = useSession().user?.role !== "guest";
  const read = useQueries({ queries: pages.map(({ id }) => ({ queryKey: marksKey(id), queryFn: () => readMarks(id), enabled: asks, refetchOnMount: "always" as const })) });
  const marked = pages.flatMap((page, i) => (read[i]?.data?.marks ? [{ page, marks: read[i].data.marks }] : []));
  if (!marked.length) return null;
  return (
    <div className="space-y-1" data-own-words-offer>
      <p id={why} className="text-xs text-neutral-600 dark:text-neutral-400">
        {t("ownWords.why")}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {marked.map(({ page, marks }) => (
          <Button
            key={page.id}
            type="button"
            variant="ghost"
            className="max-w-full border border-neutral-300 px-2 py-1 text-xs break-words touch:min-h-11 touch:px-3 touch:text-sm dark:border-neutral-700"
            aria-describedby={why}
            onClick={() => void take(page, marks, onTaken)}
          >
            {t("ownWords.offer", { title: pageTitle(page.title) })}
          </Button>
        ))}
      </div>
    </div>
  );
}

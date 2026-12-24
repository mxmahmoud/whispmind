import { useEffect, useRef, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Redo2, Undo2 } from "lucide-react";
import { t, type AiProposalPreview, type AiRunProposalView, type AiUndoState } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { AI_RUNS_KEY, aiRunKey } from "../lib/live";
import { aiRunsApi, type RunAnswer, type TurnBack } from "./api";

/** The changes of a quick answer as they are now. Under the key of its id, so that a live event reads them again. */
export const changesKey = (answer: string) => [...aiRunKey(answer), "changes"] as const;
/** The changes of the last days, read again with the lists of runs. */
export const RECENT_CHANGES_KEY = [...AI_RUNS_KEY, "changes"] as const;

/** Buttons of a change: easy to press on a touch screen. */
export const SMALL = "px-2 py-1 text-xs touch:min-h-11 touch:px-3 touch:text-sm";

/** What can be done with an applied change now. */
const WAYS: Readonly<Record<AiUndoState, TurnBack | null>> = { ready: "undo", undone: "redo", redone: null, final: null };
export const wayOf = (proposal: Pick<AiRunProposalView, "undo">): TurnBack | null => (proposal.undo ? WAYS[proposal.undo] : null);

/** What the server says of changes takes the place of what was known of them, wherever they are shown. */
export function useNewState(answer: string) {
  const qc = useQueryClient();
  return {
    put: (now: AiRunProposalView[]) => {
      const fresh = (p: AiRunProposalView) => now.find((n) => n.id === p.id) ?? p;
      qc.setQueryData<AiProposalPreview[] | null>(changesKey(answer), (was) => was?.map((c) => ({ ...c, proposal: fresh(c.proposal) })));
      qc.setQueryData<RunAnswer | null>(aiRunKey(answer), (was) => was && { ...was, proposals: was.proposals.map(fresh) });
    },
    /** Reads them again: the previews say what is there now. */
    refresh: () => Promise.all([qc.invalidateQueries({ queryKey: aiRunKey(answer) }), qc.invalidateQueries({ queryKey: AI_RUNS_KEY })]),
  };
}

/**
 * How long the button takes no press once it is there, or has done its work (ms). The second press of a double click would
 * make again what the first one took back, for good, or take back what was applied just where it stands.
 */
const AGAIN_MS = 500;

function TurnButton({ way, all, busy, onPress }: { way: TurnBack; all?: boolean; busy: boolean; onPress: () => Promise<unknown> }) {
  const from = useRef(Infinity);
  useEffect(() => void (from.current = Date.now() + AGAIN_MS), []);
  const press = async () => {
    if (Date.now() < from.current) return;
    from.current = Infinity;
    // Why it failed is said below the button.
    await onPress().catch(() => {});
    from.current = Date.now() + AGAIN_MS;
  };
  const Icon = way === "undo" ? Undo2 : Redo2;
  return (
    <Button
      type="button"
      variant="ghost"
      className={`${SMALL} border border-neutral-300 dark:border-neutral-700`}
      // Not turned off while it works: the same button takes the change back and makes it again, and keeps the focus.
      aria-disabled={busy || undefined}
      onClick={() => void press()}
      data-ai-turn={all ? `${way}-all` : way}
    >
      <Icon size={14} aria-hidden="true" />
      {t(all ? (way === "undo" ? "ai.changes.undoAll" : "ai.changes.redoAll") : way === "undo" ? "ai.changes.undo" : "ai.changes.redo")}
    </Button>
  );
}

/** What could not be taken back, or made again, by name. */
function Left({ names }: { names: readonly string[] }) {
  if (!names.length) return null;
  return (
    <p className="text-xs break-words text-amber-700 dark:text-amber-400" data-ai-left>
      {t("ai.changes.left", { items: names.join(", ") })}
    </p>
  );
}

/** Takes an applied change back, then makes it again; says what became of it. `children`: other buttons, beside its own. */
export function UndoChange({ answer, proposal, children }: { answer: string; proposal: AiRunProposalView; children?: ReactNode }) {
  const line = useRef<HTMLDivElement>(null);
  const { put, refresh } = useNewState(answer);
  const turn = useMutation({
    mutationFn: (way: TurnBack) => aiRunsApi.turnBack(answer, proposal.id, way),
    onSuccess: (now) => {
      put([now.proposal]);
      // The last time: its button goes, and the focus stays with the change.
      if (!wayOf(now.proposal) && line.current?.contains(document.activeElement)) line.current.focus();
    },
    onSettled: refresh,
  });
  const way = wayOf(proposal);
  if (!proposal.undo) return null;
  const said = proposal.undo === "ready" ? null : t(proposal.undo === "redone" ? "ai.changes.redone" : "ai.changes.undone");
  return (
    <div ref={line} tabIndex={-1} className="mt-1 space-y-1 outline-none" data-ai-undo={proposal.undo}>
      <div className="flex flex-wrap items-center gap-2">
        {said && <span className="text-xs font-medium">{said}</span>}
        {way && <TurnButton way={way} busy={turn.isPending} onPress={() => turn.mutateAsync(way)} />}
        {children}
      </div>
      <Left names={proposal.left} />
      <ErrorText error={turn.error} />
    </div>
  );
}

/** One button for several changes of an answer; nothing while there is only one to take back or to make again. */
export function UndoAll({ answer, proposals }: { answer: string; proposals: readonly AiRunProposalView[] }) {
  const { put, refresh } = useNewState(answer);
  const turn = useMutation({
    mutationFn: (way: TurnBack) => aiRunsApi.turnAllBack(answer, way),
    onSuccess: (now) => put(now.changes.map((c) => c.proposal)),
    onSettled: refresh,
  });
  const can = (way: TurnBack) => proposals.filter((p) => wayOf(p) === way).length;
  const way = can("undo") > 1 ? "undo" : !can("undo") && can("redo") > 1 ? "redo" : null;
  if (!way) return turn.error ? <ErrorText error={turn.error} /> : null;
  return (
    <div className="space-y-1">
      <TurnButton way={way} all busy={turn.isPending} onPress={() => turn.mutateAsync(way)} />
      <ErrorText error={turn.error} />
    </div>
  );
}

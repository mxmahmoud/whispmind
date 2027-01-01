import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redo2, Trash2, Undo2 } from "lucide-react";
import { listText, t, type AiProposalPreview, type AiRunProposalView, type AiStays, type AiUndoState } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { ApiError, isOfflineError, onBack } from "../lib/api";
import { askAgainIn } from "../lib/askServer";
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
export function newState(qc: QueryClient, answer: string) {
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
export const useNewState = (answer: string) => newState(useQueryClient(), answer);

/**
 * After a press whose answer was lost on its way: nobody knows whether it was done. The changes are read again until the
 * server answers, however long it is away, and `known` is told what they are now; meanwhile `lost` is true. `check` begins it,
 * and says whether an error is of that kind.
 */
export function useLostAnswer(answer: string, known: (now: readonly AiRunProposalView[]) => void) {
  const qc = useQueryClient();
  const { put, refresh } = useNewState(answer);
  const [lost, setLost] = useState(false);
  const tell = useRef(known);
  tell.current = known;
  useEffect(() => {
    if (!lost) return;
    let over = false;
    let looking = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      if (looking) return;
      looking = true;
      clearTimeout(timer);
      const now = await aiRunsApi.changes(answer).catch(() => undefined);
      looking = false;
      if (over) return;
      const proposals = now?.map((c) => c.proposal) ?? [];
      // Not reached, or it is at it right now: asked again.
      if (now === undefined || proposals.some((p) => p.status === "applying")) {
        timer = setTimeout(() => void look(), askAgainIn(++tries));
        return;
      }
      qc.setQueryData(changesKey(answer), now);
      put(proposals);
      setLost(false);
      tell.current(proposals);
      void refresh();
    };
    const stop = onBack(() => void look());
    void look();
    return () => {
      over = true;
      clearTimeout(timer);
      stop();
    };
    // Begun once for each answer that is lost.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost, answer]);
  const check = (error: unknown) => {
    const is = isOfflineError(error);
    if (is) setLost(true);
    return is;
  };
  return { lost, check };
}

/** Said while `useLostAnswer` asks. */
export const Checking = () => (
  <p role="status" className="text-xs text-amber-700 dark:text-amber-400" data-ai-lost>
    {t("ai.changes.lost")}
  </p>
);

/** What went wrong was about the state the change had: once it has another one (`state`), it is said no more. */
export function useErrorOf(state: string | null, press: { isError: boolean; reset: () => void }) {
  useEffect(() => {
    if (press.isError) press.reset();
    // Only when the state changes, and not when the error comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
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
    if (busy || Date.now() < from.current) return;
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
      {t("ai.changes.left", { items: listText(names) })}
    </p>
  );
}

/**
 * Why a press failed, unless the change says it itself: that others have added to what should go (see Stays), or that it was
 * undone already, and it is. A browser whose connection broke may have sent the press twice.
 */
function unsaid(error: unknown, { stays, now, pressed }: { stays: readonly AiStays[]; now: TurnBack | null; pressed: TurnBack | undefined }) {
  const code = error instanceof ApiError ? error.code : null;
  return (code === "proposal_stays" && stays.length) || (code === "proposal_undone" && now !== pressed) ? null : error;
}

/**
 * A page or row an undo left, because somebody else has changed it or added to it since: what, what is below it, and a press
 * that moves it to the trash all the same.
 */
function Stays({ answer, proposal, stays, onGone }: { answer: string; proposal: AiRunProposalView; stays: AiStays; onGone: () => void }) {
  const { put, refresh } = useNewState(answer);
  const said = useId();
  const trash = useMutation({
    mutationFn: () => aiRunsApi.trashStays(answer, proposal.id, [stays]),
    onSuccess: (now) => {
      put([now.proposal]);
      onGone();
    },
    onError: (e) => void check(e),
    onSettled: (_now, e) => (isOfflineError(e) ? undefined : refresh()),
  });
  const { lost, check } = useLostAnswer(answer, (all) => {
    trash.reset();
    if (!all.find((p) => p.id === proposal.id)?.stays.some((s) => s.id === stays.id)) onGone();
  });
  const busy = trash.isPending || lost;
  const title = stays.title || t("common.untitled");
  return (
    <div className="space-y-1 text-xs" data-ai-stays={stays.id}>
      <p id={said} className="break-words text-amber-700 dark:text-amber-400">
        {/* The others may have taken back what they added: it is still there, and can still go, but not because of them. */}
        {stays.added.length ? t("ai.changes.stays", { title, what: listText(stays.added.map((kind) => t(`ai.changes.stays.${kind}`))) }) : t("ai.changes.left", { items: title })}
        {stays.pages.length > 0 && ` ${t("ai.changes.staysWith", { pages: listText(stays.pages.map((p) => p || t("common.untitled"))) + (stays.more ? ` +${stays.more}` : "") })}`}
      </p>
      {stays.mayTrash && (
        <Button
          type="button"
          variant="ghost"
          className={`${SMALL} border border-neutral-300 dark:border-neutral-700`}
          aria-disabled={busy || undefined}
          aria-describedby={said}
          onClick={() => !busy && trash.mutate()}
          data-ai-trash-stays
        >
          <Trash2 size={14} aria-hidden="true" />
          {t("ai.changes.staysTrash")}
        </Button>
      )}
      {lost ? <Checking /> : <ErrorText error={trash.error} />}
    </div>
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
      stay(now.proposal);
    },
    onError: (e) => void check(e),
    onSettled: (_now, e) => (isOfflineError(e) ? undefined : refresh()),
  });
  /** The last time: its button goes, and the focus stays with the change. */
  const stay = (now: AiRunProposalView) => {
    if (!wayOf(now) && line.current?.contains(document.activeElement)) line.current.focus();
  };
  const { lost, check } = useLostAnswer(answer, (all) => {
    turn.reset();
    const now = all.find((p) => p.id === proposal.id);
    if (now) stay(now);
  });
  useErrorOf(proposal.undo, turn);
  const way = wayOf(proposal);
  if (!proposal.undo) return null;
  const said = proposal.undo === "ready" ? null : t(proposal.undo === "redone" ? "ai.changes.redone" : "ai.changes.undone");
  return (
    <div ref={line} tabIndex={-1} className="mt-1 space-y-1 outline-none" data-ai-undo={proposal.undo}>
      <div className="flex flex-wrap items-center gap-2">
        {said && <span className="text-xs font-medium">{said}</span>}
        {way && <TurnButton way={way} busy={turn.isPending || lost} onPress={() => turn.mutateAsync(way)} />}
        {children}
      </div>
      {/* What is said below in more words isn't named here too. */}
      <Left names={proposal.left.filter((name) => !proposal.stays.some((s) => s.title === name))} />
      {proposal.stays.map((s) => (
        <Stays key={s.id} answer={answer} proposal={proposal} stays={s} onGone={() => line.current?.focus()} />
      ))}
      {lost ? <Checking /> : <ErrorText error={unsaid(turn.error, { stays: proposal.stays, now: way, pressed: turn.variables })} />}
    </div>
  );
}

/** One button for several changes of an answer; none while there is only one to take back or to make again. `children`: other buttons, beside it. */
export function UndoAll({ answer, proposals, children }: { answer: string; proposals: readonly AiRunProposalView[]; children?: ReactNode }) {
  const { put, refresh } = useNewState(answer);
  const turn = useMutation({
    mutationFn: (way: TurnBack) => aiRunsApi.turnAllBack(answer, way),
    onSuccess: (now) => put(now.changes.map((c) => c.proposal)),
    onError: (e) => void check(e),
    onSettled: (_now, e) => (isOfflineError(e) ? undefined : refresh()),
  });
  const { lost, check } = useLostAnswer(answer, () => turn.reset());
  useErrorOf(proposals.map((p) => p.undo).join(), turn);
  const can = (way: TurnBack) => proposals.filter((p) => wayOf(p) === way).length;
  const way = can("undo") > 1 ? "undo" : !can("undo") && can("redo") > 1 ? "redo" : null;
  const said = lost ? <Checking /> : <ErrorText error={unsaid(turn.error, { stays: proposals.flatMap((p) => p.stays), now: way, pressed: turn.variables })} />;
  if (!way && !children) return said;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {way && <TurnButton way={way} all busy={turn.isPending || lost} onPress={() => turn.mutateAsync(way)} />}
        {children}
      </div>
      {said}
    </div>
  );
}

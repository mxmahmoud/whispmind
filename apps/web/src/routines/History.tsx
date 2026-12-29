import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { t, usesAi, type AutomationHold, type AutomationRun, type RoutineDetail, type RoutineRefs } from "@whispmind/shared";
import { canRunAgain, durationText, liveRun } from "../database/automationForm";
import { askConfirm, showAlert } from "../lib/confirm";
import { useSession } from "../lib/session";
import { AiRunLine } from "./AiRunLine";
import { routineErrorText, useApplyHold, useDismissHold, useHolds, useRoutine, useRunRoutine } from "./api";
import { HoldCard, momentText } from "./HoldCard";
import { outcomeText } from "./summary";

const NO_REFS: RoutineRefs = { pages: {}, views: {}, people: {} };

/** The run that was asked for. On its blue the usual grey is too weak, also in the AI run opened there. */
const MARKED = "rounded-md bg-blue-50 [&_.text-neutral-500]:text-neutral-600 dark:bg-blue-950/40 dark:[&_.text-neutral-500]:text-neutral-400";

/** The counts that say a run did part of its work before it failed. */
const DONE = ["rows", "pages", "appended", "updated", "rated", "told"] as const;

/** The counts of what a failed run had done by then, or null. A trial changes nothing by itself, however often it is done. */
function doneBefore({ status, outcome }: AutomationRun): AutomationRun["outcome"] {
  if (status !== "error" || !outcome || outcome.trial) return null;
  const counts = DONE.filter((key) => outcome[key]);
  return counts.length ? Object.fromEntries(counts.map((key) => [key, outcome[key]])) : null;
}

/** A run in words from its codes and counts alone. */
function runText(run: AutomationRun, refs: RoutineRefs): string {
  // The server says no more than that it waits: behind other runs, for the minute between two AI runs of one routine, or for
  // a further try after the forecast or the AI service was away, which may be most of an hour off.
  if (run.status === "queued") return t("routine.history.queued");
  const text = outcomeText(run, refs);
  if (run.status !== "error" || !DONE.some((key) => run.outcome?.[key])) return text;
  const { trial: _trial, ...counts } = run.outcome!;
  return `${text} · ${outcomeText({ status: "ok", reason: null, outcome: counts }, refs)}`;
}

/** When it ran, for how long where that is worth saying, and the row it was about. */
function whenText(run: AutomationRun): string {
  const ms = liveRun(run) ? 0 : (run.durationMs ?? 0);
  return [
    momentText(run.at),
    ...(ms >= 1000 ? [durationText(Math.round(ms / 1000) * 1000)] : []),
    ...(run.rowId ? [run.rowTitle || t("common.untitled")] : []),
  ].join(" · ");
}

/**
 * The results of a routine that wait for its owner's OK. They are the owner's own: nobody else asks for them, and guests
 * have none; nor is it asked where nothing can wait. A run that came to wait since they were read has them read again.
 */
export function useWaiting(id: string | null, detail: RoutineDetail | undefined, mine: boolean) {
  const guest = useSession().user?.role === "guest";
  const { steps = [], runs = [] } = detail?.automation ?? {};
  const held = runs.filter((r) => r.status === "held");
  const holds = useHolds(mine && !guest && detail && !detail.reduced && (usesAi(steps) || held.length > 0) ? id : null);
  const { data, refetch } = holds;
  const unlisted = data ? held.filter((r) => !data.some((h) => h.runId === r.id)).map((r) => r.id).join() : "";
  useEffect(() => {
    // The editor and its history both look: one request is enough.
    if (unlisted) void refetch({ cancelRefetch: false });
  }, [unlisted, refetch]);
  return holds;
}

/**
 * The tab "History" of a saved routine: the results that wait for an OK, then one line for each other run kept. What a
 * run read and wrote is shown to the person it ran as alone; everyone else who sees the routine has codes and counts.
 */
export function History({
  id,
  mine,
  refs = NO_REFS,
  focus,
  trial,
  onRun,
}: {
  id: string;
  /** The routine runs as the person looking at it. */
  mine: boolean;
  /** Names for the places a waiting result would go to. */
  refs?: RoutineRefs;
  /** The run to show: one started a moment ago. Else the address may name one (`?run=`). */
  focus?: string | null;
  /** The trial started from this overlay: while it works, it is said what a trial does. */
  trial?: string | null;
  /** A run was started from here. */
  onRun?: (runId: string) => void;
}) {
  const user = useSession().user;
  const [params] = useSearchParams();
  const query = useRoutine(id);
  const automation = query.data?.automation?.id === id ? query.data.automation : null;
  const reduced = !!query.data?.reduced;
  const runs = automation?.runs ?? [];

  const holds = useWaiting(id, automation ? query.data : undefined, mine);
  // One with a card has no line too; until the cards are there, nothing is drawn for it, to be taken away again.
  const listed = runs.filter((r) => r.status !== "held" || !(holds.data ? holds.data.some((h) => h.runId === r.id) : holds.isLoading));
  const apply = useApplyHold();
  const dismiss = useDismissHold();
  const again = useRunRoutine();
  /** Why the last Apply or Dismiss was refused: above the cards, as the list is read again and the card may be gone. */
  const [refused, setRefused] = useState<string | null>(null);
  /** The run whose AI run is shown. */
  const [shown, setShown] = useState<string | null>(null);

  // The run asked for is brought into sight once, and once more should its card come later.
  const target = focus ?? params.get("run");
  const places = useRef(new Map<string, HTMLElement>());
  const place = (key: string) => (node: HTMLElement | null) => {
    if (node) places.current.set(key, node);
    else places.current.delete(key);
  };
  const found = !target ? null : holds.data?.some((h) => h.runId === target) ? `hold:${target}` : runs.some((r) => r.id === target) ? `run:${target}` : null;
  useEffect(() => {
    const node = found ? places.current.get(found) : undefined;
    const body = node?.closest<HTMLElement>("[data-overlay-body]");
    // Only the body of the overlay scrolls, never the page under it.
    if (node && body) body.scrollTop += node.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
  }, [found]);

  async function decide(hold: AutomationHold, how: "apply" | "dismiss") {
    setRefused(null);
    try {
      if (how === "apply") await apply.mutateAsync({ id, runId: hold.runId, seen: hold.seen });
      else await dismiss.mutateAsync({ id, runId: hold.runId });
    } catch (error) {
      setRefused(routineErrorText(error));
    }
  }

  async function runAgain(run: AutomationRun) {
    // It does every step anew: what it had added is added twice then, and people are told twice.
    const outcome = doneBefore(run);
    if (outcome) {
      const done = outcomeText({ status: "ok", reason: null, outcome }, refs);
      if (!(await askConfirm(t("routine.history.againDone", { done }), { confirmLabel: t("automation.runAgain") }))) return;
    }
    try {
      const started = await again.mutateAsync({ id, runId: run.id });
      if (started) onRun?.(started);
    } catch (error) {
      void showAlert(routineErrorText(error));
    }
  }

  if (!automation)
    return (
      <p className={`p-3 text-sm ${query.error ? "text-red-600 dark:text-red-400" : "text-neutral-500 dark:text-neutral-400"}`}>
        {query.error ? routineErrorText(query.error) : t("common.loading")}
      </p>
    );

  const deciding = apply.isPending || dismiss.isPending;
  const answerOf = (runId: string) =>
    apply.isPending && apply.variables.runId === runId ? "apply" : dismiss.isPending && dismiss.variables.runId === runId ? "dismiss" : null;
  const toggle = (runId: string) => setShown(shown === runId ? null : runId);
  // A failed request for the holds matters only where a run says that one waits.
  const problem = refused ?? (holds.error && runs.some((r) => r.status === "held") ? routineErrorText(holds.error) : null);

  return (
    // The edge of the sentence and the tabs above is that of everything here.
    <div className="space-y-3 px-3 py-2">
      {problem && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}
      {holds.data?.map((hold) => {
        const run = runs.find((r) => r.id === hold.runId);
        return (
          <div key={hold.runId} ref={place(`hold:${hold.runId}`)}>
            <HoldCard
              hold={hold}
              proposed={run?.outcome?.hold?.proposed}
              refs={refs}
              busy={deciding}
              answer={answerOf(hold.runId)}
              aiRunId={run?.aiRunId}
              open={shown === hold.runId}
              onToggle={() => toggle(hold.runId)}
              onApply={() => void decide(hold, "apply")}
              onDismiss={() => void decide(hold, "dismiss")}
            />
          </div>
        );
      })}
      {runs.length === 0 && !holds.data?.length && <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("ai.admin.runsNone")}</p>}
      {listed.length > 0 && (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {listed.map((run) => {
            const live = liveRun(run);
            // Why it failed may name what it read or wrote: for the person it runs as.
            const why = mine && !reduced ? (run.error ?? run.note) : null;
            const marked = run.id === target;
            return (
              <li
                key={run.id}
                ref={place(`run:${run.id}`)}
                className={`-mx-3 px-3 py-2 ${marked ? MARKED : ""}`}
                data-routine-run={run.id}
                data-run-status={run.status}
              >
                <AiRunLine
                  aiRunId={reduced ? null : run.aiRunId}
                  open={shown === run.id}
                  onToggle={() => toggle(run.id)}
                  aside={
                    !reduced &&
                    canRunAgain(automation, run, user) && (
                      <button
                        type="button"
                        // Above what the line covers. As high as a finger on a phone, while what is drawn of it is no higher
                        // than the two lines beside it.
                        className="group/again z-10 inline-flex shrink-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 disabled:cursor-not-allowed disabled:opacity-50 max-md:-my-1 max-md:min-h-11"
                        disabled={again.isPending}
                        onClick={() => void runAgain(run)}
                        data-routine-run-again
                      >
                        <span className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium group-hover/again:bg-neutral-100 dark:border-neutral-700 dark:group-hover/again:bg-neutral-800">
                          {t("automation.runAgain")}
                        </span>
                      </button>
                    )
                  }
                  below={
                    <>
                      {live && (run.id === trial || run.outcome?.trial) && (
                        <p role="status" className="text-xs text-neutral-500 dark:text-neutral-400">
                          {t("routine.trial.note")} {t("routine.trial.working")}
                        </p>
                      )}
                      {why && <p className="text-xs break-words text-neutral-600 dark:text-neutral-400">{why}</p>}
                    </>
                  }
                >
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">{whenText(run)}</p>
                  <p className={`text-sm break-words ${run.status === "error" ? "text-red-600 dark:text-red-400" : ""}`}>
                    {live && <Loader2 size={12} className="me-1 inline animate-spin motion-reduce:animate-none" aria-hidden />}
                    {runText(run, refs)}
                  </p>
                </AiRunLine>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("routine.history.kept")}</p>
    </div>
  );
}

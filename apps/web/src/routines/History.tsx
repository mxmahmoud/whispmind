import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { t, type AutomationHold, type AutomationRun, type RoutineRefs } from "@whispmind/shared";
import { RunCard } from "../ai/RunCard";
import { Button } from "../components/ui";
import { canRunAgain, durationText, liveRun } from "../database/automationForm";
import { showAlert } from "../lib/confirm";
import { useSession } from "../lib/session";
import { routineErrorText, useApplyHold, useDismissHold, useHolds, useRoutine, useRunRoutine } from "./api";
import { HoldCard, momentText } from "./HoldCard";
import { outcomeText } from "./summary";

const NO_REFS: RoutineRefs = { pages: {}, views: {}, people: {} };

/** The counts that say a run did part of its work before it failed. */
const DONE = ["rows", "pages", "appended", "updated", "told"] as const;

/** A run in words from its codes and counts alone. */
function runText(run: AutomationRun): string {
  const text = outcomeText(run);
  if (run.status !== "error" || !DONE.some((key) => run.outcome?.[key])) return text;
  const { trial: _trial, ...counts } = run.outcome!;
  return `${text} · ${outcomeText({ status: "ok", reason: null, outcome: counts })}`;
}

const small = "px-2 py-1 text-xs max-md:min-h-11";

/**
 * The tab "History" of a saved routine: the results that wait for an OK, then one line for each run kept. What a run
 * read and wrote is shown to the person it ran as alone; everyone else who sees the routine has codes and counts.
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

  // Results that wait are the owner's own: nobody else asks for them, and guests have none.
  const holds = useHolds(mine && !reduced && user?.role !== "guest" ? id : null);
  const apply = useApplyHold();
  const dismiss = useDismissHold();
  const again = useRunRoutine();
  /** Why the last Apply or Dismiss was refused: above the cards, as the list is read again and the card may be gone. */
  const [refused, setRefused] = useState<string | null>(null);
  /** The run whose AI run is shown. */
  const [shown, setShown] = useState<string | null>(null);

  // A run that came to wait since the holds were read: read them again, to draw its card.
  const unlisted = holds.data ? runs.filter((r) => r.status === "held" && !holds.data.some((h) => h.runId === r.id)).map((r) => r.id).join() : "";
  const refetch = holds.refetch;
  useEffect(() => {
    if (unlisted) void refetch();
  }, [unlisted, refetch]);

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
  // A failed request for the holds matters only where a run says that one waits.
  const problem = refused ?? (holds.error && runs.some((r) => r.status === "held") ? routineErrorText(holds.error) : null);

  return (
    <div className="space-y-3 px-3 py-2">
      {problem && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {problem}
        </p>
      )}
      {holds.data?.map((hold) => (
        <div key={hold.runId} ref={place(`hold:${hold.runId}`)}>
          <HoldCard
            hold={hold}
            proposed={runs.find((r) => r.id === hold.runId)?.outcome?.hold?.proposed}
            refs={refs}
            busy={deciding}
            onApply={() => void decide(hold, "apply")}
            onDismiss={() => void decide(hold, "dismiss")}
          />
        </div>
      ))}
      {runs.length === 0 ? (
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{t("ai.admin.runsNone")}</p>
      ) : (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {runs.map((run) => {
            const live = liveRun(run);
            const offerAgain = !reduced && canRunAgain(automation, run, user);
            const details = !reduced && run.aiRunId;
            return (
              <li
                key={run.id}
                ref={place(`run:${run.id}`)}
                className={`space-y-1 px-1 py-2 ${run.id === target ? "rounded-md bg-blue-50 dark:bg-blue-950/40" : ""}`}
                data-routine-run={run.id}
                data-run-status={run.status}
              >
                <div className="flex items-baseline gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                      {momentText(run.at)}
                      {run.rowId && ` · ${run.rowTitle || t("common.untitled")}`}
                    </p>
                    <p className={`text-sm break-words ${run.status === "error" ? "text-red-600 dark:text-red-400" : ""}`}>
                      {live && <Loader2 size={12} className="mr-1 inline animate-spin motion-reduce:animate-none" aria-hidden />}
                      {runText(run)}
                    </p>
                  </div>
                  {!live && run.durationMs !== null && <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">{durationText(run.durationMs)}</span>}
                </div>
                {live && (run.id === trial || run.outcome?.trial) && (
                  <p role="status" className="text-xs text-neutral-500 dark:text-neutral-400">
                    {t("routine.trial.note")} {t("routine.trial.working")}
                  </p>
                )}
                {/* Why it failed may name what it read or wrote: for the person it runs as. */}
                {mine && !reduced && (run.error || run.note) && (
                  <p className="text-xs break-words text-neutral-600 dark:text-neutral-400">{run.error ?? run.note}</p>
                )}
                {(offerAgain || details) && (
                  <div className="flex flex-wrap gap-1">
                    {offerAgain && (
                      <Button type="button" variant="ghost" className={small} disabled={again.isPending} onClick={() => void runAgain(run)} data-routine-run-again>
                        {t("automation.runAgain")}
                      </Button>
                    )}
                    {details && (
                      <Button
                        type="button"
                        variant="ghost"
                        className={small}
                        aria-expanded={shown === run.id}
                        onClick={() => setShown(shown === run.id ? null : run.id)}
                        data-ai-run-toggle
                      >
                        {t(shown === run.id ? "automation.aiRunHide" : "automation.aiRunShow")}
                      </Button>
                    )}
                  </div>
                )}
                {shown === run.id && details && (
                  <div data-routine-ai-run>
                    <RunCard runId={details} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("routine.history.kept")}</p>
    </div>
  );
}

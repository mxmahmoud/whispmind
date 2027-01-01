/**
 * "My account › AI activity": what the assistant changed in the last days, to take it back; the setting to have changes
 * made at once; and one's own AI runs, to see how they went, go back to where they came from, stop those under way and
 * delete them, one or all.
 */
import { useId, useRef, type MouseEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AI_UNDO_DAYS, aiRunErrorKey, formatMoment, isOpenAiRun, t, type AiChangeEntry, type AiOwnRun, type AiRunOrigin, type AiRunStatus, type AiRunUsage } from "@whispmind/shared";
import { api } from "../lib/api";
import { AI_RUNS_KEY } from "../lib/live";
import { askConfirm } from "../lib/confirm";
import { focusIsLost } from "../lib/dialogFocus";
import { FOCUS_RING } from "../lib/nextFocus";
import { LineWithHelp } from "../components/HelpSign";
import { Button, ErrorText } from "../components/ui";
import { aiRunsApi } from "./api";
import { ApplyAtOnce } from "./ApplyAtOnce";
import { changeName, Place } from "./ChangeParts";
import { withBelow } from "./changeText";
import { effortName } from "./EffortPicker";
import { AI_INFO_KEY, AI_SEEN_EVENT, aiInfoQuery, SAFETY_POLL_MS } from "./hooks";
import { waitingKey } from "./runState";
import { RECENT_CHANGES_KEY, UndoChange } from "./UndoChange";

/** The most runs GET /api/ai/runs lists at once. */
export const AI_ACTIVITY_LIMIT = 200;

/** A run under way, or one asked to stop that isn't over yet, has its own words. */
export const runStatusText = (run: { status: AiRunStatus; cancelRequested: boolean }) =>
  run.cancelRequested && isOpenAiRun(run.status) ? t("ai.card.stopping") : t(`ai.status.${run.status}`);

/**
 * Why it ended badly or was stopped, or why it waits; null when there is nothing to say. A run that waits goes on by
 * itself. "Stopped" says already that a person stopped it: only another reason is told.
 */
export const runProblemText = (run: { status: AiRunStatus; error: string | null; cancelRequested: boolean }) => {
  if (!run.error) return null;
  // One asked to stop won't go on.
  if (run.status === "waiting") return run.cancelRequested ? null : t(waitingKey(run.error));
  const stopped = run.status === "cancelled" && run.error !== "cancelled";
  return stopped || run.status === "failed" || run.status === "expired" ? t(aiRunErrorKey(run.error)) : null;
};

export const originText = (origin: AiRunOrigin) => t(`ai.origin.${origin}`);

/** A run can be stopped until its result is being handed over. */
export const canStopRun = (run: { status: AiRunStatus; cancelRequested: boolean }) =>
  isOpenAiRun(run.status) && run.status !== "delivering" && !run.cancelRequested;

export const runDate = (iso: string) => formatMoment(iso);

/** The entry of a list a button is in. It takes the focus of a button that goes away once pressed (Stop, Delete). */
export const entryOf = (button: Element) => button.closest<HTMLElement>("li");

/**
 * The person's runs, what was changed for them, and whether the section is worth showing: they may start runs, or have some
 * to delete or changes to take back, also from before AI runs were turned off.
 */
export function useAiActivity() {
  const info = useQuery(aiInfoQuery);
  const runs = useQuery({
    queryKey: [...AI_RUNS_KEY, "activity"],
    queryFn: () => aiRunsApi.list(`limit=${AI_ACTIVITY_LIMIT}`),
    refetchOnMount: "always",
    // Live events refresh it; this is for when they don't come.
    refetchInterval: (query) => (query.state.data?.some((r) => isOpenAiRun(r.status)) ? SAFETY_POLL_MS : false),
  });
  const changes = useQuery({ queryKey: RECENT_CHANGES_KEY, queryFn: aiRunsApi.recentChanges, refetchOnMount: "always" });
  return {
    shown: !!info.data || !!runs.data?.length || !!changes.data?.length,
    /** AI runs are allowed, and changes may be made. */
    on: !!info.data,
    runs: runs.data,
    changes: changes.data,
    usage: info.data?.usage,
  };
}

/**
 * The section of the account. While AI runs are off, or for a guest who may not start any, it has what there is from before:
 * what was changed can still be taken back, and runs can be deleted.
 */
export function MyAiActivity({ activity: { on, runs, changes, usage } }: { activity: ReturnType<typeof useAiActivity> }) {
  return (
    <>
      {on && (
        <div className="mb-6">
          <ApplyAtOnce />
        </div>
      )}
      {changes && (on || changes.length > 0) && <RecentChanges changes={changes} />}
      {(on || !!runs?.length) && <AiActivity runs={runs} usage={usage} />}
    </>
  );
}

/** What the assistant changed for the person in the last days, each with Undo while it can be taken back. */
function RecentChanges({ changes }: { changes: readonly AiChangeEntry[] }) {
  const title = useId();
  return (
    <section aria-labelledby={title} className="mb-6 text-sm last:mb-0" data-ai-recent-changes>
      <h3 id={title} className="mb-1 font-medium">
        {t("ai.changes.recent")}
      </h3>
      <p className="mb-2 text-neutral-600 dark:text-neutral-400">{changes.length ? t("ai.changes.recentHelp", { count: AI_UNDO_DAYS }) : t("ai.changes.recentNone", { count: AI_UNDO_DAYS })}</p>
      {changes.length > 0 && (
        <ul className="max-h-96 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {changes.map(({ answer, question, proposal }) => (
            <li key={proposal.id} className="px-3 py-2">
              <p className="font-medium">
                {changeName(proposal.tool)}
                {withBelow(proposal.along?.pages)}
              </p>
              {proposal.place && <Place place={proposal.place} />}
              {proposal.summary && <p className="break-words text-neutral-600 dark:text-neutral-400">{proposal.summary}</p>}
              <p className="text-xs break-words text-neutral-500 dark:text-neutral-400">
                {proposal.decidedAt && runDate(proposal.decidedAt)}
                {question && <> · {question}</>}
              </p>
              <UndoChange answer={answer} proposal={proposal} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What a run was about, as a link to where it came from while that can be opened. */
function RunName({ run }: { run: AiOwnRun }) {
  const name = run.title ?? originText(run.origin);
  return (
    <p className="line-clamp-2 font-medium break-words">
      {run.pageId ? (
        <Link to={`/page/${encodeURIComponent(run.pageId)}`} className="underline decoration-neutral-400 underline-offset-2">
          {name}
        </Link>
      ) : (
        name
      )}
    </p>
  );
}

export function AiActivity({ runs, usage }: { runs: AiOwnRun[] | undefined; usage?: AiRunUsage }) {
  const qc = useQueryClient();
  /** After a change: the list, any card of the run that is on screen, what is left today and the chat's dot. */
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: AI_RUNS_KEY }),
      qc.invalidateQueries({ queryKey: ["ai-run"] }),
      qc.invalidateQueries({ queryKey: AI_INFO_KEY }),
    ]);
    window.dispatchEvent(new CustomEvent(AI_SEEN_EVENT));
  };
  const stop = useMutation({ mutationFn: (id: string) => aiRunsApi.cancel(id), onSettled: refresh });
  const remove = useMutation({ mutationFn: (id: string) => aiRunsApi.remove(id), onSettled: refresh });
  const removeAll = useMutation({ mutationFn: () => api<{ deleted: number }>("/ai/runs", { method: "DELETE" }), onSettled: refresh });
  const busy = remove.isPending || removeAll.isPending;
  const section = useRef<HTMLDivElement>(null);

  const stopRun = (id: string, e: MouseEvent<HTMLButtonElement>) => {
    entryOf(e.currentTarget)?.focus();
    stop.mutate(id);
  };
  const deleteRun = async (id: string, e: MouseEvent<HTMLButtonElement>) => {
    const entry = entryOf(e.currentTarget);
    if (!(await askConfirm(t("ai.activity.deleteConfirm"), { danger: true, confirmLabel: t("common.delete") }))) return;
    // To the entry while it is deleted, then to the one that takes its place.
    const next = (entry?.nextElementSibling ?? entry?.previousElementSibling) as HTMLElement | null | undefined;
    entry?.focus();
    remove.mutate(id, {
      onSuccess: () => {
        if (focusIsLost() || entry?.contains(document.activeElement)) (next?.isConnected ? next : section.current)?.focus();
      },
    });
  };
  const deleteAll = async () => {
    if (!(await askConfirm(t("ai.activity.deleteAllConfirm"), { danger: true, confirmLabel: t("ai.activity.deleteAll") }))) return;
    section.current?.focus();
    removeAll.mutate();
  };

  return (
    <div ref={section} tabIndex={-1} className={`rounded-lg text-sm ${FOCUS_RING}`} data-ai-activity>
      <p className="mb-3 text-neutral-600 dark:text-neutral-400">
        <LineWithHelp about={t("ai.activity.title")} text={t("ai.activity.help")} more={t("ai.activity.helpMore")} />
      </p>
      {usage && <p className="mb-3 text-neutral-500 dark:text-neutral-400">{t("ai.activity.chatRuns", { used: usage.usedDay, limit: usage.perDay })}</p>}
      {runs && !runs.length && <p className="text-neutral-500 dark:text-neutral-400">{t("ai.activity.none")}</p>}
      {!!runs?.length && (
        <>
          <ul className="max-h-96 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {runs.map((run) => {
              const problem = runProblemText(run);
              return (
                <li
                  key={run.id}
                  tabIndex={-1}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 focus-visible:ring-inset ${FOCUS_RING}`}
                  data-ai-activity-run={run.status}
                >
                  <div className="min-w-0 flex-1 basis-60">
                    <RunName run={run} />
                    <p>
                      {run.title !== null && <>{originText(run.origin)} · </>}
                      {runStatusText(run)}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {runDate(run.createdAt)} · {t("ai.activity.calls", { calls: run.calls, max: run.maxCalls })}
                      {run.effort !== "default" && <> · {t("ai.effort.used", { level: effortName(run.effort) })}</>}
                    </p>
                    {problem && <p className="text-xs break-words text-neutral-500 dark:text-neutral-400">{problem}</p>}
                  </div>
                  {canStopRun(run) && (
                    <Button variant="ghost" disabled={stop.isPending} onClick={(e) => stopRun(run.id, e)} data-ai-activity-stop>
                      {t("ai.card.stop")}
                    </Button>
                  )}
                  <Button variant="danger" disabled={busy} onClick={(e) => void deleteRun(run.id, e)} data-ai-activity-delete>
                    {t("common.delete")}
                  </Button>
                </li>
              );
            })}
          </ul>
          {runs.length >= AI_ACTIVITY_LIMIT && <p className="mt-2 text-neutral-500 dark:text-neutral-400">{t("ai.activity.latest", { count: runs.length })}</p>}
          <Button variant="danger" className="mt-2 -ms-3" disabled={busy} onClick={() => void deleteAll()} data-ai-activity-delete-all>
            {t("ai.activity.deleteAll")}
          </Button>
        </>
      )}
      <ErrorText error={stop.error ?? remove.error ?? removeAll.error} />
    </div>
  );
}

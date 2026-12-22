/**
 * "My account › AI activity": one's own AI runs, to see how they went, go back to where they came from, stop those
 * under way and delete them, one or all.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { aiRunErrorKey, intlLocale, isOpenAiRun, t, type AiOwnRun, type AiRunOrigin, type AiRunStatus, type AiRunUsage } from "@whispmind/shared";
import { api } from "../lib/api";
import { AI_RUNS_KEY } from "../lib/live";
import { askConfirm } from "../lib/confirm";
import { Button, ErrorText } from "../components/ui";
import { aiRunsApi } from "./api";
import { effortName } from "./EffortPicker";
import { AI_INFO_KEY, AI_SEEN_EVENT, aiInfoQuery, SAFETY_POLL_MS } from "./hooks";

/** The most runs GET /api/ai/runs lists at once. */
export const AI_ACTIVITY_LIMIT = 200;

/** A run under way, or one asked to stop that isn't over yet, has its own words. */
export const runStatusText = (run: { status: AiRunStatus; cancelRequested: boolean }) =>
  run.cancelRequested && isOpenAiRun(run.status) ? t("ai.card.stopping") : t(`ai.status.${run.status}`);

/** Why it ended badly, or why it waits; null when there is nothing to say (a stopped run says so already). */
export const runProblemText = (run: { status: AiRunStatus; error: string | null }) =>
  run.error && (run.status === "failed" || run.status === "expired" || run.status === "waiting") ? t(aiRunErrorKey(run.error)) : null;

export const originText = (origin: AiRunOrigin) => t(`ai.origin.${origin}`);

/** A run can be stopped until its result is being handed over. */
export const canStopRun = (run: { status: AiRunStatus; cancelRequested: boolean }) =>
  isOpenAiRun(run.status) && run.status !== "delivering" && !run.cancelRequested;

export const runDate = (iso: string) => new Date(iso).toLocaleString(intlLocale(), { dateStyle: "medium", timeStyle: "short" });

/**
 * The person's runs, and whether the section is worth showing: they may start runs, or have some to delete, also from
 * before AI runs were turned off.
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
  return { shown: !!info.data || !!runs.data?.length, runs: runs.data, usage: info.data?.usage };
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

  return (
    <div className="text-sm" data-ai-activity>
      <p className="mb-3 text-neutral-600 dark:text-neutral-400">{t("ai.activity.help")}</p>
      {usage && <p className="mb-3 text-neutral-500">{t("ai.consent.runs", { used: usage.usedDay, limit: usage.perDay })}</p>}
      {runs && !runs.length && <p className="text-neutral-500">{t("ai.activity.none")}</p>}
      {!!runs?.length && (
        <>
          <ul className="max-h-96 divide-y divide-neutral-200 overflow-y-auto rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {runs.map((run) => {
              const problem = runProblemText(run);
              return (
                <li key={run.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2" data-ai-activity-run={run.status}>
                  <div className="min-w-0 flex-1 basis-60">
                    <RunName run={run} />
                    <p>
                      {run.title !== null && <>{originText(run.origin)} · </>}
                      {runStatusText(run)}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {runDate(run.createdAt)} · {t("ai.activity.calls", { calls: run.calls, max: run.maxCalls })}
                      {run.effort !== "default" && <> · {t("ai.effort.used", { level: effortName(run.effort) })}</>}
                    </p>
                    {problem && <p className="text-xs break-words text-neutral-500">{problem}</p>}
                  </div>
                  {canStopRun(run) && (
                    <Button variant="ghost" disabled={stop.isPending} onClick={() => stop.mutate(run.id)} data-ai-activity-stop>
                      {t("ai.card.stop")}
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={async () => {
                      if (await askConfirm(t("ai.activity.deleteConfirm"), { danger: true, confirmLabel: t("common.delete") })) remove.mutate(run.id);
                    }}
                    data-ai-activity-delete
                  >
                    {t("common.delete")}
                  </Button>
                </li>
              );
            })}
          </ul>
          {runs.length >= AI_ACTIVITY_LIMIT && <p className="mt-2 text-neutral-500">{t("ai.activity.latest", { count: runs.length })}</p>}
          <Button
            variant="danger"
            className="mt-2 -ml-3"
            disabled={busy}
            onClick={async () => {
              if (await askConfirm(t("ai.activity.deleteAllConfirm"), { danger: true, confirmLabel: t("ai.activity.deleteAll") })) removeAll.mutate();
            }}
            data-ai-activity-delete-all
          >
            {t("ai.activity.deleteAll")}
          </Button>
        </>
      )}
      <ErrorText error={stop.error ?? remove.error ?? removeAll.error} />
    </div>
  );
}

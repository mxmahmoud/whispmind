import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { isOpenAiRun } from "@whispmind/shared";
import { AI_RUN_EVENT, aiRunKey } from "../lib/live";
import { aiRunsApi, type AnswerPreviewInput, type RunAnswer } from "./api";
import { runAvailability } from "./availability";
import { runActivity, type RunActivity } from "./runState";

/** Without the live connection, an open run that is on screen is read this often; with it, this is only a safety net. */
export const POLL_MS = 2_000;
export const SAFETY_POLL_MS = 15_000;
const pollMs = () => (typeof EventSource === "undefined" ? POLL_MS : SAFETY_POLL_MS);

/** Sent when a finished run was read, which marks it seen: what shows a dot looks again. */
export const AI_SEEN_EVENT = "whispmind:ai-seen";

const onVisibility = (listener: () => void) => {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
};
/** Whether this tab is on screen. */
const usePageVisible = () =>
  useSyncExternalStore(
    onVisibility,
    () => document.visibilityState !== "hidden",
    () => true,
  );

export const AI_INFO_KEY = ["ai-info"] as const;

/** While a limit blocks runs, it is asked this often whether it still does: an hour or a day passes without any event. */
export const BLOCKED_POLL_MS = 30_000;
/** A run at work sends an event each second: what is left is read again at most this often. */
export const INFO_GAP_MS = 5_000;

export const aiInfoQuery = queryOptions({
  queryKey: AI_INFO_KEY,
  queryFn: aiRunsApi.info,
  staleTime: 30_000,
  // Read again whenever something that offers runs appears: what is left today changes with each question.
  refetchOnMount: "always",
  // Not while the tab is hidden (React Query's default).
  refetchInterval: (query) => (runAvailability(query.state.data).blocked ? BLOCKED_POLL_MS : false),
});

/**
 * Reads the info again after a run moved on, of this tab or of another: one that ends makes room for the next, one
 * that starts takes it. Returns how to stop.
 */
export function followRuns(qc: QueryClient): () => void {
  let timer: number | undefined;
  let readAt = -Infinity;
  const changed = () => {
    // A read already due covers this event too.
    if (timer !== undefined) return;
    timer = window.setTimeout(
      () => {
        timer = undefined;
        readAt = Date.now();
        // Several things on screen follow the runs: they share one request.
        void qc.invalidateQueries({ queryKey: AI_INFO_KEY }, { cancelRefetch: false });
      },
      Math.max(0, readAt + INFO_GAP_MS - Date.now()),
    );
  };
  window.addEventListener(AI_RUN_EVENT, changed);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener(AI_RUN_EVENT, changed);
  };
}

/**
 * Whether the person may start runs, with what, and what is left today, kept up to date while on screen. `data` is null
 * where nothing is offered.
 */
export function useAiInfo() {
  const qc = useQueryClient();
  useEffect(() => followRuns(qc), [qc]);
  return useQuery(aiInfoQuery);
}

/** What a run would do, for the consent. No model is asked. */
export function useRunPreview(input: AnswerPreviewInput | null) {
  return useQuery({
    queryKey: ["ai-preview", input],
    queryFn: () => aiRunsApi.preview(input!),
    enabled: !!input,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * One run of the person's own, kept up to date while it works: the server's live events refetch it, and it is polled
 * as well in case they don't come. Nothing is read while the tab is hidden: reading a finished run marks it seen.
 * `data` is null when the run is gone.
 */
export function useRun(runId: string | null | undefined) {
  const visible = usePageVisible();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: aiRunKey(runId ?? ""),
    queryFn: () => aiRunsApi.run(runId!),
    enabled: !!runId && visible,
    refetchInterval: (q) => {
      const data = q.state.data as RunAnswer | null | undefined;
      return data && isOpenAiRun(data.run.status) ? pollMs() : false;
    },
  });
  const status = query.data?.run.status;
  const was = useRef<{ id: string; status: string } | null>(null);
  useEffect(() => {
    if (!runId || !status) return;
    const open = isOpenAiRun(status);
    const before = was.current?.id === runId ? was.current.status : null;
    if (before === status) return;
    was.current = { id: runId, status };
    // A run that began or ended changes how many are at work and what is left.
    if (open ? !before : !!before) void qc.invalidateQueries({ queryKey: AI_INFO_KEY });
    // Reading a finished run marked it seen: its dot can go.
    if (!open) window.dispatchEvent(new CustomEvent(AI_SEEN_EVENT));
  }, [runId, status, qc]);
  return query;
}

/** Stops a run. The card shows that it was asked until the run is over. */
export function useCancelRun(runId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => aiRunsApi.cancel(runId),
    onSettled: () => void qc.invalidateQueries({ queryKey: aiRunKey(runId) }),
  });
}

/** Reads the person's open and unseen chat runs, and says whether there is something to show a dot for. */
export async function readRunActivity(): Promise<RunActivity> {
  const [open, unseen] = await Promise.all([aiRunsApi.list("origin=chat&open=1&limit=5"), aiRunsApi.list("origin=chat&unseen=1&limit=5")]);
  return runActivity(open, unseen);
}

/** A run at work sends an event each second: the dot looks at most this often. */
export const WATCH_GAP_MS = 3_000;

/**
 * For the dot on the round button, which is drawn while no chat is on screen (so it can't use a hook): `listener` is
 * told at once, then each time it changes, whether a run works or is over and unseen. Returns how to stop watching.
 */
export function watchRuns(listener: (activity: RunActivity) => void): () => void {
  let stopped = false;
  let reading = false;
  let again = false;
  let readAt = 0;
  let timer: number | undefined;
  let last: RunActivity | null = null;

  /** Reads after `wait` ms; a read already due is not put off. */
  let due = Infinity;
  const later = (wait: number) => {
    const at = Math.max(Date.now() + wait, readAt + WATCH_GAP_MS);
    if (stopped || at >= due) return;
    window.clearTimeout(timer);
    due = at;
    timer = window.setTimeout(() => void read(), Math.max(0, at - Date.now()));
  };
  const read = async () => {
    if (stopped) return;
    window.clearTimeout(timer);
    due = Infinity;
    if (reading) return void (again = true);
    reading = true;
    readAt = Date.now();
    try {
      const now = await readRunActivity();
      if (!stopped && (last?.working !== now.working || last.unseen !== now.unseen)) listener((last = now));
    } catch {
      // Offline, or the server is restarting: the next event or visit reads again.
    } finally {
      reading = false;
    }
    if (again) {
      again = false;
      later(0);
    } else if (last?.working) later(pollMs());
  };
  const changed = () => later(0);
  const shown = () => document.visibilityState !== "hidden" && changed();
  window.addEventListener(AI_RUN_EVENT, changed);
  window.addEventListener(AI_SEEN_EVENT, changed);
  document.addEventListener("visibilitychange", shown);
  void read();
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    window.removeEventListener(AI_RUN_EVENT, changed);
    window.removeEventListener(AI_SEEN_EVENT, changed);
    document.removeEventListener("visibilitychange", shown);
  };
}

/** A clock that ticks each second while `on`, for the time shown of a run under way. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [on]);
  return now;
}

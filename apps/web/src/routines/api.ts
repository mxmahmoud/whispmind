import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  isMessageKey,
  t,
  type Automation,
  type AutomationHold,
  type AutomationRun,
  type AutomationSaveInput,
  type MessageKey,
  type RoutineDetail,
} from "@whispmind/shared";
import { hasLiveRun } from "../database/automationForm";
import { api, ApiError } from "../lib/api";

/*
 * The requests of one routine: reading it, saving, switching, running and deleting it, and the results that wait for an
 * OK. The lists have their own requests (listApi.ts); everything here says when they are out of date.
 */

export const routineKey = (id: string) => ["routine", id] as const;
export const holdsKey = (id: string) => ["routine-holds", id] as const;

/** The runs the server keeps. */
const RUNS_KEPT = 20;
/** How often a routine is asked for again while a run of it is at work. */
const LIVE_REFRESH_MS = 5000;

/**
 * The lists that show routines (["routines"], ["routines", databaseId] and the database dialog's ["automations", id]),
 * and this routine.
 */
function refresh(queries: QueryClient, id?: string) {
  const keys = [["routines"], ["automations"], ...(id ? [routineKey(id), holdsKey(id)] : [])];
  return Promise.all(keys.map((queryKey) => queries.invalidateQueries({ queryKey })));
}

export function useRoutine(id: string | null) {
  return useQuery({
    queryKey: routineKey(id ?? ""),
    queryFn: () => api<RoutineDetail>(`/automations/${id}?runs=${RUNS_KEPT}`),
    enabled: !!id,
    // An answer without a routine (an offline copy, a stand-in) must not stop the page.
    refetchInterval: (query) => (query.state.data?.automation && hasLiveRun([query.state.data.automation]) ? LIVE_REFRESH_MS : false),
  });
}

/** What the app already holds of a routine that was opened before. Nothing is asked for. */
export const useOpenedRoutine = (id: string) =>
  useQuery({ queryKey: routineKey(id), queryFn: () => api<RoutineDetail>(`/automations/${id}?runs=${RUNS_KEPT}`), enabled: false }).data;

export interface SaveRoutine {
  /** Null for a new one, which goes to its database, or to the person's own routines. */
  id: string | null;
  databaseId: string | null;
  body: AutomationSaveInput;
}

export function useSaveRoutine() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, databaseId, body }: SaveRoutine) => {
      const path = id ? `/automations/${id}` : databaseId ? `/databases/${databaseId}/automations` : "/automations";
      return (await api<{ automation: Automation }>(path, { method: id ? "PUT" : "POST", body })).automation;
    },
    onSuccess: (automation) => refresh(queries, automation.id),
  });
}

export function useRoutineEnabled() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) =>
      (await api<{ automation: Automation }>(`/automations/${id}/enabled`, { method: "POST", body: { enabled } })).automation,
    onSettled: (_data, _error, { id }) => refresh(queries, id),
  });
}

export interface RunRoutine {
  id: string;
  trial?: boolean;
  runId?: string;
  rowId?: string;
}

/** Runs it now, or tries it. Resolves to the id of the run that was started; null when none was. */
export function useRunRoutine() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: RunRoutine) =>
      (await api<{ run: { id: string } | null }>(`/automations/${id}/run`, { method: "POST", body })).run?.id ?? null,
    onSettled: (_data, _error, { id }) => refresh(queries, id),
  });
}

export function useDeleteRoutine() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/automations/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      // Gone: asking for it again would only answer "not found".
      queries.removeQueries({ queryKey: routineKey(id) });
      queries.removeQueries({ queryKey: holdsKey(id) });
      return refresh(queries);
    },
  });
}

/** The results that wait for the owner's OK. */
export function useHolds(id: string | null) {
  return useQuery({
    queryKey: holdsKey(id ?? ""),
    queryFn: async () => (await api<{ holds: AutomationHold[] }>(`/automations/${id}/holds`)).holds,
    enabled: !!id,
  });
}

export function useApplyHold() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, runId, seen }: { id: string; runId: string; seen: string }) =>
      (await api<{ run: AutomationRun }>(`/automations/${id}/runs/${runId}/apply`, { method: "POST", body: { seen } })).run,
    // Also when refused: the hold was decided, expired or changed, and the list shows which.
    onSettled: (_data, _error, { id }) => refresh(queries, id),
  });
}

export function useDismissHold() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: ({ id, runId }: { id: string; runId: string }) => api<{ ok: true }>(`/automations/${id}/runs/${runId}/dismiss`, { method: "POST" }),
    onSettled: (_data, _error, { id }) => refresh(queries, id),
  });
}

/** The key of the text for a refusal of the server's, by its code. */
export const routineErrorKey = (code: string) => `error.routine.${code}`;

/** What to show for a failed request: what the server said, else the text of its code. */
export function routineErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : String(error);
  if (error.message !== t("common.errorStatus", { status: error.status })) return error.message;
  const key = routineErrorKey(error.code);
  return isMessageKey(key) ? t(key as MessageKey) : error.message;
}

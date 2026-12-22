import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { RoutineRefs, RoutineSummary } from "@whispmind/shared";
import { api } from "../lib/api";
import { isLive } from "./listText";

/** One page of GET /api/automations. */
export interface RoutinePage {
  routines: RoutineSummary[];
  refs: RoutineRefs;
  nextCursor: string | null;
}

/** The prefix of every list: invalidating it refreshes the home page and the lists of databases. */
export const ROUTINES_KEY = ["routines"] as const;
export const routinesKey = (databaseId?: string) => (databaseId ? ([...ROUTINES_KEY, databaseId] as const) : ROUTINES_KEY);

/** How often the list is asked again while a run is on its way. */
const LIVE_REFETCH_MS = 5000;

/** The caller's routines, or those of one database, 50 at a time. */
export function useRoutines(databaseId?: string) {
  return useInfiniteQuery({
    queryKey: routinesKey(databaseId),
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams();
      if (databaseId) query.set("database", databaseId);
      if (pageParam) query.set("cursor", pageParam);
      return api<RoutinePage>(`/automations${query.size ? `?${query}` : ""}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: (query) => (query.state.data?.pages.some((p) => p.routines.some(isLive)) ? LIVE_REFETCH_MS : false),
  });
}

/** A change of one routine. It stays pending until the lists are fresh, so that nothing jumps back in between. */
function useRoutineChange<V>(request: (variables: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: request, onSettled: () => qc.invalidateQueries({ queryKey: ROUTINES_KEY }) });
}

/** Turns one routine on or off. */
export const useRoutineSwitch = () =>
  useRoutineChange(({ id, enabled }: { id: string; enabled: boolean }) => api(`/automations/${id}/enabled`, { method: "POST", body: { enabled } }));

/** Runs one routine now. */
export const useRoutineRun = () => useRoutineChange((id: string) => api(`/automations/${id}/run`, { method: "POST" }));

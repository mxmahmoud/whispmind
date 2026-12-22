import { useInfiniteQuery } from "@tanstack/react-query";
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

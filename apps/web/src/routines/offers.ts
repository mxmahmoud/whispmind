import { useQuery } from "@tanstack/react-query";
import { aiInfoQuery } from "../ai/hooks";
import { api } from "../lib/api";
import { useSession } from "../lib/session";

export interface Offers {
  /** A routine may have a task in words. */
  ai: boolean;
  /** Such a task may search the web. */
  web: boolean;
  /** A routine may depend on the weather forecast. */
  weather: boolean;
}

/**
 * What this server lets this person use in a routine, from the two requests the app makes elsewhere too (and shares
 * the answers of). Undefined until both have answered, so that nothing is offered and then taken back. A request that
 * fails counts as answered with "no".
 */
export function useOffers(): Offers | undefined {
  // Guests have no AI in routines: it isn't asked for them.
  const guest = useSession().user?.role === "guest";
  const info = useQuery({ ...aiInfoQuery, enabled: !guest });
  const policy = useQuery({
    queryKey: ["webhook-policy"],
    queryFn: () => api<{ weather?: boolean }>("/buttons/webhook-policy"),
    staleTime: 60_000,
  });
  if ((!guest && info.isPending) || policy.isPending) return undefined;
  const ai = guest ? null : info.data;
  return { ai: !!ai?.available && !!ai.automations, web: !!ai?.web, weather: !!policy.data?.weather };
}

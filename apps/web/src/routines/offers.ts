import { useQuery } from "@tanstack/react-query";
import type { AiInfo } from "@whispmind/shared";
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
  /** They wrote something about themselves, which a task may go by. */
  about?: boolean;
  /** The server has said that AI in routines is off: only then is it said to anybody. */
  aiOff?: boolean;
  /** The AI runs that all their routines together may start in 24 hours, as far as the server says. */
  aiRunsPerDay?: number;
}

/** Whether an answer says that routines have no AI (null: there is nothing of it here). No answer says nothing. */
const saysOff = (info: AiInfo | null | undefined) => info !== undefined && !(info?.available && info.automations);

/** Whether the server has said that this person's routines run without AI. Guests, who have none, are not told so. */
export function useAiOff(): boolean {
  const guest = useSession().user?.role === "guest";
  const { data } = useQuery({ ...aiInfoQuery, enabled: !guest });
  return !guest && saysOff(data);
}

/** What the server says of the weather; more is in the answer, which the app asks for elsewhere too. */
const policyQuery = {
  queryKey: ["webhook-policy"],
  queryFn: () => api<{ weather?: boolean }>("/buttons/webhook-policy"),
  staleTime: 60_000,
};

/** Whether the server has said that the weather is off. */
export function useWeatherOff(): boolean {
  const { data } = useQuery(policyQuery);
  return !!data && !data.weather;
}

/**
 * What this server lets this person use in a routine, from the two requests the app makes elsewhere too (and shares
 * the answers of). Undefined until both have answered, so that nothing is offered and then taken back. A request that
 * failed says nothing about what is allowed: nothing is hidden for it, and the server refuses what it does not allow.
 */
export function useOffers(): Offers | undefined {
  // Guests have no AI in routines: it isn't asked for them.
  const guest = useSession().user?.role === "guest";
  const info = useQuery({ ...aiInfoQuery, enabled: !guest });
  const policy = useQuery(policyQuery);
  if ((!guest && info.isPending) || policy.isPending) return undefined;
  return {
    ai: !guest && !saysOff(info.data),
    web: !guest && (info.data === undefined || !!info.data?.web),
    weather: !policy.data || !!policy.data.weather,
    aiOff: !guest && saysOff(info.data),
    ...(!guest && info.data?.about ? { about: true } : {}),
    aiRunsPerDay: info.data?.automationsPerDay,
  };
}

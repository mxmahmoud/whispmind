/**
 * What the AI took, in tokens: the assistant plugin adds up what its service counted, per person and day
 * (apps/server/plugins/assistant/usage.js). Shown to each person for themselves, and to administrators for everyone.
 */
import { currentLocale, numberFormat, shiftDate } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";

export interface TokenUse {
  /** Requests to the AI service. */
  calls: number;
  /** Tokens it read, and wrote. */
  in: number;
  out: number;
  /** Those of the read ones that it had kept ready. */
  cached: number;
  /** Requests it gave no whole count for. */
  unknown: number;
}
export interface UsageDay {
  day: string;
  chat: TokenUse;
  runs: TokenUse;
}
/** What a million tokens cost, as administrators typed it. */
export interface TokenPrice {
  in: number;
  out: number;
  sign: string;
}
interface Kept {
  /** For how many days the counts are kept, and the server's day, by which they are counted. */
  kept: number;
  today: string;
}
export type OwnUsage = Kept & { days: UsageDay[] };
export type AllUsage = Kept & { people: { userId: string; days: UsageDay[] }[]; price: TokenPrice | null };

/** The days that are added up for "a month". */
export const MONTH = 30;

/** null: the assistant is turned off. */
const read = <T,>(path: string): Promise<T | null> =>
  api<T>(path).catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
export const ownUsage = () => read<OwnUsage>("/plugins/assistant/usage");
export const allUsage = () => read<AllUsage>("/plugins/assistant/usage/all");

/** The last `count` days added up, today included: both uses, or one of them. */
export function sumOf(days: readonly UsageDay[], today: string, count: number, uses: readonly ("chat" | "runs")[] = ["chat", "runs"]): TokenUse {
  const before = shiftDate(today, -count);
  const sum: TokenUse = { calls: 0, in: 0, out: 0, cached: 0, unknown: 0 };
  for (const one of days) {
    if (one.day <= before) continue;
    for (const use of uses) for (const key of Object.keys(sum) as (keyof TokenUse)[]) sum[key] += one[use][key];
  }
  return sum;
}

/** What these tokens cost at the prices given, with their sign: "$12.34", "12,34 €". Less than one is told more exactly. */
export function costOf(use: Pick<TokenUse, "in" | "out">, price: TokenPrice): string {
  const sum = (use.in * price.in + use.out * price.out) / 1_000_000;
  const amount = numberFormat({ minimumFractionDigits: 2, maximumFractionDigits: sum < 1 ? 4 : 2 }).format(sum);
  if (currentLocale() !== "en") return `${amount}\u00a0${price.sign}`;
  return /\p{L}$/u.test(price.sign) ? `${price.sign}\u00a0${amount}` : price.sign + amount;
}

/** "My account › AI": how much the person's own questions and routines used the AI. No money: the price is the administrators' matter. */
import { useQuery } from "@tanstack/react-query";
import { t } from "@whispmind/shared";
import { WithHelp } from "../components/HelpSign";
import { MONTH, ownUsage, sumOf, type TokenUse } from "./usage";

const used = (use: TokenUse) => t("ai.usage.used", { count: use.calls, in: use.in, out: use.out });

/** Nothing before the first question, nor while the assistant is turned off. */
export function MyUsage() {
  const { data } = useQuery({ queryKey: ["ai-usage"], queryFn: ownUsage, refetchOnMount: "always" });
  if (!data?.days.length) return null;
  const month = sumOf(data.days, data.today, MONTH);
  return (
    <div data-my-usage>
      <WithHelp about={t("ai.usage.title")} more={t("ai.usage.helpMore", { days: data.kept })} className="mb-1">
        <h3 className="font-medium">{t("ai.usage.title")}</h3>
      </WithHelp>
      <p className="text-sm">{t("ai.usage.today", { used: used(sumOf(data.days, data.today, 1)) })}</p>
      <p className="text-sm">{t("ai.usage.month", { days: MONTH, used: used(month) })}</p>
      {month.unknown > 0 && <p className="text-sm text-neutral-600 dark:text-neutral-400">{t("ai.usage.unknown", { count: month.unknown, days: MONTH })}</p>}
      <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{t("ai.usage.help")}</p>
    </div>
  );
}

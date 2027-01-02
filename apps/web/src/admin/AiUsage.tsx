/** "Administration › AI › Tokens": how much each person used the AI, as the service counted it, and about what that cost. */
import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { numberFormat, t, type PublicUser } from "@whispmind/shared";
import { api } from "../lib/api";
import { LineWithHelp, WithHelp } from "../components/HelpSign";
import { ErrorText } from "../components/ui";
import { allUsage, costOf, MONTH, sumOf, type TokenUse, type UsageDay } from "../ai/usage";

export const USAGE_KEY = ["admin", "ai", "usage"] as const;
const WINDOWS = [1, 7, MONTH];

/** Where there is no room for both numbers side by side, the second one goes below: the line breaks after the stroke only. */
const amounts = (use: TokenUse) => (use.calls ? `${numberFormat().format(use.in)}\u00a0/ ${numberFormat().format(use.out)}` : "–");
const cell = "px-3 py-1.5 max-sm:px-2";
/** The names stay in sight while the rest is scrolled sideways, on the table's own ground. */
const ground = "bg-white dark:bg-neutral-900";
const names = `sticky start-0 text-start ${ground}`;

/** Nothing while the assistant is turned off. */
export function AiUsage() {
  const title = useId();
  const [apart, setApart] = useState(false);
  const usage = useQuery({ queryKey: USAGE_KEY, queryFn: allUsage, refetchOnMount: "always" });
  const data = usage.data;
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<{ users: PublicUser[] }>("/admin/users"),
    enabled: !!data?.people.length,
  });
  if (!data) return usage.error ? <ErrorText error={usage.error} /> : null;

  const nameOf = (id: string) => {
    const user = users.data?.users.find((u) => u.id === id);
    return user ? user.name || user.email : "…";
  };
  const everyone = data.people.flatMap((p) => p.days);
  const month = sumOf(everyone, data.today, MONTH);
  // Whoever used the most stands first.
  const people = data.people
    .map((p) => ({ id: p.userId, name: nameOf(p.userId), days: p.days, month: sumOf(p.days, data.today, MONTH) }))
    .sort((a, b) => b.month.in + b.month.out - (a.month.in + a.month.out) || a.name.localeCompare(b.name));
  const cells = (days: UsageDay[], uses?: readonly ("chat" | "runs")[]) =>
    WINDOWS.map((count) => (
      <td key={count} className={`${cell} text-right tabular-nums`}>
        <span dir="ltr">{amounts(sumOf(days, data.today, count, uses))}</span>
      </td>
    ));
  const rows = (id: string, name: string, days: UsageDay[]) => (
    <tbody key={id} className="border-t border-neutral-200 dark:border-neutral-800" data-ai-usage-of={id}>
      <tr>
        <th scope="row" className={`${names} ${cell} max-w-48 font-medium break-words max-sm:max-w-28`}>
          {name}
        </th>
        {cells(days)}
      </tr>
      {apart &&
        (["chat", "runs"] as const).map((use) => (
          <tr key={use} className="text-neutral-600 dark:text-neutral-400" data-ai-usage-use={use}>
            <th scope="row" className={`${names} py-1.5 pe-3 ps-6 font-normal max-sm:pe-2 max-sm:ps-4`}>
              {t(use === "chat" ? "ai.admin.usageChat" : "ai.admin.usageRuns")}
            </th>
            {cells(days, [use])}
          </tr>
        ))}
    </tbody>
  );

  return (
    <div className="mt-6 border-t border-neutral-200 pt-6 text-sm dark:border-neutral-800" data-ai-usage>
      <WithHelp about={t("ai.admin.usage")} more={t("ai.admin.usageHelp", { days: data.kept })} className="mb-2">
        <h3 id={title} className="font-medium">
          {t("ai.admin.usage")}
        </h3>
      </WithHelp>
      {!people.length ? (
        <p className="text-neutral-500 dark:text-neutral-400">{t("ai.admin.usageNone")}</p>
      ) : (
        <>
          <label className="mb-2 flex items-center gap-2 max-md:min-h-11">
            <input type="checkbox" checked={apart} onChange={(e) => setApart(e.target.checked)} data-ai-usage-apart />
            {t("ai.admin.usageApart")}
          </label>
          <div className={`max-h-96 overflow-auto rounded-lg border border-neutral-200 dark:border-neutral-800 ${ground}`}>
            <table className="w-full text-sm" aria-labelledby={title}>
              <thead className="text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th scope="col" className={`${names} ${cell} font-medium`}>
                    {t("ai.admin.usageReadWritten")}
                  </th>
                  {WINDOWS.map((count) => (
                    <th key={count} scope="col" className={`${cell} text-right font-medium`}>
                      {count === 1 ? t("ai.admin.usageToday") : t("ai.admin.usageDays", { count })}
                    </th>
                  ))}
                </tr>
              </thead>
              {/* One person alone is everyone. */}
              {people.length > 1 && rows("all", t("ai.admin.usageEveryone"), everyone)}
              {people.map((p) => rows(p.id, p.name, p.days))}
            </table>
          </div>
          {month.unknown > 0 && (
            <p className="mt-2 text-neutral-600 dark:text-neutral-400" data-ai-usage-unknown>
              {t("ai.usage.unknown", { count: month.unknown, days: MONTH })}
            </p>
          )}
          {data.price && (
            <p className="mt-2" data-ai-usage-price>
              <LineWithHelp
                about={t("ai.admin.usageReadWritten")}
                text={t("ai.admin.usagePriceLine", { sum: costOf(month, data.price), days: MONTH })}
                more={t("ai.admin.usagePrice", { sum: costOf(month, data.price), days: MONTH })}
              />
            </p>
          )}
        </>
      )}
      <ErrorText error={usage.error ?? users.error} />
    </div>
  );
}

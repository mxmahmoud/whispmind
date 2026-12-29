import { columnCalc, t, type DatabaseData, type DatabaseProperty, type DatabaseRow, type DatabaseViewInfo } from "@whispmind/shared";
import { calcFormatProp, calcShort, formatCalc } from "./format";

/**
 * A view's column calculations in one line: in a group's header (when the view asks for it) and on phones, where the
 * table shows cards and no calculation row. Over all the rows given, or as the server computed them for a slice.
 */
export function CalcSummary({ data, view, rows, groupKey, columns, className = "" }: {
  data: DatabaseData;
  view: DatabaseViewInfo | undefined;
  rows: DatabaseRow[];
  /** A group of a grouped table; omitted for the whole view. */
  groupKey?: string;
  /** Visible columns, in their order. */
  columns: { prop: DatabaseProperty }[];
  className?: string;
}) {
  const calcs = view?.config.calculations ?? {};
  const entries = columns.flatMap(({ prop }) => (calcs[prop.id] ? [{ prop, fn: calcs[prop.id]! }] : []));
  if (!entries.length) return null;
  const computed = groupKey === undefined ? data.slice?.calcs : data.slice?.groups?.[groupKey]?.calcs;
  return (
    <span data-calc-summary className={`flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs text-neutral-500 ${className}`}>
      {entries.map(({ prop, fn }) => {
        const result = computed ? (computed[prop.id] ?? null) : columnCalc(data, prop, fn, rows);
        return (
          <span key={prop.id} className="whitespace-nowrap" aria-label={t("table.calcOf", { name: prop.name })}>
            <span className="text-neutral-400">{prop.type === "title" ? calcShort(fn) : `${prop.name} · ${calcShort(fn)}`}</span>{" "}
            <span dir="ltr" className="font-medium tabular-nums text-neutral-800 dark:text-neutral-200">{result ? formatCalc(result, calcFormatProp(data, prop)) : "—"}</span>
          </span>
        );
      })}
    </span>
  );
}

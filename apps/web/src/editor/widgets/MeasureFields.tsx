import { calcFunctionsFor, calcLabel, columnCalcInput, STAT_CALCS, t, type DatabaseData, type StatCalc, type StatMeasure } from "@whispmind/shared";
import { Field, field } from "./shared";

/** Calculations a column offers to a tile (none of the date ones). */
function calcsFor(data: DatabaseData, propertyId: string | null): StatCalc[] {
  if (propertyId === null) return ["count_all"];
  const prop = data.properties.find((p) => p.id === propertyId);
  if (!prop) return [];
  const offered = calcFunctionsFor(columnCalcInput(data, prop, data.rows).type);
  return STAT_CALCS.filter((fn) => offered.includes(fn));
}

export function MeasureFields({ data, measure, onChange }: { data: DatabaseData; measure: StatMeasure; onChange: (m: StatMeasure) => void }) {
  const calcs = calcsFor(data, measure.propertyId);
  return (
    <div className="flex gap-2">
      <Field label={t("widget.statProperty")}>
        <select
          className={field}
          value={measure.propertyId ?? ""}
          onChange={(e) => {
            const propertyId = e.target.value || null;
            const offered = calcsFor(data, propertyId);
            onChange({ propertyId, calc: offered.includes(measure.calc) ? measure.calc : (offered.find((fn) => fn === "sum") ?? offered[0] ?? "count_all") });
          }}
        >
          <option value="">{t("widget.statRows")}</option>
          {data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label={t("widget.statCalc")}>
        <select className={field} value={measure.calc} onChange={(e) => onChange({ ...measure, calc: e.target.value as StatCalc })}>
          {!calcs.includes(measure.calc) && <option value={measure.calc} disabled>{t("widget.valueUnavailable")}</option>}
          {calcs.map((fn) => <option key={fn} value={fn}>{calcLabel(fn)}</option>)}
        </select>
      </Field>
    </div>
  );
}

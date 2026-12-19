import type { NodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { Hash } from "lucide-react";
import {
  calcLabel,
  isComputedVisualProperty,
  statFormats,
  statTileValue,
  STAT_LABEL_MAX,
  t,
  type StatCalc,
  type StatFormat,
  type StatMeasure,
} from "@whispmind/shared";
import { Widget, empty, isPublic } from "../HomeWidgets";
import { DatabaseFields, Field, field, useSettings, useViewRows } from "./shared";
import { MeasureFields } from "./MeasureFields";
import { isStatMeasure, statText } from "./statValue";

const box = "rounded-xl border border-neutral-200 px-4 py-3 dark:border-neutral-800";

/** A number from a database view: a sum, a count, an average… or a ratio of two of them. */
export function StatView({ node, updateAttributes, editor, extension }: NodeViewProps) {
  const a = node.attrs as { databaseId: string | null; viewId: string | null; calc: unknown; propertyId: unknown; ratio: unknown; label: unknown; format: unknown };
  const measure: StatMeasure = isStatMeasure({ calc: a.calc, propertyId: a.propertyId ?? null }) ? { calc: a.calc as StatCalc, propertyId: (a.propertyId as string | null) ?? null } : { calc: "count_all", propertyId: null };
  const ratio = isStatMeasure(a.ratio) ? a.ratio : null;
  const format: StatFormat = (statFormats as readonly string[]).includes(a.format as string) ? (a.format as StatFormat) : "auto";
  const label = typeof a.label === "string" ? a.label : "";
  const editable = editor.isEditable && !isPublic(extension);
  const settings = useSettings();
  const { db, data, rows, invalidView, identityUnavailable, calculationReady, hasComputedFilters, computedFilterUnavailable } = useViewRows(isPublic(extension) ? null : a.databaseId, a.viewId);
  if (isPublic(extension)) return <NodeViewWrapper />;
  const reads = [measure.propertyId, ratio?.propertyId].map((id) => data?.properties.find((p) => p.id === id));
  const computed = hasComputedFilters || reads.some((p) => p && isComputedVisualProperty(p));
  const value = data && !computedFilterUnavailable ? statTileValue(data, rows, measure, ratio) : null;
  const title = label.trim() || (data ? data.title || t("common.untitled") : t("widget.stat"));

  return (
    <Widget name="stat" icon={<Hash size={14} />} title={title} tools={editable && settings.button}>
      {!a.databaseId ? (
        <p className={empty}>{editable ? t("widget.statChoose") : t("calendarBlock.emptyReadOnly")}</p>
      ) : db.isError ? (
        <p className={empty}>🔒 {t("database.private")}</p>
      ) : invalidView ? (
        <p role="alert" data-widget-invalid-view className={empty}>{identityUnavailable ? t("filter.identityUnavailable") : `${t("widget.view")}: ${t("error.notFound")}`}</p>
      ) : !data || (computed && !calculationReady && db.isFetching) ? (
        <p className={empty}>{t("common.loading")}</p>
      ) : !value || value.kind === "unavailable" ? (
        <p role="alert" data-widget-value-unavailable className={empty}>{t("widget.valueUnavailable")}</p>
      ) : (
        <div className={box} data-stat={value.kind === "empty" ? "" : value.kind === "ratio" ? value.value : value.result.value}>
          <span className="block break-words text-3xl font-semibold tabular-nums leading-tight">{statText(value, format, data, measure.propertyId)}</span>
          <span className="mt-1 block text-xs text-neutral-500">
            {measure.propertyId === null ? t("widget.statRows") : calcLabel(measure.calc)}
            {ratio && ` / ${ratio.propertyId === null ? t("widget.statRows") : calcLabel(ratio.calc)}`}
          </span>
        </div>
      )}
      {settings.panel(
        <>
          <Field label={t("widget.label")}>
            <input className={field} value={label} maxLength={STAT_LABEL_MAX} placeholder={data?.title} onChange={(e) => updateAttributes({ label: e.target.value })} />
          </Field>
          <DatabaseFields databaseId={a.databaseId} viewId={a.viewId} onChange={(x) => updateAttributes(x.databaseId ? { ...x, calc: "count_all", propertyId: null, ratio: null } : x)} />
          {data && (
            <>
              <MeasureFields data={data} measure={measure} onChange={(m) => updateAttributes({ calc: m.calc, propertyId: m.propertyId })} />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={!!ratio} onChange={(e) => updateAttributes({ ratio: e.target.checked ? { calc: "count_all", propertyId: null } : null })} />
                {t("widget.statRatio")}
              </label>
              {ratio && <MeasureFields data={data} measure={ratio} onChange={(m) => updateAttributes({ ratio: m })} />}
              <Field label={t("widget.statFormat")}>
                <select className={field} value={format} onChange={(e) => updateAttributes({ format: e.target.value })}>
                  {statFormats.map((f) => <option key={f} value={f}>{t(`widget.statFormat_${f}`)}</option>)}
                </select>
              </Field>
              <p className="text-xs text-neutral-400">{t("widget.viewHelp")}</p>
            </>
          )}
        </>,
      )}
    </Widget>
  );
}

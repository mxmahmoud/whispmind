import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import type { NodeViewProps } from "@tiptap/react";
import { NodeViewWrapper } from "@tiptap/react";
import { BarChart3 } from "lucide-react";
import { chartFunctions, chartGroups, chartDisplayDefaults, METRIC_PERIODS, periodKey, type ChartFunction, type MetricPeriod, type MessageKey, chartEmptyValues, CHART_OTHERS_DEFAULT, CHART_OTHERS_LABEL_MAX, CHART_OTHERS_MAX, CHART_OTHERS_MIN, chartScale, chartColors, chartHeights, chartSorts, chartValueLabels, CHART_TEXT_AUTO, CHART_TEXT_MAX, CHART_TEXT_MIN, CHART_TITLE_MAX, hostRelationProperty, intlLocale, isComputedVisualProperty, nativeChartGroupTypes, orderedOptions, rowsLinkedToHost, t, visualGroupProperty, visualGroupIdentity, visualGroupValue, visualNumericProperty, visualRollupKind, type DatabaseProperty, type DatabaseRow, type DateValue, type ChartColor, type ChartEmptyValues, type ChartHeight, type ChartSort, type ChartValueLabels, type RelatedRow, type VisualRowKeys } from "@whispmind/shared";
import { useUserDirectory } from "../../lib/queries";
import { useCompact } from "../../lib/compact";
import { GoneDatabase } from "../../components/InTrash";
import { pageTitle } from "../../lib/tree";
import { pageIcon } from "../../lib/icons";
import { formatCalc, formatNumber, formatValue, numberFormatOf } from "../../database/format";
import { Widget, empty, isPublic } from "../HomeWidgets";
import { DatabaseFields, Field, OPTION_HEX, PALETTE, field, periodLabel, useSettings, useViewRows } from "./shared";
import { WithHelp } from "../../components/HelpSign";
import { dirFor } from "../../lib/direction";

type Kind = "bar" | "column" | "line" | "donut";
interface Group {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** A whole pixel size within bounds, or null for the automatic size. */
const textSizeOf = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= CHART_TEXT_MIN && n <= CHART_TEXT_MAX ? n : null;
};

interface Display { chartTitle: string; sort: ChartSort; valueLabels: ChartValueLabels; valueAxis: boolean; fromZero: boolean; textSize: number | null; chartHeight: ChartHeight; color: ChartColor; grid: boolean; emptyValues: ChartEmptyValues; others: boolean; othersMaxGroups: number; othersLabel: string }
/** How a measured column is calculated, the period dates are grouped by, and whether the groups add up along the axis. */
interface Series { fn: ChartFunction; period: MetricPeriod; cumulative: boolean }
/** Narrowest step between columns or points before the plot scrolls sideways rather than squeezing them. */
const MIN_STEP_PX = 22;
const CHART_PLOT_PX: Record<ChartHeight, number> = { compact: 120, normal: 170, tall: 260 };
const LINE_HEX = "#2383e2";
/** The size of a chart's text on a compact page. */
const COMPACT_TEXT = 13;
const DATE_TYPES = ["date", "created_time", "last_edited_time"];
const CHART_FN_LABEL: Record<ChartFunction, MessageKey> = { sum: "widget.chartSum", average: "widget.chartAverage", min: "widget.chartMin", max: "widget.chartMax" };

// The grouping a chart without one falls back to: relations were not groupable before, so they never become that default.
const GROUPABLE = (nativeChartGroupTypes as readonly string[]).filter(type => type !== "title" && type !== "relation");
type RollupTargets = Record<string, DatabaseProperty | null>;
function visualFormat(n: number, prop: DatabaseProperty, targets: RollupTargets) {
  const kind = visualRollupKind(prop);
  return kind ? formatCalc({ kind, value: n }, targets[prop.id]) : formatNumber(n, numberFormatOf(prop));
}

/** Keys (with labels and colors) a row falls under, for a grouping column. */
function keysOf(
  row: DatabaseRow,
  prop: DatabaseProperty | undefined,
  people: Record<string, string>,
  targets: RollupTargets,
  related: Record<string, RelatedRow>,
  period: MetricPeriod = "month",
): VisualRowKeys {
  if (!prop) return [{ key: "all", label: t("widget.chartAll") }];
  const v = prop.type === "title" ? row.title : row.values[prop.id];
  const none = { key: "", label: t("widget.chartNone"), order: 1e9 };
  if (isComputedVisualProperty(prop) && v == null) return { empty: true, computed: true };
  if (isComputedVisualProperty(prop) || (prop.type === "number" && v != null)) {
    const scalar = visualGroupValue(prop, v);
    if (!scalar) return null;
    if (scalar.kind === "text" && scalar.value === "") return [none];
    const label = scalar.kind === "number" ? visualFormat(scalar.value, prop, targets) : scalar.kind === "boolean" ? t(scalar.value ? "common.yes" : "common.no") : scalar.value;
    // A numeric zero, text "0" and boolean false stay distinct groups; the type is shown only if their labels collide.
    const typeLabel = prop.type === "formula" && scalar.kind !== "boolean" ? t(scalar.kind === "number" ? "type.number" : "type.text") : undefined;
    return [{ key: visualGroupIdentity(scalar), label, ...(typeLabel ? { typeLabel } : {}), ...(scalar.kind === "boolean" ? { order: scalar.value ? 0 : 1 } : scalar.kind === "number" ? { sortKey: scalar.value } : {}) }];
  }
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length))
    return prop.type === "checkbox" ? [{ key: "no", label: t("common.no"), order: 1 }] : { empty: true, computed: false };
  switch (prop.type) {
    case "select":
    case "status":
    case "multi_select": {
      const ids = Array.isArray(v) ? (v as string[]) : [v as string];
      const options = orderedOptions(prop);
      return ids.map((id) => {
        const i = options.findIndex((o) => o.id === id);
        const o = options[i];
        return o ? { key: id, label: o.name, color: OPTION_HEX[o.color], order: i } : none;
      });
    }
    case "relation":
      // One group per linked row, named by its title; a row linked to several counts in each.
      return [...new Set(v as string[])].map((id) => ({ key: `row:${id}`, label: related[id]?.title || t("common.untitled") }));
    case "checkbox":
      return v ? [{ key: "yes", label: t("common.yes"), order: 0 }] : [{ key: "no", label: t("common.no"), order: 1 }];
    case "person":
    case "created_by":
    case "last_edited_by":
      return (v as string[]).map((id) => ({ key: id, label: people[id] ?? "?" }));
    case "date":
    case "created_time":
    case "last_edited_time": {
      const iso = typeof v === "string" ? v : (v as DateValue).start;
      const key = periodKey(iso, period);
      if (!key) return [none];
      // Keys of a period sort in time: a number for the group order ("2026-Q1" as 20261).
      const order = period === "quarter" ? Number(key.replace("-Q", "")) : Number(key.replaceAll("-", ""));
      return [{ key, label: periodLabel(key, period), order }];
    }
    default: {
      const text = formatValue(prop, v, people);
      return [{ key: text, label: text }];
    }
  }
}

function groups(rows: DatabaseRow[], group: DatabaseProperty | undefined, measure: DatabaseProperty | undefined, people: Record<string, string>, targets: RollupTargets, related: Record<string, RelatedRow>, kind: Kind, display: Display, series: Series): { list: Group[]; leftOut: number } | null {
  const result = chartGroups(rows, measure, row => keysOf(row, group, people, targets, related, series.period), kind === "donut", display.sort, {
    fn: series.fn,
    cumulative: series.cumulative && kind !== "donut",
    emptyValues: display.emptyValues,
    emptyKey: { key: "", label: t("widget.chartNone"), order: 1e9 },
    others: { enabled: display.others, maxGroups: display.othersMaxGroups, label: display.othersLabel.trim() || t("widget.chartOther") },
  });
  return result && { list: result.groups.map((g, i) => ({ ...g, color: g.color ?? PALETTE[i % PALETTE.length]! })), leftOut: result.leftOut };
}

export function ChartView({ node, updateAttributes, editor, extension }: NodeViewProps) {
  const attrs = { ...chartDisplayDefaults, ...(node.attrs as Partial<Display>) } as { databaseId: string | null; viewId: string | null; kind: Kind; groupBy: string | null; measure: string; hostRelation?: string | null; fn?: unknown; period?: unknown; cumulative?: unknown; title?: string } & Display;
  // `title` is where a page made by the upstream project keeps a chart's title: read when `chartTitle` is empty, cleared when the title is edited.
  const display: Display = { chartTitle: attrs.chartTitle || (typeof attrs.title === "string" ? attrs.title.slice(0, CHART_TITLE_MAX) : ""), sort: chartSorts.includes(attrs.sort) ? attrs.sort : "auto",
    valueLabels: chartValueLabels.includes(attrs.valueLabels) ? attrs.valueLabels : "auto", valueAxis: attrs.valueAxis !== false, fromZero: attrs.fromZero !== false,
    textSize: textSizeOf(attrs.textSize), chartHeight: chartHeights.includes(attrs.chartHeight) ? attrs.chartHeight : "normal",
    color: chartColors.includes(attrs.color) ? attrs.color : "auto", grid: attrs.grid !== false,
    emptyValues: chartEmptyValues.includes(attrs.emptyValues) ? attrs.emptyValues : "unavailable", others: attrs.others !== false,
    othersMaxGroups: Number.isInteger(attrs.othersMaxGroups) && attrs.othersMaxGroups >= CHART_OTHERS_MIN && attrs.othersMaxGroups <= CHART_OTHERS_MAX ? attrs.othersMaxGroups : CHART_OTHERS_DEFAULT,
    othersLabel: typeof attrs.othersLabel === "string" ? attrs.othersLabel.slice(0, CHART_OTHERS_LABEL_MAX) : "" };
  // The page this chart is shown in, for "only rows linked to this page".
  const hostPageId = (extension.options as { pageId?: string | null }).pageId ?? null;
  const editable = editor.isEditable && !isPublic(extension);
  const settings = useSettings();
  const { db, data, rows: viewRows, invalidView, identityUnavailable, calculationReady, hasComputedFilters, computedFilterUnavailable } = useViewRows(isPublic(extension) ? null : attrs.databaseId, attrs.viewId);
  const directory = useUserDirectory();
  const people = useMemo(() => Object.fromEntries((directory.data ?? []).map((u) => [u.id, u.name])), [directory.data]);
  const props = useMemo(() => data?.properties ?? [], [data?.properties]);
  const groupProp = attrs.groupBy == null
    ? props.find(p => p.type === "status" || p.type === "select") ?? props.find(p => GROUPABLE.includes(p.type))
    : props.find(p => p.id === attrs.groupBy && visualGroupProperty(p));
  const numberProp = attrs.measure === "count" ? undefined : props.find(p => p.id === attrs.measure && visualNumericProperty(p));
  const hostProp = attrs.hostRelation ? props.find(p => p.id === attrs.hostRelation && hostRelationProperty(p)) : undefined;
  const rows = useMemo(() => (attrs.hostRelation ? (hostProp ? rowsLinkedToHost(viewRows, hostProp, hostPageId) : []) : viewRows), [attrs.hostRelation, hostProp, viewRows, hostPageId]);
  const invalidConfig = (attrs.groupBy != null && !groupProp) || (attrs.measure !== "count" && !numberProp) || (!!attrs.hostRelation && !hostProp);
  const computed = hasComputedFilters || !!(groupProp && isComputedVisualProperty(groupProp)) || !!(numberProp && isComputedVisualProperty(numberProp));
  const series: Series = {
    fn: numberProp && chartFunctions.includes(attrs.fn as ChartFunction) ? (attrs.fn as ChartFunction) : "sum",
    period: METRIC_PERIODS.includes(attrs.period as MetricPeriod) ? (attrs.period as MetricPeriod) : "month",
    cumulative: attrs.cumulative === true,
  };
  const grouped = useMemo(
    () => data && !invalidConfig && !computedFilterUnavailable && (!computed || calculationReady)
      ? groups(rows, groupProp, numberProp, people, data.rollupTargets, data.related, attrs.kind, display, series) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the display settings that change grouping are listed one by one
    [data, rows, groupProp, numberProp, people, attrs.kind, series.fn, series.period, series.cumulative, display.sort, display.emptyValues, display.others, display.othersMaxGroups, display.othersLabel, invalidConfig, computedFilterUnavailable, computed, calculationReady],
  );
  // One chosen color replaces the option/palette colors (a donut keeps one color per slice).
  const single = display.color !== "auto" && attrs.kind !== "donut" ? OPTION_HEX[display.color] : undefined;
  const list = useMemo(() => (single && grouped ? grouped.list.map((g) => ({ ...g, color: single })) : grouped?.list ?? null), [grouped, single]);
  // Rows left out for an empty value are said under the chart, once the chart is set to leave them out.
  const leftOut = display.emptyValues !== "unavailable" ? grouped?.leftOut ?? 0 : 0;
  // Keeps the chart's height while it waits for a fresh calculation, so the page does not jump.
  const body = useRef<HTMLDivElement>(null);
  const lastHeight = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (body.current) lastHeight.current = body.current.offsetHeight;
  });
  const fmt = (n: number) => numberProp && data ? visualFormat(n, numberProp, data.rollupTargets) : n.toLocaleString(intlLocale());
  // Axis ticks are round numbers: same currency/percent format as the property, with only the decimals the ticks need.
  const fmtTick = (n: number, decimals: number) => numberProp && !visualRollupKind(numberProp)
    ? formatNumber(n, { ...numberFormatOf(numberProp), config: { ...numberProp.config, decimals } }) : fmt(n);
  if (isPublic(extension)) return <NodeViewWrapper />;

  const title = data ? (
    <Link to={`/page/${attrs.databaseId}`} className="hover:underline">
      {display.chartTitle.trim() ? <span data-chart-title>{display.chartTitle}</span> : <>{pageIcon(data.icon) ?? "🗃"} {pageTitle(data.title)}</>}
      {!display.chartTitle.trim() && groupProp && <span className="font-normal text-neutral-400"> · {numberProp ? `${numberProp.name} / ${groupProp.name}` : groupProp.name}</span>}
    </Link>
  ) : (
    t("widget.chart")
  );

  return (
    <Widget name="chart" icon={<BarChart3 size={14} />} title={title} tools={editable && settings.button}>
      {!attrs.databaseId ? (
        <div className={`${empty} flex flex-col items-start gap-2`}>
          <span>{editable ? t("widget.chartChoose") : t("calendarBlock.emptyReadOnly")}</span>
          {editable && (
            <button className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700 compact:text-[13px] compact:touch:min-h-10" onClick={(e) => settings.open(e.currentTarget)}>
              {t("widget.chooseDatabase")}
            </button>
          )}
        </div>
      ) : db.isError ? (
        <GoneDatabase error={db.error} className={empty} />
      ) : invalidView ? (
        <p role="alert" data-widget-invalid-view className={empty}>{identityUnavailable ? t("filter.identityUnavailable") : t("common.labelled", { label: t("widget.view"), value: t("error.notFound") })}</p>
      ) : !data || (computed && !calculationReady && db.isFetching) ? (
        <p className={empty} style={{ minHeight: lastHeight.current }}>{t("common.loading")}</p>
      ) : list === null || (!list.length && rows.length > (grouped?.leftOut ?? 0)) ? (
        <p role="alert" data-widget-value-unavailable className={empty}>{t("widget.valueUnavailable")}</p>
      ) : !list.length ? (
        <p className={empty}>{t("widget.rowsEmpty")}</p>
      ) : (
        <div ref={body}>
          <ChartBody kind={attrs.kind} list={list} fmt={fmt} display={display} integer={!numberProp} fmtTick={fmtTick} />
          {leftOut > 0 && <p data-chart-left-out={leftOut} className="mt-1 text-xs text-neutral-400 compact:text-[13px]">{t("widget.chartLeftOut", { count: leftOut })}</p>}
        </div>
      )}
      {settings.panel(
        <>
          <DatabaseFields
            databaseId={attrs.databaseId}
            viewId={attrs.viewId}
            onChange={(a) => updateAttributes(a.databaseId ? { ...a, groupBy: null, measure: "count", hostRelation: null } : a)}
          />
          {data && (
            <>
              <Field label={t("widget.chartKind")}>
                <div className="grid grid-cols-4 gap-1">
                  {(["bar", "column", "line", "donut"] as Kind[]).map((k) => (
                    <button
                      key={k}
                      onClick={() => updateAttributes({ kind: k })}
                      className={`rounded border px-1 py-1 text-xs ${attrs.kind === k ? "border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"}`}
                    >
                      {t(`widget.chart_${k}`)}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={t("widget.chartGroupBy")}>
                <select className={field} value={attrs.groupBy ?? groupProp?.id ?? ""} onChange={(e) => updateAttributes({ groupBy: e.target.value })}>
                  {attrs.groupBy != null && !groupProp && <option value={attrs.groupBy} disabled>{t("widget.valueUnavailable")}</option>}
                  {props
                    .filter(visualGroupProperty)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label={t("widget.chartMeasure")}>
                <select className={field} value={attrs.measure} onChange={(e) => updateAttributes({ measure: e.target.value })}>
                  {attrs.measure !== "count" && !numberProp && <option value={attrs.measure} disabled>{t("widget.valueUnavailable")}</option>}
                  <option value="count">{t("widget.chartCount")}</option>
                  {props
                    .filter(visualNumericProperty)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </Field>
              {numberProp && (
                <Field label={t("widget.metricCalc")}>
                  <select className={field} value={series.fn} onChange={(e) => updateAttributes({ fn: e.target.value })}>
                    {chartFunctions.map((fn) => <option key={fn} value={fn}>{t(CHART_FN_LABEL[fn], { name: numberProp.name })}</option>)}
                  </select>
                </Field>
              )}
              {groupProp && DATE_TYPES.includes(groupProp.type) && (
                <Field label={t("widget.chartPeriod")}>
                  <select className={field} value={series.period} onChange={(e) => updateAttributes({ period: e.target.value })}>
                    {METRIC_PERIODS.map((p) => <option key={p} value={p}>{t(`widget.period_${p}`)}</option>)}
                  </select>
                </Field>
              )}
              {attrs.kind !== "donut" && series.fn === "sum" && (
                <WithHelp about={t("widget.metricRunning")} more={t("widget.metricCumulative")} className="text-xs">
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-0.5 accent-blue-600" checked={series.cumulative} onChange={(e) => updateAttributes({ cumulative: e.target.checked })} />
                    <span>{t("widget.metricRunning")}</span>
                  </label>
                </WithHelp>
              )}
              <Field label={t("widget.chartHostRelation")}>
                <select className={field} value={attrs.hostRelation ?? ""} onChange={(e) => updateAttributes({ hostRelation: e.target.value || null })}>
                  {attrs.hostRelation != null && !hostProp && <option value={attrs.hostRelation} disabled>{t("widget.valueUnavailable")}</option>}
                  <option value="">{t("widget.chartHostRelationNone")}</option>
                  {props
                    .filter(hostRelationProperty)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label={t("widget.chartTitle")}>
                <input className={field} value={display.chartTitle} maxLength={CHART_TITLE_MAX} placeholder={pageTitle(data.title)} onChange={(e) => updateAttributes({ chartTitle: e.target.value, title: "" })} />
              </Field>
              <Field label={t("widget.chartEmptyValues")}>
                <select className={field} value={display.emptyValues} onChange={(e) => updateAttributes({ emptyValues: e.target.value })}>
                  {chartEmptyValues.map((v) => <option key={v} value={v}>{t(`widget.chartEmptyValues_${v}`)}</option>)}
                </select>
              </Field>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={display.others} onChange={(e) => updateAttributes({ others: e.target.checked })} />
                {t("widget.chartOthers")}
              </label>
              {display.others && (
                <div className="flex gap-2">
                  <Field label={t("widget.chartOthersMax")}>
                    <input
                      type="number"
                      className={field}
                      min={CHART_OTHERS_MIN}
                      max={CHART_OTHERS_MAX}
                      step={1}
                      defaultValue={display.othersMaxGroups}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isInteger(n) && n >= CHART_OTHERS_MIN && n <= CHART_OTHERS_MAX) updateAttributes({ othersMaxGroups: n });
                      }}
                    />
                  </Field>
                  <Field label={t("widget.chartOthersLabel")}>
                    <input className={field} value={display.othersLabel} maxLength={CHART_OTHERS_LABEL_MAX} placeholder={t("widget.chartOther")} onChange={(e) => updateAttributes({ othersLabel: e.target.value })} />
                  </Field>
                </div>
              )}
              <Field label={t("widget.chartSort")}>
                <select className={field} value={display.sort} onChange={(e) => updateAttributes({ sort: e.target.value })}>
                  {chartSorts.map((s) => <option key={s} value={s}>{t(`widget.chartSort_${s}`)}</option>)}
                </select>
              </Field>
              {attrs.kind !== "donut" && (
                <Field label={t("widget.chartColor")}>
                  <select className={field} value={display.color} onChange={(e) => updateAttributes({ color: e.target.value })}>
                    {chartColors.map((c) => <option key={c} value={c}>{c === "auto" ? t("widget.chartColor_auto") : t(`color.${c}`)}</option>)}
                  </select>
                </Field>
              )}
              <Field label={t("widget.chartTextSize")}>
                <input
                  type="number"
                  className={field}
                  min={CHART_TEXT_MIN}
                  max={CHART_TEXT_MAX}
                  step={1}
                  defaultValue={display.textSize ?? ""}
                  placeholder={t("widget.chartTextSizeAuto", { size: CHART_TEXT_AUTO })}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === "") return updateAttributes({ textSize: null });
                    const size = textSizeOf(Number(raw));
                    if (size !== null) updateAttributes({ textSize: size });
                  }}
                />
              </Field>
              {(attrs.kind === "column" || attrs.kind === "line") && (
                <>
                  <Field label={t("widget.chartValueLabels")}>
                    <select className={field} value={display.valueLabels} onChange={(e) => updateAttributes({ valueLabels: e.target.value })}>
                      {chartValueLabels.map((v) => <option key={v} value={v}>{t(`widget.chartValueLabels_${v}`)}</option>)}
                    </select>
                  </Field>
                  <Field label={t("widget.chartHeight")}>
                    <select className={field} value={display.chartHeight} onChange={(e) => updateAttributes({ chartHeight: e.target.value })}>
                      {chartHeights.map((h) => <option key={h} value={h}>{t(`widget.chartHeight_${h}`)}</option>)}
                    </select>
                  </Field>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={display.grid} onChange={(e) => updateAttributes({ grid: e.target.checked })} />
                    {t("widget.chartGrid")}
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={display.valueAxis} onChange={(e) => updateAttributes({ valueAxis: e.target.checked })} />
                    {t("widget.chartValueAxis")}
                  </label>
                  {attrs.kind === "line" && (
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={display.fromZero} onChange={(e) => updateAttributes({ fromZero: e.target.checked })} />
                      {t("widget.chartFromZero")}
                    </label>
                  )}
                </>
              )}
              <p className="text-xs text-neutral-400">{t("widget.viewHelp")}</p>
            </>
          )}
        </>,
      )}
    </Widget>
  );
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Rendered width of a label at `px`, so labels are laid out at their real size. */
function textWidth(s: string, px: number): number {
  if (measureCtx === undefined) measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measureCtx) return s.length * px * 0.6;
  measureCtx.font = `${px}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
  return measureCtx.measureText(s).width;
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Width of the element in CSS pixels, so the plot is drawn at screen scale rather than shrunk on phones. */
function useWidth(kind: Kind) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => el.clientWidth > 0 && setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [kind]);
  return { ref, width };
}

// A tap must read a value, not place the editor's caret (which opens the keyboard on phones).
const keepFocus = (e: ReactPointerEvent) => e.preventDefault();

function ChartBody({ kind, list, fmt, fmtTick, display, integer }: { kind: Kind; list: Group[]; fmt: (n: number) => string; fmtTick: (n: number, decimals: number) => string; display: Display; integer: boolean }) {
  const [hover, setHover] = useState<string | null>(null);
  // A clicked or tapped group stays selected until tapped again, for touch screens without hover.
  const [selected, setSelected] = useState<string | null>(null);
  const { ref, width } = useWidth(kind);
  const compact = useCompact();
  // Bar and donut rows keep their one pixel more than the plot text. On a compact page no text is under 13 px, unless
  // somebody chose its size.
  const FONT_PX = display.textSize ?? (compact ? COMPACT_TEXT : CHART_TEXT_AUTO);
  const ROW_PX = compact && display.textSize === null ? COMPACT_TEXT : FONT_PX + 1;
  const measure = (s: string) => textWidth(s, FONT_PX);
  const lineColor = kind === "line" ? (display.color !== "auto" ? list[0]?.color ?? LINE_HEX : LINE_HEX) : list.find((g) => g.key === selected)?.color;
  const active = hover ?? selected;
  const toggle = (key: string) => setSelected((s) => (s === key ? null : key));
  const box = "rounded-xl border border-neutral-200 p-3 dark:border-neutral-800 compact:p-2";
  const dim = (g: Group) => (active && active !== g.key ? 0.35 : 1);
  const picked = list.find((g) => g.key === selected);
  const readout = picked && (
    <p data-chart-readout className="mt-2 flex items-center gap-2 text-neutral-600 dark:text-neutral-300" style={{ fontSize: ROW_PX }}>
      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: lineColor }} />
      <span dir={dirFor(picked.label)} className="min-w-0 truncate">{picked.label}</span>
      <span className="ms-auto font-medium tabular-nums">{fmt(picked.value)}</span>
    </p>
  );
  // Hover is for mice only: a tap would otherwise leave a stale hover behind.
  const handlers = (g: Group) => ({
    onPointerEnter: (e: ReactPointerEvent) => e.pointerType === "mouse" && setHover(g.key),
    onPointerLeave: (e: ReactPointerEvent) => e.pointerType === "mouse" && setHover(null),
    onClick: () => toggle(g.key),
  });

  if (kind === "bar") {
    const scale = Math.max(...list.map(g => Math.abs(g.value))) || 1;
    const max = Math.max(...list.map(g => g.value / scale), 0);
    const min = Math.min(...list.map(g => g.value / scale), 0);
    const span = max - min || 1;
    const position = (v: number) => (v / scale - min) / span;
    const zero = position(0) * 100;
    const valueW = Math.ceil(Math.max(...list.map((g) => measure(fmt(g.value)))) * 1.1) + 4;
    return (
      <div className={`${box} space-y-1.5 compact:space-y-1 compact:touch:space-y-0 compact:touch:py-0`} data-chart="bar" onPointerDown={keepFocus}>
        {/* A plot runs from left to right in every language, as its axes do. */}
        {list.map((g) => (
          <div key={g.key} dir="ltr" className="flex cursor-pointer items-center gap-2 compact:touch:min-h-10" style={{ fontSize: ROW_PX }} data-chart-group={g.key} {...handlers(g)}>
            <span dir={dirFor(g.label)} className="w-28 shrink-0 truncate text-right text-neutral-500" title={g.label}>
              {g.label}
            </span>
            <span className="relative h-5 min-w-0 flex-1">
              <span className="absolute inset-y-0 border-l border-neutral-300 dark:border-neutral-700" style={{ left: `${zero}%` }} />
              <span
                data-chart-value={g.value}
                className="absolute h-full rounded-sm transition-[width,opacity] duration-500 ease-out"
                style={{ left: `${Math.min(zero, position(g.value) * 100)}%`, width: `${Math.abs(position(g.value) * 100 - zero)}%`, background: g.color, opacity: dim(g) }}
              />
            </span>
            <span className="shrink-0 tabular-nums text-neutral-600 dark:text-neutral-300" style={{ width: valueW }}>{fmt(g.value)}</span>
          </div>
        ))}
      </div>
    );
  }

  if (kind === "donut") {
    const total = list.reduce((s, g) => s + g.value, 0);
    let angle = -Math.PI / 2;
    const R = 60;
    const r = 38;
    const shown = list.find((g) => g.key === active);
    return (
      <div className="@container" data-chart="donut" onPointerDown={keepFocus}>
        <div className={`${box} flex flex-col items-center gap-4 @sm:flex-row @sm:gap-6`}>
          <svg viewBox="-70 -70 140 140" className="h-40 w-40 shrink-0 compact:h-32 compact:w-32">
            {list.map((g) => {
              const share = g.value / total;
              const a0 = angle;
              const a1 = (angle += share * Math.PI * 2);
              if (share >= 0.9999) return <circle key={g.key} r={(R + r) / 2} fill="none" stroke={g.color} strokeWidth={R - r} {...handlers(g)} />;
              const large = a1 - a0 > Math.PI ? 1 : 0;
              const p = (rad: number, a: number) => `${rad * Math.cos(a)} ${rad * Math.sin(a)}`;
              return (
                <path
                  key={g.key}
                  data-chart-group={g.key}
                  d={`M ${p(R, a0)} A ${R} ${R} 0 ${large} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${large} 0 ${p(r, a0)} Z`}
                  fill={g.color}
                  opacity={dim(g)}
                  className="cursor-pointer transition-opacity duration-200"
                  {...handlers(g)}
                />
              );
            })}
            <text textAnchor="middle" dominantBaseline="middle" className="fill-neutral-700 text-[13px] font-semibold dark:fill-neutral-200">
              {fmt(shown ? shown.value : total)}
            </text>
          </svg>
          <ul className="w-full min-w-0 flex-1 space-y-1 compact:touch:space-y-0" style={{ fontSize: ROW_PX }}>
            {list.map((g) => (
              <li key={g.key} className="flex cursor-pointer items-center gap-2 compact:touch:min-h-10" style={{ opacity: dim(g) }} {...handlers(g)}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: g.color }} />
                <span dir={dirFor(g.label)} className="min-w-0 truncate">{g.label}</span>
                <span className="ms-auto tabular-nums text-neutral-500">
                  {fmt(g.value)} · {Math.round((g.value / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  // Columns and line share a plot: values up, groups along. Laid out in CSS pixels at the box's real width.
  const scale = chartScale(list.map((g) => g.value), kind === "column" || display.fromZero, integer);
  const tickDecimals = Math.max(0, ...scale.ticks.map((tick) => (String(tick).split(".")[1] ?? "").length));
  const tickLabels = scale.ticks.map((tick) => fmtTick(tick, tickDecimals));
  const axisW = display.valueAxis ? Math.max(...tickLabels.map(measure)) + 8 : 0;
  const pad = { l: axisW + 4, r: 6 };
  // More groups than the default fold (with "Others" off or further) widen the plot, which then scrolls sideways.
  const W = Math.max(width, 120, list.length > CHART_OTHERS_DEFAULT ? pad.l + pad.r + list.length * MIN_STEP_PX : 0);
  const step = (W - pad.l - pad.r) / list.length;
  const valueTexts = list.map((g) => fmt(g.value));
  const valueW = Math.max(...valueTexts.map(measure));
  const showValues = display.valueLabels !== "hover";
  const vertical = display.valueLabels === "vertical" || (display.valueLabels === "auto" && valueW + 6 > step);
  const labelRoom = showValues ? (vertical ? valueW + 8 : FONT_PX + 6) : FONT_PX + 6;
  const negative = list.some((g) => g.value < 0);
  const categories = list.map((g) => clip(g.label, 16));
  const catW = Math.max(...categories.map(measure));
  const catVertical = catW + 6 > step;
  const plot = CHART_PLOT_PX[display.chartHeight];
  const top = labelRoom + 2;
  const bottomRoom = negative ? labelRoom : 0;
  const H = top + plot + bottomRoom + (catVertical ? catW + 10 : FONT_PX + 12);
  const y = (v: number) => top + plot * (1 - (v - scale.min) / (scale.max - scale.min));
  const base = y(Math.min(Math.max(0, scale.min), scale.max));
  const x = (i: number) => pad.l + step * (i + 0.5);
  const catY = top + plot + bottomRoom + 6;
  const barW = Math.max(Math.min(step * 0.7, 56), 2);
  return (
    <div className={box} data-chart={kind} data-chart-labels={showValues ? (vertical ? "vertical" : "horizontal") : "hover"} onPointerDown={keepFocus}>
      <div ref={ref} className={W > width ? "thin-scroll overflow-x-auto" : undefined} data-chart-scroll={W > width ? "" : undefined}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={`block overflow-visible ${W > width ? "" : "max-w-full"}`} style={{ fontSize: FONT_PX }}>
        {scale.ticks.map((tick, i) => (
          <g key={tick} data-chart-tick={display.valueAxis ? tickLabels[i] : undefined}>
            {display.grid && <line x1={pad.l} x2={W - pad.r} y1={y(tick)} y2={y(tick)} className="stroke-neutral-200 dark:stroke-neutral-800" strokeDasharray="2 3" />}
            {display.valueAxis && (
              <text x={pad.l - 6} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-neutral-400 tabular-nums">
                {tickLabels[i]}
              </text>
            )}
          </g>
        ))}
        <line data-chart-zero x1={pad.l} x2={W - pad.r} y1={base} y2={base} className="stroke-neutral-300 dark:stroke-neutral-700" />
        {kind === "line" && (
          <>
            <path
              d={`M ${list.map((g, i) => `${x(i)} ${y(g.value)}`).join(" L ")} L ${x(list.length - 1)} ${base} L ${x(0)} ${base} Z`}
              fill={lineColor}
              opacity={0.08}
            />
            <polyline points={list.map((g, i) => `${x(i)},${y(g.value)}`).join(" ")} fill="none" stroke={lineColor} strokeWidth={2} strokeLinejoin="round" />
          </>
        )}
        {list.map((g, i) => {
          const below = g.value < 0;
          const labelY = below ? y(g.value) + 6 : y(g.value) - 6;
          const shown = showValues || active === g.key;
          const upright = !vertical || !showValues;
          return (
            <g key={g.key} data-chart-group={g.key} className="cursor-pointer" {...handlers(g)}>
              <rect x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" />
              {kind === "column" ? (
                <rect
                  x={x(i) - barW / 2}
                  y={Math.min(y(g.value), base)}
                  width={barW}
                  height={Math.abs(base - y(g.value))}
                  data-chart-value={g.value}
                  rx={Math.min(3, barW / 2)}
                  fill={g.color}
                  opacity={dim(g)}
                  className="transition-opacity duration-200"
                />
              ) : (
                <circle
                  data-chart-value={g.value}
                  cx={x(i)}
                  cy={y(g.value)}
                  r={active === g.key ? 5 : 3.5}
                  fill="#fff"
                  stroke={lineColor}
                  strokeWidth={2}
                  className="transition-all duration-150"
                />
              )}
              {shown && (
                <text
                  data-chart-label
                  x={x(i)}
                  y={labelY}
                  textAnchor={upright ? "middle" : below ? "end" : "start"}
                  dominantBaseline={upright ? (below ? "hanging" : "auto") : "middle"}
                  transform={upright ? undefined : `rotate(-90 ${x(i)} ${labelY})`}
                  // A halo keeps a label readable where it crosses the line or a gridline.
                  strokeWidth={3}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  className={`stroke-white tabular-nums dark:stroke-neutral-900 ${active === g.key ? "fill-neutral-900 font-semibold dark:fill-white" : "fill-neutral-600 dark:fill-neutral-300"}`}
                >
                  {valueTexts[i]}
                </text>
              )}
              <text
                x={x(i)}
                y={catY}
                textAnchor={catVertical ? "end" : "middle"}
                dominantBaseline={catVertical ? "middle" : "hanging"}
                transform={catVertical ? `rotate(-90 ${x(i)} ${catY})` : undefined}
                className="fill-neutral-500"
              >
                <title>{g.label}</title>
                {categories[i]}
              </text>
            </g>
          );
        })}
      </svg>
      </div>
      {readout}
    </div>
  );
}

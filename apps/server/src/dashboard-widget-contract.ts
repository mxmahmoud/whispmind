import { z } from "zod";
import { CHART_TITLE_MAX, OPTION_COLORS, chartDisplayDefaults, CHART_TEXT_MAX, CHART_TEXT_MIN, CHART_OTHERS_LABEL_MAX, CHART_OTHERS_MAX, CHART_OTHERS_MIN, chartColors, chartEmptyValues, chartFunctions, METRIC_PERIODS, METRIC_OPERATORS, METRIC_LABEL_MAX, METRIC_RULES_MAX, METRIC_RULE_VALUE_MAX, CALC_FUNCTIONS, chartHeights, chartSorts, chartValueLabels, statFormats, STAT_CALCS, STAT_LABEL_MAX } from "@whispmind/shared";
import { placement } from "./linked-view-contract.js";

const key = z.string().min(1).max(64);
const blockKey = z.string().min(1).max(100);
const revision = z.string().min(1).max(64);
const nullableKey = key.nullable();
const limit = z.union([z.literal(3), z.literal(5), z.literal(10), z.literal(20)]);
/** Extra columns of a rows widget after the title. */
export const ROWS_COLUMNS_MAX = 3;
const rowColumns = z.array(key).max(ROWS_COLUMNS_MAX)
  .refine(ids => new Set(ids).size === ids.length, "Each column can be listed once.")
  .describe(`Extra columns shown after each row's title: up to ${ROWS_COLUMNS_MAX} property ids of the source database, in this order (the title property and button columns are not offered). Empty for the title alone.`);
const days = z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)]);
const chartType = z.enum(["bar", "column", "line", "donut"]);
const mode = z.enum(["month", "week"]);
const label = z.string().max(200);
const measure = z.string().min(1).max(64);
const calculation = z.object({ propertyId: key, unit: z.enum(["ratio", "percent"]) }).strict().nullable().optional();
const calendarSource = z.object({
  databaseId: key,
  propertyId: nullableKey,
  color: z.enum(OPTION_COLORS),
}).strict();
const sources = z.array(calendarSource).min(1).max(20);
const database = { databaseId: key, viewId: nullableKey };

/** Display settings of a native chart; omitted settings keep the editor defaults. */
export const chartDisplay = {
  chartTitle: z.string().max(CHART_TITLE_MAX).describe("Shown instead of the database name; empty for the default title."),
  sort: z.enum(chartSorts).describe("Group order: auto (option/date order, else largest first), view (the view's row sort), axisAsc/axisDesc (option, date, number or label order), valueAsc/valueDesc."),
  valueLabels: z.enum(chartValueLabels).describe("Column/line values on points: auto (always, turned vertical when crowded), horizontal, vertical, or hover (on hover or tap only)."),
  valueAxis: z.boolean().describe("Column/line value axis with a few ticks, formatted like the measured property (currency, decimals, thousands separator)."),
  fromZero: z.boolean().describe("Line chart axis includes zero; false fits the axis to the values. Columns always start at zero."),
  textSize: z.number().int().min(CHART_TEXT_MIN).max(CHART_TEXT_MAX).nullable().describe(`Text size of values, axis and group labels in whole pixels (${CHART_TEXT_MIN}-${CHART_TEXT_MAX}); null for the automatic size (default).`),
  chartHeight: z.enum(chartHeights).describe("Column/line plot height: compact, normal (default) or tall."),
  color: z.enum(chartColors).describe("auto (option colors, else a palette; line in blue) or one option color for every bar, column or the line. Donuts keep one color per slice."),
  grid: z.boolean().describe("Column/line horizontal gridlines at the axis ticks (default true)."),
  emptyValues: z.enum(chartEmptyValues).describe("Rows whose group or measured value is empty: unavailable (default: an empty formula or rollup value makes the chart unavailable), exclude (leave those rows out, counted under the chart) or group (rows without a group form the empty group; empty measured values are left out and counted). Formula errors always make the chart unavailable."),
  others: z.boolean().describe("Fold the smallest groups beyond othersMaxGroups into one group (default true); false lists every group."),
  othersMaxGroups: z.number().int().min(CHART_OTHERS_MIN).max(CHART_OTHERS_MAX).describe(`Groups shown when folding, the folded group included (${CHART_OTHERS_MIN}-${CHART_OTHERS_MAX}, default 12).`),
  othersLabel: z.string().max(CHART_OTHERS_LABEL_MAX).describe("Name of the folded group; empty for the default (\"Others\" in the reader's language)."),
  fn: z.enum(chartFunctions).describe("How the rows of a group make its value when a numeric property is measured: sum (default), average, min or max. Ignored when measuring count."),
  period: z.enum(METRIC_PERIODS).describe("When grouping by a date: one group per day, week, month (default), quarter or year."),
  cumulative: z.boolean().describe("Running total along the axis, for bar, column and line charts measuring a sum or a count (default false). Refused with fn average, min or max on a property; ignored on a donut."),
};
export const chartDisplayConfig = {
  chartTitle: chartDisplay.chartTitle.default(chartDisplayDefaults.chartTitle),
  sort: chartDisplay.sort.default(chartDisplayDefaults.sort),
  valueLabels: chartDisplay.valueLabels.default(chartDisplayDefaults.valueLabels),
  valueAxis: chartDisplay.valueAxis.default(chartDisplayDefaults.valueAxis),
  fromZero: chartDisplay.fromZero.default(chartDisplayDefaults.fromZero),
  textSize: chartDisplay.textSize.default(chartDisplayDefaults.textSize),
  chartHeight: chartDisplay.chartHeight.default(chartDisplayDefaults.chartHeight),
  color: chartDisplay.color.default(chartDisplayDefaults.color),
  grid: chartDisplay.grid.default(chartDisplayDefaults.grid),
  emptyValues: chartDisplay.emptyValues.default(chartDisplayDefaults.emptyValues),
  others: chartDisplay.others.default(chartDisplayDefaults.others),
  othersMaxGroups: chartDisplay.othersMaxGroups.default(chartDisplayDefaults.othersMaxGroups),
  othersLabel: chartDisplay.othersLabel.default(chartDisplayDefaults.othersLabel),
  fn: chartDisplay.fn.default("sum"),
  period: chartDisplay.period.default("month"),
  cumulative: chartDisplay.cumulative.default(false),
};
const chartDisplayPatch = {
  chartTitle: chartDisplay.chartTitle.optional(),
  sort: chartDisplay.sort.optional(),
  valueLabels: chartDisplay.valueLabels.optional(),
  valueAxis: chartDisplay.valueAxis.optional(),
  fromZero: chartDisplay.fromZero.optional(),
  textSize: chartDisplay.textSize.optional(),
  chartHeight: chartDisplay.chartHeight.optional(),
  color: chartDisplay.color.optional(),
  grid: chartDisplay.grid.optional(),
  emptyValues: chartDisplay.emptyValues.optional(),
  others: chartDisplay.others.optional(),
  othersMaxGroups: chartDisplay.othersMaxGroups.optional(),
  othersLabel: chartDisplay.othersLabel.optional(),
  fn: chartDisplay.fn.optional(),
  period: chartDisplay.period.optional(),
  cumulative: chartDisplay.cumulative.optional(),
};
const hostRelation = nullableKey.describe("Relation property of the charted database: only rows linking to the page that shows the chart are counted. Null for all rows of the view.");

const statCalc = z.enum(STAT_CALCS).describe("Calculation over the view's filtered rows, as in a table's column calculations: count_all (rows; the only one without a property), sum, average, median, min, max, range, count_values, count_unique, count_empty, count_not_empty, percent_empty, percent_not_empty, checked, unchecked, percent_checked, percent_unchecked.");
const statProperty = nullableKey.describe("Property the calculation reads; null with count_all to count rows.");
const statMeasure = z.object({ calc: statCalc, propertyId: statProperty }).strict();
const statRatio = statMeasure.nullable().describe("Optional divisor over the same rows: the tile shows calculation / divisor (a dash when the divisor is 0). Null for none.");
const statFormat = z.enum(statFormats).describe("auto (the property's own format: currency, percent, decimals), number, or percent (a ratio of 0.25 shows 25 %).");
const statLabel = z.string().max(STAT_LABEL_MAX).describe("Tile title; empty for an automatic one.");

const metricMode = z.enum(["aggregate", "row"]).describe("aggregate: one calculation over the rows of the view; row: one property of one row.");
const metricProperty = nullableKey.describe("aggregate: property the calculation reads (null with count_all to count rows). row: the property shown (required).");
const metricFn = z.enum(CALC_FUNCTIONS).describe("aggregate only: calculation over the view's filtered rows, as in a table's column calculations (count_all is the only one without a property). Ignored in row mode.");
const metricLabel = z.string().max(METRIC_LABEL_MAX).describe("Tile title; empty for an automatic one.");
const metricIcon = z.string().max(64).nullable().describe("Emoji or custom icon id shown beside the title; null for none.");
const metricSize = z.enum(["s", "m", "l"]).describe("Size of the value (default m).");
const metricColor = z.enum(OPTION_COLORS).describe("Accent color when no rule matches (default blue).");
const metricRule = z.object({ op: z.enum(METRIC_OPERATORS), value: z.string().max(METRIC_RULE_VALUE_MAX), color: z.enum(OPTION_COLORS) }).strict();
const metricRules = z.array(metricRule).max(METRIC_RULES_MAX).describe("Color thresholds, the first matching rule wins. Numbers compare as numbers, anything else as text (case ignored).");
const metricDateProp = nullableKey.describe("aggregate only: date (or created/last-edited time) property that draws the curve under the value; null for no curve.");
const metricPeriod = z.enum(METRIC_PERIODS).describe("Step of the curve: day, week, month (default), quarter or year.");
const metricCumulative = z.boolean().describe("The curve is a running total (default false).");
const metricRatio = statMeasure.nullable().describe("aggregate only: optional divisor over the same rows (a calculation and its property): the block shows calculation / divisor, a dash when the divisor is 0. Null for none.");
const metricFormat = z.enum(statFormats).describe("aggregate only: auto (the property's own format, default), number, or percent (a ratio of 0.25 shows 25 %).");
const metricInvert = z.boolean().describe("A fall is good news: the trend shows green when it goes down (default false).");

export const widgetKinds = ["databaseRows", "progressBar", "chart", "stat", "metric", "calendarBlock", "upcomingEvents", "quoteOfDay"] as const;
export type WidgetKind = (typeof widgetKinds)[number];

// Defaults are native editor defaults, never used for a supplied invalid value.
const rowsConfig = z.object({ kind: z.literal("databaseRows"), ...database, viewId: nullableKey.default(null), limit: limit.default(5), properties: rowColumns.default([]) }).strict();
const progressConfig = z.object({ kind: z.literal("progressBar"), ...database, viewId: nullableKey.default(null), checkbox: nullableKey.default(null), calculation, label: label.default("") }).strict();
const chartConfig = z.object({ kind: z.literal("chart"), ...database, viewId: nullableKey.default(null), chartType: chartType.default("bar"), groupBy: nullableKey.default(null), measure: measure.default("count"), hostRelation: hostRelation.default(null), ...chartDisplayConfig }).strict();
const statConfig = z.object({ kind: z.literal("stat"), ...database, viewId: nullableKey.default(null), calc: statCalc.default("count_all"), propertyId: statProperty.default(null), ratio: statRatio.default(null), label: statLabel.default(""), format: statFormat.default("auto") }).strict();
const metricConfig = z.object({ kind: z.literal("metric"), ...database, viewId: nullableKey.default(null), mode: metricMode.default("aggregate"), rowId: nullableKey.default(null), property: metricProperty.default(null), fn: metricFn.default("count_all"), label: metricLabel.default(""), icon: metricIcon.default(null), size: metricSize.default("m"), color: metricColor.default("blue"), rules: metricRules.default([]), dateProp: metricDateProp.default(null), period: metricPeriod.default("month"), cumulative: metricCumulative.default(false), invertTrend: metricInvert.default(false), ratio: metricRatio.default(null), format: metricFormat.default("auto") }).strict();
const calendarConfig = z.object({ kind: z.literal("calendarBlock"), sources, mode: mode.default("month") }).strict();
const upcomingConfig = z.object({ kind: z.literal("upcomingEvents"), sources, days: days.default(14) }).strict();
const quoteConfig = z.object({ kind: z.literal("quoteOfDay"), ...database, viewId: nullableKey.default(null), authorProp: nullableKey.default(null) }).strict();
export const widgetConfig = z.discriminatedUnion("kind", [rowsConfig, progressConfig, chartConfig, statConfig, metricConfig, calendarConfig, upcomingConfig, quoteConfig]);
/** What can be created: every kind but the retired stat tile, which the value block (metric) replaces. Stored tiles still list and patch. */
const creatableConfig = z.discriminatedUnion("kind", [rowsConfig, progressConfig, chartConfig, metricConfig, calendarConfig, upcomingConfig, quoteConfig]);
export type WidgetConfig = z.infer<typeof widgetConfig>;

// Deliberately no default-bearing schemas in a patch: omitted means unchanged.
const dbPatch = { databaseId: key.optional(), viewId: nullableKey.optional() };
const widgetPatch = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("databaseRows"), ...dbPatch, limit: limit.optional(), properties: rowColumns.optional() }).strict(),
  z.object({ kind: z.literal("progressBar"), ...dbPatch, checkbox: nullableKey.optional(), calculation, label: label.optional() }).strict(),
  z.object({ kind: z.literal("chart"), ...dbPatch, chartType: chartType.optional(), groupBy: nullableKey.optional(), measure: measure.optional(), hostRelation: hostRelation.optional(), ...chartDisplayPatch }).strict(),
  z.object({ kind: z.literal("stat"), ...dbPatch, calc: statCalc.optional(), propertyId: statProperty.optional(), ratio: statRatio.optional(), label: statLabel.optional(), format: statFormat.optional() }).strict(),
  z.object({ kind: z.literal("metric"), ...dbPatch, mode: metricMode.optional(), rowId: nullableKey.optional(), property: metricProperty.optional(), fn: metricFn.optional(), label: metricLabel.optional(), icon: metricIcon.optional(), size: metricSize.optional(), color: metricColor.optional(), rules: metricRules.optional(), dateProp: metricDateProp.optional(), period: metricPeriod.optional(), cumulative: metricCumulative.optional(), invertTrend: metricInvert.optional(), ratio: metricRatio.optional(), format: metricFormat.optional() }).strict(),
  z.object({ kind: z.literal("calendarBlock"), sources: sources.optional(), mode: mode.optional() }).strict(),
  z.object({ kind: z.literal("upcomingEvents"), sources: sources.optional(), days: days.optional() }).strict(),
  z.object({ kind: z.literal("quoteOfDay"), ...dbPatch, authorProp: nullableKey.optional() }).strict(),
]);
export const widgetCreate = z.object({
  blockId: z.uuid().describe("New client-generated native UUID; reuse only for an identical creation retry."),
  expectedRevision: revision.describe("Fresh page revision from list_dashboard_widgets."),
  config: creatableConfig,
  placement: placement.optional(),
}).strict();
export const widgetUpdate = z.object({
  blockId: blockKey.describe("Existing native block ID, or a fresh UUID when adopting a legacy block."),
  expectedRevision: revision.describe("Fresh page revision from list_dashboard_widgets."),
  legacyPath: z.array(z.number().int().min(0)).min(1).max(50).optional().describe("Only to adopt a block without an ID, using its listed zero-based path and a new UUID."),
  config: widgetPatch,
  confirmDrop: z.boolean().optional().describe("Only when config.kind names another kind: accept losing the settings the new kind cannot carry (the refusal lists them)."),
}).strict();

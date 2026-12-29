import type { CalcResult } from "./calculations.js";
import { uniqueIdText, type CellValue, type DatabaseProperty, type DateValue, type FileValue, type PropertyType, type ViewColumn } from "./databases.js";
import { arrowOnward, currentLocale, dateTimeFormat, directionOf, listText, numberFormat, t, timeOptions } from "./i18n/index.js";

/** How cells are written, in the language of whoever reads them. */

export function formatNumber(value: number, prop: DatabaseProperty, defaultMaxDecimals = 10): string {
  const decimals = prop.config.decimals;
  const opts: Intl.NumberFormatOptions =
    decimals !== undefined ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals } : { maximumFractionDigits: defaultMaxDecimals };
  if (prop.type === "currency")
    return numberFormat({ style: "currency", currency: prop.config.currency ?? "EUR", ...opts }).format(value);
  // A formula shown as a ratio percentage holds 0.25 for 25 %; a percent column holds 25.
  if (prop.type === "percent") return numberFormat({ style: "percent", ...opts }).format(prop.config.formulaFormat === "percent_ratio" ? value : value / 100);
  return numberFormat(opts).format(value);
}

const dateFmt = (locale?: string) => dateTimeFormat({ day: "numeric", month: "short", year: "numeric" }, locale);
const dateTimeFmt = (locale?: string) => dateTimeFormat({ day: "numeric", month: "short", year: "numeric", ...timeOptions(locale) }, locale);

/** `locale` (see `intlLocale`): for a text that isn't in the reader's language, such as one that is read aloud in the language spoken. */
export function formatDateString(iso: string, locale?: string): string {
  const hasTime = iso.length > 10;
  const d = hasTime ? new Date(iso) : new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return (hasTime ? dateTimeFmt : dateFmt)(locale).format(d);
}

/** "8:58 AM" or "08:58", as the reader's language has it; nothing for a time that can't be read ("25:70", from a script). */
export const formatTime = (d: Date): string => (Number.isNaN(d.getTime()) ? "" : dateTimeFormat(timeOptions()).format(d));

/**
 * A moment with its time, its date as long as asked: "Dec 30, 2026, 9:00 AM" or "30.12.2026, 09:00". On a 24-hour clock the hour has
 * two digits as everywhere in the app, also in Spanish, which leaves the zero out of such a date (see timeOptions).
 */
export function formatMoment(at: Date | string, dateStyle: "medium" | "long" | "full" = "medium"): string {
  const format = dateTimeFormat({ dateStyle, timeStyle: "short" });
  const twoDigits = !format.resolvedOptions().hour12;
  const parts = format.formatToParts(typeof at === "string" ? new Date(at) : at);
  return parts.map(({ type, value }) => (twoDigits && type === "hour" ? value.padStart(2, "0") : value)).join("");
}

export function formatDate(v: DateValue): string {
  if (!v.end) return formatDateString(v.start);
  const arrow = arrowOnward(directionOf(currentLocale()));
  // Same day with times: "14 Oct 2026, 14:00 → 15:00".
  if (v.end.length > 10 && v.start.length > 10 && v.end.slice(0, 10) === v.start.slice(0, 10)) {
    const end = new Date(v.end);
    if (!Number.isNaN(end.getTime())) return `${formatDateString(v.start)} ${arrow} ${formatTime(end)}`;
  }
  return `${formatDateString(v.start)} ${arrow} ${formatDateString(v.end)}`;
}

/** Plain-text rendering of a cell (used for copy, titles, read-only displays). */
export function formatValue(prop: DatabaseProperty, value: CellValue, people: Record<string, string>): string {
  if (value === null || value === undefined || value === "") return "";
  switch (prop.type) {
    case "number":
    case "currency":
    case "percent":
      return typeof value === "number" ? formatNumber(value, prop) : "";
    case "date":
      return formatDate(value as DateValue);
    case "created_time":
    case "last_edited_time":
      return formatDateString(value as string);
    case "select":
    case "status":
      return prop.config.options?.find((o) => o.id === value)?.name ?? "";
    case "multi_select":
      return listText((value as string[]).map((id) => prop.config.options?.find((o) => o.id === id)?.name ?? "").filter(Boolean));
    case "person":
    case "created_by":
    case "last_edited_by":
      return listText((value as string[]).map((id) => people[id] ?? "?"));
    case "unique_id":
      return uniqueIdText(prop, value);
    case "checkbox":
      return value ? "✓" : "";
    case "file":
      return listText((value as FileValue[]).map((f) => f.name));
    default:
      return String(value);
  }
}

const NUMERIC: PropertyType[] = ["number", "currency", "percent"];

/** The property whose number format applies: a formula is shown with its chosen format. */
export function numberFormatOf(prop: DatabaseProperty): DatabaseProperty {
  if (prop.type !== "formula") return prop;
  const format = prop.config.formulaFormat ?? "number";
  return { ...prop, type: format === "percent_ratio" ? "percent" : format };
}

/** Column calculations (averages…) show at most this many decimals unless the column sets its own. */
const CALC_MAX_DECIMALS = 2;

/** Text of a calculation result; numbers take the format of `prop` (currency…) when it is numeric. */
export function formatCalc(r: CalcResult, prop: DatabaseProperty | null | undefined): string {
  const fmt = prop ? numberFormatOf(prop) : null;
  switch (r.kind) {
    case "number":
      return fmt && NUMERIC.includes(fmt.type) ? formatNumber(r.value, fmt, CALC_MAX_DECIMALS) : numberFormat({ maximumFractionDigits: CALC_MAX_DECIMALS }).format(r.value);
    case "count":
      return numberFormat().format(r.value);
    case "percent":
      return numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(r.value / 100);
    case "days":
      return t("calc.days", { count: r.value });
    case "date":
      return formatDateString(r.value);
  }
}

/** Types whose value alone doesn't say what it is (a box, a number, files, linked rows): cards name their property. */
const LABELLED_TYPES = new Set(["checkbox", "number", "currency", "percent", "file", "relation", "rollup", "formula"]);
export const labelledOnCard = (prop: { type: string }) => LABELLED_TYPES.has(prop.type);

/** Orders the properties by the view settings; properties missing from the view come last. */
export function orderedColumns(properties: DatabaseProperty[], columns: ViewColumn[] = []) {
  const byId = new Map(properties.map((p) => [p.id, p]));
  const out: { prop: DatabaseProperty; col: ViewColumn }[] = [];
  for (const c of columns) {
    const p = byId.get(c.propertyId);
    if (p) {
      out.push({ prop: p, col: c });
      byId.delete(p.id);
    }
  }
  for (const p of byId.values()) out.push({ prop: p, col: { propertyId: p.id } });
  // The title column always comes first.
  return out.sort((a, b) => Number(b.prop.type === "title") - Number(a.prop.type === "title"));
}

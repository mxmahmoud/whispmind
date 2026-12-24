import {
  dateTimeFormat,
  numberFormat,
  readTypedNumber,
  uniqueIdText,
  t,
  type CalcFunction,
  type CalcResult,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DateValue,
  type FileValue,
  type MessageKey,
  type OptionColor,
  type PropertyType,
} from "@whispmind/shared";

export const typeLabel = (type: PropertyType) => t(`type.${type}` as MessageKey);

export const OPTION_CLASSES: Record<OptionColor, string> = {
  gray: "bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100",
  brown: "bg-amber-200/70 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100",
  orange: "bg-orange-200 text-orange-900 dark:bg-orange-900/60 dark:text-orange-100",
  yellow: "bg-yellow-200 text-yellow-900 dark:bg-yellow-800/60 dark:text-yellow-100",
  green: "bg-green-200 text-green-900 dark:bg-green-900/60 dark:text-green-100",
  blue: "bg-blue-200 text-blue-900 dark:bg-blue-900/60 dark:text-blue-100",
  purple: "bg-purple-200 text-purple-900 dark:bg-purple-900/60 dark:text-purple-100",
  pink: "bg-pink-200 text-pink-900 dark:bg-pink-900/60 dark:text-pink-100",
  red: "bg-red-200 text-red-900 dark:bg-red-900/60 dark:text-red-100",
};

export const colorLabel = (color: OptionColor) => t(`color.${color}` as MessageKey);

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD", "JPY"];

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

const dateFmt = () => dateTimeFormat({ day: "numeric", month: "short", year: "numeric" });
const dateTimeFmt = () => dateTimeFormat({ day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function formatDateString(iso: string): string {
  const hasTime = iso.length > 10;
  const d = hasTime ? new Date(iso) : new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return (hasTime ? dateTimeFmt : dateFmt)().format(d);
}

const timeFmt = () => dateTimeFormat({ hour: "2-digit", minute: "2-digit" });

export function formatDate(v: DateValue): string {
  if (!v.end) return formatDateString(v.start);
  // Same day with times: "14 Oct 2026, 14:00 → 15:00".
  if (v.end.length > 10 && v.start.length > 10 && v.end.slice(0, 10) === v.start.slice(0, 10)) {
    const end = new Date(v.end);
    if (!Number.isNaN(end.getTime())) return `${formatDateString(v.start)} → ${timeFmt().format(end)}`;
  }
  return `${formatDateString(v.start)} → ${formatDateString(v.end)}`;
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
      return (value as string[])
        .map((id) => prop.config.options?.find((o) => o.id === id)?.name)
        .filter(Boolean)
        .join(", ");
    case "person":
    case "created_by":
    case "last_edited_by":
      return (value as string[]).map((id) => people[id] ?? "?").join(", ");
    case "unique_id":
      return uniqueIdText(prop, value);
    case "checkbox":
      return value ? "✓" : "";
    case "file":
      return (value as FileValue[]).map((f) => f.name).join(", ");
    default:
      return String(value);
  }
}

const NUMERIC: PropertyType[] = ["number", "currency", "percent"];

/** Text of a calculation result; numbers take the format of `prop` (currency…) when it is numeric. */
/** The property whose number format applies: a formula is shown with its chosen format. */
export function numberFormatOf(prop: DatabaseProperty): DatabaseProperty {
  if (prop.type !== "formula") return prop;
  const format = prop.config.formulaFormat ?? "number";
  return { ...prop, type: format === "percent_ratio" ? "percent" : format };
}

/** Column calculations (averages…) show at most this many decimals unless the column sets its own. */
const CALC_MAX_DECIMALS = 2;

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

/** The marks that numbers are written with in the person's language; `group` is null where the thousands have a space. */
function numberMarks(): { group: "." | "," | null; decimal: string } {
  const parts = numberFormat().formatToParts(-1234567.5);
  const group = parts.find((p) => p.type === "group")?.value;
  return { group: group === "." || group === "," ? group : null, decimal: parts.find((p) => p.type === "decimal")?.value ?? "." };
}

export const decimalMark = () => numberMarks().decimal;

/** Parses a typed number as the person's language writes it ("1 234,5", "12.5 €", "20 %"): NaN when it is none. */
export function parseNumberInput(s: string): number | null {
  return readTypedNumber(s, numberMarks().group);
}

/**
 * Whether the text's only mark was read as grouping, because the person's language groups with it: "1.234" in German.
 * Somebody who means a decimal mark is then off by a factor of 1000, and must be able to see it.
 */
export function readsAsGrouped(s: string): boolean {
  const n = parseNumberInput(s);
  return !!n && n !== readTypedNumber(s, null);
}

/** The text that a field for a number opens with: the decimal mark of the language, and nothing to group the digits. */
export function numberInputText(n: number): string {
  return String(n).replace(".", decimalMark());
}

/** Short name of a column calculation ("Sum", "Avg"…). */
export const calcShort = (fn: CalcFunction) => t(`calc.short.${fn}` as MessageKey);

/** Property whose number format applies to a column's result (a rollup's target for rollups). */
export function calcFormatProp(data: Pick<DatabaseData, "rollupTargets">, prop: DatabaseProperty) {
  const p = prop.type === "rollup" ? (data.rollupTargets[prop.id] ?? null) : prop;
  return p && numberFormatOf(p);
}

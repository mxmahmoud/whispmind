import {
  numberFormat,
  numberFormatOf,
  readTypedNumber,
  t,
  type CalcFunction,
  type DatabaseData,
  type DatabaseProperty,
  type MessageKey,
  type OptionColor,
  type PropertyType,
} from "@whispmind/shared";

// The server writes cells in the same way for the widgets of the Android app.
export { formatCalc, formatDate, formatDateString, formatNumber, formatValue, numberFormatOf } from "@whispmind/shared";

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

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD", "JPY", "TRY", "SAR", "AED"];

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

import type { CellValue } from "@whispmind/shared";

export const isEmpty = (v: CellValue | undefined) => v === null || v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length);

/** Whether a card shows a property: checkboxes always, so an unchecked box stays visible; others when set. */
export const shownOnCard = (prop: { type: string }, v: CellValue | undefined) => prop.type === "checkbox" || !isEmpty(v);

export { labelledOnCard } from "@whispmind/shared";

/**
 * The property name before such a value. Other values have the padding of their cell; a checkbox has none. `line`: beside others in a
 * line, where a value is as wide as it is itself, and half of that would cut nearly every name.
 */
export const cardLabelClass = (prop: { type: string }, line = false) =>
  `${line ? "max-w-28" : "max-w-[50%]"} shrink-0 truncate py-0.5 ps-2 text-neutral-400 ${prop.type === "checkbox" ? "pe-1.5" : ""}`;

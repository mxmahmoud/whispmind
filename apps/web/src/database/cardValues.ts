import type { CellValue } from "@whispmind/shared";

export const isEmpty = (v: CellValue | undefined) => v === null || v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length);

/** Whether a card shows a property: checkboxes always, so an unchecked box stays visible; others when set. */
export const shownOnCard = (prop: { type: string }, v: CellValue | undefined) => prop.type === "checkbox" || !isEmpty(v);

/** Types whose value alone doesn't say what it is (a box, a number, files, linked rows): cards name their property. */
const LABELLED_TYPES = new Set(["checkbox", "number", "currency", "percent", "file", "relation", "rollup", "formula"]);
export const labelledOnCard = (prop: { type: string }) => LABELLED_TYPES.has(prop.type);

/** The property name before such a value. Other values have the padding of their cell; a checkbox has none. */
export const cardLabelClass = (prop: { type: string }) =>
  `max-w-[50%] shrink-0 truncate py-0.5 pl-2 text-neutral-400 ${prop.type === "checkbox" ? "pr-1.5" : ""}`;

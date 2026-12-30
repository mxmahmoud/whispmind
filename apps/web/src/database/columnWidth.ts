import { CHECKBOX_WIDTH_MIN, COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, type DatabaseProperty, type ViewColumn, type ViewConfig } from "@whispmind/shared";

const DEFAULT_WIDTH = 180;
const TITLE_WIDTH = 260;

const least = (type: DatabaseProperty["type"]) => (type === "checkbox" ? CHECKBOX_WIDTH_MIN : COLUMN_WIDTH_MIN);

/** Whether a column holds more than its values in this view: a calculation under it, or badges in its cells. */
const holdsMore = (propId: string, config: ViewConfig | undefined) =>
  !!config?.calculations?.[propId] || !!config?.formatRules?.some((rule) => rule.target !== "row" && rule.target.cell === propId && rule.style.badge);

/**
 * How wide a column is drawn: as somebody has set it in this view, else by what is in it. A checkbox column takes no more
 * room than its box, unless it holds more. One that was narrow as a checkbox column and has another type now is no
 * narrower than that type can be.
 */
export function columnWidth(prop: Pick<DatabaseProperty, "id" | "type">, set: number | undefined, config: ViewConfig | undefined): number {
  if (set !== undefined) return Math.max(least(prop.type), set);
  if (prop.type === "title") return TITLE_WIDTH;
  return prop.type === "checkbox" && !holdsMore(prop.id, config) ? CHECKBOX_WIDTH_MIN : DEFAULT_WIDTH;
}

/**
 * How much room a column takes on paper, in the height of its letters. There a table is as wide as the sheet, whatever its columns
 * have on the screen (see the print rules in index.css), and a date needs less of it than a note.
 */
export function paperWidth(type: DatabaseProperty["type"]): number {
  if (type === "checkbox") return 4;
  if (type === "number" || type === "percent" || type === "unique_id") return 5.5;
  if (type === "title" || type === "text") return 10;
  if (type === "url" || type === "email") return 12;
  return 8;
}

/** The width a column gets as its edge is dragged. */
export const draggedWidth = (type: DatabaseProperty["type"], width: number) => Math.max(least(type), Math.min(COLUMN_WIDTH_MAX, Math.round(width)));

/** Too narrow for a name: the header shows the icon of the column alone, and its checkboxes stand in the middle. */
export const isNarrow = (width: number) => width < COLUMN_WIDTH_MIN;

/** The columns of a view with a new one right beside another; as they are when that one isn't among them. */
export function placeBeside(columns: ViewColumn[], id: string, beside: string, side: "left" | "right", looks: Omit<ViewColumn, "propertyId"> = {}): ViewColumn[] {
  const next = columns.filter((c) => c.propertyId !== id);
  const at = next.findIndex((c) => c.propertyId === beside);
  if (at < 0) return columns;
  next.splice(side === "left" ? at : at + 1, 0, { propertyId: id, ...looks });
  return next;
}

/** The columns with a copy of one right after it, as wide and wrapped as that one; shown, though it may be hidden itself. */
export function placeCopy(columns: ViewColumn[], id: string, of: string): ViewColumn[] {
  const { width, wrap } = columns.find((c) => c.propertyId === of) ?? {};
  return placeBeside(columns, id, of, "right", { ...(width === undefined ? {} : { width }), ...(wrap ? { wrap } : {}) });
}

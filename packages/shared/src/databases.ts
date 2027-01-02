import { z } from "zod";
import { propertyVisibilitySchema } from "./page-properties.js";
import type { PageRole } from "./pages.js";
import { CALC_FUNCTIONS, type CalcFunction, type CalcResult } from "./calculations.js";
import type { FormulaResult } from "./formula.js";
import type { DatabaseSlice } from "./viewSlices.js";
import { VIEW_TYPES, filterGroupSchema, viewFilterSchema, viewSortSchema, type FilterGroup, type ViewFilter, type ViewSort, type ViewType } from "./views.js";
import { t } from "./i18n/index.js";
import { buttonConfigSchema } from "./buttons.js";
import { formatRulesSchema, type FormatRule } from "./formatRules.js";

export const PROPERTY_TYPES = [
  "title",
  "text",
  "number",
  "currency",
  "percent",
  "date",
  "select",
  "multi_select",
  "status",
  "checkbox",
  "url",
  "email",
  "phone",
  "person",
  "file",
  "created_time",
  "last_edited_time",
  "created_by",
  "last_edited_by",
  "unique_id",
  "relation",
  "rollup",
  "formula",
  "button",
  "plugin",
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** Types computed by the server; their cells cannot be edited. */
export const COMPUTED_TYPES: readonly PropertyType[] = ["created_time", "last_edited_time", "created_by", "last_edited_by", "unique_id", "rollup", "formula", "button"];
/** Types whose cells hold user ids. */
export const PEOPLE_TYPES: readonly PropertyType[] = ["person", "created_by", "last_edited_by"];
/** Types that need their own settings: a column can't be converted to or from them. */
export const STRUCTURAL_TYPES: readonly PropertyType[] = ["relation", "rollup", "formula", "button", "plugin"];
/** Types that can be created by users (the title column always exists, exactly once). */
export const CREATABLE_TYPES = PROPERTY_TYPES.filter((t) => t !== "title");

export const OPTION_COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
export type OptionColor = (typeof OPTION_COLORS)[number];

/** Categories of a status column's options, in workflow order (To do / In progress / Done). */
export const STATUS_GROUPS = ["todo", "in_progress", "done"] as const;
export type StatusGroup = (typeof STATUS_GROUPS)[number];

/** The most characters an option's name may have: the fields where one is named take no more. */
export const OPTION_NAME_MAX = 100;
/** The most options a column can be saved with (an import can make more). */
export const OPTIONS_MAX = 500;

export const selectOptionSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(OPTION_NAME_MAX),
  color: z.enum(OPTION_COLORS).default("gray"),
  /** status: the category the option belongs to. */
  group: z.enum(STATUS_GROUPS).optional(),
});
export type SelectOption = z.infer<typeof selectOptionSchema>;

/** What changes of one option, named by its id: what is absent stays. */
export const optionChangeSchema = z.object({
  id: selectOptionSchema.shape.id,
  name: selectOptionSchema.shape.name.optional(),
  // Without the default that a new option has.
  color: z.enum(OPTION_COLORS).optional(),
  group: selectOptionSchema.shape.group,
});
export type OptionChange = z.infer<typeof optionChangeSchema>;

/** Types whose cells hold one option id. */
export const SINGLE_OPTION_TYPES: readonly PropertyType[] = ["select", "status"];
/** Types whose settings hold a list of options. */
export const OPTION_TYPES: readonly PropertyType[] = ["select", "multi_select", "status"];
export const hasOptions = (type: PropertyType) => OPTION_TYPES.includes(type);
export const isSingleOption = (type: PropertyType) => SINGLE_OPTION_TYPES.includes(type);
/** What a question of a button's form offers of a column of this type: its options, or the rows it leads to. Null: it has no choices. */
export const choiceKindOf = (type: PropertyType): "options" | "rows" | null => (hasOptions(type) ? "options" : type === "relation" ? "rows" : null);

/** Category of a status option (options without one count as "to do"). */
export const statusGroupOf = (o: Pick<SelectOption, "group"> | undefined): StatusGroup => o?.group ?? "todo";

/**
 * Options as stored for a column type: a status column's options all have a category and are
 * sorted by category (keeping their order inside each one); other columns' have none.
 */
export function normalizeOptions(type: PropertyType, options: SelectOption[]): SelectOption[] {
  if (type !== "status") return options.map(({ group: _g, ...o }) => o);
  return STATUS_GROUPS.flatMap((g) => options.filter((o) => statusGroupOf(o) === g).map((o) => ({ ...o, group: g })));
}

/**
 * A column's options put in the order of a list of their ids. Always exactly the stored options: an id the column
 * doesn't have is ignored, one named twice counts at its first place, and options the list leaves out (added since it
 * was made) come after the others, in the order they had. A status column's stay sorted by category.
 */
export function optionsInOrder(type: PropertyType, stored: SelectOption[], order: readonly string[]): SelectOption[] {
  const places = new Map<string, number>();
  for (const id of order) if (!places.has(id)) places.set(id, places.size);
  const place = (o: SelectOption) => places.get(o.id) ?? places.size;
  // A stable sort of what is stored, not a list built from the ids: nothing can be lost, even two options of one id.
  return normalizeOptions(type, [...stored].sort((a, b) => place(a) - place(b)));
}

/** What two names of options are compared by: capitals, accents and the spaces around them don't count. */
export const optionNameKey = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * A column's options with a new one after them (in a status, at the end of its category), and the option to use: the new
 * one, or the one that is there already with its id or its name. Nothing is added then. The names are compared as the
 * option menu does, which offers to create only a name that no option has.
 */
export function withNewOption(type: PropertyType, stored: SelectOption[], option: SelectOption): { options: SelectOption[]; option: SelectOption; added: boolean } {
  const name = option.name.trim();
  const there =
    stored.find((o) => o.id === option.id) ?? stored.find((o) => o.name === name) ?? stored.find((o) => optionNameKey(o.name) === optionNameKey(name));
  if (there) return { options: stored, option: there, added: false };
  const options = normalizeOptions(type, [...stored, { ...option, name }]);
  return { options, option: options.find((o) => o.id === option.id)!, added: true };
}

/** A column's options with one of them changed. One that isn't there any more changes nothing. */
export const withChangedOption = (type: PropertyType, stored: SelectOption[], { id, ...change }: OptionChange): SelectOption[] =>
  normalizeOptions(type, stored.map((o) => (o.id === id ? { ...o, ...change } : o)));

/**
 * What to store when a page opened before the update sends all options it knows, as those of 6.2.5 and older do for every
 * change of one. It may not know an option that somebody added since: one that its list lacks stays. It counts as deleted
 * only when it is the only one that is missing and nothing else is different (`same`: neither are the column's other settings).
 */
export function fromOlderPage(type: PropertyType, stored: SelectOption[], sent: SelectOption[], same: boolean): SelectOption[] {
  const known = new Map(sent.map((o) => [o.id, o]));
  const missing = stored.filter((o) => !known.has(o.id));
  const unchanged = (o: SelectOption) => {
    const there = known.get(o.id);
    return !!there && there.name === o.name && there.color === o.color && (type !== "status" || statusGroupOf(there) === statusGroupOf(o));
  };
  const deletes = same && missing.length === 1 && sent.length === stored.length - 1 && stored.every((o) => o === missing[0] || unchanged(o));
  return normalizeOptions(type, deletes ? sent : [...sent, ...missing]);
}

/** Text of a unique id: its number, after the column's prefix (TASK-12). */
export function uniqueIdText(prop: Pick<DatabaseProperty, "config">, value: CellValue): string {
  if (typeof value !== "number") return "";
  return prop.config.prefix ? `${prop.config.prefix}-${value}` : String(value);
}

/** Address a phone number calls (tel:), or null when it has no digit. */
export function phoneHref(value: string): string | null {
  const n = value.replace(/[^\d+]/g, "");
  return /\d/.test(n) ? `tel:${n}` : null;
}

/** Options a new status column starts with. */
export function defaultStatusOptions(): SelectOption[] {
  return [
    { id: "not_started", name: t("status.notStarted"), color: "gray", group: "todo" },
    { id: "in_progress", name: t("status.inProgress"), color: "blue", group: "in_progress" },
    { id: "done", name: t("status.done"), color: "green", group: "done" },
  ];
}

/**
 * What a rollup computes: the original values, a column calculation, the value of the related row with the latest or
 * earliest date (`rollupDateProperty`), or the distinct values.
 */
export const ROLLUP_VALUE_FUNCTIONS = ["latest_value", "earliest_value", "unique_values"] as const;
export const ROLLUP_FUNCTIONS = ["show_original", ...CALC_FUNCTIONS, ...ROLLUP_VALUE_FUNCTIONS] as const;
export type RollupFunction = (typeof ROLLUP_FUNCTIONS)[number];
/** Rollup functions whose result is a list of original values, shown like the target property. */
export const LIST_ROLLUP_FUNCTIONS: readonly RollupFunction[] = ["show_original", ...ROLLUP_VALUE_FUNCTIONS];

/**
 * Column types that can have a default value: a value as the cells hold it for most, "the person who adds the row" for
 * a person column, a day counted from the day the row is added for a date column.
 */
export const DEFAULT_VALUE_TYPES: readonly PropertyType[] = [
  "text",
  "number",
  "currency",
  "percent",
  "select",
  "multi_select",
  "status",
  "checkbox",
  "url",
  "email",
  "phone",
  "person",
  "date",
];
/** The most days after the day a row is added that a date column's default may be. */
export const DEFAULT_DAYS_MAX = 365;

/**
 * What a new row holds in a column it doesn't name (see columnDefaultCell): a value as the column's cells hold it (an
 * option id for a select or status, a list of them for a multi-select); for a person column `{ kind: "creator" }`, the
 * person who adds the row; for a date column `{ kind: "today", plusDays }`, the day the row is added plus some days.
 */
export const columnDefaultSchema = z.union([
  z.object({ kind: z.literal("creator") }).strict(),
  z.object({ kind: z.literal("today"), plusDays: z.number().int().min(0).max(DEFAULT_DAYS_MAX) }).strict(),
  z.string().max(20000),
  z.number().finite(),
  z.boolean(),
  z.array(z.string().min(1).max(64)).max(100),
]);
export type ColumnDefault = z.infer<typeof columnDefaultSchema>;

/** The longest description of a column, in characters. */
export const PROPERTY_DESCRIPTION_MAX = 1000;

/** The currencies offered for a column of amounts and as the one of a person (ISO 4217). A column keeps any other it was given. */
export const CURRENCIES = [
  ...["EUR", "USD", "GBP", "CHF", "CAD", "AUD", "NZD", "JPY", "CNY", "HKD", "SGD", "KRW", "INR", "BRL", "MXN", "ZAR"],
  ...["SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "TRY", "ILS", "SAR", "AED"],
] as const;
export const currencySchema = z.string().regex(/^[A-Z]{3}$/);

export const propertyConfigSchema = z
  .object({
    /** select / multi_select / status */
    options: z.array(selectOptionSchema).max(OPTIONS_MAX).optional(),
    /** currency: ISO 4217 code */
    currency: currencySchema.optional(),
    /** file: the first image in a row's cell is the row's cover, before the one set by hand. One column of a database at most. */
    cover: z.boolean().optional(),
    /** number / currency / percent */
    decimals: z.number().int().min(0).max(8).optional(),
    /** date */
    includeTime: z.boolean().optional(),
    /** percent: shown as a number (default) or as a progress bar */
    showAs: z.enum(["number", "bar"]).optional(),
    /** unique_id: written before the number, e.g. TASK for TASK-12 */
    prefix: z
      .string()
      .trim()
      .regex(/^[\p{L}\p{N}_]{0,20}$/u)
      .optional(),
    /** relation: the related database. Set at creation. */
    databaseId: z.string().min(1).optional(),
    /** relation: the matching property in the related database, for two-way relations. Managed by the server. */
    twinPropertyId: z.string().min(1).nullable().optional(),
    /**
     * relation of a database to itself with a meaning: "parent" and its twin "children" make sub-items, "blocks" and
     * its twin "blockedBy" make dependencies. Set by the server when the option is turned on; fixed afterwards.
     */
    role: z.enum(["parent", "children", "blocks", "blockedBy"]).optional(),
    /** relation with the "blocks" role: moving a row's dates moves the rows it blocks by as many days. */
    shiftDependents: z.boolean().optional(),
    /** rollup: relation of this database to follow */
    relationPropertyId: z.string().min(1).optional(),
    /** rollup: property of the related database to compute */
    targetPropertyId: z.string().min(1).optional(),
    /** rollup: what to compute (see ROLLUP_FUNCTIONS) */
    rollupFunction: z.enum(ROLLUP_FUNCTIONS as unknown as [string, ...string[]]).optional(),
    /** rollup: only the related rows that match this condition (a filter or filter group on the related database) */
    rollupFilter: z.union([viewFilterSchema.strict(), filterGroupSchema]).nullable().optional(),
    /** rollup with latest_value / earliest_value: the date property of the related database that orders the rows */
    rollupDateProperty: z.string().min(1).max(64).nullable().optional(),
    /** formula: the expression, e.g. prop("Montant") * 1.2 */
    expression: z.string().max(5000).optional(),
    /** formula: how a number result is shown (with currency / decimals above) */
    formulaFormat: z.enum(["number", "currency", "percent", "percent_ratio"]).optional(),
    /** button: what it does when clicked */
    button: buttonConfigSchema.optional(),
    /** any type: what the column is for, in a few words. For those who work with it: public pages leave it out. */
    description: z.string().trim().max(PROPERTY_DESCRIPTION_MAX).optional(),
    /** any type: where it shows in the list of a row opened as a page (see PropertyVisibility); "always" when absent */
    pageVisibility: propertyVisibilitySchema.optional(),
    /**
     * the types of DEFAULT_VALUE_TYPES: what a new row holds when neither the request nor the row template gives a
     * value (see columnDefaultSchema). Absent or null: none. Never on a column that must stay unique.
     */
    default: columnDefaultSchema.nullable().optional(),
    /** plugin: the plugin and which of its column types draws and edits the cells. Set at creation. */
    plugin: z.object({ id: z.string().regex(/^[a-z0-9_]{2,40}$/), type: z.string().regex(/^[a-z0-9_]{2,40}$/) }).optional(),
  })
  .strict();
export type PropertyConfig = z.infer<typeof propertyConfigSchema>;

export interface DatabaseProperty {
  id: string;
  name: string;
  type: PropertyType;
  config: PropertyConfig;
  position: number;
  /** Names the column had before, the last first: only with GET /api/databases/:id, and only when there are any. */
  formerNames?: string[];
}

/** The file column that gives the rows their covers (see PropertyConfig.cover): the first one, as a sync may bring two. */
export const coverPropertyOf = (properties: DatabaseProperty[]): DatabaseProperty | null => properties.find((p) => p.type === "file" && p.config.cover === true) ?? null;

export interface DateValue {
  start: string;
  end?: string | null;
}
export interface FileValue {
  id: string;
  name: string;
}

/** Computed value of a rollup cell. */
export type RollupValue =
  | { kind: "list"; values: CellValue[] }
  | CalcResult;

/** Value stored in a cell, by property type. `null` means empty. Relations hold row ids. */
export type CellValue = string | number | boolean | string[] | DateValue | FileValue[] | RollupValue | FormulaResult | null;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/, { error: () => t("validation.invalidDate") });

/** People a cell of a person column holds, at most. */
export const PERSON_CELL_MAX = 100;

/** Validation of a value written by a user, per property type. */
export function valueSchema(type: PropertyType): z.ZodType<CellValue> {
  switch (type) {
    // A plugin column keeps a text, which the plugin reads and writes as it likes (a number, JSON…).
    case "title":
    case "text":
    case "plugin":
      return z.string().max(20000).nullable() as z.ZodType<CellValue>;
    case "number":
    case "currency":
    case "percent":
      return z.number().finite().nullable() as z.ZodType<CellValue>;
    case "date":
      return z.object({ start: isoDate, end: isoDate.nullable().optional() }).nullable() as z.ZodType<CellValue>;
    case "select":
    case "status":
      return z.string().min(1).max(64).nullable() as z.ZodType<CellValue>;
    case "relation":
      return z.array(z.string().min(1).max(64)).max(500).nullable() as z.ZodType<CellValue>;
    case "multi_select":
      return z.array(z.string().min(1).max(64)).max(100).nullable() as z.ZodType<CellValue>;
    case "person":
      return z.array(z.string().min(1).max(64)).max(PERSON_CELL_MAX).nullable() as z.ZodType<CellValue>;
    case "checkbox":
      return z.boolean().nullable() as z.ZodType<CellValue>;
    case "url":
      // Addresses that run code when clicked are refused; the interface only links the kinds it knows (see linkHref).
      return z
        .string()
        .trim()
        .max(2000)
        .refine((v) => !UNSAFE_URL.test(v.replace(/[\u0000-\u0020]/g, "")))
        .nullable() as z.ZodType<CellValue>;
    case "email":
      return z.string().trim().max(254).nullable() as z.ZodType<CellValue>;
    case "phone":
      return z.string().trim().max(50).nullable() as z.ZodType<CellValue>;
    case "file":
      return z.array(z.object({ id: z.string().uuid(), name: z.string().max(255) })).max(50).nullable() as z.ZodType<CellValue>;
    default:
      return z.never() as unknown as z.ZodType<CellValue>;
  }
}

/** Whether a text is a day of the calendar written YYYY-MM-DD (2026-02-30 is not). */
export function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** A YYYY-MM-DD day moved by some calendar days, whatever the time zone. */
function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * A column's default value, as its settings keep it, when it still fits the column: null when it has none, or one its
 * type or options no longer take (an option removed since, a rule of another type), or one that is not a default at
 * all (settings written past the routes, by an imported database file say, may hold anything). Values come back as
 * the cells hold them (trimmed, each option once).
 */
export function columnDefault(prop: Pick<DatabaseProperty, "type" | "config">): ColumnDefault | null {
  const stored = prop.config.default;
  if (stored === undefined || stored === null || !DEFAULT_VALUE_TYPES.includes(prop.type)) return null;
  const checked = columnDefaultSchema.safeParse(stored);
  if (!checked.success) return null;
  const value = checked.data;
  const rule = typeof value === "object" && !Array.isArray(value) ? value : null;
  if (prop.type === "person") return rule?.kind === "creator" ? rule : null;
  if (prop.type === "date") return rule?.kind === "today" ? rule : null;
  if (rule) return null;
  const parsed = valueSchema(prop.type).safeParse(value);
  if (!parsed.success) return null;
  const cell = parsed.data;
  if (cell === null || cell === "" || (Array.isArray(cell) && !cell.length)) return null;
  const options = new Set((prop.config.options ?? []).map((o) => o.id));
  if (isSingleOption(prop.type)) return options.has(cell as string) ? (cell as string) : null;
  if (prop.type === "multi_select") {
    const ids = cell as string[];
    return ids.every((id) => options.has(id)) ? [...new Set(ids)] : null;
  }
  return cell as ColumnDefault;
}

/**
 * The value a new row gets in a column it doesn't name: the column's default (see columnDefault), with `userId` the
 * person who adds the row and `today` (YYYY-MM-DD) the day it is added. Undefined when there is none.
 */
export function columnDefaultCell(prop: Pick<DatabaseProperty, "type" | "config">, ctx: { userId: string | null; today: string }): CellValue | undefined {
  const value = columnDefault(prop);
  if (value === null) return undefined;
  if (typeof value === "object" && !Array.isArray(value)) {
    if (value.kind === "creator") return ctx.userId ? [ctx.userId] : undefined;
    return { start: addDays(ctx.today, value.plusDays), end: null };
  }
  return value;
}

export interface ViewColumn {
  propertyId: string;
  width?: number;
  hidden?: boolean;
  /** Table: long values go on over several lines, where they are cut at the column's edge otherwise. */
  wrap?: boolean;
}

/** The narrowest a column can be: a checkbox column shows its box alone, any other one still shows part of its name. */
export const CHECKBOX_WIDTH_MIN = 44;
export const COLUMN_WIDTH_MIN = 80;
export const COLUMN_WIDTH_MAX = 1200;

export interface ViewConfig {
  /** The icon of the view's tab, an emoji or an uploaded one (see customIconId); without it, that of its layout. */
  icon?: string | null;
  /** Column order and display settings. Properties missing from the list are shown at the end. */
  columns?: ViewColumn[];
  /** Calculation shown under each column, by property id. */
  calculations?: Record<string, CalcFunction>;
  /** Grouped table: also show each group's calculations in its header, next to its row count (default false). */
  groupHeaderCalcs?: boolean;
  filters?: ViewFilter[];
  /** "and" (default): rows match every filter. "or": rows match at least one. */
  filterMode?: "and" | "or";
  /** Nested AND/OR conditions. When set, it replaces `filters` and `filterMode`; the chips still apply on top. */
  filterGroup?: FilterGroup | null;
  /** Filters shown as chips above the rows, one per column: rows match all of them, and the (advanced) filters above. */
  simpleFilters?: ViewFilter[];
  /** Applied in order: the first sort decides, the next ones break ties. */
  sorts?: ViewSort[];
  /** Property whose values split the rows into groups (board columns). */
  groupBy?: string | null;
  /** Groups folded away (table) or hidden (board), by group key. */
  collapsedGroups?: string[];
  /** Calendar and timeline: the date column rows are placed on (else the first date column). */
  dateProperty?: string | null;
  /** Calendar: a month or a week at a time. */
  calendarMode?: "month" | "week";
  /** Timeline: width of a day, from days to months. */
  timelineScale?: "day" | "week" | "month";
  /** Gallery: shows the row's cover or first image at the top of its card (default true). */
  showPreview?: boolean;
  /** Gallery: null/omitted keeps the legacy preview; a file property selects original images. */
  previewPropertyId?: string | null;
  /** Gallery: how wide the cards are (default medium); there are as many in a row as fit. */
  cardSize?: "small" | "medium" | "large";
  /**
   * Gallery: how the preview image sits in its frame (default "auto"). "cover" fills the frame and may crop,
   * "contain" shows the whole image, "auto" shows the whole image only when its orientation differs from the frame's.
   */
  imageFit?: GalleryImageFit;
  /**
   * Gallery: the preview frame's shape (default "auto"): "landscape" is 16:9, "portrait" 5:7, and "auto" takes the
   * orientation most of the view's loaded previews have, the same for every card.
   */
  previewAspect?: GalleryPreviewAspect;
  /**
   * List and gallery: show the body of each row, read live from the row page (never copied).
   * "excerpt" (list, gallery): its first `bodyPreviewBlocks` blocks; "full" (list): the whole body, row after row.
   */
  bodyPreview?: BodyPreviewMode;
  /** How many top-level blocks an excerpt shows (default 3). */
  bodyPreviewBlocks?: number;
  /**
   * Table, list, gallery, board and timeline: rows shown before "Show more" (each board column on its own), after
   * filters and sorts. Omitted or null: every row, a batch at a time as the reader scrolls.
   */
  rowLimit?: number | null;
  /** Conditional formatting, in order: the first matching rule wins for a target (see formatRules.ts). */
  formatRules?: FormatRule[];
}

/** The view types that can limit their rows; others keep a saved limit dormant. */
export const ROW_LIMIT_VIEWS: readonly ViewType[] = ["table", "list", "gallery", "board", "timeline"];
/** The limits the view menu offers; the API takes any whole number up to ROW_LIMIT_MAX. */
export const ROW_LIMIT_PRESETS = [5, 10, 25, 50] as const;
export const ROW_LIMIT_MAX = 500;

/** How many rows a view shows before "Show more", or null when it shows them all (or its type cannot limit them). */
export function rowLimitOf(view: { type: ViewType; config: ViewConfig } | undefined): number | null {
  const limit = view?.config.rowLimit;
  if (!view || !ROW_LIMIT_VIEWS.includes(view.type) || typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) return null;
  return Math.min(limit, ROW_LIMIT_MAX);
}

export const GALLERY_IMAGE_FITS = ["cover", "contain", "auto"] as const;
export type GalleryImageFit = (typeof GALLERY_IMAGE_FITS)[number];
export const GALLERY_PREVIEW_ASPECTS = ["landscape", "portrait", "auto"] as const;
export type GalleryPreviewAspect = (typeof GALLERY_PREVIEW_ASPECTS)[number];

/**
 * How a gallery preview image of the given natural size is drawn. "auto" fills the frame unless the image is
 * oriented the other way (a portrait image in a landscape frame, or the reverse); square images fill it.
 * An unknown size (not loaded yet) is treated as filling.
 */
export function galleryObjectFit(
  config: Pick<ViewConfig, "imageFit" | "previewAspect">,
  size?: { width: number; height: number } | null,
): "cover" | "contain" {
  const fit = config.imageFit ?? "auto";
  if (fit !== "auto") return fit;
  if (!size || !(size.width > 0) || !(size.height > 0)) return "cover";
  const portraitFrame = (config.previewAspect ?? "landscape") === "portrait";
  return portraitFrame ? (size.width > size.height ? "contain" : "cover") : (size.height > size.width ? "contain" : "cover");
}

/** The frame an "auto" gallery takes: portrait when most measured previews are taller than wide, else landscape. */
export function dominantPreviewAspect(sizes: readonly { width: number; height: number }[]): "landscape" | "portrait" {
  const measured = sizes.filter(s => s.width > 0 && s.height > 0);
  const portrait = measured.filter(s => s.height > s.width).length;
  return portrait * 2 > measured.length ? "portrait" : "landscape";
}

export const BODY_PREVIEW_MODES = ["none", "excerpt", "full"] as const;
export type BodyPreviewMode = (typeof BODY_PREVIEW_MODES)[number];
/** The modes each view type can show; other types keep a saved mode dormant. */
export const BODY_PREVIEW_VIEWS: Partial<Record<ViewType, readonly BodyPreviewMode[]>> = { list: ["excerpt", "full"], gallery: ["excerpt"] };
export const BODY_PREVIEW_DEFAULT_BLOCKS = 3;
export const BODY_PREVIEW_MAX_BLOCKS = 20;
/** Rows whose bodies one request may read. */
export const BODY_PREVIEW_BATCH = 10;

/** The body a view shows for its rows, or null when none (or when its type cannot show the saved mode). */
export function bodyPreviewOf(view: { type: ViewType; config: ViewConfig }): Exclude<BodyPreviewMode, "none"> | null {
  const mode = view.config.bodyPreview;
  return mode && mode !== "none" && BODY_PREVIEW_VIEWS[view.type]?.includes(mode) ? mode : null;
}

/** A row body as a view reads it: the editor's JSON, cut to the excerpt when `truncated`. null: not readable. */
export type RowBodyPreview = { content: { type: "doc"; content?: unknown[] }; truncated: boolean } | null;

export const viewConfigSchema = z
  .object({
    icon: z.string().max(64).nullable().optional(),
    columns: z
      .array(z.object({
        propertyId: z.string().min(1),
        width: z.number().int().min(CHECKBOX_WIDTH_MIN).max(COLUMN_WIDTH_MAX).optional(),
        hidden: z.boolean().optional(),
        wrap: z.boolean().optional().describe("Table: long values go on over several lines instead of being cut (default false)."),
      }))
      .max(500)
      .optional(),
    calculations: z.record(z.string(), z.enum(CALC_FUNCTIONS)).optional(),
    groupHeaderCalcs: z.boolean().optional()
      .describe("Grouped table: also show each group's column calculations in its header, next to its row count (default false)."),
    filters: z.array(viewFilterSchema).max(50).optional(),
    filterMode: z.enum(["and", "or"]).optional(),
    filterGroup: filterGroupSchema.nullable().optional(),
    simpleFilters: z.array(viewFilterSchema).max(50).optional(),
    sorts: z.array(viewSortSchema).max(20).optional(),
    groupBy: z.string().min(1).max(64).nullable().optional(),
    collapsedGroups: z.array(z.string().max(500)).max(500).optional(),
    dateProperty: z.string().min(1).max(64).nullable().optional(),
    calendarMode: z.enum(["month", "week"]).optional(),
    timelineScale: z.enum(["day", "week", "month"]).optional(),
    showPreview: z.boolean().optional(),
    previewPropertyId: z.string().min(1).max(64).nullable().optional(),
    cardSize: z.enum(["small", "medium", "large"]).optional(),
    imageFit: z.enum(GALLERY_IMAGE_FITS).optional()
      .describe("Gallery: auto (default) shows the whole image only when it is oriented differently from the frame, otherwise fills it; cover always fills the frame and may crop; contain always shows the whole image."),
    previewAspect: z.enum(GALLERY_PREVIEW_ASPECTS).optional()
      .describe("Gallery: shape of the preview frame: auto (default) takes the orientation most of the view's images have; landscape (16:9) or portrait (5:7) fix it."),
    bodyPreview: z.enum(BODY_PREVIEW_MODES).optional(),
    bodyPreviewBlocks: z.number().int().min(1).max(BODY_PREVIEW_MAX_BLOCKS).optional(),
    rowLimit: z.number().int().min(1).max(ROW_LIMIT_MAX).nullable().optional()
      .describe("Rows the app shows before Show more (1-500), after filters and sorts; per column on a board; null shows every row. Not for calendar views."),
    formatRules: formatRulesSchema.optional(),
  })
  .passthrough();

export interface DatabaseViewInfo {
  id: string;
  name: string;
  type: ViewType;
  config: ViewConfig;
  position: number;
  /** Non-sensitive indication from native import provenance; never an authorization decision. */
  importState?: "converted" | "degraded" | "locally_modified";
}

export interface DatabaseRow {
  id: string;
  title: string;
  icon: string | null;
  /** Values by property id, computed properties included. */
  values: Record<string, CellValue>;
  /** The row page's cover, or (for galleries) the first image of its content. */
  cover: string | null;
  coverPosition: number;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
}

/** Most unique constraints a database may have, and the most columns one constraint may combine. */
export const UNIQUE_CONSTRAINTS_MAX = 5;
export const UNIQUE_CONSTRAINT_COLUMNS_MAX = 3;
/** Column types whose values can be declared unique. */
export const UNIQUE_CONSTRAINT_TYPES: readonly PropertyType[] = ["text", "number", "select", "url", "email", "phone"];

/** Values that must not repeat across the rows of a database (alone or as a combination of columns). Empty values are never compared. */
export interface UniqueConstraint {
  id: string;
  /** One to three columns; a combination is unique together. */
  propertyIds: string[];
  /** Ignore capital letters in text values (default true). */
  caseInsensitive: boolean;
  /** Ignore spaces around text values (default true). */
  trim: boolean;
}

export const uniqueConstraintInputSchema = z.object({
  propertyIds: z.array(z.string().min(1).max(64)).min(1).max(UNIQUE_CONSTRAINT_COLUMNS_MAX),
  caseInsensitive: z.boolean().optional(),
  trim: z.boolean().optional(),
});
export const uniqueConstraintsInputSchema = z.object({ constraints: z.array(uniqueConstraintInputSchema).max(UNIQUE_CONSTRAINTS_MAX) });

export interface DatabaseData {
  id: string;
  title: string;
  icon: string | null;
  role: PageRole;
  /** Columns and views can't be changed (rows still can). */
  locked: boolean;
  properties: DatabaseProperty[];
  views: DatabaseViewInfo[];
  rows: DatabaseRow[];
  /** Fresh private session evidence, never persisted or included in public responses. */
  galleryPreviews?: { accountId: string; sessionEpoch: string; views: Record<string, Record<string, string>> };
  /** Live, authorized targets of saved relation identity predicates, scoped to their property. */
  relationIdentityTargets?: Record<string, readonly string[]>;
  /** Names of the people referenced by person / created_by cells. */
  people: Record<string, string>;
  /** Rows referenced by relation cells, when the reader can see their database. */
  related: Record<string, RelatedRow>;
  /** For each rollup property: the property it computes, or null when unavailable. */
  rollupTargets: Record<string, DatabaseProperty | null>;
  /** Row templates, offered when adding a row. */
  templates: RowTemplate[];
  /** Template new rows start from, unless another (or a blank row) is chosen. */
  defaultTemplateId: string | null;
  /** Values that must stay unique, when the database declares any. */
  uniqueConstraints?: UniqueConstraint[];
  /**
   * Shown in a linked view (another page): `views` are that block's own, and these say whether the reader may change
   * them (an editor of the page may, even if they can only read the database).
   */
  linked?: { pageId: string; blockId: string; canEditViews: boolean };
  /** Set when `rows` are only the first rows of one linked view (see canSliceView). */
  slice?: DatabaseSlice;
}

export interface RowTemplate {
  id: string;
  title: string;
  icon: string | null;
}

export interface RelatedRow {
  title: string;
  icon: string | null;
  databaseId: string;
}

/** A database the user can link to. */
export interface DatabaseSummary {
  id: string;
  title: string;
  icon: string | null;
  workspaceId: string;
}

export const createDatabaseInput = z.object({
  workspaceId: z.string().min(1),
  parentId: z.string().min(1).nullable().default(null),
  title: z.string().max(500).default(""),
});

export const createPropertyInput = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(PROPERTY_TYPES).refine((type) => type !== "title", { error: () => t("validation.oneTitleColumn") }),
  config: propertyConfigSchema.default({}),
  /** relation: also add a matching property to the related database. */
  twoWay: z.boolean().optional(),
});

export const updatePropertyInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z.enum(PROPERTY_TYPES).optional(),
  config: propertyConfigSchema.optional(),
  /**
   * Where the property shows on the pages of the database's rows, changed on its own: merged into the settings the
   * server has ("always" removes it), so a client's older copy of the other settings is never written back.
   */
  pageVisibility: propertyVisibilitySchema.optional(),
  /** What the column is for, changed on its own, merged in the same way; an empty text removes it. */
  description: z.string().trim().max(PROPERTY_DESCRIPTION_MAX).optional(),
  /**
   * select, multi_select, status: the order of the options, as a list of their ids, changed on its own: the options the
   * server has are put in that order (see optionsInOrder), so a client's older copy of the column never removes one, nor
   * empties the cells that hold it. Not with `type` or `config`.
   */
  optionOrder: z.array(z.string().min(1).max(64)).max(OPTIONS_MAX).optional(),
  /**
   * select, multi_select, status: one new option, sent on its own: it is added to the options the server has (see
   * withNewOption), so a client's older copy of the column never removes one, nor empties the cells that hold it. The
   * answer names the option to use, which is the stored one when the column already has its id or its name. Not with
   * `type`, `config` or `optionOrder`.
   */
  addOption: selectOptionSchema.optional(),
  /**
   * select, multi_select, status: what changes of one option (its name, its color, in a status its category), and the id of
   * one to delete, which empties the cells that hold it. Sent on their own for the same reason, and each alone.
   */
  updateOption: optionChangeSchema.optional(),
  deleteOption: selectOptionSchema.shape.id.optional(),
  position: z.number().int().min(0).optional(),
  /** Changes nothing, and says how many cells the change would empty or convert (see PropertyTried). */
  dryRun: z.boolean().optional(),
});

/** What a change of a column would do, tried with `dryRun`: the rows looked at, and how many of their cells would be emptied or converted. */
export interface PropertyTried {
  dryRun: true;
  rows: number;
  cleared: number;
  converted: number;
}

/** A copy of a column: its name, and whether it comes with the column's values. */
export const duplicatePropertyInput = z.object({
  name: z.string().trim().min(1).max(100),
  values: z.boolean().default(true),
});

export const rowInput = z.object({
  title: z.string().max(500).optional(),
  values: z.record(z.string(), z.unknown()).default({}),
  /** The row's icon (an emoji or a stored icon). Absent: unchanged (new rows: the template's, if any); null: none. */
  icon: z.string().max(64).nullable().optional(),
  /** New rows: the template to start from. Absent: the database's default template; null: a blank row. */
  templateId: z.string().min(1).max(64).nullable().optional(),
  /** New rows: placed right after this row (null: first). Absent: last. */
  after: z.string().min(1).max(64).nullable().optional(),
  /**
   * New rows: the caller's day (YYYY-MM-DD, in their own time zone), which the default values of date columns count
   * from. Taken only within a day of the date in UTC; otherwise, or when absent, the server's day counts.
   */
  today: z.string().refine(isCalendarDay).optional(),
});

/** The most rows that are changed, or moved to the trash, with one request. */
export const ROWS_AT_ONCE_MAX = 1000;

/** What is done with the value given to several rows: it takes the place of each row's own, or is added to it or taken out of it. */
export const ROWS_EDIT_MODES = ["set", "add", "remove"] as const;
export type RowsEditMode = (typeof ROWS_EDIT_MODES)[number];

/** Types whose cells hold a list, which something can be added to. */
const LIST_TYPES: readonly PropertyType[] = ["multi_select", "person", "relation"];

/**
 * The ways one value can be given to several rows in this column; none for one that can't be changed so. The title and the files
 * are each row's own (a file belongs to the row it was added to), and so are the sub-items: a row has one parent, so the last of
 * the rows would take them from all others.
 */
export function rowsEditModes(prop: Pick<DatabaseProperty, "type" | "config">): readonly RowsEditMode[] {
  if (COMPUTED_TYPES.includes(prop.type) || prop.type === "title" || prop.type === "file" || prop.config.role === "children") return [];
  return LIST_TYPES.includes(prop.type) && prop.config.role !== "parent" ? ROWS_EDIT_MODES : ["set"];
}

/** What a cell holds once a value was given to several rows. What it holds already stays when something is added or taken out. */
export function editedCell(now: CellValue, value: CellValue, mode: RowsEditMode): CellValue {
  if (mode === "set") return value;
  const own = Array.isArray(now) ? (now as string[]) : [];
  const given = Array.isArray(value) ? (value as string[]) : [];
  const next = mode === "add" ? [...own, ...given.filter((id) => !own.includes(id))] : own.filter((id) => !given.includes(id));
  return next.length ? next : null;
}

/** Whether two cells hold the same for whoever looks at them: an empty text or list, and a box that isn't ticked, are nothing. */
export function sameCell(a: unknown, b: unknown): boolean {
  const plain = (v: unknown): unknown => {
    if (v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length)) return null;
    if (typeof v !== "object" || v === null) return v;
    if (Array.isArray(v)) return v.map((one: Partial<FileValue> | string | null) => (one && typeof one === "object" ? [one.id, one.name] : one));
    const { start, end } = v as Partial<DateValue>;
    return start === undefined ? v : [start, end ?? null];
  };
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
}

const rowsOnce = (ids: string[]) => new Set(ids).size === ids.length;

/**
 * One column changed in several rows: a value for all of them (null empties the cells), or, to go back, what each of them held
 * before (the `cells` that the change answered with) and the type the column had.
 */
export const editRowsInput = z.union([
  z
    .object({
      ids: z.array(z.string().min(1).max(64)).min(1).max(ROWS_AT_ONCE_MAX).refine(rowsOnce),
      propertyId: z.string().min(1).max(64),
      value: z.unknown(),
      mode: z.enum(ROWS_EDIT_MODES).default("set"),
    })
    .strict(),
  z
    .object({
      propertyId: z.string().min(1).max(64),
      type: z.enum(PROPERTY_TYPES),
      back: z
        .array(z.object({ rowId: z.string().min(1).max(64), before: z.unknown(), after: z.unknown() }).strict())
        .min(1)
        .max(ROWS_AT_ONCE_MAX)
        .refine((rows) => rowsOnce(rows.map((row) => row.rowId))),
    })
    .strict(),
]);

export type EditRowsInput = z.input<typeof editRowsInput>;

/** Rows that one call gives a template, at most: each of them gets its own copy of all files and subpages of it. */
export const TEMPLATE_ROWS_MAX = 100;

/** A row template for rows that are there: what it holds goes after what they hold, and into their empty cells. */
export const applyRowTemplateInput = z
  .object({
    templateId: z.string().min(1).max(64),
    rowIds: z.array(z.string().min(1).max(64)).min(1).max(TEMPLATE_ROWS_MAX).refine(rowsOnce),
  })
  .strict();

/** How many rows got the template, and how many were left as they are: locked, gone, or not the person's to change. */
export interface RowTemplateApplied {
  applied: number;
  skipped: number;
  /** Automations ran for the change: any row may hold something else. */
  automationsRan?: true;
}

/** What changing a column in several rows did. */
export interface RowsEdited {
  /** How many rows hold something else now. */
  changed: number;
  /** Going back: how many rows were left as they are, as somebody changed them since, or they are locked, gone or out of reach. */
  stayed: number;
  /** Each of the rows, with what its cell held before and holds now: what it takes to go back. */
  cells: { rowId: string; before: CellValue; after: CellValue }[];
  /** Steps of the database's automations ran for the change: they may have changed other rows too. */
  automationsRan?: true;
}

/** Puts a row right after another one (null: first), in the database's manual order. */
export const moveRowInput = z.object({
  after: z.string().min(1).max(64).nullable(),
});

export const updateViewInput = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  type: z.enum(VIEW_TYPES).optional(),
  config: viewConfigSchema.optional(),
  configPatch: viewConfigSchema.strict().optional(),
  position: z.number().int().min(0).optional(),
  /** Confirms an imported view's current settings, which clears its import warning. Ignored for other views. */
  markImportReviewed: z.literal(true).optional(),
}).refine(input => !(input.config !== undefined && input.configPatch !== undefined), "Supply config or configPatch, not both.");

/** Where a linked view is: the page showing the database, and its block's `linkId` there. */
export const viewOwnerSchema = z.object({ pageId: z.string().min(1).max(100), blockId: z.string().min(1).max(100) });
export type ViewOwner = z.infer<typeof viewOwnerSchema>;

export const createViewInput = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(VIEW_TYPES).default("table"),
  /** Copies the settings of another view of the same database. */
  duplicateOf: z.string().min(1).optional(),
  /** A view of a linked view: the page showing it and the block's id there. */
  owner: viewOwnerSchema.optional(),
});

const UNSAFE_URL = /^(javascript|data|vbscript|file|blob):/i;

/**
 * Where a "link" cell leads when clicked: the address itself for http(s), mailto and tel, "https://" in front of an
 * address written without a scheme, and null (shown as plain text) for anything else.
 */
export function linkHref(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v.replace(/[\u0000-\u0020]/g, ""))?.[1]?.toLowerCase();
  // "example.com:8080/x" is a host and a port, not a scheme.
  if (!scheme || /^[a-z0-9.-]+:\d+(\/|$)/i.test(v)) return `https://${v}`;
  return ["http", "https", "mailto", "tel"].includes(scheme) ? v : null;
}

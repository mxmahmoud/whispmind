import {
  AI_STEP_KINDS_MAX,
  AI_STEP_ROWS_MAX,
  isPlaceName,
  LOCALES,
  rowsEachMax,
  t,
  tIn,
  type AiStepEach,
  type AiStepRate,
  type DatabaseProperty,
  type DatabaseRow,
  type DatabaseViewInfo,
  type MessageKey,
  type PropertyConfig,
  type PropertyType,
} from "@whispmind/shared";

/*
 * What a routine is told of the rows it adds: how many, of which kinds, and how they are rated. The pure parts of
 * buttons/RowsFound.tsx, which both a task in words and an AI step among fixed steps draw. The server checks all of it again.
 */

/** The settings of rows, as an AI step's output and a task's result both hold them. */
export interface RowsSettings {
  databaseId: string;
  max: number;
  values: Record<string, string>;
  each?: AiStepEach;
  rate?: AiStepRate;
  within?: number;
  oneStory?: true;
}

type Columns = readonly DatabaseProperty[];

const optionsOf = (column: DatabaseProperty | undefined) => column?.config.options ?? [];

/** Without the value of a column that the app fills in itself from now on. */
function withoutValues(values: Record<string, string>, ...ids: (string | undefined)[]): Record<string, string> {
  return ids.some((id) => id !== undefined && id in values) ? Object.fromEntries(Object.entries(values).filter(([id]) => !ids.includes(id))) : values;
}

/** With `within` or `oneStory` chosen otherwise. What isn't chosen is left out, as a stored step has it. */
export function withChoice<T extends RowsSettings, K extends "within" | "oneStory">(settings: T, key: K, value: RowsSettings[K]): T {
  const next: T = { ...settings };
  if (value === undefined) delete next[key];
  else Object.assign(next, { [key]: value });
  return next;
}

/**
 * The date by which a run tells how soon something begins, as the server finds it: the one after which an entry is over, else the first
 * one, of those that the AI fills in.
 */
export function dateLookedAt(columns: Columns, { values, rate }: Pick<RowsSettings, "values" | "rate">): DatabaseProperty | undefined {
  const dates = columns.filter((c) => c.type === "date" && !values[c.id]?.trim());
  return dates.find((c) => c.id === rate?.overId) ?? dates[0];
}

/** Whether "the same story from another website" is a question: only where every page is an entry otherwise, and entries have a page. */
export const goesByPages = (columns: Columns, { each, rate }: Pick<RowsSettings, "each" | "rate">): boolean =>
  !each && !rate && columns.some((c) => c.type === "url");

/* ---------- Kinds ---------- */

/**
 * The columns whose choices can be looked for one by one. Not the one in which people say what they thought of an entry, known by its
 * name and its choices, unless it is the one `chosen`.
 */
export const kindColumns = (columns: Columns, chosen?: string): DatabaseProperty[] =>
  columns.filter((c) => (c.type === "select" || c.type === "multi_select") && optionsOf(c).length > 0 && (c.id === chosen || !opinionMarks([c])));

/** The choices looked for, by their ids: those chosen that are still there, or all, as far as a run takes them. */
export function kindsLookedFor(column: DatabaseProperty | undefined, each: AiStepEach): string[] {
  const ids = optionsOf(column).map((o) => o.id);
  return (each.optionIds ? each.optionIds.filter((id) => ids.includes(id)) : ids).slice(0, AI_STEP_KINDS_MAX);
}

/** How many rows may be asked for, of each kind where there are some. */
export const mostOf = (columns: Columns, { each }: Pick<RowsSettings, "each">): number =>
  each ? rowsEachMax(kindsLookedFor(columns.find((c) => c.id === each.propertyId), each).length) : AI_STEP_ROWS_MAX;

/** Other kinds, or none: with more of them there are fewer rows of each. */
export function withEach<T extends RowsSettings>(settings: T, each: AiStepEach | undefined, columns: Columns): T {
  const next: T = { ...settings, values: withoutValues(settings.values, each?.propertyId) };
  if (each) next.each = each;
  else delete next.each;
  next.max = Math.min(next.max, mostOf(columns, next));
  return next;
}

/**
 * One kind ticked, or no longer. All of them ticked is "all there are", those added later included, as long as a run can look for that
 * many. The last one stays: to look for none, no column is chosen.
 */
export function toggledKind(column: DatabaseProperty, each: AiStepEach, id: string, on: boolean): AiStepEach {
  const all = optionsOf(column).map((o) => o.id);
  const now = kindsLookedFor(column, each);
  const next = all.filter((one) => (one === id ? on : now.includes(one)));
  if (!next.length || next.length > AI_STEP_KINDS_MAX) return each;
  return { propertyId: column.id, ...(next.length < all.length ? { optionIds: next } : {}) };
}

/* ---------- What a rating goes by ---------- */

/** What of a rating is gone from the database, or of another type by now, beside the column for the number. The server refuses each. */
export function goneOf(rate: AiStepRate, { properties, views }: { properties: Columns; views?: readonly Pick<DatabaseViewInfo, "id">[] }) {
  const gone = (id: string | undefined, ...types: PropertyType[]) => !!id && !properties.some((c) => c.id === id && types.includes(c.type));
  return {
    reason: gone(rate.reasonId, "text"),
    over: gone(rate.overId, "date"),
    marks: gone(rate.marks?.propertyId, "select", "status"),
    view: !!rate.viewId && !!views && !views.some((v) => v.id === rate.viewId),
  };
}

/* ---------- Columns by their names ---------- */

/** The columns that help, in the order they are added. */
const HELPFUL = ["what", "date", "price", "link", "added", "rating", "why", "opinion"] as const;
export type HelpfulColumn = (typeof HELPFUL)[number];

const COLUMN_TYPES: Record<HelpfulColumn, PropertyType> = { what: "text", date: "date", price: "currency", link: "url", added: "created_time", rating: "number", why: "text", opinion: "select" };
/** What the app calls such a column. */
export const COLUMN_NAMES: Record<HelpfulColumn, MessageKey> = {
  what: "routine.find.column.what",
  date: "routine.find.column.date",
  price: "routine.find.column.price",
  link: "routine.find.column.link",
  added: "routine.find.column.added",
  rating: "routine.find.column.rating",
  why: "routine.find.column.why",
  opinion: "routine.find.column.opinion",
};

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Other names for the same, beside those that the app gives them in its languages. */
const ALSO: Partial<Record<HelpfulColumn, string>> = {
  rating: "score stars points wertung punkte sterne evaluation puntuacion puntos voto punteggio",
  why: "reason because grund begrundung raison razon motivo",
};
const namesOf = (column: HelpfulColumn) => new Set([...LOCALES.map((locale) => fold(tIn(locale, COLUMN_NAMES[column]))), ...(ALSO[column]?.split(" ") ?? [])]);
/** What sets the app's rating apart from a column of the same name in which somebody keeps numbers of their own. */
const SCALE = " (0–100)";
const isNamed = (column: DatabaseProperty, as: HelpfulColumn) => namesOf(as).has(fold(column.name.replace(SCALE, "").replace(as === "opinion" ? / \d+$/ : "", "")));

/** Whether a column of this name is there. */
export const isTaken = (name: string, columns: Columns) => columns.some((c) => fold(c.name) === fold(name));
/** A name no other column has yet ("Kind", "Kind 2"…). */
export function freeName(base: string, columns: Columns): string {
  let name = base;
  for (let i = 2; isTaken(name, columns); i++) name = `${base} ${i}`;
  return name;
}

/** What a column to add is called in this database. */
export function nameToAdd(key: HelpfulColumn, columns: Columns): string {
  const name = t(COLUMN_NAMES[key]);
  if (key === "opinion") return freeName(name, columns);
  return key === "rating" && columns.some((c) => fold(c.name) === fold(name)) ? `${name}${SCALE}` : name;
}

/**
 * The number column a rating goes to when nobody chose one: called like it, and without a scale of somebody's own, such as 1 to 5. Any
 * other stays theirs to choose, however empty it is.
 */
export function ratingColumn(columns: Columns, rows: readonly Pick<DatabaseRow, "values">[]): DatabaseProperty | undefined {
  return columns.find((c) => {
    if (c.type !== "number" || !isNamed(c, "rating")) return false;
    const numbers = rows.map((row) => row.values[c.id]).filter((value) => typeof value === "number");
    return numbers.every((n) => n === 0) || numbers.some((n) => n > 10);
  });
}
/** The choices of the column for one's opinion. */
const OPINIONS = [
  { id: "good", says: "liked", name: "routine.find.good", color: "green" },
  { id: "not_for_me", says: "disliked", name: "routine.find.disliked", color: "red" },
] as const;
/** What such a column is made with: its choices, in the language of whoever adds it, and what it is for. */
export const opinionConfig = (): PropertyConfig => ({
  options: OPINIONS.map(({ id, name, color }) => ({ id, name: t(name), color })),
  description: t("routine.find.opinionAbout"),
});
const opinionColumns = (columns: Columns) => columns.filter((c) => (c.type === "select" || c.type === "status") && optionsOf(c).length > 0 && isNamed(c, "opinion"));
/** What the choices of such a column say, by their names in any language; nothing when they have other names. */
export function opinionMarks(columns: Columns): AiStepRate["marks"] {
  for (const column of opinionColumns(columns)) {
    const [liked, disliked] = OPINIONS.map(({ name }) => {
      const names = new Set(LOCALES.map((locale) => fold(tIn(locale, name))));
      return optionsOf(column).filter((o) => names.has(fold(o.name))).map((o) => o.id);
    }) as [string[], string[]];
    if (liked.length || disliked.length) return { propertyId: column.id, liked, disliked };
  }
  return undefined;
}

const reasonColumn = (columns: Columns) => columns.find((c) => c.type === "text" && isNamed(c, "why"));

/** A rating with what the database offers for it; its column is left open where there is none ("" is listed as left to do). */
export function pickedRate(columns: Columns, rows: readonly Pick<DatabaseRow, "values">[], each?: AiStepEach): AiStepRate {
  const free = columns.filter((c) => c.id !== each?.propertyId);
  const reason = reasonColumn(free);
  const over = free.find((c) => c.type === "date");
  const marks = opinionMarks(free);
  return { propertyId: ratingColumn(free, rows)?.id ?? "", ...(reason ? { reasonId: reason.id } : {}), ...(over ? { overId: over.id } : {}), ...(marks ? { marks } : {}) };
}

/** Another rating, or none. A setting without a value is left out, as a stored step has it. */
export function withRate<T extends RowsSettings>(settings: T, rate: { [K in keyof AiStepRate]: AiStepRate[K] | undefined } | undefined): T {
  const next: T = { ...settings, values: withoutValues(settings.values, rate?.propertyId, rate?.reasonId) };
  if (rate) next.rate = Object.fromEntries(Object.entries(rate).filter(([, value]) => value !== undefined)) as AiStepRate;
  else delete next.rate;
  return next;
}

/** What the app fills in itself of each row: these columns aren't offered for values of one's own. */
export const ownColumns = ({ each, rate }: Pick<RowsSettings, "each" | "rate">): Set<string> =>
  new Set([each?.propertyId, rate?.propertyId, rate?.reasonId].filter((id): id is string => !!id));

/* ---------- Columns that help ---------- */

export interface Helpful {
  /** The columns to add. */
  columns: { key: HelpfulColumn; type: PropertyType; config: PropertyConfig }[];
  /** Whether a view that shows the best first is to be added. */
  view: boolean;
}

/**
 * What a database lacks for such rows: a text that says what a thing is, a date, a price, a link to the page it was found on, when each was
 * added, a rating, a reason, one's opinion, and a view by the rating. The text is what a rating learns of an entry beside its name, day,
 * place, price and kind (the first text column that is neither the reason nor the place): without one, it has to go by the name.
 */
export function helpfulFor(columns: Columns, views: readonly Pick<DatabaseViewInfo, "config">[], rows: readonly Pick<DatabaseRow, "values">[], rate?: AiStepRate): Helpful {
  const has = (type: PropertyType) => columns.some((c) => c.type === type);
  const rating = columns.find((c) => c.id === rate?.propertyId) ?? ratingColumn(columns, rows);
  const there: Record<HelpfulColumn, boolean> = {
    what: columns.some((c) => c.type === "text" && c.id !== rate?.reasonId && !isNamed(c, "why") && !isPlaceName(c.name)),
    date: has("date"),
    price: has("currency"),
    link: has("url"),
    added: has("created_time"),
    rating: !!rating,
    why: columns.some((c) => c.id === rate?.reasonId) || !!reasonColumn(columns),
    opinion: columns.some((c) => c.id === rate?.marks?.propertyId) || !!opinionColumns(columns).length,
  };
  const currency = columns.find((c) => c.config.currency)?.config.currency ?? "EUR";
  return {
    columns: HELPFUL.filter((key) => !there[key]).map((key) => ({ key, type: COLUMN_TYPES[key], config: key === "price" ? { currency } : key === "opinion" ? opinionConfig() : {} })),
    view: !rating || !views.some((view) => view.config.sorts?.some((sort) => sort.propertyId === rating.id)),
  };
}

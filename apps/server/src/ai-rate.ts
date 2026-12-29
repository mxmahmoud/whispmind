import { and, eq, inArray } from "drizzle-orm";
import { AI_STEP_RATED_MAX, LOCALES, tIn, type AiRated, type AiStepRate, type DatabaseProperty } from "@whispmind/shared";
import { byNearness, lastDay, type Entries, type Entry } from "./ai-finds.js";
import type { Db } from "./db/index.js";
import { databaseProperties, ratedCells } from "./db/schema.js";

/**
 * The rating of a routine's entries: which of those there already are rated anew, whose number stands in a cell, and what is written.
 * A cell for a rating or its reason may be written when it is empty, or still holds exactly what a routine wrote there last. Whatever
 * else it holds was typed by a person, and stays for good; once they empty the cell, it is rated again.
 */

/** Entries that are over and don't stand at 0 yet: so many in a run, without a call. */
export const OVER_MAX = 200;
/** How far apart an old rating and a new one have to be: else every run would change every entry. */
export const LEAST_CHANGE = 5;
/** The marks given with a rating: so many of each kind. */
export const MARKS_MAX = 20;

/** What the columns of a rating are now: null when the one for the number is gone. */
export interface RateColumns {
  rating: DatabaseProperty;
  reason: DatabaseProperty | null;
  over: DatabaseProperty | null;
  marks: DatabaseProperty | null;
}

export function rateColumns(properties: readonly DatabaseProperty[], rate: AiStepRate): RateColumns | null {
  const find = (id: string | undefined, ...types: string[]) => properties.find((p) => p.id === id && types.includes(p.type)) ?? null;
  const rating = find(rate.propertyId, "number");
  return rating && { rating, reason: find(rate.reasonId, "text"), over: find(rate.overId, "date"), marks: find(rate.marks?.propertyId, "select", "status") };
}

/** Whose value a cell holds, by row and column, as far as a routine wrote there. */
export type Written = (rowId: string, propertyId: string) => string | undefined;

export function writtenCells(db: Db, columns: readonly (string | undefined)[]): Written {
  const ids = columns.filter((id) => id !== undefined);
  const notes = ids.length ? db.select().from(ratedCells).where(inArray(ratedCells.propertyId, ids)).all() : [];
  const known = new Map(notes.map((note) => [`${note.rowId} ${note.propertyId}`, note.value]));
  return (rowId, propertyId) => known.get(`${rowId} ${propertyId}`);
}

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";

/** Whether a routine may write in a cell: it is empty, or holds what a routine wrote. */
export const mayWrite = ({ id, values }: Entry, propertyId: string, written: Written): boolean =>
  isEmpty(values[propertyId]) || written(id, propertyId) === JSON.stringify(values[propertyId]);

/** Notes what a cell holds after a routine wrote in it, read back as it was stored. */
export function noteWritten(db: Db, rowId: string, propertyId: string, value: unknown) {
  // The column may be gone by now.
  if (isEmpty(value) || !db.select({ id: databaseProperties.id }).from(databaseProperties).where(eq(databaseProperties.id, propertyId)).get()) {
    db.delete(ratedCells)
      .where(and(eq(ratedCells.rowId, rowId), eq(ratedCells.propertyId, propertyId)))
      .run();
    return;
  }
  const set = { value: JSON.stringify(value) };
  db.insert(ratedCells)
    .values({ rowId, propertyId, ...set })
    .onConflictDoUpdate({ target: [ratedCells.rowId, ratedCells.propertyId], set })
    .run();
}

const ratingOf = (entry: Entry, { rating }: RateColumns) => {
  const value = entry.values[rating.id];
  return typeof value === "number" ? value : null;
};
const reasonOf = (entry: Entry, { reason }: RateColumns) => {
  const value = reason ? entry.values[reason.id] : null;
  return typeof value === "string" && value ? value : null;
};

/** What a routine gives as the reason of an entry that is over, in each language: its owner may have used another one then. */
const OVER_TEXTS: readonly string[] = LOCALES.map((locale) => tIn(locale, "routine.find.isOver"));
/**
 * Whether an entry stands at 0 because it was over, by the reason that a routine wrote beside it. That is the app's own mark and no
 * rating, and untrue once the entry has a later date. Without a column for the reason, nothing tells it from a rating of 0.
 */
const markedOver = (entry: Entry, columns: RateColumns, written: Written) =>
  ratingOf(entry, columns) === 0 && OVER_TEXTS.includes(reasonOf(entry, columns) ?? "") && mayWrite(entry, columns.reason!.id, written);

/**
 * Which entries a run rates anew, of those that its routine looks at (`rows`): the ones without a rating first, then the next ones, then
 * the last added; and which of them are over, and sink to 0. One whose number a person typed is among neither. `onlyNew`: none but those
 * without a rating, which are new, were emptied, or were over and got a later date.
 */
export function toRate(entries: Entries, rows: readonly Entry[], columns: RateColumns, written: Written, today: string, onlyNew = false): { rows: string[]; over: string[] } {
  const open: Entry[] = [];
  const over: string[] = [];
  for (const row of byNearness(rows, columns.over?.id, today)) {
    if (!mayWrite(row, columns.rating.id, written)) continue;
    const day = lastDay(row, columns.over?.id);
    if (!day || day >= today) open.push(row);
    else if (ratingOf(row, columns) !== 0 && over.length < OVER_MAX) over.push(row.id);
  }
  const unrated = open.filter((row) => ratingOf(row, columns) === null || markedOver(row, columns, written));
  const rated = onlyNew ? [] : open.filter((row) => !unrated.includes(row));
  return { rows: [...unrated, ...rated].slice(0, AI_STEP_RATED_MAX).map((row) => row.id), over };
}

/**
 * What a new rating changes of an entry; null for nothing. An old number less than LEAST_CHANGE away stays, with its reason; a cell that a
 * person filled in stays by itself.
 */
export function ratedAnew(entry: Entry, columns: RateColumns, written: Written, given: { rating: number; reason?: string }): AiRated | null {
  if (!mayWrite(entry, columns.rating.id, written)) return null;
  const [was, wasReason] = [ratingOf(entry, columns), reasonOf(entry, columns)];
  const over = markedOver(entry, columns, written);
  const stays = !over && was !== null && was !== given.rating && Math.abs(was - given.rating) < LEAST_CHANGE && given.rating !== 0;
  const rating = stays || was === given.rating ? undefined : given.rating;
  const mayReason = !!columns.reason && !!given.reason && given.reason !== wasReason && mayWrite(entry, columns.reason.id, written);
  // A number that stays keeps the reason it has, but for the one that it was over: that goes also when no other was given.
  const reason = mayReason && (rating !== undefined || wasReason === null || over) ? given.reason : over ? "" : undefined;
  if (rating === undefined && reason === undefined) return null;
  return { rowId: entry.id, ...(rating !== undefined ? { rating } : {}), ...(reason !== undefined ? { reason } : {}), was, ...(columns.reason ? { wasReason } : {}) };
}

/**
 * What a person said of entries: those they marked, and those whose rating they typed, the last changed first. `highest`: the highest
 * number they typed.
 */
export function marksOf(entries: Entries, columns: RateColumns, marks: AiStepRate["marks"], written: Written): { liked: string[]; disliked: string[]; typed: string[]; highest: number } {
  const last = [...entries.rows].sort((a, b) => b.changedAt.getTime() - a.changedAt.getTime()).filter((row) => row.title.trim());
  const marked = (options: readonly string[] | undefined) =>
    columns.marks && options?.length ? last.filter((row) => options.includes(row.values[columns.marks!.id] as string)).slice(0, MARKS_MAX).map((row) => row.title) : [];
  const typed = last.filter((row) => ratingOf(row, columns) !== null && !mayWrite(row, columns.rating.id, written));
  return {
    liked: marked(marks?.liked),
    disliked: marked(marks?.disliked),
    typed: typed.slice(0, MARKS_MAX).map((row) => `${row.title}: ${ratingOf(row, columns)}`),
    highest: typed.reduce((most, row) => Math.max(most, ratingOf(row, columns)!), 0),
  };
}

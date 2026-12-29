import { and, eq, sql } from "drizzle-orm";
import { dayIn, isPlaceName, isTimeZone, zonedInstant, type CellValue, type DatabaseProperty, type DateValue } from "@whispmind/shared";
import type { FillColumn } from "./ai-changes.js";
import { compared, overOn, type Compared } from "./ai-doubles.js";
import { linkKey } from "./ai-links.js";
import { listProperties, listRowPages, listTrashedRowPages, toRow } from "./databases.js";
import type { Db } from "./db/index.js";
import { automationRuns, automations } from "./db/schema.js";

/**
 * The entries of a database as a routine that looks for new ones reads them: the few columns by which two are told apart (ai-doubles.ts),
 * and a line of each for the model, which is then to look for others. Stored cells of this database only: whoever can read it reads them.
 * What is in its trash, and what a routine proposed and its owner hasn't decided on, is compared with as well, and goes to no model.
 */

/** By which columns entries are compared, by their ids. */
export interface ComparedBy {
  title?: string;
  date?: string;
  /** `date` is the one after which the routine says that an entry is over: its days are those on which things take place. */
  dated?: true;
  place?: string;
  /** `place` is the column of the kinds: it says for which town something was looked for, and nothing of a venue. */
  kindPlace?: true;
  links: string[];
}

/**
 * The columns to compare by, of those a model fills in. `over`: the date after which an entry is over, where its routine says so. Where
 * the author gives that column a value of their own, another date is compared, and says nothing of what is over (`dated`). `each`:
 * the column of the kinds that a routine looks for one by one. It is the place when it is called so and no other column is: the same
 * name in two towns is two things. Such a place only tells apart (`kindPlace`): two names found for one town are no more alike for it.
 */
export function comparedBy(columns: readonly Pick<FillColumn, "id" | "name" | "type">[], over?: string, each?: Pick<FillColumn, "id" | "name"> | null): ComparedBy {
  const named = columns.find((c) => (c.type === "text" || c.type === "select") && isPlaceName(c.name))?.id;
  const place = named ?? (each && isPlaceName(each.name) ? each.id : undefined);
  const own = columns.find((c) => c.type === "date" && c.id === over)?.id;
  return {
    title: columns.find((c) => c.type === "title")?.id,
    date: own ?? columns.find((c) => c.type === "date")?.id,
    ...(own ? { dated: true as const } : {}),
    place,
    ...(place && place === each?.id ? { kindPlace: true as const } : {}),
    links: columns.filter((c) => c.type === "url").map((c) => c.id),
  };
}

/** What a cell says of the place: its text, or the name of its choice, or of each of several. */
const placeIn = (cell: unknown, options: readonly { id: string; name: string }[] | undefined): string =>
  [cell].flat().flatMap((one) => (typeof one === "string" ? (options?.find((o) => o.id === one)?.name ?? one) : [])).join(", ");

/** What cells say of an entry. `columns`: with the options of the place, where that is one of several. */
export function thingOf(by: ComparedBy, columns: readonly { id: string; options?: readonly { id: string; name: string }[] }[], cells: Record<string, unknown>): Compared {
  const text = (id: string | undefined) => (id && typeof cells[id] === "string" ? (cells[id] as string) : "");
  const date = by.date ? (cells[by.date] as DateValue | null | undefined) : null;
  return compared({
    title: text(by.title),
    start: typeof date?.start === "string" ? date.start : null,
    end: typeof date?.end === "string" ? date.end : null,
    place: placeIn(by.place ? cells[by.place] : null, columns.find((c) => c.id === by.place)?.options),
    ...(by.kindPlace ? { kindPlace: true } : {}),
    links: by.links.flatMap((id) => linkKey(cells[id]) ?? []),
  });
}

/** An entry that is there. */
export interface Entry {
  id: string;
  title: string;
  values: Record<string, CellValue>;
  addedAt: Date;
  changedAt: Date;
}

/** An entry in the trash. `deletedAt`: when it was moved there. */
export interface TrashedEntry extends Entry {
  deletedAt: Date;
}

export interface Entries {
  properties: DatabaseProperty[];
  rows: Entry[];
  /** Those in the trash. What is found is compared with them (comparedTrash) and nothing else: no model is told of them, and none is rated. */
  trashed: TrashedEntry[];
}

export function entriesOf(db: Db, databaseId: string): Entries {
  const properties = listProperties(db, databaseId);
  const title = properties.find((p) => p.type === "title")?.id;
  const entry = (page: Parameters<typeof toRow>[0]): Entry => {
    const row = toRow(page, properties);
    return { id: row.id, title: row.title, values: title ? { ...row.values, [title]: row.title } : row.values, addedAt: page.createdAt, changedAt: page.updatedAt };
  };
  return {
    properties,
    rows: listRowPages(db, databaseId).map(entry),
    trashed: listTrashedRowPages(db, databaseId).map((page) => ({ ...entry(page), deletedAt: page.deletedAt })),
  };
}

/** The entries as they are compared with what was found. */
export function comparedEntries({ properties, rows }: Entries, by: ComparedBy): Compared[] {
  const columns = properties.map((p) => ({ id: p.id, options: p.config.options }));
  return rows.map((row) => thingOf(by, columns, row.values));
}

/** The time zone of the server, for a routine that names none. */
const serverZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * The time zone in which a routine counts its days, as its runs do (automations.ts, automationZone): its own, else that of its schedule.
 * Undefined when it names none, or is gone.
 */
export function routineZone(db: Db, automationId: string): string | undefined {
  const routine = db.select({ zone: automations.timeZone, trigger: automations.trigger }).from(automations).where(eq(automations.id, automationId)).get();
  const trigger = routine?.trigger as { type?: unknown; timeZone?: unknown } | null | undefined;
  return [routine?.zone, trigger?.type === "schedule" ? trigger.timeZone : null].find((zone): zone is string => typeof zone === "string" && isTimeZone(zone));
}

/** When the day it is now began for a routine, in the time zone in which it counts its days. */
export function routineDayBegan(db: Db, automationId: string, now = new Date()): Date {
  const zone = routineZone(db, automationId) ?? serverZone();
  const [year, month, day] = dayIn(now, zone).split("-").map(Number) as [number, number, number];
  return zonedInstant(year, month, day, 0, 0, zone);
}

/**
 * The entries in the trash as they are compared with what was found: they keep it out as those that are there do (ai-doubles.ts). One that
 * was moved there before its last day wasn't wanted, and says so; one without a day says nothing of it. Moved there on that day, it wasn't
 * wanted where the routine says which date tells (`by.dated`): any other date may be the day on which it was found, or came out. `zone`:
 * the time zone in which the routine counts its days; the server's when it isn't known.
 */
export function comparedTrash({ properties, trashed }: Entries, by: ComparedBy, zone?: string): Compared[] {
  const columns = properties.map((p) => ({ id: p.id, options: p.config.options }));
  return trashed.map((row) => {
    const thing = thingOf(by, columns, row.values);
    const deleted = dayIn(row.deletedAt, zone ?? serverZone());
    const unwanted = !!thing.to && (deleted < thing.to || (!!by.dated && deleted === thing.to));
    return { ...thing, where: "trash", ...(unwanted ? { unwanted } : {}) };
  });
}

/** What the results of a routine that wait for an OK hold. `rows`: the cells of each row they would add; `rated`: the entries they rate anew. */
export interface Waiting {
  rows: Record<string, unknown>[];
  rated: ReadonlySet<string>;
}

/** Where a line stands among all lines, in the order they were made: a clock may be set back, this number never is. */
const PLACE = sql<number>`${automationRuns}.rowid`;

/**
 * The lines of a routine whose results wait and are compared with what its next runs find. Not the result of a trial, which is there to
 * be looked at, nor one that waits because something it read held instructions for an AI, nor one whose time is up.
 */
function comparedHolds(db: Db, automationId: string) {
  return db
    .select({ id: automationRuns.id, outcome: automationRuns.outcome, held: automationRuns.held, place: PLACE })
    .from(automationRuns)
    .where(and(eq(automationRuns.automationId, automationId), eq(automationRuns.status, "held")))
    .all()
    .filter(({ outcome }) => {
      const hold = outcome?.hold;
      return !!hold && !outcome.trial && hold.why !== "trial" && hold.why !== "instructions" && Date.parse(hold.until) > Date.now();
    });
}

/** The rows that such a result would add. */
function rowsHeld(held: { ai: unknown } | null): Record<string, unknown>[] {
  const output = (held?.ai as { output?: { kind?: unknown; rows?: unknown } } | null | undefined)?.output;
  const rows = output?.kind === "rows" && Array.isArray(output.rows) ? (output.rows as unknown[]) : [];
  return rows.filter((row): row is Record<string, unknown> => !!row && typeof row === "object" && !Array.isArray(row));
}

/**
 * How many rows such results of a routine hold that wait and were made before the run of this line. A note may say of no more finds
 * than that that they wait in an earlier result: when the line's own result is applied later, some of those may be decided, and their
 * rows wait no more. A result made after this run is none that its finds waited in.
 */
export function waitsBeside(db: Db, automationId: string, runId: string): number {
  const own = db.select({ place: PLACE }).from(automationRuns).where(eq(automationRuns.id, runId)).get();
  const earlier = comparedHolds(db, automationId).filter((line) => line.id !== runId && (!own || line.place < own.place));
  return earlier.reduce((sum, line) => sum + rowsHeld(line.held).length, 0);
}

/**
 * What waits for the OK of a routine's owner (routine-holds.ts), for a run of that same routine which works for them: for anybody else,
 * nothing. It is there to be compared with (ai-doubles.ts), so that the next run doesn't propose the same once more: no model is told of
 * it, no note names it, and the results themselves stay as they are. Which results count: comparedHolds.
 */
export function waitingOf(db: Db, automationId: string, userId: string): Waiting {
  const rows: Record<string, unknown>[] = [];
  const rated = new Set<string>();
  const routine = db.select({ owner: automations.createdBy }).from(automations).where(eq(automations.id, automationId)).get();
  if (routine?.owner !== userId) return { rows, rated };
  for (const { held } of comparedHolds(db, automationId)) {
    const output = (held?.ai as { output?: { kind?: unknown; rows?: unknown; rated?: unknown } } | null | undefined)?.output;
    if (output?.kind !== "rows") continue;
    rows.push(...rowsHeld(held));
    for (const one of Array.isArray(output.rated) ? (output.rated as { rowId?: unknown }[]) : []) if (typeof one?.rowId === "string") rated.add(one.rowId);
  }
  return { rows, rated };
}

/** How many rows more than its routine wants a draft is asked for at most, for what no model is told of. */
const MOST_UNSEEN = 10;

/**
 * How many finds may be kept out by what no model is told of: the entries in the trash and the rows that wait for an OK (`waiting`), of
 * those that aren't over; for a routine that looks for kinds, of the one of these kinds that has the most of them, as the number is said
 * for each kind. A draft would name them once more, they would be left out, and nothing new were reached: it is asked for as many rows
 * more, 10 at most. Their number is all that a request says of them.
 * Where the date compared isn't the routine's own (`by.dated`), it may be the day an article came out: a find brings no day ahead then,
 * and what is over keeps it out all the same (ai-doubles.ts, settle). Such an entry counts until 90 days after its last day.
 */
export function unseenAhead(
  entries: Entries,
  by: ComparedBy,
  waiting: readonly Record<string, unknown>[],
  opts: { today: string; zone?: string; kinds?: { propertyId: string; ids: readonly string[] } | null },
): number {
  // The 90 days are those of an entry that wasn't wanted.
  const over = (one: Compared) => overOn(by.dated ? one : { ...one, unwanted: true }, opts.today);
  const gone = comparedTrash(entries, by, opts.zone).flatMap((one, i) => (over(one) ? [] : [entries.trashed[i]!.values]));
  const unseen = [...gone, ...waiting.filter((cells) => !over(thingOf(by, [], cells)))];
  const { kinds } = opts;
  if (!kinds) return Math.min(MOST_UNSEEN, unseen.length);
  // Each kind of the part is asked for the same number: the kind that has the most of them tells it, not all of them together.
  const ofKind = (id: string) => unseen.filter((cells) => [cells[kinds.propertyId]].flat().includes(id)).length;
  return Math.min(MOST_UNSEEN, Math.max(0, ...kinds.ids.map(ofKind)));
}

/** The last day of an entry's date, "2027-03-05"; null without one. */
export function lastDay(entry: Entry, date: string | undefined): string | null {
  const value = date ? (entry.values[date] as DateValue | null | undefined) : null;
  return value?.start ? (value.end ?? value.start).slice(0, 10) : null;
}

/**
 * Entries in the order in which they matter to somebody who looks ahead: those that aren't over, the next ones first; then those without a
 * day, the last added first; then what is over, the last first.
 */
export function byNearness(rows: readonly Entry[], date: string | undefined, today: string): Entry[] {
  const place = (row: Entry): [number, number | string] => {
    const day = lastDay(row, date);
    return !day ? [1, -row.addedAt.getTime()] : day >= today ? [0, day] : [2, -Date.parse(day)];
  };
  return rows
    .map((row) => ({ row, at: place(row) }))
    .sort((a, b) => a.at[0] - b.at[0] || (a.at[1] < b.at[1] ? -1 : a.at[1] > b.at[1] ? 1 : 0))
    .map(({ row }) => row);
}

const MOST_LINES = 80;
const MOST_LINE = 200;

/**
 * The entries there already that aren't over, as lines "title; date; place", those of these kinds first; "" when there are none. After
 * them those that are over and came from a page which is read now (`read`: the addresses of these pages, as linkKey writes them), the
 * last first: the page would give them once more. Never before those ahead, which a year of one page would crowd out.
 */
export function thereLines(
  entries: Entries,
  by: ComparedBy,
  opts: { today: string; kinds?: { propertyId: string; ids: readonly string[] } | null; room: number; read?: ReadonlySet<string> },
): string {
  const isMine = ({ values }: Entry) => {
    const value = opts.kinds ? values[opts.kinds.propertyId] : null;
    return !!value && [value].flat().some((id) => opts.kinds!.ids.includes(id as string));
  };
  const isAhead = (row: Entry) => (lastDay(row, by.date) ?? opts.today) >= opts.today;
  const isRead = ({ values }: Entry) => by.links.some((id) => opts.read!.has(linkKey(values[id]) ?? ""));
  const near = byNearness(entries.rows, by.date, opts.today);
  const ahead = near.filter(isAhead);
  const over = opts.read?.size ? near.filter((row) => !isAhead(row) && isRead(row)) : [];
  const options = entries.properties.find((p) => p.id === by.place)?.config.options;
  let text = "";
  let lines = 0;
  for (const row of [...ahead.filter(isMine), ...ahead.filter((row) => !isMine(row)), ...over]) {
    const date = by.date ? (row.values[by.date] as DateValue | null | undefined) : null;
    const place = by.place ? row.values[by.place] : null;
    const said = [
      row.title,
      date?.start ? (date.end ? `${date.start} to ${date.end}` : date.start) : "",
      placeIn(place, options),
    ];
    const line = `${said
      .map((part) => part.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("; ")
      .slice(0, MOST_LINE)}\n`;
    if (line === "\n") continue;
    if (lines >= MOST_LINES || text.length + line.length > opts.room) break;
    text += line;
    lines++;
  }
  return text.trimEnd();
}

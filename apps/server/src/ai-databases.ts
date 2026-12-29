import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  atLeast,
  cellText,
  columnDefaultCell,
  dayIn,
  daysBetween,
  hasOptions,
  onDevice,
  shiftDate,
  statusGroupOf,
  type CellValue,
  type DatabaseProperty,
  type DatabaseRow,
  type DateValue,
  type FormulaResult,
  type RelatedRow,
  type RollupValue,
  type ViewConfig,
} from "@whispmind/shared";
import type { ProseMirrorNode } from "./collab.js";
import { canReadAs, collectPeople, enrichRows, listProperties, toProperty, toRow, type CanRead } from "./databases.js";
import type { Db } from "./db/index.js";
import { databaseProperties, databaseViews, pages } from "./db/schema.js";
import { leftElsewhere, rowOf } from "./pages.js";
import { getChain, getPageRole, isTrashed, pageReader, readableChildren, roleFromChain, type ChainEntry } from "./permissions.js";
import { canReadSynced, inlineSyncedBlocks } from "./synced-blocks.js";

/**
 * Databases as an AI is given them: which ones a person may read, by their names (to choose those a question is about),
 * and the rows of one as text, with a table. Everything is read from the workspace at that moment, with the person's
 * rights (permissions.ts), never from an index: a database they can't read is as good as none, and its name is said
 * nowhere. What is given back holds other people's text: it goes between the tags of a request (ai-fence.ts).
 *
 * A question must not cost more in a large database than in a small one: counts and sums come from one light pass over
 * the few cells they need, kept until a row changes, and only the rows shown are read in full.
 */

/** Databases listed for a person at most, those changed last first. */
const MAX_LISTED = 500;
/** Option names listed of a database at most. */
const MAX_OPTIONS = 200;
/** Rows of a database read in full for one question, at most, and rows shown of them. */
export const ROWS_READ = 200;
export const ROWS_SHOWN = 60;
/** Columns of the table, and the longest cell, at most. */
const MAX_COLUMNS = 14;
const MAX_CELL = 160;
/** The longest cell of a row read by itself. */
const MAX_OWN_CELL = 2_000;
/** The longest text of a database, when no other is asked for. */
const DEFAULT_ROOM = 10_000;
/** Options told apart in the counts of a column, and columns that are. */
const MAX_COUNTED = 12;
const MAX_CHOICES = 3;
/** The names of columns in one line, together. */
const MAX_NAMED = 600;
/** What a column is for, and all of that together. */
const MAX_PURPOSE = 200;
const MAX_PURPOSES = 1_200;
/** Columns added up. */
const MAX_SUMS = 3;
/** A related database with more rows than this isn't loaded for a rollup: its column is left out, relations are named. */
const RELATED_ROWS = 2_000;

/** A database by its names: what a question may call it, or something in it. */
export interface DatabaseNames {
  id: string;
  title: string;
  icon: string | null;
  views: string[];
  /** Without the title column, which every database has, and the columns that every view hides. */
  columns: string[];
  /** Of its select and status columns. */
  options: string[];
}

/** Simple conditions on the rows of a database: a closed list, which text can't widen. */
export const ROW_STATUS = ["open", "todo", "in_progress", "done"] as const;
export const ROW_DATE = ["before_today", "today", "after_today"] as const;
export interface RowConditions {
  /** By its first status column, else its first checkbox ("open": not done). */
  status?: (typeof ROW_STATUS)[number];
  /** By its date column (the one that reads like a due date, else the first). */
  date?: (typeof ROW_DATE)[number];
  /** Rows that name the person who asks, in a person column. */
  person?: "me";
}

/** The rows of a database, for a model. */
export interface DatabaseText {
  id: string;
  title: string;
  icon: string | null;
  text: string;
  /** Whether all the rows asked for are in the text, with all the columns that could be given. */
  whole: boolean;
  /** The ids of the rows that the table lists, in its order. The text holds none of them. */
  rows: string[];
}

/**
 * Which pages a run may read beside what its owner's rights say (ai-scope.ts): what leads to any other is left out as if
 * they couldn't read it. Absent: all that they can read.
 */
export type OnlyPages = ((pageId: string) => boolean) & {
  /** Of these rows of a database that may be read, those that may be. Absent: all of them. */
  among?(databaseId: string, rowIds: readonly string[]): readonly string[];
  /** Whether the name of this account may be given; the others are only said to be somebody. Absent: every name. */
  person?(userId: string): boolean;
};

/** What the person may read, of those pages only. */
function readableOf(canRead: CanRead, only: OnlyPages | undefined): CanRead {
  if (!only) return canRead;
  return Object.assign((id: string) => only(id) && canRead(id), {
    children: (parentId: string, ids: readonly string[]) => (only(parentId) ? readableAmong(canRead, parentId, only.among?.(parentId, ids) ?? ids) : new Set<string>()),
  });
}

/** Stands for the name of an account that isn't given. */
const SOMEBODY = "(somebody)";
const namesGiven = (people: Record<string, string>, only: OnlyPages | undefined): Record<string, string> =>
  only?.person ? Object.fromEntries(Object.entries(people).map(([id, name]) => [id, only.person!(id) ? name : SOMEBODY])) : people;

// --- Which databases ---------------------------------------------------------------------------------------------------

/** The columns of a database that at least one of its own views shows, without those that hold no value. */
function visibleColumns(properties: DatabaseProperty[], views: readonly { config: unknown }[]): DatabaseProperty[] {
  const hidden = views.map((v) => new Set(((v.config as ViewConfig | null)?.columns ?? []).filter((c) => c.hidden).map((c) => c.propertyId)));
  return properties.filter(
    (p) => p.type === "title" || (p.type !== "button" && p.type !== "plugin" && !(hidden.length && hidden.every((ids) => ids.has(p.id)))),
  );
}

/** What the views of a database show, the linked views on other pages apart. */
const viewsOf = (db: Db, databaseId: string) =>
  db
    .select({ config: databaseViews.config })
    .from(databaseViews)
    .where(and(eq(databaseViews.databaseId, databaseId), isNull(databaseViews.ownerBlockId)))
    .all();

/** The databases a page's content shows: databases in it, linked views, and widgets over one. */
function databasesIn(content: ProseMirrorNode, into: Set<string>) {
  const { attrs } = content;
  if (attrs) {
    const shown: unknown[] = content.type === "databaseBlock" ? [attrs.pageId] : [attrs.databaseId];
    if (Array.isArray(attrs.sources)) for (const source of attrs.sources) shown.push((source as { databaseId?: unknown } | null)?.databaseId);
    for (const id of shown) if (typeof id === "string" && id) into.add(id);
  }
  for (const child of content.content ?? []) databasesIn(child, into);
}

/** The databases that a page's content shows, the blocks it shares with other pages included where the person may read them. */
function shownBy(db: Db, userId: string, content: unknown): Set<string> {
  const shown = new Set<string>();
  if (content) databasesIn(inlineSyncedBlocks(db, content as ProseMirrorNode, canReadSynced(db, userId)), shown);
  return shown;
}

/** A page and those above it, by id. */
export const above = (db: Db, id: string | undefined): ReadonlySet<string> => new Set(id ? getChain(db, id).map((page) => page.id) : []);

/**
 * Whether a database, or another page, is a template or stands in one, by its chain: its rows are samples, which would
 * pass for real ones. The templates that the page being read is in (`reading`: it and those above it) don't count: the question is about them.
 */
export function isSample(db: Db, chain: readonly ChainEntry[], reading: ReadonlySet<string>): boolean {
  const others = chain.map((page) => page.id).filter((id) => !reading.has(id));
  return !!others.length && !!db.select({ id: pages.id }).from(pages).where(and(inArray(pages.id, others), eq(pages.template, true))).limit(1).get();
}

/** Whether the person may read this page now, as a database out of the trash and of the templates. */
function isReadableDatabase(db: Db, userId: string, id: string, reading: ReadonlySet<string> = new Set()): boolean {
  const chain = getChain(db, id);
  return chain[0]?.kind === "database" && !isTrashed(chain) && atLeast(roleFromChain(db, userId, chain), "viewer") && !isSample(db, chain, reading);
}

/**
 * The databases that these pages are, belong to (as rows) or show, in the order of the pages: only what the person may
 * read now, pages and databases.
 */
export function databasesOn(db: Db, userId: string, pageIds: readonly string[]): string[] {
  const found = new Set<string>();
  for (const id of new Set(pageIds)) {
    if (typeof id !== "string" || !atLeast(getPageRole(db, userId, id), "viewer")) continue;
    const page = db.select({ kind: pages.kind, parentId: pages.parentId, content: pages.contentJson }).from(pages).where(eq(pages.id, id)).get();
    if (!page) continue;
    if (page.kind === "database") found.add(id);
    if (page.kind === "row" && page.parentId && !leftElsewhere(db, id)) found.add(page.parentId);
    for (const shown of shownBy(db, userId, page.content)) found.add(shown);
  }
  return [...found].filter((id) => isReadableDatabase(db, userId, id));
}

/**
 * The databases the person may read now, those changed last first; with `within`, only those under that page (or the
 * page itself) and those it shows. The database a row belongs to is not one of the row's: a question about one row
 * must not read the others.
 */
export function readableDatabases(db: Db, userId: string, opts: { within?: string } = {}): DatabaseNames[] {
  const { within } = opts;
  if (within && !atLeast(getPageRole(db, userId, within), "viewer")) return [];
  const shown = within ? shownBy(db, userId, db.select({ content: pages.contentJson }).from(pages).where(eq(pages.id, within)).get()?.content) : null;
  const reading = above(db, within);
  // Every database has a title column: found by the index of the columns rather than among all the pages.
  const all = db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(
      and(
        inArray(pages.id, db.selectDistinct({ id: databaseProperties.databaseId }).from(databaseProperties)),
        eq(pages.kind, "database"),
        isNull(pages.deletedAt),
      ),
    )
    .orderBy(sql`${pages.updatedAt} desc`, asc(pages.id))
    .all();
  const reader = pageReader(db, userId);
  const mine: typeof all = [];
  for (const database of all) {
    const chain = reader.chain(database.id);
    if (shown && !shown.has(database.id) && !chain.some((page) => page.id === within)) continue;
    if (!atLeast(reader.role(database.id), "viewer") || isSample(db, chain, reading)) continue;
    mine.push(database);
    if (mine.length >= MAX_LISTED) break;
  }
  if (!mine.length) return [];
  const ids = mine.map((d) => d.id);
  const properties = db.select().from(databaseProperties).where(inArray(databaseProperties.databaseId, ids)).orderBy(asc(databaseProperties.position)).all();
  const views = db
    .select({ databaseId: databaseViews.databaseId, name: databaseViews.name, config: databaseViews.config })
    .from(databaseViews)
    .where(and(inArray(databaseViews.databaseId, ids), isNull(databaseViews.ownerBlockId)))
    .orderBy(asc(databaseViews.position))
    .all();
  return mine.map((database) => {
    const own = views.filter((v) => v.databaseId === database.id);
    const columns = visibleColumns(properties.filter((p) => p.databaseId === database.id).map(toProperty), own);
    const options = columns.flatMap((p) => (hasOptions(p.type) ? (p.config.options ?? []).map((o) => o.name) : []));
    return { ...database, views: own.map((v) => v.name), columns: columns.filter((p) => p.type !== "title").map((p) => p.name), options: [...new Set(options)].slice(0, MAX_OPTIONS) };
  });
}

// --- What tells the rows apart ---------------------------------------------------------------------------------------------

const NUMBERS = ["number", "currency", "percent"];
/** What the name of a date column that says when something is due holds, in the app's languages, without accents. */
const DUE = /due|deadline|until|fallig|frist|termin|echeance|venc|scaden/;

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** The columns that order, count and add up the rows of a database. */
interface Keys {
  /** Tells whether a row is done, as the progress of sub-items does (rowDone): the first status column, else the first checkbox. */
  state: DatabaseProperty | undefined;
  date: DatabaseProperty | undefined;
  sums: DatabaseProperty[];
  /** Counted by option: the status first. */
  choices: DatabaseProperty[];
  people: DatabaseProperty[];
}

function keysOf(columns: DatabaseProperty[]): Keys {
  // The ids go in the path of a JSON value.
  const usable = columns.filter((p) => !/["\\]/.test(p.id));
  const dates = usable.filter((p) => p.type === "date");
  const state = usable.find((p) => p.type === "status") ?? usable.find((p) => p.type === "checkbox");
  return {
    state,
    date: dates.find((p) => DUE.test(plain(p.name))) ?? dates[0],
    sums: [...usable.filter((p) => p.type === "currency"), ...usable.filter((p) => p.type === "number")].slice(0, MAX_SUMS),
    choices: [...usable.filter((p) => p.type === "status"), ...usable.filter((p) => p.type === "select")].slice(0, MAX_CHOICES),
    people: usable.filter((p) => p.type === "person"),
  };
}

/** Rows counted together, and what their numbers come to. */
interface Tally {
  label: string;
  count: number;
  /** For each column of `Keys.sums`: what it comes to, and how many rows have a value. */
  sums: { total: number; values: number }[];
}
const tally = (label: string, keys: Keys): Tally => ({ label, count: 0, sums: keys.sums.map(() => ({ total: 0, values: 0 })) });
function count(into: Tally, numbers: readonly unknown[]) {
  into.count++;
  for (const [i, value] of numbers.entries()) {
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    into.sums[i]!.total += value;
    into.sums[i]!.values++;
  }
}

/** What one pass over the rows of a database tells: how many, their sums, and which ones come first. */
interface Survey {
  total: number;
  matching: number;
  /** The rows asked for, the ones not done and with the nearest date first; ROWS_READ at most. */
  first: string[];
  /** Counts and sums, a line each. */
  figures: string[];
}

/** The last surveys: a question asked again, or about the same database, goes over no row while none changed. */
const MAX_SURVEYS = 100;
const surveys = new WeakMap<Db, Map<string, Survey>>();

/** The conditions a database can be asked: without those on a column it doesn't have. A checkbox is ticked or it isn't. */
function applicable(keys: Keys, conditions: RowConditions = {}): RowConditions {
  const status = keys.state?.type === "checkbox" && conditions.status !== "done" ? "open" : conditions.status;
  return {
    ...(conditions.status && keys.state ? { status } : {}),
    ...(conditions.date && keys.date ? { date: conditions.date } : {}),
    ...(conditions.person && keys.people.length ? { person: conditions.person } : {}),
  };
}

const quoted = (p: DatabaseProperty | undefined) => `"${short(p?.name ?? "", 60)}"`;

/** The names of some columns, as many as a line holds. */
function namesOf(columns: readonly DatabaseProperty[]): string {
  let text = "";
  for (const [i, p] of columns.entries()) {
    const next = `${text}${i ? ", " : ""}${quoted(p)}`;
    if (i && next.length > MAX_NAMED) return `${text}, and ${columns.length - i} more`;
    text = next;
  }
  return text;
}

/** What the columns are for, as the database's editors wrote it, a line each: as much as there is room for. */
function purposesOf(columns: readonly DatabaseProperty[]): string[] {
  const lines: string[] = [];
  let length = 0;
  for (const p of columns) {
    const purpose = short(p.config.description ?? "", MAX_PURPOSE);
    if (!purpose) continue;
    const line = `- ${quoted(p)}: ${purpose}`;
    length += line.length + 1;
    if (length > MAX_PURPOSES) break;
    lines.push(line);
  }
  return lines.length ? ["What its columns are for, as its editors wrote it:", ...lines] : [];
}

/** Rows that aren't done, or are, in words: a checkbox may say something else than "done". */
const stateText = ({ state }: Keys, status: string) =>
  state?.type === "checkbox" ? `${quoted(state)} ${status === "done" ? "ticked" : "not ticked"}` : status === "open" ? "not done" : status.replace("_", " ");

/** The rows asked for, in words. */
function describe(keys: Keys, conditions: RowConditions): string {
  const { status, date, person } = conditions;
  return [
    ...(status ? [stateText(keys, status)] : []),
    ...(date ? [`${quoted(keys.date)} ${date === "today" ? "is today" : date === "before_today" ? "before today" : "after today"}`] : []),
    ...(person ? ["naming the person who asks"] : []),
  ].join(", ");
}

/**
 * Goes once over the rows of a database (found by the index of their parent), reading only the cells that order, count
 * and add them up. Kept until a row, a column or the day changes: any change of a row moves its sync clock.
 */
function survey(
  db: Db,
  page: { id: string; workspaceId: string },
  keys: Keys,
  opts: { conditions: RowConditions; userId: string; today: string },
): Survey {
  const { conditions, today } = opts;
  const version = db.get(sql`select count(*), total(sync_clock), max(sync_clock), max(updated_at) from pages where parent_id = ${page.id}`);
  const asker = conditions.person ? opts.userId : null;
  const key = createHash("sha256").update(JSON.stringify([page, version, keys, conditions, asker, today])).digest("base64");
  let kept = surveys.get(db);
  if (!kept) surveys.set(db, (kept = new Map()));
  const known = kept.get(key);
  if (known) {
    // The last used stays the longest.
    kept.delete(key);
    kept.set(key, known);
    return known;
  }

  const cells = [
    keys.state ? `$."${keys.state.id}"` : null,
    keys.date ? `$."${keys.date.id}".start` : null,
    ...keys.sums.map((p) => `$."${p.id}"`),
    ...keys.choices.map((p) => `$."${p.id}"`),
    ...(asker ? keys.people.map((p) => `$."${p.id}"`) : []),
  ];
  const rows = db.$client
    .prepare(
      `SELECT id, position, created_at, ${cells.map((path) => (path ? "json_extract(props, ?)" : "NULL")).join(", ")}
         FROM pages
        WHERE parent_id = ? AND kind = 'row' AND template = 0 AND deleted_at IS NULL AND workspace_id = ?`,
    )
    .raw(true)
    .iterate(...cells.filter((path) => path !== null), page.id, page.workspaceId) as IterableIterator<unknown[]>;

  const { state, date } = keys;
  const groups = new Map((state?.config.options ?? []).map((o) => [o.id, statusGroupOf(o)]));
  const [week, days30, month] = [shiftDate(today, 7), shiftDate(today, 30), today.slice(0, 7)];
  const on = quoted(date);
  const open = state ? `${stateText(keys, "open")}, ` : "";
  const all = tally("all rows", keys);
  const asked = tally(`the rows asked for (${describe(keys, conditions)})`, keys);
  const undone = tally(state?.type === "status" ? `not done (by ${quoted(state)})` : stateText(keys, "open"), keys);
  const dated: { tally: Tally; test: (day: string | null) => boolean }[] = [
    { tally: tally(`${open}${on} before today`, keys), test: (day) => !!day && day < today },
    { tally: tally(`${open}${on} today`, keys), test: (day) => day === today },
    { tally: tally(`${open}${on} from today to ${week}`, keys), test: (day) => !!day && day >= today && day <= week },
    { tally: tally(`${open}${on} from today to ${days30}`, keys), test: (day) => !!day && day >= today && day <= days30 },
    { tally: tally(`${open}${on} in the month ${month}`, keys), test: (day) => !!day && day.startsWith(month) },
    { tally: tally(`${open}without ${on}`, keys), test: (day) => !day },
  ];
  const choices = keys.choices.map(() => new Map<string, Tally>());
  const order: { id: string; done: boolean; away: number; position: number; createdAt: number }[] = [];
  for (const [id, position, createdAt, stateValue, start, ...rest] of rows) {
    const numbers = rest.slice(0, keys.sums.length);
    const chosen = rest.slice(keys.sums.length, keys.sums.length + keys.choices.length);
    const people = rest.slice(keys.sums.length + keys.choices.length);
    const day = typeof start === "string" && /^\d{4}-\d{2}-\d{2}/.test(start) ? dateText(start).slice(0, 10) : null;
    const group = state?.type === "status" ? (groups.get(String(stateValue)) ?? "todo") : stateValue === 1 ? "done" : "todo";
    const done = !!state && group === "done";

    count(all, numbers);
    if (!done) {
      count(undone, numbers);
      for (const one of dated) if (one.test(day)) count(one.tally, numbers);
    }
    for (const [i, value] of chosen.entries()) {
      const option = typeof value === "string" ? value : "";
      let one = choices[i]!.get(option);
      if (!one) choices[i]!.set(option, (one = tally("", keys)));
      count(one, numbers);
    }

    if (conditions.status && (conditions.status === "open" ? done : group !== conditions.status)) continue;
    if (conditions.date === "before_today" && !(day && day < today)) continue;
    if (conditions.date === "today" && day !== today) continue;
    if (conditions.date === "after_today" && !(day && day > today)) continue;
    if (asker && !people.some((value) => typeof value === "string" && value.includes(`"${asker}"`))) continue;
    count(asked, numbers);
    order.push({
      id: String(id),
      done,
      away: day ? Math.abs(daysBetween(today, day)) : Number.POSITIVE_INFINITY,
      position: Number(position),
      createdAt: Number(createdAt),
    });
  }
  order.sort((a, b) => Number(a.done) - Number(b.done) || (a.away === b.away ? 0 : a.away - b.away) || a.position - b.position || a.createdAt - b.createdAt);

  const money = (one: Tally) =>
    keys.sums.flatMap((p, i) => (all.sums[i]!.values ? [`${quoted(p)} ${one.sums[i]!.values ? numberText(p, one.sums[i]!.total) : "none"}`] : []));
  const said = (one: Tally) => `- ${[`${one.label}: ${one.count}`, ...(one.count ? money(one) : [])].join("; sum of ")}`;
  const figures = all.count
    ? [
        said(all),
        ...(Object.keys(conditions).length ? [said(asked)] : []),
        ...(state ? [said(undone)] : []),
        ...(date ? dated.map((one) => said(one.tally)) : []),
        ...keys.choices.flatMap((p, i) => {
          const names = new Map((p.config.options ?? []).map((o) => [o.id, o.name]));
          const counted = [...choices[i]!].map(([id, one]) => ({ ...one, label: names.get(id) ?? "" })).sort((a, b) => b.count - a.count);
          const first = keys.sums.findIndex((_, j) => all.sums[j]!.values > 0);
          const parts = counted.slice(0, MAX_COUNTED).map((one) => {
            const total = first >= 0 && one.sums[first]!.values ? ` (${numberText(keys.sums[first]!, one.sums[first]!.total)})` : "";
            return `${one.label ? short(one.label, 40) : "none"} ${one.count}${total}`;
          });
          const left = counted.length - parts.length;
          return parts.length ? [`- by ${quoted(p)}: ${parts.join(", ")}${left > 0 ? `, and ${left} more` : ""}`] : [];
        }),
      ]
    : [];
  const result: Survey = { total: all.count, matching: asked.count, first: order.slice(0, ROWS_READ).map((r) => r.id), figures };
  kept.set(key, result);
  if (kept.size > MAX_SURVEYS) kept.delete(kept.keys().next().value!);
  return result;
}

// --- The rows as text --------------------------------------------------------------------------------------------------

/** One line of text of at most `max` characters. */
function short(text: string, max: number): string {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= max) return one;
  let end = max - 1;
  const last = one.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return `${one.slice(0, end)}…`;
}

/** A number as its column means it: with its currency, or as a percentage. Point and digits only: the reader's language isn't known here. */
function numberText(prop: DatabaseProperty, value: number): string {
  const format = prop.type === "formula" ? (prop.config.formulaFormat ?? "number") : prop.type;
  const digits = prop.config.decimals ?? (format === "currency" ? 2 : undefined);
  const amount = format === "percent_ratio" ? value * 100 : value;
  // Without the last digits of a sum of fractions (0.1 + 0.2).
  const text = digits === undefined ? String(Math.round(amount * 1e6) / 1e6) : amount.toFixed(digits);
  return format === "currency" ? `${text} ${prop.config.currency ?? "EUR"}` : format.startsWith("percent") ? `${text}%` : text;
}

const two = (n: number) => String(n).padStart(2, "0");
/** A moment on the server's clock: "2027-03-04 09:00". */
const onClock = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;

/**
 * A stored date or moment as "2027-03-04" or "2027-03-04 09:00", in the server's time zone as "today" is: a moment
 * written with its offset ("Z", "+02:00") is converted. A day, or a time without one, stays as it was written.
 */
function dateText(iso: string): string {
  const at = /T.+(?:Z|[+-]\d{2}:\d{2})$/.test(iso) ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime()) ? onClock(at) : iso.slice(0, 16).replace("T", " ");
}

/** The names a cell's text needs. */
interface Names {
  properties: DatabaseProperty[];
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
}

function cellOf(prop: DatabaseProperty, value: CellValue, names: Names): string {
  // One that nobody touched holds nothing, and isn't ticked.
  if (prop.type === "checkbox") return value === true ? "yes" : "no";
  if (value === null || value === undefined) return "";
  if (NUMBERS.includes(prop.type)) return typeof value === "number" ? numberText(prop, value) : "";
  switch (prop.type) {
    case "date": {
      const { start, end } = value as DateValue;
      return end ? `${dateText(start)} to ${dateText(end)}` : dateText(start);
    }
    case "created_time":
    case "last_edited_time":
      return dateText(String(value)).slice(0, 10);
    case "formula":
    case "rollup": {
      const computed = value as FormulaResult | RollupValue;
      if (computed.kind === "number" && typeof computed.value === "number") return numberText(names.rollupTargets[prop.id] ?? prop, computed.value);
      if (computed.kind === "date") return dateText(String(computed.value));
      // As a checkbox: "no" is an answer, not an empty cell.
      if (computed.kind === "boolean") return computed.value ? "yes" : "no";
      // The values of related rows, each as its own column gives them.
      const target = names.rollupTargets[prop.id];
      if ("values" in computed && target) return computed.values.map((v) => cellOf(target, v, names)).filter(Boolean).join(", ");
      return cellText(prop, value, names);
    }
    default:
      return cellText(prop, value, names);
  }
}

/** Whether a cell holds something, also what `cellOf` has no words for (an account that is gone, a formula that failed). */
function holdsValue(value: CellValue | undefined): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === "object" && "values" in value) return value.values.length > 0;
  return value !== null && value !== undefined && String(value).trim() !== "";
}

const rowsIn = (db: Db, databaseId: string) => db.get<{ n: number }>(sql`select count(*) as n from pages where parent_id = ${databaseId}`)?.n ?? 0;

/** The titles of the rows that relation cells hold, of databases the person can read; the others' ids are taken out. */
function nameRelations(db: Db, relations: DatabaseProperty[], rows: DatabaseRow[], canRead: CanRead): Record<string, RelatedRow> {
  const related: Record<string, RelatedRow> = {};
  for (const p of relations) {
    const target = p.config.databaseId;
    const ids = [...new Set(rows.flatMap((r) => (Array.isArray(r.values[p.id]) ? (r.values[p.id] as string[]) : [])))];
    const readable = target && canRead(target) ? readableAmong(canRead, target, ids) : new Set<string>();
    for (let i = 0; i < ids.length; i += 500) {
      const found = db
        .select({ id: pages.id, title: pages.title, icon: pages.icon })
        .from(pages)
        .where(and(inArray(pages.id, ids.slice(i, i + 500)), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
        .all();
      for (const r of found) if (readable.has(r.id)) related[r.id] = { title: r.title, icon: r.icon, databaseId: target! };
    }
    for (const r of rows) if (Array.isArray(r.values[p.id])) r.values[p.id] = (r.values[p.id] as string[]).filter((id) => related[id]);
  }
  return related;
}
const readableAmong = (canRead: CanRead, parentId: string, ids: readonly string[]) =>
  canRead.children?.(parentId, ids) ?? new Set(ids.filter((id) => canRead(id)));

/**
 * These rows in full, in this order: computed columns filled in, and the names their cells need. `readable`: those the
 * person may read. `left`: the columns that weren't worked out. `untold`: those that lead to a database the person can't
 * read, whose empty cells say nothing about what the rows hold. With `only`, so do those that lead to a database outside
 * of it: neither names nor values come from there, also by way of a formula or of another database.
 */
export function readRows(
  db: Db,
  userId: string,
  databaseId: string,
  properties: DatabaseProperty[],
  ids: string[],
  readable: ReadonlySet<string> = readableChildren(db, userId, databaseId, ids),
  only?: OnlyPages,
): { rows: DatabaseRow[]; names: Names; left: string[]; untold: string[] } {
  const read = db
    .select({
      id: pages.id,
      title: pages.title,
      icon: pages.icon,
      props: pages.props,
      cover: pages.cover,
      coverPosition: pages.coverPosition,
      createdAt: pages.createdAt,
      updatedAt: pages.updatedAt,
      createdBy: pages.createdBy,
      updatedBy: pages.updatedBy,
      position: pages.position,
    })
    .from(pages)
    .where(and(inArray(pages.id, [...readable]), rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
    .all();
  const place = new Map(ids.map((id, i) => [id, i]));
  const rows = read.map((r) => toRow(r, properties)).sort((a, b) => place.get(a.id)! - place.get(b.id)!);

  const canRead = readableOf(canReadAs(db, userId), only);
  const relations = properties.filter((p) => p.type === "relation");
  // A rollup reads all the rows of the database it is about: left out when there are too many of them.
  const large = relations.some((p) => p.config.databaseId && (!only || only(p.config.databaseId)) && rowsIn(db, p.config.databaseId) > RELATED_ROWS);
  const computed = large ? properties.filter((p) => p.type !== "relation" && p.type !== "rollup") : properties;
  const { related, rollupTargets } = enrichRows(db, computed, rows, canRead, true);
  const titles = large ? { ...related, ...nameRelations(db, relations, rows, canRead) } : related;
  // By what a column leads to, never by what its cells hold: that must not be hinted at.
  const untold = properties.filter((p) =>
    p.type === "relation" ? !p.config.databaseId || !canRead(p.config.databaseId) : p.type === "rollup" && !rollupTargets[p.id],
  );
  return {
    rows,
    names: { properties, people: namesGiven(collectPeople(db, properties, rows, rollupTargets), only), related: titles, rollupTargets },
    left: large ? properties.filter((p) => p.type === "rollup").map((p) => p.id) : [],
    untold: untold.map((p) => p.id),
  };
}

/**
 * The cells of one row as the person may read them now, a line each ("Due: 2027-01-15"): what a question about its page
 * is given of its database. Reading the row is enough, as in the app: it may be shared alone. Columns hidden on the pages
 * of rows and in every view are left out, and with `only` what leads out of it. Null when they can't read it, or it isn't a row.
 */
export function readRowCells(db: Db, userId: string, rowId: string, only?: OnlyPages): string | null {
  const page = db.select({ kind: pages.kind, databaseId: pages.parentId }).from(pages).where(eq(pages.id, rowId)).get();
  if (page?.kind !== "row" || !page.databaseId || !atLeast(getPageRole(db, userId, rowId), "viewer")) return null;
  const properties = listProperties(db, page.databaseId);
  const visible = new Set(visibleColumns(properties, viewsOf(db, page.databaseId)));
  const { rows, names, left } = readRows(db, userId, page.databaseId, properties, [rowId], new Set([rowId]), only);
  const row = rows[0];
  if (!row) return null;
  return properties
    .filter((p) => !["title", "button", "plugin"].includes(p.type) && !left.includes(p.id) && (visible.has(p) || p.config.pageVisibility !== "hide"))
    .map((p) => ({ name: short(p.name, 60), text: short(cellOf(p, row.values[p.id] ?? null, names), MAX_OWN_CELL) }))
    .flatMap(({ name, text }) => (text ? [`${name}: ${text}`] : []))
    .join("\n");
}

/** The columns worth a place in the table: those that tell most when there are too many, in the database's order. */
function tableColumns(columns: DatabaseProperty[], keys: Keys): DatabaseProperty[] {
  if (columns.length <= MAX_COLUMNS) return columns;
  const first = new Set([keys.state?.id, keys.date?.id, ...keys.sums.map((p) => p.id), ...keys.choices.map((p) => p.id), ...keys.people.map((p) => p.id)]);
  const rank = (p: DatabaseProperty) => (p.type === "title" ? 0 : first.has(p.id) ? 1 : 2);
  const kept = new Set([...columns].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_COLUMNS));
  return columns.filter((p) => kept.has(p));
}

/**
 * The rows of a database as the person may read them now, for a model: counts and sums over all its rows, worked out here,
 * then a table of those asked for (all of them without `conditions`), the ones not done and nearest in time first, within
 * `room` characters, then the names of the columns that are empty in all of them: "nobody is entered" is an answer, and
 * not the same as "there is no such column". Null when the person can't read the database, or it isn't one: the caller
 * then says nothing of it. So for one in a template, unless the page the question is about (`within`) is in it too. With
 * `only`, the columns that lead to a database outside of it are named among those not given. `row`: which of its rows may be shown;
 * the others are counted among those that aren't listed. `today` (YYYY-MM-DD): the day of the person who asks, where it is known:
 * what is counted as due today or before goes by it, and not by the server's day.
 */
export function readDatabaseRows(
  db: Db,
  userId: string,
  databaseId: string,
  opts: { conditions?: RowConditions; within?: string; room?: number; now?: Date; today?: string; only?: OnlyPages; row?: (rowId: string) => boolean } = {},
): DatabaseText | null {
  if (typeof databaseId !== "string" || !isReadableDatabase(db, userId, databaseId, above(db, opts.within))) return null;
  const page = db.select({ id: pages.id, title: pages.title, icon: pages.icon, workspaceId: pages.workspaceId }).from(pages).where(eq(pages.id, databaseId)).get()!;
  const properties = listProperties(db, databaseId);
  const visible = visibleColumns(properties, viewsOf(db, databaseId));
  const keys = keysOf(visible);
  const conditions = applicable(keys, opts.conditions);
  const today = opts.today ?? onClock(opts.now ?? new Date()).slice(0, 10);
  const found = survey(db, { id: page.id, workspaceId: page.workspaceId }, keys, { conditions, userId, today });
  const as = (text: string, whole = true, rows: string[] = []): DatabaseText => ({ id: page.id, title: page.title, icon: page.icon, text, whole, rows });
  const named = visible.map((p) => short(p.name, 60)).join(", ");
  const purposes = purposesOf(visible);
  if (!found.total) return as([`This database has no rows. Its columns: ${short(named, 600)}.`, ...purposes].join("\n"));

  const asked = describe(keys, conditions);
  const intro = [
    `This database has ${found.total} ${found.total === 1 ? "row" : "rows"}${asked ? `, ${found.matching} of them asked for (${asked})` : ""}. Today is ${today}.`,
    "Counted and added up by the app over all its rows, also those not listed:",
    ...found.figures,
  ];
  if (!found.first.length) return as([...intro, "None of its rows is one asked for.", ...purposes].join("\n"));

  // Numbers worked out by formulas are added up only when every row is read.
  const formulas = visible.filter((p) => p.type === "formula" || p.type === "rollup");
  const whole = found.matching <= ROWS_READ && formulas.length > 0;
  const first = (opts.row ? found.first.filter(opts.row) : found.first).slice(0, whole ? ROWS_READ : ROWS_SHOWN);
  const { rows, names, left, untold } = readRows(db, userId, databaseId, properties, first, undefined, opts.only);
  if (whole) {
    for (const p of formulas.filter((one) => !left.includes(one.id)).slice(0, MAX_SUMS)) {
      const values = rows.flatMap((r) => {
        const v = r.values[p.id] as FormulaResult | RollupValue | null;
        return v?.kind === "number" && typeof v.value === "number" ? [v.value] : [];
      });
      const total = values.reduce((n, v) => n + v, 0);
      if (values.length) intro.push(`- sum of ${quoted(p)} over the rows ${asked ? "asked for" : "in all"}: ${numberText(names.rollupTargets[p.id] ?? p, total)}`);
    }
  }

  const shown = rows.slice(0, ROWS_SHOWN);
  const texts = new Map(shown.map((r) => [r, new Map(visible.map((p) => [p.id, short(cellOf(p, r.values[p.id] ?? null, names), MAX_CELL)]))]));
  // A column that says nothing in the rows shown takes no place (a checkbox always says something): it is only named.
  const filled = visible.filter((p) => p.type === "title" || (!left.includes(p.id) && shown.some((r) => texts.get(r)!.get(p.id))));
  const columns = tableColumns(filled, keys);
  const empty = visible.filter((p) => !filled.includes(p) && ![...left, ...untold].includes(p.id) && !shown.some((r) => holdsValue(r.values[p.id])));
  const absent = visible.filter((p) => !columns.includes(p) && !empty.includes(p));
  const [these, them] = empty.length > 1 ? ["These columns exist", "them"] : ["This column exists", "it"];
  // Of the rows that weren't looked at, all that can be said is that they may hold a value.
  const [where, exist] =
    shown.length < found.total
      ? ["of these rows", `${these}, and other rows may hold a value in ${them}.`]
      : ["row", `${these}, but nothing is entered in ${them}.`];
  const about = [
    ...(empty.length ? [`No value in any ${where}: ${namesOf(empty)}. ${exist}`] : []),
    ...(absent.length ? [`Some of its columns aren't given here: ${namesOf(absent)}.`] : []),
  ];
  // Backslashes too: a value with "\|" in it would end its cell otherwise, and go on as the next column.
  const lineOf = (cells: string[]) => `| ${cells.map((c) => c.replace(/[\\|]/g, "\\$&")).join(" | ")} |`;
  const table = [lineOf(columns.map((p) => short(p.name, 60) || "-")), `|${columns.map(() => "---|").join("")}`];
  const ordered = [...(keys.state ? [keys.state.type === "checkbox" ? `those with ${stateText(keys, "open")} first` : "those not done first"] : []), ...(keys.date ? [`${quoted(keys.date)} nearest to today first`] : [])].join(", then ");
  const room = Math.max(1_000, opts.room ?? DEFAULT_ROOM);
  // With the lines around the table, which say how many rows it holds.
  let length = [...intro, ...purposes, ...table, ...about].reduce((n, l) => n + l.length + 1, 0) + ordered.length + 300;
  let given = 0;
  const listed: string[] = [];
  for (const r of shown) {
    const cells = texts.get(r)!;
    const next = lineOf(columns.map((p) => (p.type === "title" ? cells.get(p.id) || "Untitled" : cells.get(p.id)!)));
    // One row is always given.
    if (given && length + next.length + 1 > room) break;
    table.push(next);
    listed.push(r.id);
    length += next.length + 1;
    given++;
  }
  const missing = found.matching - given;
  const which = asked ? "rows asked for" : "rows";
  const notes = [...about, ...(missing > 0 ? [`${missing} more ${which} aren't listed.`] : [])];
  const heading = `${missing > 0 ? `${given} of the ${found.matching} ${which}` : `The ${found.matching} ${which}`}${ordered ? `, ${ordered}` : ""}:`;
  return as([...intro, ...purposes, "", heading, ...table, ...notes].join("\n"), missing <= 0 && columns.length === filled.length, listed);
}

// --- What is near in time ------------------------------------------------------------------------------------------------------

/** Rows gone over for one look at what is near, over all databases, and in one of them (the last changed first). */
const GONE_OVER = 15_000;
const GONE_OVER_IN_ONE = 6_000;
/** Rows of one database kept as near, and among them those not done that have no date. */
const NEAR_IN_ONE = 60;
const UNDATED = 12;
/** What stands for the distance of a row without a date, and of one that is overdue for longer, in days. */
const UNDATED_AWAY = 40;
/** The longest cells of a near row, all together. */
const MAX_NEAR_CELLS = 220;
/** Kinds of columns whose values are worked out from other rows: too slow for a quick look. */
const WORKED_OUT = ["formula", "rollup"];

/** A row that is due, happens or is still to be done near today, for a model. */
export interface NearRow {
  id: string;
  databaseId: string;
  database: string;
  title: string;
  /** Its date as text ("2027-03-04 09:00"), or none. */
  date: string | null;
  /** Null in a database that doesn't tell. */
  done: boolean | null;
  /** Its other cells in one line. */
  cells: string;
}

interface Candidate {
  id: string;
  /** How far it is from today in days, for the order: what is done, and what is over, comes later. */
  away: number;
  /** The day it counts for: of those it lasts, the one nearest to today, or to the first of the days asked for. None without a date. */
  day: string | null;
}

/** Near rows that aren't kept or given: those of the span by their day, and how many are still to be done before it or without a date. */
interface Rest {
  days: Map<string, number>;
  open: number;
}
const leaveOut = (rest: Rest, one: Pick<Candidate, "day">, span: Span) => {
  if (one.day && one.day >= span.from) rest.days.set(one.day, (rest.days.get(one.day) ?? 0) + 1);
  else rest.open++;
};

/** The near rows of a database, kept until a row of it changes or the day does. */
const nears = new WeakMap<Db, Map<string, { version: string; found: Candidate[]; rest: Rest }>>();

interface Span {
  today: string;
  from: string;
  to: string;
  /** Asked for by its days: only what is on them counts, in their order, whatever else is still to be done. */
  asked?: boolean;
}

/** What a look at what is near left out of one database, for a model to be told. */
export interface NearLeft {
  id: string;
  title: string;
  /** Rows of the span that aren't given, and the first and last day of them. */
  rows: number;
  from: string | null;
  to: string | null;
  /** Rows still to be done that aren't given: without a date, or due before the span. */
  open: number;
}

/** The date column that a database's near rows go by, and what tells that a row is done. */
const nearKeys = (db: Db, databaseId: string, properties: DatabaseProperty[]) => {
  const { state, date } = keysOf(visibleColumns(properties, viewsOf(db, databaseId)));
  return { state, date };
};

/** The start of a row's date in that column, as it is stored; null without one. Rows of the same name are told apart by it. */
export function rowDay(db: Db, databaseId: string, rowId: string): string | null {
  const { date } = nearKeys(db, databaseId, listProperties(db, databaseId));
  const stored = date && db.select({ props: pages.props }).from(pages).where(and(eq(pages.id, rowId), rowOf(databaseId))).get()?.props?.[date.id];
  const start = (stored as { start?: unknown } | null | undefined)?.start;
  return typeof start === "string" && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?/.test(start) ? start : null;
}

/** The rows still to be done that a new one is compared with, at most: those changed last. */
const COMPARED = 2_000;

/** The titles in a database that a new row of it is compared with. */
export interface OpenTitles {
  /** The column of the title, and the one of the date by which two rows of the same name are told apart, if it has one. */
  title: string;
  date: string | null;
  /** The day that a new row gets when it is written without one: today or some days from it, where the column says so. */
  day: string | null;
  /** Each row by its title, with the day it is on for the person. */
  rows: { title: string; day: string | null }[];
}

/** What two rows of a database are compared by, without its rows (see OpenTitles). */
export function titleKeys(db: Db, userId: string, databaseId: string, zone: string): Omit<OpenTitles, "rows"> {
  const properties = listProperties(db, databaseId);
  const { date } = nearKeys(db, databaseId, properties);
  const given = date && (columnDefaultCell(date, { userId, today: dayIn(new Date(), zone) }) as DateValue | undefined);
  return { title: properties.find((p) => p.type === "title")?.id ?? "", date: date?.id ?? null, day: given?.start ?? null };
}

/**
 * The rows of a database that aren't done, by title and day (`zone`: the person's), as far as this person can read them: one that they
 * can't must neither hold a new row back nor be hinted at. Without those in the trash and the templates. A database that doesn't tell
 * what is done has only rows that aren't.
 */
export function openTitles(db: Db, userId: string, databaseId: string, zone: string): OpenTitles {
  const properties = listProperties(db, databaseId);
  const { state, date } = nearKeys(db, databaseId, properties);
  const path = (p: DatabaseProperty | undefined, part = "") => (p ? `$."${p.id}"${part}` : `$.""`);
  const stored = db.$client
    .prepare(
      `SELECT id, title, json_extract(props, ?), json_extract(props, ?)
         FROM pages
        WHERE parent_id = ? AND kind = 'row' AND template = 0 AND deleted_at IS NULL
        ORDER BY sync_clock DESC LIMIT ${GONE_OVER_IN_ONE}`,
    )
    .raw(true)
    .iterate(path(date, ".start"), path(state), databaseId) as IterableIterator<[string, string, unknown, unknown]>;
  const groups = new Map((state?.config.options ?? []).map((o) => [o.id, statusGroupOf(o)]));
  const open: { id: string; title: string; day: string | null }[] = [];
  for (const [id, title, start, stateValue] of stored) {
    const done = state?.type === "status" ? groups.get(String(stateValue)) === "done" : state?.type === "checkbox" && stateValue === 1;
    if (done || !title.trim()) continue;
    open.push({ id, title, day: typeof start === "string" ? (onDevice(start, zone)?.day ?? null) : null });
    if (open.length >= COMPARED) break;
  }
  const readable = readableChildren(db, userId, databaseId, open.map((row) => row.id));
  return {
    ...titleKeys(db, userId, databaseId, zone),
    rows: open.filter((row) => readable.has(row.id)).map(({ title, day }) => ({ title, day })),
  };
}

/** Goes over the rows of one database, reading two cells of each. `rest`: those that would be near too, and aren't kept. */
function candidatesIn(db: Db, databaseId: string, { state, date }: { state?: DatabaseProperty; date?: DatabaseProperty }, span: Span): { found: Candidate[]; rest: Rest } {
  const { today, from, to } = span;
  const path = (p: DatabaseProperty | undefined, part = "") => (p ? `$."${p.id}"${part}` : `$.""`);
  const rows = db.$client
    .prepare(
      `SELECT id, json_extract(props, ?), json_extract(props, ?), json_extract(props, ?)
         FROM pages
        WHERE parent_id = ? AND kind = 'row' AND template = 0 AND deleted_at IS NULL
        ORDER BY sync_clock DESC LIMIT ${GONE_OVER_IN_ONE}`,
    )
    .raw(true)
    .iterate(path(date, ".start"), path(date, ".end"), path(state), databaseId) as IterableIterator<[string, unknown, unknown, unknown]>;
  const groups = new Map((state?.config.options ?? []).map((o) => [o.id, statusGroupOf(o)]));
  const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? dateText(value).slice(0, 10) : null);
  const found: Candidate[] = [];
  const undated: Candidate[] = [];
  const rest: Rest = { days: new Map(), open: 0 };
  for (const [id, first, last, stateValue] of rows) {
    const done = state?.type === "status" ? groups.get(String(stateValue)) === "done" : state?.type === "checkbox" && stateValue === 1;
    // Still to be done, where the database tells; beside days that were asked for, that doesn't count.
    const open = !!state && !done && !span.asked;
    const start = day(first);
    if (!start) {
      // The last changed ones: they come first.
      if (open && undated.length < UNDATED) undated.push({ id, away: UNDATED_AWAY + undated.length / 100, day: null });
      else if (open) rest.open++;
      continue;
    }
    const end = day(last) ?? start;
    if (start > to) continue;
    if (end < from) {
      // Overdue for longer.
      if (open) found.push({ id, away: UNDATED_AWAY + 1 + Math.abs(daysBetween(today, end)) / 1000, day: end });
      continue;
    }
    if (span.asked) {
      // From the first of the days on, done or not.
      const at = start < from ? from : start;
      found.push({ id, away: daysBetween(from, at), day: at });
      continue;
    }
    const away = start <= today && end >= today ? 0 : Math.abs(start > today ? daysBetween(today, start) : 1.5 * daysBetween(today, end));
    found.push({ id, away: done ? away + 30 : away, day: start > today ? start : end < today ? end : today });
  }
  const all = [...found, ...undated].sort((a, b) => a.away - b.away);
  for (const one of all.slice(NEAR_IN_ONE)) leaveOut(rest, one, span);
  return { found: all.slice(0, NEAR_IN_ONE), rest };
}

/**
 * The cells of rows of one database as the person may read them, without those worked out from other rows. With `only`, a
 * relation to a database outside of it is left out too: the names of its rows are texts of that database.
 */
function describeRows(db: Db, userId: string, database: { id: string; title: string }, ids: string[], only?: OnlyPages): NearRow[] {
  const readable = readableChildren(db, userId, database.id, ids);
  if (!readable.size) return [];
  const properties = listProperties(db, database.id).filter(
    (p) => !WORKED_OUT.includes(p.type) && !(p.type === "relation" && only && !(p.config.databaseId && only(p.config.databaseId))),
  );
  const { state, date } = nearKeys(db, database.id, properties);
  const stored = db
    .select()
    .from(pages)
    .where(and(inArray(pages.id, [...readable]), rowOf(database.id), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt)))
    .all();
  const rows = stored.map((r) => toRow(r, properties));
  const visible = visibleColumns(properties, viewsOf(db, database.id));
  const shown = tableColumns(visible, keysOf(visible)).filter((p) => p.type !== "title" && p.id !== date?.id && !["file", "created_time", "last_edited_time", "created_by", "last_edited_by"].includes(p.type));
  const related = nameRelations(db, shown.filter((p) => p.type === "relation"), rows, readableOf(canReadAs(db, userId), only));
  const names: Names = { properties, people: namesGiven(collectPeople(db, shown, rows, {}), only), related, rollupTargets: {} };
  const groups = new Map((state?.config.options ?? []).map((o) => [o.id, statusGroupOf(o)]));
  return rows.map((row) => {
    const cells: string[] = [];
    let length = 0;
    for (const p of shown) {
      const text = short(cellOf(p, row.values[p.id] ?? null, names), 80);
      if (!text || (p.type === "checkbox" && p.id !== state?.id && text === "no")) continue;
      const cell = `${short(p.name, 40)}: ${text}`;
      if (length + cell.length > MAX_NEAR_CELLS) break;
      cells.push(cell);
      length += cell.length + 3;
    }
    const held = state && row.values[state.id];
    return {
      id: row.id,
      databaseId: database.id,
      database: database.title,
      title: short(row.title, 120) || "Untitled",
      date: date ? cellOf(date, row.values[date.id] ?? null, names) || null : null,
      done: !state ? null : state.type === "status" ? groups.get(String(held)) === "done" : held === true,
      cells: cells.join(" · "),
    };
  });
}

/**
 * What is due or happens from `from` to `to`, and what is still to be done, in these databases, as the person may read it now:
 * `most` rows, the nearest to today first; of a span that is `asked`, what is on its days alone, the first days first. The
 * databases are looked at in their order, and only as many as have GONE_OVER rows
 * together, so that a question costs no more in a large workspace; the names of the others are in `left`. The databases
 * must be ones the person may read (readableDatabases). `only`: see describeRows; `row`: which of their rows may be given.
 *
 * `rest` tells what else is near, once it is known which of the rows are passed on (`given`: their ids, and those of other rows
 * that are): by database, how many rows aren't, and `whole`, from which day to which none is missing, null when that can't be
 * told. Rows that `row` refused don't count: they are left out for another reason, which the caller knows. With one of them,
 * no day is said to be whole.
 */
export function rowsNear(
  db: Db,
  userId: string,
  databases: readonly { id: string; title: string }[],
  span: Span,
  most: number,
  only?: OnlyPages,
  row: (rowId: string) => boolean = () => true,
): { rows: NearRow[]; left: string[]; rest(given: ReadonlySet<string>): { databases: NearLeft[]; whole: { from: string; to: string } | null } } {
  let kept = nears.get(db);
  if (!kept) nears.set(db, (kept = new Map()));
  const all: (Candidate & { databaseId: string })[] = [];
  const left: string[] = [];
  const rests = new Map<string, Rest>();
  // Whether every row that could be near was gone over.
  let sure = true;
  let gone = 0;
  for (const database of databases) {
    const properties = listProperties(db, database.id);
    const keys = nearKeys(db, database.id, properties);
    if (!keys.date && !keys.state) continue;
    // As many as are gone over, from the index alone: how many there are besides makes no difference.
    const last = sql`select sync_clock from pages where parent_id = ${database.id} order by sync_clock desc limit ${GONE_OVER_IN_ONE}`;
    const clocks = db.get<{ n: number }>(sql`select count(*) as n, total(sync_clock) as sum, max(sync_clock) as last from (${last})`);
    const cost = clocks?.n ?? 0;
    if (!cost) continue;
    if (gone && gone + cost > GONE_OVER) {
      left.push(database.title);
      continue;
    }
    gone += cost;
    if (cost >= GONE_OVER_IN_ONE) sure = false;
    const version = JSON.stringify([clocks, span, keys.date?.id, keys.state]);
    let near = kept.get(database.id);
    if (near?.version !== version) near = { version, ...candidatesIn(db, database.id, keys, span) };
    kept.delete(database.id);
    kept.set(database.id, near);
    if (kept.size > MAX_SURVEYS) kept.delete(kept.keys().next().value!);
    for (const one of near.found) all.push({ ...one, databaseId: database.id });
    rests.set(database.id, near.rest);
  }
  const first: typeof all = [];
  const refused = new Set<string>();
  // Where hardly any may be given, not all of them are asked about.
  for (const one of all.sort((a, b) => a.away - b.away).slice(0, most * 10)) {
    if (first.length >= most) break;
    if (row(one.id)) first.push(one);
    else refused.add(one.id);
  }
  const rest = (given: ReadonlySet<string>) => {
    const by = new Map([...rests].map(([id, one]) => [id, { days: new Map(one.days), open: one.open }]));
    for (const one of all) if (!given.has(one.id) && !refused.has(one.id)) leaveOut(by.get(one.databaseId)!, one, span);
    let whole = sure && !left.length && !refused.size;
    let { from, to } = span;
    // The day the rows are ordered around.
    const middle = span.asked ? span.from : span.today;
    const missing: NearLeft[] = [];
    for (const { id, title } of databases) {
      const days = [...(by.get(id)?.days ?? [])].sort(([a], [b]) => a.localeCompare(b));
      const open = by.get(id)?.open ?? 0;
      if (!days.length && !open) continue;
      missing.push({ id, title, rows: days.reduce((n, [, rows]) => n + rows, 0), from: days[0]?.[0] ?? null, to: days.at(-1)?.[0] ?? null, open });
      for (const [day] of days) {
        // The days go on without a gap from that day to the nearest one that misses a row, on either side.
        if (day === middle) whole = false;
        else if (day < middle && day >= from) from = shiftDate(day, 1);
        else if (day > middle && day <= to) to = shiftDate(day, -1);
      }
    }
    return { databases: missing, whole: whole && from <= to ? { from, to } : null };
  };
  return { rows: rowsAs(db, userId, databases, first, only), left, rest };
}

/** These rows as a model reads them, in this order; those that the person can't read are left out. */
function rowsAs(
  db: Db,
  userId: string,
  databases: readonly { id: string; title: string }[],
  wanted: readonly { id: string; databaseId: string }[],
  only?: OnlyPages,
): NearRow[] {
  const found = new Map<string, NearRow>();
  for (const databaseId of new Set(wanted.map((r) => r.databaseId))) {
    const database = databases.find((d) => d.id === databaseId);
    if (!database) continue;
    const ids = wanted.filter((r) => r.databaseId === databaseId).map((r) => r.id);
    for (const row of describeRows(db, userId, database, ids, only)) found.set(row.id, row);
  }
  return wanted.flatMap((r) => found.get(r.id) ?? []);
}

/** Rows found by the search, among these databases, in their order (rowsNear for what each says). */
export const rowsFound = (db: Db, userId: string, databases: readonly { id: string; title: string }[], ids: readonly string[], only?: OnlyPages): NearRow[] => {
  const homes = new Set(databases.map((d) => d.id));
  const rows = ids.length ? db.select({ id: pages.id, databaseId: pages.parentId }).from(pages).where(inArray(pages.id, [...ids])).all() : [];
  const home = new Map(rows.map((r) => [r.id, r.databaseId]));
  return rowsAs(
    db,
    userId,
    databases,
    ids.flatMap((id) => {
      const databaseId = home.get(id);
      return databaseId && homes.has(databaseId) ? [{ id, databaseId }] : [];
    }),
    only,
  );
};

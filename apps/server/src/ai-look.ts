import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { isCalendarDay, type AiRunSource } from "@whispmind/shared";
import { fold, type ChangeTarget } from "./ai-changes.js";
import type { NearLeft, NearRow } from "./ai-databases.js";
import { linkKey } from "./ai-links.js";
import type { AiPassage } from "./ai-types.js";
import { nothingGiven, withoutNames, type askingWords, type GivenWords } from "./ai-words.js";
import { peopleNames } from "./buttons.js";
import { prosemirrorToText, readContent } from "./collab.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { pages } from "./db/schema.js";
import { pageReader } from "./permissions.js";
import { refreshCellsText, rowCellsText } from "./search-index.js";

/**
 * What an answer of the chat gathers while it is worked out (ai-quick.ts), kept in one place for all of it: the sources it may refer
 * to by a number, what it may change by a ref, and whose words it was given. And how pages and rows are found and written for a model.
 */

// --- What an answer gathers ---------------------------------------------------------------------------------------------------------

/** Something an answer was given to read, under the number its text refers to it with: a page or row of the person's, a section of the help, a page of the web. */
export type LookSource = Omit<AiRunSource, "cited">;

/** What gets a number: a page, row or database of the person's or a section of the help by its id, a page of the web by its address. */
export type LookSourceGiven = { type: "page" | "help"; id: string; title: string } | { type: "web"; url: string; title: string };

/**
 * The sources of one answer, in one list. Whatever is given to the model again keeps its number, so that a number means one thing for the
 * whole answer; a page of the web is known by its address without what only tells where a visitor came from (linkKey).
 */
export interface AnswerSources {
  /** The number of a source: the one it has, or the next one. */
  number(source: LookSourceGiven): number;
  /** The source that has this number. */
  of(n: number): LookSource | undefined;
  /** All of them, by their numbers. */
  list(): LookSource[];
  /** Starts the numbers anew. */
  clear(): void;
}

export function answerSources(): AnswerSources {
  const byKey = new Map<string, LookSource>();
  return {
    number(source) {
      const key = source.type === "web" ? `web ${linkKey(source.url) ?? source.url}` : `${source.type} ${source.id}`;
      let known = byKey.get(key);
      if (!known) {
        const { title, ...where } = source;
        known = { n: byKey.size + 1, ...where, title: title || "Untitled" };
        byKey.set(key, known);
      }
      return known.n;
    },
    of: (n) => [...byKey.values()][n - 1],
    list: () => [...byKey.values()],
    clear: () => byKey.clear(),
  };
}

/** The letter a ref starts with, by what it names. */
const REF_LETTERS: Record<ChangeTarget["kind"], string> = { space: "S", page: "P", row: "R", database: "D", template: "T" };

/**
 * What one answer may change, in one list. changeTargets (ai-changes.ts) numbers what it finds anew at each call: here a page, row,
 * database, space or template keeps the ref it got first, and what comes later gets the next number of its kind, so that a ref means
 * one thing for the whole answer. A change can name only what the model was told of (`tell`): a ref alone, without the columns of its
 * database or the place it is in, is of no use to it.
 */
export interface AnswerTargets {
  /** Takes in what changeTargets found, and gives it as it is kept, in the same order: what is known with the ref it has, what is new with the next one. */
  add(found: readonly ChangeTarget[]): ChangeTarget[];
  /** Says that the model was told of these. */
  tell(told: Iterable<Pick<ChangeTarget, "id">>): void;
  /** Those a change may name: all that the model was told of. */
  usable(): ChangeTarget[];
  /** Those that have a ref and that the model wasn't told of: there was no room for them, or a row was found whose database wasn't given yet. */
  untold(): ChangeTarget[];
  /** The one that has this ref, told of or not. */
  of(ref: string): ChangeTarget | undefined;
  /** The ref of each by its id. */
  refs(): ReadonlyMap<string, string>;
  /** Starts the refs anew. */
  clear(): void;
}

export function answerTargets(): AnswerTargets {
  const byId = new Map<string, ChangeTarget>();
  const refs = new Map<string, string>();
  const told = new Set<string>();
  const counts = new Map<ChangeTarget["kind"], number>();
  return {
    add: (found) =>
      found.map((target) => {
        const known = byId.get(target.id);
        if (known) return known;
        const n = (counts.get(target.kind) ?? 0) + 1;
        counts.set(target.kind, n);
        const kept = { ...target, ref: `${REF_LETTERS[target.kind]}${n}` };
        byId.set(kept.id, kept);
        refs.set(kept.id, kept.ref);
        return kept;
      }),
    tell(targets) {
      for (const { id } of targets) if (byId.has(id)) told.add(id);
    },
    usable: () => [...byId.values()].filter((target) => told.has(target.id)),
    untold: () => [...byId.values()].filter((target) => !told.has(target.id)),
    of: (ref) => [...byId.values()].find((target) => target.ref === ref.trim().toUpperCase()),
    refs: () => refs,
    clear() {
      byId.clear();
      refs.clear();
      told.clear();
      counts.clear();
    },
  };
}

/** What an answer has gathered so far. It only grows while the answer is worked out: each lookup adds to it what it gave. */
export interface AnswerState {
  sources: AnswerSources;
  targets: AnswerTargets;
  /** What the model was given that isn't the person's own words (ai-words.ts): it decides whether a change may be made without a press. */
  given: GivenWords;
  /** The page the person has open, once the model was given it. */
  read: string | null;
}

export const answerState = (): AnswerState => ({ sources: answerSources(), targets: answerTargets(), given: nothingGiven(), read: null });

// --- Finding pages and rows, and writing them for a model -------------------------------------------------------------------------------

/** Words that name nothing, in the app's languages: a title isn't looked for because of them. */
const COMMON = new Set(
  (
    "the and for with from that this what when where who which how are was were will have has can could please add put move set make new not all any off tick mark done " +
    "today tomorrow yesterday week month der die das den dem des ein eine einen einem und oder ist sind war mit von fur auf bei wie wann was wer bitte fuge neue neuen " +
    "mach mache setze stell heute morgen gestern woche monat nicht alle les des une est sont dans pour avec sur par que qui quoi ajoute mets deplace nouveau aujourd'hui " +
    "demain hier semaine mois los las una unos con por para del como cuando pon anade mueve nuevo hoy manana ayer semana mes gli della delle dei nel con per che " +
    "come quando chi metti aggiungi sposta nuovo oggi domani ieri settimana mese"
  ).split(" "),
);
/** Words of a question worth looking for in titles, each once. */
export const wordsOf = (text: string): string[] => [...new Set((fold(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !COMMON.has(w)))].slice(0, 16);

/** A word found in more pages than this tells none of them apart, and would cost the search too much. */
const TOO_COMMON = 2_000;

/**
 * Rows and pages of the person's whose title holds words of the question (with `body`: or whose text does), the best first.
 * Rare words count more than common ones, as in the search, and the most common ones only when all are.
 */
export function pagesFor(db: Db, userId: string, words: readonly string[], opts: { body: boolean; most: number }): { id: string; kind: "page" | "row" }[] {
  if (!words.length) return [];
  refreshCellsText(db, 500);
  const where = (expression: string) => (opts.body ? expression : `title : (${expression})`);
  // Also in a longer word that starts with it, unless it is so short that it starts too many.
  const asked = words.map((w) => `"${w}"${w.length > 3 ? "*" : ""}`);
  const matches = db.$client.prepare(`SELECT count(*) FROM (SELECT 1 FROM pages_fts WHERE pages_fts MATCH ? LIMIT ${TOO_COMMON + 1})`).pluck();
  const telling = asked.filter((w) => (matches.get(where(w)) as number) <= TOO_COMMON);
  const found = db.$client
    .prepare(
      `SELECT p.id, p.kind
         FROM (SELECT page_id, bm25(pages_fts, 0, 8, 1, 2) AS score FROM pages_fts WHERE pages_fts MATCH ? LIMIT ${TOO_COMMON * 4}) f
         JOIN pages p ON p.id = f.page_id
        WHERE p.deleted_at IS NULL AND p.template = 0 AND p.kind IN ('page', 'row')
        ORDER BY f.score
        LIMIT 60`,
    )
    .all(where(telling.length ? telling.join(" OR ") : asked.join(" AND "))) as { id: string; kind: "page" | "row" }[];
  const reader = pageReader(db, userId);
  return found.filter((p) => !!reader.role(p.id)).slice(0, opts.most);
}

/** A text cut at a length, saying so. */
export const cut = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 4).replace(/[\uD800-\uDBFF]$/, "")} […]`);

/** The weekday of a day of the calendar, in English as all that a model is told. */
export const weekday = (day: string, style: "long" | "short") => new Intl.DateTimeFormat("en-US", { weekday: style, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

/**
 * The date of a row with the weekday of its first day before it ("Sat 2027-01-16 09:00"), where it starts with a day of the calendar
 * written like that. A cell may hold any text ("15.01.2027"), which stays as it is stored.
 */
const withWeekday = (date: string): string => (isCalendarDay(date.slice(0, 10)) ? `${weekday(date.slice(0, 10), "short")} ${date}` : date);

/** The most days a look may ask the rows of. */
export const LOOK_DAYS = 92;

/** Rows as lines of a table, with the refs of those that can be changed: as many as there is room for, the first ones. */
export function rowLines(rows: readonly NearRow[], refs: ReadonlyMap<string, string>, room: number): { text: string; listed: number } {
  const plain = (text: string) => text.replace(/\|/g, "/");
  const lines = ["ref | date | title | database | done | other cells"];
  let length = 0;
  for (const row of rows) {
    const place = refs.get(row.databaseId);
    const line = [
      refs.get(row.id) ?? "-",
      row.date ? withWeekday(row.date) : "-",
      plain(row.title),
      `${plain(row.database).slice(0, 60)}${place ? ` (${place})` : ""}`,
      row.done === null ? "-" : row.done ? "yes" : "no",
      plain(row.cells),
    ].join(" | ");
    if (length + line.length > room) break;
    lines.push(line);
    length += line.length + 1;
  }
  return { text: lines.join("\n"), listed: lines.length - 1 };
}

/** Databases named in the note on what isn't listed. */
export const NOT_LISTED = 10;

/**
 * Says which near rows aren't listed, a line for each database, and for which days the list is whole: one that was cut must not be taken
 * for all there is, neither to count the rows nor to change "all of them". Null when nothing is missing. `unfit`: rows whose title fits
 * the message that found no room.
 */
export function notListed(
  { databases, whole }: { databases: readonly NearLeft[]; whole: { from: string; to: string } | null },
  span: { from: string; to: string },
  opts: { unfit: number; refs: boolean; look: boolean },
): string | null {
  if (!databases.length && !opts.unfit) return null;
  const rows = (n: number) => `${n} ${n === 1 ? "row" : "rows"}`;
  return [
    `There are more rows than are listed above.${whole && !opts.unfit && databases.some((d) => d.rows) ? ` The list is whole from ${whole.from} to ${whole.to} only.` : ""} Not listed:`,
    ...databases.slice(0, NOT_LISTED).map((d) => {
      const dated = d.rows ? [`${rows(d.rows)} ${d.from === d.to ? `on ${d.from}` : `from ${d.from} to ${d.to}`}`] : [];
      const open = d.open ? [`${rows(d.open)} not done, without a date or due before ${span.from}`] : [];
      return `- ${cut(d.title, 60)}: ${[...dated, ...open].join(", and ")}`;
    }),
    ...(databases.length > NOT_LISTED ? [`- rows of ${databases.length - NOT_LISTED} more databases`] : []),
    ...(opts.unfit ? [`- ${rows(opts.unfit)} whose title fits the message`] : []),
    [
      ...(opts.refs ? ["A row that isn't listed has no ref and can't be changed in this answer: when all of them are meant, say that only those listed are reached."] : []),
      ...(opts.look ? ['For more, look up the name of a database (its counts and more of its rows) or the days ("from", "to").'] : []),
    ].join(" "),
  ]
    .filter(Boolean)
    .join("\n");
}

/** The accounts that a row names in its person columns. */
export function peopleIn(db: Db, pageId: string): string[] {
  const row = db.select({ kind: pages.kind, databaseId: pages.parentId, props: pages.props }).from(pages).where(eq(pages.id, pageId)).get();
  if (row?.kind !== "row" || !row.databaseId || !row.props) return [];
  return listProperties(db, row.databaseId).flatMap((p) => (p.type === "person" && Array.isArray(row.props![p.id]) ? (row.props![p.id] as unknown[]).map(String) : []));
}

/** Between two passages of one page (the plugin's index). */
const BETWEEN = "[…]";
/** Stands for each character of a name that may not be given. */
const HIDDEN = "\0";

/**
 * A passage of a page without the titles and names in it that may not be given. It was cut out of the text the search has of the page,
 * maybe within such a name, and its spaces may be others: so each of its lines is looked for in that text, by its other characters. Null
 * when one of them isn't there: then nothing can be said of it.
 */
export function passageWithout({ db, collab }: FastifyInstance, { id, text }: AiPassage, may: ReturnType<typeof askingWords>): string | null {
  const content = readContent(collab, db, id);
  const shown = withoutNames(content, may, (name) => name.replace(/\S/g, HIDDEN));
  const people = peopleIn(db, id);
  // All of them are asked about: what may be given is noted.
  if (!people.filter((one) => !may.person(one)).length && shown === content) return text;
  const row = db.select({ databaseId: pages.parentId, props: pages.props }).from(pages).where(eq(pages.id, id)).get();
  const cells = row?.databaseId && row.props ? rowCellsText(listProperties(db, row.databaseId), row.props, peopleNames(db, people)) : "";
  const bare = (part: string) => part.replace(/\s+/g, "");
  const [whole, without] = [content, shown].map((one) => bare(cells + prosemirrorToText(one))) as [string, string];
  const lines: string[] = [];
  for (const line of text.split("\n")) {
    let at = whole.indexOf(bare(line));
    if (line === BETWEEN) lines.push(line);
    else if (at < 0) return null;
    else lines.push(line.replace(/\S/g, (c) => (without[at++] === HIDDEN ? HIDDEN : c)).replace(/\0(?:\s*\0)*/g, "…"));
  }
  return lines.join("\n");
}

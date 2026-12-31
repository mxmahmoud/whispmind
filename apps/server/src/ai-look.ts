import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { AI_LOOK_LIMITS, AI_QUICK_LIMITS, atLeast, dayIn, isCalendarDay, namesFile, shiftDate, zonedMinute, type AiLookFailure, type AiLookShown, type AiRunSource, type AiWebConsent, type Locale } from "@whispmind/shared";
import { changeTargets, describeTargets, fold, type ChangeTarget, type ChangeTool } from "./ai-changes.js";
import { above, databasesOn, isSample, readableDatabases, readDatabaseRows, readRowCells, rowsFound, rowsNear, type DatabaseNames, type NearLeft, type NearRow } from "./ai-databases.js";
import { aiFence } from "./ai-fence.js";
import { inPersonsLanguage } from "./ai-help-names.js";
import { linkKey } from "./ai-links.js";
import type { QuickLookup } from "./ai-quick.js";
import { AI_PASSING_ERRORS, providerErrorOf, type AiPassage, type AiProvider } from "./ai-types.js";
import { databaseOfRow } from "./ai-undo.js";
import { pageFetcher, searchQuery, thinPage, webAddress, WebFetchError, webFile, webHostAllowed, webLine, type WebHostRules, type WebPage } from "./ai-web.js";
import { askingWords, giveWords, nothingGiven, spacesNamed, withoutNames, type GivenWords, type Places, type Words } from "./ai-words.js";
import { peopleNames } from "./buttons.js";
import { prosemirrorToText, readContent } from "./collab.js";
import { listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { pages, users } from "./db/schema.js";
import { toModelMarkdown } from "./markdown.js";
import { getChain, isTrashed, pageReader, roleFromChain, spacesReadBy } from "./permissions.js";
import { goesOff, listReminders } from "./reminders.js";
import { refreshCellsText, rowCellsText } from "./search-index.js";
import { matchesMoreThan, openMatches, pageMatches, readBy, wordAsked } from "./search-matches.js";
import { getInstanceSettings } from "./settings.js";
import { canReadSynced, inlineSyncedBlocks } from "./synced-blocks.js";

/**
 * What the assistant looks up while it answers a question of the chat (ai-quick.ts), and what an answer gathers that way.
 *
 * A lookup reads the person's pages, rows and databases as they are at that moment, with the rights they have then: what they may
 * not read, what is in the trash and what is a template is as good as not there. Which page, row or database is meant is never taken
 * from the model as an id: it names a ref or a number that the server gave, or a title, which is looked for among what the person may
 * read. Where the plugin's setting keeps questions to the page that is open, so are the lookups.
 *
 * Other than the first message of an answer, a lookup leaves nothing out because of who wrote it. Instead, all that it returns is
 * noted as given (ai-words.ts): from then on, the changes of the answer wait for a press wherever one of those words isn't the
 * person's own, or from a place they trust. A lookup changes nothing itself.
 *
 * What is returned is other people's text: it stands between the tags of the answer (ai-fence.ts). The sentences beside it are the
 * app's own, and hold no title and no text of anybody.
 *
 * The web is looked into only where the administrators allow it (webGuard, asked before each search and each page) and the person
 * has agreed to it, which the caller says. A search sends its words to the search service, one line of 120 characters at most; a
 * page is read by the reader of ai-web.ts, with all its rules. That reader is never handed an address that a model wrote: the model
 * names a page by a handle, and the handles are made here, for the results of the answer's own searches and for the addresses in
 * the person's own question. All that comes from the web counts as text from outside.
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
  /**
   * The number of a source: the one it has, or the next one. `asked`: the page itself was read, asked for under this address. Its site
   * may have answered under another one: the source is then named by that and by the title of the page, and keeps the number that
   * either address had.
   */
  number(source: LookSourceGiven, asked?: string): number;
  /** The source that has this number. */
  of(n: number): LookSource | undefined;
  /** All of them, by their numbers. */
  list(): LookSource[];
  /** Says that the first message of the answer is written: whatever is given from here on was looked up. */
  begun(): void;
  /** Whether a lookup gave the source that has this number, also when the first message had given it before. */
  lookedUp(n: number): boolean;
  /** All addresses of the web that these pages were given or asked for by. */
  addresses(): string[];
  /** Starts the numbers anew. */
  clear(): void;
}

export function answerSources(): AnswerSources {
  const all: LookSource[] = [];
  const byKey = new Map<string, LookSource>();
  const addresses = new Set<string>();
  const looked = new Set<number>();
  let atStart = true;
  const page = (url: string) => `web ${linkKey(url) ?? url}`;
  return {
    number(source, asked) {
      const key = source.type === "web" ? page(source.url) : `${source.type} ${source.id}`;
      let known = byKey.get(key) ?? (asked === undefined ? undefined : byKey.get(page(asked)));
      if (!known) {
        const { title, ...where } = source;
        known = { n: all.length + 1, ...where, title: title || "Untitled" };
        all.push(known);
      } else if (asked !== undefined && source.type === "web") Object.assign(known, { url: source.url, title: source.title || known.title });
      byKey.set(key, known);
      if (source.type === "web") addresses.add(source.url);
      if (asked !== undefined) addresses.add(asked);
      if (!atStart) looked.add(known.n);
      return known.n;
    },
    of: (n) => all[n - 1],
    list: () => [...all],
    begun() {
      atStart = false;
    },
    lookedUp: (n) => looked.has(n),
    addresses: () => [...addresses],
    clear() {
      atStart = true;
      looked.clear();
      all.length = 0;
      byKey.clear();
      addresses.clear();
    },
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

/** A page of the web that an answer may read, under the handle its model names it by. The address is the server's to know. */
export interface WebHandle {
  /** w1, w2…: a result of a search of this answer; u1, u2…: an address that stands in the person's own question. */
  handle: string;
  url: string;
  /** Of a result: the title the search gave it, and what it said of the page. Of an address of the question: its site, and nothing. */
  title: string;
  excerpt: string;
  /** The number it has among the sources of the answer, once its text or what the search said of it was given; `read`: the page itself was. */
  n?: number;
  read?: boolean;
}

/**
 * What an answer knows of the web: the pages it may read, by their handles, how often it has searched and how many pages it has
 * asked for, which are bounded for one answer, and whether anything of the web was given to its model.
 */
export interface AnswerWeb {
  handles: Map<string, WebHandle>;
  searches: number;
  pages: number;
  given: boolean;
  /** The search under way, which the next one waits for: search services count the requests of a second. */
  searching: Promise<void>;
}

/** What an answer has gathered so far. It only grows while the answer is worked out: each lookup adds to it what it gave. */
export interface AnswerState {
  sources: AnswerSources;
  targets: AnswerTargets;
  /** What the model was given that isn't the person's own words (ai-words.ts): it decides whether a change may be made without a press. */
  given: GivenWords;
  web: AnswerWeb;
}

export const answerState = (): AnswerState => ({
  sources: answerSources(),
  targets: answerTargets(),
  given: nothingGiven(),
  web: { handles: new Map(), searches: 0, pages: 0, given: false, searching: Promise.resolve() },
});

// --- Who may use the web ----------------------------------------------------------------------------------------------------------------

/** Whether the web can be used for somebody at this moment. */
export interface WebGuard {
  /** Pages of the web may be read for them: the administrators have AI runs on and allow them the web, and they are no guest. */
  web: boolean;
  /** Why not, where they may not: a guest, or the administrators haven't allowed it. */
  why: "guest" | "off" | null;
  /** The web can be searched too: a search service is set up. A page whose address the person gave is read without one. */
  search: boolean;
  /** Where the words of a search go. */
  searchHost: string | null;
}

/**
 * Asks whether the web may be used for a person, by the settings and the account as they are now: before anything of the web is
 * offered to a model, and again before every search and every page that is read, since an answer takes its time and administrators
 * may turn the web off meanwhile. It says no whenever it can't tell. Whether the person themselves agreed is another question,
 * which is theirs alone to answer.
 */
export function webGuard(db: Db, userId: string, provider: AiProvider | null): WebGuard {
  const none: WebGuard = { web: false, why: "off", search: false, searchHost: null };
  try {
    const search = typeof provider?.search === "function" && provider.info().search === true;
    const host = search ? provider.info().searchHost : null;
    const service = { search, searchHost: typeof host === "string" && host.trim() ? host.trim().slice(0, 200) : null };
    const user = db.select({ role: users.role, disabled: users.disabled }).from(users).where(eq(users.id, userId)).get();
    if (!user || user.disabled) return { ...none, ...service };
    if (user.role === "guest") return { ...none, why: "guest", ...service };
    const settings = getInstanceSettings(db);
    if (!settings.aiRuns || !settings.aiWeb) return { ...none, ...service };
    return { web: true, why: null, ...service };
  } catch {
    return none;
  }
}

/** The addresses of a question that get a handle, at most. */
const QUESTION_ADDRESSES = 5;
/** A sign of an address as it stands in a sentence: anything but a space, a quote, an angle bracket or a full stop of another script. An address that follows a comma is the next one. */
const ADDRESS_SIGN = `(?![,;]https?://)[^\\s<>"\`“”„‘‚«»‹›…。、，；）」』】]`;
/** One label of a host's name, as it is typed: also with letters that aren't Latin. */
const LABEL = "[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,61}[\\p{L}\\p{N}])?";
/**
 * An address with its scheme, or as people type it without one: a host that starts with "www.", or one with a path after it. The end
 * of the host is in small letters, or it is two sentences without a space between them. Not within a longer address, a path or an
 * e-mail address.
 */
const ADDRESS = new RegExp(
  `(?<![\\p{L}\\p{N}_])[Hh][Tt][Tt][Pp][Ss]?://(?:${ADDRESS_SIGN})+` +
    `|(?<![\\p{L}\\p{N}_@./:\\\\=&?#%-])(?:[Ww][Ww][Ww]\\.(?:${LABEL}\\.)+[a-z]{2,24}(?![\\p{L}\\p{N}@])(?:/(?:${ADDRESS_SIGN})*)?|(?:${LABEL}\\.)+[a-z]{2,24}/(?:${ADDRESS_SIGN})*)`,
  "gu",
);
/** What may follow an address in a sentence without being a part of it. */
const AFTER_ADDRESS = ".,;:!?'’”»›*_)]}";
const CLOSES: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/**
 * The addresses of the web that a text holds, each once, in its order: http and https only, and nothing that the reader of pages
 * wouldn't take as an address. One that is written without either ("www.example.org", "example.org/hours") is taken for https,
 * unless it begins like the name of a file ("README.md/CHANGELOG.md").
 */
export function addressesIn(text: string): string[] {
  return [...new Set(addressesWritten(text).flatMap((address) => webAddress(address)?.href ?? []))];
}

/** The same as they stand in the text, with the part of the page they name (#…), if any. */
export function addressesWritten(text: string): string[] {
  const found: string[] = [];
  for (const [written] of text.matchAll(ADDRESS)) {
    let address = written;
    // The full stop of the sentence, or the bracket around it: a bracket stays where the address opens one.
    while (address && AFTER_ADDRESS.includes(address.at(-1)!)) {
      const last = address.at(-1)!;
      const opens = CLOSES[last];
      if (opens && address.split(opens).length >= address.split(last).length) break;
      address = address.slice(0, -1);
    }
    if (!/^https?:/i.test(address)) {
      if (!/^www\./i.test(address) && namesFile(address.split("/", 1)[0]!)) continue;
      address = `https://${address}`;
    }
    if (webAddress(address)) found.push(address);
  }
  return found;
}

/** Whether an address is one of this app's own (`appUrl`: where it is reached): its pages are read with the person's rights, never as pages of the web. */
const isOwnAddress = (url: string, appUrl: string): boolean => URL.canParse(appUrl) && new URL(url).origin === new URL(appUrl).origin;

/** Whether a text holds an address of the web that would get a handle as one of a question (see `addressesAsked`). */
export const holdsAddress = (text: string, appUrl: string): boolean => addressesIn(text).some((url) => !isOwnAddress(url, appUrl));

/** A text without the addresses of this app that stand in it: what is left of it says whether it speaks of the web. */
export const withoutOwnAddresses = (text: string, appUrl: string): string =>
  addressesWritten(text)
    .filter((address) => isOwnAddress(address, appUrl))
    // As it is written: it may stand there without its beginning.
    .reduce((left, address) => left.replaceAll(address, " ").replaceAll(address.replace(/^https?:\/\//i, ""), " "), text);

/** The ids of the pages of this app that the addresses in a text lead to, each once. */
export const pagesLinked = (text: string, appUrl: string): string[] => [
  ...new Set(addressesIn(text).flatMap((url) => (isOwnAddress(url, appUrl) ? (/^\/page\/([A-Za-z0-9_-]{1,64})\/?$/.exec(new URL(url).pathname)?.[1] ?? []) : []))),
];

/**
 * Gives the addresses that stand in the person's own question their handles (u1, u2…), five at most. These and the results of
 * the answer's own searches are all that it can read of the web: an address in a page, in a row, in an earlier answer or in what a
 * search or a site says gets none, and neither does one that a model writes. An address of this app itself (`appUrl`) gets none
 * either: it leads to a page of the person's, which isn't read from the web.
 */
export function addressesAsked(web: AnswerWeb, question: string, appUrl = ""): WebHandle[] {
  return addressesIn(question)
    .filter((url) => !isOwnAddress(url, appUrl))
    .slice(0, QUESTION_ADDRESSES)
    .map((url, i) => {
      const handle: WebHandle = { handle: `u${i + 1}`, url, title: new URL(url).host, excerpt: "" };
      web.handles.set(handle.handle, handle);
      return handle;
    });
}

// --- Finding pages and rows, and writing them for a model -------------------------------------------------------------------------------

/** Words that name nothing, in the app's languages: a title isn't looked for because of them. */
const COMMON = new Set(
  (
    "the and for with from that this what when where who which how are was were will have has can could please add put move set make new not all any off tick mark done " +
    "today tomorrow yesterday week month der die das den dem des ein eine einen einem und oder ist sind war mit von fur auf bei wie wann was wer bitte fuge neue neuen " +
    "mach mache setze stell heute morgen gestern woche monat nicht alle les des une est sont dans pour avec sur par que qui quoi ajoute mets deplace nouveau aujourd'hui " +
    "demain hier semaine mois los las una unos con por para del como cuando pon anade mueve nuevo hoy manana ayer semana mes gli della delle dei nel con per che " +
    "come quando chi metti aggiungi sposta nuovo oggi domani ieri settimana mese " +
    "bir icin ile olan var yok hangi nasil neden zaman nerede kac bana benim ekle sil tasi goster yeni bugun yarin hafta lutfen " +
    "في من الي عن مع هذا هذه ذلك التي الذي ماذا متي اين كيف كم هل اضف ضع انقل احذف جديد جديده اليوم غدا امس اسبوع الاسبوع شهر الشهر فضلك"
  ).split(" "),
);
/** A word with the accents and vowel signs that stand on its letters, which `fold` takes away. */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}\u0300-\u036f\u064b-\u065f\u0670]*/gu;
/** Words of a question worth looking for in titles, each once, as they are typed: the index is asked for these. */
export const wordsTyped = (text: string): string[] => {
  const words = new Map<string, string>();
  for (const [typed] of text.normalize("NFC").matchAll(WORD)) {
    const w = fold(typed);
    if (w.length >= 3 && !COMMON.has(w) && !words.has(w)) words.set(w, typed);
  }
  return [...words.values()].slice(0, 16);
};
/**
 * What Turkish writes onto the end of a noun ("notlarıma": to my notes), and Arabic onto both of its ends ("لملاحظاتي"): with these, a word finds no
 * title that is the noun alone, as the index only knows the longer words that begin with one.
 */
const NOUN_IN: Partial<Record<Locale, RegExp>> = {
  tr: /^(\p{L}{3,}?)(?:[ıiuü]?m[ıiuü]z|[ıiuü]n[ıiuü]z|[ıiuü]?m|[ıiuü]n|s?[ıiuü])?(?:[yn]?[ae]|[yn][ıiuü]|n?[dt][ae]n?)?$/iu,
  ar: /^[وف]?(?:[بك]?ال|لل|[بل])?(\p{L}{3,}?)(?:ي|نا|ك|كم|ه|ها|هم)?$/u,
};
/** The nouns of such words, in the language of whoever writes them, beside the words themselves. */
export const withNouns = (words: readonly string[], locale: Locale): string[] => [
  ...new Set([...words, ...words.flatMap((word) => NOUN_IN[locale]?.exec(word)?.[1] ?? []).flatMap((noun) => (locale === "ar" ? [noun, `ال${noun}`] : [noun]))]),
];
/** The same words as they are compared. */
export const wordsOf = (text: string): string[] => wordsTyped(text).map(fold);

/** A word found in more pages than this tells none of them apart, and would cost the search too much. */
const TOO_COMMON = 2_000;

/**
 * Rows and pages of the person's whose title holds words of the question (with `body`: or whose text does), the best first.
 * Rare words count more than common ones, as in the search, and the most common ones only when all are. `words` are as they were
 * typed (`wordsTyped`): the index keeps letters apart that `fold` makes one.
 */
export function pagesFor(db: Db, userId: string, words: readonly string[], opts: { body: boolean; most: number }): { id: string; kind: "page" | "row" }[] {
  if (!words.length) return [];
  refreshCellsText(db, 500);
  const where = (expression: string) => (opts.body ? expression : `title : (${expression})`);
  // Also in a longer word that starts with it, unless it is so short that it starts too many.
  const asked = words.map((w) => {
    const ways = wordAsked(w, { unfinished: fold(w).length > 3 });
    return ways.length > 1 ? `(${ways.join(" OR ")})` : ways[0]!;
  });
  const spaces = spacesReadBy(db, userId);
  // A word that is in most pages of a space they aren't in may well tell their own apart.
  const telling = asked.filter((w) => !(matchesMoreThan(db, where(w), TOO_COMMON) && matchesMoreThan(db, where(w), TOO_COMMON, spaces)));
  const matches = pageMatches(db, where(telling.length ? telling.join(" OR ") : asked.join(" AND ")), spaces);
  const found: { id: string; kind: "page" | "row" }[] = [];
  for (const { id, kind, template } of openMatches(db, matches, readBy(db, userId, pageReader(db, userId)))) {
    if (!template && (kind === "page" || kind === "row") && found.push({ id, kind }) >= opts.most) break;
  }
  return found;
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
      ...(opts.look ? ["For more, look up the database (its counts and more of its rows) or the days."] : []),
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

/** Reminders given at once, and the characters of what one is of and of the title of its page, at most. */
const REMINDERS = { most: 20, text: 160, page: 80 };

/**
 * The person's own open reminders, as the app lists them (listReminders): a line each, the soonest first, with the time on their clock,
 * what it is of, and what else tells it apart. Where there are more than fit, those to come have the room before those that went off
 * and were never marked as done, and the last line says how many aren't listed.
 *
 * What a reminder is of may be a line of a page that others write in, and may name one: `give` is asked of all that it shows, and notes
 * what is given. Those that it refuses are left out and counted. `days`: only those that go off then. `page`: only those of this page.
 * `number`: gives the page of each its number as a source.
 */
export function reminderLines(
  app: FastifyInstance,
  userId: string,
  opts: { places: Places; give(words: Words): boolean; zone: string; now: Date; room: number; days?: { from: string; to: string }; page?: string; number?(page: { id: string; title: string }): number },
): { text: string; refused: number } {
  const { places, give, zone, now, days } = opts;
  const plain = (text: string) => text.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
  const open = listReminders(app.db, userId, now).flatMap((r) => {
    const at = zonedMinute(new Date(goesOff(r)), zone).replace("T", " ");
    const day = at.slice(0, 10);
    return (opts.page === undefined || r.pageId === opts.page) && (!days || (day >= days.from && day <= days.to)) ? [{ ...r, at }] : [];
  });
  const inTurn = [...open.filter((r) => !r.due), ...open.filter((r) => r.due).reverse()];
  const listed: { at: string; id: string; title: string; line: string }[] = [];
  let refused = 0;
  let length = 0;
  let next = 0;
  for (; next < inTurn.length && listed.length < REMINDERS.most; next++) {
    const r = inTurn[next]!;
    const may = askingWords(places, give, r.pageId);
    // What they wrote themselves names nobody; the line of a page may hold the title of another one, or somebody's name.
    const text = may(r.pageId) ? (r.source === "custom" ? r.text : passageWithout(app, { id: r.pageId, title: "", text: r.text }, may)) : null;
    if (text === null) {
      refused++;
      continue;
    }
    const title = plain(r.pageTitle);
    const of = plain(text) || title || "Untitled";
    // The date in the page may be another moment: a reminder can come a day before it, or be put off.
    const date = r.date.replace("T", " ");
    const line = [
      withWeekday(r.at),
      cut(of, REMINDERS.text),
      ...(r.due ? ["went off, not marked as done"] : []),
      ...(r.at.startsWith(date) ? [] : [`for ${withWeekday(date)}`]),
      ...(title && fold(title) !== fold(of) ? [`on "${cut(title, REMINDERS.page)}"`] : []),
    ].join(" | ");
    // With its number.
    if (length + line.length + 6 > opts.room) break;
    length += line.length + 6;
    listed.push({ at: r.at, id: r.pageId, title: r.pageTitle, line });
  }
  const left = inTurn.slice(next);
  const [later, over] = [left.filter((r) => !r.due).length, left.filter((r) => r.due).length];
  const lines = listed.sort((a, b) => a.at.localeCompare(b.at)).map(({ id, title, line }) => `${opts.number ? `[${opts.number({ id, title })}] ` : ""}${line}`);
  const more = [...(later ? [`${later} that ${later === 1 ? "comes" : "come"} later`] : []), ...(over ? [`${over} that went off longer ago`] : [])];
  return { text: [...lines, ...(more.length ? [`Not listed: ${more.join(", ")}.`] : [])].join("\n"), refused };
}

// --- Looking something up ---------------------------------------------------------------------------------------------------------------

/** What a lookup works with. All of it is the server's: nothing in it comes from a model. */
export interface LookContext {
  app: FastifyInstance;
  userId: string;
  /** The language the person reads: the service that searches is told. */
  locale: Locale;
  /** Whose words stand where (ai-words.ts), looked up once for the answer. */
  places: Places;
  /** What the answer gathers: a lookup numbers its sources there, gives what it found its refs, and notes whose words it returned. */
  state: AnswerState;
  /** The tools the person may change things with; none where they may change nothing, and nothing that is found gets a ref then. */
  tools: readonly ChangeTool[];
  /** The tag of the answer's fence. */
  tag: string;
  /** Whether the person's other pages and databases may be read (the plugin's setting), and the page they have open, when they may read it. */
  everything: boolean;
  open: string | null;
  /** The person's day (YYYY-MM-DD), their time zone, and the moment. */
  today: string;
  zone: string;
  now: Date;
  /** The characters this lookup may return at most, of what is left for the results of the answer. Each kind has its own bound too (AI_LOOK_LIMITS.chars). */
  room: number;
  /** Aborted when the answer is stopped, and once the time of its lookups is over. */
  signal: AbortSignal;
  /** When that time is over (Date.now()): what reads several things ends a little before it, to give what it has by then. */
  until?: number;
  /** The AI service of the moment, which searches the pages, the help and the web; null without one. */
  provider(): AiProvider | null;
  /**
   * What the person said of the web for this answer: that it may be looked into, or that it may not. It is theirs to say, and
   * nothing that is looked up changes it. Left out, nothing of the web is used. `still`: whether their yes holds at that moment.
   */
  web?: { allowed: boolean; refused?: boolean; still?: () => boolean };
}

/** What came of a lookup. */
export interface LookResult {
  ok: boolean;
  /** Why it gave nothing. */
  code?: AiLookFailure;
  /** For the model: what was found, between the tags of the answer, or a sentence of the app's that says why there is nothing. */
  text: string;
  /** What the answer may show of it. */
  shown: AiLookShown;
  /** The characters of `text`. */
  chars: number;
}

/** Rows found by words, passages given, and pages that are only named, at most. */
const FOUND = 12;
const PASSAGES = 10;
const NAMED = 5;
/** Databases looked at for the rows of some days: as many as the first message of an answer looks at. */
const DATABASES = 40;
/** The least room in which a lookup gives anything. */
const LEAST_ROOM = 1_000;

/** What the model is told when there is nothing to give, in the app's own words. None of them holds a title or a text of anybody. */
const SAID = {
  onlyOpen: "Only the page they have open can be looked into here, not their other pages and databases.",
  noRoom: "There is no room left in this answer for more.",
  noSearch: "The search of their pages isn't set up here.",
  noHelp: "The help can't be searched here.",
  nothing: "Nothing was found for these words.",
  nothingInHelp: "The help holds nothing on these words.",
  noSuch: "Nothing has this ref or number: use one that was given.",
  byHandle: "A page of the web isn't read by its number: use its handle.",
  ofHelp: "This number is a section of the help: look in the help for more of it.",
  cantRead: "This can't be read: it isn't there any more, or they may not read it.",
  noDatabase: "No database of theirs has this name or ref.",
  several: "More than one database has this name. Read the one that is meant by the number it has here.",
  noDays: "These are no days of the calendar.",
  noWeb: "The web can't be used here.",
  saidNo: "The person doesn't want this looked up on the web.",
  noWebSearch: "No search service is set up here: the web can't be searched.",
  noWords: "These are no words to search for.",
  searchesUsed: "No more searches of the web can be made for this answer.",
  searchesOfHour: "They have had the web searched very often in the last hour: no more for now.",
  searchFailed: "The search of the web didn't work.",
  nothingOnWeb: "The search of the web found nothing for these words.",
  pagesNotRead: "The search found pages, and none of them could be read.",
  noHandle: "Nothing has this handle. A page of the web is read by a handle that you were given, never by an address.",
  pagesUsed: "No more pages of the web can be read for this answer.",
  pageNotRead: "This page couldn't be read.",
  pageNotReadBut: "This page couldn't be read. What the search said of it:",
  noLookup: "This is no lookup.",
  failed: "This couldn't be looked up.",
} as const;

const failed = (code: AiLookFailure, text: string, shown: AiLookShown = {}): LookResult => ({ ok: false, code, text, shown, chars: text.length });
const gave = (text: string, shown: AiLookShown): LookResult => ({ ok: true, text, shown, chars: text.length });
/** The time that is kept free at the end of a round, for a lookup to give what it has. */
const TO_GIVE_MS = 500;
/** How long a lookup may still wait for others, in milliseconds. */
const timeLeft = (ctx: LookContext): number => (ctx.until === undefined ? Number.POSITIVE_INFINITY : ctx.until - TO_GIVE_MS - Date.now());
/** The room a lookup of this kind has; 0 when it is too little to give anything. */
const roomFor = (ctx: LookContext, kind: keyof typeof AI_LOOK_LIMITS.chars): number => {
  const room = Math.min(AI_LOOK_LIMITS.chars[kind], Math.floor(ctx.room));
  return room >= LEAST_ROOM ? room : 0;
};
/** A title as an answer shows it, and as a block names what it holds: short, for a block to keep to its room whatever something is called. */
const titleShown = (title: string): string => (title.trim() || "Untitled").slice(0, 200);
const titleGiven = (title: string): string => cut(title.trim() || "Untitled", 120);
const titleOf = (db: Db, id: string): string => db.select({ title: pages.title }).from(pages).where(eq(pages.id, id)).get()?.title ?? "";

/**
 * As many of these blocks, in their order, as there is room for; null when not even the first one fits. What a lookup gives is
 * measured as it is written, so this only holds what is long beyond measure: a row whose cells alone fill the room.
 */
function fitted(blocks: readonly string[], room: number): string | null {
  let text = "";
  for (const block of blocks) {
    if (text.length + block.length + 2 > room) break;
    text += `${text ? "\n\n" : ""}${block}`;
  }
  return text || null;
}

/**
 * Asks of each page, row and account that a text shows whether it may be given, as the readers of pages and rows do, and says yes to
 * all of them: a lookup leaves out nothing but what the person may not read, and the titles of pages that are gone or in the trash. Each
 * other one that is asked about is noted as given.
 */
const noting = (ctx: LookContext, on = "") =>
  askingWords(
    ctx.places,
    (words) => {
      giveWords(ctx.state.given, words);
      return true;
    },
    on,
  );

/**
 * Whether the person may read a page, row or database now: out of the trash, and no template nor in one. The template they have open
 * doesn't count: the question is about it.
 */
function reader(ctx: LookContext): (id: string) => boolean {
  const { db } = ctx.app;
  const reading = above(db, ctx.open ?? undefined);
  return (id) => {
    const chain = getChain(db, id);
    return chain.length > 0 && !isTrashed(chain) && atLeast(roleFromChain(db, ctx.userId, chain), "viewer") && !isSample(db, chain, reading);
  };
}

/** The databases a lookup may read: all that the person may, or, where questions are kept to the open page, those under it and those it shows. */
const databasesInReach = (ctx: LookContext): DatabaseNames[] =>
  ctx.everything ? readableDatabases(ctx.app.db, ctx.userId) : ctx.open ? readableDatabases(ctx.app.db, ctx.userId, { within: ctx.open }) : [];

/**
 * Gives what a lookup found its refs, where the person may change it: changeTargets is asked for the pages and rows that have none
 * yet, and for the database of each row, without whose columns no cell can be written. `database`: one that is wanted as a place for
 * new rows. A database whose columns the model wasn't told yet is written out in `columns`, as far as there is room for it: the
 * names of a database are texts of that place, and are noted as given.
 */
function refsFor(ctx: LookContext, ids: readonly string[], room: number, database?: string): { refs: ReadonlyMap<string, string>; columns: string } {
  const { targets, given } = ctx.state;
  const refs = targets.refs();
  if (!ctx.tools.length) return { refs, columns: "" };
  const asked = [...new Set([...(database ? [database] : []), ...ids])];
  const fresh = asked.filter((id) => !refs.has(id));
  if (fresh.length) {
    const found = changeTargets(ctx.app.db, {
      userId: ctx.userId,
      // A lookup finds what is there. Where something new can go, the spaces and the templates, is said at the start of an answer:
      // without the tools that need them none is looked for here, whoever asks.
      tools: ctx.tools.filter((tool) => tool !== "create_page" && tool !== "use_template"),
      guest: false,
      templates: false,
      locale: ctx.locale,
      request: "",
      current: ctx.open,
      pageIds: fresh,
      most: { pages: fresh.length, databases: database && fresh.includes(database) ? 1 : 0 },
    });
    const homes = new Set(found.flatMap((target) => (target.kind === "row" ? [target.databaseId] : [])));
    targets.add(found.filter((target) => fresh.includes(target.id) || (target.kind === "database" && homes.has(target.id))));
  }
  const named = asked.flatMap((id) => targets.of(refs.get(id) ?? "") ?? []);
  // A page or row is told of where its ref is shown, with what was found; a database only with its columns.
  targets.tell(named.filter((target) => target.kind === "row" || target.kind === "page"));
  const needed = new Set(named.flatMap((target) => (target.kind === "row" ? [target.databaseId] : target.kind === "database" ? [target.id] : [])));
  const described = describeTargets(targets.untold().filter((target) => target.kind === "database" && needed.has(target.id)), aiFence, ctx.tag, Math.max(0, room));
  targets.tell(described.listed);
  for (const target of described.listed) giveWords(given, ctx.places.names(target.id));
  return { refs, columns: described.text };
}

/**
 * Searches the person's pages and rows by words, and by meaning where the service does: passages of the pages that fit best, the
 * rows whose title or cells hold the words, and the titles of more pages that do, each under a number it can be read in full by.
 */
export async function find(ctx: LookContext, words: string): Promise<LookResult> {
  const { app, userId, state } = ctx;
  const { db } = app;
  if (!ctx.everything) return failed("refused", SAID.onlyOpen);
  const room = roomFor(ctx, "find");
  if (!room) return failed("limit", SAID.noRoom);
  const provider = ctx.provider();
  if (!provider?.retrieve) return failed("no_service", SAID.noSearch);
  const got = await provider.retrieve({ userId, query: words, source: "workspace", language: ctx.locale, signal: ctx.signal });
  ctx.signal.throwIfAborted();
  // From here on in one go: what the person may read is asked now, whatever the search knew.
  const may = reader(ctx);
  const noted = noting(ctx);
  const passages = (Array.isArray(got?.passages) ? got.passages : []).filter((p) => typeof p?.id === "string" && typeof p.text === "string" && may(p.id)).slice(0, PASSAGES);
  const matches = pagesFor(db, userId, wordsTyped(words), { body: true, most: FOUND * 2 }).filter((p) => may(p.id));
  const rowIds = matches.flatMap((p) => (p.kind === "row" ? [p.id] : [])).slice(0, FOUND);
  const homes = new Map<string, { id: string; title: string }>();
  for (const id of rowIds) {
    const home = databaseOfRow(db, id);
    if (home && !homes.has(home) && may(home)) homes.set(home, { id: home, title: titleOf(db, home) });
  }
  const rows = rowsFound(db, userId, [...homes.values()], rowIds.filter((id) => noted(id)), noted);
  const inPassages = new Set(passages.map((p) => p.id));
  const others = matches.filter((p) => p.kind === "page" && !inPassages.has(p.id)).slice(0, NAMED);
  if (!passages.length && !rows.length && !others.length) return failed("nothing", SAID.nothing);

  const { refs, columns } = refsFor(ctx, [...rows.map((row) => row.id), ...passages.map((p) => p.id)], Math.floor(room / 8));
  const pagesShown = new Map<number, NonNullable<AiLookShown["pages"]>[number]>();
  const numbered = (id: string, title: string): number => {
    const n = state.sources.number({ type: "page", id, title });
    if (!pagesShown.has(n)) pagesShown.set(n, { n, id, title: titleShown(title) });
    return n;
  };
  // The rows, and the columns they are changed by, are written first, for the passages to have the rest of the room: they come after them.
  const after: string[] = [];
  let listed = 0;
  if (rows.length) {
    const lines = rowLines(rows, refs, Math.floor(room / 4));
    listed = lines.listed;
    for (const row of rows.slice(0, listed)) giveWords(state.given, ctx.places.names(row.databaseId));
    if (listed) after.push(aiFence.block(ctx.tag, lines.text, { kind: "rows whose title or cells hold the words" }));
  }
  if (columns) after.push(columns);
  // A line for each page that is only named, kept free: their numbers follow those of the passages.
  let left = room - after.reduce((n, block) => n + block.length + 2, 0) - (others.length ? 200 + others.length * 140 : 0);
  const blocks: string[] = [];
  for (const passage of passages) {
    if (left < 500) break;
    noted(passage.id);
    const text = passageWithout(app, passage, noting(ctx, passage.id));
    // It can't be told whether a name that isn't the person's own is in it.
    if (text === null) state.given.outside = true;
    const title = String(passage.title ?? "");
    const block = aiFence.block(ctx.tag, cut(text ?? passage.text, left - 300), {
      n: numbered(passage.id, title),
      kind: "passage",
      title: titleGiven(title),
      ref: refs.get(passage.id) ?? null,
      in: typeof passage.in === "string" && passage.in ? titleGiven(passage.in) : null,
      updated: typeof passage.updated === "string" && passage.updated ? passage.updated : null,
    });
    blocks.push(block);
    left -= block.length + 2;
  }
  if (others.length) {
    const named = others.filter((p) => noted(p.id)).map((p) => {
      const title = titleOf(db, p.id);
      return `[${numbered(p.id, title)}] ${cut(title || "Untitled", 120)}`;
    });
    after.push(aiFence.block(ctx.tag, ["More pages hold these words. One can be read in full by its number:", ...named].join("\n"), { kind: "note" }));
  }
  const shown: AiLookShown = { pages: [...pagesShown.entries()].sort(([a], [b]) => a - b).map(([, page]) => page).slice(0, 10), ...(listed ? { rows: listed } : {}) };
  const text = fitted([...blocks, ...after], room);
  return text ? gave(text, shown) : failed("limit", SAID.noRoom);
}

/** What the model names the page by that is open, where that was left out of its material and so has no ref ({"read":"open"}). */
export const OPEN_PAGE = "open";
const isOpenPage = (ctx: LookContext, ref: string): boolean => !!ctx.open && ref.toLowerCase() === OPEN_PAGE;

/**
 * Reads one page or row in full, as it is at this moment: by the ref it has in this answer, or by the number of the source it was
 * given as, or the one that is open by that word (OPEN_PAGE). A database is read as its table. A page of the web is never read here: its number names an address, and the reader of
 * the web takes only the handles that the server made.
 */
export function read(ctx: LookContext, asked: { ref: string } | { n: number }): LookResult {
  const { app, userId, state } = ctx;
  const { db } = app;
  let id: string;
  if ("n" in asked) {
    const source = state.sources.of(asked.n);
    if (!source) return failed("unknown", SAID.noSuch);
    if (source.type === "web") return failed("refused", SAID.byHandle);
    if (source.type !== "page" || !source.id) return failed("refused", SAID.ofHelp);
    id = source.id;
  } else if (isOpenPage(ctx, asked.ref)) id = ctx.open!;
  else {
    const target = state.targets.of(asked.ref);
    if (!target || target.kind === "space" || target.kind === "template") return failed("unknown", SAID.noSuch);
    id = target.id;
  }
  const page = db.select({ kind: pages.kind, title: pages.title, description: pages.description, cells: pages.cellsText, parentId: pages.parentId, updatedAt: pages.updatedAt }).from(pages).where(eq(pages.id, id)).get();
  if (page?.kind === "database") return tableOf(ctx, id, null);
  if (!ctx.everything && id !== ctx.open) return failed("refused", SAID.onlyOpen);
  const may = reader(ctx);
  if (!page || !may(id)) return failed("refused", SAID.cantRead);
  const room = roomFor(ctx, "read");
  if (!room) return failed("limit", SAID.noRoom);

  const noted = noting(ctx, id);
  const readable = canReadSynced(db, userId);
  giveWords(state.given, ctx.places.page(id));
  // As it is now, with what is being typed. A block that it shares with other pages is the text of that block.
  const content = withoutNames(inlineSyncedBlocks(db, readContent(app.collab, db, id), (block) => readable(block) && noted(block)), noted);
  for (const one of peopleIn(db, id)) giveWords(state.given, ctx.places.mentioned(one, id));
  const body = toModelMarkdown(content);
  // The values of a row as they are now: `cells` holds words for the search, without dates, checkboxes and relations.
  const cells = readRowCells(db, userId, id, noted) ?? page.cells;
  const whole = [page.description, cells, body].filter(Boolean).join("\n\n");
  const { refs, columns } = refsFor(ctx, [id], Math.floor(room / 5));
  const home = page.kind === "row" && page.parentId && may(page.parentId) ? page.parentId : null;
  if (home) giveWords(state.given, ctx.places.names(home));
  const title = page.title || "Untitled";
  const n = state.sources.number({ type: "page", id, title });
  const left = room - columns.length - 400;
  const inPart = whole.length > left;
  const block = aiFence.block(ctx.tag, cut(whole, left) || "(empty)", {
    n,
    kind: page.kind === "row" ? "row" : "page",
    title: titleGiven(title),
    ref: refs.get(id) ?? null,
    in: home ? titleGiven(titleOf(db, home)) : null,
    updated: dayIn(page.updatedAt, ctx.zone),
    given: inPart ? "in part" : null,
  });
  const text = fitted([block, ...(columns ? [columns] : [])], room);
  return text ? gave(text, { pages: [{ n, id, title: titleShown(title), ...(inPart ? { inPart: true as const } : {}) }] }) : failed("limit", SAID.noRoom);
}

/** Whether these are the letters of a ref of a database, or of a number. */
const DATABASE_REF = /^d\d+$/i;
const NUMBER = /^\[?(\d{1,3})\]?$/;

/**
 * The database that a name means: by its ref, by its title among those in reach, whatever the case, the accents and the spaces
 * around it, or by the number it has as a source. Several when more than one has that title; null when none is meant.
 */
function databaseAsked(ctx: LookContext, name: string): string | DatabaseNames[] | null {
  const { db } = ctx.app;
  const said = name.trim();
  const reach = databasesInReach(ctx);
  const may = reader(ctx);
  const inReach = (id: string) => (ctx.everything ? getChain(db, id)[0]?.kind === "database" && may(id) : reach.some((d) => d.id === id));
  const target = DATABASE_REF.test(said) ? ctx.state.targets.of(said) : undefined;
  if (target?.kind === "database") return inReach(target.id) ? target.id : null;
  const titled = reach.filter((d) => fold(d.title) === fold(said));
  if (titled.length) return titled.length === 1 ? titled[0]!.id : titled;
  const source = NUMBER.test(said) ? ctx.state.sources.of(Number(NUMBER.exec(said)![1])) : undefined;
  return source?.type === "page" && source.id && inReach(source.id) ? source.id : null;
}

/**
 * The rows of some days in these databases, as lines with the refs of those that can be changed, and notes on what isn't listed: a
 * part isn't taken for all. Each row that is given is noted, and so is the name of each database that is named.
 */
function rowsOfDays(
  ctx: LookContext,
  databases: readonly { id: string; title: string }[],
  days: { from: string; to: string },
  room: number,
  unseen: readonly { id: string; title: string }[] = [],
): { text: string | null; listed: number } {
  const { db } = ctx.app;
  const { given } = ctx.state;
  const noted = noting(ctx);
  const near = rowsNear(db, ctx.userId, databases, { today: ctx.today, ...days, asked: true }, AI_QUICK_LIMITS.rowsRead, noted, noted);
  const { refs, columns } = refsFor(ctx, near.rows.map((row) => row.id), Math.floor(room / 5));
  const lines = rowLines(near.rows, refs, room - columns.length - 1_500);
  const listed = near.rows.slice(0, lines.listed);
  for (const row of listed) giveWords(given, ctx.places.names(row.databaseId));
  const rest = near.rest(new Set(listed.map((row) => row.id)));
  for (const d of rest.databases.slice(0, NOT_LISTED)) giveWords(given, ctx.places.names(d.id));
  const left = [...databases.filter((d) => near.left.includes(d.title)), ...unseen].slice(0, 10);
  for (const d of left) giveWords(given, ctx.places.names(d.id));
  const notes = [
    notListed(rest, days, { unfit: 0, refs: ctx.tools.length > 0, look: false }),
    left.length ? `Not looked at, as there are too many rows or databases: ${left.map((d) => cut(d.title, 60)).join(", ")}.` : null,
  ].flatMap((note) => note ?? []);
  const blocks = [
    aiFence.block(ctx.tag, listed.length ? lines.text : "(none)", { kind: "rows of the days asked for", from: days.from, to: days.to }),
    ...notes.map((note) => aiFence.block(ctx.tag, note, { kind: "note" })),
    ...(columns ? [columns] : []),
  ];
  return { text: fitted(blocks, room), listed: listed.length };
}

/** The table of one database, or its rows of some days. */
function tableOf(ctx: LookContext, id: string, days: { from: string; to: string } | null): LookResult {
  const { app, userId, state } = ctx;
  const { db } = app;
  if (!ctx.everything && !databasesInReach(ctx).some((d) => d.id === id)) return failed("refused", SAID.onlyOpen);
  if (!reader(ctx)(id)) return failed("refused", SAID.cantRead);
  const room = roomFor(ctx, "table");
  if (!room) return failed("limit", SAID.noRoom);
  const noted = noting(ctx);
  // Rows for refs, and the columns they are changed by, take their part of the room where the person may change something.
  const forRefs = ctx.tools.length ? Math.floor(room * 0.35) : 0;
  const table = days ? null : readDatabaseRows(db, userId, id, { room: room - forRefs - 300, now: ctx.now, today: ctx.today, within: ctx.open ?? undefined, only: noted, row: noted });
  const title = table?.title ?? titleOf(db, id);
  if (!days && !table) return failed("refused", SAID.cantRead);
  giveWords(state.given, ctx.places.names(id));
  const n = state.sources.number({ type: "page", id, title });
  if (!table) {
    const rows = rowsOfDays(ctx, [{ id, title }], days!, room);
    return rows.text ? gave(rows.text, { pages: [{ n, id, title: titleShown(title) }], rows: rows.listed }) : failed("limit", SAID.noRoom);
  }
  const { refs, columns } = refsFor(ctx, table.rows, Math.floor(forRefs / 3), id);
  const changed = table.rows.filter((row) => refs.has(row));
  // The table holds no ref: the rows that can be changed follow it as lines that do.
  const lines = changed.length ? rowLines(rowsFound(db, userId, [{ id, title }], changed, noted), refs, forRefs - columns.length - 200) : null;
  const inPart = !table.whole;
  const blocks = [
    aiFence.block(ctx.tag, table.text, { n, kind: "database", title: titleGiven(title), ref: refs.get(id) ?? null, given: inPart ? "in part" : null }),
    ...(columns ? [columns] : []),
    ...(lines?.listed ? [aiFence.block(ctx.tag, lines.text, { kind: "rows of this table that can be changed" })] : []),
  ];
  const text = fitted(blocks, room);
  return text ? gave(text, { pages: [{ n, id, title: titleShown(title), ...(inPart ? { inPart: true as const } : {}) }], rows: table.rows.length }) : failed("limit", SAID.noRoom);
}

/**
 * The counts and rows of one database, which the model names by its ref or by its title; with days, its rows of those days. When
 * more than one database has the title, they are named for the model to choose, each with where it is and under a number.
 */
export function table(ctx: LookContext, asked: { name: string; from?: string; to?: string }): LookResult {
  const { db } = ctx.app;
  const { given, sources } = ctx.state;
  const found = databaseAsked(ctx, asked.name);
  if (found === null) return failed("unknown", SAID.noDatabase);
  if (typeof found === "string") {
    const days = asked.from || asked.to ? daysOf(asked.from ?? asked.to, asked.to ?? asked.from) : null;
    return days || !(asked.from || asked.to) ? tableOf(ctx, found, days) : failed("unknown", SAID.noDays);
  }
  const noted = noting(ctx);
  const several = found.slice(0, 10).map((d) => {
    giveWords(given, ctx.places.names(d.id));
    const [, parent] = getChain(db, d.id);
    // Where it is tells them apart: the page it is under, or its space.
    const space = parent ? null : db.select({ id: pages.workspaceId }).from(pages).where(eq(pages.id, d.id)).get()?.id;
    if (space) giveWords(given, ctx.places.space(space));
    const where = parent ? (noted(parent.id) ? parent.title : "") : space ? (spacesNamed(db, ctx.userId, [space])[0]?.name ?? "") : "";
    return { n: sources.number({ type: "page", id: d.id, title: d.title }), id: d.id, title: d.title, where };
  });
  const lines = several.map((d) => `[${d.n}] ${cut(d.title || "Untitled", 120)}${d.where ? `, in ${cut(d.where, 120)}` : ""}`);
  return failed("unknown", `${SAID.several}\n${aiFence.block(ctx.tag, lines.join("\n"), { kind: "note" })}`, { pages: several.map(({ n, id, title }) => ({ n, id, title: titleShown(title) })) });
}

/** Days that a lookup may ask the rows of: two days of the calendar in their order, LOOK_DAYS at most. Null for anything else. */
function daysOf(first: unknown, last: unknown): { from: string; to: string } | null {
  const days = [first, last].flatMap((day) => (typeof day === "string" && isCalendarDay(day.slice(0, 10)) ? [day.slice(0, 10)] : [])).sort();
  const [from] = days;
  if (!from || days.length < 2) return null;
  const most = shiftDate(from, LOOK_DAYS - 1);
  return { from, to: days[1]! < most ? days[1]! : most };
}

/** The rows of some days in all the databases the person may read: what is on then, whatever is near today, with their own reminders of those days. */
export function days(ctx: LookContext, asked: { from: string; to: string }): LookResult {
  const { db } = ctx.app;
  if (!ctx.everything) return failed("refused", SAID.onlyOpen);
  const span = daysOf(asked.from, asked.to);
  if (!span) return failed("unknown", SAID.noDays);
  const room = roomFor(ctx, "days");
  if (!room) return failed("limit", SAID.noRoom);
  const all = readableDatabases(db, ctx.userId);
  // Those that the open page shows first, then the ones changed last.
  const onPage = ctx.open ? databasesOn(db, ctx.userId, [ctx.open]) : [];
  const inOrder = [...new Map([...onPage.flatMap((id) => all.find((d) => d.id === id) ?? []), ...all].map((d) => [d.id, { id: d.id, title: d.title }])).values()];
  const give = (words: Words) => {
    giveWords(ctx.state.given, words);
    return true;
  };
  const { text } = reminderLines(ctx.app, ctx.userId, { places: ctx.places, give, zone: ctx.zone, now: ctx.now, room: Math.floor(room / 5), days: span });
  // Said also when there are none: a model that isn't told goes on searching for them.
  const reminders = aiFence.block(ctx.tag, text || "(none)", { kind: "their open reminders of these days", from: span.from, to: span.to });
  const rows = rowsOfDays(ctx, inOrder.slice(0, DATABASES), span, room - reminders.length - 2, inOrder.slice(DATABASES));
  return rows.text ? gave(`${rows.text}\n\n${reminders}`, { rows: rows.listed }) : failed("limit", SAID.noRoom);
}

/** Sections of the app's help on some words, each under a number. They are the app's own text, and nobody else's words. */
export async function help(ctx: LookContext, words: string): Promise<LookResult> {
  const room = roomFor(ctx, "help");
  if (!room) return failed("limit", SAID.noRoom);
  const provider = ctx.provider();
  if (!provider?.retrieve) return failed("no_service", SAID.noHelp);
  const got = await provider.retrieve({ userId: ctx.userId, query: words, source: "help", language: ctx.locale, signal: ctx.signal });
  ctx.signal.throwIfAborted();
  const sections = (Array.isArray(got?.passages) ? got.passages : []).filter((p) => typeof p?.id === "string" && typeof p.text === "string" && p.text.trim());
  let left = room;
  const blocks: string[] = [];
  const shown: NonNullable<AiLookShown["pages"]> = [];
  for (const section of sections) {
    if (left < 500 || shown.length >= 10) break;
    const title = String(section.title ?? "");
    const n = ctx.state.sources.number({ type: "help", id: section.id, title });
    const block = aiFence.block(ctx.tag, cut(inPersonsLanguage(section.text, ctx.locale), left - 200), { n, kind: "help", title: titleGiven(title) });
    blocks.push(block);
    shown.push({ n, title: titleShown(title) });
    left -= block.length + 2;
  }
  return blocks.length ? gave(blocks.join("\n\n"), { pages: shown }) : failed(sections.length ? "limit" : "nothing", sections.length ? SAID.noRoom : SAID.nothingInHelp);
}

// --- The web -----------------------------------------------------------------------------------------------------------------------------

/** How many results a search is asked for, how many of them are kept, how many of those are read at once, and the characters kept of what the search says of one. */
const WEB = { asked: 10, kept: 5, read: 3, excerpt: 1_000 } as const;
/** What a model was given in an answer (`tag`: that of its fence), without what came from the web. */
export const withoutWeb = (text: string, tag: string): string =>
  text.replace(new RegExp(`<${tag}[^>]* kind="(?:${WEB_PAGE}|${EXCERPT}|more results of this search)[^>]*>\\n[\\s\\S]*?\\n</${tag}>`, "g"), "");
/** The longest address that an answer shows (AiLookShown). */
const ADDRESS_SHOWN = 500;
/** How a block names what the search said of a page that wasn't read, and a page that was. */
const EXCERPT = "excerpt of a search result, page not read";
const WEB_PAGE = "web page";
/** Why a page wasn't read, where asking for it again may help: the others are refused for good. */
const MAY_PASS: readonly string[] = ["timeout", "busy", "unreachable", "http_status"];
/** Why a page wasn't read, where its address leads to no page of the internet: it is no source of an answer, which might link to it. */
const NOWHERE: readonly string[] = ["private_address", "port_not_allowed", "bad_address"];
/** How a block says that a page is given in part. */
const IN_PART = "in part: its beginning";
/** The characters kept free for the tags around the list of a search's results and around the note after it. */
const LISTING = 360;

/** Why a page couldn't be read. `late`: nobody waited for it any longer; `started`: its site was asked for it by then. */
function failureOf(err: unknown, late: boolean, started: boolean): { error: string; status?: number } {
  if (!(err instanceof WebFetchError)) return { error: "unreachable" };
  if (err.code === "cancelled" && late) return { error: started ? "timeout" : "busy" };
  return { error: err.code, ...(err.status ? { status: err.status } : {}) };
}

/** Shares out a room among those that need so much of it: who needs less than an equal part leaves the rest to the others. */
function shared(needs: readonly number[], room: number): number[] {
  const parts: number[] = [];
  let left = room;
  const order = needs.map((_, i) => i).sort((a, b) => needs[a]! - needs[b]!);
  for (const [k, i] of order.entries()) left -= parts[i] = Math.min(needs[i]!, Math.floor(left / (needs.length - k)));
  return parts;
}

/**
 * Whether a lookup that gave nothing may be asked for once more in the same answer: it broke, or there was no time or room for it. What
 * was refused for good, or isn't there, stays so.
 */
export const mayWorkLater = ({ ok, code, shown }: Pick<LookResult, "ok" | "code" | "shown">): boolean =>
  !ok && (code === "limit" || (code === "failed" && !shown.pages?.some((page) => page.error && !MAY_PASS.includes(page.error))));

/** The searches of the web that each person caused in the last hour, by when: in memory, forgotten with a restart. */
const searchesMade = new WeakMap<Db, Map<string, number[]>>();
const HOUR = 3_600_000;
/** Counts one more search of a person, unless they have had as many in the last hour as one may: then it says no. */
function countSearch(db: Db, userId: string): boolean {
  let all = searchesMade.get(db);
  if (!all) searchesMade.set(db, (all = new Map()));
  const now = Date.now();
  const mine = (all.get(userId) ?? []).filter((at) => now - at < HOUR);
  const may = mine.length < AI_LOOK_LIMITS.searchesPerHour;
  if (may) mine.push(now);
  all.set(userId, mine);
  return may;
}

/** Rejects once the signal says stop. */
const stopped = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
const wait = (ms: number, signal: AbortSignal) => Promise.race([new Promise<void>((resolve) => setTimeout(resolve, ms)), stopped(signal)]);

/** Whether the person took their yes back since the answer began. When that can't be told, they did. */
function takenBack(web: LookContext["web"]): boolean {
  if (!web?.allowed || !web.still) return false;
  try {
    return web.still() !== true;
  } catch {
    return true;
  }
}

/**
 * Why the web is closed to this lookup, or null when it isn't: asked before every search and every page, by the settings and the
 * account as they are at that moment, and by the person's no, which may come while the answer is written.
 */
function webClosed(ctx: LookContext, kind: "web" | "page"): LookResult | null {
  const guard = webGuard(ctx.app.db, ctx.userId, ctx.provider());
  if (!guard.web) return failed("web_off", SAID.noWeb);
  if (ctx.web?.refused) return failed("refused", SAID.saidNo);
  if (kind === "web" && !guard.search) return failed("no_service", SAID.noWebSearch);
  return takenBack(ctx.web) ? failed("refused", SAID.saidNo) : null;
}
/**
 * Without the person's yes, nothing of the web is used. A caller that can ask them does so before it comes to this (webAsked): here
 * it is as if there were no web. Asked after it is clear that the lookup names something: what names nothing is told so.
 */
const notAllowed = (ctx: LookContext): LookResult | null => (ctx.web?.allowed === true ? null : failed("web_off", SAID.noWeb));

/**
 * What a reply wants of the web, for the person to be asked before any of it is done: the words of its searches as they would be
 * sent, with the service they go to, and the sites of the addresses of theirs that it would read. Null when none of it could be
 * done whatever they answer: the web is closed here, or the reply names nothing that there is, or only what is refused anyway.
 */
export function webAsked(ctx: Pick<LookContext, "app" | "userId" | "state" | "provider">, asked: readonly QuickLookup[]): Pick<AiWebConsent, "host" | "queries" | "pages"> | null {
  const guard = webGuard(ctx.app.db, ctx.userId, ctx.provider());
  if (!guard.web) return null;
  const queries = guard.search ? asked.flatMap((one) => (one.kind === "web" ? searchQuery(one.words) || [] : [])) : [];
  const rules = hostRules(ctx.app.db);
  const pages = asked.flatMap((one) => {
    const known = one.kind === "page" ? ctx.state.web.handles.get(one.handle) : undefined;
    return known && !pageFetcher(ctx.app).refuses(known.url, rules) ? [hostOf(known.url)] : [];
  });
  return queries.length || pages.length ? { host: guard.searchHost, queries: [...new Set(queries)], pages: [...new Set(pages)] } : null;
}

/** The domains that the administrators allow and refuse, as they are now. */
function hostRules(db: Db): WebHostRules {
  const { aiWebAllow, aiWebDeny } = getInstanceSettings(db);
  return { allow: aiWebAllow, deny: aiWebDeny };
}

/** An address as an answer shows it: one that is too long for that is left out. */
const addressShown = (url: string): { url?: string } => (url.length <= ADDRESS_SHOWN ? { url } : {});
const hostOf = (url: string): string => new URL(url).host;
/** The longest that one page which is asked for by itself is waited for, its turn included, where the time of the lookups sets no end before. */
const PAGE_MS = 60_000;

/**
 * Asks the search service, once more when it refuses for a moment. Null when it didn't work. A stop goes on to whoever waits.
 */
async function searched(ctx: LookContext, provider: AiProvider, query: string): Promise<{ url?: unknown; title?: unknown; snippet?: unknown }[] | null> {
  for (let tries = 0; ; tries++) {
    try {
      ctx.signal.throwIfAborted();
      const found = await provider.search!({ userId: ctx.userId, query, max: WEB.asked, language: ctx.locale, signal: ctx.signal });
      ctx.signal.throwIfAborted();
      return Array.isArray(found?.results) ? found.results.filter((one) => !!one && typeof one === "object") : [];
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      const refusal = providerErrorOf(err);
      if (tries === 0 && refusal && AI_PASSING_ERRORS.includes(refusal.kind) && refusal.retryAfterMs <= 10_000) {
        await wait(refusal.retryAfterMs || 1_500, ctx.signal);
        continue;
      }
      // Without the words: they are the person's.
      ctx.app.log.warn({ err }, "The assistant couldn't search the web");
      return null;
    }
  }
}

/**
 * Searches the web and reads the best pages it finds, at the same time and within a few seconds. The words go to the search service
 * as one line of 120 characters at most. Of the results, those are kept that the administrators' lists allow, each page once; the
 * first ones are read, and what the search said of a page stands for each that isn't given, as far as there is room. Those that
 * weren't read are listed by handles, with their titles and sites, for the model to ask for one more. A search and each page it
 * asks a site for count against the bounds of the answer, and a search against those of the person.
 */
export async function web(ctx: LookContext, words: string): Promise<LookResult> {
  const { app, state } = ctx;
  const { db } = app;
  const known = state.web;
  const query = searchQuery(words);
  const refusal = webClosed(ctx, "web") ?? (query ? notAllowed(ctx) : failed("unknown", SAID.noWords));
  if (refusal) return refusal;
  const room = Math.floor(ctx.room);
  if (room < LEAST_ROOM) return failed("limit", SAID.noRoom);
  const provider = ctx.provider();
  if (!provider?.search) return failed("no_service", SAID.noWebSearch);

  // One search after the other: this one waits for the one before it, and frees the way when it is over.
  const before = known.searching;
  let free!: () => void;
  known.searching = new Promise<void>((resolve) => (free = resolve));
  let results: Awaited<ReturnType<typeof searched>>;
  try {
    await Promise.race([before, stopped(ctx.signal)]);
    // It may have waited for a while: whether the web may be used is asked again before the words are sent.
    const meanwhile = webClosed(ctx, "web");
    if (meanwhile) return meanwhile;
    // Counted once it is its turn, with the searches before it: and before it is sent, as it costs whatever comes back.
    if (known.searches >= AI_LOOK_LIMITS.searches) return failed("limit", SAID.searchesUsed);
    if (!countSearch(db, ctx.userId)) return failed("limit", SAID.searchesOfHour);
    known.searches++;
    results = await searched(ctx, provider, query);
  } finally {
    free();
  }
  if (!results) return failed("failed", SAID.searchFailed);

  // The search took its time: whether the web may be used is asked again before any page is read, with the lists as they are now.
  const since = webClosed(ctx, "web") ?? notAllowed(ctx);
  if (since) return since;
  const rules = hostRules(db);
  type Found = { url: string; key: string; title: string; excerpt: string };
  const found: Found[] = [];
  for (const result of results) {
    const url = typeof result.url === "string" ? webAddress(result.url) : null;
    const key = url && linkKey(url.href);
    // The same page under another spelling of its address (www., a last slash, where the visitor came from) is one result.
    if (!url || !key || !webHostAllowed(rules, url) || found.some((one) => one.key === key)) continue;
    const title = typeof result.title === "string" ? webLine(result.title) : "";
    const excerpt = typeof result.snippet === "string" ? cut(webLine(result.snippet), WEB.excerpt) : "";
    found.push({ url: url.href, key, title: titleShown(title || url.hostname), excerpt });
    if (found.length >= WEB.kept) break;
  }
  if (!found.length) return failed("nothing", SAID.nothingOnWeb);

  const fetcher = pageFetcher(app);
  /** The handle that a page has from an earlier search of this answer. */
  const had = (one: Found): WebHandle | undefined => [...known.handles.values()].find((handle) => linkKey(handle.url) === one.key);
  const lineOf = (handle: string, one: Pick<Found, "title" | "url">) => `${handle} "${cut(one.title, room < 3_000 ? 60 : 120).replace(/"/g, "'")}" ${hostOf(one.url).slice(0, 80)}`.trim();
  // A line for each result that may only be listed is kept free, with the tags around them. The texts have what is left.
  const forTexts = Math.max(0, room - LISTING - found.reduce((n, one) => n + (had(one)?.read ? 0 : lineOf("w999", one).length + 1), 0));
  /** Why a result isn't asked for at all: a file (a PDF, a picture) is known by its name, and some addresses are refused as they stand. */
  const unasked = new Map(found.map((one) => [one, webFile(new URL(one.url)) ? "unsupported_type" : fetcher.refuses(one.url, rules)]));
  // The first ones that are pages are read: as many as there is room and time for, and as the answer may still read. One that was
  // read for this answer isn't read again.
  const ms = Math.min(timeLeft(ctx), AI_LOOK_LIMITS.webMs * 2);
  const most = ms > 0 ? Math.min(WEB.read, AI_LOOK_LIMITS.webPages - known.pages, Math.floor(forTexts / LEAST_ROOM)) : 0;
  const reading = found.filter((one) => !had(one)?.read && !unasked.get(one)).slice(0, Math.max(0, most));
  known.pages += reading.length;
  // Each page has its time from when it is its turn: the pages of another search, or of somebody else's, may be read before it.
  const time = AbortSignal.timeout(Math.max(1, ms));
  const signal = AbortSignal.any([ctx.signal, time]);
  type Read = { url: string; title: string; text: string; cut: boolean } | { error: string; status?: number };
  const pagesRead = new Map<Found, Read>();
  let begun = 0;
  await Promise.all(
    reading.map(async (one) => {
      let started = false;
      try {
        const page = await fetcher.fetch(one.url, { rules, signal, language: ctx.locale, chat: true, timeMs: AI_LOOK_LIMITS.webMs, started: () => ((started = true), begun++) });
        // A page that is empty without its scripts gives less than the search does: it counts as one without text.
        pagesRead.set(one, page.text.trim() && !thinPage(page.text, one.excerpt) ? { url: page.url, title: page.title, text: page.text, cut: page.truncated } : { error: "unreadable" });
      } catch (err) {
        pagesRead.set(one, failureOf(err, time.aborted, started));
      }
    }),
  );
  // Only what a site was asked for counts.
  known.pages -= reading.length - begun;
  ctx.signal.throwIfAborted();

  // From here on in one go: the handles, the sources and what is given are noted together, or not at all.
  const again: number[] = [];
  /** What each result gives, as far as there is room: the text of its page, else what the search said of it. */
  const giving: { one: Found; handle: WebHandle; text: string; page?: { url: string; title: string; cut: boolean }; frame: number }[] = [];
  const failures = new Map<Found, { error: string; status?: number }>();
  const handles = new Map<Found, WebHandle>();
  for (const one of found) {
    let handle = had(one);
    if (!handle) {
      handle = { handle: `w${[...known.handles.keys()].filter((name) => name.startsWith("w")).length + 1}`, url: one.url, title: one.title, excerpt: one.excerpt };
      known.handles.set(handle.handle, handle);
    }
    handles.set(one, handle);
    // Given before, for this answer: the model has it under its number.
    if (handle.read) {
      if (handle.n) again.push(handle.n);
      continue;
    }
    const got = pagesRead.get(one);
    const why = unasked.get(one);
    const failure = got && "error" in got ? got : why ? { error: why } : null;
    if (failure) failures.set(one, failure);
    /** The characters of a block beside its text. */
    const frame = (kind: string, title: string, url: string) => aiFence.block(ctx.tag, "", { n: 99, kind, title: titleGiven(title), url, given: IN_PART }).length + 2;
    if (got && "text" in got) {
      const title = titleShown(webLine(got.title) || one.title);
      giving.push({ one, handle, text: got.cut ? `${got.text} […]` : got.text, page: { url: got.url, title, cut: got.cut }, frame: frame(WEB_PAGE, title, got.url) });
    } else if (one.excerpt && !handle.n && !(failure && NOWHERE.includes(failure.error))) giving.push({ one, handle, text: one.excerpt, frame: frame(EXCERPT, one.title, one.url) });
  }
  // The first ones, when there isn't room for a part of each that would say anything.
  const given = giving.slice(0, Math.floor(forTexts / 400));
  const shares = shared(given.map(({ text, page, frame }) => frame + (page ? Math.min(text.length, AI_LOOK_LIMITS.chars.webPage) : text.length)), forTexts);
  const blocks: string[] = [];
  const pagesShown: NonNullable<AiLookShown["pages"]> = [];
  const numbers = new Set<number>();
  for (const [one, handle] of handles) {
    const at = given.findIndex((giving) => giving.one === one);
    const { text = "", page, frame = 0 } = given[at] ?? {};
    const space = at < 0 ? 0 : shares[at]! - frame;
    if (space >= Math.min(text.length, 80) && page) {
      const n = state.sources.number({ type: "web", url: page.url, title: page.title }, one.url);
      Object.assign(handle, { n, read: true });
      const inPart = page.cut || text.length > space;
      pagesShown.push({ n, ...addressShown(one.url), title: page.title, ...(inPart ? { inPart: true as const } : {}) });
      // Two results that lead to one page: it is given once.
      if (!numbers.has(n)) blocks.push(aiFence.block(ctx.tag, cut(text, space), { n, kind: WEB_PAGE, title: titleGiven(page.title), url: page.url, given: inPart ? IN_PART : null }));
      numbers.add(n);
      continue;
    }
    if (at >= 0 && !page && space >= Math.min(text.length, 80)) {
      const n = state.sources.number({ type: "web", url: one.url, title: one.title });
      handle.n = n;
      if (!numbers.has(n)) blocks.push(aiFence.block(ctx.tag, cut(text, space), { n, kind: EXCERPT, title: titleGiven(one.title), url: one.url }));
      numbers.add(n);
    }
    const failure = failures.get(one);
    // An address that is refused for where it leads is shown to nobody as something to open.
    if (failure) pagesShown.push({ ...(handle.n ? { n: handle.n } : {}), ...(NOWHERE.includes(failure.error) ? {} : addressShown(one.url)), title: one.title, ...failure });
  }
  // Asked for by its handle, a page may be read yet: unless it is refused for good, or the answer may read no more pages. Then only
  // the names are left of what gave nothing.
  const more = known.pages < AI_LOOK_LIMITS.webPages;
  const listed = [...handles].filter(([one, handle]) => {
    const failure = failures.get(one);
    return !handle.read && (!failure || MAY_PASS.includes(failure.error)) && (more || !handle.n);
  });
  if (listed.length) {
    const lines = listed.map(([one, handle]) => lineOf(more ? handle.handle : "", one));
    blocks.push(aiFence.block(ctx.tag, lines.join("\n"), { kind: more ? "more results of this search, not read: one can be read by its handle" : "more results of this search: no more pages can be read for this answer" }));
  }
  if (again.length) blocks.push(aiFence.block(ctx.tag, `This search also found what you were given before, under ${again.length > 1 ? "the numbers" : "the number"} ${again.join(", ")}.`, { kind: "note" }));
  const shown: AiLookShown = {
    results: found.filter((one) => one.url.length <= ADDRESS_SHOWN && !NOWHERE.includes(failures.get(one)?.error ?? "")).map(({ url, title }) => ({ url, title })),
    ...(pagesShown.length ? { pages: pagesShown.slice(0, 10) } : {}),
  };
  const text = fitted(blocks, Math.max(room, LEAST_ROOM));
  if (!text) return failed("failed", SAID.pagesNotRead, shown);
  // Whatever it is: titles, texts and what a search says of them are written by anybody.
  state.given.outside = true;
  known.given = true;
  return gave(text, shown);
}

/**
 * Reads one page of the web, which the model names by its handle: a result of a search of this answer, or an address in the
 * person's own question. Nothing else is a handle, so whatever else a model writes here reaches nothing. An address of the
 * person's is read without a search service. The page counts against the pages an answer may read.
 */
export async function page(ctx: LookContext, handle: string): Promise<LookResult> {
  const { app, state } = ctx;
  const known = state.web;
  const one = known.handles.get(handle.trim().toLowerCase());
  // Only what the server gave a handle is read: anything else in its place names nothing.
  const closed = webClosed(ctx, "page");
  if (closed || !one) return closed ?? failed("unknown", SAID.noHandle);
  // Read before, for this answer: the model has it under its number.
  if (one.read && one.n) return gave(aiFence.block(ctx.tag, `You were given this page before, under the number ${one.n}.`, { kind: "note" }), { pages: [{ n: one.n, ...addressShown(one.url), title: one.title }] });
  /** Not read: with what the search said of it in its place, where that wasn't given yet. */
  const notRead = (failure: { error: string; status?: number }): LookResult => {
    if (NOWHERE.includes(failure.error)) return failed("failed", SAID.pageNotRead, { pages: [{ ...(one.handle.startsWith("u") ? addressShown(one.url) : {}), title: one.title, ...failure }] });
    if (!one.excerpt || one.n) return failed("failed", SAID.pageNotRead, { pages: [{ ...(one.n ? { n: one.n } : {}), ...addressShown(one.url), title: one.title, ...failure }] });
    const n = state.sources.number({ type: "web", url: one.url, title: one.title });
    one.n = n;
    state.given.outside = true;
    known.given = true;
    const block = aiFence.block(ctx.tag, one.excerpt, { n, kind: EXCERPT, title: titleGiven(one.title), url: one.url });
    return failed("failed", `${SAID.pageNotReadBut}\n${block}`, { pages: [{ n, ...addressShown(one.url), title: one.title, ...failure }] });
  };
  // An address that is refused whatever anybody says of the web: nobody is asked about it, and no site is.
  const fetcher = pageFetcher(app);
  const rules = hostRules(app.db);
  const refused = fetcher.refuses(one.url, rules);
  if (refused) return notRead({ error: refused });
  const unasked = notAllowed(ctx);
  if (unasked) return unasked;
  const room = roomFor(ctx, "page");
  if (!room) return failed("limit", SAID.noRoom);
  // A file that a search found (a PDF, a picture) is known by its name. An address the person gave is asked for whatever its name:
  // what answers there says what it is.
  if (one.handle.startsWith("w") && webFile(new URL(one.url))) return notRead({ error: "unsupported_type" });
  if (known.pages >= AI_LOOK_LIMITS.webPages) return failed("limit", SAID.pagesUsed);
  known.pages++;
  const time = AbortSignal.timeout(Math.max(1, Math.min(timeLeft(ctx), PAGE_MS)));
  let started = false;
  let got: WebPage;
  try {
    got = await fetcher.fetch(one.url, { rules, signal: AbortSignal.any([ctx.signal, time]), language: ctx.locale, chat: true, started: () => (started = true) });
  } catch (err) {
    if (ctx.signal.aborted) throw err;
    return notRead(failureOf(err, time.aborted, started));
  } finally {
    // Only what a site was asked for counts.
    if (!started) known.pages--;
  }
  ctx.signal.throwIfAborted();
  // Of an address the person gave, no search says more: what is there is what they asked for.
  if (!got.text.trim() || thinPage(got.text, one.excerpt)) return notRead({ error: "unreadable" });
  // From here on in one go.
  const title = titleShown(webLine(got.title) || one.title);
  const n = state.sources.number({ type: "web", url: got.url, title }, one.url);
  Object.assign(one, { n, read: true });
  state.given.outside = true;
  known.given = true;
  const most = room - 400;
  const inPart = got.truncated || got.text.length > most;
  const block = aiFence.block(ctx.tag, cut(got.truncated ? `${got.text} […]` : got.text, most), { n, kind: WEB_PAGE, title: titleGiven(title), url: got.url, given: inPart ? IN_PART : null });
  return gave(block, { pages: [{ n, ...addressShown(one.url), title, ...(inPart ? { inPart: true as const } : {}) }] });
}

/**
 * Looks one thing up for an answer. It never fails the answer: a lookup that throws gives nothing, and says so. Only when the answer
 * was stopped does the stop go on to whoever waits for it.
 */
export async function lookUp(ctx: LookContext, asked: QuickLookup): Promise<LookResult> {
  try {
    ctx.signal.throwIfAborted();
    switch (asked.kind) {
      case "find":
        return await find(ctx, asked.words);
      case "read":
        return read(ctx, asked);
      case "table":
        return table(ctx, asked);
      case "days":
        return days(ctx, asked);
      case "help":
        return await help(ctx, asked.words);
      case "web":
        return await web(ctx, asked.words);
      case "page":
        return await page(ctx, asked.handle);
      default:
        return failed("unknown", SAID.noLookup);
    }
  } catch (err) {
    if (ctx.signal.aborted) throw err;
    ctx.app.log.warn({ err, kind: asked.kind }, "A lookup of the assistant failed");
    return failed("failed", SAID.failed);
  }
}

/**
 * What an answer shows of a lookup while it runs: the words, the title of what is read, or the days ("2027-07-01 – 2027-07-31"), in
 * 200 characters at most. A title is given only of what the person may read now. Of a search of the web, the words are those that
 * are sent to the search service.
 */
export function lookLabel(ctx: LookContext, asked: QuickLookup): string {
  const { db } = ctx.app;
  const { sources, targets } = ctx.state;
  const titled = (id: string | undefined, instead: string) => (id && reader(ctx)(id) ? titleOf(db, id) || instead : instead);
  const label = ((): string => {
    switch (asked.kind) {
      case "find":
      case "help":
        return asked.words;
      case "web":
        // As they are sent: every search is shown.
        return searchQuery(asked.words) || asked.words;
      case "days":
        return asked.from === asked.to ? asked.from : `${asked.from} – ${asked.to}`;
      case "read": {
        if (!("n" in asked)) return titled(isOpenPage(ctx, asked.ref) ? ctx.open! : targets.of(asked.ref)?.id, asked.ref);
        const source = sources.of(asked.n);
        return source?.type === "page" ? titled(source.id, `[${asked.n}]`) : (source?.title ?? `[${asked.n}]`);
      }
      case "table": {
        const found = databaseAsked(ctx, asked.name);
        return typeof found === "string" ? titleOf(db, found) || asked.name : asked.name;
      }
      case "page": {
        // The site, as far as the handle names one: the address itself is never the model's.
        const known = ctx.state.web.handles.get(asked.handle);
        return known ? hostOf(known.url) : asked.handle;
      }
      default:
        return "";
    }
  })();
  return label.replace(/\s+/g, " ").trim().slice(0, 200);
}

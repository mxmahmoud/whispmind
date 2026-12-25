/**
 * Whether two entries that a routine found, or one it found and one that is in the database, are the same thing under another name or
 * from another page, the same thing on another day, or two things. A rule and no question to a model: it gives the same answer each
 * time, costs nothing, and can be explained. It goes by the words of the titles first, then by the days, the place and the link.
 */

/** Small letters without accents, also those that don't come apart: "Straße" and "Strasse". */
const plain = (text: string) =>
  text
    .replace(/ß/g, "ss")
    .replace(/æ/gi, "ae")
    .replace(/œ/gi, "oe")
    .replace(/ø/gi, "o")
    .replace(/ł/gi, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const setOf = (...lists: string[]) => new Set(lists.join(" ").split(" "));
/** Words that say nothing of what a thing is, in the five languages. */
const FILLER = setOf(
  "a an the of at in on for to with and or by from this your our",
  "der die das den dem des ein eine einer eines einem einen und oder im am auf bei mit fur von vom zu zum zur aus",
  "le la les un une du de d l et ou au aux en dans sur pour avec par chez",
  "el los las una unos unas y o del al con para por",
  "il lo gli i uno e ed di della dello dei delle degli da dal nel nella alla ai per su",
  "live ticket tickets event veranstaltung evenement evento",
);
const DAYS = setOf(
  "monday tuesday wednesday thursday friday saturday sunday",
  "montag dienstag mittwoch donnerstag freitag samstag sonnabend sonntag",
  "lundi mardi mercredi jeudi vendredi samedi dimanche",
  "lunes martes miercoles jueves viernes sabado domingo",
  "lunedi martedi mercoledi giovedi venerdi sabato domenica",
);
const MONTHS = setOf(
  "january february march april may june july august september october november december",
  "januar februar marz mai juni juli oktober dezember",
  "janvier fevrier mars avril juin juillet aout septembre octobre novembre decembre",
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
  "gennaio febbraio aprile maggio giugno luglio settembre ottobre dicembre",
);
const MONTH = [...MONTHS].join("|");
const DATED = new RegExp(`\\b\\d{1,2}(?:\\.|st|nd|rd|th|er)?\\s+(?:${MONTH})\\b|\\b(?:${MONTH})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, "g");

/** The longest text looked at, and its words. */
const MOST_TEXT = 300;
const MOST_WORDS = 30;

/** The words that say what a thing is: without fillers, days, months, dates, times and years; all of them when nothing else is left. */
export function titleWords(text: string): string[] {
  const all = plain(text.slice(0, MOST_TEXT));
  const wordsOf = (from: string) => from.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const bare = all
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[./]\d{1,2}[./](?:\d{2,4})?(?!\d)/g, " ")
    .replace(/\b\d{1,2}[:.]\d{2}\s*(?:uhr|h|am|pm)?\b/g, " ")
    .replace(/\b\d{1,2}\s*(?:uhr|h|am|pm)\b/g, " ")
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(DATED, " ");
  const kept = wordsOf(bare).filter((w) => !FILLER.has(w) && !DAYS.has(w) && !MONTHS.has(w));
  return [...new Set(kept.length ? kept : wordsOf(all))].slice(0, MOST_WORDS);
}

/** What is compared of an entry. Days are "2027-03-05", with a time or without. */
export interface Thing {
  title: string;
  start?: string | null;
  end?: string | null;
  place?: string | null;
  /** The addresses of its url columns, as linkKey (ai-links.ts) writes them. */
  links?: readonly string[];
}

/** The same, with its words worked out once: there may be thousands to compare with. */
export interface Compared extends Thing {
  words: readonly string[];
  /** The words of its title that hold a number, as one text. */
  numbers: string;
  at: readonly string[];
  from: string | null;
  to: string | null;
}

const dayOf = (at: string | null | undefined) => at?.slice(0, 10) || null;

export function compared(thing: Thing): Compared {
  const words = titleWords(thing.title);
  const from = dayOf(thing.start);
  return {
    ...thing,
    words,
    numbers: words.filter((w) => /\d/.test(w)).sort().join(),
    at: thing.place ? titleWords(thing.place).filter((w) => !/\d/.test(w)) : [],
    from,
    to: dayOf(thing.end) ?? from,
  };
}

/** Whether two words are one: from five letters on also with one letter that differs, or one that goes on with up to two more. */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 5 || long.length - short.length > 2 || /\d/.test(a) || /\d/.test(b)) return false;
  if (long.startsWith(short)) return true;
  if (long.length - short.length > 1) return false;
  let start = 0;
  while (start < short.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < short.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return long.length - start - end <= 1;
}
const holds = (words: readonly string[], word: string) => words.some((w) => near(w, word));

/**
 * How alike two titles are. 3: the same words; 2: all words of the shorter one, two at least, are in the longer one, or three quarters
 * are shared; 1: half of them, or the one word of the shorter (`within`); 0: fewer.
 */
function alike(a: Compared, b: Compared): { level: 0 | 1 | 2 | 3; shared: number; within?: true } {
  if (!a.words.length || !b.words.length || (a.numbers && b.numbers && a.numbers !== b.numbers)) return { level: 0, shared: 0 };
  // What a title says of the place is said there already, as long as two other words are left.
  const own = ({ words }: Compared) => {
    if (!a.at.length && !b.at.length) return words;
    const rest = words.filter((w) => !holds(a.at, w) && !holds(b.at, w));
    return rest.length >= 2 ? rest : words;
  };
  const [A, B] = [own(a), own(b)];
  // "Sommer Fest" and "Sommerfest".
  if (A.join("") === B.join("")) return { level: 3, shared: Math.min(A.length, B.length) };
  const [short, long] = A.length <= B.length ? [A, [...B]] : [B, [...A]];
  let shared = 0;
  for (const word of short) {
    const i = long.findIndex((w) => near(w, word));
    if (i < 0) continue;
    shared++;
    long.splice(i, 1);
  }
  const inAll = shared / (A.length + B.length - shared);
  if (inAll === 1) return { level: 3, shared };
  // Each has a word of its own ("beginners", "seniors"): that is mostly what tells two things apart, so nearly all others must fit.
  if ((shared === short.length && shared >= 2) || inAll >= 0.75) return { level: 2, shared };
  if (shared === short.length && shared) return { level: 1, shared, within: true };
  return { level: shared * 2 >= short.length && shared ? 1 : 0, shared };
}

function places(a: Compared, b: Compared): "agree" | "unsure" | "conflict" | "unknown" {
  if (!a.at.length || !b.at.length) return "unknown";
  const [short, long] = a.at.length <= b.at.length ? [a.at, b.at] : [b.at, a.at];
  const share = short.filter((w) => holds(long, w)).length / short.length;
  return share > 0.5 ? "agree" : share > 0 ? "unsure" : "conflict";
}

const days = (a: Compared, b: Compared): "same" | "other" | "unknown" =>
  !a.from || !b.from ? "unknown" : a.from <= b.to! && b.from <= a.to! ? "same" : "other";

/** What two entries are to each other. "showing": the same thing on another day. */
export type Verdict = "same" | "showing" | "no";

/** `lists`: the links that lead to pages which name several things (listPages). */
export function verdict(a: Compared, b: Compared, lists: ReadonlySet<string> = new Set()): Verdict {
  const day = days(a, b);
  const link = !!a.links?.some((one) => b.links?.includes(one) && !lists.has(one));
  const title = alike(a, b);
  // The page of one thing: its title may have been worded anew.
  if (link) return day !== "other" ? "same" : title.level >= 1 ? "showing" : "no";
  if (!title.level) return "no";
  const place = places(a, b);
  // One page names the hall, the other the town: only a title of three words or more says that it is the same all the same.
  if ((place === "conflict" || place === "unsure") && !(title.level === 3 && title.shared >= 3 && day !== "other")) return "no";
  if (title.level >= 2) {
    if (day === "other") return "showing";
    if (day === "same") return "same";
    return title.level === 3 || place === "agree" || title.shared >= 3 ? "same" : "no";
  }
  return title.within && day === "same" && place === "agree" ? "same" : "no";
}

/**
 * The links that don't say which thing an entry is: two of these entries name one with titles that aren't alike, as those from a page
 * "What's on" do, or it is the address of a whole site. Entries without a title say nothing of it.
 */
export function listPages(...groups: (readonly Compared[])[]): Set<string> {
  const lists = new Set<string>();
  for (const group of groups) {
    const named = new Map<string, Compared[]>();
    for (const one of group) {
      for (const link of one.links ?? []) {
        if (lists.has(link)) continue;
        if (!/[/?]/.test(link)) {
          lists.add(link);
          continue;
        }
        const others = named.get(link);
        if (!others) named.set(link, [one]);
        else if (one.words.length && others.some((other) => other.words.length && alike(one, other).level <= 1)) lists.add(link);
        else others.push(one);
      }
    }
  }
  return lists;
}

// --- What becomes of doubles --------------------------------------------------------------------------------------------------

/** A date as a cell holds it. */
export interface Span {
  start: string;
  end: string | null;
}

/** Something found, with whatever it came with. */
export interface Found<T> {
  item: T;
  thing: Compared;
}

export interface Settled<T> {
  /** What is to be added, in the order it was found: for each, all that was found of it, the first one first, and its days. */
  kept: { items: T[]; span: Span | null }[];
  /** What isn't: it is there already, or the same thing takes place on other days too (`days`). */
  doubles: { title: string; days?: string[] }[];
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const spanOf = ({ start, end }: Compared): Span | null => (start ? { start, end: end ?? null } : null);
const last = (span: Span) => (span.end ?? span.start).slice(0, 10);

/** Two spans as one when their days overlap or follow one another; null when there is a day between them. */
function joined(a: Span, b: Span): Span | null {
  const [from, to] = [a.start.slice(0, 10), last(a)];
  const [start, end] = [b.start.slice(0, 10), last(b)];
  if (start > nextDay(to) || from > nextDay(end)) return null;
  if (from === to && start === end && from === start) {
    // One day: with the time that one of them knows.
    const begin = a.start.length > 10 || b.start.length === 10 ? a.start : b.start;
    const until = [a.end, b.end].find((one) => one && one >= begin) ?? null;
    return { start: begin, end: until };
  }
  if (from <= start && to >= end) return a;
  if (start <= from && end >= to) return b;
  return { start: from < start ? from : start, end: to > end ? to : end };
}

/**
 * Settles what was found: the same thing found twice becomes one, on days that follow one another from the first to the last, on separate
 * days on the next one that isn't over; and what is there already (`known`) is left out, unless that is over and this isn't, as next
 * year's festival. `dated`: the days are known to be those on which things take place. Otherwise a date of today may only be the day of the
 * search, and doesn't bring back something that is over.
 */
export function settle<T>(found: readonly Found<T>[], known: readonly Compared[], { today, dated = false }: { today: string; dated?: boolean }): Settled<T> {
  const lists = listPages(
    found.map((one) => one.thing),
    known,
  );
  const groups: Found<T>[][] = [];
  for (const one of found) {
    const group = groups.find((members) => members.some((member) => verdict(member.thing, one.thing, lists) !== "no"));
    if (group) group.push(one);
    else groups.push([one]);
  }

  const out: Settled<T> = { kept: [], doubles: [] };
  for (const group of groups) {
    const title = group.find((one) => one.thing.title)?.thing.title ?? "";
    let spans: Span[] = [];
    for (const { thing } of group) {
      let span = spanOf(thing);
      if (!span) continue;
      // Joined with one, it may reach another.
      for (let again = true; again; ) {
        again = false;
        for (const other of spans) {
          const both: Span | null = joined(other, span);
          if (!both) continue;
          spans = spans.filter((one) => one !== other);
          span = both;
          again = true;
          break;
        }
      }
      spans.push(span);
    }
    spans.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
    const ahead = spans.filter((span) => last(span) >= today);
    const there = known.filter((one) => group.some((member) => verdict(member.thing, one, lists) !== "no"));
    const isOver = (one: Compared) => !!one.to && one.to < today;
    const back = ahead.filter((span) => dated || span.start.slice(0, 10) > today);
    if (there.length && !(there.every(isOver) && back.length)) {
      // The days on which it isn't there.
      const others = ahead.filter((span) => !there.some((one) => one.from && one.from <= last(span) && span.start.slice(0, 10) <= one.to!));
      const said = others.length && there.some((one) => one.from) ? others.map((span) => span.start.slice(0, 10)) : [];
      out.doubles.push({ title, ...(said.length ? { days: said } : {}) });
      continue;
    }
    const span = (there.length ? back : ahead)[0] ?? spans.at(-1) ?? null;
    out.kept.push({ items: group.map((one) => one.item), span });
    const others = ahead.filter((one) => one !== span);
    if (others.length) out.doubles.push({ title, days: others.map((one) => one.start.slice(0, 10)) });
  }
  return out;
}

/**
 * Whether two entries that a routine found, or one it found and one that is in the database, are the same thing under another name or
 * from another page, the same thing on another day, or two things. A rule and no question to a model: it gives the same answer each
 * time, costs nothing, and can be explained. It goes by the words of the titles first, then by the days, the place and the link.
 */
import { foldText } from "@whispmind/shared";

/** Small letters without accents, also those that don't come apart: "Straße" and "Strasse". */
const plain = (text: string) =>
  foldText(text.replace(/ß/g, "ss").replace(/æ/gi, "ae").replace(/œ/gi, "oe").replace(/ø/gi, "o").replace(/ł/gi, "l"));

const setOf = (...lists: string[]) => new Set(lists.join(" ").split(" "));
/** Words that say nothing of what a thing is, in the app's languages. */
const FILLER = setOf(
  "a an the of at in on for to with and or by from this your our",
  "der die das den dem des ein eine einer eines einem einen und oder im am auf bei mit fur von vom zu zum zur aus",
  "le la les un une du de d l et ou au aux en dans sur pour avec par chez",
  "el los las una unos unas y o del al con para por",
  "il lo gli i uno e ed di della dello dei delle degli da dal nel nella alla ai per su",
  // Not "ki" and "ile": without accents and capitals, they are the German "KI" (AI) and the French "île".
  "bir ve veya icin de da bu",
  "في من الي عن مع و او هذا هذه",
  "live ticket tickets event veranstaltung evenement evento etkinlik bilet فعاليه حدث تذاكر",
);
const DAYS = setOf(
  "monday tuesday wednesday thursday friday saturday sunday",
  "montag dienstag mittwoch donnerstag freitag samstag sonnabend sonntag",
  "lundi mardi mercredi jeudi vendredi samedi dimanche",
  "lunes martes miercoles jueves viernes sabado domingo",
  "lunedi martedi mercoledi giovedi venerdi sabato domenica",
  // Not "pazar", which is also a market.
  "pazartesi sali carsamba persembe cuma cumartesi",
  "الاحد الاثنين الثلاثاء الاربعاء الخميس الجمعه السبت",
);
const MONTHS = setOf(
  "january february march april may june july august september october november december",
  "januar februar marz mai juni juli oktober dezember",
  "janvier fevrier mars avril juin juillet aout septembre octobre novembre decembre",
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
  "gennaio febbraio aprile maggio giugno luglio settembre ottobre dicembre",
  "ocak subat nisan mayis haziran temmuz agustos eylul ekim kasim aralik",
  "يناير فبراير مارس ابريل مايو يونيو يوليو اغسطس سبتمبر اكتوبر نوفمبر ديسمبر شباط اذار نيسان ايار حزيران تموز ايلول",
);
/** Words that set a thing apart from one that is called the same without them: for whom it is, and that one takes part in it. */
const APART = setOf(
  "children kids child toddlers teenagers families beginners beginner advanced seniors adults workshop workshops",
  "kinder kleinkinder jugendliche familien anfanger fortgeschrittene senioren erwachsene werkstatt",
  "enfants enfant ados adolescents familles debutants debutant avances adultes atelier ateliers",
  "ninos ninas jovenes familias principiantes avanzados mayores adultos taller talleres",
  "bambini ragazzi famiglie principianti avanzati anziani adulti laboratorio laboratori",
  "cocuk cocuklar cocuklara gencler aileler baslangic ileri yaslilar yetiskinler atolye atolyesi",
  "للاطفال اطفال الاطفال للشباب للعايلات للمبتديين للمتقدمين لكبار للكبار ورشه ورش",
);
const MONTH = [...MONTHS].join("|");
// Not `\\b`: it sees no words in Arabic letters.
const DATED = new RegExp(`(?<![\\p{L}\\p{N}])(?:\\d{1,2}(?:\\.|st|nd|rd|th|er)?\\s+(?:${MONTH})|(?:${MONTH})\\s+\\d{1,2}(?:st|nd|rd|th)?)(?![\\p{L}\\p{N}])`, "gu");

/** German writes in one word what others write in two: "Flohmarkt", "Museumsnacht". Such a word says as much as two. */
const COMPOUND =
  /^\p{L}{3,}(?:markte?|basar|borse|messe|fest|festival|konzerte?|kurse?|abende?|nacht|lauf|fuhrung|fuhrungen|theater|kino|umzug|verkostung|ausstellung|lesung)$/u;

/** That nothing is to be paid is no part of a name. */
const FREE_ENTRY = /\b(?:eintritt (?:ist )?frei|freier eintritt|free (?:entry|admission)|admission free|entree (?:libre|gratuite)|entrada (?:libre|gratuita|gratis)|ingresso (?:libero|gratuito|gratis)|giris ucretsiz|ucretsiz giris)\b|الدخول مجاني|دخول مجاني|مجانا/g;

/** The longest text looked at, and its words. */
const MOST_TEXT = 300;
const MOST_WORDS = 30;

/** A text without the days and hours that it gives in numbers: "2027-06-12", "12.06.2027", "19:30", "8 pm". */
const undated = (text: string) =>
  text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b\d{1,2}[./]\d{1,2}[./](?:\d{2,4})?(?!\d)/g, " ")
    .replace(/\b\d{1,2}[:.]\d{2}\s*(?:uhr|h|am|pm)?\b/g, " ")
    .replace(/\b\d{1,2}\s*(?:uhr|h|am|pm)\b/g, " ");
const YEAR = /\b(?:19|20)\d{2}\b/g;

/** The words that say what a thing is: without fillers, days, months, dates, times and years; all of them when nothing else is left. */
export function titleWords(text: string): string[] {
  const all = plain(text.slice(0, MOST_TEXT));
  const wordsOf = (from: string) => from.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const bare = undated(all).replace(YEAR, " ").replace(DATED, " ").replace(FREE_ENTRY, " ");
  const kept = wordsOf(bare).filter((w) => !FILLER.has(w) && !DAYS.has(w) && !MONTHS.has(w));
  return [...new Set(kept.length ? kept : wordsOf(all))].slice(0, MOST_WORDS);
}

/** What is compared of an entry. Days are "2027-03-05", with a time or without. */
export interface Thing {
  title: string;
  start?: string | null;
  end?: string | null;
  place?: string | null;
  /** Its place is the kind that it was looked for, a choice of a column: all that is found for one town shares it, whatever it is. */
  kindPlace?: boolean;
  /** The addresses of its url columns, as linkKey (ai-links.ts) writes them. */
  links?: readonly string[];
  /** Of one that is known and isn't among the entries: it is in the trash, or waits for its owner's OK. */
  where?: "trash" | "held";
  /** Of one in the trash: it was deleted before its last day had passed, so somebody didn't want it. */
  unwanted?: boolean;
}

/** The same, with its words worked out once: there may be thousands to compare with. */
export interface Compared extends Thing {
  words: readonly string[];
  /** The words of its title that hold a number, as one text. */
  numbers: string;
  /** The years that its title names, which are none of its words: "Tax guide 2027". */
  years: readonly string[];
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
    years: [...new Set(undated(plain(thing.title.slice(0, MOST_TEXT))).match(YEAR))],
    at: thing.place ? titleWords(thing.place).filter((w) => !/\d/.test(w)) : [],
    from,
    to: dayOf(thing.end) ?? from,
  };
}

/**
 * Whether two words are one: from five letters on also with one letter that differs, or one that goes on with up to two more. A word of
 * three or four letters only when the other is that word with s, e or n at its end: "Tag" and "Tage", "tour" and "tours".
 */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 5) return short.length >= 3 && long.length === short.length + 1 && long.startsWith(short) && /^\D+[sen]$/.test(long);
  if (long.length - short.length > 2 || /\d/.test(a) || /\d/.test(b)) return false;
  if (long.startsWith(short)) return true;
  if (long.length - short.length > 1) return false;
  let start = 0;
  while (start < short.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < short.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return long.length - start - end <= 1;
}
const holds = (words: readonly string[], word: string) => words.some((w) => near(w, word));

/** "Museumsnacht" and "Lange Nacht der Museen": the only word of one title is made of two of the other's. */
function madeOf(a: readonly string[], b: readonly string[]): boolean {
  const [[word = "", ...rest], words] = a.length === 1 ? [a, b] : [b, a];
  return (
    !rest.length &&
    words.some((end) => end.length >= 4 && word.length >= end.length + 4 && word.endsWith(end) && words.some((w) => w !== end && w.length >= 4 && word.startsWith(w.slice(0, 4))))
  );
}

/**
 * How alike two titles are. 3: the same words; 2: all words of the shorter one, two at least, are in the longer one, or three quarters
 * are shared; 1: half of them, or the one word of the shorter (`within`); 0: fewer. `more`: the words that only one of them has.
 */
function alike(a: Compared, b: Compared): { level: 0 | 1 | 2 | 3; shared: number; more: number; within?: true } {
  if (!a.words.length || !b.words.length || (a.numbers && b.numbers && a.numbers !== b.numbers)) return { level: 0, shared: 0, more: 0 };
  // What a title says of the place is said there already, as long as two other words are left.
  const own = ({ words }: Compared) => {
    if (!a.at.length && !b.at.length) return words;
    const rest = words.filter((w) => !holds(a.at, w) && !holds(b.at, w));
    return rest.length >= 2 ? rest : words;
  };
  const [A, B] = [own(a), own(b)];
  // "Sommer Fest" and "Sommerfest".
  if (A.join("") === B.join("")) return { level: 3, shared: Math.min(A.length, B.length), more: 0 };
  const [short, long] = A.length <= B.length ? [A, [...B]] : [B, [...A]];
  let shared = 0;
  let apart = false;
  for (const word of short) {
    const i = long.findIndex((w) => near(w, word));
    if (i < 0) {
      apart ||= APART.has(word);
      continue;
    }
    shared++;
    long.splice(i, 1);
  }
  const more = A.length + B.length - 2 * shared;
  const inAll = shared / (shared + more);
  if (inAll === 1) return { level: 3, shared, more };
  // "Museum tour" and "Museum tour for children" are two things, wherever they take place.
  if (apart || long.some((word) => APART.has(word))) return { level: shared * 2 >= short.length && shared ? 1 : 0, shared, more };
  // Each has a word of its own ("beginners", "seniors"): that is mostly what tells two things apart, so nearly all others must fit.
  if ((shared === short.length && shared >= 2) || inAll >= 0.75) return { level: 2, shared, more };
  if (shared === short.length && shared) return COMPOUND.test(short[0]!) ? { level: 2, shared: 2, more } : { level: 1, shared, more, within: true };
  return { level: shared * 2 >= short.length && shared ? 1 : 0, shared, more };
}

function places(a: Compared, b: Compared): "agree" | "unsure" | "conflict" | "unknown" {
  if (!a.at.length || !b.at.length) return "unknown";
  const [short, long] = a.at.length <= b.at.length ? [a.at, b.at] : [b.at, a.at];
  const share = short.filter((w) => holds(long, w)).length / short.length;
  return share > 0.5 ? "agree" : share > 0 ? "unsure" : "conflict";
}

const days = (a: Compared, b: Compared): "same" | "other" | "unknown" =>
  !a.from || !b.from ? "unknown" : a.from <= b.to! && b.from <= a.to! ? "same" : "other";

/** How many days one day is after another; no number when one of them is no day. */
const daysAfter = (day: string, after: string) => (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${after}T00:00:00Z`)) / 86_400_000;
/** How many days lie between two entries with days that have none in common. */
const daysApart = (a: Compared, b: Compared) => (a.from! > b.to! ? daysAfter(a.from!, b.to!) : daysAfter(b.from!, a.to!));
/** Whether an entry with days lasts a week at most. */
const withinWeek = (one: Compared) => daysAfter(one.to!, one.from!) < 7;

/** What two entries are to each other. "showing": the same thing on another day. */
export type Verdict = "same" | "showing" | "no";

/** How entries are compared. */
export interface Comparing {
  /** The links that lead to pages which name several things (listPages). */
  lists?: ReadonlySet<string>;
  /**
   * Two entries with a page of their own each are two things unless they take place on the same day, whatever they are called: the issues
   * of a series have one title. So it is for routines that neither look for kinds nor rate, which went by the link alone before.
   */
  byPage?: boolean;
  /**
   * With `byPage`: only two pages of one website are two things for that. On two websites, the words, the days and the place decide, as they
   * do for every other routine: several of them carry one report. That is so within STORY_DAYS alone, where the days are known.
   */
  acrossSites?: boolean;
}

/**
 * For how many days a story goes round the websites. Later, the same headline is news again: the next decision, the next issue of a
 * series. Less than a week, so that a weekly one isn't taken for the last.
 */
export const STORY_DAYS = 3;

/** The website of a link as linkKey writes it. */
const siteOf = (link: string) => link.split(/[/?]/, 1)[0]!;

export function verdict(a: Compared, b: Compared, { lists, byPage, acrossSites }: Comparing = {}): Verdict {
  const day = days(a, b);
  // With no day to go by, the years tell the editions of a thing apart, on one page too: "Tax guide 2026" and "Tax guide 2027".
  if (day === "unknown" && a.years.length && b.years.length && !a.years.some((year) => b.years.includes(year))) return "no";
  const title = alike(a, b);
  const own = (one: Compared) => one.links?.filter((link) => !lists?.has(link)) ?? [];
  if (own(a).some((link) => b.links?.includes(link))) {
    // The page of one thing: its title may have been worded anew. With hardly a word in common it is a page that lists several.
    if (a.words.length && b.words.length && !(title.shared >= 2 || title.level >= 2 || title.within || madeOf(a.words, b.words))) return "no";
    return day !== "other" ? "same" : title.level >= 1 ? "showing" : "no";
  }
  if (!title.level) return "no";
  const place = places(a, b);
  // A place that is the kind looked for tells two towns apart and no more: that two names were found for one town doesn't make them one.
  const kinds = !!a.kindPlace && !!b.kindPlace;
  const agree = place === "agree" && !kinds;
  if (day !== "same" && own(a).length && own(b).length) {
    const oneSite = own(a).some((link) => own(b).some((other) => siteOf(other) === siteOf(link)));
    if (byPage && !(acrossSites && !oneSite && (day === "unknown" || daysApart(a, b) <= STORY_DAYS))) return "no";
    if (day === "unknown" && place !== "agree" && !(title.level === 3 && title.shared >= 3)) return "no";
  }
  // One page names the hall, the other the town: only a title of three words or more says that it is the same all the same. Two kinds
  // are two choices of one column, never one place in other words: there each town has its own, whatever it is called.
  if ((place === "conflict" || place === "unsure") && (kinds || !(title.level === 3 && title.shared >= 3 && day !== "other"))) return "no";
  if (title.level >= 2) {
    // "Christmas market" and "Christmas market craft workshop": two shared words say little when more are added.
    const sure = title.level === 3 || agree || title.shared >= 3;
    if (day === "other") return sure ? "showing" : "no";
    // One word more says little too, and nothing at all of what lasts for weeks: any day is a day of the Christmas market.
    return sure || (day === "same" && title.more <= 1 && withinWeek(a) && withinWeek(b)) ? "same" : "no";
  }
  return title.within && day === "same" && agree ? "same" : "no";
}

/**
 * The links that don't say which thing an entry is: two of these entries name one with titles that aren't alike, as those from a page
 * "What's on" do, or with one title at two places, as the markets of a region; or it is the address of a whole site. Entries without a
 * title say nothing of it. Only two of one answer, or two of the database: the page of a thing that is there is read again, and may word
 * its place anew.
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
        const apart = (other: Compared) => other.words.length > 0 && (alike(one, other).level <= 1 || places(one, other) === "conflict");
        if (!others) named.set(link, [one]);
        else if (one.words.length && others.some(apart)) lists.add(link);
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
  /**
   * What isn't: it is there already, or the same thing takes place on other days too (`days`). `trashed`: what keeps it out is in the
   * trash and not among the entries; `waiting`: some of that waits for an OK.
   */
  doubles: { title: string; days?: string[]; trashed?: true; waiting?: true }[];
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

/** For how many days after its last one something unwanted keeps the same thing out on other days too. */
const UNWANTED_DAYS = 90;

/** Whether something known is over on this day: its last day has passed, for something unwanted by 90 days more. Never without a day. */
export const overOn = (one: Compared, today: string) => !!one.to && (one.unwanted ? daysAfter(today, one.to) > UNWANTED_DAYS : one.to < today);

/** What is known of a routine and its run when its finds are settled. */
export interface Settling {
  /** The day in the routine's time zone. */
  today: string;
  /** The days are known to be those on which things take place. */
  dated?: boolean;
  byPage?: boolean;
  acrossSites?: boolean;
  /** The texts of the pages that were read, by their links (linkKey). */
  pages?: ReadonlyMap<string, string>;
  /** Those known that the finds were settled with before: each find is a thing of its own then, and only the others can be the same. */
  before?: ReadonlySet<Compared>;
}

/** Links whose page names something found and something known, each as it is called: it lists several things. */
function namingBoth<T>(found: readonly Found<T>[], known: readonly Compared[], pages: ReadonlyMap<string, string>): string[] {
  const said = (text: string) => ` ${plain(text).split(/[^\p{L}\p{N}]+/u).join(" ").trim()} `;
  return [...pages].flatMap(([link, text]) => {
    const from = (one: Compared) => !!one.links?.includes(link) && one.words.length > 0;
    const [news, there] = [found.map((one) => one.thing).filter(from), known.filter(from)];
    if (!news.length || !there.length) return [];
    const page = said(text);
    const named = (one: Compared) => page.includes(said(one.title));
    const others = there.filter(named);
    return news.some((one) => named(one) && others.some((other) => alike(one, other).level <= 1)) ? [link] : [];
  });
}

/**
 * Settles what was found: the same thing found twice becomes one, on days that follow one another from the first to the last, on separate
 * days on the next one that isn't over; and what is there already (`known`) is left out, unless that is over and this isn't, as next
 * year's festival. Unless the days are known to be those on which things take place (`dated`), a date of today may only be the day of the
 * search, and doesn't bring back something that is over, but for what has a page of its own: the next issue of a series. What is known
 * may also be in the trash or wait for an OK (`where`): it keeps out what is found as an entry does, and the double says so. One that
 * was deleted before it took place (`unwanted`) is over only 90 days after its last day: the next showing isn't wanted either. Of a story
 * that another website carries too (`acrossSites`), a page of its own says nothing, nor does the day on which it came out there.
 */
export function settle<T>(found: readonly Found<T>[], known: readonly Compared[], { today, dated = false, byPage, acrossSites, pages, before }: Settling): Settled<T> {
  const lists = listPages(
    found.map((one) => one.thing),
    known,
  );
  for (const link of pages ? namingBoth(found, known, pages) : []) lists.add(link);
  const how: Comparing = { lists, byPage, acrossSites };
  const stories = !!byPage && !!acrossSites;
  const groups: Found<T>[][] = [];
  for (const one of found) {
    const group = before ? undefined : groups.find((members) => members.some((member) => verdict(member.thing, one.thing, how) !== "no"));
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
    const there = known.filter((one) => !before?.has(one) && group.some((member) => verdict(member.thing, one, how) !== "no"));
    const isOver = (one: Compared) => overOn(one, today);
    const links = group.flatMap(({ thing }) => thing.links ?? []);
    const elsewhere = links.length > 0 && !there.some((one) => one.links?.some((link) => stories || links.includes(link)));
    const back = ahead.filter((span) => dated || elsewhere || span.start.slice(0, 10) > today);
    if (there.length && !(there.every(isOver) && back.length)) {
      // The days on which it isn't there.
      const others = (stories ? back : ahead).filter((span) => !there.some((one) => one.from && one.from <= last(span) && span.start.slice(0, 10) <= one.to!));
      const said = others.length && there.some((one) => one.from) ? others.map((span) => span.start.slice(0, 10)) : [];
      // The mark goes by what keeps it out: by what isn't over, where there is such. None of that is among the entries: then it waits
      // when some of it does, which no note may name, and else it is in the trash.
      const blocking = there.filter((one) => !isOver(one));
      const by = blocking.length ? blocking : there;
      const where = by.some((one) => !one.where) ? {} : by.some((one) => one.where === "held") ? { waiting: true as const } : { trashed: true as const };
      out.doubles.push({ title, ...(said.length ? { days: said } : {}), ...where });
      continue;
    }
    const span = (there.length ? back : ahead)[0] ?? spans.at(-1) ?? null;
    out.kept.push({ items: group.map((one) => one.item), span });
    const others = ahead.filter((one) => one !== span);
    if (others.length) out.doubles.push({ title, days: others.map((one) => one.start.slice(0, 10)) });
  }
  return out;
}

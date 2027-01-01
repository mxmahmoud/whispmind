import { z } from "zod";
import { arabicDate, turkishDate } from "./dateWords.js";
import { foldText } from "./fold.js";
import { t } from "./i18n/index.js";

/**
 * Dates written in plain words, in any of the interface's languages whatever the one chosen: "demain 9h",
 * "next friday", "dans 3 jours", "15 novembre", "11/15 at 2pm", "rappel lundi 8h30", "morgen um 9 Uhr",
 * "el próximo viernes", "domani alle 15", "yarın 9'da", "بعد 3 أيام"… The words of Turkish and Arabic are in dateWords.ts.
 *
 * Dates are wall-clock dates, as in date columns: "2026-11-15" for a day, "2026-11-15T09:00" with a time.
 */

export interface ParsedDate {
  /** "YYYY-MM-DD", or "YYYY-MM-DDTHH:mm" with a time. */
  date: string;
  /** The text asked for a reminder ("remind me…", "rappel…"). */
  remind: boolean;
}

/** Order of day and month in "03/04": the month first in English, the day first in every other language of the app. */
export type DateOrder = "dmy" | "mdy";

// prettier-ignore
const WEEKDAYS: Record<string, number> = {
  dimanche: 0, dim: 0, sunday: 0, sun: 0, sonntag: 0, domingo: 0, domenica: 0, dom: 0,
  lundi: 1, lun: 1, monday: 1, mon: 1, montag: 1, lunes: 1, lunedi: 1,
  mardi: 2, tuesday: 2, tue: 2, tues: 2, dienstag: 2, martes: 2, martedi: 2,
  mercredi: 3, mer: 3, wednesday: 3, wed: 3, mittwoch: 3, miercoles: 3, mie: 3, mercoledi: 3,
  jeudi: 4, jeu: 4, thursday: 4, thu: 4, thur: 4, thurs: 4, donnerstag: 4, jueves: 4, jue: 4, giovedi: 4, gio: 4,
  vendredi: 5, ven: 5, friday: 5, fri: 5, freitag: 5, viernes: 5, vie: 5, venerdi: 5,
  samedi: 6, sam: 6, saturday: 6, sat: 6, samstag: 6, sonnabend: 6, sabado: 6, sabato: 6, sab: 6,
};

// prettier-ignore
const MONTHS: Record<string, number> = {
  janvier: 1, janv: 1, january: 1, jan: 1, januar: 1, janner: 1, enero: 1, ene: 1, gennaio: 1, gen: 1,
  fevrier: 2, fevr: 2, fev: 2, february: 2, feb: 2, februar: 2, febrero: 2, febbraio: 2,
  mars: 3, march: 3, mar: 3, marz: 3, marzo: 3,
  avril: 4, avr: 4, april: 4, apr: 4, abril: 4, abr: 4, aprile: 4,
  mai: 5, may: 5, mayo: 5, maggio: 5, mag: 5,
  juin: 6, june: 6, jun: 6, juni: 6, junio: 6, giugno: 6, giu: 6,
  juillet: 7, juil: 7, july: 7, jul: 7, juli: 7, julio: 7, luglio: 7, lug: 7,
  aout: 8, august: 8, aug: 8, agosto: 8, ago: 8,
  septembre: 9, sept: 9, september: 9, sep: 9, septiembre: 9, setiembre: 9, settembre: 9, set: 9,
  octobre: 10, october: 10, oct: 10, oktober: 10, okt: 10, octubre: 10, ottobre: 10, ott: 10,
  novembre: 11, november: 11, nov: 11, noviembre: 11,
  decembre: 12, december: 12, dec: 12, dezember: 12, dez: 12, diciembre: 12, dicembre: 12, dic: 12,
};

// prettier-ignore
const NUMBERS: Record<string, number> = {
  un: 1, une: 1, a: 1, an: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5,
  six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, quinze: 15, fifteen: 15,
  ein: 1, eine: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9,
  zehn: 10, funfzehn: 15,
  uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15,
  due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, quindici: 15,
};

// prettier-ignore
const UNITS: Record<string, "minute" | "hour" | "day" | "week" | "month" | "year"> = {
  min: "minute", mins: "minute", minute: "minute", minutes: "minute", minuten: "minute", minuto: "minute", minutos: "minute", minuti: "minute",
  h: "hour", heure: "hour", heures: "hour", hour: "hour", hours: "hour", std: "hour", stunde: "hour", stunden: "hour",
  hora: "hour", horas: "hour", ora: "hour", ore: "hour",
  j: "day", jour: "day", jours: "day", d: "day", day: "day", days: "day", tag: "day", tage: "day", tagen: "day",
  dia: "day", dias: "day", giorno: "day", giorni: "day",
  semaine: "week", semaines: "week", sem: "week", w: "week", week: "week", weeks: "week", woche: "week", wochen: "week",
  semana: "week", semanas: "week", settimana: "week", settimane: "week",
  mois: "month", month: "month", months: "month", monat: "month", monate: "month", monaten: "month",
  mes: "month", meses: "month", mese: "month", mesi: "month",
  an: "year", ans: "year", annee: "year", annees: "year", year: "year", years: "year", jahr: "year", jahre: "year",
  jahren: "year", ano: "year", anos: "year", anno: "year", anni: "year",
};

const TONIGHT = /^(ce soir|tonight|heute abend|esta noche|stasera)$/;

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" of a local date. */
export function dayString(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The local Date a date string stands for: midnight for a day. */
export function dateFromString(date: string): Date {
  const [y, m, d, hh, mm] = date.split(/[-T:]/).map(Number);
  return new Date(y!, m! - 1, d!, hh ?? 0, mm ?? 0);
}

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const valid = (d: Date, y: number, m: number, dd: number) => d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === dd;

/** Without a year, the occurrence of a day and month closest to today: "10/12" in late December is this year's. */
function closest(today: Date, m: number, d: number): Date | null {
  const options = [-1, 0, 1].map((k) => today.getFullYear() + k).map((y) => (valid(day(y, m, d), y, m, d) ? day(y, m, d) : null));
  let best: Date | null = null;
  for (const o of options) if (o && (!best || Math.abs(o.getTime() - today.getTime()) < Math.abs(best.getTime() - today.getTime()))) best = o;
  return best;
}

/** A written year: "26" is 2026. */
const year = (text: string | undefined) => (text ? (text.length === 2 ? 2000 : 0) + Number(text) : null);

function numberOf(word: string): number | null {
  if (/^\d+$/.test(word)) return Number(word);
  return NUMBERS[word] ?? null;
}

/** Lowercase, without accents nor extra spaces and punctuation; digits as 0 to 9. */
function normalize(text: string): string {
  return foldText(text)
    .replace(/[\u200e\u200f\u061c]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/[,;!?،؛؟]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "");
}

/** Takes the time out of the text ("9h", "9h30", "14:00", "2pm", "a midi"): [hours, minutes] and the rest. */
function takeTime(text: string): { time: [number, number] | null; rest: string } {
  const patterns: [RegExp, (m: RegExpMatchArray) => [number, number] | null][] = [
    [
      /(?:^| )(?:a |at |@ ?|vers |around |um |gegen |a las |a la |alle |all'|verso )?(\d{1,2})(?:h(\d{2})?|:(\d{2})|\.(\d{2})(?= uhr)) ?(am|pm|uhr)?(?= |$)/,
      (m) => clock(Number(m[1]), Number(m[2] ?? m[3] ?? m[4] ?? 0), m[5]),
    ],
    [/(?:^| )(?:a |at |@ ?|vers |around |um |gegen |a las |a la |alle |all'|verso )?(\d{1,2}) ?(am|pm|uhr)(?= |$)/, (m) => clock(Number(m[1]), 0, m[2])],
    // "a las 9", "alle 15", "um 9": a whole hour after the little word that says it's a time.
    [/(?:^| )(?:um|a las|a la|alle ore|alle|all'|ore) ?(\d{1,2})(?= |$)/, (m) => clock(Number(m[1]), 0)],
    [/(?:^| )(?:a |at |a las |a |am )?(midi|noon|mittag|mediodia|mezzogiorno)(?= |$)/, () => [12, 0]],
    [/(?:^| )(?:a |at |um |a |a la )?(minuit|midnight|mitternacht|medianoche|mezzanotte)(?= |$)/, () => [0, 0]],
  ];
  for (const [re, read] of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const time = read(m);
    if (!time) return { time: null, rest: "\u0000" };
    return { time, rest: (text.slice(0, m.index) + " " + text.slice(m.index! + m[0].length)).replace(/\s+/g, " ").trim() };
  }
  return { time: null, rest: text };
}

function clock(h: number, min: number, ampm?: string): [number, number] | null {
  if (ampm && ampm !== "uhr") {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ampm === "pm" ? 12 : 0);
  }
  return h > 23 || min > 59 ? null : [h, min];
}

/** The day a text without its time stands for, or a precise moment ("dans 2 heures"). */
function takeDay(text: string, today: Date, now: Date, order: DateOrder): Date | { at: Date } | null {
  if (TONIGHT.test(text)) return today;
  // Little words around the date: "le 15", "on friday", "the 15th", "for tomorrow", "am Freitag", "el 15", "per il 15".
  const t = text
    .replace(/^(pour|for|fur|para|per|bis|entro|hasta) /, "")
    .replace(/^(le|on|the|this|ce|cette|am|diesen|el|este|il(?! y a)|questo|questa|la) /, "")
    .replace(/ (le|on|the)$/, "")
    .trim();
  if (t === "" || /^(aujourd'?hui|auj|today|tdy|now|maintenant|heute|jetzt|hoy|ahora|oggi|adesso|ora)$/.test(t)) return today;
  if (/^(demain|tomorrow|tmrw?|tmw|morgen|manana|domani)$/.test(t)) return addDays(today, 1);
  if (/^(hier|yesterday|gestern|ayer|ieri)$/.test(t)) return addDays(today, -1);
  if (/^(apres[- ]demain|(the )?day after tomorrow|ubermorgen|pasado manana|dopodomani)$/.test(t)) return addDays(today, 2);
  if (/^(avant[- ]hier|(the )?day before yesterday|vorgestern|anteayer|antes de ayer|l'altro ieri|altroieri)$/.test(t)) return addDays(today, -2);

  // Monday of next week, first day of next month.
  const next = "(?:nachste[nrs]?|kommende[nrs]?|proxim[oa]|prossim[oa])";
  const after = "(?:prochaine?|que viene|prossim[oa]|proxim[oa])";
  const nextOne = (words: string) => new RegExp(`^(?:${next} (?:${words})|(?:${words}) ${after})$`);
  if (/^((la )?semaine prochaine|next week)$/.test(t) || nextOne("woche|semana|settimana").test(t)) return addDays(today, 7 - ((today.getDay() + 6) % 7));
  if (/^((le )?mois prochain|next month)$/.test(t) || nextOne("monat|mes|mese").test(t)) return day(today.getFullYear(), today.getMonth() + 2, 1);
  if (/^((l')?annee prochaine|next year)$/.test(t) || nextOne("jahr|ano|anno").test(t)) return day(today.getFullYear() + 1, 1, 1);
  if (/^((ce )?week-?end|(this )?weekend|wochenende|fin de semana|fine settimana)$/.test(t)) return addDays(today, (6 - today.getDay() + 7) % 7);

  // Days of the week: the next one ("vendredi"), the one of next week ("vendredi prochain", "next friday",
  // "nächsten Freitag", "el próximo viernes", "venerdì prossimo").
  let m = t.match(new RegExp(`^(?:(next|prochain|${next}) )?([a-z]+)(?: (prochain|next|${after}))?$`));
  if (m && WEEKDAYS[m[2]!] !== undefined) {
    const wd = WEEKDAYS[m[2]!]!;
    if (m[1] || m[3]) {
      const monday = addDays(today, 7 - ((today.getDay() + 6) % 7));
      return addDays(monday, (wd + 6) % 7);
    }
    return addDays(today, ((wd - today.getDay() + 6) % 7) + 1);
  }

  // "dans 3 jours", "in 2 weeks", "dans une heure", "3 days ago", "il y a 2 jours", "vor 2 Tagen", "en 3 días",
  // "dentro de una semana", "hace 2 días", "tra 3 giorni", "2 giorni fa".
  m = t.match(/^(dans|in|il y a|vor|en|dentro de|hace|tra|fra) ([a-z0-9]+) ([a-z]+)$/) ?? t.match(/^()([a-z0-9]+) ([a-z]+) (ago|fa)$/);
  if (m) {
    const n = numberOf(m[2]!);
    const unit = UNITS[m[3]!];
    if (n === null || !unit) return null;
    const sign = ["il y a", "vor", "hace"].includes(m[1]!) || m[4] === "ago" || m[4] === "fa" ? -1 : 1;
    if (unit === "minute" || unit === "hour") {
      const at = new Date(now.getTime() + sign * n * (unit === "hour" ? 3_600_000 : 60_000));
      at.setSeconds(0, 0);
      return { at };
    }
    if (unit === "day") return addDays(today, sign * n);
    if (unit === "week") return addDays(today, sign * 7 * n);
    if (unit === "month") {
      // 31 January plus a month is the last day of February.
      const last = day(today.getFullYear(), today.getMonth() + 2 + sign * n, 0).getDate();
      return day(today.getFullYear(), today.getMonth() + 1 + sign * n, Math.min(today.getDate(), last));
    }
    return day(today.getFullYear() + sign * n, today.getMonth() + 1, today.getDate());
  }

  // ISO: 2026-11-15.
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return valid(day(y, mo, d), y, mo, d) ? day(y, mo, d) : null;
  }

  // 15/11, 15/11/2026, 15.11.26, 15-11-2026 (11/15 with the month first).
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const [d, mo] = order === "dmy" ? [a, b] : [b, a];
    const y = year(m[3]);
    if (y === null) return closest(today, mo, d);
    return valid(day(y, mo, d), y, mo, d) ? day(y, mo, d) : null;
  }

  // "15 novembre", "1er nov 2026", "15th of november", "november 15", "nov 15th, 2026", "15. November",
  // "15 de noviembre", "15 novembre".
  const named =
    t.match(/^(?<d>\d{1,2})(?:er|st|nd|rd|th|\.|º)?(?: of| de)? (?<mo>[a-z]+)(?:(?: de)? (?<y>\d{4}))?$/) ??
    t.match(/^(?<mo>[a-z]+) (?<d>\d{1,2})(?:st|nd|rd|th)?(?: (?<y>\d{4}))?$/);
  if (named?.groups) {
    const d = Number(named.groups.d);
    const mo = MONTHS[named.groups.mo!];
    if (!mo) return null;
    if (!named.groups.y) return closest(today, mo, d);
    const y = Number(named.groups.y);
    return valid(day(y, mo, d), y, mo, d) ? day(y, mo, d) : null;
  }

  // "le 15", "the 15th": this month's if still to come, else next month's.
  m = t.match(/^(\d{1,2})(?:er|st|nd|rd|th)?$/);
  if (m && /^(le|the|am|el|il) /.test(text)) {
    const d = Number(m[1]);
    for (let k = 0; k < 3; k++) {
      const c = day(today.getFullYear(), today.getMonth() + 1 + k, d);
      if (c.getDate() === d && c >= today) return c;
    }
  }
  return null;
}

/**
 * The date a text stands for, or null when it isn't one. Words of every interface language are understood; `order` only
 * decides how "03/04" is read.
 */
export function parseNaturalDate(input: string, now: Date = new Date(), order: DateOrder = "dmy"): ParsedDate | null {
  let text = arabicDate(turkishDate(normalize(input)));
  let remind = false;
  const r = text.match(
    /^(rappelle[- ]moi|rappel(?:er)?|remind(?: me)?|reminder|erinnere mich|erinnerung|recuerdame|recordatorio|ricordami|promemoria)(?: (?:de |to |on |le |a |at |an |am |el |il ))?(.*)$/,
  );
  if (r) {
    remind = true;
    text = r[2]!.trim();
  }
  if (!text && !remind) return null;
  const { time, rest } = takeTime(text);
  if (rest === "\u0000") return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Times of day: "ce soir" alone means this evening.
  const evening = TONIGHT.test(rest);
  const found = takeDay(rest, today, now, order);
  if (!found) return null;
  if ("at" in found) return { date: `${dayString(found.at)}T${pad(found.at.getHours())}:${pad(found.at.getMinutes())}`, remind };
  const [h, min] = time ?? (evening ? [19, 0] : [null, null]);
  return { date: h === null ? dayString(found) : `${dayString(found)}T${pad(h)}:${pad(min!)}`, remind };
}

/* ---------- Dates as they stand in the cells of a table ---------- */

/** Any longer text is no date. */
const WRITTEN_MAX = 100;
/** Between the two days of a period. The spaces around it are looked for after the cut: before it, a long row of them would take hours. */
const ARROW = /→|->/;
/** As programs write a moment: with its seconds and its zone, which say what moment it is. */
const MOMENT = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(:\d{2}(?:\.\d+)?)?(?: ?(Z|[+-]\d{2})(?::?(\d{2}))?)?)?$/;
/** What exports shorten in a way that `MONTHS` and `WEEKDAYS` don't have, as it means something else in a sentence. */
const SHORT_MONTHS: Record<string, number> = { oca: 1, sub: 2, nis: 4, haz: 6, tem: 7, agu: 8, eyl: 9, eki: 10, kas: 11, ara: 12 };
const SHORT_DAYS = new Set(["mar", "mo", "di", "mi", "do", "fr", "sa", "so", "pzt", "sal", "car", "per", "cum", "cmt", "paz"]);
const BEFORE_DAY = new Set(["le", "the", "on", "am", "el", "il", "den", "dem"]);

/** A day that there is, as "YYYY-MM-DD". */
function writtenDay(y: number, m: number, d: number): string | null {
  return valid(day(y, m, d), y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
}

function readDay(text: string, order: DateOrder): string | null {
  let m = text.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (m) return writtenDay(Number(m[1]), Number(m[2]), Number(m[3]));
  m = text.match(/^(\d{1,2})([/.-]) ?(\d{1,2})[/.-] ?(\d{4}|\d{2})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[3])];
    let y = Number(m[4]);
    if (m[4]!.length === 2) {
      // "18-10-26" may begin with the year, and "1.5.26" is a version as well.
      if (m[2] === "-" || (m[2] === "." && !/^\d\d\.\d\d\./.test(text))) return null;
      // As many banks write it, 31.12.26: of the century that is nearer, looking ten years ahead.
      y += y <= (new Date().getFullYear() % 100) + 10 ? 2000 : 1900;
    }
    // Nobody writes the month first with dots.
    return m[2] !== "." && a <= 12 && (b > 12 || order === "mdy") ? writtenDay(y, a, b) : writtenDay(y, b, a);
  }
  const named =
    text.match(/^(?<d>\d{1,2})(?:er|st|nd|rd|th|\.|º|°)?[ -]?(?:(?:of|de) )?(?<mo>[a-z]+)\.?(?: del?)?[ -](?<y>\d{4}|(?<=-)\d{2})$/) ??
    text.match(/^(?<mo>[a-z]+)\.?[ -](?<d>\d{1,2})(?:st|nd|rd|th)?[ -](?<y>\d{4})$/);
  if (!named?.groups) return null;
  const { d, mo, y } = named.groups;
  return writtenDay(year(y)!, MONTHS[mo!] ?? SHORT_MONTHS[mo!] ?? 0, Number(d));
}

/** A cell's text as `takeTime` and `readDay` read it, in English words; null when it can't be a date. */
function writtenWords(text: string): string | null {
  const cell = text.trim();
  if (!cell || cell.length > WRITTEN_MAX) return null;
  const words = normalize(cell)
    .replace(/^@ ?/, "")
    .replace(/ ?\([a-z]{0,5}(?:[+-]\d{1,2}(?::?\d{2})?)?\)$| (?:gmt|utc)(?:[+-]\d{1,2}(?::?\d{2})?)?$/, "")
    .replace(/(\d:\d{2}):\d{2}(?:\.\d+)?/, "$1")
    .replace(/(\d ?[ap])\. ?m\b\.?/, "$1m")
    // "2018 م": the year of our calendar, which is the evening after an hour.
    .replace(/(\d{4}) ?م(?= |$)/, "$1");
  return arabicDate(turkishDate(words));
}

/**
 * The date in a cell's text, as other programs export it: "18 October 2018", "Thursday, October 18, 2018 3:00 PM", "18-Oct-2018",
 * "18. Oktober 2018", "18 de octubre de 2018", "18 Ekim 2018 Perşembe", "18 أكتوبر 2018", "2018/10/18", "31.12.26"… in any of the
 * interface's languages. The year must be there, and nothing is taken from today, so that no date is made up. `order` only
 * decides how "03/04/2026" is read: "03/15/2026" has the month first in any case.
 */
export function parseWrittenDate(text: string, order: DateOrder = "dmy"): string | null {
  const cell = text.trim();
  const moment = MOMENT.exec(cell);
  if (moment) {
    const [, on, time, seconds = "", zone, minutes = "00"] = moment;
    const [y, m, d] = on!.split("-").map(Number);
    if (!writtenDay(y!, m!, d!)) return null;
    if (!time || time >= "24" || time.slice(3) >= "60") return on!;
    return zone ? `${on}T${time}${seconds}${zone === "Z" ? zone : `${zone}:${minutes}`}` : `${on}T${time}`;
  }
  const words = writtenWords(cell);
  if (!words) return null;
  const { time, rest } = takeTime(words);
  for (let left = rest.replace(/ (?:alle )?ore$/, ""), before = ""; left !== before; ) {
    const on = readDay(left, order);
    if (on) return time ? `${on}T${pad(time[0])}:${pad(time[1])}` : on;
    // The day of the week and little words around it: "Thursday, October 18", "am Donnerstag, den 18. Oktober".
    const isDay = (word: string) => typeof WEEKDAYS[word] === "number" || SHORT_DAYS.has(word);
    before = left;
    left = before.replace(/^([a-z]+)\.? /, (all, word: string) => (BEFORE_DAY.has(word) || isDay(word) ? "" : all));
    if (left === before) left = before.replace(/ ([a-z]+)$/, (all, word: string) => (isDay(word) ? "" : all));
  }
  // A day as programs write it, and something else behind it.
  const [y, m, d] = (/^\d{4}-\d{2}-\d{2}(?!\d)/.exec(cell)?.[0] ?? "").split("-").map(Number);
  return y ? writtenDay(y, m!, d!) : null;
}

/** How a column of dates writes "03/04/2026": the month first only when one of them can only be read so, and none only the other way. */
export function writtenDateOrder(texts: readonly string[]): DateOrder {
  let order: DateOrder = "dmy";
  for (const text of texts) {
    for (const part of text.split(ARROW, 2)) {
      const m = part.trim().length > WRITTEN_MAX ? null : /^\D*(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}(?!\d)/.exec(part);
      if (!m) continue;
      const [a, b] = [Number(m[1]), Number(m[2])];
      if (a > 12 && a <= 31 && b <= 12) return "dmy";
      if (b > 12 && b <= 31 && a <= 12) order = "mdy";
    }
  }
  return order;
}

/**
 * A period in a cell's text, "18 October 2018 → 20 October 2018", or a date alone. An end that can't be read leaves the start as it
 * is; one that is only a time ("3:00 PM → 4:00 PM") is on the day of the start.
 */
export function parseWrittenPeriod(text: string, order: DateOrder = "dmy"): { start: string; end: string | null } | null {
  const [from, to, more] = text.split(ARROW, 3);
  const start = more === undefined ? parseWrittenDate(from!, order) : null;
  if (!start) return null;
  if (to === undefined) return { start, end: null };
  const end = parseWrittenDate(to, order);
  const only = end || !/T\d\d:\d\d$/.test(start) ? null : takeTime(writtenWords(to) ?? "");
  if (!only?.time || only.rest) return { start, end };
  const until = `${start.slice(0, 10)}T${pad(only.time[0])}:${pad(only.time[1])}`;
  return { start, end: until < start ? null : until };
}

/** The dates in the cells of a column, each read as all of them show it is written; and whether they have a time. */
export function writtenDates(texts: readonly string[]): { values: ({ start: string; end: string | null } | null)[]; withTime: boolean } {
  const order = writtenDateOrder(texts);
  const values = texts.map((text) => parseWrittenPeriod(text, order));
  const times = values.flatMap((v) => (v ? [v.start, v.end ?? ""] : [])).filter((date) => date.length > 10);
  const withTime = times.some((date) => date.slice(10) !== "T00:00");
  if (withTime || !times.length) return { values, withTime };
  // All of them at midnight: days, as a bank writes them ("2026-01-05 00:00:00").
  return { values: values.map((v) => v && { start: v.start.slice(0, 10), end: v.end?.slice(0, 10) ?? null }), withTime };
}

/** Reminder choices, in minutes before the date. For a day without a time, they count from 9:00 that day. */
export const DAY_REMINDERS = [0, 1440, 2880, 10080] as const;
export const TIME_REMINDERS = [0, 5, 15, 30, 60, 1440] as const;
/** Hour of the reminder for a day without a time. */
export const DAY_REMINDER_HOUR = 9;

/** When a reminder set `minutesBefore` a date goes off, in this device's time zone. */
export function reminderTime(date: string, minutesBefore: number): Date {
  const at = dateFromString(date);
  if (!date.includes("T")) at.setHours(DAY_REMINDER_HOUR, 0, 0, 0);
  return new Date(at.getTime() - minutesBefore * 60_000);
}

/**
 * Where a reminder comes from: a date in a page's text ("mention"), kept in step with it, or one a person added
 * themselves about a page ("custom"), which only they change.
 */
export type ReminderSource = "mention" | "custom";

/** A reminder about a page: set on a date in it, or added by the person. */
export interface Reminder {
  id: string;
  pageId: string;
  pageTitle: string;
  pageIcon: string | null;
  /** The date as written in the page, or as chosen for a custom reminder. */
  date: string;
  remindAt: string;
  /** The line of text the date is in; for a custom reminder, what to be reminded of. */
  text: string;
  source: ReminderSource;
  /** "Later": the reminder is not due before this time; null when it was not postponed. */
  snoozedUntil: string | null;
  /** Its time has come (that of "Later", when it was postponed). */
  due: boolean;
  /** It came while the person was kept out (a guest while guests were off): it is listed, and shown by no device afterwards. */
  quiet?: true;
}

/** Longest text of a reminder; the line a date is in is cut there too. */
export const REMINDER_TEXT_MAX = 300;
/** Custom reminders a person can have that are not done yet. */
export const CUSTOM_REMINDERS_MAX = 500;
/** "Later" goes at most this many days ahead (a year, or a leap year). */
export const SNOOZE_MAX_DAYS = 366;

/** A date as written in a page: "2026-11-15", or "2026-11-15T09:00" with a time. */
const reminderDate = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d)?$/);
const instant = z.iso.datetime({ offset: true });

/**
 * A reminder a person adds. `remindAt` is when it goes off, worked out on their device from `date` (reminderTime).
 * With `pageId` it is about that page; without, a note with the text is put in their inbox and it is about that note.
 */
export const reminderInput = z
  .object({
    text: z.string().trim().max(REMINDER_TEXT_MAX).default(""),
    date: reminderDate,
    remindAt: instant,
    pageId: z.string().min(1).max(100).optional(),
  })
  .refine((v) => v.pageId || v.text, { error: () => t("reminders.textNeeded") });
export type ReminderInput = z.infer<typeof reminderInput>;

/** Changes to a custom reminder; a new time brings it back if it was sent or done. */
export const reminderPatch = z
  .object({
    text: z.string().trim().max(REMINDER_TEXT_MAX).optional(),
    date: reminderDate.optional(),
    remindAt: instant.optional(),
  })
  .refine((v) => v.text !== undefined || v.date !== undefined || v.remindAt !== undefined, { error: () => t("error.invalidInput") });
export type ReminderPatch = z.infer<typeof reminderPatch>;

/** "Later": the reminder goes off again at `until`, in the future and at most SNOOZE_MAX_DAYS ahead. */
export const snoozeInput = z.object({ until: instant });

export const pushSubscriptionInput = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

import { foldText } from "./fold.js";

/**
 * Dates in Turkish and Arabic words, said again in the English ones that dates.ts reads. Neither goes into its tables word by word:
 * Turkish hangs its little words on the end ("9'da", "cumaya") and puts "after" behind the days ("3 gün sonra"), and Arabic has a word
 * of its own for two of a thing ("يومين") and hours that are said in words. Both take and give a text as `foldText` leaves it.
 */

/** An hour with what of the day it is in: "akşam 8" is 20, "gece 12" is 0. */
type Part = "morning" | "noon" | "afternoon" | "evening" | "night";
function hourOf(h: number, part: Part | undefined): number {
  if (h > 12 || !part) return h;
  if (part === "morning") return h % 12;
  if (part === "noon") return h < 6 ? h + 12 : h;
  // "At night" is before midnight or after it: "gece 11'de", "gece 2'de".
  if (part === "night") return h === 12 ? 0 : h < 6 ? h : h + 12;
  return h === 12 ? 12 : h + 12;
}
const at = (h: number, min: number) => ` at ${h}:${String(min).padStart(2, "0")} `;
/** The time meant by a part of the day alone: the evening is that of "tonight". */
const PART_ALONE: Record<Part, string> = { morning: at(9, 0), noon: at(12, 0), afternoon: at(15, 0), evening: at(19, 0), night: at(21, 0) };

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
/** Words of a table as they are looked for: the longest first, so that "cumartesi" isn't read as "cuma". */
const anyOf = (words: Record<string, unknown>) => Object.keys(words).sort((a, b) => b.length - a.length).join("|");

/* ---------- Turkish ---------- */

const TR_DAYS: Record<string, string> = { pazartesi: "monday", sali: "tuesday", carsamba: "wednesday", persembe: "thursday", cuma: "friday", cumartesi: "saturday", pazar: "sunday" };
// prettier-ignore
const TR_MONTHS: Record<string, string> = {
  ocak: "january", subat: "february", mart: "march", nisan: "april", mayis: "may", haziran: "june",
  temmuz: "july", agustos: "august", eylul: "september", ekim: "october", kasim: "november", aralik: "december",
};
const TR_UNITS: Record<string, string> = { dakika: "minutes", dk: "minutes", saat: "hours", gun: "days", hafta: "weeks", ay: "months", yil: "years", sene: "years" };
const TR_NUMBERS: Record<string, number> = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, "on bes": 15, yirmi: 20, otuz: 30 };
const TR_PARTS: Record<string, Part> = { sabah: "morning", "ogleden sonra": "afternoon", aksamustu: "afternoon", aksam: "evening", gece: "night" };

/** What tells that a text may be a Turkish date. Not "on", "once" and the like, which are words of other languages. */
const TURKISH = new RegExp(
  `\\b(?:bugun|yarin|dun|sabah|ogle|oglen|ogleyin|ogleden|aksam|aksamustu|gece|haftaya|seneye|ayin|hatirlat\\w*|(?:${anyOf(TR_UNITS)})|(?:${anyOf(TR_DAYS)}|${anyOf(TR_MONTHS)})(?:[dt][ae]|y[ae])?)\\b|\\d'(?:[dt][ae]|y?[ae]|s?[iu]nde)\\b`,
);
const TR_TIME = new RegExp(`(?:\\b(${anyOf(TR_PARTS)}) )?(\\bsaat )?\\b(\\d{1,2})(?:[:.](\\d{2}))?( bucuk(?:ta)?)?('?[dt][ae]|'y?[ae])?(?= |$)`, "g");
const TR_NEXT = "gelecek|onumuzdeki";

export function turkishDate(text: string): string {
  if (!TURKISH.test(text)) return text;
  let remind = false;
  let t = text.replace(/^(?:(?:bana|bize) )?hatirlat(?:ici|ma|in|iniz)?(?:[: ]+|$)|(?: ?: ?| )(?:(?:bana|bize) )?hatirlat(?:in|iniz)?$/, () => ((remind = true), " "));
  t = t
    // The 15th of the month: "ayın 15'inde", "15'inde".
    .replace(/\bayin (\d{1,2})(?:'?s?[iu](?:nde|ne)?)?\b/, "the $1")
    .replace(/\b(\d{1,2})'s?[iu]nde\b/, "the $1")
    .replace(/\b(\d{4})'?(?:[dt][ae]|y?[ae])\b/, "$1");
  let timed = false;
  t = t.replace(TR_TIME, (all, part: string | undefined, hour: string | undefined, h: string, min: string | undefined, half: string | undefined, ending: string | undefined) => {
    if (timed || !(part || hour || half || ending || (min && all.includes(":"))) || Number(h) > 24 || Number(min ?? 0) > 59) return all;
    timed = true;
    return at(hourOf(Number(h), part ? TR_PARTS[part] : undefined), half ? 30 : Number(min ?? 0));
  });
  t = tidy(t)
    .replace(/\bgece yarisi(?:nda)?\b/, "at midnight")
    .replace(/\bbu (?:aksam|gece)\b/, "tonight")
    .replace(/\bogle(?:n|yin|nleyin)?\b(?!den)/, "at noon")
    .replace(/\b(?:obur gun|yarindan sonra(?:ki gun)?)\b/, "day after tomorrow")
    .replace(/\b(?:evvelsi|evvelki|onceki) gun\b/, "day before yesterday")
    .replace(/\bbugun\b/, "today")
    .replace(/\byarin\b/, "tomorrow")
    .replace(/\bdun\b/, "yesterday")
    .replace(/\b(?:bu )?hafta sonu(?:nda|na)?\b/, "weekend")
    .replace(new RegExp(`\\b(\\d+|${anyOf(TR_NUMBERS)}) (${anyOf(TR_UNITS)}) (sonra(?:ya|si)?|icinde|once(?:si)?)\\b`), (_, n: string, unit: string, way: string) => {
      const count = TR_NUMBERS[n] ?? n;
      return way.startsWith("once") ? `${count} ${TR_UNITS[unit]} ago` : `in ${count} ${TR_UNITS[unit]}`;
    })
    // "Önümüzdeki cuma" is the first one to come, "gelecek cuma" and "haftaya cuma" the one of next week.
    .replace(
      new RegExp(`\\b(?:(gelecek hafta|onumuzdeki hafta|haftaya|gelecek) |(?:bu|onumuzdeki) )?(${anyOf(TR_DAYS)})(?:'?(?:y[aei]|d[ae]|si))?(?: gun(?:u(?:ne|nde)?)?)?\\b`),
      (_, next: string | undefined, day: string) => `${next ? "next " : ""}${TR_DAYS[day]}`,
    )
    .replace(new RegExp(`\\b(?:(?:${TR_NEXT}) hafta|haftaya)\\b`), "next week")
    .replace(new RegExp(`\\b(?:${TR_NEXT}) ay\\b`), "next month")
    .replace(new RegExp(`\\b(?:(?:${TR_NEXT}) (?:yil|sene)|seneye)\\b`), "next year")
    .replace(new RegExp(`\\b(${anyOf(TR_MONTHS)})(?:'?(?:[dt][ae]|y?[ae]))?\\b`), (_, month: string) => TR_MONTHS[month]!)
    .replace(/ (?:icin|kadar|tarihinde)$/, "")
    .replace(/^bu(?= |$)/, "");
  // "Bana yarın hatırlat": who is reminded is no part of the date.
  if (remind) t = t.replace(/\b(?:bana|bize)\b/, "");
  if (!timed) t = t.replace(new RegExp(`(?<=\\S) (${anyOf(TR_PARTS)})$`), (_, part: string) => PART_ALONE[TR_PARTS[part]!]);
  return tidy(`${remind ? "remind " : ""}${t}`);
}

/* ---------- Arabic ---------- */

/** The words of a table, as a folded text has them. */
const folded = <T>(words: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(words).flatMap(([names, value]) => names.split("|").map((name) => [foldText(name), value])));
/** Whole words of Arabic, which `\b` knows nothing of. They are written here as people write them, and compared folded. */
const word = (words: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${foldText(words)})(?![\\p{L}\\p{N}])`, "u");

const AR_DAYS = folded({ الأحد: "sunday", "الاثنين|الإثنين|الاتنين": "monday", "الثلاثاء|الثلاثا|التلاتا": "tuesday", "الأربعاء|الأربعا": "wednesday", الخميس: "thursday", الجمعة: "friday", السبت: "saturday" });
// The names of Egypt and the Gulf, and those of the Levant and Iraq.
const AR_MONTHS = folded({
  "يناير|كانون الثاني": "january",
  "فبراير|شباط": "february",
  "مارس|آذار": "march",
  "أبريل|إبريل|نيسان": "april",
  "مايو|أيار": "may",
  "يونيو|يونيه|حزيران": "june",
  "يوليو|يوليه|تموز": "july",
  "أغسطس|آب": "august",
  "سبتمبر|أيلول": "september",
  "أكتوبر|تشرين الأول": "october",
  "نوفمبر|تشرين الثاني": "november",
  "ديسمبر|كانون الأول": "december",
});
/** One of a thing or more of them, and two. */
const AR_UNITS = folded({ "دقيقة|دقائق": "minutes", "ساعة|ساعات": "hours", "يوم|أيام|يوما": "days", "أسبوع|أسابيع|أسبوعا": "weeks", "شهر|أشهر|شهور|شهرا": "months", "سنة|سنوات|سنين|عام|أعوام": "years" });
const AR_TWO = folded({ "دقيقتين|دقيقتان": "minutes", "ساعتين|ساعتان": "hours", "يومين|يومان": "days", "أسبوعين|أسبوعان": "weeks", "شهرين|شهران": "months", "سنتين|سنتان|عامين": "years" });
// prettier-ignore
const AR_NUMBERS = folded({
  "واحد|واحدة": 1, "اثنين|اثنان": 2, "ثلاثة|ثلاث": 3, "أربعة|أربع": 4, "خمسة|خمس": 5, "ستة|ست": 6, "سبعة|سبع": 7, "ثمانية|ثماني|ثمان": 8, "تسعة|تسع": 9, "عشرة|عشر": 10,
});
/** The hours are counted in ordinals: "الساعة التاسعة" is nine o'clock. */
// prettier-ignore
const AR_HOURS = folded({
  الواحدة: 1, الثانية: 2, الثالثة: 3, الرابعة: 4, الخامسة: 5, السادسة: 6, السابعة: 7, الثامنة: 8, التاسعة: 9, العاشرة: 10, "الحادية عشرة|الحادية عشر": 11, "الثانية عشرة|الثانية عشر": 12,
});
const AR_MINUTES = folded({ "ونصف|والنصف|ونص": 30, "وربع|والربع": 15, "وثلث|والثلث": 20, "إلا ربع|إلا ربعا|إلا الربع": -15, "إلا ثلث|إلا ثلثا|إلا الثلث": -20 });
const AR_PARTS = folded<Part>({
  "صباحا|الصبح|في الصباح|ص|فجرا": "morning",
  "ظهرا|الظهر": "noon",
  "عصرا|العصر|بعد الظهر": "afternoon",
  "مساء|في المساء|المسا|م": "evening",
  "ليلا|بالليل|في الليل": "night",
});
const AR_NEXT = foldText("القادم|القادمة|المقبل|المقبلة|التالي|التالية|الجاي|الجاية");
const HOUR = foldText("الساعة");

const AR_TIME = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${foldText("(?:في تمام|على|عند|في)")} )?(${HOUR} )?(?:(\\d{1,2})(?:[:.](\\d{2}))?|(${anyOf(AR_HOURS)}))(?: (${anyOf(AR_MINUTES)}))?(?: (${anyOf(AR_PARTS)}))?(?![\\p{L}\\p{N}])`,
  "gu",
);
const AR_COUNT = new RegExp(`${word("في|بعد|خلال|قبل|منذ").source} (?:(\\d+|${anyOf(AR_NUMBERS)}) )?(?:(${anyOf(AR_UNITS)})|(${anyOf(AR_TWO)}))(?![\\p{L}\\p{N}])`, "u");
const AGO = word("قبل|منذ");
const AR_DAY = new RegExp(`(?:${word("يوم|هذا|هذه").source} ){0,2}(?<![\\p{L}\\p{N}])(${anyOf(AR_DAYS)})(?: (${AR_NEXT}|${foldText("(?:من )?الأسبوع")} (?:${AR_NEXT})))?(?![\\p{L}\\p{N}])`, "u");
const nextOf = (words: string) => new RegExp(`${word(words).source} (?:${AR_NEXT})(?![\\p{L}\\p{N}])`, "u");
const NEXT_WEEK = nextOf("الأسبوع");
const NEXT_MONTH = nextOf("الشهر");
const NEXT_YEAR = nextOf("السنة|العام");
const AR_MONTH = new RegExp(`(?:${word("من|شهر").source} )?(?<![\\p{L}\\p{N}])(${anyOf(AR_MONTHS)})(?![\\p{L}\\p{N}])`, "u");
/** Whole phrases, in this order: "بعد غد" before "غد". */
const AR_PHRASES: [RegExp, string][] = [
  [word("بعد نصف ساعة|بعد نص ساعة"), "in 30 minutes"],
  [word("بعد ربع ساعة"), "in 15 minutes"],
  [word("منتصف الليل|نصف الليل"), "at midnight"],
  [word("هذه الليلة|الليلة|هذا المساء|مساء اليوم"), "tonight"],
  [word("بعد غد|بعد الغد|بعد بكرة|بعد بكرا"), "day after tomorrow"],
  [word("أول أمس|أول من أمس|قبل أمس|أول البارحة"), "day before yesterday"],
  [word("غدا|الغد|غد|بكرة|بكرا|باكر"), "tomorrow"],
  [word("أمس|البارحة|امبارح|مبارح"), "yesterday"],
  [word("اليوم|الآن"), "today"],
  [word("نهاية هذا الأسبوع|نهاية الأسبوع|الويكند"), "weekend"],
];
const AR_REMIND = new RegExp(`^${foldText("و?(?:ذكرني|ذكريني|ذكرنا|نبهني|فكرني|تذكير)")}(?:[: ]+|$)`, "u");
/** Little words before a date that say nothing more of it: "في 15 نوفمبر", "يوم 15 نوفمبر", "حتى يوم الجمعة". */
const AR_BEFORE = new RegExp(`^(?:${foldText("في|بتاريخ|تاريخ|حتى|قبل|يوم")}) (?=[a-z\\d])`, "u");

export function arabicDate(text: string): string {
  if (!/\p{Script=Arabic}/u.test(text)) return text;
  let remind = false;
  let timed = false;
  let t = text.replace(AR_REMIND, () => ((remind = true), ""));
  for (const [phrase, english] of AR_PHRASES.slice(0, 4)) t = t.replace(phrase, english);
  t = t.replace(AR_TIME, (all, hour: string | undefined, h: string | undefined, min: string | undefined, said: string | undefined, more: string | undefined, part: string | undefined) => {
    if (timed || !(hour || (h && (part || min)))) return all;
    const minutes = Number(min ?? 0) + (more ? AR_MINUTES[more]! : 0);
    const written = h ? Number(h) : AR_HOURS[said!]!;
    if (written > 24 || minutes > 59) return all;
    timed = true;
    const of = hourOf(written, part ? AR_PARTS[part] : undefined);
    return minutes < 0 ? at((of + 23) % 24, 60 + minutes) : at(of, minutes);
  });
  for (const [phrase, english] of AR_PHRASES.slice(4)) t = t.replace(phrase, english);
  t = t
    .replace(AR_COUNT, (all, n: string | undefined, one: string | undefined, two: string | undefined) => {
      const count = two ? 2 : n === undefined ? 1 : (AR_NUMBERS[n] ?? n);
      const unit = two ? AR_TWO[two] : AR_UNITS[one!];
      return AGO.test(all) ? `${count} ${unit} ago` : `in ${count} ${unit}`;
    })
    .replace(AR_DAY, (_, day: string, next: string | undefined) => `${next ? "next " : ""}${AR_DAYS[day]}`)
    .replace(NEXT_WEEK, "next week")
    .replace(NEXT_MONTH, "next month")
    .replace(NEXT_YEAR, "next year")
    .replace(AR_MONTH, (_, month: string) => AR_MONTHS[month]!);
  t = tidy(t);
  if (!timed) t = t.replace(new RegExp(` (${anyOf(AR_PARTS)})$`, "u"), (_, part: string) => PART_ALONE[AR_PARTS[part]!]);
  // "يوم 15" is the 15th.
  t = tidy(t).replace(new RegExp(`^${foldText("يوم")} (\\d{1,2})(?= at |$)`, "u"), "the $1");
  for (let before = ""; before !== t; ) (before = t), (t = t.replace(AR_BEFORE, ""));
  return tidy(`${remind ? "remind " : ""}${t}`);
}

// "assistant" plugin: help about Whispmind itself, for questions about the app ("How do I add a reminder?"). A short
// sheet, help/en.md, in sections, each with a line of words in the app's languages that finds it, and before them
// a list of the app's features. It has its own small index by words, built when the plugin starts and apart from the
// index of the pages: it holds nobody's notes, so it needs no rights check, and its passages are never mixed with theirs.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { TEXTS } from "./client.js";
import { fold, likeness, searchTerms, stem, words } from "./knowledge.js";

/** The help sheet shipped with the plugin. */
export const HELP_FILE = fileURLToPath(new URL("./help/en.md", import.meta.url));
/** The list of features sent with every request, at most (characters). */
export const MAX_FEATURES = 1500;
/** Sections of the help sent with a question, at most, and their length together (characters). */
export const MAX_SECTIONS = 6;
export const MAX_HELP = 8000;
/** The languages of the titles and of the keywords of a section, in this order. */
const LANGUAGES = ["en", "fr", "de", "es", "it", "tr", "ar"];
/** A section is kept when what it adds is worth at least this share of the best one. */
const SHARE = 0.3;
/** What a word counts once a section found before is about it: the next one is for another part of the question. */
const AGAIN = 0.5;
/** A word of a section's keyword line counts this many times more than one of its text, and one of its title this many times. */
const NAMED = 3;
const TITLED = 1.5;
/**
 * How much the number of a section's keywords tells: a word among a few is what the section is about ("weather" in the
 * one on weather conditions), the same word in a long list is one thing of many (the weather widget of the home page).
 */
const FOCUS = 0.3;
/** The share of a question's words that the keywords of the help must hold for it to be about the app. */
const ABOUT = 0.33;

/**
 * Words of a question that say nothing about which part of the app it is about: asking how to do something, in the
 * app's languages, and the app's name.
 */
const NOT_TELLING = new Set(
  words(
    "whispmind app page pages seite seiten página páginas pagina pagine use using make get want need possible possibly please add create set new own work works way does " +
      "faire fais peux pouvoir veux voudrais utiliser possible ajouter ajoute créer crée mettre nouveau nouvelle marche fonctionne " +
      "machen mache möchte will benutzen nutzen verwenden möglich bitte hinzufügen füge hinzu erstellen erstelle anlegen lege " +
      "stelle stellen schalte schalten einschalten ausschalten einrichten neue neuen neues eigene eigenen funktioniert geht gehen gibt man " +
      "hacer hago puedo quiero usar utilizar posible añadir añado agregar agrego crear creo crea nuevo nueva funciona " +
      "fare faccio posso voglio usare utilizzare possibile aggiungere creare imposto nuovo nuova funziona " +
      "uygulama sayfa sayfalar sayfayı yapmak yapabilir yapılır yapabilirim istiyorum kullanmak kullanılır mümkün lütfen ekle eklemek eklerim eklenir " +
      "oluştur oluşturmak oluştururum oluşturulur ayarlarım yeni kendi çalışıyor çalışır " +
      "تطبيق صفحة صفحات استخدام استخدم أستخدم أريد يمكن يمكنني أستطيع ممكن فضلك إضافة أضيف إنشاء أنشئ جديد جديدة خاص يعمل تعمل أعمل طريقة",
  ).map(stem),
);
/** Words for a page: what a question about the app asks for when none of its words tells more ("How do I create a page?"). */
const PAGE = new Set(words("page pages seite seiten página páginas pagina pagine sayfa sayfalar sayfayı صفحة صفحات").map(stem));
/** The section that answers it, by its id. */
const PAGES = "pages-and-the-sidebar";
/** Words of "where do I find…": about searching only when nothing else in the question tells. */
const FINDING = new Set(words("find trouver retrouver finde finden encontrar encuentro trovare trovo bul bulmak bulurum bulabilirim أجد إيجاد العثور").map(stem));
/** Words for "how" that are something else in another language (the French "comment"): left out when they start a question. */
const OPENING = new Set(["comment", "come"].map(stem));

/** What parts a question: the end of a sentence or a clause, and "and" and "or" in the app's languages. */
const PARTS = /[.,;:!?¿¡…()،؛؟\n]+|(?<![\p{L}\p{N}])(?:and|or|et|ou|und|oder|sowie|y|o|u|e|ed|od|ve|veya|ya da|أو|ثم)(?![\p{L}\p{N}])/iu;

/**
 * Ways of asking what the app can do or how, in the app's languages, in a sentence as `spoken` gives it. Some only at its
 * beginning: "come" is "how" in Italian, but not in "Can Anna come?".
 */
const ASKS_APP = new RegExp(
  // Not only `\b`: it sees no words in Arabic letters.
  "(?<![\\p{L}\\p{N}])(?:" +
    [
      "whispmind",
      "(?:how|where) (?:do|can|to|does|could|should|would)",
      "can (?:i|we|you|it|one|people|guests|the app)",
      "is it possible",
      "is there (?:a|any) way",
      "what (?:is|are|does) (?:an?|the app)",
      "^comment",
      "(?:est ce que je|je|on) (?:peux|peut)",
      "(?:puis|peux|peut|pouvons) (?:je|tu|on|nous)",
      "est il possible",
      "ou (?:trouver|puis|peut|se trouve)",
      "qu est ce qu une?",
      "wie (?!hoch|viele?|lange|oft|alt|teuer|weit|gross|war|ist|sind|heiss|sieht)",
      "(?:kann|konnen|darf) (?:ich|man|wir|die app|ein|eine|gaste)",
      "ist es moglich",
      "gibt es (?:eine moglichkeit|einen weg|eine funktion)",
      "wo (?:kann|finde|stelle)",
      "was (?:ist|sind|macht) eine?",
      "^como",
      "(?:puedo|podemos|se puede|pueden)",
      "es posible",
      "donde (?:puedo|se|esta la opcion)",
      "que es una?",
      "^come",
      "(?:posso|possiamo|si puo|possono)",
      "e possibile",
      "dove (?:posso|si|trovo)",
      "cos e una?",
      "what does .+ mean",
      "que signifie",
      "was (?:bedeutet|heisst|bewirkt)",
      "que significa",
      "(?:cosa|che) significa",
      // Turkish asks with the verb: "nasıl eklerim", "paylaşabilir miyim", "mümkün mü"; "nasıl" alone may be "how is …".
      "nasil (?:\\p{L}+ ){0,3}\\p{L}+(?:[aeiu]r[iu]m|[aeiu]r[iu]z|[iu]l[iu]r|[iu]n[iu]r|n[iu]r|r[iu]m|r[iu]z)",
      "\\p{L}+(?:[ae]bil[iu]r|[iu]l[iu]r|n[iu]r) m[iu](?:y[iu]m|y[iu]z|s[iu]n)?",
      "mumkun mu",
      "(?:bir )?(?:yolu|yontemi) var mi",
      "nere(?:de|den|ye) (?:bulurum|bulabilirim|acarim|\\p{L}+[iu]r[iu]m)",
      "ne (?:demek|ise yarar)",
      "nedir",
      // Arabic, folded
      "كيف (?:يمكن(?:ني|نا)?|استطيع|اقدر|اضيف|انشي|اعمل|اشارك|استخدم|احذف|اغير|اضبط|اسوي|يتم|[ان]\\p{L}+)",
      "هل (?:يمكن(?:ني|نا|ه|ها)?|استطيع|اقدر|بامكاني|من الممكن|توجد طريقه|هناك طريقه|في طريقه|يستطيع|يدعم)",
      "اين (?:يمكنني|اجد|استطيع)",
      "ما معني|ماذا (?:يعني|تعني)",
    ].join("|") +
    ")(?:\\b|(?![\\p{L}\\p{N}]))",
  "u",
);
/** "Can…" of anything: about the app when the keywords of the help hold two words of the question at least. */
const ASKS_CAN = /(?<![\p{L}\p{N}])(?:can|could|does|peut|peuvent|kann|konnen|darf|durfen|puede|pueden|puo|possono|\p{L}+[ae]bil[iu]r(?:ler)? m[iu]|يمكن|يستطيع)(?![\p{L}\p{N}])/u;
/** Ways of asking about what one's pages and rows hold rather than about the app. */
const ASKS_NOTES = new RegExp(
  "^(?:(?:which|what|who|when|how (?:many|much|long)|list|show|summari[sz]e|quel(?:le)?s?|qui|quand|combien|montre|liste|resume[rz]?|" +
    "welche[rsn]?|was|wer|wann|wie (?:viele?|hoch|lange)|zeige?|liste|fasse|cuanto?s?|cuantas?|cuales?|quien(?:es)?|cuando|que|muestra|resume|" +
    "qual[ei]?|quant[oiae]|chi|quando|che|cosa|mostra|elenca|riassumi)\\b)" +
    // The verb or the question word of a Turkish sentence may stand anywhere in it.
    "|(?<!\\p{L})(?:hangi(?:leri|si)?|kac(?:ta)?|ne (?:zaman|kadar|var)|kimler?|goster|listele|ozetle)(?!\\p{L})" +
    "|^(?:ما(?! معني)|متي|كم|من|ماذا|اي|اعرض|لخص|اذكر|ارني)(?!\\p{L})",
  "u",
);

/** A question as ASKS_APP and ASKS_NOTES read it: lower case, without accents, one space between words. */
const spoken = (text) =>
  fold(text)
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * The sheet, read: { features, sections: [{ id, title, titles, keywords, text }] }. The text before the first "## "
 * heading (after the "# " title) is the list of features; each section starts with "## Title", then a line "Titles: …"
 * (its title in French, German, Spanish, Italian, Turkish and Arabic between "|") and a line "Keywords: …" (the words of each of the
 * languages between "|"), used to find it and never sent to the model.
 */
export function parseHelp(markdown) {
  const parts = String(markdown ?? "")
    .replace(/\r/g, "")
    .split(/^## +/m);
  const features = (parts.shift() ?? "")
    .replace(/^# .*\n/, "")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  const sections = parts.map((part) => {
    const nl = part.indexOf("\n");
    const title = (nl < 0 ? part : part.slice(0, nl)).trim();
    let keywords = "";
    let titles = [];
    const text = (nl < 0 ? "" : part.slice(nl + 1))
      .replace(/^Titles:(.*)$/m, (_, line) => {
        titles = line.split("|").map((t) => t.trim());
        return "";
      })
      .replace(/^Keywords:(.*)$/m, (_, line) => {
        keywords = line.trim();
        return "";
      })
      .trim();
    return { id: slug(title), title, titles: Object.fromEntries(LANGUAGES.map((l, i) => [l, (i && titles[i - 1]) || title])), keywords, text };
  });
  return { features, sections };
}

/**
 * A passage with the names that the chat itself shows ("New conversation") in the person's language behind the English ones. Those of the app are
 * put there by the core, which has its texts.
 */
const withNames = (text, language) => {
  const own = new Map(language === "en" ? [] : Object.entries(TEXTS.en).flatMap(([key, name]) => (typeof name === "string" && typeof TEXTS[language]?.[key] === "string" ? [[name, TEXTS[language][key]]] : [])));
  return text.replace(/"([^"]{1,60})"/g, (all, name) => (own.has(name) ? `${all} ("${own.get(name)}")` : all));
};

/** An id for a section, from its title: "Views, filters and sorting" → "views-filters-and-sorting". */
const slug = (title) =>
  title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * The help, ready to be searched: `features` (the list sent with every request) and `search(question, { language })`,
 * the sections that answer it, best first: [{ id, title, text, clear }], the title in that language. At most MAX_SECTIONS
 * and MAX_HELP characters; of a question with several parts ("on weekdays or in bad weather, and can it…"), the one that
 * fits each part best comes before any other. A section is found only when a word of the question is in its keyword line,
 * in any form of it (its title holds words such as "page" or "notes", which so many questions do); its titles and text
 * then rank it. A question about the app whose only word is "page" gets the section about pages. `clear` tells the
 * sections that are surely about the question, from those a word led to by chance ("table" in "Summarise the budget
 * table").
 */
export function createHelp({ features, sections }) {
  const index = sections.map((s) => {
    const named = new Set(searchTerms(s.keywords.replace(/\|/g, " . ")).map(stem));
    const titled = new Set(searchTerms(Object.values(s.titles).join(" . ")).map(stem));
    // Without its small words: the English "such" is no "suchen".
    const telling = new Set(searchTerms(s.text));
    const list = words(s.text).filter((w) => telling.has(w)).map(stem);
    const counted = new Map();
    for (const w of list) counted.set(w, (counted.get(w) ?? 0) + 1);
    return { section: s, named, titled, counted, length: list.length };
  });
  const mean = (of) => index.reduce((sum, s) => sum + of(s), 0) / (index.length || 1) || 1;
  const average = mean((s) => s.length);
  const keywords = mean((s) => s.named.size);

  function search(question, { max = MAX_SECTIONS, language = "en" } = {}) {
    const text = String(question ?? "");
    const first = words(text)[0];
    const asksApp = text.split(/[.,;:!?،؛؟\n]+/).some((one) => ASKS_APP.test(spoken(one)));
    const given = ({ id, title, titles, text: said }, clear) => ({ id, title: titles[language] ?? title, text: withNames(said, language), clear });
    const asked = [
      ...new Set(
        searchTerms(text)
          .filter((t, i) => !(i === 0 && t === first && OPENING.has(stem(t))))
          .map(stem),
      ),
    ];
    let terms = asked.filter((t) => !NOT_TELLING.has(t));
    if (!terms.length && asksApp && asked.some((t) => PAGE.has(t))) return sections.filter((s) => s.id === PAGES).map((s) => given(s, true));
    const others = terms.filter((t) => !FINDING.has(t));
    if (others.some((t) => index.some((s) => likeness(t, s.named) > 0))) terms = others;
    if (!terms.length || !index.length) return [];

    const like = index.map((s) => new Map(terms.map((t) => [t, likeness(t, s.named)])));
    // A word found in every section tells little: its weight falls with the number of sections that hold it.
    const weight = new Map(
      terms.map((t) => {
        const n = index.filter((s, i) => like[i].get(t) > 0 || s.counted.has(t)).length;
        return [t, Math.log(1 + (index.length - n + 0.5) / (n + 0.5))];
      }),
    );
    const left = index
      .map((s, i) => {
        const focus = 1 / (1 - FOCUS + FOCUS * (s.named.size / keywords));
        const worth = new Map(
          terms.map((t) => {
            const w = weight.get(t);
            const f = s.counted.get(t) ?? 0;
            const names = NAMED * focus * like[i].get(t) + TITLED * likeness(t, s.titled);
            return [t, w * (names + (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (s.length / average))))];
          }),
        );
        return { section: s.section, named: terms.filter((t) => like[i].get(t) > 0), sure: terms.filter((t) => like[i].get(t) === 1), worth };
      })
      .filter((s) => s.named.length);

    const chosen = [];
    const covered = new Set();
    let length = 0;
    const choose = (s) => {
      left.splice(left.indexOf(s), 1);
      if (chosen.length && length + s.section.text.length > MAX_HELP) return;
      length += s.section.text.length;
      for (const t of s.named) covered.add(t);
      chosen.push(s);
    };
    // What a section is worth for these words: one that a section chosen before is about counts for less.
    const gain = (s, of = terms) => of.reduce((n, t) => n + s.worth.get(t) * (covered.has(t) ? AGAIN : 1), 0);
    const best = (list, of) => list.map((s) => ({ s, gain: gain(s, of) })).sort((a, b) => b.gain - a.gain || gain(b.s) - gain(a.s))[0];

    // First the best one, and for each part of the question the one that fits it best, whatever the others hold: a part
    // said in many words must not hide one said in a single word. A part that no word leads anywhere, only a piece of a
    // compound, has none of its own.
    const firsts = new Set();
    const top = best(left);
    if (top) firsts.add(top.s);
    for (const part of text.split(PARTS)) {
      const own = new Set(searchTerms(part).map(stem));
      const fits = best(
        left.filter((s) => s.sure.some((t) => own.has(t))),
        terms.filter((t) => own.has(t)),
      );
      if (fits) firsts.add(fits.s);
    }
    const least = (top?.gain ?? 0) * SHARE;
    for (const s of [...firsts].sort((a, b) => gain(b) - gain(a)).slice(0, max)) choose(s);
    // Then the one that adds most to them, and so on.
    while (left.length && chosen.length < max) {
      const next = best(left);
      if (next.gain < least || next.gain <= 0) break;
      choose(next.s);
    }

    const said = spoken(text);
    const known = new Set(chosen.flatMap((s) => s.sure));
    const app = (asksApp && covered.size >= terms.length * ABOUT) || (ASKS_CAN.test(said) && known.size >= 2);
    const named = !app && !ASKS_NOTES.test(said);
    return chosen.map(({ section, sure }) => given(section, app || (named && sure.length >= 2)));
  }

  return { features: features.slice(0, MAX_FEATURES), size: sections.length, search };
}

/** The help shipped with the plugin, or null when its file can't be read (the chat then goes without it). */
export function loadHelp(file = HELP_FILE, warn = () => {}) {
  try {
    return createHelp(parseHelp(fs.readFileSync(file, "utf8")));
  } catch (e) {
    warn(`help not loaded: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

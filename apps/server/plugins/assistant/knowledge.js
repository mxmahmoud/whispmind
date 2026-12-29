// "assistant" plugin: the index behind questions on everything one can read. Pages are cut into passages, kept in
// the plugin's folder with, when the administrator chose a service for it, a vector of each passage's meaning
// (embeddings). A question finds the passages closest to it, by words and by meaning, among the pages its author may
// read; the model answers from them and cites the pages.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

/** Services that compute embeddings: their default address and model. */
export const EMBEDDERS = {
  ollama: { name: "Ollama", url: "http://localhost:11434", model: "nomic-embed-text", key: false },
  openai: { name: "OpenAI", url: "https://api.openai.com/v1", model: "text-embedding-3-small", key: true },
  mistral: { name: "Mistral AI", url: "https://api.mistral.ai/v1", model: "mistral-embed", key: true },
  voyage: { name: "Voyage AI", url: "https://api.voyageai.com/v1", model: "voyage-4", key: true },
};

/** Length of a passage (characters), and how many a page gives at most. */
export const CHUNK = 1200;
const MAX_CHUNKS = 60;
/** Passages sent with a question, and their total length at most. */
export const MAX_SOURCES_CHUNKS = 10;
export const MAX_CONTEXT = 14_000;
/** Databases whose rows go with one question, at most, and the length of their texts together (of MAX_CONTEXT). */
export const MAX_DATABASES = 3;
const MAX_TABLES = 9_000;
/** The length of the rows of one that is only shown on a page found: the question may be about the rest of the page. */
const SHOWN_TABLE = 3_000;
/** A database is kept when it scores at least this share of the best one. */
const NAMED_SHARE = 0.35;
/** From this many databases on, a column or an option that more than half of them have ("status") names none of them. */
const MANY = 4;
/** How much more a word of a database's title tells than one of its views, columns or options. */
const TITLED = 3;
/** What a database is worth because the search led to it, beside its names (1 for the best named one). */
const LED_TO = 0.6;
/** Stands for the rows of a database that was found but not read: it must not pass for an empty one. */
const NOT_READ = "(A database. Its rows weren't read for this question.)";
/**
 * A passage found by words is kept when it scores at least this share of the best one the person may read; by
 * meaning, the closest passage is always somewhat close, so only those nearly as close as it are kept.
 */
const FLOOR = 0.2;
const NEAR = 0.8;
/** Passages kept from each search (by words, by meaning) before they are merged. */
const PER_LIST = 80;
/**
 * Pages whose rights are asked about at once, best passages first; the next ones only while more passages are wanted. All
 * of them, if need be: with a bound, pages a person may not read would keep theirs from being found.
 */
const CHECKED_AT_ONCE = 500;
/** Passages embedded per request. */
const BATCH = 32;
/**
 * The time the service has to answer (ms): a batch of passages to index, and a question, which someone waits for (by
 * words alone when the service is late). A model on a server of one's own may have to be loaded first; it still answers
 * before a proxy on the way gives up (Nginx waits 60 s by default).
 */
const INDEX_MS = 120_000;
const QUERY_MS = 15_000;
const QUERY_OWN_MS = 45_000;
/** After a question the service didn't answer, how long the search by meaning is left out (ms). */
const QUERY_REST = 60_000;
/** After a batch that failed, how long indexing waits: twice as long each time in a row, up to the second (ms). */
const INDEX_REST = 30_000;
const INDEX_REST_MOST = 15 * 60_000;
const FORMAT = 1;

/** Cuts a page's text into passages of about CHUNK characters, at paragraph (else sentence, else word) boundaries. */
export function chunkText(text) {
  const clean = String(text ?? "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!clean) return [];
  const pieces = [];
  for (const para of clean.split(/\n\n/)) {
    if (para.length <= CHUNK) {
      pieces.push(para);
      continue;
    }
    // A long paragraph: by sentences, and a sentence longer than a passage by words.
    let current = "";
    for (const sentence of para.split(/(?<=[.!?…])\s+/)) {
      const parts = sentence.length > CHUNK ? sentence.match(new RegExp(`[\\s\\S]{1,${CHUNK}}(?=\\s|$)|[\\s\\S]{1,${CHUNK}}`, "g")) : [sentence];
      for (const part of parts) {
        if (current && current.length + part.length + 1 > CHUNK) {
          pieces.push(current);
          current = "";
        }
        current = current ? `${current} ${part}` : part;
      }
    }
    if (current) pieces.push(current);
  }
  // Short paragraphs are put together.
  const chunks = [];
  let current = "";
  for (const p of pieces) {
    if (current && current.length + p.length + 2 > CHUNK) {
      chunks.push(current);
      current = "";
      if (chunks.length >= MAX_CHUNKS) return chunks;
    }
    current = current ? `${current}\n\n${p}` : p;
  }
  if (current && chunks.length < MAX_CHUNKS) chunks.push(current);
  return chunks;
}

/** Accents, and what Arabic writes on and between its letters: vowel signs, the hamza, the stretching line. */
const MARKS = /[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g;
/** Letters that people type for one another: the Turkish "ı", the Arabic "ى" and "ة" (as foldText does in the app). */
const ALIKE = { ı: "i", ى: "ي", ة: "ه", ٱ: "ا" };
const alike = (text) => text.toLowerCase().replace(/[ıىةٱ]/g, (letter) => ALIKE[letter]);
/** A text as words are compared: lower case, without accents. */
export const fold = (text) => alike(String(text ?? "").normalize("NFD").replace(MARKS, ""));
/** An Arabic word without its article and the "and", "in" or "for" written onto that: "والتقويم" and "تقويم" are one word. */
const bare = (word) => word.replace(/^(?:[وف]?(?:ال|بال|كال)|و?لل)(?=\p{L}{3})/u, "");

/** The words of a text, lower case and without accents. */
function tokens(text) {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .map(bare)
    .filter((w) => w.length > 1 && w.length < 40);
}

/** A word without its plural "s". */
const singular = (w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

/** Words of a text for the search by words: lower case, without accents, a plural "s" dropped. */
export function words(text) {
  return tokens(text).map(singular);
}

/**
 * Words that say nothing about what a question is about (articles, prepositions, pronouns, auxiliaries, question
 * words) in the app's languages: a passage isn't found for holding "the", "dans" or "quando". Words that also
 * name something, in their language or another of the five ("car", "war", "hat", "son", "été", "may", "ai", "mes",
 * "ans"…), are left out of the list. They are compared before a plural "s" is dropped: "mais" (but) stays apart from
 * "mai" (May), "dans" (in) from "Dan". One list for each language, which also tells the language of a question: a word
 * of several languages stands in each of them.
 */
const SMALL_WORDS = [
  [
    // English
    "the an and or but of to in on at for from by with about as into is are was were be been being am do does did",
    "have has had this that these those it its they them their there here what which who whom whose when where why how",
    "can could should would will shall might must not if then than so such you we me my your yours our ours his her",
    "hers us theirs any some per",
  ],
  [
    // French
    "le la les un une des du de au aux et ou mais donc ni en dans sur sous pour par avec sans chez vers entre depuis",
    "est sont était étaient être suis ont avait avons avez ce cet cette ces ça cela ceci il elle ils elles on nous vous",
    "je tu te se moi toi lui eux leur leurs mon ma ta tes sa ses notre nos votre vos que qu qui quoi dont où quand",
    "lorsque pourquoi combien comme quel quelle quels quelles lequel laquelle lesquels lesquelles ne pas très aussi si me",
    "as es non ci",
  ],
  [
    // German
    "der die das den dem ein eine einen einem einer eines und oder aber doch denn von vom zu zum zur im ins am auf aus",
    "bei beim mit nach unter für durch gegen ohne seit vor während wegen zwischen um ist sind sein bist seid gewesen",
    "haben hatte hatten wird werden wurde wurden kann können soll sollen muss müssen dies diese dieser dieses diesem",
    "diesen er sie wir ihr ich du mich dich sich mir dir uns euch mein dein unser was wer wen wem wo wann wie warum",
    "wieso welche welcher welches welchen nicht kein keine keines auch noch nur schon als dass ob wenn in an so was",
    "es des da her will los",
  ],
  [
    // Spanish
    "el los las una unos unas pero del al en con sin por para sobre desde hasta hacia según tras es eran ser sido",
    "estar está están estaba fue fueron ha han hay había este esta estos estas ese esa esos esas esto eso lo yo él",
    "ella ellos ellas nosotros vosotros usted ustedes mi mis tus su sus nuestro nuestra nuestros nuestras qué quien",
    "quién quienes cual cuál cuales cuándo cuando dónde donde cómo como cuánto cuanto cuánta cuántos cuántas porque",
    "sí también más muy ya la de un en que se si le les te me tu ti nos vos has uno ni entre cosa tres",
  ],
  [
    // Italian
    "gli uno ma di per fra dello della dei degli delle allo alla agli alle da dal dallo dalla dai dagli dalle nel",
    "nello nella nei negli nelle sul sullo sulla sui sugli sulle coi tra sono siamo erano essere ho hai hanno abbiamo",
    "avete aveva questo questa questi queste quello quella quelli quelle ci ti vi li io lei noi voi loro mio tuo tua",
    "suo sua nostro che chi cui cosa qual quale quali quando perché quanto quanti quanta non anche più molto già",
    "la le il lo un una con in si se te me del al su mi tu lui ha so sa ne ce qui quel",
  ],
  [
    // Turkish, without "on" (ten), "var" and "kim"; for "ben", "size" and the like see TURKISH_ONLY
    "bir ve veya için gibi kadar fakat ancak bu şu bunu şunu bunlar şunlar siz bana bize",
    "onu ona benim senin bizim sizin mı mi mu mü mıdır midir ne neler nedir nasıl neden niçin niye nerede nereye nereden",
    "hangi hangisi kaç kaçta zaman değil daha çok en da de her hiç bütün olan olarak oldu olur olduğu sonra",
  ],
  [
    // Arabic; words of one letter are left out anyway
    "في من إلى على عن مع أو ثم لكن بل هذا هذه ذلك تلك هؤلاء هو هي هم نحن أنا أنت أنتم الذي التي الذين كان كانت يكون تكون",
    "ما ماذا متى أين كيف كم هل لماذا أي أية لا لم لن ليس ليست قد كل بعض عند لدي لديك عندي عندك لي لك له لها بها به فيه",
    "فيها منه منها إن أن أنه أنها إذا حتى بين بعد قبل غير فقط أيضا وهو وهي شو وين ليش",
  ],
].map((lines) => new Set(tokens(lines.join(" "))));
/** The places of German and Turkish among them. */
const GERMAN = 2;
const TURKISH = 5;
const STOP_WORDS = new Set(SMALL_WORDS.flatMap((list) => [...list]));

/** Small words of Turkish that name something in another language, as Ben, the size or the German KI (AI): they are left out only of a Turkish question. */
const TURKISH_ONLY = new Set(tokens("ben sen biz sana size ama önce ki ile"));

/** How many different small words of each language a question holds, in the order of SMALL_WORDS. */
function smallWordsOf(question) {
  const said = [...new Set(tokens(question))];
  return SMALL_WORDS.map((list) => said.filter((w) => list.has(w)).length);
}

/** Whether a question holds more small words of Turkish than of any other language. */
const isTurkish = (question) => smallWordsOf(question).every((n, i, all) => i === TURKISH || n < all[TURKISH]);

/**
 * The languages a question can be in, in the order of SMALL_WORDS: true for each of them unless another one has two more
 * of its small words at least. "Quand se termine le bail ?" is French, so its "termine" is no German appointment. One
 * word more doesn't tell, it can stand in a name: "Show invoices of Café de la Paix" is English.
 */
function languagesOf(question) {
  const counts = smallWordsOf(question);
  const most = Math.max(...counts);
  return counts.map((n) => most - n < 2);
}

/**
 * Words of the list that also name something in one of the languages, and the words after which they can only
 * be that name: "le but" (the goal, in French), "the will", "a sin", "the die". Not "die" after "an" or "her",
 * German words too: "an die Bank", "hin und her die Akten".
 */
const ENGLISH_ARTICLES = new Set(["the", "a", "my", "your", "his", "her", "its", "our", "their"]);
const NAMED_AFTER = new Map([
  ["but", new Set(["le", "un", "du", "au", "ce", "cet", "mon", "ton", "son", "notre", "votre", "leur", "quel", "sans", "a"])],
  ["will", ENGLISH_ARTICLES],
  ["sin", ENGLISH_ARTICLES],
  ["die", new Set(["the", "a", "my", "your", "his", "its", "our", "their"])],
]);

/**
 * The words of a question that say what it is about; all of them when it has no other. A small word counts when it
 * names something: written in capitals (IT, US, WHO) in a question that isn't, or right after an article (le but),
 * in the same clause ("my son, but" isn't "son but").
 */
export function searchTerms(question) {
  const text = String(question ?? "");
  const shouted = !/\p{Ll}/u.test(text);
  const all = [];
  const telling = [];
  let before = "";
  // As in tokens(), the case kept: capitals tell a name. Each word comes with what stands before it.
  const pieces = text
    .normalize("NFD")
    .replace(MARKS, "")
    .matchAll(/([^\p{L}\p{N}]*)([\p{L}\p{N}]+)/gu);
  for (const [, gap, raw] of pieces) {
    if (/[.,;:!?¿¡…،؛؟]/u.test(gap)) before = "";
    const w = bare(alike(raw));
    if (w.length > 1 && w.length < 40) {
      all.push(w);
      const named = (!shouted && raw === raw.toUpperCase() && raw !== w) || !!NAMED_AFTER.get(w)?.has(before);
      const small = STOP_WORDS.has(w) || (TURKISH_ONLY.has(w) && isTurkish(text));
      if (!small || named) telling.push(w);
    }
    before = w;
  }
  return [...new Set((telling.length ? telling : all).map(singular))];
}

/** Endings of plurals, cases and verbs in the European languages, the longest first; Turkish has too many of them. */
const ENDINGS = ["ern", "ing", "en", "er", "em", "es", "ed", "a", "e", "i", "o", "s", "n", "x"];

/**
 * A word (as `words` gives it) without its endings, to tell the forms of a word together: Automation, Automationen and
 * Automations; fattura and fatture; partager, partage and partagée. Rough on purpose: only to be compared with others.
 */
export function stem(word) {
  // Arabic: only the alef of "تذكيرًا" ("a reminder", as an object) goes.
  if (/^\p{Script=Arabic}+$/u.test(word)) return word.length > 4 && word.endsWith("ا") ? word.slice(0, -1) : word;
  let w = word;
  for (;;) {
    const ending = ENDINGS.find((e) => w.endsWith(e) && w.length - e.length >= 4);
    if (!ending) return w;
    w = w.slice(0, -ending.length);
  }
}

/** The shortest word looked for in a longer one, and what the longer one has more at least. */
const PART = 5;
const REST = 4;
/**
 * Whether one of two stems begins or ends the other, as the parts of a German compound do ("rechnung" in
 * "stromrechnung", "wetter" in "wetterbericht"): long enough not to find "form" in "information".
 */
export function compound(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= PART && long.length - short.length >= REST && (long.startsWith(short) || long.endsWith(short));
}

/** How well a word of a question matches one of some stems: 1 for the same word, half for a part of a compound, else 0. */
export function likeness(term, stems) {
  if (stems.has(term)) return 1;
  if (term.length >= PART) for (const s of stems) if (compound(term, s)) return 0.5;
  return 0;
}

/**
 * What databases are commonly called, in the app's languages (English | French | German | Spanish | Italian | Turkish |
 * Arabic): a question about "tasks" finds the database "Aufgaben". Only for choosing databases, by their titles. The words of one
 * line mean the same; those of the lines beside it nearly do, and count when no title holds one of the first. Every form
 * of a word is given, without a plural "s" ("rendez" for "rendez-vous", whose "vous" is a small word), and the English
 * words that others use too ("Welche Tasks", "quali meeting"). Not "todo": it is the Spanish word for "all".
 */
const SAME_THINGS = [
  ["task | tâche | Aufgabe Aufgaben Task | tarea | attività compito compiti task | görev görevler görevlerim yapılacak yapılacaklar | مهمة مهام مهماتي مهامي"],
  [
    "payment | paiement | Zahlung Zahlungen | pago | pagamento pagamenti | ödeme ödemeler ödemelerim | دفعة دفعات مدفوعات",
    "bill invoice | facture | Rechnung Rechnungen | factura recibo | fattura fatture bolletta bollette | fatura faturalar faturalarım | فاتورة فواتير",
  ],
  [
    "appointment | rendez rdv | Termin Termine Terminen | cita | appuntamento appuntamenti | randevu randevular randevum randevularım | موعد مواعيد مواعيدي",
    "meeting | réunion meeting | Besprechung Besprechungen Sitzung Sitzungen Meeting | reunión reuniones | riunione riunioni meeting | toplantı toplantılar toplantım toplantılarım | اجتماع اجتماعات",
    "event | événement évènement | Veranstaltung Veranstaltungen Ereignis Ereignisse Event | evento | evento eventi | etkinlik etkinlikler | فعالية فعاليات حدث أحداث",
    "calendar | calendrier agenda | Kalender Kalendern | calendario agenda | calendario calendari agenda | takvim takvimde takvimim ajanda | تقويم رزنامة",
  ],
  ["contact | contact | Kontakt Kontakte Kontakten | contacto | contatto contatti | kişi kişiler rehber | جهات"],
  ["customer client | client | Kunde Kunden | cliente | cliente clienti | müşteri müşteriler | عميل عملاء زبون زبائن"],
  ["project | projet | Projekt Projekte Projekten | proyecto | progetto progetti | proje projeler projelerim | مشروع مشاريع مشاريعي"],
  ["note | note | Notiz Notizen | nota | nota note | not notlar notlarım | ملاحظة ملاحظات ملاحظاتي"],
  ["idea | idée | Idee Ideen | idea | idea idee | fikir fikirler | فكرة أفكار"],
  ["shopping grocery groceries | course achat | Einkauf Einkäufe Einkäufen | compra | spesa acquisto acquisti | alışveriş alışverişi market | مشتريات تسوق مقاضي"],
  ["expense | dépense | Ausgabe Ausgaben | gasto | spesa spese | gider giderler masraf harcama harcamalar | مصروف مصاريف مصروفات نفقات"],
  ["trip travel | voyage | Reise Reisen | viaje | viaggio viaggi | gezi geziler seyahat seyahatler yolculuk | رحلة رحلات سفر"],
  ["recipe | recette | Rezept Rezepte Rezepten | receta | ricetta ricette | tarif tarifler yemek | وصفة وصفات"],
].map((lines) => lines.map((line) => line.split("|").map(words)));
/** What such a word counts in a title, beside the very word of the question; and one that only nearly means the same. */
const SAME = 0.9;
const RELATED = 0.7;

/**
 * For a word of a question in these languages (languagesOf): the words that mean the same, and those that nearly do. A
 * German compound is what its end says: "Zahnarzttermin" is a "Termin".
 */
function sameThings(word, languages) {
  const same = new Set();
  const related = new Set();
  const holds = (forms, i) => languages[i] && forms.some((form) => word === form || (i === GERMAN && word.endsWith(form) && compound(word, form)));
  for (const lines of SAME_THINGS) {
    const own = lines.filter((line) => line.some(holds));
    if (own.length) for (const line of lines) for (const form of line.flat()) (own.includes(line) ? same : related).add(form);
  }
  return { same: [...same], related: [...related] };
}

/**
 * The databases a question names, best first: [{ id, score }], 1 for the best one. The words of the question are looked
 * for in the names of each (its title above all, also in another of the app's languages: SAME_THINGS; its views, columns
 * and options); a word that many databases hold ("status") tells little.
 */
export function namedDatabases(question, databases) {
  const languages = languagesOf(question);
  const terms = new Map(searchTerms(question).map((w) => [stem(w), w]));
  const names = databases.map((d) => ({
    id: d.id,
    title: new Set(words(d.title).map(stem)),
    titled: new Set(words(d.title)),
    others: new Set(words([...d.views, ...d.columns, ...d.options].join("\n")).map(stem)),
  }));
  const scores = new Map();
  for (const [t, word] of terms) {
    const { same, related } = sameThings(word, languages);
    const called = (d, forms) => Math.max(0, ...forms.map((form) => likeness(form, d.titled)));
    const found = names.map((d) => ({ d, title: Math.max(likeness(t, d.title), SAME * called(d, same)), other: likeness(t, d.others) }));
    if (related.length && !found.some((h) => h.title > 0)) for (const h of found) h.title = RELATED * called(h.d, related);
    const common = names.length >= MANY && found.filter((h) => h.other > 0).length > names.length / 2;
    const hits = found.map((h) => ({ id: h.d.id, like: Math.max(TITLED * h.title, common ? 0 : h.other) })).filter((h) => h.like > 0);
    const weight = Math.log(1 + (names.length - hits.length + 0.5) / (hits.length + 0.5));
    for (const h of hits) scores.set(h.id, (scores.get(h.id) ?? 0) + h.like * weight);
  }
  return nearBest(scores);
}

/** The best scores first, without those far behind: [{ id, score }], 1 for the best one. */
function nearBest(scores) {
  const found = [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
  const best = found[0]?.score ?? 0;
  return found.filter((f) => f.score >= best * NAMED_SHARE).map((f) => ({ id: f.id, score: f.score / best }));
}

/** A date as the model reads it: 2027-03-04 (the server's day). */
function day(ms) {
  const d = new Date(Number(ms));
  if (!Number.isFinite(d.getTime()) || d.getTime() <= 0) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const toBase64 = (vector) => Buffer.from(new Float32Array(vector).buffer).toString("base64");
const fromBase64 = (s) => {
  const b = Buffer.from(s, "base64");
  return new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
};

function normalize(v) {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n;
  return out;
}

function dot(a, b) {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

/** A text without this key, whatever the service put around it: it becomes dots, as in what the model's service says. */
const withoutKey = (text, key) => (typeof key === "string" && key.length >= 4 ? text.split(key).join("•••") : text);

/**
 * Asks the chosen service for the embeddings of some texts ("document" when indexing, "query" for a question).
 * Returns one vector per text. `signal` stops the request; a question is given less time than a batch to index (see
 * QUERY_MS). What it throws is shown to administrators and written to the log: a service may repeat the key it was
 * sent, which never shows there.
 */
export async function embed(whispmind, cfg, texts, kind, signal) {
  const service = EMBEDDERS[cfg.service];
  let url;
  let payload;
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (cfg.service === "ollama") {
    url = `${cfg.base}/api/embed`;
    payload = { model: cfg.model, input: texts };
  } else {
    url = `${cfg.base}/embeddings`;
    payload = { model: cfg.model, input: texts };
    if (cfg.service === "voyage") payload.input_type = kind;
    if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  }
  const res = await whispmind.net.request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    allowPrivate: cfg.private,
    timeoutMs: kind === "query" ? (cfg.private ? QUERY_OWN_MS : QUERY_MS) : INDEX_MS,
    maxBytes: 64 * 1024 * 1024,
    signal,
  });
  const raw = res.body ? res.body.toString("utf8") : "";
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch {
    // Said below.
  }
  if (!res.ok) {
    const message = json?.error?.message ?? json?.error ?? json?.detail ?? json?.message;
    throw new Error(typeof message === "string" && message ? `${withoutKey(message, cfg.apiKey)} (HTTP ${res.status})` : `HTTP ${res.status}`);
  }
  const vectors =
    cfg.service === "ollama"
      ? json?.embeddings
      : json?.data
          ?.slice()
          .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
          .map((d) => d.embedding);
  if (!Array.isArray(vectors) || vectors.length !== texts.length || !vectors.every((v) => Array.isArray(v) && v.length)) {
    throw new Error(`${service?.name ?? cfg.service}: unexpected answer`);
  }
  return vectors.map((v) => normalize(v));
}

/**
 * The index: passages of every page, and their vectors when a service computes them. Kept in memory and in a file
 * of the plugin's folder; brought up to date by `step()`, called every few seconds.
 */
export function createKnowledge(whispmind, cfg) {
  const file = path.join(whispmind.dataDir, "knowledge.json");
  // What the vectors were computed with: another service or model starts them again.
  const signature = cfg ? `${cfg.service}:${cfg.model}:${cfg.base}` : "";
  /** pageId → { title, icon, kind, workspaceId, parentId, updatedAt, hash, chunks: [{ text, words: Map, length, vector? }] } */
  const pages = new Map();
  let cursor = null;
  let lastFull = 0;
  let dirty = false;
  let error = null;
  let busy = false;
  // Both waits are on the clock that only moves forward (performance.now): setting the server's clock doesn't change them.
  /** Batches that failed in a row, and when the service is asked for vectors again. */
  let failures = 0;
  let indexAfter = 0;
  /** Until when questions are answered by words alone, and what the service said to the last one it was asked. */
  let meaningAfter = 0;
  let meaningSaid = null;

  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (saved.format === FORMAT) {
      cursor = saved.cursor ?? null;
      lastFull = saved.lastFull ?? 0;
      const sameVectors = saved.signature === signature;
      for (const [id, p] of Object.entries(saved.pages ?? {})) {
        // An index written before pages knew where they are: every page is read again at the first round.
        if (p.parentId === undefined) lastFull = 0;
        pages.set(id, {
          ...p,
          chunks: p.chunks.map((c) => ({ ...counted(c.text, p.title), vector: sameVectors && c.vector ? fromBase64(c.vector) : null })),
        });
      }
    }
  } catch {
    // No index yet: built from the start.
  }

  function counted(text, title) {
    // The title counts twice: a page is first of all about what it is called.
    const list = words(`${title}\n${title}\n${text}`);
    const map = new Map();
    for (const w of list) map.set(w, (map.get(w) ?? 0) + 1);
    return { text, words: map, length: list.length };
  }

  function save() {
    if (!dirty) return;
    const out = {};
    for (const [id, p] of pages) {
      out[id] = {
        title: p.title,
        icon: p.icon,
        kind: p.kind,
        workspaceId: p.workspaceId,
        parentId: p.parentId ?? null,
        updatedAt: p.updatedAt,
        hash: p.hash,
        chunks: p.chunks.map((c) => ({ text: c.text, ...(c.vector ? { vector: toBase64(c.vector) } : {}) })),
      };
    }
    try {
      fs.mkdirSync(whispmind.dataDir, { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ format: FORMAT, signature, cursor, lastFull, pages: out }));
      fs.renameSync(tmp, file);
      dirty = false;
    } catch (e) {
      whispmind.log.warn(`index not saved: ${e instanceof Error ? e.message : e}`);
    }
  }

  function put(page) {
    const text = page.text ?? "";
    const hash = createHash("sha1").update(`${page.title}\n${text}`).digest("base64");
    const known = pages.get(page.id);
    if (known && known.hash === hash) {
      if (known.parentId !== (page.parentId ?? null)) dirty = true;
      known.updatedAt = page.updatedAt;
      known.icon = page.icon;
      known.parentId = page.parentId ?? null;
      return;
    }
    const chunks = chunkText(text);
    // A page with a title only is still found by it.
    if (!chunks.length && page.title.trim()) chunks.push("");
    pages.set(page.id, {
      title: page.title,
      icon: page.icon ?? null,
      kind: page.kind,
      workspaceId: page.workspaceId,
      parentId: page.parentId ?? null,
      updatedAt: page.updatedAt,
      hash,
      chunks: chunks.map((c) => ({ ...counted(c, page.title), vector: null })),
    });
    dirty = true;
  }

  /** Passages still waiting for their vector. */
  function waiting(max) {
    const out = [];
    if (!cfg) return out;
    for (const [id, p] of pages) {
      for (const c of p.chunks) {
        if (!c.vector) out.push({ id, title: p.title, chunk: c });
        if (out.length >= max) return out;
      }
    }
    return out;
  }

  /** New and changed pages, and now and then the trash: quick, nothing leaves the server. */
  function sync() {
    for (let round = 0; round < 20; round++) {
      const changed = whispmind.content.changed(cursor, 500);
      for (const p of changed) put(p);
      if (changed.length) {
        const last = changed[changed.length - 1];
        cursor = { updatedAt: last.updatedAt, id: last.id };
        dirty = true;
      }
      if (changed.length < 500) break;
    }
    // Pages put in the trash, or changed without their date moving: checked again every hour.
    if (Date.now() - lastFull > 3_600_000) {
      const live = new Set(whispmind.content.ids());
      for (const id of [...pages.keys()]) {
        if (!live.has(id)) {
          pages.delete(id);
          dirty = true;
        }
      }
      let after = null;
      for (;;) {
        const batch = whispmind.content.changed(after, 1000);
        for (const p of batch) put(p);
        if (batch.length < 1000) break;
        after = { updatedAt: batch[batch.length - 1].updatedAt, id: batch[batch.length - 1].id };
      }
      lastFull = Date.now();
      dirty = true;
    }
  }

  /**
   * One round of work: the pages, then a few batches of vectors (one round at a time). A service that failed is left
   * alone for a while, longer each time: the same batch isn't sent to it every few seconds.
   */
  async function step({ embed: withVectors = true } = {}) {
    sync();
    if (!cfg || !withVectors || busy || performance.now() < indexAfter) return save();
    busy = true;
    try {
      for (let round = 0; round < 8; round++) {
        const todo = waiting(BATCH);
        if (!todo.length) break;
        try {
          const vectors = await embed(
            whispmind,
            cfg,
            todo.map((t) => `${t.title}\n${t.chunk.text}`.slice(0, 4000)),
            "document",
          );
          todo.forEach((t, i) => (t.chunk.vector = vectors[i]));
          error = null;
          failures = 0;
          dirty = true;
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
          indexAfter = performance.now() + Math.min(INDEX_REST_MOST, INDEX_REST * 2 ** failures++);
          break;
        }
      }
    } finally {
      busy = false;
      save();
    }
  }

  function status() {
    sync();
    let chunks = 0;
    let vectors = 0;
    for (const p of pages.values()) {
      chunks += p.chunks.length;
      for (const c of p.chunks) if (c.vector) vectors++;
    }
    return { pages: pages.size, chunks, vectors, meaning: !!cfg, ready: !cfg || vectors >= chunks, error };
  }

  /** When a page was last changed. */
  const changedAt = (id) => Number(pages.get(id)?.updatedAt) || 0;
  /** Best first; between two passages as good, the page changed last first. */
  const better = (a, b) => b.score - a.score || changedAt(b.id) - changedAt(a.id);

  /**
   * Passages by words (BM25), best first: [{ id, chunk, score }], of every page (the rights are checked by `search`).
   * Only the words that say what the question is about count.
   */
  function byWords(question) {
    const terms = searchTerms(question);
    if (!terms.length) return [];
    let total = 0;
    let count = 0;
    const df = new Map(terms.map((t) => [t, 0]));
    for (const p of pages.values()) {
      for (const c of p.chunks) {
        total += c.length;
        count++;
        for (const t of terms) if (c.words.has(t)) df.set(t, df.get(t) + 1);
      }
    }
    if (!count) return [];
    const avg = total / count || 1;
    const idf = new Map(terms.map((t) => [t, Math.log(1 + (count - df.get(t) + 0.5) / (df.get(t) + 0.5))]));
    const found = [];
    for (const [id, p] of pages) {
      for (const c of p.chunks) {
        let score = 0;
        for (const t of terms) {
          const f = c.words.get(t);
          if (!f) continue;
          score += (idf.get(t) * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (c.length / avg)));
        }
        if (score > 0) found.push({ id, chunk: c, score });
      }
    }
    return found.sort(better);
  }

  /** Passages by meaning, closest first, of every page (the rights are checked by `search`). */
  async function byMeaning(question, signal) {
    if (!cfg) return [];
    const [q] = await embed(whispmind, cfg, [question.slice(0, 4000)], "query", signal);
    const found = [];
    for (const [id, p] of pages) for (const c of p.chunks) if (c.vector) found.push({ id, chunk: c, score: dot(q, c.vector) });
    return found.sort(better);
  }

  /**
   * The first passages of a list that the person may read, without those far behind the best of them (below `share`
   * of its score): what the pages they may not read hold changes nothing in what they get. `may` holds what is known of
   * the pages, and `ask` finds it out for the pages from a place of the list on.
   */
  async function kept(found, share, may, ask) {
    const out = [];
    let least = 0;
    for (const [i, hit] of found.entries()) {
      if (!may.has(hit.id)) await ask(found, i);
      if (!may.get(hit.id)) continue;
      if (!out.length) least = hit.score * share;
      else if (hit.score < least) break;
      out.push(hit);
      if (out.length >= PER_LIST) break;
    }
    return out;
  }

  /**
   * The passages to answer a question with, from pages the user may read: both lists merged by rank (reciprocal rank
   * fusion), between two as good the page changed last first, a few per page. Returns
   * { sources: [{ n, id, title, icon, kind, in? }], passages: [{ n, title, in, updated, text }], meaningError }:
   * `in` is the title of the database or page it belongs to, given only when the user may read that one too. `within`
   * keeps to a page and what is under it now; `signal` stops the search by meaning. After a question the service didn't
   * answer, the next ones don't wait for it either: for QUERY_REST they are answered by words, with the same `meaningError`.
   */
  async function search(userId, question, { within, signal } = {}) {
    let closest = [];
    let meaningError = null;
    if (performance.now() < meaningAfter) meaningError = meaningSaid;
    else {
      try {
        closest = await byMeaning(question, signal);
      } catch (e) {
        meaningError = e instanceof Error ? e.message : String(e);
        // A search that was stopped says nothing about the service.
        if (!signal?.aborted) {
          meaningAfter = performance.now() + QUERY_REST;
          meaningSaid = meaningError;
        }
      }
    }
    // Only what the person may read, checked now (rights change without the page being written), and before any
    // passage is left out for being far behind the best one.
    const may = new Map();
    // Where the pages are is asked now too: a page moved doesn't count as changed, the index hears of it an hour late.
    const scope = within ? new Set(whispmind.pages.within(within)) : null;
    const ask = async (found, at) => {
      // Rarely more than once. Where a word is in most pages of others, the server answers other people in between.
      if (may.size >= CHECKED_AT_ONCE) await new Promise((resolve) => setImmediate(resolve));
      const next = new Set();
      for (let i = at; i < found.length && next.size < CHECKED_AT_ONCE; i++) if (!may.has(found[i].id)) next.add(found[i].id);
      const yes = new Set(whispmind.pages.readable(userId, [...next].filter((id) => pages.has(id) && (!scope || scope.has(id)))));
      for (const id of next) may.set(id, yes.has(id));
    };
    const lists = [await kept(byWords(question), FLOOR, may, ask), await kept(closest, NEAR, may, ask)];
    const scores = new Map();
    for (const list of lists) {
      list.forEach((hit, rank) => {
        const s = scores.get(hit.chunk) ?? { id: hit.id, chunk: hit.chunk, score: 0 };
        s.score += 1 / (60 + rank);
        scores.set(hit.chunk, s);
      });
    }
    // A page deleted meanwhile is no longer in the index.
    const ranked = [...scores.values()].filter((s) => pages.has(s.id)).sort(better);
    const perPage = new Map();
    const chosen = [];
    let length = 0;
    for (const r of ranked) {
      const n = perPage.get(r.id) ?? 0;
      if (n >= 3) continue;
      const text = r.chunk.text || "";
      if (length + text.length > MAX_CONTEXT && chosen.length) continue;
      perPage.set(r.id, n + 1);
      chosen.push(r);
      length += text.length;
      if (chosen.length >= MAX_SOURCES_CHUNKS) break;
    }
    // Where each page is (a row's database, a page's parent): said only to those who may read that one as well.
    const parents = [...new Set(chosen.map((r) => pages.get(r.id).parentId).filter((id) => id && pages.has(id)))];
    const knownParents = new Set(parents.length ? whispmind.pages.readable(userId, parents) : []);
    const where = (p) => (p.parentId && knownParents.has(p.parentId) ? pages.get(p.parentId)?.title?.trim() || "" : "");
    const numbers = new Map();
    const sources = [];
    for (const r of chosen) {
      if (numbers.has(r.id)) continue;
      const p = pages.get(r.id);
      numbers.set(r.id, sources.length + 1);
      const parent = where(p);
      sources.push({ n: sources.length + 1, id: r.id, title: p.title, icon: p.icon ?? null, kind: p.kind, ...(parent ? { in: parent } : {}) });
    }
    // The passages of a page together, in the page's order.
    const passages = sources.map((s) => {
      const p = pages.get(s.id);
      const mine = chosen.filter((r) => r.id === s.id).map((r) => r.chunk);
      const text = p.chunks
        .filter((c) => mine.includes(c))
        .map((c) => c.text)
        .filter(Boolean)
        .join("\n[…]\n");
      return { n: s.n, title: s.title, in: s.in ?? "", updated: day(p.updatedAt), text };
    });
    return { sources, passages, meaningError };
  }

  /**
   * The databases whose rows may answer a question, best first, MAX_DATABASES at most: those it names, and those its
   * search led to (`found`: a database, one of its rows, a page that shows it). Asked of the app now, with the person's
   * rights: the index has no part in it. `within` keeps to those under a page or shown on it. [{ id, shown }], `shown`
   * for those that only stand on a page found.
   */
  function databasesFor(userId, question, found, { within } = {}) {
    const all = whispmind.content.databases(userId, { within });
    if (!all.length) return [];
    const scores = new Map(namedDatabases(question, all).map((d) => [d.id, d.score]));
    const known = new Set(all.map((d) => d.id));
    const on = (sources) => whispmind.content.databasesOn(userId, sources.map((s) => s.id)).filter((id) => known.has(id));
    const sure = new Set([...scores.keys(), ...on(found.sources.filter((s) => s.kind !== "page"))]);
    on(found.sources).forEach((id, rank) => scores.set(id, (scores.get(id) ?? 0) + LED_TO / (rank + 1)));
    return nearBest(scores)
      .slice(0, MAX_DATABASES)
      .map(({ id }) => ({ id, shown: !sure.has(id) }));
  }

  /**
   * What `search` found with the rows of these databases (as `databasesFor` gives them), read now with the person's rights: a database that can't be
   * read is left out without a word. The databases come first, then the passages of the pages that MAX_CONTEXT leaves
   * room for; the sources are numbered anew. `kind` of a passage: "database" for rows, else none.
   */
  function withRows(userId, found, databases) {
    const tables = [];
    let left = MAX_TABLES;
    databases.forEach(({ id, shown }, i) => {
      const share = Math.floor(left / (databases.length - i));
      const read = whispmind.content.rows(userId, id, { room: shown ? Math.min(share, SHOWN_TABLE) : share });
      if (!read) return;
      left -= read.text.length;
      const { n: _n, ...source } = found.sources.find((s) => s.id === id) ?? { id, title: read.title, icon: read.icon, kind: "database" };
      tables.push({ source, passage: { title: read.title, in: source.in ?? "", updated: "", kind: "database", text: read.text } });
    });
    const items = [...tables];
    let length = tables.reduce((n, t) => n + t.passage.text.length, 0);
    found.sources.forEach(({ n: _n, ...source }, i) => {
      if (tables.some((t) => t.source.id === source.id)) return;
      const { n: _m, ...passage } = found.passages[i];
      const text = passage.text || (source.kind === "database" ? NOT_READ : "");
      if (tables.length && length + text.length > MAX_CONTEXT) return;
      length += text.length;
      items.push({ source, passage: { ...passage, text } });
    });
    return {
      ...found,
      sources: items.map(({ source }, i) => ({ n: i + 1, ...source })),
      passages: items.map(({ passage }, i) => ({ n: i + 1, ...passage })),
    };
  }

  return { step, status, search, databasesFor, withRows, save, _pages: pages };
}

import { foldText } from "./fold.js";

/**
 * A person's own words about looking something up on the web, read without a model: a short yes or no to the assistant's
 * question "Look this up on the web?", typed or spoken, and whether a question itself asks for the web. All
 * languages of the app count at once, whatever the language of the interface: people answer in the one they speak, and a
 * voice is not always heard in the language that was set.
 *
 * Both err on the side of asking: what is not plainly a yes is none, and a sentence that names the web and holds a
 * "not" allows nothing. Whether a question refuses the web is read as closely: only a sentence that says so counts.
 */

/** The words of a text in small letters, accents kept, apostrophes closed ("don't" is "dont", "d'accord" is "daccord"). */
const spelled = (text: string): string[] =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
/** A word without its accents, as the lists below are compared: also the Turkish "ı" and the Arabic letters (see foldText). */
const plain = (word: string) => foldText(word).replace(/ß/g, "ss").replace(/œ/g, "oe");

const list = (...lines: string[]) => lines.flatMap((line) => line.split(",").map((entry) => plain(entry.trim()))).filter(Boolean);

/** Politeness, or a sound: it goes with a yes as well as with a no, and is neither. */
const FILLER = new Set(
  list(
    "bitte, bitte schon, danke, danke dir, danke schon, dankeschon, vielen dank, ach, ahm, also",
    "please, pls, thanks, thx, thank you, thanks a lot, oh, ah, hm, hmm, um, uh, eh",
    "sil vous plait, sil te plait, svp, stp, merci, merci beaucoup, alors",
    "por favor, porfavor, porfa, gracias, muchas gracias, pues",
    "per favore, per piacere, per cortesia, grazie, grazie mille, mille grazie, allora",
    "lütfen, teşekkürler, teşekkür ederim, sağ ol, sağol, sağ olun, zahmet olmazsa, hadi",
    "من فضلك, لو سمحت, لو سمحتي, رجاء, شكرا, شكرا لك, شكرا جزيلا",
  ),
);

/** Agrees where nothing but these and filler is said. Many of them also begin other sentences ("ok, forget it"). */
const YES = new Set(
  list(
    // German
    "ja, jaja, jo, joa, jap, jep, jup, jawohl, klar, na klar, logo, gern, gerne, sicher, na sicher, sicherlich, naturlich, unbedingt, doch, gut, na gut, in ordnung, einverstanden, passt, genau, perfekt, immer",
    "aber ja, aber klar, aber sicher, aber gern, aber gerne, auf jeden fall, von mir aus, meinetwegen",
    "mach, mach das, mach es, mach mal, mach das mal, mach ruhig, mach nur, tu das, tu es, nur zu, leg los, los, such, suche, such mal, such das, such es, such danach, schlag nach, schlag es nach, schlag das nach, schau nach, sieh nach",
    // English
    "yes, yeah, yea, yep, yup, aye, sure, ok, okay, okey, alright, all right, fine, of course, certainly, absolutely, definitely, perfect, always",
    "go ahead, go on, go for it, do it, do that, do so, please do, search, search it, search for it, look it up, look that up, look this up",
    // French
    "oui, ouais, ouaip, mais oui, si, daccord, d accord, bien, bien sur, mais bien sur, volontiers, avec plaisir, entendu, parfait, ca marche, toujours",
    "vas y, allez y, fais le, faites le, cherche, cherche le, cherche ca, cherchez, regarde",
    // Spanish
    "vale, claro, claro que si, pero claro, de acuerdo, por supuesto, bueno, perfecto, con gusto, siempre",
    "adelante, hazlo, venga, dale, busca, buscalo",
    // Italian
    "va bene, certo, ma certo, ma si, certamente, daccordo, d accordo, volentieri, bene, perfetto, sempre",
    "fallo, vai, vai pure, fai pure, vai avanti, procedi, cerca, cercalo",
    // Turkish
    "evet, evet evet, tabii, tabi, tabii ki, tabi ki, elbette, tamam, tamamdır, olur, peki, kesinlikle, memnuniyetle, aynen, iyi olur, uygun, her zaman",
    "ara, araştır, bak, yap, internette ara, webde ara, araştırabilirsin, arayabilirsin, bakabilirsin, yapabilirsin, devam et",
    // Arabic, also as it is spoken
    "نعم, نعم نعم, أجل, أي نعم, أيوه, ايوا, إي, بالتأكيد, أكيد, طبعا, بالطبع, حسنا, طيب, تمام, موافق, أوكي, ماشي, ممتاز, دائما, لا مانع, لا بأس",
    "ابحث, ابحث عنه, ابحث عن ذلك, ابحث في الإنترنت, افعل, افعل ذلك, تفضل, يمكنك ذلك, دور",
  ),
);

/** Turns the question down where nothing but these and filler is said: "no, undo that" asks for something else. */
const NO = new Set(
  list(
    "nein, nee, ne, aber nein, lieber nicht, bitte nicht, besser nicht, bloss nicht, jetzt nicht, nicht jetzt, auf keinen fall, keinesfalls, nie, niemals, lass es, lass das, lass mal, vergiss es, stopp, abbrechen, kein internet, ohne internet",
    "no, nope, nah, never, no way, not now, rather not, better not, dont, dont do it, dont do that, do not, do not do it, do not do that, never mind, nevermind, forget it, stop, cancel, no internet",
    "non, mais non, surtout pas, plutot pas, pas maintenant, jamais, laisse tomber, oublie, annule, pas dinternet",
    "mejor no, ahora no, nunca, jamas, dejalo, olvidalo, cancela, sin internet",
    "meglio di no, ma no, non ora, non adesso, mai, lascia stare, lascia perdere, annulla, senza internet",
    "hayır, yok, olmaz, istemiyorum, istemem, gerek yok, gerekmez, gerekmiyor, şimdi değil, asla, hiçbir zaman, vazgeç, vazgeçtim, boş ver, boşver, iptal, iptal et, arama, yapma, bakma, internetsiz",
    "لا, لا لا, كلا, لا شكرا, لا داعي, لا أريد, ليس الآن, مش الآن, أبدا, مطلقا, لا تبحث, لا تفعل, لا تفعل ذلك, انس الأمر, إلغاء, ألغ, توقف, بدون إنترنت, بلا إنترنت",
  ),
);

/** The most words in one entry of the lists above. */
const LONGEST_PHRASE = Math.max(...[...FILLER, ...YES, ...NO].map((phrase) => phrase.split(" ").length));

/** Whether words are made only of the phrases asked for and of filler, with one of those phrases at least. */
function madeOf(words: string[], phrases: Set<string>): boolean {
  // For each place between two words: how it can be reached, 1 by filler alone and 2 with one of the phrases.
  const reached = new Array<number>(words.length + 1).fill(0);
  reached[0] = 1;
  for (let at = 0; at < words.length; at++) {
    if (!reached[at]) continue;
    for (let end = at + 1; end <= Math.min(words.length, at + LONGEST_PHRASE); end++) {
      const phrase = words.slice(at, end).join(" ");
      if (phrases.has(phrase)) reached[end]! |= 2;
      if (FILLER.has(phrase)) reached[end]! |= reached[at]!;
    }
  }
  return (reached[words.length]! & 2) !== 0;
}

/** What agrees whatever follows, unless something of the sentence takes it back. */
const PLAIN_YES = new Set(list("ja, jo, jep, klar, gern, gerne, yes, yeah, yep, sure, oui, ouais, si, evet, tabii, tabi, elbette, نعم, أجل, أيوه, ايوا, أكيد, طبعا"));
/** Of these, the ones that only French has: "ma" is then a "my", and no Italian "but". */
const FRENCH_YES = new Set(list("oui, ouais"));
/** The Turkish ones: its "not" is often a syllable of the verb ("bakma"), which `TURKISH_NOT` finds. */
const TURKISH_YES = new Set(list("evet, tabii, tabi, elbette"));
/**
 * A Turkish word that may say "don't" or "without". A noun such as "arama" (a search) ends the same way: then it isn't sure what was
 * meant, and that is no yes.
 */
const TURKISH_NOT = /^(?!(?:liste|takvim|sayfa|not|defter|tablo))\p{L}*(?:m[ae]|m[ae]y[iu]n(?:[iu]z)?|m[ae]s[iu]n|m[ae]z(?:s[iu]n)?|m[iu]yor\p{L}*|m[ae]d[ae]n|m[ae]yal[iu]m|s[iu]z)$/u;

/** A "not", in any form. */
const NOT = list(
  "nicht, nichts, nie, niemals, nein, nee, ne, kein, keine, keinen, keinem, keiner, keines, keinesfalls, ohne",
  "not, no, nope, never, dont, doesnt, didnt, isnt, arent, wasnt, wont, wouldnt, cant, cannot, couldnt, shouldnt, mustnt, havent, hasnt, without, neither, nor",
  "non, pas, jamais, sans, rien, aucun, aucune",
  "nunca, jamas, sin, ni, tampoco, ningun, ninguna, nada",
  "senza, nessun, nessuna, niente, neanche, nemmeno",
  "değil, yok, hayır, hiç, hiçbir, asla, olmaz, istemiyorum, olmadan",
  "لا, لم, لن, ليس, ليست, كلا, بدون, دون, بلا, غير, مش, مو, موش, ولا, أبدا",
);

/** Takes a yes back, wherever it stands: a "not", a "but" or a limit, what calls it off or puts it off, and a word that asks. */
const TAKES_BACK = new Set([
  ...NOT,
  ...list(
    "mai",
    // A contrast or a limit
    "aber, jedoch, sondern, statt, anstatt, stattdessen, lieber, ausser, nur, bloss, diesmal",
    "but, however, instead, rather, except, only, once",
    "mais, sauf, plutot, seulement, uniquement, lieu, fois, bof",
    "pero, sino, excepto, salvo, solo, solamente, unicamente, mejor, lugar, vez",
    "ma, pero, tranne, eccetto, soltanto, invece, meglio, volta",
    "لكن, ولكن, بس, فقط, إلا, سوى, بدلا, بدل, عوضا, باستثناء, ماعدا, مرة",
    // Calling it off, putting it off, or doing it oneself
    "vergiss, vergesst, lass, lasst, egal, stopp, halt, abbrechen, abbruch, ruckgangig, warte, moment, spater, selbst, selber",
    "forget, stop, cancel, abort, skip, undo, revert, wait, hold, later, myself, nevermind",
    "oublie, oubliez, laisse, laissez, annule, annuler, annulez, arrete, attends, attendez, tard",
    "olvida, olvidalo, deja, dejalo, cancela, cancelalo, deshaz, deshazlo, espera, luego, tarde",
    "lascia, lascialo, dimentica, dimenticalo, annulla, annullalo, ferma, fermati, aspetta, momento, tardi",
    "انس, ألغ, إلغاء, توقف, قف, انتظر, لحظة, دقيقة, لاحقا, بعدين, بنفسي, تراجع, اترك, دعك",
    // Asking
    "wie, was, wann, wo, wohin, woher, wozu, warum, wieso, weshalb, wer, wen, wem, welche, welcher, welches, welchen, welchem",
    "what, whats, when, where, why, who, whos, whose, how, hows, which",
    "comment, quoi, quand, ou, pourquoi, qui, quel, quelle, quels, quelles, combien",
    "cuando, donde, como, quien, quienes, cual, cuales, cuanto, cuanta, cuantos, cuantas",
    "che, cosa, quando, dove, come, perche, chi, quale, quali, quanto, quanta, quanti, quante",
    "ماذا, ما, متى, أين, وين, من, مين, لماذا, ليش, ليه, كيف, كم, أي, هل, شو, ايش",
  ),
]);

/** The same in Turkish, looked for only behind a Turkish yes: "mi" asks there, and is "my" in Spanish. */
const TAKES_BACK_TURKISH = new Set(
  list(
    "ama, fakat, ancak, yalnız, yalnızca, sadece, yerine, hariç, dışında, keşke, bari, sefer, sefere, kere",
    "unut, vazgeç, vazgeçtim, bırak, iptal, dur, durdur, bekle, dakika, sonra, birazdan, kendim, boşver, geri",
    "ne, neden, niçin, niye, nasıl, nerede, nereye, nereden, kim, kime, hangi, hangisi, kaç, mi, mu",
  ),
);

/** The longest sentence read as a yes: a longer one says more than that. */
const LONGEST = 100;

/** A letter of a script that the lists don't know, or a sign that turns down: left out, "не ok" would read "ok". */
const UNREAD = /[^\p{Script=Latin}\p{Script=Arabic}\P{L}]|[👎❌🚫🙅]/u;
const ASKS = /[?¿？؟]/;

/** The yes or no of a message that says nothing else. */
function onlyWords(message: string): "yes" | "no" | null {
  if (UNREAD.test(message) || ASKS.test(message)) return null;
  const words = spelled(message).map(plain);
  return madeOf(words, YES) ? "yes" : madeOf(words, NO) ? "no" : null;
}

/** Whether a sentence begins with a plain yes and holds nothing that takes it back. */
function sentenceAgrees(message: string): boolean {
  const said = message.trim();
  if (said.length > LONGEST || UNREAD.test(said) || ASKS.test(said)) return false;
  const written = spelled(said);
  const words = written.map(plain);
  if (!words.length || !PLAIN_YES.has(words[0]!)) return false;
  // Without its accent and with no mark after it, "si" is an "if": "si puedes, mira en mis páginas".
  if (written[0] === "si" && !/^[^\p{L}]*si\s*[,.!;:…–-]/iu.test(said)) return false;
  // "Que" is a "that" in the middle of a yes ("sí, quiero que lo busques"); it asks with its accent, or after an "and".
  if (written.includes("qué") || words.some((word, at) => word === "que" && (words[at - 1] === "y" || words[at - 1] === "por"))) return false;
  return !words.some((word, at) => {
    if (word === "ma" && FRENCH_YES.has(words[0]!)) return false;
    // "Luego" alone puts it off; "y luego" is what comes after it.
    if (word === "luego" && words[at - 1] === "y") return false;
    if (TURKISH_YES.has(words[0]!) && (TAKES_BACK_TURKISH.has(word) || TURKISH_NOT.test(word))) return true;
    return TAKES_BACK.has(word);
  });
}

/**
 * Whether a message says yes or no to "Look this up on the web?". A yes is a message made only of words that agree, or a
 * short sentence that begins with a plain yes and holds nothing that takes it back, limits it or asks. A no is a message
 * made only of words that turn it down. Anything else is null: a new question.
 */
export function consentWords(message: string): "yes" | "no" | null {
  return onlyWords(message) ?? (sentenceAgrees(message) ? "yes" : null);
}

/**
 * Whether a message is a yes or a no and nothing more. Where `consentWords` says "yes" and this is false, the person's
 * words hold more than the yes ("yes, and then add it to my list") and have to be handed on with it.
 */
export function plainConsent(message: string): boolean {
  return onlyWords(message) !== null;
}

/** Looking something up, in the forms in which people ask for it: "online" asks for the web only beside one of these. */
const LOOKING = new Set(
  list(
    "such, suche, suchen, suchst, sucht, finde, finden, findest, schau, schaue, schauen, schaust, guck, gucke, gucken, sieh, schlag, schlage, nachsehen, nachschauen, nachschlagen, nachgucken, recherchier, recherchiere, recherchieren",
    "search, searching, look, looking, lookup, find, check, research, browse",
    "cherche, cherches, cherchez, chercher, recherche, rechercher, regarde, regardez, regarder, trouve, trouver, verifie, verifier",
    "busca, buscas, busque, buscar, buscalo, buscala, buscame, mira, mirar, miralo, encuentra, encontrar, averigua, investiga, consulta",
    "cerca, cerchi, cercare, cercalo, cercala, cercami, guarda, guardare, trova, trovare, controlla, verifica",
    "ara, arayın, arar, arayabilir, araştır, araştırın, araştırır, araştırabilir, bak, bakın, bakar, bakabilir, bul, bulun, bulur, bulabilir",
    "ابحث, ابحثي, تبحث, البحث, بحث, دور, دوري, تدور, فتش, جد, تجد, اعثر, تحقق, شوف, انظر",
  ),
);
/** What is done with the web itself: "search the web", "nutze das Internet", "une recherche internet". */
const SEARCHES = new Set(
  list(
    "durchsuch, durchsuche, durchsuchen, nutz, nutze, benutze, verwende, frag, frage",
    "search, searching, browse, check, use, ask, scan",
    "recherche, consulte, utilise, fouille, parcours, demande",
    "busqueda, usa, utiliza, consulta, explora, pregunta",
    "ricerca, utilizza, esplora, chiedi",
    "استخدم, تصفح, اسأل",
  ),
);
const ARTICLES = new Set(list("the, das, le, la, il, el"));

/** The names of the web, and what stands right before one that asks for it: "on the web", "im Netz", "sur internet". */
const WEB = new Set(list("web, internet, linternet"));
const IN_THE_WEB = new Set(
  list(
    "im, ins, in das, aus dem, ubers, uber das",
    "on the, from the, in the, across the, over the, through the",
    "sur, sur le, dans le",
    "en, en el, en la, por",
    "su, sul, nel, dal, da, in",
  ),
);
/** The web with "on" or "from" in the same word, as Turkish and Arabic write it: it asks for the web beside a word of looking something up. */
const WEB_WORDS = new Set(
  list(
    "internette, internetten, internete, internetteki, webde, webden, webte, nette, googleda, googledan, googlea, çevrimiçi",
    "الإنترنت, الانترنت, انترنت, بالإنترنت, الإنترنيت, النت, نت, عالنت, بالنت, الويب, بالويب, الشبكة, أونلاين, اونلاين, جوجل, غوغل, بجوجل, قوقل",
  ),
);
/** Nets of other kinds have the same names ("das Netz ist langsam", "la rete di vendita"): these are the web. */
const WEB_PHRASES = list("im netz, ins netz, aus dem netz, ubers netz, in rete, sullinternet, dallinternet, nellinternet");
const ONLINE = list("online, en ligne, en linea, in linea, en la red");

/** Words that are a search of the web by themselves. */
const WEB_SEARCH = new Set(
  list(
    "websuche, webrecherche, websearch, internetsuche, internetrecherche, internetsearch, onlinesuche, onlinerecherche, onlinesearch, googlesuche, googlesearch",
    "googel, googele, googeln, googelst, googelt, gegoogelt, ergoogeln, googled, googling",
    "googler, googlez, googlea, googlear, googlealo, googleame, googla, googlare, googlalo, googlami",
    "googlela, googlelayın, googlelar",
  ),
);
const SEARCH = new Set(list("search, suche, recherche"));
/** Before "web search" as a thing to do; "my page Web search" is a name. */
const ONE = new Set(list("a, the, eine, die, per, by, via, with, une, una"));

/** "Google" as something to do ("google it", "can you google that"), and as the place to look ("such bei Google"). */
const BEFORE_VERB = new Set(list("please, to, you, and, then, just, now, ok, okay, yes, lets, bitte, und, dann, du, ja"));
const AT_GOOGLE = new Set(list("on, with, using, via, auf, bei, mit, uber, sur, avec, en, con, su"));

/** What follows "web", "internet", "online" or "Google" in the name of something else: "web page", "Google Calendar". */
const OF_ANOTHER_NAME = new Set(
  list(
    "page, pages, site, sites, app, apps, application, applications, design, designer, developer, development, server, shop, store, address, browser, client, interface, link, links, team, project, projekt, seite, seiten, adresse",
    "bill, bills, connection, provider, access, speed, contract, service, services, security, radio, rechnung, anschluss, vertrag, anbieter",
    "banking, marketing, course, courses, kurs, kurse, meeting, meetings, event, events, order, orders, booking, status, payment, payments, account, accounts, konto, class, classes, training, form",
    "ads, adwords, calendar, kalender, calendrier, calendario, agenda, drive, docs, doc, sheets, sheet, slides, forms, maps, mail, photos, fotos, play, analytics, workspace, cloud, chrome, meet, pay, wallet, home, pixel, keep, tasks, chat, fonts, classroom",
  ),
);

const NOT_WORDS = new Set(NOT);
/** Names the web as the place not to look. "Search the web instead" asks for it: only an "instead of" doesn't. */
const NOT_THERE = list(
  "statt, anstatt, anstelle, ausser, als im, als das, als aus",
  "instead of, rather than, than the, than on, except, off, avoid, stop",
  "au lieu, plutot que, sauf, que sur",
  "en lugar, en vez, excepto, salvo, que en",
  "invece di, invece che, invece del, anziche, piuttosto che, tranne, eccetto, che su",
  "yerine, değil, dışında, hariç",
  "بدلا من, بدل, عوضا عن, باستثناء, ما عدا",
);

const ADDRESS = /(?:^|[^a-z0-9@./-])(?:https?:\/\/|www\.)[a-z0-9[]/i;
/** A piece of a text that is an address, of a page or for mail: its parts are no words of the sentence. */
const isAddress = (piece: string) => /[\p{L}\p{N}][.@][\p{L}\p{N}]|:\/\//u.test(piece);
/** An address typed without its beginning, known by the path after it: "example.org/hours". */
const BARE_ADDRESS = /^[^\p{L}\p{N}]*((?:[\p{L}\p{N}][\p{L}\p{N}-]*\.)+[a-z]{2,24})\//u;
/** How the names of files end. A few of these are the ends of hosts, too: such a one has to be typed with its beginning. */
const FILE_ENDINGS = new Set(
  list(
    "md, txt, log, csv, tsv, json, xml, yml, yaml, toml, ini, sql, html, htm, css, scss, js, jsx, mjs, cjs, ts, tsx, py, php, java, kt, cpp, exe",
    "pdf, doc, docx, odt, ods, xls, xlsx, ppt, pptx, zip, gz, tar, ics, jpg, jpeg, png, gif, webp, svg, mp3, mp4, wav",
  ),
);
/**
 * Whether what stands before the first slash of an address typed without "https://" or "www." is rather the name of a file:
 * "README.md/CHANGELOG.md" is two of them, and no page of the web that a person asked to have read.
 */
export const namesFile = (host: string): boolean => host.lastIndexOf(".") > 0 && FILE_ENDINGS.has(host.slice(host.lastIndexOf(".") + 1).toLowerCase());
const isBareAddress = (piece: string): boolean => {
  const host = BARE_ADDRESS.exec(piece)?.[1];
  return host !== undefined && !namesFile(host);
};

/** Whether a sentence, given as its words, asks for the web by naming it. */
function asksForTheWeb(words: string[]): boolean {
  const text = ` ${words.join(" ")} `;
  if (WEB_PHRASES.some((phrase) => text.includes(` ${phrase} `))) return true;
  const looks = words.some((word) => LOOKING.has(word));
  return words.some((word, at) => {
    if (WEB_SEARCH.has(word)) return true;
    const before = words[at - 1] ?? "";
    const twoBefore = `${words[at - 2] ?? ""} ${before}`;
    const after = words[at + 1] ?? "";
    if (OF_ANOTHER_NAME.has(after)) return false;
    // "Googlea" is a Spanish order, too: it stands in the list above and was found there.
    if (looks && WEB_WORDS.has(word)) return true;
    if (looks && ONLINE.some((phrase) => phrase === word || phrase === `${before} ${word}` || phrase === `${twoBefore} ${word}`)) return true;
    const google = word === "google";
    if (!google && !WEB.has(word)) return false;
    if (SEARCH.has(after) && (ONE.has(before) || at === 0)) return true;
    if (SEARCHES.has(before) || (ARTICLES.has(before) && SEARCHES.has(words[at - 2] ?? ""))) return true;
    if (google) return (after !== "" && (at === 0 || BEFORE_VERB.has(before))) || (looks && AT_GOOGLE.has(before));
    return IN_THE_WEB.has(before) || IN_THE_WEB.has(twoBefore);
  });
}

/**
 * Whether a question itself asks for the web, by naming it as the place to look ("search the web for…", "google…", "im
 * Netz", "cherche en ligne") or by an address: the person then needs no further question before a lookup. A website, a
 * web app or online banking is something else. Read sentence by sentence; one that also holds a "not" or an "instead of"
 * counts for nothing, so that the assistant asks.
 */
export function namesTheWeb(message: string): boolean {
  // An address keeps its dots: only a mark followed by a space, or the end, closes a sentence.
  for (const sentence of message.split(/[.!?…;؛؟](?=\s|$)|\n/)) {
    const words = spelled(
      sentence
        .split(/\s/)
        .filter((piece) => !isAddress(piece))
        .join(" ")
        // "Online-Banking" is one word, and so is "Web-Suche".
        .replace(/(web|internet|online|google)-(?=\p{L})/giu, "$1"),
    ).map(plain);
    if (!ADDRESS.test(sentence) && !asksForTheWeb(words)) continue;
    const text = ` ${words.join(" ")} `;
    if (TURKISH_REFUSES.test(words.join(" "))) continue;
    if (!words.some((word) => NOT_WORDS.has(word)) && !NOT_THERE.some((phrase) => text.includes(` ${phrase} `))) return true;
  }
  return false;
}

/** Stands for an address among the words of a sentence. */
const AN_ADDRESS = "@";
/** The web in one word, whatever stands before it. */
const THE_WEB = new Set([...list("web, internet, linternet, dinternet, sullinternet, dallinternet, nellinternet, google"), ...WEB_WORDS]);
/** What names the web only after certain words: "im Netz", "en ligne", "in rete". */
const WEB_AFTER = new Map([
  ["netz", new Set(list("im, ins, dem, das, ubers"))],
  ["ligne", new Set(["en"])],
  ["linea", new Set(list("en, in"))],
  ["red", new Set(["la"])],
  ["rete", new Set(["in"])],
]);
/** A "not" that can turn something down. "Can't" and "didn't" tell how something is. */
const REFUSES = new Set(
  list(
    "nicht, nichts, nie, niemals, kein, keine, keinen, keinesfalls",
    "not, no, never, dont",
    "pas, jamais, aucun, aucune",
    "no, nunca, jamas, ningun, ninguna",
    "non, mai, nessun, nessuna",
    "لا, ولا, أبدا",
  ),
);
const WITHOUT = new Set(list("ohne, without, sans, sin, senza, بدون, دون, بلا"));
/** Turkish turns the web down behind it: "internete bakma", "internet olmadan", "internette arama yapma". "Arama yap" asks for a search. */
const TURKISH_REFUSES = new RegExp(
  "(?<!\\p{L})(?:internet|web|google)(?:t?[dt]?[ae](?:n|ki)?|i|u|ya)?(?: (?:sayfa|site|uzerinde)\\p{L}*)? (?:(?:hic|sakin|lutfen) )?" +
    // Only at the end is "arama" a "don't search": "internette arama sonuçları" are results of a search.
    "(?:(?:arama|arastirma) yapma(?!\\p{L})|(?:ara|arastir|bak|kullan|gir|git|ol|(?:arama|arastirma) yap)m[ae](?:d[ae]n|y[iu]n(?:[iu]z)?)(?!\\p{L})|(?:ara|arastir|bak|kullan|gir|git)m[ae]$)",
  "u",
);
/** What may stand between a "not" and the web where no other verb is needed: "nicht im Internet", "no web", "pas sur le web". */
const LINKS = new Set(list("im, ins, in, das, aus, dem, uber, ubers, on, the, from, to, any, with, bei, sur, le, la, dans, de, en, el, por, con, su, sul, nel, dal, da, a, al, في, على, من, إلى, عن"));
/** What is done with the web or a page of it, beside the words of looking something up. */
const USES = new Set(
  list(
    "geh, gehe, gehen, offne, offnen, lies, lesen, ruf, rufe, besuch, besuche, benutzen, verwenden, nutzen, googel, googele, googeln",
    "go, going, open, opening, read, reading, visit, visiting, fetch, load, using, google, googling",
    "va, vas, allez, aller, ouvre, ouvrez, ouvrir, lis, lisez, lire, visite, visitez, utilisez, utiliser, googler",
    "vayas, ir, abras, abre, abrir, leas, lee, leer, visites, uses, utilices, usar, utilizar, busques, busque, mires, consultes, googlees, googlear",
    "andare, aprire, apri, leggere, leggi, visitare, usare, utilizzare, googlare",
    "تستخدم, تفتح, افتح, تقرأ, اقرأ, تزور, تدخل, تتصفح, استخدام, تبحثي",
  ),
);
/** Tells how something is, or asks: "the pool is not on the internet", "why don't you search the web?". */
const DESCRIBES = new Set(
  list(
    "ist, sind, war, waren, gibt, steht, stehen, kann, kannst, konnte, konnen, habe, haben, hat, warum, wieso, weshalb, wir",
    "is, are, was, were, can, could, have, has, had, why, we, if",
    "est, sont, etait, ya, peux, peut, pouvez, avons, ai, pourquoi, nous, si",
    "esta, estan, hay, puedo, puedes, puede, tengo, tenemos, porque",
    "sono, puoi, posso, ce, abbiamo, ho, perche, se",
    "wenn, falls",
    "يوجد, يعمل, أستطيع, يمكنني, أقدر, لدي, عندي, لماذا, هل, نحن, إذا",
  ),
);
/** The person speaks of themselves, which is no request, unless it is of what they want. */
const SPEAKER = new Set(list("i, ich, je, jai, yo, io"));
const WANTS = new Set(list("want, wish, like, will, mochte, veux, voudrais, souhaite, quiero, voglio, vorrei"));
/** "Don't forget to search the web" asks for it. */
const REMINDS = new Set(list("forget, hesitate, vergiss, vergesst, vergessen, zoger, zogere, oublie, oubliez, hesite, hesitez, olvides, olvide, dudes, dimenticare, esitare"));
/** Between a "not" and the web, they turn what follows the other way: "not only", "not in my notes but on the web". */
const TURNS_ROUND = new Set(list("nur, bloss, sondern, aber, only, just, but, seulement, uniquement, mais, solo, solamente, sino, pero, soltanto, ma"));
/** What works without the internet: "Which of our apps work without internet?" */
const WORKS = new Set(list("funktioniert, funktionieren, lauft, laufen, geht, work, works, working, marche, marchent, fonctionne, fonctionnent, funciona, funcionan, funziona, funzionano"));

/** The most words between a "not" and the web that it is about. */
const REACH = 6;

/** Whether a part of a sentence, given as its words, turns the web down. */
function turnsDown(words: string[]): boolean {
  const has = (some: Set<string>) => words.some((word) => some.has(word));
  if (has(REMINDS)) return false;
  const online = (at: number) => words[at] === "online";
  const web = (at: number): boolean => {
    const word = words[at]!;
    if (word === AN_ADDRESS || WEB_SEARCH.has(word) || online(at)) return !OF_ANOTHER_NAME.has(words[at + 1] ?? "");
    const named = THE_WEB.has(word) || !!WEB_AFTER.get(word)?.has(words[at - 1] ?? "");
    return named && !OF_ANOTHER_NAME.has(words[at + 1] ?? "");
  };
  const speaks = has(SPEAKER) && !has(WANTS);
  const describes = speaks || has(DESCRIBES);
  const works = has(WORKS);
  const does = words.some((word) => LOOKING.has(word) || SEARCHES.has(word) || USES.has(word));
  return words.some((word, at) => {
    const without = WITHOUT.has(word);
    if (without ? speaks || works : !REFUSES.has(word) || describes) return false;
    // "Such das bitte nicht": the web stands before a "not" that ends the sentence.
    if (!without && does && at >= words.length - 2) for (let before = at - 1; before >= Math.max(0, at - 3); before--) if (web(before)) return true;
    let linked = true;
    for (let after = at + 1; after < words.length && after <= at + REACH; after++) {
      if (TURNS_ROUND.has(words[after]!)) return false;
      if (web(after) && (does || (linked && (without || !online(after))))) return true;
      linked &&= LINKS.has(words[after]!);
    }
    return false;
  });
}

/**
 * Whether a message says that the web is not to be used for it: "don't search the web", "ohne Internet", "n'ouvre pas
 * https://…". Read part by part, and only where the "not" is about the web or an address: "search the web for why it
 * doesn't print" refuses nothing, nor does "I can't open https://…". What it misses is asked about, as any other question.
 */
export function refusesTheWeb(message: string): boolean {
  for (const part of message.split(/[.!?…,;:،؛؟](?=\s|$)|\n|\s[–—-]\s/)) {
    const words = part
      .replace(/(web|internet|online|google)-(?=\p{L})/giu, "$1")
      // "N'oublie pas": the word is "oublie".
      .replace(/(?<!\p{L})n['’](?=\p{L})/giu, "")
      .split(/\s+/)
      .flatMap((piece) => (ADDRESS.test(piece) || isBareAddress(piece) ? [AN_ADDRESS] : isAddress(piece) ? [] : spelled(piece).map(plain)));
    if (turnsDown(words) || words.includes("internetsiz") || TURKISH_REFUSES.test(words.join(" "))) return true;
  }
  return false;
}

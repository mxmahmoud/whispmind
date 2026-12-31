import { foldText } from "./fold.js";
import { lookedUpIn, phrases, phrasesIn, type SpokenIn } from "./phrases.js";
import { MORE_CONSENT, moreAsks, moreDoubt, moreLanguageOf, moreRefuses, surelyMeant } from "./web-consent-tr-ar.js";

/**
 * A person's own words about looking something up on the web, read without a model: a short yes or no to the assistant's
 * question "Look this up on the web?", typed or spoken, and whether a question itself asks for the web. All
 * languages of the app count at once, whatever the language of the interface: people answer in the one they speak, and a
 * voice is not always heard in the language that was set. The lists here are for English, French, German, Spanish and
 * Italian. Turkish and Arabic, which write a "not" into other words, have rules of their own (web-consent-tr-ar.ts).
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
/** A word without its accents. */
const plain = (word: string) => word.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").replace(/œ/g, "oe");

const list = (...lines: string[]) => lines.flatMap((line) => line.split(",").map((entry) => entry.trim())).filter(Boolean);
/** Each beginning with each end: "that would be great", "that would be nice". */
const each = (beginnings: string, ends: string | string[]) => list(beginnings).flatMap((beginning) => [ends].flat().flatMap((some) => list(some)).map((end) => `${beginning} ${end}`));

/** Politeness, or a sound: it goes with a yes as well as with a no, and is neither. */
const FILLER = new Set(
  list(
    "bitte, bitte schon, danke, danke dir, danke schon, dankeschon, vielen dank, ach, ahm, also",
    "please, pls, thanks, thx, thank you, thank you very much, thanks a lot, oh, ah, hm, hmm, um, uh, eh",
    "sil vous plait, sil te plait, svp, stp, merci, merci beaucoup, alors",
    "por favor, porfavor, porfa, gracias, muchas gracias, pues",
    "per favore, per piacere, per cortesia, grazie, grazie mille, mille grazie, allora",
  ),
);

/** Agrees where nothing but these, filler and what goes with a yes is said. Many of them also begin other sentences ("ok, forget it"). */
const YES = phrases({
  de: [
    ...list(
      "ja, jaja, jo, joa, jap, jep, jup, jawohl, klar, klar doch, na klar, logo, gern, gerne, sehr gern, sehr gerne, sicher, na sicher, sicherlich, naturlich, selbstverstandlich, unbedingt, definitiv, absolut, doch, gut, na gut, in ordnung, einverstanden, passt, genau, perfekt, alles klar, immer",
      "aber ja, aber klar, aber sicher, aber gern, aber gerne, auf jeden fall, von mir aus, meinetwegen, gute idee, klingt gut, das klingt gut, ich bitte darum",
      "mach, mach das, mach es, machs, mach mal, mach das mal, mach ruhig, mach nur, mach weiter, machen sie das, tu das, tu es, nur zu, leg los, los, such, suche, such mal, such das, such es, such danach, such mal danach, suche danach, suchen sie, schlag nach, schlag es nach, schlag das nach, schau nach, sieh nach",
      "ja google, google das, google es, google mal, googel das, googel es, googel mal, google danach, recherchier das, recherchiere, finde es heraus, finde das heraus, mach eine suche, mach eine websuche, mach eine internetsuche",
    ),
    ...each("das ware", "toll, super, nett, gut, schon, prima, klasse, lieb, hilfreich, perfekt"),
    // That there is nothing against it, right behind a yes. Alone, or behind an "ok", it may mean that there is no need: "ok, it's fine".
    ...each("ja, klar, gern, gerne", "kein problem, das passt, geht klar, geht in ordnung, das geht in ordnung, ist ok, das ist ok, ist okay, das ist okay, ist in ordnung, das ist in ordnung"),
  ],
  en: [
    ...list(
      "yes, yeah, yea, yep, yup, aye, sure, sure thing, ok, okay, okey, alright, all right, fine, of course, certainly, absolutely, definitely, perfect, indeed, agreed, i agree, by all means, always",
      "good idea, great idea, sounds good, sounds great, that sounds good, that sounds great, that would help, works for me, that works for me",
      "yes go, yeah go, ok go, go ahead, just go ahead, go right ahead, go on, go on then, go for it, do it, just do it, lets do it, do that, just do that, lets do that, do so, please do, feel free, be my guest",
      "search, just search, search it, search for it, search for that, search the web, search the internet, look it up, just look it up, look that up, look this up, have a look, take a look, check, check it, check that, check the web, check the internet, find it, find out, google it, google that, yes google, use the web, use the internet, try the web",
    ),
    ...each("that would be, thatd be", "great, nice, good, lovely, wonderful, helpful, perfect"),
    ...each("yes, yeah, yep, sure", ["no problem", ...each("thats, that is, its, it is", "fine, ok, okay, alright, all right")]),
  ],
  fr: [
    ...list(
      "oui, ouais, ouaip, mais oui, si, daccord, d accord, je suis daccord, cest daccord, bien, tres bien, bien sur, mais bien sur, bien sur que oui, evidemment, naturellement, certainement, absolument, tout a fait, carrement, volontiers, avec plaisir, avec grand plaisir, je veux bien, bonne idee, cest une bonne idee, entendu, parfait, ca marche, ca me va, toujours",
      "vas y, allez y, fais le, faites le, fais ca, faites ca, cherche, cherche le, cherche la, cherche ca, cherchez, cherchez le, cherchez ca, recherche, regarde, regarde ca, regardez, recherche le, verifie, verifiez, trouve le, va voir, renseigne toi, fais une recherche, faites une recherche, lance la recherche, lance une recherche, va sur internet, utilise internet",
    ),
    ...each("ce serait, ca serait", "bien, tres bien, super, genial, gentil, sympa, parfait, utile"),
    ...each("oui, ouais, bien sur", "pas de probleme, aucun probleme, cest ok"),
  ],
  es: [
    ...list(
      "si, bien, vale, claro, claro que si, naturalmente, pero claro, de acuerdo, estoy de acuerdo, por supuesto, desde luego, sin duda, seguro, bueno, esta bien, muy bien, me parece bien, buena idea, es buena idea, me parece buena idea, perfecto, exacto, correcto, asi es, con gusto, con mucho gusto, como no, siempre",
      "adelante, hazlo, hazlo ya, hagalo, haz eso, venga, dale, busca, busca eso, buscalo, buscala, busque, busquelo, miralo, consultalo, investiga, investigalo, averigualo, compruebalo, googlealo, haz la busqueda, haz una busqueda, usa internet",
    ),
    ...each("seria, estaria, eso seria, eso estaria", "bien, bueno, genial, estupendo, perfecto, util"),
    ...each("si, claro", "sin problema, ningun problema, no hay problema"),
  ],
  it: [
    ...list(
      "si, va bene, va benissimo, mi va bene, per me va bene, certo, certo che si, certo che puoi, ma certo, ma si, certamente, sicuro, sicuramente, ovvio, ovviamente, naturalmente, daccordo, d accordo, sono daccordo, volentieri, molto volentieri, con piacere, bene, molto bene, benissimo, buona idea, ottima idea, e una buona idea, perfetto, esatto, assolutamente si, sempre",
      "fallo, fallo pure, vai, vai pure, fai pure, faccia pure, vai avanti, avanti, procedi, procedi pure, cerca, cerca pure, cercalo, cercalo pure, cercala, cerchi, cerchi pure, controlla, controllalo, verifica, trovalo, googlalo, fai una ricerca, faccia una ricerca, usa internet, usa il web",
    ),
    ...each("sarebbe", "bello, utile, perfetto, ottimo, fantastico, gentile"),
    ...each("si, certo", "nessun problema, non ce problema"),
  ],
});

/**
 * What goes with a yes and says nothing against it, language by language: that it may be done, that it is welcome, now, and where to
 * look, which is the web and nothing else. Alone it is no yes. Whatever isn't here may take the yes back, limit it, put it off or
 * mean the person's own pages, and nothing could list all of that: "ja, in meinen Notizen", "yes, stay offline", "oui, si c'est
 * gratuit". Nor is a word here that does so beside another: "ich" ("ich schau nach"), "for" ("for now"), "danach" ("ja, danach").
 */
const WITH_YES = phrases({
  de: [
    ...FILLER,
    ...list(
      "mal, doch, ruhig, einfach, jetzt, sofort, schnell, das, es, dort, nach, schau, schaue, guck, gucke, sieh, schlag, schlage, schauen sie, sehen sie, suchen, danach suchen, nachsehen, nachschauen, nachgucken, nachschlagen, googeln, recherchieren, fur mich",
      "im internet, im web, im netz, online, im internet danach, im web danach, bei google, mit google, eine suche, eine websuche, eine internetsuche, dann such, dann mach, dann mach das",
      "kannst du, du kannst, darfst du, du darfst, konnen sie, sie konnen, durfen sie, sie durfen, machen, tun, das finde ich gut, das ist eine gute idee, warum nicht, super, prima, klasse, richtig, sehr gut",
    ),
  ],
  en: [
    ...FILLER,
    ...list(
      "now, right now, right away, immediately, quickly, for me, with me, look, online, on the web, on the internet, on google, see what you can find, give it a try",
      "you can, you may, youre allowed, can you, could you, would you, why not, lets, correct, exactly, that works, im fine with that, im ok with that, im okay with that",
      "great, good, very good, nice, cool, super, excellent, wonderful, id like that, i would like that, id love that, i want that, i want you to, id like you to, i would like you to, ok then, okay then, alright then, i do",
    ),
  ],
  fr: [
    ...FILLER,
    ...list(
      "maintenant, tout de suite, vite, pour moi, sur internet, sur le web, sur le net, sur google, en ligne, allez, donc, fais, faites, lance, jette un oeil, peux tu chercher",
      "je tautorise, tu peux, vous pouvez, pourquoi pas, je ten prie, je vous en prie, super, genial, excellent",
      "jaimerais bien, je voudrais bien, je voudrais, jaimerais, que tu cherches, que tu regardes, que vous cherchiez, que vous regardiez",
    ),
    ...each("tu peux, vous pouvez", "y aller, le faire, faire ca, chercher, regarder, verifier"),
  ],
  es: [
    ...FILLER,
    ...list(
      "ahora, ahora mismo, enseguida, rapido, para mi, mira, en internet, en la web, en la red, en linea, en google, por internet, echale un vistazo",
      "te doy permiso, tienes permiso, te lo permito, lo autorizo, por que no, por mi",
      "genial, estupendo, excelente, todo bien, me gustaria, me encantaria, quiero, eso quiero, que lo busques, que lo mires, puedes, puede",
    ),
    ...each("puedes, puede", "hacerlo, buscar, buscarlo, mirar, mirarlo"),
  ],
  it: [
    ...FILLER,
    ...list(
      "adesso, ora, subito, per me, guarda, su internet, in internet, sul web, in rete, online, su google, fai, dai, dai unocchiata",
      "te lo permetto, hai il permesso, assolutamente, perche no, giusto, puoi, puo",
      "ottimo, fantastico, mi piacerebbe, mi farebbe piacere, vorrei, lo vorrei, lo voglio",
    ),
    ...each("puoi, puo", "farlo, cercare, cercarlo, guardare, controllare"),
  ],
});

/** What says no more than that all is well: with a "thanks" it may just as well turn an offer down ("fine, thanks", "super, passt, danke"). */
const ALL_WELL = new Set([
  ...FILLER,
  ...list(
    "gut, na gut, passt, perfekt, alles klar, fine, alright, all right, perfect, bien, tres bien, parfait, entendu, ca marche, bueno, esta bien, muy bien, perfecto, bene, molto bene, benissimo, perfetto",
    "super, prima, klasse, sehr gut, great, good, very good, nice, cool, excellent, wonderful, genial, estupendo, excelente, todo bien, ottimo, fantastico",
  ),
]);
const THANKS = new Set([...FILLER].filter((words) => /dank|thank|thx|merci|gracias|grazie/.test(words)));

/** Turns the question down where nothing but these and filler is said: "no, undo that" asks for something else. */
const NO = phrases({
  de: list("nein, nee, ne, aber nein, lieber nicht, bitte nicht, besser nicht, bloss nicht, jetzt nicht, nicht jetzt, auf keinen fall, keinesfalls, nie, niemals, lass es, lass das, lass mal, vergiss es, stopp, abbrechen, kein internet, ohne internet"),
  en: list("no, nope, nah, never, no way, not now, rather not, better not, dont, dont do it, dont do that, do not, do not do it, do not do that, never mind, nevermind, forget it, stop, cancel, no internet"),
  fr: list("non, mais non, surtout pas, plutot pas, pas maintenant, jamais, laisse tomber, oublie, annule, pas dinternet"),
  es: list("mejor no, ahora no, nunca, jamas, dejalo, olvidalo, cancela, sin internet"),
  it: list("meglio di no, ma no, non ora, non adesso, mai, lascia stare, lascia perdere, annulla, senza internet"),
});

/** The most words in one entry of the lists above, and of those for Turkish and Arabic. */
const LONGEST_PHRASE = [FILLER, YES.all, NO.all, WITH_YES.all, ...Object.values(MORE_CONSENT).flatMap((said) => Object.values(said))]
  .flatMap((some) => [...some])
  .reduce((most, phrase) => Math.max(most, phrase.split(" ").length), 1);

/** Whether words are made only of the phrases asked for and of filler, with one of those phrases at least. */
function madeOf(words: string[], wanted: ReadonlySet<string>, filler: ReadonlySet<string> = FILLER): boolean {
  // For each place between two words: how it can be reached, 1 by filler alone and 2 with one of the phrases.
  const reached = new Array<number>(words.length + 1).fill(0);
  reached[0] = 1;
  for (let at = 0; at < words.length; at++) {
    if (!reached[at]) continue;
    for (let end = at + 1; end <= Math.min(words.length, at + LONGEST_PHRASE); end++) {
      const phrase = words.slice(at, end).join(" ");
      if (wanted.has(phrase)) reached[end]! |= 2;
      if (filler.has(phrase)) reached[end]! |= reached[at]!;
    }
  }
  return (reached[words.length]! & 2) !== 0;
}

/** A "not", in any form. */
const NOT = list(
  "nicht, nichts, nie, niemals, nein, nee, ne, kein, keine, keinen, keinem, keiner, keines, keinesfalls, ohne",
  "not, no, nope, never, dont, doesnt, didnt, isnt, arent, wasnt, wont, wouldnt, cant, cannot, couldnt, shouldnt, mustnt, havent, hasnt, without, neither, nor",
  "non, pas, jamais, sans, rien, aucun, aucune",
  "nunca, jamas, sin, ni, tampoco, ningun, ninguna, nada",
  "senza, nessun, nessuna, niente, neanche, nemmeno",
);

/** The longest message read as a yes or a no: a longer one says more than that. */
const LONGEST = 200;

/** A letter of a script that the lists don't know: left out, "не ok" would read "ok". */
const UNREAD = /[^\p{Script=Latin}\P{L}]/u;
/** Beside a yes, a sign that turns down or doubts ("ja 🙄", "ok :/"): any but those that are surely glad. */
const DOUBTS = /(?![👍👌🙏🙂😊😀😃😄😁✅✔🎉❤💪])\p{Extended_Pictographic}|[:;=]['-]?[/\\(|]/u;
const ASKS = /[?¿？؟]/;
/**
 * What is read as another word without its accents or its mark. Without them "si" is an "if" before one of these: "si puedes", "si tu
 * peux", "si está bien". "Schon" is an "already", which "schön" is not: "danke, schon gut". And "mach's gut" is a "take care", "gut jetzt" an "enough".
 */
const MEANS_ELSE =
  /(?<!\p{L})(?:si\s+(?:(?:puedes?|pu[oò]i?|quier[oe]s?|est[aá]|estoy|estar[ií]a|ser[ií]a|es|me|mi|lo|eso|te|tienes|no|as[ií]|[cç]a|ce|je|tu|vous)(?!\p{L})|[cj]['’])|schon(?!\p{L})|gut jetzt(?!\p{L})|mach(?:['’]?s| es)(?: mal)? gut)/iu;

/** The yes or no of a message in Turkish or Arabic, made only of the few words that are one. */
function onlyMoreWords(message: string, language?: SpokenIn): "yes" | "no" | null {
  const written = spelled(message);
  if (!surelyMeant(written)) return null;
  const words = written.map(foldText);
  const said = Object.entries(MORE_CONSENT).flatMap(([one, those]) => (!language || language === one ? [those] : []));
  return said.some(({ yes, filler }) => madeOf(words, yes, filler)) ? "yes" : said.some(({ no, filler }) => madeOf(words, no, filler)) ? "no" : null;
}

/** Whether a message in the five other languages is a yes, and holds nothing beside it that isn't known to go with one. */
const agrees = (message: string, words: string[], language?: SpokenIn): boolean =>
  (language ? [phrasesIn(WITH_YES, language)] : Object.values(WITH_YES.in)).some((beside) => madeOf(words, phrasesIn(YES, language), beside)) && !madeOf(words, THANKS, ALL_WELL) && !MEANS_ELSE.test(message.normalize("NFC"));

/**
 * Whether a message says yes or no to "Look this up on the web?". Both are messages made wholly of words that say so: a yes with
 * what is known to go with one ("yes, look it up online please"), a no with politeness. Anything else is null: a new question,
 * after which the assistant asks again. Only the person allows the web, so what could be a doubt, a limit or a condition is no yes.
 * `spokenIn`: the language it was heard in, where that was found out. A word of another one that merely looks like a yes is none then.
 */
export function consentWords(message: string, spokenIn?: SpokenIn): "yes" | "no" | null {
  if (message.length > LONGEST || ASKS.test(message)) return null;
  const language = lookedUpIn(message, spokenIn);
  const words = UNREAD.test(message) ? [] : spelled(message).map(plain);
  const said = agrees(message, words, language) ? "yes" : madeOf(words, phrasesIn(NO, language)) ? "no" : onlyMoreWords(message, language);
  return said === "yes" && DOUBTS.test(message) ? null : said;
}

/**
 * Whether a message is a yes or a no and nothing more: what else the person's words hold has to be handed on with them. Since
 * `consentWords` takes no other yes, this is the same for the app's own chat; an older one may still send more with a yes.
 */
export function plainConsent(message: string): boolean {
  return consentWords(message) !== null;
}

/** Looking something up, in the forms in which people ask for it: "online" asks for the web only beside one of these. */
const LOOKING = new Set(
  list(
    "such, suche, suchen, suchst, sucht, finde, finden, findest, schau, schaue, schauen, schaust, guck, gucke, gucken, sieh, schlag, schlage, nachsehen, nachschauen, nachschlagen, nachgucken, recherchier, recherchiere, recherchieren",
    "search, searching, look, looking, lookup, find, check, research, browse",
    "cherche, cherches, cherchez, chercher, recherche, rechercher, regarde, regardez, regarder, trouve, trouver, verifie, verifier",
    "busca, buscas, busque, buscar, buscalo, buscala, buscame, mira, mirar, miralo, encuentra, encontrar, averigua, investiga, consulta",
    "cerca, cerchi, cercare, cercalo, cercala, cercami, guarda, guardare, trova, trovare, controlla, verifica",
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
/** Nets of other kinds have the same names ("das Netz ist langsam", "la rete di vendita"): these are the web. */
const WEB_PHRASES = new Set(list("im netz, ins netz, aus dem netz, ubers netz, in rete, sullinternet, dallinternet, nellinternet"));
const ONLINE = new Set(list("online, en ligne, en linea, in linea, en la red"));

/** Words that are a search of the web by themselves. */
const WEB_SEARCH = new Set(
  list(
    "websuche, webrecherche, websearch, internetsuche, internetrecherche, internetsearch, onlinesuche, onlinerecherche, onlinesearch, googlesuche, googlesearch",
    "googel, googele, googeln, googelst, googelt, gegoogelt, ergoogeln, googled, googling",
    "googler, googlez, googlea, googlear, googlealo, googleame, googla, googlare, googlalo, googlami",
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
/** Not sure, which asks for nothing either: "maybe on the web". */
const MAYBE = new Set(list("maybe, perhaps, vielleicht, eventuell, peut etre, eventuellement, quizas, quiza, tal vez, forse, magari"));
const IFS = new Set(list("if, unless, provided, wenn, falls, sofern, solange, si, se, purche"));
const COSTS = new Set(list("free, cost, costs, kostenlos, gratis, umsonst, kostet, kosten, gratuit, gratuite, coute, gratuito, cuesta, costa"));
/** What limits an order that goes on from a yes: "yes, but search my notes before the web". */
const LIMITS = new Set([...IFS, ...list("but, only, once, first, before, aber, nur, bloss, einmal, erst, zuerst, vorher, mais, seulement, dabord, avant, pero, solo, primero, antes, soltanto")]);
const BEGINS_WITH_YES = new Set(list("ja, jo, jep, klar, gern, gerne, gut, ok, okay, yes, yeah, yep, sure, fine, oui, ouais, daccord, bien, si, vale, claro, certo, bene"));

const PLAIN_YES = new Set(list("ja, jo, jep, yes, yeah, yep, sure, oui, ouais, si"));
/** What may stand between a yes and an order to look: "yes, can you please search the web for hotels". */
const LEADS_TO_ORDER = new Set([
  ...BEGINS_WITH_YES,
  ...list(
    "bitte, mal, doch, dann, jetzt, einfach, kannst, konntest, konnen, konnten, du, sie",
    "please, just, then, now, can, could, would, you, go, ahead",
    "sil, te, vous, plait, stp, svp, alors, maintenant, peux, pourrais, pouvez, pourriez, tu",
    "por, favor, entonces, ahora, puedes, podrias, puede, podria",
    "per, favore, allora, adesso, ora, puoi, potresti, puo, potrebbe",
  ),
]);
const STARTS_SEARCH = new Set(list("google, do, run, make, start, mach, mache, starte, fais, faites, lance, haz, haga, fai, faccia"));

/**
 * What is written down, remembered, told by somebody or explained: an order to look behind one of these is none to the assistant now
 * ("add a task to search the web", "Aufgabe: such im Internet"), unless an "and" leads on to it ("read my note and search the web").
 */
const SPOKEN_OF = new Set(
  list(
    "task, todo, reminder, note, jot, remember, said, says, translate, you say, my list to",
    "aufgabe, notiz, erinnerung, notier, notiere, merk, merke, vermerk, vermerke, aufschreiben, sagte, gesagt, meinte, ubersetz, ubersetze, bedeutet, heisst",
    "tache, notez, rappel, a dit, traduis, traduisez, signifie, veut dire, comment dit on, ma liste de",
    "tarea, nota, recordatorio, anota, apunta, dijo, traduce, significa, quiere decir, como se dice, mi lista buscar",
    "compito, promemoria, unattivita, annota, segna, appunta, ha detto, traduci, vuol dire, come si dice, mia lista di",
  ),
);
/** To be reminded is for later, with all that follows. */
const REMINDS_ME = new Set(list("remind, erinner, erinnere, rappelle, rappelez, recuerda, recuerdame, recuerdeme, ricorda, ricordami"));
const LEADS_ON = new Set(list("and, then, und, dann, danach, et, puis, ensuite, y, luego, despues, e, ed, poi"));
/** Right behind these, an order is a thing to put somewhere, or a name: "add search the web for hotels to my list". */
const PUTS = new Set(
  list(
    "add, put, write, setz, setze, schreib, schreibe, ajoute, ajoutez, mets, ecris, anade, agrega, pon, escribe, aggiungi, metti, scrivi",
    "titled, called, named, titel, namens, intitule, intitulee, appele, appelee, titulado, titulada, llamado, llamada, intitolato, intitolata, chiamato, chiamata",
  ),
);
const LATER = new Set(list("later, someday, some day, spater, irgendwann, plus tard, mas tarde, piu tardi"));
const TOMORROW = new Set(list("tomorrow, morgen, ubermorgen, demain, manana, domani"));
/** Before a "tomorrow" that is only what the search is about ("the weather for tomorrow"), and before the "morgen" and "mañana" that are a morning. */
const ABOUT = new Set(list("for, of, until, guten, heute, fur, von, bis, pour, de, para, la, esta, per, di"));
/** What may stand between an order to look and the day that puts it off: "look it up tomorrow". */
const LITTLE = new Set(list("it, that, this, up, for, please, das, es, mal, bitte, mir, danach, nach, ca, le, lo, me, moi, mi"));

/** Names the web as the place not to look. "Search the web instead" asks for it: only an "instead of" doesn't. */
const NOT_THERE = list(
  "statt, anstatt, anstelle, ausser, als im, als das, als aus",
  "instead of, rather than, than the, than on, except, off, avoid, stop, away from the web, away from the internet",
  "cancel the, skip the, forget the, drop the, kill the, end the, leave the",
  "lass die, lass das, lass es, vergiss die, vergiss das, brich die, beende die, stopp, abbrechen, verzichte, spar dir",
  "annule la, annuler la, annulez la, laisse la, laisse tomber, oublie la, arrete la, arretez la",
  "cancela la, cancelar la, deja la, olvida la, deten la",
  "annulla la, annullare la, lascia la, lascia perdere, lascia stare, dimentica la, ferma la, lontano dal web, lontano da internet",
  "au lieu, plutot que, sauf, que sur",
  "en lugar, en vez, excepto, salvo, que en",
  "invece di, invece che, invece del, anziche, piuttosto che, tranne, eccetto, che su",
).concat(
  // To be turned off
  each("schalt die, schalte die, deaktivier die, deaktiviere die, hor mit der, hore mit der", "websuche, internetsuche, webrecherche, internetrecherche"),
  each("disable, disable the, pause, pause the, hold, hold the, block, block the", "web, internet"),
  each("desactive, desactivez, desactiver, coupe, coupez, couper", "la recherche, internet, le web"),
  each("desactiva, desactivar, apaga, apagar, corta", "la busqueda, internet, el internet, la web"),
  each("disattiva, disattivare, spegni, spegnere, blocca", "la ricerca, internet, il web"),
  // Done by the person: "I'll search the web myself", "ich habe schon im Internet gesucht"
  each("lass mich, selbst, selber, schon, bereits", "im internet, im web, im netz, googeln"),
  each("let me, ill, i will, i already, ive already, i have already", "search, look, check, google, searched, looked, checked, googled"),
  each("laisse moi, je vais", "chercher, regarder"),
  each("moi meme", "sur, en ligne"),
  each("dejame, voy a", "buscar, mirar"),
  list("jai deja cherche, jai deja regarde, je chercherai, je regarderai, ya busque, ya he buscado, ya mire, ya he mirado, lo busco yo, busco yo, lo buscare, buscare yo, yo mismo en, yo misma en"),
  each("fammi, lasciami", "cercare, guardare"),
  list("ho gia cercato, ho gia guardato, cerco io, guardo io, cerchero, guardero"),
  // To be put on a list
  each("googeln, suchen", "auf die liste, auf meine liste, zu meiner liste, auf die einkaufsliste"),
  // To be asked first, or only once the person says so: "ask me before you search the web"
  each("ask me, check with me", "before, first"),
  each("before", "you search, you look, you use, you google, searching, using, googling, looking online, looking on, looking up, looking anything"),
  list("always ask, ask first, tell me before, let me know before, only if, only when, only after, unless i"),
  each("frag mich, fragen sie mich", "bevor, ehe, erst, zuerst, vorher, immer"),
  each("bescheid, bevor du, bevor sie, ehe du", "bevor, im internet, ins internet, im web, im netz, online"),
  list("nur wenn, wenn ich es sage, wenn ich es dir sage"),
  each("demande moi, demandez moi, previens moi, prevenez moi", "avant, dabord, toujours"),
  each("avant de", "chercher, rechercher, utiliser, googler"),
  list("seulement si, seulement quand, que si je"),
  each("preguntame, pregunteme, avisame, aviseme", "antes, primero, siempre"),
  each("antes de", "buscar, usar, googlear"),
  list("solo si, solo cuando"),
  each("chiedimi, avvisami", "prima, sempre"),
  each("prima di", "cercare, usare, googlare"),
  list("solo se, solo quando"),
);
/** What is said of a search of the web orders none: "ok, the web search can wait", "die Websuche ist zu teuer". */
const SAID_OF_IT =
  /^ (?:(?:ok|okay|well|gut|bon|bueno|beh|va bene|a|the|your|die|eine|deine|la|une|ta|una|tu) ){0,4}(?:(?:web|internet) search|websuche|internetsuche|webrecherche|internetrecherche|recherche (?:web|internet)|busqueda (?:web|en internet)|ricerca (?:web|su internet)) (?:can|could|is|was|will|costs|takes|kann|ist|war|kostet|dauert|peut|est|etait|coute|prend|puede|es|esta|era|cuesta|tarda|puo|e|costa|dura) /;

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

/** Whether some words, or the two or three that end with the one at a place, are among phrases. */
const endsAt = (phrases: Set<string>, words: string[], at: number): boolean =>
  phrases.has(words[at]!) || (at > 0 && phrases.has(`${words[at - 1]} ${words[at]}`)) || (at > 1 && phrases.has(`${words[at - 2]} ${words[at - 1]} ${words[at]}`));

/** Whether a "tomorrow" says when to look: "search tomorrow on the web", "look it up on the web tomorrow", "but only tomorrow". */
function putsOff(words: string[], at: number): boolean {
  if (LATER.has(words[at]!) || endsAt(LATER, words, at)) return true;
  if (!TOMORROW.has(words[at]!) || ABOUT.has(words[at - 1] ?? "")) return false;
  const order = (word = "") => LOOKING.has(word) || SEARCHES.has(word) || WEB.has(word);
  const next = words[at + 1];
  if (order(next) || (at === 0 && /^(?:im|on|sur|en|su|online)$/.test(next ?? "")) || LIMITS.has(words[at - 1] ?? "")) return true;
  let before = at - 1;
  while (at - before < 4 && LITTLE.has(words[before] ?? "")) before--;
  return order(words[before]) || endsAt(ONLINE, words, before) || endsAt(WEB_PHRASES, words, before);
}

/** Whether a sentence, given as its words, asks for the web by naming it, now and of the assistant. */
function asksForTheWeb(sentence: string[]): boolean {
  const reminds = sentence.findIndex((word) => REMINDS_ME.has(word));
  const words = reminds < 0 ? sentence : sentence.slice(0, reminds);
  const looks = words.some((word) => LOOKING.has(word));
  if (words.some((_, at) => putsOff(words, at)) || (words[0] === "what" && words.at(-1) === "mean")) return false;
  /** What stands behind this place is only spoken of. */
  let spokenOf = false;
  return words.some((word, at) => {
    const before = words[at - 1] ?? "";
    const twoBefore = `${words[at - 2] ?? ""} ${before}`;
    const after = words[at + 1] ?? "";
    if (LEADS_ON.has(word)) spokenOf = false;
    else if (endsAt(SPOKEN_OF, words, at) || (PUTS.has(word) && (LOOKING.has(after) || SEARCHES.has(after) || after === "google" || after === "im"))) spokenOf = true;
    // "Schreib mir auf, dass …", "write this down"
    else if ((word === "auf" || word === "down") && words.slice(Math.max(0, at - 3), at).some((said) => /^(?:schreibe?|write)$/.test(said))) spokenOf = true;
    if (spokenOf) return false;
    if (endsAt(WEB_PHRASES, words, at) || WEB_SEARCH.has(word)) return true;
    if (OF_ANOTHER_NAME.has(after)) return false;
    if (looks && endsAt(ONLINE, words, at)) return true;
    const google = word === "google";
    if (!google && !WEB.has(word)) return false;
    if (SEARCH.has(after) && (ONE.has(before) || at === 0)) return true;
    if (SEARCHES.has(before) || (ARTICLES.has(before) && SEARCHES.has(words[at - 2] ?? ""))) return true;
    if (google) return (after !== "" && (at === 0 || BEFORE_VERB.has(before))) || (looks && AT_GOOGLE.has(before));
    return IN_THE_WEB.has(before) || IN_THE_WEB.has(twoBefore);
  });
}

/** The words of a sentence without those of its addresses. */
const wordsBesideAddresses = (sentence: string): string[] =>
  spelled(
    sentence
      .split(/\s/)
      .filter((piece) => !isAddress(piece))
      .join(" ")
      // "Online-Banking" is one word, and so is "Web-Suche".
      .replace(/(web|internet|online|google)-(?=\p{L})/giu, "$1"),
  );

/** A line of a list: "- internette otel ara" is something to do some day. Read for Turkish and Arabic only. */
const LIST_ITEM = /^[^\S\n\r\u2028\u2029]*(?:[-*•+–]|\d{1,2}[.)]|\[[ xX]?\]|☐)\s/m;
/** What stands in quotes is spoken of: 'What does "search the web" mean?' */
const QUOTED = /["“”„«][^"“”„«»]*["“”»]|(?<![\p{L}\p{N}])['‘‚`][^'’‘‚`]*['’‘`](?![\p{L}\p{N}])/gu;
/** A sentence up to its colon and without its quotes: neither is an order, but what is to be written, found or explained. */
const unquoted = (sentence: string): string => sentence.replace(QUOTED, " … ").split(/:(?!\d)/)[0]!;
/** Whether a sentence that names the web is unsure, sets a price or a limit, and so asks for nothing: "maybe on the web", "yes, if it is free". */
const inDoubt = (words: string[]): boolean =>
  words.some((_, at) => endsAt(MAYBE, words, at)) ||
  (words.some((word) => IFS.has(word)) && words.some((word) => COSTS.has(word))) ||
  (BEGINS_WITH_YES.has(words[0] ?? "") && words.some((word, at) => at > 0 && LIMITS.has(word)));

/**
 * Whether a sentence begins with a yes and holds no order to look behind it. It may be the answer to the assistant's question, and
 * names the web for something else: "ja, das steht im Internet", "yes, switch the web search off", "oui, laisse-moi chercher sur internet".
 */
function yesWithoutOrder(sentence: string): boolean {
  if (!PLAIN_YES.has(spelled(sentence.slice(0, LONGEST)).map(plain)[0] ?? "")) return false;
  return !sentence.split(/[,:–—]/).some((part) => {
    const words = spelled(part).map(plain);
    let begins = true;
    return words.some((word, at) => {
      // Alone it is a sound ("sí, mira, está en internet"), and with an "ich" behind it no order ("ja, such ich selbst").
      if (begins && (LOOKING.has(word) || SEARCHES.has(word) || WEB_SEARCH.has(word) || STARTS_SEARCH.has(word))) return at + 1 < words.length && words[at + 1] !== "ich";
      // German has the verb at the end: "kannst du im Internet nach Hotels suchen".
      if (begins && word === "du" && LOOKING.has(words.at(-1)!)) return true;
      begins = LEADS_ON.has(word) || (begins && LEADS_TO_ORDER.has(word));
      return false;
    });
  });
}

/**
 * Whether a question itself asks for the web, by naming it as the place to look ("search the web for…", "google…", "im
 * Netz", "cherche en ligne") or by an address: the person then needs no further question before a lookup. A website, a
 * web app or online banking is something else. Read sentence by sentence; one that also holds a "not", an "instead of" or a
 * doubt counts for nothing, so that the assistant asks. Nor does what is to be written down, stands in quotes or is for later.
 * In Turkish and Arabic such a sentence also takes back what was asked before it.
 */
export function namesTheWeb(message: string): boolean {
  let asked = false;
  /** Behind a line that ends with a colon stands what is to be written down: "Shopping list:", and then the list. */
  let listed = LIST_ITEM.test(message);
  let headed = false;
  // An address keeps its dots: only a mark followed by a space, or the end, closes a sentence.
  for (const sentence of message.replace(QUOTED, (quote) => quote.replace(/[.!?…;؛؟](?=\s)|\n/g, " ")).split(/[.!?…;؛؟](?=\s|$)|\n/)) {
    const written = wordsBesideAddresses(sentence);
    const more = moreLanguageOf(written);
    const inList = listed;
    if (/:\s*$/.test(sentence)) listed = headed = true;
    if (more && moreDoubt(more, written)) {
      asked = false;
      continue;
    }
    const words = written.map(plain);
    if (!ADDRESS.test(sentence) && !(more ? !inList && moreAsks(more, unquoted(sentence).split(/[,،]/).map(wordsBesideAddresses)) : !(inList && headed) && !inDoubt(words) && !yesWithoutOrder(sentence) && asksForTheWeb(wordsBesideAddresses(unquoted(sentence)).map(plain)))) continue;
    const text = ` ${words.join(" ")} `;
    if (words.some((word) => NOT_WORDS.has(word)) || SAID_OF_IT.test(text) || NOT_THERE.some((phrase) => text.includes(` ${phrase} `))) continue;
    if (!more) return true;
    asked = true;
  }
  return asked;
}

/** Stands for an address among the words of a sentence. */
const AN_ADDRESS = "@";
/** The web in one word, whatever stands before it. */
const THE_WEB = new Set(list("web, internet, linternet, dinternet, sullinternet, dallinternet, nellinternet, google"));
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
  ),
);
const WITHOUT = new Set(list("ohne, without, sans, sin, senza"));
/** What may stand between a "not" and the web where no other verb is needed: "nicht im Internet", "no web", "pas sur le web". */
const LINKS = new Set(list("im, ins, in, das, aus, dem, uber, ubers, on, the, from, to, any, with, bei, sur, le, la, dans, de, en, el, por, con, su, sul, nel, dal, da, a, al"));
/** What is done with the web or a page of it, beside the words of looking something up. */
const USES = new Set(
  list(
    "geh, gehe, gehen, offne, offnen, lies, lesen, ruf, rufe, besuch, besuche, benutzen, verwenden, nutzen, googel, googele, googeln",
    "go, going, open, opening, read, reading, visit, visiting, fetch, load, using, google, googling",
    "va, vas, allez, aller, ouvre, ouvrez, ouvrir, lis, lisez, lire, visite, visitez, utilisez, utiliser, googler",
    "vayas, ir, abras, abre, abrir, leas, lee, leer, visites, uses, utilices, usar, utilizar, busques, busque, mires, consultes, googlees, googlear",
    "andare, aprire, apri, leggere, leggi, visitare, usare, utilizzare, googlare",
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
    const written = part
      .replace(/(web|internet|online|google)-(?=\p{L})/giu, "$1")
      // "N'oublie pas": the word is "oublie".
      .replace(/(?<!\p{L})n['’](?=\p{L})/giu, "")
      .split(/\s+/)
      .flatMap((piece) => (ADDRESS.test(piece) || isBareAddress(piece) ? [AN_ADDRESS] : isAddress(piece) ? [] : spelled(piece)));
    if (turnsDown(written.map(plain)) || moreRefuses(written)) return true;
  }
  return false;
}

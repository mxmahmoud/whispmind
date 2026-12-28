/**
 * A person's own words about looking something up on the web, read without a model: a short yes or no to the assistant's
 * question "Look this up on the web?", typed or spoken, and whether a question itself names the web. All five languages
 * of the app count at once, whatever the language of the interface: people answer in the one they speak, and a voice is
 * not always heard in the language that was set.
 *
 * Both err on the side of asking: what is not plainly a yes is none, and a sentence that names the web and holds a
 * "not" allows nothing.
 */

/** The words of a text: small letters without accents, apostrophes closed ("don't" is "dont", "d'accord" is "daccord"). */
const wordsOf = (text: string): string[] =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/['’‘`´]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const list = (...lines: string[]) => lines.flatMap((line) => line.split(",").map((entry) => entry.trim())).filter(Boolean);
/** Whether a text begins with a phrase, as whole words. */
const begins = (text: string, phrase: string) => text === phrase || text.startsWith(`${phrase} `);

/** Said before the answer, and meaning nothing: politeness, a sound, a "but" as in "aber ja" or "mais non". */
const SOFT = list(
  "please, bitte, sil vous plait, sil te plait, svp, stp, por favor, porfa, per favore, per piacere",
  "oh, ah, ach, ahm, hm, hmm, um, uh, eh, na, nun, also, well, alors, ben, bah, pues, allora, beh, ecco",
  "aber, but, mais, pero, ma",
);

/** What a yes begins with. */
const YES = list(
  // German
  "ja, jaja, jo, joa, jap, jep, jup, jawohl, klar, logo, gern, gerne, sicher, sicherlich, naturlich, unbedingt, doch, gut, in ordnung, einverstanden, passt, genau",
  "mach das, mach es, mach mal, mach ruhig, mach nur, tu das, auf jeden fall, von mir aus, meinetwegen",
  // English
  "yes, yeah, yea, yep, yup, aye, sure, ok, okay, okey, alright, all right, fine, of course, certainly, absolutely, definitely",
  "go ahead, go on, go for it, do it, do that, do so",
  // French
  "oui, ouais, ouaip, si, daccord, d accord, bien, bien sur, volontiers, avec plaisir, vas y, allez y, fais le, faites le, entendu, parfait, ca marche",
  // Spanish
  "vale, claro, de acuerdo, por supuesto, bueno, adelante, hazlo, venga, dale, perfecto, con gusto",
  // Italian
  "va bene, certo, certamente, daccordo, d accordo, volentieri, bene, fallo, vai pure, vai avanti, procedi, perfetto",
);
/** A yes only when nothing else is said: with more words these begin something else ("always when I ask…"). */
const YES_ALONE = new Set(list("immer, always, toujours, siempre, sempre, mach, vai"));

/** What a no begins with: a no word, or a word that turns down what follows ("nicht jetzt", "don't", "pas maintenant"). */
const NO = list(
  "nein, nee, ne, nicht, nichts, nie, niemals, kein, keine, keinen, keinesfalls, lieber nicht, besser nicht, bloss nicht, auf keinen fall, lass, stopp, halt, abbrechen",
  "no, nope, nah, not, never, dont, do not, rather not, better not, stop, cancel",
  "non, pas, jamais, surtout pas, plutot pas",
  "nunca, jamas, mejor no",
  "mai, meglio di no",
);

/** A word that takes a yes back, wherever it stands: "ja, aber nicht im Internet" is no yes. */
const NOT = new Set(
  list(
    "nicht, nichts, nie, niemals, nein, nee, ne, kein, keine, keinen, keinem, keiner, keines, keinesfalls, ohne",
    "not, no, nope, never, dont, doesnt, wont, cant, cannot, shouldnt, without, neither, nor",
    "non, pas, jamais, sans, rien, aucun, aucune",
    "nunca, jamas, sin, ni, tampoco, ningun, ninguna, nada",
    "mai, senza, nessun, nessuna, niente, neanche, nemmeno",
  ),
);

/** Said to agree, though it holds a no word. */
const NO_OBJECTION = list("no problem, no worries, kein problem, pas de probleme, pas de souci, aucun probleme, sin problema, ningun problema, nessun problema");
/** The same, where it ends what is said: further on in a sentence it asks something ("why not in my pages?"). */
const WHY_NOT = list("why not, warum nicht, wieso nicht, warum denn nicht, pourquoi pas, por que no, perche no");

/** The longest message read as an answer to the question: anything longer says more than yes or no. */
const LONGEST = 80;

/**
 * Whether a short message says yes or no to "Look this up on the web?": a yes begins it (after polite words) and nothing
 * in it takes the yes back; a no begins it. Anything else, and anything long, is null: a new question.
 */
export function consentWords(message: string): "yes" | "no" | null {
  const said = message.trim();
  if (!said || said.length > LONGEST) return null;
  let text = ` ${wordsOf(said).join(" ")} `;
  for (const phrase of NO_OBJECTION) text = text.split(` ${phrase} `).join(" yes ");
  text = text.trim();
  for (const phrase of WHY_NOT) {
    if (text === phrase || text.endsWith(` ${phrase}`)) text = `${text.slice(0, text.length - phrase.length)}yes`;
  }
  for (let skipped = true; skipped; ) {
    skipped = false;
    for (const phrase of SOFT) {
      if (!begins(text, phrase)) continue;
      text = text.slice(phrase.length).trimStart();
      skipped = true;
    }
  }
  if (!text) return null;
  if (NO.some((phrase) => begins(text, phrase))) return "no";
  if (YES_ALONE.has(text)) return "yes";
  if (!YES.some((phrase) => begins(text, phrase))) return null;
  return text.split(" ").some((word) => NOT.has(word)) ? null : "yes";
}

/** Words made with "web" that name it too; "webinar" and the like do not. */
const WEB_WORDS = new Set(list("web, www, website, websites, webseite, webseiten, webpage, webpages, websuche, websearch, webrecherche, online, onlinesuche, onlinerecherche, netz, rete"));
/** A word that names the web: one of the list, anything made with "internet", and "google" as a noun or a verb ("googeln", "gegoogelt", "googled"). */
const isWebWord = (word: string) => WEB_WORDS.has(word) || word.startsWith("internet") || /^(?:ge|er)?goog(?:el|l[aeio])/.test(word);
const WEB_PHRASES = ["en ligne", "en linea"];

/**
 * Whether a question itself asks for the web, by naming it as a whole word ("search the web for…", "google…", "im Netz",
 * "en ligne"): the person then needs no further question before a lookup. Read sentence by sentence; a sentence that names
 * the web and also holds a "not" ("don't search the internet") counts for nothing, so that the assistant asks.
 */
export function namesTheWeb(message: string): boolean {
  // An address keeps its dots: only a mark followed by a space, or the end, closes a sentence.
  for (const sentence of message.split(/[.!?…;:]+(?=\s|$)|\n+/)) {
    const words = wordsOf(sentence);
    const text = words.join(" ");
    if (!words.some(isWebWord) && !WEB_PHRASES.some((phrase) => ` ${text} `.includes(` ${phrase} `))) continue;
    if (!words.some((word) => NOT.has(word))) return true;
  }
  return false;
}

import { fold } from "./ai-changes.js";
import { wordsOf } from "./ai-look.js";

/**
 * Whether a message goes on from the answer before it: "write that down", "schreib das auf", "note ça". It decides whether a request is given
 * an earlier answer that rests on texts from outside (ai-quick.ts), as whatever is changed after that waits for a press. So `pointsBack`
 * is a closed list of whole phrases in the app's languages, and one that goes on with words of its own ("schreib das auf: Reifen wechseln")
 * isn't among them: that is a note, and no matter of the answer before it. The words are compared as `fold` writes them.
 */

/** What may stand behind such a phrase: a few words, and none after a colon, where something new would come. */
const UP_TO = (most: number) => `(?: [^\\s:;]+){0,${most}}`;
/** A phrase that ends the message, with politeness (`fill`) and a place (`at`: "into my notes", "as the place of the dentist") behind it. */
const ended = (fill: string, at: string) => `(?:,? (?:${fill}))*(?: (?:${at})${UP_TO(6)})?(?:,? (?:${fill}))*[ .!?,؟،]*$`;

const ENGLISH = (() => {
  const it = "(?:(?:all|both|everything) of (?:that|this|it|these|those|them)|all (?:that|this)|that|this|it|these|those|them|both|the (?:first|second|third|last)(?: one)?)";
  const end = ended("please|thanks|thank you|anyway|too|as well|also|for me|for us|now|then|again|somewhere|there|here|down", "in|into|on|onto|to|under|below|as|at|for|with");
  return [
    `(?:write|jot|take|put|get|note) ${it} down${end}`,
    `(?:add|save|keep|store|record|enter|copy|put|log|write|include) ${it}${end}`,
    // "Note that the car needs new tires" says something new.
    `note (?!that (?:in|on|at|for|to|with) )${it}${end}`,
    `(?:make|create|write)(?: me)? (?:a|an|one)(?: new)? (?:page|note|list|entry|row|task|table|summary) (?:of|from|out of|about|for|with) ${it}${end}`,
    `turn ${it} into${UP_TO(6)}[ .!?]*$`,
    `remind (?:me|us) (?:of|about) ${it}${UP_TO(5)}[ .!?]*$`,
  ];
})();

const GERMAN = (() => {
  const nth = "(?:erste|zweite|dritte|letzte)";
  const it = `(?:das (?:alles|ganze|hier|${nth})|die (?:${nth}|beiden)|den ${nth}n|all das|alles(?: das)?|das|dies(?:es)?|es|beides|sie)`;
  const fill = "bitte|mal|doch|trotzdem|mir|dir|uns|euch|noch|jetzt|auch|gleich|so|eben|kurz|einfach|also|dann|irgendwo|danke";
  const soft = `(?: (?:${fill}))*`;
  // "Auf" and "an" are also the ends of a verb ("schreib das auf Reifen wechseln"): as a place they need more.
  const its = "(?:die|der|den|das|dem|meine?[rnm]?|unsere?[rnm]?|eine?[rnm]?|diese[rnms]?)";
  const at = `(?:auf|an) ${its}|in|ins|im|ans|zu|zum|zur|unter|bei|beim|als|fur|furs`;
  const end = ended(`${fill}|auf|fest|ein|hinzu|dazu|ab|rein|nieder|mit auf|mit rein`, at);
  const verb = "schreibe?|notiere?|merke?|halte?|trage?|nimm|setze?|fuge?|speichere?|speicher|packe?|lege?|ubernimm|kopiere?|erganze?|sichere?";
  const last = "aufschreiben|notieren|eintragen|festhalten|speichern|hinzufugen|merken|ubernehmen|reinschreiben|dazuschreiben|ablegen|erganzen";
  return [
    `(?:${verb}|(?:schreibst|notierst|tragst|setzt|fugst|speicherst|ubernimmst) du|(?:schreiben|notieren|tragen|setzen|fugen|speichern|ubernehmen) sie)${soft} ${it}${end}`,
    `(?:^|du |sie |bitte )${it}${soft}(?: (?:${at})${UP_TO(5)})? (?:${last})[ .!?]*$`,
    `(?:mache?|erstelle?|schreibe?|lege?)${soft} (?:daraus|davon|daruber|damit)${UP_TO(6)}[ .!?]*$`,
    `erinnere?${soft} (?:mich|uns)${UP_TO(5)} daran${UP_TO(4)}[ .!?]*$`,
  ];
})();

const FRENCH = (() => {
  const nth = "(?:premiere?|deuxieme|seconde?|troisieme|derniere?)";
  const it = `(?:tout (?:ca|cela)|ca|cela|ceci|les deux|(?:le|la) ${nth})`;
  const verb = "note|notez|noter|ecris|ecrivez|ecrire|ajoute|ajoutez|ajouter|mets|mettez|mettre|enregistre|enregistrez|enregistrer|garde|gardez|garder|inscris|inscrivez|inscrire|copie|copiez|copier|sauvegarde|sauvegardez|sauvegarder";
  const end = ended("s['’]il te plait|s['’]il vous plait|merci|quand meme|aussi|quelque part|maintenant|alors", "a|au|aux|dans|sur|sous|comme|pour|en|avec|chez");
  return [
    `(?:${verb})(?:[- ]moi)? ${it}${end}`,
    `(?:${verb})-l(?:e|a|es)(?:-moi)?${end}`,
    `(?:l['’]|le |la |les )(?:noter|ecrire|ajouter|mettre|enregistrer|garder|inscrire|copier|sauvegarder)${end}`,
    `(?:fais|faites)[- ](?:moi )?en une? (?:page|note|liste|tache|resume)${UP_TO(6)}[ .!?]*$`,
    `rappelle(?:z)?[- ](?:moi ca|moi cela|le[- ]moi)${UP_TO(5)}[ .!?]*$`,
  ];
})();

/** Verbs of Spanish and Italian with the pronoun they are written together with: "apúntalo", "segnamelo". */
const SPANISH_IT = "(?:apunta|anota|escribe|guarda|anade|agrega|pon|mete|copia|registra|apunte|anote|escriba|guarde|anada|agregue|ponga|apuntar|anotar|escribir|guardar|anadir|agregar|poner)(?:me|te|nos)?l[oa]s?";
const ITALIAN_IT = "(?:scrivi|segna|annota|aggiungi|salva|metti|copia|registra|inserisci|scriva|segni|annoti|aggiunga|salvi|metta|scriver|segnar|annotar|aggiunger|salvar|metter|inserir)(?:me|te|ce)?l[oaie]";

const SPANISH = (() => {
  const nth = "(?:primer[oa]|segund[oa]|tercer[oa]|ultim[oa])";
  const it = `(?:todo (?:esto|eso)|esto|eso|aquello|todo|l[oa]s dos|(?:el|la) ${nth})`;
  const verb = "apunta|anota|escribe|guarda|anade|agrega|pon|mete|copia|registra|apunte|anote|escriba|guarde|anada|agregue|ponga|apuntar|anotar|escribir|guardar|anadir|agregar|poner";
  const end = ended("por favor|gracias|de todos modos|igualmente|tambien|ahora|en algun sitio", "en|a|al|para|como|con|bajo");
  return [
    `(?:${verb}) ${it}${end}`,
    `${SPANISH_IT}${end}`,
    `l[oa]s? (?:puedes|podrias|puede|podria) (?:apuntar|anotar|escribir|guardar|anadir|agregar|poner)${end}`,
    `haz(?:me)? una? (?:pagina|nota|lista|tarea|resumen) (?:con|de|sobre) ${it}${end}`,
    `recuerda(?:me|nos)lo${UP_TO(5)}[ .!?]*$`,
  ];
})();

const ITALIAN = (() => {
  const nth = "(?:prim[oa]|second[oa]|terz[oa]|ultim[oa])";
  const it = `(?:tutto (?:questo|quello)|questo|quello|cio|tutto|entramb[ie]|(?:il |la |l['’])${nth})`;
  const verb = "scrivi|segna|annota|aggiungi|salva|metti|copia|registra|inserisci|scriva|segni|annoti|aggiunga|salvi|metta|scrivere|segnare|annotare|aggiungere|salvare|mettere|inserire";
  const end = ended("per favore|grazie|lo stesso|comunque|anche|adesso|ora|da qualche parte", "in|nel|nell['’]\\S+|nella|nelle|nei|negli|a|al|alla|alle|ai|su|sul|sulla|sulle|sui|come|per|con|sotto|tra");
  return [
    `(?:${verb}) ${it}${end}`,
    `${ITALIAN_IT}${end}`,
    `l[oaie] (?:puoi|potresti|puo|potrebbe) (?:scrivere|segnare|annotare|aggiungere|salvare|mettere|inserire)${end}`,
    `fanne una? (?:pagina|nota|lista|attivita|riassunto)${UP_TO(6)}[ .!?]*$`,
    `ricorda(?:me|ce)lo${UP_TO(5)}[ .!?]*$`,
  ];
})();

/** In Turkish the verb ends the sentence: "bunu listeye ekle", "bunu not alır mısın?". */
const TURKISH = (() => {
  const it = "(?:yine de )?(?:bunun hepsini|bunlarin hepsini|bunu|sunu|onu|bunlari|sunlari|onlari|hepsini|ikisini de|(?:birinciyi|birincisini|ikinciyi|ikincisini|ucuncuyu|ucuncusunu|sonuncuyu|sonuncusunu))";
  const order = "(?:y?[iu]n(?:[iu]z)?|sene|sana|(?:y?[ae]bil)?[aeiu]?r m[iu]s[iu]n(?:iz)?)?(?: lutfen)?[ .!?]*$";
  return [`${it}${UP_TO(4)} (?:yaz|not al|not e[td]|kayde[td]|ekle|koy|gir|hatirlat)${order}`, `(?:bundan|bununla|bunlardan|bunlarla) (?:bana )?(?:bir )?(?:yeni )?(?:sayfa|not|liste|gorev|ozet) (?:olustur|yap|hazirla)${order}`];
})();

/** In Arabic the pronoun is written onto the verb ("اكتبه", "دوّنها"), and so is an "and" before it. */
const ARABIC = (() => {
  const verb = "(?:اكتب|دون|سجل|اضف|ضف|احفظ|ضع|حط|انسخ)ي?";
  const it = "(?:كل )?(?:هذا|هذه|ذلك|تلك)(?: كله)?|الاول|الثاني|الثالث|الاخير|كليهما";
  const end = ended("من فضلك|لو سمحت|رجاء|شكرا|علي اي حال|ايضا|لي|لنا|الان", "في|الي|علي|ضمن|تحت|مع|ك\\S+|ل\\S+");
  return [`[وف]?${verb}(?:ها|هم|هما|ه)${end}`, `[وف]?${verb}(?: لي| لنا)? (?:${it})${end}`, `[وف]?ذكر(?:ني|نا) ب(?:هذا|ذلك|ها|ه)${UP_TO(5)}[ .!?؟]*$`];
})();

const BACK = [ENGLISH, GERMAN, FRENCH, SPANISH, ITALIAN, TURKISH, ARABIC].map((phrases) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${phrases.join("|")})`, "u"));

/** Whether a message asks in one of these whole phrases for something to be done with what was just answered. */
export const pointsBack = (message: string): boolean => {
  const text = fold(message);
  return text.length <= 200 && BACK.some((phrases) => phrases.test(text));
};

/** Words that speak of something named before them, or of one among several. The German "das" is one only where no noun follows it. */
const POINTING = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:" +
    "that|this|these|those|it|them|ones?|both|first|second|third|above|" +
    "dies(?:e[rnms]?)?|es|ihn|davon|daraus|damit|dazu|daruber|darin|daran|beide[ns]?|(?:erste|zweite|dritte|letzte)[rnms]?|" +
    "ca|cela|ceci|celui|celles?|ceux|(?:premier|dernier)(?:e?s?)|deuxiemes?|" +
    "esto|eso|aquello|(?:primer|segund|tercer|ultim)[oa]s?|" +
    "quest[oaie]|quell[oaie]|cio|(?:prim|second|terz|ultim)[oaie]|" +
    "bunu?|sunu?|onu|bunlar\\p{L}*|sunlar\\p{L}*|onlar\\p{L}*|birinci\\p{L}*|ikinci\\p{L}*|ucuncu\\p{L}*|sonuncu\\p{L}*|" +
    `هذا|هذه|ذلك|تلك|الاول|الثاني|الثالث|الاخير|${SPANISH_IT}|${ITALIAN_IT}` +
    ")(?![\\p{L}\\p{N}])|\\p{L}-l(?:e|a|es)(?!\\p{L})",
  "u",
);
const THE_GERMAN = /(?<![\p{L}\p{N}])[Dd]as(?![\p{L}\p{N}])(?!\s+\p{Lu})/u;
/** Whether a message holds such a word. */
export const speaksOfSomething = (message: string): boolean => POINTING.test(fold(message)) || THE_GERMAN.test(message.normalize("NFC"));

/** Letters that a word has at least to count as one that two texts share. */
const TELLING = 4;
/** Whether a message may be about a text: it speaks of something named before, or both hold a word that says something. In doubt it is. */
export function mayBeAbout(message: string, text: string): boolean {
  if (speaksOfSomething(message)) return true;
  const asked = wordsOf(message).filter((word) => word.length >= TELLING);
  const said = new Set((fold(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length >= TELLING));
  return asked.some((word) => said.has(word) || [...said].some((other) => other.startsWith(word) || word.startsWith(other)));
}

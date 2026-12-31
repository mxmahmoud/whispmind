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
    `(?:add|save|keep|store|record|remember|enter|copy|put|log|write|include) ${it}${end}`,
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
    `(?:schreib|notier|merk|halt|trag|setz|speicher|pack|leg)['’]?s${end}`,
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
    `(?:prends|prenez|prendre)(?:-en)? note(?: de (?:ca|cela))?${end}`,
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
    `tom[ae](?:me)? nota(?: de (?:esto|eso|ello))?${end}`,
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
    `prend[ia](?:ne)? nota(?: di (?:questo|quello|cio))?${end}`,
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

/** What may stand before such a phrase and says nothing new: a yes, thanks, who is asked. */
const LEADS = new Set(
  (
    "ok okay yes yeah yep sure great good fine perfect nice cool super thanks thank you please and then so well now can could would will " +
    "ja jo gut genau prima toll klasse perfekt danke schon bitte und dann also kannst konntest wurdest konnen konnten wurden du sie mal " +
    "oui merci parfait tres bien bon d accord et puis alors tu vous peux pourrais pouvez pourriez " +
    "si gracias perfecto vale muy y entonces luego bueno genial claro puedes podrias puede podria me lo la " +
    "grazie perfetto bene e poi allora va ottimo certo puoi potresti puo potrebbe mi " +
    "evet tamam tesekkurler tesekkur ederim guzel lutfen ve peki harika o zaman " +
    "نعم حسنا شكرا تمام ثم طيب ممتاز رائع هل يمكنك ان من فضلك لو سمحت"
  ).split(" "),
);
/** So many other words before it are news of their own, and the phrase means those: "the electrician comes at nine, write that down". */
const NEWS = 4;

/** Where such a phrase stands in a message (folded): what is before it, and whether that is what it speaks of. Null where there is none. */
function phraseIn(text: string): { before: string; ofItself: boolean } | null {
  const at = Math.min(...BACK.map((phrases) => phrases.exec(text)?.index ?? Infinity));
  if (at === Infinity) return null;
  const before = text.slice(0, at);
  return { before, ofItself: (before.match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !LEADS.has(word)).length >= NEWS };
}

/** Whether a message asks in one of these whole phrases for something to be done with what was just answered. */
export const pointsBack = (message: string): boolean => {
  const text = fold(message);
  return text.length <= 200 && phraseIn(text)?.ofItself === false;
};

/** What follows a word that stands for something by itself. Before a noun the same word is mostly an article or a number: "the second floor", "questa settimana". */
const ALONE =
  "(?= *(?:$|[.,;:!?،؛؟]|(?:down|up|to|into|in|on|onto|as|at|for|of|too|again|please|and|or|with|from|is|was|are|were|sounds?|looks?|also|instead|now|then|there|would|should|will|can|" +
  "a|au|aux|dans|sur|pour|en|et|ou|est|comme|aussi|avec|de|al|para|como|con|y|o|es|por|tambien|nel|nella|alla|su|sul|sulla|come|per|e|di|anche|va|في|الي|علي|من|مع)(?![\\p{L}\\p{N}])))";
/** Words that speak of something named before them, or of one among several. Those of German that may be articles are looked at as they are written (THE_GERMAN). */
const POINTING = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:" +
    // Not the "it" of "it smells in room four" and "when it rains", nor the German one of "es fehlt noch Salz".
    "(?<!^|(?:^| )(?:when|if|as|because|that|and|but|so|is|was|does|then|while|until|before|after|where|since) )it|them|(?:the|that|this|which|other|another|first|second|third|last|next|\\p{L}{2,}(?:er|est)) ones?|" +
    `(?:that|this|these|those|both|first|second|third)${ALONE}|` +
    "(?:trage?|schreibe?|notiere?|mache?|nimm|setze?|stelle?|lege?|packe?|fuge?|speichere?|speicher|buche?|bestelle?|verschiebe?|andere?|losche?|(?:kannst|konntest|wurdest) du) es|" +
    "ihn|davon|daraus|dazu|daruber|darin|damit(?! (?:der|die|das|den|dem|ich|du|er|sie|es|wir|ihr|man|alle|niemand|(?:k?ein|mein|unser)\\p{L}*)(?!\\p{L}))|daran(?!,? (?:dass|zu|der|die|das|den|dem)(?!\\p{L}))|" +
    `ca|cela|ceci|celui|celles?|ceux|(?:premier|dernier)(?:e?s?)${ALONE}|deuxiemes?${ALONE}|` +
    `esto|eso|aquello|(?:primer|segund|tercer|ultim)[oa]s?${ALONE}|` +
    `(?:quest|quell)[oaie]${ALONE}|cio|(?:prim|second|terz|ultim)[oaie]${ALONE}|` +
    "bunu?|sunu?|onu|bunlar\\p{L}*|sunlar\\p{L}*|onlar\\p{L}*|(?:birinci|ikinci|ucuncu|sonuncu)(?:y[iu]|s[iu]|l[ae]r)\\p{L}*|" +
    `(?:هذا|هذه|ذلك|تلك|(?<!ال\\p{L}+ )(?:الاول|الثاني|الثالث|الاخير))${ALONE}|${SPANISH_IT}|${ITALIAN_IT}` +
    ")(?![\\p{L}\\p{N}])|\\p{L}-l(?:e|a|es)(?!\\p{L})",
  "u",
);
/** "Das", "diese" and "zweite" stand for something where no noun follows, which German writes with a capital: not in "das neue Bett", "im zweiten Stock". */
const THE_GERMAN = /(?<![\p{L}\p{N}])(?:[Dd](?:as|ies(?:e[rnms]?)?)|[Bb]eide[ns]?|(?:[Ee]rste|[Zz]weite|[Dd]ritte|[Ll]etzte)[rnms]?)(?![\p{L}\p{N}])(?!\s+(?:\p{Ll}+e[nrms]?\s+){0,2}\p{Lu})/u;
/** Whether a message holds such a word. */
export const speaksOfSomething = (message: string): boolean => POINTING.test(fold(message)) || THE_GERMAN.test(message.normalize("NFC"));

/** Letters that a word has at least to count as one that two texts share. */
const TELLING = 4;
/** Whether a message may be about a text: it speaks of something named before, or both hold a word that says something. In doubt it is. */
export function mayBeAbout(message: string, text: string): boolean {
  const phrase = phraseIn(fold(message));
  // The "that" at its end is what the message says itself: what stands before it tells.
  if (!phrase?.ofItself && speaksOfSomething(message)) return true;
  const asked = wordsOf(phrase?.ofItself ? phrase.before : message).filter((word) => word.length >= TELLING);
  const said = new Set((fold(text).match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length >= TELLING));
  return asked.some((word) => said.has(word) || [...said].some((other) => other.startsWith(word) || word.startsWith(other)));
}

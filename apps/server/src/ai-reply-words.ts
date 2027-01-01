import { fold } from "./ai-changes.js";
import { wordsOf } from "./ai-look.js";

/**
 * What a reply of the chat's model says of its own work, in the app's languages: that it changes something now, that it has changed something, or
 * that it goes and looks something up. The server knows what really came of the reply, and where that is another thing it asks the model once
 * more, or says what is true (ai-quick.ts). These are lists of plain ways to say so, as `fold` writes them, and in doubt a reply says none of it.
 */

/** What may stand before the words of a reply that says what it does. */
const REPLY_LEAD =
  "yes|yep|ja|oui|si|evet|نعم|اجل|ok|okay|sure|all ?right|got it|of course|great|gut|alles klar|klar|gerne?|verstanden|in ordnung|mache? ich|bien sur|d['’]accord|entendu|compris|tres bien|vale|claro|de acuerdo|entendido|muy bien|" +
  "va bene|certo|d['’]accordo|capito|ricevuto|tamam|tabii|peki|anladim|حسنا|طيب|تمام|بالتاكيد|بالطبع|فهمت";
/** With one of these words further on: "trage es … ein". */
const WITH = (words: string) => `(?= .*(?<!\\p{L})(?:${words})(?!\\p{L}))`;
/** What is put on another day, and that day or time. */
const TIMES = {
  en: "appointments?|meetings?|dates?|times?|tasks?|reminders?|entry|entries|rows?|\\p{L}+day|tomorrow",
  de: "termine?|aufgaben?|eintrage?|erinnerung(?:en)?|datum|uhrzeit|zeilen?|\\p{L}+tag|mittwoch|sonnabend|morgen|uhr",
  fr: "rendez-vous|taches?|rappels?|entrees?|lignes?|dates?|heures?|\\p{L}+di|dimanche|demain",
  es: "citas?|tareas?|recordatorios?|entradas?|filas?|fechas?|horas?|lunes|martes|miercoles|jueves|viernes|sabado|domingo|manana",
  it: "appuntament[oi]|attivita|promemoria|voc[ei]|righ[ae]|dat[ae]|or[ae]|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica|domani",
};
/** What notes, lists and pages are called in Arabic, whatever hangs on the word. */
const PLACES_AR = "(?:ال)?(?:ملاحظ|قايم|قوايم|صفح|مهام|تقويم|مواعيد|جدول|قاعد)\\p{L}*";
/** What was written there may stand between the verb and the place: "كتبت السياج في ملاحظاتك". */
const IN_A_PLACE_AR = `(?=(?:ها|ه|هما|هم)? (?:[^,;:،؛]* )?(?:في|علي|الي) ${PLACES_AR})`;
const TO_A_TIME_AR = "(?=(?:ها|ه|هما|هم)? (?:[^,;:،؛]* )?(?:الي|علي) )";
/**
 * A reply that begins by saying that it writes something into their pages now, or takes something out of them: "Ich trage es ein", "I'll add it
 * to your notes". Not what it says that it has done, which may be so since an answer before this one. Nor a verb that may mean another thing
 * where it stands alone: "ich schreibe dir einen Vorschlag", "ich halte das für gut", "creo que sí".
 */
const WRITES_NOW = new RegExp(
  `^(?:(?:${REPLY_LEAD})[ ,.!:;،-]+)*(?:` +
    [
      `i(?:['’]ll| will|['’]m| am)(?: (?:now|just|also|going to))* (?:add|adding|note|noting|jot|jotting|save|saving|delete|deleting|remove|removing|move|moving|rename|renaming|create|creating|put(?:ting)?${WITH("on|in|into|under|down")}|writ(?:e|ing)${WITH("down")}|reschedul(?:e|ing)|postpon(?:e|ing)|chang(?:e|ing)${WITH(TIMES.en)})`,
      `ich (?:notiere|vermerke|erganze|losche|entferne|verschiebe|speichere|streiche|hake|trage${WITH("ein")}|fuge${WITH("hinzu|ein|an")}|lege${WITH("an|ab")}|nehme${WITH("auf")}|halte${WITH("fest")}|setze${WITH("auf")}|verlege|andere${WITH(TIMES.de)}|` +
        `schreibe?${WITH("auf|dazu|ins|(?:in|auf) (?:die|das|den|deinen?|ihren?)")}|erstelle${WITH("seiten?|eintrage?|aufgaben?|listen?")})`,
      `j(?:e |['’])(?:vais )?(?:l['’]|les? |la |vous l['’]|te l['’])?(?:(?:ajoute|note|enregistre|supprime|deplace|reporte|decale)r?|(?:change|modifie)r?${WITH(TIMES.fr)}|inscri(?:s|re)|mets${WITH("dans|sur|a|au")}|cree${WITH("pages?|entrees?|taches?|listes?")}|ecris${WITH("dans|sur")})`,
      `(?:(?:te |se )?l[oa]s? |voy a )*(?:anoto|apunto|anado|agrego|guardo|elimino|borro|muevo|aplazo|(?:anot|apunt|agreg|guard|elimin|borr|aplaz)ar(?:l[oa]s?)?|cambi(?:o|ar(?:l[oa]s?)?)${WITH(TIMES.es)}|anadir(?:l[oa]s?)?|pongo${WITH("en|a")})`,
      `(?:(?:te |ve |glie)?l[oaie] |l['’]|sto )*(?:aggiungo|annoto|segno|inserisco|salvo|elimino|cancello|sposto|rimando|cambio${WITH(TIMES.it)}|aggiungendo|annotando|inserendo|metto${WITH("in|ne\\p{L}+|su\\p{L}+")}|scrivo${WITH("ne\\p{L}+|su\\p{L}+")})`,
      // "Creo" is Spanish and Italian.
      "creo(?= (?:l[aoe]s?|i|gli|un[ao]?|diez|dieci) )",
      // In Turkish the verb ends the sentence.
      "[^.!?]*(?<!\\p{L})(?:ekliyorum|not (?:aliyorum|ediyorum)|kaydediyorum|olusturuyorum|siliyorum|tasiyorum|cikariyorum|isaretliyorum|degistiriyorum|erteliyorum)(?= *(?:[.!…]|$))",
      `(?:سوف |س)?(?:اضيف|ادون|اسجل|احفظ|احذف|انقل|انشي|اكتب(?=(?:ها|ه)?(?: ذلك| هذا)? (?:في|علي) )|(?:اكتب|اضع)${IN_A_PLACE_AR}|(?:اغير|اعدل|اوجل)${TO_A_TIME_AR})(?:ها|ه|هم)?`,
    ].join("|") +
    ")(?!\\p{L})",
  "u",
);
/** A word that turns it round: "I'm adding nothing", "ich trage das nicht ein". The "not" of Turkish is a note. */
const TURNED = /(?<!\p{L})(?:not(?! (?:(?:al|ed)iyorum|aldim|ettim|dustum|alindi|edildi))|nothing|nichts?|keine?[nmrs]?|pas|rien|aucune?|no|nada|ningun\p{L}*|non|niente|nessun\p{L}*|degil|hicbir|لا|لم|لن|ليس\p{L}*)(?!\p{L})/u;
/** The same without saying who: "The key goes into your notes", "Kommt auf die Liste". Only of what notes, lists and pages are called. */
const GOES_THERE = new RegExp(
  "(?<!\\p{L})(?:" +
    [
      "(?:goes?|comes?|(?:is|are) going) (?:right )?(?:into|in|onto|on|to) (?:your|the) (?:\\p{L}+ )?(?:notes?|list|page|tasks|calendar|appointments|table|database)",
      "(?:kommt|kommen|wandert|wandern) (?:[^.!?,;:]* )?(?:in|auf|zu) (?:deine[rnm]?|ihre[rnm]?|die|den|de[rm]) (?:\\p{L}+ )?(?:notizen|liste|seite|aufgaben|termine[n]?|kalender|tabelle|datenbank)",
      "(?:va|vont) (?:dans|sur) (?:vos|votre|tes|ta|les?|la|l['’] ?)(?: ?\\p{L}+)? ?(?:notes|liste|page|taches|agenda|calendrier|tableau)",
      "(?:va|van) (?:a|en) (?:tus?|las?|el) (?:\\p{L}+ )?(?:notas|lista|pagina|tareas|agenda|calendario|tabla)",
      "(?:va|vanno) (?:nell[ae]|nel|sulla|sull['’] ?|in)(?: ?tu[aeo])? ?(?:note|lista|pagina|attivita|agenda|calendario|tabella)",
      "(?:notlar|liste|sayfa|takvim)\\p{L}* (?:gidiyor|giriyor|ekleniyor|yaziliyor)",
      "(?:س|سوف )?(?:تضاف|يضاف|تكتب|يكتب) (?:الي|في|علي)",
    ].join("|") +
    ")(?!\\p{L})",
  "u",
);
/** Whether a reply says in so many words that it changes something now. Without a change in it nothing of that is so: what somebody dictated would be lost, and nobody told. */
export function saysItWrites(reply: string): boolean {
  const text = fold(reply).replace(/\s+/g, " ").trim();
  return (WRITES_NOW.test(text) || GOES_THERE.test(text)) && !TURNED.test(text);
}

/** What a list, a page or an entry may be called behind "created": a text of an answer is none. */
const THINGS = {
  en: "pages?|entr(?:y|ies)|rows?|tasks?|appointments?|reminders?|lists?",
  de: "seiten?|eintrage?|aufgaben?|termine?|listen?|erinnerung(?:en)?",
  fr: "pages?|entrees?|taches?|rendez-vous|rappels?|listes?",
  es: "paginas?|entradas?|tareas?|citas?|recordatorios?|listas?",
  it: "pagin[ae]|voc[ei]|attivita|appuntament[oi]|promemoria|list[ae]",
};
/** What the assistant says that it has done itself: "I've added it", "Das habe ich notiert", "L'ho aggiunto". */
const HAS_DONE = new RegExp(
  "(?<!\\p{L})(?:" +
    [
      `i(?:['’]ve| have)(?: (?:now|just|already|also|all))* (?:added|noted|saved|deleted|moved|renamed|entered|recorded|scheduled|jotted|ticked|created${WITH(THINGS.en)}|put${WITH("on|in|into|onto|down")}|written${WITH("down|in|into|on")}|removed${WITH("from")}|set${WITH("reminders?")}|rescheduled|postponed|(?:changed|updated|corrected)${WITH(TIMES.en)})`,
      `i (?:(?:now|just|already|also) )*(?:added|saved|deleted|moved|renamed|entered|recorded|scheduled|jotted|rescheduled|postponed|changed${WITH(TIMES.en)}|noted (?:it|them|this|that)(?= *(?:[.!,;]|$| down| in| on)))`,
      // A comma ends the clause: "ich habe drei Termine, die du eingetragen hast".
      "(?:ich habe?|habe? ich|(?:ich )?hab['’]s)[^,;:]* (?:notiert|vermerkt|erganzt|geloscht|verschoben|gespeichert|abgehakt|eingetragen|hinzugefugt|angelegt|festgehalten|(?:auf|dazu|rein)geschrieben|eingefugt|umbenannt|gestrichen|nachgetragen|aufgenommen|ubernommen|erledigt|verlegt|" +
        `(?:${THINGS.de})[^,;:]* (?:erstellt|gesetzt)|(?:${TIMES.de}) (?:[^,;:]* )?(?:geandert|korrigiert|aktualisiert|angepasst|gesetzt|gestellt|gelegt)|(?:aus|von|vom) [^,;:]*entfernt|(?:in|auf|unter|zu) (?:die|das|de[nmr]|deine?[mnr]?|ihre?[mnr]?) [^,;:]*(?:geschrieben|gesetzt|gelegt|gestellt))`,
      `(?:j['’]ai|je (?:vous |te )?(?:l['’]|les )ai|je vous ai|je t['’]ai)(?: (?:bien|deja|tout|aussi))* (?:ajoute|note|enregistre|supprime|deplace|inscrit|coche|renomme|consigne|programme|reporte|decale|(?:change|modifie|corrige|avance)${WITH(TIMES.fr)}|(?:mis|ecrit)${WITH("dans|sur|a|au")}|cree${WITH(THINGS.fr)}|retire${WITH("de|des|du")})e?s?`,
      `(?:(?:te |se )?l[oa]s? )?he (?:(?:ya|tambien) )?(?:anadido|apuntado|anotado|agregado|guardado|eliminado|borrado|movido|registrado|programado|renombrado|marcado|aplazado|pospuesto|reprogramado|(?:cambiado|actualizado|corregido|modificado|adelantado|pasado)${WITH(TIMES.es)}|(?:puesto|escrito)${WITH("en|a")}|creado${WITH(THINGS.es)}|quitado${WITH("de")})`,
      `(?:(?:te |ve )?(?:l['’]|l[oaie] |li ))?ho (?:(?:gia|appena|anche|tutto) )*(?:aggiunt|annotat|segnat|inserit|salvat|eliminat|cancellat|spostat|registrat|rinominat|programmat|rimandat|posticipat|(?:cambiat|modificat|aggiornat|corrett|anticipat)(?=[oaie] .*(?<!\\p{L})(?:${TIMES.it})(?!\\p{L}))|(?:mess|scritt)(?=[oaie] .*(?<!\\p{L})(?:in|ne\\p{L}+|su\\p{L}*)(?!\\p{L}))|creat(?=[oaie] .*(?<!\\p{L})(?:${THINGS.it})(?!\\p{L}))|tolt(?=[oaie] .*(?<!\\p{L})da\\p{L}*))[oaie]`,
      "(?:ekledim|not (?:aldim|ettim|dustum)|kaydettim|sildim|tasidim|isaretledim|olusturdum|degistirdim|guncelledim|erteledim|(?:liste|not|sayfa)\\p{L}* yazdim)",
      // The same form is "you have added": not where that is told of something ("the tasks that you added").
      `(?<!(?:التي|الذي|اللي|ما|عندما) )و?(?:اضفت|دونت|سجلت|حفظت|حذفت|نقلت|انشات|كتبت(?=(?:ها|ه|هما|هم)? (?:في|علي) )|وضعت(?=(?:ها|ه|هما|هم)? (?:في|علي) )|(?:كتبت|وضعت|ادرجت|ادخلت)${IN_A_PLACE_AR}|(?:غيرت|عدلت|اجلت|ضبطت)${TO_A_TIME_AR}|` +
        "قمت (?:الان |بالفعل )?ب(?:ال)?(?:اضاف|تدوين|تسجيل|حفظ|حذف|نقل|كتاب|ادراج|انشاء|تعديل|تغيير|تاجيل)\\p{L}*)(?:ها|ه|هما|هم)?",
    ].join("|") +
    ")(?!\\p{L})",
  "u",
);
/** The same without saying who: "Noted.", "Erledigt.", "It's on your list now". An entry of theirs may be called done in the same words. */
const IS_DONE = new RegExp(
  `^(?:(?:${REPLY_LEAD})[ ,.!:;،-]+)*(?:` +
    [
      "(?:(?:it|that)(?:['’]s| is) |all )?(?:now |all )?(?:done|noted|added|saved|deleted)(?= *(?:[.!]|$))",
      "(?:it|that|they)(?:['’]s|['’]re| is| are) (?:now (?:on|in) |(?:on|in) (?:your|the) [^.!]{0,40}now(?= *(?:[.!]|$)))",
      "(?:(?:das|es|alles|beides|ist|sind|jetzt|schon) )*(?:notiert|vermerkt|eingetragen|erledigt|gespeichert|hinzugefugt|gemacht|geloscht|verschoben|aufgeschrieben|abgehakt|angelegt)(?= *(?:[.!]|$))",
      "(?:es|das|sie|alles|beides) (?:steht|stehen|ist|sind) (?:jetzt|nun) (?:auf|in) ",
      "(?:(?:voila,? )?(?:c['’]est|tout est) |bien )?(?:fait|note|ajoute|enregistre|inscrit)(?= *(?:[.!]|$))",
      "(?:ya esta(?: (?:hecho|anotado|apuntado|anadido|guardado|listo))?|hecho|listo|anotado|apuntado|anadido|agregado|guardado)(?= *(?:[.!]|$))",
      "(?:e )?(?:fatto|annotato|aggiunto|segnato|salvato|inserito)(?= *(?:[.!]|$))",
      "(?:tamamlandi|yapildi|oldu)(?= *(?:[.!]|$))|[^.!]*(?<!\\p{L})(?:eklendi|kaydedildi|not (?:alindi|edildi)|silindi|tasindi)(?= *(?:[.!]|$))",
      "تمت? (?:ال)?(?:اضاف|تسجيل|تدوين|حفظ|حذف|نقل|انشاء|تعديل|تغيير|تاجيل)\\p{L}*|تم(?: ذلك)?(?= *(?:[.!]|$))",
    ].join("|") +
    ")",
  "u",
);
/** Something is in their notes or lists by now: "The lamp is now in your notes", "Die Handtücher stehen jetzt auf der Liste". */
const NOW_THERE = new RegExp(
  "(?<!\\p{L})(?:" +
    [
      "(?:is|are) now (?:on|in) (?:your|the) \\p{L}+",
      "(?:steht|stehen|ist|sind) (?:jetzt|nun) (?:auf|in) (?:deine[rnm]?|ihre[rnm]?|die|de[rnm]) \\p{L}+",
      "(?:est|sont) maintenant (?:dans|sur) \\p{L}+",
      "(?:esta|estan) ahora en \\p{L}+|ahora (?:esta|estan) en \\p{L}+",
      "(?:e|sono) (?:ora|adesso) (?:nell[ae]|nel|sulla|sull['’]|in) ?\\p{L}+",
      `(?:الان|اصبحت?|صارت?) (?:[^,;:،؛]* )?(?:في|علي) ${PLACES_AR}`,
    ].join("|") +
    ")(?!\\p{L})",
  "u",
);
/** Something was put down, whoever did it: "The towels are noted", "Der Schlüssel wurde ergänzt", "تمت إضافة الملاحظة". */
const WAS_DONE = new RegExp(
  "(?<!\\p{L})(?:" +
    [
      "(?:is|are|(?:it|that)['’]s|they['’]re|has been|have been) (?:(?:now|already|all) )*(?:added|noted|saved|deleted|moved|changed|rescheduled|recorded|entered|(?:jotted|written) down)",
      "(?:ist|sind|wurden?) (?:[^.!?,;:]* )?(?:notiert|vermerkt|eingetragen|hinzugefugt|erganzt|gespeichert|aufgeschrieben|festgehalten|geloscht|verschoben|geandert|verlegt|angelegt)",
      "(?:est|sont|a ete|ont ete) (?:(?:bien|deja|maintenant) )*(?:ajoute|note|enregistre|inscrit|supprime|deplace|modifie|reporte)e?s?",
      "(?:esta|estan|ha sido|han sido|se ha|se han) (?:(?:ya|ahora) )*(?:anadid|anotad|apuntad|agregad|guardad|registrad|eliminad|movid|cambiad|aplazad)[oa]s?",
      "(?:e|sono)(?: stat[oaie])? (?:(?:gia|ora|adesso) )*(?:aggiunt|annotat|segnat|inserit|salvat|registrat|eliminat|spostat|modificat|rimandat)[oaie]",
      "تمت? (?:ال)?(?:اضاف|تسجيل|تدوين|حفظ|حذف|نقل|تعديل|تغيير|تاجيل)\\p{L}*",
    ].join("|") +
    ")(?!\\p{L})",
  "u",
);
/** Where it is the note itself that is said to be put down, there is no doubt whose work that is. */
const THE_NOTE = /(?<!\p{L})(?:(?:the|your|die|deine|ihre|la|votre|ta|tu|su|tua) (?:notes?|notiz(?:en)?|notas?)|الملاحظه|ملاحظتك)(?!\p{L})/u;
/** A question whether the assistant did something: "Did you note the milk?". Then "It is noted" says that it did. */
const IS_IT_DONE = new RegExp(
  "^(?:(?:ok|okay|and|so|und|also|et|alors|y|e|allora|ve|و) ?,? )*(?:(?:did|have) you|hast du|haben sie|as-tu|avez-vous|(?:est-ce que )?(?:tu as|vous avez)|has \\p{L}+(?:ado|ido|sto|cho)|ha(?:i|) (?:\\p{L}+ )?\\p{L}+t[oaie]|هل (?:اضفت|دونت|سجلت|حفظت|حذفت|كتبت|نقلت))(?!\\p{L})|" +
    "(?<!\\p{L})(?:ekledin(?:iz)?|not (?:aldin|ettin)(?:iz)?|kaydettin(?:iz)?|sildin(?:iz)?|yazdin(?:iz)?) m[iu]",
  "u",
);
export const asksIfDone = (question: string): boolean => IS_IT_DONE.test(fold(question).replace(/^[^\p{L}]+/u, ""));
/** What such a question says besides, that names nothing: that it was noted, all of it, by now, on the list. */
const NAMES_NOTHING = new RegExp(
  "^(?:did|have|you|hast|haben|sie|avez|vous|has|hai|" +
    "note[ds]?|add(?:ed)?|sav(?:ed?)|writ(?:e|ten)|put|down|record(?:ed)?|enter(?:ed)?|delet(?:ed?)|moved?|get|got|" +
    "\\p{L}*(?:schrieben|tragen|fugt|speichert|halten|loscht|schoben|nommen|gelegt|macht)|notiert|vermerkt|erganzt|erledigt|" +
    "ajoutee?s?|notee?s?|enregistree?s?|ecrite?s?|mise?s?|supprimee?s?|(?:anadi|anota|apunta|agrega|guarda|registra|elimina|borra)do|escrito|puesto|hecho|" +
    "(?:aggiunt|annotat|segnat|inserit|salvat|scritt|mess|eliminat|fatt)[oaie]|ekledin\\p{L}*|aldin\\p{L}*|ettin\\p{L}*|kaydettin\\p{L}*|yazdin\\p{L}*|sildin\\p{L}*|(?:اضفت|دونت|سجلت|حفظت|حذفت|كتبت|نقلت)\\p{L}*|" +
    "it|them|these|those|everything|anything|something|things?|points?|ones?|already|just|now|really|too|also|last|notes?|list|page|" +
    "alles?|beides|sache|sachen|punkte?|eben|gerade|vorhin|schon|jetzt|wirklich|auch|dazu|daran|davon|letzte[nrs]?|notiz(?:en)?|liste|seite|" +
    "tout|toute?s|cela|choses?|points|deja|bien|aussi|derniere?s?|todo|todos|eso|esto|cosas?|puntos?|tambien|notas?|lista|pagina|" +
    "tutt[oaie]|questo|quello|cos[ae]|punt[oi]|gia|anche|appunt[oi]|hepsi\\p{L}*|bunu|bunlari|onu|onlari|her|sey\\p{L}*|liste\\p{L}*|notlar\\p{L}*|" +
    "كل\\p{L}*|شي\\p{L}*|ذلك|هذا|هذه|بالفعل|ايضا|ملاحظ\\p{L}*|القايمه)$",
  "u",
);
/** The words of a question whether something was done that name what: "the milk" of "did you note the milk?". */
export const thingsAsked = (question: string): string[] => wordsOf(question).filter((word) => !NAMES_NOTHING.test(word));
/** What people say when they are done, or pleased: "Thanks, that was all", "Super, gute Nacht". */
const CLOSING = new RegExp(
  "^(?:thanks?|thx|great|perfect|super|fine|good|nice|lovely|okay|cool|enough|night|bye|goodbye|see|later|" +
    "danke|dankeschon|dank|vielen|prima|perfekt|toll|klasse|gute?|wunderbar|bestens|genug|reicht|fertig|nacht|tschuss|bis|spater|schluss|passt|soweit|erst(?:ein)?mal|" +
    "merci|beaucoup|parfait|genial|bon|bonne|nuit|revoir|fini|suffit|sera|gracias|muchas|perfecto|vale|bueno|buenas|noches|adios|basta|listo|terminado|fue|era|" +
    "grazie|mille|perfetto|ottimo|bene|buona|notte|ciao|finito|tesekkur\\p{L}*|ederim|sag|sagol|saol|harika|guzel|tamam|kadar|yeter|iyi|geceler|bitti|" +
    "شكرا|جزيلا|ممتاز|رايع|جيد|حسنا|تمام|يكفي|كفي|انتهينا|ليله|سعيده|كان|فقط)$",
  "u",
);
/** Whether a message names nothing that could be noted or changed: it thanks, or says that this was all. */
export const namesNothing = (message: string): boolean => thingsAsked(message).every((word) => CLOSING.test(word));
/** The characters of a sentence that are looked at: the time these lists take grows with its length three times over, and a model may write on without a full stop. */
const LONGEST_SENTENCE = 400;
/** The sentences of a folded text, each with the mark that ends it. */
const sentencesOf = (text: string): string[] =>
  (text.match(/[^.!?…\u061F]+[.!?…\u061F]*/gu) ?? []).map((one) => one.trim()).flatMap((one) => (one.length > LONGEST_SENTENCE ? [one.slice(0, LONGEST_SENTENCE - 1) + one.at(-1)!] : one ? [one] : []));
/**
 * Whether a reply says in so many words that something is changed already: that the assistant did it (`itself`) or, else, also that it is done.
 * `whoever`: also where nobody is named who did it, which may as well be told of something else. A question says nothing of the kind ("shall I say
 * that I have added it?").
 */
export const saysItDid = (reply: string, itself = false, whoever = !itself): boolean =>
  sentencesOf(fold(reply)).some((one) => !/[?\u061F]$/.test(one) && !TURNED.test(one) && (HAS_DONE.test(one) || (!itself && (IS_DONE.test(one) || NOW_THERE.test(one))) || ((whoever || (!itself && THE_NOTE.test(one))) && WAS_DONE.test(one))));

/** Whether a reply speaks of something put down in writing, and not only of a change of any kind: hardly a text that somebody asked for. */
const NOTED =
  /(?<!\p{L})(?:noted|recorded|(?:jotted|written) down|notiert|vermerkt|eingetragen|aufgeschrieben|festgehalten|(?:est|sont|ete) (?:bien )?(?:notee?s?|inscrite?s?|enregistree?s?)|(?:anotad|apuntad|registrad)[oa]s?|(?:annotat|segnat|registrat)[oaie]|not (?:alindi|edildi)|(?:ال)?(?:تدوين|تسجيل)\p{L}*)(?!\p{L})/u;
export const saysNoted = (reply: string): boolean => NOTED.test(fold(reply));

/** A message that asks for a text: a translation, another wording, a mail. What the reply says then is that text, and no word of what was done. */
const TEXT_WANTED = new RegExp(
  "(?<!\\p{L})(?:translate|rephrase|reword|draft (?:me |us )?(?:an?|the) |ubersetz(?:e|en|t)?|formulier(?:e|en)?|entwirf|umformulier(?:e|en)|traduis|traduisez|traduire|reformule[rz]?|redige[rz]?|traduce|traduzca|traducir|redacta|reformula|traduci|traduca|tradurre|riformula|" +
    "cevir(?:in|iniz|ir misin(?:iz)?)?|ترجمي?|اعد صياغه|صغ|" +
    "(?:write|schreibe?|ecri(?:s|vez)(?:-\\p{L}+)?|escrib(?:e|a)(?:me|le)?|scriv(?:i|a)(?:mi|gli)?|yaz|اكتب)(?: \\p{L}+){0,4} (?:e-?mail|mail|message|letter|sentence|text|nachricht|brief|satz|antwort|courriel|lettre|phrase|texte|correo|carta|mensaje|frase|texto|lettera|messaggio|testo|رساله|بريدا?|جمله|نصا?))(?!\\p{L})|" +
    "(?<!\\p{L})(?:e-?posta|mektup|mesaj|cumle|metin)\\p{L}* yaz",
  "u",
);
export const wantsText = (message: string): boolean => TEXT_WANTED.test(fold(message));

/** What may stand before the words that announce something: that it comes first, and that they wait a moment. */
const WAIT_A_MOMENT =
  "(?:(?:one|just a|just one|give me a|einen|einen kleinen|un|un petit|bir) )?(?:moment|second|sec|sekunde|augenblick|instant|momento|segundo|attimo|dakika|saniye)|hold on|warte(?: kurz| mal)?|لحظه|ثانيه";
const COMES_FIRST = "first|now|zuerst|erst|jetzt|nun|dann|d['’]abord|tout d['’]abord|maintenant|primero|ahora|prima|adesso|ora|once|simdi|اولا|الان";
const KINDLY = "please|bitte|s['’]il (?:te|vous) plait|por favor|per favore|lutfen|من فضلك";
/** A little word between "I" and what it does. */
const SOON = "(?:(?:just|quickly|first|now|also|mal|kurz|erst|zuerst|gleich|eben|schnell|jetzt|nun|vite|juste|d['’]abord|maintenant|primero|ahora|solo|prima|ora|subito|solo) )*";
/** Where a German verb ends its clause: "ich schaue nach, was …". Else "an" and "nach" are words of a place or a time. */
const CLAUSE_ENDS = "(?= *(?:[,.!…]|$| und ))";
/** A sentence that says that the assistant goes and looks: "Let me check your notes", "Ich schaue mir zuerst die Notiz an". Not what it sees there. */
const LOOKS_NOW = new RegExp(
  `^(?:(?:${REPLY_LEAD}|${WAIT_A_MOMENT}|${COMES_FIRST}|${KINDLY})[ ,.!:;،…-]+)*(?:(?:${WAIT_A_MOMENT})(?:,? (?:${KINDLY}))?(?= *[.!…]*$)|(?:` +
    [
      `(?:let me|i(?:['’]ll| will|['’]m going to| am going to)) ${SOON}(?:check|look(?! forward| like| after)|search|read|go through|find out|(?:take|have) a (?:quick |closer )?look|see(?= (?:what|whether|if|which|when|where)))`,
      `let me ${SOON}see`,
      `i(?:['’]m| am) ${SOON}(?:checking|looking(?! forward| like| after)|searching|reading|going through)`,
      `(?:ich (?:schaue?|sehe?|gucke?)|(?:schaue?|sehe?|gucke?) ich)(?:[^,;:]*)? (?:nach|an|durch|rein|hinein)${CLAUSE_ENDS}`,
      `ich (?:schaue?|gucke?) (?:mal|kurz|gleich|eben|schnell)(?: (?:mal|kurz|gleich|eben|schnell))*${CLAUSE_ENDS}`,
      "(?:ich (?:suche|prufe|uberprufe|durchsuche|kontrolliere)|(?:suche|prufe|uberprufe|durchsuche|kontrolliere) ich)",
      "ich lese (?:mir|es|sie|das|die|den|deine[nr]?|kurz|erst|zuerst|gleich|jetzt|nun|mal)",
      "ich werfe [^,;:]*blick",
      "(?:lass mich|ich werde|ich muss)[^,;:]* (?:nachsehen|nachschauen|nachlesen|schauen|prufen|suchen|sehen|lesen|ansehen|anschauen|durchsehen|durchgehen)",
      `je vais ${SOON}(?:l[ae] |les |l['’]|y )?(?:regarder|verifier|chercher|consulter|lire|relire|parcourir|jeter un)`,
      "je (?:l[ae] |les )?(?:regarde|verifie|cherche|consulte|parcours)",
      `laissez?[- ]moi ${SOON}(?:regarder|verifier|chercher|consulter|voir|lire)`,
      `(?:voy a|dejame|dejeme|permiteme) ${SOON}(?:(?:mirar|buscar|revisar|comprobar|consultar|leer)(?:l[oa]s?)?|ver|echar un)`,
      "(?:l[oa]s? )?(?:miro|reviso|compruebo|busco|consulto)",
      `(?:fammi|lasciami|vado a|mi faccia) ${SOON}(?:guardare|controllare|cercare|verificare|vedere|leggere|dare un)`,
      "(?:l[oaie] |li )?(?:controllo|guardo|cerco|verifico)|do un['’]occhiata",
      `[^.!]*(?<!\\p{L})(?:bakiyorum|bakayim|bakacagim|kontrol (?:ediyorum|edeyim|edecegim)|ariyorum|arayayim|inceliyorum|okuyorum)(?= *(?:[.!…]|$))`,
      "(?:(?:دعني|اسمح لي(?: ان)?|سوف) |س)(?:اتحقق|ابحث|انظر|اراجع|اطلع|القي نظره|اتفقد|اقرا|اري)",
    ].join("|") +
    ")(?!\\p{L}))",
  "u",
);
/** It would only do so once something else is so: "I'll look it up if you like". */
const ON_CONDITION =
  /(?<!\p{L})(?:(?:if|once|when) you|as soon as|unless|(?:wenn|falls|sobald) (?:du|sie)|si (?:tu|vous)|des que|quand (?:tu|vous)|si (?:quieres|me|lo)|cuando me|en cuanto|se (?:vuoi|vuole|mi)|quando mi|non appena|istersen(?:iz)?|اذا|عندما)(?!\p{L})/u;
/**
 * Whether a reply ends by saying that it goes and looks something up. Without asking for that it is no answer: nothing comes after it. Not
 * where what it found stands behind the words ("Ich schaue nach: um neun").
 */
export function announcesLookup(reply: string): boolean {
  const last = sentencesOf(fold(reply)).at(-1) ?? "";
  return LOOKS_NOW.test(last) && !/[?\u061F]$/.test(last) && !/:\s*\S/.test(last) && !TURNED.test(last) && !ON_CONDITION.test(last);
}

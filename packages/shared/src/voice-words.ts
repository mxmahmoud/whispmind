import { foldText } from "./fold.js";
import type { Locale } from "./i18n/index.js";
import { lookedUpIn, phrases, phrasesIn, type Phrases, type SpokenIn } from "./phrases.js";
import { undoWords } from "./undo-words.js";
import { consentWords } from "./web-consent.js";

/**
 * What a person says to the voice chat itself while the assistant works or reads aloud, read without a model, in all languages of the
 * app at once: people answer in the one they speak. Only the whole message counts. "Cancel" ends the work, and "Cancel the appointment
 * on Monday" is a task. What isn't here goes to the assistant as any question does.
 *
 * Where the speech service finds the language out by itself, only the words of that language count (`language`, see phrases.ts).
 */

/** The entries of each language: a line or several, separated by commas. */
type Lines = Record<Locale, string | readonly string[]>;
const written = (lines: Lines, as: (entry: string) => string): Phrases =>
  phrases(Object.fromEntries(Object.entries(lines).map(([language, some]) => [language, [some].flat().flatMap((line) => line.split(",").map(as)).filter(Boolean)])));
const list = (lines: Lines) => written(lines, bare);

/** Politeness and "now", anywhere: they change nothing. */
const BESIDE =
  /(?<![\p{L}\p{N}])(?:please|bitte|s il (?:te|vous) plait|svp|por favor|per favore|lutfen|من فضلك|لو سمحت|رجاء|now|right now|jetzt|sofort|maintenant|tout de suite|ahora|ya|adesso|subito|simdi|hemen|الان)(?![\p{L}\p{N}])/gu;
/** Before it: "Okay, cancel", "Halt, brich das ab". Not "no" and "non", which turn Spanish and Italian around ("no cancelar"). */
const BEFORE = /^(?:(?:ok|okay|oh|ach|hey|ey|nein|halt|moment|wait|warte|attends|espera|aspetta|hayir|bekle|طيب|حسنا) )+(?=.)/u;
/** A "no" with a mark behind it is about what came before: "No, cancel". */
const A_NO = /^\s*(?:no|non|لا)\s*[.!,;:،؛…]+\s*/iu;

/** Small letters without accents, marks and what changes nothing; a word said several times in a row counts once ("stop, stop"). */
function plain(message: string): string {
  const words = foldText(message)
    .replace(/[’'`´]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(BESIDE, " ")
    .split(" ")
    .filter(Boolean);
  return words.filter((word, i) => word !== words[i - 1]).join(" ");
}
const bare = (message: string) => plain(message.replace(A_NO, ""));

/** Ends the work, whatever is going on. */
const CANCEL = list({
  en: [
    "cancel, cancel it, cancel that, cancel this, cancel everything, abort, abort it, abort that, forget it, forget that, never mind, nevermind, leave it, don't do it, don't do that",
    "stop working, stop working on it, stop working on that, stop the work, stop what you're doing, stop what you are doing, stop doing that",
  ],
  de: [
    "abbrechen, abbruch, abbrechen das, das abbrechen, brich ab, brich das ab, brich es ab, breche ab, breche das ab, breche es ab, alles abbrechen, brich alles ab, vergiss es, vergiss das, lass es, lass das, lass es sein, lass das sein, lass gut sein, lass es gut sein",
    "doch nicht, mach das nicht, mach es nicht, mach das doch nicht, hör auf damit, hör damit auf, hör auf zu arbeiten, arbeit abbrechen",
  ],
  fr: [
    "annule, annuler, annulez, annule ça, annule cela, annulez ça, annule tout, tout annuler, abandonne, abandonner, abandonnez, laisse tomber, laissez tomber, oublie, oublie ça, oubliez, oubliez ça, interromps, interrompre, interrompez",
    "arrête de travailler, arrête ce travail, ne fais pas ça, ne le fais pas, ne faites pas ça",
  ],
  es: "cancelar, cancela, cancélalo, cancela eso, cancela esto, cancélalo todo, cancela todo, anular, anula, anúlalo, aborta, abortar, olvídalo, olvida eso, déjalo, déjalo estar, no lo hagas, no hagas eso, deja de trabajar, para de trabajar",
  it: "annulla, annullare, annullalo, annulla tutto, annulla questo, interrompi, interrompilo, interrompi tutto, interrompi il lavoro, lascia perdere, lascia stare, dimenticalo, non farlo, smetti di lavorare",
  tr: "iptal, iptal et, iptal edin, bunu iptal et, onu iptal et, hepsini iptal et, işlemi iptal et, vazgeç, vazgeçin, vazgeçtim, boş ver, boşver, yapma, bunu yapma, bırak, bunu bırak, çalışmayı durdur, çalışmayı bırak, işlemi durdur",
  ar: "إلغاء, ألغ, ألغي, ألغه, ألغ ذلك, ألغ هذا, ألغي ذلك, ألغ كل شيء, انس الأمر, انسى الأمر, انس ذلك, دعك من ذلك, دعك منه, اتركه, اترك ذلك, لا تفعل, لا تفعل ذلك, توقف عن العمل, أوقف العمل",
});
/** Ends the reading where something was read aloud, and the work where there was nothing else to end. */
const STOP = list({
  en: "stop, stop it, stop that, stop this, halt, enough, that's enough, that is enough",
  de: "stopp, halt, halt stopp, hör auf, aufhören, genug, das reicht, reicht, es reicht",
  fr: "arrête, arrêtez, arrête ça, arrêtez ça, arrête toi, arrêtez vous, halte, ça suffit, assez",
  es: "para, párate, para eso, detente, detén eso, alto, basta, ya basta, suficiente",
  it: "fermati, ferma, smettila, smetti, basta, basta così, può bastare",
  tr: "dur, durun, durdur, durdurun, bunu durdur, yeter, tamam yeter, bu kadar yeter",
  ar: "توقف, توقفي, قف, أوقف ذلك, أوقف هذا, كفى, يكفي, هذا يكفي",
});
/** Only asks for silence. */
const QUIET = list({
  en: "quiet, be quiet, silence, shut up, hush, stop reading, stop reading aloud, stop talking, stop speaking, don't read it, don't read that",
  de: "ruhe, sei still, sei ruhig, sei leise, leise, still, schweig, nicht vorlesen, nicht weiter vorlesen, hör auf vorzulesen, hör auf zu lesen, hör auf zu reden, hör auf zu sprechen, vorlesen stoppen",
  fr: "silence, tais toi, taisez vous, chut, arrête de lire, arrêtez de lire, arrête de parler, arrêtez de parler, arrête la lecture, ne lis pas",
  es: "silencio, cállate, calla, deja de leer, para de leer, deja de hablar, no leas",
  it: "silenzio, zitto, zitta, taci, fai silenzio, smetti di leggere, smetti di parlare, non leggere",
  tr: "sus, susun, sessiz ol, sessiz olun, sessizlik, okumayı durdur, okumayı bırak, okuma",
  ar: "اسكت, اسكتي, اصمت, صمت, صمتا, هدوء, توقف عن القراءة, توقف عن الكلام, توقف عن الحديث, لا تقرأ",
});

/** The longest message that can be one of these. */
const LONGEST = 80;
const asks = (message: string) => /[?؟]/.test(message);
const said = (message: string, entries: Phrases, language?: SpokenIn) => {
  const words = phrasesIn(entries, lookedUpIn(message, language));
  const all = bare(message);
  return words.has(all) || words.has(all.replace(BEFORE, ""));
};

/**
 * Whether the whole message asks the assistant to end what it does: "cancel" ends the work, "quiet" only the reading, and "stop" the
 * one or the other, whichever was going on.
 */
export function cancelWords(message: string, language?: SpokenIn): "cancel" | "stop" | "quiet" | null {
  if (message.length > LONGEST || asks(message)) return null;
  return said(message, CANCEL, language) ? "cancel" : said(message, STOP, language) ? "stop" : said(message, QUIET, language) ? "quiet" : null;
}

/** What is there already is to be added once more: the voice itself asks for these words. */
const ADD = list({
  en: "add it anyway, add them anyway, add anyway, add it again, add it twice",
  de: "trotzdem, trotzdem hinzufügen, trotzdem eintragen, füge es trotzdem hinzu, füg es trotzdem hinzu, füge sie trotzdem hinzu, füge das trotzdem hinzu, trag es trotzdem ein, noch einmal hinzufügen",
  fr: "ajoute quand même, ajoute le quand même, ajoute la quand même, ajoute les quand même, ajoutez le quand même, ajoutez quand même, ajouter quand même",
  es: "añádelo de todos modos, añádela de todos modos, añádelos de todos modos, añadir de todos modos, añádelo igualmente, agrégalo de todos modos",
  it: "aggiungilo lo stesso, aggiungila lo stesso, aggiungili lo stesso, aggiungilo comunque, aggiungi lo stesso, aggiungi comunque",
  tr: "yine de ekle, yine de ekleyin, gene de ekle, yine ekle",
  ar: "أضفها على أي حال, أضفه على أي حال, أضفهم على أي حال, أضف على أي حال",
});
/** Each beginning with each end: "you can apply it", "you can apply them". */
const each = (beginnings: string, ends: string) => beginnings.split(",").map((beginning) => ends.split(",").map((end) => `${beginning.trim()} ${end.trim()}`).join(",")).join(",");
/** Beside a yes or an "apply it" these change nothing either: "just apply it", "dann übernimm das mal". */
const LITTLE = /(?<![\p{L}\p{N}])(?:mal|einfach|dann|ruhig|gerne?|doch|so|then|just|alors|donc|entonces|pues|allora|pure|o zaman|اذن)(?![\p{L}\p{N}])/gu;
const meant = (message: string) => plain(plain(message).replace(LITTLE, " "));
const listed = (lines: Lines) => written(lines, meant);

/** What is applied, as people name it. */
const WHAT = {
  en: "it, that, this, them, these, those, all, all of it, all of them, them all, both, both of them, everything, changes, the change, the changes, this change, that change, these changes, those changes, all changes, all the changes, all these changes, the suggestion, the suggestions, all suggestions, the suggested change, the suggested changes",
  de: "es, das, sie, die, alle, alles, das alles, beide, beides, die änderung, die änderungen, diese änderung, diese änderungen, alle änderungen, den vorschlag, die vorschläge, alle vorschläge",
  fr: "ça, cela, tout, tout ça, tous, toutes, les deux, la modification, les modifications, cette modification, ces modifications, toutes les modifications, la suggestion, les suggestions",
  es: "esto, eso, todo, todos, los dos, ambos, cambios, el cambio, los cambios, este cambio, estos cambios, todos los cambios, la sugerencia, las sugerencias",
  it: "questo, quello, tutto, tutti, tutte, entrambe, entrambi, modifiche, la modifica, le modifiche, questa modifica, queste modifiche, tutte le modifiche, il suggerimento, i suggerimenti",
  tr: "bunu, onu, bunları, onları, hepsini, tümünü, ikisini, ikisini de, değişikliği, değişiklikleri, bu değişikliği, bu değişiklikleri, tüm değişiklikleri, bütün değişiklikleri, öneriyi, önerileri",
  ar: "ذلك, هذا, الكل, كل شيء, التغيير, التغييرات, هذا التغيير, هذه التغييرات, كل التغييرات, جميع التغييرات, الاقتراح, الاقتراحات",
};
/** To be applied, behind a "you can" or a "can you". */
const TO_APPLY = {
  en: `${each("apply", WHAT.en)}, make the change, make the changes`,
  de: each(WHAT.de, "übernehmen"),
  fr: `l'appliquer, les appliquer, tout appliquer, tous les appliquer, l'accepter, les accepter, le valider, les valider, tout valider, ${each("appliquer, valider", WHAT.fr)}`,
  es: `aplicarlo, aplicarla, aplicarlos, aplicarlas, aplicarlo todo, aplicarlos todos, ${each("aplicar", WHAT.es)}`,
  it: `applicarlo, applicarla, applicarli, applicarle, applicarle tutte, applicarli tutti, ${each("applicare", WHAT.it)}`,
  ar: `تطبيقه, تطبيقها, تطبيقها كلها, اعتماده, اعتمادها, ${each("تطبيق, اعتماد, قبول", WHAT.ar)}`,
};
/**
 * A suggested change is to be made: whole messages that name the button or say as much. What only agrees ("do it", "mach das") isn't here,
 * as it may be an answer to anything (see `agreeWords`).
 */
const APPLY = listed({
  en: [
    each("apply, accept, confirm", WHAT.en),
    "apply, accept, confirm, i confirm, i accept the changes, make the change, make the changes, make these changes, make all the changes",
    each("you can, you may, go ahead and", TO_APPLY.en),
  ],
  de: [
    each("übernimm, bestätige", WHAT.de),
    each(each("wende, nimm", WHAT.de), "an"),
    each(`${WHAT.de}, änderung, änderungen, vorschlag, vorschläge`, "übernehmen, anwenden, annehmen, bestätigen"),
    "übernehmen, übernimm, anwenden, annehmen, bestätigen, ich bestätige, ich bestätige das, ich nehme es an, ich nehme das an, ich nehme sie an, mach die änderung, mach die änderungen, mach alle änderungen",
    each("du kannst, du darfst, du sollst, kannst du", `übernehmen, ${TO_APPLY.de}`),
    each("das kannst du, das darfst du, darfst du, die kannst du, alles kannst du, das könntest du", "übernehmen, alles übernehmen, alle übernehmen"),
  ],
  fr: [
    "applique, appliquer, appliquez, applique le, applique la, applique les, appliquez le, appliquez la, appliquez les, applique les tous, applique les toutes, tout appliquer, tout accepter, tout valider, tout confirmer",
    "accepte, accepter, acceptez, accepte le, accepte la, accepte les, confirme, confirmer, confirmez, je confirme, valide, valider, validez, je valide, j'accepte les modifications, j'accepte la modification",
    each("applique, appliquer, appliquez, accepte, accepter, acceptez, confirme, confirmer, confirmez, valide, valider, validez", WHAT.fr),
    each("fais, faites", "la modification, les modifications, ces modifications, toutes les modifications"),
    each("tu peux, vous pouvez", `appliquer, valider, ${TO_APPLY.fr}`),
  ],
  es: [
    "aplícalo, aplícala, aplícalos, aplícalas, aplícalo todo, aplícalos todos, aplíquelo, aplíquela, aplíquelos, aplíquelas, acéptalo, acéptala, acéptalos, acéptelo, acéptelos, confírmalo, confírmalos, confírmelo",
    "aplicar, aplica, aceptar, acepta, confirmar, confirma, confirmo, lo confirmo, acepto el cambio, acepto los cambios, confirmo los cambios, haz el cambio, haz los cambios, haz todos los cambios, haga los cambios",
    each("aplica, aplicar, aplique, acepta, aceptar, acepte, confirma, confirmar, confirme", WHAT.es),
    each("puedes, puede", TO_APPLY.es),
  ],
  it: [
    "applicalo, applicala, applicali, applicale, applicale tutte, applicali tutti, lo applichi, li applichi, le applichi, accettalo, accettala, accettali, accettale, confermalo, confermala, confermali, confermale",
    "applica, applicare, accetta, accettare, conferma, confermare, confermo, lo confermo, confermo tutto, confermo la modifica, confermo le modifiche, accetto la modifica, accetto le modifiche, fai la modifica, fai le modifiche, fai tutte le modifiche",
    each("applica, applicare, applichi, accetta, accettare, accetti, conferma, confermare, confermi", WHAT.it),
    each("puoi, può", TO_APPLY.it),
  ],
  tr: [
    "uygula, uygulayın, uygulayabilirsin, uygulayabilirsiniz, onayla, onaylayın, onaylıyorum, kabul et, kabul edin, kabul ediyorum, değişikliği yap, değişiklikleri yap, değişiklikleri yapın",
    each(WHAT.tr, "uygula, uygulayın, uygulayabilirsin, uygulayabilirsiniz, onayla, onaylayın, onaylıyorum, kabul et, kabul edin, kabul ediyorum"),
  ],
  ar: [
    "تطبيق, طبق, طبقي, طبقه, طبقها, طبقهم, طبقها كلها, طبقيه, طبقيها, اقبل, اقبله, اقبلها, قبول, اعتمد, اعتمده, اعتمدها, اعتماد, أكد, أكده, أكدها, أؤكد ذلك, تأكيد, نفذ التغيير, نفذ التغييرات",
    each("تطبيق, طبق, طبقي, اقبل, قبول, اعتمد, اعتماد, أكد, تأكيد", WHAT.ar),
    each("يمكنك, بإمكانك, تستطيع", TO_APPLY.ar),
  ],
});
/** The same as a request, which has a question mark or none. */
const MAY_APPLY = listed({
  en: each("can you, could you, would you", TO_APPLY.en),
  de: each("kannst du, könntest du, würdest du, magst du", TO_APPLY.de),
  fr: each("peux tu, pouvez vous, pourrais tu, pourriez vous", TO_APPLY.fr),
  es: each("puedes, podrías, puede, podría", TO_APPLY.es),
  it: each("puoi, potresti, può, potrebbe", TO_APPLY.it),
  tr: each(`${WHAT.tr}, `, "uygular mısın, uygular mısınız, uygulayabilir misin, uygulayabilir misiniz, onaylar mısın, onaylar mısınız"),
  ar: each("هل يمكنك, هل بإمكانك, هل تستطيع", TO_APPLY.ar),
});
/**
 * Agrees, where the app itself has just asked whether to go ahead: none of it is a yes to anything else. These are what people say to that
 * very question, beside what is a yes to any (`consentWords`).
 */
const YES = listed({
  en: [
    "yes, okay, sure, do it like this, do it that way, you can do it, you can do it like that, you can, you may, you should, right, that's right, exactly, exactly like that, correct, great, good, very good, sounds good, looks good, looks good to me, that works, make it so, i accept",
    "do all of them, do them all, do both, all, all of it, all of them, both, both of them, add it, add that, add them, add them all",
  ],
  de: [
    "ja, okay, passt, gut, klar, perfekt, genau, richtig, stimmt, das passt, passt genau, super, natürlich, in ordnung, einverstanden, ich bin einverstanden, bin einverstanden, ja das sollst du, ja sollst du, du sollst, du kannst, du darfst, das kannst du",
    each("mach, mache, machen sie, tu", "das, es, alle, alles, beide, beides"),
    each("alle, alles, beide, beides, kannst du, das kannst du, du kannst das, du kannst es, du sollst das, das sollst du", "machen"),
    "mach, alle, alles, beide, beides, trag es ein, trag das ein, trag sie ein, trag alles ein, füg es hinzu, füg das hinzu, füg sie hinzu, füg alles hinzu",
  ],
  fr: [
    "oui, fais comme ça, faites comme ça, exactement, c'est ça, c'est parfait, tu peux, vous pouvez, tu peux le faire, vous pouvez le faire, je le veux, j'accepte, fais tout, faites tout, tout, tous, toutes, les deux",
    "ajoute le, ajoute la, ajoute les, ajoutez le, ajoutez la, ajoutez les",
  ],
  es: "sí, hazlo así, hágalo así, eso es, puedes, puedes hacerlo, puede hacerlo, quiero que lo hagas, acepto, hazlos, hazlos todos, hazlo todo, todo, todos, los dos, ambos, añádelo, añádela, añádelos, añádelas, agrégalo, agrégalos, apúntalo, apúntalos",
  it: "sì, fai così, fallo così, faccia così, giusto, puoi, puoi farlo, può farlo, lo faccia, accetto, falle tutte, falli tutti, tutto, tutti, tutte, entrambe, entrambi, aggiungilo, aggiungila, aggiungili, aggiungile",
  tr: [
    "evet, aynen öyle, yap, yapın, yapabilirsin, yapabilirsiniz, olsun, böyle olsun, öyle olsun, kabul, hepsi, hepsini, ikisi de, ikisini de, ekle, ekleyin, bunu ekle, bunları ekle, hepsini ekle",
    each("böyle, öyle, bu şekilde, bunu, bunları, hepsini", "yap, yapın, yapabilirsin, yapabilirsiniz"),
  ],
  ar: "نعم, أوافق, أنا موافق, أنا موافقة, جيد, يلا, افعلها, قم بذلك, قومي بذلك, يمكنك فعل ذلك, أريد ذلك, نفذ, نفذها, نفذ ذلك, كلها, الكل, أضفها, أضفه, أضف ذلك, أضف الكل",
});
/**
 * A yes only behind a plain one: the end of that very question, which the microphone may hear as well ("… do it like that?", "… das so
 * machen?"), and what may just as well mean that there is no need.
 */
const BEHIND_YES = listed({
  en: "like that, do it like that, that's good, that's fine, it's fine",
  de: "machen, das machen, es machen, ist gut, das ist gut, so ist es gut",
  fr: "comme ça, c'est bon, c'est bien, c'est bon comme ça",
  es: "así, está bien así, así está bien",
  it: "così, va bene così, così va bene",
  tr: "böyle, öyle, bu şekilde, böyle iyi",
  ar: "هكذا, هكذا جيد",
});
/** Of what is a yes to any question, an order to look something up isn't one to this. */
const LOOKS =
  /(?<![\p{L}\p{N}])(?:such\p{L}*|schlag|schau|sieh|recherch\p{L}*|goog\p{L}*|\p{L}*suche|search|look\p{L}*|check|find\p{L}*|web|internet\p{L}*|online|cherch\p{L}*|regard\p{L}*|verifi\p{L}*|trouve|voir|renseigne|busc\p{L}*|busque\p{L}*|busqueda|miralo|consulta\p{L}*|investiga\p{L}*|averigu\p{L}*|comprueb\p{L}*|cerc\p{L}*|controll\p{L}*|trova\p{L}*|ricerca|ara\p{L}*|bak\p{L}*|webde|ابحث)(?![\p{L}\p{N}])/u;
/** Before either: "Ja, übernehmen", "Okay, go ahead". Not a "no", whatever follows it. */
const AGREEING =
  /^(?:(?:yes|yeah|yep|sure|ok|okay|alright|all right|fine|good|perfect|great|sounds good|looks good|ja|jo|jep|klar|genau|passt|gut|sehr gut|super|prima|perfekt|alles klar|in ordnung|einverstanden|oui|ouais|d accord|bien sur|tres bien|parfait|vas y|allez y|si|claro|vale|venga|adelante|de acuerdo|esta bien|muy bien|perfecto|certo|va bene|d accordo|benissimo|perfetto|evet|tamam|olur|peki|tabii?|نعم|اجل|ايوه|طيب|حسنا|تمام|موافق|جيد|ممتاز) )+(?=.)/u;
/** Behind an "apply it", or behind what begins with a plain yes. Alone, or behind a "fine", it may turn an offer down: "Gut, danke". */
const THANKS = /(?<=.) (?:danke(?: dir| schon)?|vielen dank|thanks(?: a lot)?|thank you(?: very much)?|merci(?: beaucoup)?|(?:muchas )?gracias|grazie(?: mille)?|tesekkurler|tesekkur ederim|sag ?ol|شكرا(?: لك| جزيلا)?)$/u;
const PLAIN_YES = /^(?:yes|yeah|yep|ja|jo|jep|oui|ouais|si|evet|نعم|اجل|ايوه) /u;
/**
 * Read as a yes without its accent or its other half: "si puedes aplicarlo" is an "if you can" ("si aplícalo" isn't, an order never
 * follows an "if"), "gut jetzt" and "ya vale" are an "enough".
 */
const MEANS_ELSE = /(?<!\p{L})(?:si\s+(?!\p{L}+l[aeio]s?(?!\p{L}))\p{L}|gut jetzt|vale ya|ya (?:vale|est[aá]))/iu;
/** "أجّل" is "put it off", and "أجل" a yes: only the sign on the letter tells them apart, where it is written. */
const PUTS_OFF = /ج[\u064b-\u0650]*\u0651/;
const agreed = (message: string, entries: Phrases, spokenIn?: SpokenIn) => {
  const language = lookedUpIn(message, spokenIn);
  if (PUTS_OFF.test(message) || MEANS_ELSE.test(message.normalize("NFC"))) return false;
  const words = phrasesIn(entries, language);
  const all = meant(message);
  const said = entries !== YES || PLAIN_YES.test(all) ? all.replace(THANKS, "") : all;
  const rest = said.replace(AGREEING, "");
  return words.has(said) || words.has(rest) || (entries === YES && PLAIN_YES.test(said) && phrasesIn(BEHIND_YES, language).has(rest));
};

/**
 * Whether the whole message says that the suggested changes are to be applied, in any of the app's languages: the app then does so itself,
 * where a word is enough (ai-proposals.ts), and asks no model. "Übernimm den Termin in den Kalender" is a task.
 */
export function applyWords(message: string, language?: SpokenIn): boolean {
  return message.length <= LONGEST && ((!asks(message) && agreed(message, APPLY, language)) || agreed(message, MAY_APPLY, language));
}

/** Whether the whole message agrees to do what the app has just asked. Whoever asks this has to know that it did: a "yes" is one to anything. */
export function agreeWords(message: string, language?: SpokenIn): boolean {
  if (message.length > LONGEST) return false;
  return applyWords(message, language) || (!asks(message) && agreed(message, YES, language)) || (consentWords(message, language) === "yes" && !LOOKS.test(plain(message)));
}

/**
 * Whether what was heard is the end of a sentence (`said`) that was read aloud right before: the microphone opens while its last word may
 * still be in the room.
 */
export function echoes(heard: string, said: string): boolean {
  const [end, all] = [plain(heard), plain(said)];
  return !!end && (all === end || all.endsWith(` ${end}`));
}

/**
 * Whether the whole message is one of the few that act on the newest answer: undo and redo, "add it anyway", "apply it". Said before
 * that answer was there, they mean another one.
 */
export function actsOnAnswer(message: string, language?: SpokenIn): boolean {
  if (message.length > LONGEST) return false;
  return undoWords(message, language) !== null || (!asks(message) && said(message, ADD, language)) || applyWords(message, language);
}

/** Said by who listens, and wants to hear more. */
const LISTENS = list({
  en: "mhm, mm, hm, hmm, uh huh, aha, ah, oh, wow, i see, right, got it, understood, nice, interesting, really, exactly, true",
  de: "mhm, mh, hm, hmm, aha, ah, oh, ach, ach so, achso, verstehe, ich verstehe, verstanden, richtig, stimmt, genau, schön, interessant, wirklich, echt",
  fr: "mhm, hum, hmm, ah, oh, ah bon, je vois, je comprends, compris, exact, exactement, c'est vrai, bien, intéressant, vraiment",
  es: "mhm, mm, hmm, ajá, ah, oh, ya veo, entiendo, entendido, exacto, es verdad, bien, qué bien, interesante, de verdad",
  it: "mhm, mm, hmm, ah, oh, capisco, capito, ho capito, esatto, è vero, bene, interessante, davvero",
  tr: "mhm, hm, hmm, hı hı, ah, oh, aa, anlıyorum, anladım, doğru, aynen, güzel, ilginç, gerçekten",
  ar: "همم, هممم, آه, أه, أها, فهمت, مفهوم, صحيح, بالضبط, جميل, مثير للاهتمام, حقا",
});

/**
 * What a model that understands speech makes of a cough or a door: it has learnt from films, and writes what stands under their last picture. A
 * plain "thank you" is the most common one, and from a person it stops nothing either.
 */
const NOBODY = list({
  en: "thank you, thanks, thank you very much, thank you so much, thanks for watching, thank you for watching, thanks for listening, please subscribe, you, bye, bye bye, subtitles by the amara org community",
  de: [
    "danke, danke schön, dankeschön, vielen dank, danke fürs zuschauen, vielen dank fürs zuschauen, danke fürs zuhören, vielen dank für die aufmerksamkeit, tschüss, bis zum nächsten mal",
    "untertitel der amara org community, untertitel von der amara org community, untertitel im auftrag des zdf für funk 2017, untertitelung des zdf 2020, untertitelung im auftrag des zdf 2021",
  ],
  fr: "merci, merci beaucoup, merci d'avoir regardé, merci d'avoir regardé cette vidéo, au revoir, sous titres réalisés par la communauté d'amara org, sous titres réalisés para la communauté d'amara org, sous titrage société radio canada",
  es: "gracias, muchas gracias, gracias por ver el video, gracias por ver el vídeo, adiós, suscríbete, subtítulos realizados por la comunidad de amara org, subtítulos por la comunidad de amara org",
  it: "grazie, grazie mille, grazie per la visione, grazie per l'attenzione, ciao, sottotitoli creati dalla comunità amara org, sottotitoli e revisione a cura di qtss",
  tr: "teşekkürler, teşekkür ederim, teşekkür ederiz, izlediğiniz için teşekkürler, izlediğiniz için teşekkür ederim, hoşça kalın, altyazı m k",
  ar: "شكرا, شكرا لك, شكرا لكم, شكرا جزيلا, شكرا للمشاهدة, شكرا على المشاهدة, اشتركوا في القناة",
});

/** So much of what was read may be understood wrongly, and so much of one word of it (shares of the letters). */
const WRONG = { all: 0.25, word: 0.4 };
/** With fewer letters than these, one word is soon like another: these have to be the same. */
const TELLING = 8;
/** A first word of fewer letters may be a "no" that begins their own sentence. */
const TELLING_FIRST = 5;

/**
 * Whether what was heard is a part of what was read (`reading`), as a microphone hears it that doesn't take the voice out: the first word and the
 * last one cut in two, and some understood wrongly. A word more than was read is somebody's: "Delete the first task", over "The first task is due."
 */
function isRead(heard: string, reading: string): boolean {
  const [said, read] = [plain(heard), plain(reading)];
  if (` ${read} `.includes(` ${said} `)) return true;
  if (said.length < TELLING || said.length > read.length * (1 + WRONG.all)) return false;
  /** How many letters are wrong up to each of them, against the part of what was read that is most like it. */
  const wide = read.length + 1;
  const wrong = new Uint16Array((said.length + 1) * wide);
  for (let i = 1; i <= said.length; i++)
    for (let j = 0; j < wide; j++)
      wrong[i * wide + j] = j ? Math.min(wrong[(i - 1) * wide + j - 1]! + Number(said[i - 1] !== read[j - 1]), wrong[(i - 1) * wide + j]! + 1, wrong[i * wide + j - 1]! + 1) : i;
  const ends = wrong.subarray(said.length * wide);
  let j = ends.indexOf(Math.min(...ends));
  if (ends[j]! > said.length * WRONG.all) return false;
  // Where they are: back along the way that was found.
  const words = said.split(" ").map((word) => ({ long: word.length, wrong: 0, more: 0 }));
  let n = words.length - 1;
  for (let i = said.length; i > 0; ) {
    const here = wrong[i * wide + j]!;
    const word = said[i - 1] === " " ? null : words[n]!;
    if (j && here === wrong[(i - 1) * wide + j - 1]! + Number(said[i - 1] !== read[j - 1])) {
      if (word && said[i - 1] !== read[j - 1]) word.wrong++;
      j--;
    } else if (here === wrong[(i - 1) * wide + j]! + 1) {
      if (word) [word.wrong, word.more] = [word.wrong + 1, word.more + 1];
    } else {
      if (word) word.wrong++;
      j--;
      continue;
    }
    if (said[--i] === " ") n--;
  }
  return words.every(({ long, wrong, more }, i) => more * 2 <= long && (!i && long < TELLING_FIRST ? !wrong : long < 4 || wrong <= long * WRONG.word));
}
/** What of it are questions. */
const questionsIn = (reading: string) => (reading.match(/[^.!?؟]+[.!?؟]?|[.!?؟]/g) ?? []).filter((sentence) => /[?؟]$/.test(sentence)).join(" ");

/**
 * What of the words heard while the voice reads is for the assistant; "" when nothing is, and it reads on. Who listens may say "mhm", or a
 * plain "yes", which is one to nothing yet: what is asked comes at the end. And the microphone may hear a part of what is being read
 * (`reading`), alone or before a word that is for the app. A question is for the assistant, whatever its words are, if it isn't the one that is
 * being read.
 */
export function heardOver(heard: string, reading: string, language?: SpokenIn): string {
  const words = plain(heard);
  if (!words) return "";
  if (asks(heard)) return isRead(heard, questionsIn(reading)) ? "" : heard;
  const read = plain(reading);
  const isIn = (some: string) => ` ${read} `.includes(` ${plain(some)} `);
  /** Theirs, and not made of pieces of longer words: "Apply these", of "applying these". */
  const acts = (some: string) => actsOnAnswer(some, language) && !new RegExp(plain(some).replace(/[^ ]+/g, "\\S*$&\\S*")).test(read);
  if (isIn(heard)) return "";
  const each = heard.split(/\s+/);
  for (let i = 1; i < each.length; i++) {
    const rest = each.slice(i).join(" ");
    const before = each.slice(0, i).join(" ");
    if ((cancelWords(rest, language) || acts(rest) || consentWords(rest, language) === "no") && !isIn(rest) && plain(before) && isRead(before, reading)) return rest;
  }
  if (actsOnAnswer(heard, language)) return acts(heard) && !isRead(heard, reading) ? heard : "";
  // What stops it is a short word, and soon like another one.
  if (!cancelWords(heard, language) && isRead(heard, reading)) return "";
  // These count in any language: a "mhm" is in none.
  return said(heard, LISTENS) || said(heard, NOBODY) || (agreeWords(heard, language) && !applyWords(heard, language)) ? "" : heard;
}

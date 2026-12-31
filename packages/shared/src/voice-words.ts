import { foldText } from "./fold.js";
import { undoWords } from "./undo-words.js";

/**
 * What a person says to the voice chat itself while the assistant works or reads aloud, read without a model, in all languages of the
 * app at once: people answer in the one they speak. Only the whole message counts. "Cancel" ends the work, and "Cancel the appointment
 * on Monday" is a task. What isn't here goes to the assistant as any question does.
 */

const list = (...lines: string[]) => new Set(lines.flatMap((line) => line.split(",").map(bare)).filter(Boolean));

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
const CANCEL = list(
  "cancel, cancel it, cancel that, cancel this, cancel everything, abort, abort it, abort that, forget it, forget that, never mind, nevermind, leave it, don't do it, don't do that",
  "stop working, stop working on it, stop working on that, stop the work, stop what you're doing, stop what you are doing, stop doing that",
  "abbrechen, abbruch, abbrechen das, das abbrechen, brich ab, brich das ab, brich es ab, breche ab, breche das ab, breche es ab, alles abbrechen, brich alles ab, vergiss es, vergiss das, lass es, lass das, lass es sein, lass das sein, lass gut sein, lass es gut sein",
  "doch nicht, mach das nicht, mach es nicht, mach das doch nicht, hör auf damit, hör damit auf, hör auf zu arbeiten, arbeit abbrechen",
  "annule, annuler, annulez, annule ça, annule cela, annulez ça, annule tout, tout annuler, abandonne, abandonner, abandonnez, laisse tomber, laissez tomber, oublie, oublie ça, oubliez, oubliez ça, interromps, interrompre, interrompez",
  "arrête de travailler, arrête ce travail, ne fais pas ça, ne le fais pas, ne faites pas ça",
  "cancelar, cancela, cancélalo, cancela eso, cancela esto, cancélalo todo, cancela todo, anular, anula, anúlalo, aborta, abortar, olvídalo, olvida eso, déjalo, déjalo estar, no lo hagas, no hagas eso, deja de trabajar, para de trabajar",
  "annulla, annullare, annullalo, annulla tutto, annulla questo, interrompi, interrompilo, interrompi tutto, interrompi il lavoro, lascia perdere, lascia stare, dimenticalo, non farlo, smetti di lavorare",
  "iptal, iptal et, iptal edin, bunu iptal et, onu iptal et, hepsini iptal et, işlemi iptal et, vazgeç, vazgeçin, vazgeçtim, boş ver, boşver, yapma, bunu yapma, bırak, bunu bırak, çalışmayı durdur, çalışmayı bırak, işlemi durdur",
  "إلغاء, ألغ, ألغي, ألغه, ألغ ذلك, ألغ هذا, ألغي ذلك, ألغ كل شيء, انس الأمر, انسى الأمر, انس ذلك, دعك من ذلك, دعك منه, اتركه, اترك ذلك, لا تفعل, لا تفعل ذلك, توقف عن العمل, أوقف العمل",
);
/** Ends the reading where something was read aloud, and the work where there was nothing else to end. */
const STOP = list(
  "stop, stop it, stop that, stop this, halt, enough, that's enough, that is enough",
  "stopp, halt stopp, hör auf, aufhören, genug, das reicht, reicht, es reicht",
  "arrête, arrêtez, arrête ça, arrêtez ça, arrête toi, arrêtez vous, halte, ça suffit, assez",
  "para, párate, para eso, detente, detén eso, alto, basta, ya basta, suficiente",
  "fermati, ferma, smettila, smetti, basta così, può bastare",
  "dur, durun, durdur, durdurun, bunu durdur, yeter, tamam yeter, bu kadar yeter",
  "توقف, توقفي, قف, أوقف ذلك, أوقف هذا, كفى, يكفي, هذا يكفي",
);
/** Only asks for silence. */
const QUIET = list(
  "quiet, be quiet, silence, shut up, hush, stop reading, stop reading aloud, stop talking, stop speaking, don't read it, don't read that",
  "ruhe, sei still, sei ruhig, sei leise, leise, still, schweig, nicht vorlesen, nicht weiter vorlesen, hör auf vorzulesen, hör auf zu lesen, hör auf zu reden, hör auf zu sprechen, vorlesen stoppen",
  "silence, tais toi, taisez vous, chut, arrête de lire, arrêtez de lire, arrête de parler, arrêtez de parler, arrête la lecture, ne lis pas",
  "silencio, cállate, calla, deja de leer, para de leer, deja de hablar, no leas",
  "silenzio, zitto, zitta, taci, fai silenzio, smetti di leggere, smetti di parlare, non leggere",
  "sus, susun, sessiz ol, sessiz olun, sessizlik, okumayı durdur, okumayı bırak, okuma",
  "اسكت, اسكتي, اصمت, صمت, صمتا, هدوء, توقف عن القراءة, توقف عن الكلام, توقف عن الحديث, لا تقرأ",
);

/** The longest message that can be one of these. */
const LONGEST = 80;
const asks = (message: string) => /[?؟]/.test(message);
const said = (message: string, words: ReadonlySet<string>) => {
  const all = bare(message);
  return words.has(all) || words.has(all.replace(BEFORE, ""));
};

/**
 * Whether the whole message asks the assistant to end what it does: "cancel" ends the work, "quiet" only the reading, and "stop" the
 * one or the other, whichever was going on.
 */
export function cancelWords(message: string): "cancel" | "stop" | "quiet" | null {
  if (message.length > LONGEST || asks(message)) return null;
  return said(message, CANCEL) ? "cancel" : said(message, STOP) ? "stop" : said(message, QUIET) ? "quiet" : null;
}

/** What is there already is to be added once more: the voice itself asks for these words. */
const ADD = list(
  "add it anyway, add them anyway, add anyway, add it again, add it twice",
  "trotzdem, trotzdem hinzufügen, trotzdem eintragen, füge es trotzdem hinzu, füg es trotzdem hinzu, füge sie trotzdem hinzu, füge das trotzdem hinzu, trag es trotzdem ein, noch einmal hinzufügen",
  "ajoute quand même, ajoute le quand même, ajoute la quand même, ajoute les quand même, ajoutez le quand même, ajoutez quand même, ajouter quand même",
  "añádelo de todos modos, añádela de todos modos, añádelos de todos modos, añadir de todos modos, añádelo igualmente, agrégalo de todos modos",
  "aggiungilo lo stesso, aggiungila lo stesso, aggiungili lo stesso, aggiungilo comunque, aggiungi lo stesso, aggiungi comunque",
  "yine de ekle, yine de ekleyin, gene de ekle, yine ekle",
  "أضفها على أي حال, أضفه على أي حال, أضفهم على أي حال, أضف على أي حال",
);
/** Each beginning with each end: "you can apply it", "you can apply them". */
const each = (beginnings: string, ends: string) => beginnings.split(",").map((beginning) => ends.split(",").map((end) => `${beginning.trim()} ${end.trim()}`).join(",")).join(",");
/**
 * A suggested change is to be made: whole messages that name the button or say as much. What only agrees ("do it", "mach das") isn't here,
 * as it may be an answer to anything (see `agreeWords`).
 */
const APPLY = list(
  "apply, apply it, apply that, apply this, apply them, apply these, apply those, apply all, apply all of it, apply all of them, apply them all, apply everything, apply the change, apply the changes, apply all changes, apply all the changes",
  "accept, accept it, accept that, accept them, accept all, accept them all, accept the change, accept the changes, confirm, confirm it, confirm that, confirm them, confirm all, i confirm, make the change, make the changes, make these changes, make all the changes",
  each("you can, you may, please go ahead and", "apply it, apply that, apply this, apply them, apply all of them, apply them all, apply the change, apply the changes, make the change, make the changes"),
  "übernehmen, übernimm, übernimm es, übernimm das, übernimm sie, übernimm die, übernimm beide, übernimm alle, übernimm alles, übernimm es so, übernimm das so, übernimm sie so, übernimm alles so, übernimm die änderung, übernimm die änderungen, übernimm alle änderungen",
  "alle übernehmen, alles übernehmen, das übernehmen, es übernehmen, sie übernehmen, beide übernehmen, so übernehmen, das so übernehmen, alles so übernehmen, änderung übernehmen, änderungen übernehmen, die änderung übernehmen, die änderungen übernehmen, alle änderungen übernehmen",
  "anwenden, alle anwenden, alles anwenden, wende es an, wende das an, wende sie an, wende alle an, wende alles an, annehmen, nimm es an, nimm das an, nimm sie an, nimm alle an, nimm alles an, bestätigen, bestätige es, bestätige das, bestätige sie, bestätige alle, bestätige alles, ich bestätige, ich bestätige das",
  each("du kannst, du darfst, du sollst", "übernehmen, es übernehmen, das übernehmen, sie übernehmen, die übernehmen, alle übernehmen, alles übernehmen, es so übernehmen, das so übernehmen, sie so übernehmen, alles so übernehmen, die änderung übernehmen, die änderungen übernehmen"),
  each("das kannst du, das darfst du, kannst du, darfst du, die kannst du", "übernehmen, so übernehmen, gerne übernehmen, gern übernehmen, alles übernehmen, alle übernehmen"),
  "applique, appliquer, appliquez, applique ça, applique cela, applique le, applique la, applique les, applique tout, appliquez ça, appliquez le, appliquez la, appliquez les, appliquez tout, tout appliquer, applique la modification, applique les modifications, appliquez la modification, appliquez les modifications",
  "accepte, accepter, acceptez, accepte tout, acceptez tout, tout accepter, confirme, confirmer, confirmez, je confirme, valide, valider, validez, je valide, valide tout, validez tout, fais la modification, fais les modifications, faites la modification, faites les modifications",
  each("tu peux, vous pouvez", "appliquer, l'appliquer, les appliquer, appliquer ça, tout appliquer, valider, tout valider"),
  "aplicar, aplica, aplícalo, aplícala, aplícalos, aplícalas, aplica eso, aplica esto, aplica todo, aplícalo todo, aplicar todo, aplícalos todos, aplicar todos, aplica el cambio, aplica los cambios, aplica todos los cambios, haz el cambio, haz los cambios",
  "aceptar, acepta, acéptalo, acéptalos, acepta todo, acepta el cambio, acepta los cambios, confirmar, confirma, confírmalo, confírmalos, confirma todo, confirmo, lo confirmo",
  each("puedes, puede", "aplicarlo, aplicarla, aplicarlos, aplicarlas, aplicar eso, aplicar todo, aplicarlo todo, aplicar el cambio, aplicar los cambios"),
  "applica, applicare, applicalo, applicala, applicali, applicale, applica questo, applica quello, applica tutto, applica tutti, applica tutte, applicali tutti, applicale tutte, applica la modifica, applica le modifiche, applica tutte le modifiche, fai la modifica, fai le modifiche",
  "accetta, accettare, accettalo, accettala, accettale, accetta tutto, accetta tutte, accetta la modifica, accetta le modifiche, conferma, confermare, confermo, confermalo, confermale, conferma tutto, conferma tutte",
  each("puoi, può", "applicarlo, applicarla, applicarli, applicarle, applicare tutto, applicare la modifica, applicare le modifiche"),
  "uygula, uygulayın, bunu uygula, onu uygula, bunları uygula, onları uygula, hepsini uygula, tümünü uygula, değişikliği uygula, değişiklikleri uygula, tüm değişiklikleri uygula, hepsini uygulayın, bunu uygulayın, uygulayabilirsin, uygulayabilirsiniz, bunu uygulayabilirsin, hepsini uygulayabilirsin, hepsini uygulayabilirsiniz",
  "kabul et, kabul edin, hepsini kabul et, kabul ediyorum, onayla, onaylayın, hepsini onayla, onaylıyorum, değişikliği yap, değişiklikleri yap",
  "تطبيق, طبق, طبقه, طبقها, طبقهم, طبق ذلك, طبق هذا, طبق الكل, طبقها كلها, تطبيق الكل, طبق التغيير, طبق التغييرات, طبق كل التغييرات, نفذ التغيير, نفذ التغييرات",
  "اقبل, اقبله, اقبلها, اقبل الكل, قبول, اعتمد, اعتمده, اعتمدها, اعتمد ذلك, اعتمد الكل, اعتماد, أكد, أكده, أكدها, أؤكد ذلك, تأكيد",
  each("يمكنك, بإمكانك, تستطيع", "تطبيقه, تطبيقها, تطبيق ذلك, تطبيق الكل, تطبيق التغيير, تطبيق التغييرات, اعتماده, اعتمادها, اعتماد ذلك, اعتماد الكل"),
);
/** The same as a request, which has a question mark or none. */
const MAY_APPLY = list(
  each("can you, could you, would you", "apply it, apply that, apply this, apply them, apply all of them, apply them all, apply the change, apply the changes, make the change, make the changes"),
  each("kannst du, könntest du, würdest du, magst du", "es übernehmen, das übernehmen, sie übernehmen, die übernehmen, alle übernehmen, alles übernehmen, es so übernehmen, das so übernehmen, die änderung übernehmen, die änderungen übernehmen"),
  each("peux tu, pouvez vous, pourrais tu, pourriez vous", "l'appliquer, les appliquer, appliquer ça, tout appliquer, appliquer la modification, appliquer les modifications"),
  each("puedes, podrías, puede, podría", "aplicarlo, aplicarla, aplicarlos, aplicarlas, aplicar eso, aplicar todo, aplicar el cambio, aplicar los cambios"),
  each("puoi, potresti, può, potrebbe", "applicarlo, applicarla, applicarli, applicarle, applicare tutto, applicare la modifica, applicare le modifiche"),
  "uygular mısın, uygular mısınız, bunu uygular mısın, bunu uygular mısınız, hepsini uygular mısın, hepsini uygular mısınız, onaylar mısın",
  each("هل يمكنك, هل بإمكانك, هل تستطيع", "تطبيقه, تطبيقها, تطبيق ذلك, تطبيق الكل, تطبيق التغيير, تطبيق التغييرات"),
);
/** Agrees, where the app itself has just asked whether to go ahead: nothing here says more, and none of it is a yes to anything else. */
const YES = list(
  "yes, yeah, yea, yep, yup, sure, of course, certainly, definitely, absolutely, ok, okay, alright, all right, fine, exactly, correct, right, that's right, sounds good, perfect, great, do it, do that, do so, please do, just do it, go ahead, go on, go for it, yes you can, you can, you may, all of them",
  "ja, jo, joa, jep, jup, jawohl, klar, na klar, klar doch, gern, gerne, sicher, natürlich, genau, genau so, richtig, okay, in ordnung, einverstanden, passt, passt so, das passt, gut, perfekt, super, auf jeden fall, unbedingt, nur zu, leg los, mach, mach das, mach es, mach das so, mach es so, mach mal, mach das mal, mach ruhig, mach nur, tu das, tu es, alle, alles, das kannst du, du kannst, du darfst",
  "oui, ouais, d'accord, bien sûr, volontiers, avec plaisir, parfait, entendu, exactement, tout à fait, absolument, ça marche, c'est bon, c'est ça, je veux bien, vas y, allez y, fais le, faites le, fais ça, faites ça, fais comme ça, tous, toutes",
  "sí, claro, claro que sí, vale, de acuerdo, por supuesto, perfecto, bueno, está bien, muy bien, exacto, correcto, eso es, adelante, hazlo, hazlo así, hágalo, haz eso, venga, dale, todos",
  "sì, certo, certo che sì, va bene, d'accordo, volentieri, perfetto, esatto, giusto, bene, benissimo, fallo, fallo pure, fai pure, procedi, procedi pure, vai, vai pure, tutte",
  "evet, tamam, olur, tabii, tabi, tabii ki, elbette, peki, aynen, aynen öyle, uygun, kesinlikle, yap, yapın, öyle yap, böyle yap, bunu yap, yapabilirsin, yapabilirsiniz, devam et, hepsi",
  "نعم, أجل, أي نعم, أيوه, أيوا, بالتأكيد, أكيد, طبعا, بالطبع, حسنا, طيب, تمام, موافق, موافقة, أوكي, ماشي, ممتاز, افعل, افعل ذلك, قم بذلك, تفضل, يمكنك ذلك, كلها",
);
/** Before either: "Ja, übernehmen", "Okay, go ahead". Not a "no", whatever follows it. */
const AGREEING =
  /^(?:(?:yes|yeah|yep|sure|ok|okay|alright|perfect|great|ja|jo|jep|klar|gern|gerne|genau|passt|gut|super|perfekt|oui|ouais|d accord|bien sur|parfait|si|claro|vale|perfecto|certo|va bene|perfetto|evet|tamam|olur|نعم|اجل|ايوه|طيب|حسنا|تمام|موافق) )+(?=.)/u;
/** "أجّل" is "put it off", and "أجل" a yes: only the sign on the letter tells them apart, where it is written. */
const PUTS_OFF = /ج[\u064b-\u0650]*\u0651/;
const agreed = (message: string, words: ReadonlySet<string>) => {
  const all = plain(message);
  return !PUTS_OFF.test(message) && (words.has(all) || words.has(all.replace(AGREEING, "")));
};

/**
 * Whether the whole message says that the suggested changes are to be applied, in any of the app's languages: the app then does so itself,
 * where a word is enough (ai-proposals.ts), and asks no model. "Übernimm den Termin in den Kalender" is a task.
 */
export function applyWords(message: string): boolean {
  return message.length <= LONGEST && ((!asks(message) && agreed(message, APPLY)) || agreed(message, MAY_APPLY));
}

/** Whether the whole message agrees to do what the app has just asked. Whoever asks this has to know that it did: a "yes" is one to anything. */
export function agreeWords(message: string): boolean {
  return applyWords(message) || (message.length <= LONGEST && !asks(message) && agreed(message, YES));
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
export function actsOnAnswer(message: string): boolean {
  if (message.length > LONGEST) return false;
  return undoWords(message) !== null || (!asks(message) && said(message, ADD)) || applyWords(message);
}

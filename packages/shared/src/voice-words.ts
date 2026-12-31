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
function bare(message: string): string {
  const words = foldText(message.replace(A_NO, ""))
    .replace(/[’'`´]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(BESIDE, " ")
    .split(" ")
    .filter(Boolean);
  return words.filter((word, i) => word !== words[i - 1]).join(" ");
}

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
/** A suggested change is to be made. No word does that: it takes a press, and the assistant says so. */
const APPLY = list(
  "apply, apply it, apply that, apply this, apply them, apply all, apply them all, apply the change, apply the changes, accept, accept it, accept that, accept them, accept all",
  "übernehmen, übernimm, übernimm es, übernimm das, übernimm sie, übernimm alle, übernimm alles, alle übernehmen, alles übernehmen, das übernehmen, anwenden, wende es an, wende das an, wende sie an, annehmen, nimm es an, nimm das an",
  "applique, appliquer, appliquez, applique ça, applique le, applique la, applique les, applique tout, tout appliquer, accepte, accepter, acceptez",
  "aplicar, aplica, aplícalo, aplícala, aplícalos, aplica todo, aplicar todo, aceptar, acepta, acéptalo, acepta todo",
  "applica, applicare, applicalo, applicala, applicali, applicale, applica tutto, applica tutte, accetta, accettare, accettalo, accetta tutto",
  "uygula, uygulayın, bunu uygula, onu uygula, hepsini uygula, tümünü uygula, kabul et, onayla, hepsini kabul et",
  "تطبيق, طبق, طبقه, طبقها, طبق ذلك, طبق الكل, تطبيق الكل, اقبل, اقبلها, قبول",
);

/**
 * Whether the whole message is one of the few that act on the newest answer: undo and redo, "add it anyway", "apply it". Said before
 * that answer was there, they mean another one.
 */
export function actsOnAnswer(message: string): boolean {
  if (message.length > LONGEST) return false;
  return undoWords(message) !== null || (!asks(message) && (said(message, ADD) || said(message, APPLY)));
}

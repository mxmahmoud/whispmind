import { foldText } from "./fold.js";

/**
 * Plain ways to say that the last change is to be taken back, or made again, in the app's languages, typed or spoken: they are
 * acted on without asking a model. Only the whole message counts, so that a sentence that merely holds such a word ("undo the
 * plan for Monday and write a new one") goes to the model, which can say so too (ai-quick.ts of the server). Without accents, in
 * small letters. The voice chat reads them too: said while an answer is worked on, they are about none it knows of (voice-words.ts).
 */
const UNDO = [
  // English
  ["undo", "undo that", "undo it", "undo this", "undo the change", "undo that change", "undo the changes", "undo the last change", "undo last change", "undo the last one"],
  ["take that back", "take it back", "revert that", "revert it", "revert the last change"],
  // German
  ["ruckgangig", "ruckgangig machen", "mach das ruckgangig", "mach es ruckgangig", "mache das ruckgangig", "mache es ruckgangig", "das ruckgangig machen", "mach das wieder ruckgangig"],
  ["mach die anderung ruckgangig", "mach die letzte anderung ruckgangig", "letzte anderung ruckgangig machen", "die letzte anderung ruckgangig machen", "nimm das zuruck", "nimm das wieder zuruck"],
  // French
  ["annule", "annuler", "annulez", "annule ca", "annule cela", "annulez ca", "annulez cela", "annule le changement", "annule la modification", "annule la derniere modification"],
  ["annuler la derniere modification", "annulez la derniere modification", "defais ca", "defaire"],
  // Spanish
  ["deshacer", "deshaz", "deshazlo", "deshaz eso", "deshaz esto", "deshaz el cambio", "deshaz el ultimo cambio", "deshacer el ultimo cambio", "deshacer eso"],
  // Italian
  ["annulla", "annullalo", "annulla questo", "annulla quello", "annulla la modifica", "annulla l'ultima modifica", "annullare", "annulla l'ultimo cambiamento"],
  // Turkish
  ["geri al", "geri alin", "bunu geri al", "onu geri al", "sunu geri al", "bunu geri alir misin", "geri alir misin", "degisikligi geri al", "bu degisikligi geri al"],
  ["son degisikligi geri al", "degisiklikleri geri al", "son islemi geri al", "islemi geri al", "tümünü geri al", "hepsini geri al"],
  // Arabic; `fold` writes them as it writes what is typed
  ["تراجع", "تراجع عن ذلك", "تراجع عن هذا", "تراجع عنه", "تراجع عن التغيير", "تراجع عن آخر تغيير", "تراجع عن التغيير الأخير", "تراجع عن التغييرات", "التراجع", "التراجع عن ذلك"],
  ["التراجع عن آخر تغيير", "التراجع عن التغيير", "ألغ آخر تغيير", "ألغ التغيير الأخير", "تراجع عن الكل", "التراجع عن الكل"],
  // Not "ألغ" or "إلغاء" alone, which turn a question down.
  ["ألغ ذلك", "ألغ هذا", "ألغ التغيير", "ألغي التغيير", "إلغاء التغيير", "إلغاء آخر تغيير"],
].flat();
const REDO = [
  ["redo", "redo that", "redo it", "redo this", "redo the change", "redo the last change", "undo the undo"],
  ["wiederholen", "wiederhole das", "wiederhole es", "wiederhole die anderung", "die anderung wiederholen", "wiederherstellen", "stell das wieder her", "stelle das wieder her", "stell es wieder her", "stell die anderung wieder her", "die anderung wiederherstellen"],
  ["retablir", "retablis", "retablis ca", "retablis cela", "retablissez", "retablissez cela", "retablis la modification"],
  ["rehacer", "rehazlo", "rehaz eso", "rehaz el cambio"],
  ["ripeti", "ripetilo", "ripeti la modifica", "ripetere", "ripristina", "ripristinalo", "ripristina la modifica", "ripristinare"],
  ["yinele", "bunu yinele", "onu yinele", "degisikligi yinele", "son degisikligi yinele", "geri yukle", "bunu geri yukle", "geri almayi geri al", "tümünü yinele", "hepsini yinele"],
  ["إعادة", "أعد التغيير", "أعد تنفيذ التغيير", "إعادة الكل", "إعادة تنفيذ الكل", "إعادة تنفيذ التغيير", "أعد تنفيذ ذلك", "إعادة التغيير", "استعد التغيير", "استعادة التغيير", "تراجع عن التراجع"],
].flat();

/** Without accents, in small letters, with one space between words. */
const fold = (text: string) => foldText(text).replace(/\s+/g, " ").trim();
const WORDS = new Map<string, "undo" | "redo">([...UNDO.map((w) => [fold(w), "undo"] as const), ...REDO.map((w) => [fold(w), "redo"] as const)]);
/** Said with it, and meaning nothing here: politeness anywhere, an "ok" or an "oops" before it. */
const POLITE = /(?:^|\s)(?:please|bitte|s'il (?:te|vous) plait|svp|por favor|per favore|lutfen|من فضلك|لو سمحت|رجاء)(?=\s|$)/g;
const BEFORE = /^(?:ok|okay|oh|ups|oops|tamam|hayir|حسنا|طيب)\s+/;
/**
 * A "no" with a mark behind it is about something else: "No, undo", "لا، تراجع". Without the mark it is a "don't": "no undo", "لا تراجع",
 * and "non annullare", "no deshacer" are how Italian and Spanish say it.
 */
const A_NO = /^\s*(?:no|nein|non|لا)\s*(?:[.!,;:،؛…]|\s[–—-](?=\s))+\s*/;
/** "Geri alır mısın?" is an order, whatever mark it has. */
const WOULD_YOU = / m[iu]s[iu]n(?:[iu]z)?$/;

/**
 * Whether the whole message asks for the last change to be undone or made again, in plain words. With a question mark the words ask
 * whether to, or whether it was: "Undo?", "Geri al?", "تراجع؟".
 */
export function undoWords(message: string): "undo" | "redo" | null {
  if (message.length > 100 || message.includes("؟")) return null;
  const text = fold(message)
    .replace(A_NO, "")
    .replace(/[’`´]/g, "'")
    .replace(/[.!?…,;:¡¿"„“”«»،؛؟]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(POLITE, "")
    .trim();
  const said = text.replace(BEFORE, "");
  if (message.includes("?") && !WOULD_YOU.test(said)) return null;
  return WORDS.get(text) ?? WORDS.get(said) ?? null;
}

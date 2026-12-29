import { fold } from "./ai-changes.js";

/**
 * Plain ways to say that the last change is to be taken back, or made again, in the app's languages, typed or spoken: they are
 * acted on without asking a model. Only the whole message counts, so that a sentence that merely holds such a word ("undo the
 * plan for Monday and write a new one") goes to the model, which can say so too (ai-quick.ts). Without accents, in small letters.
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
].flat();
const REDO = [
  ["redo", "redo that", "redo it", "redo this", "redo the change", "redo the last change", "undo the undo"],
  ["wiederholen", "wiederhole das", "wiederhole es", "wiederhole die anderung", "die anderung wiederholen", "wiederherstellen", "stell das wieder her", "stelle das wieder her", "stell es wieder her", "stell die anderung wieder her", "die anderung wiederherstellen"],
  ["retablir", "retablis", "retablis ca", "retablis cela", "retablissez", "retablissez cela", "retablis la modification"],
  ["rehacer", "rehazlo", "rehaz eso", "rehaz el cambio"],
  ["ripeti", "ripetilo", "ripeti la modifica", "ripetere", "ripristina", "ripristinalo", "ripristina la modifica", "ripristinare"],
].flat();
/** The same in Turkish and Arabic: kept apart, as they are read more strictly (see `undoWords`). */
const MORE_UNDO = [
  // Turkish
  ["geri al", "geri alin", "bunu geri al", "onu geri al", "sunu geri al", "bunu geri alir misin", "geri alir misin", "degisikligi geri al", "bu degisikligi geri al"],
  ["son degisikligi geri al", "degisiklikleri geri al", "son islemi geri al", "islemi geri al", "tümünü geri al", "hepsini geri al"],
  // Arabic; `fold` writes them as it writes what is typed
  ["تراجع", "تراجع عن ذلك", "تراجع عن هذا", "تراجع عنه", "تراجع عن التغيير", "تراجع عن آخر تغيير", "تراجع عن التغيير الأخير", "تراجع عن التغييرات", "التراجع", "التراجع عن ذلك"],
  ["التراجع عن آخر تغيير", "التراجع عن التغيير", "ألغ آخر تغيير", "ألغ التغيير الأخير", "تراجع عن الكل", "التراجع عن الكل"],
  // Not "ألغ" or "إلغاء" alone, which turn a question down.
  ["ألغ ذلك", "ألغ هذا", "ألغ التغيير", "ألغي التغيير", "إلغاء التغيير", "إلغاء آخر تغيير"],
].flat();
const MORE_REDO = [
  ["yinele", "bunu yinele", "onu yinele", "degisikligi yinele", "son degisikligi yinele", "geri yukle", "bunu geri yukle", "geri almayi geri al", "tümünü yinele", "hepsini yinele"],
  ["إعادة", "أعد التغيير", "أعد تنفيذ التغيير", "إعادة الكل", "إعادة تنفيذ الكل", "إعادة تنفيذ التغيير", "أعد تنفيذ ذلك", "إعادة التغيير", "استعد التغيير", "استعادة التغيير", "تراجع عن التراجع"],
].flat();

const mapOf = (undo: string[], redo: string[]) => new Map<string, "undo" | "redo">([...undo.map((w) => [fold(w), "undo"] as const), ...redo.map((w) => [fold(w), "redo"] as const)]);
const WORDS = mapOf(UNDO, REDO);
const MORE_WORDS = mapOf(MORE_UNDO, MORE_REDO);
/** Said with it, and meaning nothing here: politeness anywhere, a "no" or an "oops" before it. */
const POLITE = /(?:^|\s)(?:please|bitte|s'il (?:te|vous) plait|svp|por favor|per favore|lutfen|من فضلك|لو سمحت|رجاء)(?=\s|$)/g;
const BEFORE = /^(?:ok|okay|oh|no|nein|non|ups|oops|tamam|hayir|حسنا|طيب)\s+/;
/** An Arabic "no" with a mark behind it: "لا، تراجع" is "no, undo". Without the mark "لا تراجع" is "no undo", and "لا إلغاء" "no cancelling". */
const ARABIC_NO = /^\s*لا\s*[.!,;:،؛]+\s*/;
/** "Non annullare" and "no deshacer" are how Italian and Spanish say "don't undo"; with a mark behind the "no" they are an "undo". */
const DONT = /^\s*(?:non (?:annullare|ripristinare|ripetere)|no (?:deshacer|rehacer))(?!\p{L})/u;
/** "Geri alır mısın?" is an order, whatever mark it has. */
const WOULD_YOU = / m[iu]s[iu]n(?:[iu]z)?$/;

/**
 * Whether the whole message asks for the last change to be undone or made again, in plain words. With a question mark, Turkish and
 * Arabic words ask whether to, or whether it was: "Geri al?", "تراجع؟".
 */
export function undoWords(message: string): "undo" | "redo" | null {
  if (message.length > 100 || message.includes("؟")) return null;
  const folded = fold(message);
  if (DONT.test(folded.replace(POLITE, ""))) return null;
  const text = folded
    .replace(ARABIC_NO, "")
    .replace(/[’`´]/g, "'")
    .replace(/[.!?…,;:¡¿"„“”«»،؛؟]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(POLITE, "")
    .trim();
  const said = text.replace(BEFORE, "");
  const more = MORE_WORDS.get(text) ?? MORE_WORDS.get(said);
  if (more) return message.includes("?") && !WOULD_YOU.test(said) ? null : more;
  return WORDS.get(text) ?? WORDS.get(said) ?? null;
}

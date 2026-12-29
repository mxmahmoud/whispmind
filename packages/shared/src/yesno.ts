import { foldText } from "./fold.js";

const setOf = (words: string) => new Set(words.split(" ").map(foldText));
/** Yes and no, true and false, as people and models write them in the languages of the app. */
const YES = setOf("yes true oui vrai ja wahr sí sì verdadero vero evet doğru نعم صحيح");
const NO = setOf("no false non faux nein falsch falso hayır yanlış لا خطأ");
/** What stands for a tick in a table. */
const TICKS = setOf("1 x ✓ ✔");

/** What a text says that holds nothing but a yes or a no, or null; capitals and accents don't count, "HAYIR" is "hayır". */
export function yesOrNo(text: string): boolean | null {
  const word = foldText(text.trim());
  return YES.has(word) ? true : NO.has(word) ? false : null;
}

/** Whether a text ticks a checkbox: a yes, or what stands for a tick. */
export const isTick = (text: string): boolean => yesOrNo(text) === true || TICKS.has(foldText(text.trim()));

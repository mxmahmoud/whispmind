/** Letters that stay apart in Unicode and that people type for one another: the Turkish "ı", the Arabic "ى", "ة" and "ٱ". */
const ALIKE: Record<string, string> = { ı: "i", ى: "ي", ة: "ه", ٱ: "ا" };

/** A digit of Arabic ("٣") or Persian ("۳") writing as 0 to 9. */
const digit = (sign: string) => String(sign.charCodeAt(0) & 0xf);

/** Digits as they are written in Arabic and Persian, as 0 to 9; the rest of the text stays as it is. */
export const latinDigits = (text: string): string => text.replace(/[٠-٩۰-۹]/g, digit);

/**
 * A text as two of them are compared where people search or pick by typing: small letters, without accents. In every language of
 * the app, whatever the one chosen:
 * - the Turkish "I", "İ", "ı" and "i" are one letter, as "IŞIK", "ışık" and "isik" are one word to whoever types;
 * - of Arabic, the vowel signs, the stretching line and the hamza on a letter go ("أُحِبّ" is "احب"), "ى" is "ي" and "ة" is "ه";
 * - Arabic and Persian digits are 0 to 9.
 *
 * It never lengthens a text by more than Unicode's own taking apart does, and is not for showing anything.
 */
export const foldText = (text: string): string =>
  text
    .normalize("NFD")
    // Accents; then the vowel signs with the hamza and madda that stand on a letter, the small alef, and the stretching line.
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .toLowerCase()
    .replace(/[ıىةٱ]/g, (letter) => ALIKE[letter]!)
    .replace(/[٠-٩۰-۹]/g, digit);

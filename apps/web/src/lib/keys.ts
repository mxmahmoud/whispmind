import { currentLocale, type Locale } from "@whispmind/shared";

/** The Control and Shift keys, by the name they have on the keyboards of the language: as in the catalogue's own texts. */
const CONTROL: Partial<Record<Locale, string>> = { de: "Strg" };
const SHIFT: Partial<Record<Locale, string>> = { de: "Umschalt", fr: "Maj", es: "Mayús", it: "Maiusc" };

export const controlKey = () => CONTROL[currentLocale()] ?? "Ctrl";
export const shiftKey = () => SHIFT[currentLocale()] ?? "Shift";

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

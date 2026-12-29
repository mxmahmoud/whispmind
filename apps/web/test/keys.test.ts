import { afterEach, describe, expect, it } from "vitest";
import { formatMoment, LOCALES, setLocaleResolver, tIn, type Locale } from "@whispmind/shared";
import { controlKey, shiftKey } from "../src/lib/keys";
import { withColon } from "../src/lib/labels";

const speak = (locale: Locale) => setLocaleResolver(() => locale);
afterEach(() => speak("en"));

describe("keys by the name they have on the keyboard", () => {
  it("names Control and Shift as the catalogue's own texts do", () => {
    for (const locale of LOCALES) {
      speak(locale);
      expect([locale, tIn(locale, "editor.bold").includes(`${controlKey()}+B`)]).toEqual([locale, true]);
      expect([locale, tIn(locale, "inbox.hint").includes(`${shiftKey()}+`)]).toEqual([locale, true]);
    }
  });
});

describe("a name before its value", () => {
  it("has a space before the colon in French only, one that ends no line", () => {
    speak("fr");
    expect(withColon("Statut")).toBe("Statut\u00a0:");
    speak("de");
    expect(withColon("Status")).toBe("Status:");
  });
});

describe("a moment with its date", () => {
  it("has the hour in two digits, but on a 12-hour clock", () => {
    const morning = new Date(2027, 3, 4, 8, 58);
    const written = LOCALES.map((locale) => (speak(locale), [locale, formatMoment(morning).replace(/\u202f/g, " ")]));
    expect(Object.fromEntries(written)).toEqual({
      en: "Apr 4, 2027, 8:58 AM",
      de: "04.04.2027, 08:58",
      fr: "4 avr. 2027, 08:58",
      es: "4 abr 2027, 08:58",
      it: "4 apr 2027, 08:58",
      tr: "4 Nis 2027 08:58",
      ar: "04\u200f/04\u200f/2027، 8:58 ص",
    });
    speak("es");
    expect(formatMoment(morning.toISOString(), "long")).toMatch(/^4 de abril de 2027.* 08:58$/);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { LOCALES, setLocaleResolver, tIn, type Locale } from "@whispmind/shared";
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

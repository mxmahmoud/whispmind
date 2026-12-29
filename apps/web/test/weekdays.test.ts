import { afterEach, describe, expect, it } from "vitest";
import { LOCALES, setLocaleResolver, type Locale } from "@whispmind/shared";
import { weekdayHead, weekdayName } from "../src/lib/weekdays";

afterEach(() => setLocaleResolver(() => "en"));
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const inLocale = <T>(locale: Locale, of: (day: number) => T) => {
  setLocaleResolver(() => locale);
  return WEEK.map(of);
};

describe("the days above a small calendar", () => {
  it("are the ones people know from calendars in their language", () => {
    expect(inLocale("en", weekdayHead)).toEqual(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]);
    expect(inLocale("de", weekdayHead)).toEqual(["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]);
    expect(inLocale("fr", weekdayHead)).toEqual(["Lu", "Ma", "Me", "Je", "Ve", "Sa", "Di"]);
    // "Pz" is Sunday, so Monday can't be cut to it.
    expect(inLocale("tr", weekdayHead)).toEqual(["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"]);
    // Nearly all of them begin with the article.
    expect(inLocale("ar", weekdayHead)).toEqual(["ن", "ث", "ر", "خ", "ج", "س", "ح"]);
  });

  it("are seven different ones in every language", () => {
    for (const locale of LOCALES) {
      expect(new Set(inLocale(locale, weekdayHead)).size, locale).toBe(7);
      expect(new Set(inLocale(locale, (day) => weekdayName(day, "short"))).size, locale).toBe(7);
    }
  });
});

it("a day beside six others is short, and said whole", () => {
  expect(inLocale("ar", (day) => weekdayName(day, "short"))[0]).toBe("ن");
  expect(inLocale("ar", (day) => weekdayName(day))[0]).toBe("الاثنين");
  expect(inLocale("tr", (day) => weekdayName(day))[6]).toBe("Pazar");
});

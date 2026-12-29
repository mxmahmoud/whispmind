import { currentLocale, intlLocale } from "@whispmind/shared";

/** A weekday's name, 0 = Sunday, in the interface language. The short one fits seven side by side. */
export function weekdayName(day: number, width: "long" | "short" = "long"): string {
  // The short names of Arabic are its long ones: a row of seven has the letter that calendars there use.
  const weekday = width === "short" && currentLocale() === "ar" ? "narrow" : width;
  // 2023-01-01 was a Sunday.
  return new Date(Date.UTC(2023, 0, 1 + day)).toLocaleDateString(intlLocale(), { weekday, timeZone: "UTC" });
}

/** The same above the days of a small calendar: two letters ("Mo"). In Turkish all three, as "Pz" of "Pzt" (Monday) stands for Sunday. */
export function weekdayHead(day: number): string {
  const name = weekdayName(day, "short").replace(".", "");
  const letters = currentLocale() === "tr" ? name : name.slice(0, 2);
  return letters.charAt(0).toLocaleUpperCase(intlLocale()) + letters.slice(1);
}

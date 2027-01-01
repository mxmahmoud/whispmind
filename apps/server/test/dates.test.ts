import { describe, expect, it } from "vitest";
import { parseNaturalDate, parseWrittenDate, parseWrittenPeriod, reminderTime, writtenDateOrder, writtenDates } from "@whispmind/shared";

// Thursday 29 October 2026, 10:30.
const now = new Date(2026, 9, 29, 10, 30);
const p = (text: string, order: "dmy" | "mdy" = "dmy") => parseNaturalDate(text, now, order)?.date ?? null;

describe("dates in plain words", () => {
  it("understands relative days in French and English", () => {
    expect(p("aujourd'hui")).toBe("2026-10-29");
    expect(p("Today")).toBe("2026-10-29");
    expect(p("demain")).toBe("2026-10-30");
    expect(p("tomorrow")).toBe("2026-10-30");
    expect(p("hier")).toBe("2026-10-28");
    expect(p("yesterday")).toBe("2026-10-28");
    expect(p("après-demain")).toBe("2026-10-31");
    expect(p("day after tomorrow")).toBe("2026-10-31");
    expect(p("avant-hier")).toBe("2026-10-27");
  });

  it("understands days of the week", () => {
    expect(p("vendredi")).toBe("2026-10-30");
    expect(p("friday")).toBe("2026-10-30");
    expect(p("jeudi")).toBe("2026-11-05");
    expect(p("thu")).toBe("2026-11-05");
    expect(p("lundi")).toBe("2026-11-02");
    expect(p("next monday")).toBe("2026-11-02");
    expect(p("vendredi prochain")).toBe("2026-11-06");
    expect(p("next friday")).toBe("2026-11-06");
    expect(p("prochain mardi")).toBe("2026-11-03");
    expect(p("semaine prochaine")).toBe("2026-11-02");
    expect(p("next week")).toBe("2026-11-02");
    expect(p("le mois prochain")).toBe("2026-11-01");
    expect(p("ce week-end")).toBe("2026-10-31");
  });

  it("understands spans of time", () => {
    expect(p("dans 3 jours")).toBe("2026-11-01");
    expect(p("in 3 days")).toBe("2026-11-01");
    expect(p("dans une semaine")).toBe("2026-11-05");
    expect(p("in two weeks")).toBe("2026-11-12");
    expect(p("dans 2 heures")).toBe("2026-10-29T12:30");
    expect(p("in 15 min")).toBe("2026-10-29T10:45");
    expect(p("il y a 2 jours")).toBe("2026-10-27");
    expect(p("3 days ago")).toBe("2026-10-26");
    expect(p("dans un mois")).toBe("2026-11-29");
  });

  it("understands written dates", () => {
    expect(p("15 novembre")).toBe("2026-11-15");
    expect(p("1er décembre 2027")).toBe("2027-12-01");
    expect(p("november 15")).toBe("2026-11-15");
    expect(p("Nov 15th, 2026")).toBe("2026-11-15");
    expect(p("15th of november")).toBe("2026-11-15");
    expect(p("le 15")).toBe("2026-11-15");
    expect(p("the 30th")).toBe("2026-10-30");
    expect(p("2026-12-24")).toBe("2026-12-24");
    expect(p("03/11")).toBe("2026-11-03");
    expect(p("03/11", "mdy")).toBe("2027-03-11");
    expect(p("24/12/26")).toBe("2026-12-24");
    // The closest one: early January means next year's.
    expect(p("5 janvier")).toBe("2027-01-05");
    expect(p("31/02/2026")).toBeNull();
  });

  it("understands times", () => {
    expect(p("demain 9h")).toBe("2026-10-30T09:00");
    expect(p("demain à 14h30")).toBe("2026-10-30T14:30");
    expect(p("tomorrow at 2pm")).toBe("2026-10-30T14:00");
    expect(p("friday 9:15am")).toBe("2026-10-30T09:15");
    expect(p("12pm")).toBe("2026-10-29T12:00");
    expect(p("12am")).toBe("2026-10-29T00:00");
    expect(p("à midi")).toBe("2026-10-29T12:00");
    expect(p("ce soir")).toBe("2026-10-29T19:00");
    expect(p("15 novembre à 8h")).toBe("2026-11-15T08:00");
    expect(p("25h")).toBeNull();
  });

  it("understands reminders", () => {
    expect(parseNaturalDate("rappel demain 9h", now)).toEqual({ date: "2026-10-30T09:00", remind: true });
    expect(parseNaturalDate("remind me tomorrow", now)).toEqual({ date: "2026-10-30", remind: true });
    expect(parseNaturalDate("remind", now)).toEqual({ date: "2026-10-29", remind: true });
    expect(parseNaturalDate("demain", now)?.remind).toBe(false);
  });

  it("understands Turkish, with its endings and its verb behind", () => {
    const said: Record<string, string> = {
      bugün: "2026-10-29", "yarın": "2026-10-30", YARIN: "2026-10-30", "dün": "2026-10-28", "öbür gün": "2026-10-31", "evvelsi gün": "2026-10-27",
      "yarın 9'da": "2026-10-30T09:00", "yarın saat 9": "2026-10-30T09:00", "yarın saat 14:30'da": "2026-10-30T14:30", "yarın 14.30'da": "2026-10-30T14:30", "salı 9 buçukta": "2026-11-03T09:30",
      "akşam 8'de": "2026-10-29T20:00", "yarın sabah 9'da": "2026-10-30T09:00", "gece 11'de": "2026-10-29T23:00", "öğleden sonra 3'te": "2026-10-29T15:00",
      "bu akşam": "2026-10-29T19:00", "yarın akşam": "2026-10-30T19:00", "yarın öğlen": "2026-10-30T12:00", "gece yarısı": "2026-10-29T00:00",
      cuma: "2026-10-30", "cuma günü": "2026-10-30", cumaya: "2026-10-30", cumartesi: "2026-10-31", "önümüzdeki cuma": "2026-10-30", "gelecek cuma": "2026-11-06", "haftaya cuma": "2026-11-06",
      "gelecek hafta": "2026-11-02", haftaya: "2026-11-02", "gelecek ay": "2026-11-01", "gelecek yıl": "2027-01-01", "hafta sonu": "2026-10-31",
      "3 gün sonra": "2026-11-01", "bir hafta sonra": "2026-11-05", "on gün sonra": "2026-11-08", "2 hafta önce": "2026-10-15", "2 saat sonra": "2026-10-29T12:00",
      "15 Kasım": "2026-11-15", "15 Kasım'da": "2026-11-15", "15 KASIM 2027'de saat 8'de": "2027-11-15T08:00", "ayın 15'inde": "2026-11-15", "15.11.2026": "2026-11-15",
    };
    expect(Object.fromEntries(Object.keys(said).map((text) => [text, parseNaturalDate(text, new Date(2026, 9, 29, 10, 0))?.date]))).toEqual(said);
    for (const text of ["yarın 9'da hatırlat", "hatırlat: yarın 9'da", "bana yarın 9'da hatırlat"]) expect(parseNaturalDate(text, now), text).toEqual({ date: "2026-10-30T09:00", remind: true });
  });

  it("understands Arabic, with its dual, its months of both kinds and its own digits", () => {
    const said: Record<string, string> = {
      اليوم: "2026-10-29", غدا: "2026-10-30", "غدًا": "2026-10-30", أمس: "2026-10-28", "بعد غد": "2026-10-31", "أول أمس": "2026-10-27", بكرا: "2026-10-30",
      "غدا الساعة 9": "2026-10-30T09:00", "غدًا الساعة ٩": "2026-10-30T09:00", "غدا الساعة 9 مساءً": "2026-10-30T21:00", "غدا الساعة 10:30 ص": "2026-10-30T10:30",
      "الساعة التاسعة والنصف صباحا": "2026-10-29T09:30", "غدا الساعة الثالثة إلا ربعا بعد الظهر": "2026-10-30T14:45", "غدا مساء": "2026-10-30T19:00", الليلة: "2026-10-29T19:00", "منتصف الليل": "2026-10-29T00:00",
      الجمعة: "2026-10-30", "يوم الجمعة": "2026-10-30", "يوم الجمعة القادم": "2026-11-06", "الاثنين القادم": "2026-11-02",
      "الأسبوع القادم": "2026-11-02", "الشهر القادم": "2026-11-01", "السنة القادمة": "2027-01-01", "نهاية الأسبوع": "2026-10-31",
      "بعد 3 أيام": "2026-11-01", "بعد ٣ أيام": "2026-11-01", "بعد ثلاثة أيام": "2026-11-01", "بعد يومين": "2026-10-31", "قبل يومين": "2026-10-27", "بعد أسبوع": "2026-11-05", "بعد أسبوعين": "2026-11-12",
      "بعد ساعة": "2026-10-29T11:00", "بعد نصف ساعة": "2026-10-29T10:30", "بعد ساعتين": "2026-10-29T12:00",
      "15 نوفمبر": "2026-11-15", "15 تشرين الثاني": "2026-11-15", "١٥ نوفمبر ٢٠٢٧": "2027-11-15", "يوم 15 نوفمبر الساعة 8": "2026-11-15T08:00", "يوم 15": "2026-11-15", "١٥/١١/٢٠٢٦": "2026-11-15",
    };
    expect(Object.fromEntries(Object.keys(said).map((text) => [text, parseNaturalDate(text, new Date(2026, 9, 29, 10, 0))?.date]))).toEqual(said);
    for (const text of ["ذكرني غدا الساعة 9", "ذكّرني غدًا الساعة ٩"]) expect(parseNaturalDate(text, now), text).toEqual({ date: "2026-10-30T09:00", remind: true });
  });

  it("takes no other words in Turkish or Arabic for a date", () => {
    for (const text of ["günlük", "saat kulesi", "hatırlatıcılar listesi", "ayakkabı", "قائمة المشتريات", "الساعة", "يوميات", "once"]) expect(p(text), text).toBeNull();
  });

  it("understands German, Spanish and Italian", () => {
    expect(p("heute")).toBe("2026-10-29");
    expect(p("morgen")).toBe("2026-10-30");
    expect(p("mañana")).toBe("2026-10-30");
    expect(p("domani")).toBe("2026-10-30");
    expect(p("übermorgen")).toBe("2026-10-31");
    expect(p("pasado mañana")).toBe("2026-10-31");
    expect(p("ayer")).toBe("2026-10-28");
    expect(p("am Freitag")).toBe("2026-10-30");
    expect(p("viernes")).toBe("2026-10-30");
    expect(p("venerdì")).toBe("2026-10-30");
    expect(p("nächsten Freitag")).toBe("2026-11-06");
    expect(p("el próximo viernes")).toBe("2026-11-06");
    expect(p("venerdì prossimo")).toBe("2026-11-06");
    expect(p("nächste Woche")).toBe("2026-11-02");
    expect(p("la próxima semana")).toBe("2026-11-02");
    expect(p("la settimana prossima")).toBe("2026-11-02");
    expect(p("in 3 Tagen")).toBe("2026-11-01");
    expect(p("vor 2 Tagen")).toBe("2026-10-27");
    expect(p("en 3 días")).toBe("2026-11-01");
    expect(p("dentro de una semana")).toBe("2026-11-05");
    expect(p("hace 2 días")).toBe("2026-10-27");
    expect(p("tra due settimane")).toBe("2026-11-12");
    expect(p("3 giorni fa")).toBe("2026-10-26");
    expect(p("15. November")).toBe("2026-11-15");
    expect(p("15 de noviembre de 2027")).toBe("2027-11-15");
    expect(p("1 dicembre")).toBe("2026-12-01");
    expect(p("15.11.2026")).toBe("2026-11-15");
    expect(p("morgen um 9 Uhr")).toBe("2026-10-30T09:00");
    expect(p("morgen um 14:30")).toBe("2026-10-30T14:30");
    expect(p("mañana a las 9")).toBe("2026-10-30T09:00");
    expect(p("domani alle 15")).toBe("2026-10-30T15:00");
    expect(p("heute Abend")).toBe("2026-10-29T19:00");
    expect(p("stasera")).toBe("2026-10-29T19:00");
    expect(p("a mezzogiorno")).toBe("2026-10-29T12:00");
    expect(parseNaturalDate("erinnere mich morgen", now)).toEqual({ date: "2026-10-30", remind: true });
    expect(parseNaturalDate("recuérdame el viernes", now)).toEqual({ date: "2026-10-30", remind: true });
    expect(parseNaturalDate("ricordami domani alle 9", now)).toEqual({ date: "2026-10-30T09:00", remind: true });
  });

  it("leaves other words alone", () => {
    for (const text of ["", "réunion", "maison", "15", "projet 2026", "mar", "notes de lundi", "Termin", "riunione", "reunión"]) expect(p(text)).toBeNull();
  });

  it("places reminders before the date", () => {
    expect(reminderTime("2026-10-30", 0)).toEqual(new Date(2026, 9, 30, 9, 0));
    expect(reminderTime("2026-10-30", 1440)).toEqual(new Date(2026, 9, 29, 9, 0));
    expect(reminderTime("2026-10-30T14:30", 15)).toEqual(new Date(2026, 9, 30, 14, 15));
  });
});

describe("dates as they stand in the cells of a table", () => {
  const read = (texts: string[]) => texts.map((text) => [text, parseWrittenDate(text)]);
  const all = (texts: string[], date: string | null) => texts.map((text) => [text, date]);

  it("are read as other programs write them, in every language", () => {
    const day = [
      ...["18 October 2018", "October 18, 2018", "Thursday, October 18, 2018", "Thu, 18 Oct 2018", "Oct. 18, 2018", "18-Oct-2018", "18-Oct-18", "the 18th of October 2018", "on Thursday, October 18th, 2018"],
      ...["18. Oktober 2018", "Donnerstag, den 18. Oktober 2018", "Do., 18. Okt. 2018", "am 18. Oktober 2018", "Do 18.10.2018", "18. 10. 2018"],
      ...["jeudi 18 octobre 2018", "le 18 octobre 2018", "18 oct. 2018", "18 de octubre de 2018", "jueves, 18 de octubre de 2018", "18 de octubre del 2018", "18 ottobre 2018", "giovedì 18 ottobre 2018", "gio 18 ott 2018"],
      ...["18 Ekim 2018 Perşembe", "18 Ekim 2018", "18 Eki 2018 Per", "18 أكتوبر 2018", "الخميس، 18 أكتوبر 2018", "18 تشرين الأول 2018", "١٨ أكتوبر ٢٠١٨", "18 أكتوبر 2018 م", "١٨/١٠/٢٠١٨"],
      ...["2018/10/18", "18/10/2018", "18-10-2018", "18.10.2018", "18.10.18", "18/10/18", " 2018-10-18 ", "@October 18, 2018", "2018-10-18 (Thu)", "2018-10-18 and a word"],
    ];
    expect(read(day)).toEqual(all(day, "2018-10-18"));
    expect(read(["1er février 2019", "1º de febrero de 2019", "1 Şubat 2019", "1 Şub 2019"])).toEqual([["1er février 2019", "2019-02-01"], ["1º de febrero de 2019", "2019-02-01"], ["1 Şubat 2019", "2019-02-01"], ["1 Şub 2019", "2019-02-01"]]);
    // The day of the week that is short for a month too.
    expect([parseWrittenDate("mar. 16 octobre 2018"), parseWrittenDate("mar 16 2018"), parseWrittenDate("16 mar 2018")]).toEqual(["2018-10-16", "2018-03-16", "2018-03-16"]);
  });

  it("keep their time, without its seconds and the note on its zone", () => {
    const three = [
      ...["@October 18, 2018 3:00 PM (GMT+2)", "October 18, 2018 3:00 PM (CEST)", "18 Oct 2018 15:00 UTC", "18/10/2018 15:00:30", "10/18/2018, 3:00:00\u202fPM", "18 October 2018 3 p.m.", "2018-10-18 15:00", "2018-10-18 03:00 PM", "2018-10-18T15:00:00"],
      ...["18. Oktober 2018 um 15 Uhr", "18.10.2018, 15.00 Uhr", "18 octobre 2018 à 15h00", "18 ottobre 2018 alle 15", "18 ottobre 2018 ore 15:00", "18 de octubre de 2018 a las 15:00", "18 Ekim 2018 15:00", "18 Ekim 2018 saat 15.00", "18 أكتوبر 2018 الساعة 3:00 مساء", "18 أكتوبر 2018 15:00"],
    ];
    expect(read(three)).toEqual(all(three, "2018-10-18T15:00"));
    // With its zone it is a moment, which it stays.
    for (const moment of ["2018-10-18T09:30:00.000Z", "2018-10-18T09:30+02:00"]) expect(parseWrittenDate(moment)).toBe(moment);
    expect(parseWrittenDate("2018-10-18 09:30:00+02")).toBe("2018-10-18T09:30:00+02:00");
  });

  it("have the month first where it can only be that, or the other dates show it", () => {
    expect([parseWrittenDate("03/15/2026"), parseWrittenDate("03/04/2026"), parseWrittenDate("03/04/2026", "mdy"), parseWrittenDate("15/03/2026", "mdy")]).toEqual(["2026-03-15", "2026-04-03", "2026-03-04", "2026-03-15"]);
    // Nobody writes it first with dots.
    expect([parseWrittenDate("03.15.2026"), parseWrittenDate("03.04.2026", "mdy")]).toEqual([null, "2026-04-03"]);
    expect([["03/15/2026", "04/05/2026"], ["15/03/2026", "04/05/2026"], ["15/03/2026", "03/15/2026"], ["04/05/2026"], ["03.15.2026"], ["04/05/2026 → 04/15/2026"]].map(writtenDateOrder)).toEqual(["mdy", "dmy", "dmy", "dmy", "dmy", "mdy"]);
  });

  it("with a short year are of the century that is nearer", () => {
    const soon = (new Date().getFullYear() + 10) % 100;
    const later = soon + 1;
    expect([parseWrittenDate("31.12.26"), parseWrittenDate("31.12.87"), parseWrittenDate(`31/12/${soon}`), parseWrittenDate(`31/12/${later}`)]).toEqual(["2026-12-31", "1987-12-31", `20${soon}-12-31`, `19${later}-12-31`]);
    // These may begin with the year, or be a version.
    expect([parseWrittenDate("18-10-26"), parseWrittenDate("1.5.26")]).toEqual([null, null]);
  });

  it("are never made up: nothing counted from today, no missing year, no day that doesn't exist", () => {
    const none = ["tomorrow", "demain", "morgen", "yarın", "غدا", "15 novembre", "15 Kasım", "next friday", "in 3 days", "May 2026", "2026", "31 February 2026", "2026-02-30", "2026-02-30 and a word", "13/13/2026", "18 constructor 2018", "constructor 2018", "18 October 2018 25:00", "18 October 2018 and a word", "hello", "", "   ", `18 October 2018${" ".repeat(200)}x`];
    expect(read(none)).toEqual(all(none, null));
  });

  it("can be a period, whose end may be a time alone", () => {
    expect(parseWrittenPeriod("October 23, 2018 → October 25, 2018")).toEqual({ start: "2018-10-23", end: "2018-10-25" });
    expect(parseWrittenPeriod("2018-10-23 -> 2018-10-25")).toEqual({ start: "2018-10-23", end: "2018-10-25" });
    expect(parseWrittenPeriod("October 23, 2018 3:00 PM (GMT+2) → 4:30 PM")).toEqual({ start: "2018-10-23T15:00", end: "2018-10-23T16:30" });
    // What can't be read, or would be over before it began, leaves the start as it is.
    for (const end of ["???", "1:00 PM", "4:00 PM and a word", ""]) expect(parseWrittenPeriod(`October 23, 2018 3:00 PM → ${end}`), end).toEqual({ start: "2018-10-23T15:00", end: null });
    expect(parseWrittenPeriod("2018-10-23 → 4:00 PM")).toEqual({ start: "2018-10-23", end: null });
    for (const text of ["??? → 2018-10-23", "2018-10-23 → 2018-10-24 → 2018-10-25"]) expect(parseWrittenPeriod(text), text).toBeNull();
  });

  it("are days when all of a column are at midnight", () => {
    expect(writtenDates(["2026-01-05 00:00:00", "", "2026-01-06 00:00:00 → 2026-01-07 00:00:00"])).toEqual({ values: [{ start: "2026-01-05", end: null }, null, { start: "2026-01-06", end: "2026-01-07" }], withTime: false });
    expect(writtenDates(["2026-01-05 00:00", "2026-01-06 08:00"])).toEqual({ values: [{ start: "2026-01-05T00:00", end: null }, { start: "2026-01-06T08:00", end: null }], withTime: true });
    expect(writtenDates(["2026-01-05T00:00:00Z"])).toEqual({ values: [{ start: "2026-01-05T00:00:00Z", end: null }], withTime: true });
    expect(writtenDates(["2026-01-05", "no date"])).toEqual({ values: [{ start: "2026-01-05", end: null }, null], withTime: false });
  });

  it("don't take long, whatever the cells hold", () => {
    const began = performance.now();
    const spaces = " ".repeat(20_000);
    for (const text of [`2026-01-05${spaces}x`, `${spaces}→${spaces}x`, "→".repeat(20_000), "1".repeat(20_000), `(${"a".repeat(20_000)}`, `10/${spaces}/2026`]) writtenDates(Array.from({ length: 500 }, () => text));
    expect(performance.now() - began).toBeLessThan(5000);
  });
});

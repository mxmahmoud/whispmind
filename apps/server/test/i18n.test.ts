import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { completion, dateTimeFormat, foldText, intlLocale, localeLabel, LOCALES, matchLocale, timeOptions, tIn, type Catalogue, type Locale, type MessageKey } from "@whispmind/shared";
import { CATALOGUES } from "../../../packages/shared/src/i18n/index.js";
import { en } from "../../../packages/shared/src/i18n/en.js";
import { fr } from "../../../packages/shared/src/i18n/fr.js";
import { BUILTIN_TEXT } from "../src/gallery-builtins-text.js";
import { Client, makeApp } from "./helpers.js";

const ACCOUNT = { name: "Ada", email: "ada@example.com", password: "a-long-password" };

describe("languages", () => {
  it("every message exists in every language, with the same placeholders", () => {
    const placeholders = (m: unknown) =>
      JSON.stringify(m)
        .match(/\{\w+\}/g)
        ?.sort() ?? [];
    // French is kept complete; the other languages may lack texts, but the ones they have keep English's placeholders.
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    for (const [locale, catalogue] of Object.entries(CATALOGUES) as [Locale, Catalogue][]) {
      for (const key of Object.keys(catalogue) as (keyof typeof en)[]) {
        expect([locale, key, Object.hasOwn(en, key)]).toEqual([locale, key, true]);
        const message = catalogue[key]!;
        const other = typeof message === "string" ? message : message.other;
        const reference = en[key];
        expect([locale, key, placeholders(other)]).toEqual([locale, key, placeholders(typeof reference === "string" ? reference : reference.other)]);
      }
    }
  });

  describe("never begins a line of French with a colon, a question mark or a closing quote", () => {
    // Between a word and the mark stands a space that no line breaks at (U+00A0).
    const breaks = (text: string) => / (?=[:;!?»%](?:[\s".,)<]|$))|« /.test(text);
    /** The texts between quotes in a piece of source. */
    const quoted = (source: string) => [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2]!);
    const textsIn = (value: unknown): string[] => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(textsIn) : []);
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r/g, "");

    it("in the interface", () => {
      const texts = Object.entries(fr).flatMap(([key, m]) => (typeof m === "string" ? [m] : Object.values(m)).map((text) => [key, text] as const));
      // The operators of formulas are typed as they stand there.
      expect(texts.filter(([key, text]) => breaks(text) && key !== "formula.operators")).toEqual([]);
    });

    it("in the ready-made templates and the demo page", () => {
      const templates = textsIn(BUILTIN_TEXT.fr);
      // French is the first of the two texts of each L("français", "English"), English has no such space.
      const demo = quoted(read("../src/demo.ts"));
      expect([templates.length > 300, demo.length > 200]).toEqual([true, true]);
      expect([...templates, ...demo].filter(breaks)).toEqual([]);
    });

    it("in the built-in plugins", () => {
      const plugins = new URL("../plugins/", import.meta.url);
      const files = readdirSync(plugins, { recursive: true }).map(String).filter((file) => /\.js(?:on)?$/.test(file));
      const texts = files.flatMap((file) => {
        const source = read(`../plugins/${file.replaceAll("\\", "/")}`);
        // `fr: {` up to the bracket that stands under it, or all of it on one line, also in a manifest ("fr": "…").
        const french = [...source.matchAll(/^( *)fr: \{\n[\s\S]*?^\1\}/gm), ...source.matchAll(/\bfr"?: (?:\{.*|"(?:[^"\\\n]|\\.)*")/g)];
        return french.flatMap(([piece]) => quoted(piece)).map((text) => [file, text] as const);
      });
      expect(texts.length).toBeGreaterThan(700);
      expect(texts.filter(([, text]) => breaks(text))).toEqual([]);
    });
  });

  it("has every text of a routine in every language", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("routine.") || key.startsWith("error.routine"));
    expect(keys.length).toBeGreaterThan(300);
    for (const locale of LOCALES) expect([locale, keys.filter((key) => !Object.hasOwn(CATALOGUES[locale], key))]).toEqual([locale, []]);
  });

  // The interface has one name for the thing. Code, tables and the API keep "automation", so only the texts are read.
  it("says routine wherever a person reads, never automation", () => {
    const oldName: Record<Locale, RegExp> = { en: /automation/i, de: /automation/i, fr: /automatisation/i, es: /automatizaci[oó]n/i, it: /automazion/i, tr: /otomasyon/i, ar: /أتمت/ };
    // Texts that may keep the old word, each with why. Five at most.
    const allowed: Partial<Record<MessageKey, string>> = {
      "routine.nav.search": "the words that find Routines in the command palette: whoever types the old name still arrives",
    };
    expect(Object.keys(allowed).length).toBeLessThanOrEqual(5);
    for (const locale of LOCALES) {
      const found = Object.entries(CATALOGUES[locale]).filter(([, message]) => oldName[locale].test(JSON.stringify(message)));
      expect([locale, found.map(([key]) => key)]).toEqual([locale, Object.keys(allowed)]);
    }
  });

  it("keeps no text of routines or reminders that no code names", () => {
    const root = new URL("../../../", import.meta.url);
    const code = ["apps/server/src/", "apps/web/src/", "packages/shared/src/"]
      .flatMap((folder) =>
        readdirSync(new URL(folder, root), { recursive: true, encoding: "utf8" })
          .map((name) => name.replaceAll("\\", "/"))
          .filter((name) => /\.tsx?$/.test(name) && !name.startsWith("i18n/"))
          .map((name) => readFileSync(new URL(folder + name, root), "utf8")),
      )
      .join("\n");
    // Keys the code puts together while it runs, by the start they share.
    const built = [
      "automation.aiDepth.",
      "automation.aiFieldType.",
      "automation.aiResult.",
      "automation.offset.",
      "automation.offsetCount.",
      "automation.offsetUnit.",
      "automation.skip.",
      "automation.state.",
      "automation.trigger.",
      "automation.weather.is.",
      "error.routine.",
      "routine.line.choice.",
      "routine.list.when.",
      "routine.sentence.on.",
      "routine.sentence.weather.",
      "routine.starter.",
      "routine.when.offset.",
    ];
    const named = (key: string) =>
      [`"${key}"`, `'${key}'`, `\`${key}\``].some((quoted) => code.includes(quoted)) || built.some((start) => key.startsWith(start) && !key.slice(start.length).includes("."));
    expect(Object.keys(en).filter((key) => /^(automation|remind|routine|error\.routine)\./.test(key) && !named(key))).toEqual([]);
  });

  it("speaks German, Spanish and Italian, with their plural forms and numbers", () => {
    expect(tIn("de", "error.fileTooLarge", { max: 25 })).toBe("Datei zu groß (max. 25 MB).");
    expect(tIn("es", "table.count", { count: 1 })).toBe("1 fila");
    expect(tIn("es", "table.count", { count: 1500 })).toBe("1500 filas");
    expect(tIn("de", "table.count", { count: 1500 })).toBe("1.500 Zeilen");
    expect(tIn("it", "table.count", { count: 2 })).toBe("2 righe");
    for (const locale of ["de", "es", "it"] as const) expect(completion(locale)).toBe(100);
    expect(localeLabel("de")).toBe("Deutsch");
  });

  it("speaks Turkish and Arabic, with the plural forms and the numbers of each", () => {
    for (const locale of ["tr", "ar"] as const) expect(completion(locale)).toBe(100);
    expect([localeLabel("tr"), localeLabel("ar")]).toEqual(["Türkçe", "العربية"]);
    // A Turkish noun stays singular behind a number; Arabic has six forms.
    expect([1, 2, 1500].map((count) => tIn("tr", "table.count", { count }))).toEqual(["1 satır", "2 satır", "1.500 satır"]);
    expect(new Set([0, 1, 2, 3, 11, 100].map((count) => tIn("ar", "table.count", { count }))).size).toBe(6);
    expect(matchLocale(["ar-SY", "en"])).toBe("ar");
    expect(matchLocale("tr-TR,tr;q=0.9")).toBe("tr");
  });

  it("writes Arabic with digits from 0 to 9, days of the Gregorian calendar and month names that are read in every country", () => {
    const tag = intlLocale("ar");
    expect(new Intl.NumberFormat(tag).format(1234567.5)).toBe("1,234,567.5");
    const { calendar, numberingSystem } = new Intl.DateTimeFormat(tag).resolvedOptions();
    expect([calendar, numberingSystem]).toEqual(["gregory", "latn"]);
    expect(new Intl.DateTimeFormat(tag, { dateStyle: "long" }).format(new Date(2026, 0, 16))).toBe("16 يناير 2026");
    expect(new Intl.DateTimeFormat(intlLocale("tr"), { dateStyle: "full" }).format(new Date(2026, 0, 16))).toBe("16 Ocak 2026 Cuma");
  });

  it("compares texts without what people leave out when they type: accents, the Turkish dot, the hamza and vowel signs of Arabic", () => {
    for (const same of [["IŞIK", "ışık", "isik", "Işık"], ["İstanbul", "istanbul", "ISTANBUL"], ["أحمد", "احمد", "أَحْمَد"], ["مدرسة", "مدرسه"], ["مستشفى", "مستشفي"], ["آذار", "اذار"], ["٢٠٢٧", "۲۰۲۷", "2027"], ["Crème brûlée", "creme brulee"]])
      expect(new Set(same.map(foldText)).size, same.join()).toBe(1);
    expect(foldText("كتاب")).not.toBe(foldText("كاتب"));
  });

  it("shows English for a text a language doesn't have yet", () => {
    const catalogue = CATALOGUES.it as Record<string, unknown>;
    const saved = catalogue["table.count"];
    delete catalogue["table.count"];
    try {
      // English text and English plural rules, numbers in the reader's format.
      expect(tIn("it", "table.count", { count: 1 })).toBe("1 row");
      expect(tIn("it", "table.count", { count: 15000 })).toBe("15.000 rows");
    } finally {
      catalogue["table.count"] = saved;
    }
  });

  it("does not format missing runtime keys or inherited object properties", () => {
    for (const locale of Object.keys(CATALOGUES) as Locale[]) {
      for (const key of ["notion.phase.future", "notion.note.future", "constructor", "__proto__"]) {
        expect(tIn(locale, key as MessageKey)).toBe(key);
      }
    }
  });

  it("chooses the plural form each language needs, falling back to “other”", () => {
    const catalogue = CATALOGUES.de as Record<string, unknown>;
    const saved = catalogue["table.count"];
    // As a Polish or Russian catalogue would write it: Intl picks the form, "other" covers the rest.
    catalogue["table.count"] = { one: "eine {count}", other: "viele {count}" };
    try {
      expect(tIn("de", "table.count", { count: 1 })).toBe("eine 1");
      expect(tIn("de", "table.count", { count: 0 })).toBe("viele 0");
    } finally {
      catalogue["table.count"] = saved;
    }
  });

  it("calls the choices of a column by the word of its menu, in a cell, in steps and in messages", () => {
    // The other words there are for them.
    const others: Record<Locale, RegExp> = { en: /\boptions?\b/i, de: /Auswahl(möglichkeit|wert)|\bAuswahl\b/i, fr: /\boptions?\b/i, es: /\belecci/i, it: /\bscelt[ae]\b/i, tr: /(?<!\p{L})(?:opsiyon|seçim)/iu, ar: /اختيار/ };
    const keys: MessageKey[] = [
      "property.options", "option.none", "option.search", "option.searchMany", "option.searchOne", "option.add", "option.name", "option.delete", "automation.optionGone",
      "button.hint.select", "button.hint.multiSelect", "button.options", "button.optionsPlaceholder", "routine.find.newColumn", "error.optionGone", "error.unknownOption",
      "error.aiProposalOutdated", "error.rollupFilterOption", "error.rollupFilterOptionAmbiguous", "routine.sentence.rowsEach",
    ];
    for (const locale of LOCALES) for (const key of keys) expect([locale, key, others[locale].exec(tIn(locale, key, { count: 2 }))?.[0]]).toEqual([locale, key, undefined]);
  });

  it("matches the browser's language and fills placeholders", () => {
    expect(matchLocale("fr-CH,fr;q=0.9,en;q=0.8")).toBe("fr");
    expect(matchLocale(["de-DE", "en-GB"])).toBe("de");
    expect(matchLocale("es-MX,es;q=0.9")).toBe("es");
    expect(matchLocale(["pt-BR", "it-IT"])).toBe("it");
    expect(matchLocale("pt")).toBe("en");
    expect(tIn("en", "error.fileTooLarge", { max: 25 })).toBe("File too large (max 25 MB).");
    expect(tIn("fr", "error.fileTooLarge", { max: 25 })).toBe("Fichier trop volumineux (25 Mo maximum).");
  });

  it("writes the hour in two digits, but on a 12-hour clock", () => {
    const morning = new Date(2027, 3, 4, 8, 58);
    const written = LOCALES.map((locale) => [locale, dateTimeFormat(timeOptions(intlLocale(locale)), intlLocale(locale)).format(morning).replace(/\u202f/g, " ")]);
    expect(Object.fromEntries(written)).toEqual({ en: "8:58 AM", de: "08:58", fr: "08:58", es: "08:58", it: "08:58", tr: "08:58", ar: "8:58 ص" });
  });

  it("an account takes the browser's language unless one is chosen, and can change it", async () => {
    const app = await makeApp();
    const c = new Client(app);
    const setup = await c.post("/api/setup", ACCOUNT, { "accept-language": "fr-FR,fr;q=0.9" });
    expect(setup.json().user.locale).toBe("fr");

    // Messages and default names follow the user's language, whatever the browser says.
    const ws = await c.personalWorkspace();
    const db = await c.request("POST", "/api/databases", { workspaceId: ws, parentId: null, title: "T" }, { "accept-language": "en" });
    expect(db.json().database.properties.map((p: { name: string }) => p.name)).toEqual(["Nom", "Étiquettes"]);
    expect((await c.patch("/api/auth/me", { email: "x@example.com" })).json().message).toBe(tIn("fr", "error.badCurrentPassword"));

    expect((await c.patch("/api/auth/me", { locale: "en" })).json().user.locale).toBe("en");
    expect((await c.patch("/api/auth/me", { email: "x@example.com" })).json().message).toBe("Wrong current password.");
    expect((await c.patch("/api/auth/me", { locale: "pt" })).statusCode).toBe(400);
    expect((await c.patch("/api/auth/me", { locale: "de" })).json().user.locale).toBe("de");
    expect((await c.patch("/api/auth/me", { email: "x@example.com" })).json().message).toBe(tIn("de", "error.badCurrentPassword"));
    await c.patch("/api/auth/me", { locale: "en" });

    // Visitors get the browser's language.
    const visitor = new Client(app);
    expect((await visitor.request("GET", "/api/auth/me", undefined, { "accept-language": "fr" })).json().message).toBe(tIn("fr", "error.unauthorized"));
    expect((await visitor.request("GET", "/api/auth/me", undefined, { "accept-language": "pt" })).json().message).toBe("Please sign in.");
    expect((await visitor.request("GET", "/api/auth/me", undefined, { "accept-language": "es" })).json().message).toBe(tIn("es", "error.unauthorized"));
  });
});

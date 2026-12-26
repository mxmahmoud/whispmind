import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { completion, dateTimeFormat, intlLocale, localeLabel, LOCALES, matchLocale, timeOptions, tIn, type Catalogue, type Locale, type MessageKey } from "@whispmind/shared";
import { CATALOGUES } from "../../../packages/shared/src/i18n/index.js";
import { en } from "../../../packages/shared/src/i18n/en.js";
import { fr } from "../../../packages/shared/src/i18n/fr.js";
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

  it("has every text of a routine in all five languages", () => {
    const keys = Object.keys(en).filter((key) => key.startsWith("routine.") || key.startsWith("error.routine"));
    expect(keys.length).toBeGreaterThan(300);
    for (const locale of LOCALES) expect([locale, keys.filter((key) => !Object.hasOwn(CATALOGUES[locale], key))]).toEqual([locale, []]);
  });

  // The interface has one name for the thing. Code, tables and the API keep "automation", so only the texts are read.
  it("says routine wherever a person reads, never automation", () => {
    const oldName: Record<Locale, RegExp> = { en: /automation/i, de: /automation/i, fr: /automatisation/i, es: /automatizaci[oó]n/i, it: /automazion/i };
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
    const others: Record<Locale, RegExp> = { en: /\boptions?\b/i, de: /\bOption(s|en)?\b|Auswahlwert|\bAuswahl\b/i, fr: /\boptions?\b/i, es: /\belecci/i, it: /\bscelt[ae]\b/i };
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
    expect(tIn("fr", "error.fileTooLarge", { max: 25 })).toBe("Fichier trop volumineux (max 25 Mo).");
  });

  it("writes the hour in two digits, but on a 12-hour clock", () => {
    const morning = new Date(2027, 3, 4, 8, 58);
    const written = LOCALES.map((locale) => [locale, dateTimeFormat(timeOptions(intlLocale(locale)), intlLocale(locale)).format(morning).replace(/\u202f/g, " ")]);
    expect(Object.fromEntries(written)).toEqual({ en: "8:58 AM", de: "08:58", fr: "08:58", es: "08:58", it: "08:58" });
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
    expect((await c.patch("/api/auth/me", { email: "x@example.com" })).json().message).toBe("Mot de passe actuel incorrect.");

    expect((await c.patch("/api/auth/me", { locale: "en" })).json().user.locale).toBe("en");
    expect((await c.patch("/api/auth/me", { email: "x@example.com" })).json().message).toBe("Wrong current password.");
    expect((await c.patch("/api/auth/me", { locale: "pt" })).statusCode).toBe(400);
    expect((await c.patch("/api/auth/me", { locale: "de" })).json().user.locale).toBe("de");
    expect((await c.patch("/api/auth/me", { email: "x@example.com" })).json().message).toBe("Aktuelles Passwort falsch.");
    await c.patch("/api/auth/me", { locale: "en" });

    // Visitors get the browser's language.
    const visitor = new Client(app);
    expect((await visitor.request("GET", "/api/auth/me", undefined, { "accept-language": "fr" })).json().message).toBe("Connexion requise.");
    expect((await visitor.request("GET", "/api/auth/me", undefined, { "accept-language": "pt" })).json().message).toBe("Please sign in.");
    expect((await visitor.request("GET", "/api/auth/me", undefined, { "accept-language": "es" })).json().message).toBe("Inicia sesión.");
  });
});

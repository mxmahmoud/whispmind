import { afterEach, describe, expect, it } from "vitest";
import {
  AUTOMATION_SKIP_REASONS,
  LOCALES,
  NO_AI_SOURCES,
  setLocaleResolver,
  type AutomationCondition,
  type AutomationRunOutcome,
  type AutomationTrigger,
  type ButtonStep,
  type DatabaseProperty,
  type NotifyStep,
  type RoutineRefs,
  type RoutineSummary,
} from "@whispmind/shared";
import { browserTimeZone } from "../src/database/automationForm";
import { bodyOf, newForm, stepsOf, withKind, type RoutineForm } from "../src/routines/form";
import type { Offers } from "../src/routines/offers";
import { closedLine, listLine, outcomeText, reducedSentence, sentence, sentenceParts, stepLine } from "../src/routines/summary";

// The words of a routine: the sentence, the closed rows, the list's second line, the runs and the folded steps.

afterEach(() => setLocaleResolver(() => "en"));

const ALEX = { id: "u1", role: "member" as const };
const ALL: Offers = { ai: true, web: true, weather: true };
const NOW = new Date(2026, 11, 22, 10, 0);
const runner = { kind: "runner" } as const;
const people = (...userIds: string[]) => ({ kind: "users" as const, userIds });

/** The names of one language's fixtures: a database of ideas, one of appointments, one of tasks and a page. */
const refs = (de: boolean): RoutineRefs => ({
  pages: {
    ideas: { title: de ? "Ideen" : "Ideas", icon: null, kind: "database" },
    appointments: { title: de ? "Termine" : "Appointments", icon: null, kind: "database" },
    tasks: { title: de ? "Aufgaben" : "Tasks", icon: null, kind: "database" },
    summary: { title: de ? "Wochenübersicht" : "Weekly summary", icon: null, kind: "page" },
  },
  views: {},
  people: {},
});
const columns = (de: boolean): DatabaseProperty[] => [
  { id: "p_date", name: de ? "Datum" : "Date", type: "date", config: {}, position: 0 },
  { id: "p_status", name: "Status", type: "select", config: { options: [{ id: "o_done", name: de ? "Erledigt" : "Done", color: "green" }] }, position: 1 },
];

const schedule = (over: Partial<Extract<AutomationTrigger, { type: "schedule" }>>): AutomationTrigger => ({
  type: "schedule",
  frequency: "weekly",
  interval: 1,
  weekdays: [4],
  monthDay: 1,
  time: "08:00",
  timeZone: browserTimeZone(),
  startDate: "2026-01-01",
  endDate: null,
  ...over,
});

const base = () => newForm(ALEX, ALL, { now: NOW });
const task = (over: Partial<RoutineForm["task"]>, form: Partial<RoutineForm> = {}): RoutineForm => {
  const b = base();
  return { ...b, ...form, task: { ...b.task, instructions: "Do the thing for me.", ...over } };
};
const message = (to: NotifyStep["to"], form: Partial<RoutineForm> = {}, over: Partial<NotifyStep> = {}): RoutineForm => ({
  ...withKind(base(), "message"),
  message: { type: "notify", to, title: "Look at this", ...over },
  ...form,
});

const rain: AutomationCondition = { type: "weather", place: { name: "Lyon", latitude: 45.76, longitude: 4.83 }, day: 1, is: "rain" };

/** The six examples of section 1.5: the form, the columns, and both sentences word for word. */
const EXAMPLES: [string, (de: boolean) => RoutineForm, string, string][] = [
  [
    "a search of the web",
    () =>
      task(
        { sources: { ...NO_AI_SOURCES, web: true }, result: { to: "rows", databaseId: "ideas", max: 5, values: {} }, told: { type: "notify", to: [runner], title: "", body: "{{result}}" } },
        { when: schedule({}) },
      ),
    "Every Thursday at 08:00: searches the web and adds up to 5 rows to Ideas. Tells you.",
    "Jeden Donnerstag um 08:00: sucht im Web und fügt bis zu 5 Zeilen zu „Ideen“ hinzu. Benachrichtigt dich.",
  ],
  [
    "a reminder before a date",
    () => message([runner], { databaseId: "appointments", when: { type: "date_reached", propertyId: "p_date", offset: { n: 2, unit: "days" } } }),
    "2 days before Date in Appointments: sends you a message.",
    "2 Tage vor „Datum“ in „Termine“: sendet dir eine Nachricht.",
  ],
  [
    "a warning about rain",
    () => message([runner, people("u2")], { when: schedule({ frequency: "daily", time: "07:00" }), conditions: [rain] }),
    "Every day at 07:00, if rain is forecast for tomorrow: sends you and 1 person a message.",
    "Jeden Tag um 07:00, wenn für morgen Regen vorhergesagt ist: sendet dir und 1 Person eine Nachricht.",
  ],
  [
    "a weekly summary that asks first",
    () =>
      task(
        {
          sources: { ...NO_AI_SOURCES, databases: [{ id: "tasks", viewId: null }] },
          result: { to: "append", pageId: "summary" },
          told: { type: "notify", to: [runner], title: "", body: "{{result}}" },
        },
        { when: schedule({ weekdays: [1], time: "07:30" }), access: { edit: "owner", ask: true } },
      ),
    "Every Monday at 07:30: reads 1 database and writes at the end of Weekly summary. Asks you first.",
    "Jeden Montag um 07:30: liest 1 Datenbank und schreibt ans Ende von „Wochenübersicht“. Fragt dich vorher.",
  ],
  [
    "fixed steps",
    () => ({
      ...base(),
      kind: "steps",
      databaseId: "tasks",
      when: { type: "row_added" },
      steps: [
        { type: "update_row", values: {} },
        { type: "update_row", values: {} },
        { type: "notify", to: [runner], title: "" },
      ],
    }),
    "When a row is added to Tasks: runs 3 steps.",
    "Wenn in „Aufgaben“ eine Zeile hinzugefügt wird: führt 3 Schritte aus.",
  ],
  [
    "a message every two weeks",
    () => message([runner, people("u2", "u3")], { when: schedule({ interval: 2, weekdays: [5], time: "16:00" }) }),
    "Every 2 weeks on Friday at 16:00: sends you and 2 people a message.",
    "Alle 2 Wochen am Freitag um 16:00: sendet dir und 2 Personen eine Nachricht.",
  ],
];

const say = (form: RoutineForm, de = false) => sentence(form, refs(de), { properties: columns(de), now: NOW });

describe("the sentence", () => {
  it.each(EXAMPLES)("says %s as the plan does, in English and German", (_name, form, en, german) => {
    expect(say(form(false))).toBe(en);
    setLocaleResolver(() => "de");
    expect(say(form(true), true)).toBe(german);
  });

  it("has a shorter form without what the rows say again: what is read, and you where it asks you first", () => {
    const who = { kind: "people" as const, propertyId: "p_who", fallback: "none" as const };
    const long = (to: NotifyStep["to"], ask = true) =>
      task(
        {
          sources: { ...NO_AI_SOURCES, web: true, row: true, pages: [{ id: "a", subpages: false }] },
          result: { to: "rows", databaseId: "ideas", max: 5, values: {} },
          told: { type: "notify", to, title: "", body: "{{result}}" },
        },
        { databaseId: "appointments", when: { type: "row_added" }, access: { edit: "owner", ask } },
      );
    const short = (form: RoutineForm, over: object = {}) =>
      sentence(form, refs(false), { properties: [...columns(false), { id: "p_who", name: "Who", type: "person", config: {}, position: 2 }], now: NOW, short: true, ...over });
    expect(short(long([runner, who]), { short: false })).toBe(
      "When a row is added to Appointments: reads 1 page and the row, searches the web, and adds up to 5 rows to Ideas. Asks you first. Tells you and the people in Who.",
    );
    expect(short(long([runner, who]))).toBe("When a row is added to Appointments: adds up to 5 rows to Ideas. Asks you first. Tells the people in Who.");
    expect(short(long([runner, who], false))).toBe("When a row is added to Appointments: adds up to 5 rows to Ideas. Tells you and the people in Who.");
    // Nothing is left out of a sentence that says no more than its rows need it to.
    for (const [, form] of EXAMPLES.slice(1, 3)) expect(sentence(form(false), refs(false), { now: NOW, short: true })).toBe(sentence(form(false), refs(false), { now: NOW }));
    setLocaleResolver(() => "fr");
    expect(short(long([runner, who]))).toBe("Quand une ligne est ajoutée à «\u00a0Appointments\u00a0»\u00a0: ajoute jusqu'à 5 lignes à «\u00a0Ideas\u00a0». Vous demande d'abord votre accord. Prévient chaque personne dans «\u00a0Who\u00a0».");
    expect(short(long([runner, who], false))).toContain("Envoie une notification à vous et chaque personne dans «\u00a0Who\u00a0».");
  });

  it("leaves no placeholder in any language", () => {
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      for (const [name, form] of EXAMPLES) expect([locale, name, say(form(false))]).not.toEqual([locale, name, expect.stringMatching(/\{\w+\}/)]);
    }
  });

  it("says that nothing comes when there is nothing to report, wherever the text goes", () => {
    const results: [RoutineForm["task"]["result"], string][] = [
      [{ to: "message", mayBeEmpty: true }, "writes a message if there is something to report"],
      [{ to: "append", pageId: "summary", mayBeEmpty: true }, "writes at the end of Weekly summary if there is something to report"],
      [{ to: "page", parentId: "summary", title: "", mayBeEmpty: true }, "adds a new page under Weekly summary if there is something to report"],
    ];
    const form = (result: RoutineForm["task"]["result"]) => task({ result }, { when: schedule({}) });
    for (const [result, text] of results) expect(say(form(result))).toBe(`Every Thursday at 08:00: ${text}. Tells you.`);
    const row = (result: RoutineForm["task"]["result"], short: boolean) => closedLine("result", form(result), refs(false), { now: NOW, short });
    expect(row(results[0]![0], false)).toBe("Only a message if there is something to report. Changes nothing.");
    expect(row(results[1]![0], false)).toBe("At the end of Weekly summary if there is something to report. Changes nothing else.");
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      for (const [result] of results) expect([locale, row(result, true).length <= 80, /[{}]|undefined/.test(say(form(result)))]).toEqual([locale, true, false]);
    }
  });

  const finds = (each = true) =>
    task(
      {
        sources: { ...NO_AI_SOURCES, web: true },
        result: { to: "rows", databaseId: "ideas", max: 5, values: {}, ...(each ? { each: { propertyId: "p_status" } } : {}), rate: { propertyId: "p_rating" } },
      },
      { when: schedule({}) },
    );
  const target = (de = false): DatabaseProperty[] => [...columns(de), { id: "p_rating", name: "Rating", type: "number", config: {}, position: 2 }];

  it("says how many of each choice, and that they are rated", () => {
    const say = (form: RoutineForm, de = false) => sentence(form, refs(de), { target: target(de), now: NOW });
    expect(say(finds())).toBe("Every Thursday at 08:00: searches the web, adds up to 5 rows for each choice in Status to Ideas, and rates the entries. Tells you.");
    expect(say(finds(false))).toContain("adds up to 5 rows to Ideas, and rates the entries");
    setLocaleResolver(() => "de");
    expect(say(finds(), true)).toBe(
      "Jeden Donnerstag um 08:00: sucht im Web, fügt für jede Option in „Status“ bis zu 5 Zeilen zu „Ideen“ hinzu und bewertet die Einträge. Benachrichtigt dich.",
    );
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const text = say(finds());
      expect([locale, /[{}]|undefined|p_/.test(text)]).toEqual([locale, false]);
      // Until its columns are read, the column has no name.
      expect(sentence(finds(), refs(false), { now: NOW })).not.toMatch(/[{}]|undefined|p_/);
      for (const short of [true, false]) expect(closedLine("result", finds(), refs(false), { now: NOW, target: target(), short })).not.toMatch(/[{}]|undefined|p_/);
      expect(closedLine("result", finds(), refs(false), { now: NOW, target: target(), short: true }).length).toBeLessThanOrEqual(80);
    }
  });

  it("says that each entry is rated once, and which rows are kept", () => {
    const said = (result: Partial<Extract<RoutineForm["task"]["result"], { to: "rows" }>>) => {
      const form = finds(false);
      return { ...form, task: { ...form.task, result: { to: "rows" as const, databaseId: "ideas", max: 5, values: {}, ...result } } };
    };
    const once = said({ rate: { propertyId: "p_rating", onlyNew: true } });
    expect(sentence(once, refs(false), { target: target(), now: NOW })).toContain("adds up to 5 rows to Ideas, and rates each entry once");
    const more = (form: RoutineForm) => closedLine("more", form, refs(false), { now: NOW });
    expect(more(said({ within: 28, oneStory: true }))).toBe("Only the next 28 days · the same story only once");
    expect(more(said({ within: 1 }))).toBe("Only the next day");
    // The same of an AI step among fixed steps; and nothing of a story where it has no effect.
    expect(more({ ...said({}), kind: "steps", steps: stepsOf(said({ within: 7 })) })).toBe("Only the next 7 days");
    expect(more(said({ oneStory: true, rate: { propertyId: "p_rating" } }))).toBe("Standard settings");
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      for (const within of [1, 28]) expect(more(said({ within, oneStory: true }))).not.toMatch(/[{}]|undefined/);
    }
  });

  it("says several times and several kinds in one sentence", () => {
    const form = { ...finds(), when: schedule({ frequency: "daily", alsoAt: [{ time: "12:00" }, { time: "15:00" }] }) };
    const said = LOCALES.map((locale) => (setLocaleResolver(() => locale), [locale, sentence(form, refs(false), { target: target(), now: NOW }).replaceAll("\u00a0", " ")]));
    expect(Object.fromEntries(said)).toEqual({
      en: "Every day at 08:00, 12:00 and 15:00: searches the web, adds up to 5 rows for each choice in Status to Ideas, and rates the entries. Tells you.",
      de: "Jeden Tag um 08:00, 12:00 und 15:00: sucht im Web, fügt für jede Option in „Status“ bis zu 5 Zeilen zu „Ideas“ hinzu und bewertet die Einträge. Benachrichtigt dich.",
      fr: "Tous les jours à 08:00, 12:00 et 15:00 : cherche sur le web, ajoute jusqu'à 5 lignes par choix de « Status » à « Ideas » et note les lignes. Vous prévient.",
      es: "Cada día a las 08:00, 12:00 y 15:00: busca en la web, añade hasta 5 filas por cada opción de «Status» a «Ideas» y valora las entradas. Te avisa.",
      tr: "Her gün, saat 08:00, 12:00 ve 15:00: webde arama yapar, “Status” içindeki her seçenek için “Ideas” içine en fazla 5 satır ekler ve kayıtları puanlar. Size haber verir.",
      ar: "كل يوم الساعة 08:00 و12:00 و15:00: يبحث في الويب ويضيف حتى 5 صفوف لكل خيار في «Status» إلى «Ideas» ويقيّم العناصر. يُبلغك.",
      it: "Ogni giorno alle 08:00, 12:00 e 15:00: cerca sul web, aggiunge fino a 5 righe per ogni opzione di «Status» a «Ideas» e valuta le voci. Ti avvisa.",
    });
  });

  it("counts a column for the kinds or the rating that is gone", () => {
    const left = (columns: DatabaseProperty[]) => closedLine("result", finds(), refs(false), { target: columns, now: NOW });
    expect(left(target())).toBe("New rows in Ideas, at most 5 for each choice in Status. Changes nothing else.");
    expect(left(target().filter((c) => c.id !== "p_status"))).toBe("Choose a column for the kinds");
    expect(left(target().map((c) => (c.id === "p_status" ? { ...c, config: { options: [] } } : c)))).toBe("Choose a column for the kinds");
    expect(left(columns(false))).toBe("Choose a column for the rating");
    const form = finds();
    (form.task.result as { rate: object }).rate = { propertyId: "p_rating", viewId: "v" };
    expect(closedLine("result", form, refs(false), { target: target(), targetViews: [], now: NOW })).toBe("Choose which entries to rate again");
    expect(sentenceParts(form, refs(false), { target: target(), targetViews: [], now: NOW }).left).toBe("1 thing left");
  });

  it("leaves a missing part out and counts what is left", () => {
    const blank = { ...base(), when: schedule({ weekdays: [1] }) };
    expect(sentence(blank, refs(false), { now: NOW })).toBe("Every Monday at 08:00: … Tells you. 1 thing left");
    expect(sentenceParts(blank, refs(false), { now: NOW })).toEqual({ text: "Every Monday at 08:00: … Tells you.", left: "1 thing left" });
    const rows = task({ instructions: "", result: { to: "rows", databaseId: "", max: 5, values: {} } }, { when: schedule({ weekdays: [1] }) });
    expect(say(rows)).toBe("Every Monday at 08:00: … Tells you. 2 things left");
    setLocaleResolver(() => "de");
    expect(say(rows, true)).toBe("Jeden Montag um 08:00: … Benachrichtigt dich. Noch 2 Angaben");
  });

  it("names a page without a ref as one that can't be opened, never by its id", () => {
    const lost = task({ sources: NO_AI_SOURCES, result: { to: "append", pageId: "3f9c-secret" }, told: null }, { when: schedule({}) });
    expect(say(lost)).toBe("Every Thursday at 08:00: writes at the end of a page you can't open.");
    setLocaleResolver(() => "de");
    expect(say(lost, true)).toBe("Jeden Donnerstag um 08:00: schreibt ans Ende von einer Seite, die du nicht öffnen kannst.");
  });

  it("never shows the weather place, the instruction, an address or an id", () => {
    const rainy = message([runner], { when: schedule({ frequency: "daily" }), conditions: [rain] });
    const hook: RoutineForm = { ...base(), kind: "steps", steps: [{ type: "webhook", url: "https://example.org/secret" }], conditions: [rain] };
    for (const form of [rainy, task({}), hook]) {
      const texts = [say(form), ...(["when", "what", "read", "result", "told", "more"] as const).map((s) => closedLine(s, form, refs(false), { now: NOW }))];
      for (const text of texts) {
        expect(text).not.toContain("Lyon");
        expect(text).not.toContain("example.org");
        expect(text).not.toContain("Do the thing");
        expect(text).not.toContain("u1");
      }
    }
  });

  it("is only the kind and the owner in the reduced view", () => {
    const form = task({ sources: { ...NO_AI_SOURCES, web: true } });
    expect(sentence(form, refs(false), { reduced: true, ownerName: "Sam" })).toBe("At set times · runs as Sam");
    expect(reducedSentence("row_removed", null)).toBe("When something changes in a database · runs as someone else");
    setLocaleResolver(() => "de");
    expect(reducedSentence("date_reached", "Sam")).toBe("Vor oder an einem Datum · läuft als Sam");
  });

  it("says when a message or a notice is quiet", () => {
    expect(say(task({ told: { type: "notify", to: [runner], title: "", quiet: true } }, { when: schedule({}) }))).toBe(
      "Every Thursday at 08:00: writes a message. Tells you quietly.",
    );
    const quiet = message([runner, people("u2")], { when: schedule({}) }, { quiet: true });
    expect(say(quiet)).toBe("Every Thursday at 08:00: quietly sends you and 1 person a message.");
    setLocaleResolver(() => "de");
    expect(say(task({ told: { type: "notify", to: [runner], title: "", quiet: true } }, { when: schedule({}) }), true)).toBe(
      "Jeden Donnerstag um 08:00: schreibt eine Nachricht. Benachrichtigt dich nur in der App.",
    );
  });

  it("says that it asks first whenever that is what gets saved", () => {
    const everything = { ...NO_AI_SOURCES, workspace: true };
    const rows: RoutineForm["task"]["result"] = { to: "rows", databaseId: "ideas", max: 5, values: {} };
    // Stored before "Ask me first" existed, or with it turned off before the result had a place.
    const off = { edit: "owner" as const, ask: false };
    const forms: [RoutineForm, boolean][] = [
      [task({ sources: everything, result: rows }, { when: schedule({}), access: off }), true],
      [task({ sources: everything }, { when: schedule({}), access: off }), false],
      [{ ...base(), kind: "steps", access: off, steps: [{ type: "ai", instructions: "x", sources: everything, depth: "quick", output: { kind: "text" } }, { type: "append_page", pageId: "summary", content: "{{ai.text}}" }] }, true],
      [{ ...base(), kind: "steps", access: { edit: "owner", ask: true }, steps: [{ type: "notify", to: [runner], title: "x" }] }, false],
      [task({ sources: everything, result: rows }, { databaseId: "tasks", when: { type: "row_removed" }, access: off }), false],
    ];
    for (const [form, asks] of forms) {
      expect(bodyOf(form).access?.ask).toBe(asks);
      expect(say(form).includes("Asks you first.")).toBe(asks);
    }
    setLocaleResolver(() => "de");
    expect(say(forms[0]![0], true)).toBe("Jeden Donnerstag um 08:00: liest alles, was du lesen kannst und fügt bis zu 5 Zeilen zu „Ideen“ hinzu. Fragt dich vorher.");
  });

  it("names a column's people in the form each sentence needs", () => {
    const form = message([{ kind: "people", propertyId: "p_status", fallback: "none" }], { databaseId: "tasks", when: { type: "row_added" } });
    setLocaleResolver(() => "de");
    expect(say(form, true)).toBe("Wenn in „Aufgaben“ eine Zeile hinzugefügt wird: sendet den Personen in „Status“ eine Nachricht.");
  });

  it("says which changes of a row count", () => {
    const changed = (when: AutomationTrigger) => say(message([runner], { databaseId: "tasks", when }));
    expect(changed({ type: "property_changed", propertyId: "p_status", to: "o_done" })).toBe("When Status in Tasks becomes Done: sends you a message.");
    expect(changed({ type: "row_changed", propertyIds: [] })).toBe("When a row changes in Tasks: sends you a message.");
    expect(changed({ type: "row_changed", propertyIds: ["p_status", "p_date"], from: ["form"] })).toBe("When Status or Date changes in Tasks (Forms only): sends you a message.");
    expect(changed({ type: "row_removed" })).toBe("When a row is removed from Tasks: sends you a message.");
  });
});

describe("the closed rows", () => {
  const line = (section: Parameters<typeof closedLine>[0], form: RoutineForm, de = false) =>
    closedLine(section, form, refs(de), { properties: columns(de), now: NOW });

  it("read as section 1.4 gives them", () => {
    const form = task(
      {
        sources: { ...NO_AI_SOURCES, web: true, pages: [{ id: "a", subpages: false }, { id: "b", subpages: true }], databases: [{ id: "tasks", viewId: null }] },
        result: { to: "rows", databaseId: "ideas", max: 5, values: {} },
      },
      { when: schedule({}), databaseId: "tasks" },
    );
    expect(line("when", form)).toBe("Every Thursday at 08:00");
    expect(line("what", form)).toBe("A task in words");
    expect(line("read", form)).toBe("Only: 2 pages, 1 database, the web");
    expect(line("result", form)).toBe("New rows in Ideas, at most 5. Changes nothing else.");
    expect(line("told", form)).toBe("Only you");
    expect(line("permissions", form)).toBe("Only you change it");
    expect(line("permissions", { ...form, access: { edit: "editors", ask: false } })).toBe("Everyone who can edit this database changes it");
    expect(line("more", form)).toBe("Standard settings");
    setLocaleResolver(() => "de");
    expect(line("read", form, true)).toBe("Nur: 2 Seiten, 1 Datenbank, das Web");
    expect(line("result", form, true)).toBe("Neue Zeilen in „Ideen“, höchstens 5. Ändert sonst nichts.");
    expect(line("told", form, true)).toBe("Nur du");
    expect(line("more", form, true)).toBe("Standardeinstellungen");
  });

  it("say what is missing in its place", () => {
    const form = task({ instructions: "", result: { to: "rows", databaseId: "", max: 5, values: {} } });
    expect(line("what", form)).toBe("Write what it should do");
    expect(line("result", form)).toBe("Choose a database");
    setLocaleResolver(() => "de");
    expect(line("what", form, true)).toBe("Aufgabe beschreiben");
    expect(line("result", form, true)).toBe("Datenbank wählen");
  });

  it("say that nothing is read, or everything", () => {
    expect(line("read", task({}))).toBe("Nothing yet");
    expect(line("read", task({ sources: { ...NO_AI_SOURCES, workspace: true, web: true } }))).toBe("Everything you can read, the web");
    expect(line("result", task({}))).toBe("Only a message. Changes nothing.");
  });

  it("say only what is set on a phone, in every language", () => {
    const short = (section: Parameters<typeof closedLine>[0], form: RoutineForm) => closedLine(section, form, refs(false), { now: NOW, short: true });
    const results: RoutineForm["task"]["result"][] = [
      { to: "rows", databaseId: "ideas", max: 5, values: {} },
      { to: "append", pageId: "summary" },
      { to: "page", parentId: "summary", title: "" },
      { to: "message" },
    ];
    expect(results.map((result) => short("result", task({ result })))).toEqual([
      "New rows in Ideas, at most 5",
      "At the end of Weekly summary",
      "New pages under Weekly summary",
      "Only a message",
    ]);
    expect(line("result", task({ result: results[1] }))).toBe("At the end of Weekly summary. Changes nothing else.");
    // The database is named by the sentence above.
    const about = (when: AutomationTrigger) => closedLine("when", message([runner], { databaseId: "tasks", when }), refs(false), { properties: columns(false), now: NOW, short: true });
    const whens = () => [
      about({ type: "row_added" }),
      about({ type: "date_reached", propertyId: "p_date", offset: { n: 2, unit: "days" }, time: "18:00" }),
      about({ type: "property_changed", propertyId: "p_status", to: "o_done" }),
      closedLine("when", message([runner], { when: schedule({ frequency: "daily", time: "07:00" }), conditions: [rain] }), refs(false), { now: NOW, short: true }),
    ];
    expect(whens()).toEqual(["When a row is added", "2 days before Date at 18:00", "When Status becomes Done", "Rain for tomorrow · 07:00"]);
    const editors = task({}, { databaseId: "tasks", access: { edit: "editors", ask: false } });
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const texts = [...results.map((result) => short("result", task({ result }))), short("read", task({})), short("permissions", editors), ...whens()];
      // About what a line of a closed row holds at 390 px.
      for (const text of texts) expect([locale, text, text.length <= 45, /[.]$/.test(text)]).toEqual([locale, text, true, false]);
    }
  });

  it("say who is told, quietly too", () => {
    const told = (to: NotifyStep["to"] | null, quiet?: boolean) =>
      line("told", task({ told: to && { type: "notify", to, title: "", ...(quiet ? { quiet: true } : {}) } }));
    expect(told([runner])).toBe("Only you");
    expect(told([runner, people("u2", "u3")])).toBe("You and 2 people");
    expect(told([people("u2", "u3")])).toBe("2 people");
    expect(told(null)).toBe("Only when it fails");
    expect(told([runner], true)).toBe("Only you, quietly");
    expect(told([runner, people("u2", "u3")], true)).toBe("You and 2 people, quietly");
    // That the day's news come in one notice is said where a notice would take the place of another.
    const daily = task({ told: { type: "notify", to: [runner], title: "", daily: true } });
    expect(line("told", { ...daily, databaseId: "tasks" })).toBe("Only you, collected over the day");
    expect(line("told", daily)).toBe("Only you");
    setLocaleResolver(() => "de");
    expect(told([runner], true)).toBe("Nur du, in der App");
    expect(told([runner, people("u2", "u3")], true)).toBe("Du und 2 Personen, in der App");
  });

  it("list what differs under More options", () => {
    const form = task({}, { when: schedule({ interval: 2, endDate: "2027-06-30" }), conditions: [rain] });
    expect(line("more", form)).toBe("Every 2 weeks · only if 1 condition · ends Jun 30, 2027");
    // The forecast of the weather choice is shown with "When".
    const weather = message([runner], { when: schedule({ frequency: "daily", time: "07:00" }), conditions: [rain] });
    expect(line("when", weather)).toBe("Every day at 07:00, if rain is forecast for tomorrow");
    expect(line("more", weather)).toBe("Standard settings");
    const values = task({ sources: { ...NO_AI_SOURCES, web: true, domains: ["example.org"] }, result: { to: "rows", databaseId: "ideas", max: 3, values: { p: "x", q: " " } } });
    expect(line("more", values)).toBe("1 fixed value · 1 website");
    // The pages read at every run count while the web is on, which is when they are read.
    const addresses = ["https://example.org/pool/hours", "https://example.org/pool/prices"];
    const named = (sources: object) => line("more", task({ sources: { ...NO_AI_SOURCES, ...sources } }));
    expect(named({ web: true, addresses })).toBe("2 web pages always read");
    expect(named({ web: true, domains: ["example.org"], addresses: addresses.slice(1) })).toBe("1 website · 1 web page always read");
    expect(named({ addresses })).toBe("Standard settings");
    expect(line("more", message([runner], { when: { type: "row_added", from: ["person"] }, databaseId: "tasks" }))).toBe("Only changes by People");
    expect(line("more", message([runner], { when: schedule({ timeZone: "Asia/Tokyo" }) }))).toBe("Time zone Asia/Tokyo");
  });

  it("count the fixed steps", () => {
    const steps: RoutineForm = { ...base(), kind: "steps", steps: [{ type: "webhook", url: "https://example.org" }] };
    expect(line("what", steps)).toBe("1 fixed step");
  });
});

describe("a schedule every N", () => {
  const every = (over: Partial<Extract<AutomationTrigger, { type: "schedule" }>>) => message([runner], { when: schedule(over) });
  const EVERY_TWO_WEEKS = {
    en: "Every 2 weeks on Thursday at 08:00",
    de: "Alle 2 Wochen am Donnerstag um 08:00",
    fr: "Toutes les 2 semaines, le jeudi à 08:00",
    es: "Cada 2 semanas, el jueves a las 08:00",
    it: "Ogni 2 settimane di giovedì alle 08:00",
    tr: "2 haftada bir, perşembe, saat 08:00",
    ar: "كل أسبوعين، أيام الخميس، الساعة 08:00",
  };
  /** Days whose names change with the article or in the plural, in one language or another. */
  const OTHERS = {
    en: ["Every 3 weeks on Monday and Sunday at 08:00", "Every 2 days at 08:00", "Every 2 months on day 15 at 08:00"],
    de: ["Alle 3 Wochen am Montag und Sonntag um 08:00", "Alle 2 Tage um 08:00", "Alle 2 Monate am 15. um 08:00"],
    fr: ["Toutes les 3 semaines, le lundi et dimanche à 08:00", "Tous les 2 jours à 08:00", "Tous les 2 mois, le 15 à 08:00"],
    es: ["Cada 3 semanas, el lunes y domingo a las 08:00", "Cada 2 días a las 08:00", "Cada 2 meses el día 15 a las 08:00"],
    it: ["Ogni 3 settimane di lunedì e domenica alle 08:00", "Ogni 2 giorni alle 08:00", "Ogni 2 mesi il giorno 15 alle 08:00"],
    tr: ["3 haftada bir, pazartesi ve pazar, saat 08:00", "2 günde bir, saat 08:00", "2 ayda bir, ayın 15. günü, saat 08:00"],
    ar: ["كل 3 أسابيع، أيام الاثنين والأحد، الساعة 08:00", "كل يومين الساعة 08:00", "كل شهرين في اليوم 15 من الشهر الساعة 08:00"],
  };

  it("reads the same in the sentence, the closed row and the list, in every language", () => {
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const form = every({ interval: 2 });
      const listed = { id: "a", name: "", databaseId: null, trigger: form.when, lastRun: null, reduced: false } as unknown as RoutineSummary;
      expect([locale, closedLine("when", form, refs(false), { now: NOW }), listLine(listed, refs(false), NOW)]).toEqual([locale, EVERY_TWO_WEEKS[locale], EVERY_TWO_WEEKS[locale]]);
      expect(say(form).startsWith(EVERY_TWO_WEEKS[locale])).toBe(true);
      const others = [every({ interval: 3, weekdays: [0, 1] }), every({ frequency: "daily", interval: 2 }), every({ frequency: "monthly", interval: 2, monthDay: 15 })];
      expect([locale, ...others.map((other) => closedLine("when", other, refs(false), { now: NOW }))]).toEqual([locale, ...OTHERS[locale]]);
    }
  });
});

describe("someone else's routine that this person may change", () => {
  const rows: RoutineForm["task"]["result"] = { to: "rows", databaseId: "ideas", max: 5, values: {} };
  const everything = { ...NO_AI_SOURCES, workspace: true, web: true };
  const told = { type: "notify" as const, to: [runner], title: "", body: "{{result}}" };
  const theirs = (over: Partial<RoutineForm["task"]>, ask = false) => task(over, { when: schedule({}), owned: false, access: { edit: "editors", ask } });
  const names = { ownerName: "Sam", now: NOW };

  it("names its owner where the owner's own says you", () => {
    expect(sentence(theirs({ sources: everything, result: rows, told }), refs(false), names)).toBe(
      "Every Thursday at 08:00: reads everything Sam can read, searches the web, and adds up to 5 rows to Ideas. Asks Sam first.",
    );
    expect(sentence(theirs({ sources: { ...NO_AI_SOURCES, web: true }, result: rows, told: { ...told, to: [runner, people("u3")] } }), refs(false), names)).toBe(
      "Every Thursday at 08:00: searches the web and adds up to 5 rows to Ideas. Tells Sam and 1 person.",
    );
    expect(sentence(message([runner], { when: schedule({}), owned: false }), refs(false), names)).toBe("Every Thursday at 08:00: sends Sam a message.");
    expect(sentence(message([runner], { when: schedule({}), owned: false }), refs(false), { now: NOW })).toContain("sends someone else a message");
    const form = theirs({ sources: everything });
    expect(closedLine("read", form, refs(false), names)).toBe("Everything Sam can read, the web");
    expect(closedLine("told", form, refs(false), names)).toBe("Sam");
    expect(stepLine({ type: "notify", to: [runner, people("u3")], title: "" }, refs(false), undefined, { owner: "Sam" })).toBe("Notify Sam and 1 person");
  });

  it("says you to nobody else in any language, and you again once it is taken over", () => {
    const word = (words: string) => new RegExp(`(?<!\\p{L})(${words})(?!\\p{L})`, "iu");
    const you = { en: word("you"), de: word("du|dir|dich"), fr: word("vous"), es: word("tú|te|ti|puedes"), it: word("tu|te|ti|puoi"), tr: word("siz|size|sizi|sizin|\\p{L}*(?:abildiğiniz|ebildiğiniz)"), ar: word("أنت|إليك|لك|عليك|يمكنك|يمكنكم|\\p{L}*(?:تك|لك|رك)") };
    for (const locale of LOCALES) {
      setLocaleResolver(() => locale);
      const form = theirs({ sources: everything, result: rows, told }, true);
      const texts = (f: RoutineForm) => [sentence(f, refs(false), names), closedLine("read", f, refs(false), names), closedLine("told", f, refs(false), names)];
      for (const text of texts(form)) expect([locale, text, you[locale].test(text), text.includes("Sam")]).toEqual([locale, text, false, true]);
      for (const text of texts({ ...form, owned: true })) expect([locale, text, you[locale].test(text), text.includes("Sam")]).toEqual([locale, text, true, false]);
    }
  });
});

describe("the list's second line", () => {
  const summary = (over: Partial<RoutineSummary>): RoutineSummary => ({
    id: "a1",
    name: "Look for events",
    databaseId: null,
    enabled: true,
    pausedReason: null,
    mine: true,
    ownerName: "Alex",
    trigger: schedule({}),
    nextRunAt: null,
    lastRun: null,
    holds: 0,
    can: { edit: true, pause: true, turnOn: true, run: true, delete: true },
    reduced: false,
    usesAi: false,
    usesWeather: false,
    ...over,
  });
  const run = (status: NonNullable<RoutineSummary["lastRun"]>["status"], over: Partial<NonNullable<RoutineSummary["lastRun"]>> = {}) => ({
    id: "r1",
    at: new Date(2026, 11, 21, 8, 0).toISOString(),
    status,
    reason: null,
    outcome: null as AutomationRunOutcome | null,
    ...over,
  });
  const line = (over: Partial<RoutineSummary>, de = false) => listLine(summary(over), refs(de), NOW);

  it("says when and what the last run did", () => {
    expect(line({})).toBe("Every Thursday at 08:00");
    expect(line({ lastRun: run("ok", { outcome: { rows: 3, told: 1 } }) })).toBe("Every Thursday at 08:00 · last: 3 rows added, yesterday");
    setLocaleResolver(() => "de");
    expect(line({ lastRun: run("ok", { outcome: { rows: 3 } }) }, true)).toBe("Jeden Donnerstag um 08:00 · zuletzt: 3 Zeilen hinzugefügt, gestern");
  });

  it("puts a database's name first, where the list is not that database's", () => {
    const trigger: AutomationTrigger = { type: "date_reached", propertyId: "p_date", offset: { n: 1, unit: "days" }, time: "09:00" };
    const over = { databaseId: "appointments", trigger };
    expect(line(over)).toBe("Appointments · 1 day before a date at 09:00");
    expect(listLine(summary(over), refs(false), NOW, { database: false })).toBe("1 day before a date at 09:00");
  });

  it("names today, a weekday and an older day", () => {
    const at = (date: Date) => line({ lastRun: run("error", { at: date.toISOString() }) }).split("last: ")[1];
    expect(at(new Date(2026, 11, 22, 1, 0))).toBe("failed, today");
    expect(at(new Date(2026, 11, 19, 8, 0))).toBe("failed, on Saturday");
    expect(at(new Date(2026, 11, 1, 8, 0))).toBe("failed, Dec 1");
    expect(at(new Date(2025, 11, 1, 8, 0))).toBe("failed, Dec 1, 2025");
  });

  it("says every skip and hold", () => {
    for (const reason of AUTOMATION_SKIP_REASONS) {
      const text = line({ lastRun: run("skipped", { reason }) }).split("last: ")[1]!;
      const word = reason === "nothing" ? "nothing to do" : reason === "dismissed" ? "result dismissed" : reason === "expired" ? "result expired" : reason === "nothing_to_say" ? "nothing to report" : "skipped";
      expect([reason, text]).toEqual([reason, `${word}, yesterday`]);
    }
    const hold: AutomationRunOutcome = { hold: { proposed: 1, until: "2027-01-05T00:00:00Z", why: "ask", state: "open" } };
    expect(line({ lastRun: run("held", { outcome: hold }) })).toContain("last: 1 suggestion waiting, yesterday");
    expect(line({ lastRun: run("running") })).toContain("last: Running…, yesterday");
    expect(line({ lastRun: run("ok") })).toContain("last: done, yesterday");
  });

  it("is only the kind of trigger in the reduced view", () => {
    expect(line({ reduced: true, trigger: { type: "row_added" } })).toBe("When something changes in a database");
  });
});

describe("a run of History", () => {
  const run = (status: Parameters<typeof outcomeText>[0]["status"], outcome: AutomationRunOutcome | null = null, reason: Parameters<typeof outcomeText>[0]["reason"] = null) =>
    outcomeText({ status, outcome, reason });

  it("says what was done in counts", () => {
    expect(run("ok", { rows: 3, told: 2, untold: 1 })).toBe("3 rows added, 2 people told, 1 person not told");
    expect(run("ok", { appended: 1 })).toBe("Text added to 1 page");
    expect(run("ok", { pages: 1, updated: 2, unread: 1 })).toBe("1 page created, 2 rows changed, 1 source not read");
    expect(run("ok")).toBe("Done");
    expect(run("ok", { rows: 1, trial: true })).toBe("Trial: 1 row added");
  });

  it("says how many of each kind, to those who may have their names, and what was rated", () => {
    const names = { ...refs(false), options: { music: { name: "Music" }, food: { name: "Food" } } };
    const outcome = { rows: 5, kinds: { music: 5, food: 0, gone: 2 }, rated: 23, told: 1 };
    expect(outcomeText({ status: "ok", reason: null, outcome }, names)).toBe("5 rows added (Music 5, Food 0), 23 entries rated, 1 person told");
    expect(run("ok", outcome)).toBe("5 rows added, 23 entries rated, 1 person told");
    expect(outcomeText({ status: "ok", reason: null, outcome: { kinds: { music: 0, food: 0 } } }, names)).toBe("0 rows added (Music 0, Food 0)");
    expect(run("ok", { kinds: { music: 0 } })).toBe("Done");
    expect(run("held", { hold: { proposed: 0, rated: 4, until: "x", why: "ask", state: "open" } })).toBe("4 suggestions waiting");
  });

  it("says why it was skipped, for each reason", () => {
    for (const reason of AUTOMATION_SKIP_REASONS) {
      const text = run("skipped", null, reason);
      expect([reason, text.length > 0, text.endsWith(".")]).toEqual([reason, true, false]);
    }
    expect(run("skipped", null, "daily_limit")).toBe("Skipped: daily limit reached");
    expect(run("skipped", null, "nothing_to_say")).toBe("Skipped: there was nothing to report");
    // With how much of what it was to read wasn't there.
    const missing = "Skipped: there was nothing to report in what could be read, but not everything could be read";
    expect(run("skipped", null, "sources_missing")).toBe(missing);
    expect(run("skipped", { unread: 1 }, "sources_missing")).toBe(`${missing} · 1 source not read`);
    expect(run("skipped", { unread: 2, trial: true }, "no_web")).toBe("Trial: Skipped: no web page could be read · 2 sources not read");
  });

  it("says a failure and a result that waits", () => {
    expect(run("error")).toBe("Failed");
    expect(run("held", { hold: { proposed: 2, until: "x", why: "ask", state: "open" } })).toBe("2 suggestions waiting");
    expect(run("held")).toBe("Waiting for an OK");
    setLocaleResolver(() => "de");
    expect(run("error")).toBe("Fehlgeschlagen");
    expect(run("ok", { rows: 3 })).toBe("3 Zeilen hinzugefügt");
  });
});

describe("a folded step", () => {
  const line = (step: ButtonStep, de = false) => stepLine(step, refs(de), columns(de));

  it("says what it does, without an address", () => {
    expect(line({ type: "add_row", databaseId: "ideas", values: {}, open: false })).toBe("Add a row to Ideas");
    expect(line({ type: "add_row", databaseId: "", values: {}, open: false })).toBe("Add a row to a database");
    expect(line({ type: "create_page", parentId: "summary", templateId: null, title: "", open: false })).toBe("Create a page under Weekly summary");
    expect(line({ type: "append_page", pageId: "summary", content: "x" })).toBe("Add to Weekly summary");
    // The page of the row it is about; without a row the page is still to be chosen.
    expect(line({ type: "append_page", pageId: null, content: "x" })).toBe("Add text to the row's page");
    expect(stepLine({ type: "append_page", pageId: null, content: "x" }, refs(false), undefined, { row: false })).toBe("Add to a page");
    expect(line({ type: "webhook", url: "https://example.org/x" })).toBe("Call a webhook");
    expect(line({ type: "notify", to: [runner, people("u2")], title: "" })).toBe("Notify you and 1 person");
    expect(line({ type: "update_row", values: {} })).toBe("Change this row");
    expect(line({ type: "ai", instructions: "x", sources: NO_AI_SOURCES, depth: "quick", output: { kind: "text" } })).toBe("Ask the AI");
    setLocaleResolver(() => "de");
    expect(line({ type: "add_row", databaseId: "ideas", values: {}, open: false }, true)).toBe("Zeile zu „Ideen“ hinzufügen");
    expect(line({ type: "append_page", pageId: null, content: "x" }, true)).toBe("Text zur Seite der Zeile hinzufügen");
  });
});

describe("a saved form and the words for it", () => {
  it("leave the body as it was", () => {
    const form = message([runner], { when: schedule({}) });
    const before = JSON.stringify(bodyOf(form));
    say(form);
    closedLine("more", form, refs(false));
    expect(JSON.stringify(bodyOf(form))).toBe(before);
  });
});

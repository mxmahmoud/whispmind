import { describe, expect, it } from "vitest";
import { fillTemplate, FORMULA_TEMPLATE, formulaReferences, parseFormula, t, type ButtonStep, type DatabaseProperty } from "@whispmind/shared";
import { fieldVariables, variableNames } from "../src/buttons/InsertVariable";
import { unknownAiVariable } from "../src/buttons/aiStepForm";
import {
  answeredBy,
  asOffers,
  calculationExample,
  callAnswers,
  columnInFormula,
  formulaIn,
  formulaRaw,
  grouped,
  inBraces,
  offerOf,
  read,
  readCalculation,
  renameAnswers,
  saidAs,
  search,
  shown,
  write,
  writeCalculation,
  wrongWith,
  type Calculation,
  type ValueContext,
} from "../src/buttons/values";

// The values of steps by their names: how a text with braces is read and written, what each value is called, and what is wrong.

const NOW = new Date(2026, 11, 25, 9, 5);
const column = (name: string, type: DatabaseProperty["type"] = "text", more: Partial<DatabaseProperty> = {}): DatabaseProperty => ({
  id: `id-${name}`,
  name,
  type,
  config: {},
  position: 0,
  ...more,
});

describe("a text", () => {
  it("is the same letter for letter once it was read and written", () => {
    const bits = ["{", "}", "{{", "}}", "{{today}}", "{{ row.Amount }}", "{{= dateAdd(today(), 1, \"weeks\")}}", " ", "\n", "\r\n", "\t", '"', "'", "\\", "=", "row.", "é", "🙂", "a", "@", "\u00a0"];
    // The same texts at every run.
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 2000; i++) {
      const text = Array.from({ length: next(12) }, () => bits[next(bits.length)]).join("");
      expect(write(read(text))).toBe(text);
      // What is a value here is one for the server too, and nothing else is.
      const seen: string[] = [];
      fillTemplate(text, {}, () => (seen.push(""), ""));
      expect(read(text).filter((part) => "raw" in part)).toHaveLength(seen.length);
      expect(read(text).some((part) => "text" in part && !part.text)).toBe(false);
    }
    for (const text of ["{{{a}}}", "{{}}", "{{ a", "a }}", '{"text": "{{row.Name}}", "n": {"a": {}}}', "{{a{{b}}}}"]) expect(write(read(text))).toBe(text);
    expect(read("{{{a}}}")).toEqual([{ text: "{" }, { raw: "{{a}}" }, { text: "}" }]);
    expect(read("")).toEqual([]);
  });

  it("gives a formula without its braces and sign", () => {
    expect(formulaIn('{{ = prop("A") }}')).toBe('prop("A")');
    expect(formulaIn("{{today}}")).toBeNull();
    expect(formulaRaw(' prop("A") ')).toBe('{{= prop("A")}}');
    expect([...formulaRaw('prop("A")').matchAll(FORMULA_TEMPLATE)]).toHaveLength(1);
  });
});

const COLUMNS = [
  column("Name", "title"),
  column("Amount", "number", { formerNames: ["Sum", "Cost"] }),
  column("Due", "date", { formerNames: ["Deadline"] }),
  column("Kind", "select", { config: { options: [{ id: "o1", name: "Music", color: "gray" }] } }),
  column("Tags", "multi_select", { config: { options: ["A", "B", "C"].map((name) => ({ id: name, name, color: "gray" as const })) } }),
  column("Done", "checkbox"),
  column("No", "unique_id", { config: { prefix: "T" } }),
  column("Total", "formula", { formerNames: ["All"] }),
  column("Hours", "rollup"),
  column("Go", "button"),
];
const offersOf = (more: Partial<Parameters<typeof variableNames>[0]> = {}) => variableNames({ steps: [], hasRow: true, properties: COLUMNS, formLabels: ["Guests"], ...more });
const context = (more: Partial<Parameters<typeof variableNames>[0]> = {}, only?: readonly string[], extra?: readonly string[]): ValueContext => ({ offers: offersOf(more), only, extra, now: NOW });

describe("a value", () => {
  const is = (raw: string, ctx = context()) => shown(raw, ctx);

  it("is called by its name, whatever its spaces and capitals", () => {
    expect(is("{{today}}")).toMatchObject({ label: t("value.today"), state: "ok", group: "date" });
    expect(is("{{ TODAY }}")).toMatchObject({ label: t("value.today"), state: "ok" });
    expect(is("{{row.title}}")).toMatchObject({ label: t("value.entryName"), state: "ok" });
    expect(is("{{ROW.amount}}")).toMatchObject({ label: "Amount", state: "ok", example: "12.5" });
    expect(is("{{row.id-Amount}}")).toMatchObject({ label: "Amount", state: "ok" });
    expect(is("{{form.guests}}")).toMatchObject({ label: "Guests", state: "ok", group: "form" });
    // Understood, though no list offers them in every field.
    const making = context({ steps: [{ type: "add_row", databaseId: "d", values: {}, content: "", open: false }] });
    for (const name of ["me", "row.id", "row.url", "page.id", "created.id", "created.title"]) expect(is(inBraces(name), making).state, name).toBe("ok");
    expect(is("{{calc.v1.p1.sum}}")).toMatchObject({ label: t("value.calcView"), state: "ok" });
    expect(is("{{calc.v1}}")).toMatchObject({ state: "badFormula" });
  });

  it("goes by the name of now where it was written with one of before, with nothing to put right", () => {
    expect(is("{{row.sum}}")).toMatchObject({ label: "Amount", state: "ok" });
    expect(is('{{= prop("All")}}')).toMatchObject({ label: "Total", state: "ok" });
    expect(is('{{= dateAdd(prop("Deadline"), 2, "days")}}')).toMatchObject({ label: `Due + ${t("value.calc.days", { count: 2 })}`, state: "ok" });
    expect(wrongWith(is("{{row.Cost}}"))).toBeNull();
    // A name that another column has now is that column's.
    const both = { offers: variableNames({ steps: [], hasRow: true, properties: [...COLUMNS, column("Sum", "date")] }), now: NOW };
    expect(shown("{{row.Sum}}", both)).toMatchObject({ label: "Sum", example: "2026-12-25" });
  });

  it.each([
    ["{{row.Colour}}", "gone", "Colour"],
    ['{{= prop("Colour")}}', "gone", "Colour"],
    ["{{form.Colour}}", "goneAnswer", "Colour"],
    ["{{row.Total}}", "computed", "Total"],
    ["{{row.All}}", "computed", "Total"],
    ["{{row.Go}}", "unknown", "Go"],
    ["{{result}}", "notGiven", t("value.result")],
    ["{{created.title}}", "notGiven", t("value.createdTitle")],
    ["{{Created.URL}}", "notGiven", t("value.createdUrl")],
    ["{{created.id}}", "notGiven", t("value.createdId")],
    ["{{weather.max}}", "notGiven", t("value.weatherMax")],
    ["{{ai.text}}", "notGiven", t("value.aiText")],
    ["{{ai.count}}", "notGiven", t("value.aiCount")],
    ["{{ai.field.Colour}}", "notGiven", "Colour"],
    ["{{created.colour}}", "unknown", "colour"],
    ["{{whatever}}", "unknown", "whatever"],
    ["{{ }}", "unknown", t("value.calc")],
    ["{{=}}", "badFormula", t("value.calc")],
    ['{{= prop("Amount" * 2}}', "badFormula", t("value.calc")],
    ['{{= prop("Colour") * 2}}', "badFormula", t("value.calc")],
  ])("%s is %s, and says so", (raw, state, label) => {
    const seen = is(raw);
    expect(seen).toMatchObject({ state, label });
    expect(wrongWith(seen)).toBeTruthy();
    expect(saidAs(seen)).toContain(label);
  });

  it("isn't said to be deleted to somebody who isn't told what the columns were called before", () => {
    const reader = context({ role: "viewer" });
    for (const raw of ["{{row.Colour}}", '{{= prop("Colour")}}', '{{= prop("Colour") * 2}}', '{{= dateAdd(prop("Colour"), 1, "days")}}']) {
      expect(is(raw, reader), raw).toMatchObject({ state: "unsure" });
      expect(wrongWith(is(raw, reader))).toBe(t("value.unsure"));
      expect(is(raw, context({ role: "editor" })).state, raw).not.toBe("unsure");
    }
    expect(is("{{row.Amount}}", reader).state).toBe("ok");
    expect(is('{{= prop("Amount" * 2}}', reader).state).toBe("badFormula");
  });

  it("offers the result of a column that is worked out in place of its empty cell", () => {
    expect(is("{{row.All}}").instead).toBe('{{= prop("Total")}}');
    // Nothing can be worked out from an entry that was removed.
    const removed = context({ removed: true });
    expect(is("{{row.Total}}", removed)).toMatchObject({ state: "computed", instead: undefined });
    expect(is('{{= prop("Total")}}', removed).state).toBe("badFormula");
    expect(is("{{row.Amount}}", removed).state).toBe("ok");
  });

  it("says where there is no entry, and what a field doesn't take", () => {
    const none = context({ hasRow: false, properties: [] });
    for (const raw of ["{{row.Amount}}", "{{row.title}}", '{{= prop("Amount")}}', '{{= dateAdd(prop("Due"), 1, "days")}}']) expect(is(raw, none).state, raw).toBe("noRow");
    expect(is('{{= dateAdd(today(), 1, "days")}}', none).state).toBe("ok");
    const task = { offers: asOffers(["today", "now"]), only: ["today", "now"], now: NOW };
    expect(is("{{Now}}", task).state).toBe("ok");
    for (const raw of ["{{row.Amount}}", "{{user}}", "{{= today()}}"]) expect(is(raw, task).state, raw).toBe("notHere");
    expect(is("{{result}}", context({}, undefined, ["result"]))).toMatchObject({ state: "ok" });
  });

  it("warns of nothing while the columns aren't known", () => {
    const loading = context({ properties: [] });
    for (const raw of ["{{row.Amount}}", '{{= prop("Amount") * 2}}']) expect(is(raw, loading).state).toBe("ok");
  });

  it("of the AI is known by what its step gives", () => {
    const ai = (output: Extract<ButtonStep, { type: "ai" }>["output"]): ButtonStep => ({
      type: "ai",
      instructions: "x",
      sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] },
      depth: "quick",
      output,
    });
    const rows = context({ steps: [ai({ kind: "rows", databaseId: "d", max: 3, values: {} })] });
    expect(is("{{ai.text}}", rows)).toMatchObject({ label: t("value.aiRows"), state: "ok" });
    const steps = [ai({ kind: "fields", fields: [{ name: "Price", type: "text", hint: "" }] })];
    const fields = context({ steps });
    expect(is("{{ai.field.price}}", fields)).toMatchObject({ label: "Price", state: "ok" });
    expect(is("{{ai.count}}", fields).state).toBe("ok");
    expect(is("{{ai.field.Cost}}", fields).state).toBe("notGiven");
    expect(unknownAiVariable([...steps, { type: "webhook", url: "https://example.org/{{ai.field.Cost}}" }])).toEqual({ step: 2, variable: "Cost" });
  });
});

describe("the list", () => {
  it("gives an example by the kind of column, and never what an entry holds", () => {
    const example = (name: string) => shown(`{{row.${name}}}`, context()).example;
    expect(["Amount", "Due", "Kind", "Tags", "Done", "No", "Name"].map(example)).toEqual(["12.5", "2026-12-25", "Music", "A, B", "true", "T-12", undefined]);
  });

  it("names a column by its id where its name would be read as something else", () => {
    const properties = [column("a}b"), column("URL", "url"), column("Twin"), column("twin"), column(" x"), column("Plain")];
    const names = variableNames({ steps: [], hasRow: true, properties }).flatMap((o) => (o.column ? [o.name] : []));
    expect(names).toEqual(["row.id-a}b", "row.id-URL", "row.id-Twin", "row.id-twin", "row.id- x", "row.Plain"]);
  });

  it("finds a value by words of its name and its group, whatever the accents, those that start so first", () => {
    const offers = grouped(fieldVariables(variableNames({ steps: [], hasRow: true, properties: [column("Échéance", "date"), column("Le reçu"), column("Reçu le", "date")] })));
    const found = (words: string) => search(offers, words).map((o) => o.label);
    expect(found("echeance")).toEqual(["Échéance"]);
    expect(found("RECU")).toEqual(["Reçu le", "Le reçu"]);
    expect(found(`${t("value.group.page")} link`)).toEqual([t("value.pageUrl")]);
    expect(found("channel")).toEqual([]);
    expect(found(" ")).toHaveLength(offers.length);
  });

  it("has the name of the entry once, and finds it by the column's name too", () => {
    const offers = fieldVariables(variableNames({ steps: [], hasRow: true, properties: [column("Film", "title"), column("Year", "number")] }));
    expect(offers.map((o) => o.name).filter((name) => name.startsWith("row."))).toEqual(["row.title", "row.Year"]);
    expect(search(offers, "film").map((o) => o.name)).toEqual(["row.title"]);
    expect(shown("{{row.Name}}", context())).toMatchObject({ label: "Name", state: "ok" });
  });

  it("speaks to the owner of a routine, and of whoever clicks a button", () => {
    expect(offerOf("user").label).toBe(t("value.userName"));
    expect(offersOf({ clicked: true }).find((o) => o.name === "user.email")!.label).toBe(t("value.clickerEmail"));
  });
});

describe("a calculation", () => {
  it("is read as it was put together", () => {
    for (const from of ["today", "now", { column: "Due" }, { column: 'Size 5" \\ x' }] as Calculation["from"][])
      for (const n of [1, -3, 0, 40])
        for (const unit of ["days", "weeks", "months"] as const) expect(readCalculation(writeCalculation({ from, n, unit }))).toEqual({ from, n, unit });
  });

  it("is read in the other ways it may have been written", () => {
    expect(readCalculation("dateAdd(prop('Due'), -3, \"day\")")).toEqual({ from: { column: "Due" }, n: -3, unit: "days" });
    expect(readCalculation('prop("Due").dateSubtract(2, "WEEK")')).toEqual({ from: { column: "Due" }, n: -2, unit: "weeks" });
    expect(readCalculation('dateAdd(prop("Échéance"), 1, "semaine")')).toEqual({ from: { column: "Échéance" }, n: 1, unit: "weeks" });
    expect(readCalculation('dateSubtract(today(), -3, "days")')).toEqual({ from: "today", n: 3, unit: "days" });
  });

  it.each([
    'dateAdd(today(), 1, "years")',
    'dateAdd(today(), 1.5, "days")',
    'dateAdd(today(), prop("Amount"), "days")',
    'dateAdd(dateAdd(today(), 1, "days"), 1, "weeks")',
    'dateAdd(prop("Order").first().prop("Due"), 1, "weeks")',
    'dateAdd(parseDate("2026-01-01"), 1, "weeks")',
    'prop("Due")',
    "today()",
    "today( ",
    "",
  ])("%s stays a text", (expression) => {
    expect(readCalculation(expression)).toBeNull();
  });

  it("shows the day that it gives, as it is written", () => {
    expect(calculationExample({ from: "today", n: 1, unit: "weeks" }, NOW)).toBe("2027-01-01");
    expect(calculationExample({ from: { column: "Due" }, n: -1, unit: "months" }, NOW)).toBe("2026-11-25");
    expect(calculationExample({ from: "now", n: 1, unit: "days" }, NOW)).toBe("2026-12-26T09:05");
    expect(shown('{{= dateAdd(prop("Due"), 1, "weeks")}}', context())).toMatchObject({
      label: `Due + ${t("value.calc.weeks", { count: 1 })}`,
      group: "calculation",
      example: "2027-01-01",
    });
  });

  it("names a column with quotes and backslashes so that it is read back", () => {
    for (const name of ['Size 5"', "a\\b", 'Say "hi" \\ bye', "it's"]) expect(formulaReferences(parseFormula(columnInFormula(name)))).toEqual([name]);
  });
});

describe("the answers of a form's fields under other names", () => {
  const fields = (...labels: string[]) => labels.map((label, i) => ({ id: `f${i}`, label }));
  const called = (...names: (string | null)[]) => new Map(names.map((name, i) => [`f${i}`, name]));

  it("are the last field's of two with one name, as when the button runs", () => {
    const twice = fields("A", "B", "B", "a");
    expect(answeredBy(twice, "b")).toBe(twice[2]);
    expect(answeredBy(twice, "A")).toBe(twice[0]);
    expect(answeredBy(twice, "C")).toBeUndefined();
  });

  it("go by a new name that no other field has, and wait otherwise", () => {
    expect(callAnswers(fields(" Who ", "B"), called("A", "B"))).toEqual(called("Who", "B"));
    for (const label of ["", " ", "a{b", "b"]) expect(callAnswers(fields(label, "B"), called("A", "B")), label).toEqual(called("A", "B"));
    // The steps call another one so, which waits for a name of its own.
    expect(callAnswers(fields("B", ""), called("A", "B"))).toEqual(called("A", "B"));
    expect(callAnswers(fields("Who", "A"), called(null, "A"))).toEqual(called("Who", "A"));
  });

  it("go on by the name of another field once that one has got a new name, also when the two change places", () => {
    expect(callAnswers(fields("B", "Z"), called("A", "B"))).toEqual(called("B", "Z"));
    expect(callAnswers(fields("B", "A"), called("A", "B"))).toEqual(called("B", "A"));
    const steps: ButtonStep[] = [{ type: "webhook", url: "https://example.org/{{form.A}}/{{form.B}}" }];
    expect(renameAnswers(steps, called("A", "B"), called("B", "A"))).toEqual([{ type: "webhook", url: "https://example.org/{{form.B}}/{{form.A}}" }]);
  });
});

it("an answer under a new name leaves every other text as it was", () => {
  const steps: ButtonStep[] = [
    { type: "add_row", databaseId: "d", values: { a: "{{form.Guests}} and {{ FORM.guests }}", b: "{{row.Guests}} form.Guests {{form.Guests 2}}" }, content: "{{ today }}", open: false },
    { type: "notify", to: [{ kind: "runner" }], title: '{{= prop("Guests")}}', body: "{ {{form.guests}} }" },
  ];
  const before = JSON.stringify(steps);
  const rename = (from: string | null, to: string) => renameAnswers(steps, new Map([["f", from]]), new Map([["f", to]]));
  expect(rename("Guests", "Who comes")).toEqual([
    { ...steps[0], values: { a: "{{form.Who comes}} and {{form.Who comes}}", b: "{{row.Guests}} form.Guests {{form.Guests 2}}" } },
    { ...steps[1], body: "{ {{form.Who comes}} }" },
  ]);
  expect(JSON.stringify(steps)).toBe(before);
  expect(rename("Guests", "Guests")).toBe(steps);
  expect(rename(null, "Who comes")).toBe(steps);
});

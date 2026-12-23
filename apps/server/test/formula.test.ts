import { describe, expect, it } from "vitest";
import { FormulaError, evaluateFormula, formulaReferences, makeDate, parseFormula, renameFormulaReference, renameTemplateReference, toFormulaResult, type FValue } from "@whispmind/shared";
import { setLocaleResolver } from "@whispmind/shared";

// These tests check French messages and formats.
setLocaleResolver(() => "fr");

const run = (src: string, props: Record<string, FValue> = {}) =>
  toFormulaResult(
    evaluateFormula(parseFormula(src), (name) => {
      if (!(name in props)) throw new FormulaError(`Colonne inconnue « ${name} ».`);
      return props[name]!;
    }),
  );

describe("formulas", () => {
  it("arithmetic and operator precedence", () => {
    expect(run('prop("HT") * 1.2', { HT: 100 })).toEqual({ kind: "number", value: 120 });
    expect(run("1 + 2 * 3 ^ 2")).toEqual({ kind: "number", value: 19 });
    expect(run("-2 ^ 2")).toEqual({ kind: "number", value: -4 });
    expect(run("(1 + 2) * 3 % 4")).toEqual({ kind: "number", value: 1 });
    expect(run("round(10 / 3, 2)")).toEqual({ kind: "number", value: 3.33 });
    expect(run("0.1 + 0.2")).toEqual({ kind: "number", value: 0.3 });
  });

  it("conditions and texts", () => {
    expect(run('if(prop("Payée"), "OK", "À payer")', { Payée: false })).toEqual({ kind: "text", value: "À payer" });
    expect(run('prop("Payée") ? "OK" : "non"', { Payée: true })).toEqual({ kind: "text", value: "OK" });
    expect(run('ifs(prop("n") > 10, "grand", prop("n") > 5, "moyen", "petit")', { n: 7 })).toEqual({ kind: "text", value: "moyen" });
    expect(run('"Facture " + prop("N") + " : " + 12.5', { N: "F-12" })).toEqual({ kind: "text", value: "Facture F-12 : 12,5" });
    expect(run('prop("a") > 1 and not empty(prop("b"))', { a: 2, b: "x" })).toEqual({ kind: "boolean", value: true });
    expect(run('contains(prop("Tags"), "urgent")', { Tags: ["urgent", "pro"] })).toEqual({ kind: "boolean", value: true });
    expect(run('upper(join(prop("Tags"), "/"))', { Tags: ["a", "b"] })).toEqual({ kind: "text", value: "A/B" });
    expect(run("length(\"héllo\") == 5")).toEqual({ kind: "boolean", value: true });
    expect(run('if(empty(prop("x")), "", "y")', { x: null })).toBeNull();
  });

  it("dates", () => {
    const d = makeDate("2026-01-31");
    expect(run('dateAdd(prop("D"), 1, "months")', { D: d })).toEqual({ kind: "date", value: "2026-02-28" });
    expect(run('dateBetween(prop("A"), prop("B"), "days")', { A: makeDate("2026-03-30"), B: makeDate("2026-03-01") })).toEqual({ kind: "number", value: 29 });
    expect(run('formatDate(prop("D"), "DD MMMM YYYY")', { D: d })).toEqual({ kind: "text", value: "31 janvier 2026" });
    expect(run('year(prop("D")) * 100 + month(prop("D"))', { D: d })).toEqual({ kind: "number", value: 202601 });
    expect(run('dateEnd(prop("D"))', { D: makeDate("2026-01-01", "2026-01-15") })).toEqual({ kind: "date", value: "2026-01-15" });
  });

  it("say so when no calendar holds the date, with a time or without", () => {
    const failed = "La formule ne peut pas être calculée avec ces valeurs.";
    const far = [
      'dateAdd(today(), 99999999, "years")',
      'dateSubtract(prop("D"), 99999999, "months")',
      'dateAdd(prop("D"), 10 ^ 300, "days")',
      'dateAdd(now(), 10 ^ 300, "hours")',
      'dateAdd(prop("D"), sqrt(0 - 1), "weeks")',
      "fromTimestamp(10 ^ 300)",
    ];
    for (const src of far) {
      for (const one of [src, `formatDate(${src}, "DD.MM.YYYY")`, `${src} > now()`, `"on " + ${src}`]) {
        expect(() => run(one, { D: makeDate("2026-01-31") }), one).toThrow(new FormulaError(failed));
      }
    }
    // A cell may have been given such an end by a script.
    expect(() => run('formatDate(dateEnd(prop("D")), "DD.MM.YYYY")', { D: makeDate("2026-01-31", "2026-13-45") })).toThrow(new FormulaError(failed));
    // Far away, and still a date.
    expect(run('dateAdd(prop("D"), 7000, "years")', { D: makeDate("2026-01-31") })).toEqual({ kind: "date", value: "9026-01-31" });
    // Whatever a plugin's function gives.
    expect(toFormulaResult({ date: new Date(Number.NaN), end: null, time: false })).toEqual({ kind: "error", value: failed });
  });

  it("read from a text, day before month; empty when there is none in it, for a formula to fall back on", () => {
    for (const [text, day] of [["2026-03-15", "2026-03-15"], ["15/03/2026", "2026-03-15"], ["5/3/2026", "2026-03-05"], [" 24/12/2026 ", "2026-12-24"]])
      expect(run(`parseDate("${text}")`), text).toEqual({ kind: "date", value: day });

    // Written like a date or not: whoever types into the column a formula reads doesn't break it.
    const none = ["", "soon", "15 days", "12/25/2026", "45/13/2026", "2026-13-45", "0000-00-00", "2026-01-15T25:61", "2026-12-01T09h30"];
    const fallback = { kind: "date", value: "2026-01-05" };
    for (const text of none) {
      const props = { When: text, Fallback: makeDate("2026-01-05") };
      expect(run('parseDate(prop("When"))', props), text).toBeNull();
      expect(run('coalesce(parseDate(prop("When")), prop("Fallback"))', props), text).toEqual(fallback);
      expect(run('ifEmpty(parseDate(prop("When")), prop("Fallback"))', props), text).toEqual(fallback);
      expect(run('if(empty(parseDate(prop("When"))), "no date", "date")', props), text).toEqual({ kind: "text", value: "no date" });
      expect(run('formatDate(coalesce(parseDate(prop("When")), prop("Fallback")), "YYYY-MM-DD")', props), text).toEqual({ kind: "text", value: "2026-01-05" });
    }
  });

  it("clear errors", () => {
    expect(() => parseFormula('prop("a" * 2')).toThrow(FormulaError);
    expect(() => parseFormula("Montant * 2")).toThrow(/prop\("Montant"\)/);
    expect(() => parseFormula("foo(1)")).toThrow(/Fonction inconnue/);
    expect(() => parseFormula("constructor(1)")).toThrow(/Fonction inconnue/);
    expect(() => parseFormula("round()")).toThrow(/argument/);
    expect(() => run("1 / 0")).toThrow(/Division par zéro/);
    expect(() => run('"a" * 2')).toThrow(/nombre/);
    expect(() => run('prop("Inconnue")')).toThrow(/Colonne inconnue/);
  });

  it("follows a column rename", () => {
    expect(renameFormulaReference('prop("HT") * prop( "HT" ) + prop("HTX")', "HT", "Montant HT")).toBe('prop("Montant HT") * prop("Montant HT") + prop("HTX")');
  });

  it("follows a rename to a name with backslashes, quotes or dollar signs", () => {
    expect(renameFormulaReference('prop("HT") + 1', "HT", "C:\\new")).toBe('prop("C:\\\\new") + 1');
    for (const name of ["C:\\new", "a\\", 'say "hi"', 'a\\"b', "Prix $1", "Cost $& $$ $'"]) {
      expect(formulaReferences(parseFormula(renameFormulaReference('prop("HT") + 1', "HT", name))), name).toEqual([name]);
    }
  });

  it("follows a second rename, and a name written with other quotes or escapes", () => {
    for (const name of ["C:\\new", "a\\", 'say "hi"', 'a\\"b', "Prix $1", "it's"]) {
      const once = renameFormulaReference('prop("HT") + 1', "HT", name);
      expect(renameFormulaReference(once, name, "Y"), name).toBe('prop("Y") + 1');
    }
    // Single quotes, Prop, « », an escape that needs none; not current.prop() nor a text that merely looks like prop().
    const related = 'prop("F").map(current.prop("say \\"hi\\"")).sum()';
    const src = `prop('say "hi"') + Prop("say \\"hi\\"") + prop(« say "hi" ») + prop("s\\ay \\"hi\\"") + ${related} + 'prop("say \\"hi\\"")'`;
    const renamed = renameFormulaReference(src, 'say "hi"', "Y");
    expect(renamed).toBe(`prop("Y") + prop("Y") + prop("Y") + prop("Y") + ${related} + 'prop("say \\"hi\\"")'`);
    expect(formulaReferences(parseFormula(renamed))).toEqual(["Y", "F"]);
    // Text the formula reader cannot read is left as it is.
    expect(renameFormulaReference('prop("HT") + "open', "HT", "Y")).toBe('prop("HT") + "open');
  });

  it("follows a rename in the {{= formula}} parts of a step's text, and only there", () => {
    const text = 'Échéance {{= dateAdd(prop("Due"), 1, "months")}}, {{=prop("Due")}} ; prop("Due") {{row.Due}} {{ = prop("Dues") }}';
    expect(renameTemplateReference(text, "Due", 'Date "limite"')).toBe(
      'Échéance {{= dateAdd(prop("Date \\"limite\\""), 1, "months")}}, {{=prop("Date \\"limite\\"")}} ; prop("Due") {{row.Due}} {{ = prop("Dues") }}',
    );
    expect(renameTemplateReference(text, "Other", "Y")).toBe(text);
    // A name with braces can't be written in a step's formula: the text stays as it is.
    expect(renameTemplateReference(text, "Due", "Due {x}")).toBe(text);
  });
});

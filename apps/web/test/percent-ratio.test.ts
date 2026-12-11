import { describe, expect, it } from "vitest";
import type { DatabaseProperty } from "@whispmind/shared";
import { formatCalc, formatNumber, numberFormatOf } from "../src/database/format";

const formula = (formulaFormat?: string) => ({ id: "f", name: "Share", type: "formula", config: formulaFormat ? { formulaFormat } : {} }) as unknown as DatabaseProperty;
const percent = { id: "p", name: "Done", type: "percent", config: {} } as unknown as DatabaseProperty;

describe("formula number formats", () => {
  it("shows a ratio formula as a percentage without scaling it twice", () => {
    expect(formatNumber(0.25, numberFormatOf(formula("percent_ratio")))).toMatch(/^25\s?%$/);
    expect(formatCalc({ kind: "number", value: 0.5 }, formula("percent_ratio"))).toMatch(/^50\s?%$/);
  });
  it("keeps the 0–100 scale of percent formulas and percent columns", () => {
    expect(formatNumber(25, numberFormatOf(formula("percent")))).toMatch(/^25\s?%$/);
    expect(formatNumber(25, percent)).toMatch(/^25\s?%$/);
    expect(formatNumber(0.25, numberFormatOf(formula()))).toBe("0.25");
  });
});

describe("calculation rounding", () => {
  const plain = { id: "n", name: "Score", type: "number", config: {} } as unknown as DatabaseProperty;
  const fixed = { id: "m", name: "Score", type: "number", config: { decimals: 4 } } as unknown as DatabaseProperty;
  it("rounds an average on a column without a set precision", () => {
    expect(formatCalc({ kind: "number", value: 200 / 3 }, plain)).toBe("66.67");
    expect(formatCalc({ kind: "number", value: 49.8 }, plain)).toBe("49.8");
  });
  it("keeps the precision a column sets itself", () => {
    expect(formatCalc({ kind: "number", value: 200 / 3 }, fixed)).toBe("66.6667");
  });
});

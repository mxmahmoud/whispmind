import { describe, expect, it } from "vitest";
import { aggregateVisualGroups, visualGroupIdentity, visualGroupValue, type DatabaseProperty, type DatabaseRow, type VisualGroupKey } from "@whispmind/shared";

// Groups as the chart builds them for a formula: typed identity, plain label, type name kept aside.
const formula = { id: "f", name: "Formula", type: "formula", config: {} } as unknown as DatabaseProperty;
const row = (id: string, value: unknown) => ({ id, title: id, values: { f: value } }) as unknown as DatabaseRow;
const keys = (r: DatabaseRow): VisualGroupKey[] => {
  const scalar = visualGroupValue(formula, r.values.f as never)!;
  const label = String(scalar.value);
  return [{ key: visualGroupIdentity(scalar), label, ...(scalar.kind === "boolean" ? {} : { typeLabel: scalar.kind === "number" ? "Number" : "Text" }), ...(scalar.kind === "number" ? { sortKey: scalar.value } : {}) }];
};
const labels = (values: unknown[], sort: Parameters<typeof aggregateVisualGroups>[5] = "auto") =>
  aggregateVisualGroups(values.map((v, i) => row(String(i), v)), undefined, keys, false, "Others", sort)!.map(g => g.label);

describe("chart groups on a formula", () => {
  it("shows text results alone", () =>
    expect(labels([{ kind: "text", value: "Alpha" }, { kind: "text", value: "Beta" }, { kind: "text", value: "Alpha" }], "axisAsc")).toEqual(["Alpha", "Beta"]));
  it("shows date results alone", () =>
    expect(labels([{ kind: "text", value: "2030-02-01" }, { kind: "text", value: "2030-01-15" }], "axisAsc")).toEqual(["2030-01-15", "2030-02-01"]));
  it("shows number results alone, in numeric order", () =>
    expect(labels([{ kind: "number", value: 10 }, { kind: "number", value: 2 }], "axisAsc")).toEqual(["2", "10"]));
  it("keeps 0, \"0\" and false apart, naming the type only where labels collide", () =>
    expect(labels([{ kind: "number", value: 0 }, { kind: "text", value: "0" }, { kind: "text", value: "Alpha" }, { kind: "boolean", value: false }], "view"))
      .toEqual(["0 · Number", "0 · Text", "Alpha", "false"]));
});

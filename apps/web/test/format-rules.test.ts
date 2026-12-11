import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  OPTION_COLORS,
  FORMAT_COLORS,
  applyView,
  describeFormatRules,
  evaluateFormatRules,
  formatRulesSchema,
  type DatabaseProperty,
  type DatabaseRow,
  type FormatRule,
  type ViewContext,
} from "@whispmind/shared";

// Synthetic "Tasks": a due date, a status, a 0-100 score and a computed column that is sometimes empty.
const props: DatabaseProperty[] = [
  { id: "title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "due", name: "Due", type: "date", config: {}, position: 1 },
  { id: "status", name: "Status", type: "select", config: { options: [{ id: "open", name: "Open", color: "gray" }, { id: "done", name: "Done", color: "green" }] }, position: 2 },
  { id: "score", name: "Score", type: "number", config: {}, position: 3 },
  { id: "calc", name: "Computed", type: "formula", config: { expression: "x" }, position: 4 },
];
const row = (id: string, values: Record<string, unknown>) => ({ id, title: id, values } as unknown as DatabaseRow);
const rows = [
  row("late-open", { due: { start: "2030-01-10" }, status: "open", score: 10, calc: { kind: "number", value: 1 } }),
  row("late-done", { due: { start: "2030-01-11" }, status: "done", score: 40, calc: null }),
  row("future-open", { due: { start: "2030-02-20" }, status: "open", score: 69, calc: { kind: "text", value: "" } }),
  row("no-date", { status: "open", score: 70 }),
  row("high", { due: { start: "2030-03-01" }, status: "done", score: 100, calc: { kind: "number", value: 2 } }),
];
const ctx: ViewContext = { properties: props, rows, people: {}, related: {}, rollupTargets: {} };
const now = new Date("2030-02-01T12:00:00Z");
const rule = (id: string, condition: FormatRule["condition"], style: FormatRule["style"], target: FormatRule["target"] = "row"): FormatRule => ({ id, condition, target, style });

describe("conditional formatting", () => {
  it("leaves views without rules unchanged", () => {
    expect(evaluateFormatRules(rows, undefined, ctx, now).size).toBe(0);
    expect(evaluateFormatRules(rows, [], ctx, now).size).toBe(0);
  });

  it("colors exactly the overdue rows that are not done", () => {
    const overdue = rule("overdue", { mode: "and", children: [
      { propertyId: "due", operator: "before", value: "today" },
      { propertyId: "status", operator: "is_not", value: "done" },
    ] }, { background: "red", badge: { icon: "alert", label: "Overdue" } });
    const formats = evaluateFormatRules(rows, [overdue], ctx, now);
    expect([...formats.keys()]).toEqual(["late-open"]);
    expect(formats.get("late-open")?.row).toEqual({ background: "red", badge: { icon: "alert", label: "Overdue" } });
  });

  it("gives three score ranges three styles, the first matching rule winning", () => {
    const ranges = [
      rule("low", { propertyId: "score", operator: "lt", value: 40 }, { background: "red" }),
      rule("mid", { propertyId: "score", operator: "lt", value: 70 }, { background: "yellow" }),
      rule("high", { propertyId: "score", operator: "gte", value: 70 }, { background: "green" }),
    ];
    const formats = evaluateFormatRules(rows, ranges, ctx, now);
    const shade = (id: string) => formats.get(id)?.row?.background;
    expect(rows.map(r => shade(r.id))).toEqual(["red", "yellow", "yellow", "green", "green"]);
    // Reordered, the overlapping "below 70" rule now takes the rows below 40 too.
    const reordered = evaluateFormatRules(rows, [ranges[1]!, ranges[0]!, ranges[2]!], ctx, now);
    expect(reordered.get("late-open")?.row?.background).toBe("yellow");
  });

  it("reads option names like ids, ignoring case and accents, and leaves ambiguous or unknown names unmatched", () => {
    const formatted = (value: string, operator: "is" | "is_not" = "is") =>
      [...evaluateFormatRules(rows, [rule("r", { propertyId: "status", operator, value }, { background: "green" })], ctx, now).keys()];
    expect(formatted("Done")).toEqual(["late-done", "high"]);
    expect(formatted(" done ")).toEqual(["late-done", "high"]);
    expect(formatted("DONE")).toEqual(formatted("done"));
    expect(formatted("Done", "is_not")).toEqual(["late-open", "future-open", "no-date"]);
    expect(formatted("Archived")).toEqual([]);
    const twins: DatabaseProperty = { id: "status", name: "Status", type: "select", config: { options: [{ id: "a", name: "Done", color: "gray" }, { id: "b", name: "done", color: "green" }] }, position: 2 };
    const twinCtx = { ...ctx, properties: [props[0]!, twins], rows: [row("x", { status: "a" })] };
    expect(evaluateFormatRules(twinCtx.rows, [rule("r", { propertyId: "status", operator: "is", value: "Done" }, { background: "green" })], twinCtx, now).size).toBe(1);
    expect(evaluateFormatRules(twinCtx.rows, [rule("r", { propertyId: "status", operator: "is", value: "DONE" }, { background: "green" })], twinCtx, now).size).toBe(0);
  });

  it("lets a cell rule win over the row rule for that cell", () => {
    const formats = evaluateFormatRules(rows, [
      rule("row", { propertyId: "status", operator: "is", value: "done" }, { background: "green" }),
      rule("cell", { propertyId: "score", operator: "gte", value: 100 }, { text: "purple", badge: { icon: "star" } }, { cell: "score" }),
    ], ctx, now);
    expect(formats.get("high")).toEqual({ row: { background: "green" }, cells: { score: { text: "purple", badge: { icon: "star" } } } });
    expect(formats.get("late-done")).toEqual({ row: { background: "green" }, cells: {} });
  });

  it("matches empty and computed-empty values exactly like a filter", () => {
    const condition = { propertyId: "calc", operator: "is_empty" as const };
    const formats = evaluateFormatRules(rows, [rule("empty", condition, { background: "gray" })], ctx, now);
    const filtered = applyView(ctx, { filters: [condition] }, now).map(r => r.id);
    expect([...formats.keys()]).toEqual(filtered);
    expect(filtered).toEqual(["late-done", "future-open", "no-date"]);
  });

  it("ignores and flags rules that name a deleted property", () => {
    const stale = rule("stale", { propertyId: "gone", operator: "is_not_empty" }, { background: "blue" });
    const staleCell = rule("cell", { propertyId: "score", operator: "is_not_empty" }, { background: "blue" }, { cell: "gone" });
    expect(evaluateFormatRules(rows, [stale, staleCell], ctx, now).size).toBe(0);
    expect(describeFormatRules([stale, staleCell, rule("ok", { propertyId: "score", operator: "gt", value: 0 }, { text: "red" })], props).map(r => "invalid" in r)).toEqual([true, true, false]);
  });

  it("validates rules", () => {
    const ok = rule("a", { propertyId: "score", operator: "gt", value: 1 }, { background: "red" });
    expect(formatRulesSchema.safeParse([ok]).success).toBe(true);
    expect(formatRulesSchema.safeParse([{ ...ok, style: {} }]).success).toBe(false);
    expect(formatRulesSchema.safeParse([ok, ok]).success).toBe(false);
    expect(formatRulesSchema.safeParse(Array.from({ length: 21 }, (_, i) => ({ ...ok, id: String(i) }))).success).toBe(false);
    expect(formatRulesSchema.safeParse([{ ...ok, style: { badge: { icon: "alert", label: "x".repeat(21) } } }]).success).toBe(false);
    expect(formatRulesSchema.safeParse([{ ...ok, condition: { propertyId: "rel", operator: "contains_id", value: "r1" } }]).success).toBe(false);
  });
});

describe("conditional formatting palette", () => {
  it("names the option colors", () => expect([...FORMAT_COLORS]).toEqual([...OPTION_COLORS]));

  // WCAG AA: 4.5:1 for each text color on the page and on every formatting background, in both themes.
  const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
  const vars = (block: RegExp) => Object.fromEntries([...(css.match(block)?.[1] ?? "").matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
  const light = { ...vars(/:root \{(\n {2}--nt-gray:[\s\S]*?)\}/), ...vars(/:root \{(\n {2}--fmt-gray[\s\S]*?)\}/) };
  const dark = { ...vars(/\.dark \{(\n {2}--nt-gray:[\s\S]*?)\}/), ...vars(/\.dark \{(\n {2}--fmt-gray[\s\S]*?)\}/) };
  const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
    return (x! + 0.05) / (y! + 0.05);
  };
  it.each([["light", light, "#ffffff"], ["dark", dark, "#171717"]] as const)("keeps AA contrast in the %s theme", (_, theme, page) => {
    const text = FORMAT_COLORS.map(c => theme[`fmt-${c}`]).filter(Boolean) as string[];
    expect(text).toHaveLength(FORMAT_COLORS.length);
    const backgrounds = [page, ...FORMAT_COLORS.map(c => theme[`nt-${c}-bg`]!)];
    expect(backgrounds.every(Boolean)).toBe(true);
    for (const color of text) for (const bg of backgrounds) expect(ratio(color, bg)).toBeGreaterThanOrEqual(4.5);
  });
});

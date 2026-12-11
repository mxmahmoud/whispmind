import { describe, expect, it } from "vitest";
import { applyView, applyViewOrUnavailable, isActiveFilter, type DatabaseProperty, type DatabaseRow, type ViewContext, type ViewFilter } from "@whispmind/shared";

const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
const c = "10000000-0000-4000-8000-000000000003";
const d = "10000000-0000-4000-8000-000000000004";
const databaseId = "20000000-0000-4000-8000-000000000001";
const property = (id: string, type: DatabaseProperty["type"], config: DatabaseProperty["config"] = {}): DatabaseProperty =>
  ({ id, name: id, type, config, position: 0 });
const relation = property("links", "relation", { databaseId });
const row = (id: string, links: string[] | null): DatabaseRow => ({
  id, title: id, icon: null, cover: null, coverPosition: 50, values: { links, files: null },
  createdAt: "", updatedAt: "", createdBy: null,
});
const context: ViewContext = {
  properties: [property("title", "title"), relation, property("files", "file")],
  rows: [row("one", [a]), row("two", [b]), row("both", [b, a]), row("empty", null), row("other", [d])],
  people: {}, rollupTargets: {},
  related: {
    [a]: { title: "Same", icon: null, databaseId },
    [b]: { title: "Same", icon: null, databaseId },
    [d]: { title: a, icon: null, databaseId },
  },
  relationIdentityTargets: { links: [a, b, c, d] },
};
const membership = (operator: "contains_id" | "not_contains_id", value: ViewFilter["value"] = a, propertyId = "links"): ViewFilter =>
  ({ propertyId, operator, value });
const ids = (ctx: ViewContext, filter: ViewFilter) => applyView(ctx, { filters: [filter] }).map(r => r.id);

describe("native relation identity predicates", () => {
  it("matches exact membership, independent of homonyms, UUID-like titles, order or rename", () => {
    expect(ids(context, membership("contains_id"))).toEqual(["one", "both"]);
    expect(ids(context, membership("not_contains_id"))).toEqual(["two", "empty", "other"]);
    const renamed = { ...context, related: { ...context.related, [a]: { ...context.related[a]!, title: "Renamed" } } };
    expect(ids(renamed, membership("contains_id"))).toEqual(["one", "both"]);
    expect(ids(renamed, membership("not_contains_id"))).toEqual(["two", "empty", "other"]);
  });

  it("accepts a validated live target not referenced by any row", () => {
    expect(ids(context, membership("contains_id", c))).toEqual([]);
    expect(ids(context, membership("not_contains_id", c))).toEqual(context.rows.map(r => r.id));
  });

  it("distinguishes an unavailable identity view from a valid empty result", () => {
    expect(applyViewOrUnavailable(context, { filters: [membership("contains_id", c)] })).toEqual([]);
    expect(applyViewOrUnavailable(context, { filters: [membership("not_contains_id", null)] })).toBeNull();
    expect(applyViewOrUnavailable({ ...context, relationIdentityTargets: undefined }, { filters: [membership("contains_id")] })).toBeNull();
  });

  it("preserves title-text matching and legacy incomplete filters", () => {
    expect(ids(context, { propertyId: "links", operator: "contains", value: "sam" })).toEqual(["one", "two", "both"]);
    expect(ids(context, { propertyId: "links", operator: "contains", value: a })).toEqual(["other"]);
    expect(ids(context, { propertyId: "links", operator: "not_contains", value: "same" })).toEqual(["empty", "other"]);
    expect(ids(context, { propertyId: "title", operator: "contains", value: "" })).toEqual(context.rows.map(r => r.id));
  });

  it("validates syntax and rejects unavailable identity filters before evaluating any rows or branches", () => {
    const bad = [
      membership("contains_id", null), membership("not_contains_id", "Same"),
      membership("contains_id", 1), membership("contains_id", a, "files"),
      membership("not_contains_id", a, "missing"), membership("contains_id", a, "title"),
    ];
    for (const f of bad) {
      expect(isActiveFilter(f, context)).toBe(false);
      expect(() => applyView(context, { filters: [f] })).toThrow();
    }
    const unavailable = { ...context, relationIdentityTargets: { links: [b, c, d] } };
    const f = membership("not_contains_id");
    const always = { propertyId: "title", operator: "is_not" as const, value: "absent" };
    expect(() => applyView(unavailable, { filters: [always, f], filterMode: "or" })).toThrow();
    expect(() => applyView(unavailable, { simpleFilters: [f], filters: [always] })).toThrow();
    expect(() => applyView({ ...unavailable, rows: [] }, { filters: [f] })).toThrow();
    expect(() => applyView({ ...context, relationIdentityTargets: undefined }, { filters: [f] })).toThrow();
  });

  it("treats duplicate membership and an empty array as ordinary set membership", () => {
    const duplicated = { ...context, rows: [row("duplicate", [a, a]), row("empty-array", [])] };
    expect(ids(duplicated, membership("contains_id"))).toEqual(["duplicate"]);
    expect(ids(duplicated, membership("not_contains_id"))).toEqual(["empty-array"]);
  });

  it("rejects malformed relation cells even if another OR branch would succeed", () => {
    const malformed = { ...context, rows: [{ ...context.rows[0]!, values: { links: "invalid" } }] };
    expect(() => applyView(malformed, {
      filters: [{ propertyId: "title", operator: "is_not", value: "absent" }, membership("not_contains_id")],
      filterMode: "or",
    })).toThrow("Relation filter reference unavailable.");
  });

  it("combines validated predicates with ordinary simple and advanced filters", () => {
    const exact = membership("contains_id");
    const other = { propertyId: "title", operator: "is" as const, value: "two" };
    expect(applyView(context, { filters: [exact, other], filterMode: "or" }).map(r => r.id)).toEqual(["one", "two", "both"]);
    expect(applyView(context, { simpleFilters: [exact], filters: [other], filterMode: "or" })).toEqual([]);
  });
});

describe("relation identity predicates inside filter groups", () => {
  const group = (...children: ViewFilter[]) => ({ filterGroup: { mode: "or" as const, children: [{ mode: "and" as const, children }, membership("contains_id", b)] } });

  it("evaluates nested identity predicates", () => {
    expect(applyView(context, group(membership("contains_id", a), membership("not_contains_id", b))).map(r => r.id)).toEqual(["one", "two", "both"]);
  });

  it("fails closed on an unavailable identity in any branch, even one that cannot change the result", () => {
    const unavailable = "10000000-0000-4000-8000-0000000000ff";
    expect(() => applyView(context, group(membership("contains_id", a), membership("contains_id", unavailable)))).toThrow();
    expect(applyViewOrUnavailable(context, group(membership("not_contains_id", unavailable)))).toBeNull();
    expect(applyViewOrUnavailable(context, group(membership("contains_id", a)))).not.toBeNull();
  });
});

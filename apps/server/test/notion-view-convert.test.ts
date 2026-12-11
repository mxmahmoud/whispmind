import { describe, expect, it } from "vitest";
import { applyView, type DatabaseProperty, type ViewContext } from "@whispmind/shared";
import { convertNotionView, type ViewConversionContext } from "../src/notion/view-convert.js";
import { viewFixture } from "./notion-view-fixture.js";

const properties: DatabaseProperty[] = [
  { id: "local-title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "local-score", name: "Renamed locally", type: "number", config: {}, position: 1 },
  { id: "local-status", name: "Status", type: "status", config: { options: [
    { id: "todo", name: "Todo", color: "gray", group: "todo" },
    { id: "done", name: "Done", color: "green", group: "done" },
  ] }, position: 2 },
  { id: "local-date", name: "Due", type: "date", config: {}, position: 3 },
  { id: "local-files", name: "Images", type: "file", config: {}, position: 4 },
];
const ctx: ViewConversionContext = { properties: viewFixture.properties.map((source, i) => ({ source, local: properties[i]! })) };

const nativeContext: ViewContext = {
  properties, people: {}, related: {}, rollupTargets: {},
  rows: viewFixture.rows.map(row => ({
    id: row.title, title: row.title, icon: null, cover: null, coverPosition: 0,
    createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", createdBy: null,
    values: { "local-score": row.score, "local-status": row.status },
  })),
};

describe("Notion saved view conversion", () => {
  it("maps source IDs, option IDs, explicit visibility and widths without using local names", () => {
    const v = convertNotionView(viewFixture.views[0], ctx);
    expect(v).toEqual({
      outcome: "converted", name: "Scored tasks", type: "table", issues: [],
      config: {
        filters: [{ propertyId: "local-score", operator: "gt", value: 2 }, { propertyId: "local-status", operator: "is", value: "todo" }],
        filterMode: "and", sorts: [{ propertyId: "local-score", direction: "desc" }],
        columns: [{ propertyId: "local-title", hidden: false, width: 260 }, { propertyId: "local-score", hidden: false, width: 110 }, { propertyId: "local-status", hidden: true }],
      },
    });
  });

  it("retains a gallery but omits a whole incompatible expression, not individual predicates", () => {
    const v = convertNotionView(viewFixture.views[1], ctx);
    expect(v).toMatchObject({ outcome: "degraded", type: "gallery", config: {
      sorts: [{ propertyId: "local-score", direction: "asc" }],
      columns: [{ propertyId: "local-title", hidden: false }, { propertyId: "local-score", hidden: true }],
      previewPropertyId: "local-files", showPreview: true, cardSize: "large",
    }, issues: [
      { path: "filter", reason: "unsupported_filter_expression", mayShowMoreRows: true },
      { path: "sorts.1", reason: "unsupported_sort" },
    ] });
    if (v.outcome === "omitted") throw new Error("Gallery was omitted");
    expect(v.config.filters).toBeUndefined();
    expect(JSON.stringify(v.config)).not.toContain("Missing");
  });

  it("maps the gallery's fit-image setting and reports an unknown one", () => {
    const gallery = viewFixture.views[1];
    const withFit = (cover_aspect: unknown) => convertNotionView({ ...gallery, configuration: { ...gallery.configuration, cover_aspect } }, ctx);
    const fit = withFit("contain");
    const fill = withFit("cover");
    const odd = withFit("stretch");
    if (fit.outcome === "omitted" || fill.outcome === "omitted" || odd.outcome === "omitted") throw new Error("Gallery was omitted");
    expect(fit.config.imageFit).toBe("contain");
    expect(fill.config.imageFit).toBeUndefined();
    expect(odd.config.imageFit).toBeUndefined();
    for (const v of [fit, fill]) expect(v.issues.map(i => i.path)).not.toContain("configuration");
    expect(odd.issues).toContainEqual({ path: "configuration.cover_aspect", reason: "unsupported_image_fit" });
  });

  it("converts mixed AND/OR expressions to a native filter tree on ordinary and linked tables", () => {
    const ordinary = convertNotionView({ ...viewFixture.views[3], filter: viewFixture.mixedFilter }, ctx);
    const local = convertNotionView({ ...viewFixture.views[4], filter: viewFixture.mixedFilter }, ctx);
    const tree = { mode: "and", children: [
      { propertyId: "local-score", operator: "gt", value: 2 },
      { mode: "or", children: [
        { propertyId: "local-status", operator: "is", value: "todo" },
        { propertyId: "local-score", operator: "gt", value: 7 },
      ] },
    ] };
    for (const v of [ordinary, local]) {
      expect(v).toMatchObject({ outcome: "converted", type: "table", issues: [], config: { filterGroup: tree } });
      if (v.outcome === "omitted") throw new Error("Representable table omitted");
      expect(v.config.filters).toBeUndefined();
      expect(v.config.filterMode).toBeUndefined();
      expect(v.config.simpleFilters).toBeUndefined();
    }
    if (ordinary.outcome === "omitted" || local.outcome === "omitted") throw new Error("Representable table omitted");
    // Actual native evaluator, on the already authorized fixture row set; settings stay independent per view.
    expect(applyView(nativeContext, local.config).map(r => r.title)).toEqual(viewFixture.expectedMixedRows);
    expect(applyView(nativeContext, ordinary.config).map(r => r.title)).toEqual([...viewFixture.expectedMixedRows].reverse());
    expect(ordinary.config.sorts).toEqual([{ propertyId: "local-score", direction: "desc" }]);
    expect(local.config.sorts).toEqual([{ propertyId: "local-score", direction: "asc" }]);
  });

  it("never keeps a subset of a mixed expression that has an unsupported predicate", () => {
    const v = convertNotionView({ ...viewFixture.views[0], filter: { and: [
      { property: "score", number: { greater_than: 2 } },
      { or: [{ property: "Missing", number: { greater_than: 1 } }, { property: "score", number: { greater_than: 7 } }] },
    ] } }, ctx);
    expect(v).toMatchObject({ outcome: "degraded", issues: [{ path: "filter", reason: "unsupported_filter_expression", mayShowMoreRows: true }] });
    if (v.outcome === "omitted") throw new Error("Representable table omitted");
    expect(v.config.filterGroup).toBeUndefined();
    expect(v.config.filters).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain("mixed_boolean_operators");
  });

  it("redacts private relation operands and unknown property and operator names in diagnostics", () => {
    const privateValue = "https://example.org/private-reference";
    const relation: DatabaseProperty = { id: "local-relation", name: "Related", type: "relation", config: { databaseId: "local-target" }, position: 5 };
    const extended: ViewConversionContext = { ...ctx, properties: [...ctx.properties, {
      source: { id: "relation", name: "Related", type: "relation" }, local: relation,
    }] };
    const v = convertNotionView({ ...viewFixture.views[0], filter: { or: [
      { property: "relation", relation: { contains: privateValue } },
      { property: privateValue, rich_text: { [privateValue]: privateValue } },
    ] } }, extended);
    expect(v).toMatchObject({ outcome: "degraded", issues: [{
      path: "filter", mayShowMoreRows: true, sourceConfiguration: { kind: "or", conditions: [
        { kind: "predicate", propertyId: "local-relation", operator: "contains", operand: "redacted", reason: "unavailable_relation_reference" },
        { kind: "predicate", operator: "unsupported", operand: "redacted", reason: "unresolved_property" },
      ] },
    }] });
    expect(JSON.stringify(v)).not.toContain(privateValue);
    if (v.outcome === "omitted") throw new Error("Representable table omitted");
    expect(v.config.filters).toBeUndefined();
  });

  it("maps calendar date and range independently of the gallery", () => {
    expect(convertNotionView(viewFixture.views[2], ctx)).toMatchObject({ outcome: "converted", type: "calendar",
      config: { dateProperty: "local-date", calendarMode: "week", columns: [{ propertyId: "local-title", hidden: false }, { propertyId: "local-score", hidden: true }] },
    });
  });

  it("does not infer an unsupported relation identity or silently remove active quick filters", () => {
    const v = convertNotionView({ ...viewFixture.views[0], filter: null,
      quick_filters: { score: { number: { greater_than: 2 } }, Unknown: { relation: { contains: "private-id" } } },
    }, ctx);
    expect(v).toMatchObject({ outcome: "degraded", issues: [{ path: "quick_filters", mayShowMoreRows: true }] });
    if (v.outcome === "omitted") throw new Error("Table was omitted");
    expect(v.config.simpleFilters).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain("private-id");
  });

  it("ignores inactive quick filter chips and flattens only homogeneous expressions", () => {
    const v = convertNotionView({ ...viewFixture.views[0], filter: { and: [
      { property: "score", number: { greater_than: 2 } },
      { and: [{ property: "score", number: { less_than: 8 } }] },
    ] }, quick_filters: { score: {} } }, ctx);
    expect(v).toMatchObject({ outcome: "converted", config: { filterMode: "and", filters: [
      { propertyId: "local-score", operator: "gt", value: 2 },
      { propertyId: "local-score", operator: "lt", value: 8 },
    ] } });
  });

  describe("text and relation predicates", () => {
    const local: DatabaseProperty[] = [
      { id: "t-title", name: "Name", type: "title", config: {}, position: 0 },
      { id: "t-note", name: "Note", type: "text", config: {}, position: 1 },
      { id: "t-score", name: "Score", type: "number", config: {}, position: 2 },
      { id: "t-group", name: "Group", type: "relation", config: { databaseId: "groups" }, position: 3 },
      { id: "t-link", name: "Link", type: "url", config: {}, position: 4 },
    ];
    const source = [
      { id: "title", name: "Name", type: "title" }, { id: "note", name: "Note", type: "rich_text" },
      { id: "score", name: "Score", type: "number" }, { id: "group", name: "Group", type: "relation" },
      { id: "link", name: "Link", type: "url" },
    ];
    const textCtx: ViewConversionContext = { properties: source.map((s, i) => ({ source: s, local: local[i]! })) };
    // Synthetic rows; expected names are what the source returned for the same rows and filters.
    const rows: [string, string | null, number, string[]][] = [
      ["Alpha case", "Résumé du projet", 1, ["g1"]], ["ALPHA upper", "resume sans accent", 2, []],
      ["alphabet soup", "  padded note  ", 3, ["g2"]], ["Beta only", null, 4, []], ["Gamma Alpha", "RÉSUMÉ majuscule", 5, ["g1"]],
      ["Ålpha accent", "café", 6, []], ["Delta", "cafe", 7, []], ["Edge oe", "Søren and Œuvre", 8, []],
      ["Edge sz", "Straße", 9, []], ["Edge spaces", "two  spaces", 10, []],
    ];
    const native: ViewContext = { properties: local, people: {}, related: {}, rollupTargets: {}, rows: rows.map(([title, note, score, group]) => ({
      id: title, title, icon: null, cover: null, coverPosition: 0, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", createdBy: null,
      values: { ...(note === null ? {} : { "t-note": note }), "t-score": score, ...(group.length ? { "t-group": group } : {}) },
    })) };
    const run = (filter: unknown) => {
      const v = convertNotionView({ ...viewFixture.views[0], filter, sorts: [], configuration: null }, textCtx);
      expect(v).toMatchObject({ outcome: "converted", issues: [] });
      if (v.outcome === "omitted") throw new Error("View was omitted");
      return applyView(native, v.config).map(r => r.title).sort();
    };
    const sorted = (names: string[]) => [...names].sort();

    it("matches the source result for each text operator, including case, diacritics and empty cells", () => {
      expect(run({ property: "title", title: { contains: "alpha" } })).toEqual(sorted(["Alpha case", "ALPHA upper", "alphabet soup", "Gamma Alpha", "Ålpha accent"]));
      expect(run({ property: "note", rich_text: { contains: "resume" } })).toEqual(sorted(["Alpha case", "ALPHA upper", "Gamma Alpha"]));
      expect(run({ property: "title", title: { starts_with: "ALP" } })).toEqual(sorted(["Alpha case", "ALPHA upper", "alphabet soup", "Ålpha accent"]));
      expect(run({ property: "note", rich_text: { ends_with: "note" } })).toEqual(["alphabet soup"]);
      expect(run({ property: "note", rich_text: { equals: "CAFE" } })).toEqual(sorted(["Delta", "Ålpha accent"]));
      expect(run({ property: "note", rich_text: { does_not_contain: "A" } })).toEqual(sorted(["Alpha case", "Beta only"]));
      expect(run({ and: [{ property: "note", rich_text: { does_not_equal: "resume sans accent" } }, { property: "title", title: { does_not_equal: "Delta" } }] }))
        .toEqual(sorted(rows.map(r => r[0]).filter(n => n !== "ALPHA upper" && n !== "Delta")));
      expect(run({ or: ["soren", "oeuvre", "strasse", "two spaces"].map(contains => ({ property: "note", rich_text: { contains } })) })).toEqual([]);
      expect(run({ or: ["SØREN", "ŒUVRE", "STRAẞE"].map(contains => ({ property: "note", rich_text: { contains } })) })).toEqual(sorted(["Edge oe", "Edge sz"]));
    });

    it("converts relation presence and nested text, relation and number groups", () => {
      expect(run({ property: "group", relation: { is_not_empty: true } })).toEqual(sorted(["Alpha case", "alphabet soup", "Gamma Alpha"]));
      expect(run({ property: "group", relation: { is_empty: true } })).toHaveLength(7);
      expect(run({ and: [
        { or: [{ property: "title", title: { contains: "alpha" } }, { property: "group", relation: { is_not_empty: true } }] },
        { property: "score", number: { greater_than: 1 } },
        { property: "note", rich_text: { is_not_empty: true } },
      ] })).toEqual(sorted(["ALPHA upper", "alphabet soup", "Gamma Alpha", "Ålpha accent"]));
    });

    it("keeps text predicates when only titles were shortened on import", () => {
      const v = convertNotionView({ ...viewFixture.views[0], filter: { property: "note", rich_text: { contains: "resume" } }, sorts: [], configuration: null },
        { ...textCtx, titlesTruncated: true });
      expect(v).toMatchObject({ outcome: "converted", config: { filters: [{ propertyId: "t-note", operator: "contains", value: "resume" }] } });
    });

    it("still omits unverified text operands and relation conditions as a whole", () => {
      const noRelationTarget: ViewConversionContext = { properties: textCtx.properties.map(p => p.local.id === "t-group"
        ? { ...p, local: { ...p.local, config: {} } } : p) };
      for (const [filter, context] of [
        [{ property: "title", title: { contains: " alpha" } }, textCtx],
        [{ property: "title", title: { contains: "" } }, textCtx],
        [{ property: "title", title: { contains: "x".repeat(501) } }, textCtx],
        [{ property: "link", url: { contains: "example.org" } }, textCtx],
        [{ property: "note", rich_text: { contains: "\u0301" } }, textCtx],
        [{ property: "note", rich_text: { contains: "a \u0301" } }, textCtx],
        [{ property: "note", rich_text: { contains: "하" } }, textCtx],
        [{ property: "note", rich_text: { contains: "ΟΔΟΣ" } }, textCtx],
        [{ property: "title", title: { contains: "alpha" } }, { ...textCtx, titlesTruncated: true }],
        [{ property: "group", relation: { is_not_empty: false } }, textCtx],
        [{ property: "group", relation: { is_not_empty: true } }, noRelationTarget],
        [{ and: [{ property: "title", title: { contains: "alpha" } }, { property: "group", relation: { contains: "private-id" } }] }, textCtx],
      ] as const) {
        const v = convertNotionView({ ...viewFixture.views[0], filter, sorts: [], configuration: null }, context);
        expect(v).toMatchObject({ outcome: "degraded", issues: [{ path: "filter", reason: "unsupported_filter_expression", mayShowMoreRows: true }] });
        if (v.outcome === "omitted") throw new Error("View was omitted");
        expect(v.config.filters).toBeUndefined();
        expect(v.config.filterGroup).toBeUndefined();
        expect(JSON.stringify(v)).not.toMatch(/private-id|example\.org/);
      }
    });
  });

  it("converts file presence filters, in either direction, and rejects any other file operand", () => {
    for (const [op, local] of [["is_not_empty", "is_not_empty"], ["is_empty", "is_empty"]] as const) {
      const v = convertNotionView({ ...viewFixture.views[0], filter: { and: [{ property: "files", files: { [op]: true } }] } }, ctx);
      expect(v).toMatchObject({ outcome: "converted", issues: [], config: { filterMode: "and" } });
      if (v.outcome === "omitted") throw new Error("View was omitted");
      expect(v.config.filters).toEqual([{ propertyId: "local-files", operator: local }]);
    }
    const falsy = convertNotionView({ ...viewFixture.views[0], filter: { property: "files", files: { is_not_empty: false } } }, ctx);
    expect(falsy).toMatchObject({ outcome: "degraded", issues: [{ path: "filter", reason: "unsupported_filter_expression" }] });
    const other = convertNotionView({ ...viewFixture.views[0], filter: { property: "files", files: { contains: "x" } } }, ctx);
    expect(other).toMatchObject({ outcome: "degraded", issues: [{ path: "filter", reason: "unsupported_filter_expression" }] });
  });

  it("does not mistake a 2026-03-11 status group name for an individual option", () => {
    const changed: ViewConversionContext = { properties: ctx.properties.map(p => p.source.id === "status"
      ? { ...p, source: { ...p.source, groups: [{ name: "Todo" }] } }
      : p) };
    const v = convertNotionView(viewFixture.views[0], changed);
    expect(v).toMatchObject({ outcome: "degraded", issues: [{ path: "filter", mayShowMoreRows: true }] });
    if (v.outcome === "omitted") throw new Error("Table was omitted");
    expect(v.config.filters).toBeUndefined();
  });

  it("accepts documented source property names in presentation, never a local display name", () => {
    const v = convertNotionView({ ...viewFixture.views[0], configuration: { type: "table", properties: [
      { property_id: "Score", visible: false, width: 110 },
    ] } }, ctx);
    expect(v).toMatchObject({ outcome: "converted", config: { columns: [
      { propertyId: "local-score", hidden: true, width: 110 },
    ] } });
    const unmapped = { ...ctx, sourceProperties: [...ctx.properties.map(p => p.source), { id: "Score", name: "Unavailable" }] };
    const ambiguous = convertNotionView({ ...viewFixture.views[0], configuration: { type: "table", properties: [
      { property_id: "Score", visible: false },
    ] } }, unmapped);
    expect(ambiguous).toMatchObject({ outcome: "degraded", config: { columns: [] },
      issues: [{ reason: "unresolved_or_duplicate_column" }] });
    const filtered = convertNotionView({ ...viewFixture.views[0], filter: { property: "Score", number: { greater_than: 2 } } }, unmapped);
    expect(filtered).toMatchObject({ outcome: "degraded", issues: [
      { path: "filter", reason: "unsupported_filter_expression", mayShowMoreRows: true },
      { path: "configuration.properties.1", reason: "unresolved_or_duplicate_column" },
    ] });
    if (filtered.outcome === "omitted") throw new Error("Table omitted");
    expect(filtered.config.filters).toBeUndefined();
  });

  it("prioritizes exact source IDs, rejects duplicate and local-only names, and preserves real presentation limitations", () => {
    const collision = { ...ctx, properties: [...ctx.properties, {
      source: { id: "Score", name: "Different source", type: "date" }, local: { ...properties[3]!, id: "other-date" },
    }] };
    const v = convertNotionView({ ...viewFixture.views[0], configuration: { type: "table", properties: [
      { property_id: "Score", visible: true },
      { property_id: "score", visible: false, wrap: true },
      { property_id: "score", visible: true },
      { property_id: "Renamed locally", visible: true },
    ] } }, collision);
    expect(v).toMatchObject({ outcome: "degraded", config: { columns: [
      { propertyId: "other-date", hidden: false }, { propertyId: "local-score", hidden: true },
    ] }, issues: [
      { path: "configuration.properties.1", reason: "unsupported_column_setting" },
      { path: "configuration.properties.2", reason: "unresolved_or_duplicate_column" },
      { path: "configuration.properties.3", reason: "unresolved_or_duplicate_column" },
    ] });
  });

  it("does not echo unknown configuration keys into diagnostic paths or match local names", () => {
    const v = convertNotionView({ ...viewFixture.views[0], configuration: { type: "table", properties: [
      { property_id: "Renamed locally", visible: true },
    ], "https://example.org/private": "private-value" } }, ctx);
    expect(v).toMatchObject({ outcome: "degraded", issues: [
      { path: "configuration.properties.0", reason: "unresolved_or_duplicate_column" },
      { path: "configuration", reason: "unsupported_setting" },
    ] });
    expect(JSON.stringify(v)).not.toContain("example.org");
    expect(JSON.stringify(v)).not.toContain("private-value");
  });

  it("does not infer filter or sort semantics after a local property type change", () => {
    const changed: ViewConversionContext = { properties: ctx.properties.map(p => p.source.id === "score"
      ? { ...p, local: { ...p.local, type: "text" } }
      : p) };
    const v = convertNotionView(viewFixture.views[0], changed);
    expect(v).toMatchObject({ outcome: "degraded", issues: [
      { path: "filter", mayShowMoreRows: true }, { path: "sorts.0", reason: "unsupported_sort" },
    ] });
    if (v.outcome === "omitted") throw new Error("Table was omitted");
    expect(v.config.filters).toBeUndefined();
    expect(v.config.sorts).toBeUndefined();
  });

  it("reports native width limits and never converts dashboard widgets into standalone tabs", () => {
    const v = convertNotionView({ ...viewFixture.views[0], configuration: { type: "table", properties: [
      { property_id: "score", visible: false, width: 1500 },
    ] } }, ctx);
    expect(v).toMatchObject({ outcome: "degraded", config: { columns: [{ propertyId: "local-score", hidden: true, width: 1200 }] },
      issues: [{ path: "configuration.properties.0.width", reason: "native_width_limit" }] });
    expect(convertNotionView({ ...viewFixture.views[0], dashboard_view_id: "widget-parent" }, ctx).outcome).toBe("omitted");
    expect(convertNotionView({ ...viewFixture.views[0], type: "map" }, ctx).outcome).toBe("omitted");
  });
});

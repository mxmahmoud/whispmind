import { describe, expect, it } from "vitest";
import type { DatabaseProperty } from "@whispmind/shared";
import { convertNotionView, type ViewConversionContext } from "../src/notion/view-convert.js";
import { findByPropertyId, samePropertyId } from "../src/notion/property-id.js";

// The data source schema writes property IDs URL-encoded ("Jq%3BV"), while saved views refer to the same
// properties with the raw ID ("Jq;V"). Both must resolve to the same property.
const sources = [
  { id: "title", name: "Name", type: "title" },
  { id: "Obyu", name: "Value", type: "rich_text" },
  { id: "%3ASam", name: "Notes", type: "rich_text" },
  { id: "Jq%3BV", name: "Status", type: "select", options: [{ id: "opt-a", name: "confirmed" }, { id: "opt-b", name: "candidate" }] },
  { id: "r%3DSs", name: "Reference", type: "rich_text" },
];
const locals: DatabaseProperty[] = [
  { id: "l-title", name: "Name", type: "title", config: {}, position: 0 },
  { id: "l-value", name: "Value", type: "text", config: {}, position: 1 },
  { id: "l-notes", name: "Notes", type: "text", config: {}, position: 2 },
  { id: "l-status", name: "Status", type: "select", config: { options: [
    { id: "opt-a", name: "confirmed", color: "green" }, { id: "opt-b", name: "candidate", color: "yellow" },
  ] }, position: 3 },
  { id: "l-ref", name: "Reference", type: "text", config: {}, position: 4 },
];
const ctx: ViewConversionContext = { properties: sources.map((source, i) => ({ source, local: locals[i]! })) };

const view = (overrides: Record<string, unknown>) => ({
  object: "view", id: "10000000-0000-4000-8000-0000000000aa", name: "Preferences", type: "list",
  filter: null, sorts: null, quick_filters: null, configuration: null, ...overrides,
});

describe("Notion saved view property IDs", () => {
  it("resolves a raw view reference to a property whose schema ID is URL-encoded", () => {
    const v = convertNotionView(view({
      filter: { property: "Jq;V", select: { equals: "confirmed" } },
      configuration: { type: "list", properties: [
        { property_id: "title", visible: true },
        { property_id: "Obyu", visible: true },
        { property_id: ":Sam", visible: false },
        { property_id: "Jq;V", visible: false },
        { property_id: "r=Ss", visible: false },
      ] },
    }), ctx);
    expect(v).toEqual({
      outcome: "converted", name: "Preferences", type: "list", issues: [],
      config: {
        filters: [{ propertyId: "l-status", operator: "is", value: "opt-a" }], filterMode: "and",
        columns: [
          { propertyId: "l-title", hidden: false }, { propertyId: "l-value", hidden: false },
          { propertyId: "l-notes", hidden: true }, { propertyId: "l-status", hidden: true }, { propertyId: "l-ref", hidden: true },
        ],
      },
    });
  });

  it("still keeps a different property unresolved instead of guessing", () => {
    const v = convertNotionView(view({
      filter: { property: "Jq;X", select: { equals: "confirmed" } },
      configuration: { type: "list", properties: [{ property_id: ":Nope", visible: false }] },
    }), ctx);
    expect(v).toMatchObject({ outcome: "degraded", issues: [
      { path: "filter", reason: "unsupported_filter_expression", mayShowMoreRows: true },
      { path: "configuration.properties.0", reason: "unresolved_or_duplicate_column" },
    ] });
  });

  it("does not report the informational property name of a column as an unsupported setting", () => {
    const v = convertNotionView(view({
      type: "table",
      configuration: { type: "table", properties: [
        { property_id: "title", property_name: "Name", visible: true },
        { property_id: "Jq;V", property_name: "Status", visible: true, width: 140 },
      ] },
    }), ctx);
    expect(v).toEqual({
      outcome: "converted", name: "Preferences", type: "table", issues: [],
      config: { columns: [{ propertyId: "l-title", hidden: false }, { propertyId: "l-status", hidden: false, width: 140 }] },
    });
  });

  it("still reports a genuinely unsupported column setting", () => {
    const v = convertNotionView(view({
      type: "table",
      configuration: { type: "table", properties: [{ property_id: "title", property_name: "Name", visible: true, wrap: true }] },
    }), ctx);
    expect(v).toMatchObject({ outcome: "degraded", issues: [{ path: "configuration.properties.0", reason: "unsupported_column_setting" }] });
  });
});

describe("Notion property ID lookup", () => {
  it("matches encoded and raw forms of the same ID, and nothing else", () => {
    expect(samePropertyId("Jq%3BV", "Jq;V")).toBe(true);
    expect(samePropertyId("title", "title")).toBe(true);
    expect(samePropertyId("Jq%3BV", "Jq;X")).toBe(false);
    expect(samePropertyId("%E0%A4%A", "%E0%A4%A")).toBe(true);
  });

  it("finds a rollup target by its raw ID in a map keyed by encoded schema IDs", () => {
    const columns = new Map([["EP%7Bw", "price"], ["Jq%3BV", "status"]]);
    expect(findByPropertyId(columns, "EP{w")).toBe("price");
    expect(findByPropertyId(columns, "Jq;V")).toBe("status");
    expect(findByPropertyId(columns, "Zzz")).toBeUndefined();
    expect(findByPropertyId(undefined, "Jq;V")).toBeUndefined();
  });
});

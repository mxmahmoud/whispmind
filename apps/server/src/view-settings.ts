import { z } from "zod";
import { HttpError } from "./http.js";
import { findOption } from "./property-conversion.js";
import { viewConfigSchema, allViewFilters, mapFilterGroup, isFilterGroup, VALUELESS_OPERATORS, t, type ViewFilter, type FilterGroup, type FormatRule, filterGroupLeaves, formatRuleGroup, formatRuleProperties, BODY_PREVIEW_VIEWS, ROW_LIMIT_VIEWS, type ViewConfig, type ViewType, isActiveFilter, isRelationIdentityOperator, type DatabaseProperty, type DatabaseRow } from "@whispmind/shared";

export const viewSettings = viewConfigSchema.pick({
  columns: true, calculations: true, groupHeaderCalcs: true, filters: true, filterMode: true, filterGroup: true, simpleFilters: true, sorts: true,
  groupBy: true, dateProperty: true, calendarMode: true, timelineScale: true, showPreview: true, cardSize: true, previewPropertyId: true,
  imageFit: true, previewAspect: true,
  bodyPreview: true, bodyPreviewBlocks: true, rowLimit: true, formatRules: true,
}).strict();

export function viewSettingsError(database: { properties: DatabaseProperty[]; rows: DatabaseRow[] }, settings: z.infer<typeof viewSettings>) {
  const ids = new Set(database.properties.map(p => p.id));
  const referenced: Record<string, string[]> = {
    columns: (settings.columns ?? []).map(c => c.propertyId),
    calculations: Object.keys(settings.calculations ?? {}),
    simpleFilters: (settings.simpleFilters ?? []).map(f => f.propertyId),
    filters: (settings.filters ?? []).map(f => f.propertyId),
    filterGroup: settings.filterGroup ? filterGroupLeaves(settings.filterGroup).map(f => f.propertyId) : [],
    sorts: (settings.sorts ?? []).map(s => s.propertyId),
    groupBy: settings.groupBy ? [settings.groupBy] : [],
    dateProperty: settings.dateProperty ? [settings.dateProperty] : [],
    formatRules: (settings.formatRules ?? []).flatMap(rule => formatRuleProperties(rule)),
  };
  for (const [setting, named] of Object.entries(referenced)) {
    const unknown = named.find(id => !ids.has(id));
    if (unknown === undefined) continue;
    // Its name where its id belongs, as an agent often has it.
    const meant = database.properties.find(p => p.name.toLowerCase() === unknown.toLowerCase());
    return `A view setting refers to an unknown property. ${setting}: "${unknown.slice(0, 100)}"${meant ? `, whose id is ${meant.id}` : ""}.`;
  }
  const ruleConditions = (settings.formatRules ?? []).flatMap(rule => filterGroupLeaves(formatRuleGroup(rule)));
  for (const filter of [...allViewFilters(settings), ...ruleConditions]) {
    const prop = database.properties.find(p => p.id === filter.propertyId)!;
    // A computed column without a value has no inferred filter kind yet.
    if (!isRelationIdentityOperator(filter.operator) && (prop.type === "formula" || prop.type === "rollup") && !database.rows.length) continue;
    if (!isActiveFilter(filter, database)) return `Invalid or incomplete view filter. ${filter.operator} on "${prop.name}" (${prop.type}).`;
  }
  const dateProperty = database.properties.find(p => p.id === settings.dateProperty);
  if (dateProperty && !["date", "created_time", "last_edited_time"].includes(dateProperty.type)) {
    return `The date property must contain dates. dateProperty: "${dateProperty.name}" (${dateProperty.type}).`;
  }
  return null;
}

/** Validate an explicit selection; inherited and stale settings remain dormant. */
export function validatePreviewSelection(properties: DatabaseProperty[], type: string, selection: unknown) {
  if (selection === undefined || selection === null) return;
  if (type !== "gallery" || !properties.some(p => p.id === selection && p.type === "file")) {
    throw new HttpError(400, "invalid_input", "Select a file property of the gallery database.");
  }
}

/** Validate an explicitly supplied body preview mode against the view type; saved modes stay dormant on other types. */
export function validateBodyPreview(type: string, mode: ViewConfig["bodyPreview"]) {
  if (mode === undefined || mode === "none") return;
  if (!BODY_PREVIEW_VIEWS[type as ViewType]?.includes(mode)) {
    throw new HttpError(400, "invalid_input", mode === "full" ? "Full row bodies need a list view." : "Row body excerpts need a list or gallery view.");
  }
}

/** Validate an explicitly supplied row limit against the view type; a saved limit stays dormant on other types. */
export function validateRowLimit(type: string, limit: ViewConfig["rowLimit"]) {
  if (limit === undefined || limit === null) return;
  if (!ROW_LIMIT_VIEWS.includes(type as ViewType)) throw new HttpError(400, "invalid_input", "Row limits need a table, list, gallery, board or timeline view.");
}

/**
 * Option names in filters and format rules, turned into option ids: the query API takes names, and stored conditions compare ids.
 * Ids and unknown values stay as written (a removed option's id is stale, not an error); a name shared by several options is refused.
 */
export function withOptionIds<T extends { filters?: ViewFilter[]; simpleFilters?: ViewFilter[]; filterGroup?: FilterGroup | null; formatRules?: FormatRule[] }>(
  properties: DatabaseProperty[],
  config: T,
): T {
  const leaf = (f: ViewFilter): ViewFilter => {
    const prop = properties.find(p => p.id === f.propertyId);
    if (!prop || typeof f.value !== "string" || f.value === "" || !["select", "status", "multi_select"].includes(prop.type) || VALUELESS_OPERATORS.includes(f.operator)) return f;
    const { option, ambiguous } = findOption(prop.config.options ?? [], f.value);
    if (ambiguous) throw new HttpError(400, "ambiguous_option", t("error.rollupFilterOptionAmbiguous", { property: prop.name, value: f.value }));
    return option ? { ...f, value: option.id } : f;
  };
  const node = (n: ViewFilter | FilterGroup) => (isFilterGroup(n) ? mapFilterGroup(n, leaf) : leaf(n));
  return {
    ...config,
    ...(config.filters ? { filters: config.filters.map(leaf) } : {}),
    ...(config.simpleFilters ? { simpleFilters: config.simpleFilters.map(leaf) } : {}),
    ...(config.filterGroup ? { filterGroup: mapFilterGroup(config.filterGroup, leaf) } : {}),
    ...(config.formatRules ? { formatRules: config.formatRules.map(r => ({ ...r, condition: node(r.condition) })) } : {}),
  };
}

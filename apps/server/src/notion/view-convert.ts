import {
  FILTER_GROUP_MAX_DEPTH, FILTER_GROUP_MAX_LEAVES, VIEW_TYPES, canGroupBy, foldText, isActiveFilter, isRelationIdentityValue, viewConfigSchema,
  type DatabaseProperty, type FilterGroup, type FilterNode, type FilterOperator, type ViewConfig, type ViewFilter, type ViewSort, type ViewType,
} from "@whispmind/shared";
import { samePropertyId } from "./property-id.js";

/** A verified source property and its already resolved native counterpart. */
export interface ViewPropertyBinding {
  source: { id: string; name: string; type: string; options?: readonly { id: string; name: string }[]; groups?: readonly { name: string }[] };
  local: DatabaseProperty;
}

/** Resolve only an authorized, live row of the particular native relation's target database. */
export interface ViewConversionContext {
  properties: readonly ViewPropertyBinding[];
  /** Include unmapped source properties: an unavailable ID must not resolve to another property's name. */
  sourceProperties?: readonly Pick<ViewPropertyBinding["source"], "id" | "name">[];
  relationRowId?: (property: DatabaseProperty, sourceRowId: string) => string | null;
  /** Some source row titles exceed the native title limit and were shortened: title text predicates are then not equivalent. */
  titlesTruncated?: boolean;
}

/** Bounded, sanitized source evidence for an omitted expression. This is import provenance,
 * not native view config; the authorized read projection must still enforce access. */
export type FilterEvidence =
  | { kind: "and" | "or"; conditions: FilterEvidence[] }
  | { kind: "predicate"; propertyId?: string; operator: string; operand: number | boolean | { nativeOptionId: string } | "redacted"; reason?: string }
  | { kind: "unavailable" | "truncated" };

/** Paths refer to the source view. Keep raw operands out of native view config and logs. */
export interface ViewConversionIssue {
  path: string;
  reason: string;
  mayShowMoreRows?: true;
  sourceConfiguration?: FilterEvidence;
}
export type ConvertedView =
  | { outcome: "omitted"; issues: ViewConversionIssue[] }
  | { outcome: "converted" | "degraded"; name: string; type: ViewType; config: ViewConfig; issues: ViewConversionIssue[] };

type Obj = Record<string, unknown>;
const object = (v: unknown): Obj | undefined =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Obj : undefined;
const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const unique = <T>(values: T[]): T | undefined => values.length === 1 ? values[0] : undefined;
const dateTypes = ["date", "created_time", "last_edited_time"];
const numberTypes = ["number", "currency", "percent"];
const textTypes = ["title", "text", "url", "email", "phone"];

/** Notion resolves IDs before names. A missing or ambiguous source mapping never falls back to a local name. */
function property(ctx: ViewConversionContext, key: unknown): ViewPropertyBinding | undefined {
  if (!text(key)) return undefined;
  const schema = ctx.sourceProperties ?? ctx.properties.map(p => p.source);
  const ids = schema.filter(p => samePropertyId(p.id, key));
  const source = ids.length ? unique(ids) : unique(schema.filter(p => p.name === key));
  if (!source || schema.filter(p => p.id === source.id).length !== 1) return undefined;
  return unique(ctx.properties.filter(p => p.source.id === source.id));
}

function compatibleType(p: ViewPropertyBinding): boolean {
  switch (p.source.type) {
    case "number": return numberTypes.includes(p.local.type);
    case "rich_text": return p.local.type === "text";
    case "phone_number": return p.local.type === "phone";
    case "people": return p.local.type === "person";
    case "files": return p.local.type === "file";
    default: return p.source.type === p.local.type;
  }
}

function option(p: ViewPropertyBinding, value: unknown): string | undefined {
  if (!text(value)) return undefined;
  // 2026-03-11 status equals/not-equals can also name a group. Require known group metadata
  // and a non-ambiguous individual option, rather than invent group membership semantics.
  if (p.source.type === "status" && (!p.source.groups || p.source.groups.some(g => g.name === value))) return undefined;
  const source = unique((p.source.options ?? []).filter(o => o.name === value));
  return source && unique((p.local.config.options ?? []).filter(o => o.id === source.id))?.id;
}

const numberOps: Record<string, FilterOperator> = {
  equals: "eq", does_not_equal: "neq", greater_than: "gt", less_than: "lt",
  greater_than_or_equal_to: "gte", less_than_or_equal_to: "lte",
};
const dateOps: Record<string, FilterOperator> = {
  equals: "is", before: "before", after: "after", on_or_before: "on_or_before", on_or_after: "on_or_after",
};
const optionOps: Record<string, FilterOperator> = { equals: "is", does_not_equal: "is_not" };
/** Observed in source views: case and diacritics are ignored, other letters are not folded, inner spaces are kept,
 * outer cell spaces are ignored and empty cells match the negative operators. The native text matcher does the same. */
const textOps: Record<string, FilterOperator> = {
  equals: "is", does_not_equal: "is_not", contains: "contains", does_not_contain: "not_contains",
  starts_with: "starts_with", ends_with: "ends_with",
};

/** Folded as the native matcher folds it. Refuse operands whose folding was not checked against the source
 * (Hangul decomposes into letters, Greek sigma lowers by position, the Turkish i and Arabic letters are matched more freely here)
 * or that folding would empty or trim. */
function textOperand(value: unknown): value is string {
  if (!text(value) || value.length > 500 || /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u03a3\u03c2\u03c3\u0130\u0131\u0600-\u06ff]/.test(value)) return false;
  const folded = foldText(value);
  return folded.length > 0 && folded.trim() === folded;
}

function predicate(raw: unknown, ctx: ViewConversionContext): ViewFilter | undefined {
  const f = object(raw);
  if (!f || Object.keys(f).length !== 2) return undefined;
  const p = property(ctx, f.property);
  if (!p || !compatibleType(p)) return undefined;
  const kind = Object.keys(f).find(k => k !== "property")!;
  const condition = object(f[kind]);
  if (!condition || Object.keys(condition).length !== 1 || kind !== p.source.type) return undefined;
  const [op, value] = Object.entries(condition)[0]!;
  const make = (operator: FilterOperator, v?: string | number): ViewFilter =>
    ({ propertyId: p.local.id, operator, ...(v === undefined ? {} : { value: v }) });
  const type = p.local.type;
  if (kind === "number" && numberTypes.includes(type)) {
    if ((op === "is_empty" || op === "is_not_empty") && value === true) return make(op);
    if (typeof value !== "number" || !Number.isFinite(value) || !Object.hasOwn(numberOps, op)) return undefined;
    // Imported percent values are rounded to six decimals; exact threshold semantics are not established.
    if (type === "percent") return undefined;
    return make(numberOps[op]!, value);
  }
  // Presence only holds for files stored locally: external or unavailable entries are dropped on import and reported per row.
  if (kind === "files" && type === "file" && (op === "is_empty" || op === "is_not_empty") && value === true) return make(op);
  if (kind === "checkbox" && type === "checkbox" && (op === "equals" || op === "does_not_equal") && typeof value === "boolean") {
    return make((op === "equals" ? value : !value) ? "checked" : "unchecked");
  }
  if ((kind === "select" || kind === "status" || kind === "multi_select") && type === kind) {
    if ((op === "is_empty" || op === "is_not_empty") && value === true) return make(op);
    const id = option(p, value);
    if (!id) return undefined;
    if (kind === "multi_select") return op === "contains" ? make("contains", id) : op === "does_not_contain" ? make("not_contains", id) : undefined;
    return Object.hasOwn(optionOps, op) ? make(optionOps[op]!, id) : undefined;
  }
  // Like files, references that could not be imported are dropped and reported per row.
  if (kind === "relation" && type === "relation" && p.local.config.databaseId && (op === "is_empty" || op === "is_not_empty") && value === true) return make(op);
  if (kind === "relation" && type === "relation" && p.local.config.databaseId && text(value)) {
    if (op !== "contains" && op !== "does_not_contain") return undefined;
    const rowId = ctx.relationRowId?.(p.local, value);
    return isRelationIdentityValue(rowId) ? make(op === "contains" ? "contains_id" : "not_contains_id", rowId) : undefined;
  }
  if ((textTypes.includes(type) || type === "date") && (op === "is_empty" || op === "is_not_empty") && value === true) return make(op);
  // Only title and text were checked against the source.
  if ((kind === "rich_text" || (kind === "title" && !ctx.titlesTruncated)) && Object.hasOwn(textOps, op) && textOperand(value)) return make(textOps[op]!, value);
  // Timestamp/time-zone and relative periods are not assumed equivalent.
  if (kind === "date" && type === "date" && typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Object.hasOwn(dateOps, op)) {
    const d = new Date(value);
    if (Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value) return make(dateOps[op]!, value);
  }
  return undefined;
}

/** The native evaluator ignores inactive ordinary predicates. Do not import one as a faithful filter. */
function activePredicate(raw: unknown, ctx: ViewConversionContext): ViewFilter | undefined {
  const f = predicate(raw, ctx);
  return f && isActiveFilter(f, { properties: ctx.properties.map(p => p.local), rows: [] }) ? f : undefined;
}

const sourceOperators = new Set([
  ...Object.keys(numberOps), ...Object.keys(dateOps), "is_empty", "is_not_empty", "contains", "does_not_contain",
  "starts_with", "ends_with", "past_week", "past_month", "past_year", "next_week", "next_month", "next_year",
  "equals_group", "does_not_equal_group", "this_week",
]);

/** Keep Boolean structure and known native property identities, never arbitrary source keys, text,
 * people/relation IDs, URLs or unknown operands. Unknown values are explicitly redacted, not empty. */
function filterEvidence(raw: unknown, ctx: ViewConversionContext): FilterEvidence {
  let remaining = 100;
  const visit = (value: unknown, depth: number): FilterEvidence => {
    if (--remaining < 0 || depth > 16) return { kind: "truncated" };
    const f = object(value);
    if (!f) return { kind: "unavailable" };
    const mode = Object.hasOwn(f, "and") ? "and" : Object.hasOwn(f, "or") ? "or" : null;
    if (mode) {
      const conditions = f[mode];
      if (Object.keys(f).length !== 1 || !Array.isArray(conditions) || !conditions.length) return { kind: "unavailable" };
      const children: FilterEvidence[] = [];
      for (const child of conditions.slice(0, 50)) {
        if (remaining <= 0) break;
        children.push(visit(child, depth + 1));
      }
      if (conditions.length > children.length) children.push({ kind: "truncated" });
      return { kind: mode, conditions: children };
    }
    const binding = property(ctx, f.property);
    const keys = Object.keys(f).filter(key => key !== "property");
    const kind = keys.length === 1 ? keys[0]! : "";
    const condition = object(f[kind]);
    const entry = condition && Object.keys(condition).length === 1 ? Object.entries(condition)[0] : undefined;
    const operator = entry && sourceOperators.has(entry[0]) ? entry[0] : "unsupported";
    const operand = entry?.[1];
    const compatible = !!binding && compatibleType(binding) && kind === binding.source.type && operator !== "unsupported";
    let safeOperand: number | boolean | { nativeOptionId: string } | "redacted" = "redacted";
    if (compatible && binding) {
      if ((kind === "number" && typeof operand === "number" && Number.isFinite(operand)) ||
          ((kind === "checkbox" || operator === "is_empty" || operator === "is_not_empty") && typeof operand === "boolean")) safeOperand = operand;
      else if (["select", "status", "multi_select"].includes(kind)) {
        const id = option(binding, operand);
        if (id) safeOperand = { nativeOptionId: id };
      }
    }
    const reason = activePredicate(value, ctx) ? undefined
      : !binding ? "unresolved_property"
      : !compatible ? "unsupported_condition"
      : kind === "relation" ? "unavailable_relation_reference"
      : kind === "status" ? "unsupported_status_operand"
      : "unsupported_predicate";
    return { kind: "predicate", ...(binding ? { propertyId: binding.local.id } : {}), operator,
      operand: safeOperand, ...(reason ? { reason } : {}) };
  };
  return visit(raw, 0);
}

/** Flatten only homogeneous Boolean trees; never keep a subset of a failed expression. */
function expression(raw: unknown, ctx: ViewConversionContext): { mode: "and" | "or"; filters: ViewFilter[] } | undefined {
  const f = object(raw);
  if (!f) return undefined;
  const mode = Object.hasOwn(f, "and") ? "and" : Object.hasOwn(f, "or") ? "or" : null;
  if (!mode) {
    const converted = activePredicate(raw, ctx);
    return converted ? { mode: "and", filters: [converted] } : undefined;
  }
  const walk = (node: unknown, depth: number): ViewFilter[] | undefined => {
    if (depth > 16) return undefined;
    const o = object(node);
    if (!o) return undefined;
    if (!Object.hasOwn(o, "and") && !Object.hasOwn(o, "or")) {
      const p = activePredicate(o, ctx);
      return p ? [p] : undefined;
    }
    const children = o[mode];
    if (Object.keys(o).length !== 1 || !Array.isArray(children) || !children.length || children.length > 50) return undefined;
    const out: ViewFilter[] = [];
    for (const child of children) {
      const part = walk(child, depth + 1);
      if (!part || out.length + part.length > 50) return undefined;
      out.push(...part);
    }
    return out;
  };
  const filters = walk(f, 0);
  return filters ? { mode, filters } : undefined;
}

/** Any Boolean tree of representable predicates, nested as the source nests it. Never keeps a subset of a failed expression. */
function filterTree(raw: unknown, ctx: ViewConversionContext): FilterGroup | undefined {
  let leaves = 0;
  const walk = (node: unknown, depth: number): FilterNode | undefined => {
    const o = object(node);
    if (!o) return undefined;
    const mode = Object.hasOwn(o, "and") ? "and" : Object.hasOwn(o, "or") ? "or" : null;
    if (!mode) {
      const p = activePredicate(o, ctx);
      return p && ++leaves <= FILTER_GROUP_MAX_LEAVES ? p : undefined;
    }
    const conditions = o[mode];
    if (depth > FILTER_GROUP_MAX_DEPTH || Object.keys(o).length !== 1 || !Array.isArray(conditions) || !conditions.length) return undefined;
    const children: FilterNode[] = [];
    for (const condition of conditions) {
      const child = walk(condition, depth + 1);
      if (!child) return undefined;
      children.push(child);
    }
    return { mode, children };
  };
  const root = walk(raw, 1);
  return root && "children" in root ? root : undefined;
}

/** Read-only conversion. Identity ownership, permission checks and guarded persistence belong to the importer. */
export function convertNotionView(raw: unknown, ctx: ViewConversionContext): ConvertedView {
  const issues: ViewConversionIssue[] = [];
  const note = (path: string, reason: string, broadens = false) =>
    issues.push({ path, reason, ...(broadens ? { mayShowMoreRows: true as const } : {}) });
  const v = object(raw);
  if (!v || v.object !== "view" || !text(v.id) || !text(v.name) || v.dashboard_view_id != null ||
      !(VIEW_TYPES as readonly unknown[]).includes(v.type)) {
    note("type", "unrepresentable_view");
    return { outcome: "omitted", issues };
  }
  const type = v.type as ViewType;
  const name = v.name.trim().slice(0, 100);
  if (!name) {
    note("name", "invalid_view_name");
    return { outcome: "omitted", issues };
  }
  if (name !== v.name) note("name", "native_name_limit");
  const config: ViewConfig = {};
  if (v.filter !== null) {
    const f = expression(v.filter, ctx);
    if (f) {
      config.filters = f.filters;
      config.filterMode = f.mode;
    } else {
      const tree = filterTree(v.filter, ctx);
      if (tree) config.filterGroup = tree;
      else issues.push({ path: "filter", reason: "unsupported_filter_expression", mayShowMoreRows: true,
        sourceConfiguration: filterEvidence(v.filter, ctx) });
    }
  }
  if (v.quick_filters != null) {
    const quick = object(v.quick_filters);
    const filters: ViewFilter[] = [];
    let failed = !quick;
    if (quick) for (const [key, condition] of Object.entries(quick)) {
      const c = object(condition);
      if (c && !Object.keys(c).length) continue; // A chip without criteria does not restrict rows.
      const converted = c && !Object.hasOwn(c, "property") && activePredicate({ property: key, ...c }, ctx);
      if (!converted || filters.length >= 50) { failed = true; break; }
      filters.push(converted);
    }
    if (failed) {
      const conditions = quick ? Object.entries(quick).filter(([, value]) => !object(value) || Object.keys(object(value)!).length)
        .map(([key, value]) => {
          const c = object(value);
          return c && !Object.hasOwn(c, "property") ? { property: key, ...c } : null;
        }) : null;
      issues.push({ path: "quick_filters", reason: "unsupported_quick_filter_expression", mayShowMoreRows: true,
        sourceConfiguration: filterEvidence(conditions ? { and: conditions } : null, ctx) });
    }
    else if (filters.length) config.simpleFilters = filters;
  }
  if (v.sorts !== null) {
    const sorts: ViewSort[] = [];
    if (!Array.isArray(v.sorts)) note("sorts", "invalid_sort_list");
    else for (const [i, rawSort] of v.sorts.entries()) {
      const sort = object(rawSort);
      const p = sort && property(ctx, sort.property);
      if (!p || !compatibleType(p) || !sort || (sort.direction !== "ascending" && sort.direction !== "descending") || sorts.length >= 20 ||
          ["formula", "rollup", "file", "relation", "person", "button", "plugin"].includes(p.local.type)) {
        note("sorts." + i, "unsupported_sort");
        continue;
      }
      sorts.push({ propertyId: p.local.id, direction: sort.direction === "ascending" ? "asc" : "desc" });
      if (!numberTypes.includes(p.local.type) && p.local.type !== "checkbox") note("sorts." + i, "sort_semantics_not_established");
    }
    if (sorts.length) config.sorts = sorts;
  }
  const c = object(v.configuration);
  if (v.configuration !== null && (!c || c.type !== type)) note("configuration", "invalid_configuration");
  if (c && c.type === type) {
    const known = new Set(["type", "properties"]);
    if (c.properties != null) {
      if (!Array.isArray(c.properties)) note("configuration.properties", "invalid_columns");
      else {
        const columns: NonNullable<ViewConfig["columns"]> = [];
        const seen = new Set<string>();
        for (const [i, rawColumn] of c.properties.entries()) {
          const path = "configuration.properties." + i;
          const column = object(rawColumn);
          const p = column && property(ctx, column.property_id);
          if (!column || !p || seen.has(p.local.id) || columns.length >= 500) {
            note(path, "unresolved_or_duplicate_column");
            continue;
          }
          seen.add(p.local.id);
          const converted: NonNullable<ViewConfig["columns"]>[number] = { propertyId: p.local.id };
          if (typeof column.visible === "boolean") converted.hidden = !column.visible;
          else if (column.visible != null) note(path + ".visible", "invalid_visibility");
          if (column.width != null) {
            if (type === "table" && typeof column.width === "number" && Number.isInteger(column.width) && column.width >= 0) {
              converted.width = Math.max(60, Math.min(1200, column.width));
              if (converted.width !== column.width) note(path + ".width", "native_width_limit");
            } else note(path + ".width", "unsupported_width");
          }
          if (p.local.type === "title" && columns.length) note(path, "native_title_first");
          for (const key of Object.keys(column)) {
            if (!["property_id", "property_name", "visible", "width"].includes(key) && column[key] != null) note(path, "unsupported_column_setting");
          }
          columns.push(converted);
        }
        config.columns = columns;
        if ((type === "calendar" || type === "timeline") && columns.some(col => col.hidden === false && ctx.properties.some(p => p.local.id === col.propertyId && p.local.type !== "title"))) {
          note("configuration.properties", "native_card_display_limit");
        }
      }
    }
    if (type === "table" || type === "board") {
      known.add("group_by");
      if (c.group_by != null) {
        const group = object(c.group_by);
        const p = group && property(ctx, group.property_id);
        if (group && p && compatibleType(p) && canGroupBy(p.local.type) && group.type === p.source.type) {
          config.groupBy = p.local.id;
          const equivalentMode = group.group_by === undefined ||
            (p.local.type === "status" && group.group_by === "option") ||
            (dateTypes.includes(p.local.type) && group.group_by === "month") || group.group_by === "exact";
          if (!equivalentMode || group.hide_empty_groups === true || object(group.sort)?.type !== "manual" ||
              Object.keys(group).some(k => !["type", "property_id", "group_by", "sort", "hide_empty_groups"].includes(k))) {
            note("configuration.group_by", "partial_grouping");
          }
        } else note("configuration.group_by", "unsupported_grouping");
      } else if (type === "board") note("configuration.group_by", "unresolved_board_group");
    }
    if (type === "calendar" || type === "timeline") {
      known.add("date_property_id");
      const p = property(ctx, c.date_property_id);
      if (p && compatibleType(p) && dateTypes.includes(p.local.type)) config.dateProperty = p.local.id;
      else note("configuration.date_property_id", "unresolved_date_property");
    }
    if (type === "calendar") {
      known.add("view_range");
      if (c.view_range === "week" || c.view_range === "month") config.calendarMode = c.view_range;
      else if (c.view_range != null) note("configuration.view_range", "unsupported_calendar_range");
    }
    if (type === "timeline") {
      known.add("preference");
      const preference = object(c.preference);
      const zoom = preference?.zoom_level;
      if (zoom === "day" || zoom === "week" || zoom === "month") config.timelineScale = zoom;
      else if (zoom != null) note("configuration.preference.zoom_level", "unsupported_timeline_scale");
      if (preference?.center_timestamp != null) note("configuration.preference.center_timestamp", "unsupported_timeline_center");
    }
    if (type === "gallery") {
      known.add("cover"); known.add("cover_size"); known.add("cover_aspect");
      if (c.cover_size === "small" || c.cover_size === "medium" || c.cover_size === "large") config.cardSize = c.cover_size;
      else if (c.cover_size != null) note("configuration.cover_size", "unsupported_card_size");
      // Notion's "Fit image": always the whole image. Its "cover" is left to the native default ("auto"), which
      // still fills the frame with images of the frame's orientation.
      if (c.cover_aspect === "contain") config.imageFit = "contain";
      else if (c.cover_aspect != null && c.cover_aspect !== "cover") note("configuration.cover_aspect", "unsupported_image_fit");
      if (c.cover === null) config.showPreview = false;
      else if (c.cover != null) {
        const cover = object(c.cover);
        const p = cover && property(ctx, cover.property_id);
        if (cover?.type === "property" && p?.source.type === "files" && p.local.type === "file") {
          config.showPreview = true;
          config.previewPropertyId = p.local.id;
        } else if (cover?.type === "page_cover" || cover?.type === "page_content") {
          config.showPreview = true;
          config.previewPropertyId = null;
          note("configuration.cover", "native_cover_content_fallback");
        } else note("configuration.cover", "unsupported_preview");
      }
    }
    for (const key of Object.keys(c)) if (!known.has(key) && c[key] != null) note("configuration", "unsupported_setting");
  }
  const parsed = viewConfigSchema.safeParse(config);
  if (!parsed.success) {
    // This is an internal mapping failure, not an excuse to persist an invalid view or silently drop a filter.
    note("configuration", "invalid_native_configuration");
    return { outcome: "omitted", issues };
  }
  return { outcome: issues.length ? "degraded" : "converted", name, type, config: parsed.data, issues };
}

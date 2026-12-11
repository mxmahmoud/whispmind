import { z } from "zod";
import type { DatabaseProperty, DatabaseRow, OptionColor } from "./databases.js";
import {
  activeGroup,
  filterGroupLeaves,
  filterGroupSchema,
  isFilterGroup,
  isRelationIdentityOperator,
  matchesNode,
  viewFilterSchema,
  type FilterGroup,
  type ViewContext,
  type ViewFilter,
} from "./views.js";

/** At most this many rules per view. */
export const FORMAT_RULES_MAX = 20;
/** Same names as the option colors (kept apart to avoid an import cycle; a test keeps them equal). */
export const FORMAT_COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const satisfies readonly OptionColor[];
/** Badge icons: a short fixed set, with distinct shapes so that the icon alone carries meaning. */
export const FORMAT_BADGE_ICONS = ["alert", "check", "clock", "flag", "star", "info"] as const;
export type FormatBadgeIcon = (typeof FORMAT_BADGE_ICONS)[number];
export const FORMAT_BADGE_LABEL_MAX = 20;

export interface FormatStyle {
  background?: OptionColor;
  text?: OptionColor;
  badge?: { icon: FormatBadgeIcon; label?: string };
}
/** "row": the whole row or card. `{ cell }`: one property's cell. */
export type FormatTarget = "row" | { cell: string };
export interface FormatRule {
  id: string;
  /** A filter condition or a filter group, read exactly like a view's filters. */
  condition: ViewFilter | FilterGroup;
  target: FormatTarget;
  style: FormatStyle;
}

const formatStyleSchema = z
  .object({
    background: z.enum(FORMAT_COLORS).optional(),
    text: z.enum(FORMAT_COLORS).optional(),
    badge: z.object({ icon: z.enum(FORMAT_BADGE_ICONS), label: z.string().trim().max(FORMAT_BADGE_LABEL_MAX).optional() }).strict().optional(),
  })
  .strict()
  .refine(s => !!(s.background || s.text || s.badge), { message: "A style needs a background, a text color or a badge." });

export const formatRuleSchema = z
  .object({
    id: z.string().min(1).max(64),
    condition: z.union([viewFilterSchema.strict(), filterGroupSchema]),
    target: z.union([z.literal("row"), z.object({ cell: z.string().min(1).max(64) }).strict()]),
    style: formatStyleSchema,
  })
  .strict()
  .refine(rule => !filterGroupLeaves(formatRuleGroup(rule)).some(f => isRelationIdentityOperator(f.operator)), {
    message: "Format rules can't use exact relation row conditions.",
  }) as unknown as z.ZodType<FormatRule>;

export const formatRulesSchema = z
  .array(formatRuleSchema)
  .max(FORMAT_RULES_MAX)
  .refine(rules => new Set(rules.map(r => r.id)).size === rules.length, { message: "Format rule ids must be unique." })
  .describe(
    "Conditional formatting, in order (at most 20): each rule has an id, a condition (a filter or filter group, read like the view's filters), " +
      'a target ("row", or { "cell": propertyId }) and a style (background and/or text color from the option palette, and/or a badge { icon: alert|check|clock|flag|star|info, label up to 20 characters }). ' +
      "The first matching rule wins for a target; a cell rule wins over a row rule for that cell. Rules naming a deleted property are ignored and listed with invalid: true.",
  );

/** The condition as a group, so that a single condition and a group are read the same way. */
export const formatRuleGroup = (rule: Pick<FormatRule, "condition">): FilterGroup =>
  isFilterGroup(rule.condition) ? rule.condition : { mode: "and", children: [rule.condition] };

/** Every property a rule names: its conditions and its cell target. */
export function formatRuleProperties(rule: Pick<FormatRule, "condition" | "target">): string[] {
  const ids = filterGroupLeaves(formatRuleGroup(rule)).map(f => f.propertyId);
  if (rule.target !== "row") ids.push(rule.target.cell);
  return [...new Set(ids)];
}

/** A rule naming a property the database no longer has: kept, but never applied. */
export function formatRuleInvalid(rule: Pick<FormatRule, "condition" | "target">, properties: Pick<DatabaseProperty, "id">[]): boolean {
  const ids = new Set(properties.map(p => p.id));
  return formatRuleProperties(rule).some(id => !ids.has(id));
}

/** Saved rules, read defensively: a malformed list counts as none. */
export function readFormatRules(value: unknown): FormatRule[] {
  const parsed = formatRulesSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** The rules with `invalid: true` on those that name a missing property, as the API lists them. */
export function describeFormatRules(value: unknown, properties: Pick<DatabaseProperty, "id">[]) {
  return readFormatRules(value).map(rule => (formatRuleInvalid(rule, properties) ? { ...rule, invalid: true as const } : rule));
}

/** What one row gets: the row style, and the style of each cell that has its own rule. */
export interface RowFormat {
  row?: FormatStyle;
  cells: Record<string, FormatStyle>;
}

/**
 * The formatting of each row that matches a rule. Rules apply in order: the first matching rule wins for a target.
 * A rule whose conditions are all incomplete, or that names a missing property, never matches.
 */
export function evaluateFormatRules(rows: DatabaseRow[], value: unknown, ctx: ViewContext, now = new Date()): Map<string, RowFormat> {
  const out = new Map<string, RowFormat>();
  const rules = readFormatRules(value).flatMap(rule => {
    if (formatRuleInvalid(rule, ctx.properties)) return [];
    const tree = activeGroup(formatRuleGroup(rule), ctx);
    return tree ? [{ rule, tree }] : [];
  });
  if (!rules.length) return out;
  for (const row of rows) {
    let format: RowFormat | undefined;
    for (const { rule, tree } of rules) {
      const key = rule.target === "row" ? null : rule.target.cell;
      if (key === null ? format?.row : format?.cells[key]) continue;
      let hit = false;
      try {
        hit = matchesNode(row, tree, ctx, now);
      } catch {
        // An exact relation condition whose target can't be checked here: no formatting rather than a guess.
        hit = false;
      }
      if (!hit) continue;
      format ??= { cells: {} };
      if (key === null) format.row = rule.style;
      else format.cells[key] = rule.style;
    }
    if (format) out.set(row.id, format);
  }
  return out;
}

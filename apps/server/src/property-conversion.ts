import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { columnDefault, FILTER_OPERATORS_BY_KIND, normalizeOptions, renameTemplateReference, t, type AutomationCondition, type AutomationTrigger, type ButtonStep, type CellValue, type DatabaseFormConfig, type DatabaseProperty, type FilterKind, type FormCondition, type FormQuestion, type PropertyConfig, type PropertyType, type SelectOption } from "@whispmind/shared";
import { automationRuns, automations, databaseForms, databaseProperties, databaseViews, formerColumnNames, pages, propertySnapshots } from "./db/schema.js";
import type { Db, DbLike } from "./db/index.js";
import { HttpError } from "./http.js";
import { listProperties, listRowPages, listTrashedRowPages, listUniqueConstraints, parseNumber, valueToText } from "./databases.js";
import { assertConfirmed, isHeld, propertyDependents, type PropertyDependent, type RemovalGuard } from "./property-guard.js";
import { withMergedCells, withMergedChoices, withMergedTrigger } from "./routine-steps.js";
import { assertNotConstrained, assertStillUnique } from "./unique-constraints.js";

/** The conversions an agent may ask for, by source type (the ones that keep what a person would expect). */
export const CONVERSIONS: Partial<Record<PropertyType, PropertyType[]>> = {
  text: ["select", "number"],
  select: ["text", "multi_select"],
  multi_select: ["select"],
  number: ["text"],
};

export type UnmatchedPolicy = "keep_as_option" | "clear" | "refuse";
export const SNAPSHOTS_KEPT = 5;

const COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
const SAMPLE = 50;

export interface ConversionOptions {
  mapping?: Record<string, string | number>;
  unmatched?: UnmatchedPolicy;
}

export interface ConversionPlan {
  from: PropertyType;
  to: PropertyType;
  /** The new value of every row that has one, by row id (a row missing from it ends up empty). */
  values: Map<string, CellValue>;
  config: PropertyConfig;
  /** Rows per target value that a mapping reached. */
  targets: { value: string | number; rows: number }[];
  /** Values no mapping (and no existing option) matched, with their row counts. */
  unmatched: { value: string; rows: number }[];
  unmatchedRows: number;
  /** Rows that lose values (several options become one). */
  lossy: number;
  /** Rows holding a value now. */
  rows: number;
  policy: UnmatchedPolicy;
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export function allowedConversions(type: PropertyType): PropertyType[] {
  return CONVERSIONS[type] ?? [];
}

/**
 * Plans the conversion of one column without touching anything. Throws a 400 for what it cannot do. `compared`: the
 * values the database form's conditions compare answers with; from text to select, they get an option like a cell would.
 */
export function planConversion(rows: { id: string; value: CellValue }[], from: DatabaseProperty, to: PropertyType, options: ConversionOptions, compared: string[] = []): ConversionPlan {
  if (!allowedConversions(from.type).includes(to)) {
    const allowed = Object.entries(CONVERSIONS).flatMap(([a, bs]) => bs!.map((b) => `${a} → ${b}`)).join(", ");
    throw new HttpError(400, "conversion_unsupported", `Converting ${from.type} to ${to} is not supported. Allowed: ${allowed}.`);
  }
  const mapping = options.mapping ?? {};
  if (Object.keys(mapping).length && from.type !== "text") throw new HttpError(400, "mapping_unsupported", "A mapping applies only to text properties.");
  const policy = options.unmatched ?? (to === "number" ? "refuse" : "keep_as_option");
  if (policy === "keep_as_option" && to === "number") throw new HttpError(400, "unmatched_unsupported", "Values that are not numbers cannot be kept as options: use clear (with confirm) or refuse.");
  const mapped = new Map(Object.entries(mapping).map(([k, v]) => [norm(k), v]));
  const values = new Map<string, CellValue>();
  const config: PropertyConfig = {};
  const targets = new Map<string, { value: string | number; rows: number }>();
  const unmatched = new Map<string, { value: string; rows: number }>();
  let lossy = 0;

  if (from.type === "select" || from.type === "multi_select") {
    const carried = [...(from.config.options ?? [])];
    if (to === "text") {
      for (const r of rows) {
        const text = valueToText(r.value, from);
        if (text) values.set(r.id, text);
      }
    } else {
      config.options = normalizeOptions(to, carried);
      for (const r of rows) {
        if (r.value === null || r.value === undefined) continue;
        if (to === "multi_select") values.set(r.id, [r.value as string]);
        else {
          const list = r.value as string[];
          if (!list.length) continue;
          if (list.length > 1) lossy++;
          values.set(r.id, list[0]!);
        }
      }
    }
  } else if (from.type === "number") {
    for (const r of rows) {
      const text = valueToText(r.value, from);
      if (text) values.set(r.id, text);
    }
  } else if (to === "number") {
    for (const r of rows) {
      const text = typeof r.value === "string" ? r.value.trim() : "";
      if (!text) continue;
      const hit = mapped.get(norm(text));
      const n = hit !== undefined ? (typeof hit === "number" ? hit : parseNumber(hit)) : parseNumber(text);
      if (n !== null && Number.isFinite(n)) {
        values.set(r.id, n);
        if (hit !== undefined) {
          const entry = targets.get(String(n)) ?? { value: n, rows: 0 };
          entry.rows++;
          targets.set(String(n), entry);
        }
      } else {
        const entry = unmatched.get(norm(text)) ?? { value: text, rows: 0 };
        entry.rows++;
        unmatched.set(norm(text), entry);
      }
    }
  } else {
    // Text becomes a select: one option per target of the mapping, then one per value it left out (if kept).
    const list: SelectOption[] = [];
    const byName = new Map<string, SelectOption>();
    const ensure = (name: string) => {
      const key = norm(name);
      let o = byName.get(key);
      if (!o) {
        o = { id: randomUUID().slice(0, 8), name: name.trim().slice(0, 100), color: COLORS[list.length % COLORS.length]! };
        list.push(o);
        byName.set(key, o);
      }
      return o.id;
    };
    // Targets first, in the mapping's order, so that their options come before the kept ones.
    for (const target of new Set(Object.values(mapping).map((v) => String(v).trim()).filter(Boolean))) ensure(target);
    for (const r of rows) {
      const text = typeof r.value === "string" ? r.value.trim() : "";
      if (!text) continue;
      const hit = mapped.get(norm(text));
      if (hit !== undefined && String(hit).trim()) {
        const name = String(hit).trim();
        values.set(r.id, ensure(name));
        const entry = targets.get(norm(name)) ?? { value: name, rows: 0 };
        entry.rows++;
        targets.set(norm(name), entry);
        continue;
      }
      const entry = unmatched.get(norm(text)) ?? { value: text, rows: 0 };
      entry.rows++;
      unmatched.set(norm(text), entry);
      if (policy === "keep_as_option") values.set(r.id, ensure(text));
    }
    // A target no row reached is not worth an option; a value the form's conditions compare with is, mapped or kept like a cell's.
    const used = new Set([...values.values()] as string[]);
    for (const text of compared.map((v) => v.trim()).filter(Boolean)) {
      const hit = mapped.get(norm(text));
      if (hit !== undefined && String(hit).trim()) used.add(ensure(String(hit).trim()));
      else if (policy === "keep_as_option") used.add(ensure(text));
    }
    config.options = normalizeOptions(to, list.filter((o) => used.has(o.id)));
  }
  return {
    from: from.type,
    to,
    values,
    config,
    targets: [...targets.values()],
    unmatched: [...unmatched.values()].sort((a, b) => b.rows - a.rows),
    unmatchedRows: [...unmatched.values()].reduce((n, u) => n + u.rows, 0),
    lossy,
    rows: values.size,
    policy,
  };
}

// --- A column's default value -------------------------------------------------------------------------------

/**
 * A column's settings after its type or options changed (`config`, the new ones), with `wanted` as its default value
 * when the column takes it, and none otherwise: a default it doesn't fit any more goes, and so does one on a column that
 * must stay unique (as when settings are saved, routes/databases.ts).
 */
function withDefault(db: DbLike, databaseId: string, propertyId: string, type: PropertyType, config: PropertyConfig, wanted: unknown): PropertyConfig {
  const next: PropertyConfig = { ...config };
  delete next.default;
  if (wanted === undefined || wanted === null) return next;
  if (listUniqueConstraints(db, databaseId).some((c) => c.propertyIds.includes(propertyId))) return next;
  const fit = columnDefault({ type, config: { ...next, default: wanted as PropertyConfig["default"] } });
  if (fit !== null) next.default = fit;
  return next;
}

/**
 * Settings that a conversion makes or puts back, with what is said of the column whatever its type, as it is now: where it shows
 * on the pages of rows (one hidden there, and so on public pages, stays hidden), and what it is for.
 */
function withVisibility(config: PropertyConfig, now: PropertyConfig): PropertyConfig {
  const { description: _old, ...rest } = config;
  return {
    ...rest,
    ...(now.pageVisibility ? { pageVisibility: now.pageVisibility } : {}),
    ...(now.description ? { description: now.description } : {}),
  };
}

/** A column's default as a cell of the converted column would hold it (see planConversion); null for none. */
function convertedDefault(prop: DatabaseProperty, to: PropertyType, plan: ConversionPlan, mapping: Record<string, string | number>): unknown {
  const value = columnDefault(prop);
  // A rule (the person adding the row, a day) belongs to person and date columns, which are not converted.
  if (value === null || (typeof value === "object" && !Array.isArray(value))) return null;
  if (prop.type === "select" || prop.type === "multi_select") {
    if (to === "text") return valueToText(value as CellValue, prop) || null;
    if (to === "multi_select") return [value];
    return Array.isArray(value) ? (value[0] ?? null) : null;
  }
  if (prop.type === "number") return valueToText(value as CellValue, prop) || null;
  // From text, through the mapping as the cells go.
  const text = String(value).trim();
  const hit = Object.entries(mapping).find(([k]) => norm(k) === norm(text))?.[1];
  if (to === "number") {
    const n = hit !== undefined ? (typeof hit === "number" ? hit : parseNumber(String(hit))) : parseNumber(text);
    return n !== null && Number.isFinite(n) ? n : null;
  }
  const name = hit !== undefined && String(hit).trim() ? String(hit).trim() : text;
  return plan.config.options?.find((o) => norm(o.name) === norm(name))?.id ?? null;
}

// --- Renaming a column ---------------------------------------------------------------------------------------

/** The variables {{row.…}} reads from the row itself, which come before its columns (fillTemplate takes the first match). */
const ROW_OWN_VARIABLES = new Set(["row.id", "row.title", "row.url"]);

/** Names of before that are kept of a column. */
export const FORMER_NAMES_KEPT = 10;

const rowVariable = (name: string) => `row.${name}`.toLowerCase();

/**
 * Has the steps' texts name a column as it is called now: prop("<from>") in their {{= formula}} parts, and {{row.<from>}}.
 *
 * {{row.<from>}} is matched as fillTemplate reads it: spaces around it and case don't count. It is left alone when one of the
 * `others` (the names of the other columns) has that name too, or when it is one of the row's own variables ({{row.url}}): then
 * it never read this column. It becomes {{row.<column id>}} when the name of now couldn't be read in its place (a brace, spaces
 * around it, the name of another column or of a row variable).
 */
function renameInSteps<T>(steps: T, column: { id: string; from: string; to: string }, others: readonly string[]): T {
  const { id, from, to } = column;
  const taken = new Set([...ROW_OWN_VARIABLES, ...others.map(rowVariable)]);
  const old = taken.has(rowVariable(from)) ? null : rowVariable(from);
  const readable = to !== "" && to.trim() === to && !/[{}]/.test(to) && !taken.has(rowVariable(to));
  const variable = `{{row.${readable ? to : id}}}`;
  const renameVariable = (text: string) =>
    old === null || !text.includes("{{")
      ? text
      : text.replace(/\{\{([^{}]+)\}\}/g, (whole: string, raw: string) => (raw.trim().toLowerCase() === old ? variable : whole));
  const rewrite = (value: unknown): unknown =>
    typeof value === "string"
      ? renameVariable(renameTemplateReference(value, from, to))
      : Array.isArray(value)
        ? value.map(rewrite)
        : value && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]))
          : value;
  return rewrite(steps) as T;
}

/** The last rename first, also of two in the same millisecond. */
const LAST_RENAMED = [desc(formerColumnNames.renamedAt), desc(sql`${formerColumnNames}.rowid`)];

/** Keeps a column's name of before, as currentNames needs it: the last ones only, and never the one that it gets now. */
function keepFormerName(db: DbLike, propertyId: string, oldName: string, newName: string): void {
  const column = eq(formerColumnNames.propertyId, propertyId);
  db.delete(formerColumnNames).where(and(column, inArray(formerColumnNames.name, [oldName, newName]))).run();
  db.insert(formerColumnNames).values({ propertyId, name: oldName, renamedAt: Date.now() }).run();
  const kept = db.select({ name: formerColumnNames.name }).from(formerColumnNames).where(column).orderBy(...LAST_RENAMED).limit(FORMER_NAMES_KEPT).all();
  db.delete(formerColumnNames).where(and(column, notInArray(formerColumnNames.name, kept.map((k) => k.name)))).run();
}

/** The names that the columns of a database had before, by column, the last first. */
export function formerNames(db: DbLike, databaseId: string): Map<string, string[]> {
  const names = new Map<string, string[]>();
  for (const { propertyId, name } of formerOf(db, databaseId)) names.set(propertyId, [...(names.get(propertyId) ?? []), name]);
  return names;
}

const formerOf = (db: DbLike, databaseId: string) =>
  db
    .select({ propertyId: formerColumnNames.propertyId, name: formerColumnNames.name })
    .from(formerColumnNames)
    .innerJoin(databaseProperties, eq(databaseProperties.id, formerColumnNames.propertyId))
    .where(eq(databaseProperties.databaseId, databaseId))
    .orderBy(...LAST_RENAMED)
    .all();

/** What was written, to look for names in it: a text in a formula, or in JSON, has backslashes that are no part of a name. */
const bare = (value: unknown) => JSON.stringify(value).replaceAll("\\", "").toLowerCase().replaceAll("ς", "σ");

/** Tells of a column's name whether it stands in what was written (steps, the content of a page) as {{row.…}} or as a text in quotes. */
export function namedIn(written: unknown): (name: string) => boolean {
  const text = bare(written);
  return (name) => {
    const key = bare(name).slice(1, -1);
    return [`row.${key}`, `"${key}"`, `'${key}'`, `“${key}”`, `«${key}»`].some((one) => text.includes(one));
  };
}

/**
 * Steps as they are about to run on a row, with the columns they name by a name of before named as they are called now. For the
 * steps that a rename doesn't reach: those of a button in a page, whose text no rename changes. A name that a column has now is
 * that column's; of several that had it, it is the one of the column renamed last.
 */
export function currentNames<T>(db: DbLike, databaseId: string, steps: T): T {
  const all = formerOf(db, databaseId);
  if (!all.length) return steps;
  // Most steps name none of them, and to go through all the texts for each would take its time.
  const named = namedIn(steps);
  const former = all.filter(({ name }) => named(name));
  if (!former.length) return steps;
  const columns = db.select({ id: databaseProperties.id, name: databaseProperties.name }).from(databaseProperties).where(eq(databaseProperties.databaseId, databaseId)).all();
  return former.reduce((now, { propertyId, name }) => {
    // Case counts in prop("…") and not in {{row.…}}, where renameInSteps looks at the other columns itself.
    if (columns.some((c) => c.name === name)) return now;
    const column = columns.find((c) => c.id === propertyId)!;
    return renameInSteps(now, { id: propertyId, from: name, to: column.name }, columns.flatMap((c) => (c === column ? [] : [c.name])));
  }, steps);
}

/**
 * After a column of a database is renamed, the steps that run on its rows name it by its new name (renameInSteps): those of the
 * database's automations and of its button columns (formula columns are rewritten by the rename itself). Its old name is kept for
 * the buttons in pages (currentNames). Called before the column itself is renamed. Who an automation runs as, and when it was last
 * changed, stay as they are.
 */
export function renameStepReferences(db: DbLike, databaseId: string, propertyId: string, oldName: string, newName: string): void {
  keepFormerName(db, propertyId, oldName, newName);
  const others = db
    .select({ name: databaseProperties.name })
    .from(databaseProperties)
    .where(and(eq(databaseProperties.databaseId, databaseId), ne(databaseProperties.id, propertyId)))
    .all()
    .map((p) => p.name);
  const rewrite = <T>(steps: T) => renameInSteps(steps, { id: propertyId, from: oldName, to: newName }, others);
  const changed = (before: unknown, after: unknown) => JSON.stringify(before) !== JSON.stringify(after);
  for (const a of db.select({ id: automations.id, steps: automations.steps }).from(automations).where(eq(automations.databaseId, databaseId)).all()) {
    const steps = rewrite(a.steps);
    if (changed(a.steps, steps)) db.update(automations).set({ steps }).where(eq(automations.id, a.id)).run();
  }
  for (const p of db.select().from(databaseProperties).where(and(eq(databaseProperties.databaseId, databaseId), eq(databaseProperties.type, "button"))).all()) {
    const config = p.config as PropertyConfig;
    if (!config.button) continue;
    const button = { ...config.button, steps: rewrite(config.button.steps) };
    if (changed(config.button, button)) db.update(databaseProperties).set({ config: { ...config, button } }).where(eq(databaseProperties.id, p.id)).run();
  }
}

// --- What a property is used by ----------------------------------------------------------------------------

export interface ViewReference {
  viewId: string;
  name: string;
  uses: ("filter" | "sort" | "group" | "formatRule" | "calculation")[];
}

type Json = Record<string, unknown>;
type FilterJson = { propertyId?: string; operator?: string; value?: unknown; mode?: string; children?: FilterJson[] };
const isGroup = (n: FilterJson): n is FilterJson & { children: FilterJson[] } => Array.isArray(n.children);

/** Rewrites the conditions of a tree; a leaf mapped to null goes, and so do groups left with no condition. */
export function mapConditions(node: FilterJson, edit: (leaf: FilterJson) => FilterJson | null): FilterJson | null {
  if (!isGroup(node)) return edit(node);
  const children = node.children.map((c) => mapConditions(c, edit)).filter((c): c is FilterJson => c !== null);
  return children.length ? { ...node, children } : null;
}

/** Applies `edit` to every condition of a view's settings (chips, filters, tree, format rules); returns the new settings. */
function rewriteViewConditions(config: Json, edit: (leaf: FilterJson) => FilterJson | null): { config: Json; changed: boolean } {
  const next: Json = { ...config };
  const list = (key: string) => {
    const v = config[key];
    if (!Array.isArray(v)) return;
    next[key] = (v as FilterJson[]).map((leaf) => edit(leaf)).filter((l): l is FilterJson => l !== null);
  };
  list("filters");
  list("simpleFilters");
  if (config.filterGroup && typeof config.filterGroup === "object") next.filterGroup = mapConditions(config.filterGroup as FilterJson, edit);
  if (Array.isArray(config.formatRules)) {
    next.formatRules = (config.formatRules as { condition: FilterJson }[]).map((rule) => ({ ...rule, condition: mapConditions(rule.condition, edit) ?? rule.condition }));
  }
  return { config: next, changed: JSON.stringify(next) !== JSON.stringify(config) };
}

const leavesOf = (node: FilterJson | null | undefined): FilterJson[] => (!node ? [] : isGroup(node) ? node.children.flatMap(leavesOf) : [node]);

export function viewReferences(db: Db, databaseId: string, propertyId: string): ViewReference[] {
  const out: ViewReference[] = [];
  for (const v of db.select().from(databaseViews).where(eq(databaseViews.databaseId, databaseId)).all()) {
    const c = v.config as Json;
    const uses: ViewReference["uses"] = [];
    const filters = [...((c.filters as FilterJson[]) ?? []), ...((c.simpleFilters as FilterJson[]) ?? []), ...leavesOf(c.filterGroup as FilterJson)];
    if (filters.some((f) => f.propertyId === propertyId)) uses.push("filter");
    if (((c.sorts as { propertyId: string }[]) ?? []).some((s) => s.propertyId === propertyId)) uses.push("sort");
    if (c.groupBy === propertyId) uses.push("group");
    const rules = (c.formatRules as { condition: FilterJson; target: unknown }[]) ?? [];
    if (rules.some((r) => leavesOf(r.condition).some((f) => f.propertyId === propertyId) || (r.target as { cell?: string })?.cell === propertyId)) uses.push("formatRule");
    if (c.calculations && Object.hasOwn(c.calculations as object, propertyId)) uses.push("calculation");
    if (uses.length) out.push({ viewId: v.id, name: v.name, uses });
  }
  return out;
}

const KIND_OF: Partial<Record<PropertyType, FilterKind>> = { text: "text", number: "number", select: "select", multi_select: "multi_select" };

/** How a condition on the converted column reads afterwards: kept, mapped to its sibling operator, or dropped. */
function convertCondition(leaf: FilterJson, from: PropertyType, to: PropertyType): FilterJson | null {
  if (from === "select" && to === "multi_select") {
    const operator = leaf.operator === "is" ? "contains" : leaf.operator === "is_not" ? "not_contains" : leaf.operator;
    return { ...leaf, operator };
  }
  if (from === "multi_select" && to === "select") {
    const operator = leaf.operator === "contains" ? "is" : leaf.operator === "not_contains" ? "is_not" : leaf.operator;
    return { ...leaf, operator };
  }
  // Option ids or typed text mean something else in another type: only conditions that need no value survive.
  const kind = KIND_OF[to];
  const valueless = leaf.operator === "is_empty" || leaf.operator === "is_not_empty";
  return kind && valueless && (FILTER_OPERATORS_BY_KIND[kind] as string[]).includes(leaf.operator as string) ? leaf : null;
}

// --- What the database's form asks depending on a property -------------------------------------------------

export interface FormQuestionReference {
  /** The question's column. */
  propertyId: string;
  /** As the form shows it. */
  label: string;
  /** False: its condition's value matches no answer once converted and stays as it is ("is" never holds, "is not" always does). */
  adapted: boolean;
}

/**
 * In a snapshot's views, the entry holding the database form's conditions that the conversion changed, before and
 * after, by question (its column). No view id starts with "@".
 */
const FORM_ENTRY = "@form";
/** There too: the cells as the conversion left them, by row, to tell which were changed since. Not in snapshots of before version 6.7.0. */
const CELLS_ENTRY = "@cells";

type ConditionalQuestion = FormQuestion & { condition: FormCondition };

const formOf = (db: Db, databaseId: string) => db.select({ config: databaseForms.config }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get();

/** The form's questions asked only depending on an answer to this property. */
function questionsOn(config: DatabaseFormConfig | undefined, propertyId: string): ConditionalQuestion[] {
  const questions: FormQuestion[] = config && Array.isArray(config.questions) ? config.questions : [];
  return questions.filter((q): q is ConditionalQuestion => q.condition?.propertyId === propertyId);
}

/** Whether a condition compares the answer with a value (rather than asking whether there is one). */
const comparesValue = (c: FormCondition) => (c.op === "is" || c.op === "is_not") && c.value.trim() !== "";

const sameCondition = (a: FormCondition | null | undefined, b: FormCondition | null | undefined) =>
  !a || !b ? !a && !b : a.propertyId === b.propertyId && a.op === b.op && a.value === b.value;

/** The questions asked depending on the converted property; `adapts` tells whether a condition can follow the conversion. */
function formReferences(questions: ConditionalQuestion[], properties: DatabaseProperty[], adapts: (condition: FormCondition) => boolean): FormQuestionReference[] {
  return questions.map((q) => ({ propertyId: q.propertyId, label: q.label || properties.find((p) => p.id === q.propertyId)?.name || q.propertyId, adapted: adapts(q.condition) }));
}

/** Applies `edit` to the form's conditions on this property; returns the new settings. */
function rewriteFormConditions(config: DatabaseFormConfig, propertyId: string, edit: (condition: FormCondition) => FormCondition): { config: DatabaseFormConfig; changed: boolean } {
  if (!Array.isArray(config.questions)) return { config, changed: false };
  const next = {
    ...config,
    questions: config.questions.map((q) => {
      const c = q.condition;
      return c && c.propertyId === propertyId ? { ...q, condition: edit(c) } : q;
    }),
  };
  return { config: next, changed: JSON.stringify(next) !== JSON.stringify(config) };
}

/**
 * How a form condition on the converted column reads afterwards: an option id becomes its name and back, a mapped
 * text its number. Null when its value matches nothing the converted column can hold: an option id that no longer
 * exists, a text that got no option (cleared or refused, unmapped), a text that is no number and is not mapped to one.
 */
function convertFormCondition(condition: FormCondition, from: DatabaseProperty, plan: ConversionPlan, mapping: Record<string, string | number>): FormCondition | null {
  if (!comparesValue(condition)) return condition;
  const hit = new Map(Object.entries(mapping).map(([k, v]) => [norm(k), v])).get(norm(condition.value));
  if ((from.type === "select" || from.type === "multi_select") && plan.to === "text") {
    const name = from.config.options?.find((o) => o.id === condition.value)?.name;
    return name === undefined ? null : { ...condition, value: name };
  }
  if (from.type === "text" && plan.to === "select") {
    const name = (hit !== undefined && String(hit).trim() ? String(hit) : condition.value).trim().slice(0, 100);
    const id = plan.config.options?.find((o) => norm(o.name) === norm(name))?.id;
    return id === undefined ? null : { ...condition, value: id };
  }
  if (from.type === "text" && plan.to === "number") {
    const n = hit !== undefined ? (typeof hit === "number" ? hit : parseNumber(hit)) : parseNumber(condition.value);
    if (n === null || !Number.isFinite(n)) return null;
    // A number the visitor can type is compared as typed, like before.
    return hit === undefined ? condition : { ...condition, value: String(n) };
  }
  // Ids stay the same between select and multi-select, and a number reads as its text.
  return condition;
}

// --- Dry run, apply, restore --------------------------------------------------------------------------------

export interface ConversionReport {
  dryRun: boolean;
  propertyId: string;
  from: PropertyType;
  to: PropertyType;
  rows: number;
  changedRows: number;
  targets: ConversionPlan["targets"];
  unmatched: { value: string; rows: number }[];
  unmatchedRows: number;
  unmatchedPolicy: UnmatchedPolicy;
  lossyRows: number;
  resultingOptions: number | null;
  dependents: PropertyDependent[];
  views: ViewReference[];
  /** Questions of the database's form asked depending on this property (their conditions are adapted where `adapted`). */
  formQuestions: FormQuestionReference[];
  /** Why applying would be refused, or null. */
  blocked: string | null;
  snapshotId?: string;
}

interface Run {
  report: ConversionReport;
  plan: ConversionPlan;
  rows: { id: string; props: Record<string, unknown> | null; value: CellValue }[];
  prop: DatabaseProperty;
}

function prepare(db: Db, databaseId: string, propertyId: string, to: PropertyType, options: ConversionOptions, confirm: boolean): Run {
  const properties = listProperties(db, databaseId);
  const prop = properties.find((p) => p.id === propertyId);
  if (!prop) throw new HttpError(404, "not_found", t("error.notFound"));
  if (prop.type === "title" || prop.config.role) throw new HttpError(400, "conversion_unsupported", "This property cannot be converted.");
  const pages_ = listRowPages(db, databaseId);
  const rows = pages_.map((r) => ({ id: r.id, props: r.props as Record<string, unknown> | null, value: (r.props?.[prop.id] ?? null) as CellValue }));
  const asked = questionsOn(formOf(db, databaseId)?.config, prop.id);
  // A text default gets an option from text to select, as a cell's value does; the default follows the conversion.
  const defaultText = prop.type === "text" ? columnDefault(prop) : null;
  const compared = [...asked.map((q) => q.condition).filter(comparesValue).map((c) => c.value), ...(typeof defaultText === "string" ? [defaultText] : [])];
  const plan = planConversion(rows, prop, to, options, compared);
  plan.config = withVisibility(withDefault(db, databaseId, prop.id, to, plan.config, convertedDefault(prop, to, plan, options.mapping ?? {})), prop.config);
  const dependents = propertyDependents(db, databaseId, prop);
  const views = viewReferences(db, databaseId, prop.id);
  const formQuestions = formReferences(asked, properties, (c) => convertFormCondition(c, prop, plan, options.mapping ?? {}) !== null);
  const withValue = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== "").length;
  let blocked: string | null = null;
  let uniqueIssue: string | null = null;
  try {
    assertStillUnique(db, databaseId, prop, to, plan.values, true);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    uniqueIssue = error.message;
  }
  if (uniqueIssue) blocked = uniqueIssue;
  else if (dependents.length) blocked = `Property is used by: ${dependents.map((d) => `${d.type} "${d.name}"`).join("; ")}. Update or remove them first.`;
  else if (plan.unmatchedRows && plan.policy === "refuse") blocked = `${plan.unmatched.length} value(s) have no match (${plan.unmatched.slice(0, 5).map((u) => `"${u.value}"`).join(", ")}). Add them to the mapping, or choose unmatched: keep_as_option or clear.`;
  else if (plan.unmatchedRows && plan.policy === "clear" && !confirm) blocked = `${plan.unmatchedRows} cell(s) would be cleared. Repeat with confirm: true.`;
  else if (plan.lossy && !confirm) blocked = `${plan.lossy} row(s) hold several options and would keep only the first. Repeat with confirm: true.`;
  else if (views.length && !confirm) blocked = `Views use this property (${views.map((v) => `"${v.name}": ${v.uses.join(", ")}`).join("; ")}). Their conditions are adapted or dropped; repeat with confirm: true.`;
  else if (formQuestions.length && !confirm) {
    const stuck = formQuestions.filter((q) => !q.adapted).map((q) => `"${q.label}"`);
    const except = stuck.length ? `, except those of ${stuck.join(", ")}: their value matches no answer once converted, so they stay as they are${prop.type === "text" ? " (add the value to the mapping)" : ""}` : "";
    blocked = `The form asks questions depending on this property (${formQuestions.map((q) => `"${q.label}"`).join(", ")}). Their conditions are adapted${except}; repeat with confirm: true.`;
  }
  const changed = rows.filter((r) => JSON.stringify(plan.values.get(r.id) ?? null) !== JSON.stringify(r.value ?? null)).length;
  return {
    plan,
    prop,
    rows,
    report: {
      dryRun: false,
      propertyId: prop.id,
      from: prop.type,
      to,
      rows: withValue,
      changedRows: changed,
      targets: plan.targets,
      unmatched: plan.unmatched.slice(0, SAMPLE),
      unmatchedRows: plan.unmatchedRows,
      unmatchedPolicy: plan.policy,
      lossyRows: plan.lossy,
      resultingOptions: plan.config.options ? plan.config.options.length : null,
      dependents,
      views,
      formQuestions,
      blocked,
    },
  };
}

export function dryRunConversion(db: Db, databaseId: string, propertyId: string, to: PropertyType, options: ConversionOptions, confirm: boolean): ConversionReport {
  const run = prepare(db, databaseId, propertyId, to, options, confirm);
  return { ...run.report, dryRun: true };
}

export function applyConversion(db: Db, databaseId: string, propertyId: string, to: PropertyType, options: ConversionOptions, confirm: boolean, userId: string): ConversionReport {
  const run = prepare(db, databaseId, propertyId, to, options, confirm);
  const { report, plan, rows, prop } = run;
  if (report.blocked) throw new HttpError(409, report.dependents.length ? "property_in_use" : "conversion_blocked", report.blocked);
  const snapshotId = randomUUID();
  db.transaction((tx) => {
    const cells: Json = {};
    const left: Json = {};
    for (const r of rows)
      if (r.value !== null && r.value !== undefined) {
        cells[r.id] = r.value;
        left[r.id] = plan.values.get(r.id) ?? null;
      }
    const views: Record<string, { before: Json; after: Json }> = { [CELLS_ENTRY]: { before: {}, after: left } };
    for (const ref of report.views) {
      const view = tx.select().from(databaseViews).where(eq(databaseViews.id, ref.viewId)).get();
      if (!view) continue;
      const { config, changed } = rewriteViewConditions(view.config, (leaf) => (leaf.propertyId === prop.id ? convertCondition(leaf, prop.type, to) : leaf));
      if (!changed) continue;
      views[view.id] = { before: view.config, after: config };
      tx.update(databaseViews).set({ config }).where(eq(databaseViews.id, view.id)).run();
    }
    // The form's conditions on the column follow its values; the snapshot keeps the changed ones, by question, with the views.
    const form = report.formQuestions.length ? tx.select({ config: databaseForms.config }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get() : undefined;
    if (form) {
      const { config, changed } = rewriteFormConditions(form.config, prop.id, (c) => convertFormCondition(c, prop, plan, options.mapping ?? {}) ?? c);
      if (changed) {
        const before: Json = {};
        const after: Json = {};
        config.questions.forEach((q, i) => {
          const old = form.config.questions[i]!.condition;
          if (Object.hasOwn(after, q.propertyId) || sameCondition(q.condition, old)) return;
          before[q.propertyId] = old;
          after[q.propertyId] = q.condition;
        });
        views[FORM_ENTRY] = { before, after };
        tx.update(databaseForms).set({ config, updatedAt: new Date() }).where(eq(databaseForms.databaseId, databaseId)).run();
      }
    }
    for (const r of rows) {
      const next = plan.values.get(r.id);
      const props = { ...(r.props ?? {}) } as Record<string, unknown>;
      if (next === undefined || next === null) delete props[prop.id];
      else props[prop.id] = next;
      if (JSON.stringify(props) !== JSON.stringify(r.props ?? {})) tx.update(pages).set({ props }).where(eq(pages.id, r.id)).run();
    }
    tx.update(databaseProperties).set({ type: to, config: plan.config }).where(eq(databaseProperties.id, prop.id)).run();
    tx.insert(propertySnapshots).values({ id: snapshotId, databaseId, propertyId, fromType: prop.type, fromConfig: prop.config as Json, toType: to, toConfig: plan.config as Json, cells, views, createdBy: userId }).run();
    const old = tx.select({ id: propertySnapshots.id }).from(propertySnapshots).where(eq(propertySnapshots.propertyId, propertyId)).orderBy(desc(propertySnapshots.createdAt), desc(propertySnapshots.id)).all();
    for (const o of old.slice(SNAPSHOTS_KEPT)) tx.delete(propertySnapshots).where(eq(propertySnapshots.id, o.id)).run();
  });
  return { ...report, dryRun: false, snapshotId };
}

export interface RestoreReport {
  restored: true;
  snapshotId: string;
  propertyId: string;
  type: PropertyType;
  rows: number;
  clearedRows: number;
  views: number;
  forms: number;
}

/** Puts back the latest snapshot of a column while the type and options its conversion produced are unchanged. */
export function restoreSnapshot(db: Db, databaseId: string, propertyId: string, confirm: boolean): RestoreReport {
  const prop = listProperties(db, databaseId).find((p) => p.id === propertyId);
  if (!prop) throw new HttpError(404, "not_found", t("error.notFound"));
  assertNotConstrained(db, databaseId, prop, "restoring a snapshot");
  const snap = db.select().from(propertySnapshots)
    .where(and(eq(propertySnapshots.propertyId, propertyId), eq(propertySnapshots.databaseId, databaseId)))
    .orderBy(desc(propertySnapshots.createdAt), desc(propertySnapshots.id)).limit(1).get();
  if (!snap) throw new HttpError(404, "no_snapshot", "This property has no snapshot to restore.");
  // Their order is not part of what the conversion produced: options only put in another order go back all the same.
  const byId = (options?: SelectOption[]) => JSON.stringify(options ? [...options].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) : null);
  const sameOptions = byId(prop.config.options) === byId((snap.toConfig as PropertyConfig).options);
  if (prop.type !== snap.toType || !sameOptions) {
    throw new HttpError(409, "snapshot_stale", `The property is no longer the ${snap.toType} that the conversion produced (its type or options changed), so the snapshot cannot be restored.`);
  }
  const rows = listRowPages(db, databaseId);
  const known = new Set(Object.keys(snap.cells));
  // Rows added since hold values of the converted type: they have nothing to go back to.
  const added = rows.filter((r) => !known.has(r.id) && r.props && r.props[prop.id] !== undefined && r.props[prop.id] !== null);
  // And those that held one may have got another since, which goes when the old one comes back. Where the snapshot doesn't say what the
  // conversion left, each row that was changed since counts.
  const left = snap.views[CELLS_ENTRY]?.after;
  const changed = rows.filter((r) => {
    const now = r.props?.[prop.id];
    return known.has(r.id) && isHeld(now) && (left ? JSON.stringify(now) !== JSON.stringify(left[r.id] ?? null) : r.updatedAt > snap.createdAt);
  });
  const lost = added.length + changed.length;
  if (lost && !confirm) {
    throw new HttpError(409, "rows_added", `${lost} row(s) were filled in after the conversion, or changed, and what they got since would be lost. Repeat with confirm: true if that is meant.`, { rows: lost });
  }
  let restoredViews = 0;
  let restoredForms = 0;
  db.transaction((tx) => {
    for (const r of rows) {
      const props = { ...(r.props ?? {}) } as Record<string, unknown>;
      if (known.has(r.id)) props[prop.id] = snap.cells[r.id];
      else delete props[prop.id];
      if (JSON.stringify(props) !== JSON.stringify(r.props ?? {})) tx.update(pages).set({ props }).where(eq(pages.id, r.id)).run();
    }
    tx.update(databaseProperties).set({ type: snap.fromType, config: withVisibility(snap.fromConfig as PropertyConfig, prop.config) }).where(eq(databaseProperties.id, prop.id)).run();
    // A view goes back only if nobody has changed it since the conversion.
    for (const [viewId, { before, after }] of Object.entries(snap.views)) {
      if (viewId === FORM_ENTRY || viewId === CELLS_ENTRY) continue;
      const view = tx.select().from(databaseViews).where(eq(databaseViews.id, viewId)).get();
      if (view && JSON.stringify(view.config) === JSON.stringify(after)) {
        tx.update(databaseViews).set({ config: before }).where(eq(databaseViews.id, viewId)).run();
        restoredViews++;
      }
    }
    // So does each form condition the snapshot keeps among the views, one question at a time: other changes to the form do not hold it back.
    const formEntry = snap.views[FORM_ENTRY] as { before: Record<string, FormCondition | null>; after: Record<string, FormCondition | null> } | undefined;
    const form = formEntry ? tx.select({ config: databaseForms.config }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get() : undefined;
    if (formEntry && form && Array.isArray(form.config.questions)) {
      const questions = form.config.questions.map((q) =>
        Object.hasOwn(formEntry.after, q.propertyId) && sameCondition(q.condition, formEntry.after[q.propertyId]) ? { ...q, condition: formEntry.before[q.propertyId] ?? null } : q,
      );
      if (questions.some((q, i) => q !== form.config.questions[i])) {
        tx.update(databaseForms).set({ config: { ...form.config, questions }, updatedAt: new Date() }).where(eq(databaseForms.databaseId, databaseId)).run();
        restoredForms++;
      }
    }
    tx.delete(propertySnapshots).where(eq(propertySnapshots.id, snap.id)).run();
  });
  return { restored: true, snapshotId: snap.id, propertyId, type: snap.fromType as PropertyType, rows: known.size, clearedRows: added.length, views: restoredViews, forms: restoredForms };
}

// --- Merging options ---------------------------------------------------------------------------------------

export interface MergeReport {
  propertyId: string;
  into: string;
  merged: string[];
  rows: number;
  views: number;
  forms: number;
}

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** An option named by its id or, failing that, by its name (ignoring case and accents); several matches by name are ambiguous. */
export function findOption(options: SelectOption[], key: string): { option?: SelectOption; ambiguous?: SelectOption[] } {
  const byId = options.find((o) => o.id === key);
  if (byId) return { option: byId };
  const named = options.filter((o) => o.name === key);
  const matches = named.length ? named : options.filter((o) => fold(o.name) === fold(key));
  return matches.length > 1 ? { ambiguous: matches } : { option: matches[0] };
}

export function mergeOptions(db: Db, databaseId: string, propertyId: string, from: string[], into: string, guard: RemovalGuard | null = null): MergeReport {
  const properties = listProperties(db, databaseId);
  const prop = properties.find((p) => p.id === propertyId);
  if (!prop) throw new HttpError(404, "not_found", t("error.notFound"));
  if (prop.type !== "select" && prop.type !== "multi_select") throw new HttpError(400, "merge_unsupported", "Options can be merged in select and multi-select properties.");
  const options = prop.config.options ?? [];
  // Options come by id or by name; the rest of the merge works on ids.
  const resolve = (key: string): string => {
    const { option, ambiguous } = findOption(options, key);
    if (ambiguous) throw new HttpError(400, "ambiguous_option", `Several options are named "${key}": use their ids (${ambiguous.map((o) => o.id).join(", ")}).`);
    if (!option) throw new HttpError(400, "unknown_option", `Option "${key}" does not exist in "${prop.name}". Available: ${options.map((o) => `"${o.name}" (${o.id})`).join(", ") || "none"}.`);
    return option.id;
  };
  if (!from.length) throw new HttpError(400, "merge_empty", "Name at least one option to merge.");
  const target = resolve(into);
  const sources = [...new Set(from.map(resolve))];
  if (sources.includes(target)) throw new HttpError(400, "merge_into_itself", "The target option cannot be one of the options merged into it.");
  into = target;
  const gone = new Set(sources);
  const names = (r: { props: Record<string, unknown> | null }) => {
    const v = r.props?.[prop.id];
    return prop.type === "select" ? typeof v === "string" && gone.has(v) : Array.isArray(v) && v.some((x) => gone.has(x as string));
  };
  const touched = listRowPages(db, databaseId).filter(names);
  // A row in the trash can come back, and a choice that is gone by then would be an empty cell.
  const trashed = listTrashedRowPages(db, databaseId).filter(names);
  if (touched.length) {
    const moved = new Map<string, CellValue>(touched.map((r) => {
      const v = r.props![prop.id];
      return [r.id, (prop.type === "select" ? into : [...new Set((v as string[]).map((x) => (gone.has(x) ? into : x)))]) as CellValue];
    }));
    assertStillUnique(db, databaseId, prop, prop.type, moved, false);
    const dependents = propertyDependents(db, databaseId, prop);
    if (dependents.length) throw new HttpError(409, "property_in_use", `Property is used by: ${dependents.map((d) => `${d.type} "${d.name}"`).join("; ")}. Update or remove them first.`);
  }
  if (touched.length || trashed.length) {
    // Which of them a row had can't be told afterwards.
    assertConfirmed(guard, { rows: touched.length + trashed.length, from: options.filter((o) => gone.has(o.id)).map((o) => o.name), into: options.find((o) => o.id === into)!.name });
  }
  let viewCount = 0;
  let formCount = 0;
  db.transaction((tx) => {
    for (const r of [...touched, ...trashed]) {
      const props = { ...(r.props ?? {}) } as Record<string, unknown>;
      const v = props[prop.id];
      props[prop.id] = prop.type === "select" ? into : [...new Set((v as string[]).map((x) => (gone.has(x) ? into : x)))];
      tx.update(pages).set({ props }).where(eq(pages.id, r.id)).run();
    }
    // A default naming a merged option names the target.
    const kept: PropertyConfig = { ...prop.config, options: normalizeOptions(prop.type, options.filter((o) => !gone.has(o.id))) };
    const before = prop.config.default;
    const moved = typeof before === "string" ? (gone.has(before) ? into : before) : Array.isArray(before) ? before.map((x) => (gone.has(x) ? into : x)) : before;
    tx.update(databaseProperties).set({ config: withDefault(tx, databaseId, prop.id, prop.type, kept, moved) }).where(eq(databaseProperties.id, prop.id)).run();
    // Conditions that named a merged option now name the target.
    const edit = (leaf: FilterJson): FilterJson => (leaf.propertyId === prop.id && typeof leaf.value === "string" && gone.has(leaf.value) ? { ...leaf, value: into } : leaf);
    for (const view of tx.select().from(databaseViews).where(eq(databaseViews.databaseId, databaseId)).all()) {
      const { config, changed } = rewriteViewConditions(view.config, edit);
      const groups = Array.isArray(config.collapsedGroups) ? [...new Set((config.collapsedGroups as string[]).map((g) => (view.config.groupBy === prop.id && gone.has(g) ? into : g)))] : null;
      const next = groups && JSON.stringify(groups) !== JSON.stringify(config.collapsedGroups) ? { ...config, collapsedGroups: groups } : config;
      if (changed || next !== config) {
        tx.update(databaseViews).set({ config: next }).where(eq(databaseViews.id, view.id)).run();
        viewCount++;
      }
    }
    // So do the form's questions asked on a merged option.
    const form = tx.select({ config: databaseForms.config }).from(databaseForms).where(eq(databaseForms.databaseId, databaseId)).get();
    if (form) {
      const { config, changed } = rewriteFormConditions(form.config, prop.id, (c) => (gone.has(c.value) ? { ...c, value: into } : c));
      if (changed) {
        tx.update(databaseForms).set({ config, updatedAt: new Date() }).where(eq(databaseForms.databaseId, databaseId)).run();
        formCount++;
      }
    }
    // And the routines that look for each kind in this column, go by what it says of an entry, wait for one of its choices or have a
    // condition on it: also those of another database, and of a person. As when a column is renamed, who they run as and when they were
    // last changed stay as they are.
    const naming = tx.select().from(automations).where(sql`instr(${automations.steps} || ${automations.trigger} || coalesce(${automations.conditions}, ''), ${prop.id}) > 0`).all();
    for (const a of naming) {
      const steps = Array.isArray(a.steps) ? withMergedChoices(a.steps as ButtonStep[], prop.id, gone, into) : a.steps;
      const trigger = withMergedTrigger(a.trigger as AutomationTrigger, prop.id, options.filter((o) => gone.has(o.id)), into);
      const conditions = Array.isArray(a.conditions)
        ? (a.conditions as AutomationCondition[]).map((c) => (c?.type === "row" && c.filter ? { ...c, filter: mapConditions(c.filter as FilterJson, edit) } : c))
        : a.conditions;
      if (JSON.stringify([steps, trigger, conditions]) !== JSON.stringify([a.steps, a.trigger, a.conditions]))
        tx.update(automations).set({ steps, trigger, conditions }).where(eq(automations.id, a.id)).run();
    }
    // What such a routine found and still waits for an OK keeps its kind too.
    const waiting = tx.select({ id: automationRuns.id, held: automationRuns.held }).from(automationRuns).where(and(eq(automationRuns.status, "held"), sql`instr(${automationRuns.held}, ${prop.id}) > 0`)).all();
    for (const { id, held } of waiting) if (held) tx.update(automationRuns).set({ held: { ...held, ai: withMergedCells(held.ai, prop.id, gone, into) } }).where(eq(automationRuns.id, id)).run();
  });
  return { propertyId, into, merged: sources, rows: touched.length + trashed.length, views: viewCount, forms: formCount };
}

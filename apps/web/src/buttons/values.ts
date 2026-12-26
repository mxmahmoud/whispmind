import {
  evaluateFormula,
  FormulaError,
  formulaReferences,
  makeDate,
  parseCalcVariable,
  parseFormula,
  t,
  toFormulaResult,
  uniqueIdText,
  type ButtonStep,
  type DatabaseProperty,
  type FormField,
  type FormulaNode,
  type MessageKey,
} from "@whispmind/shared";

/*
 * The values that steps take from elsewhere, by their names: how a text with {{values}} is read and written, what each is
 * called, what is wrong with it, and calculations with a date. No React and no page here, so all of it can be tested alone.
 *
 * What is stored is the text with its braces, and it stays as it is: a name is only ever how a value is shown.
 */

/** The groups of the list, in its order. */
export const VALUE_GROUPS = ["ai", "made", "row", "form", "date", "page", "person", "weather", "calculation"] as const;
export type ValueGroup = (typeof VALUE_GROUPS)[number];

/** A value that a field can take. */
export interface ValueOffer {
  /** What stands between the braces. */
  name: string;
  label: string;
  group: ValueGroup;
  /** What would be written, for example. */
  example?: string;
  /** Understood, but only offered in the fields that ask for it. */
  hidden?: true;
  /** Known by its name, though nothing gives it here: it stays empty. */
  missing?: true;
  /** Another name to find it by in the list. */
  also?: string;
  /** The column whose value it is. */
  column?: DatabaseProperty;
  /** On the name of the entry: that entry was just removed, so nothing can be worked out from it. */
  removed?: true;
  /** On the name of the entry: what its columns were called before is told to those who may edit the database, not to this person. */
  formerUnknown?: true;
}

/* ---------- A text and its values ---------- */

export type Part = { text: string } | { raw: string };

/** Splits a text at its values, as fillTemplate finds them. `raw` is the value with its braces, as it is written. */
export function read(text: string): Part[] {
  const parts: Part[] = [];
  let from = 0;
  for (const match of text.matchAll(/\{\{[^{}]+\}\}/g)) {
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push({ raw: match[0] });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** The text again, letter for letter. */
export const write = (parts: readonly Part[]): string => parts.map((part) => ("raw" in part ? part.raw : part.text)).join("");

/** What stands between the braces, without the spaces around it. */
export const nameIn = (raw: string): string => raw.slice(2, -2).trim();
/** The formula of a calculation, or null for a value that has a name. */
export const formulaIn = (raw: string): string | null => (nameIn(raw).startsWith("=") ? nameIn(raw).slice(1).trim() : null);
export const inBraces = (name: string): string => `{{${name}}}`;
export const formulaRaw = (expression: string): string => inBraces(`= ${expression.trim()}`);

/* ---------- Names ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minuteOf = (d: Date) => `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** What the values are called that every step knows. */
const NAMES: Record<string, { key: MessageKey; group: ValueGroup; clicked?: MessageKey; hidden?: true }> = {
  today: { key: "value.today", group: "date" },
  now: { key: "value.now", group: "date" },
  user: { key: "value.userName", group: "person", clicked: "value.clickerName" },
  "user.email": { key: "value.userEmail", group: "person", clicked: "value.clickerEmail" },
  me: { key: "value.you", group: "person", clicked: "value.clicker", hidden: true },
  "page.title": { key: "value.pageTitle", group: "page" },
  "page.url": { key: "value.pageUrl", group: "page" },
  "page.id": { key: "value.pageId", group: "page", hidden: true },
  "row.title": { key: "value.entryName", group: "row" },
  "row.url": { key: "value.entryUrl", group: "row", hidden: true },
  "row.id": { key: "value.entryId", group: "row", hidden: true },
  "created.title": { key: "value.createdTitle", group: "made" },
  "created.url": { key: "value.createdUrl", group: "made" },
  "created.id": { key: "value.createdId", group: "made", hidden: true },
  "ai.text": { key: "value.aiText", group: "ai" },
  "ai.count": { key: "value.aiCount", group: "ai" },
  "ai.sources": { key: "value.aiSources", group: "ai" },
  result: { key: "value.result", group: "made" },
  "weather.summary": { key: "value.weatherSummary", group: "weather" },
  "weather.max": { key: "value.weatherMax", group: "weather" },
  "weather.min": { key: "value.weatherMin", group: "weather" },
  "weather.date": { key: "value.weatherDay", group: "weather" },
  "weather.place": { key: "value.weatherPlace", group: "weather" },
};
/** Understood by every step that has what they are about, and only offered where a field asks for them. */
export const HIDDEN_NAMES = Object.keys(NAMES).filter((name) => NAMES[name]!.hidden);

const PREFIXES: [prefix: string, group: ValueGroup][] = [
  ["ai.field.", "ai"],
  ["ai.", "ai"],
  ["row.", "row"],
  ["form.", "form"],
  ["created.", "made"],
  ["page.", "page"],
  ["user.", "person"],
  ["weather.", "weather"],
];

/** A value by its name alone. `clicked`: in a button, which runs as whoever clicks it. `rows`: the AI step adds entries. */
export function offerOf(name: string, { clicked = false, rows = false, now = new Date() }: { clicked?: boolean; rows?: boolean; now?: Date } = {}): ValueOffer {
  const known = Object.hasOwn(NAMES, name.toLowerCase()) ? NAMES[name.toLowerCase()] : undefined;
  if (!known) {
    const [prefix, group] = PREFIXES.find(([start]) => name.toLowerCase().startsWith(start)) ?? ["", "calculation"];
    return { name, label: name.slice(prefix.length) || name, group };
  }
  const key = rows && name === "ai.text" ? "value.aiRows" : (clicked && known.clicked) || known.key;
  const example =
    name === "today" || name === "weather.date"
      ? dayOf(now)
      : name === "now"
        ? minuteOf(now)
        : name === "result"
          ? t("routine.result.rows", { count: 3, place: t("value.examplePlace") })
          : undefined;
  return { name, label: t(key), group: known.group, ...(example ? { example } : {}), ...(known.hidden ? { hidden: true } : {}) };
}

export const asOffers = (names: readonly (string | ValueOffer)[]): ValueOffer[] => names.map((one) => (typeof one === "string" ? offerOf(one) : one));

/** What a column's cell is written as, for example: by its type, never from what the database holds. */
function exampleOf({ type, config }: DatabaseProperty, now: Date): string | undefined {
  switch (type) {
    case "number":
    case "currency":
    case "percent":
      return "12.5";
    case "date":
      return dayOf(now);
    case "checkbox":
      return "true";
    case "select":
    case "status":
      return config.options?.[0]?.name;
    case "multi_select":
      return config.options?.slice(0, 2).map((o) => o.name).join(", ") || undefined;
    case "unique_id":
      return uniqueIdText({ config }, 12);
    default:
      return undefined;
  }
}

/** Names that {{row.…}} gives to the entry itself, before its columns. */
const OF_THE_ENTRY = ["id", "title", "url"];
const isComputed = ({ type }: DatabaseProperty) => type === "formula" || type === "rollup";

/** A column as a formula names it: quotes and backslashes in its name are escaped, as the formula reader expects them. */
export const columnInFormula = (name: string): string => `prop("${name.replace(/[\\"]/g, "\\$&")}")`;

/**
 * The values of an entry's columns. The cell of a formula or rollup column holds nothing, so that {{row.<name>}} would always
 * be empty: such a column is worked out by a formula, which a brace in the name would end. The others go by their name, and by
 * their id where the name would be read as something else.
 */
export function columnOffers(properties: readonly DatabaseProperty[], { removed = false, now = new Date() }: { removed?: boolean; now?: Date } = {}): ValueOffer[] {
  return properties.flatMap((column): ValueOffer[] => {
    const { name, id } = column;
    const base = { label: name, group: "row", column } as const;
    if (column.type === "button") return [{ ...base, name: `row.${name}`, hidden: true }];
    if (isComputed(column)) {
      const cell: ValueOffer = { ...base, name: `row.${name}`, hidden: true };
      return removed || /[{}]/.test(name) ? [cell] : [{ ...base, name: `= ${columnInFormula(name)}` }, cell];
    }
    // The name of the entry, which the list has already.
    if (column.type === "title") return [{ ...base, name: `row.${name}`, hidden: true }];
    const key = name.toLowerCase();
    const alone = !OF_THE_ENTRY.includes(key) && !properties.some((other) => other !== column && other.name.toLowerCase() === key);
    const readable = alone && name === name.trim() && !/[{}]/.test(name);
    const example = exampleOf(column, now);
    return [{ ...base, name: `row.${readable ? name : id}`, ...(example ? { example } : {}) }];
  });
}

/* ---------- What a value is, and what is wrong with it ---------- */

export interface ValueContext {
  /** All that is known here, also what is only understood. */
  offers: readonly ValueOffer[];
  /** The only values the field takes. */
  only?: readonly string[] | null;
  /** Values the field takes on top of the others. */
  extra?: readonly string[];
  now?: Date;
}

export type ValueState =
  | "ok"
  /** A column, or a field of the form, that isn't there. */
  | "gone"
  | "goneAnswer"
  /** A column that isn't there under this name, for somebody who isn't told whether it was called so before. */
  | "unsure"
  /** A value of the entry, where the steps have none. */
  | "noRow"
  /** The cell of a column that is worked out. */
  | "computed"
  /** What a step or a condition gives, where none does. */
  | "notGiven"
  /** Known, but not taken by this field. */
  | "notHere"
  | "unknown"
  | "badFormula";

export interface Shown {
  label: string;
  state: ValueState;
  group: ValueGroup;
  example?: string;
  /** What can't be read in a calculation. */
  problem?: string;
  /** `computed`: what to put there instead, with its braces. */
  instead?: string;
}

const columnsIn = (offers: readonly ValueOffer[]) => [...new Set(offers.flatMap((o) => o.column ?? []))];
const entryIn = (offers: readonly ValueOffer[]) => offers.find((o) => o.name === "row.title");

/** The column that {{row.<name>}} reads: by its name of now, its id, or a name it had before. */
function columnNamed(columns: readonly DatabaseProperty[], name: string): DatabaseProperty | undefined {
  const key = name.toLowerCase();
  return (
    columns.find((c) => c.name.toLowerCase() === key) ??
    columns.find((c) => c.id.toLowerCase() === key) ??
    columns.find((c) => c.formerNames?.some((former) => former.toLowerCase() === key))
  );
}

/** What is wrong with a formula as it is typed, in words; null when nothing is. `columns`: null while they aren't known. */
export function formulaProblem(expression: string, columns: readonly DatabaseProperty[] | null, formerToo = false): string | null {
  if (!expression.trim()) return null;
  try {
    const names = formulaReferences(parseFormula(expression));
    if (!columns) return null;
    // A name of before is read as the one of now, unless a brace in that would end the calculation.
    const unknown = names.find((n) => !columns.some((c) => c.name === n || (formerToo && !/[{}]/.test(c.name) && c.formerNames?.includes(n))));
    return unknown === undefined ? null : t("formula.error.unknownColumn", { name: unknown });
  } catch (e) {
    if (e instanceof FormulaError) return e.position !== undefined ? t("formula.error.atChar", { message: e.message, position: e.position + 1 }) : e.message;
    throw e;
  }
}

function shownFormula(expression: string, { offers, now = new Date() }: ValueContext): Shown {
  const entry = entryIn(offers);
  const columns = columnsIn(offers);
  const current = (name: string) => (columns.find((c) => c.name === name) ?? columns.find((c) => c.formerNames?.includes(name)))?.name ?? name;
  const calculation = readCalculation(expression);
  const alone = columnAlone(expression);
  const label = alone !== null ? current(alone) : calculation ? calculationLabel(calculation, current) : t("value.calc");
  const base = { label, group: alone !== null ? "row" : "calculation" } as const;
  const problem = expression ? formulaProblem(expression, null) : t("formula.error.empty");
  if (problem) return { ...base, state: "badFormula", problem };
  const names = formulaReferences(parseFormula(expression));
  if (names.length && !entry) return { ...base, state: "noRow" };
  if (entry?.removed) return { ...base, state: "badFormula", problem: t("button.noRow") };
  // While the columns load, or when they can't be: nothing is wrong that is known of.
  const missing = columns.length ? formulaProblem(expression, columns, true) : null;
  if (missing && entry?.formerUnknown) return { ...base, state: "unsure" };
  if (missing) return alone !== null ? { ...base, state: "gone" } : { ...base, state: "badFormula", problem: missing };
  const example = calculation ? calculationExample(calculation, now) : undefined;
  return { ...base, state: "ok", ...(example ? { example } : {}) };
}

/** What a value is called, and whether anything will be written in its place. `raw`: with its braces, as it is written. */
export function shown(raw: string, context: ValueContext): Shown {
  const { offers, only, extra = [] } = context;
  const expression = formulaIn(raw);
  if (expression !== null) {
    const formula = shownFormula(expression, context);
    return only ? { ...formula, state: "notHere" } : formula;
  }
  const name = nameIn(raw);
  const key = name.toLowerCase();
  const same = (one: string) => one.toLowerCase() === key;
  const known = offers.find((o) => same(o.name)) ?? (extra.some(same) || only?.some(same) ? offerOf(key) : undefined);
  const guessed = known ?? offerOf(Object.hasOwn(NAMES, key) ? key : name);
  const as = (state: ValueState, more: Partial<Shown> = {}): Shown => ({
    label: guessed.label || t("value.calc"),
    group: guessed.group,
    state,
    ...(state === "ok" && guessed.example ? { example: guessed.example } : {}),
    ...more,
  });
  if (only && !only.some(same)) return as("notHere");
  if (key.startsWith("row.")) {
    const entry = entryIn(offers);
    if (!entry) return as("noRow");
    if (OF_THE_ENTRY.some((own) => key === `row.${own}`)) return as("ok");
    const columns = columnsIn(offers);
    if (!columns.length) return as("ok");
    const column = columnNamed(columns, name.slice("row.".length));
    if (!column) return as(entry.formerUnknown ? "unsure" : "gone");
    const label = column.name;
    if (column.type === "button") return as("unknown", { label });
    if (!isComputed(column)) return as("ok", { label, example: exampleOf(column, context.now ?? new Date()) });
    const instead = entry.removed || /[{}]/.test(label) ? undefined : inBraces(`= ${columnInFormula(label)}`);
    return as("computed", { label, instead });
  }
  if (known) return as(known.missing ? "notGiven" : "ok");
  if (key.startsWith("form.")) return as("goneAnswer");
  // An AI step gives these whatever its result is, empty where it has none.
  if ((key === "ai.count" || key === "ai.sources") && offers.some((o) => o.name === "ai.text")) return as("ok");
  if (key.startsWith("calc."))
    return parseCalcVariable(name)
      ? as("ok", { label: t("value.calcView"), group: "calculation" })
      : as("badFormula", { label: t("value.calcView"), group: "calculation", problem: t("button.calcBad", { name }) });
  const given = guessed.group === "ai" || guessed.group === "made" || guessed.group === "weather";
  return as(given && (Object.hasOwn(NAMES, key) || key.startsWith("ai.field.")) ? "notGiven" : "unknown");
}

/** What to say of a value that isn't as it should be; null for one that is. */
export function wrongWith({ state, label, problem }: Shown): string | null {
  return state === "ok" ? null : state === "badFormula" ? t("value.badFormula", { problem: problem ?? "" }) : t(`value.${state}`, { name: label });
}

/** What a screen reader says of a value. */
export const saidAs = ({ label, state }: Shown): string =>
  t(state === "ok" ? "value.said" : state === "gone" || state === "goneAnswer" ? "value.saidMissing" : state === "unsure" ? "value.saidUnsure" : "value.saidWrong", { name: label });

/* ---------- The list ---------- */

/** What two texts are compared by: capitals and accents don't count. */
const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const groupName = (group: ValueGroup): string => t(`value.group.${group}`);

/** The offers in the order of the list, by group. */
export const grouped = (offers: readonly ValueOffer[]): ValueOffer[] => VALUE_GROUPS.flatMap((group) => offers.filter((o) => o.group === group));

/** The offers that hold every word, in the name or in the group's: first those whose name starts with what was typed. */
export function search(offers: readonly ValueOffer[], words: string): ValueOffer[] {
  const typed = fold(words).trim();
  if (!typed) return [...offers];
  const all = typed.split(/\s+/);
  const found = offers.filter((o) => {
    const text = fold(`${o.label} ${o.also ?? ""} ${groupName(o.group)}`);
    return all.every((word) => text.includes(word));
  });
  const starts = (o: ValueOffer) => fold(o.label).startsWith(typed);
  return [...found.filter(starts), ...found.filter((o) => !starts(o))];
}

/* ---------- Calculations with a date ---------- */

export const CALCULATION_UNITS = ["days", "weeks", "months"] as const;
export type CalculationUnit = (typeof CALCULATION_UNITS)[number];
export interface Calculation {
  from: "today" | "now" | { column: string };
  /** Negative for days, weeks or months before. */
  n: number;
  unit: CalculationUnit;
}

/** The words for them that a formula takes, also those that the French texts gave as an example. */
const UNIT_WORDS: Record<string, CalculationUnit> = {
  day: "days", days: "days", jour: "days", jours: "days",
  week: "weeks", weeks: "weeks", semaine: "weeks", semaines: "weeks",
  month: "months", months: "months", mois: "months",
};

/** The column's name when a formula is that column and nothing else. */
function columnAlone(expression: string): string | null {
  const node = parsed(expression);
  return node?.type === "prop" && !node.of ? node.name : null;
}

function parsed(expression: string): FormulaNode | null {
  try {
    return parseFormula(expression);
  } catch {
    return null;
  }
}

const whole = (node: FormulaNode): number | null => {
  if (node.type === "unary" && node.op === "-") {
    const n = whole(node.arg);
    return n === null ? null : -n;
  }
  return node.type === "num" && Number.isSafeInteger(node.value) ? node.value : null;
};

/** What the helper can show of a formula: a day so many days, weeks or months before or after another. Null for any other. */
export function readCalculation(expression: string): Calculation | null {
  const node = parsed(expression);
  if (node?.type !== "call" || (node.name !== "dateAdd" && node.name !== "dateSubtract")) return null;
  const [day, count, unit] = node.args as [FormulaNode, FormulaNode, FormulaNode];
  const from =
    day.type === "prop" && !day.of ? { column: day.name } : day.type === "call" && !day.args.length && (day.name === "today" || day.name === "now") ? day.name : null;
  const n = whole(count);
  const named = unit.type === "str" && Object.hasOwn(UNIT_WORDS, unit.value.toLowerCase()) ? UNIT_WORDS[unit.value.toLowerCase()] : undefined;
  if (!from || n === null || !named) return null;
  // Not -0, which is no number to show.
  return { from, n: (node.name === "dateAdd" ? n : -n) + 0, unit: named };
}

export function writeCalculation({ from, n, unit }: Calculation): string {
  const day = typeof from === "string" ? `${from}()` : columnInFormula(from.column);
  return n < 0 ? `dateSubtract(${day}, ${-n}, "${unit}")` : `dateAdd(${day}, ${n}, "${unit}")`;
}

const calculationLabel = ({ from, n, unit }: Calculation, current: (column: string) => string): string =>
  `${typeof from === "string" ? t(`value.${from}`) : current(from.column)} ${n < 0 ? "−" : "+"} ${t(`value.calc.${unit}`, { count: Math.abs(n) })}`;

/** The day that a calculation gives, as it is written, where its column holds today; nothing past the calendar. */
export function calculationExample(calculation: Calculation, now: Date = new Date()): string | undefined {
  try {
    const { from } = calculation;
    // Worked out by the formula reader itself, from the day given here.
    const on: Calculation = { ...calculation, from: { column: "day" } };
    const result = toFormulaResult(evaluateFormula(parseFormula(writeCalculation(on)), () => makeDate(from === "now" ? minuteOf(now) : dayOf(now))));
    if (result?.kind !== "date") return undefined;
    return result.value.length <= 10 ? result.value : minuteOf(new Date(result.value));
  } catch (e) {
    if (e instanceof FormulaError) return undefined;
    throw e;
  }
}

/* ---------- Answers of a form that got another name ---------- */

const keyOf = (name: string) => name.trim().toLowerCase();
type Named = Pick<FormField, "id" | "label">;

/** The field whose answer {{form.<name>}} is, as the server finds it: of two with the same name, the last. */
export function answeredBy(fields: readonly Named[], name: string): Named | undefined {
  const first = fields.find((f) => keyOf(f.label) === keyOf(name));
  return first && fields.filter((f) => f.label === first.label).at(-1);
}

/**
 * What the steps are to call the answers now, by the fields' ids: as in `called` (null: they don't name this field), but for the
 * fields with another label since, which get that. One waits as long as the steps can't tell it by its label: that is empty, has
 * braces, is another field's too, or is what the steps still call a field that waits itself.
 */
export function callAnswers(fields: readonly Named[], called: ReadonlyMap<string, string | null>): Map<string, string | null> {
  const alone = ({ label }: Named) => fields.filter((f) => keyOf(f.label) === keyOf(label)).length === 1;
  let renamed = fields.filter((f) => f.label.trim() && !/[{}]/.test(f.label) && alone(f) && called.get(f.id) !== f.label.trim());
  for (let before = -1; before !== renamed.length; ) {
    before = renamed.length;
    const kept = new Set(fields.flatMap((f) => (renamed.includes(f) ? [] : [keyOf(called.get(f.id) ?? "")])));
    renamed = renamed.filter((f) => !kept.has(keyOf(f.label)));
  }
  return new Map([...called, ...renamed.map((f) => [f.id, f.label.trim()] as const)]);
}

/** The steps with the answers `was` names written as `is` names them, all at once; every other text stays as it is. */
export function renameAnswers(steps: ButtonStep[], was: ReadonlyMap<string, string | null>, is: ReadonlyMap<string, string | null>): ButtonStep[] {
  const names = new Map<string, string>();
  for (const [id, from] of was) {
    const to = is.get(id);
    if (from && to && from !== to) names.set(`form.${from}`.toLowerCase(), inBraces(`form.${to}`));
  }
  if (!names.size) return steps;
  const rewrite = (value: unknown): unknown =>
    typeof value === "string"
      ? write(read(value).map((part) => ("raw" in part ? { raw: names.get(nameIn(part.raw).toLowerCase()) ?? part.raw } : part)))
      : Array.isArray(value)
        ? value.map(rewrite)
        : value && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, rewrite(one)]))
          : value;
  return rewrite(steps) as ButtonStep[];
}

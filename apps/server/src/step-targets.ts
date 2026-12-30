import { eq } from "drizzle-orm";
import {
  atLeast,
  buttonConfigSchema,
  buttonStepSchema,
  calcVariables,
  choiceKindOf,
  choiceSourceSchema,
  FORMULA_TEMPLATE,
  parseCalcVariable,
  scopeOf,
  t,
  textsOf,
  usesAi,
  type ButtonStep,
  type DatabaseProperty,
  type PageRole,
} from "@whispmind/shared";
import { currentTokenScope, withoutTokenScope } from "./api-tokens.js";
import { offeredBy, withoutSources } from "./button-choices.js";
import { conditionColumns } from "./buttons.js";
import { canonical } from "./canonical.js";
import type { ProseMirrorNode } from "./collab.js";
import { relationTargetRole } from "./column-rules.js";
import { findView, listProperties } from "./databases.js";
import type { Db } from "./db/index.js";
import { databaseViews } from "./db/schema.js";
import { HttpError } from "./http.js";
import { getPageRole } from "./permissions.js";
import { currentNames } from "./property-conversion.js";
import { findProperty } from "./query-rows.js";
import { databasesBehind, remember } from "./reach.js";

/** The pages a step writes to or under, outside the current row: a database to add to, a parent, a template, a page. */
export function stepTargets(step: ButtonStep): string[] {
  if (step.type === "add_row") return [step.databaseId];
  if (step.type === "create_page") return [step.parentId, step.templateId].filter((id): id is string => !!id);
  if (step.type === "append_page") return step.pageId ? [step.pageId] : [];
  if (step.type === "ai") return step.output.kind === "rows" ? [step.output.databaseId] : [];
  return [];
}

/** Where steps belong. */
interface StepsHome {
  /** The database whose rows they run on; null where there is no row, and so no columns to read. */
  databaseId: string | null;
  /** Its columns, when it is only about to be made: it is in reach then. */
  columns?: DatabaseProperty[];
  /** Whether a calculation over a view that is gone counts as out of reach. */
  viewsMustExist?: boolean;
}

/**
 * Whether steps stay within what this request may reach. A routine runs later as whoever saved it and a button as whoever presses
 * it, with all their rights. Set up with an API token, the steps may therefore only name databases, pages and templates the token
 * reaches: a token never sets up work outside its spaces. The same goes for the views whose calculations they write
 * ({{calc.<view>…}}), for every database that a calculation or a {{= formula}} takes from by a relation, as the columns are set up
 * now, and for the databases of the relation cells they fill in: writing a two-way one changes the linked rows as well, which takes
 * the right to edit there. What somebody makes of those columns later, with a token or without, or shares with the person, isn't
 * seen here.
 */
export function stepsInReach(db: Db, userId: string, steps: readonly ButtonStep[], { databaseId, columns, viewsMustExist = false }: StepsHome): boolean {
  const propertiesOf = remember((id: string) => (columns && id === databaseId ? columns : listProperties(db, id)));
  const isNew = (id: string) => !!columns && id === databaseId;
  const roleOn = remember((id: string) => getPageRole(db, userId, id));
  const reaches = (id: string, role: PageRole = "viewer") => isNew(id) || atLeast(roleOn(id), role);
  const reachesAll = (ids: Iterable<string>) => [...ids].every((id) => reaches(id));
  // Asked before any columns are read: a request can bring a great many steps.
  const { pages, databases } = scopeOf(steps);
  if (!reachesAll([...pages, ...databases].map(({ id }) => id)) || !steps.every((step) => reachesAll(stepTargets(step)))) return false;
  for (const step of steps) {
    const into = step.type === "add_row" ? step.databaseId : step.type === "update_row" ? databaseId : null;
    if (!into || !("values" in step)) continue;
    for (const { id, type, config } of propertiesOf(into)) {
      // An empty text leaves the cell as it is.
      if (type !== "relation" || !config.databaseId || !Object.hasOwn(step.values, id) || !step.values[id]!.trim()) continue;
      if (!reaches(config.databaseId, relationTargetRole(!!config.twinPropertyId))) return false;
    }
  }
  // The run follows relations as far as the person can read. Going further here would refuse steps for columns that have no
  // part in their values, and tell what columns there are in a database that neither the token nor the person can open.
  const may = (id: string) => isNew(id) || withoutTokenScope(() => !!getPageRole(db, userId, id));
  // A column named as it was called before is read all the same (withCurrentNames in buttons.ts).
  const texts = textsOf(databaseId ? currentNames(db, databaseId, steps) : steps);
  // Found as the run finds them (buttons.ts). One that is no calculation, or whose view is gone, reads nothing: the run fails
  // and says which it was.
  const calcs = new Map<string, Set<string>>();
  for (const name of texts.flatMap(calcVariables)) {
    const calc = parseCalcVariable(name);
    if (calc) calcs.set(calc.viewId, (calcs.get(calc.viewId) ?? new Set()).add(calc.propertyId ?? ""));
  }
  for (const [viewId, over] of calcs) {
    const of = db.select({ id: databaseViews.databaseId }).from(databaseViews).where(eq(databaseViews.id, viewId)).get()?.id;
    const view = of && findView(db, of, viewId);
    if (!view) {
      if (viewsMustExist) return false;
      continue;
    }
    if (!reaches(of)) return false;
    const ids = [...over].flatMap((key) => (key && findProperty(propertiesOf(of), key)?.id) || []);
    if (!reachesAll(databasesBehind(db, of, { ids: [...ids, ...conditionColumns(view.config)] }, may, propertiesOf))) return false;
  }
  const formulas = databaseId ? texts.flatMap((text) => [...text.matchAll(FORMULA_TEMPLATE)].map((m) => m[1]!)) : [];
  return !formulas.length || reachesAll(databasesBehind(db, databaseId!, { formulas: [...new Set(formulas)] }, may, propertiesOf));
}

/** The settings of the buttons in a page's content, wherever they stand in it. */
export function buttonsIn(node: ProseMirrorNode): unknown[] {
  return [...(node.type === "buttonBlock" ? [node.attrs?.config] : []), ...(node.content ?? []).flatMap(buttonsIn)];
}

/** A button's steps as they were sent or are stored, whether or not its settings can be read. */
function stepsIn(button: unknown): unknown[] {
  const steps = (button as { steps?: unknown } | null | undefined)?.steps;
  return Array.isArray(steps) ? steps : [];
}

/** A button's step as it would run; null for one that can't be read, or that only runs in a routine. */
function readStep(step: unknown): ButtonStep | null {
  const { data } = buttonStepSchema.safeParse(step);
  return data && !usesAi([data]) ? data : null;
}

/** A button's steps, to compare them: with what is filled in on reading, which one of the two may lack. */
const keyOf = (button: unknown) => canonical(stepsIn(button).map((step) => readStep(step) ?? step));

/** Whether two buttons run the same steps, whatever else of them differs. */
export const sameSteps = (one: unknown, other: unknown) => keyOf(one) === keyOf(other);

/** The questions of a button that take their choices from a column, as they were sent or are stored: what the steps call them, and from where. */
function sourcesIn(button: unknown): { label: unknown; source: unknown }[] {
  const fields = (button as { form?: { fields?: unknown } | null } | null | undefined)?.form?.fields;
  return (Array.isArray(fields) ? (fields as ({ label?: unknown; source?: unknown } | null)[]) : []).flatMap((field) =>
    field?.source === undefined ? [] : [{ label: typeof field.label === "string" ? field.label.trim().toLowerCase() : field.label, source: field.source }],
  );
}

/**
 * Whether the choices of a question come from a column in reach: a row that is chosen from elsewhere is written where the steps say.
 * `made`: a database that is only about to be made, with its columns.
 */
export function sourceInReach(db: Db, userId: string, source: unknown, made?: { databaseId: string; columns: readonly DatabaseProperty[] }): boolean {
  const { data } = choiceSourceSchema.safeParse(source);
  if (!data) return false;
  if (data.databaseId !== made?.databaseId) return !!offeredBy(db, userId, data);
  const column = made.columns.find((p) => p.id === data.propertyId);
  const kind = column && choiceKindOf(column.type);
  const target = column?.config.databaseId;
  return kind === "options" || (kind === "rows" && !!target && (target === made.databaseId || !!getPageRole(db, userId, target)));
}

/**
 * Buttons written with an API token are held to its spaces like routines (stepsInReach): they run with the rights of whoever
 * presses them. The same goes for the columns that their questions take choices from. One answer, whether what they name is elsewhere
 * or nowhere. A step that can't be read is refused with it, since a later version may be able to. `stored`: the buttons that the same
 * page or column has already. Their steps may be written back as they are, so that a script can still change the rest of a page in
 * which a person set up a button; and with the same steps, the questions of the same name with the choices they had. Settings that no
 * app could read are refused too, unless they are stored there already: people would get a button that they can't press.
 */
export function checkButtons(db: Db, userId: string, written: readonly unknown[], home: Pick<StepsHome, "databaseId">, stored: () => readonly unknown[] = () => []) {
  if (!currentTokenScope()) return;
  // One without settings isn't set up yet.
  const set = written.filter((button) => button !== null && button !== undefined);
  if (!set.length) return;
  const before = stored();
  checkReach(db, userId, set, home, before);
  const known = new Set(before.map((button) => canonical(button)));
  for (const button of set) {
    const { error } = known.has(canonical(button)) ? {} : buttonConfigSchema.safeParse(button);
    if (!error) continue;
    const { path, message } = error.issues[0]!;
    const { label } = button as { label?: unknown };
    const name = typeof label === "string" ? `button "${label.slice(0, 100)}"` : "button";
    throw new HttpError(400, "bad_content", t("error.badContent", { reason: [name, path.join("."), message].filter(Boolean).join(": ") }));
  }
}

function checkReach(db: Db, userId: string, written: readonly unknown[], home: Pick<StepsHome, "databaseId">, before: readonly unknown[]) {
  const buttons = written.filter((button) => stepsIn(button).length || sourcesIn(button).length);
  if (!buttons.length) return;
  const had = new Set(before.map(keyOf));
  const steps = buttons.filter((one) => !had.has(keyOf(one))).flatMap((one) => stepsIn(one).map(readStep));
  const readable = steps.filter((step) => step !== null);
  const asked = (one: unknown) => sourcesIn(one).map((question) => canonical({ steps: keyOf(one), ...question }));
  const askedBefore = new Set(before.flatMap(asked));
  const sources = buttons.flatMap((one) => {
    const keys = asked(one);
    return sourcesIn(one).flatMap(({ source }, i) => (askedBefore.has(keys[i]!) ? [] : [source]));
  });
  if (readable.length < steps.length || !stepsInReach(db, userId, readable, { ...home, viewsMustExist: true }) || !sources.every((source) => sourceInReach(db, userId, source)))
    throw new HttpError(403, "button_out_of_scope", t("error.buttonOutOfScope"));
}

/**
 * A button as a copy made with an API token may have it: without the steps, and the choices taken from a column, that the token
 * couldn't have written itself, for the reason checkButtons gives. `left` and `choices`: how many of each stay out. Asked of the
 * original, whose ids are still those of the pages there are.
 */
export function buttonForCopy(db: Db, userId: string, button: unknown, home: Pick<StepsHome, "databaseId">): { button: unknown; left: number; choices: number } {
  const steps = stepsIn(button);
  const kept = steps.filter((step) => {
    const read = readStep(step);
    return read && stepsInReach(db, userId, [read], { ...home, viewsMustExist: true });
  });
  const asked = withoutSources(button, (source) => sourceInReach(db, userId, source));
  const left = steps.length - kept.length;
  return { button: left ? { ...(asked.button as object), steps: kept } : asked.button, left, choices: asked.left };
}

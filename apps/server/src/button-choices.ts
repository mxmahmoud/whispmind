import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import {
  choiceKindOf,
  FORM_CHOICES_MAX,
  optionNameKey,
  t,
  type ButtonChoice,
  type ButtonChoices,
  type ButtonConfig,
  type ChoiceSource,
  type FormField,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages } from "./db/schema.js";
import { listProperties } from "./databases.js";
import { HttpError } from "./http.js";
import { rowOf } from "./pages.js";
import { getPageRole } from "./permissions.js";

/**
 * The choices of a button's questions that come from a column (`source` of a form's field): its options, or the rows that a relation
 * leads to. They are read with the rights of whoever fills the form in, and on a public form with those of the person who published it.
 */

/** Rows of one answer. */
const ROWS_SHOWN = 50;

/** What a question takes its choices from, as somebody may read it. */
type Offered = { kind: "options"; choices: ButtonChoice[] } | { kind: "rows"; databaseId: string };

/**
 * What a column offers this person. Null, whatever the reason: it is gone, has no choices any more, or they can't open its database,
 * or the one whose rows it leads to.
 */
export function offeredBy(db: Db, userId: string, { databaseId, propertyId }: ChoiceSource): Offered | null {
  if (!getPageRole(db, userId, databaseId)) return null;
  const column = listProperties(db, databaseId).find((p) => p.id === propertyId);
  const kind = column && choiceKindOf(column.type);
  if (kind === "options") return { kind, choices: (column!.config.options ?? []).map(({ id, name }) => ({ id, name })) };
  const target = column?.config.databaseId;
  // Who can open a database can read each of its rows.
  return kind === "rows" && target && getPageRole(db, userId, target) ? { kind, databaseId: target } : null;
}

const gone = () => new HttpError(404, "choices_gone", t("button.choicesGone"));

/** Live rows, no templates. */
const rowsIn = (databaseId: string) => and(rowOf(databaseId), eq(pages.kind, "row"), eq(pages.template, false), isNull(pages.deletedAt));
const rowChoice = { id: pages.id, name: pages.title, icon: pages.icon };

/** The rows among these ids that can still be chosen. */
const rowsAmong = (db: Db, databaseId: string, ids: string[]) => db.select(rowChoice).from(pages).where(and(rowsIn(databaseId), inArray(pages.id, ids))).all();

/**
 * The choices that a question of a form offers this person: all options of a column, or a part of the rows (`q`: with these letters;
 * `ids`: those of these that are still there).
 */
export function choicesFor(db: Db, userId: string, field: FormField, { q, offset, ids }: { q: string; offset: number; ids?: string[] }): ButtonChoices {
  const offered = field.source && offeredBy(db, userId, field.source);
  if (!offered) throw gone();
  if (offered.kind === "options") return { kind: "options", choices: offered.choices, more: false };
  if (ids) return { kind: "rows", choices: rowsAmong(db, offered.databaseId, ids), more: false };
  // In the order of the database, as the cell of a relation lists them.
  const rows = db.select(rowChoice).from(pages).where(rowsIn(offered.databaseId)).orderBy(asc(pages.position), asc(pages.createdAt)).all();
  const wanted = optionNameKey(q);
  const found = wanted ? rows.filter((row) => optionNameKey(row.name || t("common.untitled")).includes(wanted)) : rows;
  return { kind: "rows", choices: found.slice(offset, offset + ROWS_SHOWN), more: found.length > offset + ROWS_SHOWN };
}

/** What was chosen in an answer: by name in a text, and as it is in a column that holds such choices. */
export interface Picked {
  choices: ButtonChoice[];
  /** The database whose rows they are; null: they are options. */
  rows: string | null;
  /** The column whose options they are, or that leads to them; null: they were typed in the question. */
  from: ChoiceSource | null;
}

/**
 * The choices that an answer names: by their ids, options also by their names, as an app sends them that only knows the names stored
 * with the button, and a public form. Read as the answer comes: what was offered when the form opened may be gone or renamed by now.
 * Throws where something else was sent, more than the question takes, or nothing although it asks for an answer.
 */
export function pickedIn(db: Db, userId: string, field: FormField, value: unknown): Picked {
  const invalid = () => new HttpError(400, "form_invalid", t("button.fieldInvalid", { name: field.label }));
  const sent = [...new Set(value === null || value === undefined || value === "" ? [] : Array.isArray(value) ? value : [value])];
  const from = field.source ?? null;
  if (!sent.length) {
    if (field.required) throw from && !offeredBy(db, userId, from) ? gone() : new HttpError(400, "form_required", t("button.fieldRequired", { name: field.label }));
    return { choices: [], rows: null, from };
  }
  if (sent.length > (field.multiple ? FORM_CHOICES_MAX : 1)) {
    throw field.multiple ? new HttpError(400, "form_invalid", t("button.tooManyChoices", { name: field.label, max: FORM_CHOICES_MAX })) : invalid();
  }
  if (!sent.every((one) => typeof one === "string")) throw invalid();
  const offered: Offered | null = from ? offeredBy(db, userId, from) : { kind: "options", choices: (field.options ?? []).map((name) => ({ id: name, name })) };
  if (!offered) throw gone();
  const all =
    offered.kind === "options"
      ? offered.choices
      : rowsAmong(db, offered.databaseId, sent);
  const chosen = sent.map((one) => all.find((c) => c.id === one) ?? (offered.kind === "options" ? all.find((c) => c.name.trim() === one.trim()) : undefined));
  if (!chosen.every((one) => one !== undefined)) throw invalid();
  return { choices: [...new Set(chosen)], rows: offered.kind === "rows" ? offered.databaseId : null, from };
}

/**
 * A form's questions as people without an account get them, whose choices are read with the rights of `authorId`, who published it: the
 * names of a column's options, and nothing of where they come from. Rows never. `asked`: whether a question is asked in public at all.
 * What stands in the way of one makes the whole form unfit, and is told.
 */
export function publicFields(db: Db, authorId: string, form: NonNullable<ButtonConfig["form"]>, asked: (field: FormField) => boolean): FormField[] {
  return form.fields.filter(asked).map(({ id, label, type, required, options, source, multiple, default: start }) => {
    const offered = source ? offeredBy(db, authorId, source) : null;
    if (source && !offered) throw gone();
    if (offered?.kind === "rows") throw new HttpError(400, "public_rows", t("button.publicNoRows"));
    const names = offered ? [...new Set(offered.choices.map(({ name }) => name))] : options;
    return { id, label, type, required, ...(names ? { options: names } : {}), ...(multiple ? { multiple } : {}), ...(start ? { default: start } : {}) };
  });
}

/**
 * A button as it goes where some columns can't be read: a question whose `source` doesn't stay (`stays`) goes on with the names that were
 * stored with it, or, when there are none, may be left without an answer. `left`: how many there were. Its settings may be ones that
 * can't be read here.
 */
export function withoutSources<T>(button: T, stays: (source: unknown) => boolean): { button: T; left: number } {
  const form = (button as { form?: { fields?: unknown } | null } | null | undefined)?.form;
  if (!Array.isArray(form?.fields)) return { button, left: 0 };
  let left = 0;
  const fields = (form.fields as unknown[]).map((field) => {
    const { source, ...rest } = Object(field) as Partial<FormField>;
    if (source === undefined || stays(source)) return field;
    left++;
    return rest.options?.length ? rest : { ...rest, required: false };
  });
  return left ? { button: { ...button, form: { ...form, fields } }, left } : { button, left };
}

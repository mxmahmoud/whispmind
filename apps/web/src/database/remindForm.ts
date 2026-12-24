import {
  DATE_TRIGGER_TIME,
  PEOPLE_TYPES,
  t,
  type Automation,
  type AutomationCondition,
  type ButtonStep,
  type DatabaseData,
  type DatabaseProperty,
  type DateOffset,
  type DateTrigger,
  type NotifyTarget,
} from "@whispmind/shared";
import { automationBody, initialZone, rowVariable } from "./automationForm";

/*
 * "Remind before…" on a date column: a short form that makes (or edits) one normal automation, "when the date arrives,
 * tell these people". Nothing is stored apart from that automation, so it can also be changed under Automations. The
 * pure parts of the form are here, so they can be tested alone (RemindPreset.tsx holds the dialog).
 */

/** The same key as the automations dialog's list, so both see one copy. */
export const automationsKey = (databaseId: string) => ["automations", databaseId] as const;

/** Who the reminder tells: the person it runs as, or the people in a column of the row (a person column and the like). */
export type RemindWho = { kind: "runner" } | { kind: "people"; propertyId: string; fallback: "runner" | "none" };

/** What the dialog holds. */
export interface RemindForm {
  who: RemindWho;
  /** Undefined: on the day itself. */
  offset: DateOffset | undefined;
  /** Undefined: the default time of day. */
  time: string | undefined;
  conditions: AutomationCondition[];
  enabled: boolean;
}

/** The columns whose people a reminder can tell. */
export const peopleColumns = (properties: readonly DatabaseProperty[]) => properties.filter((p) => PEOPLE_TYPES.includes(p.type));

type NotifyStep = Extract<ButtonStep, { type: "notify" }>;

/** The only step the preset writes, and reads: one notify step with one target (the runner or the people of a column). */
function presetStep(a: Pick<Automation, "steps">): NotifyStep | null {
  const [step] = a.steps;
  if (a.steps.length !== 1 || step?.type !== "notify" || step.to.length !== 1) return null;
  return step.to[0]!.kind === "users" ? null : step;
}

/** Whether an automation is one this form can show: "when the date of this column arrives, tell me or the people of a column". */
export function isReminder(a: Pick<Automation, "trigger" | "steps">, column: Pick<DatabaseProperty, "id">): boolean {
  return a.trigger.type === "date_reached" && a.trigger.propertyId === column.id && presetStep(a) !== null;
}

/**
 * The reminder of a column that belongs to this person (the first one, when there are several); null when there is none.
 * A reminder made by someone else is not shown: "tell me" means that other person, and saving would change who is told.
 */
export const reminderOf = (list: readonly Automation[] | undefined, column: Pick<DatabaseProperty, "id">, userId: string | undefined): Automation | null =>
  (userId && list?.find((a) => a.createdBy === userId && isReminder(a, column))) || null;

/** The form a reminder starts as: the one saved, or a new one telling me the day before. */
export function remindForm(automation: Automation | null, properties: readonly DatabaseProperty[]): RemindForm {
  const trigger = automation?.trigger.type === "date_reached" ? automation.trigger : null;
  const target = automation ? presetStep(automation)?.to[0] : undefined;
  // A column of people that was deleted since leaves "me".
  const who: RemindWho =
    target?.kind === "people" && peopleColumns(properties).some((p) => p.id === target.propertyId)
      ? { kind: "people", propertyId: target.propertyId, fallback: target.fallback }
      : { kind: "runner" };
  return {
    who,
    offset: automation ? trigger?.offset : { n: 1, unit: "days" },
    time: trigger?.time,
    conditions: automation?.conditions ?? [],
    enabled: automation?.enabled ?? true,
  };
}

/** The form as it would be saved: the default time written out and left out are the same time of day. */
const asSaved = ({ who, offset, time, conditions, enabled }: RemindForm) =>
  JSON.stringify([
    who.kind === "people" ? [who.propertyId, who.fallback] : null,
    offset ? [offset.n, offset.unit] : null,
    time ?? DATE_TRIGGER_TIME,
    conditions,
    enabled,
  ]);

/** Whether something was changed that would be lost by leaving. */
export const remindChanged = (from: RemindForm, to: RemindForm) => asSaved(from) !== asSaved(to);

/** Another way to choose who is told: the first column of people is used when there is one. */
export function withWho(form: RemindForm, kind: RemindWho["kind"], properties: readonly DatabaseProperty[]): RemindForm {
  if (kind === "runner") return { ...form, who: { kind } };
  const column = peopleColumns(properties)[0];
  return column ? { ...form, who: { kind, propertyId: column.id, fallback: "runner" } } : form;
}

/** The name a new reminder gets. */
export const reminderName = (column: Pick<DatabaseProperty, "name">) => t("remind.name", { column: column.name }).slice(0, 100);

const notifyTarget = (who: RemindWho): NotifyTarget => (who.kind === "runner" ? { kind: "runner" } : { kind: "people", propertyId: who.propertyId, fallback: who.fallback });

/**
 * The notice a new reminder sends: the row's title, and a line naming the column. A column name that would break the
 * placeholder syntax is left out of the line.
 */
function newStep(who: RemindWho, column: DatabaseProperty, properties: readonly DatabaseProperty[]): NotifyStep {
  const title = properties.find((p) => p.type === "title");
  const body = /[{}]/.test(column.name) ? undefined : t("remind.noticeBody", { column: column.name });
  return {
    type: "notify",
    to: [notifyTarget(who)],
    title: t("remind.notice", { title: title ? rowVariable(title) : "" }).trim(),
    ...(body ? { body } : {}),
  };
}

/**
 * What is sent to save the reminder. An existing automation keeps what the form does not show (its name, time zone,
 * and the text of its notice, which may have been changed under Automations); only who is told changes in its step.
 */
export function remindBody(form: RemindForm, column: DatabaseProperty, data: Pick<DatabaseData, "properties">, existing: Automation | null) {
  const base: DateTrigger = existing && existing.trigger.type === "date_reached" ? existing.trigger : { type: "date_reached", propertyId: column.id };
  const { offset: _offset, time: _time, ...rest } = base;
  const trigger: DateTrigger = { ...rest, ...(form.offset ? { offset: form.offset } : {}), ...(form.time ? { time: form.time } : {}) };
  const kept = existing ? presetStep(existing) : null;
  const step: NotifyStep = kept ? { ...kept, to: [notifyTarget(form.who)] } : newStep(form.who, column, data.properties);
  return automationBody({
    name: existing ? existing.name : reminderName(column),
    enabled: form.enabled,
    trigger,
    conditions: form.conditions,
    timeZone: initialZone(existing),
    steps: [step],
  });
}

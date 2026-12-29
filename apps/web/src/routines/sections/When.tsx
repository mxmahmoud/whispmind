import { useId, useRef, useState, type ReactNode } from "react";
import { Info, Plus, X } from "lucide-react";
import {
  DATE_OFFSET_UNITS,
  DATE_TRIGGER_TIME,
  dateTimeFormat,
  SCHEDULE_TIMES_MAX,
  t,
  usesAi,
  type AutomationTrigger,
  type DateOffsetUnit,
  type MessageKey,
  type ScheduleTrigger,
  type WeatherCondition,
} from "@whispmind/shared";
import { CountInput } from "../../components/CountInput";
import { FREQUENCY_CHOICES, fixedInterval, frequencyChoice, shownChoice, type FrequencyChoice } from "../../components/recurrenceChoice";
import { Button, Select } from "../../components/ui";
import { WeatherConditionEditor } from "../../database/AutomationConditions";
import { TargetValue } from "../../database/TargetValue";
import { clampOffset, localDate, namedPeople, offsetMax, validTime, watchable } from "../../database/automationForm";
import { useIsMobile } from "../../lib/mobile";
import { fieldToFill, FOCUS_RING, useNextFocus } from "../../lib/nextFocus";
import { useUserDirectory } from "../../lib/queries";
import { weekdayName } from "../../lib/weekdays";
import { isUnreadable, stepsOf, type RoutineForm } from "../form";
import { PlaceField } from "../PlaceField";
import {
  CHANGE_KINDS,
  DATE_OFFSET_CHOICES,
  FURTHER_DAYS,
  WHEN_CHOICES,
  addTime,
  changeTime,
  dateChoiceOffset,
  dateOffsetChoice,
  furtherDays,
  needsDatabase,
  nextRunText,
  removeTime,
  runsOnFullestDay,
  toggleWeekday,
  whenChoiceLabel,
  whenChoiceOf,
  withChangeKind,
  withDateTrigger,
  withFrequency,
  withFurtherDays,
  withSchedule,
  withWhenChoice,
  type ChangeKind,
  type DateOffsetChoice,
  type FurtherDays,
  type WhenChoice,
} from "../when";
import type { SectionProps } from "./types";

const input =
  "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 max-md:min-h-11 dark:border-neutral-700 dark:bg-neutral-900";
const hint = "text-xs text-neutral-500 dark:text-neutral-400";
const chip = (on: boolean) =>
  `min-h-11 rounded-md border px-2 text-sm capitalize outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:min-h-8 ${
    on
      ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
      : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
  }`;

/** The row "When": the five choices as a list, and the fields of the chosen one under it. */
export function When(props: SectionProps) {
  const { form, set, ctx } = props;
  const group = useId();
  const broken = isUnreadable(form.when);
  const chosen = broken ? null : whenChoiceOf(form.when, form.conditions);
  const properties = ctx.database?.properties ?? [];
  // A routine that was saved without a database stays without one.
  const personal = form.id !== null && form.databaseId === null;
  const choices = WHEN_CHOICES.filter((choice) => choice !== "weather" || ctx.offers.weather || chosen === "weather");

  const choose = (choice: WhenChoice) => {
    if (!broken) return set(withWhenChoice(form, choice, properties));
    // What can't be read is of no kind: it is replaced by what "only by hand" stores, and changed from there.
    const base: RoutineForm = { ...form, when: { type: "manual" } };
    set(choice === "manual" ? base : withWhenChoice(base, choice, properties));
  };

  return (
    <div role="radiogroup" aria-label={t("routine.editor.section.when")}>
      {broken && <p className="pb-1 text-sm text-amber-700 dark:text-amber-400">{t("automation.trigger.unreadable")}</p>}
      {choices.map((choice) => (
        <div key={choice}>
          <label className="flex min-h-11 items-center gap-2 text-sm has-[:disabled]:text-neutral-400 md:min-h-8">
            <input
              type="radio"
              name={group}
              value={choice}
              className="h-4 w-4 shrink-0 accent-blue-600"
              checked={chosen === choice}
              disabled={personal && needsDatabase(choice)}
              onChange={() => choose(choice)}
            />
            {whenChoiceLabel(choice)}
          </label>
          {chosen === choice && (
            <div className="space-y-2 pb-2 md:ps-6">
              {choice === "times" && <Times {...props} />}
              {choice === "date" && <BeforeDate {...props} />}
              {choice === "change" && <Changes {...props} />}
              {choice === "weather" && <Weather {...props} />}
              {choice === "manual" && <p className={hint}>{t("routine.when.manualHint", { button: t("automation.runNow") })}</p>}
            </div>
          )}
        </div>
      ))}
      {personal && <p className={hint}>{t("routine.when.noDatabaseLater")}</p>}
    </div>
  );
}

/**
 * Help to the field or fields given: a line under them where one line holds it, and behind a button beside them on a
 * phone, where it would take two.
 */
function Help({ text, children }: { text: MessageKey; children: ReactNode }) {
  const phone = useIsMobile();
  const [shown, setShown] = useState(false);
  const id = useId();
  const line = (
    <p id={id} className={hint}>
      {t(text)}
    </p>
  );
  if (!phone)
    return (
      <>
        {children}
        {line}
      </>
    );
  return (
    <>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">{children}</div>
        <button
          type="button"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-500 dark:text-neutral-400 outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60"
          aria-label={t("routine.when.help")}
          title={t("routine.when.help")}
          aria-expanded={shown}
          aria-controls={shown ? id : undefined}
          onClick={() => setShown(!shown)}
          data-routine-help
        >
          <Info size={16} aria-hidden />
        </button>
      </div>
      {shown && line}
    </>
  );
}

/**
 * "Next: …", only of a routine that is on and as it was saved. A saved one always has the line: what is under it stays where it
 * is when the routine is turned on.
 */
function NextRun({ form, ctx }: SectionProps) {
  if (form.id === null) return null;
  const text = form.enabled ? nextRunText(ctx.nextRunAt) : null;
  return (
    <p className={hint} aria-hidden={!text || undefined} data-routine-next={text ? "" : undefined}>
      {text ?? "\u00a0"}
    </p>
  );
}

function TimeField({ value, label, onChange }: { value: string; label: string; onChange: (time: string) => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="sr-only">{label}</span>
      {/* Not controlled: a time half typed reads as empty, and writing the old one back would undo the typing. */}
      <input type="time" name="time" className={input} aria-label={label} defaultValue={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** The seven days as buttons to press, Monday first. */
function Weekdays({ days, onToggle }: { days: readonly number[]; onToggle: (day: number) => void }) {
  return (
    // On the narrowest phones the gaps give way, so that each day stays as wide as a finger.
    <div className="grid grid-cols-7 gap-1 max-[374px]:gap-[1.5px]" role="group" aria-label={t("recurrence.weekdays")} data-weekdays>
      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
        const on = days.includes(day);
        return (
          <button key={day} type="button" aria-pressed={on} title={weekdayName(day)} aria-label={weekdayName(day)} onClick={() => onToggle(day)} className={chip(on)} data-weekday={day}>
            {weekdayName(day, "short")}
          </button>
        );
      })}
    </div>
  );
}

/** The times after the first one, each a line of its own with its days, and the button that adds one. */
function FurtherTimes({ form, set, ctx }: SectionProps) {
  const rule = form.when as ScheduleTrigger;
  const times = rule.alsoAt ?? [];
  // Each line keeps its own field while others come and go: a time half typed is in the field alone.
  const [keys, setKeys] = useState(() => times.map((_, i) => i));
  const list = useRef<HTMLDivElement>(null);
  const adding = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  const line = (i: number) => list.current?.children[i] as HTMLElement | undefined;

  const add = () => {
    setKeys([...keys, Math.max(-1, ...keys) + 1]);
    set(addTime(form));
    focusNext(() => fieldToFill(line(times.length)));
  };
  const remove = (i: number) => {
    setKeys(keys.filter((_, k) => k !== i));
    set(removeTime(form, i));
    focusNext(() => line(i) ?? adding.current?.querySelector("button"));
  };

  const max = ctx.offers.aiRunsPerDay;
  const most = runsOnFullestDay(rule);
  return (
    <>
      <div ref={list} className="space-y-4 pt-2 empty:hidden">
        {times.map((at, i) => {
          const days = furtherDays(at);
          return (
            <div
              key={keys[i] ?? `new-${i}`}
              role="group"
              aria-label={t("routine.when.nthTime", { n: i + 2 })}
              tabIndex={-1}
              className={`space-y-2 rounded-md ${FOCUS_RING}`}
              data-routine-time={i}
            >
              <div className="flex items-center gap-2">
                <Select
                  className="min-w-0 max-md:min-h-11 max-md:flex-1"
                  aria-label={t("routine.when.days")}
                  value={days}
                  onChange={(e) => set(withFurtherDays(form, i, e.target.value as FurtherDays))}
                >
                  {FURTHER_DAYS.map((choice) => (
                    <option key={choice} value={choice}>
                      {t(choice === "same" ? "routine.when.sameDays" : `recurrence.${choice}`)}
                    </option>
                  ))}
                </Select>
                <TimeField label={t("automation.time")} value={at.time} onChange={(time) => validTime(time) && set(changeTime(form, i, { time }))} />
                <button
                  type="button"
                  className="inline-flex shrink-0 items-center justify-center rounded-md p-2 text-neutral-500 outline-none hover:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-neutral-400 dark:hover:bg-neutral-700"
                  aria-label={t("routine.when.removeTime", { time: at.time })}
                  title={t("routine.when.removeTime", { time: at.time })}
                  onClick={() => remove(i)}
                  data-routine-remove-time
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
              {days === "monthly" && (
                <label className="flex items-center gap-2 text-sm">
                  {t("recurrence.monthDay")}
                  <CountInput max={31} className={`${input} w-16`} value={at.monthDay ?? 1} onChange={(monthDay) => set(changeTime(form, i, { monthDay }))} />
                </label>
              )}
              {days === "weekly" && (
                <Weekdays
                  days={at.weekdays ?? []}
                  onToggle={(day) => {
                    const was = at.weekdays ?? [];
                    set(changeTime(form, i, { weekdays: was.includes(day) ? was.filter((d) => d !== day) : [...was, day] }));
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
      <div ref={adding}>
        {times.length + 1 < SCHEDULE_TIMES_MAX ? (
          <Button type="button" variant="ghost" className="-ms-3 max-md:min-h-11" onClick={add} data-routine-add-time>
            <Plus size={16} aria-hidden />
            {t("routine.when.addTime")}
          </Button>
        ) : (
          <p className={hint}>{t("routine.when.timesMax", { max: SCHEDULE_TIMES_MAX })}</p>
        )}
      </div>
      {max !== undefined && most > max && usesAi(stepsOf(form)) && (
        <p className="text-xs text-amber-700 dark:text-amber-400" role="status" data-routine-too-often>
          {t("routine.when.aiTooOften", { count: most, max })}
        </p>
      )}
    </>
  );
}

function Times(props: SectionProps) {
  const { form, set } = props;
  const rule = form.when as ScheduleTrigger;
  // Monthly, once chosen, stays monthly while its interval is typed elsewhere (see recurrenceChoice.ts).
  const [chosen, setChosen] = useState(() => frequencyChoice(rule));
  const choice = shownChoice(chosen, rule);
  const every = rule.interval > 1 && !fixedInterval(choice) ? t(`recurrence.every.${rule.frequency}` as MessageKey, { count: rule.interval }) : "";
  const starts =
    rule.startDate > localDate(new Date())
      ? t("routine.line.starts", { date: dateTimeFormat({ dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${rule.startDate}T00:00:00Z`)) })
      : "";
  const elsewhere = [every, starts].filter(Boolean).join(" · ");
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          className="max-md:min-h-11"
          aria-label={t("recurrence.frequency")}
          value={choice}
          onChange={(e) => {
            const next = e.target.value as FrequencyChoice;
            setChosen(next);
            set(withFrequency(form, next, choice));
          }}
        >
          {FREQUENCY_CHOICES.map((c) => (
            <option key={c} value={c}>
              {t(`recurrence.${c}` as MessageKey)}
            </option>
          ))}
        </Select>
        {(choice === "monthly" || choice === "quarterly") && (
          <label className="flex items-center gap-2 text-sm">
            {t("recurrence.monthDay")}
            <CountInput name="monthDay" max={31} className={`${input} w-16`} value={rule.monthDay} onChange={(monthDay) => set(withSchedule(form, { monthDay }))} />
          </label>
        )}
        <TimeField label={t("automation.time")} value={rule.time} onChange={(time) => validTime(time) && set(withSchedule(form, { time }))} />
      </div>
      {rule.frequency === "weekly" && <Weekdays days={rule.weekdays} onToggle={(day) => set(toggleWeekday(form, day))} />}
      <FurtherTimes {...props} />
      {elsewhere && <p className={hint}>{t("routine.when.underMore", { what: elsewhere })}</p>}
      <NextRun {...props} />
    </>
  );
}

/** The database of the routine: chosen once, from then on only named. */
function DatabaseLine({ form, set, ctx }: SectionProps) {
  if (!form.databaseId)
    return <PlaceField value={null} refs={ctx.refs.pages} label={t("routine.left.database")} only="database" onPick={(place) => set({ databaseId: place.id })} />;
  const title = ctx.database?.title ?? ctx.refs.pages[form.databaseId]?.title;
  return (
    <p className="text-sm" data-routine-database>
      {t("common.labelled", { label: t("common.database"), value: "" })}<span className="font-medium">{title ?? "…"}</span>
    </p>
  );
}

const offsetLabel = (choice: DateOffsetChoice) =>
  t((choice === "15m" || choice === "1h" ? `routine.when.offset.${choice}` : `automation.offset.${choice}`) as MessageKey);

function BeforeDate(props: SectionProps) {
  const { form, set, ctx } = props;
  const trigger = form.when as Extract<AutomationTrigger, { type: "date_reached" }>;
  const [custom, setCustom] = useState(() => dateOffsetChoice(trigger.offset) === "custom");
  const columns = ctx.database?.properties.filter((p) => p.type === "date") ?? [];
  const { offset } = trigger;
  return (
    <>
      <DatabaseLine {...props} />
      {ctx.database && (
        <Select
          className="w-full max-md:min-h-11"
          aria-label={t("automation.column")}
          value={trigger.propertyId}
          onChange={(e) => set(withDateTrigger(form, { propertyId: e.target.value }))}
          data-routine-column
        >
          {!columns.some((c) => c.id === trigger.propertyId) && <option value={trigger.propertyId}>{t(columns.length ? "routine.left.column" : "automation.noColumn")}</option>}
          {columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      )}
      <Help text="routine.when.dateHint">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="max-md:min-h-11"
            aria-label={t("automation.offset")}
            value={custom ? "custom" : dateOffsetChoice(offset)}
            onChange={(e) => {
              const next = e.target.value as DateOffsetChoice;
              setCustom(next === "custom");
              set(withDateTrigger(form, { offset: dateChoiceOffset(next, offset) }));
            }}
          >
            {DATE_OFFSET_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                {offsetLabel(choice)}
              </option>
            ))}
          </Select>
          {custom && offset && (
            <>
              <input
                type="number"
                className={`${input} w-20`}
                min={1}
                max={offsetMax(offset.unit)}
                value={offset.n}
                aria-label={t("automation.offset")}
                onChange={(e) => set(withDateTrigger(form, { offset: clampOffset(e.target.valueAsNumber, offset.unit) }))}
              />
              <Select
                className="max-md:min-h-11"
                value={offset.unit}
                aria-label={t("automation.offset.unit")}
                onChange={(e) => set(withDateTrigger(form, { offset: clampOffset(offset.n, e.target.value as DateOffsetUnit) }))}
              >
                {DATE_OFFSET_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {t(`automation.offsetUnit.${unit}` as MessageKey, { count: offset.n })}
                  </option>
                ))}
              </Select>
              <span className="text-sm text-neutral-500 dark:text-neutral-400">{t("automation.offset.before")}</span>
            </>
          )}
          <TimeField
            label={t("automation.time")}
            value={trigger.time ?? DATE_TRIGGER_TIME}
            onChange={(time) => set(withDateTrigger(form, { time: validTime(time) ? time : undefined }))}
          />
        </div>
      </Help>
    </>
  );
}

const KIND_LABELS: Record<ChangeKind, MessageKey> = {
  row_added: "automation.trigger.row_added",
  row_changed: "automation.trigger.row_changed",
  property_changed: "routine.when.becomes",
  row_removed: "automation.trigger.row_removed",
};

/** The most columns "a row changes" may name (the server's limit). */
const COLUMNS_MAX = 10;

function Changes(props: SectionProps) {
  const { form, set, ctx } = props;
  const trigger = form.when as Extract<AutomationTrigger, { type: ChangeKind }>;
  const properties = ctx.database?.properties ?? [];
  const columns = properties.filter(watchable);
  const directory = useUserDirectory(trigger.type === "property_changed");
  const prop = trigger.type === "property_changed" ? properties.find((p) => p.id === trigger.propertyId) : undefined;
  return (
    <>
      <Help text="routine.when.calendarHint">
        <DatabaseLine {...props} />
      </Help>
      <Select
        className="w-full max-md:min-h-11"
        aria-label={t("automation.trigger")}
        value={trigger.type}
        onChange={(e) => set(withChangeKind(form, e.target.value as ChangeKind, properties))}
        data-routine-change
      >
        {CHANGE_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {t(KIND_LABELS[kind])}
          </option>
        ))}
      </Select>
      {trigger.type === "row_changed" && ctx.database && (
        <div>
          <p className={`${hint} mb-1`}>{t("routine.when.columns")}</p>
          <div className="flex max-h-48 flex-wrap gap-1 overflow-y-auto">
            {columns.map((c) => {
              const ids = trigger.propertyIds ?? [];
              const on = ids.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && ids.length >= COLUMNS_MAX}
                  className={`${chip(on)} max-w-full truncate normal-case disabled:opacity-50`}
                  onClick={() => set({ when: { ...trigger, propertyIds: on ? ids.filter((id) => id !== c.id) : [...ids, c.id] } })}
                  data-routine-watched={c.id}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {trigger.type === "property_changed" && ctx.database && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="max-md:min-h-11"
            aria-label={t("automation.column")}
            value={trigger.propertyId}
            onChange={(e) => set({ when: { ...trigger, propertyId: e.target.value, to: null } })}
            data-routine-column
          >
            {!columns.some((c) => c.id === trigger.propertyId) && <option value={trigger.propertyId}>{t("routine.left.column")}</option>}
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {prop && (
            <TargetValue
              prop={prop}
              value={trigger.to}
              onChange={(to) => set({ when: { ...trigger, to } })}
              className={input}
              choices={directory.data ?? []}
              people={namedPeople(directory.data, ctx.database.people)}
            />
          )}
        </div>
      )}
    </>
  );
}

/** A daily schedule that goes on only when the forecast is as asked. */
function Weather(props: SectionProps) {
  const { form, set, ctx } = props;
  const rule = form.when as ScheduleTrigger;
  const at = form.conditions.findIndex((c) => c.type === "weather");
  const forecast = form.conditions[at] as WeatherCondition;
  return (
    <>
      <WeatherConditionEditor
        condition={forecast}
        off={!ctx.offers.weather}
        onChange={(next) => set({ conditions: form.conditions.map((c, i) => (i === at ? next : c)) })}
        // Without its forecast this is a schedule like any other.
        onRemove={() => set(withWhenChoice(form, "times", ctx.database?.properties))}
      />
      <TimeField label={t("automation.time")} value={rule.time} onChange={(time) => validTime(time) && set(withSchedule(form, { time }))} />
      <FurtherTimes {...props} />
      <NextRun {...props} />
    </>
  );
}

import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AI_STEP_WITHIN_MAX,
  AUTOMATION_CONDITIONS_MAX,
  isRowTrigger,
  t,
  type AutomationCondition,
  type DatabaseData,
  type MessageKey,
  type RowTrigger,
  type ScheduleTrigger,
  type WeatherCondition,
} from "@whispmind/shared";
import { AddressesBox } from "../../buttons/AddressesBox";
import { domainsProblem, websitesFromText } from "../../buttons/aiStepForm";
import { VariableFields, variableNames } from "../../buttons/InsertVariable";
import { GROUND, HINT, LABEL } from "../../buttons/StepParts";
import { ColumnValues } from "../../buttons/StepsEditor";
import { CountInput } from "../../components/CountInput";
import { clampCount, fixedInterval, frequencyChoice, shownChoice } from "../../components/recurrenceChoice";
import { LineWithHelp } from "../../components/HelpSign";
import { Select } from "../../components/ui";
import { ConditionsEditor } from "../../database/AutomationConditions";
import { ORIGIN_LABELS, browserTimeZone, conditionsFor, hasRow, originChoices, originsOf, toggleOrigin, zoneChoices } from "../../database/automationForm";
import { api } from "../../lib/api";
import { rowsOf, sourcesOf, withRows, withSources } from "../form";
import { dateLookedAt, goesByPages, ownColumns, withChoice, type RowsSettings } from "../rowsFound";
import { whenChoiceOf, withSchedule, withStartDate, withTimeZone } from "../when";
import { SwitchRow } from "./AskFirst";
import type { SectionProps } from "./types";

const input =
  "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 max-md:min-h-11 dark:border-neutral-700 dark:bg-neutral-900";

/** The row "More options": what few routines need. Only what applies to this one is drawn. */
export function More(props: SectionProps) {
  const { form, ctx } = props;
  const { when } = form;
  const sources = sourcesOf(form);
  const result = form.kind === "task" ? form.task.result : null;
  const rows = rowsOf(form);
  return (
    <div className={`space-y-2 ${GROUND}`}>
      <Conditions {...props} />
      {when.type === "schedule" && <Schedule {...props} />}
      {isRowTrigger(when) && <Origins {...props} trigger={when} />}
      <Zone {...props} />
      {rows?.databaseId && <Kept {...props} rows={rows} />}
      {result?.to === "rows" && result.databaseId && <FixedValues {...props} databaseId={result.databaseId} database={ctx.database} />}
      {/* Too many of them are refused with the web turned off too, and have to be in view to be taken out. */}
      {(sources?.web || domainsProblem(sources)) && <Websites {...props} />}
      {sources && (
        <AddressesBox
          sources={sources}
          onChange={(next) => props.set(withSources(form, next))}
          rows={3}
          classes={{ label: LABEL, input: `${input} w-full`, hint: HINT }}
          data-routine-addresses
        />
      )}
    </div>
  );
}

/** "Only if". The forecast that makes the weather choice is set under "When" and stays out of this list. */
function Conditions({ form, set, ctx }: SectionProps) {
  const { when } = form;
  const forecast =
    whenChoiceOf(when, form.conditions) === "weather" ? form.conditions.find((c): c is WeatherCondition => c.type === "weather") : undefined;
  const others = form.conditions.filter((c) => c !== forecast);
  // A row can only be tested once its columns are known: without them the editor would drop such a condition.
  if (form.databaseId && !ctx.database) return null;
  // Every day, one forecast is the weather choice of "When": added here it would move there, so it is chosen there.
  if (!forecast && when.type === "schedule" && when.frequency === "daily" && when.interval === 1) return null;
  const data = hasRow(when) ? ctx.database : null;
  if (!data && !ctx.offers.weather && !conditionsFor(when, others).length) return null;
  const change = (next: AutomationCondition[]) =>
    set({ conditions: forecast ? [forecast, ...next.slice(0, AUTOMATION_CONDITIONS_MAX - 1)] : next });
  return <ConditionsEditor data={data} trigger={when} conditions={others} onChange={change} />;
}

/** Every N, the day it starts and the day it ends. */
function Schedule({ form, set }: SectionProps) {
  const rule = form.when as ScheduleTrigger;
  // Monthly stays monthly while its interval is typed: it passes 3 on the way to 36.
  const [chosen] = useState(() => frequencyChoice(rule));
  const every = !fixedInterval(shownChoice(chosen, rule));
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-2">
      {every && (
        <label>
          <span className={LABEL}>{t("recurrence.interval")}</span>
          <span className="flex items-center gap-2 text-sm">
            <CountInput name="interval" max={52} className={`${input} w-16`} value={rule.interval} onChange={(interval) => set(withSchedule(form, { interval }))} />
            {t(`recurrence.unit.${rule.frequency}` as MessageKey, { count: rule.interval })}
          </span>
        </label>
      )}
      <label>
        <span className={LABEL}>{t("recurrence.startDate")}</span>
        <input type="date" name="startDate" className={input} defaultValue={rule.startDate} onChange={(e) => e.target.value && set(withStartDate(form, e.target.value))} />
      </label>
      <label>
        <span className={LABEL}>{t("automation.scheduleEnd")}</span>
        <input
          type="date"
          name="endDate"
          className={input}
          min={rule.startDate}
          value={rule.endDate ?? ""}
          onChange={(e) => set(withSchedule(form, { endDate: e.target.value || null }))}
        />
      </label>
    </div>
  );
}

/** Whose changes set it off. */
function Origins({ form, set, trigger }: SectionProps & { trigger: RowTrigger }) {
  return (
    <fieldset>
      <legend className={LABEL}>{t("automation.by")}</legend>
      <div className="flex flex-wrap gap-1">
        {originChoices(trigger).map((origin) => {
          const on = originsOf(trigger).includes(origin);
          return (
            <button
              key={origin}
              type="button"
              aria-pressed={on}
              data-origin={origin}
              onClick={() => set({ when: toggleOrigin(form.when as RowTrigger, origin) })}
              className={`min-h-11 rounded-md border px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:min-h-8 ${
                on
                  ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900"
                  : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
              }`}
            >
              {t(ORIGIN_LABELS[origin])}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The time zone days and times count in. A schedule always names one; anything else may count in the server's. */
function Zone({ form, set }: SectionProps) {
  const schedule = form.when.type === "schedule" ? form.when : null;
  const current = form.timeZone ?? schedule?.timeZone ?? null;
  const choices = zoneChoices(current, browserTimeZone()).filter((zone) => !schedule || zone !== null);
  return (
    <label className="block">
      <span className={LABEL}>{t("automation.timeZone")}</span>
      <Select className="max-w-full max-md:min-h-11" value={current ?? ""} onChange={(e) => set(withTimeZone(form, e.target.value || null))} data-routine-zone>
        {choices.map((zone) => (
          <option key={zone ?? ""} value={zone ?? ""}>
            {zone ?? t("automation.timeZoneServer")}
          </option>
        ))}
      </Select>
    </label>
  );
}

/** The database that rows go to, once it is loaded. */
function useTarget(databaseId: string, database: DatabaseData | null): DatabaseData | undefined {
  const own = database?.id === databaseId ? database : null;
  const loaded = useQuery({
    queryKey: ["database", databaseId, "routine"],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${databaseId}`)).database,
    enabled: !own,
  });
  return own ?? loaded.data;
}

/** Which of the rows that are found are kept: those that begin soon, and a story once. Each is offered where the database has what it goes by. */
function Kept({ form, set, ctx, rows }: SectionProps & { rows: RowsSettings }) {
  const columns = useTarget(rows.databaseId, ctx.database)?.properties;
  const [typed, setTyped] = useState<string | null>(null);
  const id = useId();
  if (!columns) return null;
  const date = dateLookedAt(columns, rows);
  const choose = (days: number | undefined) => set(withRows(form, (now) => withChoice(now, "within", days)));
  return (
    <>
      {(date || rows.within) && (
        <div data-routine-kept="within">
          <label>
            <span className={LABEL}>{t("routine.more.within")}</span>
            <span className="flex items-center gap-2 text-sm">
              <input
                type="number"
                name="within"
                min={1}
                max={AI_STEP_WITHIN_MAX}
                className={`${input} w-20`}
                value={typed ?? rows.within ?? ""}
                aria-describedby={id}
                onChange={(e) => {
                  setTyped(e.target.value);
                  const days = clampCount(e.target.value, AI_STEP_WITHIN_MAX);
                  // An empty field sets no limit; what is no number leaves the last one.
                  if (days !== null) choose(days);
                  else if (!e.target.value.trim()) choose(undefined);
                }}
                onBlur={() => setTyped(null)}
              />
              {t("routine.more.withinDays", { count: rows.within ?? 3 })}
            </span>
          </label>
          <p id={id} className={HINT}>
            {date ? (
              <LineWithHelp
                about={t("routine.more.within")}
                text={t("routine.more.withinLine", { column: date.name })}
                more={t("routine.more.withinHint", { column: date.name })}
              />
            ) : (
              t("routine.more.withinNone")
            )}
          </p>
        </div>
      )}
      {goesByPages(columns, rows) && (sourcesOf(form)?.web || rows.oneStory) && (
        <SwitchRow
          name="oneStory"
          label={t("routine.more.oneStory")}
          more={t("routine.more.oneStoryHint")}
          checked={!!rows.oneStory}
          onChange={(on) => set(withRows(form, (now) => withChoice(now, "oneStory", on ? true : undefined)))}
        />
      )}
    </>
  );
}

/** What is written into every row the task adds, whatever the AI works out. */
function FixedValues({ form, set, ctx, databaseId }: SectionProps & { databaseId: string; database: DatabaseData | null }) {
  const target = useTarget(databaseId, ctx.database);
  const { task } = form;
  if (!target || task.result.to !== "rows") return null;
  const result = task.result;
  return (
    <div>
      <span className={LABEL}>{t("automation.aiRowsValues")}</span>
      <VariableFields
        names={variableNames({
          steps: [],
          hasRow: hasRow(form.when),
          removed: form.when.type === "row_removed",
          properties: hasRow(form.when) ? ctx.database?.properties : [],
          role: ctx.database?.role,
        })}
      >
        <ColumnValues
          key={databaseId}
          // Not those that the app fills in itself: the kind, the rating and its reason.
          properties={target.properties.filter((p) => !ownColumns(result).has(p.id))}
          values={result.values}
          onChange={(values) => set({ task: { ...task, result: { ...result, values } } })}
          compact
        />
      </VariableFields>
    </div>
  );
}

/** The only websites a search may read. */
function Websites({ form, set }: SectionProps) {
  const sources = sourcesOf(form)!;
  // The text as typed: a list read back from it would take away the line break just entered.
  const [text, setText] = useState(() => (sources.domains ?? []).join("\n"));
  const id = useId();
  const problem = domainsProblem(sources);
  return (
    <div>
      <label className="block">
        <span className={LABEL}>{t("automation.aiDomains")}</span>
        <textarea
          rows={3}
          className={`${input} w-full`}
          value={text}
          aria-invalid={!!problem}
          aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ""}`}
          onChange={(e) => {
            setText(e.target.value);
            set(withSources(form, { ...sources, domains: websitesFromText(e.target.value) }));
          }}
          data-routine-domains
        />
      </label>
      {problem && (
        <p id={`${id}-problem`} className="text-xs text-red-600 dark:text-red-400" data-routine-domains-problem>
          {problem}
        </p>
      )}
      <p id={`${id}-hint`} className={HINT}>
        {t("automation.aiDomainsHint")}
      </p>
    </div>
  );
}

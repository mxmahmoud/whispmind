import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Pause, Loader2, Pencil, Play, Plus, Trash2, Zap } from "lucide-react";
import {
  DATE_OFFSET_UNITS,
  DATE_TRIGGER_TIME,
  intlLocale,
  isRowTrigger,
  t,
  usesAi,
  type Automation,
  type AutomationCondition,
  type AutomationRun,
  type AutomationTrigger,
  type ButtonStep,
  type DatabaseData,
  type DatabaseProperty,
  type MessageKey,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { useUserDirectory } from "../lib/queries";
import { useSession } from "../lib/session";
import { Button, CancelButton, Modal, Select } from "../components/ui";
import { ButtonEditor } from "../buttons/ButtonEditor";
import { recurrenceText, ScheduleFields } from "../components/RecurrenceDialog";
import { askConfirm, showAlert } from "../lib/confirm";
import { ConditionsEditor } from "./AutomationConditions";
import { aiStepFormProblem, aiStepWarning, unknownAiVariable } from "../buttons/aiStepForm";
import { aiInfoQuery } from "../ai/hooks";
import { RunCard } from "../ai/RunCard";
import {
  OFFSET_CHOICES,
  ORIGIN_LABELS,
  STARTERS,
  automationBody,
  browserTimeZone,
  canRunAgain,
  canRunNow,
  choiceOffset,
  clampOffset,
  conditionsFor,
  conditionsProblem,
  conditionVariables,
  defaultTrigger,
  durationText,
  hasLiveRun,
  incompleteProblem,
  initialSteps,
  initialZone,
  liveRun,
  namedPeople,
  offsetChoice,
  offsetMax,
  optionName,
  optionOf,
  originChoices,
  originsOf,
  personLabel,
  personOf,
  runStateKey,
  starterDraft,
  stepsFor,
  takesOver,
  toggleOrigin,
  triggerColumns,
  triggerStepsProblem,
  validTime,
  whenText,
  zoneChoices,
  type Draft,
  type Named,
  type StarterId,
  type TriggerType,
} from "./automationForm";

const automationsKey = (databaseId: string) => ["automations", databaseId] as const;

/** "When a row is added", "When Status becomes Paid", "Every week on Monday at 08:00"… */
function triggerText(trigger: AutomationTrigger, properties: DatabaseProperty[], people: Named[]): string {
  if (trigger.type === "schedule") return recurrenceText({ ...trigger, parentId: null, dateProperty: null, enabled: true });
  return whenText(trigger, properties, people);
}

const when = (at: string) => new Date(at).toLocaleString(intlLocale(), { dateStyle: "medium", timeStyle: "short" });

type Editing = { automation: Automation | null; draft?: Draft };

/** The database's automations: what they watch, whether they are on, how their last run went. */
export function AutomationsDialog({ data, onClose }: { data: DatabaseData; onClose: () => void }) {
  const qc = useQueryClient();
  const { user } = useSession();
  const people = namedPeople(useUserDirectory().data, data.people);
  const list = useQuery({
    queryKey: automationsKey(data.id),
    queryFn: async () => (await api<{ automations: Automation[] }>(`/databases/${data.id}/automations`)).automations,
    // A run that is waiting or on its way changes by itself: keep looking until none is.
    refetchInterval: (query) => (hasLiveRun(query.state.data) ? 3000 : false),
  });
  // Whether the AI steps of the list can run: told before one is skipped. Guests have no AI steps, and aren't told of them.
  const guest = user?.role === "guest";
  const aiInfo = useQuery({ ...aiInfoQuery, enabled: !guest && !!list.data?.some((a) => usesAi(a.steps)) }).data;
  const aiWarning = guest ? null : aiStepWarning(aiInfo);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  // The automation whose last AI run is shown.
  const [shown, setShown] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: automationsKey(data.id) });
  const attempt = async (work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  };
  const setEnabled = (a: Automation, enabled: boolean) => attempt(() => api(`/automations/${a.id}/enabled`, { method: "POST", body: { enabled } }));
  const runNow = async (a: Automation) => {
    setRunning(a.id);
    await attempt(() => api(`/automations/${a.id}/run`, { method: "POST" }));
    setRunning(null);
  };
  const runAgain = async (a: Automation, run: AutomationRun) => {
    setRunning(a.id);
    await attempt(() => api(`/automations/${a.id}/run`, { method: "POST", body: { runId: run.id } }));
    setRunning(null);
  };

  if (editing)
    return <AutomationEditor data={data} automation={editing.automation} draft={editing.draft} onDone={() => (setEditing(null), void refresh())} />;

  return (
    <Modal title={t("automation.title")} onClose={onClose} wide>
      <p className="mb-3 text-sm text-neutral-500">{t("automation.help")}</p>
      <ul className="space-y-2" data-automations>
        {(list.data ?? []).map((a) => {
          const last = a.runs[0];
          const state = last ? runStateKey(last) : null;
          const failed = last?.status === "error";
          return (
            <li key={a.id} className="rounded-lg border border-neutral-200 px-3 py-2 text-sm dark:border-neutral-800" data-automation={a.id}>
              <div className="flex items-center gap-2">
                <Zap size={15} className={a.enabled ? "text-amber-500" : "text-neutral-300 dark:text-neutral-600"} />
                <span className="min-w-0 flex-1">
                  {/* In full: names that differ only at their end would look the same when cut. */}
                  <span className="block font-medium break-words">{a.name || triggerText(a.trigger, data.properties, people)}</span>
                  {a.name && <span className="block truncate text-xs text-neutral-500">{triggerText(a.trigger, data.properties, people)}</span>}
                </span>
                {canRunNow(a, user) && (
                  <Button
                    variant="ghost"
                    className="px-2 py-1"
                    disabled={running === a.id}
                    onClick={() => void runNow(a)}
                    aria-label={t("automation.runNow")}
                    title={t("automation.runNow")}
                    data-run-now
                  >
                    {running === a.id ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                  </Button>
                )}
                <input
                  type="checkbox"
                  role="switch"
                  className="h-4 w-4 accent-blue-600"
                  checked={a.enabled}
                  aria-label={t("automation.enabled")}
                  onChange={(e) => void setEnabled(a, e.target.checked)}
                />
                <Button variant="ghost" className="px-2 py-1" onClick={() => setEditing({ automation: a })} aria-label={t("automation.edit")} title={t("automation.edit")}>
                  <Pencil size={14} />
                </Button>
                <Button
                  variant="ghost"
                  className="px-2 py-1"
                  aria-label={t("automation.delete")}
                  title={t("automation.delete")}
                  onClick={async () => {
                    if (!(await askConfirm(t("automation.confirmDelete"), { danger: true }))) return;
                    await attempt(() => api(`/automations/${a.id}`, { method: "DELETE" }));
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
              {a.pausedReason && !a.enabled && (
                <div
                  role="note"
                  className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                  data-automation-paused={a.pausedReason}
                >
                  <Pause size={14} className="shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <strong className="font-medium">{t("automation.pausedErrors")}</strong> {t("automation.pausedHelp")}
                  </span>
                  <Button variant="ghost" className="px-2 py-0.5 text-xs" onClick={() => void setEnabled(a, true)} data-turn-on>
                    {t("automation.turnOn")}
                  </Button>
                </div>
              )}
              {aiWarning && usesAi(a.steps) && (
                <p role="note" className="mt-1 pl-6 text-xs text-amber-700 dark:text-amber-400" data-automation-ai={aiWarning}>
                  {t(aiWarning)}
                </p>
              )}
              <p className="mt-1 pl-6 text-xs text-neutral-500" data-automation-author>
                {t("automation.runsAs", { name: a.createdByName })}
              </p>
              {last && (
                <p className={`mt-1 flex items-start gap-1 pl-6 text-xs ${failed ? "text-red-600 dark:text-red-400" : "text-neutral-500"}`} data-automation-run data-run-status={last.status}>
                  {failed && <AlertCircle size={12} className="mt-0.5 shrink-0" />}
                  {liveRun(last) && <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin" />}
                  <span>
                    {liveRun(last)
                      ? t(state!)
                      : last.rowId
                        ? t(failed ? "automation.lastRunFailed" : "automation.lastRun", { when: when(last.at), row: last.rowTitle || t("common.untitled") })
                        : t(failed ? "automation.lastRunFailedAt" : "automation.lastRunAt", { when: when(last.at) })}
                    {!liveRun(last) && last.durationMs !== null && ` (${durationText(last.durationMs)})`}
                    {!liveRun(last) && state && ` ${t(state)}`}
                    {last.error && ` ${last.error}`}
                    {last.note && ` ${last.note}`}
                  </span>
                </p>
              )}
              {last && (canRunAgain(a, last, user) || last.aiRunId) && (
                <div className="mt-1 flex flex-wrap items-center gap-2 pl-6">
                  {canRunAgain(a, last, user) && (
                    <Button variant="ghost" className="px-2 py-0.5 text-xs" disabled={running === a.id} onClick={() => void runAgain(a, last)} data-run-again>
                      {t("automation.runAgain")}
                    </Button>
                  )}
                  {last.aiRunId && (
                    <Button
                      variant="ghost"
                      className="px-2 py-0.5 text-xs"
                      aria-expanded={shown === a.id}
                      onClick={() => setShown(shown === a.id ? null : a.id)}
                      data-ai-run-toggle
                    >
                      {t(shown === a.id ? "automation.aiRunHide" : "automation.aiRunShow")}
                    </Button>
                  )}
                </div>
              )}
              {/* Only the person it works for is told which AI run it was (and only they can read it). */}
              {shown === a.id && last?.aiRunId && (
                <div className="mt-2 pl-6" data-automation-ai-run>
                  <RunCard key={last.aiRunId} runId={last.aiRunId} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {list.isSuccess && !list.data.length && (
        <div className="py-3" data-automations-empty>
          <p className="mb-3 text-center text-sm text-neutral-500">{t("automation.empty")}</p>
          {!guest && <Starters data={data} onPick={(draft) => setEditing({ automation: null, draft })} />}
        </div>
      )}
      <div className="mt-4 flex justify-between gap-2">
        <Button variant="ghost" onClick={() => setEditing({ automation: null })}>
          <Plus size={14} /> {t("automation.new")}
        </Button>
        <CancelButton onClose={onClose} label={t("common.close")} />
      </div>
    </Modal>
  );
}

/** Three examples to start from, each opening the editor filled in. One that needs a column the database lacks stays off. */
function Starters({ data, onPick }: { data: DatabaseData; onPick: (draft: Draft) => void }) {
  return (
    <div className="space-y-2" data-automation-starters>
      <p className="text-xs font-medium text-neutral-500">{t("automation.starter.title")}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {STARTERS.map((id: StarterId) => {
          const draft = starterDraft(id, data);
          return (
            <button
              key={id}
              type="button"
              disabled={!draft}
              onClick={() => draft && onPick(draft)}
              className="rounded-lg border border-neutral-200 p-3 text-left text-sm hover:bg-neutral-50 disabled:opacity-50 disabled:hover:bg-transparent dark:border-neutral-800 dark:hover:bg-neutral-800"
              data-automation-starter={id}
            >
              <span className="block font-medium">{t(`automation.starter.${id}.title` as MessageKey)}</span>
              <span className="mt-0.5 block text-xs text-neutral-500">{t(draft ? (`automation.starter.${id}.text` as MessageKey) : "automation.starter.needsDate")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const TRIGGER_TYPES: TriggerType[] = ["row_added", "property_changed", "date_reached", "row_removed", "schedule"];

const input =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";
const small = "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

function AutomationEditor({ data, automation, draft, onDone }: { data: DatabaseData; automation: Automation | null; draft?: Draft; onDone: () => void }) {
  const { user } = useSession();
  const directory = useUserDirectory();
  const people = namedPeople(directory.data, data.people);
  const [name, setName] = useState(automation?.name ?? draft?.name ?? "");
  const [trigger, setTrigger] = useState<AutomationTrigger>(automation?.trigger ?? draft?.trigger ?? { type: "row_added" });
  const [conditions, setConditions] = useState<AutomationCondition[]>(automation?.conditions ?? []);
  const [timeZone, setTimeZone] = useState<string | null>(() => initialZone(automation));
  const [customOffset, setCustomOffset] = useState(() => trigger.type === "date_reached" && offsetChoice(trigger.offset) === "custom");
  const properties = triggerColumns(trigger.type, data.properties);
  const prop = "propertyId" in trigger ? data.properties.find((p) => p.id === trigger.propertyId) : undefined;
  const device = browserTimeZone();

  const [steps, setSteps] = useState<ButtonStep[]>(() => initialSteps(automation?.steps ?? draft?.steps, trigger, data.id));

  const setType = (type: TriggerType) => {
    const next = defaultTrigger(type, data.properties, trigger);
    setCustomOffset(false);
    setTrigger(next);
    setSteps((written) => stepsFor(written, trigger, next, data.id));
  };

  const asOther = takesOver(automation, user);

  const head = (
    <div className="space-y-5" data-automation-head>
      <div className="space-y-1">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t("automation.name")}</span>
          <input className={input} value={name} maxLength={100} placeholder={triggerText(trigger, data.properties, people)} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="text-xs text-neutral-500" data-automation-runs-as>
          {t("automation.runsAs", { name: automation?.createdByName ?? user?.name ?? "" })}
          {asOther && ` ${t("automation.runsAsChange")}`}
        </p>
      </div>

      <section className="space-y-3" data-automation-when>
        <h3 className="text-sm font-semibold">{t("automation.trigger")}</h3>
        <div className="flex flex-wrap gap-2">
          <Select className="py-2" value={trigger.type} onChange={(e) => setType(e.target.value as TriggerType)} aria-label={t("automation.trigger")}>
            {TRIGGER_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`automation.trigger.${type}` as MessageKey)}
              </option>
            ))}
          </Select>
          {(trigger.type === "property_changed" || trigger.type === "date_reached") && (
            <Select
              className="py-2"
              value={trigger.propertyId}
              aria-label={t("automation.column")}
              onChange={(e) => setTrigger(trigger.type === "date_reached" ? { ...trigger, propertyId: e.target.value } : { ...trigger, propertyId: e.target.value, to: null })}
            >
              {!properties.length && <option value="">{t("automation.noColumn")}</option>}
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          {trigger.type === "property_changed" && prop && (
            <TargetValue prop={prop} value={trigger.to} onChange={(to) => setTrigger({ ...trigger, to })} className={input} choices={directory.data ?? []} people={people} />
          )}
        </div>

        {trigger.type === "date_reached" && (
          <div className="space-y-1" data-automation-date>
            <div className="flex flex-wrap items-end gap-3 text-sm">
              <label>
                <span className="mb-1 block font-medium">{t("automation.offset")}</span>
                <Select
                  className="py-2"
                  value={customOffset ? "custom" : offsetChoice(trigger.offset)}
                  onChange={(e) => {
                    const choice = e.target.value as (typeof OFFSET_CHOICES)[number];
                    setCustomOffset(choice === "custom");
                    const { offset: kept, ...rest } = trigger;
                    const offset = choiceOffset(choice, kept);
                    setTrigger(offset ? { ...rest, offset } : rest);
                  }}
                >
                  {OFFSET_CHOICES.map((choice) => (
                    <option key={choice} value={choice}>
                      {t(`automation.offset.${choice}` as MessageKey)}
                    </option>
                  ))}
                </Select>
              </label>
              {customOffset && trigger.offset && (
                <span className="flex items-center gap-2" data-automation-offset>
                  <input
                    type="number"
                    className={`${small} w-24`}
                    min={1}
                    max={offsetMax(trigger.offset.unit)}
                    value={trigger.offset.n}
                    aria-label={t("automation.offset")}
                    onChange={(e) => setTrigger({ ...trigger, offset: clampOffset(e.target.valueAsNumber, trigger.offset!.unit) })}
                  />
                  <Select className="py-1.5" value={trigger.offset.unit} aria-label={t("automation.offset.unit")} onChange={(e) => setTrigger({ ...trigger, offset: clampOffset(trigger.offset!.n, e.target.value as (typeof DATE_OFFSET_UNITS)[number]) })}>
                    {DATE_OFFSET_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {t(`automation.offsetUnit.${unit}` as MessageKey, { count: trigger.offset!.n })}
                      </option>
                    ))}
                  </Select>
                  <span className="text-neutral-500">{t("automation.offset.before")}</span>
                </span>
              )}
              <label>
                <span className="mb-1 block font-medium">{t("automation.time")}</span>
                <input
                  type="time"
                  className={small}
                  name="time"
                  value={trigger.time ?? DATE_TRIGGER_TIME}
                  onChange={(e) => {
                    const { time: _time, ...rest } = trigger;
                    setTrigger(validTime(e.target.value) ? { ...rest, time: e.target.value } : rest);
                  }}
                />
              </label>
            </div>
            <p className="text-xs text-neutral-500">{t("automation.dateHelp")}</p>
          </div>
        )}

        {isRowTrigger(trigger) && (
          <fieldset className="space-y-1" data-automation-origins>
            <legend className="mb-1 text-sm font-medium">{t("automation.by")}</legend>
            <div className="flex flex-wrap gap-1">
              {originChoices(trigger).map((origin) => {
                const on = originsOf(trigger).includes(origin);
                return (
                  <button
                    key={origin}
                    type="button"
                    aria-pressed={on}
                    data-origin={origin}
                    onClick={() => setTrigger(toggleOrigin(trigger, origin))}
                    className={`rounded-md border px-2 py-1 text-sm transition ${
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
            <p className="text-xs text-neutral-500">{t("automation.byHelp")}</p>
          </fieldset>
        )}

        {trigger.type === "schedule" && (
          <div className="space-y-3" data-automation-schedule>
            <ScheduleFields rule={trigger} set={(patch) => setTrigger({ ...trigger, ...patch })} />
            <label className="block text-sm">
              <span className="mb-1 block font-medium">{t("automation.scheduleEnd")}</span>
              <input
                type="date"
                name="endDate"
                className={small}
                value={trigger.endDate ?? ""}
                min={trigger.startDate}
                onChange={(e) => setTrigger({ ...trigger, endDate: e.target.value || null })}
              />
            </label>
          </div>
        )}

        {trigger.type !== "schedule" && (
          <label className="block text-sm" data-automation-zone>
            <span className="mb-1 block font-medium">{t("automation.timeZone")}</span>
            <Select className="py-1.5" value={timeZone ?? ""} onChange={(e) => setTimeZone(e.target.value || null)}>
              {zoneChoices(automation ? automation.timeZone : null, device).map((zone) => (
                <option key={zone ?? ""} value={zone ?? ""}>
                  {zone ?? t("automation.timeZoneServer")}
                </option>
              ))}
            </Select>
            <span className="mt-1 block text-xs text-neutral-500">{t("automation.timeZoneHelp")}</span>
          </label>
        )}
        <p className="text-xs text-neutral-500">{t(trigger.type === "schedule" ? "automation.scheduleHelp" : trigger.type === "row_removed" ? "automation.removedHelp" : "automation.stepsHelp")}</p>
      </section>

      <ConditionsEditor data={data} trigger={trigger} conditions={conditions} onChange={setConditions} />
    </div>
  );

  return (
    <ButtonEditor
      initial={{ label: name, color: "default", steps: [], form: null }}
      // On a schedule there is no row.
      rowDatabaseId={trigger.type === "schedule" ? null : data.id}
      pageId={null}
      defaultLabel=""
      automation={{
        title: automation ? t("automation.edit") : t("automation.new"),
        head,
        settings: { name, trigger, conditions, timeZone },
        steps,
        setSteps,
        stepsTitle: t("automation.do"),
        databaseId: data.id,
        variables: conditionVariables(conditionsFor(trigger, conditions)),
      }}
      onClose={onDone}
      onSave={async (config) => {
        const body = automationBody({ name, enabled: automation?.enabled ?? true, trigger, conditions, timeZone, steps: config.steps });
        const problem =
          incompleteProblem(trigger, body.steps) ??
          triggerStepsProblem(trigger, body.steps) ??
          aiStepFormProblem(body.steps) ??
          conditionsProblem(body.conditions, data);
        if (problem) return void showAlert(t(problem));
        const unknown = unknownAiVariable(body.steps);
        if (unknown) return void showAlert(t("automation.aiUnknownVariable", unknown));
        // Saving makes the person saving the one it runs as, with their access.
        if (asOther && !(await askConfirm(t("automation.confirmTakeOver", { name: automation!.createdByName })))) return;
        try {
          await api(automation ? `/automations/${automation.id}` : `/databases/${data.id}/automations`, { method: automation ? "PUT" : "POST", body });
          onDone();
        } catch (e) {
          void showAlert(e instanceof Error ? e.message : String(e));
        }
      }}
    />
  );
}

const GONE = "__gone__";

/** The value a column must take; empty for any change. Options and people are kept by id, so renaming one changes nothing. */
export function TargetValue({
  prop,
  value,
  onChange,
  className,
  choices,
  people,
}: {
  prop: DatabaseProperty;
  value: string | null;
  onChange: (v: string | null) => void;
  className: string;
  /** The people a person column can take, and everyone who can be named. */
  choices: readonly Named[];
  people: readonly Named[];
}) {
  const options = prop.config.options ?? [];
  if (prop.type === "checkbox")
    return (
      <Select className="py-2" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} aria-label={t("automation.to")}>
        <option value="">{t("automation.anyValue")}</option>
        <option value="true">{t("automation.checked")}</option>
        <option value="false">{t("automation.unchecked")}</option>
      </Select>
    );
  if (prop.type === "person") {
    // A name typed by hand selects the person it names; one that is nobody's, or an id nobody here has, is shown as saved.
    const chosen = value ? personOf(people, value) : undefined;
    const listed = !!chosen && choices.some((p) => p.id === chosen.id);
    return (
      <Select className="py-2" value={value && !listed ? GONE : (chosen?.id ?? "")} onChange={(e) => onChange(e.target.value || null)} aria-label={t("automation.to")}>
        <option value="">{t("automation.anyValue")}</option>
        {value && !listed && (
          <option value={GONE} disabled>
            {t("automation.becomes", { value: optionName(prop, value, people) })}
          </option>
        )}
        {choices.map((p) => (
          <option key={p.id} value={p.id}>
            {t("automation.becomes", { value: personLabel(choices, p) })}
          </option>
        ))}
      </Select>
    );
  }
  if (options.length) {
    // Older automations saved the option's name: it selects that option until another is chosen.
    const chosen = value ? optionOf(prop, value) : undefined;
    // A deleted option stays saved until another is chosen: it is shown as what it is, not as "any value".
    const gone = !!value && !chosen;
    return (
      <Select className="py-2" value={gone ? GONE : (chosen?.id ?? "")} onChange={(e) => onChange(e.target.value || null)} aria-label={t("automation.to")}>
        <option value="">{t("automation.anyValue")}</option>
        {gone && (
          <option value={GONE} disabled>
            {t("automation.becomes", { value: t("automation.optionGone") })}
          </option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {t("automation.becomes", { value: o.name })}
          </option>
        ))}
      </Select>
    );
  }
  return (
    <input
      className={`${className} w-auto min-w-40 flex-1`}
      value={value ?? ""}
      placeholder={t("automation.anyValue")}
      aria-label={t("automation.to")}
      onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
    />
  );
}

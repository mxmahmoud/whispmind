import {
  AUTOMATION_CONDITIONS_MAX,
  CHANGE_ORIGINS,
  COMPUTED_TYPES,
  DATE_OFFSET_MAX_DAYS,
  FILTER_OPERATORS_BY_KIND,
  filterGroupLeaves,
  filterKind,
  intlLocale,
  isActiveFilter,
  isRowTrigger,
  t,
  type Automation,
  type AutomationCondition,
  type AutomationRun,
  type AutomationSkipReason,
  type AutomationTrigger,
  type ButtonStep,
  type ChangeOrigin,
  type DatabaseData,
  type DatabaseProperty,
  type DateOffset,
  type DateOffsetUnit,
  type MessageKey,
  type PropertyType,
  type PublicUser,
  type RowCondition,
  type RowTrigger,
  type WeatherCondition,
} from "@whispmind/shared";

/*
 * The pure parts of the automations dialog (Automations.tsx, AutomationConditions.tsx): what a form holds, what it
 * saves, and what it says about a saved automation. No React here, so they can be tested alone.
 */

/* ---------- Triggers ---------- */

export type TriggerType = AutomationTrigger["type"];

/** Whether a trigger is about a row. A schedule and "only by hand" have none: no step and no condition can read one. */
export const hasRow = (trigger: AutomationTrigger): boolean => trigger.type !== "schedule" && trigger.type !== "manual";

/** Columns whose change can set an automation off: the ones people (or steps) fill in. */
export const watchable = (p: DatabaseProperty) => !COMPUTED_TYPES.includes(p.type);

/** The columns a trigger of this type may name. */
export const triggerColumns = (type: TriggerType, properties: DatabaseProperty[]) =>
  type === "date_reached" ? properties.filter((p) => p.type === "date") : type === "property_changed" ? properties.filter(watchable) : [];

const pad = (n: number) => String(n).padStart(2, "0");

/** A day as YYYY-MM-DD on the clock of this device. */
export const localDate = (at: Date) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

/** The time zone of this device, which new automations count their days in. */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * A fresh trigger of a type. Moving between row triggers keeps "changes made by"; the first suitable column is chosen
 * for those that name one. A schedule starts weekly on today's weekday at 8:00 on this device's clock.
 */
export function defaultTrigger(type: TriggerType, properties: DatabaseProperty[], previous?: AutomationTrigger, now = new Date(), zone = browserTimeZone()): AutomationTrigger {
  const from = previous && isRowTrigger(previous) ? previous.from : undefined;
  const origins = from ? { from } : {};
  // Only some origins can remove a row: the others are dropped when a trigger becomes "a row is removed".
  if (type === "row_removed") return withOrigins({ type, ...origins }, originsOf({ type, ...origins }));
  if (type === "row_added") return { type, ...origins };
  if (type === "row_changed") return { type, propertyIds: [], ...origins };
  if (type === "manual") return { type };
  if (type === "schedule")
    return {
      type,
      frequency: "weekly",
      interval: 1,
      weekdays: [now.getDay()],
      monthDay: now.getDate(),
      time: "08:00",
      timeZone: zone,
      startDate: localDate(now),
      endDate: null,
    };
  const first = triggerColumns(type, properties)[0];
  return type === "date_reached" ? { type, propertyId: first?.id ?? "" } : { type, propertyId: first?.id ?? "", to: null, ...origins };
}

/* ---------- "N days before" ---------- */

export type OffsetChoice = "day" | "1d" | "2d" | "1w" | "custom";
export const OFFSET_CHOICES: readonly OffsetChoice[] = ["day", "1d", "2d", "1w", "custom"];

const UNIT_MINUTES: Record<DateOffsetUnit, number> = { minutes: 1, hours: 60, days: 1440, weeks: 10080 };

/** The shortcut that names an offset, or "custom". No offset, or zero, is "on the day". */
export function offsetChoice(offset: DateOffset | undefined): OffsetChoice {
  if (!offset?.n) return "day";
  if (offset.unit === "days" && offset.n === 1) return "1d";
  if (offset.unit === "days" && offset.n === 2) return "2d";
  if (offset.unit === "weeks" && offset.n === 1) return "1w";
  return "custom";
}

/** The offset a shortcut sets. "Custom" keeps a custom offset already there, else starts at 3 days. */
export function choiceOffset(choice: OffsetChoice, current?: DateOffset): DateOffset | undefined {
  switch (choice) {
    case "day":
      return undefined;
    case "1d":
      return { n: 1, unit: "days" };
    case "2d":
      return { n: 2, unit: "days" };
    case "1w":
      return { n: 1, unit: "weeks" };
    case "custom":
      return current?.n ? current : { n: 3, unit: "days" };
  }
}

/** The most of a unit that stays within a year. */
export const offsetMax = (unit: DateOffsetUnit) => Math.floor((DATE_OFFSET_MAX_DAYS * 1440) / UNIT_MINUTES[unit]);

/** A typed offset made valid: a whole number from 1 up to a year in that unit. */
export function clampOffset(n: number, unit: DateOffsetUnit): DateOffset {
  const whole = Number.isFinite(n) ? Math.trunc(n) : 1;
  return { n: Math.min(offsetMax(unit), Math.max(1, whole)), unit };
}

/** "2 days", "3 hours". */
export const offsetText = (offset: DateOffset) => `${offset.n} ${t(`automation.offsetUnit.${offset.unit}` as MessageKey, { count: offset.n })}`;

/** A time as the time field of a form gives it; anything else (a cleared field) is no time. */
export const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/* ---------- Changes made by ---------- */

export const ORIGIN_LABELS: Record<ChangeOrigin, MessageKey> = {
  person: "automation.origin.person",
  form: "automation.origin.form",
  integration: "automation.origin.integration",
  agent: "automation.origin.agent",
  schedule: "automation.origin.schedule",
};

/**
 * The origins that can make a trigger fire. Rows are removed by people, by API tokens and AI clients (agent) and by
 * integrations only: forms add rows, schedules make them, and neither removes any (the removal routes in
 * routes/pages.ts and routes/databases.ts are the only places that set row_removed off).
 */
export const REMOVING_ORIGINS: readonly ChangeOrigin[] = ["person", "integration", "agent"];

/** The origins to offer for a trigger: all of them, or for a removed row only those that can remove one. */
export const originChoices = (trigger: AutomationTrigger): readonly ChangeOrigin[] => (trigger.type === "row_removed" ? REMOVING_ORIGINS : CHANGE_ORIGINS);

/** The origins a row trigger counts: all it can have when it names none. */
export const originsOf = (trigger: RowTrigger): ChangeOrigin[] => {
  const choices = originChoices(trigger);
  return trigger.from?.length ? choices.filter((o) => trigger.from!.includes(o)) : [...choices];
};

/** The trigger counting only these origins (at least one); all of its choices is the same as naming none. */
export function withOrigins(trigger: RowTrigger, origins: readonly ChangeOrigin[]): RowTrigger {
  const choices = originChoices(trigger);
  const chosen = choices.filter((o) => origins.includes(o));
  const next = { ...trigger };
  if (chosen.length === 0 || chosen.length === choices.length) delete next.from;
  else next.from = chosen;
  return next;
}

/** One origin switched on or off; the last one stays on. */
export function toggleOrigin(trigger: RowTrigger, origin: ChangeOrigin): RowTrigger {
  const current = originsOf(trigger);
  const next = current.includes(origin) ? current.filter((o) => o !== origin) : [...current, origin];
  return next.length ? withOrigins(trigger, next) : trigger;
}

/* ---------- What a trigger says ---------- */

/**
 * The option a saved `to` stands for: automations saved it by name, newer ones (and the API) by id, which survives a
 * rename. A name counts the way the server reads it (automations.ts): ignoring case and outer spaces. An id is tried first.
 */
export function optionOf(prop: DatabaseProperty | undefined, value: string) {
  const options = prop?.config.options ?? [];
  const wanted = value.trim().toLowerCase();
  return options.find((o) => o.id === value) ?? options.find((o) => o.name.trim().toLowerCase() === wanted);
}

/** Someone, by id and name; with their address when the server lists them. */
export type Named = Pick<PublicUser, "id" | "name"> & Partial<Pick<PublicUser, "email">>;

/** The people a dialog can name: those listed to the reader, and those in the rows' cells, who may have left since. */
export const namedPeople = (directory: readonly Named[] | undefined, inRows: Record<string, string> | undefined): Named[] => [
  ...(directory ?? []),
  ...Object.entries(inRows ?? {}).flatMap(([id, name]) => (directory?.some((p) => p.id === id) ? [] : [{ id, name }])),
];

/** The person a saved `to` of a person column stands for: by id, or by a name typed by hand, read as the server reads it. */
export function personOf(people: readonly Named[], value: string): Named | undefined {
  const wanted = value.trim().toLowerCase();
  return people.find((p) => p.id === value) ?? people.find((p) => p.name.trim().toLowerCase() === wanted);
}

/** Someone's name in a list of people, with their address when another person of the list has the same name. */
export const personLabel = (people: readonly Named[], person: Named): string =>
  person.email && people.some((p) => p.id !== person.id && p.name.trim().toLowerCase() === person.name.trim().toLowerCase()) ? `${person.name} (${person.email})` : person.name;

const PERSON_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * What a saved `to` is shown as: the option's or the person's name, never an id. For a column with options, a value that
 * matches none of them (the option was deleted) has no name to give, and says so; as does the id of someone the reader
 * can't see. Other columns show the text as written, and so does a person column for a name that is nobody's.
 */
export function optionName(prop: DatabaseProperty | undefined, value: string, people: readonly Named[] = []): string {
  if (prop?.type === "person") return personOf(people, value)?.name ?? (PERSON_ID.test(value.trim()) ? t("automation.unknownPerson") : value);
  if (!prop?.config.options?.length) return value;
  return optionOf(prop, value)?.name ?? t("automation.optionGone");
}

/** "When a row is added", "2 days before the date in Due arrives (People, Forms only)"… A schedule is told by its caller. */
export function whenText(trigger: AutomationTrigger, properties: DatabaseProperty[], people: readonly Named[] = []): string {
  const column = (id: string) => properties.find((p) => p.id === id);
  let when: string;
  if (trigger.type === "row_added") when = t("automation.when.row_added");
  else if (trigger.type === "row_removed") when = t("automation.when.row_removed");
  else if (trigger.type === "schedule") when = t("automation.trigger.schedule");
  else if (trigger.type === "manual") when = t("automation.trigger.manual");
  else if (trigger.type === "row_changed") {
    // Without listed columns any column a person fills in counts.
    const names = trigger.propertyIds.map((id) => column(id)?.name ?? "?");
    when = names.length
      ? t("automation.when.changes", { column: new Intl.ListFormat(intlLocale(), { type: "disjunction" }).format(names) })
      : t("routine.line.rowChanged");
  }
  else if (trigger.type === "date_reached") {
    const name = column(trigger.propertyId)?.name ?? "?";
    when = trigger.offset?.n
      ? t("automation.when.date_before", { offset: offsetText(trigger.offset), column: name })
      : t("automation.when.date_reached", { column: name });
  } else {
    const prop = column(trigger.propertyId);
    const name = prop?.name ?? "?";
    when = trigger.to ? t("automation.when.becomes", { column: name, value: optionName(prop, trigger.to, people) }) : t("automation.when.changes", { column: name });
  }
  if (!isRowTrigger(trigger) || !trigger.from?.length) return when;
  const counted = originsOf(trigger);
  if (counted.length === originChoices(trigger).length) return when;
  // Origins that can't set this trigger off (saved through the API) still say what was asked for.
  const who = counted.length ? counted : CHANGE_ORIGINS.filter((o) => trigger.from!.includes(o));
  return t("automation.when.by", { when, who: who.map((o) => t(ORIGIN_LABELS[o])).join(", ") });
}

/* ---------- Time zone ---------- */

/** The zones to offer: the server's (null), this device's, and the one saved when it is another. */
export function zoneChoices(saved: string | null, device: string): (string | null)[] {
  return [null, device, ...(saved && saved !== device ? [saved] : [])];
}

/** The zone a new automation counts days in: this device's. An edited one keeps its own, even none. */
export const initialZone = (automation: Automation | null, device = browserTimeZone()) => (automation ? automation.timeZone : device);

/* ---------- Conditions ("only if") ---------- */

/** Column types a row condition can't read (the server refuses them too: automations.ts, CONDITION_REFUSED_TYPES). */
export const CONDITION_REFUSED_TYPES: readonly PropertyType[] = ["formula", "rollup", "relation", "button"];

/** The columns a row condition may test. */
export const conditionColumns = (properties: DatabaseProperty[]) => properties.filter((p) => !CONDITION_REFUSED_TYPES.includes(p.type));

/** The database as the condition editor sees it: only the columns a condition may test. */
export const conditionData = (data: DatabaseData): DatabaseData => ({ ...data, properties: conditionColumns(data.properties) });

/** A new row condition on the first column that can be tested; null when there is none. */
export function newRowCondition(data: DatabaseData): RowCondition | null {
  const scope = conditionData(data);
  const first = scope.properties[0];
  if (!first) return null;
  // The first test its column offers, still without a value (as a new rule of a view's filter starts).
  const rule = { propertyId: first.id, operator: FILTER_OPERATORS_BY_KIND[filterKind(first, scope)][0]!, value: null };
  return { type: "row", filter: { mode: "and", children: [rule] } };
}

export const TEMPERATURE_CONDITIONS = ["max_above", "max_below", "min_below"] as const;
export const isTemperature = (is: WeatherCondition["is"]) => (TEMPERATURE_CONDITIONS as readonly string[]).includes(is);

/** A weather condition with no place chosen yet: rain today. */
export const newWeatherCondition = (): WeatherCondition => ({ type: "weather", place: { name: "", latitude: 0, longitude: 0 }, day: 0, is: "rain" });

/** The same condition asking another thing: a temperature has a value (0 °C until changed), the others none. */
export function withWeatherIs(condition: WeatherCondition, is: WeatherCondition["is"]): WeatherCondition {
  const { value: kept, ...rest } = condition;
  return isTemperature(is) ? { ...rest, is, value: kept ?? 0 } : { ...rest, is };
}

/** The conditions a trigger can use: without a row, only weather conditions stay. */
export const conditionsFor = (trigger: AutomationTrigger, conditions: AutomationCondition[]) =>
  hasRow(trigger) ? conditions : conditions.filter((c) => c.type !== "row");

export const canAddCondition = (conditions: AutomationCondition[]) => conditions.length < AUTOMATION_CONDITIONS_MAX;

/** What stops a save, as the key of its message: a rule without a value or a column that is gone, or no place chosen. */
export function conditionsProblem(conditions: AutomationCondition[], data: DatabaseData): MessageKey | null {
  const scope = conditionData(data);
  for (const c of conditions) {
    if (c.type === "weather") {
      if (!c.place.name.trim()) return "automation.weather.noPlace";
      continue;
    }
    for (const f of filterGroupLeaves(c.filter)) if (!isActiveFilter(f, { properties: scope.properties, rows: [] })) return "automation.badCondition";
  }
  return null;
}

/** The variables of the forecast, which the steps can use when a weather condition has it read (automations.ts, weatherVars). */
export const WEATHER_VARIABLES: readonly string[] = ["weather.summary", "weather.max", "weather.min", "weather.date", "weather.place"];

/** The variables the conditions give the steps. */
export const conditionVariables = (conditions: readonly AutomationCondition[]): readonly string[] =>
  conditions.some((c) => c.type === "weather") ? WEATHER_VARIABLES : [];

/* ---------- Steps ---------- */

/** An address that can be called: complete, or one that a variable gives. */
const WEB_ADDRESS = /^(https?:\/\/\S|\{\{)/i;

/** What is still missing, as the key of its message: a column for the trigger, a step, or what a step can't do without. */
export function incompleteProblem(trigger: AutomationTrigger, steps: readonly ButtonStep[]): MessageKey | null {
  if ("propertyId" in trigger && !trigger.propertyId) return "automation.badTrigger";
  if (!steps.length) return "automation.noSteps";
  for (const s of steps) {
    if (s.type === "add_row" && !s.databaseId) return "automation.stepNoDatabase";
    if (s.type === "webhook" && !WEB_ADDRESS.test(s.url.trim())) return "automation.stepNoAddress";
    if (s.type === "open" && !s.url.trim()) return "button.badUrl";
    if (s.type === "notify") {
      if (!s.to.length) return "automation.stepNobody";
      if (s.to.some((target) => target.kind === "people" && !target.propertyId)) return "button.notifyNoPeopleColumn";
    }
  }
  return null;
}

/** A removed row is in the trash: its steps may read it, not change it or write into it (the server refuses these). */
export const changesRemovedRow = (s: ButtonStep) => s.type === "update_row" || (s.type === "append_page" && !s.pageId);

/** The steps that act on a row, which a schedule and "only by hand" don't have. */
export const needsRow = (s: ButtonStep) =>
  s.type === "update_row" ||
  (s.type === "append_page" && !s.pageId) ||
  (s.type === "notify" && s.to.some((target) => target.kind === "people")) ||
  (s.type === "ai" && (s.sources.row || !!s.sources.rowUrl));

/** An AI step as it runs without a row: without what it reads of one. The steps after it keep using its result. */
const withoutRow = (s: ButtonStep): ButtonStep => (s.type === "ai" ? { ...s, sources: { ...s.sources, row: false, rowUrl: null } } : s);

/** A step that would be refused for this trigger, as the message to show; null when they fit. */
export function triggerStepsProblem(trigger: AutomationTrigger, steps: ButtonStep[]): MessageKey | null {
  if (trigger.type === "row_removed" && steps.some(changesRemovedRow)) return "automation.removedNoChange";
  if (!hasRow(trigger) && steps.some(needsRow)) return "automation.scheduleNoRow";
  return null;
}

/** What a trigger gives the steps: a row, a row that is removed (read only), or none. */
const rowOf = (trigger: AutomationTrigger): "row" | "removed" | "none" => (!hasRow(trigger) ? "none" : trigger.type === "row_removed" ? "removed" : "row");

/** The step to start from, with nothing written in it. Without a database there is only telling the person themselves. */
function firstStep(trigger: AutomationTrigger, databaseId: string | null): ButtonStep {
  if (databaseId === null) return { type: "notify", to: [{ kind: "runner" }], title: "" };
  switch (rowOf(trigger)) {
    case "none":
      return { type: "add_row", databaseId, values: {}, open: false };
    case "removed":
      return { type: "notify", to: [{ kind: "runner" }], title: "" };
    case "row":
      return { type: "update_row", values: {} };
  }
}

/** What the steps start as: those saved or of an example, else one that fits the trigger. */
export const initialSteps = (written: readonly ButtonStep[] | undefined, trigger: AutomationTrigger, databaseId: string | null): ButtonStep[] =>
  written?.length ? [...written] : [firstStep(trigger, databaseId)];

/**
 * The steps once another trigger is chosen. What someone wrote stays, also a step the new trigger can't have: they are
 * told when they save (triggerStepsProblem), or go back to the trigger they had. Only the empty step to start from gives
 * way to the one of the new trigger.
 */
export function stepsFor(steps: readonly ButtonStep[], from: AutomationTrigger, to: AutomationTrigger, databaseId: string | null): ButtonStep[] {
  if (rowOf(from) === rowOf(to)) return [...steps];
  const empty = JSON.stringify(firstStep(from, databaseId));
  const written = steps.filter((s) => JSON.stringify(s) !== empty);
  return written.length ? written : [firstStep(to, databaseId)];
}

/* ---------- Runs ---------- */

const SKIP_TEXTS: Record<AutomationSkipReason, MessageKey> = {
  nothing: "automation.skipped",
  conditions: "automation.skip.conditions",
  weather_unavailable: "automation.skip.weather_unavailable",
  busy: "automation.skip.busy",
  provider_unavailable: "automation.skip.provider_unavailable",
  ai_off: "automation.skip.ai_off",
  budget: "automation.skip.budget",
  loop_guard: "automation.skip.loop_guard",
  changed: "automation.skip.changed",
  no_web: "automation.skip.no_web",
  daily_limit: "automation.skip.daily_limit",
  hourly_limit: "automation.skip.hourly_limit",
  holds_full: "automation.skip.holds_full",
  dismissed: "automation.skip.dismissed",
  expired: "automation.skip.expired",
};

/** What a run's state adds to its line: where it stands, or why it was skipped. Null for a run that went through or failed. */
export function runStateKey(run: Pick<AutomationRun, "status" | "reason">): MessageKey | null {
  switch (run.status) {
    case "queued":
      return "automation.state.queued";
    case "running":
      return "automation.state.running";
    case "waiting":
      return "automation.state.waiting";
    case "held":
      return "automation.state.held";
    case "skipped":
      return SKIP_TEXTS[run.reason ?? "nothing"] ?? SKIP_TEXTS.nothing;
    default:
      return null;
  }
}

/** How long a run took: "92 ms", "4.2 sec", "1 min 42 sec". */
export function durationText(ms: number): string {
  const unit = (value: number, name: "millisecond" | "second" | "minute", maximumFractionDigits = 0) =>
    new Intl.NumberFormat(intlLocale(), { style: "unit", unit: name, unitDisplay: "short", maximumFractionDigits }).format(value);
  if (ms < 1000) return unit(ms, "millisecond");
  if (ms < 9950) return unit(ms / 1000, "second", 1);
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return unit(seconds, "second");
  const rest = seconds % 60;
  return unit(Math.floor(seconds / 60), "minute") + (rest ? ` ${unit(rest, "second")}` : "");
}

/** Whether a run is still on its way: the list keeps asking while one is. */
export const liveRun = (run: Pick<AutomationRun, "status"> | undefined) => run?.status === "queued" || run?.status === "running" || run?.status === "waiting";

export const hasLiveRun = (list: readonly Pick<Automation, "runs">[] | undefined) => !!list?.some((a) => liveRun(a.runs[0]));

/* ---------- Who it runs as ---------- */

type Viewer = Pick<PublicUser, "id" | "role"> | null | undefined;

/** "Run now" is for a schedule, and for the person it runs as or an administrator. */
export const canRunNow = (a: Pick<Automation, "trigger" | "createdBy">, user: Viewer) =>
  a.trigger.type === "schedule" && !!user && (a.createdBy === user.id || user.role === "admin");

/** "Run again" is for a run that failed or was skipped, and for the person it runs as or an administrator. */
export const canRunAgain = (a: Pick<Automation, "createdBy">, run: Pick<AutomationRun, "status"> | undefined, user: Viewer) =>
  (run?.status === "error" || run?.status === "skipped") && !!user && (a.createdBy === user.id || user.role === "admin");

/** Saving makes the person saving the one it runs as, so someone else's asks first. */
export const takesOver = (a: Pick<Automation, "createdBy"> | null, user: Viewer) => !!a && !!user && a.createdBy !== user.id;

/* ---------- Saving ---------- */

export interface AutomationForm {
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  timeZone: string | null;
  steps: ButtonStep[];
}

/**
 * What is sent: the conditions always (an empty list removes them), the time zone as chosen (null is the server's).
 * Without a row an AI step has nothing of one to read, so that part of it is left out here and not in the form: it comes
 * back with a trigger that has one.
 */
export function automationBody(form: AutomationForm) {
  return {
    name: form.name.trim(),
    enabled: form.enabled,
    trigger: form.trigger,
    steps: hasRow(form.trigger) ? form.steps : form.steps.map(withoutRow),
    conditions: conditionsFor(form.trigger, form.conditions),
    timeZone: form.trigger.type === "schedule" ? null : form.timeZone,
  };
}

/* ---------- Examples to start from ---------- */

export const STARTERS = ["remind", "added", "weekly"] as const;
export type StarterId = (typeof STARTERS)[number];

export interface Draft {
  name: string;
  trigger: AutomationTrigger;
  steps: ButtonStep[];
}

/** `{{row.<column>}}`, by the column's name unless the name would break the placeholder. */
export const rowVariable = (p: DatabaseProperty) => `{{row.${/[{}]/.test(p.name) ? p.id : p.name}}}`;

/** An example to start from, ready to edit; null when the database lacks what it needs (a date column). */
export function starterDraft(id: StarterId, data: Pick<DatabaseData, "properties">, now = new Date(), zone = browserTimeZone()): Draft | null {
  const title = data.properties.find((p) => p.type === "title");
  const named = title ? rowVariable(title) : "";
  if (id === "remind") {
    const date = data.properties.find((p) => p.type === "date");
    if (!date) return null;
    return {
      name: t("automation.starter.remind.name"),
      trigger: { type: "date_reached", propertyId: date.id, offset: { n: 1, unit: "days" } },
      steps: [{ type: "notify", to: [{ kind: "runner" }], title: t("automation.starter.remind.notice", { title: named }).trim() }],
    };
  }
  if (id === "added")
    return {
      name: t("automation.starter.added.name"),
      trigger: { type: "row_added" },
      steps: [{ type: "notify", to: [{ kind: "runner" }], title: t("automation.starter.added.notice", { title: named }).trim() }],
    };
  return {
    name: t("automation.starter.weekly.name"),
    trigger: { ...(defaultTrigger("schedule", data.properties, undefined, now, zone) as Extract<AutomationTrigger, { type: "schedule" }>), weekdays: [1], time: "08:00" },
    steps: [{ type: "notify", to: [{ kind: "runner" }], title: t("automation.starter.weekly.notice") }],
  };
}

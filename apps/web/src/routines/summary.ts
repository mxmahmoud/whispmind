import {
  currentLocale,
  dateTimeFormat,
  intlLocale,
  isRowTrigger,
  scheduleRules,
  t,
  type AiStepSources,
  type AutomationCondition,
  type AutomationRun,
  type AutomationTrigger,
  type ButtonStep,
  type DatabaseProperty,
  type MessageKey,
  type NotifyTarget,
  type RecurrenceRule,
  type RoutineRefs,
  type RoutineSummary,
  type ScheduleTrigger,
  type TaskResult,
  type WeatherCondition,
} from "@whispmind/shared";
import { fixedInterval, frequencyChoice, monthDayText, recurrenceText } from "../components/recurrenceChoice";
import {
  browserTimeZone,
  conditionsFor,
  hasRow,
  localDate,
  offsetText,
  optionName,
  ORIGIN_LABELS,
  originChoices,
  originsOf,
  runStateKey,
} from "../database/automationForm";
import { asksFirst, hasUnreadable, isUnreadable, leftToDo, replacesNotices, rowsOf, sourcesOf, toldOf, type RoutineForm, type RowsTarget, type SectionId } from "./form";
import { needsDatabase, whenChoiceLabel, whenChoiceOf } from "./when";

/*
 * A routine in words: the sentence on top of its overlay, the value of each closed row, the second line of the list,
 * the line of a run and of a folded step. Everything is built from what the server gave this viewer: names come from
 * `refs` and the columns they can read, never an id, never a weather place, an address or the instruction. No React
 * here, so it can be tested alone.
 */

export interface SummaryOptions {
  /** The columns of the routine's database, once they are loaded. */
  properties?: readonly DatabaseProperty[];
  /** Those of the database that a task adds rows to, once they are needed and loaded. */
  target?: readonly DatabaseProperty[];
  /** And its views. */
  targetViews?: RowsTarget["views"];
  now?: Date;
  /** Whom someone else's routine runs as. */
  ownerName?: string | null;
}

export interface SentenceOptions extends SummaryOptions {
  /** Someone else's routine the viewer may not change. */
  reduced?: boolean;
  /**
   * For where the whole sentence has no room: without what is read, which the row "What it may read" says in the same
   * words, and without "you" among those told where it asks first, which tells its owner anyway.
   */
  short?: boolean;
}

export interface ClosedLineOptions extends SummaryOptions {
  /** On a phone: only what is set, in the fewest words. */
  short?: boolean;
}

/**
 * Whom the routine runs as, by name, or null for the person looking at it: "you" is said to nobody else. That stays so
 * until someone who may take it over has saved it.
 */
export const ownerOf = (form: RoutineForm, { ownerName }: Pick<SummaryOptions, "ownerName">): string | null => (form.owned ? null : ownerName || t("routine.sentence.someone"));

/* ---------- Names ---------- */

/** A name as this language quotes it. */
const quoted = (name: string) => t("routine.sentence.named", { name });

/** A page or database by its title. `after`: the form that follows a preposition, where the language has one. */
function pageName(refs: RoutineRefs, id: string | null, after = false): string {
  const page = id ? refs.pages[id] : undefined;
  if (!page) return t(after ? "routine.sentence.unknownPageIn" : "routine.sentence.unknownPage");
  return quoted(page.title || t("common.untitled"));
}

const columnName = (properties: readonly DatabaseProperty[] | undefined, id: string): string | null => {
  const column = properties?.find((p) => p.id === id);
  return column ? quoted(column.name) : null;
};

export const andList = (items: string[]) => new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(items);

export const capital = (text: string) => text.charAt(0).toLocaleUpperCase(intlLocale()) + text.slice(1);

/** A day of a schedule's fields ("2027-06-30"), written out. */
const dayText = (day: string) => dateTimeFormat({ dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/* ---------- When ---------- */

// 2023-01-01 was a Sunday.
const weekday = (day: number) => {
  const name = dateTimeFormat({ weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, 1 + day)));
  // Turkish writes the day of a date with a capital, as Intl gives it, and a day that comes back without one.
  return currentLocale() === "tr" ? name.toLocaleLowerCase("tr") : name;
};

const mondayFirst = (days: readonly number[]) => [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
const weekdaysText = (days: readonly number[]) => andList(mondayFirst(days).map(weekday));

/** "08:00, 12:00 and 15:00", in order: in English without the comma before "and", which would part the times. */
const timesText = (times: readonly string[]) =>
  new Intl.ListFormat(currentLocale() === "en" ? "en-GB" : intlLocale(), { type: "conjunction" }).format([...new Set(times)].sort());

/** The days of a further time, as they stand before "also at": "Saturdays", "on day 1 of the month". */
function daysText({ frequency, weekdays, monthDay }: RecurrenceRule): string {
  if (frequency === "daily") return t("routine.sentence.on.daily");
  if (frequency === "monthly") return t("routine.sentence.on.monthly", { day: monthDayText(monthDay) });
  return andList(mondayFirst(weekdays).map((day) => t(`routine.sentence.on.${day}` as MessageKey)));
}

/**
 * The times of a schedule in words: those on the days of the first one, and `also`, which puts the times on other days
 * after a phrase that says the first ones. Times that name the same days, in whatever way, stand together.
 */
function timesOf(trigger: ScheduleTrigger): { times: string; also: (phrase: string) => string } {
  type Group = { rule: RecurrenceRule; times: string[] };
  const groups = new Map<string, Group>();
  for (const rule of scheduleRules(trigger)) {
    const days = rule.frequency === "weekly" ? mondayFirst(rule.weekdays) : rule.frequency === "monthly" ? rule.monthDay : null;
    const key = JSON.stringify([rule.frequency, rule.interval, days]);
    const group = groups.get(key);
    if (group) group.times.push(rule.time);
    else groups.set(key, { rule, times: [rule.time] });
  }
  const [first, ...others] = [...groups.values()] as [Group, ...Group[]];
  const everyDay = first.rule.frequency === "daily" && first.rule.interval === 1;
  return {
    times: timesText(first.times),
    also: (phrase) =>
      others.reduce((text, { rule, times }) => {
        // What runs every day anyway isn't said again for some of them, nor a weekday that is still to be chosen.
        const more = everyDay ? times.filter((time) => !first.times.includes(time)) : times;
        if (!more.length || (rule.frequency === "weekly" && !rule.weekdays.length)) return text;
        return t("routine.sentence.also", { phrase: text, days: daysText(rule), time: timesText(more) });
      }, phrase),
  };
}

/** "Every Thursday at 08:00", "Every 2 weeks on Thursday at 08:00"; what has no weekday reads as it does elsewhere. */
function scheduleText(trigger: ScheduleTrigger, now: Date): string {
  const { frequency, interval, weekdays } = trigger;
  const { times: time, also } = timesOf(trigger);
  let text: string;
  if (frequency === "weekly" && interval === 1 && weekdays.length) {
    text = t("routine.sentence.weekly", { days: weekdaysText(weekdays), time });
  } else if (frequency === "weekly" && !weekdays.length) {
    text = t("recurrence.summary.daily", { every: t("recurrence.every.weekly", { count: interval }), time });
  } else if (frequency === "weekly") {
    const every = t("recurrence.every.weekly", { count: interval });
    text = t("routine.sentence.everyWeeks", { every, days: weekdaysText(weekdays), time });
  } else {
    text = recurrenceText({ ...trigger, time, parentId: null, dateProperty: null, enabled: true });
  }
  text = also(text);
  return trigger.startDate > localDate(now) ? t("routine.sentence.from", { phrase: text, date: dayText(trigger.startDate) }) : text;
}

function originText(trigger: AutomationTrigger): string | null {
  if (!isRowTrigger(trigger) || !trigger.from?.length) return null;
  const counted = originsOf(trigger);
  if (counted.length === originChoices(trigger).length) return null;
  const who = counted.length ? counted : trigger.from;
  return who.map((o) => t(ORIGIN_LABELS[o])).join(", ");
}

interface WhenNames {
  refs: RoutineRefs;
  properties?: readonly DatabaseProperty[];
  /** The database to name; null leaves it out (the list says it in front, or there is none yet). */
  databaseId: string | null;
}

function dateText(trigger: Extract<AutomationTrigger, { type: "date_reached" }>, { refs, properties, databaseId }: WhenNames): string {
  const column = columnName(properties, trigger.propertyId);
  const database = databaseId ? pageName(refs, databaseId, true) : null;
  let text: string;
  if (trigger.offset?.n) {
    const offset = offsetText(trigger.offset);
    text = column ? t("routine.sentence.before", { offset, column }) : t("routine.sentence.beforeAny", { offset });
    if (database) text = t("routine.sentence.inDatabase", { phrase: text, database });
  } else if (database) {
    text = column ? t("routine.sentence.arrivesIn", { column, database }) : t("routine.sentence.arrivesAnyIn", { database });
  } else {
    text = column ? t("routine.sentence.arrives", { column }) : t("routine.sentence.arrivesAny");
  }
  return trigger.time ? t("routine.sentence.atTime", { phrase: text, time: trigger.time }) : text;
}

function changeText(trigger: Extract<AutomationTrigger, { type: "row_added" | "row_removed" | "row_changed" | "property_changed" }>, names: WhenNames): string {
  const { refs, properties } = names;
  const database = names.databaseId ? pageName(refs, names.databaseId, true) : null;
  if (trigger.type === "row_added") return database ? t("routine.sentence.addedIn", { database }) : t("automation.when.row_added");
  if (trigger.type === "row_removed") return database ? t("routine.sentence.removedIn", { database }) : t("automation.when.row_removed");
  const ids = trigger.type === "row_changed" ? (trigger.propertyIds ?? []) : [trigger.propertyId];
  const found = ids.map((id) => columnName(properties, id)).filter((name): name is string => name !== null);
  const columns = found.length === ids.length && found.length ? new Intl.ListFormat(intlLocale(), { type: "disjunction" }).format(found) : null;
  if (!columns) return database ? t("routine.sentence.changedIn", { database }) : t("routine.line.rowChanged");
  if (trigger.type === "property_changed" && trigger.to) {
    const people = Object.entries(refs.people).map(([id, person]) => ({ id, name: person.name }));
    const value = quoted(optionName(properties?.find((p) => p.id === trigger.propertyId), trigger.to, people));
    return database ? t("routine.sentence.becomesIn", { column: columns, value, database }) : t("automation.when.becomes", { column: columns, value });
  }
  return database ? t("routine.sentence.columnIn", { column: columns, database }) : t("automation.when.changes", { column: columns });
}

/** The trigger in words. */
function triggerText(trigger: AutomationTrigger, names: WhenNames, now: Date): string {
  if (isUnreadable(trigger)) return t("automation.trigger.unreadable");
  if (trigger.type === "schedule") return scheduleText(trigger, now);
  if (trigger.type === "manual") return t("automation.trigger.manual");
  const text = trigger.type === "date_reached" ? dateText(trigger, names) : changeText(trigger, names);
  const who = originText(trigger);
  return who ? t("automation.when.by", { when: text, who }) : text;
}

function forecastWords(forecast: WeatherCondition) {
  return {
    weather: t(`routine.sentence.weather.${forecast.is}` as MessageKey, { value: forecast.value ?? 0 }),
    day: forecast.day === 0 ? t("routine.sentence.today") : forecast.day === 1 ? t("routine.sentence.tomorrow") : t("routine.sentence.inDays", { count: forecast.day }),
  };
}

const withForecast = (phrase: string, forecast: WeatherCondition) => t("routine.sentence.ifForecast", { phrase, ...forecastWords(forecast) });

const forecastOf = (trigger: AutomationTrigger, conditions: AutomationCondition[]) =>
  conditionsFor(trigger, conditions).find((c): c is WeatherCondition => c.type === "weather");

/** The "When" of a form, with its database named when it has one. */
function formWhen(form: RoutineForm, refs: RoutineRefs, { properties, now = new Date() }: SummaryOptions): string {
  return triggerText(form.when, { refs, properties, databaseId: needsDatabase(whenChoiceOf(form.when)) ? form.databaseId : null }, now);
}

/* ---------- Who ---------- */

/**
 * The people of these targets, apart from the person themselves: by count, or by the column that holds them. `to`: as
 * those something is sent to, which some languages say differently.
 */
function others(targets: readonly NotifyTarget[], properties: readonly DatabaseProperty[] | undefined, to = false): string[] {
  const ids = new Set(targets.flatMap((target) => (target.kind === "users" ? target.userIds : [])));
  return [
    ...(ids.size ? [t("routine.sentence.people", { count: ids.size })] : []),
    ...targets.flatMap((target) =>
      target.kind === "people"
        ? [t(to ? "routine.sentence.toColumn" : "routine.sentence.column", { column: columnName(properties, target.propertyId) ?? t("routine.sentence.aColumn") })]
        : [],
    ),
  ];
}

const tellsRunner = (targets: readonly NotifyTarget[]) => targets.some((target) => target.kind === "runner");

/**
 * "Sends you a message" and the like: `you` for the person alone, which some languages say differently. `owner`: the
 * name in place of "you", of someone else's routine.
 */
function addressed(
  targets: readonly NotifyTarget[],
  properties: readonly DatabaseProperty[] | undefined,
  owner: string | null,
  you: MessageKey,
  self: MessageKey,
  general: MessageKey,
  /** `general` where "you" is not among them, in the languages that say it shorter then. */
  without = general,
): string | null {
  const rest = others(targets, properties, self === "routine.sentence.toYou");
  const runner = tellsRunner(targets);
  if (runner && !rest.length && !owner) return t(you);
  const who = [...(runner ? [owner ?? t(self)] : []), ...rest];
  return who.length ? t(runner && !owner ? general : without, { who: andList(who) }) : null;
}

/* ---------- What it reads and does ---------- */

function readItems(sources: AiStepSources, row: boolean): string[] {
  const views = sources.viewId ? 1 : 0;
  const databases = (sources.databases?.length ?? 0) + views;
  return [
    ...(sources.pages?.length ? [t("fileImport.count.pages", { count: sources.pages.length })] : []),
    ...(databases ? [t("fileImport.count.databases", { count: databases })] : []),
    ...(row && (sources.row || sources.rowUrl) ? [t("routine.sentence.theRow")] : []),
  ];
}

/** Where the result of a task goes; null while its place is not chosen. */
function resultText(form: RoutineForm, refs: RoutineRefs, { target }: SummaryOptions): string | null {
  const { result } = form.task;
  if (result.to === "rows") {
    if (!result.databaseId) return null;
    const database = pageName(refs, result.databaseId, true);
    return result.each
      ? t("routine.sentence.rowsEach", { count: result.max, column: columnName(target, result.each.propertyId) ?? t("routine.sentence.aColumn"), database })
      : t("routine.sentence.rows", { count: result.max, database });
  }
  const ifAny = (phrase: string) => (result.mayBeEmpty ? t("routine.sentence.ifAny", { phrase }) : phrase);
  if (result.to === "append") return result.pageId ? ifAny(t("routine.sentence.append", { page: pageName(refs, result.pageId, true) })) : null;
  if (result.to === "page") return result.parentId ? ifAny(t("routine.sentence.newPage", { page: pageName(refs, result.parentId, true) })) : null;
  return ifAny(t("routine.sentence.writes"));
}

/** What it does, without a full stop; null while there is nothing to say. */
function whatText(form: RoutineForm, refs: RoutineRefs, opts: SentenceOptions): string | null {
  const { properties } = opts;
  const owner = ownerOf(form, opts);
  if (form.kind === "steps") return form.steps.length ? t("routine.sentence.steps", { count: form.steps.length }) : null;
  if (form.kind === "message") {
    const { message } = form;
    if (!hasRow(form.when) && !message.title?.trim() && !message.body?.trim()) return null;
    return message.quiet
      ? addressed(message.to ?? [], properties, owner, "routine.sentence.sendsYouQuietly", "routine.sentence.toYou", "routine.sentence.sendsQuietly")
      : addressed(message.to ?? [], properties, owner, "routine.sentence.sendsYou", "routine.sentence.toYou", "routine.sentence.sends");
  }
  if (!form.task.instructions.trim()) return null;
  const { sources } = form.task;
  const read = sources.workspace ? [] : readItems(sources, hasRow(form.when));
  const result = resultText(form, refs, opts);
  if (opts.short && result) return result;
  const parts = [
    ...(sources.workspace ? [owner ? t("routine.sentence.readsAllOf", { name: owner }) : t("routine.sentence.readsAll")] : []),
    ...(read.length ? [t("routine.sentence.reads", { what: andList(read) })] : []),
    ...(sources.web ? [t("routine.sentence.searches")] : []),
    ...(result ? [result] : []),
    ...(result && form.task.result.to === "rows" && form.task.result.rate ? [t(form.task.result.rate.onlyNew ? "routine.sentence.ratesNew" : "routine.sentence.rates")] : []),
  ];
  return parts.length ? andList(parts) : null;
}

/** The sentences after the colon: whether it asks first, and who hears of a task. */
function toldText(form: RoutineForm, opts: SentenceOptions): string[] {
  if (form.kind !== "task" && form.kind !== "steps") return [];
  const { properties } = opts;
  const owner = ownerOf(form, opts);
  const ask = asksFirst(form);
  const told = form.kind === "task" ? form.task.told : null;
  const parts = ask ? [owner ? t("routine.sentence.asksOther", { name: owner }) : t("routine.sentence.asks")] : [];
  // Who asks first tells its owner anyway, so that alone is not said twice.
  if (told && !(ask && !told.quiet && told.to.every((target) => target.kind === "runner"))) {
    const to = opts.short && ask ? told.to.filter((target) => target.kind !== "runner") : told.to;
    const text = told.quiet
      ? addressed(to, properties, owner, "routine.sentence.tellsYouQuietly", "routine.sentence.youTold", "routine.sentence.tellsQuietly")
      : addressed(to, properties, owner, "routine.sentence.tellsYou", "routine.sentence.youTold", "routine.sentence.tells", "routine.sentence.tellsOthers");
    if (text) parts.push(text);
  }
  return parts;
}

/** The columns and views that leftToDo looks at, as far as they are loaded. */
const columnsOf = ({ properties, target, targetViews }: SummaryOptions) => ({
  database: properties ? { properties: [...properties] } : null,
  target: target ? { properties: [...target], ...(targetViews ? { views: targetViews } : {}) } : null,
});

/* ---------- The sentence ---------- */

/** The kind of a "When" of which only the type is known. */
const kindText = (type: AutomationTrigger["type"]) =>
  isUnreadable({ type }) ? t("automation.trigger.unreadable") : whenChoiceLabel(whenChoiceOf({ type } as AutomationTrigger));

/** All that is said of someone else's routine: the kind of its "When", and whom it runs as. */
export function reducedSentence(type: AutomationTrigger["type"], ownerName: string | null | undefined): string {
  return t("routine.sentence.reduced", {
    when: kindText(type),
    name: ownerName || t("routine.sentence.someone"),
  });
}

/**
 * "{when}: {what}. {told}." and, apart from it, how much is left to do (null when nothing is), so that the overlay can
 * colour that part.
 */
export function sentenceParts(form: RoutineForm, refs: RoutineRefs, opts: SentenceOptions = {}): { text: string; left: string | null } {
  if (opts.reduced) return { text: reducedSentence(form.when.type, opts.ownerName), left: null };
  const count = leftToDo(form, columnsOf(opts)).length;
  const left = count ? t("routine.sentence.left", { count }) : null;
  // What can't be read can't be put in words either, and counting it as an ordinary step would mislead.
  if (hasUnreadable(form)) return { text: t("routine.editor.unreadable"), left };
  const forecast = forecastOf(form.when, form.conditions);
  const plain = formWhen(form, refs, opts);
  const what = whatText(form, refs, opts);
  let head = t("routine.sentence.whenWhat", { when: forecast ? withForecast(plain, forecast) : plain, what: what ?? "…" });
  // No full stop after the dots that stand for a missing part.
  if (!what) head = head.replace("….", "…");
  return { text: [head, ...toldText(form, opts)].join(" "), left };
}

export function sentence(form: RoutineForm, refs: RoutineRefs, opts: SentenceOptions = {}): string {
  const { text, left } = sentenceParts(form, refs, opts);
  return left ? `${text} ${left}` : text;
}

/* ---------- Closed rows ---------- */

/** On a phone the database is named by the sentence above alone, and a forecast stands without "every day": "Rain for tomorrow · 07:00". */
function whenLine(form: RoutineForm, refs: RoutineRefs, opts: ClosedLineOptions): string {
  const { when } = form;
  const forecast = whenChoiceOf(when, form.conditions) === "weather" ? forecastOf(when, form.conditions) : undefined;
  if (forecast && opts.short && when.type === "schedule") {
    const { weather, day } = forecastWords(forecast);
    const { times, also } = timesOf(when);
    return `${capital(weather)} ${day} · ${also(times)}`;
  }
  const plain = opts.short ? triggerText(when, { refs, properties: opts.properties, databaseId: null }, opts.now ?? new Date()) : formWhen(form, refs, opts);
  return forecast ? withForecast(plain, forecast) : plain;
}

function readLine(form: RoutineForm, opts: ClosedLineOptions): string {
  const sources = sourcesOf(form);
  if (!sources) return "";
  const web = sources.web ? [t("routine.line.web")] : [];
  const owner = ownerOf(form, opts);
  if (sources.workspace) return [owner ? t("routine.line.everythingOf", { name: owner }) : t("routine.line.everything"), ...web].join(", ");
  const items = [...readItems(sources, hasRow(form.when)), ...web];
  return items.length ? t("routine.line.only", { list: items.join(", ") }) : t("routine.line.nothingRead");
}

/** How many characters a closed row has room for, on two lines of a phone. */
const LINE_MAX = 80;

/** "New rows in Ideas, at most 5 for each choice in Kind"; without the column where that would be cut off. */
function rowsLine({ max, each }: Extract<TaskResult, { to: "rows" }>, database: string, target: readonly DatabaseProperty[] | undefined, short = false): string {
  if (!each) return t("routine.line.rows", { database, max });
  const line = t("routine.line.rowsEach", { database, max, column: columnName(target, each.propertyId) ?? t("routine.sentence.aColumn") });
  return short && line.length > LINE_MAX ? t("routine.line.rowsEach", { database, max, column: t("routine.sentence.aColumn") }) : line;
}

/** The place, and that nothing else is changed: that second sentence has no room on a phone. */
function resultLine(form: RoutineForm, refs: RoutineRefs, { short, target }: ClosedLineOptions): string {
  if (form.kind !== "task") return "";
  const { result } = form.task;
  // On a phone only where the two lines hold it.
  const ifAny = (line: string) => {
    const whole = result.to !== "rows" && result.mayBeEmpty ? t("routine.sentence.ifAny", { phrase: line }) : line;
    return short && whole.length > LINE_MAX ? line : whole;
  };
  if (result.to === "message") return short ? ifAny(t("routine.line.onlyMessage")) : `${ifAny(t("routine.line.onlyMessage"))}. ${t("routine.line.changesNothing")}`;
  const place =
    result.to === "rows"
      ? rowsLine(result, pageName(refs, result.databaseId, true), target, short)
      : result.to === "append"
        ? ifAny(t("routine.line.append", { page: pageName(refs, result.pageId, true) }))
        : ifAny(t("routine.line.newPage", { page: pageName(refs, result.parentId, true) }));
  return short ? place : `${place}. ${t("routine.line.changesNothingElse")}`;
}

function toldLine(form: RoutineForm, opts: SummaryOptions): string {
  if (form.kind === "steps") return "";
  const { properties } = opts;
  const owner = ownerOf(form, opts);
  const told = toldOf(form);
  const rest = told ? others(told.to ?? [], properties) : [];
  const runner = !!told && tellsRunner(told.to ?? []);
  if (!told || (!runner && !rest.length)) return t("routine.line.onlyFails");
  const list = andList([...(runner ? [owner ?? t("common.you")] : []), ...rest]);
  // A name stays as it is written.
  const line = runner && owner ? list : runner && !rest.length ? t("routine.line.onlyYou") : capital(list);
  const how = told.quiet ? t("routine.line.quietly", { line }) : line;
  return told.daily && replacesNotices(form) ? t("routine.line.daily", { line: how }) : how;
}

function moreLine(form: RoutineForm, { now = new Date() }: SummaryOptions): string {
  const { when } = form;
  const parts: string[] = [];
  if (when.type === "schedule") {
    if (when.interval > 1 && !fixedInterval(frequencyChoice(when)))
      parts.push(t(`recurrence.every.${when.frequency}` as MessageKey, { count: when.interval }));
    if (when.startDate > localDate(now)) parts.push(t("routine.line.starts", { date: dayText(when.startDate) }));
  }
  // The forecast that makes the weather choice is shown with "When", not counted here.
  const only = conditionsFor(when, form.conditions).length - (whenChoiceOf(when, form.conditions) === "weather" ? 1 : 0);
  if (only > 0) parts.push(t("routine.line.onlyIf", { count: only }));
  if (when.type === "schedule" && when.endDate) parts.push(t("routine.line.ends", { date: dayText(when.endDate) }));
  const who = originText(when);
  if (who) parts.push(t("routine.line.changesBy", { who }));

  const output = form.kind === "task" ? form.task.result : form.kind === "steps" && form.steps[0]?.type === "ai" ? form.steps[0].output : null;
  const fixed = output && "values" in output ? Object.values(output.values).filter((v) => v.trim()).length : 0;
  if (fixed) parts.push(t("routine.line.values", { count: fixed }));
  const rows = rowsOf(form);
  if (rows?.within) parts.push(t("routine.line.within", { count: rows.within }));
  if (rows?.oneStory && !rows.each && !rows.rate) parts.push(t("routine.line.oneStory"));
  const websites = sourcesOf(form)?.domains?.length ?? 0;
  if (websites) parts.push(t("routine.line.websites", { count: websites }));
  // Counted only while the web is on: turned off, none of them is read.
  const read = sourcesOf(form);
  const always = read?.web ? (read.addresses?.length ?? 0) : 0;
  if (always) parts.push(t("routine.line.addresses", { count: always }));

  const zone = when.type === "schedule" ? when.timeZone : form.timeZone;
  if (when.type !== "manual" && zone && zone !== browserTimeZone()) parts.push(t("routine.line.zone", { zone }));
  return parts.length ? capital(parts.join(" · ")) : t("routine.line.standard");
}

/** The value a closed row shows: what is missing there while something is, else what is set. */
export function closedLine(section: SectionId, form: RoutineForm, refs: RoutineRefs, opts: ClosedLineOptions = {}): string {
  const missing = leftToDo(form, columnsOf(opts)).find((l) => l.section === section);
  if (missing) return t(missing.key);
  switch (section) {
    case "when":
      return whenLine(form, refs, opts);
    case "what":
      if (form.kind === "steps") return t("routine.line.steps", { count: form.steps.length });
      return t(form.kind === "task" ? "routine.line.task" : "routine.line.message");
    case "read":
      return readLine(form, opts);
    case "result":
      return resultLine(form, refs, opts);
    case "told":
      return toldLine(form, opts);
    case "permissions":
      return t(form.access.edit === "owner" ? "routine.line.youChange" : opts.short ? "routine.line.editorsShort" : "routine.line.editorsChange");
    case "more":
      return moreLine(form, opts);
  }
}

/* ---------- Runs ---------- */

type Run = Pick<AutomationRun, "status" | "reason" | "outcome">;

const COUNTS = [
  ["rows", "routine.line.rowsAdded"],
  ["pages", "routine.line.pagesAdded"],
  ["appended", "routine.line.appended"],
  ["updated", "routine.line.updated"],
  ["rated", "routine.line.rated"],
  ["told", "routine.line.peopleTold"],
  ["untold", "routine.line.untold"],
  ["unread", "routine.line.unread"],
] as const;

/** What a run did, one text for each count. `refs`: with the names of the kinds that rows were looked for by, for who may have them. */
const countTexts = (run: Run, refs?: RoutineRefs) =>
  COUNTS.flatMap(([key, text]) => {
    const count = run.outcome?.[key];
    const list = key === "rows" ? kindsText(run, refs) : "";
    // That there is nothing new of each kind says more than that it is done.
    if (!count) return list ? [t("routine.line.ofWhich", { line: t(text, { count: 0 }), list })] : [];
    const line = t(text, { count });
    return [list ? t("routine.line.ofWhich", { line, list }) : line];
  });

/** "Music 5, Food 4"; "" where the names aren't known. */
const kindsText = ({ outcome }: Run, refs: RoutineRefs | undefined) =>
  Object.entries(outcome?.kinds ?? {})
    .flatMap(([id, n]) => (refs?.options?.[id] ? [`${refs.options[id].name} ${n}`] : []))
    .join(", ");

/** How much of a result waits: the new rows, or the ratings where there are none. */
const waitingCount = (hold: NonNullable<NonNullable<Run["outcome"]>["hold"]> | undefined) => hold?.proposed || hold?.rated || (hold ? 0 : 1);

const unstopped = (text: string) => text.replace(/\.$/, "");

/** A run of History, in words from codes and counts alone. */
export function outcomeText(run: Run, refs?: RoutineRefs): string {
  const state = runStateKey(run);
  let text: string;
  const hold = run.outcome?.hold;
  if (run.status === "held" && hold) text = t("routine.line.waiting", { count: waitingCount(hold) });
  else if (state) text = unstopped(t(state));
  else if (run.status === "error") text = t("routine.line.failed");
  else text = countTexts(run, refs).join(", ") || t("routine.line.done");
  text = capital(text);
  // Beside why nothing came of it, how much of what it was to read wasn't there.
  if (run.status === "skipped" && run.outcome?.unread) text += ` · ${t("routine.line.unread", { count: run.outcome.unread })}`;
  return run.outcome?.trial ? t("routine.line.trial", { result: text }) : text;
}

/** The same in the few words the list has room for. */
function lastText(run: Run): string {
  if (run.status === "skipped") {
    if (run.reason === "dismissed") return t("routine.line.dismissed");
    if (run.reason === "expired") return t("routine.line.expired");
    if (run.reason === "nothing_to_say") return t("routine.line.nothingToSay");
    return t(!run.reason || run.reason === "nothing" ? "routine.line.nothing" : "routine.line.skipped");
  }
  if (run.status === "error") return t("routine.line.failed");
  if (run.status === "ok") return countTexts(run)[0] ?? t("routine.line.done");
  if (run.status === "held") return t("routine.line.waiting", { count: waitingCount(run.outcome?.hold) });
  const state = runStateKey(run);
  return state ? unstopped(t(state)) : "";
}

/** "today", "yesterday", "on Saturday", "Dec 1". */
function relativeDay(at: Date, now: Date): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const ago = Math.round((day(now) - day(at)) / 86_400_000);
  if (ago === 0 || ago === 1) return new Intl.RelativeTimeFormat(intlLocale(), { numeric: "auto" }).format(-ago, "day");
  if (ago > 1 && ago < 7) return t("routine.line.onDay", { day: dateTimeFormat({ weekday: "long" }).format(at) });
  return dateTimeFormat({ day: "numeric", month: "short", ...(at.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) }).format(at);
}

/**
 * The second line of a routine in the list: when, and what its last run did. `database: false` where the list is one
 * database's own, which needs no name in front.
 */
export function listLine(summary: RoutineSummary, refs: RoutineRefs, now = new Date(), { database = true }: { database?: boolean } = {}): string {
  const { trigger, databaseId, lastRun } = summary;
  // The reduced view has the type of the trigger alone.
  const when = summary.reduced
    ? kindText(trigger.type)
    : triggerText(trigger as AutomationTrigger, { refs, databaseId: null }, now);
  const name = database && databaseId ? refs.pages[databaseId] : undefined;
  return [
    ...(name ? [name.title || t("common.untitled")] : []),
    when,
    ...(lastRun ? [t("routine.line.last", { result: lastText(lastRun), day: relativeDay(new Date(lastRun.at), now) })] : []),
  ].join(" · ");
}

/* ---------- Folded steps ---------- */

/**
 * What one fixed step does, in words. `row`: the routine is about a row, whose own page a step without a page writes to.
 * `owner`: the name in place of "you", of someone else's routine.
 */
export function stepLine(
  step: ButtonStep,
  refs: RoutineRefs,
  properties?: readonly DatabaseProperty[],
  { row = true, owner = null }: { row?: boolean; owner?: string | null } = {},
): string {
  switch (step.type) {
    case "add_row":
      return step.databaseId ? t("routine.line.addRowTo", { database: pageName(refs, step.databaseId, true) }) : t("button.step.add_row");
    case "create_page":
      return step.parentId ? t("routine.line.createUnder", { page: pageName(refs, step.parentId, true) }) : t("button.step.create_page");
    case "append_page":
      if (step.pageId) return t("routine.line.appendTo", { page: pageName(refs, step.pageId) });
      return t(row ? "routine.line.appendRow" : "button.step.append_page");
    case "notify": {
      const targets = step.to ?? [];
      const who = [...(tellsRunner(targets) ? [owner ?? t("routine.sentence.youTold")] : []), ...others(targets, properties)];
      return who.length ? capital(t("routine.line.notify", { who: andList(who) })) : t("button.step.notify");
    }
    default:
      return t(`button.step.${step.type}` as MessageKey);
  }
}

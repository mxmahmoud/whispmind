import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  atLeast,
  calendarDateProp,
  calendarSources,
  dayIn,
  iconText,
  isTimeZone,
  OPTION_COLORS,
  shiftDate,
  statusGroupOf,
  taskHref,
  timeIn,
  tIn,
  type CalendarSource,
  type DateValue,
  type Locale,
  type TaskEntry,
} from "@whispmind/shared";
import type { Db } from "./db/index.js";
import { pages, users } from "./db/schema.js";
import type { ProseMirrorNode } from "./collab.js";
import { listProperties, listRowPages, toRow } from "./databases.js";
import { homePageOf, startPageOf } from "./home.js";
import { getPageMeta } from "./pages.js";
import { pageReader, type PageReader } from "./permissions.js";
import { goesOffAt, listReminders } from "./reminders.js";
import { listTasks } from "./tasks.js";

/**
 * What the widgets of the Android app show on the home screen (apps/desktop/android/Widgets.kt): the app asks for all of
 * them at once, about every quarter of an hour. Nothing is changed by it, and everybody gets only what the app shows them.
 */

/** "today" goes back this many days for what is overdue. */
const OVERDUE_DAYS = 30;
/** And so many ahead, though only two are shown: a device without a connection goes on with its answer for 7 days. */
const DAYS_AHEAD = 8;
const TODAY_MAX = 60;
const TASKS_MAX = 50;
/** Databases looked through for appointments, at most. */
const CALENDARS_MAX = 5;
const TITLE_MAX = 200;
const FROM_MAX = 80;
/** All widgets of an answer share this (bytes); what is over is counted in `more`. */
const ANSWER_MAX = 120 * 1024;

export const deviceWidgetsInput = z
  .object({
    /** The device's time zone: it decides which day it is. */
    tz: z.string().max(64).refine(isTimeZone),
    // A kind this server doesn't know, and what a later app says about one, spoils nothing for the others.
    widgets: z.array(z.object({ id: z.string().min(1).max(20), kind: z.string().min(1).max(20) })).min(1).max(8),
  })
  .strict();
export type DeviceWidgetsInput = z.infer<typeof deviceWidgetsInput>;

export interface WidgetItem {
  what: "event" | "task" | "reminder";
  title: string;
  /** The page or database it is from. */
  from: string;
  /** The place in the web app it opens. */
  url: string;
  /** "YYYY-MM-DD" on the device; a to-do can be planned without one. */
  day?: string;
  /** The last day of an event that lasts several. */
  last?: string;
  /** "HH:MM" on `day`; without one it lasts all day. */
  time?: string;
  /** An event that is still open when its day is over (its database has a status): it is overdue then. Others are just past. */
  open?: boolean;
  color?: string;
  /** A to-do with a reminder on the same day. */
  bell?: boolean;
  /** What POST /api/tasks/check takes. Only where the person may tick it off. */
  task?: { pageId: string; key: string; text: string; date: string | null };
}

export interface WidgetAnswer {
  id: string;
  items: WidgetItem[];
  /** How many there are besides. */
  more: number;
  /** "tasks": to-dos that aren't planned, and so not listed. */
  unplanned?: number;
  /** "today": how many calendars the appointments are from. */
  calendars?: number;
  /** "today": the last day of which nothing is missing, but for what `more` counts. */
  until?: string;
}

export interface DeviceWidgets {
  /** Whose they are: a device may have been signed in to another account meanwhile. */
  user: string;
  now: number;
  /** `unknown`: this server is too old for that kind. */
  widgets: (WidgetAnswer | { id: string; unknown: true })[];
}

const DATE = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** The day and the time of a stored date on the device. One without a zone is that time everywhere. */
export function onDevice(stored: string, tz: string): { day: string; time?: string } | null {
  const m = DATE.exec(stored);
  if (!m) return null;
  if (!m[3]) return { day: m[1]!, time: m[2] };
  const at = new Date(stored);
  return Number.isNaN(at.getTime()) ? null : { day: dayIn(at, tz), time: timeIn(at, tz) };
}

/** What the blocks "Calendar" and "Upcoming events" of a page show, each database and column once. */
function sourcesIn(content: ProseMirrorNode | null | undefined, into: Map<string, CalendarSource>) {
  if (!content) return;
  if (content.type === "calendarBlock" || content.type === "upcomingEvents")
    for (const s of calendarSources(content.attrs?.sources)) if (!into.has(`${s.databaseId} ${s.propertyId}`)) into.set(`${s.databaseId} ${s.propertyId}`, s);
  for (const child of content.content ?? []) sourcesIn(child, into);
}

/** The calendars of the person's home page and of the page they chose to open at start: there they are set up already. */
function calendarsOf(db: Db, userId: string, reader: PageReader): CalendarSource[] {
  const ids = [homePageOf(db, userId), startPageOf(db, userId)].filter((id): id is string => !!id && atLeast(reader.role(id), "viewer"));
  if (!ids.length) return [];
  const contents = new Map(
    db
      .select({ id: pages.id, content: pages.contentJson })
      .from(pages)
      .where(inArray(pages.id, ids))
      .all()
      .map((p) => [p.id, p.content as ProseMirrorNode | null]),
  );
  const found = new Map<string, CalendarSource>();
  for (const id of ids) sourcesIn(contents.get(id), found);
  return [...found.values()].filter((s) => getPageMeta(db, s.databaseId)?.kind === "database" && atLeast(reader.role(s.databaseId), "viewer")).slice(0, CALENDARS_MAX);
}

/** The rows of a calendar from `from` to `to`, without those that are done, as in "Upcoming events". */
function eventsOf(db: Db, source: CalendarSource, tz: string, locale: Locale, from: string, today: string, to: string): WidgetItem[] {
  const properties = listProperties(db, source.databaseId);
  const prop = calendarDateProp(properties, source.propertyId);
  if (!prop) return [];
  const status = properties.find((p) => p.type === "status");
  const done = new Set(status?.config.options?.filter((o) => statusGroupOf(o) === "done").map((o) => o.id));
  // Only what is looked at is read from each row.
  const needed = properties.filter((p) => p === prop || p === status);
  const calendar = getPageMeta(db, source.databaseId)!.title || tIn(locale, "common.untitled");
  // Most rows are of other days: SQLite leaves them out, roughly, as a zone moves a date by a day at most.
  const cell = (part: string) => sql`json_extract(${pages.props}, ${`$."${prop.id}".${part}`})`;
  const near =
    prop.type === "date" ? sql`${cell("start")} <= ${shiftDate(to, 2)} AND max(${cell("start")}, coalesce(${cell("end")}, '')) >= ${shiftDate(status ? from : today, -1)}` : undefined;
  const items: WidgetItem[] = [];
  for (const page of listRowPages(db, source.databaseId, near)) {
    const { values } = toRow(page, needed);
    if (status && done.has(values[status.id] as string)) continue;
    const value = values[prop.id] as DateValue | string | null;
    const { start: written, end: until } = typeof value === "string" ? { start: value, end: null } : (value ?? { start: "", end: null });
    const start = onDevice(written, tz);
    if (!start) continue;
    const end = until ? onDevice(until, tz) : null;
    const last = end && end.day > start.day ? end.day : start.day;
    if (last < (status ? from : today) || start.day > to) continue;
    items.push({
      what: "event",
      title: `${iconText(page.icon)}${page.title || tIn(locale, "common.untitled")}`,
      from: calendar,
      url: `/page/${page.id}`,
      ...start,
      ...(last > start.day ? { last } : {}),
      ...(status ? { open: true } : {}),
      color: OPTION_COLORS.includes(source.color) ? source.color : "blue",
    });
  }
  return items;
}

function taskItem(task: TaskEntry, locale: Locale): WidgetItem {
  const [day, time] = task.date?.split("T") ?? [];
  return {
    what: "task",
    title: task.text || tIn(locale, "common.untitled"),
    from: `${iconText(task.pageIcon)}${task.pageTitle || tIn(locale, "common.untitled")}`,
    url: taskHref(task),
    day,
    time,
    ...(task.canEdit ? { task: { pageId: task.pageId, key: task.key, text: task.text, date: task.date } } : {}),
  };
}

const soonest = (a: WidgetItem, b: WidgetItem) => (a.day ?? "").localeCompare(b.day ?? "") || (a.time ?? "").localeCompare(b.time ?? "");

/** As many as there is room for, the most important first, and how many are left. */
function fitting(items: WidgetItem[], most: number, room: number): { items: WidgetItem[]; more: number } {
  const kept: WidgetItem[] = [];
  let size = 0;
  for (const item of items) {
    const short = { ...item, title: item.title.slice(0, TITLE_MAX), from: item.from.slice(0, FROM_MAX) };
    size += Buffer.byteLength(JSON.stringify(short)) + 1;
    if (kept.length === most || size > room) break;
    kept.push(short);
  }
  return { items: kept, more: items.length - kept.length };
}

export function deviceWidgets(db: Db, user: typeof users.$inferSelect, input: DeviceWidgetsInput, now = new Date()): DeviceWidgets {
  const locale = user.locale as Locale;
  const { tz } = input;
  const room = Math.floor(ANSWER_MAX / input.widgets.length);
  const planned = listTasks(db, user.id, { planned: true, soonest: true }, now);

  const tasks = (): Omit<WidgetAnswer, "id"> => ({
    ...fitting(planned.tasks.map((task) => taskItem(task, locale)), TASKS_MAX, room),
    unplanned: planned.hidden,
  });

  const today = (): Omit<WidgetAnswer, "id"> => {
    const day = dayIn(now, tz);
    const from = shiftDate(day, -OVERDUE_DAYS);
    const tomorrow = shiftDate(day, 1);
    const to = shiftDate(day, DAYS_AHEAD);
    const within = (d: string | undefined) => !!d && d >= from && d <= to;
    const reader = pageReader(db, user.id);

    const entries = planned.tasks.filter((task) => within(task.date?.slice(0, 10)));
    const items = entries.map((task) => taskItem(task, locale));
    for (const reminder of listReminders(db, user.id, now)) {
      const at = new Date(goesOffAt({ remindAt: new Date(reminder.remindAt), snoozedUntil: reminder.snoozedUntil ? new Date(reminder.snoozedUntil) : null }));
      const [goesOff, time] = [dayIn(at, tz), timeIn(at, tz)];
      if (!within(goesOff)) continue;
      // The reminder on the date of a to-do is that to-do: one line for both, when it goes off on that day. Its text may be
      // the shorter one.
      const of =
        reminder.source === "mention"
          ? entries.findIndex((task) => task.pageId === reminder.pageId && task.date === reminder.date && goesOff === task.date.slice(0, 10) && (reminder.text ? task.text.startsWith(reminder.text) : !task.text))
          : -1;
      if (of >= 0) {
        items[of] = { ...items[of]!, bell: true, time: items[of]!.time ?? time };
        continue;
      }
      const page = `${iconText(reminder.pageIcon)}${reminder.pageTitle || tIn(locale, "common.untitled")}`;
      items.push({ what: "reminder", title: reminder.text || page, from: page, url: `/page/${reminder.pageId}`, day: goesOff, time });
    }
    const calendars = calendarsOf(db, user.id, reader);
    // One entry in two calendars, or in two columns of one, on the same day is one.
    const seen = new Set<string>();
    for (const source of calendars)
      for (const event of eventsOf(db, source, tz, locale, from, day, to)) {
        const key = `${event.url} ${event.day}`;
        if (!seen.has(key)) items.push(event);
        seen.add(key);
      }

    // What is to come goes first, then what is overdue, the newest first. The days after tomorrow only take what room is left.
    const ends = (item: WidgetItem) => item.last ?? item.day!;
    const shown = items.filter((item) => item.day! <= tomorrow);
    const next = shown.filter((item) => ends(item) >= day).sort(soonest);
    const overdue = shown.filter((item) => ends(item) < day).sort((a, b) => soonest(b, a));
    const later = items.filter((item) => item.day! > tomorrow).sort(soonest);
    const { items: kept } = fitting([...next, ...overdue, ...later], TODAY_MAX, room);
    const left = later[Math.max(0, kept.length - shown.length)];
    return {
      items: kept.sort(soonest),
      more: Math.max(0, shown.length - kept.length),
      calendars: calendars.length,
      until: left ? shiftDate(left.day!, -1) : to,
    };
  };
  // One request may name a kind more than once: it is worked out once.
  const answers = new Map<string, Omit<WidgetAnswer, "id">>();
  const answerFor = (kind: "today" | "tasks") => {
    if (!answers.has(kind)) answers.set(kind, kind === "today" ? today() : tasks());
    return answers.get(kind)!;
  };

  return {
    user: user.id,
    now: now.getTime(),
    widgets: input.widgets.map(({ id, kind }) => (kind === "today" || kind === "tasks" ? { id, ...answerFor(kind) } : { id, unknown: true })),
  };
}

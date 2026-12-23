import { t, type MessageKey, type ScheduleTrigger } from "@whispmind/shared";
import type { RoutineForm } from "./form";
import type { Offers } from "./offers";

/*
 * The ready-made starts of a new routine: each fills in what it can and leaves the rest blank, to be listed as left to
 * do. Each takes the blank new routine and gives it back changed. No React here, so they can be tested alone.
 */

export const ROUTINE_STARTER_IDS = ["times", "remind", "added", "weekly", "rain", "web", "summary"] as const;
export type RoutineStarterId = (typeof ROUTINE_STARTER_IDS)[number];

export const isStarterId = (value: string): value is RoutineStarterId => (ROUTINE_STARTER_IDS as readonly string[]).includes(value);

/** What the server has to allow for a starter; null: it always works. */
export const STARTER_NEEDS: Record<RoutineStarterId, "ai" | "ai+web" | "weather" | null> = {
  times: null,
  remind: null,
  added: null,
  weekly: null,
  rain: "weather",
  web: "ai+web",
  summary: "ai",
};

/** The starters this server can run for this person, in the order they are shown. */
export function shownStarters(offers: Offers): RoutineStarterId[] {
  const allowed = { ai: offers.ai, "ai+web": offers.ai && offers.web, weather: offers.weather };
  return ROUTINE_STARTER_IDS.filter((id) => {
    const needs = STARTER_NEEDS[id];
    return needs === null || allowed[needs];
  });
}

/** The starter's label, which is also the name the new routine starts with. */
export const starterLabel = (id: RoutineStarterId) => t(`routine.starter.${id}` as MessageKey);

/** The blank routine's weekly schedule with some fields changed. */
const schedule = (form: RoutineForm, patch: Partial<ScheduleTrigger>): ScheduleTrigger => ({ ...(form.when as ScheduleTrigger), ...patch });

const named = (id: RoutineStarterId, form: RoutineForm): RoutineForm => ({ ...form, name: starterLabel(id) });

/** A task in words whose notice says what was done, not what the model wrote: its result has a place of its own. */
const placedTold = (form: RoutineForm, changed?: boolean): RoutineForm["task"]["told"] => ({
  type: "notify",
  to: form.task.told?.to ?? [{ kind: "runner" }],
  title: "",
  body: "{{result}}",
  ...(changed ? { when: "changed" as const } : {}),
});

export const STARTER_FORMS: Record<RoutineStarterId, (blank: RoutineForm) => RoutineForm> = {
  times: (form) => ({ ...named("times", form), kind: "message" }),
  remind: (form) => ({
    ...named("remind", form),
    kind: "message",
    when: { type: "date_reached", propertyId: "", offset: { n: 1, unit: "days" } },
  }),
  added: (form) => ({ ...named("added", form), kind: "message", when: { type: "row_added" } }),
  weekly: (form) => ({
    ...named("weekly", form),
    kind: "steps",
    steps: [{ type: "add_row", databaseId: form.databaseId ?? "", values: {}, open: false }],
  }),
  rain: (form) => ({
    ...named("rain", form),
    kind: "message",
    when: schedule(form, { frequency: "daily", interval: 1, time: "07:00" }),
    conditions: [{ type: "weather", place: { name: "", latitude: 0, longitude: 0 }, day: 1, is: "rain" }],
    message: { ...form.message, title: `${t("routine.line.rainNotice")} {{weather.summary}}` },
  }),
  web: (form) => ({
    ...named("web", form),
    kind: "task",
    task: {
      ...form.task,
      sources: { ...form.task.sources, web: true },
      result: { to: "rows", databaseId: form.databaseId ?? "", max: 5, values: {} },
      told: placedTold(form, true),
    },
  }),
  summary: (form) => ({
    ...named("summary", form),
    kind: "task",
    when: schedule(form, { weekdays: [1], time: "07:30" }),
    task: { ...form.task, instructions: t("routine.line.summaryTask"), result: { to: "append", pageId: "" }, told: placedTold(form) },
    wantsRead: true,
  }),
};

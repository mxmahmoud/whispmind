import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCALES, SCHEDULE_TIMES_MAX, setLocaleResolver, t, type AutomationCondition, type Locale, type ScheduleTime, type ScheduleTrigger } from "@whispmind/shared";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  // What the stand-in says of a person's AI runs a day is this file's alone.
  api: async (path: string, init?: object) => {
    const answer = await standIn.api(path, init);
    return path === "/ai/info" ? { ...(answer as object), automationsPerDay: aiRuns.perDay } : answer;
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { bodyOf, leftToDo, newForm, withKind, type RoutineForm } from "../src/routines/form";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import { closedLine, listLine } from "../src/routines/summary";
import { addTime, changeTime, removeTime, runsOnFullestDay, whenChoiceOf, withFrequency, withFurtherDays, withWhenChoice } from "../src/routines/when";
import { FakeNode, propsOf } from "./fakeDom";
import { all, automation, click, draw, one, section, setup, standIn, store, teardown, toggleRow, type, value } from "./routineStandIn";

// Several times of one routine: what the form stores, how it reads, and the lines under "When".

const aiRuns = { perDay: 10 };
const NOW = new Date(2026, 11, 22, 10, 0);
const NO_REFS = { pages: {}, views: {}, people: {} };
const daily: ScheduleTrigger = { type: "schedule", frequency: "daily", interval: 1, weekdays: [2], monthDay: 22, time: "08:00", timeZone: "UTC", startDate: "2020-01-06", endDate: null };
const at = (alsoAt: ScheduleTime[], first: Partial<ScheduleTrigger> = {}): ScheduleTrigger => ({ ...daily, ...first, alsoAt });
const form = (when: ScheduleTrigger): RoutineForm => ({ ...withKind(newForm({ id: "u1", role: "member" }, { ai: true, web: true, weather: true }, { now: NOW }), "message"), when });
const times = (f: RoutineForm) => (f.when as ScheduleTrigger).alsoAt;
const rain: AutomationCondition = { type: "weather", place: { name: "Lyon", latitude: 45.76, longitude: 4.83 }, day: 1, is: "rain" };

afterEach(() => setLocaleResolver(() => "en"));

describe("the form", () => {
  it("adds a later time on the same days, and takes it away without a trace", () => {
    const two = addTime(form(daily));
    expect(times(two)).toEqual([{ time: "12:00" }]);
    const three = addTime(two);
    expect(times(three)).toEqual([{ time: "12:00" }, { time: "15:00" }]);
    expect(removeTime(removeTime(three, 0), 0).when).toStrictEqual(daily);
  });

  it("stops at ten, each time another one", () => {
    let full = form(daily);
    for (let i = 0; i < 20; i++) full = addTime(full);
    expect(times(full)).toHaveLength(SCHEDULE_TIMES_MAX - 1);
    expect(new Set([daily.time, ...times(full)!.map((one) => one.time)]).size).toBe(SCHEDULE_TIMES_MAX);
  });

  it("keeps of a further time only the days that count", () => {
    const weekly = changeTime(withFurtherDays(addTime(form(daily)), 0, "weekly"), 0, { weekdays: [6] });
    expect(times(weekly)).toEqual([{ time: "12:00", frequency: "weekly", weekdays: [6] }]);
    expect(times(withFurtherDays(weekly, 0, "monthly"))).toEqual([{ time: "12:00", frequency: "monthly", monthDay: 22 }]);
    expect(times(withFurtherDays(weekly, 0, "daily"))).toEqual([{ time: "12:00", frequency: "daily" }]);
    expect(times(withFurtherDays(weekly, 0, "same"))).toEqual([{ time: "12:00" }]);
  });

  it("asks for a weekday where a further time has none", () => {
    const some = withFurtherDays(addTime(form(daily)), 0, "weekly");
    expect(leftToDo(some)).toContainEqual({ section: "when", key: "routine.left.weekday" });
    expect(leftToDo(changeTime(some, 0, { weekdays: [6] })).filter((left) => left.section === "when")).toEqual([]);
  });

  it("keeps the further times when the first one changes, or the weather decides too", () => {
    const two = addTime(form(daily));
    expect(times(withFrequency(two, "monthly"))).toEqual([{ time: "12:00" }]);
    const weather = withWhenChoice(two, "weather", [], NOW);
    expect([whenChoiceOf(weather.when, weather.conditions), times(weather)]).toEqual(["weather", [{ time: "12:00" }]]);
    expect(times(withWhenChoice(weather, "times", [], NOW))).toEqual([{ time: "12:00" }]);
    expect(bodyOf(withWhenChoice(two, "manual", [], NOW)).trigger).toEqual({ type: "manual" });
  });

  it("counts the runs of the fullest day, times that meet once", () => {
    expect(runsOnFullestDay(daily)).toBe(1);
    expect(runsOnFullestDay(at([{ time: "12:00" }, { time: "12:00", frequency: "weekly", weekdays: [6] }]))).toBe(2);
    expect(runsOnFullestDay(at([{ time: "12:00", frequency: "weekly", weekdays: [6] }, { time: "13:00", frequency: "weekly", weekdays: [0] }]))).toBe(2);
    expect(runsOnFullestDay(at([{ time: "12:00", frequency: "weekly", weekdays: [6] }, { time: "13:00", frequency: "monthly", monthDay: 1 }]))).toBe(3);
  });
});

describe("in words", () => {
  const line = (when: ScheduleTrigger) => closedLine("when", form(when), NO_REFS, { now: NOW });
  const say = (when: ScheduleTrigger) => Object.fromEntries(LOCALES.map((locale) => (setLocaleResolver(() => locale), [locale, line(when)]))) as Record<Locale, string>;

  it("names several times of the same days together, in order", () => {
    const said = { en: "Every day at 08:00, 12:00 and 15:00", de: "Jeden Tag um 08:00, 12:00 und 15:00", fr: "Tous les jours à 08:00, 12:00 et 15:00", es: "Cada día a las 08:00, 12:00 y 15:00", it: "Ogni giorno alle 08:00, 12:00 e 15:00", tr: "Her gün, saat 08:00, 12:00 ve 15:00", ar: "كل يوم الساعة 08:00 و12:00 و15:00" };
    expect(say(at([{ time: "15:00" }, { time: "12:00" }]))).toEqual(said);
    // The same days said in another way, and the same time twice.
    expect(say(at([{ time: "15:00", frequency: "daily" }, { time: "12:00" }, { time: "12:00" }]))).toEqual(said);
  });

  it("says a time on other days after them", () => {
    expect(say(at([{ time: "12:00", frequency: "weekly", weekdays: [6] }]))).toEqual({
      en: "Every day at 08:00, Saturdays also at 12:00",
      de: "Jeden Tag um 08:00, samstags auch um 12:00",
      fr: "Tous les jours à 08:00, le samedi aussi à 12:00",
      es: "Cada día a las 08:00, los sábados también a las 12:00",
      it: "Ogni giorno alle 08:00, il sabato anche alle 12:00",
      tr: "Her gün, saat 08:00, ayrıca cumartesi günleri saat 12:00",
      ar: "كل يوم الساعة 08:00، وأيام السبت أيضًا الساعة 12:00",
    });
    expect(say(at([{ time: "12:00", frequency: "weekly", weekdays: [0, 6] }, { time: "18:00", frequency: "monthly", monthDay: 1 }], { frequency: "weekly", weekdays: [1] }))).toEqual({
      en: "Every Monday at 08:00, Saturdays and Sundays also at 12:00, on day 1 of the month also at 18:00",
      de: "Jeden Montag um 08:00, samstags und sonntags auch um 12:00, am 1. des Monats auch um 18:00",
      fr: "Chaque lundi à 08:00, le samedi et le dimanche aussi à 12:00, le 1er du mois aussi à 18:00",
      es: "Cada lunes a las 08:00, los sábados y los domingos también a las 12:00, el día 1 del mes también a las 18:00",
      it: "Ogni lunedì alle 08:00, il sabato e la domenica anche alle 12:00, il giorno 1 del mese anche alle 18:00",
      tr: "Her pazartesi, saat 08:00, ayrıca cumartesi günleri ve pazar günleri saat 12:00, ayrıca her ayın 1. günü saat 18:00",
      ar: "أيام الاثنين الساعة 08:00، وأيام السبت وأيام الأحد أيضًا الساعة 12:00، وفي اليوم 1 من الشهر أيضًا الساعة 18:00",
    });
    setLocaleResolver(() => "it");
    expect(line(at([{ time: "12:00", frequency: "daily" }], { frequency: "weekly", interval: 2, weekdays: [1] }))).toBe("Ogni 2 settimane di lunedì alle 08:00, ogni giorno anche alle 12:00");
  });

  it("says the first of the month as French does, and the other days as numbers", () => {
    setLocaleResolver(() => "fr");
    const monthly = (monthDay: number) => line({ ...daily, frequency: "monthly", monthDay, alsoAt: [{ time: "18:00", frequency: "monthly", monthDay: 3 - monthDay }] });
    expect([monthly(1), monthly(2)]).toEqual(["Chaque mois, le 1er à 08:00, le 2 du mois aussi à 18:00", "Chaque mois, le 2 à 08:00, le 1er du mois aussi à 18:00"]);
  });

  it("doesn't say again what every day has, nor days that aren't chosen or don't count", () => {
    const list = (when: ScheduleTrigger) => listLine({ trigger: when, databaseId: null, lastRun: null, reduced: false } as never, NO_REFS, NOW);
    expect(list(at([{ time: "08:00", frequency: "weekly", weekdays: [6] }]))).toBe("Every day at 08:00");
    expect(list(at([{ time: "12:00", frequency: "weekly", weekdays: [] }]))).toBe("Every day at 08:00");
    // The Tuesday that is stored with "every day" is said nowhere.
    expect(list(daily)).toBe("Every day at 08:00");
  });

  it("says them with a forecast, also in the few words of a phone", () => {
    const weather = { ...form(at([{ time: "12:00" }, { time: "18:00", frequency: "weekly", weekdays: [6] }])), conditions: [rain] };
    expect(closedLine("when", weather, NO_REFS, { now: NOW })).toBe("Every day at 08:00 and 12:00, Saturdays also at 18:00, if rain is forecast for tomorrow");
    expect(closedLine("when", weather, NO_REFS, { now: NOW, short: true })).toBe("Rain for tomorrow · 08:00 and 12:00, Saturdays also at 18:00");
  });
});

describe.each([["at a desk", false], ["on a phone", true]] as const)("the lines under \"When\" %s", (_where, small) => {
  beforeEach(() => {
    setup({ small });
    aiRuns.perDay = 10;
  });
  afterEach(teardown);

  const open = async (patch: Parameters<typeof automation>[0] = {}) => {
    store(automation({ trigger: daily, ...patch }));
    await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
    await toggleRow("when");
  };
  const lines = () => all("[data-routine-time]", section("when"));
  const named = (label: string, within: FakeNode) => within.all().find((n: FakeNode) => n.getAttribute("aria-label") === label);
  const add = () => click(one("[data-routine-add-time]"));
  const save = async () => {
    await click(one("[data-routine-save]"));
    return standIn.sent("PUT").at(-1)!.body.trigger as ScheduleTrigger;
  };

  it("add, change and take away a time, each with a name of its own", async () => {
    await open();
    expect(lines()).toHaveLength(0);
    expect(all("[data-weekday]")).toHaveLength(0);
    expect(one("[data-routine-add-time]").textContent).toBe("Add another time");
    await add();
    await add();
    expect(lines().map((l) => [l.getAttribute("role"), l.getAttribute("aria-label")])).toEqual([["group", "Time 2"], ["group", "Time 3"]]);
    for (const l of lines()) for (const label of [t("routine.when.days"), t("automation.time")]) expect(named(label, l)).toBeDefined();
    expect(all("[data-routine-remove-time]").map((b) => b.getAttribute("aria-label"))).toEqual(["Remove 12:00", "Remove 15:00"]);

    await type(named(t("routine.when.days"), lines()[1]!), "weekly");
    expect(all("[data-weekday]")).toHaveLength(7);
    await click(one("[data-weekday='6']"));
    await type(named(t("automation.time"), lines()[1]!), "18:30");
    // A time half typed reads as empty, and changes nothing yet.
    await type(named(t("automation.time"), lines()[0]!), "");
    expect(await save()).toMatchObject({ frequency: "daily", time: "08:00", alsoAt: [{ time: "12:00" }, { time: "18:30", frequency: "weekly", weekdays: [6] }] });
  });

  it("keeps the other lines as they are when one goes, and says that none is left", async () => {
    await open({ trigger: at([{ time: "12:00" }, { time: "15:00" }]) });
    const kept = named(t("automation.time"), lines()[1]!);
    await click(all("[data-routine-remove-time]")[0]);
    expect(lines()).toHaveLength(1);
    expect(named(t("automation.time"), lines()[0]!)).toBe(kept);
    await click(all("[data-routine-remove-time]")[0]);
    // Left out, the server would keep them.
    expect((await save()).alsoAt).toEqual([]);
  });

  it("offers no eleventh time", async () => {
    await open();
    for (let i = 1; i < SCHEDULE_TIMES_MAX; i++) await add();
    expect(all("[data-routine-add-time]")).toHaveLength(0);
    expect(section("when").textContent).toContain(t("routine.when.timesMax", { max: SCHEDULE_TIMES_MAX }));
  });

  it("opens what was saved, and is not taken for changed", async () => {
    standIn.detail.set("r1", { nextRunAt: "2031-03-03T12:00:00.000Z" });
    await open({ enabled: true, trigger: at([{ time: "12:00", frequency: "monthly", monthDay: 3 }]) });
    expect(propsOf(named(t("routine.when.days"), lines()[0]!)).value).toBe("monthly");
    expect(all("[data-routine-next]")).toHaveLength(1);
    await add();
    // The next time of a changed schedule isn't known yet.
    expect(all("[data-routine-next]")).toHaveLength(0);
    await click(all("[data-routine-remove-time]")[1]);
    expect(all("[data-routine-next]")).toHaveLength(1);
    await toggleRow("when");
    expect(value("when")).toBe("Every day at 08:00, on day 3 of the month also at 12:00");
  });

  it("says when it asks the AI more often than is allowed in a day, and only then", async () => {
    aiRuns.perDay = 2;
    const steps = [
      { type: "ai", instructions: "Look for news", sources: { workspace: false, web: true, row: false, rowUrl: null, viewId: null, domains: [] }, output: { kind: "text" }, depth: "quick" },
      { type: "notify", to: [{ kind: "runner" }], title: "", body: "{{ai.text}}" },
    ] as never;
    await open({ steps, trigger: at([{ time: "12:00" }]) });
    expect(all("[data-routine-too-often]")).toHaveLength(0);
    await add();
    expect(one("[data-routine-too-often]").textContent).toBe(`${t("routine.when.aiTooOftenLine", { count: 3, max: 2 })} ${t("routine.when.aiTooOften", { count: 3, max: 2 })}`);
    await teardown();
    setup({ small });
    // Several kinds and a rating take more calls to the AI, not more runs.
    const [ai, ...rest] = steps as { output: object }[];
    const finds = { kind: "rows", databaseId: "ideas", max: 5, values: {}, each: { propertyId: "p_kind", optionIds: ["music", "food", "theatre"] }, rate: { propertyId: "p_rating" } };
    await open({ steps: [{ ...ai, output: finds }, ...rest] as never, trigger: at([{ time: "12:00" }]) });
    expect(all("[data-routine-too-often]")).toHaveLength(0);
    await add();
    expect(one("[data-routine-too-often]").textContent).toBe(`${t("routine.when.aiTooOftenLine", { count: 3, max: 2 })} ${t("routine.when.aiTooOften", { count: 3, max: 2 })}`);
    await teardown();
    setup({ small });
    // A message asks no AI.
    await open({ trigger: at([{ time: "12:00" }, { time: "15:00" }]) });
    expect(all("[data-routine-too-often]")).toHaveLength(0);
  });

  it("are there for the weather too", async () => {
    await open({ conditions: [rain] });
    await add();
    expect(await save()).toMatchObject({ alsoAt: [{ time: "12:00" }] });
  });
});

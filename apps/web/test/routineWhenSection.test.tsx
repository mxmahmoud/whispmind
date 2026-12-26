import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type AutomationTrigger, type ScheduleTrigger } from "@whispmind/shared";

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: (path: string, init?: object) => standIn.api(path, init) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: standIn.user }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: (message: string) => standIn.confirm(message), showAlert: (message: string) => standIn.alert(message) }));

import { propsOf } from "./fakeDom";
import { RoutineEditor } from "../src/routines/RoutineEditor";
import {
  all, automation, choose, chosen, click, draw, one, radio, radios, rows, section, settled, setup, standIn, store, teardown, toggleRow, type,
} from "./routineStandIn";

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
  setLocaleResolver(() => "en");
});

const create = async (databaseId?: string) => {
  standIn.ai = false;
  await draw(<RoutineEditor id="new" databaseId={databaseId} onClose={() => {}} />);
  await toggleRow("when");
};
const open = async (patch: Parameters<typeof automation>[0]) => {
  store(automation(patch));
  await draw(<RoutineEditor id="r1" onClose={() => {}} />, "/routines/r1");
  await toggleRow("when");
};
const save = async () => {
  await click(one("[data-routine-save]"));
  return standIn.calls.filter((c) => c.method !== "GET").at(-1)!.body;
};
const control = (label: string) => [...all("select", section("when")), ...all("input", section("when"))].find((n) => n.getAttribute("aria-label") === label);

describe("the five choices", () => {
  it("are radios, the weather only where the server has it", async () => {
    await create();
    expect(radios(section("when"))).toHaveLength(5);
    expect(chosen()).toEqual(["times"]);
    await teardown();
    setup();
    standIn.weather = false;
    await create();
    expect(radio("weather")).toBeUndefined();
  });

  it("writes a schedule for times, with the weekdays of a weekly one", async () => {
    await create();
    expect(all("[data-weekday]")).toHaveLength(7);
    await type(control(t("recurrence.frequency")), "daily");
    expect(all("[data-weekday]")).toHaveLength(0);
    await type(control(t("automation.time")), "07:30");
    expect(await save()).toMatchObject({ trigger: { type: "schedule", frequency: "daily", time: "07:30" } });
  });

  it("writes a date trigger, after the database and its date column are chosen", async () => {
    await create();
    await choose(radio("date"));
    await click(one("[data-place-open]"));
    await settled(200);
    await click(one("[data-source-result='db1']"));
    await settled();
    await type(one("[data-routine-column]"), "date");
    await type(control(t("automation.offset")), "1d");
    expect(section("when").textContent).toContain(t("routine.when.dateHint"));
    const body = await save();
    expect(body.trigger).toMatchObject({ type: "date_reached", propertyId: "date", offset: { n: 1, unit: "days" } });
    expect(standIn.sent("POST")[0]!.path).toBe("/databases/db1/automations");
  });

  it("writes each kind of change", async () => {
    await create("db1");
    await choose(radio("change"));
    expect(section("when").textContent).toContain(t("routine.when.calendarHint"));
    expect(one("[data-routine-database]").textContent).toContain("Appointments");
    await type(one("[data-routine-change]"), "row_changed");
    await click(one("[data-routine-watched='status']"));
    await type(one("[data-routine-change]"), "property_changed");
    await type(one("[data-routine-column]"), "status");
    expect(await save()).toMatchObject({ trigger: { type: "property_changed", propertyId: "status", to: null } });
  });

  it("writes the columns a changed row is watched for", async () => {
    await create("db1");
    await choose(radio("change"));
    await type(one("[data-routine-change]"), "row_changed");
    await click(one("[data-routine-watched='status']"));
    expect(await save()).toMatchObject({ trigger: { type: "row_changed", propertyIds: ["status"] } });
  });

  it("writes a daily schedule with a forecast for the weather, and reads it back as the weather", async () => {
    await create();
    await choose(radio("weather"));
    expect(chosen()).toEqual(["weather"]);
    await type(control(t("automation.weather.place")), "Harb");
    await settled(400);
    await settled();
    await click(all("button", section("when")).find((b) => b.textContent.startsWith("Harbour")));
    const body = await save();
    expect(body.trigger).toMatchObject({ type: "schedule", frequency: "daily" });
    expect(body.conditions).toMatchObject([{ type: "weather" }]);
    await teardown();
    setup();
    await open({ trigger: body.trigger, conditions: [{ type: "weather", place: { name: "Harbour", latitude: 1, longitude: 2 }, day: 0, is: "rain" }] });
    expect(chosen()).toEqual(["weather"]);
  });

  it("writes only by hand", async () => {
    await create();
    await choose(radio("manual"));
    expect(section("when").textContent).toContain(t("routine.when.manualHint", { button: t("automation.runNow") }));
    expect(await save()).toMatchObject({ trigger: { type: "manual" } });
  });

  it("are not offered of a database for a saved routine of none", async () => {
    await open({});
    expect(radios(section("when")).map((r) => !!propsOf(r).disabled)).toEqual([false, true, true, false, false]);
    expect(section("when").textContent).toContain(t("routine.when.noDatabaseLater"));
  });
});

describe("help on a phone", () => {
  it("waits behind a button, for the calendar and for a date", async () => {
    for (const [choice, key] of [["change", "routine.when.calendarHint"], ["date", "routine.when.dateHint"]] as const) {
      setup({ small: true });
      await create("db1");
      await choose(radio(choice));
      expect(section("when").textContent).not.toContain(t(key));
      await click(one("[data-routine-help]"));
      expect(section("when").textContent).toContain(t(key));
      await teardown();
    }
    setup();
  });

  it("is a line of its own where there is room", async () => {
    await create("db1");
    await choose(radio("change"));
    expect(section("when").textContent).toContain(t("routine.when.calendarHint"));
    expect(all("[data-routine-help]")).toHaveLength(0);
  });
});

describe("a database picked for a new routine", () => {
  const pick = async () => {
    await choose(radio("change"));
    await click(one("[data-place-open]"));
    await settled(200);
    await click(one("[data-source-result='db1']"));
    await settled();
  };

  it("goes again with the choice that asked for it", async () => {
    await create();
    await pick();
    expect(rows()).toContain("permissions");
    await choose(radio("times"));
    expect(rows()).not.toContain("permissions");
    // And it can be picked anew: a wrong one is not there to stay.
    await choose(radio("change"));
    expect(all("[data-routine-database]")).toHaveLength(0);
    await choose(radio("manual"));
    await save();
    expect(standIn.sent("POST")[0]!.path).toBe("/automations");
  });

  it("stays when the routine was opened from the database", async () => {
    await create("db1");
    await choose(radio("manual"));
    expect(rows()).toContain("permissions");
  });
});

describe("a schedule", () => {
  const rule = automation().trigger as ScheduleTrigger;

  it("says in a grey line what is set under More options, and keeps it when the time changes", async () => {
    await open({ trigger: { ...rule, interval: 2 } });
    expect(section("when").textContent).toContain(t("routine.when.underMore", { what: t("recurrence.every.weekly", { count: 2 }) }));
    await type(control(t("automation.time")), "09:15");
    expect(await save()).toMatchObject({ trigger: { interval: 2, time: "09:15" } });
  });

  it("says when it runs next only while it is on", async () => {
    standIn.detail.set("r1", { nextRunAt: "2031-03-03T08:00:00.000Z" });
    await open({ enabled: true });
    expect(all("[data-routine-next]")).toHaveLength(1);
    await teardown();
    setup();
    standIn.detail.set("r1", { nextRunAt: "2031-03-03T08:00:00.000Z" });
    await open({ enabled: false });
    expect(all("[data-routine-next]")).toHaveLength(0);
  });

  it("has the line of its next run also while it is off, empty: nothing under it moves when it is turned on", async () => {
    const under = () => section("when").querySelectorAll("p").filter((p) => p.textContent.trim() === "" && propsOf(p)["aria-hidden"]).length;
    await open({ enabled: false });
    expect(under()).toBe(1);
    await teardown();
    setup();
    await create();
    expect(under()).toBe(0);
  });

  it("is kept by a trigger that can't be read until another is chosen", async () => {
    await open({ trigger: { type: "unreadable" } as unknown as AutomationTrigger });
    expect(chosen()).toEqual([]);
    await choose(radio("manual"));
    expect(chosen()).toEqual(["manual"]);
  });
});

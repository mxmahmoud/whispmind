import { act, useContext, useEffect, useState } from "react";
import { UNSAFE_NavigationContext as NavigationContext, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type Automation, type DatabaseData, type DatabaseProperty } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

// The server: what it lists, and what was asked of it.
const server = vi.hoisted(() => ({
  list: [] as unknown[],
  writes: [] as { method: string; path: string; body?: Record<string, unknown> }[],
  questions: [] as string[],
  options: [] as unknown[],
  /** The answers to the questions, in order; "yes" when none is left. */
  answers: [] as boolean[],
  /** While set, a question is answered only with what it resolves to: it is still on the screen. */
  onScreen: null as Promise<boolean> | null,
  /** While set, a write is answered only with what it settles to: the request is on its way. */
  held: null as Promise<void> | null,
  /** While set, the list of routines can't be read. */
  down: false,
  /** While set, the list is answered only once it settles, with what was stored when it was asked for. */
  reading: null as Promise<void> | null,
  alerts: [] as string[],
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (init.method) {
      server.writes.push({ method: init.method, path, body: init.body });
      await server.held;
      return { ok: true };
    }
    if (path === "/users") return { users: [] };
    if (server.down && path.endsWith("/automations")) throw new Error("The server is away");
    if (path === "/buttons/webhook-policy") return { weather: false };
    const stored = server.list;
    await server.reading;
    return { automations: stored };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", () => ({
  askConfirm: async (message: string, options?: unknown) => (server.questions.push(message), server.options.push(options), server.onScreen ?? server.answers.shift() ?? true),
  showAlert: async (message: string) => void server.alerts.push(message),
}));

import { RemindPreset } from "../src/database/RemindPreset";
import { LABEL } from "../src/buttons/StepParts";
import { watchHistory } from "../src/lib/leaving";
import { FakeNode, press, propsOf } from "./fakeDom";
import { address, doc, does, draw, history, key, settled, setup, teardown } from "./routineStandIn";

const column = { id: "date", name: "Date", type: "date", config: {} } as unknown as DatabaseProperty;
const data = { id: "db1", title: "Appointments", properties: [{ id: "title", name: "Name", type: "title", config: {} }, column], views: [], rows: [], people: {} } as unknown as DatabaseData;

const reminder = {
  id: "a1",
  databaseId: "db1",
  name: "Reminder: Date",
  enabled: true,
  pausedReason: null,
  trigger: { type: "date_reached", propertyId: "date" },
  conditions: [],
  timeZone: "UTC",
  steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Soon" }],
  access: { edit: "owner", ask: false },
  createdBy: "u1",
  createdByName: "Alex",
  runs: [],
} as unknown as Automation;

const close = vi.fn();
const one = (selector: string, under: FakeNode = doc.body) => {
  const found = under.querySelector(selector);
  if (!found) throw new Error(`there is no ${selector}`);
  return found;
};
const button = (label: string) => doc.body.querySelectorAll("button").find((b) => b.textContent === label)!;
const classes = (node: FakeNode) => (node.getAttribute("class") ?? "").split(" ");
const open = async (list: Automation[] = [], database = data) => {
  server.list = list;
  await draw(<RemindPreset data={database} column={column} onClose={close} />, "/");
  await settled();
};
/** The fake page submits no form by itself: what Enter or Save would do. */
const submit = () => does(() => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
/** Presses a button among the fields as a browser does: one that is not of the type "button" submits the form too. */
const pressInForm = async (node: FakeNode) => {
  const submits = propsOf(node).type !== "button";
  await does(() => press(node));
  if (submits) await submit();
};

beforeEach(() => {
  setup();
  // As main.tsx does before the app is drawn: the Back button is heard of here first.
  watchHistory();
  server.writes.length = 0;
  server.questions.length = 0;
  server.options.length = 0;
  server.answers.length = 0;
  server.onScreen = null;
  server.held = null;
  server.down = false;
  server.reading = null;
  server.alerts.length = 0;
  close.mockClear();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
  setLocaleResolver(() => "en");
});

describe("the dialog of a reminder before a date", () => {
  it("scrolls its fields and keeps the buttons under them, inside the height of the window", async () => {
    await open([reminder]);
    const body = one("[data-remind-body]");
    const actions = one("[data-remind-actions]");
    expect(classes(body)).toEqual(expect.arrayContaining(["overflow-y-auto", "min-h-0"]));
    expect(body.contains(actions)).toBe(false);
    expect(body.contains(one("[data-remind-who]"))).toBe(true);
    expect(body.contains(one("[data-remind-when]"))).toBe(true);
    const form = one("[data-remind-form]");
    expect(classes(form)).toEqual(expect.arrayContaining(["flex", "flex-col", "max-h-[calc(100dvh-10vh-6.5rem)]"]));
    expect(classes(actions)).toEqual(expect.arrayContaining(["shrink-0", "max-md:[&_button]:min-h-11"]));
    for (const label of [t("remind.remove"), t("common.cancel"), t("common.save")]) expect(actions.contains(button(label))).toBe(true);
    // Like the other dialogs, Save has no icon.
    expect(button(t("common.save")).children).toHaveLength(0);
    expect(propsOf(button(t("common.save"))).type).toBe("submit");
  });

  it("has the button that removes it in the same row, on a phone as a bin that keeps its name", async () => {
    await open([reminder]);
    expect(classes(one("[data-remind-actions]"))).not.toContain("flex-wrap");
    const bin = button(t("remind.remove"));
    expect(bin.children.map((n) => n.nodeName)).toEqual(["svg", "SPAN"]);
    expect(classes(bin.children[0]!)).toContain("md:hidden");
    // Hidden from the eye alone.
    expect(classes(bin.children[1]!)).toEqual(["max-md:sr-only"]);
    await teardown();
    setup();
    await open();
    expect(button(t("remind.remove"))).toBeUndefined();
  });

  it("names its fields above them, all in one style, and gives those side by side one height", async () => {
    const who = { id: "who", name: "Who", type: "person", config: {} } as unknown as DatabaseProperty;
    const people = [{ type: "notify", to: [{ kind: "people", propertyId: "who", fallback: "runner" }], title: "Soon" }] as Automation["steps"];
    await open([{ ...reminder, steps: people }], { ...data, properties: [...data.properties, who] });
    const names = one("[data-remind-body]").all().filter((n) => n.getAttribute("class") === LABEL).map((n) => n.textContent);
    expect(names).toEqual((["button.notifyTarget", "button.notifyColumnEmpty", "automation.offset", "automation.time", "automation.only"] as const).map((key) => t(key)));
    const fields = one("[data-remind-body]").all().filter((n) => ["SELECT", "INPUT"].includes(n.nodeName));
    expect(fields).toHaveLength(5);
    for (const f of fields) expect(classes(f)).toEqual(expect.arrayContaining(["h-11", "md:h-9"]));
  });

  it("keeps the field being filled in in sight when the keyboard takes its room", async () => {
    await open();
    const body = one("[data-remind-body]");
    const time = one("[data-remind-when]").all().find((n) => propsOf(n).name === "time")!;
    const box = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top });
    Object.assign(FakeNode.prototype, {
      getBoundingClientRect(this: FakeNode) {
        return this === body ? box(115, 392) : this === time.closest("label") ? box(380 - body.scrollTop, 442 - body.scrollTop) : box(0, 0);
      },
    });
    const resized = () => does(() => void window.dispatchEvent(new Event("resize")));
    // Nothing is being filled in: nothing moves.
    await resized();
    expect(body.scrollTop).toBe(0);
    time.focus();
    await resized();
    expect(body.scrollTop).toBe(50);
    await resized();
    expect(body.scrollTop).toBe(50);
  });

  it("turns the reminder on and off with a switch that has a name, not with a checkbox", async () => {
    await open();
    const theSwitch = one("[role='switch']");
    expect(theSwitch.getAttribute("aria-label")).toBe("Reminder on");
    expect(theSwitch.getAttribute("aria-checked")).toBe("true");
    expect(doc.body.querySelectorAll("input").filter((i) => propsOf(i).type === "checkbox")).toHaveLength(0);
    await does(() => propsOf(theSwitch).onClick());
    expect(one("[role='switch']").getAttribute("aria-checked")).toBe("false");
    await submit();
    expect(server.writes[0]!.body).toMatchObject({ enabled: false });
  });

  it("says once, in the introduction, where a new reminder is listed too", async () => {
    await open();
    const text = doc.body.textContent;
    expect(text).toContain(t("routine.remind.help", { column: "Date" }));
    expect(text).not.toContain("Automations");
    expect(text.split("under Routines")).toHaveLength(2);
    expect(doc.body.querySelector("[data-remind-routine]")).toBeNull();
  });

  it("saves a new reminder and one that is there, and closes", async () => {
    await open();
    await submit();
    expect(server.writes).toMatchObject([{ method: "POST", path: "/databases/db1/automations", body: { name: "Reminder: Date", enabled: true } }]);
    expect(close).toHaveBeenCalledTimes(1);
    await teardown();

    setup();
    server.writes.length = 0;
    close.mockClear();
    await open([reminder]);
    await submit();
    expect(server.writes).toMatchObject([{ method: "PUT", path: "/automations/a1" }]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("saves only on Save, not on a button of a condition", async () => {
    const rule = (value: string) => ({ propertyId: "title", operator: "contains", value });
    const filter = { mode: "and", children: [rule("one"), rule("two"), { mode: "or", children: [rule("three"), rule("four")] }] };
    const place = { name: "Harbour", latitude: 1, longitude: 2 };
    const conditions = [{ type: "row", filter }, { type: "weather", place, day: 0, is: "rain" }] as unknown as Automation["conditions"];
    await open([{ ...reminder, conditions }]);
    const rules = () => one("[data-remind-body]").querySelectorAll("input").filter((n) => n.getAttribute("aria-label") === t("filter.value")).map((n) => propsOf(n).value);
    const named = (label: string) => one("[data-remind-body]").querySelectorAll("button").filter((n) => (n.getAttribute("aria-label") ?? n.textContent.trim()) === label);
    expect(rules()).toEqual(["one", "two", "three", "four"]);

    // Every button among the fields, those of the rules and of a group in them included.
    const buttons = one("[data-remind-body]").querySelectorAll("button");
    for (const [label, count] of [["filter.remove", 4], ["filter.removeGroup", 1], ["format.addCondition", 1], ["filter.addRule", 1]] as const) expect(named(t(label)), label).toHaveLength(count);
    expect(named(t("filter.addGroup")).length).toBeGreaterThan(0);
    expect(buttons.filter((n) => propsOf(n).type !== "button").map((n) => n.getAttribute("aria-label") ?? n.textContent)).toEqual([]);
    const submitting = one("[data-remind-form]").querySelectorAll("button").filter((n) => propsOf(n).type !== "button");
    expect(submitting.map((n) => n.textContent)).toEqual([t("common.save")]);

    // They change the rules on the screen, and nothing is saved or closed.
    await pressInForm(named(t("filter.remove"))[0]!);
    expect(rules()).toEqual(["two", "three", "four"]);
    await pressInForm(named(t("filter.removeGroup"))[0]!);
    expect(rules()).toEqual(["two"]);
    // The last rule has no X: the condition as a whole has a button of its own.
    expect(named(t("filter.remove"))).toHaveLength(0);
    await pressInForm(named(t("format.addCondition"))[0]!);
    expect(rules()).toEqual(["two", ""]);
    await pressInForm(named(t("filter.addGroup"))[0]!);
    expect(rules()).toEqual(["two", "", ""]);
    expect(server.writes).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    await pressInForm(named(t("filter.remove"))[2]!);
    await pressInForm(named(t("filter.remove"))[1]!);
    expect(rules()).toEqual(["two"]);

    await submit();
    expect(server.writes).toMatchObject([{ method: "PUT", path: "/automations/a1", body: { conditions: [{ type: "row", filter: { mode: "and", children: [rule("two")] } }, { type: "weather" }] } }]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("asks before it removes a reminder, and names the routine that goes", async () => {
    await open([{ ...reminder, name: "Pack the suitcase" }]);
    await does(() => propsOf(button(t("remind.remove"))).onClick());
    expect(server.questions).toEqual(["Remove the routine “Pack the suitcase”?"]);
    expect(server.options).toEqual([{ danger: true, confirmLabel: "Remove routine" }]);
    expect(server.writes).toMatchObject([{ method: "DELETE", path: "/automations/a1" }]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("changes nothing on Cancel", async () => {
    await open([reminder]);
    await does(() => propsOf(button(t("common.cancel"))).onClick());
    expect(server.writes).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("a reminder that is a routine already", () => {
  const own = { ...reminder, name: "Pack the suitcase" };
  const link = () => one("[data-remind-routine]");
  const follow = () =>
    does(() => {
      const event = { button: 0, defaultPrevented: false, preventDefault: () => void (event.defaultPrevented = true) };
      propsOf(link()).onClick(event);
    });

  it("is named, with a way to open it where everything about it is changed", async () => {
    await open([own]);
    expect(link().textContent).toContain("Pack the suitcase");
    expect(link().textContent).toContain(t("common.open"));
    expect(link().getAttribute("href")).toBe("/routines/a1");
    // A finger's height on a phone.
    expect(classes(link())).toContain("max-md:min-h-11");
    // In the place of the introduction, so that the dialog is no taller than before.
    expect(doc.body.textContent).not.toContain(t("routine.remind.help", { column: "Date" }));
    await follow();
    expect(address()).toBe("/routines/a1");
    // The entry the dialog added to the history is gone by then: Back leads to the database.
    expect(history.index).toBe(0);
    expect(server.questions).toEqual([]);
  });

  it("is called untitled where it has no name, as everywhere else", async () => {
    await open([{ ...reminder, name: "" }]);
    expect(link().textContent).toContain("Routine “Untitled routine”");
    await does(() => propsOf(button(t("remind.remove"))).onClick());
    expect(server.questions).toEqual(["Remove the routine “Untitled routine”?"]);
  });

  it("asks before the way there drops what was changed", async () => {
    await open([own]);
    await does(() => propsOf(one("[role='switch']")).onClick());
    server.answers.push(false);
    await follow();
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(address()).toBe("/");
    await follow();
    expect(address()).toBe("/routines/a1");
  });
});

const pressBeside = () => {
  const backdrop = one("[role='dialog']").parentNode!;
  const beside = { clientWidth: 100 };
  propsOf(backdrop).onMouseDown({ target: beside, currentTarget: beside, clientX: 0 });
};
/** The ways out of the dialog a person has. */
const WAYS: [string, () => Promise<unknown>][] = [
  ["Cancel", () => does(() => propsOf(button(t("common.cancel"))).onClick())],
  ["Escape", () => key("Escape")],
  ["a press beside it", () => does(pressBeside)],
  ["Back", () => does(() => history.back())],
];
const timeField = () => one("[data-remind-when]").all().find((n) => propsOf(n).name === "time")!;
const anotherTime = () => does(() => propsOf(timeField()).onChange({ target: { value: "07:30" } }));

describe("leaving the reminder dialog", () => {
  it.each(WAYS)("is at once when nothing was changed: %s", async (_, leave) => {
    await open([reminder]);
    await leave();
    await settled();
    expect(server.questions).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
    // Where the person was: the database page, with no entry of the dialog left behind.
    expect(history.index).toBe(0);
    expect(address()).toBe("/");
  });

  it.each(WAYS)("asks once before it drops what was typed: %s", async (_, leave) => {
    await open([reminder]);
    await anotherTime();
    server.answers.push(false);
    await leave();
    await settled();
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(server.options).toEqual([{ confirmLabel: t("common.discard"), danger: true }]);
    expect(close).not.toHaveBeenCalled();
    expect(propsOf(timeField()).value).toBe("07:30");
    // Still over the database page, with its entry in the history, and Back asks again.
    expect(history.index).toBe(1);
    await leave();
    await settled();
    expect(server.questions).toHaveLength(2);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
    expect(server.writes).toEqual([]);
  });

  it("asks for another recipient and for a condition, and not once they are as they were", async () => {
    const who = { id: "who", name: "Who", type: "person", config: {} } as unknown as DatabaseProperty;
    await open([], { ...data, properties: [...data.properties, who] });
    const recipient = () => one("[data-remind-who]").all().find((n) => n.nodeName === "SELECT")!;
    server.answers.push(false, false);
    await does(() => propsOf(recipient()).onChange({ target: { value: "people" } }));
    await key("Escape");
    await does(() => propsOf(recipient()).onChange({ target: { value: "runner" } }));
    await does(() => press(one("[data-add-row-condition]")));
    await key("Escape");
    expect(server.questions).toEqual([t("common.discardChanges"), t("common.discardChanges")]);
    expect(close).not.toHaveBeenCalled();
  });

  it("puts the database page back where a second Back went further while the question was up", async () => {
    history.entries = [{ state: { idx: 0 }, href: "http://app/before" }, { state: { idx: 1 }, href: "http://app/page/db1" }];
    history.index = 1;
    await open([reminder]);
    await anotherTime();
    let answer: (yes: boolean) => void = () => {};
    server.onScreen = new Promise((done) => (answer = done));
    await does(() => history.back());
    await does(() => history.back());
    expect(history.href).toBe("http://app/before");
    expect(server.questions).toHaveLength(1);
    await does(() => answer(false));
    // The page, and above it the entry of the dialog again.
    expect(history.entries.slice(1).map((e) => e.href)).toEqual(["http://app/page/db1", "http://app/page/db1"]);
    expect(history.index).toBe(2);
    server.onScreen = null;
    await key("Escape");
    await settled();
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.href).toBe("http://app/page/db1");
    expect(history.index).toBe(1);
  });

  it("counts what is still being typed in a condition", async () => {
    const conditions = [{ type: "row", filter: { mode: "and", children: [{ propertyId: "title", operator: "contains", value: "one" }] } }] as unknown as Automation["conditions"];
    Object.assign(FakeNode.prototype, {
      blur(this: FakeNode) {
        this.ownerDocument.activeElement = this.ownerDocument.body;
        propsOf(this).onBlur?.();
      },
    });
    await open([{ ...reminder, conditions }]);
    const value = () => one("[data-remind-body]").querySelectorAll("input").find((n) => n.getAttribute("aria-label") === t("filter.value"))!;
    value().focus();
    server.answers.push(false);
    // Escape at once, within the pause the field waits for before it passes on what was typed.
    await act(async () => propsOf(value()).onChange({ target: { value: "once" } }));
    await act(async () => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));
    await settled();
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(close).not.toHaveBeenCalled();
    expect(propsOf(value()).value).toBe("once");
    expect(doc.activeElement).toBe(value());
  });

  it("asks nothing after Save", async () => {
    await open([reminder]);
    await anotherTime();
    await submit();
    await settled();
    expect(server.questions).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("lets the browser ask before the tab is closed, only with something changed", async () => {
    await open([reminder]);
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(closing()).toBe(false);
    await anotherTime();
    expect(closing()).toBe(true);
  });
});

/** The dialog on its database page, in an app that goes elsewhere by itself: the search, the shortcut to today's note. */
async function openInApp() {
  let navigate: ReturnType<typeof useNavigate>;
  function App() {
    navigate = useNavigate();
    return null;
  }
  history.entries = [{ state: { idx: 0 }, href: "http://app/page/db1" }];
  server.list = [reminder];
  await draw(
    <>
      <RemindPreset data={data} column={column} onClose={close} />
      <App />
    </>,
    "/page/db1",
  );
  await settled();
  return (to: string, replace = false) => does(() => void navigate(to, { replace }));
}

describe.each([
  ["a new page", false],
  ["another page in place of this one", true],
])("the app going to %s from under the reminder dialog", (_, replace) => {
  it("goes at once when nothing was changed, and leaves no entry of the dialog behind", async () => {
    const go = await openInApp();
    expect(history.index).toBe(1);
    await go("/page/other", replace);
    expect(server.questions).toEqual([]);
    expect(address()).toBe("/page/other");
    expect(history.index).toBe(0);
  });

  it("asks before it drops what was typed", async () => {
    const go = await openInApp();
    await anotherTime();
    server.answers.push(false);
    await go("/page/other", replace);
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(address()).toBe("/page/db1");
    expect(history.index).toBe(1);
    expect(propsOf(timeField()).value).toBe("07:30");
    await go("/page/other", replace);
    expect(server.questions).toHaveLength(2);
    expect(address()).toBe("/page/other");
    expect(history.index).toBe(0);
  });
});

describe("the app changing what the database page shows under the reminder dialog", () => {
  it("asks nothing and keeps what was typed", async () => {
    const go = await openInApp();
    await anotherTime();
    await go("/page/db1?row=r1");
    expect(server.questions).toEqual([]);
    expect(address()).toBe("/page/db1?row=r1");
    expect(propsOf(timeField()).value).toBe("07:30");
  });
});

describe("the dialog opened again after the routine was changed elsewhere", () => {
  /** The dialog on a database page that stays: closed and opened again, what the app holds is still there. */
  async function openOnPage(list: Automation[]) {
    let show: (shown: boolean) => void = () => {};
    function Page() {
      const [shown, set] = useState(true);
      show = set;
      return shown ? <RemindPreset data={data} column={column} onClose={close} /> : null;
    }
    server.list = list;
    await draw(<Page />, "/");
    await settled();
    return {
      async again(changed: Automation[]) {
        await does(() => show(false));
        server.list = changed;
        await does(() => show(true));
        await settled();
      },
    };
  }
  const conditions = [{ type: "row", filter: { mode: "and", children: [{ propertyId: "title", operator: "contains", value: "trip" }] } }] as unknown as Automation["conditions"];
  const later = { ...reminder, name: "Renamed", trigger: { type: "date_reached", propertyId: "date", offset: { n: 1, unit: "days" }, time: "15:00" }, conditions } as Automation;

  it("shows what is stored now, and Save writes that back", async () => {
    const page = await openOnPage([{ ...reminder, trigger: { type: "date_reached", propertyId: "date", offset: { n: 1, unit: "days" }, time: "09:00" } } as Automation]);
    expect(propsOf(timeField()).value).toBe("09:00");
    await page.again([later]);
    expect(one("[data-remind-routine]").textContent).toContain("Renamed");
    expect(propsOf(timeField()).value).toBe("15:00");
    await submit();
    expect(server.writes).toMatchObject([{ method: "PUT", path: "/automations/a1", body: { name: "Renamed", trigger: { time: "15:00" }, conditions } }]);
  });

  it("shows a reminder made meanwhile where there was none", async () => {
    const page = await openOnPage([]);
    expect(doc.body.querySelector("[data-remind-routine]")).toBeNull();
    await page.again([later]);
    expect(one("[data-remind-routine]").textContent).toContain("Renamed");
    expect(propsOf(timeField()).value).toBe("15:00");
    await submit();
    expect(server.writes).toMatchObject([{ method: "PUT", path: "/automations/a1", body: { trigger: { time: "15:00" }, conditions } }]);
  });
});

/** Holds the next write until it is answered or refused. */
function hold() {
  let done: () => void = () => {};
  let refuse: (e: Error) => void = () => {};
  server.held = new Promise<void>((resolve, reject) => {
    done = resolve;
    refuse = reject;
  });
  return {
    answer: () => does(() => done()),
    refuse: (message: string) => does(() => refuse(new Error(message))),
    // The same with a clock that is held.
    answerNow: () => does0(() => done()),
    refuseNow: (message: string) => does0(() => refuse(new Error(message))),
  };
}
/** As `does`, under a clock that is held: what follows at once is let happen. */
async function does0(fn: () => void) {
  await act(async () => fn());
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
}

/** Moves the clock, and lets the app do what it does in between. */
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Save, with the request on its way; from here on the clock only moves when `pass` moves it. */
async function saveAndStall() {
  await open([reminder]);
  await anotherTime();
  const request = hold();
  vi.useFakeTimers();
  await act(async () => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
  await pass(0);
  expect(server.writes).toHaveLength(1);
  return request;
}
const cancel = () => button(t("common.cancel"));
const escape = () => act(async () => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" })));

describe("a reminder save that gets no answer", () => {
  afterEach(() => void vi.useRealTimers());

  it("holds the ways out for ten seconds, and Cancel looks as unusable as Save", async () => {
    await saveAndStall();
    expect(propsOf(cancel()).disabled).toBe(true);
    await pass(9_900);
    await escape();
    await does0(() => history.back());
    expect(server.questions).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    expect(propsOf(cancel()).disabled).toBe(true);
  });

  it("asks before it leaves once ten seconds have passed", async () => {
    await saveAndStall();
    await pass(10_000);
    expect(propsOf(cancel()).disabled).toBeFalsy();
    // The request is still on its way: nothing is sent twice.
    expect(propsOf(button(t("common.save"))).disabled).toBe(true);
    server.answers.push(false);
    await does0(() => press(cancel()));
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(close).not.toHaveBeenCalled();
    await does0(() => press(cancel()));
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("closes as before when the answer comes after three seconds", async () => {
    const request = await saveAndStall();
    await pass(3_000);
    await request.answerNow();
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
    expect(server.questions).toEqual([]);
    expect(history.index).toBe(0);
  });

  it("shows why it failed with the form as it was, and counts anew for the next Save", async () => {
    const request = await saveAndStall();
    await pass(3_000);
    await request.refuseNow("Not allowed");
    await pass(0);
    expect(server.alerts).toEqual(["Not allowed"]);
    expect(propsOf(timeField()).value).toBe("07:30");
    expect(propsOf(cancel()).disabled).toBeFalsy();
    hold();
    await act(async () => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
    // Ten seconds after the first Save, seven after the second.
    await pass(7_000);
    expect(propsOf(cancel()).disabled).toBe(true);
    await pass(3_000);
    expect(propsOf(cancel()).disabled).toBeFalsy();
  });

  it("leaves no clock running once the dialog is gone", async () => {
    let show: (shown: boolean) => void = () => {};
    function Page() {
      const [shown, set] = useState(true);
      show = set;
      return shown ? <RemindPreset data={data} column={column} onClose={close} /> : null;
    }
    server.list = [reminder];
    await draw(<Page />, "/");
    await settled();
    await anotherTime();
    hold();
    vi.useFakeTimers();
    await act(async () => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
    await act(async () => show(false));
    await pass(100);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes no dialog opened since, when an answer comes to one that was left by a link", async () => {
    let show: (shown: boolean) => void = () => {};
    let go: ReturnType<typeof useNavigate>;
    function Page() {
      go = useNavigate();
      const [shown, set] = useState(true);
      show = set;
      return shown ? <RemindPreset data={data} column={column} onClose={() => set(false)} /> : null;
    }
    server.list = [reminder];
    await draw(<Page />, "/");
    await settled();
    await anotherTime();
    const request = hold();
    vi.useFakeTimers();
    await act(async () => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
    await pass(10_000);
    // Discarded for another page, which takes the dialog with it; later the dialog is opened again.
    await does0(() => void go("/page/other"));
    await pass(1_500);
    expect(address()).toBe("/page/other");
    await act(async () => show(false));
    await pass(10);
    await act(async () => show(true));
    await pass(100);
    await request.answerNow();
    await pass(1_500);
    expect(doc.body.querySelector("[data-remind-form]")).not.toBeNull();
    expect(history.index).toBe(1);
  });
});

describe("a list of routines that can't be read again while a reminder is being saved", () => {
  afterEach(() => void vi.useRealTimers());

  /** The dialog with a save on its way, and what reads the list again, as the app does after changes made offline were sent. */
  async function saveAndReadAgain() {
    let queries: ReturnType<typeof useQueryClient>;
    function App() {
      queries = useQueryClient();
      return null;
    }
    server.list = [reminder];
    await draw(
      <>
        <RemindPreset data={data} column={column} onClose={close} />
        <App />
      </>,
      "/",
    );
    await settled();
    await anotherTime();
    const request = hold();
    vi.useFakeTimers();
    await act(async () => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
    await pass(0);
    expect(server.writes).toHaveLength(1);
    const readAgain = () => does0(() => void queries.invalidateQueries());
    server.down = true;
    await readAgain();
    // The error stands in the place of the form, with no button of its own.
    expect(doc.body.querySelector("[data-remind-form]")).toBeNull();
    expect(doc.body.textContent).toContain("The server is away");
    return { request, readAgain };
  }

  it.each<[string, () => Promise<unknown>]>([
    ["Escape", escape],
    ["a press beside it", () => does0(pressBeside)],
    ["Back", () => does0(() => history.back())],
  ])("lets the person out of the dialog, also when the save gets no answer: %s", async (_, leave) => {
    await saveAndReadAgain();
    await pass(10_000);
    await leave();
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("closes the dialog once the save is through", async () => {
    const { request } = await saveAndReadAgain();
    server.down = false;
    await request.answerNow();
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
    expect(server.questions).toEqual([]);
    expect(history.index).toBe(0);
  });

  it("closes it too when the list still can't be read", async () => {
    const { request } = await saveAndReadAgain();
    await request.answerNow();
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("leaves the form that comes back usable when the save fails", async () => {
    const { request, readAgain } = await saveAndReadAgain();
    server.down = false;
    await readAgain();
    await request.refuseNow("Not allowed");
    await pass(0);
    expect(server.alerts).toEqual(["Not allowed"]);
    expect(close).not.toHaveBeenCalled();
    expect(propsOf(cancel()).disabled).toBeFalsy();
    await does0(() => press(cancel()));
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("leaving while a reminder is being saved", () => {
  it.each(WAYS)("neither asks nor leaves, and closes once the save is through: %s", async (_, leave) => {
    await open([reminder]);
    await anotherTime();
    const request = hold();
    await submit();
    expect(server.writes).toHaveLength(1);
    for (const _again of [1, 2]) {
      await leave();
      await settled();
    }
    expect(server.questions).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    expect(propsOf(timeField()).value).toBe("07:30");
    // The dialog keeps its entry over the database page.
    expect(history.index).toBe(1);
    await request.answer();
    await settled();
    expect(server.questions).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
    expect(address()).toBe("/");
  });

  it("puts the database page back when Back is pressed twice", async () => {
    history.entries = [{ state: { idx: 0 }, href: "http://app/before" }, { state: { idx: 1 }, href: "http://app/page/db1" }];
    history.index = 1;
    await open([reminder]);
    await anotherTime();
    const request = hold();
    await submit();
    // Both before the app could do anything in between.
    await does(() => {
      history.back();
      history.back();
    });
    await settled();
    expect(server.questions).toEqual([]);
    expect(history.href).toBe("http://app/page/db1");
    await does(() => history.back());
    await does(() => history.back());
    expect(history.href).toBe("http://app/page/db1");
    expect(server.questions).toEqual([]);
    await request.answer();
    await settled();
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.href).toBe("http://app/page/db1");
    expect(history.index).toBe(1);
  });

  it("holds the app going to another page", async () => {
    const go = await openInApp();
    await anotherTime();
    const request = hold();
    await submit();
    await go("/page/other");
    expect(server.questions).toEqual([]);
    expect(address()).toBe("/page/db1");
    await request.answer();
    await settled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each(WAYS)("does the same while a reminder is being removed: %s", async (_, leave) => {
    await open([reminder]);
    const request = hold();
    await does(() => propsOf(button(t("remind.remove"))).onClick());
    expect(server.writes).toMatchObject([{ method: "DELETE" }]);
    server.questions.length = 0;
    await leave();
    await settled();
    expect(server.questions).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    await request.answer();
    await settled();
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });

  it("shows why it could not be saved, keeps the form, and asks again from then on", async () => {
    await open([reminder]);
    await anotherTime();
    const request = hold();
    await submit();
    await key("Escape");
    await request.refuse("Not allowed");
    await settled();
    expect(server.alerts).toEqual(["Not allowed"]);
    expect(server.questions).toEqual([]);
    expect(close).not.toHaveBeenCalled();
    expect(propsOf(timeField()).value).toBe("07:30");
    server.answers.push(false);
    await key("Escape");
    expect(server.questions).toEqual([t("common.discardChanges")]);
    await key("Escape");
    await settled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("asks nothing in the moment the dialog takes to fade after a save", async () => {
    await open([reminder]);
    await anotherTime();
    // With motion, the dialog stays on the page for a moment after the save.
    window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    const request = hold();
    await submit();
    await request.answer();
    expect(close).not.toHaveBeenCalled();
    await does(() => history.back());
    await settled(200);
    expect(server.questions).toEqual([]);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(0);
  });
});

/** Whether a control takes neither a key nor a click, as in a browser: it is off, or a group of fields around it is. */
function isOff(node: FakeNode) {
  if (propsOf(node).disabled) return true;
  for (let at = node.parentNode; at; at = at.parentNode) if (at.nodeName === "FIELDSET" && propsOf(at).disabled) return true;
  return false;
}
const saveButton = () => button(t("common.save"));
const submitNow = () => act(async () => propsOf(one("[data-remind-form]")).onSubmit({ preventDefault: () => {} }));
const isOpen = () => !!doc.body.querySelector("[role='dialog']");
/** The ways out of the dialog, under a clock that is held. */
const WAYS_NOW: [string, () => Promise<unknown>][] = [
  ["Cancel", () => does0(() => press(cancel()))],
  ["Escape", escape],
  ["a press beside it", () => does0(pressBeside)],
  ["Back", () => does0(() => history.back())],
];

/** A database page whose dialog is taken away as it closes, in an app that follows the browser's address. */
async function openOnPage(list: Automation[]) {
  let show: (of: DatabaseProperty | null) => void = () => {};
  let navigate: ReturnType<typeof useNavigate>;
  let queries: ReturnType<typeof useQueryClient>;
  function Page() {
    navigate = useNavigate();
    queries = useQueryClient();
    const { navigator } = useContext(NavigationContext);
    // Kept from before the dialog holds it: the router itself follows the address without asking anybody.
    const [replace] = useState(() => navigator.replace);
    useEffect(() => {
      const follow = () => replace(new URL(history.href).pathname);
      window.addEventListener("popstate", follow);
      return () => window.removeEventListener("popstate", follow);
    }, [replace]);
    const [shown, set] = useState<DatabaseProperty | null>(column);
    show = set;
    return shown ? <RemindPreset data={data} column={shown} onClose={() => (close(), set(null))} /> : null;
  }
  vi.stubGlobal("PopStateEvent", Event);
  history.entries = [{ state: { idx: 0 }, href: "http://app/before" }, { state: { idx: 1 }, href: "http://app/page/db1" }];
  history.index = 1;
  server.list = list;
  await draw(<Page />, "/page/db1");
  await settled();
  return {
    show: async (of: DatabaseProperty | null) => {
      // A dialog that has just gone tidies the history up a moment later, which nobody is too fast for.
      await pass(100);
      await act(async () => show(of));
      await pass(100);
    },
    go: (to: string) => does0(() => void navigate(to)),
    readAgain: () => does0(() => void queries.invalidateQueries()),
  };
}
/** The same with something changed and a save on its way for ten seconds, so that the ways out are free again. */
async function stalledOnPage(list: Automation[]) {
  const page = await openOnPage(list);
  await anotherTime();
  const request = hold();
  vi.useFakeTimers();
  await submitNow();
  await pass(10_000);
  expect(server.writes).toHaveLength(1);
  return { ...page, request };
}
const saved = { ...reminder, trigger: { type: "date_reached", propertyId: "date", time: "07:30" } } as Automation;

describe("the reminder dialog opened again while a write sent from it has no answer", () => {
  afterEach(() => void vi.useRealTimers());

  /** Left with "Discard", and opened again. */
  async function leftAndOpened(list: Automation[]) {
    const page = await stalledOnPage(list);
    await does0(() => press(cancel()));
    await pass(1_500);
    expect(isOpen()).toBe(false);
    expect(server.questions).toHaveLength(1);
    server.questions.length = 0;
    close.mockClear();
    await page.show(column);
    return page;
  }

  it("sends a new reminder once, then shows what was stored and changes that", async () => {
    const { request } = await leftAndOpened([]);
    expect(doc.body.querySelector("[data-remind-routine]")).toBeNull();
    for (const _again of [1, 2]) {
      expect(isOff(saveButton())).toBe(true);
      expect(isOff(timeField())).toBe(true);
      await submitNow();
      await pass(20_000);
    }
    expect(server.writes).toMatchObject([{ method: "POST" }]);
    server.held = null;
    server.list = [saved];
    await request.answerNow();
    await pass(100);
    expect(isOpen()).toBe(true);
    expect(one("[data-remind-routine]").textContent).toContain("Reminder: Date");
    expect(propsOf(timeField()).value).toBe("07:30");
    expect(isOff(saveButton())).toBe(false);
    expect(isOff(timeField())).toBe(false);
    await submitNow();
    await pass(1_500);
    expect(server.writes.map((w) => `${w.method} ${w.path}`)).toEqual(["POST /databases/db1/automations", "PUT /automations/a1"]);
    expect(isOpen()).toBe(false);
    expect(server.questions).toEqual([]);
  });

  it("neither changes nor removes a reminder that is still being changed", async () => {
    const { request } = await leftAndOpened([reminder]);
    expect(isOff(saveButton())).toBe(true);
    expect(isOff(one("[data-remind-remove]"))).toBe(true);
    await submitNow();
    await pass(100);
    expect(server.writes).toHaveLength(1);
    server.held = null;
    server.list = [saved];
    await request.answerNow();
    await pass(100);
    expect(propsOf(timeField()).value).toBe("07:30");
    expect(isOff(one("[data-remind-remove]"))).toBe(false);
    await submitNow();
    await pass(100);
    expect(server.writes.map((w) => w.method)).toEqual(["PUT", "PUT"]);
  });

  it("can be saved again after a late refusal, with the form as it was", async () => {
    const { request } = await leftAndOpened([]);
    const time = propsOf(timeField()).value;
    server.held = null;
    await request.refuseNow("Not allowed");
    await pass(100);
    expect(server.alerts).toEqual(["Not allowed"]);
    expect(isOpen()).toBe(true);
    expect(propsOf(timeField()).value).toBe(time);
    expect(isOff(saveButton())).toBe(false);
    expect(isOff(timeField())).toBe(false);
    await submitNow();
    await pass(100);
    expect(server.writes.map((w) => w.method)).toEqual(["POST", "POST"]);
  });

  it("shows a reminder that was stored although its answer was lost", async () => {
    const { request } = await leftAndOpened([]);
    server.held = null;
    server.list = [saved];
    await request.refuseNow("The server is away");
    await pass(100);
    expect(propsOf(timeField()).value).toBe("07:30");
    await submitNow();
    await pass(100);
    expect(server.writes.map((w) => w.method)).toEqual(["POST", "PUT"]);
  });

  it.each(WAYS_NOW)("lets the person out, and stays closed when the answer comes: %s", async (_, leave) => {
    const { request } = await leftAndOpened([]);
    await pass(10_000);
    await leave();
    await pass(1_500);
    expect(isOpen()).toBe(false);
    expect(server.questions).toEqual([]);
    expect(history.index).toBe(1);
    await request.answerNow();
    await pass(1_500);
    expect(close).toHaveBeenCalledTimes(1);
    expect(history.index).toBe(1);
  });

  it("lets the person out of a second save without an answer too", async () => {
    const { request } = await leftAndOpened([]);
    server.list = [saved];
    await request.answerNow();
    await pass(100);
    await does0(() => propsOf(timeField()).onChange({ target: { value: "18:00" } }));
    hold();
    await submitNow();
    await pass(9_900);
    await escape();
    await pass(50);
    expect(isOpen()).toBe(true);
    await pass(50);
    await escape();
    await pass(1_500);
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(isOpen()).toBe(false);
  });

  it("leaves the reminder of another column alone", async () => {
    const page = await stalledOnPage([]);
    await does0(() => press(cancel()));
    await pass(1_500);
    await page.show({ ...column, id: "until", name: "Until" });
    expect(isOff(saveButton())).toBe(false);
    expect(isOff(timeField())).toBe(false);
    await submitNow();
    await pass(100);
    expect(server.writes).toMatchObject([{ body: { trigger: { propertyId: "date" } } }, { body: { trigger: { propertyId: "until" } } }]);
  });

  it("doesn't take a list for fresh that was asked for before the write was stored", async () => {
    const page = await stalledOnPage([]);
    await does0(() => press(cancel()));
    await pass(1_500);
    // The dialog is still loading, with an answer on its way that doesn't know the reminder, as the save goes through.
    let late: () => void = () => {};
    server.reading = new Promise((done) => (late = done));
    await page.show(column);
    expect(doc.body.querySelector("[data-remind-form]")).toBeNull();
    server.reading = null;
    server.held = null;
    server.list = [saved];
    await page.request.answerNow();
    await pass(100);
    await does0(() => late());
    await pass(100);
    expect(propsOf(timeField()).value).toBe("07:30");
    await submitNow();
    await pass(100);
    expect(server.writes.map((w) => w.method)).toEqual(["POST", "PUT"]);
  });

  it("sends nothing twice either when the list failed and came back under the save", async () => {
    const { request, readAgain } = await stalledOnPage([]);
    server.down = true;
    await readAgain();
    expect(doc.body.querySelector("[data-remind-form]")).toBeNull();
    server.down = false;
    await readAgain();
    expect(isOff(saveButton())).toBe(true);
    expect(isOff(timeField())).toBe(true);
    await submitNow();
    await pass(100);
    expect(server.writes).toHaveLength(1);
    await request.refuseNow("Not allowed");
    await pass(100);
    expect(isOff(saveButton())).toBe(false);
    expect(isOff(timeField())).toBe(false);
  });
});

describe("a save that goes through under the question about leaving", () => {
  afterEach(() => void vi.useRealTimers());

  /** The question on screen, and what answers it. */
  function question() {
    let answer: (yes: boolean) => void = () => {};
    server.onScreen = new Promise((done) => (answer = done));
    return (yes: boolean) => does0(() => answer(yes));
  }
  type Page = Awaited<ReturnType<typeof openOnPage>>;
  const back = () => does0(() => history.back());
  const PLACES: [string, (page: Page) => Promise<unknown>, string, string][] = [
    ["Cancel", () => does0(() => press(cancel())), "/page/db1", "http://app/page/db1"],
    // The stand-in for the router writes nothing into the browser's history: only the dialog's entry is gone from it.
    ["the app going to another page", (page) => page.go("/page/other"), "/page/other", "http://app/page/db1"],
    ["Back", back, "/page/db1", "http://app/page/db1"],
    ["Back, twice", async () => (await back(), await back()), "/before", "http://app/before"],
  ];
  const CASES = PLACES.flatMap(([way, leave, app, browser]) => [true, false].map((yes) => ({ way, leave, app, browser, yes, answered: yes ? "Discard" : "Cancel" })));

  it.each(CASES)("takes the question back and leads where the person was going: $way, then $answered", async ({ leave, app, browser, yes }) => {
    const page = await stalledOnPage([reminder]);
    const answer = question();
    await leave(page);
    expect(server.questions).toEqual([t("common.discardChanges")]);
    expect(isOpen()).toBe(true);
    const { signal } = server.options[0] as { signal?: AbortSignal };
    expect(signal?.aborted).toBe(false);
    server.list = [saved];
    await page.request.answerNow();
    await pass(1_500);
    const there = () => {
      expect(signal!.aborted).toBe(true);
      expect(isOpen()).toBe(false);
      expect(close).toHaveBeenCalledTimes(1);
      expect(address()).toBe(app);
      expect(history.href).toBe(browser);
      expect(history.state.ntRemind).toBeUndefined();
      expect(server.questions).toHaveLength(1);
    };
    there();
    // Pressed in the very moment it goes away.
    await answer(yes);
    await pass(1_500);
    there();
  });

  it("does so without waiting for the list to be read again", async () => {
    const page = await stalledOnPage([reminder]);
    question();
    await page.go("/page/other");
    server.reading = new Promise(() => {});
    await page.request.answerNow();
    await pass(1_500);
    expect(isOpen()).toBe(false);
    expect(address()).toBe("/page/other");
  });

  it("leaves the question where it is when the save fails: the changes are unsaved", async () => {
    const page = await stalledOnPage([reminder]);
    const answer = question();
    await page.go("/page/other");
    await page.request.refuseNow("Not allowed");
    await pass(1_500);
    expect((server.options[0] as { signal: AbortSignal }).signal.aborted).toBe(false);
    expect(isOpen()).toBe(true);
    await answer(false);
    expect(address()).toBe("/page/db1");
    expect(propsOf(timeField()).value).toBe("07:30");
    expect(isOff(timeField())).toBe(false);
  });

  it.each(CASES)("keeps address and page together when the dialog is taken away by something else: $way, then $answered", async ({ way, leave, app, browser, yes }) => {
    const page = await openOnPage([reminder]);
    await anotherTime();
    vi.useFakeTimers();
    const answer = question();
    await leave(page);
    await page.show(null);
    await answer(yes);
    await pass(1_500);
    // Staying is still possible where the browser has not gone anywhere yet.
    expect(address()).toBe(yes || way === "Back, twice" ? app : "/page/db1");
    expect(history.href).toBe(browser);
  });
});

describe("a reminder that is saved while the list is never read again", () => {
  afterEach(() => void vi.useRealTimers());

  async function savedAndStalled(list: Automation[]) {
    const page = await openOnPage(list);
    await anotherTime();
    vi.useFakeTimers();
    server.reading = new Promise(() => {});
    await submitNow();
    await pass(9_900);
    await escape();
    expect(server.writes).toHaveLength(1);
    expect(isOpen()).toBe(true);
    await pass(100);
    return page;
  }

  it.each(WAYS_NOW)("closes without a question after ten seconds: %s", async (_, leave) => {
    await savedAndStalled([reminder]);
    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(false);
    await leave();
    await pass(1_500);
    expect(isOpen()).toBe(false);
    expect(server.questions).toEqual([]);
    expect(history.index).toBe(1);
  });

  it("is read afresh by the next dialog, which changes it instead of making another", async () => {
    const page = await savedAndStalled([]);
    await escape();
    await pass(1_500);
    server.reading = null;
    server.list = [saved];
    await page.show(column);
    expect(propsOf(timeField()).value).toBe("07:30");
    expect(isOff(saveButton())).toBe(false);
    await submitNow();
    await pass(100);
    expect(server.writes.map((w) => w.method)).toEqual(["POST", "PUT"]);
  });
});

describe("the fields of a reminder that is being saved", () => {
  afterEach(() => void vi.useRealTimers());

  it("can't be changed until the answer is there, and can after a refusal", async () => {
    const conditions = [{ type: "row", filter: { mode: "and", children: [{ propertyId: "title", operator: "contains", value: "trip" }] } }] as unknown as Automation["conditions"];
    await openOnPage([{ ...reminder, conditions }]);
    const fields = () => one("[data-remind-body]").all().filter((n) => ["INPUT", "SELECT", "BUTTON"].includes(n.nodeName));
    expect(fields()).toContain(timeField());
    expect(fields().some((n) => n.getAttribute("role") === "switch")).toBe(true);
    expect(fields().filter(isOff)).toEqual([]);
    await anotherTime();
    // Enter in the field: it has the focus, which a browser takes from a field that is turned off.
    timeField().focus();
    const request = hold();
    vi.useFakeTimers();
    await submitNow();
    doc.activeElement = doc.body;
    // Also once the ways out are free again.
    for (const _half of [1, 2]) {
      expect(fields().filter((n) => !isOff(n))).toEqual([]);
      await pass(10_000);
    }
    // What leads to the routine is a way out, not a field.
    expect(one("[data-remind-routine]").nodeName).toBe("A");
    await request.refuseNow("Not allowed");
    await pass(0);
    expect(fields().filter(isOff)).toEqual([]);
    expect(propsOf(timeField()).value).toBe("07:30");
    expect(doc.activeElement).toBe(timeField());
  });

  it("stay as they are while the dialog fades out after the save", async () => {
    await openOnPage([reminder]);
    await anotherTime();
    window.matchMedia = (() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    vi.useFakeTimers();
    await submitNow();
    await pass(20);
    expect(isOpen()).toBe(true);
    expect(isOff(timeField())).toBe(true);
    await pass(1_500);
    expect(isOpen()).toBe(false);
  });
});

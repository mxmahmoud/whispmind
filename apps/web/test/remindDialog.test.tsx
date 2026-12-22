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
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (init.method) {
      server.writes.push({ method: init.method, path, body: init.body });
      return { ok: true };
    }
    if (path === "/users") return { users: [] };
    return path === "/buttons/webhook-policy" ? { weather: false } : { automations: server.list };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", () => ({ askConfirm: async (message: string) => (server.questions.push(message), true), showAlert: async () => {} }));

import { RemindPreset } from "../src/database/RemindPreset";
import { LABEL } from "../src/buttons/StepParts";
import { FakeNode, press, propsOf } from "./fakeDom";
import { doc, does, draw, settled, setup, teardown } from "./routineStandIn";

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
  server.writes.length = 0;
  server.questions.length = 0;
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

  it("says once, in the introduction, where a reminder that is there is listed too", async () => {
    await open([reminder]);
    const text = doc.body.textContent;
    expect(text).toContain(t("routine.remind.help", { column: "Date" }));
    expect(text).not.toContain(t("remind.existing"));
    expect(text).not.toContain("Automations");
    expect(text.split("under Routines")).toHaveLength(2);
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
    // The last rule stays: the condition as a whole has a button of its own.
    await pressInForm(named(t("filter.remove"))[0]!);
    expect(rules()).toEqual(["two"]);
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

  it("asks before it removes a reminder", async () => {
    await open([reminder]);
    await does(() => propsOf(button(t("remind.remove"))).onClick());
    expect(server.questions).toEqual([t("remind.confirmRemove")]);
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

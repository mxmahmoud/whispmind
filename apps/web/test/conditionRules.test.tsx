import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type Automation, type DatabaseData, type DatabaseProperty, type FilterGroup, type FilterNode, type RowCondition, type ViewConfig } from "@whispmind/shared";

// The rules of a condition ("Only if" of a routine or a reminder) and of a view's filter, which draw the same fields:
// what Enter does with a value just typed, and which rules can be taken away.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
const server = vi.hoisted(() => ({ list: [] as unknown[], writes: [] as { method: string; path: string; body?: any }[] }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: any } = {}) => {
    if (init.method) {
      server.writes.push({ method: init.method, path, body: init.body });
      return { ok: true };
    }
    if (path === "/users") return { users: [] };
    return path === "/buttons/webhook-policy" ? { weather: false } : { automations: server.list };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), askConfirm: async () => true, showAlert: async () => {} }));

import { ConditionsEditor } from "../src/database/AutomationConditions";
import { FilterBar } from "../src/database/Filters";
import { RemindPreset } from "../src/database/RemindPreset";
import { FakeNode, propsOf } from "./fakeDom";
import { click, doc, does, draw, settled, setup, teardown } from "./routineStandIn";

/** What a value waits for a pause in typing. */
const PAUSE = 400;

const column = { id: "date", name: "Date", type: "date", config: {} } as unknown as DatabaseProperty;
const data = {
  id: "db1",
  title: "Appointments",
  properties: [{ id: "title", name: "Name", type: "title", config: {} }, column, { id: "cost", name: "Cost", type: "number", config: {} }],
  views: [],
  rows: [],
  people: {},
} as unknown as DatabaseData;

const rule = (value: string | number, propertyId = "title") => ({ propertyId, operator: propertyId === "cost" ? "equals" : "contains", value }) as unknown as FilterNode;
const group = (...children: FilterNode[]): FilterGroup => ({ mode: "and", children });

const values = () => doc.body.querySelectorAll("input").filter((n) => n.getAttribute("aria-label") === t("filter.value"));
const texts = () => values().map((n) => propsOf(n).value);
const named = (label: string) => doc.body.querySelectorAll("button").filter((n) => (n.getAttribute("aria-label") ?? n.textContent.trim()) === label);
const ruleXs = () => named(t("filter.remove"));
const groupXs = () => named(t("filter.removeGroup"));

const typed = (node: FakeNode, value: string) => does(() => propsOf(node).onChange({ target: { value } }));
const enter = (node: FakeNode, isComposing = false) => does(() => propsOf(node).onKeyDown?.({ key: "Enter", nativeEvent: { isComposing }, preventDefault: () => {} }));
const blur = (node: FakeNode) => does(() => propsOf(node).onBlur?.({}));

beforeEach(() => {
  setup();
  server.writes.length = 0;
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
});

describe("Enter in the value of a rule", () => {
  const reminder = (filter: FilterGroup) =>
    ({
      id: "a1",
      databaseId: "db1",
      name: "Reminder: Date",
      enabled: true,
      pausedReason: null,
      trigger: { type: "date_reached", propertyId: "date" },
      conditions: [{ type: "row", filter }],
      timeZone: "UTC",
      steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Soon" }],
      access: { edit: "owner", ask: false },
      createdBy: "u1",
      createdByName: "Alex",
      runs: [],
    }) as unknown as Automation;

  it("saves a reminder with the keys typed just before", async () => {
    server.list = [reminder(group(rule("old")))];
    await draw(<RemindPreset data={data} column={column} onClose={() => {}} />, "/");
    await settled();
    const [value] = values();
    await typed(value!, "older");
    // As a browser does it: the field hears of the key first, then the form is sent.
    await enter(value!);
    await does(() => propsOf(doc.body.querySelector("[data-remind-form]")!).onSubmit({ preventDefault: () => {} }));
    expect(server.writes).toHaveLength(1);
    expect(server.writes[0]!.body.conditions).toEqual([{ type: "row", filter: group(rule("older")) }]);
  });

  /** A view's filter bar with one chip open, and what it asked to be saved. */
  async function bar(filter: FilterNode) {
    const saved: unknown[] = [];
    function Bar() {
      const [config, setConfig] = useState({ simpleFilters: [filter] } as unknown as ViewConfig);
      return (
        <FilterBar
          data={data}
          config={config}
          editable
          focus={0}
          setFocus={() => {}}
          onChange={(patch) => {
            saved.push(patch.simpleFilters![0]!.value);
            setConfig((c) => ({ ...c, ...patch }));
          }}
        />
      );
    }
    await draw(<Bar />, "/");
    return { saved, value: values()[0]! };
  }

  it.each([
    ["a text", rule("old"), "older", "older"],
    // Read back, it is written otherwise than it was typed.
    ["a number", rule(1, "cost"), "2.50", 2.5],
  ])("passes %s on at once, and only once", async (_, filter, text, value) => {
    const view = await bar(filter);
    await typed(view.value, text);
    expect(view.saved).toEqual([]);
    await enter(view.value);
    expect(view.saved).toEqual([value]);
    await settled(PAUSE);
    await enter(view.value);
    await blur(view.value);
    expect(view.saved).toEqual([value]);
  });

  it("passes nothing on where nothing was typed, or while an input method takes the key", async () => {
    const view = await bar(rule("old"));
    await enter(view.value);
    expect(view.saved).toEqual([]);
    await typed(view.value, "older");
    await enter(view.value, true);
    expect(view.saved).toEqual([]);
    await settled(PAUSE);
    expect(view.saved).toEqual(["older"]);
  });

  it("leaves the pause and the loss of the focus as they were", async () => {
    const view = await bar(rule("old"));
    await typed(view.value, "olde");
    await typed(view.value, "older");
    await settled(PAUSE);
    expect(view.saved).toEqual(["older"]);
    await blur(view.value);
    expect(view.saved).toEqual(["older"]);
    await typed(view.value, "oldest");
    await blur(view.value);
    expect(view.saved).toEqual(["older", "oldest"]);
    // Typed and taken back again: nothing to save.
    await typed(view.value, "oldest!");
    await typed(view.value, "oldest");
    await blur(view.value);
    await settled(PAUSE);
    expect(view.saved).toEqual(["older", "oldest"]);
  });
});

describe("the X of a rule", () => {
  /** "Only if" with one condition on the row. */
  async function condition(filter: FilterGroup) {
    function Only() {
      const [conditions, setConditions] = useState<RowCondition[]>([{ type: "row", filter }]);
      return <ConditionsEditor data={data} trigger={{ type: "row_added" }} conditions={conditions} onChange={(next) => setConditions(next as RowCondition[])} />;
    }
    await draw(<Only />, "/");
  }

  it("is not drawn at the only rule of a condition, which has a button of its own", async () => {
    await condition(group(rule("one")));
    expect(ruleXs()).toHaveLength(0);
    expect(named(t("automation.removeCondition"))).toHaveLength(1);
    await click(named(t("format.addCondition"))[0]);
    expect(ruleXs()).toHaveLength(2);
    await click(ruleXs()[0]);
    expect(texts()).toEqual([""]);
    expect(ruleXs()).toHaveLength(0);
    // It went with the button pressed for it: the keyboard goes on beside it.
    expect(doc.activeElement.textContent.trim()).toBe(t("format.addCondition"));
  });

  it("is not drawn where it would take the last rule, also in a group", async () => {
    await condition(group(group(rule("one"), rule("two"))));
    expect(ruleXs()).toHaveLength(2);
    expect(groupXs()).toHaveLength(0);
    await click(ruleXs()[1]);
    expect(texts()).toEqual(["one"]);
    expect([ruleXs(), groupXs()]).toEqual([[], []]);
  });

  it("stays at every rule and group beside others", async () => {
    await condition(group(rule("one"), group(rule("two"))));
    expect(ruleXs()).toHaveLength(2);
    expect(groupXs()).toHaveLength(1);
    await click(groupXs()[0]);
    expect(texts()).toEqual(["one"]);
  });

  it("stays at the only rule of a view's filter, and removes it", async () => {
    const saved: Partial<ViewConfig>[] = [];
    await draw(
      <FilterBar data={data} config={{ filters: [rule("one")] } as unknown as ViewConfig} editable focus="advanced" setFocus={() => {}} onChange={(patch) => saved.push(patch)} />,
      "/",
    );
    expect(ruleXs()).toHaveLength(1);
    await click(ruleXs()[0]);
    expect(saved).toEqual([{ filters: [], filterMode: "and", filterGroup: null }]);
  });
});

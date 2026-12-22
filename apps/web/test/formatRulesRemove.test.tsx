import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type DatabaseData, type FilterNode, type FormatRule, type ViewConfig } from "@whispmind/shared";

// A colour rule of a view can't be without a condition: what would take the last one draws no X, which could do nothing.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: async () => ({ users: [] }) }));
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async () => {} }));

import { FormatRulesEditor } from "../src/database/FormatRules";
import { click, doc, draw, setup, teardown } from "./routineStandIn";

const data = {
  id: "db1",
  title: "Appointments",
  properties: [{ id: "title", name: "Name", type: "title", config: {} }],
  views: [],
  rows: [],
  people: {},
} as unknown as DatabaseData;

const rule = (value: string) => ({ propertyId: "title", operator: "contains", value }) as unknown as FilterNode;
const group = (...children: FilterNode[]) => ({ mode: "and" as const, children });

let saved: FormatRule[] = [];
function Editor({ condition }: { condition: FilterNode }) {
  const [config, setConfig] = useState({ formatRules: [{ id: "r1", condition, target: "row", style: { background: "red" } }] } as unknown as ViewConfig);
  return (
    <FormatRulesEditor
      data={data}
      config={config}
      onChange={(patch) => {
        saved = patch.formatRules!;
        setConfig((c) => ({ ...c, ...patch }));
      }}
    />
  );
}

const named = (label: string) => doc.body.querySelectorAll("button").filter((n) => n.getAttribute("aria-label") === label);
const ruleXs = () => named(t("filter.remove"));
const groupXs = () => named(t("filter.removeGroup"));

beforeEach(() => {
  setup();
  saved = [];
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
});

describe("the conditions of a colour rule", () => {
  it("draws no X at the only condition", async () => {
    await draw(<Editor condition={group(rule("a"))} />, "/");
    expect(ruleXs()).toHaveLength(0);
  });

  it("draws one at each of two, and none at the one that is left", async () => {
    await draw(<Editor condition={group(rule("a"), rule("b"))} />, "/");
    expect(ruleXs()).toHaveLength(2);
    await click(ruleXs()[1]);
    expect(saved[0]!.condition).toEqual(group(rule("a")));
    expect(ruleXs()).toHaveLength(0);
  });

  it("draws none at a group that holds the only condition, nor inside it", async () => {
    await draw(<Editor condition={group(group(rule("a")) as unknown as FilterNode)} />, "/");
    expect(groupXs()).toHaveLength(0);
    expect(ruleXs()).toHaveLength(0);
  });

  it("keeps the X of a group and of a condition beside it", async () => {
    await draw(<Editor condition={group(rule("a"), group(rule("b")) as unknown as FilterNode)} />, "/");
    expect(ruleXs()).toHaveLength(2);
    expect(groupXs()).toHaveLength(1);
  });
});

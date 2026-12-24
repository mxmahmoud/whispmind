import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type DatabaseData, type FilterNode, type Locale, type ViewConfig } from "@whispmind/shared";

// The fields for a number outside a table. (A cell's is in cellKeys.test.tsx.)

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: async () => ({ users: [] }) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { FilterBar } from "../src/database/Filters";
import { propsOf, type FakeNode } from "./fakeDom";
import { all, doc, does, draw, one, settled, setup, teardown } from "./routineStandIn";

/** What a filter's value waits for a pause in typing. */
const PAUSE = 450;

const speak = (locale: Locale) => setLocaleResolver(() => locale);
const text = (node: FakeNode) => propsOf(node).value as string;
const typed = (node: FakeNode, value: string) => does(() => propsOf(node).onChange({ target: { value } }));
const blur = (node: FakeNode) => does(() => propsOf(node).onBlur?.({}));
/** What the eye and a screen reader are told of how the field's text is read; undefined: it has no such hint. */
const hint = (node: FakeNode) => {
  const id = node.getAttribute("aria-describedby");
  return id ? all("[id]").find((n) => n.getAttribute("id") === id)?.textContent : undefined;
};
/** Presses a key in a field. Returns whether the browser is kept from typing it. */
async function press(node: FakeNode, key: string, code = "") {
  let prevented = false;
  await does(() =>
    propsOf(node).onKeyDown?.({ key, code, ctrlKey: false, metaKey: false, altKey: false, nativeEvent: { isComposing: false, keyCode: 0 }, currentTarget: node, target: node, preventDefault: () => (prevented = true) }),
  );
  return prevented;
}
/** Presses the decimal key of the number pad, as a keyboard of another language sends it, at the end of the field's text. */
async function pad(node: FakeNode, key: string) {
  Object.assign(doc, {
    execCommand: (_command: string, _ui: boolean, mark: string) => {
      propsOf(node).onChange({ target: { value: text(node) + mark } });
      return true;
    },
  });
  if (!(await press(node, key, "NumpadDecimal"))) await typed(node, text(node) + key);
}

beforeEach(() => {
  setup();
  speak("de");
});
afterEach(async () => {
  await teardown();
  speak("en");
});

describe("a filter on a number", () => {
  const data = {
    id: "db1",
    title: "Ideas",
    properties: [
      { id: "title", name: "Name", type: "title", config: {} },
      { id: "cost", name: "Cost", type: "number", config: {} },
    ],
    views: [],
    rows: [],
    people: {},
  } as unknown as DatabaseData;

  /** A view's filter bar with its chip open, what it asked to be saved, and a way to change the filter elsewhere. */
  async function bar(value: string | number | null, propertyId = "cost") {
    const saved: unknown[] = [];
    const filter = (next: unknown) => ({ propertyId, operator: propertyId === "cost" ? "gt" : "contains", value: next }) as unknown as FilterNode;
    let change = (_: unknown) => {};
    function Bar() {
      const [config, setConfig] = useState({ simpleFilters: [filter(value)] } as unknown as ViewConfig);
      change = (next) => setConfig({ simpleFilters: [filter(next)] } as unknown as ViewConfig);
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
    const field = all("input").find((n) => n.getAttribute("aria-label") === t("filter.value"))!;
    return { saved, field, chip: () => one("button").textContent, elsewhere: (next: unknown) => does(() => change(next)) };
  }

  it("takes a number typed slowly as it was typed, and never writes the field anew", async () => {
    const { saved, field } = await bar(null);
    for (const step of ["1", "1.", "1.2"]) await typed(field, step);
    await settled(PAUSE);
    expect(saved).toEqual([1.2]);
    expect(text(field)).toBe("1.2");
    for (const step of ["1.23", "1.234"]) await typed(field, step);
    expect(text(field)).toBe("1.234");
    await settled(PAUSE);
    expect(saved).toEqual([1.2, 1234]);
    expect(text(field)).toBe("1.234");
    // Left, it has nothing more to say.
    await blur(field);
    expect(saved).toEqual([1.2, 1234]);
    expect(text(field)).toBe("1.234");
  });

  it("keeps its last number while the text is none on the way to the next", async () => {
    const { saved, field } = await bar(null);
    for (const [step, sent] of [
      ["1.234", [1234]],
      ["1.234.5", [1234]],
      ["1.234.567", [1234, 1234567]],
    ] as [string, number[]][]) {
      await typed(field, step);
      await settled(PAUSE);
      expect(text(field)).toBe(step);
      expect(saved).toEqual(sent);
    }
  });

  it("is without a value once the field is left, or Enter pressed, with a text that is no number", async () => {
    for (const leave of [blur, (field: FakeNode) => press(field, "Enter")]) {
      const { saved, field } = await bar(5);
      await typed(field, "1.2.3");
      await settled(PAUSE);
      expect(saved).toEqual([]);
      expect(text(field)).toBe("1.2.3");
      await leave(field);
      expect(saved).toEqual([null]);
      expect(text(field)).toBe("");
      await teardown();
      setup();
    }
    // Also where it had none before.
    const { field } = await bar(null);
    await typed(field, "abc");
    await blur(field);
    expect(text(field)).toBe("");
  });

  it("loses its value when the field is emptied", async () => {
    const { saved, field } = await bar(5);
    await typed(field, "");
    await settled(PAUSE);
    expect(saved).toEqual([null]);
  });

  it("shows a value changed elsewhere, but not while somebody types", async () => {
    const { saved, field, elsewhere } = await bar(1234.5);
    expect(text(field)).toBe("1234,5");
    await elsewhere(7.5);
    expect(text(field)).toBe("7,5");
    await typed(field, "1.2");
    await settled(PAUSE);
    await elsewhere(7.5);
    expect(text(field)).toBe("7,5");
    // The number it once passed on itself is another one again.
    await elsewhere(1.2);
    expect(text(field)).toBe("1,2");
    await typed(field, "3");
    await elsewhere(8);
    expect(text(field)).toBe("3");
    await settled(PAUSE);
    expect(saved).toEqual([1.2, 3]);
  });

  it("is written with the decimal mark of the language, in the field and in the chip", async () => {
    for (const [locale, shown] of [
      ["de", "1,234"],
      ["en", "1.234"],
    ] as const) {
      speak(locale);
      const { saved, field, chip } = await bar(1.234);
      expect(text(field)).toBe(shown);
      expect(chip()).toBe(`Cost: ${t("filter.op.gt")} ${shown}`);
      // One digit changed is one digit changed.
      await typed(field, `${shown.slice(0, -1)}5`);
      await settled(PAUSE);
      expect(saved).toEqual([1.235]);
      await teardown();
      setup();
    }
    // As the API may have stored it.
    speak("de");
    const { field, chip } = await bar("1234.5");
    expect([text(field), chip()]).toEqual(["1234,5", `Cost: ${t("filter.op.gt")} 1234,5`]);
  });

  it("says how it reads a text whose only mark groups", async () => {
    const { field } = await bar(1234.5);
    expect(hint(field)).toBe("");
    await typed(field, "1.234");
    expect(hint(field)).toBe("= 1234");
    await settled(PAUSE);
    expect(hint(field)).toBe("= 1234");
    await typed(field, "1.234,5");
    expect(hint(field)).toBe("");
  });

  it("types the decimal mark of the language with the decimal key of the number pad", async () => {
    const { field } = await bar(12);
    await pad(field, ".");
    expect(text(field)).toBe("12,");
  });

  it("on a text is as it was", async () => {
    const { saved, field } = await bar("1.2", "title");
    expect(hint(field)).toBeUndefined();
    expect(text(field)).toBe("1.2");
    await pad(field, ".");
    expect(text(field)).toBe("1.2.");
    await typed(field, "1.234");
    await settled(PAUSE);
    expect(saved).toEqual(["1.234"]);
    expect(text(field)).toBe("1.234");
  });
});

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type DatabaseData, type DatabaseProperty, type FilterNode, type FormCondition, type FormField, type Locale, type PublicFormQuestion, type ViewConfig } from "@whispmind/shared";

// The fields for a number outside a table: a filter's, those of public forms and of buttons, and the one of a form's
// condition. (A cell's is in cellKeys.test.tsx.)

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: async () => ({ users: [] }) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { ButtonForm } from "../src/buttons/ButtonAction";
import { FilterBar } from "../src/database/Filters";
import { ConditionEditor } from "../src/database/FormDialog";
import { FormQuestions } from "../src/database/FormQuestions";
import { TargetValue } from "../src/database/TargetValue";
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

/** A form as it is filled in: the field of each question, and what was sent. */
interface Form {
  field: (id: string) => FakeNode | undefined;
  send: () => Promise<Record<string, unknown>>;
}

const question = (id: string, type: PublicFormQuestion["type"], condition: FormCondition | null = null): PublicFormQuestion => ({ id, type, label: id, help: "", required: false, condition });
async function publicForm(questions: PublicFormQuestion[]): Promise<Form> {
  const sent: Record<string, unknown>[] = [];
  await draw(<FormQuestions questions={questions} submitLabel="" onSubmit={(answers) => sent.push(answers)} />, "/");
  return {
    field: (id) => all("[data-form-question]").find((n) => n.getAttribute("data-form-question") === id)?.querySelector("input") ?? undefined,
    send: async () => {
      await does(() => propsOf(one("[data-database-form]")).onSubmit({ preventDefault: () => {} }));
      return sent.at(-1)!;
    },
  };
}
async function buttonForm(fields: Partial<FormField>[]): Promise<Form> {
  const sent: Record<string, unknown>[] = [];
  const whole = fields.map((f) => ({ label: f.id, required: false, ...f })) as FormField[];
  await draw(<ButtonForm title="Ideas" fields={whole} busy={false} error={null} onSubmit={(answers) => sent.push(answers)} />, "/");
  return {
    field: (id) => all("input")[whole.findIndex((f) => f.id === id)],
    send: async () => {
      await does(() => propsOf(one("[data-button-form]")).onSubmit({ preventDefault: () => {} }));
      return sent.at(-1)!;
    },
  };
}

describe.each([
  ["a public form", () => publicForm([question("name", "title"), question("a", "number"), question("b", "currency"), question("c", "percent"), question("d", "number"), question("e", "number")])],
  ["the form of a button", () => buttonForm([{ id: "name", type: "text" }, ...["a", "b", "c", "d", "e"].map((id) => ({ id, type: "number" as const }))])],
] as [string, () => Promise<Form>][])("%s", (_, open) => {
  it("sends the number that its visitor typed, and a text that is none as it is", async () => {
    const { field, send } = await open();
    await typed(field("name")!, "1.234,5");
    await typed(field("a")!, "1.234,5");
    await typed(field("b")!, "1.234 €");
    await typed(field("c")!, "abc");
    await typed(field("d")!, "");
    // What was typed stays on the page, e was never touched.
    expect(text(field("a")!)).toBe("1.234,5");
    expect(await send()).toEqual({ name: "1.234,5", a: 1234.5, b: 1234, c: "abc", d: "" });
    expect(text(field("a")!)).toBe("1.234,5");
  });

  it("reads them in the language of its visitor", async () => {
    for (const [locale, number] of [
      ["en", 1.234],
      ["fr", 1.234],
      ["it", 1234],
    ] as const) {
      speak(locale);
      const { field, send } = await open();
      await typed(field("a")!, "1.234");
      expect(await send(), locale).toEqual({ a: number });
      await teardown();
      setup();
    }
  });

  it("says under the field how it reads a text whose only mark groups, not in the field's name", async () => {
    const { field } = await open();
    expect(hint(field("name")!)).toBeUndefined();
    await typed(field("a")!, "1.234");
    expect(hint(field("a")!)).toBe("= 1234");
    expect(field("a")!.closest("label")!.textContent).toBe("a");
    expect(hint(field("b")!)).toBe("");
    await typed(field("a")!, "1.234,5");
    expect(hint(field("a")!)).toBe("");
  });

  it("types the decimal mark of the language with the decimal key of the number pad", async () => {
    const { field } = await open();
    await typed(field("a")!, "12");
    await pad(field("a")!, ".");
    expect(text(field("a")!)).toBe("12,");
    await typed(field("name")!, "12");
    await pad(field("name")!, ".");
    expect(text(field("name")!)).toBe("12.");
  });
});

describe("a question that depends on a number", () => {
  it("is asked by the number that was typed, however it was written", async () => {
    for (const [value, answer] of [
      ["1234,5", "1.234,5"],
      ["1234.5", "1234,50"],
      ["1.234", "1234"],
      ["1234", "1.234"],
    ] as const) {
      const { field, send } = await publicForm([question("a", "number"), question("b", "title", { propertyId: "a", op: "is", value })]);
      expect(field("b")).toBeUndefined();
      await typed(field("a")!, answer);
      expect(field("b"), `${value} ${answer}`).toBeDefined();
      await typed(field("b")!, "Plans");
      expect(Object.keys(await send())).toEqual(["a", "b"]);
      await typed(field("a")!, "1.234.567");
      expect(field("b")).toBeUndefined();
      await teardown();
      setup();
    }
  });
});

describe("the value of a condition on a question", () => {
  const column = (type: string) => ({ id: "cost", name: "Cost", type, config: {} }) as unknown as DatabaseProperty;
  /** The condition of a form's question, and what was stored of it, one after the other. */
  async function condition(value: string, type = "number") {
    const stored: string[] = [];
    function Condition() {
      const [now, setNow] = useState<FormCondition | null>({ propertyId: "cost", op: "is", value });
      return (
        <ConditionEditor
          condition={now}
          earlier={[column(type)]}
          onChange={(next) => {
            stored.push(next!.value);
            setNow(next);
          }}
        />
      );
    }
    await draw(<Condition />, "/");
    return { stored, field: one("input") };
  }

  it.each(["number", "currency", "percent"])("is stored as the number it was read as, once the field is left (%s)", async (type) => {
    const { stored, field } = await condition("", type);
    for (const step of ["1", "1.", "1.234"]) {
      await typed(field, step);
      // "Save" in the dialog can be pressed at once, and the field is not written anew.
      expect(stored.at(-1)).toBe(step);
      expect(text(field)).toBe(step);
    }
    await blur(field);
    expect(stored.at(-1)).toBe("1234");
    expect(text(field)).toBe("1234");
    await typed(field, "1.234,5");
    await blur(field);
    expect(stored.at(-1)).toBe("1234.5");
    // Shown as the language writes it.
    expect(text(field)).toBe("1234,5");
  });

  it("stays as it is when it is only looked at, or no number", async () => {
    const old = await condition("1.234,5");
    expect(text(old.field)).toBe("1.234,5");
    await blur(old.field);
    expect(old.stored).toEqual([]);
    expect(text(old.field)).toBe("1.234,5");
    await typed(old.field, "a few");
    await blur(old.field);
    expect(old.stored).toEqual(["a few"]);
    expect(text(old.field)).toBe("a few");
    await typed(old.field, "");
    await blur(old.field);
    expect(old.stored.at(-1)).toBe("");
  });

  it("takes the decimal key of the number pad too, and on a text column every text as it is typed", async () => {
    const number = await condition("12");
    await pad(number.field, ".");
    expect(text(number.field)).toBe("12,");
    await teardown();
    setup();
    const words = await condition("1.5", "title");
    expect(text(words.field)).toBe("1.5");
    await pad(words.field, ".");
    await typed(words.field, "1.234");
    await blur(words.field);
    expect(words.stored).toEqual(["1.5.", "1.234"]);
    expect(text(words.field)).toBe("1.234");
  });
});

describe("the number that a routine waits for", () => {
  /** The field beside "becomes", and what was kept of it, one after the other. */
  async function target(value: string | null, type = "number") {
    const kept: (string | null)[] = [];
    const prop = { id: "cost", name: "Cost", type, config: {} } as unknown as DatabaseProperty;
    function Target() {
      const [now, setNow] = useState(value);
      return (
        <TargetValue
          prop={prop}
          value={now}
          onChange={(next) => {
            kept.push(next);
            setNow(next);
          }}
          className=""
          choices={[]}
          people={[]}
        />
      );
    }
    await draw(<Target />, "/");
    return { kept, field: one("input") };
  }

  it.each(["number", "currency", "percent"])("is kept as the number at every key, and shown as the language writes it (%s)", async (type) => {
    const { kept, field } = await target(null, type);
    for (const step of ["1234", "1234,", "1234,5"]) {
      await typed(field, step);
      expect(text(field)).toBe(step);
    }
    expect(kept).toEqual(["1234", "1234", "1234.5"]);
    await blur(field);
    expect(text(field)).toBe("1234,5");
    await typed(field, "1.234");
    expect(hint(field)).toBe("= 1234");
    expect(kept.at(-1)).toBe("1234");
    await blur(field);
    expect(text(field)).toBe("1234");
    await typed(field, "");
    expect(kept.at(-1)).toBeNull();
  });

  it("shows one saved as text as the server reads it, and leaves it alone", async () => {
    for (const [saved, shown] of [["1234.5", "1234,5"], ["1234,5", "1234,5"], ["1.234", "1,234"], ["a few", "a few"]] as const) {
      const { kept, field } = await target(saved);
      expect(text(field)).toBe(shown);
      await blur(field);
      expect(kept).toEqual([]);
      await teardown();
      setup();
    }
  });

  it("takes the decimal key of the number pad, and on a text column every text as it is typed", async () => {
    const number = await target("12");
    await pad(number.field, ".");
    expect(text(number.field)).toBe("12,");
    await teardown();
    setup();
    const words = await target(null, "text");
    await typed(words.field, "1.234");
    expect(words.kept).toEqual(["1.234"]);
  });
});

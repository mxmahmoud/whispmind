import { describe, expect, it } from "vitest";
import { BUTTON_FORM_FIELDS_MAX, BUTTON_FORM_TITLE_MAX, BUTTON_STEPS_MAX, buttonConfigSchema, emptyButtonConfig, type ButtonConfig } from "@whispmind/shared";
import { readButtonConfig } from "../src/buttons/buttonConfig";

// What this version of the app can read of a button's settings, which a newer one may have written: what it can't is said before anybody
// saves over it.

const open = { type: "open", url: "https://example.org" } as const;
const ask = { id: "a", label: "Who", type: "text", required: false } as const;
const known: ButtonConfig = { label: "Add", color: "blue", steps: [open], form: { title: "New", fields: [ask] } };
const reading = (value: unknown) => readButtonConfig(value).reading;

describe("settings that this version knows", () => {
  it("are read as they are", () => {
    expect(readButtonConfig(known)).toEqual({ config: known, reading: "fine" });
    const files = { ...known, form: { title: "", fields: [{ ...ask, type: "file" }] } };
    expect(readButtonConfig(files)).toEqual({ config: files, reading: "fine" });
    for (const layout of ["line", "inline", "tile"]) expect(readButtonConfig({ ...known, layout })).toEqual({ config: { ...known, layout }, reading: "fine" });
  });

  it("are those of a new button when there are none yet", () => {
    for (const none of [null, undefined, {}]) expect(readButtonConfig(none)).toEqual({ config: emptyButtonConfig(), reading: "fine" });
  });

  it("lose nothing by what is filled in or trimmed", () => {
    expect(reading({ steps: [{ type: "create_page" }], form: { fields: [{ id: "a", label: " Who ", type: "text" }] } })).toBe("fine");
    // Columns are named by their ids, whatever these are.
    expect(reading({ steps: [{ type: "add_row", databaseId: "d", values: { anything: "x" } }] })).toBe("fine");
    expect(reading({ label: "Add", layout: undefined })).toBe("fine");
  });

  it("are stored again to the letter when no position was chosen", () => {
    // As a button of before is stored; the order of the settings counts here.
    const stored = JSON.stringify({ label: "Add", color: "default", steps: [open], form: null });
    expect(JSON.stringify(readButtonConfig(JSON.parse(stored)).config)).toBe(stored);
    expect(JSON.stringify(emptyButtonConfig())).not.toContain("layout");
  });
});

describe("settings that this version would drop", () => {
  it.each([
    ["at the top", { ...known, sound: "ping" }],
    ["at the top, without a value", { ...known, sound: null }],
    ["in a step", { ...known, steps: [open, { ...open, sound: "ping" }] }],
    ["in what a step holds", { ...known, steps: [{ type: "notify", to: [{ kind: "runner", loud: true }] }] }],
    ["in the form", { ...known, form: { ...known.form, intro: "Hello" } }],
    ["in a question", { ...known, form: { title: "", fields: [{ ...ask, help: "In full" }] } }],
    ["in where its choices come from", { ...known, form: { title: "", fields: [{ ...ask, type: "select", source: { databaseId: "d", propertyId: "p", viewId: "v" } }] } }],
  ])("are noticed %s, and the button goes on working", (_where, value) => {
    const { config, reading } = readButtonConfig(value);
    expect(reading).toBe("more");
    expect(config).toEqual(buttonConfigSchema.parse(value));
    expect(config.steps.length).toBeGreaterThan(0);
  });
});

describe("settings that this version can't read", () => {
  it.each([
    ["a step of an unknown kind", { ...known, steps: [open, { type: "hologram" }] }, { steps: [open] }],
    ["a question of an unknown kind", { ...known, form: { title: "New", fields: [ask, { ...ask, id: "b", type: "scent" }] } }, {}],
    ["only questions of an unknown kind", { ...known, form: { title: "New", fields: [{ ...ask, type: "scent" }] } }, { form: null }],
    ["an unknown color", { ...known, color: "gold" }, { color: "default" }],
    ["a step that was never finished", { ...known, steps: [{ type: "notify", to: [] }, open] }, {}],
    ["a step for routines only", { ...known, steps: [{ type: "ai", instructions: "Sum up" }, open] }, {}],
    ["steps that are no list", { ...known, steps: "open" }, { steps: [] }],
  ])("because of %s: the rest is there to go on with", (_why, value, left) => {
    expect(readButtonConfig(value)).toEqual({ config: { ...known, ...left }, reading: "unreadable" });
  });

  it("keep their position, and nothing else of an unknown one", () => {
    expect(readButtonConfig({ ...known, layout: "tile", steps: [{ type: "hologram" }] }).config).toMatchObject({ label: "Add", layout: "tile" });
    const { config, reading } = readButtonConfig({ ...known, layout: "circle" });
    expect([reading, config]).toEqual(["unreadable", known]);
    expect("layout" in config).toBe(false);
  });

  it("have a label only when it is a text, never longer than one can be", () => {
    for (const label of [5, null, { en: "Add" }, ["Add"]]) expect(readButtonConfig({ ...known, label })).toMatchObject({ config: { label: "" }, reading: "unreadable" });
    const { config, reading } = readButtonConfig({ ...known, label: "x".repeat(101) });
    expect([reading, config.label]).toEqual(["unreadable", "x".repeat(100)]);
  });

  it("are nothing to go on with when they are no settings at all", () => {
    for (const value of ["open", 7, true, []]) expect(readButtonConfig(value)).toEqual({ config: emptyButtonConfig(), reading: "unreadable" });
  });

  // A later version may allow more than this one.
  const steps = Array.from({ length: BUTTON_STEPS_MAX + 1 }, (_, i) => ({ ...open, url: `https://example.org/${i}` }));
  const fields = Array.from({ length: BUTTON_FORM_FIELDS_MAX + 1 }, (_, i) => ({ ...ask, id: `f${i}` }));
  const form = { title: "New", fields: [ask] };
  it.each([
    ["steps", { steps }, { steps: steps.slice(0, -1) }],
    ["steps, one of them of an unknown kind", { steps: [{ type: "hologram" }, ...steps] }, { steps: steps.slice(0, -1) }],
    ["questions", { form: { title: "New", fields } }, { form: { title: "New", fields: fields.slice(0, -1) } }],
    ["words in the title of the form", { form: { ...form, title: "x".repeat(BUTTON_FORM_TITLE_MAX + 1) } }, { form: { ...form, title: "x".repeat(BUTTON_FORM_TITLE_MAX) } }],
  ])("keep the first ones of more %s than there can be, and all the rest", (_what, more, left) => {
    const { config, reading } = readButtonConfig({ ...known, layout: "inline", ...more });
    expect([reading, config]).toEqual(["unreadable", { ...known, layout: "inline", ...left }]);
    // What is left is whole: it can be saved, and read again.
    expect(readButtonConfig(config)).toEqual({ config, reading: "fine" });
  });
});

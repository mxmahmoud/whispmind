import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_INSTRUCTION_VARIABLES, FORMULA_TEMPLATE, formulaReferences, parseFormula, t, type ButtonStep, type DatabaseProperty } from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The button that offers values at a field: which it lists, where the chosen one goes, and the keyboard. This page has no
// selection, so the fields are those that hold the text with its braces.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { fieldVariables, resultVariables, VariableFields, variableNames } from "../src/buttons/InsertVariable";
import { TemplateInput } from "../src/buttons/StepsEditor";
import { asOffers } from "../src/buttons/values";
import { Modal } from "../src/components/ui";

let doc: FakeDocument;
/** What listens for keys on the page (the list); the dialog listens on the window, which a key reaches after it. */
let onPage: ((e: Event) => void)[];
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
beforeEach(() => {
  doc = new FakeDocument();
  onPage = [];
  doc.addEventListener = ((type: string, listener: (e: Event) => void) => void (type === "keydown" && onPage.push(listener))) as never;
  doc.removeEventListener = ((_: string, listener: (e: Event) => void) => void (onPage = onPage.filter((l) => l !== listener))) as never;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: true }) }));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => setTimeout(fn, 0));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}
const escape = () =>
  does(() => {
    const e = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" });
    for (const listener of [...onPage]) listener(e);
    window.dispatchEvent(e);
  });

async function draw(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  root = createRoot(box as unknown as Element);
  await does(() => root!.render(node));
  const field = (label: string) => doc.body.all().find((n) => (n.nodeName === "INPUT" || n.nodeName === "TEXTAREA") && n.getAttribute("aria-label") === label)!;
  const buttons = () => doc.body.querySelectorAll("[data-insert-variable]");
  return {
    field,
    buttons,
    focus: (label: string) => does(() => (field(label).focus(), propsOf(field(label)).onFocus())),
    open: () => does(() => press(buttons()[0])),
    listed: () => doc.body.querySelectorAll("[data-variable]").map((n) => n.textContent),
    named: () => doc.body.querySelectorAll("[data-variable]").map((n) => n.getAttribute("data-variable")),
    list: () => doc.body.querySelectorAll("[data-variable-list]"),
    choose: (name: string) => does(() => press(doc.body.querySelectorAll(`[data-variable='${name}']`)[0])),
  };
}

const NAMES = ["today", "now", "page.title"];

function Fields({ formula }: { formula?: boolean }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("Hello world");
  return (
    <VariableFields names={NAMES} formula={formula}>
      <TemplateInput label="Title" value={title} onChange={setTitle} extra={["result"]} />
      <TemplateInput label="Instructions" multiline value={body} onChange={setBody} only={AI_INSTRUCTION_VARIABLES} />
    </VariableFields>
  );
}

function Controlled() {
  const [title, setTitle] = useState("");
  return <TemplateInput label="Title" value={title} onChange={setTitle} />;
}

describe("the values a field can take", () => {
  const variableNamesOf = (about: Parameters<typeof variableNames>[0]) =>
    variableNames(about)
      .filter((o) => !o.hidden)
      .map((o) => o.name);
  const ask: ButtonStep = {
    type: "ai",
    instructions: "Sum up.",
    sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] },
    depth: "quick",
    output: { kind: "text" },
  };

  it("are those of the steps, the row and the conditions, the AI step's first", () => {
    const names = variableNamesOf({ steps: [ask], hasRow: false, extra: ["weather.max"] });
    expect(names.slice(0, 2)).toEqual(["ai.text", "ai.sources"]);
    expect(names).toContain("today");
    expect(names).not.toContain("row.title");
    expect(names.at(-1)).toBe("weather.max");
    // What a step made is named where one makes something.
    expect(names).not.toContain("created.url");
    expect(variableNamesOf({ steps: [ask, { type: "add_row", databaseId: "d", values: {}, open: false }], hasRow: false })).toContain("created.url");
  });

  it("hold the columns of the row where there is one, and the fields of a form", () => {
    const names = variableNamesOf({
      steps: [],
      hasRow: true,
      properties: [
        { id: "p", name: "Due", type: "date", config: {}, position: 0 },
        { id: "b", name: "Press", type: "button", config: {}, position: 1 },
      ],
      formLabels: ["Note"],
    });
    expect(names).toEqual(expect.arrayContaining(["row.title", "row.Due", "form.Note"]));
    expect(names).not.toContain("row.Press");
  });

  const column = (name: string, type: DatabaseProperty["type"]): DatabaseProperty => ({ id: name, name, type, config: {}, position: 0 });

  it("work a formula or rollup column out, as its cell holds nothing to insert", () => {
    const properties = [column("Due", "date"), column("Total", "formula"), column("Hours", "rollup"), column('Say "hi" \\ bye', "formula")];
    const names = variableNamesOf({ steps: [], hasRow: true, properties });
    expect(names).toEqual(expect.arrayContaining(["row.Due", '= prop("Total")', '= prop("Hours")']));
    expect(names).not.toContain("row.Total");
    expect(names).not.toContain("row.Hours");
    // What is inserted names the column to the formula reader, whatever its quotes.
    const [quoted] = names.filter((name) => name.includes("Say"));
    const [, expression] = [...`{{${quoted}}}`.matchAll(FORMULA_TEMPLATE)][0]!;
    expect(formulaReferences(parseFormula(expression!))).toEqual(['Say "hi" \\ bye']);
  });

  it("leave out a computed column that can't be named in a formula, and all of them for a removed row", () => {
    const properties = [column("Due", "date"), column("Total", "formula"), column("a}b", "formula")];
    expect(variableNamesOf({ steps: [], hasRow: true, properties }).filter((name) => name.includes("}"))).toEqual([]);
    const removed = variableNamesOf({ steps: [], hasRow: true, removed: true, properties });
    expect(removed).toContain("row.Due");
    expect(removed.filter((name) => name.includes("Total"))).toEqual([]);
  });

  it("are limited by a field that names its own, which gets no others", () => {
    const taken = (...more: [only?: readonly string[] | null, extra?: readonly string[]]) => fieldVariables(asOffers([...NAMES, "me", "row.id"]), ...more).map((o) => o.name);
    expect(taken(AI_INSTRUCTION_VARIABLES)).toEqual(["today", "now"]);
    expect(taken(null, ["result"])).toEqual(["result", ...NAMES]);
    // What fits one kind of column only is offered there, and nowhere else.
    expect(taken(null, ["me"])).toEqual(["me", ...NAMES]);
    expect(taken()).toEqual(NAMES);
  });

  it("include {{result}} only for a step after one that writes", () => {
    const tell: ButtonStep = { type: "notify", to: [{ kind: "runner" }], title: "" };
    const write: ButtonStep = { type: "add_row", databaseId: "db1", values: {}, open: false };
    const rows: ButtonStep = { ...ask, output: { kind: "rows", databaseId: "db1", max: 3, values: {} } };
    expect(resultVariables([write, tell], 1)).toEqual(["result"]);
    expect(resultVariables([rows, tell], 1)).toEqual(["result"]);
    // The AI step's text writes nothing by itself, and a step is not told of those after it.
    expect(resultVariables([ask, tell], 1)).toBeUndefined();
    expect(resultVariables([tell, write], 0)).toBeUndefined();
    expect(resultVariables([{ type: "webhook", url: "https://example.org" }, tell], 1)).toBeUndefined();
  });
});

describe("the button that inserts a value", () => {
  it("is at the field in focus only", async () => {
    const page = await draw(<Fields />);
    expect(page.buttons()).toHaveLength(0);
    await page.focus("Title");
    expect(page.buttons()).toHaveLength(1);
    expect(page.buttons()[0]!.textContent.trim()).toBe(t("routine.variable.insert"));
    await page.focus("Instructions");
    expect(page.buttons()).toHaveLength(1);
  });

  it("lists what the field takes, and the formula where the field takes any", async () => {
    const page = await draw(<Fields formula />);
    await page.focus("Title");
    await page.open();
    // By their names, in groups, each with what would be written where that can be said.
    expect(page.named()).toEqual(["result", "today", "now", "page.title"]);
    const day = new Date().toLocaleDateString("sv");
    expect(page.listed()[0]).toBe(`${t("value.result")}${t("routine.result.rows", { count: 3, place: t("value.examplePlace") })}`);
    expect(page.listed()[1]).toBe(`${t("value.today")}${day}`);
    expect(page.listed()[3]).toBe(t("value.pageTitle"));
    expect(page.list()[0]!.textContent).toContain(t("value.found", { count: 5 }));
    expect(doc.body.querySelectorAll("[data-formula-variable]")).toHaveLength(1);
    await page.focus("Instructions");
    await page.open();
    expect(page.named()).toEqual(["today", "now"]);
    expect(doc.body.querySelectorAll("[data-formula-variable]")).toHaveLength(0);
  });

  it("inserts where the cursor is", async () => {
    const page = await draw(<Fields />);
    await page.focus("Instructions");
    Object.assign(page.field("Instructions"), { selectionStart: 6, selectionEnd: 6 });
    await page.open();
    await page.choose("today");
    expect(propsOf(page.field("Instructions")).value).toBe("Hello {{today}}world");
    expect(page.list()).toHaveLength(0);
  });

  it("inserts a computed column as a formula", async () => {
    const page = await draw(
      <VariableFields names={variableNames({ steps: [], hasRow: true, properties: [{ id: "t", name: "Total", type: "formula", config: {}, position: 0 }] })}>
        <Controlled />
      </VariableFields>,
    );
    await page.focus("Title");
    await page.open();
    await page.choose('= prop("Total")');
    expect(propsOf(page.field("Title")).value).toBe('{{= prop("Total")}}');
  });

  it("is searched and used by the keyboard, which goes back to the field", async () => {
    const page = await draw(<Fields formula />);
    await page.focus("Title");
    const button = page.buttons()[0]!;
    // A plain button after the field, in the order Tab takes them.
    expect(button.nodeName).toBe("BUTTON");
    expect(propsOf(button).tabIndex).toBeUndefined();
    await page.open();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const search = doc.body.querySelectorAll("[data-value-search]")[0]!;
    expect(doc.activeElement).toBe(search);
    const taken = () => doc.body.querySelectorAll("[role='option']").find((n) => n.getAttribute("id") === search.getAttribute("aria-activedescendant"))!;
    const press = (key: string) => does(() => propsOf(search).onKeyDown({ key, nativeEvent: { isComposing: false }, preventDefault: () => {} }));
    expect(taken().getAttribute("data-variable")).toBe("result");
    await press("ArrowUp");
    expect(taken().hasAttribute("data-formula-variable")).toBe(true);
    await press("Home");
    await press("ArrowDown");
    expect(taken().getAttribute("data-variable")).toBe("today");
    expect(taken().getAttribute("aria-selected")).toBe("true");
    await does(() => propsOf(search).onChange({ target: { value: t("value.now").slice(0, 3) } }));
    expect(taken().getAttribute("data-variable")).toBe("now");
    await press("Enter");
    expect(propsOf(page.field("Title")).value).toBe("{{now}}");
    expect(page.list()).toHaveLength(0);
    expect(doc.activeElement).toBe(page.field("Title"));
    // Escape closes the list, and gives the keyboard back too.
    await page.open();
    await escape();
    expect(page.list()).toHaveLength(0);
    expect(doc.activeElement).toBe(page.field("Title"));
  });

  it("leaves the cursor in the field to a mouse and a finger, and a phone its keyboard", async () => {
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: false }) }));
    const page = await draw(<Fields />);
    await page.focus("Title");
    const prevented = vi.fn();
    await does(() => propsOf(page.buttons()[0]).onMouseDown({ preventDefault: prevented }));
    await page.open();
    expect(doc.activeElement).toBe(page.field("Title"));
    await does(() => propsOf(doc.body.querySelectorAll("[data-variable='now']")[0]).onMouseDown({ preventDefault: prevented }));
    expect(prevented).toHaveBeenCalledTimes(2);
    // The search is one press away.
    expect(doc.body.querySelectorAll("[data-value-search]")).toHaveLength(0);
    await does(() => press(doc.body.querySelectorAll("[data-value-search-open]")[0]));
    expect(doc.activeElement).toBe(doc.body.querySelectorAll("[data-value-search]")[0]);
  });

  it("puts a calculation together from lists, and one written by hand", async () => {
    const properties: DatabaseProperty[] = [
      { id: "d", name: "Due", type: "date", config: {}, position: 0 },
      { id: "n", name: "Amount", type: "number", config: {}, position: 1 },
    ];
    const page = await draw(
      <VariableFields names={variableNames({ steps: [], hasRow: true, properties })} formula>
        <Controlled />
      </VariableFields>,
    );
    const helper = () => doc.body.querySelectorAll("[data-calculation]")[0]!;
    const calculate = async () => {
      await page.focus("Title");
      await page.open();
      await does(() => press(doc.body.querySelectorAll("[data-formula-variable]")[0]));
    };
    await calculate();
    const [from, sign, unit] = helper().querySelectorAll("select");
    expect(from!.querySelectorAll("option").map((o) => o.textContent)).toEqual([t("value.today"), "Due"]);
    await does(() => propsOf(from).onChange({ target: { value: "column:Due" } }));
    await does(() => propsOf(sign).onChange({ target: { value: "minus" } }));
    await does(() => propsOf(unit).onChange({ target: { value: "months" } }));
    await does(() => press(helper().querySelectorAll("[data-calculation-insert]")[0]));
    const made = '{{= dateSubtract(prop("Due"), 1, "months")}}';
    expect(propsOf(page.field("Title")).value).toBe(made);
    expect(page.list()).toHaveLength(0);

    await calculate();
    await does(() => press(helper().querySelectorAll("[data-calculation-write]")[0]));
    const area = () => helper().querySelectorAll("textarea")[0]!;
    const insert = () => helper().querySelectorAll("[data-calculation-insert]")[0]!;
    expect(area().getAttribute("placeholder")).toBe('prop("Amount") * 1.2');
    await does(() => propsOf(area()).onChange({ target: { value: 'prop("Sum") * 2' } }));
    expect(propsOf(insert()).disabled).toBe(true);
    expect(helper().textContent).toContain(t("formula.error.unknownColumn", { name: "Sum" }));
    await does(() => propsOf(area()).onChange({ target: { value: 'concat("}", "")' } }));
    expect(propsOf(insert()).disabled).toBe(true);
    await does(() => propsOf(area()).onChange({ target: { value: 'prop("Amount")\n * 2' } }));
    Object.assign(page.field("Title"), { selectionStart: made.length, selectionEnd: made.length });
    await does(() => press(insert()));
    expect(propsOf(page.field("Title")).value).toBe(`${made}{{= prop("Amount") * 2}}`);
  });

  it("refuses a value that would make the text too long, and says so", async () => {
    function Short() {
      const [text, setText] = useState("1234567890");
      return (
        <VariableFields names={NAMES}>
          <TemplateInput label="Title" value={text} onChange={setText} max={15} />
        </VariableFields>
      );
    }
    const page = await draw(<Short />);
    const full = () => doc.body.querySelectorAll("[data-value-full]");
    await page.focus("Title");
    await page.open();
    await page.choose("today");
    expect(propsOf(page.field("Title")).value).toBe("1234567890");
    expect(full()[0]!.textContent).toBe(t("value.full", { count: 15 }));
    await does(() => propsOf(page.field("Title")).onChange({ target: { value: "12345" } }));
    expect(full()).toHaveLength(0);
    await page.open();
    await page.choose("today");
    expect(propsOf(page.field("Title")).value).toBe("12345{{today}}");
  });

  it("is closed by Escape without closing the dialog around it", async () => {
    const onClose = vi.fn();
    const page = await draw(
      <Modal title="Steps" onClose={onClose}>
        <Fields />
      </Modal>,
    );
    await page.focus("Title");
    await page.open();
    expect(page.list()).toHaveLength(1);
    await escape();
    expect(page.list()).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    // With the list gone, the key is the dialog's again.
    await escape();
    await settled();
    expect(onClose).toHaveBeenCalled();
  });

  it("stays where it is while a control without values takes the focus, so that the click there lands", async () => {
    const page = await draw(
      <VariableFields names={NAMES}>
        <TemplateInput label="Title" value="" onChange={() => {}} />
        <input type="checkbox" aria-label="Quietly" />
      </VariableFields>,
    );
    await page.focus("Title");
    await page.open();
    const button = page.buttons()[0];
    await does(() => page.field("Quietly").focus());
    expect(page.buttons()[0]).toBe(button);
    expect(page.list()).toHaveLength(1);
  });

  it("is not drawn around fields that take nothing", async () => {
    const page = await draw(
      <VariableFields names={[]}>
        <TemplateInput label="Title" value="" onChange={() => {}} only={["today"]} />
      </VariableFields>,
    );
    await page.focus("Title");
    expect(page.buttons()).toHaveLength(0);
  });
});

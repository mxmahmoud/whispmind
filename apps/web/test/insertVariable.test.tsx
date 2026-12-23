import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_INSTRUCTION_VARIABLES, FORMULA_TEMPLATE, formulaReferences, parseFormula, t, type ButtonStep, type DatabaseProperty } from "@whispmind/shared";
import { FakeDocument, press, propsOf } from "./fakeDom";

// The button that offers variables at a field: which it lists, where the chosen one goes, and the keyboard.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { fieldVariables, formulaExample, resultVariables, TemplateFree, VariableFields, variableNames } from "../src/buttons/InsertVariable";
import { TemplateInput } from "../src/buttons/StepsEditor";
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

const settled = () => act(async () => void (await new Promise((done) => setTimeout(done, 5))));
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
    list: () => doc.body.querySelectorAll("[data-variable-list]"),
    choose: (name: string) => does(() => press(doc.body.querySelectorAll(`[data-variable='${name}']`)[0])),
  };
}

const NAMES = ["today", "now", "page.title"];

function Fields({ formula }: { formula?: string }) {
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

describe("the names a field can take", () => {
  const ask: ButtonStep = {
    type: "ai",
    instructions: "Sum up.",
    sources: { row: false, rowUrl: null, viewId: null, workspace: false, web: false, domains: [] },
    depth: "quick",
    output: { kind: "text" },
  };

  it("are those of the steps, the row and the conditions, the AI step's first", () => {
    const names = variableNames({ steps: [ask], hasRow: false, extra: ["weather.max"] });
    expect(names.slice(0, 2)).toEqual(["ai.text", "ai.sources"]);
    expect(names).toContain("today");
    expect(names).not.toContain("row.title");
    expect(names.at(-1)).toBe("weather.max");
  });

  it("hold the columns of the row where there is one, and the fields of a form", () => {
    const names = variableNames({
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
    expect(formulaExample(true)).toContain('prop("")');
    expect(formulaExample(false)).toContain("today()");
  });

  const column = (name: string, type: DatabaseProperty["type"]): DatabaseProperty => ({ id: name, name, type, config: {}, position: 0 });

  it("work a formula or rollup column out, as its cell holds nothing to insert", () => {
    const properties = [column("Due", "date"), column("Total", "formula"), column("Hours", "rollup"), column('Say "hi" \\ bye', "formula")];
    const names = variableNames({ steps: [], hasRow: true, properties });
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
    expect(variableNames({ steps: [], hasRow: true, properties }).filter((name) => name.includes("}"))).toEqual([]);
    const removed = variableNames({ steps: [], hasRow: true, removed: true, properties });
    expect(removed).toContain("row.Due");
    expect(removed.filter((name) => name.includes("Total"))).toEqual([]);
  });

  it("are limited by a field that names its own, which gets no others", () => {
    expect(fieldVariables(NAMES, AI_INSTRUCTION_VARIABLES)).toEqual(["today", "now"]);
    expect(fieldVariables(NAMES, null, ["result"])).toEqual(["result", ...NAMES]);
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

describe("the Insert variable button", () => {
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
    const page = await draw(<Fields formula="{{= today()}}" />);
    await page.focus("Title");
    await page.open();
    expect(page.listed()).toEqual(["result", "today", "now", "page.title"]);
    expect(doc.body.querySelectorAll("[data-formula-variable]")).toHaveLength(1);
    await page.focus("Instructions");
    await page.open();
    expect(page.listed()).toEqual(["today", "now"]);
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

  it("is reached and used by the keyboard, and leaves the cursor in the field to a mouse", async () => {
    const page = await draw(<Fields />);
    await page.focus("Title");
    const button = page.buttons()[0]!;
    // Plain buttons after the field, in the order Tab takes them.
    expect(button.nodeName).toBe("BUTTON");
    expect(propsOf(button).tabIndex).toBeUndefined();
    const prevented = vi.fn();
    await does(() => propsOf(button).onMouseDown({ preventDefault: prevented }));
    await page.open();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const entry = doc.body.querySelectorAll("[data-variable='now']")[0]!;
    await does(() => propsOf(entry).onMouseDown({ preventDefault: prevented }));
    expect(prevented).toHaveBeenCalledTimes(2);
    // With the keyboard in the list, Escape gives it back to the button.
    await does(() => entry.focus());
    await escape();
    expect(page.list()).toHaveLength(0);
    expect(doc.activeElement).toBe(button);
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

  it("stays where it is while a control without variables takes the focus, so that the click there lands", async () => {
    const page = await draw(
      <VariableFields names={NAMES}>
        <TemplateInput label="Title" value="" onChange={() => {}} />
        <TemplateFree>
          <input type="checkbox" aria-label="Quietly" />
        </TemplateFree>
      </VariableFields>,
    );
    await page.focus("Title");
    await page.open();
    const button = page.buttons()[0];
    const around = page.field("Quietly").parentNode!;
    await does(() => propsOf(around).onFocus());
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

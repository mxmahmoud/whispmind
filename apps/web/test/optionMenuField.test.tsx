import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OPTION_NAME_MAX, t, type DatabaseProperty, type PropertyType, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";

// The option menu of a cell: where the focus goes after a click in it, how long a name can be, and what can be seen of
// the option the arrow keys are on, of a tick and of the option already chosen.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});

import { OptionPicker } from "../src/database/OptionPicker";
import { notePress } from "../src/lib/mobile";

const option = (id: string, name: string, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });
const TAGS = [option("a", "Garden"), option("b", "House"), option("c", "Travel")];

let doc: FakeDocument;
let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
let changes: string[][] = [];

beforeEach(() => {
  doc = new FakeDocument();
  changes = [];
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800 }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

type Hand = "mouse" | "touch" | "key";
const noted = (hand: Hand) => notePress(hand === "key" ? { type: "keydown" } : { type: "pointerdown", pointerType: hand });

/** The menu in the panel of its cell, which takes the focus when the field does not. */
function Menu({ type, options, start, create }: { type: PropertyType; options: SelectOption[]; start: string[]; create?: (name: string) => Promise<SelectOption> }) {
  const [selected, setSelected] = useState(start);
  const [list, setList] = useState(options);
  return (
    <div className="nt-pop" tabIndex={-1}>
      <OptionPicker
        prop={{ id: "p1", name: "Column", type, config: { options: list } } as unknown as DatabaseProperty}
        selected={selected}
        multi={type === "multi_select"}
        onChange={(ids) => {
          changes.push(ids);
          setSelected(ids);
        }}
        onCreate={async (name) => {
          const o = await (create ?? (async () => option("new", name)))(name);
          setList((l) => [...l, o]);
          return o;
        }}
      />
    </div>
  );
}
async function open(hand: Hand, type: PropertyType = "multi_select", { options = TAGS, start = [] as string[], create = undefined as undefined | ((name: string) => Promise<SelectOption>) } = {}) {
  noted(hand);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () => root!.render(<Menu type={type} options={options} start={start} create={create} />));
}

const field = () => doc.body.querySelector("input")!;
const panel = () => doc.body.querySelector(".nt-pop")!;
const rows = () => doc.body.querySelectorAll("[role='option']");
const rowOf = (name: string) => rows().find((r) => r.textContent.trim() === name)!;
const createRow = (name: string) => rowOf(t("option.create", { name }));
const classes = (node: FakeNode) => (node.getAttribute("class") ?? "").split(" ");
const type = (text: string) => act(async () => void propsOf(field()).onChange({ target: { value: text } }));
const key = (name: string) => act(async () => void propsOf(field()).onKeyDown({ key: name, repeat: false, nativeEvent: { isComposing: false, keyCode: 0 }, preventDefault: () => {} }));
/** A press and a click on a row, as a browser does them: unless the press is prevented, the focus goes to the button. */
const click = (row: FakeNode, hand: "mouse" | "touch") =>
  act(async () => {
    noted(hand);
    let kept = false;
    propsOf(row).onMouseDown?.({ target: row, currentTarget: row, preventDefault: () => (kept = true) });
    if (!kept) row.focus();
    propsOf(row).onClick({ target: row, currentTarget: row, detail: 1, preventDefault: () => {} });
  });
/** Space or Enter on a row that was reached with Tab. */
const pressRow = (row: FakeNode) =>
  act(async () => {
    noted("key");
    row.focus();
    propsOf(row).onClick({ target: row, currentTarget: row, detail: 0, preventDefault: () => {} });
  });

describe("typing after a click in a menu that stays open", () => {
  it.each(["mouse", "key"] as const)("goes on in the field after a click on an option (opened with the %s)", async (hand) => {
    for (const kind of ["multi_select", "select"] as const) {
      changes = [];
      await open(hand, kind);
      expect(doc.activeElement).toBe(field());
      await click(rowOf("House"), "mouse");
      expect(changes).toEqual([["b"]]);
      expect(doc.activeElement).toBe(field());
      await act(async () => root?.unmount());
    }
  });

  it("goes on in the field after a click on Create", async () => {
    await open("mouse");
    await type("Boat");
    await click(createRow("Boat"), "mouse");
    expect(changes).toEqual([["new"]]);
    expect(createRow("Boat")).toBeUndefined();
    expect(doc.activeElement).toBe(field());
    expect(propsOf(field()).value).toBe("");
  });

  it("goes on in the field also when the focus was elsewhere in the menu before the click", async () => {
    await open("mouse");
    // As after an option was dragged by its grip.
    panel().focus();
    await click(rowOf("House"), "mouse");
    expect(doc.activeElement).toBe(field());
    await type("Boat");
    panel().focus();
    await click(createRow("Boat"), "mouse");
    expect(doc.activeElement).toBe(field());
  });

  it("goes on in the field, with its text, when the new option is refused", async () => {
    let refuse!: (err: Error) => void;
    await open("mouse", "multi_select", { create: () => new Promise((_, reject) => (refuse = reject)) });
    await type("Boat");
    // With Enter: a click leaves the refusal to whoever saves.
    await key("Enter");
    await act(async () => refuse(new Error("locked")));
    expect(doc.activeElement).toBe(field());
    expect(propsOf(field()).value).toBe("Boat");
  });

  it("does not bring up the keyboard of a phone: a tap leaves the field alone", async () => {
    await open("touch");
    expect(doc.activeElement).toBe(panel());
    await click(rowOf("House"), "touch");
    await click(rowOf("Travel"), "touch");
    expect(changes).toEqual([["b"], ["b", "c"]]);
    expect(doc.activeElement).not.toBe(field());
  });

  it("goes on with the keyboard of a phone when it is up already", async () => {
    await open("touch");
    // The field was tapped, and typed into.
    field().focus();
    await type("Boat");
    await click(createRow("Boat"), "touch");
    expect(doc.activeElement).toBe(field());
    await click(rowOf("House"), "touch");
    expect(doc.activeElement).toBe(field());
  });

  it("stays on an option reached with Tab, to go on to the next one from there", async () => {
    await open("key");
    await pressRow(rowOf("House"));
    expect(changes).toEqual([["b"]]);
    expect(doc.activeElement).toBe(rowOf("House"));
  });

  it("goes on in the field after Create was reached with Tab, as that row is gone then", async () => {
    await open("key");
    await type("Boat");
    await pressRow(createRow("Boat"));
    expect(changes).toEqual([["new"]]);
    expect(doc.activeElement).toBe(field());
  });
});

describe("the name of a new option", () => {
  it("can't be typed longer than an option's name may be", async () => {
    await open("mouse");
    expect(propsOf(field()).maxLength).toBe(OPTION_NAME_MAX);
    await type("x".repeat(OPTION_NAME_MAX));
    await key("Enter");
    expect(changes).toEqual([["new"]]);
  });
});

describe("what can be seen in the menu", () => {
  it("marks the option the arrow keys are on with more than the grey of the mouse, in the light and the dark theme", async () => {
    await open("key", "select");
    await key("ArrowDown");
    const [on, off] = [rowOf("Garden"), rowOf("House")];
    const only = (from: FakeNode, other: FakeNode) => classes(from).filter((c) => !classes(other).includes(c));
    expect(only(on, off)).toEqual(expect.arrayContaining(["ring-1", "ring-inset", "ring-neutral-500", "dark:ring-neutral-400"]));
    // The mouse alone brings the grey, never the line around the row.
    expect(classes(off).filter((c) => c.startsWith("hover:") || c.startsWith("dark:hover:"))).toEqual(["hover:bg-neutral-100", "dark:hover:bg-neutral-800"]);
  });

  it.each(["multi_select", "status"] as const)("keeps the width of the tick beside a long name (%s)", async (kind) => {
    const long = option("l", "A very long name ".repeat(6).trim(), "todo");
    await open("mouse", kind, { options: [long], start: ["l"] });
    const [name, tick] = rowOf(long.name).children;
    expect(tick!.nodeName).toBe("svg");
    expect(classes(tick!)).toContain("shrink-0");
    // What gives way is the name, which is cut.
    expect(classes(name!)).toContain("min-w-0");
    expect(rowOf(long.name).textContent).toBe(long.name);
  });
});

describe("the option already chosen, as a long menu opens", () => {
  const MANY = Array.from({ length: 200 }, (_, i) => option(`o${i}`, `Option ${i + 1}`, i < 120 ? "todo" : "done"));
  const ROW = 28;
  const LIST = 256;
  let glides: unknown[] = [];

  beforeEach(() => {
    glides = [];
    // The rows stand one under the other, below the field; the list shows nine of them.
    const measure = (name: string, get: (this: FakeNode) => unknown) => Object.defineProperty(FakeNode.prototype, name, { configurable: true, get });
    const isList = (n: FakeNode) => n.getAttribute("role") === "listbox";
    measure("parentElement", function () {
      return this.parentNode;
    });
    measure("offsetTop", function () {
      const at = rows().findIndex((r) => r.parentNode === this);
      return at < 0 ? 40 : 40 + at * ROW;
    });
    measure("offsetHeight", function () {
      return isList(this) ? LIST : ROW;
    });
    measure("clientHeight", function () {
      return isList(this) ? LIST : ROW;
    });
    Object.assign(FakeNode.prototype, { scrollIntoView: (how: unknown) => void glides.push(how) });
  });
  afterEach(() => {
    for (const name of ["parentElement", "offsetTop", "offsetHeight", "clientHeight", "scrollIntoView"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[name];
  });
  const list = () => doc.body.querySelector("[role='listbox']")!;
  const inSight = (name: string) => {
    const top = rows().indexOf(rowOf(name)) * ROW - list().scrollTop;
    return top >= 0 && top + ROW <= LIST;
  };

  it.each(["select", "status"] as const)("is in sight, and only the list has moved (%s)", async (kind) => {
    await open("mouse", kind, { options: MANY, start: ["o150"] });
    expect(inSight("Option 151")).toBe(true);
    // Nothing that would move the page behind the menu, or glide.
    expect(glides).toEqual([]);
    // The list stays where the person moves it to.
    list().scrollTop = 0;
    await click(rowOf("Option 2"), "mouse");
    expect(list().scrollTop).toBe(0);
  });

  it("leaves the list at its start when it is in sight there, or when there is none", async () => {
    for (const start of [["o3"], []]) {
      await open("mouse", "select", { options: MANY, start });
      expect(list().scrollTop).toBe(0);
      await act(async () => root?.unmount());
    }
  });

  it("comes first in a multi-select, so that its list stays at the start", async () => {
    await open("mouse", "multi_select", { options: MANY, start: ["o150", "o3"] });
    expect(list().scrollTop).toBe(0);
    expect(rows()[1]!.textContent).toBe("Option 151");
  });
});

describe("typing while a new option is being made", () => {
  const LISTED = [option("a", "Garden"), option("b", "House"), option("c", "Household")];
  const PRESSED = { "a click on Create": () => click(createRow("Boat"), "mouse"), Enter: () => key("Enter") };
  const kinds = ["multi_select", "select"] as const;
  const ways = kinds.flatMap((kind) => (Object.keys(PRESSED) as (keyof typeof PRESSED)[]).map((how) => [how, kind] as const));
  /** Asks for the option "Boat". The server's answer comes when it is told to. */
  const ask = async (how: keyof typeof PRESSED, kind: PropertyType = "multi_select") => {
    let made!: (o: SelectOption) => void;
    let refused!: (err: Error) => void;
    await open("mouse", kind, { options: LISTED, create: () => new Promise((resolve, reject) => ((made = resolve), (refused = reject))) });
    await type("Boat");
    await PRESSED[how]();
    expect(changes).toEqual([]);
    return { made: () => act(async () => made(option("new", "Boat"))), refused: () => act(async () => refused(new Error("locked"))) };
  };
  const text = () => propsOf(field()).value as string;
  const highlighted = () => rows().find((r) => r.getAttribute("id") === field().getAttribute("aria-activedescendant"))?.textContent;

  it.each(ways)("keeps what was typed after the name, with its highlight (%s, %s)", async (how, kind) => {
    const answer = await ask(how, kind);
    await type("BoatH");
    await type("BoatHo");
    await answer.made();
    expect(changes).toEqual([["new"]]);
    expect(text()).toBe("Ho");
    expect(highlighted()).toBe("House");
    // The next Enter takes what is highlighted.
    await key("Enter");
    expect(changes.at(-1)).toEqual(kind === "select" ? ["b"] : ["new", "b"]);
    await act(async () => root?.unmount());
  });

  it.each(ways)("empties the field when nothing was typed (%s, %s)", async (how, kind) => {
    const answer = await ask(how, kind);
    expect(text()).toBe("Boat");
    await answer.made();
    expect(text()).toBe("");
    expect(highlighted()).toBeUndefined();
    expect(rows().map((r) => r.textContent)).toEqual(["Garden", "House", "Household", "Boat"]);
  });

  it("leaves a text that is no longer the name with something after it", async () => {
    const answer = await ask("Enter");
    await type("Hou");
    await answer.made();
    expect(changes).toEqual([["new"]]);
    expect(text()).toBe("Hou");
    expect(highlighted()).toBe("House");
  });

  it.each(["Boat", "BoatHo", "Hou"])("leaves the field as it is when the option is refused (%s)", async (typed) => {
    // With Enter: a click leaves the refusal to whoever saves.
    const answer = await ask("Enter");
    if (typed !== "Boat") await type(typed);
    const before = highlighted();
    await answer.refused();
    expect(text()).toBe(typed);
    expect(highlighted()).toBe(before);
    expect(changes).toEqual([]);
  });

  it.each(["a click on Create", "Enter"] as const)("keeps what is ticked, or no longer is, until the option is there (%s)", async (how) => {
    let made!: (o: SelectOption) => void;
    await open("mouse", "multi_select", { options: LISTED, start: ["c"], create: () => new Promise((resolve) => (made = resolve)) });
    await type("Boat");
    await PRESSED[how]();
    await type("");
    await click(rowOf("House"), "mouse");
    await click(rowOf("Household"), "mouse");
    expect(changes).toEqual([["c", "b"], ["b"]]);
    await act(async () => made(option("new", "Boat")));
    expect(changes.at(-1)).toEqual(["b", "new"]);
    expect(rows().filter((r) => r.getAttribute("aria-selected") === "true").map((r) => r.textContent)).toEqual(["House", "Boat"]);
  });

  it("keeps both of two options that were asked for before the first one was there", async () => {
    const answers: (() => void)[] = [];
    await open("mouse", "multi_select", { options: LISTED, create: (name) => new Promise((resolve) => answers.push(() => resolve(option(name, name)))) });
    for (const name of ["Boat", "Shed"]) {
      await type(name);
      await click(createRow(name), "mouse");
    }
    for (const answer of answers) await act(async () => answer());
    expect(changes).toEqual([["Boat"], ["Boat", "Shed"]]);
  });
});

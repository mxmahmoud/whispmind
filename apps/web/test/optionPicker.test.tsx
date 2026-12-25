import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseProperty, type PropertyType, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// The option menu of a cell, drawn on its own: what its keys, its clicks and its drags change.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});

import { OptionPicker } from "../src/database/OptionPicker";

const option = (id: string, name: string, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });
const TAGS = [option("a", "Garden"), option("b", "House"), option("c", "Household"), option("d", "Travel")];
const STAGES = [option("new", "New", "todo"), option("later", "Later", "todo"), option("doing", "Under way", "in_progress"), option("done", "Finished", "done")];

let doc: FakeDocument;
let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
/** What the menu asked for, in order. */
let changes: string[][] = [];
let created: string[] = [];
let orders: string[][] = [];

beforeEach(() => {
  doc = new FakeDocument();
  changes = [];
  created = [];
  orders = [];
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

/** The menu as a cell shows it: the value it changes is the one it is given next. */
function Menu({ type, options, start, creates, reorders }: { type: PropertyType; options: SelectOption[]; start: string[]; creates: boolean; reorders: boolean }) {
  const [selected, setSelected] = useState(start);
  const [list, setList] = useState(options);
  return (
    <OptionPicker
      prop={{ id: "p1", name: "Column", type, config: { options: list } } as unknown as DatabaseProperty}
      selected={selected}
      multi={type === "multi_select"}
      onChange={(ids) => {
        changes.push(ids);
        setSelected(ids);
      }}
      onCreate={
        creates
          ? async (name) => {
              created.push(name);
              const o = option(`new-${created.length}`, name);
              setList((l) => [...l, o]);
              return o;
            }
          : undefined
      }
      onReorder={reorders ? (ids) => orders.push(ids) : undefined}
    />
  );
}

async function open(type: PropertyType, start: string[] = [], { options = type === "status" ? STAGES : TAGS, creates = true, reorders = false } = {}) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () => root!.render(<Menu type={type} options={options} start={start} creates={creates} reorders={reorders} />));
}

const field = () => doc.body.querySelector("input")!;
const rows = () => doc.body.querySelectorAll("[role='option']");
const names = () => rows().map((r) => r.textContent.trim());
const rowOf = (name: string) => rows().find((r) => r.textContent.trim() === name);
/** The highlighted row, as a screen reader is told and as the eye sees it: the two must agree. */
const highlighted = () => {
  const id = field().getAttribute("aria-activedescendant");
  const tinted = rows().filter((r) => (r.getAttribute("class") ?? "").split(" ").includes("bg-neutral-100"));
  expect(tinted.map((r) => r.getAttribute("id"))).toEqual(id === null ? [] : [id]);
  return tinted[0]?.textContent.trim() ?? null;
};
const type = (text: string) => act(async () => void propsOf(field()).onChange({ target: { value: text } }));
/** Presses a key in the field; tells whether the browser was kept from doing anything with it. */
const key = async (name: string, over: { repeat?: boolean; nativeEvent?: object } = {}) => {
  let kept = false;
  await act(async () => void propsOf(field()).onKeyDown({ key: name, repeat: false, nativeEvent: { isComposing: false, keyCode: 0 }, preventDefault: () => (kept = true), ...over }));
  return kept;
};
const click = (name: string) => act(async () => press(rowOf(name)));

describe("Enter in a menu just opened", () => {
  // Enter also opens the menu from its cell: pressed once more, it must not change the value.
  it.each([
    ["multi_select", ["b", "c"]],
    ["multi_select", []],
    ["select", ["c"]],
    ["select", ["a"]],
    ["select", []],
    ["status", ["doing"]],
    ["status", []],
  ] as [PropertyType, string[]][])("changes nothing (%s holding %j)", async (type, start) => {
    await open(type, start);
    expect(highlighted()).toBeNull();
    expect(field().hasAttribute("aria-activedescendant")).toBe(false);
    await key("Enter");
    await key("Enter");
    expect(changes).toEqual([]);
    expect(created).toEqual([]);
  });

  it("changes nothing once the text is deleted again, or is only spaces", async () => {
    await open("multi_select", ["b"]);
    await type("tr");
    expect(highlighted()).toBe("Travel");
    await type("");
    expect(highlighted()).toBeNull();
    await key("Enter");
    await type("  ");
    await key("Enter");
    expect(changes).toEqual([]);
    expect(created).toEqual([]);
  });
});

describe("Enter on the highlighted option", () => {
  it("picks once: a key held down is not taken again", async () => {
    await open("multi_select", ["b"]);
    await key("ArrowDown");
    expect(highlighted()).toBe("House");
    expect(await key("Enter", { repeat: true })).toBe(true);
    expect(changes).toEqual([]);
    expect(await key("Enter")).toBe(true);
    expect(changes).toEqual([[]]);
    await key("Enter", { repeat: true });
    expect(changes).toHaveLength(1);
  });

  it("is left to the input method while a word is being composed", async () => {
    await open("select");
    await type("tra");
    // WebKit says isComposing false for the key that ends the word; its code still tells.
    expect(await key("Enter", { nativeEvent: { isComposing: true, keyCode: 13 } })).toBe(false);
    expect(await key("Enter", { nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(false);
    expect(await key("ArrowDown", { nativeEvent: { isComposing: true, keyCode: 40 } })).toBe(false);
    expect(changes).toEqual([]);
    expect(highlighted()).toBe("Travel");
    await key("Enter");
    expect(changes).toEqual([["d"]]);
  });

  it("empties the field after a search, and a second Enter changes nothing", async () => {
    await open("multi_select", ["b"]);
    await type("travel");
    await key("Enter");
    expect(changes).toEqual([["b", "d"]]);
    expect(propsOf(field()).value).toBe("");
    expect(highlighted()).toBeNull();
    // It would take the first chosen option off again.
    await key("Enter");
    expect(changes).toHaveLength(1);
  });

  it("ticks and unticks an option of a multi-select by its exact name", async () => {
    await open("multi_select", ["b"]);
    await type("garden");
    expect(highlighted()).toBe("Garden");
    await key("Enter");
    expect(changes.at(-1)).toEqual(["b", "a"]);
    await type("HOUSE");
    expect(highlighted()).toBe("House");
    await key("Enter");
    expect(changes.at(-1)).toEqual(["a"]);
  });

  it("goes on from there in a multi-select when nothing was typed", async () => {
    await open("multi_select");
    await key("ArrowDown");
    await key("Enter");
    expect(highlighted()).toBe("Garden");
    await key("ArrowDown");
    await key("Enter");
    expect(changes).toEqual([["a"], ["a", "b"]]);
  });

  it.each([
    ["select", "a", "b", "Garden", "House"],
    ["status", "new", "later", "New", "Later"],
  ] as [PropertyType, string, string, string, string][])("sets the one value of a %s, and never empties it", async (kind, first, second, firstName, secondName) => {
    await open(kind, [first]);
    await key("ArrowDown");
    expect(highlighted()).toBe(firstName);
    // The option already chosen stays.
    expect(await key("Enter")).toBe(true);
    expect(changes).toEqual([]);
    await key("ArrowDown");
    await key("Enter");
    await key("Enter");
    expect(changes).toEqual([[second]]);
    // By its name too, and the field is empty again.
    await type(secondName);
    await key("Enter");
    expect(changes).toHaveLength(1);
    expect(propsOf(field()).value).toBe("");
    await type(firstName);
    await key("Enter");
    expect(changes.at(-1)).toEqual([first]);
    // A click on it still empties the cell.
    await click(firstName);
    expect(changes.at(-1)).toEqual([]);
  });

  it("takes the first option that contains the text, the one of exactly that name before it", async () => {
    await open("select");
    await type("hou");
    expect(names()).toEqual(["House", "Household", t("option.create", { name: "hou" })]);
    expect(highlighted()).toBe("House");
    await key("Enter");
    expect(changes).toEqual([["b"]]);
    expect(created).toEqual([]);

    // "Household" is listed first, "House" is the exact one.
    await act(async () => root?.unmount());
    await open("select", [], { options: [option("c", "Household"), option("b", "House")] });
    await type("house");
    expect(names()).toEqual(["Household", "House"]);
    expect(highlighted()).toBe("House");
    await key("Enter");
    expect(changes.at(-1)).toEqual(["b"]);
  });

  it("creates the option when none contains the text", async () => {
    await open("multi_select", ["b"]);
    await type("  Boat ");
    expect(highlighted()).toBe(t("option.create", { name: "Boat" }));
    await key("Enter");
    expect(created).toEqual(["Boat"]);
    expect(changes).toEqual([["b", "new-1"]]);
    expect(propsOf(field()).value).toBe("");
    await key("Enter");
    expect(changes).toHaveLength(1);
  });

  it("does nothing when none contains the text and none can be created", async () => {
    await open("select", ["a"], { creates: false });
    await type("boat");
    expect(rows()).toEqual([]);
    expect(highlighted()).toBeNull();
    await key("ArrowDown");
    await key("Enter");
    expect(changes).toEqual([]);
  });
});

describe("the arrow keys", () => {
  it("walk through the options as shown, across the categories of a status, and around", async () => {
    await open("status", [], { creates: false });
    const walked: (string | null)[] = [];
    for (let i = 0; i < 5; i++) {
      expect(await key("ArrowDown")).toBe(true);
      walked.push(highlighted());
    }
    expect(walked).toEqual(["New", "Later", "Under way", "Finished", "New"]);
    await key("ArrowUp");
    expect(highlighted()).toBe("Finished");
    await key("ArrowUp");
    await key("Enter");
    expect(changes).toEqual([["doing"]]);
  });

  it("start from the end with Arrow Up", async () => {
    await open("select");
    expect(await key("ArrowUp")).toBe(true);
    expect(highlighted()).toBe("Travel");
  });

  it("reach the row that creates the text, past the options that contain it", async () => {
    await open("select");
    await type("house");
    await type("hou");
    await key("ArrowUp");
    expect(highlighted()).toBe(t("option.create", { name: "hou" }));
    await key("ArrowDown");
    expect(highlighted()).toBe("House");
    await key("ArrowUp");
    await key("Enter");
    expect(created).toEqual(["hou"]);
    expect(changes).toEqual([["new-1"]]);
  });

  it("bring the highlighted option into view, where the page can", async () => {
    const shown: unknown[] = [];
    Object.assign(FakeNode.prototype, {
      scrollIntoView(this: FakeNode, how: unknown) {
        shown.push([this.textContent.trim(), how]);
      },
    });
    try {
      await open("select");
      expect(shown).toEqual([]);
      await key("ArrowUp");
      expect(shown).toEqual([["Travel", { block: "nearest" }]]);
    } finally {
      delete (FakeNode.prototype as unknown as Record<string, unknown>).scrollIntoView;
    }
  });
});

describe("what the menu lists", () => {
  it("has the options chosen in a multi-select first, and keeps its order while one is ticked", async () => {
    await open("multi_select", ["d", "b"]);
    expect(names()).toEqual(["House", "Travel", "Garden", "Household"]);
    expect(rows().map((r) => r.getAttribute("aria-selected"))).toEqual(["true", "true", "false", "false"]);
    await click("Household");
    await click("House");
    expect(changes.at(-1)).toEqual(["d", "c"]);
    expect(names()).toEqual(["House", "Travel", "Garden", "Household"]);
  });

  it("has them in the column's order in a select", async () => {
    await open("select", ["d"]);
    expect(names()).toEqual(["Garden", "House", "Household", "Travel"]);
  });

  it("can be reached with Tab, option by option", async () => {
    await open("select");
    for (const row of rows()) {
      expect(row.nodeName).toBe("BUTTON");
      expect(row.hasAttribute("tabindex")).toBe(false);
    }
  });
});

describe("the field", () => {
  it("leaves names as they are typed", async () => {
    await open("select");
    const props = propsOf(field());
    expect([props.spellCheck, props.autoCorrect, props.autoCapitalize, props.autoComplete]).toEqual([false, "off", "off", "off"]);
    expect(props.role).toBe("combobox");
    expect(props["aria-controls"]).toBe(doc.body.querySelector("[role='listbox']")!.getAttribute("id"));
  });

  it("says what can be done in it", async () => {
    await open("select");
    expect(propsOf(field()).placeholder).toBe(t("option.searchOne"));
    await act(async () => root?.unmount());
    await open("multi_select");
    expect(propsOf(field()).placeholder).toBe(t("option.searchMany"));
    await act(async () => root?.unmount());
    await open("multi_select", [], { creates: false });
    expect(propsOf(field()).placeholder).toBe(t("option.search"));
  });
});

describe("dragging an option", () => {
  const grips = () => doc.body.querySelectorAll("[data-option-grip]");
  const gripOf = (name: string) => rowOf(name)!.parentNode!.querySelector("[data-option-grip]")!;
  /** What the browser gives the handlers, and what they leave in it. */
  const dragEvent = (at: FakeNode, to: FakeNode | null = null) => {
    const data: Record<string, string> = {};
    const event = { currentTarget: at, relatedTarget: to, taken: false, data, dataTransfer: { effectAllowed: "", dropEffect: "", setData: (kind: string, value: string) => (data[kind] = value) } };
    return Object.assign(event, { preventDefault: () => (event.taken = true) });
  };
  const start = async (name: string) => {
    const event = dragEvent(gripOf(name));
    await act(async () => propsOf(gripOf(name)).onDragStart(event));
    return event;
  };
  /** Over an option: whether it can be dropped there. */
  const over = async (name: string) => {
    const at = rowOf(name)!.parentNode!;
    const event = dragEvent(at);
    await act(async () => propsOf(at).onDragOver?.(event));
    expect(event.dataTransfer.dropEffect).toBe(event.taken ? "move" : "");
    return event.taken;
  };
  const drop = async (name: string) => {
    const at = rowOf(name)!.parentNode!;
    await act(async () => propsOf(at).onDrop?.(dragEvent(at)));
  };
  const lineOf = (name: string) => rowOf(name)!.parentNode!.querySelector("[data-option-landing]");
  const classes = (node: FakeNode) => (node.getAttribute("class") ?? "").split(" ");
  /** Where the line of an option is drawn: "-" at its bottom, "" at its top, nothing without a line. */
  const line = (name: string) => {
    const drawn = lineOf(name);
    return drawn ? (classes(drawn).includes("bottom-0") ? "-" : classes(drawn).includes("top-0") ? "" : "nowhere") : undefined;
  };

  it("is offered only where the order can be changed, with several options and nothing typed", async () => {
    await open("select");
    expect(grips()).toHaveLength(0);
    await act(async () => root?.unmount());
    await open("select", [], { reorders: true, options: [TAGS[0]!] });
    expect(grips()).toHaveLength(0);
    await act(async () => root?.unmount());
    await open("select", [], { reorders: true });
    expect(grips()).toHaveLength(4);
    expect(propsOf(grips()[0]).title).toBe(t("option.drag"));
    // Always in sight: not only under the mouse, and on a touch screen too, which has no hover.
    const looks = classes(grips()[0]!);
    expect(looks.filter((c) => c.startsWith("opacity-") || c.includes(":opacity-") || c.endsWith("hidden"))).toEqual([]);
    await type("hou");
    expect(grips()).toHaveLength(0);
  });

  it("leaves the option to a tap on its grip, and not to a click, which began to drag", async () => {
    await open("select", [], { reorders: true });
    const tap = (pointerType: string) =>
      act(async () => {
        propsOf(gripOf("House")).onPointerDown({ pointerType });
        press(gripOf("House"));
      });
    await tap("mouse");
    expect(changes).toEqual([]);
    await tap("touch");
    expect(changes).toEqual([["b"]]);
  });

  it("carries the option's id under a type of the app's own, and no text", async () => {
    await open("select", [], { reorders: true });
    const event = await start("House");
    expect(event.data).toEqual({ "application/x-whispmind-option": "b" });
    expect(event.dataTransfer.effectAllowed).toBe("move");
  });

  it("saves the ids in their new order, where the line showed", async () => {
    await open("select", [], { reorders: true });
    await start("Garden");
    expect(await over("Household")).toBe(true);
    // From above: it lands under it.
    expect(line("Household")).toBe("-");
    await drop("Household");
    expect(orders).toEqual([["b", "c", "a", "d"]]);
    expect(line("Household")).toBeUndefined();

    await start("Travel");
    await over("House");
    expect(line("House")).toBe("");
    await drop("House");
    expect(orders.at(-1)).toEqual(["a", "d", "b", "c"]);
    // The value of the cell is no part of it.
    expect(changes).toEqual([]);
  });

  it("takes the line away when the option leaves, not when it passes over the option's name", async () => {
    await open("select", [], { reorders: true });
    await start("Garden");
    await over("House");
    const at = rowOf("House")!.parentNode!;
    await act(async () => propsOf(at).onDragLeave(dragEvent(at, rowOf("House"))));
    expect(line("House")).toBe("-");
    await act(async () => propsOf(at).onDragLeave(dragEvent(at, rowOf("Travel"))));
    expect(line("House")).toBeUndefined();
  });

  it("draws the line over the highlighted option too, whose background would cover what is under it", async () => {
    await open("select", [], { reorders: true });
    await key("ArrowDown");
    await key("ArrowDown");
    expect(highlighted()).toBe("House");
    for (const [from, side] of [["Garden", "-"], ["Travel", ""]] as const) {
      await start(from);
      await over("House");
      expect(highlighted()).toBe("House");
      expect(line("House")).toBe(side);
      const row = rowOf("House")!.parentNode!;
      const drawn = lineOf("House")!;
      // An element of its own, placed over the option's button and drawn after it; the row keeps its height.
      expect(row.children.indexOf(drawn)).toBeGreaterThan(row.children.indexOf(rowOf("House")!));
      expect(classes(row)).toContain("relative");
      expect(classes(drawn)).toContain("absolute");
      expect(row.getAttribute("class")).not.toContain("shadow");
      // The pointer goes through it, and a screen reader is not told of it.
      expect(classes(drawn)).toContain("pointer-events-none");
      expect(drawn.getAttribute("aria-hidden")).toBe("true");
      await act(async () => propsOf(gripOf(from)).onDragEnd());
      expect(lineOf("House")).toBeNull();
    }
  });

  it("does nothing on itself, or once it has ended", async () => {
    await open("select", [], { reorders: true });
    await start("Garden");
    expect(await over("Garden")).toBe(false);
    await act(async () => propsOf(gripOf("Garden")).onDragEnd());
    expect(await over("House")).toBe(false);
    await drop("House");
    expect(orders).toEqual([]);
  });

  it("stays in its part of a multi-select: among the chosen options, or among the others", async () => {
    await open("multi_select", ["b", "d"], { reorders: true });
    expect(names()).toEqual(["House", "Travel", "Garden", "Household"]);
    await start("House");
    expect(await over("Garden")).toBe(false);
    await drop("Garden");
    expect(orders).toEqual([]);
    expect(await over("Travel")).toBe(true);
    await drop("Travel");
    expect(orders).toEqual([["a", "c", "d", "b"]]);
    await start("Household");
    expect(await over("Garden")).toBe(true);
    await drop("Garden");
    expect(orders.at(-1)).toEqual(["c", "a", "b", "d"]);
  });

  it("stays in its category in a status", async () => {
    await open("status", [], { reorders: true });
    await start("New");
    expect(await over("Finished")).toBe(false);
    await drop("Finished");
    expect(orders).toEqual([]);
    expect(await over("Later")).toBe(true);
    await drop("Later");
    expect(orders).toEqual([["later", "new", "doing", "done"]]);
  });
});

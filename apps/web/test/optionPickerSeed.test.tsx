import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseProperty, type PropertyType, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";

// The option menu of a cell, opened by a character typed on the cell, and what closes it again.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});

import { OptionPicker } from "../src/database/OptionPicker";
import { notePress } from "../src/lib/mobile";

const option = (id: string, name: string, group?: SelectOption["group"]): SelectOption => ({ id, name, color: "gray", ...(group ? { group } : {}) });
const TAGS = [option("a", "Garden"), option("b", "House"), option("c", "Household"), option("d", "Travel")];
const STAGES = [option("new", "New", "todo"), option("doing", "Under way", "in_progress"), option("done", "Finished", "done")];

let doc: FakeDocument;
let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
let changes: string[][] = [];
/** How often the menu asked to be closed. */
let closed = 0;
/** The places the caret was put at, with the text it was put in. */
let carets: [string, number, number][] = [];
const plain = FakeNode.prototype.setSelectionRange;

beforeEach(() => {
  doc = new FakeDocument();
  changes = [];
  closed = 0;
  carets = [];
  // As the app notes it (watchPresses): the menu is opened with a key.
  notePress({ type: "keydown" });
  Object.defineProperty(FakeNode.prototype, "type", {
    configurable: true,
    get(this: FakeNode) {
      return this.getAttribute("type") ?? "text";
    },
    set(this: FakeNode, type: string) {
      this.setAttribute("type", type);
    },
  });
  FakeNode.prototype.setSelectionRange = function (this: FakeNode, ...at: number[]) {
    carets.push([this.value, at[0]!, at[1]!]);
  } as typeof plain;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: 800 }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  delete (FakeNode.prototype as unknown as { type?: string }).type;
  FakeNode.prototype.setSelectionRange = plain;
  vi.unstubAllGlobals();
});

interface Opening {
  start?: string[];
  options?: SelectOption[];
  /** Makes an option of the typed text; absent on a locked database. */
  creates?: (name: string) => Promise<SelectOption>;
}
function Menu({ type, seed, start = [], options = type === "status" ? STAGES : TAGS, creates }: Opening & { type: PropertyType; seed?: string }) {
  const [selected, setSelected] = useState(start);
  return (
    <OptionPicker
      prop={{ id: "p1", name: "Column", type, config: { options } } as unknown as DatabaseProperty}
      selected={selected}
      multi={type === "multi_select"}
      onChange={(ids) => {
        changes.push(ids);
        setSelected(ids);
      }}
      onCreate={creates}
      initialQuery={seed}
      onDone={() => closed++}
    />
  );
}
async function open(type: PropertyType, seed: string | undefined, over: Opening = {}) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () => root!.render(<Menu type={type} seed={seed} {...over} />));
}

const field = () => doc.body.querySelector("input")!;
const highlighted = () => {
  const id = field().getAttribute("aria-activedescendant");
  return id === null ? null : doc.body.querySelectorAll("[role='option']").find((r) => r.getAttribute("id") === id)!.textContent.trim();
};
const type = (text: string) => act(async () => void propsOf(field()).onChange({ target: { value: text } }));
const key = (name: string, over: { repeat?: boolean; nativeEvent?: object } = {}) =>
  act(async () => void propsOf(field()).onKeyDown({ key: name, repeat: false, nativeEvent: { isComposing: false, keyCode: 0 }, preventDefault: () => {}, ...over }));

describe("the menu opened by a typed character", () => {
  it("starts with that search and its first match highlighted", async () => {
    await open("select", "h");
    expect(propsOf(field()).value).toBe("h");
    expect(doc.body.querySelectorAll("[role='option']").map((r) => r.textContent.trim())).toEqual(["House", "Household"]);
    expect(highlighted()).toBe("House");
  });

  it("highlights the option of exactly that name before the first one that contains it", async () => {
    await open("multi_select", "s", { options: [option("x", "Mars"), option("s", "S")] });
    expect(highlighted()).toBe("S");
  });

  it("highlights the row that creates the option when none contains it", async () => {
    await open("select", "z", { creates: async (name) => option("z", name) });
    expect(highlighted()).toBe(t("option.create", { name: "z" }));
  });

  it("puts the caret after it, for the next character", async () => {
    await open("select", "h");
    expect(doc.activeElement).toBe(field());
    expect(carets).toEqual([["h", 1, 1]]);
  });

  it("leaves the caret alone when nothing was typed", async () => {
    await open("select", undefined);
    expect(doc.activeElement).toBe(field());
    expect(carets).toEqual([]);
    expect(highlighted()).toBeNull();
  });
});

describe("Enter in a single choice", () => {
  it.each([
    ["select", "t", "d"],
    ["status", "u", "doing"],
  ] as [PropertyType, string, string][])("takes the match and closes (%s)", async (kind, seed, id) => {
    await open(kind, seed);
    await key("Enter");
    expect(changes).toEqual([[id]]);
    expect(closed).toBe(1);
  });

  it.each([
    ["select", "t", "d"],
    ["status", "f", "done"],
  ] as [PropertyType, string, string][])("keeps the option already chosen, and closes (%s)", async (kind, seed, id) => {
    await open(kind, seed, { start: [id] });
    await key("Enter");
    expect(changes).toEqual([]);
    expect(closed).toBe(1);
  });

  it("closes after an option reached with the arrow keys", async () => {
    await open("select", undefined, { start: ["a"] });
    await key("ArrowDown");
    await key("ArrowDown");
    expect(closed).toBe(0);
    await key("Enter");
    expect(changes).toEqual([["b"]]);
    expect(closed).toBe(1);
  });

  it("still changes nothing, and closes nothing, when nothing was typed", async () => {
    for (const start of [["b"], []]) {
      await open("select", undefined, { start });
      await key("Enter");
      await act(async () => root?.unmount());
    }
    expect(changes).toEqual([]);
    expect(closed).toBe(0);
  });

  it("does nothing without a match where no option can be created (a locked database)", async () => {
    await open("select", "z", { start: ["a"] });
    expect(highlighted()).toBeNull();
    await key("Enter");
    expect(changes).toEqual([]);
    expect(closed).toBe(0);
  });

  it("is ignored while held down, and left to an input method", async () => {
    await open("select", "h");
    await key("Enter", { repeat: true });
    await key("Enter", { nativeEvent: { isComposing: true, keyCode: 13 } });
    await key("Enter", { nativeEvent: { isComposing: false, keyCode: 229 } });
    expect(changes).toEqual([]);
    expect(closed).toBe(0);
  });
});

describe("Enter that creates the option of a single choice", () => {
  /** Creates it, or refuses to, when told. */
  const slow = () => {
    let resolve!: (o: SelectOption) => void;
    let reject!: (err: Error) => void;
    const made = new Promise<SelectOption>((yes, no) => ([resolve, reject] = [yes, no]));
    return { creates: () => made, create: () => act(async () => resolve(option("z", "z"))), refuse: () => act(async () => reject(new Error("locked"))) };
  };

  it("closes once it exists", async () => {
    const { creates, create } = slow();
    await open("select", "z", { creates });
    await key("Enter");
    expect(closed).toBe(0);
    await create();
    expect(changes).toEqual([["z"]]);
    expect(closed).toBe(1);
  });

  it("stays open, with its text, when it is refused", async () => {
    const { creates, refuse } = slow();
    await open("select", "z", { creates });
    await key("Enter");
    await refuse();
    expect(changes).toEqual([]);
    expect(closed).toBe(0);
    expect(propsOf(field()).value).toBe("z");
  });

  it("closes nothing any more when the menu was closed meanwhile", async () => {
    const { creates, create } = slow();
    await open("select", "z", { creates });
    await key("Enter");
    await act(async () => root!.render(null));
    await create();
    expect(changes).toEqual([["z"]]);
    expect(closed).toBe(0);
  });
});

describe("Enter in a multi-select", () => {
  it("ticks and unticks, and stays open", async () => {
    await open("multi_select", "t", { start: ["a"] });
    await key("Enter");
    expect(changes).toEqual([["a", "d"]]);
    await type("garden");
    await key("Enter");
    expect(changes.at(-1)).toEqual(["d"]);
    expect(closed).toBe(0);
  });

  it("stays open after creating an option too", async () => {
    await open("multi_select", "z", { creates: async (name) => option("z", name) });
    await key("Enter");
    expect(changes).toEqual([["z"]]);
    expect(closed).toBe(0);
  });

  it("still changes nothing when nothing was typed", async () => {
    await open("multi_select", undefined, { start: ["b"] });
    await key("Enter");
    expect(changes).toEqual([]);
  });
});

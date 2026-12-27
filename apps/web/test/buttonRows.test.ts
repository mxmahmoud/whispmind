import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import type { Decoration, DecorationSet } from "@tiptap/pm/view";
import { buttonRows, placedButtons } from "../src/editor/buttonRows";

// Which buttons of a page share a line, by the position each is set to.

const Button = TiptapNode.create({ name: "buttonBlock", group: "block", atom: true, addAttributes: () => ({ config: { default: null } }) });
const box = (name: string, content: string, group?: string) => TiptapNode.create({ name, content, ...(group ? { group } : {}) });
const schema = getSchema([StarterKit, Button, box("columns", "column+", "block"), box("column", "block+")]);
const p = (text = "") => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const button = (label: string, layout?: unknown) => schema.node("buttonBlock", { config: { label, steps: [], ...(layout === undefined ? {} : { layout }) } });
const columns = (...blocks: Node[][]) => schema.node("columns", null, blocks.map((b) => schema.node("column", null, b)));
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);
const line = (label: string) => button(label);
const beside = (label: string) => button(label, "inline");
const tile = (label: string) => button(label, "tile");

/** The buttons that share a line, by their labels: "/" where something parts two lines, "|" after the last tile of one. */
const shared = (...blocks: Node[]) => {
  const page = doc(...blocks);
  return placedButtons(page)
    .map(({ pos, parted, end }) => `${parted ? "/" : ""}${(page.nodeAt(pos)!.attrs.config as { label: string }).label}${end ? "|" : ""}`)
    .join(" ");
};

describe("buttons on one line", () => {
  it("are none in a page of before: each has its own", () => {
    expect(shared(p("a"), line("A"), line("B"), p("b"))).toBe("");
    expect(shared(line("A"), button("B", "line"), schema.node("buttonBlock"))).toBe("");
  });

  it("begin with one on a line of its own, without a setting there", () => {
    expect(shared(line("A"), beside("B"), beside("C"), p())).toBe("A B C");
    expect(shared(line("A"), line("B"), beside("C"))).toBe("B C");
  });

  it("begin a new line with the next one of its own", () => {
    expect(shared(line("A"), beside("B"), line("C"), beside("D"))).toBe("A B /C D");
    // Nothing has to part what is drawn as ever.
    expect(shared(line("A"), beside("B"), line("C"))).toBe("A B");
    expect(shared(line("A"), beside("B"), line("C"), line("D"), beside("E"))).toBe("A B D E");
  });

  it("end with anything that isn't a button", () => {
    expect(shared(line("A"), p(), beside("B"))).toBe("");
    expect(shared(line("A"), beside("B"), p("x"), beside("C"), beside("D"))).toBe("A B C D");
  });

  it("are three tiles, and begin anew with the first tile after another button", () => {
    expect(shared(...["A", "B", "C", "D"].map(tile))).toBe("A B C| D");
    expect(shared(tile("A"))).toBe("A");
    expect(shared(line("A"), beside("B"), tile("C"), tile("D"))).toBe("A B /C D");
    expect(shared(tile("A"), beside("B"), line("C"), tile("D"))).toBe("A B D");
  });

  it("are found in columns too, each column by itself", () => {
    expect(shared(columns([line("A"), beside("B")], [beside("C")], [tile("D")]))).toBe("A B D");
  });

  it("go by nothing but the three known positions", () => {
    for (const layout of ["circle", 2, null, { x: 1 }, ["inline"]]) expect(shared(line("A"), button("B", layout))).toBe("");
    expect(shared(line("A"), schema.node("buttonBlock", { config: "inline" }))).toBe("");
    // One whose other settings can't be read keeps its place.
    expect(shared(line("A"), schema.node("buttonBlock", { config: { label: "B", layout: "inline", steps: [{ type: "hologram" }] } }))).toBe("A B");
  });
});

describe("how they are drawn", () => {
  afterEach(() => vi.unstubAllGlobals());
  const drawn = (state: EditorState) => {
    const set = state.plugins[0]!.props.decorations!.call(state.plugins[0]!, state) as DecorationSet;
    return set.find().map((d: Decoration) => [d.from, d.to, ((d as unknown as { type: { attrs?: { class: string } } }).type.attrs ?? { class: "part" }).class]);
  };

  it("changes with the page, and writes nothing into it", () => {
    const page = doc(line("A"), beside("B"), line("C"), beside("D"), tile("E"));
    const state = EditorState.create({ doc: page, plugins: [buttonRows()] });
    expect(drawn(state)).toEqual([[0, 1, "button-beside"], [1, 2, "button-beside"], [2, 2, "part"], [2, 3, "button-beside"], [3, 4, "button-beside"], [4, 4, "part"], [4, 5, "button-tile"]]);
    expect(state.doc).toBe(page);
    const moved = state.apply(state.tr.insert(1, p("between")));
    expect(drawn(moved).map(([from]) => from)).not.toContain(0);
    // A change of the selection alone draws nothing anew.
    const same = moved.apply(moved.tr.setMeta("x", 1));
    expect(same.plugins[0]!.getState(same)).toBe(moved.plugins[0]!.getState(moved));
  });

  it("tells the drop before or after a button by the half the pointer is on", () => {
    class Element {
      constructor(public inEditor: object) {}
      closest(selector: string): unknown {
        return selector === ".ProseMirror" ? this.inEditor : { closest: () => this.inEditor, getBoundingClientRect: () => ({ left: 100, right: 200, top: 50, bottom: 90 }) };
      }
    }
    vi.stubGlobal("Element", Element);
    const view = { dom: {} };
    const events = buttonRows().props.handleDOMEvents!;
    const at = (clientX: number, target: unknown = new Element(view.dom)) => {
      const e = { target, clientX, clientY: 70 };
      // The editor goes on with the event.
      for (const on of [events.dragover, events.drop]) expect(on!.call(buttonRows(), view as never, e as never)).toBe(false);
      return e.clientY;
    };
    expect([at(110), at(149), at(151), at(190)]).toEqual([51, 51, 89, 89]);
    // Neither beside the buttons, nor over one of a synced block in the page.
    expect([at(110, {}), at(110, new Element({}))]).toEqual([70, 70]);
  });
});

describe("the name on a tile", () => {
  it("keeps clear of the settings button on its corner, on both sides alike", () => {
    const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
    const at = '.whispmind-content .button-tile [data-button-run]:has(~ [data-button-settings]) {';
    const [, wide, narrow] = css.split(at).map((rule) => rule.slice(0, rule.indexOf("}")));
    expect(wide).toContain("@apply px-7;");
    // Of equal weight, the later rule wins: on a narrow tile the name stands below that corner.
    expect(narrow).toMatch(/@apply items-start px-1 pt-5\.5;/);
    expect(css.lastIndexOf(at)).toBeGreaterThan(css.indexOf("@container (max-width: 9rem) {"));
  });
});

describe("the name in columns that stay side by side on a phone", () => {
  it("goes on over a second line there, as beside the settings button there is room for a word", () => {
    const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
    const phone = css.slice(css.indexOf("/* Columns set to stay side by side on a phone (data-keep-row)"), css.indexOf("/* Buttons that share a line, and tiles"));
    const rule = phone.slice(phone.indexOf(".whispmind-content .columns[data-keep-row] > .column .button-block > [data-button-run] > .truncate {"));
    expect(rule.slice(0, rule.indexOf("}"))).toMatch(/@apply line-clamp-2 leading-5 whitespace-normal;/);
  });
});

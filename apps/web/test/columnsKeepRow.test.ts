import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { getSchema, type Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node, Schema } from "@tiptap/pm/model";
import { history, undo } from "@tiptap/pm/history";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import type { NodeView } from "@tiptap/pm/view";
import { prosemirrorToYXmlFragment, updateYFragment, yXmlFragmentToProseMirrorRootNode } from "@tiptap/y-tiptap";
import { columnsAround, setKeepRow, type Block } from "../src/editor/blockActions";

// The setting of a group of columns to stay side by side on a phone: with the editor's own block, whose views have no page to draw in here.
vi.mock("../src/editor/PageLinkView", () => ({ PageLinkView: () => null }));
vi.mock("../src/database/DatabaseBlockView", () => ({ DatabaseBlockView: () => null }));
vi.mock("../src/database/CalendarBlockView", () => ({ CalendarBlockView: () => null }));
vi.mock("../src/editor/DateMentionView", () => ({ DateMentionView: () => null }));
vi.mock("../src/editor/ButtonBlockView", () => ({ ButtonBlockView: () => null }));
vi.mock("../src/editor/DrawingBlockView", () => ({ DrawingBlockView: () => null }));
vi.mock("../src/editor/VideoBlockView", () => ({ VideoBlockView: () => null }));
vi.mock("../src/editor/AudioBlockView", () => ({ AudioBlockView: () => null, AudioPlayer: () => null }));
vi.mock("../src/pdf/PdfBlockView", () => ({ FileBlockView: () => null }));
vi.mock("../src/editor/TableOfContentsView", () => ({ TableOfContentsView: () => null }));
vi.mock("../src/editor/HomeWidgets", () => ({ DatabaseRowsView: () => null, FavoritesListView: () => null, RecentPagesView: () => null, UpcomingEventsView: () => null }));
vi.mock("../src/tasks/TasksWidget", () => ({ TasksListView: () => null }));
vi.mock("../src/editor/widgets/Chart", () => ({ ChartView: () => null }));
vi.mock("../src/editor/widgets/Metric", () => ({ MetricView: () => null }));
vi.mock("../src/editor/widgets/Time", () => ({ ClockView: () => null, CountdownView: () => null, PomodoroView: () => null, ProgressView: () => null }));
vi.mock("../src/editor/widgets/Extra", () => ({ CarouselView: () => null, HabitView: () => null, QuoteView: () => null, WeatherView: () => null }));
vi.mock("../src/lib/reminders", () => ({ formatMentionDate: () => "" }));

/** An element as far as the block's view uses one. */
class El {
  attributes: Record<string, string> = {};
  style: Record<string, string> = {};
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  removeAttribute(name: string) {
    delete this.attributes[name];
  }
}

let schema: Schema;
let makeView: (node: Node) => NodeView;
beforeAll(async () => {
  const { Column, Columns } = await import("../src/editor/nodes");
  const { BlockAttributes } = await import("../src/editor/blockAttrs");
  schema = getSchema([StarterKit, BlockAttributes, Columns, Column]);
  const view = Columns.config.addNodeView!.call({} as never) as unknown as (props: object) => NodeView;
  makeView = (node) => view({ node, HTMLAttributes: node.attrs.keepRow ? { "data-keep-row": "" } : {} });
});
beforeEach(() => vi.stubGlobal("document", { createElement: () => new El() }));
afterEach(() => vi.unstubAllGlobals());

const p = (text = "") => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const cols = (attrs: object | null, ...columns: Node[][]) => schema.node("columns", attrs, columns.map((blocks) => schema.node("column", null, blocks)));
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);
/** An editor as far as the menu's action uses one. */
const editing = (page: Node) => {
  const editor = {
    state: EditorState.create({ doc: page, plugins: [history()] }),
    view: { dispatch: (tr: Transaction) => void (editor.state = editor.state.apply(tr)), focus: () => {} },
  };
  return editor;
};
const at = (page: Node, text: string): Block => {
  let found: Block | null = null;
  page.descendants((node, pos) => {
    if (!found && node.isTextblock && node.textContent === text) found = { node, pos };
  });
  return found!;
};

describe("the group whose menu it is in", () => {
  it("is the one the block is, or the innermost one it stands in", () => {
    const inner = cols(null, [p("c")], [p("d")]);
    const page = doc(p("top"), cols(null, [p("a")], [p("b"), inner]));
    const group = { node: page.child(1), pos: 5 };
    expect(columnsAround(page, group)).toEqual(group);
    expect(columnsAround(page, at(page, "a"))).toEqual(group);
    expect(columnsAround(page, at(page, "d"))!.node).toBe(inner);
    expect(columnsAround(page, at(page, "top"))).toBeNull();
  });

  it("is none with a single column left, which has the whole width anyway", () => {
    const page = doc(cols(null, [p("a")]));
    expect([columnsAround(page, { node: page.child(0), pos: 0 }), columnsAround(page, at(page, "a"))]).toEqual([null, null]);
  });
});

describe("turning it on and off", () => {
  it("draws nothing in the columns anew, also when it is undone", () => {
    const editor = editing(doc(p("top"), cols(null, [p("a")], [p("b")]), p("end")));
    const group = () => editor.state.doc.child(1);
    const content = group().content;
    const view = makeView(group());
    const dom = view.dom as unknown as El;
    const drawn = () => {
      expect(view.update!(group(), [], null as never)).toBe(true);
      expect(view.dom).toBe(dom);
      expect(group().content).toEqual(content);
      return "data-keep-row" in dom.attributes;
    };
    expect(drawn()).toBe(false);
    setKeepRow(editor as unknown as Editor, { node: group(), pos: 5 }, true);
    expect([group().attrs.keepRow, drawn()]).toEqual([true, true]);
    undo(editor.state, editor.view.dispatch);
    expect([group().attrs.keepRow, drawn()]).toEqual([null, false]);
    setKeepRow(editor as unknown as Editor, { node: group(), pos: 5 }, true);
    setKeepRow(editor as unknown as Editor, { node: group(), pos: 5 }, false);
    // As it was before anybody chose anything.
    expect([group().eq(cols(null, [p("a")], [p("b")])), drawn()]).toEqual([true, false]);
  });

  it("still makes the group anew for any other setting, and for another block", () => {
    const node = cols({ keepRow: true }, [p("a")], [p("b")]);
    const view = makeView(node);
    expect((view.dom as unknown as El).attributes).toMatchObject({ "data-columns": "", "data-keep-row": "" });
    expect(view.update!(cols({ keepRow: true, blockId: "x" }, [p("a")], [p("b")]), [], null as never)).toBe(false);
    expect(view.update!(p("a"), [], null as never)).toBe(false);
  });

  it("keeps the widths chosen on a wide screen", () => {
    const wide = (attrs: object | null) => schema.node("columns", attrs, [0.3, 0.7].map((width) => schema.node("column", { width }, [p("a")])));
    const view = makeView(wide(null));
    const style = (view.dom as unknown as El).style;
    const before = style.gridTemplateColumns;
    expect(before).toContain("0.6fr");
    view.update!(wide({ keepRow: true }), [], null as never);
    expect(style.gridTemplateColumns).toBe(before);
  });
});

describe("in the page", () => {
  it("is nothing in a page of before, also once somebody has edited there", () => {
    const older = cols(null, [p("a")], [p("b")]);
    expect(older.toJSON().attrs).toEqual({ blockId: null, keepRow: null });
    // As the shared page keeps it, before and after a change in one of its columns.
    const page = new Y.Doc();
    const content = page.getXmlFragment("default");
    prosemirrorToYXmlFragment(doc(older), content);
    const stored = () => (content.get(0) as Y.XmlElement).getAttributes();
    expect(stored()).toEqual({});
    page.transact(() => updateYFragment(page, content, doc(cols(null, [p("changed")], [p("b")])), { mapping: new Map(), isOMark: new Map() }));
    expect([content.toString().includes("changed"), stored()]).toEqual([true, {}]);
    page.transact(() => updateYFragment(page, content, doc(cols({ keepRow: true }, [p("changed")], [p("b")])), { mapping: new Map(), isOMark: new Map() }));
    expect(stored()).toEqual({ keepRow: true });
    expect(yXmlFragmentToProseMirrorRootNode(content, schema).firstChild!.attrs.keepRow).toBe(true);
  });

  it("goes along when the group is copied, in what the clipboard holds", () => {
    const { spec } = schema.nodes.columns!;
    const html = (node: Node) => (spec.toDOM!(node) as unknown as [string, Record<string, string>])[1];
    expect(html(cols({ keepRow: true }, [p("a")]))).toMatchObject({ "data-columns": "", "data-keep-row": "" });
    expect(html(cols(null, [p("a")]))).not.toHaveProperty("data-keep-row");
    const read = (attributes: string[]) => {
      const el = { hasAttribute: (name: string) => attributes.includes(name), getAttribute: (name: string) => (attributes.includes(name) ? "" : null) };
      return (spec.parseDOM![0]!.getAttrs as (el: unknown) => Record<string, unknown>)(el).keepRow ?? null;
    };
    expect([read(["data-columns", "data-keep-row"]), read(["data-columns"])]).toEqual([true, null]);
  });
});

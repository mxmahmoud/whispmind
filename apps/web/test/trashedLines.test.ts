import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSchema, Node as TiptapNode, type Editor } from "@tiptap/core";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { Node } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { Decoration, DecorationSet } from "@tiptap/pm/view";
import StarterKit from "@tiptap/starter-kit";
import type { InTrash } from "@whispmind/shared";

// Lines of a page that lead to pages in the trash: which these are, how they are drawn, and that all of it leaves the text alone.

const { mouse } = vi.hoisted(() => ({ mouse: { used: true } }));
vi.mock("../src/lib/mobile", () => ({ focusOnOpen: () => mouse.used }));

import { drawnAlike, linkSpecOf, openLines, removeLines, runAt, tellGone, TrashedLines, trashedRuns, type TrashedLinkSpec } from "../src/editor/trashedLines";

const PageLink = TiptapNode.create({
  name: "pageLink",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ pageId: { default: null }, title: { default: "" } }),
});
const schema = getSchema([StarterKit, TaskList, TaskItem, PageLink]);
const link = (pageId: string) => schema.node("pageLink", { pageId, title: pageId });
const p = (...content: (string | Node)[]) => schema.node("paragraph", null, content.map((one) => (typeof one === "string" ? schema.text(one) : one)));
const li = (...blocks: Node[]) => schema.node("listItem", null, blocks);
const ul = (...items: Node[]) => schema.node("bulletList", null, items);

const page = (id: string, mayRestore = true): InTrash => ({ kind: "page", title: id, icon: null, restoreId: id, mayRestore });

/** An editor as far as the lines need one: its state, and a view that takes what is sent to it. */
function edit(doc: Node, editable = true) {
  const editor = { isEditable: editable, isDestroyed: false, sent: 0, focused: 0 } as unknown as Editor & { state: EditorState; sent: number; focused: number };
  const make = (TrashedLines.config as unknown as { addProseMirrorPlugins: (this: object) => Plugin[] }).addProseMirrorPlugins;
  const plugins = make.call({ editor });
  Object.assign(editor, {
    state: EditorState.create({ doc, plugins }),
    view: {
      dispatch: (tr: Transaction) => {
        editor.sent++;
        editor.state = editor.state.apply(tr);
      },
      focus: () => void editor.focused++,
    },
  });
  const drawn = () => ((plugins[0]!.props.decorations as (this: Plugin, state: EditorState) => DecorationSet | null).call(plugins[0]!, editor.state)?.find() ?? []) as (Decoration & { type: { attrs?: { class?: string } } })[];
  return {
    editor,
    /** The classes of the lines, in order. */
    lines: () => drawn().flatMap((one) => (one.type.attrs?.class?.startsWith("trashed-line") ? [one.type.attrs.class.replaceAll("trashed-line", "").trim() || "shown"] : [])),
    /** What is left without a line where they aren't drawn, by the first text or link in it: on paper, or for this person. */
    without: (out: "" | "-out") =>
      drawn().flatMap(({ from, to, type: { attrs } }) => {
        const what = /^trashed-(part|blank)(-out)?$/.exec(attrs?.class ?? "");
        if (!what || (what[2] ?? "") !== out) return [];
        const node = editor.state.doc.nodeAt(from)!;
        expect(to).toBe(from + node.nodeSize);
        return [`${what[1]} ${node.type.name}`];
      }),
    /** What the links are told, in order. */
    links: () => drawn().flatMap((one) => ((one.spec as TrashedLinkSpec).ownLine === undefined ? [] : [one.spec as TrashedLinkSpec])),
    says: () => editor.state.doc.content.content.map((block) => block.type.name + ":" + block.textContent + (block.childCount && block.firstChild!.type === schema.nodes.pageLink ? `@${block.firstChild!.attrs.pageId as string}` : "")),
  };
}
/** Tells the editor what came of these pages, as their links do. */
async function told(editor: Editor, gone: Record<string, Parameters<typeof tellGone>[2]>) {
  for (const [id, why] of Object.entries(gone)) tellGone(editor, id, why);
  await Promise.resolve();
}
const where = (doc: Node, pageId: string) => {
  let at = -1;
  doc.descendants((node, pos) => void (at < 0 && node.type.name === "pageLink" && node.attrs.pageId === pageId && (at = pos)));
  return at;
};

beforeEach(() => void (mouse.used = true));

describe("lines that lead to pages in the trash", () => {
  it("are those with nothing but the link, and maybe a space beside it, by those right after each other", () => {
    const gone = new Map([..."abcd"].map((id) => [id, page(id)]));
    const doc = schema.node("doc", null, [p(link("a")), p(link("b"), " "), p("See ", link("c")), p(link("c"), link("d")), p(link("live")), p(link("c")), p(), p(link("d")), ul(li(p(link("a"))), li(p(link("b"))))]);
    expect(trashedRuns(doc, gone).map((run) => run.map((line) => line.pageId).join(""))).toEqual(["ab", "c", "d", "a", "b"]);
  });

  it("are drawn as one from three on, which opens and closes, and the text stays as it is", async () => {
    const doc = schema.node("doc", null, [p("Above"), p(link("a")), p(link("b")), p(link("c")), p("Ask in ", link("a"), ".")]);
    const { editor, lines, links } = edit(doc);
    expect(lines()).toEqual([]);
    await told(editor, { a: page("a"), b: page("b") });
    expect(lines()).toEqual(["shown", "shown"]);
    await told(editor, { c: page("c") });
    expect(lines()).toEqual(["shown", "-folded", "-folded"]);
    expect(links().map(({ ownLine, folds, open }) => [ownLine, folds, open])).toEqual([[true, 3, false], [true, 0, false], [true, 0, false], [false, 0, true]]);
    openLines(editor, runAt(editor.state, where(doc, "a")), true);
    expect(lines()).toEqual(["shown", "-opened", "-opened"]);
    expect(links()[0]).toMatchObject({ folds: 3, open: true, editable: true });
    openLines(editor, runAt(editor.state, where(doc, "a")), false);
    expect(lines()).toEqual(["shown", "-folded", "-folded"]);
    // Back from the trash: links like any other.
    await told(editor, { a: null, b: null, c: null });
    expect([lines(), links()]).toEqual([[], []]);
    expect(editor.state.doc.eq(doc)).toBe(true);
  });

  it("are told of all at once, and only of what is new", async () => {
    const { editor } = edit(schema.node("doc", null, [p(link("a")), p(link("b"))]));
    const [a, b] = [page("a"), page("b")];
    await told(editor, { a, b, c: null });
    expect(editor.sent).toBe(1);
    await told(editor, { a, b });
    expect(editor.sent).toBe(1);
  });

  it("are told of less often once there are many, as each time all are looked at", async () => {
    const ids = Array.from({ length: 1000 }, (_, i) => `p${i}`);
    const { editor, links } = edit(schema.node("doc", null, ids.map((id) => p(link(id)))));
    vi.useFakeTimers();
    try {
      // Each answer of the server comes by itself.
      for (const id of ids) {
        await told(editor, { [id]: page(id) });
        await vi.advanceTimersByTimeAsync(5);
      }
      await vi.advanceTimersByTimeAsync(1000);
      expect(editor.sent).toBeLessThan(80);
      expect(links()[0]!.folds).toBe(1000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("have a link drawn again only when it is to be drawn otherwise, and not with each letter that is typed", async () => {
    const doc = schema.node("doc", null, [p(link("a")), p(link("b")), p(link("c")), p("Below")]);
    const { editor, links } = edit(doc);
    await told(editor, { a: page("a"), b: page("b"), c: page("c") });
    const before = links();
    editor.view.dispatch(editor.state.tr.insertText("!", doc.content.size - 1));
    const typed = links();
    expect(typed[0]).not.toBe(before[0]);
    expect(typed.map((spec, i) => drawnAlike(before[i], spec))).toEqual([true, true, true]);
    // The first of them says how many they are, and whether all can be brought back.
    await told(editor, { b: page("b", false) });
    expect([before[0]!.restorable, links()[0]!.restorable]).toEqual([true, false]);
    expect(links().map((spec, i) => drawnAlike(before[i], spec))).toEqual([false, true, true]);
    expect([drawnAlike(undefined, undefined), drawnAlike(before[0], undefined), drawnAlike(undefined, before[0])]).toEqual([true, false, false]);
    expect([linkSpecOf([{ spec: {} }]), linkSpecOf([{ spec: {} }, { spec: before[0] }])]).toEqual([undefined, before[0]]);
  });

  it("open while the cursor stands in one that nobody would see", async () => {
    const doc = schema.node("doc", null, [p(link("a")), p(link("b")), p(link("c")), p("Below")]);
    const { editor, lines } = edit(doc);
    await told(editor, { a: page("a"), b: page("b"), c: page("c") });
    const put = (at: number) => editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at)));
    put(where(doc, "b"));
    expect(lines()).toEqual(["shown", "-opened", "-opened"]);
    put(doc.content.size - 2);
    expect(lines()).toEqual(["shown", "-folded", "-folded"]);
  });

  it("aren't there for whoever can neither restore the page nor write", async () => {
    const doc = schema.node("doc", null, [p(link("a")), p(link("b")), p(link("c")), p(link("d")), p("Ask in ", link("a"), ".")]);
    const reader = edit(doc, false);
    await told(reader.editor, { a: page("a", false), b: page("b"), c: page("c", false), d: "deleted" });
    expect(reader.lines()).toEqual(["-out", "shown", "-out", "-out"]);
    expect(reader.links().at(-1)).toMatchObject({ ownLine: false, editable: false });
    const writer = edit(doc);
    await told(writer.editor, { a: page("a", false), b: page("b", false), c: page("c", false), d: "deleted" });
    // One that was deleted for good is no page in the trash.
    expect(writer.lines()).toEqual(["shown", "-folded", "-folded", "shown"]);
  });

  it("stay as they are where the server doesn't say why there is nothing", async () => {
    const { editor, lines } = edit(schema.node("doc", null, [p(link("a")), p(link("b")), p(link("c"))]));
    await told(editor, { a: "unknown", b: "unknown", c: "unknown" });
    expect(lines()).toEqual([]);
  });
});

describe("what holds nothing but such lines", () => {
  const li2 = (...blocks: Node[]) => schema.node("taskItem", null, blocks);
  const quote = (...blocks: Node[]) => schema.node("blockquote", null, blocks);

  it("goes with them where it is the part of a list, however deep, and keeps an empty line elsewhere, for readers and on paper", async () => {
    const doc = schema.node("doc", null, [
      ul(li(p(link("a"))), li(p("Kept"))),
      ul(li(p(link("a")), ul(li(p(link("b")))))),
      schema.node("taskList", null, [li2(p(link("a"))), li2(p("Kept"))]),
      ul(li(p(link("a")), ul(li(p("Kept"))))),
      quote(p(link("a")), p(link("b"))),
      quote(p("Kept"), p(link("a"))),
      quote(ul(li(p(link("a"))))),
      p(link("a")),
      ul(li(p("See ", link("a")))),
    ]);
    const all = ["part listItem", "part bulletList", "part listItem", "part bulletList", "part listItem", "part taskItem", "blank paragraph", "blank paragraph", "blank bulletList", "part bulletList", "part listItem"];
    const reader = edit(doc, false);
    expect(reader.without("-out")).toEqual([]);
    await told(reader.editor, { a: page("a", false), b: "deleted" });
    expect([reader.without("-out").sort(), reader.without("").sort()]).toEqual([[...all].sort(), [...all].sort()]);
    // Whoever writes here sees each of the lines. On paper they aren't there for them either.
    const writer = edit(doc);
    await told(writer.editor, { a: page("a"), b: "deleted" });
    expect([writer.without("-out"), writer.without("").sort()]).toEqual([[], [...all].sort()]);
    // One that a reader may restore stays, and its item with it.
    const some = edit(doc, false);
    await told(some.editor, { a: page("a"), b: page("b", false) });
    expect(some.without("-out").sort()).toEqual(["part bulletList", "part listItem"]);
  });
});

describe("taking such lines out", () => {
  const doc = schema.node("doc", null, [p("Above"), p(link("a")), p(link("b"), " "), p(link("c")), p("Below"), ul(li(p(link("d"))), li(p("Kept")))]);

  it("is an edit like any other: all of them, or one", async () => {
    const all = edit(doc);
    await told(all.editor, { a: page("a"), b: page("b"), c: page("c") });
    removeLines(all.editor, runAt(all.editor.state, where(doc, "b")));
    expect(all.says()).toEqual(["paragraph:Above", "paragraph:Below", "bulletList:Kept"]);
    // Ctrl+Z goes to the text then, but no keyboard comes up on a phone.
    expect(all.editor.focused).toBe(1);
    mouse.used = false;
    const one = edit(doc);
    await told(one.editor, { a: page("a"), b: page("b"), c: page("c") });
    removeLines(one.editor, [runAt(one.editor.state, where(doc, "b"))[1]!]);
    expect(one.says()).toEqual(["paragraph:Above", "paragraph:@a", "paragraph:@c", "paragraph:Below", "bulletList:Kept"]);
    expect(one.editor.focused).toBe(0);
  });

  it("takes the item of a list along, and leaves a page its empty line", async () => {
    const list = edit(doc);
    await told(list.editor, { d: page("d") });
    removeLines(list.editor, runAt(list.editor.state, where(doc, "d")));
    expect(list.editor.state.doc.lastChild!.childCount).toBe(1);
    expect(list.says().at(-1)).toBe("bulletList:Kept");
    const alone = edit(schema.node("doc", null, [p(link("a"))]));
    await told(alone.editor, { a: page("a") });
    removeLines(alone.editor, runAt(alone.editor.state, 1));
    expect(alone.says()).toEqual(["paragraph:"]);
  });
});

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

import { openLines, removeLines, runAt, tellGone, TrashedLines, trashedRuns, type TrashedLinkSpec } from "../src/editor/trashedLines";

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
    lines: () => drawn().flatMap((one) => (one.type.attrs?.class ? [one.type.attrs.class.replaceAll("trashed-line", "").trim() || "shown"] : [])),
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

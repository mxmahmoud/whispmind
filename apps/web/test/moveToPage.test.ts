import { describe, expect, it, vi } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import type { Node } from "@tiptap/pm/model";
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import { blocksToMove, linksTo, MoveToPage, moveToPageKey, removeMoved, takeOffMoved, targetPage } from "../src/editor/moveToPage";

// Error messages show in the app's dialogs, which draw in a page these tests don't have.
vi.mock("../src/lib/confirm", () => ({ showAlert: vi.fn() }));

// The page link as the editor knows it (without its view).
const PageLink = TiptapNode.create({
  name: "pageLink",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ pageId: { default: null }, title: { default: "" } }),
});
const schema = getSchema([StarterKit, TaskList, TaskItem, PageLink]);
const p = (text: string) => schema.node("paragraph", null, text ? [schema.text(text)] : []);
const link = (pageId: string) => schema.node("paragraph", null, [schema.node("pageLink", { pageId, title: "Sous-page" })]);
const li = (text: string) => schema.node("listItem", null, [p(text)]);
const ul = (...items: string[]) => schema.node("bulletList", null, items.map(li));
const doc = (...blocks: Node[]) => schema.node("doc", null, blocks);

/** Where the index-th block of the page starts. */
const at = (d: Node, index: number) => {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += d.child(i).nodeSize;
  return pos;
};
const texts = (nodes: Node[] | null) => nodes?.map((n) => `${n.type.name}:${n.textContent}`);
const blocks = (d: Node) => [...Array(d.childCount).keys()].map((i) => d.child(i));

describe("moving blocks to another page", () => {
  it("takes the dragged blocks as they are", () => {
    const d = doc(p("a"), p("b"), p("c"), link("sub"));
    expect(texts(blocksToMove(d, at(d, 0), at(d, 2)))).toEqual(["paragraph:a", "paragraph:b"]);
  });

  it("puts items of a list in a list like theirs", () => {
    const d = doc(ul("x", "y", "z"), link("sub"));
    // The second and third items.
    const from = 1 + li("x").nodeSize;
    const to = d.child(0).nodeSize - 1;
    const nodes = blocksToMove(d, from, to);
    expect(texts(nodes)).toEqual(["bulletList:yz"]);
    expect(nodes![0].childCount).toBe(2);
  });

  it("takes nothing from an empty range", () => {
    const d = doc(p("a"));
    expect(blocksToMove(d, 1, 1)).toBeNull();
  });

  it("knows the line holding the link itself", () => {
    const d = doc(p("a"), link("sub"));
    expect(linksTo(blocksToMove(d, at(d, 0), at(d, 2))!, "sub")).toBe(true);
    expect(linksTo(blocksToMove(d, at(d, 0), at(d, 1))!, "sub")).toBe(false);
    expect(linksTo(blocksToMove(d, at(d, 1), at(d, 2))!, "other")).toBe(false);
  });

  it("sends blocks only to another page, named by a page id", () => {
    const to = (pageLink?: string) => targetPage({ dataset: { pageLink } }, "here");
    expect(to("0b7d9f2e-5c1a-4f8e-9d3b-2a6c8e1f4b70")).toBe("0b7d9f2e-5c1a-4f8e-9d3b-2a6c8e1f4b70");
    expect(to("here")).toBeNull();
    expect(to("")).toBeNull();
    expect(to(undefined)).toBeNull();
    expect(targetPage(null, "here")).toBeNull();
    // Not a page id: the address it would make leads elsewhere.
    expect(to("..")).toBeNull();
    expect(to("../workspaces/x")).toBeNull();
    expect(to("x?y=1")).toBeNull();
  });

  it("takes the blocks off the page once moved, and a list left empty with them", () => {
    const d = doc(p("a"), p("b"), link("sub"));
    const state = EditorState.create({ doc: d, schema });
    const after = state.apply(removeMoved(state, { from: at(d, 0), to: at(d, 2) }));
    expect(texts([...Array(after.doc.childCount).keys()].map((i) => after.doc.child(i)))).toEqual(["paragraph:"]);
    expect(after.doc.child(0).child(0).type.name).toBe("pageLink");

    const list = doc(p("a"), ul("x", "y"), link("sub"));
    const s2 = EditorState.create({ doc: list, schema });
    const items = { from: at(list, 1) + 1, to: at(list, 2) - 1 };
    const next = s2.apply(removeMoved(s2, items));
    expect(next.doc.childCount).toBe(2);
    expect(next.doc.child(0).textContent).toBe("a");
  });

  it("takes the blocks off once moved only while they are still on the page", () => {
    const plugin = (MoveToPage.config.addProseMirrorPlugins as unknown as () => Plugin[]).call({ options: { pageId: "here" } })[0]!;
    const view = (state: EditorState, isDestroyed = false) => ({
      state,
      isDestroyed,
      dispatch(tr: Transaction) {
        this.state = this.state.apply(tr);
      },
    });
    const d = doc(p("a"), p("b"), link("sub"));
    const start = EditorState.create({ doc: d, plugins: [plugin] });
    // "a" is on its way to the other page.
    const pending = start.apply(start.tr.setMeta(moveToPageKey, { moving: { from: at(d, 0), to: at(d, 1) } }));

    // Edits made meanwhile, here or by someone else (the collaboration binding replaces only the blocks that changed).
    const edited = pending.apply(pending.tr.replaceWith(at(d, 1), at(d, 2), p("b!")).insert(0, p("new")));
    const v = view(edited);
    expect(takeOffMoved(v)).toBe(true);
    expect(texts(blocks(v.state.doc))).toEqual(["paragraph:new", "paragraph:b!", "paragraph:"]);
    expect(moveToPageKey.getState(v.state)?.moving).toBeNull();

    // The whole page replaced at once (the binding's last resort): where they are is lost, so they stay.
    const replaced = pending.apply(pending.tr.replaceWith(0, pending.doc.content.size, d.content));
    expect(moveToPageKey.getState(replaced)?.moving).toBeNull();
    const kept = view(replaced);
    expect(takeOffMoved(kept)).toBe(false);
    expect(kept.state.doc.childCount).toBe(3);

    // The page was left before the other one had them.
    expect(takeOffMoved(view(pending, true))).toBe(false);
  });
});

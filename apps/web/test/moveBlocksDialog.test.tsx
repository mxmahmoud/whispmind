import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import type { PageSummary } from "@whispmind/shared";

// "Move to…" in the menu of blocks: the pages it offers, what it sends, and the blocks it means while others go on writing.

const sent = vi.hoisted(() => [] as { path: string; body: Record<string, unknown> }[]);
const alerts = vi.hoisted(() => [] as string[]);
const server = vi.hoisted(() => ({ refuses: null as Error | null }));
vi.hoisted(() => {
  // The editor's modules and the shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, { body }: { body: Record<string, unknown> }) => {
    sent.push({ path, body });
    if (server.refuses) throw server.refuses;
    return { ok: true };
  },
}));
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void alerts.push(message) }));

import { baseExtensions } from "../src/editor/extensions";
import { MoveBlocksDialog } from "../src/editor/MoveBlocksDialog";
import { MoveToPage } from "../src/editor/moveToPage";
import { FakeDocument, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

const p = (text: string, attrs: object = {}): JSONContent => ({ type: "paragraph", attrs, content: [{ type: "text", text }] });
const page = (id: string, title: string, kind = "page") => ({ id, title, kind, icon: null, parentId: null, workspaceId: "w1", position: 0 }) as unknown as PageSummary;
const PAGES = [page("here", "This page"), page("rota", "Rota"), page("pool", "Pool"), page("rooms", "Rooms", "database"), page("keys", "Schlüssel")];
let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
let editor: Editor;
let closed: number;

beforeEach(async () => {
  doc = new FakeDocument();
  sent.length = alerts.length = closed = 0;
  server.refuses = null;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  editor.destroy();
  vi.unstubAllGlobals();
});

/** The dialog for the blocks from the first to the last of these. */
async function open(content: JSONContent[], first: number, last = first) {
  editor = new Editor({ element: null, content: { type: "doc", content }, extensions: [...baseExtensions({ collaborative: false, plugins: [] }), MoveToPage.configure({ pageId: "here" })] });
  const at = (index: number) => [...Array(index).keys()].reduce((pos, i) => pos + editor.state.doc.child(i).nodeSize, 0);
  await act(async () => root.render(<MoveBlocksDialog editor={editor} pageId="here" pages={PAGES} range={{ from: at(first), to: at(last + 1) }} onClose={() => void closed++} />));
}
const offered = () => doc.body.querySelector("[data-move-blocks]")!.querySelectorAll("button").map((b) => b.textContent.trim());
const field = () => propsOf(doc.body.querySelector("input")!);
const search = (value: string) => act(async () => void field().onChange({ target: { value } }));
const text = () => editor.state.doc.textBetween(0, editor.state.doc.content.size, "|");

describe("Move to… for blocks", () => {
  it("offers the pages of the space, without this one, databases and pages that the blocks lead to", async () => {
    await open([p("a"), { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: "rota", title: "Rota" } }] }, p("b")], 0, 2);
    expect(offered()).toEqual(["Pool", "Schlüssel"]);
    await search("schlussel");
    expect(offered()).toEqual(["Schlüssel"]);
    await search("nothing like it");
    expect(offered()).toEqual([]);
  });

  it("sends the blocks with the page they come from", async () => {
    await open([p("a", { blockId: "A" }), p("b")], 0);
    await act(async () => press(doc.body.querySelectorAll("button").find((b) => b.textContent.trim() === "Pool")));
    await settled();
    expect(closed).toBe(1);
    expect(sent).toMatchObject([{ path: "/pages/pool/content", body: { movedFrom: "here", beforeBlankLine: true, content: { content: [{ type: "paragraph", attrs: { blockId: "A" } }] } } }]);
  });

  it("takes the first page found with Enter, and the blocks where they are by then", async () => {
    await open([p("a"), p("b"), p("c")], 1);
    // Somebody writes a line above them, and goes on in the block itself.
    act(() => editor.view.dispatch(editor.state.tr.insert(0, editor.schema.nodeFromJSON(p("new")))));
    act(() => editor.view.dispatch(editor.state.tr.insertText("!", editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize + 2)));
    expect(text()).toContain("new|a|b!|c");
    await search("ro");
    let kept = false;
    await act(async () => void field().onKeyDown({ key: "Enter", repeat: false, nativeEvent: {}, preventDefault: () => (kept = true) }));
    await settled();
    expect(kept).toBe(true);
    expect(sent.map(({ path, body }) => [path, (body.content as { content: JSONContent[] }).content[0]!.content![0]!.text])).toEqual([["/pages/rota/content", "b!"]]);
  });

  it("closes when the blocks are gone", async () => {
    await open([p("a"), p("b")], 0);
    act(() => editor.view.dispatch(editor.state.tr.delete(0, editor.state.doc.child(0).nodeSize)));
    expect(closed).toBe(1);
    expect(sent).toEqual([]);
  });

  it("leaves the blocks and says why when the page can't take them", async () => {
    server.refuses = new Error("This page is locked.");
    await open([p("a"), p("b")], 0);
    await search("pool");
    await act(async () => void field().onKeyDown({ key: "Enter", repeat: false, nativeEvent: {}, preventDefault: () => {} }));
    await settled();
    expect(text()).toContain("a|b");
    expect(alerts).toEqual(["The blocks couldn't be moved to this page. This page is locked."]);
  });
});

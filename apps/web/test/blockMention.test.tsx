import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NodeViewProps } from "@tiptap/react";

// A reference to a block: a link to one that is pasted by itself becomes it, and it shows the block's text to those who may read it.

const server = vi.hoisted(() => ({ answer: null as unknown, asked: [] as string[] }));
vi.hoisted(() => {
  // The editor's modules and the shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
/** What draws the node in the page, as the editor is given it. */
const views = vi.hoisted(() => [] as unknown[]);
vi.mock("@tiptap/react", async (original) => ({
  ...(await original<object>()),
  NodeViewWrapper: ({ as: Tag = "span", ...props }: { as?: "span" }) => <Tag {...props} />,
  ReactNodeViewRenderer: (view: unknown) => (views.push(view), () => ({})),
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    server.asked.push(path);
    if (server.answer instanceof Error) throw server.answer;
    return { block: server.answer };
  },
}));

import { BlockMention, blockOfAddress } from "../src/editor/blockMention";
import { baseExtensions } from "../src/editor/extensions";
import { ApiError } from "../src/lib/api";
import { FakeDocument } from "./fakeDom";
import { settled } from "./settled";

const HERE = "https://wiki.example.org";
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (words: string): JSONContent => ({ type: "text", text: words });

describe("a link to a block as it is pasted", () => {
  let editor: Editor;
  beforeEach(() => void vi.stubGlobal("window", Object.assign(new EventTarget(), { location: { origin: HERE } })));
  afterEach(() => {
    editor?.destroy();
    vi.unstubAllGlobals();
  });
  /** Pastes a text at the end of the first line (or over `marked` letters before it); whether it was taken for a reference. */
  function paste(words: string, { content = [p(text("See "))], marked = 0, shiftKey = false, publicToken = undefined as string | undefined } = {}) {
    editor = new Editor({ element: null, content: { type: "doc", content }, extensions: baseExtensions({ collaborative: false, plugins: [], publicToken }) });
    const end = editor.state.doc.firstChild!.nodeSize - 1;
    editor.commands.setTextSelection({ from: end - marked, to: end });
    const plugin = editor.extensionManager.plugins.find((one) => (one as unknown as { key: string }).key.startsWith("blockMentionPaste"));
    const view = { get state() { return editor.state; }, dispatch: (tr: never) => editor.view.dispatch(tr), input: { shiftKey } };
    return !!(plugin?.props.handlePaste as unknown as (view: object, event: object) => boolean)?.(view, { clipboardData: { getData: () => words } });
  }
  const line = () => editor.getJSON().content![0]!.content;

  it("becomes a reference with the ids alone", () => {
    expect(paste(`${HERE}/page/p1#block-b1\n`)).toBe(true);
    expect(line()).toEqual([text("See "), { type: "blockMention", attrs: { target: "b1", pageId: "p1" } }, text(" ")]);
  });

  it.each([
    ["a link to a page", `${HERE}/page/p1`],
    ["one to a task", `${HERE}/page/p1#task-3`],
    ["one of another site", "https://example.org/page/p1#block-b1"],
    ["one of a site that begins like this one", `${HERE}.example.com/page/p1#block-b1`],
    ["one with more to it", `${HERE}/page/p1?peek=p2#block-b1`],
    ["one among words", `Look: ${HERE}/page/p1#block-b1`],
    ["two of them", `${HERE}/page/p1#block-b1\n${HERE}/page/p1#block-b2`],
    ["another way to it", `${HERE}/page/../admin#block-b1`],
  ])("stays what it is when it is %s", (_, words) => {
    expect(paste(words)).toBe(false);
    expect(blockOfAddress(words, HERE)).toBeNull();
  });

  it("stays a link over marked text, in code, with Shift, and on a public page", () => {
    const link = `${HERE}/page/p1#block-b1`;
    expect(paste(link, { marked: 3 })).toBe(false);
    expect(paste(link, { content: [{ type: "codeBlock", content: [text("x")] }] })).toBe(false);
    expect(paste(link, { shiftKey: true })).toBe(false);
    expect(paste(link, { publicToken: "t" })).toBe(false);
  });
});

describe("a reference in a page", () => {
  let doc: FakeDocument;
  let root: { render: (node: ReactNode) => void; unmount: () => void };
  beforeEach(async () => {
    doc = new FakeDocument();
    server.asked = [];
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, location: { origin: HERE } }));
    vi.stubGlobal("HTMLElement", class {});
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
  async function draw(answer: unknown, attrs: object = { target: "b1", pageId: "p1" }) {
    server.answer = answer;
    views.length = 0;
    (BlockMention.config.addNodeView as unknown as (this: object) => unknown).call({ options: { live: true } });
    const View = views[0] as (props: NodeViewProps) => ReactNode;
    await act(async () =>
      root.render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <View {...({ node: { attrs } } as unknown as NodeViewProps)} />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    await settled();
    const link = doc.body.querySelector("a");
    return [doc.body.textContent.trim(), link?.getAttribute("href") ?? null];
  }
  const block = { pageId: "p2", blockId: "b1", pageTitle: "Rota", pageIcon: null, text: "Keys are in the left drawer", type: "paragraph" };

  it("shows the block's text and leads to where it is now", async () => {
    expect(await draw(block)).toEqual(["↗ Keys are in the left drawer", "/page/p2#block-b1"]);
    expect(server.asked).toEqual(["/blocks/b1/preview?page=p1"]);
  });

  it("shows the title of its page for a block without text", async () => {
    expect((await draw({ ...block, text: "", type: "image" }))[0]).toBe("↗ Rota");
  });

  it("says that it isn't found, and leads nowhere, to whoever can't read it", async () => {
    expect(await draw(new ApiError(404, "not_found", "Not found"))).toEqual(["Block not found", null]);
    expect(await draw(block, { target: null, pageId: null })).toEqual(["Block not found", null]);
  });

  it("is not found, and nothing is asked, when a page holds something else than ids", async () => {
    for (const attrs of [{ target: "../../auth/me?x=", pageId: "p1" }, { target: "b1", pageId: "../admin" }, { target: 7, pageId: "p1" }]) expect(await draw(block, attrs)).toEqual(["Block not found", null]);
    expect(server.asked).toEqual([]);
    const [, html] = (BlockMention.config.renderHTML as unknown as (this: object, of: object) => [string, Record<string, unknown>]).call({ options: { hrefFor: (id: string) => `/page/${id}` } }, { node: { attrs: { target: "b1", pageId: "../admin" } }, HTMLAttributes: {} });
    expect([html.href, html["data-page"]]).toEqual([undefined, ""]);
  });

  it("stays a link when the server can't be asked", async () => {
    expect(await draw(new ApiError(503, "internal", "Away"))).toEqual(["↗ Linked block", "/page/p1#block-b1"]);
  });
});

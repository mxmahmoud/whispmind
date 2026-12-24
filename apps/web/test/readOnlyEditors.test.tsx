import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor, type Extensions } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import { atLeast } from "@whispmind/shared";

// The editors of a page and of a synced block, with the extensions that each of them really gets: for somebody who may
// only read, neither changes the shared document by itself. What the guard does is in readOnlyDocument.test.ts; here it
// is that both have it.

const editors = vi.hoisted(() => {
  // The editor's modules and the shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  /** What the editors on the page were made with. */
  return { made: [] as { editable: boolean; extensions: unknown[] }[] };
});

vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));
vi.mock("@tiptap/react", async (original) => {
  const { tiptap } = await import("./liveStandIn");
  const useEditor = (options: Parameters<typeof tiptap.useEditor>[0]) => {
    editors.made.push(options);
    return tiptap.useEditor(options);
  };
  return { ...(await original<object>()), ...tiptap, useEditor };
});
vi.mock("@tiptap/react/menus", () => ({ BubbleMenu: () => null }));
vi.mock("../src/editor/BlockHandle", () => ({ BlockHandle: () => null }));
vi.mock("../src/editor/MobileToolbar", () => ({ MobileToolbar: () => null }));
vi.mock("../src/plugins/PanelHost", () => ({ EditorPanelSource: () => null }));
vi.mock("../src/plugins/SelectionMenus", () => ({ PluginSelectionButtons: () => null }));
vi.mock("../src/plugins/registry", async (original) => ({ ...(await original<object>()), usePlugins: (await import("./liveStandIn")).usePlugins }));

import { PageEditor } from "../src/editor/PageEditor";
import { SyncedBlockView } from "../src/editor/SyncedBlockView";
import { usePage } from "../src/lib/queries";
import { draw, server, setup, takesInput, teardown } from "./liveStandIn";

function Page() {
  const page = usePage("p1").data;
  return page ? <PageEditor page={page} canEdit={atLeast(page.role, "editor")} /> : null;
}
function Block() {
  const props = { node: { attrs: { sourceId: "p1" } }, extension: { options: { pageId: "p0", ancestors: [], pdfPreview: false } }, editor: { isEditable: true }, updateAttributes: () => {}, getPos: () => 0 };
  return <SyncedBlockView {...(props as unknown as Parameters<typeof SyncedBlockView>[0])} />;
}

/** The blocks of a document that ends with a table, after the editor on the page had its say about it. */
async function blocksIn(shown: ReactElement) {
  await draw(shown);
  const { editable, extensions } = editors.made.at(-1)!;
  expect(takesInput()).toBe(editable);
  const paragraph = { type: "paragraph", content: [{ type: "text", text: "Ideas" }] };
  const table = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [paragraph] }] }] };
  const editor = new Editor({ element: null, editable, content: { type: "doc", content: [table] }, extensions: extensions as Extensions });
  const state = EditorState.create({ doc: editor.state.doc, plugins: editor.extensionManager.plugins });
  const after = state.apply(state.tr.insertText("More ", 4));
  return { blocks: after.doc.content.content.map((node) => node.type.name), text: after.doc.textContent };
}

beforeEach(() => {
  editors.made.length = 0;
  setup();
});
afterEach(teardown);

describe.each([
  ["a page", <Page />],
  ["a synced block", <Block />],
])("the editor of %s", (_, shown) => {
  it("changes nothing by itself for somebody who may only read", async () => {
    server.role = "viewer";
    expect(await blocksIn(shown)).toEqual({ blocks: ["table"], text: "Ideas" });
  });

  it("does for somebody who may edit", async () => {
    expect((await blocksIn(shown)).text).toBe("More Ideas");
  });
});

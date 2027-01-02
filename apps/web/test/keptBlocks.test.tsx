import { act, useEffect, useState, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { Editor, type AnyExtension, type JSONContent } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { prosemirrorJSONToYXmlFragment, ySyncPluginKey, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { atLeast, setLocaleResolver, t, type ClientPluginInfo } from "@whispmind/shared";

// Blocks in a page that the app doesn't know: of a plugin that isn't installed, or of a newer version. The editor used to take them
// out of the shared page for everybody. The editors are the real ones, joined to their document as in a page, but without a view.

const editors = vi.hoisted(() => {
  // The editor's modules and the shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  /** What the editors on the page were made with. */
  return { made: [] as { editable: boolean; extensions: unknown[] }[] };
});

const { alerts } = vi.hoisted(() => ({ alerts: [] as string[] }));
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void alerts.push(message) }));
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
import { draw, pass, server, setup, teardown } from "./liveStandIn";

const para = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const PLUGIN = { type: "plugin_acme__note", attrs: { data: '{"text":"Boats"}' } };
const NEWER = { type: "outline", attrs: { depth: 2 }, content: [para("Within"), para("Too")] };
const NESTED = { type: "nestedBlock", content: [para("Above"), para("Under"), { type: "nestedBlock", content: [para("Deeper"), para("Deepest")] }] };
const tableWith = (colwidth: unknown): JSONContent => ({
  type: "table",
  content: [{ type: "tableRow", content: ["tableHeader", "tableCell"].map((type) => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth }, content: [para("Cell")] })) }],
});
const MARKED: JSONContent = { type: "paragraph", content: [{ type: "text", text: "Plain " }, { type: "text", text: "spoken", marks: [{ type: "whisper", attrs: { how: "low" } }] }] };

/** A shared document with these blocks, as another app wrote them. */
function sharedWith(...content: JSONContent[]): Y.Doc {
  const doc = new Y.Doc();
  write(doc, ...content);
  return doc;
}
function write(doc: Y.Doc, ...content: JSONContent[]) {
  const add = (parent: Y.XmlFragment, nodes: JSONContent[]) => {
    for (const node of nodes) {
      if (node.type === "text") {
        const at = parent.length ? parent.get(parent.length - 1) : null;
        const text = at instanceof Y.XmlText ? at : new Y.XmlText();
        if (text !== at) parent.push([text]);
        text.insert(text.length, node.text!, Object.fromEntries((node.marks ?? []).map((m) => [m.type, m.attrs ?? {}])));
        continue;
      }
      const el = new Y.XmlElement(node.type!);
      parent.push([el]);
      for (const [name, value] of Object.entries(node.attrs ?? {})) el.setAttribute(name, value as string);
      add(el, node.content ?? []);
    }
  };
  doc.transact(() => add(doc.getXmlFragment("default"), content), "another app");
}
const contentOf = (doc: Y.Doc) => yXmlFragmentToProsemirrorJSON(doc.getXmlFragment("default")).content as JSONContent[];
const kinds = (doc: Y.Doc) => contentOf(doc).map((node) => node.type);

/** Joins an editor with these extensions to the document they name, as the library does once it has a view. */
function join(extensions: AnyExtension[], editable = true) {
  const editor = new Editor({ element: null, editable, content: { type: "doc", content: [{ type: "paragraph" }] }, extensions });
  const plugins = editor.extensionManager.plugins;
  const sync = plugins.find((p) => p.spec.key === ySyncPluginKey) as Plugin;
  let shown: { update?: (view: EditorView, before: EditorState) => void; destroy?: () => void } = {};
  const view = {
    state: EditorState.create({ schema: editor.schema, plugins }),
    hasFocus: () => false,
    dispatch(tr: Transaction) {
      const before = this.state;
      this.state = this.state.apply(tr);
      shown.update?.(this as unknown as EditorView, before);
    },
  };
  shown = sync.spec.view!(view as unknown as EditorView);
  // The first change that the library makes comes before it says so here.
  return {
    schema: editor.schema,
    isDestroyed: false,
    get state() {
      return view.state;
    },
    text: () => view.state.doc.textBetween(0, view.state.doc.content.size, "|"),
    type: (words: string, at = 1) => view.dispatch(view.state.tr.insertText(words, at)),
    takesInput: () => sync.props.editable!.call(sync, view.state),
    destroy: () => shown.destroy?.(),
  };
}

function Page() {
  const page = usePage("p1").data;
  return page ? <PageEditor page={page} canEdit={atLeast(page.role, "editor")} /> : null;
}
function Block() {
  const props = { node: { attrs: { sourceId: "p1" } }, extension: { options: { pageId: "p0", ancestors: [], pdfPreview: false } }, editor: { isEditable: true }, updateAttributes: () => {}, getPos: () => 0 };
  return <SyncedBlockView {...(props as unknown as Parameters<typeof SyncedBlockView>[0])} />;
}

beforeEach(() => {
  editors.made.length = 0;
  setup();
  setLocaleResolver(() => "en");
});
afterEach(teardown);

describe.each<[string, ReactElement]>([
  ["a page", <Page />],
  ["a synced block", <Block />],
])("the editor of %s", (_, shown) => {
  it.each(["editor", "viewer"] as const)("deletes no block or word that it doesn't know, opened by a person who is %s", async (role) => {
    server.role = role;
    await draw(shown);
    const { extensions, editable } = editors.made.at(-1)!;
    const { document } = (extensions as { name: string; options: { document: Y.Doc } }[]).find((e) => e.name === "collaboration")!.options;
    const before = [para("First"), PLUGIN, NEWER, NESTED, MARKED, para("Last")];
    act(() => write(document, ...before));
    const editor = join(extensions as AnyExtension[], editable);
    expect(contentOf(document)).toEqual(before);
    // Nor as others go on writing.
    act(() => write(document, para("More")));
    expect(contentOf(document)).toEqual([...before, para("More")]);
    editor.destroy();
  });
});

// Apps before 6.8.0 know three levels of headings, and open such a page all the same: no kind of block is new to them.
it("a heading of the fourth level stays one when an app that knows only three changes the line below it", () => {
  const heading = { type: "heading", attrs: { level: 4 }, content: [{ type: "text", text: "Opening hours" }] };
  const doc = sharedWith(heading, para("Mondays"));
  const editor = join([StarterKit.configure({ undoRedo: false, heading: { levels: [1, 2, 3] } }), Collaboration.configure({ document: doc })]);
  expect(editor.state.doc.child(0).attrs.level).toBe(4);
  editor.type("Not on ", editor.state.doc.child(0).nodeSize + 1);
  editor.type("The ");
  expect(contentOf(doc)).toEqual([{ ...heading, content: [{ type: "text", text: "The Opening hours" }] }, para("Not on Mondays")]);
  editor.destroy();
});

describe("what keeps the blocks of a page", () => {
  type Joined = ReturnType<typeof join>;
  let editor: Joined;
  let says: string[] = [];
  /** The list of plugins comes again, as after one was installed. */
  let install: (plugins: ClientPluginInfo[]) => void;
  /** An editor around the guard, made anew as the guard asks for it. */
  async function open(doc: Y.Doc, { mayEdit = true, plugins: known = [] as ClientPluginInfo[] } = {}) {
    const { useContentGuard } = await import("../src/editor/contentGuard");
    const { baseExtensions } = await import("../src/editor/extensions");
    const { ReadOnlyDocument } = await import("../src/editor/readOnlyDocument");
    says = [];
    function Guarded() {
      const [plugins, setPlugins] = useState(known);
      install = setPlugins;
      const guard = useContentGuard(doc, mayEdit, plugins);
      useEffect(() => {
        editor = join([...guard.beside(baseExtensions({ collaborative: true, plugins })), Collaboration.configure({ document: doc, ySyncOptions: guard.syncOptions }), ReadOnlyDocument], mayEdit);
        guard.editor.current = editor as unknown as Editor;
        return () => editor.destroy();
      }, [guard.extra, guard.syncOptions, guard.editor]);
      if (guard.unreadable) says.push("unreadable");
      else says.push("fine");
      return null;
    }
    await draw(<Guarded />);
    await pass(20);
  }

  it("shows a stand-in for a block of a plugin that isn't there, and the page goes on being edited around it", async () => {
    const doc = sharedWith(para("First"), PLUGIN, para("Last"));
    await open(doc);
    expect(editor.takesInput()).toBe(true);
    expect(editor.state.doc.child(1).type.name).toBe("plugin_acme__note");
    const { toDOM } = editor.schema.nodes.plugin_acme__note!.spec;
    expect(JSON.stringify(toDOM!(editor.state.doc.child(1)))).toContain("the “acme” plugin isn't installed here");
    editor.type("The ");
    expect(contentOf(doc)).toEqual([para("The First"), PLUGIN, para("Last")]);
    expect(says.at(-1)).toBe("fine");
  });

  it("does the same for a kind of block of a newer app, with what is within it, and for words in an unknown style", async () => {
    const doc = sharedWith(para("First"), NEWER, MARKED);
    await open(doc);
    expect(editor.takesInput()).toBe(true);
    expect(editor.text()).toContain("Within");
    expect(editor.text()).toContain("spoken");
    editor.type("The ");
    expect(contentOf(doc)).toEqual([para("The First"), NEWER, MARKED]);
    // In the block, too: its settings stay.
    editor.type("Right ", editor.state.doc.child(0).nodeSize + 2);
    expect(contentOf(doc)[1]).toEqual({ ...NEWER, content: [para("Right Within"), para("Too")] });
  });

  it("does so also for one that comes in while the page is open", async () => {
    const doc = sharedWith(para("First"));
    await open(doc);
    editor.type("The ");
    write(doc, PLUGIN);
    await pass(20);
    expect(kinds(doc)).toEqual(["paragraph", "plugin_acme__note"]);
    expect(editor.takesInput()).toBe(true);
    editor.type("Very ");
    expect(contentOf(doc)[0]).toEqual(para("Very The First"));
    write(doc, NEWER);
    await pass(20);
    // The empty line is the one that the editor keeps after a last block that isn't text.
    expect(contentOf(doc)).toEqual([para("Very The First"), PLUGIN, { type: "paragraph" }, NEWER]);
    expect(editor.takesInput()).toBe(true);
  });

  it("keeps what no stand-in can stand for, takes no input then and says so, until it is gone", async () => {
    // An unknown kind where only rows may be, and a name that the schema has for something else.
    const table = { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [para("Cell")] }] }, { type: "strangeRow" }] };
    for (const odd of [table, { type: "block" }]) {
      const doc = sharedWith(para("First"), odd);
      const before = contentOf(doc);
      await open(doc);
      expect(says.at(-1)).toBe("unreadable");
      expect(editor.takesInput()).toBe(false);
      editor.type("The ");
      expect(contentOf(doc)).toEqual(before);
      act(() => doc.transact(() => doc.getXmlFragment("default").delete(1, 1), "another app"));
      await pass(20);
      expect(says.at(-1)).toBe("fine");
      expect(editor.takesInput()).toBe(true);
      await teardown();
      setup();
    }
  });

  it("takes out what fits no page although it is known, as a list that two people emptied at once, and goes on", async () => {
    const doc = sharedWith(para("First"), { type: "bulletList" }, para("Last"));
    await open(doc);
    expect(contentOf(doc)).toEqual([para("First"), para("Last")]);
    expect(editor.takesInput()).toBe(true);
    editor.type("The ");
    expect(contentOf(doc)[0]).toEqual(para("The First"));
    // Also when nothing at all is left.
    doc.transact(() => doc.getXmlFragment("default").delete(0, 2), "another app");
    await pass(20);
    expect(kinds(doc)).toEqual(["paragraph"]);
    expect(editor.takesInput()).toBe(true);
  });

  it("changes nothing of that for somebody who may only read", async () => {
    const doc = sharedWith(para("First"), { type: "bulletList" }, para("Last"));
    await open(doc, { mayEdit: false });
    expect(kinds(doc)).toEqual(["paragraph", "bulletList", "paragraph"]);
    expect(editor.text()).toBe("First|Last");
    expect(says.at(-1)).toBe("fine");
  });

  it.each<[string, unknown]>([
    ["no number", [Number.NaN]],
    ["less than nothing", [-5]],
    ["a word", "120"],
  ])("keeps a table with a column whose width is %s, as pasted ones have", async (_, colwidth) => {
    const doc = sharedWith(para("First"), tableWith(colwidth), para("Last"));
    const before = contentOf(doc);
    await open(doc);
    expect(contentOf(doc)).toEqual(before);
    expect(editor.text()).toContain("Cell");
    expect(editor.takesInput()).toBe(true);
    editor.type("The ");
    expect(contentOf(doc)).toEqual([para("The First"), ...before.slice(1)]);
  });

  const ACME = [{ id: "acme", name: "Acme", enabled: false, blocks: [{ id: "note", title: "Note", defaultData: {} }] }] as unknown as ClientPluginInfo[];

  it("asks for the plugins again when it doesn't know one, and gives the block to it when it was installed since", async () => {
    const asked = vi.spyOn(QueryClient.prototype, "refetchQueries").mockResolvedValue();
    const doc = sharedWith(para("First"), PLUGIN, NEWER);
    await open(doc);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith({ queryKey: ["plugins"], exact: true });
    const isStandIn = () => JSON.stringify(editor.schema.nodes.plugin_acme__note!.spec.toDOM!(editor.state.doc.child(1))).includes("installed");
    expect(isStandIn()).toBe(true);
    act(() => install([]));
    expect(isStandIn()).toBe(true);
    act(() => install(ACME));
    await pass(20);
    expect(isStandIn()).toBe(false);
    // The other stand-in stays, and nothing of the page is lost.
    expect(contentOf(doc)).toEqual([para("First"), PLUGIN, NEWER]);
    expect(editor.takesInput()).toBe(true);
    // Not for what no plugin brings.
    asked.mockClear();
    write(doc, { type: "sketch", attrs: { size: 1 } });
    await pass(20);
    expect(editor.schema.nodes.sketch).toBeDefined();
    expect(asked).not.toHaveBeenCalled();
    asked.mockRestore();
  });

  it("leaves a block to its plugin once that is there", async () => {
    const plugins = ACME;
    const doc = sharedWith(PLUGIN);
    await open(doc, { plugins });
    expect(editor.state.doc.child(0).attrs.data).toBe(PLUGIN.attrs.data);
    expect(JSON.stringify(editor.schema.nodes.plugin_acme__note!.spec.toDOM!(editor.state.doc.child(0)))).not.toContain("installed");
  });
});

describe("a stand-in that is pasted or dropped into another page", () => {
  /** The attributes named, as far as a browser would find them in this HTML. */
  class Parser {
    parseFromString = (html: string) => ({
      querySelectorAll: (selector: string) => [...html.matchAll(new RegExp(`<\\w+ ${selector.slice(1, -1)}="([^"]*)"`, "g"))].map(([, value]) => ({ getAttribute: () => value })),
    });
  }
  const frame = (kind: string) => `<p>Before</p><div data-unknown-block="${kind}" data-attrs="{}">🧩 It stays in the page as it is.</div>`;

  it("is refused with a message where it isn't known, and pasted where it is", async () => {
    const { KeepUnknownWhole } = await import("../src/editor/foreignBlocks");
    const { baseExtensions } = await import("../src/editor/extensions");
    vi.stubGlobal("DOMParser", Parser);
    alerts.length = 0;
    const editor = new Editor({ element: null, content: { type: "doc", content: [para("First")] }, extensions: [...baseExtensions({ collaborative: false, plugins: [] }), KeepUnknownWhole] });
    const { handlePaste, handleDrop } = editor.extensionManager.plugins.find((p) => p.spec.key && String((p as unknown as { key: string }).key).startsWith("keepUnknownWhole"))!.props as unknown as Record<string, (view: object, event: object) => boolean>;
    const view = { state: editor.state };
    const data = (html: string) => ({ getData: (type: string) => (type === "text/html" ? html : "") });
    expect(handlePaste!(view, { clipboardData: data("<p>Before</p>") })).toBe(false);
    // Words about it are no block.
    expect(handlePaste!(view, { clipboardData: data('<p>data-unknown-block="x"</p>') })).toBe(false);
    expect(handlePaste!(view, { clipboardData: data(frame("paragraph")) })).toBe(false);
    expect(alerts).toEqual([]);
    expect(handlePaste!(view, { clipboardData: data(frame("plugin_acme__note")) })).toBe(true);
    expect(alerts.pop()).toBe(`${t("editor.pasteUnknown")} ${t("editor.pasteUnknownPlugin")}`);
    expect(handleDrop!(view, { dataTransfer: data(frame("outline")) })).toBe(true);
    expect(alerts).toEqual([t("editor.pasteUnknown")]);
  });

  it.each<[string, ReactElement]>([["a page", <Page />], ["a synced block", <Block />]])("is so in the editor of %s", async (_, shown) => {
    await draw(shown);
    expect((editors.made.at(-1)!.extensions as { name: string }[]).map((e) => e.name)).toContain("keepUnknownWhole");
  });
});

describe("a read-only view", () => {
  it("shows a stand-in in the place of an unknown block, and the rest as it is", async () => {
    const { viewExtensions } = await import("../src/editor/extensions");
    const content = { type: "doc", content: [para("First"), PLUGIN, NEWER, NESTED, MARKED] };
    const editor = new Editor({ element: null, editable: false, content, extensions: viewExtensions(content, { plugins: [] }) });
    expect(editor.state.doc.content.content.map((node) => node.type.name)).toEqual(["paragraph", "plugin_acme__note", "outline", "nestedBlock", "paragraph"]);
    expect(editor.state.doc.textContent).toContain("Within");
    // Nothing is made for a content that is known.
    const known = { type: "doc", content: [para("First"), NESTED] };
    expect(viewExtensions(known, { plugins: [] }).map((e) => e.name)).not.toContain("outline");
  });
});

describe("a read-only view of a table", () => {
  // As JSON the width that is no number comes from the server as null.
  it.each<[string, unknown]>([["no number", [null]], ["a word", "120"], ["one", [120]]])("shows it when the width of its columns is %s", async (_, colwidth) => {
    const { viewExtensions } = await import("../src/editor/extensions");
    const content = { type: "doc", content: [para("First"), tableWith(colwidth)] };
    const editor = new Editor({ element: null, editable: false, content, extensions: viewExtensions(content, { plugins: [] }) });
    expect(editor.state.doc.textContent).toBe("FirstCellCell");
    expect(editor.state.doc.child(1).child(0).child(1).attrs.colwidth).toEqual(colwidth);
  });
});

describe("a block indented under another one", () => {
  it("is kept through the editor and through a copy, with what is under it", async () => {
    const { baseExtensions } = await import("../src/editor/extensions");
    const editor = new Editor({ element: null, content: { type: "doc", content: [NESTED] }, extensions: baseExtensions({ collaborative: false, plugins: [] }) });
    const outline = editor.state.doc.child(0);
    expect(outline.childCount).toBe(3);
    const dom = outline.type.spec.toDOM!(outline) as unknown as [string, Record<string, unknown>, number];
    expect(dom).toMatchObject(["div", { "data-nested": "", class: "nested-block" }, 0]);
    expect(outline.type.spec.parseDOM![0]).toMatchObject({ tag: "div[data-nested]" });
    // It is in a fragment of a shared page as it is.
    const doc = new Y.Doc();
    prosemirrorJSONToYXmlFragment(editor.schema, { type: "doc", content: [NESTED] }, doc.getXmlFragment("default"));
    expect(contentOf(doc)).toEqual([NESTED]);
  });

  it("can't be made with a key, a command or the menu yet", async () => {
    const { slashItems } = await import("../src/editor/commands");
    const items = slashItems({ pageId: "p1", workspaceId: "w1", plugins: [] } as unknown as Parameters<typeof slashItems>[0])({ query: "" } as never) as { title: string }[];
    expect(JSON.stringify(items.map((item) => item.title)).toLowerCase()).not.toMatch(/nest|indent/);
  });
});

import * as React from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseRow, type PageSummary } from "@whispmind/shared";

// The Enter that ends a word typed in Japanese or Chinese is the input method's: it chooses nothing in a menu, sends no comment
// and saves no name that is only half typed. Nor does the Escape that drops such a word close what is around the field. The rule
// itself is in confirm.test.ts.

vi.hoisted(() => {
  // The shared UI components read the page as they load; the editor, reached through the row preview, too.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async () => ({
    pages: [],
    users: [],
    attachment: { filename: "plan.pdf" },
    fonts: { default: "sans", fonts: [{ id: "f1", name: "Harbour", url: null }] },
    settings: { templateGallery: true, builtinTemplates: true },
    templates: [{ id: "t1", source: "server", name: "Garden", description: "Beds and seeds", icon: null, category: null, contents: [], sourcePageId: null }],
    passkeys: [{ id: "k1", name: "Phone", createdAt: "2030-01-02T10:00:00.000Z", lastUsedAt: null, backedUp: false }],
    plugins: ["Maps", "Calendar"].map((name) => ({ id: name, name, description: "", version: "1.0.0", builtin: true, enabled: true, settings: [], values: {} })),
    broken: [],
  }),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../src/components/PageMenu", () => ({ PageMenu: ({ onRename }: { onRename: () => void }) => <button data-rename onClick={onRename} />, toElement: () => null }));
vi.mock("../src/components/SpaceMove", () => ({ DRAG_SPACE_TYPE: "space", PendingSpaceMoveDialog: () => null, readDraggedSpace: () => null }));

import { EditorState } from "@tiptap/pm/state";
import { Schema } from "@tiptap/pm/model";
import type { Editor } from "@tiptap/core";
import { ValueList } from "../src/buttons/ValueList";
import { Composer } from "../src/comments/CommentsPanel";
import { PageTree } from "../src/components/PageTree";
import { PasskeysPanel } from "../src/components/Passkeys";
import { submitOnEnter } from "../src/components/QuickCapture";
import { RowPeek } from "../src/components/RowPeek";
import { MenuButton, SidebarLayout } from "../src/components/SidebarLayout";
import { AddFilterMenu } from "../src/database/Filters";
import { RowMenu } from "../src/database/RowMenu";
import { DrawingBlockView } from "../src/editor/DrawingBlockView";
import { openSelectionPanel } from "../src/editor/selectionPanel";
import { FontsAdmin } from "../src/pages/FontsAdmin";
import { GalleryAdmin } from "../src/pages/GalleryAdmin";
import { PluginsAdmin } from "../src/pages/PluginsAdmin";
import { FileNameInput } from "../src/pdf/RenameFile";
import { PagePanels } from "../src/plugins/PagePanels";
import { FakeNode, propsOf } from "./fakeDom";
import { address, all, click, does, doc, draw, history, one, setup, teardown, type } from "./routineStandIn";

const done = vi.fn();
const nothing = () => {};
const DATA = { id: "db1", title: "Ideas", role: "full", properties: [{ id: "p_note", name: "Note", type: "text", config: {}, position: 0 }], views: [], rows: [], people: {} } as unknown as DatabaseData;
const ROW = { id: "r1", title: "Plans", icon: null, values: {}, createdAt: "2030-01-02T10:00:00.000Z", updatedAt: "2030-01-02T10:00:00.000Z" } as unknown as DatabaseRow;
const PAGE = { id: "p1", parentId: null, position: 0, title: "Plans", icon: null, kind: "page", workspaceId: "w1" } as unknown as PageSummary;
const anchor = {} as HTMLElement;

beforeEach(() => {
  setup();
  done.mockClear();
});
afterEach(teardown);

/** Every way in which a browser says that a key is the input method's. */
const COMPOSING = [{ isComposing: true, keyCode: 229 }, { isComposing: true, keyCode: 13 }, { isComposing: false, keyCode: 229 }];
const field = () => all("input, textarea")[0]!;
const named = (label: string) => all("input").find((n) => n.getAttribute("aria-label") === label)!;
/** Presses Enter in the field: what is around it hears of the key too, as in a browser. */
async function enter(native: object = { isComposing: false, keyCode: 13 }, target = field()) {
  await does(() => {
    for (let node: FakeNode | null = target; node; node = node.parentNode)
      propsOf(node).onKeyDown?.({ key: "Enter", target, currentTarget: { blur: done, form: { requestSubmit: done } }, nativeEvent: native, preventDefault: nothing, stopPropagation: nothing });
  });
}

describe("the Enter of an input method", () => {
  it.each<[string, () => Promise<void>]>([
    ["add a filter", () => draw(<AddFilterMenu anchor={anchor} data={DATA} config={{}} onClose={nothing} onAdd={done} onAdvanced={nothing} />)],
    [
      "the menu of a row",
      () => draw(<RowMenu data={DATA} rows={[ROW]} anchor={anchor} actions={{} as never} editable={false} rowHref={() => "/page/r1"} onClose={done} />),
    ],
    [
      "a comment",
      async () => {
        await draw(<Composer onSubmit={async (body) => done(body)} />);
        await does(() => propsOf(field()).onChange({ target: { value: "Looks good", selectionStart: 10 } }));
      },
    ],
    [
      "the name of a file",
      async () => {
        await draw(<FileNameInput attachmentId="a1" name="scan.pdf" onDone={done} />);
        await type(field(), "plan.pdf");
      },
    ],
    [
      "the name of a page in the sidebar",
      async () => {
        await draw(<PageTree nodes={[{ page: PAGE, children: [] }]} workspaceId="w1" editable all={[PAGE]} />);
        await click(all("button").find((b) => b.getAttribute("aria-label") === t("page.options")));
        await click(all("[data-rename]")[0]);
      },
    ],
    [
      "the values of a step",
      () =>
        draw(
          <ValueList id="v" entries={["calculation"]} words="" active={0} onActive={nothing} onChoose={done} onClose={nothing} searching onSearch={nothing} />,
        ),
    ],
    ["a note for the inbox", () => draw(<textarea onKeyDown={submitOnEnter} />)],
  ])("is not taken in %s, and the one after it is", async (_, open) => {
    await open();
    for (const how of COMPOSING) await enter(how);
    expect(done).not.toHaveBeenCalled();
    await enter();
    expect(done).toHaveBeenCalledOnce();
  });

  it.each([
    ["a font", <FontsAdmin key="a" />, t("fonts.name")],
    ["a template of the server", <GalleryAdmin key="a" />, t("gallery.name")],
    ["what a template is for", <GalleryAdmin key="a" />, t("gallery.description")],
  ])("doesn't save the name of %s that is only half typed", async (_, section, label) => {
    await draw(section);
    for (const how of COMPOSING) await enter(how, named(label));
    expect(done).not.toHaveBeenCalled();
    await enter(undefined, named(label));
    expect(done).toHaveBeenCalledOnce();
  });
});

describe("the Escape of an input method", () => {
  type Heard = (e: unknown) => void;
  /** What listens for keys on the page itself, before what is on it (`first`) or after. */
  let onPage: { listener: Heard; first: boolean }[];
  beforeEach(() => {
    onPage = [];
    Object.assign(doc, {
      querySelectorAll: (selector: string) => doc.body.querySelectorAll(selector),
      addEventListener: (type: string, listener: Heard, first = false) => void (type === "keydown" && onPage.push({ listener, first })),
      removeEventListener: (_: string, listener: Heard) => void (onPage = onPage.filter((one) => one.listener !== listener)),
    });
    vi.stubGlobal("requestAnimationFrame", (then: () => void) => setTimeout(then));
    vi.stubGlobal("CSS", { escape: (text: string) => text });
    Object.assign(window, { setTimeout, clearTimeout });
  });

  /** Presses Escape in the field. What is around it hears of the key, then the page, then the window, unless one of them stops it. */
  async function escape(native: object = { isComposing: false, keyCode: 27 }) {
    let stopped = false;
    const e = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape", ...native });
    const seen = { key: "Escape", nativeEvent: native, preventDefault: () => e.preventDefault(), stopPropagation: () => (stopped = true) };
    const path: FakeNode[] = [];
    for (let node: FakeNode | null = field(); node; node = node.parentNode) path.push(node);
    const page = (first: boolean) => onPage.filter((one) => one.first === first).forEach(({ listener }) => !stopped && listener(e));
    await does(() => {
      page(true);
      for (const node of path) if (!stopped) propsOf(node).onKeyDown?.({ ...seen, target: path[0], currentTarget: node });
      page(false);
      if (!stopped) window.dispatchEvent(e);
    });
  }

  it.each<[string, () => Promise<void>, () => boolean]>([
    [
      "a menu",
      async () => {
        const { Popover } = await vi.importActual<typeof import("../src/database/Popover")>("../src/database/Popover");
        await draw(
          <Popover anchor={{ getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) } as HTMLElement} onClose={done}>
            <input />
          </Popover>,
        );
      },
      () => done.mock.calls.length > 0,
    ],
    [
      "a row at the side",
      () => {
        history.replaceState(null, "", "http://app/page/p1?peek=r1");
        return draw(
          <>
            <RowPeek />
            <input />
          </>,
          "/page/p1?peek=r1",
        );
      },
      () => address() === "/page/p1",
    ],
    [
      "the sidebar of a phone",
      async () => {
        await draw(
          <SidebarLayout sidebar={<input />}>
            <MenuButton />
          </SidebarLayout>,
        );
        Object.assign(window, { matchMedia: () => ({ matches: false }) });
        await click(one("[data-menu-button]"));
      },
      () => !one("[data-sidebar]").getAttribute("class")!.split(" ").includes("translate-x-0"),
    ],
    [
      "the values of a step",
      () => draw(<ValueList id="v" entries={["calculation"]} words="" active={0} onActive={nothing} onChoose={nothing} onClose={done} searching onSearch={nothing} />),
      () => done.mock.calls.length > 0,
    ],
    [
      "the panel of a plugin",
      async () => {
        const panels = [{ id: "chat", panel: { label: "Chat", scope: "app", keepOpen: () => true, render: () => <textarea /> } }] as unknown as Parameters<typeof PagePanels>[0]["all"];
        await draw(<PagePanels all={panels} host={null} pages={[]} touch={false} />);
        await click(one("[data-page-panel]"));
      },
      () => !one("[data-panel-size]"),
    ],
    [
      "the result of a test",
      async () => {
        const { activate } = (await import(/* @vite-ignore */ new URL("../../server/plugins/qa/client.js", import.meta.url).href)) as { activate: (whispmind: unknown) => void };
        let Block: any;
        const run = {
          run: { id: "run1", title: "Spring", version: "", status: "open" },
          results: [{ id: "x1", case: "c1", product: null, status: "untested", comment: "", bug: "", ticket: null }],
          cases: [{ id: "c1", title: "The gate opens" }],
          ...{ products: [], suites: [], priorities: [], statuses: [], databases: {}, canEdit: true },
        };
        activate({ React, locale: "en", api: async () => ({ run }), registerBlock: (_: string, block: unknown) => (Block = block), ui: { Button: "button" } });
        await draw(<Block data={{ setId: "s1", runId: "run1" }} setData={nothing} editable pageId="p1" />);
        await click(all(".qa-cell")[0]);
      },
      () => !one("textarea"),
    ],
    [
      "the name of a passkey",
      async () => {
        await draw(<PasskeysPanel />);
        await click(all("button").find((b) => b.getAttribute("aria-label") === t("passkeys.rename")));
      },
      () => !field(),
    ],
    [
      "the search of the plugins",
      async () => {
        await draw(<PluginsAdmin />);
        await type(field(), "maps");
      },
      () => field().value === "",
    ],
    [
      "a text in a drawing",
      async () => {
        const matrix = { a: 1, d: 1, e: 0, f: 0, inverse: () => matrix };
        vi.stubGlobal("DOMPoint", class { constructor(public x: number, public y: number) {} matrixTransform = () => this; });
        Object.assign(FakeNode.prototype, { getScreenCTM: () => matrix, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }), setPointerCapture: nothing });
        await draw(<DrawingBlockView {...({ node: { attrs: {} }, updateAttributes: nothing, editor: { isEditable: true } } as unknown as Parameters<typeof DrawingBlockView>[0])} />);
        await click(all("button").find((b) => b.getAttribute("aria-label") === t("drawing.text")));
        const board = one(".drawing-canvas");
        await does(() => propsOf(board).onPointerDown({ button: 0, pointerId: 1, pointerType: "mouse", clientX: 20, clientY: 20, preventDefault: nothing, currentTarget: board }));
      },
      () => !field(),
    ],
  ])("leaves %s open, and the one after it closes it", async (_, open, closed) => {
    await open();
    expect(closed()).toBe(false);
    for (const how of COMPOSING) await escape(how);
    expect(closed()).toBe(false);
    await escape();
    expect(closed()).toBe(true);
  });

  it("leaves the panel under a selected passage open", async () => {
    let hears: Heard = nothing;
    const { addEventListener } = FakeNode.prototype;
    Object.assign(FakeNode.prototype, { addEventListener: (type: string, listener: Heard) => void (type === "keydown" && (hears = listener)) });
    try {
      const schema = new Schema({ nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} } });
      const words = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("A garden")])]);
      const editor = { state: EditorState.create({ doc: words }), view: { dispatch: (tr: never) => (editor.state = editor.state.apply(tr)) }, commands: { focus: nothing } };
      let panel!: ReturnType<typeof openSelectionPanel>;
      await does(() => void (panel = openSelectionPanel(editor as unknown as Editor, () => <textarea />)));
      const press = (native: object) => does(() => hears({ key: "Escape", preventDefault: nothing, stopPropagation: nothing, ...native }));
      for (const how of COMPOSING) await press(how);
      expect(panel.open).toBe(true);
      await press({ isComposing: false, keyCode: 27 });
      expect(panel.open).toBe(false);
    } finally {
      Object.assign(FakeNode.prototype, { addEventListener });
    }
  });
});

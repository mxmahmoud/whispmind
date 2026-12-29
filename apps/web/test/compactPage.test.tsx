import { act } from "react";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A page shown compactly: what its box and its head look like, where an icon and a cover are added, and the setting itself
// in the page's menu and in the command palette.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));
vi.mock("@tiptap/react", async () => (await import("./liveStandIn")).tiptap);
vi.mock("@tiptap/react/menus", () => ({ BubbleMenu: () => null }));
vi.mock("../src/editor/extensions", () => ({ baseExtensions: () => [] }));
vi.mock("../src/editor/suggestion", () => ({ createSuggestionExtension: () => ({}) }));
vi.mock("../src/editor/commands", () => ({ mentionItems: () => () => [], slashItems: () => () => [] }));
vi.mock("../src/editor/BlockHandle", () => ({ BlockHandle: () => null }));
vi.mock("../src/editor/MobileToolbar", () => ({ MobileToolbar: () => null }));
vi.mock("../src/editor/blockActions", () => ({ BlockShortcuts: {} }));
vi.mock("../src/editor/syncedBlock", () => ({ copySyncedBlock: () => {}, unsyncBlock: async () => {} }));
vi.mock("../src/plugins/PanelHost", () => ({ EditorPanelSource: () => null, PagePanelSource: () => null }));
vi.mock("../src/plugins/SelectionMenus", () => ({ PluginSelectionButtons: () => null }));
vi.mock("../src/plugins/registry", async () => ({ usePlugins: (await import("./liveStandIn")).usePlugins }));
// What is around the title and the text of a page.
vi.mock("../src/database/DatabaseTable", () => ({ DatabaseTable: () => <table /> }));
vi.mock("../src/database/RowProperties", () => ({ RowProperties: () => null }));
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: React.ReactNode }) => <div data-menu>{children}</div> }));
vi.mock("../src/components/SidebarLayout", () => ({ MenuButton: () => null }));
vi.mock("../src/components/SyncStatus", () => ({ SyncStatus: () => null }));
vi.mock("../src/components/EditedAt", () => ({ EditedAt: () => null }));
vi.mock("../src/components/IconPicker", () => ({
  remember: () => {},
  IconPicker: ({ icon }: { icon: string | null }) => <button data-icon>{icon ?? "Add icon in the line"}</button>,
  IconPanel: ({ onPick }: { onPick: (icon: string) => void }) => <button data-icon-panel onClick={() => onPick("🌱")} />,
}));
vi.mock("../src/components/FontPicker", () => ({ FontTiles: () => null }));
vi.mock("../src/components/PageCover", () => ({
  AddCoverButton: () => <button data-cover-in-line />,
  CoverPicker: ({ onChange, onClose }: { onChange: (patch: object) => void; onClose: () => void }) => (
    <button data-cover-panel onClick={() => (onChange({ cover: "gradient:ocean" }), onClose())} />
  ),
  PageCover: () => null,
}));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/components/Journal", () => ({ JournalBar: () => null }));
vi.mock("../src/components/TemplateGallery", () => ({ galleryKey: ["gallery"], openTemplateGallery: () => {}, useGallery: () => ({}) }));
vi.mock("../src/components/Skeleton", () => ({ PageSkeleton: () => <p>…</p> }));
vi.mock("../src/comments/queries", () => ({ useComments: () => ({ data: [] }) }));
vi.mock("../src/lib/fonts", () => ({ usePageFonts: () => [], usePageFontFamily: () => undefined }));

import { currentActions } from "../src/lib/actions";
import { pageBox, useCompact } from "../src/lib/compact";
import { PagePage } from "../src/pages/PagePage";
import { propsOf, type FakeNode } from "./fakeDom";
import { drawApp, find, pass, queries, says, server, setup, teardown } from "./liveStandIn";

/** The page as the server has it. */
let page: Record<string, unknown>;
/** The changes that were sent. */
let sent: unknown[];

/** A fresh tab: nothing of an earlier one is left. */
function newTab() {
  setup();
  page = { title: "Ideas", icon: null, cover: null, kind: "page", role: "full", locked: false, fullWidth: false, compact: true, home: false };
  sent = [];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
    if (!/^\/api\/pages\/p1(\?|$)/.test(url) || !server.signedIn) return others(url, init);
    if (init.method === "PATCH") {
      const change = JSON.parse(init.body!) as object;
      sent.push(change);
      Object.assign(page, change);
      return json({});
    }
    return json({ page: { id: "p1", workspaceId: "w1", parentId: null, breadcrumb: [], pages: [], ...page } });
  });
}
beforeEach(newTab);
afterEach(async () => {
  await pass(50);
  await teardown();
});

const open = async () => {
  await drawApp(
    <Routes>
      <Route path="/page/:id" element={<PagePage />} />
    </Routes>,
    "/page/p1",
  );
  await pass(50);
};
const classes = (node: FakeNode | null) => String(propsOf(node!).className ?? "").split(/\s+/);
const click = async (selector: string) => {
  const node = find(selector)!;
  expect(node, selector).toBeTruthy();
  await act(async () => void propsOf(node).onClick({ currentTarget: node, preventDefault: () => {} }));
  await pass(50);
};
const box = () => find("[data-page-font]")!;
const title = () => find("[aria-label='Page title']")!;
const openMenu = () => click("[aria-label='Page options']");

describe("the head of a page", () => {
  it("has its words where the header itself has the room, whatever the width of the window", async () => {
    await open();
    expect(classes(find("[data-page-header]"))).toContain("@container");
    const words = find("[aria-label='Share']")!.childNodes.at(-1)!;
    expect([words.textContent, ...classes(words)]).toEqual(["Share", "hidden", "@[45rem]:inline"]);
  });

  it("has the icon and the title in one line on a compact page, and no line to add something", async () => {
    page.icon = "🌱";
    await open();
    expect(find("[data-compact]")).toBe(box());
    const line = title().parentNode as FakeNode;
    expect(classes(line)).toContain("flex");
    expect(find("[data-icon]")!.parentNode!.parentNode).toBe(line);
    expect(classes(title())).toEqual(expect.arrayContaining(["compact:text-2xl", "compact:flex-1"]));
    expect(find("[data-cover-in-line]")).toBeNull();
  });

  it("offers nothing before the title of a compact page without an icon", async () => {
    await open();
    expect(find("[data-icon]")).toBeNull();
    expect(find("[data-cover-in-line]")).toBeNull();
    expect(find("[data-compact]")).toBe(box());
  });

  it("is as it was without the setting", async () => {
    page.compact = false;
    await open();
    expect(find("[data-compact]")).toBeNull();
    expect(says()).toContain("Add icon in the line");
    expect(find("[data-cover-in-line]")).toBeTruthy();
    expect(propsOf(title().parentNode as FakeNode).className).toBeUndefined();
    expect(classes(box()).filter(Boolean)).toEqual(["mx-auto", "px-5", "pb-24", "pt-8", "sm:pt-16", "sm:px-12", "max-w-3xl"]);
  });

  it("makes room on a phone for the marks of the others on a compact page, and for a warning, which stood over its title", async () => {
    await open();
    const height = () => classes(find("[data-page-status]")).filter((name) => /h-\d/.test(name));
    // Nobody else: the line takes no room anywhere.
    expect(height()).toEqual(["h-6", "compact:h-0"]);
    const [name] = [...server.open].flatMap(({ documents }) => [...documents.keys()]);
    server.others(name!, ["Sam"]);
    await pass(50);
    expect(find("[title='Sam']")?.textContent ?? says()).toContain("S");
    expect(height()).toEqual(["h-6", "compact:sm:h-0"]);
    await teardown();

    newTab();
    await open();
    server.drop();
    await pass(8000);
    expect(says()).toContain("Offline");
    // The sentence may take two lines, and has the height of both.
    expect(height()).toEqual(["h-6", "compact:sm:h-0", "compact:max-sm:min-h-6"]);
  });

  it("stays the same field when somebody else makes the page compact while its title is typed", async () => {
    page.compact = false;
    await open();
    const field = title();
    page.compact = true;
    act(() => void queries.invalidateQueries({ queryKey: ["page"] }));
    await pass(50);
    expect(find("[data-compact]")).toBe(box());
    expect(title()).toBe(field);
  });
});

describe("the menu of a page", () => {
  it("turns the setting on and off", async () => {
    page.compact = false;
    await open();
    await openMenu();
    const toggle = () => find("[data-compact-toggle]")!.querySelector("input")!;
    expect(propsOf(toggle()).checked).toBe(false);
    await act(async () => void propsOf(toggle()).onChange({ target: { checked: true } }));
    await pass(50);
    expect(sent).toEqual([{ compact: true }]);
    expect(find("[data-compact]")).toBe(box());
    await act(async () => void propsOf(toggle()).onChange({ target: { checked: false } }));
    await pass(50);
    expect(sent.at(-1)).toEqual({ compact: false });
    expect(find("[data-compact]")).toBeNull();
  });

  it("adds an icon and a cover to a compact page, each while there is none", async () => {
    await open();
    await openMenu();
    await click("[data-add-icon]");
    expect(find("[data-menu]")).toBeNull();
    await click("[data-icon-panel]");
    expect(sent).toEqual([{ icon: "🌱" }]);
    expect(find("[data-icon-panel]")).toBeNull();
    await openMenu();
    expect(find("[data-add-icon]")).toBeNull();
    await click("[data-add-cover]");
    await click("[data-cover-panel]");
    expect(sent.at(-1)).toEqual({ cover: "gradient:ocean" });
    await openMenu();
    expect(find("[data-add-cover]")).toBeNull();
  });

  it("has these entries on no other page, and none for who can't change it now", async () => {
    page.compact = false;
    await open();
    await openMenu();
    expect([find("[data-add-icon]"), find("[data-add-cover]")]).toEqual([null, null]);
    for (const change of [{ compact: true, locked: true }, { compact: true, locked: false, role: "commenter" }]) {
      await teardown();
      newTab();
      Object.assign(page, change);
      await open();
      await openMenu();
      expect([find("[data-add-icon]"), find("[data-add-cover]")], JSON.stringify(change)).toEqual([null, null]);
      // Whoever may edit the page may still change how it looks while it is locked, as with full width.
      expect(!!find("[data-compact-toggle]"), JSON.stringify(change)).toBe(change.role !== "commenter");
    }
  });
});

describe("the command palette", () => {
  const command = () => currentActions().find((a) => a.id === "page:compact");
  it("has the setting, by the name of what it does next, for who may edit the page", async () => {
    await open();
    expect(command()!.title()).toBe("Back to the usual spacing");
    await act(async () => void command()!.run());
    await pass(50);
    expect(sent).toEqual([{ compact: false }]);
    expect(command()!.title()).toBe("Use the compact layout");
    await teardown();
    newTab();
    page.role = "commenter";
    await open();
    expect(command()).toBeUndefined();
  });
});

describe("the page's box", () => {
  it("is as wide as before on a compact page, and leaves out the empty bands above and below", () => {
    for (const [kind, width] of [["page", "max-w-3xl"], ["database", "max-w-6xl"]] as const) {
      const compact = pageBox({ kind, compact: true }).split(" ");
      expect(compact).toContain(width);
      expect(compact).not.toContain("pb-24");
      expect(compact).not.toContain("sm:pt-16");
    }
    expect(pageBox({ kind: "page", compact: true, fullWidth: true }).split(" ")).toContain("max-w-none");
    expect(pageBox({ kind: "page", fullWidth: true, cover: "gradient:ocean" }).trim()).toBe("mx-auto px-5 pb-24 pt-6 sm:px-12 max-w-none sm:px-24");
  });

  it("is not compact for a widget outside a page", async () => {
    let inside: boolean | null = null;
    const Widget = () => ((inside = useCompact()), null);
    await drawApp(<Widget />);
    expect(inside).toBe(false);
  });
});

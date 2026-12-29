import { act } from "react";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the menus of a page and the banner of a template offer, and to whom: the entry for texts that one wrote oneself, in the page's own
// menu and in that of the sidebar, and what is said once a template was shared with the whole server.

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
vi.mock("../src/database/DatabaseTable", () => ({ DatabaseTable: () => <table /> }));
vi.mock("../src/database/RowProperties", () => ({ RowProperties: () => null }));
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: React.ReactNode }) => <div data-menu>{children}</div> }));
vi.mock("../src/components/SidebarLayout", () => ({ MenuButton: () => null }));
vi.mock("../src/components/SyncStatus", () => ({ SyncStatus: () => null }));
vi.mock("../src/components/EditedAt", () => ({ EditedAt: () => null }));
vi.mock("../src/components/IconPicker", () => ({ IconPicker: () => null, IconPanel: () => null, remember: () => {} }));
vi.mock("../src/components/FontPicker", () => ({ FontTiles: () => null }));
vi.mock("../src/components/PageCover", () => ({ AddCoverButton: () => null, CoverPicker: () => null, PageCover: () => null }));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/components/Journal", () => ({ JournalBar: () => null }));
vi.mock("../src/components/Skeleton", () => ({ PageSkeleton: () => <p>…</p> }));
vi.mock("../src/comments/queries", () => ({ useComments: () => ({ data: [] }) }));
vi.mock("../src/lib/fonts", () => ({ usePageFonts: () => [], usePageFontFamily: () => undefined }));

import { t, type PageSummary } from "@whispmind/shared";
import { PageMenu } from "../src/components/PageMenu";
import { PagePage } from "../src/pages/PagePage";
import { propsOf } from "./fakeDom";
import { drawApp, find, pass, server, setup, teardown } from "./liveStandIn";

/** The page as the server has it. */
let page: Record<string, unknown>;
/** What else the server answers, by the address; a number is the status of a refusal. */
let answers: Record<string, unknown>;
let asked: string[];

beforeEach(() => {
  setup();
  page = { title: "Pool", icon: null, cover: null, kind: "page", role: "full", locked: false, fullWidth: false, compact: false, home: false, template: false };
  const usage = { open: 0, openMax: 2, usedDay: 0, perDay: 20, usedHour: 0, perHour: 10 };
  answers = { "/ai/info": { available: true, budget: null, usage }, "/pages/p1/outside": { marks: 2 } };
  asked = [];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init: { method?: string } = {}) => {
    const path = url.replace(/^\/api/, "").replace(/\?.*$/, "");
    asked.push(`${init.method ?? "GET"} ${path}`);
    const body = path === "/pages/p1" ? { page: { id: "p1", workspaceId: "w1", parentId: null, breadcrumb: [], pages: [], ...page } } : answers[path];
    if (body === undefined) return others(url, init);
    const refused = typeof body === "number";
    return new Response(JSON.stringify(refused ? { error: "forbidden", message: "Not allowed" } : body), { status: refused ? body : 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(async () => {
  await pass(50);
  await teardown();
});

const click = async (selector: string) => {
  const node = find(selector)!;
  expect(node, selector).toBeTruthy();
  await act(async () => void propsOf(node).onClick({ currentTarget: node, preventDefault: () => {} }));
  await pass(50);
};
const openPage = async () => {
  await drawApp(
    <Routes>
      <Route path="/page/:id" element={<PagePage />} />
    </Routes>,
    "/page/p1",
  );
  await pass(50);
};

describe("the entry for texts that one wrote oneself", () => {
  const OUTSIDE = "GET /pages/p1/outside";
  const ownMenu = async () => {
    await openPage();
    await click("[aria-label='Page options']");
  };
  const sidebarMenu = async (editable = true) => {
    const summary = { id: "p1", kind: "page", workspaceId: "w1", parentId: null, title: "Pool", icon: null, position: 0 } as PageSummary;
    await drawApp(<PageMenu page={summary} all={[summary]} anchor={{ x: 0, y: 0 }} editable={editable} onClose={() => {}} onRename={() => {}} />);
    await pass(50);
  };
  const entry = () => find("[data-own-words-item]")?.textContent;

  it.each([
    ["the page's own menu", ownMenu],
    ["the menu of the sidebar", () => sidebarMenu()],
  ])("stands in %s", async (_, open) => {
    await open();
    expect(entry()).toBe(t("ownWords.menu"));
  });

  it.each(["editor", "commenter", "viewer"])("isn't in the page's own menu for a person who has it as %s", async (role) => {
    page.role = role;
    await ownMenu();
    expect(find("[data-menu]")).not.toBeNull();
    expect([entry(), asked.includes(OUTSIDE)]).toEqual([undefined, false]);
  });

  it("isn't in the menu of the sidebar where the person may change nothing", async () => {
    await sidebarMenu(false);
    expect(find("[data-page-menu]")).not.toBeNull();
    expect([entry(), asked.includes(OUTSIDE)]).toEqual([undefined, false]);
  });

  it("isn't in the menu of the sidebar for a person without full access to the page, which only the server knows there", async () => {
    answers["/pages/p1/outside"] = 403;
    await sidebarMenu();
    expect([entry(), asked.includes(OUTSIDE)]).toEqual([undefined, true]);
  });
});

describe("a template shared with the whole server", () => {
  const said = () => find("[data-template-routines-left]")?.textContent;
  beforeEach(() => {
    page.template = true;
    server.role = "full";
    Object.assign(answers, {
      "/auth/me": { user: { id: "alex", name: "alex", role: "admin", locale: "en" } },
      "/gallery": { enabled: true, templates: [] },
      "/gallery/shared/p1": { template: null },
      "/pages/p1/recurrence": { recurrence: null },
    });
  });
  const share = async (left: number) => {
    answers["/admin/gallery/publish"] = { template: { id: "t1", updatedAt: Date.now() }, left };
    await click("[data-template-share]");
  };

  it("says how many routines aren't in the copy, and nothing once all of them are", async () => {
    await openPage();
    expect(said()).toBeUndefined();
    await share(2);
    expect(asked).toContain("POST /admin/gallery/publish");
    expect(said()).toBe(t("gallery.routinesNotShared", { count: 2 }));
    await share(0);
    expect(said()).toBeUndefined();
  });
});

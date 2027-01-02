import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type WhatsNew } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

// What the layers of the frame ask the server, and who is signed in. The rest of the frame is left out.
const server = vi.hoisted(() => ({
  role: "member",
  /** Draws the sidebar too. */
  sidebar: false,
  /** What is below the names of its sections. */
  spaces: [] as object[],
  pages: [] as object[],
  branding: {} as { name?: string; customName?: boolean },
  whatsNew: null as Promise<unknown> | null,
  posts: [] as string[],
}));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string } = {}) => {
    if (init.method) return void server.posts.push(path), path === "/inbox" ? { page: { id: "note", parentId: "inbox" } } : undefined;
    if (path === "/whats-new") return server.whatsNew;
    return path === "/search/saved" ? { searches: [] } : { databases: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: server.role }, refresh: () => {} }) }));
vi.mock("../src/lib/queries", () => ({
  keys: {},
  useFavorites: () => ({ data: server.pages }),
  useRefreshPages: () => async () => {},
  useSharedPages: () => ({ data: server.pages }),
  useUserDirectory: () => ({ data: [] }),
  useWorkspacePages: () => ({ data: server.pages }),
  useWorkspaces: () => ({ data: server.spaces }),
}));
vi.mock("../src/lib/reminders", async (original) => ({
  ...(await original<object>()),
  useReminderNotifications: () => {},
  useReminders: () => ({ data: [] }),
}));
vi.mock("../src/comments/queries", () => ({ useCommentNotifications: () => ({ data: [] }) }));
vi.mock("../src/lib/branding", () => ({ BrandLogo: () => null, useBranding: () => server.branding }));
vi.mock("../src/lib/live", () => ({ useLiveEvents: () => {} }));
vi.mock("../src/lib/offline", () => ({ clearOfflineData: async () => {} }));
vi.mock("../src/plugins/registry", () => ({ usePlugins: () => {} }));
vi.mock("../src/plugins/PanelHost", () => ({ PanelHost: () => null }));
vi.mock("../src/pages/SyncPage", () => ({ syncErrorText: () => "", useDesktopSync: () => ({}) }));
vi.mock("../src/components/SidebarLayout", () => ({
  MobileBar: () => null,
  SidebarLayout: ({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) => (
    <>
      {server.sidebar && sidebar}
      {children}
    </>
  ),
}));
vi.mock("../src/components/SidebarShortcuts", () => ({ SidebarShortcuts: () => null }));
vi.mock("../src/components/Journal", () => ({
  journalShortcutLabel: () => "",
  useDailyNotes: () => ({ enabled: false }),
  useJournalShortcut: () => {},
  useOpenDailyNote: () => async () => {},
}));
vi.mock("../src/components/RowPeek", () => ({ PeekProvider: ({ children }: { children: ReactNode }) => <>{children}</>, RowPeek: () => null }));
vi.mock("../src/components/appActions", () => ({ useAppActions: () => {} }));
vi.mock("../src/components/TemplateGallery", () => ({ TemplateGalleryHost: () => null }));
vi.mock("../src/components/OnboardingTour", () => ({ OnboardingTour: () => null }));
vi.mock("../src/components/FileImport", () => ({ FileImportDialog: () => null }));
vi.mock("../src/components/PageTree", () => ({ DRAG_TYPE: "page", FAVORITE_TYPE: "favorite", PageTree: () => <p data-tree /> }));
vi.mock("../src/components/TabBar", () => ({ TabBar: () => null, useTabsSync: () => {} }));
vi.mock("../src/components/SpaceMove", () => ({ PendingSpaceMoveDialog: () => null, readDraggedSpace: () => null }));
vi.mock("../src/components/UpdateNotice", () => ({ useUpdateStatus: () => ({}) }));
vi.mock("../src/components/SyncStatus", () => ({ SyncStatus: () => null }));

import { AppShell } from "../src/components/AppShell";
import { FakeNode, press, propsOf } from "./fakeDom";
import { address, doc, does, draw, settled, setup, teardown } from "./routineStandIn";
import { askedPanel, askForPanel } from "../src/plugins/hostPages";

/** What the fake page can't do by itself: look for the menus' class. */
const matches = FakeNode.prototype.matches;

const notes: WhatsNew = { version: "9.0.0", releases: [{ version: "9.0.0", date: null, markdown: "- News of *Sync* and **Share**, with `a*b*c` as it is." }] };
/** Holds back the answer to "What's new"; the function given back lets it come. */
function holdWhatsNew() {
  let answer: () => void = () => {};
  server.whatsNew = new Promise((done) => (answer = () => done(notes)));
  return async () => {
    await does(() => answer());
    await settled();
  };
}

const keyDown = (props: Record<string, unknown>) =>
  does(() => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), props)));
const searchShortcut = () => keyDown({ key: "k", ctrlKey: true, altKey: false, shiftKey: false, code: "KeyK" });
const captureShortcut = () => keyDown({ key: "n", ctrlKey: true, altKey: true, shiftKey: false, code: "KeyN" });
const escape = async () => {
  await keyDown({ key: "Escape" });
  await settled();
};

const palette = () => doc.body.querySelector("[data-command-palette]");
const capture = () => doc.body.querySelector("[data-quick-capture]");
const whatsNew = () => doc.body.querySelector("[data-whats-new]");
const box = () => capture()!.querySelector("textarea")!;

async function openShell() {
  await draw(<AppShell />, "/settings");
  await settled();
}

beforeEach(() => {
  setup();
  server.role = "member";
  server.sidebar = false;
  server.spaces = [];
  server.pages = [];
  server.branding = {};
  server.whatsNew = Promise.resolve({ version: "9.0.0", releases: [] });
  server.posts.length = 0;
  vi.stubGlobal("navigator", { platform: "Linux" });
  vi.stubGlobal("Node", { DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4 });
  Object.assign(FakeNode.prototype, {
    scrollIntoView() {},
    compareDocumentPosition(this: FakeNode, other: FakeNode) {
      const order = this.ownerDocument.body.all();
      return order.indexOf(other) > order.indexOf(this) ? 4 : 2;
    },
    matches(this: FakeNode, selector: string): boolean {
      return selector
        .split(/,\s*/)
        .some((part) => (part === ".nt-pop" ? (this.getAttribute("class") ?? "").split(" ").includes("nt-pop") : matches.call(this, part.replace(/"/g, "'"))));
    },
  });
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
  Object.assign(FakeNode.prototype, { matches });
});

describe("quick capture asked for while the search is open", () => {
  it("closes the search and has the keyboard", async () => {
    await openShell();
    await searchShortcut();
    expect(palette()).not.toBeNull();
    await captureShortcut();
    await settled();
    expect(palette()).toBeNull();
    expect(doc.activeElement).toBe(box());
    // The next Escape is its own.
    await escape();
    expect(capture()).toBeNull();
  });

  it("leaves a guest the search, as nothing opens for them", async () => {
    server.role = "guest";
    await openShell();
    await searchShortcut();
    await captureShortcut();
    await settled();
    expect(palette()).not.toBeNull();
    expect(capture()).toBeNull();
  });
});

describe("a note added with quick capture", () => {
  it("is confirmed in words that are never cut off: where they don't fit beside the buttons, they go above them", async () => {
    await openShell();
    await captureShortcut();
    await does(() => propsOf(box()).onChange({ target: { value: "Water the plants" } }));
    await does(() => propsOf(doc.body.querySelector("[data-quick-capture]")!).onSubmit({ preventDefault: () => {} }));
    await settled();
    const added = doc.body.querySelector("[data-capture-added]")!;
    const has = (node: FakeNode, name: string) => (node.getAttribute("class") ?? "").split(" ").includes(name);
    expect(added.textContent.includes(t("inbox.added"))).toBe(true);
    expect(added.all().filter((n) => has(n, "truncate"))).toHaveLength(0);
    const line = added.parentNode!.parentNode!;
    expect(has(line, "flex-wrap")).toBe(true);
    // The buttons keep to the right, on a line of their own too.
    expect(has(line.children.at(-1)!, "ms-auto")).toBe(true);
  });
});

describe("What's new answered while the search is open", () => {
  it("comes once the search is closed, and is shown once", async () => {
    const answer = holdWhatsNew();
    await openShell();
    await searchShortcut();
    const field = doc.activeElement;
    await answer();
    expect(whatsNew()).toBeNull();
    expect(doc.activeElement).toBe(field);
    await escape();
    expect(palette()).toBeNull();
    expect(whatsNew()).not.toBeNull();
    expect(String(whatsNew()!.textContent).includes("News of Sync and Share, with a*b*c as it is.")).toBe(true);
    expect(whatsNew()!.querySelector("em")!.textContent).toBe("Sync");
    expect(server.posts).toEqual([]);

    // Drawn once, it stays where it is under a search opened later, and stays closed once closed.
    await searchShortcut();
    expect(whatsNew()).not.toBeNull();
    await escape();
    await does(() => press(doc.body.querySelector("[data-whats-new-ok]")!));
    await settled();
    expect(whatsNew()).toBeNull();
    expect(server.posts).toEqual(["/whats-new/seen"]);
    await searchShortcut();
    await escape();
    expect(whatsNew()).toBeNull();
  });

  it("lies under quick capture when that takes the place of the search", async () => {
    const answer = holdWhatsNew();
    await openShell();
    await searchShortcut();
    await answer();
    await captureShortcut();
    await settled();
    expect(palette()).toBeNull();
    expect(whatsNew()).not.toBeNull();
    expect(doc.activeElement).toBe(box());
    await escape();
    expect(capture()).toBeNull();
    expect(whatsNew()).not.toBeNull();
  });
});

// What the shortcuts and widgets of the Android app open, and the icon menu of the installed web app.
describe("an address that asks for something", () => {
  const at = async (address: string) => {
    await draw(<AppShell />, address);
    await settled();
  };
  const dialogs = () => [!!capture(), !!palette()];
  afterEach(() => askForPanel(null));

  it("opens a note, or the search, once", async () => {
    await at("/?capture");
    expect([dialogs(), address()]).toEqual([[true, false], "/"]);
    await teardown();
    setup();
    await at("/?search&tab=2");
    expect([dialogs(), address()]).toEqual([[false, true], "/?tab=2"]);
  });

  it("asks for a plugin's panel", async () => {
    await at("/?panel=assistant");
    expect([dialogs(), address(), askedPanel()]).toEqual([[false, false], "/", "assistant"]);
  });

  it("leaves these words to other pages", async () => {
    await at("/library?search=cake&panel=x");
    expect([dialogs(), address(), askedPanel()]).toEqual([[false, false], "/library?search=cake&panel=x", null]);
  });
});

it("leaves room in the first line of the sidebar for the button that puts it away, and only there", async () => {
  const room = () => doc.body.querySelectorAll("a").filter((a) => a.getAttribute("class")?.includes("--beside-toggle")).map((a) => a.getAttribute("href"));
  server.sidebar = true;
  await openShell();
  expect(room()).toEqual(["/account"]);
  // The server's own name, above the person's.
  await teardown();
  setup();
  server.branding = { name: "Lakeside hotel", customName: true };
  await openShell();
  expect(room()).toEqual(["/"]);
});

it("folds the sections of the sidebar away under their names, each by itself", async () => {
  const sections = () => doc.body.querySelectorAll("[data-section]");
  const named = (section: string) => sections().find((b) => b.getAttribute("data-section") === section)!;
  const below = () => [doc.body.querySelectorAll("[data-favorite]").length, doc.body.querySelectorAll("[data-tree]").length];
  server.sidebar = true;
  server.spaces = ["w1", "w2"].map((id) => ({ id, name: id, kind: "shared", role: "editor" }));
  server.pages = [{ id: "p1", parentId: null, position: 0, title: "Plans", icon: null, kind: "page" }];
  await openShell();
  expect(sections().map((b) => b.getAttribute("data-section"))).toEqual(["favorites", "space:w1", "space:w2", "shared"]);
  expect(below()).toEqual([1, 3]);
  await does(() => press(named("favorites")));
  await does(() => press(named("space:w1")));
  expect(below()).toEqual([0, 2]);
  expect(sections().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false", "true", "true"]);
  // The name stays, with the buttons beside it.
  expect(named("space:w1").textContent).toBe("w1");
  expect(named("space:w1").parentNode!.querySelectorAll("a").length).toBe(2);
  await does(() => press(named("shared")));
  expect(below()).toEqual([0, 1]);
  await does(() => press(named("space:w1")));
  await does(() => press(named("favorites")));
  await does(() => press(named("shared")));
  expect(below()).toEqual([1, 3]);
});

describe("the way to the list of servers, in the sidebar", () => {
  const app = globalThis as { whispmindApp?: unknown };
  const buttons = () => doc.body.querySelectorAll("button");
  const signOut = () => buttons().findIndex((b) => b.textContent === t("auth.logout"));
  afterEach(() => void delete app.whispmindApp);

  it("shows Switch server above Sign out in the Android app, for a guest too", async () => {
    const go = vi.fn();
    app.whispmindApp = { switchServer: go };
    server.sidebar = true;
    server.role = "guest";
    await openShell();
    const at = buttons().findIndex((b) => b.hasAttribute("data-switch-server"));
    expect(buttons()[at]!.textContent).toBe("Switch server");
    expect(at).toBe(signOut() - 1);
    expect(go).not.toHaveBeenCalled();
    await does(() => press(buttons()[at]!));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it("shows no Switch server in a browser", async () => {
    server.sidebar = true;
    await openShell();
    expect(signOut()).toBeGreaterThan(-1);
    expect(doc.body.querySelector("[data-switch-server]")).toBeNull();
  });
});

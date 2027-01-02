import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IN_TRASH, type InTrash } from "@whispmind/shared";

// What a page shows when the server can't tell anything about it for a while. Only its answer that there is no such page,
// or none for this person, takes the page away: after anything else it stays as it is, and is asked for again.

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
// What is around the text of a page.
vi.mock("../src/database/DatabaseTable", () => ({ DatabaseTable: () => <table /> }));
vi.mock("../src/database/RowProperties", () => ({ RowProperties: () => null }));
vi.mock("../src/components/DatabaseIntro", () => ({ DatabaseIntro: () => null }));
vi.mock("../src/components/SidebarLayout", () => ({ MenuButton: () => <i data-menu-button="" /> }));
vi.mock("../src/components/SyncStatus", () => ({ SyncStatus: () => null }));
vi.mock("../src/components/EditedAt", () => ({ EditedAt: () => null }));
vi.mock("../src/components/IconPicker", () => ({ IconPicker: () => null }));
vi.mock("../src/components/PageCover", () => ({ AddCoverButton: () => null, PageCover: () => null }));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/components/Journal", () => ({ JournalBar: () => null }));
vi.mock("../src/components/TemplateGallery", () => ({ galleryKey: ["gallery"], openTemplateGallery: () => {}, useGallery: () => ({}) }));
vi.mock("../src/components/Skeleton", () => ({ PageSkeleton: () => <p>…</p> }));
vi.mock("../src/comments/queries", () => ({ useComments: () => ({ data: [] }) }));
vi.mock("../src/lib/fonts", () => ({ usePageFonts: () => [], usePageFontFamily: () => undefined }));

import { PagePage } from "../src/pages/PagePage";
import { FakeEditor, draw, find, pass, queries, reload, says, server, setup, takesInput, teardown, type, watch } from "./liveStandIn";

const NOT_FOUND = "Page not found";
const OFFLINE = "You're offline: this needs a connection to the server.";
const AGAIN = "Connecting again…";
const SIGN_IN = "The sign-in page";
const READ = "/pages/p1";
const DETAILS = "/pages/p1?visit=false";

let kind: "page" | "database" | "row";
/** What the server says of the page while it is in the trash. */
let trashed: InTrash | null;
beforeEach(() => {
  setup();
  kind = "page";
  trashed = null;
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  // The stand-in knows one page, and leaves out what stands around its text.
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    const other = url.startsWith("/api/pages/p2");
    if (trashed && url.startsWith("/api/pages/p1")) return new Response(JSON.stringify({ error: IN_TRASH, message: "Not found", details: trashed }), { status: 404, headers: { "content-type": "application/json" } });
    const answer = await others(other ? url.replace("p2", "p1") : url, init);
    if (!answer.ok || !/^\/api\/pages\/p\d/.test(url)) return answer;
    const { page } = (await answer.json()) as { page: object };
    return new Response(JSON.stringify({ page: { ...page, ...(other && { id: "p2", title: "Another" }), kind, ...(kind === "row" && { parentId: "db1" }), breadcrumb: [] } }), { headers: { "content-type": "application/json" } });
  });
});
afterEach(teardown);

/** The page's place in the app: `show` goes to another one. */
let show: (id: string) => void;
function Shown() {
  const [id, setId] = useState("p1");
  show = setId;
  return <PagePage id={id} />;
}

/** An event makes the app read the open page again (lib/live.ts). */
const event = async () => {
  act(() => void queries.invalidateQueries({ queryKey: ["page"] }));
  await pass(20);
};
/** The requests since the one at `first`, but for those of what is around the page. */
const asked = (first: number) => server.requests.slice(first).filter((path) => path === READ || path === DETAILS);
/** The pauses between the requests for the page since the one at `first`, in seconds. */
const pauses = (first: number) => {
  const at = server.times.slice(first).filter((_, i) => [READ, DETAILS].includes(server.requests[first + i]!));
  return at.slice(1).map((time, i) => Math.round((time - at[i]!) / 100) / 10);
};

describe("a row on its own page with nothing in it", () => {
  it("offers the templates of its database, and not those of pages", async () => {
    kind = "row";
    FakeEditor.empty = true;
    await draw(<Shown />);
    act(() => void queries.setQueryData(["database-row", "p1"], { templates: [{ id: "t2", title: "Suite", icon: "S" }] }));
    await pass(1);
    expect(find("[data-row-template-picker]")!.querySelectorAll("button").map((button) => button.textContent)).toEqual(["SSuite"]);
    expect(find("[data-template-picker]")).toBeNull();
    expect(server.requests).not.toContain("/pages/templates");
  });
});

describe("an open page that can't be read again", () => {
  it("stays, with its editor, and comes up to date once the server answers", async () => {
    await draw(<Shown />);
    expect(takesInput()).toBe(true);
    const editor = FakeEditor.shown;
    // The read, and the one after it.
    server.fails = { [READ]: 2, [DETAILS]: 2 };
    server.role = "viewer";
    await event();
    await event();
    const said = await watch(500);
    expect(said.join()).not.toContain(NOT_FOUND);
    expect(FakeEditor.shown).toBe(editor);
    expect(type("Meanwhile")).toBe(true);
    await pass(5000);
    // What the reads were about has come through: the person may only read now.
    expect(takesInput()).toBe(false);
    expect(FakeEditor.shown).toBe(editor);
    expect(server.fails).toEqual({ [READ]: 0, [DETAILS]: 0 });
  });

  it("is asked for less and less often, and no more once it was read", async () => {
    await draw(<Shown />);
    server.fails = { [READ]: 1, [DETAILS]: 6 };
    const first = server.requests.length;
    await event();
    await pass(60_000);
    // The connection is open and asks: at once, then after 1, 2, 5 and every 10 seconds.
    expect(asked(first)).toEqual([READ, ...Array(7).fill(DETAILS)]);
    expect(pauses(first)).toEqual([0, 1, 2, 5, 10, 10, 10]);
    expect(says()).not.toContain(NOT_FOUND);
    // The next time it begins anew.
    server.fails = { [READ]: 1, [DETAILS]: 1 };
    const second = server.requests.length;
    await event();
    await pass(20_000);
    expect(pauses(second)).toEqual([0, 1]);
  });

  it("is asked for once at a time, also when the server ends the connection meanwhile", async () => {
    await draw(<Shown />);
    server.fails = { [READ]: 1, [DETAILS]: 4 };
    const first = server.requests.length;
    await event();
    server.end();
    await pass(30_000);
    const waits = pauses(first);
    expect(says()).not.toContain(NOT_FOUND);
    expect(takesInput()).toBe(true);
    // Never two within a second but for the one the ending asks for.
    expect(waits.slice(2).every((wait) => wait >= 0.9)).toBe(true);
    expect(server.fails).toEqual({ [READ]: 0, [DETAILS]: 0 });
  });

  it("waits for the connection when that is lost too", async () => {
    await draw(<Shown />);
    server.drop();
    await event();
    expect(says()).not.toContain(NOT_FOUND);
    server.role = "viewer";
    await pass(5000);
    server.reachable = true;
    await pass(60_000);
    expect(takesInput()).toBe(false);
    expect(says()).not.toContain(NOT_FOUND);
  });

  it("is not found at once when the server says so", async () => {
    await draw(<Shown />);
    server.role = null;
    await event();
    expect(says()).toContain(NOT_FOUND);
    expect(find("[data-editor-shown]")).toBeNull();
  });

  it("says so when it is in the trash, with a way to the menu, and is there again with its editor once it is back", async () => {
    await draw(<Shown />);
    trashed = { kind: "page", title: "Ideas", icon: null, restoreId: "p1", mayRestore: false };
    await event();
    expect(says().trim()).toBe("IdeasThis page is in the trash.");
    expect([find("[data-editor-shown]"), find("button")]).toEqual([null, null]);
    // The header has gone with the page, and on a phone the menu opens from there.
    expect(find("[data-menu-button]")).not.toBeNull();
    trashed = null;
    await event();
    await pass(1000);
    expect([find("[data-editor-shown]") !== null, takesInput()]).toEqual([true, true]);
    server.role = null;
    await event();
    expect(says()).toContain(NOT_FOUND);
    expect(find("[data-menu-button]")).not.toBeNull();
  });

  it("is not found when that is the answer after a failed one", async () => {
    await draw(<Shown />);
    server.fails = { [READ]: 1, [DETAILS]: 1 };
    server.role = null;
    await event();
    expect(says()).not.toContain(NOT_FOUND);
    await pass(2000);
    expect(says()).toContain(NOT_FOUND);
  });

  it("goes to the sign-in when the read finds that it is over", async () => {
    await draw(<Shown />);
    server.signedIn = null;
    await event();
    await pass(1000);
    expect(says()).toBe(SIGN_IN);
  });

  it("stays as a database too, which has no connection of its own to ask", async () => {
    kind = "database";
    await draw(<Shown />);
    expect(find("table")).not.toBeNull();
    server.fails = { [READ]: 5 };
    const first = server.requests.length;
    await event();
    const said = await watch(3000);
    expect(find("table")).not.toBeNull();
    expect(said.join()).not.toContain(NOT_FOUND);
    await pass(40_000);
    expect(pauses(first)).toEqual([1, 2, 5, 10, 10]);
    expect(find("table")).not.toBeNull();
  });
});

describe("a page that can't be read when it is opened", () => {
  it("says so, and comes by itself once the server answers", async () => {
    server.fails = { [READ]: 4 };
    await draw(<Shown />);
    expect(says()).toBe(OFFLINE + AGAIN);
    // Without a word in between that it is loading, or that it isn't there.
    const said = await watch(7000);
    expect(said).toEqual([OFFLINE + AGAIN]);
    await pass(20_000);
    expect(takesInput()).toBe(true);
    expect(says()).not.toContain(AGAIN);
    // Opened at last, it is a visit, and the first answer that came is the last question.
    expect(asked(0)).toEqual(Array(5).fill(READ));
    expect(pauses(0)).toEqual([1, 2, 5, 10]);
  });

  it("says what the server said when it does answer, but with an error of its own", async () => {
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    let broken = true;
    vi.stubGlobal("fetch", async (url: string, init?: object) =>
      broken && url === `/api${READ}` ? new Response(JSON.stringify({ error: "internal", message: "Internal server error." }), { status: 500, headers: { "content-type": "application/json" } }) : others(url, init),
    );
    await draw(<Shown />);
    expect(says()).toBe(`Internal server error.${AGAIN}`);
    broken = false;
    await pass(2000);
    expect(takesInput()).toBe(true);
  });

  it("is not found at once when the server says so", async () => {
    server.role = null;
    await draw(<Shown />);
    expect(says()).toContain(NOT_FOUND);
    expect(asked(0)).toEqual([READ]);
  });

  it("is not found when that is the answer after a failed one", async () => {
    server.role = null;
    server.fails = { [READ]: 1 };
    await draw(<Shown />);
    expect(says()).toBe(OFFLINE + AGAIN);
    await pass(2000);
    expect(says()).toContain(NOT_FOUND);
    expect(reload).not.toHaveBeenCalled();
  });

  it("is no longer asked for once another one is shown, or none", async () => {
    server.fails = { [READ]: 9 };
    await draw(<Shown />);
    expect(says()).toBe(OFFLINE + AGAIN);
    server.fails = {};
    act(() => show("p2"));
    await pass(200);
    expect(says()).toContain("Another");
    // The stand-in counts both as p1: the other page was read once.
    const first = server.requests.length;
    await pass(30_000);
    expect(asked(first)).toEqual([]);
    expect(says()).toContain("Another");
  });

  // A proxy's sign-in page, say. What the app makes of it is a message for programmers.
  it.each([
    ["a page of its own", 200, "text/html", OFFLINE + AGAIN],
    ["a page of its own that is called data", 200, "application/json", AGAIN],
    ["an error page", 502, "text/html", OFFLINE + AGAIN],
  ])("says that it is asking again, and no more than a person can use, when something else answers with %s", async (_, status, type, said) => {
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    let between = true;
    vi.stubGlobal("fetch", async (url: string, init?: object) =>
      between && url === `/api${READ}` ? new Response("<h1>Sign in to the proxy</h1>", { status, headers: { "content-type": type } }) : others(url, init),
    );
    await draw(<Shown />);
    expect(await watch(4000)).toEqual([said]);
    between = false;
    await pass(6000);
    expect(takesInput()).toBe(true);
  });
});

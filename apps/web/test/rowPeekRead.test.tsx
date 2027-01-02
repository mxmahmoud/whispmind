import { act } from "react";
import { useSearchParams } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What a row opened at the side shows when the server can't tell anything about it for a while: the same as a page
// (pageRead.test.tsx). Only the server's answer that there is no such row, or none for this person, says so.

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
vi.mock("../src/plugins/PanelHost", () => ({ EditorPanelSource: () => null }));
vi.mock("../src/plugins/SelectionMenus", () => ({ PluginSelectionButtons: () => null }));
vi.mock("../src/plugins/registry", async () => ({ usePlugins: (await import("./liveStandIn")).usePlugins }));
// What is around the text of a row.
vi.mock("../src/database/RowProperties", () => ({ RowProperties: () => null }));
vi.mock("../src/components/IconPicker", () => ({ IconPicker: () => null }));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/lib/fonts", () => ({ usePageFonts: () => [], usePageFontFamily: () => undefined }));

import { RowPeek } from "../src/components/RowPeek";
import { useSession } from "../src/lib/session";
import { drawApp, FakeEditor, find, pass, queries, says, server, setup, takesInput, teardown, watch } from "./liveStandIn";

const NOT_FOUND = "Page not found";
const OFFLINE = "You're offline: this needs a connection to the server.";
const AGAIN = "Connecting again…";
const SIGN_IN = "The sign-in page";
const READ = "/pages/p1";
const DETAILS = "/pages/p1?visit=false";

beforeEach(() => {
  setup();
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  // The stand-in leaves out what stands around the text of a page.
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    const answer = await others(url, init);
    if (!answer.ok || !url.startsWith("/api/pages/p1")) return answer;
    const { page } = (await answer.json()) as { page: object };
    return new Response(JSON.stringify({ page: { ...page, kind: "row", parentId: "db1", breadcrumb: [] } }), { headers: { "content-type": "application/json" } });
  });
});
afterEach(teardown);

/** Goes to the address with the row at the side, or without it. */
let show: (row: string | null) => void;
/** The app where it shows rows at the side: signed in only. */
function Side() {
  const { user, loading } = useSession();
  const [, setSearch] = useSearchParams();
  show = (row) => setSearch(row ? { peek: row } : {});
  return loading ? null : user ? <RowPeek /> : <p>{SIGN_IN}</p>;
}
const openRow = () => drawApp(<Side />, "/?peek=p1");

/** An event makes the app read the row again (lib/live.ts). */
const event = async () => {
  act(() => void queries.invalidateQueries({ queryKey: ["page"] }));
  await pass(20);
};
const asked = () => server.requests.filter((path) => path === READ || path === DETAILS);
/** The pauses between the requests for the row, in seconds. */
const pauses = () => {
  const at = server.times.filter((_, i) => [READ, DETAILS].includes(server.requests[i]!));
  return at.slice(1).map((time, i) => Math.round((time - at[i]!) / 100) / 10);
};

describe("a row at the side with nothing in it", () => {
  const picker = () => find("[data-row-template-picker]");
  const names = () => picker()?.querySelectorAll("button").map((button) => button.textContent);
  /** What its properties brought along. */
  const withTemplates = async () => {
    act(() => void queries.setQueryData(["database-row", "p1"], { templates: [{ id: "t2", title: "Suite", icon: "S" }, { id: "t1", title: "", icon: null }] }));
    await pass(1);
  };

  it("offers the templates of its database, in the order the server gives them", async () => {
    FakeEditor.empty = true;
    await openRow();
    expect(picker()).toBeNull();
    await withTemplates();
    expect(names()).toEqual(["SSuite", "📄Untitled template"]);
  });

  it.each([
    ["something is in it", () => void (FakeEditor.empty = false)],
    ["the person may only read it", () => void (server.role = "viewer")],
    ["it is locked", () => void (server.locked = true)],
  ])("offers none when %s", async (_, so) => {
    FakeEditor.empty = true;
    so();
    await openRow();
    await withTemplates();
    expect(find("[data-editor-shown]")).not.toBeNull();
    expect(picker()).toBeNull();
  });
});

describe("a row that can't be read when it is opened at the side", () => {
  it("says so, and comes by itself once the server answers", async () => {
    server.fails = { [READ]: 4 };
    await openRow();
    expect(find("[data-row-peek]")).not.toBeNull();
    expect(await watch(7000)).toEqual([OFFLINE + AGAIN]);
    await pass(20_000);
    expect(takesInput()).toBe(true);
    expect(says()).not.toContain(AGAIN);
    // The first answer that came is the last question.
    expect(asked()).toEqual(Array(5).fill(READ));
    expect(pauses()).toEqual([1, 2, 5, 10]);
  });

  it("comes by itself once the network is back", async () => {
    await drawApp(<Side />);
    server.drop();
    act(() => show("p1"));
    await pass(30_000);
    expect(says()).toBe(OFFLINE + AGAIN);
    server.reachable = true;
    await pass(11_000);
    expect(takesInput()).toBe(true);
  });

  it("is not found at once when the server says so, and asked for no more", async () => {
    server.role = null;
    await openRow();
    expect(says()).toContain(NOT_FOUND);
    await pass(30_000);
    expect(says()).toContain(NOT_FOUND);
    expect(asked()).toEqual([READ]);
  });

  it("is not found when that is the answer after a failed one, and asked for no more", async () => {
    server.role = null;
    server.fails = { [READ]: 1 };
    await openRow();
    expect(says()).toBe(OFFLINE + AGAIN);
    await pass(2000);
    expect(says()).toContain(NOT_FOUND);
    const all = asked().length;
    await pass(30_000);
    expect(says()).toContain(NOT_FOUND);
    expect(asked().length).toBe(all);
  });

  it("goes to the sign-in when that is over", async () => {
    server.fails = { [READ]: 1 };
    await openRow();
    server.signedIn = null;
    await pass(2000);
    expect(says()).toBe(SIGN_IN);
  });

  it("is no longer asked for once the panel is closed", async () => {
    server.fails = { [READ]: 9 };
    await openRow();
    expect(says()).toBe(OFFLINE + AGAIN);
    act(() => show(null));
    await pass(30_000);
    expect(find("[data-row-peek]")).toBeNull();
    expect(asked()).toEqual([READ]);
  });

  it("says what the server said when it does answer, but with an error of its own", async () => {
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string, init?: object) =>
      url === `/api${READ}` ? new Response(JSON.stringify({ error: "internal", message: "Internal server error." }), { status: 500, headers: { "content-type": "application/json" } }) : others(url, init),
    );
    await openRow();
    expect(says()).toBe(`Internal server error.${AGAIN}`);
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
    await openRow();
    expect(await watch(4000)).toEqual([said]);
    between = false;
    await pass(6000);
    expect(takesInput()).toBe(true);
  });
});

describe("a row open at the side", () => {
  it("stays, with its editor, when it can't be read again", async () => {
    await openRow();
    expect(takesInput()).toBe(true);
    const editor = FakeEditor.shown;
    server.fails = { [READ]: 1, [DETAILS]: 3 };
    server.role = "viewer";
    await event();
    const said = await watch(5000);
    expect(said.join()).not.toMatch(/not found|offline/i);
    await pass(5000);
    // What the read was about has come through: the person may only read now.
    expect(FakeEditor.shown).toBe(editor);
    expect(takesInput()).toBe(false);
  });

  it("is not found at once when the server says so", async () => {
    await openRow();
    server.role = null;
    await event();
    expect(says()).toContain(NOT_FOUND);
    expect(find("[data-editor-shown]")).toBeNull();
  });
});

import { act } from "react";
import { Route, Routes, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TITLE_MAX, titleSchema } from "@whispmind/shared";

// The title and the description of a page, typed over a slow server: every letter stays in the field and reaches the
// server, on the page itself and in a row's side panel, also when the field goes, the page is locked or the tab closes.

const alerts = vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  return [] as string[];
});

vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void alerts.push(message) }));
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
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("../src/components/SidebarLayout", () => ({ MenuButton: () => null }));
vi.mock("../src/components/SyncStatus", () => ({ SyncStatus: () => null }));
vi.mock("../src/components/EditedAt", () => ({ EditedAt: () => null }));
vi.mock("../src/components/IconPicker", () => ({ IconPicker: () => null }));
vi.mock("../src/components/FontPicker", () => ({ FontTiles: () => null }));
vi.mock("../src/components/PageCover", () => ({ AddCoverButton: () => null, PageCover: () => null }));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/components/Journal", () => ({ JournalBar: () => null }));
vi.mock("../src/components/TemplateGallery", () => ({ galleryKey: ["gallery"], openTemplateGallery: () => {}, useGallery: () => ({}) }));
vi.mock("../src/components/Skeleton", () => ({ PageSkeleton: () => <p>…</p> }));
vi.mock("../src/comments/queries", () => ({ useComments: () => ({ data: [] }) }));
vi.mock("../src/lib/fonts", () => ({ usePageFonts: () => [], usePageFontFamily: () => undefined }));

import { RowPeek } from "../src/components/RowPeek";
import { useViewRows } from "../src/editor/widgets/shared";
import { api } from "../src/lib/api";
import { useSession } from "../src/lib/session";
import { PagePage } from "../src/pages/PagePage";
import { propsOf, type FakeNode } from "./fakeDom";
import { drawApp, find, pass, queries, says, server, setup, teardown } from "./liveStandIn";

/** The page as the server has it. */
let page: { title: string; description: string; kind: "page" | "database" | "row"; role: string; locked: boolean };
/** What the server says of the next changes it does not take. */
let refusals: { status: number; message: string }[];
/** The requests that change something, in order: what was sent, and whether it outlives the page. */
let sent: { what: unknown; keepalive?: boolean }[];
/** What a change waits for on its way to the server, and what its answer and a read wait for on their way back. */
let held: { arrival?: (() => void)[]; answer?: (() => void)[]; read?: (() => void)[] };

/** Holds back what comes from the server or goes there, from now on. Each is let go on its own, by its place in their order. */
function hold(which: "arrival" | "answer" | "read") {
  const waiting: (() => void)[] = (held[which] = []);
  return async (index: number) => {
    expect(waiting[index]).toBeDefined();
    waiting[index]!();
    await pass(20);
  };
}
const waits = (which: "arrival" | "answer" | "read") => (held[which] ? new Promise<void>((done) => held[which]!.push(done)) : undefined);

beforeEach(() => {
  setup();
  alerts.length = 0;
  page = { title: "Ideas", description: "", kind: "page", role: "full", locked: false };
  [refusals, sent, held, chart] = [[], [], {}, null];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string; keepalive?: boolean } = {}) => {
    if (init.method === "POST") sent.push({ what: url.replace("/api", "") });
    if (url === "/api/databases/db2")
      return json(200, { database: { id: "db2", title: "Costs", role: "editor", locked: false, properties: [], views: [], rows: [], people: {}, related: {}, rollupTargets: {} } });
    if (!/^\/api\/pages\/p1(\?|$)/.test(url) || !server.signedIn || !server.reachable) return others(url, init);
    if (init.method === "PATCH" || init.method === "DELETE") {
      const change = init.body ? (JSON.parse(init.body) as Partial<typeof page>) : undefined;
      sent.push({ what: change ?? "to the trash", ...(init.keepalive && { keepalive: true }) });
      await waits("arrival");
      const refused = refusals.shift();
      if (!refused) Object.assign(page, change);
      await waits("answer");
      return refused ? json(refused.status, { error: "refused", message: refused.message }) : json(200, {});
    }
    const found = { id: "p1", workspaceId: "w1", parentId: page.kind === "row" ? "db1" : null, icon: null, breadcrumb: [], pages: [], ...page };
    await waits("read");
    return json(200, { page: found });
  });
});
afterEach(async () => {
  // What is still under way would be waited for in the next case, which has the same page.
  const waiting = Object.values(held).flat();
  held = {};
  waiting.forEach((done) => done());
  await pass(50);
  await teardown();
});

/** Whether a chart on the page has its calculated values, each time it is drawn. */
let chart: boolean[] | null;
function Chart() {
  chart!.push(useViewRows("db2", null).calculationReady);
  return null;
}
let go: NavigateFunction;
let session: ReturnType<typeof useSession>;
function App() {
  go = useNavigate();
  session = useSession();
  if (session.loading) return null;
  if (!session.user) return <p>The sign-in page</p>;
  return (
    <>
      <Routes>
        <Route path="/page/:id" element={<PagePage />} />
        <Route path="*" element={<p>Elsewhere</p>} />
      </Routes>
      <RowPeek />
      {chart && <Chart />}
    </>
  );
}
/** Opens the page, or as a row in the side panel. */
const open = (at = "/page/p1") => drawApp(<App />, at);
const openBeside = () => {
  page.kind = "row";
  return open("/?peek=p1");
};
/** Goes elsewhere in the app. */
const goTo = async (at: string) => {
  await act(async () => void go(at));
  await pass(20);
};

const title = () => find("[aria-label='Page title']") as FakeNode;
const description = () => find("[data-database-description]") as FakeNode;
const shown = (field = title()) => propsOf(field).value as string;
/** Types at the end of what stands in the field, as a person does. */
const type = (letters: string, field = title()) => act(() => propsOf(field).onChange({ target: { value: shown(field) + letters } }));
const clear = (field = title()) => act(() => propsOf(field).onChange({ target: { value: "" } }));
/** The focus goes elsewhere, as when something else is pressed. */
const leave = (field = title()) => act(() => void propsOf(field).onBlur?.({ target: field, currentTarget: field }));
/** Whether something has the focus. */
const focused = (node: FakeNode | null) => !!node && (document as unknown as { activeElement: FakeNode }).activeElement === node;
const text = () => find("[data-editor-shown]")!;
const click = (node: FakeNode | null) => act(() => void propsOf(node!).onClick({ currentTarget: node, preventDefault: () => {} }));
const texts = () => sent.map(({ what }) => what);
/** Somebody else's change: the app hears of it and reads the page again (lib/live.ts). */
const changedElsewhere = async (change: Partial<typeof page> = {}) => {
  Object.assign(page, change);
  act(() => void queries.invalidateQueries({ queryKey: ["page"] }));
  await pass(20);
};

describe.each([
  ["on its page", () => open()],
  ["in the side panel", () => openBeside()],
])("a title typed %s", (_, start) => {
  it("keeps the letters typed before an earlier save is answered", async () => {
    page.title = "";
    await start();
    const answer = hold("answer");
    type("alpha");
    await pass(400);
    type(" beta");
    await answer(0);
    expect(shown()).toBe("alpha beta");
    type(" gamma");
    expect(shown()).toBe("alpha beta gamma");
    await pass(400);
    await answer(1);
    expect(shown()).toBe("alpha beta gamma");
    expect(page.title).toBe("alpha beta gamma");
    // Each pause saved it once, and nothing else did.
    expect(texts()).toEqual([{ title: "alpha" }, { title: "alpha beta gamma" }]);
  });

  it("is sent one save at a time, so that an older one can't come last", async () => {
    await start();
    const arrive = hold("arrival");
    type(" one");
    await pass(500);
    type(" two");
    await pass(500);
    type(" three");
    await pass(500);
    expect(texts()).toEqual([{ title: "Ideas one" }]);
    await arrive(0);
    expect(texts()).toEqual([{ title: "Ideas one" }, { title: "Ideas one two three" }]);
    await arrive(1);
    expect([shown(), page.title]).toEqual(["Ideas one two three", "Ideas one two three"]);
  });

  it("stays when somebody else changes the title meanwhile, and is the one stored in the end", async () => {
    await start();
    type(" and");
    await changedElsewhere({ title: "Plans" });
    expect(shown()).toBe("Ideas and");
    type(" more");
    const answer = hold("answer");
    await pass(400);
    await changedElsewhere({ title: "Plans" });
    expect(shown()).toBe("Ideas and more");
    page.title = "Ideas and more";
    await answer(0);
    expect([shown(), page.title]).toEqual(["Ideas and more", "Ideas and more"]);
  });

  it("shows the saved title when a read from before the save is answered last", async () => {
    await start();
    const read = hold("read");
    await changedElsewhere();
    type(" and plans");
    await pass(420);
    expect(page.title).toBe("Ideas and plans");
    await read(0);
    expect(shown()).toBe("Ideas and plans");
    await read(1);
    expect(shown()).toBe("Ideas and plans");
  });

  it("gives way to the stored one when the server refuses it, and says why", async () => {
    await start();
    refusals.push({ status: 423, message: "This page is locked." });
    type(" and plans");
    await pass(500);
    expect(alerts).toEqual(["This page is locked."]);
    expect(shown()).toBe("Ideas");
    // It can go on from there.
    type(" again");
    await pass(500);
    expect([shown(), page.title, alerts.length]).toEqual(["Ideas again", "Ideas again", 1]);
  });

  it("follows a title changed elsewhere when nothing is typed", async () => {
    await start();
    await changedElsewhere({ title: "Plans" });
    expect(shown()).toBe("Plans");
  });

  it("goes at once when its field is left, and only once", async () => {
    await start();
    type(" and plans");
    leave();
    expect(texts()).toEqual([{ title: "Ideas and plans" }]);
    leave();
    await pass(1000);
    expect(texts()).toEqual([{ title: "Ideas and plans" }]);
  });

  it("goes when its field goes, and then says nothing of a page that is gone", async () => {
    await start();
    type(" and plans");
    await goTo("/elsewhere");
    expect(texts()).toEqual([{ title: "Ideas and plans" }]);
    await goTo(page.kind === "row" ? "/?peek=p1" : "/page/p1");
    refusals.push({ status: 404, message: "Page not found." }, { status: 423, message: "This page is locked." });
    type(" once more");
    await goTo("/elsewhere");
    await pass(100);
    expect(alerts).toEqual([]);
    // Any other refusal is told all the same.
    await goTo(page.kind === "row" ? "/?peek=p1" : "/page/p1");
    type(" at last");
    await goTo("/elsewhere");
    await pass(100);
    expect(alerts).toEqual(["This page is locked."]);
  });

  it("goes when the tab is closed or put in the background, also while an earlier save is under way", async () => {
    await start();
    type(" one");
    Object.assign(document, { visibilityState: "hidden" });
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    expect(texts()).toEqual([{ title: "Ideas one" }]);
    await pass(100);
    hold("answer");
    type(" two");
    await pass(400);
    type(" three");
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(sent.slice(1)).toEqual([{ what: { title: "Ideas one two" } }, { what: { title: "Ideas one two three" }, keepalive: true }]);
  });

  it("goes when the tab is closed after its field, while an earlier save is still under way", async () => {
    await start();
    hold("answer");
    type(" one");
    await pass(400);
    type(" two");
    await goTo("/elsewhere");
    expect(texts()).toEqual([{ title: "Ideas one" }]);
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(sent[1]).toEqual({ what: { title: "Ideas one two" }, keepalive: true });
  });

  it("holds no more letters than the server takes", async () => {
    await start();
    expect(propsOf(title()).maxLength).toBe(TITLE_MAX);
    expect(titleSchema.safeParse("x".repeat(TITLE_MAX)).success).toBe(true);
    expect(titleSchema.safeParse("x".repeat(TITLE_MAX + 1)).success).toBe(false);
  });

  it("is left with Enter, but not with the one that ends a word typed with an input method", async () => {
    await start();
    const left = (native: object) => {
      const preventDefault = vi.fn();
      act(() => propsOf(title()).onKeyDown({ key: "Enter", nativeEvent: { isComposing: false, keyCode: 13, ...native }, preventDefault }));
      return preventDefault.mock.calls.length > 0;
    };
    expect(left({ isComposing: true })).toBe(false);
    expect(left({ keyCode: 229 })).toBe(false);
    expect(left({})).toBe(true);
  });

  it("is waited for when the person signs out", async () => {
    await start();
    const answer = hold("answer");
    type(" one");
    await pass(400);
    type(" two");
    leave();
    // From the first request until nothing waits any more, without a gap between the two.
    let least = queries.isMutating();
    const stop = queries.getMutationCache().subscribe(() => (least = Math.min(least, queries.isMutating())));
    await answer(0);
    expect(texts()).toEqual([{ title: "Ideas one" }, { title: "Ideas one two" }]);
    expect(least).toBe(1);
    act(() => {
      void session.signOut(async () => {
        await api("/auth/logout", { method: "POST" });
        server.signedIn = null;
      });
    });
    await pass(100);
    expect(texts()).toHaveLength(2);
    await answer(1);
    stop();
    await pass(200);
    expect(texts()).toEqual([{ title: "Ideas one" }, { title: "Ideas one two" }, "/auth/logout"]);
    expect(says()).toBe("The sign-in page");
    expect(page.title).toBe("Ideas one two");
    expect(alerts).toEqual([]);
  });

  it("is not sent once its person is no longer signed in", async () => {
    await start();
    type(" one");
    server.signedIn = null;
    await act(async () => void queries.invalidateQueries({ queryKey: ["me"] }));
    await pass(100);
    expect(says()).toBe("The sign-in page");
    // Somebody else signs in here meanwhile.
    server.signedIn = "robin";
    await act(async () => void queries.invalidateQueries({ queryKey: ["me"] }));
    await pass(1000);
    expect(texts()).toEqual([]);
    expect(alerts).toEqual([]);
  });
});

describe("a title typed on its page", () => {
  const button = (label: string) => find(`[aria-label='${label}']`) ?? find(`[title='${label}']`);

  it("does not undo what somebody else changed of the page while it was saved", async () => {
    await open();
    const answer = hold("answer");
    type(" and plans");
    await pass(400);
    await changedElsewhere({ locked: true });
    expect(find("[data-page-locked]")).not.toBeNull();
    await answer(0);
    expect(find("[data-page-locked]")).not.toBeNull();
    expect(shown()).toBe("Ideas and plans");
  });

  it("doesn't take the calculated values of a chart away while it is saved", async () => {
    chart = [];
    await open();
    expect(chart.at(-1)).toBe(true);
    chart.length = 0;
    const answer = hold("answer");
    type(" and");
    await pass(400);
    expect(queries.isMutating()).toBe(1);
    type(" plans");
    await answer(0);
    await pass(400);
    await answer(1);
    expect(chart).not.toContain(false);
    // Another change still does: it may be one of the rows.
    void queries.getMutationCache().build(queries, { mutationFn: () => new Promise(() => {}) }).execute(undefined);
    await pass(20);
    expect(chart.at(-1)).toBe(false);
  });

  it("is stored before the page goes to the trash", async () => {
    await open();
    const answer = hold("answer");
    type(" one");
    await pass(400);
    type(" two");
    click(button("Move to trash"));
    await pass(20);
    expect(texts()).toEqual([{ title: "Ideas one" }]);
    await answer(0);
    expect(texts()).toEqual([{ title: "Ideas one" }, { title: "Ideas one two" }]);
    await answer(1);
    expect(texts()).toEqual([{ title: "Ideas one" }, { title: "Ideas one two" }, "to the trash"]);
    expect(alerts).toEqual([]);
  });

  it("is stored before the page is locked", async () => {
    await open();
    click(button("Page options"));
    const answer = hold("answer");
    type(" and plans");
    await act(async () => void propsOf(find("[role='switch']")!).onChange());
    await pass(20);
    expect(texts()).toEqual([{ title: "Ideas and plans" }]);
    await answer(0);
    expect(texts()).toEqual([{ title: "Ideas and plans" }, { locked: true }]);
  });

  it("leaves the cursor where it is when it is stored empty", async () => {
    await open();
    clear();
    text().focus();
    await pass(500);
    expect(page.title).toBe("");
    expect(focused(text())).toBe(true);
  });

  it("leaves the cursor where it is when somebody else empties it", async () => {
    await open();
    text().focus();
    await changedElsewhere({ title: "" });
    expect(shown()).toBe("");
    expect(focused(text())).toBe(true);
  });

  it("has the cursor from the start when the page has none yet, also once the page is unlocked", async () => {
    page.title = "";
    await open();
    expect(focused(title())).toBe(true);
    await changedElsewhere({ locked: true });
    text().focus();
    await changedElsewhere({ locked: false });
    expect(focused(title())).toBe(true);
  });
});

describe("a title typed in the side panel", () => {
  it("shows on the row's full page, though that was read before the title was stored", async () => {
    await openBeside();
    const arrive = hold("arrival");
    const read = hold("read");
    type(" and plans");
    await goTo("/page/p1");
    await arrive(0);
    expect(shown()).toBe("Ideas and plans");
    // The page as it was before the save.
    await read(0);
    expect(shown()).toBe("Ideas and plans");
    await read(1);
    expect(shown()).toBe("Ideas and plans");
    type("!");
    await pass(400);
    await arrive(1);
    expect(page.title).toBe("Ideas and plans!");
  });
});

describe("the description of a database", () => {
  beforeEach(() => {
    page.kind = "database";
  });

  it("keeps the letters typed before an earlier save is answered", async () => {
    await open();
    const answer = hold("answer");
    type("alpha", description());
    await pass(400);
    type(" beta", description());
    await pass(400);
    await answer(0);
    expect(shown(description())).toBe("alpha beta");
    type(" gamma", description());
    await pass(400);
    await answer(1);
    await answer(2);
    expect([shown(description()), page.description]).toEqual(["alpha beta gamma", "alpha beta gamma"]);
    expect(texts()).toEqual([{ description: "alpha" }, { description: "alpha beta" }, { description: "alpha beta gamma" }]);
  });

  it("gives way to the stored one when the server refuses it, and says why", async () => {
    page.description = "Ours";
    await open();
    refusals.push({ status: 423, message: "This database is locked." });
    type(" and theirs", description());
    await pass(500);
    expect(alerts).toEqual(["This database is locked."]);
    expect(shown(description())).toBe("Ours");
  });

  it("goes at once when its field is left, and is stored before the page goes to the trash", async () => {
    await open();
    const answer = hold("answer");
    type("alpha", description());
    leave(description());
    expect(texts()).toEqual([{ description: "alpha" }]);
    type(" beta", description());
    leave(description());
    click(find("[title='Move to trash']"));
    await pass(20);
    await answer(0);
    await answer(1);
    expect(texts()).toEqual([{ description: "alpha" }, { description: "alpha beta" }, "to the trash"]);
  });
});

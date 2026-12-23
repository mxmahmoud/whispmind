import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { atLeast, t } from "@whispmind/shared";

// An open page whose connection the server ends asks where it stands before it goes on: it goes on, becomes read-only,
// says that the page is no longer there, or leaves for the sign-in. The client of the live connection is the real one.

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

import { PageEditor } from "../src/editor/PageEditor";
import { SyncedBlockView } from "../src/editor/SyncedBlockView";
import { useLiveEvents } from "../src/lib/live";
import { usePage } from "../src/lib/queries";
import { addsLine, draw, FakeEditor, find, leave, LocalCopy, pass, reload, says, server, setup, takesInput, teardown, type, watch, written } from "./liveStandIn";

/** A page of the app as PagePage shows it: its editor, or that there is no such page. */
function Page() {
  const page = usePage("p1");
  if (page.isLoading) return <p>{t("common.loading")}</p>;
  if (page.isError || !page.data) return <p>{t("page.notFound")}</p>;
  return <PageEditor page={page.data} canEdit={atLeast(page.data.role, "editor") && !page.data.locked} />;
}

/** A row beside the page, as RowPeek shows it: what was read last stays until there is nothing to show. */
function Beside() {
  const page = usePage("p1");
  if (page.isLoading) return <p>{t("common.loading")}</p>;
  return page.data ? <PageEditor page={page.data} canEdit={atLeast(page.data.role, "editor")} /> : <p>{t("page.notFound")}</p>;
}

/** The page's synced block, in an editor that takes input. */
function Block() {
  const props = { node: { attrs: { sourceId: "p1" } }, extension: { options: { pageId: "p0", ancestors: [], pdfPreview: false } }, editor: { isEditable: true }, updateAttributes: () => {}, getPos: () => 0 };
  return <SyncedBlockView {...(props as unknown as Parameters<typeof SyncedBlockView>[0])} />;
}

const KEPT = "kept on this device";
const SAVING = "Saving…";
const NOT_SAVED = "Your last changes aren't saved";
const NOT_FOUND = "Page not found";
const SIGN_IN = "The sign-in page";

beforeEach(setup);
afterEach(teardown);

describe("a page whose connection the server ended", () => {
  it("goes on at once for the same person who may still edit, and nothing typed meanwhile is lost", async () => {
    await draw(<Page />);
    type("Before");
    await pass(100);
    expect(server.text()).toContain("Before");

    const asked = server.requests.length;
    server.end();
    await pass(1);
    expect(type("Meanwhile")).toBe(true);
    const said = await watch(500);
    // Asking isn't a visit: the page doesn't move up among those visited lately.
    expect(server.requests.slice(asked).sort()).toEqual(["/auth/me", "/pages/p1?visit=false"]);
    expect(server.text()).toContain("Meanwhile");
    expect(type("Afterwards")).toBe(true);
    await pass(50);
    expect(server.text()).toContain("Afterwards");
    // The cursor stays where it is: the editor was never told to stop.
    expect(FakeEditor.told).not.toContain(false);
    expect(said.join()).not.toContain(KEPT);
    expect(said.at(-1)).toBe("");
  });

  it("sends nothing before it knows where it stands", async () => {
    await draw(<Page />);
    let answerNow = () => {};
    server.held = new Promise((resolve) => (answerNow = resolve));
    server.end();
    await pass(1);
    type("Meanwhile");
    await pass(8000);
    expect(server.open.size).toBe(0);
    expect(says()).toBe("Connecting again…");
    server.held = null;
    answerNow();
    await pass(200);
    expect(server.text()).toContain("Meanwhile");
  });

  it("becomes read-only when the role was lowered, and says what isn't saved", async () => {
    await draw(<Page />);
    server.role = "viewer";
    server.end();
    await pass(1);
    type("Too late");
    await pass(500);
    expect(takesInput()).toBe(false);
    const said = await watch(5000);
    expect(server.changes).toEqual([]);
    expect(said.join()).not.toContain(SAVING);
    expect(says()).toContain(NOT_SAVED);
    // It still reads along.
    act(() => server.doc.getXmlFragment("default").insert(0, [new Y.XmlElement("paragraph")]));
    server.end();
    await pass(500);
    expect(written()).toContain("<paragraph></paragraph>");
  });

  it("becomes read-only without a word when everything was saved", async () => {
    await draw(<Page />);
    type("In time");
    await pass(100);
    server.role = "viewer";
    server.end();
    await pass(5000);
    expect(takesInput()).toBe(false);
    expect(says()).toBe("");
  });

  it("is read-only while it is locked, and takes and sends what is typed as soon as it is unlocked", async () => {
    await draw(<Page />);
    server.locked = true;
    server.end();
    await pass(300);
    expect(takesInput()).toBe(false);
    server.locked = false;
    server.end();
    await pass(1500);
    expect(type("After the unlock")).toBe(true);
    await pass(100);
    expect(server.text()).toContain("After the unlock");
  });

  it("asks once a second at most while many pages go one after another, and is back soon after", async () => {
    await draw(<Page />);
    const asked = server.requests.length;
    server.end();
    await pass(1);
    type("Meanwhile");
    const said: string[] = [];
    for (let i = 0; i < 40; i++) {
      said.push(...(await watch(30)));
      server.end();
    }
    expect(server.requests.slice(asked).filter((path) => path === "/auth/me").length).toBeLessThanOrEqual(3);
    expect(said.filter((text, i) => text && text !== said[i - 1]).length).toBeLessThanOrEqual(3);
    await pass(1500);
    expect(server.text()).toContain("Meanwhile");
    expect(says()).toBe("");
    // A while later it goes on at once again.
    await pass(2000);
    server.end();
    await pass(100);
    expect(says()).toBe("");
    expect(server.open.size).toBe(1);
  });

  it.each([
    ["a page", Page],
    ["a row beside the page", Beside],
  ])("shows that there is nothing any more in %s that is no longer shared", async (_, Shown) => {
    await draw(<Shown />);
    server.role = null;
    server.end();
    await pass(1);
    type("Too late");
    const said = await watch(2000);
    expect(says()).toBe(NOT_FOUND);
    expect(takesInput()).toBe(false);
    expect(said.join()).not.toMatch(/Saving|kept on this device/);
    expect(server.changes).toEqual([]);
    expect(server.open.size).toBe(0);
  });

  it("goes to the sign-in when the sign-in ended, and promises nothing", async () => {
    await draw(<Page />);
    // Signed out in another tab: the copies of this browser go with it.
    server.signedIn = null;
    server.end();
    LocalCopy.deleted();
    await pass(1);
    type("Too late");
    const said = await watch(1000);
    expect(says()).toBe(SIGN_IN);
    expect(said.join()).not.toMatch(/Saving|kept on this device/);
    expect(server.changes).toEqual([]);
  });

  it("does so too when it only hears of it as it connects again", async () => {
    await draw(<Page />);
    server.drop();
    await pass(3000);
    server.signedIn = null;
    server.reachable = true;
    await pass(40_000);
    expect(says()).toBe(SIGN_IN);
  });

  it("loads the app anew for another person who signed in meanwhile, and sends nothing as theirs", async () => {
    await draw(<Page />);
    server.signedIn = "robin";
    server.end();
    await pass(1);
    type("Typed as Alex");
    await pass(15_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(find("[data-editor-shown]")).toBeNull();
    expect(server.changes).toEqual([]);
    expect(server.tokens).toEqual(["alex"]);
  });
});

describe("a page the server turns away without closing the connection", () => {
  it("asks where it stands when its document is refused", async () => {
    await draw(<Page />);
    server.drop();
    await pass(3000);
    server.role = null;
    server.reachable = true;
    await pass(40_000);
    expect(says()).toBe(NOT_FOUND);
  });

  it("asks where it stands when its document alone is closed, and is back at once", async () => {
    await draw(<Page />);
    server.closeDocument("p1");
    await pass(1);
    type("Meanwhile");
    await pass(500);
    expect(server.text()).toContain("Meanwhile");
    expect(says()).toBe("");
  });

  it("becomes read-only when it comes back from a lost network with a lower role", async () => {
    await draw(<Page />);
    server.drop();
    await pass(3000);
    server.role = "viewer";
    server.reachable = true;
    await pass(40_000);
    expect(takesInput()).toBe(false);
    expect(says()).toBe("");
  });

  it.each(["socket", "document"] as const)("asks less and less often when it is turned away (%s) although it may edit", async (what) => {
    await draw(<Page />);
    server.turnsAway = what;
    server.end();
    const asked = server.requests.length;
    await pass(1);
    type("Meanwhile");
    await pass(120_000);
    const times = server.requests.slice(asked).filter((path) => path === "/auth/me").length;
    expect(times).toBeGreaterThan(3);
    expect(times).toBeLessThan(12);
    expect(says()).not.toContain(SAVING);
    server.turnsAway = null;
    await pass(31_000);
    expect(server.text()).toContain("Meanwhile");
    expect(says()).toBe("");
  });
});

describe("a page that lost the network", () => {
  it("says that changes are kept on this device, asks nothing, and sends them when the network is back", async () => {
    await draw(<Page />);
    const asked = server.requests.length;
    server.drop();
    await pass(100);
    expect(type("On the train")).toBe(true);
    await pass(5000);
    expect(says()).toContain(KEPT);
    expect(find("[title]")?.getAttribute("title")).toBe(t("editor.offlineHelp"));
    server.reachable = true;
    await pass(40_000);
    expect(server.text()).toContain("On the train");
    expect(says()).toBe("");
    expect(server.requests.slice(asked).filter((path) => path !== "/health")).toEqual([]);
  });

  it("goes on trying when the server ended the connection and then can't be asked", async () => {
    await draw(<Page />);
    server.reachable = false;
    server.end();
    await pass(100);
    type("Meanwhile");
    await pass(3000);
    expect(says()).toContain(KEPT);
    expect(takesInput()).toBe(true);
    server.reachable = true;
    await pass(40_000);
    expect(server.text()).toContain("Meanwhile");
  });

  it("doesn't take the browser's own copy of an answer for the server's", async () => {
    await draw(<Page />);
    server.copies = true;
    server.role = null;
    server.end();
    server.reachable = true;
    await pass(300);
    expect(says()).not.toBe(NOT_FOUND);
  });

  it("goes on trying when a proxy answers in the server's place", async () => {
    await draw(<Page />);
    server.proxyPage = true;
    server.end();
    await pass(1);
    type("Meanwhile");
    await pass(3000);
    expect(server.text()).toContain("Meanwhile");
    expect(says()).toBe("");
    expect(reload).not.toHaveBeenCalled();
  });

  it("doesn't wait for ever for an answer", async () => {
    await draw(<Page />);
    server.held = new Promise(() => {});
    server.end();
    await pass(1);
    type("Meanwhile");
    await pass(12_000);
    expect(server.text()).toContain("Meanwhile");
  });

  it.each([
    ["another tab deleted the copies", () => LocalCopy.deleted()],
    ["the disk is full", () => LocalCopy.full()],
  ])("promises no copy once %s, and still sends what is typed", async (_, lose) => {
    await draw(<Page />);
    lose();
    type("With the connection");
    await pass(100);
    expect(server.text()).toContain("With the connection");
    server.drop();
    await pass(1000);
    type("Without it");
    await pass(1000);
    expect(says()).toBe("Offline: changes aren't saved until the connection is back");
    server.reachable = true;
    await pass(40_000);
    expect(server.text()).toContain("Without it");
  });

  it("promises no copy where the browser keeps none", async () => {
    LocalCopy.blocked = true;
    await draw(<Page />);
    server.drop();
    await pass(1000);
    expect(says()).toBe("Offline: changes aren't saved until the connection is back");
  });
});

describe("a page that is only read", () => {
  it("never says it is saving, also when this device's copy is read after the connection has opened", async () => {
    const before = new Y.Doc();
    before.getXmlFragment("default").push([new Y.XmlElement("paragraph")]);
    Y.applyUpdate(server.doc, Y.encodeStateAsUpdate(before));
    LocalCopy.stores.set("nootion-page-p1", [Y.encodeStateAsUpdate(before)]);
    LocalCopy.delay = 8;
    server.role = "viewer";
    await draw(<Page />);
    const said = await watch(6000);
    expect(said).toEqual([""]);
  });

  it.each([
    ["viewer", () => (server.role = "viewer")],
    ["owner of a locked page", () => (server.locked = true)],
  ])("says nothing to the %s who typed nothing, though the document holds an empty line that the server lacks", async (_, make) => {
    make();
    // One that an editor added before, kept in this device's copy, and one that this editor adds.
    const before = new Y.Doc();
    before.getXmlFragment("default").push([new Y.XmlElement("paragraph")]);
    LocalCopy.stores.set("nootion-page-p1", [Y.encodeStateAsUpdate(before)]);
    await draw(<Page />);
    expect(await watch(3000)).toEqual([""]);
    addsLine();
    expect(await watch(3000)).toEqual([""]);
    expect(server.text()).toBe("");
    expect(LocalCopy.marks.size).toBe(0);
  });

  it("says that words are not saved also after it was loaded anew, until they are", async () => {
    await draw(<Page />);
    server.role = "viewer";
    server.end();
    await pass(1);
    type("Too late");
    await pass(300);
    expect(says()).toContain(NOT_SAVED);
    for (const delay of [1, 100]) {
      await leave();
      // This device's copy is read before the connection has opened, or after.
      LocalCopy.delay = delay;
      await draw(<Page />);
      await pass(300);
      expect(written()).toContain("Too late");
      expect(says()).toContain(NOT_SAVED);
    }
    server.role = "editor";
    server.end();
    await pass(1500);
    expect(server.text()).toContain("Too late");
    expect(says()).toBe("");
    // Nothing of it is left for the next time the page is only read.
    expect(LocalCopy.marks.size).toBe(0);
  });

  it("says so of words typed without a connection, when the page became read-only before it was opened again", async () => {
    await draw(<Page />);
    server.drop();
    await pass(100);
    type("On the train");
    await pass(100);
    await leave();
    Object.assign(server, { reachable: true, role: "viewer" });
    await draw(<Page />);
    await pass(300);
    expect(written()).toContain("On the train");
    expect(says()).toContain(NOT_SAVED);
  });

  it("says nothing when the server had taken the last words before it ended the connection", async () => {
    await draw(<Page />);
    type("In time");
    // Its word on them doesn't arrive any more.
    server.role = "viewer";
    server.end();
    await pass(1500);
    expect(server.text()).toContain("In time");
    expect(says()).toBe("");
    expect(LocalCopy.marks.size).toBe(0);
  });
});

describe("a synced block in a page", () => {
  it("goes on, becomes read-only or goes, as the page does", async () => {
    await draw(<Block />);
    expect(takesInput()).toBe(true);
    server.end();
    await pass(1);
    type("Meanwhile");
    await pass(300);
    expect(server.text()).toContain("Meanwhile");

    server.role = "viewer";
    server.end();
    await pass(1500);
    expect(takesInput()).toBe(false);

    server.role = null;
    server.end();
    await pass(1500);
    expect(says()).toContain("No access to this content");
    expect(server.open.size).toBe(0);
  });

  it("loads the app anew for another person, and goes to the sign-in when the sign-in ended", async () => {
    await draw(<Block />);
    server.signedIn = "robin";
    server.end();
    await pass(1);
    type("Typed as Alex");
    await pass(15_000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(server.changes).toEqual([]);
    await teardown();

    setup();
    await draw(<Block />);
    server.signedIn = null;
    server.end();
    await pass(1000);
    expect(says()).toBe(SIGN_IN);
  });
});

describe("news about the access of the person", () => {
  it("reads the open page again", async () => {
    let tell: (event: object) => void = () => {};
    vi.stubGlobal(
      "EventSource",
      class {
        onmessage: (e: { data: string }) => void = () => {};
        constructor() {
          tell = (event) => this.onmessage({ data: JSON.stringify(event) });
        }
        close() {}
      },
    );
    function Listening() {
      useLiveEvents(true);
      return <Page />;
    }
    await draw(<Listening />);
    server.role = "viewer";
    act(() => tell({ type: "access" }));
    await pass(100);
    expect(takesInput()).toBe(false);
  });
});

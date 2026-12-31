import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { atLeast, CONTENT_VERSION, t } from "@whispmind/shared";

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
import { api, onBack } from "../src/lib/api";
import { useLiveEvents } from "../src/lib/live";
import { keptFor } from "../src/lib/offline";
import { usePage, useWorkspaces } from "../src/lib/queries";
import { propsOf } from "./fakeDom";
import { addsLine, draw, FakeEditor, find, leave, LocalCopy, NewsLine, pass, reload, says, server, setup, takesInput, teardown, type, watch, written } from "./liveStandIn";

/** A page of the app as PagePage shows it: its editor, or that there is no such page. */
function Page() {
  const page = usePage("p1");
  if (page.isLoading) return <p>{t("common.loading")}</p>;
  if (page.isError || !page.data) return <p>{t("page.notFound")}</p>;
  return <PageEditor page={page.data} canEdit={atLeast(page.data.role, "editor") && !page.data.locked} />;
}

/** A row beside the page, in a place that shows what was read last until there is nothing to show. */
function Beside() {
  const page = usePage("p1");
  if (page.isLoading) return <p>{t("common.loading")}</p>;
  return page.data ? <PageEditor page={page.data} canEdit={atLeast(page.data.role, "editor")} /> : <p>{t("page.notFound")}</p>;
}

/** The page's synced block, in an editor that takes input. */
function Block({ pageId = "p0", isEditable = true }: { pageId?: string | null; isEditable?: boolean }) {
  const props = { node: { attrs: { sourceId: "p1" } }, extension: { options: { pageId, ancestors: [], pdfPreview: false } }, editor: { isEditable }, updateAttributes: () => {}, getPos: () => 0 };
  return <SyncedBlockView {...(props as unknown as Parameters<typeof SyncedBlockView>[0])} />;
}

const KEPT = "kept on this device";
const SAVING = "Saving…";
const NOT_SAVED = "Your last changes aren't saved";
const NOT_FOUND = "Page not found";
const SIGN_IN = "The sign-in page";

const ME = "/auth/me";
const DETAILS = "/pages/p1?visit=false";
/** When it was asked who is signed in, from the request at `first` on: the pauses between, in seconds. */
const pauses = (first: number) => {
  const at = server.times.slice(first).filter((_, i) => server.requests[first + i] === ME);
  return at.slice(1).map((time, i) => Math.round((time - at[i]!) / 100) / 10);
};
/** The network goes; `meanwhile` happens; it is back, and so is the connection. */
async function away(meanwhile: () => void) {
  server.drop();
  await pass(3000);
  meanwhile();
  server.reachable = true;
  for (let waited = 0; !server.open.size && waited < 40_000; waited += 10) await pass(10);
  expect(server.open.size).toBe(1);
  // The server says how it opens the page.
  await pass(20);
}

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

describe("a page that gets no answer when it asks where it stands", () => {
  it.each([
    ["who is signed in", ME],
    ["what the page is to them", DETAILS],
  ])("asks again when it isn't told %s, and is read-only a second later", async (_, address) => {
    await draw(<Page />);
    await away(() => Object.assign(server, { role: "viewer", fails: { [address]: 1 } }));
    const said = await watch(500);
    // Until it is told, the page takes what is typed, and doesn't look as if it saved it.
    expect(type("Meanwhile")).toBe(true);
    said.push(...(await watch(700)));
    expect(takesInput()).toBe(false);
    expect(said).toContain("Connecting again…");
    said.push(...(await watch(5000)));
    expect(said.join()).not.toContain(SAVING);
    expect(says()).toContain(NOT_SAVED);
    expect(server.changes).toEqual([]);
  });

  it("asks after 1, 2 and 5 seconds, then every 10, and never says that it is saving", async () => {
    await draw(<Page />);
    await pass(3000);
    const asked = server.requests.length;
    await away(() => Object.assign(server, { role: "viewer", fails: { [ME]: 10 } }));
    type("Meanwhile");
    const said = await watch(80_000);
    expect(pauses(asked)).toEqual([1, 2, 5, 10, 10, 10, 10, 10, 10, 10]);
    expect(said.join()).not.toContain(SAVING);
    expect(new Set(said.slice(0, -1).filter((text) => !text.includes(NOT_SAVED)))).toEqual(new Set(["Connecting again…"]));
    expect(takesInput()).toBe(false);
    expect(says()).toContain(NOT_SAVED);
    // Told, it asks no more.
    const before = server.requests.length;
    await pass(30_000);
    expect(server.requests.slice(before).filter((path) => path === ME)).toEqual([]);
  });

  it("does so too after the server ended the connection, and begins anew at the next ending", async () => {
    await draw(<Page />);
    Object.assign(server, { role: "viewer", fails: { [ME]: 4 } });
    const asked = server.requests.length;
    server.end();
    await pass(9500);
    expect(pauses(asked)).toEqual([1, 2, 5]);
    expect(takesInput()).toBe(true);
    expect(says()).toBe("Connecting again…");
    server.fails = { [ME]: 2 };
    const again = server.requests.length;
    server.end();
    await pass(4000);
    expect(pauses(again)).toEqual([1, 2]);
    expect(takesInput()).toBe(false);
  });

  it("asks again although it may go on as before, as anything else may have changed", async () => {
    await draw(<Page />);
    server.fails = { [ME]: 2 };
    const asked = server.requests.length;
    server.end();
    await pass(1);
    type("Meanwhile");
    await pass(500);
    // The server takes what is typed: the answer isn't waited for.
    expect(server.text()).toContain("Meanwhile");
    expect(says()).toBe("");
    await pass(30_000);
    expect(pauses(asked)).toEqual([1, 2]);
  });

  it.each([
    ["is answered from the browser's own copies", () => void (server.copies = true), () => void (server.copies = false), 1200],
    ["gets no answer at all", () => void (server.held = new Promise(() => {})), () => void (server.held = null), 11_500],
  ])("asks again when it %s", async (_, fail, mend, within) => {
    await draw(<Page />);
    await away(() => {
      server.role = "viewer";
      fail();
    });
    await pass(100);
    expect(takesInput()).toBe(true);
    mend();
    await pass(within);
    expect(takesInput()).toBe(false);
  });

  it("sends what was typed meanwhile once it hears that the person may edit", async () => {
    await draw(<Page />);
    await away(() => Object.assign(server, { role: "viewer", fails: { [ME]: 1 } }));
    type("Meanwhile");
    await pass(100);
    expect(server.text()).toBe("");
    // Nothing ends the connection, which was opened for reading only.
    server.role = "editor";
    const said = await watch(1500);
    expect(server.text()).toContain("Meanwhile");
    expect(said.join()).not.toContain(SAVING);
    expect(says()).toBe("");
    expect(LocalCopy.marks.size).toBe(0);
  });

  it("says after a reload too that words typed meanwhile aren't saved", async () => {
    await draw(<Page />);
    await away(() => Object.assign(server, { role: "viewer", fails: { [ME]: 100 } }));
    type("Meanwhile");
    await pass(500);
    await leave();
    server.fails = {};
    await draw(<Page />);
    await pass(300);
    expect(written()).toContain("Meanwhile");
    expect(says()).toContain(NOT_SAVED);
  });

  it("asks at once when the role is lowered between the answer and the opening", async () => {
    await draw(<Page />);
    server.end();
    await pass(8);
    server.role = "viewer";
    await pass(100);
    expect(takesInput()).toBe(false);
  });

  it("doesn't go by an answer that was on its way when the connection was ended", async () => {
    await draw(<Page />);
    server.opensReadOnly = true;
    server.end();
    while (!server.open.size) await pass(1);
    // It asks why the page was opened for reading only, and is ended once more before it hears.
    let answerNow = () => {};
    server.held = new Promise((resolve) => (answerNow = resolve));
    await pass(20);
    server.opensReadOnly = false;
    server.end();
    server.held = null;
    answerNow();
    // Ended twice in a moment, it waits a second before it asks, and isn't connected before.
    await pass(800);
    expect(server.open.size).toBe(0);
    await pass(400);
    expect(server.open.size).toBe(1);
    expect(says()).toBe("");
  });

  it.each([
    ["the page is no longer shared", () => (server.role = null), NOT_FOUND],
    ["the sign-in has ended", () => (server.signedIn = null), SIGN_IN],
  ])("learns in the end that %s", async (_, change, text) => {
    await draw(<Page />);
    await away(() => Object.assign(server, { role: "viewer", fails: { [ME]: 1 } }));
    await pass(100);
    change();
    await pass(1500);
    expect(says()).toBe(text);
    expect(server.open.size).toBe(0);
  });

  it("asks no more once it is closed, or while there is no connection", async () => {
    await draw(<Page />);
    await away(() => Object.assign(server, { role: "viewer", fails: { [ME]: 100 } }));
    await pass(100);
    server.drop();
    let before = server.requests.length;
    await pass(20_000);
    expect(server.requests.slice(before).filter((path) => path !== "/health")).toEqual([]);
    await away(() => {});
    await pass(100);
    await leave();
    before = server.requests.length;
    await pass(20_000);
    expect(server.requests.slice(before).filter((path) => path !== "/health")).toEqual([]);
  });

  it("asks less and less often when the connection stays read-only although the person may edit", async () => {
    await draw(<Page />);
    server.opensReadOnly = true;
    const asked = server.requests.length;
    server.end();
    await pass(1);
    type("Meanwhile");
    const said = await watch(60_000);
    const times = server.requests.slice(asked).filter((path) => path === ME).length;
    expect(times).toBeGreaterThan(5);
    expect(times).toBeLessThan(12);
    expect(said.join()).not.toContain(SAVING);
    server.opensReadOnly = false;
    await pass(11_000);
    expect(server.text()).toContain("Meanwhile");
    expect(says()).toBe("");
  });
});

describe("a page that may be edited again", () => {
  it.each([
    ["unlocked", () => void (server.locked = true), () => void (server.locked = false)],
    ["given to edit", () => void (server.role = "viewer"), () => void (server.role = "editor")],
  ])("takes what is typed when it was %s while the network was away", async (_, before, meanwhile) => {
    before();
    await draw(<Page />);
    expect(takesInput()).toBe(false);
    const asked = server.requests.length;
    await away(meanwhile);
    await pass(200);
    expect(type("Back again")).toBe(true);
    await pass(100);
    expect(server.text()).toContain("Back again");
    expect(says()).toBe("");
    // Nobody opened the page by that.
    expect(server.requests.slice(asked).filter((path) => path !== "/health").sort()).toEqual([ME, DETAILS]);
  });

  it("asks again for that too when it gets no answer", async () => {
    server.locked = true;
    await draw(<Page />);
    await away(() => Object.assign(server, { locked: false, fails: { [DETAILS]: 2 } }));
    await pass(2000);
    expect(takesInput()).toBe(false);
    await pass(1500);
    expect(takesInput()).toBe(true);
  });

  it("does so in a synced block", async () => {
    server.role = "viewer";
    await draw(<Block />);
    expect(takesInput()).toBe(false);
    // A block reads itself once more a few seconds after it appeared.
    await pass(5000);
    await away(() => (server.role = "editor"));
    await pass(200);
    expect(takesInput()).toBe(true);
  });

  // The server opens these for writing, as the person may edit them elsewhere.
  it.each([
    ["a synced block in a version being shown", () => <Block pageId={null} isEditable={false} />],
    ["a synced block in a page that is only read", () => <Block isEditable={false} />],
  ])("stays read-only, and asks nothing, in %s", async (_, shown) => {
    await draw(shown());
    await pass(5000);
    const asked = server.requests.length;
    await away(() => {});
    await pass(5000);
    expect(find("[data-editor-shown]")).not.toBeNull();
    expect(takesInput()).toBe(false);
    expect(server.requests.slice(asked).filter((path) => path !== "/health")).toEqual([]);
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

  describe("and hears that the server may be back", () => {
    /** When the live connection was tried, in seconds from the loss. */
    let tries: number[];
    let lost: number;
    beforeEach(() => {
      // The library waits for a random time, up to 30 seconds: here for the longest there is.
      vi.spyOn(Math, "random").mockReturnValue(0.99);
      const Socket = WebSocket;
      vi.stubGlobal(
        "WebSocket",
        class extends Socket {
          constructor(url: string) {
            super(url);
            tries.push((Date.now() - lost) / 1000);
          }
        },
      );
      tries = [];
    });
    afterEach(() => void vi.mocked(Math.random).mockRestore());

    /** Opens the page, and takes the server away for some seconds. */
    const without = async (seconds: number, tab: () => ReactNode = Page) => {
      const Tab = tab;
      await draw(<Tab />);
      expect(server.open.size).toBe(1);
      server.drop();
      lost = Date.now();
      tries = [];
      await pass(seconds * 1000);
    };
    const online = () => window.dispatchEvent(new Event("online"));
    /** Whatever else the app asks for. */
    const ask = () => act(async () => void api("/health").catch(() => {}));

    it.each<[string, () => unknown]>([
      ["the browser is online again", online],
      ["another request is answered", ask],
      [
        "the tab is shown",
        () => {
          Object.assign(document, { visibilityState: "visible" });
          window.dispatchEvent(new Event("visibilitychange"));
        },
      ],
    ])("is connected at once when %s", async (_, sign) => {
      await without(24);
      // Something else has failed meanwhile.
      await ask();
      await pass(1000);
      type("On the train");
      server.reachable = true;
      await pass(100);
      expect(server.open.size).toBe(0);
      await act(async () => void sign());
      await pass(100);
      expect(server.open.size).toBe(1);
      expect(server.text()).toContain("On the train");
    });

    it("is connected with the line for the news, which the browser tries every five seconds", async () => {
      vi.stubGlobal("EventSource", NewsLine);
      await without(0, () => {
        useLiveEvents(true);
        return <Page />;
      });
      NewsLine.made.at(-1)!.cut();
      await pass(24_000);
      expect(server.open.size).toBe(0);
      server.reachable = true;
      await pass(5100);
      expect(server.open.size).toBe(1);
    });

    it("tries no more often than before without such a sign, nor when the tab is only hidden", async () => {
      await without(20);
      Object.assign(document, { visibilityState: "hidden" });
      window.dispatchEvent(new Event("visibilitychange"));
      await pass(45_000);
      expect(tries.map(Math.round)).toEqual([1, 2, 4, 8, 16, 32, 61]);
    });

    it("tries early once in ten seconds at most, however many signs there are", async () => {
      await without(0.5);
      const early: number[] = [];
      for (let second = 0; second < 40; second++) {
        const before = tries.length;
        await act(async () => void online());
        if (tries.length > before) early.push(second);
        await pass(1000);
      }
      expect(early.length).toBeGreaterThan(1);
      expect(early.length).toBeLessThanOrEqual(4);
      expect(early.slice(1).every((second, i) => second - early[i]! >= 10)).toBe(true);
    });

    it("waits all the same for the answer when it has asked where it stands", async () => {
      await draw(<Page />);
      let answerNow = () => {};
      server.held = new Promise((resolve) => (answerNow = resolve));
      server.end();
      await pass(100);
      lost = Date.now();
      tries = [];
      await act(async () => void online());
      await pass(5000);
      expect(tries).toEqual([]);
      server.held = null;
      answerNow();
      await pass(100);
      expect(tries).toHaveLength(1);
    });

    it("tries nothing once it is left", async () => {
      await without(5);
      await leave();
      tries = [];
      await act(async () => void online());
      await pass(40_000);
      expect(tries).toEqual([]);
    });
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
    expect([...LocalCopy.marks.keys()].filter((mark) => mark.endsWith(" notTaken"))).toEqual([]);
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
    expect(says()).toContain("Deleted or not shared with you");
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
  let tell: (event: object) => void;
  const hearNews = () =>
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
  const NEWS: [string, object][] = [
    ["it", { type: "access" }],
    ["the page itself", { type: "page", pageId: "p1" }],
  ];

  it.each(NEWS)("reads the open page again when there are any of %s, which is no visit", async (_, news) => {
    hearNews();
    function Listening() {
      useLiveEvents(true);
      return <Page />;
    }
    await draw(<Listening />);
    expect(server.visits).toEqual(["/pages/p1"]);
    server.role = "viewer";
    // One after the other, as somebody types in its title.
    for (const wait of [2, 100]) {
      act(() => tell(news));
      await pass(wait);
    }
    expect(takesInput()).toBe(false);
    expect(server.requests.filter((one) => one === "/pages/p1").length).toBeGreaterThan(1);
    expect(server.visits).toEqual(["/pages/p1"]);
  });

  it.each(NEWS)("reads a page that was left as it is opened again after news of %s, and that is a visit", async (_, news) => {
    hearNews();
    let show: (shown: boolean) => void = () => {};
    function Listening() {
      useLiveEvents(true);
      const [shown, setShown] = useState(true);
      show = setShown;
      return shown ? <Page /> : null;
    }
    await draw(<Listening />);
    act(() => show(false));
    const { length } = server.requests;
    act(() => tell(news));
    await pass(100);
    expect(server.requests.slice(length)).not.toContain("/pages/p1");
    act(() => show(true));
    await pass(100);
    expect(server.visits).toEqual(["/pages/p1", "/pages/p1"]);
  });

  /** A tab that shows a database, say: it has the line with the news, and a list as the sidebar does, but no editor. */
  const TABLE = "A table";
  function Table() {
    useLiveEvents(true);
    useWorkspaces();
    return <p>{TABLE}</p>;
  }
  const LISTS = "/workspaces";
  const line = () => NewsLine.made.at(-1)!;
  /** The requests for an address since the one at `first`. */
  const asked = (path: string, first: number) => server.requests.slice(first).filter((one) => one === path).length;
  const drawTab = async (tab: () => ReactNode) => {
    vi.stubGlobal("EventSource", NewsLine);
    const Tab = tab;
    await draw(<Tab />);
  };

  it("leads to the sign-in page once somebody has signed out in another tab, with one question", async () => {
    await drawTab(Table);
    const first = server.requests.length;
    server.signedIn = null;
    line().cut();
    await pass(4900);
    expect(says()).toBe(TABLE);
    expect(server.requests.length).toBe(first);
    await pass(600);
    expect(says()).toBe(SIGN_IN);
    // The question, and what the app reads anew then.
    expect(asked(ME, first)).toBe(2);
    await pass(60_000);
    expect(asked(ME, first)).toBe(2);
    expect(NewsLine.made).toHaveLength(1);
  });

  it("comes again after something in front of the server has refused it, and what was missed is read", async () => {
    await drawTab(Table);
    const first = server.requests.length;
    // The server starts again behind its proxy.
    Object.assign(server, { newsRefused: 503, fails: { [ME]: 3 } });
    line().cut();
    await pass(8500);
    expect(NewsLine.made).toHaveLength(1);
    server.newsRefused = null;
    const before = asked(LISTS, first);
    await pass(5000);
    expect(NewsLine.made).toHaveLength(2);
    expect(line().readyState).toBe(1);
    expect(pauses(first).slice(0, 3)).toEqual([1, 2, 5]);
    expect(asked(LISTS, first)).toBe(before + 1);
    expect(says()).toBe(TABLE);
  });

  it("is asked for less and less often while it alone is refused, and begins anew once it was open", async () => {
    await drawTab(Table);
    const first = server.requests.length;
    server.newsRefused = 503;
    line().cut();
    await pass(35_000);
    expect(pauses(first)).toEqual([1, 2, 5, 10, 10]);
    server.newsRefused = null;
    await pass(11_000);
    expect(line().readyState).toBe(1);
    const lines = NewsLine.made.length;
    const second = server.requests.length;
    server.newsRefused = 503;
    line().cut();
    await pass(8500);
    expect(pauses(second)).toEqual([1, 2]);
    expect(NewsLine.made.length).toBe(lines + 3);
  });

  it("asks nothing while the browser is only connecting it again, and once when it has", async () => {
    await drawTab(Table);
    const first = server.requests.length;
    server.reachable = false;
    line().cut();
    await pass(30_000);
    expect(server.requests.length).toBe(first);
    server.reachable = true;
    await pass(6000);
    expect(NewsLine.made).toHaveLength(1);
    expect(asked(ME, first)).toBe(1);
    await pass(60_000);
    expect(asked(ME, first)).toBe(1);
    expect(says()).toBe(TABLE);
  });

  describe("for another person who has signed in in another tab", () => {
    /** Whose changes the app says it keeps as it is loaded anew: what is typed is saved at that moment. */
    let keeps: unknown[];
    beforeEach(() => {
      keeps = [];
      reload.mockImplementation(() => void keeps.push(keptFor()));
    });

    it.each<[string, () => ReactNode, () => void]>([
      // The browser connects it again after 5 seconds, with the cookie of the other person.
      ["by the line that opens again", Table, () => line().cut()],
      ["by the line that is refused", Table, () => line().refuse()],
      ["by an open editor", Page, () => server.end()],
    ])("loads the app anew once, and nothing typed is saved as theirs: found out %s", async (_, tab, notice) => {
      await drawTab(tab);
      expect(keptFor()).toBe("alex");
      server.signedIn = "robin";
      notice();
      await pass(15_000);
      expect(keeps).toEqual([null]);
    });
  });

  it("and an open editor find out together, and the app is read anew once", async () => {
    await drawTab(() => {
      useLiveEvents(true);
      return <Page />;
    });
    const first = server.requests.length;
    server.signedIn = null;
    server.end();
    line().refuse();
    await pass(1000);
    expect(says()).toBe(SIGN_IN);
    // Each asks for itself, and what the app reads anew then serves both.
    expect(asked(ME, first)).toBe(3);
    expect(asked("/setup", first)).toBe(1);
  });

  it("is over with the app: nothing is asked any more, and no line is opened", async () => {
    await drawTab(Table);
    Object.assign(server, { newsRefused: 503, fails: { [ME]: 100 } });
    line().cut();
    await pass(7000);
    await leave();
    const first = server.requests.length;
    const lines = NewsLine.made.length;
    await pass(60_000);
    expect(server.requests.slice(first).filter((path) => path !== "/health")).toEqual([]);
    expect(NewsLine.made).toHaveLength(lines);
    expect(line().readyState).toBe(NewsLine.CLOSED);
  });

  describe("when it is open again and there is no answer to who is signed in", () => {
    /** The line is cut and opens again after five seconds; so many questions then get no answer. */
    const reopened = async (unanswered: number) => {
      await drawTab(Table);
      server.fails = { [ME]: unanswered };
      const first = server.requests.length;
      line().cut();
      await pass(5000);
      expect(line().readyState).toBe(1);
      expect(asked(ME, first)).toBe(1);
      return first;
    };

    it("asks again, less and less often, until it hears that it is somebody else", async () => {
      const first = await reopened(4);
      server.signedIn = "robin";
      await pass(17_000);
      expect(reload).not.toHaveBeenCalled();
      await pass(1500);
      expect(pauses(first)).toEqual([1, 2, 5, 10]);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(NewsLine.made).toHaveLength(1);
    });

    it("asks no more once it knows that it is the same person", async () => {
      const first = await reopened(2);
      await pass(60_000);
      expect(pauses(first)).toEqual([1, 2]);
      expect(says()).toBe(TABLE);
    });

    it("goes to the sign-in page when nobody is", async () => {
      await reopened(1);
      server.signedIn = null;
      await pass(1500);
      expect(says()).toBe(SIGN_IN);
    });

    it("asks nothing while it is closed, and begins anew when it opens, with one row of questions", async () => {
      const first = await reopened(100);
      // Closed and open again while an answer is awaited, and then while it waits to ask again.
      await pass(8500);
      expect(pauses(first)).toEqual([1, 2, 5]);
      let go = () => {};
      server.held = new Promise((done) => (go = done));
      await pass(9900);
      expect(asked(ME, first)).toBe(5);
      line().cut();
      await pass(4900);
      server.held = null;
      go();
      expect(asked(ME, first)).toBe(5);
      const second = server.requests.length;
      await pass(8800);
      expect(pauses(second)).toEqual([1, 2, 5]);
      const third = server.requests.length;
      line().cut();
      await pass(4900);
      expect(asked(ME, third)).toBe(0);
      await pass(8800);
      expect(pauses(third)).toEqual([1, 2, 5]);
      expect(NewsLine.made).toHaveLength(1);
    });

    it("leaves the asking to the line's own tries once that is refused", async () => {
      await reopened(100);
      await pass(1500);
      const first = server.requests.length;
      server.newsRefused = 503;
      line().refuse();
      await pass(19_000);
      expect(pauses(first)).toEqual([1, 2, 5, 10]);
      expect(NewsLine.made).toHaveLength(1);
    });

    it("is over with the app", async () => {
      await reopened(100);
      await pass(1500);
      await leave();
      const first = server.requests.length;
      await pass(60_000);
      expect(asked(ME, first)).toBe(0);
    });
  });

  describe("on its first line", () => {
    /** The signs that the server may be back, which the line gives when it is open again. */
    const signs = vi.fn();
    let stop: () => void;
    beforeEach(async () => {
      // A case before may have left the server away: its first answer would be such a sign too.
      void api("/setup");
      await pass(10);
      signs.mockReset();
      stop = onBack(signs);
    });
    afterEach(() => stop());

    it("reads nothing again when that opens at once", async () => {
      await drawTab(Table);
      expect(line().readyState).toBe(1);
      await pass(5000);
      expect(asked(ME, 0)).toBe(1);
      expect(asked(LISTS, 0)).toBe(1);
      expect(signs).not.toHaveBeenCalled();
    });

    it("reads what was missed when that was refused, once a line opens", async () => {
      server.newsRefused = 503;
      await drawTab(Table);
      expect(asked(LISTS, 0)).toBe(1);
      server.newsRefused = null;
      await pass(5000);
      expect(line().readyState).toBe(1);
      expect(asked(LISTS, 0)).toBe(2);
      // As the app was drawn, as the line was refused, before the next one, and now that it is open.
      expect(asked(ME, 0)).toBe(4);
      expect(signs).toHaveBeenCalledTimes(1);
    });

    it("reads what was missed when that didn't come about for want of a network, once the browser has opened it", async () => {
      // The server goes just as the app is drawn.
      await drawTab(() => {
        if (!NewsLine.made.length) server.reachable = false;
        return <Table />;
      });
      expect(line().readyState).toBe(0);
      const first = server.requests.length;
      server.reachable = true;
      await pass(5000);
      expect(line().readyState).toBe(1);
      expect(NewsLine.made).toHaveLength(1);
      expect(asked(LISTS, first)).toBe(1);
      expect(asked(ME, first)).toBe(1);
      expect(signs).toHaveBeenCalled();
    });
  });
});

describe("a page that holds a kind of block this app is too old for", () => {
  const OUTDATED = "need a newer version of the app";

  it("is never opened, says that loading the app anew helps, and takes no input", async () => {
    server.outdated = true;
    await draw(<Page />);
    expect(says()).toContain(OUTDATED);
    expect(takesInput()).toBe(false);
    // It doesn't knock again and again.
    const asked = server.tokens.length;
    await pass(90_000);
    expect(server.tokens).toHaveLength(asked);
    expect(says()).toContain(OUTDATED);
    act(() => propsOf(find("[data-reload]")!).onClick());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("closes under the hands of who writes in it as such a block comes, and keeps the words for the newer app", async () => {
    await draw(<Page />);
    server.outdated = true;
    server.end();
    await pass(1);
    expect(type("Meanwhile")).toBe(true);
    await pass(500);
    expect(says()).toContain(OUTDATED);
    expect(takesInput()).toBe(false);
    expect(server.text()).not.toContain("Meanwhile");
    await leave();
    server.outdated = false;
    await draw(<Page />);
    await pass(300);
    expect(server.text()).toContain("Meanwhile");
  });

  it("says so in a synced block too", async () => {
    server.outdated = true;
    await draw(<Block />);
    expect(says()).toContain(OUTDATED);
    expect(takesInput()).toBe(false);
  });

  it("is asked for with what this app knows", async () => {
    await draw(<Page />);
    expect([...server.open].map(({ socket }) => socket.url)).toEqual([`ws://app/collab?contentVersion=${CONTENT_VERSION}`]);
  });
});

describe("this device's copy from before an update", () => {
  const older = "nootion-page-p1";
  const newer = `nootion-page-v${CONTENT_VERSION}-p1`;
  const write = (into: Y.Doc, line: string) => {
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText(line)]);
    into.getXmlFragment("default").push([p]);
  };
  const words = (line: string) => {
    const before = new Y.Doc();
    write(before, "Deleted again");
    before.getXmlFragment("default").delete(0, 1);
    write(before, line);
    return [Y.encodeStateAsUpdate(before)];
  };
  const day = 24 * 60 * 60_000;
  const daysGoBy = (days: number) => vi.setSystemTime(Date.now() + days * day);
  const openAgain = async () => {
    await leave();
    await draw(<Page />);
    await pass(200);
  };
  /** Another tab, from before the update, that has the page open without a connection. As there, it lets go of a copy that is deleted. */
  const olderTab = async () => {
    const open = new Y.Doc();
    const copy = new LocalCopy(older, open);
    await pass(10);
    copy.db!.addEventListener("versionchange", () => void copy.destroy(), { once: true });
    return (line: string) => write(open, line);
  };
  beforeEach(() => void vi.stubGlobal("indexedDB", { databases: async () => [...LocalCopy.stores.keys()].map((name) => ({ name })) }));

  it("is taken over with what was typed without a connection", async () => {
    LocalCopy.stores.set(older, words("On the train"));
    await draw(<Page />);
    await pass(200);
    expect(written()).toContain("On the train");
    expect(server.text()).toContain("On the train");
    await openAgain();
    expect(server.text().match(/On the train/g)).toHaveLength(1);
  });

  it.each([
    ["with something in it", ["On the train"]],
    ["that was empty", []],
  ])("goes on keeping what a tab from before the update writes into a page %s, after the newer app has opened it as well", async (_, before) => {
    for (const line of before) LocalCopy.stores.set(older, words(line));
    const typeThere = await olderTab();
    await draw(<Page />);
    await pass(200);
    typeThere("In the old tab");
    expect(written()).not.toContain("In the old tab");
    await openAgain();
    typeThere("And on");
    await openAgain();
    for (const line of [...before, "In the old tab", "And on"]) expect(server.text().split(line), line).toHaveLength(2);
  });

  it("goes once nothing new has come into it for a month", async () => {
    LocalCopy.stores.set(older, words("On the train"));
    const typeThere = await olderTab();
    await draw(<Page />);
    daysGoBy(20);
    typeThere("In the old tab");
    await openAgain();
    daysGoBy(20);
    await openAgain();
    expect(LocalCopy.stores.has(older)).toBe(true);
    daysGoBy(11);
    await openAgain();
    expect([...LocalCopy.stores.keys()]).toEqual([newer]);
    expect([...LocalCopy.marks.keys()]).toEqual([]);
    expect(server.text()).toContain("In the old tab");
  });

  it("isn't made where there was none, also in a browser that can't say which there are", async () => {
    for (const browser of [indexedDB, {}]) {
      vi.stubGlobal("indexedDB", browser);
      await draw(<Page />);
      await pass(200);
      expect([...LocalCopy.stores.keys()]).toEqual([newer]);
      await leave();
    }
    LocalCopy.stores.set(older, words("On the train"));
    await draw(<Page />);
    await pass(200);
    expect(server.text()).toContain("On the train");
  });

  it("opens the page without a connection, as before", async () => {
    LocalCopy.stores.set(older, words("On the train"));
    await draw(<Page />);
    server.drop();
    await pass(100);
    expect(takesInput()).toBe(true);
    expect(says()).toContain(KEPT);
  });

  it("isn't written into by the newer app: an older tab that opens the page from it can't take out what it doesn't know", async () => {
    await draw(<Page />);
    act(() => server.doc.getXmlFragment("default").push([new Y.XmlElement("nestedBlock")]));
    type("Afterwards");
    await pass(200);
    expect(LocalCopy.stores.has(older)).toBe(false);
    // A tab from before the update makes one as it opens the page. What is typed there is taken over the next time.
    const typeThere = await olderTab();
    typeThere("In the old tab");
    await openAgain();
    expect(server.text()).toContain("In the old tab");
    expect(server.text()).toContain("nestedblock");
    expect(LocalCopy.stores.get(older)!.some((update) => new TextDecoder().decode(update).includes("nestedBlock"))).toBe(false);
  });

  it("still says that the last words in it weren't saved, when the page is only read by now", async () => {
    LocalCopy.stores.set(older, words("Too late"));
    LocalCopy.marks.set(`${older} notTaken`, 1);
    server.role = "viewer";
    await draw(<Page />);
    await pass(500);
    expect(written()).toContain("Too late");
    expect(says()).toContain(NOT_SAVED);
    // Once they are, the note that stays in the older copy isn't taken for one about a line which the editor adds by itself.
    server.role = "editor";
    server.end();
    await pass(1500);
    expect(server.text()).toContain("Too late");
    expect(LocalCopy.marks.has(`${older} notTaken`)).toBe(true);
    server.role = "viewer";
    await openAgain();
    addsLine();
    await openAgain();
    await pass(1500);
    expect(says()).toBe("");
  });
});

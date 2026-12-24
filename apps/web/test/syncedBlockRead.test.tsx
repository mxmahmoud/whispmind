import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What a synced block shows when the server can't tell anything about it for a while. Only its answer that there is no
// such block, or none for this person, says "No access": after anything else the block stays, or says that it is asking
// again. A page may hold many of them: they ask together, and not more often than one page does.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));
vi.mock("@tiptap/react", async () => (await import("./liveStandIn")).tiptap);
vi.mock("../src/editor/extensions", () => ({ baseExtensions: () => [] }));
vi.mock("../src/editor/suggestion", () => ({ createSuggestionExtension: () => ({}) }));
vi.mock("../src/editor/commands", () => ({ mentionItems: () => () => [], slashItems: () => () => [] }));
vi.mock("../src/editor/blockActions", () => ({ BlockShortcuts: {} }));
vi.mock("../src/editor/syncedBlock", () => ({ copySyncedBlock: () => {}, unsyncBlock: async () => {} }));
vi.mock("../src/plugins/registry", async () => ({ usePlugins: (await import("./liveStandIn")).usePlugins }));

import { SyncedBlockView, syncedKey } from "../src/editor/SyncedBlockView";
import { draw, FakeEditor, find, pass, queries, says, server, setup, takesInput, teardown, watch } from "./liveStandIn";

const NO_ACCESS = "No access to this content";
const OFFLINE = "You're offline: this needs a connection to the server.";
const AGAIN = "Connecting again…";
const WAITS = `${OFFLINE} ${AGAIN}`;
const SIGN_IN = "The sign-in page";
const ME = "/auth/me";
const READ = "/synced-blocks/p1";

function Block({ id = "p1" }: { id?: string }) {
  const props = { node: { attrs: { sourceId: id } }, extension: { options: { pageId: "p0", ancestors: [], pdfPreview: false } }, editor: { isEditable: true }, updateAttributes: () => {}, getPos: () => 0 };
  return <SyncedBlockView {...(props as unknown as Parameters<typeof SyncedBlockView>[0])} />;
}
/** A page with these blocks; `show` goes to one with others. */
let show: (blocks: string[]) => void;
function Page({ blocks }: { blocks: string[] }) {
  const [shown, setShown] = useState(blocks);
  show = setShown;
  return shown.map((id, i) => <Block key={i} id={id} />);
}

/** What the server answers in place of a block, if not what the stand-in says. */
let refuses: number | null;
beforeEach(() => {
  setup();
  refuses = null;
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  // The stand-in knows one block: every other is asked for as that one.
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    const block = url.startsWith("/api/synced-blocks/");
    const answer = await others(block ? `/api${READ}` : url, init);
    return block && refuses ? new Response(JSON.stringify({ error: "refused", message: "Refused" }), { status: refuses, headers: { "content-type": "application/json" } }) : answer;
  });
});
afterEach(teardown);

/** The requests since the one at `first`, and the pauses between those for blocks, in seconds. */
const asked = (path: string, first = 0) => server.requests.slice(first).filter((one) => one === path).length;
const pauses = (first = 0) => {
  const at = server.times.slice(first).filter((_, i) => server.requests[first + i] === READ);
  return at.slice(1).map((time, i) => Math.round((time - at[i]!) / 100) / 10);
};
/** The app reads the block again by itself, as it does when the window gets the focus. */
const readAgain = async () => {
  act(() => void queries.invalidateQueries({ queryKey: syncedKey("p1") }));
  await pass(20);
};

describe("a synced block that can't be read when its page is opened", () => {
  it("says that it is asking again, and comes by itself once the server answers", async () => {
    server.fails = { [READ]: 5 };
    await draw(<Page blocks={["p1"]} />);
    expect(says()).toBe(WAITS);
    expect(await watch(17_000)).toEqual([WAITS]);
    await pass(12_000);
    expect(takesInput()).toBe(true);
    expect(says()).not.toContain(WAITS);
    // It is asked for after 1, 2 and 5 seconds, then every 10; once it was read, one more time, for the pages it is in.
    await pass(60_000);
    expect(pauses()).toEqual([1, 2, 5, 10, 10, 4]);
  });

  it("comes by itself once the network is back", async () => {
    await draw(<Page blocks={[]} />);
    server.drop();
    act(() => show(["p1"]));
    await pass(30_000);
    expect(says()).toBe(WAITS);
    server.reachable = true;
    await pass(11_000);
    expect(takesInput()).toBe(true);
  });

  it("says what the server said when it does answer, but with an error of its own", async () => {
    refuses = 500;
    await draw(<Page blocks={["p1"]} />);
    expect(says()).toBe("Refused Connecting again…");
    refuses = null;
    await pass(1500);
    expect(takesInput()).toBe(true);
  });

  it.each([403, 404])("says that there is no access at once when the server answers %i, and goes on saying it", async (status) => {
    refuses = status;
    await draw(<Page blocks={["p1"]} />);
    expect(says()).toContain(NO_ACCESS);
    await pass(60_000);
    expect(says()).toContain(NO_ACCESS);
    // Every block is read once more a few seconds after it appeared: it may have been pasted a moment ago.
    expect(pauses()).toEqual([4]);
  });

  it("says that there is no access when that is the answer after a failed one", async () => {
    server.role = null;
    server.fails = { [READ]: 1 };
    await draw(<Page blocks={["p1"]} />);
    expect(says()).toBe(WAITS);
    await pass(2000);
    expect(says()).toContain(NO_ACCESS);
    await pass(10_000);
    const first = server.requests.length;
    await pass(60_000);
    expect(says()).toContain(NO_ACCESS);
    expect(asked(READ, first)).toBe(0);
  });

  it("goes to the sign-in when that is over", async () => {
    server.fails = { [READ]: 1 };
    await draw(<Page blocks={["p1"]} />);
    server.signedIn = null;
    await pass(2000);
    expect(says()).toBe(SIGN_IN);
  });

  it("is no longer asked for once its page is left", async () => {
    server.fails = { [READ]: 9 };
    await draw(<Page blocks={["p1"]} />);
    act(() => show([]));
    const first = server.requests.length;
    await pass(60_000);
    expect(server.requests.length).toBe(first);
  });

  // A proxy's sign-in page, say. What the app makes of it is a message for programmers.
  it.each([
    ["a page of its own", 200, "text/html", AGAIN],
    ["a page of its own that is called data", 200, "application/json", AGAIN],
    ["an error page", 502, "text/html", WAITS],
  ])("says that it is asking again, and no more than a person can use, when something else answers with %s", async (_, status, type, said) => {
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    let between = true;
    vi.stubGlobal("fetch", async (url: string, init?: object) =>
      between && url === `/api${READ}` ? new Response("<h1>Sign in to the proxy</h1>", { status, headers: { "content-type": type } }) : others(url, init),
    );
    await draw(<Page blocks={["p1"]} />);
    expect(await watch(4000)).toEqual([said]);
    between = false;
    await pass(6000);
    expect(takesInput()).toBe(true);
  });
});

describe("many synced blocks in a page that can't be read", () => {
  const MANY = Array.from({ length: 20 }, (_, i) => `b${i}`);

  it("are asked for once each time, and who is signed in once for all of them", async () => {
    server.fails = { [READ]: 9999 };
    await draw(<Page blocks={MANY} />);
    const first = server.requests.length;
    await pass(60_000);
    // After 1, 2 and 5 seconds, then every 10: eight times in this minute.
    expect(asked(READ, first)).toBe(8 * MANY.length);
    expect(asked(ME, first)).toBe(8);
    expect(server.requests.length - first).toBe(8 * (MANY.length + 1));
  });

  it("are asked for no more once they were read", async () => {
    server.fails = { [READ]: 2 * MANY.length };
    await draw(<Page blocks={MANY} />);
    await pass(20_000);
    expect(find("[data-synced-inner]")).not.toBeNull();
    expect(says()).not.toContain(WAITS);
    const first = server.requests.length;
    await pass(60_000);
    expect(asked(READ, first)).toBe(0);
  });

  it("are asked for once when they are the same one", async () => {
    server.fails = { [READ]: 9999 };
    await draw(<Page blocks={["p1", "p1", "p1"]} />);
    const first = server.requests.length;
    await pass(60_000);
    expect(asked(READ, first)).toBe(8);
    expect(asked(ME, first)).toBe(8);
  });

  // The app then reads all it holds anew: once for all blocks, not once for each, or it would be the square of their number.
  it.each([
    ["when they are asked for again, together", 1, { [READ]: MANY.length }, () => {}],
    ["when the server ends their connections, each for itself", MANY.length, {}, () => server.end()],
  ])("lead to the sign-in once that is over, with few requests: %s", async (_, questions, fails, notice) => {
    server.fails = { ...fails };
    await draw(<Page blocks={MANY} />);
    // Again after the next sign-in: what was shared the first time is over.
    for (let time = 0; time < 2; time++) {
      const first = server.requests.length;
      server.signedIn = null;
      notice();
      await pass(2000);
      expect(says()).toBe(SIGN_IN);
      expect(asked(READ, first)).toBe(2 * MANY.length);
      expect(asked(ME, first)).toBe(questions + 1);
      // Beside these only whether the first setup is done.
      expect(server.requests.length - first).toBe(2 * MANY.length + questions + 2);
      server.signedIn = "alex";
      server.fails = { ...fails };
      act(() => void queries.resetQueries());
      await pass(500);
      expect(says()).not.toContain(SIGN_IN);
    }
  });
});

describe("a synced block that is open", () => {
  it("stays, with its editor, when it can't be read again", async () => {
    await draw(<Page blocks={["p1"]} />);
    await pass(5000);
    expect(takesInput()).toBe(true);
    const editor = FakeEditor.shown;
    server.fails = { [READ]: 5 };
    server.role = "viewer";
    await readAgain();
    const said = await watch(8000);
    expect(said.join()).not.toMatch(/No access|offline/i);
    expect(FakeEditor.shown).toBe(editor);
    await pass(12_000);
    // What the read was about has come through: the person may only read now.
    expect(FakeEditor.shown).toBe(editor);
    expect(takesInput()).toBe(false);
  });

  it("says that there is no access at once when the server says so", async () => {
    await draw(<Page blocks={["p1"]} />);
    server.role = null;
    await readAgain();
    expect(says()).toContain(NO_ACCESS);
    expect(find("[data-editor-shown]")).toBeNull();
  });
});

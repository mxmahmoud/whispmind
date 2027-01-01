import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atLeast, t } from "@whispmind/shared";

// A link to a block that isn't in its page (any more): the server says where it is, and the app goes there, or says that it is gone.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
/** The block shown for a moment, by where it stands in the page. */
const flashed = vi.hoisted(() => [] as number[]);
vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));
vi.mock("@tiptap/react", async () => (await import("./liveStandIn")).tiptap);
vi.mock("@tiptap/react/menus", () => ({ BubbleMenu: () => null }));
vi.mock("../src/editor/extensions", () => ({ baseExtensions: () => [] }));
vi.mock("../src/editor/suggestion", () => ({ createSuggestionExtension: () => ({}) }));
vi.mock("../src/editor/commands", () => ({ mentionItems: () => () => [], slashItems: () => () => [] }));
vi.mock("../src/editor/BlockHandle", () => ({ BlockHandle: () => null }));
vi.mock("../src/editor/MobileToolbar", () => ({ MobileToolbar: () => null }));
vi.mock("../src/editor/blockAttrs", async (original) => ({ ...(await original<object>()), flashBlock: (_: unknown, pos: number) => (flashed.push(pos), () => {}) }));
vi.mock("../src/plugins/PanelHost", () => ({ EditorPanelSource: () => null }));
vi.mock("../src/plugins/SelectionMenus", () => ({ PluginSelectionButtons: () => null }));
vi.mock("../src/plugins/registry", async () => ({ usePlugins: (await import("./liveStandIn")).usePlugins }));

import { PageEditor } from "../src/editor/PageEditor";
import { usePage } from "../src/lib/queries";
import { drawApp, FakeEditor, pass, says, server, setup, teardown } from "./liveStandIn";

let address: string;
/** What the server answers for a place: where it is, or with which error. */
let place: object | number;
const asked = () => server.requests.filter((path) => path.startsWith("/blocks/"));

beforeEach(() => {
  setup();
  flashed.length = 0;
  place = 404;
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    if (!url.startsWith("/api/blocks/")) return others(url, init);
    server.requests.push(url.slice(4));
    const body = typeof place === "number" ? { error: "x", message: "x" } : place;
    return new Response(JSON.stringify(body), { status: typeof place === "number" ? place : 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(teardown);

function Page() {
  const { pathname, hash } = useLocation();
  address = pathname + hash;
  const page = usePage("p1").data;
  return page ? <PageEditor page={page} canEdit={atLeast(page.role, "editor")} /> : null;
}
async function follow(link: string, ...blocks: typeof FakeEditor.blocks) {
  FakeEditor.blocks = blocks;
  await drawApp(<Page />, link);
  await pass(300);
}
const block = (blockId: string) => ({ type: { name: "paragraph" }, attrs: { blockId } });

describe("a link to a block", () => {
  it("shows the one that is there, and asks nobody", async () => {
    await follow("/page/p1#block-keys", [7, block("keys")]);
    expect(flashed).toEqual([7]);
    expect(asked()).toEqual([]);
  });

  it("goes to the page that the block went to", async () => {
    place = { pageId: "p2", blockId: "keys" };
    await follow("/page/p1#block-keys", [7, block("towels")]);
    expect(asked()).toEqual(["/blocks/keys/place?page=p1"]);
    expect(address).toBe("/page/p2#block-keys");
  });

  it("shows the synced block that the block is in by now", async () => {
    place = { pageId: "p1", blockId: "keys", syncedId: "s1" };
    await follow("/page/p1#block-keys", [3, { type: { name: "syncedBlock" }, attrs: { sourceId: "s0" } }], [5, { type: { name: "syncedBlock" }, attrs: { sourceId: "s1" } }]);
    expect(flashed).toEqual([5]);
    expect(address).toBe("/page/p1#block-keys");
  });

  it("says for a while that it is gone, or not for this person", async () => {
    await follow("/page/p1#block-keys");
    expect(says()).toContain(t("block.linkNotFound"));
    await pass(6100);
    expect(says()).not.toContain(t("block.linkNotFound"));
  });

  it("says nothing of it when the server can't be asked", async () => {
    place = 503;
    await follow("/page/p1#block-keys");
    expect(asked()).toHaveLength(1);
    expect(says()).not.toContain(t("block.linkNotFound"));
  });

  it("is left alone in a row opened at the side: the address is that of the page beside", async () => {
    await follow("/page/db?peek=p1#block-keys");
    expect(asked()).toEqual([]);
    expect(says()).not.toContain(t("block.linkNotFound"));
  });
});

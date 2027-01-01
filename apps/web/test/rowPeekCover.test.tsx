import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The cover of a row opened at the side: it stands there as on the row's own page, and who may change the row adds or
// changes it without leaving the page beside.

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
vi.mock("../src/database/RowProperties", () => ({ RowProperties: () => null }));
vi.mock("../src/database/Popover", () => ({ Popover: ({ children }: { children: React.ReactNode }) => <div data-menu>{children}</div> }));
vi.mock("../src/components/IconPicker", () => ({ IconPicker: () => null }));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/lib/fonts", () => ({ usePageFonts: () => [], usePageFontFamily: () => undefined }));

import { t } from "@whispmind/shared";
import { RowPeek } from "../src/components/RowPeek";
import { useSession } from "../src/lib/session";
import { press, type FakeNode } from "./fakeDom";
import { drawApp, find, pass, server, setup, teardown } from "./liveStandIn";

/** The row as the server has it, and the changes that were sent. */
let row: Record<string, unknown>;
let sent: unknown[];

beforeEach(() => {
  setup();
  row = { kind: "row", breadcrumb: [], cover: null, coverPosition: 50, coverCredit: null };
  sent = [];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
    if (init.method === "PATCH") {
      const change = JSON.parse(init.body!) as object;
      sent.push(change);
      Object.assign(row, change);
      return json({});
    }
    if (url === "/api/covers/sources") return json({ sources: [] });
    const answer = await others(url, init);
    if (!answer.ok || !url.startsWith("/api/pages/p1")) return answer;
    const { page } = (await answer.json()) as { page: object };
    return json({ page: { ...page, ...row } });
  });
});
afterEach(async () => {
  await pass(50);
  await teardown();
});

function Side() {
  const { user, loading } = useSession();
  return loading || !user ? null : <RowPeek />;
}
const openRow = () => drawApp(<Side />, "/?peek=p1");

const buttons = () => find("[data-row-peek]")!.querySelectorAll("button");
const button = (name: string) => buttons().find((b: FakeNode) => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
const choose = async (name: string) => {
  act(() => press(button(name)));
  await pass(50);
};

describe("a row at the side", () => {
  it("shows its cover, which an editor changes there", async () => {
    row.cover = "gradient:ocean";
    await openRow();
    expect(find("[data-row-peek]")!.querySelector("[data-cover]")).not.toBeNull();
    expect(button(t("cover.add"))).toBeUndefined();
    await choose(t("cover.change"));
    await choose(t("cover.gradient.dusk"));
    expect(sent).toEqual([{ cover: "gradient:dusk", coverPosition: 50, coverCredit: null }]);
    expect(find("[data-row-peek]")!.querySelector("[data-cover]")).not.toBeNull();
    expect(find("[data-menu]")).toBeNull();
  });

  it("offers an editor to add a first cover, which stands there at once", async () => {
    await openRow();
    expect(find("[data-cover]")).toBeNull();
    await choose(t("cover.add"));
    await choose(t("cover.gradient.forest"));
    expect(sent).toEqual([{ cover: "gradient:forest", coverPosition: 50, coverCredit: null }]);
    expect(find("[data-row-peek]")!.querySelector("[data-cover]")).not.toBeNull();
    expect(button(t("cover.add"))).toBeUndefined();
  });

  it("says from which column its cover is, which is changed there and only moved here", async () => {
    Object.assign(row, { cover: "/api/attachments/f1", coverProperty: { id: "photo", name: "Photo" } });
    await openRow();
    const panel = find("[data-row-peek]")!;
    expect(panel.querySelector("[data-cover-from]")!.textContent).toBe(t("cover.fromProperty", { name: "Photo" }));
    expect([button(t("cover.change")), button(t("cover.add"))]).toEqual([undefined, undefined]);
    await choose(t("cover.reposition"));
    await choose(t("cover.savePosition"));
    expect(sent).toEqual([{ coverPosition: 50 }]);
  });

  it.each([
    ["who may only read it", () => void (server.role = "viewer")],
    ["while it is locked", () => void (server.locked = true)],
  ])("lets nobody change its cover %s", async (_, so) => {
    so();
    row.cover = "gradient:ocean";
    await openRow();
    expect(find("[data-cover]")).not.toBeNull();
    expect(button(t("cover.change"))).toBeUndefined();
    expect(button(t("cover.add"))).toBeUndefined();
  });

  it("without a cover offers nothing to who may only read it", async () => {
    server.role = "viewer";
    await openRow();
    expect(find("[data-editor-shown]")).not.toBeNull();
    expect(button(t("cover.add"))).toBeUndefined();
  });
});

import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changedShortcuts, t, type PublicUser, type Shortcuts } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// My account, Keyboard shortcuts: a press on the keys of one, then the new ones.

const sent = vi.hoisted(() => [] as Shortcuts[]);
const server = vi.hoisted(() => ({ me: {} as PublicUser, refuses: false }));
vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (_: string, { body }: { body: { shortcuts: Shortcuts } }) => {
    sent.push(body.shortcuts);
    if (server.refuses) throw new Error("No connection");
    server.me = { ...server.me, shortcuts: changedShortcuts(body.shortcuts) };
    return { user: server.me };
  },
}));

import { ShortcutSettings } from "../src/components/ShortcutSettings";

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
beforeEach(async () => {
  doc = new FakeDocument();
  sent.length = 0;
  Object.assign(server, { me: { role: "member", dailyNotes: true, shortcuts: {} }, refuses: false });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { platform: "Win32", userAgent: "" });
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
function Mine() {
  const [user, setUser] = useState(server.me);
  return <ShortcutSettings user={user} onSaved={setUser} />;
}
const open = (me: Partial<PublicUser> = {}) => act(async () => (Object.assign(server.me, me), root.render(<Mine />)));
const rows = () => doc.body.querySelectorAll("[data-shortcut]").map((li) => li.getAttribute("data-shortcut"));
const row = (id: string) => doc.body.querySelector(`[data-shortcut='${id}']`)!;
const keys = (id: string) => row(id).querySelector("[data-shortcut-keys]")!;
const says = () => doc.body.querySelector("[role='alert']")!.textContent;
const change = (id: string) => act(async () => press(keys(id)));
/** A key pressed on the button; whether it went on to the app, and to the browser. */
async function key(id: string, e: object) {
  const went = { on: true, browser: true };
  const event = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, ...e };
  await act(async () => propsOf(keys(id)).onKeyDown({ ...event, nativeEvent: { ...event, isComposing: false, keyCode: 0 }, preventDefault: () => (went.browser = false), stopPropagation: () => (went.on = false) }));
  await settled();
  return went;
}
const ctrlP = { key: "p", code: "KeyP", ctrlKey: true };

describe("the keyboard shortcuts in My account", () => {
  it("are those of the app that this person has: two for a guest, and no note without daily notes", async () => {
    await open();
    expect(rows()).toEqual(["search", "sidebar", "journal", "capture"]);
    expect(rows().map((id) => keys(id!).textContent)).toEqual(["Ctrl K", "Ctrl \\", "Ctrl Alt J", "Ctrl Alt N"]);
    await act(async () => root.render(null));
    await open({ dailyNotes: false });
    expect(rows()).toEqual(["search", "sidebar", "capture"]);
    await act(async () => root.render(null));
    await open({ role: "guest", dailyNotes: true });
    expect(rows()).toEqual(["search", "sidebar"]);
  });

  it("change with the keys pressed next, which the app doesn't take, and go back with the arrow", async () => {
    await open();
    await change("search");
    expect(keys("search").textContent).toBe(t("shortcuts.press"));
    // Ctrl is only held for the next one.
    await key("search", { key: "Control", ctrlKey: true });
    expect(await key("search", ctrlP)).toEqual({ on: false, browser: false });
    expect(sent).toEqual([{ search: "Mod+P" }]);
    expect(keys("search").textContent).toBe("Ctrl P");
    await act(async () => press(row("search").querySelector("[data-shortcut-reset]")!));
    await settled();
    expect(keys("search").textContent).toBe("Ctrl K");
    expect(row("search").querySelector("[data-shortcut-reset]")).toBeNull();
  });

  it("are left with Escape and with Tab, and removed with Delete", async () => {
    await open();
    await change("sidebar");
    expect(await key("sidebar", { key: "Escape" })).toEqual({ on: false, browser: false });
    expect(keys("sidebar").textContent).toBe("Ctrl \\");
    await change("sidebar");
    expect(await key("sidebar", { key: "Tab" })).toEqual({ on: true, browser: true });
    expect(sent).toEqual([]);
    await change("sidebar");
    await key("sidebar", { key: "Delete" });
    expect(sent).toEqual([{ sidebar: "" }]);
    expect(keys("sidebar").textContent).toBe(t("shortcuts.none"));
  });

  it("say why some keys can't be given, and wait for others", async () => {
    await open();
    await change("search");
    await key("search", { key: "x", code: "KeyX" });
    expect(says()).toBe("Hold Ctrl / Alt and press another key.");
    await key("search", { key: "b", code: "KeyB", ctrlKey: true });
    expect(says()).toBe("The editor or the browser uses Ctrl B.");
    expect(keys("search").textContent).toBe(t("shortcuts.press"));
    await key("search", { key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    expect(says()).toBe("Ctrl Alt N is taken: Quick capture.");
    expect(sent).toEqual([]);
    await change("search");
    await key("search", ctrlP);
    expect(says()).toBe("");
    expect(sent).toHaveLength(1);
  });

  it("stay as they were when that can't be stored, and say so", async () => {
    server.refuses = true;
    await open();
    await change("search");
    await key("search", ctrlP);
    expect(says()).toBe("No connection");
    expect(keys("search").textContent).toBe("Ctrl K");
  });
});

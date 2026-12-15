import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendEntry,
  gestureKind,
  gestureTarget,
  notedLink,
  notedPath,
  readStartupLog,
  startupEntry,
  type StartupEntry,
} from "../src/lib/startupLog";
import { clearOfflineData } from "../src/lib/offline";

describe("startup log", () => {
  it("notes the state the previous run left", () => {
    const now = Date.parse("2026-12-15T10:00:10Z");
    const entry = startupEntry(
      now,
      { type: "navigate", path: "/page/b", standalone: true },
      { path: "/page/a", left: true, gesture: { kind: "swipe-down", target: "sidebar /page/b", at: now - 300 } },
    );
    expect(entry).toEqual({
      at: "2026-12-15T10:00:10.000Z",
      type: "navigate",
      path: "/page/b",
      standalone: true,
      before: { path: "/page/a", hidden: false, leftNormally: true, gesture: { kind: "swipe-down", target: "sidebar /page/b", msBefore: 300 } },
    });
  });

  it("tells a return from the background", () => {
    const now = 1_000_000;
    const entry = startupEntry(now, { type: "reload", path: "/", standalone: true, discarded: true }, { path: "/page/a", hiddenAt: now - 60_000 });
    expect(entry.before).toEqual({ path: "/page/a", hidden: true, hiddenFor: 60_000, leftNormally: false });
    expect(entry.discarded).toBe(true);
  });

  it("keeps the last twenty, newest first", () => {
    let log: StartupEntry[] = [];
    for (let i = 0; i < 25; i++) log = appendEntry(log, { at: String(i), type: "navigate", path: "/", standalone: false });
    expect(log).toHaveLength(20);
    expect(log[0].at).toBe("24");
  });

  it("names gestures", () => {
    expect(gestureKind(2, 3)).toBe("tap");
    expect(gestureKind(4, 40)).toBe("swipe-down");
    expect(gestureKind(0, -40)).toBe("swipe-up");
    expect(gestureKind(50, 5)).toBe("swipe");
  });
});

/** An element inside the given ancestors (selectors it matches through closest()), in a link to `href` if given. */
function inside(ancestors: string[], href?: string) {
  return {
    closest: (selector: string) =>
      selector === "a"
        ? href
          ? { getAttribute: () => href }
          : null
        : selector.split(",").some((s) => ancestors.includes(s.trim()))
          ? {}
          : null,
  } as unknown as Element;
}

describe("where a gesture began", () => {
  beforeEach(() => vi.stubGlobal("location", { href: "https://wm.example/page/p0", pathname: "/page/p0" }));
  afterEach(() => vi.unstubAllGlobals());

  it("tells the app's sidebar and tab bar from the page, with the link touched", () => {
    expect(gestureTarget(inside(["[data-sidebar]"], "/page/p1"))).toBe("sidebar /page/p1");
    expect(gestureTarget(inside(["[data-tab-bar]"]))).toBe("tab bar");
    expect(gestureTarget(inside([], "/page/p2"))).toBe("page /page/p2");
    expect(gestureTarget(null)).toBe("page");
  });

  it("counts other panels and a database's view tabs as the page", () => {
    // The comments panel and a row's peek are <aside> elements; a database's view tabs are a tablist.
    expect(gestureTarget(inside(["aside", "[role=tablist]"]))).toBe("page");
  });

  it("notes no address that could hold a secret", () => {
    // A calendar block's "Open in app": the feed's address is its only key.
    expect(gestureTarget(inside([], "webcal://wm.example/api/ical/feed-secret.ics"))).toBe("page external link (webcal)");
    expect(gestureTarget(inside(["[data-sidebar]"], "/p/link-secret/page-1"))).toBe("sidebar /p/:token/page-1");
  });
});

describe("addresses noted", () => {
  const here = "https://wm.example/page/p0";

  it("keeps the path of the app's own links, without what follows it", () => {
    expect(notedLink("/page/p1?peek=r1#block-2", here)).toBe("/page/p1");
    expect(notedLink("https://wm.example/trash", here)).toBe("/trash");
    expect(notedLink("#heading", here)).toBe("/page/p0");
  });

  it("leaves out the token of public links, forms, invitations, resets and calendar feeds", () => {
    expect(notedLink("https://wm.example/form/form-secret", here)).toBe("/form/:token");
    expect(notedLink("/f/form-secret", here)).toBe("/f/:token");
    expect(notedLink("/api/public/link-secret/attachments/a1", here)).toBe("/api/public/:token/attachments/a1");
    expect(notedLink("https://wm.example/api/ical/feed-secret.ics", here)).toBe("/api/ical/:token");
    expect(notedPath("/invite/invite-secret")).toBe("/invite/:token");
    expect(notedPath("/reset/reset-secret")).toBe("/reset/:token");
    expect(notedPath("/p/link-secret")).toBe("/p/:token");
    // Pages of the app keep their path.
    expect(notedPath("/page/p1")).toBe("/page/p1");
    expect(notedPath("/pages")).toBe("/pages");
  });

  it("names any other address only by its scheme", () => {
    expect(notedLink("https://docs.example.com/d/doc-key?pwd=secret", here)).toBe("external link (https)");
    expect(notedLink("http://wm.example/page/p1", here)).toBe("external link (http)");
    expect(notedLink("mailto:someone@example.com", here)).toBe("external link (mailto)");
    expect(notedLink("webcal://wm.example/api/ical/feed-secret.ics", here)).toBe("external link (webcal)");
  });
});

/** A browser storage kept in a Map. */
function fakeStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("sign-out", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("forgets the starts noted on the device with the account's other data", async () => {
    const entry: StartupEntry = { at: "2026-12-15T10:00:00.000Z", type: "reload", path: "/page/p1", standalone: false };
    const storage = fakeStorage({
      "whispmind-startup-log": JSON.stringify([entry]),
      "whispmind-startup-state": JSON.stringify({ path: "/page/p1", gesture: { kind: "tap", target: "sidebar /page/p2", at: 1 } }),
      "whispmind-offline-user": "user-1",
      "whispmind-theme": "dark",
    });
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", {});
    vi.stubGlobal("indexedDB", {});
    expect(readStartupLog()).toEqual([entry]);
    await clearOfflineData();
    expect(readStartupLog()).toEqual([]);
    // The device's own preferences stay.
    expect(Object.fromEntries(storage.map)).toEqual({ "whispmind-theme": "dark" });
  });
});

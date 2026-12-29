import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

// The script that the Android app gives to every page of its window, so that links to other websites open in the phone's
// browser (apps/desktop/src-tauri/src/links.js). It runs here on a page that is just enough for it, in a web view that
// opens in the window what would open a tab.
const script = readFileSync(join(__dirname, "../../desktop/src-tauri/src/links.js"), "utf8");
// What the app for iPhone and iPad puts before it (ios.rs): the way to the app, which there is an address.
const iphone = readFileSync(join(__dirname, "../../desktop/src-tauri/src/links-ios.js"), "utf8").replace('"KEY"', '"k&1"');

const HOME = "https://notes.example.org";
const POOL = "https://pool.example/hours";

interface Click {
  defaultPrevented: boolean;
  eventPhase: number;
  composedPath: () => unknown[];
  preventDefault: () => void;
  stopPropagation: () => void;
}
interface Place {
  localName: string;
  href?: string;
  target?: string;
  isContentEditable?: boolean;
  hasAttribute?: (name: string) => boolean;
  /** What the page's own listener there does. */
  heard?: (event: Click) => void;
}

/**
 * A page in the app's window. `old`: the web view has no way to the app. `framed`: the page is in a frame of another. `ios`: in
 * the app for iPhone and iPad.
 */
function open({ at = `${HOME}/page/1`, old = false, framed = false, ios = false } = {}) {
  const capture: Record<string, ((event: unknown) => void)[]> = {};
  const bubble: Record<string, ((event: unknown) => void)[]> = {};
  const told: string[] = [];
  /** Where the window itself went. */
  const went: string[] = [];
  let hears = () => {};
  const window: Record<string, any> = {
    addEventListener: (type: string, listener: (event: unknown) => void, first = false) => void ((first ? capture : bubble)[type] ??= []).push(listener),
    open: vi.fn((address: string) => void went.push(address)),
  };
  window.top = framed ? {} : window;
  if (!old && !ios) window.whispmindLinks = { postMessage: (message: string) => void told.push(message), addEventListener: (_: string, listener: () => void) => (hears = listener) };
  const native = window.open;
  const location = Object.assign(new URL(at), { assign: (address: string) => void went.push(address) });
  const run = (code: string) => runInNewContext(code, { window, document: { baseURI: at }, location, URL, queueMicrotask });
  run(ios ? `${iphone}\n${script}` : script);

  /** Presses a link, inside `around`. A browser runs microtasks after each listener, but not while a script's click goes on. */
  async function press(link: Partial<Place>, around: Partial<Place>[] = [], byScript = false) {
    const path = [{ localName: "span" }, { localName: "a", target: "", ...link }, ...around] as Place[];
    let stopped = false;
    const event: Click = {
      defaultPrevented: false,
      eventPhase: 1,
      composedPath: () => [...path, window],
      preventDefault: () => void (event.defaultPrevented = true),
      stopPropagation: () => void (stopped = true),
    };
    const listeners = [...(capture.click ?? []), ...path.map((place) => (e: Click) => place.heard?.(e)), ...(bubble.click ?? [])];
    for (const listener of listeners) {
      if (stopped) break;
      listener(event);
      if (!byScript) await new Promise((done) => setTimeout(done));
    }
    event.eventPhase = 0;
    if (!event.defaultPrevented && !link.isContentEditable) went.push(link.href!);
    await new Promise((done) => setTimeout(done));
  }

  return {
    window,
    native,
    went,
    run,
    press,
    /** The addresses handed to the app. */
    handed: () => told.filter((message) => message !== "ask"),
    asked: () => told.filter((message) => message === "ask").length,
    says: () => hears(),
    fingerDown: () => capture.pointerdown?.forEach((listener) => listener({})),
  };
}

/** The page of a server in the person's list. */
function openServer() {
  const page = open();
  page.says();
  return page;
}

describe("links to other websites in the Android app", () => {
  it("open in the phone's browser when they would open a tab, and so do mail addresses", async () => {
    const page = openServer();
    await page.press({ href: POOL, target: "_blank" });
    await page.press({ href: "mailto:pool@example.org" });
    expect(page.handed()).toEqual([POOL, "mailto:pool@example.org"]);
    expect(page.went).toEqual([]);
  });

  it("stay in the window when they lead to the same server, or open no tab: SSO goes there and comes back", async () => {
    const page = openServer();
    const stay = [
      { href: `${HOME}/api/attachments/1`, target: "_blank" },
      { href: `${HOME}/api/auth/sso/start` },
      { href: "https://login.example.com/authorize" },
      { href: "https://login.example.com/authorize", target: "_self" },
      { href: "javascript:void 0", target: "_blank" },
      { href: `blob:${HOME}/1`, target: "_blank" },
    ];
    for (const link of stay) await page.press(link);
    expect(page.handed()).toEqual([]);
    expect(page.went).toEqual(stay.map((link) => link.href));
  });

  it("do nothing when they are neither: the web view would show an error page in the place of the page", async () => {
    const page = openServer();
    for (const href of ["tel:123", "intent://pool.example/#Intent;end", "file:///sdcard/list.txt"]) {
      for (const target of ["", "_blank"]) await page.press({ href, target });
      expect(page.window.open(href, "_blank")).toBeNull();
    }
    expect([page.handed(), page.went]).toEqual([[], []]);
  });

  it("open once where the page keeps the press to itself, as in a table, and also when it does so twice", async () => {
    const page = openServer();
    const keeps = { localName: "div", heard: (e: Click) => (e.stopPropagation(), e.stopPropagation()) };
    await page.press({ href: POOL, target: "_blank" }, [keeps]);
    expect(page.handed()).toEqual([POOL]);
    expect(page.went).toEqual([]);
  });

  it("are left to the page when it does something else with them, whichever it says first", async () => {
    const page = openServer();
    for (const heard of [
      (e: Click) => e.preventDefault(),
      (e: Click) => (e.preventDefault(), e.stopPropagation()),
      (e: Click) => (e.stopPropagation(), e.preventDefault()),
    ]) {
      await page.press({ href: POOL, target: "_blank" }, [{ localName: "div", heard }]);
    }
    await page.press({ href: POOL, target: "_blank", isContentEditable: true });
    expect([page.handed(), page.went]).toEqual([[], []]);
  });

  it("open once when a script presses them", async () => {
    const page = openServer();
    await page.press({ href: POOL, target: "_blank" }, [], true);
    expect([page.handed(), page.went]).toEqual([[POOL], []]);
    // Kept from the window, such a press can't be held up any more: it opens there, and not in both places.
    await page.press({ href: POOL, target: "_blank" }, [{ localName: "div", heard: (e) => e.stopPropagation() }], true);
    expect([page.handed(), page.went]).toEqual([[POOL], [POOL]]);
  });
});

describe("a new tab that the page asks for", () => {
  it("opens in the phone's browser when it is another website or a mail", () => {
    const page = openServer();
    expect(page.window.open(POOL, "_blank", "noopener,noreferrer")).toBeNull();
    expect(page.window.open("//pool.example/map")).toBeNull();
    expect(page.window.open(new URL("mailto:pool@example.org"), "_BLANK")).toBeNull();
    expect(page.handed()).toEqual([POOL, "https://pool.example/map", "mailto:pool@example.org"]);
    expect(page.native).not.toHaveBeenCalled();
  });

  it("is the window itself for a page of the server, and where the page asks for the window", () => {
    const page = openServer();
    for (const args of [["/page/2", "_blank", "noopener"], [POOL, "_self"], ["https://login.example.com/", "_top"], ["blob:https://notes.example.org/1", "_blank"], ["https://", "_blank"]]) {
      page.window.open(...args);
      expect(page.native).toHaveBeenLastCalledWith(...args);
    }
    expect(page.handed()).toEqual([]);
  });

  // It would leave the window blank. The page has another way for a browser that blocks the tab.
  it("isn't there when it is empty", () => {
    const page = openServer();
    for (const args of [[], [""], ["about:blank", "_blank"]]) expect(page.window.open(...args)).toBeNull();
    expect(page.native).not.toHaveBeenCalled();
    expect(page.handed()).toEqual([]);
  });
});

describe("a page that the app doesn't know as one of a server in the list", () => {
  it("is left as it is: a sign-in service opens its links and windows in the app's window", async () => {
    const page = open({ at: "https://login.example.com/authorize" });
    await page.press({ href: "https://help.example.com/", target: "_blank" });
    expect(page.window.open).toBe(page.native);
    expect([page.handed(), page.went]).toEqual([[], ["https://help.example.com/"]]);
  });

  it("asks until the app has said yes, which counts once", async () => {
    const page = open();
    expect(page.asked()).toBe(1);
    page.fingerDown();
    expect(page.asked()).toBe(2);
    page.says();
    page.says();
    page.fingerDown();
    expect(page.asked()).toBe(2);
    await page.press({ href: POOL, target: "_blank" });
    expect(page.handed()).toEqual([POOL]);
  });

  it("asks nothing in a frame, nor in a web view that is too old for it", async () => {
    for (const page of [open({ framed: true }), open({ old: true })]) {
      page.fingerDown();
      await page.press({ href: POOL, target: "_blank" });
      expect(page.window.open).toBe(page.native);
      expect([page.asked(), page.went]).toEqual([0, [POOL]]);
    }
  });
});

// WebKit tells the app of an address before it goes there, and the app keeps it from going (ios.rs).
describe("links in the app for iPhone and iPad", () => {
  const handedOver = (url: string) => `whispmind-link:open?key=k%261&url=${encodeURIComponent(url)}`;

  it("hand other websites and mail addresses to the app, by an address that no page has", async () => {
    const page = open({ ios: true });
    await page.press({ href: `${POOL}?day=1&x=2#y`, target: "_blank" });
    await page.press({ href: "mailto:pool@example.org" });
    expect(page.window.open(POOL, "_blank", "noopener")).toBeNull();
    expect(page.went).toEqual([`${POOL}?day=1&x=2#y`, "mailto:pool@example.org", POOL].map(handedOver));
    const read = new URL(page.went[0]!).searchParams;
    expect([read.get("key"), read.get("url")]).toEqual(["k&1", `${POOL}?day=1&x=2#y`]);
  });

  // This web view would do nothing at all with them.
  it("open pages and files of the server in the window, where they are for a new tab", async () => {
    const page = open({ ios: true });
    await page.press({ href: `${HOME}/api/attachments/1`, target: "_blank" });
    expect(page.window.open("/page/2", "_blank", "noopener")).toBeNull();
    expect(page.went).toEqual([`${HOME}/api/attachments/1`, `${HOME}/page/2`]);
    expect(page.native).not.toHaveBeenCalled();
  });

  it("leave to the web view what opens no tab, or is to be kept", async () => {
    const page = open({ ios: true });
    await page.press({ href: "https://login.example.com/authorize" });
    await page.press({ href: `${HOME}/export`, target: "_blank", hasAttribute: (name) => name === "download" });
    page.window.open(POOL, "_self");
    expect(page.went).toEqual(["https://login.example.com/authorize", `${HOME}/export`, POOL]);
    expect(page.native).toHaveBeenCalledTimes(1);
  });

  it("go once, also when the page is come back to and gets the script again", async () => {
    const page = open({ ios: true });
    page.run(iphone);
    await page.press({ href: POOL, target: "_blank" });
    expect(page.went).toEqual([handedOver(POOL)]);
  });

  it("are left alone in a frame", async () => {
    const page = open({ ios: true, framed: true });
    await page.press({ href: POOL, target: "_blank" });
    expect(page.went).toEqual([POOL]);
  });
});

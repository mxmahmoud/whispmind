import { afterEach, describe, expect, it, vi } from "vitest";
import { keepPage, type PageKeeper } from "../src/lib/leaving";
import { inDesktopApp, noticesPort, speechPort, switchServer } from "../src/lib/whispmindApp";

const page = globalThis as { whispmindApp?: unknown };
/** Where a browser looks for the frames and the elements of a page by their names: behind the window, not on it. */
const names = Object.getPrototypeOf(globalThis) as { whispmindApp?: unknown };
const stops: (() => void)[] = [];
const keep = (keeper: PageKeeper) => void stops.push(keepPage(keeper));

afterEach(() => {
  delete page.whispmindApp;
  delete names.whispmindApp;
  for (const stop of stops.splice(0)) stop();
});

describe("the way back to the list of servers", () => {
  it("is not there in a browser and in the desktop app", () => {
    expect(switchServer()).toBeUndefined();
  });

  it("is not taken from something that is no function", () => {
    for (const app of [null, "app", {}, { switchServer: "http://tauri.localhost/" }]) {
      page.whispmindApp = app;
      expect(switchServer()).toBeUndefined();
    }
  });

  it("calls the app once, on its own object", () => {
    const go = vi.fn();
    page.whispmindApp = { switchServer: go };
    const leave = switchServer()!;
    expect(go).not.toHaveBeenCalled();
    leave();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go.mock.contexts[0]).toBe(page.whispmindApp);
    expect(go.mock.calls[0]).toEqual([]);
  });

  // An older web view runs the app's script after the page's own.
  it("is found once the app has added it", () => {
    expect(switchServer()).toBeUndefined();
    page.whispmindApp = { switchServer: () => {} };
    expect(switchServer()).toBeTypeOf("function");
  });

  it("asks what is not saved first", () => {
    const go = vi.fn();
    page.whispmindApp = { switchServer: go };
    const asked: { href: string; go: () => void }[] = [];
    keep({ link: (href, go) => void asked.push({ href, go }), moved: () => false });
    switchServer()!();
    expect(asked).toHaveLength(1);
    expect(go).not.toHaveBeenCalled();
    asked[0]!.go();
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe("the way to the phone's speech", () => {
  const speech = { postMessage: () => {}, addEventListener: () => {} };
  it("is there only where the app gives it, and not in an older app", () => {
    expect(speechPort()).toBeUndefined();
    for (const found of [undefined, null, "speech", {}, { postMessage: () => {} }]) {
      page.whispmindApp = { switchServer: () => {}, speech: found };
      expect(speechPort()).toBeUndefined();
    }
    page.whispmindApp = Object.freeze({ switchServer: () => {}, speech });
    expect(speechPort()).toBe(speech);
  });

  it("is not taken from a frame or an element that goes by the app's name", () => {
    page.whispmindApp = Object.assign(new (class {})(), { switchServer: () => {}, speech });
    expect(speechPort()).toBeUndefined();
  });
});

describe("the way to the phone's notifications", () => {
  const notices = { postMessage: () => {}, addEventListener: () => {} };
  it("is nothing in a browser, and tells an old app from an old web view", () => {
    expect(noticesPort()).toBeUndefined();
    page.whispmindApp = Object.freeze({ switchServer: () => {}, speech: undefined });
    expect(noticesPort()).toBe("oldApp");
    // The app for iPhone and iPad has none, and none that is too old.
    page.whispmindApp = { switchServer: () => {}, system: "ios" };
    expect(noticesPort()).toBeUndefined();
    expect(switchServer()).toBeTypeOf("function");
    expect(inDesktopApp()).toBe(false);
    page.whispmindApp = Object.freeze({ switchServer: () => {}, speech: undefined, notices: undefined });
    expect(noticesPort()).toBe("oldView");
    page.whispmindApp = Object.freeze({ switchServer: () => {}, speech: undefined, notices });
    expect(noticesPort()).toBe(notices);
  });

  it("is told from the app for computers, which has no notifications", () => {
    const g = globalThis as { __TAURI_INTERNALS__?: unknown };
    expect(inDesktopApp()).toBe(false);
    g.__TAURI_INTERNALS__ = {};
    expect(inDesktopApp()).toBe(true);
    // Tauri puts it on the pages of the Android app as well.
    page.whispmindApp = Object.freeze({ switchServer: () => {} });
    expect(inDesktopApp()).toBe(false);
    delete g.__TAURI_INTERNALS__;
  });
});

describe("what else a page may hold under that name", () => {
  const blocked = (): never => {
    throw new DOMException("Blocked a frame from accessing a cross-origin frame.", "SecurityError");
  };
  /** The frame of another site as WebKit hands it out, once the site has given its own window that name. */
  const foreignFrame = new Proxy({}, { get: blocked, has: blocked, getOwnPropertyDescriptor: blocked, getPrototypeOf: () => null });
  const go = vi.fn();
  /** What a site of the same address, or a script, may have put into a window or an element of the page. */
  const like = (kind: string) => Object.assign(new (class { kind = kind })(), { switchServer: go });

  it.each([
    ["a frame of another site", foreignFrame],
    ["a frame of this site", like("Window")],
    ["an element with that id", like("HTMLDivElement")],
  ])("is not taken for the app: %s", (_, found) => {
    names.whispmindApp = found;
    expect("whispmindApp" in globalThis).toBe(true);
    expect(switchServer()).toBeUndefined();
    // Nor in a browser that would show it as the window's own.
    page.whispmindApp = found;
    expect(switchServer()).toBeUndefined();
  });

  it("is not read where reading throws", () => {
    Object.defineProperty(page, "whispmindApp", { get: blocked, configurable: true });
    expect(switchServer()).toBeUndefined();
    Object.defineProperty(page, "whispmindApp", { value: Object.defineProperty({}, "switchServer", { get: blocked }), configurable: true });
    expect(switchServer()).toBeUndefined();
  });

  it("does not hide what the Android app's own script puts there", () => {
    names.whispmindApp = foreignFrame;
    // As in server_page_script (apps/desktop/src-tauri/src/lib.rs), but for `configurable`, which lets the test take it away.
    Object.defineProperty(page, "whispmindApp", { value: Object.freeze({ switchServer: go }), configurable: true });
    switchServer()!();
    expect(go).toHaveBeenCalledTimes(1);
  });
});

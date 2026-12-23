import { afterEach, describe, expect, it, vi } from "vitest";
import { keepPage, type PageKeeper } from "../src/lib/leaving";
import { switchServer } from "../src/lib/whispmindApp";

const page = globalThis as { whispmindApp?: unknown };
const stops: (() => void)[] = [];
const keep = (keeper: PageKeeper) => void stops.push(keepPage(keeper));

afterEach(() => {
  delete page.whispmindApp;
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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The entry that opening a page from an answer or a run of the assistant adds to the browser's history.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { goToPage, inTabOfItsOwn } from "../src/ai/links";
import { keepPage } from "../src/lib/leaving";

let pushed: { state: any; href: string }[];
/** How often the router was told that the address changed. */
let told: number;

/** `state`: what the entry shown before holds; left out where the history can't be read. */
function stand(state?: unknown) {
  const history = {
    ...(state === undefined ? {} : { state }),
    pushState(next: unknown, _title: string, href: string) {
      pushed.push({ state: next, href });
      if ("state" in history) history.state = next;
    },
  };
  const window = Object.assign(new EventTarget(), { history });
  window.addEventListener("popstate", () => told++);
  vi.stubGlobal("window", window);
}

beforeEach(() => {
  pushed = [];
  told = 0;
  vi.stubGlobal("PopStateEvent", class extends Event {});
});
afterEach(() => vi.unstubAllGlobals());

describe("opening a page from the assistant", () => {
  it("gives each page an entry of its own, as the router would", () => {
    stand({ usr: null, key: "first", idx: 4 });
    goToPage("/page/a");
    goToPage("/page/b#block-x1");
    expect(pushed.map((entry) => entry.href)).toEqual(["/page/a", "/page/b#block-x1"]);
    expect(told).toBe(2);
    const [a, b] = pushed.map((entry) => entry.state);
    expect(a).toEqual({ usr: null, key: expect.stringMatching(/./), idx: 5 });
    expect(b).toEqual({ usr: null, key: expect.stringMatching(/./), idx: 6 });
    expect(new Set(["first", a.key, b.key]).size).toBe(3);
  });

  it.each([["can't be read", undefined], ["is empty", null], ["has no number", { key: "first" }]])("still opens it where the entry before %s", (_, state) => {
    stand(state);
    goToPage("/page/a");
    expect(pushed).toEqual([{ state: { usr: null, key: expect.stringMatching(/./) }, href: "/page/a" }]);
    expect(told).toBe(1);
  });

  it("still asks a routine that is not saved first", () => {
    stand({ usr: null, key: "first", idx: 0 });
    let agree = () => {};
    const asked: string[] = [];
    const stop = keepPage({ link: (href, go) => (asked.push(href), (agree = go)), moved: () => false });
    goToPage("/page/a");
    stop();
    expect(asked).toEqual(["/page/a"]);
    expect(pushed).toEqual([]);
    expect(told).toBe(0);
    agree();
    expect(pushed.map((entry) => entry.href)).toEqual(["/page/a"]);
    expect(told).toBe(1);
  });
});

describe("a link that opens in a tab of its own", () => {
  const press = () => {
    const event = { preventDefault: vi.fn() };
    inTabOfItsOwn("/account#email").onClick(event);
    return event.preventDefault.mock.calls.length > 0;
  };

  it("is the browser's where there are tabs", () => {
    stand({ usr: null, key: "first", idx: 0 });
    const { href, target, rel } = inTabOfItsOwn("/account#email");
    expect([href, target, rel]).toEqual(["/account#email", "_blank", "noopener"]);
    expect(press()).toBe(false);
    expect(pushed).toEqual([]);
  });

  // They have none, and would load the page in the place of the routine that is being set up.
  it("asks what is not saved first in the apps for phones", () => {
    stand({ usr: null, key: "first", idx: 0 });
    vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, system: "ios" }));
    let agree = () => {};
    const asked: string[] = [];
    const stop = keepPage({ link: (href, go) => (asked.push(href), (agree = go)), moved: () => false });
    expect(press()).toBe(true);
    stop();
    expect(asked).toEqual(["/account#email"]);
    expect(pushed).toEqual([]);
    agree();
    expect(pushed.map((entry) => entry.href)).toEqual(["/account#email"]);
  });
});

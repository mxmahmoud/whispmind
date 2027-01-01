import { act, Fragment, StrictMode, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, MemoryRouter, parsePath, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeNode } from "./fakeDom";
import { settled } from "./settled";

// How a page comes back where it was left, with an element that scrolls, a history and a clock that are stand-ins: the
// test says how high the page is, when the browser draws the next picture and what the person does. The same for a row
// opened beside its page, which scrolls in a box of its own. The last part draws the places of the app that use it.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  // A published page and one row of a database in it. The link lists no other page.
  api: async (path: string) => {
    const page = (id: string) => ({ id, title: id, kind: "page", icon: null, parentId: null, cover: null, coverPosition: 50, content: null, row: null, fullWidth: false });
    if (path === "/fonts") return { fonts: { default: "sans", fonts: [] } };
    // A row beside its page is still on its way.
    if (path.startsWith("/pages/")) return new Promise(() => {});
    const [, id] = /^\/public\/\w+\/pages\/(\w+)$/.exec(path) ?? [];
    return id ? { page: page(id) } : { root: page("root"), pages: [], site: null };
  },
}));
vi.mock("../src/lib/session", async (original) => ({ ...(await original<object>()), useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { goToPage } from "../src/ai/links";
import { RowPeek } from "../src/components/RowPeek";
import { SidebarLayout } from "../src/components/SidebarLayout";
import { forgetPlaces, TAKE_OVER, useRowScrollMemory, useScrollMemory, wasPutBack } from "../src/lib/scrollMemory";
import { PublicPage } from "../src/pages/PublicPage";

/** Something that is listened to, and knows by whom. */
class Listened extends EventTarget {
  heard: string[] = [];
  addEventListener(name: string, fn: EventListenerOrEventListenerObject | null, options?: AddEventListenerOptions | boolean) {
    this.heard.push(name);
    super.addEventListener(name, fn, options);
  }
  removeEventListener(name: string, fn: EventListenerOrEventListenerObject | null, options?: EventListenerOptions | boolean) {
    const at = this.heard.indexOf(name);
    if (at >= 0) this.heard.splice(at, 1);
    super.removeEventListener(name, fn, options);
  }
}

/** The element the pages scroll in. Like the real one, it can't go further down than the page is high, and says a moment later that it was scrolled. */
class Scroller extends Listened {
  clientHeight = 600;
  /** The heights it was told to go to, in order. */
  jumps: number[] = [];
  private top = 0;
  private height = 3000;
  private moved = false;
  get scrollTop() {
    return this.top;
  }
  set scrollTop(to: number) {
    const top = Math.max(0, Math.min(to, this.height - this.clientHeight));
    if (top !== this.top) this.moved = true;
    this.top = top;
  }
  get scrollHeight() {
    return this.height;
  }
  set scrollHeight(to: number) {
    this.height = to;
    this.scrollTop = this.top;
  }
  scrollTo({ top, behavior }: ScrollToOptions) {
    // The page would be seen running there: <main> scrolls smoothly unless told otherwise.
    if (behavior !== "instant") throw new Error("it has to jump at once");
    this.jumps.push(top!);
    this.scrollTop = top!;
  }
  tell() {
    if (this.moved) this.dispatchEvent(new Event("scroll"));
    this.moved = false;
  }
}

/** The browser's history, one step behind like the real one: going back happens a moment later. */
class FakeHistory {
  entries: { state: any; href: string }[];
  index = 0;
  constructor(at: string, state: unknown) {
    this.entries = [{ state, href: `http://app${at}` }];
  }
  get state() {
    return this.entries[this.index]!.state;
  }
  get href() {
    return this.entries[this.index]!.href;
  }
  pushState(state: unknown, _title: string, href = "") {
    this.entries.splice(this.index + 1, Infinity, { state, href: new URL(href, this.href).href });
    this.index++;
  }
  replaceState(state: unknown, _title: string, href = "") {
    this.entries[this.index] = { state, href: new URL(href, this.href).href };
  }
  go(delta: number) {
    setTimeout(() => {
      if (!this.entries[this.index + delta]) return;
      this.index += delta;
      window.dispatchEvent(new Event("popstate"));
    });
  }
  back() {
    this.go(-1);
  }
}

let doc: FakeDocument;
let root: { unmount: () => void } | null = null;
let scroller: Scroller;
/** The box of the row beside the page, the last one drawn. */
let panel: Scroller | null;
let page: Listened;
let clock: number;
let frames: Map<number, FrameRequestCallback>;
let visits = 0;

beforeEach(() => {
  doc = new FakeDocument();
  scroller = new Scroller();
  panel = null;
  page = new Listened();
  clock = 1000;
  frames = new Map();
  let asked = 0;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(page, { document: doc, matchMedia: (query: string) => ({ matches: !query.includes("max-width"), addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("PopStateEvent", class extends Event {});
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => (frames.set(++asked, fn), asked));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => void frames.delete(id));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
const leave = async () => {
  await act(async () => root?.unmount());
  root = null;
};
afterEach(async () => {
  await leave();
  vi.unstubAllGlobals();
});

/** The browser draws `count` pictures, one every `ms`: first it says what was scrolled, then runs what was asked for. */
function pictures(count = 1, ms = 16) {
  for (let i = 0; i < count; i++) {
    clock += ms;
    scroller.tell();
    panel?.tell();
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run(clock);
  }
}
/** The person scrolls the page. */
function scroll(to: number) {
  scroller.scrollTop = to;
  pictures();
}
const does = async (fn: () => void) => {
  await act(async () => fn());
  await settled();
};

/** Goes to an address of the app, as a link anywhere on the page does. */
let go: NavigateFunction;
let key = "";
let address = "";
const follow = (to: string, replace = false) => does(() => void go(to, { replace }));
const back = () => does(() => void go(-1));
const forward = () => does(() => void go(1));
function Where() {
  const at = useLocation();
  key = at.key;
  address = at.pathname + at.search + at.hash;
  go = useNavigate();
  return null;
}

/** How high each page is as it is first drawn; 3000 where nothing is said. */
let heights: Record<string, number>;
beforeEach(() => void (heights = {}));
function Page() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    scroller.scrollHeight = heights[pathname] ?? 3000;
  }, [pathname]);
  return null;
}
function Frame() {
  useScrollMemory(useRef(scroller as unknown as HTMLElement));
  return <Page />;
}

async function render(node: ReactNode) {
  const { createRoot } = await import("react-dom/client");
  const drawn = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  root = drawn;
  await does(() => drawn.render(node));
}
/** Opens the app at an address: a visit of its own, so its first entry has a key no other test has used. */
const open = (at: string, node: ReactNode = <Frame />, Around: typeof Fragment | typeof StrictMode = Fragment) =>
  render(
    <Around>
      <MemoryRouter initialEntries={[{ ...parsePath(at), key: `visit-${++visits}` }]}>
        {node}
        <Where />
      </MemoryRouter>
    </Around>,
  );
/** The same with the app's own kind of router, on the stand-in history. */
async function openInBrowser(at: string, state: unknown = { usr: null, key: `visit-${++visits}`, idx: 0 }, node: ReactNode = <Frame />) {
  const history = new FakeHistory(at, state);
  Object.defineProperties(page, { history: { value: history }, location: { get: () => new URL(history.href) } });
  await render(
    <BrowserRouter window={window}>
      {node}
      <Where />
    </BrowserRouter>,
  );
  return history;
}

describe("a page of the app", () => {
  it("is put back where it was left", async () => {
    await open("/page/a");
    scroll(800);
    await follow("/page/b");
    await back();
    expect(address).toBe("/page/a");
    expect(scroller.scrollTop).toBe(800);
    expect(wasPutBack(key)).toBe(true);
    // Forward too, to a page that was left at another height.
    await forward();
    expect(scroller.scrollTop).toBe(0);
    pictures(40);
    scroll(300);
    await back();
    await forward();
    expect(address).toBe("/page/b");
    expect(scroller.scrollTop).toBe(300);
  });

  it("opens at the top when a link is followed", async () => {
    await open("/page/a");
    scroll(800);
    await follow("/page/b");
    expect(scroller.scrollTop).toBe(0);
    expect(wasPutBack(key)).toBe(false);
    // Also a page that was scrolled before.
    scroll(500);
    await follow("/page/a");
    expect(scroller.scrollTop).toBe(0);
  });

  it("starts each section of Administration at the top", async () => {
    await open("/admin/users");
    scroll(700);
    await follow("/admin/sso");
    expect(scroller.jumps).toEqual([0, 0]);
    expect(scroller.scrollTop).toBe(0);
    // Also one that was open before.
    scroll(400);
    await follow("/admin/users");
    expect(scroller.jumps).toEqual([0, 0, 0]);
    // The same section, with something after # only: the page stays where it is.
    scroll(250);
    await follow("/admin/users#more");
    expect(scroller.jumps).toEqual([0, 0, 0]);
    expect(scroller.scrollTop).toBe(250);
  });

  it("does not move when only the query changes", async () => {
    await open("/page/a");
    scroll(800);
    scroller.jumps.length = 0;
    await follow("/page/a?peek=row");
    expect(scroller.scrollTop).toBe(800);
    await follow("/page/a?peek=other", true);
    expect(scroller.scrollTop).toBe(800);
    expect(scroller.jumps).toEqual([]);
    expect(frames.size).toBe(0);
    // Where it is then is known for the new entry too, without a scroll there.
    await follow("/page/b");
    await back();
    expect(address).toBe("/page/a?peek=other");
    expect(scroller.scrollTop).toBe(800);
  });

  it("leaves a link to a block to the editor, on Back too", async () => {
    await open("/page/a");
    scroll(800);
    await follow("/page/b#block-x1");
    scroll(600);
    await follow("/page/c");
    await back();
    expect(address).toBe("/page/b#block-x1");
    expect(scroller.scrollTop).toBe(0);
    expect(frames.size).toBe(0);
    expect(wasPutBack(key)).toBe(false);
  });

  it("does not move the list when a routine opens over it or is saved under a new address", async () => {
    await open("/routines");
    scroll(900);
    scroller.jumps.length = 0;
    await follow("/routines/new");
    expect(scroller.scrollTop).toBe(900);
    await follow("/routines/abc", true);
    expect(address).toBe("/routines/abc");
    expect(scroller.scrollTop).toBe(900);
    expect(scroller.jumps).toEqual([]);
    await back();
    expect(address).toBe("/routines");
    expect(scroller.scrollTop).toBe(900);
  });

  it("does nothing when only the kind of navigation changes", async () => {
    const history = await openInBrowser("/page/a");
    await follow("/page/b");
    scroll(800);
    scroller.jumps.length = 0;
    // As a routine and a reminder do when they open over a page (routines/Overlay.tsx).
    history.pushState({ ...history.state, overlay: 1 }, "");
    await does(() => history.back());
    expect(history.index).toBe(1);
    expect(address).toBe("/page/b");
    expect(scroller.jumps).toEqual([]);
    expect(frames.size).toBe(0);
  });

  it("opens at the top when it is reached from the assistant, twice", async () => {
    // The first entry of a visit has no key: the router calls it "default".
    const history = await openInBrowser("/page/a", null);
    expect(key).toBe("default");
    scroll(800);
    await does(() => goToPage("/page/b"));
    expect(address).toBe("/page/b");
    expect(scroller.scrollTop).toBe(0);
    scroll(500);
    await does(() => goToPage("/page/c"));
    expect(address).toBe("/page/c");
    expect(scroller.scrollTop).toBe(0);
    scroll(200);
    expect(history.entries.map((entry) => entry.state.idx)).toEqual([0, 1, 2]);
    await back();
    expect(address).toBe("/page/b");
    expect(scroller.scrollTop).toBe(500);
    await back();
    expect(address).toBe("/page/a");
    expect(scroller.scrollTop).toBe(800);
  });

  it("decides an arrival once", async () => {
    // Strict mode, around everything as in main.tsx, runs the effect twice as the frame is first drawn.
    await open(
      "/account#api",
      <Routes>
        <Route path="/admin/setup" element={null} />
        <Route path="*" element={<Frame />} />
      </Routes>,
      StrictMode,
    );
    expect(scroller.jumps).toEqual([0, 0]);
    expect(wasPutBack(key)).toBe(false);
    scroll(800);
    await follow("/page/b");
    expect(wasPutBack(key)).toBe(false);
    await back();
    expect(address).toBe("/account#api");
    expect(wasPutBack(key)).toBe(true);
    expect(scroller.scrollTop).toBe(800);
    // From a page without the frame, which is then drawn anew, and lower than it was.
    pictures(40);
    await follow("/admin/setup");
    heights["/account"] = 1000;
    await back();
    expect(address).toBe("/account#api");
    expect(wasPutBack(key)).toBe(true);
    expect(scroller.scrollTop).toBe(400);
    scroller.scrollHeight = 3000;
    pictures();
    expect(scroller.scrollTop).toBe(800);
  });

  it("is put back where an earlier entry of it was left when the way there names that one, as a tab does", async () => {
    await open("/page/a");
    scroll(800);
    const left = key;
    await follow("/page/b");
    // The page comes in pieces, as on the way back.
    heights["/page/a"] = 1000;
    await does(() => void go("/page/a", { state: { leftAs: left } }));
    expect(key).not.toBe(left);
    expect(scroller.scrollTop).toBe(400);
    expect(wasPutBack(key)).toBe(true);
    scroller.scrollHeight = 3000;
    pictures(40);
    expect(scroller.scrollTop).toBe(800);
    // From then on the new entry has a height of its own.
    scroll(300);
    await follow("/page/b");
    heights["/page/a"] = 3000;
    await back();
    expect(address).toBe("/page/a");
    expect(scroller.scrollTop).toBe(300);
    // And the earlier one keeps its own.
    await does(() => void go(-2));
    expect(key).toBe(left);
    expect(scroller.scrollTop).toBe(800);
  });

  it.each([["an entry nobody knows", { leftAs: "gone" }], ["something else", "text"]])("opens at the top when the way there names %s", async (_name, state) => {
    await open("/page/a");
    scroll(800);
    await does(() => void go("/page/b", { state }));
    expect(scroller.scrollTop).toBe(0);
    expect(wasPutBack(key)).toBe(false);
  });
});

describe("a page that comes back in pieces", () => {
  /** Leaves /page/a at 800 and comes back to it while it is only `height` high. */
  async function comeBack(height: number) {
    await open("/page/a");
    scroll(800);
    await follow("/page/b");
    heights["/page/a"] = height;
    await back();
    expect(address).toBe("/page/a");
  }
  /** Something other than the person moves the page. Returns where it is after the next picture. */
  const nudge = (to: number) => {
    scroller.scrollTop = to;
    pictures();
    return scroller.scrollTop;
  };

  it("is held at its place while it grows", async () => {
    await comeBack(600);
    expect(scroller.scrollTop).toBe(0);
    const seen: number[] = [];
    for (const height of [900, 1200, 1300, 2500]) {
      scroller.scrollHeight = height;
      pictures(10);
      seen.push(scroller.scrollTop);
    }
    expect(seen).toEqual([300, 600, 700, 800]);
    // Rows that arrive above push it down.
    expect(nudge(950)).toBe(800);
  });

  it("is let go after half a second of calm", async () => {
    await comeBack(3000);
    pictures(4, 100);
    expect(nudge(100)).toBe(800);
    // Still growing: the half second starts again.
    scroller.scrollHeight = 3500;
    pictures(5, 100);
    expect(nudge(100)).toBe(800);
    pictures(1, 100);
    expect(frames.size).toBe(0);
    expect(nudge(100)).toBe(100);
  });

  it("is let go after five seconds whatever happens", async () => {
    await comeBack(1000);
    // It never gets as high as it was, and never stands still.
    for (let i = 0; i < 49; i++) {
      scroller.scrollHeight = 1000 + (i % 2);
      pictures(1, 100);
    }
    expect(frames.size).toBe(1);
    expect(nudge(100)).toBe(400);
    pictures(2, 100);
    expect(frames.size).toBe(0);
    expect(nudge(100)).toBe(100);
  });

  it.each(TAKE_OVER)("is let go at the first %s", async (name) => {
    await comeBack(3000);
    expect(nudge(100)).toBe(800);
    window.dispatchEvent(new Event(name));
    expect(frames.size).toBe(0);
    expect(nudge(100)).toBe(100);
    // Where the person takes it is where it was left.
    await follow("/page/b");
    heights["/page/a"] = 3000;
    await back();
    expect(scroller.scrollTop).toBe(100);
  });

  it("remembers nothing while it is held", async () => {
    await comeBack(1000);
    pictures(3);
    expect(scroller.scrollTop).toBe(400);
    // Left again before all of it was there.
    await follow("/page/c");
    heights["/page/a"] = 3000;
    await back();
    expect(address).toBe("/page/a");
    expect(scroller.scrollTop).toBe(800);
  });

  it("leaves no listener and no picture behind", async () => {
    await comeBack(1000);
    expect(scroller.heard).toEqual(["scroll"]);
    expect(page.heard).toEqual([...TAKE_OVER]);
    expect(frames.size).toBe(1);
    await leave();
    expect(scroller.heard).toEqual([]);
    expect(page.heard).toEqual([]);
    expect(frames.size).toBe(0);
  });
});

describe("a row opened beside its page", () => {
  /** How high each row is as it is first drawn; 3000 where nothing is said. */
  let rows: Record<string, number>;
  beforeEach(() => void (rows = {}));
  function Panel({ id }: { id: string }) {
    const [box] = useState(() => new Scroller());
    useLayoutEffect(() => {
      box.scrollHeight = rows[id] ?? 3000;
      panel = box;
    }, [box, id]);
    useRowScrollMemory(useRef(box as unknown as HTMLElement));
    return null;
  }
  /** Drawn anew for each row, as RowPeek does. */
  function Beside() {
    const id = new URLSearchParams(useLocation().search).get("peek");
    return id ? <Panel key={id} id={id} /> : null;
  }
  const app = (
    <>
      <Frame />
      <Beside />
    </>
  );
  /** The person scrolls the row. */
  const scrollRow = (to: number) => {
    window.dispatchEvent(new Event("wheel"));
    panel!.scrollTop = to;
    pictures();
  };
  const at = () => [address, panel!.scrollTop];

  it("starts at the top, and is where it was left on the way back from its own page", async () => {
    await open("/page/db", app);
    scroll(500);
    await follow("/page/db?peek=a");
    expect(at()).toEqual(["/page/db?peek=a", 0]);
    scrollRow(800);
    await follow("/page/a");
    expect(scroller.scrollTop).toBe(0);
    await back();
    expect(at()).toEqual(["/page/db?peek=a", 800]);
    // The page beside is at its own place.
    expect(scroller.scrollTop).toBe(500);
    await forward();
    await back();
    expect(at()).toEqual(["/page/db?peek=a", 800]);
    // Opened once more from its database, it starts at the top.
    await follow("/page/db");
    await follow("/page/db?peek=a");
    expect(at()).toEqual(["/page/db?peek=a", 0]);
  });

  it("is where it was left on the way back from another row, which had started at the top", async () => {
    await open("/page/db?peek=a", app);
    scrollRow(800);
    await follow("/page/db?peek=b");
    expect(at()).toEqual(["/page/db?peek=b", 0]);
    scrollRow(300);
    await back();
    expect(at()).toEqual(["/page/db?peek=a", 800]);
    await forward();
    expect(at()).toEqual(["/page/db?peek=b", 300]);
  });

  it("stays put while something else in the address changes, and goes to the place of an earlier entry", async () => {
    await open("/page/db?peek=a", app);
    scrollRow(800);
    const box = panel!;
    box.jumps.length = 0;
    await follow("/page/db?peek=a&view=v2");
    await follow("/page/db?peek=a&view=v3", true);
    await follow("/page/db?peek=a&view=v3#block-x1", true);
    expect(panel).toBe(box);
    expect(box.jumps).toEqual([]);
    expect(box.scrollTop).toBe(800);
    scrollRow(1200);
    await back();
    expect(panel).toBe(box);
    expect(at()).toEqual(["/page/db?peek=a", 800]);
    // The address names a block of the page beside: that one is the editor's, the row is not.
    await forward();
    expect(at()).toEqual(["/page/db?peek=a&view=v3#block-x1", 1200]);
  });

  it("is held at its place while it comes in pieces, until the person takes over", async () => {
    await open("/page/db?peek=a", app);
    scrollRow(800);
    await follow("/page/a");
    // The skeleton first.
    rows.a = 600;
    await back();
    expect(panel!.scrollTop).toBe(0);
    pictures(60);
    const seen: number[] = [];
    for (const height of [900, 1200, 3000]) {
      panel!.scrollHeight = height;
      pictures(10);
      seen.push(panel!.scrollTop);
    }
    expect(seen).toEqual([300, 600, 800]);
    // Left again while it is held: nothing of that is remembered.
    rows.a = 1000;
    await follow("/page/a");
    await back();
    expect(panel!.scrollTop).toBe(400);
    await follow("/page/a");
    rows.a = 3000;
    await back();
    expect(panel!.scrollTop).toBe(800);
    scrollRow(100);
    pictures(3);
    expect(panel!.scrollTop).toBe(100);
  });

  it.each([["the place it was left at", { leftAs: "" }, 800], ["no place", null, 300]])("shows the same row on another page with %s given", async (_name, state, top) => {
    await open("/page/one?peek=a", app);
    scrollRow(800);
    if (state) state.leftAs = key;
    await follow("/page/db");
    await follow("/page/two?peek=a");
    scrollRow(300);
    const box = panel;
    await does(() => void go("/page/one?peek=a", { state }));
    expect(panel).toBe(box);
    expect(at()).toEqual(["/page/one?peek=a", top]);
  });

  it("says nothing about the page beside, which is put back as without it", async () => {
    const walk = async (node: ReactNode) => {
      await open("/page/db?peek=a", node);
      const seen: unknown[] = [];
      const see = () => seen.push([address, scroller.scrollTop, wasPutBack(key)]);
      scroll(500);
      if (panel) scrollRow(800);
      for (const step of [() => follow("/page/db?peek=b"), () => follow("/page/b"), back, back, forward, () => follow("/page/db", true)]) {
        await step();
        see();
      }
      await leave();
      return seen;
    };
    const alone = await walk(<Frame />);
    expect(panel).toBeNull();
    expect(await walk(app)).toEqual(alone);
    expect(panel).not.toBeNull();
    expect(alone.map((one) => (one as unknown[])[2])).toEqual([false, false, true, true, true, false]);
  });

  it("is forgotten with the rest, and never stored on the device", async () => {
    const touched = vi.fn();
    const store = new Proxy({}, { get: () => touched });
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("sessionStorage", store);
    await open("/page/db?peek=a", app);
    scrollRow(800);
    await follow("/page/a");
    await back();
    expect(panel!.scrollTop).toBe(800);
    await follow("/page/a");
    forgetPlaces();
    await back();
    expect(at()).toEqual(["/page/db?peek=a", 0]);
    expect(touched).not.toHaveBeenCalled();
  });

  it("decides an arrival once, and leaves no listener and no picture behind", async () => {
    await open("/page/db?peek=a", app, StrictMode);
    // Strict mode runs the effect twice: by then a place is known for the entry, and it must not count.
    expect(panel!.jumps).toEqual([0, 0]);
    scrollRow(800);
    await follow("/page/a");
    await back();
    expect(panel!.jumps).toEqual([800, 800]);
    const box = panel!;
    expect(box.heard).toEqual(["scroll"]);
    expect(page.heard).toEqual([...TAKE_OVER]);
    expect(frames.size).toBe(1);
    // The panel closes, the page beside stays.
    await follow("/page/db", true);
    expect(box.heard).toEqual([]);
    expect(page.heard).toEqual([]);
    expect(frames.size).toBe(0);
    // Held again, and everything goes.
    await follow("/page/db?peek=a");
    scrollRow(500);
    await follow("/page/a");
    await back();
    expect(frames.size).toBe(1);
    await leave();
    expect([...panel!.heard, ...scroller.heard, ...page.heard]).toEqual([]);
    expect(frames.size).toBe(0);
  });
});

describe("where the app uses it", () => {
  /** The <main> that was drawn, able to scroll and to say so. */
  const main = () => {
    const found = doc.body.querySelector("main");
    if (!found) throw new Error("there is no <main>");
    return found;
  };
  /** The box a row beside its page scrolls in. */
  const beside = () => doc.body.all().find((node) => /\bnt-smooth-scroll\b/.test(node.getAttribute("class") ?? ""))!;
  const listeners = new Map<FakeNode, Set<() => void>>();
  const { scrollTo, addEventListener, removeEventListener } = FakeNode.prototype;
  beforeEach(() => {
    listeners.clear();
    Object.assign(FakeNode.prototype, {
      scrollTo(this: FakeNode, { top }: { top: number }) {
        this.scrollTop = top;
      },
      addEventListener(this: FakeNode, name: string, fn: () => void) {
        if (name === "scroll") listeners.set(this, (listeners.get(this) ?? new Set()).add(fn));
      },
      removeEventListener(this: FakeNode, name: string, fn: () => void) {
        if (name === "scroll") listeners.get(this)?.delete(fn);
      },
    });
  });
  afterEach(() => void Object.assign(FakeNode.prototype, { scrollTo, addEventListener, removeEventListener }));
  const scrollIn = (node: FakeNode, to: number) => {
    node.scrollTop = to;
    listeners.get(node)?.forEach((fn) => fn());
  };
  const scrollMain = (to: number) => scrollIn(main(), to);

  it("puts a page of the app back where it was left, and opens a followed link at the top", async () => {
    await open("/page/ideas", <SidebarLayout sidebar={null}>page</SidebarLayout>);
    scrollMain(800);
    await follow("/page/other");
    expect(main().scrollTop).toBe(0);
    await back();
    expect(main().scrollTop).toBe(800);
  });

  it("does so on a public page without a sidebar, from a row of its database", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await open(
      "/p/link",
      <QueryClientProvider client={client}>
        <Routes>
          <Route path="/p/:token" element={<PublicPage />} />
          <Route path="/p/:token/:pageId" element={<PublicPage />} />
        </Routes>
      </QueryClientProvider>,
    );
    await does(() => {});
    expect(doc.body.querySelector("h1")!.textContent).toBe("root");
    expect(doc.body.querySelector("aside")).toBeNull();
    scrollMain(800);
    await follow("/p/link/row");
    await does(() => {});
    expect(doc.body.querySelector("h1")!.textContent).toBe("row");
    expect(main().scrollTop).toBe(0);
    await back();
    expect(main().scrollTop).toBe(800);
    client.clear();
  });

  it("puts a row beside its page back where it was left", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await open(
      "/page/db?peek=row",
      <QueryClientProvider client={client}>
        <SidebarLayout sidebar={null}>
          <RowPeek />
        </SidebarLayout>
      </QueryClientProvider>,
    );
    scrollIn(beside(), 800);
    await follow("/page/row");
    expect(beside()).toBeUndefined();
    await back();
    expect(beside().scrollTop).toBe(800);
    expect(main().scrollTop).toBe(0);
    client.clear();
  });

  it("doesn't come back from a link beside a row by the closing of the row, and leaves the row open in its tab", async () => {
    // The panel takes a moment to slide out.
    Object.assign(page, { matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });
    const pressed = new Set<(e: object) => void>();
    doc.addEventListener = ((name: string, fn: () => void) => void (name === "mousedown" && pressed.add(fn))) as typeof doc.addEventListener;
    doc.removeEventListener = ((_: string, fn: () => void) => void pressed.delete(fn)) as typeof doc.removeEventListener;
    const press = (what: string) => does(() => pressed.forEach((fn) => fn({ target: doc.body.querySelector(what) })));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await openInBrowser(
      "/page/db?peek=row",
      undefined,
      <QueryClientProvider client={client}>
        <SidebarLayout sidebar={<a href="/page/b">b</a>} top={<div data-tab-bar />}>
          <RowPeek />
        </SidebarLayout>
      </QueryClientProvider>,
    );
    scrollIn(beside(), 800);
    // A link of the sidebar, clicked faster than the panel is gone.
    await press("a");
    await follow("/page/b");
    await settled(250);
    expect(address).toBe("/page/b");
    await back();
    expect(address).toBe("/page/db?peek=row");
    expect(beside().scrollTop).toBe(800);
    // A tab, pressed for longer than that.
    await press("[data-tab-bar]");
    await settled(250);
    expect(address).toBe("/page/db?peek=row");
    // Anywhere else on the page beside closes it.
    await press("main");
    await settled(250);
    expect(address).toBe("/page/db");
    expect(beside()).toBeUndefined();
    client.clear();
  });
});

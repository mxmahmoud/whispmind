import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseProperty, PropertyType } from "@whispmind/shared";
import { FakeDocument, FakeNode, press } from "./fakeDom";
import { settled } from "./settled";

// A panel drawn at its anchor, with a page that tells it when its height changes.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});
const server = vi.hoisted(() => ({ rows: [] as { id: string; title: string }[] }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async () => ({ users: [{ id: "u1", name: "Alex" }] }),
  apiIfChanged: async () => ({ data: { database: { id: "db2", title: "Ideas", properties: [], views: [], rows: server.rows } }, etag: null, nativeGeneration: 0 }),
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { Cell } from "../src/database/Cell";
import { Popover, usePopoverSide } from "../src/database/Popover";

const WINDOW = 700;
/** How tall the panel is now. */
let height = 0;
/** Where the anchors are. */
const places = new Map<FakeNode, { top: number; bottom: number }>();
let place = { top: 0, bottom: 0 };
const watched: { nodes: Set<unknown>; tell: () => void }[] = [];
let touch = false;
let asked: string[] = [];

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;

beforeEach(() => {
  doc = new FakeDocument();
  height = 0;
  touch = false;
  asked = [];
  places.clear();
  watched.length = 0;
  server.rows = [];
  Object.defineProperty(FakeNode.prototype, "offsetHeight", { configurable: true, get: () => height });
  Object.assign(FakeNode.prototype, {
    getBoundingClientRect(this: FakeNode) {
      const at = places.get(this) ?? place;
      return { left: 40, right: 200, width: 160, height: at.bottom - at.top, ...at };
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), { document: doc, innerWidth: 1280, innerHeight: WINDOW, matchMedia: (query: string) => (asked.push(query), { matches: touch, addEventListener: () => {}, removeEventListener: () => {} }) }),
  );
  vi.stubGlobal("Element", FakeNode);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      nodes = new Set<unknown>();
      constructor(public tell: () => void) {
        watched.push(this);
      }
      observe(node: unknown) {
        this.nodes.add(node);
      }
      disconnect() {
        this.nodes.clear();
      }
    },
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  delete (FakeNode.prototype as unknown as Record<string, unknown>).offsetHeight;
  vi.unstubAllGlobals();
});

async function draw(node: ReactNode) {
  if (!root) {
    const { createRoot } = await import("react-dom/client");
    root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  }
  await act(async () => root!.render(node));
  await settled();
}
const anchorAt = (top: number) => {
  const node = doc.body.appendChild(doc.createElement("div"));
  places.set(node, { top, bottom: top + 34 });
  return node as unknown as HTMLElement;
};
const panel = () => doc.body.querySelector(".nt-pop")!;
const top = () => parseFloat(String(panel().style.top));
const side = () => doc.body.querySelector("[data-side]")!.getAttribute("data-side");
/** The panel gets another height, and the browser says so. */
const becomes = async (next: number) => {
  height = next;
  const node = panel();
  await act(async () => watched.filter((w) => w.nodes.has(node)).forEach((w) => w.tell()));
};

function Side() {
  return <span data-side={usePopoverSide()} />;
}
const open = (anchor: HTMLElement, hug?: boolean) =>
  draw(
    <Popover anchor={anchor} onClose={() => {}} hug={hug}>
      <Side />
    </Popover>,
  );

describe("a panel that hugs its anchor", () => {
  it("follows its height once above: its bottom edge stays against the anchor", async () => {
    height = 300;
    await open(anchorAt(600), true);
    expect(top()).toBe(296);
    expect(side()).toBe("above");
    await becomes(60);
    expect(top()).toBe(536);
    expect(side()).toBe("above");
    await becomes(420);
    expect(top() + 420).toBe(596);
  });

  it("stays where it is under its anchor, and goes above when it outgrows the window", async () => {
    height = 40;
    await open(anchorAt(450), true);
    expect([top(), side()]).toEqual([488, "below"]);
    await becomes(120);
    expect([top(), side()]).toEqual([488, "below"]);
    await becomes(300);
    expect([top(), side()]).toEqual([146, "above"]);
  });

  it("isn't seen while its content isn't settled, and has its place by what it is in the end", async () => {
    const menu = (anchor: HTMLElement, waiting: boolean) =>
      draw(
        <Popover anchor={anchor} onClose={() => {}} waiting={waiting}>
          <Side />
        </Popover>,
      );
    height = 100;
    const anchor = anchorAt(500);
    await menu(anchor, true);
    expect([panel().hasAttribute("data-waiting"), top()]).toEqual([true, 538]);
    height = 300;
    await menu(anchor, false);
    expect([panel().hasAttribute("data-waiting"), top()]).toEqual([false, 196]);
  });

  it("chooses its side anew at another anchor", async () => {
    height = 60;
    const low = anchorAt(650);
    const high = anchorAt(300);
    await open(low, true);
    expect([top(), side()]).toEqual([586, "above"]);
    await open(high, true);
    expect([top(), side()]).toEqual([338, "below"]);
  });

  it("has its new place as soon as the browser tells its new height: no frame is drawn with the old one", async () => {
    height = 300;
    const anchor = anchorAt(600);
    await open(anchor, true);
    const node = panel();
    const told = (at: unknown) => watched.filter((w) => w.nodes.has(at)).forEach((w) => w.tell());
    // What the browser does between two frames: it measures, tells, and draws right after. Nothing may be left for later.
    await act(async () => {
      height = 60;
      told(node);
      expect(top()).toBe(536);
      height = 420;
      told(node);
      expect(top()).toBe(176);
      // The cell under it grows upwards, in the last line of the window: the panel follows it.
      places.set(anchor as unknown as FakeNode, { top: 560, bottom: 634 });
      told(anchor);
      expect(top()).toBe(136);
    });
    expect(side()).toBe("above");
  });

  it("turns its content around in that moment too, when it goes above", async () => {
    height = 40;
    await open(anchorAt(450), true);
    const node = panel();
    await act(async () => {
      height = 300;
      watched.filter((w) => w.nodes.has(node)).forEach((w) => w.tell());
      expect([top(), side()]).toEqual([146, "above"]);
    });
  });
});

describe("a panel that does not", () => {
  it("keeps its place above its anchor when it gets smaller, and its content stays as it is", async () => {
    height = 300;
    await open(anchorAt(600));
    expect([top(), side()]).toEqual([296, "below"]);
    await becomes(60);
    expect([top(), side()]).toEqual([296, "below"]);
    // Over its anchor: it moves, as before.
    await becomes(420);
    expect(top()).toBe(176);
    // It never asks what kind of screen this is.
    expect(asked).toEqual([]);
  });

  it("is every panel on a touch screen, where the keyboard comes over the bottom of the window", async () => {
    touch = true;
    height = 300;
    await open(anchorAt(600), true);
    expect([top(), side()]).toEqual([296, "below"]);
    await becomes(60);
    expect([top(), side()]).toEqual([296, "below"]);
    expect(asked[0]).toBe("(hover: none) and (pointer: coarse)");
  });
});

describe("the menu of a cell opened above it", () => {
  const openCell = async (type: PropertyType, config: DatabaseProperty["config"] = {}) => {
    place = { top: 600, bottom: 634 };
    height = 300;
    const prop = { id: "p1", name: "Column", type, config } as unknown as DatabaseProperty;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await draw(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <Cell prop={prop} value={null} rowId="r1" people={{}} editable onChange={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await act(async () => press(doc.body.querySelector("[role='gridcell']")!));
    await settled();
    expect(top()).toBe(296);
  };
  /** Whether what the panel shows is turned around, its field last. */
  const turned = () => (panel().children[0]!.getAttribute("class") ?? "").includes("flex-col-reverse");
  const options = [{ id: "a", name: "Alpha", color: "gray" as const }];

  it.each([
    ["select", { options }],
    ["multi_select", { options }],
    ["status", { options }],
    ["relation", { databaseId: "db2" }],
  ] as const)("has its field against the cell (%s)", async (type, config) => {
    await openCell(type, config as DatabaseProperty["config"]);
    expect(turned()).toBe(true);
    expect(panel().children[0]!.children[0]!.nodeName).toBe("INPUT");
    await becomes(100);
    expect(top()).toBe(496);
  });

  it.each(["person", "file", "date"] as const)("keeps its place and its order (%s)", async (type) => {
    await openCell(type);
    expect(turned()).toBe(false);
    await becomes(100);
    expect(top()).toBe(296);
  });
});

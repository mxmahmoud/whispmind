import { act, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearOfHeader, headerOver, seenFrom, usePageHeader } from "../src/lib/pageHeader";
import { FakeDocument, FakeNode } from "./fakeDom";

// The bar at the top of a page lies over what scrolls by: its height is measured on the page, so that a jump to a heading and
// the caret stop below it.

let doc: FakeDocument;
let win: EventTarget;
let root: { render: (node: React.ReactNode) => void; unmount: () => void } | null = null;
/** What the styles say of the bar, and who watches its size. */
let bar: { position: string; height: number };
let sizes: Set<() => void>;

beforeEach(() => {
  doc = new FakeDocument();
  win = Object.assign(new EventTarget(), { document: doc });
  bar = { position: "sticky", height: 45 };
  sizes = new Set();
  Object.assign(FakeNode.prototype, {
    toggleAttribute(this: FakeNode, name: string, on: boolean) {
      if (on) this.setAttribute(name, "");
      else this.removeAttribute(name);
      return on;
    },
    getBoundingClientRect: () => ({ top: 40 }),
  });
  Object.defineProperty(FakeNode.prototype, "offsetHeight", { configurable: true, get: () => bar.height });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("getComputedStyle", (el: FakeNode) => ({
    position: el.nodeName === "HEADER" ? bar.position : "static",
    // A style that is handed down, as custom properties are.
    getPropertyValue: (name: string) => {
      for (let n: FakeNode | null = el; n; n = n.parentNode) if (vars(n)[name] !== undefined) return vars(n)[name];
      return "";
    },
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private tell: () => void) {}
      observe() {
        sizes.add(this.tell);
      }
      disconnect() {
        sizes.delete(this.tell);
      }
    },
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  for (const added of ["toggleAttribute", "getBoundingClientRect", "offsetHeight"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  vi.unstubAllGlobals();
});

const held = new WeakMap<FakeNode, Record<string, string>>();
const vars = (node: FakeNode) => held.get(node) ?? {};
/** The part that scrolls. */
let page: FakeNode & { listens: Record<string, (() => void)[]> };

function Page({ on }: { on?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  usePageHeader(ref, on);
  return (
    <div>
      <header ref={ref} />
      <p />
      <aside />
    </div>
  );
}
async function open(on?: boolean) {
  const { createRoot } = await import("react-dom/client");
  const main = doc.body.appendChild(doc.createElement("main"));
  const listens: Record<string, (() => void)[]> = {};
  held.set(main, {});
  page = Object.assign(main, {
    listens,
    addEventListener: (type: string, fn: () => void) => void (listens[type] ??= []).push(fn),
    removeEventListener: (type: string, fn: () => void) => void (listens[type] = (listens[type] ?? []).filter((f) => f !== fn)),
  }) as typeof page;
  Object.assign(main.style, {
    setProperty: (name: string, value: string) => (held.get(main)![name] = value),
    removeProperty: (name: string) => delete held.get(main)![name],
  });
  root = createRoot(main.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () => root!.render(<Page on={on} />));
}
const one = (selector: string) => doc.body.querySelector(selector)! as unknown as Element & FakeNode;
const height = () => vars(page)["--page-header-h"];

describe("the bar at the top of a page", () => {
  it("has its height noted on what scrolls, for jumps and for what stands still below it", async () => {
    await open();
    expect([height(), page.style.scrollPaddingTop]).toEqual(["45px", "53px"]);
    expect(headerOver(one("p"))).toBe(45);
    // The page begins 40 pixels down, under the tabs.
    expect(seenFrom(one("p"))).toBe(85);
    // Two lines, or larger letters.
    bar.height = 88;
    for (const tell of sizes) tell();
    expect([height(), page.style.scrollPaddingTop]).toEqual(["88px", "96px"]);
    await act(async () => root!.unmount());
    root = null;
    expect([height(), page.style.scrollPaddingTop, sizes.size, page.listens.scroll]).toEqual([undefined, "", 0, []]);
  });

  it("takes no room where it goes with the page, in a low window, nor where it is off", async () => {
    await open();
    bar.position = "static";
    win.dispatchEvent(new Event("resize"));
    expect([height(), page.style.scrollPaddingTop, headerOver(one("p")), seenFrom(one("p"))]).toEqual(["0px", "", 0, 0]);
    await act(async () => root!.unmount());
    await open(false);
    expect([height(), headerOver(one("p"))]).toEqual([undefined, 0]);
  });

  it("is marked once the page has scrolled, without drawing the page again", async () => {
    await open();
    const scrollTo = (top: number) => {
      page.scrollTop = top;
      for (const fn of page.listens.scroll!) fn();
    };
    expect(one("header").hasAttribute("data-scrolled")).toBe(false);
    scrollTo(12);
    expect(one("header").hasAttribute("data-scrolled")).toBe(true);
    scrollTo(0);
    expect(one("header").hasAttribute("data-scrolled")).toBe(false);
  });
});

describe("the caret of an editor", () => {
  it("stops below the bar, as high as that is just then, and as usual in a panel without one", async () => {
    await open();
    const { scrollThreshold, scrollMargin } = clearOfHeader(() => one("p"));
    expect([scrollThreshold.top, scrollMargin.top, scrollMargin.right, scrollMargin.bottom, scrollMargin.left]).toEqual([45, 50, 5, 5, 5]);
    bar.height = 60;
    for (const tell of sizes) tell();
    expect([scrollThreshold.top, scrollMargin.top]).toEqual([60, 65]);
    // As the side panel sets it for what is in it (RowPeek.tsx).
    held.set(one("aside"), { "--page-header-h": "0px" });
    expect(clearOfHeader(() => one("aside")).scrollMargin.top).toBe(5);
    expect(clearOfHeader(() => null).scrollMargin.top).toBe(5);
  });

  it("stops above the formatting bar of a touch screen, as long as that is there", () => {
    const { scrollThreshold, scrollMargin } = clearOfHeader(() => null);
    const toolbar = doc.createElement("div");
    toolbar.setAttribute("class", "mobile-toolbar");
    vi.stubGlobal("document", Object.assign(doc, { querySelector: (selector: string) => doc.body.querySelector(selector) }));
    expect([scrollThreshold.bottom, scrollMargin.bottom]).toEqual([0, 5]);
    doc.body.appendChild(toolbar);
    bar.height = 49;
    expect([scrollThreshold.bottom, scrollMargin.bottom]).toEqual([49, 54]);
    doc.body.removeChild(toolbar);
    expect([scrollThreshold.bottom, scrollMargin.bottom]).toEqual([0, 5]);
  });
});

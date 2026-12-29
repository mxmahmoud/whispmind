import { act, useRef } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SectionCard, useCurrentSection, useScrollToHash } from "../src/components/SectionNav";
import { useScrollMemory } from "../src/lib/scrollMemory";
import { FakeDocument, FakeNode } from "./fakeDom";

// A section of My account that the address names (/account#api): the page moves to it when the link is followed, and is
// left alone when the person comes back to it. And which section the menu marks. The menu itself is in sectionNav.test.tsx.

let doc: FakeDocument;
let root: { unmount: () => void } | null = null;
/** The ids of the cards the page was moved to, in order. */
let scrolled: (string | null)[];
/** Tells whoever watches the size of something that it changed. */
let grow: Set<() => void>;
const card = (id: string) => doc.body.all().find((n) => n.getAttribute("id") === id) ?? null;

beforeEach(() => {
  doc = new FakeDocument();
  scrolled = [];
  grow = new Set();
  Object.assign(doc, { getElementById: card });
  Object.assign(FakeNode.prototype, {
    scrollIntoView(this: FakeNode) {
      scrolled.push(this.getAttribute("id"));
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, setTimeout, clearTimeout }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private tell: () => void) {}
      observe() {
        grow.add(this.tell);
      }
      disconnect() {
        grow.delete(this.tell);
      }
    },
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  delete (FakeNode.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.unstubAllGlobals();
});

let go: NavigateFunction;
const does = (fn: () => void) => act(async () => fn());

function Account() {
  const { hash } = useLocation();
  const content = useRef<HTMLDivElement>(null);
  useScrollToHash(content, hash);
  return (
    <div ref={content}>
      <SectionCard id="profile">Profile</SectionCard>
      <SectionCard id="api">API</SectionCard>
    </div>
  );
}
function App() {
  const main = useRef<HTMLElement>(null);
  useScrollMemory(main);
  go = useNavigate();
  return (
    <main ref={main}>
      <Routes>
        <Route path="/account" element={<Account />} />
        <Route path="*" element={null} />
      </Routes>
    </main>
  );
}
/** Opens the app at an address, as a visit of its own (`visit`: the key of its first entry). */
async function open(at: { pathname: string; hash?: string }, visit: string) {
  const { createRoot } = await import("react-dom/client");
  const drawn = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  root = drawn;
  await does(() =>
    drawn.render(
      <MemoryRouter initialEntries={[{ ...at, key: visit }]}>
        <App />
      </MemoryRouter>,
    ),
  );
}

describe("a section the address names", () => {
  it("is scrolled to, and again when the cards above it grow", async () => {
    await open({ pathname: "/account", hash: "#api" }, "first");
    expect(scrolled).toEqual(["api"]);
    grow.forEach((tell) => tell());
    expect(scrolled).toEqual(["api", "api"]);
    // From then on the person moves the page.
    window.dispatchEvent(new Event("wheel"));
    expect(grow.size).toBe(0);
    // The same link followed again leads there again.
    await does(() => void go("/account#api"));
    expect(scrolled).toEqual(["api", "api", "api"]);
  });

  it("is not scrolled to on a page that was put back", async () => {
    await open({ pathname: "/page/ideas" }, "second");
    await does(() => void go("/account#api"));
    expect(scrolled).toEqual(["api"]);
    await does(() => void go("/page/ideas"));
    await does(() => void go(-1));
    expect(card("api")).not.toBeNull();
    expect(scrolled).toEqual(["api"]);
    expect(grow.size).toBe(0);
  });
});

describe("the section that the menu marks", () => {
  /** Where the cards begin, in pixels below the top of the window. */
  let tops: Record<string, number>;
  beforeEach(() => {
    Object.assign(FakeNode.prototype, {
      getBoundingClientRect(this: FakeNode) {
        return { top: tops[this.getAttribute("data-nav-section") ?? ""] ?? 0 };
      },
    });
    Object.defineProperty(FakeNode.prototype, "dataset", {
      configurable: true,
      get(this: FakeNode) {
        return { navSection: this.getAttribute("data-nav-section") };
      },
    });
    // Far from the end of the page, where the last one is always marked.
    Object.assign(window, { innerHeight: 800, scrollY: 0 });
    Object.assign(doc.documentElement, { scrollHeight: 5000 });
  });
  afterEach(() => {
    delete (FakeNode.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
    Object.defineProperty(FakeNode.prototype, "dataset", dataset);
  });
  const dataset = Object.getOwnPropertyDescriptor(FakeNode.prototype, "dataset")!;

  let pick: (id: string) => void;
  function Marked() {
    const content = useRef<HTMLDivElement>(null);
    const [current, picks] = useCurrentSection(content, "profile");
    pick = picks;
    return (
      <div ref={content} data-marked={current}>
        <SectionCard id="profile">Profile</SectionCard>
        <SectionCard id="appearance">Appearance</SectionCard>
        <SectionCard id="import">Import</SectionCard>
      </div>
    );
  }

  const marked = () => doc.body.querySelector("[data-marked]")!.getAttribute("data-marked");
  const show = async () => {
    const { createRoot } = await import("react-dom/client");
    const drawn = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
    root = drawn;
    await act(async () => drawn.render(<Marked />));
  };

  it("goes by where the cards are once those above it have their content again, though nobody scrolled", async () => {
    // Drawn anew at the place where it was left, while the cards above are still empty.
    tops = { profile: -900, appearance: -500, import: 60 };
    await show();
    expect(marked()).toBe("import");
    tops = { profile: -1400, appearance: 40, import: 900 };
    await does(() => grow.forEach((tell) => tell()));
    expect(marked()).toBe("appearance");
  });

  it("is the one that was picked until the person moves the page, also where the page ends before it gets there", async () => {
    tops = { profile: 40, appearance: 900, import: 1400 };
    await show();
    await does(() => pick("appearance"));
    // As far down as the page goes: the last two are both seen, below its top.
    tops = { profile: -4000, appearance: 300, import: 600 };
    Object.assign(window, { scrollY: 4200 });
    const scroll = () => does(() => void window.dispatchEvent(new Event("scroll")));
    await scroll();
    expect(marked()).toBe("appearance");
    await does(() => void window.dispatchEvent(new Event("wheel")));
    await scroll();
    expect(marked()).toBe("import");
  });
});

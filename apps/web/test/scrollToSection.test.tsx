import { act, useRef } from "react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SectionCard, useScrollToHash } from "../src/components/SectionNav";
import { useScrollMemory } from "../src/lib/scrollMemory";
import { FakeDocument, FakeNode } from "./fakeDom";

// A section of My account that the address names (/account#api): the page moves to it when the link is followed, and is
// left alone when the person comes back to it. The menu of the page is in sectionNav.test.tsx.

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

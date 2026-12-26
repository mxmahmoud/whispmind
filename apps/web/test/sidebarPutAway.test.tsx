import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeDocument, propsOf } from "./fakeDom";

// The sidebar that was put away, on a wide screen: it waits outside the left edge, and shows over the content while hovered.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { SidebarLayout } from "../src/components/SidebarLayout";

let doc: FakeDocument;
let root: { render: (node: React.ReactNode) => void; unmount: () => void };

beforeEach(async () => {
  vi.useFakeTimers();
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: false }), setTimeout, clearTimeout }));
  vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "whispmind-sidebar-collapsed" ? "1" : null), setItem: () => {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body as unknown as Element) as typeof root;
  await act(async () =>
    root.render(
      <MemoryRouter>
        <SidebarLayout sidebar={null}>page</SidebarLayout>
      </MemoryRouter>,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("casts its shadow only while it shows, as it would fall on the page from outside", async () => {
  const bar = () => doc.body.querySelector("[data-sidebar]")!;
  const classes = () => bar().getAttribute("class")!.split(" ");
  const seen = () => ["md:translate-x-0", "md:shadow-2xl"].map((name) => classes().includes(name));
  expect(seen()).toEqual([false, false]);
  await act(async () => propsOf(bar()).onMouseEnter());
  expect(seen()).toEqual([true, true]);
  await act(async () => propsOf(bar()).onMouseLeave());
  await act(async () => void vi.advanceTimersByTime(400));
  expect(seen()).toEqual([false, false]);
  // It fades with the slide rather than going before it.
  expect(classes()).toContain("transition-[translate,box-shadow]");
});

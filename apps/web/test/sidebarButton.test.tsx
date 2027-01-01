import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The button that puts the sidebar away, and the one that brings it back, on a wide screen.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: async () => ({ workspaces: [], pages: [] }) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "guest" } }) }));

import { MenuButton, SidebarLayout } from "../src/components/SidebarLayout";
import { TabBar } from "../src/components/TabBar";
import { setTabsUser, updateTabs } from "../src/lib/tabs";
import { GuestHomePage } from "../src/pages/HomePage";

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
let stored: Record<string, string>;

beforeEach(async () => {
  doc = new FakeDocument();
  stored = {};
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: (query: string) => ({ matches: query === "(min-width: 768px)" }), setTimeout, clearTimeout }));
  vi.stubGlobal("localStorage", { getItem: (key: string) => stored[key] ?? null, setItem: (key: string, value: string) => void (stored[key] = value), removeItem: () => {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Where an element is drawn: nowhere if it is not shown on a wide screen.
  Object.defineProperty(FakeNode.prototype, "offsetParent", { configurable: true, get(this: FakeNode) { return (narrow ? !this.matches("[data-sidebar-toggle]") : wide(this)) ? doc.body : null; } });
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body as unknown as Element) as typeof root;
});
afterEach(async () => {
  await act(async () => root.unmount());
  narrow = false;
  setTabsUser(null);
  delete (FakeNode.prototype as { offsetParent?: unknown }).offsetParent;
  vi.unstubAllGlobals();
});

const classes = (node: FakeNode) => (node.getAttribute("class") ?? "").split(" ");
/** A narrow window: the sidebar is the drawer of a phone there, without its button. */
let narrow = false;
/** Whether an element is shown on a wide screen, by itself and by all it is in. */
const wide = (node: FakeNode | null): boolean => !node || (!classes(node).includes("md:hidden") && (!classes(node).includes("hidden") || classes(node).some((name) => /^md:(flex|block)$/.test(name))) && wide(node.parentNode));
const one = (selector: string) => doc.body.querySelector(selector)!;
const toggle = () => one("[data-sidebar-toggle]");
const menus = () => doc.body.querySelectorAll("[data-menu-button]").filter(wide);
const draw = async (content: ReactNode, top?: ReactNode) => {
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SidebarLayout sidebar={<a href="/tasks">Tasks</a>} top={top}>
            {content}
          </SidebarLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
};
const pressKeys = () => act(async () => void window.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key: "\\", ctrlKey: true })));

it("shows without a mouse over the sidebar, large enough for a finger", async () => {
  await draw(<MenuButton />);
  expect(wide(toggle())).toBe(true);
  expect(classes(toggle()).filter((name) => /opacity|invisible|hover:(flex|block|visible)/.test(name))).toEqual([]);
  expect(classes(toggle())).toEqual(expect.arrayContaining(["size-7", "touch:size-10"]));
  expect(toggle().getAttribute("title")).toBe("Close the sidebar (Ctrl+\\)");
  expect(menus()).toEqual([]);
  await act(async () => press(toggle()));
  expect(menus()).toHaveLength(1);
  expect(menus()[0]!.getAttribute("title")).toBe("Keep the sidebar open (Ctrl+\\)");
  await act(async () => press(menus()[0]));
  expect(menus()).toEqual([]);
});

it("hands the focus on to the button that is in sight", async () => {
  await draw(<><MenuButton /><input /></>);
  toggle().focus();
  await act(async () => press(toggle(), 0));
  expect(doc.activeElement).toBe(menus()[0]);
  await act(async () => press(menus()[0], 0));
  expect(doc.activeElement).toBe(toggle());
  // By the keys, from a link of the sidebar.
  one("a").focus();
  await pressKeys();
  expect(doc.activeElement).toBe(menus()[0]);
  await pressKeys();
  // What is being written keeps it.
  one("input").focus();
  await pressKeys();
  expect(doc.activeElement).toBe(one("input"));
  await pressKeys();
  expect(doc.activeElement).toBe(one("input"));
});

it("leaves the focus in the open drawer of a narrow window, which the keys don't put away", async () => {
  narrow = true;
  await draw(<MenuButton />);
  one("a").focus();
  await pressKeys();
  expect(doc.activeElement).toBe(one("a"));
});

it("stands in the tab bar while that is on, and in the page otherwise", async () => {
  stored["whispmind-sidebar-collapsed"] = "1";
  setTabsUser("u1");
  const inTabBar = () => menus().map((button) => !!button.closest("[data-tab-bar]"));
  await draw(<MenuButton />, <TabBar />);
  expect(inTabBar()).toEqual([false]);
  await act(async () => updateTabs((s) => ({ ...s, enabled: true })));
  expect(inTabBar()).toEqual([true]);
  // A public page has no tab bar, whatever the reader has at home.
  await draw(<MenuButton />);
  expect(inTabBar()).toEqual([false]);
});

it("doesn't come back as the menu button passes under the mouse while it slides out", async () => {
  await draw(<MenuButton />);
  const shows = () => classes(one("[data-sidebar]")).includes("md:translate-x-0");
  await act(async () => press(toggle()));
  await act(async () => propsOf(menus()[0]).onMouseEnter());
  expect(shows()).toBe(false);
  const sidebar = one("[data-sidebar]");
  await act(async () => propsOf(sidebar).onTransitionEnd({ target: sidebar, currentTarget: sidebar, propertyName: "translate" }));
  await act(async () => propsOf(menus()[0]).onMouseEnter());
  expect(shows()).toBe(true);
});

it("can be brought back from the home page of a guest", async () => {
  stored["whispmind-sidebar-collapsed"] = "1";
  await draw(<GuestHomePage />);
  expect(menus()).toHaveLength(1);
});

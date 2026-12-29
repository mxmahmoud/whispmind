import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The picker of a page's cover: the photo libraries that administrators turned on have a row above everything else in it.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
vi.mock("../src/database/Popover", () => ({
  Popover: ({ children, waiting }: { children: React.ReactNode; waiting?: boolean }) => <div data-panel={waiting ? "waiting" : "shown"}>{children}</div>,
}));
vi.mock("../src/editor/upload", () => ({ pickFiles: async () => [], uploadFile: async () => ({}) }));

import { CoverPicker } from "../src/components/PageCover";
import { MENU_WAIT_MS } from "../src/lib/settledMenu";
import { draw, find, pass, setup, teardown } from "./liveStandIn";

let answer: () => void;
beforeEach(() => {
  setup();
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const sources = new Promise<void>((resolve) => (answer = resolve)).then(() => Response.json({ sources: ["unsplash"] }));
  vi.stubGlobal("fetch", (url: string, init?: object) => (url === "/api/covers/sources" ? sources : others(url, init)));
});
afterEach(teardown);

const open = () => draw(<CoverPicker anchor={{} as HTMLElement} pageId="p1" hasCover={false} onClose={() => {}} onChange={() => {}} />);
const state = () => [find("[data-panel]")!.getAttribute("data-panel"), !!find("[data-cover-tabs]")];

it("is seen once it is known whether there is such a row", async () => {
  await open();
  expect(state()).toEqual(["waiting", false]);
  await act(async () => answer());
  await pass(10);
  expect(state()).toEqual(["shown", true]);
});

it("doesn't wait long, and then has no row that would push the colors down", async () => {
  await open();
  await pass(MENU_WAIT_MS);
  expect(state()).toEqual(["shown", false]);
  await act(async () => answer());
  await pass(10);
  expect(state()).toEqual(["shown", false]);
});

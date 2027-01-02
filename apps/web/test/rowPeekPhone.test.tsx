import { act, StrictMode, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument } from "./fakeDom";

// A row opened on a phone: its page, never the panel at the side, which would cover the page with less than the row's own has.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", role: "member" } }) }));
vi.mock("../src/editor/PageEditor", () => ({ PageEditor: () => null }));
vi.mock("../src/database/RowProperties", () => ({ RowProperties: () => null }));
vi.mock("../src/components/IconPicker", () => ({ IconPicker: () => null }));
vi.mock("../src/components/Backlinks", () => ({ Backlinks: () => null }));
vi.mock("../src/components/PageCover", () => ({ PageCover: () => null, AddCoverButton: () => null }));

import { PeekProvider, RowPeek, useOpenRow } from "../src/components/RowPeek";

let doc: FakeDocument;
let phone: boolean;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
let go: NavigateFunction;
let openRow: (href: string) => void;
let address: string;

beforeEach(() => {
  doc = new FakeDocument();
  phone = true;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: (query: string) => ({ matches: phone && query.includes("max-width"), addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

function Address() {
  const { pathname, search, hash } = useLocation();
  address = pathname + search + hash;
  go = useNavigate();
  openRow = useOpenRow();
  return null;
}
async function load(at: string) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={["/page/before", at]}>
            <PeekProvider value={true}>
              <Address />
              <RowPeek />
            </PeekProvider>
          </MemoryRouter>
        </QueryClientProvider>
      </StrictMode>,
    ),
  );
}
const back = () => act(async () => void go(-1));
const panel = () => doc.body.querySelector("[data-row-peek]");

describe("a row opened on a phone", () => {
  it("opens as its page, and Back leads to the view it was opened from", async () => {
    await load("/page/db?view=v");
    await act(async () => openRow("/page/x"));
    expect(address).toBe("/page/x");
    await back();
    expect(address).toBe("/page/db?view=v");
  });

  it("on a computer still opens at the side", async () => {
    phone = false;
    await load("/page/db?view=v");
    await act(async () => openRow("/page/x"));
    expect(address).toBe("/page/db?view=v&peek=x");
    expect(panel()).not.toBeNull();
  });
});

describe("an address with a row at the side, on a phone", () => {
  it("leads to the row's page, with the page it names behind it", async () => {
    await load("/page/db?view=v&peek=x#end");
    expect(address).toBe("/page/x");
    expect(panel()).toBeNull();
    await back();
    expect(address).toBe("/page/db?view=v#end");
    await back();
    expect(address).toBe("/page/before");
  });

  it("does so again when it is followed again", async () => {
    await load("/page/db?peek=x");
    await back();
    await act(async () => void go("/page/db?peek=x"));
    expect(address).toBe("/page/x");
  });

  it.each(["../admin", "x/../../admin", "//example.org", "x?y", " "])("opens nothing when what stands there is no id (%s)", async (id) => {
    await load(`/page/db?view=v&peek=${encodeURIComponent(id)}`);
    expect(address).toBe("/page/db?view=v");
    expect(panel()).toBeNull();
  });

  it("stays as it is on a computer", async () => {
    phone = false;
    await load("/page/db?view=v&peek=x");
    expect(address).toBe("/page/db?view=v&peek=x");
    expect(panel()).not.toBeNull();
  });
});

import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageSummary } from "@whispmind/shared";
import { FakeDocument, press, propsOf, type FakeNode } from "./fakeDom";

// Which pages of the sidebar's tree are unfolded: those the person unfolded, also after the app is loaded anew and until
// the sign-in ends, and the way down to the page that is open.

vi.mock("../src/components/PageMenu", () => ({ PageMenu: () => null }));
vi.mock("../src/components/SpaceMove", () => ({ DRAG_SPACE_TYPE: "space", PendingSpaceMoveDialog: () => null, readDraggedSpace: () => null }));
vi.mock("../src/lib/icons", () => ({ PageGlyph: () => null }));

const KEY = "whispmind-tree-open";
const PERSON = "whispmind-offline-user";
/** What the browser keeps for the app, for all its tabs. */
let kept: Map<string, string>;
const stored = () => JSON.parse(kept.get(KEY) ?? "[]") as string[];

const page = (id: string, parentId: string | null, position = 0) => ({ id, parentId, position, title: id, icon: null, kind: "page", workspaceId: "w1" }) as unknown as PageSummary;
/** Plans > Year > Month > Day, with a second page beside "Year", and "Other" with one below. */
const PAGES = [page("Plans", null), page("Year", "Plans"), page("Trips", "Plans", 1), page("Month", "Year"), page("Day", "Month"), page("Other", null, 1), page("Inside", "Other")];

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
let go: NavigateFunction;
let setPages: (pages: PageSummary[]) => void;

beforeEach(() => {
  doc = new FakeDocument();
  kept = new Map();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { onLine: true, platform: "", userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("indexedDB", {});
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(url === "/api/pages" ? { page: page("New", "Other") } : {}), { headers: { "content-type": "application/json" } }));
});
async function close() {
  await act(async () => root?.unmount());
  root = null;
}
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

/** Loads the app anew, as a reload or another tab does, and shows the tree. */
async function load(at = "/", pages = PAGES) {
  await close();
  vi.resetModules();
  const { PageTree } = await import("../src/components/PageTree");
  const { buildTree } = await import("../src/lib/tree");
  const offline = await import("../src/lib/offline");
  function Tree() {
    const [all, set] = useState(pages);
    setPages = set;
    go = useNavigate();
    return <PageTree nodes={buildTree(all)} all={all} workspaceId="w1" editable />;
  }
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[at]}>
          <Tree />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  return offline;
}

const links = () => doc.body.querySelectorAll("a");
/** The pages to be seen in the tree, from top to bottom. */
const seen = () => links().map((link) => link.textContent);
const TOP = ["Plans", "Other"];
const row = (title: string) => links().find((link) => link.textContent === title)!.parentNode!;
/** Presses the arrow of a page: folds or unfolds it. */
const fold = (title: string) => act(async () => press(row(title).querySelector("button") as FakeNode));
const show = (at: string) => act(async () => void go(at));
const give = (pages: PageSummary[]) => act(async () => setPages(pages));

describe("the pages unfolded in the sidebar", () => {
  it("are still unfolded when the app is loaded anew", async () => {
    await load();
    expect(seen()).toEqual(TOP);
    await fold("Plans");
    await fold("Year");
    expect(seen()).toEqual(["Plans", "Year", "Month", "Trips", "Other"]);
    await load();
    expect(seen()).toEqual(["Plans", "Year", "Month", "Trips", "Other"]);
    await fold("Year");
    await load();
    expect(seen()).toEqual(["Plans", "Year", "Trips", "Other"]);
    await fold("Plans");
    await load();
    expect(seen()).toEqual(TOP);
    expect(kept.has(KEY)).toBe(false);
  });

  it("are the same below a page that is folded and unfolded again", async () => {
    await load();
    await fold("Plans");
    await fold("Year");
    await fold("Plans");
    expect(seen()).toEqual(TOP);
    await fold("Plans");
    expect(seen()).toEqual(["Plans", "Year", "Month", "Trips", "Other"]);
  });

  it("are kept by their ids alone, and only the last 500", async () => {
    kept.set(KEY, JSON.stringify(Array.from({ length: 500 }, (_, i) => `page${i}`)));
    await load();
    await fold("Plans");
    expect(stored()).toHaveLength(500);
    expect([stored()[0], stored().at(-1)]).toEqual(["page1", "Plans"]);
  });

  it("are forgotten at a sign-out, and before another person sees anything", async () => {
    const { claimOfflineData, clearOfflineData } = await load();
    await act(() => claimOfflineData("alex"));
    await fold("Plans");
    expect(stored()).toEqual(["Plans"]);
    await act(() => clearOfflineData());
    expect(kept.has(KEY)).toBe(false);
    expect(seen()).toEqual(TOP);
    await act(() => claimOfflineData("alex"));
    await fold("Plans");
    // The sign-in ended by itself, and somebody else signs in.
    await act(() => claimOfflineData("robin"));
    expect(kept.has(KEY)).toBe(false);
    expect(seen()).toEqual(TOP);
  });

  it("are the next person's own in a tab left open, once another tab has taken the device over for them", async () => {
    kept.set(PERSON, "alex");
    const { claimOfflineData } = await load();
    await act(() => claimOfflineData("alex"));
    await fold("Plans");
    // In the other tab: a sign-out, and the next person unfolds a page.
    kept.set(PERSON, "robin");
    kept.set(KEY, JSON.stringify(["Other"]));
    await act(() => claimOfflineData("robin"));
    expect(seen()).toEqual(["Plans", "Other", "Inside"]);
    expect(stored()).toEqual(["Other"]);
  });

  it("don't come back by a press in a tab that stayed open after a sign-out in another one", async () => {
    await load();
    await fold("Plans");
    await fold("Year");
    kept.delete(KEY);
    await fold("Other");
    expect(stored()).toEqual(["Other"]);
    kept.set(KEY, JSON.stringify(["Trips", "Other"]));
    await fold("Other");
    expect(stored()).toEqual(["Trips"]);
  });

  it.each([["{"], ['{"a":1}'], ["null"], ["[1,null,{}]"]])("are none when what is kept can't be read (%s)", async (text) => {
    kept.set(KEY, text);
    await load();
    expect(seen()).toEqual(TOP);
    await fold("Plans");
    expect(stored()).toEqual(["Plans"]);
  });

  it("can be unfolded all the same when the browser keeps nothing", async () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked, removeItem: blocked });
    const { clearOfflineData } = await load();
    await fold("Plans");
    expect(seen()).toEqual(["Plans", "Year", "Trips", "Other"]);
    await act(() => clearOfflineData());
    expect(seen()).toEqual(TOP);
  });

  it("are unfolded by a new page below them, and by a page dropped into them", async () => {
    await load();
    await act(async () => press(row("Other").querySelector("[title='Add a subpage']") as FakeNode));
    expect(seen()).toEqual(["Plans", "Other", "Inside"]);
    const drop = { preventDefault: () => {}, clientY: 5, currentTarget: { getBoundingClientRect: () => ({ top: 0, height: 10 }) }, dataTransfer: { getData: () => "Inside" } };
    await act(async () => void propsOf(row("Plans")).onDrop(drop));
    expect(seen()).toEqual(["Plans", "Year", "Trips", "Other", "Inside"]);
  });
});

describe("the sections folded in the sidebar", () => {
  it("are kept like the pages unfolded, and unfolded again at a sign-out", async () => {
    const { clearOfflineData } = await load();
    const { foldSection } = await import("../src/lib/treeOpen");
    await fold("Plans");
    await act(async () => foldSection("space:w1", true));
    expect(stored()).toEqual(["Plans", "folded:space:w1"]);
    await act(async () => foldSection("favorites", true));
    await act(async () => foldSection("space:w1", false));
    expect(stored()).toEqual(["Plans", "folded:favorites"]);
    await act(() => clearOfflineData());
    expect(kept.has(KEY)).toBe(false);
  });
});

describe("the page that is open", () => {
  it("is to be seen in the tree, however far down it is", async () => {
    await load("/page/Day");
    expect(seen()).toEqual(["Plans", "Year", "Month", "Day", "Trips", "Other"]);
    await load();
    expect(seen()).toEqual(TOP);
    await show("/page/Inside");
    expect(seen()).toEqual(["Plans", "Other", "Inside"]);
  });

  it("does not leave the way to it unfolded for the next time", async () => {
    await load("/page/Day");
    expect(kept.has(KEY)).toBe(false);
    await fold("Other");
    expect(stored()).toEqual(["Other"]);
  });

  it("is seen once the list with it has come", async () => {
    await load("/page/Day", []);
    expect(seen()).toEqual([]);
    await give(PAGES);
    expect(seen()).toContain("Day");
  });

  it("can be folded away by hand, and stays so while titles change and pages are added", async () => {
    await load("/page/Day");
    await fold("Plans");
    expect(seen()).toEqual(TOP);
    await give(PAGES.map((p) => (p.id === "Day" ? { ...p, title: "Today" } : { ...p })));
    await give([...PAGES, page("New", null, 2)]);
    expect(seen()).toEqual([...TOP, "New"]);
    // Until it is opened again.
    await show("/page/Other");
    expect(seen()).toEqual([...TOP, "New"]);
    await show("/page/Day");
    expect(seen()).toContain("Day");
  });

  it("is seen where it is moved to", async () => {
    await load("/page/Day");
    await give(PAGES.map((p) => (p.id === "Day" ? { ...p, parentId: "Inside" } : p)));
    expect(seen()).toEqual(["Plans", "Year", "Month", "Trips", "Other", "Inside", "Day"]);
  });

  it("unfolds nothing when the tree doesn't have it", async () => {
    await load("/page/Elsewhere");
    expect(seen()).toEqual(TOP);
    await show("/tasks");
    expect(seen()).toEqual(TOP);
  });
});

describe("the way to a page", () => {
  it("is the pages above it, as far as they are known", async () => {
    const { ancestorsOf } = await import("../src/lib/treeOpen");
    expect(ancestorsOf(PAGES, "Day")).toEqual(["Month", "Year", "Plans"]);
    expect(ancestorsOf(PAGES, "Plans")).toEqual([]);
    expect(ancestorsOf(PAGES, "Elsewhere")).toEqual([]);
    // Shared without the page above it.
    expect(ancestorsOf([page("Shared", "Private"), page("Below", "Shared")], "Below")).toEqual(["Shared"]);
  });

  it("ends when it goes round in a circle", async () => {
    const { ancestorsOf } = await import("../src/lib/treeOpen");
    const circle = [page("A", "B"), page("B", "C"), page("C", "B")];
    expect(ancestorsOf(circle, "A")).toEqual(["B", "C"]);
    expect(ancestorsOf([page("A", "A")], "A")).toHaveLength(1);
  });
});

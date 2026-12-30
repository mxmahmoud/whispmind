import { act, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeNode, press } from "./fakeDom";
import { settled } from "./settled";

// The tabs of the tab bar while the app goes from one address to another: which tab an address opened from outside ends
// in, and that an address which only leads to another one leaves no tab and moves none.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
// What the bar asks for to name its tabs: there are no lists, and each page is called by its id.
const { asked } = vi.hoisted(() => ({ asked: [] as string[] }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) => {
    if (path.startsWith("/pages/") && path !== "/pages/shared") asked.push(path);
    const [, id] = /^\/pages\/(\w+)(?:\?visit=false)?$/.exec(path) ?? [];
    return id ? { page: { id, title: id, kind: "page", icon: null } } : { workspaces: [], pages: [] };
  },
}));

import { adminTarget } from "../src/admin/sections";
import { TabBar, useTabsSync } from "../src/components/TabBar";
import { forgetPlaces, useRowScrollMemory, useScrollMemory } from "../src/lib/scrollMemory";
import { getTabs, setTabsUser, updateTabs, type Tab } from "../src/lib/tabs";

let doc: FakeDocument;
let root: { unmount: () => void } | null = null;
let address = "";
/** Goes to an address of the app, as a link anywhere on the page does. */
let go: NavigateFunction;

beforeEach(() => {
  doc = new FakeDocument();
  asked.length = 0;
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  setTabsUser(null);
  vi.unstubAllGlobals();
});

/** The app around its pages, as far as the tabs are concerned. */
function Shell() {
  const { pathname, hash } = useLocation();
  address = pathname + hash;
  go = useNavigate();
  useTabsSync("u1");
  return <Outlet />;
}
/** Administration, which only goes where its address leads (the real page does the same: adminPage.test.tsx). */
function Administration() {
  const target = adminTarget(useParams().section, useLocation().hash);
  return "redirect" in target ? <Navigate to={target.redirect} replace /> : null;
}

const tab = (id: string, path: string, pinned = false): Tab => ({ id, path, pinned });

/** Opens the app at an address, with the tabs of last time, `active` being the one shown then. */
async function arrive(at: string, tabs: Tab[], active: string) {
  setTabsUser("u1");
  updateTabs((s) => ({ ...s, enabled: true, tabs, active }));
  const { createRoot } = await import("react-dom/client");
  const drawn = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  root = drawn;
  await act(async () =>
    drawn.render(
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={null} />
            <Route path="/page/:id" element={null} />
            <Route path="/admin/:section?" element={<Administration />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    ),
  );
}
const paths = () => getTabs().tabs.map((x) => x.path);
const shown = () => getTabs().tabs.find((x) => x.id === getTabs().active);

describe("an address of Administration that leads to another one, opened from outside", () => {
  it.each([
    ["an old anchor", "/admin#sso", "/admin/sso"],
    ["an unknown section", "/admin/nonsense", "/admin"],
  ])("stays in the last tab when that shows it already (%s)", async (_, at, leads) => {
    await arrive(at, [tab("a", "/page/a"), tab("b", leads)], "b");
    expect(address).toBe(leads);
    expect(getTabs().tabs).toEqual([tab("a", "/page/a"), tab("b", leads)]);
    expect(getTabs().active).toBe("b");
  });

  it("goes to another tab that shows it", async () => {
    await arrive("/admin#sso", [tab("a", "/page/a"), tab("b", "/admin/sso")], "a");
    expect(address).toBe("/admin/sso");
    expect(getTabs().tabs).toEqual([tab("a", "/page/a"), tab("b", "/admin/sso")]);
    expect(getTabs().active).toBe("b");
  });

  it("opens a tab of its own, and leaves the one on the first section where it was", async () => {
    await arrive("/admin#sso", [tab("a", "/page/a"), tab("b", "/admin")], "a");
    expect(address).toBe("/admin/sso");
    expect(paths()).toEqual(["/page/a", "/admin/sso", "/admin"]);
    expect(shown()!.path).toBe("/admin/sso");
    expect(getTabs().tabs[2]).toEqual(tab("b", "/admin"));
  });
});

describe("an old anchor of Administration followed inside the app", () => {
  it("moves the tab shown", async () => {
    await arrive("/page/a", [tab("a", "/page/a"), tab("b", "/admin")], "a");
    await act(async () => go("/admin#sso"));
    expect(address).toBe("/admin/sso");
    expect(getTabs().tabs).toEqual([tab("a", "/admin/sso"), tab("b", "/admin")]);
    expect(getTabs().active).toBe("a");
  });

  it("opens another tab from a pinned one, and leaves the one on the first section where it was", async () => {
    await arrive("/page/a", [tab("a", "/page/a", true), tab("b", "/admin")], "a");
    await act(async () => go("/admin#sso"));
    expect(paths()).toEqual(["/page/a", "/admin/sso", "/admin"]);
    expect(shown()!.path).toBe("/admin/sso");
    expect(getTabs().tabs[2]).toEqual(tab("b", "/admin"));
  });
});

describe("any other address opened from outside", () => {
  it.each([
    ["/admin", "/admin"],
    // Not a section: the first one is shown, at the address as it is.
    ["/admin#nothing", "/admin"],
    ["/admin/sso", "/admin/sso"],
    ["/page/b", "/page/b"],
  ])("goes to the tab that shows it (%s)", async (at, path) => {
    await arrive(at, [tab("a", "/page/a"), tab("b", path)], "a");
    expect(address).toBe(at);
    expect(getTabs().tabs).toEqual([tab("a", "/page/a"), tab("b", path)]);
    expect(getTabs().active).toBe("b");
  });

  it.each(["/admin", "/admin/sso", "/page/b"])("opens a tab of its own when none shows it (%s)", async (at) => {
    await arrive(at, [tab("a", "/page/a")], "a");
    expect(paths()).toEqual(["/page/a", at]);
    expect(shown()!.path).toBe(at);
  });

  it("comes back to the tab of last time from the home page", async () => {
    await arrive("/", [tab("a", "/page/a"), tab("b", "/admin")], "a");
    expect(address).toBe("/page/a");
    expect(paths()).toEqual(["/page/a", "/admin"]);
    expect(getTabs().active).toBe("a");
  });
});

describe("a tab chosen in the bar", () => {
  /** The element the pages scroll in, three screens high whatever it shows. */
  class Scroller extends EventTarget {
    scrollTop = 0;
    scrollHeight = 3000;
    scrollTo({ top }: { top: number }) {
      this.scrollTop = top;
    }
  }
  let scroller: Scroller;
  let client: QueryClient;
  const matches = FakeNode.prototype.matches;
  beforeEach(() => {
    forgetPlaces();
    scroller = new Scroller();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Where the browser is, which the bar compares with the tab chosen.
    vi.stubGlobal("location", {
      get pathname() {
        return address.split("?")[0]!;
      },
      get search() {
        return /\?.*$/.exec(address)?.[0] ?? "";
      },
    });
    // No picture is drawn: a page that was put back is held there until the person takes over.
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => {});
    Object.assign(FakeNode.prototype, {
      matches(this: FakeNode, selector: string) {
        return matches.call(this, selector.replace(/"/g, "'"));
      },
    });
  });
  afterEach(() => {
    client.clear();
    Object.assign(FakeNode.prototype, { matches });
  });

  /** The box a row beside its page scrolls in, a new one for each row. */
  let row: Scroller;
  function Row() {
    const [box] = useState(() => new Scroller());
    row = box;
    useRowScrollMemory(useRef(box as unknown as HTMLElement));
    return null;
  }
  function Frame() {
    const { pathname, search } = useLocation();
    const beside = new URLSearchParams(search).get("peek");
    address = pathname + search;
    go = useNavigate();
    useTabsSync("u1");
    useScrollMemory(useRef(scroller as unknown as HTMLElement));
    return (
      <>
        <TabBar />
        {beside && <Row key={beside} />}
      </>
    );
  }
  /** Opens the app at an address with these tabs, the first of them being the one shown last time. */
  async function open(at: string, ...tabs: Tab[]) {
    setTabsUser("u1");
    updateTabs((s) => ({ ...s, enabled: true, tabs, active: tabs[0]!.id }));
    const { createRoot } = await import("react-dom/client");
    const drawn = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
    root = drawn;
    await act(async () =>
      drawn.render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[at]}>
            <Frame />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    await settled();
  }
  const choose = async (id: string) => {
    await act(async () => press(doc.body.querySelector(`[data-tab='${id}']`)!));
    await settled();
  };
  const follow = async (to: string | number) => {
    await act(async () => void (typeof to === "number" ? go(to) : go(to)));
    await settled();
  };
  /** The person scrolls the page, or something else. */
  const scroll = (to: number, box = scroller) => {
    window.dispatchEvent(new Event("wheel"));
    box.scrollTop = to;
    box.dispatchEvent(new Event("scroll"));
  };
  const at = () => [address, scroller.scrollTop];

  it("has its name without a visit to its page: only the page on screen counts, which asks for itself", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"), tab("c", "/page/c", true));
    expect([...asked].sort()).toEqual(["/pages/b?visit=false", "/pages/c?visit=false"]);
    const names = () => doc.body.querySelectorAll("[data-tab]").map((node) => node.getAttribute("title"));
    expect(names().slice(1)).toEqual(["b", "c"]);
    await choose("b");
    expect(asked.filter((path) => !path.endsWith("?visit=false"))).toEqual([]);
    expect(names()).toEqual(["a", "b", "c"]);
  });

  it("shows its page where it was left, each its own", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"));
    scroll(800);
    await choose("b");
    expect(at()).toEqual(["/page/b", 0]);
    scroll(300);
    await choose("a");
    expect(at()).toEqual(["/page/a", 800]);
    await choose("b");
    expect(at()).toEqual(["/page/b", 300]);
  });

  it("does so also when the tabs are gone through quickly, each page being left while it is still held", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"));
    scroll(800);
    for (const id of ["b", "a", "b", "a"]) await choose(id);
    expect(at()).toEqual(["/page/a", 800]);
  });

  it("does so for a tab that a link from elsewhere opened the app in", async () => {
    await open("/page/b", tab("a", "/page/a"), tab("b", "/page/b"));
    expect(getTabs().active).toBe("b");
    scroll(500);
    await choose("a");
    expect(at()).toEqual(["/page/a", 0]);
    await choose("b");
    expect(at()).toEqual(["/page/b", 500]);
  });

  it("does so for a pinned tab that a link was followed from, which opened another one", async () => {
    await open("/page/a", tab("a", "/page/a", true));
    scroll(800);
    await follow("/page/b");
    expect(paths()).toEqual(["/page/a", "/page/b"]);
    expect(at()).toEqual(["/page/b", 0]);
    await choose("a");
    expect(at()).toEqual(["/page/a", 800]);
  });

  it("does so for an open routine, over the list as it was, which Back leaves there", async () => {
    await open("/page/b", tab("b", "/page/b"), tab("a", "/page/a"));
    await choose("a");
    await follow("/routines");
    scroll(600);
    await follow("/routines/r1");
    expect(at()).toEqual(["/routines/r1", 600]);
    await choose("b");
    expect(at()).toEqual(["/page/b", 0]);
    await choose("a");
    expect(at()).toEqual(["/routines/r1", 600]);
    await follow(-1);
    expect(at()).toEqual(["/routines", 600]);
  });

  it("does so for a row that is open beside its page, also when the tabs are gone through quickly", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"));
    await follow("/page/a?peek=r1");
    scroll(200);
    scroll(700, row);
    await choose("b");
    await follow("/page/b?peek=r2");
    expect(row.scrollTop).toBe(0);
    for (const id of ["a", "b", "a"]) await choose(id);
    expect([...at(), row.scrollTop]).toEqual(["/page/a?peek=r1", 200, 700]);
    // The same row beside two pages: each tab has its own place in it.
    await choose("b");
    await follow("/page/b?peek=r1");
    scroll(300, row);
    await choose("a");
    expect([...at(), row.scrollTop]).toEqual(["/page/a?peek=r1", 200, 700]);
    await choose("b");
    expect([...at(), row.scrollTop]).toEqual(["/page/b?peek=r1", 0, 300]);
  });

  it("is not meant by a link to the same page, which opens it at the top", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"));
    scroll(800);
    await choose("b");
    await follow("/page/a");
    expect(shown()!.id).toBe("b");
    expect(at()).toEqual(["/page/a", 0]);
  });

  it("opens at the top when another window of the app has led it to another page", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"));
    scroll(800);
    await choose("b");
    const stored: Record<string, string> = {
      "whispmind-tabs-enabled:u1": "1",
      "whispmind-tabs:u1": JSON.stringify({ tabs: [tab("a", "/page/c"), tab("b", "/page/b")], active: "a" }),
    };
    vi.stubGlobal("localStorage", { getItem: (key: string) => stored[key] ?? null, setItem: () => {}, removeItem: () => {} });
    await act(async () => void window.dispatchEvent(Object.assign(new Event("storage"), { key: "whispmind-tabs:u1" })));
    await choose("a");
    expect(at()).toEqual(["/page/c", 0]);
  });

  it("opens at the top for the next person in this browser tab", async () => {
    await open("/page/a", tab("a", "/page/a"), tab("b", "/page/b"));
    scroll(800);
    await choose("b");
    forgetPlaces();
    await choose("a");
    expect(at()).toEqual(["/page/a", 0]);
  });
});

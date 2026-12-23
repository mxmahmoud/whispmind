import { act } from "react";
import { MemoryRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument } from "./fakeDom";

// The tabs of the tab bar while the app goes from one address to another: which tab an address opened from outside ends
// in, and that an address which only leads to another one leaves no tab and moves none.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { adminTarget } from "../src/admin/sections";
import { useTabsSync } from "../src/components/TabBar";
import { getTabs, setTabsUser, updateTabs, type Tab } from "../src/lib/tabs";

let doc: FakeDocument;
let root: { unmount: () => void } | null = null;
let address = "";
/** Goes to an address of the app, as a link anywhere on the page does. */
let go: NavigateFunction;

beforeEach(() => {
  doc = new FakeDocument();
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

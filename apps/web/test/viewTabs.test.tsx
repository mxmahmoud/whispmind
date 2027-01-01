import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type DatabaseData, type DatabaseViewInfo } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// The tabs of a database's views: their order, changed by dragging or in the menu, and their icons.

vi.hoisted(() => {
  // The shared UI components and the editor, reached through the row preview, read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/mobile", async (original) => ({ ...(await original<object>()), useIsMobile: () => false }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));
vi.mock("../src/database/Popover", async (original) => ({
  ...(await original<object>()),
  Popover: ({ children }: { children: ReactNode }) => <div className="nt-pop">{children}</div>,
}));
// Stands for the panel with the emojis: one to pick, and the way back to none.
vi.mock("../src/components/IconPicker", () => ({
  remember: () => {},
  IconPanel: ({ hasIcon, onPick }: { hasIcon: boolean; onPick: (icon: string | null) => void }) => (
    <div data-icon-panel>
      <button onClick={() => onPick("🏝️")}>island</button>
      {hasIcon && <button onClick={() => onPick(null)}>none</button>}
    </div>
  ),
}));

import { ViewBar } from "../src/database/ViewBar";
import { movedTab, tabPlace, type TabRect } from "../src/database/viewTabs";

const rect = (left: number, right: number, top = 0): TabRect => ({ left, right, top, bottom: top + 20 });

describe("the place of a tab that is moved", () => {
  // Two lines of 100 wide tabs: three, then two.
  const two = [rect(0, 100), rect(100, 200), rect(200, 300), rect(0, 100, 30), rect(100, 200, 30)];
  const at = (rects: TabRect[], x: number, y: number, sign: 1 | -1 = 1) => {
    const place = tabPlace(rects, x, y, sign);
    return place && [place.index, place.x, place.top];
  };

  it("is between those whose middles are beside the pointer, in the line it is over", () => {
    expect([at(two, 10, 10), at(two, 60, 10), at(two, 160, 10), at(two, 260, 10)]).toEqual([[0, 0, 0], [1, 100, 0], [2, 200, 0], [3, 300, 0]]);
    expect([at(two, 10, 40), at(two, 60, 40), at(two, 500, 40)]).toEqual([[3, 0, 30], [4, 100, 30], [5, 200, 30]]);
    // Above, below and between them, the nearest line counts.
    expect([at(two, 60, -50), at(two, 60, 24), at(two, 60, 27), at(two, 60, 300)]).toEqual([[1, 100, 0], [1, 100, 0], [4, 100, 30], [4, 100, 30]]);
    expect(at([], 0, 0)).toBeNull();
  });

  it("is counted from the right where the line runs to the left", () => {
    const arabic = [rect(200, 300), rect(100, 200), rect(0, 100), rect(200, 300, 30)];
    expect([at(arabic, 290, 10, -1), at(arabic, 240, 10, -1), at(arabic, 140, 10, -1), at(arabic, 10, 10, -1)]).toEqual([[0, 300, 0], [1, 200, 0], [2, 100, 0], [3, 0, 0]]);
    expect([at(arabic, 290, 40, -1), at(arabic, 10, 40, -1)]).toEqual([[3, 300, 30], [4, 200, 30]]);
  });

  it("tells lines apart when a tab is a little higher than the others", () => {
    expect(at([rect(0, 100), { left: 100, right: 200, top: 4, bottom: 22 }], 160, 10)).toEqual([2, 200, 4]);
  });

  it("gives the new order, or none where the tab stands already", () => {
    const ids = ["a", "b", "c"];
    expect([0, 1, 2, 3].map((index) => movedTab(ids, 1, index)?.join(""))).toEqual(["bac", undefined, undefined, "acb"]);
    expect([movedTab(ids, 0, 3), movedTab(ids, 2, 0), movedTab(ids, 7, 0)]).toEqual([["b", "c", "a"], ["c", "a", "b"], null]);
    expect(ids).toEqual(["a", "b", "c"]);
  });
});

let page: FakeDocument;
let win: EventTarget;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
const reorderViews = { mutate: vi.fn() };
const updateView = { mutate: vi.fn() };
const onSelect = vi.fn();

beforeEach(() => {
  page = new FakeDocument();
  win = Object.assign(new EventTarget(), { document: page, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) });
  (page.body as unknown as { classList: object }).classList = { toggle: () => {} };
  // Each tab is 100 wide, one beside the other.
  Object.assign(FakeNode.prototype, {
    scrollLeft: 0,
    getBoundingClientRect(this: FakeNode) {
      const i = page.body.querySelectorAll("[role='tab']").indexOf(this);
      return i < 0 ? rect(0, 300) : rect(100 * i, 100 * i + 100);
    },
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", win);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  for (const mock of [reorderViews.mutate, updateView.mutate, onSelect]) mock.mockReset();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  for (const added of ["getBoundingClientRect", "scrollLeft"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  setLocaleResolver(() => "en");
  vi.unstubAllGlobals();
});

const views = (icons: (string | null | undefined)[] = []) => ["a", "b", "c"].map((id, i) => ({ id, name: id.toUpperCase(), type: "table", config: icons[i] === undefined ? {} : { icon: icons[i] }, position: i }) as unknown as DatabaseViewInfo);
async function draw({ list = views(), current = "b", editable = true }: { list?: DatabaseViewInfo[]; current?: string; editable?: boolean } = {}) {
  const data = { id: "db1", title: "Rooms", role: "full", locked: false, properties: [], views: list, rows: [], templates: [], defaultTemplateId: null } as unknown as DatabaseData;
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ViewBar data={data} view={list.find((v) => v.id === current)!} onSelect={onSelect} actions={{ updateView, reorderViews } as never} editable={editable} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
}
const tabs = () => page.body.querySelectorAll("[role='tab']");
const line = () => page.body.querySelector("[data-tab-place]");
const click = (node: FakeNode | null | undefined) => act(async () => press(node ?? undefined));
const down = (i: number, pointerType = "mouse") => act(() => propsOf(tabs()[i]).onPointerDown({ button: 0, pointerType, pointerId: 1, clientX: 100 * i + 50, clientY: 10 }));
const fire = (type: string, more: object = {}) => {
  const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, buttons: 1, clientY: 10, ...more });
  act(() => void win.dispatchEvent(event));
  return event;
};

describe("a tab dragged with the mouse", () => {
  it("lands where the line shows it, and its release opens nothing", async () => {
    await draw();
    down(0);
    fire("pointermove", { clientX: 52 });
    expect(line()).toBeNull();
    fire("pointermove", { clientX: 260 });
    expect(propsOf(line()!).style).toEqual({ left: 299, top: 0, height: 20 });
    fire("pointerup", { clientX: 260 });
    expect(line()).toBeNull();
    expect(reorderViews.mutate.mock.calls).toEqual([[["b", "c", "a"]]]);
    expect(fire("click").defaultPrevented).toBe(true);
  });

  it("sends nothing when it is let go where it was", async () => {
    await draw();
    down(1);
    fire("pointermove", { clientX: 130 });
    fire("pointerup", { clientX: 130 });
    expect(reorderViews.mutate).not.toHaveBeenCalled();
  });

  it.each([
    ["Escape", () => fire("keydown", { key: "Escape" })],
    ["a pointer that the browser takes", () => fire("pointercancel")],
    ["a window that loses the focus", () => fire("blur")],
    ["a button that isn't down any more", () => fire("pointermove", { clientX: 270, buttons: 0 })],
  ])("stays with %s", async (_, out) => {
    await draw();
    down(0);
    fire("pointermove", { clientX: 260 });
    out();
    expect(line()).toBeNull();
    fire("pointermove", { clientX: 280 });
    fire("pointerup", { clientX: 280 });
    expect([line(), reorderViews.mutate.mock.calls.length]).toEqual([null, 0]);
  });

  it("isn't moved by a finger, nor by who can't change the views", async () => {
    await draw();
    down(0, "touch");
    fire("pointermove", { clientX: 260 });
    expect(line()).toBeNull();
    await act(async () => root!.unmount());
    await draw({ editable: false });
    down(0);
    fire("pointermove", { clientX: 260 });
    expect(line()).toBeNull();
  });
});

describe("the menu of a view", () => {
  const move = (side: string) => page.body.querySelector(`[data-move-view='${side}']`);

  it("moves its tab to the left and to the right, where there is room", async () => {
    await draw();
    await click(tabs()[1]);
    expect([move("left")!.textContent.trim(), move("right")!.textContent.trim()]).toEqual(["Move left", "Move right"]);
    await click(move("left"));
    expect(reorderViews.mutate).toHaveBeenLastCalledWith(["b", "a", "c"]);
    await click(tabs()[1]);
    await click(move("right"));
    expect(reorderViews.mutate).toHaveBeenLastCalledWith(["a", "c", "b"]);
    await act(async () => root!.unmount());
    await draw({ current: "a" });
    await click(tabs()[0]);
    expect([move("left"), move("right") !== null]).toEqual([null, true]);
  });

  it("names the side on the screen in Arabic, where the first tab is on the right", async () => {
    setLocaleResolver(() => "ar");
    Object.assign(page.documentElement, { dir: "rtl" });
    await draw();
    await click(tabs()[1]);
    await click(move("right"));
    expect(reorderViews.mutate).toHaveBeenLastCalledWith(["b", "a", "c"]);
  });

  it("changes its icon, and takes it off", async () => {
    await draw({ list: views([undefined, "🌊"]) });
    await click(tabs()[1]);
    const button = page.body.querySelector("[data-view-icon-button]")!;
    expect(button.getAttribute("aria-label")).toBe(t("icon.change"));
    await click(button);
    const [island, none] = page.body.querySelector("[data-icon-panel]")!.querySelectorAll("button");
    await click(island);
    expect(updateView.mutate).toHaveBeenLastCalledWith({ viewId: "b", config: { icon: "🏝️" } });
    await click(tabs()[1]);
    await click(page.body.querySelector("[data-view-icon-button]"));
    await click(none ? page.body.querySelector("[data-icon-panel]")!.querySelectorAll("button")[1] : null);
    expect(updateView.mutate).toHaveBeenLastCalledWith({ viewId: "b", config: { icon: null } });
  });
});

it("shows a tab's own icon, an uploaded one too, and else that of the layout, never a name of a drawing", async () => {
  await draw({ list: views(["🌊", "icon:abc", "lucide:chef-hat"]) });
  const [wave, uploaded, drawing] = tabs();
  expect(wave!.textContent.replace(/\s+/g, " ").trim()).toBe("🌊 A");
  expect(uploaded!.querySelector("img")!.getAttribute("src")).toContain("abc");
  expect([drawing!.textContent.trim(), drawing!.all().some((n) => n.nodeName.toLowerCase() === "svg")]).toEqual(["C", true]);
});

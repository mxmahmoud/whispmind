import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type DatabaseData, type DatabaseRow } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// The cards that a table shows on a phone: a long press ticks one, then a tap ticks others.

const { opened } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { opened: [] as string[] };
});
vi.mock("../src/components/RowPeek", () => ({ useOpenRow: () => (href: string) => void opened.push(href) }));

import { RowCards } from "../src/database/RowCards";

const rows = ["Milk", "Bread", "Tea"].map((title) => ({ id: title.toLowerCase(), title, values: {}, icon: null }) as unknown as DatabaseRow);
const data = { id: "db1", title: "List", properties: [], views: [], rows, people: [], related: {}, rollupTargets: {} } as unknown as DatabaseData;

let page: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
let removed: string[][];

function Cards({ editable }: { editable: boolean }) {
  const [selected, set] = useState<Set<string>>(new Set());
  const selection = editable ? { selected, set, remove: () => void removed.push([...selected]) } : undefined;
  return <RowCards data={data} view={undefined} ctx={{} as never} rows={rows} groups={null} groupProp={undefined} columns={[]} editable={editable} rowHref={(row) => row.id} selection={selection} />;
}

async function draw(editable = true) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body as unknown as Element) as typeof root;
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <Cards editable={editable} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
}

const card = (title: string) => page.body.all().find((n) => n.nodeName === "ARTICLE" && n.getAttribute("aria-label") === title)!;
const boxes = () => page.body.querySelectorAll("[data-card-select]");
const ticked = () => rows.filter((_, i) => propsOf(boxes()[i]).checked).map((row) => row.title);
const button = (label: string) => page.body.all().find((n) => n.nodeName === "BUTTON" && (n.textContent.trim() === label || n.getAttribute("aria-label") === label));
const at = (x: number, y: number) => ({ isPrimary: true, button: 0, clientX: x, clientY: y });

/** A finger on a card for so long, that moves so far, and the click that a browser makes of it. */
function touch(title: string, { ms = 80, moves = 0, on = undefined as object | undefined } = {}) {
  const node = card(title);
  let stopped = false;
  act(() => {
    const props = propsOf(node);
    props.onPointerDown?.(at(10, 10));
    if (moves) props.onPointerMove?.(at(10, 10 + moves));
    vi.advanceTimersByTime(ms);
  });
  act(() => propsOf(node).onPointerUp?.({}));
  if (moves) return;
  act(() => {
    const click = { detail: 1, target: on ?? { closest: () => null }, preventDefault: () => {}, stopPropagation: () => (stopped = true) };
    propsOf(node).onClickCapture?.(click);
    if (!stopped) propsOf(node).onClick(click);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  page = new FakeDocument();
  removed = [];
  opened.length = 0;
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the cards of a table on a phone", () => {
  it("open with a tap, and are ticked with a long press; then a tap ticks and unticks others", async () => {
    await draw();
    touch("Milk");
    expect(opened).toEqual(["milk"]);
    touch("Bread", { ms: 600 });
    expect(ticked()).toEqual(["Bread"]);
    touch("Tea");
    touch("Milk", { on: { closest: (selector: string) => (selector === "a" ? {} : null) } });
    expect(ticked()).toEqual(["Milk", "Bread", "Tea"]);
    touch("Bread");
    expect(ticked()).toEqual(["Milk", "Tea"]);
    expect(page.body.textContent).toContain(t("table.selected", { count: 2 }));
    touch("Milk");
    touch("Tea");
    // None is ticked any more: a tap opens again.
    touch("Bread");
    expect(opened).toEqual(["milk", "bread"]);
    expect(page.body.querySelector("[data-card-selection]")).toBeNull();
  });

  it("are not ticked by a finger that scrolls, however long", async () => {
    await draw();
    touch("Bread", { ms: 900, moves: 40 });
    expect(ticked()).toEqual([]);
    expect(opened).toEqual([]);
  });

  it("are all ticked, deleted or let go from the bar above them", async () => {
    await draw();
    touch("Tea", { ms: 600 });
    // The bar keeps to one line: on a narrow phone the count gives way, not the buttons.
    const bar = page.body.querySelector("[data-card-selection]")!;
    const classes = (node: typeof bar) => node.getAttribute("class")!.split(" ");
    expect(classes(bar)).not.toContain("flex-wrap");
    expect(classes(bar.querySelector("[aria-live]")!)).toEqual(expect.arrayContaining(["min-w-0", "truncate"]));
    expect(bar.querySelectorAll("button").every((b) => classes(b).includes("shrink-0"))).toBe(true);
    act(() => press(button(t("table.selectAll"))));
    expect(ticked()).toEqual(["Milk", "Bread", "Tea"]);
    act(() => press(button(t("common.delete"))));
    expect(removed).toEqual([["milk", "bread", "tea"]]);
    act(() => press(button(t("common.cancel"))));
    expect(ticked()).toEqual([]);
  });

  it("can be ticked with the keyboard, by a box with the name of the row", async () => {
    await draw();
    expect(boxes()[1]!.getAttribute("aria-label")).toBe(`${t("table.selectRow")}: Bread`);
    act(() => propsOf(boxes()[1]).onChange());
    expect(ticked()).toEqual(["Bread"]);
  });

  it("are ticked once by a long press on the box, and by a key after a press that no click ended", async () => {
    await draw();
    const box = { closest: (selector: string) => (selector === "[data-card-select]" ? {} : null) };
    touch("Milk", { ms: 600 });
    // The click that ends the press would untick it again.
    const click = { detail: 1, target: box, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    act(() => {
      propsOf(card("Tea")).onPointerDown(at(10, 10));
      vi.advanceTimersByTime(600);
    });
    expect(ticked()).toEqual(["Milk", "Tea"]);
    act(() => propsOf(card("Tea")).onClickCapture(click));
    expect(click.preventDefault).toHaveBeenCalledOnce();
    expect(click.stopPropagation).toHaveBeenCalledOnce();
    // On a touch screen no click may follow. Then the space bar on a box:
    act(() => {
      propsOf(card("Bread")).onPointerDown(at(10, 10));
      vi.advanceTimersByTime(600);
    });
    const key = { ...click, detail: 0, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    act(() => propsOf(card("Bread")).onClickCapture(key));
    expect(key.preventDefault).not.toHaveBeenCalled();
    expect(key.stopPropagation).not.toHaveBeenCalled();
  });

  it("only open for somebody who can't edit them", async () => {
    await draw(false);
    touch("Milk", { ms: 600 });
    expect(boxes()).toEqual([]);
    expect(opened).toEqual(["milk"]);
  });
});

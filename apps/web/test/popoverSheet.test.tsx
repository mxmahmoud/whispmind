import { act, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t, type CellValue, type DatabaseProperty, type PropertyType, type SelectOption } from "@whispmind/shared";
import { FakeDocument, FakeNode, propsOf } from "./fakeDom";
import { settled } from "./settled";

// The menu of a cell on a phone: a sheet from below. A click in it is passed on to what is around it, as React does, the cell among that.
// (The phone's Back: backCloses.test.tsx.)

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: async () => ({ users: [{ id: "u1", name: "Alex" }, { id: "u2", name: "Robin" }] }) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { Cell } from "../src/database/Cell";
import { notePress } from "../src/lib/mobile";

const OPTIONS: SelectOption[] = ["Planned", "Under way", "Finished"].map((name, i) => ({ id: `o${i}`, name, color: "gray" }));
let doc: FakeDocument;
let phone: boolean;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
let changes: CellValue[];
let onKeys: ((e: object) => void)[];

beforeEach(() => {
  doc = new FakeDocument();
  phone = true;
  changes = [];
  onKeys = [];
  Object.assign(doc, {
    addEventListener: (type: string, fn: (e: object) => void) => void (type === "keydown" && onKeys.push(fn)),
    querySelectorAll: (selector: string) => doc.body.querySelectorAll(selector),
  });
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, innerWidth: 360, innerHeight: 740, matchMedia: (query: string) => ({ matches: phone && !query.includes("hover: hover"), addEventListener: () => {}, removeEventListener: () => {} }) }));
  vi.stubGlobal("Element", FakeNode);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("Node", { DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4 });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  notePress({ type: "pointerdown", pointerType: "touch" });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  notePress({ type: "pointerdown", pointerType: "mouse" });
  vi.unstubAllGlobals();
});

function One({ type, start }: { type: PropertyType; start: CellValue }) {
  const [value, setValue] = useState(start);
  const [options, setOptions] = useState(OPTIONS);
  return (
    <Cell
      prop={{ id: "p1", name: "Stage", type, config: { options } } as unknown as DatabaseProperty}
      value={value}
      rowId="r1"
      people={{}}
      editable
      onChange={(v) => (changes.push(v), setValue(v))}
      onCreateOption={async (name) => {
        const option = { id: "new", name, color: "gray" } as SelectOption;
        setOptions((all) => [...all, option]);
        return option;
      }}
    />
  );
}
async function open(type: PropertyType, start: CellValue = null) {
  const { createRoot } = await import("react-dom/client");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <One type={type} start={start} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await click(doc.body.querySelector("[role='gridcell']")!);
}
/** A click as React tells of it: what was clicked first, then each element around it, until one stops it. */
async function click(target: FakeNode) {
  const key = Object.keys(target).find((k) => k.startsWith("__reactFiber$"))!;
  type Fiber = { tag: number; stateNode: FakeNode; return: Fiber | null };
  let stopped = false;
  await act(async () => {
    for (let at: Fiber | null = (target as unknown as Record<string, Fiber>)[key]!; at && !stopped; at = at.return)
      if (at.tag === 5) propsOf(at.stateNode).onClick?.({ target, currentTarget: at.stateNode, detail: 1, preventDefault: () => {}, stopPropagation: () => (stopped = true) });
  });
  await settled();
}
const sheet = () => doc.body.querySelector(".nt-sheet");
const named = (text: string) => doc.body.querySelectorAll("button").find((b) => b.textContent.trim() === text)!;
const done = () => doc.body.querySelector("[data-sheet-done]")!;

describe("the menu of a cell on a phone", () => {
  it("is a sheet with the name of the column, and no keyboard comes up", async () => {
    await open("select");
    expect(sheet()!.querySelector("h2")!.textContent).toBe("Stage");
    expect([sheet()!.getAttribute("role"), sheet()!.getAttribute("aria-modal"), sheet()!.getAttribute("aria-label")]).toEqual(["dialog", "true", "Stage"]);
    // The cell finds its menu by this class.
    expect(sheet()!.matches(".nt-pop")).toBe(true);
    expect(doc.activeElement).toBe(sheet());
    expect(done().textContent).toBe(t("common.done"));
  });

  it("closes with one tap on a single choice, and stays closed", async () => {
    await open("select", "o0");
    await click(named("Under way"));
    expect(changes).toEqual(["o1"]);
    expect(sheet()).toBeNull();
  });

  it("closes with a new choice, once it exists", async () => {
    await open("status");
    await act(async () => void propsOf(sheet()!.querySelector("input")!).onChange({ target: { value: "Waiting" } }));
    await click(named(t("option.create", { name: "Waiting" })));
    expect(changes).toEqual(["new"]);
    expect(sheet()).toBeNull();
  });

  it("stays open while several are chosen, until Done", async () => {
    await open("multi_select");
    await click(named("Planned"));
    await click(named("Finished"));
    expect(changes).toEqual([["o0"], ["o0", "o2"]]);
    await click(done());
    expect(sheet()).toBeNull();
    await click(doc.body.querySelector("[role='gridcell']")!);
    expect(sheet()).not.toBeNull();
  });

  it("closes with a tap on the page behind, and with Escape", async () => {
    await open("person");
    await click(named("Robin"));
    expect(changes).toEqual([["u2"]]);
    await click(doc.body.querySelector("[data-sheet-beside]")!);
    expect(sheet()).toBeNull();
    await click(doc.body.querySelector("[role='gridcell']")!);
    const prevented = vi.fn();
    await act(async () => onKeys.at(-1)!({ key: "Escape", preventDefault: prevented }));
    expect(sheet()).toBeNull();
    expect(prevented).toHaveBeenCalled();
  });

  it.each(["date", "file", "relation"] as PropertyType[])("is one for a %s too, and no field has the focus", async (type) => {
    await open(type);
    expect(sheet()).not.toBeNull();
    expect(doc.activeElement.nodeName).toBe("DIV");
    expect(sheet()!.contains(doc.activeElement)).toBe(true);
  });
});

describe("the menu of a cell on a computer", () => {
  it("is the panel at the cell, which a click on a choice leaves open", async () => {
    phone = false;
    notePress({ type: "pointerdown", pointerType: "mouse" });
    await open("select");
    expect(sheet()).toBeNull();
    expect(doc.body.querySelector(".nt-pop")).not.toBeNull();
    await click(named("Planned"));
    expect(changes).toEqual(["o0"]);
    expect(doc.body.querySelector(".nt-pop")).not.toBeNull();
  });
});

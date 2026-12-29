import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeNode, press } from "./fakeDom";

// Where the focus is once a panel at a button has closed.

import { Popover } from "../src/database/Popover";
import { notePress } from "../src/lib/mobile";

let page: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void };
/** Those that the panel listens with on the page. */
let heard: Map<string, (e: object) => void>;

const key = () => notePress({ type: "keydown" });
const mouse = () => notePress({ type: "pointerdown", pointerType: "mouse" });
const one = (selector: string) => page.body.querySelector(selector);

/** A button that opens a menu. Its entry closes it, and may bring a field that takes the focus. */
function Menu({ leadsOn }: { leadsOn?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [field, setField] = useState(false);
  return (
    <>
      <button data-opener onClick={(e) => setAnchor(e.currentTarget)} />
      {field && <input data-next ref={(el) => el?.focus()} />}
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)}>
          <button
            data-entry
            onClick={() => {
              setAnchor(null);
              if (leadsOn) setField(true);
            }}
          />
        </Popover>
      )}
    </>
  );
}

async function open(node: ReactNode) {
  await act(async () => root.render(node));
  await act(async () => press(one("[data-opener]")!));
  one("[data-entry]")!.focus();
}
const pick = () => act(async () => press(one("[data-entry]")!));

beforeEach(async () => {
  page = new FakeDocument();
  heard = new Map();
  Object.assign(page, { addEventListener: (type: string, fn: (e: object) => void) => heard.set(type, fn), querySelectorAll: (s: string) => page.body.querySelectorAll(s) });
  Object.assign(FakeNode.prototype, { getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }), offsetHeight: 100 });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, innerWidth: 1200, innerHeight: 800 }));
  vi.stubGlobal("Element", FakeNode);
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { createRoot } = await import("react-dom/client");
  root = createRoot(page.body.appendChild(page.createElement("div")) as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  for (const added of ["getBoundingClientRect", "offsetHeight"]) delete (FakeNode.prototype as unknown as Record<string, unknown>)[added];
  mouse();
  vi.unstubAllGlobals();
});

describe("the focus after a panel has closed", () => {
  it("goes back to what opened it, after a choice with the keyboard and after Escape", async () => {
    key();
    await open(<Menu />);
    await pick();
    expect(one("[data-entry]")).toBeNull();
    expect(page.activeElement).toBe(one("[data-opener]"));
    await open(<Menu />);
    await act(async () => heard.get("keydown")!({ key: "Escape", preventDefault: () => {} }));
    expect(one("[data-entry]")).toBeNull();
    expect(page.activeElement).toBe(one("[data-opener]"));
  });

  it("stays with what the choice led to", async () => {
    key();
    await open(<Menu leadsOn />);
    await pick();
    expect(page.activeElement).toBe(one("[data-next]"));
  });

  it("is on no button after the mouse, where Space scrolls on", async () => {
    mouse();
    await open(<Menu />);
    await pick();
    expect(page.activeElement).toBe(page.body);
  });
});

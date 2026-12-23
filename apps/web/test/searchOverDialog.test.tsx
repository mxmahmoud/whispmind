import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string) =>
    path === "/workspaces" ? { workspaces: [] } : path === "/users" ? { users: [] } : path === "/search/saved" ? { searches: [] } : { databases: [] },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { SearchDialog } from "../src/components/SearchDialog";
import { Modal } from "../src/components/ui";
import { registerActions } from "../src/lib/actions";
import { askConfirm } from "../src/lib/confirm";
import { FakeNode, press, propsOf } from "./fakeDom";
import { doc, does, draw, settled, setup, teardown } from "./routineStandIn";

/** What the fake page can't do by itself: look for the menus' class and the palette's numbered entries. */
const matches = FakeNode.prototype.matches;

const asked = vi.fn();
const searchClosed = vi.fn();
let openSearch: () => void = () => {};

/** As in the app: the palette is drawn before what a page opens over itself. */
function Screen() {
  const [searching, setSearching] = useState(false);
  openSearch = () => setSearching(true);
  return (
    <>
      {searching && (
        <SearchDialog
          onClose={() => {
            searchClosed();
            setSearching(false);
          }}
        />
      )}
      <Modal title="Reminder" onClose={() => {}} guard={asked}>
        <input name="time" />
      </Modal>
    </>
  );
}

const one = (selector: string) => {
  const found = doc.body.querySelector(selector);
  if (!found) throw new Error(`there is no ${selector}`);
  return found;
};
const palette = () => doc.body.querySelector("[data-command-palette]");
const field = () => palette()!.querySelectorAll("input").find((n) => n.getAttribute("role") === "combobox")!;
const modalField = () => doc.body.querySelectorAll("input").find((n) => propsOf(n).name === "time")!;

/** A key as a browser passes it on: to what React has on the element and those around it, then to the window. */
async function escapeFrom(node: FakeNode) {
  const event = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" });
  let stopped = false;
  const react = { key: "Escape", nativeEvent: event, preventDefault: () => event.preventDefault(), stopPropagation: () => void (stopped = true) };
  await does(() => {
    for (let n: FakeNode | null = node; n && !stopped; n = n.parentNode) propsOf(n).onKeyDown?.(react);
    if (!stopped) window.dispatchEvent(event);
  });
  await settled();
}

async function openBoth() {
  await draw(<Screen />, "/");
  await does(() => openSearch());
  await settled();
}

beforeEach(() => {
  setup();
  // Which of two layers comes later in the page is how a dialog knows what lies over it.
  vi.stubGlobal("Node", { DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4 });
  Object.assign(FakeNode.prototype, {
    scrollIntoView() {},
    // The app's own question takes its holder off the page once it is answered.
    remove(this: FakeNode) {
      this.parentNode?.removeChild(this);
    },
    compareDocumentPosition(this: FakeNode, other: FakeNode) {
      const order = this.ownerDocument.body.all();
      return order.indexOf(other) > order.indexOf(this) ? 4 : 2;
    },
    matches(this: FakeNode, selector: string): boolean {
      return selector
        .split(/,\s*/)
        .some((part) => (part === ".nt-pop" ? (this.getAttribute("class") ?? "").split(" ").includes("nt-pop") : matches.call(this, part.replace(/"/g, "'"))));
    },
  });
  asked.mockClear();
  searchClosed.mockClear();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  await teardown();
  Object.assign(FakeNode.prototype, { matches });
});

describe("the search opened over a dialog", () => {
  it("lies over the dialog, and under the app's own questions", async () => {
    await openBoth();
    const layer = (node: FakeNode) => Number(/(?:^| )z-\[?(\d+)\]?(?: |$)/.exec(node.getAttribute("class") ?? "")![1]);
    const search = layer(palette()!.parentNode!);
    const dialog = layer(doc.body.querySelectorAll("[role='dialog']").find((d) => d.getAttribute("aria-label") === "Reminder")!.parentNode!);
    expect(search).toBeGreaterThan(dialog);
    void askConfirm("Sure?");
    await settled();
    expect(search).toBeLessThan(layer(one("[data-app-dialog]")));
    await does(() => propsOf(one("[data-confirm]")).onClick({ detail: 0 }));
    await settled();
  });

  it.each([
    ["its field", () => field()],
    ["one of its filters", () => palette()!.querySelectorAll("select").find((n) => n.getAttribute("aria-label") === t("search.filterKind"))!],
  ])("is what Escape closes, from %s; only the next one asks the dialog", async (_, from) => {
    await openBoth();
    const node = from();
    node.focus();
    await escapeFrom(node);
    expect(searchClosed).toHaveBeenCalledTimes(1);
    expect(asked).not.toHaveBeenCalled();
    expect(palette()).toBeNull();
    await escapeFrom(modalField());
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("keeps a press beside it to itself: a menu that holds the dialog would take it for one beside the menu", async () => {
    await openBoth();
    const backdrop = palette()!.parentNode!;
    const stopPropagation = vi.fn();
    await does(() => propsOf(backdrop).onMouseDown({ stopPropagation, preventDefault: () => {} }));
    await settled();
    expect(stopPropagation).toHaveBeenCalled();
    expect(palette()).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });
});

// What an input method does with its keys is its own: Enter ends a word there, Escape drops what it suggests.
/** The two ways a browser marks a key that belongs to an input method. */
const COMPOSING = [
  ["isComposing", { isComposing: true, keyCode: 0 }],
  ["keyCode 229", { isComposing: false, keyCode: 229 }],
] as const;
const PLAIN = { isComposing: false, keyCode: 0 };

/** A key of the search's: to what React has on the element and those around it, then to the window. */
async function keyFrom(node: FakeNode, key: string, marks: { isComposing: boolean; keyCode: number }) {
  const event = Object.assign(new Event("keydown", { cancelable: true }), { key, ...marks });
  let stopped = false;
  const react = { key, nativeEvent: event, preventDefault: () => event.preventDefault(), stopPropagation: () => void (stopped = true) };
  await does(() => {
    for (let n: FakeNode | null = node; n && !stopped; n = n.parentNode) propsOf(n).onKeyDown?.(react);
    if (!stopped) window.dispatchEvent(event);
  });
  await settled();
}

const chosen = vi.fn();
const marked = () => field().getAttribute("aria-activedescendant");

describe("the search typed into with an input method", () => {
  let forget = () => {};
  beforeEach(() => {
    chosen.mockClear();
    forget = registerActions("test", () => ["Alpha", "Beta"].map((title) => ({ id: title, title: () => title, section: "create" as const, run: () => chosen(title) })));
  });
  afterEach(() => forget());

  it.each(COMPOSING)("leaves Enter, Escape and the arrows to it (%s)", async (_, marks) => {
    await openBoth();
    field().focus();
    await keyFrom(field(), "ArrowDown", marks);
    expect(marked()).toBe("nt-palette-0");
    await keyFrom(field(), "Enter", marks);
    expect(chosen).not.toHaveBeenCalled();
    await keyFrom(field(), "Escape", marks);
    expect(searchClosed).not.toHaveBeenCalled();
    expect(asked).not.toHaveBeenCalled();
    expect(palette()).not.toBeNull();
  });

  it("takes the same keys as before once the word is done", async () => {
    await openBoth();
    field().focus();
    await keyFrom(field(), "ArrowDown", PLAIN);
    expect(marked()).toBe("nt-palette-1");
    await keyFrom(field(), "Enter", PLAIN);
    expect(chosen).toHaveBeenCalledWith("Beta");
    expect(searchClosed).toHaveBeenCalledTimes(1);
    await does(() => openSearch());
    await settled();
    field().focus();
    await keyFrom(field(), "Escape", PLAIN);
    expect(searchClosed).toHaveBeenCalledTimes(2);
  });

  it.each(COMPOSING)("leaves Escape to it in the field that names a saved search too (%s)", async (_, marks) => {
    await openBoth();
    await does(() => propsOf(field()).onChange({ target: { value: "Ideas" } }));
    await settled(200);
    const save = palette()!.querySelectorAll("button").find((b) => b.getAttribute("aria-label") === t("search.save"))!;
    await does(() => press(save));
    const naming = () => palette()!.querySelectorAll("input").find((n) => n.getAttribute("aria-label") === t("search.saveName"));
    await keyFrom(naming()!, "Escape", marks);
    expect(naming()).not.toBeUndefined();
    expect(searchClosed).not.toHaveBeenCalled();
    await keyFrom(naming()!, "Escape", PLAIN);
    expect(naming()).toBeUndefined();
    expect(searchClosed).not.toHaveBeenCalled();
  });
});

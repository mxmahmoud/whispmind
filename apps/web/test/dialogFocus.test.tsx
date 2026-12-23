import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The shared UI components read the page's branding tag when they load; there is no page here.
vi.hoisted(() => {
  (globalThis as { document?: unknown }).document = { querySelector: () => null, documentElement: {} };
});

import { Modal, pressedBeside } from "../src/components/ui";
import { keepTab, noteFocus, openDialog, openedFrom } from "../src/lib/dialogFocus";

// The tests run without a DOM: just enough of one for where the focus is, and what is in what.
class El {
  children: El[] = [];
  parent: El | null = null;
  checked = false;
  hidden = false;
  focus = vi.fn(() => {
    if (this.isConnected && !this.hidden && (this.tabIndex >= 0 || "tabindex" in this.attrs) && !("disabled" in this.attrs)) page.activeElement = this;
  });
  constructor(
    public tag: string,
    public attrs: Record<string, string> = {},
    ...children: El[]
  ) {
    this.add(...children);
  }
  add(...children: El[]) {
    for (const child of children) child.parent = this;
    this.children.push(...children);
  }
  /** Taken off the page: what had the focus in it leaves it to the body. */
  remove() {
    const held = this.contains(page.activeElement);
    this.parent!.children = this.parent!.children.filter((c) => c !== this);
    this.parent = null;
    if (held) page.activeElement = page.body;
  }
  get name() {
    return this.attrs.name ?? "";
  }
  get tabIndex() {
    return "tabindex" in this.attrs ? Number(this.attrs.tabindex) : ["button", "input", "select", "a"].includes(this.tag) ? 0 : -1;
  }
  get isConnected(): boolean {
    return this === page.body || !!this.parent?.isConnected;
  }
  get all(): El[] {
    return this.children.flatMap((c) => [c, ...c.all]);
  }
  contains(other: El | null): boolean {
    return other === this || (!!other && this.all.includes(other));
  }
  matches(selector: string): boolean {
    return selector.split(", ").some((one) => {
      const [, tag, rest] = /^([a-z]*)(.*)$/.exec(one)!;
      if (tag && tag !== this.tag) return false;
      if (rest === ":disabled") return "disabled" in this.attrs;
      if (rest!.startsWith(".")) return this.attrs.class === rest!.slice(1);
      const attr = /^\[([\w-]+)(?:='(.*)')?\]$/.exec(rest!);
      return attr ? attr[1]! in this.attrs && (attr[2] === undefined || this.attrs[attr[1]!] === attr[2]) : !rest;
    });
  }
  closest(selector: string): El | null {
    return this.matches(selector) ? this : (this.parent?.closest(selector) ?? null);
  }
  querySelectorAll(selector: string) {
    return this.all.filter((el) => el.matches(selector));
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  checkVisibility(): boolean {
    return !this.hidden && (this.parent?.checkVisibility() ?? true);
  }
  compareDocumentPosition(other: El) {
    return page.body.all.indexOf(other) > page.body.all.indexOf(this) ? 4 : 2;
  }
}

let page: { body: El; activeElement: El | null };
let listeners: ((e: unknown) => void)[];
let hover: boolean;

beforeEach(() => {
  hover = true;
  listeners = [];
  const body = new El("body");
  page = { body, activeElement: body };
  vi.stubGlobal("document", page);
  vi.stubGlobal("HTMLElement", El);
  vi.stubGlobal("Node", { DOCUMENT_POSITION_PRECEDING: 2, DOCUMENT_POSITION_FOLLOWING: 4 });
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: hover }),
    addEventListener: (_: string, l: (e: unknown) => void) => listeners.push(l),
    removeEventListener: (_: string, l: (e: unknown) => void) => (listeners = listeners.filter((x) => x !== l)),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = (key: string, shiftKey = false) => {
  const e = { key, shiftKey, defaultPrevented: false, preventDefault: () => (e.defaultPrevented = true) };
  for (const l of [...listeners]) l(e);
  return e;
};
const button = (attrs: Record<string, string> = {}) => new El("button", attrs);
const dialogOf = (...children: El[]) => new El("div", { role: "dialog", tabindex: "-1" }, ...children);
/** Draws a dialog as useDialogFocus does: the focus is noted before it is on the page. */
const open = (dialog: El, before: () => void = () => undefined, parent = page.body) => {
  const giveBack = noteFocus();
  before();
  parent.add(dialog);
  const close = vi.fn();
  const gone = openDialog(dialog as unknown as HTMLElement, close, giveBack);
  return { close, leave: () => (dialog.remove(), gone()) };
};

describe("a dialog that opens", () => {
  it("takes the focus on its first field, and keeps it where a field of its own has it", () => {
    const [field, other] = [new El("input"), new El("input")];
    open(dialogOf(button(), field, other));
    expect(page.activeElement).toBe(field);
    const own = new El("input");
    const dialog = dialogOf(new El("input"), own);
    page.body.add(dialog);
    own.focus();
    openDialog(dialog as unknown as HTMLElement, () => undefined, () => undefined);
    expect(page.activeElement).toBe(own);
  });

  it("takes the focus itself while it has no field, on a switch, on a disabled field and on touch screens", () => {
    for (const child of [button(), new El("input", { type: "checkbox" }), new El("input", { disabled: "" })]) {
      const dialog = dialogOf(child);
      open(dialog);
      expect(page.activeElement).toBe(dialog);
    }
    hover = false;
    const dialog = dialogOf(new El("input"));
    open(dialog);
    expect(page.activeElement).toBe(dialog);
  });
});

describe("Tab in a dialog", () => {
  it("goes round at both ends, past what is disabled or hidden, and is left to the browser on the way", () => {
    const [first, middle, last] = [button(), button(), button()];
    const hidden = button();
    hidden.hidden = true;
    page.body.add(button());
    const dialog = dialogOf(hidden, first, middle, last, button({ disabled: "" }), new El("div", { tabindex: "-1" }));
    open(dialog);
    page.body.add(button());
    // From the dialog itself.
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(page.activeElement).toBe(first);
    expect(press("Tab").defaultPrevented).toBe(false);
    press("Tab", true);
    expect(page.activeElement).toBe(last);
    press("Tab");
    expect(page.activeElement).toBe(first);
    middle.focus();
    expect(press("Tab").defaultPrevented).toBe(false);
    expect(press("Tab", true).defaultPrevented).toBe(false);
    dialog.focus();
    press("Tab", true);
    expect(page.activeElement).toBe(last);
  });

  it("comes back in from the page behind, and from nowhere (what was focused has gone)", () => {
    const behind = button();
    page.body.add(behind);
    const [first, last] = [button(), button()];
    open(dialogOf(first, last));
    behind.focus();
    press("Tab");
    expect(page.activeElement).toBe(first);
    page.activeElement = page.body;
    press("Tab", true);
    expect(page.activeElement).toBe(last);
  });

  it("stops on the chosen one of a group of radio buttons", () => {
    const [a, b, c] = ["a", "b", "c"].map(() => new El("input", { type: "radio", name: "depth" })) as [El, El, El];
    b.checked = true;
    const first = button();
    open(dialogOf(first, a, b, c));
    b.focus();
    press("Tab");
    expect(page.activeElement).toBe(first);
  });

  it("lets the browser go through the parts of a date, and brings the focus back once it has left the field", () => {
    vi.useFakeTimers();
    const behind = button();
    const date = new El("input", { type: "datetime-local" });
    const first = button();
    open(dialogOf(first, date));
    page.body.add(behind);
    date.focus();
    expect(press("Tab").defaultPrevented).toBe(false);
    vi.runAllTimers();
    // Still in the field: on to the next part.
    expect(page.activeElement).toBe(date);
    press("Tab");
    behind.focus();
    vi.runAllTimers();
    expect(page.activeElement).toBe(first);
  });

  it("goes round in a menu opened from the dialog, drawn at the end of the page", () => {
    open(dialogOf(button()));
    const [first, last] = [button(), button()];
    page.body.add(new El("div", { class: "nt-pop" }, first, last));
    last.focus();
    press("Tab");
    expect(page.activeElement).toBe(first);
  });

  it("stays on the dialog when nothing in it takes the focus", () => {
    const dialog = dialogOf(new El("p"));
    open(dialog);
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(page.activeElement).toBe(dialog);
  });
});

describe("Escape", () => {
  it("closes the dialog wherever the focus is, unless something else has used the key", () => {
    const { close } = open(dialogOf(new El("input")));
    page.activeElement = page.body;
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    const used = { key: "Escape", defaultPrevented: true, preventDefault: () => undefined };
    for (const l of listeners) l(used);
    press("a");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["isComposing", { isComposing: true, keyCode: 0 }],
    ["keyCode 229", { isComposing: false, keyCode: 229 }],
  ])("is left to an input method while it composes a word (%s)", (_, marks) => {
    const { close } = open(dialogOf(new El("input")));
    const e = { key: "Escape", ...marks, defaultPrevented: false, preventDefault: vi.fn() };
    for (const l of listeners) l(e);
    expect(close).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
    press("Escape");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes only the dialog on top, then the one behind it", () => {
    const outer = open(dialogOf(button()));
    const top = new El("div", {}, dialogOf(button()));
    page.body.add(top);
    const close = vi.fn(() => void (top.attrs["data-closing"] = ""));
    const gone = openDialog(top.children[0] as unknown as HTMLElement, close, () => undefined);
    press("Escape");
    expect([outer.close.mock.calls.length, close.mock.calls.length]).toEqual([0, 1]);
    // While the top one fades out, the key is for the one behind.
    press("Escape");
    expect([outer.close.mock.calls.length, close.mock.calls.length]).toEqual([1, 1]);
    top.remove();
    gone();
    press("Escape");
    expect(outer.close).toHaveBeenCalledTimes(2);
  });

  it("is left to a dialog of another kind that has the focus over it", () => {
    const { close } = open(dialogOf(button()));
    const search = new El("input");
    page.body.add(new El("div", { role: "dialog" }, search));
    search.focus();
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });

  it("closes a dialog drawn in the panel it was opened from", () => {
    const opener = button();
    const panel = new El("div", { class: "nt-pop" }, opener);
    page.body.add(panel);
    opener.focus();
    const { close, leave } = open(dialogOf(button()), undefined, panel);
    // The focus back in the panel, behind the dialog.
    opener.focus();
    press("Escape");
    expect(close).toHaveBeenCalledTimes(1);
    page.activeElement = page.body;
    leave();
    expect(page.activeElement).toBe(opener);
  });
});

describe("the focus given back when a dialog closes", () => {
  it("goes to what opened it", () => {
    const opener = button();
    page.body.add(opener);
    opener.focus();
    const { leave } = open(dialogOf(new El("input")));
    leave();
    expect(page.activeElement).toBe(opener);
    expect(listeners).toHaveLength(0);
  });

  it("stays with what has taken it meanwhile", () => {
    const [opener, title] = [button(), new El("input")];
    page.body.add(opener, title);
    opener.focus();
    const { leave } = open(dialogOf(button()));
    title.focus();
    leave();
    expect(page.activeElement).toBe(title);
  });

  it("goes to the button of the menu it was opened from, once the menu is gone", () => {
    const [more, entry] = [button(), button()];
    const menu = new El("div", { class: "nt-pop" }, entry);
    page.body.add(more, menu);
    openedFrom(menu as unknown as Element, more as unknown as HTMLElement);
    entry.focus();
    const { leave } = open(dialogOf(new El("input")), () => menu.remove());
    leave();
    expect(page.activeElement).toBe(more);
  });

  it("goes back through a dialog that took the place of another one", () => {
    const opener = button();
    page.body.add(opener);
    opener.focus();
    const edit = button();
    const list = open(dialogOf(edit));
    edit.focus();
    // The list makes way for the editor, in one step, and the editor for the list again.
    const swap = (leave: () => void) => {
      const giveBack = noteFocus();
      leave();
      const next = dialogOf(new El("input"));
      page.body.add(next);
      const gone = openDialog(next as unknown as HTMLElement, () => undefined, giveBack);
      expect(page.activeElement).toBe(next.children[0]);
      return () => (next.remove(), gone());
    };
    const leaveEditor = swap(list.leave);
    // What was focused in the editor was taken out of it.
    page.activeElement = page.body;
    swap(leaveEditor)();
    expect(page.activeElement).toBe(opener);
  });

  it("goes to the dialog behind when what opened this one was taken out of it", () => {
    const entry = button();
    const outer = dialogOf(entry, button());
    open(outer);
    entry.focus();
    const { leave } = open(dialogOf(button()));
    entry.remove();
    leave();
    expect(page.activeElement).toBe(outer);
  });
});

describe("Tab kept in a menu", () => {
  it("goes from its last entry to its first", () => {
    const [first, last] = [button(), button()];
    const menu = new El("div", {}, first, last);
    page.body.add(menu, button());
    last.focus();
    const e = { shiftKey: false, preventDefault: vi.fn() };
    keepTab(e, menu as unknown as HTMLElement);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(page.activeElement).toBe(first);
  });
});

describe("the app's dialog", () => {
  it("is a modal one that can take the focus, and scrolls as a whole when it is taller than the window", () => {
    vi.unstubAllGlobals();
    const html = renderToStaticMarkup(
      <Modal title="Automations" onClose={() => undefined}>
        <p>Text</p>
      </Modal>,
    );
    const [backdrop, dialog] = html.match(/<div[^>]*>/g)!;
    expect(dialog).toContain('role="dialog"');
    expect(dialog).toContain('aria-modal="true"');
    expect(dialog).toContain('aria-label="Automations"');
    expect(dialog).toContain('tabindex="-1"');
    expect(backdrop).toMatch(/\boverflow-y-auto\b/);
    // A list's space between its entries would leave a strip of the window without the backdrop.
    expect(backdrop).toMatch(/\bm-0\b/);
  });

  it("closes on a press beside it, not on one in it or on the scroll bar", () => {
    const backdrop = { clientWidth: 1000 } as HTMLElement;
    const at = (target: unknown, clientX: number) => pressedBeside({ target: target as EventTarget, currentTarget: backdrop, clientX });
    expect(at(backdrop, 20)).toBe(true);
    expect(at(backdrop, 1005)).toBe(false);
    expect(at({}, 20)).toBe(false);
  });
});

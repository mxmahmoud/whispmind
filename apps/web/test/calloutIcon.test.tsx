import { act, type ReactNode } from "react";
import { DOMSerializer } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { FakeDocument, FakeNode, press } from "./fakeDom";

// Another icon for a callout: by a press on the one it has, from its block's menu, and from the "/" menu, which is the way for
// the keyboard and for a callout without an icon on a phone.

const { panel } = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { panel: { anchor: null as null | { getBoundingClientRect: () => { left: number; top: number } } } };
});
// The picker itself is that of a page's icon.
vi.mock("../src/components/IconPicker", () => ({
  remember: () => {},
  IconPanel: ({ anchor, hasIcon, onPick, onClose }: { anchor: never; hasIcon: boolean; onPick: (icon: string | null) => void; onClose: () => void }) => {
    panel.anchor = anchor;
    return (
      <div className="nt-pop">
        <button onClick={() => onPick("🔥")}>emoji</button>
        <button onClick={() => onPick("icon:5f0c-1")}>image</button>
        {hasIcon && <button onClick={() => onPick(null)}>none</button>}
        <button onClick={onClose}>close</button>
      </div>
    );
  },
}));

import { getSchema } from "@tiptap/core";
import { Callout } from "../src/editor/nodes";
import { CalloutIconMenu } from "../src/editor/CalloutIconMenu";
import { calloutAround, calloutAt, calloutIconAttrs, calloutIconBox, calloutIconPresses } from "../src/editor/calloutIcon";
import { slashItems, type CommandContext } from "../src/editor/commands";
import { baseExtensions } from "../src/editor/extensions";

const schema = getSchema(baseExtensions({ collaborative: true, plugins: [] }));
const p = (text = "") => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
const callout = (emoji: unknown, ...content: object[]) => ({ type: "callout", attrs: { emoji }, content });
const docOf = (...content: object[]) => schema.nodeFromJSON({ type: "doc", content });

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
/** What the styles say of the icon, as on a page and as on a compact one. */
let drawn: Record<string, string>;
beforeEach(() => {
  doc = new FakeDocument();
  drawn = { left: "16px", top: "16px", width: "26px", height: "28px", lineHeight: "28px" };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, matchMedia: () => ({ matches: true }) }));
  vi.stubGlobal("HTMLElement", FakeNode);
  vi.stubGlobal("DOMRect", class { right: number; bottom: number; constructor(public left: number, public top: number, public width: number, public height: number) { this.right = left + width; this.bottom = top + height; } });
  vi.stubGlobal("getComputedStyle", (_: FakeNode, pseudo?: string) => (pseudo === "::before" ? drawn : {}));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

/** The element of a callout at 100, 200 on the screen, in an editor. */
function elementOf(icon: unknown) {
  const editor = doc.body.appendChild(doc.createElement("div"));
  editor.setAttribute("class", "ProseMirror");
  const el = editor.appendChild(doc.createElement("div"));
  el.setAttribute("class", "callout");
  const attrs = calloutIconAttrs(icon);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  Object.defineProperty(el, "dataset", { value: { emoji: attrs["data-emoji"] } });
  Object.assign(el, { getBoundingClientRect: () => ({ left: 100, top: 200, right: 500, bottom: 260 }) });
  return { editor, el: el as unknown as HTMLElement & FakeNode };
}

describe("the element of a callout", () => {
  it("draws an emoji, an image of this server, or nothing, and the usual emoji for what can't be drawn", () => {
    expect(calloutIconAttrs("🔥")).toEqual({ "data-emoji": "🔥" });
    expect(calloutIconAttrs("")).toEqual({ "data-emoji": "" });
    expect(calloutIconAttrs("icon:5f0c-1")).toEqual({ "data-emoji": "💡", "data-callout-image": "", style: '--callout-icon: url("/api/icons/5f0c-1/image")' });
    expect(calloutIconAttrs("lucide:star")).toEqual({ "data-emoji": "💡" });
    // Nothing but an id goes into the style.
    for (const wrong of ['icon:x") red; } body { display: none', "icon:../../x", "icon:", 7, null]) expect(calloutIconAttrs(wrong)).toEqual({ "data-emoji": "💡" });
  });

  it("keeps the icon as it is stored, so that a copy of the block has it too", () => {
    for (const icon of ["lucide:star", "icon:5f0c-1", "", "🔥"]) {
      const spec = schema.nodes.callout!.spec.toDOM!(docOf(callout(icon, p("x"))).firstChild!) as unknown as [string, Record<string, string>];
      const el = { getAttribute: (name: string) => spec[1][name] ?? null, dataset: { emoji: spec[1]["data-emoji"] } };
      const rule = schema.nodes.callout!.spec.parseDOM![0]!;
      expect((rule as { getAttrs: (el: unknown) => object }).getAttrs(el)).toMatchObject({ emoji: icon });
    }
    expect(DOMSerializer.fromSchema(schema)).toBeTruthy();
  });

  it("has its icon where the page draws it: closer to the edge on a compact page", () => {
    const { el } = elementOf("🔥");
    expect(calloutIconBox(el)).toMatchObject({ left: 116, top: 216, width: 28, height: 28 });
    drawn.top = "8px";
    expect(calloutIconBox(el)).toMatchObject({ left: 116, top: 208 });
    expect(calloutIconBox(elementOf("").el)).toBeNull();
  });
});

describe("a press on the icon", () => {
  /** What the editor does with an event at a place, and the callouts whose icon was asked for. */
  function setup(icon: unknown, editable = true) {
    const { editor, el } = elementOf(icon);
    const text = el.appendChild(doc.createElement("p"));
    const picked: HTMLElement[] = [];
    const plugin = calloutIconPresses((c) => picked.push(c));
    const { handleDOMEvents } = plugin.props as unknown as { handleDOMEvents: Record<string, (view: EditorView, e: object) => boolean> };
    const own: Record<string, { hear: (e: object) => void; passive?: boolean }> = {};
    Object.assign(editor, {
      addEventListener: (type: string, hear: (e: object) => void, options?: { passive?: boolean }) => (own[type] = { hear, passive: options?.passive }),
      removeEventListener: (type: string) => delete own[type],
    });
    const view = { dom: editor, editable } as unknown as EditorView;
    const { destroy } = plugin.spec.view!(view);
    /** The end of a touch, as the browser tells it: a listener that is passive can't hold back the click that follows. */
    const lift = (x: number, y: number, over: object = {}) => {
      const e = { target: el, touches: [], changedTouches: [{ clientX: x, clientY: y }], cancelable: true, preventDefault: vi.fn(), ...over };
      if (handleDOMEvents.touchend) handleDOMEvents.touchend(view, e);
      own.touchend?.hear(e);
      return e.preventDefault.mock.calls.length > 0 && own.touchend?.passive === false;
    };
    const at = (type: string, x: number, y: number, over: object = {}) => {
      const e = { button: 0, target: el, clientX: x, clientY: y, touches: [], changedTouches: [{ clientX: x, clientY: y }], preventDefault: vi.fn(), ...over };
      return { taken: handleDOMEvents[type]!(view, e), kept: e.preventDefault.mock.calls.length > 0 };
    };
    return { at, lift, own, destroy: destroy!, picked, el, text };
  }

  it("asks for another one, with the mouse, and leaves the caret where it is", () => {
    const { at, picked, el, text } = setup("🔥");
    expect(at("mousedown", 125, 225)).toEqual({ taken: true, kept: true });
    expect(at("click", 125, 225)).toEqual({ taken: true, kept: true });
    expect(picked).toEqual([el]);
    // Elsewhere in the callout, on its text, or with another button, a press is what it was.
    for (const press of [at("mousedown", 300, 225), at("click", 125, 255), at("click", 125, 225, { target: text }), at("mousedown", 125, 225, { button: 2 })]) expect(press).toEqual({ taken: false, kept: false });
    expect(picked).toHaveLength(1);
  });

  it("asks with a tap too, which brings up no keyboard; a finger that scrolls or stays asks nothing", () => {
    vi.useFakeTimers();
    const { at, lift, own, destroy, picked } = setup("🔥");
    const touch = (x: number, y: number) => at("touchstart", x, y, { touches: [{ clientX: x, clientY: y }] });
    touch(112, 212);
    // No click comes after it, which would press an emoji of a picker that opened over the icon.
    expect(lift(113, 213)).toBe(true);
    expect(picked).toHaveLength(1);
    touch(120, 220);
    expect(lift(120, 320)).toBe(false);
    touch(120, 220);
    vi.advanceTimersByTime(900);
    expect(lift(120, 220)).toBe(false);
    expect(picked).toHaveLength(1);
    // Where the click can't be held back, it opens the picker, and not the finger too.
    touch(112, 212);
    expect(lift(112, 212, { cancelable: false })).toBe(false);
    expect(picked).toHaveLength(1);
    at("click", 112, 212);
    expect(picked).toHaveLength(2);
    destroy();
    expect(own).toEqual({});
    vi.useRealTimers();
  });

  it("asks nothing on a page that can't be edited, nor where there is no icon, nor for a synced block's editor in the page", () => {
    expect(setup("🔥", false).at("click", 125, 225).taken).toBe(false);
    expect(setup("").at("click", 125, 225).taken).toBe(false);
    const outer = setup("🔥");
    expect(outer.at("click", 125, 225, { target: elementOf("🔥").el }).taken).toBe(false);
  });
});

describe("the picker of a callout", () => {
  /** An editor with a callout, as far as the picker needs it. */
  async function open(icon: unknown) {
    const { editor: dom, el } = elementOf(icon);
    const heard = new Set<() => void>();
    let there = true;
    const view = {
      dom,
      focus: vi.fn(),
      posAtDOM: () => 4,
      nodeDOM: (pos: number) => (pos === 3 ? el : null),
      state: { doc: { nodeAt: (pos: number) => (pos === 3 && there ? { type: { name: "callout" } } : null) } },
    };
    const editor = {
      view,
      isFocused: false,
      isDestroyed: false,
      storage: { callout: { pick: null as null | ((el: HTMLElement) => void) } },
      commands: { setCalloutIcon: vi.fn() },
      on: (_: string, fn: () => void) => heard.add(fn),
      off: (_: string, fn: () => void) => heard.delete(fn),
    };
    const { createRoot } = await import("react-dom/client");
    root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
    await act(async () => root!.render(<CalloutIconMenu editor={editor as never} />));
    await act(async () => editor.storage.callout.pick!(el));
    return {
      editor,
      buttons: () => doc.body.querySelectorAll("button").map((b) => b.textContent),
      click: (label: string) => act(async () => press(doc.body.querySelectorAll("button").find((b) => b.textContent === label))),
      changed: (gone: boolean) => {
        there = !gone;
        return act(async () => heard.forEach((fn) => fn()));
      },
    };
  }

  it.each([["emoji", "🔥"], ["image", "icon:5f0c-1"], ["none", ""]])("gives it another one (%s), closes, and goes back to the text", async (label, stored) => {
    const { editor, click, buttons } = await open("💡");
    expect(panel.anchor!.getBoundingClientRect()).toMatchObject({ left: 116, top: 216 });
    await click(label);
    expect(editor.commands.setCalloutIcon.mock.calls).toEqual([[3, stored]]);
    expect(buttons()).toEqual([]);
    expect(editor.view.focus).toHaveBeenCalled();
  });

  it("opens at a callout without an icon as well, which has none to take away", async () => {
    const { buttons } = await open("");
    expect(buttons()).toEqual(["emoji", "image", "close"]);
    expect(panel.anchor!.getBoundingClientRect()).toMatchObject({ left: 100, top: 200 });
  });

  it("stays while others write in the page, and closes when they take the callout away", async () => {
    const { changed, buttons, editor, click } = await open("💡");
    await changed(false);
    expect(buttons()).not.toEqual([]);
    await changed(true);
    expect(buttons()).toEqual([]);
    expect(editor.commands.setCalloutIcon).not.toHaveBeenCalled();
    await act(async () => root!.unmount());
    root = null;
    expect(editor.storage.callout.pick).toBeNull();
    void click;
  });
});

describe("the callout around the caret", () => {
  const page = docOf(p("before"), callout("🔥", p("in it"), { type: "bulletList", content: [{ type: "listItem", content: [p("deep")] }] }), p("after"));
  /** A place in a text of the page. */
  const inText = (text: string) => {
    let at = 0;
    page.descendants((n, pos) => void (n.text === text && (at = pos + 1)));
    return page.resolve(at);
  };

  it("is found from any block in it", () => {
    const start = page.child(0).nodeSize;
    expect([calloutAround(inText("in it")), calloutAround(inText("deep")), calloutAround(inText("before")), calloutAround(inText("after"))]).toEqual([start, start, null, null]);
  });

  it("has the command for its icon in the “/” menu, and only there", () => {
    const context: CommandContext = { pageId: "p1", workspaceId: "w1", onPageCreated: () => {}, linkablePages: () => [], plugins: [], userId: null, people: () => [] };
    const found = (text: string, query: string) => slashItems(context)({ query, editor: { state: { selection: { $from: inText(text) } } } as never }).map((i) => i.title);
    for (const query of ["", "icon", t("command.calloutIcon").toLowerCase().slice(0, 20)]) {
      expect(found("in it", query)).toContain("Callout icon");
      expect(found("before", query)).not.toContain("Callout icon");
    }
  });

  it("changes by one step, and nothing else of the page", () => {
    const start = page.child(0).nodeSize;
    const { tr } = EditorState.create({ doc: page });
    const set = (Callout.config.addCommands as unknown as (this: object) => Record<string, (...args: unknown[]) => (props: object) => boolean>).call({ name: "callout" }).setCalloutIcon!;
    expect(set(0, "📌")({ tr, dispatch: () => {} })).toBe(false);
    expect(set(start, "icon:5f0c-1")({ tr, dispatch: () => {} })).toBe(true);
    expect(tr.steps).toHaveLength(1);
    const changed = tr.doc.toJSON() as { content: { attrs: object }[] };
    expect(changed.content[1]!.attrs).toMatchObject({ emoji: "icon:5f0c-1" });
    changed.content[1]!.attrs = (page.toJSON() as { content: { attrs: object }[] }).content[1]!.attrs;
    expect(changed).toEqual(page.toJSON());
  });

  it("is not taken for another one: an element that is no callout, or not of this editor", () => {
    const { editor, el } = elementOf("🔥");
    const view = { dom: editor, posAtDOM: () => 4, nodeDOM: () => el, state: { doc: { nodeAt: () => ({ type: { name: "blockquote" } }) } } } as unknown as EditorView;
    expect(calloutAt(view, el)).toBeNull();
    expect(calloutAt(view, elementOf("🔥").el)).toBeNull();
  });
});

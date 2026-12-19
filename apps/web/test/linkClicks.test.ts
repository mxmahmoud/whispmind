import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorView } from "@tiptap/pm/view";

// The viewers the attachment opener drives need a DOM: only the call is checked here.
const { openAttachmentLink } = vi.hoisted(() => ({ openAttachmentLink: vi.fn() }));
vi.mock("../src/lib/attachmentLinks", () => ({ openAttachmentLink }));

const { LinkClicks } = await import("../src/editor/linkClicks");

type Props = { handleClick?: unknown; handleDOMEvents?: { click?: (view: EditorView, event: MouseEvent) => boolean } };

const plugin = (navigate: ((path: string) => void) | null = null) => {
  const ext = LinkClicks.configure({ navigate });
  const plugins = (ext.config.addProseMirrorPlugins as () => { props: Props }[]).call({ options: { navigate }, name: "linkClicks" });
  return plugins[0]!.props;
};

/** A click on `href`, as the page's DOM would deliver it, with the parts of the DOM the handler reads. */
const click = (
  href: string,
  opts: {
    selecting?: boolean;
    editable?: boolean;
    nonEditable?: boolean;
    alt?: boolean;
    ctrl?: boolean;
    meta?: boolean;
    shift?: boolean;
    button?: number;
  } = {},
) => {
  const link = { href, textContent: " The lease ", closest: (selector: string) => (selector === '[contenteditable="false"]' ? (opts.nonEditable ? {} : null) : null) };
  const target = { closest: (selector: string) => (selector === "a[href]" ? link : null) };
  // The editor's own selection may be stale on a touch screen: the guard reads the browser's, which is current.
  const view = {
    editable: opts.editable ?? true,
    state: { selection: { empty: false } },
    root: { getSelection: () => ({ isCollapsed: !opts.selecting }) },
    dom: { contains: () => true },
  } as unknown as EditorView;
  let prevented = false;
  const event = {
    button: opts.button ?? 0,
    altKey: !!opts.alt,
    shiftKey: !!opts.shift,
    ctrlKey: !!opts.ctrl,
    metaKey: !!opts.meta,
    target,
    preventDefault: () => (prevented = true),
  } as unknown as MouseEvent;
  return { view, event, prevented: () => prevented };
};

let open: ReturnType<typeof vi.fn>;
beforeEach(() => {
  open = vi.fn();
  openAttachmentLink.mockReset();
  vi.stubGlobal("window", { open });
  vi.stubGlobal("location", { href: "https://notes.example.org/page/1", origin: "https://notes.example.org" });
});
afterEach(() => vi.unstubAllGlobals());

describe("text links in the editable editor", () => {
  // A tap on a touch screen does not reach ProseMirror's handleClick (it ignores the mouse events that follow a touch),
  // but always produces a DOM click: that is where the link must be opened.
  it("opens on the DOM click event, not on ProseMirror's handleClick", () => {
    const props = plugin();
    expect(props.handleClick).toBeUndefined();
    expect(typeof props.handleDOMEvents?.click).toBe("function");
  });

  it("opens another site in a new tab", () => {
    const c = click("https://example.org/");
    expect(plugin().handleDOMEvents!.click!(c.view, c.event)).toBe(true);
    expect(open).toHaveBeenCalledWith("https://example.org/", "_blank", "noopener,noreferrer");
    expect(c.prevented()).toBe(true);
  });

  it("navigates inside the app for a link to this site", () => {
    const navigate = vi.fn();
    const c = click("https://notes.example.org/page/2?x=1#top");
    expect(plugin(navigate).handleDOMEvents!.click!(c.view, c.event)).toBe(true);
    expect(navigate).toHaveBeenCalledWith("/page/2?x=1#top");
    expect(open).not.toHaveBeenCalled();
  });

  it("opens a new tab on Ctrl+click even for this site", () => {
    const navigate = vi.fn();
    const c = click("https://notes.example.org/page/2", { ctrl: true });
    plugin(navigate).handleDOMEvents!.click!(c.view, c.event);
    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalled();
  });

  it("opens a new tab on Cmd+click even for this site", () => {
    const navigate = vi.fn();
    const c = click("https://notes.example.org/page/2", { meta: true });
    plugin(navigate).handleDOMEvents!.click!(c.view, c.event);
    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalled();
  });

  it.each(["mailto:someone@example.org", "tel:+10000000000"])("opens %s", (href) => {
    const c = click(href);
    expect(plugin().handleDOMEvents!.click!(c.view, c.event)).toBe(true);
    expect(open).toHaveBeenCalledWith(href, "_blank", "noopener,noreferrer");
  });

  it("opens a link even when the editor's own selection is stale", () => {
    const c = click("https://example.org/");
    (c.view as unknown as { state: { selection: { empty: boolean } } }).state.selection.empty = false;
    expect(plugin().handleDOMEvents!.click!(c.view, c.event)).toBe(true);
  });

  it.each([
    ["Alt+click", { alt: true }],
    ["Shift+click", { shift: true }],
    ["a right click", { button: 2 }],
    ["a click that ends a text selection", { selecting: true }],
    ["a read-only view", { editable: false }],
    ["a block drawn by its own component", { nonEditable: true }],
  ])("leaves %s alone", (_name, opts) => {
    const c = click("https://example.org/", opts);
    expect(plugin().handleDOMEvents!.click!(c.view, c.event)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(c.prevented()).toBe(false);
  });

  it("ignores links that are not http, mailto or tel", () => {
    const c = click("javascript:alert(1)");
    expect(plugin().handleDOMEvents!.click!(c.view, c.event)).toBe(false);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("links to files of this server", () => {
  const FILE = "https://notes.example.org/api/attachments/0f8e5a2c-1b3d-4e5f-8a9b-0c1d2e3f4a5b";

  it.each([
    ["an editable page", { editable: true }],
    ["a locked page", { editable: false }],
  ])("open in the app on %s, not through the router nor in a new tab", (_name, opts) => {
    const navigate = vi.fn();
    const c = click(FILE, opts);
    expect(plugin(navigate).handleDOMEvents!.click!(c.view, c.event)).toBe(true);
    expect(openAttachmentLink).toHaveBeenCalledWith("0f8e5a2c-1b3d-4e5f-8a9b-0c1d2e3f4a5b", "The lease");
    expect(navigate).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(c.prevented()).toBe(true);
  });

  it("open in a new tab on Ctrl+click", () => {
    const navigate = vi.fn();
    const c = click(FILE, { ctrl: true });
    expect(plugin(navigate).handleDOMEvents!.click!(c.view, c.event)).toBe(true);
    expect(openAttachmentLink).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(FILE, "_blank", "noopener,noreferrer");
  });

  it("keep the server's other paths away from the page router", () => {
    const navigate = vi.fn();
    const c = click("https://notes.example.org/api/pages/2/export");
    expect(plugin(navigate).handleDOMEvents!.click!(c.view, c.event)).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith("https://notes.example.org/api/pages/2/export", "_blank", "noopener,noreferrer");
  });

  it("are left alone when they are another server's", () => {
    const c = click("https://elsewhere.example.org/api/attachments/0f8e5a2c-1b3d-4e5f-8a9b-0c1d2e3f4a5b", { editable: false });
    expect(plugin().handleDOMEvents!.click!(c.view, c.event)).toBe(false);
    expect(openAttachmentLink).not.toHaveBeenCalled();
  });
});

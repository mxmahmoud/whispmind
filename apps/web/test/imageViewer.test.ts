import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

// The viewer itself needs a DOM: only that it is asked to show the images is checked here.
const { render } = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render, unmount: vi.fn() }) }));
vi.mock("../src/components/ui", () => ({ useClosing: () => ({ closing: false, close: () => {} }) }));

const { ImageViewer } = await import("../src/editor/imageViewer");

type Props = {
  handleClick: (view: EditorView, pos: number, event: MouseEvent) => boolean;
  handleDOMEvents: { click: (view: EditorView, event: MouseEvent) => boolean };
};
const props = () => (ImageViewer.config.addProseMirrorPlugins as unknown as () => { props: Props }[]).call({ options: {}, name: "imageViewer" })[0]!.props;

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    image: { group: "block", atom: true, attrs: { src: { default: "" } } },
    text: {},
  },
});

/** An image element of the page, as far as the viewer reads it. */
class FakeImage {
  alt = "A plan";
  currentSrc = "";
  constructor(
    public src: string,
    public root: unknown,
    private inLink = false,
  ) {}
  hasAttribute(name: string) {
    return name === "data-image-img";
  }
  closest(selector: string) {
    return selector === ".ProseMirror" ? this.root : selector === "a[href]" && this.inLink ? {} : null;
  }
}

/** A page with a paragraph and two images, and a click on the second one. */
function page(opts: { editable?: boolean; touch?: boolean; alt?: boolean; inLink?: boolean } = {}) {
  const dom = { querySelectorAll: () => images };
  const images = [new FakeImage("/api/attachments/a", dom), new FakeImage("/api/attachments/b", dom, opts.inLink)];
  const doc = schema.node("doc", null, [schema.node("paragraph"), schema.node("image", { src: "a" }), schema.node("image", { src: "b" })]);
  // The second image sits at 3: after the empty paragraph (2) and the first image (1).
  const at = 3;
  const view = {
    editable: opts.editable ?? true,
    dom,
    state: EditorState.create({ doc }),
    posAtDOM: () => at,
    nodeDOM: (pos: number) => ({ contains: (el: unknown) => pos === at && el === images[1] }),
    dispatch(tr: Parameters<EditorView["dispatch"]>[0]) {
      view.state = view.state.apply(tr);
    },
  };
  let prevented = false;
  const event = { button: 0, altKey: !!opts.alt, shiftKey: false, ctrlKey: false, metaKey: false, target: images[1], preventDefault: () => (prevented = true) };
  vi.stubGlobal("window", { matchMedia: () => ({ matches: !!opts.touch }) });
  return { view: view as unknown as EditorView & typeof view, event: event as unknown as MouseEvent, at, prevented: () => prevented };
}

const shown = () => {
  const el = render.mock.calls.at(-1)?.[0] as { props: { images: { src: string; alt: string }[]; start: number } } | undefined;
  return el ? { images: el.props.images, start: el.props.start } : null;
};

beforeEach(() => {
  render.mockReset();
  vi.stubGlobal("HTMLImageElement", FakeImage);
  vi.stubGlobal("document", { createElement: () => ({ remove: vi.fn() }), body: { appendChild: vi.fn() } });
});
afterEach(() => vi.unstubAllGlobals());

describe("clicking an image of a page", () => {
  it.each([
    ["an editable page", { editable: true }],
    ["a page that can't be edited", { editable: false }],
    ["a page that can't be edited, on a touch screen", { editable: false, touch: true }],
  ])("opens the viewer on the click itself, on %s", (_name, opts) => {
    const p = page(opts);
    // ProseMirror's own click is claimed, so that the image is not selected behind the viewer, but opens nothing.
    expect(props().handleClick(p.view, 0, p.event)).toBe(true);
    expect(render).not.toHaveBeenCalled();

    expect(props().handleDOMEvents.click(p.view, p.event)).toBe(true);
    expect(p.prevented()).toBe(true);
    expect(shown()).toEqual({
      images: [
        { src: "/api/attachments/a", alt: "A plan" },
        { src: "/api/attachments/b", alt: "A plan" },
      ],
      start: 1,
    });
  });

  it("picks the image on a first tap of an editable page, and opens it on a second", () => {
    const p = page({ editable: true, touch: true });
    expect(props().handleDOMEvents.click(p.view, p.event)).toBe(true);
    expect(render).not.toHaveBeenCalled();
    const sel = p.view.state.selection;
    expect(sel instanceof NodeSelection && sel.from).toBe(p.at);
    expect((sel as NodeSelection).node.attrs.src).toBe("b");

    expect(props().handleDOMEvents.click(p.view, p.event)).toBe(true);
    expect(shown()?.start).toBe(1);
  });

  it.each([
    ["Alt+click, which selects the image", { alt: true }],
    ["an image inside a link", { inLink: true }],
  ])("leaves %s alone", (_name, opts) => {
    const p = page(opts);
    expect(props().handleClick(p.view, 0, p.event)).toBe(false);
    expect(props().handleDOMEvents.click(p.view, p.event)).toBe(false);
    expect(p.prevented()).toBe(false);
    expect(render).not.toHaveBeenCalled();
  });
});

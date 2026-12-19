import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveEditor } from "../src/lib/focus";

// The tests run without a DOM: just enough of one for what leaveEditor reads.
class FakeElement {
  blurred = false;
  constructor(
    public editable = false,
    public parentElement: FakeElement | null = null,
  ) {}
  blur() {
    this.blurred = true;
  }
  closest(selector: string): FakeElement | null {
    if (selector !== "[contenteditable='true']") return null;
    return this.editable ? this : (this.parentElement?.closest(selector) ?? null);
  }
}

function page(focused: FakeElement | null, anchor: unknown) {
  const body = new FakeElement();
  const selection = { rangeCount: anchor ? 1 : 0, anchorNode: anchor, removeAllRanges: vi.fn() };
  vi.stubGlobal("HTMLElement", FakeElement);
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("document", { activeElement: focused ?? body, body });
  vi.stubGlobal("window", { getSelection: () => selection });
  return { body, selection };
}

afterEach(() => vi.unstubAllGlobals());

describe("leaving the editor when a preview opens", () => {
  it("takes the focus out of the block being edited and drops its caret", () => {
    const editor = new FakeElement(true);
    const paragraph = new FakeElement(false, editor);
    // A caret sits in a text node: its parent is the paragraph.
    const { selection } = page(editor, { parentElement: paragraph });
    leaveEditor();
    expect(editor.blurred).toBe(true);
    expect(selection.removeAllRanges).toHaveBeenCalled();
  });

  it("keeps a selection made outside the editor, and leaves the page itself alone", () => {
    const outside = new FakeElement(false);
    const { body, selection } = page(null, outside);
    leaveEditor();
    expect(body.blurred).toBe(false);
    expect(selection.removeAllRanges).not.toHaveBeenCalled();
  });

  it("does nothing without a selection", () => {
    const button = new FakeElement();
    const { selection } = page(button, null);
    leaveEditor();
    expect(button.blurred).toBe(true);
    expect(selection.removeAllRanges).not.toHaveBeenCalled();
  });
});

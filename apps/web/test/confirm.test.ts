import { afterEach, describe, expect, it, vi } from "vitest";
import { forInputMethod, placeDialog, settled } from "../src/lib/confirm";
import { focusToRestore } from "../src/lib/focus";

// The app's interface reads the page (branding) as it loads: not needed for the rule tested here.
vi.mock("../src/components/ui", () => ({ Button: () => null, useClosing: () => ({ closing: false, close: () => {} }) }));

describe("confirmation dialog", () => {
  // The second click of a double click on what asked lands on the dialog that just opened, often on its confirm button.
  it("takes no press right after it opened as an answer", () => {
    expect(settled(1000, 1000)).toBe(false);
    expect(settled(1000, 1250)).toBe(false);
    expect(settled(1000, 1399)).toBe(false);
  });

  it("answers a press once it has been on screen a moment", () => {
    expect(settled(1000, 1400)).toBe(true);
    expect(settled(1000, 5000)).toBe(true);
  });
});

describe("dialogs asked for together", () => {
  const alert = (message: string, answered = false) => ({ question: false, message, answered });
  const question = (message: string, answered = false) => ({ question: true, message, answered });

  it("open at once when none is there", () => {
    expect(placeDialog([], alert("Network error"))).toBe("queue");
    expect(placeDialog([], question("Delete the column?"))).toBe("queue");
  });

  it("show alerts one after the other, a message on screen or waiting only once", () => {
    expect(placeDialog([alert("Network error")], alert("Not allowed"))).toBe("queue");
    // Several changes failing for the same reason.
    expect(placeDialog([alert("Network error")], alert("Network error"))).toBe(0);
    expect(placeDialog([alert("Network error"), alert("Not allowed")], alert("Not allowed"))).toBe(1);
    expect(placeDialog([question("Delete the column?"), alert("Network error")], alert("Network error"))).toBe(1);
  });

  it("show a message again once it has been closed", () => {
    expect(placeDialog([alert("Network error", true)], alert("Network error"))).toBe("queue");
  });

  it("keep an alert asked for during a question until the question is answered", () => {
    expect(placeDialog([question("Delete the column?")], alert("Network error"))).toBe("queue");
    // A question with the same text is no alert to join.
    expect(placeDialog([question("Network error")], alert("Network error"))).toBe("queue");
  });

  it("let a question asked during an alert wait for it, to be answered by the user", () => {
    expect(placeDialog([alert("Network error")], question("Delete the column?"))).toBe("queue");
    expect(placeDialog([alert("Network error"), alert("Not allowed")], question("Delete the column?"))).toBe("queue");
  });

  it("answer no at once to a question asked while another one waits for its answer", () => {
    // A shortcut pressed again, a second click on what asked.
    expect(placeDialog([question("Delete the column?")], question("Delete the column?"))).toBe("refuse");
    expect(placeDialog([alert("Network error"), question("Delete the column?")], question("Link address"))).toBe("refuse");
    // Answered, it is going away: a question asked next (after its answer) opens.
    expect(placeDialog([question("Delete the column?", true)], question("Delete the view?"))).toBe("queue");
  });
});

describe("keys typed in a dialog", () => {
  it("leaves the Enter or Escape that ends a word typed with an input method to it", () => {
    expect(forInputMethod({ isComposing: true, keyCode: 13 })).toBe(true);
    // WebKit (Safari, the macOS app): the composition has ended by the time that key's keydown comes.
    expect(forInputMethod({ isComposing: false, keyCode: 229 })).toBe(true);
  });

  it("takes Enter and Escape typed outside of a composition", () => {
    expect(forInputMethod({ isComposing: false, keyCode: 13 })).toBe(false);
    expect(forInputMethod({ isComposing: false, keyCode: 27 })).toBe(false);
  });
});

describe("the focus given back once a dialog is answered", () => {
  // The page's elements, as far as giving the focus back looks at them.
  class FakeElement {
    isConnected = true;
    isContentEditable = true;
    focus = vi.fn();
    editor?: { isDestroyed: boolean; view: { focus: () => void } };
    contains = (node: unknown) => node === this;
  }
  const pageWith = (focused: FakeElement) => {
    const noted = { commonAncestorContainer: focused };
    const selection = { rangeCount: 1, getRangeAt: () => ({ cloneRange: () => noted }), removeAllRanges: vi.fn(), addRange: vi.fn() };
    vi.stubGlobal("HTMLElement", FakeElement);
    vi.stubGlobal("document", { activeElement: focused, getSelection: () => selection });
    return { noted, selection };
  };
  afterEach(() => vi.unstubAllGlobals());

  it("lets the page's editor show its own selection again, kept up to date while the dialog was open", () => {
    const editor = new FakeElement();
    const view = { focus: vi.fn() };
    editor.editor = { isDestroyed: false, view };
    const { selection } = pageWith(editor);
    const giveBack = focusToRestore();
    giveBack();
    expect(view.focus).toHaveBeenCalledOnce();
    expect(editor.focus).not.toHaveBeenCalled();
    // Not the browser's selection noted as the dialog opened: by now it may point elsewhere (a file put in meanwhile).
    expect(selection.addRange).not.toHaveBeenCalled();
  });

  it("puts the caret back where it was in another editable area", () => {
    const area = new FakeElement();
    const { noted, selection } = pageWith(area);
    const giveBack = focusToRestore();
    giveBack();
    expect(area.focus).toHaveBeenCalledOnce();
    expect(selection.addRange).toHaveBeenCalledWith(noted);
  });

  it("leaves the focus alone when what had it is gone", () => {
    const area = new FakeElement();
    const { selection } = pageWith(area);
    const giveBack = focusToRestore();
    area.isConnected = false;
    giveBack();
    expect(area.focus).not.toHaveBeenCalled();
    expect(selection.addRange).not.toHaveBeenCalled();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import type { MouseEvent } from "react";
import { keepEditorUnfocused } from "../src/lib/mobile";

/**
 * A press inside a block, with the parts of the DOM the handler reads: `field` is the text field found above the
 * target, if any (inside the block or in the editor around it), and `inBlock` whether the target is in the block's
 * part of the document (not in a menu it opened elsewhere).
 */
function press(opts: { coarse: boolean; field?: "inside" | "outside" | null; inBlock?: boolean }) {
  const queries: string[] = [];
  vi.stubGlobal("window", {
    matchMedia: (query: string) => {
      queries.push(query);
      return { matches: opts.coarse };
    },
  });
  const field = {};
  const selectors: string[] = [];
  const target = {
    closest: (selector: string) => {
      selectors.push(selector);
      return opts.field ? field : null;
    },
  };
  const preventDefault = vi.fn();
  const event = {
    target,
    currentTarget: { contains: (el: unknown) => (el === target ? opts.inBlock !== false : opts.field === "inside" && el === field) },
    preventDefault,
  } as unknown as MouseEvent;
  keepEditorUnfocused(event);
  expect(queries).toEqual(["(pointer: coarse)"]);
  return { preventDefault, selectors };
}

describe("keepEditorUnfocused", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the editor around a block from taking the focus when a card, a button or a link is tapped on a touch screen", () => {
    expect(press({ coarse: true, field: null }).preventDefault).toHaveBeenCalledOnce();
  });

  it("leaves a text field of the block alone", () => {
    expect(press({ coarse: true, field: "inside" }).preventDefault).not.toHaveBeenCalled();
  });

  it("looks only for fields that take typing, not for buttons, links or checkboxes", () => {
    const [selector] = press({ coarse: true, field: null }).selectors;
    expect(selector).toContain("textarea");
    expect(selector).toContain("[contenteditable='true']");
    expect(selector).not.toMatch(/(^|,\s*)(button|a\[href\])/);
    expect(selector).toContain("input:not([type='checkbox'], [type='radio'], [type='button'], [type='submit'], [type='reset'])");
  });

  it("is not stopped by the editor around the block, which is a contenteditable too", () => {
    expect(press({ coarse: true, field: "outside" }).preventDefault).toHaveBeenCalledOnce();
  });

  it("leaves a press in a menu the block opened elsewhere in the document alone", () => {
    expect(press({ coarse: true, field: null, inBlock: false }).preventDefault).not.toHaveBeenCalled();
    expect(press({ coarse: true, field: "inside", inBlock: false }).preventDefault).not.toHaveBeenCalled();
  });

  it("does nothing with a mouse", () => {
    expect(press({ coarse: false, field: null }).preventDefault).not.toHaveBeenCalled();
  });
});

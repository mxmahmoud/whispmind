import { afterEach, describe, expect, it, vi } from "vitest";
import type { MouseEvent } from "react";
import { keepEditorUnfocused } from "../src/lib/mobile";

/** A press inside a block, with the parts of the DOM the handler reads: the control found above the target, if any. */
function press(opts: { coarse: boolean; control?: "inside" | "outside" | null }) {
  const queries: string[] = [];
  vi.stubGlobal("window", {
    matchMedia: (query: string) => {
      queries.push(query);
      return { matches: opts.coarse };
    },
  });
  const control = {};
  const preventDefault = vi.fn();
  const event = {
    target: { closest: () => (opts.control ? control : null) },
    currentTarget: { contains: (el: unknown) => opts.control === "inside" && el === control },
    preventDefault,
  } as unknown as MouseEvent;
  keepEditorUnfocused(event);
  expect(queries).toEqual(["(pointer: coarse)"]);
  return preventDefault;
}

describe("keepEditorUnfocused", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the editor around a block from taking the focus when a card is tapped on a touch screen", () => {
    expect(press({ coarse: true, control: null })).toHaveBeenCalledOnce();
  });

  it("leaves a field, a button or a link of the block alone", () => {
    expect(press({ coarse: true, control: "inside" })).not.toHaveBeenCalled();
  });

  it("is not stopped by the editor around the block, which is a contenteditable too", () => {
    expect(press({ coarse: true, control: "outside" })).toHaveBeenCalledOnce();
  });

  it("does nothing with a mouse", () => {
    expect(press({ coarse: false, control: null })).not.toHaveBeenCalled();
  });
});

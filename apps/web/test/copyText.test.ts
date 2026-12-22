import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "../src/lib/browser";
import { api, ApiError } from "../src/lib/api";

afterEach(() => vi.unstubAllGlobals());

/** A page at a plain http address: no navigator.clipboard, and a control that has the focus. */
function plainHttp(copies: boolean, editable = false) {
  class Element {
    isContentEditable = false;
    style = {};
    value = "";
    focus = vi.fn();
    select = vi.fn();
    remove = vi.fn();
    setAttribute() {}
  }
  const pressed = new Element();
  pressed.isContentEditable = editable;
  const area = new Element();
  vi.stubGlobal("HTMLElement", Element);
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", { activeElement: pressed, createElement: () => area, body: { appendChild: () => {} }, execCommand: () => copies });
  return { pressed, area };
}

describe("copying a text without navigator.clipboard", () => {
  it("copies it from a text field, then gives the focus back to the control pressed", async () => {
    const { pressed, area } = plainHttp(true);
    expect(await copyText("Bonjour")).toBe(true);
    expect(area.value).toBe("Bonjour");
    expect(area.remove).toHaveBeenCalled();
    expect(pressed.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("says when the browser refuses, and leaves an editor's focus alone", async () => {
    const { pressed } = plainHttp(false, true);
    expect(await copyText("Bonjour")).toBe(false);
    expect(pressed.focus).not.toHaveBeenCalled();
  });
});

describe("an error of the server", () => {
  it("keeps what it says beyond its message, such as the time to wait", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: "too_fast", message: "Too many requests.", details: { kind: "too_fast", retryAfter: 20 } }, { status: 429 }));
    const error = await api("/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: "too_fast", message: "Too many requests.", details: { retryAfter: 20 } });
  });
});

import type { Editor } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCaret } from "../src/editor/caretAboveBar";

// The formatting bar of a touch screen comes with a tap, at the bottom of the window or above the keyboard: the line that was
// tapped then moves above it, once.

const schema = new Schema({ nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} } });
const doc = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Buy bread")])]);
const at = (from: number, to = from) => EditorState.create({ doc, selection: TextSelection.create(doc, from, to) });

let win: EventTarget & { visualViewport: EventTarget };
/** Where the caret and the bar are on the screen. */
let caret: { top: number; bottom: number };
let place: { top: number; bottom: number };
const scroll = vi.fn();
let editor: { state: EditorState; isFocused: boolean; isDestroyed: boolean };
let stop: () => void;

const tap = () => (stop = clearCaret(editor as unknown as Editor, { getBoundingClientRect: () => place as DOMRect }));
const keyboard = () => win.visualViewport.dispatchEvent(new Event("resize"));

beforeEach(() => {
  vi.useFakeTimers();
  win = Object.assign(new EventTarget(), { visualViewport: new EventTarget() });
  vi.stubGlobal("window", win);
  caret = { top: 810, bottom: 830 };
  place = { top: 795, bottom: 844 };
  scroll.mockClear();
  editor = Object.assign({ state: at(3), isFocused: true, isDestroyed: false }, { view: { coordsAtPos: () => caret }, commands: { scrollIntoView: scroll } });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a line tapped where the formatting bar then comes", () => {
  it("moves above the bar once, and not at the taps that follow", () => {
    tap();
    vi.advanceTimersByTime(100);
    expect(scroll).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(scroll).toHaveBeenCalledTimes(1);
    keyboard();
    vi.runAllTimers();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("moves above it also when the keyboard takes the bar there later", () => {
    caret = { top: 500, bottom: 520 };
    tap();
    vi.runAllTimers();
    expect(scroll).not.toHaveBeenCalled();
    place = { top: 490, bottom: 540 };
    // The window gets smaller step by step.
    keyboard();
    vi.advanceTimersByTime(200);
    keyboard();
    vi.advanceTimersByTime(200);
    expect(scroll).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("stays where it is once the person scrolls, and when the bar has gone", () => {
    for (const type of ["touchmove", "wheel"]) {
      tap();
      win.dispatchEvent(new Event(type));
      keyboard();
      vi.runAllTimers();
    }
    tap();
    stop();
    vi.runAllTimers();
    tap();
    editor.isFocused = false;
    vi.runAllTimers();
    expect(scroll).not.toHaveBeenCalled();
  });

  it("is left alone where the bar covers no caret: further up or down, or with some text selected", () => {
    for (const elsewhere of [{ top: 770, bottom: 790 }, { top: -400, bottom: -380 }, { top: 2000, bottom: 2020 }]) {
      caret = elsewhere;
      tap();
      vi.runAllTimers();
      stop();
    }
    caret = { top: 810, bottom: 830 };
    editor.state = at(2, 5);
    tap();
    vi.runAllTimers();
    expect(scroll).not.toHaveBeenCalled();
  });
});

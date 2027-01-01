import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changedShortcuts, DEFAULT_SHORTCUTS, isReservedShortcut, parseShortcut, resolveShortcuts, sameShortcut, setLocaleResolver, shortcutsSchema } from "@whispmind/shared";
import { fromPress, hotkeyText, isPressed, keysText, printKeys, setHotkeys, useHotkey, type Press } from "../src/lib/hotkeys";
import { FakeDocument } from "./fakeDom";

// The keyboard shortcuts that a person can change: how they are written, which key presses they are on which keyboard, and what can't be one.

const on = (platform: string) => vi.stubGlobal("navigator", { platform, userAgent: "" });
beforeEach(() => on("Win32"));
afterEach(() => {
  setHotkeys({});
  setLocaleResolver(() => "en");
  vi.unstubAllGlobals();
});
const ctrl = { ctrlKey: true };
/** AltGr, as browsers report it that say Ctrl and Alt besides, and as the others do. */
const altGr = { ctrlKey: true, altKey: true, altGraph: true };

describe("a shortcut as it is written", () => {
  it("has modifiers and a key, of which Shift alone is not enough", () => {
    for (const text of ["Mod+K", "Mod+\\", "Ctrl+Alt+J", "Mod+Shift+1", "Alt+Q", "F2", "Shift+F19", "Mod++", "Mod+Ü", "Mod+ك"]) expect(parseShortcut(text), text).not.toBeNull();
    for (const text of ["", "K", "Shift+K", "Mod+k", "Mod", "Mod+", "Mod+Mod+K", "Mod+Ctrl+K", "Meta+K", "Hyper+K", "Mod+Enter", "Mod+F20", "Mod+KK", "Mod+ ", "Mod+\u202e", "K+Mod", "Mod+K "]) expect(parseShortcut(text), text).toBeNull();
  });

  it("keeps no Shift and no Alt beside Ctrl for a sign, as keyboards differ in how it is typed", () => {
    expect(sameShortcut("Mod+Shift+?", "Mod+?")).toBe(true);
    expect(sameShortcut("Mod+Alt+@", "Mod+@")).toBe(true);
    expect(parseShortcut("Alt+,")).toMatchObject({ alt: true, key: "," });
  });

  it("is refused by the server when it can't be one, and stored only where it isn't the usual one", () => {
    const takes = (value: unknown) => shortcutsSchema.safeParse(value).success;
    expect(takes({ search: "Mod+P", capture: "" })).toBe(true);
    for (const bad of [{ search: "x" }, { search: 1 }, { other: "Mod+P" }, { search: `Mod+${"K".repeat(50)}` }, []]) expect(takes(bad), JSON.stringify(bad)).toBe(false);
    expect(changedShortcuts({ search: "Mod+K", sidebar: "Mod+B", journal: "Mod+Alt+J", capture: "" })).toEqual({ sidebar: "Mod+B", capture: "" });
  });

  it("is the usual one for what can't be read or given, and none for the later of two alike", () => {
    expect(resolveShortcuts(undefined)).toEqual(DEFAULT_SHORTCUTS);
    expect(resolveShortcuts({ search: "nonsense", sidebar: "Mod+C", journal: 7, more: "Mod+P" })).toEqual(DEFAULT_SHORTCUTS);
    expect(resolveShortcuts({ search: "Mod+P", capture: "Mod+P" })).toMatchObject({ search: "Mod+P", capture: "" });
    // One and the same on a keyboard with Ctrl.
    expect(resolveShortcuts({ capture: "Mod+Alt+J" })).toMatchObject({ journal: "Ctrl+Alt+J", capture: "" });
    expect(resolveShortcuts({ search: "" })).toMatchObject({ search: "", sidebar: "Mod+\\" });
  });

  it("is not one that the editor or the browser uses", () => {
    for (const text of ["Mod+B", "Mod+F", "Mod+Z", "Mod+Shift+Z", "Mod+Shift+8", "Mod+Alt+4", "Mod+Alt+C", "Mod+T", "Mod+W", "Ctrl+B", "Mod+0", "Mod++", "Mod+-"]) expect(isReservedShortcut(text), text).toBe(true);
    for (const text of [...Object.values(DEFAULT_SHORTCUTS), "Mod+P", "Mod+Shift+K", "Alt+B", "F2"]) expect(isReservedShortcut(text), text).toBe(false);
  });
});

describe("a key press", () => {
  const is = (text: string, e: Press) => isPressed(text, e);

  it("is the shortcut with exactly its modifiers", () => {
    expect(is("Mod+K", { key: "k", code: "KeyK", ...ctrl })).toBe(true);
    expect(is("Mod+K", { key: "K", code: "KeyK", ...ctrl })).toBe(true);
    for (const more of [{ shiftKey: true }, { altKey: true }, { metaKey: true }, { ctrlKey: false }]) expect(is("Mod+K", { key: "k", code: "KeyK", ...ctrl, ...more }), JSON.stringify(more)).toBe(false);
    expect(is("Ctrl+Alt+J", { key: "j", code: "KeyJ", ctrlKey: true, altKey: true })).toBe(true);
    expect(is("F2", { key: "F2", code: "F2" })).toBe(true);
    expect(is("F2", { key: "F2", code: "F2", ...ctrl })).toBe(false);
    expect(is("", { key: "k", ...ctrl })).toBe(false);
  });

  it("is a letter by its place where the keyboard types others, and by what it types where it has Latin ones", () => {
    expect(is("Mod+K", { key: "ن", code: "KeyK", ...ctrl })).toBe(true);
    expect(is("Mod+K", { key: "л", code: "KeyK", ...ctrl })).toBe(true);
    // On a German keyboard Z stands where others have Y.
    expect(is("Mod+Shift+Y", { key: "Y", code: "KeyZ", ...ctrl, shiftKey: true })).toBe(true);
    expect(is("Mod+Shift+Y", { key: "Z", code: "KeyY", ...ctrl, shiftKey: true })).toBe(false);
  });

  it("is none when AltGr types a letter or a sign on a letter's key", () => {
    for (const held of [altGr, { altGraph: true }]) {
      expect(is("Mod+Alt+E", { key: "€", code: "KeyE", ...held })).toBe(false);
      expect(is("Mod+Alt+Q", { key: "@", code: "KeyQ", ...held })).toBe(false);
      expect(is("Mod+Alt+N", { key: "ń", code: "KeyN", ...held })).toBe(false);
    }
    expect(is("Mod+Alt+N", { key: "n", code: "KeyN", ...ctrl, altKey: true })).toBe(true);
  });

  it("is a sign however it is typed beside Ctrl, and not without it", () => {
    expect(is("Mod+\\", { key: "\\", code: "Backslash", ...ctrl })).toBe(true);
    expect(is("Mod+\\", { key: "\\", code: "Minus", ...ctrl, altGraph: true })).toBe(true);
    // AltGr alone types it, also where it comes as Ctrl and Alt.
    for (const held of [altGr, { altGraph: true }]) expect(is("Mod+\\", { key: "\\", code: "Minus", ...held })).toBe(false);
    expect(is("Mod+/", { key: "/", code: "Digit7", ...ctrl, shiftKey: true })).toBe(true);
  });

  it("has ⌘ for Ctrl on a Mac, where Option writes other letters and one browser calls it AltGr", () => {
    on("MacIntel");
    expect(is("Mod+K", { key: "k", code: "KeyK", metaKey: true })).toBe(true);
    expect(is("Mod+K", { key: "k", code: "KeyK", ...ctrl })).toBe(false);
    expect(is("Mod+Alt+N", { key: "Dead", code: "KeyN", metaKey: true, altKey: true, altGraph: true })).toBe(true);
    expect(is("Ctrl+Alt+J", { key: "∆", code: "KeyJ", ctrlKey: true, altKey: true })).toBe(true);
    expect(fromPress({ key: "∆", code: "KeyJ", ctrlKey: true, altKey: true })).toBe("Ctrl+Alt+J");
  });

  it("is none on a Mac with Option alone, which types a sign there: the shortcut is one on other keyboards only", () => {
    const at = { key: "@", code: "KeyL", altKey: true };
    expect(is("Alt+L", { key: "l", code: "KeyL", altKey: true })).toBe(true);
    on("MacIntel");
    expect([is("Alt+L", at), is("Alt+@", at), fromPress(at), keysText("Alt+L")]).toEqual([false, false, null, ""]);
    expect(is("Alt+F2", { key: "F2", code: "F2", altKey: true })).toBe(true);
  });

  it("is written down as the shortcut it would be", () => {
    expect(fromPress({ key: "p", code: "KeyP", ...ctrl })).toBe("Mod+P");
    expect(fromPress({ key: "م", code: "KeyL", ...ctrl, shiftKey: true })).toBe("Mod+Shift+L");
    expect(fromPress({ key: "\\", code: "Minus", ...ctrl, altGraph: true })).toBe("Mod+\\");
    expect(fromPress({ key: "/", code: "Digit7", ...ctrl, shiftKey: true })).toBe("Mod+Shift+7");
    expect(fromPress({ key: "F8", code: "F8" })).toBe("F8");
    for (const e of [{ key: "p", code: "KeyP" }, { key: "P", code: "KeyP", shiftKey: true }, { key: "€", code: "KeyE", ...altGr }, { key: "\\", code: "Minus", ...altGr }, { key: "Enter", code: "Enter", ...ctrl }, { key: "l", code: "KeyL", metaKey: true }, { key: " ", code: "Space", ...ctrl }]) expect(fromPress(e), JSON.stringify(e)).toBeNull();
  });
});

describe("the shortcuts of the person signed in", () => {
  it("are named as the keys are on their keyboard", () => {
    expect([hotkeyText("search"), hotkeyText("sidebar", "+"), hotkeyText("journal"), hotkeyText("capture")]).toEqual(["Ctrl K", "Ctrl+\\", "Ctrl Alt J", "Ctrl Alt N"]);
    setLocaleResolver(() => "de");
    expect(keysText("Mod+Shift+P")).toBe("Strg Umschalt P");
    on("MacIntel");
    expect([hotkeyText("search"), hotkeyText("journal"), hotkeyText("capture")]).toEqual(["⌘K", "⌃⌥J", "⌘⌥N"]);
  });

  it("leave no sign of one that was removed, nor of printing once its keys are given away", () => {
    expect(printKeys("+")).toBe("Ctrl+P");
    setHotkeys({ search: "Mod+P", sidebar: "" });
    expect([hotkeyText("search"), hotkeyText("sidebar"), printKeys()]).toEqual(["Ctrl P", "", ""]);
  });

  it("run wherever the focus is, once for a press, and not while a word is being composed", async () => {
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("HTMLElement", class {});
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    const root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element) as { render: (node: ReactNode) => void; unmount: () => void };
    const ran: string[] = [];
    function App({ notes }: { notes: boolean }) {
      useHotkey("search", () => void ran.push("search"));
      useHotkey("journal", notes ? () => void ran.push("journal") : null);
      return null;
    }
    const press = (e: object) => {
      const event = Object.assign(new Event("keydown", { cancelable: true }), { isComposing: false, keyCode: 0, ...e });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await act(async () => root.render(<App notes={false} />));
    expect(press({ key: "k", code: "KeyK", ...ctrl })).toBe(true);
    // Held down: nothing more, and the browser doesn't get it either.
    expect(press({ key: "k", code: "KeyK", ...ctrl, repeat: true })).toBe(true);
    expect(press({ key: "k", code: "KeyK", ...ctrl, isComposing: true })).toBe(false);
    // Off, it is the browser's.
    expect(press({ key: "j", code: "KeyJ", ctrlKey: true, altKey: true })).toBe(false);
    expect(ran).toEqual(["search"]);
    await act(async () => root.render(<App notes />));
    press({ key: "j", code: "KeyJ", ctrlKey: true, altKey: true });
    setHotkeys({ search: "Mod+P" });
    expect(press({ key: "k", code: "KeyK", ...ctrl })).toBe(false);
    press({ key: "p", code: "KeyP", ...ctrl });
    expect(ran).toEqual(["search", "journal", "search"]);
    await act(async () => root.unmount());
  });
});

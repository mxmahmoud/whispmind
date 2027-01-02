import { useEffect, useRef } from "react";
import { parseShortcut, resolveShortcuts, sameShortcut, SHORTCUT_IDS, writeShortcut, type Shortcut, type ShortcutId } from "@whispmind/shared";
import { forInputMethod } from "./focus";
import { controlKey, isMac, shiftKey } from "./keys";

// The keyboard shortcuts of the whole app, as the person signed in has them (shared/shortcuts.ts).

let current = resolveShortcuts({});
/** Called with what the account has, as its language is set (session.tsx). */
export const setHotkeys = (stored: unknown): void => void (current = resolveShortcuts(stored));

/** What of a key press decides. */
export interface Press {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  altGraph?: boolean;
  getModifierState?: (key: "AltGraph") => boolean;
}

/** AltGr, which types a sign. Some browsers report it as Ctrl and Alt besides; on a Mac, one says it of the Option key. */
const byAltGr = (e: Press) => !isMac() && !!(e.altGraph ?? e.getModifierState?.("AltGraph"));
/** The letter, digit or F key of a press: by what it types, else by its place, as on an Arabic keyboard, or with Option on a Mac. */
const placed = ({ key, code = "" }: Press) => (/^(?:[a-z0-9]|F\d+)$/i.test(key) ? key.toUpperCase() : (/^(?:Key|Digit)([A-Z0-9])$/.exec(code)?.[1] ?? null));
const signOf = ({ key }: Press) => (key.toUpperCase().length === 1 ? key.toUpperCase() : key);

/** A shortcut as this keyboard has it. On a Mac, Option with a key types a sign (@ on a German one): by itself it makes none. */
function onKeyboard(text: string): Shortcut | null {
  const s = parseShortcut(text);
  return s && isMac() && s.alt && !s.mod && !s.ctrl && !/^F\d/.test(s.key) ? null : s;
}

/** Whether a key press is this shortcut. */
export function isPressed(shortcut: string, e: Press): boolean {
  const s = onKeyboard(shortcut);
  if (!s) return false;
  const mac = isMac();
  if (!!e.ctrlKey !== (s.ctrl || (s.mod && !mac)) || !!e.metaKey !== (s.mod && mac)) return false;
  // Alt and Shift may be held besides: they are part of typing it. AltGr that comes as Ctrl and Alt only types it.
  if (s.sign) return signOf(e) === s.key && (!s.alt || !!e.altKey) && !(byAltGr(e) && e.altKey);
  return placed(e) === s.key && !byAltGr(e) && !!e.altKey === s.alt && !!e.shiftKey === s.shift;
}

/** The shortcut that a key press would be; null when it can't be one. */
export function fromPress(e: Press): string | null {
  const mac = isMac();
  const key = placed(e);
  if ((!mac && e.metaKey) || (byAltGr(e) && (key || e.altKey))) return null;
  const text = writeShortcut({ mod: !!(mac ? e.metaKey : e.ctrlKey), ctrl: mac && !!e.ctrlKey, alt: !!e.altKey, shift: !!e.shiftKey, key: key ?? signOf(e) });
  const s = onKeyboard(text);
  return s && writeShortcut(s);
}

/** Whether the app takes a key press for one of its shortcuts. */
export const isHotkey = (e: Press): boolean => SHORTCUT_IDS.some((id) => isPressed(current[id], e));

/** How a shortcut is written for a person: "Strg Alt N", "⌘⌥N". Empty for none. */
export function keysText(shortcut: string, between = " "): string {
  const s = onKeyboard(shortcut);
  if (!s) return "";
  const mac = isMac();
  const names = mac ? ["⌘", "⌃", "⌥", "⇧"] : [controlKey(), controlKey(), "Alt", shiftKey()];
  return [...names.filter((_, i) => [s.mod, s.ctrl, s.alt, s.shift][i]), s.key].join(mac ? "" : between);
}
export const hotkeyText = (id: ShortcutId, between?: string): string => keysText(current[id], between);

/** The browser's own keys for printing, unless the person has given them to the app. */
export const printKeys = (between?: string): string => (SHORTCUT_IDS.some((id) => sameShortcut(current[id], "Mod+P")) ? "" : keysText("Mod+P", between));

/** Runs when the shortcut is pressed, wherever the focus is. Null: it isn't the app's now, and is left to the browser. */
export function useHotkey(id: ShortcutId, run: (() => void) | null): void {
  const latest = useRef(run);
  latest.current = run;
  const on = !!run;
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (forInputMethod(e) || !isPressed(current[id], e)) return;
      e.preventDefault();
      // Held down, it is still the one press.
      if (!e.repeat) latest.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, on]);
}

import { z } from "zod";

/** The keyboard shortcuts of the whole app, which each person can change. Those of the editor stay as they are. */
export const SHORTCUT_IDS = ["search", "sidebar", "journal", "capture"] as const;
export type ShortcutId = (typeof SHORTCUT_IDS)[number];
/** Those a person changed; "" for one that was removed. */
export type Shortcuts = Partial<Record<ShortcutId, string>>;

/** As they are written and stored: "Mod" is Ctrl, and ⌘ on a Mac. */
export const DEFAULT_SHORTCUTS: Record<ShortcutId, string> = {
  search: "Mod+K",
  sidebar: "Mod+\\",
  // Control on a Mac too, as ⌘⌥J opens the browser's console there.
  journal: "Ctrl+Alt+J",
  capture: "Mod+Alt+N",
};

export interface Shortcut {
  mod: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  /** A letter from A to Z, a digit or F1 to F19, which a keyboard has in one place; else the sign that is typed. */
  key: string;
  sign: boolean;
}

const MODIFIERS = ["Mod", "Ctrl", "Alt", "Shift"] as const;
const PLACED = /^(?:[A-Z0-9]|F(?:[1-9]|1[0-9]))$/;
const SIGN = /^(?![a-z])[\p{L}\p{P}\p{S}]$/u;

/**
 * Reads a shortcut; null for what can't be one. It needs more than Shift, or is an F key, so as not to be in the way of typing. Of a sign,
 * Shift and AltGr are part of typing it, and which of them depends on the keyboard: beside Ctrl they aren't kept.
 */
export function parseShortcut(text: string): Shortcut | null {
  // The key may be the sign + itself: what parts it from the names before it is the last + that isn't at the end.
  const at = text.lastIndexOf("+", text.length - 2) + 1;
  const key = text.slice(at);
  const held = at ? text.slice(0, at - 1).split("+") : [];
  if (new Set(held).size !== held.length || !held.every((name) => (MODIFIERS as readonly string[]).includes(name))) return null;
  const [mod, ctrl, alt, shift] = MODIFIERS.map((name) => held.includes(name)) as [boolean, boolean, boolean, boolean];
  const sign = !PLACED.test(key);
  if ((sign && !SIGN.test(key)) || (mod && ctrl) || !(mod || ctrl || alt || /^F\d/.test(key))) return null;
  return sign ? { mod, ctrl, alt: alt && !mod && !ctrl, shift: false, key, sign } : { mod, ctrl, alt, shift, key, sign };
}

export const writeShortcut = ({ mod, ctrl, alt, shift, key }: Omit<Shortcut, "sign">): string =>
  [...MODIFIERS.filter((_, i) => [mod, ctrl, alt, shift][i]), key].join("+");

/** The same for two that are one on some keyboard: "Mod" and "Ctrl" are, but for a Mac, and an account is used on both. */
const alike = (text: string): string => {
  const s = parseShortcut(text);
  return s ? writeShortcut({ ...s, mod: s.mod || s.ctrl, ctrl: false }) : text;
};
export const sameShortcut = (a: string, b: string): boolean => alike(a) === alike(b);

/** What the editor and text fields use (the first three), what browsers keep for themselves, and what makes a page larger. */
const RESERVED = new Set([
  ...[..."ABCDEFIUVXYZ"].map((key) => `Mod+${key}`),
  ...[..."ZHSBV789"].map((key) => `Mod+Shift+${key}`),
  ...[..."01234C"].map((key) => `Mod+Alt+${key}`),
  ...[..."NTWQ0+-="].map((key) => `Mod+${key}`),
  ...[..."NTW"].map((key) => `Mod+Shift+${key}`),
]);
export const isReservedShortcut = (text: string): boolean => RESERVED.has(alike(text));

const shortcutSchema = z
  .string()
  .max(40)
  .refine((text) => text === "" || parseShortcut(text) !== null);
export const shortcutsSchema = z.object(Object.fromEntries(SHORTCUT_IDS.map((id) => [id, shortcutSchema.optional()])) as Record<ShortcutId, z.ZodOptional<typeof shortcutSchema>>).strict();

/** What is stored of a person's shortcuts: only what isn't the usual one, which may be another some day. */
export const changedShortcuts = (all: Shortcuts): Shortcuts =>
  Object.fromEntries(SHORTCUT_IDS.flatMap((id) => (all[id] === undefined || sameShortcut(all[id], DEFAULT_SHORTCUTS[id]) ? [] : [[id, all[id]]])));

/** The shortcut of each, by what is stored: the usual one for what can't be read or given. Of two alike, the later one has none. */
export function resolveShortcuts(stored: unknown): Record<ShortcutId, string> {
  const given = (stored && typeof stored === "object" ? stored : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_SHORTCUTS };
  const taken = new Set<string>();
  for (const id of SHORTCUT_IDS) {
    const text = given[id];
    const own = typeof text === "string" && !isReservedShortcut(text) ? parseShortcut(text) : null;
    if (own || text === "") out[id] = own ? writeShortcut(own) : "";
    if (taken.has(alike(out[id]))) out[id] = "";
    if (out[id]) taken.add(alike(out[id]));
  }
  return out;
}

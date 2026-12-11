import { useCallback, useState } from "react";
import { useIsMobile } from "./mobile";

/** How the sidebar's shortcuts (Home, Notifications, Tasks…) are shown: a list of labelled rows, or one row of icons. */
export type ShortcutsStyle = "list" | "icons";

export const SHORTCUTS_STYLE_KEY = "whispmind-sidebar-shortcuts";
export const SHORTCUTS_FOLDED_KEY = "whispmind-sidebar-shortcuts-folded";

type Store = Pick<Storage, "getItem">;

/** The saved choice; without one, icons on phones (where height is scarce) and the list elsewhere. */
export function shortcutsStyleOf(saved: string | null, mobile: boolean): ShortcutsStyle {
  return saved === "list" || saved === "icons" ? saved : mobile ? "icons" : "list";
}

function read(store: Store, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

export const shortcutsFolded = (store: Store) => read(store, SHORTCUTS_FOLDED_KEY) === "1";

function useStored<T>(read: () => T, key: string, encode: (v: T) => string): [T, (v: T) => void] {
  const [value, setValue] = useState(read);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(key, encode(v));
      } catch {
        // Private browsing: not remembered.
      }
    },
    [key, encode],
  );
  return [value, set];
}

const encodeBool = (v: boolean) => (v ? "1" : "0");

/** The shortcuts' style, remembered on this device. */
export function useShortcutsStyle(): [ShortcutsStyle, (s: ShortcutsStyle) => void] {
  const mobile = useIsMobile();
  const [saved, setSaved] = useStored<string | null>(
    () => read(localStorage, SHORTCUTS_STYLE_KEY),
    SHORTCUTS_STYLE_KEY,
    (v) => v ?? "",
  );
  return [shortcutsStyleOf(saved, mobile), setSaved];
}

/** Whether the shortcuts are folded away, remembered on this device. */
export function useShortcutsFolded(): [boolean, (f: boolean) => void] {
  return useStored(() => shortcutsFolded(localStorage), SHORTCUTS_FOLDED_KEY, encodeBool);
}

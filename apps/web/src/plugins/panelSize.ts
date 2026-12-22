// The sizes of a plugin's page panel, and how the buttons and the Escape key move between them. No React here: the
// panel (PagePanels.tsx) keeps one PanelSizeState per open panel and calls these.

/** compact: the small panel at the bottom right. wide: tall and about 720 px wide. full: over the whole window. */
export type PanelSize = "compact" | "wide" | "full";
type Resting = Exclude<PanelSize, "full">;

export interface PanelSizeState {
  size: PanelSize;
  /** The size to go back to when full is left (Escape, or the same button again). */
  back: Resting;
}

const RESTING: readonly string[] = ["compact", "wide"];

/** The size a panel opens at: the one remembered for it (compact or wide), compact when there is none. */
export function initialSize(saved: unknown): PanelSizeState {
  const size: Resting = typeof saved === "string" && RESTING.includes(saved) ? (saved as Resting) : "compact";
  return { size, back: size };
}

/** The wide button: compact becomes wide, wide becomes compact, and full becomes wide. */
export function toggleWide(s: PanelSizeState): PanelSizeState {
  const size: Resting = s.size === "wide" ? "compact" : "wide";
  return { size, back: size };
}

/** The full-size button: full again returns to the size it came from; the others go full and remember theirs. */
export function toggleFull(s: PanelSizeState): PanelSizeState {
  return s.size === "full" ? { size: s.back, back: s.back } : { size: "full", back: s.size };
}

/** Escape steps back: full, then the size before it, then closed. */
export function escapeStep(s: PanelSizeState): { state: PanelSizeState; close: boolean } {
  if (s.size === "full") return { state: { size: s.back, back: s.back }, close: false };
  return { state: s, close: true };
}

/** What is remembered for a panel: full is not (the next opening starts at the size it was left from). */
export const restingSize = (s: PanelSizeState): Resting => (s.size === "full" ? s.back : s.size);

const KEY = "whispmind.panelSizes";
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const defaultStorage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** The size remembered for a panel (by the id of its plugin), or undefined. */
export function savedSize(id: string, storage: Storage | null = defaultStorage()): Resting | undefined {
  try {
    const all: unknown = JSON.parse(storage?.getItem(KEY) ?? "{}");
    const size = all && typeof all === "object" ? (all as Record<string, unknown>)[id] : undefined;
    return typeof size === "string" && RESTING.includes(size) ? (size as Resting) : undefined;
  } catch {
    return undefined;
  }
}

/** Remembers the size of a panel, on this device. */
export function saveSize(id: string, size: Resting, storage: Storage | null = defaultStorage()): void {
  try {
    const all: unknown = JSON.parse(storage?.getItem(KEY) ?? "{}");
    const next: Record<string, string> = {};
    if (all && typeof all === "object") for (const [k, v] of Object.entries(all)) if (typeof v === "string" && RESTING.includes(v)) next[k] = v;
    next[id] = size;
    storage?.setItem(KEY, JSON.stringify(next));
  } catch {
    // No storage, or it is full: the size is simply not kept.
  }
}

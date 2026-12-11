/**
 * Moves what this browser saved under the names used before the rename from Nootion (nootion-*) to the current
 * whispmind-* names: preferences, open tabs, and above all the changes not yet sent to the server and the owner of
 * the offline copy (lib/offline.ts), which is wiped when its owner is unknown.
 *
 * It runs when imported. main.tsx imports it before any other module, so the keys are moved before anything reads
 * them. A value already saved under the new name wins; the old key is removed either way.
 * The offline copies of pages (IndexedDB, PAGE_DB_PREFIX) keep their name and are not moved.
 */

const LEGACY = "nootion";
const CURRENT = "whispmind";

/** Keys moved as they are. */
const LEGACY_KEYS = new Set([
  "nootion-offline-queue",
  "nootion-offline-user",
  "nootion-theme",
  "nootion-color-theme",
  "nootion-locale",
  "nootion-sidebar-collapsed",
  "nootion-sidebar-width",
  "nootion-sidebar-shortcuts",
  "nootion-sidebar-shortcuts-folded",
  "nootion-recent-icons",
  "nootion-recent-actions",
  "nootion-print",
  "nootion-reminders-shown",
  "nootion.tasks.groupBy",
]);

/** Families of keys that end with an id (of a user, a database or a view). */
const LEGACY_PREFIXES = ["nootion-tabs-enabled:", "nootion-tabs:", "nootion-view-", "nootion-folded-", "nootion-gallery-frame-"];

type KeyValueStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

/** The current name of a key saved before the rename, or null when it isn't one of those. */
export function renamedStorageKey(key: string): string | null {
  if (!LEGACY_KEYS.has(key) && !LEGACY_PREFIXES.some((prefix) => key.startsWith(prefix))) return null;
  return CURRENT + key.slice(LEGACY.length);
}

function move(storage: KeyValueStorage, from: string, to: string) {
  const value = storage.getItem(from);
  if (value === null) return;
  if (storage.getItem(to) === null) {
    try {
      storage.setItem(to, value);
    } catch {
      // Storage full: the old copy makes room for the new one, and stays when even that doesn't fit.
      storage.removeItem(from);
      try {
        storage.setItem(to, value);
      } catch {
        storage.setItem(from, value);
      }
      return;
    }
  }
  storage.removeItem(from);
}

/** Moves every key saved under a former name. Safe to run again: nothing is left to move the next time. */
export function migrateStorage(storage: KeyValueStorage) {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null) keys.push(key);
  }
  for (const key of keys) {
    const next = renamedStorageKey(key);
    if (!next) continue;
    try {
      move(storage, key, next);
    } catch {
      // Left as it is; tried again at the next start.
    }
  }
}

try {
  if (typeof window !== "undefined") migrateStorage(window.localStorage);
} catch {
  // Storage blocked: nothing was saved under the old names either.
}

import { describe, expect, it } from "vitest";
import { migrateStorage, renamedStorageKey } from "../src/lib/storage-migration";

/** A browser storage kept in a Map, optionally refusing to grow past a number of keys. */
function fakeStorage(entries: Record<string, string>, maxKeys = Infinity) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (!map.has(k) && map.size >= maxKeys) throw new Error("QuotaExceededError");
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("storage saved before the rename", () => {
  it("moves the offline queue, its owner, preferences and the key families to their whispmind names", () => {
    const storage = fakeStorage({
      "nootion-offline-queue": '[{"path":"/pages/a","method":"PATCH","body":{"title":"A"}}]',
      "nootion-offline-user": "user-1",
      "nootion-theme": "dark",
      "nootion-locale": "fr",
      "nootion.tasks.groupBy": "date",
      "nootion-tabs-enabled:user-1": "1",
      "nootion-tabs:user-1": '{"tabs":[],"active":null}',
      "nootion-view-db1-link2": "view3",
      "nootion-folded-db1": "[]",
      "nootion-gallery-frame-view3": "portrait",
    });
    migrateStorage(storage);
    expect(Object.fromEntries(storage.map)).toEqual({
      "whispmind-offline-queue": '[{"path":"/pages/a","method":"PATCH","body":{"title":"A"}}]',
      "whispmind-offline-user": "user-1",
      "whispmind-theme": "dark",
      "whispmind-locale": "fr",
      "whispmind.tasks.groupBy": "date",
      "whispmind-tabs-enabled:user-1": "1",
      "whispmind-tabs:user-1": '{"tabs":[],"active":null}',
      "whispmind-view-db1-link2": "view3",
      "whispmind-folded-db1": "[]",
      "whispmind-gallery-frame-view3": "portrait",
    });
  });

  it("keeps a value already saved under the new name, and removes the old one", () => {
    const storage = fakeStorage({ "nootion-theme": "dark", "whispmind-theme": "light" });
    migrateStorage(storage);
    expect(Object.fromEntries(storage.map)).toEqual({ "whispmind-theme": "light" });
  });

  it("leaves other keys alone, plugins' own keys and the offline page copies' prefix included", () => {
    const storage = fakeStorage({ "nootion-assistant-scope": "page", "nootion-page-abc": "x", "other-app": "1", "whispmind-print": "{}" });
    migrateStorage(storage);
    expect(Object.fromEntries(storage.map)).toEqual({ "nootion-assistant-scope": "page", "nootion-page-abc": "x", "other-app": "1", "whispmind-print": "{}" });
    expect(renamedStorageKey("nootion-page-abc")).toBeNull();
    expect(renamedStorageKey("nootion-offline-queue")).toBe("whispmind-offline-queue");
  });

  it("does not lose the queue when the storage is full", () => {
    const queue = '[{"path":"/databases/d/rows/r","method":"PATCH","body":{"values":{"p":1}}}]';
    const storage = fakeStorage({ "nootion-offline-queue": queue }, 1);
    migrateStorage(storage);
    expect(Object.fromEntries(storage.map)).toEqual({ "whispmind-offline-queue": queue });
  });

  it("has nothing left to move the second time", () => {
    const storage = fakeStorage({ "nootion-locale": "de" });
    migrateStorage(storage);
    migrateStorage(storage);
    expect(Object.fromEntries(storage.map)).toEqual({ "whispmind-locale": "de" });
  });
});

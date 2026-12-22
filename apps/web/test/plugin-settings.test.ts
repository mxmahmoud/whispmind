import { describe, expect, it } from "vitest";
import { changedTies, inRange, pluginManifestSchema } from "@whispmind/shared";

const settings = [
  { key: "provider", type: "select" as const, default: "anthropic" },
  { key: "address", type: "text" as const },
  { key: "local", type: "boolean" as const },
  { key: "limit", type: "number" as const, default: 0 },
  { key: "note", type: "text" as const },
];
const key = { tiedTo: ["provider", "address", "local", "limit"] };

describe("secrets tied to other settings", () => {
  it("names the settings a save changes among those a secret is tied to", () => {
    expect(changedTies(settings, key, { address: "https://a.example" }, { address: "https://b.example" })).toEqual(["address"]);
    expect(changedTies(settings, key, {}, { provider: "openai", address: "https://a.example" })).toEqual(["provider", "address"]);
    // Settings it isn't tied to don't count.
    expect(changedTies(settings, key, { note: "a" }, { note: "b" })).toEqual([]);
    expect(changedTies(settings, {}, { address: "a" }, { address: "b" })).toEqual([]);
  });

  it("compares values as plugins see them: unset is the default, spaces around a text don't count", () => {
    expect(changedTies(settings, key, {}, { provider: "anthropic", address: "", local: false, limit: 0 })).toEqual([]);
    expect(changedTies(settings, key, { address: "https://a.example" }, { address: "  https://a.example " })).toEqual([]);
    expect(changedTies(settings, key, { address: "https://a.example" }, { address: null })).toEqual(["address"]);
    expect(changedTies(settings, key, { local: false, limit: 0 }, { local: true, limit: 5 })).toEqual(["local", "limit"]);
  });
});

describe("plugin manifests", () => {
  const base = { id: "demo", name: "Demo", version: "1.0.0" };
  const url = { key: "url", label: "URL", type: "text" };

  it("lets guests in only when it says so", () => {
    expect(pluginManifestSchema.parse(base).guests).toBe(false);
    expect(pluginManifestSchema.parse({ ...base, guests: true }).guests).toBe(true);
    expect(pluginManifestSchema.safeParse({ ...base, guests: "yes" }).success).toBe(false);
  });

  it("gives a number a smallest and a largest value, which its default respects", () => {
    const number = (setting: Record<string, unknown>) => pluginManifestSchema.safeParse({ ...base, settings: [{ key: "n", label: "N", type: "number", ...setting }] }).success;
    expect(number({ min: 10, max: 3600, default: 300 })).toBe(true);
    expect(number({ min: 0 })).toBe(true);
    expect(number({ min: 10, max: 5 })).toBe(false);
    expect(number({ min: 10, default: 0 })).toBe(false);
    expect(number({ max: "10" })).toBe(false);
    expect(number({ type: "text", min: 1 })).toBe(false);

    expect([9, 10, 3600, 3601].map((n) => inRange({ min: 10, max: 3600 }, n))).toEqual([false, true, true, false]);
    expect(inRange({ min: 0 }, 1e9)).toBe(true);
    expect(inRange({ max: 5 }, -1)).toBe(true);
    expect(inRange({}, -1)).toBe(true);
  });

  it("ties a password only to other settings of the plugin that aren't passwords", () => {
    const tied = (setting: Record<string, unknown>, others: Record<string, unknown>[] = [url]) =>
      pluginManifestSchema.safeParse({ ...base, settings: [...others, { label: "Key", type: "password", key: "key", ...setting }] }).success;
    expect(tied({ tiedTo: ["url"] })).toBe(true);
    expect(tied({ tiedTo: ["nope"] })).toBe(false);
    expect(tied({ tiedTo: ["key"] })).toBe(false);
    expect(tied({ tiedTo: ["other"] }, [url, { key: "other", label: "Other", type: "password" }])).toBe(false);
    expect(tied({ tiedTo: [] })).toBe(false);
    expect(tied({ type: "text", tiedTo: ["url"] })).toBe(false);
  });
});

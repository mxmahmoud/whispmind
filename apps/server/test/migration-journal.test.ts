import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// The server applies migrations by hash (src/db/index.ts), but Drizzle's own migrate(), which some
// tests and tools use, applies only entries newer than the newest one already applied: an entry
// with an older timestamp would be skipped silently there. Keep timestamps strictly increasing.
it("keeps migration timestamps strictly increasing in journal order", () => {
  const journal = JSON.parse(fs.readFileSync(fileURLToPath(new URL("../migrations/meta/_journal.json", import.meta.url)), "utf8"));
  const entries: { idx: number; when: number; tag: string }[] = journal.entries;
  entries.forEach((entry, i) => {
    expect(entry.idx, entry.tag).toBe(i);
    if (i) expect(entry.when, entry.tag).toBeGreaterThan(entries[i - 1].when);
    expect(fs.existsSync(fileURLToPath(new URL(`../migrations/${entry.tag}.sql`, import.meta.url))), entry.tag).toBe(true);
  });
  expect(new Set(entries.map((e) => e.tag.slice(0, 4))).size).toBe(entries.length);
});

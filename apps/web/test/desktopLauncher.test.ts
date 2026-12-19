import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The desktop app's server picker (apps/desktop/launcher) is plain JavaScript run by the app's web view: its texts
// are read here from the source, without running the page.
const dir = join(__dirname, "../../desktop/launcher");
const script = readFileSync(join(dir, "launcher.js"), "utf8");
const page = readFileSync(join(dir, "index.html"), "utf8");

const literal = /^const TEXT = (\{[\s\S]*?\n\});$/m.exec(script)?.[1];
const TEXT = runInNewContext(`(${literal})`) as Record<string, Record<string, string>>;

// The texts of the local space ("On this computer"), which the picker shows only where the app ships the local server.
const LOCAL_SPACE = new Set(["tagline", "localTitle", "localText", "openLocal", "startingLocal", "startingLocalSpace", "err_local"]);

describe("desktop app launcher texts", () => {
  it("exist in every language the launcher speaks", () => {
    expect(Object.keys(TEXT).sort()).toEqual(["de", "en", "es", "fr", "it"]);
    for (const texts of Object.values(TEXT)) expect(Object.keys(texts).sort()).toEqual(Object.keys(TEXT.en).sort());
  });

  it("cover every text the page and the script ask for", () => {
    const used = [
      ...[...script.matchAll(/\bt\("(\w+)"/g)].map((m) => m[1]),
      ...[...script.matchAll(/\.dataset\.t = "(\w+)"/g)].map((m) => m[1]),
      ...[...page.matchAll(/\bdata-t(?:-placeholder)?="(\w+)"/g)].map((m) => m[1]),
    ];
    expect(used).toContain("taglineServersOnly");
    expect(used.filter((key) => !(key in TEXT.en))).toEqual([]);
  });

  // The Android app shows the same picker, with no local space: nothing else may speak of a computer.
  it("speak of a computer only for the local space", () => {
    const computer: string[] = [];
    for (const [lang, texts] of Object.entries(TEXT)) {
      for (const [key, text] of Object.entries(texts)) {
        if (!LOCAL_SPACE.has(key) && /computer|ordinateur|ordenador|desktop/i.test(text)) computer.push(`${lang}.${key}: ${text}`);
      }
    }
    expect(computer).toEqual([]);
  });
});

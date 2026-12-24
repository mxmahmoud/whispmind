import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Windows and macOS don't tell "Dialog.tsx" from "dialog.ts" when a module is imported as "./dialog": the wrong one of
// the two is loaded, and the desktop app can't be built there. Linux, where the tests run, tells them apart, so two such
// files are only noticed when the installers are built.
const ROOT = path.resolve(__dirname, "../../..");
const FOLDERS = ["apps/web/src", "apps/server/src", "packages/shared/src"];

/** The names an import without an extension can mean in a folder: its modules, and its folders (their index). */
function names(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [e.name] : /\.[cm]?[jt]sx?$/.test(e.name) ? [e.name.replace(/(\.d)?\.[^.]+$/, "")] : []));
}

/** The names that differ only by upper and lower case. */
function alike(all: string[]): string[] {
  const seen = new Map<string, string>();
  return [...new Set(all)].flatMap((name) => {
    const before = seen.get(name.toLowerCase());
    seen.set(name.toLowerCase(), name);
    return before === undefined ? [] : [`${before} and ${name}`];
  });
}

function folders(dir: string): string[] {
  return [dir, ...readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? folders(path.join(dir, e.name)) : []))];
}

describe("names of modules", () => {
  it("in one folder differ by more than upper and lower case", () => {
    const all = FOLDERS.flatMap((f) => folders(path.join(ROOT, f)));
    expect(all.length).toBeGreaterThan(20);
    expect(all.flatMap((dir) => alike(names(dir)).map((pair) => `${path.relative(ROOT, dir)}: ${pair}`))).toEqual([]);
  });

  it("are found when they are alike", () => {
    expect(alike(["Dialog", "dialog", "list"])).toEqual(["Dialog and dialog"]);
    // A module and the folder beside it, or a ".ts" and a ".tsx": the same one is found on every system.
    expect(alike(["Dialog", "Dialog", "dialogs"])).toEqual([]);
  });
});

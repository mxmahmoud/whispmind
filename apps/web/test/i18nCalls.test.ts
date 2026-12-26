import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES, tIn } from "@whispmind/shared";
import { en } from "../../../packages/shared/src/i18n/en";

// Texts whose braces are meant to be shown as they are (LaTeX, the variables a step's text can use), not filled in.
const LITERAL_BRACES = new Set(["math.hint", "automation.aiInstructionsHint", "routine.what.onlyTodayNow"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe("interface texts", () => {
  it("are given every value they show: no “{name}” left on screen", () => {
    const missing: string[] = [];
    for (const file of sources(join(__dirname, "../src"))) {
      for (const [, key] of readFileSync(file, "utf8").matchAll(/\bt\(\s*"([\w.]+)"\s*\)/g)) {
        const message = en[key as keyof typeof en];
        const text = typeof message === "string" ? message : message ? JSON.stringify(message) : "";
        if (!LITERAL_BRACES.has(key) && /\{\w+\}/.test(text)) missing.push(`${file.split("/src/")[1]}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("are joined by a colon through a text: a space before it is French only", () => {
    const plugins = readdirSync(join(__dirname, "../../server/plugins"), { recursive: true, encoding: "utf8" });
    const files = [...sources(join(__dirname, "../src")), ...plugins.filter((name) => name.endsWith(".js")).map((name) => join(__dirname, "../../server/plugins", name))];
    expect(files.filter((file) => file.endsWith("server.js")).length).toBeGreaterThan(5);
    const joined = files.filter((file) => / : \$\{|\} : ∅/.test(readFileSync(file, "utf8")));
    expect(joined).toEqual([]);
    // Nor without the text, where French would lack its space: only what screen readers alone get is joined by hand.
    const bare = files.flatMap((file) => readFileSync(file, "utf8").split("\n").filter((line) => /\bt\("[\w.]+"\)\}: /.test(line) && !line.includes("aria-label=")));
    expect(bare).toEqual([]);
    const said = LOCALES.map((locale) => tIn(locale, "common.labelled", { label: "A", value: "B" }));
    expect(said.map((text) => text.replace("\u00a0", " "))).toEqual(LOCALES.map((locale) => (locale === "fr" ? "A : B" : "A: B")));
  });
});

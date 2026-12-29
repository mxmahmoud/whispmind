import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Code on paper (index.css): nothing can be scrolled there, so long lines are wrapped.

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
/** Every rule for paper or for the screen, in order: its selectors and what it says. */
const rules = (part: string) =>
  [...part.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, says]) => ({ selectors: selectors!.split(",").map((one) => one.trim()), says: says!.replace(/\s+/g, " ").trim() }));
const paperAt = css.indexOf("@media print", css.indexOf('Printing, and "Save as PDF"'));
const paper = rules(css.slice(css.indexOf("{", paperAt) + 1, css.indexOf("@layer base", paperAt)));
const screen = rules(css.slice(0, paperAt));

describe("a code block on paper", () => {
  it("wraps its long lines, also one without a space", () => {
    // Others wrap there, too: the values of a database.
    const code = paper.find((rule) => rule.says.includes("white-space") && rule.selectors.some((one) => / pre$/.test(one)))!;
    expect(code.says).toBe("white-space: pre-wrap; overflow-wrap: anywhere; overflow: visible;");
    expect(code.selectors).toEqual([".whispmind-content .code-block pre", ".whispmind-content pre"]);
  });

  it("does so over the rules of the screen, which come first and are no more specific", () => {
    const kept = screen.filter((rule) => /white-space: pre;|overflow-x-auto/.test(rule.says)).flatMap((rule) => rule.selectors.filter((one) => / pre$/.test(one)));
    expect(kept.sort()).toEqual([".whispmind-content .code-block pre", ".whispmind-content pre"]);
  });

  it("stays on one sheet with the bar that names its language, and one that is longer begins right under it", () => {
    const whole = paper.filter((rule) => rule.says.includes("break-inside: avoid")).flatMap((rule) => rule.selectors);
    expect(whole).toContain(".whispmind-content .code-block");
    // Kept whole for itself, the code would leave the bar behind.
    expect(whole.filter((one) => /\bpre\b/.test(one))).toEqual([".whispmind-content pre:not(.code-block pre)"]);
  });

  it("still leaves out the source of a diagram, which its drawing stands for", () => {
    expect(css).toMatch(/@media print \{[^@]*\.whispmind-content \.code-block\[data-diagram\] pre,[^{]*\{\s*display: none;/);
    expect(paper.filter((rule) => rule.says.includes("display") && rule.selectors.some((one) => / pre$/.test(one)))).toEqual([]);
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The bar above a code block. How wide the block is decides what its buttons say (styles alone), so what is looked at here
// is how the view is written. The languages and colours of the code are in codeBlock.test.ts.

const view = readFileSync(new URL("../src/editor/CodeBlockView.tsx", import.meta.url), "utf8");
const buttons = view.match(/<button[\s\S]*?<\/button>/g)!;
const wrap = buttons.find((button) => button.includes("<WrapText"))!;

describe("the bar of a code block", () => {
  it("writes on the button that wraps lines what it does, where the block is wide enough", () => {
    // The block's width, not the window's: it may stand in a column.
    expect(view).toMatch(/<div className="code-block-bar @container" /);
    const [, classes] = wrap.match(/<span className="([^"]*)">\{t\("codeBlock\.wrap"\)\}<\/span>/)!;
    expect(classes!.split(" ").sort()).toEqual(["@md:inline", "hidden", "whitespace-nowrap"]);
  });

  it("gives that button its name with and without the words", () => {
    expect(wrap).toContain('title={t("codeBlock.wrap")}');
    expect(wrap).toContain('aria-label={t("codeBlock.wrap")}');
  });
});

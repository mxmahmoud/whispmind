import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validWidth } from "../src/editor/columnResize";

// Columns on paper (index.css): Firefox splits no grid between two sheets, so they are a flexible box there, and only there.

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ");
/** What stands in the braces that open after `start`, looked for behind `after`. */
function inside(start: string, after = 0): string {
  const from = css.indexOf("{", css.indexOf(start, after) + start.length - 1) + 1;
  expect(css.indexOf(start, after)).toBeGreaterThan(-1);
  let open = 1;
  let to = from;
  for (; open; to++) open += css[to] === "{" ? 1 : css[to] === "}" ? -1 : 0;
  return css.slice(from, to - 1).trim();
}
const paper = inside("@media print {", css.indexOf("@page") - 20);
const firefox = "@supports (-moz-appearance: none) and (flex-grow: attr(data-width type(<number>), 1)) {";

describe("columns side by side on paper", () => {
  it("are a flexible box in Firefox, as wide as on the screen, and only where they stand side by side", () => {
    expect(paper).toContain(`${firefox} @media (min-width: 640px) { .whispmind-content .columns { display: flex; }`);
    // What it adds up to is never below one, which would leave a part of the sheet empty.
    expect(inside(".whispmind-content .columns > .column {", css.indexOf(firefox))).toBe("flex: calc(100 * attr(data-width type(<number>), 0.5)) 1 var(--nt-column, 0px); min-width: 0;");
    expect([validWidth(0.01), validWidth(0)]).toEqual([0.01, null]);
    // Other browsers split the grid, and keep it.
    expect(paper.split(".columns").length - 1).toBe(2);
  });

  it("stand two by two on a compact page there, too", () => {
    const pairs = inside("[data-compact] .whispmind-content .columns:not([data-keep-row]):has(> .column:nth-child(3)),");
    expect(pairs).toContain("grid-template-columns: repeat(2, minmax(0, 1fr)) !important; flex-wrap: wrap; --nt-column: calc(50% - 0.625rem);");
    // Half of the gap between them: a step of the scale is a quarter of a rem.
    expect(inside("[data-compact] .whispmind-content .columns {")).toContain("gap-x-5");
  });
});

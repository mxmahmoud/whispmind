import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The scrollbars are drawn by styles alone (index.css): thin and in the theme's greys, and for a mouse only.

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const part = css.slice(css.indexOf("---------- Scrollbars ----------"));
const rules = part.slice(0, part.indexOf("Plugin blocks:"));
/** What a rule says: the lines after the one that holds its selector alone, up to its end. */
const of = (selector: string) => {
  const lines = rules.split("\n").map((line) => line.trim());
  const start = lines.indexOf(`${selector} {`);
  return start < 0 ? undefined : lines.slice(start + 1, lines.indexOf("}", start)).join(" ");
};

/** How bright a grey is, and how much two of them differ (WCAG). */
const light = (grey: number) => ((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))(grey / 255);
const contrast = (a: number, b: number) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("scrollbars", () => {
  it("are thin for a mouse, but for the page's own, and leave a touch screen's as they are", () => {
    const mouse = rules.slice(rules.indexOf("@media (hover: hover) and (pointer: fine)"));
    expect(rules.indexOf("@media (hover: hover) and (pointer: fine)")).toBeGreaterThan(rules.indexOf("@layer base"));
    expect(mouse).toContain("scrollbar-color: var(--nt-scrollbar) transparent;");
    expect(of("*")).toBe("scrollbar-width: thin;");
    expect(rules).toMatch(/html,\s+body,\s+main \{\s+scrollbar-width: auto;/);
    // Never hidden: what can be scrolled says so.
    expect(rules).not.toContain("scrollbar-width: none");
  });

  it("can be seen on the page, light and dark: at least 3 to 1", () => {
    expect(of(":root")).toBe("--nt-scrollbar: color-mix(in srgb, var(--color-neutral-500) 80%, transparent);");
    expect(of(":root.dark")).toBe("--nt-scrollbar: color-mix(in srgb, var(--color-neutral-400) 60%, transparent);");
    // neutral-500 on white, neutral-400 on neutral-900.
    expect(contrast(0x73 * 0.8 + 0xff * 0.2, 0xff)).toBeGreaterThan(3);
    expect(contrast(0xa3 * 0.6 + 0x17 * 0.4, 0x17)).toBeGreaterThan(3);
  });
});

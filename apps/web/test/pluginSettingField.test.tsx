import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The shared UI components read the page's branding tag when they load.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {} };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { SettingField } from "../src/pages/PluginsAdmin";

const seconds = { key: "maxSeconds", label: "Longest time", type: "number" as const, default: 300, min: 10, max: 3600, help: "See https://example.org/a/very/long/address" };
const draw = (value: number | null | undefined, current: number | undefined = 300) =>
  renderToStaticMarkup(<SettingField setting={seconds} current={current} value={value} onChange={() => {}} />);

describe("a number among a plugin's settings", () => {
  it("shows what is saved until it is changed, and stays empty once it is emptied", () => {
    expect(draw(undefined)).toContain('value="300"');
    expect(draw(45)).toContain('value="45"');
    expect(draw(0)).toContain('value="0"');
    // Emptied to type another number: the saved one does not come back meanwhile.
    expect(draw(null)).toContain('value=""');
  });

  it("takes decimals, as a price has them", () => {
    expect(draw(0.25)).toContain('value="0.25"');
    expect(draw(0.25)).toContain('step="any"');
  });

  it("tells the browser the smallest and the largest value, and breaks a long address in the help", () => {
    const out = draw(undefined);
    expect(out).toContain('min="10"');
    expect(out).toContain('max="3600"');
    expect(out).toMatch(/<span [^>]*class="[^"]*overflow-wrap:anywhere[^"]*">See https/);
  });
});

import { describe, expect, it, vi } from "vitest";
import { settled } from "../src/lib/confirm";

// The app's interface reads the page (branding) as it loads: not needed for the rule tested here.
vi.mock("../src/components/ui", () => ({ Button: () => null, useClosing: () => ({ closing: false, close: () => {} }) }));

describe("confirmation dialog", () => {
  // The second click of a double click on what asked lands on the dialog that just opened, often on its confirm button.
  it("takes no press right after it opened as an answer", () => {
    expect(settled(1000, 1000)).toBe(false);
    expect(settled(1000, 1250)).toBe(false);
    expect(settled(1000, 1399)).toBe(false);
  });

  it("answers a press once it has been on screen a moment", () => {
    expect(settled(1000, 1400)).toBe(true);
    expect(settled(1000, 5000)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { holdsMoreThan } from "../src/input-size.js";

describe("holdsMoreThan", () => {
  it("counts list entries and object members at any depth", () => {
    // Three members of the object, two entries of the list, one member in it.
    const value = { a: [1, { b: null }], c: "a long text counts as one", d: null };
    expect(holdsMoreThan(value, 6)).toBe(false);
    expect(holdsMoreThan(value, 5)).toBe(true);
    for (const plain of [undefined, null, 1, "text", [], {}]) expect(holdsMoreThan(plain, 0)).toBe(false);
  });

  it("goes as deep as a request can", () => {
    const deep = JSON.parse("[".repeat(5_000) + "]".repeat(5_000)) as unknown;
    expect(holdsMoreThan(deep, 4_999)).toBe(false);
    expect(holdsMoreThan(deep, 4_998)).toBe(true);
  });
});

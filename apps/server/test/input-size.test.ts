import { describe, expect, it } from "vitest";
import { holdsMoreThan, opensMoreThan } from "../src/input-size.js";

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

describe("opensMoreThan", () => {
  it("counts the lists and objects of a JSON text, but not the signs in its texts", () => {
    const value = { "a[": [{}, [], "{[", '"{', "\\", '\\"{', "\\\\"], b: { c: "é{", d: [1, 2] } };
    for (const text of [JSON.stringify(value), JSON.stringify(value, null, 2)]) {
      expect(opensMoreThan(text, 6)).toBe(false);
      expect(opensMoreThan(text, 5)).toBe(true);
    }
    for (const text of ["", "1", '"{', '{"a', '"\\"', "not JSON"]) expect(opensMoreThan(text, 1)).toBe(false);
  });
});

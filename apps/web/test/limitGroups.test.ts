import { describe, expect, it } from "vitest";
import { limitGroups } from "../src/database/progressive";

// Which groups of a view are drawn, and how many rows of each, while only its first rows are.

interface Group {
  key: string;
  rows: number[];
  /** How many rows it has in all, when the server sent only the first. */
  size?: number;
}
const group = (key: string, rows: number, size?: number): Group => ({ key, rows: Array.from({ length: rows }, (_, i) => i), size });
/** The groups drawn, each with the number of its rows that are; "+" where rows of it are missing ("Show more"). */
const drawn = (groups: Group[], { limit = 100, collapsed = [] as string[] } = {}) => {
  const sizeOf = (g: Group) => g.size ?? g.rows.length;
  const isOpen = (g: Group) => !collapsed.includes(g.key);
  return limitGroups(groups, limit, isOpen, sizeOf).map(({ group: g, rows }) => `${g.key} ${rows.length}${isOpen(g) && rows.length < sizeOf(g) ? "+" : ""}`);
};

describe("the groups drawn of a view with more rows than are drawn at first", () => {
  it.each([
    ["the first ends exactly at the limit", [group("a", 100), group("b", 30), group("c", 20)], ["a 100", "b 0+"]],
    ["two together end there", [group("a", 60), group("b", 40), group("c", 20)], ["a 60", "b 40", "c 0+"]],
    ["one without rows comes after that", [group("a", 100), group("b", 0)], ["a 100", "b 0"]],
    ["one without rows, and then one with rows", [group("a", 100), group("b", 0), group("c", 5), group("d", 5)], ["a 100", "b 0", "c 0+"]],
  ])("go on with the next one, begun or whole: %s", (_, groups, expected) => {
    expect(drawn(groups)).toEqual(expected);
  });

  it("go past a collapsed one to the next that is open", () => {
    expect(drawn([group("a", 100), group("b", 30), group("c", 20)], { collapsed: ["b"] })).toEqual(["a 100", "b 0", "c 0+"]);
  });

  it.each([
    ["one is cut", [group("a", 150), group("b", 30)], [], ["a 100+"]],
    ["one is cut, before a collapsed one", [group("a", 150), group("b", 30), group("c", 5)], ["b"], ["a 100+", "b 0"]],
    ["all fit", [group("a", 40), group("b", 30)], [], ["a 40", "b 30"]],
    ["the second is cut", [group("a", 40), group("b", 70), group("c", 5)], [], ["a 40", "b 60+"]],
  ])("end with the one that is cut, if any: %s", (_, groups, collapsed, expected) => {
    expect(drawn(groups, { collapsed })).toEqual(expected);
  });

  it("count a group by all its rows when the server sent only the first of them", () => {
    // Ten rows of a view that shows ten at a time, of which the server knows more.
    expect(drawn([group("a", 6), group("b", 4, 9), group("c", 0, 3)], { limit: 10 })).toEqual(["a 6", "b 4+"]);
    expect(drawn([group("a", 6), group("b", 4), group("c", 0, 3)], { limit: 10 })).toEqual(["a 6", "b 4", "c 0+"]);
    // More are asked for, and not here yet.
    expect(drawn([group("a", 6), group("b", 4, 9), group("c", 0, 3)], { limit: 20 })).toEqual(["a 6", "b 4+", "c 0+"]);
  });

  it("are all of them without a limit, as on paper", () => {
    expect(drawn([group("a", 150), group("b", 0), group("c", 20)], { limit: Infinity })).toEqual(["a 150", "b 0", "c 20"]);
  });
});

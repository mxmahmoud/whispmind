import { describe, expect, it } from "vitest";
import { FILTER_GROUP_MAX_DEPTH, FILTER_GROUP_MAX_LEAVES, type FilterGroup, type ViewFilter } from "@whispmind/shared";
import { appendNode, canAddRule, canNestAt, editableTree, removeNode, replaceNode, requireRule, setGroupMode, treePatch } from "../src/database/filterTree";

const rule = (propertyId: string, value = "x"): ViewFilter => ({ propertyId, operator: "contains", value });
const a = rule("a"), b = rule("b"), c = rule("c");

describe("advanced filter tree editing", () => {
  it("edits flat rules as a single root group", () => {
    expect(editableTree({ filters: [a, b], filterMode: "or" })).toEqual({ mode: "or", children: [a, b] });
    expect(editableTree({})).toEqual({ mode: "and", children: [] });
    const tree: FilterGroup = { mode: "and", children: [a, { mode: "or", children: [b, c] }] };
    expect(editableTree({ filters: [c], filterGroup: tree })).toBe(tree);
  });

  it("saves a tree without nested groups as flat rules and clears any stored tree", () => {
    expect(treePatch({ mode: "or", children: [a, b] })).toEqual({ filters: [a, b], filterMode: "or", filterGroup: null });
  });

  it("saves nested groups as a tree and clears the flat rules", () => {
    const tree: FilterGroup = { mode: "and", children: [a, { mode: "or", children: [b, c] }] };
    expect(treePatch(tree)).toEqual({ filterGroup: tree, filters: [], filterMode: undefined });
  });

  it("drops emptied groups, and clears everything when nothing is left", () => {
    expect(treePatch({ mode: "and", children: [a, { mode: "or", children: [] }] })).toEqual({ filters: [a], filterMode: "and", filterGroup: null });
    expect(treePatch({ mode: "and", children: [{ mode: "or", children: [] }] })).toEqual({ filters: [], filterMode: "and", filterGroup: null });
  });

  it("replaces, removes, appends and switches mode at a nested path", () => {
    const tree: FilterGroup = { mode: "and", children: [a, { mode: "or", children: [b] }] };
    expect(replaceNode(tree, [1, 0], c)).toEqual({ mode: "and", children: [a, { mode: "or", children: [c] }] });
    expect(removeNode(tree, [0])).toEqual({ mode: "and", children: [{ mode: "or", children: [b] }] });
    expect(appendNode(tree, [1], c)).toEqual({ mode: "and", children: [a, { mode: "or", children: [b, c] }] });
    expect(appendNode(tree, [], c).children).toHaveLength(3);
    expect(setGroupMode(tree, [1], "and").children[1]).toEqual({ mode: "and", children: [b] });
    expect(setGroupMode(tree, [], "or").mode).toBe("or");
    expect(tree).toEqual({ mode: "and", children: [a, { mode: "or", children: [b] }] });
  });

  it("keeps a moved chip required, whatever the root combines with", () => {
    expect(requireRule({ mode: "and", children: [a] }, c)).toEqual({ mode: "and", children: [a, c] });
    expect(requireRule({ mode: "or", children: [a] }, c)).toEqual({ mode: "and", children: [a, c] });
    expect(requireRule({ mode: "or", children: [] }, c)).toEqual({ mode: "and", children: [c] });
    const or: FilterGroup = { mode: "or", children: [a, b] };
    expect(requireRule(or, c)).toEqual({ mode: "and", children: [or, c] });
    let deep: FilterGroup = { mode: "or", children: [a, b] };
    for (let i = 1; i < FILTER_GROUP_MAX_DEPTH; i++) deep = { mode: "or", children: [a, deep] };
    expect(requireRule(deep, c)).toBeNull();
  });

  it("stops adding rules and groups at the stored limits", () => {
    expect(canAddRule({ mode: "and", children: Array.from({ length: FILTER_GROUP_MAX_LEAVES - 1 }, () => a) })).toBe(true);
    expect(canAddRule({ mode: "and", children: Array.from({ length: FILTER_GROUP_MAX_LEAVES }, () => a) })).toBe(false);
    expect(canNestAt([])).toBe(true);
    expect(canNestAt(Array.from({ length: FILTER_GROUP_MAX_DEPTH - 2 }, () => 0))).toBe(true);
    expect(canNestAt(Array.from({ length: FILTER_GROUP_MAX_DEPTH - 1 }, () => 0))).toBe(false);
  });
});

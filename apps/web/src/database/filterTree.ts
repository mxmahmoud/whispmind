import {
  FILTER_GROUP_MAX_DEPTH,
  FILTER_GROUP_MAX_LEAVES,
  filterGroupLeaves,
  isFilterGroup,
  pruneFilterGroup,
  type FilterGroup,
  type FilterNode,
  type ViewConfig,
  type ViewFilter,
} from "@whispmind/shared";

/** Position of a node: child indexes from the root group. */
export type FilterPath = number[];

/** The advanced filter as a tree: the stored tree, or the flat rules as a single group. */
export function editableTree(config: Pick<ViewConfig, "filters" | "filterMode" | "filterGroup">): FilterGroup {
  return config.filterGroup ?? { mode: config.filterMode ?? "and", children: config.filters ?? [] };
}

/**
 * The view settings that store `tree`. A tree without nested groups is saved as flat rules, so views
 * that never use groups keep their existing shape; empty groups are dropped.
 */
export function treePatch(tree: FilterGroup): Partial<ViewConfig> {
  const pruned = pruneFilterGroup(tree, () => true);
  // An explicit "and": an omitted mode would keep the stored one.
  if (!pruned) return { filters: [], filterMode: "and", filterGroup: null };
  if (pruned.children.some(isFilterGroup)) return { filterGroup: pruned, filters: [], filterMode: undefined };
  return { filters: pruned.children as ViewFilter[], filterMode: pruned.mode, filterGroup: null };
}

function update(group: FilterGroup, path: FilterPath, fn: (node: FilterNode) => FilterNode | null): FilterGroup {
  const [i, ...rest] = path;
  if (i === undefined) return fn(group) as FilterGroup;
  const children = group.children.flatMap((child, j): FilterNode[] => {
    if (j !== i) return [child];
    const next = rest.length ? (isFilterGroup(child) ? update(child, rest, fn) : child) : fn(child);
    return next ? [next] : [];
  });
  return { ...group, children };
}

export const replaceNode = (tree: FilterGroup, path: FilterPath, node: FilterNode) => update(tree, path, () => node);
export const removeNode = (tree: FilterGroup, path: FilterPath) => update(tree, path, () => null);
export const setGroupMode = (tree: FilterGroup, path: FilterPath, mode: FilterGroup["mode"]) =>
  update(tree, path, (node) => (isFilterGroup(node) ? { ...node, mode } : node));
export const appendNode = (tree: FilterGroup, path: FilterPath, node: FilterNode) =>
  update(tree, path, (group) => (isFilterGroup(group) ? { ...group, children: [...group.children, node] } : group));

/** Levels of a tree, the root being level 1. */
export const treeDepth = (group: FilterGroup): number => 1 + Math.max(0, ...group.children.map((c) => (isFilterGroup(c) ? treeDepth(c) : 0)));

/**
 * The tree with `filter` required on top, as a chip is: appended to an "and" root, or else ANDed with the
 * whole root. Null when that would exceed the stored limits.
 */
export function requireRule(tree: FilterGroup, filter: ViewFilter): FilterGroup | null {
  if (!canAddRule(tree)) return null;
  if (tree.mode === "and" || tree.children.length < 2) return { mode: "and", children: [...tree.children, filter] };
  return treeDepth(tree) < FILTER_GROUP_MAX_DEPTH ? { mode: "and", children: [tree, filter] } : null;
}

/** Whether one more rule fits in the tree. */
export const canAddRule = (tree: FilterGroup) => filterGroupLeaves(tree).length < FILTER_GROUP_MAX_LEAVES;

/** Whether a group at `path` (the root is depth 1) may hold a nested group. */
export const canNestAt = (path: FilterPath) => path.length + 1 < FILTER_GROUP_MAX_DEPTH;

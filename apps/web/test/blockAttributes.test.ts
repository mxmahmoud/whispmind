import { expect, it, vi } from "vitest";
import { BLOCK_ATTRIBUTES, KEPT_ON_BLOCKS } from "@whispmind/shared";

// The server tells whoever sends blocks as JSON which attributes it doesn't know. What it knows (packages/shared/src/blocks.ts) is what
// the editor has: a new block, or a new setting of one, has to be named there.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { getSchema } from "@tiptap/core";
import { baseExtensions } from "../src/editor/extensions";

it("names the blocks of the editor, and what each of them takes", () => {
  const { nodes } = getSchema(baseExtensions({ collaborative: true, plugins: [] }));
  // The last one only brings commands.
  const editor = Object.entries(nodes).filter(([kind]) => kind !== "widgetCommands");
  const attributes = Object.fromEntries(editor.map(([kind, { spec }]) => [kind, Object.keys(spec.attrs ?? {}).filter((name) => !KEPT_ON_BLOCKS.includes(name)).sort()]));
  expect(Object.fromEntries(Object.entries(BLOCK_ATTRIBUTES).map(([kind, names]) => [kind, [...names].sort()]))).toEqual(attributes);
});

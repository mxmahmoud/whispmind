import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { textDirection, uiDir, type Dir } from "../lib/direction";

// A block that runs against what is around it (an Arabic paragraph in an English page) is drawn from its own side. Only drawn: the
// direction is that of its first letter, nothing of it is stored, and a page in one direction gets no attribute at all.

/** Blocks that go by their first line: its bullet, box, bar, emoji or arrow stands at the side the line starts at. */
const LED = new Set(["listItem", "taskItem", "blockquote", "callout", "details", "nestedBlock"]);

/** Nodes stay the same objects until they change: each is read once. */
const read = new WeakMap<Node, Dir | null>();

/** The direction of the first text with a letter in a block; null without one. */
function directionIn(node: Node): Dir | null {
  let dir = read.get(node);
  if (dir !== undefined) return dir;
  dir = null;
  if (node.isText) dir = textDirection(node.text!);
  // Code runs left to right whatever is in it, and says nothing of the text beside it.
  else if (!node.type.spec.code) for (let i = 0; i < node.childCount && dir === null; i++) dir = directionIn(node.child(i));
  read.set(node, dir);
  return dir;
}

/** The blocks to draw against what is around them, in an interface that runs `ui`. */
export function directionBlocks(doc: Node, ui: Dir): { pos: number; size: number; dir: Dir }[] {
  const found: { pos: number; size: number; dir: Dir }[] = [];
  const look = (parent: Node, start: number, around: Dir) =>
    parent.forEach((node, offset) => {
      const pos = start + offset;
      const { name, spec } = node.type;
      // What holds controls, or columns, stands as the interface does: databases, widgets, images, code with its bar, tables.
      const own = (node.isAtom && !node.isText) || !!spec.code || name === "table";
      const dir = own ? ui : node.isTextblock || LED.has(name) ? (directionIn(node) ?? around) : around;
      if (dir !== around) found.push({ pos, size: node.nodeSize, dir });
      if (!node.isTextblock && !node.isAtom) look(node, pos + 1, dir);
    });
  look(doc, 0, ui);
  return found;
}

const draw = (doc: Node) => {
  const blocks = directionBlocks(doc, uiDir());
  return blocks.length
    ? DecorationSet.create(
        doc,
        blocks.map(({ pos, size, dir }) => Decoration.node(pos, pos + size, { dir })),
      )
    : DecorationSet.empty;
};

export const BlockDirection = Extension.create({
  name: "blockDirection",
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("blockDirection");
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, { doc }) => draw(doc),
          apply: (tr, drawn) => (tr.docChanged ? draw(tr.doc) : drawn),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

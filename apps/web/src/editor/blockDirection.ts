import { Extension, type JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isFigures, textDirection, uiDir, type Dir } from "../lib/direction";

// A block that runs against what is around it (an Arabic paragraph in an English page) is drawn from its own side. Only drawn: the
// direction is that of its first letter, nothing of it is stored, and a page in one direction gets no attribute at all.

/** Blocks that go by their first line: its bullet, box, bar, emoji or arrow stands at the side the line starts at. */
const LED = new Set(["listItem", "taskItem", "blockquote", "callout", "details", "nestedBlock"]);
const ITEMS = new Set(["listItem", "taskItem"]);
/** What only holds blocks, without a box of its own around them. */
const BARE = new Set(["bulletList", "orderedList", "taskList", "nestedBlock"]);
/** Blocks without text that are the author's own, where the others (databases, calendars, widgets) speak the reader's language. */
const PLACED = new Set(["image", "fileAttachment", "drawing", "video", "audio", "buttonBlock", "mathBlock", "tableOfContents"]);

/** How many steps the lines of each side are indented by, outside of any list. */
const FLUSH: Record<Dir, number> = { "ltr": 0, "rtl": 0 };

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

/** The same of a page that is no document yet. */
export function contentDirection(content: JSONContent): Dir | null {
  if (content.type === "text") return textDirection(content.text ?? "");
  if (content.type === "codeBlock") return null;
  for (const child of content.content ?? []) {
    const dir = contentDirection(child);
    if (dir) return dir;
  }
  return null;
}

/** That of a published page: its icon, title, columns and tables stand as in the language it is written in, whatever that of a visitor is. */
export const publishedDirection = (content: JSONContent | null, title: string): Dir => (content && contentDirection(content)) ?? textDirection(title) ?? uiDir();

/** A line of figures without a letter ("+49 30 123456"). One with a link to a page, a name or a date in it goes by what is around. */
function figuresIn(node: Node): boolean {
  if (!node.isTextblock || node.type.spec.code || directionIn(node) !== null || !isFigures(node.textContent)) return false;
  for (let i = 0; i < node.childCount; i++) if (!node.child(i).isText && node.child(i).type.name !== "hardBreak") return false;
  return true;
}

/** What opens a menu, alone in its block: "/heading", "@Room". */
const OPENS_MENU = /^[/@]\S*$/;

/** The block such a word is being typed in. Its letters say nothing of the text to come, and the menu hangs on them. */
function typedIn({ selection: { empty, $from } }: EditorState): Node | null {
  return empty && $from.parent.isTextblock && OPENS_MENU.test($from.parent.textContent) ? $from.parent : null;
}

export interface DrawnBlock {
  pos: number;
  size: number;
  dir: Dir | "auto";
  /** Of an item of a list, and of a block indented under another one: how many steps its own side is still to be indented (--nt-in). */
  inset?: number;
}

/**
 * The blocks to draw against what is around them, in an interface that runs `ui`. `page`: the direction of the page itself, where it does
 * not go by the interface: that of a published one is the same for every visitor. `typed`: a block that stays as what is around it for now.
 */
export function directionBlocks(doc: Node, ui: Dir, page: Dir = ui, typed: Node | null = null): DrawnBlock[] {
  const found: DrawnBlock[] = [];
  const directionOf = (node: Node): Dir | null => {
    if (node === typed) return null;
    if (!typed || node.isTextblock) return directionIn(node);
    let dir: Dir | null = null;
    for (let i = 0; i < node.childCount && dir === null; i++) dir = directionOf(node.child(i));
    return dir;
  };
  // `steps`: how many steps of lists the lines of each side are indented by there.
  const look = (parent: Node, start: number, around: Dir, steps: Record<Dir, number>) =>
    parent.forEach((node, offset, index) => {
      const pos = start + offset;
      const size = node.nodeSize;
      const { name, spec } = node.type;
      const item = ITEMS.has(name);
      const under = parent.type.name === "nestedBlock" && index > 0;
      const step = steps[around] + (under ? 1 : 0);
      // What holds controls, or columns, stands as the interface or the page does: databases, widgets, images, code with its bar, tables.
      const own = node.isAtom && !node.isText ? (PLACED.has(name) ? page : ui) : spec.code || name === "table" ? page : null;
      const dir = own ?? (node.isTextblock || LED.has(name) ? (directionOf(node) ?? around) : around);
      if (dir !== around) found.push({ pos, size, dir, ...(item || under ? { inset: step - steps[dir] } : {}) });
      else if (around === "rtl" && node !== typed && figuresIn(node)) found.push({ pos, size, dir: "auto", ...(under ? { inset: 0 } : {}) });
      if (node.isTextblock || node.isAtom) return;
      const inside = item ? { ...steps, [around]: step, [dir]: step + 1 } : BARE.has(name) ? { ...steps, [around]: step, [dir]: step } : FLUSH;
      look(node, pos + 1, dir, inside);
    });
  look(doc, 0, page, FLUSH);
  return found;
}

const decorationOf = ({ pos, size, dir, inset }: DrawnBlock) =>
  Decoration.node(pos, pos + size, { dir, ...(inset === undefined ? {} : { style: `--nt-in: ${inset}` }) }, { key: `${dir} ${inset}` });

const drawAll = (doc: Node, blocks: DrawnBlock[]) => (blocks.length ? DecorationSet.create(doc, blocks.map(decorationOf)) : DecorationSet.empty);

/** What is drawn after a change: only the blocks it touched are drawn anew. In a long page that runs against the interface each has one. */
function drawChanged(tr: Transaction, drawn: DecorationSet, blocks: DrawnBlock[]): DecorationSet {
  const wanted = new Map(blocks.map((block) => [`${block.pos} ${block.size} ${block.dir} ${block.inset}`, block]));
  const kept = drawn.map(tr.mapping, tr.doc);
  const gone = kept.find().filter(({ from, to, spec }) => !wanted.delete(`${from} ${to - from} ${(spec as { key: string }).key}`));
  return kept.remove(gone).add(tr.doc, [...wanted.values()].map(decorationOf));
}

export const BlockDirection = Extension.create<{ page: Dir | null }>({
  name: "blockDirection",
  addOptions: () => ({ page: null }),
  addProseMirrorPlugins() {
    const key = new PluginKey<DecorationSet>("blockDirection");
    const blocksOf = (doc: Node, typed: Node | null = null) => directionBlocks(doc, uiDir(), this.options.page ?? uiDir(), typed);
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, { doc }) => drawAll(doc, blocksOf(doc)),
          apply: (tr, drawn, before, now) => {
            const typed = typedIn(now);
            // A word for a menu that is left as it stands is text like any other.
            return tr.docChanged || (typedIn(before) && !typed) ? drawChanged(tr, drawn, blocksOf(tr.doc, typed)) : drawn;
          },
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});

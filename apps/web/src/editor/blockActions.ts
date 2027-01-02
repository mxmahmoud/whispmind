import { Extension, type ChainedCommands, type Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { hasAttr } from "./blockAttrs";
import { selectBlocks } from "./blockSelection";

/** A block of the page, where it starts. */
export interface Block {
  node: Node;
  pos: number;
}

/** What a block can be turned into, from the menu of its handle. */
export const TURN_INTO = ["paragraph", "h1", "h2", "h3", "h4", "bulletList", "orderedList", "taskList", "blockquote", "callout", "codeBlock"] as const;
export type TurnInto = (typeof TURN_INTO)[number];

/** Still the same block at the same place (the page may have changed under an open menu)? */
export function stillThere(editor: Editor, b: Block): boolean {
  return editor.state.doc.nodeAt(b.pos) === b.node;
}

/**
 * Selects a block's text, as if by hand, and leaves the focus where it is: the editor's own `focus` comes a frame later, and
 * would take the cursor out of the field that opens for the selection (a comment).
 */
export function selectText(editor: Editor, { node, pos }: Block) {
  const { tr } = editor.state;
  editor.view.dispatch(tr.setSelection(TextSelection.between(tr.doc.resolve(pos + 1), tr.doc.resolve(pos + node.nodeSize - 1))));
}

/** Blocks made of text (or of lists and quotes of text) can be turned into another kind. */
export function canTurnInto(b: Block): boolean {
  if (b.node.isTextblock) return true;
  if (["bulletList", "orderedList", "taskList", "listItem", "taskItem", "blockquote", "callout"].includes(b.node.type.name)) {
    let onlyText = true;
    b.node.descendants((n) => {
      if (n.isBlock && !n.isTextblock && !["bulletList", "orderedList", "taskList", "listItem", "taskItem", "blockquote", "callout"].includes(n.type.name))
        onlyText = false;
      return onlyText;
    });
    return onlyText;
  }
  return false;
}

/** What the block is now, to tick it in "Turn into". */
export function currentKind(b: Block): TurnInto | null {
  const n = b.node;
  if (n.type.name === "heading") return `h${n.attrs.level}` as TurnInto;
  if (n.type.name === "listItem" || n.type.name === "taskItem") return null;
  return (TURN_INTO as readonly string[]).includes(n.type.name) ? (n.type.name as TurnInto) : null;
}

const MAKE: Record<TurnInto, (c: ChainedCommands) => ChainedCommands> = {
  paragraph: (c) => c,
  h1: (c) => c.setHeading({ level: 1 }),
  h2: (c) => c.setHeading({ level: 2 }),
  h3: (c) => c.setHeading({ level: 3 }),
  h4: (c) => c.setHeading({ level: 4 }),
  bulletList: (c) => c.toggleBulletList(),
  orderedList: (c) => c.toggleOrderedList(),
  taskList: (c) => c.toggleTaskList(),
  blockquote: (c) => c.setBlockquote(),
  callout: (c) => c.setCallout(),
  codeBlock: (c) => c.setCodeBlock(),
};

const LISTS = ["bulletList", "orderedList", "taskList"];
const WRAPPED = [...LISTS, "blockquote", "callout"];

/** What a block is known by and its color, where it has any, and a place in its first line, which its text keeps. */
function signsOf(node: Node, pos: number) {
  const { color, blockId } = node.attrs;
  let line: Node | null = color || blockId ? node : null;
  for (; line && !line.isTextblock; pos++) line = line.firstChild;
  return line ? [{ color, blockId, at: pos + 1 }] : [];
}

/** The steps that turn one block into `kind`. It and what is within it keep their colors, and links to them keep working. */
function turnSteps(chain: ChainedCommands, { pos, node }: Block, kind: TurnInto): ChainedCommands {
  const signs = signsOf(node, pos);
  node.descendants((inner, offset) => void signs.push(...signsOf(inner, pos + 1 + offset)));
  let before = 0;
  // The whole text of the block selected, out of its lists and quotes, then made into the new kind.
  const plain = chain
    .command(({ tr }) => {
      before = tr.mapping.maps.length;
      tr.setSelection(TextSelection.between(tr.doc.resolve(pos + 1), tr.doc.resolve(pos + node.nodeSize - 1)));
      return true;
    })
    .clearNodes();
  return MAKE[kind](plain).command(({ tr }) => {
    const mapping = tr.mapping.slice(before);
    for (const { color, blockId, at } of signs) {
      const $at = tr.doc.resolve(mapping.map(at));
      // What the line was wrapped in (a quote, a callout, the item of a list), unless another has that; else the line.
      for (let depth = Math.max(1, $at.depth - (WRAPPED.includes(kind) ? 1 : 0)); depth <= $at.depth; depth++) {
        const { attrs } = $at.node(depth);
        if (!hasAttr($at.node(depth), "blockId") || attrs.blockId || attrs.color) continue;
        tr.setNodeMarkup($at.before(depth), undefined, { ...attrs, ...(blockId ? { blockId } : {}), ...(color && hasAttr($at.node(depth), "color") ? { color } : {}) });
        break;
      }
    }
    return true;
  });
}

export function turnInto(editor: Editor, b: Block, kind: TurnInto) {
  return turnSteps(editor.chain().focus(), b, kind)
    .command(({ tr }) => {
      // The caret at the end of the text, not all of it selected: the formatting toolbar would show over it.
      tr.setSelection(TextSelection.create(tr.doc, tr.selection.to));
      return true;
    })
    .run();
}

/** What several blocks all are, to tick it in "Turn into"; null when they differ. */
export function currentKindOf(blocks: Block[]): TurnInto | null {
  const kinds = new Set(blocks.map(currentKind));
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/**
 * Turns several selected blocks into `kind`, in one step to undo. Those that aren't text stay as they are. What was selected stays so.
 */
export function turnIntoBlocks(editor: Editor, blocks: Block[], kind: TurnInto) {
  const first = blocks[0]!;
  const last = blocks.at(-1)!;
  // A list is turned item by item: each becomes a quote or a callout of its own.
  const each = blocks.filter(canTurnInto).flatMap((b) => {
    if (!LISTS.includes(b.node.type.name)) return [b];
    const items: Block[] = [];
    b.node.forEach((node, offset) => items.push({ node, pos: b.pos + 1 + offset }));
    return items;
  });
  // From the last to the first, so that the places of the others hold.
  return each
    .reverse()
    .reduce((chain, b) => turnSteps(chain, b, kind), editor.chain().focus())
    .command(({ tr }) => {
      const $from = tr.doc.resolve(tr.mapping.map(first.node.isLeaf ? first.pos : first.pos + 1, 1));
      const $to = tr.doc.resolve(tr.mapping.map(last.pos + last.node.nodeSize - (last.node.isLeaf ? 0 : 1), -1));
      const depth = $from.sharedDepth($to.pos);
      selectBlocks(tr, $from.depth > depth ? $from.before(depth + 1) : $from.pos, $to.depth > depth ? $to.after(depth + 1) : $to.pos);
      return true;
    })
    .run();
}

/** A copy of the block that links don't point at, and that nobody has edited yet. */
function withoutIds(node: Node): Node {
  const attrs = { ...node.attrs };
  for (const k of ["blockId", "editedBy", "editedByName", "editedAt"]) if (k in attrs) attrs[k] = null;
  const content: Node[] = [];
  node.content.forEach((c) => content.push(c.isText ? c : withoutIds(c)));
  return node.type.create(attrs, content, node.marks);
}

export function duplicateBlock(editor: Editor, b: Block) {
  const after = b.pos + b.node.nodeSize;
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.insert(after, withoutIds(b.node));
      tr.setSelection(NodeSelection.create(tr.doc, after));
      return true;
    })
    .run();
}

export function deleteBlock(editor: Editor, b: Block) {
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.delete(b.pos, b.pos + b.node.nodeSize);
      return true;
    })
    .run();
}

/** Swaps the block with the one before (-1) or after (1) it, in the same parent. False when there is none. */
export function moveBlock(editor: Editor, b: Block, dir: -1 | 1): boolean {
  const $pos = editor.state.doc.resolve(b.pos);
  const index = $pos.index();
  const parent = $pos.parent;
  const other = dir === -1 ? (index > 0 ? parent.child(index - 1) : null) : index < parent.childCount - 1 ? parent.child(index + 1) : null;
  if (!other) return false;
  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      if (dir === -1) {
        const start = b.pos - other.nodeSize;
        tr.delete(b.pos, b.pos + b.node.nodeSize).insert(start, b.node);
        tr.setSelection(NodeSelection.create(tr.doc, start));
      } else {
        const end = b.pos + b.node.nodeSize;
        tr.delete(end, end + other.nodeSize).insert(b.pos, other);
        tr.setSelection(NodeSelection.create(tr.doc, b.pos + other.nodeSize));
      }
      return true;
    })
    .run();
}

/** The group of columns that a block is, or the innermost one it stands in. Null when there is none, or a single column in it. */
export function columnsAround(doc: Node, b: Block): Block | null {
  const isGroup = (node: Node) => node.type.name === "columns" && node.childCount > 1;
  if (isGroup(b.node)) return b;
  const $pos = doc.resolve(b.pos);
  for (let d = $pos.depth; d > 0; d--) if (isGroup($pos.node(d))) return { node: $pos.node(d), pos: $pos.before(d) };
  return null;
}

/** Whether a group of columns stays side by side on a phone, where columns else stand one under the other. */
export function setKeepRow(editor: Editor, columns: Block, keep: boolean) {
  editor.view.dispatch(editor.state.tr.setNodeAttribute(columns.pos, "keepRow", keep || null));
  editor.view.focus();
}

/** The block the selection is in (or the selected block): the top-level one, or the list item in a list. */
export function blockAtSelection(editor: Editor): Block | null {
  const sel = editor.state.selection;
  if (sel instanceof NodeSelection) return { node: sel.node, pos: sel.from };
  const $from = sel.$from;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if (n.type.name === "listItem" || n.type.name === "taskItem" || d === 1) return { node: n, pos: $from.before(d) };
  }
  return null;
}

/** Ctrl+D duplicates the block, Ctrl+Shift+↑/↓ moves it. */
export const BlockShortcuts = Extension.create({
  name: "blockShortcuts",
  addKeyboardShortcuts() {
    const run = (fn: (b: Block) => boolean | void) => () => {
      const b = blockAtSelection(this.editor);
      if (!b) return false;
      return fn(b) !== false;
    };
    return {
      "Mod-d": run((b) => duplicateBlock(this.editor, b)),
      "Mod-Shift-ArrowUp": run((b) => moveBlock(this.editor, b, -1)),
      "Mod-Shift-ArrowDown": run((b) => moveBlock(this.editor, b, 1)),
    };
  },
});

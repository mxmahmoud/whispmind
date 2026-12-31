import { Extension, type Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { focusOnOpen } from "../lib/mobile";
import type { Gone } from "../lib/trash";

/*
 * Lines of a page that hold nothing but a link to a page in the trash, as the line of a subpage does. They stay in the text as they were
 * written, so that they are links again as soon as the page is back; only how they are drawn is decided here. Several of them right after
 * each other are drawn as one, which opens. Whoever can neither restore the page nor write here doesn't see them.
 *
 * Each link asks for its page itself (PageLinkView) and tells what came of it here; the links in turn are told by a decoration how to
 * draw themselves. Nothing of this is in the document, nor in its undo history.
 */

/** From so many lines right after each other on, they are drawn as one. */
export const FOLDED_FROM = 3;

/** The pages that links of this editor lead to and that aren't there, and those whose folded lines somebody opened. */
interface Known {
  gone: ReadonlyMap<string, Gone>;
  open: ReadonlySet<string>;
}
type Change = { tell: ReadonlyMap<string, Gone | null> } | { open: boolean; pages: readonly string[] };

export const trashedLinesKey = new PluginKey<Known>("trashedLines");

export interface TrashedLine {
  from: number;
  to: number;
  pageId: string;
  gone: Gone;
}

/** What a link learns from its decoration. */
export interface TrashedLinkSpec {
  /** It is a line of its own. */
  ownLine: boolean;
  /** On the first of the lines that are drawn as one: how many these are. */
  folds: number;
  open: boolean;
  /** With `folds`: this person may restore all of them. */
  restorable: boolean;
  /** It is one of those that are drawn as one. */
  among: boolean;
  /** Whether this person may write here now. */
  editable: boolean;
}

/** What a link was told by its decoration, if there is one. */
export const linkSpecOf = (decorations: readonly unknown[]): TrashedLinkSpec | undefined =>
  decorations.map((one) => (one as { spec: Partial<TrashedLinkSpec> }).spec).find((spec): spec is TrashedLinkSpec => spec.ownLine !== undefined);
/** Whether two of these have a link draw itself in the same way. All are made anew with each letter that is typed. */
export function drawnAlike(one: TrashedLinkSpec | undefined, other: TrashedLinkSpec | undefined): boolean {
  if (!one || !other) return one === other;
  return (Object.keys(one) as (keyof TrashedLinkSpec)[]).every((key) => one[key] === other[key]);
}

/** A paragraph with only a link to a page, and maybe the space that "/page" leaves beside it: which page. */
function lineTo(node: Node): string | null {
  let pageId: string | null = null;
  let only = node.type.name === "paragraph";
  node.forEach((child) => {
    if (child.type.name === "pageLink" && pageId === null) pageId = child.attrs.pageId as string | null;
    else if (!child.isText || child.text!.trim()) only = false;
  });
  return only ? pageId : null;
}

/**
 * The lines that only lead to a page which isn't there, by those right after each other: in the trash, or deleted for good. Where the
 * server doesn't say why, a line stays as it is.
 */
export function trashedRuns(doc: Node, gone: Known["gone"]): TrashedLine[][] {
  const runs: TrashedLine[][] = [];
  if (gone.size)
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      const pageId = lineTo(node);
      const why = pageId === null ? undefined : gone.get(pageId);
      if (pageId === null || !why || why === "unknown") return false;
      const line = { from: pos, to: pos + node.nodeSize, pageId, gone: why };
      const last = runs.at(-1);
      if (last?.at(-1)!.to === pos && typeof last[0]!.gone === typeof why) last.push(line);
      else runs.push([line]);
      return false;
    });
  return runs;
}

const mayRestore = (gone: Gone) => typeof gone === "object" && gone.mayRestore;

/** The parts of lists, which go once nothing is left in them. In every other block an empty line stays: so it is in what the server exports (dead-lines.ts). */
const LIST_PARTS = new Set(["bulletList", "orderedList", "taskList", "listItem", "taskItem"]);
const ITEMS = new Set(["listItem", "taskItem"]);

/** Where these lines aren't drawn (`lines`: their places): the parts of lists that hold nothing else, and what stays in a block as its empty line. */
function emptied(doc: Node, lines: ReadonlySet<number>, mark: (node: Node, pos: number, what: "part" | "blank") => void) {
  if (!lines.size) return;
  const goes = (node: Node, pos: number): boolean => {
    if (node.isTextblock || !node.childCount) return lines.has(pos);
    const out: boolean[] = [];
    node.forEach((child, offset) => out.push(goes(child, pos + 1 + offset)));
    const all = !out.includes(false);
    if (all && LIST_PARTS.has(node.type.name)) {
      mark(node, pos, "part");
      return true;
    }
    if (all || (out[0] && ITEMS.has(node.type.name))) mark(node.firstChild!, pos + 1, "blank");
    return false;
  };
  doc.forEach((node, pos) => void goes(node, pos));
}

/** How the lines are drawn: not at all where this person can do nothing about them, and as one from FOLDED_FROM on, until somebody opens them. */
function draw(state: EditorState, { gone, open }: Known, editable: boolean): Decoration[] {
  const decorations: Decoration[] = [];
  const own = new Set<number>();
  /** Those that this person doesn't see. */
  const unseen = new Set<number>();
  for (const run of trashedRuns(state.doc, gone)) {
    const shown = run.filter((line) => editable || mayRestore(line.gone));
    const folds = shown.length >= FOLDED_FROM && typeof shown[0]!.gone === "object" ? shown.length : 0;
    const { from, to } = state.selection;
    // The cursor doesn't stand in a line that nobody sees: with the keys, or after a line below was deleted, it can come into one.
    const within = folds > 0 && from > shown[0]!.to && to < shown.at(-1)!.to;
    const isOpen = !folds || within || shown.some((line) => open.has(line.pageId));
    for (const line of run) {
      own.add(line.from);
      const at = shown.indexOf(line);
      if (at < 0) unseen.add(line.from);
      const drawn = at < 0 ? " trashed-line-out" : at > 0 && folds ? (isOpen ? " trashed-line-opened" : " trashed-line-folded") : "";
      decorations.push(Decoration.node(line.from, line.to, { class: `trashed-line${drawn}` }));
      const spec: TrashedLinkSpec = { ownLine: true, folds: at === 0 ? folds : 0, open: isOpen, restorable: at === 0 && folds > 0 && shown.every(({ gone }) => mayRestore(gone)), among: folds > 0, editable };
      state.doc.nodesBetween(line.from, line.to, (node, pos) => {
        if (node.type.name === "pageLink") decorations.push(Decoration.node(pos, pos + node.nodeSize, {}, spec));
      });
    }
  }
  // None of them is drawn on paper.
  for (const [lines, out] of [[own, ""], [unseen, "-out"]] as const) {
    emptied(state.doc, lines, (node, pos, what) => decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: `trashed-${what}${out}` })));
  }
  // Links within a text only have to know whether they can be taken out.
  state.doc.descendants((node, pos) => {
    if (node.isTextblock) return !own.has(pos);
    if (node.type.name !== "pageLink" || !gone.has(node.attrs.pageId as string)) return true;
    const spec: TrashedLinkSpec = { ownLine: false, folds: 0, open: true, restorable: false, among: false, editable };
    decorations.push(Decoration.node(pos, pos + node.nodeSize, {}, spec));
    return false;
  });
  return decorations;
}

export const TrashedLines = Extension.create({
  name: "trashedLines",
  addProseMirrorPlugins() {
    const editor = this.editor;
    let drawn: { state: EditorState; editable: boolean; decorations: DecorationSet } | null = null;
    return [
      new Plugin<Known>({
        key: trashedLinesKey,
        state: {
          init: () => ({ gone: new Map(), open: new Set() }),
          apply(tr, known) {
            const change = tr.getMeta(trashedLinesKey) as Change | undefined;
            if (!change) return known;
            if ("tell" in change) {
              const gone = new Map(known.gone);
              for (const [pageId, why] of change.tell) if (why) gone.set(pageId, why);
              else gone.delete(pageId);
              return { ...known, gone };
            }
            const open = new Set(known.open);
            for (const pageId of change.pages) if (change.open) open.add(pageId);
            else open.delete(pageId);
            return { ...known, open };
          },
        },
        props: {
          decorations(state) {
            const known = trashedLinesKey.getState(state)!;
            // On nearly every page.
            if (!known.gone.size) return null;
            const editable = editor.isEditable;
            if (drawn?.state !== state || drawn.editable !== editable) drawn = { state, editable, decorations: DecorationSet.create(state.doc, draw(state, known, editable)) };
            return drawn.decorations;
          },
        },
      }),
    ];
  },
});

/** The run of lines that holds the link at this place. */
export function runAt(state: EditorState, pos: number): TrashedLine[] {
  const known = trashedLinesKey.getState(state);
  return (known && trashedRuns(state.doc, known.gone).find((run) => run.some(({ from, to }) => from < pos && pos < to))) ?? [];
}

const change = (editor: Editor, what: Change) => editor.view.dispatch(editor.state.tr.setMeta(trashedLinesKey, what).setMeta("addToHistory", false));

/** What links have learned of their pages since the last time it was told, by their editor. */
const waiting = new WeakMap<Editor, Map<string, Gone | null>>();
/** From so many links on that lead nowhere, the next ones are told of together after a while: one ms for each of these, and no more than that. */
const MANY = 50;
const MOST_MS = 1000;
/**
 * A link tells what the server said of its page (null: it is there). Told a moment later and all together: a link that draws itself may do
 * so while the editor is at work. Each time all lines are looked at anew, so on a page with thousands of such links that comes less often.
 */
export function tellGone(editor: Editor, pageId: string, gone: Gone | null) {
  const soon = waiting.get(editor);
  if (soon) return void soon.set(pageId, gone);
  waiting.set(editor, new Map([[pageId, gone]]));
  const tell = () => {
    const told = waiting.get(editor)!;
    waiting.delete(editor);
    if (editor.isDestroyed) return;
    const known = trashedLinesKey.getState(editor.state);
    const news = [...told].filter(([id, why]) => (known?.gone.get(id) ?? null) !== why);
    if (known && news.length) change(editor, { tell: new Map(news) });
  };
  const many = trashedLinesKey.getState(editor.state)?.gone.size ?? 0;
  if (many < MANY) queueMicrotask(tell);
  else setTimeout(tell, Math.min(many, MOST_MS));
}

export const openLines = (editor: Editor, lines: readonly TrashedLine[], open: boolean) => change(editor, { open, pages: lines.map(({ pageId }) => pageId) });

/** Takes these lines out of the text, as an edit like any other. An item of a list goes with the only line in it. */
export function removeLines(editor: Editor, lines: readonly TrashedLine[]) {
  const { tr, doc } = editor.state;
  for (const { from, to } of [...lines].reverse()) {
    if (/^(list|task)Item$/.test(doc.resolve(from).parent.type.name)) tr.deleteRange(from, to);
    else tr.delete(from, to);
  }
  editor.view.dispatch(tr);
  // So that Ctrl+Z brings them back, also when the cursor wasn't in the text before.
  if (focusOnOpen()) editor.view.focus();
}

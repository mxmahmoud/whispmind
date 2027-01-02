import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import type { Middleware } from "@floating-ui/dom";
import type { Transaction } from "@tiptap/pm/state";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  Columns2,
  ClipboardCopy,
  ChevronLeft,
  ChevronRight,
  Code,
  Copy,
  CornerUpRight,
  FileX,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Lightbulb,
  Link,
  List,
  ListOrdered,
  MessageSquare,
  Palette,
  Plus,
  Quote,
  Repeat,
  Repeat2,
  SlidersHorizontal,
  SmilePlus,
  Table,
  Text,
  Trash2,
  RefreshCw,
  Scissors,
  Unlink,
} from "lucide-react";
import { OPTION_COLORS, TASK_REPEAT_CHOICES, blockAttachmentId, parseTaskRepeat, t, type MessageKey, type OptionColor, type PageSummary } from "@whispmind/shared";
import { Popover } from "../database/Popover";
import { controlKey, isMac, shiftKey } from "../lib/keys";
import { editedLabel } from "../components/EditedAt";
import { copyText } from "../lib/browser";
import { deleteFile } from "../lib/deleteFile";
import { canTurnInto, columnsAround, currentKindOf, deleteBlock, duplicateBlock, moveBlock, selectText, setKeepRow, stillThere, turnInto, turnIntoBlocks, type Block, type TurnInto } from "./blockActions";
import { canColor, ensureBlockId, lastEdit, setBlockColor, type BlockColor } from "./blockAttrs";
import { calloutAround, calloutIconBox, pickCalloutIcon } from "./calloutIcon";
import { setTaskRepeat, taskRepeatLabel } from "./taskRepeat";
import { TaskRepeatDialog } from "./TaskRepeatDialog";
import { turnIntoSimpleTable } from "./simpleTable";
import { canTurnIntoSynced, copySyncedBlock, turnIntoSynced, unsyncBlock } from "./syncedBlock";
import { blockRange, blocksIn, deleteRange, duplicateRange, extendTo, moveRange, selectBlocks, textSelectionBlocks, type BlockRange } from "./blockSelection";
import { forInputMethod, showAlert } from "../lib/confirm";
import { normalize } from "../lib/actions";
import { nestedHandles } from "./handleTargets";
import { MoveBlocksDialog } from "./MoveBlocksDialog";
import { dirFor, inlineKey, inlineSign, isRtl } from "../lib/direction";

/**
 * The handles shown left of the block under the mouse: "+" adds a block below it (the "/" menu opens),
 * and the dots move it by dragging, or open the block's menu with a click.
 */
export function BlockHandle({
  editor,
  pageId,
  spacePages,
  onComment,
  personName,
  canDeleteFiles,
}: {
  editor: Editor;
  pageId: string;
  /** The pages of its space, for "Move to…". */
  spacePages: () => PageSummary[];
  onComment?: () => void;
  /** Today's name of someone, from their id (the one kept in the block may be older). */
  personName?: (id: string) => string | undefined;
  /** "Delete file" in the menu of file blocks (not for guests, whom the server refuses). */
  canDeleteFiles?: boolean;
}) {
  const current = useRef<Block | null>(null);
  const grip = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{
    block: Block;
    anchor: HTMLElement;
    /** The selected blocks, when this one is among several. */
    group?: BlockRange;
  } | null>(null);
  // The "Custom…" repeat of a to-do, at its position.
  const [repeating, setRepeating] = useState<{ pos: number; repeat: string | null } | null>(null);
  // The blocks that "Move to…" asks a page for.
  const [moving, setMoving] = useState<{ from: number; to: number } | null>(null);
  useEffect(() => {
    editor.storage.handleTargets.shown = current;
  }, [editor]);

  function addBelow() {
    const block = current.current;
    if (!block) return;
    const { node, pos } = block;
    // An empty line takes the "/" itself.
    if (node.type.name === "paragraph" && node.content.size === 0) {
      editor
        .chain()
        .focus()
        .insertContentAt(pos + 1, "/")
        .run();
      return;
    }
    const after = pos + node.nodeSize;
    editor
      .chain()
      .focus()
      .insertContentAt(after, {
        type: "paragraph",
        content: [{ type: "text", text: "/" }],
      })
      .setTextSelection(after + 2)
      .run();
  }

  function openMenu(e: React.MouseEvent) {
    const block = current.current;
    if (!block || !grip.current) return;
    const sel = editor.state.selection;
    // Shift+click: the block joins the selected ones (or is selected alone).
    if (e.shiftKey) {
      const next = extendTo(editor.state.doc, sel, block.pos + 1);
      const { tr } = editor.state;
      if (next) tr.setSelection(next);
      else selectBlocks(tr, block.pos, block.pos + block.node.nodeSize);
      editor.view.dispatch(tr);
      editor.view.focus();
      return;
    }
    // Text marked across several blocks, this one among them, selects those.
    const across = textSelectionBlocks(editor.state.doc, sel);
    if (across && block.pos >= across.from && block.pos + block.node.nodeSize <= across.to) editor.view.dispatch(editor.state.tr.setSelection(across));
    // One of several selected blocks: the menu acts on all of them.
    const range = blockRange(editor.state.selection);
    const group =
      range && block.pos >= range.from && block.pos + block.node.nodeSize <= range.to && blocksIn(editor.state.doc, range).length > 1 ? range : undefined;
    // Not focused: the menu's search takes the keys (the editor's focus would come back a frame later).
    if (!group) editor.commands.setNodeSelection(block.pos);
    // A fixed spot: the handle moves away with the mouse.
    const r = grip.current.getBoundingClientRect();
    const anchor = {
      getBoundingClientRect: () => r,
      contains: () => false,
    } as unknown as HTMLElement;
    setMenu({ block, anchor, group });
  }

  // The handle goes left of what is drawn before a block's text: a list's bullet or number, a callout's emoji. Right of it in a
  // right-to-left interface.
  const position = useMemo(() => ({ placement: isRtl() ? ("right-start" as const) : ("left-start" as const), strategy: "absolute" as const, middleware: [clearMarkers(editor, current)] }), [editor]);

  const [nested] = useState(nestedHandles);

  const button = "flex h-6 w-6 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800";
  return (
    <>
      <DragHandle editor={editor} nested={nested} computePositionConfig={position} onNodeChange={({ node, pos }) => (current.current = node ? { node, pos } : null)}>
        <div className="nt-block-handle flex items-center pe-1" data-block-handle>
          <button type="button" className={button} onClick={addBelow} title={t("editor.addBelow")} aria-label={t("editor.addBelow")}>
            <Plus size={16} />
          </button>
          <div
            ref={grip}
            role="button"
            tabIndex={-1}
            aria-haspopup="menu"
            className={`${button} cursor-grab active:cursor-grabbing`}
            title={t("editor.dragBlock")}
            aria-label={t("editor.dragBlock")}
            onClick={openMenu}
            data-block-grip
          >
            <GripVertical size={16} />
          </div>
        </div>
      </DragHandle>
      {menu && (
        <BlockMenu
          editor={editor}
          pageId={pageId}
          block={menu.block}
          group={menu.group}
          anchor={menu.anchor}
          onComment={onComment}
          personName={personName}
          canDeleteFiles={canDeleteFiles}
          onCustomRepeat={(pos, repeat) => setRepeating({ pos, repeat })}
          onMoveTo={setMoving}
          onClose={() => {
            // Several blocks: still selected, the keys (Ctrl+C, Delete…) go on acting on them.
            if (menu.group && !editor.isDestroyed) editor.view.focus();
            setMenu(null);
          }}
        />
      )}
      {moving && <MoveBlocksDialog editor={editor} pageId={pageId} pages={spacePages()} range={moving} onClose={() => setMoving(null)} />}
      {repeating && <TaskRepeatDialog initial={repeating.repeat} onSave={(r) => setTaskRepeat(editor, repeating.pos, r)} onClose={() => setRepeating(null)} />}
    </>
  );
}

/** The same blocks are still selected (the page may have changed under an open menu)? */
function sameGroup(editor: Editor, group: BlockRange): boolean {
  const now = blockRange(editor.state.selection);
  return !!now && now.from === group.from && now.to === group.to;
}

/**
 * Moves the handle left of what is drawn before the block's text, which it covered otherwise:
 * - the bullet or number of a list item: the browser draws it outside the item, in the list's left padding, so the handle
 *   placed against the item sat on it. It goes against the list's left edge instead (a to-do's box is inside its item).
 * - a callout's emoji: the blocks of a callout start right of it, so the handle of the one beside it (its first line,
 *   often empty) was drawn over it.
 * And beside a callout it goes down to its first line, whose handle it is too.
 *
 * A button that stands right of another one has its handle above it: on its left, it would cover the other one and the way to its settings.
 *
 * In a right-to-left interface the handles stand on the right: there it is all the other way round.
 */
function clearMarkers(editor: Editor, current: { current: Block | null }): Middleware {
  return {
    name: "clearMarkers",
    fn({ x, y, elements }) {
      const block = current.current;
      if (!block || editor.isDestroyed) return {};
      const dom = editor.view.nodeDOM(block.pos);
      if (!(dom instanceof HTMLElement)) return {};
      const ref = elements.reference.getBoundingClientRect();
      const before = dom.matches(".button-beside, .button-tile") ? dom.previousElementSibling?.getBoundingClientRect() : undefined;
      const rtl = isRtl();
      if (before && (rtl ? before.left >= ref.right : before.right <= ref.left) && before.bottom > ref.top) {
        const { width, height } = elements.floating.getBoundingClientRect();
        return { x: rtl ? x - width : x + width, y: y - height };
      }
      // Where the handle's right side goes (its left one in a right-to-left interface).
      const from = rtl ? ref.right : ref.left;
      let edge = from;
      const list = markerList(dom);
      if (list) edge = rtl ? Math.max(edge, list.getBoundingClientRect().right) : Math.min(edge, list.getBoundingClientRect().left);
      const callout = dom.parentElement?.closest<HTMLElement>(".callout");
      const icon = callout && calloutIconBox(callout);
      if (icon) {
        const width = elements.floating.getBoundingClientRect().width;
        const overlaps = ref.top < icon.bottom && (rtl ? edge < icon.right && edge + width > icon.left : edge - width < icon.right && edge > icon.left);
        if (overlaps) edge = rtl ? icon.right : icon.left;
      }
      const line = dom.matches(".callout") ? dom.firstElementChild?.getBoundingClientRect().top : undefined;
      return { x: x + edge - from, y: line === undefined ? y : y + line - ref.top };
    },
  };
}

/** The list of an item that has a bullet or a number drawn left of it (not a to-do, whose box is inside the item). */
function markerList(dom: HTMLElement): HTMLElement | null {
  if (dom.tagName !== "LI") return null;
  const list = dom.parentElement;
  if (!list || (list.tagName !== "UL" && list.tagName !== "OL") || list.dataset.type === "taskList") return null;
  return getComputedStyle(dom).listStyleType === "none" ? null : list;
}

/** Of blocks indented under another one, that one: the menu changes it alone, and moves, copies and deletes them all. */
const ownBlock = (b: Block): Block => (b.node.type.name === "nestedBlock" ? { node: b.node.firstChild!, pos: b.pos + 1 } : b);

type Sub = "turn" | "color" | "repeat";

interface Action {
  id: string;
  label: string;
  icon: ReactNode;
  keys?: string;
  danger?: boolean;
  checked?: boolean;
  /** Turned on and off with each press; `checked` says which it is. */
  toggle?: boolean;
  /** Other words that find it. */
  keywords?: string;
  /** Opens a submenu. */
  sub?: Sub;
  /** A heading above the item, in a submenu. */
  section?: string;
  run: () => void;
}

/** `keywords`: what finds them in English too, as in the "/" menu (commands.tsx). */
const KINDS: { kind: TurnInto; label: () => string; icon: ReactNode; keywords: string }[] = [
  { kind: "paragraph", label: () => t("command.text"), icon: <Text size={16} />, keywords: "text paragraph" },
  { kind: "h1", label: () => t("command.h1"), icon: <Heading1 size={16} />, keywords: "heading 1 h1 title" },
  { kind: "h2", label: () => t("command.h2"), icon: <Heading2 size={16} />, keywords: "heading 2 h2 title" },
  { kind: "h3", label: () => t("command.h3"), icon: <Heading3 size={16} />, keywords: "heading 3 h3 title" },
  { kind: "h4", label: () => t("command.h4"), icon: <Heading4 size={16} />, keywords: "heading 4 h4 title" },
  { kind: "bulletList", label: () => t("command.bullets"), icon: <List size={16} />, keywords: "bullet list ul" },
  { kind: "orderedList", label: () => t("command.numbers"), icon: <ListOrdered size={16} />, keywords: "numbered list ordered ol" },
  { kind: "taskList", label: () => t("command.todo"), icon: <CheckSquare size={16} />, keywords: "to-do list todo task checkbox" },
  { kind: "blockquote", label: () => t("command.quote"), icon: <Quote size={16} />, keywords: "quote blockquote" },
  { kind: "callout", label: () => t("command.callout"), icon: <Lightbulb size={16} />, keywords: "callout note info" },
  { kind: "codeBlock", label: () => t("command.code"), icon: <Code size={16} />, keywords: "code codeblock" },
];

/** The sample of a color in its menu: an "A" in the text color, or on the background color. */
function Swatch({ color }: { color: BlockColor | null }) {
  return (
    <span
      data-color={color ?? undefined}
      className="nt-swatch flex h-5 w-5 items-center justify-center rounded border border-neutral-200 text-xs font-semibold dark:border-neutral-700"
    >
      A
    </span>
  );
}

/**
 * The menu of a block (a click on its dots): turn into, color, icon (callouts), repeat (to-dos), side by side on a phone (columns),
 * copy link, duplicate, move to another page, move, comment, delete file (file blocks), delete.
 */
function BlockMenu({
  editor,
  pageId,
  block,
  group,
  anchor,
  onComment,
  personName,
  canDeleteFiles,
  onCustomRepeat,
  onMoveTo,
  onClose,
}: {
  editor: Editor;
  pageId: string;
  block: Block;
  group?: BlockRange;
  anchor: HTMLElement;
  onComment?: () => void;
  personName?: (id: string) => string | undefined;
  canDeleteFiles?: boolean;
  onCustomRepeat?: (pos: number, repeat: string | null) => void;
  onMoveTo: (range: { from: number; to: number }) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sub, setSub] = useState<Sub | null>(null);
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => search.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, []);
  const mod = isMac() ? "⌘" : `${controlKey()}+`;
  const shift = isMac() ? "⇧" : `${shiftKey()}+`;

  // The page changed under the menu (someone else's edit): it no longer points at the right block.
  useEffect(() => {
    const check = () => !(group ? sameGroup(editor, group) : stillThere(editor, block)) && onClose();
    editor.on("update", check);
    return () => {
      editor.off("update", check);
    };
  }, [editor, block, group, onClose]);

  const act = (fn: () => void) => () => {
    onClose();
    if (group ? sameGroup(editor, group) : stillThere(editor, block)) fn();
  };
  const open = (which: Sub) => () => (setSub(which), setActive(0), setQuery(""));
  const own = ownBlock(block);
  const all = group ? blocksIn(editor.state.doc, group).map(ownBlock) : [own];
  const turned = all.filter(canTurnInto);
  const kind = currentKindOf(turned);
  const fileId = group || !canDeleteFiles ? null : blockAttachmentId(block.node);
  const kinds: Action[] = turned.length
    ? KINDS.map((k) => ({
        id: `into-${k.kind}`,
        label: k.label(),
        icon: k.icon,
        keywords: k.keywords,
        checked: kind === k.kind,
        run: act(() => (group ? turnIntoBlocks(editor, all, k.kind) : turnInto(editor, own, k.kind))),
      }))
    : [];
  const color = (own.node.attrs.color as BlockColor | null) ?? null;
  // Of several blocks: those that take a color.
  const colored = group ? all.filter((b) => canColor(b.node)) : [own];
  const colorItem = (c: BlockColor | null, label: string, section?: string): Action => ({
    id: `color-${c ?? "none"}${section === t("block.background") ? "-bg" : ""}`,
    label,
    icon: <Swatch color={c} />,
    checked: color === c && (c !== null || section === t("block.textColor")),
    section,
    run: act(() => colored.forEach((b) => setBlockColor(editor, b.pos, c))),
  });
  const colorName = (c: OptionColor) => t(`color.${c}` as MessageKey);
  const colors: Action[] = (group ? colored.length > 0 : canColor(own.node))
    ? [
        colorItem(null, t("block.defaultColor"), t("block.textColor")),
        ...OPTION_COLORS.map((c) => colorItem(c, colorName(c))),
        colorItem(null, t("block.defaultBackground"), t("block.background")),
        ...OPTION_COLORS.map((c) => colorItem(`${c}-bg`, colorName(c))),
      ]
    : [];

  // The callout, or the one the block stands in: beside a callout's text, the handle is that of its paragraph.
  const callout = group ? null : block.node.type.name === "callout" ? block.pos : calloutAround(editor.state.doc.resolve(block.pos));

  // The group of columns, or the one the block stands in: in a column, the handle is that of the block there.
  const columns = group ? null : columnsAround(editor.state.doc, block);

  // A to-do, or a list of a single to-do (the handle can point at either).
  const task = group
    ? null
    : block.node.type.name === "taskItem"
      ? { node: block.node, pos: block.pos }
      : block.node.type.name === "taskList" && block.node.childCount === 1
        ? { node: block.node.firstChild!, pos: block.pos + 1 }
        : null;
  const repeat = task ? ((task.node.attrs.repeat as string | null) ?? null) : null;
  const repeats: Action[] = task
    ? [
        ...TASK_REPEAT_CHOICES.map((r) => ({
          id: `repeat-${r}`,
          label: taskRepeatLabel(parseTaskRepeat(r)!),
          icon: <Repeat size={16} />,
          checked: repeat === r,
          run: act(() => setTaskRepeat(editor, task.pos, r)),
        })),
        // A custom one: shown so it can be seen, and changed in its dialog.
        ...(repeat && !(TASK_REPEAT_CHOICES as readonly string[]).includes(repeat) && parseTaskRepeat(repeat)
          ? [
              {
                id: `repeat-${repeat}`,
                label: taskRepeatLabel(parseTaskRepeat(repeat)!),
                icon: <Repeat size={16} />,
                checked: true,
                run: act(() => onCustomRepeat?.(task.pos, repeat)),
              },
            ]
          : []),
        ...(onCustomRepeat
          ? [{ id: "repeat-custom", label: t("task.repeatCustom"), icon: <SlidersHorizontal size={16} />, run: act(() => onCustomRepeat(task.pos, repeat)) }]
          : []),
        { id: "repeat-none", label: t("task.repeatNone"), icon: <span />, checked: !repeat, run: act(() => setTaskRepeat(editor, task.pos, null)) },
      ]
    : [];

  const run = (make: (r: BlockRange) => Transaction | null) =>
    act(() => {
      const tr = group && make(group);
      if (tr) editor.view.dispatch(tr.scrollIntoView());
      editor.view.focus();
    });
  // The browser's own copy and cut, which the editor answers with the selected blocks.
  const clipboard = (command: "copy" | "cut") =>
    act(() => {
      editor.view.focus();
      document.execCommand(command);
    });
  const moveTo: Action = {
    id: "move-to",
    label: t("page.moveTo"),
    icon: <CornerUpRight size={16} />,
    keywords: "move to page",
    run: act(() => onMoveTo(group ?? { from: block.pos, to: block.pos + block.node.nodeSize })),
  };
  const groupActions: Action[] = [
    ...(kinds.length ? [{ id: "turn", label: t("block.turnInto"), icon: <Repeat2 size={16} />, sub: "turn" as const, run: open("turn") }] : []),
    ...(colors.length ? [{ id: "color", label: t("block.color"), icon: <Palette size={16} />, sub: "color" as const, run: open("color") }] : []),
    { id: "copy", label: t("block.copy"), icon: <ClipboardCopy size={16} />, keys: `${mod}C`, run: clipboard("copy") },
    { id: "cut", label: t("block.cut"), icon: <Scissors size={16} />, keys: `${mod}X`, run: clipboard("cut") },
    { id: "duplicate", label: t("block.duplicate"), icon: <Copy size={16} />, keys: `${mod}D`, run: run((r) => duplicateRange(editor.state, r)) },
    moveTo,
    { id: "up", label: t("block.moveUp"), icon: <ArrowUp size={16} />, keys: `${mod}${shift}↑`, run: run((r) => moveRange(editor.state, r, -1)) },
    { id: "down", label: t("block.moveDown"), icon: <ArrowDown size={16} />, keys: `${mod}${shift}↓`, run: run((r) => moveRange(editor.state, r, 1)) },
    {
      id: "delete",
      label: t("block.delete"),
      icon: <Trash2 size={16} />,
      keys: isMac() ? "⌫" : t("block.deleteKey"),
      danger: true,
      run: run((r) => deleteRange(editor.state, r)),
    },
  ];

  const actions: Action[] = group
    ? groupActions
    : [
        ...(kinds.length ? [{ id: "turn", label: t("block.turnInto"), icon: <Repeat2 size={16} />, sub: "turn" as const, run: open("turn") }] : []),
        ...(block.node.type.name === "databaseBlock" && block.node.attrs.pageId
          ? [{ id: "simple-table", label: t("block.simpleTable"), icon: <Table size={16} />, run: act(() => void turnIntoSimpleTable(editor, pageId, block).catch((err: Error) => void showAlert(err.message))) }]
          : []),
        ...(colors.length ? [{ id: "color", label: t("block.color"), icon: <Palette size={16} />, sub: "color" as const, run: open("color") }] : []),
        ...(callout !== null ? [{ id: "callout-icon", label: t("command.calloutIcon"), icon: <SmilePlus size={16} />, run: act(() => pickCalloutIcon(editor, callout)) }] : []),
        ...(repeats.length
          ? [
              {
                id: "repeat",
                label: t("task.repeat"),
                icon: <Repeat size={16} />,
                keys: parseTaskRepeat(repeat) ? taskRepeatLabel(parseTaskRepeat(repeat)!) : undefined,
                sub: "repeat" as const,
                run: open("repeat"),
              },
            ]
          : []),
        ...(columns
          ? [
              {
                id: "keep-row",
                label: t("block.keepRow"),
                icon: <Columns2 size={16} />,
                keywords: "columns phone mobile side by side",
                toggle: true,
                checked: !!columns.node.attrs.keepRow,
                run: act(() => setKeepRow(editor, columns, !columns.node.attrs.keepRow)),
              },
            ]
          : []),
        {
          id: "link",
          label: copied ? t("block.linkCopied") : t("block.copyLink"),
          icon: copied ? <Check size={16} /> : <Link size={16} />,
          run: () => {
            if (!stillThere(editor, block)) return onClose();
            const id = ensureBlockId(editor, block.pos);
            if (!id) return onClose();
            void copyText(`${window.location.origin}/page/${pageId}#block-${id}`).then((ok) => {
              if (!ok) return onClose();
              setCopied(true);
              window.setTimeout(onClose, 700);
            });
          },
        },
        ...(block.node.type.name === "syncedBlock" && block.node.attrs.sourceId
          ? [
              { id: "synced-copy", label: t("synced.copy"), icon: <Copy size={16} />, run: act(() => copySyncedBlock(editor, block.pos)) },
              {
                id: "synced-unsync",
                label: t("synced.unsync"),
                icon: <Unlink size={16} />,
                run: act(() => void unsyncBlock(editor, block.node, () => block.pos).catch((err: Error) => void showAlert(err.message))),
              },
            ]
          : canTurnIntoSynced(editor, block)
            ? [
                {
                  id: "synced-turn",
                  label: t("synced.turnInto"),
                  icon: <RefreshCw size={16} />,
                  run: act(() => void turnIntoSynced(editor, pageId, block).catch((err: Error) => void showAlert(`${t("synced.failed")} ${err.message}`))),
                },
              ]
            : []),
        { id: "duplicate", label: t("block.duplicate"), icon: <Copy size={16} />, keys: `${mod}D`, run: act(() => duplicateBlock(editor, block)) },
        moveTo,
        { id: "up", label: t("block.moveUp"), icon: <ArrowUp size={16} />, keys: `${mod}${shift}↑`, run: act(() => moveBlock(editor, block, -1)) },
        { id: "down", label: t("block.moveDown"), icon: <ArrowDown size={16} />, keys: `${mod}${shift}↓`, run: act(() => moveBlock(editor, block, 1)) },
        ...(onComment && block.node.textContent.trim()
          ? [
              {
                id: "comment",
                label: t("block.comment"),
                icon: <MessageSquare size={16} />,
                run: act(() => {
                  selectText(editor, block);
                  onComment();
                }),
              },
            ]
          : []),
        // An image, a video, a PDF, a sound or another file of this server: the file itself can go, with the block.
        ...(fileId
          ? [
              {
                id: "delete-file",
                label: t("block.deleteFile"),
                icon: <FileX size={16} />,
                danger: true,
                run: act(() => void deleteFile(fileId, pageId, { name: block.node.attrs.name as string | undefined, confirm: "block.deleteFileConfirm" })),
              },
            ]
          : []),
        {
          id: "delete",
          label: t("block.delete"),
          icon: <Trash2 size={16} />,
          keys: isMac() ? "⌫" : t("block.deleteKey"),
          danger: true,
          run: act(() => deleteBlock(editor, block)),
        },
      ];

  // Typing searches every action, those of the submenus included.
  const shown = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return sub === "turn" ? kinds : sub === "color" ? colors : sub === "repeat" ? repeats : actions;
    const prefixed = (list: Action[], prefix: string) => list.map((a) => ({ ...a, section: undefined, label: t("common.labelled", { label: prefix, value: a.label }) }));
    return [
      ...actions.filter((a) => !a.sub),
      ...prefixed(kinds, t("block.turnInto")),
      ...prefixed(colors.slice(0, OPTION_COLORS.length + 1), t("block.textColor")),
      ...prefixed(colors.slice(OPTION_COLORS.length + 1), t("block.background")),
      ...prefixed(repeats, t("task.repeat")),
    ].filter((a) => {
      // Every word, in any order: "blue back" finds "Background: Blue".
      const label = normalize(`${a.label} ${a.keywords ?? ""}`);
      return q.split(/\s+/).every((w) => label.includes(w));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sub, block, copied]);
  const index = Math.min(active, Math.max(0, shown.length - 1));
  const edit = group ? null : lastEdit(block.node);

  return (
    <Popover anchor={anchor} onClose={onClose} width={260}>
      <div
        role="menu"
        data-block-menu
        onKeyDown={(e) => {
          if (forInputMethod(e.nativeEvent)) return;
          const key = inlineKey(e.key, inlineSign(e.currentTarget));
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive((index + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % Math.max(1, shown.length));
          } else if (e.key === "Enter") {
            e.preventDefault();
            shown[index]?.run();
          } else if (key === "ArrowLeft" && sub && !query) {
            e.preventDefault();
            setSub(null);
          } else if (key === "ArrowRight" && shown[index]?.sub) {
            e.preventDefault();
            shown[index].run();
          }
        }}
      >
        {group && (
          <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-neutral-500" data-group-count>
            {t("block.selected", { count: blocksIn(editor.state.doc, group).length })}
          </p>
        )}
        <input
          ref={search}
          value={query}
          onChange={(e) => (setQuery(e.target.value), setActive(0))}
          placeholder={t("block.search")}
          aria-label={t("block.search")}
          className="mb-1 w-full rounded-md border border-neutral-200 bg-transparent px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700"
        />
        {sub && !query && (
          <button
            type="button"
            onClick={() => setSub(null)}
            className="flex w-full items-center gap-1 rounded px-2 py-1 text-start text-xs font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <ChevronLeft size={14} /> {sub === "turn" ? t("block.turnInto") : sub === "repeat" ? t("task.repeat") : t("block.color")}
          </button>
        )}
        <div className={sub === "color" && !query ? "max-h-80 overflow-y-auto" : undefined}>
          {shown.map((a, i) => (
            <div key={a.id}>
              {(a.id === "link" || a.id === "comment" || a.id === "delete" || (group && a.id === "copy")) && !query && (
                <div className="my-1 h-px bg-neutral-200 dark:bg-neutral-800" />
              )}
              {a.section && <p className="px-2 pt-2 pb-1 text-xs font-medium text-neutral-500">{a.section}</p>}
              <button
                type="button"
                role={a.toggle ? "menuitemcheckbox" : "menuitem"}
                aria-checked={a.toggle ? !!a.checked : undefined}
                onClick={a.run}
                onMouseEnter={() => setActive(i)}
                data-action={a.id}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-start ${i === index ? "bg-neutral-100 dark:bg-neutral-800" : ""} ${a.danger ? "text-red-600 dark:text-red-400" : ""}`}
              >
                <span className="flex w-5 shrink-0 justify-center text-neutral-500">{a.icon}</span>
                <span className="min-w-0 flex-1 break-words">{a.label}</span>
                {a.keys && <span dir={dirFor(a.keys) ?? "ltr"} className="shrink-0 text-xs text-neutral-400">{a.keys}</span>}
                {a.checked && <Check size={14} className="shrink-0 text-neutral-500" />}
                {a.sub && <ChevronRight size={14} className="shrink-0 text-neutral-400" />}
              </button>
            </div>
          ))}
        </div>
        {!shown.length && <p className="px-2 py-1.5 text-neutral-500">{t("block.noAction")}</p>}
        {edit && !sub && !query && (
          <div className="mt-1 border-t border-neutral-200 px-2 pt-2 pb-1 text-xs text-neutral-500 dark:border-neutral-800" data-block-edited>
            <p className="truncate">{t("block.editedBy", { name: (edit.by && personName?.(edit.by)) || edit.name || t("block.someone") })}</p>
            <p>{editedLabel(new Date(edit.at))}</p>
          </div>
        )}
      </div>
    </Popover>
  );
}

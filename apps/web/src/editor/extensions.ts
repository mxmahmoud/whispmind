import { getSchema, type AnyExtension, type JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { TaskList } from "@tiptap/extension-list";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import type { ClientPluginInfo } from "@whispmind/shared";
import { DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import {
  ButtonBlock,
  CalendarBlock,
  Callout,
  DateMention,
  Drawing,
  Column,
  Columns,
  DatabaseBlock,
  WIDGETS,
  WidgetCommands,
  FileAttachment,
  NestedBlock,
  PageLink,
  TableOfContents,
  Toggle,
  UserMention,
  Video,
  Audio,
} from "./nodes";
import { BlockMention } from "./blockMention";
import { pluginNodes } from "../plugins/nodes";
import { BlockAttributes } from "./blockAttrs";
import { HandleTargets } from "./handleTargets";
import { ColumnResize } from "./columnResize";
import { BlockDirection } from "./blockDirection";
import { LinkClicks } from "./linkClicks";
import { ImageViewer } from "./imageViewer";
import { WhispmindImage } from "./imageBlock";
import { Highlight, TextColor } from "./textColors";
import { WhispmindCodeBlock } from "./codeBlock";
import { MathBlock, MathInline } from "./mathNodes";
import { RepeatingTaskItem, TaskRepeatExtension } from "./taskRepeat";
import { SyncedBlock } from "./syncedBlock";
import { SelectionScroll } from "./selectionScroll";
import { WhispmindTableCell, WhispmindTableHeader } from "./tableCells";
import { TrashedLines } from "./trashedLines";
import { foreignIn, standIns } from "./foreignBlocks";
import { t } from "@whispmind/shared";
import { isRtl, type Dir } from "../lib/direction";

/** Whether PDFs show their pages in an editor: where its caller asks for it, never in public views. */
export function pdfPreview(opts: { pdfPreview?: boolean; publicToken?: string }): boolean {
  return !!opts.pdfPreview && !opts.publicToken;
}

/** What the app's own editor knows, without any plugin's blocks. Made once. */
let ownSchema: Schema | undefined;

/**
 * The extensions of a read-only view of `content`. With an unknown kind of block in it the whole view would stay empty: such blocks
 * are shown by stand-ins, as in a page (contentGuard.ts).
 */
export function viewExtensions(content: JSONContent, opts: Omit<Parameters<typeof baseExtensions>[0], "collaborative">): AnyExtension[] {
  const extensions = baseExtensions({ ...opts, collaborative: false });
  const schema = (ownSchema ??= getSchema(baseExtensions({ collaborative: false, plugins: [] })));
  const foreign = foreignIn(content, schema);
  for (const { name } of extensions) foreign.nodes.delete(name);
  return foreign.nodes.size || foreign.marks.size ? [...extensions, ...(standIns(foreign, schema) ?? [])] : extensions;
}

/** Extensions shared by the collaborative editor and the read-only public view. Keep both schemas identical. */
export function baseExtensions(opts: {
  collaborative: boolean;
  plugins: ClientPluginInfo[];
  pageLink?: Parameters<typeof PageLink.configure>[0];
  publicToken?: string;
  /** The page being edited, for calendar feeds. */
  pageId?: string;
  /** Opens a path of this site in the app, when a text link to it is clicked. */
  navigate?: (path: string) => void;
  /** Inside a synced block: the synced blocks it is in (see SyncedBlock). */
  syncedAncestors?: string[];
  /**
   * PDFs show their pages, with their highlights, where they are. Only where a page is read for itself: not in row
   * bodies, the history or public views.
   */
  pdfPreview?: boolean;
  /** The direction of a published page; without it a page stands as the interface does. */
  pageDir?: Dir;
}): AnyExtension[] {
  return [
    StarterKit.configure({
      // Yjs has its own undo history.
      undoRedo: opts.collaborative ? false : undefined,
      link: { openOnClick: !opts.collaborative, autolink: true, HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
      heading: { levels: [1, 2, 3, 4] },
      // Where a dragged block will land: drawn by .nt-dropcursor (index.css).
      dropcursor: { color: false, width: 3, class: "nt-dropcursor" },
      // Replaced below by the one with colours and a language menu.
      codeBlock: false,
      // A synced block ends with its last block, without the empty line pages keep at their end.
      ...(opts.syncedAncestors?.length ? { trailingNode: false as const } : {}),
    }),
    TextColor,
    Highlight,
    WhispmindCodeBlock,
    MathInline,
    MathBlock,
    TaskList,
    // What a screen reader says of the checkbox: the task itself, not an English sentence about it.
    RepeatingTaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => node.textContent || t("common.untitled") } }),
    TaskRepeatExtension,
    // Its columns are resized by their right edge only, which is the wrong one where they go to the left.
    TableKit.configure({ table: { resizable: !isRtl() }, tableCell: false, tableHeader: false }),
    WhispmindTableCell,
    WhispmindTableHeader,
    WhispmindImage,
    ImageViewer,
    Callout,
    Toggle,
    // Its placeholder is shown by CSS (the Placeholder extension only handles top-level blocks).
    DetailsSummary.configure({ HTMLAttributes: { "data-placeholder": t("toggle.placeholder") } }),
    DetailsContent,
    Columns,
    Column,
    NestedBlock,
    FileAttachment.configure({ preview: pdfPreview(opts) }),
    PageLink.configure(opts.pageLink ?? {}),
    BlockMention.configure({ live: !opts.publicToken, ...opts.pageLink }),
    // Visitors of a public page get no such lines (dead-lines.ts on the server).
    ...(opts.publicToken ? [] : [TrashedLines]),
    DateMention,
    UserMention,
    TableOfContents,
    DatabaseBlock.configure({ pageId: opts.pageId ?? null, publicToken: opts.publicToken ?? null }),
    CalendarBlock.configure({ pageId: opts.pageId ?? null, publicToken: opts.publicToken ?? null }),
    Drawing,
    ButtonBlock.configure({ pageId: opts.publicToken ? null : (opts.pageId ?? null) }),
    Video.configure({ pageId: opts.publicToken ? null : (opts.pageId ?? null) }),
    Audio.configure({ pageId: opts.publicToken ? null : (opts.pageId ?? null) }),
    SyncedBlock.configure({
      pageId: opts.publicToken ? null : (opts.pageId ?? null),
      ancestors: opts.syncedAncestors ?? [],
      // Its own editor shows PDFs as this one does.
      pdfPreview: pdfPreview(opts),
    }),
    ...WIDGETS.map((w) => w.configure({ publicToken: opts.publicToken ?? null, pageId: opts.publicToken ? null : (opts.pageId ?? null) })),
    WidgetCommands,
    ...pluginNodes(opts.plugins, opts.publicToken ? null : (opts.pageId ?? null)),
    BlockAttributes,
    HandleTargets,
    ColumnResize,
    SelectionScroll,
    BlockDirection.configure({ page: opts.pageDir ?? null }),
    // The read-only views keep the links' own behaviour (openOnClick above).
    ...(opts.collaborative ? [LinkClicks.configure({ navigate: opts.navigate ?? null })] : []),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === "heading" ? t("editor.headingPlaceholder") : t("editor.placeholder")),
      // Only top-level blocks: with includeChildren, placeholders stay on lines the cursor has left.
      showOnlyCurrent: true,
    }),
  ];
}

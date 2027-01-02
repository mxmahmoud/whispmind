import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { api, ApiError, useOnline } from "../lib/api";
import { connectionText, useLiveDocument, type LiveDocument } from "../lib/liveDocument";
import { useContentGuard } from "./contentGuard";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { Bold, Code, Italic, Link as LinkIcon, MessageSquarePlus, Strikethrough, Underline } from "lucide-react";
import type { GroupSummary, PageDetail, PageSummary, UserDirectoryEntry } from "@whispmind/shared";
import { markSaved } from "../lib/saved";
import { useSession } from "../lib/session";
import { keys, searchRowsToMention, useGroups, useRefreshPages, useUserDirectory } from "../lib/queries";
import { baseExtensions } from "./extensions";
import { createSuggestionExtension } from "./suggestion";
import { mentionItems, slashItems, type CommandContext } from "./commands";
import { insertFiles } from "./upload";
import { usePlugins } from "../plugins/registry";
import type { ClientPluginInfo } from "@whispmind/shared";
import { intlLocale, t } from "@whispmind/shared";
import { MobileToolbar } from "./MobileToolbar";
import { SelectionPanels } from "./selectionPanel";
import { menuPlaceIn } from "./selectionMenuPlace";
import { PluginSelectionButtons } from "../plugins/SelectionMenus";
import { EditorPanelSource } from "../plugins/PanelHost";
import { TextColorButton } from "./TextColorMenu";
import { addLink } from "./addLink";
import { BlockHandle } from "./BlockHandle";
import { CalloutIconMenu } from "./CalloutIconMenu";
import { BlockShortcuts } from "./blockActions";
import { BlockSelection, BlockSelectionKeys, blockRange } from "./blockSelection";
import { SelectionSync } from "./selectionSync";
import { MoveToPage } from "./moveToPage";
import { SharedDrag } from "./sharedDrag";
import { ReadOnlyDocument } from "./readOnlyDocument";
import { KeepUnknownWhole } from "./foreignBlocks";
import { BlockFlash, EditTracking, findBlock, findBlockById, findTaskByRank, flashBlock } from "./blockAttrs";
import { useIsTouch, useKeepEditorUnfocused } from "../lib/mobile";
import type { CommentThread } from "@whispmind/shared";
import { CommentHighlights, selectionAnchor, setCommentHighlights } from "../comments/highlights";
import type { DraftAnchor } from "../comments/CommentsPanel";
import { SkeletonLines } from "../components/Skeleton";
import { markNewPage } from "../lib/newPage";
import { clearOfHeader } from "../lib/pageHeader";

/** What the editor needs to show comments: the threads, the open one, and what to do on a click or a new comment. */
export interface EditorComments {
  threads: CommentThread[];
  active: string | null;
  canComment: boolean;
  onOpen: (threadId: string) => void;
  onComment: (draft: DraftAnchor) => void;
}

const COLORS = ["#e11d48", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#c026d3"];
export function colorFor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

interface Peer {
  clientId: number;
  name: string;
  color: string;
}

/**
 * Collaborative editor of a page body. Creates one Yjs document and connection per page.
 * The document is also kept in the browser (IndexedDB): the page opens and can be edited offline,
 * and the changes merge with everyone else's when the connection comes back. When the server ends the connection, the
 * page is read again, so that it shows what the person may still do (lib/liveDocument.ts).
 */
/** `onEmpty` hears whether the page has no content yet (to offer templates). */
export function PageEditor({
  page,
  canEdit,
  onEmpty,
  comments,
}: {
  page: PageDetail;
  canEdit: boolean;
  onEmpty?: (empty: boolean) => void;
  comments?: EditorComments;
}) {
  const live = useLiveDocument(page.id, {
    queryKey: keys.page(page.id),
    // Nobody opened the page by that: it isn't a visit.
    read: async (ask) => (await ask<{ page: PageDetail }>(`/pages/${page.id}?visit=false`)).page,
    canEdit,
  });
  const plugins = usePlugins();
  // The editor's schema needs the plugins' blocks: without them, their blocks would be dropped from the page.
  if (plugins.isError) return <p className="text-sm text-red-600">{t("editor.pluginsFailed")}</p>;
  if (!live || !plugins.data) return null;
  return (
    <CollabEditor
      key={page.id}
      page={page}
      canEdit={canEdit}
      onEmpty={onEmpty}
      comments={comments}
      live={live}
      plugins={plugins.data}
    />
  );
}

function CollabEditor({
  page,
  canEdit,
  onEmpty,
  comments,
  live: { doc, provider, local, connection, kept, notTaken, outdated },
  plugins,
}: {
  page: PageDetail;
  canEdit: boolean;
  onEmpty?: (empty: boolean) => void;
  comments?: EditorComments;
  live: LiveDocument;
  plugins: ClientPluginInfo[];
}) {
  const { user } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  // "/page" opens the subpage it makes, ready to be named, when the person chose so (read when the command runs).
  const nameNewPages = useRef(true);
  nameNewPages.current = user?.nameNewPages !== false;
  // Loaded ahead, for "@" mentions of people.
  useUserDirectory();
  useGroups(!!user && user.role !== "guest");
  const refreshPages = useRefreshPages();
  const [synced, setSynced] = useState(provider.isSynced);
  const [unsynced, setUnsynced] = useState(0);
  // "Saving…" only when it takes a while (a slow connection): a save is usually too quick to read.
  const [slowSave, setSlowSave] = useState(false);
  const saving = unsynced > 0;
  useEffect(() => {
    if (!saving) return setSlowSave(false);
    const timer = window.setTimeout(() => setSlowSave(true), 1500);
    return () => window.clearTimeout(timer);
  }, [saving]);
  // Shown in the page's top bar: "Saved", then "Edited at 14:32".
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving) markSaved(page.id, true);
    wasSaving.current = saving;
  }, [saving, page.id]);
  useEffect(() => {
    const onUpdate = (_: Uint8Array, origin: unknown) => {
      if (origin === provider && provider.isSynced) markSaved(page.id, false);
    };
    doc.on("update", onUpdate);
    return () => doc.off("update", onUpdate);
  }, [doc, provider, page.id]);
  // Whether this device already had the page: only then can it be edited before the server answers.
  const [hasLocal, setHasLocal] = useState<boolean | null>(null);
  useEffect(() => {
    void local.then(() => setHasLocal(doc.getXmlFragment("default").length > 0));
  }, [local, doc]);
  const [peers, setPeers] = useState<Peer[]>([]);
  const touch = useIsTouch();
  const commentsRef = useRef(comments);
  commentsRef.current = comments;

  useEffect(() => {
    const onSynced = () => setSynced(true);
    const onAwareness = ({ states }: { states: { clientId: number; user?: { name: string; color: string } }[] }) =>
      setPeers(states.filter((s) => s.clientId !== doc.clientID && s.user).map((s) => ({ clientId: s.clientId, name: s.user!.name, color: s.user!.color })));
    const onUnsynced = ({ number }: { number: number }) => setUnsynced(number);
    provider.on("synced", onSynced);
    provider.on("unsyncedChanges", onUnsynced);
    provider.on("awarenessChange", onAwareness);
    // What happened between the drawing of the editor and now.
    if (provider.isSynced) onSynced();
    return () => {
      provider.off("synced", onSynced);
      provider.off("unsyncedChanges", onUnsynced);
      provider.off("awarenessChange", onAwareness);
    };
  }, [provider, doc]);

  const ctx: CommandContext = useMemo(
    () => ({
      pageId: page.id,
      workspaceId: page.workspaceId,
      plugins,
      userId: user?.id ?? null,
      people: () => qc.getQueryData<UserDirectoryEntry[]>(keys.users) ?? [],
      groups: () => qc.getQueryData<GroupSummary[]>(keys.groups) ?? [],
      onPageCreated: async (pageId) => {
        await refreshPages();
        if (!pageId || !nameNewPages.current) return;
        // The link to it reaches the server before this page closes.
        for (let i = 0; i < 20 && provider.hasUnsyncedChanges; i++) await new Promise((r) => setTimeout(r, 50));
        markNewPage(pageId);
        navigateRef.current(`/page/${pageId}`);
      },
      searchRows: (query) => searchRowsToMention(qc, query),
      linkablePages: () => {
        const seen = new Map<string, PageSummary>();
        for (const [, data] of qc.getQueriesData<PageSummary[]>({ queryKey: ["pages"] })) data?.forEach((p) => seen.set(p.id, p));
        qc.getQueryData<PageSummary[]>(["shared"])?.forEach((p) => seen.set(p.id, p));
        return [...seen.values()];
      },
    }),
    [page.id, page.workspaceId, qc, refreshPages, plugins, user?.id, provider],
  );

  const guard = useContentGuard(doc, canEdit && !outdated, plugins);
  const editor = useEditor(
    {
      editable: canEdit,
      extensions: [
        ...guard.beside(baseExtensions({ collaborative: true, plugins, pageId: page.id, navigate: (path) => navigateRef.current(path), pdfPreview: true })),
        Collaboration.configure({ document: doc, ySyncOptions: guard.syncOptions }),
        CollaborationCaret.configure({ provider, user: { name: user?.name ?? "?", color: colorFor(user?.id ?? "") } }),
        createSuggestionExtension("slashCommands", "/", slashItems(ctx), t("editor.noCommand")),
        createSuggestionExtension("pageMentions", "@", mentionItems(ctx), t("editor.noPage")),
        CommentHighlights.configure({ onOpen: (id) => commentsRef.current?.onOpen(id) }),
        SelectionPanels,
        BlockShortcuts,
        BlockSelection,
        BlockSelectionKeys,
        MoveToPage.configure({ pageId: page.id }),
        SharedDrag,
        SelectionSync,
        BlockFlash,
        ReadOnlyDocument,
        KeepUnknownWhole,
        EditTracking.configure({ user: user ? { id: user.id, name: user.name } : null }),
      ],
      editorProps: {
        attributes: { class: "whispmind-content nootion-content", "aria-label": t("editor.content") },
        ...clearOfHeader(() => editorRef.current?.view.dom),
        handlePaste: (view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []);
          if (!files.length || !canEdit) return false;
          void insertFiles(editorRef.current!, page.id, files);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          const files = Array.from((event as DragEvent).dataTransfer?.files ?? []);
          if (moved || !files.length || !canEdit) return false;
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void insertFiles(editorRef.current!, page.id, files, pos);
          return true;
        },
      },
    },
    [doc, provider, guard.extra],
  );
  const editorRef = useMemo(() => ({ current: null as Editor | null }), []);
  editorRef.current = guard.editor.current = editor;
  // Image blocks offer "Comment" and open their threads from their badge.
  if (editor?.storage.image) {
    editor.storage.image.onComment = comments?.canComment ? (pos) => commentsRef.current && commentBlock(editor, pos, commentsRef.current) : null;
    editor.storage.image.openThread = comments ? (id) => commentsRef.current?.onOpen(id) : null;
  }

  // Offline, a page never opened on this device can't be edited: typing into an empty copy would duplicate its content
  // once merged with the server's.
  const online = useOnline();
  const editable = canEdit && !outdated && !guard.unreadable && (online || synced || hasLocal !== false);
  // Nothing to show yet (the server hasn't answered, and this device doesn't have the page): its lines to come.
  const waiting = !synced && hasLocal !== true && connection !== "down" && !outdated;
  const [blockGone, setBlockGone] = useState(false);
  const status =
    connectionText({ connection, synced, hasLocal, kept, canEdit, slowSave, notTaken, outdated, unreadable: guard.unreadable }) ??
    (blockGone ? { text: t("block.linkNotFound"), warning: true } : null);
  // On a phone the end of a compact page's title has no room for what stays: others on the page, or a warning. What comes and
  // goes ("Saving…") still stands over it: the text would jump under the hand of who is typing.
  const stays = peers.length > 0 || !!status?.warning;
  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // Highlights follow the threads, and wait for the server's copy, where their passages are.
  const threads = comments?.threads;
  const active = comments?.active ?? null;
  useEffect(() => {
    if (editor && synced) setCommentHighlights(editor, { threads: threads ?? [], active });
  }, [editor, synced, threads, active]);
  useEffect(() => {
    if (active) document.querySelector(`.whispmind-content [data-comment-thread="${active}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  // A tap on a block that is not text leaves the focus where it is, and the keyboard of a phone down.
  const keepUnfocused = useKeepEditorUnfocused();

  // A link to a block ("#block-…", or "#task-3" for the fourth to-do, from "Tasks"): the page scrolls to it once the
  // server's copy is in, and shows it for a moment. A block that isn't here (any more) is asked for, and followed to the page it is in. Not
  // in the panel at the side: there the address is that of the page beside.
  const { hash, pathname } = useLocation();
  const named = pathname === `/page/${page.id}`;
  useEffect(() => {
    const id = /^#block-([\w-]+)$/.exec(hash)?.[1];
    const task = /^#task-(\d+)$/.exec(hash)?.[1];
    if (!editor || !synced || (!id && task === undefined)) return;
    const pos = id ? findBlockById(editor.state.doc, id) : findTaskByRank(editor.state.doc, Number(task));
    if (pos !== null) return flashBlock(editor, pos);
    if (!id || !named) return;
    let over = false;
    let end: (() => void) | undefined;
    api<{ pageId: string; blockId: string; syncedId?: string }>(`/blocks/${encodeURIComponent(id)}/place?page=${page.id}`).then(
      (place) => {
        if (over) return;
        if (place.pageId !== page.id) return navigateRef.current(`/page/${place.pageId}#block-${id}`, { replace: true });
        const synced = place.syncedId ? findBlock(editor.state.doc, (n) => n.type.name === "syncedBlock" && n.attrs.sourceId === place.syncedId) : null;
        if (synced !== null) end = flashBlock(editor, synced);
      },
      (err: unknown) => {
        if (over || !(err instanceof ApiError) || err.status !== 404) return;
        setBlockGone(true);
        const timer = window.setTimeout(() => setBlockGone(false), 6000);
        end = () => (window.clearTimeout(timer), setBlockGone(false));
      },
    );
    return () => {
      over = true;
      end?.();
    };
  }, [editor, synced, hash, named, page.id]);

  useEffect(() => {
    if (!editor || !onEmpty) return;
    // Only once the server's copy is in: a page still loading looks empty.
    const report = () => synced && onEmpty(editor.isEmpty);
    report();
    editor.on("update", report);
    return () => {
      editor.off("update", report);
    };
  }, [editor, onEmpty, synced]);

  return (
    <div ref={keepUnfocused}>
      {/* On a compact page this line has no height of its own (see `stays`): it stands at the end of the title's. */}
      <div
        data-page-status
        className={`mb-2 flex h-6 items-center justify-end gap-2 text-xs text-neutral-400 compact:pointer-events-none compact:relative compact:z-10 compact:mb-0 compact:items-end compact:[&>*]:pointer-events-auto ${stays ? "compact:sm:h-0" : "compact:h-0"} ${status?.warning ? "compact:max-sm:h-auto compact:max-sm:min-h-6" : ""}`}
      >
        {peers.map((p) => (
          <span
            key={p.clientId}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white"
            style={{ background: p.color }}
            title={t("editor.presence", { name: p.name })}
          >
            {p.name.slice(0, 1).toLocaleUpperCase(intlLocale())}
          </span>
        ))}
        {status && (
          <span className={`compact:rounded compact:bg-white compact:px-1 compact:text-[13px] compact:leading-6 dark:compact:bg-neutral-900 ${status.warning ? "text-amber-600" : ""}`} title={status.help}>
            {status.text}
            {status.reload && <ReloadButton />}
          </span>
        )}
      </div>
      {/* On touch screens, formatting is in the bar above the keyboard, away from the system's selection menu. */}
      {editor && canEdit && !touch && (
        <FormatMenu editor={editor} pageId={page.id} onComment={comments?.canComment ? () => startComment(editor, comments) : undefined} />
      )}
      {/* People who may only comment, and phones, get a menu with just "Comment". */}
      {editor && comments?.canComment && (touch || !canEdit) && <CommentMenu editor={editor} onComment={() => startComment(editor, comments)} />}
      {editor && canEdit && touch && <MobileToolbar editor={editor} pageId={page.id} />}
      {/* The round buttons of plugins at the bottom right (the AI assistant's chat…) are the app shell's: this is what they know of the page. */}
      {editor && <EditorPanelSource editor={editor} pageId={page.id} title={page.title} canEdit={canEdit} />}
      {editor && canEdit && <TableMenu editor={editor} />}
      {editor && editable && <CalloutIconMenu editor={editor} />}
      {editor && editable && !touch && (
        <BlockHandle
          editor={editor}
          pageId={page.id}
          spacePages={() => ctx.linkablePages().filter((p) => p.workspaceId === page.workspaceId)}
          onComment={comments?.canComment ? () => startComment(editor, comments) : undefined}
          personName={(id) => qc.getQueryData<UserDirectoryEntry[]>(keys.users)?.find((u) => u.id === id)?.name}
          canDeleteFiles={user?.role !== "guest"}
        />
      )}
      {waiting && <SkeletonLines count={5} className="pt-1" />}
      {/* Shown once its content is there, fading in (the animation plays again when it stops being hidden). */}
      <EditorContent editor={editor} className={waiting ? "hidden" : "nt-fade"} />
    </div>
  );
}

/** Loads the app anew, as it is on the server by now. */
export function ReloadButton() {
  return (
    <button type="button" className="ms-2 font-medium underline touch:min-h-11 touch:px-2" onClick={() => window.location.reload()} data-reload>
      {t("editor.reload")}
    </button>
  );
}

export function startComment(editor: Editor, comments: Pick<EditorComments, "onComment">) {
  const draft = selectionAnchor(editor);
  if (!draft) return;
  // The passage stays marked as the one commented on. Its selection goes, and the menu at it with it: the menu would lie
  // over the page while the comment is written, and after that.
  const { tr, selection } = editor.state;
  editor.view.dispatch(tr.setSelection(Selection.near(selection.$to, -1)));
  comments.onComment(draft);
}

/** A comment on a whole block without text (an image): the block is picked, and named in the comment. */
function commentBlock(editor: Editor, pos: number, comments: EditorComments) {
  editor.chain().setNodeSelection(pos).run();
  const draft = selectionAnchor(editor);
  if (!draft) return;
  const caption = String(editor.state.doc.nodeAt(pos)?.attrs.caption ?? "").trim();
  comments.onComment({ ...draft, quote: caption ? `${t("image.quote")} · ${caption}` : t("image.quote") });
}

const bubbleShown = ({ editor: e, from, to }: { editor: Editor; from: number; to: number }) =>
  from !== to &&
  !(e.state.selection instanceof NodeSelection) &&
  !blockRange(e.state.selection) &&
  !e.isActive("image") &&
  !e.isActive("fileAttachment") &&
  !e.isActive("pageLink");

// The menus at a selection stand over the page's header (z-30): next to the first line below it, there is no other place.
function CommentMenu({ editor, onComment }: { editor: Editor; onComment: () => void }) {
  const place = useCallback(() => menuPlaceIn(editor), [editor]);
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={bubbleShown}
      getReferencedVirtualElement={place}
      className="nt-pop-up z-[35] flex items-center rounded-lg border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      <button
        className="flex items-center gap-1.5 rounded px-2 py-1 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
        onClick={onComment}
        data-comment-button
      >
        <MessageSquarePlus size={15} /> {t("comments.comment")}
      </button>
    </BubbleMenu>
  );
}

function FormatMenu({ editor, pageId, onComment }: { editor: Editor; pageId: string; onComment?: () => void }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      link: e.isActive("link"),
    }),
  });
  const place = useCallback(() => menuPlaceIn(editor), [editor]);
  const btn = (active: boolean) => `rounded p-1.5 ${active ? "bg-neutral-200 dark:bg-neutral-700" : "hover:bg-neutral-100 dark:hover:bg-neutral-800"}`;
  return (
    <BubbleMenu
      editor={editor}
      shouldShow={bubbleShown}
      getReferencedVirtualElement={place}
      className="nt-pop-up z-[35] flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
    >
      <button className={btn(state.bold)} onClick={() => editor.chain().focus().toggleBold().run()} title={t("editor.bold")}>
        <Bold size={15} />
      </button>
      <button className={btn(state.italic)} onClick={() => editor.chain().focus().toggleItalic().run()} title={t("editor.italic")}>
        <Italic size={15} />
      </button>
      <button className={btn(state.underline)} onClick={() => editor.chain().focus().toggleUnderline().run()} title={t("editor.underline")}>
        <Underline size={15} />
      </button>
      <button className={btn(state.strike)} onClick={() => editor.chain().focus().toggleStrike().run()} title={t("editor.strike")}>
        <Strikethrough size={15} />
      </button>
      <button className={btn(state.code)} onClick={() => editor.chain().focus().toggleCode().run()} title={t("editor.code")}>
        <Code size={15} />
      </button>
      <TextColorButton editor={editor} />
      <button
        className={btn(state.link)}
        title={t("editor.link")}
        onClick={() => {
          if (state.link) return editor.chain().focus().unsetLink().run();
          void addLink(editor);
        }}
      >
        <LinkIcon size={15} />
      </button>
      {onComment && (
        <>
          <span className="mx-0.5 h-5 w-px bg-neutral-200 dark:bg-neutral-700" />
          <button
            className="flex items-center gap-1 rounded px-1.5 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
            onClick={onComment}
            title={t("comments.comment")}
            data-comment-button
          >
            <MessageSquarePlus size={15} />
          </button>
        </>
      )}
      {/* Entries that plugins add (the AI assistant…). */}
      <PluginSelectionButtons editor={editor} pageId={pageId} />
    </BubbleMenu>
  );
}

function TableMenu({ editor }: { editor: Editor }) {
  const inTable = useEditorState({ editor, selector: ({ editor: e }) => e.isActive("table") });
  if (!inTable) return null;
  const b = "rounded px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800";
  return (
    <div className="sticky top-[var(--page-header-h,0px)] z-10 mb-2 flex flex-wrap gap-1 rounded-lg border border-neutral-200 bg-white p-1 text-xs shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
      <button className={b} onClick={() => editor.chain().focus().addRowAfter().run()}>
        + {t("editor.row")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().addColumnAfter().run()}>
        + {t("editor.column")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().deleteRow().run()}>
        − {t("editor.row")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().deleteColumn().run()}>
        − {t("editor.column")}
      </button>
      <button className={b} onClick={() => editor.chain().focus().toggleHeaderRow().run()}>
        {t("editor.header")}
      </button>
      <button className={`${b} text-red-600`} onClick={() => editor.chain().focus().deleteTable().run()}>
        {t("editor.deleteTable")}
      </button>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useMatch,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  LogOut,
  Plus,
  Settings,
  Share2,
  Trash2,
  Users,
  User,
  Download,
  Search,
  Star,
  X,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  FileUp,
} from "lucide-react";
import { createPortal } from "react-dom";
import { FileImportDialog } from "./FileImport";
import {
  disablePush,
  useReminderNotifications,
  useReminders,
} from "../lib/reminders";
import { useAppNotices } from "../lib/appNotices";
import { useCommentNotifications } from "../comments/queries";
import { t, type PageSummary, type WorkspaceSummary } from "@whispmind/shared";
import { controlKey } from "../lib/keys";
import { workspaceName } from "../lib/labels";
import { api, isOfflineError } from "../lib/api";
import {
  keys,
  useFavorites,
  useRefreshPages,
  useSharedPages,
  useWorkspacePages,
  useWorkspaces,
} from "../lib/queries";
import { useSession } from "../lib/session";
import { BrandLogo, useBranding } from "../lib/branding";
import { useUpdateStatus } from "./UpdateNotice";
import { WhatsNewDialog } from "./WhatsNew";
import { OnboardingTour } from "./OnboardingTour";
import { buildTree, pageTitle } from "../lib/tree";
import { foldSection, useSectionFolded } from "../lib/treeOpen";
import { DRAG_TYPE, FAVORITE_TYPE, PageTree } from "./PageTree";
import { TabBar, useTabsSync } from "./TabBar";
import { PendingSpaceMoveDialog, readDraggedSpace, type PendingSpaceMove } from "./SpaceMove";
import { Avatar } from "./Avatar";
import { Button, CancelButton, ErrorText, Field, Modal } from "./ui";
import { usePlugins } from "../plugins/registry";
import { SearchDialog, useSearchShortcut } from "./SearchDialog";
import { useAppActions } from "./appActions";
import { TemplateGalleryHost } from "./TemplateGallery";
import {
  captureShortcutLabel,
  QuickCaptureDialog,
  useCaptureShortcut,
} from "./QuickCapture";
import { MobileBar, SidebarLayout } from "./SidebarLayout";
import { SidebarShortcuts } from "./SidebarShortcuts";
import { journalShortcutLabel, useDailyNotes, useJournalShortcut, useOpenDailyNote } from "./Journal";
import { PeekProvider, RowPeek } from "./RowPeek";
import { askForPanel } from "../plugins/hostPages";
import { PanelHost } from "../plugins/PanelHost";
import { useIsTouch } from "../lib/mobile";
import { switchServer } from "../lib/whispmindApp";
import { SyncStatus } from "./SyncStatus";
import { markNewPage } from "../lib/newPage";
import { useLiveEvents } from "../lib/live";
import { PageGlyph } from "../lib/icons";
import { syncErrorText, useDesktopSync } from "../pages/SyncPage";
import { showAlert } from "../lib/confirm";
import { endVoice } from "../ai/voice/leaving";
import { dirFor } from "../lib/direction";

export function AppShell() {
  const { user, signOut } = useSession();
  // A guest only has the pages shared with them: no spaces, inbox, tasks, library or graph.
  const guest = user?.role === "guest";
  const branding = useBranding();
  const update = useUpdateStatus(user?.role === "admin").data;
  const updateWarning = !!update?.available && !update.dismissed;
  const workspaces = useWorkspaces();
  // Loaded ahead: page editors wait for the plugins' blocks before opening.
  usePlugins();
  useLiveEvents(!!user);
  useTabsSync(user?.id);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [searching, setSearching] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const touch = useIsTouch();
  // Pages have their own header, with the menu button.
  // Pages (and the home page) have their own header with the menu button.
  const onPageRoute = useMatch("/page/:id");
  const onHome = useMatch({ path: "/", end: true });
  const onPage = onPageRoute || onHome;
  useSearchShortcut(useCallback(() => setSearching(true), []));
  // The search lies over dialogs: left open, it would hide quick capture, which has the keyboard. For a guest nothing
  // opens, so the search stays.
  useCaptureShortcut(
    useCallback(() => {
      setCapturing(true);
      if (!guest) setSearching(false);
    }, [guest]),
  );
  const openDailyNote = useOpenDailyNote();
  // Daily notes are off until the person turns them on (My account, the palette or the guided tour).
  const dailyNotes = useDailyNotes().enabled;
  useJournalShortcut(useCallback(() => void (dailyNotes ? openDailyNote() : undefined), [dailyNotes, openDailyNote]));
  // "Capture" from the installed app's icon menu opens "/?capture". The shortcuts and widgets of the Android app also open
  // "/?search" and "/?panel=assistant". Any website can link there: so nothing is sent by it, and no microphone starts.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const [capture, search, panel] = [params.has("capture"), params.has("search") && !!onHome, onHome && params.get("panel")];
    if (!capture && !search && !panel) return;
    if (capture) setCapturing(true);
    if (search) setSearching(true);
    if (panel) askForPanel(panel);
    setParams((p) => (["capture", "search", "panel"].forEach((name) => p.delete(name)), p), { replace: true });
  }, [params, setParams, onHome]);
  useReminderNotifications();
  // Reminders due and unread mentions or replies.
  const { data: reminders, refetch: askReminders } = useReminders();
  const feed = useCommentNotifications().data;
  const due = (reminders?.filter((r) => r.due).length ?? 0) + (feed?.filter((n) => !n.read).length ?? 0);
  useAppNotices(user?.id, reminders, feed, askReminders);

  async function logout() {
    // At once: what follows may take a moment.
    endVoice();
    try {
      await signOut(async () => {
        // This device stops receiving the account's reminders.
        await disablePush().catch(() => {});
        await api("/auth/logout", { method: "POST" });
      });
    } catch (e) {
      if (!isOfflineError(e)) throw e;
      void showAlert(e.message);
    }
  }

  // In the apps for phones only.
  const toServers = switchServer();
  const syncLinks = useDesktopSync().data;
  const syncError = syncLinks?.find((l) => l.lastError)?.lastError;
  useAppActions({ capture: () => setCapturing(true), dailyNote: () => void openDailyNote(), newSpace: () => setCreatingWorkspace(true), hasSync: !!syncLinks });

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${isActive ? "bg-neutral-200/70 font-medium dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"}`;

  const branded = branding.customName || branding.logoUrl;
  const sidebar = (
    <>
      {/* The instance's own name and logo, once administrators set them ("Administration › Branding"). */}
      {branded && (
        <Link to="/" className="mx-2 mt-3 flex items-center gap-2 rounded-md px-2 py-1 md:me-(--beside-toggle)" data-sidebar-brand>
          <BrandLogo className="h-7 w-7 shrink-0 rounded" />
          <span className="min-w-0 leading-tight">
            <span dir={dirFor(branding.name)} className="block truncate text-[15px] font-bold tracking-tight">{branding.name}</span>
            {/* Whispmind stays credited under the instance's own name. */}
            <span className="block truncate text-[11px] text-neutral-400" data-powered-by>
              {t("branding.poweredBy")}
            </span>
          </span>
        </Link>
      )}
      <Link
        to="/account"
        title={t("account.title")}
        className={`m-2 flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60 ${branded ? "" : "md:me-(--beside-toggle)"}`}
      >
        <Avatar name={user?.name ?? ""} url={user?.avatarUrl} size={26} />
        <span dir={dirFor(user?.name)} className="truncate text-sm font-semibold">{user?.name}</span>
      </Link>
      <SyncStatus className="mx-3 mb-2 w-fit" />
      <button
        onClick={() => setSearching(true)}
        className="mx-2 mb-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-600 hover:bg-neutral-200/50 dark:text-neutral-400 dark:hover:bg-neutral-800/60"
      >
        <Search size={16} /> {t("search.button")}
        {!touch && (
          <kbd className="ms-auto rounded border border-neutral-300 px-1 font-sans text-[10px] text-neutral-400 dark:border-neutral-700">
            {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : `${controlKey()} K`}
          </kbd>
        )}
      </button>
      <SidebarShortcuts
        guest={guest}
        due={due}
        onCapture={() => setCapturing(true)}
        captureHint={
          !touch && (
            <kbd className="ms-auto rounded border border-neutral-300 px-1 font-sans text-[10px] text-neutral-400 dark:border-neutral-700">
              {captureShortcutLabel()}
            </kbd>
          )
        }
        dailyNote={
          dailyNotes
            ? {
                run: () => void openDailyNote(),
                hint: !touch && (
                  <kbd className="ms-auto rounded border border-neutral-300 px-1 font-sans text-[10px] text-neutral-400 dark:border-neutral-700">
                    {journalShortcutLabel()}
                  </kbd>
                ),
              }
            : null
        }
      />
      <nav className="flex-1 space-y-5 px-2 py-2 md:overflow-y-auto">
        <FavoritesSection />
        {workspaces.data?.map((ws) => (
          <WorkspaceSection key={ws.id} workspace={ws} />
        ))}
        <SharedSection />
        {!guest && (
          <button
            onClick={() => setCreatingWorkspace(true)}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-500 hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
          >
            <Plus size={16} /> {t("workspace.new")}
          </button>
        )}
      </nav>
      <div className="space-y-0.5 border-t border-neutral-200 p-2 dark:border-neutral-800">
        {!guest && (
          <NavLink to="/trash" className={linkClass}>
            <Trash2 size={16} /> {t("trash.title")}
          </NavLink>
        )}
        {syncLinks && (
          <NavLink to="/sync" className={linkClass}>
            <RefreshCw size={16} /> {t("sync.title")}
            {syncError && (
              <span className="ms-auto text-amber-500" title={syncErrorText(syncError)} data-sync-warning>
                <AlertTriangle size={14} aria-label={syncErrorText(syncError)} />
              </span>
            )}
          </NavLink>
        )}
        <NavLink to="/account" className={linkClass}>
          <User size={16} /> {t("account.title")}
        </NavLink>
        {user?.role === "admin" && (
          <NavLink to="/admin" className={linkClass}>
            <Settings size={16} /> {t("admin.title")}
            {updateWarning && (
              <span
                className="ms-auto text-amber-500"
                title={t("update.available", {
                  version: update!.latest!.version,
                })}
                data-update-warning
              >
                <AlertTriangle
                  size={14}
                  aria-label={t("update.available", {
                    version: update!.latest!.version,
                  })}
                />
              </span>
            )}
          </NavLink>
        )}
        {toServers && (
          <button
            onClick={toServers}
            className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
            data-switch-server
          >
            <ArrowLeftRight size={16} className="shrink-0" />
            <span className="whitespace-nowrap">{t("auth.switchServer")}</span>
          </button>
        )}
        <button
          onClick={logout}
          className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"
        >
          <LogOut size={16} className="shrink-0" />
          <span className="whitespace-nowrap">{t("auth.logout")}</span>
        </button>
      </div>
    </>
  );

  return (
    <PeekProvider value={true}>
      <SidebarLayout sidebar={sidebar} top={<TabBar />}>
        {!onPage && (
          <MobileBar>
            <SyncStatus className="me-1" />
            <button
              onClick={() => setSearching(true)}
              aria-label={t("search.button")}
              className="rounded-md p-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <Search size={20} />
            </button>
          </MobileBar>
        )}
        <Outlet />
        <RowPeek />
        <PanelHost touch={touch} />
        {creatingWorkspace && (
          <CreateWorkspaceDialog onClose={() => setCreatingWorkspace(false)} />
        )}
        {searching && <SearchDialog onClose={() => setSearching(false)} />}
        <WhatsNewDialog hold={searching} />
        <OnboardingTour />
        <TemplateGalleryHost />
        {capturing && !guest && <QuickCaptureDialog onClose={() => setCapturing(false)} />}
      </SidebarLayout>
    </PeekProvider>
  );
}

/** The name of a section of the sidebar, which folds away what is below it, and its buttons. */
function SectionHeader({
  section,
  icon,
  label,
  children,
}: {
  /** What it is kept under (lib/treeOpen.ts). */
  section: string;
  icon: React.ReactNode;
  label: string;
  children?: React.ReactNode;
}) {
  const folded = useSectionFolded(section);
  const Chevron = folded ? ChevronRight : ChevronDown;
  return (
    <div className="group flex items-center justify-between gap-1 pb-1 pe-2">
      <button
        onClick={() => foldSection(section, !folded)}
        aria-expanded={!folded}
        className="flex min-w-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium uppercase tracking-wide text-neutral-500 hover:bg-neutral-200/50 touch:min-h-11 dark:hover:bg-neutral-800/60"
        data-section={section}
      >
        <Chevron size={12} className="shrink-0" />
        <span className="shrink-0">{icon}</span>
        <span dir={dirFor(label)} className="truncate">{label}</span>
      </button>
      <span className="flex items-center gap-0.5">{children}</span>
    </div>
  );
}

function WorkspaceSection({ workspace }: { workspace: WorkspaceSummary }) {
  const pages = useWorkspacePages(workspace.id);
  const navigate = useNavigate();
  const refresh = useRefreshPages();
  const canEdit = workspace.role === "owner" || workspace.role === "editor";
  // A page dropped on the space's name goes to its top level, at the end; from another space, once confirmed.
  const [dropping, setDropping] = useState(false);
  const [pending, setPending] = useState<PendingSpaceMove | null>(null);
  const [importing, setImporting] = useState(false);
  const section = `space:${workspace.id}`;
  const folded = useSectionFolded(section);

  async function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDropping(false);
    const id = e.dataTransfer.getData(DRAG_TYPE);
    if (!id) return;
    const source = readDraggedSpace(e.dataTransfer);
    if (source && source.workspaceId !== workspace.id) {
      setPending({ page: { id, title: source.title, workspaceId: source.workspaceId }, to: workspace.id, parentId: null });
      return;
    }
    await api(`/pages/${id}/move`, { method: "POST", body: { parentId: null } }).catch((err: Error) => void showAlert(err.message));
    await refresh();
  }

  async function addPage() {
    const res = await api<{ page: PageSummary }>("/pages", {
      method: "POST",
      body: { workspaceId: workspace.id, parentId: null, title: "" },
    });
    await refresh();
    foldSection(section, false);
    markNewPage(res.page.id);
    navigate(`/page/${res.page.id}`);
  }

  const iconBtn =
    "rounded p-0.5 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-neutral-800";
  return (
    <div>
      <div
        className={`rounded-md ${dropping ? "bg-blue-100 dark:bg-blue-950" : ""}`}
        data-space-drop={workspace.id}
        onDragOver={(e) => {
          if (!canEdit || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={onDrop}
      >
      <SectionHeader
        section={section}
        icon={
          workspace.kind === "personal" ? (
            <User size={12} />
          ) : (
            <Users size={12} />
          )
        }
        label={workspaceName(workspace)}
      >
        {workspace.kind === "shared" && (
          <Link
            to={`/workspace/${workspace.id}`}
            className={iconBtn}
            title={t("workspace.settings")}
          >
            <Settings size={13} />
          </Link>
        )}
        <a
          href={`/api/workspaces/${workspace.id}/export`}
          download
          className={iconBtn}
          title={t("workspace.export")}
        >
          <Download size={13} />
        </a>
        {canEdit && (
          <button onClick={() => setImporting(true)} className={iconBtn} title={t("fileImport.menu")} aria-label={t("fileImport.menu")} data-space-import>
            <FileUp size={13} />
          </button>
        )}
        {canEdit && (
          <button onClick={addPage} className={iconBtn} title={t("page.new")}>
            <Plus size={14} />
          </button>
        )}
      </SectionHeader>
      </div>
      {pending && <PendingSpaceMoveDialog move={pending} onClose={() => setPending(null)} />}
      {importing && createPortal(<FileImportDialog workspaceId={workspace.id} onClose={() => setImporting(false)} />, document.body)}
      {pages.data && !folded && (
        <PageTree
          nodes={buildTree(pages.data)}
          all={pages.data}
          workspaceId={workspace.id}
          editable={canEdit}
        />
      )}
    </div>
  );
}

/** Starred pages, in the user's order: rows are dragged to reorder, and a page dragged from a tree is starred where it lands. */
function FavoritesSection() {
  const favorites = useFavorites();
  const qc = useQueryClient();
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null);
  // Not dragged on touch screens, where a tap that moves a little would start a drag instead of opening the page.
  const touch = useIsTouch();
  const folded = useSectionFolded("favorites");
  const pages = favorites.data ?? [];
  if (!pages.length) return null;

  async function unstar(id: string) {
    qc.setQueryData<PageSummary[]>(keys.favorites, (old) =>
      old?.filter((p) => p.id !== id),
    );
    await api(`/favorites/${id}`, { method: "DELETE" }).catch(() => {});
    await qc.invalidateQueries({ queryKey: keys.favorites });
  }

  async function onDrop(e: React.DragEvent, target: string) {
    e.preventDefault();
    const box = e.currentTarget.getBoundingClientRect();
    const after = e.clientY > box.top + box.height / 2;
    setDrop(null);
    const moved =
      e.dataTransfer.getData(FAVORITE_TYPE) ||
      e.dataTransfer.getData(DRAG_TYPE);
    if (!moved || moved === target) return;
    try {
      if (!pages.some((p) => p.id === moved))
        await api(`/favorites/${moved}`, { method: "PUT" });
      const ids = pages.map((p) => p.id).filter((id) => id !== moved);
      ids.splice(ids.indexOf(target) + (after ? 1 : 0), 0, moved);
      await saveOrder(ids);
    } catch {
      // Offline or no longer readable: the server's order comes back below.
    }
    await qc.invalidateQueries({ queryKey: keys.favorites });
  }

  /** Shown at once, then kept by the server. */
  async function saveOrder(ids: string[]) {
    const byId = new Map(pages.map((p) => [p.id, p]));
    qc.setQueryData<PageSummary[]>(keys.favorites, (old) =>
      old ? ids.flatMap((id) => byId.get(id) ?? []) : old,
    );
    await api("/favorites/order", { method: "POST", body: { pageIds: ids } });
  }

  /** The arrows of touch screens, where favorites are not dragged: one place up or down. */
  async function shift(id: string, by: -1 | 1) {
    const ids = pages.map((p) => p.id);
    const from = ids.indexOf(id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    try {
      await saveOrder(ids);
    } catch {
      // Offline: the server's order comes back below.
    }
    await qc.invalidateQueries({ queryKey: keys.favorites });
  }

  return (
    <div>
      <SectionHeader section="favorites" icon={<Star size={12} />} label={t("favorites.title")} />
      {!folded && pages.map((page, index) => {
        const line =
          drop?.id === page.id
            ? drop.after
              ? "shadow-[inset_0_-2px_0_0] shadow-blue-500"
              : "shadow-[inset_0_2px_0_0] shadow-blue-500"
            : "";
        return (
          <div
            key={page.id}
            draggable={!touch}
            onDragStart={(e) => {
              e.dataTransfer.setData(FAVORITE_TYPE, page.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => {
              if (
                !e.dataTransfer.types.includes(FAVORITE_TYPE) &&
                !e.dataTransfer.types.includes(DRAG_TYPE)
              )
                return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              setDrop({
                id: page.id,
                after: e.clientY > box.top + box.height / 2,
              });
            }}
            onDragLeave={() => setDrop(null)}
            onDrop={(e) => onDrop(e, page.id)}
            className={`group flex items-center rounded-md pe-1 ${line}`}
            data-favorite={page.id}
          >
            <NavLink
              to={`/page/${page.id}`}
              draggable={touch ? false : undefined}
              className={({ isActive }) =>
                `flex min-w-0 flex-1 items-center gap-1.5 rounded py-1 ps-2 pe-1 text-sm touch:py-2 ${isActive ? "bg-neutral-200/80 font-medium dark:bg-neutral-800" : "hover:bg-neutral-200/50 dark:hover:bg-neutral-800/60"}`
              }
            >
              <span className="w-4 shrink-0 text-center">
                <PageGlyph icon={page.icon} kind={page.kind} />
              </span>
              <span dir={dirFor(pageTitle(page.title))} className="truncate">{pageTitle(page.title)}</span>
            </NavLink>
            {touch && pages.length > 1 && (
              <>
                <button
                  className="shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-200 disabled:opacity-30 dark:hover:bg-neutral-800"
                  onClick={() => void shift(page.id, -1)}
                  disabled={index === 0}
                  title={t("favorites.moveUp")}
                  aria-label={t("favorites.moveUp")}
                  data-favorite-up
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  className="shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-200 disabled:opacity-30 dark:hover:bg-neutral-800"
                  onClick={() => void shift(page.id, 1)}
                  disabled={index === pages.length - 1}
                  title={t("favorites.moveDown")}
                  aria-label={t("favorites.moveDown")}
                  data-favorite-down
                >
                  <ChevronDown size={14} />
                </button>
              </>
            )}
            <button
              className="hidden shrink-0 rounded p-1 text-neutral-500 hover:bg-neutral-200 group-hover:block touch:block dark:hover:bg-neutral-800"
              onClick={() => unstar(page.id)}
              title={t("favorites.remove")}
              aria-label={t("favorites.remove")}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function SharedSection() {
  const shared = useSharedPages();
  const folded = useSectionFolded("shared");
  if (!shared.data?.length) return null;
  return (
    <div>
      <SectionHeader section="shared" icon={<Share2 size={12} />} label={t("sidebar.shared")} />
      {!folded && (
        <PageTree
          nodes={buildTree(shared.data)}
          all={shared.data}
          workspaceId=""
          editable={false}
        />
      )}
    </div>
  );
}

function CreateWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<unknown>(null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  return (
    <Modal title={t("workspace.new")} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const res = await api<{ workspace: WorkspaceSummary }>(
              "/workspaces",
              { method: "POST", body: { name } },
            );
            await qc.invalidateQueries({ queryKey: keys.workspaces });
            onClose();
            navigate(`/workspace/${res.workspace.id}`);
          } catch (err) {
            setError(err);
          }
        }}
      >
        <Field
          label={t("workspace.name")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("workspace.namePlaceholder")}
          required
          autoFocus
        />
        <p className="text-sm text-neutral-500">{t("workspace.newHelp")}</p>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <CancelButton onClose={onClose} />
          <Button type="submit">{t("common.create")}</Button>
        </div>
      </form>
    </Modal>
  );
}

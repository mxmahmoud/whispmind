import { useRef } from "react";
import { useQuery, useQueryClient, type Query, type QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { IN_TRASH, READ_AGAIN_HEADER, t, type GroupSummary, type InTrash, type PageDetail, type PageSummary, type SearchResult, type UserDirectoryEntry, type WorkspaceSummary } from "@whispmind/shared";
import { api, ApiError, isOfflineError } from "./api";
import { useOfflineQueue, withQueuedPage, withQueuedPages } from "./offline";

export const keys = {
  workspaces: ["workspaces"] as const,
  pages: (workspaceId: string) => ["pages", workspaceId] as const,
  shared: ["shared"] as const,
  page: (id: string) => ["page", id] as const,
  users: ["users"] as const,
  groups: ["groups"] as const,
  favorites: ["favorites"] as const,
  /** What opens at start (see lib/home). */
  home: ["home"] as const,
};

// Spaces being deleted: a large one takes seconds, and the list may be fetched again meanwhile.
// The list leaves them out until the deletion is over.
const deletingWorkspaces = new Set<string>();
export const visibleWorkspaces = (list: WorkspaceSummary[]) => (deletingWorkspaces.size ? list.filter((w) => !deletingWorkspaces.has(w.id)) : list);

/** Database rows found by their title, for "@" (kept a little while, as the same words come back while typing). */
export const searchRowsToMention = (qc: QueryClient, query: string) =>
  qc.fetchQuery({
    queryKey: ["mention-rows", query.trim().toLowerCase()],
    queryFn: async () => (await api<{ results: SearchResult[] }>(`/search?kind=row&limit=20&q=${encodeURIComponent(query.trim())}`)).results,
    staleTime: 15_000,
  });

export function useWorkspaces() {
  return useQuery({
    queryKey: keys.workspaces,
    queryFn: async () => (await api<{ workspaces: WorkspaceSummary[] }>("/workspaces")).workspaces,
    select: visibleWorkspaces,
  });
}

/**
 * Takes a space out of the lists at once, while its deletion runs, even if the list is fetched again meanwhile.
 * Returns what to call when the deletion is over: a failed one puts the space back.
 */
export function hideWorkspace(qc: QueryClient, workspaceId: string) {
  deletingWorkspaces.add(workspaceId);
  void qc.cancelQueries({ queryKey: keys.workspaces });
  qc.setQueryData<WorkspaceSummary[]>(keys.workspaces, (list) => list?.filter((w) => w.id !== workspaceId));
  qc.removeQueries({ queryKey: keys.pages(workspaceId) });
  return (failed: boolean) => {
    deletingWorkspaces.delete(workspaceId);
    if (failed) void qc.invalidateQueries({ queryKey: keys.workspaces });
  };
}

export const fetchWorkspacePages = async (workspaceId: string) =>
  (await api<{ pages: PageSummary[] }>(`/workspaces/${workspaceId}/pages`)).pages;

export function useWorkspacePages(workspaceId: string) {
  const { pending } = useOfflineQueue();
  return useQuery({
    queryKey: keys.pages(workspaceId),
    queryFn: () => fetchWorkspacePages(workspaceId),
    select: pending ? withQueuedPages : undefined,
  });
}

export function useSharedPages() {
  const { pending } = useOfflineQueue();
  return useQuery({
    queryKey: keys.shared,
    queryFn: async () => (await api<{ pages: (PageSummary & { shared: boolean })[] }>("/pages/shared")).pages,
    select: pending ? withQueuedPages : undefined,
  });
}

/** Open pages that are being read again because of somebody else. */
const readAgain = new Set<string>();

/**
 * Reads a page again, or all of them, after a change by somebody else. The person who has it open doesn't visit it by that,
 * or it would come first among the pages visited last each time others type in its title. A page that isn't open is only
 * marked: it is read, and visited, as it is opened.
 */
export async function pagesChanged(qc: QueryClient, id?: string) {
  const queryKey = id ? keys.page(id) : (["page"] as const);
  const open = qc.getQueryCache().findAll({ queryKey, type: "active" });
  const ids = open.map((query) => query.queryKey[1] as string);
  for (const each of ids) readAgain.add(each);
  await qc.invalidateQueries({ queryKey });
  for (const each of ids) readAgain.delete(each);
}

/** What the server says of a page that can't be read as it is in the trash; null for any other answer. */
export const inTrash = (error: unknown): InTrash | null => (error instanceof ApiError && error.code === IN_TRASH ? (error.details as InTrash) : null);

/**
 * For what stands in the place of something that can't be read. A query that never had an answer forgets why as soon as it asks again, and
 * what is drawn because of it would go and come back each time, every few seconds for a database. The function that this gives returns a
 * query with its last error until there is an answer. `id`: what the query reads, as one place may show several, or another one later.
 */
export function useLastErrors() {
  const last = useRef(new Map<string, Error>());
  return <Q extends UseQueryResult<unknown>>(id: string, query: Q): Q => {
    if (!query.isPending) {
      if (query.error) last.current.set(id, query.error);
      else last.current.delete(id);
      return query;
    }
    const error = last.current.get(id);
    // On top of the query and not a copy: it notes what is read of it, to draw again only for that.
    const known = { error: { value: error }, status: { value: "error" }, isError: { value: true }, isPending: { value: false }, isLoading: { value: false } };
    return error ? (Object.create(query, known) as Q) : query;
  };
}

/** Whether what a query reads comes and goes with one of these pages (null: any): it is that page, one below it, or a block that lives in it. */
function goesWith({ queryKey: [kind, id], state }: Query, pageIds: ReadonlySet<string> | null): boolean {
  if (kind !== "page" && kind !== "database" && kind !== "database-row" && kind !== "synced-block") return false;
  if (!pageIds) return true;
  const { breadcrumb = [], host } = (state.data ?? {}) as { breadcrumb?: { id: string }[]; host?: { id: string } };
  return [id as string, inTrash(state.error)?.restoreId, host?.id, ...breadcrumb.map((above) => above.id)].some((one) => one !== undefined && pageIds.has(one));
}

/**
 * Reads again what pages take along that went to the trash, came back or were deleted for good: everything that leads there then says so,
 * or is a link again. Null: any page.
 */
export async function trashChanged(qc: QueryClient, pageIds: readonly string[] | null) {
  const changed = pageIds && new Set(pageIds);
  const concerned = qc.getQueryCache().findAll({ type: "active", predicate: (query) => goesWith(query, changed) });
  const pages = new Set(concerned.flatMap(({ queryKey: [kind, id] }) => (kind === "page" ? [id as string] : [])));
  await Promise.all([
    ...[...pages].map((id) => pagesChanged(qc, id)),
    qc.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "page" && goesWith(query, changed) }),
    qc.invalidateQueries({ queryKey: ["trash"] }),
    qc.invalidateQueries({ queryKey: ["recent"] }),
  ]);
}

export function usePage(id: string, enabled = true) {
  const { pending } = useOfflineQueue();
  return useQuery({
    queryKey: keys.page(id),
    queryFn: async () => (await api<{ page: PageDetail }>(`/pages/${id}`, readAgain.has(id) ? { headers: { [READ_AGAIN_HEADER]: "1" } } : {})).page,
    // Title or icon changed offline shows until the server has it.
    select: pending ? withQueuedPage : undefined,
    enabled: !!id && enabled,
  });
}

/**
 * A page for what only shows its name, such as a link to it: nobody has opened it by that, so it is not among the pages
 * visited last. Under a key of its own, which every refresh of the page refreshes too: as the same query, it would keep a
 * page that is opened just then from being counted. The page opens with what was read here, until its own answer is there;
 * and what the page itself has is shown where that is newer, as for a row that is renamed in the side panel.
 */
export function useLinkedPage(id: string) {
  const qc = useQueryClient();
  const { pending } = useOfflineQueue();
  const own = usePage(id, false);
  const withLastError = useLastErrors();
  const linked = useQuery({
    queryKey: [...keys.page(id), "linked"],
    queryFn: async () => {
      const read = async (path: string) => (await api<{ page: PageDetail }>(path)).page;
      // Without a connection: the copy that is kept of the pages opened before (sw.js), which counts nothing either.
      const page = await read(`/pages/${id}?visit=false`).catch((err: unknown) => {
        if (isOfflineError(err)) return read(`/pages/${id}`);
        throw err;
      });
      qc.setQueryData<PageDetail>(keys.page(id), (own) => own ?? page);
      return page;
    },
    select: pending ? withQueuedPage : undefined,
    enabled: !!id,
  });
  return { data: own.dataUpdatedAt > linked.dataUpdatedAt ? own.data : linked.data, error: withLastError(id, linked).error };
}

/**
 * What pages are called, to name them to a person: by what the app holds, else by what the server says within two seconds. A
 * synced block goes by the page it lives in. Those that nobody can name are left out.
 */
export async function pageNames(qc: QueryClient, ids: string[]): Promise<string[]> {
  const listed = qc.getQueriesData<PageSummary[]>({ queryKey: ["pages"] }).flatMap(([, pages]) => pages ?? []);
  const late = new AbortController();
  const timer = window.setTimeout(() => late.abort(), 2000);
  const ask = (id: string) => api<{ page: PageDetail }>(`/pages/${id}?visit=false`, { signal: late.signal }).then(({ page }) => page);
  const names = await Promise.all(
    ids.map(async (id) => {
      const held = qc.getQueryData<PageDetail>(keys.page(id)) ?? listed.find((page) => page.id === id) ?? (await ask(id).catch(() => null));
      if (!held) return [];
      const [page] = withQueuedPages([held]);
      const title = page!.kind === "block" ? (page as PageDetail).breadcrumb.at(-1)?.title : page!.title;
      return [title || t("common.untitled")];
    }),
  );
  window.clearTimeout(timer);
  return names.flat();
}

/** The current user's starred pages, in their chosen order. */
export function useFavorites() {
  const { pending } = useOfflineQueue();
  return useQuery({
    queryKey: keys.favorites,
    queryFn: async () => (await api<{ pages: PageSummary[] }>("/favorites")).pages,
    select: pending ? withQueuedPages : undefined,
  });
}

/** Everyone the user can mention or pick. Not enabled: only what is already loaded, without asking the server. */
export function useUserDirectory(enabled = true) {
  return useQuery({ queryKey: keys.users, queryFn: async () => (await api<{ users: UserDirectoryEntry[] }>("/users")).users, enabled });
}

/** The groups of people, to share with or mention (not for guests, who don't see them). */
export function useGroups(enabled = true) {
  return useQuery({ queryKey: keys.groups, queryFn: async () => (await api<{ groups: GroupSummary[] }>("/groups")).groups, enabled });
}

/**
 * Refreshes everything that shows page lists (sidebar trees, shared section, open pages), and what opens at start: the
 * page chosen for it may have gone to the trash, or come back.
 */
export const refreshPages = (qc: QueryClient) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ["pages"] }),
    qc.invalidateQueries({ queryKey: keys.shared }),
    qc.invalidateQueries({ queryKey: ["page"] }),
    qc.invalidateQueries({ queryKey: ["trash"] }),
    qc.invalidateQueries({ queryKey: ["recent"] }),
    qc.invalidateQueries({ queryKey: keys.favorites }),
    qc.invalidateQueries({ queryKey: ["library"] }),
    qc.invalidateQueries({ queryKey: ["graph"] }),
    qc.invalidateQueries({ queryKey: keys.home }),
    // Databases and synced blocks that may be there again.
    qc.invalidateQueries({ predicate: ({ state }) => !!inTrash(state.error) }),
  ]);

export function useRefreshPages() {
  const qc = useQueryClient();
  return () => refreshPages(qc);
}

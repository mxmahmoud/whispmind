import { useEffect, useState } from "react";
import { hashKey, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import type { CellValue, DatabaseData, DatabaseProperty, DatabaseRow, DatabaseSummary, EditRowsInput, PageRole, PropertyConfig, PropertyType, RelatedRow, RowsEdited, RowTemplate, SelectOption, ViewConfig, ViewType, DatabaseViewInfo, ViewOwner } from "@whispmind/shared";
import { hasRelationIdentityFilters, initialDatabaseView, localDay, mergeViewConfig, t } from "@whispmind/shared";
import { api, ApiError, apiIfChanged, getConnectivityGeneration, isOnline, useOnline } from "../lib/api";
import { keptFor, sendOrQueue, useOfflineQueue, withQueuedChanges } from "../lib/offline";
import { isPageLeft, onPageLeft } from "../lib/pageLeft";
import { keys, useLastErrors } from "../lib/queries";
import { showAlert } from "../lib/confirm";
import { optionIds, startOrderSave, withOption, withOptionEdit, withOptionOrder, withOptionsChange, type OptionsChange } from "./optionOrder";

export const dbKey = (id: string) => ["database", id] as const;
/** View setting saves of a database, for editors that wait until none is in flight. */
export const viewMutationKey = (id: string) => ["database-view", id] as const;
/** Saves of a database's cells, made in a table or on a row's page, to know which are still under way (see cellsUnderWay). */
const cellMutationKey = (id: string) => ["database-cell", id] as const;
/** Changes of a database's columns, made in its settings or on a row's page (see columnsSettled). */
export const columnMutationKey = (id: string) => ["database-column", id] as const;
/** A linked view's copy: the same database with that block's views (refreshed along with the database's key). */
const linkedKey = (id: string, owner?: ViewOwner | null) => (owner ? (["database", id, owner.pageId, owner.blockId] as const) : dbKey(id));
/**
 * What each linked view asks for, by its block: the first rows of the view it is on (as many as `shown`, else its row
 * limit), or every row (`all`). The server answers with every row when the view cannot be sliced (see canSliceView).
 */
const sliceRequests = new Map<string, { view: string | null; shown?: number; all?: boolean }>();
const blockOf = (id: string, owner: ViewOwner) => `${id}|${owner.pageId}|${owner.blockId}`;
const sliceRequestOf = (id: string, owner: ViewOwner) => {
  let request = sliceRequests.get(blockOf(id, owner));
  if (!request) sliceRequests.set(blockOf(id, owner), (request = { view: pickedView(id, owner.blockId) }));
  return request;
};
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/**
 * What to add to the address of a linked view's database. The browser keeps the last answer of each address for when
 * the server can't be reached: while the rows `held` are a slice and there is no connection, the slice is asked for
 * again, even if every row is wanted, which there may be no copy of.
 */
const linkedQuery = (id: string, owner: ViewOwner | null | undefined, held: DatabaseData | undefined) => {
  if (!owner) return "";
  const query = new URLSearchParams({ page: owner.pageId, block: owner.blockId });
  const request = sliceRequestOf(id, owner);
  if (!request.all || (held?.slice && !isOnline())) {
    query.set("view", request.view ?? "");
    if (request.shown) query.set("shown", String(request.shown));
    query.set("tz", timeZone());
  }
  return `?${query}`;
};

interface RowResponse {
  row: DatabaseRow;
  related: Record<string, RelatedRow>;
  /** Names of the people in the row's cells. */
  people: Record<string, string>;
  /** Steps of the database's automations ran for the change: they may have added or changed other rows. */
  automationsRan?: boolean;
}

/** A cell's new value. */
interface CellChange {
  rowId: string;
  propId: string;
  value: CellValue;
}

/** A row of a database with other values in some of its cells; the one of the title column is its title. */
function withCells(d: Pick<DatabaseData, "properties">, row: DatabaseRow, values: Record<string, CellValue>): DatabaseRow {
  const title = d.properties.find((p) => p.type === "title" && p.id in values);
  return { ...row, values: { ...row.values, ...values }, title: title ? String(values[title.id] ?? "") : row.title };
}

/**
 * Whether a query holds rows a changed cell may have made stale. Other databases may show the row through relations and
 * rollups; in its own (`id`), the answer already holds the row, so it is read again only when `others` may have changed.
 */
export const staleAfterCell = (queryKey: readonly unknown[], id: string, others: boolean) => queryKey[0] === "database" && (queryKey[1] !== id || others);

/** Reads again what shows the cover of a row (or of any), which a column may give: its page, and "Recently visited". */
function readCoversAgain(qc: QueryClient, rowId?: string) {
  void qc.invalidateQueries({ queryKey: rowId ? keys.page(rowId) : ["page"] });
  void qc.invalidateQueries({ queryKey: ["recent"] });
}

/** What the browser holds rows in: a database, or one row opened as a page. */
type RowsHeld = Pick<DatabaseData, "properties" | "related" | "people">;
/** The same with each of its rows changed. */
type ChangeRows<D> = (held: D, change: (row: DatabaseRow) => DatabaseRow) => D;

/**
 * The saves of cells that are over, and how they ended. Their mutation goes on until what is read again after them is
 * here: the value sent must not come over that read, which may hold another one (an automation has changed it, say).
 */
const savesOver = new WeakMap<CellChange, "answered" | "refused">();

/**
 * What the saves still under way put in the cells of a database, by row, wherever on the page they were made. Of several
 * saves of one cell the last one made counts: once it is answered, one made before it changes nothing any more.
 */
function cellsUnderWay(qc: QueryClient, id: string): Map<string, Record<string, CellValue>> {
  const last = new Map<string, CellChange>();
  for (const { state } of qc.getMutationCache().findAll({ mutationKey: cellMutationKey(id) })) {
    const save = state.variables as CellChange | undefined;
    if (save && savesOver.get(save) !== "refused") last.set(`${save.rowId}|${save.propId}`, save);
  }
  const rows = new Map<string, Record<string, CellValue>>();
  for (const save of last.values()) if (!savesOver.has(save)) rows.set(save.rowId, { ...rows.get(save.rowId), [save.propId]: save.value });
  return rows;
}

/** Rows just read, with what is still being saved in their cells: the server may not have had it when it answered. */
export function withCellsUnderWay<D extends RowsHeld>(qc: QueryClient, id: string, read: D, changeRows: ChangeRows<D>): D {
  const cells = cellsUnderWay(qc, id);
  if (!cells.size) return read;
  return changeRows(read, (row) => (cells.has(row.id) ? withCells(read, row, cells.get(row.id)!) : row));
}

/** A row read on its own, as its page shows it. */
export interface RowData {
  properties: DatabaseProperty[];
  row: DatabaseRow;
  /** The reader's role on the row (which may be shared on its own). */
  role: PageRole;
  /** Whether the reader may change the database's columns: an editor of the database, which is not locked. */
  propertiesEditable?: boolean;
  /** The templates of the database, the one for new rows first (see RowTemplatePicker). */
  templates?: RowTemplate[];
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
}

export const changeRow = (d: RowData, change: (row: DatabaseRow) => DatabaseRow): RowData => ({ ...d, row: change(d.row) });

/** Reads that row, for its properties and for what else a page needs of it. */
export const rowQuery = (qc: QueryClient, databaseId: string, rowId: string) => ({
  queryKey: ["database-row", rowId] as const,
  queryFn: async () => withCellsUnderWay(qc, databaseId, await api<RowData>(`/databases/${databaseId}/rows/${rowId}`), changeRow),
});

/** The last save of each cell that has not come back from the server yet, by the cell, wherever on the page it was made. */
const lastSaves = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();

/**
 * Sends a save of a cell once the one made before it is over, whatever came of that one. Each sends the whole value: of
 * two on their way at once the older could reach the server last, and an option ticked since would be gone.
 *
 * When the page is left there is no later turn: of those that wait the last one goes out at once, as a save made in that
 * moment does. The others answer null and are never sent, also when the browser shows the page again: they would come
 * over the newer one.
 */
function inTurn<T>(qc: QueryClient, cell: string, send: () => Promise<T | null>): Promise<T | null> {
  const saves = lastSaves.get(qc) ?? new Map<string, Promise<unknown>>();
  lastSaves.set(qc, saves);
  const before = saves.get(cell);
  const sent: Promise<T | null> =
    before && !isPageLeft()
      ? new Promise((resolve) => {
          let waits = true;
          const go = (sends: boolean) => {
            if (!waits) return;
            waits = false;
            stop();
            resolve(sends ? send() : null);
          };
          const stop = onPageLeft(() => go(saves.get(cell) === sent));
          const turn = () => go(true);
          before.then(turn, turn);
        })
      : send();
  saves.set(cell, sent);
  const over = () => void (saves.get(cell) === sent && saves.delete(cell));
  sent.then(over, over);
  return sent;
}

/**
 * Saves a cell, shown at once in the rows the browser holds under `key`: those of a database, or a row opened as a page.
 * `stale`: which other queries are read again after it, and whether other rows of the database may have changed.
 *
 * On a slow connection saves and reads cross. The answer to a save holds the row as it was after that one, so what is
 * still being saved stays over it. A read under way may hold the cell as it was before, both when it is saved and when
 * the save is answered: it is given up, and made again after the answer. Not earlier: only then does the server have the
 * new value for sure, and one read is enough. The saves of one cell don't cross: each waits for the one before it.
 */
export function useCellSave<D extends RowsHeld>(id: string, key: QueryKey, changeRows: ChangeRows<D>, stale: (queryKey: QueryKey, others: boolean) => boolean) {
  const qc = useQueryClient();
  const reading = () => qc.isFetching({ queryKey: key, exact: true }) > 0;
  const patch = (fn: (held: D) => D) => qc.setQueryData<D>(key, (held) => held && fn(held));
  /** Reads some queries again, and with `itself` the rows held here too. */
  const readAgain = (which: (queryKey: QueryKey) => boolean, itself: boolean) =>
    qc.invalidateQueries({ predicate: (q) => which(q.queryKey) || (itself && q.queryHash === hashKey(key)) });
  return useMutation({
    mutationKey: cellMutationKey(id),
    // Kept for later when the server can't be reached.
    mutationFn: ({ rowId, propId, value }: CellChange) => {
      const person = keptFor();
      return inTurn(qc, `${id}|${rowId}|${propId}`, async () => {
        // By now the sign-in may be over, or somebody else's: the server would take it as theirs, or refuse it.
        if (person === null || keptFor() !== person) return null;
        return sendOrQueue<RowResponse>(`/databases/${id}/rows/${rowId}`, { values: { [propId]: value } });
      });
    },
    onMutate: async ({ rowId, propId, value }) => {
      const givenUp = reading();
      await qc.cancelQueries({ queryKey: key, exact: true });
      patch((d) => changeRows(d, (r) => (r.id === rowId ? withCells(d, r, { [propId]: value }) : r)));
      return { givenUp };
    },
    onSuccess: (res, save, { givenUp }) => {
      savesOver.set(save, "answered");
      if (!res) return readAgain(() => false, givenUp);
      const { row, related, people, automationsRan } = res;
      const prop = qc.getQueryData<D>(key)?.properties.find((p) => p.id === save.propId);
      // In this database, a relation to itself (sub-items, dependencies) changes the other side, moving a date can move the
      // rows waiting on it, and automations may have changed any row (a payment marked paid adds the next one).
      // The image of that column is the cover of the row's page.
      if (prop?.config.cover) readCoversAgain(qc, row.id);
      const others = automationsRan || (prop?.type === "relation" && prop.config.databaseId === id) || prop?.type === "date";
      const cells = cellsUnderWay(qc, id).get(row.id) ?? {};
      // It doesn't replace a newer state of the row: of a later save that was answered first, or read meanwhile. There
      // the value sent lies over the cell, which somebody else may have changed since: only a read tells.
      let newer = false;
      const answered = (d: D) =>
        changeRows(d, (r) => {
          if (r.id !== row.id) return r;
          newer = r.updatedAt > row.updatedAt;
          return newer ? r : withCells(d, row, cells);
        });
      patch((d) => ({ ...answered(d), related: { ...d.related, ...related }, people: { ...d.people, ...people } }));
      return readAgain((queryKey) => stale(queryKey, others), givenUp || newer || reading());
    },
    onError: (err, save) => {
      savesOver.set(save, "refused");
      // By the server's own word: a proxy's 404 says nothing about the row. And that of a relation may be about the
      // related database: it is gone, or this person may not edit it, which a relation shown on both sides needs.
      const prop = qc.getQueryData<D>(key)?.properties.find((p) => p.id === save.propId);
      const gone = err instanceof ApiError && err.code === "not_found" && prop?.type !== "relation";
      void showAlert(gone ? t("error.rowGone") : err instanceof Error ? err.message : String(err));
      // Every copy of the database, and the row open as a page: a read may have shown the value there meanwhile.
      return readAgain(([kind, of]) => (kind === "database" && of === id) || (kind === "database-row" && of === save.rowId), true);
    },
  });
}

// Browser-cache metadata, not a stored property or server response field. Keep it with
// the particular snapshot through React Query structural sharing, not global reachability.
// nativeVersion: the server's version of this answer, sent back to be told "not modified". It is a field of the
// snapshot so that the merged copy React Query keeps of a changed answer still has it. A copy changed here (a cell
// being edited) has no generation, so it is always asked again in full.
type DatabaseSnapshot = DatabaseData & { nativeSnapshotGeneration?: number | null; nativeGalleryRefresh?: number; nativeVersion?: string };
export const galleryRefreshOf = (data: DatabaseData) => (data as DatabaseSnapshot).nativeGalleryRefresh ?? 0;
export const isNativeDatabaseSnapshot = (data: DatabaseData | undefined, generation = getConnectivityGeneration()) =>
  (data as DatabaseSnapshot | undefined)?.nativeSnapshotGeneration === generation;

/** A database with each of its rows changed here, and so no longer as the server sent it. */
const changeDatabaseRows: ChangeRows<DatabaseSnapshot> = (d, change) => ({ ...d, rows: d.rows.map(change), nativeSnapshotGeneration: null });

/** Read this database through its native query path; a valid 304 can renew a trusted prior snapshot. */
export async function readDatabaseSnapshot(path: string, current: DatabaseSnapshot | undefined, refreshOriginals = false): Promise<DatabaseSnapshot> {
  const etag = current?.nativeSnapshotGeneration != null && !current.galleryPreviews ? current.nativeVersion : undefined;
  const res = await apiIfChanged<{ database: DatabaseData }>(path, etag);
  // Only this database's own native response in the current generation can confirm it.
  // Never send a conditional validator for an offline or locally patched snapshot.
  const nativeSnapshotGeneration = res.nativeGeneration;
  if (!res.data && current?.nativeSnapshotGeneration === nativeSnapshotGeneration && !current.galleryPreviews) return current;
  const snapshot: DatabaseSnapshot = { ...(res.data?.database ?? current!), nativeSnapshotGeneration };
  // File previews must be confirmed by a full fresh 200, never by an offline/conditional answer.
  if (!res.data || nativeSnapshotGeneration === null) delete snapshot.galleryPreviews;
  if (snapshot.galleryPreviews) snapshot.nativeGalleryRefresh = (current?.nativeGalleryRefresh ?? 0) + Number(refreshOriginals);
  if (nativeSnapshotGeneration !== null && res.etag) snapshot.nativeVersion = res.etag;
  else delete snapshot.nativeVersion;
  return snapshot;
}

/** A database; with `owner`, as shown in that linked view (its own views). */
export function useDatabase(id: string, owner?: ViewOwner | null) {
  const { pending } = useOfflineQueue();
  const qc = useQueryClient();
  const key = linkedKey(id, owner);
  const withLastError = useLastErrors();
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const current = qc.getQueryData<DatabaseSnapshot>(key);
      try {
        const read = await readDatabaseSnapshot(`/databases/${id}${linkedQuery(id, owner, current)}`, current, qc.getQueryState(key)?.isInvalidated === true);
        return withCellsUnderWay(qc, id, read, changeDatabaseRows);
      } catch (error) {
        // A failed refresh must remove preview authority immediately, even during native query retries.
        if (!signal.aborted && current?.galleryPreviews) qc.setQueryData<DatabaseSnapshot>(key, old => old === current ? { ...old, galleryPreviews: undefined } : old);
        throw error;
      }
    },
    // Cells changed offline show their new value until the server has them.
    select: pending ? (data: DatabaseSnapshot) => ({ ...withQueuedChanges(data), galleryPreviews: undefined }) : undefined,
    enabled: !!id,
    // File-mode authorization is revalidated at native focus/reconnect events as well as polling.
    refetchOnWindowFocus: query => query.state.data?.views.some(v => v.type === "gallery" && v.config.previewPropertyId != null && v.config.showPreview !== false) ? "always" : false,
    refetchOnReconnect: query => query.state.data?.views.some(v => v.type === "gallery" && v.config.previewPropertyId != null && v.config.showPreview !== false) ? "always" : false,
    // Picks up changes made by other people, and asks again after a read that failed.
    refetchInterval: () => (document.visibilityState === "visible" ? 5000 : false),
  });
  return withLastError(key.join("/"), query);
}

/** The most rows that the server deletes with one request. */
const DELETED_AT_ONCE = 1000;

/** What changes of a column: the fields of updatePropertyInput. */
interface ColumnChange extends OptionsChange {
  propId: string;
  name?: string;
  type?: PropertyType;
  config?: PropertyConfig;
  description?: string;
  position?: number;
}

/** The changes of columns that are answered. Their mutation goes on until what is read again after them is here. */
const columnChangesOver = new WeakSet<object>();
/**
 * Notes that a change of a column is answered, and says whether it was the last one on its way. Only then the columns are read
 * again: read before the server has the others, a choice just typed would go and come back.
 */
export function columnsSettled(qc: QueryClient, id: string, change: object): boolean {
  columnChangesOver.add(change);
  const underWay = qc.getMutationCache().findAll({ mutationKey: columnMutationKey(id), status: "pending" });
  return underWay.every(({ state }) => columnChangesOver.has(state.variables as object));
}

/** Where a change of a column is sent. An option that is to go only while it is unused: the server looks once more, and refuses. */
export const columnPath = (id: string, propId: string, ifUnused?: boolean) => `/databases/${id}/properties/${propId}${ifUnused ? "?guard=removal" : ""}`;
/** Why a change of a column was not saved, in words for the person. */
export function columnProblem(err: unknown): string {
  // The server's own words for this are for programs.
  if (err instanceof ApiError && (err.code === "values_present" || err.code === "property_in_use")) return t("option.usedNow");
  return err instanceof Error ? err.message : String(err);
}

/** Databases the user can link to with a relation. */
export function useDatabaseList(enabled = true) {
  return useQuery({ queryKey: ["databases"], queryFn: async () => (await api<{ databases: DatabaseSummary[] }>("/databases")).databases, enabled });
}

/** Mutations of a database, with the local copy updated right away. */
export function useDatabaseActions(id: string, owner?: ViewOwner | null) {
  const qc = useQueryClient();
  const key = linkedKey(id, owner);
  const patch = (fn: (d: DatabaseData) => DatabaseData) => qc.setQueryData<DatabaseSnapshot>(key, (d) => (d ? { ...fn(d), nativeSnapshotGeneration: null } : d));
  // Every copy of the database: the page itself and its linked views.
  const refresh = () => qc.invalidateQueries({ queryKey: dbKey(id) });
  const withoutRows = (ids: string[]) => {
    const gone = new Set(ids);
    patch((d) => ({ ...d, rows: d.rows.filter((r) => !gone.has(r.id)) }));
  };
  // A row was added: automations may have gone on from there, in this database or another.
  const afterAdding = ({ automationsRan }: RowResponse) => (automationsRan ? qc.invalidateQueries({ queryKey: ["database"] }) : undefined);
  // Columns changed: the rows open as pages (or in the side panel) list them too.
  const refreshColumns = () => Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["database-row"] })]);

  const updateCell = useCellSave(id, key, changeDatabaseRows, (queryKey, others) => staleAfterCell(queryKey, id, others));

  // The rows added by hand through these actions, by their ids: those of one database on the page, in this browser tab.
  const [added] = useState(() => new Set<string>());

  const addRow = useMutation({
    // The browser's day: the columns' default dates count from it.
    mutationFn: (values: Record<string, CellValue> = {}) => api<RowResponse>(`/databases/${id}/rows`, { method: "POST", body: { values, today: localDay(new Date()) } }),
    onSuccess: (res) => {
      const { row, related, people } = res;
      added.add(row.id);
      // A poll may have brought it already, and something may have been typed in it since. It is then taken out and put in
      // again as it is here: with the very same rows as before, a search would not look at them anew, now that it is known
      // to be added here, and would go on hiding it.
      const held = qc.getQueryData<DatabaseData>(key)?.rows.find((r) => r.id === row.id) ?? row;
      patch((d) => ({ ...d, rows: d.rows.filter((r) => r.id !== row.id) }));
      patch((d) => ({ ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows: [...d.rows, held] }));
      return afterAdding(res);
    },
  });

  const deleteRows = useMutation({
    mutationFn: async (ids: string[]) => {
      for (let done = 0; done < ids.length; done += DELETED_AT_ONCE) {
        try {
          await api(`/databases/${id}/rows/delete`, { method: "POST", body: { ids: ids.slice(done, done + DELETED_AT_ONCE) } });
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          throw ids.length > DELETED_AT_ONCE ? new Error(t("table.deleteStopped", { done, count: ids.length, reason })) : err;
        }
        // Read again meanwhile, the table has the rows of the next parts back.
        if (done + DELETED_AT_ONCE < ids.length) withoutRows(ids);
      }
    },
    onMutate: (ids) => withoutRows(ids),
    onSettled: () => Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["trash"] })]),
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  /**
   * Changes a column of several rows, or takes that back: all of them or none, so nothing is shown before the server has done it.
   * Done once it is read again: relations change their other side, automations any row.
   */
  const editRows = useMutation({
    mutationFn: (body: EditRowsInput) => api<RowsEdited>(`/databases/${id}/rows/update`, { method: "POST", body }),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ["database"] }), qc.invalidateQueries({ queryKey: ["database-row"] })]),
  });

  /** A new row right after another one (null: first). */
  const insertRow = useMutation({
    mutationFn: ({ values = {}, after }: { values?: Record<string, CellValue>; after: string | null }) =>
      api<RowResponse>(`/databases/${id}/rows`, { method: "POST", body: { values, after, today: localDay(new Date()) } }),
    onSuccess: (res, { after }) => {
      const { row, related, people } = res;
      added.add(row.id);
      patch((d) => {
        const rows = d.rows.filter((r) => r.id !== row.id);
        rows.splice(after === null ? 0 : rows.findIndex((r) => r.id === after) + 1, 0, row);
        return { ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows };
      });
      return afterAdding(res);
    },
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  /** Copies a row right after it. */
  const duplicateRow = useMutation({
    mutationFn: (rowId: string) => api<RowResponse>(`/databases/${id}/rows/${rowId}/duplicate`, { method: "POST", body: {} }),
    onSuccess: ({ row, related, people }, rowId) => {
      added.add(row.id);
      patch((d) => {
        const rows = [...d.rows];
        rows.splice(rows.findIndex((r) => r.id === rowId) + 1, 0, row);
        return { ...d, related: { ...d.related, ...related }, people: { ...d.people, ...people }, rows };
      });
      // Two-way relations show the copy in other databases.
      return qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "database" });
    },
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  /** Moves a row right after another one (null: first), in the manual order. */
  const moveRow = useMutation({
    mutationFn: ({ rowId, after }: { rowId: string; after: string | null }) => api(`/databases/${id}/rows/${rowId}/move`, { method: "POST", body: { after } }),
    onMutate: ({ rowId, after }) =>
      patch((d) => {
        const row = d.rows.find((r) => r.id === rowId);
        if (!row) return d;
        const rows = d.rows.filter((r) => r.id !== rowId);
        rows.splice(after === null ? 0 : rows.findIndex((r) => r.id === after) + 1, 0, row);
        return { ...d, rows };
      }),
    onError: (err) => {
      void showAlert(err instanceof Error ? err.message : String(err));
      return refresh();
    },
  });

  /** A row's icon is its page's icon. */
  const setRowIcon = useMutation({
    mutationFn: ({ rowId, icon }: { rowId: string; icon: string | null }) => api(`/pages/${rowId}`, { method: "PATCH", body: { icon } }),
    onMutate: ({ rowId, icon }) => patch((d) => ({ ...d, rows: d.rows.map((r) => (r.id === rowId ? { ...r, icon } : r)) })),
    onSettled: refresh,
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  const addProperty = useMutation({
    mutationFn: (p: { name: string; type: PropertyType; config?: PropertyConfig; twoWay?: boolean }) =>
      api<{ property: DatabaseProperty }>(`/databases/${id}/properties`, { method: "POST", body: { config: {}, ...p } }),
    onSuccess: ({ property }) => {
      patch((d) => ({ ...d, properties: [...d.properties, property] }));
      void qc.invalidateQueries({ queryKey: ["database-row"] });
      // Rollups are computed by the server; a two-way relation adds a column elsewhere.
      if (property.type === "rollup" || property.type === "relation") return qc.invalidateQueries({ queryKey: ["database"] });
    },
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  /** Copies a column, with its values or without. The rows with the values are read anew, which the answer doesn't wait for. */
  const duplicateProperty = useMutation({
    mutationFn: ({ propId, ...body }: { propId: string; name: string; values: boolean }) =>
      api<{ property: DatabaseProperty }>(`/databases/${id}/properties/${propId}/duplicate`, { method: "POST", body }),
    onSuccess: ({ property }) => {
      patch((d) => ({ ...d, properties: [...d.properties.filter((p) => p.id !== property.id), property] }));
      void refreshColumns();
    },
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  const updateProperty = useMutation({
    mutationKey: columnMutationKey(id),
    // `optionOrder`: the ids of the column's options in their new order. Sent alone: the server puts the options it has
    // in it, so one that somebody added meanwhile stays, with its cells. `addOption`, `updateOption`, `deleteOption`: one
    // option, sent alone for the same reason. The answer's `option` is the one to use: another person's, when it had the
    // same name. `description`: what the column is for, alone too ("" for nothing). Settings (`config`) go without the
    // options and the description, which are as this page last read them: the server keeps its own, which somebody may have
    // changed since.
    mutationFn: ({ propId, config, ifUnused, ...body }: ColumnChange) =>
      api<{ property: DatabaseProperty; option?: SelectOption }>(columnPath(id, propId, ifUnused), {
        method: "PATCH",
        body: config ? { ...body, config: { ...config, options: undefined, description: undefined } } : body,
      }),
    onMutate: async ({ propId, name, config, description, ...change }) => {
      // An answer on its way holds the column as it was: it must not come over this change, which the next one (another
      // press on an arrow) starts from.
      await qc.cancelQueries({ queryKey: key, exact: true });
      const { optionOrder } = change;
      const orderSave = optionOrder && startOrderSave([...key, propId], optionIds(qc.getQueryData<DatabaseData>(key)?.properties, propId), optionOrder);
      patch((d) => {
        const properties = d.properties.map((p) => (p.id === propId ? { ...p, ...(name ? { name } : {}), ...(config ? { config } : {}), ...(description !== undefined ? { config: { ...p.config, description: description || undefined } } : {}) } : p));
        return { ...d, properties: withOptionsChange(properties, propId, change) };
      });
      return { orderSave };
    },
    onSuccess: ({ option }, { propId, addOption }, { orderSave }) => {
      orderSave?.saved();
      if (addOption && option) patch((d) => ({ ...d, properties: withOption(d.properties, propId, option, addOption.id) }));
    },
    // Type changes convert values on the server: reload everything.
    onSettled: (_, __, change) => {
      // What gives the rows their covers is among a column's settings.
      if (change.config || change.type) readCoversAgain(qc);
      return columnsSettled(qc, id, change) ? refreshColumns() : undefined;
    },
    onError: (err, { propId, addOption }, context) => {
      // An order that was not saved goes back at once: when the server can't be reached, reading it again fails too.
      const before = context?.orderSave?.failed();
      if (before) patch((d) => ({ ...d, properties: withOptionOrder(d.properties, propId, before) }));
      // So does a new option.
      if (addOption) patch((d) => ({ ...d, properties: withOptionEdit(d.properties, propId, { without: addOption.id }) }));
      void showAlert(columnProblem(err));
    },
  });

  const deleteProperty = useMutation({
    mutationFn: (propId: string) => api(`/databases/${id}/properties/${propId}`, { method: "DELETE" }),
    onMutate: (propId) => patch((d) => ({ ...d, properties: d.properties.filter((p) => p.id !== propId) })),
    onSettled: refreshColumns,
    // It comes back with that: why, or it looks as if nothing had been pressed.
    onError: (err) => void showAlert(columnProblem(err)),
  });

  /** The columns of a view, as shown now. */
  const columnsOf = (viewId: string) => qc.getQueryData<DatabaseData>(key)?.views.find((v) => v.id === viewId)?.config.columns;
  const updateView = useMutation({
    mutationKey: viewMutationKey(id),
    mutationFn: ({ viewId, config, ...body }: { viewId: string; config?: ViewConfig; name?: string; type?: ViewType; markImportReviewed?: true }) =>
      api(`/databases/${id}/views/${viewId}`, { method: "PATCH", body: { ...body, ...(config !== undefined ? { configPatch: config } : {}) } }),
    onMutate: async ({ viewId, markImportReviewed, ...changes }) => {
      await qc.cancelQueries({ queryKey: key, exact: true });
      const columnSave = changes.config?.columns && startOrderSave([...key, "columns", viewId], columnsOf(viewId) ?? [], changes.config.columns);
      patch(d => {
        const current = d.views.find(v => v.id === viewId);
        // Do not invent authorization evidence for a new or repaired identity predicate.
        if (hasRelationIdentityFilters(current?.config) || hasRelationIdentityFilters(changes.config)) return d;
        // A view confirmed as it is loses its import warning at once; the server answers the same.
        const reviewed = markImportReviewed && current?.importState ? { importState: "converted" as const } : {};
        return { ...d, views: d.views.map(v => v.id === viewId ? { ...v, ...changes, ...reviewed, config: changes.config ? mergeViewConfig(v.config, changes.config) : v.config } : v) };
      });
      return { columnSave };
    },
    onSuccess: (_, __, { columnSave }) => {
      columnSave?.saved();
      return refresh();
    },
    onError: (err, { viewId, config }, context) => {
      // Columns that were not saved go back at once: when the server can't be reached, reading them again fails too.
      // Not over others that came meanwhile, nor where they were never shown (a view with an identity filter).
      const before = context?.columnSave?.failed();
      if (before && JSON.stringify(columnsOf(viewId)) === JSON.stringify(config?.columns))
        patch((d) => ({ ...d, views: d.views.map((v) => (v.id === viewId ? { ...v, config: { ...v.config, columns: before } } : v)) }));
      void showAlert(err instanceof Error ? err.message : String(err));
      return refresh();
    },
  });

  const viewsInOrder = (d: DatabaseData, ids: string[]) => ids.flatMap((viewId) => d.views.filter((v) => v.id === viewId));
  /** The views in a new order, by their ids: all those of the database, or of the linked block. */
  const reorderViews = useMutation({
    mutationKey: ["database-view-order", id],
    // Two presses on "Move right" are sent one after the other: the second order is the one meant.
    scope: { id: `view-order-${id}` },
    mutationFn: async (ids: string[]) => {
      const send = (order: string[]) => api(`/databases/${id}/views/order`, { method: "PUT", body: { ids: order } });
      try {
        await send(ids);
      } catch (err) {
        if (!(err instanceof ApiError && err.code === "incomplete_order")) throw err;
        // Somebody added or deleted a view meanwhile: the others take this order all the same, and a new one comes last.
        const there = (await api<{ database: DatabaseData }>(`/databases/${id}${linkedQuery(id, owner, undefined)}`)).database.views.map((v) => v.id);
        await send([...ids.filter((viewId) => there.includes(viewId)), ...there.filter((viewId) => !ids.includes(viewId))]);
      }
    },
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: key, exact: true });
      const before = qc.getQueryData<DatabaseData>(key)?.views.map((v) => v.id);
      patch((d) => ({ ...d, views: viewsInOrder(d, ids) }));
      return { before };
    },
    onError: (err, ids, context) => {
      // Back at once: when the server can't be reached, reading them again fails too.
      patch((d) => (context?.before && d.views.map((v) => v.id).join() === ids.join() ? { ...d, views: viewsInOrder(d, context.before) } : d));
      void showAlert(err instanceof Error ? err.message : String(err));
    },
    onSettled: () => (qc.isMutating({ mutationKey: ["database-view-order", id] }) === 1 ? refresh() : undefined),
  });

  const createView = useMutation({
    mutationFn: (body: { name: string; type: ViewType; duplicateOf?: string }) => api<{ view: DatabaseViewInfo }>(`/databases/${id}/views`, { method: "POST", body: owner ? { ...body, owner } : body }),
    onSuccess: ({ view }) => {
      if (hasRelationIdentityFilters(view.config)) return refresh();
      patch(d => ({ ...d, views: [...d.views, view] }));
    },
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  const deleteView = useMutation({
    mutationFn: (viewId: string) => api(`/databases/${id}/views/${viewId}`, { method: "DELETE" }),
    onMutate: (viewId) => patch((d) => ({ ...d, views: d.views.filter((v) => v.id !== viewId) })),
    onSettled: refresh,
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  /** Turns sub-items or dependencies on or off (their two columns are added or removed). */
  const setStructure = useMutation({
    mutationFn: (body: { subItems?: boolean; dependencies?: boolean }) => api(`/databases/${id}/structure`, { method: "PUT", body }),
    onSettled: refreshColumns,
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
  });

  return { added, setStructure, updateCell, addRow, insertRow, duplicateRow, moveRow, setRowIcon, deleteRows, editRows, addProperty, duplicateProperty, updateProperty, deleteProperty, updateView, createView, reorderViews, deleteView, refresh };
}

const VIEW_KEY = "whispmind-view-";
/** The view last chosen for a database, or for one of its linked blocks, in this browser. */
export const pickedView = (databaseId: string, linkId?: string) => {
  try {
    return localStorage.getItem(VIEW_KEY + databaseId + (linkId ? `-${linkId}` : ""));
  } catch {
    return null;
  }
};

/** The view shown for a database, remembered per browser. */
export function useActiveView(databaseId: string, views: DatabaseViewInfo[], linkId?: string) {
  const storageKey = VIEW_KEY + databaseId + (linkId ? `-${linkId}` : "");
  const [picked, setPicked] = useState<string | null>(() => pickedView(databaseId, linkId));
  const view = initialDatabaseView(views, picked);
  const select = (viewId: string) => {
    setPicked(viewId);
    try {
      localStorage.setItem(storageKey, viewId);
    } catch {
      // Private browsing: the choice just isn't remembered.
    }
  };
  return [view, select] as const;
}

/** Most rows a slice holds (as the server allows); past that, every row is asked for. */
const MAX_SLICE = 500;

/**
 * The slice of a linked view's rows the server sent for `view`, if any, and how to ask for another one: `request(n)`
 * for its first n rows (Infinity: every row). Asking again refreshes the view; its rows stay until the answer comes.
 * With `everyRow` (a search looks at all of them), a slice is never enough: every row is asked for right away, and
 * still is after a change of view. Without a connection, they are asked for once it is back.
 */
export function useViewSlice(data: DatabaseData, view: DatabaseViewInfo | undefined, everyRow = false) {
  const qc = useQueryClient();
  const owner = data.linked;
  const slice = data.slice && data.slice.viewId === view?.id ? data.slice : undefined;
  const stale = !!data.slice && !slice;
  const ask = (change: { view?: string; shown?: number; all?: boolean }, now: boolean) => {
    if (!owner) return;
    const request = sliceRequestOf(data.id, owner);
    const next = { ...request, ...change };
    const same = next.view === request.view && next.shown === request.shown && !!next.all === !!request.all;
    if (!same) sliceRequests.set(blockOf(data.id, owner), next);
    if (now && (!same || stale)) void qc.refetchQueries({ queryKey: linkedKey(data.id, owner), exact: true });
  };
  // Another view: its own rows, right away if those shown are a slice of the previous one (else at the next refresh).
  useEffect(() => {
    if (view) ask({ view: view.id, shown: undefined, all: everyRow }, stale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner?.pageId, owner?.blockId, view?.id, stale]);
  // A slice is there, of this view or of the one before. The rows stay whole once `everyRow` is over, as after "Show all".
  const online = useOnline();
  const cut = everyRow && online && !!data.slice;
  useEffect(() => {
    if (cut) ask({ all: true }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cut]);
  return {
    slice,
    /** The answer is a slice of another view: wait for the rows of this one. */
    waiting: stale,
    /** Every row was asked for ("Show all"): fewer can be asked for again. */
    whole: !slice && !!owner && !!sliceRequestOf(data.id, owner).all,
    request: (shown: number) => {
      if (slice ? shown !== slice.shown : owner && sliceRequestOf(data.id, owner).all && shown <= MAX_SLICE) ask(shown > MAX_SLICE ? { all: true } : { shown, all: false }, true);
    },
  };
}

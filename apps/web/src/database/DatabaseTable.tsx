import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronRight, GripVertical, Info, LayoutTemplate, Maximize2, Pencil, Plus, Trash2 } from "lucide-react";
import { SkeletonLines } from "../components/Skeleton";
import { plainClick, useOpenRow } from "../components/RowPeek";
import {
  applyViewOrUnavailable,
  hasRelationIdentityFilters,
  isRelationIdentityOperator,
  isRelationIdentityValue,
  type ViewFilter,
  nestRows,
  subItemProps,
  subItemsOf,
  type TreeRow,
  canGroupBy,
  canMoveBetweenGroups,
  groupRows,
  initialValues,
  moveToGroup,
  orderedColumns,
  type DatabaseViewInfo,
  type RowGroup,
  type ViewContext,
  calcLabel,
  t,
  calcFunctionsFor,
  computeCalc,
  formulaCalcInput,
  rollupCalcInput,
  type CalcFunction,
  type CellValue,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseRow,
  type PropertyType,
  type SelectOption,
  type ViewColumn,
  type ViewOwner,
  allViewFilters,
  pruneFilterGroup,
  rowLimitOf,
} from "@whispmind/shared";
import { Cell } from "./Cell";
import { NewPropertyPicker, PropertySettings, settingsWidth } from "./PropertySettings";
import { PropertyIcon } from "./icons";
import { Popover } from "./Popover";
import { newOption } from "./OptionPicker";
import { calcFormatProp, calcShort, formatCalc } from "./format";
import { useActiveView, useDatabase, useDatabaseActions, useViewSlice } from "./hooks";
import { ViewBar } from "./ViewBar";
import { searchPhase, searchView, useKnownRows, useShownSelection, useViewSearching, useViewWords, ViewSearchContext } from "./viewSearch";
import { BoardView } from "./BoardView";
import { RowCards } from "./RowCards";
import { CalcSummary } from "./CalcSummary";
import { GalleryView, ListView } from "./MoreViews";
import { CalendarView } from "./Calendar";
import { TimelineView } from "./TimelineView";
import { useIsMobile } from "../lib/mobile";
import { usePrinting } from "../lib/print";
import { OptionChip } from "./OptionPicker";
import { useSession } from "../lib/session";
import { ApiError, isOfflineError, useOnline } from "../lib/api";
import { pageIcon } from "../lib/icons";
import { saysGone } from "../lib/liveDocument";
import { RowMenu } from "./RowMenu";
import { ApplyTemplateMenu } from "./RowTemplates";
import { useRowsEdit } from "./selection";
import { toElement, type MenuAnchor } from "../components/PageMenu";
import { countLine, limitGroups, RowSliceContext, ROWS_BATCH, ShowMoreRows, useShownRows } from "./progressive";
import { useFoldedRows } from "./subItems";
import { formatAttrs, RowFormatProvider, titleBadges, useRowFormats, WithBadges } from "./formatting";
import { askConfirm } from "../lib/confirm";
import { forInputMethod } from "../lib/focus";
import { focusCell, GridNavContext, gridTarget, useKeptFocus } from "./gridNav";
import { moveVisibleColumn, shiftOf, slotOffset, trackColumnDrag } from "./columnDrag";
import { columnWidth, draggedWidth, isNarrow, paperWidth, placeBeside, placeCopy } from "./columnWidth";
import { useColumnNote } from "./ColumnNote";
import { onRefused } from "./optionOrder";
import { dirFor, inlineSign } from "../lib/direction";

/** The cells of a column too narrow for more than its checkboxes: they stand in the middle, under the icon of the header. */
const NARROW_CELL = "[&_[data-checkbox-cell]]:justify-center [&_[data-checkbox-cell]]:px-0";
/** How long a released column takes to glide into its place (--nt-dur-base in index.css). */
const COLUMN_SETTLE_MS = 180;
/** How near the edge of a table wider than the page a moved column makes it scroll, in pixels. */
const COLUMN_SCROLL_EDGE = 48;
const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const NO_FOLDS: ReadonlySet<string> = new Set();
/** Where no row can be added. */
const NONE_ADDED: ReadonlySet<string> = new Set();

/**
 * Whether the failed read of a database says that there is none for this person: only the server can say so. Also when
 * nobody is signed in any more: the rows must not stay on the screen then.
 */
export const saysNoDatabase = (error: unknown) => saysGone(error) || (error instanceof ApiError && error.status === 401);

/** What stands where the rows will be; `again`: the last read got no answer, and the next one comes by itself. */
function RowsToCome({ again }: { again?: boolean }) {
  return (
    <>
      <SkeletonLines count={5} className="py-4" />
      {again && (
        <p role="status" className="pb-2 text-sm text-neutral-500 dark:text-neutral-400">
          {t("editor.reconnecting")}
        </p>
      )}
    </>
  );
}

/** Table view of a database the user is signed in to. */
export function DatabaseTable({ id, compact, owner }: { id: string; compact?: boolean; owner?: ViewOwner | null }) {
  const db = useDatabase(id, owner);
  const actions = useDatabaseActions(id, owner);
  const none = db.isError && saysNoDatabase(db.error);
  // Any other failure says nothing about the database: the rows read before stay, and so do the view bar and its search
  // box. It is read again every few seconds anyway (see useDatabase). Without rows each read counts as a first one, and
  // forgets how the last one went.
  const unanswered = useRef(false);
  if (!db.isPending) unanswered.current = db.isError && !none;
  if (none) return <div className="py-4 text-sm text-neutral-500">{t("database.notFound")}</div>;
  if (!db.data) return <RowsToCome again={unanswered.current} />;
  return (
    <DatabaseViews
      data={db.data}
      actions={actions}
      compact={compact}
      unanswered={db.isError}
      unreachable={db.isError && isOfflineError(db.error)}
      rowHref={(r) => `/page/${r.id}`}
    />
  );
}

type Actions = ReturnType<typeof useDatabaseActions>;

interface ViewProps {
  data: DatabaseData;
  /** Absent: read-only (public page). */
  actions?: Actions;
  compact?: boolean;
  /** The last read got no answer: `data` is from before. */
  unanswered?: boolean;
  /** It met no server, and no copy of what it asked for. */
  unreachable?: boolean;
  rowHref: (row: DatabaseRow) => string;
  fileUrl?: (id: string) => string;
}

/** A database with its view tabs: the chosen view filters, sorts and groups the rows, as a table or a board. */
export function DatabaseViews(props: ViewProps) {
  const { data, actions, unanswered, unreachable } = props;
  const [view, select] = useActiveView(data.id, data.views, data.linked?.blockId);
  const editable = !!actions && (data.role === "editor" || data.role === "full");
  // A locked database keeps its columns and views: its rows can still be filled in.
  const structure = editable && !data.locked;
  // A linked view's views are its page's: the page's editors may change them, whatever the database's lock.
  const viewsEditable = data.linked ? !!actions && data.linked.canEditViews : structure;
  const me = useSession().user?.id ?? null;
  const ctx: ViewContext = useMemo(() => ({ ...data, me }), [data, me]);
  const online = useOnline();
  // The words of the view bar's search box: nothing is saved in the view, and another view tab keeps them.
  const [query, setQuery] = useViewWords(data.linked ? `${data.id}-${data.linked.blockId}` : data.id);
  const searching = !!query.trim();
  // A linked view may get only its first rows from the server, already filtered and sorted (see useViewSlice).
  // A search looks at every row.
  const { slice, waiting, whole, request } = useViewSlice(data, view, searching);
  const viewRows = useMemo(() => slice ? data.rows : !online && hasRelationIdentityFilters(view?.config)
    ? null : applyViewOrUnavailable(ctx, view?.config ?? {}), [slice, data.rows, ctx, view?.config, online]);
  // `data.slice`, not `slice`: right after a change of view, the first rows of the view before are still here.
  const phase = searchPhase(searching, !!data.slice, online);
  const known = useKnownRows(data, searching);
  const added = actions?.added ?? NONE_ADDED;
  const found = useMemo(
    () => (phase === "ready" && viewRows ? searchView(viewRows, data.properties, query, known, added) : null),
    [phase, viewRows, data.properties, query, known, added],
  );
  const rows = found ? found.rows : viewRows;
  const requestRef = useRef(request);
  requestRef.current = request;
  const total = slice?.total ?? (whole ? rows?.length : undefined);
  const grouped = !!slice?.groups;
  // Not while searching: "Show more" would ask the server for the view's first rows again, searched or not.
  const remote = useMemo(
    () => (total !== undefined && !searching ? { total, grouped, request: (n: number) => requestRef.current(n) } : null),
    [total, grouped, searching],
  );
  const valid = (f: ViewFilter) => !isRelationIdentityOperator(f.operator) ||
    (isRelationIdentityValue(f.value) && data.relationIdentityTargets?.[f.propertyId]?.includes(f.value));
  const removable = allViewFilters(view?.config ?? {}).some(f => !valid(f));
  const content = (
    <div data-database-view>
      {view && (
        <ViewBar
          data={data}
          view={view}
          onSelect={select}
          actions={actions}
          editable={viewsEditable}
          rowsEditable={editable}
          structureEditable={structure}
          search={query}
          onSearch={setQuery}
        />
      )}
      {(view?.importState === "degraded" || view?.importState === "locally_modified") && (
        <div role="alert" data-import-view-warning className="py-2 text-sm text-amber-700 dark:text-amber-300">
          {t(view.importState === "degraded" ? "view.importDegraded" : "view.importLocallyModified")}
          {viewsEditable && online && actions && (
            <button type="button" className="ms-2 underline" data-import-view-review onClick={() => actions.updateView.mutate({ viewId: view.id, markImportReviewed: true })}>
              {t("view.importMarkReviewed")}
            </button>
          )}
        </div>
      )}
      {/* Says what a calendar on another month doesn't show. The paper holds only the rows found, so it says it too: the
          print styles leave out what has the role of a status, which `print:block!` undoes here. */}
      {found && (
        <p role="status" aria-live="polite" data-view-search-status className="px-1 pt-2 text-sm break-words text-neutral-500 dark:text-neutral-400 print:block!">
          {found.matches === 0 ? t("view.searchEmpty", { query: query.trim() }) : t("view.searchCount", { count: found.matches, query: query.trim() })}
        </p>
      )}
      {phase === "offline" || (waiting && unreachable) ? (
        // Only the first rows are here: showing what matches among them would pass for the whole answer. Or not even
        // those, of a view just picked.
        <div role="status" data-view-search-offline className="py-4 text-sm text-neutral-500 dark:text-neutral-400">
          {t("offline.unavailable")}
        </div>
      ) : waiting || phase === "loading" ? (
        <RowsToCome again={unanswered} />
      ) : rows === null ? (
        <div role="alert" data-relation-filter-unavailable className="py-4 text-sm text-neutral-500">
          {t("filter.identityUnavailable")}
          {view && viewsEditable && online && removable && (
            <button className="ms-2 underline" onClick={() => actions?.updateView.mutate({ viewId: view.id, config: {
              filters: (view.config.filters ?? []).filter(valid), simpleFilters: (view.config.simpleFilters ?? []).filter(valid),
              ...(view.config.filterGroup ? { filters: [], filterGroup: pruneFilterGroup(view.config.filterGroup, (f) => !!valid(f)) } : {}),
            } })}>{t("filter.removeUnavailableIdentity")}</button>
          )}
        </div>
      ) : view?.type === "board" ? (
        <div className="pt-2">
          <BoardView {...props} view={view} ctx={ctx} rows={rows} editable={editable} />
        </div>
      ) : view?.type === "list" ? (
        <div className="pt-1">
          <ListView {...props} view={view} ctx={ctx} rows={rows} editable={editable} />
        </div>
      ) : view?.type === "gallery" ? (
        <div className="pt-3">
          <GalleryView {...props} view={view} ctx={ctx} rows={rows} editable={editable} />
        </div>
      ) : view?.type === "timeline" ? (
        <div className="pt-2">
          <TimelineView {...props} view={view} ctx={ctx} rows={rows} editable={editable} />
        </div>
      ) : view?.type === "calendar" ? (
        <div className="pt-2">
          <CalendarView {...props} view={view} ctx={ctx} rows={rows} editable={editable} />
        </div>
      ) : (
        <TableView {...props} view={view} ctx={ctx} rows={rows} />
      )}
    </div>
  );
  // Always the same tree, so that the rows shown are kept when the answer stops being a slice ("Show all").
  return (
    <ViewSearchContext.Provider value={searching}>
      <RowSliceContext.Provider value={remote}><RowFormatProvider rows={rows} view={view} ctx={ctx}>{content}</RowFormatProvider></RowSliceContext.Provider>
    </ViewSearchContext.Provider>
  );
}

/** Hides a column in every view of the database that still shows it. */
export function hideInAllViews(data: DatabaseData, actions: Actions, propId: string) {
  for (const v of data.views) {
    const cols = orderedColumns(data.properties, v.config.columns);
    if (cols.some((c) => c.prop.id === propId && !c.col.hidden)) {
      actions.updateView.mutate({ viewId: v.id, config: { columns: cols.map((c) => (c.prop.id === propId ? { ...c.col, hidden: true } : c.col)) } });
    }
  }
}

/** The columns in the order of the ids given, any other one last; as they are without an order. */
function byOrder<T extends { prop: { id: string } }>(cols: T[], order: string[] | null): T[] {
  if (!order) return cols;
  const place = new Map(order.map((id, i) => [id, i]));
  const placeOf = (c: T) => place.get(c.prop.id) ?? order.length;
  return [...cols].sort((a, b) => placeOf(a) - placeOf(b));
}

export function TableView({
  data,
  actions,
  compact,
  rowHref,
  fileUrl,
  view,
  ctx,
  rows,
}: ViewProps & { view: DatabaseViewInfo | undefined; ctx: ViewContext; rows: DatabaseRow[] }) {
  const editable = !!actions && (data.role === "editor" || data.role === "full");
  const structure = editable && !data.locked;
  // A linked view's settings belong to the page showing it: the server takes no new order while that page is locked.
  const columnsMovable = structure && (!data.linked || data.linked.canEditViews);
  // Rows found by a search are all in sight: no group is collapsed and no parent folded meanwhile, and none can be.
  const searching = useViewSearching();
  const openRow = useOpenRow();
  const groupProp = data.properties.find((p) => p.id === view?.config.groupBy && canGroupBy(p.type));
  // Empty groups are left out of tables (boards show them, to drop cards in).
  const groups = useMemo(() => (groupProp ? groupRows(groupProp, rows, ctx).filter((g) => g.rows.length) : null), [groupProp, rows, ctx]);
  const collapsed = new Set(searching ? [] : (view?.config.collapsedGroups ?? []));
  const formats = useRowFormats();
  // Rows in a group: all of them, or as counted by the server when it sent only the first ones.
  const sizeOf = (g: RowGroup) => data.slice?.groups?.[g.key]?.count ?? g.rows.length;
  const openRows = (all: RowGroup[]) => all.reduce((n, g) => n + (collapsed.has(g.key) ? 0 : sizeOf(g)), 0);
  // Thousands of rows: only the first ones are put on the page, the next ones come while scrolling.
  const { limit, more, all: drawAll, paging } = useShownRows(`${data.id}|${view?.id}|${groupProp?.id}`, ROWS_BATCH, rowLimitOf(view));
  const toggleGroup = (key: string) => {
    if (!view || !actions || !structure || searching) return;
    const next = collapsed.has(key) ? [...collapsed].filter((k) => k !== key) : [...collapsed, key];
    actions.updateView.mutate({ viewId: view.id, config: { collapsedGroups: next } });
  };
  const addRow = (group?: { prop: DatabaseProperty; key: string }) => actions!.addRow.mutate(initialValues(ctx, view?.config ?? {}, group));
  const columns = useMemo(() => orderedColumns(data.properties, view?.config.columns), [data.properties, view?.config.columns]);
  // A column just dropped stands in its new place at once, until its own save is answered and the view read again, or
  // the save is refused: a read that comes before (after another save, or the next poll) still holds an older order.
  // One entry for each save, the latest last. `columns`: the view's whole list, as it is being saved. `of`: once saved,
  // the columns the order was made from; it then stands in for these alone, should the view not have been read.
  const [drops, setDrops] = useState<{ viewId: string; columns: ViewColumn[]; of?: typeof columns }[]>([]);
  const dropped = drops.filter((d) => d.viewId === view?.id && (!d.of || d.of === columns)).at(-1);
  // Its order alone: a width or a hidden column changed since is the view's.
  const inOrder = byOrder(columns, dropped?.columns.map((c) => c.propertyId) ?? null);
  const visible = inOrder.filter((c) => !c.col.hidden);
  const hidden = columns.filter((c) => c.col.hidden);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ propId: string; anchor: HTMLElement } | null>(null);
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  // A column to insert beside another one, whose type is being picked.
  const [inserting, setInserting] = useState<{ anchor: HTMLElement; beside: string; side: "left" | "right" } | null>(null);
  const about = useColumnNote(!!menu || !!inserting);
  const [calcMenu, setCalcMenu] = useState<{ propId: string; anchor: HTMLElement } | null>(null);
  const [showHidden, setShowHidden] = useState<HTMLElement | null>(null);
  // Widths set here, by view and column: each view has its own. They are shown before the view itself has them.
  const viewId = view?.id ?? "";
  const [allWidths, setAllWidths] = useState<Record<string, Record<string, number>>>({});
  const widths = allWidths[viewId] ?? {};
  // The browser's own drag of a header, which moves a column on a touch screen.
  const drag = useRef<string | null>(null);
  // The column moved with a mouse or a pen: it follows the pointer (--nt-col-dx on the grid), over place `to`.
  const [colDrag, setColDrag] = useState<{ id: string; from: number; to: number; width: number; settling: boolean } | null>(null);
  // The same between two draws: the press followed, whether its column is off its place, and the timer of its glide.
  const colPress = useRef<{ track?: ReturnType<typeof trackColumnDrag>; lifted: boolean; glide?: ReturnType<typeof setTimeout> }>({ lifted: false });
  const headerPress = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // On paper it is a table from a phone, too: a card for each row would take a sheet for every few of them.
  const printing = usePrinting();
  const mobile = useIsMobile() && !printing;
  const [rowMenu, setRowMenu] = useState<{ rowId: string; anchor: MenuAnchor } | null>(null);
  const [templating, setTemplating] = useState<{ anchor: HTMLElement; ids: string[]; ticked: boolean } | null>(null);
  const rowDrag = useRef<string | null>(null);
  const [dropAt, setDropAt] = useState<{ rowId: string; before: boolean } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // A copy of the database changed here has no generation until the next read (see hooks.ts).
  const keptFocus = useKeptFocus(gridRef, (data as { nativeSnapshotGeneration?: number | null }).nativeSnapshotGeneration === null);

  const moving = !!colDrag;
  useLayoutEffect(() => {
    const grid = gridRef.current;
    // Taken off as the new order is drawn: any sooner, the column would show at its old place for a moment.
    if (moving) return () => void grid?.style.removeProperty("--nt-col-dx");
  }, [moving]);
  // A table that goes away gives up the column being moved, also one still gliding: nothing is saved any more.
  useEffect(() => {
    const press = colPress.current;
    return () => {
      press.track?.cancel();
      clearTimeout(press.glide);
      press.lifted = false;
    };
  }, []);

  /** The arrow keys, Home and End on a cell go to another one. What else a key does on a cell, the cell knows (see Cell). */
  function onGridKeyDown(e: React.KeyboardEvent) {
    const grid = gridRef.current;
    if (!grid || e.defaultPrevented || forInputMethod(e.nativeEvent)) return;
    const target = e.target as HTMLElement;
    let to = gridTarget(grid, target, e);
    if (to !== undefined) {
      // Also at an edge: Cmd and Arrow Left would go back in the browser's history on a Mac.
      e.preventDefault();
      // Rows that are here but not drawn yet come as they are scrolled near to. A key that goes on to them has them drawn
      // first, all of them on the way to the last one. Not past the view's own row limit: more come only on request there.
      const toLast = (e.ctrlKey || e.metaKey) && (e.key === "ArrowDown" || e.key === "End");
      const undrawn = !paging && limit < (groups ? openRows(groups) : (tree ?? rows).length);
      if (undrawn && (toLast || (e.key === "ArrowDown" && !to))) {
        flushSync(toLast ? drawAll : more);
        to = gridTarget(grid, target, e);
      }
      if (!to) return;
      focusCell(to);
      // At once, not with the page's glide (scroll-behavior): while a key is held down, every step would start the glide
      // anew, and the cell would run out of the window.
      to.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "instant" });
    } else if (e.key === " " && target.hasAttribute("data-nav-cell")) {
      // It would scroll the page.
      e.preventDefault();
    }
  }

  // Rows keep a manual order; a sorted view shows its own.
  const sorted = (view?.config.sorts ?? []).length > 0;
  const groupOf = useMemo(() => new Map((groups ?? []).flatMap((g) => g.rows.map((r) => [r.id, g.key] as const))), [groups]);
  // Sub-items: rows under their parent (grouped tables stay flat, a row being in one group only).
  const sub = subItemProps(data.properties);
  const [storedFolds, toggleFold] = useFoldedRows(data.id);
  const folded = searching ? NO_FOLDS : storedFolds;
  const tree = useMemo(() => (sub && !groups ? nestRows(rows, data.rows, sub.parent.id, folded) : null), [sub, groups, rows, data.rows, folded]);
  // What a menu or "Delete" acts on is what the view shows.
  useShownSelection(selected, setSelected, rows, data.rows, sub && !groups ? sub.parent.id : null);
  // As last drawn: somebody else's change can take a row out of the view while "Delete" asks.
  const selectedNow = useRef(selected);
  selectedNow.current = selected;

  async function deleteSelected() {
    if (!(await askConfirm(t("table.confirmTrash", { count: selected.size }), { danger: true })) || !selectedNow.current.size) return;
    actions!.deleteRows.mutate([...selectedNow.current]);
    setSelected(new Set());
  }

  /** The rows a menu acts on: the selection when the row is part of it, else the row alone. */
  const menuRows = (rowId: string) => (selected.has(rowId) && selected.size > 1 ? data.rows.filter((r) => selected.has(r.id)) : data.rows.filter((r) => r.id === rowId));
  // Rows the open menu acts on, highlighted (worked out once, not for each row).
  const menuTargets = rowMenu ? (selected.has(rowMenu.rowId) && selected.size > 1 ? selected : new Set([rowMenu.rowId])) : null;

  function openRowMenu(e: React.MouseEvent, rowId: string) {
    if (!actions) return;
    // Text being edited keeps the browser's menu (copy, paste, spelling).
    // (Rows of a database inside a page sit in the page's editor, which is itself editable: only the nearest counts.)
    const field = (e.target as HTMLElement).closest<HTMLElement>("input, textarea, [contenteditable]");
    const editing = !!field && (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type !== "checkbox") || field.isContentEditable);
    if (e.type === "contextmenu" && editing) return;
    e.preventDefault();
    setRowMenu({ rowId, anchor: e.type === "contextmenu" ? { x: e.clientX, y: e.clientY } : (e.currentTarget as HTMLElement) });
  }

  /** Adds a row right below another one, in the same group. */
  function addRowBelow(row: DatabaseRow) {
    const key = groupOf.get(row.id);
    const values = initialValues(ctx, view?.config ?? {}, groupProp && key !== undefined && canMoveBetweenGroups(groupProp.type) ? { prop: groupProp, key } : undefined);
    actions!.insertRow.mutate({ values, after: row.id });
  }

  function dropRow(target: DatabaseRow, before: boolean) {
    const rowId = rowDrag.current;
    rowDrag.current = null;
    setDropAt(null);
    if (!rowId || rowId === target.id || !actions) return;
    const order = data.rows.map((r) => r.id).filter((id) => id !== rowId);
    const i = order.indexOf(target.id);
    const after = before ? (i > 0 ? order[i - 1] : null) : target.id;
    actions.moveRow.mutate({ rowId, after });
    // Dropped in another group: it takes that group's value, as on a board.
    const from = groupOf.get(rowId);
    const to = groupOf.get(target.id);
    const moved = data.rows.find((r) => r.id === rowId);
    if (groupProp && moved && from !== undefined && to !== undefined && from !== to && canMoveBetweenGroups(groupProp.type)) {
      actions.updateCell.mutate({ rowId, propId: groupProp.id, value: moveToGroup(groupProp, moved.values[groupProp.id] ?? null, from, to) });
    }
  }

  const widthOf = (c: { prop: DatabaseProperty; col: ViewColumn }) => columnWidth(c.prop, widths[c.prop.id] ?? c.col.width, view?.config);

  function saveColumns(next: ViewColumn[]) {
    if (view && actions && structure) actions.updateView.mutate({ viewId: view.id, config: { columns: next } });
  }
  // From the order shown: one just dropped may not be in the view yet, and a save without it would undo it.
  const drawn = { viewId: view?.id, columns: () => inOrder.map(({ col }) => ({ ...col, width: widths[col.propertyId] ?? col.width })), of: columns };
  // As last drawn, also for a press on a header that began before: the order it began with may have been refused since.
  const lastDrawn = useRef(drawn);
  lastDrawn.current = drawn;
  // Not where another view was opened meanwhile: the columns are saved in the view the press began in.
  const current = () => (lastDrawn.current.viewId === drawn.viewId ? lastDrawn.current : drawn);
  const currentColumns = () => current().columns();
  const setColumn = (propId: string, patch: Partial<ViewColumn>) => saveColumns(currentColumns().map((c) => (c.propertyId === propId ? { ...c, ...patch } : c)));

  function move(fromId: string, toId: string) {
    if (fromId === toId) return;
    const cols = currentColumns();
    const from = cols.findIndex((c) => c.propertyId === fromId);
    const [c] = cols.splice(from, 1);
    cols.splice(cols.findIndex((x) => x.propertyId === toId), 0, c);
    // It holds the order dropped before it, which would otherwise be shown over it until that one is saved.
    setDrops((all) => all.filter((d) => d.viewId !== view?.id));
    saveColumns(cols);
  }

  /** Puts a column that was just made in its place, where this view's columns may be changed; it is the last one else. */
  function placeNew(place: (columns: ViewColumn[]) => ViewColumn[]) {
    if (!columnsMovable) return;
    const cols = place(currentColumns());
    // As for a move: this order holds the ones dropped before it.
    setDrops((all) => all.filter((d) => d.viewId !== view?.id));
    saveColumns(cols);
  }

  /** Puts a column in another place among those shown (the hidden ones keep their neighbours), and saves it. */
  function moveColumn(id: string, to: number) {
    if (!view || !actions || !columnsMovable) return;
    const { columns: shownColumns, of } = current();
    const cols = shownColumns();
    const moved = moveVisibleColumn(cols, cols.filter((c) => !c.hidden).map((c) => c.propertyId), id, to);
    if (!moved) return;
    const mine = { viewId: view.id, columns: moved.columns };
    setDrops((all) => [...all, mine]);
    const goBack = () => setDrops((all) => all.filter((d) => d !== mine));
    // At once, and not only when the promise below is settled: the view is read again before that.
    onRefused(mine.columns, goBack);
    // The message is shown by the save itself; here only the order goes back. Not through `onSuccess` and `onError` of
    // `mutate`: those are called for the latest save alone, and all of the table's share one.
    actions.updateView.mutateAsync({ viewId: view.id, config: { columns: moved.columns } }).then(
      () => {
        const saved = { ...mine, of };
        // Whatever comes of the moves before it changes nothing any more.
        setDrops((all) => all.filter((d, i) => d.viewId !== view.id || i >= all.indexOf(mine)).map((d) => (d === mine ? saved : d)));
      },
      goBack,
    );
  }

  /**
   * A press on a header with a mouse or a pen: after a few pixels the column lifts and follows the pointer, and the
   * others slide aside to show where it will land. A press that stays in place is a click, which opens its menu.
   */
  function startColumnDrag(e: React.PointerEvent, from: number) {
    const pressed = visible[from];
    const grid = gridRef.current;
    const press = colPress.current;
    // A finger scrolls the table. One column at a time: none while another one is still on its way.
    if (!columnsMovable || !pressed || pressed.prop.type === "title" || !grid || e.button !== 0 || e.pointerType === "touch" || press.lifted) return;
    // A press whose release was missed.
    press.track?.cancel();
    const id = pressed.prop.id;
    const all = visible.map(widthOf);
    const scroller = scrollRef.current;
    const scrolledBefore = scroller?.scrollLeft ?? 0;
    const sign = inlineSign(grid);
    let over = from;
    let frame = 0;

    const scrollAlong = () => {
      frame = requestAnimationFrame(scrollAlong);
      if (!scroller) return;
      const { left, right } = scroller.getBoundingClientRect();
      const beyond = Math.min(0, track.x() - left - COLUMN_SCROLL_EDGE) + Math.max(0, track.x() - right + COLUMN_SCROLL_EDGE);
      if (!beyond) return;
      const before = scroller.scrollLeft;
      // The nearer the edge, the faster.
      scroller.scrollLeft += Math.sign(beyond) * Math.ceil(Math.abs(beyond) / 4);
      if (scroller.scrollLeft !== before) track.update();
    };

    const track = trackColumnDrag({
      widths: all,
      from,
      // Nothing lands before the title.
      fixed: visible.findIndex((c) => c.prop.type === "title"),
      x: e.clientX,
      pointerId: e.pointerId,
      sign,
      scrolled: () => (scroller?.scrollLeft ?? 0) - scrolledBefore,
      onLift: () => {
        press.lifted = true;
        document.body.classList.add("nt-dragging-column");
        window.getSelection()?.removeAllRanges();
        // A cell being edited saves, as on a press anywhere else: this one didn't take the focus (see onMouseDown).
        const focused = document.activeElement;
        if (focused instanceof HTMLElement && grid.contains(focused)) focused.blur();
        setColDrag({ id, from, to: from, width: all[from], settling: false });
        frame = requestAnimationFrame(scrollAlong);
      },
      onMove: (dx, to) => {
        grid.style.setProperty("--nt-col-dx", `${sign * dx}px`);
        if (to === over) return;
        over = to;
        setColDrag((d) => d && { ...d, to });
      },
      onEnd: (place) => {
        const to = place ?? from;
        cancelAnimationFrame(frame);
        document.body.classList.remove("nt-dragging-column");
        // It glides into its place, then the new order is saved.
        grid.style.setProperty("--nt-col-dx", `${sign * slotOffset(all, from, to)}px`);
        setColDrag((d) => d && { ...d, to, settling: true });
        const settled = () => {
          press.lifted = false;
          if (to !== from) moveColumn(id, to);
          setColDrag(null);
        };
        if (reducedMotion()) settled();
        else press.glide = setTimeout(settled, COLUMN_SETTLE_MS);
      },
    });
    press.track = track;
  }

  /** How a column is drawn while one is being moved: lifted when it is that one, else slid aside where it is in the way. */
  function columnMotion(i: number, id: string): { className: string; style?: React.CSSProperties } {
    if (!colDrag) return { className: "" };
    if (id === colDrag.id) return { className: colDrag.settling ? "nt-col-lifted nt-col-settling" : "nt-col-lifted" };
    const dx = inlineSign(gridRef.current) * shiftOf(i, colDrag.from, colDrag.to, colDrag.width);
    return { className: "nt-col-shift", style: dx ? { transform: `translateX(${dx}px)` } : undefined };
  }

  function startResize(e: React.PointerEvent, prop: DatabaseProperty, start: number) {
    const propId = prop.id;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const sign = inlineSign(e.currentTarget);
    let w = start;
    const onMove = (ev: PointerEvent) => {
      w = draggedWidth(prop.type, start + sign * (ev.clientX - x0));
      setAllWidths((all) => ({ ...all, [viewId]: { ...all[viewId], [propId]: w } }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setColumn(propId, { width: w });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const createOption = (prop: DatabaseProperty) => async (name: string): Promise<SelectOption> => {
    // Sent on its own: this page's copy of the options can be older than one that somebody else has just added.
    const addOption = newOption(name, prop.config.options ?? []);
    const { option } = await actions!.updateProperty.mutateAsync({ propId: prop.id, addOption });
    return option ?? addOption;
  };
  const reorderOptions = (prop: DatabaseProperty) => (optionOrder: string[]) => actions!.updateProperty.mutate({ propId: prop.id, optionOrder });

  const {
    edit,
    panel: editPanel,
    line: editLine,
  } = useRowsEdit({
    rows: selected.size ? data.rows.filter((r) => selected.has(r.id)) : [],
    columns: inOrder.map((c) => c.prop),
    actions: editable ? actions : undefined,
    selectedNow: () => selectedNow.current,
    onCreateOption: structure ? createOption : undefined,
  });

  // A template is chosen for the rows that were picked when it was opened, as far as they are still ticked.
  const template = edit && data.templates.length > 0 ? { open: (anchor: HTMLElement) => setTemplating({ anchor, ids: [...selected], ticked: true }), disabled: edit.disabled } : undefined;
  const templatePanel = templating && (
    <ApplyTemplateMenu
      data={data}
      rowIds={() => (templating.ticked ? templating.ids.filter((id) => selectedNow.current.has(id)) : templating.ids)}
      anchor={templating.anchor}
      onDone={() => setSelected(new Set())}
      onClose={() => setTemplating(null)}
    />
  );

  const menuProp = menu && data.properties.find((p) => p.id === menu.propId);
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const gutter = editable ? "w-8 shrink-0 print:hidden" : "w-0 shrink-0 print:hidden";
  /** The room of a column on the screen, and on paper. */
  const roomOf = (type: PropertyType, width: number) => ({ width, "--nt-paper": paperWidth(type) }) as React.CSSProperties;

  /** Before a title, in a tree: the indent, and the arrow that folds the sub-items with their progress. */
  const treeLead = (node: TreeRow) => {
    const progress = node.childCount ? subItemsOf(data.properties, data.rows, node.row) : null;
    const open = !folded.has(node.row.id);
    return (
      <span className="flex h-[34px] shrink-0 items-center" style={{ paddingInlineStart: 4 + node.depth * 20 }} data-tree-depth={node.depth}>
        {node.childCount ? (
          <button
            type="button"
            aria-label={open ? t("subItems.collapse") : t("subItems.expand")}
            aria-expanded={open}
            onClick={() => toggleFold(node.row.id)}
            disabled={searching}
            className="flex h-5 w-5 items-center justify-center rounded text-neutral-400 enabled:hover:bg-neutral-100 enabled:hover:text-neutral-700 dark:enabled:hover:bg-neutral-800 dark:enabled:hover:text-neutral-200"
          >
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        {progress && progress.done !== null && (
          <span
            className={`ms-0.5 rounded px-1 text-[11px] tabular-nums ${progress.done === progress.items.length ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300" : "bg-neutral-100 text-neutral-500 dark:bg-neutral-800"}`}
            title={t("subItems.progress", { done: progress.done, count: progress.items.length })}
            data-sub-progress
          >
            {progress.done}/{progress.items.length}
          </span>
        )}
      </span>
    );
  };

  const renderRow = (row: DatabaseRow, node?: TreeRow, fmt = formats.get(row.id)) => (
            <div
              key={row.id}
              role="row"
              data-row-id={row.id}
              {...formatAttrs(fmt?.row)}
              onContextMenu={(e) => openRowMenu(e, row.id)}
              onDragOver={(e) => {
                if (!rowDrag.current) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const before = e.clientY < r.top + r.height / 2;
                if (dropAt?.rowId !== row.id || dropAt.before !== before) setDropAt({ rowId: row.id, before });
              }}
              onDrop={(e) => {
                if (!rowDrag.current) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                dropRow(row, e.clientY < r.top + r.height / 2);
              }}
              title={node?.context ? t("subItems.context") : undefined}
              className={`group relative flex border-b border-neutral-200 print:flex-wrap dark:border-neutral-800 ${menuTargets?.has(row.id) ? "bg-blue-50/60 dark:bg-blue-950/30" : ""} ${node?.context ? "text-neutral-400 dark:text-neutral-500" : ""}`}
            >
              {dropAt?.rowId === row.id && <div className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-blue-500 ${dropAt.before ? "-top-px" : "-bottom-px"}`} />}
              {actions && (
                <div className="absolute end-full top-0 flex h-full items-start pe-0.5 pt-1.5 opacity-0 group-hover:opacity-100 has-[:focus-visible]:opacity-100" data-row-handle data-print-hide>
                  {editable && (
                    <button
                      type="button"
                      title={t("table.addRowBelow")}
                      aria-label={t("table.addRowBelow")}
                      onClick={() => addRowBelow(row)}
                      className="flex h-6 w-5 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-300"
                    >
                      <Plus size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    title={editable && sorted ? t("table.rowHandleSorted") : editable ? t("table.rowHandle") : t("rowMenu.label")}
                    aria-label={t("rowMenu.label")}
                    aria-haspopup="menu"
                    draggable={editable && !sorted}
                    onDragStart={(e) => {
                      // In a page, the block around the view must not take over the drag (its preview and selection).
                      e.stopPropagation();
                      rowDrag.current = row.id;
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", row.title);
                      const el = e.currentTarget.closest("[role=row]");
                      if (el) e.dataTransfer.setDragImage(el, 40, 16);
                    }}
                    onDragEnd={() => {
                      rowDrag.current = null;
                      setDropAt(null);
                    }}
                    onClick={(e) => openRowMenu(e, row.id)}
                    className={`flex h-6 w-4 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800 dark:hover:text-neutral-300 ${editable && !sorted ? "cursor-grab active:cursor-grabbing" : ""}`}
                  >
                    <GripVertical size={15} />
                  </button>
                </div>
              )}
              <div className={`${gutter} flex items-center justify-center`}>
                {editable && (
                  <input
                    type="checkbox"
                    aria-label={t("table.selectRow")}
                    className={`h-3.5 w-3.5 accent-blue-600 ${selected.has(row.id) ? "" : "opacity-0 group-hover:opacity-60"}`}
                    checked={selected.has(row.id)}
                    onChange={() =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (n.has(row.id)) n.delete(row.id);
                        else n.add(row.id);
                        return n;
                      })
                    }
                  />
                )}
              </div>
              {visible.map((c, i) => {
                const motion = columnMotion(i, c.prop.id);
                const width = widthOf(c);
                return (
                <div key={c.prop.id} style={{ ...roomOf(c.prop.type, width), ...motion.style }} className={`nt-table-column relative shrink-0 border-e border-neutral-200 dark:border-neutral-800 ${isNarrow(width) ? NARROW_CELL : ""} ${motion.className}`} data-nav-col={c.prop.id} {...formatAttrs(fmt?.cells[c.prop.id])}>
                  <WithBadges badges={c.prop.type === "title" ? titleBadges(fmt, c.prop.id) : [fmt?.cells[c.prop.id]?.badge]}>
                  {c.prop.type === "title" && (row.icon || node) ? (
                    // The row's page icon, before its title (after the indent of a sub-item).
                    <div className="flex items-start">
                      {node && treeLead(node)}
                      {row.icon && (
                        <span className="flex h-[34px] shrink-0 items-center ps-2 leading-none [&_img]:h-4 [&_img]:w-4" data-row-icon>
                          {pageIcon(row.icon)}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                      <Cell
                        prop={c.prop}
                        value={c.prop.type === "title" ? row.title : (row.values[c.prop.id] ?? null)}
                        rowId={row.id}
                        databaseId={data.id}
                        people={data.people}
                        editable={editable}
                        fileUrl={fileUrl}
                        related={data.related}
                        rollupTarget={data.rollupTargets[c.prop.id]}
                        rowHref={(id) => rowHref({ id } as DatabaseRow)}
                        onChange={(value: CellValue) => actions?.updateCell.mutate({ rowId: row.id, propId: c.prop.id, value })}
                        onCreateOption={structure ? createOption(c.prop) : undefined}
                        onReorderOptions={structure ? reorderOptions(c.prop) : undefined}
                        wrap={c.col.wrap}
                      />
                      </div>
                    </div>
                  ) : (
                    <Cell
                      prop={c.prop}
                      value={c.prop.type === "title" ? row.title : (row.values[c.prop.id] ?? null)}
                      rowId={row.id}
                      databaseId={data.id}
                      people={data.people}
                      editable={editable}
                      fileUrl={fileUrl}
                      related={data.related}
                      rollupTarget={data.rollupTargets[c.prop.id]}
                      rowHref={(id) => rowHref({ id } as DatabaseRow)}
                      onChange={(value: CellValue) => actions?.updateCell.mutate({ rowId: row.id, propId: c.prop.id, value })}
                      onCreateOption={structure ? createOption(c.prop) : undefined}
                      onReorderOptions={structure ? reorderOptions(c.prop) : undefined}
                      wrap={c.col.wrap}
                    />
                  )}
                  </WithBadges>
                  {c.prop.type === "title" && (
                    <Link
                      to={rowHref(row)}
                      // Beside the page; Ctrl, Cmd or the middle button still open it as a page, in a new tab.
                      onClick={(e) => {
                        if (!plainClick(e)) return;
                        e.preventDefault();
                        openRow(rowHref(row));
                      }}
                      data-row-open
                      title={t("common.open")}
                      aria-label={t("table.openRow", { title: row.title || t("common.untitled") })}
                      className="absolute end-1 top-1.5 z-[5] flex items-center gap-1 rounded border border-neutral-200 bg-white px-1.5 py-0.5 text-xs text-neutral-500 opacity-0 hover:bg-neutral-100 group-hover:opacity-100 dark:border-neutral-700 dark:bg-neutral-900"
                    >
                      <Maximize2 size={11} /> {t("common.open")}
                    </Link>
                  )}
                </div>
                );
              })}
            </div>
  );

  // Over all the view's rows, or a group's (`groupKey`): as the server computed them when it sent only the first ones.
  const sliceCalcs = (groupKey?: string) => (groupKey === undefined ? data.slice?.calcs : data.slice?.groups?.[groupKey]?.calcs);
  const renderCalcs = (calcRows: DatabaseRow[], groupKey?: string) =>
    (structure || Object.keys(view?.config.calculations ?? {}).length > 0) && (
            <div role="row" aria-label={t("table.calculations")} data-print-hide={Object.keys(view?.config.calculations ?? {}).length ? undefined : ""} className="group/calc flex print:flex-wrap">
              <div className={gutter} />
              {visible.map((c, i) => {
                const fn = view?.config.calculations?.[c.prop.id];
                const motion = columnMotion(i, c.prop.id);
                // The view's totals over all its rows, when the server sent only the first ones.
                const computed = sliceCalcs(groupKey);
                const result = !fn ? null : computed ? (computed[c.prop.id] ?? null) : calcColumn(data, c.prop, fn, calcRows);
              const width = widthOf(c);
                return (
                  <button
                    key={c.prop.id}
                    style={{ ...roomOf(c.prop.type, width), ...motion.style }}
                    disabled={!structure}
                    aria-label={t("table.calcOf", { name: c.prop.name })}
                    onClick={(e) => setCalcMenu({ propId: c.prop.id, anchor: e.currentTarget })}
                    className={`nt-table-column flex shrink-0 items-center justify-end gap-1 truncate py-1.5 text-xs text-neutral-500 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800 ${isNarrow(width) ? "px-0.5" : "px-2"} ${motion.className}`}
                  >
                    {fn ? (
                      <>
                        {!isNarrow(width) && <span className="truncate text-neutral-400">{calcShort(fn)}</span>}
                        <span dir="ltr" className="font-medium tabular-nums text-neutral-800 dark:text-neutral-200">{result ? formatCalc(result, calcFormatProp(data, c.prop)) : "—"}</span>
                      </>
                    ) : (
                      <span className="truncate opacity-0 group-hover/calc:opacity-100">{t("table.calculate")}</span>
                    )}
                  </button>
                );
              })}
            </div>
          );

  if (mobile) {
    return (
      <>
      <RowCards
        data={data}
        actions={actions}
        view={view}
        ctx={ctx}
        rows={rows}
        groups={groups}
        groupProp={groupProp}
        columns={visible}
        editable={editable}
        rowHref={rowHref}
        fileUrl={fileUrl}
        selection={editable && actions ? { selected, set: setSelected, remove: () => void deleteSelected(), edit, template } : undefined}
        line={editLine}
      />
      {editPanel}
      {templatePanel}
      </>
    );
  }

  return (
    <div className="text-sm">
      {/* It stays in view: the rows may have been ticked far down. */}
      {editLine && <div className="pointer-events-none sticky top-[calc(var(--page-header-h,0px)+4px)] z-10 mb-1 *:pointer-events-auto">{editLine}</div>}
      {editPanel}
      {templatePanel}
      {editable && selected.size > 0 && (
        <div className="mb-1 flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
          <span>{t("table.selected", { count: selected.size })}</span>
          {edit && (
            <button
              onClick={(e) => edit.open(e.currentTarget)}
              disabled={edit.disabled}
              title={edit.disabled ? t("offline.unavailable") : t("selection.editHint")}
              data-rows-edit-open
              className="flex items-center gap-1 rounded px-2 py-0.5 enabled:hover:bg-neutral-100 disabled:opacity-40 dark:enabled:hover:bg-neutral-800"
            >
              <Pencil size={14} /> {t("selection.edit")}
            </button>
          )}
          {template && (
            <button
              onClick={(e) => template.open(e.currentTarget)}
              disabled={template.disabled}
              title={template.disabled ? t("offline.unavailable") : undefined}
              data-rows-template-open
              className="flex items-center gap-1 rounded px-2 py-0.5 enabled:hover:bg-neutral-100 disabled:opacity-40 dark:enabled:hover:bg-neutral-800"
            >
              <LayoutTemplate size={14} /> {t("template.apply")}
            </button>
          )}
          <button
            onClick={() => void deleteSelected()}
            className="flex items-center gap-1 rounded px-2 py-0.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
          >
            <Trash2 size={14} /> {t("common.delete")}
          </button>
        </div>
      )}
      {/* The rows' + and ⋮⋮ buttons sit in the margin on the left. On paper there is neither: what sticks out would shift the sheet. */}
      <div ref={scrollRef} className={`thin-scroll overflow-x-auto print:@container ${actions ? "-ms-12 ps-12 print:ms-0 print:ps-0" : ""} ${compact ? "" : "pb-2"}`}>
        <GridNavContext.Provider value={true}>
        <div
          ref={gridRef}
          role="grid"
          aria-label={data.title || t("common.database")}
          onKeyDown={onGridKeyDown}
          {...keptFocus}
          className="nt-table inline-block min-w-full align-top"
          style={{ "--nt-paper-all": visible.reduce((sum, c) => sum + paperWidth(c.prop.type), 0) } as React.CSSProperties}
        >
          {/* Header: on paper it is repeated on every sheet that the rows go on to. */}
          <div className="break-inside-avoid print:table-header-group">
          <div role="row" className="flex border-b border-neutral-200 text-neutral-500 print:flex-wrap dark:border-neutral-800">
            <div className={`${gutter} flex items-center justify-center`}>
              {editable && (
                <input
                  type="checkbox"
                  aria-label={t("table.selectAll")}
                  data-print-hide
                  className="h-3.5 w-3.5 accent-blue-600 opacity-40 hover:opacity-100 checked:opacity-100"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
                />
              )}
            </div>
            {visible.map((c, i) => {
              const motion = columnMotion(i, c.prop.id);
              const width = widthOf(c);
              const narrow = isNarrow(width);
              const { description } = c.prop.config;
              return (
              <div
                key={c.prop.id}
                role="columnheader"
                style={{ ...roomOf(c.prop.type, width), ...motion.style }}
                {...about.on(c.prop)}
                draggable={structure && c.prop.type !== "title"}
                // Noted before the grip that resizes the column stops the event.
                onPointerDownCapture={(e) => {
                  headerPress.current = e.pointerType;
                  // It opens the menu, or begins to move the column.
                  if (structure) about.hide();
                }}
                onPointerDown={(e) => startColumnDrag(e, i)}
                // A mouse or a pen moves the column itself: the browser's own drag, of the header or of the block around
                // the view in a page, must not begin and cancel it. The page's editor leaves such a press alone too: it
                // would select the block as the pointer moves. A finger keeps the browser's drag.
                onMouseDown={(e) => headerPress.current !== "touch" && structure && c.prop.type !== "title" && e.preventDefault()}
                onDragStart={(e) => {
                  // In a page, the block around the view must not take over the drag (its preview and selection).
                  e.stopPropagation();
                  // Not offered (a linked view on a locked page): no header takes the drop. The drag is not cancelled: a
                  // cancelled one sends no dragend, which lib/dragGuard.ts waits for.
                  if (columnsMovable) drag.current = c.prop.id;
                }}
                onDragOver={(e) => structure && drag.current && c.prop.type !== "title" && e.preventDefault()}
                onDrop={() => drag.current && move(drag.current, c.prop.id)}
                onDragEnd={() => (drag.current = null)}
                className={`nt-table-column relative shrink-0 select-none border-e border-neutral-200 dark:border-neutral-800 ${motion.className}`}
              >
                {printing ? (
                  // The name alone, also of a narrow column. No button: Chromium leaves its text out of the row it repeats on the next sheets.
                  <div className="p-[0.4em]"><bdi>{c.prop.name}</bdi></div>
                ) : (
                <button
                  // Without a menu to open, it says what the column is for.
                  disabled={!structure && !description}
                  onClick={(e) => (structure ? setMenu({ propId: c.prop.id, anchor: e.currentTarget }) : about.toggle(c.prop, e.currentTarget))}
                  aria-label={narrow ? c.prop.name : undefined}
                  aria-description={description}
                  title={narrow && !description ? c.prop.name : undefined}
                  className={`flex min-h-8 w-full items-center gap-1.5 py-1.5 text-start enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800 ${narrow ? "justify-center" : "px-2"}`}
                >
                  <PropertyIcon type={c.prop.type} currency={c.prop.config.currency} size={14} />
                  {!narrow && (
                    <span dir={dirFor(c.prop.name)} className="truncate" title={description ? undefined : c.prop.name}>
                      {c.prop.name}
                    </span>
                  )}
                  {!narrow && description && <Info size={12} aria-hidden className="shrink-0 text-neutral-400" data-column-described />}
                </button>
                )}
                {structure && (
                  <div
                    onPointerDown={(e) => startResize(e, c.prop, width)}
                    className="absolute -end-1 top-0 z-10 h-full w-2 cursor-col-resize hover:bg-blue-400/40"
                  />
                )}
              </div>
              );
            })}
            {structure && (
              <button data-print-hide aria-label={t("table.addProperty")} onClick={(e) => setAdding(e.currentTarget)} className="flex w-10 shrink-0 items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800">
                <Plus size={16} />
              </button>
            )}
            {hidden.length > 0 && (
              <button data-print-hide onClick={(e) => setShowHidden(e.currentTarget)} className="shrink-0 px-2 text-xs hover:text-neutral-800 dark:hover:text-neutral-200">
                {t("table.hidden", { count: hidden.length })}
              </button>
            )}
          </div>
          </div>

          {groups ? (
            <>
            {limitGroups(groups, limit, (g) => !collapsed.has(g.key), sizeOf).map(({ group: g, rows: shownRows }) => {
              const open = !collapsed.has(g.key);
              const cut = shownRows.length < sizeOf(g);
              return (
                <Fragment key={g.key}>
                  <div role="row" aria-label={t("table.group", { name: g.label })} className="flex items-center gap-1.5 border-b border-neutral-200 py-1.5 ps-1 dark:border-neutral-800">
                    <button
                      aria-label={open ? t("table.collapseGroup") : t("table.expandGroup")}
                      aria-expanded={open}
                      onClick={() => toggleGroup(g.key)}
                      disabled={!actions || searching}
                      className="sticky start-1 flex items-center gap-1.5 rounded px-1 py-0.5 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800"
                    >
                      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {g.option ? <OptionChip option={g.option} status={groupProp?.type === "status"} /> : <span dir={dirFor(g.label)} className="font-medium">{g.label}</span>}
                      <span className="text-xs text-neutral-400">{sizeOf(g)}</span>
                    </button>
                    {view?.config.groupHeaderCalcs && <CalcSummary data={data} view={view} rows={g.rows} groupKey={g.key} columns={visible} className="ms-2" />}
                  </div>
                  {open && shownRows.map((r) => renderRow(r))}
                  {open && cut && !paging && <ShowMoreRows shown={limit} total={openRows(groups)} onMore={more} className="sticky start-0" />}
                  {open && !cut && editable && canMoveBetweenGroups(groupProp!.type) && (
                    <button
                      data-print-hide
                      onClick={() => addRow({ prop: groupProp!, key: g.key })}
                      className="sticky start-0 flex items-center gap-1.5 px-2 py-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                    >
                      <Plus size={14} /> {t("table.newRow")}
                    </button>
                  )}
                  {/* A group cut by the view's row limit still totals all its rows. */}
                  {open && (!cut || paging) && renderCalcs(g.rows, g.key)}
                </Fragment>
              );
            })}
            {paging && <ShowMoreRows shown={limit} total={openRows(groups)} onMore={more} paging={paging} className="sticky start-0" />}
            </>
          ) : (
            <>
              {tree
                ? (tree.length > limit ? tree.slice(0, limit) : tree).map((n) => renderRow(n.row, n))
                : (rows.length > limit ? rows.slice(0, limit) : rows).map((r) => renderRow(r))}
              <ShowMoreRows shown={Math.min(limit, (tree ?? rows).length)} total={(tree ?? rows).length} onMore={more} paging={paging} className="sticky start-0" />
              {renderCalcs(rows)}
            </>
          )}
          {rows.length === 0 && !editable && <div className="px-3 py-2 text-neutral-400">{t("table.noRows")}</div>}

        </div>
        </GridNavContext.Provider>
      </div>
      {editable && !(groups && canMoveBetweenGroups(groupProp!.type)) && (
        <button
          data-print-hide
          onClick={() => addRow()}
          className="flex w-full items-center gap-1.5 px-2 py-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <Plus size={14} /> {t("table.newRow")}
        </button>
      )}
      <div className="px-2 pt-1 text-xs text-neutral-400">
        {countLine(data, rows)}
      </div>

      {rowMenu && actions && menuRows(rowMenu.rowId).length > 0 && (
        <RowMenu
          data={data}
          rows={menuRows(rowMenu.rowId)}
          anchor={rowMenu.anchor}
          actions={actions}
          editable={editable}
          rowHref={rowHref}
          selectedNow={() => selectedNow.current}
          onEdit={edit && !edit.disabled ? () => edit.open(toElement(rowMenu.anchor)) : undefined}
          onTemplate={
            template && !template.disabled
              ? () => {
                  const ids = menuRows(rowMenu.rowId).map((r) => r.id);
                  setTemplating({ anchor: toElement(rowMenu.anchor), ids, ticked: ids.length > 1 });
                }
              : undefined
          }
          onClose={() => setRowMenu(null)}
          onDone={() => setSelected(new Set())}
        />
      )}

      {menu && menuProp && actions && (
        <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={settingsWidth(menuProp.type)}>
          <PropertySettings
            data={data}
            prop={menuProp}
            actions={actions}
            wrapped={columns.find((c) => c.prop.id === menuProp.id)?.col.wrap}
            onWrap={columnsMovable ? (wrap) => setColumn(menuProp.id, { wrap: wrap || undefined }) : undefined}
            onInsert={
              columnsMovable
                ? (side) => {
                    setInserting({ anchor: menu.anchor, beside: menuProp.id, side });
                    setMenu(null);
                  }
                : undefined
            }
            onDuplicated={(copy) => {
              placeNew((cols) => placeCopy(cols, copy.id, menuProp.id));
              // Not the menu of another column, opened while the copy was made.
              setMenu((now) => (now?.propId === menuProp.id ? null : now));
            }}
            onHide={
              menuProp.type === "title"
                ? undefined
                : () => {
                    setColumn(menuProp.id, { hidden: true });
                    setMenu(null);
                  }
            }
            onHideEverywhere={
              menuProp.type === "title" || !actions || !structure || data.views.length < 2
                ? undefined
                : () => {
                    hideInAllViews(data, actions, menuProp.id);
                    setMenu(null);
                  }
            }
            onDeleted={() => setMenu(null)}
          />
        </Popover>
      )}

      {calcMenu && view && actions && (
        <Popover anchor={calcMenu.anchor} onClose={() => setCalcMenu(null)} width={240}>
          <div className="max-h-80 overflow-y-auto">
            {[null, ...calcFunctionsFor(calcType(data, data.properties.find((p) => p.id === calcMenu.propId)!))].map((fn) => (
              <button
                key={fn ?? "none"}
                onClick={() => {
                  const calculations = { ...(view.config.calculations ?? {}) };
                  if (fn) calculations[calcMenu.propId] = fn;
                  else delete calculations[calcMenu.propId];
                  actions.updateView.mutate({ viewId: view.id, config: { calculations } });
                  setCalcMenu(null);
                }}
                className="flex w-full items-center rounded px-2 py-1.5 text-start hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {fn ? calcLabel(fn) : t("calc.none")}
              </button>
            ))}
          </div>
        </Popover>
      )}

      {adding && actions && (
        <Popover anchor={adding} onClose={() => setAdding(null)} width={260}>
          <NewPropertyPicker
            data={data}
            actions={actions}
            onPicked={() => setAdding(null)}
            onAdded={(property, needsSettings) => property && needsSettings && setMenu({ propId: property.id, anchor: adding })}
          />
        </Popover>
      )}

      {inserting && actions && (
        <Popover anchor={inserting.anchor} onClose={() => setInserting(null)} width={260}>
          <NewPropertyPicker
            data={data}
            actions={actions}
            onPicked={() => setInserting(null)}
            onAdded={(property, needsSettings) => {
              if (!property) return;
              placeNew((cols) => placeBeside(cols, property.id, inserting.beside, inserting.side));
              if (needsSettings) setMenu({ propId: property.id, anchor: inserting.anchor });
            }}
          />
        </Popover>
      )}

      {about.note}

      {showHidden && (
        <Popover anchor={showHidden} onClose={() => setShowHidden(null)} width={220}>
          {hidden.map((c) => (
            <button
              key={c.prop.id}
              disabled={!structure}
              onClick={() => {
                setColumn(c.prop.id, { hidden: false });
                if (hidden.length === 1) setShowHidden(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 enabled:hover:bg-neutral-100 dark:enabled:hover:bg-neutral-800"
            >
              <PropertyIcon type={c.prop.type} currency={c.prop.config.currency} size={14} />{" "}
              <span dir={dirFor(c.prop.name)} className="truncate" title={c.prop.name}>
                {c.prop.name}
              </span>
              {structure && <span className="ms-auto text-xs text-blue-600">{t("common.show")}</span>}
            </button>
          ))}
        </Popover>
      )}
    </div>
  );
}

/** Short labels shown before the result under a column. */

function columnValues(data: DatabaseData, prop: DatabaseProperty, rows = data.rows): { values: CellValue[]; type: PropertyType } {
  const values = rows.map((r) => (prop.type === "title" ? r.title : (r.values[prop.id] ?? null)));
  if (prop.type === "rollup") return rollupCalcInput(values, data.rollupTargets[prop.id] ?? null);
  if (prop.type === "formula") return formulaCalcInput(values);
  return { values, type: prop.type };
}

/** Type that decides which calculations a column offers (rollups use what they compute). */
function calcType(data: DatabaseData, prop: DatabaseProperty): PropertyType {
  return columnValues(data, prop).type;
}

// Results by list of rows (a new list whenever the data, the filters or the sorts change), then by column and function:
// a table re-renders on every hover or drag, and going through thousands of rows each time would show.
const calcCache = new WeakMap<DatabaseRow[], Map<DatabaseProperty, Map<CalcFunction, ReturnType<typeof computeCalc> | null>>>();

function calcColumn(data: DatabaseData, prop: DatabaseProperty, fn: CalcFunction, rows: DatabaseRow[]) {
  let byProp = calcCache.get(rows);
  if (!byProp) calcCache.set(rows, (byProp = new Map()));
  let byFn = byProp.get(prop);
  if (!byFn) byProp.set(prop, (byFn = new Map()));
  if (byFn.has(fn)) return byFn.get(fn)!;
  const { values, type } = columnValues(data, prop, rows);
  const result = calcFunctionsFor(type).includes(fn) ? computeCalc(fn, values, type) : null;
  byFn.set(fn, result);
  return result;
}

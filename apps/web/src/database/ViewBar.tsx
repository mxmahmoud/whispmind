import { lazy, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  ChevronLeft,
  ClipboardList,
  Copy,
  Download,
  GitFork,
  Link2,
  Eye,
  LayoutTemplate,
  EyeOff,
  ListFilter,
  Lock,
  MoreHorizontal,
  Palette,
  Plus,
  Rows3,
  Search,
  Settings2,
  SquareKanban,
  Table2,
  List,
  LayoutGrid,
  CalendarDays,
  GanttChart,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import {
  t,
  BODY_PREVIEW_VIEWS,
  ROW_LIMIT_PRESETS,
  ROW_LIMIT_VIEWS,
  rowLimitOf,
  bodyPreviewOf,
  type BodyPreviewMode,
  dependencyProps,
  subItemProps,
  type MessageKey,
  canGroupBy,
  calendarDateProp,
  VIEW_TYPES,
  isActiveFilter,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseViewInfo,
  type ViewConfig,
  type ViewSort,
  type ViewType,
  atLeast,
  filterGroupLeaves,
  orderedColumns,
} from "@whispmind/shared";
import { Popover } from "./Popover";
import { NewPropertyPicker, PropertySettings, settingsWidth } from "./PropertySettings";
import { placeCopy } from "./columnWidth";
import { TemplatesMenu } from "./TemplatesMenu";
import { FormDialog } from "./FormDialog";
import { CsvImportDialog, pickCsv } from "./CsvImport";
import { PropertyIcon } from "./icons";
import { AddFilterMenu, FilterBar, newFilter, type FilterFocus } from "./Filters";
import { FormatRulesEditor } from "./FormatRules";
import { appendNode, editableTree, treePatch } from "./filterTree";
import { hideInAllViews } from "./DatabaseTable";
import { boardGroupProp } from "./BoardView";
import type { useDatabaseActions } from "./hooks";
import { askConfirm, forInputMethod } from "../lib/confirm";
import { menuField, useIsMobile } from "../lib/mobile";
import { useSession } from "../lib/session";
import { dirFor, inlineSign, isRtl } from "../lib/direction";
import { pageIcon } from "../lib/icons";
import { IconPanel, remember } from "../components/IconPicker";
import { movedTab, trackTabDrag, type TabPlace } from "./viewTabs";

type Actions = ReturnType<typeof useDatabaseActions>;

// Loaded when the tool is first used: a database page must not carry the editor of routines before that.
const DatabaseRoutines = lazy(() => import("../routines/DatabaseRoutines").then((m) => ({ default: m.DatabaseRoutines })));

export const viewTypeLabel = (type: ViewType) => t(`view.${type}` as MessageKey);

const VIEW_ICONS: Record<ViewType, typeof Table2> = { table: Table2, board: SquareKanban, list: List, gallery: LayoutGrid, calendar: CalendarDays, timeline: GanttChart };
const DATE_TYPES = ["date", "created_time", "last_edited_time"];

export function ViewIcon({ type, size = 14 }: { type: ViewType; size?: number }) {
  const Icon = VIEW_ICONS[type] ?? Table2;
  return <Icon size={size} className="shrink-0" />;
}

/** The icon of a view's tab: its own, or that of its layout. The original project's drawings ("lucide:star") are not among ours. */
export function ViewTabIcon({ view, size = 14 }: { view: Pick<DatabaseViewInfo, "type" | "config">; size?: number }) {
  const { icon } = view.config;
  const own = typeof icon === "string" && !icon.startsWith("lucide:") ? pageIcon(icon) : null;
  if (!own) return <ViewIcon type={view.type} size={size} />;
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center leading-none" style={{ minWidth: size, fontSize: size }} data-view-icon>
      {own}
    </span>
  );
}

const control =
  "rounded border border-neutral-200 bg-transparent px-1.5 py-1 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900";
const menuItem = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-neutral-100 dark:hover:bg-neutral-800";
const inUse = "text-blue-600 dark:text-blue-400";

type PopoverKind = "view" | "icon" | "add" | "filter" | "sort" | "group" | "date" | "props" | "more" | "templates" | "format";

/** One tool of the current view. The strip and, on a phone, the list behind "More" are drawn from the same entries. */
interface ViewTool {
  kind: "filter" | "sort" | "group" | "date" | "format" | "props" | "templates" | "automations" | "form";
  icon: typeof Table2;
  label: string;
  /** How many filters, sorts or rules are set; shown after the label. */
  count?: number;
  /** Drawn in the "in use" colour. */
  on?: boolean;
  /** Keeps its button on a phone. The others become rows behind "More". */
  onPhone?: boolean;
  /** Where tests and the screenshot script find the tool, as a button or as a row. */
  marker?: "data-automations-button" | "data-format-button" | "data-database-form-button";
  /** Opens the tool. A popover hangs from `anchor`. */
  open: (anchor: HTMLElement) => void;
  /** What a press does, where the label doesn't say it, and whether what it shows and hides is there now. */
  title?: string;
  expanded?: boolean;
}

const HIDDEN_BARS = "whispmind-hidden-filter-bars";
const HIDDEN_BARS_KEPT = 500;
function readHiddenBars(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(HIDDEN_BARS) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Whether the filters of a view are out of sight, as somebody chose on this device. They apply all the same. */
function useHiddenBar(viewId: string): [boolean, (hidden: boolean) => void] {
  const [hidden, setHidden] = useState(readHiddenBars);
  return [
    hidden.includes(viewId),
    (hide) => {
      // Read again: another tab may have hidden one meanwhile.
      const next = [...readHiddenBars().filter((id) => id !== viewId), ...(hide ? [viewId] : [])].slice(-HIDDEN_BARS_KEPT);
      setHidden(next);
      try {
        localStorage.setItem(HIDDEN_BARS, JSON.stringify(next));
      } catch {
        // Private browsing: it holds for as long as the page is open.
      }
    },
  ];
}

/** A tool's icon, label and count, the same on its button and on its row. */
function ToolFace({ tool }: { tool: ViewTool }) {
  return (
    <>
      <tool.icon size={14} className="shrink-0" /> {tool.label}
      {tool.count ? ` (${tool.count})` : ""}
    </>
  );
}

/** View tabs, and the buttons that set the filters, sorts, groups and visible properties of the current view. */
export function ViewBar({
  data,
  view,
  onSelect,
  actions,
  editable,
  rowsEditable = editable,
  structureEditable = editable,
  search = "",
  onSearch,
}: {
  data: DatabaseData;
  view: DatabaseViewInfo;
  onSelect: (viewId: string) => void;
  actions?: Actions;
  /** The views, columns and templates can be changed (not when the database is locked). */
  editable: boolean;
  /** The rows can be changed (still true when the database is locked). */
  rowsEditable?: boolean;
  /** The columns themselves can be added, changed and deleted (not when the database is locked). */
  structureEditable?: boolean;
  /** The words in the search box, which filter the rows shown. */
  search?: string;
  /** Absent: no search box. */
  onSearch?: (query: string) => void;
}) {
  const [menu, setMenu] = useState<{ kind: PopoverKind; anchor: HTMLElement } | null>(null);
  /** The file whose rows are to be added. */
  const [csv, setCsv] = useState<File | null>(null);
  const close = () => setMenu(null);
  const [automations, setAutomations] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const guest = useSession().user?.role === "guest";
  const phone = useIsMobile();
  // The search box stays open while it holds words, wherever the focus is. One that comes back with the page has them from
  // the start, and stays open when they are taken out by hand.
  const [searchOpened, setSearchOpened] = useState(!!search);
  // Only a box that its button opened takes the focus: on coming back, the page stays where it was left.
  const [searchPressed, setSearchPressed] = useState(false);
  const searchOpen = searchOpened || !!search;
  const bar = useRef<HTMLDivElement>(null);
  const magnifier = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const backToMagnifier = useRef(false);
  const closeSearch = () => {
    backToMagnifier.current = true;
    onSearch?.("");
    setSearchOpened(false);
  };
  // The field had the focus and is gone. On a wide screen the magnifier is only drawn again now.
  useEffect(() => {
    if (searchOpen || !backToMagnifier.current) return;
    backToMagnifier.current = false;
    magnifier.current?.focus();
    // A phone had the box at the top of its screen (see SearchBox), and the bar out of sight above it.
    if (phone) bar.current?.scrollIntoView({ block: "nearest" });
  }, [searchOpen, phone]);
  // A tab moved with a mouse or a pen, and the place it is over.
  const tabs = useRef<HTMLDivElement>(null);
  const [tabDrag, setTabDrag] = useState<{ id: string; place: TabPlace } | null>(null);
  const tabPress = useRef<ReturnType<typeof trackTabDrag> | null>(null);
  useEffect(() => () => tabPress.current?.cancel(), []);
  const viewIds = data.views.map((v) => v.id);
  const moveTab = (from: number, index: number) => {
    const order = movedTab(viewIds, from, index);
    if (order) actions?.reorderViews.mutate(order);
  };
  const startTabDrag = (e: React.PointerEvent, from: number) => {
    const strip = tabs.current;
    // A finger scrolls the tabs: for it, and for the keyboard, their places are changed in the view's menu.
    if (!editable || !actions || !strip || data.views.length < 2 || e.button !== 0 || e.pointerType === "touch") return;
    tabPress.current?.cancel();
    const over = (place: TabPlace | null) => {
      document.body.classList.toggle("nt-dragging-column", !!place);
      setTabDrag(place && { id: viewIds[from]!, place });
    };
    tabPress.current = trackTabDrag({
      rects: () => [...strip.querySelectorAll("[role='tab']")].map((tab) => tab.getBoundingClientRect()),
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
      sign: inlineSign(strip),
      onMove: over,
      onEnd: (place) => {
        over(null);
        if (place) moveTab(from, place.index);
      },
    });
  };
  /** Where the line is drawn that shows the place, in the strip. */
  const lineAt = ({ x, top, bottom }: TabPlace) => {
    const strip = tabs.current!;
    const box = strip.getBoundingClientRect();
    return { left: x - box.left + strip.scrollLeft - 1, top: top - box.top, height: bottom - top };
  };
  const config = view.config;
  const save = (patch: Partial<ViewConfig>) => actions?.updateView.mutate({ viewId: view.id, config: patch });
  // The chip whose popover is open, for the view it belongs to.
  const [focused, setFocused] = useState<{ viewId: string; focus: FilterFocus }>({ viewId: view.id, focus: null });
  const filterFocus = focused.viewId === view.id ? focused.focus : null;
  const setFilterFocus = (focus: FilterFocus) => setFocused({ viewId: view.id, focus });
  const simpleFilters = config.simpleFilters ?? [];
  const advancedFilters = filterGroupLeaves(editableTree(config));
  const hasFilters = simpleFilters.length > 0 || advancedFilters.length > 0;
  const [barPutAway, putBarAway] = useHiddenBar(view.id);
  // Readers have no button that would bring it back.
  const barHidden = barPutAway && editable;
  const activeFilters = [...simpleFilters, ...advancedFilters].filter((f) => isActiveFilter(f, data)).length;
  const sorts = (config.sorts ?? []).filter((s) => data.properties.some((p) => p.id === s.propertyId)).length;
  const groupProp = view.type === "board" ? boardGroupProp(data, view) : data.properties.find((p) => p.id === config.groupBy);
  const dateProp = view.type === "calendar" || view.type === "timeline" ? calendarDateProp(data.properties, config.dateProperty) : undefined;
  // Fingers need 44 px.
  const toolClass = (on?: boolean) =>
    `flex shrink-0 items-center gap-1 rounded px-1.5 py-1 whitespace-nowrap hover:bg-neutral-100 dark:hover:bg-neutral-800 ${phone ? "min-h-11 min-w-11 justify-center " : ""}${on ? inUse : "text-neutral-500"}`;

  // What this view type and this person's role offer, in the order shown.
  const popover = (kind: PopoverKind) => (anchor: HTMLElement) => setMenu({ kind, anchor });
  const routines: ViewTool = { kind: "automations", icon: Zap, label: t("routine.nav.title"), marker: "data-automations-button", open: () => setAutomations(true) };
  const tools: ViewTool[] = [];
  if (editable) {
    tools.push(
      {
        kind: "filter",
        icon: ListFilter,
        label: t("view.filter"),
        count: activeFilters,
        on: activeFilters > 0,
        onPhone: true,
        // With filters it shows and hides them, and more are added beside them.
        ...(hasFilters ? { open: () => putBarAway(!barHidden), title: barHidden ? t("view.barShow") : t("view.barHide"), expanded: !barHidden } : { open: popover("filter") }),
      },
      { kind: "sort", icon: ArrowUpDown, label: t("view.sort"), count: sorts, on: sorts > 0, onPhone: true, open: popover("sort") },
    );
    if (view.type === "table" || view.type === "board")
      tools.push({ kind: "group", icon: Rows3, label: view.type === "board" ? t("view.columns") : t("view.group"), on: !!groupProp && view.type === "table", open: popover("group") });
    if (view.type === "calendar" || view.type === "timeline")
      tools.push({ kind: "date", icon: CalendarDays, label: dateProp?.name ?? t("view.dateProperty"), open: popover("date") });
    if (view.type !== "timeline") {
      const rules = config.formatRules?.length ?? 0;
      tools.push({ kind: "format", icon: Palette, label: t("format.button"), count: rules, on: rules > 0, marker: "data-format-button", open: popover("format") });
    }
    tools.push(
      { kind: "props", icon: Eye, label: t("row.properties"), open: popover("props") },
      { kind: "templates", icon: LayoutTemplate, label: t("template.button"), on: data.templates.length > 0, open: popover("templates") },
      routines,
    );
    // Guests publish nothing, so a form neither.
    if (atLeast(data.role, "editor") && !guest)
      tools.push({ kind: "form", icon: ClipboardList, label: t("dbForm.button"), marker: "data-database-form-button", open: () => setFormOpen(true) });
  } else if (rowsEditable) tools.push(routines);
  // A phone has no room for the whole strip of an editable view. A locked database's two buttons fit as they are.
  const folded = phone && editable;
  const strip = folded ? tools.filter((tool) => tool.onPhone) : tools;
  const rows = folded ? tools.filter((tool) => !tool.onPhone) : [];
  const moreItem = phone ? `${menuItem} min-h-11` : menuItem;
  // In the strip, in place of the magnifier. A phone's strip has no room for it: there it is a row under the bar.
  const searchBox = onSearch && searchOpen && (
    <SearchBox
      field={searchField}
      phone={phone}
      takesFocus={searchPressed}
      query={search}
      onChange={onSearch}
      onClose={closeSearch}
      onLeave={() => setSearchOpened(false)}
    />
  );

  // Only one tab row when there is a single view and nothing to configure.
  if (!actions && data.views.length < 2) return null;

  return (
    // The tabs, and from a small screen up the tools, each scroll inside their own strip: the page never gets wider
    // than the screen.
    <div ref={bar} className="flex min-w-0 flex-wrap items-center gap-1 border-b border-neutral-200 pb-1 text-sm dark:border-neutral-800">
      <div
        role="tablist"
        aria-label={t("view.tabs")}
        data-view-tabs
        ref={tabs}
        className="relative flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:flex-wrap sm:overflow-visible"
      >
        {data.views.map((v, i) => (
          <button
            key={v.id}
            role="tab"
            onPointerDown={(e) => startTabDrag(e, i)}
            // The browser's own drag, of the block around the view in a page, must not begin. What had the focus loses it all the same, so
            // that a cell being edited is saved.
            onMouseDown={(e) => {
              if (!editable || e.button !== 0) return;
              (document.activeElement as HTMLElement | null)?.blur?.();
              e.preventDefault();
            }}
            aria-selected={v.id === view.id}
            onClick={(e) => (v.id === view.id ? editable && setMenu({ kind: "view", anchor: e.currentTarget }) : onSelect(v.id))}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2 py-1 ${tabDrag?.id === v.id ? "opacity-50 " : ""}${v.id === view.id ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-800 dark:text-neutral-100" : "text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"}`}
          >
            <ViewTabIcon view={v} /> <span dir={dirFor(v.name)} className="max-w-40 truncate">{v.name}</span>
          </button>
        ))}
        {tabDrag && <span aria-hidden className="pointer-events-none absolute w-0.5 rounded bg-blue-500" style={lineAt(tabDrag.place)} data-tab-place />}
        {editable && (
          <button
            data-print-hide
            aria-label={t("view.add")}
            onClick={(e) => setMenu({ kind: "add", anchor: e.currentTarget })}
            className="shrink-0 rounded p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Plus size={16} />
          </button>
        )}
      </div>
      {data.locked && (
        <span
          title={t("lock.databaseHint")}
          data-database-locked
          className="ms-1 flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
        >
          <Lock size={12} /> {t("lock.badge")}
        </span>
      )}
      {actions && (
        // Scrolls on its own when narrower than its tools, so a small screen never pans the whole page. A phone never
        // scrolls it: what is out of sight there is not found, so the strip wraps if it ever has to.
        <div
          className={`ms-auto flex max-w-full min-w-0 items-center gap-0.5 ${phone ? "flex-wrap justify-end" : "overflow-x-auto [scrollbar-width:none]"}`}
          data-print-hide
          data-view-tools
        >
          {onSearch && (phone || !searchOpen) && (
            <button
              ref={magnifier}
              type="button"
              className={toolClass(searchOpen)}
              onClick={() => {
                setSearchOpened(true);
                setSearchPressed(true);
                // Open already, on a phone. A box that opens takes the focus itself.
                searchField.current?.focus();
              }}
              aria-label={t("view.search")}
              aria-expanded={searchOpen}
              title={t("view.search")}
              data-view-search-button
            >
              <Search size={16} className="shrink-0" />
            </button>
          )}
          {!phone && searchBox}
          {strip.map((tool) => (
            <button key={tool.kind} className={toolClass(tool.on)} title={tool.title} aria-expanded={tool.expanded} onClick={(e) => tool.open(e.currentTarget)} {...(tool.marker && { [tool.marker]: true })}>
              <ToolFace tool={tool} />
            </button>
          ))}
          <button
            // With its word on it, the button is named by what it shows.
            aria-label={folded ? undefined : t("view.exportImport")}
            className={toolClass()}
            onClick={(e) => setMenu({ kind: "more", anchor: e.currentTarget })}
            data-view-more={folded || undefined}
          >
            <MoreHorizontal size={16} />
            {folded && ` ${t("view.more")}`}
          </button>
        </div>
      )}
      {menu?.kind === "templates" && <TemplatesMenu data={data} anchor={menu.anchor} onClose={close} onAdded={(rowId) => actions?.added.add(rowId)} />}
      {automations && (
        <Suspense fallback={null}>
          {/* Whoever edits the page of a linked view may still only read its database. */}
          <DatabaseRoutines databaseId={data.id} canAdd={atLeast(data.role, "editor")} onClose={() => setAutomations(false)} />
        </Suspense>
      )}
      {formOpen && <FormDialog data={data} onClose={() => setFormOpen(false)} />}
      {menu?.kind === "more" && actions && (
        <Popover anchor={menu.anchor} onClose={close} width={editable ? 300 : 260}>
          {rows.length > 0 && (
            <div className="mb-1 border-b border-neutral-200 pb-1 dark:border-neutral-800">
              {rows.map((tool) => (
                <button
                  key={tool.kind}
                  className={`${menuItem} min-h-11 ${tool.on ? inUse : ""}`}
                  onClick={() => {
                    // The row goes with the list: what the tool opens hangs from "More", and the focus returns there.
                    const { anchor } = menu;
                    anchor.focus({ preventScroll: true });
                    close();
                    tool.open(anchor);
                  }}
                  data-view-tool={tool.kind}
                  {...(tool.marker && { [tool.marker]: true })}
                >
                  <ToolFace tool={tool} />
                </button>
              ))}
            </div>
          )}
          {editable && <StructureOptions data={data} actions={actions} />}
          <a className={moreItem} href={`/api/databases/${data.id}/export?viewId=${view.id}`} download onClick={close}>
            <Download size={14} /> {t("view.exportCsv")}
          </a>
          <a className={moreItem} href={`/api/databases/${data.id}/export?viewId=${view.id}&sep=semicolon`} download onClick={close}>
            <Download size={14} /> {t("view.exportExcel")}
          </a>
          <a className={moreItem} href={`/api/databases/${data.id}/export?format=json`} download onClick={close}>
            <Download size={14} /> {t("view.exportJson")}
          </a>
          {editable && atLeast(data.role, "editor") && (
            <button
              className={moreItem}
              onClick={() => {
                close();
                void pickCsv().then(setCsv);
              }}
            >
              <Upload size={14} /> {t("view.importCsv")}
            </button>
          )}
        </Popover>
      )}

      {csv && <CsvImportDialog databaseId={data.id} file={csv} onImported={() => void actions?.refresh()} onClose={() => setCsv(null)} />}

      {menu?.kind === "view" && actions && (
        <Popover anchor={menu.anchor} onClose={close} width={240}>
          <ViewMenu
            view={view}
            canDelete={data.views.length > 1}
            actions={actions}
            onIcon={() => setMenu({ kind: "icon", anchor: menu.anchor })}
            onBefore={viewIds[0] === view.id ? undefined : () => moveTab(viewIds.indexOf(view.id), viewIds.indexOf(view.id) - 1)}
            onAfter={viewIds.at(-1) === view.id ? undefined : () => moveTab(viewIds.indexOf(view.id), viewIds.indexOf(view.id) + 2)}
            onDuplicated={onSelect}
            onClose={close}
          />
        </Popover>
      )}
      {menu?.kind === "icon" && actions && (
        <IconPanel
          anchor={menu.anchor}
          hasIcon={!!config.icon}
          onClose={close}
          onPick={(icon) => {
            if (icon) remember(icon);
            // Null and not nothing: a setting that isn't there is left as it is.
            save({ icon });
            close();
          }}
        />
      )}
      {menu?.kind === "add" && actions && (
        <Popover anchor={menu.anchor} onClose={close} width={200}>
          <div className="px-2 py-1 text-xs text-neutral-500">{t("view.new")}</div>
          {VIEW_TYPES.map((type) => (
            <button
              key={type}
              className={menuItem}
              onClick={async () => {
                close();
                const count = data.views.filter((v) => v.type === type).length;
                const name = count ? `${viewTypeLabel(type)} ${count + 1}` : viewTypeLabel(type);
                const { view: created } = await actions.createView.mutateAsync({ name, type });
                onSelect(created.id);
              }}
            >
              <ViewIcon type={type} /> {viewTypeLabel(type)}
            </button>
          ))}
        </Popover>
      )}
      {menu?.kind === "filter" && (
        <AddFilterMenu
          anchor={menu.anchor}
          data={data}
          config={config}
          onClose={close}
          onAdd={(p) => {
            close();
            putBarAway(false);
            save({ simpleFilters: [...simpleFilters, newFilter(p, data)] });
            setFilterFocus(simpleFilters.length);
          }}
          onAdvanced={() => {
            close();
            putBarAway(false);
            const first = data.properties.find((p) => p.type !== "button");
            if (!advancedFilters.length && first) save(treePatch(appendNode(editableTree(config), [], newFilter(first, data))));
            setFilterFocus("advanced");
          }}
        />
      )}
      {actions && phone && searchBox}
      {actions && hasFilters && !barHidden && (
        <FilterBar data={data} config={config} editable={editable} onChange={save} focus={filterFocus} setFocus={setFilterFocus} />
      )}
      {menu?.kind === "format" && (
        <Popover anchor={menu.anchor} onClose={close} width={560}>
          <FormatRulesEditor data={data} config={config} onChange={save} />
        </Popover>
      )}
      {menu?.kind === "sort" && (
        <Popover anchor={menu.anchor} onClose={close} width={380}>
          <SortEditor properties={data.properties} sorts={config.sorts ?? []} onChange={(sorts) => save({ sorts })} />
        </Popover>
      )}
      {menu?.kind === "group" && (
        <Popover anchor={menu.anchor} onClose={close} width={240}>
          <div className="px-2 py-1 text-xs text-neutral-500">{view.type === "board" ? t("view.columnPerValue") : t("view.groupBy")}</div>
          <div className="max-h-72 overflow-y-auto">
            {view.type === "table" && (
              <button className={menuItem} onClick={() => (save({ groupBy: null, collapsedGroups: [] }), close())}>
                <span className="w-3.5" /> {t("calc.none")} {!groupProp && <span className="ms-auto text-blue-600">✓</span>}
              </button>
            )}
            {data.properties
              .filter((p) => canGroupBy(p.type))
              .map((p) => (
                <button key={p.id} className={menuItem} onClick={() => (save({ groupBy: p.id, collapsedGroups: [] }), close())}>
                  <PropertyIcon type={p.type} currency={p.config.currency} /> <span dir={dirFor(p.name)} className="truncate">{p.name}</span>
                  {groupProp?.id === p.id && <span className="ms-auto text-blue-600">✓</span>}
                </button>
              ))}
          </div>
        </Popover>
      )}
      {menu?.kind === "date" && (
        <Popover anchor={menu.anchor} onClose={close} width={240}>
          <div className="px-2 py-1 text-xs text-neutral-500">{t("view.calendarBy")}</div>
          {data.properties
            .filter((p) => DATE_TYPES.includes(p.type))
            .map((p) => (
              <button key={p.id} className={menuItem} onClick={() => (save({ dateProperty: p.id }), close())}>
                <PropertyIcon type={p.type} currency={p.config.currency} /> <span dir={dirFor(p.name)} className="truncate">{p.name}</span>
                {dateProp?.id === p.id && <span className="ms-auto text-blue-600">✓</span>}
              </button>
            ))}
        </Popover>
      )}
      {menu?.kind === "props" && (
        <PropertiesMenu anchor={menu.anchor} onClose={close} data={data} config={config} table={view.type === "table"} save={save} actions={structureEditable ? actions : undefined}>
          {view.type === "gallery" && (
            <label className={`${menuItem} cursor-pointer`}>
              <input type="checkbox" className="accent-blue-600" checked={config.showPreview !== false} onChange={(e) => save({ showPreview: e.target.checked })} />
              {t("view.showPreview")}
            </label>
          )}
          {view.type === "gallery" && (
            <label className="block px-2 py-1.5 text-xs text-neutral-500">
              {t("view.previewSource")}
              <select className="mt-1 block w-full rounded border border-neutral-200 bg-transparent p-1.5 text-sm dark:border-neutral-700"
                value={config.previewPropertyId ?? ""} onChange={e => save({ previewPropertyId: e.target.value || null })}>
                <option value="">{t("view.previewLegacy")}</option>
                {config.previewPropertyId && !data.properties.some(p => p.id === config.previewPropertyId && p.type === "file") &&
                  <option value={config.previewPropertyId} disabled>{t("view.previewUnavailable")}</option>}
                {data.properties.filter(p => p.type === "file").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {view.type === "gallery" && (
            <div className="px-2 py-1.5">
              <div className="mb-1 text-xs text-neutral-500">{t("view.cardSize")}</div>
              <div className="flex rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label={t("view.cardSize")}>
                {(["small", "medium", "large"] as const).map((size) => (
                  <button
                    key={size}
                    role="radio"
                    aria-checked={(config.cardSize ?? "medium") === size}
                    onClick={() => save({ cardSize: size })}
                    className={`flex-1 rounded px-2 py-1 text-xs ${
                      (config.cardSize ?? "medium") === size
                        ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100"
                        : "text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                    }`}
                  >
                    {t(size === "small" ? "view.cardSmall" : size === "medium" ? "view.cardMedium" : "view.cardLarge")}
                  </button>
                ))}
              </div>
            </div>
          )}
          {view.type === "gallery" && config.showPreview !== false && ([
            { label: "view.imageFit", value: config.imageFit ?? "auto", key: "imageFit",
              options: [["cover", "view.imageFitCover"], ["contain", "view.imageFitContain"], ["auto", "view.imageFitAuto"]] },
            { label: "view.previewAspect", value: config.previewAspect ?? "auto", key: "previewAspect",
              options: [["landscape", "view.previewLandscape"], ["portrait", "view.previewPortrait"], ["auto", "view.imageFitAuto"]] },
          ] as const).map(({ label, value, key, options }) => (
            <div key={key} className="px-2 py-1.5">
              <div className="mb-1 text-xs text-neutral-500">{t(label)}</div>
              <div className="flex rounded-md border border-neutral-200 p-0.5 dark:border-neutral-700" role="radiogroup" aria-label={t(label)}>
                {options.map(([option, text]) => (
                  <button
                    key={option}
                    role="radio"
                    aria-checked={value === option}
                    onClick={() => save({ [key]: option })}
                    className={`flex-1 rounded px-2 py-1 text-xs ${
                      value === option
                        ? "bg-neutral-100 font-medium text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100"
                        : "text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800"
                    }`}
                  >
                    {t(text)}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {BODY_PREVIEW_VIEWS[view.type] && (
            <label className="block px-2 py-1.5 text-xs text-neutral-500">
              {t("view.bodyPreview")}
              <select className="mt-1 block w-full rounded border border-neutral-200 bg-transparent p-1.5 text-sm dark:border-neutral-700"
                value={bodyPreviewOf(view) ?? "none"} onChange={e => save({ bodyPreview: e.target.value as BodyPreviewMode })}>
                <option value="none">{t("view.bodyNone")}</option>
                {BODY_PREVIEW_VIEWS[view.type]!.map(mode => (
                  <option key={mode} value={mode}>{t(mode === "full" ? "view.bodyFull" : "view.bodyExcerpt")}</option>
                ))}
              </select>
            </label>
          )}
          {ROW_LIMIT_VIEWS.includes(view.type) && (
            <label className="block px-2 py-1.5 text-xs text-neutral-500">
              {t("view.rowLimit")}
              <select className="mt-1 block w-full rounded border border-neutral-200 bg-transparent p-1.5 text-sm dark:border-neutral-700"
                value={rowLimitOf(view) ?? ""} onChange={e => save({ rowLimit: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{t("view.rowLimitAll")}</option>
                {[...new Set([...ROW_LIMIT_PRESETS, ...(rowLimitOf(view) ? [rowLimitOf(view)!] : [])])].sort((a, b) => a - b).map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
          {view.type === "table" && config.groupBy && (
            <label className="flex items-center gap-2 px-2 py-1.5 text-xs text-neutral-500">
              <input type="checkbox" checked={!!config.groupHeaderCalcs} onChange={e => save({ groupHeaderCalcs: e.target.checked })} />
              {t("view.groupHeaderCalcs")}
            </label>
          )}
        </PropertiesMenu>
      )}
    </div>
  );
}

/** The search box of the view bar. Its words filter the rows as they are typed; Escape or the cross empties and closes it. */
function SearchBox({
  field,
  phone,
  takesFocus,
  query,
  onChange,
  onClose,
  onLeave,
}: {
  field: RefObject<HTMLInputElement | null>;
  phone: boolean;
  takesFocus: boolean;
  query: string;
  onChange: (query: string) => void;
  onClose: () => void;
  /** The field was left empty. */
  onLeave: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Left by a press, the box waits for the release: the tools and the rows move when it goes, and a click whose press and
  // release hit two different things is lost. It goes before the click, so that a menu opens where its button is then.
  const pressing = useRef(false);
  const left = useRef(false);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    const down = () => {
      pressing.current = true;
    };
    const up = () => {
      pressing.current = false;
      if (left.current) leave.current();
    };
    window.addEventListener("mousedown", down, true);
    window.addEventListener("mouseup", up, true);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("mouseup", up, true);
    };
  }, []);
  const [typing, setTyping] = useState(false);
  // The keyboard of a phone takes half the screen: the box goes to the top, so that the rows found are seen above the
  // keys. Once more when the keyboard is up, because the page may be too short to scroll that far before.
  useEffect(() => {
    if (!phone || !typing) return;
    const toTop = () => box.current?.scrollIntoView({ block: "start" });
    toTop();
    const screen = window.visualViewport;
    screen?.addEventListener("resize", toTop, { once: true });
    return () => screen?.removeEventListener("resize", toTop);
  }, [phone, typing]);
  return (
    <div
      ref={box}
      role="search"
      data-view-search
      data-print-hide
      className={`flex items-center gap-1 rounded text-neutral-500 ring-1 ring-neutral-200 ring-inset focus-within:ring-neutral-400 dark:text-neutral-400 dark:ring-neutral-700 dark:focus-within:ring-neutral-500 ${
        phone ? "w-full ps-2" : "shrink-0 px-1.5 py-1"
      }`}
    >
      <Search size={16} className={`shrink-0 ${query ? inUse : ""}`} />
      <input
        ref={field}
        autoFocus={takesFocus}
        type="search"
        enterKeyHint="search"
        maxLength={200}
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (forInputMethod(e.nativeEvent)) return;
          if (e.key === "Escape") {
            // Kept from the side panel and the dialogs, which an Escape closes too.
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else if (e.key === "Enter" && phone) e.currentTarget.blur();
        }}
        onFocus={() => {
          setTyping(true);
          left.current = false;
        }}
        onBlur={() => {
          setTyping(false);
          // With words in it, the box stays.
          if (query) return;
          if (pressing.current) left.current = true;
          else onLeave();
        }}
        placeholder={t("view.searchPlaceholder")}
        aria-label={t("view.search")}
        className={`min-w-0 bg-transparent text-neutral-900 outline-none placeholder:text-neutral-400 dark:text-neutral-100 dark:placeholder:text-neutral-500 [&::-webkit-search-cancel-button]:hidden ${phone ? "min-h-11 flex-1" : "w-48"}`}
      />
      {(phone || query) && (
        <button
          type="button"
          // The field keeps the focus until the click: pressing the cross is not leaving the box.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClose}
          aria-label={t("view.searchClear")}
          title={t("view.searchClear")}
          data-view-search-clear
          className={`flex shrink-0 items-center justify-center rounded hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 ${phone ? "min-h-11 min-w-11" : "h-5 w-5"}`}
        >
          <X size={phone ? 16 : 14} />
        </button>
      )}
    </div>
  );
}

/**
 * The Properties menu of a view: which columns it shows, and the columns themselves (settings, a new one).
 * The only place to change them in views without a header (list, gallery, calendar…) and on a phone, where
 * a table shows as cards.
 */
function PropertiesMenu({
  anchor,
  onClose,
  data,
  config,
  table,
  save,
  actions,
  children,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  data: DatabaseData;
  config: ViewConfig;
  /** The view is a table, whose columns can wrap their text (also where it shows as cards). */
  table: boolean;
  save: (patch: Partial<ViewConfig>) => void;
  /** Absent when the columns can't be changed (a locked database): the menu then only shows and hides them. */
  actions?: Actions;
  /** Options of the view type shown above the list (a gallery's preview and card size). */
  children?: ReactNode;
}) {
  // The list, a new column's type, or one column's settings.
  const [panel, setPanel] = useState<"list" | "new" | { propId: string }>("list");
  const all = orderedColumns(data.properties, config.columns);
  // As last drawn: a column can be hidden here while a copy of another one is made.
  const lastDrawn = useRef(all);
  lastDrawn.current = all;
  const setHidden = (propId: string, hidden: boolean) => save({ columns: all.map((x) => (x.prop.id === propId ? { ...x.col, hidden } : x.col)) });
  const editing = typeof panel === "object" ? data.properties.find((p) => p.id === panel.propId) : undefined;
  const back = (
    <button className={`${menuItem} text-neutral-500`} onClick={() => setPanel("list")} data-properties-back>
      <ChevronLeft size={14} /> {t("row.properties")}
    </button>
  );

  if (actions && editing)
    return (
      <Popover anchor={anchor} onClose={onClose} width={settingsWidth(editing.type)}>
        {back}
        <PropertySettings
          data={data}
          prop={editing}
          actions={actions}
          wrapped={all.find((c) => c.prop.id === editing.id)?.col.wrap}
          onWrap={table ? (wrap) => save({ columns: all.map(({ col }) => (col.propertyId === editing.id ? { ...col, wrap: wrap || undefined } : col)) }) : undefined}
          onDuplicated={(copy) => {
            save({ columns: placeCopy(lastDrawn.current.map(({ col }) => col), copy.id, editing.id) });
            setPanel((now) => (typeof now === "object" && now.propId === editing.id ? { propId: copy.id } : now));
          }}
          onHide={editing.type === "title" ? undefined : () => (setHidden(editing.id, true), setPanel("list"))}
          onHideEverywhere={editing.type === "title" || data.views.length < 2 ? undefined : () => (hideInAllViews(data, actions, editing.id), setPanel("list"))}
          onDeleted={() => setPanel("list")}
        />
      </Popover>
    );
  if (actions && panel === "new")
    return (
      <Popover anchor={anchor} onClose={onClose} width={260}>
        {back}
        <NewPropertyPicker data={data} actions={actions} onAdded={(property, needsSettings) => setPanel(property && needsSettings ? { propId: property.id } : "list")} />
      </Popover>
    );

  const settings = (prop: DatabaseProperty) =>
    actions && (
      <button
        className="shrink-0 rounded p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
        aria-label={t("property.settingsOf", { name: prop.name })}
        title={t("property.settingsOf", { name: prop.name })}
        onClick={() => setPanel({ propId: prop.id })}
        data-property-settings
      >
        <Settings2 size={14} />
      </button>
    );
  const title = data.properties.find((p) => p.type === "title");
  return (
    <Popover anchor={anchor} onClose={onClose} width={260}>
      {children}
      <div className="px-2 py-1 text-xs text-neutral-500">{t("view.shownProperties")}</div>
      <div className="max-h-80 overflow-y-auto">
        {title && actions && (
          <div className="flex items-center">
            <button className={menuItem} onClick={() => setPanel({ propId: title.id })}>
              <PropertyIcon type={title.type} /> <span dir={dirFor(title.name)} className="truncate">{title.name}</span>
            </button>
            {settings(title)}
          </div>
        )}
        {all
          .filter((c) => c.prop.type !== "title")
          .map((c) => (
            <div key={c.prop.id} className="flex items-center">
              <button className={menuItem} onClick={() => setHidden(c.prop.id, !c.col.hidden)}>
                <PropertyIcon type={c.prop.type} currency={c.prop.config.currency} /> <span dir={dirFor(c.prop.name)} className="truncate">{c.prop.name}</span>
                <span className="ms-auto text-neutral-400" aria-label={c.col.hidden ? t("view.hidden") : t("view.shown")}>
                  {c.col.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </span>
              </button>
              {settings(c.prop)}
            </div>
          ))}
      </div>
      {actions && (
        <div className="mt-1 border-t border-neutral-200 pt-1 dark:border-neutral-700">
          <button className={`${menuItem} text-neutral-600 dark:text-neutral-300`} onClick={() => setPanel("new")} data-add-property>
            <Plus size={14} /> {t("table.addProperty")}
          </button>
        </div>
      )}
    </Popover>
  );
}

function ViewMenu({
  view,
  canDelete,
  actions,
  onIcon,
  onBefore,
  onAfter,
  onDuplicated,
  onClose,
}: {
  view: DatabaseViewInfo;
  canDelete: boolean;
  actions: Actions;
  /** Chooses the icon of its tab. */
  onIcon: () => void;
  /** Move its tab one place towards the start and the end of the line; absent where it stands there. */
  onBefore?: () => void;
  onAfter?: () => void;
  onDuplicated: (id: string) => void;
  onClose: () => void;
}) {
  // What was typed, and not saved yet. Without it the field shows the view's name as it is now, and leaving the field sends
  // nothing: an old name must not come over one that somebody else has given the view meanwhile.
  const [typed, setTyped] = useState<string | null>(null);
  const rename = () => {
    const name = typed?.trim();
    setTyped(null);
    if (name && name !== view.name) actions.updateView.mutate({ viewId: view.id, name });
  };
  // Named by the side that is on the screen: in Arabic, a place towards the start is one to the right. The arrows turn with the line.
  const sides = [
    { side: isRtl() ? "right" : "left", icon: <ArrowLeft size={14} />, move: onBefore },
    { side: isRtl() ? "left" : "right", icon: <ArrowRight size={14} />, move: onAfter },
  ];
  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <button
          type="button"
          onClick={onIcon}
          aria-label={t("icon.change")}
          title={t("icon.change")}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-neutral-100 touch:h-11 touch:w-11 dark:hover:bg-neutral-800"
          data-view-icon-button
        >
          <ViewTabIcon view={view} size={16} />
        </button>
        <input
          ref={menuField}
          aria-label={t("view.name")}
          value={typed ?? view.name}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => e.key === "Enter" && !forInputMethod(e.nativeEvent) && (rename(), onClose())}
          className={`${control} min-w-0 flex-1`}
        />
      </div>
      <div className="px-2 py-1 text-xs text-neutral-500">{t("view.layout")}</div>
      {VIEW_TYPES.map((type) => (
        <button key={type} className={menuItem} onClick={() => actions.updateView.mutate({ viewId: view.id, type })}>
          <ViewIcon type={type} /> {viewTypeLabel(type)}
          {view.type === type && <span className="ms-auto text-blue-600">✓</span>}
        </button>
      ))}
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
      {sides.map(
        ({ side, icon, move }) =>
          move && (
            <button
              key={side}
              className={menuItem}
              onClick={() => {
                onClose();
                move();
              }}
              data-move-view={side}
            >
              {icon} {t(side === "left" ? "view.moveLeft" : "view.moveRight")}
            </button>
          ),
      )}
      <button
        className={menuItem}
        onClick={async () => {
          onClose();
          const { view: copy } = await actions.createView.mutateAsync({ name: t("view.copyName", { name: view.name }), type: view.type, duplicateOf: view.id });
          onDuplicated(copy.id);
        }}
      >
        <Copy size={14} /> {t("view.duplicate")}
      </button>
      {canDelete && (
        <button
          className={`${menuItem} text-red-600`}
          onClick={async () => {
            if (!(await askConfirm(t("view.confirmDelete", { name: view.name }), { danger: true }))) return;
            actions.deleteView.mutate(view.id);
            onClose();
          }}
        >
          <Trash2 size={14} /> {t("view.delete")}
        </button>
      )}
    </div>
  );
}

function PropertySelect({
  properties,
  value,
  onChange,
  filter,
}: {
  properties: DatabaseProperty[];
  value: string;
  onChange: (id: string) => void;
  filter?: (p: DatabaseProperty) => boolean;
}) {
  return (
    <select aria-label={t("rollup.property")} value={value} onChange={(e) => onChange(e.target.value)} className={`${control} w-36 min-w-0`}>
      {properties.filter(filter ?? (() => true)).map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}

function SortEditor({ properties, sorts, onChange }: { properties: DatabaseProperty[]; sorts: ViewSort[]; onChange: (sorts: ViewSort[]) => void }) {
  const sortable = (p: DatabaseProperty) => p.type !== "file" && p.type !== "button";
  const unused = properties.filter((p) => sortable(p) && !sorts.some((s) => s.propertyId === p.id));
  return (
    <div className="space-y-1.5 p-1">
      {!sorts.length && <p className="px-1 text-neutral-500">{t("sort.none")}</p>}
      {sorts.map((s, i) => (
        <div key={i} role="group" aria-label={properties.find((p) => p.id === s.propertyId)?.name} className="flex items-center gap-1.5">
          <PropertySelect
            properties={properties}
            filter={sortable}
            value={s.propertyId}
            onChange={(propertyId) => onChange(sorts.map((x, j) => (j === i ? { ...x, propertyId } : x)))}
          />
          <select
            aria-label={t("sort.direction")}
            value={s.direction}
            onChange={(e) => onChange(sorts.map((x, j) => (j === i ? { ...x, direction: e.target.value as "asc" | "desc" } : x)))}
            className={`${control} flex-1`}
          >
            <option value="asc">{t("sort.asc")}</option>
            <option value="desc">{t("sort.desc")}</option>
          </select>
          <button
            aria-label={t("sort.remove")}
            onClick={() => onChange(sorts.filter((_, j) => j !== i))}
            className="rounded p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {unused.length > 0 && (
        <button
          className="flex items-center gap-1 rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          onClick={() => onChange([...sorts, { propertyId: unused[0]!.id, direction: "asc" }])}
        >
          <Plus size={14} /> {t("sort.add")}
        </button>
      )}
    </div>
  );
}

/** Sub-items and dependencies, turned on or off for the whole database (they add or remove two columns). */
function StructureOptions({ data, actions }: { data: DatabaseData; actions: Actions }) {
  const sub = subItemProps(data.properties);
  const deps = dependencyProps(data.properties);
  const toggle = async (kind: "subItems" | "dependencies", on: boolean, pair: [DatabaseProperty, DatabaseProperty] | null) => {
    if (!on && pair && !(await askConfirm(t(kind === "subItems" ? "subItems.confirmOff" : "dependencies.confirmOff", { a: pair[0].name, b: pair[1].name }), { danger: true }))) return;
    actions.setStructure.mutate({ [kind]: on });
  };
  const row = (on: boolean, icon: ReactNode, title: string, help: string, onChange: (on: boolean) => void, attr: string) => (
    <label className="flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" {...{ [attr]: "" }}>
      <span className="mt-0.5 text-neutral-500">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block">{title}</span>
        <span className="block text-xs text-neutral-500">{help}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-3.5 w-3.5 accent-blue-600" />
    </label>
  );
  return (
    <div className="mb-1 border-b border-neutral-200 pb-1 dark:border-neutral-800">
      <div className="px-2 py-1 text-xs text-neutral-500">{t("subItems.section")}</div>
      {row(!!sub, <GitFork size={14} />, t("subItems.title"), t("subItems.help"), (on) => toggle("subItems", on, sub && [sub.parent, sub.children]), "data-sub-items-option")}
      {row(!!deps, <Link2 size={14} />, t("dependencies.title"), t("dependencies.help"), (on) => toggle("dependencies", on, deps && [deps.blockedBy, deps.blocks]), "data-dependencies-option")}
      {deps && (
        <label className="flex cursor-pointer items-start gap-2 rounded py-1 ps-8 pe-2 text-xs text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800">
          <input
            type="checkbox"
            checked={!!deps.blocks.config.shiftDependents}
            onChange={(e) => actions.updateProperty.mutate({ propId: deps.blocks.id, config: { ...deps.blocks.config, shiftDependents: e.target.checked } })}
            className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
            data-shift-dependents
          />
          <span>{t("dependencies.shift")}</span>
        </label>
      )}
    </div>
  );
}

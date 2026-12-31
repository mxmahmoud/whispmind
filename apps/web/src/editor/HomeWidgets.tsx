import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock, Clock, Database, FileText, ListChecks, Settings2, Star, X } from "lucide-react";
import {
  applyViewOrUnavailable,
  hasRelationIdentityFilters,
  calendarDateProp,
  calendarSources,
  formatTime,
  intlLocale,
  localDay,
  rowDays,
  shiftDate,
  statusGroupOf,
  t,
  type CalendarSource,
  type DatabaseData,
  type DatabaseRow,
  type DateValue,
  type OptionColor,
  type RecentPage,
  type ViewContext,
} from "@whispmind/shared";
import { api, useOnline } from "../lib/api";
import { useFavorites } from "../lib/queries";
import { useSession } from "../lib/session";
import { pageTitle } from "../lib/tree";
import { CoverFill } from "../components/PageCover";
import { GoneDatabase, GoneLine } from "../components/InTrash";
import { goneOf } from "../lib/trash";
import { SourcesPanel, useSourceDatabases } from "../database/CalendarBlockView";
import { Cell } from "../database/Cell";
import { OPTION_CLASSES } from "../database/format";
import { shownOnCard } from "../database/cardValues";
import { useDatabase, useDatabaseActions, useDatabaseList } from "../database/hooks";
import { Popover } from "../database/Popover";
import { useCompact } from "../lib/compact";
import { PageGlyph, pageIcon } from "../lib/icons";
import { dirFor, isRtl } from "../lib/direction";

/**
 * Frame of a widget: a small title with an icon, optional tools on the right. `range` is a tool with a text of its own
 * (the days a list covers): where the line has no room for everything, it is cut before the title is.
 */
export function Widget({
  icon,
  title,
  range,
  tools,
  children,
  name,
}: {
  icon: ReactNode;
  title: ReactNode;
  range?: ReactNode;
  tools?: ReactNode;
  children: ReactNode;
  name: string;
}) {
  return (
    <NodeViewWrapper className="home-widget my-6 compact:my-3" contentEditable={false} data-drag-handle="" data-widget={name}>
      <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-neutral-500 compact:mb-0.5 compact:text-[13px] compact:touch:mb-0" data-widget-head>
        <span className="flex shrink-0">{icon}</span>
        <span className="min-w-0 truncate compact:touch:[&_a]:inline-block compact:touch:[&_a]:max-w-full compact:touch:[&_a]:truncate compact:touch:[&_a]:align-top compact:touch:[&_a]:leading-10">
          {title}
        </span>
        {range && (
          <span className="-me-0.5 ms-auto flex min-w-10 shrink-[100000]" data-print-hide>
            {range}
          </span>
        )}
        <span className={`${range ? "shrink-0" : "ms-auto"} flex items-center gap-1`} data-print-hide>
          {tools}
        </span>
      </div>
      {children}
    </NodeViewWrapper>
  );
}

export const tool =
  "flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-normal text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 compact:text-[13px] compact:touch:min-h-10 compact:touch:min-w-10 compact:touch:justify-center";
export const empty = "rounded-lg border border-dashed border-neutral-300 px-3 py-4 text-sm text-neutral-500 dark:border-neutral-700 compact:py-2 compact:text-[13px]";
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: "numeric", month: "short" });
/** Extra columns after the title of a rows widget, at most this many (the server refuses more). */
const ROWS_COLUMNS_MAX = 3;
/**
 * How wide the values of a row are, by how many columns the list has. All are of one width where the list is wide enough,
 * so that they stand below each other. In a narrower one each takes what it needs, and goes under the name only when
 * there is no room for it beside.
 */
const VALUE_WIDTH = [
  "",
  "@[17.25rem]:min-w-28 sm:@[19.25rem]:w-36",
  "@[24.75rem]:min-w-28 sm:@[28.75rem]:w-36",
  "@[32.25rem]:min-w-28 sm:@[38.25rem]:w-36",
];
/** The same for a list with a tick box, which takes room of its own. */
const VALUE_WIDTH_TICKED = [
  "",
  "@[18.75rem]:min-w-28 sm:@[20.75rem]:w-36",
  "@[26.25rem]:min-w-28 sm:@[30.25rem]:w-36",
  "@[33.75rem]:min-w-28 sm:@[39.75rem]:w-36",
];
/** The property ids stored in a rows widget, tolerating anything a hand-edited page may hold. */
const columnIds = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, ROWS_COLUMNS_MAX) : []);
/** A property can be a column of the list unless it is the title (always shown) or an action button. */
const columnOffered = (p: { type: string }) => p.type !== "title" && p.type !== "button";

/** Widgets only make sense for a signed-in reader; on public pages they show nothing. */
export const isPublic = (extension: NodeViewProps["extension"]) => !!extension.options.publicToken;

/** Cards of the pages the reader opened lately. */
export function RecentPagesView({ extension }: NodeViewProps) {
  const recent = useQuery({
    queryKey: ["recent"],
    queryFn: async () => (await api<{ pages: RecentPage[] }>("/recent?limit=12")).pages,
    enabled: !isPublic(extension),
    staleTime: 0,
  });
  if (isPublic(extension)) return <NodeViewWrapper />;
  return (
    <Widget name="recent" icon={<Clock size={14} />} title={t("widget.recent")}>
      {recent.data && !recent.data.length && <p className={empty}>{t("widget.recentEmpty")}</p>}
      <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        {recent.data?.map((p) => (
          <Link
            key={p.id}
            to={`/page/${p.id}`}
            data-recent={p.id}
            className="flex w-36 shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm transition hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
          >
            <div className="h-12 bg-neutral-100 dark:bg-neutral-800">{p.cover && <CoverFill cover={p.cover} position={p.coverPosition} />}</div>
            <div className="-mt-4 flex flex-1 flex-col gap-1 px-3 pb-3">
              <span className="text-2xl leading-none">{pageIcon(p.icon) ?? (p.kind === "database" ? "🗃" : <FileText size={22} className="text-neutral-400" />)}</span>
              <span dir={dirFor(pageTitle(p.title))} className="line-clamp-2 text-sm font-medium">{pageTitle(p.title)}</span>
              <span className="mt-auto text-xs text-neutral-400">{shortDate(p.visitedAt)}</span>
            </div>
          </Link>
        ))}
      </div>
    </Widget>
  );
}

/** The reader's starred pages. */
export function FavoritesListView({ extension }: NodeViewProps) {
  const favorites = useFavorites();
  if (isPublic(extension)) return <NodeViewWrapper />;
  return (
    <Widget name="favorites" icon={<Star size={14} />} title={t("favorites.title")}>
      {favorites.data && !favorites.data.length && <p className={empty}>{t("widget.favoritesEmpty")}</p>}
      <div className="grid gap-1 sm:grid-cols-2">
        {favorites.data?.map((p) => (
          <Link
            key={p.id}
            to={`/page/${p.id}`}
            className="flex min-w-0 items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800 compact:py-0.5 compact:touch:min-h-10"
          >
            <span className="w-5 shrink-0 text-center">
              <PageGlyph icon={p.icon} kind={p.kind} size={16} fallback="📄" />
            </span>
            <span dir={dirFor(pageTitle(p.title))} className="truncate">{pageTitle(p.title)}</span>
          </Link>
        ))}
      </div>
    </Widget>
  );
}

interface Upcoming {
  key: string;
  day: string;
  time: string | null;
  /** When it starts, for the order within a day: 0 without a time. */
  at: number;
  row: DatabaseRow;
  color: OptionColor;
  database: string;
}

const dayLabel = (day: string, today: string) => {
  if (day === today) return t("calendar.today");
  if (day === shiftDate(today, 1)) return t("widget.tomorrow");
  return new Date(`${day}T00:00:00`).toLocaleDateString(intlLocale(), { weekday: "long", day: "numeric", month: "long" });
};

/** The same in few letters, for a compact page: "Mon 28/12". */
const shortDayLabel = (day: string, today: string) =>
  day === today || day === shiftDate(today, 1)
    ? dayLabel(day, today)
    : new Date(`${day}T00:00:00`).toLocaleDateString(intlLocale(), { weekday: "short", day: "numeric", month: "numeric" });

/** How many events a compact page shows before "N more": as many as the first rows of a database. */
const COMPACT_EVENTS = 5;

/**
 * The rows of the sources dated from `today` to `last`, soonest first. A row whose status is in the "done" group (a
 * paid payment, a finished task) is left out: nothing about it is coming up.
 */
export function upcomingOf(loaded: { source: CalendarSource; data: DatabaseData }[], today: string, last: string): Upcoming[] {
  const list: Upcoming[] = [];
  for (const { source, data } of loaded) {
    const prop = calendarDateProp(data.properties, source.propertyId);
    if (!prop) continue;
    // The database's first status column, as for the progress of sub-items.
    const status = data.properties.find((p) => p.type === "status");
    const done = new Set(status?.config.options?.filter((o) => statusGroupOf(o) === "done").map((o) => o.id));
    for (const row of data.rows) {
      if (status && done.has(row.values[status.id] as string)) continue;
      const day = rowDays(prop, row).find((d) => d >= today && d <= last);
      if (!day) continue;
      const v = row.values[prop.id] as DateValue | string | null;
      const start = typeof v === "string" ? v : (v?.start ?? "");
      const starts = start.length > 10 && start.slice(0, 10) === day ? new Date(start) : null;
      // A time that can't be read counts as none.
      const at = starts?.getTime() || 0;
      list.push({ key: `${data.id}:${row.id}`, day, time: starts && at ? formatTime(starts) : null, at, row, color: source.color, database: pageTitle(data.title) });
    }
  }
  return list.sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at).slice(0, 30);
}

/** Dated rows of some databases in the next days, soonest first. */
export function UpcomingEventsView({ node, updateAttributes, editor, extension }: NodeViewProps) {
  const sources = calendarSources(node.attrs.sources);
  const days = Number(node.attrs.days) || 14;
  const editable = editor.isEditable && !isPublic(extension);
  const { loaded, trashed, hidden } = useSourceDatabases(isPublic(extension) ? [] : sources, null);
  const [panel, setPanel] = useState<{ kind: "sources" | "days"; anchor: HTMLElement } | null>(null);
  const compact = useCompact();
  const [all, setAll] = useState(false);
  const today = localDay(new Date());
  const last = shiftDate(today, days);

  const found = useMemo(() => upcomingOf(loaded, today, last), [loaded, today, last]);

  if (isPublic(extension)) return <NodeViewWrapper />;
  const events = compact && !all ? found.slice(0, COMPACT_EVENTS) : found;
  const range = t("widget.nextDays", { count: days });
  const byDay = [...new Set(events.map((e) => e.day))];
  /** Arabic has no short names of the days. */
  const wideDays = isRtl();
  return (
    <Widget
      name="upcoming"
      icon={<CalendarClock size={14} />}
      title={t("widget.upcoming")}
      range={
        editable && (
          <button className={`${tool} min-w-0`} onClick={(e) => setPanel({ kind: "days", anchor: e.currentTarget })} title={range}>
            <span className="truncate">{range}</span>
          </button>
        )
      }
      tools={
        editable && (
          <button className={tool} onClick={(e) => setPanel({ kind: "sources", anchor: e.currentTarget })} aria-label={t("calendarBlock.sources")}>
            <Settings2 size={14} />
          </button>
        )
      }
    >
      {!sources.length ? (
        <div className={`${empty} flex flex-col items-start gap-2`}>
          <span>{editable ? t("widget.upcomingChoose") : t("calendarBlock.emptyReadOnly")}</span>
          {editable && (
            <button
              className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700 compact:text-[13px] compact:touch:min-h-10"
              onClick={(e) => setPanel({ kind: "sources", anchor: settingsAnchor(e.currentTarget) })}
            >
              {t("calendarBlock.chooseDatabases")}
            </button>
          )}
        </div>
      ) : !events.length ? (
        <p className={empty}>{t("widget.upcomingEmpty", { count: days })}</p>
      ) : (
        // The layout follows the widget's own width, which may be half a column: the day goes above its events when
        // narrow, and a row's time and database go under its name when they don't fit beside it.
        <div className="@container divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {byDay.map((day) => (
            <div
              key={day}
              className="flex flex-col gap-1 px-3 py-2 @md:flex-row @md:gap-4 compact:gap-0 compact:px-2 compact:py-1 compact:@[14rem]:flex-row compact:@[14rem]:gap-1 compact:touch:py-0"
              data-upcoming-day={day}
            >
              <div
                className={`text-xs first-letter:uppercase @md:w-32 @md:shrink-0 @md:pt-0.5 compact:truncate compact:pt-0 compact:text-[13px] compact:leading-5 ${wideDays ? "compact:@[14rem]:w-22" : "compact:@[14rem]:w-18"} compact:@[14rem]:shrink-0 compact:@[14rem]:touch:leading-10 ${day === today ? "font-semibold text-red-500" : "text-neutral-500"}`}
                title={compact ? dayLabel(day, today) : undefined}
              >
                {compact ? shortDayLabel(day, today) : dayLabel(day, today)}
              </div>
              <div className="min-w-0 flex-1 space-y-1 compact:touch:space-y-0">
                {events
                  .filter((e) => e.day === day)
                  .map((e) => (
                    <Link
                      key={e.key}
                      to={`/page/${e.row.id}`}
                      data-row={e.row.id}
                      title={compact ? [pageTitle(e.row.title), e.time, e.database].filter(Boolean).join(" · ") : undefined}
                      className="flex min-w-0 flex-wrap items-center gap-x-2 rounded px-1 py-0.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800 compact:flex-nowrap compact:py-0 compact:text-[13px] compact:leading-5 compact:touch:min-h-10"
                    >
                      <span className={`h-3 w-1 shrink-0 rounded-full ${OPTION_CLASSES[e.color]}`} />
                      <span className="min-w-[8rem] flex-1 truncate compact:min-w-0">
                        {e.row.icon && <>{pageIcon(e.row.icon)} </>}
                        {pageTitle(e.row.title)}
                      </span>
                      {/* On a compact page only a wide list names the database beside the time: the color says which one it is. */}
                      <span className="ms-auto min-w-0 truncate text-xs text-neutral-400 compact:shrink-0 compact:text-[13px]">
                        {e.time}
                        <span className={compact ? "sr-only @md:not-sr-only" : undefined}>
                          {e.time && " · "}
                          {e.database}
                        </span>
                      </span>
                    </Link>
                  ))}
              </div>
            </div>
          ))}
          {/* The same button for both ways, so that the keyboard's focus stays on it. */}
          {compact && found.length > COMPACT_EVENTS && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll(!all)}
              className="block w-full px-2 py-1 text-start text-[13px] leading-5 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 compact:touch:min-h-10"
              data-upcoming-more
            >
              {all ? t("view.showLess") : t("widget.more", { count: found.length - COMPACT_EVENTS })}
            </button>
          )}
        </div>
      )}
      {trashed.map(({ source, page }) => (
        <GoneLine
          key={source.databaseId}
          gone={page}
          onRemove={editable ? () => updateAttributes({ sources: sources.filter((s) => s !== source) }) : undefined}
          className="mt-1"
        />
      ))}
      {hidden > 0 && <p className="mt-1 text-xs text-neutral-400 compact:text-[13px]">🔒 {t("calendarBlock.hidden", { count: hidden })}</p>}
      {panel?.kind === "sources" && (
        <SourcesPanel
          anchor={panel.anchor}
          sources={sources}
          loaded={loaded}
          onChange={(next: CalendarSource[]) => updateAttributes({ sources: next })}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === "days" && (
        <Popover anchor={panel.anchor} onClose={() => setPanel(null)} width={180}>
          {[7, 14, 30, 90].map((n) => (
            <button
              key={n}
              onClick={() => {
                updateAttributes({ days: n });
                setPanel(null);
              }}
              className={`w-full rounded px-2 py-1.5 text-start text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800 ${n === days ? "font-medium" : ""}`}
            >
              {t("widget.nextDays", { count: n })}
            </button>
          ))}
        </Popover>
      )}
    </Widget>
  );
}

/**
 * What a widget's settings stay beside: the element the editor keeps for the block. The "Choose a database" button that
 * opened them is gone once a database is chosen, and a panel anchored to a removed element jumps to the window's corner.
 */
export const settingsAnchor = (button: HTMLElement): HTMLElement => button.closest<HTMLElement>(".react-renderer") ?? button;

/** The first rows of a database view, e.g. the open to-dos; a checkbox column can be ticked from here. */
export function DatabaseRowsView({ node, updateAttributes, editor, extension }: NodeViewProps) {
  const databaseId = (node.attrs.databaseId as string | null) ?? "";
  const editable = editor.isEditable && !isPublic(extension);
  const [picker, setPicker] = useState<HTMLElement | null>(null);
  if (isPublic(extension)) return <NodeViewWrapper />;
  return (
    <>
      {databaseId ? (
        <DatabaseRows
          id={databaseId}
          viewId={node.attrs.viewId as string | null}
          limit={Number(node.attrs.limit) || 5}
          columns={columnIds(node.attrs.properties)}
          editable={editable}
          onSettings={setPicker}
        />
      ) : (
        <Widget name="rows" icon={<ListChecks size={14} />} title={t("widget.rows")}>
          <div className={`${empty} flex flex-col items-start gap-2`}>
            <span>{editable ? t("widget.rowsChoose") : t("calendarBlock.emptyReadOnly")}</span>
            {editable && (
              <button
                className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700 compact:text-[13px] compact:touch:min-h-10"
                onClick={(e) => setPicker(settingsAnchor(e.currentTarget))}
              >
                {t("widget.chooseDatabase")}
              </button>
            )}
          </div>
        </Widget>
      )}
      {picker && (
        <RowsSettings
          anchor={picker}
          databaseId={databaseId}
          viewId={node.attrs.viewId as string | null}
          limit={Number(node.attrs.limit) || 5}
          columns={columnIds(node.attrs.properties)}
          onChange={(attrs) => updateAttributes(attrs)}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}

function DatabaseRows({
  id,
  viewId,
  limit,
  columns,
  editable,
  onSettings,
}: {
  id: string;
  viewId: string | null;
  limit: number;
  columns: string[];
  editable: boolean;
  onSettings: (el: HTMLElement) => void;
}) {
  const db = useDatabase(id);
  const actions = useDatabaseActions(id);
  const me = useSession().user?.id ?? null;
  // Its rows go with it, those read before too.
  const data = goneOf(db.error) ? undefined : db.data;
  const view = viewId == null ? data?.views[0] : data?.views.find(v => v.id === viewId);
  const missingView = !!data && viewId != null && !view;
  const online = useOnline();
  const ctx: ViewContext | null = useMemo(() => (data ? { ...data, me } : null), [data, me]);
  const evaluated = useMemo(() => {
    if (hasRelationIdentityFilters(view?.config) && (!online || db.isError)) return null;
    return ctx && !missingView ? applyViewOrUnavailable(ctx, view?.config ?? {}) : [];
  }, [ctx, missingView, view?.config, online, db.isError]);
  const invalidView = missingView || evaluated === null;
  const rows = evaluated ?? [];
  const check = data?.properties.find((p) => p.type === "checkbox");
  const canTick = !!check && editable && (data?.role === "editor" || data?.role === "full");
  // The extra columns, in the order chosen; one deleted from the database is left out.
  const shownColumns = columns.flatMap((cid) => data?.properties.find((p) => p.id === cid && columnOffered(p)) ?? []);

  const title = data ? (
    <Link to={`/page/${id}`} className="hover:underline">
      {pageIcon(data.icon) ?? "🗃"} {pageTitle(data.title)}
      {view && data.views.length > 1 && <span className="font-normal text-neutral-400"> · {view.name}</span>}
    </Link>
  ) : (
    t("widget.rows")
  );
  return (
    <Widget
      name="rows"
      icon={<Database size={14} />}
      title={title}
      tools={
        editable && (
          <button className={tool} onClick={(e) => onSettings(e.currentTarget)} aria-label={t("widget.settings")}>
            <Settings2 size={14} />
          </button>
        )
      }
    >
      {db.isError && <GoneDatabase error={db.error} className={empty} />}
      {invalidView && <p role="alert" data-widget-invalid-view className={empty}>{evaluated === null ? t("filter.identityUnavailable") : t("common.labelled", { label: t("widget.view"), value: t("error.notFound") })}</p>}
      {data && !invalidView && !rows.length && <p className={empty}>{t("widget.rowsEmpty")}</p>}
      {data && rows.length > 0 && (
        <div className="@container divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
          {rows.slice(0, limit).map((row) => (
            <div
              key={row.id}
              className={`flex min-w-0 items-center gap-x-2 px-3 py-1.5 text-sm compact:px-2 compact:py-1 compact:text-[13px] compact:leading-5 compact:touch:py-0 ${shownColumns.length ? "flex-wrap gap-y-0.5" : ""}`}
              data-row={row.id}
            >
              {check && (
                <label className="contents compact:touch:-mx-2 compact:touch:flex compact:touch:h-10 compact:touch:items-center compact:touch:px-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-blue-600"
                    checked={row.values[check.id] === true}
                    disabled={!canTick}
                    aria-label={check.name}
                    onChange={(e) => actions.updateCell.mutate({ rowId: row.id, propId: check.id, value: e.target.checked })}
                  />
                </label>
              )}
              <Link
                to={`/page/${row.id}`}
                className={`truncate hover:underline compact:touch:leading-10 ${shownColumns.length ? "min-w-[8rem] flex-1 compact:min-w-24" : "min-w-0"} ${check && row.values[check.id] === true ? "text-neutral-400 line-through" : ""}`}
              >
                {row.icon && <>{pageIcon(row.icon)} </>}
                {pageTitle(row.title)}
              </Link>
              {shownColumns.map((prop) => (
                <div key={prop.id} data-column={prop.id} title={prop.name} className={`max-w-36 shrink-0 text-xs text-neutral-600 dark:text-neutral-300 compact:text-[13px] compact:touch:py-1 ${(check ? VALUE_WIDTH_TICKED : VALUE_WIDTH)[shownColumns.length] ?? ""} compact:[&_.text-xs]:text-[13px] compact:[&_[role=gridcell]]:px-0 [&_[role=gridcell]]:min-h-0 [&_[role=gridcell]]:py-0 [&_[role=gridcell]]:hover:bg-transparent`}>
                  {shownOnCard(prop, row.values[prop.id]) && (
                    <Cell
                      prop={prop}
                      value={row.values[prop.id] ?? null}
                      rowId={row.id}
                      databaseId={id}
                      people={data.people}
                      editable={false}
                      variant="panel"
                      related={data.related}
                      rollupTarget={data.rollupTargets[prop.id]}
                      onChange={() => {}}
                    />
                  )}
                </div>
              ))}
            </div>
          ))}
          {rows.length > limit && (
            <Link to={`/page/${id}`} className="block px-3 py-1.5 text-xs text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/60 compact:px-2 compact:py-1 compact:text-[13px] compact:leading-5 compact:touch:py-2.5">
              {t("widget.more", { count: rows.length - limit })}
            </Link>
          )}
        </div>
      )}
    </Widget>
  );
}

function RowsSettings({
  anchor,
  databaseId,
  viewId,
  limit,
  columns,
  onChange,
  onClose,
}: {
  anchor: HTMLElement;
  databaseId: string;
  viewId: string | null;
  limit: number;
  columns: string[];
  onChange: (attrs: { databaseId?: string; viewId?: string | null; limit?: number; properties?: string[] }) => void;
  onClose: () => void;
}) {
  const list = useDatabaseList();
  const db = useDatabase(databaseId);
  const select = "w-full rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm dark:border-neutral-700 dark:bg-neutral-900";
  // The chosen columns that still exist, and the properties that can still be added.
  const chosen = columns.flatMap((cid) => db.data?.properties.find((p) => p.id === cid && columnOffered(p)) ?? []);
  const addable = (db.data?.properties ?? []).filter((p) => columnOffered(p) && !chosen.some((c) => c.id === p.id));
  return (
    <Popover anchor={anchor} onClose={onClose} width={280}>
      <div className="space-y-2 p-2 text-sm">
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("common.database")}</span>
          <select className={select} value={databaseId} onChange={(e) => onChange({ databaseId: e.target.value, viewId: null, properties: [] })}>
            <option value="" disabled>
              {t("widget.chooseDatabase")}
            </option>
            {list.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {pageIcon(d.icon) ?? "🗃"} {pageTitle(d.title)}
              </option>
            ))}
          </select>
        </label>
        {db.data && (db.data.views.length > 1 || (viewId != null && !db.data.views.some(v => v.id === viewId))) && (
          <label className="block">
            <span className="mb-0.5 block text-xs text-neutral-500">{t("widget.view")}</span>
            <select className={select} value={viewId ?? db.data.views[0]!.id} onChange={(e) => onChange({ viewId: e.target.value })}>
              {viewId != null && !db.data.views.some(v => v.id === viewId) && <option value={viewId} disabled>{t("common.labelled", { label: t("widget.view"), value: t("error.notFound") })}</option>}
              {db.data.views.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("widget.limit")}</span>
          <select className={select} value={limit} onChange={(e) => onChange({ limit: Number(e.target.value) })}>
            {[3, 5, 10, 20].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {db.data && (
          <div className="block" data-rows-columns>
            <span className="mb-0.5 block text-xs text-neutral-500">{t("widget.columns")}</span>
            {chosen.map((prop) => (
              <div key={prop.id} className="flex items-center gap-1 py-0.5">
                <span dir={dirFor(prop.name)} className="min-w-0 flex-1 truncate">{prop.name}</span>
                <button
                  className={tool}
                  aria-label={t("widget.columnRemove", { name: prop.name })}
                  onClick={() => onChange({ properties: chosen.filter((p) => p.id !== prop.id).map((p) => p.id) })}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            {chosen.length < ROWS_COLUMNS_MAX && addable.length > 0 && (
              <select
                className={select}
                aria-label={t("widget.columnAdd")}
                value=""
                onChange={(e) => e.target.value && onChange({ properties: [...chosen.map((p) => p.id), e.target.value] })}
              >
                <option value="">{t("widget.columnAdd")}</option>
                {addable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        <p className="text-xs text-neutral-400">{t("widget.viewHelp")}</p>
      </div>
    </Popover>
  );
}

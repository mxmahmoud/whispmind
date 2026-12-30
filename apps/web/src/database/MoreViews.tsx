import { Link } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, Plus } from "lucide-react";
import {
  bodyPreviewOf,
  dominantPreviewAspect,
  rowLimitOf,
  initialValues,
  orderedColumns,
  t,
  type DatabaseData,
  type DatabaseRow,
  type DatabaseViewInfo,
  type ViewContext,
} from "@whispmind/shared";
import { Cell } from "./Cell";
import { cardLabelClass, labelledOnCard, shownOnCard } from "./cardValues";
import { galleryRefreshOf, isNativeDatabaseSnapshot, type useDatabaseActions } from "./hooks";
import { useConnectivityGeneration, useOnline } from "../lib/api";
import { useSession } from "../lib/session";
import { FileGalleryPreview, createPreviewQueue } from "./FileGalleryPreview";
import { CoverFill } from "../components/PageCover";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";
import { ROWS_BATCH, ShowMoreRows, useShownRows } from "./progressive";
import { plainClick, useOpenRow } from "../components/RowPeek";
import { dirFor } from "../lib/direction";
import { markNewPage } from "../lib/newPage";
import { RowBody, hasBody, useRowBodies } from "./RowBodies";
import { FormatBadge, formatAttrs, useRowFormat, useRowFormats } from "./formatting";

export interface MoreViewProps {
  data: DatabaseData;
  actions?: ReturnType<typeof useDatabaseActions>;
  rowHref: (row: DatabaseRow) => string;
  fileUrl?: (id: string) => string;
  view: DatabaseViewInfo;
  ctx: ViewContext;
  rows: DatabaseRow[];
  editable: boolean;
}

/** Properties shown on a line or a card: the view's visible ones that have a value. */
function shownProps(data: DatabaseData, view: DatabaseViewInfo, row: DatabaseRow) {
  return orderedColumns(data.properties, view.config.columns).filter((c) => !c.col.hidden && c.prop.type !== "title" && shownOnCard(c.prop, row.values[c.prop.id]));
}

function RowValues({
  data,
  view,
  row,
  rowHref,
  fileUrl,
  line,
  className,
}: Omit<MoreViewProps, "ctx" | "rows" | "editable"> & { row: DatabaseRow; line?: boolean; className: string }) {
  const { format } = useRowFormat(row.id);
  return (
    <>
      {shownProps(data, view, row).map((c) => (
        <div
          key={c.prop.id}
          {...formatAttrs(format?.cells[c.prop.id])}
          className={`flex items-start text-xs [&_[role=gridcell]]:min-h-0 [&_[role=gridcell]]:py-0.5 [&_[role=gridcell]]:hover:bg-transparent ${className}`}
          title={c.prop.name}
        >
          {labelledOnCard(c.prop) && <span dir={dirFor(c.prop.name)} className={cardLabelClass(c.prop, line)} aria-hidden={c.prop.type === "checkbox" || undefined}>{c.prop.name}</span>}
          <div className="min-w-0 flex-1">
            <Cell
              prop={c.prop}
              value={row.values[c.prop.id] ?? null}
              rowId={row.id}
              databaseId={data.id}
              people={data.people}
              editable={false}
              variant="panel"
              fileUrl={fileUrl}
              related={data.related}
              rollupTarget={data.rollupTargets[c.prop.id]}
              rowHref={(id) => rowHref({ id } as DatabaseRow)}
              onChange={() => {}}
              onCreateOption={() => Promise.reject(new Error("read-only"))}
            />
          </div>
          {format?.cells[c.prop.id]?.badge && <FormatBadge badge={format.cells[c.prop.id]!.badge!} className="px-1 py-0.5" />}
        </div>
      ))}
    </>
  );
}

/** A row's icon and title, with its formatting badges after it (before it where the title gets cut, as in a calendar). */
export function RowTitle({ row, badgesFirst }: { row: DatabaseRow; badgesFirst?: boolean }) {
  const { titleBadges } = useRowFormat(row.id);
  return (
    <>
      {badgesFirst && titleBadges.map((b, i) => <FormatBadge key={i} badge={b} className="me-1" />)}
      {row.icon && <span className="me-1">{pageIcon(row.icon)}</span>}
      {row.title ? <bdi>{row.title}</bdi> : <span className="text-neutral-400">{pageTitle("")}</span>}
      {!badgesFirst && titleBadges.map((b, i) => <FormatBadge key={i} badge={b} className="ms-1.5" />)}
    </>
  );
}

/** Adds a row with the view's values (and any given ones), then opens it. */
export function useAddRow({ actions, ctx, view, rowHref }: Pick<MoreViewProps, "actions" | "ctx" | "view" | "rowHref">) {
  const openRow = useOpenRow();
  return async (values: Record<string, unknown> = {}) => {
    if (!actions) return;
    const { row } = await actions.addRow.mutateAsync({ ...initialValues(ctx, view.config), ...values } as Parameters<typeof actions.addRow.mutateAsync>[0]);
    markNewPage(row.id);
    openRow(rowHref(row));
  };
}

const newButton =
  "flex items-center gap-1 rounded px-1.5 py-1 text-sm text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200";

/** One compact line per row, with its properties on the right. */
export function ListView(props: MoreViewProps) {
  if (bodyPreviewOf(props.view) === "full") return <ReadingView {...props} />;
  return <LineView {...props} />;
}

function LineView(props: MoreViewProps) {
  const { rows, editable, rowHref } = props;
  const openRow = useOpenRow();
  const add = useAddRow(props);
  const { limit, more, paging } = useShownRows(`${props.data.id}|${props.view.id}`, ROWS_BATCH, rowLimitOf(props.view));
  const shown = rows.slice(0, limit);
  const excerpt = bodyPreviewOf(props.view) === "excerpt";
  const body = useRowBodies(props.data.id, props.view, shown, excerpt && !props.fileUrl);
  const formats = useRowFormats();
  return (
    <div className="text-sm">
      <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
        {shown.map((row) => (
          <li
            key={row.id}
            {...formatAttrs(formats.get(row.id)?.row)}
            onClick={(e) => !(e.target as HTMLElement).closest("a") && openRow(rowHref(row))}
            aria-label={row.title || t("common.untitled")}
            className="flex cursor-pointer break-inside-avoid flex-wrap items-center gap-x-3 gap-y-0.5 rounded px-2 py-1.5 hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
          >
            <span className="flex min-w-0 flex-1 font-medium [&>bdi]:truncate">
              <RowTitle row={row} />
            </span>
            <span className="flex max-w-full flex-wrap items-center justify-end gap-x-3 text-neutral-500">
              <RowValues {...props} row={row} line className="max-w-56 truncate print:max-w-full" />
            </span>
            {excerpt && <RowBody rowId={row.id} body={body(row.id)} excerpt className="row-body-clamp basis-full text-neutral-600 dark:text-neutral-400" />}
          </li>
        ))}
      </ul>
      <ShowMoreRows shown={Math.min(limit, rows.length)} total={rows.length} onMore={more} paging={paging} />
      {!rows.length && <p className="px-2 py-3 text-neutral-400">{t("view.noRows")}</p>}
      {editable && (
        <button data-print-hide onClick={() => add()} className={`${newButton} mt-1`}>
          <Plus size={14} /> {t("board.new")}
        </button>
      )}
    </div>
  );
}

/** Narrowest a card gets, by card size: there are as many cards in a row as fit in the width of the database. */
const CARD_WIDTH = { small: 140, medium: 180, large: 260 } as const;


/** Continuous reading: each row's title and properties, then its whole body, one after another. */
function ReadingView(props: MoreViewProps) {
  const { rows, editable, rowHref } = props;
  const openRow = useOpenRow();
  const add = useAddRow(props);
  // Bodies are long: a few rows at a time, the next ones as the reader scrolls down.
  const { limit, more, paging } = useShownRows(`${props.data.id}|${props.view.id}|full`, 5, rowLimitOf(props.view));
  const shown = rows.slice(0, limit);
  const body = useRowBodies(props.data.id, props.view, shown, !props.fileUrl);
  const formats = useRowFormats();
  return (
    <div className="text-sm" data-reading-view>
      {shown.map((row) => (
        <article key={row.id} {...formatAttrs(formats.get(row.id)?.row)} aria-label={row.title || t("common.untitled")} className="border-b border-neutral-100 py-4 first:pt-1 last:border-0 dark:border-neutral-800">
          <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <Link
              to={rowHref(row)}
              // Beside the page; Ctrl, Cmd or the middle button still open it as a page, in a new tab.
              onClick={(e) => {
                if (!plainClick(e)) return;
                e.preventDefault();
                openRow(rowHref(row));
              }}
              data-row-open
              className="row-body-title min-w-0 max-w-full text-lg leading-snug font-semibold break-words hover:underline"
            >
              <RowTitle row={row} />
            </Link>
            <span className="flex max-w-full flex-wrap items-center gap-x-3 text-neutral-500">
              <RowValues {...props} row={row} line className="max-w-full" />
            </span>
          </header>
          <RowBody rowId={row.id} body={body(row.id)} />
        </article>
      ))}
      <ShowMoreRows shown={Math.min(limit, rows.length)} total={rows.length} onMore={more} paging={paging} />
      {!rows.length && <p className="px-2 py-3 text-neutral-400">{t("view.noRows")}</p>}
      {editable && (
        <button data-print-hide onClick={() => add()} className={`${newButton} mt-1`}>
          <Plus size={14} /> {t("board.new")}
        </button>
      )}
    </div>
  );
}

const card =
  "overflow-hidden rounded-lg bg-white shadow-[0_0_0_1px_rgba(15,15,15,0.08),0_2px_4px_rgba(15,15,15,0.06)] transition-colors dark:bg-neutral-800/80 dark:shadow-[0_0_0_1px_rgba(255,255,255,0.07),0_2px_4px_rgba(0,0,0,0.3)]";

type ImageSize = { width: number; height: number };
const FRAME_KEY = "whispmind-gallery-frame-";
const FRAME_SAMPLE = 3;
const FRAME_WAIT_MS = 1000;

/**
 * The frame of an "auto" gallery: the orientation most of its first loaded previews have (FRAME_SAMPLE of them, or
 * those loaded FRAME_WAIT_MS after the first one). Landscape until then, or the frame this view had last time on
 * this device. Decided once per view and mount, the same for every card, so the grid changes shape at most once.
 */
/** The frame this view last took on this device (only its orientation is kept). */
function storedFrame(viewId: string): "landscape" | "portrait" {
  try { return localStorage.getItem(FRAME_KEY + viewId) === "portrait" ? "portrait" : "landscape"; } catch { return "landscape"; }
}

function useAutoFrame(viewId: string, enabled: boolean, expected: number) {
  const [frame, setFrame] = useState(() => storedFrame(viewId));
  const state = useRef({ viewId, sizes: new Map<string, ImageSize | null>(), decided: false, timer: 0 as ReturnType<typeof setTimeout> | 0 });
  if (state.current.viewId !== viewId) {
    clearTimeout(state.current.timer);
    state.current = { viewId, sizes: new Map(), decided: false, timer: 0 };
  }
  useEffect(() => setFrame(storedFrame(viewId)), [viewId]);
  useEffect(() => () => clearTimeout(state.current.timer), []);
  const decide = useCallback(() => {
    const current = state.current;
    if (current.decided) return;
    current.decided = true;
    clearTimeout(current.timer);
    const next = dominantPreviewAspect([...current.sizes.values()].filter((size): size is ImageSize => !!size));
    try { localStorage.setItem(FRAME_KEY + current.viewId, next); } catch { /* private mode: decide again next time */ }
    setFrame(next);
  }, []);
  const report = useCallback((rowId: string, size: ImageSize | null) => {
    const current = state.current;
    if (!enabled || current.decided) return;
    current.sizes.set(rowId, size);
    if (current.sizes.size >= Math.min(FRAME_SAMPLE, Math.max(1, expected))) decide();
    else if (!current.timer) current.timer = setTimeout(decide, FRAME_WAIT_MS);
  }, [enabled, expected, decide]);
  return [frame, report] as const;
}

/** Cards in a grid, topped by the row's cover or first image. */
export function GalleryView(props: MoreViewProps) {
  const { rows, editable, rowHref, view, fileUrl } = props;
  const openRow = useOpenRow();
  const add = useAddRow(props);
  const preview = view.config.showPreview !== false;
  const explicitFile = view.config.previewPropertyId != null;
  const session = useSession();
  const online = useOnline();
  const generation = useConnectivityGeneration();
  const queue = useMemo(() => createPreviewQueue(4), []);
  const manifest = props.data.galleryPreviews;
  const proofs = !fileUrl && props.actions && online && !session.loading && manifest?.accountId === session.user?.id &&
    isNativeDatabaseSnapshot(props.data, generation) ? manifest?.views[view.id] : undefined;
  const size = view.config.cardSize ?? "medium";
  const { limit, more, paging } = useShownRows(`${props.data.id}|${view.id}`, 60, rowLimitOf(view));
  const excerpt = bodyPreviewOf(view) === "excerpt";
  // "Page content" preview: rows without an image show the start of their body.
  const body = useRowBodies(props.data.id, view, rows.slice(0, limit).filter((r) => !r.cover), preview && excerpt && !explicitFile && !fileUrl);
  // Files of a public page go through its link.
  const coverUrl = (cover: string) => {
    const m = /^\/api\/attachments\/(.+)$/.exec(cover);
    return m && fileUrl ? fileUrl(m[1]!) : cover;
  };
  const shown = rows.slice(0, limit);
  const autoFrame = (view.config.previewAspect ?? "auto") === "auto";
  const withImage = preview ? shown.filter(row => explicitFile ? !!proofs?.[row.id] : !!row.cover && !row.cover.startsWith("gradient:")).length : 0;
  const [frame, reportSize] = useAutoFrame(view.id, autoFrame && withImage > 0, withImage);
  const aspect = autoFrame ? frame : view.config.previewAspect!;
  const coverBox = aspect === "portrait" ? "aspect-[5/7]" : "aspect-[16/9]";
  const fit = { imageFit: view.config.imageFit, previewAspect: aspect };
  const formats = useRowFormats();
  return (
    <div
      className="grid gap-3 text-sm"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${CARD_WIDTH[size]}px), 1fr))` }}
      data-card-size={size}
      data-preview-aspect={aspect}
    >
      {rows.slice(0, limit).map((row) => (
        <article
          key={`${view.id}:${row.id}`} // a new view measures its own images
          {...formatAttrs(formats.get(row.id)?.row)}
          onClick={(e) => !(e.target as HTMLElement).closest("a") && openRow(rowHref(row))}
          aria-label={row.title || t("common.untitled")}
          className={`${card} flex cursor-pointer flex-col break-inside-avoid hover:bg-neutral-50 dark:hover:bg-neutral-700/60`}
        >
          {preview && (
            <div className={`${coverBox} w-full shrink-0 overflow-hidden border-b border-neutral-100 bg-neutral-50 dark:border-neutral-700/60 dark:bg-neutral-900/40`} data-preview>
              {explicitFile ? (
                proofs?.[row.id] && manifest ? (
                  <FileGalleryPreview key={JSON.stringify([manifest.sessionEpoch, generation, galleryRefreshOf(props.data), view.id, row.id, proofs[row.id]])}
                    path={`/api/databases/${encodeURIComponent(props.data.id)}/views/${encodeURIComponent(view.id)}/rows/${encodeURIComponent(row.id)}/preview?${new URLSearchParams({ revision: proofs[row.id]! })}`}
                    queue={queue} fit={fit} onSize={size => reportSize(row.id, size)} />
                ) : <div data-file-preview-unavailable className="flex h-full items-center justify-center text-neutral-300 dark:text-neutral-600"><FileText size={32} strokeWidth={1.5} /></div>
              ) : row.cover ? (
                <CoverFill cover={coverUrl(row.cover)} position={row.coverPosition} fit={fit} onSize={size => reportSize(row.id, size)} />
              ) : excerpt && (body(row.id) === undefined || hasBody(body(row.id))) ? (
                <RowBody rowId={row.id} body={body(row.id)} excerpt className="row-body-card h-full overflow-hidden px-3 pt-2.5 text-neutral-600 dark:text-neutral-400" />
              ) : (
                <div className="flex h-full items-center justify-center text-4xl text-neutral-300 dark:text-neutral-600">
                  {pageIcon(row.icon) ?? <FileText size={32} strokeWidth={1.5} />}
                </div>
              )}
            </div>
          )}
          <div className={size === "small" ? "px-2.5 pt-2 pb-2.5" : "px-3 pt-2.5 pb-3"}>
            <span dir={dirFor(row.title)} className="line-clamp-2 font-medium leading-snug break-words">
              <RowTitle row={row} />
            </span>
            <div className="mt-1.5 flex flex-col gap-1 empty:hidden">
              <RowValues {...props} row={row} className="-mx-2" />
            </div>
          </div>
        </article>
      ))}
      {/* Draws nothing when all rows are shown. Only it can tell: `rows` may be just the first ones the server sent. */}
      <ShowMoreRows shown={Math.min(limit, rows.length)} total={rows.length} onMore={more} className="col-span-full justify-self-start" paging={paging} />
      {editable && (
        <button
          data-print-hide
          onClick={() => add()}
          className={`${card} group relative flex min-h-20 flex-col text-neutral-400 opacity-70 hover:bg-neutral-50 hover:text-neutral-700 hover:opacity-100 dark:hover:bg-neutral-700/60 dark:hover:text-neutral-200`}
        >
          {/* As tall as a card, even alone on its row. */}
          {preview && <div className={`${coverBox} w-full`} aria-hidden />}
          <div className={preview ? "h-14" : "h-full"} aria-hidden />
          <span className="absolute inset-0 flex items-center justify-center gap-1">
            <Plus size={14} /> {t("view.newPage")}
          </span>
        </button>
      )}
    </div>
  );
}

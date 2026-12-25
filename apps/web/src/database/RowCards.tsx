import { Plus } from "lucide-react";
import { canMoveBetweenGroups, initialValues, rowLimitOf, t, type RowGroup, type DatabaseData, type DatabaseProperty, type DatabaseRow, type DatabaseViewInfo, type ViewColumn, type ViewContext } from "@whispmind/shared";
import { Cell } from "./Cell";
import { OptionChip } from "./OptionPicker";
import { shownOnCard } from "./cardValues";
import type { useDatabaseActions } from "./hooks";
import { RowTitle } from "./MoreViews";
import { FormatBadge, formatAttrs, useRowFormats } from "./formatting";
import { countLine, limitGroups, ShowMoreRows, useShownRows } from "./progressive";
import { CalcSummary } from "./CalcSummary";
import { useOpenRow } from "../components/RowPeek";
import { showAlert } from "../lib/confirm";
import { markNewPage } from "../lib/newPage";

/**
 * Table view on phones: one card per row with its filled-in properties. A tap opens the row,
 * where every property can be edited; a new row opens at once.
 */
export function RowCards({
  data,
  actions,
  view,
  ctx,
  rows,
  groups,
  groupProp,
  columns,
  editable,
  rowHref,
  fileUrl,
}: {
  data: DatabaseData;
  actions?: ReturnType<typeof useDatabaseActions>;
  view: DatabaseViewInfo | undefined;
  ctx: ViewContext;
  rows: DatabaseRow[];
  groups: RowGroup[] | null;
  groupProp: DatabaseProperty | undefined;
  columns: { prop: DatabaseProperty; col: ViewColumn }[];
  editable: boolean;
  rowHref: (row: DatabaseRow) => string;
  fileUrl?: (id: string) => string;
}) {
  const openRow = useOpenRow();
  const formats = useRowFormats();
  // Cards come a batch at a time, so that a phone stays smooth with thousands of rows.
  const { limit, more, paging } = useShownRows(`${data.id}|${view?.id}|${groupProp?.id}`, 50, rowLimitOf(view));
  const shown = columns.filter((c) => c.prop.type !== "title" && c.prop.id !== groupProp?.id);
  // Rows in a group: all of them, or as counted by the server when it sent only the first ones.
  const sizeOf = (g: RowGroup) => data.slice?.groups?.[g.key]?.count ?? g.rows.length;
  const allRows = (all: RowGroup[]) => all.reduce((n, g) => n + sizeOf(g), 0);

  async function addRow(group?: { prop: DatabaseProperty; key: string }) {
    try {
      const { row } = await actions!.addRow.mutateAsync(initialValues(ctx, view?.config ?? {}, group));
      markNewPage(row.id);
      openRow(rowHref(row));
    } catch (e) {
      void showAlert(e instanceof Error ? e.message : String(e));
    }
  }

  const card = (row: DatabaseRow) => (
    <div key={row.id} role="listitem">
      <article
        onClick={(e) => {
          // Links inside the card (relations, files) keep their own behaviour.
          if (!(e.target as HTMLElement).closest("a")) openRow(rowHref(row));
        }}
        aria-label={row.title || t("common.untitled")}
        {...formatAttrs(formats.get(row.id)?.row)}
        className="cursor-pointer rounded-lg border border-neutral-200 bg-white px-3 py-2 active:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:active:bg-neutral-800"
      >
        <div className="font-medium">
          <RowTitle row={row} />
        </div>
        {shown
          .filter((c) => shownOnCard(c.prop, row.values[c.prop.id]))
          .map((c) => (
            <div key={c.prop.id} {...formatAttrs(formats.get(row.id)?.cells[c.prop.id])} className="-mx-2 flex items-start gap-2 text-xs [&_[role=gridcell]]:min-h-0 [&_[role=gridcell]]:py-0.5 [&_[role=gridcell]]:hover:bg-transparent">
              <span className="w-24 shrink-0 truncate px-2 py-0.5 text-neutral-400" title={c.prop.name}>
                {c.prop.name}
              </span>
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
                  wrap={c.col.wrap}
                />
              </div>
              {formats.get(row.id)?.cells[c.prop.id]?.badge && <FormatBadge badge={formats.get(row.id)!.cells[c.prop.id]!.badge!} className="px-1 py-0.5" />}
            </div>
          ))}
      </article>
    </div>
  );

  const newButton = (group?: { prop: DatabaseProperty; key: string }) => (
    <button
      data-print-hide
      onClick={() => void addRow(group)}
      disabled={actions?.addRow.isPending}
      className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-neutral-500 active:bg-neutral-100 dark:active:bg-neutral-800"
    >
      <Plus size={16} /> {t("table.newRow")}
    </button>
  );

  const movable = !!groupProp && canMoveBetweenGroups(groupProp.type);
  return (
    <div className="pt-2 text-sm">
      {groups ? (
        limitGroups(groups, limit, () => true, sizeOf).map(({ group: g, rows: shownRows }) => (
          <section key={g.key} aria-label={t("table.group", { name: g.label })} className="mb-3">
            <header className="flex items-center gap-1.5 px-1 py-1.5">
              {g.option ? <OptionChip option={g.option} status={groupProp?.type === "status"} /> : <span className="font-medium">{g.label}</span>}
              <span className="text-xs text-neutral-400">{sizeOf(g)}</span>
            </header>
            {/* Phones show no calculation row: each group's calculations come under its name. */}
            <CalcSummary data={data} view={view} rows={g.rows} groupKey={g.key} columns={columns} className="px-1 pb-1.5" />
            <div role="list" className="space-y-2">{shownRows.map(card)}</div>
            {shownRows.length < sizeOf(g) ? (
              !paging && <ShowMoreRows shown={limit} total={allRows(groups)} onMore={more} />
            ) : (
              editable && movable && newButton({ prop: groupProp, key: g.key })
            )}
          </section>
        )).concat(paging ? [<ShowMoreRows key="paging" shown={limit} total={allRows(groups)} onMore={more} paging={paging} />] : [])
      ) : (
        <>
          <div role="list" className="space-y-2">{rows.slice(0, limit).map(card)}</div>
          <ShowMoreRows shown={Math.min(limit, rows.length)} total={rows.length} onMore={more} paging={paging} />
        </>
      )}
      {rows.length === 0 && !editable && <div className="px-1 py-2 text-neutral-400">{t("table.noRows")}</div>}
      {editable && !(groups && movable) && newButton()}
      <div className="px-1 pt-1 text-xs text-neutral-400">
        {countLine(data, rows)}
      </div>
      <CalcSummary data={data} view={view} rows={rows} columns={columns} className="px-1 pt-1" />
    </div>
  );
}

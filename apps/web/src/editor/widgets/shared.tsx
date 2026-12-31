import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Settings2 } from "lucide-react";
import { allViewFilters, applyViewOrUnavailable, hasRelationIdentityFilters, intlLocale, isComputedVisualProperty, t, type MetricPeriod, type ViewContext } from "@whispmind/shared";
import { useConnectivityGeneration, useOnline } from "../../lib/api";
import { useOfflineQueue } from "../../lib/offline";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import { useSession } from "../../lib/session";
import { goneOf } from "../../lib/trash";
import { pageTitle } from "../../lib/tree";
import { pageIcon } from "../../lib/icons";
import { dbKey, isNativeDatabaseSnapshot, useDatabase, useDatabaseList } from "../../database/hooks";
import { Popover } from "../../database/Popover";
import { tool } from "../HomeWidgets";
import { isCalculationReady } from "./calculation";

export const field =
  "w-full rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 dark:[color-scheme:dark]";

/** The gear of a widget, and its settings panel. */
export function useSettings() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const button = (
    <button className={tool} onClick={(e) => setAnchor(e.currentTarget)} aria-label={t("widget.settings")} title={t("widget.settings")}>
      <Settings2 size={14} />
    </button>
  );
  const panel = (children: ReactNode, width = 280) =>
    anchor && (
      <Popover anchor={anchor} onClose={() => setAnchor(null)} width={width}>
        <div className="space-y-2 p-2 text-sm" onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
          {children}
        </div>
      </Popover>
    );
  return { button, panel, open: (el: HTMLElement) => setAnchor(el) };
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-xs text-neutral-500">{label}</span>
      {children}
    </label>
  );
}

/** Picks a database and one of its views (whose filters and sorts apply). */
export function DatabaseFields({
  databaseId,
  viewId,
  onChange,
}: {
  databaseId: string | null;
  viewId: string | null;
  onChange: (attrs: { databaseId?: string; viewId?: string | null }) => void;
}) {
  const list = useDatabaseList();
  const db = useDatabase(databaseId ?? "");
  return (
    <>
      <Field label={t("common.database")}>
        <select className={field} value={databaseId ?? ""} onChange={(e) => onChange({ databaseId: e.target.value, viewId: null })}>
          <option value="" disabled>
            {t("widget.chooseDatabase")}
          </option>
          {list.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {pageIcon(d.icon) ?? "🗃"} {pageTitle(d.title)}
            </option>
          ))}
        </select>
      </Field>
      {databaseId && db.data && (db.data.views.length > 1 || (viewId != null && !db.data.views.some(v => v.id === viewId))) && (
        <Field label={t("widget.view")}>
          <select className={field} value={viewId ?? db.data.views[0]!.id} onChange={(e) => onChange({ viewId: e.target.value })}>
            {viewId != null && !db.data.views.some(v => v.id === viewId) && <option value={viewId} disabled>{t("common.labelled", { label: t("widget.view"), value: t("error.notFound") })}</option>}
            {db.data.views.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </Field>
      )}
    </>
  );
}

/** Rows of a database as one of its views shows them. */
export function useViewRows(databaseId: string | null, viewId: string | null) {
  const db = useDatabase(databaseId ?? "");
  const me = useSession().user?.id ?? null;
  // Its rows go with it, those read before too.
  const data = databaseId && !goneOf(db.error) ? db.data : undefined;
  const view = viewId == null ? data?.views[0] : data?.views.find(v => v.id === viewId);
  const missingView = !!data && viewId != null && !view;
  const online = useOnline();
  const connectivityGeneration = useConnectivityGeneration();
  const { pending } = useOfflineQueue();
  // Not a title or a description being typed (lib/pageText.ts): calculated values would go and come at each pause in it.
  const mutating = useIsMutating({ predicate: ({ options }) => options.mutationKey?.[0] !== "page-text" });
  const ctx: ViewContext | null = useMemo(() => (data ? { ...data, me } : null), [data, me]);
  const evaluated = useMemo(() => {
    if (hasRelationIdentityFilters(view?.config) && (!online || db.isError)) return null;
    return ctx && !missingView ? applyViewOrUnavailable(ctx, view?.config ?? {}) : [];
  }, [ctx, missingView, view?.config, online, db.isError]);
  const identityUnavailable = evaluated === null;
  const qc = useQueryClient();
  // Invalidation is query state, not part of the tracked query result: subscribe to it.
  const invalidated = useSyncExternalStore(
    useCallback((notify: () => void) => qc.getQueryCache().subscribe(notify), [qc]),
    () => !!databaseId && qc.getQueryState(dbKey(databaseId))?.isInvalidated === true,
  );
  const calculationReady = isCalculationReady({ online, success: db.isSuccess, fetchedAfterMount: db.isFetchedAfterMount,
    native: isNativeDatabaseSnapshot(data, connectivityGeneration), invalidated, pending, mutating });
  const { hasComputedFilters, computedFilterUnavailable } = useMemo(() => {
    const computedFilters = allViewFilters(view?.config ?? {})
      .map(f => data?.properties.find(p => p.id === f.propertyId))
      .filter(p => p !== undefined && isComputedVisualProperty(p));
    // An unavailable dependency can otherwise silently exclude a row from a computed filter.
    const unavailable = computedFilters.some(p => data?.rows.some(row => {
      const v = row.values[p!.id];
      return v == null || (typeof v === "object" && "kind" in v && v.kind === "error");
    }));
    return { hasComputedFilters: computedFilters.length > 0, computedFilterUnavailable: unavailable };
  }, [data, view?.config]);
  return { db, data, view, rows: evaluated ?? [], invalidView: missingView || identityUnavailable, identityUnavailable,
    calculationReady, hasComputedFilters, computedFilterUnavailable };
}

/** Re-renders every `ms` milliseconds; returns the current time. */
export function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}

/** Hex colors of select options, for charts and dots. */
export const OPTION_HEX: Record<string, string> = {
  gray: "#9b9a97",
  brown: "#a27763",
  orange: "#d9730d",
  yellow: "#dfab01",
  green: "#4d9f6f",
  blue: "#2383e2",
  purple: "#9065b0",
  pink: "#c14c8a",
  red: "#e03e3e",
};
export const PALETTE = ["#2383e2", "#4d9f6f", "#d9730d", "#9065b0", "#e03e3e", "#dfab01", "#c14c8a", "#a27763", "#0f9fa8", "#9b9a97"];

/** How a period of a curve reads: "14 Mar 2026", "Week of 9 Mar", "Mar 2026", "Q1 2026", "2026". */
export function periodLabel(key: string, period: MetricPeriod): string {
  const [y, m, d] = key.split("-");
  switch (period) {
    case "day":
      return new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString(intlLocale(), { day: "numeric", month: "short", year: "numeric" });
    case "week":
      return t("widget.weekOf", { date: new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString(intlLocale(), { day: "numeric", month: "short" }) });
    case "month":
      return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(intlLocale(), { month: "short", year: "numeric" });
    case "quarter":
      return t("widget.quarterLabel", { q: key.split("-Q")[1] ?? "", year: y ?? "" });
    case "year":
      return key;
  }
}

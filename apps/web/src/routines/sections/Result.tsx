import { useId, useRef } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  AI_STEP_ROWS_MAX,
  t,
  type MessageKey,
  type PageGroupShare,
  type PageShare,
  type PendingGuest,
  type PublicLinkInfo,
  type TaskResult,
} from "@whispmind/shared";
import { api } from "../../lib/api";
import { usePage, useWorkspaces } from "../../lib/queries";
import { withResult } from "../form";
import { PlaceField } from "../PlaceField";
import type { ChosenPlace } from "../SourceChooser";
import { AskFirst } from "./AskFirst";
import { rememberPlace } from "./Read";
import type { SectionProps } from "./types";

type Where = TaskResult["to"];

const CHOICES: [Where, MessageKey][] = [
  ["rows", "routine.where.rows"],
  ["append", "routine.where.append"],
  ["page", "routine.where.page"],
  ["message", "routine.where.message"],
];

/** A choice as it starts, with its place still to choose. */
const blank: Record<Where, TaskResult> = {
  rows: { to: "rows", databaseId: "", max: 5, values: {} },
  append: { to: "append", pageId: "" },
  page: { to: "page", parentId: "", title: "" },
  message: { to: "message" },
};

/**
 * Whether only the person looking can open a page, as far as the app's own answers about it show: in their private
 * space, shared with nobody and published nowhere (nor by a link of a page above it that covers its sub-pages).
 * Anything not yet known, or not to be found out, counts as "others may".
 */
function useOnlyMine(pageId: string): boolean {
  const page = usePage(pageId).data;
  const workspaces = useWorkspaces().data;
  const inOwnSpace = page?.role === "full" && !!workspaces?.some((w) => w.id === page.workspaceId && w.kind === "personal");
  // The same keys as the sharing dialog, so that both see one answer.
  const sharing = useQuery({
    queryKey: ["shares", pageId],
    queryFn: () => api<{ shares: PageShare[]; groupShares: PageGroupShare[]; pendingGuests: PendingGuest[] }>(`/pages/${pageId}/shares`),
    enabled: inOwnSpace,
  });
  const path = inOwnSpace ? [pageId, ...page.breadcrumb.map((p) => p.id)] : [];
  const links = useQueries({
    queries: path.map((id) => ({
      queryKey: ["public-link", id],
      queryFn: () => api<{ link: PublicLinkInfo | null }>(`/pages/${id}/public-link`),
    })),
  });
  const shared = sharing.data;
  if (!inOwnSpace || !shared || shared.shares.length || shared.groupShares.length || shared.pendingGuests.length) return false;
  return links.every((q, i) => q.data && !(q.data.link && (path[i] === pageId || q.data.link.includeSubpages)));
}

function SeenBy({ pageId }: { pageId: string }) {
  if (useOnlyMine(pageId)) return null;
  return (
    <p className="text-xs text-neutral-500" data-result-seen>
      {t("routine.where.visible")}
    </p>
  );
}

/** The row "Where the result goes": the four choices, the place of the chosen one and "Ask me first". */
export function Result({ form, set, ctx }: SectionProps) {
  const group = useId();
  // What each choice held, so that looking at another one and coming back loses nothing.
  const held = useRef<Partial<Record<Where, TaskResult>>>({});
  if (form.kind !== "task") return null;
  const { result } = form.task;
  const change = (next: TaskResult) => set(withResult(form, next));
  const choose = (to: Where) => {
    held.current[result.to] = result;
    change(held.current[to] ?? blank[to]);
  };
  const picked = (place: ChosenPlace, next: TaskResult) => {
    rememberPlace(ctx.refs, place);
    change(next);
  };
  const placeId = result.to === "rows" ? result.databaseId : result.to === "append" ? result.pageId : result.to === "page" ? result.parentId : "";

  return (
    <div className="space-y-2" data-routine-result>
      <div role="radiogroup" aria-label={t("routine.where.title")}>
        {CHOICES.map(([to, label]) => (
          <div key={to}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm">
              <input
                type="radio"
                name={group}
                className="h-4 w-4 shrink-0 accent-blue-600"
                checked={result.to === to}
                onChange={() => choose(to)}
                data-result-choice={to}
              />
              <span>{t(label)}</span>
            </label>
            {result.to === to && to !== "message" && (
              <div className="space-y-2 pb-1 pl-7" data-result-place>
                {result.to === "rows" && (
                  <>
                    <PlaceField
                      only="database"
                      value={result.databaseId || null}
                      refs={ctx.refs.pages}
                      label={t("routine.left.database")}
                      // The fixed values belong to the columns of one database.
                      onPick={(place) => picked(place, { ...result, databaseId: place.id, values: place.id === result.databaseId ? result.values : {} })}
                    />
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      {t("routine.where.atMost")}
                      <select
                        className="h-11 rounded-md border border-neutral-300 bg-white px-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                        value={result.max}
                        onChange={(e) => change({ ...result, max: Number(e.target.value) })}
                        data-result-max
                      >
                        {Array.from({ length: AI_STEP_ROWS_MAX }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {result.to === "append" && (
                  <PlaceField
                    only="page"
                    value={result.pageId || null}
                    refs={ctx.refs.pages}
                    label={t("routine.left.page")}
                    onPick={(place) => picked(place, { ...result, pageId: place.id })}
                  />
                )}
                {result.to === "page" && (
                  <PlaceField
                    only="page"
                    value={result.parentId || null}
                    refs={ctx.refs.pages}
                    label={t("routine.left.page")}
                    onPick={(place) => picked(place, { ...result, parentId: place.id })}
                  />
                )}
                {placeId && <SeenBy key={placeId} pageId={placeId} />}
              </div>
            )}
          </div>
        ))}
      </div>
      <AskFirst form={form} set={set} />
    </div>
  );
}

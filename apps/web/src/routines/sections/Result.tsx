import { useId, useRef } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  t,
  type DatabaseData,
  type MessageKey,
  type NotifyStep,
  type PageGroupShare,
  type PageShare,
  type PendingGuest,
  type PublicLinkInfo,
  type TaskResult,
} from "@whispmind/shared";
import { RowsFound } from "../../buttons/RowsFound";
import { api } from "../../lib/api";
import { usePage, useWorkspaces } from "../../lib/queries";
import { withResult, withTold } from "../form";
import { PlaceField } from "../PlaceField";
import type { ChosenPlace } from "../SourceChooser";
import { AskFirst, SwitchRow } from "./AskFirst";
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

/** Whether nothing is said when there is nothing, for a result that is a text wherever it goes; undefined for rows. */
const quietOf = (result: TaskResult): boolean | undefined => (result.to === "rows" ? undefined : !!result.mayBeEmpty);

/** A text with that switched on, or without it: left out rather than false, so that a step left alone stays as it was stored. */
function withQuiet(result: TaskResult, on: boolean): TaskResult {
  if (result.to === "rows") return result;
  const { mayBeEmpty: _was, ...rest } = result;
  return on ? { ...rest, mayBeEmpty: true } : rest;
}

/** The notice kept from before, with how it is told as that was last switched: that can be done in between too. */
function restored(kept: NotifyStep | null, now: NotifyStep | null): NotifyStep | null {
  if (!kept || !now) return kept;
  const { quiet: _quiet, daily: _daily, ...next } = kept;
  return { ...next, ...(now.quiet ? { quiet: true } : {}), ...(now.daily ? { daily: true } : {}) };
}

/**
 * Whether only the person looking can open a page, as far as what the app already holds shows: in their private space,
 * shared with nobody and published nowhere (nor by a link of a page above it that covers its sub-pages). Anything not
 * held counts as "others may". Nothing is asked for here: asking for a page counts as a visit to it.
 */
function useOnlyMine(pageId: string): boolean {
  const page = usePage(pageId, false).data;
  const workspaces = useWorkspaces().data;
  const inOwnSpace = page?.role === "full" && !!workspaces?.some((w) => w.id === page.workspaceId && w.kind === "personal");
  // The same keys as the sharing dialog, so that both see one answer.
  const sharing = useQuery({
    queryKey: ["shares", pageId],
    queryFn: () => api<{ shares: PageShare[]; groupShares: PageGroupShare[]; pendingGuests: PendingGuest[] }>(`/pages/${pageId}/shares`),
    enabled: false,
  });
  const path = inOwnSpace ? [pageId, ...page.breadcrumb.map((p) => p.id)] : [];
  const links = useQueries({
    queries: path.map((id) => ({
      queryKey: ["public-link", id],
      queryFn: () => api<{ link: PublicLinkInfo | null }>(`/pages/${id}/public-link`),
      enabled: false,
    })),
  });
  const shared = sharing.data;
  if (!inOwnSpace || !shared || shared.shares.length || shared.groupShares.length || shared.pendingGuests.length) return false;
  return links.every((q, i) => q.data && !(q.data.link && (path[i] === pageId || q.data.link.includeSubpages)));
}

function SeenBy({ pageId, database }: { pageId: string; database: boolean }) {
  if (useOnlyMine(pageId)) return null;
  return (
    <p className="text-xs text-neutral-500 dark:text-neutral-400" data-result-seen>
      {t(database ? "routine.where.visibleDatabase" : "routine.where.visible")}
    </p>
  );
}

/** What is told of the rows, with the columns of the database they go to. */
function Rows({ result, change, database }: { result: Extract<TaskResult, { to: "rows" }>; change: (next: TaskResult) => void; database: DatabaseData | null }) {
  const { databaseId } = result;
  const own = database?.id === databaseId ? database : null;
  const loaded = useQuery({
    // The same copy as under "More options".
    queryKey: ["database", databaseId, "routine"],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${databaseId}`)).database,
    enabled: !own && !!databaseId,
  });
  const target = own ?? (databaseId && loaded.data?.properties ? loaded.data : null);
  return <RowsFound value={result} onChange={change} database={target} />;
}

/** The row "Where the result goes": the four choices, the place of the chosen one and "Ask me first". */
export function Result({ form, set, ctx }: SectionProps) {
  const group = useId();
  // What each choice held, and who was told of a result with a place, so that looking at another choice and coming
  // back loses nothing while the row is open. An arrow key is enough to pass through one.
  const held = useRef<Partial<Record<Where, TaskResult>>>({});
  const heldTold = useRef<NotifyStep | null | undefined>(undefined);
  if (form.kind !== "task") return null;
  const { result } = form.task;
  const change = (next: TaskResult) => set(withResult(form, next));
  const choose = (to: Where) => {
    held.current[result.to] = result;
    // "Only into the message" tells the owner alone: the notice set up for a result with a place waits here.
    if (result.to !== "message") heldTold.current = form.task.told;
    // Of the texts, each says nothing when there is nothing as the last one did.
    const quiet = quietOf(result);
    const next = held.current[to] ?? blank[to];
    const after = withResult(form, quiet === undefined ? next : withQuiet(next, quiet));
    const kept = result.to === "message" ? heldTold.current : undefined;
    set(kept === undefined ? after : withTold(after, restored(kept, after.task.told)));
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
              <div className="space-y-2 pb-1 ps-7" data-result-place>
                {result.to === "rows" && (
                  <>
                    <PlaceField
                      only="database"
                      value={result.databaseId || null}
                      refs={ctx.refs.pages}
                      label={t("routine.left.database")}
                      // The fixed values, the kinds and the rating belong to the columns of one database.
                      onPick={(place) => picked(place, place.id === result.databaseId ? result : { to: "rows", databaseId: place.id, max: result.max, values: {} })}
                    />
                    <Rows key={result.databaseId} result={result} change={change} database={ctx.database} />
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
                {placeId && <SeenBy key={placeId} pageId={placeId} database={result.to === "rows"} />}
              </div>
            )}
          </div>
        ))}
      </div>
      {result.to !== "rows" && (
        <SwitchRow
          name="mayBeEmpty"
          label={t("routine.where.mayBeEmpty")}
          more={t("routine.where.mayBeEmptyHint")}
          checked={!!result.mayBeEmpty}
          // The place stays, and so does what the notice says.
          onChange={(on) => set({ task: { ...form.task, result: withQuiet(result, on) } })}
        />
      )}
      <AskFirst form={form} set={set} />
    </div>
  );
}

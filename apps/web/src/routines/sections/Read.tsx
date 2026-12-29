import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { AI_STEP_DATABASES_MAX, AI_STEP_PAGES_MAX, resultStaysWithOwner, t, type AiStepSources, type DatabaseData, type RoutineRefs } from "@whispmind/shared";
import { inTabOfItsOwn } from "../../ai/links";
import { hasRow } from "../../database/automationForm";
import { dbKey } from "../../database/hooks";
import { api } from "../../lib/api";
import { PageGlyph } from "../../lib/icons";
import { useNextFocus } from "../../lib/nextFocus";
import { sourcesOf, stepsOf, withSources } from "../form";
import { SourceChooser, type ChosenPlace } from "../SourceChooser";
import { ownerOf } from "../summary";
import { AskFirst, SwitchRow } from "./AskFirst";
import type { SectionProps } from "./types";
import { dirFor } from "../../lib/direction";

/**
 * Keeps the name of what was just picked where the whole overlay looks it up. The server gives names for what a stored
 * routine holds; a new pick has none until it is saved, and would read "a page you can't open" in the closed lines.
 */
export function rememberPlace(refs: RoutineRefs, place: ChosenPlace) {
  refs.pages[place.id] = { title: place.title, icon: place.icon, kind: place.kind };
}

/** A list without entries is left out, as a stored step has it: what is not changed stays equal to what was stored. */
function withList<K extends "pages" | "databases">(sources: AiStepSources, key: K, list: NonNullable<AiStepSources[K]>): AiStepSources {
  const next = { ...sources, [key]: list };
  if (!list.length) delete next[key];
  return next;
}

const card = "rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900";
const removeButton =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-400 outline-none hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:hover:text-neutral-200";
const linkButton =
  "inline-flex min-h-11 items-center rounded-md text-start text-sm font-medium text-blue-700 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-blue-400";

function Remove({ name, onClick }: { name: string; onClick: () => void }) {
  const label = t("routine.read.remove", { name });
  return (
    <button type="button" className={removeButton} aria-label={label} title={label} onClick={onClick} data-source-remove>
      <X size={16} aria-hidden />
    </button>
  );
}

/** The chip of a page or database, or of something older that can only be taken away. */
function Head({ icon, name, children }: { icon: ReactNode; name: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 ps-3">
      <span aria-hidden className="shrink-0 text-neutral-500 dark:text-neutral-400">
        {icon}
      </span>
      <span dir={dirFor(name)} className="min-w-0 flex-1 truncate text-sm">{name}</span>
      {children}
    </div>
  );
}

/**
 * The views of a database, read once: useDatabase would ask for it with all its rows again every few seconds for as long
 * as the row is open. What the app already holds of it is taken as it is.
 */
function useViews(id: string): { id: string; name: string }[] {
  const held = useQueryClient().getQueryData<DatabaseData>(dbKey(id))?.views;
  const read = useQuery({
    queryKey: ["database-views", id],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${id}`)).database.views.map((v) => ({ id: v.id, name: v.name })),
    enabled: !!id && !held,
    staleTime: 60_000,
  });
  return held ?? read.data ?? [];
}

/** A chosen database: all its rows, or those of one of its views. */
function DatabaseCard({
  id,
  viewId,
  refs,
  onView,
  onRemove,
}: {
  id: string;
  viewId: string | null;
  refs: RoutineRefs;
  onView: (viewId: string | null) => void;
  onRemove: () => void;
}) {
  const known = refs.pages[id];
  const name = known ? known.title || t("common.untitled") : t("routine.place.unknown");
  const views = useViews(known ? id : "");
  const missing = viewId && !views.some((v) => v.id === viewId) ? viewId : null;
  return (
    <li className={card} data-source-database={id}>
      <Head icon={<PageGlyph icon={known?.icon} kind="database" size={16} />} name={name}>
        <select
          className="h-11 max-w-[45%] min-w-0 rounded-md bg-transparent text-xs text-neutral-600 outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-neutral-400"
          aria-label={t("routine.read.which", { name })}
          value={viewId ?? ""}
          onChange={(e) => onView(e.target.value || null)}
        >
          <option value="">{t("routine.read.allRows")}</option>
          {views.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
          {missing && <option value={missing}>{refs.views[missing]?.name ?? t("routine.read.unknownView")}</option>}
        </select>
        <Remove name={name} onClick={onRemove} />
      </Head>
    </li>
  );
}

/**
 * The row "What it may read": first with whose rights it runs, then what was chosen, the web, the row that set
 * it off, and the way to "everything". For fixed steps that begin with an AI step it edits that step and holds
 * "Ask me first".
 */
export function Read({ form, set, ctx }: SectionProps) {
  const [adding, setAdding] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const focusNext = useNextFocus();
  const sources = sourcesOf(form);
  if (!sources) return null;
  const owner = ownerOf(form, ctx);

  const change = (next: AiStepSources) => set(withSources(form, next));
  const pages = sources.pages ?? [];
  const databases = sources.databases ?? [];
  const pagesFull = pages.length >= AI_STEP_PAGES_MAX;
  const databasesFull = databases.length >= AI_STEP_DATABASES_MAX;
  const full = [
    ...(pagesFull ? [t("routine.read.pagesFull", { count: AI_STEP_PAGES_MAX })] : []),
    ...(databasesFull ? [t("routine.read.databasesFull", { count: AI_STEP_DATABASES_MAX })] : []),
  ];
  // What was focused is gone after a removal: the button that adds takes the focus.
  const removed = (next: AiStepSources) => {
    change(next);
    focusNext(() => opener.current);
  };
  const close = () => {
    setAdding(false);
    focusNext(() => opener.current);
  };
  const pick = (place: ChosenPlace) => {
    rememberPlace(ctx.refs, place);
    change(
      place.kind === "page"
        ? withList(sources, "pages", [...pages, { id: place.id, subpages: false }])
        : withList(sources, "databases", [...databases, { id: place.id, viewId: null }]),
    );
    close();
  };

  // An older routine may name one view, or the column a link is read from. Both can go, neither can be added.
  const oldView = sources.viewId;
  const oldViewName = oldView ? (ctx.refs.views[oldView]?.name ?? ctx.database?.views.find((v) => v.id === oldView)?.name) : undefined;
  const oldUrl = sources.rowUrl;
  const viewText = oldViewName ?? t("routine.read.unknownView");
  const urlText = oldUrl
    ? t("routine.read.rowUrl", { column: ctx.database?.properties.find((p) => p.id === oldUrl)?.name ?? t("routine.sentence.aColumn") })
    : "";

  return (
    <div className="space-y-2" data-routine-read>
      <p className="rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300" data-read-as-you>
        {owner ? t("routine.read.asOther", { name: owner }) : t("routine.read.asYou")}
      </p>

      {sources.workspace ? (
        <p className="py-1 text-sm font-medium" data-read-everything>
          {owner ? t("routine.line.everythingOf", { name: owner }) : t("routine.line.everything")}
        </p>
      ) : (
        <>
          <ul className="space-y-1.5 empty:hidden">
            {oldView && (
              <li className={card} data-source-old="view">
                <Head icon={<PageGlyph icon={null} kind="database" size={16} />} name={t("routine.read.view", { name: viewText })}>
                  <Remove name={viewText} onClick={() => removed({ ...sources, viewId: null })} />
                </Head>
              </li>
            )}
            {oldUrl && (
              <li className={card} data-source-old="url">
                <Head icon={<PageGlyph icon={null} kind="page" size={16} />} name={urlText}>
                  <Remove name={urlText} onClick={() => removed({ ...sources, rowUrl: null })} />
                </Head>
              </li>
            )}
            {pages.map((page) => {
              const known = ctx.refs.pages[page.id];
              const name = known ? known.title || t("common.untitled") : t("routine.place.unknown");
              return (
                <li key={page.id} className={card} data-source-page={page.id}>
                  <Head icon={<PageGlyph icon={known?.icon} kind={known?.kind ?? "page"} size={16} />} name={name}>
                    <Remove name={name} onClick={() => removed(withList(sources, "pages", pages.filter((p) => p.id !== page.id)))} />
                  </Head>
                  <div className="px-3">
                    <SwitchRow
                      name="subpages"
                      label={t("routine.read.subpages")}
                      checked={page.subpages}
                      onChange={(subpages) =>
                        change(withList(sources, "pages", pages.map((p) => (p.id === page.id ? { ...p, subpages } : p))))
                      }
                    />
                  </div>
                </li>
              );
            })}
            {databases.map((database) => (
              <DatabaseCard
                key={database.id}
                id={database.id}
                viewId={database.viewId}
                refs={ctx.refs}
                onView={(viewId) => change(withList(sources, "databases", databases.map((d) => (d.id === database.id ? { ...d, viewId } : d))))}
                onRemove={() => removed(withList(sources, "databases", databases.filter((d) => d.id !== database.id)))}
              />
            ))}
          </ul>
          {!(pagesFull && databasesFull) && (
            <button
              ref={opener}
              type="button"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
              className="inline-flex min-h-11 items-center gap-2 rounded-md border border-dashed border-neutral-300 px-3 text-start text-sm font-medium outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:border-neutral-700 dark:hover:bg-neutral-800"
              data-read-add
            >
              <Plus size={16} aria-hidden className="shrink-0" />
              {t("routine.read.add")}
            </button>
          )}
          {adding && !(pagesFull && databasesFull) && (
            <SourceChooser
              only={pagesFull ? "database" : databasesFull ? "page" : undefined}
              exclude={[...pages.map((p) => p.id), ...databases.map((d) => d.id)]}
              onCancel={close}
              onPick={pick}
            />
          )}
          {full.length > 0 && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400" data-read-limit>
              {full.join(" ")}
            </p>
          )}
        </>
      )}

      <SwitchRow
        name="web"
        label={t("automation.aiWeb")}
        hint={t(ctx.offers.web ? "routine.read.webHint" : "routine.read.webOff")}
        checked={sources.web}
        // While the web is off it can't be turned on; what was turned on before can still be turned off.
        disabled={!ctx.offers.web && !sources.web}
        onChange={(web) => change({ ...sources, web })}
      />
      {ctx.offers.about || sources.about ? (
        <SwitchRow
          name="about"
          label={t("routine.read.about")}
          hint={
            <>
              {sources.web && <span className="block">{t("routine.read.aboutHint")}</span>}
              {!resultStaysWithOwner(stepsOf(form)) && <span className="block">{t("routine.read.aboutOthers")}</span>}
            </>
          }
          checked={!!sources.about}
          onChange={(about) => {
            const { about: _about, ...rest } = sources;
            change(about ? { ...rest, about } : rest);
          }}
        />
      ) : (
        ctx.offers.ai && (
          // In a tab of its own: what is being set up here stays.
          <a {...inTabOfItsOwn("/account#about-me")} className={`${linkButton} me-4`} data-read-about>
            {t("ai.about.write")}
          </a>
        )
      )}
      {hasRow(form.when) && (
        <SwitchRow name="row" label={t("routine.read.row")} checked={sources.row} onChange={(row) => change({ ...sources, row })} />
      )}
      <button type="button" className={linkButton} onClick={() => change({ ...sources, workspace: !sources.workspace })} data-read-scope>
        {t(sources.workspace ? "routine.read.chosen" : "routine.read.everything")}
      </button>
      {form.kind === "steps" && <AskFirst form={form} set={set} />}
    </div>
  );
}

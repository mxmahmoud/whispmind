import { useId } from "react";
import { intlLocale, t, type AutomationAccess, type MessageKey, type NotifyTarget, type RoutineRefs } from "@whispmind/shared";
import { sourcesOf, stepsOf, type RoutineForm } from "../form";
import type { EditorContext, SectionProps } from "./types";

const EDITS: [AutomationAccess["edit"], MessageKey][] = [
  ["owner", "routine.rights.onlyMe"],
  ["editors", "routine.rights.editors"],
];

const andList = (items: string[]) => new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(items);
const unique = (items: string[]) => [...new Set(items)];

/** A page or database by the name this person was given for it, never by its id. */
function placeName(refs: RoutineRefs, id: string): string {
  const page = refs.pages[id];
  return page ? t("routine.sentence.named", { name: page.title || t("common.untitled") }) : t("routine.sentence.unknownPage");
}

/** What a run reads, as a part of the line: everything, or what was chosen, the web and the row. Null for nothing. */
function reads(form: RoutineForm, refs: RoutineRefs): string | null {
  const sources = sourcesOf(form);
  if (!sources) return null;
  if (sources.workspace) return andList([t("routine.sentence.readsAll"), ...(sources.web ? [t("routine.sentence.searches")] : [])]);
  const what = unique([
    ...(sources.pages ?? []).map((p) => placeName(refs, p.id)),
    ...(sources.databases ?? []).map((d) => placeName(refs, d.id)),
    ...(sources.viewId ? [t("routine.read.view", { name: refs.views[sources.viewId]?.name ?? t("routine.read.unknownView") })] : []),
    ...(sources.row || sources.rowUrl ? [t("routine.sentence.theRow")] : []),
    ...(sources.web ? [t("routine.line.web")] : []),
  ]);
  return what.length ? t("routine.rights.reads", { what: andList(what) }) : null;
}

/**
 * Where a run writes, by place. An address it calls is only said to be called, never shown. `writes`: whether some
 * step writes at all, so that one whose place is not chosen yet is never read as "changes nothing".
 */
function changes(form: RoutineForm, refs: RoutineRefs): { places: string[]; calls: boolean; unreadable: boolean; writes: boolean } {
  const places: string[] = [];
  const found = { calls: false, unreadable: false, writes: false };
  const at = (id: string | null) => {
    found.writes = true;
    // No page named is the row the routine is about; an empty one is still to be chosen.
    if (id === null) places.push(t("routine.sentence.theRow"));
    else if (id) places.push(placeName(refs, id));
  };
  for (const step of stepsOf(form)) {
    if (step.type === "ai" && step.output?.kind === "rows") at(step.output.databaseId);
    else if (step.type === "add_row") at(step.databaseId);
    else if (step.type === "update_row") at(null);
    else if (step.type === "append_page") at(step.pageId);
    else if (step.type === "create_page") at(step.parentId);
    else if (step.type === "webhook") found.calls = true;
    // A step this version can't read may change anything: it is said, not guessed.
    else if ((step.type as string) === "unreadable") found.unreadable = true;
  }
  return { places: unique(places), ...found };
}

/** Whom the steps tell: the owner, people by name (those without one by their number), the people of a column. */
function tells(form: RoutineForm, ctx: EditorContext): string[] {
  const targets: NotifyTarget[] = stepsOf(form).flatMap((step) => (step.type === "notify" ? (step.to ?? []) : []));
  const ids = unique(targets.flatMap((target) => (target.kind === "users" ? target.userIds : [])));
  const unnamed = ids.filter((id) => !ctx.refs.people[id]).length;
  return [
    ...(targets.some((target) => target.kind === "runner") ? [t("routine.rights.you")] : []),
    ...ids.flatMap((id) => (ctx.refs.people[id] ? [ctx.refs.people[id].name] : [])),
    ...(unnamed ? [t("routine.sentence.people", { count: unnamed })] : []),
    ...unique(
      targets.flatMap((target) => {
        if (target.kind !== "people") return [];
        const column = ctx.database?.properties.find((p) => p.id === target.propertyId);
        const name = column ? t("routine.sentence.named", { name: column.name }) : t("routine.sentence.aColumn");
        return [t("routine.sentence.column", { column: name })];
      }),
    ),
  ];
}

/** "Reads … · changes … · tells …", from the form and the names this person may see. */
function rollup(form: RoutineForm, ctx: EditorContext): string {
  const read = reads(form, ctx.refs);
  const written = changes(form, ctx.refs);
  const told = tells(form, ctx);
  const nothing = !written.writes && !written.calls && !written.unreadable;
  const parts = [
    ...(read ? [read] : []),
    ...(written.places.length ? [t("routine.rights.changes", { what: andList(written.places) })] : []),
    ...(written.calls ? [t("routine.rights.calls")] : []),
    ...(written.unreadable ? [t("button.step.unreadable")] : []),
    ...(nothing ? [t("routine.rights.changesNothing")] : []),
    ...(told.length ? [t("routine.rights.tells", { who: andList(told) })] : []),
  ];
  const line = parts.join(" · ");
  return line.charAt(0).toLocaleUpperCase(intlLocale()) + line.slice(1);
}

/**
 * The row "Permissions" of a database's routine: who turns it on and runs it (its owner alone), who may change it, and
 * in one line what it reads, changes and tells. Only the owner chooses, and never a guest: what an older routine holds
 * is shown as it is.
 */
export function Permissions({ form, set, ctx }: SectionProps) {
  const group = useId();
  if (form.databaseId === null) return null;
  const owner = form.owned && !form.guest;
  return (
    <div className="space-y-2" data-routine-permissions>
      <p className="text-sm">{t(form.owned ? "routine.rights.runner" : "routine.rights.runnerOther")}</p>
      <fieldset disabled={!owner} className="min-w-0">
        <legend className="text-sm font-medium">{t("routine.rights.who")}</legend>
        {EDITS.map(([edit, label]) => (
          <label key={edit} className={`flex min-h-11 items-center gap-3 py-1 text-sm ${owner ? "cursor-pointer" : "opacity-60"}`}>
            <input
              type="radio"
              name={group}
              className="h-4 w-4 shrink-0 accent-blue-600"
              checked={form.access.edit === edit}
              disabled={!owner}
              onChange={() => set({ access: { ...form.access, edit } })}
              data-rights-edit={edit}
            />
            <span>{t(label)}</span>
          </label>
        ))}
      </fieldset>
      {!owner && <p className="text-xs text-neutral-500">{t("routine.rights.ownerDecides")}</p>}
      <p className="rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300" data-rights-rollup>
        {rollup(form, ctx)}
      </p>
    </div>
  );
}

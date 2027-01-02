import { useRef } from "react";
import { X } from "lucide-react";
import { namesAiResult, NOTIFY_RECIPIENTS_MAX, NOTIFY_TARGETS_MAX, t, type NotifyStep, type NotifyTarget } from "@whispmind/shared";
import { inTabOfItsOwn } from "../../ai/links";
import { PersonChooser } from "../../components/PersonChooser";
import { hasRow } from "../../database/automationForm";
import { peopleColumns } from "../../database/remindForm";
import { useNextFocus } from "../../lib/nextFocus";
import { useUserDirectory } from "../../lib/queries";
import { replacesNotices, runnerStep, toldOf, withTold } from "../form";
import { SwitchRow } from "./AskFirst";
import type { SectionProps } from "./types";
import { dirFor } from "../../lib/direction";

/** The model's text, and the app's own line about what was written where. */
const AI_TEXT = "{{ai.text}}";
const RESULT = "{{result}}";

type People = Extract<NotifyTarget, { kind: "people" }>;

/** A notice that reaches others than the owner never holds the model's text: they get the app's line instead. */
function fitFor(step: NotifyStep): NotifyStep {
  if (step.to.every((target) => target.kind === "runner")) return step;
  const next = { ...step };
  if (namesAiResult(next.title)) next.title = "";
  if (!next.body || namesAiResult(next.body)) next.body = RESULT;
  return next;
}

/** A field written as given or left out, so that a step left alone stays as it was stored. */
function without<K extends "when" | "quiet" | "daily">(step: NotifyStep, key: K): NotifyStep {
  const next = { ...step };
  delete next[key];
  return next;
}

/**
 * The row "Who is told": the owner, people by name, for a database's routine the people of a column, and how. A
 * message carries the owner's own words to anyone chosen. A task whose result is only a message is for the owner
 * alone, as it holds the model's text.
 */
export function Told({ form, set, ctx }: SectionProps) {
  const directory = useUserDirectory(form.kind !== "steps");
  // What the notice was before the last recipient went, so that choosing one again keeps its words and settings.
  const last = useRef<NotifyStep | null>(null);
  const column = useRef<HTMLSelectElement>(null);
  const chooser = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  if (form.kind === "steps") return null;

  const told = toldOf(form);
  const targets = told?.to ?? [];
  const ownerOnly = form.kind === "task" && form.task.result.to === "message";
  const placed = form.kind === "task" && !ownerOnly;
  const me = targets.some((target) => target.kind === "runner");
  const chosen = [...new Set(targets.flatMap((target) => (target.kind === "users" ? target.userIds : [])))];
  const stored = targets.filter((target): target is People => target.kind === "people");
  const columns = ctx.database && hasRow(form.when) ? peopleColumns(ctx.database.properties) : [];

  /** Writes the recipients. A task without any tells only when it fails. */
  const tell = (to: NotifyTarget[]) => {
    if (form.kind === "task" && !to.length) {
      last.current = told;
      set(withTold(form, null));
      return;
    }
    const base = told ?? last.current ?? runnerStep(form.task.result.to === "message" ? AI_TEXT : RESULT);
    const next: NotifyStep = { ...base, to };
    // Without a place there is nothing "what was written where" could say: the owner gets the text itself.
    if (ownerOnly && next.body === RESULT && to.every((target) => target.kind === "runner")) next.body = AI_TEXT;
    set(withTold(form, form.kind === "task" ? fitFor(next) : next));
  };

  const setMe = (on: boolean) => tell(on ? [{ kind: "runner" }, ...targets] : targets.filter((target) => target.kind !== "runner"));
  const remove = (id: string) => {
    tell(
      targets.flatMap((target): NotifyTarget[] => {
        if (target.kind !== "users") return [target];
        const userIds = target.userIds.filter((x) => x !== id);
        return userIds.length ? [{ ...target, userIds }] : [];
      }),
    );
    focusNext(() => chooser.current?.querySelector("select"));
  };
  const usersAt = targets.findIndex((target) => target.kind === "users" && target.userIds.length < NOTIFY_RECIPIENTS_MAX);
  const canAdd = !ownerOnly && chosen.length < NOTIFY_RECIPIENTS_MAX && (usersAt >= 0 || targets.length < NOTIFY_TARGETS_MAX);
  const add = (id: string) => {
    if (!id) return;
    tell(
      usersAt < 0
        ? [...targets, { kind: "users", userIds: [id] }]
        : targets.map((target, i) => (i === usersAt && target.kind === "users" ? { ...target, userIds: [...target.userIds, id] } : target)),
    );
  };
  const nameOf = (id: string) => directory.data?.find((u) => u.id === id)?.name ?? ctx.refs.people[id]?.name ?? t("routine.told.someone");

  const setColumn = (at: People | null, propertyId: string) => {
    const next: NotifyTarget[] = !at
      ? [...targets, { kind: "people", propertyId, fallback: "none" }]
      : targets.flatMap((target): NotifyTarget[] => (target !== at ? [target] : propertyId ? [{ ...at, propertyId }] : []));
    tell(next);
    if (!propertyId) focusNext(() => column.current);
  };
  // One select for each column already named, or an empty one to name a column with.
  const columnSelects: (People | null)[] = stored.length ? stored : columns.length && !ownerOnly && targets.length < NOTIFY_TARGETS_MAX ? [null] : [];

  return (
    <div className="space-y-2" data-routine-told>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" className="h-4 w-4 shrink-0 accent-blue-600" checked={me} onChange={(e) => setMe(e.target.checked)} data-told-me />
        {t("button.notifyRunner")}
      </label>

      {(!ownerOnly || chosen.length > 0) && (
        <div className="space-y-1.5" data-told-people>
          <span className="block text-sm font-medium">{t("routine.told.people")}</span>
          {!ownerOnly && <span className="block text-xs text-neutral-500 dark:text-neutral-400">{t(placed ? "routine.told.peoplePlace" : "routine.told.peopleText")}</span>}
          {chosen.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {chosen.map((id) => (
                <li
                  key={id}
                  className="flex max-w-full items-center rounded-lg border border-neutral-200 bg-white ps-3 text-sm dark:border-neutral-700 dark:bg-neutral-900"
                  data-told-person={id}
                >
                  <span dir={dirFor(nameOf(id))} className="min-w-0 truncate">{nameOf(id)}</span>
                  <button
                    type="button"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-400 outline-none hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:hover:text-neutral-200"
                    aria-label={t("routine.read.remove", { name: nameOf(id) })}
                    title={t("routine.read.remove", { name: nameOf(id) })}
                    onClick={() => remove(id)}
                  >
                    <X size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canAdd && (
            <div ref={chooser} className="flex [&_button]:min-h-11 [&_input]:min-h-11 [&_select]:min-h-11" data-told-add>
              {/* A save refuses someone who is not in this list, so nobody is looked up by address here. */}
              <PersonChooser
                byEmail={false}
                candidates={(directory.data ?? []).filter((u) => u.id !== ctx.user.id)}
                excluded={new Set([ctx.user.id, ...chosen])}
                value=""
                placeholder={t("button.notifyPickPerson")}
                onChange={add}
              />
            </div>
          )}
          {chosen.length >= NOTIFY_RECIPIENTS_MAX && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("routine.told.full", { count: NOTIFY_RECIPIENTS_MAX })}</p>}
        </div>
      )}
      {ownerOnly && (
        <p className="text-xs text-neutral-500 dark:text-neutral-400" data-told-owner-only>
          {t("routine.told.ownerOnly")}
        </p>
      )}

      {columnSelects.map((at, i) => (
        <label key={i} className="block">
          <span className="block text-sm font-medium">{t("button.notifyPeople")}</span>
          <select
            ref={i === 0 ? column : undefined}
            className="mt-1 h-11 w-full rounded-md border border-neutral-300 bg-white px-2 text-sm dark:border-neutral-700 dark:bg-neutral-900"
            value={at?.propertyId ?? ""}
            onChange={(e) => setColumn(at, e.target.value)}
            data-told-column
          >
            <option value="">{t("automation.aiRowUrlNone")}</option>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            {at && !columns.some((c) => c.id === at.propertyId) && <option value={at.propertyId}>—</option>}
          </select>
        </label>
      ))}

      {told && targets.length > 0 && (
        <>
          {placed && (
            <SwitchRow
              name="changed"
              label={t("routine.told.changed")}
              checked={told.when === "changed"}
              onChange={(on) => set(withTold(form, on ? { ...told, when: "changed" } : without(told, "when")))}
            />
          )}
          <SwitchRow
            name="quiet"
            label={t("routine.told.quiet")}
            more={t("routine.told.quietHint")}
            checked={!!told.quiet}
            onChange={(on) => set(withTold(form, on ? { ...told, quiet: true } : without(told, "quiet")))}
          />
          {replacesNotices(form) && (
            <SwitchRow
              name="daily"
              label={t("routine.told.daily")}
              more={t("routine.told.dailyHint")}
              checked={!!told.daily}
              onChange={(on) => set(withTold(form, on ? { ...told, daily: true } : without(told, "daily")))}
            />
          )}
        </>
      )}

      <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("routine.told.failures")}</p>
      {/* In a tab of its own: what is being set up here stays. */}
      <a
        {...inTabOfItsOwn("/account#email")}
        className="inline-flex min-h-11 items-center text-sm font-medium text-blue-700 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:text-blue-400"
        data-told-settings
      >
        {t("routine.told.settings")}
      </a>
    </div>
  );
}

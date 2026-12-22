import { useId } from "react";
import { dateTimeFormat, intlLocale, t, type AutomationHold, type AutomationHoldPreview, type RoutineRefs } from "@whispmind/shared";
import { Button } from "../components/ui";

/*
 * A result that waits for its owner's OK. All of it comes from a model, which may have read the web or other people's
 * words: it is drawn as text and nothing else, so that nothing in it can become a link, a picture or a control.
 */

/** A moment as History writes it: "Dec 22, 2026, 8:00 AM". */
export const momentText = (at: string) => dateTimeFormat({ dateStyle: "medium", timeStyle: "short" }).format(new Date(at));

/** What would be written where, in one line. `proposed`: the rows there are, of which the preview names ten at most. */
function holdTitle(preview: AutomationHoldPreview, proposed: number | undefined, refs: RoutineRefs): string {
  // `after`: the form that follows a preposition, where the language has one.
  const name = (id: string | null, after = false) => {
    const page = id ? refs.pages[id] : undefined;
    if (!page) return t(after ? "routine.sentence.unknownPageIn" : "routine.sentence.unknownPage");
    return t("routine.sentence.named", { name: page.title || t("common.untitled") });
  };
  if (preview.kind === "rows")
    return t("routine.history.holdRows", { count: proposed ?? preview.titles.length, database: name(preview.databaseId) });
  if (preview.kind === "fields")
    return t("routine.history.holdFields", { names: new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(preview.names) });
  if (preview.to === "append") return t("routine.history.holdAppend", { page: name(preview.pageId, true) });
  if (preview.to === "page") return t("routine.history.holdPage", { page: name(preview.pageId, true) });
  return t("routine.history.holdMessage");
}

function Preview({ preview, proposed, label }: { preview: AutomationHoldPreview; proposed: number | undefined; label: string }) {
  // Scrolls in its own box: a long text must not push Apply off the screen. It takes the focus for the arrow keys.
  if (preview.kind === "text")
    return (
      <div
        role="group"
        aria-labelledby={label}
        tabIndex={0}
        className="max-h-60 overflow-y-auto overscroll-contain rounded-md border border-neutral-200 p-2 text-sm break-words whitespace-pre-wrap dark:border-neutral-800"
        data-routine-hold-text
      >
        {preview.text}
      </div>
    );
  if (preview.kind === "fields") {
    // The columns are named in the title line; what each would hold is shown where the server sends it.
    const { values } = preview;
    if (!values) return null;
    return (
      <dl className="max-h-60 overflow-y-auto overscroll-contain text-sm break-words">
        {preview.names.map((name, i) => (
          <div key={i}>
            <dt className="inline font-medium">{name}: </dt>
            <dd className="inline whitespace-pre-wrap">{values[i]}</dd>
          </div>
        ))}
      </dl>
    );
  }
  const more = (proposed ?? 0) - preview.titles.length;
  return (
    <>
      <ul className="list-disc space-y-0.5 pl-5 text-sm break-words">
        {preview.titles.map((title, i) => (
          <li key={i}>{title || t("common.untitled")}</li>
        ))}
      </ul>
      {more > 0 && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("routine.history.more", { count: more })}</p>}
    </>
  );
}

export function HoldCard({
  hold,
  proposed,
  refs,
  busy,
  onApply,
  onDismiss,
}: {
  hold: AutomationHold;
  /** From the run's counts; the preview names only the first of many rows. */
  proposed?: number;
  refs: RoutineRefs;
  /** An answer is on its way, for this card or another. */
  busy: boolean;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const label = useId();
  const title = holdTitle(hold.preview, proposed, refs);
  return (
    <section
      aria-labelledby={label}
      className="space-y-2 rounded-lg border border-blue-300 p-3 dark:border-blue-800"
      data-routine-hold={hold.runId}
    >
      <div>
        <h3 id={label} className="text-sm font-medium break-words">
          {hold.trial ? t("routine.trial.result", { result: title }) : title}
        </h3>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{momentText(hold.at)}</p>
      </div>
      {hold.why === "instructions" && (
        <p role="note" className="text-sm text-amber-700 dark:text-amber-400">
          {t("routine.history.instructions")}
        </p>
      )}
      {hold.why === "unchecked" && (
        <p role="note" className="text-sm text-amber-700 dark:text-amber-400">
          {t("routine.hold.unchecked")}
        </p>
      )}
      <Preview preview={hold.preview} proposed={proposed} label={label} />
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        {t("routine.history.until", { date: dateTimeFormat({ dateStyle: "medium" }).format(new Date(hold.until)) })}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className="max-md:min-h-11" disabled={busy} onClick={onDismiss} data-routine-hold-dismiss>
          {t("ai.changes.dismiss")}
        </Button>
        {/* Bordered, not filled: the one filled button of the screen is Save. */}
        <Button
          type="button"
          variant="ghost"
          className="border border-neutral-300 max-md:min-h-11 dark:border-neutral-700"
          disabled={busy}
          onClick={onApply}
          data-routine-hold-apply
        >
          {t("ai.changes.apply")}
        </Button>
      </div>
    </section>
  );
}

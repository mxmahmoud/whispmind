import { useId, type ReactNode } from "react";
import { dateTimeFormat, intlLocale, numberFormat, t, type AutomationHold, type AutomationHoldPreview, type RoutineRefs } from "@whispmind/shared";
import { Button } from "../components/ui";
import { AiRunLine } from "./AiRunLine";

/*
 * A result that waits for its owner's OK. All of it comes from a model, which may have read the web or other people's
 * words: it is drawn as text and nothing else, so that nothing in it can become a link, a picture or a control.
 */

/** A moment as History writes it: "Dec 22, 2026, 8:00 AM". */
export const momentText = (at: string) => dateTimeFormat({ dateStyle: "medium", timeStyle: "short" }).format(new Date(at));

/** What would be written where, in one line. `proposed`: the rows there are, as the run counted them. */
function holdTitle(preview: AutomationHoldPreview, proposed: number | undefined, refs: RoutineRefs): string {
  // `after`: the form that follows a preposition, where the language has one.
  const name = (id: string | null, after = false) => {
    const page = id ? refs.pages[id] : undefined;
    if (!page) return t(after ? "routine.sentence.unknownPageIn" : "routine.sentence.unknownPage");
    return t("routine.sentence.named", { name: page.title || t("common.untitled") });
  };
  if (preview.kind === "rows") {
    const count = proposed ?? preview.titles.length;
    // Ratings alone wait too.
    if (!count && preview.rated?.length) return t("routine.history.holdRated", { count: preview.rated.length, database: name(preview.databaseId, true) });
    return t("routine.history.holdRows", { count, database: name(preview.databaseId) });
  }
  if (preview.kind === "fields")
    return t("routine.history.holdFields", { names: new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(preview.names) });
  if (preview.to === "append") return t("routine.history.holdAppend", { page: name(preview.pageId, true) });
  if (preview.to === "page") return t("routine.history.holdPage", { page: name(preview.pageId, true) });
  return t("routine.history.holdMessage");
}

/**
 * Holds all that applying would write, however long: it scrolls in its own box, which leaves room on the screen for the head
 * above it and for Apply under it, and takes the focus for the arrow keys.
 */
function Box({ label, children, ...marks }: { label: string; children: ReactNode; [mark: `data-${string}`]: boolean }) {
  return (
    <div
      role="group"
      aria-labelledby={label}
      tabIndex={0}
      className="max-h-[max(8rem,min(45dvh,100dvh_-_28rem))] overflow-y-auto overscroll-contain rounded-md border border-neutral-200 p-2 text-sm break-words whitespace-pre-wrap outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:max-h-52 dark:border-neutral-800"
      {...marks}
    >
      {children}
    </div>
  );
}

/** A line "Name: value" for each. */
function Values({ values, className = "" }: { values: { name: string; value: string }[]; className?: string }) {
  return (
    <dl className={className}>
      {values.map(({ name, value }, i) => (
        <div key={i}>
          <dt className="inline font-medium">{name}: </dt>
          <dd className="inline">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The entries there already whose rating would change: from which number to which, and why. */
function Rated({ rated }: { rated: NonNullable<Extract<AutomationHoldPreview, { kind: "rows" }>["rated"]> }) {
  const numberText = (n: number | null) => (n === null ? "–" : numberFormat().format(n));
  return (
    <div className="mt-3 first:mt-0" data-routine-hold-rated>
      <p className="font-medium">{t("routine.history.ratedAnew", { count: rated.length })}</p>
      <ul className="mt-1 space-y-1">
        {rated.map(({ title, from, to, reason }, i) => (
          <li key={i}>
            {title}: {from === to ? numberText(to) : t("routine.history.ratedFromTo", { from: numberText(from), to: numberText(to) })}
            {reason && <span className="block text-xs text-neutral-600 dark:text-neutral-300">{reason}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Preview({ preview, proposed, label }: { preview: AutomationHoldPreview; proposed: number | undefined; label: string }) {
  const sources = preview.sources && (
    <div className="mt-2 first:mt-0" data-routine-hold-sources>
      <p className="font-medium">{t("ai.card.sources")}</p>
      {preview.sources}
    </div>
  );
  if (preview.kind === "text")
    return (
      <Box label={label} data-routine-hold-text>
        {preview.text}
        {sources}
      </Box>
    );
  if (preview.kind === "fields") {
    // The columns are named in the title line; what each would hold is shown where the server sends it.
    const { names, values } = preview;
    if (!values) return null;
    return (
      <Box label={label} data-routine-hold-fields>
        <Values values={names.map((name, i) => ({ name, value: values[i] ?? "" }))} />
        {sources}
      </Box>
    );
  }
  const { titles, cells, rated = [] } = preview;
  const more = (proposed ?? 0) - titles.length;
  return (
    <>
      {(titles.length > 0 || rated.length > 0 || sources) && (
        <Box label={label} data-routine-hold-rows>
          {titles.length > 0 && (
            <ul className="space-y-2">
              {titles.map((title, i) => (
                <li key={i}>
                  <p className="font-medium">{title || t("common.untitled")}</p>
                  {!!cells?.[i]?.length && <Values values={cells[i]} className="text-xs text-neutral-600 dark:text-neutral-300" />}
                </li>
              ))}
            </ul>
          )}
          {rated.length > 0 && <Rated rated={rated} />}
          {sources}
        </Box>
      )}
      {more > 0 && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t("routine.history.more", { count: more })}</p>}
    </>
  );
}

/** Why a result is held although nobody asked for that. */
const REASONS = { instructions: "routine.history.instructions", unchecked: "routine.hold.unchecked" } as const;

export function HoldCard({
  hold,
  proposed,
  refs,
  busy,
  answer,
  aiRunId = null,
  open = false,
  onToggle = () => {},
  onApply,
  onDismiss,
}: {
  hold: AutomationHold;
  /** From the run's counts: rows the preview doesn't show, should there be any, are counted under it. */
  proposed?: number;
  refs: RoutineRefs;
  /** An answer is on its way, for this card or another. */
  busy: boolean;
  /** The answer that is on its way for this one: its button says so. */
  answer?: "apply" | "dismiss" | null;
  /** The AI run the result is from, which the head of the card opens. */
  aiRunId?: string | null;
  open?: boolean;
  onToggle?: () => void;
  onApply: () => void;
  onDismiss: () => void;
}) {
  const label = useId();
  const title = holdTitle(hold.preview, proposed, refs);
  const reason = hold.why === "instructions" || hold.why === "unchecked" ? REASONS[hold.why] : null;
  return (
    // Its frame stands out by its padding, as that of an open row does: its text is on the edge of all the others.
    <section aria-labelledby={label} className="-mx-3 rounded-lg border border-blue-300 p-[11px] dark:border-blue-800" data-routine-hold={hold.runId}>
      <AiRunLine
        aiRunId={aiRunId}
        open={open}
        onToggle={onToggle}
        rest={
          <div className="mt-2 space-y-2">
            <Preview preview={hold.preview} proposed={proposed} label={label} />
            {reason && (
              <p role="note" className="text-sm text-amber-700 dark:text-amber-400">
                {t(reason)}
              </p>
            )}
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t("routine.history.until", { date: dateTimeFormat({ dateStyle: "medium" }).format(new Date(hold.until)) })}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" className="max-md:min-h-11" disabled={busy} onClick={onDismiss} data-routine-hold-dismiss>
                {t(answer === "dismiss" ? "routine.hold.dismissing" : "ai.changes.dismiss")}
              </Button>
              <Button type="button" className="max-md:min-h-11" disabled={busy} onClick={onApply} data-routine-hold-apply>
                {t(answer === "apply" ? "ai.changes.status.applying" : "ai.changes.apply")}
              </Button>
            </div>
          </div>
        }
      >
        <h3 id={label} className="text-sm font-medium break-words">
          {hold.trial ? t("routine.trial.result", { result: title }) : title}
        </h3>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">{momentText(hold.at)}</p>
      </AiRunLine>
    </section>
  );
}

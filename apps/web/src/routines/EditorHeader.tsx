import { useLayoutEffect, useRef, type MutableRefObject, type ReactNode } from "react";
import { t } from "@whispmind/shared";
import { useIsMobile } from "../lib/mobile";
import { useTight } from "./fit";
import { SENTENCE_LINE, SENTENCE_LINES, SENTENCE_LINES_PHONE, STATUS, TABS, TABS_PHONE } from "./sizes";

export type EditorTab = "settings" | "history";

const TAB_NAMES = [
  ["settings", "routine.editor.settings"],
  ["history", "routine.editor.history"],
] as const;

/**
 * What stands under the bar of a routine: the sentence that says what it does (text, never a control), the line that says
 * why a saved one isn't running by itself, whom it runs as or that a result waits, and the two tabs. It holds no state: on
 * a phone it moves in the page while a row is open and is drawn anew.
 */
export function EditorHeader({
  sentence,
  steady,
  height,
  keepHeight,
  status,
  statusHeight,
  statusRoom = 0,
  onStatus,
  statusEnd,
  tab,
  onTab,
}: {
  /** `short`: without what the rows under it say again, for where the whole sentence would be cut. */
  sentence: { text: string; short?: string; left: string | null } | null;
  /** The sentence has the room of its longest form, so that the rows below don't move while it grows as it is typed. */
  steady: boolean;
  /** The height the sentence was last drawn with, held by the owner for `keepHeight`. */
  height: MutableRefObject<number>;
  /** It keeps that height (a row is open under it, on a phone): typing there does not move the row, and leaves no hole. */
  keepHeight: boolean;
  status?: string | null;
  /** The height the status line was last drawn with, 0 without one. */
  statusHeight?: MutableRefObject<number>;
  /** The least height of the status line, when it is to stay as high as it was. */
  statusRoom?: number;
  /** The status line leads somewhere: it is a button then. */
  onStatus?: () => void;
  /** At the end of the status line: the one control of that moment. */
  statusEnd?: ReactNode;
  /** Null: no tabs (not saved yet, or only the history can be seen). */
  tab?: EditorTab | null;
  onTab?: (tab: EditorTab) => void;
}) {
  const phone = useIsMobile();
  const lines = phone ? SENTENCE_LINES_PHONE : SENTENCE_LINES;
  const room = SENTENCE_LINE * lines;
  const whole = [sentence?.text, sentence?.left].filter(Boolean).join(" ");
  // Where nothing could be measured there is nothing to keep.
  const kept = keepHeight ? height.current : 0;
  // A long routine has the short sentence, and one line more should that need it: what would be lost is who is told.
  const { ref: text, tight } = useTight<HTMLParagraphElement>(whole, kept > 0);
  const line = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!keepHeight) height.current = text.current?.getBoundingClientRect?.().height ?? 0;
    if (statusHeight) statusHeight.current = line.current ? Math.max(STATUS, line.current.getBoundingClientRect?.().height ?? 0) : 0;
  });
  const size = kept
    ? { height: kept, WebkitLineClamp: Math.round(kept / SENTENCE_LINE) }
    : tight
      ? { minHeight: steady ? room : SENTENCE_LINE, WebkitLineClamp: lines + 1 }
      : steady
        ? { height: room }
        : { minHeight: SENTENCE_LINE };
  return (
    <>
      <p
        ref={text}
        // Without a line of its own under it, the sentence needs some room before the body.
        className={`relative overflow-hidden text-sm text-neutral-600 dark:text-neutral-400 ${phone ? "line-clamp-3" : "line-clamp-2"} ${tab || status ? "" : "mb-3"}`}
        style={{ ...size, lineHeight: `${SENTENCE_LINE}px` }}
        title={tight ? whole : undefined}
        data-routine-summary
      >
        {tight && sentence?.short ? (
          <>
            <span aria-hidden>{sentence.short}</span>
            <span className="sr-only">{sentence.text}</span>
          </>
        ) : (
          sentence?.text
        )}
        {sentence?.left && (
          <span className="text-amber-700 dark:text-amber-400" data-routine-left>
            {" "}
            {sentence.left}
          </span>
        )}
      </p>
      {status && (
        <div
          ref={line}
          className="flex items-center justify-between gap-3 text-sm text-neutral-600 dark:text-neutral-400"
          style={{ minHeight: Math.max(STATUS, statusRoom) }}
          data-routine-status
        >
          {onStatus ? (
            // As high as a finger on a phone, without making the line higher.
            <button
              type="button"
              onClick={onStatus}
              className="-mx-2 min-w-0 rounded-md px-2 text-start font-medium text-blue-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-neutral-400/60 max-md:-my-1.5 max-md:min-h-11 dark:text-blue-400"
              data-routine-waits
            >
              {status}
            </button>
          ) : (
            <span className="min-w-0 py-1.5">{status}</span>
          )}
          {statusEnd}
        </div>
      )}
      {tab && (
        <div role="tablist" className="flex gap-5" style={{ height: phone ? TABS_PHONE : TABS }}>
          {TAB_NAMES.map(([id, name]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => onTab?.(id)}
              className={`-mb-px h-full border-b-2 text-sm font-medium max-md:min-w-11 outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 ${
                tab === id ? "border-neutral-900 dark:border-white" : "border-transparent text-neutral-500 dark:text-neutral-400"
              }`}
              data-routine-tab={id}
            >
              {t(name)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

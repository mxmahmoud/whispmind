import type { ReactNode } from "react";
import { t } from "@whispmind/shared";
import { useIsMobile } from "../lib/mobile";
import { SENTENCE_LINE, SENTENCE_LINES, SENTENCE_LINES_PHONE, STATUS, TABS, TABS_PHONE } from "./sizes";

export type EditorTab = "settings" | "history";

const TAB_NAMES = [
  ["settings", "routine.editor.settings"],
  ["history", "routine.editor.history"],
] as const;

/**
 * What stands under the bar of a routine: the sentence that says what it does (text, never a control), the line that says
 * why a saved one isn't running by itself or whom it runs as, and the two tabs. It holds no state: on a phone it moves in
 * the page while a row is open and is drawn anew.
 */
export function EditorHeader({
  sentence,
  steady,
  status,
  statusEnd,
  tab,
  onTab,
}: {
  sentence: { text: string; left: string | null } | null;
  /** The sentence has the room of its longest form, so that the rows below don't move while it grows as it is typed. */
  steady: boolean;
  status?: string | null;
  /** At the end of the status line: the one control of that moment. */
  statusEnd?: ReactNode;
  /** Null: no tabs (not saved yet, or only the history can be seen). */
  tab?: EditorTab | null;
  onTab?: (tab: EditorTab) => void;
}) {
  const phone = useIsMobile();
  const room = SENTENCE_LINE * (phone ? SENTENCE_LINES_PHONE : SENTENCE_LINES);
  return (
    <>
      <p
        className={`overflow-hidden text-sm text-neutral-600 dark:text-neutral-400 ${phone ? "line-clamp-3" : "line-clamp-2"}`}
        style={{ ...(steady ? { height: room } : { minHeight: SENTENCE_LINE }), lineHeight: `${SENTENCE_LINE}px` }}
        data-routine-summary
      >
        {sentence?.text}
        {sentence?.left && (
          <span className="text-amber-700 dark:text-amber-400" data-routine-left>
            {" "}
            {sentence.left}
          </span>
        )}
      </p>
      {status && (
        <div className="flex items-center justify-between gap-3 text-sm text-neutral-600 dark:text-neutral-400" style={{ minHeight: STATUS }} data-routine-status>
          <span className="min-w-0 py-1.5">{status}</span>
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

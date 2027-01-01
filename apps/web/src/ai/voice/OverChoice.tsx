import { useId } from "react";
import { t } from "@whispmind/shared";
import { HelpSign } from "../../components/HelpSign";
import { setTalksOver, useTalksOver } from "./over";

/**
 * Lets speaking interrupt the voice, on this device, and tries whether the device can tell the two voices apart. Only beside what can: a
 * recognition of the browser or the phone would hear the voice as well. `onTry`: absent while there is something else to do.
 */
export function OverChoice({ onTry }: { onTry?: () => void }) {
  const on = useTalksOver();
  const id = useId();
  return (
    <div data-voice-over={on ? "on" : "off"} className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
      <span className="flex items-center gap-1">
        <label htmlFor={id} className="flex items-center gap-1.5 max-md:min-h-11">
          <input id={id} type="checkbox" checked={on} onChange={(e) => setTalksOver(e.target.checked)} className="h-4 w-4 shrink-0 accent-violet-600" />
          {t("ai.voice.over")}
        </label>
        <HelpSign about={t("ai.voice.over")}>{t("ai.voice.overHelp")}</HelpSign>
      </span>
      <button
        type="button"
        aria-disabled={!onTry || undefined}
        onClick={() => onTry?.()}
        data-voice-over-try
        className="rounded-md border border-neutral-300 px-2 py-1 hover:bg-neutral-100 aria-disabled:opacity-50 max-md:min-h-11 max-md:px-3 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        {t("ai.voice.overTryIt")}
      </button>
    </div>
  );
}

import { numberFormat, t } from "@whispmind/shared";
import { setVoiceSpeed, SPEEDS, useVoiceSpeed } from "./speed";

/** Says how fast the assistant speaks, and lets another speed be chosen: "Speed: 1.3×". It is kept on this device. */
export function SpeedChoice({ className = "" }: { className?: string }) {
  const speed = useVoiceSpeed();
  return (
    <label data-voice-speed={speed} className={`flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 ${className}`}>
      {t("ai.voice.speed")}
      <select
        value={speed}
        onChange={(e) => setVoiceSpeed(e.target.value)}
        className="rounded-md border border-neutral-300 bg-transparent px-1.5 py-1 text-neutral-700 max-md:min-h-11 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200"
      >
        {SPEEDS.map((s) => (
          <option key={s} value={s}>
            {s === 1 ? t("ai.voice.speedNormal") : `${numberFormat({ maximumFractionDigits: 2 }).format(s)}×`}
          </option>
        ))}
      </select>
    </label>
  );
}

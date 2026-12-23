const TONES = {
  neutral: "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  red: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
};

export type ChipTone = keyof typeof TONES;

/** The state of a routine in a word or two, beside its name: it is never wrapped nor cut. */
export function StateChip({ tone, text }: { tone: ChipTone; text: string }) {
  return (
    <span data-tone={tone} className={`inline-block shrink-0 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>
      {text}
    </span>
  );
}

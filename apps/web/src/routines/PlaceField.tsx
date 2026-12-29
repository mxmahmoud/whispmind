import { useRef, useState } from "react";
import { t, type RoutineRefs } from "@whispmind/shared";
import { PageGlyph } from "../lib/icons";
import { useNextFocus } from "../lib/nextFocus";
import { SourceChooser, type ChosenPlace } from "./SourceChooser";
import { dirFor } from "../lib/direction";

/**
 * One chosen page or database: its name as a chip with "Change", which opens the search under it; without a choice a
 * button with the label given. The name comes from `refs`, what the server let this person see: an id without one is
 * a page they can't open, and is never shown. The caller adds what was picked to its refs.
 */
export function PlaceField({
  value,
  refs,
  label,
  only,
  exclude = [],
  onPick,
}: {
  value: string | null;
  refs: RoutineRefs["pages"];
  /** What the button says while nothing is chosen. */
  label: string;
  only?: "page" | "database";
  exclude?: readonly string[];
  onPick: (place: ChosenPlace) => void;
}) {
  const [open, setOpen] = useState(false);
  // The name of what was picked just now, until the refs have it.
  const picked = useRef<ChosenPlace | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const focusNext = useNextFocus();
  const shown = value ? (refs[value] ?? (picked.current?.id === value ? picked.current : undefined)) : undefined;
  const close = () => {
    setOpen(false);
    focusNext(() => opener.current);
  };
  const button =
    "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:min-h-8 dark:hover:bg-neutral-800";

  return (
    <div data-routine-place>
      <div className="flex flex-wrap items-center gap-2">
        {value && (
          <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md bg-neutral-100 px-2 py-1 text-sm dark:bg-neutral-800" data-place-chip>
            {shown ? (
              <>
                <PageGlyph icon={shown.icon} kind={shown.kind} size={14} />
                <span dir={dirFor(shown.title)} className="truncate">{shown.title || t("common.untitled")}</span>
              </>
            ) : (
              <span className="truncate text-neutral-500 dark:text-neutral-400">{t("routine.place.unknown")}</span>
            )}
          </span>
        )}
        <button
          ref={opener}
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={`${button} ${value ? "text-blue-700 dark:text-blue-400" : "border border-neutral-300 dark:border-neutral-700"}`}
          data-place-open
        >
          {value ? t("routine.place.change") : label}
        </button>
      </div>
      {open && (
        <SourceChooser
          only={only}
          exclude={value ? [...exclude, value] : exclude}
          onCancel={close}
          onPick={(place) => {
            picked.current = place;
            onPick(place);
            close();
          }}
        />
      )}
    </div>
  );
}

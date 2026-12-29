import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Info, Plus, X } from "lucide-react";
import { t } from "@whispmind/shared";
import { dirFor } from "../lib/direction";

// What an open step of a routine shares with the rows of the overlay around it. The button editor draws none of this.

/** Around fields shared with other screens: lists stand on the same white as text fields, and grey words are readable in the dark. */
export const GROUND = "[&_select]:bg-white dark:[&_select]:bg-neutral-900 dark:[&_.text-neutral-500]:text-neutral-400";
/** Around the same fields: on a phone, every control is large enough to tap, and a sign stands in the middle of its button. */
export const TOUCH =
  "max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11 max-md:[&_select]:min-h-11 max-md:[&_input:not([type=checkbox])]:min-h-11 max-md:[&_label:has([type=checkbox])]:min-h-11 max-md:[&_button[aria-label]]:inline-flex max-md:[&_button[aria-label]]:items-center max-md:[&_button[aria-label]]:justify-center";
/** The name above a field. */
export const LABEL = "mb-0.5 block text-xs text-neutral-500 dark:text-neutral-400";
/** One line of help. */
export const HINT = "text-xs text-neutral-500 dark:text-neutral-400";
/** A choice in a list that opens in place. */
export const CHOICE =
  "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-md border border-neutral-200 px-3 text-sm outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:min-h-8 dark:border-neutral-700 dark:hover:bg-neutral-800";
/** A small button with a sign on it: 44 px to tap on a phone. */
export const SIGN =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-500 outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:h-8 md:w-8 dark:text-neutral-400 dark:hover:bg-neutral-800";

/**
 * Puts the start of a part at the top of what is visible of the overlay's body. Only the body is scrolled:
 * scrollIntoView would move the page behind the dialog too. Outside an overlay nothing happens.
 */
export function toTopOfBody(part: Element | null | undefined) {
  const body = part?.closest("[data-overlay-body]");
  if (!part || !body?.getBoundingClientRect) return;
  body.scrollTop += part.getBoundingClientRect().top - body.getBoundingClientRect().top;
}

/**
 * Scrolls the overlay's body, or the one given, just far enough to show a part: down to its end, but never past its
 * start, and up to its start where that is out of sight.
 */
export function showInBody(part: Element | null | undefined, body = part?.closest("[data-overlay-body]")) {
  if (!part || !body?.getBoundingClientRect) return;
  const [inner, outer] = [part.getBoundingClientRect(), body.getBoundingClientRect()];
  const start = inner.top - outer.top;
  const end = inner.bottom - outer.bottom;
  if (start < 0) body.scrollTop += start;
  else if (end > 0) body.scrollTop += Math.min(end, start);
}

/** "+ …": adds something here, drawn as in the row "What it may read". */
export function AddButton({ children, ...props }: Omit<ComponentProps<"button">, "type" | "className">) {
  return (
    <button
      type="button"
      className="inline-flex min-h-11 items-center gap-2 rounded-md border border-dashed border-neutral-300 px-3 text-start text-sm font-medium outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 md:min-h-9 dark:border-neutral-700 dark:hover:bg-neutral-800"
      {...props}
    >
      <Plus size={16} aria-hidden /> {children}
    </button>
  );
}

/** Takes something away again; `label` says what. */
export function RemoveButton({ label, onClick, className = SIGN }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" className={className} aria-label={label} title={label} onClick={onClick}>
      <X size={16} aria-hidden />
    </button>
  );
}

/** Someone chosen, as in the row "Who is told". */
export function PersonChip({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <li className="flex max-w-full items-center rounded-lg border border-neutral-200 bg-white ps-3 text-sm dark:border-neutral-700 dark:bg-neutral-900">
      <span dir={dirFor(name)} className="min-w-0 truncate">{name}</span>
      <RemoveButton
        label={t("routine.read.remove", { name })}
        onClick={onRemove}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-400 outline-none hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:hover:text-neutral-200"
      />
    </li>
  );
}

/**
 * Help longer than a line, behind a button at the end of the field it is about (as "When" has it on a phone). Without
 * help there is no button, and the field stays the same one when the help comes later.
 */
export function BehindInfo({ help, children }: { help?: ReactNode; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">{children}</div>
        {help && (
          // Beside the field, not beside the name above it.
          <button
            type="button"
            className={`mt-4.5 ${SIGN}`}
            aria-label={t("routine.when.help")}
            title={t("routine.when.help")}
            aria-expanded={shown}
            aria-controls={shown ? id : undefined}
            onClick={() => setShown(!shown)}
            data-routine-help
          >
            <Info size={16} aria-hidden />
          </button>
        )}
      </div>
      {help && shown && (
        <div id={id} className={`mt-1 space-y-1 ${HINT}`}>
          {help}
        </div>
      )}
    </div>
  );
}

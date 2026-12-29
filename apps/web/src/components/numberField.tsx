import type { KeyboardEvent } from "react";
import { numberFormat } from "@whispmind/shared";
import { decimalMark, parseNumberInput, readsAsGrouped } from "../database/format";
import { forInputMethod } from "../lib/focus";

// What every field for a number has beside its own ways: a cell's, a filter's, those of forms.

const small = "pointer-events-none text-xs tabular-nums text-neutral-500 dark:text-neutral-400";

/**
 * "= 1234" beside a field for a number, while its text is read as grouped ("1.234" in German), so that somebody who
 * means a decimal mark sees it. The number is written without grouping: "= 1.234" would say nothing. The field names
 * it in `aria-describedby`; it stays on the page without a text, or a screen reader would not tell when it gets one.
 *
 * Under the field, or `inside` it at the left, for a cell: there the typed text, written at the right, comes first.
 */
export function NumberHint({ id, text, inside }: { id: string; text: string; inside?: boolean }) {
  const says = readsAsGrouped(text) ? `= ${numberFormat({ useGrouping: false }).format(parseNumberInput(text)!)}` : "";
  if (!inside)
    return (
      <span id={id} role="status" className={`block ${small} ${says ? "mt-1" : ""}`}>
        {says}
      </span>
    );
  return (
    // Two things in a line that wraps, and only the first line shows: the hint goes where it has no room beside the text.
    <span dir="ltr" className="pointer-events-none absolute inset-0 z-20 flex flex-row-reverse flex-wrap content-start justify-between gap-x-2 overflow-hidden px-2">
      <span aria-hidden="true" className="invisible h-full whitespace-pre tabular-nums">
        {says && text}
      </span>
      <span id={id} role="status" className={`flex h-full items-center whitespace-nowrap ${small}`}>
        {says}
      </span>
    </span>
  );
}

/**
 * For the keys of a field for a number: the decimal key of the number pad types the decimal mark of the person's
 * language, whatever the keyboard makes of it (a Spanish one sends a point, which would group the digits). The browser
 * puts it in, where the caret is and over what is selected, so that it can be undone as if it had been typed.
 */
export function typeDecimalMark(e: KeyboardEvent<HTMLInputElement>): void {
  if (e.code !== "NumpadDecimal" || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || forInputMethod(e.nativeEvent)) return;
  const mark = decimalMark();
  if (e.key !== mark && document.execCommand("insertText", false, mark)) e.preventDefault();
}

/** The answer to a form's question for a number, as it is sent: the number that was typed, or the text when it is none. */
export function numberAnswer(typed: unknown): unknown {
  const n = typeof typed === "string" ? parseNumberInput(typed) : null;
  return n === null || Number.isNaN(n) ? typed : n;
}

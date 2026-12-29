import { useEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { t } from "@whispmind/shared";
import { groupName, inBraces, search, type ValueOffer } from "./values";
import { showInBody } from "./StepParts";
import { forInputMethod } from "../lib/focus";

/** The entry that opens the calculation, after the values. */
export const CALCULATION = "calculation";
export type ListEntry = ValueOffer | typeof CALCULATION;

const fits = (words: string) => search([{ name: "", label: t("value.calc.open"), group: "calculation" }], words).length > 0;

/** What the list shows for these words: the values, in the order they are given, and the calculation where the field takes one. */
export const entriesFor = (offers: readonly ValueOffer[], words: string, calculation: boolean): ListEntry[] => [
  ...search(offers, words),
  ...(calculation && fits(words) ? [CALCULATION as ListEntry] : []),
];

/** The entry that a key goes to; null for a key that isn't the list's. */
export function movedTo(key: string, active: number, count: number): number | null {
  if (!count) return null;
  if (key === "ArrowDown") return (active + 1) % count;
  if (key === "ArrowUp") return (active - 1 + count) % count;
  return key === "Home" ? 0 : key === "End" ? count - 1 : null;
}

export const optionId = (list: string, index: number) => `${list}-${index}`;

/** Closes something that opened in place with Escape, and not the dialog around it (see useDialogFocus). */
export function useEscape(close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || forInputMethod(e)) return;
      e.preventDefault();
      latest.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

/** The field keeps the focus and the cursor, and a phone its keyboard. */
const stay = (e: { preventDefault: () => void }) => e.preventDefault();

/**
 * The values a field takes, by name and in groups. It is drawn in place under the field, not as a floating panel: a phone keeps
 * it above its keyboard with the rest of the dialog. The keyboard stays where the words are typed, in the field after an "@" or
 * in the list's own search; `active` is the entry that Enter takes.
 */
export function ValueList({
  id,
  entries,
  words,
  active,
  onActive,
  onChoose,
  onClose,
  searching,
  onSearch,
}: {
  id: string;
  entries: readonly ListEntry[];
  words: string;
  active: number;
  onActive: (index: number) => void;
  onChoose: (entry: ListEntry) => void;
  onClose: () => void;
  /** The list has its own search, with the keyboard in it. */
  searching: boolean;
  onSearch: (words: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useEffect(() => {
    // Just far enough, and of what is around the list too: the field it is for stays in view above it.
    if (box.current?.closest("[data-overlay-body]")) showInBody(box.current);
    else box.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  useEffect(() => {
    if (searching) input.current?.focus({ preventScroll: true });
  }, [searching]);
  useScrolledTo(list, optionId(id, active), active);

  const onKeyDown = (e: KeyboardEvent) => {
    if (forInputMethod(e.nativeEvent)) return;
    const to = movedTo(e.key, active, entries.length);
    if (to !== null) {
      e.preventDefault();
      onActive(to);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const entry = entries[active];
      if (entry) onChoose(entry);
    }
  };

  // Neighbours of the same group stand under its name.
  const runs: { group: string | null; from: number; entries: ListEntry[] }[] = [];
  entries.forEach((entry, i) => {
    const group = entry === CALCULATION ? null : groupName(entry.group);
    const last = runs.at(-1);
    if (last && last.group === group) last.entries.push(entry);
    else runs.push({ group, from: i, entries: [entry] });
  });

  return (
    <div ref={box} className="mt-1 rounded-md border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-900" data-variable-list>
      {searching && (
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={entries.length ? optionId(id, active) : undefined}
          aria-label={t("value.search")}
          placeholder={t("value.search")}
          enterKeyHint="done"
          autoComplete="off"
          value={words}
          onChange={(e) => onSearch(e.target.value)}
          onKeyDown={onKeyDown}
          className="w-full rounded-t-md border-b border-neutral-200 bg-transparent px-3 py-2 text-sm outline-none max-md:min-h-11 max-md:text-base dark:border-neutral-700"
          data-value-search
        />
      )}
      <div
        ref={list}
        id={id}
        role="listbox"
        aria-label={t("button.variablesHint")}
        className="max-h-60 overflow-y-auto overscroll-contain py-1 max-md:max-h-[40dvh]"
      >
        {runs.map((run) => (
          <div key={run.from} role="group" aria-label={run.group ?? t("value.group.calculation")}>
            {run.group && (
              <div aria-hidden className="px-3 pt-1.5 pb-0.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {run.group}
              </div>
            )}
            {run.entries.map((entry, k) => {
              const i = run.from + k;
              const offer = entry === CALCULATION ? null : entry;
              return (
                <div
                  key={i}
                  id={optionId(id, i)}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={stay}
                  onMouseMove={() => i !== active && onActive(i)}
                  onClick={() => onChoose(entry)}
                  className={`flex cursor-pointer flex-wrap items-baseline gap-x-3 px-3 py-1 text-sm max-md:min-h-11 max-md:content-center ${i === active ? "bg-blue-50 dark:bg-blue-950" : ""}`}
                  title={offer ? undefined : t("button.formulaVariable")}
                  data-variable={offer?.name}
                  data-formula-variable={offer ? undefined : true}
                >
                  <span className="min-w-0 break-words">{offer ? offer.label : t("value.calc.open")}</span>
                  {offer?.example && <span className="min-w-0 text-xs break-words text-neutral-500 max-md:basis-full dark:text-neutral-400">{offer.example}</span>}
                </div>
              );
            })}
          </div>
        ))}
        {!entries.length && <p className="px-3 py-1.5 text-sm text-neutral-500 dark:text-neutral-400">{t("value.none")}</p>}
      </div>
      <div role="status" className="sr-only">
        {entries.length ? t("value.found", { count: entries.length }) : t("value.none")}
      </div>
    </div>
  );
}

/** Keeps the entry that Enter takes in sight, by scrolling the list alone. */
function useScrolledTo(list: RefObject<HTMLDivElement | null>, id: string, active: number) {
  useEffect(() => {
    const box = list.current;
    const entry = box?.querySelector?.(`[id='${id}']`) as HTMLElement | null | undefined;
    if (!box?.getBoundingClientRect || !entry?.getBoundingClientRect) return;
    if (active === 0) box.scrollTop = 0;
    else showInBody(entry, box);
  }, [list, id, active]);
}

/** The value as it goes into a text. */
export const rawOf = (offer: ValueOffer): string => inBraces(offer.name);

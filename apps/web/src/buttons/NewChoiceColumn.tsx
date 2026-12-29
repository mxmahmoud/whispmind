import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { t, type DatabaseData, type DatabaseProperty, type PropertyConfig } from "@whispmind/shared";
import { Button, ErrorText } from "../components/ui";
import { optionsFrom } from "../database/choiceNames";
import { OptionChip } from "../database/OptionPicker";
import { api } from "../lib/api";
import { forInputMethod } from "../lib/focus";
import { fieldToFill, useNextFocus } from "../lib/nextFocus";
import { freeName, isTaken } from "../routines/rowsFound";

const HINT = "text-xs text-neutral-500 dark:text-neutral-400";
const FIELD =
  "w-full rounded-md border border-neutral-300 bg-white px-2 py-2 text-sm outline-none focus:border-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-400/60 dark:border-neutral-700 dark:bg-neutral-900";
/** A button that adds something, as "Add columns that help" looks. */
export const ADD_BUTTON =
  "inline-flex min-h-11 max-w-full items-center gap-2 rounded-md border border-dashed border-neutral-300 px-3 py-1.5 text-start text-sm font-medium outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-400/60 aria-disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800";

const EDITS: readonly string[] = ["editor", "full"];
/** Whether the reader may add columns to a database. */
export const mayAddColumns = (database: DatabaseData) => !database.locked && EDITS.includes(database.role);

/**
 * Adds a column with choices to a database, with one request, and reads the database again before `onMade` is told: the lists
 * know the new column then. What went wrong is given back in words.
 */
export function useNewChoiceColumn(database: DatabaseData, onMade: (column: DatabaseProperty) => void) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The settings may be changed while the column is being added.
  const made = useRef(onMade);
  made.current = onMade;
  // Another place may have been chosen for the rows meanwhile: the column is there then, but not for them to choose.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const add = async (name: string, config: PropertyConfig): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const { property } = await api<{ property: DatabaseProperty }>(`/databases/${database.id}/properties`, { method: "POST", body: { name, type: "select", config } });
      await qc.invalidateQueries({ queryKey: ["database", database.id] }).catch(() => {});
      if (here.current) made.current(property);
      return true;
    } catch (err) {
      setError(t("routine.find.addFailed", { name, reason: err instanceof Error ? err.message : String(err) }));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { add, busy, error, setError };
}

/**
 * "New column with choices": a name and the choices, and one press adds the column and chooses it. Not offered (`needed`) while
 * another column is chosen. `chosenIn` finds the list that names the new one then, for the keyboard to go on from.
 */
export function NewChoiceColumn({ database, needed, onMade, chosenIn }: {
  database: DatabaseData;
  needed: boolean;
  onMade: (column: DatabaseProperty) => void;
  chosenIn: () => HTMLElement | null | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [choices, setChoices] = useState("");
  const [done, setDone] = useState("");
  const { add, busy, error, setError } = useNewChoiceColumn(database, onMade);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const focusNext = useNextFocus();
  const options = optionsFrom(choices);
  const ready = !!name.trim() && options.length > 0;

  const show = () => {
    setName(freeName(t("routine.find.newKind"), database.properties));
    setChoices("");
    setDone("");
    setError(null);
    setOpen(true);
    // The name is there already: the choices are what is left to type.
    focusNext(() => (fieldToFill(panel.current) === panel.current ? panel.current : text.current));
  };
  const save = async () => {
    const wanted = name.trim();
    if (!ready || busy) return;
    if (isTaken(wanted, database.properties)) return setError(t("routine.find.newTaken", { name: wanted }));
    if (!(await add(wanted, { options }))) return;
    setDone(t("routine.find.added", { list: wanted }));
    setOpen(false);
    focusNext(chosenIn);
  };

  return (
    <div className="space-y-1" data-new-choice-column>
      {!open && needed && (
        <button ref={button} type="button" aria-expanded={false} onClick={show} className={ADD_BUTTON} data-new-choice-column-open>
          <Plus size={16} aria-hidden className="shrink-0" />
          <span className="min-w-0 break-words">{t("routine.find.newColumn")}</span>
        </button>
      )}
      {open && (
        <div
          ref={panel}
          role="group"
          aria-label={t("routine.find.newColumn")}
          tabIndex={-1}
          className="max-w-md space-y-3 rounded-md border border-neutral-200 p-3 outline-none dark:border-neutral-800"
        >
          <label className="block">
            <span className="mb-1 block text-sm">{t("property.name")}</span>
            <input
              value={name}
              maxLength={100}
              className={FIELD}
              onChange={(e) => (setName(e.target.value), setError(null))}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || forInputMethod(e.nativeEvent)) return;
                e.preventDefault();
                text.current?.focus();
              }}
              data-new-choice-column-name
            />
          </label>
          <div>
            <label htmlFor={`${id}-choices`} className="mb-1 block text-sm">
              {t("property.options")}
            </label>
            <textarea
              ref={text}
              id={`${id}-choices`}
              aria-describedby={`${id}-hint`}
              value={choices}
              rows={3}
              placeholder={t("routine.find.newChoicesExample")}
              className={`${FIELD} block max-h-60 resize-y [field-sizing:content]`}
              onChange={(e) => setChoices(e.target.value)}
              data-new-choice-column-choices
            />
            <p id={`${id}-hint`} className={`mt-1 ${HINT}`}>
              {t("routine.find.newChoicesHint")}
            </p>
            {options.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1" data-new-choice-column-preview>
                {options.map((o) => (
                  <OptionChip key={o.name} option={o} wrap />
                ))}
              </div>
            )}
          </div>
          <ErrorText error={error} />
          <div className="flex flex-wrap gap-2 [&_button]:min-h-11">
            <Button type="button" disabled={!ready} aria-disabled={busy || undefined} onClick={() => void save()} data-new-choice-column-add>
              {t("routine.find.newAdd")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => (setOpen(false), focusNext(() => button.current))}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}
      <p role="status" className={`${HINT} empty:hidden`}>
        {done}
      </p>
    </div>
  );
}

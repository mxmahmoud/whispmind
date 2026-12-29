import { useEffect, useId, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, TriangleAlert } from "lucide-react";
import { t, type ButtonChoices, type ButtonColor, type ButtonConfig, type FormField, type RunButtonInput, type RunButtonResult } from "@whispmind/shared";
import { api } from "../lib/api";
import { showAlert } from "../lib/confirm";
import { useUserDirectory } from "../lib/queries";
import { Button, CancelButton, ErrorText, Modal, Select } from "../components/ui";
import { NumberHint, numberAnswer, typeDecimalMark } from "../components/numberField";
import { Popover } from "../database/Popover";
import { ChoiceInput, startsWith, stillThere, useChoices, type LoadChoices } from "./ChoiceFields";
import { useTileName } from "./tileName";

export const BUTTON_STYLES: Record<ButtonColor, string> = {
  default:
    "border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700",
  blue: "border-blue-600 bg-blue-600 text-white hover:bg-blue-700",
  green: "border-green-600 bg-green-600 text-white hover:bg-green-700",
  orange: "border-orange-500 bg-orange-500 text-white hover:bg-orange-600",
  red: "border-red-600 bg-red-600 text-white hover:bg-red-700",
  purple: "border-violet-600 bg-violet-600 text-white hover:bg-violet-700",
};

const pad = (n: number) => String(n).padStart(2, "0");
/** Now, in the clicker's time zone: "2026-11-02T08:30". */
export function localNow(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A button that runs its steps on the server, after its form if it has one, then opens what they asked for. */
export function ButtonAction({
  config,
  source,
  label,
  compact,
  font,
  unreadable,
}: {
  config: ButtonConfig;
  source: RunButtonInput["source"] | null;
  /** Shown when the button has no label of its own. */
  label: string;
  compact?: boolean;
  /** The one of its page: another one takes another width for the name on a tile. */
  font?: string | null;
  /** This version of the app can't read its settings (buttonConfig.ts): it says so, and can't be pressed. */
  unreadable?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const name = config.label || label;
  const tile = !compact && config.layout === "tile";
  const written = useRef<HTMLSpanElement>(null);
  useTileName(written, name, tile, font);
  // On a tile over its corner: beside the name it would take room from it, and the name would break anew while the steps run.
  const sign = tile ? "absolute top-0.5 start-0.5" : "";
  const signSize = compact || tile ? 12 : 14;
  const hint = useId();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState(false);
  const closeForm = useRef<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** What went differently, though every step ran. */
  const [notes, setNotes] = useState<string[] | null>(null);
  const runnable = !unreadable && !!source && config.steps.length > 0;

  async function run(answers: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNotes(null);
    try {
      const res = await api<RunButtonResult>("/buttons/run", { method: "POST", body: { source, form: answers, now: localNow() } });
      if (closeForm.current) closeForm.current();
      else setForm(false);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
      void qc.invalidateQueries();
      // Where the button stays; the page that is opened takes it away.
      if (res.notes?.length) {
        if (res.open?.startsWith("/")) void showAlert(res.notes.join("\n"));
        else setNotes(res.notes);
      }
      if (res.open?.startsWith("/")) navigate(res.open);
      else if (res.open) window.open(res.open, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        disabled={!runnable || busy}
        title={runnable ? undefined : t(unreadable ? "button.unreadable" : "button.nothingToDo")}
        // All of it, also where the tile has no room for that.
        aria-label={tile ? name : undefined}
        aria-describedby={unreadable ? hint : undefined}
        onClick={(e) => {
          e.stopPropagation();
          if (config.form) setForm(true);
          else void run({}).catch(() => undefined);
        }}
        // Turned off, it hears no press, so nothing would keep a tap from giving the focus to the editor around it, and the phone from
        // opening its keyboard (keepEditorUnfocused): there the tap goes to the block. Not "touch:", which leaves out a tablet with a mouse.
        className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border font-medium shadow-sm transition duration-150 active:scale-[.97] disabled:cursor-default disabled:active:scale-100 disabled:opacity-60 pointer-coarse:disabled:pointer-events-none ${
          compact ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm"
        } ${tile ? "relative" : ""} ${BUTTON_STYLES[config.color]}`}
        data-button-run
      >
        {busy && <Loader2 size={signSize} className={`animate-spin ${sign}`} />}
        {done && <Check size={signSize} className={`nt-pop ${sign}`} />}
        <span ref={written} className="truncate">
          {name}
        </span>
      </button>
      {unreadable && (
        <span
          id={hint}
          title={t("button.unreadable")}
          // In a cell it gives way before the name does, down to its sign: without room for a word or two beside that, the words go to a
          // second line, which is cut off.
          className={`text-xs text-amber-700 dark:text-amber-400 ${compact ? "ms-1.5 flex h-4 min-w-3.5 shrink-[1000] flex-wrap gap-x-1 overflow-hidden" : "order-last col-span-2 block"}`}
          data-button-unreadable
        >
          {compact && <TriangleAlert size={14} aria-hidden className="my-px shrink-0" />}
          <span className={compact ? "min-w-16 flex-1 truncate" : undefined}>{t("button.unreadable")}</span>
        </span>
      )}
      {error && !form && (
        <Popover anchor={ref.current} onClose={() => setError(null)} width={300}>
          <div className="p-2" data-button-error>
            <ErrorText error={error} />
          </div>
        </Popover>
      )}
      {notes && !error && (
        <Popover anchor={ref.current} onClose={() => setNotes(null)} width={300}>
          <div role="status" className="space-y-1 p-2 text-sm" data-button-notes>
            {notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </Popover>
      )}
      {form &&
        config.form &&
        createPortal(
          <ButtonForm
            title={config.form.title || config.label || label}
            fields={config.form.fields}
            load={(fieldId, part) => api<ButtonChoices>("/buttons/choices", { method: "POST", body: { source, fieldId, ...part } })}
            busy={busy}
            error={error}
            onSubmit={(answers) => run(answers).catch(() => undefined)}
            closeRef={closeForm}
            onClose={() => {
              closeForm.current = null;
              setForm(false);
              setError(null);
            }}
          />,
          document.body,
        )}
    </>
  );
}

/** The form a button asks to fill in before its steps run. `load` gives the choices that come from a column; a public form has them with its fields. */
export function ButtonForm({
  title,
  fields,
  load,
  busy,
  error,
  onSubmit,
  onClose,
  closeRef,
  submitLabel = t("button.submit"),
}: {
  title: string;
  fields: FormField[];
  load?: LoadChoices;
  busy: boolean;
  error: unknown;
  onSubmit: (answers: Record<string, unknown>) => void;
  onClose?: () => void;
  closeRef?: MutableRefObject<(() => void) | null>;
  submitLabel?: string;
}) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const set = (id: string, value: unknown) => setAnswers((a) => ({ ...a, [id]: value }));
  const choices = useChoices(fields, load);
  // Nobody sends a form whose choices they haven't seen. One that can't be read says why in its place, and may be left out.
  const waiting = [...choices.values()].some((read) => read.isLoading);
  /** The day the form was opened, where it is filled in. */
  const [today] = useState(() => localNow().slice(0, 10));
  /** What stands in a field: what was answered, or what the question starts with until then. */
  const valueOf = (f: FormField) => {
    const read = choices.get(f.id)?.data;
    return Object.hasOwn(answers, f.id) ? stillThere(f, answers[f.id], read) : startsWith(f, read, today);
  };
  // Refused, maybe for a choice that is gone since the form was opened: what there is now is offered.
  const again = useRef(() => {});
  again.current = () => choices.forEach((read) => void read.refetch());
  useEffect(() => {
    if (error) again.current();
  }, [error]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (waiting) return;
    onSubmit(Object.fromEntries(fields.map((f) => [f.id, f.type === "number" ? numberAnswer(answers[f.id]) : valueOf(f)])));
  };
  const body = (
    <form onSubmit={submit} className="space-y-3" data-button-form>
      {fields.map((f) => (
        <FormFieldInput key={f.id} field={f} value={valueOf(f)} onChange={(v) => set(f.id, v)} choices={{ read: choices.get(f.id), load }} />
      ))}
      <ErrorText error={error} />
      <div className="flex justify-end gap-2 pt-1">
        {onClose && (
          <CancelButton onClose={onClose} />
        )}
        <Button type="submit" disabled={busy || waiting}>
          {busy && <Loader2 size={14} className="animate-spin" />} {submitLabel}
        </Button>
      </div>
    </form>
  );
  if (!onClose) return body;
  return (
    <Modal title={title} onClose={onClose} closeRef={closeRef}>
      {body}
    </Modal>
  );
}

const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

function FormFieldInput({
  field,
  value,
  onChange,
  choices,
}: {
  field: FormField;
  value: unknown;
  onChange: (v: unknown) => void;
  choices: Pick<Parameters<typeof ChoiceInput>[0], "read" | "load">;
}) {
  // Only where people are chosen from: visitors of a public form are never asked about them, and may not read who there is.
  const users = useUserDirectory(field.type === "person");
  const label = (
    <span className="mb-1 block text-sm font-medium text-neutral-700 dark:text-neutral-300">
      {field.label}
      {field.required && <span className="text-red-500"> *</span>}
    </span>
  );
  const text = typeof value === "string" ? value : "";
  const hint = useId();
  const numeric = field.type === "number";
  switch (field.type) {
    case "checkbox":
      return (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {field.label}
        </label>
      );
    case "long_text":
      return (
        <label className="block">
          {label}
          <textarea className={inputClass} rows={4} value={text} required={field.required} onChange={(e) => onChange(e.target.value)} />
        </label>
      );
    case "select":
      return <ChoiceInput field={field} label={label} value={value} onChange={onChange} {...choices} />;
    case "person":
      return (
        <label className="block">
          {label}
          <Select className="w-full py-2" value={text} required={field.required} onChange={(e) => onChange(e.target.value)}>
            <option value="">—</option>
            {(users.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </label>
      );
    default:
      return (
        <div>
          <label className="block">
            {label}
            <input
              className={inputClass}
              type={field.type === "date" ? "date" : "text"}
              inputMode={numeric ? "decimal" : undefined}
              aria-describedby={numeric ? hint : undefined}
              value={text}
              required={field.required}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={numeric ? typeDecimalMark : undefined}
            />
          </label>
          {numeric && <NumberHint id={hint} text={text} />}
        </div>
      );
  }
}

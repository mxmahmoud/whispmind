import { createContext, useContext, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  AI_INSTRUCTION_VARIABLES,
  AI_STEP_INSTRUCTIONS_MAX,
  BUTTON_COLORS,
  BUTTON_VARIABLES,
  COMPUTED_TYPES,
  FORM_FIELD_TYPES,
  NOTIFY_BODY_MAX,
  NOTIFY_RECIPIENTS_MAX,
  NOTIFY_TARGETS_MAX,
  NOTIFY_TITLE_MAX,
  PEOPLE_TYPES,
  t,
  usesAi,
  type ButtonConfig,
  type ButtonStep,
  type ButtonStepType,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseSummary,
  type FormField,
  type MessageKey,
  type NotifyTarget,
  type PageSummary,
  type PublicLinkProtectionInput,
  type PublicUser,
  type SearchResult,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { Button, ErrorText, pressedBeside, Select, useClosing } from "../components/ui";
import { PropertyIcon } from "../database/icons";
import { BUTTON_STYLES } from "./ButtonAction";
import { copyText, randomId } from "../lib/browser";
import { askConfirm } from "../lib/confirm";
import { useDialogFocus } from "../lib/dialogFocus";
import { fieldToFill, FOCUS_RING, useNextFocus } from "../lib/nextFocus";
import { pageIcon } from "../lib/icons";
import { LinkProtection } from "../components/LinkProtection";
import { PersonChooser } from "../components/PersonChooser";
import { useUserDirectory } from "../lib/queries";
import { aiInfoQuery } from "../ai/hooks";
import { AiStepEditor } from "./AiStepEditor";
import { aiVariableNames, canMoveStep, newAiStep } from "./aiStepForm";

const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

// The text field last focused, so that clicking a variable inserts it there. A field that can only hold some variables
// names them (`only`): no others are offered while it is the one.
const InsertContext = createContext<{ focus: (insert: (text: string) => void, only?: readonly string[]) => void; insert: (text: string) => void }>({
  focus: () => undefined,
  insert: () => undefined,
});

/** A text that may hold variables: clicking a variable below inserts it where the cursor is. */
function TemplateInput({
  value,
  onChange,
  multiline,
  placeholder,
  label,
  only,
}: {
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  label: string;
  only?: readonly string[];
}) {
  const { focus } = useContext(InsertContext);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // Variables are inserted later, after other changes: always into the latest text, through the latest callback.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const onFocus = () =>
    focus((text) => {
      const el = ref.current;
      // Its step went, or can't be filled in with the trigger chosen since.
      if (!el) return;
      const current = latest.current.value;
      const start = el.selectionStart ?? current.length;
      const end = el.selectionEnd ?? current.length;
      latest.current.onChange(current.slice(0, start) + text + current.slice(end));
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(start + text.length, start + text.length);
      });
    }, only);
  const props = {
    ref,
    value,
    placeholder,
    "aria-label": label,
    className: inputClass,
    onFocus,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return multiline ? <textarea rows={3} {...props} /> : <input {...props} />;
}

/** The steps offered. The AI step is offered in automations only, where the server allows it, and goes first. */
const STEP_TYPES: ButtonStepType[] = ["ai", "add_row", "update_row", "create_page", "append_page", "notify", "open", "webhook"];

/** The person columns of a database: a notify step tells the people they hold. */
const peopleColumns = (db: DatabaseData | null) => (db?.properties ?? []).filter((p) => PEOPLE_TYPES.includes(p.type));

function newStep(type: ButtonStepType, rowDb: DatabaseData | null, automation: boolean, hasRow: boolean): ButtonStep {
  switch (type) {
    case "notify": {
      // The row's people when there are some; else the automation's author, or people to choose for a button.
      const column = peopleColumns(rowDb)[0];
      const to: NotifyTarget = column
        ? { kind: "people", propertyId: column.id, fallback: "none" }
        : automation
          ? { kind: "runner" }
          : { kind: "users", userIds: [] };
      return { type, to: [to], title: "" };
    }
    case "append_page":
      return { type, pageId: null, content: "" };
    case "add_row":
      return { type, databaseId: "", values: {}, open: false };
    case "update_row":
      return { type, values: {} };
    case "create_page":
      return { type, parentId: null, templateId: null, title: "", open: true };
    case "open":
      return { type, url: "" };
    case "webhook":
      return { type, url: "" };
    case "ai":
      return newAiStep(hasRow);
  }
}

const newId = () => randomId().slice(0, 8);

/**
 * What is written in the editor, to tell whether something was changed: the order of the keys doesn't count, and a
 * setting left empty is the same as one never filled in.
 */
const written = (value: unknown) =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, x]) => x !== "" && !(Array.isArray(x) && !x.length))
            .sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );

/**
 * Settings of a button: its label and color, an optional form, and its steps. `rowDatabaseId` is the database of
 * the current row, when the button has one (a button column, or a button in a row's page).
 */
export function ButtonEditor({
  initial,
  rowDatabaseId,
  pageId,
  onSave,
  onClose,
  defaultLabel,
  publicSource,
  automation,
}: {
  initial: ButtonConfig;
  rowDatabaseId: string | null;
  pageId: string | null;
  onSave: (config: ButtonConfig) => void;
  onClose: () => void;
  defaultLabel: string;
  /** For a button in a page: its form may get a public link. */
  publicSource?: { pageId: string; blockId: string };
  /** Editing an automation's steps: its own settings replace the label and the form. */
  automation?: {
    title: string;
    head: ReactNode;
    /** The settings `head` edits, as they are now: closing asks first once they, or the steps, were changed. */
    settings: unknown;
    /** Its steps, which it keeps itself: they depend on what sets it off (those of `initial` aren't used). */
    steps: ButtonStep[];
    setSteps: (change: (steps: ButtonStep[]) => ButtonStep[]) => void;
    /** The heading of the steps, when "Steps" is not the word (an automation says "Do"). */
    stepsTitle?: string;
    /** The database the automation belongs to (a schedule has no current row). */
    databaseId?: string;
    /** More variables its steps can use: the forecast's, when a condition reads it. */
    variables?: readonly string[];
  };
}) {
  const [config, setConfig] = useState<ButtonConfig>(initial);
  const steps = automation ? automation.steps : config.steps;
  const setSteps = automation ? automation.setSteps : (change: (steps: ButtonStep[]) => ButtonStep[]) => setConfig((c) => ({ ...c, steps: change(c.steps) }));
  const [adding, setAdding] = useState(false);
  // Guests can't set up steps that notify people (the server refuses them too).
  const guest = useQueryClient().getQueryData<PublicUser | null>(["me"])?.role === "guest";
  // Whether the server lets this person's automations ask the AI.
  const aiOffered = useQuery({ ...aiInfoQuery, enabled: !!automation }).data?.automations === true;
  const target = useRef<((text: string) => void) | null>(null);
  const [only, setOnly] = useState<readonly string[] | null>(null);
  const insertCtx = {
    focus: (f: (text: string) => void, names?: readonly string[]) => {
      target.current = f;
      setOnly(names ?? null);
    },
    insert: (text: string) => target.current?.(text),
  };
  /** Inserts a text: as the mouse goes down, so that the field keeps the focus, or by a key (a click without a mouse). */
  const inserting = (text: string) => ({
    onMouseDown: (e: MouseEvent) => {
      e.preventDefault();
      insertCtx.insert(text);
    },
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) insertCtx.insert(text);
    },
  });
  const rowDb = useQuery({
    queryKey: ["database", rowDatabaseId],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${rowDatabaseId}`)).database,
    enabled: !!rowDatabaseId,
  });

  const setStep = (i: number, step: ButtonStep) => setSteps((all) => all.map((s, k) => (k === i ? step : s)));
  const moveStep = (i: number, by: number) =>
    setSteps((all) => {
      const next = [...all];
      const [s] = next.splice(i, 1);
      next.splice(i + by, 0, s!);
      return next;
    });
  // After a step is removed, or put before the others, the field last focused may stand for another step: the next
  // click on a variable writes nowhere until a field is chosen again.
  const forgetField = () => {
    target.current = null;
    setOnly(null);
  };
  // The keyboard goes on where a step was added or removed: the button pressed for it is gone.
  const stepList = useRef<HTMLOListElement>(null);
  const addArea = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  const focusAdding = () => focusNext(() => addArea.current?.querySelector<HTMLElement>("button"));
  const removeStep = (i: number) => {
    forgetField();
    setSteps((all) => all.filter((_, k) => k !== i));
    focusAdding();
  };
  const fields = config.form?.fields ?? [];
  const setFields = (f: FormField[]) => setConfig((c) => ({ ...c, form: f.length ? { title: c.form?.title ?? "", fields: f } : null }));

  const { closing, close } = useClosing(onClose);
  const dialog = useRef<HTMLDivElement>(null);
  const now = written(automation ? [automation.settings, steps] : config);
  const [opened] = useState(now);
  /** Escape, Cancel and a press beside the dialog: what was changed isn't dropped without asking. */
  const dismiss = async () => {
    if (closing) return;
    if (now !== opened && !(await askConfirm(t("common.discardChanges"), { danger: true, confirmLabel: t("common.discard") }))) return;
    // Taken off the page meanwhile (its block was deleted by someone else): there is nothing left to close.
    if (dialog.current) close();
  };
  useDialogFocus(dialog, () => void dismiss());
  const variables = [
    // First what is worked out for these steps: the box shows two or three lines on a phone.
    ...aiVariableNames(steps),
    ...BUTTON_VARIABLES.filter((v) => rowDatabaseId || !v.startsWith("row.")),
    ...(rowDb.data?.properties ?? []).filter((p) => p.type !== "button").map((p) => `row.${p.name}`),
    ...fields.map((f) => `form.${f.label}`),
    ...(automation?.variables ?? []),
  ].filter((v) => !only || only.includes(v));
  const offered = STEP_TYPES.filter(
    (type) =>
      (type !== "update_row" || rowDatabaseId) &&
      !(automation && type === "open") &&
      !(guest && type === "notify") &&
      (type !== "ai" || (!!automation && aiOffered && !guest && !usesAi(steps))),
  );
  const addStep = (type: ButtonStepType) => {
    const step = newStep(type, rowDb.data ?? null, !!automation, !!rowDatabaseId);
    if (type === "ai") forgetField();
    setSteps((all) => (type === "ai" ? [step, ...all] : [...all, step]));
    setAdding(false);
    focusNext(() => fieldToFill(stepList.current?.children[type === "ai" ? 0 : steps.length]));
  };

  return (
    <div
      // No margin, as in Modal: it is also drawn among the fields of a column's menu.
      className="nt-backdrop fixed inset-0 z-50 m-0 flex items-start justify-center overflow-y-auto bg-black/30 p-2 sm:p-4 sm:pt-[6vh]"
      data-closing={closing || undefined}
      onMouseDown={(e) => {
        if (!pressedBeside(e)) return;
        // The focus stays where it is, to go on from there when the person stays in the editor.
        e.preventDefault();
        void dismiss();
      }}
      // A press beside it is meant for the editor alone: a row open at the side, under it, stays.
      data-peek-keep
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={automation?.title ?? t("button.settings")}
        tabIndex={-1}
        className="nt-dialog flex max-h-[calc(100dvh-16px)] w-full max-w-2xl flex-col rounded-xl border border-neutral-200 bg-white shadow-xl outline-none sm:max-h-[88vh] dark:border-neutral-800 dark:bg-neutral-900"
        data-button-editor
      >
        <InsertContext.Provider value={insertCtx}>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
            <h2 className="text-lg font-semibold">{automation?.title ?? t("button.settings")}</h2>
            {automation ? (
              automation.head
            ) : (
              <>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="block min-w-48 flex-1 text-sm">
                    <span className="mb-1 block font-medium">{t("button.label")}</span>
                    <input
                      className={inputClass}
                      value={config.label}
                      placeholder={defaultLabel}
                      maxLength={100}
                      onChange={(e) => setConfig({ ...config, label: e.target.value })}
                    />
                  </label>
                  <div className="flex gap-1" role="radiogroup" aria-label={t("button.color")}>
                    {BUTTON_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={config.color === c}
                        aria-label={t(`button.color.${c}` as MessageKey)}
                        onClick={() => setConfig({ ...config, color: c })}
                        className={`h-7 w-7 rounded-full border-2 ${BUTTON_STYLES[c]} ${config.color === c ? "ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-neutral-900" : ""}`}
                      />
                    ))}
                  </div>
                </div>

                <section>
                  <h3 className="mb-2 text-sm font-semibold">{t("button.form")}</h3>
                  {fields.length === 0 && <p className="mb-2 text-xs text-neutral-500">{t("button.formHint")}</p>}
                  {config.form && (
                    <TemplateFree>
                      <input
                        className={`${inputClass} mb-2`}
                        value={config.form.title}
                        placeholder={t("button.formTitle")}
                        aria-label={t("button.formTitle")}
                        onChange={(e) => setConfig({ ...config, form: { ...config.form!, title: e.target.value } })}
                      />
                    </TemplateFree>
                  )}
                  <div className="space-y-2">
                    {fields.map((f, i) => (
                      <FieldEditor
                        key={f.id}
                        field={f}
                        onChange={(nf) => setFields(fields.map((x, k) => (k === i ? nf : x)))}
                        onRemove={() => setFields(fields.filter((_, k) => k !== i))}
                      />
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-1"
                    onClick={() =>
                      setFields([...fields, { id: newId(), label: t("button.newField", { number: fields.length + 1 }), type: "text", required: false }])
                    }
                  >
                    <Plus size={14} /> {t("button.addField")}
                  </Button>
                  {publicSource && fields.length > 0 && <PublicLink source={publicSource} saved={!!initial.form} />}
                </section>
              </>
            )}

            <section>
              <h3 className="mb-2 text-sm font-semibold">{automation?.stepsTitle ?? t("button.steps")}</h3>
              {steps.length === 0 && <p className="mb-2 text-xs text-neutral-500">{t(automation ? "automation.stepsHint" : "button.stepsHint")}</p>}
              <ol ref={stepList} className="space-y-2">
                {steps.map((s, i) => (
                  <li key={i} tabIndex={-1} className={`rounded-lg border border-neutral-200 p-3 dark:border-neutral-700 ${FOCUS_RING}`} data-step={s.type}>
                    <div className="mb-2 flex items-center gap-2">
                      <span className="text-sm font-medium">
                        {i + 1}. {t(`button.step.${s.type}` as MessageKey)}
                      </span>
                      <span className="flex-1" />
                      <IconButton label={t("button.moveUp")} disabled={!canMoveStep(steps, i, -1)} onClick={() => moveStep(i, -1)}>
                        <ArrowUp size={14} />
                      </IconButton>
                      <IconButton label={t("button.moveDown")} disabled={!canMoveStep(steps, i, 1)} onClick={() => moveStep(i, 1)}>
                        <ArrowDown size={14} />
                      </IconButton>
                      <IconButton label={t("button.removeStep")} onClick={() => removeStep(i)}>
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                    <StepEditor
                      step={s}
                      onChange={(ns) => setStep(i, ns)}
                      rowDb={rowDb.data ?? null}
                      pageId={pageId}
                      inAutomation={!!automation}
                      hasRow={!!rowDatabaseId}
                      databaseId={automation?.databaseId ?? rowDatabaseId}
                    />
                  </li>
                ))}
              </ol>
              <div ref={addArea}>
                {adding ? (
                  <div className="mt-2 flex flex-wrap gap-1" data-add-step>
                    {offered.map((type) => (
                      <Button key={type} type="button" variant="ghost" className="border border-neutral-200 dark:border-neutral-700" onClick={() => addStep(type)}>
                        {t(`button.step.${type}` as MessageKey)}
                      </Button>
                    ))}
                  </div>
                ) : (
                  steps.length < 20 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="mt-1"
                      onClick={() => {
                        setAdding(true);
                        focusAdding();
                      }}
                    >
                      <Plus size={14} /> {t("button.addStep")}
                    </Button>
                  )
                )}
              </div>
            </section>
          </div>
          <div className="border-t border-neutral-200 px-4 py-2 sm:px-5 dark:border-neutral-800">
            <div className="mb-2 text-xs text-neutral-500">{t("button.variablesHint")}</div>
            <div className="mb-3 flex max-h-20 flex-wrap gap-1 overflow-y-auto" data-variables>
              {variables.map((v) => (
                <button
                  key={v}
                  type="button"
                  {...inserting(`{{${v}}}`)}
                  className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-700 hover:bg-blue-100 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-blue-950"
                >
                  {v}
                </button>
              ))}
              {!only && (
                <button
                  type="button"
                  title={t("button.formulaVariable")}
                  aria-label={t("button.formulaVariable")}
                  {...inserting(rowDatabaseId ? '{{= dateAdd(prop(""), 1, "weeks")}}' : '{{= dateAdd(today(), 1, "weeks")}}')}
                  className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-700 hover:bg-blue-100 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-blue-950"
                  data-formula-variable
                >
                  ∑ =
                </button>
              )}
            </div>
            <p className="mb-3 -mt-2 text-xs text-neutral-500">{t("button.formulaVariable")}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => void dismiss()}>
                {t("common.cancel")}
              </Button>
              <Button type="button" onClick={() => onSave(withoutEmptyTargets({ ...config, steps }))}>
                {t("common.save")}
              </Button>
            </div>
          </div>
        </InsertContext.Provider>
      </div>
    </div>
  );
}

/** Chosen-people targets left without anyone are dropped when saving. */
function withoutEmptyTargets(config: ButtonConfig): ButtonConfig {
  return {
    ...config,
    steps: config.steps.map((s) => (s.type === "notify" ? { ...s, to: s.to.filter((target) => target.kind !== "users" || target.userIds.length > 0) } : s)),
  };
}

/** Fields where variables make no sense: focusing them forgets the last text field. */
function TemplateFree({ children }: { children: ReactNode }) {
  const { focus } = useContext(InsertContext);
  return <div onFocus={() => focus(() => undefined)}>{children}</div>;
}

function IconButton({ label, children, ...props }: { label: string; children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className="rounded p-1 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"
      {...props}
    >
      {children}
    </button>
  );
}

function FieldEditor({ field, onChange, onRemove }: { field: FormField; onChange: (f: FormField) => void; onRemove: () => void }) {
  return (
    <TemplateFree>
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 p-2 dark:border-neutral-700" data-form-field>
        <input
          className={`${inputClass} min-w-32 flex-1`}
          value={field.label}
          aria-label={t("button.fieldLabel")}
          maxLength={100}
          onChange={(e) => onChange({ ...field, label: e.target.value })}
        />
        <Select value={field.type} aria-label={t("button.fieldType")} onChange={(e) => onChange({ ...field, type: e.target.value as FormField["type"] })}>
          {FORM_FIELD_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`button.fieldType.${type}` as MessageKey)}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" className="accent-blue-600" checked={field.required} onChange={(e) => onChange({ ...field, required: e.target.checked })} />
          {t("button.required")}
        </label>
        <IconButton label={t("button.removeField")} onClick={onRemove}>
          <Trash2 size={14} />
        </IconButton>
        {field.type === "select" && (
          <input
            className={`${inputClass} basis-full`}
            defaultValue={(field.options ?? []).join(", ")}
            placeholder={t("button.optionsPlaceholder")}
            aria-label={t("button.options")}
            onChange={(e) =>
              onChange({
                ...field,
                options: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        )}
      </div>
    </TemplateFree>
  );
}

function useDatabases() {
  return useQuery({ queryKey: ["databases"], queryFn: async () => (await api<{ databases: DatabaseSummary[] }>("/databases")).databases });
}

function StepEditor({
  step,
  onChange,
  rowDb,
  pageId,
  inAutomation,
  hasRow,
  databaseId,
}: {
  step: ButtonStep;
  onChange: (s: ButtonStep) => void;
  rowDb: DatabaseData | null;
  pageId: string | null;
  /** Inside an automation, which runs as its author ("me"); a button runs as whoever clicks it. */
  inAutomation: boolean;
  /** The steps have a current row (a button column, a button in a row's page, an automation on rows). */
  hasRow: boolean;
  /** The database of the automation or of the row, if any. */
  databaseId: string | null;
}) {
  const databases = useDatabases();
  const templates = useQuery({ queryKey: ["page-templates"], queryFn: async () => (await api<{ pages: PageSummary[] }>("/pages/templates")).pages });
  const target = useQuery({
    queryKey: ["database", step.type === "add_row" ? step.databaseId : null],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${(step as { databaseId: string }).databaseId}`)).database,
    enabled: step.type === "add_row" && !!step.databaseId,
  });
  const field = (label: string, input: ReactNode) => (
    <label className="block text-sm">
      <span className="mb-0.5 block text-xs text-neutral-500">{label}</span>
      {input}
    </label>
  );
  const openBox = (checked: boolean, set: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="accent-blue-600" checked={checked} onChange={(e) => set(e.target.checked)} />
      {t("button.openAfter")}
    </label>
  );

  switch (step.type) {
    case "add_row":
      return (
        <div className="space-y-2">
          <TemplateFree>
            {field(
              t("button.database"),
              <Select className="w-full" value={step.databaseId} onChange={(e) => onChange({ ...step, databaseId: e.target.value, values: {} })}>
                <option value="">—</option>
                {(databases.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.icon && <>{pageIcon(d.icon)} </>}
                    {d.title || t("common.untitled")}
                  </option>
                ))}
              </Select>,
            )}
          </TemplateFree>
          {target.data && <ColumnValues properties={target.data.properties} values={step.values} onChange={(values) => onChange({ ...step, values })} />}
          {field(
            t("button.content"),
            <TemplateInput multiline label={t("button.content")} value={step.content ?? ""} onChange={(content) => onChange({ ...step, content })} />,
          )}
          {openBox(step.open, (open) => onChange({ ...step, open }))}
        </div>
      );
    case "update_row":
      return rowDb ? (
        <ColumnValues properties={rowDb.properties} values={step.values} onChange={(values) => onChange({ ...step, values })} />
      ) : (
        <p className="text-xs text-amber-700 dark:text-amber-400">{t(inAutomation && !hasRow ? "automation.scheduleNoRow" : "button.noRowHint")}</p>
      );
    case "create_page":
      return (
        <div className="space-y-2">
          <TemplateFree>
            {field(
              t("button.parent"),
              <PagePicker value={step.parentId} emptyLabel={pageId ? t("button.thisPage") : "—"} onChange={(parentId) => onChange({ ...step, parentId })} />,
            )}
            {field(
              t("button.template"),
              <Select className="w-full" value={step.templateId ?? ""} onChange={(e) => onChange({ ...step, templateId: e.target.value || null })}>
                <option value="">{t("button.noTemplate")}</option>
                {(templates.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.icon && <>{pageIcon(p.icon)} </>}
                    {p.title || t("common.untitled")}
                  </option>
                ))}
              </Select>,
            )}
          </TemplateFree>
          {field(t("button.pageTitle"), <TemplateInput label={t("button.pageTitle")} value={step.title} onChange={(title) => onChange({ ...step, title })} />)}
          {field(
            t("button.content"),
            <TemplateInput multiline label={t("button.content")} value={step.content ?? ""} onChange={(content) => onChange({ ...step, content })} />,
          )}
          {openBox(step.open, (open) => onChange({ ...step, open }))}
        </div>
      );
    case "open": {
      const pagePath = /^\/page\/([\w-]+)$/.exec(step.url)?.[1] ?? null;
      return (
        <div className="space-y-2">
          <TemplateFree>
            {field(t("button.openPage"), <PagePicker value={pagePath} emptyLabel="—" onChange={(id) => onChange({ ...step, url: id ? `/page/${id}` : "" })} />)}
          </TemplateFree>
          {field(
            t("button.orLink"),
            <TemplateInput
              label={t("button.orLink")}
              placeholder="https://… {{created.url}}"
              value={pagePath ? "" : step.url}
              onChange={(url) => onChange({ ...step, url })}
            />,
          )}
        </div>
      );
    }
    case "notify":
      return (
        <div className="space-y-2">
          <NotifyTargets step={step} onChange={onChange} rowDb={rowDb} inAutomation={inAutomation} />
          {field(
            t("button.notifyTitle"),
            <TemplateInput label={t("button.notifyTitle")} value={step.title} onChange={(title) => onChange({ ...step, title: title.slice(0, NOTIFY_TITLE_MAX) })} />,
          )}
          {field(
            t("button.notifyBody"),
            <TemplateInput
              multiline
              label={t("button.notifyBody")}
              value={step.body ?? ""}
              onChange={(body) => onChange({ ...step, body: body.slice(0, NOTIFY_BODY_MAX) || undefined })}
            />,
          )}
          <p className="text-xs text-neutral-500">{t("button.notifyHint")}</p>
        </div>
      );
    case "append_page":
      return (
        <div className="space-y-2">
          <TemplateFree>
            {field(
              t("button.appendTarget"),
              <PagePicker value={step.pageId} emptyLabel={pageId || hasRow ? t("button.thisPage") : "—"} onChange={(id) => onChange({ ...step, pageId: id })} />,
            )}
          </TemplateFree>
          {field(
            t("button.appendContent"),
            <TemplateInput multiline label={t("button.appendContent")} value={step.content} onChange={(content) => onChange({ ...step, content })} />,
          )}
        </div>
      );
    case "webhook":
      return (
        <div className="space-y-2">
          {field(
            t("button.webhookUrl"),
            <TemplateInput label={t("button.webhookUrl")} placeholder="https://" value={step.url} onChange={(url) => onChange({ ...step, url })} />,
          )}
          <WebhookPolicy />
          {field(
            t("button.webhookBody"),
            <TemplateInput
              multiline
              label={t("button.webhookBody")}
              placeholder={t("button.webhookBodyPlaceholder")}
              value={step.body ?? ""}
              onChange={(body) => onChange({ ...step, body })}
            />,
          )}
        </div>
      );
    case "ai":
      return (
        <AiStepEditor
          step={step}
          onChange={onChange}
          databaseId={databaseId}
          rowDb={rowDb}
          hasRow={hasRow}
          databases={databases.data ?? []}
          plain={(children) => <TemplateFree>{children}</TemplateFree>}
          instructions={
            <TemplateInput
              multiline
              only={AI_INSTRUCTION_VARIABLES}
              label={t("automation.aiInstructions")}
              value={step.instructions}
              onChange={(instructions) => onChange({ ...step, instructions: instructions.slice(0, AI_STEP_INSTRUCTIONS_MAX) })}
            />
          }
          columnValues={(database, values, change) => <ColumnValues properties={database.properties} values={values} onChange={change} />}
        />
      );
  }
}

type NotifyStep = Extract<ButtonStep, { type: "notify" }>;

/**
 * Who a notify step tells: the people in a column of the row, chosen people, or (in an automation) its author. A
 * button runs as whoever clicks it, and nobody is told about their own click: "me" is offered in automations only.
 */
function NotifyTargets({
  step,
  onChange,
  rowDb,
  inAutomation,
}: {
  step: NotifyStep;
  onChange: (s: ButtonStep) => void;
  rowDb: DatabaseData | null;
  inAutomation: boolean;
}) {
  const directory = useUserDirectory();
  const columns = peopleColumns(rowDb);
  const setTarget = (i: number, target: NotifyTarget) => onChange({ ...step, to: step.to.map((x, k) => (k === i ? target : x)) });
  const ofKind = (kind: NotifyTarget["kind"]): NotifyTarget =>
    kind === "people" ? { kind, propertyId: columns[0]?.id ?? "", fallback: "none" } : kind === "users" ? { kind, userIds: [] } : { kind };
  const nameOf = (id: string) => directory.data?.find((u) => u.id === id)?.name ?? id.slice(0, 8);
  return (
    <TemplateFree>
      <div className="space-y-2" data-notify-targets>
        <span className="block text-xs text-neutral-500">{t("button.notifyTarget")}</span>
        {step.to.map((target, i) => (
          <div key={i} className="space-y-1.5 rounded-md bg-neutral-50 p-2 dark:bg-neutral-800/50" data-notify-target={target.kind}>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={target.kind}
                aria-label={t("button.notifyTarget")}
                onChange={(e) => setTarget(i, ofKind(e.target.value as NotifyTarget["kind"]))}
              >
                {(inAutomation || target.kind === "runner") && <option value="runner">{t("button.notifyRunner")}</option>}
                <option value="people">{t("button.notifyPeople")}</option>
                <option value="users">{t("button.notifyUsers")}</option>
              </Select>
              {target.kind === "people" &&
                (columns.length ? (
                  <Select
                    value={target.propertyId}
                    aria-label={t("automation.column")}
                    onChange={(e) => setTarget(i, { ...target, propertyId: e.target.value })}
                  >
                    {!columns.some((c) => c.id === target.propertyId) && <option value={target.propertyId}>—</option>}
                    {columns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <span className="text-xs text-amber-700 dark:text-amber-400">{t(rowDb ? "button.notifyNoPeopleColumn" : "button.noRowHint")}</span>
                ))}
              <span className="flex-1" />
              {step.to.length > 1 && (
                <IconButton label={t("button.notifyRemoveTarget")} onClick={() => onChange({ ...step, to: step.to.filter((_, k) => k !== i) })}>
                  <Trash2 size={14} />
                </IconButton>
              )}
            </div>
            {target.kind === "people" && inAutomation && (
              <label className="flex flex-wrap items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                {t("button.notifyColumnEmpty")}
                <Select
                  value={target.fallback}
                  aria-label={t("button.notifyColumnEmpty")}
                  onChange={(e) => setTarget(i, { ...target, fallback: e.target.value as "runner" | "none" })}
                >
                  <option value="none">{t("button.notifyFallbackNone")}</option>
                  <option value="runner">{t("button.notifyFallbackRunner")}</option>
                </Select>
              </label>
            )}
            {target.kind === "users" && (
              <div className="space-y-1.5">
                {target.userIds.length > 0 && (
                  <ul className="flex flex-wrap gap-1" data-notify-users>
                    {target.userIds.map((id) => (
                      <li key={id} className="flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-sm dark:bg-neutral-900">
                        {nameOf(id)}
                        <button
                          type="button"
                          className="text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                          aria-label={t("button.clear")}
                          title={t("button.clear")}
                          onClick={() => setTarget(i, { ...target, userIds: target.userIds.filter((x) => x !== id) })}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {target.userIds.length < NOTIFY_RECIPIENTS_MAX && (
                  <div className="flex">
                    <PersonChooser
                      candidates={directory.data ?? []}
                      excluded={new Set(target.userIds)}
                      value=""
                      placeholder={t("button.notifyPickPerson")}
                      onChange={(id) => id && setTarget(i, { ...target, userIds: [...target.userIds, id] })}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {step.to.length < NOTIFY_TARGETS_MAX && (
          <Button type="button" variant="ghost" onClick={() => onChange({ ...step, to: [...step.to, ofKind(columns.length ? "people" : "users")] })}>
            <Plus size={14} /> {t("button.notifyAddTarget")}
          </Button>
        )}
      </div>
    </TemplateFree>
  );
}

const VALUE_HINTS: Partial<Record<DatabaseProperty["type"], MessageKey>> = {
  date: "button.hint.date",
  checkbox: "button.hint.checkbox",
  select: "button.hint.select",
  status: "button.hint.select",
  multi_select: "button.hint.multiSelect",
  person: "button.hint.person",
  relation: "button.hint.relation",
};

/** A text per column: what the step writes there (empty leaves the cell as it is). */
export function ColumnValues({
  properties,
  values,
  onChange,
}: {
  properties: DatabaseProperty[];
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
}) {
  const editable = properties.filter((p) => !COMPUTED_TYPES.includes(p.type) && p.type !== "file");
  return (
    <div className="space-y-1.5" data-column-values>
      {editable.map((p) => {
        const hint = VALUE_HINTS[p.type];
        const options = p.config.options?.map((o) => o.name).join(", ");
        const value = values[p.id] ?? "";
        // A step may name an option by its id, as templates do (renaming the option changes nothing): shown by its name.
        const shown = p.config.options?.find((o) => o.id === value)?.name ?? value;
        return (
          <div key={p.id} className="flex items-start gap-2">
            <span className="flex w-28 shrink-0 items-center gap-1 truncate pt-1.5 text-xs text-neutral-600 sm:w-36 dark:text-neutral-400">
              <PropertyIcon type={p.type} size={12} /> <span className="truncate">{p.name}</span>
            </span>
            <div className="min-w-0 flex-1">
              <TemplateInput
                label={p.name}
                value={shown}
                placeholder={hint ? `${t(hint)}${options ? ` : ${options}` : ""}` : undefined}
                onChange={(v) => {
                  const next = { ...values };
                  if (v) next[p.id] = v;
                  else delete next[p.id];
                  onChange(next);
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Picks a page by searching for it. */
export function PagePicker({ value, onChange, emptyLabel }: { value: string | null; onChange: (id: string | null) => void; emptyLabel: string }) {
  const [query, setQuery] = useState("");
  const current = useQuery({
    queryKey: ["page", value],
    queryFn: async () => (await api<{ page: { id: string; title: string; icon: string | null } }>(`/pages/${value}`)).page,
    enabled: !!value,
  });
  const results = useQuery({
    queryKey: ["page-picker", query],
    queryFn: async () => (await api<{ results: SearchResult[] }>(`/search?q=${encodeURIComponent(query)}&limit=8`)).results.filter((r) => r.kind !== "row"),
    enabled: query.trim().length > 0,
  });
  return (
    <div className="space-y-1" data-page-picker>
      <div className="flex items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">
          {value ? (
            <>
              {current.data?.icon && <>{pageIcon(current.data.icon)} </>}
              {current.data?.title || t("common.untitled")}
            </>
          ) : (
            <span className="text-neutral-500">{emptyLabel}</span>
          )}
        </span>
        {value && (
          <button type="button" className="text-xs text-neutral-500 hover:underline" onClick={() => onChange(null)}>
            {t("button.clear")}
          </button>
        )}
      </div>
      <input
        className={inputClass}
        value={query}
        placeholder={t("button.searchPage")}
        aria-label={t("button.searchPage")}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query && (results.data ?? []).length > 0 && (
        <ul className="rounded-md border border-neutral-200 dark:border-neutral-700">
          {results.data!.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="block w-full truncate px-2 py-1 text-left text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  onChange(r.id);
                  setQuery("");
                }}
              >
                {r.icon && <>{pageIcon(r.icon)} </>}
                {r.title || t("common.untitled")}
                {r.path.length > 0 && <span className="ml-1 text-xs text-neutral-500">· {r.path.join(" / ")}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface PublicFormLink {
  token: string;
  url: string;
  hasPassword: boolean;
  expiresAt: string | null;
  expired: boolean;
}

/** The public link of a button's form: made, copied, protected and removed here. */
function PublicLink({ source, saved }: { source: { pageId: string; blockId: string }; saved: boolean }) {
  const key = ["button-public-link", source.pageId, source.blockId];
  const qc = useQueryClient();
  const link = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await api<{ link: PublicFormLink | null }>(`/buttons/public-link?pageId=${source.pageId}&blockId=${encodeURIComponent(source.blockId)}`)).link,
    enabled: saved,
  });
  const protect = async (input: PublicLinkProtectionInput) => {
    const res = await api<{ link: PublicFormLink }>("/buttons/public-link", { method: "PUT", body: { ...source, ...input } });
    qc.setQueryData(key, res.link);
  };
  const [error, setError] = useState<unknown>(null);
  const change = async (method: "PUT" | "DELETE") => {
    setError(null);
    try {
      const res = await api<{ link?: PublicFormLink | null }>("/buttons/public-link", { method, body: source });
      qc.setQueryData(key, res.link ?? null);
    } catch (err) {
      setError(err);
    }
  };
  return (
    <TemplateFree>
      <div className="mt-2 space-y-1.5 rounded-lg bg-neutral-50 p-2 text-sm dark:bg-neutral-800/50" data-public-form>
        <div className="font-medium">{t("button.publicLink")}</div>
        <p className="text-xs text-neutral-500">{t("button.publicLinkHint")}</p>
        {!saved ? (
          <p className="text-xs text-amber-700 dark:text-amber-400">{t("button.publicSaveFirst")}</p>
        ) : link.data ? (
          <>
            <div className={`flex flex-wrap items-center gap-2 ${link.data.expired ? "opacity-50" : ""}`}>
              <input
                readOnly
                value={link.data.url}
                onFocus={(e) => e.target.select()}
                className={`${inputClass} min-w-0 flex-1 font-mono text-xs`}
                data-public-form-url
              />
              <Button type="button" variant="ghost" onClick={() => void copyText(link.data!.url)}>
                {t("tokens.copy")}
              </Button>
              <Button type="button" variant="danger" onClick={() => void change("DELETE")}>
                {t("button.publicRemove")}
              </Button>
            </div>
            <LinkProtection value={link.data} onChange={protect} />
          </>
        ) : (
          link.isSuccess && (
            <Button type="button" variant="ghost" className="border border-neutral-200 dark:border-neutral-700" onClick={() => void change("PUT")}>
              {t("button.publicCreate")}
            </Button>
          )
        )}
        <ErrorText error={error} />
      </div>
    </TemplateFree>
  );
}

/** Tells whoever writes a webhook step whether the server's local network may be called (an administrator's choice). */
function WebhookPolicy() {
  const policy = useQuery({
    queryKey: ["webhook-policy"],
    queryFn: () => api<{ enabled: boolean; privateNetworks: boolean }>("/buttons/webhook-policy"),
    staleTime: 60_000,
  });
  if (!policy.data) return null;
  if (!policy.data.enabled)
    return (
      <p className="text-xs text-amber-700 dark:text-amber-400" data-webhooks-off>
        {t("button.webhookPolicyOff")}
      </p>
    );
  return <p className="text-xs text-neutral-500">{t(policy.data.privateNetworks ? "button.webhookPolicyAllowed" : "button.webhookPolicyBlocked")}</p>;
}

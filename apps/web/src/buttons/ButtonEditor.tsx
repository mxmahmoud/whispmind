import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  BUTTON_COLORS,
  FORM_FIELD_TYPES,
  t,
  type ButtonConfig,
  type ButtonStep,
  type DatabaseData,
  type FormField,
  type MessageKey,
  type PublicLinkProtectionInput,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { Button, ErrorText, pressedBeside, Select, useClosing } from "../components/ui";
import { BUTTON_STYLES } from "./ButtonAction";
import { copyText, randomId } from "../lib/browser";
import { askConfirm } from "../lib/confirm";
import { useDialogFocus } from "../lib/dialogFocus";
import { LinkProtection } from "../components/LinkProtection";
import { fieldVariables, formulaExample, InsertContext, TemplateFree, useInsertTarget, variableNames } from "./InsertVariable";
import { IconButton, inputClass, StepsEditor } from "./StepsEditor";

// The pickers of the steps, for the dialogs that use them on their own.
export { ColumnValues, PagePicker } from "./StepsEditor";

const newId = () => randomId().slice(0, 8);

/**
 * What is written in the editor, to tell whether something was changed: the order of the keys doesn't count, and a
 * setting left empty is the same as one never filled in.
 */
export const written = (value: unknown) =>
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
  variables = "footer",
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
  /** How variables are offered: listed under the steps, or by a button at each field. */
  variables?: "footer" | "button";
}) {
  const [config, setConfig] = useState<ButtonConfig>(initial);
  const steps = automation ? automation.steps : config.steps;
  const setSteps = automation ? automation.setSteps : (change: (steps: ButtonStep[]) => ButtonStep[]) => setConfig((c) => ({ ...c, steps: change(c.steps) }));
  const rowDb = useQuery({
    queryKey: ["database", rowDatabaseId],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${rowDatabaseId}`)).database,
    enabled: !!rowDatabaseId,
  });
  const fields = config.form?.fields ?? [];
  const names = variableNames({
    steps,
    hasRow: !!rowDatabaseId,
    properties: rowDb.data?.properties,
    formLabels: fields.map((f) => f.label),
    extra: automation?.variables,
  });
  const formula = formulaExample(!!rowDatabaseId);
  const insertTarget = useInsertTarget(variables === "button" ? { names, formula } : null);
  /** Inserts a text: as the mouse goes down, so that the field keeps the focus, or by a key (a click without a mouse). */
  const inserting = (text: string) => ({
    onMouseDown: (e: MouseEvent) => {
      e.preventDefault();
      insertTarget.insert(text);
    },
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) insertTarget.insert(text);
    },
  });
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
        <InsertContext.Provider value={insertTarget}>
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
              <StepsEditor
                steps={steps}
                onChange={(next) => setSteps(() => next)}
                data={rowDb.data ?? null}
                automation={!!automation}
                hasRow={!!rowDatabaseId}
                pageId={pageId}
                databaseId={automation?.databaseId ?? rowDatabaseId}
              />
            </section>
          </div>
          <div className="border-t border-neutral-200 px-4 py-2 sm:px-5 dark:border-neutral-800">
            {variables === "footer" && (
              <>
                <div className="mb-2 text-xs text-neutral-500">{t("button.variablesHint")}</div>
                <div className="mb-3 flex max-h-20 flex-wrap gap-1 overflow-y-auto" data-variables>
                  {fieldVariables(names, insertTarget.only, insertTarget.extra).map((v) => (
                    <button
                      key={v}
                      type="button"
                      {...inserting(`{{${v}}}`)}
                      className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-700 hover:bg-blue-100 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-blue-950"
                    >
                      {v}
                    </button>
                  ))}
                  {!insertTarget.only && (
                    <button
                      type="button"
                      title={t("button.formulaVariable")}
                      aria-label={t("button.formulaVariable")}
                      {...inserting(formula)}
                      className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-700 hover:bg-blue-100 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-blue-950"
                      data-formula-variable
                    >
                      ∑ =
                    </button>
                  )}
                </div>
                <p className="mb-3 -mt-2 text-xs text-neutral-500">{t("button.formulaVariable")}</p>
              </>
            )}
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

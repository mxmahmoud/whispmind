import { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  BUTTON_COLORS,
  BUTTON_LABEL_MAX,
  BUTTON_LAYOUTS,
  buttonConfigSchema,
  FORM_FIELD_TYPES,
  t,
  variableAlone,
  type ButtonConfig,
  type ButtonLayout,
  type ButtonStep,
  type DatabaseData,
  type FormField,
  type MessageKey,
  type PublicLinkProtectionInput,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { LineWithHelp, WithHelp } from "../components/HelpSign";
import { Button, ErrorText, pressedBeside, Select, useClosing } from "../components/ui";
import { BUTTON_STYLES } from "./ButtonAction";
import { readButtonConfig, type ButtonReading } from "./buttonConfig";
import { ChoiceSettings, fieldOfType, useSourceKinds, withFreshChoices } from "./ChoiceSettings";
import { copyText, randomId } from "../lib/browser";
import { askConfirm, showAlert } from "../lib/confirm";
import { useDialogFocus } from "../lib/dialogFocus";
import { useSession } from "../lib/session";
import { LinkProtection } from "../components/LinkProtection";
import { VariableFields, variableNames } from "./InsertVariable";
import { IconButton, inputClass, StepsEditor } from "./StepsEditor";
import { answeredBy, callAnswers, renameAnswers } from "./values";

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
 * Asked before the settings of a button are opened: whether the person goes on when saving them here would lose a part of them. An older,
 * unfinished button can't be read either, so there is always a way on.
 */
export const mayEditButton = async (reading: ButtonReading): Promise<boolean> =>
  reading === "fine" || askConfirm(t(reading === "unreadable" ? "button.unreadableEdit" : "button.moreEdit"), { danger: true, confirmLabel: t("button.editAnyway") });

/**
 * Settings of a button: its label and color, an optional form, and its steps. `rowDatabaseId` is the database of
 * the current row, when the button has one (a button column, or a button in a row's page).
 */
export function ButtonEditor({
  initial,
  stored,
  readStored,
  rowDatabaseId,
  pageId,
  onSave,
  onClose,
  defaultLabel,
  publicSource,
  automation,
}: {
  initial: ButtonConfig;
  /** The settings as they are stored, whatever version wrote them, and as they change while the editor is open. */
  stored?: unknown;
  /** Asks the server for them, where `stored` can be a while behind. */
  readStored?: () => Promise<unknown>;
  rowDatabaseId: string | null;
  pageId: string | null;
  onSave: (config: ButtonConfig) => void;
  onClose: () => void;
  defaultLabel: string;
  /** For a button in a page: its form may get a public link, and it may stand beside other buttons. */
  publicSource?: PublicSource;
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
  const rowDb = useQuery({
    queryKey: ["database", rowDatabaseId],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${rowDatabaseId}`)).database,
    enabled: !!rowDatabaseId,
  });
  const fields = config.form?.fields ?? [];
  const sources = useSourceKinds(fields);
  const fileQuestions = fields.filter((f) => f.type === "file" && f.label.trim() && !/[{}]/.test(f.label) && answeredBy(fields, f.label) === f).map((f) => f.label.trim());
  const names = variableNames({
    steps,
    hasRow: !!rowDatabaseId,
    clicked: !automation,
    properties: rowDb.data?.properties,
    role: rowDb.data?.role,
    formLabels: fields.map((f) => f.label),
    extra: automation?.variables,
  });
  /** The usual position isn't written down: a button that never had another stays stored as it was. */
  const setLayout = ({ layout: _before, ...others }: ButtonConfig, layout: ButtonLayout) => setConfig(layout === "line" ? others : { ...others, layout });
  const setFields = (f: FormField[]) => setConfig((c) => ({ ...c, form: f.length ? { title: c.form?.title ?? "", fields: f } : null }));

  /** What the steps call the answer of each field, by its id: its last name that they can hold; null when they mean another field by it. */
  const answers = useRef(new Map<string, string | null>());
  for (const f of fields) if (!answers.current.has(f.id)) answers.current.set(f.id, answeredBy(fields, f.label) === f ? f.label.trim() : null);
  /** Once fields of the form have got other names, the steps go by those. Gives the steps as they are then. */
  const followNames = (): ButtonStep[] => {
    const was = answers.current;
    const is = (answers.current = callAnswers(fields, was));
    const next = renameAnswers(steps, was, is);
    if (next !== steps) setSteps((now) => renameAnswers(now, was, is));
    return next;
  };
  const addField = () => {
    // Neither the name of another field, nor one that a step still uses for a field taken away.
    const used = JSON.stringify(steps).toLowerCase();
    let number = 1;
    let label = "";
    do label = t("button.newField", { number: number++ });
    while (answeredBy(fields, label) || used.includes(`form.${label}`.toLowerCase()));
    setFields([...fields, { id: newId(), label, type: "text", required: false }]);
  };

  // As it was when the settings were opened: somebody else may change the button meanwhile, which isn't shown here.
  const [asOpened] = useState(initial);
  const qc = useQueryClient();
  const [storedThen] = useState(() => JSON.stringify(stored));
  /**
   * Whether to write over what is stored by now. Asked when somebody gave the button settings meanwhile that this version of the app would
   * drop: when the editor was opened (mayEditButton), nobody could know of them.
   */
  const mayReplace = async (): Promise<boolean> => {
    const is = readStored ? await readStored() : stored;
    if (readButtonConfig(is).reading === "fine" || JSON.stringify(is) === storedThen) return true;
    return askConfirm(t("button.changedMeanwhile"), { danger: true, confirmLabel: t("button.saveAnyway") });
  };
  /** The server is being asked, or the person: another press on Save is none. */
  const saving = useRef(false);
  const save = async () => {
    const button = withFreshChoices(qc, withoutEmptyTargets({ ...config, steps: followNames() }));
    const missing = unfinished(button);
    if (missing) return void showAlert(missing);
    if (saving.current) return;
    saving.current = true;
    const may = await mayReplace().finally(() => (saving.current = false));
    // Taken off the page meanwhile, there is no button left to save.
    if (!may || !dialog.current) return;
    onSave(button);
    if (publicSource && button.form) void publishOwn(qc, publicSource, button, asOpened);
  };
  /** Has the button's public form run it as it is written here, with one's own rights. What isn't saved yet is saved then. */
  const publish = async () => {
    const changed = now !== opened;
    const asWritten = withoutEmptyTargets({ ...config, steps: followNames() });
    // Published as it is stored, where nothing of it is saved.
    const button = changed ? withFreshChoices(qc, asWritten) : asWritten;
    const missing = unfinished(button);
    if (missing) throw new Error(missing);
    if (changed && !(await mayReplace())) return;
    await putPublicForm(qc, publicSource!, { config: button });
    if (changed) onSave(button);
  };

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
        <VariableFields names={names} formula>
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
                      maxLength={BUTTON_LABEL_MAX}
                      onChange={(e) => setConfig({ ...config, label: e.target.value })}
                    />
                  </label>
                  {publicSource && (
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium">{t("button.layout")}</span>
                      <Select value={config.layout ?? "line"} onChange={(e) => setLayout(config, e.target.value as ButtonLayout)} data-button-position>
                        {BUTTON_LAYOUTS.map((layout) => (
                          <option key={layout} value={layout}>
                            {t(`button.layout.${layout}` as MessageKey)}
                          </option>
                        ))}
                      </Select>
                    </label>
                  )}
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
                  <WithHelp about={t("button.form")} more={t("button.formHint")} className="mb-2">
                    <h3 className="text-sm font-semibold">{t("button.form")}</h3>
                  </WithHelp>
                  {config.form && (
                    <input
                      className={`${inputClass} mb-2`}
                      value={config.form.title}
                      placeholder={t("button.formTitle")}
                      aria-label={t("button.formTitle")}
                      onChange={(e) => setConfig({ ...config, form: { ...config.form!, title: e.target.value } })}
                    />
                  )}
                  <div className="space-y-2">
                    {fields.map((f, i) => (
                      <FieldEditor
                        key={f.id}
                        field={f}
                        onLeave={followNames}
                        onChange={(nf) => setFields(fields.map((x, k) => (k === i ? nf : x)))}
                        onRemove={() => setFields(fields.filter((_, k) => k !== i))}
                      />
                    ))}
                  </div>
                  <Button type="button" variant="ghost" className="mt-1" onClick={addField}>
                    <Plus size={14} /> {t("button.addField")}
                  </Button>
                  {publicSource && fields.length > 0 && (
                    <PublicLink source={publicSource} saved={!!asOpened.form} opened={asOpened} publish={publish} asks={fields.map((f) => f.type)} chooses={sources} />
                  )}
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
                fileQuestions={fileQuestions}
              />
            </section>
          </div>
          <div className="border-t border-neutral-200 px-4 py-2 sm:px-5 dark:border-neutral-800">
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => void dismiss()}>
                {t("common.cancel")}
              </Button>
              <Button type="button" onClick={() => void save()}>
                {t("common.save")}
              </Button>
            </div>
          </div>
        </VariableFields>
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

/** The place among the fields of the first question for files that is no column's value in a step that adds a row; -1 when there is none. */
function untakenFiles({ form, steps }: ButtonConfig): number {
  const fields = form?.fields ?? [];
  const texts = steps.flatMap((s) => (s.type === "add_row" ? Object.values(s.values) : []));
  const taken = texts.map((text) => /^form\.(.+)$/is.exec(variableAlone(text) ?? "")?.[1]).map((name) => name && answeredBy(fields, name));
  return fields.findIndex((f) => f.type === "file" && !taken.includes(f));
}

/** What a button still lacks, such as somebody to notify: stored without it, it couldn't be read again and would look empty. */
function unfinished(config: ButtonConfig): string | null {
  const issue = buttonConfigSchema.safeParse(config).error?.issues[0];
  if (!issue) {
    const lost = untakenFiles(config);
    return lost < 0 ? null : t("button.unfinishedFile", { number: lost + 1 });
  }
  const [part, at, of] = issue.path;
  const step = part === "steps" && typeof at === "number" ? config.steps[at] : undefined;
  if (step) return t("button.unfinishedStep", { number: Number(at) + 1, name: t(`button.step.${step.type}` as MessageKey) });
  if (part === "form" && typeof of === "number" && issue.path[3] === "source") return t("button.unfinishedChoices", { number: of + 1 });
  return part === "form" && typeof of === "number" ? t("button.unfinishedField", { number: of + 1 }) : issue.message;
}

function FieldEditor({
  field,
  onChange,
  onLeave,
  onRemove,
}: {
  field: FormField;
  onChange: (f: FormField) => void;
  /** Its name has been typed. */
  onLeave: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 p-2 dark:border-neutral-700" data-form-field>
      <input
        className={`${inputClass} min-w-32 flex-1`}
        value={field.label}
        aria-label={t("button.fieldLabel")}
        maxLength={100}
        onChange={(e) => onChange({ ...field, label: e.target.value })}
        onBlur={onLeave}
      />
      <Select value={field.type} aria-label={t("button.fieldType")} onChange={(e) => onChange(fieldOfType(field, e.target.value as FormField["type"]))}>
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
      <ChoiceSettings field={field} onChange={onChange} />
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

/** A button's public form, as the server tells those who may edit the page. */
interface PublicForm {
  link: PublicFormLink | null;
  /** Whether the answers run with one's own rights, as one published it. Else `author` did (null: a guest isn't told who). */
  mine?: boolean;
  author?: string | null;
  /** It takes no answers until somebody publishes it. */
  closed?: boolean;
  /** The button was changed since it was published: visitors get what was published. */
  changed?: boolean;
}

type PublicSource = { pageId: string; blockId: string };

const publicForm = (source: PublicSource) => ({
  queryKey: ["button-public-form", source.pageId, source.blockId],
  queryFn: () => api<PublicForm>(`/buttons/public-link?pageId=${source.pageId}&blockId=${encodeURIComponent(source.blockId)}`),
});

/** Makes the link, or changes the one that is shown: when somebody has taken that away meanwhile, the server makes no other. */
const putPublicForm = async (qc: QueryClient, source: PublicSource, body: object) => {
  const shown = qc.getQueryData<PublicForm>(publicForm(source).queryKey)?.link;
  const form = await api<PublicForm>("/buttons/public-link", { method: "PUT", body: { ...source, ...(shown ? { token: shown.token } : {}), ...body } });
  qc.setQueryData(publicForm(source).queryKey, form);
};

/**
 * A saved button's public form runs its new questions and steps when it is one's own, and ran the button as it was when its settings
 * were `opened`. The server sees to both: saving neither takes somebody else's form over, nor publishes what somebody else changed.
 * When the link was taken away meanwhile, it answers that there is none, and that is all: the form is meant to be closed.
 */
async function publishOwn(qc: QueryClient, source: PublicSource, config: ButtonConfig, opened: ButtonConfig) {
  // Not known without a connection: the next time the settings are open, they say that the button changed.
  const form = await qc.ensureQueryData(publicForm(source)).catch(() => null);
  if (!form?.link || !form.mine) return;
  try {
    await putPublicForm(qc, source, { config, after: opened });
  } catch {
    void qc.invalidateQueries({ queryKey: publicForm(source).queryKey });
    await showAlert(t("button.publicNotPublished"));
  }
}

/**
 * The public link of a button's form: made, copied, protected and removed here, and published again once the button changed.
 * `opened`: the button as it was when its settings were opened. `publish` has the form run the button as it is written here. `asks`: the
 * kinds of its questions, of which only people with an account are asked those about a person and those for files. `chooses`: what its
 * questions take from columns.
 */
function PublicLink({
  source,
  saved,
  opened,
  publish,
  asks,
  chooses,
}: {
  source: PublicSource;
  saved: boolean;
  opened: ButtonConfig;
  publish: () => Promise<void>;
  asks: FormField["type"][];
  chooses: { options: boolean; rows: boolean };
}) {
  const qc = useQueryClient();
  const guest = useSession().user?.role === "guest";
  const form = useQuery({ ...publicForm(source), enabled: saved });
  const [error, setError] = useState<unknown>(null);
  const attempt = async (act: () => Promise<unknown>) => {
    setError(null);
    try {
      await act();
    } catch (err) {
      setError(err);
    }
  };
  const remove = async () => {
    await api("/buttons/public-link", { method: "DELETE", body: source });
    qc.setQueryData<PublicForm>(publicForm(source).queryKey, { link: null });
  };
  const { link, mine = true, author, closed, changed } = form.data ?? { link: null };
  // Guests publish nothing: they are only told that what they change here isn't what visitors get.
  if (guest)
    return link ? (
      <p className="mt-2 text-xs text-neutral-500" data-public-form>
        {t("button.publicKept")}
      </p>
    ) : null;
  return (
    <div className="mt-2 space-y-1.5 rounded-lg bg-neutral-50 p-2 text-sm dark:bg-neutral-800/50" data-public-form>
      <WithHelp about={t("button.publicLink")} more={mine || closed ? t("button.publicLinkHint") : t("button.publicRunsAs", { name: author ?? "" })}>
        <span className="font-medium">{t("button.publicLink")}</span>
      </WithHelp>
      <p className="text-xs text-neutral-500">{mine || closed ? t("button.publicLinkLine") : t("button.publicRunsAsLine", { name: author ?? "" })}</p>
      {asks.includes("person") && (
        <p className="text-xs text-neutral-500" data-public-form-people>
          {t("button.publicNoPeople")}
        </p>
      )}
      {asks.includes("file") && (
        <p className="text-xs text-neutral-500" data-public-form-files>
          {t("button.publicNoFiles")}
        </p>
      )}
      {chooses.options && <p className="text-xs text-neutral-500">{t("button.publicLiveChoices")}</p>}
      {chooses.rows && <p className="text-xs text-amber-700 dark:text-amber-400">{t("button.publicNoRows")}</p>}
      {!saved ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">{t("button.publicSaveFirst")}</p>
      ) : link ? (
        <>
          <div className={`flex flex-wrap items-center gap-2 ${link.expired || closed ? "opacity-50" : ""}`}>
            <input
              readOnly
              value={link.url}
              onFocus={(e) => e.target.select()}
              className={`${inputClass} min-w-0 flex-1 font-mono text-xs`}
              data-public-form-url
            />
            <Button type="button" variant="ghost" onClick={() => void copyText(link.url)}>
              {t("tokens.copy")}
            </Button>
            <Button type="button" variant="danger" onClick={() => void attempt(remove)}>
              {t("button.publicRemove")}
            </Button>
          </div>
          {(closed || changed) && (
            <p className="text-xs text-amber-700 dark:text-amber-400" role="note" data-public-form-state={closed ? "closed" : "changed"}>
              {closed ? (
                <LineWithHelp about={t("button.publicPublish")} text={t("button.publicClosedLine")} more={t("button.publicClosed")} />
              ) : (
                t("button.publicChanged")
              )}
            </p>
          )}
          {(closed || changed || !mine) && (
            <Button
              type="button"
              variant="ghost"
              className="border border-neutral-200 dark:border-neutral-700"
              onClick={() => void attempt(publish)}
              data-public-form-publish
            >
              {t("button.publicPublish")}
            </Button>
          )}
          {mine && <LinkProtection value={link} onChange={(input: PublicLinkProtectionInput) => putPublicForm(qc, source, input)} />}
        </>
      ) : (
        form.isSuccess && (
          <Button
            type="button"
            variant="ghost"
            className="border border-neutral-200 dark:border-neutral-700"
            onClick={() => void attempt(() => putPublicForm(qc, source, { config: opened }))}
          >
            {t("button.publicCreate")}
          </Button>
        )
      )}
      <ErrorText error={error} />
    </div>
  );
}

import { useContext, useId, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import {
  AI_INSTRUCTION_VARIABLES,
  AI_STEP_INSTRUCTIONS_MAX,
  COMPUTED_TYPES,
  NOTIFY_BODY_MAX,
  NOTIFY_RECIPIENTS_MAX,
  NOTIFY_TARGETS_MAX,
  NOTIFY_TITLE_MAX,
  PEOPLE_TYPES,
  t,
  usesAi,
  type ButtonStep,
  type ButtonStepType,
  type DatabaseData,
  type DatabaseProperty,
  type DatabaseSummary,
  type MessageKey,
  type NotifyStep,
  type NotifyTarget,
  type PageSummary,
  type PublicUser,
  type SearchResult,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { Button, Select } from "../components/ui";
import { PropertyIcon } from "../database/icons";
import { fieldToFill, FOCUS_RING, useNextFocus } from "../lib/nextFocus";
import { pageIcon } from "../lib/icons";
import { PersonChooser } from "../components/PersonChooser";
import { useUserDirectory } from "../lib/queries";
import { aiInfoQuery } from "../ai/hooks";
import { AiStepEditor } from "./AiStepEditor";
import { canMoveStep, newAiStep } from "./aiStepForm";
import { formulaExample, InsertContext, InsertVariable, resultVariables, TemplateFree, VariableFields, variableNames } from "./InsertVariable";

export const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

/** A text that may hold variables: choosing one inserts it where the cursor is. */
export function TemplateInput({
  value,
  onChange,
  multiline,
  placeholder,
  label,
  only,
  extra,
}: {
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  label: string;
  /** The only variables this field takes. */
  only?: readonly string[];
  /** Variables this field takes on top of the others. */
  extra?: readonly string[];
}) {
  const target = useContext(InsertContext);
  const id = useId();
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // Variables are inserted later, after other changes: always into the latest text, through the latest callback.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const insert = (text: string) => {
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
  };
  const props = {
    ref,
    value,
    placeholder,
    "aria-label": label,
    className: inputClass,
    onFocus: () => target?.focus(insert, only, extra, id),
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  const input = multiline ? <textarea rows={3} {...props} /> : <input {...props} />;
  if (!target?.offer) return input;
  // The wrapper stays whether the button is there or not: a field drawn anew would lose the focus.
  return (
    <span className="block">
      {input}
      {target.field === id && <InsertVariable only={only} extra={extra} onInsert={insert} />}
    </span>
  );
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

export interface StepsEditorProps {
  steps: ButtonStep[];
  onChange: (steps: ButtonStep[]) => void;
  /** The database of the routine or of the current row; null without one, or while it loads. */
  data: DatabaseData | null;
  /** Inside an automation, which runs as its author and may ask the AI. */
  automation: boolean;
  /** The steps have a current row. */
  hasRow: boolean;
  /** More variables the fields take, e.g. the forecast's. Unused inside an editor that offers variables itself. */
  variables?: readonly string[];
  /** One line per step, one open at a time. */
  folded?: boolean;
  /** What an AI step reads is set elsewhere: its editor leaves that part out. */
  sourcesElsewhere?: boolean;
  /** A folded step in words; without it, the name of its kind. */
  line?: (step: ButtonStep) => ReactNode;
  /** The page a button stands in. */
  pageId?: string | null;
  /** The automation's database, also when the steps have no row (a schedule): `data`'s without it. */
  databaseId?: string | null;
}

/**
 * The list of steps of a button or an automation: added, removed, moved and filled in. Inside an editor that offers
 * variables, its fields use that offer; on its own each field offers them with a button.
 */
export function StepsEditor(props: StepsEditorProps) {
  const offered = useContext(InsertContext);
  if (offered) return <StepList {...props} />;
  const { steps, data, hasRow, variables } = props;
  return (
    <VariableFields names={variableNames({ steps, hasRow, properties: hasRow ? data?.properties : [], extra: variables })} formula={formulaExample(hasRow)}>
      <StepList {...props} />
    </VariableFields>
  );
}

/** On a phone, every control of an open folded step is large enough to tap. */
const TOUCH =
  "max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11 max-md:[&_select]:min-h-11 max-md:[&_input:not([type=checkbox])]:min-h-11 max-md:[&_label:has([type=checkbox])]:min-h-11";

function StepList({ steps, onChange, data, automation, hasRow, folded, sourcesElsewhere, line, pageId = null, databaseId }: StepsEditorProps) {
  const [adding, setAdding] = useState(false);
  /** The folded step that shows its fields. */
  const [open, setOpen] = useState<number | null>(null);
  // Guests can't set up steps that notify people (the server refuses them too).
  const guest = useQueryClient().getQueryData<PublicUser | null>(["me"])?.role === "guest";
  // Whether the server lets this person's automations ask the AI.
  const aiOffered = useQuery({ ...aiInfoQuery, enabled: automation }).data?.automations === true;
  const target = useContext(InsertContext);
  // The columns of the row, which steps without one can't use.
  const rowDb = hasRow ? data : null;

  const setStep = (i: number, step: ButtonStep) => onChange(steps.map((s, k) => (k === i ? step : s)));
  // The keyboard goes on where a step was added, removed or moved: the button pressed for it is gone.
  const stepList = useRef<HTMLOListElement>(null);
  const addArea = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  const focusAdding = () => focusNext(() => addArea.current?.querySelector<HTMLElement>("button"));
  const moveStep = (i: number, by: number) => {
    const next = [...steps];
    const [s] = next.splice(i, 1);
    next.splice(i + by, 0, s!);
    onChange(next);
    if (!folded) return;
    // The open step stays open where it went.
    setOpen(i + by);
    focusNext(() => stepList.current?.children[i + by]?.querySelector<HTMLElement>("[data-step-head]"));
  };
  const removeStep = (i: number) => {
    // After a step is removed, or put before the others, the field last focused may stand for another step.
    target?.forget();
    onChange(steps.filter((_, k) => k !== i));
    setOpen(null);
    focusAdding();
  };
  const offered = STEP_TYPES.filter(
    (type) =>
      (type !== "update_row" || hasRow) &&
      !(automation && type === "open") &&
      !(guest && type === "notify") &&
      (type !== "ai" || (automation && aiOffered && !guest && !usesAi(steps))),
  );
  const addStep = (type: ButtonStepType) => {
    const step = newStep(type, rowDb, automation, hasRow);
    if (type === "ai") target?.forget();
    onChange(type === "ai" ? [step, ...steps] : [...steps, step]);
    setAdding(false);
    const at = type === "ai" ? 0 : steps.length;
    if (folded) setOpen(at);
    focusNext(() => fieldToFill(stepList.current?.children[at]));
  };

  const editor = (s: ButtonStep, i: number) => (
    <StepEditor
      step={s}
      onChange={(ns) => setStep(i, ns)}
      rowDb={rowDb}
      pageId={pageId}
      inAutomation={automation}
      hasRow={hasRow}
      databaseId={databaseId ?? data?.id ?? null}
      sourcesElsewhere={sourcesElsewhere}
      result={automation ? resultVariables(steps, i) : undefined}
    />
  );
  const controls = (i: number, size?: string) => (
    <>
      <IconButton className={size} label={t("button.moveUp")} disabled={!canMoveStep(steps, i, -1)} onClick={() => moveStep(i, -1)}>
        <ArrowUp size={14} />
      </IconButton>
      <IconButton className={size} label={t("button.moveDown")} disabled={!canMoveStep(steps, i, 1)} onClick={() => moveStep(i, 1)}>
        <ArrowDown size={14} />
      </IconButton>
      <IconButton className={size} label={t("button.removeStep")} onClick={() => removeStep(i)}>
        <Trash2 size={14} />
      </IconButton>
    </>
  );
  const typeButtons = adding && (
    <div className="mt-2 flex flex-wrap gap-1" data-add-step>
      {offered.map((type) => (
        <Button
          key={type}
          type="button"
          variant="ghost"
          className={`border border-neutral-200 dark:border-neutral-700 ${folded ? "max-md:min-h-11" : ""}`}
          onClick={() => addStep(type)}
        >
          {t(`button.step.${type}` as MessageKey)}
        </Button>
      ))}
    </div>
  );

  return (
    <>
      <ol ref={stepList} className="space-y-2">
        {steps.map((s, i) => {
          if (!folded)
            return (
              <li key={i} tabIndex={-1} className={`rounded-lg border border-neutral-200 p-3 dark:border-neutral-700 ${FOCUS_RING}`} data-step={s.type}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="text-sm font-medium">
                    {i + 1}. {t(`button.step.${s.type}` as MessageKey)}
                  </span>
                  <span className="flex-1" />
                  {controls(i)}
                </div>
                {editor(s, i)}
              </li>
            );
          const isOpen = open === i;
          const Chevron = isOpen ? ChevronDown : ChevronRight;
          return (
            <li
              key={i}
              tabIndex={-1}
              className={`rounded-lg border border-neutral-200 dark:border-neutral-700 ${FOCUS_RING}`}
              data-step={s.type}
              data-routine-step={i}
              data-open={isOpen ? "true" : "false"}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 focus-visible:ring-inset"
                data-step-head
              >
                <span className="shrink-0 font-medium">{i + 1} ·</span>
                <span className="min-w-0 flex-1 truncate">{line ? line(s) : t(`button.step.${s.type}` as MessageKey)}</span>
                <Chevron size={16} aria-hidden className="shrink-0 text-neutral-400" />
              </button>
              {isOpen && (
                <div className={`space-y-2 border-t border-neutral-200 p-3 dark:border-neutral-700 ${TOUCH}`}>
                  {editor(s, i)}
                  <div className="flex justify-end gap-2">{controls(i, "inline-flex h-11 w-11 items-center justify-center")}</div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div ref={addArea}>
        {folded ? (
          // The button stays, and closes the list again.
          steps.length < 20 && (
            <>
              <Button
                type="button"
                variant="ghost"
                className="mt-1 max-md:min-h-11"
                aria-expanded={adding}
                onClick={() => {
                  setAdding(!adding);
                  if (!adding) focusNext(() => addArea.current?.querySelector<HTMLElement>("[data-add-step]")?.querySelector<HTMLElement>("button"));
                }}
                data-add-step-toggle
              >
                <Plus size={14} /> {t("button.addStep")}
              </Button>
              {typeButtons}
            </>
          )
        ) : adding ? (
          typeButtons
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
    </>
  );
}

export function IconButton({
  label,
  children,
  className = "",
  ...props
}: {
  label: string;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`rounded p-1 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800 ${className}`}
      {...props}
    >
      {children}
    </button>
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
  sourcesElsewhere,
  result,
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
  sourcesElsewhere?: boolean;
  /** {{result}}, where a notify step may tell what was written. */
  result?: readonly string[];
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
            <TemplateInput
              label={t("button.notifyTitle")}
              extra={result}
              value={step.title}
              onChange={(title) => onChange({ ...step, title: title.slice(0, NOTIFY_TITLE_MAX) })}
            />,
          )}
          {field(
            t("button.notifyBody"),
            <TemplateInput
              multiline
              label={t("button.notifyBody")}
              extra={result}
              value={step.body ?? ""}
              onChange={(body) => onChange({ ...step, body: body.slice(0, NOTIFY_BODY_MAX) || undefined })}
            />,
          )}
          <TemplateFree>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-blue-600"
                checked={!!step.quiet}
                onChange={(e) => {
                  // Left out rather than false, so that a step left alone stays as it was stored.
                  const next: NotifyStep = { ...step };
                  if (e.target.checked) next.quiet = true;
                  else delete next.quiet;
                  onChange(next);
                }}
                data-notify-quiet
              />
              {t("routine.step.quiet")}
            </label>
          </TemplateFree>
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
          hideSources={sourcesElsewhere}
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

/**
 * Who a notify step tells: the people in a column of the row, chosen people, or (in an automation) its author. A
 * button runs as whoever clicks it, and nobody is told about their own click: "me" is offered in automations only.
 */
export function NotifyTargets({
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
                {(rowDb || target.kind === "people") && <option value="people">{t("button.notifyPeople")}</option>}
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

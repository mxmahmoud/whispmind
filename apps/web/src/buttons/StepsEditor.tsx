import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import {
  AI_INSTRUCTION_VARIABLES,
  AI_STEP_INSTRUCTIONS_MAX,
  COMPUTED_TYPES,
  namesAiResult,
  NOTIFY_BODY_MAX,
  NOTIFY_RECIPIENTS_MAX,
  NOTIFY_TARGETS_MAX,
  NOTIFY_TITLE_MAX,
  PEOPLE_TYPES,
  t,
  usesAi,
  variableAlone,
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
import { CheckSetting, LineWithHelp } from "../components/HelpSign";
import { Button, Select } from "../components/ui";
import { PropertyIcon } from "../database/icons";
import { fieldToFill, FOCUS_RING, useNextFocus } from "../lib/nextFocus";
import { pageIcon } from "../lib/icons";
import { PersonChooser } from "../components/PersonChooser";
import { useUserDirectory } from "../lib/queries";
import { aiInfoQuery } from "../ai/hooks";
import { AiStepEditor } from "./AiStepEditor";
import { canMoveStep, newAiStep } from "./aiStepForm";
import { InsertContext, resultVariables, VariableFields, variableNames, type InsertTarget } from "./InsertVariable";
import { AddButton, BehindInfo, CHOICE, GROUND, HINT, LABEL, PersonChip, RemoveButton, showInBody, TOUCH, toTopOfBody } from "./StepParts";
import { inputClass, PlainField, ValueField, type FieldProps } from "./ValueField";
import { chipsWork, useValuesAsText } from "./valueMode";
import { inBraces, offerOf } from "./values";
import { dirFor } from "../lib/direction";

export { inputClass };

/** Outside of any editor whose fields take values. */
const NO_VALUES: InsertTarget = { offers: [], formula: false, field: null, focus: () => {}, forget: () => {} };

/** A text that may hold values: they stand as names in it, or with their braces for whoever chose that. */
export function TemplateInput(props: Omit<FieldProps, "id" | "target" | "focus">) {
  const target = useContext(InsertContext) ?? NO_VALUES;
  const id = useId();
  const asText = useValuesAsText();
  const Field = chipsWork() && !asText && target !== NO_VALUES ? ValueField : PlainField;
  const drawn = useRef(Field);
  // The keyboard stays in the field that is drawn the other way from here on.
  const focus = drawn.current !== Field && target.field === id;
  useEffect(() => {
    drawn.current = Field;
  });
  return <Field {...props} id={id} target={target} focus={focus} />;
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
      // Nobody is at the screen when a routine runs.
      return { type, parentId: null, templateId: null, title: "", open: !automation };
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
  /** One line per step, one open at a time, drawn like the rows of the routine's overlay around them. */
  folded?: boolean;
  /** What an AI step reads is set elsewhere: its editor leaves that part out. */
  sourcesElsewhere?: boolean;
  /** A folded step in words; without it, the name of its kind. */
  line?: (step: ButtonStep) => ReactNode;
  /** The page a button stands in. */
  pageId?: string | null;
  /** The automation's database, also when the steps have no row (a schedule): `data`'s without it. */
  databaseId?: string | null;
  /** The row is one that was removed: each notice about such a one stays by itself. */
  rowRemoved?: boolean;
  /** The questions of a button's form that ask for files, by the names that steps call them by. */
  fileQuestions?: readonly string[];
}

/**
 * Whether a notice after these steps takes the place of the one before it, as those about one row, page or database do. Without a row it
 * is about what a step before it wrote last, which is another page or row each time where a step makes one.
 */
function replacesNotice(before: readonly ButtonStep[], hasRow: boolean, databaseId: string | null): boolean {
  if (hasRow) return true;
  const last = [...before]
    .reverse()
    .find((s) => s.type === "add_row" || s.type === "create_page" || s.type === "append_page" || (s.type === "ai" && s.output.kind === "rows"));
  return last ? last.type === "append_page" || last.type === "ai" : databaseId !== null;
}

/**
 * The list of steps of a button or an automation: added, removed, moved and filled in. Inside an editor that offers
 * variables, its fields use that offer; on its own each field offers them with a button.
 */
export function StepsEditor(props: StepsEditorProps) {
  const offered = useContext(InsertContext);
  if (offered) return <StepList {...props} />;
  const { steps, data, automation, hasRow, variables } = props;
  return (
    <VariableFields names={variableNames({ steps, hasRow, clicked: !automation, properties: hasRow ? data?.properties : [], role: data?.role, extra: variables })} formula>
      <StepList {...props} />
    </VariableFields>
  );
}

/**
 * Whether the routine's database could not be loaded: gone, not shared with this person, or no connection. The overlay
 * asks for it, under this key; here only what became of that is looked at.
 */
function useDatabaseFailed(databaseId: string | null, folded = false): boolean {
  const asked = useQuery({
    queryKey: ["database", databaseId, "routine"],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${databaseId}`)).database,
    enabled: false,
  });
  return folded && asked.isError;
}

function StepList({ steps, onChange, data, automation, hasRow, folded, sourcesElsewhere, line, pageId = null, databaseId, rowRemoved, fileQuestions }: StepsEditorProps) {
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
  const ownDb = databaseId ?? data?.id ?? null;
  const failed = useDatabaseFailed(ownDb, folded) && !data;

  const setStep = (i: number, step: ButtonStep) => onChange(steps.map((s, k) => (k === i ? step : s)));
  // The keyboard goes on where a step was added, removed or moved: the button pressed for it is gone.
  const stepList = useRef<HTMLOListElement>(null);
  // A step that opens, also as another above it folds away, or that goes elsewhere, starts at the top of the overlay.
  const count = steps.length;
  useLayoutEffect(() => {
    if (folded && open !== null) toTopOfBody(stepList.current?.children[open]);
  }, [folded, open, count]);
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
      databaseId={ownDb}
      failed={failed}
      sourcesElsewhere={sourcesElsewhere}
      result={automation ? resultVariables(steps, i) : undefined}
      addsUp={automation && !rowRemoved && replacesNotice(steps.slice(0, i), hasRow, ownDb)}
      fileQuestions={fileQuestions}
      compact={folded}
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
                onClick={() => {
                  setOpen(isOpen ? null : i);
                  setAdding(false);
                }}
                className="flex h-11 w-full items-center gap-2 rounded-lg px-3 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60 focus-visible:ring-inset"
                data-step-head
              >
                <span className="shrink-0 font-medium">{i + 1} ·</span>
                {/* On a phone a long one takes a second line, for which the head has the room. */}
                <span className="min-w-0 flex-1 max-md:line-clamp-2 max-md:break-words md:truncate">{line ? line(s) : t(`button.step.${s.type}` as MessageKey)}</span>
                <Chevron size={16} aria-hidden className="shrink-0 text-neutral-400" />
              </button>
              {isOpen && (
                <div className={`space-y-2 border-t border-neutral-200 p-3 dark:border-neutral-700 ${TOUCH} ${GROUND}`}>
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
              <div className="mt-2 flex">
                <AddButton
                  aria-expanded={adding}
                  onClick={() => {
                    setAdding(!adding);
                    if (adding) return;
                    // One thing open at a time: the choices take the room of the step that was.
                    setOpen(null);
                    focusNext(() => {
                      showInBody(addArea.current);
                      return addArea.current?.querySelector("[data-add-step]")?.querySelector("button");
                    });
                  }}
                  data-add-step-toggle
                >
                  {t("button.addStep")}
                </AddButton>
              </div>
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
  failed = false,
  sourcesElsewhere,
  result,
  addsUp,
  fileQuestions = [],
  compact = false,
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
  /** That database could not be loaded. */
  failed?: boolean;
  sourcesElsewhere?: boolean;
  /** {{result}}, where a notify step may tell what was written. */
  result?: readonly string[];
  /** A notify step's notice takes the place of the one before it, and can keep what that said. */
  addsUp: boolean;
  fileQuestions?: readonly string[];
  /** Drawn like the rows of a routine's overlay: only what is set, and one line of help at most. */
  compact?: boolean;
}) {
  const databases = useDatabases();
  const templates = useQuery({ queryKey: ["page-templates"], queryFn: async () => (await api<{ pages: PageSummary[] }>("/pages/templates")).pages });
  const target = useQuery({
    queryKey: ["database", step.type === "add_row" ? step.databaseId : null],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${(step as { databaseId: string }).databaseId}`)).database,
    enabled: step.type === "add_row" && !!step.databaseId,
  });
  const focusNext = useNextFocus();
  const field = (label: string, input: ReactNode) => (
    <label className="block text-sm">
      <span className="mb-0.5 block text-xs text-neutral-500">{label}</span>
      {input}
    </label>
  );
  const openBox = (checked: boolean, set: (v: boolean) => void) =>
    inAutomation ? (
      checked && (
        <OpensLine
          onRemove={(step) => {
            set(false);
            focusNext(() => step);
          }}
        />
      )
    ) : (
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="accent-blue-600" checked={checked} onChange={(e) => set(e.target.checked)} />
        {t("button.openAfter")}
      </label>
    );

  switch (step.type) {
    case "add_row":
      return (
        <div className="space-y-2">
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
          {target.data ? (
            <ColumnValues
              key={step.databaseId}
              properties={target.data.properties}
              values={step.values}
              onChange={(values) => onChange({ ...step, values })}
              fileQuestions={fileQuestions}
              compact={compact}
            />
          ) : target.isError ? (
            <Wrong text="routine.step.noDatabase" />
          ) : (
            target.isLoading && <p className={HINT}>{t("common.loading")}</p>
          )}
          {field(
            t("button.content"),
            <TemplateInput multiline label={t("button.content")} value={step.content ?? ""} onChange={(content) => onChange({ ...step, content })} />,
          )}
          {openBox(step.open, (open) => onChange({ ...step, open }))}
        </div>
      );
    case "update_row":
      if (compact && !rowDb) return <NoRow hasRow={hasRow} databaseId={databaseId} failed={failed} />;
      return rowDb ? (
        <ColumnValues properties={rowDb.properties} values={step.values} onChange={(values) => onChange({ ...step, values })} compact={compact} />
      ) : (
        <p className="text-xs text-amber-700 dark:text-amber-400">{t(inAutomation && !hasRow ? "automation.scheduleNoRowLine" : "button.noRowHint")}</p>
      );
    case "create_page": {
      const parent = field(
        t("button.parent"),
        <PagePicker value={step.parentId} emptyLabel={pageId ? t("button.thisPage") : "—"} onChange={(parentId) => onChange({ ...step, parentId })} />,
      );
      const template = field(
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
      );
      return (
        <div className="space-y-2">
          {compact ? (
            // Each on its own, so that they keep the distance of the other fields.
            <>
              {parent}
              {template}
            </>
          ) : (
            <div>
              {parent}
              {template}
            </div>
          )}
          {field(t("button.pageTitle"), <TemplateInput label={t("button.pageTitle")} value={step.title} onChange={(title) => onChange({ ...step, title })} />)}
          {field(
            t("button.content"),
            <TemplateInput multiline label={t("button.content")} value={step.content ?? ""} onChange={(content) => onChange({ ...step, content })} />,
          )}
          {openBox(step.open, (open) => onChange({ ...step, open }))}
        </div>
      );
    }
    case "open": {
      const pagePath = /^\/page\/([\w-]+)$/.exec(step.url)?.[1] ?? null;
      return (
        <div className="space-y-2">
          {field(t("button.openPage"), <PagePicker value={pagePath} emptyLabel="—" onChange={(id) => onChange({ ...step, url: id ? `/page/${id}` : "" })} />)}
          {field(
            t("button.orLink"),
            <TemplateInput
              label={t("button.orLink")}
              placeholder="https://…"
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
          <NotifyTargets
            step={step}
            onChange={onChange}
            rowDb={rowDb}
            inAutomation={inAutomation}
            compact={compact}
            hasRow={hasRow}
            failed={failed}
            // As the server does it: it looks at the row, at what a step before this one wrote, or at the database. A
            // routine that has none of them has no page to check, and tells everyone chosen.
            checked={hasRow || !!databaseId || !!result}
          />
          {field(
            t("button.notifyTitle"),
            <TemplateInput
              label={t("button.notifyTitle")}
              extra={result}
              value={step.title}
              max={NOTIFY_TITLE_MAX}
              onChange={(title) => onChange({ ...step, title })}
            />,
          )}
          {field(
            t("button.notifyBody"),
            <TemplateInput
              multiline
              label={t("button.notifyBody")}
              extra={result}
              value={step.body ?? ""}
              max={NOTIFY_BODY_MAX}
              onChange={(body) => onChange({ ...step, body: body || undefined })}
            />,
          )}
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
          {/* Where every notice stays by itself there is nothing to collect; one that has it on can still turn it off. */}
          {(addsUp || step.daily) && (
            <CheckSetting
              small
              plain
              label={t("routine.told.daily")}
              more={t("routine.told.dailyHint")}
              checked={!!step.daily}
              onChange={(e) => {
                const next: NotifyStep = { ...step };
                if (e.target.checked) next.daily = true;
                else delete next.daily;
                onChange(next);
              }}
              data-notify-daily
            />
          )}
          {!compact && (
            <p className="text-xs text-neutral-500">
              <LineWithHelp about={t("button.notifyTarget")} text={t("button.notifyLine")} more={t("button.notifyHint")} />
            </p>
          )}
        </div>
      );
    case "append_page":
      return (
        <div className="space-y-2">
          {field(
            t("button.appendTarget"),
            <PagePicker value={step.pageId} emptyLabel={pageId || hasRow ? t("button.thisPage") : "—"} onChange={(id) => onChange({ ...step, pageId: id })} />,
          )}
          {field(
            t("button.appendContent"),
            <TemplateInput multiline label={t("button.appendContent")} value={step.content} onChange={(content) => onChange({ ...step, content })} />,
          )}
        </div>
      );
    case "webhook": {
      const url = field(
        t("button.webhookUrl"),
        <TemplateInput label={t("button.webhookUrl")} placeholder="https://" value={step.url} onChange={(url) => onChange({ ...step, url })} />,
      );
      return (
        <div className="space-y-2">
          {compact ? (
            <WebhookAddress>{url}</WebhookAddress>
          ) : (
            <>
              {url}
              <WebhookPolicy />
            </>
          )}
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
    }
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
          plain={(children) => children}
          instructions={
            <TemplateInput
              multiline
              only={AI_INSTRUCTION_VARIABLES}
              label={t("automation.aiInstructions")}
              value={step.instructions}
              max={AI_STEP_INSTRUCTIONS_MAX}
              onChange={(instructions) => onChange({ ...step, instructions })}
            />
          }
          columnValues={(database, values, change) => (
            <ColumnValues key={database.id} properties={database.properties} values={values} onChange={change} compact={compact} />
          )}
          compact={compact}
        />
      );
  }
}

/**
 * What a routine's step still says about opening what it made: nobody is at the screen then, so it can only be taken
 * off. `onRemove` is given the step, where the keyboard goes on when this line is gone.
 */
function OpensLine({ onRemove }: { onRemove: (step: HTMLElement | null) => void }) {
  const line = useRef<HTMLDivElement>(null);
  return (
    <div ref={line} className="flex min-h-11 items-center justify-between gap-2 text-sm md:min-h-8" data-step-opens>
      {t("routine.step.opens")}
      <RemoveButton label={t("common.remove")} onClick={() => onRemove(line.current?.closest<HTMLElement>("[data-step]") ?? null)} />
    </div>
  );
}

/** One line about what is wrong with an open step. */
const Wrong = ({ text }: { text: MessageKey }) => <p className="text-xs text-amber-700 dark:text-amber-400">{t(text)}</p>;

/** Why a step about the current row shows no columns: no row, no database yet, one that can't be opened or still loads. */
function NoRow({ hasRow, databaseId, failed }: { hasRow: boolean; databaseId: string | null; failed: boolean }) {
  if (!hasRow) return <Wrong text="routine.step.noRow" />;
  if (!databaseId) return <Wrong text="routine.left.database" />;
  return failed ? <Wrong text="routine.step.noDatabase" /> : <p className={HINT}>{t("common.loading")}</p>;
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
  compact = false,
  hasRow = !!rowDb,
  failed = false,
  checked = true,
}: {
  step: NotifyStep;
  onChange: (s: ButtonStep) => void;
  rowDb: DatabaseData | null;
  inAutomation: boolean;
  /** Drawn as the row "Who is told" of a routine. */
  compact?: boolean;
  /** The steps have a current row, also while its database loads. */
  hasRow?: boolean;
  /** The database of that row could not be loaded. */
  failed?: boolean;
  /** Only those who can open a page are told: the row, what was written, or the database. */
  checked?: boolean;
}) {
  const directory = useUserDirectory();
  const columns = peopleColumns(rowDb);
  const setTarget = (i: number, target: NotifyTarget) => onChange({ ...step, to: step.to.map((x, k) => (k === i ? target : x)) });
  const ofKind = (kind: NotifyTarget["kind"]): NotifyTarget =>
    kind === "people" ? { kind, propertyId: columns[0]?.id ?? "", fallback: "none" } : kind === "users" ? { kind, userIds: [] } : { kind };
  const list = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  const nameOf = (id: string) => directory.data?.find((u) => u.id === id)?.name ?? (compact ? t("routine.told.someone") : id.slice(0, 8));
  const addTarget = () => onChange({ ...step, to: [...step.to, ofKind(columns.length ? "people" : "users")] });
  const kinds = (target: NotifyTarget) => (
    <>
      {(inAutomation || target.kind === "runner") && <option value="runner">{t("button.notifyRunner")}</option>}
      {(rowDb || target.kind === "people") && <option value="people">{t("button.notifyPeople")}</option>}
      <option value="users">{t("button.notifyUsers")}</option>
    </>
  );
  const columnChoices = (chosen: string) => (
    <>
      {!columns.some((c) => c.id === chosen) && <option value={chosen}>—</option>}
      {columns.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </>
  );

  if (compact) {
    // Side by side where there is room for both, else under each other.
    const half = "min-w-0 flex-1 basis-40";
    // The button pressed goes with what it removes: the keyboard goes on where a person, or more people, are added.
    const toChooser = (i: number) =>
      focusNext(() => [...(list.current?.querySelectorAll("[data-notify-target]")[i]?.querySelectorAll<HTMLElement>("select") ?? [])].at(-1));
    const toAdding = () => focusNext(() => list.current?.querySelector<HTMLElement>("[data-notify-add]"));
    return (
      <div ref={list} className="space-y-2" data-notify-targets>
        <div>
          <span className="block text-sm font-medium">{t("button.notifyTarget")}</span>
          {checked && (
            <p className={HINT}>
              {t("routine.step.toldHint")}
              {/* The one notice the owner gets after their own change: one that holds what the AI wrote. */}
              {(namesAiResult(step.title) || namesAiResult(step.body)) && ` ${t("routine.step.toldHintAi")}`}
            </p>
          )}
        </div>
        {step.to.map((target, i) => (
          <div key={i} className="space-y-2" data-notify-target={target.kind}>
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                <Select
                  className={half}
                  value={target.kind}
                  aria-label={t("button.notifyTarget")}
                  onChange={(e) => setTarget(i, ofKind(e.target.value as NotifyTarget["kind"]))}
                >
                  {kinds(target)}
                </Select>
                {target.kind === "people" && columns.length > 0 && (
                  <Select
                    className={half}
                    value={target.propertyId}
                    aria-label={t("automation.column")}
                    onChange={(e) => setTarget(i, { ...target, propertyId: e.target.value })}
                  >
                    {columnChoices(target.propertyId)}
                  </Select>
                )}
              </div>
              {step.to.length > 1 && (
                <RemoveButton
                  label={t("button.notifyRemoveTarget")}
                  onClick={() => {
                    onChange({ ...step, to: step.to.filter((_, k) => k !== i) });
                    toAdding();
                  }}
                />
              )}
            </div>
            {target.kind === "people" && !columns.length && (!hasRow || rowDb || failed) && (
              <Wrong text={!hasRow ? "routine.step.noRow" : failed ? "routine.step.noDatabase" : "button.notifyNoPeopleColumn"} />
            )}
            {target.kind === "people" && inAutomation && (
              <label className="block text-sm">
                <span className={LABEL}>{t("button.notifyColumnEmpty")}</span>
                <Select
                  className="w-full"
                  value={target.fallback}
                  onChange={(e) => setTarget(i, { ...target, fallback: e.target.value as "runner" | "none" })}
                >
                  <option value="none">{t("button.notifyFallbackNone")}</option>
                  <option value="runner">{t("button.notifyFallbackRunner")}</option>
                </Select>
              </label>
            )}
            {target.kind === "users" && target.userIds.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" data-notify-users>
                {target.userIds.map((id) => (
                  <PersonChip
                    key={id}
                    name={nameOf(id)}
                    onRemove={() => {
                      setTarget(i, { ...target, userIds: target.userIds.filter((x) => x !== id) });
                      toChooser(i);
                    }}
                  />
                ))}
              </ul>
            )}
            {target.kind === "users" && target.userIds.length < NOTIFY_RECIPIENTS_MAX && (
              <div className="flex">
                {/* A routine's save refuses someone who is not in this list, so nobody is looked up by address here. */}
                <PersonChooser
                  byEmail={!inAutomation}
                  candidates={directory.data ?? []}
                  excluded={new Set(target.userIds)}
                  value=""
                  placeholder={t("button.notifyPickPerson")}
                  onChange={(id) => id && setTarget(i, { ...target, userIds: [...target.userIds, id] })}
                />
              </div>
            )}
          </div>
        ))}
        {step.to.length < NOTIFY_TARGETS_MAX && (
          <AddButton onClick={addTarget} data-notify-add>
            {t("button.notifyAddTarget")}
          </AddButton>
        )}
      </div>
    );
  }

  return (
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
              {kinds(target)}
            </Select>
            {target.kind === "people" &&
              (columns.length ? (
                <Select
                  value={target.propertyId}
                  aria-label={t("automation.column")}
                  onChange={(e) => setTarget(i, { ...target, propertyId: e.target.value })}
                >
                  {columnChoices(target.propertyId)}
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
        <Button type="button" variant="ghost" onClick={addTarget}>
          <Plus size={14} /> {t("button.notifyAddTarget")}
        </Button>
      )}
    </div>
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

/** Values that fit only one kind of column, which the other fields don't offer: whoever runs the steps, and an entry by its id. */
const VALUE_EXTRAS: Partial<Record<DatabaseProperty["type"], readonly string[]>> = { person: ["me"], relation: ["row.id", "created.id"] };

interface ValueInputProps extends Omit<ColumnValuesProps, "properties"> {
  property: DatabaseProperty;
}

/** The question whose files go into a column, stored as its answer alone. Another text, which such a column can't take, stays until something is chosen. */
function FilesFrom({ property: p, values, onChange, fileQuestions = [] }: ValueInputProps) {
  const stored = values[p.id] ?? "";
  const alone = variableAlone(stored);
  const question = fileQuestions.find((name) => `form.${name}`.toLowerCase() === alone?.toLowerCase());
  const value = question === undefined ? stored : inBraces(`form.${question}`);
  return (
    <Select
      className="w-full touch:min-h-11"
      value={value}
      title={t("button.fileFrom")}
      aria-label={t("common.labelled", { label: p.name, value: t("button.fileFrom") })}
      onChange={(e) => onChange(withValue(values, p.id, e.target.value))}
      data-files-from
    >
      <option value="">—</option>
      {question === undefined && stored && <option value={stored}>{alone ? offerOf(alone).label : stored}</option>}
      {fileQuestions.map((name) => (
        <option key={name} value={inBraces(`form.${name}`)}>
          {name}
        </option>
      ))}
    </Select>
  );
}

/** The field for what is written into a column. */
function ValueInput(props: ValueInputProps) {
  const { property: p, values, onChange } = props;
  const hint = VALUE_HINTS[p.type];
  const target = useContext(InsertContext);
  if (p.type === "file") return <FilesFrom {...props} />;
  // Only those that these steps give: there is no entry where they have none.
  const extra = VALUE_EXTRAS[p.type]?.filter((name) => target?.offers.some((o) => o.name === name && !o.missing));
  const options = p.config.options?.map((o) => o.name).join(", ");
  const value = values[p.id] ?? "";
  // A step may name an option by its id, as templates do (renaming the option changes nothing): shown by its name.
  const shown = p.config.options?.find((o) => o.id === value)?.name ?? value;
  return (
    <TemplateInput
      label={p.name}
      extra={extra}
      value={shown}
      placeholder={hint && (options ? t("common.labelled", { label: t(hint), value: options }) : t(hint))}
      onChange={(v) => onChange(withValue(values, p.id, v))}
    />
  );
}

/** The values with one of them written, or left out when it is empty. */
function withValue(values: Record<string, string>, id: string, value: string): Record<string, string> {
  const next = { ...values };
  if (value) next[id] = value;
  else delete next[id];
  return next;
}

interface ColumnValuesProps {
  properties: DatabaseProperty[];
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  /** Where files can go into a column: the questions of the form that ask for some. */
  fileQuestions?: readonly string[];
}

/**
 * A text per column: what the step writes there (empty leaves the cell as it is). `compact`: only the columns that have
 * one, and a way to add another, so that a wide database takes no more room than a narrow one.
 */
export function ColumnValues({ compact, ...props }: ColumnValuesProps & { compact?: boolean }) {
  const { properties, values, fileQuestions } = props;
  // A column for files takes those of a question, and is shown where there is one, or where a step has something in it already.
  const takesFiles = (p: DatabaseProperty) => !!fileQuestions && (fileQuestions.length > 0 || !!values[p.id]);
  const editable = properties.filter((p) => !COMPUTED_TYPES.includes(p.type) && (p.type !== "file" || takesFiles(p)));
  if (compact) return <ValueLines {...props} properties={editable} />;
  return (
    <div className="space-y-1.5" data-column-values>
      {editable.map((p) => (
        <div key={p.id} className="flex items-start gap-2">
          <span className="flex w-28 shrink-0 items-center gap-1 truncate pt-1.5 text-xs text-neutral-600 sm:w-36 dark:text-neutral-400">
            <PropertyIcon type={p.type} currency={p.config.currency} size={12} /> <span dir={dirFor(p.name)} className="truncate">{p.name}</span>
          </span>
          <div className="min-w-0 flex-1">
            <ValueInput {...props} property={p} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The columns that have a value, one under the other, and "Add a value" for the rest. */
function ValueLines({ properties, values, onChange, fileQuestions }: ColumnValuesProps) {
  // A line stays while it is on screen, also when its text is emptied: it goes with its button.
  const [lines, setLines] = useState(() => properties.filter((p) => values[p.id]).map((p) => p.id));
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  const byId = (id: string) => properties.find((p) => p.id === id);
  const shown = [...lines.flatMap((id) => byId(id) ?? []), ...properties.filter((p) => values[p.id] && !lines.includes(p.id))];
  const others = properties.filter((p) => !shown.includes(p));
  const toggle = () => box.current?.querySelector<HTMLElement>("[data-add-value-toggle]");

  const choose = (id: string) => {
    setAdding(false);
    setLines([...shown.map((p) => p.id), id]);
    // The new line is the last one.
    focusNext(() => [...(box.current?.querySelectorAll("[data-value-line]") ?? [])].at(-1)?.querySelector<HTMLElement>("input, [role='textbox']"));
  };
  const remove = (id: string) => {
    setLines(shown.flatMap((p) => (p.id === id ? [] : [p.id])));
    if (values[id] !== undefined) onChange(withValue(values, id, ""));
    focusNext(toggle);
  };
  const open = () => {
    setAdding(!adding);
    if (adding) return;
    focusNext(() => {
      const list = box.current?.querySelector("[data-add-value]");
      showInBody(list);
      return list?.querySelector("button");
    });
  };

  return (
    <div ref={box} className="space-y-2" data-column-values>
      {shown.map((p) => (
        <div key={p.id} data-value-line={p.id}>
          <span className={LABEL}>
            <span className="flex items-center gap-1">
              <PropertyIcon type={p.type} currency={p.config.currency} size={12} /> <span dir={dirFor(p.name)} className="truncate">{p.name}</span>
            </span>
          </span>
          <div className="flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <ValueInput property={p} values={values} onChange={onChange} fileQuestions={fileQuestions} />
            </div>
            <RemoveButton label={t("routine.read.remove", { name: p.name })} onClick={() => remove(p.id)} />
          </div>
        </div>
      ))}
      {others.length > 0 && (
        <div
          onKeyDown={(e) => {
            if (e.key !== "Escape" || !adding) return;
            // The list closes, and not the dialog around it (see useDialogFocus).
            e.preventDefault();
            setAdding(false);
            focusNext(toggle);
          }}
        >
          <AddButton aria-expanded={adding} onClick={open} data-add-value-toggle>
            {t("routine.step.addValue")}
          </AddButton>
          {adding && (
            // Its height cuts through a line of choices, which shows that there are more.
            <div role="group" aria-label={t("routine.step.addValue")} className="mt-2 flex max-h-54 flex-wrap gap-1 overflow-y-auto md:max-h-50" data-add-value>
              {others.map((p) => (
                <button key={p.id} type="button" className={CHOICE} onClick={() => choose(p.id)} data-add-value-of={p.id}>
                  <PropertyIcon type={p.type} currency={p.config.currency} size={14} /> <span dir={dirFor(p.name)} className="truncate">{p.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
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
                className="block w-full truncate px-2 py-1 text-start text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  onChange(r.id);
                  setQuery("");
                }}
              >
                {r.icon && <>{pageIcon(r.icon)} </>}
                {r.title || t("common.untitled")}
                {r.path.length > 0 && <span className="ms-1 text-xs text-neutral-500">· {r.path.join(" / ")}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const useWebhookPolicy = () =>
  useQuery({
    queryKey: ["webhook-policy"],
    queryFn: () => api<{ enabled: boolean; privateNetworks: boolean }>("/buttons/webhook-policy"),
    staleTime: 60_000,
  });

/** The address of a routine's webhook step: what this server allows is behind a button, and a line only says it is off. */
function WebhookAddress({ children }: { children: ReactNode }) {
  const policy = useWebhookPolicy().data;
  const rule = policy && t(!policy.enabled ? "button.webhooksOff" : policy.privateNetworks ? "button.webhookPolicyAllowed" : "button.webhookPolicyBlocked");
  return (
    <>
      <BehindInfo about={t("button.webhookUrl")} help={rule}>{children}</BehindInfo>
      {policy && !policy.enabled && (
        <p className="text-xs text-amber-700 dark:text-amber-400" data-webhooks-off>
          {t("routine.step.webhooksOff")}
        </p>
      )}
    </>
  );
}

/** Tells whoever writes a webhook step whether the server's local network may be called (an administrator's choice). */
function WebhookPolicy() {
  const policy = useWebhookPolicy();
  if (!policy.data) return null;
  if (!policy.data.enabled)
    return (
      <p className="text-xs text-amber-700 dark:text-amber-400" data-webhooks-off>
        <LineWithHelp about={t("button.webhookUrl")} text={t("routine.step.webhooksOff")} more={t("button.webhookPolicyOff")} />
      </p>
    );
  return (
    <p className="text-xs text-neutral-500">
      {policy.data.privateNetworks ? (
        t("button.webhookPolicyAllowed")
      ) : (
        <LineWithHelp about={t("button.webhookUrl")} text={t("button.webhookPublicLine")} more={t("button.webhookPolicyBlocked")} />
      )}
    </p>
  );
}

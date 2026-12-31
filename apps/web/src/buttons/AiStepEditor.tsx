import { useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  AI_STEP_FIELD_TYPES,
  AI_STEP_FIELDS_MAX,
  AI_TASK_DEPTHS,
  t,
  type AiStep,
  type AiStepFieldType,
  type AiStepOutput,
  type AiStepSources,
  type AiTaskDepth,
  type DatabaseData,
  type DatabaseSummary,
  type MessageKey,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { pageIcon } from "../lib/icons";
import { aiInfoQuery } from "../ai/hooks";
import { LineWithHelp } from "../components/HelpSign";
import { Button, Select } from "../components/ui";
import { fieldToFill, FOCUS_RING, useNextFocus } from "../lib/nextFocus";
import { ownColumns } from "../routines/rowsFound";
import { SwitchRow } from "../routines/sections/AskFirst";
import { AddressesBox } from "./AddressesBox";
import { aiStepWarning, domainsProblem, websitesFromText } from "./aiStepForm";
import { RowsFound } from "./RowsFound";
import { BehindInfo } from "./StepParts";

const inputClass =
  "w-full rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

/** The view chosen of a database that isn't the one listed. */
const OTHER_VIEW = "__other__";

type Fields = Extract<AiStepOutput, { kind: "fields" }>["fields"];

const emptyField = (): Fields[number] => ({ name: "", type: "text", hint: "" });

const useDatabase = (id: string | null) =>
  useQuery({
    queryKey: ["database", id],
    queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${id}`)).database,
    enabled: !!id,
  });

export interface AiStepEditorProps {
  step: AiStep;
  onChange: (step: AiStep) => void;
  /** The automation's database: its views are offered first. */
  databaseId: string | null;
  rowDb: DatabaseData | null;
  /** The automation has a row (not on a schedule). */
  hasRow: boolean;
  databases: DatabaseSummary[];
  /** The box for the instructions, which may hold {{today}} and {{now}} only. */
  instructions: ReactNode;
  /** Wraps the parts that hold no variables, so that a click on one doesn't write into another field. */
  plain: (children: ReactNode) => ReactNode;
  /** The author's own values of the rows added, by column of the database they go to. */
  columnValues: (database: DatabaseData, values: Record<string, string>, onChange: (values: Record<string, string>) => void) => ReactNode;
  /** What the step reads is set elsewhere: that part isn't drawn, and the sources stay as they are. */
  hideSources?: boolean;
  /** In a routine's overlay: one line of help under the instructions, the rest behind a button. */
  compact?: boolean;
}

/** The AI step of an automation: what it is asked, what it may read and what it gives the steps after it. */
export function AiStepEditor({ step, onChange, databaseId, rowDb, hasRow, databases, instructions, plain, columnValues, hideSources, compact }: AiStepEditorProps) {
  const info = useQuery(aiInfoQuery).data;
  const { sources, output } = step;
  const setSources = (patch: Partial<AiStepSources>) => onChange({ ...step, sources: { ...sources, ...patch } });
  const setOutput = (next: AiStepOutput) => onChange({ ...step, output: next });
  const [domains, setDomains] = useState(() => sources.domains.join("\n"));
  const [viewDatabase, setViewDatabase] = useState(databaseId ?? "");
  const views = useDatabase(viewDatabase || null).data?.views ?? null;
  const target = useDatabase(output.kind === "rows" && output.databaseId ? output.databaseId : null).data ?? null;
  const urlColumns = (rowDb?.properties ?? []).filter((p) => p.type === "url");
  // Without the web on this server it can't be chosen, but what was saved can still be taken off.
  const web = !!info?.web;
  const problem = aiStepWarning(info);
  const tooMany = domainsProblem(sources);
  const values = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  const addField = (fields: Fields) => {
    setOutput({ kind: "fields", fields: [...fields, emptyField()] });
    focusNext(() => fieldToFill(values.current?.querySelectorAll("[data-ai-field]")[fields.length]));
  };
  const removeField = (fields: Fields, i: number) => {
    setOutput({ kind: "fields", fields: fields.filter((_, k) => k !== i) });
    focusNext(() => values.current?.querySelector<HTMLElement>("[data-ai-add-field]"));
  };

  const label = (text: string, input: ReactNode) => (
    <label className="block text-sm">
      <span className="mb-0.5 block text-xs text-neutral-500 dark:text-neutral-400">{text}</span>
      {input}
    </label>
  );
  const check = (checked: boolean, set: (v: boolean) => void, text: string, disabled = false) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="accent-blue-600" checked={checked} disabled={disabled} onChange={(e) => set(e.target.checked)} />
      {text}
    </label>
  );
  const hint = (text: ReactNode) => <p className="text-xs text-neutral-500 dark:text-neutral-400">{text}</p>;
  const warning = (text: string) => (
    <p className="text-xs text-amber-700 dark:text-amber-400" role="note">
      {text}
    </p>
  );
  const databaseOptions = databases.map((d) => (
    <option key={d.id} value={d.id}>
      {d.icon && <>{pageIcon(d.icon)} </>}
      {d.title || t("common.untitled")}
    </option>
  ));

  /** How the steps after this one use its result. */
  const resultHint = { text: "automation.aiTextHint", fields: "automation.aiFieldsHint", rows: "automation.aiRowsHint" } as const;
  const settings = (children: ReactNode) =>
    compact ? (
      <>
        <BehindInfo
          about={t("automation.aiResult")}
          help={
            <>
              <span className="mb-1.5 block">
                {t(resultHint[output.kind])} {output.kind === "rows" && t("automation.aiRowsMore")}
              </span>
              <span className="block">{t("automation.aiCostMore")}</span>
            </>
          }
        >
          {children}
        </BehindInfo>
        {/* What goes to another service, and what is counted, stays in sight. */}
        {hint(t("automation.aiCost"))}
      </>
    ) : (
      children
    );

  return (
    <div className={compact ? "space-y-2" : "space-y-3"} data-ai-step>
      {problem && warning(t(problem))}
      <div className="space-y-1">
        {label(t("automation.aiInstructions"), instructions)}
        {hint(
          compact ? (
            t("routine.what.onlyTodayNow")
          ) : (
            <LineWithHelp about={t("automation.aiInstructions")} text={t("automation.aiInstructionsHint")} more={t("automation.aiInstructionsMore")} />
          ),
        )}
      </div>

      {!hideSources &&
        plain(
          <fieldset className="space-y-2" data-ai-sources>
            <legend className="mb-1 text-sm font-medium">{t("automation.aiSources")}</legend>
            {hasRow && check(sources.row, (row) => setSources({ row }), t("automation.aiRow"))}
            {hasRow && (urlColumns.length > 0 || !!sources.rowUrl) && (
              <div className="space-y-1">
                {label(
                  t("automation.aiRowUrl"),
                  <Select className="w-full" value={sources.rowUrl ?? ""} onChange={(e) => setSources({ rowUrl: e.target.value || null })}>
                    <option value="">{t("automation.aiRowUrlNone")}</option>
                    {sources.rowUrl && !urlColumns.some((c) => c.id === sources.rowUrl) && <option value={sources.rowUrl}>—</option>}
                    {urlColumns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>,
                )}
                {sources.rowUrl && hint(t("automation.aiRowUrlHint"))}
              </div>
            )}

            <div>
              <span className="mb-0.5 block text-xs text-neutral-500 dark:text-neutral-400">{t("automation.aiViewRows")}</span>
              <div className="flex flex-wrap gap-2">
                <Select
                  value={viewDatabase}
                  aria-label={t("automation.aiViewDatabase")}
                  onChange={(e) => {
                    setViewDatabase(e.target.value);
                    setSources({ viewId: null });
                  }}
                >
                  <option value="">—</option>
                  {databaseOptions}
                </Select>
                <Select
                  value={!sources.viewId ? "" : views?.some((v) => v.id === sources.viewId) ? sources.viewId : OTHER_VIEW}
                  aria-label={t("automation.aiViewChoice")}
                  onChange={(e) => e.target.value !== OTHER_VIEW && setSources({ viewId: e.target.value || null })}
                >
                  <option value="">{t("automation.aiViewNone")}</option>
                  {sources.viewId && !views?.some((v) => v.id === sources.viewId) && <option value={OTHER_VIEW}>{t("automation.aiViewOther")}</option>}
                  {(views ?? []).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {check(sources.workspace, (workspace) => setSources({ workspace }), t("automation.aiWorkspace"))}
            <div className="space-y-1">
              {check(sources.web, (next) => setSources({ web: next }), t("automation.aiWeb"), !web && !sources.web)}
              {info && hint(t(web ? "automation.aiWebHint" : "automation.aiWebOff"))}
            </div>
            {(sources.web || (hasRow && !!sources.rowUrl) || sources.domains.length > 0) && (
              <div className="space-y-1">
                {label(
                  t("automation.aiDomains"),
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={domains}
                    onChange={(e) => {
                      setDomains(e.target.value);
                      setSources({ domains: websitesFromText(e.target.value) });
                    }}
                    aria-invalid={!!tooMany}
                    data-ai-domains
                  />,
                )}
                {tooMany && (
                  <p role="status" className="text-xs text-red-600 dark:text-red-400" data-ai-domains-problem>
                    {tooMany}
                  </p>
                )}
                {hint(t("automation.aiDomainsHint"))}
              </div>
            )}
            <AddressesBox
              sources={sources}
              onChange={(next) => onChange({ ...step, sources: next })}
              rows={2}
              classes={{
                label: "mb-0.5 block text-xs text-neutral-500 dark:text-neutral-400",
                input: inputClass,
                hint: "mt-1 text-xs text-neutral-500 dark:text-neutral-400",
              }}
              data-ai-addresses
            />
          </fieldset>,
        )}

      {plain(
        settings(
          <div className="flex flex-wrap items-end gap-3">
            {label(
              t("automation.aiDepth"),
              <Select value={step.depth} onChange={(e) => onChange({ ...step, depth: e.target.value as AiTaskDepth })}>
                {AI_TASK_DEPTHS.map((depth) => (
                  <option key={depth} value={depth}>
                    {t(`automation.aiDepth.${depth}` as MessageKey)}
                  </option>
                ))}
              </Select>,
            )}
            {label(
              t("automation.aiResult"),
              <Select
                value={output.kind}
                data-ai-output
                onChange={(e) => {
                  const kind = e.target.value as AiStepOutput["kind"];
                  setOutput(kind === "fields" ? { kind, fields: [emptyField()] } : kind === "rows" ? { kind, databaseId: "", max: 5, values: {} } : { kind });
                }}
              >
                {(["text", "fields", "rows"] as const).map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`automation.aiResult.${kind}` as MessageKey)}
                  </option>
                ))}
              </Select>,
            )}
          </div>,
        ),
      )}

      {!compact && output.kind === "text" && hint(t("automation.aiTextHint"))}
      {output.kind === "text" &&
        plain(
          <SwitchRow
            name="mayBeEmpty"
            label={t("routine.where.mayBeEmpty")}
            hint={t("routine.where.mayBeEmptyHint")}
            checked={!!output.mayBeEmpty}
            // Left out rather than false, so that a step left alone stays as it was stored.
            onChange={(on) => setOutput({ kind: "text", ...(on ? { mayBeEmpty: true } : {}) })}
          />,
        )}

      {output.kind === "fields" &&
        plain(
          <div ref={values} className="space-y-2" data-ai-fields>
            {output.fields.map((field, i) => {
              const set = (patch: Partial<Fields[number]>) => setOutput({ ...output, fields: output.fields.map((f, k) => (k === i ? { ...f, ...patch } : f)) });
              return (
                <div key={i} tabIndex={-1} className={`flex flex-wrap items-center gap-2 rounded-md ${FOCUS_RING}`} data-ai-field>
                  <input
                    className={`${inputClass} min-w-28 flex-1`}
                    value={field.name}
                    maxLength={60}
                    placeholder={t("automation.aiFieldName")}
                    aria-label={t("automation.aiFieldName")}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                  <Select value={field.type} aria-label={t("automation.aiFieldType")} onChange={(e) => set({ type: e.target.value as AiStepFieldType })}>
                    {AI_STEP_FIELD_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`automation.aiFieldType.${type}` as MessageKey)}
                      </option>
                    ))}
                  </Select>
                  <input
                    className={`${inputClass} min-w-40 flex-[2]`}
                    value={field.hint}
                    maxLength={300}
                    placeholder={t("automation.aiFieldHint")}
                    aria-label={t("automation.aiFieldHint")}
                    onChange={(e) => set({ hint: e.target.value })}
                  />
                  {output.fields.length > 1 && (
                    <button
                      type="button"
                      className="rounded p-1 text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
                      title={t("automation.aiRemoveField")}
                      aria-label={t("automation.aiRemoveField")}
                      onClick={() => removeField(output.fields, i)}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
            {output.fields.length < AI_STEP_FIELDS_MAX && (
              <Button type="button" variant="ghost" onClick={() => addField(output.fields)} data-ai-add-field>
                <Plus size={14} /> {t("automation.aiAddField")}
              </Button>
            )}
            {!compact && hint(t("automation.aiFieldsHint"))}
          </div>,
        )}

      {output.kind === "rows" && (
        <div className="space-y-2" data-ai-rows>
          {plain(
            <div className="space-y-2">
              {label(
                t("automation.aiRowsDatabase"),
                // The values, the kinds and the rating belong to the columns of one database.
                <Select value={output.databaseId} data-ai-rows-database onChange={(e) => setOutput({ kind: "rows", databaseId: e.target.value, max: output.max, values: {} })}>
                  <option value="">—</option>
                  {databaseOptions}
                </Select>,
              )}
              <RowsFound key={output.databaseId} value={output} onChange={setOutput} database={target} />
            </div>,
          )}
          {!compact &&
            hint(<LineWithHelp about={t("automation.aiResult.rows")} text={t("automation.aiRowsHint")} more={t("automation.aiRowsMore")} />)}
          {target && (
            <>
              <span className="block text-xs text-neutral-500 dark:text-neutral-400">{t("automation.aiRowsValues")}</span>
              {columnValues({ ...target, properties: target.properties.filter((p) => !ownColumns(output).has(p.id)) }, output.values, (values) => setOutput({ ...output, values }))}
            </>
          )}
        </div>
      )}

      {!compact &&
        hint(<LineWithHelp about={t("button.step.ai")} text={t("automation.aiCost")} more={t("automation.aiCostMore")} />)}
    </div>
  );
}

import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftToLine, ArrowRightToLine, BellRing, Check, Copy, CopyPlus, EyeOff, Info, Trash2, WrapText, X } from "lucide-react";
import {
  calcLabel,
  CURRENCIES,
  type CalcFunction,
  t,
  COMPUTED_TYPES,
  CREATABLE_TYPES,
  STRUCTURAL_TYPES,
  hasOptions,
  type OptionChange,
  type SelectOption,
  calcFunctionsFor,
  type DatabaseProperty,
  type PropertyConfig,
  type PropertyTried,
  type PropertyType,
  PROPERTY_DESCRIPTION_MAX,
  PROPERTY_VISIBILITIES,
  type PropertyVisibility,
  ROLLUP_VALUE_FUNCTIONS,
  isFilterGroup,
  pruneFilterGroup,
  type DatabaseData,
  type FilterGroup,
  type MessageKey,
  type RollupFunction,
  columnDefault,
  DEFAULT_DAYS_MAX,
  DEFAULT_VALUE_TYPES,
  type CellValue,
  type ColumnDefault,
} from "@whispmind/shared";
import { CheckSetting } from "../components/HelpSign";
import { AddRuleButtons, FilterGroupRows, IdentityOperatorsContext, newFilter, type SaveTree } from "./Filters";
import { typeLabel } from "./format";
import { columnProblem, dbKey, readDatabaseSnapshot, useDatabase } from "./hooks";
import { pageTitle } from "../lib/tree";
import { readButtonConfig } from "../buttons/buttonConfig";
import { ButtonEditor, mayEditButton } from "../buttons/ButtonEditor";
import { FormulaText } from "../buttons/FormulaText";
import { formulaProblem } from "../buttons/values";
import { OptionsEditor } from "./OptionsEditor";
import { api } from "../lib/api";
import { askConfirm, showAlert } from "../lib/confirm";
import { forInputMethod, isUntouched, noteText } from "../lib/focus";
import { menuField } from "../lib/mobile";
import { visibilityLabel } from "./propertyVisibility";
import { Cell } from "./Cell";
import { RemindPreset } from "./RemindPreset";
import { useSession } from "../lib/session";
import { isRtl } from "../lib/direction";

/** The types whose values can be too long for their column, and go on over several lines when it wraps. The title always does. */
const WRAPPING: readonly PropertyType[] = ["text", "url", "email", "phone", "multi_select", "person", "created_by", "last_edited_by", "relation", "rollup", "formula", "file"];

/** Asks before a column takes another type: with how many of its values would be lost by it, which the server finds out by trying. */
async function confirmType(databaseId: string, prop: DatabaseProperty, type: PropertyType): Promise<boolean> {
  const named = { name: prop.name, type: typeLabel(type) };
  let tried: PropertyTried;
  try {
    tried = await api<PropertyTried>(`/databases/${databaseId}/properties/${prop.id}`, { method: "PATCH", body: { type, dryRun: true } });
  } catch (err) {
    // What can't be tried isn't asked either: the answer would be a guess.
    void showAlert(columnProblem(err));
    return false;
  }
  if (!tried.cleared) return askConfirm(t("property.confirmType", named));
  return askConfirm(t("property.confirmTypeClears", { ...named, count: tried.cleared, total: tried.cleared + tried.converted }), { danger: true });
}

/** Settings of a column: name, what it is for, type, type options, wrap, insert beside, copy, hide, delete. */
export function PropertyMenu({
  prop,
  properties,
  databaseId,
  data,
  onRename,
  onChangeType,
  onChangeConfig,
  onReorderOptions,
  onAddOption,
  onChangeOption,
  onDeleteOption,
  onDescribe,
  wrapped,
  onWrap,
  onInsert,
  onDuplicate,
  copying,
  onHide,
  onHideEverywhere,
  onDelete,
}: {
  prop: DatabaseProperty;
  /** Every column of the database (rollups pick one of its relations). */
  properties: DatabaseProperty[];
  databaseId: string;
  /** The database the column is in, as the caller already has it (the reminder dialog needs its id and columns only). */
  data: DatabaseData;
  onRename: (name: string) => void;
  onChangeType: (type: PropertyType) => void;
  onChangeConfig: (config: PropertyConfig) => void;
  /** Saves the order of the options on its own, as the list of their ids. Absent: it can't be changed here. */
  onReorderOptions?: (ids: string[]) => void;
  /** Adds one option to those the server has. Absent: none can be added here. */
  onAddOption?: (option: SelectOption) => void;
  /** Changes one option among those the server has: what of it changes, never the others as this menu knows them. */
  onChangeOption: (change: OptionChange) => void;
  /** Deletes the option of this id, and empties the cells that hold it. */
  onDeleteOption: (id: string, ifUnused: boolean) => void;
  /** Saves what the column is for, on its own; an empty text for nothing. Absent: it isn't shown here. */
  onDescribe?: (description: string) => void;
  /** Whether long values go on over several lines in this view. */
  wrapped?: boolean;
  onWrap?: (wrap: boolean) => void;
  /** Adds a column beside this one. */
  onInsert?: (side: "left" | "right") => void;
  /** Copies the column, with its values or without. */
  onDuplicate?: (values: boolean) => void;
  /** A copy is being made, and no other can be asked for until it is there. */
  copying?: boolean;
  onHide?: () => void;
  /** Hides the property in every view of the database. */
  onHideEverywhere?: () => void;
  onDelete: () => void;
}) {
  // What was typed as the name, and not saved yet. Without it the field shows the name as it is now, and saves nothing.
  const [typed, setTyped] = useState<string | null>(null);
  const [buttonEditor, setButtonEditor] = useState(false);
  const [reminder, setReminder] = useState(false);
  const { user } = useSession();
  const qc = useQueryClient();
  const commitName = () => {
    const name = typed?.trim();
    setTyped(null);
    if (name && name !== prop.name) onRename(name);
  };
  const isNumeric = prop.type === "number" || prop.type === "currency" || prop.type === "percent" || prop.type === "formula";
  const isCurrency = prop.type === "currency" || (prop.type === "formula" && prop.config.formulaFormat === "currency");
  const field = "w-full rounded border border-neutral-200 bg-transparent px-2 py-1 touch:min-h-11 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900";
  const entry = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-start touch:min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-800";
  // Still there for the keyboard's focus while a copy is made (see `copying`).
  const copyEntry = { "aria-disabled": copying || undefined, className: `${entry} aria-disabled:cursor-progress aria-disabled:opacity-50` };
  const ownValues = prop.type !== "title" && !COMPUTED_TYPES.includes(prop.type);
  const button = readButtonConfig(prop.config.button);
  /** The button as the server has it now: a page reads its database again every few seconds, and not at all while its tab is in the back. */
  const storedButton = async () => {
    const now = await readDatabaseSnapshot(`/databases/${databaseId}`, qc.getQueryData(dbKey(databaseId))).catch(() => null);
    return (now?.properties.find((p) => p.id === prop.id) ?? prop).config.button;
  };

  return (
    <div className="space-y-2 p-1">
      <input
        ref={menuField}
        aria-label={t("property.name")}
        value={typed ?? prop.name}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => e.key === "Enter" && !forInputMethod(e.nativeEvent) && commitName()}
        className={field}
      />
      {onDescribe && <Description text={prop.config.description ?? ""} onSave={onDescribe} field={field} />}
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("property.type")}</span>
        <select
          aria-label={t("property.type")}
          className={field}
          value={prop.type}
          disabled={prop.type === "title" || STRUCTURAL_TYPES.includes(prop.type)}
          onChange={(e) => {
            const next = e.target.value as PropertyType;
            void confirmType(databaseId, prop, next).then((ok) => ok && onChangeType(next));
          }}
        >
          {(prop.type === "title" || STRUCTURAL_TYPES.includes(prop.type) ? [prop.type] : CREATABLE_TYPES.filter((t) => !STRUCTURAL_TYPES.includes(t))).map((t) => (
            <option key={t} value={t}>
              {typeLabel(t)}
            </option>
          ))}
        </select>
      </label>

      {prop.type === "button" && (
        <button type="button" className={`${field} text-start hover:bg-neutral-50 dark:hover:bg-neutral-800`} onClick={() => void mayEditButton(button.reading).then((may) => may && setButtonEditor(true))} data-configure-button>
          {t("button.configure")}…
          {button.reading === "unreadable" && (
            <span className="block text-xs text-amber-700 dark:text-amber-400" data-button-unreadable>
              {t("button.unreadable")}
            </span>
          )}
        </button>
      )}
      {buttonEditor && (
        <ButtonEditor
          initial={button.config}
          stored={prop.config.button}
          readStored={storedButton}
          pageId={null}
          rowDatabaseId={databaseId}
          defaultLabel={prop.name}
          onClose={() => setButtonEditor(false)}
          onSave={(saved) => {
            onChangeConfig({ ...prop.config, button: saved });
            setButtonEditor(false);
          }}
        />
      )}
      {prop.type === "formula" && <FormulaEditor prop={prop} properties={properties} onChange={onChangeConfig} field={field} />}
      {isCurrency && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("property.currency")}</span>
          <select className={field} value={prop.config.currency ?? "EUR"} onChange={(e) => onChangeConfig({ ...prop.config, currency: e.target.value })}>
            {/* Another one, which an app or a script gave it, is named too: the first of the list would look chosen. */}
            {[...new Set<string>([...CURRENCIES, prop.config.currency ?? "EUR"])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      {isNumeric && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{prop.type === "formula" ? t("property.decimalsFormula") : t("property.decimals")}</span>
          <select
            className={field}
            value={prop.config.decimals ?? ""}
            onChange={(e) => onChangeConfig({ ...prop.config, decimals: e.target.value === "" ? undefined : Number(e.target.value) })}
          >
            <option value="">{t("property.decimalsAuto")}</option>
            {[0, 1, 2, 3, 4].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      )}
      {prop.type === "percent" && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("property.showAs")}</span>
          <select
            className={field}
            value={prop.config.showAs ?? "number"}
            onChange={(e) => onChangeConfig({ ...prop.config, showAs: e.target.value === "bar" ? "bar" : undefined })}
          >
            <option value="number">{t("property.showAsNumber")}</option>
            <option value="bar">{t("property.showAsBar")}</option>
          </select>
        </label>
      )}
      {prop.type === "unique_id" && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("property.prefix")}</span>
          <input
            className={field}
            defaultValue={prop.config.prefix ?? ""}
            maxLength={20}
            placeholder="TASK"
            onFocus={noteText}
            onBlur={(e) => {
              if (isUntouched(e.target)) return;
              const prefix = e.target.value.replace(/[^\p{L}\p{N}_]/gu, "").slice(0, 20);
              e.target.value = prefix;
              if (prefix !== (prop.config.prefix ?? "")) onChangeConfig({ ...prop.config, prefix: prefix || undefined });
            }}
          />
          <span className="mt-0.5 block text-xs text-neutral-500">{t("property.prefixHelp")}</span>
        </label>
      )}
      {prop.type === "relation" && <RelationInfo prop={prop} />}
      {prop.type === "rollup" && <RollupSettings prop={prop} properties={properties} onChange={onChangeConfig} field={field} />}
      {prop.type === "date" && (
        <label className="flex items-center gap-2 px-1">
          <input type="checkbox" checked={!!prop.config.includeTime} onChange={(e) => onChangeConfig({ ...prop.config, includeTime: e.target.checked })} />
          {t("property.includeTime")}
        </label>
      )}
      {prop.type === "file" && <CheckSetting plain className="px-1" label={t("property.useAsCover")} checked={!!prop.config.cover} onChange={(e) => onChangeConfig({ ...prop.config, cover: e.target.checked || undefined })} data-use-as-cover />}
      {hasOptions(prop.type) && <OptionsEditor databaseId={databaseId} prop={prop} onChange={onChangeOption} onDelete={onDeleteOption} onReorder={onReorderOptions} onAdd={onAddOption} />}
      {DEFAULT_VALUE_TYPES.includes(prop.type) && <DefaultValue prop={prop} onChange={onChangeConfig} field={field} />}
      {/* Guests can't set up steps that tell people. */}
      {prop.type === "date" && user && user.role !== "guest" && (
        <>
          <button type="button" className={`${field} flex items-center gap-2 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800`} onClick={() => setReminder(true)} data-remind-before>
            <BellRing size={14} /> {t("property.remind")}
          </button>
          {reminder && <RemindPreset data={data} column={prop} onClose={() => setReminder(false)} />}
        </>
      )}
      {prop.type !== "title" && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rowProps.visibility.title")}</span>
          <select
            className={field}
            value={prop.config.pageVisibility ?? "always"}
            onChange={(e) => {
              const { pageVisibility: _old, ...rest } = prop.config;
              const v = e.target.value as PropertyVisibility;
              onChangeConfig(v === "always" ? rest : { ...rest, pageVisibility: v });
            }}
            data-page-visibility
          >
            {PROPERTY_VISIBILITIES.map((v) => (
              <option key={v} value={v}>
                {visibilityLabel(v)}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="border-t border-neutral-200 pt-1 dark:border-neutral-700">
        {onWrap && WRAPPING.includes(prop.type) && (
          <button onClick={() => onWrap(!wrapped)} aria-pressed={!!wrapped} className={entry} data-wrap-column>
            <WrapText size={14} /> {t("property.wrap")} {wrapped && <Check size={14} className="ms-auto text-blue-600 dark:text-blue-400" />}
          </button>
        )}
        {/* "left" is before, "right" after it: the texts and icons name the side that is on the screen. The title is always the first column. */}
        {onInsert && prop.type !== "title" && (
          <button onClick={() => onInsert("left")} className={entry} data-insert-column="left">
            {isRtl() ? <ArrowRightToLine size={14} /> : <ArrowLeftToLine size={14} />} {isRtl() ? t("property.insertRight") : t("property.insertLeft")}
          </button>
        )}
        {onInsert && (
          <button onClick={() => onInsert("right")} className={entry} data-insert-column="right">
            {isRtl() ? <ArrowLeftToLine size={14} /> : <ArrowRightToLine size={14} />} {isRtl() ? t("property.insertLeft") : t("property.insertRight")}
          </button>
        )}
        {onDuplicate && prop.type !== "title" && (
          <button onClick={() => onDuplicate(true)} {...copyEntry} data-duplicate-column>
            <Copy size={14} /> {t("property.duplicate")}
          </button>
        )}
        {onDuplicate && ownValues && (
          <button onClick={() => onDuplicate(false)} {...copyEntry} data-duplicate-empty>
            <CopyPlus size={14} /> {t("property.duplicateEmpty")}
          </button>
        )}
        {onHide && (
          <button onClick={onHide} className={entry}>
            <EyeOff size={14} /> {t("property.hideInView")}
          </button>
        )}
        {onHideEverywhere && (
          <button onClick={onHideEverywhere} className={entry}>
            <EyeOff size={14} /> {t("property.hideInAllViews")}
          </button>
        )}
        {prop.type !== "title" && (
          <button
            onClick={() => void askConfirm(t("property.confirmDelete", { name: prop.name }), { danger: true }).then((ok) => ok && onDelete())}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-red-600 touch:min-h-11 hover:bg-red-50 dark:hover:bg-red-950"
          >
            <Trash2 size={14} /> {t("property.delete")}
          </button>
        )}
      </div>
    </div>
  );
}

/** What the column is for: saved as the field is left. A column without a description only offers to add one. */
function Description({ text, onSave, field }: { text: string; onSave: (text: string) => void; field: string }) {
  // As for the name: what was typed and isn't saved yet.
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  if (!text && !open && typed === null)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 rounded px-2 py-1 text-xs text-neutral-500 touch:min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-800" data-add-description>
        <Info size={13} /> {t("property.descriptionAdd")}
      </button>
    );
  return (
    <textarea
      autoFocus={open}
      aria-label={t("property.description")}
      placeholder={t("property.descriptionHint")}
      rows={2}
      maxLength={PROPERTY_DESCRIPTION_MAX}
      value={typed ?? text}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={() => {
        const next = typed?.trim();
        setTyped(null);
        if (next !== undefined && next !== text) onSave(next);
      }}
      className={`${field} block max-h-40 resize-y text-xs leading-5 [field-sizing:content]`}
      data-column-description
    />
  );
}

/**
 * "Default value": what new rows hold in the column when neither the request nor their template gives one. Edited like
 * one of its cells; a person column offers the person who adds the row, a date column a day counted from the day it is
 * added.
 */
function DefaultValue({ prop, onChange, field }: { prop: DatabaseProperty; onChange: (config: PropertyConfig) => void; field: string }) {
  const current = columnDefault(prop);
  const set = (value: ColumnDefault | null) => {
    const { default: _old, ...rest } = prop.config;
    onChange(value === null ? rest : { ...rest, default: value });
  };
  const title = <span className="mb-0.5 block text-xs text-neutral-500">{t("property.default")}</span>;
  const help = <span className="mt-0.5 block text-xs text-neutral-500">{t("property.defaultHelp")}</span>;
  if (prop.type === "person") {
    return (
      <label className="block" data-default-value>
        {title}
        <select className={field} value={current ? "creator" : ""} onChange={(e) => set(e.target.value ? { kind: "creator" } : null)}>
          <option value="">{t("property.defaultNone")}</option>
          <option value="creator">{t("property.defaultCreator")}</option>
        </select>
        {help}
      </label>
    );
  }
  if (prop.type === "date") {
    const rule = current && typeof current === "object" && !Array.isArray(current) && current.kind === "today" ? current : null;
    const mode = !rule ? "" : rule.plusDays === 0 ? "today" : "later";
    return (
      <div data-default-value>
        <label className="block">
          {title}
          <select
            className={field}
            value={mode}
            onChange={(e) => set(e.target.value === "" ? null : { kind: "today", plusDays: e.target.value === "today" ? 0 : 1 })}
          >
            <option value="">{t("property.defaultNone")}</option>
            <option value="today">{t("property.defaultToday")}</option>
            <option value="later">{t("property.defaultInDays")}</option>
          </select>
        </label>
        {rule && mode === "later" && (
          <label className="mt-1 flex items-center gap-2 text-xs text-neutral-500">
            <input
              key={rule.plusDays}
              type="number"
              min={0}
              max={DEFAULT_DAYS_MAX}
              defaultValue={rule.plusDays}
              onBlur={(e) => {
                const days = Number(e.target.value);
                if (Number.isInteger(days) && days >= 0 && days <= DEFAULT_DAYS_MAX) {
                  if (days !== rule.plusDays) set({ kind: "today", plusDays: days });
                } else e.target.value = String(rule.plusDays);
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className={`${field} w-20`}
            />
            {t("property.defaultDays")}
          </label>
        )}
        {help}
      </div>
    );
  }
  return (
    <div data-default-value>
      {title}
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1 rounded border border-neutral-200 dark:border-neutral-700">
          <Cell
            prop={prop}
            value={current as CellValue}
            rowId=""
            people={{}}
            editable
            variant="panel"
            // An unticked box is no default: new rows are unticked anyway.
            onChange={(value) => set(value === null || value === false ? null : (value as ColumnDefault))}
          />
        </div>
        {current !== null && (
          <button type="button" title={t("property.defaultClear")} aria-label={t("property.defaultClear")} className="text-neutral-400 hover:text-red-600" onClick={() => set(null)}>
            <X size={14} />
          </button>
        )}
      </div>
      {help}
    </div>
  );
}

function RelationInfo({ prop }: { prop: DatabaseProperty }) {
  const target = useDatabase(prop.config.databaseId ?? "");
  return (
    <p className="px-1 text-xs text-neutral-500">
      {t("relation.linkedTo")}{" "}
      <span className="font-medium text-neutral-700 dark:text-neutral-200">{target.data ? pageTitle(target.data.title) : t("relation.unavailable")}</span>
      {prop.config.twinPropertyId ? t("relation.twoWay") : t("relation.oneWay")}
    </p>
  );
}

const ROLLUP_DATE_TYPES: PropertyType[] = ["date", "created_time", "last_edited_time", "formula", "rollup"];

function rollupFunctionLabel(f: string) {
  if (f === "show_original") return t("rollup.showOriginal");
  if ((ROLLUP_VALUE_FUNCTIONS as readonly string[]).includes(f)) return t(`rollup.fn.${f}` as MessageKey);
  return calcLabel(f as CalcFunction);
}

function RollupSettings({
  prop,
  properties,
  onChange,
  field,
}: {
  prop: DatabaseProperty;
  properties: DatabaseProperty[];
  onChange: (config: PropertyConfig) => void;
  field: string;
}) {
  const relations = properties.filter((p) => p.type === "relation");
  const relation = relations.find((p) => p.id === prop.config.relationPropertyId);
  const target = useDatabase(relation?.config.databaseId ?? "");
  // A rollup can read another rollup (its values are combined again), but not a relation.
  const targets = (target.data?.properties ?? []).filter((p) => p.type !== "relation" && p.id !== prop.id);
  const targetProp = targets.find((p) => p.id === prop.config.targetPropertyId);
  const functions = !targetProp
    ? []
    : targetProp.type === "rollup"
      ? calcFunctionsFor("number")
      : ["show_original", ...calcFunctionsFor(targetProp.type), ...ROLLUP_VALUE_FUNCTIONS];
  const fn = prop.config.rollupFunction ?? "show_original";
  const ordered = fn === "latest_value" || fn === "earliest_value";
  const dates = (target.data?.properties ?? []).filter((p) => ROLLUP_DATE_TYPES.includes(p.type) && p.id !== prop.id);
  if (!relations.length) return <p className="px-1 text-xs text-neutral-500">{t("rollup.needsRelation")}</p>;
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("type.relation")}</span>
        <select
          aria-label={t("rollup.relationLabel")}
          className={field}
          value={prop.config.relationPropertyId ?? ""}
          onChange={(e) => onChange({ ...prop.config, relationPropertyId: e.target.value, targetPropertyId: undefined, rollupFunction: undefined, rollupFilter: null, rollupDateProperty: null })}
        >
          <option value="">{t("common.choose")}</option>
          {relations.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {relation && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rollup.property")}</span>
          <select
            aria-label={t("rollup.propertyLabel")}
            className={field}
            value={prop.config.targetPropertyId ?? ""}
            onChange={(e) => {
              const next = targets.find((p) => p.id === e.target.value);
              // Another rollup's values are combined again: start from a count rather than a list.
              const rollupFunction = next?.type === "rollup" ? "count_all" : prop.config.rollupFunction ?? "show_original";
              onChange({ ...prop.config, targetPropertyId: e.target.value, rollupFunction });
            }}
          >
            <option value="">{t("common.choose")}</option>
            {targets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {targetProp && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rollup.calc")}</span>
          <select
            aria-label={t("rollup.calcLabel")}
            className={field}
            value={fn}
            onChange={(e) => onChange({ ...prop.config, rollupFunction: e.target.value as RollupFunction })}
          >
            {functions.map((f) => (
              <option key={f} value={f}>
                {rollupFunctionLabel(f)}
              </option>
            ))}
          </select>
        </label>
      )}
      {targetProp && ordered && (
        <label className="block">
          <span className="mb-0.5 block text-xs text-neutral-500">{t("rollup.dateProperty")}</span>
          <select
            aria-label={t("rollup.dateProperty")}
            className={field}
            value={prop.config.rollupDateProperty ?? ""}
            onChange={(e) => onChange({ ...prop.config, rollupDateProperty: e.target.value || null })}
          >
            <option value="">{t("common.choose")}</option>
            {dates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {targetProp && target.data && <RollupFilter data={target.data} config={prop.config} onChange={onChange} />}
    </div>
  );
}

/** Only the related rows that match these conditions are combined. */
function RollupFilter({ data, config, onChange }: { data: DatabaseData; config: PropertyConfig; onChange: (config: PropertyConfig) => void }) {
  const stored = config.rollupFilter ?? null;
  const tree: FilterGroup = !stored ? { mode: "and", children: [] } : isFilterGroup(stored) ? stored : { mode: "and", children: [stored] };
  const properties = data.properties.filter((p) => p.type !== "button");
  const fresh = () => (properties[0] ? newFilter(properties[0], data) : null);
  const save: SaveTree = (edit) => onChange({ ...config, rollupFilter: pruneFilterGroup(edit(tree), () => true) });
  return (
    <IdentityOperatorsContext.Provider value={false}>
      <div className="space-y-1.5 text-sm" data-rollup-filter>
        <span className="block text-xs text-neutral-500">{t("rollup.filter")}</span>
        {tree.children.length > 0 && (
          <div className="space-y-1.5 overflow-x-auto">
            <FilterGroupRows data={data} tree={tree} group={tree} path={[]} save={save} fresh={fresh} />
          </div>
        )}
        <div className="flex items-center text-xs">
          <AddRuleButtons tree={tree} path={[]} save={save} fresh={fresh} ruleLabel={t("rollup.addFilter")} />
        </div>
      </div>
    </IdentityOperatorsContext.Provider>
  );
}

const FORMATS = ["number", "currency", "percent", "percent_ratio"] as const;

function FormulaEditor({
  prop,
  properties,
  onChange,
  field,
}: {
  prop: DatabaseProperty;
  properties: DatabaseProperty[];
  onChange: (config: PropertyConfig) => void;
  field: string;
}) {
  const [expression, setExpression] = useState(prop.config.expression ?? "");
  const problem = useMemo(() => formulaProblem(expression, properties), [expression, properties]);
  const currency = useSession().user?.defaultCurrency ?? "EUR";
  const dirty = expression !== (prop.config.expression ?? "");
  const save = () => onChange({ ...prop.config, expression });

  return (
    <div className="space-y-2">
      <FormulaText
        value={expression}
        onChange={setExpression}
        columns={properties.filter((p) => p.id !== prop.id)}
        problem={problem}
        onSubmit={save}
        field={field}
        action={
          <button
            type="button"
            disabled={!dirty || !!problem}
            onClick={save}
            className="rounded bg-neutral-900 px-3 py-1 text-xs text-white enabled:hover:bg-neutral-700 disabled:opacity-40 dark:bg-white dark:text-neutral-900"
          >
            {t("formula.save")}
          </button>
        }
      />
      <label className="block">
        <span className="mb-0.5 block text-xs text-neutral-500">{t("formula.numberFormat")}</span>
        <select
          aria-label={t("formula.numberFormat")}
          className={field}
          value={prop.config.formulaFormat ?? "number"}
          onChange={(e) => {
            const formulaFormat = e.target.value as (typeof FORMATS)[number];
            onChange({ ...prop.config, formulaFormat, ...(formulaFormat === "currency" && !prop.config.currency ? { currency, decimals: 2 } : {}) });
          }}
        >
          {FORMATS.map((f) => (
            <option key={f} value={f}>
              {f === "percent_ratio" ? t("formula.percentRatio") : typeLabel(f)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

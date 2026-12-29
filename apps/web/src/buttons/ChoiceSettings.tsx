import { useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import { choiceKindOf, storedChoices, t, type ButtonConfig, type DatabaseData, type DatabaseProperty, type FormField } from "@whispmind/shared";
import { Select } from "../components/ui";
import { useDatabaseList } from "../database/hooks";
import { api } from "../lib/api";
import { pageIcon } from "../lib/icons";
import { inputClass } from "./StepsEditor";

/*
 * The settings of a question beside its name and type: where its choices come from, whether an answer holds several of them, and what it
 * starts with.
 */

const databaseQuery = (id: string) => ({
  queryKey: ["database", id],
  queryFn: async () => (await api<{ database: DatabaseData }>(`/databases/${id}`)).database,
});

/** A question that becomes one of another type, without the settings that this one may not have. */
export function fieldOfType({ source: _source, multiple: _multiple, default: _default, ...field }: FormField, type: FormField["type"]): FormField {
  return { ...field, type };
}

/** The question with this column to choose from. Of options the names are stored too, for apps that don't know the setting; of rows nothing is. */
function chooseFrom({ options: _options, ...field }: FormField, databaseId: string, column: DatabaseProperty | undefined): FormField {
  const kind = column && choiceKindOf(column.type);
  const names = kind === "options" ? storedChoices(column!.config.options ?? []) : [];
  const { default: start, ...rest } = field;
  return { ...rest, ...(start && kind !== "rows" ? { default: start } : {}), source: { databaseId, propertyId: column?.id ?? "" }, ...(names.length ? { options: names } : {}) };
}

/** A button as it is saved: with the names that the columns of its questions have by now. Those that can't be read keep what was stored. */
export function withFreshChoices(qc: QueryClient, config: ButtonConfig): ButtonConfig {
  if (!config.form) return config;
  const fields = config.form.fields.map((field) => {
    const column = field.source && qc.getQueryData<DatabaseData>(databaseQuery(field.source.databaseId).queryKey)?.properties?.find((p) => p.id === field.source!.propertyId);
    return column ? chooseFrom(field, field.source!.databaseId, column) : field;
  });
  return { ...config, form: { ...config.form, fields } };
}

/** What the questions take from columns, for what is said of a public form: options, which it shows, and rows, which it can't. */
export function useSourceKinds(fields: readonly FormField[]): { options: boolean; rows: boolean } {
  const sources = fields.flatMap((f) => (f.source?.databaseId ? [f.source] : []));
  const ids = [...new Set(sources.map((s) => s.databaseId))];
  const read = useQueries({ queries: ids.map(databaseQuery) });
  const kinds = sources.map(({ databaseId, propertyId }) => {
    const column = read[ids.indexOf(databaseId)]?.data?.properties?.find((p) => p.id === propertyId);
    return column && choiceKindOf(column.type);
  });
  return { options: kinds.includes("options"), rows: kinds.includes("rows") };
}

export function ChoiceSettings({ field, onChange }: { field: FormField; onChange: (field: FormField) => void }) {
  const tick = (label: string, checked: boolean, set: (on: boolean) => void) => (
    <label className="flex items-center gap-1 text-xs touch:min-h-11">
      <input type="checkbox" className="accent-blue-600" checked={checked} onChange={(e) => set(e.target.checked)} />
      {label}
    </label>
  );
  const { source, options, multiple: _multiple, default: _start, ...rest } = field;
  if (field.type === "date") return tick(t("button.startToday"), field.default === "today", (on) => onChange(on ? { ...field, default: "today" } : rest));
  if (field.type !== "select") return null;
  const names = options ? { options } : {};
  return (
    // Never as wide as the longest name in its lists asks for.
    <div className="min-w-0 basis-full space-y-2" data-choice-settings>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={source ? "column" : "typed"}
          aria-label={t("button.options")}
          onChange={(e) => {
            const { source: _before, ...typed } = field;
            onChange(e.target.value === "column" ? { ...field, source: { databaseId: "", propertyId: "" } } : typed);
          }}
          data-choice-source
        >
          <option value="typed">{t("button.choicesTyped")}</option>
          <option value="column">{t("button.choicesColumn")}</option>
        </Select>
        {source ? (
          <ColumnPicker field={field} source={source} onChange={onChange} />
        ) : (
          <input
            className={`${inputClass} min-w-48 flex-1`}
            // Names that a column gave come here as the choices come from it no more.
            defaultValue={(options ?? []).join(", ")}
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
      <div className="flex flex-wrap items-center gap-x-4">
        {tick(t("button.multiple"), !!field.multiple, (on) => onChange({ ...rest, ...names, ...(source ? { source } : {}), ...(on ? { multiple: true } : {}) }))}
        {field.multiple && <StartsAll field={field} tick={tick} onChange={onChange} />}
      </div>
    </div>
  );
}

/** Not for rows, of which there may be hundreds. */
function StartsAll({ field, tick, onChange }: { field: FormField; tick: (label: string, checked: boolean, set: (on: boolean) => void) => React.ReactNode; onChange: (field: FormField) => void }) {
  const { rows } = useSourceKinds([field]);
  if (rows) return null;
  const { default: _start, ...rest } = field;
  return tick(t("button.startAll"), field.default === "all", (on) => onChange(on ? { ...field, default: "all" } : rest));
}

function ColumnPicker({ field, source, onChange }: { field: FormField; source: NonNullable<FormField["source"]>; onChange: (field: FormField) => void }) {
  const databases = useDatabaseList();
  const database = useQuery({ ...databaseQuery(source.databaseId), enabled: !!source.databaseId });
  const columns = database.data?.properties?.filter((p) => choiceKindOf(p.type)) ?? [];
  const known = !source.databaseId || databases.data?.some((d) => d.id === source.databaseId);
  const gone = database.isError || (!!database.data && !!source.propertyId && !columns.some((p) => p.id === source.propertyId));
  return (
    <>
      {/* On a phone each goes on a line of its own, where its name can be read. */}
      <Select
        className="min-w-40 flex-1 max-sm:basis-full"
        value={source.databaseId}
        aria-label={t("button.database")}
        onChange={(e) => onChange(chooseFrom(field, e.target.value, undefined))}
        data-choice-database
      >
        <option value="">—</option>
        {!known && <option value={source.databaseId}>…</option>}
        {(databases.data ?? []).map((d) => (
          <option key={d.id} value={d.id}>
            {d.icon && <>{pageIcon(d.icon)} </>}
            {d.title || t("common.untitled")}
          </option>
        ))}
      </Select>
      <Select
        className="min-w-40 flex-1 max-sm:basis-full"
        value={source.propertyId}
        aria-label={t("automation.column")}
        disabled={!columns.length}
        onChange={(e) => onChange(chooseFrom(field, source.databaseId, columns.find((p) => p.id === e.target.value)))}
        data-choice-column
      >
        <option value="">—</option>
        {source.propertyId && !columns.some((p) => p.id === source.propertyId) && <option value={source.propertyId}>…</option>}
        {columns.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </Select>
      {gone ? (
        <p className="basis-full text-xs text-amber-700 dark:text-amber-400" role="note">
          {t("button.choicesGone")}
        </p>
      ) : (
        database.data && !columns.length && <p className="basis-full text-xs text-neutral-500">{t("button.choicesNone")}</p>
      )}
    </>
  );
}

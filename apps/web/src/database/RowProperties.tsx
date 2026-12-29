import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, Info } from "lucide-react";
import {
  atLeast,
  hasOptions,
  propertiesDisplayOf,
  PROPERTY_VISIBILITIES,
  splitRowProperties,
  type DatabaseProperty,
  type DatabaseRow,
  type PageRole,
  type PropertiesDisplay,
  type PropertyVisibility,
  type RelatedRow,
  type SelectOption,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { useOfflineQueue, withQueuedRow } from "../lib/offline";
import { Cell } from "./Cell";
import { PropertyIcon } from "./icons";
import { newOption } from "./OptionPicker";
import { OPTIONS_WIDTH, OptionsEditor } from "./OptionsEditor";
import { t } from "@whispmind/shared";
import { RowStructure } from "./subItems";
import { showAlert } from "../lib/confirm";
import { Popover } from "./Popover";
import { useSession } from "../lib/session";
import { useColumnNote } from "./ColumnNote";
import { visibilityLabel } from "./propertyVisibility";
import { optionIds, startOrderSave, withOptionEdit, withOptionOrder, withOptionsChange, type OptionsChange } from "./optionOrder";
import { columnMutationKey, columnPath, columnProblem, columnsSettled, useCellSave, withCellsUnderWay } from "./hooks";
import { dirFor } from "../lib/direction";

interface RowData {
  properties: DatabaseProperty[];
  row: DatabaseRow;
  /** The reader's role on the row (which may be shared on its own). */
  role: PageRole;
  /** Whether the reader may change the database's columns: an editor of the database, which is not locked. */
  propertiesEditable?: boolean;
  people: Record<string, string>;
  related: Record<string, RelatedRow>;
  rollupTargets: Record<string, DatabaseProperty | null>;
}

const changeRow = (d: RowData, change: (row: DatabaseRow) => DatabaseRow): RowData => ({ ...d, row: change(d.row) });

/**
 * Name of a property in the list of an opened row. A long name goes on a second line, and past that the whole name
 * shows on hover. With what the property is for, if somebody has written that: beside the name, or at a press.
 */
export function PropertyLabel({ prop, onOpen }: { prop: DatabaseProperty; onOpen?: (anchor: HTMLElement) => void }) {
  const about = useColumnNote();
  const { description } = prop.config;
  const inner = (
    <>
      <span className="mt-[3px] flex">
        <PropertyIcon type={prop.type} size={14} />
      </span>
      <span dir={dirFor(prop.name)} className="line-clamp-2 min-w-0 break-words">{prop.name}</span>
      {description && <Info size={12} aria-hidden className="mt-1 shrink-0 text-neutral-400" data-column-described />}
    </>
  );
  // Editors open the property's options from its name (where it shows on the page).
  if (onOpen || description)
    return (
      <>
        <button
          type="button"
          title={description ? undefined : prop.name}
          aria-description={description}
          {...about.on(prop)}
          onClick={(e) => {
            if (!onOpen) return about.toggle(prop, e.currentTarget);
            about.hide();
            onOpen(e.currentTarget);
          }}
          className="-ms-1 flex w-32 shrink-0 items-start gap-1.5 rounded px-1 py-1.5 text-start text-neutral-500 hover:bg-neutral-100 sm:w-40 dark:hover:bg-neutral-800"
          data-property-label
        >
          {inner}
        </button>
        {about.note}
      </>
    );
  return (
    <div title={prop.name} className="flex w-32 shrink-0 items-start gap-1.5 py-1.5 text-neutral-500 sm:w-40">
      {inner}
    </div>
  );
}

/** Whether the properties under "N more properties" are open, remembered for each database on this device. */
function useMoreOpen(databaseId: string): [boolean, (open: boolean) => void] {
  const storageKey = `whispmind.moreProperties.${databaseId}`;
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  return [
    open,
    (next) => {
      setOpen(next);
      try {
        if (next) localStorage.setItem(storageKey, "1");
        else localStorage.removeItem(storageKey);
      } catch {
        // Storage refused (private browsing): the choice lasts as long as the page stays open.
      }
    },
  ];
}

/**
 * Property list shown above the content of a database row opened as a page. `display` is the page's own choice
 * (null follows the reader's, from Appearance); properties hidden one by one go under "N more properties".
 */
export function RowProperties({
  databaseId,
  rowId,
  locked = false,
  display = null,
}: {
  databaseId: string;
  rowId: string;
  locked?: boolean;
  display?: PropertiesDisplay | null;
}) {
  const qc = useQueryClient();
  const { user } = useSession();
  const mode = propertiesDisplayOf(display, user?.pageProperties);
  const [expanded, setExpanded] = useState(false);
  const [moreOpen, setMoreOpen] = useMoreOpen(databaseId);
  const [menu, setMenu] = useState<{ propId: string; anchor: HTMLElement } | null>(null);
  const key = ["database-row", rowId] as const;
  const { pending } = useOfflineQueue();
  const q = useQuery({
    queryKey: key,
    queryFn: async () => withCellsUnderWay(qc, databaseId, await api<RowData>(`/databases/${databaseId}/rows/${rowId}`), changeRow),
    // Values changed offline show until the server has them.
    select: pending ? (d: RowData) => ({ ...d, row: withQueuedRow(databaseId, d.row) }) : undefined,
  });

  // Relations and rollups can show this row in other databases too.
  const update = useCellSave(databaseId, key, changeRow, (queryKey) => queryKey[0] === "database");

  const setVisibility = useMutation({
    // Only this setting is sent: the server keeps the column's others as they are now, not as this page loaded them
    // (options added since stay, and so do the cells that use them).
    mutationFn: ({ prop, visibility }: { prop: DatabaseProperty; visibility: PropertyVisibility }) =>
      api(`/databases/${databaseId}/properties/${prop.id}`, { method: "PATCH", body: { pageVisibility: visibility } }),
    onMutate: ({ prop, visibility }) =>
      qc.setQueryData<RowData>(key, (d) =>
        d ? { ...d, properties: d.properties.map((p) => (p.id === prop.id ? { ...p, config: { ...p.config, pageVisibility: visibility } } : p)) } : d,
      ),
    onError: (err) => void showAlert(err instanceof Error ? err.message : String(err)),
    // Every row of the database shows it the same way.
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: ["database-row"] }), qc.invalidateQueries({ queryKey: ["database"] })]),
  });

  const showOrder = (propId: string, order: string[]) => qc.setQueryData<RowData>(key, (d) => (d ? { ...d, properties: withOptionOrder(d.properties, propId, order) } : d));
  const changeOptions = useMutation({
    mutationKey: columnMutationKey(databaseId),
    // The order of the options or the change of one alone, for the same reason.
    mutationFn: ({ propId, ifUnused, ...change }: OptionsChange & { propId: string }) => api(columnPath(databaseId, propId, ifUnused), { method: "PATCH", body: change }),
    onMutate: async ({ propId, ...change }) => {
      // An answer on its way holds the options as they were.
      await qc.cancelQueries({ queryKey: key, exact: true });
      const { optionOrder } = change;
      const save = optionOrder && startOrderSave([...key, propId], optionIds(qc.getQueryData<RowData>(key)?.properties, propId), optionOrder);
      qc.setQueryData<RowData>(key, (d) => (d ? { ...d, properties: withOptionsChange(d.properties, propId, change) } : d));
      return save;
    },
    onSuccess: (_, __, save) => save?.saved(),
    onError: (err, { propId, addOption }, save) => {
      // Not saved: the order goes back at once, for when the row can't be read again either. So does a new option.
      const before = save?.failed();
      if (before) showOrder(propId, before);
      if (addOption) qc.setQueryData<RowData>(key, (d) => (d ? { ...d, properties: withOptionEdit(d.properties, propId, { without: addOption.id }) } : d));
      void showAlert(columnProblem(err));
    },
    onSettled: (_, __, change) => columnsSettled(qc, databaseId, change) && Promise.all([qc.invalidateQueries({ queryKey: ["database-row"] }), qc.invalidateQueries({ queryKey: ["database"] })]),
  });

  if (!q.data || mode === "hidden") return null;
  const { properties, row, role, propertiesEditable = false, people, related, rollupTargets } = q.data;
  // A row locked on its own keeps its cells too.
  const editable = atLeast(role, "editor") && !locked;
  // Where a property shows and the order of its options are settings of the database's column: offered to those who can
  // change the columns (not on a locked database, nor with a share of this row alone).
  const columnsEditable = editable && propertiesEditable;
  const { shown, more } = splitRowProperties(
    properties.filter((p) => p.type !== "title"),
    row.values,
  );

  const menuProp = menu && properties.find((p) => p.id === menu.propId);

  const createOption = (prop: DatabaseProperty) => async (name: string): Promise<SelectOption> => {
    // Sent on its own: options added since this page loaded are kept, with the cells that use them.
    const addOption = newOption(name, prop.config.options ?? []);
    const { option } = await api<{ option?: SelectOption }>(`/databases/${databaseId}/properties/${prop.id}`, { method: "PATCH", body: { addOption } });
    await Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: ["database", databaseId] })]);
    return option ?? addOption;
  };

  const line = (p: DatabaseProperty) => (
    <div key={p.id} className="flex items-start gap-2" data-row-property={p.id}>
      <PropertyLabel prop={p} onOpen={columnsEditable ? (anchor) => setMenu({ propId: p.id, anchor }) : undefined} />
      <div className="min-w-0 flex-1">
        <Cell
          prop={p}
          value={row.values[p.id] ?? null}
          rowId={row.id}
          databaseId={databaseId}
          people={people}
          related={related}
          rollupTarget={rollupTargets[p.id]}
          editable={editable}
          variant="panel"
          onChange={(value) => update.mutate({ rowId, propId: p.id, value })}
          onCreateOption={columnsEditable ? createOption(p) : undefined}
          onReorderOptions={columnsEditable ? (optionOrder) => changeOptions.mutate({ propId: p.id, optionOrder }) : undefined}
        />
      </div>
    </div>
  );
  const fold = "flex items-center gap-1 rounded px-1 py-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-300";

  // Folded: one line that opens the list for the time the page stays open.
  if (mode === "collapsed" && !expanded)
    return (
      <div className="mt-4 border-b border-neutral-200 pb-2 text-sm dark:border-neutral-800" aria-label={t("row.properties")} data-row-properties="collapsed">
        <button type="button" className={`-ms-1 ${fold}`} onClick={() => setExpanded(true)} aria-expanded={false} data-row-properties-toggle>
          <ChevronRight size={14} /> {t("rowProps.collapsed", { count: shown.length + more.length })}
        </button>
      </div>
    );

  return (
    <div className="mt-4 space-y-0.5 border-b border-neutral-200 pb-4 text-sm dark:border-neutral-800" aria-label={t("row.properties")} data-row-properties={mode}>
      {mode === "collapsed" && (
        <button type="button" className={`-ms-1 ${fold}`} onClick={() => setExpanded(false)} aria-expanded data-row-properties-toggle>
          <ChevronDown size={14} /> {t("rowProps.collapsed", { count: shown.length + more.length })}
        </button>
      )}
      {shown.map(line)}
      {more.length > 0 && (
        <>
          <button type="button" className={`-ms-1 ${fold}`} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen} data-more-properties>
            {moreOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {moreOpen ? t("rowProps.lessProperties") : t("rowProps.moreProperties", { count: more.length })}
          </button>
          {moreOpen && more.map(line)}
        </>
      )}
      <RowStructure databaseId={databaseId} rowId={rowId} />
      {menu && menuProp && (
        <Popover anchor={menu.anchor} onClose={() => setMenu(null)} width={hasOptions(menuProp.type) ? OPTIONS_WIDTH : 240}>
          {/* A tap on the name leads here: this is where a finger finds it. */}
          {menuProp.config.description && (
            <p className="mb-1 max-h-40 overflow-y-auto border-b border-neutral-200 px-2 pt-0.5 pb-1.5 text-sm whitespace-pre-wrap [overflow-wrap:anywhere] dark:border-neutral-800" data-property-about>
              {menuProp.config.description}
            </p>
          )}
          <div className="px-2 pb-1 pt-0.5 text-xs font-medium text-neutral-500">{t("rowProps.visibility.title")}</div>
          {PROPERTY_VISIBILITIES.map((v) => {
            const current = (menuProp.config.pageVisibility ?? "always") === v;
            return (
              <button
                key={v}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  setMenu(null);
                  if (!current) setVisibility.mutate({ prop: menuProp, visibility: v });
                }}
                data-visibility={v}
              >
                {visibilityLabel(v)}
                {current && <Check size={14} className="text-blue-600" />}
              </button>
            );
          })}
          <p className="px-2 pb-1 pt-1.5 text-xs text-neutral-500">{t("rowProps.visibility.help")}</p>
          {hasOptions(menuProp.type) && (
            <div className="mt-1 border-t border-neutral-200 px-1 pt-2 pb-1 dark:border-neutral-800">
              <OptionsEditor
                databaseId={databaseId}
                prop={menuProp}
                onAdd={(addOption) => changeOptions.mutate({ propId: menuProp.id, addOption })}
                onChange={(updateOption) => changeOptions.mutate({ propId: menuProp.id, updateOption })}
                onDelete={(deleteOption, ifUnused) => changeOptions.mutate({ propId: menuProp.id, deleteOption, ifUnused })}
                onReorder={(optionOrder) => changeOptions.mutate({ propId: menuProp.id, optionOrder })}
              />
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}

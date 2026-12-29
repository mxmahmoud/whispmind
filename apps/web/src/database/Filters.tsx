import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ListFilter, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import {
  currentLocale,
  foldText,
  t,
  type MessageKey,
  FILTER_OPERATORS_BY_KIND,
  RELATIVE_DATES,
  RELATIVE_DIRECTIONS,
  RELATIVE_UNITS,
  VALUELESS_OPERATORS,
  filterKind,
  formatDateRange,
  formatRelativePeriod,
  intlLocale,
  isActiveFilter,
  isRelationIdentityOperator,
  isRelationIdentityValue,
  localDay,
  orderedOptions,
  parseRelativePeriod,
  relativePeriodBounds,
  type DatabaseData,
  type DatabaseProperty,
  type FilterKind,
  type FilterOperator,
  type RelativePeriod,
  type ViewConfig,
  type ViewFilter,
  type FilterGroup,
  type FilterNode,
  filterGroupLeaves,
  isFilterGroup,
  pruneFilterGroup,
} from "@whispmind/shared";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { Popover } from "./Popover";
import { appendNode, canAddRule, canNestAt, editableTree, removeNode, replaceNode, requireRule, setGroupMode, treePatch, type FilterPath } from "./filterTree";
import { PropertyIcon } from "./icons";
import { formatDateString, numberInputText, parseNumberInput } from "./format";
import { NumberHint, typeDecimalMark } from "../components/numberField";
import { useUserDirectory } from "../lib/queries";
import { dbKey, useDatabase, viewMutationKey } from "./hooks";
import { useOnline } from "../lib/api";
import { forInputMethod } from "../lib/confirm";
import { menuField } from "../lib/mobile";
import { pageTitle } from "../lib/tree";
import { dirFor, onward } from "../lib/direction";

/**
 * Filters of a view. Simple filters are chips above the rows, one column each, all applied;
 * the advanced filter is a list of rules combined with "and" or "or", and may nest groups of rules.
 */

const control =
  "rounded border border-neutral-200 bg-transparent px-1.5 py-1 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900";
const menuItem = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-start hover:bg-neutral-100 dark:hover:bg-neutral-800";

const operatorLabel = (op: FilterOperator) => t(`filter.op.${op}` as MessageKey);
/** False where exact relation row conditions are not offered (conditional formatting rules). */
export const IdentityOperatorsContext = createContext(true);
const operatorsFor = (prop: DatabaseProperty | undefined, kind: FilterKind, identity = true): FilterOperator[] =>
  identity && prop?.type === "relation" && prop.config.databaseId
    ? [...FILTER_OPERATORS_BY_KIND[kind], "contains_id", "not_contains_id"]
    : FILTER_OPERATORS_BY_KIND[kind];
const relativeDateLabel = (key: string) => t(`filter.relative.${key}` as MessageKey);
const isRelativeDate = (v: unknown): v is string => (RELATIVE_DATES as readonly unknown[]).includes(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const norm = foldText;

export function relativePeriodLabel(p: RelativePeriod): string {
  return p.direction === "this" ? t(`filter.rel.this.${p.unit}` as MessageKey) : t(`filter.rel.${p.direction}.${p.unit}` as MessageKey, { count: p.count });
}

/** A filter's number, written as the person's language does. The API may have stored it as a text ("12.5"). */
const numberLabel = (value: string | number) => (value !== "" && Number.isFinite(Number(value)) ? numberInputText(Number(value)) : String(value));

const dateLabel = (value: string) => (isRelativeDate(value) ? relativeDateLabel(value) : formatDateString(value));

/** Both ends of a "between" value; the end is missing while the range is being picked ("2026-11-02/"). */
function rangeParts(value: unknown): [string | null, string | null] {
  if (typeof value !== "string" || !value) return [null, null];
  const [a, b] = value.split("/");
  return [a || null, b || null];
}

/** A new filter on a column, with its first condition. */
export function newFilter(prop: DatabaseProperty, data: Pick<DatabaseData, "rows">): ViewFilter {
  return { propertyId: prop.id, operator: FILTER_OPERATORS_BY_KIND[filterKind(prop, data)][0]!, value: null };
}

/** A filter with another condition, keeping what still makes sense of its value. */
export function withOperator(f: ViewFilter, kind: FilterKind, operator: FilterOperator): ViewFilter {
  if (VALUELESS_OPERATORS.includes(operator) || isRelationIdentityOperator(f.operator) !== isRelationIdentityOperator(operator)) return { ...f, operator, value: null };
  if (kind !== "date") return { ...f, operator, value: VALUELESS_OPERATORS.includes(f.operator) ? null : f.value };
  if (operator === "within") return { ...f, operator, value: parseRelativePeriod(f.value) ? f.value : "this:week" };
  if (operator === "between") {
    if (f.operator === "between") return { ...f, operator };
    return { ...f, operator, value: isDay(f.value) ? `${f.value}/` : null };
  }
  if (f.operator === "between") {
    const [start] = rangeParts(f.value);
    return { ...f, operator, value: start ?? "today" };
  }
  return { ...f, operator, value: isDay(f.value) || isRelativeDate(f.value) ? f.value : "today" };
}

/** Short text of a filter for its chip ("" while it has no value). */
function useFilterSummary(prop: DatabaseProperty, kind: FilterKind, f: ViewFilter, data: DatabaseData): string {
  const users = useUserDirectory();
  if (isRelationIdentityOperator(f.operator)) {
    if (!isRelationIdentityValue(f.value) || !data.relationIdentityTargets?.[f.propertyId]?.includes(f.value)) return t("filter.identityUnavailable");
    return `${operatorLabel(f.operator)} ${pageTitle(data.related[f.value]?.title ?? "")} · ${f.value.slice(-8)}`;
  }
  if (VALUELESS_OPERATORS.includes(f.operator)) return operatorLabel(f.operator);
  if (!isActiveFilter(f, data)) {
    if (f.operator === "between") {
      const [start] = rangeParts(f.value);
      return start ? `${dateLabel(start)} ${onward()} …` : "";
    }
    return "";
  }
  const v = f.value!;
  const withOp = (s: string) => `${operatorLabel(f.operator)} ${s}`;
  switch (kind) {
    case "date": {
      if (f.operator === "within") return relativePeriodLabel(parseRelativePeriod(v)!);
      if (f.operator === "between") {
        const [a, b] = rangeParts(v) as [string, string];
        return `${dateLabel(a)} ${onward()} ${dateLabel(b)}`;
      }
      return f.operator === "is" ? dateLabel(String(v)) : withOp(dateLabel(String(v)));
    }
    case "select":
    case "multi_select": {
      const name = prop.config.options?.find((o) => o.id === v)?.name ?? String(v);
      return f.operator === "is" || f.operator === "contains" ? name : withOp(name);
    }
    case "people": {
      const name = v === "me" ? t("filter.me") : (users.data?.find((u) => u.id === v)?.name ?? String(v));
      return f.operator === "contains" ? name : withOp(name);
    }
    case "text":
    case "list":
      return f.operator === "contains" ? String(v) : withOp(`« ${String(v)} »`);
    default:
      return withOp(kind === "number" ? numberLabel(v) : String(v));
  }
}

// ---------- The bar of filter chips ----------

export type FilterFocus = number | "advanced" | null;

export function FilterBar({
  data,
  config,
  editable,
  onChange,
  focus,
  setFocus,
}: {
  data: DatabaseData;
  config: ViewConfig;
  editable: boolean;
  onChange: (patch: Partial<ViewConfig>) => void;
  focus: FilterFocus;
  setFocus: (focus: FilterFocus) => void;
}) {
  const simple = config.simpleFilters ?? [];
  const advanced = editableTree(config);
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  const setSimple = (next: ViewFilter[]) => onChange({ simpleFilters: next });

  const addSimple = (prop: DatabaseProperty) => {
    setAdding(null);
    setSimple([...simple, newFilter(prop, data)]);
    setFocus(simple.length);
  };
  const openAdvanced = () => {
    setAdding(null);
    const first = data.properties.find((p) => p.type !== "button");
    if (!advanced.children.length && first) onChange(treePatch(appendNode(advanced, [], newFilter(first, data))));
    setFocus("advanced");
  };

  return (
    <div className="flex w-full basis-full flex-wrap items-center gap-1.5 pt-1" role="toolbar" aria-label={t("view.filter")}>
      {simple.map((f, i) => {
        const prop = data.properties.find((p) => p.id === f.propertyId);
        if (!prop) return null;
        const moved = requireRule(advanced, f);
        return (
          <SimpleFilterChip
            key={`${i}-${f.propertyId}`}
            data={data}
            prop={prop}
            filter={f}
            editable={editable}
            open={focus === i}
            onOpen={() => setFocus(i)}
            onClose={() => setFocus(null)}
            onChange={(next) => setSimple(simple.map((x, j) => (j === i ? next : x)))}
            onDelete={() => {
              setFocus(null);
              setSimple(simple.filter((_, j) => j !== i));
            }}
            onToAdvanced={moved ? () => {
              setFocus("advanced");
              onChange({ simpleFilters: simple.filter((_, j) => j !== i), ...treePatch(moved) });
            } : undefined}
          />
        );
      })}
      {advanced.children.length > 0 && (
        <AdvancedFilterChip
          data={data}
          config={config}
          editable={editable}
          open={focus === "advanced"}
          onOpen={() => setFocus("advanced")}
          onClose={() => setFocus(null)}
          onChange={onChange}
        />
      )}
      {editable && (
        <button
          onClick={(e) => setAdding(e.currentTarget)}
          className="flex items-center gap-1 rounded-full px-2 py-0.5 text-neutral-500 transition-colors hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <Plus size={14} /> {t("filter.addFilter")}
        </button>
      )}
      {adding && <AddFilterMenu anchor={adding} data={data} config={config} onClose={() => setAdding(null)} onAdd={addSimple} onAdvanced={openAdvanced} />}
    </div>
  );
}

const chipClass = (active: boolean) =>
  `flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 transition-colors duration-150 ${
    active
      ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
      : "border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
  }`;

function SimpleFilterChip({
  data,
  prop,
  filter,
  editable,
  open,
  onOpen,
  onClose,
  onChange,
  onDelete,
  onToAdvanced,
}: {
  data: DatabaseData;
  prop: DatabaseProperty;
  filter: ViewFilter;
  editable: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (f: ViewFilter) => void;
  onDelete: () => void;
  onToAdvanced?: () => void;
}) {
  // State, not a ref: the popover opened right after the chip is added needs the chip in the page.
  const [el, setEl] = useState<HTMLButtonElement | null>(null);
  const kind = filterKind(prop, data);
  const [draft, setDraft] = useState<FilterOperator | null>(null);
  useEffect(() => { if (!open) setDraft(null); }, [open]);
  const editing = draft ? { ...filter, operator: draft, value: null } : filter;
  const choose = (operator: FilterOperator) => {
    const next = withOperator(filter, kind, operator);
    if (isRelationIdentityOperator(operator) && !isRelationIdentityValue(next.value)) setDraft(operator);
    else { setDraft(null); onChange(next); }
  };
  const summary = useFilterSummary(prop, kind, filter, data);
  const active = isActiveFilter(filter, data);
  return (
    <>
      <button ref={setEl} disabled={!editable} aria-expanded={open} onClick={() => (open ? onClose() : onOpen())} className={chipClass(active)}>
        <PropertyIcon type={prop.type} />
        <span dir={dirFor(prop.name)} className="max-w-40 truncate font-medium">{prop.name}</span>
        {summary && <span className="max-w-56 truncate">: {summary}</span>}
        {editable && <ChevronDown size={13} className={`shrink-0 opacity-70 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && el && (
        <Popover anchor={el} onClose={onClose} width={kind === "date" && !VALUELESS_OPERATORS.includes(filter.operator) ? 300 : 280}>
          <div className="flex items-center gap-1 px-1 pb-1 text-xs text-neutral-500">
            <span dir={dirFor(prop.name)} className="max-w-28 truncate font-medium">{prop.name}</span>
            <OperatorPicker operators={operatorsFor(prop, kind)} value={editing.operator} onChange={choose} />
            <FilterMoreMenu onDelete={onDelete} onToAdvanced={onToAdvanced} />
          </div>
          {!VALUELESS_OPERATORS.includes(editing.operator) && (
            <div className="px-1 pb-1">
              <FilterValue prop={prop} kind={kind} filter={editing} onChange={(value) => { setDraft(null); onChange({ ...editing, value }); }} />
            </div>
          )}
        </Popover>
      )}
    </>
  );
}

/** The condition of a filter, as a small menu like the column name next to it. */
function OperatorPicker({ operators, value, onChange }: { operators: FilterOperator[]; value: FilterOperator; onChange: (op: FilterOperator) => void }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        aria-label={t("filter.condition")}
        aria-haspopup="menu"
        onClick={(e) => setEl(el ? null : e.currentTarget)}
        className="flex min-w-0 items-center gap-0.5 rounded px-1 py-0.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <span className="truncate">{operatorLabel(value)}</span>
        <ChevronDown size={12} className="shrink-0" />
      </button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={220}>
          <div role="menu">
            {operators.map((op) => (
              <button
                key={op}
                role="menuitemradio"
                aria-checked={op === value}
                className={`${menuItem} ${op === value ? "bg-neutral-100 dark:bg-neutral-800" : ""}`}
                onClick={() => {
                  setEl(null);
                  if (op !== value) onChange(op);
                }}
              >
                {operatorLabel(op)}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

function FilterMoreMenu({ onDelete, onToAdvanced }: { onDelete: () => void; onToAdvanced?: () => void }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        aria-label={t("filter.more")}
        onClick={(e) => setEl(el ? null : e.currentTarget)}
        className="ms-auto rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <MoreHorizontal size={14} />
      </button>
      {el && (
        <Popover anchor={el} onClose={() => setEl(null)} width={220}>
          <button className={`${menuItem} text-red-600`} onClick={onDelete}>
            <Trash2 size={14} /> {t("filter.delete")}
          </button>
          {onToAdvanced && (
            <button className={menuItem} onClick={onToAdvanced}>
              <ListFilter size={14} /> {t("filter.toAdvanced")}
            </button>
          )}
        </Popover>
      )}
    </>
  );
}

/** The column picker of "+ Filter", with the way to the advanced filter at the bottom. */
export function AddFilterMenu({
  anchor,
  data,
  config,
  onClose,
  onAdd,
  onAdvanced,
}: {
  anchor: HTMLElement;
  data: DatabaseData;
  config: ViewConfig;
  onClose: () => void;
  onAdd: (prop: DatabaseProperty) => void;
  onAdvanced: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const used = new Set((config.simpleFilters ?? []).map((f) => f.propertyId));
  const q = norm(query.trim());
  const list = data.properties.filter((p) => p.type !== "button" && !used.has(p.id) && norm(p.name).includes(q));
  const rules = config.filterGroup ? filterGroupLeaves(config.filterGroup).length : (config.filters ?? []).length;
  const onKey = (e: ReactKeyboardEvent) => {
    if (forInputMethod(e.nativeEvent)) return;
    if (e.key === "ArrowDown") setActive((i) => Math.min(i + 1, list.length - 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
    else if (e.key === "Enter" && list[active]) onAdd(list[active]!);
    else return;
    e.preventDefault();
  };
  return (
    <Popover anchor={anchor} onClose={onClose} width={260}>
      <input
        ref={menuField}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKey}
        placeholder={t("filter.search")}
        aria-label={t("filter.search")}
        className="mb-1 w-full rounded-md border border-blue-400 bg-transparent px-2 py-1.5 outline-none ring-2 ring-blue-500/20 dark:border-blue-500"
      />
      <div className="max-h-72 overflow-y-auto" role="listbox" aria-label={t("filter.search")}>
        {list.map((p, i) => (
          <button
            key={p.id}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onClick={() => onAdd(p)}
            className={`${menuItem} ${i === active ? "bg-neutral-100 dark:bg-neutral-800" : ""}`}
          >
            <span className="text-neutral-500">
              <PropertyIcon type={p.type} />
            </span>
            <span dir={dirFor(p.name)} className="truncate">{p.name}</span>
          </button>
        ))}
        {!list.length && <p className="px-2 py-1.5 text-neutral-500">{t("filter.noProperty")}</p>}
      </div>
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-700" />
      <button className={`${menuItem} text-neutral-600 dark:text-neutral-300`} onClick={onAdvanced}>
        <ListFilter size={14} /> {t("filter.advanced")}
        {rules > 0 && <span className="ms-auto text-xs text-neutral-400">{t("filter.rules", { count: rules })}</span>}
      </button>
    </Popover>
  );
}

// ---------- Advanced filter ----------

function AdvancedFilterChip({
  data,
  config,
  editable,
  open,
  onOpen,
  onClose,
  onChange,
}: {
  data: DatabaseData;
  config: ViewConfig;
  editable: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (patch: Partial<ViewConfig>) => void;
}) {
  const [el, setEl] = useState<HTMLButtonElement | null>(null);
  const rules = filterGroupLeaves(editableTree(config));
  const active = rules.some((f) => isActiveFilter(f, data));
  return (
    <>
      <button ref={setEl} disabled={!editable} aria-expanded={open} onClick={() => (open ? onClose() : onOpen())} className={chipClass(active)}>
        <ListFilter size={14} />
        <span className="font-medium">{t("filter.rules", { count: rules.length })}</span>
        {editable && <ChevronDown size={13} className={`shrink-0 opacity-70 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && el && (
        <Popover anchor={el} onClose={onClose} width={600}>
          <AdvancedFilterEditor
            data={data}
            config={config}
            onChange={onChange}
            onDeleteAll={() => {
              onClose();
              onChange(treePatch({ mode: "and", children: [] }));
            }}
          />
        </Popover>
      )}
    </>
  );
}

function AdvancedFilterEditor({
  data,
  config,
  onChange,
  onDeleteAll,
}: {
  data: DatabaseData;
  config: ViewConfig;
  onChange: (patch: Partial<ViewConfig>) => void;
  onDeleteAll: () => void;
}) {
  const stored = editableTree(config);
  const properties = data.properties.filter((p) => p.type !== "button");
  // The panel shows and edits a local tree, so each click applies to the tree on screen and quick edits build
  // on each other. It takes the stored tree again only once no save or reload is in flight: when another
  // client changed it, or to drop an edit the server refused.
  const [tree, setTree] = useState(stored);
  const [adopted, setAdopted] = useState<unknown[]>([config.filterGroup, config.filters, config.filterMode]);
  const [dirty, setDirty] = useState(false);
  const busy = useIsMutating({ mutationKey: viewMutationKey(data.id) }) + useIsFetching({ queryKey: dbKey(data.id) }) > 0;
  const current = [config.filterGroup, config.filters, config.filterMode];
  if (!busy && (dirty || current.some((x, i) => x !== adopted[i]))) {
    setAdopted(current);
    setDirty(false);
    // Keep the rows (and their pending state) when the stored tree is the one on screen.
    if (JSON.stringify(stored) !== JSON.stringify(tree)) setTree(stored);
  }
  // Saves read the latest tree, also from a delayed text save created by an earlier render.
  const latest = useRef(tree);
  useEffect(() => {
    latest.current = tree;
  }, [tree]);
  const save: SaveTree = (edit) => {
    const next = pruneFilterGroup(edit(latest.current), () => true) ?? { mode: "and", children: [] };
    latest.current = next;
    setTree(next);
    setDirty(true);
    onChange(treePatch(next));
  };
  const fresh = () => (properties[0] ? newFilter(properties[0], data) : null);

  return (
    <div className="space-y-1.5 overflow-x-auto p-1">
      <div className="px-1 text-xs font-medium text-neutral-500">{t("filter.advanced")}</div>
      {!tree.children.length && <p className="px-1 text-neutral-500">{t("filter.none")}</p>}
      <FilterGroupRows data={data} tree={tree} group={tree} path={[]} save={save} fresh={fresh} />
      <div className="flex items-center">
        <AddRuleButtons tree={tree} path={[]} save={save} fresh={fresh} />
        {tree.children.length > 0 && (
          <button
            className="ms-auto flex items-center gap-1 rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800"
            onClick={onDeleteAll}
          >
            <Trash2 size={14} /> {t("filter.deleteAdvanced")}
          </button>
        )}
      </div>
    </div>
  );
}

export type SaveTree = (edit: (tree: FilterGroup) => FilterGroup) => void;

/**
 * "Add a rule" and, while the depth allows it, "Add a filter group" (which starts with one rule). A reminder draws them,
 * and the rows below, inside its form: a button without a type would save it.
 */
export function AddRuleButtons({ tree, path, save, fresh, ruleLabel = t("filter.addRule") }: {
  tree: FilterGroup; path: FilterPath; save: SaveTree; fresh: () => ViewFilter | null; ruleLabel?: string;
}) {
  const button = "flex items-center gap-1 rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800";
  const full = !canAddRule(tree);
  const add = (node: (rule: ViewFilter) => FilterNode) => {
    const rule = fresh();
    if (rule) save((current) => appendNode(current, path, node(rule)));
  };
  return <>
    <button type="button" className={button} disabled={full} onClick={() => add((rule) => rule)}>
      <Plus size={14} /> {ruleLabel}
    </button>
    {canNestAt(path) && (
      <button type="button" className={button} disabled={full} onClick={() => add((rule) => ({ mode: "and", children: [rule] }))}>
        <Plus size={14} /> {t("filter.addGroup")}
      </button>
    )}
  </>;
}

/** The rules and nested groups of one group, each led by "Where" or the group's "And"/"Or". */
export function FilterGroupRows({ data, tree, group, path, save, fresh, keepsOne = false }: {
  data: DatabaseData;
  tree: FilterGroup;
  group: FilterGroup;
  path: FilterPath;
  save: SaveTree;
  fresh: () => ViewFilter | null;
  /** The tree can't be without a rule: what would take the last one has no X, which could do nothing. */
  keepsOne?: boolean;
}) {
  const properties = data.properties.filter((p) => p.type !== "button");
  return <>
    {group.children.map((node, i) => {
      const at = [...path, i];
      const lead = (
        <div className="w-14 shrink-0 self-start pt-1 text-end text-neutral-500" data-filter-lead>
          {i === 0 ? (
            t("filter.where")
          ) : i === 1 ? (
            <select
              aria-label={t("filter.combination")}
              value={group.mode}
              onChange={(e) => save((current) => setGroupMode(current, path, e.target.value as "and" | "or"))}
              className={`${control} w-14`}
            >
              <option value="and">{t("filter.and")}</option>
              <option value="or">{t("filter.or")}</option>
            </select>
          ) : group.mode === "and" ? (
            t("filter.and")
          ) : (
            t("filter.or")
          )}
        </div>
      );
      const remove = (label: string) => (!keepsOne || pruneFilterGroup(removeNode(tree, at), () => true)) && (
        <button
          type="button"
          aria-label={label}
          onClick={() => save((current) => removeNode(current, at))}
          className="self-start rounded p-1 text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <X size={14} />
        </button>
      );
      if (isFilterGroup(node)) {
        return (
          <div key={i} role="group" aria-label={t("filter.groupNumber", { n: at.map((j) => j + 1).join(".") })} className="flex items-start gap-1.5">
            {lead}
            <div className="min-w-0 flex-1 space-y-1.5 rounded border border-neutral-200 bg-neutral-50 p-1.5 dark:border-neutral-700 dark:bg-neutral-800/40">
              <FilterGroupRows data={data} tree={tree} group={node} path={at} save={save} fresh={fresh} keepsOne={keepsOne} />
              <div className="flex items-center">
                <AddRuleButtons tree={tree} path={at} save={save} fresh={fresh} />
              </div>
            </div>
            {remove(t("filter.removeGroup"))}
          </div>
        );
      }
      const prop = data.properties.find((p) => p.id === node.propertyId);
      const kind = prop ? filterKind(prop, data) : "text";
      return (
        <div key={i} role="group" aria-label={t("filter.number", { n: at.map((j) => j + 1).join(".") })} className="flex items-start gap-1.5">
          {lead}
          {/* In a narrow dialog the condition and its value go on to further lines, instead of a value too narrow to read. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-start gap-1.5">
            <select
              aria-label={t("rollup.property")}
              value={node.propertyId}
              onChange={(e) => save((current) => replaceNode(current, at, newFilter(data.properties.find((x) => x.id === e.target.value)!, data)))}
              className={`${control} w-36 min-w-0`}
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <AdvancedFilterCondition key={node.propertyId} prop={prop} kind={kind} filter={node} onChange={(next) => save((current) => replaceNode(current, at, next))} />
          </div>
          {remove(t("filter.remove"))}
        </div>
      );
    })}
  </>;
}

/** Identity drafts stay local until the user picks an authorized target row. */
function AdvancedFilterCondition({ prop, kind, filter, onChange }: {
  prop?: DatabaseProperty; kind: FilterKind; filter: ViewFilter; onChange: (f: ViewFilter) => void;
}) {
  const [draft, setDraft] = useState<FilterOperator | null>(null);
  // A pending operator belongs to this rule only: drop it when another rule takes this row (after a removal).
  const [shownFilter, setShownFilter] = useState(filter);
  if (filter !== shownFilter) {
    setShownFilter(filter);
    setDraft(null);
  }
  const editing = draft ? { ...filter, operator: draft, value: null } : filter;
  const operators = operatorsFor(prop, kind, useContext(IdentityOperatorsContext));
  return <>
    <select aria-label={t("filter.condition")} value={editing.operator} className={`${control} w-40`}
      onChange={e => {
        const operator = e.target.value as FilterOperator;
        const next = withOperator(filter, kind, operator);
        if (isRelationIdentityOperator(operator) && !isRelationIdentityValue(next.value)) setDraft(operator);
        else { setDraft(null); onChange(next); }
      }}>
      {!operators.includes(editing.operator) && <option disabled value={editing.operator}>{operatorLabel(editing.operator)}</option>}
      {operators.map(op => <option key={op} value={op}>{operatorLabel(op)}</option>)}
    </select>
    {prop && !VALUELESS_OPERATORS.includes(editing.operator) && (
      <div className="min-w-32 flex-1">
        <FilterValue compact prop={prop} kind={kind} filter={editing} onChange={value => { setDraft(null); onChange({ ...editing, value }); }} />
      </div>
    )}
  </>;
}

// ---------- Values ----------

/**
 * Text typed in a filter, saved after a short pause so each key press doesn't save the view, or at once with Enter.
 * `numeric`: a number, whose `value` is given as `numberLabel` writes it.
 */
function DebouncedInput({ value, onChange, numeric }: { value: string; onChange: (v: string | number | null) => void; numeric?: boolean }) {
  const [text, setText] = useState(value);
  const hint = useId();
  /** The value that a typed text stands for, as `value` gives it: "1.234,50" is the number 1234,5. */
  const valueOf = (s: string) => {
    const n = numeric ? parseNumberInput(s) : null;
    return n === null || Number.isNaN(n) ? s : numberInputText(n);
  };
  // Follow a value changed elsewhere (a removed sibling taking this row's place, another client), but never
  // while the user is typing. The value that this field passed on itself comes back too: its text stays as it was typed.
  const [shown, setShown] = useState(value);
  const [typing, setTyping] = useState(false);
  if (value !== shown) {
    setShown(value);
    if (!typing && valueOf(text) !== value) setText(value);
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** `left`: the field is left, or Enter was pressed. */
  const commit = (s: string, left = false) => {
    const n = numeric ? parseNumberInput(s) : s;
    if (Number.isNaN(n)) {
      // On the way to a number ("1.234.5", to be "1.234.567") the filter keeps its last one.
      if (!left) return;
      setText("");
    }
    setTyping(false);
    onChange(Number.isNaN(n) ? null : n);
  };
  /** Passes on what still waits for its pause, once: `value` may read otherwise than what was typed ("2.50"). */
  const flush = () => {
    clearTimeout(timer.current);
    // Only a real edit: an unchanged blur (focus leaving for "remove", say) must not save a stale copy.
    if (typing && text !== value) commit(text, true);
    else setTyping(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <>
      <input
        autoFocus
        aria-label={t("filter.value")}
        aria-describedby={numeric ? hint : undefined}
        inputMode={numeric ? "decimal" : undefined}
        value={text}
        placeholder={t("filter.valuePlaceholder")}
        onChange={(e) => {
          setText(e.target.value);
          setTyping(true);
          clearTimeout(timer.current);
          const v = e.target.value;
          timer.current = setTimeout(() => commit(v), 350);
        }}
        // In a reminder Enter also sends the form, right after this: what was typed is part of it. The Enter that ends an
        // input method's word sends nothing.
        onKeyDown={(e) => {
          if (numeric) typeDecimalMark(e);
          if (e.key === "Enter" && !forInputMethod(e.nativeEvent)) flush();
        }}
        onBlur={flush}
        className={`${control} w-full`}
      />
      {numeric && <NumberHint id={hint} text={text} />}
    </>
  );
}

function FilterValue({
  prop,
  kind,
  filter,
  onChange,
  compact,
}: {
  prop: DatabaseProperty;
  kind: FilterKind;
  filter: ViewFilter;
  onChange: (v: string | number | null) => void;
  /** In a row of the advanced filter: no calendar. */
  compact?: boolean;
}) {
  const users = useUserDirectory();
  const value = filter.value ?? "";
  const select = (options: { value: string; label: string }[]) => (
    <select aria-label={t("filter.value")} value={String(value)} onChange={(e) => onChange(e.target.value || null)} className={`${control} w-full`}>
      <option value="">{t("common.choose")}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );

  if (isRelationIdentityOperator(filter.operator)) return <RelationIdentityValue prop={prop} value={filter.value} onChange={onChange} />;
  if (kind === "select" || kind === "multi_select") return select(orderedOptions(prop).map((o) => ({ value: o.id, label: o.name })));
  if (kind === "people") return select([{ value: "me", label: t("filter.me") }, ...(users.data ?? []).map((u) => ({ value: u.id, label: u.name }))]);
  if (kind === "date") {
    if (filter.operator === "within") return <RelativeDateValue value={filter.value} onChange={onChange} compact={compact} />;
    if (filter.operator === "between") return <DateRangeValue value={filter.value} onChange={onChange} compact={compact} />;
    return <SingleDateValue value={filter.value} onChange={onChange} compact={compact} />;
  }
  const numeric = kind === "number";
  return <DebouncedInput key={filter.propertyId} value={numeric ? numberLabel(value) : String(value)} numeric={numeric} onChange={onChange} />;
}

/** Use the existing authorized database read, not an observed membership list or a global catalogue. */
function RelationIdentityValue({ prop, value, onChange }: { prop: DatabaseProperty; value: ViewFilter["value"]; onChange: (v: string) => void }) {
  const target = useDatabase(prop.type === "relation" ? prop.config.databaseId ?? "" : "");
  const online = useOnline();
  const rows = online && !target.isError ? (target.data?.rows ?? []).filter(r => isRelationIdentityValue(r.id)) : [];
  const selected = rows.some(r => r.id === value) ? String(value) : "";
  return <>
    <select aria-label={t("filter.value")} value={selected} disabled={!online || target.isError || target.isLoading}
      onChange={e => { if (rows.some(r => r.id === e.target.value)) onChange(e.target.value); }} className={`${control} w-full`}>
      <option value="" disabled>{t("common.choose")}</option>
      {rows.map(r => <option key={r.id} value={r.id}>{pageTitle(r.title)} · {r.id}</option>)}
    </select>
    {(!online || target.isError || (!!value && !selected && !target.isLoading)) && <p role="alert" className="text-xs text-neutral-500">{t("filter.identityUnavailable")}</p>}
  </>;
}

/** "Is", "is before"…: a day, or a day that moves with today (tomorrow, a week ago…). */
function SingleDateValue({ value, onChange, compact }: { value: ViewFilter["value"]; onChange: (v: string | null) => void; compact?: boolean }) {
  const relative = isRelativeDate(value);
  const day = isDay(value) ? value : null;
  const today = localDay(new Date());
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        <select
          aria-label={t("filter.value")}
          value={relative ? String(value) : day ? "exact" : ""}
          onChange={(e) => onChange(e.target.value === "exact" ? (day ?? today) : e.target.value || null)}
          className={`${control} min-w-28 flex-1`}
        >
          {!relative && !day && <option value="">{t("common.choose")}</option>}
          {RELATIVE_DATES.map((r) => (
            <option key={r} value={r}>
              {relativeDateLabel(r)}
            </option>
          ))}
          <option value="exact">{t("filter.exactDate")}</option>
        </select>
        {compact && day && (
          <input
            type="date"
            aria-label={t("filter.exactDate")}
            value={day}
            onChange={(e) => onChange(e.target.value || null)}
            className={`${control} min-w-28 flex-1`}
          />
        )}
      </div>
      {!compact && <MiniCalendar key={relative ? String(value) : "exact"} start={relative ? resolveRelativeDay(String(value)) : day} onPick={onChange} />}
    </div>
  );
}

function resolveRelativeDay(value: string): string {
  const now = new Date();
  const shift = (days: number, months = 0) => localDay(new Date(now.getFullYear(), now.getMonth() + months, now.getDate() + days));
  switch (value) {
    case "tomorrow":
      return shift(1);
    case "yesterday":
      return shift(-1);
    case "one_week_ago":
      return shift(-7);
    case "one_week_from_now":
      return shift(7);
    case "one_month_ago":
      return shift(0, -1);
    case "one_month_from_now":
      return shift(0, 1);
    default:
      return shift(0);
  }
}

/** "Is between": a first day, then a last day, picked on the calendar (or typed). */
function DateRangeValue({ value, onChange, compact }: { value: ViewFilter["value"]; onChange: (v: string | null) => void; compact?: boolean }) {
  const [start, end] = rangeParts(value);
  const set = (a: string | null, b: string | null) => onChange(a && b ? formatDateRange(a, b) : a || b ? `${a ?? b}/` : null);
  if (compact)
    return (
      <div className="flex flex-wrap items-center gap-1">
        <input
          type="date"
          aria-label={t("filter.start")}
          value={isDay(start) ? start : ""}
          onChange={(e) => set(e.target.value || null, end)}
          className={`${control} min-w-28 flex-1`}
        />
        <span className="text-neutral-400">{onward()}</span>
        <input
          type="date"
          aria-label={t("filter.end")}
          value={isDay(end) ? end : ""}
          onChange={(e) => set(start, e.target.value || null)}
          className={`${control} min-w-28 flex-1`}
        />
      </div>
    );
  const picking = !start || !!end ? "start" : "end";
  const field = (label: string, day: string | null, on: boolean) => (
    <div
      className={`min-w-0 flex-1 rounded-md border px-2 py-1 transition-colors duration-150 ${
        on ? "border-blue-400 ring-2 ring-blue-500/20 dark:border-blue-500" : "border-neutral-200 dark:border-neutral-700"
      }`}
    >
      <div className="text-[10px] uppercase tracking-wide text-neutral-400">{label}</div>
      <div className={`truncate ${day ? "" : "text-neutral-400"}`}>{day ? dateLabel(day) : "—"}</div>
    </div>
  );
  return (
    <div className="space-y-1.5">
      <div className="flex items-stretch gap-1.5">
        {field(t("filter.start"), start, picking === "start")}
        {field(t("filter.end"), end, picking === "end")}
      </div>
      <MiniCalendar
        start={start && isDay(start) ? start : start ? resolveRelativeDay(start) : null}
        end={end && isDay(end) ? end : end ? resolveRelativeDay(end) : null}
        range
        onPick={(day) => (picking === "start" ? onChange(`${day}/`) : set(start, day))}
      />
      <p className="px-0.5 text-xs text-neutral-500" aria-live="polite">
        {picking === "start" ? t("filter.pickStart") : t("filter.pickEnd")}
      </p>
    </div>
  );
}

/** "Is relative to today": this week, the past 7 days, the next 2 months… */
function RelativeDateValue({ value, onChange, compact }: { value: ViewFilter["value"]; onChange: (v: string) => void; compact?: boolean }) {
  const period = parseRelativePeriod(value) ?? { direction: "this", count: 1, unit: "week" };
  const set = (patch: Partial<RelativePeriod>) => onChange(formatRelativePeriod({ ...period, ...patch }));
  const [countText, setCountText] = useState(String(period.count));
  const bounds = relativePeriodBounds(formatRelativePeriod(period));
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        <select
          aria-label={t("filter.dirLabel")}
          value={period.direction}
          onChange={(e) => set({ direction: e.target.value as RelativePeriod["direction"] })}
          className={`${control} min-w-20 flex-1 font-medium`}
        >
          {RELATIVE_DIRECTIONS.map((d) => (
            <option key={d} value={d}>
              {t(`filter.dir.${d}` as MessageKey)}
            </option>
          ))}
        </select>
        {period.direction !== "this" && (
          <input
            type="number"
            min={1}
            max={999}
            inputMode="numeric"
            aria-label={t("filter.count")}
            value={countText}
            onChange={(e) => {
              setCountText(e.target.value);
              const n = Math.round(Number(e.target.value));
              if (n >= 1 && n <= 999) set({ count: n });
            }}
            onBlur={() => setCountText(String(period.count))}
            className={`${control} w-14`}
          />
        )}
        <select
          aria-label={t("filter.unitLabel")}
          value={period.unit}
          onChange={(e) => set({ unit: e.target.value as RelativePeriod["unit"] })}
          className={`${control} min-w-20 flex-1`}
        >
          {RELATIVE_UNITS.map((u) => (
            <option key={u} value={u}>
              {t(`filter.unit.${u}` as MessageKey, { count: period.direction === "this" ? 1 : period.count })}
            </option>
          ))}
        </select>
      </div>
      {!compact && bounds && (
        <>
          <MiniCalendar key={formatRelativePeriod(period)} start={bounds[0]} end={bounds[1]} range />
          <p className="border-t border-neutral-200 px-0.5 pt-1.5 text-xs text-neutral-500 dark:border-neutral-700">{t("filter.followsToday")}</p>
        </>
      )}
    </div>
  );
}

// ---------- Calendar ----------

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase(intlLocale()) + s.slice(1);
/** A weekday in two letters; in Arabic, where nearly all of them begin with the article, the one letter that calendars use. */
const shortWeekday = (day: Date) =>
  currentLocale() === "ar" ? day.toLocaleDateString(intlLocale(), { weekday: "narrow" }) : capitalize(day.toLocaleDateString(intlLocale(), { weekday: "short" }).replace(".", "").slice(0, 2));

/** A month of days, Monday first. Shows a day or a range; picks days when onPick is given. */
function MiniCalendar({ start, end, range, onPick }: { start?: string | null; end?: string | null; range?: boolean; onPick?: (day: string) => void }) {
  const today = localDay(new Date());
  const [month, setMonth] = useState(() => (start ?? today).slice(0, 7));
  const [slide, setSlide] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(y, m - 1, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, i) => localDay(new Date(y, m - 1, 1 - offset + i)));
  const go = (delta: number) => {
    setSlide(delta);
    setMonth(localDay(new Date(y, m - 1 + delta, 1)).slice(0, 7));
  };
  // While the end of a range is being picked, the hovered day previews it.
  const previewEnd = range && start && !end && onPick ? hover : null;
  const lastDay = end ?? previewEnd;
  const [lo, hi] = start && lastDay ? ([start, lastDay].sort() as [string, string]) : [start ?? null, start ?? null];
  const weekdays = Array.from({ length: 7 }, (_, i) => shortWeekday(new Date(2024, 0, 1 + i)));

  return (
    <div className="select-none" onMouseLeave={() => setHover(null)}>
      <div className="flex items-center justify-between px-1 py-1">
        <span className="font-semibold">{capitalize(first.toLocaleDateString(intlLocale(), { month: "short", year: "numeric" }).replace(".", ""))}</span>
        <div className="flex items-center gap-0.5 text-neutral-500">
          <button aria-label={t("filter.prevMonth")} onClick={() => go(-1)} className="rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <ChevronLeft size={15} />
          </button>
          <button aria-label={t("filter.nextMonth")} onClick={() => go(1)} className="rounded p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-neutral-400">
        {weekdays.map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>
      <div key={month} className="nt-slide grid grid-cols-7 gap-y-0.5 text-center" style={{ "--nt-slide": `${slide * 14}px` } as CSSProperties}>
        {days.map((d) => {
          const inMonth = d.slice(0, 7) === month;
          const edge = d === lo || d === hi;
          const inside = !!lo && !!hi && d > lo && d < hi;
          const band = !!lo && !!hi && lo !== hi && (inside || edge);
          return (
            <div
              key={d}
              className={`${band ? "bg-blue-50 dark:bg-blue-500/15" : ""} ${band && d === lo ? "rounded-s-md" : ""} ${band && d === hi ? "rounded-e-md" : ""}`}
            >
              <button
                type="button"
                disabled={!onPick}
                aria-label={formatDateString(d)}
                aria-pressed={edge}
                onClick={() => onPick?.(d)}
                onMouseEnter={() => setHover(d)}
                className={`h-8 w-full rounded-md text-sm transition-colors duration-100 ${
                  edge
                    ? "bg-blue-600 font-medium text-white"
                    : `${inMonth ? "" : "text-neutral-400 dark:text-neutral-600"} ${d === today ? "font-semibold text-blue-600 dark:text-blue-400" : ""} ${onPick ? "hover:bg-neutral-100 dark:hover:bg-neutral-800" : ""}`
                } ${onPick ? "cursor-pointer" : "cursor-default"}`}
              >
                {Number(d.slice(8))}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

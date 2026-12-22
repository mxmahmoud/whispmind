import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import {
  FORMAT_BADGE_ICONS,
  FORMAT_BADGE_LABEL_MAX,
  FORMAT_COLORS,
  FORMAT_RULES_MAX,
  formatRuleGroup,
  formatRuleInvalid,
  pruneFilterGroup,
  t,
  type DatabaseData,
  type FilterGroup,
  type FormatBadgeIcon,
  type FormatRule,
  type FormatStyle,
  type MessageKey,
  type OptionColor,
  type ViewConfig,
} from "@whispmind/shared";
import { AddRuleButtons, FilterGroupRows, IdentityOperatorsContext, newFilter, type SaveTree } from "./Filters";
import { dbKey, viewMutationKey } from "./hooks";
import { FormatBadge, badgeIconName, formatAttrs } from "./formatting";

const control =
  "rounded border border-neutral-200 bg-transparent px-1.5 py-1 outline-none focus:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900";
const iconButton = "rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 disabled:opacity-30 dark:hover:bg-neutral-800 dark:hover:text-neutral-200";
const colorName = (c: OptionColor) => t(`color.${c}` as MessageKey);
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const NO_RULES: FormatRule[] = [];
/** The rules a view stores. The same array every time when there are none: the editor compares them by identity. */
export const storedFormatRules = (config: ViewConfig) => config.formatRules ?? NO_RULES;

/** The view's conditional formatting: rules in order, each a condition, a target and a style. */
export function FormatRulesEditor({ data, config, onChange }: { data: DatabaseData; config: ViewConfig; onChange: (patch: Partial<ViewConfig>) => void }) {
  const stored = storedFormatRules(config);
  // A local copy, so quick edits build on each other; the stored rules come back once nothing is in flight.
  const [rules, setRules] = useState(stored);
  const [adopted, setAdopted] = useState(stored);
  const busy = useIsMutating({ mutationKey: viewMutationKey(data.id) }) + useIsFetching({ queryKey: dbKey(data.id) }) > 0;
  if (!busy && stored !== adopted) {
    setAdopted(stored);
    setRules(stored);
  }
  const save = (next: FormatRule[]) => {
    setRules(next);
    onChange({ formatRules: next });
  };
  const properties = data.properties.filter((p) => p.type !== "button");
  const fresh = () => (properties[0] ? newFilter(properties[0], data) : null);
  const add = () => {
    const first = fresh();
    if (first) save([...rules, { id: newId(), condition: { mode: "and", children: [first] }, target: "row", style: { background: "red" } }]);
  };
  const update = (i: number, rule: FormatRule) => save(rules.map((r, j) => (j === i ? rule : r)));
  const move = (i: number, by: number) => {
    const next = [...rules];
    const [rule] = next.splice(i, 1);
    next.splice(i + by, 0, rule!);
    save(next);
  };

  return (
    <IdentityOperatorsContext.Provider value={false}>
      <div className="max-h-[70vh] space-y-2 overflow-y-auto p-1 text-sm" data-format-rules>
        <div className="px-1 text-xs font-medium text-neutral-500">{t("format.title")}</div>
        {!rules.length && <p className="px-1 text-neutral-500">{t("format.none")}</p>}
        {rules.length > 1 && <p className="px-1 text-xs text-neutral-500">{t("format.order")}</p>}
        {rules.map((rule, i) => (
          <RuleEditor
            key={rule.id}
            data={data}
            rule={rule}
            index={i}
            count={rules.length}
            fresh={fresh}
            onChange={(next) => update(i, next)}
            onMove={(by) => move(i, by)}
            onDelete={() => save(rules.filter((_, j) => j !== i))}
          />
        ))}
        <button
          className="flex items-center gap-1 rounded px-2 py-1 text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
          disabled={rules.length >= FORMAT_RULES_MAX || !properties.length}
          onClick={add}
        >
          <Plus size={14} /> {t("format.add")}
        </button>
      </div>
    </IdentityOperatorsContext.Provider>
  );
}

function RuleEditor({ data, rule, index, count, fresh, onChange, onMove, onDelete }: {
  data: DatabaseData;
  rule: FormatRule;
  index: number;
  count: number;
  fresh: () => ReturnType<typeof newFilter> | null;
  onChange: (rule: FormatRule) => void;
  onMove: (by: number) => void;
  onDelete: () => void;
}) {
  const tree = formatRuleGroup(rule);
  // A rule keeps at least one condition: removing the last one leaves the rule as it is.
  const save: SaveTree = (edit) => {
    const next: FilterGroup | null = pruneFilterGroup(edit(tree), () => true);
    if (next) onChange({ ...rule, condition: next });
  };
  const style = rule.style;
  const setStyle = (patch: Partial<FormatStyle>) => {
    const next: FormatStyle = { ...style, ...patch };
    for (const key of Object.keys(next) as (keyof FormatStyle)[]) if (next[key] === undefined) delete next[key];
    // A rule always shows something: without any style, it falls back to a gray background.
    onChange({ ...rule, style: next.background || next.text || next.badge ? next : { background: "gray" } });
  };
  const target = rule.target === "row" ? "" : rule.target.cell;
  const invalid = formatRuleInvalid(rule, data.properties);
  const label = t("format.rule", { n: index + 1 });

  return (
    <div role="group" aria-label={label} className="space-y-1.5 rounded border border-neutral-200 p-2 dark:border-neutral-700" data-format-rule={rule.id}>
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-medium text-neutral-500">{label}</span>
        <label className="ml-2 flex items-center gap-1 text-xs text-neutral-500">
          {t("format.target")}
          <select
            className={`${control} w-36 min-w-0`}
            value={target}
            onChange={(e) => onChange({ ...rule, target: e.target.value ? { cell: e.target.value } : "row" })}
          >
            <option value="">{t("format.targetRow")}</option>
            {data.properties.filter((p) => p.type !== "button").map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
            {target && !data.properties.some((p) => p.id === target) && <option value={target} disabled>{t("format.deletedProperty")}</option>}
          </select>
        </label>
        <span className="ml-auto flex items-center">
          <button className={iconButton} aria-label={t("format.moveUp")} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp size={14} /></button>
          <button className={iconButton} aria-label={t("format.moveDown")} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown size={14} /></button>
          <button className={`${iconButton} hover:text-red-600`} aria-label={t("format.delete")} onClick={onDelete}><Trash2 size={14} /></button>
        </span>
      </div>
      {invalid && (
        <p role="note" className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300" data-format-invalid>
          <TriangleAlert size={12} aria-hidden /> {t("format.invalid")}
        </p>
      )}
      <div className="space-y-1.5 overflow-x-auto">
        <FilterGroupRows data={data} tree={tree} group={tree} path={[]} save={save} fresh={fresh} keepsOne />
        <div className="flex items-center">
          <AddRuleButtons tree={tree} path={[]} save={save} fresh={fresh} ruleLabel={t("format.addCondition")} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
        <ColorSelect label={t("format.background")} value={style.background} onChange={(background) => setStyle({ background })} />
        <ColorSelect label={t("format.text")} value={style.text} onChange={(text) => setStyle({ text })} />
        <label className="flex items-center gap-1">
          {t("format.badge")}
          <select
            className={control}
            value={style.badge?.icon ?? ""}
            onChange={(e) => setStyle({ badge: e.target.value ? { ...style.badge, icon: e.target.value as FormatBadgeIcon } : undefined })}
          >
            <option value="">{t("format.noBadge")}</option>
            {FORMAT_BADGE_ICONS.map((icon) => <option key={icon} value={icon}>{badgeIconName(icon)}</option>)}
          </select>
        </label>
        {style.badge && (
          <label className="flex items-center gap-1">
            {t("format.badgeLabel")}
            <input
              key={`${rule.id}:${style.badge.label ?? ""}`}
              className={`${control} w-28`}
              maxLength={FORMAT_BADGE_LABEL_MAX}
              defaultValue={style.badge.label ?? ""}
              onBlur={(e) => {
                const value = e.target.value.trim();
                if (value !== (style.badge?.label ?? "")) setStyle({ badge: { icon: style.badge!.icon, ...(value ? { label: value } : {}) } });
              }}
            />
          </label>
        )}
        <span className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5" {...formatAttrs(style)} data-format-preview aria-label={t("format.preview")}>
          {t("format.sample")}
          {style.badge && <FormatBadge badge={style.badge} />}
        </span>
      </div>
    </div>
  );
}

function ColorSelect({ label, value, onChange }: { label: string; value: OptionColor | undefined; onChange: (c: OptionColor | undefined) => void }) {
  return (
    <label className="flex items-center gap-1">
      {label}
      <select className={control} value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as OptionColor | undefined)}>
        <option value="">{t("format.noColor")}</option>
        {FORMAT_COLORS.map((c) => <option key={c} value={c}>{colorName(c)}</option>)}
      </select>
    </label>
  );
}

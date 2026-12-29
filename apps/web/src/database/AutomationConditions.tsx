import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CloudSun, Plus, Search, Trash2, TriangleAlert } from "lucide-react";
import {
  AUTOMATION_CONDITIONS_MAX,
  WEATHER_CONDITIONS,
  WEATHER_DAYS_MAX,
  filterGroupLeaves,
  pruneFilterGroup,
  t,
  type AutomationCondition,
  type AutomationTrigger,
  type DatabaseData,
  type FilterGroup,
  type MessageKey,
  type RowCondition,
  type WeatherCondition,
  type WeatherPlace,
} from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import { HINT, LABEL } from "../buttons/StepParts";
import { Select } from "../components/ui";
import { focusIsLost } from "../lib/dialogFocus";
import { useNextFocus } from "../lib/nextFocus";
import { AddRuleButtons, FilterGroupRows, IdentityOperatorsContext, newFilter, type SaveTree } from "./Filters";
import {
  canAddCondition,
  conditionData,
  conditionsFor,
  conditionsProblem,
  isTemperature,
  newRowCondition,
  newWeatherCondition,
  withWeatherIs,
} from "./automationForm";

const field =
  "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900";

/**
 * Whether the server has the weather turned on (an administrator's choice): without it no weather condition can be added.
 * Undefined until the server has said.
 */
export function useWeatherOn(): boolean | undefined {
  const policy = useQuery({
    queryKey: ["webhook-policy"],
    queryFn: () => api<{ weather?: boolean }>("/buttons/webhook-policy"),
    staleTime: 60_000,
  });
  return policy.data?.weather;
}

/** "Only if": up to five conditions that must all hold before the steps run. Without a database only the weather. */
export function ConditionsEditor({
  data,
  trigger,
  conditions,
  onChange,
}: {
  data: DatabaseData | null;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  onChange: (conditions: AutomationCondition[]) => void;
}) {
  const weatherOn = useWeatherOn();
  // A schedule has no row to test, and neither has a routine without a database.
  const hasRow = !!data && trigger.type !== "schedule";
  const fresh = hasRow ? newRowCondition(data) : null;
  const shown = conditionsFor(trigger, conditions).filter((c) => !!data || c.type !== "row");
  // Without a database there are no columns a condition could miss: the check only looks at the weather's place.
  const problem = shown.length ? conditionsProblem(shown, data ?? ({ properties: [] } as unknown as DatabaseData)) : null;
  const replace = (i: number, next: AutomationCondition) => onChange(shown.map((c, j) => (j === i ? next : c)));
  const button = "flex items-center gap-1 rounded px-2 py-1 text-sm text-neutral-600 max-md:min-h-11 hover:bg-neutral-100 disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800";

  return (
    <section className="space-y-2" data-automation-conditions>
      <div>
        <h3 className={LABEL}>{t("automation.only")}</h3>
        <p className={HINT}>{t(shown.length ? "automation.onlyHelp" : "automation.onlyNone")}</p>
      </div>
      {shown.map((c, i) =>
        c.type === "row" && data ? (
          <RowConditionEditor key={i} data={data} condition={c} onChange={(next) => replace(i, next)} onRemove={() => onChange(shown.filter((_, j) => j !== i))} />
        ) : (
          c.type === "weather" && (
            <WeatherConditionEditor key={i} condition={c} off={weatherOn === false} onChange={(next) => replace(i, next)} onRemove={() => onChange(shown.filter((_, j) => j !== i))} />
          )
        ),
      )}
      {problem && (
        <p role="note" className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-300" data-condition-problem>
          <TriangleAlert size={12} aria-hidden className="mt-0.5 shrink-0" /> {t(problem)}
        </p>
      )}
      {/* The words of the buttons, not their edges, stand under the fields. */}
      <div className="-mx-2 flex flex-wrap items-center gap-1">
        {hasRow && (
          <button type="button" className={button} disabled={!fresh || !canAddCondition(shown)} onClick={() => fresh && onChange([...shown, fresh])} data-add-row-condition>
            <Plus size={14} /> {t("automation.addRowCondition")}
          </button>
        )}
        {weatherOn && (
          <button type="button" className={button} disabled={!canAddCondition(shown)} onClick={() => onChange([...shown, newWeatherCondition()])} data-add-weather-condition>
            <CloudSun size={14} /> {t("automation.addWeatherCondition")}
          </button>
        )}
        {!canAddCondition(shown) && <span className={`px-2 ${HINT}`}>{t("automation.conditionsFull", { count: AUTOMATION_CONDITIONS_MAX })}</span>}
      </div>
    </section>
  );
}

function ConditionFrame({ label, onRemove, children, name }: { label: string; onRemove: () => void; children: React.ReactNode; name: string }) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5 rounded border border-neutral-200 p-2 dark:border-neutral-700" data-automation-condition={name}>
      <div className="flex items-center gap-1.5">
        <span className={HINT}>{label}</span>
        <button
          type="button"
          className="ms-auto rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800"
          aria-label={t("automation.removeCondition")}
          title={t("automation.removeCondition")}
          onClick={onRemove}
        >
          <Trash2 size={14} />
        </button>
      </div>
      {children}
    </div>
  );
}

/** On a phone the fields are 44 px high: "Where", "And" or "Or" stands in the middle of the line it leads. */
const LEADS =
  "max-md:[&_[data-filter-lead]]:flex max-md:[&_[data-filter-lead]]:min-h-11 max-md:[&_[data-filter-lead]]:items-center max-md:[&_[data-filter-lead]]:justify-end max-md:[&_[data-filter-lead]]:pt-0";

/** The row matches a filter, written as a view's filter is: "Me" is the person the automation runs as. */
function RowConditionEditor({ data, condition, onChange, onRemove }: { data: DatabaseData; condition: RowCondition; onChange: (c: RowCondition) => void; onRemove: () => void }) {
  // Only the columns that hold their own values: the server refuses the others.
  const scope = conditionData(data);
  const tree: FilterGroup = condition.filter;
  const fresh = () => (scope.properties[0] ? newFilter(scope.properties[0], scope) : null);
  const adding = useRef<HTMLDivElement>(null);
  const focusNext = useNextFocus();
  // A condition keeps at least one rule: the last one has nothing that removes it (remove the condition instead).
  const save: SaveTree = (edit) => {
    const next = pruneFilterGroup(edit(tree), () => true);
    if (!next) return;
    onChange({ ...condition, filter: next });
    // The X pressed may be gone with its rule, or as the one rule left has none.
    if (filterGroupLeaves(next).length < filterGroupLeaves(tree).length)
      focusNext(() => (focusIsLost() ? adding.current?.querySelector("button") : null));
  };
  return (
    <ConditionFrame label={t("automation.conditionRow")} onRemove={onRemove} name="row">
      <IdentityOperatorsContext.Provider value={false}>
        <div className={`space-y-1.5 overflow-x-auto ${LEADS}`}>
          <FilterGroupRows data={scope} tree={tree} group={tree} path={[]} save={save} fresh={fresh} keepsOne />
          {/* On a phone the words of both take two lines in some languages: they begin beside their sign. */}
          <div ref={adding} className="flex items-center text-xs [&_button]:text-start">
            <AddRuleButtons tree={tree} path={[]} save={save} fresh={fresh} ruleLabel={t("format.addCondition")} />
          </div>
        </div>
      </IdentityOperatorsContext.Provider>
      <p className={HINT}>{t("automation.conditionRowHelp")}</p>
    </ConditionFrame>
  );
}

const dayLabel = (day: number) => (day === 0 ? t("automation.weather.today") : day === 1 ? t("automation.weather.tomorrow") : t("automation.weather.inDays", { count: day }));

/**
 * The forecast at a place, for a day: it holds when the weather is as asked. `off`: the weather was turned off on this
 * server since the condition was added.
 */
export function WeatherConditionEditor({
  condition,
  off,
  onChange,
  onRemove,
}: {
  condition: WeatherCondition;
  off: boolean;
  onChange: (c: WeatherCondition) => void;
  onRemove: () => void;
}) {
  return (
    <ConditionFrame label={t("automation.conditionWeather")} onRemove={onRemove} name="weather">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <PlacePicker place={condition.place} onPick={(place) => onChange({ ...condition, place })} />
        <Select className="py-1.5" value={condition.day} aria-label={t("automation.weather.day")} onChange={(e) => onChange({ ...condition, day: Number(e.target.value) })}>
          {Array.from({ length: WEATHER_DAYS_MAX + 1 }, (_, day) => (
            <option key={day} value={day}>
              {dayLabel(day)}
            </option>
          ))}
        </Select>
        <Select className="py-1.5" value={condition.is} aria-label={t("automation.weather.is")} onChange={(e) => onChange(withWeatherIs(condition, e.target.value as WeatherCondition["is"]))}>
          {WEATHER_CONDITIONS.map((is) => (
            <option key={is} value={is}>
              {t(`automation.weather.is.${is}` as MessageKey)}
            </option>
          ))}
        </Select>
        {isTemperature(condition.is) && (
          <label className="flex items-center gap-1">
            <input
              type="number"
              className={`${field} w-20`}
              aria-label={t("automation.weather.value")}
              min={-90}
              max={90}
              step={1}
              value={condition.value ?? 0}
              onChange={(e) => {
                const n = e.target.valueAsNumber;
                if (Number.isFinite(n)) onChange({ ...condition, value: Math.min(90, Math.max(-90, n)) });
              }}
            />
            <span className="text-neutral-500">°C</span>
          </label>
        )}
      </div>
      <p className={HINT}>{t(off ? "widget.weatherOff" : "automation.weather.help")}</p>
    </ConditionFrame>
  );
}

/** The place whose forecast counts: found by name through the server (which asks the weather service, never the browser). */
export function PlacePicker({ place, onPick }: { place: WeatherCondition["place"]; onPick: (place: WeatherCondition["place"]) => void }) {
  const [editing, setEditing] = useState(!place.name);
  const [text, setText] = useState("");
  // The search waits for a pause in typing: places are rate limited.
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const search = useQuery({
    queryKey: ["weather-places", query],
    enabled: editing && query.length >= 2,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => (await api<{ places: WeatherPlace[] }>(`/weather/places?${new URLSearchParams({ q: query })}`)).places,
  });
  const off = search.error instanceof ApiError && search.error.code === "weather_off";

  if (!editing)
    return (
      <button
        type="button"
        className={`${field} flex items-center gap-1 text-start hover:bg-neutral-50 dark:hover:bg-neutral-800`}
        title={t("automation.weather.change")}
        onClick={() => setEditing(true)}
        data-weather-place
      >
        <CloudSun size={14} aria-hidden /> {place.name}
      </button>
    );
  return (
    <div className="relative min-w-48 flex-1">
      <label className="flex items-center gap-1">
        <Search size={14} className="text-neutral-400" aria-hidden />
        <input
          className={`${field} min-w-0 flex-1`}
          value={text}
          autoFocus={!!place.name}
          placeholder={t("automation.weather.search")}
          aria-label={t("automation.weather.place")}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {off && <p className="mt-1 text-xs text-neutral-500">{t("widget.weatherOff")}</p>}
      {!off && search.isSuccess && !search.data.length && <p className="mt-1 text-xs text-neutral-500">{t("automation.weather.noResult")}</p>}
      {(search.data ?? []).length > 0 && (
        <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border border-neutral-200 bg-white text-sm shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
          {(search.data ?? []).map((p) => (
            <li key={`${p.latitude},${p.longitude}`}>
              <button
                type="button"
                className="block w-full truncate px-2 py-1 text-start hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => {
                  onPick({ name: p.name.slice(0, 100), latitude: p.latitude, longitude: p.longitude });
                  setEditing(false);
                  setText("");
                }}
              >
                {p.name} <span className="text-xs text-neutral-400">{p.region}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

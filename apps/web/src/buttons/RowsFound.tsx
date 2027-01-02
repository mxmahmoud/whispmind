import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus } from "lucide-react";
import {
  AI_STEP_KINDS_MAX,
  AI_STEP_ROWS_ALL_MAX,
  listText,
  t,
  type AiStepEach,
  type AiStepRate,
  type DatabaseData,
  type DatabaseProperty,
  type MessageKey,
} from "@whispmind/shared";
import { LineWithHelp } from "../components/HelpSign";
import { ErrorText } from "../components/ui";
import { api } from "../lib/api";
import { FOCUS_RING, useNextFocus } from "../lib/nextFocus";
import {
  goneOf,
  helpfulFor,
  kindColumns,
  kindsLookedFor,
  mostOf,
  nameToAdd,
  opinionConfig,
  opinionMarks,
  pickedRate,
  ratingColumn,
  toggledKind,
  withEach,
  withRate,
  type HelpfulColumn,
  type RowsSettings,
} from "../routines/rowsFound";
import { SwitchRow } from "../routines/sections/AskFirst";
import { ADD_BUTTON, mayAddColumns, NewChoiceColumn, useNewChoiceColumn } from "./NewChoiceColumn";

const HINT = "text-xs text-neutral-500 dark:text-neutral-400";
const select = "h-11 max-w-full min-w-0 rounded-md border border-neutral-300 bg-white px-2 text-sm dark:border-neutral-700 dark:bg-neutral-900";
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/60";
/** A choice with no value of its own: the text for "none of them". */
const NONE = "";

/** A name and its list, on one line where there is room. */
function Pick({ label, value, onChange, children, name }: { label: string; value: string; onChange: (value: string) => void; children: ReactNode; name: string }) {
  return (
    <label className="flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span>{label}</span>
      <select className={select} value={value} onChange={(e) => onChange(e.target.value)} data-rows-found={name}>
        {children}
      </select>
    </label>
  );
}

/** The columns to choose from; one that is gone by now is shown as a dash. */
function ColumnOptions({ columns, value, none }: { columns: readonly DatabaseProperty[]; value: string; none?: MessageKey }) {
  return (
    <>
      {none ? <option value={NONE}>{t(none)}</option> : !value && <option value={NONE}>—</option>}
      {value && !columns.some((c) => c.id === value) && <option value={value}>—</option>}
      {columns.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </>
  );
}

/** Choices of a column to tick, in rows that wrap. */
function Ticks({ label, options, ticked, disabled = () => false, onToggle, name }: {
  label: string;
  options: readonly { id: string; name: string }[];
  ticked: readonly string[];
  disabled?: (id: string) => boolean;
  onToggle: (id: string, on: boolean) => void;
  name: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-4" data-rows-found={name}>
      {options.map((o) => (
        <label key={o.id} className="flex min-h-11 max-w-full items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-blue-600"
            checked={ticked.includes(o.id)}
            disabled={disabled(o.id)}
            onChange={(e) => onToggle(o.id, e.target.checked)}
            data-choice={o.id}
          />
          <span className="min-w-0 break-words">{o.name}</span>
        </label>
      ))}
    </div>
  );
}

/**
 * Which rows are looked for and how many: for each choice of a column by itself, or all together; whether they are rated, and by what;
 * and a button that adds the columns such rows are the better for. Drawn for a task in words and for an AI step alike.
 * `database`: the one the rows go to, once it is loaded.
 */
export function RowsFound<T extends RowsSettings>({ value, onChange, database }: { value: T; onChange: (next: T) => void; database: DatabaseData | null }) {
  const [lowered, setLowered] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const columns = database?.properties ?? [];
  const { each, rate } = value;
  const column = each ? columns.find((c) => c.id === each.propertyId) : undefined;
  // Not a column that says what was liked, or holds the rating: an entry is not looked for by those.
  const offered = kindColumns(columns, each?.propertyId).filter((c) => c.id === each?.propertyId || (c.id !== rate?.propertyId && c.id !== rate?.marks?.propertyId));
  const most = mostOf(columns, value);
  const kinds = each ? kindsLookedFor(column, each) : [];
  const look = (kinds: AiStepEach | undefined, all = columns) => {
    const next = withEach(value, kinds, all);
    setLowered(next.max < value.max);
    onChange(next);
  };
  const options = column?.config.options ?? [];

  return (
    <div ref={region} className="space-y-2" data-rows-found-settings>
      {(offered.length > 0 || each) && (
        <Pick label={t("routine.find.by")} name="by" value={each?.propertyId ?? NONE} onChange={(id) => look(id ? { propertyId: id } : undefined)}>
          <ColumnOptions columns={offered} value={each?.propertyId ?? NONE} none="routine.find.byNone" />
        </Pick>
      )}
      {database && !offered.length && !each && (
        <p className={HINT} data-rows-found-no-kinds>
          {t("routine.find.byHint")}
        </p>
      )}
      {database && mayAddColumns(database) && (
        <NewChoiceColumn
          database={database}
          needed={!each}
          onMade={(made) => look({ propertyId: made.id }, [...columns.filter((c) => c.id !== made.id), made])}
          chosenIn={() => region.current?.querySelector<HTMLElement>("[data-rows-found='by']")}
        />
      )}
      {each && column && (
        <div className="space-y-1 ps-2">
          <Ticks
            label={t("routine.find.kinds")}
            name="kinds"
            options={options}
            ticked={kinds}
            // The last one can't go, and no more than a run takes can come.
            disabled={(id) => (kinds.includes(id) ? kinds.length === 1 : kinds.length >= AI_STEP_KINDS_MAX)}
            onToggle={(id, on) => look(toggledKind(column, each, id, on))}
          />
          {(!each.optionIds || kinds.length >= AI_STEP_KINDS_MAX) && (
            <p className={HINT} data-rows-found-note>
              {options.length <= AI_STEP_KINDS_MAX && !each.optionIds
                ? t("routine.find.kindsNew")
                : t(each.optionIds ? "routine.find.kindsFull" : "routine.find.kindsFirst", { count: AI_STEP_KINDS_MAX })}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3">
        <Pick label={t(each ? "routine.find.atMostEach" : "routine.where.atMost")} name="max" value={String(Math.min(value.max, most))} onChange={(max) => (setLowered(false), onChange({ ...value, max: Number(max) }))}>
          {Array.from({ length: most }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Pick>
        {each && kinds.length > 0 && <span className={HINT}>{t("routine.find.inAll", { count: Math.min(AI_STEP_ROWS_ALL_MAX, Math.min(value.max, most) * kinds.length) })}</span>}
      </div>
      <p role="status" className={`${HINT} empty:hidden`}>
        {lowered && each ? t("routine.find.lowered", { count: value.max }) : ""}
      </p>
      {database && <Rating value={value} onChange={onChange} database={database} />}
      {database && <AddColumns value={value} onChange={onChange} database={database} />}
    </div>
  );
}

/** What a choice may say of an entry. */
const MARKS = [
  { list: "liked", label: "routine.find.liked" },
  { list: "disliked", label: "routine.find.disliked" },
] as const;

/** Whether the rows are rated, where the number goes, and what is behind "More". */
function Rating<T extends RowsSettings>({ value, onChange, database }: { value: T; onChange: (next: T) => void; database: DatabaseData }) {
  const { rate, each } = value;
  const gone = rate && goneOf(rate, database);
  // What has to be chosen again isn't left out of sight.
  const lost = !!gone && (gone.view || gone.marks);
  const [more, setMore] = useState(lost);
  useEffect(() => {
    if (lost) setMore(true);
  }, [lost]);
  const region = useId();
  const box = useRef<HTMLDivElement>(null);
  const columns = database.properties;
  const others = (...ids: (string | undefined)[]) => columns.filter((c) => !ids.includes(c.id));
  const change = (patch: { [K in keyof AiStepRate]?: AiStepRate[K] | undefined }) => rate && onChange(withRate(value, { ...rate, ...patch }));
  const marks = rate?.marks;
  const marked = columns.find((c) => c.id === marks?.propertyId);
  const tick = (list: "liked" | "disliked", id: string, on: boolean) => {
    if (!marks) return;
    const other = list === "liked" ? "disliked" : "liked";
    // A choice says one of the two.
    change({ marks: { ...marks, [list]: on ? [...marks[list], id] : marks[list].filter((one) => one !== id), [other]: marks[other].filter((one) => one !== id) } });
  };
  return (
    <div data-rows-found-rate>
      <SwitchRow
        name="rate"
        label={t("routine.find.rate")}
        more={t(rate?.onlyNew ? "routine.find.rateHintNew" : "routine.find.rateHint")}
        checked={!!rate}
        onChange={(on) => onChange(withRate(value, on ? pickedRate(columns, database.rows ?? [], each) : undefined))}
      />
      {rate && (
        <div className="space-y-1 ps-2">
          <Pick label={t("routine.find.rating")} name="rating" value={rate.propertyId} onChange={(id) => change({ propertyId: id })}>
            <ColumnOptions columns={others(each?.propertyId, rate.reasonId).filter((c) => c.type === "number")} value={rate.propertyId} />
          </Pick>
          <Pick label={t("routine.find.reason")} name="reason" value={rate.reasonId ?? NONE} onChange={(id) => change({ reasonId: id || undefined })}>
            <ColumnOptions columns={others(each?.propertyId, rate.propertyId).filter((c) => c.type === "text")} value={rate.reasonId ?? NONE} none="routine.find.reasonNone" />
          </Pick>
          <Pick label={t("routine.find.over")} name="over" value={rate.overId ?? NONE} onChange={(id) => change({ overId: id || undefined })}>
            <ColumnOptions columns={columns.filter((c) => c.type === "date")} value={rate.overId ?? NONE} none="routine.find.overNone" />
          </Pick>
          <Pick label={t("routine.find.rateThere")} name="there" value={rate.onlyNew ? "new" : "each"} onChange={(which) => change({ onlyNew: which === "new" ? true : undefined })}>
            <option value="each">{t("routine.find.rateThereEach")}</option>
            <option value="new">{t("routine.find.rateThereNew")}</option>
          </Pick>
          {rate.onlyNew && (
            <p className={HINT}>
              <LineWithHelp about={t("routine.find.rateThere")} text={t("routine.find.rateThereLine")} more={t("routine.find.rateThereHint")} />
            </p>
          )}
          <button
            type="button"
            aria-expanded={more}
            aria-controls={more ? region : undefined}
            className={`inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium ${FOCUS}`}
            onClick={() => setMore(!more)}
            data-rows-found-more
          >
            <ChevronRight size={16} aria-hidden className={`transition-transform motion-reduce:transition-none ${more ? "rotate-[calc(90deg*var(--nt-dir))]" : ""}`} />
            {t("routine.find.more")}
          </button>
          {more && (
            <div ref={box} id={region} className="space-y-1">
              <Pick label={t(rate.onlyNew ? "routine.find.which" : "routine.find.again")} name="view" value={rate.viewId ?? NONE} onChange={(id) => change({ viewId: id || undefined })}>
                <option value={NONE}>{t("routine.find.againAll")}</option>
                {rate.viewId && !database.views.some((v) => v.id === rate.viewId) && <option value={rate.viewId}>—</option>}
                {database.views.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Pick>
              <Pick
                label={t("routine.find.marks")}
                name="marks"
                value={marks?.propertyId ?? NONE}
                onChange={(id) => change({ marks: id ? { propertyId: id, liked: [], disliked: [] } : undefined })}
              >
                <ColumnOptions
                  columns={columns.filter((c) => (c.type === "select" || c.type === "status") && !!c.config.options?.length)}
                  value={marks?.propertyId ?? NONE}
                  none="routine.find.marksNone"
                />
              </Pick>
              {mayAddColumns(database) && (
                <NewOpinion
                  database={database}
                  // One that is there under that name can be chosen above.
                  needed={helpfulFor(columns, [], [], rate).columns.some(({ key }) => key === "opinion")}
                  onMade={(made) => change({ marks: opinionMarks([made]) })}
                  chosenIn={() => box.current?.querySelector<HTMLElement>("[data-rows-found='marks']")}
                />
              )}
              {marks &&
                marked &&
                MARKS.map(({ list, label }) => (
                  <div key={list}>
                    <span className="text-xs font-medium">{t(label)}</span>
                    <Ticks
                      label={t(label)}
                      name={list}
                      options={marked.config.options ?? []}
                      ticked={marks[list]}
                      disabled={(id) => !marks[list].includes(id) && marks[list].length >= 20}
                      onToggle={(id, on) => tick(list, id, on)}
                    />
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** One press adds the column in which people mark what they liked, and chooses it with both of its choices. */
function NewOpinion({ database, needed, onMade, chosenIn }: {
  database: DatabaseData;
  needed: boolean;
  onMade: (column: DatabaseProperty) => void;
  chosenIn: () => HTMLElement | null | undefined;
}) {
  const { add, busy, error } = useNewChoiceColumn(database, onMade);
  const [added, setAdded] = useState("");
  const focusNext = useNextFocus();
  const name = nameToAdd("opinion", database.properties);
  const press = async () => {
    if (busy || !(await add(name, opinionConfig()))) return;
    setAdded(name);
    focusNext(chosenIn);
  };
  return (
    <div className="space-y-1" data-rows-found-opinion>
      {needed && (
        <button type="button" aria-disabled={busy || undefined} onClick={() => void press()} className={ADD_BUTTON} data-rows-found-new-opinion>
          <Plus size={16} aria-hidden className="shrink-0" />
          <span className="min-w-0 break-words">{t("routine.find.newOpinion", { name, good: t("routine.find.good"), bad: t("routine.find.disliked") })}</span>
        </button>
      )}
      <p role="status" className={`${HINT} empty:hidden`}>
        {added && t("routine.find.added", { list: added })}
      </p>
      <ErrorText error={error} />
    </div>
  );
}

/**
 * One press adds the columns the database lacks for such rows, one after the other, and a view that shows the best first, and turns the
 * rating on. Pressing again after something failed adds the rest. Only for somebody who may change the database's columns.
 */
function AddColumns<T extends RowsSettings>({ value, onChange, database }: { value: T; onChange: (next: T) => void; database: DatabaseData }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  // The settings may be changed while the columns are being added.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const status = useRef<HTMLParagraphElement>(null);
  const focusNext = useNextFocus();
  const { columns, view } = helpfulFor(database.properties, database.views, database.rows ?? [], value.rate);
  const names = [...columns.map(({ key }) => nameToAdd(key, database.properties)), ...(view ? [t("routine.find.view")] : [])];
  if (!mayAddColumns(database)) return null;

  async function add() {
    setBusy(true);
    setFailed(null);
    const said: string[] = [];
    const made: Partial<Record<HelpfulColumn, string>> = {};
    let marks: AiStepRate["marks"];
    const path = `/databases/${database.id}`;
    let doing = "";
    try {
      for (const { key, type, config } of columns) {
        doing = nameToAdd(key, database.properties);
        const { property } = await api<{ property: DatabaseProperty }>(`${path}/properties`, { method: "POST", body: { name: doing, type, config } });
        made[key] = property.id;
        if (key === "opinion") marks = opinionMarks([property]);
        said.push(doing);
      }
      if (view) {
        doing = t("routine.find.view");
        const { rate } = latest.current.value;
        const rating = made.rating ?? (database.properties.some((c) => c.id === rate?.propertyId) ? rate!.propertyId : ratingColumn(database.properties, database.rows ?? [])?.id);
        const date = made.date ?? database.properties.find((c) => c.type === "date")?.id;
        const sorts = [...(rating ? [{ propertyId: rating, direction: "desc" }] : []), ...(date ? [{ propertyId: date, direction: "asc" }] : [])];
        const { view: one } = await api<{ view: { id: string } }>(`${path}/views`, { method: "POST", body: { name: doing, type: "table" } });
        await api(`${path}/views/${one.id}`, { method: "PATCH", body: { config: { sorts } } }).catch(async (error: unknown) => {
          // One that sorts by nothing helps nobody, and would be there twice after another press.
          await api(`${path}/views/${one.id}`, { method: "DELETE" }).catch(() => {});
          throw error;
        });
        said.push(doing);
      }
    } catch (error) {
      setFailed(t("routine.find.addFailed", { name: doing, reason: error instanceof Error ? error.message : String(error) }));
    }
    // Read again before they are chosen: the lists know the new ones then.
    await qc.invalidateQueries({ queryKey: ["database", database.id] }).catch(() => {});
    const { value: now, onChange: change } = latest.current;
    const picked = pickedRate(database.properties, database.rows ?? [], now.each);
    const rate = {
      ...picked,
      ...now.rate,
      propertyId: now.rate?.propertyId || made.rating || picked.propertyId,
      reasonId: now.rate?.reasonId ?? made.why ?? picked.reasonId,
      overId: now.rate?.overId ?? made.date ?? picked.overId,
      marks: now.rate?.marks ?? marks ?? picked.marks,
    };
    // Of another database by now, or without a column for the number: left as it is.
    if (now.databaseId === database.id && rate.propertyId) change(withRate(now, rate));
    setAdded((before) => [...before, ...said]);
    setBusy(false);
    // The button is gone once all is there, and the focus with it, unless that is elsewhere by now.
    focusNext(() => (!document.activeElement || document.activeElement === document.body ? status.current : null));
  }

  return (
    <div className="space-y-1" data-rows-found-add>
      {names.length > 0 && (
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={() => !busy && void add()}
          className={ADD_BUTTON}
          data-rows-found-add-columns
        >
          <Plus size={16} aria-hidden className="shrink-0" />
          <span className="min-w-0 break-words">{t("routine.find.addColumns", { list: listText(names) })}</span>
        </button>
      )}
      <p ref={status} role="status" tabIndex={-1} className={`${HINT} ${FOCUS_RING} empty:hidden`}>
        {added.length ? t("routine.find.added", { list: listText(added) }) : ""}
      </p>
      <ErrorText error={failed} />
    </div>
  );
}

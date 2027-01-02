import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Undo2, X } from "lucide-react";
import {
  editedCell,
  isSingleOption,
  numberFormat,
  ROWS_AT_ONCE_MAX,
  rowsEditModes,
  sameCell,
  t,
  type CellValue,
  type DatabaseProperty,
  type DatabaseRow,
  type RowsEdited,
  type RowsEditMode,
  type SelectOption,
} from "@whispmind/shared";
import { NumberHint, typeDecimalMark } from "../components/numberField";
import { Button } from "../components/ui";
import { ApiError, useOnline } from "../lib/api";
import { askConfirm, showAlert } from "../lib/confirm";
import { focusIsLost } from "../lib/dialogFocus";
import { forInputMethod } from "../lib/focus";
import { menuField, pressedKey } from "../lib/mobile";
import { pluginCell } from "../plugins/PluginCell";
import { DateEditor, MenuList, PersonPicker, RelationPicker } from "./Cell";
import { parseNumberInput } from "./format";
import { focusCell } from "./gridNav";
import type { useDatabaseActions } from "./hooks";
import { PropertyIcon } from "./icons";
import { OptionPicker } from "./OptionPicker";
import { Popover } from "./Popover";

// "Edit" for the rows ticked in a table: one column of them gets a value, after a question, and can be given back what it held.

type CreateOption = (prop: DatabaseProperty) => (name: string) => Promise<SelectOption>;

/** The last change of several rows, while its line stands above the table. */
type Line = { prop: DatabaseProperty; done: RowsEdited } | { undone: number; stayed: number };

const isNumber = (prop: DatabaseProperty) => prop.type === "number" || prop.type === "currency" || prop.type === "percent";

/** Why several rows were not changed, in words for the person. */
function problem(err: unknown, prop: DatabaseProperty): string {
  // That of a relation may be about the other database: it is gone, or this person may not edit it.
  if (err instanceof ApiError && err.code === "not_found" && prop.type !== "relation") return t("selection.rowsGone");
  return err instanceof Error ? err.message : String(err);
}

/**
 * Editing the rows ticked in a table: the panel, and the line that says what was done, with the way back. The line is the table's
 * own and not the selection's, as the rows may leave the view with their new value.
 */
export function useRowsEdit({
  rows,
  columns,
  actions,
  selectedNow,
  onCreateOption,
}: {
  /** Those that are ticked. */
  rows: DatabaseRow[];
  columns: DatabaseProperty[];
  /** Absent where nothing can be changed. */
  actions: Pick<ReturnType<typeof useDatabaseActions>, "editRows"> | undefined;
  /** The ids ticked at the time of the call: fewer than `rows` once a question has been answered, perhaps. */
  selectedNow: () => ReadonlySet<string>;
  /** Absent: new options can't be added (a locked database). */
  onCreateOption?: CreateOption;
}): { edit: { open: (anchor: HTMLElement) => void; disabled: boolean } | undefined; panel: ReactNode; line: ReactNode } {
  const online = useOnline();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [line, setLine] = useState<Line | null>(null);
  /** How many rows are being changed. */
  const [working, setWorking] = useState(0);
  const lineBox = useRef<HTMLDivElement>(null);
  /** What the panel was opened from last, and the same while it is on the page. */
  const opener = useRef<HTMLElement | null>(null);
  const openedAt = () => (opener.current?.isConnected ? opener.current : null);
  useEffect(() => {
    // The line has just come, or says something else: with the keyboard one goes on from Undo, and once that is pressed and
    // gone, from where the panel was opened. Not from where the person has gone meanwhile, and not after the mouse or a
    // finger, as in Popover.
    if (!line || !pressedKey() || !(focusIsLost() || document.activeElement === opener.current)) return;
    const to = lineBox.current?.querySelector<HTMLElement>("[data-rows-undo]") ?? openedAt() ?? lineBox.current?.querySelector("button");
    if (to) focusCell(to);
  }, [line]);
  if (!actions) return { edit: undefined, panel: null, line: null };

  async function run(count: number, prop: DatabaseProperty, work: () => Promise<Line>) {
    setWorking(count);
    try {
      setLine(await work());
    } catch (err) {
      // The line of the change before stays: it can still be undone.
      void showAlert(problem(err, prop));
    } finally {
      setWorking(0);
    }
  }
  const change = (prop: DatabaseProperty, value: CellValue, mode: RowsEditMode) => {
    const now = selectedNow();
    const ids = rows.map((row) => row.id).filter((id) => now.has(id));
    setAnchor(null);
    if (ids.length) void run(ids.length, prop, async () => ({ prop, done: await actions.editRows.mutateAsync({ ids, propertyId: prop.id, value, mode }) }));
  };
  const undo = (prop: DatabaseProperty, done: RowsEdited) =>
    void run(done.changed, prop, async () => {
      const { changed, stayed } = await actions.editRows.mutateAsync({ propertyId: prop.id, type: prop.type, back: done.cells });
      return { undone: changed, stayed };
    });

  const says = working
    ? t("selection.working", { count: working })
    : !line
      ? null
      : "done" in line
        ? t("selection.changed", { column: line.prop.name, count: line.done.changed })
        : [t("selection.undone", { count: line.undone }), line.stayed ? t("selection.stayed", { count: line.stayed }) : ""].join(" ").trim();
  return {
    // While rows are being changed, the button stays as it is, with the focus, and does nothing.
    edit: {
      open: (at) => {
        if (working) return;
        opener.current = at;
        setAnchor(at);
      },
      disabled: !online,
    },
    panel: anchor && rows.length > 0 && (
      <EditPanel anchor={anchor} rows={rows} columns={columns} onCreateOption={onCreateOption} onApply={change} onClose={() => setAnchor(null)} />
    ),
    line: says && (
      <div ref={lineBox} data-rows-edited data-print-hide className="flex w-fit max-w-full items-center gap-1 rounded-lg border border-neutral-200 bg-white py-0.5 pe-0.5 ps-3 text-sm shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
        <span role="status" className="min-w-0 py-1 [overflow-wrap:anywhere]">
          {says}
        </span>
        {!working && line && "done" in line && line.done.changed > 0 && (
          <button
            type="button"
            onClick={() => undo(line.prop, line.done)}
            // Still held down since it answered the question: only a press of its own takes the change back.
            onKeyDown={(e) => e.key === "Enter" && e.repeat && e.preventDefault()}
            disabled={!online}
            title={online ? undefined : t("offline.unavailable")}
            data-rows-undo
            className="flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-blue-600 enabled:hover:bg-neutral-100 disabled:opacity-40 max-md:min-h-10 dark:text-blue-400 dark:enabled:hover:bg-neutral-800"
          >
            <Undo2 size={14} /> {t("selection.undo")}
          </button>
        )}
        {!working && (
          <button
            type="button"
            onClick={() => {
              const back = pressedKey() && openedAt();
              if (back) focusCell(back);
              setLine(null);
            }}
            aria-label={t("common.close")}
            title={t("common.close")}
            className="flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 max-md:min-h-10 max-md:min-w-10 dark:hover:bg-neutral-800"
          >
            <X size={14} />
          </button>
        )}
      </div>
    ),
  };
}

/** Which column, then what goes into it. */
function EditPanel({
  anchor,
  rows,
  columns,
  onCreateOption,
  onApply,
  onClose,
}: {
  anchor: HTMLElement;
  rows: DatabaseRow[];
  columns: DatabaseProperty[];
  onCreateOption?: CreateOption;
  onApply: (prop: DatabaseProperty, value: CellValue, mode: RowsEditMode) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const offered = columns.filter((p) => rowsEditModes(p).length > 0);
  const prop = offered.find((p) => p.id === picked);
  const tooMany = rows.length > ROWS_AT_ONCE_MAX;
  const note = tooMany ? t("selection.tooMany", { max: numberFormat().format(ROWS_AT_ONCE_MAX) }) : offered.length ? null : t("selection.noColumn");
  return (
    <Popover anchor={anchor} onClose={onClose} width={prop?.type === "date" ? 340 : 280}>
      <div data-rows-edit>
        {note ? (
          <p className="px-2 py-1.5 text-neutral-500">{note}</p>
        ) : prop ? (
          <ValueForm key={prop.id} prop={prop} rows={rows} onCreateOption={onCreateOption?.(prop)} onApply={onApply} onBack={() => setPicked(null)} />
        ) : (
          <>
            <p className="px-2 py-1 text-xs text-neutral-500">{t("selection.pickColumn")}</p>
            <MenuList label={t("selection.pickColumn")} className="max-h-72 overflow-y-auto">
              {offered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-rows-edit-column={p.id}
                  onClick={() => setPicked(p.id)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-inset touch:min-h-11 dark:hover:bg-neutral-800"
                >
                  <PropertyIcon type={p.type} currency={p.config.currency} size={14} />
                  <span className="truncate" title={p.name}>
                    {p.name}
                  </span>
                </button>
              ))}
            </MenuList>
          </>
        )}
      </div>
    </Popover>
  );
}

const MODES: { mode: RowsEditMode; label: "common.add" | "common.remove" | "selection.replace" }[] = [
  { mode: "add", label: "common.add" },
  { mode: "remove", label: "common.remove" },
  { mode: "set", label: "selection.replace" },
];

/** The value for the column in every ticked row, and the question before it goes there. */
function ValueForm({
  prop,
  rows,
  onCreateOption,
  onApply,
  onBack,
}: {
  prop: DatabaseProperty;
  rows: DatabaseRow[];
  onCreateOption?: (name: string) => Promise<SelectOption>;
  onApply: (prop: DatabaseProperty, value: CellValue, mode: RowsEditMode) => void;
  onBack: () => void;
}) {
  const modes = rowsEditModes(prop);
  // To begin with the way that takes nothing away, where there is one.
  const [mode, setMode] = useState<RowsEditMode>(modes.includes("add") ? "add" : "set");
  /** Null: none is given yet. NaN: a text that is no number. */
  const [value, setValue] = useState<CellValue>(null);
  const button = useRef<HTMLButtonElement>(null);
  const given = value !== null && !Number.isNaN(value);
  /** How many of the rows would hold something else. */
  const changing = (to: CellValue, how: RowsEditMode) => rows.filter(({ values }) => !sameCell(values[prop.id], editedCell(values[prop.id] ?? null, to, how))).length;
  const count = given ? changing(value, mode) : rows.length;
  const filled = changing(null, "set");

  async function ask(to: CellValue, how: RowsEditMode, count: number) {
    const rest = rows.length - count;
    const question = [
      t(to === null ? "selection.askClear" : "selection.askChange", { column: prop.name, count }),
      ...(rest ? [t("selection.askRest", { count: rest })] : []),
      t("selection.askUndo"),
    ].join("\n");
    const confirmLabel = to === null ? t("selection.clear") : t("selection.apply", { count });
    if (await askConfirm(question, { confirmLabel, danger: to === null })) onApply(prop, to, how);
  }
  const apply = () => {
    if (given && count) void ask(value, mode, count);
  };

  return (
    <div className="space-y-2 p-1">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("common.back")}
          title={t("common.back")}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-neutral-500 hover:bg-neutral-100 touch:h-11 touch:w-11 dark:hover:bg-neutral-800"
        >
          <ChevronLeft size={16} />
        </button>
        <PropertyIcon type={prop.type} currency={prop.config.currency} size={14} />
        <span className="truncate font-medium" title={prop.name}>
          {prop.name}
        </span>
      </div>
      {modes.length > 1 && (
        <div role="radiogroup" aria-label={t("selection.mode")} className="flex rounded-md bg-neutral-100 p-0.5 text-xs dark:bg-neutral-800">
          {MODES.map((one) => (
            <button
              key={one.mode}
              type="button"
              role="radio"
              aria-checked={mode === one.mode}
              data-rows-edit-mode={one.mode}
              onClick={() => setMode(one.mode)}
              className={`flex-1 rounded px-1.5 py-1 touch:min-h-11 ${mode === one.mode ? "bg-white shadow-sm dark:bg-neutral-700" : "text-neutral-500"}`}
            >
              {t(one.label)}
            </button>
          ))}
        </div>
      )}
      <ValueInput prop={prop} value={value} onChange={setValue} onCreateOption={mode === "remove" ? undefined : onCreateOption} onEnter={apply} onPicked={() => button.current?.focus()} />
      {given && !count && (
        <p role="status" className="px-1 text-xs text-neutral-500">
          {t("selection.nothing")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-neutral-200 pt-2 dark:border-neutral-800">
        {prop.type !== "checkbox" && (
          <Button type="button" variant="ghost" className="touch:min-h-11" disabled={!filled} onClick={() => void ask(null, "set", filled)} data-rows-clear>
            {t("selection.clear")}
          </Button>
        )}
        <Button ref={button} type="button" className="touch:min-h-11" disabled={!given || !count} onClick={apply} data-rows-apply>
          {t("selection.apply", { count })}
        </Button>
      </div>
    </div>
  );
}

/** Where the value is given: as in a cell of the column, but for no row in particular. */
function ValueInput({
  prop,
  value,
  onChange,
  onCreateOption,
  onEnter,
  onPicked,
}: {
  prop: DatabaseProperty;
  value: CellValue;
  onChange: (value: CellValue) => void;
  onCreateOption?: (name: string) => Promise<SelectOption>;
  /** Enter in a text field. */
  onEnter: () => void;
  /** A single option was picked with a key. */
  onPicked: () => void;
}) {
  const list = (Array.isArray(value) ? value : []) as string[];
  const orNull = (ids: string[]) => onChange(ids.length ? ids : null);
  switch (prop.type) {
    case "checkbox":
      return (
        <div role="radiogroup" aria-label={prop.name}>
          {[true, false].map((ticked) => (
            <label key={String(ticked)} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 touch:min-h-11 dark:hover:bg-neutral-800">
              <input type="radio" name={prop.id} checked={value === ticked} onChange={() => onChange(ticked)} className="accent-blue-600" />
              {t(ticked ? "cell.checked" : "cell.unchecked")}
            </label>
          ))}
        </div>
      );
    case "select":
    case "status":
    case "multi_select": {
      const single = isSingleOption(prop.type);
      return (
        <OptionPicker
          prop={prop}
          multi={!single}
          selected={single ? (typeof value === "string" ? [value] : []) : list}
          onChange={(ids) => (single ? onChange(ids[0] ?? null) : orNull(ids))}
          onCreate={onCreateOption}
          onDone={onPicked}
        />
      );
    }
    case "relation":
      return (
        <RelationPicker
          prop={prop}
          value={list}
          // A row has one parent: picking another takes the place of the first.
          onChange={(ids) => orNull(((ids ?? []) as string[]).slice(prop.config.role === "parent" ? -1 : 0))}
        />
      );
    case "person":
      return <PersonPicker label={prop.name} selected={list} onChange={orNull} />;
    case "date":
      return <DateEditor prop={prop} value={value} onChange={onChange} canClear={false} />;
    case "plugin": {
      const drawn = pluginCell(prop, { value, editable: true, variant: "panel", onChange });
      return drawn ? <div className="px-1">{drawn}</div> : <TextInput prop={prop} onChange={onChange} onEnter={onEnter} />;
    }
    default:
      return <TextInput prop={prop} onChange={onChange} onEnter={onEnter} />;
  }
}

/** A text or a number, in a field of its own. */
function TextInput({ prop, onChange, onEnter }: { prop: DatabaseProperty; onChange: (value: CellValue) => void; onEnter: () => void }) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const hint = useId();
  const number = isNumber(prop);
  const bad = number && Number.isNaN(parseNumberInput(text));
  useLayoutEffect(() => menuField(field.current), []);
  return (
    <div className="px-1">
      <input
        ref={field}
        type={prop.type === "email" ? "email" : prop.type === "phone" ? "tel" : "text"}
        inputMode={number ? "decimal" : prop.type === "url" ? "url" : undefined}
        aria-label={prop.name}
        aria-invalid={bad || undefined}
        aria-describedby={number ? hint : undefined}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          onChange(number ? parseNumberInput(e.target.value) : e.target.value.trim() || null);
        }}
        onKeyDown={(e) => {
          if (forInputMethod(e.nativeEvent)) return;
          if (number) typeDecimalMark(e);
          if (e.key !== "Enter") return;
          e.preventDefault();
          // Still held down since it picked the column: only a press of its own counts.
          if (!e.repeat) onEnter();
        }}
        className={`w-full rounded border bg-transparent px-2 py-1.5 outline-none ${bad ? "border-red-500" : "border-neutral-300 focus:border-blue-500 dark:border-neutral-700"}`}
      />
      {number && <NumberHint id={hint} text={text} />}
      {bad && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{t("cell.invalidNumber")}</p>}
    </div>
  );
}

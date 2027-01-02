import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, FileText, FileX, Paperclip, Upload, X } from "lucide-react";
import {
  COMPUTED_TYPES,
  foldText,
  listText,
  type CellValue,
  type DatabaseProperty,
  type DateValue,
  type FileValue,
  type FormulaResult,
  type PropertyType,
  type RelatedRow,
  type RollupValue,
  type SelectOption,
} from "@whispmind/shared";
import { useUserDirectory } from "../lib/queries";
import { deleteFile } from "../lib/deleteFile";
import { filesInCell, sendFiles } from "../lib/sendFiles";
import { useSession } from "../lib/session";
import { pickFiles } from "../editor/upload";
import { fileSources } from "../plugins/registry";
import { formatCalc, formatDate, formatDateString, formatNumber, numberFormatOf, numberInputText, parseNumberInput } from "./format";
import { useDatabase } from "./hooks";
import { pageTitle } from "../lib/tree";
import { MENU_LIST, OptionChip, OptionPicker } from "./OptionPicker";
import { Popover, usePopoverSide } from "./Popover";
import { ButtonAction } from "../buttons/ButtonAction";
import { readButtonConfig } from "../buttons/buttonConfig";
import { NumberHint, typeDecimalMark } from "../components/numberField";
import { pluginCell } from "../plugins/PluginCell";
import { linkHref, phoneHref, t, uniqueIdText } from "@whispmind/shared";
import { pageIcon } from "../lib/icons";
import { showAlert } from "../lib/confirm";
import { focusIsLost } from "../lib/dialogFocus";
import { forInputMethod } from "../lib/focus";
import { isHotkey } from "../lib/hotkeys";
import { menuField, pressedKey } from "../lib/mobile";
import { keptFor } from "../lib/offline";
import { onPageLeft } from "../lib/pageLeft";
import { caretToEnd, focusCell, GridNavContext, isGridKey, typedOnCell } from "./gridNav";
import { dirFor, textDirection } from "../lib/direction";

export interface CellProps {
  prop: DatabaseProperty;
  value: CellValue;
  rowId: string;
  /** The row's database, for button columns. */
  databaseId?: string;
  people: Record<string, string>;
  editable: boolean;
  onChange: (value: CellValue) => void;
  /** Absent: new options can't be added (a locked database). */
  onCreateOption?: (name: string) => Promise<SelectOption>;
  /** Present: the options can be put in order by dragging them in the cell's menu. */
  onReorderOptions?: (ids: string[]) => void;
  /** "table": compact, one line. "panel": property list of an opened row. */
  variant?: "table" | "panel";
  /** Address of an attached file (differs on public pages). */
  fileUrl?: (id: string) => string;
  /** Titles of the rows that relation cells point to. */
  related?: Record<string, RelatedRow>;
  /** Property computed by a rollup column. */
  rollupTarget?: DatabaseProperty | null;
  /** Address of a related row's page (differs on public pages). */
  rowHref?: (id: string) => string;
  /** A long value goes on over several lines, where it is cut at the end of the first one otherwise (a table's column that wraps). */
  wrap?: boolean;
}

/** What an editor needs that belongs to no row: also used where a value is given to several (see selection.tsx). */
type ValueProps = Pick<CellProps, "prop" | "value" | "onChange">;

/**
 * A one-line value that must stay inside its cell: an inline-block (an inline `<a>` ignores
 * `overflow`, so a long link spilled over the next columns), at most as wide as the cell,
 * cut with an ellipsis. Only the text is clickable, not the empty space after it.
 */
const CLIP = "inline-block max-w-full truncate align-top";
/** The same value over as many lines as it needs, with its own line breaks; a word longer than a line is broken too. */
const LINES = "whitespace-pre-wrap [overflow-wrap:anywhere]";
const LINK = "text-blue-600 underline dark:text-blue-400";
const EMPTY = <span className="text-neutral-300 dark:text-neutral-600">{t("cell.empty")}</span>;
/** Types whose menu has a search field, kept against the cell when the menu opens above it. */
const SEARCHED: PropertyType[] = ["select", "multi_select", "status", "relation"];
/** Types edited in the cell itself, in a text field. */
const INLINE_TYPES: PropertyType[] = ["title", "text", "number", "currency", "percent", "url", "email", "phone", "plugin"];
/** Types edited in the option menu, whose search a typed character starts. */
const PICKER_TYPES: PropertyType[] = ["select", "multi_select", "status"];
/** The ring of the cell that has the focus: inside it, as the next cells would cover a ring around it. */
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400";
/** What the keyboard can be put on in a cell that a plugin draws. */
const CONTROLS = "input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href], [tabindex='0'], [contenteditable='true']";

/**
 * The control of a plugin's cell that Enter goes to: the first that Tab would stop at (in a group with one item in the
 * tab order, that item), else the first all the same, for a component whose controls are reached by script only. Never
 * a hidden one: the focus would not go there, and Enter would seem dead.
 */
const controlIn = (cell: HTMLElement) => {
  const usable = [...cell.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) => {
    const hider = el.closest("[hidden], [aria-hidden='true']");
    const hidden = (el.tagName === "INPUT" && el.getAttribute("type") === "hidden") || (hider && cell.contains(hider));
    return !hidden && !el.hasAttribute("disabled");
  });
  // Read from the attribute: the tabIndex of a field made with contenteditable alone is -1, though Tab stops there.
  return usable.find((el) => !(Number(el.getAttribute("tabindex")) < 0)) ?? usable[0];
};

/**
 * Whether the focus is still in the menu that closes, on its cell (after a click there), or nowhere: the cell then takes
 * it back. Else something clicked has it.
 */
const focusLeftWithPopup = (cell: HTMLElement | null) => {
  const el = document.activeElement;
  return !el || el === document.body || el === cell || !!el.closest(".nt-pop");
};

/** In a table, Enter or Space on a cell that is only a control (a checkbox, a button) presses it: once, however long it is held. */
const pressesControl = (e: React.KeyboardEvent) => !e.repeat && (e.key === "Enter" || e.key === " ") && !forInputMethod(e.nativeEvent);

/** What the arrow keys stop at in a menu without a search field. */
const MENU_STOPS = "button:not(:disabled), a[href]";

/**
 * A key pressed in a menu without a search field, on `at`. As in the option menu, the arrow keys go round through what
 * can be picked, and Enter still held down since it opened the menu picks nothing. The rest is the browser's: Enter and
 * Space press the button that has the focus, and Tab goes from one to the next.
 */
function menuKey(list: HTMLElement, at: HTMLElement, e: React.KeyboardEvent) {
  if (forInputMethod(e.nativeEvent)) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const stops = [...list.querySelectorAll<HTMLElement>(MENU_STOPS)];
    const i = stops.indexOf(at);
    const to = stops[e.key === "ArrowDown" ? (i + 1) % stops.length : (i > 0 ? i : stops.length) - 1];
    if (!to) return;
    focusCell(to);
    to.scrollIntoView?.({ block: "nearest" });
  } else if (e.key === "Enter" && e.repeat) {
    e.preventDefault();
  } else if (e.key === " " && at.tagName !== "BUTTON") {
    // It would scroll. On a link it does what Enter does.
    e.preventDefault();
    if (at !== list && !e.repeat) at.click();
  }
}

/** Displays a cell and edits it in place, with an editor suited to the column type. */
export function Cell(props: CellProps) {
  const { prop, value, editable } = props;
  const [editing, setEditing] = useState(false);
  // The character typed on the cell that opened its editor, which starts with it; none after Enter or a click.
  const [seed, setSeed] = useState<string | undefined>();
  const ref = useRef<HTMLDivElement>(null);
  const canEdit = editable && !COMPUTED_TYPES.includes(prop.type);
  const panel = props.variant === "panel";
  // In a table the arrow keys go through every cell, also those that can't be edited. Its column's header names it there,
  // so that a screen reader says what is in it.
  const grid = useContext(GridNavContext);
  const gridAttrs = grid ? { role: "gridcell", "data-nav-cell": "", "aria-readonly": canEdit || prop.type === "button" ? undefined : true } : {};
  const enteredPlugin = useRef(false);
  // A plugin column whose plugin is off is edited as a plain text.
  const inline = INLINE_TYPES.includes(prop.type);
  const menuOpen = editing && !inline;

  const edit = (text?: string) => {
    setSeed(text);
    setEditing(true);
  };
  /** Closes the editor. With `refocus` the cell takes the focus, for the arrow keys to go on from it. */
  const stop = (refocus: boolean) => {
    setEditing(false);
    if (refocus && ref.current) focusCell(ref.current, pressedKey());
  };
  /**
   * The focus is on `next` now, or nowhere on the page: another window has it, or a click on what takes none. Tab may have
   * led out of the cell and its menu, to another cell or to a button on the way there: the menu of that cell would open
   * over this one, which closes. What lies over the table is the menu itself, or a dialog: one opened from it, or a
   * question or message of the app (an alertdialog), after which the menu goes on.
   */
  const focusAt = (next: Element | null) => {
    if (!menuOpen || !next || ref.current?.contains(next)) return;
    const over = next.closest(".nt-pop, [role='dialog'], [role='alertdialog']");
    if (!over || over.contains(ref.current)) stop(false);
  };
  const arrived = useRef(focusAt);
  arrived.current = focusAt;
  // The menu is the last thing on the page: Tab after its last button leads out of the page, and the menu stays, as
  // Shift+Tab leads back into it. When the focus then comes in at the top, it leaves nothing that would hear of it.
  useEffect(() => {
    if (!menuOpen) return;
    const comesIn = (e: FocusEvent) => !e.relatedTarget && arrived.current(e.target as Element);
    document.addEventListener("focusin", comesIn);
    return () => document.removeEventListener("focusin", comesIn);
  }, [menuOpen]);
  /** A key pressed while the menu is open but nothing in it has the focus: the menu's, not the table's. */
  const keyForMenu = (e: React.KeyboardEvent) => {
    const typed = typedOnCell(e);
    if (forInputMethod(e.nativeEvent) || !(typed || isGridKey(e) || ["Enter", "F2", " "].includes(e.key))) return;
    // The menu's panel is the last one of the page.
    const into = [...document.querySelectorAll<HTMLElement>(".nt-pop")].at(-1)?.querySelector<HTMLElement>("input, [data-menu-list]");
    const field = into?.tagName === "INPUT";
    if (into) focusCell(into);
    if (into && !field) menuKey(into, into, e);
    // A character goes into the field by itself, as that has the focus by now.
    if (!field || !typed) e.preventDefault();
  };

  if (prop.type === "checkbox") {
    const cell = grid && {
      ...gridAttrs,
      tabIndex: -1,
      "aria-label": t(value === true ? "cell.checked" : "cell.unchecked"),
      onKeyDown: (e: React.KeyboardEvent) => {
        // On the box itself, where Tab and a click lead, the browser ticks it with Space, but not with Enter.
        if (!pressesControl(e) || (e.target !== e.currentTarget && e.key === " ")) return;
        e.preventDefault();
        if (canEdit) props.onChange(value !== true);
      },
    };
    return (
      // In a table on the first line of the row, as the values beside it: 9 px above the box, where a row of one line has it in its middle.
      <div {...cell} data-checkbox-cell className={`flex h-full ${panel ? "items-center" : "items-start px-2 pt-[9px]"} ${grid ? FOCUS : ""}`}>
        <input
          type="checkbox"
          aria-label={prop.name}
          className="h-4 w-4 accent-blue-600"
          checked={value === true}
          disabled={!canEdit}
          onChange={(e) => props.onChange(e.target.checked)}
        />
      </div>
    );
  }

  if (prop.type === "button") {
    const { config, reading } = readButtonConfig(prop.config.button);
    const cell = grid && {
      ...gridAttrs,
      tabIndex: -1,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.target !== e.currentTarget || !pressesControl(e)) return;
        e.preventDefault();
        e.currentTarget.querySelector<HTMLButtonElement>("[data-button-run]")?.click();
      },
    };
    return (
      <div {...cell} className={`flex h-full items-center ${panel ? "flex-wrap gap-x-2 py-1" : "px-2"} ${grid ? FOCUS : ""}`} data-button-cell>
        <ButtonAction
          compact={!panel}
          label={prop.name}
          config={config}
          unreadable={reading === "unreadable"}
          source={props.databaseId && !props.fileUrl ? { kind: "column", databaseId: props.databaseId, propertyId: prop.id, rowId: props.rowId } : null}
        />
      </div>
    );
  }

  if (prop.type === "plugin") {
    const drawn = pluginCell(prop, { value, editable: canEdit, variant: props.variant ?? "table", onChange: props.onChange });
    if (drawn && !grid) return drawn;
    if (drawn)
      return (
        <div
          {...gridAttrs}
          tabIndex={-1}
          className={`h-full ${FOCUS}`}
          // The plugin draws its own controls: Enter goes into them, and Escape comes back to the cell.
          onKeyDown={(e) => {
            if (e.target === e.currentTarget) {
              if (e.repeat || (e.key !== "Enter" && e.key !== "F2")) return;
              e.preventDefault();
              controlIn(e.currentTarget)?.focus();
              enteredPlugin.current = true;
            } else if (enteredPlugin.current && e.repeat) {
              // Still held down since then: no press of the control it went to.
              e.preventDefault();
            } else {
              enteredPlugin.current = false;
              // Not a key of a dialog that the plugin opened, which React passes up to here, nor one it has dealt with.
              if (e.key !== "Escape" || e.defaultPrevented || forInputMethod(e.nativeEvent) || !e.currentTarget.contains(e.target as Node)) return;
              e.preventDefault();
              focusCell(e.currentTarget);
            }
          }}
        >
          {drawn}
        </div>
      );
  }

  return (
    <div
      ref={ref}
      role="gridcell"
      tabIndex={canEdit ? 0 : -1}
      aria-label={grid ? undefined : prop.name}
      {...gridAttrs}
      onClick={() => canEdit && edit()}
      onBlur={(e) => focusAt(e.relatedTarget)}
      onKeyDown={(e) => {
        if (!canEdit || e.defaultPrevented) return;
        // After one more click on the cell, or one on the edge of the menu, the cell or the menu's panel has the focus.
        if (menuOpen && (e.target === e.currentTarget || (e.target as HTMLElement).matches(".nt-pop"))) return keyForMenu(e);
        // Keys pressed in the cell's field, in its menu (React passes them up to here) or on a link in it are theirs.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === "F2") {
          e.preventDefault();
          // A field left with a text that is no number is still open: back into it.
          if (editing) e.currentTarget.querySelector("input")?.focus();
          else if (!e.repeat) edit();
        } else if (grid && !editing && (inline || PICKER_TYPES.includes(prop.type)) && typedOnCell(e)) {
          // As in a spreadsheet: what is typed replaces the value, or searches the options.
          e.preventDefault();
          edit(e.key);
        }
      }}
      className={`relative min-h-[34px] ${panel ? "rounded px-2 py-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800" : "h-full px-2 py-1.5"} ${canEdit ? "cursor-text" : ""} ${FOCUS}`}
    >
      {editing && inline ? <InlineEditor {...props} seed={seed} onDone={stop} /> : <Display {...props} />}
      {menuOpen && (
        <Popover
          anchor={ref.current}
          onClose={() => stop(focusLeftWithPopup(ref.current))}
          width={prop.type === "date" ? 340 : prop.type === "file" ? 300 : 260}
          hug={SEARCHED.includes(prop.type)}
          sheet={prop.name}
        >
          <PopupEditor {...props} seed={seed} onDone={() => stop(focusLeftWithPopup(ref.current))} />
        </Popover>
      )}
    </div>
  );
}

/** A percentage as a bar (0 to 100 %, beyond is shown full), with its value after it. */
function ProgressBar({ value, label }: { value: number; label: string }) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <div className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
        <div className={`h-full rounded-full ${width >= 100 ? "bg-green-500" : "bg-blue-500"}`} style={{ width: `${width}%` }} />
      </div>
      <span className="shrink-0 text-xs tabular-nums text-neutral-500">{label}</span>
    </div>
  );
}

/** A number: its sign stands before it in every language, and numbers line up by their last digit. */
const numberLine = (text: string, variant: CellProps["variant"]) => (
  <div className={`tabular-nums ${variant === "panel" ? "" : "text-right"}`}>
    <span dir="ltr">{text}</span>
  </div>
);

function Display(props: CellProps) {
  const { prop, value, people, variant, fileUrl = (id) => `/api/attachments/${id}`, related = {}, rowHref = (id) => `/page/${id}` } = props;
  const wrap = variant === "panel" || props.wrap ? "flex flex-wrap gap-1" : "flex gap-1 overflow-hidden whitespace-nowrap";
  const clip = props.wrap ? `inline-block max-w-full align-top ${LINES}` : CLIP;
  const line = props.wrap ? `block ${LINES}` : "block truncate";
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) return variant === "panel" ? EMPTY : null;
  switch (prop.type) {
    case "title":
      return <span dir={dirFor(String(value))} className="font-medium [overflow-wrap:anywhere]">{String(value)}</span>;
    case "checkbox":
      return <span>{value ? "☑" : "☐"}</span>;
    case "percent":
      if (prop.config.showAs === "bar") return <ProgressBar value={value as number} label={formatNumber(value as number, prop)} />;
      return numberLine(formatNumber(value as number, prop), variant);
    case "number":
    case "currency":
      return numberLine(formatNumber(value as number, prop), variant);
    case "unique_id":
      return <span className="tabular-nums text-neutral-500">{uniqueIdText(prop, value)}</span>;
    case "phone": {
      const href = phoneHref(String(value));
      return href ? (
        <a dir="ltr" href={href} title={String(value)} onClick={(e) => e.stopPropagation()} className={`${clip} ${LINK}`}>
          {String(value)}
        </a>
      ) : (
        <span title={String(value)} className={clip}>
          {String(value)}
        </span>
      );
    }
    case "date":
      return <span>{formatDate(value as DateValue)}</span>;
    case "created_time":
    case "last_edited_time":
      return <span className="text-neutral-500">{formatDateString(value as string)}</span>;
    case "url": {
      const href = linkHref(String(value));
      if (!href)
        return (
          <span title={String(value)} className={clip}>
            {String(value)}
          </span>
        );
      return (
        <a dir="ltr" href={href} title={String(value)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={`${clip} ${LINK}`}>
          {String(value)}
        </a>
      );
    }
    case "email":
      return (
        <a dir="ltr" href={`mailto:${value}`} title={String(value)} onClick={(e) => e.stopPropagation()} className={`${clip} ${LINK}`}>
          {String(value)}
        </a>
      );
    case "select":
    case "status": {
      const o = prop.config.options?.find((x) => x.id === value);
      return o ? <OptionChip option={o} status={prop.type === "status"} /> : null;
    }
    case "multi_select":
      return (
        <div className={wrap}>
          {(value as string[]).map((id) => {
            const o = prop.config.options?.find((x) => x.id === id);
            return o ? <OptionChip key={id} option={o} wrap={props.wrap} /> : null;
          })}
        </div>
      );
    case "person":
    case "created_by":
    case "last_edited_by":
      return (
        <div className={wrap}>
          <PersonChips ids={value as string[]} people={people} />
        </div>
      );
    case "relation":
      return (
        <div className={wrap}>
          {(value as string[]).map((id) => (
            <Link
              key={id}
              to={rowHref(id)}
              onClick={(e) => e.stopPropagation()}
              // What cuts the title also lets the chips of several rows share the line, where each would take its full width.
              className={`flex max-w-full items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-xs underline-offset-2 hover:underline dark:bg-neutral-800 ${props.wrap ? "" : "truncate"}`}
            >
              {pageIcon(related[id]?.icon) ?? <FileText size={11} className="shrink-0" />}{" "}
              <span dir={dirFor(pageTitle(related[id]?.title ?? ""))} className={props.wrap ? `min-w-0 ${LINES}` : "truncate"}>{pageTitle(related[id]?.title ?? "")}</span>
            </Link>
          ))}
        </div>
      );
    case "formula": {
      const f = value as FormulaResult;
      switch (f.kind) {
        case "number":
          return numberLine(formatNumber(f.value, numberFormatOf(prop)), variant);
        case "boolean":
          return <span>{f.value ? "☑" : "☐"}</span>;
        case "date":
          return <span>{formatDateString(f.value)}</span>;
        case "list":
          return <span dir={textDirection(f.value.join(", ")) ?? undefined} className={line}>{listText(f.value)}</span>;
        case "error":
          return (
            <span title={f.value} className={`${line} text-red-600 dark:text-red-400`}>
              ⚠ {f.value}
            </span>
          );
        default:
          return <span dir={dirFor(f.value)} className={variant === "panel" ? "whitespace-pre-wrap" : line}>{f.value}</span>;
      }
    }
    case "rollup": {
      const r = value as RollupValue;
      const target = props.rollupTarget;
      if (r.kind === "list") {
        if (!target) return null;
        return (
          <div className={wrap}>
            {r.values.map((v, i) => (
              <span key={i} className={`max-w-full ${props.wrap ? LINES : "truncate"}`}>
                <Display {...props} prop={target} value={v} variant="panel" />
              </span>
            ))}
          </div>
        );
      }
      const numeric = r.kind === "number" || r.kind === "count" || r.kind === "percent" || r.kind === "days";
      return numeric ? numberLine(formatCalc(r, target), variant) : <div className="tabular-nums">{formatCalc(r, target)}</div>;
    }
    case "file":
      return (
        <div className={wrap}>
          {(value as FileValue[]).map((f) => (
            <a
              key={f.id}
              href={fileUrl(f.id)}
              target="_blank"
              rel="noopener"
              onClick={(e) => e.stopPropagation()}
              className={`flex max-w-full items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-xs hover:underline dark:bg-neutral-800 ${props.wrap ? LINES : "truncate"}`}
            >
              <Paperclip size={11} className="shrink-0" /> <span dir={dirFor(f.name)} className={props.wrap ? "" : "truncate"}>{f.name}</span>
            </a>
          ))}
        </div>
      );
    default:
      return (
        <span dir={dirFor(String(value))} title={props.wrap ? undefined : String(value)} className={line}>
          {String(value)}
        </span>
      );
  }
}

/**
 * Edits a cell in a text field over it. Enter saves and Escape gives the old value back, and both return the focus to the
 * cell; leaving the field saves too. `seed`: the character typed on the cell, which replaces its value.
 */
function InlineEditor({ prop, value, onChange, onDone, seed }: CellProps & { onDone: (refocus: boolean) => void; seed?: string }) {
  const isNumber = prop.type === "number" || prop.type === "currency" || prop.type === "percent";
  // What the field opened with, and is compared with when it is left: by then the value can be somebody else's newer one.
  const [opened] = useState(() => (value === null || value === undefined ? "" : isNumber ? numberInputText(value as number) : String(value)));
  const [text, setText] = useState(seed ?? opened);
  const [invalid, setInvalid] = useState(false);
  const hint = useId();
  const input = useRef<HTMLInputElement>(null);
  // Before the next key, which goes into the field too when typed quickly.
  useLayoutEffect(() => {
    if (!input.current) return;
    input.current.focus();
    caretToEnd(input.current);
  }, []);

  // Saved or given up: the field then loses the focus to the cell, which must not save once more.
  const finished = useRef(false);
  const finish = (refocus: boolean) => {
    finished.current = true;
    onDone(refocus);
  };
  /** Sends the text if it is another than the field opened with. False when it is no number and can't be sent. */
  const save = () => {
    if (text === opened) return true;
    if (isNumber) {
      const n = parseNumberInput(text);
      if (Number.isNaN(n)) return false;
      onChange(n);
    } else {
      onChange(prop.type === "title" ? text : text.trim() || null);
    }
    return true;
  };
  const commit = (refocus: boolean) => {
    if (finished.current) return;
    if (!save()) return setInvalid(true);
    finish(refocus);
  };
  const lastSave = useRef(save);
  lastSave.current = save;
  // Somebody else's change can take the row out of the view, or into another group, while a text is being typed. The
  // field then goes without losing the focus first, and what was typed is saved here. (While the app is developed, React
  // undoes every effect once although the field stays on the page: nothing is saved then.)
  useEffect(() => {
    const field = input.current;
    return () => {
      if (finished.current || field?.isConnected) return;
      finished.current = true;
      lastSave.current();
    };
  }, []);
  // A page that is closed or loaded anew takes the field with it without a word to the field or to React: what was typed
  // is saved as when the field is left. Not once the sign-in is over: it would be saved as the next person's.
  const leave = useRef(commit);
  leave.current = commit;
  useEffect(() => onPageLeft(() => keptFor() !== null && leave.current(false)), []);

  return (
    <>
      <input
        ref={input}
        type={prop.type === "email" ? "email" : prop.type === "phone" ? "tel" : "text"}
        inputMode={isNumber ? "decimal" : undefined}
        aria-label={prop.name}
        aria-describedby={isNumber ? hint : undefined}
        dir={isNumber ? undefined : dirFor(text)}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setInvalid(false);
        }}
        onBlur={() => commit(false)}
        onKeyDown={(e) => {
          // The app's own shortcuts are heard further up.
          if (isHotkey(e)) return;
          e.stopPropagation();
          // The Enter that ends a word of an input method doesn't save, nor does its Escape give up.
          if (forInputMethod(e.nativeEvent)) return;
          if (isNumber) typeDecimalMark(e);
          if (e.key === "Enter") {
            e.preventDefault();
            // Still held down since it opened the field: only a press of its own saves.
            if (!e.repeat) commit(true);
          }
          if (e.key === "Escape") {
            e.preventDefault();
            finish(true);
          }
        }}
        title={invalid ? t("cell.invalidNumber") : undefined}
        className={`absolute inset-0 z-10 w-full bg-white px-2 outline-none ring-2 dark:bg-neutral-900 ${invalid ? "ring-red-500" : "ring-blue-400"} ${isNumber ? "text-right tabular-nums" : ""}`}
      />
      {isNumber && <NumberHint id={hint} text={text} inside />}
    </>
  );
}

/** `seed`: the character typed on the cell, the first of an option search. `onDone`: closes the menu, back to the cell. */
function PopupEditor(props: CellProps & { seed?: string; onDone: () => void }) {
  const { prop, value, onChange, onCreateOption, onReorderOptions, seed, onDone } = props;
  if (prop.type === "select" || prop.type === "multi_select" || prop.type === "status") {
    const multi = prop.type === "multi_select";
    const selected = value === null || value === undefined ? [] : multi ? (value as string[]) : [value as string];
    return (
      <OptionPicker
        prop={prop}
        multi={multi}
        selected={selected}
        onChange={(ids) => onChange(multi ? (ids.length ? ids : null) : (ids[0] ?? null))}
        onCreate={onCreateOption}
        onReorder={onReorderOptions}
        initialQuery={seed}
        onDone={onDone}
      />
    );
  }
  if (prop.type === "relation") return <RelationPicker {...props} />;
  if (prop.type === "person") return <PersonPicker label={prop.name} selected={(value as string[] | null) ?? []} onChange={(ids) => onChange(ids.length ? ids : null)} />;
  if (prop.type === "file") return <FileEditor {...props} />;
  if (prop.type === "date") return <DateEditor {...props} />;
  return null;
}

const dayPart = (v: string) => v.slice(0, 10);
const timePart = (v: string) => (v.length > 10 ? v.slice(11, 16) : "");
const join = (day: string, time: string, withTime: boolean) => (withTime && time ? `${day}T${time}` : day);

/** Date picker: start date, optional end date and optional times. `canClear`: false where the panel around it empties cells itself. */
export function DateEditor({ prop, value, onChange, canClear = true }: ValueProps & { canClear?: boolean }) {
  const current = value as DateValue | null;
  const [start, setStart] = useState(current?.start ? dayPart(current.start) : "");
  const [startTime, setStartTime] = useState(current?.start ? timePart(current.start) : "");
  const [hasEnd, setHasEnd] = useState(!!current?.end);
  const [end, setEnd] = useState(current?.end ? dayPart(current.end) : "");
  const [endTime, setEndTime] = useState(current?.end ? timePart(current.end) : "");
  const [withTime, setWithTime] = useState(!!prop.config.includeTime || timePart(current?.start ?? "") !== "" || timePart(current?.end ?? "") !== "");

  const save = (next: { start: string; startTime: string; hasEnd: boolean; end: string; endTime: string; withTime: boolean }) => {
    if (!next.start) return onChange(null);
    const from = join(next.start, next.startTime, next.withTime);
    let to = next.hasEnd && next.end ? join(next.end, next.endTime, next.withTime) : null;
    // An end before the start is moved onto the start.
    if (to && to < from) {
      to = from;
      setEnd(next.start);
      setEndTime(next.startTime);
    }
    onChange({ start: from, end: to });
  };
  const state = { start, startTime, hasEnd, end, endTime, withTime };
  const update = (patch: Partial<typeof state>) => save({ ...state, ...patch });

  const input =
    "min-w-0 rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm outline-none focus:border-blue-500 touch:min-h-11 dark:border-neutral-700 dark:[color-scheme:dark]";
  const row = (
    label: string,
    day: string,
    time: string,
    setDay: (v: string) => void,
    setTime: (v: string) => void,
    key: "start" | "end",
    ref?: React.Ref<HTMLInputElement>,
  ) => (
    <label className="flex items-center gap-2 text-xs text-neutral-500">
      <span className="w-12 shrink-0">{label}</span>
      <input
        ref={ref}
        type="date"
        aria-label={label}
        value={day}
        onChange={(e) => {
          setDay(e.target.value);
          update({ [key]: e.target.value });
        }}
        className={`${input} flex-1`}
      />
      {withTime && (
        <input
          type="time"
          aria-label={key === "start" ? t("cell.startTime") : t("cell.endTime")}
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            update({ [key === "start" ? "startTime" : "endTime"]: e.target.value });
          }}
          className={`${input} w-28`}
        />
      )}
    </label>
  );
  const toggle = (label: string, on: boolean, flip: () => void) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={flip}
      className="flex w-full items-center justify-between rounded px-1 py-1 text-sm hover:bg-neutral-100 touch:min-h-11 dark:hover:bg-neutral-800"
    >
      {label}
      <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? "bg-[#2383e2]" : "bg-neutral-300 dark:bg-neutral-600"}`}>
        <span className={`absolute top-0.5 start-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[calc(0.75rem*var(--nt-dir))]" : ""}`} />
      </span>
    </button>
  );

  return (
    <div className="space-y-2 p-1" onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}>
      {row(hasEnd ? t("cell.start") : t("cell.date"), start, startTime, setStart, setStartTime, "start", menuField)}
      {hasEnd && row(t("cell.end"), end, endTime, setEnd, setEndTime, "end")}
      <div className="border-t border-neutral-200 pt-1 dark:border-neutral-800">
        {toggle(t("cell.endDate"), hasEnd, () => {
          const next = !hasEnd;
          const nextEnd = next && !end ? start : end;
          setHasEnd(next);
          setEnd(nextEnd);
          update({ hasEnd: next, end: nextEnd });
        })}
        {toggle(t("cell.includeTime"), withTime, () => {
          setWithTime(!withTime);
          update({ withTime: !withTime });
        })}
        {canClear && (
          <button
            type="button"
            onClick={() => {
              setStart("");
              setStartTime("");
              setEnd("");
              setEndTime("");
              setHasEnd(false);
              onChange(null);
            }}
            className="w-full rounded px-1 py-1 text-start text-sm text-neutral-500 hover:bg-neutral-100 touch:min-h-11 dark:hover:bg-neutral-800"
          >
            {t("cell.clearDate")}
          </button>
        )}
      </div>
    </div>
  );
}

export function RelationPicker({ prop, value, onChange }: ValueProps) {
  const target = useDatabase(prop.config.databaseId ?? "");
  const [query, setQuery] = useState("");
  const selected = (value as string[] | null) ?? [];
  const rows = (target.data?.rows ?? []).filter((r) => foldText(pageTitle(r.title)).includes(foldText(query)));
  // Opened above the cell: the field goes last, against the cell, and the rows above it.
  const above = usePopoverSide() === "above";
  return (
    <div className={above ? "flex flex-col-reverse" : undefined}>
      <input
        ref={menuField}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t("cell.searchIn", { title: pageTitle(target.data?.title ?? "") })}
        className={`${above ? "mt-1" : "mb-1"} w-full rounded border border-neutral-200 bg-transparent px-2 py-1.5 outline-none focus:border-neutral-400 dark:border-neutral-700`}
      />
      <div className={MENU_LIST}>
        {target.isError && <p className="px-2 py-1 text-neutral-500">{t("cell.relatedUnavailable")}</p>}
        {rows.map((r) => (
          <button
            key={r.id}
            onClick={() => onChange(selected.includes(r.id) ? selected.filter((s) => s !== r.id) : [...selected, r.id])}
            className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-neutral-100 touch:min-h-11 dark:hover:bg-neutral-800"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              {pageIcon(r.icon) ?? <FileText size={14} className="shrink-0 text-neutral-400" />}
              <span dir={dirFor(pageTitle(r.title))} className="truncate">{pageTitle(r.title)}</span>
            </span>
            {selected.includes(r.id) && <Check size={14} />}
          </button>
        ))}
        {target.data && !rows.length && <p className="px-2 py-1 text-neutral-500">{t("cell.noRows")}</p>}
      </div>
    </div>
  );
}

/**
 * People of a person cell. A name missing from the database's answer (someone just picked, before the server has
 * answered) is taken from the user directory already loaded by the picker: nothing is fetched here, so public pages,
 * which can't read the directory, keep the generic label.
 */
function PersonChips({ ids, people }: { ids: string[]; people: Record<string, string> }) {
  const directory = useUserDirectory(false);
  const nameOf = (id: string) => people[id] ?? directory.data?.find((u) => u.id === id)?.name ?? t("cell.unknownUser");
  return (
    <>
      {ids.map((id) => (
        <span key={id} className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs dark:bg-neutral-800">
          {nameOf(id)}
        </span>
      ))}
    </>
  );
}

/**
 * The content of a menu without a search field, which the keyboard goes through (see menuKey). The list itself takes the
 * focus as the menu opens, and nothing in it: the Enter that opened it, pressed once more, must not pick anything. It is
 * no field, so a phone brings up no keyboard for it, and it has the focus after a tap too, for a keyboard beside a tablet.
 */
export function MenuList({ label, pick, className, children }: { label: string; pick?: boolean; className: string; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (list.current) focusCell(list.current, pressedKey());
  }, []);
  // What had the focus is gone, as a file that was taken out: back to the list, so that the next key is still heard.
  useLayoutEffect(() => {
    if (list.current && focusIsLost()) focusCell(list.current, pressedKey());
  });
  return (
    <div
      ref={list}
      data-menu-list
      role={pick ? "listbox" : "group"}
      aria-multiselectable={pick || undefined}
      aria-label={label}
      tabIndex={-1}
      // Not the keys of a dialog opened from the menu, which React passes up to here.
      onKeyDown={(e) => e.currentTarget.contains(e.target as Node) && menuKey(e.currentTarget, e.target as HTMLElement, e)}
      className={`rounded ${className} ${FOCUS}`}
    >
      {children}
    </div>
  );
}

export function PersonPicker({ label, selected, onChange }: { label: string; selected: string[]; onChange: (ids: string[]) => void }) {
  const users = useUserDirectory();
  return (
    <MenuList label={label} pick className={MENU_LIST}>
      {users.data?.map((u) => (
        <button
          key={u.id}
          role="option"
          aria-selected={selected.includes(u.id)}
          onClick={() => onChange(selected.includes(u.id) ? selected.filter((s) => s !== u.id) : [...selected, u.id])}
          className={`flex w-full items-center justify-between rounded px-2 py-1.5 hover:bg-neutral-100 touch:min-h-11 dark:hover:bg-neutral-800 ${FOCUS}`}
        >
          <span dir={dirFor(u.name)} className="truncate">{u.name}</span>
          {selected.includes(u.id) && <Check size={14} />}
        </button>
      ))}
    </MenuList>
  );
}

function FileEditor({ prop, value, rowId, databaseId, onChange }: CellProps) {
  const files = (value as FileValue[] | null) ?? [];
  const now = useRef(files);
  now.current = files;
  const [busy, setBusy] = useState(false);
  // Guests can't delete a file for good: the server refuses them.
  const canDelete = useSession().user?.role !== "guest";
  // Around what is smaller than its row, where a ring inside would cover it.
  const small = "rounded outline-none focus-visible:ring-2 focus-visible:ring-blue-400 touch:flex touch:min-h-11 touch:items-center";
  const tool = `text-neutral-400 hover:text-red-600 touch:min-w-11 touch:justify-center ${small}`;
  return (
    <MenuList label={prop.name} className="space-y-1">
      {files.map((f) => (
        <div key={f.id} className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800">
          <a href={`/api/attachments/${f.id}`} target="_blank" rel="noopener" className={`min-w-0 hover:underline ${small}`}>
            <span className="truncate">{f.name}</span>
          </a>
          <div className="flex shrink-0 items-center gap-1.5">
            {/* Out of the cell (the file stays), or deleted for good (the file goes, if nothing else shows it). */}
            <button
              onClick={() => onChange(files.filter((x) => x.id !== f.id))}
              title={t("common.remove")}
              aria-label={t("common.remove")}
              className={tool}
            >
              <X size={14} />
            </button>
            {canDelete && (
              <button
                onClick={() =>
                  void deleteFile(f.id, rowId, { name: f.name, confirm: "cell.deleteFileConfirm" }).then(
                    (ok) => ok && onChange(files.filter((x) => x.id !== f.id)),
                  )
                }
                title={t("cell.deleteFile")}
                aria-label={t("cell.deleteFile")}
                className={tool}
              >
                <FileX size={14} />
              </button>
            )}
          </div>
        </div>
      ))}
      <button
        // Not turned off, which would take the focus from it.
        aria-disabled={busy || undefined}
        onClick={async () => {
          if (busy) return;
          const picked = await pickFiles("*/*");
          if (!picked.length) return;
          setBusy(true);
          const { sent, failed } = await sendFiles(rowId, picked);
          if (sent.length) {
            // Beside what the cell holds by now. This menu may be closed since, and hears no more of that: the server is asked.
            const there = databaseId ? await filesInCell(databaseId, rowId, prop.id).catch(() => now.current) : now.current;
            onChange([...there, ...sent]);
          }
          setBusy(false);
          const said = failed.map(({ file, error }) => t("cell.fileNotAdded", { name: file.name, reason: error instanceof Error ? error.message : String(error) }));
          if (said.length) void showAlert(said.join("\n"));
        }}
        className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-neutral-600 hover:bg-neutral-100 touch:min-h-11 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
      >
        <Upload size={14} /> {busy ? t("common.uploading") : t("cell.addFile")}
      </button>
      {fileSources().map((source) => (
        <button
          key={source.label}
          disabled={busy}
          onClick={async () => {
            try {
              const picked = (await source.pick({ pageId: rowId, multiple: true })) ?? [];
              if (picked.length) onChange([...files, ...picked.map((u) => ({ id: u.id, name: u.filename }))]);
            } catch (err) {
              void showAlert(err instanceof Error ? err.message : String(err));
            }
          }}
          className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-neutral-600 hover:bg-neutral-100 touch:min-h-11 dark:text-neutral-300 dark:hover:bg-neutral-800 ${FOCUS}`}
        >
          <span className="w-3.5 text-center leading-none">{source.icon ?? "📁"}</span> {t("cell.addFileFrom", { source: source.label })}
        </button>
      ))}
    </MenuList>
  );
}

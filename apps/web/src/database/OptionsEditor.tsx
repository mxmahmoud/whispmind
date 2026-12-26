import { useEffect, useRef, useState, type DragEvent } from "react";
import { ArrowRightLeft, ChevronDown, ChevronUp, GripVertical, Plus, X } from "lucide-react";
import {
  OPTION_COLORS,
  OPTION_NAME_MAX,
  optionNameKey,
  STATUS_GROUPS,
  statusGroupOf,
  t,
  type DatabaseProperty,
  type OptionChange,
  type OptionColor,
  type SelectOption,
  type StatusGroup,
} from "@whispmind/shared";
import { api } from "../lib/api";
import { askConfirm } from "../lib/confirm";
import { forInputMethod, isUntouched, noteText } from "../lib/focus";
import { colorLabel, OPTION_CLASSES } from "./format";
import { newOption, statusGroupLabel } from "./OptionPicker";
import { canDropOn, canMove, moveOption, moveOptionTo, OPTION_DRAG_TYPE } from "./optionOrder";

/** How many entries of the database hold an option, as the server counts them now; null when it can't say. */
async function entriesWith(databaseId: string, prop: DatabaseProperty, optionId: string): Promise<number | null> {
  const filters = [{ propertyId: prop.id, operator: prop.type === "multi_select" ? "contains" : "is", value: optionId }];
  try {
    const { total } = await api<{ total?: number }>(`/databases/${databaseId}/query`, { method: "POST", body: { filters, limit: 1, columns: [prop.id] } });
    return total ?? null;
  } catch {
    return null;
  }
}

/** The width of a menu that holds the list: with a finger's four buttons beside it, a name still has room. */
export const OPTIONS_WIDTH = 360;

/** A small icon over an invisible list: as easy to press as a button, and used like any list. */
const ICON = "relative flex shrink-0 items-center justify-center rounded focus-within:ring-2 focus-within:ring-blue-500 max-md:size-11 touch:size-11";

/**
 * Options of a select, multi-select or status column: add, color, name, order, delete; a status's by category. The order is
 * changed with the arrows (a phone, the keyboard) or, with a mouse, by dragging an option by its grip onto another one.
 */
export function OptionsEditor({
  databaseId,
  prop,
  onChange,
  onDelete,
  onReorder,
  onAdd,
}: {
  databaseId: string;
  prop: DatabaseProperty;
  onChange: (change: OptionChange) => void;
  /** `ifUnused`: the person was not asked, as no entry has it; it must stay if one has got it since. */
  onDelete: (id: string, ifUnused: boolean) => void;
  onReorder?: (ids: string[]) => void;
  onAdd?: (option: SelectOption) => void;
}) {
  const options = prop.config.options ?? [];
  const status = prop.type === "status";
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  /** What came of the last name typed; one that is there already is told to everybody, an option added shows by itself. */
  const [said, setSaid] = useState({ text: "", shown: false });
  const list = useRef<HTMLDivElement>(null);
  const deleting = useRef(false);
  const coloured = useRef(0);
  const ordered = !!onReorder && options.length > 1;
  /** Saves another order, if it is one: the ids alone, never the options as this menu knows them. */
  const reorder = (next: SelectOption[]) => next !== options && onReorder?.(next.map((o) => o.id));
  const named = (name: string, except?: string) => options.find((o) => o.id !== except && optionNameKey(o.name) === optionNameKey(name));
  const sayIsThere = (name: string) => setSaid({ text: t("option.isThere", { name }), shown: true });

  const add = (name: string, group?: StatusGroup) => {
    const there = named(name);
    if (there) return sayIsThere(there.name);
    // Each its own color, also when they are typed faster than they are shown.
    coloured.current = Math.max(coloured.current, options.length) + 1;
    onAdd?.({ ...newOption(name, options, group), color: OPTION_COLORS[coloured.current % OPTION_COLORS.length]! });
    setSaid({ text: t("option.added", { name }), shown: false });
  };
  const rename = (o: SelectOption, field: HTMLInputElement) => {
    const name = field.value.trim();
    // An option has a name: an emptied field shows it again.
    if (!name) field.value = o.name;
    if (!name || name === o.name || isUntouched(field)) return;
    const there = named(name, o.id);
    if (there) {
      // Two of one name can't be told apart.
      field.value = o.name;
      return sayIsThere(there.name);
    }
    setSaid({ text: "", shown: false });
    onChange({ id: o.id, name });
  };
  /** One that no entry has goes at once. */
  const remove = async (o: SelectOption) => {
    if (deleting.current) return;
    deleting.current = true;
    const count = await entriesWith(databaseId, prop, o.id);
    const question = count === null ? t("option.confirmDelete", { name: o.name }) : t("option.confirmDeleteUsed", { name: o.name, count });
    const sure = count === 0 || (await askConfirm(question, { danger: true, confirmLabel: t("common.delete") }));
    deleting.current = false;
    if (!sure) return;
    // The keyboard goes on from the option beside it, or the field for a new one: the focus would go with the button.
    const buttons = Array.from(list.current?.querySelectorAll<HTMLElement>("[data-option-delete]") ?? []);
    const at = buttons.findIndex((b) => b.getAttribute("data-option-delete") === o.id);
    if (at >= 0 && document.activeElement === buttons[at]) (buttons[at + 1] ?? buttons[at - 1] ?? list.current?.closest("[data-options-editor]")?.querySelector<HTMLElement>("[data-new-option]"))?.focus();
    onDelete(o.id, count === 0);
  };

  // The last one added shows, also in a list longer than its place.
  const count = options.length;
  const before = useRef(count);
  useEffect(() => {
    if (!status && count > before.current && list.current) list.current.scrollTop = list.current.scrollHeight;
    before.current = count;
  }, [count, status]);

  const endDrag = () => {
    setDragged(null);
    setOver(null);
  };
  const dropRow = (id: string) => {
    if (!dragged || !canDropOn(options, status, dragged, id)) return {};
    return {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(id);
      },
      // Onto a field or a button of the same row: still over it.
      onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        endDrag();
        reorder(moveOptionTo(options, dragged, id));
      },
    };
  };
  const arrow = (o: SelectOption, delta: -1 | 1) => {
    const label = t(delta < 0 ? "option.moveUp" : "option.moveDown", { name: o.name });
    const possible = canMove(options, status, o.id, delta);
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        // Not `disabled`, which would take the keyboard's focus away after the last move that was possible.
        aria-disabled={!possible}
        onClick={() => reorder(moveOption(options, status, o.id, delta))}
        className={`flex shrink-0 items-center justify-center rounded text-neutral-400 max-md:min-h-11 max-md:min-w-11 touch:min-h-11 touch:min-w-11 ${
          possible ? "hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200" : "cursor-default opacity-30"
        }`}
      >
        {delta < 0 ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
    );
  };
  const row = (o: SelectOption) => (
    <div
      key={o.id}
      className={`flex items-center gap-1 rounded ${dragged === o.id ? "opacity-40" : ""} ${over === o.id ? "ring-1 ring-blue-400 ring-inset" : ""}`}
      {...dropRow(o.id)}
      data-option-row={o.id}
    >
      {ordered && (
        <span
          draggable
          title={t("option.drag")}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData(OPTION_DRAG_TYPE, o.id);
            setDragged(o.id);
          }}
          onDragEnd={endDrag}
          className="flex shrink-0 cursor-grab text-neutral-300 hover:text-neutral-500 active:cursor-grabbing touch:hidden dark:text-neutral-600 dark:hover:text-neutral-400"
          data-option-grip
        >
          <GripVertical size={13} />
        </span>
      )}
      <span title={t("option.colorOf", { name: o.name })} className={ICON}>
        <span aria-hidden className={`flex size-6 items-center justify-center rounded ${OPTION_CLASSES[o.color]}`}>
          <ChevronDown size={12} />
        </span>
        <select
          aria-label={t("option.colorOf", { name: o.name })}
          value={o.color}
          onChange={(e) => onChange({ id: o.id, color: e.target.value as OptionColor })}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {OPTION_COLORS.map((c) => (
            <option key={c} value={c}>
              {colorLabel(c)}
            </option>
          ))}
        </select>
      </span>
      <input
        defaultValue={o.name}
        aria-label={t("option.name")}
        maxLength={OPTION_NAME_MAX}
        onFocus={noteText}
        onBlur={(e) => rename(o, e.target)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || forInputMethod(e.nativeEvent)) return;
          e.preventDefault();
          rename(o, e.currentTarget);
          noteText({ target: e.currentTarget });
        }}
        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 outline-none hover:border-neutral-200 focus:border-neutral-400 max-md:min-h-11 touch:min-h-11 dark:hover:border-neutral-700"
      />
      {status && (
        // Moves the option to another category.
        <span title={t("status.groupOf", { name: o.name })} className={`${ICON} p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600 dark:hover:bg-neutral-800`}>
          <ArrowRightLeft size={13} />
          <select
            aria-label={t("status.groupOf", { name: o.name })}
            value={statusGroupOf(o)}
            onChange={(e) => onChange({ id: o.id, group: e.target.value as StatusGroup })}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            {STATUS_GROUPS.map((g) => (
              <option key={g} value={g}>
                {statusGroupLabel(g)}
              </option>
            ))}
          </select>
        </span>
      )}
      {ordered && (
        <span className="flex shrink-0">
          {arrow(o, -1)}
          {arrow(o, 1)}
        </span>
      )}
      <button
        type="button"
        title={t("option.delete")}
        aria-label={`${t("option.delete")}: ${o.name}`}
        className="flex shrink-0 items-center justify-center text-neutral-400 hover:text-red-600 max-md:size-11 touch:size-11"
        onClick={() => void remove(o)}
        data-option-delete={o.id}
      >
        <X size={14} />
      </button>
    </div>
  );
  return (
    <div data-options-editor>
      <span className="mb-0.5 block text-xs text-neutral-500">{t("property.options")}</span>
      <div ref={list} className="max-h-72 space-y-1 overflow-y-auto">
        {status
          ? STATUS_GROUPS.map((g) => (
              <div key={g} className="space-y-1 pb-1">
                <div className="px-1 pt-1 text-xs font-medium text-neutral-500">{statusGroupLabel(g)}</div>
                {options.filter((o) => statusGroupOf(o) === g).map(row)}
                {onAdd && <NewName label={`${t("option.add")} (${statusGroupLabel(g)})`} onAdd={(name) => add(name, g)} />}
              </div>
            ))
          : options.map(row)}
      </div>
      {!status && onAdd && <NewName label={t("option.add")} onAdd={add} />}
      {!options.length && onAdd && <p className="px-1 pt-1 text-xs text-neutral-500">{t("option.help")}</p>}
      <p role="status" className={said.shown ? "px-1 pt-1 text-xs text-neutral-500" : "sr-only"}>
        {said.text}
      </p>
    </div>
  );
}

/** The field for a new option: Enter adds it and leaves the field ready for the next one, and so does leaving it. */
function NewName({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const add = () => {
    const name = text.trim();
    setText("");
    if (name) onAdd(name);
  };
  return (
    <div className="mt-1 flex items-center gap-1 rounded border border-neutral-200 focus-within:border-neutral-400 dark:border-neutral-700">
      <input
        ref={field}
        value={text}
        aria-label={label}
        placeholder={t("option.add")}
        maxLength={OPTION_NAME_MAX}
        enterKeyHint="enter"
        onChange={(e) => setText(e.target.value)}
        // Another window or app in front: the field still has the focus of its page, and the name may be half typed.
        onBlur={(e) => document.activeElement !== e.target && add()}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || forInputMethod(e.nativeEvent)) return;
          e.preventDefault();
          add();
        }}
        className="min-w-0 flex-1 bg-transparent px-2 py-1 outline-none max-md:min-h-11 touch:min-h-11"
        data-new-option
      />
      <button
        type="button"
        title={t("option.add")}
        aria-label={label}
        // The focus stays in the field, for the next name, and a phone's keyboard stays open.
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          add();
          field.current?.focus();
        }}
        className="flex shrink-0 items-center justify-center rounded p-1.5 text-neutral-500 hover:bg-neutral-100 max-md:size-11 touch:size-11 dark:hover:bg-neutral-800"
        data-new-option-add
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

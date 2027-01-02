import { useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { Check, GripVertical, Plus } from "lucide-react";
import { OPTION_COLORS, OPTION_NAME_MAX, STATUS_GROUPS, optionNameKey as norm, orderedOptions, statusGroupOf, type DatabaseProperty, type SelectOption, type StatusGroup } from "@whispmind/shared";
import { OPTION_CLASSES } from "./format";
import { t } from "@whispmind/shared";
import { randomId } from "../lib/browser";
import { forInputMethod } from "../lib/focus";
import { focusOnOpen, menuField } from "../lib/mobile";
import { caretToEnd } from "./gridNav";
import { usePopoverSide } from "./Popover";
import { canDropOn, landsAfter, moveOptionTo, OPTION_DRAG_TYPE, pinnedFirst, startIndex } from "./optionOrder";
import { dirFor } from "../lib/direction";

/** An option's pill; a status shows a dot before its name, filled as the work advances. `wrap`: a long name goes on over several lines. */
export function OptionChip({ option, status, wrap }: { option: SelectOption; status?: boolean; wrap?: boolean }) {
  if (!status) return <span dir={dirFor(option.name)} className={`inline-block max-w-full ${wrap ? "[overflow-wrap:anywhere] whitespace-normal" : "truncate"} rounded px-1.5 py-0.5 text-xs ${OPTION_CLASSES[option.color]}`}>{option.name}</span>;
  const group = statusGroupOf(option);
  const dot = group === "done" ? "bg-current" : group === "in_progress" ? "bg-current opacity-60" : "border border-current opacity-70";
  return (
    <span className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs ${OPTION_CLASSES[option.color]}`}>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
      <span dir={dirFor(option.name)} className="truncate">{option.name}</span>
    </span>
  );
}

/** The list of a menu: it scrolls under its field. In the sheet of a phone it takes the height there is above the keyboard. */
export const MENU_LIST = "max-h-64 overflow-y-auto in-sheet:max-h-[calc(100dvh-var(--keyboard)-10rem)]";

export const statusGroupLabel = (g: StatusGroup) => t(`status.group.${g}`);

/**
 * Choose (or create) one or several options of a select column.
 *
 * The arrow keys walk through the options shown, and Enter picks the highlighted one. None is highlighted until
 * something is typed or an arrow key pressed: Enter also opens the menu from its cell, and pressed once more, or held,
 * it must not change the value. A menu opened by typing on a cell starts with that search, and so with its highlight.
 */
export function OptionPicker({
  prop,
  selected,
  multi,
  onChange,
  onCreate,
  onReorder,
  initialQuery = "",
  onDone,
}: {
  prop: DatabaseProperty;
  selected: string[];
  multi: boolean;
  onChange: (ids: string[]) => void;
  /** Absent: only existing options can be picked (a locked database). */
  onCreate?: (name: string) => Promise<SelectOption>;
  /** Present: the options can be put in another order by dragging them by their grips (while nothing is typed). */
  onReorder?: (ids: string[]) => void;
  /** The search the menu opens with: a character typed on the cell. */
  initialQuery?: string;
  /** Single choice: called once Enter has picked an option (a new one: once it exists), to close the menu. */
  onDone?: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  // The choice as the menu opened: a multi-select lists it first, and keeps that order while options are ticked.
  const [pinned] = useState(() => (multi ? selected : []));
  const status = prop.type === "status";
  const options = pinnedFirst(orderedOptions(prop), pinned);
  const matching = (text: string) => options.filter((o) => norm(o.name).includes(norm(text)));
  const named = (text: string) => options.find((o) => norm(o.name) === norm(text));
  const highlightOf = (text: string) => (text.trim() ? startIndex(matching(text), named(text)?.id) : -1);
  // The row the arrow keys have gone to; null for the one the text asks for.
  const [active, setActive] = useState<number | null>(null);
  const filtered = matching(query);
  const exact = named(query);
  const groups = status ? STATUS_GROUPS.map((g) => ({ g, list: filtered.filter((o) => statusGroupOf(o) === g) })) : [{ g: null, list: filtered }];
  // What the arrow keys walk through, as shown; "Create" comes last.
  const visible = groups.flatMap(({ list }) => list);
  const canCreate = !!query.trim() && !exact && !!onCreate;
  const count = visible.length + (canCreate ? 1 : 0);
  // The highlighted row; -1 for none.
  const current = Math.min(active ?? highlightOf(query), count - 1);

  // Opened above the cell: the field goes last, against the cell, and the options above it.
  const side = usePopoverSide();
  const above = side === "above";
  const listRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const rowId = (i: number) => `${uid}-${i}`;
  useEffect(() => {
    if (current >= 0) listRef.current?.querySelector(`[data-index='${current}']`)?.scrollIntoView?.({ block: "nearest" });
  }, [current, query]);

  const fieldRef = useRef<HTMLInputElement>(null);
  // As the menu opened. A click in the menu goes on to its cell, which then forgets the character: that must not move the
  // focus again, away from the field or the option that has it by now.
  const [typed] = useState(initialQuery);
  useLayoutEffect(() => {
    if (!typed || !fieldRef.current) return menuField(fieldRef.current);
    // Opened by a typed character: the next one goes into the field too, after it.
    fieldRef.current.focus();
    caretToEnd(fieldRef.current);
  }, [typed]);

  // A list longer than its place opens at the option already chosen (a multi-select lists the chosen ones first). Only
  // the list is moved, and at once: bringing the option into view would move the page behind the menu too, and glide.
  useLayoutEffect(() => {
    const list = listRef.current;
    // The row around the option's button: the button's own place is counted from there.
    const row = list?.querySelector("[aria-selected='true']")?.parentElement;
    if (!list || !row || typed) return;
    const top = row.offsetTop - list.offsetTop;
    if (top + row.offsetHeight > list.clientHeight) list.scrollTop = top - (list.clientHeight - row.offsetHeight) / 2;
  }, [typed]);

  // Whether the field took the focus as the menu opened: with a mouse or a key, not with a finger (see menuField).
  const [typing] = useState(() => !!initialQuery || focusOnOpen());
  /** Gives the focus back to the field, if it had it as the menu opened. Never after a tap, which would bring up the keyboard. */
  const backToField = () => {
    if (typing && focusOnOpen()) fieldRef.current?.focus({ preventScroll: true });
  };
  /**
   * A press on a row with a mouse or a finger: the focus stays in the field, for the next letters, where the browser
   * would give it to the row. A row pressed with a key was reached with Tab and keeps the focus, to go on from there.
   */
  const keepField = (e: MouseEvent) => {
    if (document.activeElement !== fieldRef.current) backToField();
    if (document.activeElement === fieldRef.current) e.preventDefault();
  };
  // As last drawn: a new option takes a moment to be created, and others can be ticked meanwhile.
  const chosen = useRef(selected);
  chosen.current = selected;
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => void (isOpen.current = false);
  }, []);

  const toggle = (id: string) => {
    if (multi) onChange(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
    else onChange(selected[0] === id ? [] : [id]);
  };
  const clear = () => {
    setQuery("");
    setActive(null);
  };
  const create = async () => {
    const o = await onCreate!(query.trim());
    // It can be one that is chosen already: somebody else's of the same name, which this menu did not know yet.
    if (!multi) onChange([o.id]);
    else if (!chosen.current.includes(o.id)) onChange([...chosen.current, o.id]);
    // The text sent goes. What was typed after it meanwhile stays, and so does a text that has been changed since.
    setQuery((now) => (now.startsWith(query) ? now.slice(query.length) : now));
    setActive(null);
  };
  /** A single choice is made. A new option takes a moment to be created: the menu may have been closed meanwhile. */
  const done = () => {
    if (!multi && isOpen.current) onDone?.();
  };
  /** A tap or a click on an option. On a phone that is all there is to do in the sheet of a single choice. */
  const tap = (id: string) => {
    toggle(id);
    if (side === "sheet") done();
  };
  /** Enter on a row. */
  const pick = (i: number) => {
    const o = visible[i];
    // Not created: the menu stays, with the text typed in it.
    if (!o) return void create().then(done, () => undefined);
    // The one option already chosen stays: only a click on it empties the cell.
    if (multi || selected[0] !== o.id) toggle(o.id);
    // The whole list is back, without a highlight: a second Enter must not take what is first in it. Without a search
    // the highlight stays, to go on from there.
    if (query) clear();
    done();
  };

  // Dragging. The places are those of the column's own order, which each part of the list shows as it is.
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const gripPress = useRef<string | null>(null);
  const stored = prop.config.options ?? [];
  const draggable = !!onReorder && !query && stored.length > 1;
  const endDrag = () => {
    setDragged(null);
    setOver(null);
  };
  const dropRow = (id: string) => {
    if (!dragged || !onReorder || !canDropOn(stored, status, dragged, id, multi ? pinned : undefined)) return {};
    return {
      onDragOver: (e: DragEvent) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(id);
      },
      // Into a part of the same row: still over it.
      onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null),
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        endDrag();
        const next = moveOptionTo(stored, dragged, id);
        if (next !== stored) onReorder(next.map((o) => o.id));
      },
    };
  };
  /** A line where the dragged option would land. Drawn over the row: the highlighted one has a background of its own. */
  const landing = (id: string) =>
    over === id && dragged && <span aria-hidden data-option-landing className={`pointer-events-none absolute inset-x-0 h-0.5 bg-blue-400 ${landsAfter(stored, dragged, id) ? "bottom-0" : "top-0"}`} />;

  // The highlighted row has a line around it: the grey alone, which the mouse leaves too, is hardly seen on white. Not a
  // blue one, which would hide where a dragged option lands (see landing).
  const highlight = "bg-neutral-100 ring-1 ring-neutral-500 ring-inset dark:bg-neutral-800 dark:ring-neutral-400";
  const rowClass = (i: number) => `flex w-full items-center gap-2 rounded px-2 py-1 touch:min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-800 ${i === current ? highlight : ""}`;

  return (
    <div className={above ? "flex flex-col-reverse" : undefined}>
      <input
        ref={fieldRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(null);
        }}
        onKeyDown={(e) => {
          if (forInputMethod(e.nativeEvent)) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (count) setActive(e.key === "ArrowDown" ? (current + 1) % count : current > 0 ? current - 1 : count - 1);
            e.preventDefault();
          } else if (e.key === "Enter") {
            // Held down, since it opened the cell or picked the last option: once is enough.
            if (e.repeat) return e.preventDefault();
            if (current < 0) return;
            e.preventDefault();
            pick(current);
          }
        }}
        maxLength={OPTION_NAME_MAX}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        role="combobox"
        aria-expanded
        aria-controls={`${uid}-list`}
        aria-activedescendant={current >= 0 ? rowId(current) : undefined}
        placeholder={t(!onCreate ? "option.search" : multi ? "option.searchMany" : "option.searchOne")}
        className={`${above ? "mt-1" : "mb-1"} w-full rounded border border-neutral-200 bg-transparent px-2 py-1.5 outline-none focus:border-neutral-400 dark:border-neutral-700`}
      />
      <div ref={listRef} id={`${uid}-list`} role="listbox" aria-multiselectable={multi || undefined} className={MENU_LIST}>
        {groups.map(
          ({ g, list }) =>
            (!g || list.length > 0) && (
              <div key={g ?? "all"} role={g ? "group" : "presentation"} aria-label={g ? statusGroupLabel(g) : undefined}>
                {g && <p className="px-2 pb-0.5 pt-1.5 text-xs text-neutral-500">{statusGroupLabel(g)}</p>}
                {list.map((o) => {
                  const i = visible.indexOf(o);
                  return (
                    <div key={o.id} role="presentation" className={`relative ${dragged === o.id ? "opacity-40" : ""}`} {...dropRow(o.id)}>
                      {draggable && (
                        // Always there: a grip that only comes under the mouse is hardly found, and a finger has no hover. A finger
                        // held on it moves the option too, by the browser's own drag; a tap picks the option, as beside it.
                        <span
                          draggable
                          title={t("option.drag")}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData(OPTION_DRAG_TYPE, o.id);
                            setDragged(o.id);
                          }}
                          onDragEnd={endDrag}
                          onPointerDown={(e) => void (gripPress.current = e.pointerType)}
                          onClick={() => gripPress.current === "touch" && tap(o.id)}
                          className="absolute inset-y-0 start-0 flex cursor-grab items-center touch:w-8 touch:justify-center text-neutral-400 hover:text-neutral-600 active:cursor-grabbing dark:text-neutral-500 dark:hover:text-neutral-200"
                          data-option-grip
                        >
                          <GripVertical size={14} />
                        </span>
                      )}
                      <button
                        id={rowId(i)}
                        data-index={i}
                        role="option"
                        aria-selected={selected.includes(o.id)}
                        onMouseDown={keepField}
                        onClick={() => tap(o.id)}
                        className={`${rowClass(i)} justify-between ${draggable ? "ps-4 touch:ps-8" : ""}`}
                      >
                        <span className="flex min-w-0">
                          <OptionChip option={o} status={status} />
                        </span>
                        {selected.includes(o.id) && <Check size={14} className="shrink-0" />}
                      </button>
                      {landing(o.id)}
                    </div>
                  );
                })}
              </div>
            ),
        )}
        {canCreate && (
          <button
            id={rowId(visible.length)}
            data-index={visible.length}
            role="option"
            aria-selected={false}
            onMouseDown={keepField}
            onClick={() => {
              // Also when it was pressed with a key: this row goes once the option exists.
              backToField();
              void create().then(() => side === "sheet" && done());
            }}
            className={`${rowClass(visible.length)} text-start`}
          >
            <Plus size={14} /> {t("option.create", { name: query.trim() })}
          </button>
        )}
        {!filtered.length && !query && <p className="px-2 py-1 text-neutral-500">{t("option.none")}</p>}
      </div>
    </div>
  );
}

export function newOption(name: string, existing: SelectOption[], group?: StatusGroup): SelectOption {
  return { id: randomId().slice(0, 8), name, color: OPTION_COLORS[(existing.length + 1) % OPTION_COLORS.length], ...(group ? { group } : {}) };
}

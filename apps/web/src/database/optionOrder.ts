import { optionsInOrder, statusGroupOf, withChangedOption, withNewOption, type DatabaseProperty, type OptionChange, type SelectOption } from "@whispmind/shared";

// The order of a column's options: how a cell's menu lists them, and how they are moved with the arrows of the column's
// settings or by dragging. Every move only puts the options in another order: none is changed, added or left out.

/** What a dragged option carries: its id, under a type of the app's own, so that no text field and no page takes it. */
export const OPTION_DRAG_TYPE = "application/x-whispmind-option";

/**
 * The options already chosen first, then the others, both in the column's order. `pinned` is the choice as the menu
 * opened: an option ticked since doesn't move under the pointer.
 */
export function pinnedFirst(options: SelectOption[], pinned: readonly string[]): SelectOption[] {
  if (!pinned.length) return options;
  const first = new Set(pinned);
  return [...options.filter((o) => first.has(o.id)), ...options.filter((o) => !first.has(o.id))];
}

/** Which of the options shown a typed text highlights: the one with exactly that name, else the first. */
export function startIndex(visible: SelectOption[], exactId: string | undefined): number {
  return Math.max(0, visible.findIndex((o) => o.id === exactId));
}

/**
 * Moves an option one place up (-1) or down (1) among all the options, or for a status among those of its category.
 * The same array when it can't move.
 */
export function moveOption(options: SelectOption[], status: boolean, id: string, delta: -1 | 1): SelectOption[] {
  const moved = options.find((o) => o.id === id);
  if (!moved) return options;
  const among = status ? options.filter((o) => statusGroupOf(o) === statusGroupOf(moved)) : options;
  const neighbor = among[among.indexOf(moved) + delta];
  if (!neighbor) return options;
  return options.map((o) => (o === moved ? neighbor : o === neighbor ? moved : o));
}

/** Whether an option has another one above (-1) or below (1) it to change places with. */
export const canMove = (options: SelectOption[], status: boolean, id: string, delta: -1 | 1) => moveOption(options, status, id, delta) !== options;

/**
 * Whether an option can be dropped on another one. A status option stays in its category: a slip of the mouse must not
 * change what it stands for. With `pinned` (the options a menu lists first), it stays in its part of the list, where
 * the order shown is the column's.
 */
export function canDropOn(options: SelectOption[], status: boolean, id: string, targetId: string, pinned?: readonly string[]): boolean {
  const moved = options.find((o) => o.id === id);
  const target = options.find((o) => o.id === targetId);
  if (!moved || !target || moved === target) return false;
  if (status && statusGroupOf(moved) !== statusGroupOf(target)) return false;
  return !pinned || pinned.includes(id) === pinned.includes(targetId);
}

/** Whether a dragged option comes from above the one it is over: it then goes after it, else before it. */
export const landsAfter = (options: SelectOption[], id: string, targetId: string) => options.findIndex((o) => o.id === id) < options.findIndex((o) => o.id === targetId);

/** Moves an option to the place of the one it is dropped on. The same array when nothing moves. */
export function moveOptionTo(options: SelectOption[], id: string, targetId: string): SelectOption[] {
  const from = options.findIndex((o) => o.id === id);
  const to = options.findIndex((o) => o.id === targetId);
  if (from < 0 || to < 0 || from === to) return options;
  const next = options.filter((_, i) => i !== from);
  next.splice(to, 0, options[from]!);
  return next;
}

/** The ids of a column's options, in their order. */
export const optionIds = (properties: DatabaseProperty[] | undefined, propId: string) => (properties?.find((p) => p.id === propId)?.config.options ?? []).map((o) => o.id);

/** The columns with one column's options in another order, as the server will have them. */
export const withOptionOrder = (properties: DatabaseProperty[], propId: string, order: readonly string[]) =>
  properties.map((p) => (p.id === propId ? { ...p, config: { ...p.config, options: optionsInOrder(p.type, p.config.options ?? [], order) } } : p));

/** The columns with a new option in one of them, as the server will have them; `instead`: in place of the one of that id. */
export const withOption = (properties: DatabaseProperty[], propId: string, option: SelectOption, instead = option.id) =>
  properties.map((p) => {
    if (p.id !== propId) return p;
    const others = (p.config.options ?? []).filter((o) => o.id === option.id || o.id !== instead);
    return { ...p, config: { ...p.config, options: withNewOption(p.type, others, option).options } };
  });

/** The columns with one option of one of them changed, or without the one of that id, as the server will have them. */
export const withOptionEdit = (properties: DatabaseProperty[], propId: string, edit: OptionChange | { without: string }) =>
  properties.map((p) => {
    if (p.id !== propId) return p;
    const options = p.config.options ?? [];
    return { ...p, config: { ...p.config, options: "without" in edit ? options.filter((o) => o.id !== edit.without) : withChangedOption(p.type, options, edit) } };
  });

/** What is changed of a column's options with one request: one of these, alone. */
export interface OptionsChange {
  optionOrder?: string[];
  addOption?: SelectOption;
  updateOption?: OptionChange;
  deleteOption?: string;
  /** With `deleteOption`: only while no entry has it, as the server knows them. Nobody was asked then. */
  ifUnused?: boolean;
}
/** The columns with such a change made in one of them, as the server will have them. */
export function withOptionsChange(properties: DatabaseProperty[], propId: string, { optionOrder, addOption, updateOption, deleteOption }: OptionsChange) {
  if (addOption) return withOption(properties, propId, addOption);
  if (updateOption) return withOptionEdit(properties, propId, updateOption);
  if (deleteOption !== undefined) return withOptionEdit(properties, propId, { without: deleteOption });
  return optionOrder ? withOptionOrder(properties, propId, optionOrder) : properties;
}

/**
 * While new orders of a column are being saved: the order the server is known to have, then those under way, the oldest
 * first. For each place that shows the column on its own (the database, a row's page), as each has its own copy of it.
 */
const underWay = new Map<string, unknown[][]>();

/** What to do when the save of a list is refused, by the very list given to startOrderSave. */
const whenRefused = new WeakMap<readonly unknown[], () => void>();
/**
 * Calls `then` the moment the save of this list, the very one given to startOrderSave, is refused. The promise of a
 * save tells it later: it is only settled after the database was read again.
 */
export const onRefused = (order: readonly unknown[], then: () => void) => void whenRefused.set(order, then);

/**
 * Notes that a new order of a column is being saved, to know what to show if it is refused. `place` is the key of the
 * copy it is shown in and the column's id. `shown` is the order shown until now: the server's when no other save is
 * under way, else only what one of those asked for, which the server may never have. The columns of a view, which are
 * saved as one list too, go the same way (`updateView` in hooks.ts).
 */
export function startOrderSave<T = string>(place: readonly unknown[], shown: T[], order: readonly T[]) {
  const key = JSON.stringify(place);
  // One place always holds lists of the same kind.
  const orders = (underWay.get(key) as T[][] | undefined) ?? [shown];
  const own = [...order];
  orders.push(own);
  underWay.set(key, orders);
  /** Forgets the column once nothing is under way: what it shows by then is the server's. */
  const settle = () => {
    if (orders.length === 1 && underWay.get(key) === orders) underWay.delete(key);
  };
  return {
    /** The server has it: whatever comes of the saves before it changes nothing any more. */
    saved: () => {
      const at = orders.indexOf(own);
      if (at > 0) orders.splice(0, at);
      settle();
    },
    /**
     * It was not saved. The order to show again: the last one still under way, else the server's. Nothing when a later
     * one is shown.
     */
    failed: (): T[] | undefined => {
      whenRefused.get(order)?.();
      const at = orders.indexOf(own);
      if (at < 1) return undefined;
      const last = at === orders.length - 1;
      orders.splice(at, 1);
      settle();
      return last ? orders.at(-1) : undefined;
    },
  };
}

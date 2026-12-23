import { optionsInOrder, statusGroupOf, type DatabaseProperty, type SelectOption } from "@whispmind/shared";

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

import { useEffect, useRef, useState, type RefObject } from "react";
import { focusToRestore, forInputMethod } from "./focus";

// The keyboard in the dialogs of the page (Modal, the button editor, the template gallery): the focus goes in when one
// opens, Tab stays inside, Escape closes the one on top only, and the focus goes back to what opened it. The menus and
// pickers opened from a dialog are drawn as portals at the end of the page (Popover): they count as part of it.

/** What lies over the page and can hold the focus: dialogs, and menus and pickers. */
const LAYER = "[role='dialog'], [role='alertdialog'], .nt-pop";

const STOPS = "a[href], button, input, select, textarea, summary, iframe, [role='textbox'], [tabindex]";

/** These have several stops of their own (day, month, year): the browser moves between them. */
const SEGMENTED = ["date", "datetime-local", "month", "time", "week"].map((type) => `input[type='${type}']`).join(", ");

/** The dialogs on screen, the one opened last at the end. */
const dialogs: HTMLElement[] = [];

/** How the focus goes back from a dialog or a popover, to go on from there when what was focused in it is gone. */
const waysBack = new WeakMap<Element, () => void>();

/** Whether nothing has the focus any more: what had it was taken off the page. */
export const focusIsLost = () => !document.activeElement || document.activeElement === document.body;

/** What a control is called: by its label, its name or, for a button or a link, its words. */
const nameOf = (el: HTMLElement) =>
  el.getAttribute("aria-label") || (el as HTMLInputElement).name || (el.matches("a, button") ? el.textContent : el.closest("label")?.querySelector("span")?.textContent);

/**
 * Notes which control of a dialog has the focus, and finds it again: that very one, or the one that stands for it once
 * the dialog was drawn anew. Null while no control has it.
 */
export function noteControl(dialog: HTMLElement): (() => HTMLElement | null) | null {
  const at = document.activeElement as HTMLElement | null;
  if (!at || at === dialog || !dialog.contains(at)) return null;
  const called = nameOf(at);
  const alike = () => [...dialog.querySelectorAll<HTMLElement>("a, button, input, select, textarea, [role='textbox']")].filter((el) => el.nodeName === at.nodeName && nameOf(el) === called);
  const place = alike().indexOf(at);
  return () => (at.isConnected ? at : (alike()[place] ?? null));
}

/** Notes what a popover was opened from: a dialog opened from its menu, which then goes away, gives the focus back there. */
export function openedFrom(layer: Element, anchor: HTMLElement): void {
  waysBack.set(layer, () => anchor.focus({ preventScroll: true }));
}

/** Notes where the focus is as a dialog opens, to give it back: to that element, else to what the menu it was in came from. */
export function noteFocus(): () => void {
  // Drawn without a page (as text, in tests).
  if (typeof HTMLElement === "undefined") return () => undefined;
  // Lost already (what had it was taken out of an open dialog): it was in that dialog.
  const focused = focusIsLost() ? null : document.activeElement;
  const back = focusToRestore();
  const layer = focused ? focused.closest<HTMLElement>(LAYER) : dialogs.at(-1);
  return () => {
    if (focused?.isConnected) back();
    else if (layer?.isConnected) layer.focus({ preventScroll: true });
    else if (layer) waysBack.get(layer)?.();
  };
}

/** What Tab stops on in a layer, in the order of the page. */
function tabStops(layer: Element): HTMLElement[] {
  const all = [...layer.querySelectorAll<HTMLElement>(STOPS)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(":disabled") && (el.checkVisibility?.() ?? el.getClientRects().length > 0),
  );
  // Of a group of radio buttons, Tab stops on the one chosen.
  const isRadio = (el: HTMLElement): el is HTMLInputElement => el.matches("input[type='radio']");
  const chosen = new Set(all.filter(isRadio).flatMap((el) => (el.checked && el.name ? [el.name] : [])));
  return all.filter((el) => !isRadio(el) || el.checked || !chosen.has(el.name));
}

/**
 * Where Tab (or Shift+Tab, `back`) has to go to stay in a layer: to its other end from the last stop, or in from
 * elsewhere. Null while there is a stop left on the way, where the browser goes by itself.
 */
function wrapTab<T extends Node>(layer: T, stops: readonly T[], at: Node | null, back: boolean): T | null {
  const ahead = back ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  if (at && at !== layer && layer.contains(at) && stops.some((stop) => stop !== at && at.compareDocumentPosition(stop) & ahead)) return null;
  return (back ? stops[stops.length - 1] : stops[0]) ?? layer;
}

/** Keeps Tab in a layer: the focus goes round in it. */
export function keepTab(e: Pick<KeyboardEvent, "shiftKey" | "preventDefault">, layer: HTMLElement): void {
  const at = document.activeElement;
  const to = wrapTab(layer, tabStops(layer), at, e.shiftKey);
  if (!to) return;
  // From the last part of a date only: brought back once the browser has left the field.
  if (at && layer.contains(at) && at.matches(SEGMENTED)) {
    setTimeout(() => layer.isConnected && !layer.contains(document.activeElement) && to.focus());
    return;
  }
  e.preventDefault();
  to.focus();
}

/** Whether a dialog has been answered, and is fading out. */
const isLeaving = (layer: Element) => !!layer.closest("[data-closing]");

/** The layer over a dialog that has the focus: a menu or a picker opened from it, or a dialog of another kind. */
function layerOver(dialog: HTMLElement): HTMLElement | null {
  const at = document.activeElement;
  if (!at || dialog.contains(at)) return null;
  const layer = at.closest<HTMLElement>(LAYER);
  if (!layer || isLeaving(layer) || layer.contains(dialog)) return null;
  return dialog.compareDocumentPosition(layer) & Node.DOCUMENT_POSITION_FOLLOWING ? layer : null;
}

/** A key pressed while a dialog is on screen, wherever the focus is. Only the dialog on top takes it. */
function dialogKey(e: KeyboardEvent, dialog: HTMLElement, close: () => void): void {
  if ((e.key !== "Escape" && e.key !== "Tab") || e.defaultPrevented) return;
  if (dialogs.filter((d) => !isLeaving(d)).at(-1) !== dialog) return;
  const over = layerOver(dialog);
  // A dialog of another kind (search, an image) deals with its own keys.
  if (over && !over.matches(".nt-pop")) return;
  if (e.key === "Tab") return keepTab(e, over ?? dialog);
  // An Escape that drops an input method's suggestion leaves the dialog open.
  if (forInputMethod(e)) return;
  e.preventDefault();
  close();
}

/**
 * Puts the focus in a dialog that opens: on its first field, ready to type, or else on the dialog itself. Not on a
 * field on touch screens, where it would pop the keyboard up, nor on a switch, which the space bar would turn.
 */
function focusIn(dialog: HTMLElement): void {
  if (dialog.contains(document.activeElement)) return;
  if (window.matchMedia?.("(hover: hover)").matches) {
    const field = dialog.querySelector<HTMLElement>("input, textarea, select, [role='textbox']");
    if (!field?.matches("[type='checkbox'], [type='radio']")) field?.focus();
  }
  if (!dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
}

/** Puts the keyboard in a dialog that has just been drawn. Returns what to call once it has left the page. */
export function openDialog(dialog: HTMLElement, close: () => void, giveBack: () => void): () => void {
  dialogs.push(dialog);
  waysBack.set(dialog, giveBack);
  focusIn(dialog);
  const onKey = (e: KeyboardEvent) => dialogKey(e, dialog, close);
  window.addEventListener("keydown", onKey);
  return () => {
    window.removeEventListener("keydown", onKey);
    dialogs.splice(dialogs.indexOf(dialog), 1);
    // Only when the focus went with the dialog: what opened after it (a page, another dialog) may have it by now.
    if (focusIsLost()) giveBack();
  };
}

/** Keeps the keyboard in a dialog while it is on screen. Its element needs tabIndex -1, to take the focus itself. */
export function useDialogFocus(dialog: RefObject<HTMLElement | null>, close: () => void): void {
  // Noted before the dialog is drawn: a field of it may take the focus as it appears, and the menu it was opened from go.
  const [giveBack] = useState(noteFocus);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => (dialog.current ? openDialog(dialog.current, () => latest.current(), giveBack) : undefined), [dialog, giveBack]);
}

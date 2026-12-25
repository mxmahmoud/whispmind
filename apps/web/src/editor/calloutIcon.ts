import type { Editor } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { calloutEmoji, customIconId, customIconUrl } from "@whispmind/shared";
import { isTap, type Point } from "./tap";

// The icon of a callout: an emoji, an uploaded image ("icon:<id>") or none. It is drawn before the text by styles alone
// (.callout::before in index.css), as the callout holds blocks of the page: it can be pressed, but has no element of its own.

declare module "@tiptap/core" {
  interface Storage {
    callout: CalloutStorage;
  }
}
export interface CalloutStorage {
  /** Lets the person pick another icon for a callout, by its element; set by CalloutIconMenu, where a page can be edited. */
  pick: ((callout: HTMLElement) => void) | null;
}

/**
 * What a callout's element needs to draw its icon: the emoji (the usual one in the place of a drawing of the original
 * project's set, which this app doesn't have), and an image over it.
 */
export function calloutIconAttrs(icon: unknown): Record<string, string> {
  const image = typeof icon === "string" ? customIconId(icon) : null;
  return {
    "data-emoji": calloutEmoji(icon),
    // Only an id as the server makes them goes into a style.
    ...(image && /^[\w-]+$/.test(image) ? { "data-callout-image": "", style: `--callout-icon: url("${customIconUrl(image)}")` } : {}),
  };
}

/** Where a callout's icon is drawn, on the screen: read from its style, as a compact page has it closer to the edge. Null without one. */
export function calloutIconBox(callout: HTMLElement): DOMRect | null {
  if (!callout.dataset.emoji) return null;
  const box = callout.getBoundingClientRect();
  const drawn = getComputedStyle(callout, "::before");
  const px = (value: string, otherwise: number) => parseFloat(value) || otherwise;
  // One line of text high; an emoji is a little narrower than that.
  const size = px(drawn.lineHeight, 28);
  return new DOMRect(box.left + px(drawn.left, 0), box.top + px(drawn.top, 0), Math.max(size, px(drawn.width, 0)), Math.max(size, px(drawn.height, 0)));
}

/** The position of the callout that an element of this editor is, now; null when it isn't one, or not any more. */
export function calloutAt(view: EditorView, el: HTMLElement): number | null {
  if (!view.dom.contains(el)) return null;
  try {
    const pos = view.posAtDOM(el, 0) - 1;
    return view.state.doc.nodeAt(pos)?.type.name === "callout" && view.nodeDOM(pos) === el ? pos : null;
  } catch {
    return null;
  }
}

/** Lets the person pick another icon for the callout at a position. */
export function pickCalloutIcon(editor: Editor, pos: number): void {
  const el = editor.view.nodeDOM(pos);
  if (el instanceof HTMLElement) editor.storage.callout.pick?.(el);
}

/** The position of the innermost callout around a place in the page, if any. */
export function calloutAround($pos: ResolvedPos): number | null {
  for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === "callout") return $pos.before(depth);
  return null;
}

/** Room around the icon that belongs to it, for a finger. */
const AROUND = 8;

/** The callout whose icon is at a place on the screen. `target`: what is there, by the browser. */
function iconAt(view: EditorView, target: EventTarget | null, x: number, y: number): HTMLElement | null {
  // What is drawn before the text is the callout's own: a press on the text is one on the blocks in it.
  if (!view.editable || !(target instanceof HTMLElement) || !target.matches(".callout")) return null;
  // Not one of a synced block in the page, which has an editor of its own.
  if (target.closest(".ProseMirror") !== view.dom) return null;
  const icon = calloutIconBox(target);
  const inside = icon && x >= icon.left - AROUND && x <= icon.right + AROUND && y >= icon.top - AROUND && y <= icon.bottom + AROUND;
  return inside ? target : null;
}

/** A click or a tap on a callout's icon, by who can edit the page, leads to another one. */
export function calloutIconPresses(pick: (callout: HTMLElement) => void): Plugin {
  let touch: (Point & { callout: HTMLElement }) | null = null;
  const touchend = (view: EditorView, event: TouchEvent) => {
    const start = touch;
    touch = null;
    const t = event.changedTouches[0];
    if (!start || !t || event.touches.length || !view.editable || !isTap(start, { x: t.clientX, y: t.clientY, time: Date.now() })) return;
    // No caret and no keyboard, nor the click that a tap is followed by: the picker is open by then, maybe over the icon, and one of
    // its emojis would be clicked. Where the browser doesn't let go of the click, that opens the picker.
    if (!event.cancelable) return;
    event.preventDefault();
    pick(start.callout);
  };
  return new Plugin({
    key: new PluginKey("calloutIcon"),
    // Not among the events below: the editor's own listeners for a finger are passive, and can't keep the browser from anything.
    view: (view) => {
      const onTouchend = (event: TouchEvent) => touchend(view, event);
      view.dom.addEventListener("touchend", onTouchend, { passive: false });
      return { destroy: () => view.dom.removeEventListener("touchend", onTouchend) };
    },
    props: {
      handleDOMEvents: {
        // The press would put the caret into the text beside the icon.
        mousedown: (view, event) => {
          if (event.button !== 0 || !iconAt(view, event.target, event.clientX, event.clientY)) return false;
          event.preventDefault();
          return true;
        },
        click: (view, event) => {
          const callout = event.button === 0 ? iconAt(view, event.target, event.clientX, event.clientY) : null;
          if (!callout) return false;
          event.preventDefault();
          pick(callout);
          return true;
        },
        touchstart: (view, event) => {
          const t = event.touches.length === 1 ? event.touches[0]! : null;
          const callout = t && iconAt(view, event.target, t.clientX, t.clientY);
          touch = callout ? { callout, x: t.clientX, y: t.clientY, time: Date.now() } : null;
          return false;
        },
        touchcancel: () => {
          touch = null;
          return false;
        },
      },
    },
  });
}

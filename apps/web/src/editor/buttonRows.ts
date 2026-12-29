import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { BUTTON_LAYOUTS, type ButtonLayout } from "@whispmind/shared";
import { inlineSign } from "../lib/direction";

/** Tiles to a line, as wide as index.css makes them. */
const TILES = 3;

/** Where the button is set to stand. Read by itself: settings that this version can't read otherwise keep their place. */
const layoutOf = (button: Node): ButtonLayout => {
  const { layout } = Object(button.attrs.config) as { layout?: unknown };
  return BUTTON_LAYOUTS.find((l) => l === layout) ?? "line";
};

/** A button that shares its line, or a tile. */
export interface PlacedButton {
  pos: number;
  size: number;
  layout: ButtonLayout;
  /** It begins a new line right after buttons on another one: something has to part them. */
  parted: boolean;
  /** The last tile of its line. */
  end: boolean;
}

/**
 * The buttons of a page that stand side by side. A line begins with a button on a line of its own, or with the first of several tiles,
 * and goes on with each button set to stand beside the one before it. All that isn't a button ends it. A button that has its line for itself
 * isn't in the list: it is drawn as ever.
 */
export function placedButtons(doc: Node): PlacedButton[] {
  const placed: PlacedButton[] = [];
  const look = (parent: Node, start: number) => {
    let line: PlacedButton[] = [];
    /** Whether the block right before this line is a button that shares its own. */
    let after = false;
    const close = () => {
      const shares = line.length > 1 || line[0]?.layout === "tile";
      if (shares) {
        line[0]!.parted = after;
        placed.push(...line);
      }
      after = shares;
      line = [];
    };
    parent.forEach((node, offset) => {
      if (node.type.name !== "buttonBlock") {
        close();
        after = false;
        if (node.isBlock && !node.isTextblock && !node.isLeaf) look(node, start + offset + 1);
        return;
      }
      const layout = layoutOf(node);
      if (layout === "line" || (layout === "tile" && line.at(-1)?.layout !== "tile")) close();
      const nth = line.filter((b) => b.layout === "tile").length + 1;
      line.push({ pos: start + offset, size: node.nodeSize, layout, parted: false, end: layout === "tile" && nth % TILES === 0 });
    });
    close();
  };
  look(doc, 0);
  return placed;
}

const draw = (doc: Node): DecorationSet =>
  DecorationSet.create(
    doc,
    placedButtons(doc).flatMap(({ pos, size, layout, parted, end }) => {
      const button = Decoration.node(pos, pos + size, { class: `${layout === "tile" ? "button-tile" : "button-beside"}${end ? " button-tile-end" : ""}` });
      const part = () => Object.assign(document.createElement("div"), { className: "button-part" });
      return parted ? [Decoration.widget(pos, part, { side: -1, key: "button-part" }), button] : [button];
    }),
  );

/** The button on a shared line that something is dragged over, and whether the pointer is on its first half. */
function draggedOver(view: EditorView, e: DragEvent): { box: DOMRect; first: boolean; sign: 1 | -1 } | null {
  const button = e.target instanceof Element ? e.target.closest(".button-beside, .button-tile") : null;
  // Not one of a synced block in the page, which has an editor of its own.
  if (!button || button.closest(".ProseMirror") !== view.dom) return null;
  const box = button.getBoundingClientRect();
  const sign = inlineSign(button.parentElement);
  return { box, first: sign * (e.clientX - (box.left + box.right) / 2) < 0, sign };
}

/**
 * The editor puts what is dropped on a block above or below it, by the half the pointer is on. Side by side that is before or after it, by the
 * half towards the start of the line and the other: so the drop is told a place in the upper or lower half of the button.
 */
function aim(view: EditorView, e: DragEvent) {
  const over = draggedOver(view, e);
  if (over) Object.defineProperty(e, "clientY", { value: over.first ? over.box.top + 1 : over.box.bottom - 1, configurable: true });
  return false;
}

/** The line that shows where a dragged block will land stands between two such buttons: lying, it would go through them. */
function showBetween(view: EditorView) {
  let ours: { lying: string; standing: string } | null = null;
  return (e: DragEvent) => {
    const line = document.querySelector<HTMLElement>(".nt-dropcursor");
    if (!line) return;
    // Elsewhere it lies again. The library itself draws it anew only for another place in the page.
    if (ours && line.style.cssText === ours.standing) line.style.cssText = ours.lying;
    ours = null;
    const over = draggedOver(view, e);
    if (!over) return;
    const { box, first, sign } = over;
    const lying = line.style.cssText;
    const is = line.getBoundingClientRect();
    // It is placed from an element around the editor, whichever that is: so it is moved by what is missing.
    line.style.left = `${parseFloat(line.style.left) + (first === sign > 0 ? box.left - 4 : box.right + 1) - is.left}px`;
    line.style.top = `${parseFloat(line.style.top) + box.top - is.top}px`;
    line.style.width = "3px";
    line.style.height = `${box.height}px`;
    ours = { lying, standing: line.style.cssText };
  };
}

/** Draws them side by side. Nothing of it is in the page: an app that doesn't know the setting shows each on a line of its own. */
export const buttonRows = () => {
  const key = new PluginKey<DecorationSet>("buttonRows");
  return new Plugin<DecorationSet>({
    key,
    state: {
      init: (_, { doc }) => draw(doc),
      apply: (tr, drawn) => (tr.docChanged ? draw(tr.doc) : drawn),
    },
    props: { decorations: (state) => key.getState(state), handleDOMEvents: { dragover: aim, drop: aim } },
    view(view) {
      // Further up than the editor: once the library has drawn its line.
      const onDrag = showBetween(view);
      document.addEventListener("dragover", onDrag);
      return { destroy: () => document.removeEventListener("dragover", onDrag) };
    },
  });
};

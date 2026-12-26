import { Extension, Mark, Node, type AnyExtension, type JSONContent } from "@tiptap/core";
import type { Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { yXmlFragmentToProseMirrorFragment } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { t } from "@whispmind/shared";
import { showAlert } from "../lib/confirm";

/*
 * Blocks in a page that this app doesn't know: those of a plugin that isn't installed here, or was only after the app was opened, and
 * those of a newer version. The editor would take them out of the page, for everybody. A stand-in for each kind keeps them:
 * a frame that says so, which is moved, copied and deleted as any block, with everything that was in it.
 */

interface ForeignNode {
  /** In a line of text, and not a block. */
  inline: boolean;
  /** What is within it, if anything ever is. */
  holds: "block" | "inline" | null;
  attrs: Set<string>;
}

/** The kinds of node and of mark that a content has and a schema doesn't, with the names of their settings. */
export interface Foreign {
  nodes: Map<string, ForeignNode>;
  marks: Map<string, Set<string>>;
}

const settingsOf = (attrs: Record<string, unknown> | undefined, known = new Set<string>()) => {
  for (const name of Object.keys(attrs ?? {})) known.add(name);
  return known;
};

export function foreignIn(content: JSONContent, schema: Schema): Foreign {
  const found: Foreign = { nodes: new Map(), marks: new Map() };
  const isInline = (node: JSONContent) => node.type === "text" || !!schema.nodes[node.type!]?.isInline;
  const walk = (node: JSONContent, inline: boolean) => {
    for (const mark of node.marks ?? []) if (!schema.marks[mark.type]) found.marks.set(mark.type, settingsOf(mark.attrs, found.marks.get(mark.type)));
    const children = node.content ?? [];
    const known = schema.nodes[node.type!];
    const holdsText = known ? known.inlineContent : children.some(isInline);
    if (!known) {
      const before = found.nodes.get(node.type!);
      found.nodes.set(node.type!, {
        inline,
        holds: children.length ? (holdsText ? "inline" : "block") : (before?.holds ?? null),
        attrs: settingsOf(node.attrs, before?.attrs),
      });
    }
    for (const child of children) walk(child, holdsText);
  };
  for (const node of content.content ?? []) walk(node, false);
  return found;
}

export const PLUGIN_KIND = /^plugin_([\w-]+?)__([\w-]+)$/;

/** What a stand-in says: which plugin is missing, or that the app doesn't know the block. */
function sayOf(kind: string): string {
  const plugin = PLUGIN_KIND.exec(kind);
  return plugin ? t("plugins.blockMissing", { plugin: plugin[1]!, block: plugin[2]! }) : t("editor.unknownBlock");
}

/** The settings of a stand-in, kept as they are and read back from the HTML of a copy. */
const settings = (names: Set<string>) => () => Object.fromEntries([...names].map((name) => [name, { default: null, rendered: false, parseHTML: () => null }]));
const written = (attrs: Record<string, unknown>) => JSON.stringify(attrs);
const readBack = (el: HTMLElement): Record<string, unknown> => {
  try {
    return JSON.parse(el.dataset.attrs ?? "{}") as Record<string, unknown>;
  } catch {
    return {};
  }
};

function standInNode(kind: string, { inline, holds, attrs }: ForeignNode): AnyExtension {
  const tag = inline ? "span" : "div";
  return Node.create({
    name: kind,
    group: inline ? "inline" : "block",
    inline,
    // Never stricter: what doesn't fit isn't shown at all.
    ...(holds ? { content: `${holds}*`, isolating: true, defining: true } : { atom: true, draggable: true }),
    selectable: true,
    addAttributes: settings(attrs),
    parseHTML: () => [
      {
        tag: `${tag}[data-unknown-block="${kind}"]`,
        getAttrs: readBack,
        ...(holds ? { contentElement: (el: HTMLElement) => el.querySelector<HTMLElement>(":scope > [data-unknown-content]") ?? el } : {}),
      },
    ],
    renderHTML: ({ node }) => {
      const own = { "data-unknown-block": kind, "data-attrs": written(node.attrs), class: "unknown-block", title: inline ? sayOf(kind) : undefined };
      if (inline) return holds ? [tag, own, 0] : [tag, own, "🧩"];
      const note = `🧩 ${sayOf(kind)}`;
      return holds ? [tag, own, ["p", { contenteditable: "false", class: "unknown-block-note" }, note], ["div", { "data-unknown-content": "" }, 0]] : [tag, own, note];
    },
  });
}

const standInMark = (kind: string, attrs: Set<string>): AnyExtension =>
  Mark.create({
    name: kind,
    inclusive: false,
    addAttributes: settings(attrs),
    parseHTML: () => [{ tag: `span[data-unknown-mark="${kind}"]`, getAttrs: readBack }],
    renderHTML: ({ mark }) => ["span", { "data-unknown-mark": kind, "data-attrs": written(mark.attrs) }, 0],
  });

/**
 * A stand-in for each of these kinds. Null when there can't be one: whoever may edit the page can write any name into it, and one
 * that the schema has for a group of blocks would change what the other blocks take.
 */
export function standIns({ nodes, marks }: Foreign, schema: Schema): AnyExtension[] | null {
  const groups = new Set(Object.values(schema.nodes).flatMap((type) => (type.spec.group ?? "").split(" ")));
  if ([...nodes.keys(), ...marks.keys()].some((kind) => !/^[a-z][\w-]{0,99}$/i.test(kind) || groups.has(kind))) return null;
  return [...[...nodes].map(([kind, node]) => standInNode(kind, node)), ...[...marks].map(([kind, attrs]) => standInMark(kind, attrs))];
}

/** The kinds of stand-in in what is pasted or dropped, as HTML, that this editor has none for. */
function unknownIn(html: string, schema: Schema): string[] {
  if (!html.includes("data-unknown-block")) return [];
  const found = new DOMParser().parseFromString(html, "text/html").querySelectorAll("[data-unknown-block]");
  return [...found].map((el) => el.getAttribute("data-unknown-block")!).filter((kind) => !schema.nodes[kind]);
}

/**
 * Pastes and drops nothing that holds a stand-in of another page: this editor would keep only the sentence in its frame, as a text, and
 * a block that was cut out would be gone. A message says so, and how to get it back in the page it comes from.
 */
export const KeepUnknownWhole = Extension.create({
  name: "keepUnknownWhole",
  // Before whoever else takes what is pasted.
  priority: 1000,
  addProseMirrorPlugins() {
    const refuse = (view: EditorView, data: DataTransfer | null) => {
      const kinds = unknownIn(data?.getData("text/html") ?? "", view.state.schema);
      if (!kinds.length) return false;
      // The server takes the blocks of any plugin that are moved to another page, and no others that it doesn't know.
      void showAlert(kinds.every((kind) => PLUGIN_KIND.test(kind)) ? `${t("editor.pasteUnknown")} ${t("editor.pasteUnknownPlugin")}` : t("editor.pasteUnknown"));
      return true;
    };
    return [
      new Plugin({
        key: new PluginKey("keepUnknownWhole"),
        props: { handlePaste: (view, event) => refuse(view, event.clipboardData), handleDrop: (view, event) => refuse(view, event.dataTransfer) },
      }),
    ];
  },
});

/**
 * Takes out of a shared document what fits no page although every kind in it is known, as a list that two people emptied at the same
 * moment. Kept, it would keep everybody from editing the page. Returns whether the document fits now.
 */
export function repair(content: Y.XmlFragment, schema: Schema): boolean {
  content.doc!.transact(() => {
    // Whatever can't be read as a block of this schema is deleted.
    yXmlFragmentToProseMirrorFragment(content, schema);
    if (!content.length) content.push([new Y.XmlElement("paragraph")]);
  });
  return schema.topNodeType.validContent(yXmlFragmentToProseMirrorFragment(content, schema));
}

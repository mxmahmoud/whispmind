/**
 * Where each kind of block may stand in a page, as the editor has it (`group` and `content` of its nodes, apps/web/src/editor): for
 * whoever takes content as JSON. A page that breaks one of these rules can't be shown whole. The editor takes out what doesn't fit,
 * for everybody, or closes the page for changes.
 *
 * apps/web/test/contentPlaces.test.ts holds these rules and the editor together: a new kind of block that isn't an ordinary one, with
 * nothing in it, has to be named here.
 */

/** Kinds that stand in a line of text. */
const INLINE: ReadonlySet<string> = new Set(["text", "hardBreak", "pageLink", "blockMention", "dateMention", "userMention", "mathInline"]);

/** Kinds that have a place of their own. Any other kind that isn't inline stands wherever blocks do. */
const ONLY: Readonly<Record<string, string>> = {
  doc: "around all the rest",
  column: "in columns",
  listItem: "in bulletList or orderedList",
  taskItem: "in taskList",
  tableRow: "in table",
  tableCell: "in tableRow",
  tableHeader: "in tableRow",
  detailsSummary: "in details",
  detailsContent: "in details",
};

interface Holds {
  /** Any blocks, a line of text, plain text, or these kinds alone. */
  of: "blocks" | "line" | "text" | readonly string[];
  /** It needs at least one. */
  some?: true;
  /** The kind it begins with. */
  first?: string;
}

const BLOCKS: Holds = { of: "blocks", some: true };
const ITEM: Holds = { of: "blocks", some: true, first: "paragraph" };
/** What each kind holds. A kind that isn't here holds nothing. */
const HOLDS: Readonly<Record<string, Holds>> = {
  // An empty page has nothing in it.
  doc: { of: "blocks" },
  paragraph: { of: "line" },
  heading: { of: "line" },
  codeBlock: { of: "text" },
  detailsSummary: { of: "text" },
  blockquote: BLOCKS,
  callout: BLOCKS,
  nestedBlock: BLOCKS,
  column: BLOCKS,
  tableCell: BLOCKS,
  tableHeader: BLOCKS,
  detailsContent: BLOCKS,
  listItem: ITEM,
  taskItem: ITEM,
  columns: { of: ["column"], some: true },
  bulletList: { of: ["listItem"], some: true },
  orderedList: { of: ["listItem"], some: true },
  taskList: { of: ["taskItem"], some: true },
  table: { of: ["tableRow"], some: true },
  tableRow: { of: ["tableCell", "tableHeader"] },
  // In this order, and one of each: looked at apart.
  details: { of: ["detailsSummary", "detailsContent"], some: true },
};

const isPlugin = (kind: string) => kind.startsWith("plugin_");
const holdsOf = (kind: string): Holds | undefined => (Object.hasOwn(HOLDS, kind) ? HOLDS[kind] : undefined);

/**
 * The first thing wrong with where these blocks stand, as a sentence for whoever sent them, or null: `children` are the kinds of the
 * blocks that one of the kind `parent` holds, in their order. The blocks of plugins, which aren't known here, are never the reason.
 */
export function placeFault(parent: string, children: readonly string[]): string | null {
  if (isPlugin(parent)) return null;
  const where = parent === "doc" ? "at the root of the page" : `in "${parent}"`;
  const holds = holdsOf(parent);
  for (const child of children) {
    if (isPlugin(child)) continue;
    if (Array.isArray(holds?.of) ? holds.of.includes(child) : holds?.of === "text" && child === "text") continue;
    if (Object.hasOwn(ONLY, child)) return `"${child}" stands only ${ONLY[child]}, not ${where}`;
    if (!holds) return `"${parent}" holds nothing, and "${child}" was in it`;
    if (Array.isArray(holds.of)) return `"${parent}" holds only ${holds.of.join(" or ")}, not "${child}"`;
    if (holds.of === "text") return `"${parent}" holds only plain text, not "${child}"`;
    if (INLINE.has(child) !== (holds.of === "line"))
      return INLINE.has(child) ? `"${child}" stands only in a line of text, such as a paragraph, not ${where}` : `"${parent}" is a line of text and holds no "${child}"`;
  }
  if (parent === "details") {
    const known = children.filter((child) => !isPlugin(child));
    return known.join() === "detailsSummary,detailsContent" ? null : `"details" holds one detailsSummary and then one detailsContent`;
  }
  if (holds?.some && !children.length) return `"${parent}" is empty, and needs at least ${typeof holds.of === "string" ? "one block, such as an empty paragraph" : `one ${holds.of.join(" or ")}`}`;
  if (holds?.first && children[0] !== holds.first && !isPlugin(children[0]!)) return `"${parent}" begins with a ${holds.first}, not with "${children[0]}"`;
  return null;
}

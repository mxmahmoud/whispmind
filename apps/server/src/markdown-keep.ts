import { randomUUID } from "node:crypto";
import { t } from "@whispmind/shared";
import { canonical } from "./canonical.js";
import { prosemirrorToText, type ProseMirrorNode } from "./collab.js";
import type { Db } from "./db/index.js";
import { HttpError } from "./http.js";
import { dateWords, readSentMarkdown } from "./markdown-in.js";
import { toMarkdown, type MarkdownLinks } from "./markdown.js";
import { canReadSynced, inlineSyncedBlocks, SYNCED_NODE } from "./synced-blocks.js";

/**
 * Rewriting a page. Only what differs is written: a block that stays where it is keeps its place in the document, so that people who
 * type in it keep their cursor, and devices that were offline their changes. The editor's JSON says all that a block holds
 * (rewriteFromJson).
 *
 * Markdown doesn't, and a page is rewritten from it without losing what it can't say (`keep` of the routes that replace a page or a
 * section). Whoever rewrites a page has read its Markdown, changed some of it and sends it all. So each block of the page is looked
 * for in the new text, by the Markdown that was read of it:
 * - found, it goes there as it is stored, with its colors, files, columns, mentions and the addresses of its pages;
 * - not found, it was changed or left out. That is fine for a block that Markdown can say in full. One that holds more would lose it:
 *   the rewrite is refused and names it, unless the loss is confirmed;
 * - a block without any Markdown (a chart, a button) can't be in the text. It stays between its neighbours, and the answer names it.
 *   One that stands within another block stays or goes with it, and the refusal says so.
 */
export interface KeepContext {
  db: Db;
  userId: string;
  appUrl: string;
}

/** A block without Markdown, and where it stands in the page. */
export interface HiddenBlock {
  type: string;
  path: number[];
}

/** Root blocks to take out and what to put in their place. */
export interface Splice {
  from: number;
  to: number;
  nodes: ProseMirrorNode[];
}

export interface Rewrite {
  /** In order, and none within another; empty when nothing changes. */
  splices: Splice[];
  /** How many blocks there are now in the place of those given. */
  length: number;
  /** The blocks without Markdown that stayed. */
  hidden: HiddenBlock[];
}

/** The full addresses of files and pages, and dates as links, as they stand in the Markdown that people and agents are given. */
export const addresses = (appUrl: string): MarkdownLinks => ({ file: (id) => `${appUrl}/api/attachments/${id}`, page: (id) => `${appUrl}/page/${id}`, dates: true });

/**
 * The Markdown of a page's content as this person reads it, with the synced blocks written out. Some words in it ("Database",
 * "Drawing") are in the language of the request: a rewrite has to be asked for in the language the page was read in.
 */
export const contentMarkdown = ({ db, userId, appUrl }: KeepContext, content: ProseMirrorNode): string =>
  toMarkdown(inlineSyncedBlocks(db, content, canReadSynced(db, userId)), addresses(appUrl));

/** The same for each of these blocks by itself. `dates`: whether they are links, or words as before 6.7.0. */
export function blocksMarkdown({ db, userId, appUrl }: KeepContext, blocks: readonly ProseMirrorNode[], dates = true): string[] {
  // Written out together: what of the synced blocks is shown depends on all that the page holds of them.
  const apart = { type: "doc", content: blocks.map((block) => ({ type: "doc", content: [block] })) };
  return (inlineSyncedBlocks(db, apart, canReadSynced(db, userId)).content ?? []).map((one) => toMarkdown(one, { ...addresses(appUrl), dates }));
}

/** How often each date stands in a text as words: counted in one go, as a page may have thousands. */
function datesSaid(text: string): Map<string, number> {
  const said = new Map<string, number>();
  for (const [, day, time] of text.matchAll(/(?=(\d{4}-\d{2}-\d{2})( \d{2}:\d{2})?)/g))
    for (const words of time ? [day!, day! + time] : [day!]) said.set(words, (said.get(words) ?? 0) + 1);
  return said;
}
/** The dates in these blocks. */
const datesIn = (nodes: readonly ProseMirrorNode[]): string[] =>
  nodes.flatMap((node) => (node.type === "dateMention" ? [String(node.attrs?.date ?? "")] : datesIn(node.content ?? [])));
const withoutDates = (node: ProseMirrorNode): ProseMirrorNode =>
  node.content ? { ...node, content: node.content.filter(({ type }) => type !== "dateMention").map(withoutDates) } : node;
/** A block whose dates are only what Markdown says of them: each time it is read, a date gets another id. */
const withBareDates = (node: ProseMirrorNode): ProseMirrorNode =>
  node.type === "dateMention" ? { type: node.type, attrs: { date: node.attrs?.date } } : node.content ? { ...node, content: node.content.map(withBareDates) } : node;

/** A line with nothing in it, as people leave them between blocks and at the end of a page. */
const isBlank = (node: ProseMirrorNode): boolean =>
  node.type === "paragraph" && (node.content ?? []).every((child) => child.type === "hardBreak" || (child.type === "text" && !child.text?.trim()));

/** Blocks whose own blocks are looked at one by one. */
const HOLDERS = new Set([
  "columns", "column", "nestedBlock", "blockquote", "callout", "details", "detailsContent",
  "bulletList", "orderedList", "taskList", "listItem", "taskItem", "table", "tableRow", "tableHeader", "tableCell",
]);

/** The blocks of a page that its Markdown says nothing of, also those within others. */
export function hiddenBlocks(content: ProseMirrorNode): HiddenBlock[] {
  const found: HiddenBlock[] = [];
  const somewhere: MarkdownLinks = { file: () => "/", page: () => "/" };
  const visit = (nodes: readonly ProseMirrorNode[], path: number[]) => {
    for (const [index, node] of nodes.entries()) {
      const at = [...path, index];
      if (HOLDERS.has(node.type)) visit(node.content ?? [], at);
      // What a synced block holds is in the Markdown, or that it can't be read.
      else if (node.type !== SYNCED_NODE && node.type !== "detailsSummary" && !isBlank(node) && !toMarkdown(node, somewhere)) found.push({ type: node.type, path: at });
    }
  };
  visit(content.content ?? [], []);
  return found;
}

/**
 * What was read from Markdown, as the page would have it: this server's files by their path, and a link to a page that the page
 * links to already, with that page's title, as that link again. Not in the title of a toggle, which holds text alone.
 */
function asStored(nodes: readonly ProseMirrorNode[], appUrl: string, pageLinks: ReadonlyMap<string, ProseMirrorNode>): ProseMirrorNode[] {
  const [files, pages] = [`${appUrl}/api/attachments/`, `${appUrl}/page/`];
  const own = (address: unknown) => (typeof address === "string" && address.startsWith(files) ? address.slice(appUrl.length) : address);
  const adapt = (node: ProseMirrorNode, parent = ""): ProseMirrorNode => {
    if (node.type === "text") {
      const link = node.marks?.find((mark) => mark.type === "link");
      if (!link) return node;
      const href = String(link.attrs?.href);
      const page = parent !== "detailsSummary" && href.startsWith(pages) ? pageLinks.get(linkKey(href.slice(pages.length), node.text)) : undefined;
      if (page) return page;
      return { ...node, marks: node.marks!.map((mark) => (mark === link ? { ...link, attrs: { ...link.attrs, href: own(href) } } : mark)) };
    }
    return {
      ...node,
      ...(node.type === "image" ? { attrs: { ...node.attrs, src: own(node.attrs?.src) } } : {}),
      ...(node.content ? { content: node.content.map((child) => adapt(child, node.type)) } : {}),
    };
  };
  return nodes.map((node) => adapt(node));
}

const linkKey = (pageId: string, title: unknown) => `${pageId} ${String(title || t("common.untitled"))}`;
/** The links to pages among these blocks, by the page and the title they show. */
function pageLinksIn(nodes: readonly ProseMirrorNode[], found = new Map<string, ProseMirrorNode>()) {
  for (const node of nodes) {
    if (node.type === "pageLink" && typeof node.attrs?.pageId === "string") found.set(linkKey(node.attrs.pageId, node.attrs.title), node);
    pageLinksIn(node.content ?? [], found);
  }
  return found;
}

/** Who changed a block, and the name a link to it goes by: they say nothing of what it holds. */
const ABOUT = new Set(["blockId", "editedBy", "editedByName", "editedAt"]);
/** Attributes with the value they have when they are left out. */
const isDefault = (key: string, value: unknown) =>
  value === null || value === undefined || value === false || value === "" || (value === 1 && ["start", "colspan", "rowspan"].includes(key));

/**
 * What blocks hold besides plain text, one entry for each: a block with its settings, and what each mark is on, all in one. The text
 * itself isn't among it: whoever sends another text means to change it.
 */
function holds(nodes: readonly ProseMirrorNode[], appUrl: string): string[] {
  const entries: string[] = [];
  const marked = new Map<string, string>();
  const own = (value: unknown) => (typeof value === "string" && value.startsWith(`${appUrl}/api/attachments/`) ? value.slice(appUrl.length) : value);
  const visit = (node: ProseMirrorNode) => {
    if (node.type === "text") {
      for (const mark of node.marks ?? []) {
        const kind = canonical([mark.type, mark.type === "link" ? own(mark.attrs?.href) : (mark.attrs?.color ?? null)]);
        // Spaces at the edge of a mark stand outside it in Markdown.
        marked.set(kind, (marked.get(kind) ?? "") + (node.text ?? "").replace(/\s+/g, ""));
      }
      return;
    }
    const isId = (key: string) => key === "id" && node.type === "dateMention";
    const attrs = Object.entries(node.attrs ?? {}).flatMap(([key, value]) => (ABOUT.has(key) || isId(key) || isDefault(key, value) ? [] : [[key, own(value)]]));
    if (attrs.length || !["paragraph", "hardBreak"].includes(node.type)) entries.push(canonical([node.type, Object.fromEntries(attrs) as unknown]));
    node.content?.forEach(visit);
  };
  nodes.forEach(visit);
  return [...entries, ...[...marked].filter(([, text]) => text).map(([kind, text]) => `${kind} ${text}`)];
}

/** Whether something of `before` isn't in `after`. */
function loses(before: readonly string[], after: readonly string[]): boolean {
  const left = new Map<string, number>();
  for (const one of after) left.set(one, (left.get(one) ?? 0) + 1);
  return before.some((one) => {
    const count = left.get(one) ?? 0;
    left.set(one, count - 1);
    return !count;
  });
}

/** How many comparisons looking for the blocks may take. A page that people write takes a few for each block. */
const MAX_COMPARED = 5_000_000;

/**
 * Where each of the old blocks is in a new text: the place of the first of the blocks its Markdown makes (`old`: those of each, as
 * numbers that are the same for the same block), or null. Those at the beginning and at the end that are the same come first, so
 * that one change in a page of equal lines moves nothing. The others are looked for further on from the one before, then from the top.
 */
function findPlaces(old: readonly (readonly number[])[], text: readonly number[]): (number | null)[] {
  const places: (number | null)[] = old.map(() => null);
  const taken = new Uint8Array(text.length);
  let left = MAX_COMPARED;
  const fits = (blocks: readonly number[], at: number) => at >= 0 && at + blocks.length <= text.length && blocks.every((block, i) => left-- > 0 && !taken[at + i] && text[at + i] === block);
  const take = (which: number, at: number) => {
    places[which] = at;
    taken.fill(1, at, at + old[which]!.length);
  };
  let [first, from] = [0, 0];
  for (; first < old.length && old[first]!.length && fits(old[first]!, from); from += old[first++]!.length) take(first, from);
  let [last, to] = [old.length - 1, text.length];
  for (; last > first && old[last]!.length && fits(old[last]!, to - old[last]!.length); last--) take(last, (to -= old[last]!.length));

  const byBlock = new Map<number, { at: number[]; low: number }>();
  text.forEach((block, at) => {
    if (taken[at]) return;
    const known = byBlock.get(block);
    if (known) known.at.push(at);
    else byBlock.set(block, { at: [at], low: 0 });
  });
  for (let which = first; which <= last; which++) {
    const blocks = old[which]!;
    const known = blocks.length ? byBlock.get(blocks[0]!) : undefined;
    if (!known) continue;
    while (known.low < known.at.length && taken[known.at[known.low]!]) known.low++;
    // The first place that isn't before `from`.
    let [low, high] = [known.low, known.at.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (known.at[middle]! < from) low = middle + 1;
      else high = middle;
    }
    let found: number | undefined;
    for (let i = low; found === undefined && i < known.at.length && left > 0; i++) if (fits(blocks, known.at[i]!)) found = known.at[i];
    for (let i = known.low; found === undefined && i < low && left > 0; i++) if (fits(blocks, known.at[i]!)) found = known.at[i];
    if (found === undefined) continue;
    take(which, found);
    from = found + blocks.length;
  }
  return places;
}

/** The longest row of numbers that only grow, among those that aren't null: which of them it is made of, by their place. */
function growing(numbers: readonly (number | null)[]): Set<number> {
  /** For each length, the place of the lowest number that ends such a row. */
  const ends: number[] = [];
  const before: number[] = [];
  numbers.forEach((number, i) => {
    if (number === null) return;
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (numbers[ends[middle]!]! < number) low = middle + 1;
      else high = middle;
    }
    before[i] = low ? ends[low - 1]! : -1;
    ends[low] = i;
  });
  const row = new Set<number>();
  for (let i = ends.at(-1) ?? -1; i >= 0; i = before[i]!) row.add(i);
  return row;
}

/** Gives each text, or the same one, its number. */
function numbering(): (text: string) => number {
  const numbers = new Map<string, number>();
  return (text) => {
    const number = numbers.get(text) ?? numbers.size;
    numbers.set(text, number);
    return number;
  };
}

/**
 * What to write so that `current` becomes `out`: new blocks, and stored ones by their place in `current`. Of the stored ones that are in
 * another order now, as few as can be are made anew.
 */
function splicesOf(current: readonly ProseMirrorNode[], out: readonly (ProseMirrorNode | number)[]): Splice[] {
  const stay = growing(out.map((one) => (typeof one === "number" ? one : null)));
  const splices: Splice[] = [];
  let [from, nodes]: [number, ProseMirrorNode[]] = [0, []];
  const close = (to: number) => {
    if (to > from || nodes.length) splices.push({ from, to, nodes });
    [from, nodes] = [to + 1, []];
  };
  out.forEach((one, i) => {
    if (stay.has(i)) close(one as number);
    else nodes.push(typeof one === "number" ? current[one]! : one);
  });
  close(current.length);
  return splices;
}

/** The blocks as they are once the splices are made, for a page that is written whole. */
export function spliced(current: readonly ProseMirrorNode[], splices: readonly Splice[]): ProseMirrorNode[] {
  let [out, at]: [ProseMirrorNode[], number] = [[], 0];
  for (const { from, to, nodes } of splices) [out, at] = [out.concat(current.slice(at, from), nodes), to];
  return out.concat(current.slice(at));
}

/** A block as it was sent, or is stored, without what the shared document doesn't keep (fillY in collab.ts): to compare the two. */
function asKept({ type, text, attrs, marks, content }: ProseMirrorNode): unknown {
  const set = Object.entries(attrs ?? {}).filter(([, value]) => value !== null && value !== undefined);
  return {
    type,
    text,
    ...(set.length ? { attrs: Object.fromEntries(set) } : {}),
    ...(Array.isArray(marks) && marks.length ? { marks: marks.map((mark) => (mark?.attrs && Object.keys(mark.attrs).length ? mark : { type: mark?.type })) } : {}),
    ...(Array.isArray(content) && content.length ? { content: content.map(asKept) } : {}),
  };
}

/** The ids of the buttons in a block. */
const buttonIds = (node: ProseMirrorNode): unknown[] => [...(node.type === "buttonBlock" ? [node.attrs?.id] : []), ...(node.content ?? []).flatMap(buttonIds)];
/** A block whose buttons have none of these ids: one that has gets a new one. */
const withoutIds = (node: ProseMirrorNode, taken: ReadonlySet<unknown>): ProseMirrorNode => ({
  ...node,
  ...(node.type === "buttonBlock" && taken.has(node.attrs?.id) ? { attrs: { ...node.attrs, id: randomUUID() } } : {}),
  ...(node.content ? { content: node.content.map((child) => withoutIds(child, taken)) } : {}),
});

/** Blocks to add to a page, whose buttons don't have the id of one that is in it: a button is found by its id. */
export function withOwnButtonIds(added: readonly ProseMirrorNode[], page: ProseMirrorNode): ProseMirrorNode[] {
  const taken = new Set(buttonIds(page));
  return added.map((node) => withoutIds(node, taken));
}

/**
 * What to write so that `current`, the blocks of a page, become those that were sent as the editor's JSON: `sent` as they came in, and
 * `checked` the same ones, one for one, as they may be stored (checkContent). A block that came back as it was read stays as it is
 * stored. It is compared as it was sent: checked, a date has another id, and other people's reminders are gone.
 */
export function rewriteFromJson(current: readonly ProseMirrorNode[], sent: readonly ProseMirrorNode[], checked: readonly ProseMirrorNode[]): Rewrite {
  const numberOf = numbering();
  const number = (node: ProseMirrorNode) => numberOf(canonical(asKept(node)));
  const places = findPlaces(current.map((node) => [number(node)]), sent.map(number));
  const out: (ProseMirrorNode | number)[] = [...checked];
  places.forEach((place, stored) => place !== null && (out[place] = stored));
  // A button is found by its id: a changed copy of one that stays needs its own.
  const taken = new Set(places.flatMap((place, stored) => (place === null ? [] : buttonIds(current[stored]!))));
  const next = taken.size ? out.map((one) => (typeof one === "number" ? one : withoutIds(one, taken))) : out;
  return { splices: splicesOf(current, next), length: next.length, hidden: [] };
}

/** How many of the blocks that would lose something the refusal names, and how much it says of each. */
const NAMED = 20;
const PREVIEW = 60;

/** A block that a rewrite would take apart, as the refusal names it. `hidden`: how many blocks without Markdown it holds, by their type. */
interface LostBlock {
  type: string;
  preview: string;
  hidden?: Record<string, number>;
}

function lostBlock(node: ProseMirrorNode, markdown: string): LostBlock {
  const hidden: Record<string, number> = {};
  for (const { type } of hiddenBlocks({ type: "doc", content: [node] })) hidden[type] = (hidden[type] ?? 0) + 1;
  const preview = [...markdown.slice(0, 10 * PREVIEW).replace(/\s+/g, " ")].slice(0, PREVIEW).join("");
  return { type: node.type, preview, ...(Object.keys(hidden).length ? { hidden } : {}) };
}

/** `columns ("Left Right", with 1 chart)` */
function lostName({ type, preview, hidden }: LostBlock): string {
  const within = hidden && `with ${Object.entries(hidden).map(([kind, count]) => `${count} ${kind}`).join(", ")}`;
  const said = [preview && `"${preview}"`, within].filter(Boolean).join(", ");
  return said ? `${type} (${said})` : type;
}

/**
 * What to write so that `current`, some blocks at the root of a page, become what a new Markdown text says (`text`: as it was read by
 * parseSentMarkdown). Throws `content_loss` when a block would lose what Markdown can't say, unless `confirmLoss`.
 */
export function rewriteBlocks(ctx: KeepContext, current: readonly ProseMirrorNode[], text: ProseMirrorNode, confirmLoss = false): Rewrite {
  const pageLinks = pageLinksIn(current);
  const next = asStored(text.content ?? [], ctx.appUrl, pageLinks);
  const number = numbering();
  const numberOf = (node: ProseMirrorNode) => number(canonical(withBareDates(node)));

  const markdown = blocksMarkdown(ctx, current);
  // Whoever read the page before 6.7.0, or keeps such a text, has its dates as words.
  const inWords = datesIn(current).length ? blocksMarkdown(ctx, current, false) : markdown;
  /** The places of the blocks that the Markdown shows, and what it makes of each. */
  const shown = current.flatMap((node, i) => (markdown[i] && !isBlank(node) ? [i] : []));
  const numbers = next.map(numberOf);
  const sent = new Set(numbers);
  const read = (text: string) => asStored(readSentMarkdown(text).content ?? [], ctx.appUrl, pageLinks);
  const makes = shown.map((i) => {
    const nodes = read(markdown[i]!);
    if (markdown[i] === inWords[i] || nodes.every((node) => sent.has(numberOf(node)))) return nodes;
    const before = read(inWords[i]!);
    return before.every((node) => sent.has(numberOf(node))) ? before : nodes;
  });
  const places = findPlaces(makes.map((nodes) => nodes.map(numberOf)), numbers);

  // A date that comes back as words alone, in a text that was changed, would be no date any more. Words that were there before don't count.
  const dates = new Set(datesIn(next));
  const [had, has] = [current, next].map((nodes) => datesSaid(inWords === markdown ? "" : nodes.map((node) => prosemirrorToText(withoutDates(node))).join("\n"))) as [Map<string, number>, Map<string, number>];
  const times = (text: Map<string, number>, date: string) => text.get(dateWords(date)) ?? 0;
  const unsaid = (node: ProseMirrorNode) => datesIn([node]).some((date) => !dates.has(date) && times(has, date) > times(had, date));
  const lost = shown.filter((i, k) => places[k] === null && (loses(holds([current[i]!], ctx.appUrl), holds(makes[k]!, ctx.appUrl)) || unsaid(current[i]!)));
  if (lost.length && !confirmLoss) {
    const blocks = lost.slice(0, NAMED).map((i) => lostBlock(current[i]!, markdown[i]!));
    const more = lost.length > NAMED ? `, and ${lost.length - NAMED} more` : "";
    const within = blocks.some((block) => block.hidden) ? " What they hold without any Markdown would be deleted with them." : "";
    const asDates = lost.some((i) => unsaid(current[i]!)) ? " A date is written as a link, [2027-01-08 09:00](date:2027-01-08T09:00): as words it would be no date any more." : "";
    throw new HttpError(409, "content_loss", `Markdown can't write these blocks, and they would be lost or changed: ${blocks.map(lostName).join(", ")}${more}. Nothing was written.${within}${asDates} Keep their Markdown exactly as it was read, or send confirmLoss: true.`, { blocks, total: lost.length });
  }

  /** What stands at each place of the new text, or right before it: a stored block by its place in `current`. */
  const at = new Map<number, { stored: number; length: number }>();
  shown.forEach((stored, k) => places[k] !== null && at.set(places[k]!, { stored, length: makes[k]!.length }));
  const before = placeOthers(current, shown, makes.map((nodes) => nodes.length), places, next.length);
  const out: (ProseMirrorNode | number)[] = [];
  for (let i = 0; i <= next.length; ) {
    // One at a time: a call takes only so many arguments, and a page may hold more empty lines.
    for (const one of before.get(i) ?? []) out.push(one);
    const block = at.get(i);
    if (block) out.push(block.stored);
    else if (i < next.length) out.push(next[i]!);
    i += block?.length ?? 1;
  }

  const hidden = out.flatMap((one, i) => (typeof one === "number" && !markdown[one] && !isBlank(current[one]!) ? [{ type: current[one]!.type, path: [i] }] : []));
  return { splices: splicesOf(current, out), length: out.length, hidden };
}

/**
 * Where the blocks go that the new text says nothing of: empty lines, and blocks without Markdown. Those between two others stay
 * beside the one after them, or the one before; where both are gone, as many blocks further on as before. Gives which of them come
 * right before each place of the new text.
 */
function placeOthers(current: readonly ProseMirrorNode[], shown: readonly number[], lengths: readonly number[], places: readonly (number | null)[], end: number): Map<number, number[]> {
  const before = new Map<number, number[]>();
  const put = (place: number, which: readonly number[]) => {
    const there = before.get(place) ?? [];
    for (const one of which) there.push(one);
    before.set(place, there);
  };
  /** For each place within a block that makes several of the new text's: where that one ends. Nothing goes in between. */
  const past = new Map<number, number>();
  places.forEach((place, k) => {
    for (let i = 1; place !== null && i < lengths[k]!; i++) past.set(place + i, place + lengths[k]!);
  });
  const inOrder = growing(places);
  /** For each of the shown blocks and the end, the nearest place in order from there on. */
  const nextInOrder: number[] = Array(shown.length + 1).fill(end) as number[];
  for (let k = shown.length - 1; k >= 0; k--) nextInOrder[k] = inOrder.has(k) ? places[k]! : nextInOrder[k + 1]!;
  /** Where the last one in order ends, and how many blocks came after it. */
  let [passed, since] = [0, 0];
  const further = (k: number) => {
    const place = Math.min(passed + since, nextInOrder[k]!);
    return past.get(place) ?? place;
  };
  for (let k = 0; k <= shown.length; k++) {
    const between = Array.from({ length: (shown[k] ?? current.length) - (shown[k - 1] ?? -1) - 1 }, (_, i) => (shown[k - 1] ?? -1) + 1 + i);
    const place = (which: number, after: boolean) => (places[which] === null || places[which] === undefined ? null : places[which]! + (after ? lengths[which]! : 0));
    if (between.length) {
      const isHidden = (i: number) => !isBlank(current[i]!);
      const lines = between.length - (between.map(isHidden).lastIndexOf(true) + 1);
      const beside = (inOrder.has(k) ? place(k, false) : null) ?? (inOrder.has(k - 1) ? place(k - 1, true) : null) ?? place(k, false) ?? place(k - 1, true);
      if (k === shown.length) {
        // The empty lines at the end stay the last ones: people go on typing there.
        put(beside ?? further(k), between.slice(0, between.length - lines));
        put(end, between.slice(between.length - lines));
      } else put(beside ?? further(k), beside === null ? between.filter(isHidden) : between);
    }
    if (inOrder.has(k)) [passed, since] = [places[k]! + lengths[k]!, 0];
    else since++;
  }
  return before;
}

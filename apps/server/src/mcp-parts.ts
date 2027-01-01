import { z } from "zod";
import type { PageHeading } from "@whispmind/shared";
import { HEADING_MAX } from "./routes/page-sections.js";

/**
 * Long pages and large spaces in parts, for the tools of the MCP server: what a client takes from a tool at once has an end (about 150,000
 * characters on claude.ai), and what goes beyond it is lost as a whole.
 */

/** How many characters of a page are given at once, and how many may be asked for: as many as the writing tools take. */
export const READ_AT_ONCE = { usual: 100_000, most: 2_000_000 };
/** How many of its headings come with the first part of a page that nobody asked for in parts, and how many characters of them. */
const HEADINGS_ALONG = { most: 200, chars: 20_000 };

export const partArguments = {
  outline: z.boolean().optional().describe("Only its headings, each with the offset where it stands."),
  heading: z.string().trim().min(1).max(HEADING_MAX).optional().describe("Only what stands under this top-level heading, by its exact text."),
  offset: z.number().int().min(0).optional().describe("nextOffset of the last answer."),
  maxChars: z.number().int().min(1).max(READ_AT_ONCE.most).optional().describe(`Default ${READ_AT_ONCE.usual}.`),
};
export type PartAsked = { [K in keyof typeof partArguments]?: z.infer<(typeof partArguments)[K]> };

/** What is given of a text, and what an agent has to know to go on: nothing when it is the whole, and nobody asked for a part. */
export interface Part {
  text: string;
  /** Whether all of the page is given. */
  whole: boolean;
  /** Whether it begins at the beginning. */
  first: boolean;
  about: Record<string, unknown>;
}

/** Where a part ends that begins at `from`: behind a line, unless that leaves half of it, and never within a character. */
function endOf(text: string, from: number, most: number): number {
  const end = Math.min(text.length, from + most);
  if (end === text.length) return end;
  const line = text.lastIndexOf("\n", end - 1) + 1;
  if (line > from + most / 2) return line;
  return end > from + 1 && /[\ud800-\udbff]/.test(text[end - 1]!) ? end - 1 : end;
}

/** Headings as they are told: as many as there is room for, and of one that is longer than any that can be asked for, its beginning. */
function headingsTold(headings: readonly PageHeading[], { most, chars }: { most: number; chars: number }): PageHeading[] {
  const told: PageHeading[] = [];
  for (const heading of headings.slice(0, most)) {
    const text = heading.text.slice(0, HEADING_MAX);
    if ((chars -= JSON.stringify({ ...heading, text }).length + 1) < 0) break;
    told.push({ ...heading, text });
  }
  return told;
}

/**
 * The part that is asked for of `text`, the Markdown of a page or of what stands under one of its headings. `headings` gives those of a
 * page, for its outline or for a page too long to be given at once. Null for an offset behind its end.
 */
export async function partOf(text: string, { outline, heading, offset, maxChars }: PartAsked, headings: () => PageHeading[] | Promise<PageHeading[]>): Promise<Part | null> {
  const totalChars = text.length;
  const from = offset ?? 0;
  if (outline) {
    const all = (await headings()).filter((heading) => heading.offset >= from);
    const told = headingsTold(all, { most: Infinity, chars: READ_AT_ONCE.usual });
    return { text: "", whole: false, first: false, about: { totalChars, headings: told, ...(told.length < all.length ? { moreHeadings: all.length - told.length, nextOffset: all[told.length]!.offset } : {}) } };
  }
  if (from && from >= totalChars) return null;
  const to = endOf(text, from, maxChars ?? READ_AT_ONCE.usual);
  const all = from === 0 && to === totalChars;
  const asked = offset !== undefined || maxChars !== undefined;
  const found = all || from || asked || heading !== undefined ? [] : await headings();
  const told = headingsTold(found, HEADINGS_ALONG);
  return {
    text: text.slice(from, to),
    whole: all && heading === undefined,
    first: from === 0,
    about: {
      ...(heading === undefined ? {} : { heading }),
      ...(all && !asked ? {} : { offset: from, nextOffset: to < totalChars ? to : null, totalChars }),
      ...(found.length ? { headings: told, ...(told.length < found.length ? { moreHeadings: found.length - told.length } : {}) } : {}),
    },
  };
}

/** How many pages of a space are listed at once: when nobody says how many, only a space with more than `whole` comes in parts. */
export const PAGES_AT_ONCE = { usual: 500, whole: 1_000 };

interface InTree { id: string; parentId: string | null }
/**
 * The pages below one, or of a whole space (null), each followed by those below it, in their order. With `depth`, those further down are
 * only counted, at the page they are below of (`below`).
 */
export function treeBelow<T extends InTree>(pages: readonly T[], parentId: string | null, depth = Infinity): { page: T; below: number }[] {
  const listed = new Set(pages.map((page) => page.id));
  const children = new Map<string | null, T[]>();
  // A page below one that isn't in the list (the person's home page isn't) stands at the top.
  for (const page of pages) {
    const parent = page.parentId !== null && page.parentId !== parentId && !listed.has(page.parentId) ? null : page.parentId;
    const siblings = children.get(parent);
    if (siblings) siblings.push(page);
    else children.set(parent, [page]);
  }
  const found: { page: T; below: number }[] = [];
  const seen = new Set<string>();
  // Without calls of itself: pages may be nested deeper than a function can be.
  const open = (children.get(parentId) ?? []).map((page) => ({ page, level: 1, top: undefined as { below: number } | undefined })).reverse();
  while (open.length) {
    const { page, level, top } = open.pop()!;
    if (seen.has(page.id)) continue;
    seen.add(page.id);
    const entry = { page, below: 0 };
    if (top) top.below++;
    else found.push(entry);
    const under = children.get(page.id) ?? [];
    for (let i = under.length - 1; i >= 0; i--) open.push({ page: under[i]!, level: level + 1, top: top ?? (level >= depth ? entry : undefined) });
  }
  return found;
}

/** Some entries of a list, and where to go on. */
export function listPart<T>(all: readonly T[], offset = 0, limit: number): { entries: T[]; total: number; nextOffset: number | null } {
  const entries = all.slice(offset, offset + limit);
  return { entries, total: all.length, nextOffset: offset + entries.length < all.length && entries.length ? offset + entries.length : null };
}

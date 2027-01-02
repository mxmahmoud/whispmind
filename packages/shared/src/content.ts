/**
 * Which kinds of block a page can hold, as a number: apps and servers of different versions tell each other what they know.
 *
 * An editor can't keep in a page what it doesn't know. The one of 6.2.5 and older deletes such a block for everybody, and one that
 * draws it as a stand-in still isn't made to change it. So an app says what it knows as it opens a page for live editing
 * and as it syncs a space, and gets no page that needs more (apps/server/src/collab.ts, routes/sync.ts). A page that needs
 * nothing new goes on opening in an older tab, and an older desktop app goes on syncing a space without such pages.
 *
 * Raise it with every new kind of block, and name the kind in SINCE. A new mark, or a new setting of a block there is already, is
 * lost in an older editor as well, as soon as somebody writes there: nothing looks for those in a page yet, so whoever adds
 * one that must not get lost has to teach that to content-version.ts first.
 *
 * 1: 6.2.5 and older, which say nothing.
 * 2: blocks indented under another one (nestedBlock). The original counts its versions the same way.
 * 3: a reference to a block in a text (blockMention), by the name and the number it has in the original.
 */
export const CONTENT_VERSION = 3;

const SINCE: Readonly<Record<string, number>> = { nestedBlock: 2, blockMention: 3 };
/** The kinds that not every app knows, for whoever looks for them in stored pages. */
export const NEWER_KINDS = Object.keys(SINCE);

/** The version that an app needs for a block of this kind. */
export const contentVersionOfKind = (kind: string): number => (Object.hasOwn(SINCE, kind) ? SINCE[kind]! : 1);

/** The version that an app or a server says it knows. */
export function readContentVersion(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Why live editing doesn't open a page for an app: it holds a kind of block that this app doesn't know. */
export const APP_OUTDATED = "app_outdated";

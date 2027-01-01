import { z } from "zod";
import type { PdfHighlightRef } from "./pdf.js";

/**
 * Comments on pages. A thread is about a passage of the page (its anchor, two Yjs relative positions that follow the
 * text as it is edited) or about the whole page. A comment's body is plain text where `<@userId>` mentions someone.
 */
export interface CommentInfo {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  body: string;
  createdAt: string;
  editedAt: string | null;
  /** The app or agent (the name of its token) that wrote the text; null for one written in the app. */
  agent: string | null;
}

export interface CommentThread {
  id: string;
  pageId: string;
  /** Where the passage starts and ends, as encoded Yjs relative positions (base64). Null for the whole page. */
  anchor: { start: string; end: string } | null;
  /** The passage as it was when the thread started. */
  quote: string;
  /** The thread was started from a highlight in an attached PDF (null once the highlight is deleted). */
  pdf?: PdfHighlightRef | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  /** The app or agent (the name of its token) that resolved it for that person; null when they did in the app. */
  resolvedByAgent: string | null;
  comments: CommentInfo[];
}

/**
 * Notices about a page that are not mentions: "automation" for those an automation or a button sends, "system" for
 * those Whispmind sends itself (an automation paused after repeated errors, for example).
 */
export const NOTICE_KINDS = ["automation", "system"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** A mention, a reply or a notice that concerns the user. */
export interface CommentNotification {
  id: string;
  /** A mention or a reply in comments, a mention in the page itself, or a notice about the page. */
  kind: "mention" | "reply" | "page_mention" | NoticeKind;
  /** Null for a routine's notice, which is about no page. */
  pageId: string | null;
  /**
   * Where it opens when there is no page: "/routines/<id>?tab=history" for the routine's owner, with "&run=<id>" when it
   * says that a run failed. Null for a notice a personal routine sent to someone else: then it is not a link.
   */
  link?: string | null;
  pageTitle: string;
  pageIcon: string | null;
  /** Null for a mention in the page and for a notice. */
  threadId: string | null;
  /** Who wrote the comment or the mention; for a notice, the person whose change led to it, if any. */
  actorName: string;
  /** The heading of a notice. Null for a mention in a page; absent for comments. */
  title?: string | null;
  /** The comment's text, mentions written as names; for a notice, its text. */
  excerpt: string;
  createdAt: string;
  read: boolean;
}

const body = z.string().trim().min(1).max(10_000);
const position = z.string().min(1).max(2000);

export const createThreadInput = z.object({
  body,
  anchor: z.object({ start: position, end: position }).nullable().default(null),
  quote: z.string().max(1000).default(""),
  /** A highlight in a PDF attached to the page, which the thread is about (its quote is the highlighted words). */
  pdfHighlight: z.string().regex(/^[A-Za-z0-9-]{1,64}$/).optional(),
});
export const commentBodyInput = z.object({ body });
export const resolveThreadInput = z.object({ resolved: z.boolean() });

const MENTION = /<@([A-Za-z0-9-]{1,64})>/g;

/** The ids of the people a comment mentions. */
export function commentMentions(text: string): string[] {
  return [...new Set([...text.matchAll(MENTION)].map((m) => m[1]!))];
}

/** A comment's text with mentions written as "@Name". */
export function commentPlainText(text: string, nameOf: (userId: string) => string | undefined): string {
  return text.replace(MENTION, (_, id: string) => `@${nameOf(id) ?? "?"}`);
}

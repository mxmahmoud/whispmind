import { z } from "zod";
import { t } from "./i18n/index.js";

/**
 * Highlights on an attached PDF. A highlight covers words of one page of the file; its rectangles are fractions of
 * the page's width and height (0 to 1), so that they land on the same words at any zoom. A highlight may start a
 * comment thread on the page where the file shows, and be quoted in another page.
 *
 * The words of a highlight are those the person who made it sent: the server does not read them from the file.
 */
export const PDF_HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink"] as const;
export type PdfHighlightColor = (typeof PDF_HIGHLIGHT_COLORS)[number];

/** Highlights a file can have, and highlights one person can make in a file. */
export const PDF_HIGHLIGHTS_PER_FILE = 2000;
export const PDF_HIGHLIGHTS_PER_PERSON = 500;
/**
 * Highlighted areas (rectangles) a file, and one page of it, can have in all: what every reader of the file loads and
 * draws stays bounded, however the highlights are made.
 */
export const PDF_AREAS_PER_FILE = 20_000;
export const PDF_AREAS_PER_PAGE = 2000;
/** Rectangles of one highlight (about one per line: longer selections are drawn with fewer, larger ones). */
export const PDF_HIGHLIGHT_RECTS = 50;
/** Characters of the words of a highlight, as many as a comment thread quotes. */
export const PDF_HIGHLIGHT_TEXT = 1000;

export interface PdfRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfHighlight {
  id: string;
  attachmentId: string;
  /** Page of the file, from 1. */
  page: number;
  rects: PdfRect[];
  /** The words highlighted. */
  text: string;
  color: PdfHighlightColor;
  /** The comment thread it started, on the page where the file shows (PdfDocumentInfo.pageId). */
  threadId: string | null;
  authorId: string | null;
  authorName: string;
  createdAt: string;
  /** The reader may change its colour or delete it (its author, or an editor of the page). */
  canEdit: boolean;
}

/** An attached PDF, as the viewer needs it. */
export interface PdfDocumentInfo {
  attachmentId: string;
  /**
   * The page where the file shows: comments on its highlights go there, and links to them open it. The page it is
   * attached to or, for a file in a synced block, the page the block lives in.
   */
  pageId: string;
  filename: string;
  size: number;
  url: string;
  /** The reader may highlight (commenter and up). */
  canAnnotate: boolean;
  /** The reader may rename the file (an editor of the page it is attached to, unless that page is locked). */
  canRename: boolean;
  highlights: PdfHighlight[];
}

/** What a comment thread started from a highlight shows of it. */
export interface PdfHighlightRef {
  highlightId: string;
  attachmentId: string;
  filename: string;
  page: number;
}

// Rounding on the way (four decimals) may take a rectangle that ends on the page's edge a hair past it.
const EDGE = 1e-6;
const fraction = z.number().min(0).max(1);
const round = (n: number) => Math.round(n * 10_000) / 10_000;
/** A rectangle inside the page, kept to four decimals (a ten-thousandth of the page), and still inside once rounded. */
const rect = z
  .object({ x: fraction, y: fraction, w: fraction, h: fraction })
  .refine((r) => r.x + r.w <= 1 + EDGE && r.y + r.h <= 1 + EDGE, { error: () => t("pdf.rectOffPage") })
  .transform((r): PdfRect => {
    const x = round(r.x);
    const y = round(r.y);
    return { x, y, w: Math.min(round(r.w), round(1 - x)), h: Math.min(round(r.h), round(1 - y)) };
  });

// Control characters have no place in words read from a page (the viewer sends them on one line).
const CONTROL = /\p{Cc}/u;

export const createPdfHighlightInput = z.object({
  page: z.number().int().min(1).max(100_000),
  rects: z.array(rect).min(1).max(PDF_HIGHLIGHT_RECTS),
  text: z
    .string()
    .trim()
    .min(1)
    .max(PDF_HIGHLIGHT_TEXT)
    .refine((s) => !CONTROL.test(s), { error: () => t("error.invalidInput") }),
  color: z.enum(PDF_HIGHLIGHT_COLORS).default("yellow"),
});
export type CreatePdfHighlightInput = z.input<typeof createPdfHighlightInput>;

export const updatePdfHighlightInput = z.object({ color: z.enum(PDF_HIGHLIGHT_COLORS) });

export const quotePdfHighlightInput = z.object({ pageId: z.string().min(1).max(64) });

/**
 * Where the PDF reader (pdf.js) reads an attached PDF: from this server even when downloads go straight to a bucket
 * (FILES_S3_REDIRECT), as a script of the page can't read a file from another site that doesn't allow it.
 */
export function pdfFileUrl(attachmentId: string): string {
  return `/api/attachments/${encodeURIComponent(attachmentId)}?noredirect`;
}

/** Where a highlight opens: the page the file is in, with the viewer on that highlight. */
export function pdfHighlightPath(pageId: string, attachmentId: string, highlightId: string): string {
  return `/page/${encodeURIComponent(pageId)}?pdf=${encodeURIComponent(attachmentId)}&hl=${encodeURIComponent(highlightId)}`;
}

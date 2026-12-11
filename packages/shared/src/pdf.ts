import { z } from "zod";
import { t } from "./i18n/index.js";

/**
 * Highlights on an attached PDF. A highlight covers words of one page of the file; its rectangles are fractions of
 * the page's width and height (0 to 1), so that they land on the same words at any zoom. A highlight may start a
 * comment thread on the page the file is attached to, and be quoted in another page.
 *
 * The words of a highlight are those the person who made it sent: the server does not read them from the file.
 */
export const PDF_HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink"] as const;
export type PdfHighlightColor = (typeof PDF_HIGHLIGHT_COLORS)[number];

/** Highlights a file can have, and highlights one person can make in a file. */
export const PDF_HIGHLIGHTS_PER_FILE = 2000;
export const PDF_HIGHLIGHTS_PER_PERSON = 500;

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
  /** The comment thread it started, on the page the file is attached to. */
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
  /** The page the file is attached to: comments on its highlights go there. */
  pageId: string;
  filename: string;
  size: number;
  url: string;
  /** The reader may highlight (commenter and up). */
  canAnnotate: boolean;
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
const rect = z
  .object({ x: fraction, y: fraction, w: fraction, h: fraction })
  .refine((r) => r.x + r.w <= 1 + EDGE && r.y + r.h <= 1 + EDGE, { error: () => t("pdf.rectOffPage") });

export const createPdfHighlightInput = z.object({
  page: z.number().int().min(1).max(100_000),
  rects: z.array(rect).min(1).max(200),
  text: z.string().trim().min(1).max(5000),
  color: z.enum(PDF_HIGHLIGHT_COLORS).default("yellow"),
});
export type CreatePdfHighlightInput = z.input<typeof createPdfHighlightInput>;

export const updatePdfHighlightInput = z.object({ color: z.enum(PDF_HIGHLIGHT_COLORS) });

export const quotePdfHighlightInput = z.object({ pageId: z.string().min(1).max(64) });

/** Where a highlight opens: the page the file is in, with the viewer on that highlight. */
export function pdfHighlightPath(pageId: string, attachmentId: string, highlightId: string): string {
  return `/page/${encodeURIComponent(pageId)}?pdf=${encodeURIComponent(attachmentId)}&hl=${encodeURIComponent(highlightId)}`;
}

import { PDF_HIGHLIGHT_RECTS, PDF_HIGHLIGHT_TEXT, type PdfRect } from "@whispmind/shared";

type Box = { left: number; top: number; width: number; height: number };

const round = (n: number) => Math.round(n * 10_000) / 10_000;

// The most pixels a page's canvas gets (16 million, the most some phones draw on one canvas), and its longest side
// (past it, some browsers draw nothing): a page beyond them is drawn less sharp rather than not at all.
export const MAX_CANVAS_PIXELS = 16_000_000;
export const MAX_CANVAS_SIDE = 16_384;

/**
 * Canvas pixels per CSS pixel for a page of this size on screen: the screen's own density (up to 3), lowered as much
 * as the page's area and its longest side need, whatever its shape.
 */
export function canvasDensity(width: number, height: number, devicePixelRatio: number): number {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return Math.min(devicePixelRatio || 1, 3, Math.sqrt(MAX_CANVAS_PIXELS / (w * h)), MAX_CANVAS_SIDE / Math.max(w, h));
}

/**
 * The rectangles of a text selection on one page of a PDF, as fractions of the page's box: clipped to the page, the
 * pieces of a same line joined, the empty ones dropped. The browser gives a rectangle per text run and sometimes one
 * for a whole line on top, so a rectangle inside another one is dropped too. A selection of more lines than a
 * highlight may have rectangles (`max`) is drawn with fewer, larger ones: consecutive lines together.
 */
export function selectionToPageRects(rects: Box[], page: Box, max = PDF_HIGHLIGHT_RECTS): PdfRect[] {
  if (!page.width || !page.height) return [];
  const clipped: PdfRect[] = [];
  for (const r of rects) {
    const left = Math.max(r.left, page.left);
    const top = Math.max(r.top, page.top);
    const right = Math.min(r.left + r.width, page.left + page.width);
    const bottom = Math.min(r.top + r.height, page.top + page.height);
    if (right - left < 1 || bottom - top < 1) continue;
    clipped.push({ x: (left - page.left) / page.width, y: (top - page.top) / page.height, w: (right - left) / page.width, h: (bottom - top) / page.height });
  }
  const inside = (a: PdfRect, b: PdfRect) =>
    a !== b && a.x >= b.x - 1e-4 && a.y >= b.y - 1e-4 && a.x + a.w <= b.x + b.w + 1e-4 && a.y + a.h <= b.y + b.h + 1e-4;
  const kept = clipped.filter((r, i) => !clipped.some((o, j) => inside(r, o) && !(inside(o, r) && j > i)));

  // Pieces on the same line (mostly overlapping vertically) and touching or close are one rectangle.
  kept.sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: PdfRect[] = [];
  for (const r of kept) {
    const last = lines[lines.length - 1];
    const overlap = last ? Math.min(last.y + last.h, r.y + r.h) - Math.max(last.y, r.y) : 0;
    const sameLine = last && overlap > 0.5 * Math.min(last.h, r.h);
    const gap = last ? r.x - (last.x + last.w) : 0;
    if (last && sameLine && gap < Math.max(last.h, r.h) * 1.5) {
      const x = Math.min(last.x, r.x);
      const y = Math.min(last.y, r.y);
      last.w = Math.max(last.x + last.w, r.x + r.w) - x;
      last.h = Math.max(last.y + last.h, r.y + r.h) - y;
      last.x = x;
      last.y = y;
    } else lines.push({ ...r });
  }
  const per = Math.ceil(lines.length / Math.max(1, max));
  const boxes = per > 1 ? Array.from({ length: Math.ceil(lines.length / per) }, (_, i) => around(lines.slice(i * per, (i + 1) * per))) : lines;
  // Rounded, and still inside the page once rounded (the server refuses a rectangle that goes past it).
  return boxes.map((r) => {
    const x = round(r.x);
    const y = round(r.y);
    return { x, y, w: Math.min(round(r.w), round(1 - x)), h: Math.min(round(r.h), round(1 - y)) };
  });
}

/** The smallest rectangle around these. */
function around(rects: PdfRect[]): PdfRect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

/**
 * The words of a selection on one line, without the spaces, breaks and control characters PDFs scatter in their
 * text; past `max` characters (as many as a highlight keeps), cut with an ellipsis.
 */
export function cleanSelectedText(text: string, max = PDF_HIGHLIGHT_TEXT): string {
  const clean = text
    .replace(/\u00ad\n?/g, "")
    .replace(/\s+/g, " ")
    .replace(/\p{Cc}/gu, "")
    .trim();
  if (clean.length <= max) return clean;
  // Not in the middle of a character written with two code units.
  return (
    clean
      .slice(0, max - 1)
      .replace(/[\ud800-\udbff]$/, "")
      .trimEnd() + "…"
  );
}

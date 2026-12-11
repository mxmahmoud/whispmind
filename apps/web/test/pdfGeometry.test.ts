import { describe, expect, it } from "vitest";
import { attachmentIdFromUrl, isPdfFile, isPlainId, PDF_HIGHLIGHT_RECTS, PDF_HIGHLIGHT_TEXT, pdfHighlightPath, plainFileName } from "@whispmind/shared";
import { cleanSelectedText, selectionToPageRects } from "../src/pdf/geometry";
import { onOpenPdf, openPdfViewer, type PdfOpenRequest } from "../src/pdf/open";

const PAGE = { left: 100, top: 50, width: 600, height: 800 };

describe("PDF selections", () => {
  it("become fractions of the page, the pieces of a line joined", () => {
    const rects = selectionToPageRects(
      [
        // Two runs of the first line, a little apart, then the second line.
        { left: 160, top: 210, width: 120, height: 16 },
        { left: 284, top: 211, width: 200, height: 15 },
        { left: 160, top: 230, width: 90, height: 16 },
      ],
      PAGE,
    );
    expect(rects).toEqual([
      { x: 0.1, y: 0.2, w: 0.54, h: 0.02 },
      { x: 0.1, y: 0.225, w: 0.15, h: 0.02 },
    ]);
  });

  it("drop what is off the page, empty or inside another rectangle", () => {
    const rects = selectionToPageRects(
      [
        { left: 0, top: 0, width: 50, height: 20 }, // beside the page
        { left: 650, top: 100, width: 200, height: 20 }, // half off
        { left: 300, top: 300, width: 0, height: 20 }, // empty
        { left: 400, top: 400, width: 100, height: 20 },
        { left: 420, top: 402, width: 30, height: 10 }, // inside the one above
      ],
      PAGE,
    );
    expect(rects).toEqual([
      { x: 0.9167, y: 0.0625, w: 0.0833, h: 0.025 },
      { x: 0.5, y: 0.4375, w: 0.1667, h: 0.025 },
    ]);
  });

  it("stay inside the page once rounded", () => {
    // Selections that run to the page's right and bottom edges, from anywhere: rounding never takes them past it.
    for (let from = 0; from < 590; from += 0.37) {
      const [r] = selectionToPageRects([{ left: PAGE.left + from, top: PAGE.top + from, width: 1000, height: 1000 }], PAGE);
      expect(r!.x + r!.w).toBeLessThanOrEqual(1 + 1e-9);
      expect(r!.y + r!.h).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it("keep the words, not the breaks and soft hyphens of the file", () => {
    expect(cleanSelectedText("  Le montant du\nloyer est révi\u00ad\nsable  ")).toBe("Le montant du loyer est révisable");
  });

  it("keep no control characters, and as many words as a highlight may have", () => {
    expect(cleanSelectedText("Loyer\u0000 de\u001b mars\u0007")).toBe("Loyer de mars");
    expect(cleanSelectedText("a".repeat(PDF_HIGHLIGHT_TEXT))).toHaveLength(PDF_HIGHLIGHT_TEXT);
    const cut = cleanSelectedText("mot ".repeat(PDF_HIGHLIGHT_TEXT));
    expect(cut.length).toBeLessThanOrEqual(PDF_HIGHLIGHT_TEXT);
    expect(cut.endsWith("…")).toBe(true);
    // Never half of a character written with two code units.
    const emoji = cleanSelectedText("😀".repeat(PDF_HIGHLIGHT_TEXT));
    expect(emoji.length).toBeLessThanOrEqual(PDF_HIGHLIGHT_TEXT);
    expect(emoji.endsWith("😀…")).toBe(true);
  });

  it("draw a long selection with as many rectangles as a highlight may have, around the same lines", () => {
    const lines = Array.from({ length: 3 * PDF_HIGHLIGHT_RECTS + 1 }, (_, i) => ({ left: 160, top: 60 + i * 5, width: 300 + (i % 7) * 10, height: 4 }));
    const rects = selectionToPageRects(lines, PAGE);
    expect(rects.length).toBeLessThanOrEqual(PDF_HIGHLIGHT_RECTS);
    expect(rects.length).toBeGreaterThan(PDF_HIGHLIGHT_RECTS / 2);
    expect(rects[0]).toMatchObject({ x: 0.1, y: 0.0125 });
    const last = rects[rects.length - 1]!;
    expect(last.y + last.h).toBeCloseTo((60 + 3 * PDF_HIGHLIGHT_RECTS * 5 + 4 - PAGE.top) / PAGE.height, 3);
    for (const r of rects) {
      expect(r.x + r.w).toBeLessThanOrEqual(1);
      expect(r.y + r.h).toBeLessThanOrEqual(1);
    }
    // Fewer lines keep one rectangle each.
    expect(selectionToPageRects(lines.slice(0, 10), PAGE)).toHaveLength(10);
  });
});

describe("PDF files", () => {
  it("are told by their type or their name, and their address", () => {
    expect(isPdfFile("application/pdf", "x")).toBe(true);
    expect(isPdfFile("", "Bail.PDF")).toBe(true);
    expect(isPdfFile("image/png", "a.pdf")).toBe(false);
    expect(attachmentIdFromUrl("/api/attachments/3f2a-9c1e")).toBe("3f2a-9c1e");
    expect(attachmentIdFromUrl("/api/public/tok/files/3f2a")).toBeNull();
    expect(attachmentIdFromUrl("https://example.com/api/attachments/3f2a")).toBeNull();
    expect(attachmentIdFromUrl("/api/attachments/../auth/me")).toBeNull();
    expect(pdfHighlightPath("p1", "f1", "h1")).toBe("/page/p1?pdf=f1&hl=h1");
  });

  it("are named in plain text, in the order the name is written", () => {
    expect(plainFileName("quit\u202etance\u0007.pdf\u2066")).toBe("quittance.pdf");
    expect(plainFileName(" \u200f ")).toBe("file");
    // The Arabic letter mark reorders as the other marks do; line and paragraph separators break a label.
    expect(plainFileName("\u061cfacture\u2028mars\u2029.pdf")).toBe("facturemars.pdf");
    // Joiners shape the letters of some scripts: they stay.
    expect(plainFileName("क्\u200dष.pdf")).toBe("क्\u200dष.pdf");
  });
});

describe("Opening a PDF in the viewer", () => {
  it("takes only ids as the server makes them, from a link or from the page", () => {
    expect(["3f2a-9c1e", "a".repeat(64)].every(isPlainId)).toBe(true);
    expect(["", "a".repeat(65), "../auth/me", "a/b", "x?y=1", "é", null, 3].some(isPlainId)).toBe(false);

    const opened: PdfOpenRequest[] = [];
    // No page to show it: the caller opens the file instead.
    expect(openPdfViewer({ attachmentId: "f1" })).toBe(false);
    const stop = onOpenPdf((req) => opened.push(req));
    expect(openPdfViewer({ attachmentId: "f1", highlightId: "h1" })).toBe(true);
    expect(openPdfViewer({ attachmentId: "../auth/me" })).toBe(false);
    expect(openPdfViewer({ attachmentId: "f2", highlightId: "h1&pdf=x" })).toBe(true);
    stop();
    expect(opened).toEqual([
      { attachmentId: "f1", highlightId: "h1" },
      { attachmentId: "f2", highlightId: null },
    ]);
  });
});

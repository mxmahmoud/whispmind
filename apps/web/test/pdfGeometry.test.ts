import { describe, expect, it, vi } from "vitest";
import { attachmentIdFromUrl, isPdfFile, isPlainId, PDF_HIGHLIGHT_RECTS, PDF_HIGHLIGHT_TEXT, pdfFileUrl, pdfHighlightPath, plainFileName } from "@whispmind/shared";
import {
  canvasDensity,
  cleanSelectedText,
  MAX_CANVAS_PIXELS,
  MAX_CANVAS_SIDE,
  PDF_ZOOMS,
  pinchFactor,
  scrollToSpot,
  selectionToPageRects,
  spotOnPages,
  steppedZoom,
} from "../src/pdf/geometry";
import { scrollParent } from "../src/pdf/near";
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

describe("PDF pages drawn on a canvas", () => {
  const drawn = (width: number, height: number, ratio: number) => {
    const d = canvasDensity(width, height, ratio);
    return { d, w: Math.floor(width * d), h: Math.floor(height * d) };
  };

  it("are as sharp as the screen for ordinary pages", () => {
    expect(drawn(860, 1113, 2).d).toBe(2);
    expect(drawn(860, 1113, 0).d).toBe(1);
    expect(drawn(400, 500, 5).d).toBe(3);
  });

  it("stay within the pixels and the side a canvas may have, whatever the page's shape", () => {
    // A4 at 300 %, then pages a hundred times taller or wider than they are broad, at the viewer's widest.
    for (const [width, height] of [
      [2580, 3650],
      [2580, 258_000],
      [258_000, 2580],
      [100_000, 100_000],
      [1, 10_000_000],
    ] as const) {
      for (const ratio of [1, 2, 3]) {
        const { w, h } = drawn(width, height, ratio);
        expect(w * h).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
        expect(Math.max(w, h)).toBeLessThanOrEqual(MAX_CANVAS_SIDE);
      }
    }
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
    // Read from this server, even when downloads go straight to a bucket; still the same file to the viewer.
    expect(pdfFileUrl("3f2a-9c1e")).toBe("/api/attachments/3f2a-9c1e?noredirect");
    expect(attachmentIdFromUrl(pdfFileUrl("3f2a-9c1e"))).toBe("3f2a-9c1e");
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

describe("The area that scrolls a PDF", () => {
  it("is the nearest one that scrolls up and down, whose edges a margin widens", () => {
    const overflow = new Map<object, string>();
    vi.stubGlobal("getComputedStyle", (el: object) => ({ overflowY: overflow.get(el) ?? "visible" }));
    const node = (parentElement: object | null, overflowY: string, scrollHeight = 100, clientHeight = 100) => {
      const el = { parentElement, scrollHeight, clientHeight };
      overflow.set(el, overflowY);
      return el;
    };
    try {
      const main = node(null, "auto", 5000, 800);
      // A wide table scrolls sideways: its height is all shown, though its overflow reads "auto" both ways.
      const table = node(main, "auto", 300, 300);
      const preview = node(node(table, "visible"), "hidden", 400, 200);
      expect(scrollParent(preview as unknown as Element)).toBe(main);
      // Nothing scrolls it but the window: the whole screen.
      expect(scrollParent(node(node(null, "hidden", 900, 100), "visible") as unknown as Element)).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("zooming a PDF with two fingers", () => {
  it("follows the fingers, within the zooms the buttons offer", () => {
    // Fingers twice as far apart: twice the size.
    expect(pinchFactor(100, 200, 1)).toBe(2);
    expect(pinchFactor(200, 100, 1)).toBe(0.5);
    // Never past 300 % nor under 50 %, from wherever the zoom was.
    expect(pinchFactor(100, 900, 1)).toBe(3);
    expect(pinchFactor(100, 900, 2)).toBe(1.5);
    expect(pinchFactor(100, 5, 2)).toBe(0.25);
    expect(pinchFactor(100, 300, 3)).toBe(1);
    // Two fingers on the same spot say nothing.
    expect(pinchFactor(0, 80, 1)).toBe(1);
  });

  // The viewer's pages as laid out: 600 x 800 px at 100 %, 16 px apart whatever the zoom, centred in a scroller 700 px
  // wide whose top is 100 px down the screen; the pages' box starts 16 px into it.
  const laidOut = (zoom: number, scrollTop: number, scrollLeft = 0, count = 30) =>
    Array.from({ length: count }, (_, i) => ({
      page: i + 1,
      box: {
        left: Math.max(0, (700 - 600 * zoom) / 2) - scrollLeft,
        top: 100 + 16 - scrollTop + i * (800 * zoom + 16),
        width: 600 * zoom,
        height: 800 * zoom,
      },
    }));

  it("finds the spot between the fingers on the page under them, or the nearest one", () => {
    const pages = laidOut(1, 0, 0, 3);
    // 200 px into the second page (which starts at 932), a quarter of the way across.
    expect(spotOnPages(pages, { x: 200, y: 1132 })).toEqual({ page: 2, x: 0.25, y: 0.25 });
    // Between the first two pages, nearer the second: just above it.
    expect(spotOnPages(pages, { x: 350, y: 928 })).toEqual({ page: 2, x: 0.5, y: -4 / 800 });
    // Above the first page, below the last one, beside a page.
    expect(spotOnPages(pages, { x: 350, y: 108 })?.page).toBe(1);
    expect(spotOnPages(pages, { x: 350, y: 5000 })).toMatchObject({ page: 3, y: (5000 - 1748) / 800 });
    expect(spotOnPages(pages, { x: 20, y: 316 })).toEqual({ page: 1, x: -30 / 600, y: 0.25 });
    expect(spotOnPages([], { x: 0, y: 0 })).toBeNull();
  });

  it("puts the spot between the fingers back under them once the pages are drawn again, on any page", () => {
    // Scrolled to page 21, whose top is at the top of the scroller; the fingers are 200 px into it, in its middle.
    const scrollTop = 16 + 20 * 816;
    const spot = spotOnPages(laidOut(1, scrollTop), { x: 350, y: 300 })!;
    expect(spot).toEqual({ page: 21, x: 0.5, y: 0.25 });
    // Drawn at 200 %, still scrolled as it was: page 21 is now far further down (its 20 pages above grew, not the
    // space between them), and wider than the scroller, so that it can be scrolled sideways.
    const before = laidOut(2, scrollTop).find((p) => p.page === 21)!.box;
    const top = scrollToSpot(scrollTop, before.top, before.height, spot.y, 300);
    const left = scrollToSpot(0, before.left, before.width, spot.x, 350);
    const after = laidOut(2, top, left).find((p) => p.page === 21)!.box;
    expect(after.top + spot.y * after.height).toBe(300);
    expect(after.left + spot.x * after.width).toBe(350);
    // Scaling the whole box, the spaces between pages with it, would have scrolled 20 spaces of 16 px too far.
    const boxTop = 100 + 16 - scrollTop;
    const wholeBox = scrollTop + boxTop + (300 - boxTop) * 2 - 300;
    expect(wholeBox - top).toBe(20 * 16);
    // Fingers that moved while pinching: the spot follows them.
    expect(scrollToSpot(scrollTop, before.top, before.height, spot.y, 340)).toBe(top - 40);
    // The same size: nothing to scroll.
    const same = laidOut(1, scrollTop).find((p) => p.page === 21)!.box;
    expect(scrollToSpot(scrollTop, same.top, same.height, spot.y, 300)).toBe(scrollTop);
  });

  it("steps the buttons to the next zoom from an in-between one", () => {
    expect(steppedZoom(1, 1)).toBe(1.25);
    expect(steppedZoom(1, -1)).toBe(0.75);
    // Left between two steps by a pinch.
    expect(steppedZoom(1.6, 1)).toBe(2);
    expect(steppedZoom(1.6, -1)).toBe(1.5);
    // A hair from a step is that step: the button goes on to the next.
    expect(steppedZoom(1.495, 1)).toBe(2);
    expect(steppedZoom(1.505, -1)).toBe(1.25);
    // At the ends, it stays.
    expect(steppedZoom(PDF_ZOOMS[PDF_ZOOMS.length - 1]!, 1)).toBe(3);
    expect(steppedZoom(PDF_ZOOMS[0]!, -1)).toBe(0.5);
  });
});

import { useEffect, useRef, useState } from "react";
import type { PdfHighlight } from "@whispmind/shared";
import { HIGHLIGHT_FILL } from "./open";
import { loadPdfJs, type PDFDocumentProxy } from "./pdfjs";

type PageProxy = Awaited<ReturnType<PDFDocumentProxy["getPage"]>>;

// The most pixels a page's canvas gets (16 million, the most some phones draw on one canvas): past it, a zoomed page
// is drawn less sharp rather than not at all.
const MAX_CANVAS_PIXELS = 16_000_000;

/**
 * One page of a PDF at a given width: read and drawn on a canvas once it comes near the screen, with its text laid
 * over it (invisible, to select and copy) and its highlights. Far from the screen again, its canvas is let go.
 */
export function PdfPage({
  doc,
  number,
  width,
  ratio = 1.294,
  highlights = [],
  activeHighlight,
  onHighlight,
  text = true,
  eager = false,
}: {
  doc: PDFDocumentProxy;
  number: number;
  /** Width on screen, in CSS pixels. */
  width: number;
  /** Height over width until the page itself is read (the first page's, in the viewer). */
  ratio?: number;
  highlights?: PdfHighlight[];
  activeHighlight?: string | null;
  onHighlight?: (h: PdfHighlight, el: HTMLElement) => void;
  /** With its text, to select. */
  text?: boolean;
  /** Drawn at once and kept, not when scrolled to. */
  eager?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textBox = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<{ doc: PDFDocumentProxy; number: number; proxy: PageProxy } | null>(null);
  const [failed, setFailed] = useState<{ doc: PDFDocumentProxy; number: number } | null>(null);
  const [near, setNear] = useState(eager);
  const visible = eager || near;
  // Only what belongs to this document and page: another one shows nothing until it is read.
  const proxy = page && page.doc === doc && page.number === number ? page.proxy : null;
  const broken = !!failed && failed.doc === doc && failed.number === number;

  useEffect(() => {
    if (!visible) return;
    let live = true;
    // A document let go meanwhile fails here, whether pdf.js throws or rejects: the page shows blank, the app goes on.
    Promise.resolve()
      .then(() => doc.getPage(number))
      .then(
        (p) => live && setPage({ doc, number, proxy: p }),
        () => live && setFailed({ doc, number }),
      );
    return () => {
      live = false;
    };
  }, [doc, number, visible]);

  // Near the screen (or close to it) it is drawn; far from it, it is let go.
  useEffect(() => {
    const el = box.current;
    if (eager || !el) return;
    const io = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [eager]);

  const base = proxy?.getViewport({ scale: 1 });
  const scale = base ? width / base.width : 1;
  const height = base ? base.height * scale : width * ratio;

  // The page itself, sharp on high-density screens, within the pixel budget.
  useEffect(() => {
    const c = canvas.current;
    if (!proxy || !visible || !c) return;
    const viewport = proxy.getViewport({ scale });
    const budget = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, viewport.width * viewport.height));
    const density = Math.max(0.25, Math.min(window.devicePixelRatio || 1, 3, budget));
    c.width = Math.floor(viewport.width * density);
    c.height = Math.floor(viewport.height * density);
    let task: ReturnType<PageProxy["render"]>;
    try {
      task = proxy.render({ canvas: c, viewport, transform: density !== 1 ? [density, 0, 0, density, 0, 0] : undefined });
    } catch {
      return;
    }
    task.promise.catch(() => {});
    return () => task.cancel();
  }, [proxy, visible, scale]);

  // Out of reach: the canvas and the page's resources are let go (they come back when scrolled to).
  useEffect(() => {
    if (visible || !proxy) return;
    const c = canvas.current;
    if (c) {
      c.width = 0;
      c.height = 0;
    }
    textBox.current?.replaceChildren();
    proxy.cleanup();
  }, [visible, proxy]);

  // Its text, where the words are on the page, to select.
  useEffect(() => {
    const el = textBox.current;
    if (!proxy || !visible || !text || !el) return;
    let layer: { cancel(): void } | null = null;
    let live = true;
    void loadPdfJs().then((lib) => {
      if (!live) return;
      el.replaceChildren();
      const tl = new lib.TextLayer({ textContentSource: proxy.streamTextContent(), container: el, viewport: proxy.getViewport({ scale }) });
      layer = tl;
      tl.render().catch(() => {});
    });
    return () => {
      live = false;
      layer?.cancel();
    };
  }, [proxy, visible, text, scale]);

  return (
    <div
      ref={box}
      className="pdf-page relative mx-auto bg-white shadow-sm ring-1 ring-black/10"
      style={{ width, height, ["--total-scale-factor" as string]: scale }}
      data-pdf-page={number}
    >
      {broken ? null : <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden />}
      {text && <div ref={textBox} className="textLayer pdf-text" />}
      <div className="pointer-events-none absolute inset-0 z-[3] overflow-hidden" aria-hidden={!onHighlight}>
        {highlights.map((h) =>
          h.rects.map((r, i) => (
            <button
              key={`${h.id}-${i}`}
              type="button"
              tabIndex={i === 0 && onHighlight ? 0 : -1}
              aria-label={i === 0 ? h.text : undefined}
              className={`pdf-mark absolute rounded-[2px] ${onHighlight ? "pointer-events-auto cursor-pointer" : ""} ${activeHighlight === h.id ? "pdf-mark-active" : ""}`}
              style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, background: HIGHLIGHT_FILL[h.color] }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => onHighlight?.(h, e.currentTarget)}
              data-pdf-highlight={h.id}
            />
          )),
        )}
      </div>
    </div>
  );
}

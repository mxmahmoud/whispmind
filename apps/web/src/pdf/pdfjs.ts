import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

let loading: Promise<PdfJs> | null = null;

/** pdf.js, loaded the first time a PDF is shown (it is big), with its worker served by this site. */
export function loadPdfJs(): Promise<PdfJs> {
  if (!loading) {
    const started = Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
    // Not loaded (offline, or a new version of the app replaced its files): tried again next time.
    started.catch(() => {
      if (loading === started) loading = null;
    });
    loading = started;
  }
  return loading;
}

// What pdf.js may need besides the file, served by this site (see vite.config.ts): character maps of fonts that
// don't carry them, the standard fonts, and the JavaScript decoders of JPEG 2000 and JBIG2 images (scans often use
// them). Nothing is fetched from anywhere else.
const CMAPS = "/pdfjs/cmaps/";
const STANDARD_FONTS = "/pdfjs/standard_fonts/";
const DECODERS = "/pdfjs/wasm/";

interface OpenDocument {
  task: Promise<PDFDocumentLoadingTask>;
  doc: Promise<PDFDocumentProxy>;
  users: number;
  /** Lets the document go once nobody has used it for a while. */
  timer: ReturnType<typeof setTimeout> | null;
  /** Let go already (a file that failed, then released by its users). */
  gone: boolean;
}

// The files open in the page and in the viewer: one copy of each, read once.
const documents = new Map<string, OpenDocument>();

/** Stops reading a document and lets its worker go, loaded or not; once. */
function destroy(entry: OpenDocument) {
  if (entry.gone) return;
  entry.gone = true;
  void entry.task.then((task) => task.destroy()).catch(() => {});
}

/** Opens a PDF of this server; `release` when done with it. */
export function openPdf(url: string): { doc: Promise<PDFDocumentProxy>; release: () => void } {
  let entry = documents.get(url);
  if (!entry) {
    const task = loadPdfJs().then((lib) =>
      lib.getDocument({
        url,
        // No XFA forms, and no WebAssembly (the page's content security policy doesn't allow it): the plain
        // JavaScript decoders. Nothing of the file becomes code: this version of pdf.js has no eval-based font
        // rendering left, nor the isEvalSupported option that used to turn it off.
        enableXfa: false,
        useWasm: false,
        wasmUrl: DECODERS,
        // Fonts the file doesn't carry are drawn by the browser.
        useSystemFonts: true,
        cMapUrl: CMAPS,
        cMapPacked: true,
        standardFontDataUrl: STANDARD_FONTS,
      }),
    );
    const created: OpenDocument = { task, doc: task.then((t) => t.promise), users: 0, timer: null, gone: false };
    entry = created;
    documents.set(url, created);
    // A file that can't be read lets its worker go at once, and is tried again next time.
    created.doc.catch(() => {
      if (documents.get(url) === created) documents.delete(url);
      destroy(created);
    });
  }
  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = null;
  entry.users++;
  const current = entry;
  let released = false;
  return {
    doc: current.doc,
    release: () => {
      if (released) return;
      released = true;
      current.users--;
      if (current.users > 0) return;
      // Kept a little, for the viewer opening right after the preview, then let go.
      current.timer = setTimeout(() => {
        current.timer = null;
        if (current.users > 0) return;
        if (documents.get(url) === current) documents.delete(url);
        destroy(current);
      }, 30_000);
    },
  };
}

export type { PDFDocumentProxy };

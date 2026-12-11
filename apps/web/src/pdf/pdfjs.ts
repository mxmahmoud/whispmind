import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";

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

/**
 * The one worker that reads every file: pdf.js would start one per file otherwise, each loading its script (about a
 * megabyte). Made when first needed, and anew if it couldn't start. Destroying a file's loading task leaves it running.
 */
let worker: PDFWorker | null = null;
function sharedWorker(lib: PdfJs): PDFWorker {
  if (!worker || worker.destroyed) {
    const made = new lib.PDFWorker();
    made.promise.catch(() => {
      if (worker === made) worker = null;
    });
    worker = made;
  }
  return worker;
}

/**
 * Files read at the same time, from the first request until they are read whole (or fail, or are let go): the others
 * wait their turn, so that a page with many PDFs doesn't download them all together.
 */
const READ_AT_ONCE = 3;
let reading = 0;
const waiting: (() => void)[] = [];

/** A turn to read a file, at once for `now` (the viewer); the function it gives passes the turn on, once. */
function turn(now: boolean): Promise<() => void> {
  return new Promise((resolve) => {
    const start = () => {
      reading++;
      let given = false;
      resolve(() => {
        if (given) return;
        given = true;
        reading--;
        while (reading < READ_AT_ONCE && waiting.length) waiting.shift()!();
      });
    };
    if (now || reading < READ_AT_ONCE) start();
    else waiting.push(start);
  });
}

interface OpenDocument {
  task: Promise<PDFDocumentLoadingTask>;
  doc: Promise<PDFDocumentProxy>;
  users: number;
  /** Lets the document go once nobody has used it for a while. */
  timer: ReturnType<typeof setTimeout> | null;
  /** Let go already (a file that failed, then released by its users). */
  gone: boolean;
  /** Passes its turn to read on (see turn): once read whole, failed or let go. */
  done: () => void;
}

// The files open in the page and in the viewer: one copy of each, read once.
const documents = new Map<string, OpenDocument>();

/** Stops reading a document and lets it go, loaded or not; once. */
function destroy(entry: OpenDocument) {
  if (entry.gone) return;
  entry.gone = true;
  entry.done();
  void entry.task.then((task) => task.destroy()).catch(() => {});
}

/**
 * Opens a PDF of this server, when its turn to be read comes (at once with `now`, for the viewer); `release` when done
 * with it. A file released by all before its turn is not read at all.
 */
export function openPdf(url: string, { now = false }: { now?: boolean } = {}): { doc: Promise<PDFDocumentProxy>; release: () => void } {
  let entry = documents.get(url);
  if (!entry) {
    const created = { users: 0, timer: null, gone: false, done: () => {} } as unknown as OpenDocument;
    created.task = turn(now).then(async (done) => {
      created.done = done;
      if (created.gone || created.users === 0) {
        if (documents.get(url) === created) documents.delete(url);
        if (created.timer) clearTimeout(created.timer);
        created.gone = true;
        done();
        throw new Error("Let go before it was read.");
      }
      const lib = await loadPdfJs();
      return lib.getDocument({
        url,
        worker: sharedWorker(lib),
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
      });
    });
    created.doc = created.task.then((t) => t.promise);
    entry = created;
    documents.set(url, created);
    // Read whole (or not readable): the next file waiting may be read.
    void created.doc.then((d) => d.getDownloadInfo()).then(
      () => created.done(),
      () => created.done(),
    );
    // A file that can't be read lets go of what it holds at once, and is tried again next time.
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

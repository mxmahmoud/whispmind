import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// pdf.js itself is not run here: its workers and loading tasks are counted, those of a file named "broken" fail, and
// a file named "slow" is read whole only when the test says so (the others at once).
const pdfjs = vi.hoisted(() => {
  const tasks: { url: string; worker: unknown; destroy: ReturnType<typeof vi.fn>; downloaded: () => void }[] = [];
  const getDocument = vi.fn((params: { url: string; worker?: unknown }) => {
    const destroy = vi.fn(async () => {});
    let downloaded!: () => void;
    const download = new Promise<{ length: number }>((resolve) => (downloaded = () => resolve({ length: 1 })));
    if (!params.url.includes("slow")) downloaded();
    tasks.push({ url: params.url, worker: params.worker, destroy, downloaded });
    const promise = params.url.endsWith("broken")
      ? Promise.reject(new Error("Invalid PDF structure."))
      : Promise.resolve({ numPages: 1, getDownloadInfo: () => download });
    promise.catch(() => {});
    return { promise, destroy };
  });
  class PDFWorker {
    static made = 0;
    destroyed = false;
    promise = Promise.resolve();
    constructor() {
      PDFWorker.made++;
    }
  }
  return { tasks, getDocument, PDFWorker, GlobalWorkerOptions: { workerSrc: "" } };
});
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ getDocument: pdfjs.getDocument, PDFWorker: pdfjs.PDFWorker, GlobalWorkerOptions: pdfjs.GlobalWorkerOptions }));
vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url", () => ({ default: "/assets/pdf.worker.min.mjs" }));

const { openPdf } = await import("../src/pdf/pdfjs");

const tasksOf = (url: string) => pdfjs.tasks.filter((t) => t.url === url);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Opening a PDF with pdf.js", () => {
  it("leaves out XFA forms and WebAssembly, and takes its files from this site", async () => {
    const opened = openPdf("/api/attachments/options");
    await opened.doc;
    const params = pdfjs.getDocument.mock.calls.find(([p]) => p.url === "/api/attachments/options")![0] as unknown as Record<string, unknown>;
    expect(params).toMatchObject({ enableXfa: false, useWasm: false });
    for (const key of ["cMapUrl", "standardFontDataUrl", "wasmUrl"]) expect(params[key]).toMatch(/^\/pdfjs\/[a-z_]+\/$/);
    expect(pdfjs.GlobalWorkerOptions.workerSrc).toBe("/assets/pdf.worker.min.mjs");
    opened.release();
  });

  it("reads every file with one worker", async () => {
    const files = ["/api/attachments/one", "/api/attachments/two", "/api/attachments/three"].map((url) => openPdf(url));
    await Promise.all(files.map((f) => f.doc));
    const workers = new Set(pdfjs.tasks.map((t) => t.worker));
    expect(workers.size).toBe(1);
    expect([...workers][0]).toBeInstanceOf(pdfjs.PDFWorker);
    expect(pdfjs.PDFWorker.made).toBe(1);
    files.forEach((f) => f.release());
    await vi.advanceTimersByTimeAsync(30_000);
  });

  it("lets a file that can't be read go at once, once, and tries it again next time", async () => {
    const url = "/api/attachments/broken";
    const first = openPdf(url);
    await expect(first.doc).rejects.toThrow("Invalid PDF structure.");
    await vi.advanceTimersByTimeAsync(0);
    expect(tasksOf(url)).toHaveLength(1);
    expect(tasksOf(url)[0]!.destroy).toHaveBeenCalledTimes(1);
    // Released afterwards by the page that showed it: not let go twice.
    first.release();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tasksOf(url)[0]!.destroy).toHaveBeenCalledTimes(1);

    const second = openPdf(url);
    await expect(second.doc).rejects.toThrow();
    expect(tasksOf(url)).toHaveLength(2);
    second.release();
  });

  it("reads a file once for all who show it, and lets it go 30 seconds after the last one", async () => {
    const url = "/api/attachments/shared";
    const preview = openPdf(url);
    const viewer = openPdf(url);
    await Promise.all([preview.doc, viewer.doc]);
    expect(tasksOf(url)).toHaveLength(1);
    const [task] = tasksOf(url);

    preview.release();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(task!.destroy).not.toHaveBeenCalled();
    viewer.release();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(task!.destroy).not.toHaveBeenCalled();

    // Shown again meanwhile: the same copy, kept until it is released (twice counts once).
    const again = openPdf(url);
    expect(await again.doc).toBe(await preview.doc);
    again.release();
    again.release();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(task!.destroy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(task!.destroy).toHaveBeenCalledTimes(1);

    // Let go: opened anew next time.
    const later = openPdf(url);
    await later.doc;
    expect(tasksOf(url)).toHaveLength(2);
    later.release();
  });

  it("never reads a file let go before its turn, and stops reading one let go while it is read", async () => {
    const skipped = "/api/attachments/hidden";
    const hidden = openPdf(skipped);
    hidden.release();
    await expect(hidden.doc).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tasksOf(skipped)).toHaveLength(0);

    const url = "/api/attachments/slow-closed";
    const opened = openPdf(url);
    await opened.doc;
    opened.release();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tasksOf(url)).toHaveLength(1);
    expect(tasksOf(url)[0]!.destroy).toHaveBeenCalledTimes(1);
  });

  it("reads three files at a time: the others wait until one is read whole or let go", async () => {
    const urls = ["a", "b", "c", "d", "e"].map((n) => `/api/attachments/slow-${n}`);
    const files = urls.map((url) => openPdf(url));
    await Promise.all(files.slice(0, 3).map((f) => f.doc));
    await vi.advanceTimersByTimeAsync(0);
    expect(urls.map((url) => tasksOf(url).length)).toEqual([1, 1, 1, 0, 0]);

    // The viewer doesn't wait for the previews.
    const viewer = openPdf("/api/attachments/asked", { now: true });
    await viewer.doc;
    expect(tasksOf("/api/attachments/asked")).toHaveLength(1);

    // "a" read whole: "d" is read.
    tasksOf(urls[0]!)[0]!.downloaded();
    await files[3]!.doc;
    expect(tasksOf(urls[3]!)).toHaveLength(1);
    // "e", scrolled past while it waited, is never read: "b", let go, gives its turn to nobody else.
    files[4]!.release();
    files[1]!.release();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tasksOf(urls[1]!)[0]!.destroy).toHaveBeenCalledTimes(1);
    await expect(files[4]!.doc).rejects.toThrow();
    expect(tasksOf(urls[4]!)).toHaveLength(0);

    for (const url of urls) tasksOf(url).forEach((t) => t.downloaded());
    [files[0], files[2], files[3], viewer].forEach((f) => f!.release());
    await vi.advanceTimersByTimeAsync(30_000);
  });
});

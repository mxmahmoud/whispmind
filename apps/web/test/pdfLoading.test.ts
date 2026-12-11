import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// pdf.js itself is not run here: its loading tasks are counted, and those of a file named "broken" fail.
const pdfjs = vi.hoisted(() => {
  const tasks: { url: string; destroy: ReturnType<typeof vi.fn> }[] = [];
  const getDocument = vi.fn((params: { url: string }) => {
    const destroy = vi.fn(async () => {});
    tasks.push({ url: params.url, destroy });
    const promise = params.url.endsWith("broken") ? Promise.reject(new Error("Invalid PDF structure.")) : Promise.resolve({ numPages: 1 });
    promise.catch(() => {});
    return { promise, destroy };
  });
  return { tasks, getDocument, GlobalWorkerOptions: { workerSrc: "" } };
});
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ getDocument: pdfjs.getDocument, GlobalWorkerOptions: pdfjs.GlobalWorkerOptions }));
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

  it("stops loading a file released before it was read", async () => {
    const url = "/api/attachments/hidden";
    const opened = openPdf(url);
    opened.release();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tasksOf(url)).toHaveLength(1);
    expect(tasksOf(url)[0]!.destroy).toHaveBeenCalledTimes(1);
  });
});

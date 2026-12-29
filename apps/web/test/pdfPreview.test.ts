import { describe, expect, it, vi } from "vitest";
import { getSchema, type AnyExtension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { QueryClient } from "@tanstack/react-query";
import { LOCALES, PDF_HIGHLIGHT_COLORS, t, tIn } from "@whispmind/shared";

const api = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/api", async (original) => ({ ...(await original<typeof import("../src/lib/api")>()), api }));
// The editor's modules read the page they are loaded in (its site name, its settings): an empty one.
vi.stubGlobal("document", { querySelector: () => null, documentElement: {}, addEventListener: () => {} });

const { baseExtensions } = await import("../src/editor/extensions");
const { FileAttachment } = await import("../src/editor/nodes");
const { pdfHighlightEdits, pdfKey, pdfQuery } = await import("../src/pdf/queries");
const { ApiError } = await import("../src/lib/api");

describe("PDF previews in editors", () => {
  const options = (opts: Partial<Parameters<typeof baseExtensions>[0]>, name: string) => {
    const found = baseExtensions({ collaborative: false, plugins: [], ...opts }).find((e: AnyExtension) => e.name === name);
    return found!.options as Record<string, unknown>;
  };

  it("show only where their editor asks for them, never in public views", () => {
    // Row bodies and the history build their editors without it.
    expect(options({}, "fileAttachment").preview).toBe(false);
    expect(options({ pdfPreview: true }, "fileAttachment").preview).toBe(true);
    expect(options({ pdfPreview: true, publicToken: "tok" }, "fileAttachment").preview).toBe(false);
  });

  it("follow their editor inside synced blocks", () => {
    expect(options({}, "syncedBlock").pdfPreview).toBe(false);
    expect(options({ pdfPreview: true }, "syncedBlock").pdfPreview).toBe(true);
    expect(options({ pdfPreview: true, publicToken: "tok" }, "syncedBlock").pdfPreview).toBe(false);
  });

  it("are hidden by an editor of the page in a way the page keeps", () => {
    const schema = getSchema([StarterKit, FileAttachment]);
    const type = schema.nodes.fileAttachment!;
    const attrs = { url: "/api/attachments/f1", name: "bail.pdf", size: 2048, mimeType: "application/pdf" };
    const rendered = (preview: boolean) => type.spec.toDOM!(type.create({ ...attrs, preview })) as [string, Record<string, string>, ...unknown[]];
    expect(rendered(true)[1]["data-preview"]).toBeUndefined();
    expect(rendered(false)[1]["data-preview"]).toBe("false");

    // Read back from the page's HTML (an element as the browser gives it).
    const element = (data: Record<string, string>) =>
      ({ dataset: data, getAttribute: (name: string) => (name.startsWith("data-") ? (data[name.slice(5)] ?? null) : null) }) as unknown as HTMLElement;
    const parsed = (el: HTMLElement) => (type.spec.parseDOM![0]!.getAttrs as (el: HTMLElement) => Record<string, unknown>)(el);
    expect(parsed(element({ preview: "false" })).preview).toBe(false);
    expect(parsed(element({})).preview).toBe(true);
  });
});

describe("A PDF's highlights", () => {
  it("are read only for ids as the server makes them, and while shown", () => {
    expect(pdfQuery("3f2a-9c1e").enabled).toBe(true);
    expect(pdfQuery("3f2a-9c1e", false).enabled).toBe(false);
    for (const id of [null, "", "../auth/me", "a/b", "x?y=1", "a".repeat(65)]) expect(pdfQuery(id).enabled).toBe(false);
  });

  it("are refreshed every 30 seconds, until a request fails", async () => {
    const qc = new QueryClient();
    const query = pdfQuery("f1");
    const every = query.refetchInterval as (q: unknown) => number | false;
    api.mockResolvedValueOnce({ pdf: { attachmentId: "f1", highlights: [] } });
    await qc.fetchQuery(query);
    expect(api).toHaveBeenLastCalledWith("/attachments/f1/pdf");
    const cached = qc.getQueryCache().find({ queryKey: pdfKey("f1") })!;
    expect(every(cached)).toBe(30_000);

    api.mockRejectedValueOnce(new Error("gone"));
    await expect(qc.fetchQuery({ ...query, staleTime: 0 })).rejects.toThrow("gone");
    expect(every(cached)).toBe(false);
  });

  it("changed or deleted from their menu, pass failures on, and are read again when one was deleted meanwhile", async () => {
    const qc = new QueryClient();
    const highlight = (id: string) => ({ id, page: 1, color: "yellow", createdAt: "2026-01-01T00:00:00Z" });
    const seed = () => qc.setQueryData(pdfKey("f2"), { attachmentId: "f2", highlights: [highlight("h1"), highlight("h2")] });
    const ids = () => (qc.getQueryData(pdfKey("f2")) as { highlights: { id: string }[] }).highlights.map((h) => h.id);
    const stale = () => qc.getQueryState(pdfKey("f2"))!.isInvalidated;
    const edits = pdfHighlightEdits(qc, "f2");

    // Refused (an author who may no longer comment, too many requests): the reader is told, the list stays.
    seed();
    api.mockRejectedValueOnce(new ApiError(403, "forbidden", "Only its author or an editor of the page can change this highlight."));
    await expect(edits.recolor("h1", "pink")).rejects.toThrow("Only its author");
    api.mockRejectedValueOnce(new ApiError(429, "rate_limited", "Too many requests."));
    await expect(edits.remove("h1")).rejects.toThrow("Too many requests.");
    expect(ids()).toEqual(["h1", "h2"]);
    expect(stale()).toBe(false);

    // Deleted by someone else meanwhile: recolouring it says so, deleting it is done; both read the list again.
    api.mockRejectedValueOnce(new ApiError(404, "not_found", "Not found."));
    await expect(edits.recolor("h1", "pink")).rejects.toThrow(t("pdf.highlightGone"));
    expect(stale()).toBe(true);
    seed();
    api.mockRejectedValueOnce(new ApiError(404, "not_found", "Not found."));
    await expect(edits.remove("h2")).resolves.toBeUndefined();
    expect(ids()).toEqual(["h1"]);
    expect(stale()).toBe(true);
  });
});

describe("Colours of highlights", () => {
  it("are named in the middle of a sentence as words are, in every language", () => {
    for (const locale of LOCALES) {
      for (const c of PDF_HIGHLIGHT_COLORS) {
        const label = tIn(locale, `pdf.color.${c}`);
        const sentence = tIn(locale, `pdf.highlightIn.${c}`);
        // The label alone ("Yellow") starts with a capital; in a sentence, only German writes the colour so.
        expect(sentence, `${locale} ${c}`).not.toMatch(/^pdf\./);
        // A Turkish one begins with it.
        if (locale === "tr") expect(sentence.toLocaleLowerCase("tr"), `${locale} ${c}`).toContain(label.toLocaleLowerCase("tr"));
        else expect(sentence, `${locale} ${c}`).toContain(locale === "de" ? label : label.toLowerCase());
      }
    }
  });
});

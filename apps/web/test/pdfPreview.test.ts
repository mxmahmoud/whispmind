import { describe, expect, it, vi } from "vitest";
import { getSchema, type AnyExtension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { QueryClient } from "@tanstack/react-query";

const api = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/api", async (original) => ({ ...(await original<typeof import("../src/lib/api")>()), api }));
// The editor's modules read the page they are loaded in (its site name, its settings): an empty one.
vi.stubGlobal("document", { querySelector: () => null, documentElement: {}, addEventListener: () => {} });

const { baseExtensions } = await import("../src/editor/extensions");
const { FileAttachment } = await import("../src/editor/nodes");
const { pdfKey, pdfQuery } = await import("../src/pdf/queries");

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
});

import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { isPlainId, type CreatePdfHighlightInput, type PdfDocumentInfo, type PdfHighlight, type PdfHighlightColor } from "@whispmind/shared";
import { api } from "../lib/api";

export const pdfKey = (attachmentId: string) => ["pdf", attachmentId] as const;

const filePath = (attachmentId: string) => `/attachments/${encodeURIComponent(attachmentId)}`;
const highlightPath = (id: string) => `/pdf-highlights/${encodeURIComponent(id)}`;

/**
 * An attached PDF and its highlights, for a preview or the viewer that is open (`enabled`): refreshed now and then
 * to see the others', until a request fails. Only for ids as the server makes them.
 */
export function pdfQuery(attachmentId: string | null, enabled = true) {
  return queryOptions({
    queryKey: pdfKey(attachmentId ?? ""),
    queryFn: async () => (await api<{ pdf: PdfDocumentInfo }>(`${filePath(attachmentId!)}/pdf`)).pdf,
    enabled: enabled && isPlainId(attachmentId),
    refetchInterval: (query) => (query.state.status === "error" ? false : 30_000),
    retry: false,
  });
}

export function usePdf(attachmentId: string | null, enabled = true) {
  return useQuery(pdfQuery(attachmentId, enabled));
}

/** Adds, changes and removes highlights, keeping the file's list up to date. */
export function usePdfHighlights(attachmentId: string) {
  const qc = useQueryClient();
  const set = (change: (list: PdfHighlight[]) => PdfHighlight[]) =>
    qc.setQueryData<PdfDocumentInfo>(pdfKey(attachmentId), (old) => (old ? { ...old, highlights: change(old.highlights) } : old));
  return {
    add: async (input: CreatePdfHighlightInput) => {
      const { highlight } = await api<{ highlight: PdfHighlight }>(`${filePath(attachmentId)}/highlights`, { method: "POST", body: input });
      set((list) => [...list, highlight].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)));
      return highlight;
    },
    recolor: async (id: string, color: PdfHighlightColor) => {
      const { highlight } = await api<{ highlight: PdfHighlight }>(highlightPath(id), { method: "PATCH", body: { color } });
      set((list) => list.map((h) => (h.id === id ? highlight : h)));
    },
    remove: async (id: string) => {
      await api(highlightPath(id), { method: "DELETE" });
      set((list) => list.filter((h) => h.id !== id));
    },
    quote: (id: string, pageId: string) => api(`${highlightPath(id)}/quote`, { method: "POST", body: { pageId } }),
    /** The thread a highlight just started. */
    linked: (id: string, threadId: string) => set((list) => list.map((h) => (h.id === id ? { ...h, threadId } : h))),
  };
}

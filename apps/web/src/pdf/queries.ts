import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { isPlainId, t, type CreatePdfHighlightInput, type PdfDocumentInfo, type PdfHighlight, type PdfHighlightColor } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";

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
  return pdfHighlightEdits(useQueryClient(), attachmentId);
}

/**
 * What usePdfHighlights does, for a query client. A highlight already gone (someone deleted it meanwhile, a list read
 * before) has the file's list read again: deleting it is then done, changing its colour fails. Every other failure is
 * passed on, for the viewer to show.
 */
export function pdfHighlightEdits(qc: QueryClient, attachmentId: string) {
  const set = (change: (list: PdfHighlight[]) => PdfHighlight[]) =>
    qc.setQueryData<PdfDocumentInfo>(pdfKey(attachmentId), (old) => (old ? { ...old, highlights: change(old.highlights) } : old));
  const gone = (err: unknown) => err instanceof ApiError && err.status === 404;
  const reread = () => void qc.invalidateQueries({ queryKey: pdfKey(attachmentId) });
  return {
    add: async (input: CreatePdfHighlightInput) => {
      const { highlight } = await api<{ highlight: PdfHighlight }>(`${filePath(attachmentId)}/highlights`, { method: "POST", body: input });
      set((list) => [...list, highlight].sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt)));
      return highlight;
    },
    recolor: async (id: string, color: PdfHighlightColor) => {
      try {
        const { highlight } = await api<{ highlight: PdfHighlight }>(highlightPath(id), { method: "PATCH", body: { color } });
        set((list) => list.map((h) => (h.id === id ? highlight : h)));
      } catch (err) {
        if (!gone(err)) throw err;
        reread();
        throw new ApiError(404, "not_found", t("pdf.highlightGone"));
      }
    },
    remove: async (id: string) => {
      let already = false;
      try {
        await api(highlightPath(id), { method: "DELETE" });
      } catch (err) {
        if (!gone(err)) throw err;
        already = true;
      }
      set((list) => list.filter((h) => h.id !== id));
      // Deleted by someone else meanwhile: what else they changed is read too.
      if (already) reread();
    },
    quote: (id: string, pageId: string) => api(`${highlightPath(id)}/quote`, { method: "POST", body: { pageId } }),
    /** The thread a highlight just started. */
    linked: (id: string, threadId: string) => set((list) => list.map((h) => (h.id === id ? { ...h, threadId } : h))),
  };
}

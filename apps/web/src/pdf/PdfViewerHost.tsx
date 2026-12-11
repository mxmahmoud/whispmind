import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { isPlainId } from "@whispmind/shared";
import { onOpenPdf, type PdfOpenRequest } from "./open";
import { PdfViewer } from "./PdfViewer";

/**
 * The PDF viewer of the page being read: opened by the PDFs of the page, and by "?pdf=<file>&hl=<highlight>" (a
 * quote or a link to a highlight). Ids that are not the server's kind are ignored.
 */
export function PdfViewerHost({ pageId, onOpenThread }: { pageId: string; onOpenThread: (threadId: string) => void }) {
  const [open, setOpen] = useState<PdfOpenRequest | null>(null);
  const [search, setSearch] = useSearchParams();

  useEffect(() => onOpenPdf((req) => setOpen({ ...req })), []);

  useEffect(() => {
    if (!search.has("pdf") && !search.has("hl")) return;
    const attachmentId = search.get("pdf");
    const highlightId = search.get("hl");
    if (isPlainId(attachmentId)) setOpen({ attachmentId, highlightId: isPlainId(highlightId) ? highlightId : null });
    search.delete("pdf");
    search.delete("hl");
    setSearch(search, { replace: true });
  }, [search, setSearch]);

  if (!open) return null;
  return (
    <PdfViewer
      key={`${open.attachmentId}:${open.highlightId ?? ""}`}
      attachmentId={open.attachmentId}
      startHighlight={open.highlightId}
      startPage={open.page}
      currentPageId={pageId}
      onOpenThread={(threadId) => {
        setOpen(null);
        onOpenThread(threadId);
      }}
      onClose={() => setOpen(null)}
    />
  );
}

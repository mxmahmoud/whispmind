import { useEffect } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Link } from "react-router-dom";
import { ChevronRight, RotateCcw } from "lucide-react";
import { t } from "@whispmind/shared";
import { GoneInText, GoneLine, QuietButton } from "../components/InTrash";
import { useLinkedPage } from "../lib/queries";
import { pageTitle } from "../lib/tree";
import { goneOf, useRestore, type Gone } from "../lib/trash";
import { pageIcon } from "../lib/icons";
import { openLines, removeLines, runAt, tellGone, type TrashedLinkSpec } from "./trashedLines";

/**
 * A link to a page, with the page's icon and title as they are now. Its parts are those of the HTML in nodes.ts. While the page is in the
 * trash it says so, and it is a link again once the page is back: the text stays as it is.
 */
export function PageLinkView({ node, editor, decorations, deleteNode, getPos }: NodeViewProps) {
  const pageId = node.attrs.pageId as string | null;
  const page = useLinkedPage(pageId ?? "");
  // Only the server can say that there is no such page, or none for this person. After any other failure the link stays, with
  // the title it was made with.
  const gone: Gone | null = pageId ? goneOf(page.error) : "unknown";
  useEffect(() => {
    if (pageId) tellGone(editor, pageId, gone);
  }, [editor, pageId, gone]);
  if (!pageId || !gone || gone === "unknown")
    return gone ? (
      <NodeViewWrapper as="span" className="page-link page-link-private" contentEditable={false}>
        <span className="page-link-icon">🔒</span> {t("page.noAccess")}
      </NodeViewWrapper>
    ) : (
      <NodeViewWrapper as="span" contentEditable={false}>
        <Link to={`/page/${pageId}`} className="page-link" data-page-link={pageId}>
          <span className="page-link-icon">{pageIcon(page.data?.icon) ?? "📄"}</span> <bdi className="page-link-title">{pageTitle(page.data?.title ?? String(node.attrs.title ?? ""))}</bdi>
        </Link>
      </NodeViewWrapper>
    );
  const spec = decorations.map((one) => (one as unknown as { spec: Partial<TrashedLinkSpec> }).spec).find((one) => one.ownLine !== undefined);
  const lines = () => runAt(editor.state, getPos() ?? -1);
  if (!spec?.ownLine)
    return (
      <NodeViewWrapper as="span" className="page-link-gone" contentEditable={false}>
        <GoneInText gone={gone} onRemove={spec?.editable ? deleteNode : undefined} />
      </NodeViewWrapper>
    );
  const removeThis = () => removeLines(editor, lines().filter(({ from, to }) => from < getPos()! && getPos()! < to));
  return (
    <NodeViewWrapper as="span" className="page-link-gone page-link-gone-line" contentEditable={false}>
      {!!spec.folds && <FoldedLines spec={spec as TrashedLinkSpec} lines={lines} onOpen={(open) => openLines(editor, lines(), open)} onRemove={() => removeLines(editor, lines())} />}
      {(!spec.folds || spec.open) && (
        <GoneLine gone={gone} deleted={t("trash.pageDeleted")} onRemove={spec.editable ? removeThis : undefined} removeLabel={t("trash.removeLine")} among={spec.among} className={spec.folds ? "ps-5" : ""} />
      )}
    </NodeViewWrapper>
  );
}

/** "10 pages in the trash", in the place of as many lines or, once opened, above them. */
function FoldedLines({ spec, lines, onOpen, onRemove }: { spec: TrashedLinkSpec; lines: () => ReturnType<typeof runAt>; onOpen: (open: boolean) => void; onRemove: () => void }) {
  const { restore, busy } = useRestore();
  const pages = lines().flatMap(({ gone }) => (typeof gone === "object" ? [gone] : []));
  return (
    <span className="in-trash flex max-w-full flex-wrap items-center gap-x-1.5 text-sm text-neutral-500 dark:text-neutral-400" data-trashed-lines={spec.folds}>
      <button
        type="button"
        aria-expanded={spec.open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onOpen(!spec.open)}
        className="in-trash-button inline-flex cursor-pointer items-center gap-1 rounded py-0.5 pe-1.5 hover:bg-neutral-100 hover:text-neutral-800 touch:min-h-11 dark:hover:bg-neutral-800 dark:hover:text-neutral-200 [&_svg]:pointer-events-none"
      >
        <ChevronRight size={14} className={`shrink-0 transition-transform ${spec.open ? "rotate-[calc(90deg*var(--nt-dir))]" : ""}`} />
        {t("trash.folded", { count: spec.folds })}
      </button>
      {/* On a phone there is only room for them below, once the lines are opened. */}
      <span className={`flex flex-wrap items-center text-xs ${spec.open ? "max-sm:basis-full" : "max-sm:hidden"}`}>
        {pages.length > 0 && pages.every(({ mayRestore }) => mayRestore) && (
          <QuietButton disabled={busy} label={t("trash.restoreAll")} icon={<RotateCcw size={13} />} onClick={() => void restore(pages.map(({ restoreId }) => restoreId))} />
        )}
        {spec.editable && <QuietButton label={t("trash.removeLines")} onClick={onRemove} />}
      </span>
    </span>
  );
}

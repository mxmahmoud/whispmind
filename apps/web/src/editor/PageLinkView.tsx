import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Link } from "react-router-dom";
import { t } from "@whispmind/shared";
import { useLinkedPage } from "../lib/queries";
import { saysGone } from "../lib/liveDocument";
import { pageTitle } from "../lib/tree";
import { pageIcon } from "../lib/icons";

/** A link to a page, with the page's icon and title as they are now. Its parts are those of the HTML in nodes.ts. */
export function PageLinkView({ node }: NodeViewProps) {
  const pageId = node.attrs.pageId as string | null;
  const page = useLinkedPage(pageId ?? "");
  // Only the server can say that there is no such page, or none for this person. After any other failure the link stays, with
  // the title it was made with.
  if (!pageId || saysGone(page.error)) {
    return (
      <NodeViewWrapper as="span" className="page-link page-link-private" contentEditable={false}>
        <span className="page-link-icon">🔒</span> {t("page.noAccess")}
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="span" contentEditable={false}>
      <Link to={`/page/${pageId}`} className="page-link" data-page-link={pageId}>
        <span className="page-link-icon">{pageIcon(page.data?.icon) ?? "📄"}</span> <span className="page-link-title">{pageTitle(page.data?.title ?? String(node.attrs.title ?? ""))}</span>
      </Link>
    </NodeViewWrapper>
  );
}

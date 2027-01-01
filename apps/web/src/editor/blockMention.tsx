import { mergeAttributes, Node } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { t, type BlockPreview } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import { pageTitle } from "../lib/tree";

const label = () => `↗ ${t("blockRef.label")}`;
const ID = /^[\w-]{1,100}$/;
/** The ids in a page, which become part of addresses: none where they aren't any, as an app that writes in the page may put there what it likes. */
function idsIn({ target, pageId }: Record<string, unknown>): { target: string; pageId: string } | null {
  return typeof target === "string" && typeof pageId === "string" && ID.test(target) && ID.test(pageId) ? { target, pageId } : null;
}

/** The block that an address leads to, when it is one of this site and nothing else ("Copy link to block"). */
export function blockOfAddress(text: string, origin = window.location.origin): { pageId: string; target: string } | null {
  const start = `${origin}/page/`;
  const [pageId, target, ...more] = text.trim().startsWith(start) ? text.trim().slice(start.length).split("#block-") : [];
  return more.length ? null : idsIn({ pageId, target });
}

/**
 * A reference to a block in a text: the beginning of that block's text, which a press leads to, also after it has moved. The page holds the
 * ids alone. What it shows is asked for each reader, by their own rights, when it is drawn and when the window comes back.
 */
export const BlockMention = Node.create<{ live: boolean; hrefFor: (pageId: string) => string }>({
  name: "blockMention",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  // Its paste comes before that of text links.
  priority: 1100,
  addOptions() {
    return { live: true, hrefFor: (id) => `/page/${id}` };
  },
  addAttributes() {
    return {
      target: { default: null, parseHTML: (el) => el.getAttribute("data-target"), renderHTML: () => ({}) },
      pageId: { default: null, parseHTML: (el) => el.getAttribute("data-page"), renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    return [{ tag: "a[data-block-mention]", priority: 60 }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const ids = idsIn(node.attrs);
    return [
      "a",
      mergeAttributes(HTMLAttributes, {
        "data-block-mention": "",
        "data-target": ids?.target ?? "",
        "data-page": ids?.pageId ?? "",
        class: `page-link${ids ? "" : " page-link-private"}`,
        href: ids ? `${this.options.hrefFor(ids.pageId)}#block-${ids.target}` : undefined,
      }),
      label(),
    ];
  },
  renderText: label,
  addNodeView() {
    return this.options.live ? ReactNodeViewRenderer(BlockMentionView, { as: "span" }) : null;
  },
  addProseMirrorPlugins() {
    const { type, options } = this;
    if (!options.live) return [];
    return [
      new Plugin({
        key: new PluginKey("blockMentionPaste"),
        props: {
          handlePaste: (view, event) => {
            const attrs = blockOfAddress(event.clipboardData?.getData("text/plain") ?? "");
            const { $from, empty } = view.state.selection;
            // With Shift it is pasted as it is, and stays a link.
            const plain = (view as unknown as { input?: { shiftKey?: boolean } }).input?.shiftKey;
            if (!attrs || !empty || plain || !$from.parent.canReplaceWith($from.index(), $from.index(), type)) return false;
            view.dispatch(view.state.tr.replaceSelectionWith(type.create(attrs), false).insertText(" ").scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});

function BlockMentionView({ node }: NodeViewProps) {
  const ids = idsIn(node.attrs);
  const { data, error } = useQuery({
    queryKey: ["block-preview", ids],
    queryFn: async () => (await api<{ block: BlockPreview }>(`/blocks/${ids!.target}/preview?page=${ids!.pageId}`)).block,
    enabled: !!ids,
    refetchOnWindowFocus: "always",
  });
  // Only the server can say that there is no such block, or none for this person. After any other failure the link stays.
  if (!ids || (error instanceof ApiError && error.status === 404))
    return (
      <NodeViewWrapper as="span" className="page-link page-link-private" contentEditable={false} data-block-mention="">
        {t("blockRef.notFound")}
      </NodeViewWrapper>
    );
  return (
    <NodeViewWrapper as="span" contentEditable={false} data-block-mention="">
      <Link to={`/page/${data?.pageId ?? ids.pageId}#block-${ids.target}`} className="page-link" title={data && pageTitle(data.pageTitle)}>
        <span className="page-link-icon">↗</span> <bdi className="page-link-title">{data ? data.text || pageTitle(data.pageTitle) : t("blockRef.label")}</bdi>
      </Link>
    </NodeViewWrapper>
  );
}

import { EditorContent, useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import type { ClientPluginInfo } from "@whispmind/shared";
import { viewExtensions } from "./extensions";
import { usePlugins } from "../plugins/registry";
import { publicPath } from "../lib/site";

/** Read-only rendering of published content (no connection to the collaboration server). */
export function PublicContent({ content, token }: { content: JSONContent; token: string }) {
  const plugins = usePlugins();
  // Plugin blocks are drawn by their plugins: wait for the list. Without it, stand-ins are shown in their place.
  if (!plugins.data && !plugins.isError) return null;
  return <PublicEditor content={content} token={token} plugins={plugins.data ?? []} />;
}

function PublicEditor({ content, token, plugins }: { content: JSONContent; token: string; plugins: ClientPluginInfo[] }) {
  const editor = useEditor(
    {
      editable: false,
      content,
      extensions: viewExtensions(content, { plugins, pageLink: { live: false, hrefFor: (id) => publicPath(token, id) }, publicToken: token }),
      editorProps: { attributes: { class: "whispmind-content nootion-content" } },
    },
    [content, token, plugins],
  );
  return <EditorContent editor={editor} />;
}

import { EditorContent, useEditor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import type { ClientPluginInfo } from "@whispmind/shared";
import { viewExtensions } from "./extensions";
import { publishedDirection } from "./blockDirection";
import { usePlugins } from "../plugins/registry";
import { publicPath } from "../lib/site";
import { uiDir } from "../lib/direction";

/** Read-only rendering of published content (no connection to the collaboration server). */
export function PublicContent({ content, token, title }: { content: JSONContent; token: string; title: string }) {
  const plugins = usePlugins();
  // Plugin blocks are drawn by their plugins: wait for the list. Without it, stand-ins are shown in their place.
  if (!plugins.data && !plugins.isError) return null;
  return <PublicEditor content={content} token={token} title={title} plugins={plugins.data ?? []} />;
}

function PublicEditor({ content, token, title, plugins }: { content: JSONContent; token: string; title: string; plugins: ClientPluginInfo[] }) {
  const pageDir = publishedDirection(content, title);
  const editor = useEditor(
    {
      editable: false,
      content,
      extensions: viewExtensions(content, { plugins, pageLink: { live: false, hrefFor: (id) => publicPath(token, id) }, publicToken: token, pageDir }),
      editorProps: { attributes: { class: "whispmind-content nootion-content" } },
    },
    [content, token, plugins, pageDir],
  );
  return <EditorContent editor={editor} dir={pageDir === uiDir() ? undefined : pageDir} />;
}

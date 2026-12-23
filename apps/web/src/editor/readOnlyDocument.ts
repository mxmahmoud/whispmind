import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { ySyncPluginKey } from "@tiptap/y-tiptap";

/**
 * Keeps an editor that takes no input from changing the shared document by itself, such as with the empty line it adds
 * after a last block that isn't text. The server refuses that of someone who may only read, and it would stay in this
 * device's copy as if they had written it. What comes from the shared document is shown as ever.
 */
export const ReadOnlyDocument = Extension.create({
  name: "readOnlyDocument",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey("readOnlyDocument"),
        filterTransaction: (tr) => !tr.docChanged || !!tr.getMeta(ySyncPluginKey) || editor.isEditable,
      }),
    ];
  },
});

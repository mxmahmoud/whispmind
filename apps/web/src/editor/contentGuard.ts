import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AnyExtension, Editor } from "@tiptap/core";
import { ySyncPluginKey, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import type * as Y from "yjs";
import { pluginNodeName, type ClientPluginInfo } from "@whispmind/shared";
import { foreignIn, PLUGIN_KIND, repair, standIns } from "./foreignBlocks";

/** The field of the shared document that holds a page (Collaboration's own default). */
const CONTENT = "default";

/** Whether the editor shows less than the document holds. It changes nothing of the document then, and takes no input. */
const isPaused = (editor: Editor) => {
  const sync = ySyncPluginKey.getState(editor.state) as { binding?: { invalidContentError: Error | null } } | undefined;
  return !!sync?.binding?.invalidContentError;
};

/**
 * Keeps in a shared page what the editor can't show, where it would delete it for everybody. The library then shows the rest and
 * takes no input until all of it fits. For a kind of block that is unknown here a stand-in is made, and the editor anew with it;
 * what fits no page is taken out, by somebody who may edit; and for anything else the page stays closed for changes, and says so.
 * A plugin may have been installed since the app was opened: the list of them is asked for again, and its block takes the stand-in's place.
 */
export function useContentGuard(doc: Y.Doc, mayEdit: boolean, plugins: ClientPluginInfo[]) {
  const qc = useQueryClient();
  const [extra, setExtra] = useState<AnyExtension[]>([]);
  const [unreadable, setUnreadable] = useState(false);
  const editor = useRef<Editor | null>(null);
  const check = useRef(() => {});
  check.current = () => {
    const at = editor.current;
    if (!at || at.isDestroyed || !isPaused(at)) return setUnreadable(false);
    const content = doc.getXmlFragment(CONTENT);
    const foreign = foreignIn(yXmlFragmentToProsemirrorJSON(content), at.schema);
    if (foreign.nodes.size || foreign.marks.size) {
      const more = standIns(foreign, at.schema);
      // Not waited for: without a connection it takes long, and nobody could write until then.
      if ([...foreign.nodes.keys()].some((kind) => PLUGIN_KIND.test(kind))) void qc.refetchQueries({ queryKey: ["plugins"], exact: true });
      if (more) setExtra((before) => [...before, ...more]);
      else setUnreadable(true);
      return;
    }
    // Nothing is taken out of a page with blocks that aren't known here: it may be right where those are.
    setUnreadable(extra.length > 0 || (mayEdit && !repair(content, at.schema)));
  };
  // The editor is made anew without the stand-ins of blocks that a plugin brought since.
  useEffect(() => {
    const brought = new Set(plugins.flatMap((plugin) => plugin.blocks.map((block) => pluginNodeName(plugin.id, block.id))));
    setExtra((before) => (before.some((one) => brought.has(one.name)) ? before.filter((one) => !brought.has(one.name)) : before));
  }, [plugins, extra]);
  // Read-only until now, what fits no page was left alone.
  useEffect(() => check.current(), [mayEdit]);
  // Somebody else may take out what couldn't be shown.
  useEffect(() => {
    if (!unreadable) return;
    const onUpdate = () => check.current();
    doc.on("update", onUpdate);
    return () => doc.off("update", onUpdate);
  }, [doc, unreadable]);

  /** Given to the library that joins the editor and the document. It calls in the middle of a change. */
  const syncOptions = useMemo(() => ({ onInvalidContent: () => void setTimeout(() => check.current(), 0) }), []);
  return {
    editor,
    /** The stand-ins, beside the extensions that the editor has: one of them may have come to be known since. */
    beside: (known: AnyExtension[]) => [...known, ...extra.filter((one) => !known.some((other) => other.name === one.name))],
    /** The editor is made anew as this changes. */
    extra,
    syncOptions,
    unreadable,
  };
}

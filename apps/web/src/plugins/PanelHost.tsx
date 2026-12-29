import { useCallback, useEffect, useRef } from "react";
import { useSyncExternalStore } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { onPagePanelsChange, pagePanels, pagePanelsVersion, unknownPanels, usePlugins } from "./registry";
import { PagePanels } from "./PagePanels";
import { publishHostPage, useHostPage, useHostPages, type HostPage } from "./hostPages";
import { insertIntoPage } from "../editor/selectionPanel";

/**
 * The round buttons of plugins and their panel, once for the whole app (in the app shell): beside pages, databases and
 * every other screen. What a panel knows about the page comes from the screen that shows one (the page sources below).
 */
export function PanelHost({ touch }: { touch: boolean }) {
  // The list is read again when a plugin registers a panel, turns on or off, or asks for it (its badge changed).
  useSyncExternalStore(onPagePanelsChange, pagePanelsVersion, pagePanelsVersion);
  const host = useHostPage();
  const pages = useHostPages();
  // Every plugin has said by then whether it has a panel to show.
  const { isSuccess: complete } = usePlugins();
  return <PagePanels all={pagePanels()} unknown={unknownPanels()} complete={complete} host={host} pages={pages} touch={touch} />;
}

/** Publishes a page for as long as the component using this is on screen; changes are passed on, not re-published. */
function usePublishedPage(page: HostPage) {
  const handle = useRef<ReturnType<typeof publishHostPage> | null>(null);
  const latest = useRef(page);
  latest.current = page;
  useEffect(() => {
    handle.current = publishHostPage(latest.current);
    return () => handle.current?.remove();
  }, []);
  const { pageId, title, canEdit, text, insert, typing } = page;
  useEffect(() => handle.current?.update({ pageId, title, canEdit, text, insert, typing }), [pageId, title, canEdit, text, insert, typing]);
}

/** In a page editor: gives the panels the page's text and a way to write in it. Draws nothing. */
export function EditorPanelSource({ editor, pageId, title, canEdit }: { editor: Editor; pageId: string; title: string; canEdit: boolean }) {
  const typing = useEditorState({ editor, selector: ({ editor: e }) => e.isFocused });
  const text = useCallback(() => editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n\n", " ").trim(), [editor]);
  const insert = useCallback(
    (content: Parameters<typeof insertIntoPage>[1]) => {
      if (canEdit) insertIntoPage(editor, content);
    },
    [editor, canEdit],
  );
  usePublishedPage({ pageId, title, canEdit, text, insert, typing });
  return null;
}

/** On a page that is no text (a database): tells the panels which page it is. Draws nothing. */
export function PagePanelSource({ pageId, title, canEdit }: { pageId: string; title: string; canEdit: boolean }) {
  usePublishedPage({ pageId, title, canEdit, text: null, insert: null, typing: false });
  return null;
}

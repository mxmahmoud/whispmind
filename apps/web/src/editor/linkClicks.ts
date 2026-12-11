import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

/**
 * Opens text links when they are clicked or tapped in the editable editor (a contenteditable link does nothing on its own).
 * A link to a page of this site opens in the app; Ctrl/Cmd+click, or a link to another site, opens a new tab.
 * Alt+click or Shift+click places the cursor in the link instead, to edit its text.
 */
export const LinkClicks = Extension.create<{ navigate: ((path: string) => void) | null }>({
  name: "linkClicks",
  addOptions() {
    return { navigate: null };
  },
  addProseMirrorPlugins() {
    const { navigate } = this.options;
    return [
      new Plugin({
        key: new PluginKey("linkClicks"),
        props: {
          // The DOM click, not ProseMirror's handleClick: ProseMirror ignores the mouse events that follow a touch, so a tap
          // on a touch screen never reaches handleClick and the browser would just put the cursor in the link.
          handleDOMEvents: {
            click: (view, event) => {
              if (event.button !== 0 || !view.editable || event.altKey || event.shiftKey) return false;
              // A click that ends selecting text (a drag, a double click) selects, it does not follow the link. The browser's
              // selection is read, not the editor's, which on a touch screen can lag behind the tap.
              if ((view.root as Document).getSelection?.()?.isCollapsed === false) return false;
              const link = (event.target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[href]");
              // Blocks drawn by their own components (page links, widgets...) handle their own links.
              if (!link || !view.dom.contains(link) || link.closest('[contenteditable="false"]')) return false;
              let url: URL;
              try {
                url = new URL(link.href, location.href);
              } catch {
                return false;
              }
              if (!/^(https?|mailto|tel):$/.test(url.protocol)) return false;
              event.preventDefault();
              if (navigate && url.origin === location.origin && !event.ctrlKey && !event.metaKey) navigate(url.pathname + url.search + url.hash);
              else window.open(url.href, "_blank", "noopener,noreferrer");
              return true;
            },
          },
        },
      }),
    ];
  },
});

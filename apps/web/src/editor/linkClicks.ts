import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { openAttachmentLink } from "../lib/attachmentLinks";
import { attachmentIdOf, isServerPath } from "../lib/serverLinks";
import { isTap, TAP_SLOP_PX, type Point } from "./tap";

type Found = { link: HTMLAnchorElement; url: URL; attachment: string | null };

/**
 * Opens text links when they are clicked or tapped in the editable editor (a contenteditable link does nothing on its own).
 * A link to a page of this site opens in the app; Ctrl/Cmd+click, or a link to another site, opens a new tab.
 * Alt+click or Shift+click places the cursor in the link instead, to edit its text.
 * On a touch screen, a tap on a link opens it the same way, without putting the cursor in it nor bringing the keyboard
 * up; a long press keeps the browser's own behaviour, which puts the cursor in the link (or selects a word of it) to
 * edit it. The tap is read from the touch events themselves, before the browser moves the cursor.
 * A link to a file of this server (`/api/attachments/<id>`) opens it in the app, like its block would (PDF viewer,
 * image viewer, download), on locked pages too: it is not a page for the router, and a new tab would leave the app
 * (a PWA window with no history, the system browser without the session in the desktop app).
 */
export const LinkClicks = Extension.create<{ navigate: ((path: string) => void) | null }>({
  name: "linkClicks",
  addOptions() {
    return { navigate: null };
  },
  addProseMirrorPlugins() {
    const { navigate } = this.options;
    // The link a single finger went down on, while the page can be edited.
    let touch: (Point & { link: HTMLAnchorElement }) | null = null;
    // When a tap last opened a link: a click the browser still makes up for that tap must not open it a second time.
    let followedTap = 0;
    return [
      new Plugin({
        key: new PluginKey("linkClicks"),
        props: {
          // The DOM click, not ProseMirror's handleClick: ProseMirror ignores the mouse events that follow a touch, so a tap
          // on a touch screen never reaches handleClick and the browser would just put the cursor in the link.
          handleDOMEvents: {
            click: (view, event) => {
              if (event.button !== 0 || event.altKey || event.shiftKey) return false;
              const link = linkAt(view.dom, event.target);
              if (!link) return false;
              // The tap that made this click was followed when the finger lifted.
              if (Date.now() - followedTap < 1000) {
                event.preventDefault();
                return true;
              }
              // A click that ends selecting text (a drag, a double click) selects, it does not follow the link. The browser's
              // selection is read, not the editor's, which on a touch screen can lag behind the tap.
              if ((view.root as Document).getSelection?.()?.isCollapsed === false) return false;
              const found = linkOf(link, event.ctrlKey || event.metaKey);
              if (!found) return false;
              // On a locked page, a link to a file is opened here (its own click, a new tab, is cancelled); the other
              // links keep their own behaviour.
              if (!view.editable && !found.attachment) return false;
              if (!followable(found)) return false;
              event.preventDefault();
              follow(found, event.ctrlKey || event.metaKey, navigate);
              return true;
            },
            touchstart: (view, event) => {
              touch = null;
              // A locked page follows its links natively (its files through the click above); two fingers zoom.
              if (!view.editable || event.touches.length !== 1) return false;
              const t = event.touches[0]!;
              const link = linkAt(view.dom, event.target);
              if (link) touch = { link, x: t.clientX, y: t.clientY, time: Date.now() };
              return false;
            },
            touchmove: (_view, event) => {
              const t = event.touches[0];
              if (touch && (!t || Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > TAP_SLOP_PX)) touch = null;
              return false;
            },
            touchcancel: () => {
              touch = null;
              return false;
            },
            touchend: (view, event) => {
              const start = touch;
              touch = null;
              const t = event.changedTouches[0];
              if (!start || !t || !view.editable || event.touches.length > 0) return false;
              if (!isTap(start, { x: t.clientX, y: t.clientY, time: Date.now() })) return false;
              // Still on the same link where the finger lifts.
              const under = document.elementFromPoint(t.clientX, t.clientY);
              if (under && linkAt(view.dom, under) !== start.link) return false;
              const found = linkOf(start.link, false);
              if (!found || !followable(found)) return false;
              // No caret, no keyboard, and none of the mouse events or click a tap is followed by.
              event.preventDefault();
              followedTap = Date.now();
              follow(found, false, navigate);
              return true;
            },
          },
        },
      }),
    ];
  },
});

/** Whether the editor opens this link itself: not an address such as javascript: or data:. */
function followable(found: Found): boolean {
  return !!found.attachment || /^(https?|mailto|tel):$/.test(found.url.protocol);
}

/** Opens a link of the editor that is followable. */
function follow(found: Found, newTab: boolean, navigate: ((path: string) => void) | null) {
  const { url } = found;
  // A file of this server opens like its block (unless a new tab is asked for: it has no attachment then).
  if (found.attachment) return void openAttachmentLink(found.attachment, found.link.textContent?.trim() ?? "");
  // Only the app's pages go through the router: the server's own paths are not pages.
  if (navigate && url.origin === location.origin && !isServerPath(url) && !newTab) navigate(url.pathname + url.search + url.hash);
  else window.open(url.href, "_blank", "noopener,noreferrer");
}

/** The text link of the editor an event landed in, if any. */
function linkAt(root: HTMLElement, target: EventTarget | null): HTMLAnchorElement | null {
  const link = (target as HTMLElement | null)?.closest?.<HTMLAnchorElement>("a[href]");
  // Blocks drawn by their own components (page links, files, widgets...) handle their own links.
  if (!link || !root.contains(link) || link.closest('[contenteditable="false"]')) return null;
  return link;
}

/** A link with its address, and the attachment it points at unless a new tab is asked for. */
function linkOf(link: HTMLAnchorElement, newTab: boolean): Found | null {
  let url: URL;
  try {
    url = new URL(link.href, location.href);
  } catch {
    return null;
  }
  return { link, url, attachment: newTab ? null : attachmentIdOf(url) };
}

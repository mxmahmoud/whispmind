// What the round buttons of plugins (and the panel they open) know about the page being shown. The panels live in the
// app shell (PanelHost.tsx), so that every screen has them; the screens that show a page publish it here, and take it
// back when they go. A row opened over a page publishes its own: the latest one counts, and the one before it
// comes back when that one goes.
import { useSyncExternalStore } from "react";
import type { JSONContent } from "@tiptap/core";

/** A page on screen, as the screen that shows it describes it. */
export interface HostPage {
  pageId: string;
  title: string;
  canEdit: boolean;
  /** The page as plain text, as it is now; null for pages that have no text (databases). */
  text: (() => string) | null;
  /** Puts content in the page; null for pages that take none (databases). */
  insert: ((content: string | JSONContent[]) => void) | null;
  /** The reader is typing in the page: on a phone, the buttons step aside. */
  typing: boolean;
}

interface Entry {
  page: HostPage;
}

const stack: Entry[] = [];
const listeners = new Set<() => void>();
let top: HostPage | null = null;
// Every page on the stack, the latest last. A new array whenever anything on the stack changed.
let all: HostPage[] = [];

function changed() {
  all = stack.map((e) => e.page);
  top = all.length ? all[all.length - 1]! : null;
  for (const l of listeners) l();
}

/** The latest page with this id in the list. */
function lastWith(pages: HostPage[], pageId: string | null): HostPage | null {
  if (!pageId) return null;
  for (let i = pages.length - 1; i >= 0; i--) if (pages[i]!.pageId === pageId) return pages[i]!;
  return null;
}

const same = (a: HostPage, b: HostPage) => (Object.keys(a) as (keyof HostPage)[]).every((k) => a[k] === b[k]);

/** Publishes a page; `update` changes it where it is in the stack, `remove` takes it back. */
export function publishHostPage(page: HostPage): { update: (page: HostPage) => void; remove: () => void } {
  const entry: Entry = { page };
  stack.push(entry);
  changed();
  return {
    update(next) {
      if (same(entry.page, next)) return;
      entry.page = next;
      changed();
    },
    remove() {
      const at = stack.indexOf(entry);
      if (at < 0) return;
      stack.splice(at, 1);
      changed();
    },
  };
}

/** The page to attach panels to now, or null on screens that show none. */
export const currentHostPage = (): HostPage | null => top;

/** Every page on screen, a row opened over a page after it. */
export const hostPages = (): HostPage[] => all;

/** The page with this id on screen, as it is now. */
export const hostPageById = (pageId: string): HostPage | null => lastWith(all, pageId);

/**
 * The page a panel that was opened beside `anchor` still belongs to: that page, for as long as it is on screen, even
 * when a row is opened over it. Null once it has gone, and for a panel that was opened with no page.
 */
export const anchoredPage = (pages: HostPage[], anchor: string | null): HostPage | null => lastWith(pages, anchor);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The page on screen, now and when it changes. */
export const useHostPage = (): HostPage | null => useSyncExternalStore(subscribe, currentHostPage, currentHostPage);

// --- A panel that an address asks for ---

let asked: string | null = null;

/** Opens the panel of this plugin once it is there: "/?panel=assistant" (AppShell). Null: no longer. */
export function askForPanel(pluginId: string | null) {
  asked = pluginId;
  changed();
}

/** The panel asked for, until it opens. */
export const askedPanel = (): string | null => asked;
export const useAskedPanel = (): string | null => useSyncExternalStore(subscribe, askedPanel, askedPanel);

/** Every page on screen, now and when it changes. */
export const useHostPages = (): HostPage[] => useSyncExternalStore(subscribe, hostPages, hostPages);

/**
 * The panels a screen shows: those of the whole app everywhere, and the others (as before) only beside a page with
 * text of its own that can be read and written: not on a database, nor on a screen with no page.
 */
export function availablePanels<T extends { panel: { scope?: "page" | "app" } }>(panels: T[], host: HostPage | null): T[] {
  return panels.filter(({ panel }) => panel.scope === "app" || (host !== null && host.text !== null));
}

/** What `render` of a panel receives for the page on screen (`host` is null on a screen with no page). */
export function panelContext(scope: "page" | "app" | undefined, host: HostPage | null, close: () => void) {
  // The title as it is now, of the page this panel is beside (a row opened over it has its own).
  const title = () => (host ? (hostPageById(host.pageId)?.title ?? host.title) : (currentHostPage()?.title ?? ""));
  if (scope === "app") {
    return {
      pageId: host?.pageId ?? null,
      title,
      text: host?.text ?? null,
      canEdit: host?.canEdit ?? false,
      insert: host?.insert ?? null,
      close,
    };
  }
  // A panel of pages is only shown beside a page with text (see availablePanels), so `host` is set.
  const page = host!;
  return { pageId: page.pageId, title, text: page.text!, canEdit: page.canEdit, insert: page.insert ?? (() => {}), close };
}

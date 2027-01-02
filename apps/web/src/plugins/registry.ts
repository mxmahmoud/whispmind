import * as React from "react";
import { createRoot } from "react-dom/client";
import { useQuery } from "@tanstack/react-query";
import { currentLocale, FormulaError, t, registerFormulaFunction, type ClientPluginInfo, type Locale } from "@whispmind/shared";
import { api, ApiError } from "../lib/api";
import type { SelectionPanel } from "../editor/selectionPanel";
import type { JSONContent } from "@tiptap/core";
import { HelpSign } from "../components/HelpSign";
import { Button, Modal } from "../components/ui";
import { Markdown } from "../components/Markdown";
import { aiUi } from "../ai";
import { askConfirm, askText, showAlert } from "../lib/confirm";
import { copyText } from "../lib/browser";
import { focusOnOpen, keepEditorUnfocused } from "../lib/mobile";
import type { UploadedFile } from "../editor/upload";

/** What a plugin block's component receives. */
export interface PluginBlockProps {
  /** The block's data, as last saved. */
  data: Record<string, unknown>;
  /** Saves new data for the block (it is stored in the page and shared live with other editors). */
  setData: (data: Record<string, unknown>) => void;
  /** False for readers and on public pages. */
  editable: boolean;
  /** The page the block is in; null on public pages (whose readers may not be signed in). */
  pageId: string | null;
}

/** What the cell of a plugin's column type receives. */
export interface PluginPropertyCellProps {
  /** The text the cell keeps (the plugin decides what it holds: a number, JSON…), or null when empty. */
  value: string | null;
  /** Saves a new value (null empties the cell). */
  setValue: (value: string | null) => void;
  /** False for readers and on public pages. */
  editable: boolean;
  /** "table": a compact cell, one line high. "panel": the properties of an opened row, or a card. */
  variant: "table" | "panel";
}

/** Somewhere else files can come from (a cloud drive…): offered next to "upload" in pages and "File" columns. */
export interface PluginFileSource {
  /** Shown as "From <label>" and as a "/" command. */
  label: string;
  /** An emoji. */
  icon?: string;
  /** Extra words that find it in the "/" menu. */
  keywords?: string;
  /**
   * Lets the user pick files and attaches copies of them to the page; resolves with nothing when cancelled. `accept`,
   * when given, is the start of the types of file that can be picked ("video/" in a video block).
   */
  pick: (ctx: { pageId: string; multiple: boolean; accept?: string }) => Promise<UploadedFile[] | undefined | null>;
}

/** What an entry of the selection menu receives when it is chosen. */
export interface SelectionActionContext {
  /** The selected passage, as plain text (blocks separated by a blank line). */
  text: string;
  /** The page being edited. */
  pageId: string;
  /**
   * Shows a panel in the page, right under the passage (which stays highlighted), and draws `render`'s result in it.
   * The panel puts its result in the page with `replace`, `insertAfter` or `insertBelow` (plain text, or editor blocks
   * as JSON), or goes away with `close`; Escape closes it too.
   */
  showPanel: (render: (panel: SelectionPanel) => React.ReactNode) => SelectionPanel;
}

/** Entries a plugin adds to the menu shown on a selection, for people who may edit the page. */
export interface PluginSelectionMenu {
  /** Name of the menu button. */
  label: string;
  /** An emoji. */
  icon?: string;
  /** A line under the entries (to say where the text goes…), read each time the menu opens. */
  note?: () => string | null | undefined;
  /** Hides the menu while it returns false (the plugin isn't set up…). */
  visible?: () => boolean;
  actions: { id: string; label: string; icon?: string; run: (ctx: SelectionActionContext) => unknown }[];
}

/** What the render function of a plugin's page panel receives (for a panel of pages: one that has no `scope`). */
export interface PagePanelContext {
  /** The page open. */
  pageId: string;
  /** Its title, and its text as plain text (blocks separated by a blank line), as they are now. */
  title: () => string;
  text: () => string;
  /** False when the person may only read the page. */
  canEdit: boolean;
  /** Puts content in the page below the cursor, or at its end (plain text, or editor blocks as JSON). */
  insert: (content: string | JSONContent[]) => void;
  /** Closes the panel. */
  close: () => void;
}

/**
 * What the render function of a panel with `scope: "app"` receives. The panel is shown on every screen, so there may be
 * no page: then `pageId`, `text` and `insert` are null and `title()` is empty. On a database, `text` and `insert` are
 * null and `pageId` is the database's.
 */
export interface AppPanelContext {
  pageId: string | null;
  title: () => string;
  text: (() => string) | null;
  canEdit: boolean;
  insert: ((content: string | JSONContent[]) => void) | null;
  close: () => void;
}

interface PanelBase {
  label: string;
  /** An emoji. */
  icon?: string;
  /** Hides the button while it returns false. */
  visible?: () => boolean;
  /**
   * Whether the plugin knows by now if the panel is to be shown. While it returns false (its server didn't answer), an address that asks
   * for the panel is told that it can't be reached, not that there is none. Read again after `refresh()`.
   */
  ready?: () => boolean;
  /** Keeps the panel open when another page is opened, while it returns true (a chat about every page…). */
  keepOpen?: () => boolean;
  /**
   * Adds buttons to the panel's header that make it wider, or fill the window (full size, which Escape leaves first).
   * The size is remembered on this device. Without it the panel keeps its one, small size.
   */
  resizable?: boolean;
  /**
   * A dot on the round button while it returns true (an answer is waiting…) or "working" (nothing to see yet): the
   * button's name says which. Read again after `refresh()`.
   */
  badge?: () => boolean | "working";
}

/** A round button at the bottom right of pages, which opens a panel beside the page (a chat…). */
export type PluginPagePanel =
  | (PanelBase & {
      /** The panel is shown beside the pages that have text (not on databases or other screens). */
      scope?: "page";
      render: (ctx: PagePanelContext) => React.ReactNode;
    })
  | (PanelBase & {
      /** The panel is shown everywhere in the app, whether a page is on screen or not. */
      scope: "app";
      render: (ctx: AppPanelContext) => React.ReactNode;
    });

/** Returned by `registerPagePanel`. */
export interface PagePanelHandle {
  /** Asks the app to read `visible()` and `badge()` again (they are not watched). */
  refresh: () => void;
}

/** The object given to a plugin's browser code: `export function activate(whispmind) { … }`. */
export interface ClientPluginApi {
  id: string;
  /** The app's React: plugins must use this one, not bundle their own. */
  React: typeof React;
  /**
   * Calls one of the plugin's server routes: api("/preview?url=…"). Rejects with an error that has the server's
   * `message`, `status`, `code` and, when the route gave some, `details`.
   */
  api: <T = unknown>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;
  /**
   * Calls one of the plugin's server routes and hands over the answer as it arrives (for a route that returns
   * `whispmind.stream(…)`): read `response.body`. Throws, like `api`, when the route answers with an error. A Blob as
   * `body` is sent as it is, under its own type (a recording: "audio/webm"); anything else as JSON.
   */
  fetch: (path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }) => Promise<Response>;
  /** Adds entries to the menu shown on a selection (one menu per plugin: a second call replaces the first). */
  registerSelectionMenu: (menu: PluginSelectionMenu) => void;
  /**
   * Adds a round button at the bottom right of pages, opening a panel beside the page (one per plugin); `scope: "app"`
   * shows it on every screen. Returns `{ refresh }`, to have `visible()` and `badge()` read again.
   */
  registerPagePanel: (panel: PluginPagePanel) => PagePanelHandle;
  /** Renders a block declared in the manifest. */
  registerBlock: (blockId: string, component: React.ComponentType<PluginBlockProps>) => void;
  /** Draws and edits the cells of a column type declared in the manifest. */
  registerPropertyType: (typeId: string, spec: { Cell: React.ComponentType<PluginPropertyCellProps> }) => void;
  /** Language of the interface ("en", "fr"…). The page reloads when it changes. */
  locale: Locale;
  /** Adds a place to pick files from. */
  registerFileSource: (source: PluginFileSource) => void;
  /** Pieces of the app's interface, so that plugins look like the rest of Whispmind. */
  ui: {
    /** A dialog box: { title, help, onClose, wide, children }. `help` waits behind a help sign after the title. */
    Modal: typeof Modal;
    /**
     * The help sign, a small "i" that holds an explanation: { about, children }. `about` is the name of what it explains, `children` a
     * text or elements. It stands after that name, never in its <label>, heading or button. What leaves the server, costs or can't be undone
     * stays in sight beside it, in a few words.
     */
    Help: typeof HelpSign;
    /** A button: { variant: "primary" | "ghost" | "danger", ...button props }. */
    Button: typeof Button;
    /** Shows what `render` draws above the page, until it calls `close(value)`; resolves with that value. */
    showDialog: <T>(render: (close: (value?: T) => void) => React.ReactNode) => Promise<T | undefined>;
    /**
     * Asks a question in the app's own dialog, instead of the browser's confirm(), which the macOS desktop app never
     * shows (it answers "Cancel" at once). Resolves true on its confirm button; `danger` makes that button red.
     */
    confirm: (message: string, options?: { confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
    /**
     * Shows a message in the app's own dialog, with an OK button, instead of the browser's alert(), which the macOS
     * desktop app never shows. Resolves once it is closed. Messages already on screen or waiting are not shown twice.
     */
    alert: (message: string) => Promise<void>;
    /**
     * Asks for a line of text in the app's own dialog, instead of the browser's prompt(), which the macOS desktop app
     * never shows (it answers null at once). Resolves with the text typed, or null when cancelled.
     */
    prompt: (message: string, options?: { placeholder?: string; initial?: string; type?: "text" | "url"; confirmLabel?: string }) => Promise<string | null>;
    /**
     * Copies a text to the clipboard, also where the browser has no navigator.clipboard (a server opened at a plain
     * http address). Resolves false when the browser refused: say so. Call it from the click itself.
     */
    copyText: (text: string) => Promise<boolean>;
    /**
     * Whether a field takes the focus as it appears: not after a tap, where the keyboard would come up over what the
     * tap opened. For `autoFocus` in a block; in a dialog, `Modal` sees to it.
     */
    focusOnOpen: () => boolean;
    /**
     * For a "mousedown" inside a block: after a tap that isn't on a text field, keeps the editor around the block from
     * taking the focus and bringing up the keyboard. The app does it for every block by itself. Only a block that stops
     * its presses (`stopPropagation`) calls it, from a listener of its own in the capture phase.
     */
    keepEditorUnfocused: (press: MouseEvent) => void;
    /**
     * Draws text written in Markdown (an answer, a note) as the app's own elements: headings, lists, tables, quotes,
     * code with a copy button, bold, italics, links. Nothing in the text can run: HTML is shown as text, an image is
     * a link with its label, only http, https, mailto and page links are followed, and a link to another site names
     * its address and asks before it opens. `cite(n, key)` draws a citation such as [2] (return nothing for a number
     * that is not a source and it stays text); `onExternalLink(url)` replaces the question and the new tab.
     */
    Markdown: typeof Markdown;
    /**
     * The assistant's chat and AI runs: ChangeCards, ApplyAtOnce, EffortPicker, consentWords and the voice for a chat;
     * RunCard, ProposalList and the hooks useAiInfo and useRun for a run; RunOffer, RunMode and StepsButton for a plugin
     * that starts runs itself, which the assistant's own chat no longer does (see ai/index.ts). Starting a run is the
     * job of the plugin's server part (`whispmind.ai.runs.start`).
     */
    ai: typeof aiUi;
  };
}

/** Draws a dialog in a root of its own, outside the page's content (whose styles it must not inherit). */
function showDialog<T>(render: (close: (value?: T) => void) => React.ReactNode): Promise<T | undefined> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const close = (value?: T) => {
      root.unmount();
      host.remove();
      resolve(value);
    };
    root.render(React.createElement(React.Fragment, null, render(close)));
  });
}

const renderers = new Map<string, React.ComponentType<PluginBlockProps>>();
const loaded = new Map<string, Promise<void>>();
const formulaStubs = new Map<string, () => void>();
const enabled = new Set<string>();
const sources = new Map<string, PluginFileSource>();
const cells = new Map<string, React.ComponentType<PluginPropertyCellProps>>();
const selectionMenuList = new Map<string, PluginSelectionMenu>();
const pagePanelList = new Map<string, PluginPagePanel>();
const panelListeners = new Set<() => void>();
let panelsVersion = 0;

/** Tells whoever shows the panels that they, or what decides if they show, have changed. */
function panelsChanged() {
  panelsVersion++;
  for (const l of panelListeners) l();
}

/** For `useSyncExternalStore`: a number that changes whenever the panels do. */
export const pagePanelsVersion = () => panelsVersion;
export const onPagePanelsChange = (listener: () => void) => {
  panelListeners.add(listener);
  return () => void panelListeners.delete(listener);
};

/** Page panels of enabled plugins, those that want to be shown now. */
export const pagePanels = () =>
  [...pagePanelList.entries()].filter(([id, p]) => enabled.has(id) && (p.visible?.() ?? true)).map(([id, panel]) => ({ id, panel }));

/** Those of which nobody knows yet whether they are to be shown, as their server hasn't answered. */
export const unknownPanels = () => [...pagePanelList.entries()].filter(([id, p]) => enabled.has(id) && p.ready?.() === false).map(([id]) => id);

/** Selection menus of enabled plugins, those that want to be shown now. */
export const selectionMenus = () =>
  [...selectionMenuList.entries()].filter(([id, m]) => enabled.has(id) && m.actions.length && (m.visible?.() ?? true)).map(([id, menu]) => ({ id, menu }));

/** A plugin route, its answer handed over as it arrives. */
export async function pluginFetch(pluginId: string, path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<Response> {
  let res: Response;
  const file = init.body instanceof Blob ? init.body : null;
  try {
    res = await fetch(`/api/plugins/${pluginId}${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      credentials: "same-origin",
      headers: init.body === undefined ? {} : { "content-type": file ? file.type : "application/json" },
      body: init.body === undefined ? undefined : (file ?? JSON.stringify(init.body)),
      signal: init.signal,
    });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new ApiError(0, "offline", t("offline.unavailable"));
  }
  if (!res.ok) {
    const data = res.headers.get("content-type")?.includes("application/json") ? await res.json().catch(() => null) : null;
    throw new ApiError(res.status, data?.error ?? "error", data?.message ?? t("common.errorStatus", { status: res.status }), data?.details);
  }
  return res;
}

/** Places to pick files from, of enabled plugins. */
export const fileSources = () => [...sources.entries()].filter(([id]) => enabled.has(id)).map(([, s]) => s);

/** The cell component of a plugin's column type, when the plugin is on. */
export const propertyCell = (pluginId: string, typeId: string) => (enabled.has(pluginId) ? cells.get(`${pluginId}.${typeId}`) : undefined);

export const blockRenderer = (pluginId: string, blockId: string) => (enabled.has(pluginId) ? renderers.get(`${pluginId}.${blockId}`) : undefined);

async function loadClient(p: ClientPluginInfo) {
  const sdk: ClientPluginApi = {
    id: p.id,
    React,
    locale: currentLocale(),
    api: (path, init) => api(`/plugins/${p.id}${path}`, init),
    fetch: (path, init) => pluginFetch(p.id, path, init),
    registerSelectionMenu: (menu) => {
      selectionMenuList.set(p.id, menu);
    },
    registerPagePanel: (panel) => {
      pagePanelList.set(p.id, panel);
      panelsChanged();
      return { refresh: panelsChanged };
    },
    registerBlock: (blockId, component) => {
      renderers.set(`${p.id}.${blockId}`, component);
    },
    registerPropertyType: (typeId, spec) => {
      cells.set(`${p.id}.${typeId}`, spec.Cell);
    },
    registerFileSource: (source) => {
      sources.set(p.id, source);
    },
    ui: { Modal, Button, Help: HelpSign, showDialog, confirm: askConfirm, alert: showAlert, prompt: askText, copyText, focusOnOpen, keepEditorUnfocused, Markdown, ai: aiUi },
  };
  try {
    const mod = await import(/* @vite-ignore */ p.clientUrl!);
    const activate = mod.activate ?? mod.default;
    if (typeof activate === "function") await activate(sdk);
  } catch (e) {
    // One broken plugin must not break the editor: its blocks show a placeholder.
    console.warn(`Plugin ${p.id}: could not load its browser code`, e);
  }
}

async function loadPlugins(): Promise<ClientPluginInfo[]> {
  const { plugins } = await api<{ plugins: ClientPluginInfo[] }>("/plugins");
  enabled.clear();
  for (const p of plugins) if (p.enabled) enabled.add(p.id);
  await Promise.all(
    plugins
      .filter((p) => p.enabled && p.clientUrl)
      .map((p) => {
        let promise = loaded.get(p.clientUrl!);
        if (!promise) loaded.set(p.clientUrl!, (promise = loadClient(p)));
        return promise;
      }),
  );
  // Formula functions of plugins are computed by the server; the editor only needs to know them.
  const names = new Set<string>();
  for (const f of plugins.flatMap((p) => p.formulaFunctions)) {
    names.add(f.name);
    if (formulaStubs.has(f.name)) continue;
    try {
      const run = () => {
        throw new FormulaError(t("formula.error.serverOnly", { name: f.name }));
      };
      formulaStubs.set(f.name, registerFormulaFunction(f.name, { min: f.min, max: f.max, help: f.help, run }));
    } catch {
      // Same name as a built-in function: the server refused it too.
    }
  }
  for (const [name, remove] of formulaStubs) if (!names.has(name)) (remove(), formulaStubs.delete(name));
  // Turning a plugin on or off shows or hides its panel.
  panelsChanged();
  return plugins;
}

/** Column types that enabled plugins add to databases. */
export function usePluginPropertyTypes() {
  const plugins = usePlugins().data ?? [];
  return plugins.filter((p) => p.enabled).flatMap((p) => p.propertyTypes.map((type) => ({ pluginId: p.id, ...type })));
}

/** Installed plugins, with the browser code of the enabled ones loaded. Pages wait for it: their content may hold plugin blocks. */
export function usePlugins() {
  return useQuery({ queryKey: ["plugins"], queryFn: loadPlugins, staleTime: Infinity, retry: 5 });
}

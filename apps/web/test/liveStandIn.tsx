import { act, useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import * as Y from "yjs";
import { APP_OUTDATED, atLeast, READ_AGAIN_HEADER, t } from "@whispmind/shared";
import { FakeDocument, type FakeNode } from "./fakeDom";

// What the tests of an open page's connection share: a server that answers the app's requests and holds the live
// connections (the editor's own client talks to it, so its closings, refusals and retries are the real ones), this
// device's copy of a page, and an editor without a view. Time is the tests' own: `pass` lets it go by.

/* ---------- What the live connection says, byte by byte ---------- */

const uint = (n: number): number[] => (n < 128 ? [n] : [(n & 127) | 128, ...uint(n >>> 7)]);
const bytes = (data: Uint8Array) => [...uint(data.length), ...data];
const text = (s: string) => bytes(new TextEncoder().encode(s));

class Reader {
  at = 0;
  constructor(private data: Uint8Array) {}
  uint(): number {
    let n = 0;
    for (let shift = 0; ; shift += 7) {
      const b = this.data[this.at++]!;
      n |= (b & 127) << shift;
      if (b < 128) return n;
    }
  }
  bytes() {
    const length = this.uint();
    return this.data.slice(this.at, (this.at += length));
  }
  text() {
    return new TextDecoder().decode(this.bytes());
  }
}

const SYNC = 0;
const AWARENESS = 1;
const AUTH = 2;
const CLOSE = 7;
const SYNC_STATUS = 8;

/* ---------- The server ---------- */

interface Open {
  socket: FakeSocket;
  person: string;
  /** The documents let in on it, and whether they take changes. */
  documents: Map<string, { readOnly: boolean }>;
}

export const server = {
  /** Whose cookie the browser has now. */
  signedIn: "alex" as string | null,
  reachable: true,
  /** The role of the person in this browser on the document, if any, and its lock. */
  role: "editor" as "full" | "editor" | "commenter" | "viewer" | null,
  locked: false,
  /** Turned away on the live connection, whatever the requests answer (a proxy that passes a wrong address on, say). */
  turnsAway: null as "socket" | "document" | null,
  /** The live connection takes no changes, whatever the requests answer. */
  opensReadOnly: false,
  /** The page holds a kind of block that this app is too old for. */
  outdated: false,
  /** The documents it lets nobody into. */
  refuses: new Set<string>(),
  /** What comes over live connections gets lost on its way, and nobody has noticed. */
  deaf: false,
  /** Answers of requests wait for this. */
  held: null as Promise<void> | null,
  /** The next requests to these addresses are answered with 503, so many times each. */
  fails: {} as Record<string, number>,
  /** The service worker answers from its copies. */
  copies: false,
  /** A proxy in front of the server answers with a page of its own. */
  proxyPage: false,
  /** Something in front of the server answers the line with the news with this status instead. */
  newsRefused: null as number | null,
  doc: new Y.Doc(),
  open: new Set<Open>(),
  /** The requests, and the changes that came over live connections, in order. */
  requests: [] as string[],
  /** When each of the requests came. */
  times: [] as number[],
  /** The requests for a page that count as a visit to it. */
  visits: [] as string[],
  changes: [] as { person: string; at: number }[],
  /** The words the editors came with. */
  tokens: [] as string[],
  /** The documents that were opened, in order. */
  opened: [] as string[],

  /** Ends the connections, as the server does when access, the sign-in or the lock may have changed. */
  end(code = 4000) {
    act(() => [...server.open].forEach(({ socket }) => socket.closed(code)));
  },
  /** Closes the document alone; the connection it was open on stays. */
  closeDocument(name: string) {
    act(() => {
      for (const open of server.open) if (open.documents.delete(name)) open.socket.receive([...text(name), CLOSE, ...text("Reset Connection")]);
    });
  },
  /** Other people who have the document open, by name. */
  others(name: string, people: string[]) {
    const states = people.flatMap((person, i) => [...uint(1000 + i), ...uint(1), ...text(JSON.stringify({ user: { name: person, color: "#7c3aed" } }))]);
    const update = bytes(Uint8Array.from([...uint(people.length), ...states]));
    act(() => [...server.open].forEach(({ socket, documents }) => documents.has(name) && socket.receive([...text(name), AWARENESS, ...update])));
  },
  /** The network goes, and nobody says why. */
  drop() {
    server.reachable = false;
    server.end(1006);
  },
  text: () => server.doc.getXmlFragment("default").toString(),
};

function answer(path: string): Response {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...(server.copies ? { "x-whispmind-offline": "1" } : {}) } });
  if (server.proxyPage) return new Response("<h1>Sign in to the proxy</h1>", { headers: { "content-type": "text/html" } });
  if (path === "/setup") return json(200, { needsSetup: false });
  if (path === "/plugins") return json(200, { plugins: [] });
  if (!server.signedIn) return json(401, { error: "unauthorized", message: "Not signed in" });
  if (path === "/auth/me") return json(200, { user: { id: server.signedIn, name: server.signedIn, role: "member", locale: "en" } });
  if (path === "/pages/p1" || path === "/synced-blocks/p1") {
    if (!server.role) return json(404, { error: "not_found", message: "Not found" });
    const page = { id: "p1", workspaceId: "w1", title: "Ideas", kind: "page", role: server.role, locked: server.locked, pages: [], host: { id: "h1", title: "Host", icon: null } };
    return json(200, path.startsWith("/pages") ? { page } : { block: page });
  }
  return json(200, { users: [], groups: [], pages: [], workspaces: [] });
}

async function fakeFetch(url: string, init: { signal?: AbortSignal; headers?: Record<string, string> } = {}) {
  const asked = url.replace(/^\/api/, "");
  const path = asked.replace("?visit=false", "");
  server.requests.push(asked);
  server.times.push(Date.now());
  if (/^\/pages\/[^/?]+$/.test(asked) && !init.headers?.[READ_AGAIN_HEADER]) server.visits.push(asked);
  const gone = new Promise<never>((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
  await Promise.race([server.held ?? new Promise((r) => setTimeout(r, 5)), gone]);
  if (!server.reachable) throw new TypeError("Failed to fetch");
  if (server.fails[asked]) {
    server.fails[asked]!--;
    return new Response(JSON.stringify({ error: "internal", message: "Something went wrong" }), { status: 503, headers: { "content-type": "application/json" } });
  }
  return answer(path);
}

/** A browser's websocket, with the server's side of it: apps/server/src/collab.ts in small. */
class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  readyState = 0;
  binaryType = "";
  open: Open | null = null;
  constructor(public url: string) {
    super();
    setTimeout(() => {
      if (this.readyState) return;
      if (!server.reachable) return this.closed(1006);
      this.readyState = 1;
      this.dispatchEvent(new Event("open"));
      if (!server.signedIn || server.turnsAway === "socket") return this.closed(4401);
      server.open.add((this.open = { socket: this, person: server.signedIn, documents: new Map() }));
    }, 5);
  }
  closed(code: number) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    if (this.open) server.open.delete(this.open);
    this.dispatchEvent(Object.assign(new Event("close"), { code, reason: "" }));
  }
  /** The closing is a handshake: the browser hears of it a moment later. */
  close() {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    if (this.open) server.open.delete(this.open);
    setTimeout(() => this.closed(1005), 5);
  }
  receive(message: number[]) {
    if (this.readyState === 1) this.dispatchEvent(Object.assign(new Event("message"), { data: Uint8Array.from(message).buffer }));
  }
  send(data: Uint8Array) {
    const open = this.open;
    if (this.readyState !== 1 || !open || server.deaf) return;
    const read = new Reader(data);
    const name = read.text();
    const type = read.uint();
    const reply = (...message: number[]) => void setTimeout(() => this.receive([...text(name), ...message]), 5);
    if (type === AUTH) {
      read.uint();
      const token = read.text();
      server.tokens.push(token);
      const readOnly = server.opensReadOnly || server.locked || !atLeast(server.role, "editor");
      if (!server.role || server.refuses.has(name) || server.turnsAway === "document" || (token !== open.person && token !== "session")) return reply(AUTH, 1, ...text("permission-denied"));
      if (server.outdated) return reply(AUTH, 1, ...text(APP_OUTDATED));
      open.documents.set(name, { readOnly });
      server.opened.push(name);
      return reply(AUTH, 2, ...text(readOnly ? "readonly" : "read-write"));
    }
    const document = open.documents.get(name);
    if (type !== SYNC || !document) return;
    const step = read.uint();
    const content = read.bytes();
    if (step === 0) {
      reply(SYNC, 0, ...bytes(Y.encodeStateVector(server.doc)));
      return reply(SYNC, 1, ...bytes(Y.encodeStateAsUpdate(server.doc, content)));
    }
    if (document.readOnly) return reply(SYNC_STATUS, step === 1 && Y.snapshotContainsUpdate(Y.snapshot(server.doc), content) ? 1 : 0);
    const before = server.text();
    Y.applyUpdate(server.doc, content);
    if (server.text() !== before) server.changes.push({ person: open.person, at: Date.now() });
    reply(SYNC_STATUS, 1);
  }
}

/**
 * In the place of EventSource, the browser's line with the news: apps/server/src/events.ts in small. Cut off, or without
 * a network, the browser opens it again by itself after 5 seconds; answered with anything but the news, it gives up.
 */
export class NewsLine {
  static readonly CLOSED = 2;
  static made: NewsLine[] = [];
  readyState = 0;
  onopen = () => {};
  onerror = () => {};
  onmessage: (e: { data: string }) => void = () => {};
  constructor(public url: string) {
    NewsLine.made.push(this);
    this.connect(5);
  }
  private connect(after: number) {
    setTimeout(() => {
      if (this.readyState !== 0) return;
      if (!server.reachable) return this.cut();
      if (server.newsRefused || !server.signedIn) return this.refuse();
      this.readyState = 1;
      act(() => this.onopen());
    }, after);
  }
  /** The server ends it, or the network goes. */
  cut() {
    this.readyState = 0;
    this.connect(5000);
    act(() => this.onerror());
  }
  refuse() {
    this.readyState = 2;
    act(() => this.onerror());
  }
  close() {
    this.readyState = 2;
  }
}

/* ---------- This device's copy ---------- */

/** Stands in for y-indexeddb: a store per page, which another tab can delete, and which may not open at all. */
export class LocalCopy {
  static stores = new Map<string, Uint8Array[]>();
  /** What is kept beside a page's store, by the page's store and its own name. */
  static marks = new Map<string, unknown>();
  static opened = new Set<LocalCopy>();
  /** Storage is blocked, as in some private windows. */
  static blocked = false;
  /** Reading the store takes this long. */
  static delay = 1;
  db: EventTarget | null = null;
  whenSynced: Promise<LocalCopy>;
  private closed = false;
  constructor(
    public name: string,
    public doc: Y.Doc,
  ) {
    this.whenSynced = new Promise((resolve) => {
      if (LocalCopy.blocked) return;
      setTimeout(() => {
        if (this.closed) return;
        this.db = new EventTarget();
        LocalCopy.opened.add(this);
        for (const update of LocalCopy.stores.get(name) ?? []) Y.applyUpdate(doc, update, this);
        LocalCopy.stores.set(name, [Y.encodeStateAsUpdate(doc)]);
        resolve(this);
      }, LocalCopy.delay);
    });
    doc.on("update", this.store);
  }
  private store = (update: Uint8Array, origin: unknown) => {
    if (!this.db || origin === this) return;
    // As in a browser: what listens to the document after this one doesn't hear of the change.
    if (this.closed) throw new Error("InvalidStateError: The database connection is closing.");
    LocalCopy.stores.get(this.name)!.push(update);
  };
  private async beside<T>(use: (marks: Map<string, unknown>, name: string) => T, key: string): Promise<T> {
    if (LocalCopy.blocked || this.closed) throw new Error("InvalidStateError: The database connection is closing.");
    return use(LocalCopy.marks, `${this.name} ${key}`);
  }
  get = (key: string) => this.beside((marks, name) => marks.get(name), key);
  set = (key: string, value: unknown) => this.beside((marks, name) => void marks.set(name, value), key);
  del = (key: string) => this.beside((marks, name) => void marks.delete(name), key);
  async destroy() {
    this.doc.off("update", this.store);
    this.closed = true;
    LocalCopy.opened.delete(this);
  }
  async clearData() {
    await this.destroy();
    LocalCopy.drop(this.name);
  }
  static drop(name: string) {
    // Whoever has it open loses it: the browser closes it there first.
    LocalCopy.close([...LocalCopy.opened].filter((copy) => copy.name === name));
    LocalCopy.stores.delete(name);
    for (const mark of LocalCopy.marks.keys()) if (mark.startsWith(`${name} `)) LocalCopy.marks.delete(mark);
  }
  private static close(copies: LocalCopy[]) {
    for (const copy of copies) {
      copy.closed = true;
      act(() => void copy.db!.dispatchEvent(new Event("versionchange")));
    }
  }
  /** Another tab signs out: it deletes the stores, and the browser closes them here. */
  static deleted() {
    LocalCopy.close([...LocalCopy.opened]);
    LocalCopy.stores.clear();
    LocalCopy.marks.clear();
  }
  /** The disk is full: what was being written is not. */
  static full() {
    for (const copy of [...LocalCopy.opened]) act(() => void copy.db!.dispatchEvent(new Event("abort")));
  }
}

/** The same copies for whoever asks the browser itself, in the place of indexedDB: which there are, and what is kept beside one. */
export function browserStorage() {
  const answered = <T extends object>(request: T & { onsuccess?: () => void }, then = () => {}) => {
    setTimeout(() => (then(), request.onsuccess?.()));
    return request;
  };
  const beside = (name: string) => ({ get: (key: string) => answered({ result: LocalCopy.marks.get(`${name} ${key}`) }) });
  return {
    databases: async () => [...LocalCopy.stores.keys()].map((name) => ({ name })),
    open: (name: string) => answered({ result: { objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => beside(name) }), close: () => {} } }),
    deleteDatabase: (name: string) => answered({}, () => LocalCopy.drop(name)),
  };
}

/* ---------- The editor ---------- */

/** What the app makes of its editor: whether it takes what is typed, and into which document. */
export class FakeEditor {
  static shown: FakeEditor | null = null;
  /** Every time it was told to take input or not. */
  static told: boolean[] = [];
  /** Whether the pages opened from now on have nothing in them. */
  static empty = false;
  /** What stands in it, for what looks up a block there: where each begins. */
  static blocks: [pos: number, node: object][] = [];
  isEditable: boolean;
  isEmpty = FakeEditor.empty;
  /** It has no view for the app to mark passages in. */
  isDestroyed = true;
  storage = {};
  state = { doc: { descendants: (each: (node: object, pos: number) => void) => FakeEditor.blocks.forEach(([pos, node]) => each(node, pos)) } };
  constructor(
    public document: Y.Doc,
    editable: boolean,
  ) {
    this.isEditable = editable;
  }
  setEditable(editable: boolean) {
    FakeEditor.told.push(editable);
    this.isEditable = editable;
  }
  on() {}
  off() {}
}

/** In the place of @tiptap/react. */
export const tiptap = {
  useEditor(options: { editable: boolean; extensions: { name?: string; options?: { document?: Y.Doc } }[] }) {
    const document = options.extensions.find((e) => e.name === "collaboration")!.options!.document!;
    const [made, setMade] = useState(() => new FakeEditor(document, options.editable));
    if (made.document !== document) setMade(new FakeEditor(document, options.editable));
    return made;
  },
  useEditorState: () => false,
  EditorContent: ({ editor }: { editor: FakeEditor }) => {
    FakeEditor.shown = editor;
    return <div data-editor-shown="" />;
  },
  NodeViewWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
};

/** The plugins come after the page, as they do when the app starts: the editor is drawn with its connection open. */
export function usePlugins() {
  const [data, setData] = useState<never[]>();
  useEffect(() => {
    const timer = setTimeout(() => setData([]), 60);
    return () => clearTimeout(timer);
  }, []);
  return { data, isError: false };
}

const editorShown = () => !!doc.body.querySelector("[data-editor-shown]");
/** Whether a person can type into the page. */
export const takesInput = () => editorShown() && !!FakeEditor.shown?.isEditable;
/** Types a line, if the editor takes it. Returns whether it did. */
export function type(line: string): boolean {
  if (!takesInput()) return false;
  act(() => {
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText(line)]);
    FakeEditor.shown!.document.getXmlFragment("default").push([p]);
  });
  return true;
}
/** The editor changes its document by itself: an empty line at the end. */
export function addsLine() {
  act(() => FakeEditor.shown!.document.getXmlFragment("default").push([new Y.XmlElement("paragraph")]));
}
/** What stands in the editor on the screen. */
export const written = () => FakeEditor.shown!.document.getXmlFragment("default").toString();

/* ---------- The app around it ---------- */

let doc: FakeDocument;
let root: { render: (node: ReactNode) => void; unmount: () => void } | null = null;
export let queries: QueryClient;
export const reload = vi.fn();

export function setup() {
  vi.useFakeTimers();
  doc = new FakeDocument();
  Object.assign(server, { signedIn: "alex", reachable: true, role: "editor", locked: false, turnsAway: null, opensReadOnly: false, outdated: false, deaf: false, held: null, fails: {}, copies: false, proxyPage: false, newsRefused: null, doc: new Y.Doc() });
  server.refuses.clear();
  server.open.clear();
  for (const list of [server.requests, server.times, server.visits, server.changes, server.tokens, server.opened]) list.length = 0;
  NewsLine.made.length = 0;
  LocalCopy.stores.clear();
  LocalCopy.marks.clear();
  LocalCopy.opened.clear();
  Object.assign(LocalCopy, { blocked: false, delay: 1 });
  Object.assign(FakeEditor, { shown: null, told: [], empty: false, blocks: [] });
  reload.mockReset();
  const kept = new Map<string, string>();
  const place = { protocol: "http:", host: "app", href: "http://app/page/p1", reload };
  // The timers are looked up when they are asked for: the tests' own have taken the place of the real ones by then.
  const timers = Object.fromEntries((["setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const).map((name) => [name, (...args: unknown[]) => (globalThis[name] as (...args: unknown[]) => unknown)(...args)]));
  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", place);
  vi.stubGlobal("navigator", { onLine: true, platform: "", userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  vi.stubGlobal("indexedDB", {});
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", fakeFetch);
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), timers, { document: doc, location: place, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }) }),
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
}

/** Leaves the page. What this device and the server keep stays. */
export async function leave() {
  await act(async () => root?.unmount());
  root = null;
  queries?.clear();
}

export async function teardown() {
  await leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
}

/** Lets time go by, in steps: what one of them led to is drawn before the next. */
export async function pass(ms: number) {
  for (let at = 0; at < ms; ) {
    const step = Math.min(at < 500 ? 5 : 50, ms - at);
    await act(async () => void (await vi.advanceTimersByTimeAsync(step)));
    at += step;
  }
}

/** What the page says, all of it. */
export const says = (): string => doc.body.textContent;
export const find = (selector: string): FakeNode | null => doc.body.querySelector(selector);

/** Lets time go by in small steps and collects what the page says meanwhile. */
export async function watch(ms: number): Promise<string[]> {
  const said = [says()];
  for (let at = 0; at < ms; at += 10) {
    await pass(10);
    if (says() !== said.at(-1)) said.push(says());
  }
  return said;
}

/** Draws the app: signed in it shows `children`, else the sign-in page, as App.tsx does. */
export async function draw(children: ReactNode) {
  const { useSession } = await import("../src/lib/session");
  function App() {
    const { user, loading } = useSession();
    return loading ? <p>{t("common.loading")}</p> : user ? children : <p>The sign-in page</p>;
  }
  await drawApp(<App />);
}

/** Draws `app` with a session around it, at an address of the app. */
export async function drawApp(app: ReactNode, at = "/") {
  const { createRoot } = await import("react-dom/client");
  const { SessionProvider } = await import("../src/lib/session");
  root = createRoot(doc.body.appendChild(doc.createElement("div")) as unknown as Element);
  queries = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: "always" } } });
  await act(async () =>
    root!.render(
      <QueryClientProvider client={queries}>
        <MemoryRouter initialEntries={[at]}>
          <SessionProvider>{app}</SessionProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await pass(200);
}

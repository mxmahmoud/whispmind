import * as React from "react";
import { act } from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CATALOGUES, consentWords, LOCALES, plainConsent, setLocaleResolver, t, type MessageKey } from "@whispmind/shared";

// The shared UI components read the page's branding tag when they load; the assistant adds its styles to the page.
const styles = vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const added: { textContent: string }[] = [];
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: (el: { textContent: string }) => added.push(el) } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return added;
});

import { Markdown } from "../src/components/Markdown";
import { FakeDocument, press as pressNode, propsOf } from "./fakeDom";

// The chat of the assistant plugin (plain JavaScript the server serves), drawn the way the app's panel host draws it.
const CLIENT = pathToFileURL(fileURLToPath(new URL("../../server/plugins/assistant/client.js", import.meta.url))).href;

const info = {
  available: true,
  configured: true,
  provider: "Anthropic",
  service: "anthropic",
  model: "model-1",
  host: "api.example.test",
  local: false,
  limit: 0,
  used: 0,
  effort: { quick: "default", chat: "default", runs: "default" },
  efforts: ["default", "fast", "thorough", "max"],
  thinking: true,
  chats: { keep: true, max: 500, maxMessages: 200, days: 0 },
  help: true,
  workspace: { pages: 12, meaning: false, ready: true },
};

/** Loads the plugin against what the app offers it (`app` over that); returns the panel it registered. */
async function load(over: Record<string, unknown> = {}, ai?: unknown, app: Record<string, unknown> = {}) {
  const { activate } = (await import(/* @vite-ignore */ CLIENT)) as { activate: (w: unknown) => Promise<void> };
  let panel: any = null;
  let menu: any = null;
  await activate({
    id: "assistant",
    React,
    locale: "en",
    api: async (path: string) => (path === "/info" ? { ...info, ...over } : { chats: [], keep: true }),
    fetch: async () => {
      throw new Error("no network in this test");
    },
    registerPagePanel: (p: unknown) => ((panel = p), { refresh: () => {} }),
    registerSelectionMenu: (m: unknown) => (menu = m),
    ui: { Markdown, confirm: async () => true, alert: async () => {}, prompt: async () => null, ...(ai ? { ai } : {}) },
    ...app,
  });
  return { panel, menu };
}

/** The panel of a test that watches its handle too. */
const found: { panel: any } = { panel: null };

const pageCtx = { pageId: "p1", title: () => "Notes", text: () => "Some text", canEdit: true, insert: () => {}, close: () => {} };
const databaseCtx = { pageId: "db1", title: () => "Tasks", text: null, canEdit: true, insert: null, close: () => {} };
const noPageCtx = { pageId: null, title: () => "", text: null, canEdit: false, insert: null, close: () => {} };
const draw = (panel: any, ctx: unknown) => renderToStaticMarkup(panel.render(ctx));

describe("the assistant's chat panel", () => {
  let loaded: Awaited<ReturnType<typeof load>>;
  beforeAll(async () => {
    loaded = await load();
  });

  it("is registered for the whole app, can grow, follows questions on everything and shows a dot for an answer that came", () => {
    const p = loaded.panel;
    expect(p).toMatchObject({ scope: "app", resizable: true, icon: "✨" });
    expect(p.visible()).toBe(true);
    expect(p.keepOpen()).toBe(false);
    expect(p.badge()).toBe(false);
    expect(loaded.menu.actions.map((a: { id: string }) => a.id)).toEqual(["summarize", "translate", "improve", "continue", "ask"]);
  });

  it("offers the page or everything beside a page with text, with the history, a new conversation and the effort", () => {
    const html = draw(loaded.panel, pageCtx);
    expect(html).toContain("data-assistant-chat");
    expect(html).toContain('data-assistant-scope="all"');
    expect(html).toContain("Summarise this page");
    expect(html).toContain("data-assistant-history");
    expect(html).toMatch(/data-assistant-new[^>]*disabled/);
    // The effort menu lists what the server offers, by name.
    expect(html).toMatch(/<label[^>]*><span class="ai-bar-name">Effort<\/span><select/);
    for (const name of ["Standard", "Fast", "Thorough", "Maximum"]) expect(html).toContain(`>${name}</option>`);
    expect(html).toContain("Effort: Standard");
    expect(html).toContain("sent to Anthropic (model-1)");
  });

  it("asks only about everything on a database and on screens with no page", () => {
    for (const ctx of [databaseCtx, noPageCtx]) {
      const html = draw(loaded.panel, ctx);
      expect(html).toContain("Which tasks are still open?");
      expect(html).not.toContain('data-assistant-scope="all"');
      expect(html).not.toContain("Summarise this page");
    }
    expect(loaded.panel.keepOpen()).toBe(true);
    // Back on a page, the choice of the person counts again.
    draw(loaded.panel, pageCtx);
    expect(loaded.panel.keepOpen()).toBe(false);
  });

  it("says so where there is nothing to ask about", async () => {
    const { panel } = await load({ workspace: null });
    expect(draw(panel, databaseCtx)).toContain("Open a page with text to ask about it");
    // On a page, only the page: no choice to make.
    const html = draw(panel, pageCtx);
    expect(html).toContain("Summarise this page");
    expect(html).not.toContain("data-assistant-scope");
  });

  it("shows no effort menu when there is no choice, and notes the effort of the service when it is not the default", async () => {
    const { panel } = await load({ efforts: ["default"], effort: { quick: "default", chat: "high", runs: "default" } });
    const html = draw(panel, pageCtx);
    expect(html).not.toContain("<select");
    expect(html).toContain("Effort: High");
    const none = await load({ thinking: false, efforts: ["default"] });
    expect(draw(none.panel, pageCtx)).not.toContain("Effort:");
    // An answer that looks things up is given the effort of the chat; the quick answer of an older server had one of its own.
    const cards = { ChangeCards: () => null, watchRuns: () => () => {} };
    const effort = { fast: "low", chat: "high", runs: "default" };
    const loops = await load({ efforts: ["default"], effort, quick: { changes: false }, loop: { v: 2, web: false, search: false, searchHost: null } }, cards);
    expect(draw(loops.panel, pageCtx)).toContain("Effort: High");
    const older = await load({ efforts: ["default"], effort, quick: { changes: false } }, cards);
    expect(draw(older.panel, pageCtx)).toContain("Effort: Low");
  });

  it("tells administrators once that the quick actions changed, and nobody else", async () => {
    const { panel } = await load({ effortHint: true });
    expect(draw(panel, pageCtx)).toContain("Thinking effort: selection menu");
    expect(draw(loaded.panel, pageCtx)).not.toContain("Thinking effort: selection menu");
  });

  it("tells administrators what is wrong with the search service in their language, as Administration does", async () => {
    /** A text as it stands in the markup. */
    const shown = (text: string) => renderToStaticMarkup(React.createElement(React.Fragment, null, text));
    const codes = Object.keys(CATALOGUES.en).flatMap((key) => (key.startsWith("ai.admin.searchError.") ? [key.slice("ai.admin.searchError.".length)] : []));
    expect(codes.length).toBeGreaterThan(10);
    try {
      for (const locale of LOCALES) {
        setLocaleResolver(() => locale);
        const web = { service: "searx", host: "search.example.org", ready: true, error: "in the plugin's words", reason: { code: "", detail: "HTTP 503" } };
        const { panel } = await load({ web }, undefined, { locale });
        for (const code of codes) {
          web.reason.code = code;
          const error = t(`ai.admin.searchError.${code}` as MessageKey, { detail: "HTTP 503" });
          expect(draw(panel, pageCtx), `${locale} ${code}`).toContain(shown(t("ai.admin.searchProblem", { host: web.host, error })));
        }
        // A code without a text here, and none at all: in the plugin's own words.
        for (const reason of [{ code: "toString", detail: "" }, null]) {
          Object.assign(web, { reason });
          expect(draw(panel, pageCtx)).toContain(shown(t("ai.admin.searchProblem", { host: web.host, error: web.error })));
        }
        // A service of one's own without an address has no host yet.
        Object.assign(web, { host: null, reason: { code: "no_address" } });
        expect(draw(panel, pageCtx)).toContain(shown(t("ai.admin.searchProblem", { host: "SearXNG", error: t("ai.admin.searchError.no_address") })));
        Object.assign(web, { error: null });
        expect(draw(panel, pageCtx)).not.toContain("SearXNG");
      }
    } finally {
      setLocaleResolver(() => "en");
    }
  });

  it("offers no choice of how to answer, and shows a dot while a run of an earlier conversation works", async () => {
    let watched = (_: { working: boolean; unseen: boolean }) => {};
    // The pieces of work in steps are still the app's to hand out: the chat draws none of them, and asks nothing of them.
    const gone = (name: string) => () => {
      throw new Error(`the chat no longer uses ${name}`);
    };
    const ai = {
      useAiInfo: gone("useAiInfo"),
      runAvailability: gone("runAvailability"),
      looksComplex: gone("looksComplex"),
      needsConsent: gone("needsConsent"),
      watchRuns: (listener: typeof watched) => ((watched = listener), () => {}),
      RunMode: gone("RunMode"),
      RunOffer: gone("RunOffer"),
      StepsButton: gone("StepsButton"),
      RunCard: () => null,
      ChangeCards: () => null,
    };
    const { panel } = await load({ quick: { changes: true } }, ai);
    expect(draw(panel, pageCtx)).toMatch(/<div class="ai-chat-foot"><form class="ai-chat-form">/);
    expect(panel.badge()).toBe(false);
    // Nothing to see yet: the button says that it is at work.
    watched({ working: true, unseen: false });
    expect(panel.badge()).toBe("working");
    watched({ working: false, unseen: false });
    expect(panel.badge()).toBe(false);
  });

  it("shows a dot for a new answer only where its conversation can be opened", async () => {
    let watched = (_: { working: boolean; unseen: boolean }) => {};
    let chats: { id: string; scope: string; run?: string }[] = [];
    let asked = 0;
    const events = new EventTarget();
    vi.stubGlobal("window", events);
    try {
      const ai = { watchRuns: (listener: typeof watched) => ((watched = listener), () => {}) };
      const api = async (path: string) => (path === "/info" ? { ...info, workspace: null } : (asked++, { chats, keep: true }));
      const { panel } = await load({}, ai, { api });
      // A run not looked at whose conversation is hidden, then one about everything, which is turned off.
      for (const hidden of [[], [{ id: "c2", scope: "all", run: "unseen" }]]) {
        chats = hidden;
        const before = asked;
        watched({ working: false, unseen: true });
        await vi.waitFor(() => expect(asked).toBe(before + 1));
        expect(panel.badge()).toBe(false);
      }
      chats = [{ id: "c1", scope: "page", run: "unseen" }];
      watched({ working: false, unseen: true });
      await vi.waitFor(() => expect(panel.badge()).toBe(true));
      // Looked at, or deleted, while a hidden one still counts for the app: it tells nothing new, the event does.
      chats = [];
      events.dispatchEvent(new Event("whispmind:ai-seen"));
      await vi.waitFor(() => expect(panel.badge()).toBe(false));
    } finally {
      vi.unstubAllGlobals();
    }
  });


  /** A React that keeps the props of the buttons drawn since `clear`, by what they say, to press what a person would press. */
  function pressable() {
    const buttons = new Map<string, any>();
    const spy = {
      ...React,
      createElement: (type: any, props: any, ...children: any[]) => {
        if (type === "button" && typeof children[0] === "string") buttons.set(children[0], props);
        return React.createElement(type, props, ...children);
      },
    };
    return { spy, press: (label: string) => buttons.get(label)?.onClick(), clear: () => buttons.clear(), has: (label: string) => buttons.has(label) };
  }
  const chatApi = async (path: string, init?: { method?: string }) =>
    path === "/info" ? info : path === "/chats" && init?.method === "POST" ? { chat: { id: "c1", title: "" } } : { chats: [], keep: true };
  const refused = (code: string, message: string, details?: unknown) => Object.assign(new Error(message), { code, details });
  /** An answer in the parts given; it is over once `end` is. */
  const replyUntil = (end: Promise<unknown> | null, ...parts: string[]) => ({
    body: new ReadableStream({
      async start(c) {
        for (const p of parts) c.enqueue(new TextEncoder().encode(p));
        if (end) await end;
        c.close();
      },
    }),
  });
  const reply = (...parts: string[]) => replyUntil(null, ...parts);
  /** An answer whose parts come when the test says so, until it ends it. */
  const stepwise = () => {
    let c!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (c = controller) });
    return { body, say: (...parts: string[]) => parts.forEach((part) => c.enqueue(new TextEncoder().encode(part))), end: () => c.close() };
  };
  /** What an answer sends beside its text. */
  const event = (more: Record<string, unknown>) => `\u0005${JSON.stringify(more)}\n`;

  it("says once that a conversation is full", async () => {
    const { spy, press } = pressable();
    const { panel } = await load({}, undefined, { React: spy, api: chatApi, fetch: async () => Promise.reject(refused("chat_full", "This conversation is full (200 messages).")) });
    draw(panel, pageCtx);
    press("Summarise this page");
    await vi.waitFor(() => expect(draw(panel, pageCtx)).toContain("This conversation is full"));
    expect(draw(panel, pageCtx).match(/role="alert"/g)).toHaveLength(1);
  });

  it("adds the time to wait to an error when the server gives one", async () => {
    const { spy, press } = pressable();
    const { panel } = await load({}, undefined, {
      React: spy,
      api: async (path: string, init?: { method?: string }) => (path === "/info" ? { ...info, chats: { ...info.chats, keep: false } } : chatApi(path, init)),
      fetch: async () => Promise.reject(refused("too_fast", "Too many requests.", { retryAfter: 20 })),
    });
    draw(panel, pageCtx);
    press("Summarise this page");
    await vi.waitFor(() => expect(draw(panel, pageCtx)).toContain("Too many requests. Time to wait: 20 seconds."));
  });

  it("points at the conversation a new answer is in from another page, until it is on screen, and says when copying fails", async () => {
    const { spy, press, clear, has } = pressable();
    const copied: string[] = [];
    let said = "";
    const { panel } = await load({ workspace: null }, undefined, {
      React: spy,
      api: async (path: string, init?: { method?: string }) => (path === "/info" ? { ...info, workspace: null } : chatApi(path, init)),
      fetch: async () => reply('\u0002{"chat":{"id":"c1","title":"Summarise this page"}}\n', "Two tasks are left."),
      ui: { Markdown, copyText: async (text: string) => (copied.push(text), false), alert: async (text: string) => void (said = text) },
    });
    draw(panel, pageCtx);
    press("Summarise this page");
    await vi.waitFor(() => expect(panel.badge()).toBe(true));

    // On another page, the chat is empty: one line says where the answer is, and the dot stays.
    clear();
    const elsewhere = draw(panel, { ...pageCtx, pageId: "p2" });
    expect(elsewhere).toContain("data-assistant-news");
    expect(elsewhere).toContain("There is a new answer in another conversation: Summarise this page");
    expect(has("Open")).toBe(true);
    expect(panel.badge()).toBe(true);
    // Also where there is nothing to ask about.
    expect(draw(panel, databaseCtx)).toContain("data-assistant-news");

    clear();
    const there = draw(panel, pageCtx);
    expect(there).toContain("Two tasks are left.");
    expect(there).not.toContain("data-assistant-news");
    press("Copy");
    await vi.waitFor(() => expect(said).toContain("did not allow copying"));
    expect(copied).toEqual(["Two tasks are left."]);
  });

  it("names the history and the new conversation for screen readers where only their icons fit", () => {
    const html = draw(loaded.panel, pageCtx);
    // With the effort menu there is room for the icons only (see .ai-bar-menu).
    expect(html).toContain("ai-bar ai-bar-menu");
    for (const label of ["History", "New conversation"]) expect(html).toMatch(new RegExp(`<button[^>]*aria-label="${label}"[^>]*><svg[^>]*ai-bar-icon`));
  });

  it("writes its small grey text dark enough to read, in both looks", () => {
    const css = styles[0]!.textContent;
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
      const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
      return (x! + 0.05) / (y! + 0.05);
    };
    const grey = (selector: string) => new RegExp(`^${selector} \\{ --ai-grey: (#[0-9a-f]{6}); \\}$`, "m").exec(css)![1]!;
    // On the panel's background: white, and neutral-900 in the dark look.
    expect(contrast(grey(":root"), "#ffffff")).toBeGreaterThan(4.5);
    expect(contrast(grey("\\.dark"), "#171717")).toBeGreaterThan(4.5);
    for (const name of ["ai-note", "ai-scope", "ai-hello"]) expect(css).toMatch(new RegExp(`^\\.${name} \\{[^}]*color: var\\(--ai-grey\\)`, "m"));
  });

  it("does not let a question be sent before the service is set up, and says that conversations are not saved", async () => {
    const { panel } = await load({ configured: false });
    const html = draw(panel, pageCtx);
    expect(html).toContain("Not set up yet");
    expect(html).toMatch(/disabled=""[^>]*class="ai-chip"|class="ai-chip"[^>]*disabled=""/);
    const unsaved = await load({ chats: { keep: false, max: 500, maxMessages: 200, days: 0 } });
    expect(draw(unsaved.panel, pageCtx)).toContain("data-assistant-history");
  });

  /** The browser's storage, empty, for the time of one test. */
  function storage() {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) });
    return kept;
  }

  it("says in full where the text goes until a first question, then behind a control beside the field", async () => {
    storage();
    try {
      const { spy, press } = pressable();
      const { panel } = await load({}, undefined, { React: spy, api: chatApi, fetch: async () => reply("Done.") });
      const before = draw(panel, pageCtx);
      expect(before).toContain("This page is sent to Anthropic (model-1) with each question.");
      expect(before).not.toContain("data-assistant-about");

      press("Summarise this page");
      const after = draw(panel, pageCtx);
      expect(after).not.toContain("is sent to Anthropic");
      expect(after).not.toContain("ai-note");
      expect(after).toMatch(/<button[^>]*aria-label="What is sent, and where"[^>]*aria-expanded="false"[^>]*data-assistant-about/);
      // Beside the field, in its row.
      expect(after).toMatch(/<form class="ai-chat-form"><button[^>]*data-assistant-about[\s\S]*?<\/button><textarea/);

      // Where the chat can't be used, that is said at once all the same.
      const unset = await load({ configured: false });
      expect(draw(unset.panel, pageCtx)).toContain("Not set up yet");
      expect(draw(unset.panel, pageCtx)).not.toContain("data-assistant-about");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("warns that a conversation will not be saved also while the note is folded", async () => {
    storage();
    try {
      const { spy, press } = pressable();
      const unkept = { ...info, chats: { ...info.chats, keep: false } };
      const { panel } = await load({}, undefined, {
        React: spy,
        api: async (path: string) => (path === "/info" ? unkept : { chats: [], keep: false }),
        fetch: async () => reply("Done."),
      });
      const lost = "This conversation is not saved: it is lost when the app is closed.";
      // Nothing to lose yet.
      expect(draw(panel, pageCtx)).not.toContain(lost);

      press("Summarise this page");
      const after = draw(panel, pageCtx);
      expect(after).toContain("data-assistant-about");
      expect(after).not.toContain("is sent to Anthropic");
      expect(after).toContain(`data-assistant-warning=""><span>${lost}</span>`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says what failed also while the note is folded", async () => {
    storage().set("whispmind-assistant-asked", "1");
    try {
      const web = { service: "searx", host: "search.example.org", ready: true, error: "HTTP 503", reason: null };
      const { panel } = await load({ web, workspace: { pages: 12, meaning: true, ready: true, error: "no model" } });
      const html = draw(panel, databaseCtx);
      expect(html).not.toContain("sent to Anthropic");
      expect(html).toMatch(/data-assistant-warning=""><span>Search by meaning: no model [^<]*search\.example\.org[^<]*HTTP 503/);
      // Search by meaning is about questions on everything only.
      expect(draw(panel, pageCtx)).not.toContain("Search by meaning");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("marks the history and the pointer to a new answer as parts that take the panel along to a page", async () => {
    // The pointer: an answer came in the conversation of another page.
    const { spy, press } = pressable();
    const answered = await load({ workspace: null }, undefined, {
      React: spy,
      api: chatApi,
      fetch: async () => reply('\u0002{"chat":{"id":"c1","title":"Plan"}}\n', "Done."),
    });
    draw(answered.panel, pageCtx);
    press("Summarise this page");
    await vi.waitFor(() => expect(answered.panel.badge()).toBe(true));
    expect(draw(answered.panel, { ...pageCtx, pageId: "p2" })).toMatch(/data-assistant-news="" data-panel-stays=""/);

    // The history, opened from the chat.
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(loaded.panel.render(pageCtx)));
      expect(box.querySelector("[data-panel-stays]")).toBeNull();
      await act(async () => pressNode(box.querySelector("[data-assistant-history]")!));
      expect(box.querySelector("[data-panel-stays]")!.getAttribute("class")).toBe("ai-history");
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the same text from that control, and closes it again", async () => {
    const kept = storage();
    kept.set("whispmind-assistant-asked", "1");
    const { panel } = await load();
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(panel.render(pageCtx)));
      const about = () => box.querySelector("[data-assistant-about]")!;
      expect(box.textContent).not.toContain("is sent to Anthropic");
      await act(async () => pressNode(about()));
      expect(about().getAttribute("aria-expanded")).toBe("true");
      expect(box.textContent).toContain("This page is sent to Anthropic (model-1) with each question.");
      await act(async () => pressNode(about()));
      expect(box.textContent).not.toContain("is sent to Anthropic");
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers the voice chat and dictation where the server and the browser can, and sends what is said as typed", async () => {
    // The app's pieces, keeping what they were given last.
    const drawn: Record<string, any> = {};
    const piece = (name: string) => (props: any) => ((drawn[name] = props), React.createElement("div", { [`data-stub-${name}`]: "" }));
    let can = true;
    const voice = { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 };
    const ai = {
      useAiInfo: () => ({ data: {} }),
      runAvailability: () => ({ offered: false, blocked: null }),
      looksComplex: () => false,
      watchRuns: () => () => {},
      voice: {
        canVoice: (v: unknown) => can && v === voice,
        whereTo: () => "What you say is sent to speech.example.org.",
        VoiceButton: piece("start"),
        DictateButton: piece("dictate"),
        VoiceChat: piece("chat"),
      },
    };
    const sent: { path: string; body: any }[] = [];
    const { panel } = await load({ voice }, ai, {
      api: async (path: string, init?: { method?: string }) => (path === "/info" ? { ...info, voice } : chatApi(path, init)),
      fetch: async (path: string, init: { body: unknown }) => (sent.push({ path, body: init.body }), reply("Two tasks are left.")),
    });
    // Nothing of it where it can't be used.
    can = false;
    expect(draw(panel, pageCtx)).not.toContain("data-stub");
    expect(draw(panel, pageCtx)).toMatch(/<button[^>]*type="submit"[^>]*>Send</);
    can = true;
    expect(draw(panel, pageCtx)).toContain("What you say is sent to speech.example.org.");

    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      const has = (name: string) => !!box.querySelector(`[data-stub-${name}]`);
      await act(async () => root.render(panel.render(pageCtx)));
      expect([has("start"), has("dictate"), has("chat")]).toEqual([true, true, false]);
      // Dictation only fills the field; with something in it, the place of the voice chat is Send's.
      await act(async () => drawn.dictate.onChange("What is left?"));
      expect(drawn.dictate.value).toBe("What is left?");
      expect(sent).toEqual([]);
      expect(has("start")).toBe(false);
      expect(box.textContent).toContain("Send");
      await act(async () => drawn.dictate.onProblem("The microphone isn't allowed here."));
      expect(box.querySelector("[data-assistant-voice-problem]")!.textContent).toBe("The microphone isn't allowed here.");
      await act(async () => drawn.dictate.onChange(""));

      // The voice chat takes the place of the field; the conversation stays above.
      await act(async () => drawn.start.onStart());
      expect([has("start"), has("dictate"), has("chat")]).toEqual([false, false, true]);
      expect(box.querySelector("[data-assistant-voice-problem]")).toBeNull();
      expect(drawn.chat).toMatchObject({ voice, messages: [], asks: false });
      let taken: unknown;
      await act(async () => void (taken = await drawn.chat.onAsk("Apply all of it")));
      expect(taken).toBe(true);
      expect(sent).toEqual([{ path: "/chat", body: expect.objectContaining({ question: "Apply all of it" }) }]);
      expect(drawn.chat.messages.map((m: { role: string; content: string }) => [m.role, m.content])).toEqual([
        ["user", "Apply all of it"],
        ["assistant", "Two tasks are left."],
      ]);
      expect(box.textContent).toContain("Two tasks are left.");
      await act(async () => void (taken = await drawn.chat.onAsk("  ")));
      expect(taken).toEqual({ why: undefined });

      // The history takes its place, and it is not there again after it.
      await act(async () => pressNode(box.querySelector("[data-assistant-history]")!));
      expect(has("chat")).toBe(false);
      await act(async () => pressNode(box.querySelector(".ai-history")!.querySelector("button")!));
      expect([has("dictate"), has("chat")]).toEqual([true, false]);
      await act(async () => drawn.start.onStart());
      await act(async () => drawn.chat.onEnd());
      expect([has("dictate"), has("chat")]).toEqual([true, false]);
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps every spoken question that was refused in the field", async () => {
    const drawn: Record<string, any> = {};
    const piece = (name: string) => (props: any) => ((drawn[name] = props), React.createElement("div", { [`data-stub-${name}`]: "" }));
    const voice = { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 };
    const ai = {
      watchRuns: () => () => {},
      ChangeCards: piece("changes"),
      voice: { canVoice: () => true, whereTo: () => "", VoiceButton: piece("start"), DictateButton: piece("dictate"), VoiceChat: piece("chat") },
    };
    const api = async (path: string, init?: { method?: string }) => {
      if (path === "/info") return { ...info, voice, quick: { changes: true } };
      if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
      // Nothing was kept of a question that was refused.
      return path === "/chats/c1" ? { chat: { id: "c1", title: "" }, messages: [] } : { chats: [], keep: true };
    };
    const { panel } = await load({ voice }, ai, { api, fetch: async () => Promise.reject(refused("limit", "The requests of the day are used up.")) });
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(panel.render(pageCtx)));
      await act(async () => drawn.start.onStart());
      expect(drawn.chat).toMatchObject({ asks: false });
      expect(drawn.chat.free()).toBe(true);
      const say = async (question: string) => {
        let taken: unknown;
        await act(async () => void (taken = await drawn.chat.onAsk(question)));
        return taken;
      };
      // Why it was is handed over, to be said aloud.
      expect(await say("Plan the move")).toEqual({ why: "The requests of the day are used up." });
      expect(box.textContent).toContain("The requests of the day are used up.");
      expect(await say("Who helps?")).toEqual({ why: "The requests of the day are used up." });
      // And what was said while an answer was worked on, and never sent, when the voice chat ends.
      await act(async () => (drawn.chat.onLeft("And who pays?"), drawn.chat.onEnd()));
      expect(drawn.dictate.value).toBe("Plan the move\nWho helps?\nAnd who pays?");
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  /** The panel on a fake page, with the app's pieces keeping what they were given last. */
  async function drawnPanel(over: Record<string, unknown> = {}, ctx: unknown = pageCtx) {
    const drawn: Record<string, any> = {};
    const piece = (name: string) => (props: any) => ((drawn[name] = props), React.createElement("div", { [`data-stub-${name}`]: "" }));
    const voice = { listen: "service", speak: "service", host: "speech.example.org", seconds: 60 };
    let runs = { offered: true, blocked: null };
    let reads = true;
    const ai = {
      useAiInfo: () => ({ data: {}, refetch: () => {} }),
      runAvailability: () => runs,
      looksComplex: () => false,
      watchRuns: () => () => {},
      consentMemory: { has: () => false, remember: () => {}, forget: () => {} },
      needsConsent: () => true,
      RunMode: piece("mode"),
      RunOffer: piece("offer"),
      RunCard: piece("card"),
      StepsButton: piece("steps"),
      ChangeCards: piece("changes"),
      ApplyAtOnce: piece("setting"),
      consentWords,
      plainConsent,
      voice: {
        canVoice: () => true,
        useCanRead: () => reads,
        whereTo: (v: { speakHost?: string }) => (v.speakHost ? `Read aloud by ${v.speakHost}.` : ""),
        VoiceButton: piece("start"),
        DictateButton: piece("dictate"),
        CommandLine: piece("line"),
        ListenButton: piece("listen"),
        VoiceChat: piece("chat"),
      },
    };
    const sent: { path: string; body: any }[] = [];
    let answer = ["Done."];
    let until: Promise<unknown> | null = null;
    /** An answer that the test writes piece by piece, in place of the parts above. */
    let live: ReturnType<typeof stepwise> | null = null;
    /** The conversation the server keeps, when the test gives it one, and what it says of it. */
    let kept: { messages: unknown[]; chat: Record<string, unknown> } | null = null;
    /** What the server refuses the next request with, once. */
    let refusal: Error | null = null;
    /** What was asked before an address was opened, what the person says to it, and what was opened. */
    const asked: string[] = [];
    let agrees = true;
    const opened: unknown[][] = [];
    // The React the plugin draws with: it keeps what the app's Markdown was given last.
    const spy = {
      ...React,
      createElement: (type: any, props: any, ...children: any[]) => {
        if (type === Markdown) drawn.markdown = props;
        return React.createElement(type, props, ...children);
      },
    };
    const now: Record<string, any> = { ...info, voice, quick: { changes: true }, ...over };
    /** What the server says of a question whose answer broke off; null: it can't be reached. */
    let state: unknown = null;
    let broken = false;
    const told: { path: string; body?: any }[] = [];
    const { panel } = await load({}, ai, {
      React: spy,
      ui: { Markdown, confirm: async (text: string) => (asked.push(text), agrees), alert: async () => {}, prompt: async () => null, ai },
      api: async (path: string, init?: { method?: string; body?: unknown }) => {
        told.push({ path, body: init?.body });
        if (kept && path === "/chats" && !init?.method) return { chats: [{ id: "c1", scope: "page", pageId: "p1", pageTitle: "Notes", title: "Pool", count: kept.messages.length, updatedAt: 1, createdAt: 1 }], keep: true };
        if (kept && path === "/chats/c1") return { chat: { id: "c1", title: "Pool", effort: "default", busy: false, ...kept.chat }, messages: kept.messages };
        // The person's choice for the web, kept by the server.
        if (path === "/prefs") return (now.prefs = { web: (init?.body as { web?: string } | undefined)?.web ?? "ask" });
        if (!path.startsWith("/asks/")) return path === "/info" ? now : chatApi(path, init);
        if (!state) throw Object.assign(new Error("You're offline."), { status: 0, code: "offline" });
        return state;
      },
      fetch: async (path: string, init: { body: unknown }) => {
        sent.push({ path, body: init.body });
        if (refusal) throw [refusal, (refusal = null)][0];
        if (live) return live;
        const res = replyUntil(until, ...answer);
        if (!broken) return res;
        const reader = res.body.getReader();
        return { body: { getReader: () => ({ read: async () => ((r) => (r.done ? Promise.reject(new TypeError("network error")) : r))(await reader.read()) }) } };
      },
    });
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, location: { origin: "https://notes.example.org" }, open: (...how: unknown[]) => void opened.push(how) }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    await act(async () => root.render(panel.render(ctx)));
    const field = () => box.querySelector("textarea")!;
    const loopHead = (more: Record<string, unknown> = {}) => `\u0002${JSON.stringify({ way: "quick", v: 2, chat: { id: "c1", title: "Pool" }, sources: [], help: [], ...more })}\n`;
    return {
      ai,
      drawn,
      box,
      doc,
      sent,
      field,
      /** What the server answers from now on, in the form of an answer that looks things up by itself. */
      loops: (...parts: string[]) => void (answer = [loopHead(), ...parts]),
      loopHead,
      /** The next answer comes as the test says it, piece by piece: `say` draws what came. */
      writes: () => {
        const mine = stepwise();
        live = mine;
        return {
          say: (...parts: string[]) => act(async () => mine.say(...parts)),
          end: () => act(async () => (mine.end(), void (live = null))),
        };
      },
      /** The conversation the server keeps, which `opens` shows from the history. */
      keeps: (messages: unknown[], chat: Record<string, unknown> = {}) => void (kept = { messages, chat }),
      opens: async () => {
        await act(async () => pressNode(box.querySelector("[data-assistant-history]")!));
        await act(async () => pressNode(box.querySelector(".ai-hmain")!));
      },
      asked,
      opened,
      agrees: (is: boolean) => void (agrees = is),
      refuses: (error: Error) => void (refusal = error),
      texts: (selector: string) => box.querySelectorAll(selector).map((n) => n.textContent),
      has: (name: string) => !!box.querySelector(`[data-stub-${name}]`),
      type: (text: string) => act(async () => propsOf(field()).onChange({ target: { value: text } })),
      send: () => act(async () => propsOf(box.querySelector("form")!).onSubmit({ preventDefault: () => {} })),
      sendButton: () => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent === "Send"),
      /** What the server answers from now on, after the line with the conversation. */
      answers: (...parts: string[]) => void (answer = ['\u0002{"way":"quick","chat":{"id":"c1","title":"Plan"},"sources":[],"help":[]}\n', ...parts]),
      /** Until when its answers are still being written, once their parts have come. */
      waits: (end: Promise<unknown>) => void (until = end),
      /** Whether its answers are cut off after their parts, and what it says then of the question. */
      breaks: (is: boolean) => void (broken = is),
      says: (is: unknown) => void (state = is),
      told,
      button: (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent === label),
      runs: (is: typeof runs) => void (runs = is),
      reads: (is: boolean) => void (reads = is),
      leave: () => act(async () => root.unmount()),
    };
  }

  it("asks in the one way there is, and the voice chat says that it asks by voice", async () => {
    try {
      const p = await drawnPanel();
      // Nothing to choose: no kind of answer, no depth, no hint, no card before the answer.
      expect([p.has("mode"), p.has("steps"), p.has("offer")]).toEqual([false, false, false]);
      p.answers("Two tasks are left.");
      await p.type("What is left?");
      await p.send();
      expect(p.sent[0]!.body).toMatchObject({ question: "What is left?", way: "quick", tz: expect.any(String) });
      expect(p.sent[0]!.body).not.toHaveProperty("spoken");
      await act(async () => p.drawn.start.onStart());
      await act(async () => void (await p.drawn.chat.onAsk("Add milk")));
      expect(p.sent[1]!.body).toMatchObject({ question: "Add milk", way: "quick", spoken: true });
      await act(async () => p.drawn.chat.onEnd());
      await p.leave();

      // About everything, the page that is open is named.
      const all = await drawnPanel({}, databaseCtx);
      await all.type("Add a task");
      await all.send();
      expect(all.sent[0]).toMatchObject({ path: "/ask", body: { way: "quick", openPageId: "db1" } });
      expect(all.sent[0]!.body).not.toHaveProperty("v");
      await all.leave();
      // A server whose answers look things up by themselves is asked for that.
      const loops = await drawnPanel(LOOP);
      await loops.type("What is left?");
      await loops.send();
      expect(loops.sent[0]!.body).toMatchObject({ way: "quick", v: 2 });
      await loops.leave();
      // An older server, which knows no such answer, is asked for a direct one, which changes nothing.
      const older = await drawnPanel({ quick: undefined });
      await older.type("What is left?");
      await older.send();
      expect(older.sent[0]!.body).not.toHaveProperty("way");
      await older.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows what an answer changed, and offers no work in steps, also under an answer that says it needs them", async () => {
    try {
      const p = await drawnPanel();
      const changes = [{ proposal: { id: "p1", status: "applied" } }];
      p.answers("Milk is on the list.", `\u0005${JSON.stringify({ type: "changes", answer: "a1", changes })}\n`);
      await p.type("Add milk");
      await p.send();
      expect(p.drawn.changes).toEqual({ answer: "a1", changes });
      expect(p.box.textContent).toContain("Milk is on the list.");
      expect(p.box.textContent).not.toContain("\u0005");
      expect(p.box.querySelector("[data-assistant-note]")).toBeNull();
      expect(p.texts(".ai-msg-tools").at(-1)).toBe("Insert in the pageCopy");

      // Some of the changes were left out: the server's note stands under the cards, as text.
      p.answers("Milk and bread are on the list.", `\u0005${JSON.stringify({ type: "changes", answer: "a2", changes, note: "1 more change was left out: <b>it</b> couldn't be used." })}\n`);
      await p.type("Add milk and bread");
      await p.send();
      expect(p.drawn.changes).toEqual({ answer: "a2", changes });
      expect(p.box.querySelector("[data-assistant-note]")!.textContent).toBe("1 more change was left out: <b>it</b> couldn't be used.");
      expect(p.box.querySelector("[role='alert']")).toBeNull();

      // What an older server says of an answer that needs steps: its text stands, and nothing is offered under it.
      p.answers("That takes longer.", '\u0005{"type":"steps"}\n');
      await p.type("Compare all plans of this year");
      await p.send();
      expect(p.box.textContent).toContain("That takes longer.");
      expect([p.has("steps"), p.has("offer")]).toEqual([false, false]);
      expect(p.box.querySelector("[role='alert']")).toBeNull();
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("links the pages a quick answer cites, which come after its text", async () => {
    try {
      const p = await drawnPanel();
      const sources = [{ n: 1, id: "p1", title: "Plan" }, { n: 2, id: "p2", title: "Move" }];
      p.answers("On Friday [2].", `\u0005${JSON.stringify({ type: "sources", sources })}\n`);
      await p.type("When is the move?");
      await p.send();
      expect(p.box.all().flatMap((n) => (n.nodeName === "A" ? [[n.getAttribute("class"), propsOf(n).href]] : []))).toEqual([
        ["ai-cite", "/page/p2"],
        ["ai-source", "/page/p2"],
      ]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says that the connection broke and that it looks, and shows what came of the question once the server says it", async () => {
    vi.useFakeTimers();
    try {
      const p = await drawnPanel();
      p.breaks(true);
      p.answers("Milk is on ", '\u0005{"type":"changing"}\n');
      await p.type("Add milk");
      await p.send();
      const lost = () => p.box.querySelector("[data-assistant-lost]");
      expect(lost()!.textContent).toBe("The connection broke. Checking whether it was done…");
      expect(propsOf(lost()!).role).toBe("status");
      expect(p.box.textContent).not.toMatch(/network error|offline|Preparing the change|still being written/);
      expect(p.box.querySelector(".ai-cursor")).toBeNull();
      // Neither put back in the field, nor to be asked again while nobody knows.
      expect(propsOf(p.field()).value).toBe("");
      expect([p.button("Try again"), p.button("Stop")]).toEqual([undefined, undefined]);

      const { askId } = p.sent[0]!.body;
      p.says({ state: "writing", chatId: "c1", message: null, changed: false });
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(lost()).toBeNull();
      expect(p.box.textContent).toContain("An answer is still being written in this conversation…");
      p.says({ state: "done", chatId: "c1", changed: true, message: { id: "m2", role: "assistant", content: "Milk is on the list.", way: "quick", answer: "a1" } });
      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(p.box.textContent).toContain("Milk is on the list.");
      expect(p.box.textContent).not.toMatch(/still being written|connection/);
      // Without its changes: the cards ask for them.
      expect(p.drawn.changes).toEqual({ answer: "a1", changes: undefined });
      expect(new Set(p.told.flatMap((c) => (c.path.startsWith("/asks/") ? [c.path] : [])))).toEqual(new Set([`/asks/${askId}`]));

      // Nothing came of the next one: it says so, and asks it again under the same id.
      p.says({ state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "Eggs are on", way: "quick", stopped: true } });
      p.answers("Eggs are on ");
      await p.type("Add eggs");
      await p.send();
      expect(p.box.all().find((n) => n.getAttribute("role") === "alert")!.textContent).toBe("The connection broke before the answer was there. Nothing was changed.");
      expect(p.box.textContent).not.toContain("Stopped.");
      p.breaks(false);
      p.answers("Eggs are on the list.");
      await act(async () => pressNode(p.button("Try again")!));
      expect(p.sent).toHaveLength(3);
      expect(p.sent[2]!.body).toMatchObject({ question: "Add eggs", askId: p.sent[1]!.body.askId });
      expect(p.box.textContent).toContain("Eggs are on the list.");
      await p.leave();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("says that the answer is still being worked on where the server goes on with one that was left, and stops it there", async () => {
    const stays = { v: 2, stays: true, web: true, search: true, searchHost: "search.example.org" };
    try {
      const p = await drawnPanel({ loop: stays });
      p.breaks(true);
      p.says({ state: "writing", chatId: "c1", message: null, changed: false });
      p.loops("It opens ");
      await p.type("When does the pool open?");
      await p.send();
      await vi.waitFor(() => expect(p.texts("[data-assistant-lost]")).toEqual(["Still working on the answer…"]));
      expect(p.told.filter((t) => t.path === "/stop")).toEqual([]);
      // Nobody knows while the server can't be reached.
      p.says(null);
      await vi.waitFor(() => expect(p.texts("[data-assistant-lost]")).toEqual(["The connection broke. Checking whether it was done…"]), { timeout: 3000 });
      // Pressed then, Stop is remembered, and says so for as long as it takes.
      await act(async () => pressNode(p.box.querySelector("[data-assistant-stop-there]")!));
      await vi.waitFor(() => expect(p.texts("[data-assistant-stopping]")).toEqual(["Stopping as soon as the connection is back…"]));
      expect([p.box.querySelector("[data-assistant-stop-there]"), p.texts("[data-assistant-lost]")]).toEqual([null, []]);
      p.says({ state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "It opens", way: "quick", v: 2, stopped: true } });
      await vi.waitFor(() => expect(p.texts("[data-assistant-stopping]")).toEqual([]), { timeout: 3000 });
      const stops = p.told.filter((t) => t.path === "/stop").map((t) => t.body.askId);
      expect(new Set(stops)).toEqual(new Set([p.sent[0]!.body.askId]));
      expect(p.box.textContent).toContain("Stopped.");
      expect(p.box.all().some((n) => n.getAttribute("role") === "alert")).toBe(false);
      await p.leave();

      // One that another window writes in says so, and has its Stop beside it.
      const other = await drawnPanel({ loop: stays });
      other.keeps([{ id: "m1", role: "user", content: "When does the pool open?" }], { busy: true });
      await other.opens();
      expect(other.box.textContent).toContain("An answer is still being written in this conversation…");
      await act(async () => pressNode(other.box.querySelector("[data-assistant-stop-there]")!));
      expect(other.told.filter((t) => t.path === "/stop").map((t) => t.body)).toEqual([{ chatId: "c1" }]);
      await other.leave();
      // A server that knows no such request is sent none.
      const old = await drawnPanel({ loop: { ...stays, stays: undefined } });
      old.keeps([{ id: "m1", role: "user", content: "When does the pool open?" }], { busy: true });
      await old.opens();
      expect(old.box.textContent).toContain("An answer is still being written in this conversation…");
      expect(old.box.querySelector("[data-assistant-stop-there]")).toBeNull();
      await old.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends with Enter, but not with the one that ends a word of an input method", async () => {
    try {
      const p = await drawnPanel();
      await p.type("プールは何時に開きますか");
      const press = (native: { isComposing: boolean; keyCode: number }, over: object = {}) =>
        act(async () => propsOf(p.field()).onKeyDown({ key: "Enter", shiftKey: false, keyCode: native.keyCode, nativeEvent: native, preventDefault: () => {}, ...over }));
      await press({ isComposing: true, keyCode: 229 });
      // Safari has ended the word by then, and tells it by the code of the key alone.
      await press({ isComposing: false, keyCode: 229 });
      await press({ isComposing: false, keyCode: 13 }, { shiftKey: true });
      expect(p.sent).toEqual([]);
      await press({ isComposing: false, keyCode: 13 });
      expect(p.sent.map((one) => one.body.question ?? one.body.messages.at(-1).content)).toEqual(["プールは何時に開きますか"]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers to look again under the newest answer where a page of the web failed only for the moment", async () => {
    const page = (error: string, status?: number) => ({ pages: [{ title: "Pool", url: "https://pool.example.org/", error, ...(status ? { status } : {}) }] });
    const row = (over: object) => ({ id: "l1", kind: "page", label: "pool.example.org", ok: false, code: "failed", ...over });
    const answer = (activity: object[], over: object = {}) => ({ id: "m2", role: "assistant", content: "I couldn't read it.", way: "quick", v: 2, ms: 900, activity, ...over });
    const asked = { id: "m1", role: "user", content: "When does the pool open?" };
    const offered = async (messages: object[], chat = {}) => {
      const p = await drawnPanel({ loop: { v: 2, stays: true, web: true, search: true, searchHost: "search.example.org" } });
      p.keeps(messages, chat);
      await p.opens();
      const button = p.button("Look again");
      return { p, button };
    };
    try {
      for (const shown of [page("timeout"), page("busy"), page("unreachable"), page("http_status", 503), undefined]) {
        const { p, button } = await offered([asked, answer([row({ shown })], { answerOf: "question-0001" })]);
        expect(button, JSON.stringify(shown)).toBeTruthy();
        // The same question anew, as one that goes on with what that answer changed.
        p.loops("It opens at nine.", '\u0005{"type":"timing","ms":900,"turns":2}\n');
        await act(async () => pressNode(button!));
        await vi.waitFor(() => expect(p.sent).toHaveLength(1));
        expect(p.sent[0]!.body).toMatchObject({ question: asked.content, answerOf: "question-0001", askId: expect.not.stringMatching("question-0001") });
        await p.leave();
      }
      const fine = { id: "l2", kind: "web", label: "pool", ok: true, shown: { results: [{ url: "https://pool.example.org/", title: "Pool" }] } };
      const none = [
        // Refused by the site, not there, or no page that could be read: a second look finds the same.
        [asked, answer([row({ shown: page("http_status", 403) })])],
        [asked, answer([row({ shown: page("http_status", 429) })])],
        [asked, answer([row({ shown: page("http_status", 404) })])],
        [asked, answer([row({ shown: page("gone") })])],
        [asked, answer([row({ shown: { pages: [...page("timeout").pages, ...page("unreadable").pages] } })])],
        // The person's no, nothing found, the bound of one answer.
        ...["refused", "nothing", "limit"].map((code) => [asked, answer([row({ kind: "web", code })])]),
        // Of the person's own pages, or one that worked.
        [asked, answer([row({ kind: "find" })])],
        [asked, answer([fine])],
        // Not the newest one; and one that failed has its own way to be tried again.
        [asked, answer([row({ shown: page("timeout") })]), { id: "m3", role: "user", content: "And on Sundays?" }, answer([fine], { id: "m4" })],
        [asked, answer([row({ shown: page("timeout") })], { error: "The service is overloaded." })],
      ];
      for (const messages of none) {
        const { p, button } = await offered(messages);
        expect(p.box.textContent).toContain("I couldn't read it.");
        expect(button, JSON.stringify(messages)).toBeUndefined();
        await p.leave();
      }
      const busy = await offered([asked, answer([row({ shown: page("timeout") })])], { busy: true });
      expect(busy.button).toBeUndefined();
      await busy.p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("goes back to the conversation that was being answered when the app was closed, and shows a dot for its answer", async () => {
    const noted = { askId: "question-0001", chatId: "c1", key: "page:p1", scope: "page", pageId: "p1", at: Date.now() - 1000 };
    const store = new Map([["whispmind-assistant-asking", JSON.stringify(noted)]]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key) });
    try {
      const api = async (path: string) =>
        path === "/info"
          ? info
          : path === "/chats/c1"
            ? { chat: { id: "c1", title: "Pool", effort: "default", busy: false }, messages: [{ id: "m1", role: "user", content: "When does the pool open?" }, { id: "m2", role: "assistant", content: "It opens at nine." }] }
            : { chats: [], keep: true };
      const { panel } = await load({}, undefined, { api });
      await vi.waitFor(() => expect(panel.badge()).toBe(true));
      expect(store.has("whispmind-assistant-asking")).toBe(false);
      expect(draw(panel, pageCtx)).toContain("It opens at nine.");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is there once the server answers what it is, when that failed as the app was opened", async () => {
    vi.useFakeTimers();
    try {
      let reached = false;
      let asked = 0;
      let watched = 0;
      const refresh = vi.fn();
      const { panel, menu } = await load({}, { watchRuns: () => void watched++ }, {
        api: async (path: string) => {
          if (path !== "/info") return { chats: [], keep: true };
          asked++;
          if (!reached) throw Object.assign(new Error("You're offline."), { status: 0, code: "offline" });
          return info;
        },
        registerPagePanel: (p: unknown) => ((found.panel = p), { refresh }),
      });
      expect(panel).toBeNull();
      const mine = found.panel;
      expect([mine.visible(), mine.ready(), menu.visible(), watched]).toEqual([false, false, false, 0]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(asked).toBe(2);
      reached = true;
      await vi.advanceTimersByTimeAsync(15_000);
      expect([asked, mine.visible(), mine.ready(), menu.visible(), watched]).toEqual([3, true, true, true, 1]);
      expect(refresh).toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(asked).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes the page of a proxy for no text of the assistant in the menu of a selection", async () => {
    const { menu } = await load({}, undefined, {
      fetch: async () => new Response("<!doctype html><title>Sign in</title>", { headers: { "content-type": "text/html; charset=utf-8" } }),
    });
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, location: { origin: "https://notes.example.org" } }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      let drawn: any = null;
      menu.actions[0].run({ text: "Some text", pageId: "p1", showPanel: (render: (panel: unknown) => unknown) => (drawn = render({ close: () => {}, replace: () => {}, insertBelow: () => {} })) });
      await act(async () => root.render(drawn));
      await vi.waitFor(() => expect(box.textContent).toContain("The connection broke."));
      expect(box.textContent).not.toContain("Sign in");
      await act(async () => root.unmount());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tells the server which answer was put into the page", async () => {
    try {
      const insert = vi.fn();
      const p = await drawnPanel({}, { ...pageCtx, insert });
      p.answers("Milk is on the list.");
      await p.type("Add milk");
      await p.send();
      await act(async () => pressNode(p.button("Insert in the page")!));
      expect(insert).toHaveBeenCalledTimes(1);
      expect(p.told.at(-1)).toEqual({ path: "/placed", body: { pageId: "p1", chatId: "c1", askId: p.sent[0]!.body.askId } });
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says that a change is being written only when the server says so", async () => {
    try {
      const p = await drawnPanel();
      const sources = [{ n: 1, id: "p1", title: "Plan" }];
      for (const [event, says] of [
        [{ type: "sources", sources }, false],
        [{ type: "changing" }, true],
      ] as const) {
        let end = () => {};
        p.waits(new Promise<void>((done) => (end = done)));
        p.answers("On Friday [1].", `\u0005${JSON.stringify(event)}\n`);
        await p.type("When is the move?");
        await p.send();
        expect(p.box.textContent).toContain("On Friday");
        expect(p.box.textContent.includes("Preparing the change")).toBe(says);
        await act(async () => end());
      }
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("puts a voice command in the field with the cursor at its end and Send standing out, and sends nothing", async () => {
    try {
      const p = await drawnPanel();
      const stands = () => (p.sendButton()?.getAttribute("class") ?? "").split(" ").includes("ai-ready");
      const cursor = vi.spyOn(p.field(), "setSelectionRange");
      await act(async () => p.drawn.dictate.onState("on"));
      expect(p.drawn.line).toMatchObject({ state: "on", said: false });
      const [text] = ["Move the dentist to Friday"];
      Object.assign(p.field(), { value: text });
      await act(async () => {
        p.drawn.dictate.onChange(text);
        p.drawn.dictate.onSaid();
        p.drawn.dictate.onState("off");
      });
      expect(p.sent).toEqual([]);
      expect(p.drawn.line).toMatchObject({ state: "off", said: true });
      expect(p.doc.activeElement).toBe(p.field());
      expect(cursor).toHaveBeenLastCalledWith(text.length, text.length);
      expect(stands()).toBe(true);
      // Corrected, it still waits; more can be said with another press.
      await p.type("Move the dentist to Friday at 3");
      expect(stands()).toBe(true);
      await act(async () => p.drawn.dictate.onState("starting"));
      expect(stands()).toBe(false);
      // While it is spoken there is more to come: nothing is sent, by the button or by Enter, and the last words are in sight.
      Object.assign(p.field(), { scrollTop: 0, scrollHeight: 400 });
      await act(async () => p.drawn.dictate.onState("on"));
      expect((p.field() as unknown as { scrollTop: number }).scrollTop).toBe(p.doc.activeElement === p.field() ? 0 : 400);
      expect(p.sendButton()!.isOff).toBe(true);
      await p.send();
      await act(async () => propsOf(p.field()).onKeyDown({ key: "Enter", preventDefault: () => {}, nativeEvent: {} }));
      expect(p.sent).toEqual([]);
      await act(async () => p.drawn.dictate.onEnding(7));
      expect(p.drawn.line).toMatchObject({ state: "on", ending: 7 });
      await act(async () => {
        p.drawn.dictate.onEnding(null);
        p.drawn.dictate.onSaid();
        p.drawn.dictate.onState("off");
      });
      await p.send();
      expect(p.sent.map((x) => x.body.question)).toEqual(["Move the dentist to Friday at 3"]);
      expect(p.sent[0]!.body).not.toHaveProperty("spoken");
      expect(p.drawn.line.said).toBe(false);
      await p.type("Something typed");
      expect(stands()).toBe(false);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the end of the conversation in view when what stands below it grows, unless somebody reads further up", async () => {
    try {
      let grew = () => {};
      const watched: unknown[] = [];
      vi.stubGlobal("ResizeObserver", class {
        constructor(told: () => void) {
          grew = told;
        }
        observe(el: unknown) {
          watched.push(el);
        }
        disconnect() {
          watched.length = 0;
        }
      });
      const p = await drawnPanel();
      const list = p.box.querySelector(".ai-chat-list")!;
      expect(watched).toEqual([list]);
      const to = vi.fn();
      Object.assign(list, { scrollTo: to, scrollHeight: 900, scrollTop: 500, clientHeight: 400 });
      grew();
      expect(to.mock.calls).toEqual([[{ top: 900 }]]);
      Object.assign(list, { scrollTop: 100 });
      await act(async () => propsOf(list).onScroll({ currentTarget: list }));
      grew();
      expect(to).toHaveBeenCalledTimes(1);
      await p.leave();
      expect(watched).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the button behind the microphone while a command is spoken, or Discard would come to where a second press is to end it", async () => {
    try {
      const p = await drawnPanel();
      const shown = () => [p.has("start"), !!p.sendButton()];
      expect(shown()).toEqual([true, false]);
      await act(async () => p.drawn.dictate.onState("starting"));
      await act(async () => p.drawn.dictate.onState("on"));
      // The first words come: Send, which is narrower, waits for the end.
      await act(async () => p.drawn.dictate.onChange("Move the dentist"));
      expect([shown(), p.drawn.start.disabled]).toEqual([[true, false], true]);
      await act(async () => p.drawn.dictate.onState("writing"));
      expect(shown()).toEqual([true, false]);
      await act(async () => p.drawn.dictate.onState("off"));
      expect([shown(), p.sendButton()!.isOff]).toEqual([[false, true], false]);
      // More is said after what stands there: it was Send at the start, and stays so.
      await act(async () => p.drawn.dictate.onState("starting"));
      await act(async () => p.drawn.dictate.onChange(""));
      expect(shown()).toEqual([false, true]);
      await act(async () => p.drawn.dictate.onState("off"));
      expect([shown(), p.drawn.start.disabled]).toEqual([[true, false], false]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("sends no question that is longer than the server takes, as a long voice command may be, and says so", async () => {
    try {
      const p = await drawnPanel();
      const says = () => p.box.querySelector("[data-assistant-long]")?.textContent;
      await act(async () => p.drawn.dictate.onChange("a".repeat(8001)));
      expect([says(), p.sendButton()!.isOff]).toEqual(["A question can have at most 8,000 characters. Shorten it, or send it in parts.", true]);
      await p.send();
      await act(async () => propsOf(p.field()).onKeyDown({ key: "Enter", preventDefault: () => {}, nativeEvent: {} }));
      expect(p.sent).toEqual([]);
      await p.type(` ${"a".repeat(8000)} `);
      expect([says(), p.sendButton()!.isOff]).toEqual([undefined, false]);
      await p.send();
      expect(p.sent).toHaveLength(1);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers to read every answer aloud where something can, but not while the microphone is open", async () => {
    try {
      const p = await drawnPanel();
      p.answers("Two tasks are left.");
      await p.type("What is left?");
      await p.send();
      expect(p.drawn.listen).toMatchObject({ text: "Two tasks are left.", disabled: false });
      await act(async () => p.drawn.dictate.onState("on"));
      expect(p.drawn.listen.disabled).toBe(true);
      await act(async () => p.drawn.dictate.onState("off"));
      await act(async () => p.drawn.start.onStart());
      expect(p.drawn.listen.disabled).toBe(true);
      await act(async () => p.drawn.chat.onEnd());
      await act(async () => p.drawn.listen.onProblem("This device has no voice for your language."));
      expect(p.box.querySelector("[data-assistant-voice-problem]")!.textContent).toBe("This device has no voice for your language.");
      p.reads(false);
      await p.type("x");
      expect(p.has("listen")).toBe(false);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says which service reads aloud also where no service listens", async () => {
    try {
      const p = await drawnPanel({ voice: { listen: "browser", speak: "service", host: null, speakHost: "reads.example.org", seconds: 60 } });
      expect(p.box.textContent).toContain(" Read aloud by reads.example.org.");
      await p.leave();
      const none = await drawnPanel();
      expect(none.box.textContent).not.toContain("Read aloud by");
      await none.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("has the setting for changes behind a button of its bar, only for who may have things changed", async () => {
    try {
      const p = await drawnPanel();
      const button = () => p.box.querySelector("[data-assistant-settings]");
      expect([button()!.getAttribute("aria-label"), button()!.getAttribute("aria-expanded"), p.has("setting")]).toEqual(["Settings", "false", false]);
      await act(async () => pressNode(button()!));
      expect([button()!.getAttribute("aria-expanded"), p.has("setting")]).toEqual(["true", true]);
      await act(async () => pressNode(button()!));
      expect(p.has("setting")).toBe(false);
      await p.leave();
      const guest = await drawnPanel({ quick: { changes: false } });
      expect(guest.box.querySelector("[data-assistant-settings]")).toBeNull();
      await guest.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  const LOOP = { loop: { v: 2, web: true, search: true, searchHost: "search.example.org" }, prefs: { web: "ask" } };
  const timing = event({ type: "timing", ms: 8200, turns: 2 });
  const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: [], of: "q1" };

  it("tells of the wait by its own clock from the first second, and again between the last lookup and the first word", async () => {
    vi.useFakeTimers();
    try {
      const p = await drawnPanel(LOOP);
      const answer = p.writes();
      await p.type("When does the pool open?");
      await p.send();
      expect(p.sent[0]!.body).toMatchObject({ way: "quick", v: 2 });
      // Nothing for a second: most answers begin within it.
      expect(p.box.textContent).not.toContain("Thinking");
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(p.texts(".ai-state")).toEqual(["Thinking… 0:01Thinking…"]);
      await act(() => vi.advanceTimersByTimeAsync(2000));
      expect(p.box.textContent).toContain("Thinking… 0:03");
      // While it looks something up, the rows say so.
      await answer.say(p.loopHead(), event({ type: "tools", calls: [{ id: "t1", kind: "web", label: "swimming pool opening hours" }] }));
      expect(p.box.textContent).not.toContain("Thinking");
      expect(p.texts("[data-look='web']")).toEqual(["●Searching the web: «swimming pool opening hours»"]);
      await answer.say(event({ type: "tool", id: "t1", ok: true }));
      await act(() => vi.advanceTimersByTimeAsync(6000));
      expect(p.texts(".ai-state")).toEqual(["Writing the answer… 0:09Writing the answer…"]);
      await answer.say("At nine.");
      expect(p.box.textContent).not.toMatch(/Writing the answer|Thinking/);
      expect(p.box.querySelector(".ai-cursor")).not.toBeNull();
      // It looks once more: the wait is then told under what is written already, where the next words will come.
      await answer.say(event({ type: "tools", calls: [{ id: "t2", kind: "page", label: "example.org" }] }), event({ type: "tool", id: "t2", ok: true }));
      expect(p.box.querySelector(".ai-cursor")).toBeNull();
      const order = p.box.all().flatMap((n) => (["ai-answer", "ai-state"].includes(n.getAttribute("class") ?? "") ? [n.getAttribute("class")] : []));
      expect(order).toEqual(["ai-answer", "ai-state"]);
      expect(p.texts(".ai-state")[0]).toMatch(/^Writing the answer… 0:\d\d/);
      await answer.say(" On Sundays at ten.");
      expect(p.box.textContent).not.toMatch(/Writing the answer|Thinking/);
      await answer.say(timing);
      await answer.end();
      expect(p.box.querySelector(".ai-cursor")).toBeNull();
      await p.leave();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("shows the two newest lookups while it works, then one line that opens them all, and keeps a failed one in sight", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const answer = p.writes();
      await p.type("When does the pool open?");
      await p.send();
      const calls = [
        { id: "t1", kind: "find", label: "swimming pool" },
        { id: "t2", kind: "web", label: "swimming pool opening hours" },
        { id: "t3", kind: "page", label: "example.edu" },
      ];
      await answer.say(p.loopHead(), event({ type: "tools", calls, note: "I'll look that up." }));
      const working = p.box.querySelector("[data-assistant-looks='working']")!;
      // Not read out row by row, as the list around it would.
      expect(working.getAttribute("aria-live")).toBe("off");
      expect(p.texts(".ai-look-text")).toEqual(["Searching the web: «swimming pool opening hours»", "Reading example.edu"]);
      expect(p.texts(".ai-look-more")).toEqual(["+2"]);
      const read = { pages: [{ n: 2, url: "https://example.org/pool", title: "Opening hours" }, { n: 3, url: "https://example.net/closed", title: "Other", error: "http_status", status: 403 }], results: [{ url: "https://example.org/pool", title: "Opening hours" }, { url: "https://example.com/more", title: "More" }] };
      await answer.say(
        event({ type: "tool", id: "t1", ok: true, shown: { pages: [{ n: 1, id: "p1", title: "Swimming" }] } }),
        event({ type: "tool", id: "t2", ok: true, shown: read }),
        event({ type: "tool", id: "t3", ok: false, code: "failed", shown: { pages: [{ url: "https://example.edu/a", title: "", error: "timeout" }] } }),
        "At nine.",
        timing,
      );
      await answer.end();
      // Over: one line, tall enough for a finger, with what was read and how long it took. The assistant's passing sentence is gone.
      const fold = () => p.box.querySelector(".ai-look-fold")!;
      expect(fold().textContent).toBe("▸Looked into your pages: 1 read · Looked up on the web: example.org · 8 s");
      expect(fold().getAttribute("aria-expanded")).toBe("false");
      expect(styles[0]!.textContent).toMatch(/^\.ai-look-fold \{[^}]*min-height: 44px;/m);
      expect(p.box.textContent).not.toContain("I'll look that up.");
      expect(p.texts("[data-look-warning]")).toEqual(["!example.edu: took too long"]);
      expect(p.box.querySelector(".ai-look-list")).toBeNull();

      await act(async () => pressNode(fold()));
      expect(fold().getAttribute("aria-expanded")).toBe("true");
      expect(p.texts(".ai-look-text")).toEqual(["Looked into your pages: 1 read · Looked up on the web: example.org · 8 s", "Searching your pages: «swimming pool»", "Searching the web: «swimming pool opening hours»", "example.edu: took too long"]);
      // Its own page opens inside the app; a page on the web names its site, and why one could not be read.
      const list = p.box.querySelector(".ai-look-list")!;
      expect(list.all().flatMap((n) => (n.nodeName === "A" ? [[n.textContent, propsOf(n).href]] : []))).toEqual([["Swimming", "/page/p1"]]);
      expect(list.querySelectorAll(".ai-look-pages").map((n) => n.textContent)).toEqual(["Swimming", "Opening hours (example.org)Other (example.net) refused by the siteAlso found: example.com", "example.edu took too long"]);
      // Opened after the app's question, which names the address in full.
      const link = list.all().find((n) => n.nodeName === "BUTTON" && n.textContent === "Opening hours")!;
      await act(async () => pressNode(link));
      expect(p.asked).toEqual(["Open this address in a new tab?\n\nhttps://example.org/pool"]);
      expect(p.opened).toEqual([["https://example.org/pool", "_blank", "noopener,noreferrer"]]);
      await act(async () => pressNode(fold()));
      expect(p.box.querySelector(".ai-look-list")).toBeNull();
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("draws a sentence without a lookup as a plain row, and a page without an address by its name alone", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const answer = p.writes();
      await p.type("When does the pool open?");
      await p.send();
      await answer.say(p.loopHead(), event({ type: "tools", calls: [], note: "I'll look that up." }));
      expect(p.texts("[data-look]")).toEqual(["I'll look that up."]);
      const shown = { pages: [{ title: "Router", error: "private_address" }, { n: 1, title: "Opening hours" }], results: [{ url: "https://example.com/more", title: "More" }] };
      await answer.say(event({ type: "tools", calls: [{ id: "t1", kind: "web", label: "pool" }] }), event({ type: "tool", id: "t1", ok: true, shown }), "At nine.", timing);
      await answer.end();
      const fold = p.box.querySelector(".ai-look-fold")!;
      // The site of the page that was read isn't known: no other one is named in its place.
      expect(fold.textContent).toBe("▸Looked up on the web · 8 s");
      await act(async () => pressNode(fold));
      const list = p.box.querySelector(".ai-look-pages")!;
      expect(list.querySelectorAll("li").map((n) => n.textContent)).toEqual(["Router couldn't be read", "Opening hours", "Also found: example.com"]);
      expect(list.all().flatMap((n) => (["A", "BUTTON"].includes(n.nodeName) ? [n.textContent] : []))).toEqual(["example.com"]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("links a source on the web so that it asks before it leaves: in the list, behind its number and in what goes into the page", async () => {
    try {
      const insert = vi.fn();
      const p = await drawnPanel(LOOP, { ...pageCtx, insert });
      const sources = [{ n: 1, id: "p1", title: "Swimming" }, { n: 2, url: "https://example.org/pool_(new)", title: "Opening [hours]" }, { n: 3, url: "javascript:alert(1)", title: "Odd" }];
      p.loops("At nine [2], see [1] and [3].", event({ type: "sources", sources }), timing);
      await p.type("When does the pool open?");
      await p.send();
      // The numbers in the text and the rows of the list (whose own numbers are no links).
      const links = () => p.box.all().filter((n) => ["ai-cite", "ai-source"].includes(n.getAttribute("class") ?? "") && n.parentNode?.getAttribute("class") !== "ai-source");
      expect(links().map((n) => [n.nodeName, n.getAttribute("class"), n.textContent, propsOf(n).href])).toEqual([
        ["BUTTON", "ai-cite", "2", undefined],
        ["A", "ai-cite", "1", "/page/p1"],
        // Neither a page nor an address on the web: a number, and no link.
        ["SPAN", "ai-cite", "3", undefined],
        ["A", "ai-source", "1Swimming", "/page/p1"],
        ["BUTTON", "ai-source", "2Opening [hours]example.org", undefined],
        ["SPAN", "ai-source", "3Odd", undefined],
      ]);
      expect(links()[0]!.getAttribute("title")).toBe("Opening [hours] (example.org)");
      // Not opened unless the person says so.
      p.agrees(false);
      await act(async () => pressNode(links()[4]));
      expect(p.asked).toEqual(["Open this address in a new tab?\n\nhttps://example.org/pool_(new)"]);
      expect(p.opened).toEqual([]);
      p.agrees(true);
      await act(async () => pressNode(links()[0]));
      expect(p.opened).toEqual([["https://example.org/pool_(new)", "_blank", "noopener,noreferrer"]]);
      // Into the page: real links, to the page of the app and to the one on the web; what has no address stays a number.
      await act(async () => pressNode(p.button("Insert in the page")!));
      expect(insert).toHaveBeenCalledWith("At nine [Opening hours](https://example.org/pool_%28new%29), see [Swimming](https://notes.example.org/page/p1) and [3].");
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lists under an answer that was asked by voice only the pages of the web, also once the conversation is read again", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const sources = [{ n: 1, id: "p1", title: "Swimming" }, { n: 2, url: "https://example.org/pool", title: "Opening hours" }];
      // Neither text names a source: the spoken one because it is read aloud, which the server keeps with it.
      p.keeps([
        { id: "m1", role: "user", content: "When does the pool open?" },
        { id: "m2", role: "assistant", content: "At nine.", way: "quick", v: 2, spoken: true, sources },
        { id: "m3", role: "user", content: "And in writing?" },
        { id: "m4", role: "assistant", content: "At nine.", way: "quick", v: 2, sources },
      ]);
      await p.opens();
      const rows = p.box.all().filter((n) => n.getAttribute("class") === "ai-source");
      expect(rows.map((n) => n.textContent)).toEqual(["2Opening hoursexample.org", "1Swimming", "2Opening hoursexample.org"]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets nothing in an answer lead to another site while it is being written", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const answer = p.writes();
      await p.type("When does the pool open?");
      await p.send();
      await answer.say(p.loopHead({ sources: [{ n: 1, url: "https://example.org/pool", title: "Opening hours" }] }), "See [the site](https://elsewhere.example/) [1].");
      expect(typeof p.drawn.markdown.onExternalLink).toBe("function");
      p.drawn.markdown.onExternalLink("https://elsewhere.example/");
      const cite = () => p.box.all().find((n) => n.getAttribute("class") === "ai-cite")!;
      expect(propsOf(cite()).disabled).toBe(true);
      expect([p.asked, p.opened]).toEqual([[], []]);
      // Once it is over, the app asks as it does for every link to another site.
      await answer.say(timing);
      await answer.end();
      expect(p.drawn.markdown.onExternalLink).toBeUndefined();
      expect(propsOf(cite()).disabled).toBe(false);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks before it looks on the web with a card, also from a kept message, and holds the other offers back meanwhile", async () => {
    try {
      const p = await drawnPanel(LOOP);
      p.keeps([
        { id: "m1", role: "user", content: "Add milk, and when does the pool open?" },
        { id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1", consent },
      ]);
      await p.opens();
      const card = () => p.box.querySelector("[data-assistant-consent]");
      expect(propsOf(card()!)).toMatchObject({ role: "group", "aria-label": "Look this up on the web?" });
      expect(card()!.children.map((n) => n.textContent)).toEqual([
        "Look this up on the web?",
        "Search for: «swimming pool opening hours»",
        "These words go to the search service search.example.org. The assistant words its searches itself, after reading what you asked about.",
        "YesAlwaysNo",
        "Yes counts for this conversation. Always: for all; the chat's settings take it back.",
      ]);
      // One row of three, each tall enough for a finger.
      expect(styles[0]!.textContent).toMatch(/^\.ai-consent-buttons \.ai-btn \{[^}]*flex: 1;[^}]*min-height: 44px;/m);
      // What was changed before it asked is shown, without the offers under it: one question at a time.
      expect(p.drawn.changes).toEqual({ answer: "a1", changes: undefined, asking: true });
      expect(p.box.querySelector("[data-assistant-unasked]")).toBeNull();

      p.loops(event({ type: "tools", calls: [{ id: "t1", kind: "web", label: "swimming pool opening hours" }] }), event({ type: "tool", id: "t1", ok: true }), "At nine.", timing);
      await act(async () => pressNode(p.button("Always")!));
      expect(p.sent).toEqual([{ path: "/consent", body: expect.objectContaining({ v: 2, chatId: "c1", of: "q1", grant: "always", title: "Notes", text: "Some text" }) }]);
      expect(card()).toBeNull();
      expect(p.box.textContent).toContain("At nine.");
      expect(p.box.all().filter((n) => n.getAttribute("class") === "ai-msg-user")).toHaveLength(1);
      expect(p.drawn.changes).toEqual({ answer: "a1", changes: undefined });
      await p.leave();

      // A no is an answer too: the assistant goes on without the web, and the row says why.
      const no = await drawnPanel(LOOP);
      no.loops(event({ type: "consent", consent }));
      await no.type("When does the pool open?");
      await no.send();
      expect(no.box.querySelector("[data-assistant-consent]")).not.toBeNull();
      expect(no.box.querySelector("[role='alert']")).toBeNull();
      no.loops(event({ type: "tools", calls: [{ id: "t1", kind: "web", label: "swimming pool opening hours" }] }), event({ type: "tool", id: "t1", ok: false, code: "refused" }), "I can't say without looking it up.", timing);
      await act(async () => pressNode(no.button("No")!));
      expect(no.sent[1]).toMatchObject({ path: "/consent", body: { grant: "no", of: "q1" } });
      expect(no.texts("[data-look-warning]")).toEqual(["!Not looked up on the web: you said no"]);
      await no.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("no longer asks under a message that another question followed, and says that it was not looked up", async () => {
    try {
      const p = await drawnPanel(LOOP);
      p.keeps([
        { id: "m1", role: "user", content: "When does the pool open?" },
        { id: "m2", role: "assistant", content: "", way: "quick", v: 2, consent },
        { id: "m3", role: "user", content: "What is left to do?" },
        { id: "m4", role: "assistant", content: "Two tasks.", way: "quick", v: 2 },
        { id: "m5", role: "user", content: "And the pool?" },
        // Kept without the question it had asked.
        { id: "m6", role: "assistant", content: "", way: "quick", v: 2 },
        { id: "m7", role: "user", content: "Add milk" },
        { id: "m8", role: "assistant", content: "", way: "quick", v: 2, answer: "a1" },
        { id: "m9", role: "user", content: "Add milk, and tell me when the pool opens" },
        // It had changed something before it asked: the server keeps that it asked, so that this one says so too.
        { id: "m10", role: "assistant", content: "", way: "quick", v: 2, answer: "a2", asked: "web" },
        { id: "m11", role: "user", content: "Thanks" },
        { id: "m12", role: "assistant", content: "You're welcome.", way: "quick", v: 2 },
      ]);
      await p.opens();
      expect(p.box.querySelector("[data-assistant-consent]")).toBeNull();
      expect(p.texts("[data-assistant-unasked]")).toEqual(["Not looked up on the web.", "Not looked up on the web.", "Not looked up on the web."]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says what stays of an answer that was stopped after it had changed something", async () => {
    try {
      const p = await drawnPanel(LOOP);
      p.keeps([
        { id: "m1", role: "user", content: "Add milk, and when does the pool open?" },
        { id: "m2", role: "assistant", content: "Milk is on the list.", way: "quick", v: 2, answer: "a1", made: true, stopped: true, activity: [{ id: "t1", kind: "web", label: "swimming pool opening hours" }] },
        { id: "m3", role: "user", content: "When does the pool open?" },
        { id: "m4", role: "assistant", content: "It opens", way: "quick", v: 2, stopped: true },
        // Its change only waits on its card.
        { id: "m5", role: "user", content: "Add bread, and when does the pool open?" },
        { id: "m6", role: "assistant", content: "Bread goes on the list.", way: "quick", v: 2, answer: "a2", made: false, stopped: true },
      ]);
      await p.opens();
      expect(p.texts(".ai-state")).toEqual(["Stopped. What was changed before stays, and can be undone.", "Stopped.", "Stopped."]);
      // The lookup that never ended says so, once the rows are opened.
      await act(async () => pressNode(p.box.querySelector(".ai-look-fold")!));
      expect(p.texts("[data-look-state='stopped']")).toEqual(["■Searching the web: «swimming pool opening hours» · stopped"]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers no text for a page that broke off and that the server could not hand over as it keeps it", async () => {
    try {
      const p = await drawnPanel(LOOP);
      p.loops("See [the plan](https://elsewhere.example/plan).", "\u0000The service stopped.");
      await p.type("Where is the plan?");
      await p.send();
      expect(p.box.textContent).toContain("The service stopped.");
      expect([!!p.button("Insert in the page"), !!p.button("Copy")]).toEqual([false, true]);
      // Handed over, it is the kept text that stands there, and that goes into a page.
      p.says({ state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "See the plan.", way: "quick", v: 2, error: "The service stopped." } });
      await p.type("Where is the plan?");
      await p.send();
      expect(p.box.all().filter((n) => n.getAttribute("class") === "ai-answer").map((n) => n.textContent)).toEqual(["See the plan(elsewhere.example).", "See the plan."]);
      expect(p.box.all().filter((n) => n.nodeName === "BUTTON" && n.textContent === "Insert in the page")).toHaveLength(1);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the words of the voice chat out of its text field while something is written in the conversation, and takes an early yes for no answer", async () => {
    try {
      const p = await drawnPanel(LOOP);
      await act(async () => p.drawn.start.onStart());
      const first = p.writes();
      let taken: unknown;
      await act(async () => void p.drawn.chat.onAsk("When does the pool open?", false));
      expect(p.drawn.chat.free()).toBe(false);
      await act(async () => void (taken = await p.drawn.chat.onAsk("And the prices?", true)));
      expect(taken).toEqual({ busy: true });
      // It stops to ask whether it may look on the web. What was said before that is one more question, whatever it is.
      await first.say(p.loopHead(), event({ type: "consent", consent }));
      await first.end();
      expect(p.drawn.chat.messages.at(-1).consent).toBeTruthy();
      expect(p.drawn.chat.free()).toBe(true);
      p.loops("At nine.", timing);
      p.sent.length = 0;
      await act(async () => void (taken = await p.drawn.chat.onAsk("Yes", true)));
      expect(taken).toBe(true);
      expect(p.sent.map(({ path, body }: any) => [path, body.question, body.grant])).toEqual([["/chat", "Yes", undefined]]);
      await act(async () => p.drawn.chat.onEnd());
      expect(p.drawn.dictate.value).toBe("");
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks a spoken question again as a spoken one, and shows in the voice window how hard it thinks about one", async () => {
    try {
      const p = await drawnPanel({ ...LOOP, thinking: true, efforts: ["default", "fast", "max"], effort: { chat: "max" } });
      await act(async () => p.drawn.start.onStart());
      expect(p.drawn.chat.effort).toBe("Effort: Fast");
      p.loops(timing);
      await act(async () => void (await p.drawn.chat.onAsk("Add milk", false)));
      const failed = p.drawn.chat.messages.at(-1);
      expect(failed).toMatchObject({ spoken: true, error: expect.any(String) });
      p.loops("It is there.", timing);
      p.sent.length = 0;
      await act(async () => pressNode(p.button("Try again")!));
      expect(p.sent[0]!.body).toMatchObject({ question: "Add milk", spoken: true });
      expect(p.sent[0]!.body).not.toHaveProperty("effortChosen");
      await act(async () => propsOf(p.box.querySelector(".ai-bar-effort")!.querySelector("select")!).onChange({ target: { value: "max" } }));
      expect(p.drawn.chat.effort).toBe("Effort: Maximum");
      await act(async () => void (await p.drawn.chat.onAsk("And eggs", false)));
      expect(p.sent[1]!.body).toMatchObject({ effort: "max", effortChosen: true, spoken: true });
      await p.leave();
      // An old conversation that was given "Maximum" without anybody choosing it there, and one in which it was chosen.
      for (const [chat, level] of [[{ effort: "max" }, "Fast"], [{ effort: "max", effortChosen: true }, "Maximum"]] as const) {
        const old = await drawnPanel({ ...LOOP, thinking: true, efforts: ["default", "fast", "max"], effort: { chat: "default" } });
        old.keeps([{ id: "m1", role: "user", content: "Milk?" }, { id: "m2", role: "assistant", content: "On the list." }], chat);
        await old.opens();
        expect(propsOf(old.box.querySelector(".ai-bar-effort")!.querySelector("select")!).value).toBe("max");
        await act(async () => old.drawn.start.onStart());
        expect(old.drawn.chat.effort).toBe(`Effort: ${level}`);
        await old.leave();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("takes a typed or spoken yes for the answer to the assistant's question, adds no message for it, and offers once to stop asking", async () => {
    storage();
    try {
      const p = await drawnPanel(LOOP);
      const questions = () => p.texts(".ai-msg-user");
      const looked = [event({ type: "tools", calls: [{ id: "t1", kind: "web", label: "swimming pool opening hours" }] }), event({ type: "tool", id: "t1", ok: true }), "At nine.", timing];
      p.loops(event({ type: "consent", consent }));
      await p.type("When does the pool open?");
      await p.send();
      expect(p.box.querySelector("[data-assistant-consent]")).not.toBeNull();
      // What a person really says: a whole sentence made of such words, whatever the language of the interface.
      p.loops(...looked);
      await p.type("ja das wäre gut schlag das bitte mal im Internet nach");
      await p.send();
      expect(p.sent[1]).toMatchObject({ path: "/consent", body: { v: 2, chatId: "c1", of: "q1", grant: "chat", title: "Notes" } });
      expect(p.sent[1]!.body).not.toHaveProperty("question");
      expect(questions()).toEqual(["When does the pool open?"]);
      expect(propsOf(p.field()).value).toBe("");
      expect(p.box.querySelector("[data-assistant-consent]")).toBeNull();
      expect(p.box.textContent).toContain("At nine.");

      // A word can't allow it for good: that is offered once, under the answer, and needs a press.
      const offer = () => p.box.querySelector("[data-assistant-web-offer]");
      expect(offer()!.textContent).toBe("Look things up on the web without asking from now on?AlwaysKeep asking");
      await act(async () => pressNode(p.button("Keep asking")));
      expect(offer()).toBeNull();
      expect(p.told.some((c) => c.path === "/prefs")).toBe(false);

      // A no is taken the same way; said aloud, the words are a spoken answer.
      p.loops(event({ type: "consent", consent: { ...consent, of: "q2" } }));
      await p.type("And on Sunday?");
      await p.send();
      p.loops("I can't say without looking it up.", timing);
      await act(async () => p.drawn.start.onStart());
      let taken: unknown;
      await act(async () => void (taken = await p.drawn.chat.onAsk("Nein danke")));
      expect(taken).toBe(true);
      expect(p.sent[3]).toMatchObject({ path: "/consent", body: { of: "q2", grant: "no", spoken: true } });
      await act(async () => p.drawn.chat.onEnd());
      expect(questions()).toEqual(["When does the pool open?", "And on Sunday?"]);

      // Answered once on this device, the offer does not come back after the next yes.
      p.loops(event({ type: "consent", consent: { ...consent, of: "q3" } }));
      await p.type("And on Monday?");
      await p.send();
      p.loops(...looked);
      await p.type("ok");
      await p.send();
      expect(p.sent[5]).toMatchObject({ path: "/consent", body: { of: "q3", grant: "chat" } });
      expect(offer()).toBeNull();

      // Anything else is a new question: the assistant's own is then no longer asked, and says so.
      p.loops(event({ type: "consent", consent: { ...consent, of: "q4" } }));
      await p.type("And on Tuesday?");
      await p.send();
      p.loops("Two tasks.", timing);
      await p.type("What is left to do?");
      await p.send();
      expect(p.sent[7]).toMatchObject({ path: "/chat", body: { question: "What is left to do?" } });
      expect(p.box.querySelector("[data-assistant-consent]")).toBeNull();
      expect(p.texts("[data-assistant-unasked]")).toEqual(["Not looked up on the web."]);
      await p.leave();

      // "Always" on the offer is kept for the person.
      storage();
      const always = await drawnPanel(LOOP);
      always.loops(event({ type: "consent", consent }));
      await always.type("When does the pool open?");
      await always.send();
      always.loops(...looked);
      await always.type("Yes please");
      await always.send();
      await act(async () => pressNode(always.button("Always")));
      expect(always.told.filter((c) => c.path === "/prefs")).toEqual([{ path: "/prefs", body: { web: "always" } }]);
      expect(always.box.querySelector("[data-assistant-web-offer]")).toBeNull();
      await always.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers to ask again when the assistant's question is no longer asked", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const question = { id: "m1", role: "user", content: "When does the pool open?" };
      p.keeps([question, { id: "m2", role: "assistant", content: "", way: "quick", v: 2, consent }]);
      await p.opens();
      // Another window asked something else meanwhile.
      p.keeps([question, { id: "m2", role: "assistant", content: "", way: "quick", v: 2 }, { id: "m3", role: "user", content: "What is left to do?" }, { id: "m4", role: "assistant", content: "Two tasks." }]);
      p.refuses(Object.assign(new Error("This is no longer asked."), { status: 409, code: "consent_gone" }));
      await act(async () => pressNode(p.button("Yes")));
      expect(p.box.querySelector("[data-assistant-consent]")).toBeNull();
      expect(p.box.textContent).toContain("Two tasks.");
      expect(p.box.querySelector("[role='alert']")!.textContent).toBe("The assistant no longer waits for this answer.Ask again");
      p.loops("At nine.", timing);
      await act(async () => pressNode(p.box.querySelector("[data-assistant-again]")!));
      // It goes on with the answer that had asked: what that one changed before is found again, not made twice.
      expect(p.sent.at(-1)).toMatchObject({ path: "/chat", body: { chatId: "c1", question: "When does the pool open?", answerOf: "q1" } });
      expect(p.box.querySelector("[role='alert']")).toBeNull();
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tries an answer again that failed after it had changed something, so that nothing is changed twice", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const changed = event({ type: "changes", answer: "a1", changes: [] });
      const failure = "\u0000The service stopped.";
      const again = () => act(async () => pressNode(p.button("Try again")!));
      p.loops("Milk goes on the list.", changed, failure);
      await p.type("Add milk, and tell me what is on the list then");
      await p.send();
      const first = p.sent[0]!.body.askId;
      expect(p.sent[0]!.body).not.toHaveProperty("answerOf");
      // Under its own id the server would only give the failed answer again: it is a new question, which goes on with that one.
      await again();
      expect(p.sent[1]).toMatchObject({ path: "/chat", body: { question: "Add milk, and tell me what is on the list then", answerOf: first } });
      expect(p.sent[1]!.body.askId).not.toBe(first);
      // The changes stay under the id of the first one, however often it is tried.
      p.loops(failure);
      await again();
      expect(p.sent[2]!.body.answerOf).toBe(first);
      expect(p.sent[2]!.body.askId).not.toBe(p.sent[1]!.body.askId);
      // One that came to nothing is asked again under its own id, and still names the first.
      p.loops("Milk and bread.", timing);
      await again();
      expect(p.sent[3]!.body).toMatchObject({ askId: p.sent[2]!.body.askId, answerOf: first });
      expect(p.button("Try again")).toBeUndefined();
      await p.leave();

      // An answer that stopped with a question, and failed once it went on.
      const paused = await drawnPanel(LOOP);
      paused.loops(changed, event({ type: "consent", consent }));
      await paused.type("Add milk, and when does the pool open?");
      await paused.send();
      paused.loops(failure);
      await act(async () => pressNode(paused.button("Yes")!));
      expect(paused.box.textContent).toContain("The service stopped.");
      await act(async () => pressNode(paused.button("Try again")!));
      expect(paused.sent[2]).toMatchObject({ path: "/chat", body: { answerOf: "q1" } });
      expect(paused.sent[2]!.body.askId).not.toBe(paused.sent[1]!.body.askId);
      await paused.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says in a conversation from the history that a restart cut its answer off, and asks the question again", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const alerts = () => p.box.all().flatMap((n) => (n.getAttribute("role") === "alert" ? [n.textContent] : []));
      const messages = (more: object) => [{ id: "m1", role: "user", content: "Add milk, and what is on the list?" }, { id: "m2", role: "assistant", content: "", way: "quick", cut: true, answerOf: "question-0001", ...more }];
      p.keeps(messages({ answer: "a1", made: true }));
      await p.opens();
      expect(alerts()).toEqual(["The server was restarted before the answer was finished. What was changed before that stays."]);
      expect(p.button("Try again")).toBeDefined();
      p.keeps(messages({ made: false }));
      // Opened twice, it says the same.
      for (let i = 0; i < 2; i++) {
        await p.opens();
        expect(alerts()).toEqual(["The server was restarted before the answer was finished. Nothing was changed."]);
      }
      await act(async () => pressNode(p.button("Try again")!));
      expect(p.sent.at(-1)!.body).toMatchObject({ question: "Add milk, and what is on the list?", answerOf: "question-0001" });
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("offers no second try where nobody knows any more under which question something was changed", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const messages = (more: object) => [{ id: "m1", role: "user", content: "Add milk, and what is on the list?" }, { id: "m2", role: "assistant", content: "Milk goes on the list.", way: "quick", v: 2, error: "The service stopped.", ...more }];
      p.keeps(messages({ answer: "a1", made: true }));
      await p.opens();
      expect(p.button("Try again")).toBeUndefined();
      expect(p.texts("[data-assistant-changed-stays]")).toEqual(["What was changed stays. Ask again only for what is missing."]);
      p.keeps(messages({ answer: "a1", made: false }));
      await p.opens();
      expect(p.texts("[data-assistant-changed-stays]")).toEqual([]);
      // Nothing was changed: it can be asked again.
      p.keeps(messages({}));
      await p.opens();
      expect(p.button("Try again")).toBeDefined();
      expect(p.texts("[data-assistant-changed-stays]")).toEqual([]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("tries a failed answer again after a reload as one that goes on with it, and shows its changes once", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const failed = { id: "m2", role: "assistant", content: "Milk goes on the list.", way: "quick", v: 2, error: "The service stopped.", answer: "a1", answerOf: "q1", note: "One was left out." };
      const question = { role: "user", content: "Add milk, and what is on the list?" };
      p.keeps([{ id: "m1", ...question }, failed]);
      await p.opens();
      expect(p.texts("[data-stub-changes]")).toHaveLength(1);
      p.loops("It holds milk.", event({ type: "changes", answer: "a1", changes: [] }), timing);
      await act(async () => pressNode(p.button("Try again")!));
      expect(p.sent[0]!.body).toMatchObject({ question: question.content, answerOf: "q1" });
      expect(p.sent[0]!.body.askId).not.toBe("q1");
      // They are shown where they were told of last, with their note.
      expect(p.texts("[data-stub-changes]")).toHaveLength(1);
      expect(p.texts("[data-assistant-note]")).toEqual([]);
      // Those of an answer that came to its end stay with it, also when a later one tells of them again.
      p.keeps([{ id: "m1", ...question }, { ...failed, error: undefined }, { id: "m3", role: "user", content: "Undo that" }, { id: "m4", role: "assistant", content: "Undone.", way: "quick", answer: "a1" }]);
      await p.opens();
      expect(p.texts("[data-stub-changes]")).toHaveLength(2);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says that the person said no only of a lookup on the web", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const calls = [{ id: "t1", kind: "read", label: "Budget 2027" }, { id: "t2", kind: "table", label: "Tasks" }, { id: "t3", kind: "page", label: "example.org" }];
      p.loops(event({ type: "tools", calls }), ...calls.map(({ id }) => event({ type: "tool", id, ok: false, code: "refused" })), "I can't read that page.", timing);
      await p.type("What is in the budget?");
      await p.send();
      expect(p.texts("[data-look-warning]")).toEqual(["!Reading «Budget 2027»: not within what may be read here", "!Reading the database «Tasks»: not within what may be read here", "!Not looked up on the web: you said no"]);
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("takes the answer to the assistant's question also in a conversation with no room for another question", async () => {
    try {
      const p = await drawnPanel(LOOP);
      const full = [
        ...Array.from({ length: 198 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? "assistant" : "user", content: "x" })),
        { id: "q", role: "user", content: "When does the pool open?" },
        { id: "a", role: "assistant", content: "", way: "quick", v: 2, consent },
      ];
      p.keeps(full);
      await p.opens();
      expect(p.box.querySelector("[role='alert']")!.textContent).toContain("This conversation is full");
      expect(["Yes", "Always", "No"].map((label) => !!propsOf(p.button(label)!).disabled)).toEqual([false, false, false]);
      // Another question has no room, and stays in the field; the answer to that one adds none.
      await p.type("What is left to do?");
      expect(propsOf(p.sendButton()!).disabled).toBe(true);
      await p.send();
      expect(p.sent).toEqual([]);
      expect(propsOf(p.field()).value).toBe("What is left to do?");
      p.loops("At nine.", timing);
      await p.type("yes");
      expect(propsOf(p.sendButton()!).disabled).toBe(false);
      await p.send();
      expect(p.sent).toEqual([{ path: "/consent", body: expect.objectContaining({ grant: "chat", of: "q1" }) }]);
      expect(propsOf(p.field()).value).toBe("");
      expect(p.box.textContent).toContain("At nine.");
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("goes on as a spoken answer after a press on the card while the voice chat is open", async () => {
    try {
      const p = await drawnPanel(LOOP);
      p.loops(event({ type: "consent", consent }));
      await p.type("When does the pool open?");
      await p.send();
      await act(async () => p.drawn.start.onStart());
      p.loops(event({ type: "consent", consent: { ...consent, of: "q2" } }));
      await act(async () => pressNode(p.button("Yes")!));
      expect(p.sent[1]).toMatchObject({ path: "/consent", body: { of: "q1", grant: "chat", spoken: true } });
      await act(async () => p.drawn.chat.onEnd());
      await p.leave();

      // Typed, and pressed without it: a written answer.
      const typed = await drawnPanel(LOOP);
      typed.loops(event({ type: "consent", consent }));
      await typed.type("When does the pool open?");
      await typed.send();
      await act(async () => pressNode(typed.button("Yes")!));
      expect(typed.sent[1]!.body).not.toHaveProperty("spoken");
      await typed.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks nothing when what is typed applies what waits, and says why something stayed open", async () => {
    try {
      const p = await drawnPanel();
      let note: string | null = null;
      const applied: string[] = [];
      const seen: unknown[] = [];
      (p.ai as Record<string, unknown>).useByWord = (messages: unknown[]) => {
        seen.push(messages.at(-1));
        return { takes: (words: string) => words.trim() === "Apply all", apply: async () => void (applied.push("all"), (note = "One change waits for your press.")), note };
      };
      p.answers("Milk goes on the list.");
      await p.type("Add milk");
      await p.send();
      expect(seen.at(-1)).toMatchObject({ role: "assistant", content: "Milk goes on the list." });
      await p.type("Apply all ");
      expect(propsOf(p.sendButton()!).disabled).toBe(false);
      await p.send();
      expect([applied, p.sent.length, p.drawn.dictate.value]).toEqual([["all"], 1, ""]);
      expect(p.texts("[data-assistant-by-word]")).toEqual(["One change waits for your press."]);
      // Said by voice, the same words come here only where nothing waits.
      await act(async () => p.drawn.start.onStart());
      await act(async () => void (await p.drawn.chat.onAsk("Apply all")));
      expect([applied.length, p.sent.at(-1)!.body.question]).toEqual([1, "Apply all"]);
      await p.leave();
      // An older app has no such piece: the words are a question.
      const older = await drawnPanel();
      await older.type("Apply all");
      await older.send();
      expect(older.sent[0]!.body.question).toBe("Apply all");
      await older.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hands on what was said with a yes or a no, unless it was nothing more than that", async () => {
    storage();
    try {
      const p = await drawnPanel(LOOP);
      // What the app makes of the words, whichever they are: the chat goes by that alone.
      const ai = p.ai as { consentWords: (words: string) => "yes" | "no" | null; plainConsent?: (words: string) => boolean };
      ai.consentWords = (words) => (words.startsWith("Yes") ? "yes" : words === "No" ? "no" : null);
      const answersWith = async (words: string, spoken = false) => {
        p.loops(event({ type: "consent", consent }));
        await p.type("When does the pool open?");
        await p.send();
        p.loops("At nine.", timing);
        if (spoken) {
          await act(async () => p.drawn.start.onStart());
          await act(async () => void (await p.drawn.chat.onAsk(words)));
          await act(async () => p.drawn.chat.onEnd());
        } else {
          await p.type(words);
          await p.send();
        }
        return p.sent.at(-1)!;
      };
      // An app that can't tell whether more was said: the words always go along.
      ai.plainConsent = undefined;
      expect(await answersWith("Yes")).toMatchObject({ path: "/consent", body: { grant: "chat", words: "Yes" } });
      ai.plainConsent = (words) => words === "Yes" || words === "No";
      expect((await answersWith("Yes")).body).not.toHaveProperty("words");
      expect((await answersWith("No")).body).not.toHaveProperty("words");
      expect(await answersWith(" Yes and then add it to my shopping list ")).toMatchObject({ path: "/consent", body: { grant: "chat", words: "Yes and then add it to my shopping list" } });
      expect(await answersWith("Yes and then add it to my shopping list", true)).toMatchObject({ path: "/consent", body: { grant: "chat", spoken: true, words: "Yes and then add it to my shopping list" } });
      expect((await answersWith(`Yes ${"x".repeat(400)}`)).body.words).toHaveLength(300);
      // A press says nothing more, and what is neither is a question.
      p.loops(event({ type: "consent", consent }));
      await p.type("When does the pool open?");
      await p.send();
      p.loops("At nine.", timing);
      await act(async () => pressNode(p.button("Yes")!));
      expect(p.sent.at(-1)!.body).not.toHaveProperty("words");
      const question = await answersWith("Okay, stop");
      expect(question).toMatchObject({ path: "/chat", body: { question: "Okay, stop" } });
      expect(question.body).not.toHaveProperty("words");
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets a screen reader say that a lookup failed, but not the lookups themselves", async () => {
    try {
      const p = await drawnPanel(LOOP);
      p.loops(event({ type: "tools", calls: [{ id: "t1", kind: "web", label: "swimming pool" }] }), event({ type: "tool", id: "t1", ok: false, code: "failed" }), "I couldn't find it.", timing);
      await p.type("When does the pool open?");
      await p.send();
      expect(p.texts("[data-look-warning]")).toEqual(["!The web search didn't work"]);
      const looks = p.box.querySelector("[data-assistant-looks='done']")!;
      expect(looks.getAttribute("aria-live")).toBe("off");
      expect(looks.textContent).not.toContain("didn't work");
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("still shows the answers of an earlier version: the card of a run, and one that said it needed steps", async () => {
    try {
      const insert = vi.fn();
      const p = await drawnPanel(LOOP, { ...pageCtx, insert });
      p.keeps([
        { id: "m1", role: "user", content: "Compare all plans of this year" },
        { id: "m2", role: "assistant", content: "That takes longer.", way: "quick", steps: true },
        { id: "m3", role: "user", content: "Compare all plans of this year" },
        { id: "m4", role: "assistant", content: "", runId: "r1" },
        { id: "m5", role: "user", content: "Add milk" },
        { id: "m6", role: "assistant", content: "Milk is on the list.", way: "quick", answer: "a1" },
      ]);
      await p.opens();
      expect(p.box.textContent).toContain("That takes longer.");
      // The run's card is the app's, as wide as the conversation; it can start nothing anew.
      expect(p.box.querySelector(".ai-msg-run")!.getAttribute("aria-live")).toBe("off");
      expect(p.drawn.card.runId).toBe("r1");
      expect(p.drawn.card.onRetry).toBeUndefined();
      // What it found can still go into the page, with its sources as links.
      const [toPage] = p.drawn.card.actions({ text: "The plan [1].", sources: [{ n: 1, type: "page", id: "p9", title: "Plan" }] });
      await act(async () => toPage.props.onClick());
      expect(insert).toHaveBeenCalledWith("The plan [Plan](https://notes.example.org/page/p9).");
      expect(p.drawn.changes).toEqual({ answer: "a1", changes: undefined });
      // Nothing offers work in steps, and nothing says that an answer was not looked up.
      expect([p.has("mode"), p.has("steps"), p.has("offer")]).toEqual([false, false, false]);
      expect(p.box.querySelector("[data-assistant-unasked]")).toBeNull();
      await p.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("says that the assistant looks things up and where its searches go, and shows an example that asks for the web", async () => {
    try {
      const p = await drawnPanel(LOOP, databaseCtx);
      expect(p.texts(".ai-hello")).toEqual(["Ask anything: the assistant looks into your pages and databases, and on the web when you allow it."]);
      expect(p.texts(".ai-chip")).toEqual(["Which tasks are still open?", "What was decided at the last meetings?", "Which pages talk about the budget?", "Look up a pancake recipe on the web"]);
      expect(p.texts(".ai-note")[0]).toContain("with each question. What it looks up for an answer (pages, rows, web pages) is sent too. Web searches go to search.example.org. 12 pages indexed");
      await p.leave();
      const page = await drawnPanel(LOOP);
      expect(page.texts(".ai-chip").at(-1)).toBe("Look up a pancake recipe on the web");
      expect(page.texts(".ai-note")[0]).toContain("This page is sent to Anthropic (model-1) with each question. What it looks up for an answer (pages, rows, web pages) is sent too. Web searches go to search.example.org.");
      await page.leave();

      // Where the web is not for this person, or no search service is set up, nothing promises it.
      const none = await drawnPanel({ loop: { v: 2, web: false, search: false, searchHost: null } }, databaseCtx);
      expect(none.texts(".ai-hello")).toEqual(["Ask anything: the assistant looks into your pages and databases."]);
      expect(none.texts(".ai-chip")).toHaveLength(3);
      expect(none.texts(".ai-note")[0]).toContain("What it looks up for an answer (pages and rows) is sent too. 12 pages indexed");
      expect(none.box.textContent).not.toContain("Web searches go to");
      await none.leave();
      const pagesOnly = await drawnPanel({ loop: { v: 2, web: true, search: false, searchHost: null } }, databaseCtx);
      expect(pagesOnly.texts(".ai-chip")).toHaveLength(3);
      expect(pagesOnly.box.textContent).not.toContain("Web searches go to");
      await pagesOnly.leave();
      // An older server answers from the passages it finds, as it always did.
      const older = await drawnPanel({}, databaseCtx);
      expect(older.texts(".ai-hello")[0]).toContain("looks for the passages that answer it");
      expect(older.box.textContent).not.toContain("What it looks up");
      await older.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lets the person choose whether the assistant asks before it looks on the web, and take back the yes of a conversation", async () => {
    try {
      const p = await drawnPanel({ ...LOOP, quick: { changes: false } });
      p.keeps([{ id: "m1", role: "user", content: "When does the pool open?" }, { id: "m2", role: "assistant", content: "At nine.", way: "quick", v: 2, web: true }], { web: { host: "search.example.org", at: 1 } });
      await p.opens();
      const pressed = () => Object.fromEntries(p.box.querySelector("[data-assistant-web-setting]")!.all().flatMap((n) => (n.hasAttribute("aria-pressed") ? [[n.textContent, n.getAttribute("aria-pressed")]] : [])));
      // Behind the settings of the chat, also for who may have nothing changed at once.
      await act(async () => pressNode(p.box.querySelector("[data-assistant-settings]")!));
      expect(p.has("setting")).toBe(false);
      expect(p.box.querySelector("[data-assistant-web-setting]")!.textContent).toBe("Looking things up on the webAsk firstAlways allowAllowed in this conversationTake back");
      expect(pressed()).toEqual({ "Ask first": "true", "Always allow": "false" });
      await act(async () => pressNode(p.button("Always allow")));
      expect(p.told.at(-1)).toEqual({ path: "/prefs", body: { web: "always" } });
      expect(pressed()).toEqual({ "Ask first": "false", "Always allow": "true" });
      await act(async () => pressNode(p.button("Ask first")));
      expect(p.told.at(-1)).toEqual({ path: "/prefs", body: { web: "ask" } });
      expect(pressed()).toEqual({ "Ask first": "true", "Always allow": "false" });
      // The yes of this conversation: taken back on the server, and no longer said.
      await act(async () => pressNode(p.button("Take back")));
      expect(p.told.at(-1)).toEqual({ path: "/chats/c1", body: { web: false } });
      expect(p.box.querySelector("[data-assistant-web-setting]")!.textContent).toBe("Looking things up on the webAsk firstAlways allow");
      await p.leave();

      // Nothing to set where the web is not for this person.
      const guest = await drawnPanel({ loop: { ...LOOP.loop, web: false }, quick: { changes: false } });
      expect(guest.box.querySelector("[data-assistant-settings]")).toBeNull();
      await guest.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("moves what to ask about down to the field on a phone", async () => {
    const desktop = draw(loaded.panel, pageCtx);
    expect(desktop).toMatch(/^<div class="ai-panel-wrap"><div class="ai-scope">/);
    expect(desktop).not.toContain("ai-chat-scope");

    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: query === "(max-width: 640px)", addEventListener: () => {}, removeEventListener: () => {} }) });
    try {
      const html = draw(loaded.panel, pageCtx);
      expect(html).not.toMatch(/^<div class="ai-panel-wrap"><div class="ai-scope">/);
      // Right above the field, and nothing else there.
      expect(html).toMatch(/<div class="ai-chat-foot"><div class="ai-chat-scope"><div class="ai-scope">[\s\S]*?<\/div><\/div><\/div><form class="ai-chat-form">/);
      // Once, not once above and once below.
      expect(html.match(/data-assistant-scope="all"/g)).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

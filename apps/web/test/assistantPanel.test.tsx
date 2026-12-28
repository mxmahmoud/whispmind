import * as React from "react";
import { act } from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CATALOGUES, LOCALES, setLocaleResolver, t, type MessageKey } from "@whispmind/shared";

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
import { turns } from "./settled";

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

  it("offers work in steps where the app says it may be started, and shows a dot while a run works", async () => {
    let watched = (_: { working: boolean; unseen: boolean }) => {};
    let offered = true;
    const stub = (name: string) => () => React.createElement("div", { "data-stub": name });
    const ai = {
      useAiInfo: () => ({ data: {} }),
      runAvailability: () => ({ offered, blocked: null }),
      looksComplex: () => false,
      watchRuns: (listener: typeof watched) => ((watched = listener), () => {}),
      consentMemory: { has: () => false, remember: () => {}, forget: () => {} },
      needsConsent: () => true,
      RunMode: stub("mode"),
      RunOffer: stub("offer"),
      RunCard: stub("card"),
      StepsButton: stub("steps"),
    };
    const { panel } = await load({}, ai);
    expect(draw(panel, pageCtx)).toContain('data-stub="mode"');
    expect(panel.badge()).toBe(false);
    // Nothing to see yet: the button says that it is at work.
    watched({ working: true, unseen: false });
    expect(panel.badge()).toBe("working");
    watched({ working: false, unseen: false });
    expect(panel.badge()).toBe(false);

    // Runs off, or a service that can't be used: no choice of how to answer.
    offered = false;
    expect(draw(panel, pageCtx)).not.toContain('data-stub="mode"');
    // Nothing of a run could be kept where conversations aren't.
    offered = true;
    const unkept = await load({ chats: { keep: false, max: 500, maxMessages: 200, days: 0 } }, ai);
    expect(draw(unkept.panel, pageCtx)).not.toContain('data-stub="mode"');
    // An app without these pieces only answers directly.
    expect(draw(loaded.panel, pageCtx)).not.toContain("data-stub");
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

  it("starts the next run at the depth and effort agreed with \"don't ask again\", and asks again after another effort", async () => {
    // What was drawn last of each kind, to press what a person would press.
    const drawn: Record<string, any> = {};
    const spy = {
      ...React,
      createElement: (type: any, props: any, ...children: any[]) => {
        const kind = typeof type === "string" ? (props?.className === "ai-chip" || type === "select" ? type : null) : type.kind;
        if (kind && !(kind === "button" && drawn.button)) drawn[kind] = props;
        return React.createElement(type, props, ...children);
      },
    };
    const stub = (kind: string) => Object.assign(() => null, { kind });
    const remembered = new Set<string>();
    const ai = {
      useAiInfo: () => ({ data: {} }),
      runAvailability: () => ({ offered: true, blocked: null }),
      looksComplex: () => false,
      watchRuns: () => () => {},
      consentMemory: { has: (id: string) => remembered.has(id), remember: (id: string) => void remembered.add(id), forget: (id: string) => void remembered.delete(id) },
      needsConsent: (dontAsk: boolean) => !dontAsk,
      RunMode: stub("mode"),
      RunOffer: stub("offer"),
      RunCard: stub("card"),
      StepsButton: stub("steps"),
    };
    const sent: Record<string, unknown>[] = [];
    const api = async (path: string, init?: { method?: string; body?: Record<string, unknown> }) => {
      if (path === "/info") return info;
      if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
      if (path === "/runs") {
        sent.push(init!.body!);
        return { chat: { id: "c1", title: "Plan" }, runId: `run-${sent.length}`, messages: [] };
      }
      return { chat: { id: "c1", title: "Plan" }, chats: [], keep: true };
    };
    const { panel } = await load({}, ai, { api, React: spy });
    draw(panel, pageCtx);
    drawn.mode.onChange({ mode: "steps", depth: "standard" });
    delete drawn.button;
    draw(panel, pageCtx);
    // The first suggestion of an empty chat: it sends its words the way the composer says.
    const suggestion = drawn.button.onClick;
    suggestion();
    expect(sent).toEqual([]);
    draw(panel, pageCtx);
    await drawn.offer.onStart({ depth: "standard", web: false, proposals: false, effort: "fast", dontAskAgain: true });
    expect(sent).toHaveLength(1);

    suggestion();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ depth: "standard", effort: "fast", web: false });

    // Another effort in the conversation's menu: the card again, not a run.
    await turns();
    draw(panel, pageCtx);
    drawn.select.onChange({ target: { value: "thorough" } });
    delete drawn.offer;
    suggestion();
    draw(panel, pageCtx);
    expect(drawn.offer).toBeTruthy();
    expect(sent).toHaveLength(2);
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
      expect(taken).toBe(false);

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

  it("asks for no spoken question while work in steps goes on, and keeps one that was refused in the field", async () => {
    const drawn: Record<string, any> = {};
    const piece = (name: string) => (props: any) => ((drawn[name] = props), React.createElement("div", { [`data-stub-${name}`]: "" }));
    const voice = { listen: "service", speak: "device", host: "speech.example.org", seconds: 60 };
    const remembered = new Set<string>();
    const ai = {
      useAiInfo: () => ({ data: {}, refetch: () => {} }),
      runAvailability: () => ({ offered: true, blocked: null }),
      looksComplex: () => false,
      watchRuns: () => () => {},
      consentMemory: { has: (id: string) => remembered.has(id), remember: (id: string) => void remembered.add(id), forget: (id: string) => void remembered.delete(id) },
      needsConsent: (dontAsk: boolean) => !dontAsk,
      RunMode: piece("mode"),
      RunOffer: piece("offer"),
      RunCard: piece("card"),
      StepsButton: piece("steps"),
      voice: { canVoice: () => true, whereTo: () => "", VoiceButton: piece("start"), DictateButton: piece("dictate"), VoiceChat: piece("chat") },
    };
    let runs = 0;
    const api = async (path: string, init?: { method?: string; body?: any }) => {
      if (path === "/info") return { ...info, voice };
      if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
      if (path !== "/runs") return { chats: [], keep: true };
      if (++runs > 1) throw refused("limit", "The requests of the day are used up.");
      return { chat: { id: "c1", title: "Plan" }, messages: [{ role: "user", content: init!.body.question }, { role: "assistant", content: "", runId: "run-1" }] };
    };
    const { panel } = await load({ voice }, ai, { api });
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    try {
      const { createRoot } = await import("react-dom/client");
      const box = doc.body.appendChild(doc.createElement("div"));
      const root = createRoot(box as unknown as Element);
      await act(async () => root.render(panel.render(pageCtx)));
      await act(async () => drawn.mode.onChange({ mode: "steps", depth: "standard" }));
      await act(async () => drawn.start.onStart());
      expect(drawn.chat.ready()).toBe(true);
      const say = async (question: string) => {
        let taken: unknown;
        await act(async () => void (taken = await drawn.chat.onAsk(question)));
        return taken;
      };
      expect(await say("Plan the move")).toBe(true);
      await act(async () => drawn.offer.onStart({ depth: "standard", web: false, proposals: false, effort: "default", dontAskAgain: true }));
      await act(async () => drawn.card.onWorking(true));

      // The run is at work: no other question is taken, and it says so before anything is said.
      let ready: unknown;
      await act(async () => void (ready = drawn.chat.ready()));
      expect(ready).toBe(false);
      expect(box.textContent).toContain("A run is already at work in this conversation");
      expect(await say("And on Friday?")).toBe(false);
      await act(async () => drawn.card.onWorking(false));
      expect(drawn.chat.ready()).toBe(true);
      // Refused by the server, with the consent remembered.
      expect(await say("Who helps?")).toBe(false);
      expect(box.textContent).toContain("The requests of the day are used up.");
      expect(await say("Who helps?")).toBe(false);
      await act(async () => drawn.chat.onEnd());
      expect(drawn.dictate.value).toBe("And on Friday?\nWho helps?");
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
    const now = { ...info, voice, quick: { changes: true }, ...over };
    /** What the server says of a question whose answer broke off; null: it can't be reached. */
    let state: unknown = null;
    let broken = false;
    const told: { path: string; body?: any }[] = [];
    const { panel } = await load({}, ai, {
      api: async (path: string, init?: { method?: string; body?: unknown }) => {
        told.push({ path, body: init?.body });
        if (!path.startsWith("/asks/")) return path === "/info" ? now : chatApi(path, init);
        if (!state) throw Object.assign(new Error("You're offline."), { status: 0, code: "offline" });
        return state;
      },
      fetch: async (path: string, init: { body: unknown }) => {
        sent.push({ path, body: init.body });
        const res = replyUntil(until, ...answer);
        if (!broken) return res;
        const reader = res.body.getReader();
        return { body: { getReader: () => ({ read: async () => ((r) => (r.done ? Promise.reject(new TypeError("network error")) : r))(await reader.read()) }) } };
      },
    });
    const doc = new FakeDocument();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { createRoot } = await import("react-dom/client");
    const box = doc.body.appendChild(doc.createElement("div"));
    const root = createRoot(box as unknown as Element);
    await act(async () => root.render(panel.render(ctx)));
    const field = () => box.querySelector("textarea")!;
    return {
      drawn,
      box,
      doc,
      sent,
      field,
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

  it("asks quickly unless the person chose another way, and the voice chat says that it asks by voice", async () => {
    try {
      const p = await drawnPanel();
      expect(p.drawn.mode).toMatchObject({ mode: "quick", quick: true, runs: true });
      p.answers("Two tasks are left.");
      await p.type("What is left?");
      await p.send();
      expect(p.sent[0]!.body).toMatchObject({ question: "What is left?", way: "quick", tz: expect.any(String) });
      expect(p.sent[0]!.body).not.toHaveProperty("spoken");
      await act(async () => p.drawn.start.onStart());
      await act(async () => void (await p.drawn.chat.onAsk("Add milk")));
      expect(p.sent[1]!.body).toMatchObject({ question: "Add milk", way: "quick", spoken: true });
      await act(async () => p.drawn.chat.onEnd());

      await act(async () => p.drawn.mode.onChange({ mode: "direct", depth: "standard" }));
      expect(p.drawn.mode.mode).toBe("direct");
      await p.type("And on Friday?");
      await p.send();
      expect(p.sent[2]!.body).not.toHaveProperty("way");
      await p.leave();

      // About everything, the page that is open is named. Where runs are off, or the server is older, the switch follows.
      const all = await drawnPanel({}, databaseCtx);
      all.runs({ offered: false, blocked: null });
      await all.type("Add a task");
      expect(all.drawn.mode).toMatchObject({ mode: "quick", quick: true, runs: false });
      await all.send();
      expect(all.sent[0]).toMatchObject({ path: "/ask", body: { way: "quick", openPageId: "db1" } });
      await all.leave();
      const older = await drawnPanel({ quick: undefined });
      expect(older.drawn.mode).toMatchObject({ mode: "direct", quick: false });
      await older.type("What is left?");
      await older.send();
      expect(older.sent[0]!.body).not.toHaveProperty("way");
      await older.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows what a quick answer changed, and the button for work in steps when it needs them", async () => {
    try {
      const p = await drawnPanel();
      const changes = [{ proposal: { id: "p1", status: "applied" } }];
      p.answers("Milk is on the list.", `\u0005${JSON.stringify({ type: "changes", answer: "a1", changes })}\n`);
      await p.type("Add milk");
      await p.send();
      expect(p.drawn.changes).toEqual({ answer: "a1", changes });
      expect(p.box.textContent).toContain("Milk is on the list.");
      expect(p.box.textContent).not.toContain("\u0005");
      expect(p.drawn.steps.kind).toBe("after");
      expect(p.box.querySelector("[data-assistant-note]")).toBeNull();

      // Some of the changes were left out: the server's note stands under the cards, as text.
      p.answers("Milk and bread are on the list.", `\u0005${JSON.stringify({ type: "changes", answer: "a2", changes, note: "1 more change was left out: <b>it</b> couldn't be used." })}\n`);
      await p.type("Add milk and bread");
      await p.send();
      expect(p.drawn.changes).toEqual({ answer: "a2", changes });
      expect(p.box.querySelector("[data-assistant-note]")!.textContent).toBe("1 more change was left out: <b>it</b> couldn't be used.");
      expect(p.box.querySelector("[role='alert']")).toBeNull();

      p.answers("That takes longer.", '\u0005{"type":"steps"}\n');
      await p.type("Compare all plans of this year");
      await p.send();
      expect(p.drawn.steps.kind).toBe("needed");
      await act(async () => p.drawn.steps.onClick());
      expect(p.drawn.offer.question).toBe("Compare all plans of this year");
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
      await act(async () => {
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
      expect(guest.drawn.mode.mode).toBe("quick");
      await guest.leave();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("moves what to ask about down to the field on a phone, beside how to answer", async () => {
    const stub = (name: string) => () => React.createElement("div", { "data-stub": name });
    const ai = {
      useAiInfo: () => ({ data: {} }),
      runAvailability: () => ({ offered: true, blocked: null }),
      looksComplex: () => false,
      watchRuns: () => () => {},
      RunMode: stub("mode"),
    };
    const withRuns = await load({}, ai);
    const desktop = draw(withRuns.panel, pageCtx);
    expect(desktop).toMatch(/^<div class="ai-panel-wrap"><div class="ai-scope">/);
    expect(desktop).not.toContain("ai-mode-row");

    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: query === "(max-width: 640px)", addEventListener: () => {}, removeEventListener: () => {} }) });
    try {
      for (const { panel } of [withRuns, loaded]) {
        const html = draw(panel, pageCtx);
        expect(html).not.toMatch(/^<div class="ai-panel-wrap"><div class="ai-scope">/);
        expect(html).toMatch(/<div class="ai-chat-mode"><div class="ai-mode-row"><div class="ai-scope">/);
        // Once, not once above and once below.
        expect(html.match(/data-assistant-scope="all"/g)).toHaveLength(1);
      }
      expect(draw(withRuns.panel, pageCtx)).toMatch(/data-assistant-scope="all"[\s\S]*data-stub="mode"[\s\S]*<form class="ai-chat-form">/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

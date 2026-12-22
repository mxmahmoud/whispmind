import * as React from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The shared UI components read the page's branding tag when they load; the assistant adds its styles to the page.
vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { Markdown } from "../src/components/Markdown";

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
    expect(html).toMatch(/<select[^>]*aria-label="Effort"/);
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
    watched({ working: true, unseen: false });
    expect(panel.badge()).toBe(true);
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
    await new Promise((r) => setTimeout(r, 0));
    draw(panel, pageCtx);
    drawn.select.onChange({ target: { value: "thorough" } });
    delete drawn.offer;
    suggestion();
    draw(panel, pageCtx);
    expect(drawn.offer).toBeTruthy();
    expect(sent).toHaveLength(2);
  });

  it("does not let a question be sent before the service is set up, and says that conversations are not saved", async () => {
    const { panel } = await load({ configured: false });
    const html = draw(panel, pageCtx);
    expect(html).toContain("Not set up yet");
    expect(html).toMatch(/disabled=""[^>]*class="ai-chip"|class="ai-chip"[^>]*disabled=""/);
    const unsaved = await load({ chats: { keep: false, max: 500, maxMessages: 200, days: 0 } });
    expect(draw(unsaved.panel, pageCtx)).toContain("data-assistant-history");
  });
});

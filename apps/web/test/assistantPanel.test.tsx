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

/** Loads the plugin against what the app offers it; returns the panel it registered. */
async function load(over: Record<string, unknown> = {}, ai?: unknown) {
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

  it("offers work in steps where the app says it may be started, and shows a dot while a run works or is unseen", async () => {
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
    watched({ working: false, unseen: true });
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

  it("does not let a question be sent before the service is set up, and says that conversations are not saved", async () => {
    const { panel } = await load({ configured: false });
    const html = draw(panel, pageCtx);
    expect(html).toContain("Not set up yet");
    expect(html).toMatch(/disabled=""[^>]*class="ai-chip"|class="ai-chip"[^>]*disabled=""/);
    const unsaved = await load({ chats: { keep: false, max: 500, maxMessages: 200, days: 0 } });
    expect(draw(unsaved.panel, pageCtx)).toContain("data-assistant-history");
  });
});

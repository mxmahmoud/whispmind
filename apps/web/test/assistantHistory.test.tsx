import * as React from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, press, type FakeNode } from "./fakeDom";

// The history of the assistant's chat, drawn over a conversation: kept in the state of the panel, so it is drawn for real
// here, into a page that is just enough for React (the rest of the panel is in assistantPanel.test.tsx).
const CLIENT = pathToFileURL(fileURLToPath(new URL("../../server/plugins/assistant/client.js", import.meta.url))).href;

const info = {
  available: true,
  configured: true,
  provider: "Example",
  model: "model-1",
  host: "api.example.test",
  local: false,
  limit: 0,
  used: 0,
  efforts: ["default"],
  chats: { keep: true, max: 500, maxMessages: 200, days: 0 },
  workspace: null,
};
type Chat = { id: string; title: string; scope: string; pageId: string | null; pageTitle: string; count: number; updatedAt: number; run?: string };
const chatOf = (id: string, pageId: string, title: string): Chat => ({ id, title, scope: "page", pageId, pageTitle: "Notes", count: 2, updatedAt: 1 });

let doc: FakeDocument;
let leave = async () => {};
beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc, history: { pushState: () => {} } }));
  vi.stubGlobal("PopStateEvent", class extends Event {});
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await leave();
  vi.unstubAllGlobals();
});

/** Does something a person does, then waits for what it asked the server for to be drawn. */
async function act(fn: () => void) {
  await React.act(async () => fn());
  await React.act(async () => void (await new Promise((r) => setTimeout(r, 0))));
}

/** The chat open on page p1, with the conversations `chats` on the server; questions are answered once `answer` is called. */
async function open(chats: Chat[]) {
  const { createRoot } = await import("react-dom/client");
  const { activate } = (await import(/* @vite-ignore */ CLIENT)) as { activate: (w: unknown) => Promise<void> };
  let panel: any;
  let watched = (_: { working: boolean; unseen: boolean }) => {};
  let answer = () => {};
  let draw = () => {};
  await activate({
    id: "assistant",
    React,
    locale: "en",
    api: async (path: string, init?: { method?: string }) => {
      if (path === "/info") return info;
      if (init?.method === "POST") return { chat: { id: "new", title: "" } };
      const chat = chats.find((c) => path === `/chats/${c.id}`);
      return chat ? { chat, messages: [{ role: "user", content: chat.title }, { role: "assistant", content: `Answer to ${chat.title}` }] } : { chats, keep: true };
    },
    fetch: () =>
      new Promise((resolve) => {
        answer = () => resolve({ body: new Blob(["Late answer"]).stream() });
      }),
    registerPagePanel: (p: unknown) => ((panel = p), { refresh: () => draw() }),
    registerSelectionMenu: () => {},
    ui: {
      Markdown: ({ text }: { text: string }) => text,
      ai: {
        useAiInfo: () => ({ data: {} }),
        runAvailability: () => ({ offered: false, blocked: null }),
        looksComplex: () => false,
        watchRuns: (listener: typeof watched) => ((watched = listener), () => {}),
        StepsButton: () => null,
      },
    },
  });
  const box = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(box as unknown as Element);
  const show = (pageId: string) => {
    draw = () => root.render(panel.render({ pageId, title: () => "Notes", text: () => "Some text", canEdit: true, insert: () => {}, close: () => {} }));
    return act(draw);
  };
  leave = () => {
    draw = () => {};
    return act(() => root.unmount());
  };
  await show("p1");
  const find = (what: string) => (what.startsWith("[") ? box.querySelectorAll(what)[0] : box.all().find((n: FakeNode) => n.nodeName === "BUTTON" && n.textContent === what));
  return {
    show,
    text: () => box.textContent,
    has: (what: string) => !!find(what),
    click: (what: string) => act(() => press(find(what))),
    /** Presses the conversation `id` of the history. */
    choose: (id: string) => act(() => press(box.querySelectorAll("[data-chat]").find((n) => n.dataset.chat === id)?.all()[0])),
    row: (id: string) => box.querySelectorAll("[data-chat]").find((n) => n.dataset.chat === id)?.textContent,
    focused: () => doc.activeElement.nodeName + (doc.activeElement === doc.body ? "" : ` ${doc.activeElement.textContent}`),
    badge: () => panel.badge(),
    run: (now: { working: boolean; unseen: boolean }) => act(() => watched(now)),
    answer: () => act(() => answer()),
  };
}

describe("the history of the assistant's chat", () => {
  it("makes way for the conversation of a new answer that is opened from the line above it", async () => {
    const chats = [chatOf("a", "p1", "Budget"), chatOf("b", "p1", "Holidays")];
    const chat = await open(chats);
    await chat.click("[data-assistant-history]");
    await chat.choose("a");
    expect(chat.text()).toContain("Answer to Budget");

    // A run of another conversation of the same page is over; the history is looked at meanwhile.
    chats[1]!.run = "unseen";
    await chat.run({ working: false, unseen: true });
    await chat.click("[data-assistant-history]");
    expect(chat.focused()).toBe("BUTTON Back");
    expect(chat.text()).toContain("There is a new answer in another conversation: Holidays");
    await chat.click("Open");
    expect(chat.text()).toContain("Answer to Holidays");
    expect(chat.has("[data-assistant-news]")).toBe(false);
    expect(chat.has("[data-chat]")).toBe(false);
    expect(chat.focused()).toMatch(/^TEXTAREA/);
  });

  it("leaves an answer that comes under it as new until the conversation is shown again", async () => {
    const chats: Chat[] = [];
    const chat = await open(chats);
    await chat.click("Summarise this page");
    chats.push(chatOf("new", "p1", "Summarise this page"));
    await chat.click("[data-assistant-history]");
    expect(chat.row("new")).not.toContain("New answer");
    await chat.answer();
    expect(chat.badge()).toBe(true);
    // The history says where it is, and no line calls its own conversation another one.
    expect(chat.row("new")).toContain("New answer");
    expect(chat.has("[data-assistant-news]")).toBe(false);

    await chat.click("Back");
    expect(chat.text()).toContain("Late answer");
    expect(chat.badge()).toBe(false);
  });

  it("does not count an answer as seen on the way to a conversation about another page", async () => {
    const chats = [chatOf("b", "p2", "Holidays")];
    const chat = await open(chats);
    await chat.click("Summarise this page");
    await chat.click("[data-assistant-history]");
    await chat.answer();
    await chat.choose("b");
    expect(chat.badge()).toBe(true);
    await chat.show("p2");
    expect(chat.text()).toContain("Answer to Holidays");
    expect(chat.text()).toContain("There is a new answer in another conversation: Summarise this page");

    await chat.click("Open");
    await chat.show("p1");
    expect(chat.text()).toContain("Late answer");
    expect(chat.badge()).toBe(false);
  });

  it("closes when the page changes, and stays closed on the way back", async () => {
    const chat = await open([]);
    await chat.click("[data-assistant-history]");
    expect(chat.has("Back")).toBe(true);
    for (const page of ["p2", "p1"]) {
      await chat.show(page);
      expect(chat.has("Back")).toBe(false);
      expect(chat.focused()).toMatch(/^TEXTAREA/);
    }
  });
});

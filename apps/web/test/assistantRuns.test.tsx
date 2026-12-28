import * as React from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consentWords } from "@whispmind/shared";
import { FakeDocument, press, type FakeNode } from "./fakeDom";
import { settled } from "./settled";

// What is left of work in steps in the assistant's chat, drawn for real into a page that is just enough for React: the
// chat starts no run any more, and still shows those of earlier conversations. And what took the place of the card that
// asked before a run: the assistant's own question in its message, and where the focus goes once it is answered. The
// app's own pieces are stubs here (see runCard*.test and runOffer.test).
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
  efforts: ["default", "fast"],
  chats: { keep: true, max: 500, maxMessages: 200, days: 0 },
  workspace: null,
  quick: { changes: true },
  loop: { v: 2, web: true, search: true, searchHost: "search.example.org" },
  prefs: { web: "ask" },
};
const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: [], of: "q1" };
const HEAD = `\u0002${JSON.stringify({ way: "quick", v: 2, chat: { id: "c1", title: "Plan" }, sources: [], help: [] })}\n`;
const TIMING = `\u0005${JSON.stringify({ type: "timing", ms: 900, turns: 1 })}\n`;

let doc: FakeDocument;
let leave = async () => {};
beforeEach(() => {
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await leave();
  vi.unstubAllGlobals();
});

async function act(fn: () => unknown) {
  await React.act(async () => void fn());
  await settled();
}
const propsOf = (node: FakeNode) => (node as unknown as Record<string, any>)[Object.keys(node).find((k) => k.startsWith("__reactProps$"))!];

/** A piece of work in steps that the chat must not draw, or ask, any more. */
const gone = (name: string) => () => {
  throw new Error(`the chat no longer uses ${name}`);
};

/**
 * The chat open beside a page. `kept`: the conversation the server has for it, with the state of its run, if any;
 * `working`: what the app says of the person's runs before the chat is drawn.
 */
async function open(kept: { run?: "working" | "unseen"; messages: unknown[] } | null = null, working = false) {
  const { createRoot } = await import("react-dom/client");
  const { activate } = (await import(/* @vite-ignore */ CLIENT)) as { activate: (w: unknown) => Promise<void> };
  let panel: any;
  let watched = (_: { working: boolean; unseen: boolean }) => {};
  let card: any = null;
  const asked: string[] = [];
  const sent: { path: string; body: any }[] = [];
  let answer = [HEAD, "Done.", TIMING];
  await activate({
    id: "assistant",
    React,
    locale: "en",
    api: async (path: string, init?: { method?: string; body?: any }) => {
      asked.push(`${init?.method ?? "GET"} ${path}`);
      if (path === "/info") return info;
      if (path === "/chats" && !init?.method) return { chats: kept ? [{ id: "c1", scope: "page", pageId: "p1", title: "Plan", count: kept.messages.length, updatedAt: 1, createdAt: 1, ...(kept.run ? { run: kept.run } : {}) }] : [], keep: true };
      if (path === "/chats/c1" && !init?.method) return { chat: { id: "c1", title: "Plan", effort: "default", busy: false }, messages: kept?.messages ?? [] };
      return init?.method === "POST" ? { chat: { id: "c1", title: "" } } : {};
    },
    fetch: async (path: string, init: { body: unknown }) => {
      sent.push({ path, body: init.body });
      return {
        body: new ReadableStream({
          start(c) {
            for (const part of answer) c.enqueue(new TextEncoder().encode(part));
            c.close();
          },
        }),
      };
    },
    registerPagePanel: (p: unknown) => ((panel = p), { refresh: () => {} }),
    registerSelectionMenu: () => {},
    ui: {
      Markdown: ({ text }: { text: string }) => text,
      confirm: async () => true,
      ai: {
        useAiInfo: gone("useAiInfo"),
        runAvailability: gone("runAvailability"),
        looksComplex: gone("looksComplex"),
        needsConsent: gone("needsConsent"),
        consentMemory: { has: gone("consentMemory"), remember: gone("consentMemory"), forget: gone("consentMemory") },
        RunMode: gone("RunMode"),
        RunOffer: gone("RunOffer"),
        StepsButton: gone("StepsButton"),
        watchRuns: (listener: typeof watched) => ((watched = listener), () => {}),
        RunCard: (props: any) => ((card = props), `Card of ${props.runId}`),
        ChangeCards: () => null,
        consentWords,
      },
    },
  });
  if (working) watched({ working: true, unseen: false });
  const box = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(box as unknown as Element);
  leave = () => act(() => root.unmount());
  const ctx = { pageId: "p1", title: () => "Notes", text: () => "Some text", canEdit: true, insert: () => {}, close: () => {} };
  await act(() => root.render(panel.render(ctx)));
  const area = () => box.all().find((n) => n.nodeName === "TEXTAREA")!;
  const button = (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent === label);
  return {
    panel,
    asked,
    sent,
    area,
    card: () => card,
    text: () => box.textContent,
    find: (selector: string) => box.querySelector(selector),
    answers: (...parts: string[]) => void (answer = [HEAD, ...parts]),
    type: (text: string, height: number) =>
      act(() => {
        Object.assign(area(), { scrollHeight: height, value: text });
        propsOf(area()).onChange({ target: area() });
      }),
    enter: () => act(() => propsOf(area()).onKeyDown({ key: "Enter", nativeEvent: {}, preventDefault: () => {} })),
    /** Presses a button of a message, which has the focus by then, as the chat is told. */
    press: (label: string) =>
      act(() => {
        const node = button(label)!;
        node.focus();
        propsOf(box.querySelectorAll("[data-assistant-chat]")[0]!).onFocus({ target: node });
        press(node);
      }),
    message: () => box.all().find((n) => n.textContent.startsWith("Card of"))!,
    focused: () => doc.activeElement,
  };
}

describe("work in steps and what took its place, in the assistant's chat", () => {
  const ran = [
    { id: "q1", role: "user", content: "Plan the year" },
    { id: "a1", role: "assistant", content: "", runId: "r1" },
  ];

  it("opens the conversation of a run that is still at work, and shows its card as wide as the conversation", async () => {
    const chat = await open({ run: "working", messages: ran }, true);
    expect(chat.panel.badge()).toBe("working");
    expect(chat.asked).toContain("GET /chats/c1");
    expect(chat.text()).toContain("Card of r1");
    expect(chat.message().getAttribute("class")?.split(" ")).toEqual(["ai-msg-bot", "ai-msg-run"]);
    // The card follows its run by itself, and has nothing to start one anew with.
    expect(Object.keys(chat.card()).sort()).toEqual(["actions", "runId"]);
  });

  it("starts no run: a question in a conversation that holds one is asked like any other", async () => {
    const chat = await open({ run: "working", messages: ran }, true);
    // Nothing chooses a kind of answer; the stubs would say so if the chat drew or asked one.
    expect(chat.text()).not.toMatch(/How to answer|Work in steps/);
    await chat.type("Plan the month", 38);
    await chat.enter();
    expect(chat.sent).toEqual([{ path: "/chat", body: expect.objectContaining({ chatId: "c1", question: "Plan the month", way: "quick", v: 2 }) }]);
    expect(chat.asked.some((call) => call.includes("/runs"))).toBe(false);
    expect(chat.text()).toContain("Card of r1");
    expect(chat.text()).toContain("Done.");
  });

  it("empties the text box and gives it one line again once the question is in the conversation", async () => {
    const chat = await open();
    await chat.type("Plan the year\nwith all\nits holidays", 94);
    expect(chat.area().style.height).toBe("94px");
    await chat.enter();
    expect(chat.sent).toHaveLength(1);
    expect(chat.area().value).toBe("");
    expect(chat.area().style.height).toBe("auto");
  });

  it("keeps the focus in the chat once the assistant's question is answered on its card", async () => {
    const paused = [
      { id: "q2", role: "user", content: "When does the pool open?" },
      { id: "a2", role: "assistant", content: "", way: "quick", v: 2, consent },
    ];
    for (const [label, grant] of [["Yes", "chat"], ["No", "no"]] as const) {
      // Found again by its run, which an earlier version had started in the same conversation.
      const chat = await open({ run: "unseen", messages: [...ran, ...paused] }, true);
      expect(chat.find("[data-assistant-consent]")).not.toBeNull();
      chat.answers("At nine.", TIMING);
      await chat.press(label);
      expect(chat.sent).toEqual([{ path: "/consent", body: expect.objectContaining({ of: "q1", grant }) }]);
      expect(chat.find("[data-assistant-consent]")).toBeNull();
      expect(chat.text()).toContain("At nine.");
      // The button is gone with its card: the chat itself has the focus, so that Escape still closes the panel.
      expect(chat.focused().hasAttribute("data-assistant-chat")).toBe(true);
      await leave();
      leave = async () => {};
    }
  });

  it("takes a typed yes for the answer to the assistant's question, and leaves the text box empty", async () => {
    const chat = await open({ run: "unseen", messages: [...ran, { id: "q2", role: "user", content: "When does the pool open?" }, { id: "a2", role: "assistant", content: "", way: "quick", v: 2, consent }] }, true);
    chat.answers("At nine.", TIMING);
    await chat.type("ja, bitte", 38);
    await chat.enter();
    expect(chat.sent).toEqual([{ path: "/consent", body: expect.objectContaining({ of: "q1", grant: "chat" }) }]);
    expect(chat.area().value).toBe("");
    expect(chat.text()).not.toContain("ja, bitte");
  });
});

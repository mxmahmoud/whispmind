import * as React from "react";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, press, type FakeNode } from "./fakeDom";

// Work in steps in the assistant's chat, drawn for real into a page that is just enough for React: what stays on screen,
// what is refused at once, and where the focus and the view go. The app's own pieces are stubs here (see runCard*.test and
// runOffer.test).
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
};
const OFF = "An administrator turned AI runs off.";
const BUSY = "A run is already at work in this conversation: wait for it to end, or stop it.";

let doc: FakeDocument;
let leave = async () => {};
/** What the page tells when the size of something watched changes. */
let resized: (() => void)[] = [];
beforeEach(() => {
  doc = new FakeDocument();
  resized = [];
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private told: () => void) {}
      observe = () => void resized.push(this.told);
      disconnect = () => void (resized = resized.filter((r) => r !== this.told));
    },
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await leave();
  vi.unstubAllGlobals();
});

async function act(fn: () => unknown) {
  await React.act(async () => void fn());
  await React.act(async () => void (await new Promise((r) => setTimeout(r, 0))));
}
const propsOf = (node: FakeNode) => (node as unknown as Record<string, any>)[Object.keys(node).find((k) => k.startsWith("__reactProps$"))!];

/** The chat open beside a page, set to work in steps. `runs.on`: what an administrator has set. */
async function open() {
  const { createRoot } = await import("react-dom/client");
  const { activate } = (await import(/* @vite-ignore */ CLIENT)) as { activate: (w: unknown) => Promise<void> };
  const runs = { on: true, started: [] as { question: string; depth: string }[], asked: 0 };
  let panel: any;
  let offered: object | null = {};
  let working = (_: boolean) => {};
  let mode: any;
  const agreed = new Set<string>();
  const refusal = () => Object.assign(new Error(OFF), { code: "ai_runs_off" });
  /** The consent, as far as the chat knows it: it keeps what is chosen on it, and shows a refusal. */
  function RunOffer({ initial, onStart, onCancel }: any) {
    const [changes, setChanges] = React.useState(false);
    const [refused, setRefused] = React.useState("");
    const start = (dontAskAgain: boolean) => onStart({ depth: initial.depth, web: false, proposals: changes, effort: "default", dontAskAgain }).catch((e: Error) => setRefused(e.message));
    return (
      <div data-ai-offer="" tabIndex={-1}>
        {`${initial.depth} ${changes ? "with changes" : "without changes"} ${refused}`}
        <button onClick={() => setChanges(true)}>Suggest changes</button>
        <button onClick={() => start(false)}>Start</button>
        <button onClick={() => start(true)}>Start, and don't ask again</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    );
  }
  await activate({
    id: "assistant",
    React,
    locale: "en",
    api: async (path: string, init?: { method?: string; body?: any }) => {
      if (path === "/info") return info;
      if (path === "/runs") {
        if (!runs.on) throw refusal();
        runs.started.push(init!.body);
        const id = runs.started.length;
        return { chat: { id: "c1", title: "Plan" }, runId: `r${id}`, messages: [{ id: `q${id}`, role: "user", content: init!.body.question }, { id: `a${id}`, role: "assistant", content: "", runId: `r${id}` }] };
      }
      return init?.method === "POST" ? { chat: { id: "c1", title: "" } } : { chats: [], keep: true };
    },
    fetch: async () => {
      throw new Error("no direct answer in this test");
    },
    registerPagePanel: (p: unknown) => ((panel = p), { refresh: () => {} }),
    registerSelectionMenu: () => {},
    ui: {
      Markdown: ({ text }: { text: string }) => text,
      ai: {
        useAiInfo: () => ({ data: offered, refetch: () => (runs.asked++, (offered = runs.on ? {} : null)) }),
        runAvailability: (now: object | null) => ({ offered: !!now, blocked: null }),
        looksComplex: () => false,
        watchRuns: () => () => {},
        consentMemory: { has: (id: string) => agreed.has(id), remember: (id: string) => void agreed.add(id), forget: (id: string) => void agreed.delete(id) },
        needsConsent: (dontAsk: boolean) => !dontAsk,
        RunMode: (props: any) => ((mode = props), "How to answer"),
        RunOffer,
        RunCard: ({ runId, onWorking }: any) => ((working = onWorking), `Card of ${runId}`),
        StepsButton: () => null,
      },
    },
  });
  const box = doc.body.appendChild(doc.createElement("div"));
  const root = createRoot(box as unknown as Element);
  leave = () => act(() => root.unmount());
  const ctx = { pageId: "p1", title: () => "Notes", text: () => "Some text", canEdit: true, insert: () => {}, close: () => {} };
  await act(() => root.render(panel.render(ctx)));
  await act(() => mode.onChange({ mode: "steps", depth: "standard" }));
  const area = () => box.all().find((n) => n.nodeName === "TEXTAREA")!;
  const button = (label: string) => box.all().find((n) => n.nodeName === "BUTTON" && n.textContent === label);
  const list = box.all().find((n) => n.getAttribute("class") === "ai-chat-list")!;
  const scrolled = vi.fn();
  list.scrollTo = scrolled;
  return {
    runs,
    area,
    scrolled,
    text: () => box.textContent,
    type: (text: string, height: number) =>
      act(() => {
        Object.assign(area(), { scrollHeight: height, value: text });
        propsOf(area()).onChange({ target: area() });
      }),
    enter: () => act(() => propsOf(area()).onKeyDown({ key: "Enter", nativeEvent: {}, preventDefault: () => {} })),
    /** Presses a button of the card, which has the focus by then, as the chat is told. */
    press: (label: string) =>
      act(() => {
        const node = button(label)!;
        node.focus();
        propsOf(box.querySelectorAll("[data-assistant-chat]")[0]!).onFocus({ target: node });
        press(node);
      }),
    choose: (what: { mode: string; depth: string }) => act(() => mode.onChange(what)),
    working: (now: boolean) => act(() => working(now)),
    change: () => propsOf(box.all().find((n) => n.getAttribute("aria-live") === "off" && n.textContent.includes("Suggest changes"))!).onChange(),
    message: () => box.all().find((n) => n.textContent.startsWith("Card of"))!,
    focused: () => doc.activeElement,
  };
}

describe("work in steps in the assistant's chat", () => {
  it("empties the text box and gives it one line again once the question is in the conversation", async () => {
    const chat = await open();
    await chat.type("Plan the year\nwith all\nits holidays", 94);
    expect(chat.area().style.height).toBe("94px");
    await chat.enter();
    expect(chat.area().style.height).toBe("94px");
    await chat.press("Start");
    expect(chat.runs.started).toHaveLength(1);
    expect(chat.area().value).toBe("");
    expect(chat.area().style.height).toBe("auto");
    // A run's card is as wide as the conversation, whatever its answer.
    expect(chat.message().getAttribute("class")?.split(" ")).toContain("ai-msg-run");
  });

  it("keeps the focus in the chat after Cancel and Start", async () => {
    const chat = await open();
    for (const label of ["Cancel", "Start"]) {
      await chat.type("Plan the year", 38);
      await chat.enter();
      await chat.press(label);
      expect(chat.text()).not.toContain("Suggest changes");
      expect(chat.focused().hasAttribute("data-assistant-chat")).toBe(true);
    }
  });

  it("goes to the card on screen when the same question is sent again, with what was chosen on it", async () => {
    const chat = await open();
    await chat.type("Plan the year", 38);
    await chat.enter();
    await chat.press("Suggest changes");
    await chat.enter();
    expect(chat.text()).toContain("standard with changes");
    expect(chat.focused().hasAttribute("data-ai-offer")).toBe(true);
    // Another depth, or another question, is another card.
    await chat.choose({ mode: "steps", depth: "thorough" });
    await chat.enter();
    expect(chat.text()).toContain("thorough without changes");
    await chat.press("Suggest changes");
    await chat.type("Plan the month", 38);
    await chat.enter();
    expect(chat.text()).toContain("thorough without changes");
  });

  it("keeps the buttons of the card in view while it fills in, until the person chooses on it", async () => {
    const chat = await open();
    await chat.type("Plan the year", 38);
    await chat.enter();
    expect(resized).toHaveLength(1);
    chat.scrolled.mockClear();
    resized[0]!();
    expect(chat.scrolled).toHaveBeenCalledOnce();
    chat.change();
    resized[0]!();
    expect(chat.scrolled).toHaveBeenCalledOnce();
    await chat.press("Cancel");
    expect(resized).toHaveLength(0);
  });

  it("refuses a second run before the consent while one is at work, and keeps the question", async () => {
    const chat = await open();
    await chat.type("Plan the year", 38);
    await chat.enter();
    await chat.press("Start");
    await chat.working(true);
    await chat.type("Plan the month", 38);
    await chat.enter();
    expect(chat.text()).toContain(BUSY);
    expect(chat.text()).not.toContain("Suggest changes");
    expect(chat.area().value).toBe("Plan the month");
    // Over: nothing stands in the way any more, and nothing says so.
    await chat.working(false);
    expect(chat.text()).not.toContain(BUSY);
    await chat.enter();
    expect(chat.text()).toContain("Suggest changes");
  });

  it("says that runs were turned off meanwhile, on the card or, without one, above the text box", async () => {
    const chat = await open();
    await chat.type("Plan the year", 38);
    await chat.enter();
    chat.runs.on = false;
    await chat.press("Start");
    expect(chat.text()).toContain(OFF);
    expect(chat.area().value).toBe("Plan the year");

    // On again, and agreed for the conversation.
    chat.runs.on = true;
    await chat.press("Start, and don't ask again");
    expect(chat.runs.started).toHaveLength(1);
    chat.runs.on = false;
    await chat.type("Plan the month", 38);
    await chat.enter();
    expect(chat.text()).toContain(OFF);
    expect(chat.text()).toContain("Card of r1");
    expect(chat.area().value).toBe("Plan the month");
    expect(chat.runs.asked).toBe(1);
    // No longer offered.
    await chat.type("Plan the week", 38);
    expect(chat.text()).not.toContain("How to answer");
  });
});

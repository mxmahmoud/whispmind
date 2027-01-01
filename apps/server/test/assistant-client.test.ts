import { afterEach, describe, expect, it, vi } from "vitest";
import { consentWords, namesTheWeb } from "@whispmind/shared";
// @ts-expect-error plain JavaScript plugin
import { besideChat, chatAnswer, createEngine, CSS, effortValue, failureKind, focusLost, groupChats, mapMessages, newsElsewhere, TEXTS, THINK_MARK, waitOf, waitText, whenText } from "../plugins/assistant/client.js";
// @ts-expect-error plain JavaScript plugin
import { answerData, ASKED_WEB, BROKE_OFF } from "../plugins/assistant/chats.js";

// The browser side of the assistant's chat, apart from the screen: what the server sends is read, and the conversations
// are kept the way the server's routes (assistant-chats.test.ts) expect them.

const MARK = "\u0002";
const ERROR_MARK = "\u0000";
const enc = new TextEncoder();
const EVENT_MARK = "\u0005";
const head = (more: Record<string, unknown>) => `${MARK}${JSON.stringify(more)}\n`;
/** What a quick answer sends after its text. */
const event = (more: Record<string, unknown>) => `${EVENT_MARK}${JSON.stringify(more)}\n`;

/** What the server takes for the id of a question. */
const ASK_ID = /^[A-Za-z0-9-]{8,64}$/;

/** What `whispmind.fetch` hands over: an answer that comes in the parts given. */
const answer = (...parts: string[]) => ({
  body: new ReadableStream({
    start(c) {
      for (const p of parts) c.enqueue(enc.encode(p));
      c.close();
    },
  }),
});
/** An error as the plugin client throws it. */
const refused = (status: number, code: string, message: string, details?: unknown) => Object.assign(new Error(message), { status, code, details });

const KEPT_INFO = { chats: { keep: true, max: 500, maxMessages: 200, days: 0 }, efforts: ["default", "fast", "thorough"], thinking: true };

interface Call {
  path: string;
  init?: any;
}

/** An engine over fakes: the routes it calls are recorded, and `routes` answers them. */
function engineWith(opts: { asking?: any; wait?: (ms: number) => Promise<void>; info?: any; api?: (path: string, init: any) => any; stream?: (path: string, init: any) => any; refresh?: () => any; describe?: (e: any) => string } = {}) {
  const calls: Call[] = [];
  const streams: Call[] = [];
  const ended: any[] = [];
  const engine = createEngine({
    api: async (path: string, init: any) => {
      calls.push({ path, init });
      if (!opts.api) throw new Error(`unexpected ${init?.method ?? "GET"} ${path}`);
      return opts.api(path, init);
    },
    stream: async (path: string, init: any) => {
      streams.push({ path, init });
      if (!opts.stream) throw new Error(`unexpected stream ${path}`);
      return opts.stream(path, init);
    },
    info: () => opts.info ?? KEPT_INFO,
    ...(opts.refresh ? { refresh: opts.refresh } : {}),
    ...(opts.describe ? { describe: opts.describe } : {}),
    ...(opts.asking ? { asking: opts.asking } : {}),
    texts: {
      empty: "No answer.",
      nothingDone: "Broken off. Nothing was changed.",
      changesStay: "Broken off. What was changed stays.",
      restarted: "Restarted. Nothing was changed.",
      restartedChanged: "Restarted. What was changed stays.",
      consentGone: "No longer asked.",
    },
    onEnd: (S: any) => ended.push(S),
    wait: opts.wait ?? (async () => {}),
  });
  return { engine, calls, streams, ended };
}

afterEach(() => vi.useRealTimers());

describe("the answer of the chat", () => {
  it("reads the conversation and the help cited from the head, as well as the pages", () => {
    const chat = { id: "c1", scope: "page", title: "Quand ?", count: 1 };
    const raw = `${head({ chat, sources: [], help: [{ id: "views", title: "Views" }] })}${THINK_MARK}Le 12 mars.`;
    expect(chatAnswer(raw, true)).toEqual({ text: "Le 12 mars.", error: null, thinking: false, sources: [], help: [{ id: "views", title: "Views" }], chat });
    // The head is not whole yet; a stateless question on a page has none.
    expect(chatAnswer(raw.slice(0, 12), true)).toBeNull();
    expect(chatAnswer("Le 12 mars.", false)).toEqual({ text: "Le 12 mars.", error: null, thinking: false });
    // A head that is not what is expected gives no sources, and nothing else.
    expect(chatAnswer(`${MARK}[1]\nAnswer`, true)).toEqual({ text: "Answer", error: null, thinking: false, sources: [] });
    expect(chatAnswer(`${head({ sources: [], help: [] })}Partial${ERROR_MARK}Stopped by the service`, true)).toMatchObject({ text: "Partial", error: "Stopped by the service" });
  });

  it("reads what a quick answer changed after its text, and what comes in pieces", () => {
    const quick = head({ way: "quick", sources: [], help: [] });
    const changes = [{ proposal: { id: "p1", status: "applied" } }];
    const events = event({ type: "changing" }) + event({ type: "changes", answer: "a1", changes });
    const raw = `${quick}${THINK_MARK}Milk is on the list.${events}`;
    const whole = { way: "quick", text: "Milk is on the list.", written: true, answer: "a1", changes, error: null };
    expect(chatAnswer(raw, true)).toMatchObject(whole);
    // While it comes: the text alone, then that it is whole, and never a piece of an event as text.
    // (The last character is only the end of the line.)
    for (let i = raw.length - events.length; i < raw.length - 1; i++) {
      const now = chatAnswer(raw.slice(0, i), true);
      expect(now.text).toBe("Milk is on the list.");
      expect(now.written ?? false).toBe(i > raw.length - events.length);
      expect(now.changes).toBeUndefined();
    }
    expect(chatAnswer(`${quick}It is undone.${event({ type: "undone", answer: "a1", changes, left: [] })}`, true)).toMatchObject({ answer: "a1", changes });
    expect(chatAnswer(`${quick}That takes longer.${event({ type: "steps" })}`, true)).toMatchObject({ steps: true });
    expect(chatAnswer(`${quick}Which one?${event({ type: "asks" })}`, true)).toMatchObject({ asks: true });
    // An error may come after the text, or after an event; an event this version doesn't know, or that is broken, is left out.
    expect(chatAnswer(`${raw}${ERROR_MARK}Down`, true)).toMatchObject({ ...whole, error: "Down" });
    const odd = chatAnswer(`${quick}Hello.${event({ type: "later" })}${event({ type: "changes", answer: 5, changes: "x" })}${EVENT_MARK}{oops}\n`, true);
    expect(odd).toMatchObject({ text: "Hello.", written: true });
    expect([odd.answer, odd.changes]).toEqual([undefined, undefined]);
  });

  it("reads the note that comes with the changes: that some were left out, or what an undo came to", () => {
    const quick = head({ way: "quick", sources: [], help: [] });
    const changes = [{ proposal: { id: "p1", status: "applied" } }];
    expect(chatAnswer(`${quick}Three bills are paid.${event({ type: "changes", answer: "a1", changes, note: "1 more change was left out." })}`, true)).toMatchObject({ answer: "a1", changes, note: "1 more change was left out." });
    expect(chatAnswer(`${quick}Oat milk instead.${event({ type: "changing" })}${event({ type: "undone", answer: "a1", changes, left: [], note: "Undone." })}`, true)).toMatchObject({ answer: "a1", note: "Undone.", error: null });
    // Without one, or with something that is no text, there is none.
    expect(chatAnswer(`${quick}Done.${event({ type: "changes", answer: "a1", changes })}`, true)).not.toHaveProperty("note");
    expect(chatAnswer(`${quick}Done.${event({ type: "changes", answer: "a1", changes, note: { html: "<b>" } })}`, true)).not.toHaveProperty("note");
  });

  it("shows a change that an undo left, because others added to it, as the change it is", () => {
    const changes = [{ proposal: { id: "p1", status: "applied", undo: "ready", stays: [{ id: "r1" }] } }];
    const raw = `${head({ way: "quick", sources: [], help: [] })}Others have added to it.${event({ type: "stays", answer: "a1", changes, left: ["Milk"] })}`;
    expect(chatAnswer(raw, true)).toMatchObject({ text: "Others have added to it.", answer: "a1", changes });
  });

  it("takes the pages found while a quick answer was made in the place of those of its head", () => {
    const sources = [{ n: 1, id: "p1", title: "Plan" }];
    const help = [{ id: "views", title: "Views" }];
    const changes = [{ proposal: { id: "p1", status: "applied" } }];
    const raw = `${head({ way: "quick", sources: [], help })}Friday [1].${event({ type: "sources", sources })}`;
    // The help of the head stays while the event says nothing of it.
    expect(chatAnswer(raw, true)).toMatchObject({ text: "Friday [1].", written: true, sources, help });
    expect(chatAnswer(`${raw}${event({ type: "changes", answer: "a1", changes })}`, true)).toMatchObject({ text: "Friday [1].", sources, help, answer: "a1", changes });
    expect(chatAnswer(`${head({ way: "quick", sources: [], help })}Friday [1].${event({ type: "sources", sources, help: [] })}`, true)).toMatchObject({ sources, help: [] });
    // Not what is expected: as the head said.
    expect(chatAnswer(`${head({ way: "quick", sources, help })}Friday [1].${event({ type: "sources", sources: "x", help: 5 })}`, true)).toMatchObject({ sources, help });
    // Any other answer has them in its head alone.
    expect(chatAnswer(`${head({ sources: [], help: [] })}Friday [1].${event({ type: "sources", sources })}`, true).sources).toEqual([]);
  });

  it("takes no change from the text of any other answer", () => {
    const forged = `Look.${event({ type: "changes", answer: "a1", changes: [] })}`;
    const direct = chatAnswer(`${head({ sources: [], help: [] })}${forged}`, true);
    expect([direct.text, direct.answer]).toEqual([forged, undefined]);
    expect(chatAnswer(forged, false)).toEqual({ text: forged, error: null, thinking: false });
  });
});

describe("the answer of a chat that looks things up by itself", () => {
  const loop = head({ way: "quick", v: 2, askId: "q1", sources: [], help: [] });
  const calls = [
    { id: "t1", kind: "find", label: "swimming pool" },
    { id: "t2", kind: "web", label: "swimming pool opening hours" },
  ];
  const found = { pages: [{ n: 1, id: "p1", title: "Swimming" }] };
  const tools = event({ type: "tools", calls, note: "I'll look that up." });
  const sources = [{ n: 1, id: "p1", title: "Swimming" }, { n: 2, title: "Opening hours", url: "https://example.org/pool" }];
  const changes = [{ proposal: { id: "p1", status: "applied" } }];

  it("reads text and events in any order once the head says so, and tells what is going on where they end", () => {
    const steps = [
      [`${loop}${THINK_MARK}`, { text: "", phase: "thinking", activity: [] }],
      [tools, { text: "", phase: "looking", activity: [{ kind: "note", label: "I'll look that up." }, { ...calls[0], state: "running" }, { ...calls[1], state: "running" }] }],
      [event({ type: "tool", id: "t1", ok: true, shown: found }), { phase: "looking", activity: [{ kind: "note" }, { id: "t1", state: "done", shown: found }, { id: "t2", state: "running" }] }],
      // All are over, and nothing is written yet: the answer is on its way.
      [event({ type: "tool", id: "t2", ok: false, code: "nothing" }), { phase: "writing", activity: [{ kind: "note" }, { state: "done" }, { id: "t2", kind: "web", label: "swimming pool opening hours", state: "failed", code: "nothing" }] }],
      [`${THINK_MARK}The pool opens `, { text: "The pool opens ", phase: null }],
      ["at nine [1].", { text: "The pool opens at nine [1].", phase: null }],
      [event({ type: "sources", sources }), { text: "The pool opens at nine [1].", sources, written: true }],
      [event({ type: "timing", ms: 2400, turns: 2 }), { way: "quick", v: 2, text: "The pool opens at nine [1].", error: null, phase: null, written: true, ms: 2400, sources, help: [] }],
    ] as const;
    let raw = "";
    for (const [part, shows] of steps) {
      raw += part;
      expect(chatAnswer(raw, true), part).toMatchObject(shows);
    }
    // A lookup is no sign that the text is whole: it goes on after it.
    expect(chatAnswer(steps.slice(0, 4).map(([part]) => part).join(""), true).written).toBeUndefined();
    // What stands before an event and what comes after it are one text. (The server writes the blank line between them.)
    expect(chatAnswer(`${loop}It is in your pages.\n\n${tools}${event({ type: "tool", id: "t1", ok: true })}The web says more.`, true)).toMatchObject({ text: "It is in your pages.\n\nThe web says more.", phase: "looking" });
  });

  it("shows nothing of an event whose line is cut in the middle, and never takes text back", () => {
    const raw = `${loop}Milk is on the list.\n\n${event({ type: "changing" })}${event({ type: "changes", answer: "a1", changes })}${tools}${event({ type: "tool", id: "t1", ok: true, shown: found })}${event({ type: "tool", id: "t2", ok: true })}The pool opens at nine.${event({ type: "sources", sources })}${event({ type: "timing", ms: 900, turns: 2 })}`;
    const whole = chatAnswer(raw, true);
    expect(whole).toMatchObject({ text: "Milk is on the list.\n\nThe pool opens at nine.", answer: "a1", changes, ms: 900, phase: null });
    let before = "";
    for (let i = loop.length; i <= raw.length; i++) {
      const now = chatAnswer(raw.slice(0, i), true);
      expect(now.text).not.toMatch(/[\u0005{}"]|type/);
      expect(whole.text.startsWith(now.text) && now.text.startsWith(before), `at ${i}`).toBe(true);
      before = now.text;
    }
    // The change list of a turn is being written until it has come; lookups may follow it.
    const at = (end: string) => chatAnswer(raw.slice(0, raw.indexOf(end) + end.length), true);
    expect(at(event({ type: "changing" }))).toMatchObject({ changing: true, written: true, phase: null });
    // Of a long list, how many are written by now: the newest number counts.
    expect(chatAnswer(loop + event({ type: "changing" }) + event({ type: "changing", count: 2 }) + event({ type: "changing", count: 7 }), true)).toMatchObject({ changing: true, many: 7 });
    expect(chatAnswer(loop + event({ type: "changing" }) + event({ type: "changing", count: "7" }), true)).not.toHaveProperty("many");
    expect(at(event({ type: "changes", answer: "a1", changes }))).toMatchObject({ answer: "a1", written: true });
    expect(at(event({ type: "changes", answer: "a1", changes })).changing).toBeUndefined();
    expect(at(tools)).toMatchObject({ answer: "a1", phase: "looking" });
  });

  it("takes back the words of changes that came to nothing, and goes on from the text that stands without them", () => {
    const changing = event({ type: "changing", unsure: true });
    expect(chatAnswer(`${loop}I tick off the apples.${changing}`, true)).toMatchObject({ text: "I tick off the apples.", changing: true, unsure: true });
    const back = chatAnswer(`${loop}Hello.\n\nI tick off the apples.${changing}${event({ type: "unsaid", text: "Hello." })}`, true);
    expect(back).toMatchObject({ text: "Hello.", unsure: true });
    expect(back.changing).toBeUndefined();
    expect(chatAnswer(`${loop}I tick off the apples.${changing}${event({ type: "unsaid", text: "" })}They wait for your press.${event({ type: "timing", ms: 0, turns: 1 })}`, true)).toMatchObject({ text: "They wait for your press.", whole: true, phase: null });
  });

  it("takes the text of the end in place of what was written, and passes over what it does not know", () => {
    expect(chatAnswer(`${loop}The pool opens at nine [7]. See http://bad.example.${event({ type: "final", text: "The pool opens at nine." })}`, true)).toMatchObject({ text: "The pool opens at nine.", written: true, phase: null });
    const odd = chatAnswer(`${loop}Hello.${event({ type: "later" })}${EVENT_MARK}{oops}\n${EVENT_MARK}null\n${event({ type: "tool", id: "nobody", ok: true })}${event({ type: "tools", calls: [{ id: "x1", kind: "shell", label: "rm" }, { kind: "find", label: "no id" }, null] })} Again.`, true);
    expect(odd).toMatchObject({ text: "Hello. Again.", activity: [], phase: null });
    expect(odd.written).toBeUndefined();
    // Of what a lookup shows, only addresses on the web are kept as addresses.
    const shown = { pages: [{ n: 3, url: "javascript:alert(1)", title: "A" }, { n: 4, url: "https://example.org/a", title: "B", error: "refused" }], results: [{ url: "data:text/html,x", title: "C" }, { url: "http://example.org/b", title: "D" }], rows: 12 };
    expect(chatAnswer(`${loop}${event({ type: "tools", calls: [calls[1]] })}${event({ type: "tool", id: "t2", ok: true, shown })}`, true).activity).toEqual([
      { ...calls[1], state: "done", shown: { pages: [{ n: 3, title: "A" }, { n: 4, url: "https://example.org/a", title: "B", error: "refused" }], results: [{ url: "http://example.org/b", title: "D" }], rows: 12 } },
    ]);
  });

  it("reads the question an answer stops with, an error at any place, and the answer that goes on", () => {
    const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: [], of: "q1" };
    const paused = chatAnswer(`${loop}${event({ type: "consent", consent })}`, true);
    expect(paused).toMatchObject({ text: "", consent, phase: null, error: null });
    expect(paused.written).toBeUndefined();
    // Nothing else can be asked this way.
    for (const other of [{ ...consent, kind: "files" }, { ...consent, of: "" }, "yes", null]) expect(chatAnswer(`${loop}${event({ type: "consent", consent: other })}`, true).consent).toBeUndefined();
    expect(chatAnswer(`${loop}Half${tools}${ERROR_MARK}The service stopped.`, true)).toMatchObject({ text: "Half", error: "The service stopped.", phase: null, activity: [{ kind: "note" }, { state: "running" }, { state: "running" }] });
    // Declined after it had begun: the text goes, what was looked into stays.
    expect(chatAnswer(`${loop}Half${tools}${ERROR_MARK}\u0003Declined.`, true)).toMatchObject({ text: "", error: "Declined.", activity: [{ kind: "note" }, { id: "t1" }, { id: "t2" }] });
    expect(chatAnswer(`${head({ way: "quick", v: 2, resumed: { of: "q1" }, sources: [], help: [] })}Now `, true)).toMatchObject({ resumed: "q1", text: "Now ", phase: null });
    expect(chatAnswer(`${loop}Now `, true)).not.toHaveProperty("resumed");
  });

  it("reads a round that only says something in passing, and a page of a search that has no address, live and as they are kept", () => {
    // The model wrote a form that the app doesn't read: it is asked again, and only its sentence is told.
    const note = { kind: "note", label: "I'll look that up." };
    const passing = `${loop}${event({ type: "tools", calls: [], note: note.label })}`;
    expect(chatAnswer(passing, true)).toMatchObject({ text: "", activity: [note], phase: "writing" });
    expect(chatAnswer(`${passing}At nine.${event({ type: "timing", ms: 900, turns: 2 })}`, true)).toMatchObject({ text: "At nine.", activity: [note], phase: null });
    // Without a sentence there is nothing to show.
    expect(chatAnswer(`${loop}${event({ type: "tools", calls: [] })}`, true).activity).toEqual([]);
    // A result that leads into the local network is named, and is nothing to open.
    const shown = { pages: [{ title: "Router", error: "private_address" }, { n: 1, title: "Long address" }] };
    const row = { id: "t2", kind: "web", label: calls[1]!.label };
    const live = chatAnswer(`${passing}${event({ type: "tools", calls: [calls[1]] })}${event({ type: "tool", id: "t2", ok: true, shown })}`, true).activity;
    expect(live).toEqual([note, { ...row, state: "done", shown }]);
    // The server keeps the same, and the chat reads it back so.
    const kept = answerData({ content: "At nine.", way: "quick", v: 2, activity: [note, { ...row, ok: true, shown }] });
    expect(mapMessages([kept])[0].activity).toEqual(live);
  });

  it("reads an answer the old way unless its head says otherwise, whatever was asked for", () => {
    const old = chatAnswer(`${head({ way: "quick", sources: [], help: [] })}Friday.${tools}More.`, true);
    expect(old).toMatchObject({ way: "quick", text: "Friday.", written: true });
    expect([old.v, old.activity, old.phase]).toEqual([undefined, undefined, undefined]);
    // Nor from the text of an answer that is not a quick one.
    expect(chatAnswer(`${head({ v: 2, sources: [], help: [] })}Friday.${tools}`, true).text).toBe(`Friday.${tools}`);
  });
});

describe("what the chat shows", () => {
  it("offers only the efforts the server lists", () => {
    expect(effortValue(["default", "fast"], "fast")).toBe("fast");
    expect(effortValue(["default", "fast"], "max")).toBe("default");
    expect(effortValue(undefined, "fast")).toBe("default");
    expect(effortValue(["default", "fast"], "bogus")).toBe("default");
  });

  it("tells what went wrong from the code of the server", () => {
    const kinds = Object.fromEntries(
      ["chat_busy", "chat_full", "chat_storage_full", "too_many_chats", "not_enabled", "not_found", "wrong_scope", "not_configured", "daily_limit", "provider_down"].map((code) => [code, failureKind({ code })]),
    );
    expect(kinds).toEqual({
      chat_busy: "busy",
      chat_full: "full",
      chat_storage_full: "storage",
      too_many_chats: "tooMany",
      not_enabled: "off",
      not_found: "gone",
      wrong_scope: "gone",
      not_configured: "setup",
      daily_limit: "error",
      provider_down: "error",
    });
    expect(failureKind(null)).toBe("error");
  });

  it("keeps what a message holds, and nothing the browser does not know", () => {
    expect(
      mapMessages([
        { id: "m1", role: "user", content: "Q", at: 1 },
        { id: "m2", role: "assistant", content: "A [1]", at: 2, sources: [{ n: 1, id: "p", title: "T" }, { n: 2, title: "Old", gone: true }], help: [{ id: "x", title: "X" }], stopped: true },
        { id: "m3", role: "assistant", content: 5, error: "Down" },
        { role: "system", content: "no" },
        null,
      ]),
    ).toEqual([
      { id: "m1", role: "user", content: "Q" },
      { id: "m2", role: "assistant", content: "A [1]", sources: [{ n: 1, id: "p", title: "T" }, { n: 2, title: "Old", gone: true }], help: [{ id: "x", title: "X" }], stopped: true },
      { id: "m3", role: "assistant", content: "", error: "Down" },
    ]);
    expect(mapMessages(undefined)).toEqual([]);
    // A quick answer: its changes are asked for by its id.
    expect(mapMessages([{ role: "assistant", content: "Done.", way: "quick", answer: "a1", steps: true, asks: false }])).toEqual([{ role: "assistant", content: "Done.", way: "quick", answer: "a1", steps: true }]);
    // What an answer without changes says waits further up, as it came and as it is kept: by ids alone.
    const speaksOf = [{ answer: "a1", change: "c1" }];
    const said = { type: "speaksOf", changes: [...speaksOf, { answer: 5, change: "c2" }, null] };
    expect(chatAnswer(`${head({ way: "quick", v: 2, sources: [], help: [] })}Milk waits.${event(said)}`, true)).toMatchObject({ text: "Milk waits.", speaksOf });
    const kept = answerData({ content: "Milk waits.", way: "quick", speaksOf: [...said.changes, { answer: "<a>", change: "c3" }] });
    expect([kept.speaksOf, mapMessages([kept])[0].speaksOf]).toEqual([speaksOf, speaksOf]);
    // And the note that stands under them.
    expect(mapMessages([{ role: "assistant", content: "Done.", way: "quick", answer: "a1", note: "1 more change was left out." }, { role: "assistant", content: "Done.", way: "quick", note: 5 }])).toEqual([
      { role: "assistant", content: "Done.", way: "quick", answer: "a1", note: "1 more change was left out." },
      { role: "assistant", content: "Done.", way: "quick" },
    ]);
    // One that looked things up: its rows as they ended, how long they took, and the question it waits with.
    const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: ["example.org"], of: "q1" };
    const results = { results: [{ url: "https://example.org/pool", title: "Pool" }] };
    const activity = [
      { kind: "note", label: "I'll look that up." },
      { id: "t1", kind: "web", label: "pool", ok: true, shown: results },
      { id: "t2", kind: "page", label: "example.org", ok: false, code: "refused" },
      // Its result never came: the answer was stopped.
      { id: "t3", kind: "find", label: "pool" },
      { id: "t4", kind: "shell", label: "x", ok: true },
    ];
    expect(
      mapMessages([
        { role: "assistant", content: "", way: "quick", v: 2, ms: 1200, web: true, consent, activity },
        { role: "assistant", content: "Old.", way: "quick", v: 3, ms: -1, web: "yes", consent: { kind: "web" }, activity: "none" },
      ]),
    ).toEqual([
      {
        role: "assistant",
        content: "",
        way: "quick",
        v: 2,
        ms: 1200,
        web: true,
        consent,
        activity: [
          { kind: "note", label: "I'll look that up." },
          { id: "t1", kind: "web", label: "pool", state: "done", shown: results },
          { id: "t2", kind: "page", label: "example.org", state: "failed", code: "refused" },
          { id: "t3", kind: "find", label: "pool", state: "stopped" },
        ],
      },
      { role: "assistant", content: "Old.", way: "quick" },
    ]);
    // Another question followed the one it had asked: the server keeps that it asked, and the message says that nothing was
    // looked up, also where it shows what it had changed by then. While it still waits, it only asks.
    expect(mapMessages([{ role: "assistant", content: "", way: "quick", v: 2, answer: "a1", asked: "web" }, { role: "assistant", content: "", way: "quick", v: 2, asked: "mail" }, { role: "assistant", content: "", way: "quick", v: 2, consent, asked: "web" }])).toEqual([
      { role: "assistant", content: "", way: "quick", v: 2, answer: "a1", unasked: true },
      { role: "assistant", content: "", way: "quick", v: 2 },
      { role: "assistant", content: "", way: "quick", v: 2, consent },
    ]);
    // One that was asked by voice says so after a reload too: its text names no source.
    expect(mapMessages([{ role: "assistant", content: "At nine.", way: "quick", v: 2, spoken: true }, { role: "assistant", content: "At nine.", way: "quick", v: 2, spoken: "yes" }])).toEqual([
      { role: "assistant", content: "At nine.", way: "quick", v: 2, spoken: true },
      { role: "assistant", content: "At nine.", way: "quick", v: 2 },
    ]);
  });

  it("groups the history: what the chat is about now first, the most recent first, empty ones left out", () => {
    const chats = [
      { id: "a", scope: "page", pageId: "p1", count: 2, updatedAt: 10, createdAt: 1 },
      { id: "b", scope: "all", pageId: null, count: 4, updatedAt: 50, createdAt: 2 },
      { id: "c", scope: "page", pageId: "p2", count: 2, updatedAt: 30, createdAt: 3 },
      { id: "d", scope: "page", pageId: "p1", count: 6, updatedAt: 40, createdAt: 4 },
      { id: "e", scope: "page", pageId: "p1", count: 0, updatedAt: 60, createdAt: 5 },
    ];
    const ids = (g: { here: any[]; others: any[] }) => [g.here.map((c) => c.id), g.others.map((c) => c.id)];
    expect(ids(groupChats(chats, { scope: "page", pageId: "p1" }))).toEqual([["d", "a"], ["b", "c"]]);
    expect(ids(groupChats(chats, { scope: "all", pageId: null }))).toEqual([["b"], ["d", "c", "a"]]);
    // A conversation that is open stays in the list, however empty.
    expect(ids(groupChats(chats, { scope: "page", pageId: "p1", current: "e" }))).toEqual([["e", "d", "a"], ["b", "c"]]);
    expect(groupChats(undefined, { scope: "all", pageId: null })).toEqual({ here: [], others: [] });
  });

  it("goes from a deleted conversation to the one beside it, and says when the focus fell out of the chat", () => {
    const groups = { here: [{ id: "a" }, { id: "b" }], others: [{ id: "c" }] };
    // The one after it, across the two groups; the last one gives the one before; alone, none.
    expect(["a", "b", "c", "x"].map((id) => besideChat(groups, id))).toEqual(["b", "c", "b", null]);
    expect(besideChat({ here: [{ id: "a" }], others: [] }, "a")).toBeNull();

    const body = {};
    const other = {};
    const gone = { isConnected: false };
    const off = { isConnected: true, disabled: true };
    const there = { isConnected: true, disabled: false };
    expect(focusLost(gone, body, body)).toBe(true);
    expect(focusLost(gone, null, body)).toBe(true);
    // A button turned off still counts as focused for a moment.
    expect(focusLost(off, off, body)).toBe(true);
    // Something else took it, the control is still there, or the chat did not have the focus.
    expect(focusLost(gone, other, body)).toBe(false);
    expect(focusLost(there, body, body)).toBe(false);
    expect(focusLost(null, body, body)).toBe(false);
  });

  it("says how long to wait when the server does, in words", () => {
    expect(waitOf(refused(429, "too_fast", "Wait", { kind: "too_fast", retryAfter: 20 }))).toBe(20);
    expect([refused(429, "daily_limit", "No more"), { details: { retryAfter: 0 } }, { details: { retryAfter: "soon" } }, null].map(waitOf)).toEqual([0, 0, 0, 0]);
    expect(waitText(20, "en")).toBe("20 seconds");
    expect(waitText(1, "en")).toBe("1 second");
    expect(waitText(20, "de")).toBe("20 Sekunden");
    expect(waitText(150, "en")).toBe("3 minutes");
    expect(waitText(86_400, "en")).toBe("24 hours");
  });

  it("points at a new answer in another conversation than the one on screen", () => {
    const S = { chatId: "c1", scope: "page", pageId: "p1", messages: [{ role: "user", content: "Q" }], fresh: false };
    const here = { session: S, id: "c1", scope: "page", pageId: "p1" };
    const there = { session: {}, id: null, scope: "all", pageId: null };
    const older = { session: {}, id: "c3", scope: "page", pageId: "p3" };
    expect(newsElsewhere([older, there, here], null, S)).toBe(there);
    expect(newsElsewhere([here], null, S)).toBeNull();
    // Nothing to ask about on this screen: any of them.
    expect(newsElsewhere([here], null, null)).toBe(here);

    // The run of another conversation; not the one on screen, nor the one an empty chat is about to show.
    const run = { id: "r1", scope: "page", pageId: "p2" };
    expect(newsElsewhere([], run, S)).toBe(run);
    expect(newsElsewhere([], { ...run, id: "c1" }, S)).toBeNull();
    const empty = { chatId: null, scope: "page", pageId: "p2", messages: [], fresh: false };
    expect(newsElsewhere([], run, empty)).toBeNull();
    expect(newsElsewhere([], run, { ...empty, pageId: "p1" })).toBe(run);
    expect(newsElsewhere([], run, { ...empty, fresh: true })).toBe(run);
    expect(newsElsewhere([], null, S)).toBeNull();
  });

  it("writes a time short", () => {
    const now = new Date(2026, 5, 15, 12, 0).getTime();
    expect(whenText(new Date(2026, 5, 15, 9, 5).getTime(), now, "en")).toMatch(/9:05/);
    expect(whenText(new Date(2026, 2, 3, 9, 5).getTime(), now, "en")).toBe("Mar 3");
    expect(whenText(new Date(2025, 2, 3, 9, 5).getTime(), now, "en")).toBe("Mar 3, 2025");
    expect(whenText(0, now, "not a locale")).toBe("");
  });
});

describe("a conversation kept on the server", () => {
  const page = { title: "Notes", text: "Launch on March 12." };

  it("is made at the first question, which is sent with the page and the effort", async () => {
    const { engine, calls, streams, ended } = engineWith({
      api: (path) => (path === "/chats" ? { chat: { id: "c1", title: "" } } : null),
      stream: () => answer(head({ chat: { id: "c1", title: "When?", count: 1 }, sources: [], help: [{ id: "views", title: "Views" }] }), `${THINK_MARK}On `, "March 12."),
    });
    const S = engine.session("page:p1", "page", "p1");
    await engine.setEffort(S, "thorough");
    const result = await engine.send(S, "  When?  ", page);
    expect(result).toEqual({ ok: true });
    expect(calls[0]).toEqual({ path: "/chats", init: { method: "POST", body: { scope: "page", effort: "thorough", effortChosen: true, pageId: "p1", pageTitle: "Notes" } } });
    expect(streams).toEqual([
      { path: "/chat", init: { method: "POST", body: { chatId: "c1", question: "When?", askId: expect.stringMatching(ASK_ID), effort: "thorough", effortChosen: true, title: "Notes", text: "Launch on March 12." }, signal: expect.anything() } },
    ]);
    expect(S).toMatchObject({ chatId: "c1", title: "When?", running: false, notice: null });
    expect(S.messages).toEqual([
      { role: "user", content: "When?" },
      { role: "assistant", askId: streams[0]!.init.body.askId, content: "On March 12.", help: [{ id: "views", title: "Views" }], pending: false, thinking: 0, phase: null, error: null },
    ]);
    expect(ended).toHaveLength(1);
    // The next question goes to the same conversation, without making one.
    await engine.send(S, "And then?", page);
    expect(calls.filter((c) => c.path === "/chats")).toHaveLength(1);
    expect(streams[1]!.init.body.chatId).toBe("c1");
    // Another question has another id.
    expect(streams[1]!.init.body.askId).toMatch(ASK_ID);
    expect(streams[1]!.init.body.askId).not.toBe(streams[0]!.init.body.askId);
  });

  it("asks about everything on the other route, without the page", async () => {
    const { engine, streams } = engineWith({
      api: () => ({ chat: { id: "c2", title: "" } }),
      stream: () => answer(head({ chat: { id: "c2", title: "Tasks?", count: 1 }, sources: [{ n: 1, id: "p9", title: "Plan" }], help: [] }), "Two tasks [1]."),
    });
    const S = engine.session("all", "all", null);
    await engine.send(S, "Tasks?", page);
    expect(streams[0]).toMatchObject({ path: "/ask", init: { body: { chatId: "c2", question: "Tasks?", effort: "default" } } });
    expect(streams[0]!.init.body).not.toHaveProperty("text");
    expect(S.messages[1]).toMatchObject({ content: "Two tasks [1].", sources: [{ n: 1, id: "p9", title: "Plan" }] });
  });

  it("shows an answer that failed in the middle, as the answer", async () => {
    const { engine } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => answer(head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] }), `Partly${ERROR_MARK}The service stopped.`),
    });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "Q", page);
    expect(S.messages[1]).toMatchObject({ content: "Partly", error: "The service stopped.", pending: false });
    // An answer with nothing in it says so.
    const empty = engineWith({ api: () => ({ chat: { id: "c1", title: "" } }), stream: () => answer(head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] })) });
    const E = empty.engine.session("page:p1", "page", "p1");
    await empty.engine.send(E, "Q", page);
    expect(E.messages[1]).toMatchObject({ content: "", error: "No answer." });
  });

  it("sends no question that is stopped while its conversation is still being made, and leaves no empty one", async () => {
    let made = (_: unknown) => {};
    const { engine, calls, streams } = engineWith({
      api: (path) => (path === "/chats" ? new Promise((resolve) => (made = resolve)) : null),
      stream: () => answer(head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] }), "A"),
    });
    const S = engine.session("page:p1", "page", "p1");
    const sent = engine.send(S, "Move all appointments to Friday", page);
    engine.stop(S);
    made({ chat: { id: "c1", title: "" } });
    expect(await sent).toEqual({ ok: false, restore: true });
    expect([streams, S.running, S.messages, S.chatId]).toEqual([[], false, [], null]);
    expect(calls.map((c) => [c.path, c.init.method])).toEqual([["/chats", "POST"], ["/chats/c1", "DELETE"]]);
    // The next one is a question like any other.
    const next = engine.send(S, "Q", page);
    made({ chat: { id: "c1", title: "" } });
    expect(await next).toEqual({ ok: true });
  });

  it("keeps a stopped answer shown as stopped, and asks again once the server has kept it", async () => {
    let attempts = 0;
    const { engine, streams } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: (_path, init) => {
        attempts++;
        if (attempts === 1) {
          // Writes a little, then waits for the person to stop it.
          return {
            body: new ReadableStream({
              start(c) {
                c.enqueue(enc.encode(`${head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] })}Half an`));
                init.signal.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
              },
            }),
          };
        }
        // The server is still keeping the stopped answer: it answers 409 twice.
        if (attempts <= 3) throw refused(409, "chat_busy", "Still writing.");
        return answer(head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] }), "Fine.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    const first = engine.send(S, "Q", page);
    for (let i = 0; i < 20 && !S.messages[1]?.content; i++) await new Promise((r) => setTimeout(r, 5));
    expect(S.messages[1]).toMatchObject({ content: "Half an", pending: true });
    engine.stop(S);
    expect(await first).toEqual({ ok: true });
    expect(S.messages[1]).toMatchObject({ content: "Half an", stopped: true, pending: false, error: null });
    expect(S.running).toBe(false);
    expect(S.settleUntil).toBeGreaterThan(Date.now());
    const second = await engine.send(S, "Again", page);
    expect(second).toEqual({ ok: true });
    expect(attempts).toBe(4);
    expect(streams).toHaveLength(4);
    expect(S.messages.at(-1)).toMatchObject({ content: "Fine." });
  });

  it("does not wait for a busy conversation it did not stop", async () => {
    const { engine, streams } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => {
        throw refused(409, "chat_busy", "An answer is still being written.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    const result = await engine.send(S, "Q", page);
    expect(result).toEqual({ ok: false, restore: true });
    expect(streams).toHaveLength(1);
    expect(S.notice).toEqual({ kind: "busy", text: "An answer is still being written." });
    expect(S.messages).toEqual([]);
  });

  it("puts a question back that the server refused for want of room, and never asks one in a full conversation", async () => {
    const { engine, streams } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => {
        throw refused(409, "chat_full", "Full.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.send(S, "Q", page)).toEqual({ ok: false, restore: true });
    expect(S.full).toBe(true);
    expect(S.notice).toMatchObject({ kind: "full" });
    expect(engine.isFull(S)).toBe(true);
    // Nothing is sent from a conversation known to be full.
    expect(await engine.send(S, "Q again", page)).toEqual({ ok: false });
    expect(streams).toHaveLength(1);
    // One with 199 messages cannot take a question and its answer either.
    const near = engine.session("page:p2", "page", "p2");
    near.chatId = "c9";
    near.messages = Array.from({ length: 199 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "x" }));
    expect(engine.isFull(near)).toBe(true);
    near.messages.pop();
    expect(engine.isFull(near)).toBe(false);
  });

  it("shows the error the server kept as the answer, and deletes a conversation nothing was kept in", async () => {
    // A service that refuses after the question was kept: the server holds the question and the error.
    const kept = engineWith({
      api: (path) =>
        path === "/chats"
          ? { chat: { id: "c1", title: "" } }
          : {
              chat: { id: "c1", title: "Q" },
              messages: [
                { id: "m1", role: "user", content: "Q" },
                { id: "m2", role: "assistant", content: "", error: "The service is down." },
              ],
            },
      stream: () => {
        throw refused(502, "provider_down", "The service is down.");
      },
    });
    const A = kept.engine.session("page:p1", "page", "p1");
    expect(await kept.engine.send(A, "Q", page)).toEqual({ ok: true });
    expect(A.messages).toEqual([
      { id: "m1", role: "user", content: "Q" },
      { id: "m2", role: "assistant", content: "", error: "The service is down." },
    ]);
    expect(A.title).toBe("Q");
    // The same refusal before anything was kept (the limit of the day): the conversation made for it is deleted again.
    const none = engineWith({
      api: (path, init) => (path === "/chats" && init?.method === "POST" ? { chat: { id: "c2", title: "" } } : path === "/chats/c2" && !init?.method ? { chat: { id: "c2", title: "" }, messages: [] } : { ok: true }),
      stream: () => {
        throw refused(429, "daily_limit", "No requests left today.");
      },
    });
    const B = none.engine.session("page:p1", "page", "p1");
    expect(await none.engine.send(B, "Q", page)).toEqual({ ok: false, restore: true });
    expect(B.notice).toEqual({ kind: "error", text: "No requests left today." });
    expect(B).toMatchObject({ chatId: null, title: "", messages: [] });
    expect(none.calls.at(-1)).toEqual({ path: "/chats/c2", init: { method: "DELETE" } });
  });

  it("starts again when the conversation is gone", async () => {
    const { engine } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => {
        throw refused(404, "not_found", "This conversation doesn't exist.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    S.chatId = "c1";
    S.title = "Old";
    S.messages = [{ role: "user", content: "Q" }, { role: "assistant", content: "A" }];
    expect(await engine.send(S, "Q2", page)).toEqual({ ok: false, restore: true });
    expect(S).toMatchObject({ chatId: null, title: "", messages: [], notice: { kind: "gone" } });
  });

  it("is not made when the server refuses it", async () => {
    const { engine, streams } = engineWith({
      api: () => {
        throw refused(409, "too_many_chats", "You have 500 conversations.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.send(S, "Q", page)).toEqual({ ok: false, restore: true });
    expect(S.notice).toMatchObject({ kind: "tooMany", text: "You have 500 conversations." });
    expect(streams).toHaveLength(0);
    expect(S.running).toBe(false);
  });
});

describe("a quick question", () => {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const changes = [{ proposal: { id: "p1", status: "applied" } }];
  const made = (...parts: string[]) => answer(head({ way: "quick", chat: { id: "c1", title: "Milk" }, sources: [], help: [] }), ...parts);

  it("says so with the time zone, how it was asked and the page that is open, and keeps what came with the answer", async () => {
    const { engine, streams } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => made("Milk is on ", "the list.", event({ type: "changes", answer: "a1", changes })),
    });
    const S = engine.session("all", "all", null);
    await engine.send(S, "Add milk", { way: "quick", spoken: true, openPageId: "p7" });
    expect(streams[0]).toMatchObject({ path: "/ask", init: { body: { chatId: "c1", question: "Add milk", way: "quick", tz, spoken: true, openPageId: "p7" } } });
    // The server keeps the conversation: it knows the last answer itself.
    expect(streams[0]!.init.body).not.toHaveProperty("lastAnswer");
    expect(S.messages.at(-1)).toMatchObject({ content: "Milk is on the list.", way: "quick", answer: "a1", changes, pending: false, error: null });
    // Asked by voice, it has no numbers to find its sources by: the message says how it was asked.
    expect(S.messages.at(-1).spoken).toBe(true);
    // The language is known where something is said, and sent with it from then on.
    expect(streams[0]!.init.body).not.toHaveProperty("spokenIn");
    const T = engine.session("all", "all", null);
    T.spokenIn = "ar";
    await engine.send(T, "Add bread", { way: "quick", spoken: true });
    await engine.send(T, "Add eggs", { way: "quick", spoken: false });
    expect(streams.splice(1).map(({ init }) => init.body.spokenIn)).toEqual(["ar", undefined]);

    // About a page, that is the page that is open; typed, and answered directly, nothing of it is sent.
    const P = engine.session("page:p1", "page", "p1");
    await engine.send(P, "Add milk", { way: "quick", spoken: false, openPageId: "p1", title: "List", text: "" });
    expect(Object.keys(streams[1]!.init.body).sort()).toEqual(["askId", "chatId", "effort", "question", "text", "title", "tz", "way"]);
    await engine.send(P, "What is left?", { title: "List", text: "" });
    expect(Object.keys(streams[2]!.init.body).sort()).toEqual(["askId", "chatId", "effort", "question", "text", "title"]);
  });

  it("keeps the pages found while it was made, which its text cites", async () => {
    const sources = [{ n: 1, id: "p1", title: "Plan" }, { n: 2, id: "p2", title: "Move" }];
    const { engine } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => made("On Friday [2].", event({ type: "sources", sources }), event({ type: "changes", answer: "a1", changes })),
    });
    const S = engine.session("all", "all", null);
    await engine.send(S, "When is the move?", { way: "quick" });
    expect(S.messages.at(-1)).toMatchObject({ content: "On Friday [2].", sources, answer: "a1", changes, pending: false, error: null });
  });

  it("names the last answer that changed something where conversations aren't kept, and is no failure without words", async () => {
    const { engine, streams } = engineWith({
      info: { ...KEPT_INFO, chats: { ...KEPT_INFO.chats, keep: false } },
      stream: () => made(event({ type: "changes", answer: "a1", changes })),
    });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "Add milk", { way: "quick", title: "List", text: "" });
    expect(streams[0]!.init.body).toMatchObject({ pageId: "p1", way: "quick", messages: [{ role: "user", content: "Add milk" }] });
    expect(streams[0]!.init.body).not.toHaveProperty("lastAnswer");
    expect(S.messages.at(-1)).toMatchObject({ content: "", answer: "a1", error: null });
    await engine.send(S, "Undo that", { way: "quick", title: "List", text: "" });
    expect(streams[1]!.init.body.lastAnswer).toBe("a1");
  });

  it("says there whether that answer is the newest one: 'add it anyway' is about no other", async () => {
    const answers = [event({ type: "changes", answer: "a1", changes }), `${ERROR_MARK}The service is down.`, "Nothing is on tomorrow. Shall I list Friday too?", "Fine."];
    const { engine, streams } = engineWith({ info: { ...KEPT_INFO, chats: { ...KEPT_INFO.chats, keep: false } }, stream: () => made(answers.shift()!) });
    const S = engine.session("page:p1", "page", "p1");
    // One that failed and changed nothing leaves the one before it as the newest.
    for (const question of ["Add milk", "Add it anyway", "What is on tomorrow?", "Yes, please"]) await engine.send(S, question, { way: "quick", title: "List", text: "" });
    expect(streams.map(({ init }) => [init.body.lastAnswer, init.body.newestAnswer])).toEqual([[undefined, undefined], ["a1", "a1"], ["a1", "a1"], ["a1", undefined]]);
  });
});

describe("a question whose answer looks things up by itself", () => {
  const page = { title: "Notes", text: "Launch on March 12." };
  const quick = { ...page, way: "quick" };
  const LOOP_INFO = { ...KEPT_INFO, loop: { v: 2, web: true, search: true, searchHost: "search.example.org" }, prefs: { web: "ask" } };
  const loop = head({ way: "quick", v: 2, chat: { id: "c1", title: "Pool" }, sources: [], help: [] });
  const tools = event({ type: "tools", calls: [{ id: "t1", kind: "find", label: "swimming pool" }] });
  const shown = { pages: [{ n: 1, id: "p1", title: "Swimming" }] };
  const found = event({ type: "tool", id: "t1", ok: true, shown });
  const sources = [{ n: 1, id: "p1", title: "Swimming" }];
  const timing = event({ type: "timing", ms: 1800, turns: 2 });
  const consent = { kind: "web", host: "search.example.org", queries: ["swimming pool opening hours"], pages: [], of: "q1" };
  const asks = event({ type: "consent", consent });
  const changes = [{ proposal: { id: "p1", status: "applied", undo: "ready" } }];
  const made = { chat: { id: "c1", title: "" } };
  const gone = refused(404, "not_found", "Not found.");
  /** An answer whose parts come when the test says so, until it ends it one way or another. */
  const stepwise = () => {
    let c!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (c = controller) });
    return { body, say: (...parts: string[]) => parts.forEach((part) => c.enqueue(enc.encode(part))), end: () => c.close(), stop: () => c.error(new DOMException("aborted", "AbortError")) };
  };
  /** An engine whose requests are answered in turn, each by the parts given, an error to throw, or an answer made by hand. */
  function asked(answers: unknown[], over: { info?: any; api?: (path: string, init: any) => any } = {}) {
    let n = 0;
    const made = engineWith({
      info: over.info ?? LOOP_INFO,
      api: over.api ?? (() => ({ chat: { id: "c1", title: "" } })),
      stream: () => {
        const next = answers[n++];
        if (next instanceof Error) throw next;
        return Array.isArray(next) ? answer(...next) : next;
      },
    });
    return made;
  }

  it("asks for it where the server gives it, and keeps what is looked into, what goes on and the time as they come", async () => {
    const live = stepwise();
    const { engine, streams } = asked([live]);
    const S = engine.session("all", "all", null);
    const sent = engine.send(S, "When does the pool open?", { way: "quick" });
    await vi.waitFor(() => expect(streams).toHaveLength(1));
    expect(streams[0]!.init.body).toMatchObject({ way: "quick", v: 2, question: "When does the pool open?" });
    expect(streams[0]!.init.body).not.toHaveProperty("webOk");
    // The wait is told by the browser's own clock, from the moment the question was sent.
    expect(S.messages[1]).toMatchObject({ pending: true, phase: "thinking" });
    expect(Date.now() - S.messages[1].thinking).toBeLessThan(5000);
    live.say(loop, tools);
    await vi.waitFor(() => expect(S.messages[1]).toMatchObject({ v: 2, phase: "looking", activity: [{ id: "t1", state: "running" }] }));
    live.say(found);
    await vi.waitFor(() => expect(S.messages[1]).toMatchObject({ phase: "writing", activity: [{ id: "t1", state: "done", shown }] }));
    live.say("At nine [1].");
    await vi.waitFor(() => expect(S.messages[1]).toMatchObject({ content: "At nine [1].", phase: null, pending: true }));
    live.say(event({ type: "sources", sources }), timing);
    live.end();
    expect(await sent).toEqual({ ok: true });
    expect(S.messages[1]).toMatchObject({ way: "quick", v: 2, content: "At nine [1].", sources, ms: 1800, written: true, phase: null, pending: false, error: null });
    expect(S.messages[1].loose).toBeUndefined();
    expect(S.title).toBe("Pool");
  });

  it("takes a question the answer stops with for an answer, and goes on in the same message once the person has answered", async () => {
    const goesOn = head({ way: "quick", v: 2, resumed: { of: "q1" }, chat: { id: "c1", title: "Pool", web: { host: "search.example.org", at: 1 } }, sources: [], help: [] });
    const { engine, streams } = asked([[loop, asks], [goesOn, tools, found, "At nine.", timing], [loop, asks], [loop, "Not looked up.", timing]]);
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.send(S, "When does the pool open?", quick)).toEqual({ ok: true });
    // No words and no failure: it waits for the person.
    expect(S.messages[1]).toMatchObject({ content: "", consent, pending: false, phase: null, error: null });
    const first = S.messages[1].askId;
    expect(await engine.consent(S, "once", page)).toEqual({ ok: false });
    expect(await engine.consent(S, "chat", page)).toEqual({ ok: true });
    expect(streams).toHaveLength(2);
    expect(streams[1]).toMatchObject({ path: "/consent", init: { body: { v: 2, chatId: "c1", of: "q1", grant: "chat", askId: expect.stringMatching(ASK_ID), way: "quick", title: "Notes", text: "Launch on March 12." } } });
    expect(streams[1]!.init.body).not.toHaveProperty("question");
    expect(streams[1]!.init.body.askId).not.toBe(first);
    // No question was added, and none is kept: the answer stands where the question of the assistant stood.
    expect(S.messages.map((m: any) => [m.role, m.content])).toEqual([["user", "When does the pool open?"], ["assistant", "At nine."]]);
    expect(S.messages[1]).toMatchObject({ askId: streams[1]!.init.body.askId, activity: [{ id: "t1", state: "done" }], pending: false, error: null });
    expect(S.messages[1]).not.toHaveProperty("consent");
    expect(S.web).toEqual({ host: "search.example.org" });
    // Nothing waits any more.
    expect(await engine.consent(S, "chat", page)).toEqual({ ok: false });
    expect(streams).toHaveLength(2);

    // A no is sent the same way, and allows nothing.
    S.web = null;
    await engine.send(S, "And on Sunday?", quick);
    expect(await engine.consent(S, "no", page)).toEqual({ ok: true });
    expect(streams[3]).toMatchObject({ path: "/consent", init: { body: { grant: "no", of: "q1" } } });
    expect(S.messages.at(-1)).toMatchObject({ content: "Not looked up.", pending: false });
    expect(S.web).toBeNull();
  });

  it("answers the assistant's question also in a conversation that has no room for another question", async () => {
    const { engine, streams } = asked([[loop, "At nine.", timing]]);
    const S = engine.session("page:p1", "page", "p1");
    S.chatId = "c1";
    S.messages = [...Array.from({ length: 198 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "x" })), { role: "user", content: "When does the pool open?" }, { role: "assistant", content: "", way: "quick", v: 2, consent }];
    expect(engine.isFull(S)).toBe(true);
    expect(await engine.send(S, "yes", quick)).toEqual({ ok: false });
    expect(await engine.consent(S, "always", page)).toEqual({ ok: true });
    expect(streams).toHaveLength(1);
    expect(streams[0]!.init.body).toMatchObject({ grant: "always", of: "q1" });
    // "Always" is the person's choice, which the server keeps: it is not this conversation's yes, to be taken back here.
    expect(S.web).toBeNull();
    expect(S.messages).toHaveLength(200);
    expect(S.messages.at(-1)).toMatchObject({ content: "At nine." });
  });

  it("asks the question again with the answer to it where conversations aren't kept, and remembers a yes for the search service it was given for", async () => {
    const info = { ...LOOP_INFO, chats: { ...KEPT_INFO.chats, keep: false } };
    const { engine, streams, calls } = asked([[loop, "It is in your notes.", timing], [loop, asks], [loop, "At nine.", timing], [loop, "At ten.", timing], [loop, "Closed.", timing], [loop, "Yes.", timing]], { info });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "Where is the plan?", quick);
    await engine.send(S, "When does the pool open?", quick);
    expect(await engine.consent(S, "chat", page)).toEqual({ ok: true });
    expect(streams[2]).toMatchObject({ path: "/chat", init: { body: { pageId: "p1", way: "quick", v: 2, consentOf: "q1", grant: "chat", title: "Notes", text: "Launch on March 12." } } });
    // Its own turns, without the answer that only asked.
    expect(streams[2]!.init.body.messages).toEqual([
      { role: "user", content: "Where is the plan?" },
      { role: "assistant", content: "It is in your notes." },
      { role: "user", content: "When does the pool open?" },
    ]);
    expect(streams[2]!.init.body).not.toHaveProperty("webOk");
    expect(S.messages.map((m: any) => m.content)).toEqual(["Where is the plan?", "It is in your notes.", "When does the pool open?", "At nine."]);
    // The browser is the one to remember the yes: said with each question from now on.
    await engine.send(S, "And on Sunday?", quick);
    expect(streams[3]!.init.body.webOk).toEqual({ host: LOOP_INFO.loop.searchHost });
    // Not for another search service than the one it was given for, and not once it is taken back.
    info.loop = { ...info.loop, searchHost: "other.example.org" };
    await engine.send(S, "And on Monday?", quick);
    expect(streams[4]!.init.body).not.toHaveProperty("webOk");
    info.loop = LOOP_INFO.loop;
    await engine.forbidWeb(S);
    expect(S.web).toBeNull();
    await engine.send(S, "Really?", quick);
    expect(streams[5]!.init.body).not.toHaveProperty("webOk");
    expect(calls).toEqual([]);
  });

  it("takes back a yes for a conversation on the server, and learns of one from it", async () => {
    const { engine, calls } = asked([], { api: (path, init) => (init?.method === "PATCH" ? { chat: { id: "c7", title: "Pool" } } : { chat: { id: "c7", title: "Pool", effort: "default", busy: false, web: { host: "search.example.org", at: 5 } }, messages: [] }) });
    const S = await engine.open("all", "all", null, "c7");
    expect(S.web).toEqual({ host: "search.example.org" });
    await engine.forbidWeb(S);
    expect(calls.at(-1)).toEqual({ path: "/chats/c7", init: { method: "PATCH", body: { web: false } } });
    expect(S.web).toBeNull();
  });

  it("goes on in the message that waits when the server takes the words of a question for the answer to it", async () => {
    const goesOn = head({ way: "quick", v: 2, resumed: { of: "q1" }, chat: { id: "c1", title: "Pool" }, sources: [], help: [] });
    const { engine, streams } = asked([[loop, asks], [goesOn, "At ", "nine.", timing]]);
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "When does the pool open?", quick);
    expect(await engine.send(S, "yes please", quick)).toEqual({ ok: true });
    expect(streams[1]).toMatchObject({ path: "/chat", init: { body: { question: "yes please" } } });
    expect(S.messages.map((m: any) => [m.role, m.content])).toEqual([["user", "When does the pool open?"], ["assistant", "At nine."]]);
    expect(S.messages[1]).toMatchObject({ askId: streams[1]!.init.body.askId, pending: false, error: null });
    expect(S.messages[1]).not.toHaveProperty("consent");
  });

  it("no longer asks once another question follows, unless that one is refused", async () => {
    const { engine } = asked([[loop, asks], refused(409, "chat_busy", "Still writing."), [loop, "Fine.", timing]]);
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "When does the pool open?", quick);
    expect(await engine.send(S, "What is left to do?", quick)).toEqual({ ok: false, restore: true });
    expect(S.messages).toHaveLength(2);
    expect(S.messages[1]).toMatchObject({ consent });
    await engine.send(S, "What is left to do?", quick);
    expect(S.messages.map((m: any) => [m.content, !!m.consent])).toEqual([["When does the pool open?", false], ["", false], ["What is left to do?", false], ["Fine.", false]]);
    // It says so in place of the question.
    expect(S.messages.map((m: any) => !!m.unasked)).toEqual([false, true, false, false]);
  });

  it("reads the conversation again when the question is no longer asked, and offers to ask again unless it was answered", async () => {
    const question = { id: "m1", role: "user", content: "When does the pool open?" };
    let kept: unknown[] = [];
    const over = { api: (path: string, init: any) => (init?.method === "POST" ? made : { chat: { id: "c1", title: "Pool" }, messages: kept }) };
    const noLonger = refused(409, "consent_gone", "This is no longer asked.");
    // Another window asked something else meanwhile.
    kept = [question, { id: "m2", role: "assistant", content: "", way: "quick", v: 2 }, { id: "m3", role: "user", content: "What is left to do?" }, { id: "m4", role: "assistant", content: "Two tasks." }];
    const left = asked([[loop, asks], noLonger, [loop, "At nine.", timing]], over);
    const S = left.engine.session("page:p1", "page", "p1");
    await left.engine.send(S, question.content, quick);
    expect(await left.engine.consent(S, "chat", page)).toEqual({ ok: false });
    expect(S.messages.map((m: any) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    // The question can be asked again, as one that goes on with the answer that had asked.
    expect(S.notice).toEqual({ kind: "again", text: "No longer asked.", question: question.content, answerOf: "q1" });
    expect(S).toMatchObject({ running: false, web: null });
    // Asked again so, it says whose answer it goes on with: what that one had changed is not made twice.
    expect(await left.engine.send(S, S.notice.question, { ...quick, answerOf: S.notice.answerOf })).toEqual({ ok: true });
    expect(left.streams[2]).toMatchObject({ path: "/chat", init: { body: { chatId: "c1", question: question.content, way: "quick", v: 2, answerOf: "q1" } } });
    expect(left.streams[2]!.init.body.askId).not.toBe("q1");
    expect(S.messages.at(-1)).toMatchObject({ content: "At nine.", pending: false, error: null });
    // A server that doesn't give such answers is not told of it.
    const old = asked([[head({ way: "quick", chat: { id: "c1", title: "Pool" }, sources: [], help: [] }), "At nine."]], { info: KEPT_INFO });
    await old.engine.send(old.engine.session("page:p1", "page", "p1"), question.content, { ...quick, answerOf: "q1" });
    expect(old.streams[0]!.init.body).not.toHaveProperty("answerOf");
    // What it had changed before it asked is no answer to the question: that can still be asked again.
    kept = [question, { id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1" }, { id: "m3", role: "user", content: "What is left to do?" }, { id: "m4", role: "assistant", content: "Two tasks." }];
    const changed = asked([[loop, asks], noLonger], over);
    const C = changed.engine.session("page:p1", "page", "p1");
    await changed.engine.send(C, question.content, quick);
    await changed.engine.consent(C, "chat", page);
    expect(C.notice).toMatchObject({ kind: "again", question: question.content });
    // Another window answered it.
    kept = [question, { id: "m2", role: "assistant", content: "At nine.", way: "quick", v: 2 }];
    const answered = asked([[loop, asks], noLonger], over);
    const A = answered.engine.session("page:p1", "page", "p1");
    await answered.engine.send(A, question.content, quick);
    await answered.engine.consent(A, "chat", page);
    expect(A.messages.at(-1)).toMatchObject({ id: "m2", content: "At nine." });
    expect(A.notice).toBeNull();
    // Any other refusal leaves the question of the assistant where it was, and says why.
    kept = [question, { id: "m2", role: "assistant", content: "", way: "quick", v: 2, consent }];
    const limit = asked([[loop, asks], refused(429, "daily_limit", "No requests left today.")], over);
    const L = limit.engine.session("page:p1", "page", "p1");
    await limit.engine.send(L, question.content, quick);
    expect(await limit.engine.consent(L, "chat", page)).toEqual({ ok: false });
    expect(L.messages.at(-1)).toMatchObject({ id: "m2", consent });
    expect(L.notice).toEqual({ kind: "error", text: "No requests left today." });
  });

  it("shows the question of the assistant again when the answer to it never arrived", async () => {
    const over = { api: (path: string, init: any) => {
      if (init?.method === "POST") return made;
      if (path.startsWith("/asks/")) throw gone;
      return { chat: { id: "c1", title: "Pool" }, messages: [] };
    } };
    const { engine } = asked([[loop, asks], refused(0, "offline", "You're offline.")], over);
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "When does the pool open?", quick);
    const paused = S.messages[1];
    expect(await engine.consent(S, "chat", page)).toEqual({ ok: true });
    expect(S.messages).toHaveLength(2);
    expect(S.messages[1]).toMatchObject({ askId: paused.askId, consent, pending: false, error: "Broken off. Nothing was changed." });
    expect(S).toMatchObject({ busy: false, running: false, web: null });
  });

  /** An answer that had put milk on the list before it asked, whose card was pressed when the connection broke: `state` is what the server says then. */
  async function brokeAfterYes(state: unknown, { info = LOOP_INFO, web = null as unknown } = {}) {
    const api = (path: string, init: any) => {
      if (init?.method === "POST") return made;
      if (path.startsWith("/asks/")) {
        if (state instanceof Error) throw state;
        return state;
      }
      return { chat: { id: "c1", title: "Pool", web }, messages: [] };
    };
    const run = asked([[loop, event({ type: "changes", answer: "a1", changes }), asks], refused(0, "offline", "You're offline.")], { api, info });
    const S = run.engine.session("page:p1", "page", "p1");
    await run.engine.send(S, "Add milk, and when does the pool open?", quick);
    await run.engine.consent(S, "chat", page);
    return S;
  }
  const UNKEPT = { ...LOOP_INFO, chats: { ...LOOP_INFO.chats, keep: false } };

  it("goes on showing what was changed before the card when the connection breaks after a yes, and never denies it", async () => {
    const stays = { answer: "a1", changes, error: "Broken off. What was changed stays.", pending: false };
    expect((await brokeAfterYes({ state: "nothing", changed: true, message: { id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1", stopped: true } })).messages[1]).toMatchObject(stays);
    // A server that knows nothing of it any more, and one that never got the yes.
    expect((await brokeAfterYes({ state: "nothing", changed: false, message: null }, { info: UNKEPT })).messages[1]).toMatchObject({ ...stays, answerOf: "q1" });
    expect((await brokeAfterYes(gone)).messages[1]).toMatchObject({ ...stays, consent });
  });

  it("shows the card again when it still waits after the connection broke", async () => {
    const S = await brokeAfterYes({ state: "nothing", changed: true, message: { id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1", consent } });
    expect(S.messages[1]).toMatchObject({ id: "m2", consent, answer: "a1", changes, pending: false, error: "Broken off. What was changed stays." });
    expect(S).toMatchObject({ busy: false, running: false });
  });

  it("knows of a yes that the server took though its answer never came", async () => {
    const S = await brokeAfterYes({ state: "nothing", changed: false, message: null }, { web: { host: "search.example.org" } });
    expect(S.web).toEqual({ host: "search.example.org" });
  });

  it("goes on showing that a yes was taken back while an answer is being written", async () => {
    const steps = stepwise();
    const web = { host: "search.example.org" };
    const { engine, calls } = asked([steps]);
    const S = engine.session("page:p1", "page", "p1");
    const sent = engine.send(S, "When does the pool open?", quick);
    steps.say(head({ way: "quick", v: 2, chat: { id: "c1", title: "Pool", web }, sources: [], help: [] }), "At ");
    await vi.waitFor(() => expect(S.web).toEqual(web));
    await engine.forbidWeb(S);
    expect(calls.at(-1)).toMatchObject({ init: { method: "PATCH", body: { web: false } } });
    steps.say("nine.", timing);
    steps.end();
    await sent;
    expect(S.messages[1]).toMatchObject({ content: "At nine." });
    expect(S.web).toBeNull();
  });

  it("takes a card off that can't be answered any more where conversations aren't kept, and offers to ask again", async () => {
    const { engine } = asked([[loop, asks], refused(409, "consent_gone", "This is no longer asked.")], { info: UNKEPT });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "When does the pool open?", quick);
    expect(await engine.consent(S, "chat", page)).toEqual({ ok: false });
    expect(S.messages).toHaveLength(2);
    expect(S.messages[1]).toMatchObject({ unasked: true });
    expect(S.messages[1]).not.toHaveProperty("consent");
    expect(S.notice).toEqual({ kind: "again", text: "No longer asked.", question: "When does the pool open?", answerOf: "q1" });
  });

  it("tells the model where conversations aren't kept that an answer wrote changes before it broke off", async () => {
    const failed = [loop, "Milk goes on the list.", event({ type: "changes", answer: "a1", changes }), `${ERROR_MARK}The service is down.`];
    const { engine, streams } = asked([failed, [loop, "It holds milk.", timing]], { info: UNKEPT, api: () => ({ state: "done", message: null }) });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "Add milk and tell me what is on it", quick);
    await engine.send(S, "Please go on", quick);
    expect(streams[1]!.init.body.messages).toEqual([
      { role: "user", content: "Add milk and tell me what is on it" },
      { role: "assistant", content: `Milk goes on the list.\n\n${BROKE_OFF}` },
      { role: "user", content: "Please go on" },
    ]);
  });

  it("knows after a reload under which question the changes of an answer are kept", () => {
    expect(mapMessages([{ id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1", answerOf: "q1", error: "Down." }])[0]).toMatchObject({ answer: "a1", answerOf: "q1" });
    expect(mapMessages([{ id: "m2", role: "assistant", content: "", answerOf: 3 }])[0]).not.toHaveProperty("answerOf");
  });

  it("marks what was being looked up as stopped, and says what became of a change made before the stop", async () => {
    const begun = [loop, "Milk is on the list.\n\n", event({ type: "changes", answer: "a1", changes }), tools];
    async function stoppedWith(state: unknown) {
      const live = stepwise();
      const made = asked([live], { api: (path, init) => {
        if (init?.method === "POST") return { chat: { id: "c1", title: "" } };
        if (!path.startsWith("/asks/")) return { chat: { id: "c1", title: "Pool" }, messages: [] };
        if (state instanceof Error) throw state;
        return state;
      } });
      const S = made.engine.session("page:p1", "page", "p1");
      const sent = made.engine.send(S, "Add milk, and when does the pool open?", quick);
      await vi.waitFor(() => expect(made.streams).toHaveLength(1));
      live.say(...begun);
      await vi.waitFor(() => expect(S.messages[1]).toMatchObject({ answer: "a1", phase: "looking" }));
      made.engine.stop(S);
      live.stop();
      expect(await sent).toEqual({ ok: true });
      return S;
    }
    const keptRows = [{ id: "t1", kind: "find", label: "swimming pool" }];
    const kept = { id: "m2", role: "assistant", content: "Milk is on the list.", way: "quick", v: 2, answer: "a1", activity: keptRows };
    // Stopped after the change: it stays, and the lookup is shown as stopped.
    const after = await stoppedWith({ state: "done", chatId: "c1", changed: true, message: { ...kept, stopped: true } });
    expect(after.messages[1]).toMatchObject({ content: "Milk is on the list.", answer: "a1", stopped: true, pending: false, phase: null, activity: [{ id: "t1", state: "stopped" }] });
    expect(after.messages[1].late).toBeUndefined();
    // Over before the stop came.
    const late = await stoppedWith({ state: "done", chatId: "c1", changed: true, message: { ...kept, content: "Milk is on the list.\n\nAt nine." } });
    expect(late.messages[1]).toMatchObject({ content: "Milk is on the list.\n\nAt nine.", stopped: true, late: true });
    // Nothing came of it: the text is the one the server kept, which may hold less than what was written.
    const nothing = await stoppedWith({ state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "Milk is", way: "quick", v: 2, stopped: true } });
    expect(nothing.messages[1]).toMatchObject({ content: "Milk is", stopped: true, pending: false, activity: [{ id: "t1", state: "stopped" }] });
    expect(nothing.messages[1].loose).toBeUndefined();
    // The server knows nothing of it: what was written stays, and is not offered for a page.
    const unknown = await stoppedWith(gone);
    expect(unknown.messages[1]).toMatchObject({ content: "Milk is on the list.\n\n", stopped: true, loose: true });
  });

  it("asks what became of an answer that ended in the middle of a lookup as if all were well", async () => {
    let looks = 0;
    const over = { api: (path: string, init: any) => {
      if (init?.method === "POST") return made;
      if (!path.startsWith("/asks/")) return { chat: { id: "c1", title: "Pool" }, messages: [] };
      looks++;
      return { state: "done", chatId: "c1", changed: false, message: { id: "m2", role: "assistant", content: "At nine.", way: "quick", v: 2 } };
    } };
    const { engine } = asked([[loop, tools]], over);
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.send(S, "When does the pool open?", quick)).toEqual({ ok: true });
    expect(looks).toBe(1);
    expect(S.messages[1]).toMatchObject({ id: "m2", content: "At nine.", pending: false, error: null });
  });

  it("takes the text the server kept of an answer that broke off, and offers none for a page while it can't be had", async () => {
    const half = [loop, "See [the plan](https://elsewhere.example/plan).", `${ERROR_MARK}The service stopped.`];
    const state = { state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "See the plan.", way: "quick", v: 2, error: "The service stopped." } };
    const api = (says: () => unknown) => ({ api: (path: string, init: any) => (init?.method === "POST" ? made : path.startsWith("/asks/") ? says() : { chat: { id: "c1", title: "Pool" }, messages: [] }) });
    const read = asked([half], api(() => state));
    const S = read.engine.session("page:p1", "page", "p1");
    expect(await read.engine.send(S, "Where is the plan?", quick)).toEqual({ ok: true });
    expect(S.messages[1]).toMatchObject({ content: "See the plan.", error: "The service stopped.", loose: false, pending: false });
    expect(read.calls.filter((c) => c.path.startsWith("/asks/"))).toEqual([{ path: `/asks/${read.streams[0]!.init.body.askId}`, init: undefined }]);
    const away = asked([half], api(() => { throw refused(0, "offline", "You're offline."); }));
    const A = away.engine.session("page:p1", "page", "p1");
    await away.engine.send(A, "Where is the plan?", quick);
    expect(A.messages[1]).toMatchObject({ content: "See [the plan](https://elsewhere.example/plan).", error: "The service stopped.", loose: true });
    // One that came to its end was read through before it was sent.
    const whole = asked([[loop, "See the plan.", timing]]);
    const W = whole.engine.session("page:p1", "page", "p1");
    await whole.engine.send(W, "Where is the plan?", quick);
    expect(whole.calls.some((c) => c.path.startsWith("/asks/"))).toBe(false);
  });

  it("keeps in mind under which question the changes of an answer are kept, when that is another than its own", async () => {
    // The connection breaks while it goes on with an earlier answer, and it failed on the server.
    const failed = { state: "done", chatId: "c1", changed: true, message: { id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1", error: "The service stopped." } };
    const over = { api: (path: string, init: any) => (init?.method === "POST" ? made : path.startsWith("/asks/") ? failed : { chat: { id: "c1", title: "Pool" }, messages: [] }) };
    const broken = asked([refused(0, "offline", "You're offline.")], over);
    const S = broken.engine.session("page:p1", "page", "p1");
    await broken.engine.send(S, "Add milk", { ...quick, answerOf: "q1" });
    expect(S.messages[1]).toMatchObject({ answer: "a1", error: "The service stopped.", answerOf: "q1" });
    // The answer to the assistant's question is refused, and the server kept why in place of the answer.
    const kept = [{ id: "m1", role: "user", content: "Add milk" }, { id: "m2", role: "assistant", content: "", way: "quick", v: 2, answer: "a1", error: "The service stopped." }];
    const paused = asked([[loop, asks], refused(429, "rate_limited", "Too many requests.")], { api: (_path, init) => (init?.method === "POST" ? made : { chat: { id: "c1", title: "Pool" }, messages: kept }) });
    const P = paused.engine.session("page:p1", "page", "p1");
    await paused.engine.send(P, "Add milk", quick);
    await paused.engine.consent(P, "chat", page);
    expect(P.messages[1]).toMatchObject({ id: "m2", answer: "a1", answerOf: "q1" });
  });

  it("offers a question again that goes on with an earlier answer and was refused, instead of putting it back in the field", async () => {
    const { engine, streams } = asked([refused(429, "daily_limit", "No requests left today."), refused(409, "chat_full", "Full.")], { api: (_path, init) => (init?.method === "POST" ? made : { chat: { id: "c1", title: "Pool" }, messages: [] }) });
    const S = engine.session("page:p1", "page", "p1");
    // From the field it would be sent as a new question, and what was changed before would be changed twice.
    expect(await engine.send(S, "Add milk", { ...quick, answerOf: "q1" })).toEqual({ ok: false });
    expect(S.notice).toEqual({ kind: "again", text: "No requests left today.", question: "Add milk", answerOf: "q1" });
    expect(S.messages).toEqual([]);
    expect(await engine.send(S, "Add milk", { ...quick, answerOf: "q1" })).toEqual({ ok: false, restore: true });
    expect(S.notice).toMatchObject({ kind: "full" });
    expect(streams).toHaveLength(2);
  });

  it("gives the model the question again that the assistant had asked something about, where conversations aren't kept", async () => {
    const info = { ...LOOP_INFO, chats: { ...KEPT_INFO.chats, keep: false } };
    const { engine, streams } = asked([[loop, asks], [loop, "Not there.", timing], [loop, "Two tasks.", timing]], { info });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "When does the pool open?", quick);
    await engine.send(S, "Look on the page of the town", quick);
    const asked1 = [
      { role: "user", content: "When does the pool open?" },
      // In the words the server gives it in a conversation that is kept.
      { role: "assistant", content: ASKED_WEB },
      { role: "user", content: "Look on the page of the town" },
    ];
    expect(streams[1]!.init.body.messages).toEqual(asked1);
    await engine.send(S, "What is left to do?", quick);
    expect(streams[2]!.init.body.messages).toEqual([...asked1, { role: "assistant", content: "Not there." }, { role: "user", content: "What is left to do?" }]);
  });

  it("asks what became of an answer that ended in the middle of its text as if all were well", async () => {
    const whole = { state: "done", chatId: "c1", changed: false, message: { id: "m2", role: "assistant", content: "At nine, and on Sundays at ten.", way: "quick", v: 2 } };
    const { engine, calls } = asked([[loop, "At nine, and on Sun"]], { api: (path, init) => (init?.method === "POST" ? made : path.startsWith("/asks/") ? whole : { chat: { id: "c1", title: "Pool" }, messages: [] }) });
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.send(S, "When does the pool open?", quick)).toEqual({ ok: true });
    expect(calls.filter((c) => c.path.startsWith("/asks/"))).toHaveLength(1);
    expect(S.messages[1]).toMatchObject({ id: "m2", content: "At nine, and on Sundays at ten.", pending: false, error: null, broke: false });
  });

  it("goes on asking when another question never arrived, which is put back in the field", async () => {
    const over = { api: (path: string, init: any) => {
      if (init?.method === "POST") return made;
      if (path.startsWith("/asks/")) throw gone;
      return { chat: { id: "c1", title: "Pool" }, messages: [] };
    } };
    const { engine } = asked([[loop, asks], refused(0, "offline", "You're offline.")], over);
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "When does the pool open?", quick);
    // On the server the first question still waits.
    expect(await engine.send(S, "What is left to do?", quick)).toEqual({ ok: false, restore: true });
    expect(S.messages).toHaveLength(2);
    expect(S.messages[1]).toMatchObject({ consent, pending: false, error: null });
    expect(S.messages[1].unasked).toBeUndefined();
    expect(S).toMatchObject({ busy: false, running: false, notice: { kind: "error", text: "Broken off. Nothing was changed." } });
  });

  it("goes on as a spoken answer when the question was spoken, unless the answer to the card is typed", async () => {
    for (const info of [LOOP_INFO, { ...LOOP_INFO, chats: { ...KEPT_INFO.chats, keep: false } }]) {
      const { engine, streams } = asked([[loop, asks], [loop, "At nine.", timing], [loop, asks], [loop, "At ten.", timing]], { info });
      const S = engine.session("page:p1", "page", "p1");
      await engine.send(S, "When does the pool open?", { ...quick, spoken: true });
      await engine.consent(S, "always", page);
      expect(streams[1]!.init.body).toMatchObject({ grant: "always", spoken: true });
      expect(S.messages[1]).toMatchObject({ content: "At nine.", spoken: true });
      await engine.send(S, "And on Sunday?", { ...quick, spoken: true });
      await engine.consent(S, "chat", { ...page, spoken: false, byWords: true });
      expect(streams[3]!.init.body).not.toHaveProperty("spoken");
      expect(S.messages[3].spoken).toBeUndefined();
    }
  });
});

describe("a connection that breaks before the answer is over", () => {
  const page = { title: "Notes", text: "Launch on March 12." };
  const quick = { ...page, way: "quick" };
  /** What `whispmind.api` and `whispmind.fetch` say while the server can't be reached. */
  const away = () => refused(0, "offline", "You're offline.");
  /** An answer that comes in the parts given, and is then cut off, in the browser's own words. */
  const cutOff = (...parts: string[]) => {
    let i = 0;
    return {
      body: new ReadableStream({
        pull: (c) => {
          if (i < parts.length) c.enqueue(enc.encode(parts[i++]));
          else c.error(new TypeError("network error"));
        },
      }),
    };
  };
  const begun = `${head({ way: "quick", chat: { id: "c1", title: "Milk" }, sources: [], help: [] })}Milk is on `;
  /** The server's state of the question, one for each time it is asked: an error is thrown, a function is called first. */
  function broken(states: unknown[], over: { stream?: (n: number) => any; info?: any } = {}) {
    let n = 0;
    const looks: any[] = [];
    const made = engineWith({
      ...(over.info ? { info: over.info } : {}),
      api: (path, init) => {
        if (path === "/chats" && init?.method === "POST") return { chat: { id: "c1", title: "" } };
        if (!path.startsWith("/asks/")) return { chat: { id: "c1", title: "Milk" }, messages: [] };
        looks.push(structuredClone({ path, messages: S.messages, busy: S.busy, running: S.running, notice: S.notice }));
        const state = states.length > 1 ? states.shift() : states[0];
        if (state instanceof Error) throw state;
        // One the test answers when it wants to.
        return state;
      },
      stream: () => (over.stream ?? (() => cutOff(begun)))(++n),
    });
    const S: any = made.engine.session("page:p1", "page", "p1");
    return { ...made, S, looks };
  }
  const done = { state: "done", chatId: "c1", changed: true, message: { id: "m2", role: "assistant", content: "Milk is on the list.", way: "quick", answer: "a1" } };
  const gone = refused(404, "not_found", "Not found.");

  it("asks for what became of the question until the server says it, then shows the answer with its changes", async () => {
    const { engine, S, looks, streams, ended } = broken([away(), away(), { state: "writing", chatId: "c1", message: null, changed: false }, done]);
    expect(await engine.send(S, "Add milk", quick)).toEqual({ ok: true });
    const { askId } = streams[0]!.init.body;
    // It says that it looks, takes no other question, puts nothing back in the field, and shows no word of the browser.
    expect(looks).toHaveLength(4);
    for (const look of looks) {
      expect(look).toMatchObject({ path: `/asks/${askId}`, busy: true, running: false, notice: null });
      expect(look.messages).toHaveLength(2);
      expect(look.messages[1]).toMatchObject({ content: "Milk is on ", pending: true });
      expect(look.messages[1].error ?? null).toBeNull();
    }
    expect(looks.map((look) => !!look.messages[1].lost)).toEqual([true, true, true, false]);
    expect(S).toMatchObject({ busy: false, running: false, notice: null, title: "Milk" });
    expect(S.messages[1]).toMatchObject({ id: "m2", content: "Milk is on the list.", way: "quick", answer: "a1", pending: false, error: null });
    expect(S.messages[1].lost).toBeFalsy();
    expect(streams).toHaveLength(1);
    expect(ended).toEqual([S]);
  });

  it("does so too when it breaks before the first words, after the text, or in front of the server", async () => {
    const incomplete = [
      () => cutOff(),
      () => Promise.reject(away()),
      // A proxy that gave up while the server goes on.
      () => Promise.reject(refused(504, "error", "Error 504")),
      () => Promise.reject(refused(503, "Service Unavailable", "Service Unavailable")),
      // A tunnel has numbers of its own for it.
      () => Promise.reject(refused(524, "error", "Error 524")),
      // Something in between closed it as if all were well.
      () => answer(),
      () => answer(`${begun}the list.${event({ type: "changing" })}`),
      // Still at work on it, for all the server knows.
      () => Promise.reject(refused(409, "ask_writing", "This question is still being answered.")),
    ];
    for (const stream of incomplete) {
      const { engine, S, looks } = broken([done], { stream });
      expect(await engine.send(S, "Add milk", quick), String(stream)).toEqual({ ok: true });
      expect(looks, String(stream)).toHaveLength(1);
      expect(S.messages, String(stream)).toHaveLength(2);
      expect(S.messages[1]).toMatchObject({ content: "Milk is on the list.", answer: "a1", error: null });
    }
    // The server's own refusal is one: nothing is asked.
    for (const own of [refused(502, "provider_down", "The service is down."), refused(500, "internal", "Something went wrong.")]) {
      const { engine, S, looks } = broken([done], { stream: () => Promise.reject(own) });
      await engine.send(S, "Add milk", quick);
      expect(looks, own.message).toEqual([]);
    }
  });

  it("takes an answer that asks back as whole, also when changes were being written beside the question", async () => {
    const { engine, S, looks } = broken([done], { stream: () => answer(`${head({ way: "quick", sources: [], help: [] })}Which list?`, event({ type: "changing" }), event({ type: "asks" })) });
    expect(await engine.send(S, "Add milk", quick)).toEqual({ ok: true });
    expect(looks).toEqual([]);
    expect(S.messages[1]).toMatchObject({ content: "Which list?", asks: true, pending: false, error: null });
    expect(S.messages[1]).not.toHaveProperty("lost");
    expect(S.messages[1]).not.toHaveProperty("broke");
  });

  it("says that nothing was changed when nothing came of it, and asks the same question again with the same id", async () => {
    const states = [{ state: "nothing", chatId: "c1", changed: false, message: { id: "m2", role: "assistant", content: "Milk is on", way: "quick", stopped: true } }];
    const { engine, S, streams } = broken(states, { stream: (n) => (n === 1 ? cutOff(begun) : answer(`${begun}the list.`)) });
    expect(await engine.send(S, "Add milk", quick)).toEqual({ ok: true });
    expect(S.messages[1]).toMatchObject({ content: "Milk is on", pending: false, error: "Broken off. Nothing was changed." });
    // Nobody pressed Stop.
    expect(S.messages[1].stopped).toBeFalsy();
    const { askId } = S.messages[1];
    expect(await engine.send(S, "Add milk", { ...quick, askId })).toEqual({ ok: true });
    expect(streams.map((s) => s.init.body.askId)).toEqual([askId, askId]);
    expect(S.messages.at(-1)).toMatchObject({ content: "Milk is on the list.", error: null });
  });

  it("knows a question that never arrived, whose place is taken when it is asked again", async () => {
    const { engine, S, looks, streams } = broken([away(), gone], { stream: (n) => (n === 1 ? Promise.reject(away()) : answer(`${begun}the list.`)) });
    await engine.send(S, "Add milk", quick);
    // Asked once more before that is believed: it may have been on its way.
    expect(looks).toHaveLength(3);
    expect(S.messages[1]).toMatchObject({ content: "", pending: false, error: "Broken off. Nothing was changed." });
    await engine.send(S, "Add milk", { ...quick, askId: S.messages[1].askId });
    expect(streams).toHaveLength(2);
    expect(S.messages.map((m: any) => m.content)).toEqual(["Add milk", "Milk is on the list."]);
  });

  it("doesn't take it from a proxy that the question never arrived, but goes on asking until the server is back", async () => {
    const proxy = refused(404, "error", "Error 404");
    const { engine, S, looks } = broken([proxy, proxy, proxy, gone, done]);
    await engine.send(S, "Add milk", quick);
    expect(looks).toHaveLength(5);
    expect(looks.at(-1).messages[1]).toMatchObject({ lost: true, pending: true });
    expect(S.messages[1]).toMatchObject({ content: "Milk is on the list.", answer: "a1", error: null });
    expect(S.messages[1].unsent).toBeFalsy();
  });

  it("adds why the server failed, and doesn't pretend that an answer whose text is gone is one", async () => {
    const failed = broken([{ state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "", error: "The service is down." } }]);
    await failed.engine.send(failed.S, "Add milk", quick);
    expect(failed.S.messages[1].error).toBe("Broken off. Nothing was changed. The service is down.");
    const unread = broken([{ state: "done", chatId: null, changed: false, message: { role: "assistant", content: "" } }]);
    await unread.engine.send(unread.S, "Add milk", quick);
    expect(unread.S.messages[1].error).toBe("Broken off. Nothing was changed.");
    // Its changes are there all the same.
    const changed = broken([{ state: "done", chatId: null, changed: true, message: { role: "assistant", content: "", way: "quick", answer: "a1" } }]);
    await changed.engine.send(changed.S, "Add milk", quick);
    expect(changed.S.messages[1]).toMatchObject({ answer: "a1", error: null });
  });

  it("says that a quick answer was stopped only once the server says that nothing came of it, and shows what was made", async () => {
    const changing = event({ type: "changing" });
    /** An answer that goes on until the person stops it. */
    const open = (...parts: string[]) => {
      let stop = () => {};
      const body = new ReadableStream({
        start: (c) => {
          for (const part of parts) c.enqueue(enc.encode(part));
          stop = () => c.error(new DOMException("aborted", "AbortError"));
        },
      });
      return { body, stop: () => stop() };
    };
    async function stopped(states: unknown[], over: { info?: any } = {}) {
      const answers: ReturnType<typeof open>[] = [];
      const made = broken(states, { ...over, stream: () => (answers.push(open(begun, changing)), answers.at(-1)) });
      const sent = made.engine.send(made.S, "Add milk", quick);
      await vi.waitFor(() => expect(made.S.messages[1]).toMatchObject({ content: "Milk is on ", changing: true }));
      made.engine.stop(made.S);
      answers[0]!.stop();
      expect(await sent).toEqual({ ok: true });
      return made;
    }
    const writing = { state: "writing", chatId: "c1", message: null, changed: false };

    // Too late: the changes were being made by then.
    const late = await stopped([writing, writing, done]);
    for (const look of late.looks) {
      expect(look).toMatchObject({ busy: true, running: false });
      expect(look.messages[1]).toMatchObject({ stopping: true, pending: true });
      expect(look.messages[1].stopped).toBeFalsy();
      expect(look.messages[1].lost).toBeFalsy();
    }
    expect(late.looks).toHaveLength(3);
    expect(late.S).toMatchObject({ busy: false, running: false });
    expect(late.S.messages[1]).toMatchObject({ content: "Milk is on the list.", answer: "a1", stopped: true, pending: false, error: null });
    expect(late.S.messages[1].stopping).toBeFalsy();
    expect(late.ended).toEqual([late.S]);

    // In time: what was written stays, and nothing of an error.
    const nothing = { state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "Milk is", way: "quick", stopped: true } };
    for (const states of [[writing, nothing], [gone]]) {
      const inTime = await stopped(states);
      expect(inTime.S.messages[1]).toMatchObject({ content: "Milk is on ", stopped: true, stopping: false, pending: false, error: null });
      expect(inTime.S.messages[1].answer).toBeUndefined();
    }
    // Over before the stop, without a change: the answer as it is.
    const whole = await stopped([{ ...done, message: { ...done.message, answer: undefined } }]);
    expect(whole.S.messages[1]).toMatchObject({ content: "Milk is on the list.", pending: false, error: null });
    expect(whole.S.messages[1].stopped).toBeFalsy();
    // While the server is away, nobody knows.
    const lost = await stopped([away(), writing, done], { info: { ...KEPT_INFO, chats: { ...KEPT_INFO.chats, keep: false } } });
    expect(lost.looks.map((look) => [!!look.messages[1].lost, !!look.messages[1].stopping])).toEqual([[false, true], [true, false], [false, true]]);
    expect(lost.S.messages[1]).toMatchObject({ answer: "a1", stopped: true });
  });

  it("takes the page of a proxy for no answer", async () => {
    const page = () => ({ ...answer("<html><h1>Sign in</h1></html>"), headers: new Headers({ "content-type": "text/html; charset=utf-8" }) });
    const { engine, S, looks } = broken([done], { stream: page });
    expect(await engine.send(S, "Add milk", quick)).toEqual({ ok: true });
    expect(looks[0].messages[1]).toMatchObject({ content: "", lost: true });
    expect(S.messages[1]).toMatchObject({ content: "Milk is on the list.", answer: "a1", error: null });
  });

  it("asks where conversations aren't kept too, and goes on when a new one was begun, but not for a deleted one", async () => {
    const unkept = broken([away(), done], { info: { ...KEPT_INFO, chats: { ...KEPT_INFO.chats, keep: false } } });
    expect(await unkept.engine.send(unkept.S, "Add milk", quick)).toEqual({ ok: true });
    expect(unkept.calls.map((c) => c.path.split("/")[1])).toEqual(["asks", "asks"]);
    expect(unkept.S.messages[1]).toMatchObject({ content: "Milk is on the list.", error: null });

    // Its answer is pointed at from the new conversation.
    let later = (_: unknown) => {};
    const left = broken([new Promise((resolve) => (later = resolve))]);
    left.engine.show(left.S);
    const asked = left.engine.send(left.S, "Add milk", quick);
    await vi.waitFor(() => expect(left.looks).toHaveLength(1));
    left.engine.show(left.engine.fresh("page:p1"));
    later(done);
    await asked;
    expect(left.engine.unseen().map((c: any) => c.id)).toEqual(["c1"]);

    let never = (_: unknown) => {};
    const deleted = broken([new Promise((_, reject) => (never = reject))]);
    const pending = deleted.engine.send(deleted.S, "Add milk", quick);
    await vi.waitFor(() => expect(deleted.looks).toHaveLength(1));
    deleted.engine.forget(null);
    never(away());
    await pending;
    expect(deleted.looks).toHaveLength(1);
    expect(deleted.engine.unseen()).toEqual([]);
  });

  it.each([
    ["can't be reached", away],
    ["is out of a proxy's sight", () => refused(404, "error", "Error 404")],
  ])("goes on looking at a conversation being written in while the server %s", async (_, error) => {
    vi.useFakeTimers();
    let state: "busy" | "away" | "done" = "busy";
    const { engine } = engineWith({
      api: () => {
        if (state === "away") throw error();
        return { chat: { id: "c7", title: "Plan", effort: "default", busy: state === "busy" }, messages: state === "busy" ? [] : [{ id: "m1", role: "user", content: "Q" }, { id: "m2", role: "assistant", content: "A" }] };
      },
    });
    const S = await engine.open("all", "all", null, "c7");
    state = "away";
    await vi.advanceTimersByTimeAsync(7000);
    expect(S).toMatchObject({ busy: true, notice: null });
    state = "done";
    await vi.advanceTimersByTimeAsync(3000);
    expect(S).toMatchObject({ busy: false, notice: null });
    expect(S.messages.at(-1)).toMatchObject({ content: "A" });
  });
});

describe("an answer that goes on when it is left", () => {
  const quick = { title: "Notes", text: "Launch on March 12.", way: "quick" };
  const STAYS = { ...KEPT_INFO, loop: { v: 2, stays: true, web: false, search: false, searchHost: null }, prefs: { web: "ask" } };
  const begun = `${head({ way: "quick", v: 2, chat: { id: "c1", title: "Pool" }, sources: [], help: [] })}It opens `;
  const writing = { state: "writing", chatId: "c1", message: null, changed: false };
  const whole = { state: "done", chatId: "c1", changed: false, message: { id: "m2", role: "assistant", content: "It opens at nine.", way: "quick", v: 2, ms: 10 } };
  const question = { id: "m1", role: "user", content: "When does the pool open?" };
  /** An answer that says how it begins, and is then cut off when the test says so. */
  const cut = () => {
    let fail = (_e: unknown) => {};
    const body = new ReadableStream({
      start: (c) => {
        c.enqueue(enc.encode(begun));
        fail = (e) => c.error(e);
      },
    });
    return { body, breaks: () => fail(new TypeError("network error")), aborts: () => fail(new DOMException("aborted", "AbortError")) };
  };
  /** An engine that keeps in `noted` what the next start of the app is told; `states`: what the server says of the question, in turn. */
  function going(states: unknown[], over: { noted?: any; chat?: () => any; wait?: (ms: number) => Promise<void>; info?: any; stream?: () => any; stop?: () => any } = {}) {
    const store = { noted: over.noted ?? null, all: [] as any[] };
    const one = cut();
    const made = engineWith({
      info: over.info ?? STAYS,
      wait: over.wait,
      asking: { get: () => store.noted, set: (value: any) => (store.all.push(value), (store.noted = value)) },
      api: (path) => {
        if (path === "/stop") return over.stop?.() ?? { stopped: 1 };
        if (path === "/chats") return { chat: { id: "c1", title: "" } };
        if (!path.startsWith("/asks/")) return (over.chat ?? (() => ({ chat: { id: "c1", title: "Pool" }, messages: [] })))();
        const state = states.length > 1 ? states.shift() : states[0];
        if (state instanceof Error) throw state;
        return typeof state === "function" ? state() : state;
      },
      stream: over.stream ?? (() => one),
    });
    const stops = () => made.calls.filter((c) => c.path === "/stop").map((c) => c.init.body);
    return { ...made, one, store, stops };
  }
  const said = async (S: any) => vi.waitFor(() => expect(S.messages.at(-1).content).toBe("It opens "));

  it("says with the question that it finds its answer, is ended by a request of its own, and that until the server says so", async () => {
    const { engine, streams, calls, stops, one } = going([writing, writing, { state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "It opens", way: "quick", v: 2, stopped: true } }]);
    const S = engine.session("all", "all", null);
    const sent = engine.send(S, "When does the pool open?", quick);
    await said(S);
    const { askId, ...body } = streams[0]!.init.body;
    expect(body).toMatchObject({ v: 2, stays: true });
    engine.stop(S);
    // Told before the connection is closed.
    expect(calls.at(-1)).toMatchObject({ path: "/stop", init: { method: "POST", body: { askId } } });
    expect(streams[0]!.init.signal.aborted).toBe(true);
    one.aborts();
    expect(await sent).toEqual({ ok: true });
    // Once at the press, and once more before each further look, while it was still being written.
    expect(stops()).toEqual([{ askId }, { askId }, { askId }]);
    expect(S.messages[1]).toMatchObject({ content: "It opens", stopped: true, error: null, pending: false });
    // A server that knows nothing of it is asked for no such thing by the question alone.
    const old = going([whole], { info: KEPT_INFO, stream: () => answer(head({ way: "quick" }), "At nine.") });
    await old.engine.send(old.engine.session("all", "all", null), "When does the pool open?", quick);
    expect(old.streams[0]!.init.body).not.toHaveProperty("stays");
  });

  it("goes on being waited for while the server writes, and is looked for at once when the app is in sight again", async () => {
    // Each wait lasts until it is cut short.
    const waits: number[] = [];
    const { engine, one, calls } = going([refused(0, "offline", "You're offline."), writing, refused(401, "unauthorized", "Sign in."), whole], { wait: (ms) => (waits.push(ms), new Promise(() => {})) });
    const looks = () => calls.filter((c) => c.path.startsWith("/asks/")).length;
    const S: any = engine.session("all", "all", null);
    const sent = engine.send(S, "When does the pool open?", quick);
    await said(S);
    one.breaks();
    // Away, then writing, then away again: what was written stays.
    await vi.waitFor(() => expect([looks(), waits.length]).toEqual([1, 1]));
    expect(S.messages[1]).toMatchObject({ content: "It opens ", pending: true, lost: true, there: false });
    engine.wake();
    await vi.waitFor(() => expect([looks(), waits.length]).toEqual([2, 2]));
    expect(S).toMatchObject({ busy: true, running: false });
    // Only the server says that it is being worked on.
    expect(S.messages[1]).toMatchObject({ pending: true, lost: true, there: true });
    engine.wake();
    await vi.waitFor(() => expect([looks(), waits.length]).toEqual([3, 3]));
    expect(S.messages[1]).toMatchObject({ pending: true, lost: true, there: false });
    engine.wake();
    expect(await sent).toEqual({ ok: true });
    // It came whole: nothing broke.
    expect(S.messages[1]).toMatchObject({ content: "It opens at nine.", pending: false, lost: false, broke: false, error: null });
    expect(S.messages[1]).not.toHaveProperty("stopped");
  });

  it("can be stopped while it is waited for, which is then no broken connection", async () => {
    const stopped = { state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "It opens", way: "quick", v: 2, stopped: true } };
    const made = going([writing, stopped], { wait: () => new Promise(() => {}) });
    const S: any = made.engine.session("all", "all", null);
    const sent = made.engine.send(S, "When does the pool open?", quick);
    await said(S);
    made.one.breaks();
    await vi.waitFor(() => expect(made.calls.at(-1)!.path).toMatch(/^\/asks\//));
    await made.engine.stopThere(S);
    await sent;
    expect(new Set(made.stops().map((which) => which.askId))).toEqual(new Set([made.streams[0]!.init.body.askId]));
    expect(S.messages[1]).toMatchObject({ content: "It opens", stopped: true, error: null, broke: false });
  });

  it("is stopped by the voice chat's button as well while it is waited for, and that is said until the server knows it", async () => {
    const stopped = { state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "It opens", way: "quick", v: 2, stopped: true } };
    const away = refused(0, "offline", "You're offline.");
    const waits: number[] = [];
    let online = true;
    const made = going([writing, away, writing, stopped], { wait: (ms) => (waits.push(ms), new Promise(() => {})), stop: () => { if (!online) throw away; return { stopped: 1 }; } });
    const S: any = made.engine.session("all", "all", null);
    const sent = made.engine.send(S, "When does the pool open?", quick);
    await said(S);
    made.one.breaks();
    await vi.waitFor(() => expect(waits).toHaveLength(1));
    // Between two networks: the first word of it is lost.
    online = false;
    made.engine.stop(S);
    expect(S.messages[1]).toMatchObject({ content: "It opens ", stopping: true, lost: false });
    await vi.waitFor(() => expect(waits).toHaveLength(2));
    expect(S).toMatchObject({ busy: true, notice: null });
    // It is still a stop, which the server hears of later.
    expect(S.messages[1]).toMatchObject({ stopping: true, away: true, lost: false });
    online = true;
    const before = made.stops().length;
    made.engine.wake();
    await vi.waitFor(() => expect(waits).toHaveLength(3));
    expect(made.stops()).toHaveLength(before + 1);
    expect(S.messages[1]).toMatchObject({ stopping: true, away: false, lost: false });
    made.engine.wake();
    expect(await sent).toEqual({ ok: true });
    expect(new Set(made.stops().map((which) => which.askId))).toEqual(new Set([made.streams[0]!.init.body.askId]));
    expect(S.messages[1]).toMatchObject({ content: "It opens", stopped: true, error: null, broke: false, pending: false });
    // The next question is taken, and a press with nothing to stop stops nothing.
    expect(S.busy).toBe(false);
    const count = made.stops().length;
    made.engine.stop(S);
    expect(made.stops()).toHaveLength(count);
  });

  it("says that the server was started anew also under what was changed by then, and goes on from there when it is asked again", async () => {
    const kept = { id: "m2", role: "assistant", content: "", way: "quick", answer: "a1", answerOf: "question-0001" };
    const state = { state: "done", chatId: "c1", changed: true, interrupted: true, message: kept };
    const made = going([state]);
    const S: any = made.engine.session("all", "all", null);
    const sent = made.engine.send(S, "Add milk, and look up when the pool opens", quick);
    await said(S);
    made.one.breaks();
    await sent;
    expect(S.messages[1]).toMatchObject({ content: "", answer: "a1", answerOf: "question-0001", error: "Restarted. What was changed stays.", broke: true, pending: false });
    // Stopped, it was no Stop that came too late: the answer was never finished.
    const cutOff = going([writing, state]);
    const T: any = cutOff.engine.session("all", "all", null);
    const asked = cutOff.engine.send(T, "Add milk, and look up when the pool opens", quick);
    await said(T);
    cutOff.engine.stop(T);
    cutOff.one.aborts();
    await asked;
    expect(T.messages[1]).toMatchObject({ answer: "a1", stopped: true, error: null });
    expect(T.messages[1]).not.toHaveProperty("late");
  });

  it("never denies what it had changed when its conversation is deleted in another window", async () => {
    const gone = refused(404, "not_found", "This question didn't reach the server.");
    const changes = [{ proposal: { id: "p1", status: "applied", undo: "ready" } }];
    const changing = `${begun}${event({ type: "changes", answer: "a1", changes })}`;
    const cutAfter = (text: string) => {
      let fail = (_e: unknown) => {};
      const body = new ReadableStream({ start: (c) => (c.enqueue(enc.encode(text)), void (fail = (e) => c.error(e))) });
      return { body, breaks: () => fail(new TypeError("network error")) };
    };
    const consent = { kind: "web", of: "question-0001", host: "search.example.org", queries: ["pool"], pages: [] };
    const waiting = { id: "m2", role: "assistant", content: "", way: "quick", v: 2, consent };
    const lost = { answer: "a1", changes, error: "Broken off. What was changed stays.", pending: false, lost: false };
    // A question of its own; one after a card; and the answer to the card itself.
    for (const [messages, asks] of [
      [[], (engine: any, S: any) => engine.send(S, "Add milk, and look up when the pool opens", quick)],
      [[question, waiting], (engine: any, S: any) => engine.send(S, "Add milk", quick)],
      [[question, waiting], (engine: any, S: any) => engine.consent(S, "chat")],
    ] as const) {
      const one = cutAfter(changing);
      const made = going([gone], { stream: () => one, chat: () => ({ chat: { id: "c1", title: "Pool", busy: false }, messages }) });
      const S: any = await made.engine.open("all", "all", null, "c1");
      const sent = asks(made.engine, S);
      await vi.waitFor(() => expect(S.messages.at(-1).answer).toBe("a1"));
      one.breaks();
      expect(await sent).toEqual({ ok: true });
      expect(S.messages.at(-1)).toMatchObject(lost);
      expect(S.messages.at(-1)).not.toHaveProperty("unsent");
      expect(S.notice).toBeNull();
    }
  });

  it("doesn't say that something was changed when its change only waits for a press, or was so already", async () => {
    const [waits, so] = [{ status: "open", undo: null }, { status: "applied", undo: null }];
    const gone = refused(404, "not_found", "This question didn't reach the server.");
    const told = (more: object) => ({ state: "done", chatId: "c1", changed: false, message: { id: "m2", role: "assistant", content: "", way: "quick", answer: "a1", ...more }, ...more });
    for (const proposal of [waits, so]) {
      for (const [state, error] of [
        [told({ interrupted: true }), "Restarted. Nothing was changed."],
        [gone, "Broken off. Nothing was changed."],
      ] as const) {
        const changes = [{ proposal: { id: "p1", ...proposal } }];
        let breaks = () => {};
        const body = new ReadableStream({
          start(c) {
            c.enqueue(enc.encode(`${begun}${event({ type: "changes", answer: "a1", changes })}`));
            breaks = () => c.error(new TypeError("network error"));
          },
        });
        const made = going([state], { stream: () => ({ body }) });
        const S: any = made.engine.session("all", "all", null);
        const sent = made.engine.send(S, "Add milk, and look up when the pool opens", quick);
        await vi.waitFor(() => expect(S.messages.at(-1).answer).toBe("a1"));
        breaks();
        await sent;
        expect(S.messages.at(-1)).toMatchObject({ answer: "a1", error, pending: false });
      }
    }
  });

  it("says that the connection broke where the answer ended with it, as when too many go on already", async () => {
    const made = going([{ state: "nothing", chatId: "c1", changed: false, left: true, message: { role: "assistant", content: "It opens", way: "quick", v: 2, stopped: true } }]);
    const S: any = made.engine.session("all", "all", null);
    const sent = made.engine.send(S, "When does the pool open?", quick);
    await said(S);
    made.one.breaks();
    await sent;
    expect(S.messages[1]).toMatchObject({ content: "It opens", error: "Broken off. Nothing was changed.", broke: true });
    expect(S.messages[1]).not.toHaveProperty("stopped");
  });

  it("says why it failed by itself after it was left, and that the server was started anew in the middle of it", async () => {
    for (const [state, error] of [
      [{ state: "nothing", chatId: "c1", changed: false, message: { role: "assistant", content: "It opens", way: "quick", v: 2, error: "It took too long." } }, "It took too long."],
      [{ state: "nothing", chatId: "c1", changed: false, message: null, interrupted: true }, "Restarted. Nothing was changed."],
      [{ state: "nothing", chatId: "c1", changed: true, message: null, interrupted: true }, "Restarted. What was changed stays."],
    ] as const) {
      const made = going([state]);
      const S: any = made.engine.session("all", "all", null);
      const sent = made.engine.send(S, "When does the pool open?", quick);
      await said(S);
      made.one.breaks();
      await sent;
      expect(S.messages[1]).toMatchObject({ error, pending: false, askId: made.streams[0]!.init.body.askId });
    }
  });

  it("notes the question for the next start of the app while it is being answered, by its ids alone", async () => {
    const made = going([whole]);
    const S: any = made.engine.session("page:p1", "page", "p1");
    const sent = made.engine.send(S, "When does the pool open?", quick);
    await said(S);
    expect(made.store.noted).toEqual({ askId: made.streams[0]!.init.body.askId, chatId: "c1", key: "page:p1", scope: "page", pageId: "p1", at: expect.any(Number) });
    made.one.breaks();
    await sent;
    expect(made.store.noted).toBeNull();
    // Nothing to come back to where conversations aren't kept.
    const loose = going([whole], { info: { ...STAYS, chats: { ...STAYS.chats, keep: false } } });
    const asked = loose.engine.send(loose.engine.session("all", "all", null), "When does the pool open?", quick);
    await vi.waitFor(() => expect(loose.streams).toHaveLength(1));
    loose.one.breaks();
    await asked;
    expect(loose.store.all.filter(Boolean)).toEqual([]);
  });

  it("is found by the next start of the app: watched while it is written, and counted as not seen", async () => {
    vi.useFakeTimers();
    const noted = { askId: "question-0001", chatId: "c1", key: "page:p1", scope: "page", pageId: "p1", at: Date.now() - 60_000 };
    let busy = true;
    const chat = () => ({ chat: { id: "c1", title: "Pool", busy }, messages: busy ? [question] : [question, whole.message] });
    const made = going([whole], { noted, chat });
    await made.engine.comeBack();
    const S: any = made.engine.peek("page:p1");
    expect(S).toMatchObject({ chatId: "c1", busy: true, scope: "page", pageId: "p1" });
    // Closed once more in the meantime, it would still be found.
    expect(made.store.noted).toEqual(noted);
    expect(made.engine.unseen()).toEqual([]);
    busy = false;
    // In sight again: no waiting for the next look.
    made.engine.wake();
    await vi.advanceTimersByTimeAsync(1);
    expect(S).toMatchObject({ busy: false });
    expect(S.messages).toHaveLength(2);
    expect([made.store.noted, made.engine.unseen().map((c: any) => c.id)]).toEqual([null, ["c1"]]);
    await vi.advanceTimersByTimeAsync(20_000);
    // The conversation twice, and what became of the question.
    expect(made.calls.map((c) => c.path)).toEqual(["/chats/c1", "/chats/c1", "/asks/question-0001"]);

    // Over by then: it is there at once.
    const over = going([whole], { noted: { ...noted }, chat });
    await over.engine.comeBack();
    expect([over.store.noted, over.engine.unseen().map((c: any) => c.id)]).toEqual([null, ["c1"]]);
  });

  it("announces no answer after a reload to a question that never reached the server, and says that it was lost", async () => {
    const noted = () => ({ askId: "question-0002", chatId: "c1", key: "all", scope: "all", pageId: null, at: Date.now() - 60_000 });
    const unknown = refused(404, "not_found", "This question didn't reach the server.");
    // With earlier messages, and in a conversation that was made for the question.
    for (const messages of [[question, whole.message], []]) {
      const made = going([unknown], { noted: noted(), chat: () => ({ chat: { id: "c1", title: "Pool", busy: false }, messages }) });
      await made.engine.comeBack();
      expect([made.store.noted, made.engine.unseen(), made.ended]).toEqual([null, [], []]);
      expect(made.engine.peek("all")).toMatchObject({ busy: false, notice: { kind: "error", text: "Broken off. Nothing was changed." } });
      expect(made.engine.peek("all").messages).toHaveLength(messages.length);
    }
    // Not known for sure: a proxy's answer, or none. The next start asks again.
    for (const error of [refused(0, "offline", "You're offline."), refused(404, "error", "Not found"), refused(502, "error", "Bad gateway")]) {
      const made = going([error], { noted: noted(), chat: () => ({ chat: { id: "c1", title: "Pool", busy: false }, messages: [question, whole.message] }) });
      await made.engine.comeBack();
      expect([made.store.noted, made.engine.unseen()]).toEqual([expect.objectContaining({ askId: "question-0002" }), []]);
      expect(made.engine.peek("all").notice).toBeNull();
    }
    // Only being made ready there, before its conversation says so: waited for, and announced once it came.
    vi.useFakeTimers();
    let messages: unknown[] = [question, whole.message];
    const early = going([writing, whole], { noted: noted(), chat: () => ({ chat: { id: "c1", title: "Pool", busy: false }, messages }) });
    await early.engine.comeBack();
    expect([early.engine.peek("all").busy, early.store.noted?.askId, early.engine.unseen()]).toEqual([true, "question-0002", []]);
    messages = [...messages, question, whole.message];
    await vi.advanceTimersByTimeAsync(3000);
    expect([early.engine.peek("all").busy, early.store.noted, early.engine.unseen()]).toEqual([false, null, [expect.objectContaining({ id: "c1" })]]);
    vi.useRealTimers();
    // Asked something else meanwhile: that one's note stays.
    const next = { ...noted(), askId: "question-0003" };
    const made = going([() => { made.store.noted = next; throw unknown; }], { noted: noted(), chat: () => ({ chat: { id: "c1", title: "Pool", busy: false }, messages: [question, whole.message] }) });
    await made.engine.comeBack();
    expect([made.store.noted, made.engine.peek("all").notice]).toEqual([next, null]);
  });

  it("says after a reload that the server was started anew, and opens nothing of an old question or one that is no longer the person's", async () => {
    const noted = () => ({ askId: "question-0001", chatId: "c1", key: "all", scope: "all", pageId: null, at: Date.now() - 60_000 });
    const lost = going([{ state: "nothing", chatId: "c1", changed: false, message: null, interrupted: true }], { noted: noted(), chat: () => ({ chat: { id: "c1", title: "Pool", busy: false }, messages: [question] }) });
    await lost.engine.comeBack();
    expect(lost.engine.peek("all")).toMatchObject({ busy: false, messages: [{ role: "user" }, { role: "assistant", askId: "question-0001", error: "Restarted. Nothing was changed." }] });

    const gone = going([whole], { noted: noted(), chat: () => { throw refused(404, "not_found", "No such conversation."); } });
    await gone.engine.comeBack();
    expect([gone.engine.peek("all"), gone.store.noted, gone.engine.unseen()]).toEqual([null, null, []]);
    // Not reached: it is looked for once more at the next start.
    const away = going([whole], { noted: noted(), chat: () => { throw refused(0, "offline", "You're offline."); } });
    await away.engine.comeBack();
    expect([away.engine.peek("all"), away.store.noted]).toEqual([null, expect.objectContaining({ chatId: "c1" })]);
    const old = going([whole], { noted: { ...noted(), at: Date.now() - 3_700_000 } });
    await old.engine.comeBack();
    expect([old.calls, old.store.noted]).toEqual([[], null]);
  });

  it("holds a conversation another window writes in until it is stopped or over, also when that is only known by a question refused", async () => {
    vi.useFakeTimers();
    let busy = false;
    let messages: unknown[] = [];
    const made = going([whole], {
      chat: () => ({ chat: { id: "c1", title: "Pool", busy }, messages }),
      stream: () => {
        throw refused(409, "chat_busy", "An answer is still being written.");
      },
    });
    const S: any = await made.engine.open("all", "all", null, "c1");
    // Another window has asked something in it since.
    [busy, messages] = [true, [question]];
    expect(await made.engine.send(S, "And on Sundays?", quick)).toEqual({ ok: false, restore: true });
    expect(S).toMatchObject({ busy: true, notice: { kind: "busy" }, chatId: "c1" });
    await vi.advanceTimersByTimeAsync(3000);
    expect(S).toMatchObject({ busy: true, messages: [{ role: "user", content: question.content }] });
    [busy, messages] = [false, [question, { ...whole.message, stopped: true }]];
    await made.engine.stopThere(S);
    expect(made.stops()).toEqual([{ chatId: "c1" }]);
    await vi.advanceTimersByTimeAsync(300);
    expect(S).toMatchObject({ busy: false, notice: null, messages: [{ role: "user" }, { stopped: true }] });
  });
});

describe("a conversation not kept", () => {
  it("sends the turns again with each question, as before", async () => {
    const { engine, calls, streams } = engineWith({
      info: { chats: { keep: false }, efforts: ["default"] },
      stream: (path) => (path === "/ask" ? answer(head({ sources: [{ n: 1, id: "p", title: "P" }], help: [] }), "Yes [1].") : answer("It is there.")),
    });
    const page = engine.session("page:p1", "page", "p1");
    await engine.send(page, "Where?", { title: "Notes", text: "Body" });
    await engine.send(page, "Really?", { title: "Notes", text: "Body" });
    expect(calls).toEqual([]);
    expect(streams[0]).toMatchObject({ path: "/chat", init: { body: { pageId: "p1", title: "Notes", text: "Body", messages: [{ role: "user", content: "Where?" }], effort: "default" } } });
    expect(streams[1]!.init.body.messages).toEqual([
      { role: "user", content: "Where?" },
      { role: "assistant", content: "It is there." },
      { role: "user", content: "Really?" },
    ]);
    expect(page.chatId).toBeNull();
    const all = engine.session("all", "all", null);
    await engine.send(all, "Tasks?");
    expect(streams[2]).toMatchObject({ path: "/ask", init: { body: { messages: [{ role: "user", content: "Tasks?" }] } } });
    expect(all.messages[1]).toMatchObject({ content: "Yes [1].", sources: [{ n: 1, id: "p", title: "P" }] });
  });

  it("does not send a question twice that was asked again after a stop or an error", async () => {
    let n = 0;
    const { engine, streams } = engineWith({
      info: { chats: { keep: false }, efforts: ["default"] },
      stream: () => {
        n++;
        return answer(n === 1 ? `Half${ERROR_MARK}The service stopped.` : "Whole.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "Where?", { title: "T", text: "B" });
    expect(S.messages[1]).toMatchObject({ content: "Half", error: "The service stopped." });
    await engine.send(S, "Where?", { title: "T", text: "B" });
    expect(streams[1]!.init.body.messages).toEqual([{ role: "user", content: "Where?" }]);
    await engine.send(S, "Then?", { title: "T", text: "B" });
    expect(streams[2]!.init.body.messages).toEqual([
      { role: "user", content: "Where?" },
      { role: "assistant", content: "Whole." },
      { role: "user", content: "Then?" },
    ]);
  });

  it("shows a refusal of the service and puts the question back", async () => {
    const { engine } = engineWith({
      info: { chats: { keep: false }, efforts: ["default"] },
      stream: () => {
        throw refused(502, "provider_down", "The service is down.");
      },
    });
    const S = engine.session("page:p1", "page", "p1");
    expect(await engine.send(S, "Q", { title: "T", text: "B" })).toEqual({ ok: false, restore: true });
    expect(S.messages).toEqual([]);
    expect(S.notice).toEqual({ kind: "error", text: "The service is down." });
  });
});

describe("the conversations opened, changed and deleted", () => {
  it("opens one from the server, with its effort when the server still offers it", async () => {
    const chat = { id: "c7", title: "Plan", effort: "fast", busy: false, count: 2 };
    const { engine, calls } = engineWith({
      api: () => ({ chat, messages: [{ id: "m1", role: "user", content: "Q" }, { id: "m2", role: "assistant", content: "A", sources: [{ n: 1, title: "Gone", gone: true }] }] }),
    });
    const S = await engine.open("all", "all", null, "c7");
    expect(calls[0]!.path).toBe("/chats/c7");
    expect(S).toMatchObject({ chatId: "c7", title: "Plan", effort: "fast", loading: false, busy: false, scope: "all" });
    expect(S.messages).toHaveLength(2);
    expect(engine.session("all", "all", null)).toBe(S);
    // A chat made with an effort the server no longer offers is shown at the standard one.
    const { engine: other } = engineWith({ info: { ...KEPT_INFO, efforts: ["default"] }, api: () => ({ chat, messages: [] }) });
    expect((await other.open("page:p1", "page", "p1", "c7")).effort).toBe("default");
    // A conversation that cannot be opened gives a notice, and no conversation.
    const { engine: lost } = engineWith({
      api: () => {
        throw refused(404, "not_found", "Gone.");
      },
    });
    expect(await lost.open("all", "all", null, "zz")).toMatchObject({ chatId: null, notice: { kind: "gone", text: "Gone." }, loading: false });
  });

  it("looks again at a conversation another window is writing in, until it is done", async () => {
    vi.useFakeTimers();
    let busy = true;
    const { engine, calls, ended } = engineWith({
      api: () => ({
        chat: { id: "c7", title: "Plan", effort: "default", busy },
        messages: busy ? [{ id: "m1", role: "user", content: "Q" }] : [{ id: "m1", role: "user", content: "Q" }, { id: "m2", role: "assistant", content: "A" }],
      }),
    });
    const S = await engine.open("all", "all", null, "c7");
    expect(S.busy).toBe(true);
    // Nothing can be asked meanwhile.
    expect(await engine.send(S, "Q2")).toEqual({ ok: false });
    await vi.advanceTimersByTimeAsync(3000);
    expect(S.busy).toBe(true);
    expect(calls).toHaveLength(2);
    busy = false;
    await vi.advanceTimersByTimeAsync(3000);
    expect(S).toMatchObject({ busy: false });
    expect(S.messages).toHaveLength(2);
    expect(ended).toEqual([S]);
    // No more looking.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(3);
  });

  it("stops looking at a conversation that was replaced", async () => {
    vi.useFakeTimers();
    const { engine, calls } = engineWith({ api: () => ({ chat: { id: "c7", title: "", effort: "default", busy: true }, messages: [] }) });
    const S = await engine.open("all", "all", null, "c7");
    engine.fresh("all");
    expect(S.dead).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toHaveLength(1);
  });

  it("starts a new conversation in place of the old at the standard effort, and says of a question whether another was chosen there", async () => {
    const chats: Record<string, object> = { c1: { effort: "max", effortChosen: true }, c2: { effort: "default" }, c3: { effort: "max" } };
    const { engine, calls, streams } = engineWith({
      info: { ...KEPT_INFO, efforts: ["default", "fast", "thorough", "max"] },
      api: (path) => (path === "/chats" ? { chat: { id: "c9", title: "" } } : { chat: { id: path.slice(7), title: "Plan", ...chats[path.slice(7)], busy: false }, messages: [] }),
      stream: () => answer(head({ chat: { id: "c9", title: "Q" }, sources: [], help: [] }), "A"),
    });
    const spoken = { way: "quick", spoken: true };
    const sent = () => streams.at(-1)!.init.body;
    const S = engine.session("page:p1", "page", "p1");
    await engine.setEffort(S, "max");
    // Not kept yet: nothing to change on the server.
    expect(calls).toEqual([]);
    await engine.send(S, "Q", spoken);
    expect(sent()).toMatchObject({ effort: "max", effortChosen: true, spoken: true });
    const next = engine.fresh("page:p1");
    expect(next).not.toBe(S);
    // "Maximum", chosen one day, isn't what every spoken question waits for from then on.
    expect(next).toMatchObject({ chatId: null, messages: [], effort: "default", scope: "page", pageId: "p1" });
    expect(engine.session("page:p1", "page", "p1")).toBe(next);
    expect(engine.session("all", "all", null).effort).toBe("default");
    await engine.send(next, "Q", spoken);
    expect(sent()).toMatchObject({ effort: "default", spoken: true });
    expect(sent()).not.toHaveProperty("effortChosen");
    // One that is opened again has the effort that was chosen in it.
    const opened = await engine.open("page:p2", "page", "p2", "c1");
    await engine.send(opened, "Q", spoken);
    expect(sent()).toMatchObject({ effort: "max", effortChosen: true });
    // Of one that an earlier version made nobody knows whether it was chosen there: until somebody does, it counts for what is typed alone.
    const old = await engine.open("page:p4", "page", "p4", "c3");
    await engine.send(old, "Q", spoken);
    expect(sent()).toMatchObject({ effort: "max", spoken: true });
    expect(sent()).not.toHaveProperty("effortChosen");
    await engine.setEffort(old, "thorough");
    await engine.send(old, "Q", spoken);
    expect(sent()).toMatchObject({ effort: "thorough", effortChosen: true });
    await engine.setEffort(old, "default");
    await engine.send(old, "Q", spoken);
    expect(sent()).not.toHaveProperty("effortChosen");
    // The effort of a conversation kept on the server is kept there; one that is not known is refused here.
    const other = await engine.open("page:p3", "page", "p3", "c2");
    calls.length = 0;
    await engine.setEffort(other, "max");
    await engine.setEffort(other, "bogus");
    expect(calls).toEqual([{ path: "/chats/c2", init: { method: "PATCH", body: { effort: "max" } } }]);
    expect(other.effort).toBe("max");
  });

  it("starts the conversations again that were deleted, and only those", async () => {
    const { engine } = engineWith();
    const a = engine.session("page:p1", "page", "p1");
    const b = engine.session("page:p2", "page", "p2");
    const loose = engine.session("all", "all", null);
    a.chatId = "c1";
    b.chatId = "c2";
    a.messages = b.messages = loose.messages = [{ role: "user", content: "Q" }];
    const watching = vi.fn();
    a.controller = { abort: watching } as any;
    engine.forget(new Set(["c1"]));
    expect(watching).toHaveBeenCalled();
    expect(engine.session("page:p1", "page", "p1")).not.toBe(a);
    expect(engine.session("page:p1", "page", "p1").messages).toEqual([]);
    expect(engine.session("page:p2", "page", "p2")).toBe(b);
    // All of them: those kept on the server, not the one that never was.
    engine.forget(null);
    expect(engine.session("page:p2", "page", "p2")).not.toBe(b);
    expect(engine.session("all", "all", null)).toBe(loose);
    // A rename shows in the conversation on screen.
    const c = engine.session("page:p3", "page", "p3");
    c.chatId = "c3";
    engine.retitle("c3", "New name");
    expect(c.title).toBe("New name");
  });

  it("keeps the session, its stream and its Stop when a conversation being written in is opened again", async () => {
    const { engine, calls } = engineWith({
      api: (path) => (path === "/chats" ? { chat: { id: "c1", title: "" } } : { chat: { id: "c1", title: "Q", effort: "default", busy: false }, messages: [] }),
      stream: (_path, init) => ({
        body: new ReadableStream({
          start(c) {
            c.enqueue(enc.encode(`${head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] })}Half`));
            init.signal.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
          },
        }),
      }),
    });
    const S = engine.session("page:p1", "page", "p1");
    const sending = engine.send(S, "Q", { title: "T", text: "B" });
    for (let i = 0; i < 20 && !S.messages[1]?.content; i++) await new Promise((r) => setTimeout(r, 5));
    const controller = S.controller;
    expect(S.running).toBe(true);
    const before = calls.length;
    // Opened again from the history (the same key, or the history of another screen): nothing is read, nothing replaced.
    expect(await engine.open("page:p1", "page", "p1", "c1")).toBe(S);
    expect(calls.length).toBe(before);
    expect(engine.peek("page:p1")).toBe(S);
    expect(S).toMatchObject({ running: true, busy: false, dead: false, controller });
    // It can still be stopped from there.
    engine.stop(engine.peek("page:p1"));
    expect(await sending).toEqual({ ok: true });
    expect(S.running).toBe(false);
    // Once it is not being written in, opening reads it again, in a new session.
    const again = await engine.open("page:p1", "page", "p1", "c1");
    expect(again).not.toBe(S);
    expect(S.dead).toBe(true);
  });

  it("moves a conversation being written in to the key it is opened under", async () => {
    const { engine, calls } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: (_path, init) => ({
        body: new ReadableStream({
          start(c) {
            c.enqueue(enc.encode(`${head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] })}Half`));
            init.signal.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
          },
        }),
      }),
    });
    const S = engine.session("page:p1", "page", "p1");
    const sending = engine.send(S, "Q", { title: "T", text: "B" });
    for (let i = 0; i < 20 && !S.messages[1]?.content; i++) await new Promise((r) => setTimeout(r, 5));
    const before = calls.length;
    expect(await engine.open("page:p2", "page", "p2", "c1")).toBe(S);
    expect(calls.length).toBe(before);
    expect(engine.peek("page:p1")).toBeNull();
    expect(engine.peek("page:p2")).toBe(S);
    expect(S).toMatchObject({ key: "page:p2", pageId: "p2", running: true });
    engine.stop(S);
    await sending;
  });

  it("shows a conversation kept earlier but does not continue it once conversations are not kept", async () => {
    const info = { chats: { keep: false, max: 500, maxMessages: 200, days: 0 }, efforts: ["default"] };
    const { engine, streams } = engineWith({
      info,
      api: () => ({ chat: { id: "c7", title: "Plan", effort: "default", busy: false }, messages: [{ id: "m1", role: "user", content: "Q" }, { id: "m2", role: "assistant", content: "A" }] }),
      stream: () => answer("Fine."),
    });
    const S = await engine.open("all", "all", null, "c7");
    expect(S.messages).toHaveLength(2);
    expect(S.notice).toBeNull();
    expect(engine.isReadOnly(S)).toBe(true);
    expect(await engine.send(S, "More", {})).toEqual({ ok: false });
    expect(streams).toHaveLength(0);
    expect(S.messages).toHaveLength(2);
    // A new conversation is not read-only: without kept conversations it is the one of the stateless path.
    const fresh = engine.fresh("all")!;
    expect(engine.isReadOnly(fresh)).toBe(false);
    expect(engine.isReadOnly(S)).toBe(true);
  });

  it("draws again when /info has answered, after an answer", async () => {
    let usage = 0;
    const { engine } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: () => answer(head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] }), "A"),
      refresh: async () => {
        await new Promise((r) => setTimeout(r, 5));
        usage++;
      },
    });
    let seen = -1;
    engine.subscribe(() => void (seen = usage));
    await engine.send(engine.session("page:p1", "page", "p1"), "Q", { title: "T", text: "B" });
    expect(usage).toBe(0);
    await new Promise((r) => setTimeout(r, 30));
    expect(usage).toBe(1);
    expect(seen).toBe(1);
  });

  it("remembers an answer nobody saw come until its conversation is on screen", async () => {
    let n = 0;
    const { engine } = engineWith({
      api: (path, init) => (init?.method === "POST" ? { chat: { id: `c${++n}`, title: "" } } : { chat: { id: path.split("/").pop(), title: "Kept", effort: "default" }, messages: [] }),
      stream: () => answer(`${head({ chat: { id: "c1", title: "Budget" } })}Fine.`),
    });
    const a = engine.session("page:p1", "page", "p1");
    const b = engine.session("page:p2", "page", "p2");
    // Seen as it comes.
    engine.show(a);
    await engine.send(a, "One");
    expect(engine.unseen()).toEqual([]);
    // The chat shows another conversation, then is closed.
    engine.show(b);
    await engine.send(a, "Two");
    engine.show(null);
    await engine.send(b, "Three");
    expect(engine.unseen()).toMatchObject([
      { session: a, id: "c1", scope: "page", pageId: "p1", title: "Budget", live: true },
      { session: b, id: "c2", pageId: "p2" },
    ]);
    // Opening the chat on something else leaves them as they are.
    expect(engine.show(engine.session("all", "all", null))).toBe(false);
    expect(engine.unseen()).toHaveLength(2);
    expect(engine.show(a)).toBe(true);
    expect(engine.unseen().map((c: any) => c.id)).toEqual(["c2"]);

    // Opened from the history, in a session of its own: the same conversation.
    await engine.open("page:p2", "page", "p2", "c2");
    expect(engine.unseen()).toMatchObject([{ id: "c2", live: false }]);
    expect(engine.show(engine.peek("page:p2"))).toBe(true);
    expect(engine.unseen()).toEqual([]);
  });

  it("forgets the answer of a conversation that is deleted, also while it is being written", async () => {
    let end = () => {};
    const { engine } = engineWith({
      api: () => ({ chat: { id: "c1", title: "" } }),
      stream: (_path, init) =>
        new Promise((resolve, reject) => {
          end = () => resolve(answer(`${head({})}Fine.`));
          init.signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    });
    const S = engine.session("page:p1", "page", "p1");
    const first = engine.send(S, "One");
    await vi.waitFor(() => expect(S.controller).toBeTruthy());
    end();
    await first;
    expect(engine.unseen()).toHaveLength(1);
    engine.forget(new Set(["c1"]));
    expect(engine.unseen()).toEqual([]);

    const again = engine.session("page:p1", "page", "p1");
    const second = engine.send(again, "Two");
    await vi.waitFor(() => expect(again.controller).toBeTruthy());
    engine.forget(null);
    await second;
    expect(engine.unseen()).toEqual([]);
  });

  it("adds the time to wait to the error the server kept as the answer", async () => {
    const kept = [
      { id: "m1", role: "user", content: "Q" },
      { id: "m2", role: "assistant", content: "", error: "No more requests." },
    ];
    const { engine } = engineWith({
      api: (_path, init) => (init?.method === "POST" ? { chat: { id: "c1", title: "" } } : { chat: { id: "c1", title: "Q" }, messages: kept }),
      stream: () => Promise.reject(refused(502, "provider_rate_limited", "No more requests.", { kind: "rate_limited", retryAfter: 20 })),
      describe: (e) => `${e.message} Wait ${waitOf(e)}.`,
    });
    const S = engine.session("page:p1", "page", "p1");
    await engine.send(S, "Q");
    expect(S.messages.at(-1)).toMatchObject({ error: "No more requests. Wait 20." });
  });

  it("tells those who look when something changes", async () => {
    const { engine } = engineWith({ api: () => ({ chat: { id: "c1", title: "" } }), stream: () => answer(head({ chat: { id: "c1", title: "Q" }, sources: [], help: [] }), "A") });
    let seen = engine.version();
    const versions: number[] = [];
    const off = engine.subscribe(() => versions.push(engine.version()));
    await engine.send(engine.session("page:p1", "page", "p1"), "Q", { title: "T", text: "B" });
    off();
    expect(versions.length).toBeGreaterThan(3);
    expect(versions.every((v, i) => v > (versions[i - 1] ?? seen))).toBe(true);
    seen = engine.version();
    engine.touch();
    expect(engine.version()).toBe(seen + 1);
    expect(versions).not.toContain(engine.version());
  });
});

describe("the chat on a touch screen", () => {
  it("has buttons large enough for a finger everywhere, also where the screen is wide", () => {
    const css = CSS as string;
    const from = css.indexOf("@media (hover: none) and (pointer: coarse) {");
    const touch = css.slice(from, css.indexOf("\n}", from));
    // The header, the history, the notices, the suggestions, what to ask about.
    for (const selector of [".ai-panel-wrap .ai-btn", ".ai-chip", ".ai-hmain", ".ai-scope-tabs button", ".ai-bar .ai-select"]) expect(touch, selector).toMatch(new RegExp(`^ {2}[^{]*${selector.replaceAll(".", "\\.")}[,\\s][^{]*\\{[^}]*min-height: 44px;`, "m"));
    expect(touch).toMatch(/\.ai-panel-wrap \.ai-btn \{[^}]*min-width: 44px;/);
    // The buttons of the header stay in one row beside the title: as icons where the window is narrow.
    expect(touch).toMatch(/@container \(max-width: 519px\) \{ \.ai-bar \.ai-bar-icon \{ display: block; \} \.ai-bar \.ai-bar-label \{ display: none; \} \.ai-bar-name \{[^}]*clip: rect\(0, 0, 0, 0\);[^}]*\} \}/);
  });

  it("has buttons large enough for a finger beside the field and under an answer", () => {
    const css = CSS as string;
    const from = css.indexOf("@media (hover: none) and (pointer: coarse) {");
    const touch = css.slice(from, css.indexOf("\n}", from));
    for (const selector of [".ai-chat-form > .ai-btn", ".ai-msg-tools .ai-btn"]) expect(touch).toContain(`${selector} { min-width: 44px; min-height: 44px; }`);
  });
});

describe("the chat on a phone", () => {
  /** The rules inside the last block for narrow screens, which comes after the rules it changes. */
  const phoneRules = () => {
    const css = CSS as string;
    const from = css.lastIndexOf("@media (max-width: 640px) {");
    const rules = new Map<string, string>();
    for (const [, selector, body] of css.slice(css.indexOf("{", from) + 1, css.indexOf("\n}", from)).matchAll(/^ {2}([^/\s][^{]*) \{ ([^}]*) \}$/gm))
      rules.set(selector!, body!);
    return rules;
  };

  it("keeps the header in one row, its title cut and its controls large enough for a finger", () => {
    const rules = phoneRules();
    expect(rules.get(".ai-bar")).toContain("flex-wrap: nowrap;");
    expect(rules.get(".ai-bar > *")).toContain("flex: none;");
    expect(rules.get(".ai-bar > .ai-bar-title")).toMatch(/flex: 1; min-width: 0;/);
    // The title is cut with an ellipsis at every width.
    expect(CSS).toMatch(/^\.ai-bar-title \{[^}]*text-overflow: ellipsis/m);
    for (const selector of [".ai-bar .ai-btn", ".ai-chat-form > .ai-btn"]) expect(rules.get(selector)).toMatch(/min-width: 44px;.*min-height: 44px;/);
    expect(rules.get(".ai-bar .ai-select")).toContain("min-height: 44px;");
    // Icons, whose names are read out: the names themselves would leave the title three letters.
    expect(rules.get(".ai-bar .ai-bar-icon")).toContain("display: block;");
    expect(rules.get(".ai-bar .ai-bar-label")).toContain("display: none;");
    // The menu of the thinking effort keeps its name for who can't see it.
    expect(rules.get(".ai-bar-name")).toMatch(/position: absolute;.*clip: rect\(0, 0, 0, 0\);/);
  });

  it("puts what to ask about at the field, and lets the field grow to five lines of 16 px", () => {
    const rules = phoneRules();
    // Nothing chooses how to answer any more: only what to ask about stands above the field, large enough for a finger.
    expect(CSS).toMatch(/^\.ai-chat-scope \.ai-scope \{ padding: 0; \}$/m);
    expect(CSS).not.toMatch(/ai-mode-row|ai-chat-mode/);
    expect(rules.get(".ai-chat-scope button")).toContain("min-height: 44px;");
    const field = rules.get(".ai-chat-form textarea")!;
    expect(field).toContain("font-size: 16px;");
    // Five lines of 1.5 em, with 9 px of padding and 1 px of border above and below.
    expect(field).toContain("line-height: 1.5; padding: 9px 10px;");
    expect(field).toContain("max-height: calc(5 * 1.5em + 20px);");
  });

  it("has the same texts in each of its languages", () => {
    const keys = (table: Record<string, unknown>, at = ""): string[] =>
      Object.entries(table).flatMap(([key, value]) => (value && typeof value === "object" ? keys(value as Record<string, unknown>, `${at}${key}.`) : [`${at}${key}`]));
    const tables = TEXTS as Record<string, Record<string, unknown>>;
    expect(Object.keys(tables).sort()).toEqual(["ar", "de", "en", "es", "fr", "it", "tr"]);
    for (const [language, table] of Object.entries(tables)) expect(keys(table).sort(), language).toEqual(keys(tables.en!).sort());
    expect(keys(tables.en!)).toContain("noteAbout");
  });

  it("words the card of a web lookup so that reading its buttons aloud answers it, and its example so that it needs no card", () => {
    for (const [language, table] of Object.entries(TEXTS as Record<string, Record<string, string>>)) {
      // Said as they stand on the card: a yes for the conversation, and a no. "Always" needs a press to be more than that.
      expect([table.yes, table.always, table.no].map((word) => consentWords(word!)), language).toEqual(["yes", "yes", "no"]);
      // The example names the web, which is the person's own yes for that answer.
      expect(namesTheWeb(table.w1!), language).toBe(true);
      // The words of a search stand between marks of their own, and the service they go to is named.
      expect(table.consentGoes, language).toContain("{host}");
      expect(table.lookWeb, language).toMatch(/[«“„]\s?\{words\}\s?[»”“]/);
    }
  });
});

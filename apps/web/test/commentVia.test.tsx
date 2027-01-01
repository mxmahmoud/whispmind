import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A comment that an app or agent wrote with somebody's token says so beside that person's name.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { t, type CommentThread } from "@whispmind/shared";
import { CommentsPanel } from "../src/comments/CommentsPanel";
import { propsOf } from "./fakeDom";
import { drawApp, find, pass, setup, teardown } from "./liveStandIn";

const comment = (id: string, agent: string | null) => ({ id, authorId: "mia", authorName: "Mia Berger", authorAvatarUrl: null, body: "Changed to eleven.", createdAt: "2027-01-04T09:00:00.000Z", editedAt: null, agent });
const thread: CommentThread = { id: "th", pageId: "p", anchor: null, quote: "", resolvedAt: null, resolvedByName: null, resolvedByAgent: null, comments: [comment("a", null), comment("b", "Claude")] };

beforeEach(() => {
  setup();
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init?: object) =>
    url.startsWith("/api/pages/p/comments") ? new Response(JSON.stringify({ threads: [thread], people: {} }), { headers: { "content-type": "application/json" } }) : others(url, init),
  );
});
afterEach(teardown);

it("names the app or agent that resolved a thread beside the person", async () => {
  Object.assign(thread, { resolvedAt: "2027-01-04T10:00:00.000Z", resolvedByName: "Mia Berger", resolvedByAgent: "Claude" });
  try {
    await drawApp(<CommentsPanel pageId="p" canComment={false} active="th" onActive={() => {}} draft={null} onDraftDone={() => {}} onClose={() => {}} />, "/page/p");
    await pass(100);
    expect(find("[data-thread-resolved]")?.textContent).toBe(`${t("comments.resolvedBy", { name: "Mia Berger" })} ${t("history.agent", { name: "Claude" })}`);
  } finally {
    Object.assign(thread, { resolvedAt: null, resolvedByName: null, resolvedByAgent: null });
  }
});

it("names the app or agent it was written with, and nothing for one written in the app", async () => {
  await drawApp(<CommentsPanel pageId="p" canComment={false} active={null} onActive={() => {}} draft={null} onDraftDone={() => {}} onClose={() => {}} />, "/page/p");
  await pass(100);
  const marks = (id: string) => find(`[data-comment='${id}']`)!.querySelectorAll("[data-comment-agent]");
  expect(marks("a")).toEqual([]);
  expect(marks("b").map((mark) => [mark.textContent, propsOf(mark).title])).toEqual([[t("history.agent", { name: "Claude" }), t("comments.agentHint")]]);
});

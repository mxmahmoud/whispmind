import { describe, expect, it } from "vitest";
import { calloutEmoji, leadingEmoji } from "@whispmind/shared";
import type { ProseMirrorNode } from "../src/collab.js";
import { toMarkdown } from "../src/markdown.js";
import { parseMarkdown } from "../src/markdown-in.js";
import { parseHtml } from "../src/html-in.js";

const links = { file: () => null, page: () => null };
const text = (s: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: s }] });
const callout = (emoji: unknown): ProseMirrorNode => ({ type: "doc", content: [{ type: "callout", attrs: { emoji }, content: [text("Take a coat")] }] });
const exported = (emoji: unknown) => toMarkdown(callout(emoji), links).trim();
const imported = (markdown: string) => parseMarkdown(markdown, {}).content![0]!;

describe("the icon of a callout as text", () => {
  it("is its emoji, nothing without one, and the usual emoji for an image or a drawing that isn't there", () => {
    expect(["🔥", "", "icon:5f0c", "lucide:star", undefined, null, 7].map(calloutEmoji)).toEqual(["🔥", "", "💡", "💡", "💡", "💡", "💡"]);
  });

  it("goes into the Markdown of the page, which the assistant reads too", () => {
    expect(exported("🔥")).toBe("> 🔥 Take a coat");
    expect(exported("")).toBe("> Take a coat");
    expect(exported("icon:5f0c")).toBe("> 💡 Take a coat");
    expect(exported("lucide:star")).toBe("> 💡 Take a coat");
  });

  // What the picker offers: also flags and digits, which are made of several signs.
  it.each(["🔥", "⚠️", "👩🏽‍🚀", "❤️‍🔥", "🇮🇹", "🏴󠁧󠁢󠁳󠁣󠁴󠁿", "1️⃣", "#️⃣", "👨‍👩‍👧‍👦"])("comes back from an export (%s)", (emoji) => {
    expect(leadingEmoji(`${emoji} x`)).toBe(emoji);
    expect(imported(exported(emoji))).toEqual({ type: "callout", attrs: { emoji }, content: [text("Take a coat")] });
    const html = parseHtml(`<figure class="callout"><div><span class="icon">${emoji}</span></div><div>Take a coat</div></figure>`);
    expect(JSON.stringify(html)).toContain(JSON.stringify({ emoji }));
  });

  it("isn't found in a quote that begins with a word, a number or a sign", () => {
    for (const line of ["Take a coat", "1 coat", "# coat", "5 of 6", "🔥hot"]) expect(imported(`> ${line}`).type, line).toBe("blockquote");
  });
});

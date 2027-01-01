import { describe, expect, it } from "vitest";
import type { ProseMirrorNode } from "../src/collab.js";
import { parseHtml } from "../src/html-in.js";
import { parseMarkdown } from "../src/markdown-in.js";
import { toMarkdown } from "../src/markdown.js";
import { blocksToDoc } from "../src/notion/blocks.js";

// A fourth level of headings: kept as it comes in and goes out, where it became a third one.

const levels = (doc: ProseMirrorNode) => (doc.content ?? []).filter((n) => n.type === "heading").map((n) => n.attrs?.level);

describe("a heading of the fourth level", () => {
  it("is kept from Markdown, and deeper ones become one", () => {
    expect(levels(parseMarkdown("# a\n\n### b\n\n#### c\n\n##### d\n\n###### e"))).toEqual([1, 3, 4, 4, 4]);
  });

  it("is kept from HTML", () => {
    expect(levels(parseHtml("<title>Page</title><h3>a</h3><h4>b</h4><h6>c</h6>").doc)).toEqual([3, 4, 4]);
  });

  it("is kept from Notion, folded too", async () => {
    const block = (id: string, data: object) => ({ object: "block", id, type: "heading_4", has_children: false, heading_4: { rich_text: [{ type: "text", text: { content: id }, plain_text: id }], ...data } }) as never;
    const doc = await blocksToDoc([block("a", {}), block("b", { is_toggleable: true })], { pageFor: () => null, saveFile: async () => null, note: () => {} });
    expect(doc.content!.map((n) => [n.type, n.attrs?.level])).toEqual([["heading", 4], ["details", 4]]);
  });

  it("goes out as it came in", () => {
    const text = "#### Opening hours";
    expect(toMarkdown(parseMarkdown(text), { file: () => null, page: () => null }).trim()).toBe(text);
  });
});

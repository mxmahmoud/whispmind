import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { nestedHandles, wholeBlocks } from "../src/editor/handleTargets";

const block = (name: string, content: string, group?: string) => TiptapNode.create({ name, content, ...(group ? { group } : {}) });
const schema = getSchema([StarterKit, block("callout", "block+", "block"), block("nestedBlock", "block+", "block"), block("details", "detailsSummary detailsContent", "block"), block("detailsSummary", "text*"), block("detailsContent", "block+")]);
const p = (text: string) => schema.node("paragraph", null, [schema.text(text)]);
const of = (type: string, ...content: Node[]) => schema.node(type, null, content);

/** Which blocks of the page have a handle of their own, by their text. */
function handles(...blocks: Node[]): string[] {
  const found: string[] = [];
  schema.node("doc", null, blocks).descendants((node, _pos, parent, index) => {
    if (!node.isBlock) return;
    const taken = wholeBlocks.evaluate({ node, parent, index, isFirst: index === 0 } as Parameters<typeof wholeBlocks.evaluate>[0]);
    if (!taken) found.push(`${node.type.name}: ${node.textContent}`);
  });
  return found;
}

describe("the handle beside the first line of a block that holds others", () => {
  it.each(["callout", "blockquote", "nestedBlock"])("is that of the whole block in a %s, and the blocks after it keep theirs", (type) => {
    expect(handles(p("a"), of(type, p("b"), p("c")))).toEqual(["paragraph: a", `${type}: bc`, "paragraph: c"]);
  });

  it("is that of the toggle beside its title, and the blocks in it keep theirs", () => {
    const toggle = of("details", schema.node("detailsSummary", null, [schema.text("t")]), of("detailsContent", p("b"), p("c")));
    expect(handles(toggle)).toEqual(["details: tbc", "paragraph: b", "paragraph: c"]);
  });
});

describe("the edge where the handle prefers the block around", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the one it stands at, in the language that is known once an editor opens", () => {
    expect(nestedHandles().edgeDetection).toBe("left");
    // The account is in Arabic, the browser was not: known after the file was loaded.
    vi.stubGlobal("document", { documentElement: { dir: "rtl" } });
    expect(nestedHandles().edgeDetection).toBe("right");
  });
});

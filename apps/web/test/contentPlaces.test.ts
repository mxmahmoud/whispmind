import { describe, expect, it, vi } from "vitest";
import { placeFault } from "@whispmind/shared";

// What the server knows of where blocks may stand (packages/shared/src/content-places.ts) is what the editor has it. It refuses
// content by that table: a rule that is stricter would refuse what the app itself makes, and one that is missing would let in what
// closes a page for changes.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

import { getSchema } from "@tiptap/core";
import { baseExtensions } from "../src/editor/extensions";

const schema = getSchema(baseExtensions({ collaborative: true, plugins: [] }));
/** Every kind there is, without the one that only brings commands. */
const kinds = Object.keys(schema.nodes).filter((kind) => kind !== "widgetCommands");
const node = (kind: string) => (kind === "text" ? schema.text("x") : schema.nodes[kind]!.create());
/** Whether the editor lets a block of the kind `parent` hold these, whatever is in them. */
const takes = (parent: string, children: string[]) => schema.nodes[parent]!.validContent(schema.nodes.doc!.create(null, children.map(node)).content);

interface Doc {
  type: string;
  text?: string;
  content?: Doc[];
}
const faultIn = (doc: Doc): string | null => placeFault(doc.type, (doc.content ?? []).map((child) => child.type)) ?? (doc.content ?? []).map(faultIn).find((fault) => fault) ?? null;
const fits = (doc: Doc) => {
  try {
    schema.nodeFromJSON(doc).check();
    return true;
  } catch {
    return false;
  }
};

describe("where blocks may stand", () => {
  it("is what the editor says, for every kind in every other, alone and in pairs", () => {
    const wrong: string[] = [];
    const compare = (parent: string, children: string[]) => {
      // A page without a block is an empty page.
      const editor = takes(parent, children) || (parent === "doc" && !children.length);
      if ((placeFault(parent, children) === null) !== editor) wrong.push(`${parent} [${children.join(", ")}]: ${editor ? "refused here, and the editor takes it" : "taken here, and the editor doesn't"}`);
    };
    for (const parent of kinds) {
      compare(parent, []);
      for (const one of kinds) {
        compare(parent, [one]);
        for (const other of kinds) compare(parent, [one, other]);
      }
    }
    for (const children of [["detailsSummary", "detailsContent", "paragraph"], ["detailsSummary", "detailsContent", "detailsContent"], ["detailsSummary", "detailsSummary", "detailsContent"]]) compare("details", children);
    expect(wrong).toEqual([]);
  });

  it("is the same in whole documents", () => {
    const text: Doc = { type: "text", text: "x" };
    const of = (type: string, ...content: Doc[]): Doc => ({ type, ...(content.length ? { content } : {}) });
    const p = of("paragraph", text);
    const docs: [boolean, Doc][] = [
      [true, of("doc", p, of("columns", of("column", p, of("chart")), of("column", of("callout", p))))],
      [true, of("doc", of("details", of("detailsSummary", text), of("detailsContent", of("bulletList", of("listItem", p, of("codeBlock", text))))))],
      [true, of("doc", of("table", of("tableRow", of("tableHeader", p), of("tableCell", of("paragraph", of("pageLink"), of("hardBreak"), of("mathInline"))))))],
      [false, of("doc", of("column", p))],
      [false, of("doc", p, text)],
      [false, of("doc", of("columns", p))],
      [false, of("doc", of("columns", of("column", text)))],
      [false, of("doc", of("columns", of("column")))],
      [false, of("doc", of("paragraph", p))],
      [false, of("doc", of("details", of("detailsContent", p)))],
      [false, of("doc", of("details", of("detailsSummary", of("pageLink")), of("detailsContent", p)))],
      [false, of("doc", of("bulletList", of("listItem", of("heading", text))))],
    ];
    for (const [right, doc] of docs) expect([fits(doc), faultIn(doc) === null], JSON.stringify(doc)).toEqual([right, right]);
  });
});

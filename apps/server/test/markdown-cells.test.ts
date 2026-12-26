import { describe, expect, it } from "vitest";
import type { ProseMirrorNode } from "../src/collab.js";
import { toMarkdown } from "../src/markdown.js";
import { parseMarkdown, parseSentMarkdown } from "../src/markdown-in.js";

// What a cell of a table holds is written on one line, between two "|": a "|" of its own, after a backslash or in code, must not end it.

const links = { file: () => null, page: () => null };
const text = (value: string, ...marks: string[]): ProseMirrorNode => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const linked = (value: string, href: string): ProseMirrorNode => ({ type: "text", text: value, marks: [{ type: "link", attrs: { href } }] });
const math = (latex: string): ProseMirrorNode => ({ type: "mathInline", attrs: { latex } });
const br: ProseMirrorNode = { type: "hardBreak" };
const paragraph = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "paragraph", content });

/** The Markdown of a table whose second row starts with a cell of these blocks. */
function tableOf(...blocks: ProseMirrorNode[]) {
  const row = (type: string, ...cells: ProseMirrorNode[][]) => ({ type: "tableRow", content: cells.map((content) => ({ type, content })) });
  const table = {
    type: "table",
    content: [row("tableHeader", [paragraph(text("A"))], [paragraph(text("B"))]), row("tableCell", blocks, [paragraph(text("next"))])],
  };
  return toMarkdown({ type: "doc", content: [table] }, links);
}
/** The cells of a row as the strictest readers cut them (micromark, marked): a backslash takes the sign after it along, whatever it is. */
function cut(row: string): string[] {
  const cells = [...row.matchAll(/((?:\\.|[^|\\])*)\|/g)].map((m) => m[1]!.trim());
  return cells.slice(1);
}
const said = (n: ProseMirrorNode): string =>
  n.type === "hardBreak" ? "\n" : n.type === "mathInline" ? `$${String(n.attrs!.latex)}$` : (n.text ?? "") + (n.content ?? []).map(said).join("");
/** The rows as an import of this Markdown reads them. */
const readBack = (markdown: string) => parseMarkdown(markdown, {}).content![0]!.content!.map((row) => row.content!.map(said));

describe("a cell of a table as Markdown", () => {
  it.each<[string, ProseMirrorNode[], string]>([
    ["a pipe", [text("a|b")], "a\\|b"],
    ["a backslash before a pipe", [text("a\\|b")], "a\\\\\\|b"],
    ["a word that ends with a backslash", [text("C:\\dir\\")], "C:\\\\dir\\\\"],
    ["a backslash, and a pipe in another style", [text("a\\"), text("|b", "bold")], "a\\\\**\\|b**"],
    ["code with a pipe", [text("a|b", "code")], "`a\\|b`"],
    ["code with a backslash before a pipe", [text("grep a\\|b", "code")], "`grep a\\`\\|`b`"],
    ["code with a pipe after two backslashes", [text("a\\\\|b", "code")], "`a\\\\\\|b`"],
    ["code that ends with a pipe after a backslash", [text("||a\\|", "code")], "`\\|\\|a\\`\\|"],
    ["code that ends with a backslash", [text("C:\\", "code")], "`C:\\`"],
    ["code with a backtick and a pipe", [text("a`|b", "code")], "`` a`\\|b ``"],
    ["code beside text", [text("see "), text("x\\|y", "code", "bold"), text(" | z")], "see **`x\\`\\|`y`** \\| z"],
    ["an equation with a pipe", [math("|x|")], "$\\|x\\|$"],
    ["a line break", [text("one"), br, text("two")], "one<br>two"],
    ["text that looks like a line break", [text("a <br> b")], "a \\<br\\> b"],
  ])("holds %s, and an import reads the same text", (_, content, written) => {
    const markdown = tableOf(paragraph(...content));
    const row = markdown.split("\n")[2]!;
    expect(cut(row)).toEqual([written, "next"]);
    expect(readBack(markdown)).toEqual([
      ["A", "B"],
      [content.map(said).join(""), "next"],
    ]);
  });

  it("holds a norm, written with the other name of its sign", () => {
    for (const [latex, written] of [
      ["\\|x\\|", "\\Vert x\\Vert"],
      ["\\left\\|2x\\right\\| + |y|", "\\left\\Vert2x\\right\\Vert + \\|y\\|"],
    ]) {
      const markdown = tableOf(paragraph(math(latex!)));
      expect(cut(markdown.split("\n")[2]!)).toEqual([`$${written}$`, "next"]);
      expect(readBack(markdown)[1]).toEqual([`$${written!.replaceAll("\\|", "|")}$`, "next"]);
    }
    // Out of a table it stays as it is.
    expect(toMarkdown({ type: "doc", content: [paragraph(math("\\|x\\|"))] }, links)).toBe("$\\|x\\|$");
  });

  it("holds code that is one piece again after an import, and a line break for whoever sends it", () => {
    /** What the first cell of the second row holds, imported from a file or sent to the server. */
    const cell = (markdown: string, sent = false) => (sent ? parseSentMarkdown(markdown) : parseMarkdown(markdown, {})).content![0]!.content![1]!.content![0]!.content![0]!.content;
    for (const sent of [false, true]) {
      for (const code of ["grep a\\|b", "\\|\\|x", "\\||", "a\\\\\\|b\\|c", "a`\\|b", "a\\|`b` c"]) {
        const content = [text("see "), text(code, "code"), text(" | z")];
        expect(cell(tableOf(paragraph(...content)), sent)).toEqual(content);
      }
      expect(cell(tableOf(paragraph(text("one"), br, text("two"))), sent)).toEqual([text("one"), br, text("two")]);
      expect(cell(tableOf(paragraph(text("a <br> b"))), sent)).toEqual([text("a <br> b")]);
      // Two pieces of code that a "|" separates stay two; so do they out of a table.
      expect(cell("| A |\n| --- |\n| `a`\\|`b` |", sent)).toEqual([text("a", "code"), text("|"), text("b", "code")]);
    }
    expect(parseMarkdown("`a\\`|`b` <br>").content).toEqual([paragraph(text("a\\", "code"), text("|"), text("b", "code"), text(" <br>"))]);
  });

  it("holds an address with a backslash before a pipe", () => {
    const markdown = tableOf(paragraph(linked("a|b", "https://example.org/?q=a\\|b")));
    expect(cut(markdown.split("\n")[2]!)).toEqual(["[a\\|b](https://example.org/?q=a%5C\\|b)", "next"]);
    const link = parseMarkdown(markdown, {}).content![0]!.content![1]!.content![0]!.content![0]!.content![0]!;
    expect(link).toMatchObject({ text: "a|b", marks: [{ type: "link", attrs: { href: "https://example.org/?q=a%5C|b" } }] });
  });

  it("holds several paragraphs, each on a line of its own", () => {
    const markdown = tableOf(paragraph(text("a\\")), { type: "nestedBlock", content: [paragraph(text("|")), paragraph(text("c|", "code"))] });
    expect(cut(markdown.split("\n")[2]!)).toEqual(["a\\\\<br>\\|<br>`c\\|`", "next"]);
    expect(readBack(markdown)[1]).toEqual(["a\\\n|\nc|", "next"]);
  });

  it("leaves pipes and line breaks out of tables as they were", () => {
    const line = paragraph(text("a|b "), text("c\\|d", "code"), br, text("e"));
    expect(toMarkdown({ type: "doc", content: [line] }, links)).toBe("a|b `c\\|d`  \ne");
  });

  it("is still read from an export of an earlier version", () => {
    expect(readBack("| A | B |\n| --- | --- |\n| `a\\\\|b` | $\\\\|x\\\\|$ |")[1]).toEqual(["a\\|b", "$\\|x\\|$"]);
  });

  it("is written and read in no time, however many pipes and backslashes it holds", () => {
    const n = 300_000;
    for (const long of ["|".repeat(n), "\\|".repeat(n), "\\".repeat(n), `${"\\".repeat(n)}|`]) {
      const started = performance.now();
      const markdown = tableOf(paragraph(text(long, "code")));
      expect(cut(markdown.split("\n")[2]!)).toHaveLength(2);
      expect(readBack(markdown)[1]![0]).toBe(long);
      expect(performance.now() - started).toBeLessThan(5_000);
    }
  });
});

describe("Markdown as the export writes it", () => {
  const back = (...content: ProseMirrorNode[]) => parseMarkdown(toMarkdown({ type: "doc", content: [paragraph(...content)] }, links), {}).content;

  it("is read back without the backslash before a “<”", () => {
    expect(back(text("a < b, 1 <<u>2"))).toEqual([paragraph(text("a < b, 1 <<u>2"))]);
  });

  it("is read back with the code that has a backtick in it", () => {
    for (const code of ["a`b", "`", "`a` and `b`", " `"])
      expect(back(text("x "), text(code, "code"), text(" y"))).toEqual([paragraph(text("x "), text(code, "code"), text(" y"))]);
    // Without the spaces, and signs that nothing closes.
    expect(parseMarkdown("``a`b``").content).toEqual([paragraph(text("a`b", "code"))]);
    expect(said(parseMarkdown("a `` b"))).toBe("a `` b");
  });
});

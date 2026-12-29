import { describe, expect, it } from "vitest";
import type { ProseMirrorNode } from "../src/collab.js";
import { checkContent, parseInline, parseMarkdown, splitFrontMatter, type MarkdownInOptions } from "../src/markdown-in.js";

/** How deep the blocks of a document are, and all of its text, read without recursion. */
function read(doc: ProseMirrorNode) {
  let depth = 0;
  let text = "";
  let nodes = 0;
  const stack: [ProseMirrorNode, number][] = [[doc, 0]];
  while (stack.length) {
    const [node, level] = stack.pop()!;
    nodes++;
    depth = Math.max(depth, level);
    text += node.text ?? "";
    for (let i = (node.content?.length ?? 0) - 1; i >= 0; i--) stack.push([node.content![i]!, level + 1]);
  }
  return { depth, text, nodes };
}
const imported: MarkdownInOptions = {};
const sent: MarkdownInOptions = { sent: true };

describe("Markdown made to stop the server", () => {
  it("is read in a time in proportion to its length", () => {
    const n = 200_000;
    const hostile: [name: string, text: string, options?: MarkdownInOptions][] = [
      ["spaces in a heading", `# a${" ".repeat(n)}x`],
      ["spaces after a code fence", `\`\`\`${" ".repeat(n)}x y`],
      ["spaces in a line that goes on", `a${" ".repeat(n)}x\nb`],
      ["spaces under a table's first row", `|a|\n${" ".repeat(n)}x`],
      ["code nothing closes", "``a` ".repeat(n / 5)],
      ["code in code's signs", `\`\`${"a`".repeat(n / 2)}`],
      ["brackets nothing closes", "[".repeat(n)],
      ["brackets closed at the end", `${"[".repeat(n)}](x`],
      ["links whose address never ends", "[a](b".repeat(n / 5)],
      ["bold nothing closes", "**a ".repeat(n / 4)],
      ["italics nothing closes", "*a ".repeat(n / 3)],
      ["marks within words", `${"a_*".repeat(n / 3)}x_`],
      ["strikethrough nothing closes", "~~a ".repeat(n / 4)],
      ["marks within marks", `${"*_".repeat(n / 4)}x${"_*".repeat(n / 4)}`],
      ["signs of code that a last one makes none", `\`\`\`${" ".repeat(n)}\``],
      ["code in a list that nothing closes", `- a\n${Array.from({ length: 400 }, (_, i) => `  ${"`".repeat(403 - i)}`).join("\n")}\n${"  a\n".repeat(n / 4)}`],
      ["code in lists, each closed by the next", "- a\n  ```\n  b\n".repeat(n / 14)],
      ["quotes within quotes", `${"> ".repeat(n / 2)}x`],
      ["links to pages nothing closes", "[[a".repeat(n / 3), imported],
      ["links to pages that show nothing", `${"[[a".repeat(n / 3)}|]]`, imported],
      ["addresses in <…> that never end", "[a](<b".repeat(n / 6), imported],
      ["titles that never end", '[a](b "'.repeat(n / 7), imported],
      ["highlights nothing closes", "==a ".repeat(n / 4), imported],
      ["toggles within toggles", "<details>\n".repeat(n / 10), imported],
      ["toggles beside open code", "<details>\n```\n</details>\n".repeat(n / 25), imported],
      ["toggles on one line", "<details><summary>".repeat(n / 18), imported],
      ["a toggle's settings", `<details${" ".repeat(n)}open="${" ".repeat(n)}`, imported],
      ["whole words highlighted, never closed", "==a==b ".repeat(n / 7), sent],
      ["images that never end", `![${"\\]".repeat(n / 2)}](<b`, imported],
      // A line separator (U+2028) is in a line, not the end of one: "." doesn't take it, and "$" doesn't match before it.
      ["spaces after a list's sign", `- ${" ".repeat(n)}a\u2028b`],
      ["spaces after a list's number", `1. ${" ".repeat(n)}a\u2029b`],
      ["spaces under a list item", `- a\n  - ${" ".repeat(n)}a\u2028b`],
      ["spaces after a heading's sign", `# ${" ".repeat(n)}a\u2028b`],
      ["spaces after a callout's type", `> [!note] ${" ".repeat(n)}a\u2028b`, imported],
      ["spaces in a toggle's title", `<details>\n<summary>${" ".repeat(n)}a\u2028b</summary>${" ".repeat(n)}x`, imported],
    ];
    // As it was sent as well, whoever it was made for.
    for (const [name, text, options] of hostile.flatMap(([name, text, options]) => [[name, text, options], [`${name}, sent`, text, sent]] as const)) {
      const at = performance.now();
      expect(read(parseMarkdown(text, options)).depth, name).toBeLessThan(50);
      // Many times what it takes; trying each sign up to the end of the text takes from many seconds to days.
      expect(performance.now() - at, name).toBeLessThan(5_000);
    }
  });

  it("is read as front matter in such a time too", () => {
    const n = 200_000;
    const hostile: [name: string, lines: string][] = [
      ["spaces after a key", `a${" ".repeat(n)}b`],
      ["spaces after a quoted key", `"a"${" ".repeat(n)}b`],
      ["spaces before a value", `a: ${" ".repeat(n)}b\u2028c`],
      ["spaces in a value", `a: b${" ".repeat(n)}c`],
      ["signs of comments", `a: b${" #".repeat(n / 2)}\u2028c`],
      ["spaces before a list's item", `a:\n - ${" ".repeat(n)}b\u2028c`],
      ["many items", `a:\n${"- b\n".repeat(n)}`],
    ];
    for (const [name, lines] of hostile) {
      const at = performance.now();
      expect(splitFrontMatter(`---\n${lines}\n---\nend`).body, name).toBe("end");
      expect(performance.now() - at, name).toBeLessThan(5_000);
    }
  });

  it("may hold more than a call takes arguments", () => {
    const n = 150_000;
    const wide = "`a`b".repeat(n);
    const marks: [text: string, options?: MarkdownInOptions][] = [
      [`**${wide}**`],
      [`*${wide}*`],
      [`~~${wide}~~`],
      [`[${wide}](https://example.org/)`],
      [`==${wide}==`, imported],
      [`<u>${wide}</u>`, imported],
      [`[${wide}](nowhere.md)`, imported],
    ];
    for (const [text, options] of marks) expect(parseInline(text, [], options), text.slice(0, 5)).toHaveLength(2 * n);
    // Nor does a pattern run out of memory on a line that is almost a divider.
    expect(read(parseMarkdown(`${"-".repeat(3_000_000)}x`)).text).toHaveLength(3_000_001);
  });

  it("doesn't make millions of cells out of a wide first row and many short ones", () => {
    const table = `${"|a".repeat(5_000)}|\n|---|\n${"||\n".repeat(5_000)}`;
    expect(read(parseMarkdown(table)).nodes).toBeLessThan(100_000);
    // An ordinary one is filled up.
    const small = parseMarkdown("| a | b | c |\n|---|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 |").content![0]!;
    expect(small.content!.map((row) => row.content!.map((cell) => read(cell).text))).toEqual([
      ["a", "b", "c"],
      ["1", "", ""],
      ["1", "2", "3"],
    ]);
  });
});

describe("how many nodes a text makes", () => {
  const nodes = (n: ProseMirrorNode): number => 1 + (n.content ?? []).reduce((sum, c) => sum + nodes(c), 0);

  it("counts each block and piece of text", () => {
    const parts = [
      "# A **bold** title", "Two lines  \nof *text* with `code`, $x^2$ and [a **link**](https://example.org).", "- one\n  - two\n\n    more\n- three\n  and more",
      "1. first\n2. second", "- [ ] to do\n- [x] done", "> quoted\n>\n> > twice", ">", "```js\ncode\n```", "```\n```", "```math\nx\n```", "$$y$$", "---",
      "![alt](https://example.org/a.png)", "| a | b | c |\n|---|---|---|\n| **1** | | 3 | 4 |\n| 1 |",
    ];
    const more = ["> [!note] Title\n> text", "> 💡 text", "> [!tip]", "<details><summary>A</summary>x</details>", "<details>\n</details>", "==a== <u>b</u><br>c", "![a\\]](<https://example.org/a.png>)"];
    for (const [markdown, options] of [...parts.map((part) => [part, undefined] as const), [parts.join("\n\n"), undefined] as const, ...[...parts, ...more, [...parts, ...more].join("\n\n")].map((part) => [part, sent] as const)]) {
      const made = nodes(parseMarkdown(markdown, options)) - 1; // without the doc
      expect(nodes(parseMarkdown(markdown, options, made)) - 1, markdown).toBe(made);
      expect(() => parseMarkdown(markdown, options, made - 1), markdown).toThrow();
    }
  });
});

describe("quotes, lists, toggles and marks within others", () => {
  const nested = (n: number, open: (i: number) => string, close: (i: number) => string = () => "") =>
    `${Array.from({ length: n }, (_, i) => open(i)).join("")}end${Array.from({ length: n }, (_, i) => close(i)).join("")}`;

  it("keep their text, and become text themselves when they are too deep", () => {
    const quotes = parseMarkdown(nested(500, () => "> "));
    expect(read(quotes)).toMatchObject({ text: "end" });
    const lists = parseMarkdown(nested(500, (i) => `${" ".repeat(i)}- item${i}\n`));
    const { text } = read(lists);
    for (const i of [0, 19, 20, 499]) expect(text).toContain(`item${i}`);
    const toggles = parseMarkdown(nested(500, (i) => `<details>\n<summary>T${i}.</summary>\n\n`, () => "\n</details>"), imported);
    for (const i of [0, 19, 20, 499]) expect(read(toggles).text).toContain(`T${i}.`);
    expect(read(toggles).text).toContain("end");
    const marks = parseMarkdown(nested(500, (i) => "*_"[i % 2]!, (i) => "_*"[i % 2]!));
    expect(read(marks).text).toContain("end");
    // What the API takes as content, whatever they were made from.
    for (const doc of [quotes, lists, toggles, marks]) expect(() => checkContent(doc, "someone")).not.toThrow();
  });

  it("are read as deep as people write them", () => {
    const quote = (levels: number, inner: ProseMirrorNode): ProseMirrorNode => (levels ? { type: "blockquote", content: [quote(levels - 1, inner)] } : inner);
    expect(parseMarkdown("> ".repeat(6) + "deep").content).toEqual([quote(6, { type: "paragraph", content: [{ type: "text", text: "deep" }] })]);
    const list = parseMarkdown(Array.from({ length: 10 }, (_, i) => `${"  ".repeat(i)}- ${i}`).join("\n"));
    expect(read(list).depth).toBe(2 * 10 + 2);
    expect(parseInline("**a *b ~~c [d](https://example.org/)~~ e* f**")).toMatchObject([
      { text: "a ", marks: [{ type: "bold" }] },
      { text: "b ", marks: [{ type: "bold" }, { type: "italic" }] },
      { text: "c ", marks: [{ type: "bold" }, { type: "italic" }, { type: "strike" }] },
      { text: "d", marks: [{ type: "bold" }, { type: "italic" }, { type: "strike" }, { type: "link", attrs: { href: "https://example.org/" } }] },
      { text: " e", marks: [{ type: "bold" }, { type: "italic" }] },
      { text: " f", marks: [{ type: "bold" }] },
    ]);
  });
});

it("reads headings, code fences and line breaks as before", () => {
  const texts = (markdown: string) => parseMarkdown(markdown).content!.map((b) => [b.type, read(b).text]);
  expect(texts("## Title ##")).toEqual([["heading", "Title"]]);
  expect(texts("# Title #  ")).toEqual([["heading", "Title"]]);
  expect(texts("# a  #  b")).toEqual([["heading", "a  #  b"]]);
  expect(texts("# #")).toEqual([["heading", ""]]);
  expect(parseMarkdown("  ```  ts  \nx\n```").content).toEqual([{ type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "x" }] }]);
  const types = (markdown: string) => parseMarkdown(markdown).content![0]!.content!.map((n) => n.text ?? n.type);
  expect(types("one  \ntwo")).toEqual(["one", "hardBreak", "two"]);
  expect(types("one\\\ntwo")).toEqual(["one", "hardBreak", "two"]);
  expect(types("one \ntwo")).toEqual(["one two"]);
  const blocks = (markdown: string) => parseMarkdown(markdown).content!.map((b) => b.type);
  expect(blocks("---\n* * *\n  _ _  __ ")).toEqual(["horizontalRule", "horizontalRule", "horizontalRule"]);
  expect(blocks("--\n\n__ -\n\n- - x\n\n***x")).toEqual(["paragraph", "paragraph", "bulletList", "paragraph"]);
});

it("keeps a line separator (U+2028) in the text of its line", () => {
  const types = (markdown: string, options?: MarkdownInOptions) => {
    const [block] = parseMarkdown(markdown, options).content!;
    return [block!.type, read(block!).text];
  };
  expect(types("- a\u2028b")).toEqual(["bulletList", "a\u2028b"]);
  expect(types("- [x] a\u2028b")).toEqual(["taskList", "a\u2028b"]);
  expect(types("# a\u2028b")).toEqual(["heading", "a\u2028b"]);
  expect(types("> [!note] a\u2028b", imported)).toEqual(["callout", "a\u2028b"]);
  expect(types("<details>\n<summary>a\u2028b</summary>\n</details>", imported)).toEqual(["details", "a\u2028b"]);
});

it("reads front matter: keys, comments, quotes and lists", () => {
  const data = (...lines: string[]) => splitFrontMatter(`---\n${lines.join("\n")}\n---\n`).data;
  expect(data("title : A: b", 'other  :   "x # y"', "note: one # two # three", "color: #fff", "# only a comment")).toEqual({
    title: "A: b",
    other: '"x',
    note: "one",
    color: "#fff",
  });
  expect(data('"a: b" : c', '"d":e', "f:g", "h:")).toEqual({ "a: b": "c", h: [] });
  expect(data("tags:", "  - a", "- 'b'", "", "  -   c ", "x: [d, 'e' ]", "- f")).toEqual({ tags: ["a", "b", "c"], x: ["d", "e"] });
});

it("reads links as written: an address in <…>, a title, brackets in the label", () => {
  const link = (markdown: string, options?: MarkdownInOptions) => {
    const [node] = parseInline(markdown, [], options);
    return [node?.text, (node?.marks as { attrs?: { href?: string } }[] | undefined)?.[0]?.attrs?.href];
  };
  expect(link("[a](https://example.org/x)")).toEqual(["a", "https://example.org/x"]);
  expect(link("[[a](https://example.org/x)")).toEqual(["[a", "https://example.org/x"]);
  expect(link('[a](https://example.org/x "Title")')).toEqual(['[a](https://example.org/x "Title")', undefined]);
  expect(link('[a](https://example.org/x "Title")', imported)).toEqual(["a", "https://example.org/x"]);
  expect(link('[a](<https://example.org/x y> "Title")', imported)[0]).toContain("[a](");
  expect(link("[a](<https://example.org/x y>)", imported)).toEqual(["a", "https://example.org/x y"]);
  expect(link("[a\\]b](https://example.org/x)", imported)).toEqual(["a]b", "https://example.org/x"]);
});

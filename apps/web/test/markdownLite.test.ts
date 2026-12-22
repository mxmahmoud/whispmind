import { describe, expect, it } from "vitest";
import { classifyLink, inlineText, parseMarkdown, type Block, type Inline } from "../src/lib/markdownLite";

const parse = (text: string) => parseMarkdown(text);
const inlines = (text: string): Inline[] => (parse(text)[0] as Extract<Block, { type: "paragraph" }>).children;

/** Every node of a tree, with the kinds of link it holds. */
function walk(value: unknown, visit: (node: Record<string, unknown>) => void) {
  if (Array.isArray(value)) return value.forEach((v) => walk(v, visit));
  if (value && typeof value === "object") {
    visit(value as Record<string, unknown>);
    Object.values(value).forEach((v) => walk(v, visit));
  }
}
const links = (blocks: Block[]) => {
  const found: Record<string, unknown>[] = [];
  walk(blocks, (n) => (n.type === "link" || (n.type === "image" && n.target)) && found.push(n));
  return found;
};

describe("blocks", () => {
  it("reads headings, paragraphs and rules", () => {
    const blocks = parse("# Title\n\nSome text\nover two lines\n\n---\n\n###### Small");
    expect(blocks.map((b) => b.type)).toEqual(["heading", "paragraph", "rule", "heading"]);
    expect((blocks[0] as { level: number }).level).toBe(1);
    expect((blocks[3] as { level: number }).level).toBe(6);
    // A single line break is kept.
    expect(inlines("a\nb")).toEqual([{ type: "text", text: "a" }, { type: "br" }, { type: "text", text: "b" }]);
  });

  it("does not take a # without a space for a heading", () => {
    expect(parse("#hashtag")[0]!.type).toBe("paragraph");
  });

  it("reads nested bullet, numbered and to-do lists", () => {
    const [list] = parse("- one\n  - one a\n  - one b\n    1. deep\n- two\n- [ ] open\n- [x] done") as Extract<Block, { type: "list" }>[];
    expect(list!.ordered).toBe(false);
    expect(list!.tight).toBe(true);
    expect(list!.items).toHaveLength(4);
    const nested = list!.items[0]!.children;
    expect(nested.map((b) => b.type)).toEqual(["paragraph", "list"]);
    const inner = nested[1] as Extract<Block, { type: "list" }>;
    expect(inner.items).toHaveLength(2);
    expect(inner.items[1]!.children.map((b) => b.type)).toEqual(["paragraph", "list"]);
    expect(((inner.items[1]!.children[1] as Extract<Block, { type: "list" }>).ordered)).toBe(true);
    expect(list!.items.map((i) => i.checked)).toEqual([null, null, false, true]);
    expect(inlineText((list!.items[3]!.children[0] as Extract<Block, { type: "paragraph" }>).children)).toBe("done");
  });

  it("nests under numbered items whatever the indent (two, three or four spaces)", () => {
    for (const indent of ["  ", "   ", "    "]) {
      const [list] = parse(`1. first\n${indent}- sub\n2. second`) as Extract<Block, { type: "list" }>[];
      expect(list!.ordered).toBe(true);
      expect(list!.items).toHaveLength(2);
      expect(list!.items[0]!.children.map((b) => b.type)).toEqual(["paragraph", "list"]);
    }
  });

  it("keeps the number a list starts at, and makes a list with blank lines between its items loose", () => {
    const [list] = parse("3. c\n\n4. d") as Extract<Block, { type: "list" }>[];
    expect(list!.start).toBe(3);
    expect(list!.tight).toBe(false);
    expect(list!.items).toHaveLength(2);
  });

  it("does not make a list of a year at the start of a sentence", () => {
    const blocks = parse("It was\n2019. A good year");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph"]);
    expect(parse("*not a list*")[0]!.type).toBe("paragraph");
    expect(parse("**bold** start")[0]!.type).toBe("paragraph");
  });

  it("reads quotes, with blocks inside", () => {
    const [quote] = parse("> # Title\n> text\n> - item\nlazy line") as Extract<Block, { type: "quote" }>[];
    expect(quote!.type).toBe("quote");
    expect(quote!.children.map((b) => b.type)).toEqual(["heading", "paragraph", "list"]);
  });

  it("reads fenced code, also when it is not closed yet, and keeps what is inside as it is", () => {
    const [code, after] = parse("```ts\nconst a = **1**;\n  indented\n```\nafter") as Block[];
    expect(code).toEqual({ type: "code", lang: "ts", text: "const a = **1**;\n  indented" });
    expect(after!.type).toBe("paragraph");
    expect(parse("~~~\n<script>alert(1)</script>\n")).toEqual([{ type: "code", lang: "", text: "<script>alert(1)</script>" }]);
    // A language that is not a plain word is dropped.
    expect((parse("```<img src=x>\nx\n```")[0] as { lang: string }).lang).toBe("");
  });

  it("reads pipe tables with alignment, escaped pipes and missing cells", () => {
    const [table] = parse("| Name | Qty | Note |\n|:--|--:|:-:|\n| a | 1 | x \\| y |\n| b | 2 |\n\nafter") as Extract<Block, { type: "table" }>[];
    expect(table!.type).toBe("table");
    expect(table!.align).toEqual(["left", "right", "center"]);
    expect(table!.header.map(inlineText)).toEqual(["Name", "Qty", "Note"]);
    expect(table!.rows).toHaveLength(2);
    expect(inlineText(table!.rows[0]![2]!)).toBe("x | y");
    // A short row is filled up to the header's width.
    expect(table!.rows[1]).toHaveLength(3);
    expect(inlineText(table!.rows[1]![2]!)).toBe("");
    expect(parse("| a | b |\n|---|---|\n| 1 | 2 |\n\ntext").map((b) => b.type)).toEqual(["table", "paragraph"]);
  });

  it("keeps code spans with pipes whole in a table", () => {
    const [table] = parse("| a | b |\n|---|---|\n| `x | y` | 2 |") as Extract<Block, { type: "table" }>[];
    expect(table!.rows[0]).toHaveLength(2);
  });

  it("takes a line with a pipe for a table only when the next line is its delimiter row", () => {
    expect(parse("a | b\nc | d")[0]!.type).toBe("paragraph");
    expect(parse("---")[0]!.type).toBe("rule");
  });

  it("stops going deeper after a few levels, and reads very deep input at once", () => {
    const quotes = ">".repeat(5000) + " deep";
    const blocks = parse(quotes);
    expect(blocks.length).toBeGreaterThan(0);
    const lists = Array.from({ length: 400 }, (_, i) => `${"  ".repeat(i)}- x`).join("\n");
    expect(parse(lists)[0]!.type).toBe("list");
  });
});

describe("inline text", () => {
  it("reads bold, italics, strikethrough, code and escapes", () => {
    expect(inlines("**b** *i* __b2__ _i2_ ~~s~~ `c` \\*lit\\*")).toEqual([
      { type: "strong", children: [{ type: "text", text: "b" }] },
      { type: "text", text: " " },
      { type: "em", children: [{ type: "text", text: "i" }] },
      { type: "text", text: " " },
      { type: "strong", children: [{ type: "text", text: "b2" }] },
      { type: "text", text: " " },
      { type: "em", children: [{ type: "text", text: "i2" }] },
      { type: "text", text: " " },
      { type: "del", children: [{ type: "text", text: "s" }] },
      { type: "text", text: " " },
      { type: "code", text: "c" },
      { type: "text", text: " *lit*" },
    ]);
  });

  it("nests marks and leaves unmatched ones, snake_case and sums alone", () => {
    expect(inlines("**a *b* c**")).toEqual([
      { type: "strong", children: [{ type: "text", text: "a " }, { type: "em", children: [{ type: "text", text: "b" }] }, { type: "text", text: " c" }] },
    ]);
    expect(inlineText(inlines("my_var_name and 2 * 3 * 4 and **open"))).toBe("my_var_name and 2 * 3 * 4 and **open");
    expect(inlines("a `b").map((n) => n.type)).toEqual(["text"]);
  });

  it("does not read marks inside code", () => {
    expect(inlines("`**no** [x](http://a.b)`")).toEqual([{ type: "code", text: "**no** [x](http://a.b)" }]);
  });

  it("reads citations such as [2] and [1, 3], but not a link's label", () => {
    expect(inlines("See [2] and [1, 3].").filter((n) => n.type === "cite")).toEqual([
      { type: "cite", numbers: [2], raw: "[2]" },
      { type: "cite", numbers: [1, 3], raw: "[1, 3]" },
    ]);
    expect(inlines("[1](https://example.org)")[0]!.type).toBe("link");
  });

  it("stays quick on text built to make a reader slow", () => {
    const start = Date.now();
    for (const text of ["*a ".repeat(6000), "_a ".repeat(6000), "[a](b".repeat(4000), "`a``b```".repeat(2000), "[[[[".repeat(4000), "**".repeat(9000), "~~a ".repeat(5000)]) parse(text);
    expect(Date.now() - start).toBeLessThan(5000);
  });

  it("shows a very long line as it is", () => {
    expect(inlines("*".repeat(30_000) + "x")).toEqual([{ type: "text", text: "*".repeat(30_000) + "x" }]);
  });
});

describe("links", () => {
  const kinds = (text: string) => links(parse(text)).map((l) => (l.target as { kind: string }).kind);

  it("follows http, https, mailto and the pages of this site", () => {
    expect(kinds("[a](https://example.org/x?y=1#z) [b](http://example.org) [c](mailto:me@example.org) [d](/page/abc-123_x)")).toEqual(["external", "external", "mail", "page"]);
    expect(classifyLink("https://example.org:8443/a")).toEqual({ kind: "external", url: "https://example.org:8443/a", host: "example.org:8443" });
    expect(classifyLink("/page/abc#block-1")).toEqual({ kind: "page", id: "abc", href: "/page/abc#block-1" });
  });

  it("takes an address of this site for a page only when it is one", () => {
    expect(classifyLink("https://notes.example/page/abc", "https://notes.example")).toEqual({ kind: "page", id: "abc", href: "/page/abc" });
    expect(classifyLink("https://notes.example/api/files/1", "https://notes.example")?.kind).toBe("external");
    expect(classifyLink("https://other.example/page/abc", "https://notes.example")?.kind).toBe("external");
  });

  it("shows the host the address really has", () => {
    expect(classifyLink("https://good.example@evil.example/")).toBeNull();
    expect(classifyLink("https://xn--pple-43d.example/")).toMatchObject({ host: "xn--pple-43d.example" });
    expect(classifyLink("https://EXAMPLE.org/Path")).toMatchObject({ host: "example.org", url: "https://example.org/Path" });
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "&#106;avascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.org/file",
    "//example.org/x",
    "/api/auth/me",
    "page/abc",
    "https:example.org",
    "https:///example.org",
    "https://exa mple.org",
    "https://example.org\\@evil.example",
    "mailto:me@example.org?cc=other@example.org",
    "mailto:a b@example.org",
    "tel:+123",
    "",
  ])("never follows %j", (address) => {
    expect(classifyLink(address)).toBeNull();
  });

  it("leaves a link to an address that is not followed as the text it was", () => {
    const blocks = parse("[click](javascript:alert(1)) and [x](data:text/html,hi)");
    expect(links(blocks)).toEqual([]);
    expect(inlineText((blocks[0] as Extract<Block, { type: "paragraph" }>).children)).toBe("[click](javascript:alert(1)) and [x](data:text/html,hi)");
  });

  it("reads angle-bracket and bare addresses, without the sentence's punctuation", () => {
    const found = links(parse("<https://a.example/x> and https://b.example/y), then (https://c.example/z). End https://d.example/q?x=1."));
    expect(found.map((l) => (l.target as { url: string }).url)).toEqual(["https://a.example/x", "https://b.example/y", "https://c.example/z", "https://d.example/q?x=1"]);
    expect(links(parse("see xhttps://nope.example"))).toEqual([]);
  });

  it("does not nest a link in a link", () => {
    const [link] = links(parse("[a [b](https://one.example) c](https://two.example)"));
    expect((link!.target as { url: string }).url).toBe("https://two.example/");
    expect(links(parse("[a [b](https://one.example) c](https://two.example)"))).toHaveLength(1);
  });
});

describe("images and raw HTML", () => {
  it("never makes an image: it is a labelled link, or only its label", () => {
    const blocks = parse("![a cat](https://example.org/cat.png) ![x](javascript:alert(1)) ![](data:image/png;base64,AAAA)");
    const nodes: Record<string, unknown>[] = [];
    walk(blocks, (n) => n.type === "image" && nodes.push(n));
    expect(nodes.map((n) => [n.alt, (n.target as { kind: string } | null)?.kind ?? null])).toEqual([
      ["a cat", "external"],
      ["x", null],
      ["", null],
    ]);
    // Nothing of the tree is an element name or an address to load.
    expect(JSON.stringify(blocks)).not.toMatch(/"(img|tag|src|html)"/);
  });

  it("keeps raw HTML as the text it is", () => {
    const hostile = ['<img src=x onerror=alert(1)>', "<script>alert(1)</script>", '<a href="javascript:alert(1)">x</a>', "<iframe src=//evil.example></iframe>", "<!-- c -->", "<style>*{display:none}</style>"];
    for (const html of hostile) {
      const blocks = parse(html);
      expect(inlineText((blocks[0] as Extract<Block, { type: "paragraph" }>).children)).toBe(html);
      expect(links(blocks)).toEqual([]);
    }
    const inHeading = parse("# <b onclick=x>t</b>");
    expect(inlineText((inHeading[0] as Extract<Block, { type: "heading" }>).children)).toBe("<b onclick=x>t</b>");
  });

  it("gives no tree node that is not one of the known kinds", () => {
    const known = new Set(["heading", "paragraph", "list", "quote", "code", "table", "rule", "text", "br", "strong", "em", "del", "link", "image", "cite"]);
    const seen = new Set<string>();
    walk(parse("# h\n\n<b>x</b> **b** [l](https://e.org) ![i](https://e.org/i.png) `c` [1]\n\n- [x] t\n\n> q\n\n| a | b |\n|-|-|\n| 1 | 2 |\n\n```\ncode\n```\n\n---"), (n) => typeof n.type === "string" && seen.add(n.type));
    expect([...seen].filter((type) => !known.has(type))).toEqual([]);
  });
});

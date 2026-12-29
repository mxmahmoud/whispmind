import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
// The dialogs the component asks with draw in a page this test does not have.
vi.mock("../src/lib/confirm", () => ({ askConfirm: vi.fn() }));

const { Markdown } = await import("../src/components/Markdown");

const html = (text: string, props: Partial<Parameters<typeof Markdown>[0]> = {}) => renderToStaticMarkup(<Markdown text={text} {...props} />);

describe("the Markdown component", () => {
  it("draws no image, script, frame or event handler whatever the text holds", () => {
    const out = html(
      [
        "![x](https://example.org/a.png)",
        '<img src=x onerror="alert(1)">',
        "<script>alert(1)</script>",
        "[a](javascript:alert(1))",
        "<iframe src=//evil.example></iframe>",
        "| a |\n|---|\n| <img src=y onerror=alert(2)> |",
      ].join("\n\n"),
    );
    expect(out).not.toMatch(/<img|<script|<iframe|<style/i);
    // No attribute of a tag is an event handler (the text "onerror=" is on screen, escaped).
    expect(out).not.toMatch(/<[^>]*\son[a-z]+=/i);
    expect(out).not.toMatch(/href="javascript/i);
    // What was written is on screen, as text.
    expect(out).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(out).toContain("[a](javascript:alert(1))");
  });

  it("draws an image as a labelled link to a button that asks before it opens, and shows the host", () => {
    const out = html("![a cat](https://pics.example/cat.png)");
    expect(out).toContain("Image: a cat");
    expect(out).toContain("(pics.example)");
    expect(out).not.toContain("<img");
    // An external address is never an href: a middle click could skip the question.
    expect(out).not.toContain("href=");
    expect(out).toContain('title="https://pics.example/cat.png"');
  });

  it("links to pages and mail addresses, and to nothing else", () => {
    const out = html("[page](/page/abc) [mail](mailto:me@example.org) [web](https://example.org/x)");
    expect(out).toContain('href="/page/abc"');
    expect(out).toContain('href="mailto:me@example.org"');
    expect(out.match(/href=/g)).toHaveLength(2);
  });

  it("keeps the words of a table whole and its columns readable, whatever the text around it says", () => {
    const out = html("| Owner | Due |\n|---|---|\n| Ada | 12 March |");
    expect(out).toMatch(/<div class="[^"]*overflow-x-auto[^"]*"><table class="[^"]*\bbreak-normal\b/);
    const cells = out.match(/<t[hd][ >][^>]*/g)!;
    expect(cells).toHaveLength(4);
    for (const cell of cells) expect(cell).toMatch(/\bmin-w-20\b/);
  });

  it("draws lists, tables in a scroller, quotes, code and a copy button", () => {
    const out = html("- [x] done\n- open\n  - sub\n\n| a | b |\n|:-:|--:|\n| 1 | 2 |\n\n> quote\n\n```ts\nlet a = 1;\n```\n\n**bold** ~~gone~~ `code`");
    expect(out).toContain('type="checkbox"');
    expect(out).toContain("<ul");
    expect(out).toContain("overflow-x-auto");
    expect(out).toContain("<table");
    expect(out).toContain("<blockquote");
    expect(out).toContain("<pre");
    expect(out).toContain("Copy");
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain("<del>gone</del>");
  });

  it("stands a list on the side of its first text, and reads each line of it by its own", () => {
    const out = html("1. ادفع فاتورة الكهرباء أولًا.\n2. The insurance is due in January.\n   - 42\n\n- 7\n- 8");
    expect(out).toContain('<ol dir="rtl"');
    expect(out).toContain("<bdi>The insurance is due in January.</bdi>");
    expect(out.match(/<ul[^>]*>/g)!.some((tag) => tag.includes("dir="))).toBe(false);
  });

  it("draws citations through cite, and leaves the ones it does not know as text", () => {
    const out = html("See [1] and [9].", { cite: (n, key) => (n === 1 ? <a key={key} href="/page/p1" className="cite">{n}</a> : null) });
    expect(out).toContain('class="cite">1</a>');
    expect(out).toContain("[9]");
  });
});

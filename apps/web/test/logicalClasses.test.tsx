import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ArrowLeft, ArrowLeftToLine, ArrowRight, ArrowRightToLine, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CornerDownRight, CornerUpRight, IndentDecrease, IndentIncrease,
  LayoutPanelLeft, List, ListCollapse, ListTree, LogIn, LogOut, PanelRight, Redo2, Send, Text, Undo2,
} from "lucide-react";

// The interface is read from right to left in some languages: classes and styles name the start and the end of a line, never its left and
// right (ms- instead of ml-, start-0 instead of left-0, text-start instead of text-left …). See "Reading direction" in index.css.

const SRC = path.join(import.meta.dirname, "../src");
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => f.replaceAll("\\", "/"));

/** A class that names a side of the screen, with its variants: "md:-ml-2", "!pl-0", "text-left". */
const PHYSICAL =
  /(?<![\w./<-])-?(?:(?:ml|mr|pl|pr|scroll-ml|scroll-mr|scroll-pl|scroll-pr|left|right)-(?:\d|\[|\(|px\b|auto\b|full\b)|(?:text|float|clear)-(?:left|right)(?![\w-])|border-[lr](?![a-z])|rounded-(?:[lr]|[tb][lr])(?![a-z])|origin-(?:(?:top|bottom)-)?(?:left|right)(?![\w-])|bg-(?:linear|gradient)-to-[lr]\b|(?:rtl|ltr):)[\w[\]().%/-]*/g;
/** An inline style that does. */
const STYLE = /\b(?:margin|padding|border)(?:Left|Right)(?=\w*:)/g;

/** What stays on its side, and why. */
const ALLOWED: Record<string, { classes: string[]; why: string }> = {
  "admin/AiUsage.tsx": { classes: ["text-right", "text-right"], why: "numbers line up by their last digit in every language" },
  "database/Cell.tsx": { classes: ["text-right", "text-right"], why: "numbers line up by their last digit in every language" },
  "editor/widgets/Chart.tsx": { classes: ["text-right", "border-l"], why: "a plot runs from left to right, as its axes do" },
};

/** Lines of comments may say what they like. */
const code = (file: string) =>
  readFileSync(path.join(SRC, file), "utf8")
    .split("\n")
    .filter((line) => !/^\s*(?:\/\/|\/?\*|\{\/\*)/.test(line))
    .join("\n");

describe("classes of the interface", () => {
  it("finds the ones that name a side", () => {
    const found = 'a "ml-2 md:-mr-1 pl-[3px] left-0 text-left hover:border-l-2 rounded-tl origin-left rtl:flex" b'.match(PHYSICAL);
    expect(found).toEqual(["ml-2", "-mr-1", "pl-[3px]", "left-0", "text-left", "border-l-2", "rounded-tl", "origin-left", "rtl:flex"]);
    expect('"ms-2 start-0 text-start border-lime-500 rounded-lg data-side-left insert-left"'.match(PHYSICAL)).toBeNull();
  });

  it("name the start and the end of a line, not left and right", () => {
    for (const file of files) {
      const text = code(file);
      expect(text.match(PHYSICAL) ?? [], `${file}: use ms-/me-, ps-/pe-, start-/end-, text-start/text-end, border-s/border-e, rounded-s/rounded-e`).toEqual(ALLOWED[file]?.classes ?? []);
      expect(text.match(STYLE) ?? [], `${file}: use marginInlineStart, paddingInlineStart …`).toEqual([]);
    }
  });

  it("allows nothing that is gone", () => {
    for (const file of Object.keys(ALLOWED)) expect(files).toContain(file);
  });
});

describe("the style sheet", () => {
  const css = readFileSync(path.join(SRC, "index.css"), "utf8");

  it("names sides only where a handle or a bar has one", () => {
    // The handles of an image and of its crop, the bar between two columns, the edge of a table's column.
    const sided = /image-handle\[|crop-handle\[|nt-column-resize|column-resize-handle/;
    let selector = "";
    for (const line of css.split("\n")) {
      if (/^(?:\S| {2}\.)/.test(line)) selector = line;
      if (!line.includes("@apply") || sided.test(selector)) continue;
      expect(line.match(PHYSICAL) ?? [], selector).toEqual([]);
    }
    expect(css).not.toMatch(/(?:margin|padding)-(?:left|right):/);
  });

  it("keeps what is typed at the side of what is around its field", () => {
    // Inherited from the nearest direction that is not the field's own, also in a part of a page that runs against the interface.
    expect(css).toMatch(/:root,\n\[dir="ltr"\]:not\(input\) \{\n {2}--nt-dir: 1;\n {2}--nt-start: left;/);
    expect(css).toMatch(/\n\[dir="rtl"\]:not\(input\) \{\n {2}--nt-dir: -1;\n {2}--nt-start: right;/);
    expect(css).toMatch(/:is\(\[dir="rtl"\] input, input\[dir="rtl"\]\) \{\n {4}text-align: var\(--nt-start\);/);
    expect(css).not.toMatch(/text-align: (?:left|right);/);
  });

  it("mirrors the icons that point along the line, by the names they have", () => {
    const rule = css.slice(css.indexOf("Icons that point along the line"), css.indexOf("scale: var(--nt-dir) 1;"));
    const icons = [ArrowLeft, ArrowLeftToLine, ArrowRight, ArrowRightToLine, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, CornerDownRight, CornerUpRight, IndentDecrease, IndentIncrease, LayoutPanelLeft, List, ListCollapse, ListTree, LogIn, LogOut, PanelRight, Redo2, Send, Text, Undo2];
    const drawn = icons.map((Icon) => /class="([^"]*)"/.exec(renderToStaticMarkup(<Icon />))![1]!.split(" "));
    const named = [...rule.matchAll(/\.(lucide-[\w-]+)/g)].map((m) => m[1]!);
    for (const classes of drawn) expect(classes.some((c) => named.includes(c)), classes.join(" ")).toBe(true);
    for (const name of named) expect(drawn.some((classes) => classes.includes(name)), name).toBe(true);
  });
});

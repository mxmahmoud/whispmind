import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { directionOf, formatDate, setLocaleResolver } from "@whispmind/shared";
import { dirFor, inlineKey, inlineScroll, inlineSign, onward, setInlineScroll, textDirection, uiDir } from "../src/lib/direction";
import { directionBlocks } from "../src/editor/blockDirection";

afterEach(() => vi.unstubAllGlobals());
const page = (dir: string) => vi.stubGlobal("document", { documentElement: { dir } });
const styled = (direction: string) => vi.stubGlobal("getComputedStyle", () => ({ direction }));

describe("the direction of a language", () => {
  it("is right to left for Arabic, Hebrew, Persian and Urdu, however the tag is written", () => {
    for (const tag of ["ar", "ar-EG", "AR", "ar_SA", "he", "fa-IR", "ur"]) expect(directionOf(tag), tag).toBe("rtl");
    for (const tag of ["en", "de-AT", "tr", "", "xx", "arn"]) expect(directionOf(tag), tag).toBe("ltr");
  });
});

describe("the direction of a text", () => {
  it("is that of its first letter", () => {
    expect(textDirection("Hotel Seeblick")).toBe("ltr");
    expect(textDirection("فندق البحيرة")).toBe("rtl");
    expect(textDirection("מלון")).toBe("rtl");
    expect(textDirection("😀 مرحبا")).toBe("rtl");
    expect(textDirection("(a) ب")).toBe("ltr");
    expect(textDirection("12. الغرف")).toBe("rtl");
    expect(textDirection("Ж")).toBe("ltr");
  });

  it("is none without a letter, and then that of what is around it", () => {
    for (const text of ["", "123", "2024-05-01", "😀", "…", "٣٫٥"]) expect(textDirection(text), text).toBeNull();
    expect(dirFor("42")).toBeUndefined();
    expect(dirFor(null)).toBeUndefined();
    expect(dirFor("مرحبا")).toBe("rtl");
  });

  it("goes by a mark that stands before it", () => {
    expect(textDirection("\u200fabc")).toBe("rtl");
    expect(textDirection("\u061c1")).toBe("rtl");
    expect(textDirection("\u200eمرحبا")).toBe("ltr");
  });
});

describe("the arrow from a start to an end", () => {
  afterEach(() => setLocaleResolver(() => "en"));

  it("points along the line of the interface", () => {
    expect(onward()).toBe("→");
    page("rtl");
    expect(onward()).toBe("←");
  });

  it("does so between two dates and two times too", () => {
    const days = { start: "2026-10-14", end: "2026-10-16" };
    const times = { start: "2026-10-14T14:00", end: "2026-10-14T15:00" };
    expect(formatDate(days)).toBe("Oct 14, 2026 → Oct 16, 2026");
    setLocaleResolver(() => "ar");
    expect(formatDate(days)).toMatch(/^14 .+ 2026 ← 16 .+ 2026$/);
    expect(formatDate(times)).toMatch(/ ← /);
    expect(formatDate(days) + formatDate(times)).not.toContain("→");
  });
});

describe("what is computed along the line", () => {
  it("goes by the element, else by the interface, else from left to right", () => {
    expect(uiDir()).toBe("ltr");
    expect(inlineSign({} as Element)).toBe(1);
    page("rtl");
    expect(inlineSign()).toBe(-1);
    styled("ltr");
    expect(inlineSign({} as Element)).toBe(1);
    expect(inlineSign(null)).toBe(-1);
  });

  it("turns the arrow keys to the left and the right, and no others", () => {
    expect(["ArrowLeft", "ArrowRight", "ArrowUp", "Home"].map((key) => inlineKey(key, -1))).toEqual(["ArrowRight", "ArrowLeft", "ArrowUp", "Home"]);
    expect(inlineKey("ArrowLeft", 1)).toBe("ArrowLeft");
  });

  it("scrolls from the start, which is counted below zero where the line runs to the left", () => {
    const el = { scrollLeft: 0 } as Element;
    setInlineScroll(el, 120);
    expect(el.scrollLeft).toBe(120);
    page("rtl");
    setInlineScroll(el, 120);
    expect(el.scrollLeft).toBe(-120);
    expect(inlineScroll(el)).toBe(120);
  });
});

describe("blocks drawn against what is around them", () => {
  const box = (name: string, content: string) => TiptapNode.create({ name, content, group: "block" });
  const schema = getSchema([StarterKit, box("callout", "block+"), box("table", "paragraph+"), TiptapNode.create({ name: "databaseBlock", group: "block", atom: true })]);
  const p = (text = "") => schema.node("paragraph", null, text ? [schema.text(text)] : []);
  const item = (...blocks: Node[]) => schema.node("listItem", null, blocks);
  const list = (...items: Node[]) => schema.node("bulletList", null, items);
  /** The blocks found, each as its kind, its text and its direction. */
  const drawn = (ui: "ltr" | "rtl", ...blocks: Node[]) => {
    const doc = schema.node("doc", null, blocks);
    return directionBlocks(doc, ui).map(({ pos, size, dir }) => {
      const node = doc.nodeAt(pos)!;
      expect(node.nodeSize).toBe(size);
      return `${node.type.name}(${node.textContent}) ${dir}`;
    });
  };

  it("are none on a page in the direction of the interface", () => {
    expect(drawn("ltr", p("Rooms"), p(), p("123"), list(item(p("One")), item(p())), schema.node("codeBlock", null, [schema.text("a()")]))).toEqual([]);
    expect(drawn("rtl", p("الغرف"), p(), p("123"), list(item(p("واحد"))), schema.node("codeBlock", null, [schema.text("a()")]))).toEqual([]);
  });

  it("are the paragraphs of the other script", () => {
    expect(drawn("ltr", p("Rooms"), p("الغرف"))).toEqual(["paragraph(الغرف) rtl"]);
    expect(drawn("rtl", p("Rooms"), p("الغرف"))).toEqual(["paragraph(Rooms) ltr"]);
  });

  it("are whole items, by their first line, and what runs against it in them", () => {
    expect(drawn("ltr", list(item(p("واحد"), list(item(p("اثنان")), item(p("three"))))))).toEqual(["listItem(واحداثنانthree) rtl", "listItem(three) ltr"]);
    expect(drawn("rtl", schema.node("callout", null, [p("Note"), p("ملاحظة")]))).toEqual(["callout(Noteملاحظة) ltr", "paragraph(ملاحظة) rtl"]);
  });

  it("do not take along what stands as the interface does: databases, code and tables", () => {
    expect(drawn("ltr", list(item(p("واحد"), schema.node("databaseBlock"), schema.node("table", null, [p("Room"), p("غرفة")]))))).toEqual([
      "listItem(واحدRoomغرفة) rtl",
      "databaseBlock() ltr",
      "table(Roomغرفة) ltr",
      "paragraph(غرفة) rtl",
    ]);
  });
});

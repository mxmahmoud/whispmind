import { afterEach, describe, expect, it, vi } from "vitest";
import { getSchema, Node as TiptapNode } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Node } from "@tiptap/pm/model";
import { EditorState, TextSelection, type Plugin, type Transaction } from "@tiptap/pm/state";
import type { DecorationSet } from "@tiptap/pm/view";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { directionOf, formatDate, listText, setLocaleResolver, t, tIn } from "@whispmind/shared";
import { Avatar } from "../src/components/Avatar";
import { dirFor, inlineKey, inlineScroll, inlineSign, onward, setInlineScroll, textDirection, uiDir, watchFields } from "../src/lib/direction";
import { BlockDirection, contentDirection, directionBlocks, type DrawnBlock } from "../src/editor/blockDirection";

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

  it("is found by the browser for figures without a letter, which would be turned round in an interface from right to left", () => {
    const figures = ["+49 30 123456", "-5", "12 / 3 = 4", "(1) 20 %"];
    for (const text of figures) expect(dirFor(text), text).toBeUndefined();
    page("rtl");
    for (const text of figures) expect(dirFor(text), text).toBe("auto");
    for (const text of ["42", "3.5", "17:30", "1,250.00", "…", "😀", ""]) expect(dirFor(text), text).toBeUndefined();
    expect(dirFor("+49 غرفة")).toBe("rtl");
  });

  it("is that of what is typed in a field, also while it has no letter", () => {
    class Field {
      dir = "";
      type = "text";
      value = "";
      matches = () => false;
      removeAttribute = () => void (this.dir = "");
    }
    const heard: Record<string, (e: unknown) => void> = {};
    vi.stubGlobal("HTMLInputElement", Field);
    vi.stubGlobal("HTMLTextAreaElement", class {});
    vi.stubGlobal("document", { documentElement: { dir: "rtl" }, addEventListener: (type: string, on: (e: unknown) => void) => void (heard[type] = on) });
    watchFields();
    const field = new Field();
    const typed = (value: string) => {
      field.value = value;
      heard.input!({ target: field });
      return field.dir;
    };
    expect(["+49 30", "Room", "غرفة", "7", ""].map(typed)).toEqual(["auto", "ltr", "rtl", "", ""]);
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

describe("names in a sentence from right to left", () => {
  afterEach(() => setLocaleResolver(() => "en"));
  const kept = (value: string) => tIn("ar", "diagnostics.from", { path: value }).replace("قبلها: ", "");

  it("are kept together where a sign at their ends would go to the wrong side", () => {
    for (const value of ["/account", "Room (2)", "6.4.1-dev", ".zip", "Rooms!", "Lobby غرفة"]) expect(kept(value), value).toBe(`\u2068${value}\u2069`);
    // Without a letter there is no direction to find: from left to right.
    for (const value of ["-5", "2026-11-15", "+3"]) expect(kept(value), value).toBe(`\u2066${value}\u2069`);
  });

  it("have no marks where they read right anyway, nor an address, which a mail makes a link of", () => {
    for (const value of ["Whispmind", "Lakeside Hotel 2", "الغرفة 7 (كبيرة)", "«Lobby»", "17:30", "12", "", "https://example.com/reset?token=a-b_"]) expect(kept(value), value).toBe(value);
  });

  it("stand by themselves beside an arrow, which would else point at the first one", () => {
    const change = { from: "old@example.com", to: "new@example.com" };
    expect(tIn("ar", "audit.detail.emailChange", change)).toBe("\u2068old@example.com\u2069 ← \u2068new@example.com\u2069");
    expect(tIn("ar", "audit.detail.roleChange", { from: "قارئ", to: "Host" })).toBe("الدور: قارئ ← \u2068Host\u2069");
    expect(tIn("en", "audit.detail.emailChange", change)).toBe("old@example.com → new@example.com");
  });

  it("stay as they are in the languages from left to right, and in what becomes the name of something", () => {
    expect(tIn("de", "diagnostics.from", { path: "/account" })).toContain(": /account");
    expect(tIn("ar", "view.copyName", { name: "Rooms (2)" })).toBe("Rooms (2) (نسخة)");
  });

  it("follow each other with the comma of the language", () => {
    expect(listText(["Lobby", "Garden (2)"])).toBe("Lobby, Garden (2)");
    expect(listText(["الردهة", "Garden (2)"], "ar")).toBe("الردهة، \u2068Garden (2)\u2069");
    setLocaleResolver(() => "ar");
    expect(listText(["الردهة", "الحديقة"])).toBe("الردهة، الحديقة");
    // Each by itself, so that the first one stands on the right; a sentence adds no marks to them.
    expect(t("ai.changes.left", { items: listText(["Lobby", "Garden"]) })).toBe("بقي هذا كما كان: \u2068Lobby\u2069، \u2068Garden\u2069.");
    expect(listText(["Lobby"])).toBe("Lobby");
  });
});

describe("the initials of a name", () => {
  const initials = (name: string) => renderToStaticMarkup(createElement(Avatar, { name, url: null })).split(/<[^>]*>/).join("");

  it("stand apart in Arabic, where the letters would join to another word", () => {
    expect(initials("Ada Lindqvist")).toBe("AL");
    expect(initials("ليلى نجم")).toBe("ل\u200cن");
    expect(initials("كريم")).toBe("ك");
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
  const atom = (name: string, inline = false) => TiptapNode.create({ name, group: inline ? "inline" : "block", inline, atom: true });
  const schema = getSchema([StarterKit, box("callout", "block+"), box("nestedBlock", "block+"), box("table", "paragraph+"), atom("databaseBlock"), atom("image"), atom("tableOfContents"), atom("pageLink", true)]);
  const p = (text = "") => schema.node("paragraph", null, text ? [schema.text(text)] : []);
  const item = (...blocks: Node[]) => schema.node("listItem", null, blocks);
  const list = (...items: Node[]) => schema.node("bulletList", null, items);
  const under = (...blocks: Node[]) => schema.node("nestedBlock", null, blocks);
  /** The blocks found, each as its kind, its text, its direction and how far in it is, if that is said. */
  const named = (doc: Node, blocks: DrawnBlock[]) =>
    blocks.map(({ pos, size, dir, inset }) => {
      const node = doc.nodeAt(pos)!;
      expect(node.nodeSize).toBe(size);
      return `${node.type.name}(${node.textContent}) ${dir}${inset ? ` +${inset}` : ""}`;
    });
  const drawn = (ui: "ltr" | "rtl", ...blocks: Node[]) => {
    const doc = schema.node("doc", null, blocks);
    return named(doc, directionBlocks(doc, ui));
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
    expect(drawn("ltr", list(item(p("واحد"), list(item(p("اثنان")), item(p("three"))))))).toEqual(["listItem(واحداثنانthree) rtl", "listItem(three) ltr +1"]);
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

  it("are lines of figures in a page from right to left, which stay at its side, but no lone number", () => {
    expect(drawn("rtl", p("+49 30 123456"), p("-5"), p("42"), list(item(p("12 / 3 = 4"))))).toEqual(["paragraph(+49 30 123456) auto", "paragraph(-5) auto", "paragraph(12 / 3 = 4) auto"]);
    expect(drawn("ltr", p("+49 30 123456"), p("-5"))).toEqual([]);
    // One with a link to a page goes by what is around it: the name of that page has letters.
    expect(drawn("rtl", schema.node("paragraph", null, [schema.text("1) "), schema.node("pageLink")]))).toEqual([]);
  });

  it("stand on their own side as far in as they are nested", () => {
    // Under an Arabic item one step, and as deep as its third level; an item that turns back counts the steps its side has already.
    expect(drawn("ltr", list(item(p("Room")), item(p("واحد"), list(item(p("اثنان"), list(item(p("three"))))))))).toEqual(["listItem(واحداثنانthree) rtl", "listItem(three) ltr +2"]);
    expect(drawn("ltr", list(item(p("One"), list(item(p("اثنان"), list(item(p("three"))))))))).toEqual(["listItem(اثنانthree) rtl +1", "listItem(three) ltr +1"]);
    expect(drawn("rtl", list(item(p("One"))))).toEqual(["listItem(One) ltr"]);
    // Blocks indented under another one; the first stands beside nothing.
    expect(drawn("ltr", under(p("واحد"), p("two"), p("ثلاثة")))).toEqual(["nestedBlock(واحدtwoثلاثة) rtl", "paragraph(two) ltr +1"]);
    expect(drawn("ltr", under(p("One"), under(p("اثنان"), p("three"))))).toEqual(["nestedBlock(اثنانthree) rtl +1", "paragraph(three) ltr +1"]);
    // A box begins anew.
    expect(drawn("ltr", list(item(p("One"), schema.node("callout", null, [p("Two"), list(item(p("ثلاثة")))]))))).toEqual(["listItem(ثلاثة) rtl"]);
  });

  it("go by the page where it has a direction of its own, but for what speaks the reader's language", () => {
    const table = schema.node("table", null, [p("Day"), p("Guests")]);
    const doc = schema.node("doc", null, [p("Rooms"), table, schema.node("image"), schema.node("tableOfContents"), schema.node("databaseBlock"), p("الغرف"), p("+49 30")]);
    expect(named(doc, directionBlocks(doc, "rtl", "ltr"))).toEqual(["databaseBlock() rtl", "paragraph(الغرف) rtl"]);
    expect(named(doc, directionBlocks(doc, "ltr", "rtl"))).toEqual(["paragraph(Rooms) ltr", "paragraph(Day) ltr", "paragraph(Guests) ltr", "databaseBlock() ltr", "paragraph(+49 30) auto"]);
  });

  it("have the direction of a page from its first text with a letter, not from its code", () => {
    const code = schema.node("codeBlock", null, [schema.text("a()")]);
    const of = (...blocks: Node[]) => contentDirection(schema.node("doc", null, blocks).toJSON() as Parameters<typeof contentDirection>[0]);
    expect(of(p(), p("12 €"), code, list(item(p("الغرف"))), p("Rooms"))).toBe("rtl");
    expect(of(p("Rooms"), p("الغرف"))).toBe("ltr");
    expect(of(p("12 €"), code)).toBeNull();
  });

  describe("while the page changes", () => {
    const start = (ui: "ltr" | "rtl", ...blocks: Node[]) => {
      page(ui);
      const [plugin] = (BlockDirection.config.addProseMirrorPlugins as (this: unknown) => Plugin<DecorationSet>[]).call({ options: { page: null } });
      let state = EditorState.create({ doc: schema.node("doc", null, blocks), plugins: [plugin!] });
      const set = () => plugin!.getState(state)!;
      return {
        change: (make: (tr: Transaction) => Transaction) => void (state = state.apply(make(state.tr))),
        set,
        /** What is drawn, and what a page that is opened like that would have. */
        both: () => {
          const said = (d: { from: number; to: number; type?: unknown }) => `${d.from}-${d.to} ${JSON.stringify((d.type as { attrs: unknown }).attrs)}`;
          const fresh = plugin!.spec.state!.init({}, state) as DecorationSet;
          return [set(), fresh].map((s) => (s.find() as Parameters<typeof said>[0][]).map(said).sort());
        },
      };
    };

    it("are those of a page opened anew", () => {
      const editor = start("rtl", p("Rooms"), p("الغرف"), list(item(p("One"), list(item(p("اثنان"))))), p("-5"), p("Towels"));
      const changes: ((tr: Transaction) => Transaction)[] = [
        (tr) => tr.insertText("New ", 1),
        (tr) => tr.insertText("غرفة ", 1),
        (tr) => tr.split(4),
        (tr) => tr.insert(0, p("Garden")),
        (tr) => tr.delete(0, 9),
        (tr) => tr.join(tr.doc.child(0).nodeSize),
        (tr) => tr.insertText("Bar ", tr.doc.content.size - 10),
        (tr) => tr.replaceWith(0, tr.doc.content.size, [p("One"), under(p("اثنان"), p("three"))]),
        (tr) => tr.replaceWith(0, tr.doc.content.size, [p("الغرف")]),
        (tr) => tr.insertText("Rooms ", 1),
      ];
      for (const [i, make] of changes.entries()) {
        editor.change(make);
        const [now, fresh] = editor.both();
        expect(now, `change ${i}`).toEqual(fresh);
      }
      expect(editor.both()[0]).toHaveLength(1);
    });

    it("stay as they are while a word for a menu is typed, and go by it once it is left there", () => {
      const said = (editor: ReturnType<typeof start>) => editor.set().find().map((d) => (d as unknown as { type: { attrs: { dir: string } } }).type.attrs.dir);
      const cursor = (at: number) => (tr: Transaction) => tr.setSelection(TextSelection.create(tr.doc, at));
      for (const word of ["/table", "@Room", "/2"]) {
        const editor = start("rtl", p("الغرف"), p());
        editor.change(cursor(8));
        for (const letter of word) editor.change((tr) => tr.insertText(letter));
        expect(said(editor), word).toEqual([]);
        // On with the text: "@Room 7" is one.
        editor.change((tr) => tr.insertText(" 7 b"));
        expect(said(editor), word).toEqual(["ltr"]);
      }
      const editor = start("rtl", p("الغرف"), list(item(p())));
      editor.change(cursor(10));
      editor.change((tr) => tr.insertText("/table"));
      expect(said(editor)).toEqual([]);
      editor.change(cursor(1));
      expect(said(editor)).toEqual(["ltr"]);
      // In a text it changes nothing.
      const line = start("rtl", p("Rooms "));
      line.change(cursor(7));
      line.change((tr) => tr.insertText("/table"));
      expect(said(line)).toEqual(["ltr"]);
    });

    it("are drawn anew only where it did: the others stay the same ones", () => {
      const editor = start("rtl", ...Array.from({ length: 50 }, (_, i) => p(`Room ${i}`)));
      const before = new Set(editor.set().find());
      expect(before.size).toBe(50);
      // Typed in the last one: what stands before it isn't touched.
      editor.change((tr) => tr.insertText("a", tr.doc.content.size - 1));
      const after = editor.set().find();
      expect(after).toHaveLength(50);
      const types = new Set([...before].map((d) => (d as unknown as { type: object }).type));
      expect(after.filter((d) => types.has((d as unknown as { type: object }).type))).toHaveLength(50);
    });
  });
});

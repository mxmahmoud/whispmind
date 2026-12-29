import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// A published page looks the same to every visitor: its columns, tables and images stand as in the language it is written in, not as in
// that of the visitor's browser. What is drawn against that is in direction.test.ts.

const { made } = vi.hoisted(() => {
  // The editor's modules and the shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), addEventListener: () => {}, head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
  /** The extensions of the views that were drawn. */
  return { made: [] as { name: string; options: { page?: unknown } }[][] };
});
vi.mock("@tiptap/react", async (original) => ({
  ...(await original<object>()),
  useEditor: ({ extensions }: { extensions: (typeof made)[number] }) => (made.push(extensions), null),
  EditorContent: ({ dir }: { dir?: string }) => <div dir={dir} />,
}));
vi.mock("../src/plugins/registry", async (original) => ({ ...(await original<object>()), usePlugins: () => ({ data: [], isError: false }) }));

import { PublicContent } from "../src/editor/PublicContent";
import { DateMentionView } from "../src/editor/DateMentionView";
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: null }) }));

const visitor = (dir: string) => void (document.documentElement.dir = dir);
afterEach(() => visitor(""));

/** The direction of the box around the content, and the one its blocks are drawn against. */
function drawn(title: string, ...lines: string[]) {
  const content = { type: "doc", content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) };
  const html = renderToStaticMarkup(<PublicContent content={content} token="t" title={title} />);
  return [/dir="(\w+)"/.exec(html)?.[1] ?? null, made.at(-1)!.find((e) => e.name === "blockDirection")!.options.page];
}

describe("the direction of a published page", () => {
  it("is that of its text, else of its title, else of the visitor", () => {
    visitor("rtl");
    expect(drawn("غرف", "+49 30 123456", "Step 1")).toEqual(["ltr", "ltr"]);
    expect(drawn("Rooms", "12")).toEqual(["ltr", "ltr"]);
    expect(drawn("", "12")).toEqual([null, "rtl"]);
    visitor("ltr");
    expect(drawn("Rooms", "الخطوة 1")).toEqual(["rtl", "rtl"]);
  });

  it("is said only where it isn't that of the visitor", () => {
    expect(drawn("Rooms", "Step 1")).toEqual([null, "ltr"]);
    visitor("rtl");
    expect(drawn("الغرف", "الخطوة 1")).toEqual([null, "rtl"]);
  });
});

describe("a date in the text", () => {
  it("reads as the interface that writes it, whatever the text around it does", () => {
    const props = { node: { attrs: { date: "2027-01-05T14:00", reminder: null } }, editor: { isEditable: false } } as unknown as Parameters<typeof DateMentionView>[0];
    const html = () => /<span dir="(\w+)" role="button"/.exec(renderToStaticMarkup(<DateMentionView {...props} />))?.[1];
    expect(html()).toBe("ltr");
    visitor("rtl");
    expect(html()).toBe("rtl");
  });
});

import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { fillY, yDocToProsemirrorJSON, type ProseMirrorNode } from "../src/collab.js";
import { pages } from "../src/db/schema.js";
import { exportPagesZip } from "../src/export.js";
import { toMarkdown } from "../src/markdown.js";
import { getPageMeta } from "../src/pages.js";
import { listSyncedBlocks } from "../src/synced-blocks.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

const links = { file: () => null, page: () => null };
const text = (value: string, ...marks: string[]): ProseMirrorNode => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const line = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "paragraph", content });
const markdown = (...content: ProseMirrorNode[]) => toMarkdown({ type: "doc", content: [line(...content)] }, links);
const equation = (latex: string) => ({ type: "mathInline", attrs: { latex } });

/** What a page holds once these are written into it. */
function stored(...content: ProseMirrorNode[]) {
  const doc = new Y.Doc();
  fillY(doc.getXmlFragment("default"), [line(...content)]);
  return yDocToProsemirrorJSON(doc).content![0]!.content;
}

/**
 * How much longer something four times as long takes: about 4 when the time grows with the size, 16 when it grows with its
 * square. Counted in processor time of this thread, the least of a few tries, as in import-files.test.ts.
 */
function growth(make: (n: number) => () => unknown, n: number): number {
  const [small, large] = [make(n), make(4 * n)];
  const time = (work: () => unknown) => {
    const from = process.threadCpuUsage();
    for (let times = 1; ; times++) {
      work();
      const { user, system } = process.threadCpuUsage(from);
      if (user + system >= 50_000) return (user + system) / times;
    }
  };
  time(small);
  let [a, b] = [Infinity, Infinity];
  for (let i = 0; i < 6; i++) {
    a = Math.min(a, time(small));
    b = Math.min(b, time(large));
    if (i >= 1 && b / a < 6) break;
  }
  return b / a;
}

describe("long lines", () => {
  it.each<[string, (n: number) => () => unknown, number]>([
    ["many dollars", (n) => () => markdown(text("$".repeat(n))), 5_000],
    ["spaces within bold", (n) => () => markdown(text(`a${" ".repeat(n)}b`, "bold")), 10_000],
    ["spaces within an equation", (n) => () => markdown(equation(`a${" ".repeat(n)}b`)), 10_000],
    [
      "many pieces, every other one bold",
      (n) => {
        const pieces = Array.from({ length: n }, (_, i) => (i % 2 ? text("a ", "bold") : text("b ")));
        return () => stored(...pieces);
      },
      5_000,
    ],
  ])(
    "take time in proportion to their size: %s",
    (_name, make, n) => {
      expect(growth(make, n)).toBeLessThan(10);
    },
    60_000,
  );

  it("are written as Markdown as before", () => {
    expect(markdown(text("between $5 and $10"))).toBe("between \\$5 and \\$10");
    expect(markdown(text("only $5"))).toBe("only $5");
    expect(markdown(text("$_$"))).toBe("\\$\\_\\$");
    expect(markdown(text("$5 and $10", "code"))).toBe("`$5 and $10`");
    expect(markdown(text("a"), text("  bold\u00a0", "bold"), text("b"))).toBe("a  **bold**\u00a0b");
    expect(markdown(text("a"), text(" both ", "bold", "underline"), text("b"))).toBe("a <u>**both**</u> b");
    expect(markdown(text("a"), text("   ", "bold", "italic"), text("b"))).toBe("a   b");
    expect(markdown(equation(" x =  1 \n \t\n  + 2\r\n\n+ 3 "))).toBe("$x =  1 + 2 + 3$");
  });

  it("are stored piece by piece as they are given, neighbours with the same marks as one", () => {
    const link = (value: string, href: string): ProseMirrorNode => ({ type: "text", text: value, marks: [{ type: "link", attrs: { href, target: null } }] });
    const pieces = [text("one "), text("two ", "bold"), text("three ", "bold", "italic"), text("four "), link("five", "/a"), link("six", "/b"), text("\n")];
    expect(stored(...pieces)).toEqual(pieces);
    expect(stored(text("a\n", "bold"))).toEqual([text("a\n", "bold")]);
    expect(stored(text("a"), text("b"), text("c", "bold"), text("d", "bold"), link("e", "/a"), link("f", "/a"), text("\n"), text("\n"))).toEqual([
      text("ab"),
      text("cd", "bold"),
      link("ef", "/a"),
      text("\n\n"),
    ]);
  });
});

describe("many of one kind", () => {
  let app: FastifyInstance;
  let boris: Client;
  let ws: string;

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    ws = await boris.personalWorkspace();
  });

  it("the list of synced blocks takes time in proportion to their text, and shows it as before", async () => {
    const userId = await boris.id();
    const host = await boris.createPage(ws, "Ideas");
    const previews = (contentText: string) => {
      app.db.delete(pages).where(eq(pages.kind, "block")).run();
      app.db.insert(pages).values({ id: randomUUID(), workspaceId: ws, parentId: host, kind: "block", contentText }).run();
      return listSyncedBlocks(app.db, userId, "").map((block) => block.preview);
    };
    expect(previews(" One  line \n\n \t\n two\r\nthree\u00a0 ")).toEqual(["One line · two · three"]);
    const run = (n: number) => {
      const contentText = `a${" ".repeat(n)}b`;
      return () => previews(contentText);
    };
    expect(growth(run, 20_000)).toBeLessThan(10);
  }, 60_000);

  it("an export of many pages with the same title looks at each name a few times, not once for each before it", async () => {
    const root = await boris.createPage(ws, "Ideas");
    const rows = Array.from({ length: 1_000 }, (_, i) => ({ id: randomUUID(), workspaceId: ws, parentId: root, position: i, title: "" }));
    for (const row of rows) app.db.insert(pages).values(row).run();
    const compared = vi.spyOn(String.prototype, "normalize");
    const zip = exportPagesZip(app.db, app.config.dataDir, await boris.id(), [getPageMeta(app.db, root)!]);
    const times = compared.mock.calls.length;
    compared.mockRestore();
    expect(zip).toBeTruthy();
    expect(times).toBeGreaterThan(1_000);
    expect(times).toBeLessThan(5_000);
  });
});

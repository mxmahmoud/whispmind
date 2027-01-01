import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { prosemirrorToText, readContent, setProsemirrorJSON, yDocToProsemirrorJSON, type ProseMirrorNode } from "../src/collab.js";
import { openDb } from "../src/db/index.js";
import { pages, workspaces } from "../src/db/schema.js";
import { parseHtml } from "../src/html-in.js";
import { toMarkdown } from "../src/markdown.js";
import { blocksToDoc } from "../src/notion/blocks.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/*
 * Blocks indented under another one (nestedBlock): the first is the one they are under. Nothing in the app makes one yet, but every part
 * of it knows them, so that a page that has some keeps them.
 */

const p = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string): ProseMirrorNode => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const nested = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "nestedBlock", content });
const cell = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "tableCell", content });
const OUTLINE: ProseMirrorNode = { type: "doc", content: [nested(heading("Engine"), p("Rod"), nested(p("Piston"), p("Ring"))), p("End")] };
const none = { file: () => null, page: () => null };

describe("blocks indented under another one", () => {
  it("are kept by live editing, and read for the search with a line for each", () => {
    const doc = new Y.Doc();
    setProsemirrorJSON(doc, OUTLINE);
    expect(yDocToProsemirrorJSON(doc)).toEqual(OUTLINE);
    expect(prosemirrorToText(OUTLINE).split("\n")).toEqual(["Engine", "Rod", "Piston", "Ring", "End"]);
  });

  it("are written to Markdown one after the other, also in the cell of a table", () => {
    expect(toMarkdown(OUTLINE, none)).toBe("## Engine\n\nRod\n\nPiston\n\nRing\n\nEnd");
    const table: ProseMirrorNode = { type: "table", content: [{ type: "tableRow", content: [cell(nested(p("Rod"), nested(p("Piston"), p("Ring")))), cell(p("7"))] }] };
    expect(toMarkdown({ type: "doc", content: [table] }, none)).toContain("| Rod<br>Piston<br>Ring | 7 |");
  });

  it("are read from the HTML of other tools, which indents them, and from a saved page of this app", () => {
    const { doc } = parseHtml('<p>Parent</p>\n<div class="indented"><p>Child</p>\n<div class="indented"><p>Grandchild</p></div></div>\n<div class="indented"><p>Second</p></div><p>After</p>');
    expect(doc.content).toEqual([nested(p("Parent"), nested(p("Child"), p("Grandchild")), p("Second")), p("After")]);
    // With nothing to be under, they stay as they are.
    expect(parseHtml('<div class="indented"><p>Alone</p></div>').doc.content).toEqual([p("Alone")]);
    expect(parseHtml('Words <div class="indented"><p>Alone</p></div>').doc.content).toEqual([p("Words"), p("Alone")]);
    expect(parseHtml('<div data-nested="" class="nested-block"><p>Parent</p><p>Child</p></div>').doc.content).toEqual([nested(p("Parent"), p("Child"))]);
  });

  it("are read from a file with very many of them in a moment", () => {
    const at = performance.now();
    const { doc } = parseHtml(`<p>Parent</p>${'<div class="indented"><p>Child</p></div>'.repeat(20_000)}`);
    expect(doc.content![0]!.content).toHaveLength(20_001);
    expect(performance.now() - at).toBeLessThan(10_000);
  });

  it("stay under a paragraph and a heading that come from Notion", async () => {
    const annotations = { bold: false, italic: false, strikethrough: false, underline: false, code: false, color: "default" };
    const text = (s: string) => [{ type: "text", plain_text: s, href: null, annotations, text: { content: s } }];
    const block = (id: string, type: string, children?: unknown[]) =>
      ({ object: "block", id, type, has_children: !!children, [type]: { rich_text: text(id) }, ...(children ? { children } : {}) }) as never;
    const doc = await blocksToDoc(
      [block("Parent", "paragraph", [block("Child", "paragraph", [block("Grandchild", "paragraph")]), block("Item", "bulleted_list_item")]), block("Title", "heading_2", [block("Below", "paragraph")]), block("Alone", "paragraph")],
      { pageFor: () => null, saveFile: async () => null, note: () => {} },
    );
    const list: ProseMirrorNode = { type: "bulletList", content: [{ type: "listItem", content: [p("Item")] }] };
    expect(doc.content).toEqual([nested(p("Parent"), nested(p("Child"), p("Grandchild")), list), nested(heading("Title"), p("Below")), p("Alone")]);
  });

  describe("in a page", () => {
    let app: FastifyInstance;
    let boris: Client;
    let space: string;
    let page: string;
    const stored = (id: string) => readContent(app.collab, app.db, id);
    beforeEach(async () => {
      app = await makeApp();
      boris = await setupAdmin(app);
      space = await boris.personalWorkspace();
      page = await boris.createPage(space, "Notes");
      const res = await boris.put(`/api/pages/${page}/content`, { content: OUTLINE });
      expect(res.statusCode, res.body).toBe(200);
    });
    afterEach(() => app.close());

    it("are taken from a program and given back to it, and found by the search", async () => {
      expect(stored(page)).toEqual(OUTLINE);
      const read = (await boris.get(`/api/pages/${page}/content`)).json();
      expect(read.markdown).toContain("Piston");
      expect((await boris.put(`/api/pages/${page}/content`, { content: stored(page) })).statusCode).toBe(200);
      expect(stored(page)).toEqual(OUTLINE);
      expect((await boris.get("/api/search?q=piston")).json().results).toHaveLength(1);
    });

    it("are on a public page, in a copy, in a synced block and in a template file as they are", async () => {
      const { token } = (await boris.put(`/api/pages/${page}/public-link`, {})).json().link;
      expect((await new Client(app).get(`/api/public/${token}/pages/${page}`)).json().page.content).toEqual(OUTLINE);
      const copy = (await boris.post(`/api/pages/${page}/duplicate`, {})).json().page.id;
      expect(stored(copy)).toEqual(OUTLINE);
      const block = (await boris.post(`/api/pages/${page}/synced-blocks`, { content: OUTLINE.content })).json().id;
      expect(stored(block)).toEqual(OUTLINE);
      await boris.patch(`/api/pages/${page}`, { template: true });
      const file = (await boris.get(`/api/gallery/${page}/file`)).json();
      expect(file.pages[0].content).toEqual(OUTLINE);
    });

    it("stay whole when the section before them is rewritten, and a heading among them isn't taken alone", async () => {
      const part = (title: string) => ({ ...heading(title), content: [{ type: "text", text: title }] });
      const under = nested(part("Brakes"), p("Disc"));
      const among = nested(p("See also"), { ...part("Lights"), attrs: { level: 1 } });
      const write = async (...content: ProseMirrorNode[]) => expect((await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content } })).statusCode).toBe(200);
      const rewrite = (title: string, more: object = {}) => boris.put(`/api/pages/${page}/section`, { heading: title, markdown: "New", ...more });
      await write(part("Wheels"), p("Four"), under, p("Pads"), among, p("End"));
      for (const keep of [false, true]) {
        const res = await rewrite("Wheels", { keep, confirmLoss: true });
        expect(res.json(), res.body).toMatchObject({ replacedBlocks: 1, insertedBlocks: 1 });
        expect(stored(page).content).toEqual([part("Wheels"), p("New"), under, p("Pads"), among, p("End")]);
      }
      expect((await boris.get(`/api/pages/${page}/content?section=Wheels`)).json().markdown).toBe("New");
      const refused = await rewrite("Brakes");
      expect(refused.statusCode).toBe(400);
      expect(refused.json().message).toContain("indented under it");
      // One of a lower level is part of the section, as it is where it stands by itself.
      await write(part("Wheels"), nested({ ...part("Tyres"), attrs: { level: 3 } }, p("Winter")), part("Brakes"));
      expect((await rewrite("Wheels")).json()).toMatchObject({ replacedBlocks: 1 });
      expect(stored(page).content).toEqual([part("Wheels"), p("New"), part("Brakes")]);
    });

    it("come back with an older version of the page, all of it or that one block", async () => {
      await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [p("End")] } });
      const versions = (await boris.get(`/api/pages/${page}/history`)).json().versions as { id: string }[];
      const contents = await Promise.all(versions.map(async ({ id }) => ({ id, content: (await boris.get(`/api/pages/${page}/history/${id}`)).json().content as ProseMirrorNode })));
      const version = contents.find(({ content }) => content.content?.[0]?.type === "nestedBlock")!;
      const one = await boris.post(`/api/pages/${page}/history/${version.id}/restore-block`, { path: [0] });
      expect(one.statusCode, one.body).toBe(200);
      expect(stored(page).content!.map((n) => n.type).sort()).toEqual(["nestedBlock", "paragraph"]);
      expect((await boris.post(`/api/pages/${page}/history/${version.id}/restore`, {})).statusCode).toBe(200);
      expect(stored(page)).toEqual(OUTLINE);
    });
  });

  it("don't keep the server from starting on a data folder that has them", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-outline-"));
    const file = path.join(folder, "nootion.db");
    const db = openDb(file);
    db.insert(workspaces).values({ id: "space", name: "Ideas", kind: "shared" }).run();
    db.insert(pages).values({ id: "page", workspaceId: "space", contentJson: OUTLINE }).run();
    // The mark of the original's release that makes them.
    db.$client.exec("ALTER TABLE public_forms ADD config_hash text");
    db.$client.close();
    const again = openDb(file);
    expect(again.select().from(pages).where(eq(pages.id, "page")).get()!.contentJson).toEqual(OUTLINE);
    again.$client.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
});

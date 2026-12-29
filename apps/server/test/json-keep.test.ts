import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { blockNames, CONTENT_FIELD, editContent, readContent, readDoc, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { contentRevision } from "../src/dashboard-blocks.js";
import { pages, reminders } from "../src/db/schema.js";

/* A page read as the editor's JSON, changed and sent back (PUT /pages/:id/content): only the blocks that differ are written. */

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let space: string;
let page: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  space = (await boris.post("/api/workspaces", { name: "Hotel" })).json().workspace.id;
  page = await boris.createPage(space, "Rooms");
});
afterEach(async () => {
  await app.close();
});

type Node = ProseMirrorNode;
const text = (value: string, ...marks: { type: string; attrs?: Record<string, unknown> }[]): Node => ({ type: "text", text: value, ...(marks.length ? { marks } : {}) });
const p = (value: string | Node[] = "", attrs?: Record<string, unknown>): Node => ({ type: "paragraph", ...(attrs ? { attrs } : {}), ...(value.length ? { content: typeof value === "string" ? [text(value)] : value } : {}) });
const columns = (...content: Node[][]): Node => ({ type: "columns", content: content.map((c) => ({ type: "column", content: c })) });
const button = (id: string, label: string): Node => ({ type: "buttonBlock", attrs: { id, config: { label, color: "default", steps: [], form: null } } });
const mention = (id: string, userId: string, by: string): Node => ({ type: "userMention", attrs: { id, userId, name: "Somebody", by } });
const date = (id: string, remindUser: string): Node => ({
  type: "dateMention",
  attrs: { id, date: "2099-01-05", reminder: 0, remindAt: "2099-01-05T08:00:00.000Z", remindUser },
});
/** A block of each sort, with the attributes and marks that the editor gives them. */
const everything = (): Node[] => [
  { type: "heading", attrs: { level: 2, color: "red" }, content: [text("Sea view")] },
  p([text("Blue ", { type: "textColor", attrs: { color: "blue" } }), text("link", { type: "link", attrs: { href: "https://example.org", target: "_blank", rel: "noopener", class: null } })]),
  p(),
  columns([p("Left"), { type: "chart", attrs: { databaseId: "d", blockId: "c1", hidden: false } }], [p("Right")]),
  { type: "image", attrs: { src: "/api/attachments/00000000-0000-4000-8000-000000000003", alt: "Lobby", width: 300, crop: { x: 0.1, y: 0, w: 0.5, h: 1, r: 1 } } },
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("Towels")] }] },
  p([mention("m0", "nobody", "nobody"), text(" on "), date("d0", "nobody")]),
  button("b0", "Book"),
  { type: "plugin_map__map", attrs: { data: '{"databaseId":"d"}' } },
];

const set = (...content: Node[]) => writeContent(app.collab, app.db, page, { type: "doc", content }, null);
const stored = () => readContent(app.collab, app.db, page);
const blocks = () => stored().content ?? [];
const names = () => blockNames(readDoc(app.collab, app.db, page));
const versions = async () => (await boris.get(`/api/pages/${page}/history`)).json().versions as { id: string }[];
const version = async (id: string) => (await boris.get(`/api/pages/${page}/history/${id}`)).json().content.content as Node[];
const read = async (client = boris) => (await client.get(`/api/pages/${page}/content`)).json().content as { type: string; content: Node[] };
const send = (body: object, client = boris) => client.put(`/api/pages/${page}/content`, body);
const put = (content: Node[], more: object = {}, client = boris) => send({ content: { type: "doc", content }, ...more }, client);
const code = (res: { statusCode: number; json(): { error?: string } }) => [res.statusCode, res.json().error];
const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode !== 200) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
const updated = () => app.db.select({ at: pages.updatedAt, by: pages.updatedBy }).from(pages).where(eq(pages.id, page)).get();
/** How many of the blocks have the place in the document that they had. */
const kept = (before: (string | null)[]) => names().filter((name) => before.includes(name)).length;
/** The page open in an editor of `client`'s, as far as the server is concerned. */
const open = async (id: string, work: (doc: Y.Doc) => Promise<void>) => {
  const connection = await app.collab.openDirectConnection(page, { writer: id } as never);
  try {
    await work(app.collab.documents.get(page)!);
  } finally {
    await connection.disconnect();
  }
};

describe("a page written back as the editor's JSON", () => {
  it("writes nothing when it comes back as it was read, open or not", async () => {
    await set(...everything());
    const [before, was, at] = [blocks(), names(), updated()];
    const answer = { ok: true, revision: contentRevision(stored()) };
    expect(ok(await send({ content: await read() }))).toEqual(answer);
    // Attributes without a value are none, whoever writes them out.
    const written = (node: Node): Node => ({ ...node, ...(node.type === "text" ? {} : { attrs: { ...node.attrs, blockId: node.attrs?.blockId ?? null }, content: (node.content ?? []).map(written) }) });
    expect(ok(await put(before.map(written)))).toEqual(answer);
    expect(await versions()).toEqual([]);
    await open(borisId, async () => {
      // Opened, it has a version of what was there.
      const made = await versions();
      expect(ok(await send({ content: await read() }))).toEqual(answer);
      expect([blocks(), names(), updated(), await versions()]).toEqual([before, was, at, made]);
    });
  });

  it("writes the one block that was changed among 300", async () => {
    await set(...Array.from({ length: 300 }, (_, i) => p(`Room ${i}`)));
    const was = names();
    const sent = (await read()).content;
    sent[150] = p("Room 150, with a balcony");
    const { revision } = ok(await put(sent));
    expect(blocks()).toEqual(sent);
    expect(revision).toBe(contentRevision(await read()));
    expect(names().flatMap((name, i) => (name === was[i] ? [] : [i]))).toEqual([150]);
    expect(await version((await versions())[0]!.id)).toHaveLength(300);
    // The rest of the answer's revision goes on from there.
    ok(await put(sent.slice(1), { expectedRevision: revision }));
    expect(names()).toEqual([...was.slice(1, 150), names()[149], ...was.slice(151)]);
  });

  it("makes only the block anew that was moved, and takes out one of two equal ones", async () => {
    await set(p("Top"), ...everything(), p("Twin"), p("Between"), p("Twin"), p("End"));
    const was = names();
    const [top, ...rest] = (await read()).content;
    ok(await put([...rest, top!]));
    expect(blocks()).toEqual([...rest, top]);
    expect(names().slice(0, -1)).toEqual(was.slice(1));

    const twins = blocks().flatMap((node, i) => (JSON.stringify(node) === JSON.stringify(p("Twin")) ? [i] : []));
    const now = names();
    ok(await put(blocks().filter((_, i) => i !== twins[0])));
    expect(blocks().filter((node) => JSON.stringify(node) === JSON.stringify(p("Twin")))).toHaveLength(1);
    expect(kept(now)).toBe(now.length - 1);
  });

  it("keeps what others type meanwhile in the blocks that come back as they were read, also on a device that was offline", async () => {
    await set(p("Breakfast"), p("Dinner"), p("Pool"));
    await open(borisId, async (doc) => {
      // Somebody's device, which has the page as it is now.
      const device = new Y.Doc();
      Y.applyUpdate(device, Y.encodeStateAsUpdate(doc));
      const sent = (await read()).content;
      ((device.getXmlFragment(CONTENT_FIELD).get(1) as Y.XmlElement).get(0) as Y.XmlText).insert(6, " from seven");
      sent[0] = p("Breakfast until ten");
      ok(await put(sent));
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(device));
    });
    expect(blocks()).toEqual([p("Breakfast until ten"), p("Dinner from seven"), p("Pool")]);
  });

  it("has in a version what somebody typed since the page was read, and refuses to write over it when asked to", async () => {
    await set(p("Breakfast"), p("Dinner"));
    const revision = contentRevision(stored());
    const sent = (await read()).content;
    await open(borisId, async (doc) => {
      ((doc.getXmlFragment(CONTENT_FIELD).get(1) as Y.XmlElement).get(0) as Y.XmlText).insert(6, " from seven");
      const typed = [p("Breakfast"), p("Dinner from seven")];
      const made = await versions();
      for (const body of [{ content: { type: "doc", content: [p("New"), sent[1]] } }, { markdown: "New" }, { markdown: "New", keep: true }]) {
        const res = await send({ ...body, expectedRevision: revision });
        expect(code(res)).toEqual([409, "conflict"]);
        expect(res.json().message).toBe("Page content changed; read it again.");
      }
      expect([blocks(), await versions()]).toEqual([typed, made]);
      // Whoever doesn't ask gets what they sent; what was typed is a version to go back to.
      ok(await put([p("New"), sent[1]!]));
      expect(blocks()).toEqual([p("New"), p("Dinner")]);
      expect(await version((await versions())[0]!.id)).toEqual(typed);
    });
    for (const body of [{ content: await read() }, { markdown: "New\n\nDinner" }, { markdown: "New\n\nDinner", keep: true }])
      expect(ok(await send({ ...body, expectedRevision: contentRevision(stored()) })).revision).toBe(contentRevision(stored()));
  });

  it("takes a text that was cut in the middle of an emoji, and the next change of the page too", async () => {
    // The shared document can't keep half a character: the page would never again be as it was read.
    for (const body of [{ content: { type: "doc", content: [p("Pool \ud83c"), p("End")] } }, { markdown: "Pool \ud83c\n\nEnd" }, { markdown: "Pool \ud83c\n\nEnd!", keep: true }]) {
      ok(await send(body));
      const content = await read();
      expect(content.content[0]).toEqual(p("Pool \ufffd"));
      const was = names();
      ok(await put([content.content[0]!, p("The end")], { expectedRevision: contentRevision(content) }));
      expect(names()[0]).toBe(was[0]);
    }
  });

  it("takes the next change when it was a label, a caption or a name that was cut there", async () => {
    const cut = "Pool \ud83c";
    for (const node of [button("b1", cut), { type: "image", attrs: { src: "https://example.org/a.png", caption: cut } }, { type: "fileAttachment", attrs: { url: "https://example.org/a", name: cut } }, { type: "mathBlock", attrs: { latex: cut } }]) {
      ok(await put([node, p("End")]));
      // Twice: as it is stored, and as the shared document has it.
      for (const end of ["The end", "The very end"]) {
        const content = await read();
        ok(await put([content.content[0]!, p(end)], { expectedRevision: contentRevision(content) }));
        expect(blocks()[1]).toEqual(p(end));
      }
    }
  });

  it("leaves reminders and mentions to their people where nothing changed, and only there", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    ok(await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "editor" }));
    await writeContent(app.collab, app.db, page, { type: "doc", content: [p([text("Call "), date("d1", aliceId), mention("m1", borisId, aliceId)]), p([text("Pay "), date("d2", aliceId), mention("m2", borisId, aliceId)]), p("End")] }, aliceId);
    const set = () => app.db.select().from(reminders).where(eq(reminders.pageId, page)).all().map((r) => [r.mentionId, r.userId]).sort();
    expect(set()).toEqual([["d1", aliceId], ["d2", aliceId]]);

    const sent = (await read()).content;
    sent[1]!.content![0] = text("Pay now ");
    ok(await put(sent));
    const now = blocks();
    expect(now[0]).toEqual(p([text("Call "), date("d1", aliceId), mention("m1", borisId, aliceId)]));
    const [, day, who] = now[1]!.content!;
    expect(day!.attrs).toEqual({ id: expect.not.stringMatching(/^d2$/), date: "2099-01-05" });
    expect(who!.attrs).toMatchObject({ id: "m2", by: borisId });
    expect(set()).toEqual([["d1", aliceId]]);

    // Moved, it is written again, and stays hers.
    ok(await put([...blocks().slice(1), blocks()[0]!]));
    expect(blocks().at(-1)).toEqual(now[0]);
    expect(set()).toEqual([["d1", aliceId]]);
  });

  it("gives a changed copy of a button an id of its own beside the one that stays", async () => {
    await set(p("Desk"), button("b1", "Book"), p("End"));
    const [was, sent] = [names(), (await read()).content];
    ok(await put([columns([button("b1", "Book two nights")], [p("x")]), button("b1", "Book a week"), ...sent]));
    const [group, week, , book] = blocks();
    expect(book).toEqual(button("b1", "Book"));
    const ids = [group!.content![0]!.content![0]!, week!, book!].map((node) => node.attrs!.id);
    expect(new Set(ids).size).toBe(3);
    expect(kept(was)).toBe(3);
  });

  it("empties the page when nothing is in it", async () => {
    await set(p("One"), p("Two"));
    ok(await send({ content: { type: "doc" } }));
    expect(blocks()).toEqual([]);
    expect(await version((await versions())[0]!.id)).toEqual([p("One"), p("Two")]);
    // Not when something is there that isn't a list of blocks.
    ok(await put([p("Three")]));
    expect(code(await send({ content: { type: "doc", content: { "0": p("x") } } }))).toEqual([400, "bad_content"]);
    expect(blocks()).toEqual([p("Three")]);
  });

  it("mends a page with text at its root, which can be written in part again afterwards", async () => {
    const broken = [text("Loose "), text("words", { type: "bold" }), p("Kept")];
    const mended = [p([text("Loose "), text("words", { type: "bold" })]), p("Kept")];
    await set(...broken);
    expect(code(await send({ content: await read() }))).toEqual([400, "bad_content"]);
    ok(await put(mended));
    expect(blocks()).toEqual(mended);
    expect(await version((await versions())[0]!.id)).toEqual(broken);
    const was = names();
    ok(await put([...mended, p("More")]));
    expect(names().slice(0, 2)).toEqual(was);

    // Also where the text was emptied, which the JSON doesn't show; and with Markdown.
    for (const body of [{ content: { type: "doc", content: [p("A"), p("B")] } }, { markdown: "A\n\nB" }, { markdown: "A\n\nB", keep: true }]) {
      await set(p("A"));
      await editContent(app.collab, app.db, page, (doc) => doc.getXmlFragment(CONTENT_FIELD).insert(1, [new Y.XmlText()]), null);
      expect(names()).toEqual([expect.any(String), null]);
      ok(await send(body));
      expect(blocks()).toEqual([p("A"), p("B")]);
      expect(names()).not.toContain(null);
    }
  });

  it("writes one of 5,000 blocks without a wait to notice", async () => {
    await set(...Array.from({ length: 5000 }, (_, i) => p(i % 3 ? `Line ${i}` : "")));
    const [was, sent] = [names(), (await read()).content];
    sent[2500] = p("changed");
    const started = performance.now();
    ok(await put(sent));
    // Far less by itself; the machine that runs the tests may have much else to do.
    expect(performance.now() - started).toBeLessThan(5000);
    expect(kept(was)).toBe(4999);
  });
});

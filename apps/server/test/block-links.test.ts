import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseData } from "@whispmind/shared";
import { noteOutside } from "../src/ai-outside.js";
import { noteMoved, takeMoves } from "../src/block-links.js";
import { blockMoves, carriedWords, databaseViews, outsidePages } from "../src/db/schema.js";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A link to a block names the page it was in. The block may have gone to another page since, and the link follows it, for those who can
// read both. Linked databases take their views along.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let ws: string;
let [A, B, C] = ["", "", ""];

const p = (text: string, blockId?: string): ProseMirrorNode => ({ type: "paragraph", attrs: blockId ? { blockId } : {}, content: [{ type: "text", text }] });
const write = (page: string, ...content: ProseMirrorNode[]) => writeContent(app.collab, app.db, page, { type: "doc", content }, null);
const blocks = (page: string) => readContent(app.collab, app.db, page).content ?? [];
const texts = (page: string) => blocks(page).map((b) => [b.content?.[0]?.text, b.attrs?.blockId ?? null]);
const place = async (who: Client, block: string, page: string) => {
  const res = await who.get(`/api/blocks/${block}/place?page=${page}`);
  return res.statusCode === 200 ? res.json() : res.statusCode;
};
/** Sends a page's first block to another page, as the editor does, which then takes it off the page. */
async function move(from: string, to: string, who = boris) {
  const [block, ...rest] = blocks(from);
  const res = await who.post(`/api/pages/${to}/content`, { content: { type: "doc", content: [block] }, beforeBlankLine: true, movedFrom: from });
  if (res.statusCode === 200) await write(from, ...(rest.length ? rest : [{ type: "paragraph" }]));
  return res;
}
const notes = () => app.db.select().from(blockMoves).all();

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  ws = await boris.personalWorkspace();
  for (const [i, title] of ["A", "B", "C"].entries()) {
    const id = await boris.createPage(ws, title);
    await write(id, p(`of ${title}`, `own${title}`));
    if (i === 0) A = id;
    else if (i === 1) B = id;
    else C = id;
  }
  await write(A, p("Keys", "keys"), p("Towels", "towels"));
});
const share = async (page: string, role: string | null) =>
  role ? boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role }) : boris.delete(`/api/pages/${page}/shares/${await alice.id()}`);

describe("the place of a block", () => {
  it("is the page that the link names while it is there, then the one it went to, with one look also after more moves", async () => {
    expect(await place(boris, "keys", A)).toEqual({ pageId: A, blockId: "keys" });
    expect((await move(A, B)).statusCode).toBe(200);
    expect(texts(B)).toEqual([["of B", "ownB"], ["Keys", "keys"]]);
    expect(await place(boris, "keys", A)).toEqual({ pageId: B, blockId: "keys" });
    await write(B, p("Keys", "keys"));
    await move(B, C);
    expect(await place(boris, "keys", A)).toEqual({ pageId: C, blockId: "keys" });
    expect(await place(boris, "keys", B)).toEqual({ pageId: C, blockId: "keys" });
    expect(notes()).toHaveLength(2);
    // And back: what the first link names holds it again, and the others lead there.
    await write(C, p("Keys", "keys"));
    await move(C, A);
    for (const page of [A, B, C]) expect(await place(boris, "keys", page)).toEqual({ pageId: A, blockId: "keys" });
    expect(notes().map((n) => n.fromPageId).sort()).toEqual([B, C].sort());
  });

  it("is no different for a block that never was and one that somebody can't read", async () => {
    await move(A, B);
    const never = await boris.get(`/api/blocks/nothing/place?page=${A}`);
    expect(never.statusCode).toBe(404);
    const same = async (who: Client, block: string, page: string) => expect((await who.get(`/api/blocks/${block}/place?page=${page}`)).json()).toEqual(never.json());
    // She reads neither page, then the one of the link, then both, then only the one it went to.
    await same(alice, "keys", A);
    await share(A, "viewer");
    await same(alice, "keys", A);
    await share(B, "viewer");
    expect(await place(alice, "keys", A)).toEqual({ pageId: B, blockId: "keys" });
    await share(A, null);
    await same(alice, "keys", A);
    expect(await place(alice, "keys", B)).toEqual({ pageId: B, blockId: "keys" });
    for (const bad of ["a%20b", "x".repeat(100), "..%2Fpages"]) expect(await place(boris, bad, A)).toBe(404);
    expect((await boris.get("/api/blocks/keys/place")).statusCode).toBe(404);
    expect((await new Client(app).get(`/api/blocks/keys/place?page=${A}`)).statusCode).toBe(401);
  });

  it("is not in the trash, and is forgotten with a page deleted for good", async () => {
    await move(A, B);
    await boris.delete(`/api/pages/${B}`);
    expect(await place(boris, "keys", A)).toBe(404);
    await boris.post(`/api/pages/${B}/restore`);
    expect(await place(boris, "keys", A)).toEqual({ pageId: B, blockId: "keys" });
    await boris.delete(`/api/pages/${B}`);
    expect((await boris.delete(`/api/pages/${B}/permanent`)).statusCode).toBeLessThan(300);
    expect(notes()).toEqual([]);
  });

  it("is the synced block that it was turned into, where the page shows it", async () => {
    const { id } = (await boris.post(`/api/pages/${A}/synced-blocks`, { content: [p("Keys", "keys")] })).json();
    await write(A, { type: "syncedBlock", attrs: { sourceId: id } });
    expect(await place(boris, "keys", A)).toEqual({ pageId: A, blockId: "keys", syncedId: id });
    await write(A, p("Nothing"));
    expect(await place(boris, "keys", A)).toBe(404);
  });

  it("is looked for in all synced blocks of a page at once, and only so often", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) ids.push((await boris.post(`/api/pages/${A}/synced-blocks`, { content: [p("Keys", `keys${i}`)] })).json().id);
    await write(A, ...ids.map((sourceId) => ({ type: "syncedBlock", attrs: { sourceId } })));
    const asked = vi.spyOn(app.db.$client, "prepare");
    expect(await place(boris, "nothing", A)).toBe(404);
    expect(asked.mock.calls.length).toBeLessThan(30);
    asked.mockRestore();
    expect(await place(boris, "keys29", A)).toEqual({ pageId: A, blockId: "keys29", syncedId: ids[29] });
    await share(A, "viewer");
    let last = 0;
    for (let i = 0; i < 300; i++) last = (await boris.get(`/api/blocks/keys0/place?page=${A}`)).statusCode;
    expect(last).toBe(429);
    expect(await place(alice, "keys0", A)).toEqual({ pageId: A, blockId: "keys0", syncedId: ids[0] });
  });

  it("is in the copy for a link within a copied page", async () => {
    const link = { type: "text", text: "see", marks: [{ type: "link", attrs: { href: `/page/${A}#block-towels` } }] };
    await write(A, p("Towels", "towels"), { type: "paragraph", content: [link] });
    const copy = (await boris.post(`/api/pages/${A}/duplicate`)).json().page.id as string;
    const href = String(blocks(copy)[1]!.content![0]!.marks![0]!.attrs!.href);
    const [, page, block] = /\/page\/([^#]+)#block-(.+)$/.exec(href)!;
    expect(page).toBe(copy);
    expect(await place(boris, block!, page!)).toEqual({ pageId: copy, blockId: "towels" });
    expect(await place(boris, "towels", A)).toEqual({ pageId: A, blockId: "towels" });
  });

  it("isn't for tokens: they are told nothing", async () => {
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json();
    const res = await app.inject({ url: `/api/blocks/keys/place?page=${A}`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(403);
  });
});

describe("a reference to a block", () => {
  const mention = (pageId: string, target = "keys"): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: "See " }, { type: "blockMention", attrs: { target, pageId } }] });
  const shows = async (who: Client, page = A, block = "keys") => {
    const res = await who.get(`/api/blocks/${block}/preview?page=${page}`);
    return res.statusCode === 200 ? res.json().block : res.statusCode;
  };

  it("shows the block's text as it is now, where it is now", async () => {
    await write(A, p("Keys are in the\n left drawer", "keys"), p("x".repeat(300), "long"));
    expect(await shows(boris)).toEqual({ pageId: A, blockId: "keys", pageTitle: "A", pageIcon: null, text: "Keys are in the left drawer", type: "paragraph" });
    expect((await shows(boris, A, "long")).text).toBe(`${"x".repeat(119)}…`);
    await move(A, B);
    expect(await shows(boris)).toMatchObject({ pageId: B, pageTitle: "B", text: "Keys are in the left drawer" });
    const { id } = (await boris.post(`/api/pages/${A}/synced-blocks`, { content: [p("In a synced one", "synced")] })).json();
    await write(A, { type: "syncedBlock", attrs: { sourceId: id } });
    expect(await shows(boris, A, "synced")).toMatchObject({ pageId: A, text: "In a synced one" });
  });

  it("tells whoever can't read the block nothing of it: not in the answer, the page, its Markdown, its export, nor the search", async () => {
    await write(A, p("The safe is behind the mirror", "keys"));
    await boris.put(`/api/pages/${C}/content`, { content: { type: "doc", content: [mention(A)] } });
    await share(C, "viewer");
    expect(await shows(alice)).toBe(404);
    expect((await alice.get(`/api/blocks/keys/preview?page=${A}`)).json()).toEqual((await alice.get(`/api/blocks/nothing/preview?page=${A}`)).json());
    for (const path of [`/api/pages/${C}/content`, `/api/pages/${C}/export`, "/api/search?q=mirror", "/api/search?q=safe"]) {
      const res = await alice.get(path);
      expect(res.statusCode, path).toBe(200);
      expect(res.body, path).not.toMatch(/mirror|safe is/);
    }
    expect((await boris.get(`/api/pages/${C}/content`)).json().markdown.trim()).toMatch(new RegExp(`^See \\[↗ [^\\]]+\\]\\(\\S*/page/${A}#block-keys\\)$`));
  });

  it("keeps only the ids, and no sign of an address in them", async () => {
    const odd = { type: "blockMention", attrs: { target: "a/../b", pageId: A, text: "The safe", href: "https://example.org" } };
    await boris.put(`/api/pages/${C}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [odd] }] } });
    const { target, pageId, ...more } = blocks(C)[0]!.content![0]!.attrs!;
    expect([target ?? null, pageId, more]).toEqual([null, A, {}]);
  });

  it("counts as a link to the block's page", async () => {
    await boris.put(`/api/pages/${C}/content`, { content: { type: "doc", content: [mention(A)] } });
    expect((await boris.get(`/api/pages/${A}/backlinks`)).json().pages.map((b: { id: string; excerpt: string }) => [b.id, b.excerpt])).toEqual([[C, "See"]]);
  });

  it("leads to the copy in a copied page, and nowhere on a public one that doesn't publish the block's page", async () => {
    await write(A, p("Keys", "keys"), mention(A), mention(B, "ownB"));
    const copy = (await boris.post(`/api/pages/${A}/duplicate`)).json().page.id as string;
    expect(blocks(copy).slice(1).map((b) => b.content![1]!.attrs)).toMatchObject([{ target: "keys", pageId: copy }, { target: "ownB", pageId: B }]);
    const { link } = (await boris.put(`/api/pages/${A}/public-link`, { includeSubpages: false })).json();
    const shown = (await new Client(app).get(`/api/public/${link.token}/pages/${A}`)).json();
    const page = JSON.stringify(shown);
    expect(page).toContain(`"blockMention","attrs":{"target":"keys","pageId":"${A}"`);
    expect(page).toContain('"blockMention","attrs":{"target":null,"pageId":null');
    expect(page).not.toContain(B);
    expect(page).not.toContain("ownB");
  });

  it("isn't for tokens", async () => {
    const { token } = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json();
    expect((await app.inject({ url: `/api/blocks/keys/preview?page=${A}`, headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(403);
  });
});

describe("blocks sent as moved from another page", () => {
  it("take the right to edit that page, which isn't locked: else nothing changes anywhere", async () => {
    await share(A, "viewer");
    await share(B, "editor");
    const before = [texts(A), texts(B)];
    expect((await move(A, B, alice)).statusCode).toBe(404);
    await boris.patch(`/api/pages/${A}`, { locked: true });
    expect((await move(A, B)).statusCode).toBe(423);
    await boris.patch(`/api/pages/${A}`, { locked: false });
    expect((await boris.post(`/api/pages/${A}/content`, { content: { type: "doc", content: [p("x")] }, movedFrom: A })).statusCode).toBe(400);
    const db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Rooms" })).json().database.id;
    expect((await boris.post(`/api/pages/${B}/content`, { content: { type: "doc", content: [p("x")] }, movedFrom: db })).statusCode).toBe(400);
    expect([texts(A), texts(B)]).toEqual(before);
    expect(notes()).toEqual([]);
  });

  it("are noted only where that page held them", async () => {
    const sent = { content: { type: "doc", content: [p("Keys", "keys"), p("Made up", "lamps")] }, movedFrom: A };
    expect((await boris.post(`/api/pages/${B}/content`, sent)).statusCode).toBe(200);
    expect(notes()).toEqual([{ fromPageId: A, blockId: "keys", toPageId: B }]);
    await write(A, p("Nothing"));
    expect(await place(boris, "lamps", A)).toBe(404);
  });

  it("are noted in one go, however many they are", () => {
    const ids = Array.from({ length: 10_000 }, (_, i) => `b${i}`);
    const at = performance.now();
    for (const [from, to] of [[A, B], [B, C], [C, A], [A, B]] as const) noteMoved(app.db, ids, from, to);
    expect(performance.now() - at).toBeLessThan(2_000);
    expect(new Set(notes().map((n) => `${n.fromPageId} ${n.toPageId}`))).toEqual(new Set([`${A} ${B}`, `${C} ${B}`]));
    expect(notes()).toHaveLength(20_000);
  });

  it("come from another Whispmind up to a thousand for a page, whatever a push names", () => {
    const at = performance.now();
    takeMoves(app.db, app.collab, ws, A, Array.from({ length: 50_000 }, (_, i) => ({ blockId: `b${i}`, toPageId: B })));
    expect(performance.now() - at).toBeLessThan(1_000);
    expect(notes()).toHaveLength(1000);
  });

  it("don't bring an id a second time that the page has already", async () => {
    await write(B, p("An older copy", "keys"));
    await move(A, B);
    expect(texts(B)).toEqual([["An older copy", "keys"], ["Keys", null]]);
    expect(await place(boris, "keys", A)).toEqual({ pageId: B, blockId: "keys" });
  });

  it("stay the words of whoever may have written them, for an answer that reads them there", async () => {
    const carried = () => app.db.select().from(carriedWords).all();
    const ways = () => app.db.select({ page: outsidePages.pageId, way: outsidePages.way }).from(outsidePages).all();
    await move(A, B);
    expect([carried(), ways()]).toEqual([[], []]);
    // Somebody else writes in the page they come from, and in none of these two.
    await share(C, "editor");
    await move(C, B);
    expect([carried(), ways()]).toEqual([[{ pageId: B, workspaceId: ws }], []]);
    noteOutside(app.db, [A], "import");
    await write(A, p("Keys", "keys"));
    await move(A, B);
    expect(ways()).toEqual([{ page: A, way: "import" }, { page: B, way: "copy" }]);
  });

  it("are added as before without that word: nothing is noted", async () => {
    await write(B, p("An older copy", "keys"));
    expect((await boris.post(`/api/pages/${B}/content`, { content: { type: "doc", content: [p("Keys", "keys")] } })).statusCode).toBe(200);
    expect(texts(B)).toEqual([["An older copy", "keys"], ["Keys", "keys"]]);
    expect(notes()).toEqual([]);
  });
});

describe("a linked database that moves to another page", () => {
  const linkedBlock = (pageId: string): ProseMirrorNode => ({ type: "databaseBlock", attrs: { pageId, linked: true, linkId: "lv1" } });
  const viewsOf = (page: string) => app.db.select().from(databaseViews).where(eq(databaseViews.ownerPageId, page)).all();
  const open = async (page: string, who = boris) => ((await who.get(`/api/databases/${db.id}?page=${page}&block=lv1`)).json().database as DatabaseData).views;
  let db: DatabaseData;

  beforeEach(async () => {
    db = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Rooms" })).json().database;
    await write(A, linkedBlock(db.id), p("Towels", "towels"));
    const [first] = await open(A);
    await boris.patch(`/api/databases/${db.id}/views/${first!.id}`, { name: "Upstairs", config: { filters: [{ propertyId: db.properties[0]!.id, operator: "contains", value: "2" }] } });
    await boris.post(`/api/databases/${db.id}/views`, { name: "By stage", type: "board", owner: { pageId: A, blockId: "lv1" } });
  });

  it("has its views there, and those of before are left as they are, for Undo", async () => {
    const before = viewsOf(A);
    await move(A, B);
    const there = await open(B);
    expect(there.map((v) => [v.name, v.type])).toEqual([["Upstairs", "table"], ["By stage", "board"]]);
    expect(there[0]!.config.filters).toMatchObject([{ operator: "contains", value: "2" }]);
    expect(viewsOf(A).map(({ orphanedAt: _, syncClock: __, ...v }) => v)).toEqual(before.map(({ orphanedAt: _, syncClock: __, ...v }) => v));
    expect(new Set([...viewsOf(A), ...viewsOf(B)].map((v) => v.id)).size).toBe(4);
  });

  it("comes back with what was changed there", async () => {
    await move(A, B);
    const [first] = await open(B);
    await boris.patch(`/api/databases/${db.id}/views/${first!.id}`, { name: "Attic" });
    await write(B, linkedBlock(db.id));
    await move(B, A);
    expect((await open(A)).map((v) => v.name)).toEqual(["Attic", "By stage"]);
  });

  it("leaves the views alone of one that stands there already", async () => {
    await write(B, linkedBlock(db.id));
    const [own] = await open(B);
    await move(A, B);
    expect((await open(B)).map((v) => v.id)).toEqual([own!.id]);
  });

  it("leaves the views of a database that whoever moves it can't read", async () => {
    for (const page of [A, B]) await share(page, "editor");
    expect((await move(A, B, alice)).statusCode).toBe(200);
    expect(viewsOf(B)).toEqual([]);
  });

  it("leaves out a view whose condition names a row that whoever moves it can't see", async () => {
    const guests = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Guests" })).json().database as DatabaseData;
    const row = (await boris.post(`/api/databases/${guests.id}/rows`, { title: "Robin" })).json().row.id as string;
    const link = (await boris.post(`/api/databases/${db.id}/properties`, { name: "Guest", type: "relation", config: { databaseId: guests.id } })).json().property.id;
    const [first] = await open(A);
    const filters = [{ propertyId: link, operator: "contains_id", value: row }];
    expect((await boris.patch(`/api/databases/${db.id}/views/${first!.id}`, { config: { filters } })).statusCode).toBe(200);
    for (const page of [A, B, C]) await share(page, "editor");
    await share(db.id, "viewer");
    const [block] = blocks(A);
    const send = (who: Client, to: string) => who.post(`/api/pages/${to}/content`, { content: { type: "doc", content: [block] }, movedFrom: A });
    expect((await send(alice, B)).statusCode).toBe(200);
    expect(viewsOf(B).map((v) => v.name)).toEqual(["By stage"]);
    expect((await send(boris, C)).statusCode).toBe(200);
    expect(viewsOf(C).map((v) => v.name)).toEqual(["Upstairs", "By stage"]);
  });
});

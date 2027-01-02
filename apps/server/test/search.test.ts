import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { pages } from "../src/db/schema.js";
import { pagesFor, wordsOf, wordsTyped } from "../src/ai-look.js";
import { ftsQuery } from "../src/routes/search.js";
import { prosemirrorToText, type ProseMirrorNode } from "../src/collab.js";
import { refreshContentText } from "../src/search-index.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

const search = async (c: Client, q: string) => (await c.get(`/api/search?q=${encodeURIComponent(q)}`)).json().results;
const setText = (id: string, text: string) => app.db.update(pages).set({ contentText: text }).where(eq(pages.id, id)).run();

describe("search", () => {
  it("searches titles and content, ignoring accents and unfinished words", async () => {
    const ws = await boris.personalWorkspace();
    const maison = await boris.createPage(ws, "Maison");
    const travaux = await boris.createPage(ws, "Travaux de la toiture", maison);
    setText(travaux, "Devis de l'entreprise Dupont pour la réfection complète.");
    setText(maison, ""); // Without the link to its subpage.
    const autre = await boris.createPage(ws, "Recettes");
    setText(autre, "Gâteau au chocolat");

    expect((await search(boris, "toiture")).map((r: { id: string }) => r.id)).toEqual([travaux]);
    const [hit] = await search(boris, "refection dup");
    expect(hit).toMatchObject({ id: travaux, title: "Travaux de la toiture", path: ["Maison"], kind: "page" });
    expect(hit.snippet).toContain("\u0001réfection\u0002");
    expect(await search(boris, "gateau")).toHaveLength(1);
    // A title match ranks before a content match.
    setText(maison, "Toiture à refaire");
    expect((await search(boris, "toiture")).map((r: { id: string }) => r.id)).toEqual([travaux, maison]);
    // Renaming and trashing are followed.
    await boris.patch(`/api/pages/${autre}`, { title: "Desserts" });
    expect(await search(boris, "dessert")).toHaveLength(1);
    await boris.delete(`/api/pages/${autre}`);
    expect(await search(boris, "dessert")).toHaveLength(0);
    expect(await search(boris, "  ")).toEqual([]);
    expect(await search(boris, '"*) OR (')).toEqual([]);
  });

  it("finds Turkish and Arabic words as people type them", async () => {
    const written = ["Işık ve gölge", "ALIŞVERİŞ LİSTESİ", "زيارة أحمد", "المدرسة الجديدة"];
    const ws = await boris.personalWorkspace();
    for (const title of written) await boris.createPage(ws, title);
    const found = async (q: string) => (await search(boris, q)).map((r: { title: string }) => r.title);
    for (const q of ["ışık", "IŞIK", "Işık"]) expect(await found(q), q).toEqual([written[0]]);
    for (const q of ["alışveriş", "Alışveriş listesi"]) expect(await found(q), q).toEqual([written[1]]);
    for (const q of ["احمد", "أحمد", "أَحمد"]) expect(await found(q), q).toEqual([written[2]]);
    for (const q of ["مدرسة", "المدرسه", "المدرسة"]) expect(await found(q), q).toEqual([written[3]]);
  });

  it("finds long Turkish words, and Arabic ones with vowel signs, typed as they stand in the text", async () => {
    const ws = await boris.personalWorkspace();
    const found = async (q: string) => (await search(boris, q)).map((r: { title: string }) => r.title);
    // More of "i" and "ı" than are varied; "kıyılarımızdaki" has both kinds behind the fourth.
    for (const title of ["hazırlıklarımızı", "yapılandırılmıştır", "sınıflandırılmış", "ışığımızı", "kıyılarımızdakiler", "bilgisayarımızın"]) {
      await boris.createPage(ws, title);
      expect(await found(title), title).toEqual([title]);
    }
    for (const title of ["شكرًا", "أولًا", "كتابًا", "مُحَمَّد", "القُرْآن", "كتـــاب"]) {
      await boris.createPage(ws, title);
      expect(await found(title), title).toContain(title);
    }
    // The sign that is left out most often when typing.
    expect(await found("شكرا")).toEqual(["شكرًا"]);
  });

  it("finds the titles that a question to the assistant names in Turkish and Arabic", async () => {
    const ws = await boris.personalWorkspace();
    const titles = new Map<string, string>();
    for (const title of ["Kış bakımı", "Çatı onarımı", "مستشفى المدينة", "قائمة الغرفة", "أحداث أيار", "Gâteau"]) titles.set(await boris.createPage(ws, title), title);
    const named = async (question: string) => pagesFor(app.db, await boris.id(), wordsTyped(question), { body: false, most: 5 }).map(({ id }) => titles.get(id));
    expect(await named("Kış bakımı ne zaman?")).toEqual(["Kış bakımı"]);
    expect(await named("çatı onarımı bitti mi?")).toEqual(["Çatı onarımı"]);
    expect(await named("أين مستشفى المدينة؟")).toEqual(["مستشفى المدينة"]);
    expect(await named("ماذا في قائمة الغرفة؟")).toEqual(["قائمة الغرفة"]);
    expect(await named("ما هي أحداث أيار؟")).toEqual(["أحداث أيار"]);
    expect(await named("the gateau, please")).toEqual(["Gâteau"]);
    // Compared among themselves, the same words go without what stands on their letters.
    expect(wordsOf("Kış bakımı, KIŞ, قائمة")).toEqual(["kis", "bakimi", "قايمه"]);
  });

  it("only shows pages the user can read", async () => {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Secret budget");
    const child = await boris.createPage(ws, "Budget vacances", root);
    expect(await search(alice, "budget")).toEqual([]);
    await boris.put(`/api/pages/${child}/shares`, { userId: await alice.id(), role: "viewer" });
    const results = await search(alice, "budget");
    // The parent stays hidden, also in the path.
    expect(results).toEqual([expect.objectContaining({ id: child, path: [] })]);
    expect((await new Client(app).get("/api/search?q=budget")).statusCode).toBe(401);
  });

  describe("in blocks within blocks", () => {
    const p = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
    const item = (text: string, ...within: ProseMirrorNode[]): ProseMirrorNode => ({ type: "listItem", content: [p(text), ...within] });
    const row = (...cells: string[]): ProseMirrorNode => ({ type: "tableRow", content: cells.map((text) => ({ type: "tableCell", content: [p(text), p(`${text} below`)] })) });
    const OUTLINE: ProseMirrorNode = {
      type: "doc",
      content: [
        { type: "bulletList", content: [item("Start", { type: "bulletList", content: [item("zebra Pass", { type: "taskList", content: [{ type: "taskItem", content: [p("Deep"), p("down")] }] })] })] },
        { type: "blockquote", content: [p("Quote"), p("walrus")] },
        { type: "callout", attrs: { emoji: "" }, content: [p("Call"), p("giraffe")] },
        { type: "table", content: [row("Cell", "Other")] },
        { type: "nestedBlock", content: [p("Under"), p("ostrich")] },
        { type: "paragraph", content: [{ type: "text", text: "Line" }, { type: "hardBreak" }, { type: "text", text: "lemur" }] },
      ],
    };

    it("finds each word, and keeps those of one line together", async () => {
      const id = await boris.createPage(await boris.personalWorkspace(), "Checklist");
      expect((await boris.put(`/api/pages/${id}/content`, { content: OUTLINE })).statusCode).toBe(200);
      const text = app.db.select({ text: pages.contentText }).from(pages).where(eq(pages.id, id)).get()!.text;
      expect(text!.split("\n")).toEqual(["Start", "zebra Pass", "Deep", "down", "Quote", "walrus", "Call", "giraffe", "Cell", "Cell below", "Other", "Other below", "Under", "ostrich", "Line", "lemur"]);
      for (const word of ["start", "zebra", "deep", "down", "walrus", "giraffe", "ostrich", "lemur"])
        expect((await search(boris, word)).map((r: { id: string }) => r.id), word).toEqual([id]);
      // A text in several styles, or with a link in it, is one line all the same.
      const styled: ProseMirrorNode = { type: "paragraph", content: [{ type: "text", text: "sea" }, { type: "text", text: "horse", marks: [{ type: "bold" }] }] };
      expect(prosemirrorToText({ type: "doc", content: [{ type: "blockquote", content: [styled] }] })).toBe("seahorse");
    });

    it("writes the texts from before the update again in small steps, and leaves one that can't be read", async () => {
      const ws = await boris.personalWorkspace();
      const ids = [await boris.createPage(ws, "One"), await boris.createPage(ws, "Two"), await boris.createPage(ws, "Three")];
      app.db.update(pages).set({ contentJson: OUTLINE, contentText: "Startzebra Pass" }).run();
      app.db.$client.prepare("UPDATE pages SET content_json = '{', content_text = 'Odd' WHERE id = ?").run(ids[1]);
      const waiting = () => (app.db.$client.prepare("SELECT count(*) AS n FROM content_text_stale").get() as { n: number }).n;
      expect(await search(boris, "zebra")).toEqual([]);
      const note = app.db.$client.prepare("INSERT INTO content_text_stale (page_id) VALUES (?)");
      for (const id of [...ids, "gone"]) note.run(id);
      // With no time at all, one page after the other.
      expect(refreshContentText(app.db, 0)).toBe(1);
      expect(waiting()).toBe(3);
      expect(refreshContentText(app.db, 10_000)).toBe(3);
      expect([waiting(), refreshContentText(app.db)]).toEqual([0, 0]);
      expect((await search(boris, "zebra")).map((r: { id: string }) => r.id).sort()).toEqual([ids[0], ids[2]].sort());
      expect(app.db.$client.prepare("SELECT content_text FROM pages WHERE id = ?").get(ids[1])).toEqual({ content_text: "Odd" });
    });
  });

  it("finds words in quotation marks only where they stand together as typed", async () => {
    const ws = await boris.personalWorkspace();
    const cake = await boris.createPage(ws, "Recette");
    setText(cake, "Une tarte aux pommes du jardin.");
    const list = await boris.createPage(ws, "Courses");
    setText(list, "Pommes, farine et une tarte pour dimanche. Un écran 27 pouces.");
    const ids = async (q: string, c = boris) => (await search(c, q)).map((r: { id: string }) => r.id).sort();
    expect(await ids("tarte pommes")).toEqual([cake, list].sort());
    for (const q of ['"tarte aux pommes"', "“tarte aux pommes”", "„tarte aux pommes“", "« tarte aux pommes »", '"TARTE AUX pommes"', 'jardin "tarte aux pommes"', '("tarte aux pommes") jar']) expect(await ids(q), q).toEqual([cake]);
    expect((await search(boris, '"tarte aux pommes"'))[0].snippet).toContain("\u0001tarte aux pommes\u0002");
    // Not in another order, nor the beginning of a word, unless the phrase is still being typed.
    for (const q of ['"pommes tarte"', '"aux pomme"', 'farine "tarte aux pommes"']) expect(await ids(q), q).toEqual([]);
    expect(await ids('"tarte aux pom')).toEqual([cake]);
    expect(await ids('tarte "')).toEqual([cake, list].sort());
    // Behind a word it is a sign like any other.
    expect(await ids('27" écr')).toEqual([list]);
    // Nobody finds a page by a phrase that they can't read.
    expect(await ids('"tarte aux pommes"', alice)).toEqual([]);
  });

  it("turns the input into a safe query", () => {
    expect(ftsQuery("Café  au lait")).toBe('"Café" "au" "lait"*');
    expect(ftsQuery('a" OR b')).toBe('"a" "OR" "b"*');
    expect(ftsQuery("--")).toBeNull();
    expect(ftsQuery('""')).toBeNull();
    expect(ftsQuery('27" screen')).toBe('"27" "screen"*');
    expect(ftsQuery('a "b c" d')).toBe('"a" "b c" "d"*');
    expect(ftsQuery('a "b c"')).toBe('"a" "b c"');
    expect(ftsQuery('"b c')).toBe('"b c"*');
    // No sign of the query language comes through.
    expect(ftsQuery('"*) OR (')).toBe('"OR"*');
    expect(ftsQuery('"title: a* NEAR(b)" -c^')).toBe('"title a NEAR b" "c"*');
    expect(ftsQuery(`"${"w ".repeat(20)}" x`)!.match(/w/g)).toHaveLength(12);
    // Turkish words are looked for with and without the dot, also where the reader's language is another.
    expect(ftsQuery("ışık")).toBe('("işik"* OR "işık"* OR "ışik"* OR "ışık"*)');
    expect(ftsQuery("isik liste", true)).toBe('("isik" OR "isık" OR "ısik" OR "ısık") AND ("liste"* OR "lıste"*)');
    expect(ftsQuery("isik", false)).toBe('"isik"*');
    expect(ftsQuery('"ışık ve gölge" isik', true)).toBe('("ışık ve gölge") AND ("isik"* OR "isık"* OR "ısik"* OR "ısık"*)');
    expect(ftsQuery("kıyılarımızdaki")!.split(" OR ")).toHaveLength(32);
    // Arabic ones without vowel signs and with those that were typed, with a hamza or none, and with the article.
    expect(ftsQuery("مُدَرِّس")).toBe('("مدرس"* OR "المدرس"* OR "مُدَرِّس")');
    expect(ftsQuery("المدرسه")).toBe('("المدرسه"* OR "المدرسة"*)');
  });
});

describe("search in database values", () => {
  type Hit = { id: string; title: string; kind: string; path: string[]; snippet: string; match?: string };
  const find = async (c: Client, params: Record<string, string>) =>
    (await c.get(`/api/search?${new URLSearchParams(params)}`)).json().results as Hit[];

  async function invoices(c: Client = boris) {
    const ws = await c.personalWorkspace();
    const d = (await c.post("/api/databases", { workspaceId: ws, parentId: null, title: "Invoices" })).json().database;
    const prop = async (name: string, type: string, config = {}) => (await c.post(`/api/databases/${d.id}/properties`, { name, type, config })).json().property;
    const customer = await prop("Customer", "text");
    const status = await prop("Status", "select", { options: [{ id: "paid", name: "Paid", color: "green" }] });
    const owner = await prop("Owner", "person");
    const total = await prop("Total", "formula", { expression: 'prop("Customer") + " Zorglub"' });
    const row = async (title: string, values: Record<string, unknown>) =>
      (await c.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: title, ...values } })).json().row.id as string;
    return { ws, d, customer, status, owner, total, row };
  }

  it("finds a row by the value of a cell, and follows changes to cells and options", async () => {
    const { d, customer, status, owner, row } = await invoices();
    const inv12 = await row("INV-12", { [customer.id]: "Dupont et fils", [status.id]: "paid", [owner.id]: [await alice.id()] });
    await row("INV-13", { [customer.id]: "Martin" });

    const [hit, ...rest] = await search(boris, "dupont");
    expect(rest).toEqual([]);
    expect(hit).toMatchObject({ id: inv12, title: "INV-12", kind: "row", path: ["Invoices"], match: "cells" });
    expect(hit.snippet).toContain("Customer: \u0001Dupont\u0002 et fils");
    // Options and people by their names; words from the title and from the cells together.
    expect((await search(boris, "paid")).map((r: Hit) => r.id)).toEqual([inv12]);
    expect((await search(boris, "alice")).map((r: Hit) => r.id)).toEqual([inv12]);
    expect((await search(boris, "inv dupont")).map((r: Hit) => r.id)).toEqual([inv12]);
    // Computed values are left out.
    expect(await search(boris, "zorglub")).toEqual([]);

    // A cell changed, an option renamed: found under the new words.
    await boris.patch(`/api/databases/${d.id}/rows/${inv12}`, { values: { [customer.id]: "Durand" } });
    expect(await search(boris, "dupont")).toEqual([]);
    expect((await search(boris, "durand")).map((r: Hit) => r.id)).toEqual([inv12]);
    await boris.patch(`/api/databases/${d.id}/properties/${status.id}`, { config: { options: [{ id: "paid", name: "Settled", color: "green" }] } });
    expect(await search(boris, "paid")).toEqual([]);
    expect((await search(boris, "settled")).map((r: Hit) => r.id)).toEqual([inv12]);
    // A renamed column too.
    await boris.patch(`/api/databases/${d.id}/properties/${customer.id}`, { name: "Client" });
    expect((await search(boris, "client durand"))[0].snippet).toContain("\u0001Client\u0002: \u0001Durand\u0002");
  });

  it("keeps the permissions of the database", async () => {
    const { row, customer } = await invoices();
    await row("INV-1", { [customer.id]: "Dupont" });
    expect(await search(alice, "dupont")).toEqual([]);
  });

  it("narrows the results with filters, also without words", async () => {
    const { ws, d, customer, row } = await invoices();
    const inv = await row("INV-1", { [customer.id]: "Dupont" });
    const page = await boris.createPage(ws, "Dupont meeting");
    const shared = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const other = await boris.createPage(shared, "Dupont visit");
    const alicePage = await alice.createPage(await alice.personalWorkspace(), "Dupont for Alice");

    const ids = async (params: Record<string, string>) => (await find(boris, { q: "dupont", ...params })).map((r) => r.id).sort();
    expect(await ids({})).toEqual([inv, page, other].sort());
    expect(await ids({ kind: "row" })).toEqual([inv]);
    expect(await ids({ kind: "page" })).toEqual([page, other].sort());
    expect(await ids({ kind: "file" })).toEqual([]);
    expect(await ids({ databaseId: d.id })).toEqual([inv]);
    expect(await ids({ workspaceId: shared })).toEqual([other]);
    expect(await ids({ authorId: await alice.id() })).toEqual([]);
    expect((await find(alice, { q: "dupont", authorId: await alice.id() })).map((r) => r.id)).toEqual([alicePage]);
    // Edited since: a number of days or a date.
    app.db.update(pages).set({ updatedAt: new Date("2020-01-01") }).where(eq(pages.id, page)).run();
    expect(await ids({ editedSince: "7d" })).toEqual([inv, other].sort());
    expect(await ids({ editedSince: "2019-12-31" })).toEqual([inv, page, other].sort());
    // Without words: the most recently changed first.
    expect((await find(boris, { databaseId: d.id })).map((r) => r.id)).toEqual([inv]);
    expect((await find(boris, { workspaceId: shared })).map((r) => r.id)).toEqual([other]);
    // Wrong values are refused.
    expect((await boris.get("/api/search?q=a&kind=nope")).statusCode).toBe(400);
    expect((await boris.get("/api/search?q=a&editedSince=yesterday")).statusCode).toBe(400);
  });

  it("lists the databases the user can read", async () => {
    const { d } = await invoices();
    expect((await boris.get("/api/search/databases")).json().databases).toEqual([expect.objectContaining({ id: d.id, title: "Invoices" })]);
    expect((await alice.get("/api/search/databases")).json().databases).toEqual([]);
  });

  it("indexes rows written without the API (imports, sync) and existing rows", async () => {
    const { d, customer, row } = await invoices();
    const id = await row("INV-9", {});
    app.db.update(pages).set({ props: { [customer.id]: "Lefebvre" } }).where(eq(pages.id, id)).run();
    expect((await search(boris, "lefebvre")).map((r: Hit) => r.id)).toEqual([id]);
    expect(d.id).toBeTruthy();
  });
});

describe("saved searches", () => {
  it("saves, lists, renames and deletes a user's searches", async () => {
    const ws = await boris.personalWorkspace();
    const created = await boris.post("/api/search/saved", { name: "Unpaid invoices", query: "unpaid", filters: { kind: "row", workspaceId: ws, editedSince: "30d" } });
    expect(created.statusCode, created.body).toBe(201);
    const saved = created.json();
    expect(saved).toMatchObject({ name: "Unpaid invoices", query: "unpaid", filters: { kind: "row", workspaceId: ws, editedSince: "30d" } });
    // The same name replaces it.
    const again = (await boris.post("/api/search/saved", { name: "unpaid invoices", query: "late", filters: {} })).json();
    expect(again.id).toBe(saved.id);
    await boris.post("/api/search/saved", { name: "A first one", query: "x" });
    expect((await boris.get("/api/search/saved")).json().searches.map((s: { name: string }) => s.name)).toEqual(["A first one", "unpaid invoices"]);
    // Each user has their own.
    expect((await alice.get("/api/search/saved")).json().searches).toEqual([]);
    expect((await alice.delete(`/api/search/saved/${saved.id}`)).statusCode).toBe(404);
    expect((await alice.patch(`/api/search/saved/${saved.id}`, { name: "Mine" })).statusCode).toBe(404);

    expect((await boris.patch(`/api/search/saved/${saved.id}`, { name: "Late" })).json()).toMatchObject({ name: "Late", query: "late" });
    expect((await boris.post("/api/search/saved", { name: " ", query: "x" })).statusCode).toBe(400);
    expect((await boris.post("/api/search/saved", { name: "Bad", filters: { kind: "nope" } })).statusCode).toBe(400);
    expect((await boris.delete(`/api/search/saved/${saved.id}`)).statusCode).toBe(204);
    expect((await boris.get("/api/search/saved")).json().searches).toHaveLength(1);
  });
});

describe("search among pages nested very deep, or in a circle as an earlier version could store them", () => {
  let office: string;
  beforeEach(async () => {
    office = (await boris.post("/api/workspaces", { name: "Office" })).json().workspace.id;
  });
  /** Writes pages with these titles into the table, each below the one before, the first one below `top`. */
  function nest(titles: string[], top: string | null = null): string[] {
    const ids = titles.map(() => randomUUID());
    app.db.transaction((tx) => {
      for (const [i, title] of titles.entries()) tx.insert(pages).values({ id: ids[i]!, workspaceId: office, parentId: i ? ids[i - 1]! : top, title }).run();
    });
    return ids;
  }
  const links = (n: number) => Array.from({ length: n }, (_, i) => `Link ${i}`);
  const find = async (c: Client, q: string) => (await c.get(`/api/search?limit=50&q=${q}`)).json().results as { id: string; path: string[] }[];
  /** What a search finds, how often it reads from the database, and how long it takes. */
  async function cost(q: string) {
    const statement = Object.getPrototypeOf(app.db.$client.prepare("SELECT 1")) as { get: () => unknown; all: () => unknown };
    const reads = [vi.spyOn(statement, "get"), vi.spyOn(statement, "all")];
    const started = performance.now();
    const results = await find(boris, q);
    const ms = performance.now() - started;
    const count = reads.reduce((n, spy) => n + spy.mock.calls.length, 0);
    for (const spy of reads) spy.mockRestore();
    return { results, count, ms };
  }

  it("reads each page above the results once, however many results it is above", async () => {
    const chain = nest(links(1000));
    const twenty = Array.from({ length: 20 }, (_, i) => nest([`Harvest ${i}`], chain.at(-1))[0]!);
    const { results, count, ms } = await cost("harvest");
    expect(results.map((r) => r.id).sort()).toEqual([...twenty].sort());
    for (const r of results) expect(r.path).toEqual(links(1000));
    // The 1,020 pages, and a handful of questions about the person, the words and the index.
    expect(count).toBeLessThan(1100);
    expect(ms).toBeLessThan(3000);
  });

  it("goes round a circle once", async () => {
    const pairs = Array.from({ length: 10 }, (_, i) => nest([`Harvest ${i}`, `Harvest below ${i}`]) as [string, string]);
    for (const [first, second] of pairs) app.db.update(pages).set({ parentId: second }).where(eq(pages.id, first)).run();
    const { results, count, ms } = await cost("harvest");
    expect(results).toHaveLength(20);
    const pathOf = new Map(results.map((r) => [r.id, r.path]));
    for (const [i, [first, second]] of pairs.entries()) expect([pathOf.get(first), pathOf.get(second)]).toEqual([[`Harvest below ${i}`], [`Harvest ${i}`]]);
    expect(count).toBeLessThan(100);
    expect(ms).toBeLessThan(3000);
  });

  it("finds at the end of a long chain what each person can open, with the part of the way that they can see", async () => {
    const chain = nest(links(300));
    const [plain, alone, locked, trashed] = nest(["Harvest plain"], chain.at(-1)).concat(
      ...["alone", "locked", "trashed"].map((title) => nest([`Harvest ${title}`], chain.at(-1))),
    ) as [string, string, string, string];
    const [below] = nest(["Harvest below the trashed one"], trashed) as [string];
    const share = async (id: string) => expect((await boris.put(`/api/pages/${id}/shares`, { userId: await alice.id(), role: "viewer" })).statusCode).toBe(200);
    const sees = async (c: Client) => {
      const results = await find(c, "harvest");
      // It finds exactly what they can open.
      for (const id of [plain, alone, locked, trashed, below]) {
        const status = (await c.get(`/api/pages/${id}`)).statusCode;
        expect(results.some((r) => r.id === id), id).toBe(status === 200);
      }
      return Object.fromEntries(results.map((r) => [r.id, r.path]));
    };
    expect(await sees(alice)).toEqual({});
    for (const id of [alone, trashed, below]) await share(id);
    expect((await boris.patch(`/api/pages/${locked}`, { locked: true })).statusCode).toBe(200);
    expect((await boris.delete(`/api/pages/${trashed}`)).statusCode).toBe(200);
    expect(await sees(boris)).toEqual({ [plain]: links(300), [alone]: links(300), [locked]: links(300) });
    // Shared alone: nothing is said of the pages above.
    expect(await sees(alice)).toEqual({ [alone]: [] });
    // Shared from half-way down: the names of the pages above that one stay hidden.
    await share(chain[150]!);
    const seen = links(300).slice(150);
    expect(await sees(alice)).toEqual({ [plain]: seen, [alone]: seen, [locked]: seen });
    // With a token for another space, nothing of this one.
    const token = (await boris.post("/api/tokens", { name: "Reader", workspaceIds: [await boris.personalWorkspace()], readOnly: true, expiresInDays: null })).json().token as string;
    const res = await app.inject({ method: "GET", url: "/api/search?q=harvest", headers: { authorization: `Bearer ${token}` } });
    expect([res.statusCode, res.json().results]).toEqual([200, []]);
  });
});

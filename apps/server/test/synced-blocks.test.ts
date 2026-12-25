import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { t, type SyncedBlockInfo, type SyncedBlockSummary } from "@whispmind/shared";
import { eq } from "drizzle-orm";
import { pages, publicLinks, users } from "../src/db/schema.js";
import { writeContent, type ProseMirrorNode } from "../src/collab.js";
import { inlineSyncedBlocks } from "../src/synced-blocks.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});

const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });
const para = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const synced = (sourceId: string): ProseMirrorNode => ({ type: "syncedBlock", attrs: { sourceId } });

/** A synced block made in `host` from the given blocks, and shown there. */
async function makeSynced(c: Client, host: string, ...content: ProseMirrorNode[]) {
  const res = await c.post(`/api/pages/${host}/synced-blocks`, { content });
  expect(res.statusCode, res.body).toBe(200);
  const id = res.json().id as string;
  await writeContent(app.collab, app.db, host, doc(para("Avant"), synced(id)), null);
  return id;
}
const info = async (c: Client, id: string) => {
  const res = await c.get(`/api/synced-blocks/${id}`);
  return res.statusCode === 200 ? (res.json().block as SyncedBlockInfo) : null;
};

describe("synced blocks", () => {
  it("keep their content in a hidden page under the page where they were made", async () => {
    const office = await boris.createPage(ws, "Bureau");
    const id = await makeSynced(boris, office, para("Wi-Fi : whispmind-invites"));
    const row = app.db.select().from(pages).where(eq(pages.id, id)).get()!;
    expect(row).toMatchObject({ kind: "block", parentId: office, workspaceId: ws });
    expect(row.contentText).toBe("Wi-Fi : whispmind-invites");
    // Not a page of the tree, nor of the library.
    const tree = (await boris.get(`/api/workspaces/${ws}/pages`)).json().pages as { id: string }[];
    expect(tree.map((p) => p.id)).toEqual([office]);

    // Shown in a second page: both are listed.
    const kitchen = await boris.createPage(ws, "Cuisine");
    await writeContent(app.collab, app.db, kitchen, doc(synced(id)), null);
    const block = (await info(boris, id))!;
    expect(block.host).toMatchObject({ id: office, title: "Bureau" });
    expect(block.role).toBe("full");
    expect(JSON.stringify(block.content)).toContain("whispmind-invites");
    expect(block.pages.map((p) => p.title).sort()).toEqual(["Bureau", "Cuisine"]);

    // Removed from one page: the other still shows it.
    await writeContent(app.collab, app.db, office, doc(para("Avant")), null);
    expect((await info(boris, id))!.pages.map((p) => p.title)).toEqual(["Cuisine"]);
  });

  it("start with an empty line, and only in pages one can edit", async () => {
    const page = await boris.createPage(ws, "Notes");
    const empty = (await boris.post(`/api/pages/${page}/synced-blocks`, {})).json().id as string;
    expect((await info(boris, empty))!.content).toEqual(doc({ type: "paragraph" }));
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${page}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/pages/${page}/synced-blocks`, {})).statusCode).toBe(404);
    // Locked pages don't get new ones either.
    await boris.patch(`/api/pages/${page}`, { locked: true });
    expect((await boris.post(`/api/pages/${page}/synced-blocks`, {})).statusCode).toBe(423);
  });

  it("can't be read without access to the page where they live", async () => {
    const secret = await boris.createPage(ws, "Privé");
    const id = await makeSynced(boris, secret, para("Code de la porte : 1234"));
    const shared = await boris.createPage(ws, "Partagé");
    await writeContent(app.collab, app.db, shared, doc(para("Bonjour"), synced(id)), null);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/pages/${shared}/shares`, { userId: await alice.id(), role: "editor" });

    expect(await info(alice, id)).toBeNull();
    // The Markdown of the page says so instead of showing it; Boris's has it.
    const markdown = (await alice.get(`/api/pages/${shared}/content`)).json().markdown as string;
    expect(markdown).toContain("Pas d'accès à ce contenu");
    expect(markdown).not.toContain("1234");
    expect((await boris.get(`/api/pages/${shared}/content`)).json().markdown).toContain("Code de la porte : 1234");
    // Nor offered by "/synced", nor found by the search.
    expect((await alice.get("/api/synced-blocks")).json().blocks).toEqual([]);
    expect((await alice.get("/api/search?q=porte")).json().results).toEqual([]);

    // Once the page is shared with her, she can.
    await boris.put(`/api/pages/${secret}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await info(alice, id))!.role).toBe("viewer");
  });

  it("are listed by /synced, and found by the search under the page where they live", async () => {
    const office = await boris.createPage(ws, "Bureau");
    const id = await makeSynced(boris, office, para("Horaires d'ouverture : 9h-18h"));
    const other = await boris.createPage(ws, "Accueil");
    await makeSynced(boris, other, para("Numéros utiles"));

    const all = (await boris.get("/api/synced-blocks")).json().blocks as SyncedBlockSummary[];
    expect(all.map((b) => b.preview).sort()).toEqual(["Horaires d'ouverture : 9h-18h", "Numéros utiles"]);
    const found = (await boris.get("/api/synced-blocks?q=horaires")).json().blocks as SyncedBlockSummary[];
    expect(found).toEqual([expect.objectContaining({ id, host: expect.objectContaining({ id: office, title: "Bureau" }) })]);
    // By the title of its page too.
    expect(((await boris.get("/api/synced-blocks?q=accueil")).json().blocks as SyncedBlockSummary[]).map((b) => b.preview)).toEqual(["Numéros utiles"]);

    const results = (await boris.get("/api/search?q=ouverture")).json().results as { id: string; title: string; snippet: string }[];
    expect(results).toEqual([expect.objectContaining({ id: office, title: "Bureau" })]);
    expect(results[0]!.snippet).toContain("ouverture");
  });

  it("list a link they hold under the page where they live", async () => {
    const target = await boris.createPage(ws, "Contacts");
    const office = await boris.createPage(ws, "Bureau");
    const id = await makeSynced(boris, office, { type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: target, title: "Contacts" } }] });
    expect(id).toBeTruthy();
    const backlinks = (await boris.get(`/api/pages/${target}/backlinks`)).json().pages as { id: string }[];
    expect(backlinks.map((p) => p.id)).toEqual([office]);
  });

  it("are written out in exports and public pages", async () => {
    const office = await boris.createPage(ws, "Bureau");
    const id = await makeSynced(boris, office, para("Adresse : 1 rue des Lilas"));
    const page = await boris.createPage(ws, "Infos");
    await writeContent(app.collab, app.db, page, doc(synced(id), para("Fin")), null);

    const link = (await boris.put(`/api/pages/${page}/public-link`, { includeSubpages: false })).json().link;
    const pub = new Client(app);
    const content = (await pub.get(`/api/public/${link.token}/pages/${page}`)).json().page.content as ProseMirrorNode;
    expect(content.content!.map((n) => n.type)).toEqual(["paragraph", "paragraph"]);
    expect(JSON.stringify(content)).toContain("1 rue des Lilas");

    // A public link made by someone who can't read the block doesn't publish it.
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const page2 = await boris.createPage(ws, "Infos 2");
    await writeContent(app.collab, app.db, page2, doc(synced(id)), null);
    await boris.put(`/api/pages/${page2}/shares`, { userId: await alice.id(), role: "full" });
    const link2 = (await alice.put(`/api/pages/${page2}/public-link`, {})).json().link;
    const content2 = JSON.stringify((await pub.get(`/api/public/${link2.token}/pages/${page2}`)).json().page.content);
    expect(content2).not.toContain("Lilas");
    expect(content2).toMatch(/Pas d'accès à ce contenu|No access to this content/);

    // The export of the space has no file for the hidden page.
    const zip = await boris.get(`/api/workspaces/${ws}/export`);
    expect(zip.statusCode).toBe(200);
    expect(zip.rawPayload.toString("latin1")).not.toMatch(/Bureau\/[^/]*\.md/);
  });

  describe("in what goes to people without access", () => {
    const secret = "IBAN of the club";
    let alice: Client;
    let aliceId: string;
    beforeEach(async () => {
      alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
      aliceId = await alice.id();
    });
    const share = (page: string, role: string) => boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role });
    const block = async (host: string, ...content: ProseMirrorNode[]) => (await boris.post(`/api/pages/${host}/synced-blocks`, { content })).json().id as string;
    const publish = async (c: Client, page: string) => (await c.put(`/api/pages/${page}/public-link`, {})).json().link.token as string;
    const visited = async (token: string, page: string) => JSON.stringify((await new Client(app).get(`/api/public/${token}/pages/${page}`)).json().page.content);

    it("are left out when somebody who may edit the page can't read them, and come back once they can", async () => {
      const books = await boris.createPage(ws, "Books");
      const id = await block(books, para(secret));
      const site = await boris.createPage(ws, "Site");
      const token = await publish(boris, site);
      await share(site, "editor");
      expect((await alice.put(`/api/pages/${site}/content`, { content: doc(synced(id), para("Welcome")) })).statusCode).toBe(200);
      expect(await visited(token, site)).not.toContain(secret);
      expect(await visited(token, site)).toContain("Welcome");
      await share(books, "viewer");
      expect(await visited(token, site)).toContain(secret);
      // Readers of the published page put nothing in it.
      await boris.delete(`/api/pages/${books}/shares/${aliceId}`);
      await share(site, "commenter");
      expect(await visited(token, site)).toContain(secret);
    });

    it("are left out too when a block on the way to them may be edited or read by somebody who can't read them", async () => {
      const id = await block(await boris.createPage(ws, "Books"), para(secret));
      const news = await boris.createPage(ws, "News");
      const outer = await block(news, para("In the news"), synced(id));
      const site = await boris.createPage(ws, "Site");
      await boris.put(`/api/pages/${site}/content`, { content: doc(synced(outer)) });
      const token = await publish(boris, site);
      expect(await visited(token, site)).toContain(secret);
      // Alice may edit the block in between, but not the page.
      await share(news, "editor");
      expect(await visited(token, site)).toContain("In the news");
      expect(await visited(token, site)).not.toContain(secret);
      // Now the page, and only read the block in between, whose own editors can all read the inner one.
      await share(news, "viewer");
      await share(site, "editor");
      expect(await visited(token, site)).toContain("In the news");
      expect(await visited(token, site)).not.toContain(secret);
    });

    it("are published with the page they live in, whoever may edit it, also in a mini-site", async () => {
      const home = await boris.createPage(ws, "Home");
      const contact = await boris.createPage(ws, "Contact", home);
      const id = await block(contact, para("1 Main Street"));
      await boris.put(`/api/pages/${home}/content`, { content: doc(synced(id)) });
      const token = await publish(boris, home);
      await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
      const books = await boris.createPage(ws, "Books");
      const outside = await block(books, para(secret));
      await share(contact, "editor");
      await alice.put(`/api/pages/${contact}/content`, { content: doc(synced(id), synced(outside)) });
      expect(await visited(token, home)).toContain("1 Main Street");
      expect(await visited(token, contact)).toContain("1 Main Street");
      expect(await visited(token, contact)).not.toContain(secret);
    });

    it("are left out of a template of the whole server in the same way, and of nobody's own template file", async () => {
      const id = await block(await boris.createPage(ws, "Books"), para(secret));
      const template = await boris.createPage(ws, "Minutes");
      await boris.patch(`/api/pages/${template}`, { template: true });
      const own = await block(template, para("Agenda"));
      await share(template, "editor");
      await alice.put(`/api/pages/${template}/content`, { content: doc(synced(own), synced(id)) });
      const { template: made } = (await boris.post("/api/admin/gallery/publish", { pageId: template })).json();
      const file = (await alice.get(`/api/gallery/${made.id}/file`)).body;
      expect(file).toContain("Agenda");
      expect(file).not.toContain(secret);
      expect((await boris.get(`/api/gallery/${template}/file`)).body).toContain(secret);
      expect((await alice.get(`/api/gallery/${template}/file`)).body).not.toContain(secret);
    });

    it("are left out once whoever made the link has no account they can use", async () => {
      await boris.patch(`/api/admin/users/${aliceId}`, { role: "admin" });
      const books = await alice.createPage(await alice.personalWorkspace(), "Books");
      const id = (await alice.post(`/api/pages/${books}/synced-blocks`, { content: [para(secret)] })).json().id as string;
      const site = await alice.createPage(await alice.personalWorkspace(), "Site");
      await alice.put(`/api/pages/${site}/content`, { content: doc(synced(id)) });
      const token = await publish(alice, site);
      expect(await visited(token, site)).toContain(secret);
      await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true });
      expect(await visited(token, site)).not.toContain(secret);
    });

    describe("and are counted for whoever shares the page", () => {
      const leftOut = async (page: string) => (await boris.get(`/api/pages/${page}/public-link`)).json().link.leftOut as { author: number; editors: number };
      const put = async (page: string, ...content: ProseMirrorNode[]) => expect((await boris.put(`/api/pages/${page}/content`, { content: doc(...content) })).statusCode).toBe(200);
      const linesIn = async (token: string, page: string) => (await visited(token, page)).split(t("synced.noAccess")).length - 1;

      it("by the reason for which visitors don't get them, without a word about which ones", async () => {
        const books = await boris.createPage(ws, "Books");
        const id = await block(books, para(secret));
        const site = await boris.createPage(ws, "Site");
        await put(site, synced(id), para("Welcome"));
        const token = await publish(boris, site);
        expect(await leftOut(site)).toEqual({ author: 0, editors: 0 });
        await share(site, "full");
        expect(await visited(token, site)).not.toContain(secret);
        expect(await leftOut(site)).toEqual({ author: 0, editors: 1 });
        const hers = await alice.get(`/api/pages/${site}/public-link`);
        expect(hers.json().link.leftOut).toEqual({ author: 0, editors: 1 });
        for (const words of ["Books", books, id, secret]) expect(hers.body).not.toContain(words);
        // What Share says to do helps.
        await share(books, "viewer");
        expect(await visited(token, site)).toContain(secret);
        expect(await leftOut(site)).toEqual({ author: 0, editors: 0 });

        // A link that she made, who may no longer edit the page: only her own right is missing then.
        await boris.delete(`/api/pages/${site}/public-link`);
        const second = await publish(alice, site);
        await share(site, "viewer");
        await boris.delete(`/api/pages/${books}/shares/${aliceId}`);
        expect(await visited(second, site)).not.toContain(secret);
        expect(await leftOut(site)).toEqual({ author: 1, editors: 0 });
      });

      it("once for each page of a site that shows them, also within another one, and not when they are gone", async () => {
        const books = await boris.createPage(ws, "Books");
        const id = await block(books, para(secret));
        const site = await boris.createPage(ws, "Site");
        const about = await boris.createPage(ws, "About", site);
        const own = await block(site, para("Ours"), synced(id));
        await put(site, synced(id), synced(id));
        await put(about, synced(own));
        const token = await publish(boris, site);
        await share(site, "editor");
        expect(await leftOut(site)).toEqual({ author: 0, editors: 2 });
        expect(await visited(token, about)).toContain("Ours");
        await boris.put(`/api/pages/${site}/public-link`, { includeSubpages: false });
        expect(await leftOut(site)).toEqual({ author: 0, editors: 1 });
        await boris.delete(`/api/pages/${books}`);
        expect(await leftOut(site)).toEqual({ author: 0, editors: 0 });
      });

      it("but not those in the row templates of a database, which visitors don't get", async () => {
        const id = await block(await boris.createPage(ws, "Books"), para(secret));
        const list = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Reading" })).json().database.id as string;
        const template = (await boris.post(`/api/databases/${list}/templates`, {})).json().template.id as string;
        await put(template, synced(id));
        await put(await boris.createPage(ws, "Below the template", template), synced(id));
        await publish(boris, list);
        await share(list, "editor");
        expect(await leftOut(list)).toEqual({ author: 0, editors: 0 });
        const row = (await boris.post(`/api/databases/${list}/rows`, { values: {} })).json().row.id as string;
        await put(row, synced(id));
        expect(await leftOut(list)).toEqual({ author: 0, editors: 1 });
      });

      it("without going round when they show each other", async () => {
        const site = await boris.createPage(ws, "Site");
        const [one, two] = [await block(site, para("One")), await block(site, para("Two"))];
        await put(one, para("One"), synced(two));
        await put(two, para("Two"), synced(one));
        await put(site, synced(one), synced(two));
        const token = await publish(boris, site);
        expect(await visited(token, site)).toContain("Two");
        expect(await leftOut(site)).toEqual({ author: 0, editors: 0 });
      });

      it("whenever a line stands for one on the page, and only then, whoever may read and edit what", async () => {
        let seed = 630;
        const any = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
        const eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
        const people = [aliceId, await eve.id()];
        const site = await boris.createPage(ws, "Site");
        const token = await publish(boris, site);
        const hosts = [site, await boris.createPage(ws, "One"), await boris.createPage(ws, "Two"), await boris.createPage(ws, "Three")];
        // Each shows only those made before it, so that none is left out because it shows itself.
        const blocks: string[] = [];
        for (let i = 0; i < 8; i++) blocks.push(await block(hosts[i % hosts.length]!, para(`Block ${i}`)));
        const seen = { some: 0, none: 0 };
        for (let round = 0; round < 40; round++) {
          for (const page of hosts) {
            const userId = people[any(2)]!;
            const role = [null, "viewer", "editor"][any(3)];
            if (role) await boris.put(`/api/pages/${page}/shares`, { userId, role });
            else await boris.delete(`/api/pages/${page}/shares/${userId}`);
          }
          const at = any(blocks.length);
          await put(blocks[at]!, para(`Block ${at}`), ...blocks.slice(0, at).filter(() => any(3) === 0).map(synced));
          await put(site, para("Welcome"), ...blocks.filter(() => any(3) === 0).map(synced));
          const [lines, { author, editors }] = [await linesIn(token, site), await leftOut(site)];
          expect(author).toBe(0);
          expect(editors > 0, `round ${round}: ${editors} counted, ${lines} on the page`).toBe(lines > 0);
          expect(editors).toBeLessThanOrEqual(lines);
          seen[lines ? "some" : "none"]++;
        }
        expect(Math.min(seen.some, seen.none)).toBeGreaterThan(4);
      });
    });

    it("can't be read by their id, whether or not the page where they were made shows them", async () => {
      const site = await boris.createPage(ws, "Site");
      const id = await block(site, para("Taken out later"));
      const below = await boris.createPage(ws, "Below", site);
      const token = await publish(boris, site);
      const opened = async (page: string) => await new Client(app).get(`/api/public/${token}/pages/${page}`);
      for (const content of [doc(synced(id)), doc(para("Welcome"))]) {
        await boris.put(`/api/pages/${site}/content`, { content });
        const res = await opened(id);
        expect(res.statusCode).toBe(404);
        expect(res.body).not.toContain("Taken out later");
      }
      expect((await opened(below)).statusCode).toBe(200);

      // Nor does a computer that is kept in step make the hidden page an ordinary one.
      const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
      const open = await boris.createPage(team, "Open");
      const part = await block(open, para("Taken out later"));
      const link = await publish(boris, open);
      const page = app.db.select().from(pages).where(eq(pages.id, part)).get()!;
      const at = Date.now() + 60_000;
      const data = { ...page, createdAt: page.createdAt.getTime(), deletedAt: null, content: null, kind: "page", title: "Part", fieldClock: { kind: at, title: at } };
      const res = await boris.post(`/api/sync/${team}/push`, { peer: "computer-0001", changes: [{ entity: "page", id: part, data }] });
      expect([res.statusCode, res.json().applied], res.body).toEqual([200, 1]);
      expect(app.db.select().from(pages).where(eq(pages.id, part)).get()).toMatchObject({ kind: "block", title: "Part" });
      expect((await new Client(app).get(`/api/public/${link}/pages/${part}`)).statusCode).toBe(404);
    });

    it("come back at the same address once somebody else saves the link of a disabled account, which is theirs then", async () => {
      const id = await block(await boris.createPage(ws, "Books"), para(secret));
      const site = await boris.createPage(ws, "Site");
      const other = await boris.createPage(ws, "Other");
      for (const page of [site, other]) {
        await boris.put(`/api/pages/${page}/content`, { content: doc(synced(id)) });
        await share(page, "full");
      }
      const books = app.db.select().from(pages).where(eq(pages.id, id)).get()!.parentId!;
      await share(books, "viewer");
      const [token, second] = [await publish(alice, site), await publish(alice, other)];
      await alice.put(`/api/pages/${site}/public-link/site`, { enabled: true, title: "The club" });
      const madeBy = (page: string) => app.db.select().from(publicLinks).where(eq(publicLinks.pageId, page)).get()!.createdBy;
      const borisId = await boris.id();

      // While its maker has their account, a link stays theirs.
      await boris.put(`/api/pages/${site}/public-link`, { includeSubpages: true });
      await boris.put(`/api/pages/${site}/public-link/site`, { description: "Notes" });
      expect(madeBy(site)).toBe(aliceId);
      await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true });
      expect(await visited(token, site)).not.toContain(secret);

      const saved = (await boris.put(`/api/pages/${site}/public-link/site`, { description: "Notes" })).json().link;
      expect(saved).toMatchObject({ token, site: { enabled: true, title: "The club" } });
      expect(madeBy(site)).toBe(borisId);
      expect(await visited(token, site)).toContain(secret);

      expect((await boris.put(`/api/pages/${other}/public-link`, {})).json().link.token).toBe(second);
      expect(madeBy(other)).toBe(borisId);
      expect(await visited(second, other)).toContain(secret);
      const log = (await boris.get("/api/admin/audit")).json().events as { action: string; details: { takenOver?: boolean } | null }[];
      expect(log.filter((e) => e.action === "page.public_link_changed" && e.details?.takenOver)).toHaveLength(2);
    });

    it("stay hidden when the page shows one that whoever made the link couldn't read, whoever saves it once they are gone", async () => {
      const books = await boris.createPage(ws, "Books");
      const id = await block(books, para(secret));
      const news = await boris.createPage(ws, "News");
      await share(news, "editor");
      const outer = await block(news, para("In the news"));
      const save = async (page: string) => {
        expect((await boris.put(`/api/pages/${page}/public-link`, { includeSubpages: false })).statusCode).toBe(200);
        expect((await boris.put(`/api/pages/${page}/public-link/site`, { description: "Notes" })).statusCode).toBe(200);
        expect((await boris.put(`/api/pages/${page}/public-link`, { includeSubpages: true })).statusCode).toBe(200);
      };
      /** A page that Alice manages, where she puts a block she knows only the id of, and its public link, which is hers. */
      const planted = async (parentId?: string, sourceId = id) => {
        const site = await boris.createPage(ws, "Site", parentId);
        if (!parentId) await share(site, "full");
        const host = parentId ? site : await alice.createPage(ws, "Below", site);
        expect((await alice.put(`/api/pages/${host}/content`, { content: doc(synced(sourceId)) })).statusCode).toBe(200);
        return { site, host, token: await publish(alice, site) };
      };
      const parent = await boris.createPage(ws, "Parent");
      await share(parent, "full");
      const [gone, lowered, moved, disabled, inner] = [await planted(), await planted(), await planted(parent), await planted(), await planted(undefined, outer)];
      expect((await alice.put(`/api/pages/${outer}/content`, { content: doc(para("In the news"), synced(id)) })).statusCode).toBe(200);
      const trashed = await planted();
      await boris.delete(`/api/pages/${trashed.host}`);

      // With an active account the link stays hers, whatever becomes of her rights.
      await boris.delete(`/api/pages/${gone.site}/shares/${aliceId}`);
      await share(lowered.site, "viewer");
      expect((await boris.post(`/api/pages/${moved.site}/move`, { parentId: null, index: 0 })).statusCode).toBe(200);
      for (const { site, host, token } of [gone, lowered, moved]) {
        await save(site);
        expect(await visited(token, host)).not.toContain(secret);
      }

      await boris.patch(`/api/admin/users/${aliceId}`, { disabled: true });
      for (const { site, host, token } of [gone, lowered, moved, disabled, inner]) {
        await save(site);
        expect(await visited(token, host)).not.toContain(secret);
      }
      await save(trashed.site);
      expect((await boris.post(`/api/pages/${trashed.host}/restore`)).statusCode).toBe(200);
      expect(await visited(trashed.token, trashed.host)).not.toContain(secret);

      // Without that block it passes on, and what is put there from then on goes by the rights of whoever has it now.
      await boris.put(`/api/pages/${disabled.host}/content`, { content: doc(para("Welcome")) });
      await save(disabled.site);
      await boris.put(`/api/pages/${disabled.host}/content`, { content: doc(synced(id)) });
      expect(await visited(disabled.token, disabled.host)).toContain(secret);
    });

    it("stay hidden at the link of an account that is deleted, as nobody knows what it could read", async () => {
      const id = await block(await boris.createPage(ws, "Books"), para(secret));
      const site = await boris.createPage(ws, "Site");
      await share(site, "full");
      await alice.put(`/api/pages/${site}/content`, { content: doc(synced(id)) });
      const token = await publish(alice, site);
      app.db.delete(users).where(eq(users.id, aliceId)).run();
      expect((await boris.put(`/api/pages/${site}/public-link`, { includeSubpages: true })).statusCode).toBe(200);
      expect(await visited(token, site)).not.toContain(secret);
    });

    describe("by way of a copy", () => {
      const stored = (page: string) => JSON.stringify(app.db.select().from(pages).where(eq(pages.id, page)).get()!.contentJson);
      const put = async (c: Client, page: string, ...content: ProseMirrorNode[]) => expect((await c.put(`/api/pages/${page}/content`, { content: doc(...content) })).statusCode).toBe(200);
      let books: string;
      let id: string;
      beforeEach(async () => {
        books = await boris.createPage(ws, "Books");
        id = await block(books, para(secret));
      });
      /** A template of Boris's in which Alice, who can't read it, put the block, in the template itself and in a page below. */
      const template = async (...content: ProseMirrorNode[]) => {
        const page = await boris.createPage(ws, "Minutes");
        await share(page, "editor");
        await put(alice, page, para("Agenda"), ...content);
        await boris.patch(`/api/pages/${page}`, { template: true });
        return page;
      };

      it("are left out of a page made from a template that somebody may edit who can't read them, nor edit the page", async () => {
        const tpl = await template(synced(id));
        await put(alice, await boris.createPage(ws, "Annex", tpl), para("Annex"), synced(id));
        const site = await boris.createPage(ws, "Site");
        const token = await publish(boris, site);
        expect((await boris.post(`/api/pages/${site}/apply-template`, { templateId: tpl })).statusCode).toBe(200);
        expect(await visited(token, site)).toContain("Agenda");
        expect(await visited(token, site)).not.toContain(secret);
        const annex = app.db.select().from(pages).where(eq(pages.parentId, site)).all().find((p) => p.title === "Annex")!;
        expect(await visited(token, annex.id)).toContain("Annex");
        expect(await visited(token, annex.id)).not.toContain(secret);
        // Published only later: the copy doesn't hold them either.
        const { pageId } = (await boris.post("/api/gallery/use", { id: tpl, workspaceId: ws })).json();
        expect(stored(pageId)).toContain("Agenda");
        expect(stored(pageId)).not.toContain(id);
      });

      it("are left out of a row that somebody adds by hand, and of a copied page and row", async () => {
        const list = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "List" })).json().database.id as string;
        const token = await publish(boris, list);
        const tpl = (await boris.post(`/api/databases/${list}/templates`, {})).json().template.id as string;
        await boris.put(`/api/databases/${list}/default-template`, { templateId: tpl });
        await share(tpl, "editor");
        await put(alice, tpl, para("Agenda"), synced(id));
        const added = (await boris.post(`/api/databases/${list}/rows`, { values: {} })).json().row.id as string;
        await share(added, "editor");
        await put(alice, added, para("Agenda"), synced(id));
        const copied = (await boris.post(`/api/databases/${list}/rows/${added}/duplicate`, {})).json().row.id as string;
        const next = (await boris.post(`/api/databases/${list}/rows`, { values: {} })).json().row.id as string;
        const page = (await boris.post(`/api/pages/${await template(synced(id))}/duplicate`, {})).json().page.id as string;
        for (const row of [copied, next]) {
          expect(await visited(token, row)).toContain("Agenda");
          expect(await visited(token, row)).not.toContain(secret);
        }
        expect(stored(page)).toContain("Agenda");
        expect(stored(page)).not.toContain(id);
      });

      it("are left out too when only a block within the one put there can't be read", async () => {
        const news = await boris.createPage(ws, "News");
        const outer = await block(news, para("In the news"), synced(id));
        await share(news, "viewer");
        const tpl = await template(synced(outer));
        const site = await boris.createPage(ws, "Site");
        const token = await publish(boris, site);
        await boris.post(`/api/pages/${site}/apply-template`, { templateId: tpl });
        expect(await visited(token, site)).toContain("Agenda");
        expect(await visited(token, site)).not.toContain(secret);
      });

      it("stay when all who may edit the template can read them, or may edit the copy as well", async () => {
        const tpl = await template(synced(id));
        const inside = await block(tpl, para("Rules"));
        await put(boris, tpl, synced(id), synced(inside));
        // Alice may edit the page it goes to: there the rule for public pages is enough.
        const shared = await boris.createPage(ws, "Shared");
        await share(shared, "editor");
        await boris.post(`/api/pages/${shared}/apply-template`, { templateId: tpl });
        expect(stored(shared)).toContain(id);
        expect(await visited(await publish(boris, shared), shared)).not.toContain(secret);
        await share(books, "viewer");
        const site = await boris.createPage(ws, "Site");
        await boris.post(`/api/pages/${site}/apply-template`, { templateId: tpl });
        const seen = await visited(await publish(boris, site), site);
        expect(seen).toContain(secret);
        expect(seen).toContain("Rules");
      });

      it("keep the words of a block that is copied along, without what it shows of others at any depth", async () => {
        const tpl = await template();
        const news = await boris.createPage(ws, "News");
        const theirs = await block(news, para("In the news"), synced(id));
        await share(news, "viewer");
        const deepest = await block(tpl, para("Rule three"), synced(id), synced(theirs));
        const inner = await block(tpl, para("Rule two"), synced(deepest));
        const outer = await block(tpl, para("Rule one"), synced(id), synced(inner), para("Last rule"));
        // Two that show each other don't keep it going round.
        await put(boris, deepest, para("Rule three"), synced(id), synced(theirs), synced(outer));
        await put(boris, tpl, para("Agenda"), synced(outer), synced(id));
        const site = await boris.createPage(ws, "Site");
        const token = await publish(boris, site);
        expect((await boris.post(`/api/pages/${site}/apply-template`, { templateId: tpl })).statusCode).toBe(200);
        const duplicate = (await boris.post(`/api/pages/${tpl}/duplicate`, {})).json().page.id as string;
        for (const [page, seen] of [
          [site, await visited(token, site)],
          [duplicate, await visited(await publish(boris, duplicate), duplicate)],
        ] as const) {
          for (const words of ["Agenda", "Rule one", "Rule two", "Rule three", "Last rule"]) expect(seen).toContain(words);
          expect(seen).not.toContain(secret);
          const copies = app.db.select().from(pages).where(eq(pages.parentId, page)).all();
          expect(copies.map((p) => p.kind)).toEqual(["block", "block", "block"]);
          for (const held of [stored(page), ...copies.map((p) => stored(p.id))]) for (const left of [id, theirs]) expect(held).not.toContain(left);
        }
        // The template itself stays as it is.
        expect(stored(outer)).toContain(id);
      });

      it("are left out of a copied subpage with the block of the page above that shows them, unless that loses them itself", async () => {
        const book = await boris.createPage(ws, "Handbook");
        await share(book, "viewer");
        const chapter = await boris.createPage(ws, "Chapter", book);
        await share(chapter, "editor");
        const footer = await block(book, para("Footer"), synced(id));
        await put(boris, book, synced(footer));
        await put(alice, chapter, para("One"), synced(footer));
        const copyOfChapter = async () => {
          const copy = (await boris.post(`/api/pages/${book}/duplicate`, {})).json().page.id as string;
          const below = app.db.select().from(pages).where(eq(pages.parentId, copy)).all();
          const one = below.find((p) => p.title === "Chapter")!.id;
          return { footer: stored(below.find((p) => p.kind === "block")!.id), seen: await visited(await publish(boris, one), one) };
        };
        // Nobody who may edit the footer is kept from what it shows: Alice, who put it in the chapter, is.
        const first = await copyOfChapter();
        expect(first.footer).toContain(id);
        expect(first.seen).toContain("One");
        expect(first.seen).not.toContain(secret);

        const carol = await inviteUser(app, boris, { name: "Carol", email: "carol@example.com", password: "carol-password" });
        await boris.put(`/api/pages/${book}/shares`, { userId: await carol.id(), role: "editor" });
        const second = await copyOfChapter();
        expect(second.footer).not.toContain(id);
        expect(second.seen).toContain("Footer");
        expect(second.seen).not.toContain(secret);
      });
    });
  });

  it("are copied with the pages they live in, as synced blocks of their own", async () => {
    const office = await boris.createPage(ws, "Bureau");
    const id = await makeSynced(boris, office, para("Règlement intérieur"));
    const res = await boris.post(`/api/pages/${office}/duplicate`, {});
    expect(res.statusCode, res.body).toBe(200);
    const copyId = res.json().page.id as string;
    const copy = app.db.select().from(pages).where(eq(pages.id, copyId)).get()!;
    const sourceId = (copy.contentJson as ProseMirrorNode).content!.find((n) => n.type === "syncedBlock")!.attrs!.sourceId as string;
    expect(sourceId).not.toBe(id);
    expect(app.db.select().from(pages).where(eq(pages.id, sourceId)).get()).toMatchObject({ kind: "block", parentId: copyId });
  });

  it("go to the trash with the page they live in", async () => {
    const office = await boris.createPage(ws, "Bureau");
    const id = await makeSynced(boris, office, para("Planning"));
    const kitchen = await boris.createPage(ws, "Cuisine");
    await writeContent(app.collab, app.db, kitchen, doc(synced(id)), null);
    expect((await boris.delete(`/api/pages/${office}`)).statusCode).toBe(200);
    expect(await info(boris, id)).toBeNull();
    expect((await boris.get(`/api/pages/${kitchen}/content`)).json().markdown).toContain("Pas d'accès à ce contenu");
    await boris.post(`/api/pages/${office}/restore`, {});
    expect((await info(boris, id))!.pages.map((p) => p.title).sort()).toEqual(["Bureau", "Cuisine"]);
  });

  /** What the blocks shown in one another hold and how often each shows the next one. Gives the page that shows the first. */
  const nested = (blocks: number, shows: (next: string, number: number) => ProseMirrorNode[], last: (id: string) => ProseMirrorNode[]) => {
    const ids = Array.from({ length: blocks }, () => randomUUID());
    const values = ids.map((id, i) => ({
      id,
      workspaceId: ws,
      kind: "block" as const,
      contentJson: doc(...(i + 1 < blocks ? shows(ids[i + 1]!, i + 1) : last(id))),
    }));
    app.db.insert(pages).values(values).run();
    return doc(synced(ids[0]!), para("End"));
  };
  const textOf = (node: ProseMirrorNode) => (node.content ?? []).map((n) => n.content?.map((c) => c.text).join("") ?? n.type);

  it("are read and asked about once, however often a page shows them", () => {
    const twice = (next: string) => [synced(next), synced(next)];
    const asked: string[] = [];
    const written = inlineSyncedBlocks(app.db, nested(14, twice, () => [para("x")]), (id) => asked.push(id) > 0);
    expect(asked).toHaveLength(14);
    expect(new Set(asked).size).toBe(14);
    expect(textOf(written)).toEqual([...Array(2 ** 13).fill("x"), "End"]);
  });

  it("are compared once with each place that shows them when they are published, however many ways lead to them", async () => {
    const root = await boris.createPage(ws, "Site");
    const page = nested(40, (next) => [synced(next), synced(next)], () => [para("x")]);
    app.db.update(pages).set({ parentId: root }).where(eq(pages.kind, "block")).run();
    const prepared = vi.spyOn(app.db.$client, "prepare");
    const at = performance.now();
    const written = inlineSyncedBlocks(app.db, page, () => true, { pageId: root, anyway: () => false });
    expect(performance.now() - at).toBeLessThan(2_000);
    // A few statements for each of the 40 blocks, and not for each of the showings.
    expect(prepared.mock.calls.length).toBeLessThan(40 * 12);
    prepared.mockRestore();
    expect(textOf(written).at(-1)).toBe("End");
  });

  it("come out whole and in their order when they show one another", () => {
    const around = (next: string, number: number) => [para(`${number} before`), synced(next), para(`${number} between`), synced(next)];
    const written = inlineSyncedBlocks(
      app.db,
      nested(3, around, () => [para("3")]),
      () => true,
    );
    const second = ["2 before", "3", "2 between", "3"];
    expect(textOf(written)).toEqual(["1 before", ...second, "1 between", ...second, "End"]);
  });

  it("that would come to more than a page can hold are left out from there on, and what the page itself holds stays", () => {
    const lines = Array.from({ length: 1_000 }, (_, i) => para(`Line ${i}`));
    const { content } = nested(1, () => [], () => lines);
    const shown = Array.from({ length: 200 }, (_, i) => [content![0]!, para(`After ${i}`)]).flat();
    const text = textOf(inlineSyncedBlocks(app.db, doc(...shown, para("End")), () => true));
    // Each showing is written whole or not at all.
    const whole = text.filter((line) => line === "Line 0").length;
    expect(whole).toBeGreaterThan(30);
    expect(whole).toBeLessThan(50);
    expect(text.filter((line) => line === "Line 999")).toHaveLength(whole);
    expect(text.filter((line) => line === t("synced.noAccess"))).toHaveLength(200 - whole);
    expect(text.filter((line) => line.startsWith("After "))).toEqual(Array.from({ length: 200 }, (_, i) => `After ${i}`));
    expect(text.at(-1)).toBe("End");
  });

  const long = "x".repeat(1_000_000);
  it.each<[string, ProseMirrorNode]>([
    ["line", para(long)],
    ["formula", { type: "mathBlock", attrs: { latex: long } }],
  ])("that hold one very long %s are left out from there on too, and what the page itself holds stays", (_name, held) => {
    const { content } = nested(1, () => [], () => [held]);
    const { content: written } = inlineSyncedBlocks(app.db, doc(...Array.from({ length: 200 }, () => content![0]!), para("End")), () => true);
    const asHeld = JSON.stringify(held);
    const whole = written!.filter((node) => JSON.stringify(node) === asHeld).length;
    // About 10 million characters in all.
    expect(whole).toBeGreaterThan(5);
    expect(whole).toBeLessThan(15);
    expect(textOf(doc(...written!.slice(whole)))).toEqual([...Array(200 - whole).fill(t("synced.noAccess")), "End"]);
  });

  it.each<[string, (id: string) => ProseMirrorNode[]]>([
    ["empty", () => []],
    ["one that shows itself", (id) => [synced(id)]],
  ])("that hold nothing but each other are written out in a moment, with the last one %s", (_name, last) => {
    const page = nested(40, (next) => [synced(next), synced(next)], last);
    const at = performance.now();
    const written = inlineSyncedBlocks(app.db, page, () => true);
    expect(performance.now() - at).toBeLessThan(1_000);
    expect(written.content!.at(-1)).toEqual(para("End"));
  });
});

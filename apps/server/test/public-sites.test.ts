import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { normalizeSiteDomain } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { pages, publicLinks } from "../src/db/schema.js";

let app: FastifyInstance;
let boris: Client;
let anon: Client;

const INDEX = `<!doctype html><html><head><title>Whispmind</title><link rel="icon" href="/favicon.svg" /></head><body><div id="root"></div></body></html>`;

beforeEach(async () => {
  const webDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-web-"));
  fs.writeFileSync(path.join(webDir, "index.html"), INDEX);
  app = await makeApp(undefined, { WEB_DIR: webDir });
  boris = await setupAdmin(app);
  anon = new Client(app);
});

/** Writes a page's text as the editor would save it (the search index follows). */
function setText(pageId: string, text: string) {
  const json = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
  app.db.update(pages).set({ contentJson: json, contentText: text }).where(eq(pages.id, pageId)).run();
}

const upload = async (pageId: string, type = "image/png") => {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="share.png"\r\nContent-Type: ${type}\r\n\r\n`),
    Buffer.from("89504e470d0a1a0a", "hex"),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await boris.request("POST", `/api/pages/${pageId}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
  return res.json().attachment as { id: string };
};

async function publishedDocs() {
  const ws = await boris.personalWorkspace();
  const home = await boris.createPage(ws, "Documentation");
  const install = await boris.createPage(ws, "Installation", home);
  const backup = await boris.createPage(ws, "Sauvegardes", home);
  const secret = await boris.createPage(ws, "Notes privées");
  setText(install, "Lancez le conteneur Docker avec le volume de données.");
  setText(backup, "Copiez le dossier de données chaque nuit.");
  setText(secret, "Le conteneur Docker de production a pour mot de passe hunter2.");
  const link = (await boris.put(`/api/pages/${home}/public-link`, { includeSubpages: false })).json().link;
  return { ws, home, install, backup, secret, link };
}

describe("mini-sites", () => {
  it("are off until asked for: a public link stays a plain page, without a search", async () => {
    const { home, link } = await publishedDocs();
    expect(link.site).toMatchObject({ enabled: false, title: null, domain: null, url: `http://localhost:3000/p/${link.token}` });
    const res = await boris.get(`/api/pages/${home}/public-link`);
    expect(res.json().sitePolicy).toEqual({ sites: true, domains: true });
    expect((await anon.get(`/api/public/${link.token}`)).json().site).toBeNull();
    expect((await anon.get(`/api/public/${link.token}/search?q=docker`)).statusCode).toBe(404);
  });

  it("publish the page and its subpages with a title, a description, a colour and a search box", async () => {
    const { home, install, link } = await publishedDocs();
    const res = await boris.put(`/api/pages/${home}/public-link/site`, {
      enabled: true,
      title: "  Guide de Whispmind ",
      description: "Tout pour installer et sauvegarder.",
      accent: "#E11D48",
    });
    expect(res.statusCode).toBe(200);
    // A site is the page with its subpages.
    expect(res.json().link).toMatchObject({ includeSubpages: true, site: { enabled: true, title: "Guide de Whispmind", accent: "#e11d48" } });

    const site = (await anon.get(`/api/public/${link.token}`)).json();
    expect(site.site).toMatchObject({ title: "Guide de Whispmind", description: "Tout pour installer et sauvegarder.", accent: "#e11d48", domain: null });
    expect(site.site.brand.name).toBe("Whispmind");
    expect(site.pages.map((p: { title: string }) => p.title).sort()).toEqual(["Installation", "Sauvegardes"]);

    // The search finds the words in the site's pages, never in other pages.
    const found = (await anon.get(`/api/public/${link.token}/search?q=docker`)).json().results;
    expect(found.map((r: { id: string }) => r.id)).toEqual([install]);
    expect(found[0].snippet).toContain("\u0001Docker\u0002");
    expect((await anon.get(`/api/public/${link.token}/search?q=hunter2`)).json().results).toEqual([]);
    // Words in quotation marks where they stand together.
    const quoted = async (q: string) => (await anon.get(`/api/public/${link.token}/search?q=${encodeURIComponent(q)}`)).json().results.length;
    expect([await quoted('"dossier de données"'), await quoted('"données de dossier"')]).toEqual([1, 0]);
    // Unfinished last word, accents left out.
    expect((await anon.get(`/api/public/${link.token}/search?q=donnees%20sauv`)).json().results.map((r: { title: string }) => r.title)).toEqual([
      "Sauvegardes",
    ]);
    expect((await anon.get(`/api/public/${link.token}/search?q=`)).json().results).toEqual([]);

    // Empty texts go back to the defaults.
    const cleared = (await boris.put(`/api/pages/${home}/public-link/site`, { title: "", accent: null })).json().link.site;
    expect(cleared).toMatchObject({ title: null, accent: null });
    expect((await anon.get(`/api/public/${link.token}`)).json().site.title).toBe("Documentation");
  });

  it("find their pages by a word that hundreds of private pages have in their title", async () => {
    const { ws, home, install, link } = await publishedDocs();
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true })).statusCode).toBe(200);
    const search = async () => (await anon.get(`/api/public/${link.token}/search?q=docker`)).json().results;
    const before = await search();
    expect(before.map((r: { id: string }) => r.id)).toEqual([install]);
    const other = await boris.createPage(ws, "Other");
    const insert = app.db.$client.prepare("INSERT INTO pages (id, workspace_id, parent_id, kind, title) VALUES (?, ?, ?, 'page', 'Docker')");
    app.db.$client.transaction(() => {
      for (let i = 0; i < 400; i++) insert.run(`private-${i}`, ws, i % 2 ? other : null);
    })();
    expect(await search()).toEqual(before);
  });

  it("never find or show the title of a private page in the search, as the page itself doesn't", async () => {
    const { ws, home, install, backup, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
    const hidden = await boris.createPage(ws, "Licenciement Dupont");
    const write = (page: string, ...content: unknown[]) => boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "paragraph", content }] } });
    const text = (value: string) => ({ type: "text", text: value });
    const to = (pageId: string, title: string) => ({ type: "pageLink", attrs: { pageId, title } });
    // A block that lives in a private page, too.
    const block = (await boris.post(`/api/pages/${hidden}/synced-blocks`, { content: [{ type: "paragraph", content: [text("Indemnité")] }] })).json().id as string;
    await write(install, text("Voir trouvaille "), to(hidden, "Licenciement Dupont"), text(" et "), to(backup, "Sauvegardes"));
    expect((await boris.put(`/api/pages/${backup}/content`, { content: { type: "doc", content: [{ type: "paragraph", content: [text("Copiez la trouvaille")] }, { type: "syncedBlock", attrs: { sourceId: block } }] } })).statusCode).toBe(200);
    const search = async (q: string) =>
      (await anon.get(`/api/public/${link.token}/search?q=${encodeURIComponent(q)}`)).json().results as { id: string; title: string; snippet: string }[];

    expect((await anon.get(`/api/public/${link.token}/pages/${install}`)).body).not.toContain("Dupont");
    const found = await search("trouvaille");
    expect(found.map((r) => r.id).sort()).toEqual([install, backup].sort());
    expect(JSON.stringify(found)).not.toMatch(/Licenciement|Dupont/);
    // The words around the link are found, and so is the title of a page that the site publishes.
    expect(found.find((r) => r.id === install)!.snippet).toBe("Voir \u0001trouvaille\u0002  et Sauvegardes");
    expect((await search("voir sauvegardes")).map((r) => r.id)).toEqual([install]);
    // Not by the title itself, a part of it, or with other words: it would tell what the title says.
    for (const q of ["Licenciement", "dup", "trouvaille dupont", "Indemnité"]) expect(await search(q), q).toEqual([]);
    // Nor does anything stay from one search to the next.
    expect((await search("trouvaille")).length).toBe(2);
  });

  it("find the best pages first, also where many hold the word only in a private title", async () => {
    const { ws, home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
    const hidden = await boris.createPage(ws, "Phare phare phare");
    const make = async (title: string, json: unknown, text: string) => {
      const id = await boris.createPage(ws, title, home);
      app.db.update(pages).set({ contentJson: { type: "doc", content: [{ type: "paragraph", content: json }] }, contentText: text }).where(eq(pages.id, id)).run();
      return id;
    };
    for (let i = 0; i < 60; i++) await make(`Lien ${i}`, [{ type: "pageLink", attrs: { pageId: hidden, title: "Phare phare phare" } }], "Phare phare phare");
    const long = "Un mot parmi beaucoup d'autres, phare, et la suite du texte qui dit autre chose encore.";
    const inText = await make("Notes", [{ type: "text", text: long }], long);
    const inTitle = await make("Le phare", [{ type: "text", text: "Au bord de la mer" }], "Au bord de la mer");
    const results = (await anon.get(`/api/public/${link.token}/search?q=phare`)).json().results as { id: string; snippet: string }[];
    // The last one links to "Le phare", which the site publishes.
    expect(results.map((r) => r.id)).toEqual([inTitle, inText, home]);
    expect(results[0]!.snippet).toBe("Au bord de la mer");
  });

  it("keep their password: the search asks for it too", async () => {
    const { home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
    await boris.put(`/api/pages/${home}/public-link`, { password: "sésame-1234" });
    expect((await anon.get(`/api/public/${link.token}/search?q=docker`)).statusCode).toBe(401);
  });

  it("take an image of the page for previews, or its cover", async () => {
    const { ws, home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true });
    const cover = await upload(home);
    await boris.patch(`/api/pages/${home}`, { cover: `/api/attachments/${cover.id}` });
    let site = (await boris.get(`/api/pages/${home}/public-link`)).json().link.site;
    expect(site.imageUrl).toBe(`/api/public/${link.token}/attachments/${cover.id}`);

    const image = await upload(home);
    site = (await boris.put(`/api/pages/${home}/public-link/site`, { imageId: image.id })).json().link.site;
    expect(site).toMatchObject({ imageId: image.id, imageUrl: `/api/public/${link.token}/attachments/${image.id}` });
    expect((await anon.get(site.imageUrl)).statusCode).toBe(200);

    // Only an image attached to the published page itself.
    const other = await boris.createPage(ws, "Ailleurs");
    const elsewhere = await upload(other);
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { imageId: elsewhere.id })).json().error).toBe("bad_image");
    const text = await upload(home, "text/csv");
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { imageId: text.id })).statusCode).toBe(400);
    // An image a browser shows, as for covers: an SVG file is only ever downloaded.
    const vector = await upload(home, "image/svg+xml");
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { imageId: vector.id })).json().error).toBe("bad_image");

    // The site's image can't be deleted while the site shows it.
    const refused = await boris.delete(`/api/pages/${home}/attachments/${image.id}`);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe("attachment_in_use");
    expect((await anon.get(site.imageUrl)).statusCode).toBe(200);
    await boris.put(`/api/pages/${home}/public-link/site`, { imageId: null });
    expect((await boris.delete(`/api/pages/${home}/attachments/${image.id}`)).statusCode).toBe(200);
  });

  it("can have a domain of their own, which serves the site with its preview tags", async () => {
    const { ws, home, install, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true, description: "Le guide <officiel>" });
    for (const bad of ["pas un domaine", "localhost", "localhost:3000", "docs.example.org:8080"]) {
      expect((await boris.put(`/api/pages/${home}/public-link/site`, { domain: bad })).json().error).toBe("bad_domain");
    }
    const set = (await boris.put(`/api/pages/${home}/public-link/site`, { domain: "https://Docs.Example.org/guide" })).json().link.site;
    expect(set).toMatchObject({ domain: "docs.example.org", url: "http://docs.example.org" });

    // One domain, one site.
    const other = await boris.createPage(ws, "Blog");
    await boris.put(`/api/pages/${other}/public-link`, {});
    const taken = await boris.put(`/api/pages/${other}/public-link/site`, { enabled: true, domain: "docs.example.org" });
    expect(taken.statusCode).toBe(409);

    const home$ = await app.inject({ method: "GET", url: "/", headers: { host: "docs.example.org" } });
    expect(home$.body).toContain(`<meta name="whispmind-site" content="{&quot;token&quot;:&quot;${link.token}&quot;}" />`);
    expect(home$.body).toContain("<title>Documentation</title>");
    expect(home$.body).toContain('<meta property="og:description" content="Le guide &lt;officiel&gt;" />');
    const sub = await app.inject({ method: "GET", url: `/${install}`, headers: { host: "docs.example.org" } });
    expect(sub.body).toContain("<title>Installation · Documentation</title>");
    // The server's own address shows the app, without the site.
    const own = await app.inject({ method: "GET", url: "/", headers: { host: "localhost:3000" } });
    expect(own.body).not.toContain("whispmind-site");
    // The public link gets the same preview.
    const viaLink = await app.inject({ method: "GET", url: `/p/${link.token}/${install}` });
    expect(viaLink.body).toContain("<title>Installation · Documentation</title>");
    expect(viaLink.body).not.toContain("whispmind-site");

    // Behind a password, previews say nothing but the site's name.
    await boris.put(`/api/pages/${home}/public-link`, { password: "sésame-1234" });
    const locked = await app.inject({ method: "GET", url: `/${install}`, headers: { host: "docs.example.org" } });
    expect(locked.body).toContain("<title>Documentation</title>");
    expect(locked.body).not.toContain("og:description");

    // Without domains, the domain is kept but serves nothing.
    await boris.put("/api/admin/settings", { siteDomains: false });
    expect((await app.inject({ method: "GET", url: "/", headers: { host: "docs.example.org" } })).body).not.toContain("whispmind-site");
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { domain: "wiki.example.org" })).statusCode).toBe(403);
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { domain: null })).json().link.site.domain).toBeNull();
  });

  it("can be turned off by administrators, and are listed for them", async () => {
    const { home, link } = await publishedDocs();
    await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true, title: "Guide" });
    const list = (await boris.get("/api/admin/sites")).json().sites;
    expect(list).toEqual([
      { pageId: home, title: "Guide", icon: null, url: `http://localhost:3000/p/${link.token}`, domain: null, hasPassword: false, expired: false },
    ]);
    expect((await anon.get("/api/admin/sites")).statusCode).toBe(401);

    await boris.put("/api/admin/settings", { publicSites: false });
    // The link keeps working, as a plain public page.
    expect((await anon.get(`/api/public/${link.token}`)).json().site).toBeNull();
    expect((await anon.get(`/api/public/${link.token}/search?q=docker`)).statusCode).toBe(404);
    expect((await boris.get(`/api/pages/${home}/public-link`)).json().sitePolicy).toEqual({ sites: false, domains: false });
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { enabled: true })).json().error).toBe("sites_off");
    // It can still be turned off.
    expect((await boris.put(`/api/pages/${home}/public-link/site`, { enabled: false })).json().link.site.enabled).toBe(false);
  });

  it("are changed only by people with full access to the page", async () => {
    const { home } = await publishedDocs();
    expect((await anon.put(`/api/pages/${home}/public-link/site`, { enabled: true })).statusCode).toBe(401);
  });
});

describe("the page that a public link opens", () => {
  /** A published page with a subpage, one in the trash, and two databases with a row each: one the page shows, one it doesn't. */
  async function published(includeSubpages: boolean) {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Published");
    const subpage = await boris.createPage(ws, "SECRET-SUBPAGE", root);
    const trashed = await boris.createPage(ws, "SECRET-TRASHED", root);
    expect((await boris.delete(`/api/pages/${trashed}`)).statusCode).toBe(200);
    const database = async (title: string) => {
      const { id } = (await boris.post("/api/databases", { workspaceId: ws, parentId: root, title })).json().database as { id: string };
      return [id, (await boris.post(`/api/databases/${id}/rows`, { title: `${title}-ROW`, values: {} })).json().row.id as string] as const;
    };
    const [shown, shownRow] = await database("SECRET-SHOWN");
    const [hidden, hiddenRow] = await database("SECRET-HIDDEN");
    const content = { type: "doc", content: [{ type: "databaseBlock", attrs: { pageId: shown } }] };
    expect((await boris.put(`/api/pages/${root}/content`, { content })).statusCode).toBe(200);
    const outside = await boris.createPage(ws, "SECRET-OUTSIDE");
    const { token } = (await boris.put(`/api/pages/${root}/public-link`, { includeSubpages })).json().link as { token: string };
    return { root, token, ids: { subpage, trashed, shown, shownRow, hidden, hiddenRow, outside } };
  }
  const open = async (token: string, id: string) => (await anon.get(`/p/${token}/${id}`)).body;
  /** What it says of each: the title it names beside the link's own, or null when the answer holds none of them. */
  async function named({ token, ids }: Awaited<ReturnType<typeof published>>) {
    const unknown = await open(token, "00000000-0000-4000-8000-000000000000");
    expect(unknown).toContain("<title>Published</title>");
    const said: Record<string, string | null> = {};
    for (const [name, id] of Object.entries(ids)) {
      const html = await open(token, id);
      const title = /<title>(.*) · Published<\/title>/.exec(html)?.[1] ?? null;
      if (title) expect(html).toContain(`<meta property="og:title" content="${title} · Published" />`);
      // Nothing tells that there is such a page.
      else expect(html, name).toBe(unknown);
      // The same pages as the public route gives.
      expect((await anon.get(`/api/public/${token}/pages/${id}`)).statusCode, name).toBe(title ? 200 : 404);
      said[name] = title;
    }
    return said;
  }

  it("names no page that a link on one page alone doesn't give: no subpage, none in the trash, no row of a database it doesn't show", async () => {
    expect(await named(await published(false))).toEqual({
      subpage: null,
      trashed: null,
      shown: "SECRET-SHOWN",
      shownRow: "SECRET-SHOWN-ROW",
      hidden: null,
      hiddenRow: null,
      outside: null,
    });
  });

  it("names the pages below a link with subpages, but for those in the trash", async () => {
    expect(await named(await published(true))).toEqual({
      subpage: "SECRET-SUBPAGE",
      trashed: null,
      shown: "SECRET-SHOWN",
      shownRow: "SECRET-SHOWN-ROW",
      hidden: "SECRET-HIDDEN",
      hiddenRow: "SECRET-HIDDEN-ROW",
      outside: null,
    });
  });

  it("names only its own page behind a password or past its end", async () => {
    const { root, token, ids } = await published(true);
    expect((await boris.put(`/api/pages/${root}/public-link`, { password: "sésame-1234" })).statusCode).toBe(200);
    for (const id of Object.values(ids)) expect(await open(token, id)).not.toContain("SECRET");
    expect(await open(token, ids.subpage)).toContain("<title>Published</title>");
    app.db.update(publicLinks).set({ passwordHash: null, expiresAt: new Date(Date.now() - 1000) }).where(eq(publicLinks.pageId, root)).run();
    for (const id of Object.values(ids)) expect(await open(token, id)).not.toContain("SECRET");
  });
});

describe("the domain typed for a site", () => {
  it("keeps only the host name", () => {
    expect(normalizeSiteDomain(" HTTPS://Docs.Example.org./a?b#c ")).toBe("docs.example.org");
    expect(normalizeSiteDomain("docs.example.org/guide\nmore")).toBe("docs.example.org");
    expect(normalizeSiteDomain("  ")).toBeNull();
  });

  it("is read at once, however long", () => {
    const t0 = performance.now();
    expect(normalizeSiteDomain("#".repeat(100_000) + "\nx")).toBeNull();
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import yazl from "yazl";
import type { SelectOption } from "@whispmind/shared";
import { and, eq, isNull } from "drizzle-orm";
import { parse } from "node-html-parser";
import { attachments, databaseProperties, pages } from "../src/db/schema.js";
import type { ProseMirrorNode } from "../src/collab.js";
import { buildTree, cleanName, safeEntryPath } from "../src/import-files.js";
import { htmlTree, parseHtml } from "../src/html-in.js";
import { docxToHtml } from "../src/docx-in.js";
import { IMPORT_MAX_ROWS, parseCsv, planImport } from "../src/import.js";
import { checkContent, firstNodes, parseMarkdown, splitFrontMatter } from "../src/markdown-in.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws = "";

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
});

// A 1×1 PNG.
const PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
  "hex",
);

/** An archive of these files; those that `stored` names stand in it as they are, uncompressed. */
function zip(entries: Record<string, string | Buffer>, stored: string[] = []): Promise<Buffer> {
  const z = new yazl.ZipFile();
  for (const [name, data] of Object.entries(entries)) z.addBuffer(Buffer.isBuffer(data) ? data : Buffer.from(data), name, { compress: !stored.includes(name) });
  z.end();
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    z.outputStream.on("data", (c: Buffer) => chunks.push(c));
    z.outputStream.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

function form(fields: Record<string, string>, files: { name: string; data: Buffer | string }[]) {
  const boundary = "----whispmind-import";
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const f of files) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${f.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
    );
    parts.push(Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data));
    parts.push(Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

async function runImport(files: { name: string; data: Buffer | string }[], fields: Record<string, string> = {}, who = boris, expected = "done") {
  const { body, headers } = form({ workspaceId: ws, ...fields }, files);
  const res = await who.request("POST", "/api/import/files", body, headers);
  expect(res.statusCode, res.body).toBe(200);
  for (let i = 0; i < 300; i++) {
    const { job } = (await who.get(`/api/import/files?workspaceId=${ws}`)).json();
    if (job.status !== "running") {
      if (expected === "done") expect(job.error).toBeNull();
      expect(job.status).toBe(expected);
      return job;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("import never finished");
}

const live = () =>
  app.db
    .select()
    .from(pages)
    .where(and(eq(pages.workspaceId, ws), isNull(pages.deletedAt)))
    .all();
const byTitle = (title: string) => live().find((p) => p.title === title)!;
const contentOf = (id: string) => app.db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, id)).get()!.json as ProseMirrorNode;
const find = (n: ProseMirrorNode, type: string): ProseMirrorNode[] => [...(n.type === type ? [n] : []), ...(n.content ?? []).flatMap((c) => find(c, type))];

describe("import from files", () => {
  it("imports a folder of notes: subpages, wiki links, images and callouts", async () => {
    const vault = await zip({
      "Vault/Home.md":
        "---\ntags: [projet, perso]\n---\n# Home\n\nSee [[Plan]] and [[Plan|the plan]].\n\n![[photo.png]]\n\n> [!warning] Attention\n> Bientôt.\n\nUn ==surligné== et %%caché%% texte.",
      "Vault/Projects/Plan.md": "Back to [home](../Home.md).\n\n- [ ] faire\n- [x] fait",
      "Vault/Projects/Projects.md": "Note du dossier",
      "Vault/attachments/photo.png": PNG,
      "Vault/attachments/unused.pdf": "%PDF-1.4",
      "Vault/.obsidian/app.json": "{}",
    });
    const job = await runImport([{ name: "Vault.zip", data: vault }]);
    expect(job.report).toMatchObject({ pages: 5, files: 2 });

    const root = byTitle("Vault");
    const home = byTitle("Home");
    const projects = byTitle("Projects");
    const plan = byTitle("Plan");
    expect(root.parentId).toBeNull();
    expect(home.parentId).toBe(root.id);
    expect(plan.parentId).toBe(projects.id);
    // The settings folder of the notes app is left out.
    expect(live().some((p) => p.title === ".obsidian" || p.title === "app")).toBe(false);

    const doc = contentOf(home.id);
    // The first heading is the title; the tags come first.
    expect(doc.content![0]).toMatchObject({ type: "paragraph", content: [{ text: "#projet #perso" }] });
    expect(find(doc, "pageLink").map((n) => n.attrs!.pageId)).toEqual([plan.id, plan.id]);
    const image = find(doc, "image")[0]!;
    expect(image.attrs!.src).toMatch(/^\/api\/attachments\//);
    const file = app.db
      .select()
      .from(attachments)
      .where(eq(attachments.id, String(image.attrs!.src).split("/").pop()!))
      .get()!;
    expect(file).toMatchObject({ pageId: home.id, filename: "photo.png", mimeType: "image/png" });
    expect(find(doc, "callout")[0]).toMatchObject({ attrs: { emoji: "⚠️" } });
    // ==text== is a highlight (text colours), %%comments%% are dropped.
    const last = doc.content!.at(-1)!;
    expect(last.content!.map((n) => n.text).join("")).toBe("Un surligné et  texte.");
    expect(last.content!.find((n) => n.text === "surligné")!.marks).toEqual([{ type: "highlight", attrs: { color: "yellow" } }]);

    expect(find(contentOf(plan.id), "pageLink")[0]!.attrs!.pageId).toBe(home.id);
    expect(find(contentOf(plan.id), "taskItem").map((n) => n.attrs!.checked)).toEqual([false, true]);
    // The folder note is the folder's page.
    expect(JSON.stringify(contentOf(projects.id))).toContain("Note du dossier");
    // A file no page shows goes at the end of its folder's page.
    expect(find(contentOf(byTitle("attachments").id), "fileAttachment")[0]!.attrs!.name).toBe("unused.pdf");
  });

  it("shows a video in a player, and an SVG as a file: the server only ever sends it as a download", async () => {
    const files = { "Hotel/tour.mp4": "video", "Hotel/logo.svg": "<svg/>" };
    await runImport([
      { name: "Hotel.zip", data: await zip({ ...files, "Hotel/Rooms.md": "![The tour](tour.mp4)\n\n![Logo](logo.svg)\n\n![Lobby](lobby.png)", "Hotel/lobby.png": PNG, "Hotel/Pool.html": '<p>Pool</p><video src="tour.mp4"></video><img src="logo.svg" alt="Logo">', "Hotel/more/unused.svg": "<svg/>" }) },
    ]);
    const kinds = (title: string) => contentOf(byTitle(title).id).content!.map((n) => n.type).filter((type) => type !== "paragraph" && type !== "pageLink");
    expect(kinds("Rooms")).toEqual(["video", "fileAttachment", "image"]);
    expect(kinds("Pool")).toEqual(["video", "fileAttachment"]);
    expect(kinds("more")).toEqual(["fileAttachment"]);
    const [video, logo, lobby] = contentOf(byTitle("Rooms").id).content!;
    expect(video!.attrs).toEqual({ src: expect.stringMatching(/^\/api\/attachments\//) });
    expect(logo!.attrs).toEqual({ url: expect.stringMatching(/^\/api\/attachments\//), name: "logo.svg", size: 6, mimeType: "image/svg+xml" });
    expect(lobby!.attrs).toMatchObject({ alt: "Lobby" });
  });

  it("leaves out only the block that no page can hold, and says so", async () => {
    // Nested deeper than content may be.
    const deep = `${"<blockquote>".repeat(60)}deep${"</blockquote>".repeat(60)}`;
    const job = await runImport([{ name: "Deep.html", data: `<title>Deep</title><p>Before</p>${deep}<p>After</p>` }]);
    expect(contentOf(byTitle("Deep").id).content!.map((n) => n.content?.[0]?.text)).toEqual(["Before", "After"]);
    expect(job.report.notes).not.toEqual({});
  });

  it("turns a CSV beside a folder into a database whose rows get their pages", async () => {
    const id = "0123456789abcdef0123456789abcdef";
    const exp = await zip({
      [`Projets ${id}.md`]: `# Projets\n\n[Tâches](Projets%20${id}/T%C3%A2ches%20${id}.csv)`,
      [`Projets ${id}/Tâches ${id}.csv`]: "Nom,Statut,Points,Fait\nÉcrire,En cours,3,Oui\nRelire,À faire,5,Non\n",
      [`Projets ${id}/Tâches ${id}_all.csv`]: "Nom,Statut,Points,Fait,Bitti,منجز\nÉcrire,En cours,3,Oui,Evet,نعم\nRelire,À faire,5,Non,HAYIR,لا\nPublier,À faire,1,Non,Hayır,لا\n",
      [`Projets ${id}/Tâches ${id}/Écrire ${id.replace(/0/g, "1")}.md`]: "# Écrire\n\nStatut: En cours\n\nLe brouillon est prêt.",
    });
    const job = await runImport([{ name: "Export-123.zip", data: exp }]);
    expect(job.report).toMatchObject({ pages: 1, databases: 1, rows: 3 });
    const projets = byTitle("Projets");
    // The archive holds one page: no page named after the archive.
    expect(projets.parentId).toBeNull();
    const db = byTitle("Tâches");
    expect(db).toMatchObject({ kind: "database", parentId: projets.id });
    const columns = app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, db.id)).all();
    expect(columns.map((c) => [c.name, c.type])).toEqual([
      ["Nom", "title"],
      ["Statut", "text"],
      ["Points", "number"],
      ["Fait", "checkbox"],
      ["Bitti", "checkbox"],
      ["منجز", "checkbox"],
    ]);
    const rows = live().filter((p) => p.parentId === db.id);
    expect(rows.map((r) => r.title).sort()).toEqual(["Publier", "Relire", "Écrire"]);
    const write = rows.find((r) => r.title === "Écrire")!;
    // The yes and the no of each language.
    const ticked = (title: string) => columns.filter((c) => c.type === "checkbox").map((c) => (rows.find((r) => r.title === title)!.props as Record<string, unknown>)[c.id]);
    expect([ticked("Écrire"), ticked("Publier")]).toEqual([[true, true, true], [false, false, false]]);
    expect(write.kind).toBe("row");
    expect(JSON.stringify(contentOf(write.id))).toContain("Le brouillon est prêt.");
    expect(find(contentOf(projets.id), "pageLink")[0]!.attrs!.pageId).toBe(db.id);
  });

  it("takes the quote off that keeps a text of an exported table from being a formula", async () => {
    await runImport([{ name: "Answers.csv", data: "'=Name,'@Who\n'=1+1,'-2+A1\n" }]);
    const db = byTitle("Answers");
    const columns = app.db.select().from(databaseProperties).where(eq(databaseProperties.databaseId, db.id)).all();
    expect(columns.map((c) => c.name)).toEqual(["=Name", "@Who"]);
    expect((byTitle("=1+1").props as Record<string, unknown>)[columns[1]!.id]).toBe("-2+A1");
  });

  it("imports HTML pages and loose Markdown files at the place chosen", async () => {
    const parent = await boris.createPage(ws, "Archives");
    const html = `<html><head><title>x</title></head><body><article><header><div class="page-header-icon"><span class="icon">🎯</span></div><h1 class="page-title">Objectifs</h1></header>
      <div class="page-body"><p>Du <strong>gras</strong> et <a href="https://example.com">un lien</a>.</p>
      <figure class="callout"><div><span class="icon">💡</span></div><div>Une idée</div></figure>
      <ul class="to-do-list"><li><div class="checkbox checkbox-on"></div> <span>Fait</span></li><li><div class="checkbox checkbox-off"></div> <span>À faire</span></li></ul>
      <pre><code class="language-js">const a = 1 &lt; 2;</code></pre><script>alert(1)</script>
      <p><a href="javascript:alert(1)">piège</a><img src="data:image/png;base64,${PNG.toString("base64")}"></p></div></article></body></html>`;
    const job = await runImport(
      [
        { name: "objectifs.html", data: html },
        { name: "note.md", data: "# Note\n\nVoir [objectifs](objectifs.html)." },
      ],
      { parentId: parent },
    );
    expect(job.report.pages).toBe(2);
    const page = byTitle("Objectifs");
    expect(page).toMatchObject({ parentId: parent, icon: "🎯" });
    const doc = contentOf(page.id);
    expect(find(doc, "callout")[0]).toMatchObject({ attrs: { emoji: "💡" } });
    expect(find(doc, "taskItem").map((n) => n.attrs!.checked)).toEqual([true, false]);
    expect(find(doc, "codeBlock")[0]).toMatchObject({ attrs: { language: "js" }, content: [{ text: "const a = 1 < 2;" }] });
    expect(JSON.stringify(doc)).not.toContain("alert");
    expect(String(find(doc, "image")[0]!.attrs!.src)).toMatch(/^\/api\/attachments\//);
    expect(find(contentOf(byTitle("Note").id), "pageLink")[0]!.attrs!.pageId).toBe(page.id);
  });

  it("imports a Word document with its headings, lists and images", async () => {
    const docx = await zip({
      "[Content_Types].xml":
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
      "_rels/.rels":
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      "word/_rels/document.xml.rels":
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/a.png"/><Relationship Id="rSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      "word/styles.xml":
        '<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>',
      "word/media/a.png": PNG,
      "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>
        <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Compte rendu</w:t></w:r></w:p>
        <w:p><w:r><w:t xml:space="preserve">Texte </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>important</w:t></w:r></w:p>
        <w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="a"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="rImg"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
      </w:body></w:document>`,
    });
    await runImport([{ name: "Réunion.docx", data: docx }]);
    const page = byTitle("Réunion");
    const doc = contentOf(page.id);
    expect(find(doc, "heading")[0]).toMatchObject({ content: [{ text: "Compte rendu" }] });
    expect(find(doc, "paragraph")[0]!.content).toEqual([
      { type: "text", text: "Texte " },
      { type: "text", text: "important", marks: [{ type: "bold" }] },
    ]);
    expect(String(find(doc, "image")[0]!.attrs!.src)).toMatch(/^\/api\/attachments\//);
  });

  it("leaves out paths going outside the archive, and undoes the import", async () => {
    await runImport([{ name: "a.md", data: "A" }]);
    // yazl refuses unsafe names: the entry is renamed in the archive's bytes (names aren't covered by checksums).
    const raw = await zip({ "x/ok.md": "ok", zzzzzzzzzzzzz: "non" });
    const z2 = Buffer.from(raw.toString("latin1").replaceAll("zzzzzzzzzzzzz", "../../evil.md"), "latin1");
    const job2 = await runImport([{ name: "lot2.zip", data: z2 }]);
    expect(job2.report.notes.unsafePath).toBe(1);
    expect(live().some((p) => p.title === "evil")).toBe(false);

    const before = live().length;
    const res = await boris.post(`/api/import/files/${job2.id}/undo`);
    expect(res.statusCode).toBe(200);
    expect(res.json().job.undone).toBe(true);
    expect(live().length).toBeLessThan(before);
    expect(live().some((p) => p.title === "x")).toBe(false);
    expect(live().some((p) => p.title === "a")).toBe(true);
  });

  it("takes an export in parts that are larger than an attached file may be, and leaves out only the files that are", async () => {
    await app.close();
    app = await makeApp(undefined, { MAX_UPLOAD_MB: "1" });
    boris = await setupAdmin(app);
    ws = await boris.personalWorkspace();
    const photo = () => Buffer.concat([PNG, randomBytes(700_000)]);
    const part = await zip({ "Trip.md": "![One](one.png)\n\n![Two](two.png)\n\n![Film](film.mp4)", "one.png": photo(), "two.png": photo(), "film.mp4": randomBytes(1_200_000) });
    expect(part.length).toBeGreaterThan(1024 * 1024);
    const job = await runImport([{ name: "Export.zip", data: await zip({ "Export-Part-1.zip": part, "Export-Part-2.zip": await zip({ "Plan.md": "[Trip](Trip.md)" }) }) }]);
    expect(job.report).toMatchObject({ pages: expect.any(Number), files: 2, links: 1, notes: { fileTooLarge: 1 } });
    expect(job.report.details.fileTooLarge).toEqual([expect.objectContaining({ where: "film.mp4" })]);
    expect(find(contentOf(byTitle("Trip").id), "image")).toHaveLength(2);
    expect(byTitle("Plan")).toBeTruthy();
    // Nothing stays behind of what was unpacked.
    expect(fs.readdirSync(path.join(app.config.dataDir, "tmp")).filter((name) => name.startsWith("import-"))).toEqual([]);
  });

  it("stops at an archive that grows beyond what may be sent, and says so", async () => {
    await boris.put("/api/admin/settings", { importMaxMb: 1 });
    const job = await runImport([{ name: "grows.zip", data: await zip({ "a.md": "A", "zeros.bin": Buffer.alloc(5 * 1024 * 1024) }) }], {}, boris, "failed");
    expect(job.error).toBe("Une fois décompressés, les fichiers dépassent 4 Mo.");
    // The same within the last piece of a file that stands in the archive as it is.
    const stored = await zip({ "zeros.bin": Buffer.alloc(4 * 1024 * 1024 - 290_000), "last.bin": Buffer.alloc(300_000) }, ["last.bin"]);
    expect((await runImport([{ name: "stored.zip", data: stored }], {}, boris, "failed")).error).toBe(job.error);
    expect((await runImport([{ name: "fits.zip", data: await zip({ "a.md": "A", "last.bin": Buffer.alloc(300_000) }, ["last.bin"]) }])).report.files).toBe(1);
    // Another import can start.
    await runImport([{ name: "b.md", data: "B" }]);
  });

  it("unpacks any number of parts, and takes an archive that belongs to a page for a file", async () => {
    const page = (n: number) => zip({ [`Page ${n}.md`]: `# Page ${n}` });
    const parts = await Promise.all(Array.from({ length: 24 }, async (_, i) => [`Export-Part-${i + 1}.zip`, await page(i + 1)] as const));
    const many = await runImport([{ name: "Export.zip", data: await zip(Object.fromEntries(parts)) }]);
    expect(many.report).toMatchObject({ files: 0, notes: {} });
    expect(live().filter((p) => /^Page \d+$/.test(p.title))).toHaveLength(24);

    await app.close();
    app = await makeApp(undefined, { MAX_UPLOAD_MB: "1" });
    boris = await setupAdmin(app);
    ws = await boris.personalWorkspace();
    const large = await zip({ "inside.bin": randomBytes(1_200_000) });
    const job = await runImport([{ name: "Export.zip", data: await zip({ "Trip.md": "[Backup](Trip/backup.zip)", "Trip/backup.zip": large, "Trip/Photos-Part-1.zip": await zip({ "In a part.md": "Text", "big.bin": randomBytes(1_200_000) }) }) }]);
    expect(job.report.details.fileTooLarge.map((d: { where: string }) => d.where).sort()).toEqual(["Trip/backup.zip", "Trip/big.bin"]);
    expect(byTitle("In a part")).toBeTruthy();
    expect(live().some((p) => p.title === "inside")).toBe(false);
  });

  it("deletes at the start what an import left behind that the server's end cut short", async () => {
    let left = "";
    let other = "";
    await app.close();
    app = await makeApp((dataDir) => {
      left = path.join(dataDir, "tmp", "import-0b8f3a52-1111-4222-8333-444455556666");
      other = path.join(dataDir, "tmp", "something-else");
      for (const dir of [left, other]) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(left, "u0"), "x");
    });
    expect(fs.existsSync(left)).toBe(false);
    expect(fs.existsSync(other)).toBe(true);
  });

  it("takes as much as administrators allow, from the next import on", async () => {
    const maxMb = async () => (await boris.get(`/api/import/files?workspaceId=${ws}`)).json().maxMb;
    const send = (size: number) => {
      const { body, headers } = form({ workspaceId: ws }, [{ name: "a.txt", data: Buffer.alloc(size, "a") }]);
      return boris.request("POST", "/api/import/files", body, headers);
    };
    expect(await maxMb()).toBe(500);
    expect((await boris.get("/api/admin/settings")).json()).toMatchObject({ settings: { importMaxMb: null }, defaults: { importMaxMb: 500 } });
    expect((await boris.put("/api/admin/settings", { importMaxMb: 1 })).statusCode).toBe(200);
    expect(await maxMb()).toBe(1);
    const refused = await send(1024 * 1024 + 1);
    expect(refused.statusCode).toBe(413);
    expect(refused.json()).toMatchObject({ error: "too_large", message: "Les fichiers envoyés dépassent 1 Mo." });
    for (const importMaxMb of [0, -1, 1.5, 50_001, "2"]) expect((await boris.put("/api/admin/settings", { importMaxMb })).statusCode, String(importMaxMb)).toBe(400);
    expect((await boris.put("/api/admin/settings", { importMaxMb: 2 })).statusCode).toBe(200);
    expect((await send(1024 * 1024 + 1)).statusCode).toBe(200);
    // Another setting saved leaves it alone; emptied, the server's own holds again.
    await boris.put("/api/admin/settings", { weather: true });
    expect(await maxMb()).toBe(2);
    await boris.put("/api/admin/settings", { importMaxMb: null });
    expect(await maxMb()).toBe(500);
  });

  it("doesn't hold up the server on a link made of the signs its address is cut at", async () => {
    const at = performance.now();
    await runImport([{ name: "Slow.md", data: `[a](<${"#".repeat(300_000)}\u2028b>) and [b](<Plan.md#x\u2028y>)` }]);
    expect(performance.now() - at).toBeLessThan(5_000);
    expect(JSON.stringify(contentOf(byTitle("Slow").id))).toContain("and b");
  });

  it("doesn't hold up the server on a name with a great many spaces, nor on an element in Word whose name has no end", async () => {
    const at = performance.now();
    expect(cleanName(`Pool${" ".repeat(300_000)}x`, false)).toBe("Pool x");
    expect(cleanName("Pool  0123456789abcdef0123456789abcdef.md", true)).toBe("Pool");
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-docx-"));
    const disk = path.join(folder, "a.docx");
    fs.writeFileSync(
      disk,
      await zip({
        "_rels/.rels":
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><${"a".repeat(300_000)}`,
      }),
    );
    await docxToHtml(disk, { maxImageBytes: 1_000, image: () => null, onCut: () => {}, onLargeImage: () => {} }).catch(() => undefined);
    fs.rmSync(folder, { recursive: true });
    expect(performance.now() - at).toBeLessThan(5_000);
  });

  it("is refused to people who can't add pages to the space", async () => {
    const shared = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
    const lea = await inviteUser(app, boris, { name: "Léa", email: "lea@example.com", password: "motdepasse-lea" });
    const leaId = await lea.id();
    await boris.post(`/api/workspaces/${shared}/members`, { userId: leaId, role: "viewer" });
    const { body, headers } = form({ workspaceId: shared }, [{ name: "a.md", data: "x" }]);
    const res = await lea.request("POST", "/api/import/files", body, headers);
    expect(res.statusCode).toBe(404);
  });
});

describe("files that would make more than a small server can hold", () => {
  const nodes = (n: ProseMirrorNode): number => 1 + (n.content ?? []).reduce((sum, c) => sum + nodes(c), 0);

  it("come in as far as they fit, with the other files of the import", async () => {
    const small = { name: "small.md", data: "The small one stays" };
    const job = await runImport([
      { name: "list.md", data: "- a\n".repeat(200_000) },
      { name: "lines.txt", data: "a\n\n".repeat(200_000) },
      { name: "page.html", data: `<p>${"a<br>".repeat(200_000)}</p>` },
      { name: "table.csv", data: "Name\n" + "a\n".repeat(200_000) },
      small,
    ]);
    expect(job.report).toMatchObject({ pages: 4, databases: 1, rows: IMPORT_MAX_ROWS, notes: { truncated: 3, tooManyRows: 1 } });
    expect(job.report.details.truncated.map((d: { where: string }) => d.where).sort()).toEqual(["lines.txt", "list.md", "page.html"]);
    expect(job.report.details.tooManyRows).toEqual([{ where: "table.csv", info: "200000" }]);
    for (const title of ["list", "lines", "page"]) {
      const made = nodes(contentOf(byTitle(title).id));
      expect(made, title).toBeGreaterThan(99_000);
      expect(made, title).toBeLessThanOrEqual(100_000);
    }
    expect(find(contentOf(byTitle("list").id), "bulletList")).toHaveLength(1);
    expect(contentOf(byTitle("small").id).content).toEqual([{ type: "paragraph", content: [{ type: "text", text: "The small one stays" }] }]);
  }, 60_000);

  it("say nothing when they fit", async () => {
    const text = "An ordinary sentence of a long text, as people write them. ".repeat(3).trim();
    const job = await runImport([
      { name: "long.md", data: `${text}\n\n`.repeat(20_000) },
      { name: "long.html", data: `<p>${text}</p>`.repeat(20_000) },
    ]);
    expect(job.report.notes).toEqual({});
    const made = live().filter((p) => p.title === "long");
    expect(made.map((p) => contentOf(p.id).content!.length)).toEqual([20_000, 20_000]);
  }, 60_000);

  it("stop at the same place in Markdown, whatever they are made of, and stay content that the editor takes", () => {
    const parts = {
      list: "- a\n",
      nested: "- a\n  - b\n    - c\n",
      tasks: "- [ ] a\n",
      quotes: "> a\n\n",
      callouts: "> [!note] a\n> b\n\n",
      toggles: "<details>\n<summary>a</summary>\n\nb\n\n</details>\n",
      marks: "**a** ",
      breaks: "a  \n",
      images: "![a](https://example.org/a.png)\n",
    };
    const texts = [...Object.entries(parts).map(([name, part]) => [name, part.repeat(3_000)]), ["table", `|a|b|\n|---|---|\n${"|a|b|\n".repeat(3_000)}`], ["wide table", `${"|a".repeat(3_000)}|\n|---|\n|b|`]];
    for (const [name, text] of texts as [string, string][])
      for (const max of [1, 2, 3, 4, 5, 6, 7, 500]) {
        let cut = 0;
        const doc = parseMarkdown(text, { onCut: () => cut++ }, max);
        expect(cut, `${name} ${max}`).toBe(1);
        expect(nodes(doc), `${name} ${max}`).toBeLessThan(max + 10);
        expect(nodes(firstNodes(doc, max)), `${name} ${max}`).toBeLessThanOrEqual(max);
        expect(() => checkContent(firstNodes(doc, max), "someone", max)).not.toThrow();
      }
    const whole = parseMarkdown("- a\n- b", { onCut: () => expect.unreachable() }, 7);
    expect(firstNodes(whole, 8)).toBe(whole);
  });

  it("are cut without leaving a block that needs others empty", () => {
    const text = (value: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text: value }] });
    const doc: ProseMirrorNode = { type: "doc", content: [text("a"), { type: "details", content: [{ type: "detailsSummary" }, { type: "detailsContent", content: [text("b")] }] }] };
    expect(firstNodes(doc, 8)).toBe(doc);
    expect(firstNodes(doc, 7).content![1]!.content![1]).toEqual({ type: "detailsContent", content: [{ type: "paragraph", content: [] }] });
    for (const max of [3, 4, 5, 6]) expect(firstNodes(doc, max).content, String(max)).toEqual([text("a")]);
    expect(firstNodes(doc, 0)).toEqual({ type: "doc", content: [] });
  });

  it("are read up to a number of tags in HTML, and what is open there stays what it is", () => {
    const read = (html: string, maxTags: number) => {
      let cut = false;
      const { doc } = parseHtml(html, { maxTags, onCut: () => (cut = true) });
      return { cut, types: doc.content!.map((n) => n.type), items: find(doc, "listItem").length, rows: find(doc, "tableRow").length, text: JSON.stringify(doc) };
    };
    const list = `<html><body><p>before</p><ul>\n${"<li>a</li>\n".repeat(1_000)}</ul></body></html>`;
    expect(read(list, 100_000)).toMatchObject({ cut: false, items: 1_000 });
    expect(read(list, 1_000)).toMatchObject({ cut: true, types: ["paragraph", "bulletList"] });
    expect(read(list, 1_000).items).toBeGreaterThan(190);
    const table = `<table><tbody>${"<tr><td>a</td><td>b</td></tr>".repeat(1_000)}</tbody></table>`;
    expect(read(table, 1_500)).toMatchObject({ cut: true, types: ["table"] });
    expect(read(table, 1_500).rows).toBeGreaterThan(95);
    // One that was never closed doesn't take in, and lose, what isn't its own.
    const broken = read(`<html><body><ul><li>a</li><p>kept</p>${"<p>b</p>".repeat(1_000)}`, 1_000);
    expect(broken.cut).toBe(true);
    expect(broken.text).toContain("kept");
    // Pieces of text and line breaks have a limit of their own.
    let cut = 0;
    const texts = (html: string, maxTexts: number) => nodes(parseHtml(html, { maxTexts, onCut: () => cut++ }).doc);
    expect(texts("<p><b>a</b> <i>b</i><br></p>".repeat(10), 30)).toBe(1 + 10 * 5);
    expect(cut).toBe(0);
    expect(texts("<p><b>a</b> <i>b</i><br></p>".repeat(10), 15)).toBe(1 + 5 * 5);
    expect(cut).toBe(1);
    // Tags that only close something count less, but they count.
    expect(read("a</x>".repeat(5_000), 1_000).cut).toBe(true);
  });

  it("are taken for the beginning of a page where a file is cut by its size, wherever that is", async () => {
    const list = `<p>before</p><ul>\n${"<li>a</li>\n".repeat(3)}<!-- a note -->\n<li><p>b <b>c</b></p></li>\n</ul>`;
    const table = `<p>before</p><table>\n<tbody>\n${"<tr>\n<td>a</td>\n<td><p>b</p></td>\n</tr>\n".repeat(3)}</tbody></table>`;
    for (const [html, first, type] of [[list, "</li>", "bulletList"], [table, "</td>", "table"]] as const)
      for (let end = html.indexOf(first) + first.length; end < html.length; end++) {
        const doc = parseHtml(html.slice(0, end), { cut: true }).doc;
        expect(doc.content!.map((n) => n.type), html.slice(0, end)).toEqual(["paragraph", type]);
      }
    const job = await runImport([{ name: "long.html", data: `<p>before</p><ul>${`<li>${"word ".repeat(200)}</li>`.repeat(6_000)}</ul>` }]);
    expect(job.report.details).toEqual({ truncated: [{ where: "long.html" }] });
    const doc = contentOf(byTitle("long").id);
    expect(doc.content!.map((n) => n.type)).toEqual(["paragraph", "bulletList"]);
    expect(doc.content![1]!.content!.length).toBeGreaterThan(5_000);
  }, 60_000);

  it("lose a comment that has no end where they are cut, with what is written in it", () => {
    const items = (html: string, cut = true) => find(parseHtml(html, { cut }).doc, "listItem").map((n) => n.content![0]!.content![0]!.text);
    const list = "<ul><li>a</li><!-- one --><li>b</li>";
    for (const rest of ["<!-- old <li>x</li> tail", "<!-- <li>x</li><!-- <li>y</li>", "<!-- <li>x</li> --", "<!--<li>x</li>", "<!---<li>x</li>"]) expect(items(list + rest), rest).toEqual(["a", "b"]);
    // A comment that ends isn't one of them, nor are the signs of one in a script.
    for (const rest of ["<!-->", "<!--->", "<!-- x --!>", "<!-- <!-- x -->", "<script>let s = '<!--'</script>", "<STYLE>/* <!-- */</STYLE>"]) expect(items(`${list}${rest}<li>c</li>`), rest).toEqual(["a", "b", "c"]);
    expect(items(`${list}<li>c</li><script>let s = '<!-- `)).toEqual(["a", "b", "c"]);
    // Nor are those in the value of an attribute, or in a title.
    for (const rest of ['<li title="<!-- x">c</li>', "<li data-old='<b>x</b> <!-- y' >c</li>", '<li title = "<!--">c</li>', "<li title=it's>c</li>"]) expect(items(list + rest), rest).toEqual(["a", "b", "c"]);
    expect(items("<title>The sign <!-- in HTML</title><ul><li>a</li>")).toEqual(["a"]);
    expect(items(`${list}<li title=it's>c</li><!-- <li>x</li>`)).toEqual(["a", "b", "c"]);
    // In a whole file, it is read as before.
    expect(items(`${list}<!-- old <li>x</li></ul>`, false)).toEqual(["a", "b", "x"]);
  });

  it("are read up to a number of elements in Word documents, however small the file is", async () => {
    const docx = await zip({
      "_rels/.rels":
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
      "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
      "word/document.xml": `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${'<w:p w:rsidR="00A7"><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:rPr><w:sz w:val="22"/><w:b/></w:rPr><w:t xml:space="preserve"> w:rsidR="1" a</w:t></w:r></w:p>'.repeat(1_000)}</w:body></w:document>`,
    });
    const disk = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-docx-")), "a.docx");
    fs.writeFileSync(disk, docx);
    const read = async (maxElements?: number) => {
      let cut = false;
      const { html, warnings } = await docxToHtml(disk, { maxElements, maxImageBytes: 1_000, image: () => null, onCut: () => (cut = true), onLargeImage: () => {} });
      expect(warnings).toEqual([]);
      return { cut, paragraphs: html.match(/<p><strong> w:rsidR=("|&quot;)1\1 a<\/strong><\/p>/g)?.length };
    };
    expect(await read()).toMatchObject({ cut: false, paragraphs: 1_000 });
    const part = await read(650);
    expect(part.cut).toBe(true);
    expect(part.paragraphs).toBeGreaterThan(90);
    expect(part.paragraphs).toBeLessThan(110);
    fs.rmSync(path.dirname(disk), { recursive: true });
  });

  it("are read as before in CSV, and their rows only counted after the last one that is imported", () => {
    expect(parseCsv('a,b\r\n"x, ""y""",2\n\n , \n"two\nlines"z,\n,"')).toEqual([["a", "b"], ['x, "y"', "2"], ["two\nlinesz", ""]]);
    expect(parseCsv('a;b\n1;"";\r2;c"d"')).toEqual([["a", "b"], ["1", "", ""], ["2", 'c"d"']]);
    expect(parseCsv("a\tb\n1\t")).toEqual([["a", "b"], ["1", ""]]);
    expect(parseCsv("")).toEqual([]);
    const rows = parseCsv("a\n" + "x\n\n".repeat(IMPORT_MAX_ROWS + 10));
    expect(rows).toHaveLength(1 + IMPORT_MAX_ROWS + 10);
    expect(rows[IMPORT_MAX_ROWS]).toEqual(["x"]);
    expect(rows[IMPORT_MAX_ROWS + 1]).toEqual([]);
  });

  it("bring in the whole rows of the first 5 MB of a CSV, and the report says so", async () => {
    const table = (rows: number, letters: number) => "Name,Text\n" + `row,${"x".repeat(letters)}\n`.repeat(rows);
    const job = await runImport([
      { name: "large.csv", data: table(1_100, 5_000) },
      { name: "many.csv", data: table(6_000, 1_000) },
    ]);
    const cut = [{ where: "large.csv" }, { where: "many.csv" }];
    // The rows after the first 5 MB aren't counted.
    expect(job.report.details).toEqual({ tableTruncated: cut, tooManyRows: [{ where: "many.csv", info: `≥ ${Math.floor((5 * 1024 * 1024 - 10) / 1_005)}` }] });
    const large = byTitle("large").id;
    const rows = live().filter((p) => p.parentId === large);
    expect(rows).toHaveLength(Math.floor((5 * 1024 * 1024 - 10) / 5_005));
    expect(new Set(rows.map((p) => String(Object.values(p.props!)[0]).length))).toEqual(new Set([5_000]));
  }, 60_000);

  it("lose the last row of a CSV that is cut, unless its line ends", () => {
    for (const end of ["b", "b,", "b,2", 'b,"', 'b,"2\n3', 'b,"2"', 'b,"2""']) expect(parseCsv(`a,n\nx,1\n${end}`, true), end).toEqual([["a", "n"], ["x", "1"]]);
    for (const end of ["\n", "\r", "\r\n"]) expect(parseCsv(`a,n${end}b,"2"${end}`, true)).toEqual([["a", "n"], ["b", "2"]]);
  });

  it("have only the columns that are taken gone over for each row of a CSV", () => {
    let reads = 0;
    const row = new Proxy(["x", "1"], { get: (cells, key) => (typeof key === "string" && /^\d+$/.test(key) && reads++, Reflect.get(cells, key)) });
    const title = { id: "t", name: "Name", type: "title" as const, config: {}, position: 0 };
    const plan = planImport(app.db, [title], [["Name", ...Array<string>(1_000).fill("Points")], row, row], { createColumns: true, canLink: () => false });
    expect(plan.rows).toEqual(Array(2).fill({ title: "x", values: { "new:1": 1 } }));
    expect(plan.ignored).toHaveLength(999);
    expect(reads).toBe(4);
  });

  it("have the choices of a column looked up by their names, however many there are", () => {
    let reads = 0;
    const known = (id: string, name: string) => Object.defineProperty({ id, color: "gray" } as SelectOption, "name", { enumerable: true, get: () => (reads++, name) });
    const options = [known("first", "Red"), known("second", "red"), ...Array.from({ length: 1_000 }, (_, i) => known(`o${i}`, `Old ${i}`))];
    const title = { id: "t", name: "Name", type: "title" as const, config: {}, position: 0 };
    const tags = { id: "m", name: "Tags", type: "multi_select" as const, config: { options }, position: 1 };
    const state = { id: "s", name: "State", type: "select" as const, config: {}, position: 2 };
    const long = "x".repeat(100);
    const rows = Array.from({ length: 1_000 }, (_, i) => ["a", `RED, New ${i}, new ${i}, Old 7`, i % 2 ? "Open" : "open"]);
    const plan = planImport(app.db, [title, tags, state], [["Name", "Tags", "State"], ...rows, ["b", `${long}y,${long}z`, ""]], { createColumns: true, canLink: () => false });
    expect(reads).toBeLessThan(10_000);
    const made = plan.options.get("m")!;
    expect(made.slice(0, options.length)).toEqual(options);
    expect(made.slice(options.length).map((o) => o.name)).toEqual([...Array.from({ length: 1_000 }, (_, i) => `New ${i}`), long]);
    expect(new Set(made.map((o) => o.id)).size).toBe(made.length);
    // A choice is in a cell once, however often the file names it there.
    expect(plan.rows[5]!.values.m).toEqual(["first", made[options.length + 5]!.id, "o7"]);
    expect(plan.rows.at(-1)!.values.m).toEqual([made.at(-1)!.id]);
    expect(plan.options.get("s")!.map((o) => o.name)).toEqual(["open"]);
  });

  it("have the notes of each file counted, also where two archives hold the same path", async () => {
    const page = "[a](one.pdf)\n\n[a](two.pdf)\n\n[a](one.pdf)";
    const same = await Promise.all(["p.zip", "q.zip", "r.zip"].map(async (name) => ({ name, data: await zip({ "a.md": page }) })));
    const count = async (files: { name: string; data: Buffer | string }[]) => (await runImport(files)).report.notes;
    expect(await count(same)).toEqual({ linkMissing: 6 });
    // The same with another file read in between.
    expect(await count([same[0]!, { name: "between.md", data: page }, same[1]!, same[2]!])).toEqual({ linkMissing: 8 });
  });

  it("have every note counted, and the first ones of each kind listed, with the beginning of a long path", async () => {
    const long = `${"a".repeat(400)}.md`;
    const missing = (n: number) => Array.from({ length: n }, (_, i) => `[a](missing-${i}.pdf)`).join("\n\n");
    const job = await runImport([
      // Each link is there twice, and one alone on its line is looked for twice.
      { name: "notes.zip", data: await zip({ [long]: `${missing(700)}\n\n${missing(700)}`, "b.md": missing(20) }) },
      { name: "table.csv", data: `Name,${Array.from({ length: 5_600 }, (_, i) => `c${i}`).join(",")},c1,c1\nx,1` },
    ]);
    expect(job.report.notes).toEqual({ linkMissing: 720, columnIgnored: 602 });
    const { linkMissing, columnIgnored } = job.report.details;
    expect(linkMissing).toHaveLength(500);
    expect(linkMissing).toContainEqual({ where: long.slice(0, 300), item: "missing-479.pdf" });
    expect(columnIgnored).toHaveLength(500);
    expect(columnIgnored[0]).toEqual({ where: "table.csv", item: "c5000" });
  }, 60_000);
});

describe("links between the files of an import", () => {
  it("are followed from the folder of their file, else from the top, else by name", async () => {
    const targets = [
      "b.md", "b", "./b.md", "B.MD", "sub/c.md", "sub/c", "sub//c.md", "sub/./c", "gone/../b.md", "../top.md", "../top", "../../out/d.md", "../../out/d", "../../../out/d.md",
      "out/d.md", "out/d", "/b.md", "/out/d.md", "sub", "sub/", ".", "..", "./", "../", "/", "../..", "../work", "gone/c.md", "gone/gone.md", "sub/b.md", "caf%C3%A9.md", "cafe%CC%81",
      "b.md#part", "b.md?x=1", "deep/e.md", "e", "ΟΔΟΣ", "οδος.md", "sub/c/..", "sub\\\\c.md",
    ];
    const data = await zip({
      "home/work/a.md": targets.map((to) => `- [x](<${to}>)`).join("\n"),
      "home/work/b.md": "B", "home/work/sub/c.md": "C", "home/work/café.md": "Café", "home/work/ΟΔΟΣ.md": "Road",
      "home/top.md": "Top", "home/work.md": "Work", "out/d.md": "D", "other/deep/e.md": "E", "other/b.md": "Other",
    });
    await runImport([{ name: "notes.zip", data }]);
    const all = live();
    const pathOf = (id: string): string => {
      const p = all.find((x) => x.id === id)!;
      return p.parentId ? `${pathOf(p.parentId)}/${p.title}` : p.title;
    };
    const items = find(contentOf(byTitle("a").id), "listItem");
    expect(items).toHaveLength(targets.length);
    const found = Object.fromEntries(items.map((item, i) => [targets[i], find(item, "pageLink").map((l) => pathOf(String(l.attrs!.pageId)))[0] ?? null]));
    expect(found).toMatchInlineSnapshot(`
      {
        ".": "notes/home/work",
        "..": "notes/home",
        "../": null,
        "../..": null,
        "../../../out/d.md": "notes/out/d",
        "../../out/d": "notes/out/d",
        "../../out/d.md": "notes/out/d",
        "../top": "notes/home/top",
        "../top.md": "notes/home/top",
        "../work": "notes/home/work",
        "./": null,
        "./b.md": "notes/home/work/b",
        "/": null,
        "/b.md": "notes/home/work/b",
        "/out/d.md": "notes/out/d",
        "B.MD": "notes/home/work/b",
        "b": "notes/home/work/b",
        "b.md": "notes/home/work/b",
        "b.md#part": "notes/home/work/b",
        "b.md?x=1": "notes/home/work/b",
        "caf%C3%A9.md": "notes/home/work/café",
        "cafe%CC%81": "notes/home/work/café",
        "deep/e.md": "notes/other/deep/e",
        "e": "notes/other/deep/e",
        "gone/../b.md": "notes/home/work/b",
        "gone/c.md": "notes/home/work/sub/c",
        "gone/gone.md": null,
        "out/d": "notes/out/d",
        "out/d.md": "notes/out/d",
        "sub": "notes/home/work/sub",
        "sub/": null,
        "sub/./c": "notes/home/work/sub/c",
        "sub//c.md": "notes/home/work/sub/c",
        "sub/b.md": "notes/home/work/b",
        "sub/c": "notes/home/work/sub/c",
        "sub/c.md": "notes/home/work/sub/c",
        "sub/c/..": "notes/home/work/sub",
        "sub\\\\c.md": "notes/home/work/sub/c",
        "ΟΔΟΣ": "notes/home/work/ΟΔΟΣ",
        "οδος.md": "notes/home/work/ΟΔΟΣ",
      }
    `);
  });

  it("don't take longer the longer the path of their file is", async () => {
    const links = Array.from({ length: 5_000 }, (_, i) => `[a](m${i}.pdf)`).join("");
    const data = await zip({ [`${"n".repeat(60_000)}/a.md`]: links });
    const from = process.threadCpuUsage();
    const job = await runImport([{ name: "n.zip", data }]);
    const { user, system } = process.threadCpuUsage(from);
    expect(job.report.notes).toEqual({ linkMissing: 5_000 });
    // It took more than a minute, and takes some tenths of a second.
    expect((user + system) / 1_000_000).toBeLessThan(5);
  }, 60_000);
});

describe("HTML made to slow the import down", () => {
  const text = (html: string) => {
    const words: string[] = [];
    const collect = (node: ProseMirrorNode) => {
      if (node.text) words.push(node.text);
      node.content?.forEach(collect);
    };
    collect(parseHtml(html).doc);
    return words.join(" ").replace(/\s+/g, " ").trim();
  };

  /**
   * How much longer a file four times as long takes to read: about 4 when the time grows with the size, 16 when it grows
   * with its square. Counted in processor time of this thread, which other work on the machine barely changes; the least of a
   * few tries, as that work only ever adds to it.
   */
  function growth(make: (n: number) => string, n: number): number {
    const [small, large] = [make(n), make(4 * n)];
    // This clock moves in steps of a few milliseconds: the file is read again until 50 have gone by, which leaves them no weight.
    const time = (html: string) => {
      const from = process.threadCpuUsage();
      for (let reads = 1; ; reads++) {
        parseHtml(html);
        const { user, system } = process.threadCpuUsage(from);
        if (user + system >= 50_000) return (user + system) / reads;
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

  const styled = (style: string) => (n: number) => `<p><span style="${style.repeat(n)}">x</span></p>`;
  it.each<[string, (n: number) => string, number]>([
    ["tags never closed", (n) => "<span>".repeat(n), 10_000],
    ["tags never closed, with text", (n) => "<html><body>" + "<div>x<b>y".repeat(n), 5_000],
    ["lists never closed", (n) => "<ul><li>x".repeat(n), 5_000],
    ["tags closed by others", (n) => "<i>".repeat(n) + "</b>".repeat(n), 5_000],
    ["comments never closed", (n) => "<!--".repeat(n), 10_000],
    ["CDATA never closed", (n) => "<![CDATA[".repeat(n), 10_000],
    ["a style repeated", styled("text-decoration"), 4_000],
    ["a style repeated, with its colon", styled("text-decoration:"), 4_000],
    ["a style repeated, with its value", styled("text-decoration:none;"), 4_000],
    ["spaces that stay, before a word", (n) => `<p>${"\u00a0".repeat(n)}x</p>`, 20_000],
  ])(
    "takes time in proportion to its size: %s",
    (_name, make, n) => {
      expect(growth(make, n)).toBeLessThan(10);
    },
    60_000,
  );

  it("reads elements left open as before", () => {
    // Pages put together from a few tags, in an order that is the same each time.
    const tags =
      "div p span b i a ul ol li table tr td th h1 h2 blockquote pre code details summary form select option dl dt dd figure section svg math title".split(" ");
    let seed = 20_260;
    const next = (max: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % max;
    };
    const shape = (node: unknown): unknown => {
      const n = node as { rawTagName?: string; rawAttrs?: string; rawText?: string; childNodes: unknown[]; nodeType: number };
      return n.nodeType === 3 ? n.rawText : [n.rawTagName, n.rawAttrs, n.childNodes.map(shape)];
    };
    for (let i = 0; i < 4_000; i++) {
      let html = "";
      for (let j = next(14) + 1; j > 0; j--) {
        const tag = tags[next(tags.length)]!;
        html += [`<${tag}>`, `<${tag} class="k">`, `</${tag}>`, `w${j} `, "<br>"][next(5)]!;
      }
      expect(shape(htmlTree(html)), html).toEqual(shape(parse(html, { comment: false, blockTextElements: { script: true, style: true, noscript: true } })));
    }
  });

  it("keeps what follows an element left open", () => {
    for (const tag of ["ul", "ol", "table", "form", "h1", "code", "pre", "select", "div"]) {
      expect(text(`<html><body><p>before</p><${tag}><p>one</p><p>two</p>`), tag).toBe("before one two");
    }
    expect(text("<p>before</p><p>cut <a href='x")).toBe("before cut");
    expect(text("<p>before</p><!-- never closed <p>after</p>")).toContain("after");
    expect(text("<p>before</p><!-- closed --><p>after</p>")).toBe("before after");
  });

  it("keeps the text of elements nested deeper than a page ever is", () => {
    for (const tag of ["div", "span", "blockquote", "li", "details", "figure"]) {
      const [open, close] = tag === "li" ? ["<ul><li>", "</li></ul>"] : [`<${tag}>`, `</${tag}>`];
      const read = text(`${open.repeat(20_000)}deep <b>down</b>${close.repeat(20_000)}<p>after</p>`);
      expect(read, tag).toContain("deep");
      expect(read, tag).toContain("down");
      expect(read, tag).toContain("after");
    }
  });

  it("makes no table of rows so uneven that filling them up would take the server's memory", () => {
    const { doc } = parseHtml(`<table><tr>${"<td>a</td>".repeat(2_000)}</tr>${"<tr><td>b</td></tr>".repeat(2_000)}</table><p>after</p>`);
    expect(find(doc, "table")).toEqual([]);
    expect(doc.content).toHaveLength(4_001);
    // Rows a little uneven are filled up, as in the tables people make.
    const usual = parseHtml(`<table><tr>${"<td>a</td>".repeat(20)}</tr>${"<tr><td>b</td></tr>".repeat(200)}</table>`).doc;
    expect(find(usual, "tableCell")).toHaveLength(20 * 201);
  });

  it("counts the cells to fill up over all tables of a file", () => {
    // Each of them would need 49,284 empty cells, fewer than a file may ask for.
    const uneven = `<table><tr>${"<td>a</td>".repeat(223)}</tr>${"<tr><td>b</td></tr>".repeat(222)}</table>`;
    const apart = parseHtml(uneven.repeat(60) + "<p>after</p>").doc;
    expect(find(apart, "table")).toHaveLength(1);
    expect(find(apart, "tableCell")).toHaveLength(223 * 223);
    // The others keep their texts.
    expect(apart.content).toHaveLength(1 + 59 * (223 + 222) + 1);
    const inside = parseHtml(`<table>${`<tr><td>${uneven}</td></tr>`.repeat(60)}</table>`).doc;
    expect(find(inside, "tableCell")).toHaveLength(60);
    expect(find(inside, "paragraph").length).toBeLessThan(223 * 223 + 60 * 445);
    // A table with rows of the same length needs none, wherever it is.
    const even = `<table>${`<tr>${"<td>a</td>".repeat(5)}</tr>`.repeat(4)}</table>`;
    expect(find(parseHtml(uneven.repeat(3) + even).doc, "table")).toHaveLength(2);
    // The next file starts anew.
    expect(find(parseHtml(uneven).doc, "table")).toHaveLength(1);
  });

  it("reads the marks of an inline style, whatever is around them", () => {
    const marks = (style: string) => parseHtml(`<p><span style="${style}">x</span></p>`).doc.content![0]!.content![0]!.marks?.map((m) => m.type) ?? [];
    expect(marks("font-weight:700;font-style:italic;text-decoration:underline")).toEqual(["bold", "italic", "underline"]);
    expect(marks("color: red; FONT-WEIGHT : Bold ; text-decoration-line: underline line-through")).toEqual(["bold", "underline", "strike"]);
    expect(marks("font-weight:400;font-style:normal;text-decoration:none")).toEqual([]);
    expect(marks("font-weight:400;font-weight:700")).toEqual([]);
    // Word says apart how a script written from right to left would look.
    expect(marks("mso-bidi-font-weight:bold;mso-bidi-font-style:italic")).toEqual([]);
    expect(marks(";;:;font-weight;font-weight:")).toEqual([]);
  });
});

describe("converters", () => {
  it("reads front matter", () => {
    expect(splitFrontMatter('---\ntitle: "Mon titre"\ntags:\n  - a\n  - b\nicon: 🎯\n---\ncorps').data).toEqual({
      title: "Mon titre",
      tags: ["a", "b"],
      icon: "🎯",
    });
    expect(splitFrontMatter("pas de front matter").body).toBe("pas de front matter");
  });

  it("keeps Markdown sent through the API as before", () => {
    const doc = parseMarkdown("> [!note] x\n\n[[Page]] ==a==");
    expect(doc.content![0]!.type).toBe("blockquote");
    expect(JSON.stringify(doc)).toContain("[[Page]] ==a==");
  });

  it("reads Whispmind's own export back: callouts with an emoji, toggles, underline", () => {
    const doc = parseMarkdown("> 🔥 Chaud\n\n<details>\n<summary>Plus</summary>\n\nDedans\n\n</details>\n\n<u>souligné</u>", {});
    expect(doc.content![0]).toMatchObject({ type: "callout", attrs: { emoji: "🔥" } });
    expect(doc.content![1]).toMatchObject({ type: "details", content: [{ type: "detailsSummary", content: [{ text: "Plus" }] }, { type: "detailsContent" }] });
    expect(doc.content![2]!.content![0]).toEqual({ type: "text", text: "souligné", marks: [{ type: "underline" }] });
  });

  it("converts HTML tables, nested lists and columns", () => {
    const { doc } = parseHtml(
      '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td></tr></table><ul><li>un<ul><li>deux</li></ul></li></ul><div class="column-list"><div class="column"><p>g</p></div><div class="column"><p>d</p></div></div>',
    );
    const [table, list, columns] = doc.content!;
    expect(table!.content!.map((r) => r.content!.length)).toEqual([2, 2]);
    expect(table!.content![0]!.content![0]!.type).toBe("tableHeader");
    expect(list!.content![0]!.content!.map((n) => n.type)).toEqual(["paragraph", "bulletList"]);
    expect(columns).toMatchObject({ type: "columns", content: [{ type: "column" }, { type: "column" }] });
  });

  it("reads an HTML element that holds more than a call takes arguments", () => {
    const { doc } = parseHtml(`<p><b>${"a<br>".repeat(75_000)}</b></p>`);
    expect(find(doc, "hardBreak").length).toBeGreaterThan(74_000);
  });

  it("names pages after their files and keeps paths inside the archive", () => {
    expect(cleanName("Ma page 0123456789abcdef0123456789abcdef.md", true)).toBe("Ma page");
    expect(safeEntryPath("a/../../b")).toBeNull();
    expect(safeEntryPath("C:/Windows/x")).toBeNull();
    expect(safeEntryPath("/etc/passwd")).toBeNull();
    expect(safeEntryPath("a/./b.md")).toBe("a/b.md");
    const tree = buildTree([
      { path: "P.md", size: 1, disk: "" },
      { path: "P/Q.md", size: 1, disk: "" },
      { path: "D.csv", size: 1, disk: "" },
      { path: "D.json", size: 1, disk: "" },
    ]);
    expect(tree.map((n) => [n.name, n.kind, n.children.length, n.assets.length])).toEqual([
      ["D", "database", 0, 0],
      ["P", "page", 1, 0],
    ]);
  });
});

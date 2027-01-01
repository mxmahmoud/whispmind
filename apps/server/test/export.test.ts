import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import yauzl from "yauzl";
import { eq } from "drizzle-orm";
import { attachments, pages } from "../src/db/schema.js";
import { exportPagesZip, safeName } from "../src/export.js";
import { withLocale } from "../src/i18n.js";
import { parseCsv } from "../src/import.js";
import { getPageMeta } from "../src/pages.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let alice: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
});

/** Files of a zip, as text (binary files too: tests only use small text files). */
function unzip(buf: Buffer): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      const out: Record<string, string> = {};
      zip.on("entry", (entry: yauzl.Entry) => {
        zip.openReadStream(entry, (e, stream) => {
          if (e) return reject(e);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => {
            out[entry.fileName] = Buffer.concat(chunks).toString("utf8");
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(out));
      zip.readEntry();
    });
  });
}

const setContent = (id: string, content: unknown[]) =>
  app.db
    .update(pages)
    .set({ contentJson: { type: "doc", content } })
    .where(eq(pages.id, id))
    .run();

async function invoices(c: Client, parentId: string | null = null) {
  const ws = await c.personalWorkspace();
  const d = (await c.post("/api/databases", { workspaceId: ws, parentId, title: "Factures" })).json().database;
  const prop = async (name: string, type: string, config = {}) =>
    (await c.post(`/api/databases/${d.id}/properties`, { name, type, config })).json().property;
  const amount = await prop("Montant", "currency");
  const paid = await prop("Payée", "checkbox");
  const due = await prop("Échéance", "date");
  const ttc = await prop("TTC", "formula", { expression: 'prop("Montant") * 1.2' });
  const row = async (title: string, values: Record<string, unknown>) =>
    (await c.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: title, ...values } })).json().row;
  await row("EDF, octobre", { [amount.id]: 100, [paid.id]: true, [due.id]: { start: "2026-10-15" } });
  await row('Free "box"', { [amount.id]: 29.99 });
  return { d, amount, paid, due, ttc };
}

describe("export", () => {
  it("database as CSV and JSON, with computed formulas and a view's order", async () => {
    const { d } = await invoices(boris);
    const csv = await boris.get(`/api/databases/${d.id}/export`);
    expect(csv.statusCode).toBe(200);
    expect(csv.headers["content-disposition"]).toContain("Factures.csv");
    expect(csv.body.startsWith("﻿")).toBe(true);
    expect(parseCsv(csv.body)).toEqual([
      ["Nom", "Étiquettes", "Montant", "Payée", "Échéance", "TTC"],
      ["EDF, octobre", "", "100", "Oui", "2026-10-15", "120"],
      ['Free "box"', "", "29.99", "Non", "", "35.988"],
    ]);
    const semi = (await boris.get(`/api/databases/${d.id}/export?sep=semicolon`)).body;
    expect(semi.split("\r\n")[0]).toBe("﻿Nom;Étiquettes;Montant;Payée;Échéance;TTC");
    expect(semi.split("\r\n")[2]).toBe('"Free ""box""";;29,99;Non;;35,988');
    // Only numbers: a version or an account stays as somebody wrote it.
    const { property } = (await boris.post(`/api/databases/${d.id}/properties`, { name: "Version", type: "text" })).json();
    await boris.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "1.10", [property.id]: "2.50" } });
    expect((await boris.get(`/api/databases/${d.id}/export?sep=semicolon`)).body.split("\r\n")[3]).toBe("1.10;;;Non;;0;2.50");
    await boris.delete(`/api/databases/${d.id}/properties/${property.id}`);
    await boris.post(`/api/databases/${d.id}/rows/delete`, { rowIds: [(await boris.get(`/api/databases/${d.id}`)).json().database.rows.at(-1).id] });

    const json = (await boris.get(`/api/databases/${d.id}/export?format=json`)).json();
    expect(json.rows[0].values).toEqual({
      Nom: "EDF, octobre",
      Étiquettes: [],
      Montant: 100,
      Payée: true,
      Échéance: { start: "2026-10-15", end: null },
      TTC: 120,
    });

    // A view's filters, sorts and hidden columns apply.
    const view = d.views[0];
    const props = (await boris.get(`/api/databases/${d.id}`)).json().database.properties;
    const byName = (n: string) => props.find((p: { name: string }) => p.name === n).id;
    await boris.patch(`/api/databases/${d.id}/views/${view.id}`, {
      config: {
        columns: [{ propertyId: byName("Étiquettes"), hidden: true }],
        filters: [{ propertyId: byName("Montant"), operator: "lt", value: 50 }],
      },
    });
    expect(parseCsv((await boris.get(`/api/databases/${d.id}/export?viewId=${view.id}`)).body)).toEqual([
      ["Nom", "Montant", "Payée", "Échéance", "TTC"],
      ['Free "box"', "29.99", "Non", "", "35.988"],
    ]);
    expect((await alice.get(`/api/databases/${d.id}/export`)).statusCode).toBe(404);
  });

  it("page as Markdown: subpages, database, files and relative links, without private pages", async () => {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Maison / 2026");
    const child = await boris.createPage(ws, "Travaux", root);
    const { d } = await invoices(boris, root);
    // A file attached to the root page.
    const fileId = "11111111-2222-3333-4444-555555555555";
    fs.mkdirSync(path.join(app.config.dataDir, "uploads"), { recursive: true });
    fs.writeFileSync(path.join(app.config.dataDir, "uploads", fileId), "%PDF-contenu");
    app.db.insert(attachments).values({ id: fileId, pageId: root, filename: "devis toit.pdf", mimeType: "application/pdf", size: 12 }).run();
    setContent(root, [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Budget" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Voir " },
          { type: "text", text: "le devis", marks: [{ type: "bold" }, { type: "link", attrs: { href: "https://exemple.fr" } }] },
          { type: "text", text: " et " },
          { type: "pageLink", attrs: { pageId: child, title: "Travaux" } },
        ],
      },
      {
        type: "taskList",
        content: [{ type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "Toit" }] }] }],
      },
      { type: "fileAttachment", attrs: { url: `/api/attachments/${fileId}`, name: "devis toit.pdf", size: 12 } },
      { type: "databaseBlock", attrs: { pageId: d.id } },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: ["Poste", "Prix"].map((t) => ({ type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] })),
          },
          {
            type: "tableRow",
            content: ["Toit", "8 000 €"].map((t) => ({ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] })),
          },
        ],
      },
      { type: "plugin_embed__embed", attrs: { data: JSON.stringify({ url: "https://youtu.be/dQw4w9WgXcQ", title: "Vidéo" }) } },
      {
        type: "details",
        content: [
          { type: "detailsSummary", content: [{ type: "text", text: "Détails" }] },
          { type: "detailsContent", content: [{ type: "paragraph", content: [{ type: "text", text: "Caché" }] }] },
        ],
      },
      {
        type: "columns",
        content: ["Gauche", "Droite"].map((t) => ({ type: "column", content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] })),
      },
    ]);
    setContent(child, [{ type: "codeBlock", attrs: { language: "js" }, content: [{ type: "text", text: "const a = 1;" }] }]);

    const res = await boris.get(`/api/pages/${root}/export`);
    expect(res.statusCode, res.body).toBe(200);
    const files = await unzip(res.rawPayload);
    expect(Object.keys(files).sort()).toEqual([
      "Maison 2026.md",
      "Maison 2026/Factures.csv",
      "Maison 2026/Factures.json",
      "Maison 2026/Factures/EDF, octobre.md",
      "Maison 2026/Factures/Free box.md",
      "Maison 2026/Travaux.md",
      `fichiers/11111111-devis toit.pdf`,
    ]);
    const md = files["Maison 2026.md"]!;
    expect(md).toMatch(/^---\ntitle: "Maison \/ 2026"\n/);
    expect(md).toContain("## Budget");
    expect(md).toContain("Voir [**le devis**](https://exemple.fr) et [Travaux](<Maison 2026/Travaux.md>)");
    expect(md).toContain("- [x] Toit");
    expect(md).toContain("[📎 devis toit.pdf](<fichiers/11111111-devis toit.pdf>)");
    expect(md).toContain("[🗃 Base de données](<Maison 2026/Factures.csv>)");
    expect(md).toContain("| Poste | Prix |\n| --- | --- |\n| Toit | 8 000 € |");
    expect(md).toContain("[Vidéo](https://youtu.be/dQw4w9WgXcQ)");
    expect(md).toContain("<details>\n<summary>Détails</summary>\n\nCaché\n\n</details>");
    expect(md).toContain("Gauche\n\nDroite");
    expect(files["Maison 2026/Travaux.md"]).toContain("```js\nconst a = 1;\n```");
    // Rows keep their properties in the front matter.
    expect(files["Maison 2026/Factures/EDF, octobre.md"]).toContain('Montant: "100"\nPayée: "Oui"');
    expect(files["fichiers/11111111-devis toit.pdf"]).toBe("%PDF-contenu");

    // Alice only gets what is shared with her: one subpage.
    expect((await alice.get(`/api/pages/${root}/export`)).statusCode).toBe(404);
    await boris.put(`/api/pages/${child}/shares`, { userId: await alice.id(), role: "viewer" });
    const shared = await unzip((await alice.get(`/api/pages/${child}/export`)).rawPayload);
    expect(Object.keys(shared)).toEqual(["Travaux.md"]);

    // The whole personal workspace.
    const all = await unzip((await boris.get(`/api/workspaces/${ws}/export`)).rawPayload);
    expect(Object.keys(all)).toContain("Maison 2026/Travaux.md");
    expect((await alice.get(`/api/workspaces/${ws}/export`)).statusCode).toBe(404);
  });

  // Windows drops a dot at the end of a folder's name, and unpacking stops at a folder whose name ends with a space.
  it("no folder of subpages has a name that ends with a dot or a space, also where a long title is cut", async () => {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Ideas");
    const titles = [`${"n".repeat(79)}. And more`, `${"m".repeat(79)} and more`, `${"o".repeat(76)}. . . And more`];
    for (const title of titles) await boris.createPage(ws, "Sub", await boris.createPage(ws, title, root));

    const files = Object.keys(await unzip((await boris.get(`/api/pages/${root}/export`)).rawPayload));
    const cut = ["n".repeat(79), "m".repeat(79), "o".repeat(76)];
    expect(files.sort()).toEqual(["Ideas.md", ...cut.flatMap((name) => [`Ideas/${name}.md`, `Ideas/${name}/Sub.md`])].sort());
  });

  it("a name cut to its length ends with neither a dot nor a space, nor half an emoji, and is never empty", () => {
    expect(safeName(`${"n".repeat(79)}. And more`)).toBe("n".repeat(79));
    expect(safeName(`${"n".repeat(79)} and more`)).toBe("n".repeat(79));
    expect(safeName(". . ...", "Untitled")).toBe("Untitled");
    // Nothing else is left once it is cut.
    expect(safeName(`${". ".repeat(60)}end`, "Untitled")).toBe("Untitled");
    // The cut falls inside the emoji: it goes whole, and the dot before it is the end then.
    expect(safeName(`${"n".repeat(78)}.\u{1F600} and more`)).toBe("n".repeat(78));
    expect(safeName(`${"n".repeat(79)}\u{1F600}. And more`)).toBe("n".repeat(79));
    expect(safeName(`${"n".repeat(77)}\u{1F600}. And more`)).toBe(`${"n".repeat(77)}\u{1F600}`);
    // Nothing is taken off a name that fits, nor off a file's ending.
    expect(safeName("n".repeat(80))).toBe("n".repeat(80));
    expect(safeName(`${"n".repeat(90)}.pdf`, "file", { file: true })).toBe(`${"n".repeat(76)}.pdf`);
  });

  it("full backup is for the admin only", async () => {
    await invoices(boris);
    expect((await alice.get("/api/admin/backup")).statusCode).toBe(403);
    const res = await boris.get("/api/admin/backup");
    expect(res.statusCode).toBe(200);
    const files = await unzip(res.rawPayload);
    // The database file keeps its name from Nootion, so that restores work with old and new backups alike.
    expect(Object.keys(files)).toContain("nootion.db");
    expect(files["nootion.db"]!.startsWith("SQLite format 3")).toBe(true);
    // The temporary copy is gone.
    await new Promise((r) => setTimeout(r, 50));
    expect(fs.readdirSync(app.config.dataDir).filter((f) => f.startsWith(".backup-"))).toEqual([]);
  });

  // PowerShell unpacks nothing of a zip that holds one of these names, whatever follows a dot in it.
  it("no file or folder has a name that Windows keeps for a device", async () => {
    const numbered = Array.from({ length: 9 }, (_, i) => [`COM${i + 1}`, `lpt${i + 1}`]).flat();
    const kept = ["CON", "Prn", "aux", "nUL", ...numbered];
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Ideas");
    for (const title of [...kept, "NUL.txt", "Con_"]) await boris.createPage(ws, "Sub", await boris.createPage(ws, title, root));

    const files = Object.keys(await unzip((await boris.get(`/api/pages/${root}/export`)).rawPayload));
    // "CON" has taken that name, so "Con_" gets a number.
    const names = [...kept.map((name) => `${name}_`), "NUL_.txt", "Con_ (2)"];
    expect(files.sort()).toEqual(["Ideas.md", ...names.flatMap((name) => [`Ideas/${name}.md`, `Ideas/${name}/Sub.md`])].sort());
  });

  it("a device's name gets a sign more, and every other name stays", () => {
    expect(["con", "COM1", "LPT9.notes.txt", "aux .md", "CON...", " nul "].map((title) => safeName(title))).toEqual([
      "con_",
      "COM1_",
      "LPT9_.notes.txt",
      "aux_ .md",
      "CON_",
      "nul_",
    ]);
    // The name is one again once a long title is cut.
    expect(safeName(`CON${". ".repeat(60)}end`)).toBe("CON_");
    const others = ["Console", "Con man", "COM", "COM0", "COM10", "LPT12", "Null", "My CON", "CON-1", "Aux-en-Provence"];
    expect(others.map((title) => safeName(title))).toEqual(others);
    // The name of an attached file follows a part of its id.
    expect(safeName("CON.pdf", "file", { file: true })).toBe("CON.pdf");
  });

  // Some disks and some programs take the two for one: the second page would replace the first.
  it("two pages whose titles differ only in how their accents are written get two names", async () => {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Ideas");
    const [composed, decomposed] = ["\u00c9t\u00e9", "E\u0301te\u0301"];
    for (const title of [composed, decomposed]) await boris.createPage(ws, "Sub", await boris.createPage(ws, title, root));

    const files = Object.keys(await unzip((await boris.get(`/api/pages/${root}/export`)).rawPayload));
    // Each keeps its title as it was typed.
    const names = [composed, `${decomposed} (2)`];
    expect(files.sort()).toEqual(["Ideas.md", ...names.flatMap((name) => [`Ideas/${name}.md`, `Ideas/${name}/Sub.md`])].sort());
  });

  // For Windows the small digits 1, 2 and 3 number a device as the others do. It has no small ones for 0 and from 4 on.
  it("no file or folder has the name of a device that is numbered with a small digit", async () => {
    const kept = ["\u00b9", "\u00b2", "\u00b3"].flatMap((digit) => [`COM${digit}`, `lpt${digit}`]);
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Ideas");
    for (const title of [...kept, "LPT\u00b2.txt"]) await boris.createPage(ws, "Sub", await boris.createPage(ws, title, root));

    const files = Object.keys(await unzip((await boris.get(`/api/pages/${root}/export`)).rawPayload));
    const names = [...kept.map((name) => `${name}_`), "LPT\u00b2_.txt"];
    expect(files.sort()).toEqual(["Ideas.md", ...names.flatMap((name) => [`Ideas/${name}.md`, `Ideas/${name}/Sub.md`])].sort());

    const others = ["COM\u2070", "COM\u2074", "COM1\u00b2", "LPT\u00b9\u00b2", "COM \u00b9", "x\u00b2", "LPT0", "CONIN$", "CONOUT$"];
    expect(others.map((title) => safeName(title))).toEqual(others);
  });

  it("pages with the same title are numbered, and one whose title looks like such a number keeps it", async () => {
    const ws = await boris.personalWorkspace();
    const root = await boris.createPage(ws, "Ideas");
    for (const title of ["X", "X (2)", "X", "x", "X (2)", "X", "X (5)"]) await boris.createPage(ws, "Sub", await boris.createPage(ws, title, root));

    const files = Object.keys(await unzip((await boris.get(`/api/pages/${root}/export`)).rawPayload));
    const names = ["X", "X (2)", "X (3)", "x (4)", "X (2) (2)", "X (5)", "X (5) (2)"];
    expect(files.sort()).toEqual(["Ideas.md", ...names.flatMap((name) => [`Ideas/${name}.md`, `Ideas/${name}/Sub.md`])].sort());
  });
});

describe("a zip that is written while it is downloaded", () => {
  const says = (text: string) => [{ type: "paragraph", content: [{ type: "text", text }] }];
  let ws: string;
  let root: string;
  /** Pages below the first one, whose text alone is more than a download takes at once. */
  let later: string;
  let nameless: string;
  beforeEach(async () => {
    ws = await boris.personalWorkspace();
    root = await boris.createPage(ws, "Ideas");
    later = await boris.createPage(ws, "Later", root);
    nameless = await boris.createPage(ws, "", root);
    // The first page got links to the others, which would be stored over its text.
    await app.collab.flushPendingStores();
    setContent(root, says(randomBytes(300_000).toString("hex")));
    setContent(later, says("before"));
  });
  /** The export has begun, and `then` happens before more of it is taken. */
  const exported = async (c: Client, then: () => unknown) => {
    const userId = await c.id();
    const zip = withLocale("fr", () => exportPagesZip(app.db, app.config.dataDir, userId, [getPageMeta(app.db, root)!]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await then();
    const chunks: Buffer[] = [];
    for await (const chunk of zip.outputStream) chunks.push(chunk as Buffer);
    return unzip(Buffer.concat(chunks));
  };

  it("reads each page only when its turn comes, in the language of who asked", async () => {
    const files = await exported(boris, () => setContent(later, says("after")));
    expect(Object.keys(files)).toEqual(["Ideas.md", "Ideas/Later.md", "Ideas/Sans titre.md"]);
    expect(files["Ideas/Later.md"]).toContain("after");
    expect(files["Ideas/Sans titre.md"]).toContain('title: "Sans titre"');
  });

  it("holds a page that went to the trash meanwhile", async () => {
    const files = await exported(boris, () => boris.delete(`/api/pages/${later}`));
    expect(files["Ideas/Later.md"]).toContain("before");
  });

  it("breaks off when a row left its database meanwhile, whose cells would be missing, or when the database did", async () => {
    const { d } = await invoices(boris, root);
    // A template is no row: it is written without cells, as before.
    expect((await boris.post(`/api/databases/${d.id}/templates`)).statusCode).toBe(200);
    await app.collab.flushPendingStores();
    setContent(root, says(randomBytes(300_000).toString("hex")));
    const [row] = (await boris.post(`/api/databases/${d.id}/query`, {})).json().rows as { id: string }[];
    const whole = await exported(boris, () => undefined);
    expect(whole["Ideas/Factures/EDF, octobre.md"]).toContain('Montant: "100"');
    expect(Object.keys(whole).filter((name) => name.startsWith("Ideas/Factures/"))).toHaveLength(3);

    const trashed = exported(boris, async () => expect((await boris.post(`/api/databases/${d.id}/rows/delete`, { ids: [row!.id] })).statusCode).toBe(200));
    await expect(trashed).rejects.toThrow("no longer in its database");
    // Begun again, it is whole.
    expect(Object.keys(await exported(boris, () => undefined)).filter((name) => name.startsWith("Ideas/Factures/"))).toHaveLength(2);

    await expect(exported(boris, () => boris.delete(`/api/pages/${d.id}`))).rejects.toThrow("can't be read any more");
  });

  it("breaks off when a page was deleted for good, or may not be read any more", async () => {
    const gone = exported(boris, async () => {
      await boris.delete(`/api/pages/${nameless}`);
      expect((await boris.delete(`/api/pages/${nameless}/permanent`)).statusCode).toBe(200);
    });
    await expect(gone).rejects.toThrow("can't be read any more");

    const aliceId = await alice.id();
    expect((await boris.put(`/api/pages/${root}/shares`, { userId: aliceId, role: "viewer" })).statusCode).toBe(200);
    expect(Object.keys(await exported(alice, () => undefined))).toEqual(["Ideas.md", "Ideas/Later.md"]);
    const unshared = exported(alice, async () => expect((await boris.delete(`/api/pages/${root}/shares/${aliceId}`)).statusCode).toBe(200));
    await expect(unshared).rejects.toThrow("can't be read any more");
  });

  it("begins with more pages than a statement takes values", async () => {
    app.db.$client
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 33000)
         INSERT INTO pages (id, workspace_id, parent_id, title) SELECT 'many-' || i, ?, ?, 'Entry ' || i FROM n`,
      )
      .run(ws, root);
    const zip = exportPagesZip(app.db, app.config.dataDir, await boris.id(), [getPageMeta(app.db, root)!]);
    (zip.outputStream as Readable).destroy();
  });
});

describe("CSV import", () => {
  it("adds the rows, creates missing columns and options", async () => {
    const { d, amount } = await invoices(boris);
    const csv =
      '﻿Nom;Montant;Payée;Échéance;Étiquettes;Fournisseur;TTC\n"Eau; avril";1 234,50 €;oui;15/04/2026;Maison, Eau;Veolia;999\nGaz;;non;2026-05-01 → 2026-05-31;Maison;;\n';
    const res = await boris.post(`/api/databases/${d.id}/import`, { csv });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ imported: 2, createdColumns: ["Fournisseur"], ignoredColumns: ["TTC"] });
    const data = (await boris.get(`/api/databases/${d.id}`)).json().database;
    const eau = data.rows.find((r: { title: string }) => r.title === "Eau; avril");
    const props = Object.fromEntries(data.properties.map((p: { name: string; id: string }) => [p.name, p]));
    expect(eau.values[amount.id]).toBe(1234.5);
    expect(eau.values[props["Payée"].id]).toBe(true);
    expect(eau.values[props["Échéance"].id]).toEqual({ start: "2026-04-15", end: null });
    expect(eau.values[props["Fournisseur"].id]).toBe("Veolia");
    expect(props["Étiquettes"].config.options.map((o: { name: string }) => o.name)).toEqual(["Maison", "Eau"]);
    expect(eau.values[props["TTC"].id]).toEqual({ kind: "number", value: 1481.4 });
    const gaz = data.rows.find((r: { title: string }) => r.title === "Gaz");
    expect(gaz.values[props["Échéance"].id]).toEqual({ start: "2026-05-01", end: "2026-05-31" });

    // New columns are typed after their values.
    const d2 = (await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title: "Vide" })).json().database;
    await boris.post(`/api/databases/${d2.id}/import`, { csv: "Nom;Prix;Payé;Le;Note\nA;12,50 €;oui;01/02/2026;x\nB;3 €;non;;y\n" });
    const d2data = (await boris.get(`/api/databases/${d2.id}`)).json().database;
    expect(d2data.properties.map((p: { name: string; type: string }) => [p.name, p.type])).toEqual([
      ["Nom", "title"],
      ["Étiquettes", "multi_select"],
      ["Prix", "currency"],
      ["Payé", "checkbox"],
      ["Le", "date"],
      ["Note", "text"],
    ]);
    const a = d2data.rows.find((r: { title: string }) => r.title === "A");
    expect(Object.values(a.values)).toEqual(expect.arrayContaining([12.5, true, { start: "2026-02-01", end: null }, "x"]));

    // A file exported by Whispmind goes back in.
    const exported = (await boris.get(`/api/databases/${d.id}/export`)).body;
    const again = await boris.post(`/api/databases/${d.id}/import`, { csv: exported });
    expect(again.json().imported).toBe(4);
    expect((await alice.post(`/api/databases/${d.id}/import`, { csv })).statusCode).toBe(404);
    expect((await boris.post(`/api/databases/${d.id}/import`, { csv: "Nom\n" })).statusCode).toBe(400);
  });
});

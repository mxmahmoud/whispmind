import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { attachments, pages } from "../src/db/schema.js";
import type { ServerPluginApi } from "../src/plugins.js";
import { cutFileName, plainFileName, renamedFilename } from "@whispmind/shared";
import yauzl from "yauzl";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// The names of uploaded files: control characters and the marks that reorder text ("inv\u202egnp.exe" reads as
// "invexe.png") are neither kept nor given out, while names in any script stay as they are.

// The test plugin hands the object it receives to the test, which then stores files through it.
const PLUGIN = `export function activate(w) { globalThis.__wmNamesProbe = w; }`;
const plugin = () => (globalThis as { __wmNamesProbe?: ServerPluginApi }).__wmNamesProbe!;

let app: FastifyInstance;
let boris: Client;
let workspace: string;
let pageId: string;
let base: string;

beforeEach(async () => {
  delete (globalThis as { __wmNamesProbe?: unknown }).__wmNamesProbe;
  app = await makeApp((dataDir) => {
    const dir = path.join(dataDir, "plugins", "probe");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ id: "probe", name: "Probe", version: "1.0.0", server: "server.js" }));
    fs.writeFileSync(path.join(dir, "server.js"), PLUGIN);
  });
  boris = await setupAdmin(app);
  workspace = await boris.personalWorkspace();
  pageId = await boris.createPage(workspace, "Files");
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

const form = (name: string) => {
  const boundary = "----whispmind";
  const payload = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\nx\r\n--${boundary}--\r\n`,
  );
  return { payload, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
};
const restUpload = (name: string) => {
  const { payload, headers } = form(name);
  return app.inject({ method: "POST", url: `/api/pages/${pageId}/attachments`, payload, headers: { ...headers, cookie: boris.cookie } });
};
const urlUpload = (secretUrl: string, name: string) => app.inject({ method: "POST", url: new URL(secretUrl).pathname, ...form(name) });

const storedName = (id: string) => app.db.select({ filename: attachments.filename }).from(attachments).where(eq(attachments.id, id)).get()?.filename;
const listedName = async (id: string) =>
  (await boris.get(`/api/pages/${pageId}/attachments`)).json().attachments.find((a: { id: string }) => a.id === id)?.filename as string | undefined;
/** The name in a download's header, as a browser reads it. */
const headerName = (res: LightMyRequestResponse) => decodeURIComponent(/filename\*=UTF-8''(.*)$/.exec(String(res.headers["content-disposition"]))?.[1] ?? "");
const download = (id: string) => boris.get(`/api/attachments/${id}?download`);

/** Every place a file's name can be read after an upload. */
async function everywhere(answer: { id: string; filename: string }) {
  return { answer: answer.filename, stored: storedName(answer.id), listed: await listedName(answer.id), download: headerName(await download(answer.id)) };
}
const all = (name: string) => ({ answer: name, stored: name, listed: name, download: name });

describe("the name of an uploaded file", () => {
  it("is kept as it is in any script, with its joiners, spaces and dots", async () => {
    for (const name of [
      "Übersicht 2026.pdf",
      "报告 最终.txt",
      "تقرير نهائي.pdf",
      "דוח סופי.txt",
      "می\u200cخواهم.txt",
      "👨\u200d👩\u200d👧 family.png",
      "archive.tar.gz",
      ".profile",
    ]) {
      const res = await restUpload(name);
      expect(res.statusCode, res.body).toBe(200);
      expect(await everywhere(res.json().attachment)).toEqual(all(name));
    }
  });

  it("loses control characters and the marks that reorder text", async () => {
    for (const [sent, kept] of [
      ["inv\u202egnp.exe", "invgnp.exe"],
      ["a\u0085b\u009f.txt", "ab.txt"],
      ["\u2066x\u2069\u061c.txt", "x.txt"],
      ["a\u2028b\u2029.txt", "ab.txt"],
      ["\u200e note.txt \u200f", "note.txt"],
      ["\u202e\u200f", "file"],
    ] as const) {
      const res = await restUpload(sent);
      expect(res.statusCode, res.body).toBe(200);
      const { attachment } = res.json();
      expect(await everywhere(attachment), JSON.stringify(sent)).toEqual(all(kept));
      expect(String((await download(attachment.id)).headers["content-disposition"])).not.toMatch(/%E2%80%AE|%C2%85/i);
    }
  });

  it("is cleaned at an upload address too", async () => {
    const ticket = (await boris.post(`/api/pages/${pageId}/upload-urls`, {})).json();
    const res = await urlUpload(ticket.url, "inv\u202egnp.exe");
    expect(res.statusCode, res.body).toBe(200);
    expect(await everywhere(res.json().attachment)).toEqual(all("invgnp.exe"));
  });

  it("is cleaned by upload_attachment, which still refuses what it refused", async () => {
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [workspace], readOnly: false, expiresInDays: null })).json().token as string;
    const client = new McpClient({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    const upload = async (filename: string) => {
      const args = { pageId, filename, mimeType: "text/plain", data: Buffer.from("x").toString("base64") };
      const res = (await client.callTool({ name: "upload_attachment", arguments: args })) as { isError?: boolean; content: { text: string }[] };
      return { error: res.isError ?? false, text: res.content[0]!.text };
    };
    const kept = await upload("inv\u202egnp.txt");
    expect(kept.error, kept.text).toBe(false);
    expect(await everywhere(JSON.parse(kept.text))).toEqual(all("invgnp.txt"));
    for (const name of ["a\u0007b.txt", 'a"b.txt', "../note.txt", ".", "..", "...", "\u202e.."]) {
      const refused = await upload(name);
      expect(refused, JSON.stringify(name)).toMatchObject({ error: true, text: expect.stringContaining("Invalid attachment filename.") });
    }
    expect(app.db.select().from(attachments).where(eq(attachments.pageId, pageId)).all()).toHaveLength(1);
  });

  it("is cleaned when a plugin stores the file", async () => {
    expect((await boris.patch("/api/admin/plugins/probe", { enabled: true })).statusCode).toBe(200);
    const input = { userId: await boris.id(), pageId, filename: "inv\u202egnp.txt", mimeType: "text/plain", data: Buffer.from("x") };
    expect(await everywhere(await plugin().attachments.create(input))).toEqual(all("invgnp.txt"));
  });

  it("is cleaned as it goes out, for a file kept before under such a name", async () => {
    const { id } = (await restUpload("old.txt")).json().attachment;
    app.db.update(attachments).set({ filename: "inv\u202egnp.exe" }).where(eq(attachments.id, id)).run();
    expect(await listedName(id)).toBe("invgnp.exe");
    expect((await boris.get(`/api/attachments/${id}/info`)).json().attachment.filename).toBe("invgnp.exe");
    const res = await download(id);
    expect(res.statusCode).toBe(200);
    expect(headerName(res)).toBe("invgnp.exe");
    // A public link sends the file the same way.
    const link = (await boris.put(`/api/pages/${pageId}/public-link`, {})).json().link.token as string;
    const shared = await app.inject({ method: "GET", url: `/api/public/${link}/attachments/${id}` });
    expect(shared.statusCode, shared.body).toBe(200);
    expect(headerName(shared)).toBe("invgnp.exe");
    // The stored name is not rewritten.
    expect(storedName(id)).toBe("inv\u202egnp.exe");
  });

  it('is "file" when only dots are left of it', async () => {
    for (const sent of ["..", "\u202e..", " \u200f. ", "\u202e..."]) {
      const res = await restUpload(sent);
      expect(res.statusCode, res.body).toBe(200);
      expect(await everywhere(res.json().attachment), JSON.stringify(sent)).toEqual(all("file"));
    }
    expect((await boris.patch("/api/admin/plugins/probe", { enabled: true })).statusCode).toBe(200);
    const made = await plugin().attachments.create({ userId: await boris.id(), pageId, filename: "..", mimeType: "text/plain", data: Buffer.from("x") });
    expect(await everywhere(made)).toEqual(all("file"));
    // Kept before as it came: given out as "file".
    app.db.update(attachments).set({ filename: "\u202e.." }).where(eq(attachments.id, made.id)).run();
    expect({ listed: await listedName(made.id), download: headerName(await download(made.id)) }).toEqual({ listed: "file", download: "file" });
    // Dots with something else are a name.
    expect((await restUpload("..a")).json().attachment.filename).toBe("..a");
  });
});

describe("a name too long to keep", () => {
  // 255 code units are kept: these leave room for one more, and an emoji takes two.
  const long = "a".repeat(254);

  it("is cut before an emoji that doesn't fit, wherever the file comes from", async () => {
    const fits = `${"a".repeat(253)}🎉`;
    for (const [sent, kept] of [
      [fits, fits],
      [`${long}🎉`, long],
      [`${long}🎉.txt`, long],
      [`${long}é.txt`, `${long}é`],
    ] as const) {
      const res = await restUpload(sent);
      expect(res.statusCode, res.body).toBe(200);
      expect(await everywhere(res.json().attachment)).toEqual(all(kept));
      expect((await download(res.json().attachment.id)).statusCode).toBe(200);
    }
    const ticket = (await boris.post(`/api/pages/${pageId}/upload-urls`, {})).json();
    expect(await everywhere((await urlUpload(ticket.url, `${long}🎉`)).json().attachment)).toEqual(all(long));
    expect((await boris.patch("/api/admin/plugins/probe", { enabled: true })).statusCode).toBe(200);
    const input = { userId: await boris.id(), pageId, filename: `${long}🎉`, mimeType: "text/plain", data: Buffer.from("x") };
    expect(await everywhere(await plugin().attachments.create(input))).toEqual(all(long));
  });

  it("is cut the same way when a file is renamed, its extension kept", async () => {
    const { id } = (await restUpload("a.pdf")).json().attachment;
    const renamed = await boris.patch(`/api/attachments/${id}`, { filename: `${"b".repeat(250)}🎉 end` });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(await everywhere(renamed.json().attachment)).toEqual(all(`${"b".repeat(250)}.pdf`));
  });

  it("downloads when it was cut inside an emoji before", async () => {
    const { id } = (await restUpload("old.txt")).json().attachment;
    for (const [bytes, name] of [
      // As the database takes half an emoji: the character that stands for what can't be read.
      [Buffer.from(`${long}\ud83c`), `${long}\ufffd`],
      // The half itself, had another program written it.
      [Buffer.concat([Buffer.from(long), Buffer.from("eda0bc", "hex")]), `${long}\ufffd\ufffd\ufffd`],
    ] as const) {
      app.db.$client.prepare("UPDATE attachments SET filename = CAST(? AS TEXT) WHERE id = ?").run(bytes, id);
      const res = await download(id);
      expect(res.statusCode, res.body).toBe(200);
      expect(headerName(res)).toBe(name);
    }
  });

  it("is never left with half a character by the helpers", () => {
    expect(cutFileName("ab🎉", 4)).toBe("ab🎉");
    expect(cutFileName("ab🎉", 3)).toBe("ab");
    expect(cutFileName("ab🎉c", 4)).toBe("ab🎉");
    expect(cutFileName(`${long}🎉`)).toBe(long);
    expect(renamedFilename("a.pdf", `${"b".repeat(250)}🎉`)).toBe(`${"b".repeat(250)}.pdf`);
    // Half a character that came from elsewhere is dropped, a whole one stays.
    expect(plainFileName("a\ud83c.txt")).toBe("a.txt");
    expect(plainFileName("a\udf89🎉.txt")).toBe("a🎉.txt");
  });
});

describe("the name of an export", () => {
  it("is cut before an emoji that doesn't fit, instead of failing", async () => {
    // Up to 80 code units of the title are kept.
    const start = "a".repeat(79);
    const page = await boris.createPage(workspace, `${start}🎉 plans`);
    const database = (await boris.post("/api/databases", { workspaceId: workspace, parentId: null, title: `${start}🎉 plans` })).json().database.id as string;
    const day = new Date().toISOString().slice(0, 10);
    for (const [url, name] of [
      [`/api/pages/${page}/export`, `${start}.zip`],
      [`/api/databases/${database}/export?format=whispmind`, `${start} ${day}.zip`],
      [`/api/databases/${database}/export?format=csv`, `${start}.csv`],
      [`/api/databases/${database}/export?format=json`, `${start}.json`],
    ] as const) {
      const res = await boris.get(url);
      expect(res.statusCode, `${url}: ${res.body.slice(0, 200)}`).toBe(200);
      expect(headerName(res)).toBe(name);
    }
    // An emoji that fits stays.
    app.db.update(pages).set({ title: `${"a".repeat(78)}🎉 plans` }).where(eq(pages.id, page)).run();
    expect(headerName(await boris.get(`/api/pages/${page}/export`))).toBe(`${"a".repeat(78)}🎉.zip`);
  });

  /** The names of all files in a zip. */
  const namesIn = (res: LightMyRequestResponse) =>
    new Promise<string[]>((resolve, reject) => {
      expect(res.statusCode, res.body.slice(0, 200)).toBe(200);
      yauzl.fromBuffer(res.rawPayload, { lazyEntries: false }, (err, zip) => {
        if (err) return reject(err);
        const names: string[] = [];
        zip.on("entry", (entry: yauzl.Entry) => names.push(entry.fileName));
        zip.on("end", () => resolve(names));
        zip.on("error", reject);
      });
    });

  // One mark of each kind, and a control character that isn't one of the first 32.
  const MARKS = "\u202e\u200f\u2066\u061c\u0085";

  it("holds no mark that reorders text, for the export itself, its pages and its files", async () => {
    const space = (await boris.post("/api/workspaces", { name: `Te${MARKS}am` })).json().workspace.id as string;
    const page = await boris.createPage(space, `Id${MARKS}eas`);
    // The same name once the marks are gone: told apart like any two of the same name.
    await boris.createPage(space, "Below", page);
    await boris.createPage(space, `Be${MARKS}low`, page);
    const database = (await boris.post("/api/databases", { workspaceId: space, parentId: page, title: `Ta${MARKS}sks` })).json().database.id as string;
    // A name kept from before uploads were cleaned, and one that a computer's sync brought: that one is stored as it was sent.
    const [old, synced] = [randomUUID(), randomUUID()];
    app.db.insert(attachments).values({ id: old, pageId: page, filename: `inv${MARKS}gnp.exe`, mimeType: "text/plain", size: 1 }).run();
    const put = await boris.request("PUT", `/api/sync/${space}/attachments/${synced}`, Buffer.from("x"), { "content-type": "application/octet-stream" });
    expect(put.statusCode, put.body).toBe(200);
    const data = { id: synced, pageId: page, filename: `syn${MARKS}gnp.exe`, mimeType: "text/plain", size: 1, createdBy: null, createdAt: Date.now(), syncClock: 0 };
    const pushed = await boris.post(`/api/sync/${space}/push`, { peer: "computer-0001", changes: [{ entity: "attachment", id: synced, data }] });
    expect(pushed.json().applied, pushed.body).toBe(1);
    expect(storedName(synced)).toBe(`syn${MARKS}gnp.exe`);

    const zips = [await boris.get(`/api/pages/${page}/export`), await boris.get(`/api/workspaces/${space}/export`)];
    for (const zip of zips) {
      const names = (await namesIn(zip)).map((name) => name.replace(/^[^/]*\/([0-9a-f]{8}-)/, "$1")).sort();
      expect(names).toEqual(
        [`${old.slice(0, 8)}-invgnp.exe`, `${synced.slice(0, 8)}-syngnp.exe`, "Ideas.md", "Ideas/Below.md", "Ideas/Below (2).md", "Ideas/Tasks.csv", "Ideas/Tasks.json"].sort(),
      );
    }
    const day = new Date().toISOString().slice(0, 10);
    expect(zips.map(headerName)).toEqual(["Ideas.zip", `Team ${day}.zip`]);
    for (const [format, name] of [["csv", "Tasks.csv"], ["json", "Tasks.json"], ["whispmind", `Tasks ${day}.zip`]] as const)
      expect(headerName(await boris.get(`/api/databases/${database}/export?format=${format}`))).toBe(name);
    const address = await boris.post(`/api/databases/${database}/export-urls`);
    expect(address.json().filename).toBe(`Tasks ${day}.zip`);
  });

  it("keeps words apart, and is a name also when nothing is left of the title", async () => {
    const nameOf = async (title: string) => {
      app.db.update(pages).set({ title }).where(eq(pages.id, pageId)).run();
      return headerName(await boris.get(`/api/pages/${pageId}/export`));
    };
    expect(await nameOf("One\ttwo\u2028three \u202e four/five.")).toBe("One two three four five.zip");
    expect(await nameOf(`${MARKS}..`)).toBe(await nameOf(""));
  });

  it("keeps the ending of a file whose long name is cut, not that of a title", async () => {
    const long = "n".repeat(90);
    // The name as it is stored, and in the zip: up to 80 code units, an emoji whole or not at all.
    const cases = [
      [`${long}.pdf`, `${"n".repeat(76)}.pdf`],
      [`${"n".repeat(75)}🎉🎉.pdf`, `${"n".repeat(75)}.pdf`],
      [`${"n".repeat(76)}.pdf`, `${"n".repeat(76)}.pdf`],
      [`${long}.not an ending`, "n".repeat(80)],
      [long, "n".repeat(80)],
    ] as const;
    const files = cases.map(([filename, name]) => ({ id: randomUUID(), filename, name }));
    for (const { id, filename } of files) app.db.insert(attachments).values({ id, pageId, filename, mimeType: "text/plain", size: 1 }).run();
    app.db.update(pages).set({ title: `${long}.pdf` }).where(eq(pages.id, pageId)).run();
    const res = await boris.get(`/api/pages/${pageId}/export`);
    expect((await namesIn(res)).map((name) => name.replace(/^.*\//, "")).sort()).toEqual([`${"n".repeat(80)}.md`, ...files.map((f) => `${f.id.slice(0, 8)}-${f.name}`)].sort());
    expect(headerName(res)).toBe(`${"n".repeat(80)}.zip`);
  });
});

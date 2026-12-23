import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { attachments } from "../src/db/schema.js";
import type { ServerPluginApi } from "../src/plugins.js";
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
    for (const name of ["a\u0007b.txt", 'a"b.txt', "../note.txt", ".", "..", "\u202e.."]) {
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
});

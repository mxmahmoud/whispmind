import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as collab from "../src/collab.js";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { attachments } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let workspace: string;
let pageId: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  workspace = await boris.personalWorkspace();
  pageId = await boris.createPage(workspace, "Files");
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

const png = Buffer.from("89504e470d0a1a0a", "hex");
const form = (bytes: Buffer, name: string, type: string) => {
  const boundary = "----whispmind";
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
};
const restUpload = (c: Client, id: string, name = "pic.png", type = "image/png", bytes = png, query = "") => {
  const { payload, headers } = form(bytes, name, type);
  return app.inject({ method: "POST", url: `/api/pages/${id}/attachments${query}`, payload, headers: { ...headers, cookie: c.cookie } });
};
const urlUpload = (secretUrl: string, name = "pic.png", type = "image/png", bytes = png) => {
  const { payload, headers } = form(bytes, name, type);
  return app.inject({ method: "POST", url: new URL(secretUrl).pathname, payload, headers });
};
const markdown = async (id = pageId) => (await boris.get(`/api/pages/${id}/content`)).json().markdown as string;
const stored = () => app.db.select().from(attachments).where(eq(attachments.pageId, pageId)).all();

describe("listing a page's attachments", () => {
  it("lists them with their details, and nothing for a page without any", async () => {
    expect((await boris.get(`/api/pages/${pageId}/attachments`)).json()).toEqual({ attachments: [] });
    const { attachment } = (await restUpload(boris, pageId)).json();
    const list = (await boris.get(`/api/pages/${pageId}/attachments`)).json().attachments;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: attachment.id, filename: "pic.png", mimeType: "image/png", size: png.length, url: `/api/attachments/${attachment.id}` });
    expect(Date.parse(list[0].createdAt)).not.toBeNaN();
  });

  it("follows read access to the page", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await alice.get(`/api/pages/${pageId}/attachments`)).statusCode).toBe(404);
    await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.get(`/api/pages/${pageId}/attachments`)).statusCode).toBe(200);
  });
});

describe("a locked page", () => {
  it("refuses uploads by REST and by URL, leaving no file or record", async () => {
    const ticket = (await boris.post(`/api/pages/${pageId}/upload-urls`, {})).json();
    await boris.patch(`/api/pages/${pageId}`, { locked: true });
    expect((await restUpload(boris, pageId)).statusCode).toBe(423);
    expect((await urlUpload(ticket.url)).statusCode).toBe(423);
    expect(stored()).toHaveLength(0);
    await boris.patch(`/api/pages/${pageId}`, { locked: false });
    expect((await restUpload(boris, pageId)).statusCode).toBe(200);
  });
});

describe("inserting an upload into the page", () => {
  it("does nothing to the content by default", async () => {
    await restUpload(boris, pageId);
    expect(await markdown()).not.toContain("/api/attachments/");
  });

  it("appends an image block for an image and a link for another file", async () => {
    const image = (await restUpload(boris, pageId, "pic.png", "image/png", png, "?insert=true")).json().attachment;
    const note = (await restUpload(boris, pageId, "note.txt", "text/plain", Buffer.from("hello"), "?insert=true")).json().attachment;
    const md = await markdown();
    expect(md).toContain(`![pic.png](http://localhost:3000/api/attachments/${image.id})`);
    expect(md).toMatch(new RegExp(`(?<!!)\\[note\\.txt\\]\\((http://localhost:3000)?/api/attachments/${note.id}\\)`));
    expect(md.indexOf(image.id)).toBeLessThan(md.indexOf(note.id));
  });

  it("is bound to the upload URL when it is issued", async () => {
    const plain = (await boris.post(`/api/pages/${pageId}/upload-urls`, {})).json();
    const inserting = (await boris.post(`/api/pages/${pageId}/upload-urls`, { insertIntoPage: true })).json();
    const first = (await urlUpload(plain.url, "plain.png")).json().attachment.id;
    expect(await markdown()).not.toContain(first);
    const second = (await urlUpload(inserting.url, "placed.png")).json().attachment.id;
    expect(await markdown()).toContain(second);
  });

  it("refuses to insert into a database", async () => {
    const database = (await boris.post("/api/databases", { workspaceId: workspace, title: "Table" })).json();
    const id = database.database.id as string;
    expect((await restUpload(boris, id, "pic.png", "image/png", png, "?insert=true")).statusCode).toBe(400);
  });
});

describe("through MCP", () => {
  const connect = async () => {
    const bearer = (await boris.post("/api/tokens", { name: "Claude", workspaceIds: [workspace], readOnly: false, expiresInDays: null })).json().token as string;
    const client = new McpClient({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
    return client;
  };
  const call = async (client: McpClient, name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { error: res.isError ?? false, text: res.content[0]!.text };
  };

  it("lists attachments in read_page only when the page has some", async () => {
    const client = await connect();
    expect((await call(client, "read_page", { pageId })).text).not.toContain('"attachments"');
    const { attachment } = (await restUpload(boris, pageId)).json();
    const head = JSON.parse((await call(client, "read_page", { pageId })).text.split("\n\n")[0]!);
    expect(head.attachments).toEqual([expect.objectContaining({ id: attachment.id, filename: "pic.png", mimeType: "image/png", size: png.length })]);
  });

  it("lets upload_attachment and create_upload_url insert into the page", async () => {
    const client = await connect();
    const uploaded = JSON.parse((await call(client, "upload_attachment", { pageId, filename: "pic.png", mimeType: "image/png", data: png.toString("base64"), insertIntoPage: true })).text);
    expect(await markdown()).toContain(uploaded.id);
    const ticket = JSON.parse((await call(client, "create_upload_url", { pageId, insertIntoPage: true })).text);
    const viaUrl = (await urlUpload(ticket.url, "second.png")).json().attachment.id;
    expect(await markdown()).toContain(viaUrl);
  });
});

describe("inserted names and failures", () => {
  it("keeps a hostile or empty file name from changing the block", async () => {
    const hostile = (await restUpload(boris, pageId, "a](https://evil.example)(**b**`c`\u202e.txt", "text/plain", Buffer.from("x"), "?insert=true")).json().attachment;
    const empty = (await restUpload(boris, pageId, "\u202e\u200f", "text/plain", Buffer.from("x"), "?insert=true")).json().attachment;
    const md = await markdown();
    expect(md).not.toContain("](https://evil.example");
    expect(md).not.toContain("\u202e");
    expect(md).not.toMatch(/\*\*b\*\*/);
    expect(md).toContain(hostile.id);
    expect(md).toMatch(new RegExp(`\\[file\\]\\([^)]*${empty.id}\\)`));
  });

  it("keeps nothing when the insertion fails", async () => {
    const spy = vi.spyOn(collab, "appendContent").mockRejectedValueOnce(new Error("boom"));
    const res = await restUpload(boris, pageId, "pic.png", "image/png", png, "?insert=true");
    spy.mockRestore();
    expect(res.statusCode).toBe(500);
    expect(stored()).toHaveLength(0);
  });

  it("ignores insert on an upload URL issued without it", async () => {
    const ticket = (await boris.post(`/api/pages/${pageId}/upload-urls`, {})).json();
    const { payload, headers } = form(png, "pic.png", "image/png");
    const id = (await app.inject({ method: "POST", url: new URL(ticket.url).pathname + "?insert=true", payload, headers })).json().attachment.id;
    expect(await markdown()).not.toContain(id);
  });
});

describe("tokens and MCP errors", () => {
  const bearer = async (readOnly: boolean) => (await boris.post("/api/tokens", { name: "T", workspaceIds: [workspace], readOnly, expiresInDays: null })).json().token as string;
  const withToken = (token: string, method: "GET" | "POST", url: string) => app.inject({ method, url, headers: { authorization: `Bearer ${token}` } });

  it("lets a read-only token list attachments but not upload", async () => {
    const token = await bearer(true);
    expect((await withToken(token, "GET", `/api/pages/${pageId}/attachments`)).statusCode).toBe(200);
    expect((await withToken(token, "POST", `/api/pages/${pageId}/attachments`)).statusCode).toBe(403);
  });

  it("tells an MCP client that the page is locked", async () => {
    const client = new McpClient({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${await bearer(false)}` } } }));
    await boris.patch(`/api/pages/${pageId}`, { locked: true });
    const res = (await client.callTool({ name: "upload_attachment", arguments: { pageId, filename: "pic.png", mimeType: "image/png", data: png.toString("base64") } })) as { isError?: boolean; content: { text: string }[] };
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toMatch(/locked/i);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as collab from "../src/collab.js";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { attachmentBlock, attachmentReferences } from "../src/attachments.js";
import { attachments } from "../src/db/schema.js";
import { fileStore, holdFileRemovals } from "../src/files.js";
import { toMarkdown } from "../src/markdown.js";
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
/** `type`: null to send none. */
const form = (bytes: Buffer, name: string, type: string | null) => {
  const boundary = "----whispmind";
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\n${type === null ? "" : `Content-Type: ${type}\r\n`}\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { payload, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
};
const restUpload = (c: Client, id: string, name = "pic.png", type: string | null = "image/png", bytes = png, query = "") => {
  const { payload, headers } = form(bytes, name, type);
  return app.inject({ method: "POST", url: `/api/pages/${id}/attachments${query}`, payload, headers: { ...headers, cookie: c.cookie } });
};
const urlUpload = (secretUrl: string, name = "pic.png", type = "image/png", bytes = png) => {
  const { payload, headers } = form(bytes, name, type);
  return app.inject({ method: "POST", url: new URL(secretUrl).pathname, payload, headers });
};
const markdown = async (id = pageId) => (await boris.get(`/api/pages/${id}/content`)).json().markdown as string;
const stored = () => app.db.select().from(attachments).where(eq(attachments.pageId, pageId)).all();
// The first bytes of an MP3 file, which is all the server looks at.
const sound = Buffer.from("ID3\u0004synthetic");
type Block = { type: string; attrs?: Record<string, unknown> };
const blocks = async (id = pageId) => (await boris.get(`/api/pages/${id}/content`)).json().content.content as Block[];
const players = async (id = pageId) => (await blocks(id)).filter((n) => n.type === "audio");
const player = (id: string, name: string) => ({ type: "audio", attrs: { src: `/api/attachments/${id}`, name } });
const file = (id: string, name: string, size: number, mimeType: string) => ({ type: "fileAttachment", attrs: { url: `/api/attachments/${id}`, name, size, mimeType } });
/** Puts a file at the end of the page: its attachment, and the last block of the page. */
const inserted = async (name: string, type: string | null, bytes = Buffer.from("some bytes")) => {
  const res = await restUpload(boris, pageId, name, type, bytes, "?insert=true");
  expect(res.statusCode, res.body).toBe(200);
  return { attachment: res.json().attachment as { id: string; mimeType: string }, block: (await blocks()).at(-1) };
};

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

  it("appends an image block for an image and a file block for another file", async () => {
    const image = await inserted("pic.png", "image/png", png);
    expect(image.block).toEqual({ type: "image", attrs: { src: `/api/attachments/${image.attachment.id}`, alt: "pic.png" } });
    const note = await inserted("note.txt", "text/plain", Buffer.from("hello"));
    expect(note.block).toEqual(file(note.attachment.id, "note.txt", 5, "text/plain"));
    const md = await markdown();
    expect(md).toContain(`![pic.png](http://localhost:3000/api/attachments/${image.attachment.id})`);
    expect(md).toContain(`[📎 note.txt](http://localhost:3000/api/attachments/${note.attachment.id})`);
    expect(md.indexOf(image.attachment.id)).toBeLessThan(md.indexOf(note.attachment.id));
  });

  it("shows each kind of file as the app does when it is dropped into the page", async () => {
    for (const [name, type] of [["plan.pdf", "application/pdf"], ["data.bin", "application/octet-stream"], ["clip.mov", "video/quicktime"]] as const) {
      const { attachment, block } = await inserted(name, type);
      expect(block, name).toEqual(file(attachment.id, name, 10, type));
    }
    for (const [name, type] of [["clip.mp4", "video/mp4"], ["clip.webm", "Video/WebM; codecs=vp9"]] as const) {
      const { attachment, block } = await inserted(name, type);
      expect(block, name).toEqual({ type: "video", attrs: { src: `/api/attachments/${attachment.id}` } });
    }
    // The browser gets an SVG as a download only, and not every one shows the others.
    for (const [name, type] of [["logo.svg", "image/svg+xml"], ["IMG_1.heic", "image/heic"], ["scan.tiff", "image/tiff"], ["old.bmp", "image/bmp"]] as const) {
      const { attachment, block } = await inserted(name, type);
      expect(block, name).toEqual(file(attachment.id, name, 10, type));
    }
    const ticket = (await boris.post(`/api/pages/${pageId}/upload-urls`, { insertIntoPage: true })).json();
    const { id } = (await urlUpload(ticket.url, "logo.svg", "image/svg+xml", Buffer.from("<svg/>"))).json().attachment;
    expect((await blocks()).at(-1)).toEqual(file(id, "logo.svg", 6, "image/svg+xml"));
  });

  it("appends an audio block for a sound", async () => {
    const res = await restUpload(boris, pageId, "memo.mp3", "audio/mpeg", sound, "?insert=true");
    expect(res.statusCode, res.body).toBe(200);
    const { attachment } = res.json();
    expect(attachment).toMatchObject({ filename: "memo.mp3", mimeType: "audio/mpeg", url: `/api/attachments/${attachment.id}` });
    expect((await blocks()).at(-1)).toEqual(player(attachment.id, "memo.mp3"));
    expect(await markdown()).toContain(`[🎧 memo.mp3](http://localhost:3000/api/attachments/${attachment.id})`);
  });

  it("takes a sound sent without a type by its name", async () => {
    const { attachment } = (await restUpload(boris, pageId, "memo.m4a", "application/octet-stream", sound, "?insert=true")).json();
    expect(await players()).toEqual([player(attachment.id, "memo.m4a")]);
    // The same bytes under a name that says nothing are a file.
    const other = (await restUpload(boris, pageId, "memo.bin", "application/octet-stream", sound, "?insert=true")).json().attachment;
    expect(await players()).toHaveLength(1);
    expect((await blocks()).at(-1)).toEqual(file(other.id, "memo.bin", sound.length, "application/octet-stream"));
  });

  it("takes a picture, a video and a PDF sent without a type by their names", async () => {
    // curl names the type of few files, and Python's requests of none, which reads as "text/plain".
    for (const type of ["application/octet-stream", null]) {
      for (const [name, kept] of [["a.webp", "image/webp"], ["b.AVIF", "image/avif"], ["c.png", "image/png"], ["d.jpg", "image/jpeg"]] as const) {
        const { attachment, block } = await inserted(name, type);
        expect([attachment.mimeType, block], name).toEqual([kept, { type: "image", attrs: { src: `/api/attachments/${attachment.id}`, alt: name } }]);
      }
      const { attachment: clip, block } = await inserted("clip.mp4", type);
      expect(block).toEqual({ type: "video", attrs: { src: `/api/attachments/${clip.id}` } });
      expect((await boris.get(`/api/attachments/${clip.id}`)).headers["content-type"]).toBe("video/mp4");
      const { attachment: plan, block: shown } = await inserted("plan.pdf", type);
      expect(shown).toEqual(file(plan.id, "plan.pdf", 10, "application/pdf"));
    }
    // Any other name says nothing, and a type that was given counts.
    for (const [name, type, kept] of [["a.csv", null, "text/plain"], ["a.html", "application/octet-stream", "application/octet-stream"], ["a.png", "application/pdf", "application/pdf"]] as const)
      expect((await inserted(name, type)).attachment.mimeType, name).toBe(kept);
  });

  it("appends the audio block through an upload URL issued for it, and none through another", async () => {
    const plain = (await boris.post(`/api/pages/${pageId}/upload-urls`, {})).json();
    const inserting = (await boris.post(`/api/pages/${pageId}/upload-urls`, { insertIntoPage: true })).json();
    expect((await urlUpload(plain.url, "plain.mp3", "audio/mpeg", sound)).statusCode).toBe(200);
    expect(await players()).toEqual([]);
    const { attachment } = (await urlUpload(inserting.url, "placed.mp3", "audio/mpeg", sound)).json();
    expect(await players()).toEqual([player(attachment.id, "placed.mp3")]);
  });

  it("gives a guest who may edit the page the audio block too, and refuses one who may only read it", async () => {
    const invite = async (role: "editor" | "viewer") => {
      const invited = await boris.post(`/api/pages/${pageId}/guests`, { email: `${role}@example.org`, role });
      expect(invited.statusCode, invited.body).toBe(200);
      const guest = new Client(app);
      const accepted = await guest.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, {
        name: "Alex", email: `${role}@example.org`, password: "synthetic-password", locale: "en",
      });
      expect(accepted.json().user.role).toBe("guest");
      return guest;
    };
    const res = await restUpload(await invite("editor"), pageId, "memo.mp3", "audio/mpeg", sound, "?insert=true");
    expect(res.statusCode, res.body).toBe(200);
    expect(await players()).toEqual([player(res.json().attachment.id, "memo.mp3")]);
    const viewer = await invite("viewer");
    expect((await viewer.get(`/api/pages/${pageId}`)).statusCode).toBe(200);
    expect((await restUpload(viewer, pageId, "memo.mp3", "audio/mpeg", sound, "?insert=true")).statusCode).toBe(404);
    expect(await players()).toHaveLength(1);
    expect(stored()).toHaveLength(1);
  });

  it("counts an inserted sound as used, and one that is not placed as unused", async () => {
    const placed = (await restUpload(boris, pageId, "placed.mp3", "audio/mpeg", sound, "?insert=true")).json().attachment;
    const loose = (await restUpload(boris, pageId, "loose.mp3", "audio/mpeg", sound)).json().attachment;
    expect(attachmentReferences(app.db, placed.id, 20, app.collab).map((p) => p.id)).toEqual([pageId]);
    expect(attachmentReferences(app.db, loose.id, 20, app.collab)).toEqual([]);
  });

  it("keeps the file as a link in a page rewritten from its Markdown", async () => {
    // Over REST without `keep`, as docs/API.md says: the page becomes what its Markdown says, and Markdown has no audio block.
    const { attachment } = (await restUpload(boris, pageId, "memo.mp3", "audio/mpeg", sound, "?insert=true")).json();
    expect(await players()).toHaveLength(1);
    expect((await boris.put(`/api/pages/${pageId}/content`, { markdown: await markdown() })).statusCode).toBe(200);
    expect(await players()).toEqual([]);
    expect(await markdown()).toMatch(new RegExp(`\\[🎧 memo\\.mp3\\]\\([^)]*/api/attachments/${attachment.id}\\)`));
    expect(attachmentReferences(app.db, attachment.id, 20, app.collab).map((p) => p.id)).toEqual([pageId]);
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

  it("keeps an inserted file through a rewrite from Markdown, unless its loss is confirmed", async () => {
    const client = await connect();
    const ok = async (name: string, args: Record<string, unknown>) => {
      const res = await call(client, name, args);
      expect(res.error, res.text).toBe(false);
      return res.text;
    };
    const { id } = JSON.parse(await ok("upload_attachment", { pageId, filename: "plan.pdf", mimeType: "application/pdf", data: Buffer.from("%PDF-1.4").toString("base64"), insertIntoPage: true })) as { id: string };
    const block = file(id, "plan.pdf", 8, "application/pdf");
    const line = `[📎 plan.pdf](http://localhost:3000/api/attachments/${id})`;
    const read = async () => (await ok("read_page", { pageId })).split("\n\n").slice(1).join("\n\n");
    expect(await read()).toContain(line);

    await ok("replace_page_content", { pageId, markdown: `Before\n\n${await read()}\n\nAfter` });
    expect((await blocks()).filter((n) => n.type !== "paragraph")).toEqual([block]);
    for (const markdown of ["Before\n\nAfter", (await read()).replace("plan.pdf", "the plan")]) {
      const refused = await call(client, "replace_page_content", { pageId, markdown });
      expect(refused.error).toBe(true);
      expect(refused.text).toContain("fileAttachment");
      expect(refused.text).toContain("sent back as they were read stay untouched");
    }
    expect(await blocks()).toContainEqual(block);
    await ok("replace_page_content", { pageId, markdown: "Before\n\nAfter", confirmLoss: true });
    expect(await markdown()).toBe("Before\n\nAfter");
  });

  it("inserts a sound as an audio block with both, and leaves nothing on a locked page", async () => {
    const client = await connect();
    const upload = (name: string) =>
      call(client, "upload_attachment", { pageId, filename: name, mimeType: "audio/mpeg", data: sound.toString("base64"), insertIntoPage: true });
    await boris.patch(`/api/pages/${pageId}`, { locked: true });
    const refused = await upload("locked.mp3");
    expect(refused.error).toBe(true);
    // In the words of the route.
    expect(refused.text).toMatch(/^Attachment upload refused \(HTTP 423\): \S+ .*locked/i);
    expect(stored()).toEqual([]);
    expect(await players()).toEqual([]);

    await boris.patch(`/api/pages/${pageId}`, { locked: false });
    const uploaded = await upload("first.mp3");
    expect(uploaded.error, uploaded.text).toBe(false);
    const first = JSON.parse(uploaded.text);
    expect(await players()).toEqual([{ type: "audio", attrs: { src: first.url, name: "first.mp3" } }]);
    const ticket = JSON.parse((await call(client, "create_upload_url", { pageId, insertIntoPage: true })).text);
    const second = (await urlUpload(ticket.url, "second.mp3", "audio/mpeg", sound)).json().attachment;
    expect(await players()).toEqual([player(first.id, "first.mp3"), player(second.id, "second.mp3")]);
  });
});

describe("inserted names and failures", () => {
  it("keeps a hostile or empty file name from changing the block", async () => {
    const hostile = (await restUpload(boris, pageId, "a](https://evil.example)(**b**`c`\u202e.txt", "text/plain", Buffer.from("x"), "?insert=true")).json().attachment;
    const empty = (await restUpload(boris, pageId, "\u202e\u200f", "text/plain", Buffer.from("x"), "?insert=true")).json().attachment;
    // What stands before a slash is no part of a name.
    expect(await blocks()).toEqual([file(hostile.id, "evil.example)(**b**`c`.txt", 1, "text/plain"), file(empty.id, "file", 1, "text/plain")]);
    const md = await markdown();
    expect(md).not.toContain("](https://evil.example");
    expect(md).not.toContain("\u202e");
    expect(md).not.toMatch(/\*\*b\*\*/);
    expect(md).toContain(hostile.id);
    expect(md).toMatch(new RegExp(`\\[📎 file\\]\\([^)]*${empty.id}\\)`));
  });

  it.each([["an audio block", "audio/mpeg", ".mp3"], ["a file block", "application/pdf", ".pdf"]])("gives %s a plain name", (_, mimeType, end) => {
    const block = (filename: string) => attachmentBlock({ id: "a1", filename, size: 3, mimeType });
    const nameOf = (filename: string) => block(filename).attrs?.name;
    expect(nameOf(`a\u202eb\u0007${end}`)).toBe(`ab${end}`);
    expect(nameOf("\u202e\u200f")).toBe("file");
    expect(nameOf("..")).toBe("file");
    // Written out as Markdown, a name makes no link of its own.
    const md = toMarkdown({ type: "doc", content: [block(`a](https://evil.example)(**b**${end}`)] }, { file: () => null, page: () => null });
    expect(md).toContain("evil.example");
    expect(md).not.toMatch(/(?<!\\)\]\(https:\/\/evil\.example/);
    expect(md).not.toContain("**b**");
  });

  it("keeps a hostile or empty name of a sound from changing its block", async () => {
    const hostile = (await restUpload(boris, pageId, "a](b)(**c**\u202e\u0007.mp3", "audio/mpeg", sound, "?insert=true")).json().attachment;
    const empty = (await restUpload(boris, pageId, "\u202e\u200f", "audio/mpeg", sound, "?insert=true")).json().attachment;
    expect(await players()).toEqual([player(hostile.id, "a](b)(**c**.mp3"), player(empty.id, "file")]);
    const md = await markdown();
    expect(md).not.toContain("\u202e");
    expect(md).not.toMatch(/(?<!\\)\]\(b\)/);
    expect(md).not.toContain("**c**");
    expect(md).toMatch(new RegExp(`\\[🎧 file\\]\\([^)]*${empty.id}\\)`));
  });

  it("keeps nothing when the insertion of a sound fails", async () => {
    const spy = vi.spyOn(collab, "appendContent").mockRejectedValueOnce(new Error("boom"));
    const res = await restUpload(boris, pageId, "memo.mp3", "audio/mpeg", sound, "?insert=true");
    spy.mockRestore();
    expect(res.statusCode).toBe(500);
    expect(stored()).toHaveLength(0);
    expect(await players()).toEqual([]);
  });

  it("keeps nothing of a file block either, but its bytes for as long as a backup reads the files", async () => {
    const store = fileStore(app.config.dataDir);
    const kept = async () => {
      const ids: string[] = [];
      for await (const { id } of store.list()) ids.push(id);
      return ids.length;
    };
    const fail = async () => {
      const spy = vi.spyOn(collab, "appendContent").mockRejectedValueOnce(new Error("boom"));
      expect((await restUpload(boris, pageId, "plan.pdf", "application/pdf", sound, "?insert=true")).statusCode).toBe(500);
      spy.mockRestore();
      expect(stored()).toHaveLength(0);
      expect(await blocks()).toEqual([]);
    };
    await fail();
    expect(await kept()).toBe(0);
    const release = holdFileRemovals();
    try {
      await fail();
      expect(await kept()).toBe(1);
    } finally {
      release();
    }
    await vi.waitFor(async () => expect(await kept()).toBe(0));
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

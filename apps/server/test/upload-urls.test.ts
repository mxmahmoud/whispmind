import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { attachments, uploadTickets } from "../src/db/schema.js";
import { loadConfig } from "../src/config.js";
import { redactRequestUrl } from "../src/upload-urls.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

const MIB = 1024 * 1024;
let app: FastifyInstance;
let boris: Client;
let pageId: string;

beforeEach(async () => {
  app = await makeApp(undefined, { MAX_UPLOAD_MB: "1" });
  boris = await setupAdmin(app);
  pageId = await boris.createPage(await boris.personalWorkspace(), "Cards");
});

const issue = (c: Client, id = pageId, body: Record<string, unknown> = {}) => c.post(`/api/pages/${id}/upload-urls`, body);
const ticket = async (c: Client = boris, id = pageId) => {
  const res = await issue(c, id);
  expect(res.statusCode).toBe(200);
  return res.json() as { url: string; expiresAt: string; maxBytes: number; method: string; field: string };
};
const secretOf = (url: string) => url.split("/api/uploads/")[1]!;
// No cookie, no bearer token: the secret in the address is the only credential.
const send = (secret: string, bytes: Buffer, name = "synthetic.png", type = "image/png") => {
  const boundary = "----whispmind";
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`),
    bytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return app.inject({ method: "POST", url: `/api/uploads/${secret}`, payload: body, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } });
};
const png = Buffer.from("89504e470d0a1a0a", "hex");
const rows = () => app.db.select().from(attachments).where(eq(attachments.pageId, pageId)).all();

describe("single-use upload URLs", () => {
  it("issues a URL only to an editor of the page", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    expect((await issue(alice)).statusCode).toBe(404);
    await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await issue(alice)).statusCode).toBe(404);
    await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role: "editor" });
    expect((await issue(alice)).statusCode).toBe(200);
  });

  it("describes the request: address, expiry, size limit, method and field", async () => {
    const t = await ticket();
    expect(t.url).toMatch(/^http:\/\/localhost:3000\/api\/uploads\/[A-Za-z0-9_-]{22,}$/);
    expect(t.method).toBe("POST");
    expect(t.field).toBe("file");
    expect(t.maxBytes).toBe(MIB);
    const minutes = (Date.parse(t.expiresAt) - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(4.5);
    expect(minutes).toBeLessThanOrEqual(5);
  });

  it("stores only a hash of the secret", async () => {
    const secret = secretOf((await ticket()).url);
    const stored = JSON.stringify(app.db.select().from(uploadTickets).all());
    expect(stored).not.toContain(secret);
    expect(stored).toContain(createHash("sha256").update(secret).digest("hex"));
  });

  it("attaches the streamed file for the issuing user, with the SHA-256 of the stored bytes", async () => {
    const secret = secretOf((await ticket()).url);
    const bytes = Buffer.concat([png, Buffer.from("synthetic-body")]);
    const res = await send(secret, bytes);
    expect(res.statusCode).toBe(200);
    const { attachment, sha256 } = res.json();
    expect(sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(attachment).toMatchObject({ filename: "synthetic.png", mimeType: "image/png", size: bytes.length });
    expect(rows().map(r => r.createdBy)).toEqual([await boris.id()]);
    const download = await boris.get(attachment.url);
    expect(download.statusCode).toBe(200);
    expect(Buffer.from(download.rawPayload).equals(bytes)).toBe(true);
  });

  it("works once: the same address is refused afterwards, like an unknown one", async () => {
    const secret = secretOf((await ticket()).url);
    expect((await send(secret, png)).statusCode).toBe(200);
    const used = await send(secret, png);
    const unknown = await send("x".repeat(43), png);
    expect(used.statusCode).toBe(404);
    expect({ status: used.statusCode, body: used.body }).toEqual({ status: unknown.statusCode, body: unknown.body });
    expect(rows()).toHaveLength(1);
  });

  it("refuses an expired address, like an unknown one", async () => {
    const secret = secretOf((await ticket()).url);
    app.db.update(uploadTickets).set({ expiresAt: new Date(Date.now() - 1000) }).run();
    const res = await send(secret, png);
    const unknown = await send("y".repeat(43), png);
    expect({ status: res.statusCode, body: res.body }).toEqual({ status: unknown.statusCode, body: unknown.body });
    expect(rows()).toHaveLength(0);
  });

  it("refuses when the issuer is no longer an editor, or the page is in the trash", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role: "editor" });
    const secret = secretOf((await ticket(alice)).url);
    await boris.put(`/api/pages/${pageId}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await send(secret, png)).statusCode).toBe(404);

    const other = secretOf((await ticket()).url);
    await boris.delete(`/api/pages/${pageId}`);
    expect((await send(other, png)).statusCode).toBe(404);
    expect(rows()).toHaveLength(0);
  });

  it("accepts a file of exactly the limit and refuses one byte more, leaving no record", async () => {
    expect((await send(secretOf((await ticket()).url), Buffer.alloc(MIB))).statusCode).toBe(200);
    const res = await send(secretOf((await ticket()).url), Buffer.alloc(MIB + 1));
    expect(res.statusCode).toBe(413);
    expect(rows()).toHaveLength(1);
  });

  it("limits the addresses outstanding per user", async () => {
    for (let i = 0; i < 20; i++) expect((await issue(boris)).statusCode).toBe(200);
    expect((await issue(boris)).statusCode).toBe(429);
    app.db.update(uploadTickets).set({ expiresAt: new Date(Date.now() - 1000) }).run();
    expect((await issue(boris)).statusCode).toBe(200);
  });

  it("takes the outstanding and per-minute limits from the environment, validated at start", async () => {
    await app.close();
    app = await makeApp(undefined, { MAX_UPLOAD_MB: "1", UPLOAD_URLS_MAX: "100", UPLOAD_RATE_LIMIT: "120" });
    boris = await setupAdmin(app);
    pageId = await boris.createPage(await boris.personalWorkspace(), "Cards");
    const secrets: string[] = [];
    for (let i = 0; i < 100; i++) secrets.push(secretOf((await ticket()).url));
    expect((await issue(boris)).statusCode).toBe(429);
    for (const secret of secrets) expect((await send(secret, png)).statusCode).toBe(200);
    expect(rows()).toHaveLength(100);
    expect(() => loadConfig({ APP_SECRET: "test-secret-0123456789", UPLOAD_URLS_MAX: "0" })).toThrow(/UPLOAD_URLS_MAX/);
    expect(() => loadConfig({ APP_SECRET: "test-secret-0123456789", UPLOAD_RATE_LIMIT: "many" })).toThrow(/UPLOAD_RATE_LIMIT/);
    expect(loadConfig({ APP_SECRET: "test-secret-0123456789" })).toMatchObject({ uploadUrlLimit: 20, uploadRatePerMinute: 30 });
  });

  it("rate limits attempts on the upload route", async () => {
    let last = 0;
    for (let i = 0; i < 40; i++) last = (await send("z".repeat(43), png)).statusCode;
    expect(last).toBe(429);
  });

  it("keeps the secret out of request logs", () => {
    expect(redactRequestUrl("/api/uploads/abcDEF_123-xyz?x=1")).toBe("/api/uploads/[redacted]?x=1");
    expect(redactRequestUrl("/api/pages/abc/attachments")).toBe("/api/pages/abc/attachments");
  });
});

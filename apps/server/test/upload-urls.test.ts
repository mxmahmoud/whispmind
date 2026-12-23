import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { attachments, uploadTickets } from "../src/db/schema.js";
import { loadConfig } from "../src/config.js";
import { redactDownloadUrl } from "../src/database-transfer.js";
import { openDb } from "../src/db/index.js";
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

  it("keeps it out with an address in front of the path too", () => {
    expect(redactRequestUrl("http://notes.example.com:3000/api/uploads/abcDEF_123-xyz?x=1")).toBe("http://notes.example.com:3000/api/uploads/[redacted]?x=1");
    expect(redactRequestUrl("HTTPS://notes.example.com/api/uploads/abcDEF_123-xyz")).toBe("HTTPS://notes.example.com/api/uploads/[redacted]");
    // A base address that ends in a slash, or a path in front that a proxy didn't take off.
    expect(redactRequestUrl("//api/uploads/abcDEF_123-xyz")).toBe("//api/uploads/[redacted]");
    expect(redactRequestUrl("/notes/api/uploads/abcDEF_123-xyz#x")).toBe("/notes/api/uploads/[redacted]#x");
    expect(redactRequestUrl("http://notes.example.com/api/pages/abc/attachments")).toBe("http://notes.example.com/api/pages/abc/attachments");

    expect(redactDownloadUrl("/api/downloads/abcDEF_123-xyz?x=1")).toBe("/api/downloads/[redacted]?x=1");
    expect(redactDownloadUrl("http://notes.example.com:3000/api/downloads/abcDEF_123-xyz?x=1")).toBe("http://notes.example.com:3000/api/downloads/[redacted]?x=1");
    expect(redactDownloadUrl("//api/downloads/abcDEF_123-xyz")).toBe("//api/downloads/[redacted]");
    expect(redactDownloadUrl("http://notes.example.com/api/databases/abc/export")).toBe("http://notes.example.com/api/databases/abc/export");
  });

  // The router decodes these escapes, so it answers each spelling like the plain one.
  it("keeps it out however the path is spelled", () => {
    const spellings = {
      uploads: ["/%61pi/uploads", "/a%70%69/uploads", "/api/%75ploads", "/api/u%70%6C%6Fads", "/api/u%70%6c%6fads", "/%61%70%69/%75%70%6c%6f%61%64%73"],
      downloads: ["/%61pi/downloads", "/a%70%69/downloads", "/api/%64ownloads", "/api/d%6F%77%6Eloads", "/api/d%6f%77%6eloads", "/%61%70%69/%64%6f%77%6e%6c%6f%61%64%73"],
    };
    for (const [redact, kind] of [
      [redactRequestUrl, "uploads"],
      [redactDownloadUrl, "downloads"],
    ] as const) {
      const hidden = `/api/${kind}/[redacted]`;
      for (const path of spellings[kind]) expect(redact(`${path}/abcDEF_123-xyz`), path).toBe(hidden);
      const escaped = spellings[kind][0]!;
      // Escapes in the secret go with it; a query string stays as it was sent.
      expect(redact(`${escaped}/%61bc%2Fdef?name=a%20b&x=%41`)).toBe(`${hidden}?name=a%20b&x=%41`);
      // An address in front of the path, or something else.
      expect(redact(`http://notes.example.com:3000${escaped}/abcDEF_123-xyz?x=1`)).toBe(`http://notes.example.com:3000${hidden}?x=1`);
      expect(redact(`/${escaped}/abcDEF_123-xyz`)).toBe(`/${hidden}`);
      expect(redact(`/notes${escaped}/abcDEF_123-xyz#x`)).toBe(`/notes${hidden}#x`);
      // What stands before the path of a full address isn't read by the router, broken escapes there included.
      expect(redact(`http://%zz@notes.example.com${escaped}/abcDEF_123-xyz`)).toBe(`http://%zz@notes.example.com${hidden}`);
      // A broken escape never throws. In the path, the router refuses the address: it is left as it came, or hidden where
      // the path is written plainly.
      for (const broken of [`${escaped}/abc%zz`, `${escaped}/abc%E9`, `/%zz${escaped}/abc`]) expect(redact(broken)).toBe(broken);
      expect(redact(`/api/${kind}/abc%zz`)).toBe(hidden);
      // Behind the path, the router takes it: the secret is hidden.
      expect(redact(`${escaped}/abcDEF_123-xyz?x=%zz`)).toBe(`${hidden}?x=%zz`);
      // Any other address stays as it was sent.
      for (const other of ["/api/pages/%73hared?q=%41", `/api%2F${kind}/abc`, `/%2561pi/${kind}/abc`, "/%zz"]) expect(redact(other)).toBe(other);
    }
  });

  /** A server that listens and keeps its log here, with an upload address and a download address it made. */
  async function loggedServer() {
    const logged = await buildApp({ db: openDb(":memory:"), config: app.config, logger: true });
    // The log as the server writes it, kept here instead of going to the standard output.
    const lines: string[] = [];
    const stream = Object.getOwnPropertySymbols(logged.log).find((s) => s.description === "pino.stream")!;
    (logged.log as unknown as Record<symbol, unknown>)[stream] = { write: (line: string) => void lines.push(line) };
    await logged.listen({ port: 0, host: "127.0.0.1" });
    const origin = `http://127.0.0.1:${(logged.server.address() as AddressInfo).port}`;
    const owner = await setupAdmin(logged);
    const space = await owner.personalWorkspace();
    const up = (await issue(owner, await owner.createPage(space, "Cards"))).json().url as string;
    const database = (await owner.post("/api/databases", { workspaceId: space, parentId: null, title: "Ideas" })).json().database.id as string;
    const down = (await owner.post(`/api/databases/${database}/export-urls`)).json().url as string;

    /** Sends a request with this first line, a full address too, as app.inject can't. */
    const send = (method: string, target: string) =>
      new Promise<number>((resolve, reject) => {
        const req = http.request(origin, { method, path: target, agent: false }, (res) => void res.resume().on("end", () => resolve(res.statusCode!)));
        req.on("error", reject);
        req.end();
      });
    return { logged, lines, origin, up: new URL(up).pathname, down: new URL(down).pathname, send };
  }
  const secretIn = (pathname: string) => pathname.split("/").at(-1)!;

  it("writes neither secret in the log's line of a request it refuses", async () => {
    const { logged, lines, origin, up, down, send } = await loggedServer();
    try {
      for (const [method, pathname] of [
        ["POST", up],
        ["GET", down],
      ] as const) {
        const secret = secretIn(pathname);
        expect(await send(method, `${origin}${pathname}`)).toBe(400);
        const line = lines.find((l) => l.includes(`"url":"${origin}${pathname.slice(0, -secret.length)}`));
        expect(line, lines.join("")).toContain("/[redacted]\"");
        expect(lines.join("")).not.toContain(secret);
      }
    } finally {
      await logged.close();
    }
  });

  it("writes neither secret in the log when the path is spelled with escapes", async () => {
    const { logged, lines, origin, up, down, send } = await loggedServer();
    try {
      for (const [method, pathname, escaped, answer] of [
        // Without a file the upload route refuses the request, but the router did take it there.
        ["POST", up, up.replace("/api/uploads/", "/%61pi/%75ploads/"), 406],
        ["GET", down, down.replace("/api/downloads/", "/%61pi/%64ownloads/"), 200],
      ] as const) {
        const secret = secretIn(pathname);
        const shown = `${pathname.slice(0, -secret.length)}[redacted]`;
        // With the full address in front, refused before the secret is used; as a path, answered.
        for (const [target, status, logs] of [
          [`${origin}${escaped}`, 400, `${origin}${shown}`],
          [`http://%zz@notes.example.com${escaped}`, 400, `http://%zz@notes.example.com${shown}`],
          [escaped, answer, shown],
        ] as const) {
          lines.length = 0;
          expect(await send(method, target)).toBe(status);
          expect(lines.join("")).toContain(`"url":"${logs}"`);
          expect(lines.join("")).not.toContain(secret);
        }
      }
    } finally {
      await logged.close();
    }
  });
});

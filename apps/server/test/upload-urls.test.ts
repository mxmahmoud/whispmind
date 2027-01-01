import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { buildApp } from "../src/app.js";
import { attachments, uploadTickets } from "../src/db/schema.js";
import { loadConfig } from "../src/config.js";
import { redactDownloadUrl } from "../src/database-transfer.js";
import { openDb } from "../src/db/index.js";
import { withoutWords } from "../src/http.js";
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

  it("keeps what was looked for, and the headings of pages, out of them as well", () => {
    expect(withoutWords("/api/search?q=double%20room&limit=20")).toBe("/api/search?q=[redacted]&limit=20");
    expect(withoutWords("/api/search?limit=20&q=double+room")).toBe("/api/search?limit=20&q=[redacted]");
    expect(withoutWords("/api/pages/abc/content?section=Prices%20of%202027")).toBe("/api/pages/abc/content?section=[redacted]");
    expect(withoutWords("/api/search?q=&kind=page")).toBe("/api/search?q=&kind=page");
    expect(withoutWords("/api/pages/abc/content?headings=true&seq=1")).toBe("/api/pages/abc/content?headings=true&seq=1");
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
      // A broken escape never throws. The router refuses the address and the secret goes on working, so it is hidden there too.
      for (const broken of [`${escaped}/abc%zz`, `${escaped}/abc%E9`, `/api/${kind}/abc%zz`]) expect(redact(broken)).toBe(hidden);
      expect(redact(`/%zz${escaped}/abc`)).toBe(`/%zz${hidden}`);
      expect(redact(`${escaped}/abcDEF_123-xyz?x=%zz`)).toBe(`${hidden}?x=%zz`);
      // Any other address stays as it was sent.
      for (const other of ["/api/pages/%73hared?q=%41", `/API%2Fpages//abc?next=%2Fapi%2F${kind}`, `/xapi/${kind}/abc`, "/%zz", "/?", ""]) expect(redact(other)).toBe(other);
    }
  });

  /** Spellings of an address with a secret: those the server takes as such, and those it answers with an error. */
  const SPELLINGS: Record<string, (kind: string, secret: string) => string> = {
    plain: (k, s) => `/api/${k}/${s}`,
    "with a query": (k, s) => `/api/${k}/${s}?x=1`,
    "letters escaped": (k, s) => `/%61p%69/%${k.charCodeAt(0).toString(16)}${k.slice(1)}/${s}`,
    "slash escaped": (k, s) => `/api%2F${k}/${s}`,
    "slash before the secret escaped": (k, s) => `/api/${k}%2f${s}`,
    "a letter of the secret escaped": (k, s) => `/api/${k}/%${s.charCodeAt(0).toString(16)}${s.slice(1)}`,
    "every letter escaped": (k, s) => `/api/${k}/${s}`.replace(/[^/]/g, (c) => `%${c.charCodeAt(0).toString(16)}`),
    "in capitals": (k, s) => `/API/${k.toUpperCase()}/${s}`,
    "two slashes in front": (k, s) => `//api/${k}/${s}`,
    "two slashes inside": (k, s) => `/api//${k}//${s}`,
    "two slashes before the secret": (k, s) => `/api/${k}//${s}`,
    "a slash at the end": (k, s) => `/api/${k}/${s}/`,
    "a broken escape after it": (k, s) => `/api/${k}/${s}%zz`,
    "a broken escape in the query": (k, s) => `/api/${k}/${s}?%zz`,
    "a semicolon": (k, s) => `/api/${k}/${s};a=1`,
    "escaped twice": (k, s) => `/%2561pi/${k}/${s}`,
    "escaped three times": (k, s) => `/api%25252F${k}%25252F${s}`,
    dots: (k, s) => `/x/../api/${k}/${s}`,
    "in the query of another path": (k, s) => `/api/health?next=/api/${k}/${s}`,
    "in the query, escaped": (k, s) => `/login?next=%2Fapi%2F${k}%2F${s}`,
    "in the query, escaped twice": (k, s) => `/login?next=%252Fapi%252F${k}%252F${s}&x=1`,
    "twice in one address": (k, s) => `/login%2Fapi%2F${k}%2F${s}?next=/api/${k}/${s}`,
    "full address": (k, s) => `http://notes.example.com:3000/api/${k}/${s}`,
    "full address, capitals and a user": (k, s) => `HTTP://a:b@NOTES.EXAMPLE.COM:3000/api/${k}/${s}`,
    "full address, escaped": (k, s) => `http://notes.example.com/%61pi/${k}/${s}`,
    "full address, a broken escape in the user": (k, s) => `http://%zz@notes.example.com/%61pi/${k}/${s}`,
    "full address without a path, in the query": (k, s) => `http://notes.example.com?/api/${k}/${s}`,
    "another scheme": (k, s) => `ftp://notes.example.com/api/${k}/${s}`,
    "another scheme, escaped": (k, s) => `ftp://notes.example.com/%61pi/${k}/${s}`,
    "no slash in front": (k, s) => `api/${k}/${s}`,
    "no slash in front, escaped": (k, s) => `%61pi/${k}/${s}`,
    "behind a prefix": (k, s) => `/notes/api/${k}/${s}`,
    "a hash": (k, s) => `/api/${k}/${s}#x`,
    "a letter as two bytes": (k, s) => `/%c1%a1pi/${k}/${s}`,
  };
  /** A text without its escapes, as many times over as somebody who reads the log might take them away. */
  const plainly = (text: string) => {
    for (let i = 0; i < 5; i++) text = text.replace(/%([2-7][0-9a-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    return text;
  };

  it("keeps it out in every spelling, also where the address leads nowhere", () => {
    const secret = randomBytes(24).toString("base64url");
    for (const kind of ["uploads", "downloads"])
      for (const [name, spell] of Object.entries(SPELLINGS)) {
        const shown = redactDownloadUrl(redactRequestUrl(spell(kind, secret)));
        expect(shown, `${kind}, ${name}`).toContain("[redacted]");
        expect(plainly(shown), `${kind}, ${name}`).not.toContain(secret);
      }
    // One of each in the same address.
    const both = redactDownloadUrl(redactRequestUrl("/api%2Fdownloads%2Fabc123?next=%2FAPI%2Fuploads%2Fdef456"));
    expect(both).toBe("/api/downloads/[redacted]?next=/API/uploads/[redacted]");
  });

  it("takes no longer for a long address that is all slashes or escapes", () => {
    // Many times longer than a request line can be: reading it again from each slash on would take a minute.
    for (const part of ["/", "/api", "/api//", "%2F", "%25"]) {
      const started = performance.now();
      redactDownloadUrl(redactRequestUrl(part.repeat(300_000)));
      expect(performance.now() - started, part).toBeLessThan(5000);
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

  it("writes neither secret in the log in any spelling", async () => {
    const { logged, lines, origin, up, down } = await loggedServer();
    /** Sends a request line as it is, which an HTTP client might refuse to. */
    const sendRaw = (method: string, target: string) =>
      new Promise<string>((resolve, reject) => {
        let answer = "";
        const socket = net.connect(Number(new URL(origin).port), "127.0.0.1", () => {
          socket.write(`${method} ${target} HTTP/1.1\r\nHost: notes.example.com\r\nConnection: close\r\n\r\n`);
        });
        socket.on("data", (chunk) => (answer += chunk));
        socket.on("error", reject);
        socket.on("close", () => resolve(answer));
      });
    try {
      for (const [kind, pathname, method] of [
        // With this method the address is none for an upload, and its secret isn't used up.
        ["uploads", up, "GET"],
        ["downloads", down, "GET"],
      ] as const) {
        const unlogged: string[] = [];
        for (const [name, spell] of Object.entries(SPELLINGS)) {
          const secret = secretIn(pathname);
          lines.length = 0;
          expect(await sendRaw(method, spell(kind, secret)), name).toMatch(/^HTTP\/1\.1 \d{3} /);
          expect(plainly(lines.join("")), `${kind}, ${name}`).not.toContain(secret);
          const request = lines.find((line) => line.includes('"url":'));
          if (request) expect(request, `${kind}, ${name}`).toContain("[redacted]");
          else unlogged.push(name);
        }
        // What the router can't read as an address is refused without a line. All the others were logged, or this shows nothing.
        const unread = ["a broken escape after it", "another scheme", "another scheme, escaped", "no slash in front", "no slash in front, escaped"];
        expect(unlogged).toEqual([...unread, "a letter as two bytes"]);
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

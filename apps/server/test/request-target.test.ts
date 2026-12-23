import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { tokenRefusal } from "../src/api-tokens.js";
import { attachments, pages, workspaces } from "../src/db/schema.js";
import * as guests from "../src/guests.js";
import { routedPath } from "../src/http.js";
import { ADMIN, Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// What a request's first line names, and what the checks made by path see of it. Sent over a real connection:
// app.inject reads the address itself, and would hand the server a path whatever the line said.

let app: FastifyInstance;
let port: number;
let boris: Client;
let alice: Client;
let gina: Client;
let ws: string;
let page: string;

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  port = (app.server.address() as AddressInfo).port;
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  ws = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
  await boris.put(`/api/workspaces/${ws}/members`, { userId: await alice.id(), role: "editor" });
  page = await boris.createPage(ws, "Projet client");
  // Gina is a guest: she may edit that page, and has no space.
  const { url } = (await boris.post(`/api/pages/${page}/guests`, { email: "gina@example.com", role: "editor" })).json();
  gina = new Client(app);
  const accepted = await gina.post(`/api/invitations/${url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@example.com", password: "gina-password", locale: "en" });
  expect(accepted.json().user.role).toBe("guest");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

/** Sends a request whose first line names `target` exactly as written here. */
function send(method: string, target: string, headers: Record<string, string> = {}, body?: unknown) {
  return new Promise<{ status: number; error: string | undefined; body: string; setCookie: string[] }>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path: target,
        agent: false,
        headers: { ...(payload === undefined ? {} : { "content-type": "application/json", "content-length": String(Buffer.byteLength(payload)) }), ...headers },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let error: string | undefined;
          try {
            error = JSON.parse(text).error;
          } catch {
            // Not JSON.
          }
          resolve({ status: res.statusCode!, error, body: text, setCookie: res.headers["set-cookie"] ?? [] });
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end(payload);
  });
}

const spaces = () => app.db.select({ id: workspaces.id }).from(workspaces).all().length;
const memberToken = async () =>
  (await alice.post("/api/tokens", { name: "Script", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;

describe("a request line that gives a full address", () => {
  it("makes no space for a guest", async () => {
    const before = spaces();
    const res = await send("POST", "http://anything/api/workspaces", { cookie: gina.cookie }, { name: "À moi" });
    expect({ status: res.status, error: res.error, made: spaces() - before }, res.body).toEqual({ status: 400, error: "bad_request_target", made: 0 });
  });

  it("is refused whatever it names", async () => {
    const cookie = gina.cookie;
    const answers = {
      groups: await send("GET", "http://anything/api/groups", { cookie }),
      lookup: await send("GET", "http://anything/api/users/lookup?email=alice@example.com", { cookie }),
      health: await send("GET", "https://anything/api/health"),
    };
    for (const [name, res] of Object.entries(answers)) expect({ name, status: res.status, error: res.error }, res.body).toEqual({ name, status: 400, error: "bad_request_target" });
    // Forms no route matches: refused too, by whichever part of the server reads them first.
    for (const [method, target] of [
      ["GET", "HTTP://ANYTHING/api/health"],
      ["GET", "http://anything"],
      ["OPTIONS", "*"],
    ] as const) {
      const res = await send(method, target, { cookie });
      expect([400, 404], `${method} ${target}: ${res.status} ${res.body}`).toContain(res.status);
    }
  });

  it("does not get past the origin check", async () => {
    const body = { email: ADMIN.email, password: ADMIN.password };
    const res = await send("POST", "http://anything/api/auth/login", { origin: "https://evil.example.com" }, body);
    expect({ status: res.status, error: res.error, setCookie: res.setCookie }, res.body).toEqual({ status: 400, error: "bad_request_target", setCookie: [] });
  });

  it("is refused with a token too", async () => {
    const res = await send("GET", "http://anything/api/auth/me", { authorization: `Bearer ${await memberToken()}` });
    expect({ status: res.status, error: res.error }, res.body).toEqual({ status: 400, error: "bad_request_target" });
  });
});

describe("a request line that gives a path", () => {
  it("is answered as before", async () => {
    const health = await send("GET", "/api/health");
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toEqual({ ok: true });
    expect(await send("POST", "/api/workspaces", { cookie: gina.cookie }, { name: "À moi" })).toMatchObject({ status: 403, error: "guest_forbidden" });
  });

  it('is cut at "#", as the router cuts it', async () => {
    const before = spaces();
    expect(await send("POST", "/api/workspaces#x", { cookie: gina.cookie }, { name: "À moi" })).toMatchObject({ status: 403, error: "guest_forbidden" });
    expect(spaces()).toBe(before);
    expect(await send("GET", "/api/pages/shared#x", { authorization: `Bearer ${await memberToken()}` })).toMatchObject({ status: 403, error: "token_not_allowed" });
  });

  it('keeps an escaped "?" inside an id', async () => {
    const res = await send("GET", `/api/pages/${page}%3F/shares`, { authorization: `Bearer ${await memberToken()}` });
    expect(res).toMatchObject({ status: 403, error: "token_not_allowed" });
  });

  it("is read by the checks as the router reads it", () => {
    expect(routedPath("/api/pages/shared#x")).toBe("/api/pages/shared");
    expect(routedPath("/api/pages/a%2Fb")).toBe("/api/pages/a%2Fb");
    expect(guests.guestRefused("POST", "/api/workspaces#x")).toBe(true);
    const scope = { tokenId: "t", name: "Script", workspaceIds: ["w"], readOnly: false };
    expect(tokenRefusal(scope, "GET", "/api/pages/shared#x")).toBe("not_allowed");
    expect(tokenRefusal(scope, "GET", "/api/pages/ID%3F/shares")).toBe("not_allowed");
  });
});

describe("escaped letters in a path", () => {
  it("do not get past the origin check", async () => {
    const res = await new Client(app).post("/%61pi/auth/login", { email: ADMIN.email, password: ADMIN.password }, { origin: "https://evil.example.com" });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe("bad_origin");
  });

  it("do not open the groups and file imports to a guest", async () => {
    for (const res of [await gina.get("/api/groups"), await gina.get("/api/%67roups"), await gina.post("/api/%69mport/files", {})]) {
      expect(res.statusCode, `${res.raw.req.method} ${res.raw.req.url}`).toBe(403);
      expect(res.json().error).toBe("guest_forbidden");
    }
  });
});

describe("the routes a guest must not reach", () => {
  /** A form with its fields first, then one file, as the app sends them. */
  const form = (fields: Record<string, string>, name: string, content: string) => {
    const boundary = "----whispmind";
    const parts = Object.entries(fields).map(([key, value]) => `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`);
    const file = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\n${content}\r\n--${boundary}--\r\n`;
    return { body: Buffer.from(parts.join("") + file), headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
  };

  it("refuse a guest by themselves, should the list by path ever miss one", async () => {
    const upload = form({}, "note.txt", "hello");
    const file = (await boris.request("POST", `/api/pages/${page}/attachments`, upload.body, upload.headers)).json().attachment.id as string;
    const database = (await boris.post("/api/databases", { workspaceId: ws, parentId: page, title: "Table" })).json().database.id as string;
    const imported = form({ workspaceId: ws, parentId: page }, "notes.md", "# Notes");
    const count = () => ({ spaces: spaces(), pages: app.db.select({ id: pages.id }).from(pages).all().length });
    const before = count();
    // The list switched off: what is left is each route's own check.
    const list = vi.spyOn(guests, "guestRefused").mockReturnValue(false);
    const answers = {
      "make a space": await gina.post("/api/workspaces", { name: "À moi" }),
      "list the groups": await gina.get("/api/groups"),
      "look someone up": await gina.get("/api/users/lookup?email=alice@example.com"),
      "import files": await gina.request("POST", "/api/import/files", imported.body, imported.headers),
      "import images": await gina.post(`/api/databases/${database}/image-imports`, { items: [] }),
      "import covers": await gina.post(`/api/databases/${database}/cover-imports`, { items: [] }),
      "delete a page's file": await gina.delete(`/api/pages/${page}/attachments/${file}`),
      "delete a file": await gina.delete(`/api/attachments/${file}`),
    };
    expect(list).toHaveBeenCalled();
    const seen = Object.fromEntries(Object.entries(answers).map(([name, res]) => [name, `${res.statusCode} ${res.json().error}`]));
    expect(seen).toEqual(Object.fromEntries(Object.keys(answers).map((name) => [name, "403 guest_forbidden"])));
    expect(count()).toEqual(before);
    expect(app.db.select().from(attachments).where(eq(attachments.id, file)).all()).toHaveLength(1);
    // Members are served as before.
    expect((await boris.post("/api/workspaces", { name: "Autre" })).statusCode).toBe(200);
    expect((await boris.get("/api/groups")).statusCode).toBe(200);
  });
});

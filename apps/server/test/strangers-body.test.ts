import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/*
 * How much the server reads of somebody who isn't signed in: a body is in memory as a whole before a route asks who sent it. Over a
 * real connection, as only that sends a body without its length.
 */

let app: FastifyInstance;
let port: number;
let boris: Client;
let page: string;
let bearer: string;

beforeAll(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  port = (app.server.address() as AddressInfo).port;
  boris = await setupAdmin(app);
  const space = await boris.personalWorkspace();
  page = await boris.createPage(space, "Rooms");
  bearer = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [space], readOnly: false, expiresInDays: null })).json().token;
});
afterAll(() => app.close());

const JSON_TYPE = { "content-type": "application/json" };
const long = JSON.stringify({ email: "a@example.com", password: "x", markdown: "x".repeat(300 * 1024) });
const short = JSON.stringify({ email: "a@example.com", password: "x" });

/** The answer to a body sent with its length, or in parts without it; `cut`: the client goes away before the end. */
const send = (path: string, body: string, { headers = {}, chunked = false, cut = false, method = "POST" }: { headers?: Record<string, string>; chunked?: boolean; cut?: boolean; method?: string } = {}) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path, agent: false, headers: { ...JSON_TYPE, ...(chunked ? {} : { "content-length": String(body.length) }), ...headers } }, (res) => {
      let text = "";
      res.on("data", (part: Buffer) => (text += part.toString()));
      res.on("end", () => resolve({ status: res.statusCode!, body: text }));
    });
    req.on("error", reject);
    for (let i = 0; i < body.length; i += 50_000) req.write(body.slice(i, i + 50_000));
    if (cut) setTimeout(() => req.destroy(), 50);
    else req.end();
  });

describe("a long body of somebody who isn't signed in", () => {
  it("isn't read, whatever it is for, with its length or without", async () => {
    for (const chunked of [false, true])
      for (const [method, path] of [["PUT", `/api/pages/${page}/content`], ["POST", "/api/auth/login"], ["POST", "/api/oauth/token"], ["POST", "/api/uploads/nope"], ["POST", "/api/nothing"], ["POST", "/nothing"], ["POST", "/api/scim/v2/nothing"]] as const) {
        const res = await send(path, long, { method, chunked });
        expect([res.status, JSON.parse(res.body).error], `${method} ${path} ${chunked}`).toEqual([401, "unauthorized"]);
      }
  });

  it("is said to be too long where strangers may write", async () => {
    for (const chunked of [false, true])
      for (const path of ["/api/forms/nope", "/api/database-forms/nope", "/api/plugins/map/nope"]) expect((await send(path, long, { chunked })).status, `${path} ${chunked}`).toBe(413);
  });

  it("leaves a short one as it was, also without its length", async () => {
    for (const chunked of [false, true]) {
      expect(JSON.parse((await send("/api/auth/login", short, { chunked })).body).error).toBe("bad_credentials");
      expect((await send("/api/forms/nope", short, { chunked })).status).toBe(404);
    }
  });

  it("ends when they go away in the middle", async () => {
    await expect(send("/api/auth/login", short, { chunked: true, cut: true })).rejects.toThrow();
    expect((await boris.get("/api/health")).statusCode).toBe(200);
  });
});

it("a long body of somebody who is signed in, or has a token, is read", async () => {
  for (const headers of [{ cookie: boris.cookie }, { authorization: `Bearer ${bearer}` }] as Record<string, string>[])
    for (const chunked of [false, true]) expect((await send(`/api/pages/${page}/content`, long, { method: "PUT", headers, chunked })).status).toBe(200);
  const call = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "append_to_page", arguments: { pageId: page, markdown: "y".repeat(300 * 1024) } } });
  const answered = await send("/mcp", call, { headers: { authorization: `Bearer ${bearer}`, accept: "application/json, text/event-stream" } });
  expect([answered.status, JSON.parse(answered.body).result.isError]).toEqual([200, undefined]);
  expect((await send("/mcp", call)).status).toBe(401);
});

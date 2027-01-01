import { createHash, randomBytes } from "node:crypto";
import { createServer, type AddressInfo } from "node:net";
import { auth as newSignIn, Client as NewClient, StreamableHTTPClientTransport as NewTransport, type OAuthClientProvider } from "@modelcontextprotocol/client";
import { auth as oldSignIn } from "@modelcontextprotocol/sdk/client/auth.js";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OutboundOptions } from "../src/net.js";
import { ADMIN, Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { apiTokens, oauthClients } from "../src/db/schema.js";

// Apps that identify themselves by an address: what the server loads from there, for whom, and what it makes of it.

/** What the addresses of example.org answer; any other address is asked for, as always. */
const web = vi.hoisted(() => ({
  asked: [] as { url: string; opts: OutboundOptions }[],
  answer: (_url: string): { status?: number; type?: string; cache?: string; body: string } => ({ body: "" }),
}));
vi.mock("../src/net.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/net.js")>();
  return {
    ...actual,
    outboundRequest: async (target: string | URL, opts: OutboundOptions = {}) => {
      const url = new URL(target);
      web.asked.push({ url: String(target), opts });
      if (!url.hostname.endsWith(".example.org")) return actual.outboundRequest(target, opts);
      const { status = 200, type = "application/json", cache, body } = web.answer(String(target));
      const headers = { "content-type": type, ...(cache ? { "cache-control": cache } : {}) };
      return { status, ok: status === 200, url, headers, body: Buffer.from(body).subarray(0, opts.maxBytes ?? 0) };
    },
  };
});

const APP = "https://app.example.org/oauth/client.json";
const BACK = "https://app.example.org/back";
const verifier = randomBytes(32).toString("base64url");
const codeChallenge = createHash("sha256").update(verifier).digest("base64url");
const says = (more: object = {}) => JSON.stringify({ client_id: APP, client_name: "Agent", redirect_uris: [BACK], token_endpoint_auth_method: "none", ...more });

let app: FastifyInstance;
let boris: Client;
let personal: string;

beforeEach(async () => {
  web.asked = [];
  web.answer = () => ({ body: says() });
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const consent = (who: Client, id = APP, redirect = BACK) => who.get(`/api/oauth/clients?${new URLSearchParams({ client_id: id, redirect_uri: redirect })}`);
const allow = (who: Client, id = APP, redirect = BACK) => who.post("/api/oauth/authorize", { clientId: id, redirectUri: redirect, codeChallenge, workspaceIds: [personal], readOnly: true });
const tokens = (body: Record<string, string>) =>
  app.inject({ method: "POST", url: "/api/oauth/token", headers: { "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams(body).toString() });
const exchange = async (redirectUrl: string, id = APP, redirect = BACK) =>
  tokens({ grant_type: "authorization_code", code: new URL(redirectUrl).searchParams.get("code")!, client_id: id, redirect_uri: redirect, code_verifier: verifier });
const offered = async () => (await app.inject("/.well-known/oauth-authorization-server")).json().client_id_metadata_document_supported as boolean;

describe("an app at an address", () => {
  it("is connected without being registered, and its document is loaded once", async () => {
    expect(await offered()).toBe(true);
    const asked = await consent(boris);
    expect(asked.statusCode, asked.body).toBe(200);
    expect(asked.json()).toEqual({ name: "Agent", redirectHost: "app.example.org", issuer: "http://localhost:3000", appHost: "app.example.org", ownComputer: false });
    // Only looked at: nothing is kept of it yet.
    expect(app.db.select().from(oauthClients).all()).toEqual([]);
    const allowed = await allow(boris);
    expect(allowed.statusCode, allowed.body).toBe(200);
    const first = (await exchange(allowed.json().redirectUrl)).json();
    expect(first).toMatchObject({ token_type: "Bearer", scope: "read" });
    const next = await tokens({ grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: APP });
    expect(next.statusCode, next.body).toBe(200);
    expect(app.db.select().from(apiTokens).all()).toMatchObject([{ name: "Agent", clientId: APP, readOnly: true }]);
    expect(web.asked.map((one) => one.url)).toEqual([APP]);
    // Little of it, soon, and from nowhere else.
    const { opts } = web.asked[0]!;
    expect(opts.allowPrivate ?? false).toBe(false);
    expect(opts.maxRedirects ?? 0).toBe(0);
    expect(opts.maxBytes).toBeLessThanOrEqual(16 * 1024);
    expect(opts.timeoutMs).toBeLessThanOrEqual(5_000);
  });

  it("comes back after any time, and may have another name by then", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    expect((await allow(boris)).statusCode).toBe(200);
    // Registering forgets the apps that aren't connected, this one too.
    vi.setSystemTime(Date.now() + 200 * 86_400_000);
    await app.inject({ method: "POST", url: "/api/oauth/register", payload: { client_name: "Other", redirect_uris: [BACK] } });
    boris = new Client(app);
    expect((await boris.post("/api/auth/login", ADMIN)).statusCode).toBe(200);
    web.answer = () => ({ body: says({ client_name: "Agent 2" }) });
    // The name is the app's own word, and may be that of another one: whose address it is stands beside it where the connections are listed.
    expect((await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal], readOnly: true, expiresInDays: null })).statusCode).toBe(200);
    const allowed = await allow(boris);
    expect(allowed.statusCode, allowed.body).toBe(200);
    expect((await exchange(allowed.json().redirectUrl)).statusCode).toBe(200);
    expect(app.db.select().from(oauthClients).where(eq(oauthClients.id, APP)).get()).toMatchObject({ name: "Agent 2" });
    const listed = (await boris.get("/api/tokens")).json().tokens as { name: string; appHost?: string }[];
    expect(listed.map(({ name, appHost }) => `${name} ${appHost}`).sort()).toEqual(["Agent 2 app.example.org", "Agent undefined"]);
  });

  it("is shown by its name without signs that hide or turn something", async () => {
    web.answer = () => ({ body: says({ client_name: "\u202e Cl\u200baude\u2066\u0000\n" }) });
    expect((await consent(boris)).json().name).toBe("Claude");
    const registered = await app.inject({ method: "POST", url: "/api/oauth/register", payload: { client_name: "\u202eedu\u200balC", redirect_uris: [BACK] } });
    expect(registered.json().client_name).toBe("edualC");
    // Nothing else in it is no name.
    web.answer = () => ({ body: says({ client_id: `${APP}?2`, client_name: "\u200b\u202e " }) });
    expect((await consent(boris, `${APP}?2`)).json().error).toBe("app_document");
  });

  it("on the person's own computer is told apart, on whatever port it listens", async () => {
    web.answer = () => ({ body: says({ redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"] }) });
    expect((await consent(boris, APP, "http://localhost:51234/callback")).json()).toMatchObject({ redirectHost: "localhost:51234", appHost: "app.example.org", ownComputer: true });
    expect((await consent(boris, APP, "http://localhost:51234/other")).statusCode).toBe(404);
    expect((await allow(boris, APP, "http://127.0.0.1:4000/callback")).statusCode).toBe(200);
  });

  it("is sent back only where its document says, and never to a script", async () => {
    for (const bad of ["javascript:alert(1)//", "http://app.example.org/back", "app://back"]) {
      web.answer = () => ({ body: says({ client_id: `${APP}?${encodeURIComponent(bad)}`, redirect_uris: [BACK, bad] }) });
      const id = `${APP}?${encodeURIComponent(bad)}`;
      expect((await consent(boris, id, bad)).statusCode, bad).toBe(404);
      expect((await allow(boris, id, bad)).statusCode, bad).toBe(404);
      expect((await consent(boris, id)).statusCode, bad).toBe(200);
    }
    web.answer = () => ({ body: says() });
    expect((await consent(boris, APP, "https://elsewhere.example.org/back")).statusCode).toBe(404);
  });
});

describe("a document", () => {
  it.each([
    ["is about another address", { body: says({ client_id: "https://app.example.org/other.json" }) }],
    ["names no app", { body: says({ client_name: " " }) }],
    ["names no address to go back to", { body: says({ redirect_uris: [] }) }],
    ["holds a secret", { body: says({ client_secret: "x" }) }],
    ["wants a secret", { body: says({ token_endpoint_auth_method: "client_secret_basic" }) }],
    ["is no JSON", { body: "<html>" }],
    ["isn't served as JSON", { type: "text/plain", body: says() }],
    ["is too large", { body: says({ more: "x".repeat(20_000) }) }],
    ["leads elsewhere", { status: 302, body: says() }],
    ["isn't there", { status: 404, body: says() }],
  ])("that %s is refused and not kept", async (_, answer) => {
    web.answer = () => answer;
    const refused = await consent(boris);
    expect([refused.statusCode, refused.json().error]).toEqual([400, "app_document"]);
    expect(refused.json().message).toContain("app.example.org");
    expect((await allow(boris)).statusCode).toBe(400);
    expect(web.asked).toHaveLength(2);
    expect(app.db.select().from(oauthClients).all()).toEqual([]);
  });

  it("is kept as long as its server says, within limits", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const minutes = (n: number) => vi.setSystemTime(Date.now() + n * 60_000);
    const loads = async () => ((await consent(boris)).statusCode, web.asked.length);
    for (const [cache, holds, over] of [["no-store, max-age=86400", 4, 2], ["max-age=0", 4, 2], ["public, max-age=7200", 119, 2], ["max-age=999999999", 23 * 60, 61], [undefined, 59, 2]] as const) {
      web.asked = [];
      web.answer = () => ({ body: says(), cache });
      expect(await loads(), cache).toBe(1);
      minutes(holds);
      expect(await loads(), cache).toBe(1);
      minutes(over);
      expect(await loads(), cache).toBe(2);
      minutes(25 * 60);
    }
  });
});

describe("the server", () => {
  it("loads nothing for a stranger, a guest or a token", async () => {
    const stranger = new Client(app);
    expect((await consent(stranger)).statusCode).toBe(401);
    expect((await allow(stranger)).statusCode).toBe(401);
    expect((await tokens({ grant_type: "authorization_code", code: "x", client_id: APP, redirect_uri: BACK, code_verifier: verifier })).json().error).toBe("invalid_grant");
    expect((await tokens({ grant_type: "refresh_token", refresh_token: "x", client_id: APP })).json().error).toBe("invalid_grant");
    const bearer = (await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal], readOnly: false, expiresInDays: null })).json().token as string;
    const url = `/api/oauth/clients?${new URLSearchParams({ client_id: APP, redirect_uri: BACK })}`;
    expect((await app.inject({ url, headers: { authorization: `Bearer ${bearer}` } })).statusCode).toBe(403);
    expect(web.asked).toEqual([]);
  });

  it("asks no private address, nor one written in a way that hides where it leads", async () => {
    for (const host of ["127.0.0.1", "localhost", "[::1]", "169.254.169.254", "192.168.1.10", "10.0.0.1"]) {
      const refused = await consent(boris, `https://${host}/app.json`);
      expect([refused.statusCode, refused.json().error], host).toEqual([400, "app_document"]);
    }
    web.asked = [];
    for (const id of ["http://app.example.org/app.json", "https://app.example.org", "https://app.example.org/", "https://app.example.org:8443/app.json", "https://me:secret@app.example.org/app.json", "https://app.example.org/app.json#x", "https://app.example.org/a/../app.json", "https://APP.example.org/app.json", "https://"])
      expect((await consent(boris, id)).statusCode, id).toBe(404);
    expect(web.asked).toEqual([]);
  });

  it("loads only a few for each person", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "password-alice" });
    const id = (n: number) => `https://app.example.org/${n}.json`;
    web.answer = (url) => ({ body: says({ client_id: url }) });
    const statuses = [];
    for (let n = 0; n < 12; n++) statuses.push((await consent(boris, id(n))).statusCode);
    expect(statuses).toEqual([...Array<number>(10).fill(200), 429, 429]);
    // What is there already costs nothing, and somebody else has their own.
    expect((await consent(boris, id(0))).statusCode).toBe(200);
    expect((await consent(alice, id(11))).statusCode).toBe(200);
  });

  it("stops offering it for an hour once a document couldn't be read, so that apps register instead", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    web.answer = () => {
      throw new Error("getaddrinfo EAI_AGAIN app.example.org");
    };
    expect((await consent(boris)).json().error).toBe("app_document");
    expect(await offered()).toBe(false);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect(await offered()).toBe(true);
    expect((await consent(boris)).statusCode).toBe(400);
    expect(await offered()).toBe(false);
    // One that could be read shows that it works again.
    web.answer = () => ({ body: says() });
    expect((await consent(boris)).statusCode).toBe(200);
    expect(await offered()).toBe(true);
  });

  it("loads none once an administrator turned it off; the apps that are connected stay so", async () => {
    const connected = (await exchange((await allow(boris)).json().redirectUrl)).json();
    web.asked = [];
    expect((await boris.put("/api/admin/settings", { appDocuments: false })).json().settings).toMatchObject({ appDocuments: false });
    expect(await offered()).toBe(false);
    // Also the one it knows, from the connection there is.
    expect((await consent(boris)).statusCode).toBe(404);
    expect((await allow(boris)).statusCode).toBe(404);
    expect(web.asked).toEqual([]);
    expect((await tokens({ grant_type: "refresh_token", refresh_token: connected.refresh_token, client_id: APP })).statusCode).toBe(200);
  });
});

/** A port that nothing listens on: the address of the server has to be known before it is started. */
const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

describe.each([
  ["of today", newSignIn],
  ["before it", oldSignIn as unknown as typeof newSignIn],
])("the sign-in of the protocol's library, the one %s,", (_, signIn) => {
  it("comes with the app's address where the server offers it, and registers the app where it doesn't", async () => {
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    const served = await makeApp(undefined, { APP_URL: base });
    try {
      const owner = await setupAdmin(served);
      await served.listen({ port, host: "127.0.0.1" });
      const space = await owner.personalWorkspace();
      for (const appDocuments of [true, false]) {
        expect((await owner.put("/api/admin/settings", { appDocuments })).statusCode).toBe(200);
        const has: { client?: any; tokens?: any; verifier?: string; sentTo?: URL } = {};
        const agent: OAuthClientProvider = {
          redirectUrl: BACK,
          clientMetadataUrl: APP,
          clientMetadata: { client_name: "Agent", redirect_uris: [BACK], token_endpoint_auth_method: "none" },
          clientInformation: () => has.client,
          saveClientInformation: (client) => void (has.client = client),
          tokens: () => has.tokens,
          saveTokens: (given) => void (has.tokens = given),
          redirectToAuthorization: (url) => void (has.sentTo = url),
          saveCodeVerifier: (secret) => void (has.verifier = secret),
          codeVerifier: () => has.verifier!,
        };
        expect(await signIn(agent, { serverUrl: `${base}/mcp` })).toBe("REDIRECT");
        const asks = has.sentTo!.searchParams;
        if (appDocuments) expect(asks.get("client_id")).toBe(APP);
        else expect(asks.get("client_id")).toMatch(/^[0-9a-f-]{36}$/);
        // The person allows it on the page that it leads to.
        const allowed = await owner.post("/api/oauth/authorize", { clientId: asks.get("client_id"), redirectUri: asks.get("redirect_uri"), codeChallenge: asks.get("code_challenge"), workspaceIds: [space], readOnly: true });
        const back = new URL(allowed.json().redirectUrl).searchParams;
        expect(await signIn(agent, { serverUrl: `${base}/mcp`, authorizationCode: back.get("code")!, iss: back.get("iss")! } as Parameters<typeof newSignIn>[1])).toBe("AUTHORIZED");
        const client = new NewClient({ name: "Agent", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
        await client.connect(new NewTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${has.tokens.access_token}` } } }));
        expect((await client.listTools()).tools).toHaveLength(27);
        await client.close();
      }
    } finally {
      await served.close();
    }
  });
});

import { Client as NewClient } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport as NewTransport } from "@modelcontextprotocol/client";
import { Client as OldClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as OldTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeApp, setupAdmin, type Client } from "./helpers.js";
import { MCP_MAX_BYTES, MCP_MAX_ELEMENTS } from "../src/mcp.js";

// The MCP server speaks version 2026-07-28 of the protocol, without a handshake, and the ones before it, at the same address.

const NEW = "2026-07-28";
const OLD = ["2024-10-07", "2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];

let app: FastifyInstance;
let boris: Client;
let personal: string;
let address: URL;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  address = new URL("/mcp", await app.listen({ port: 0, host: "127.0.0.1" }));
});
afterEach(() => app.close());

const token = async (readOnly: boolean) => (await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal], readOnly, expiresInDays: null })).json().token as string;
const bearer = (value: string) => ({ authorization: `Bearer ${value}` });

/** The requests a client made: what it asked for, and with which version in the header. */
type Sent = { method?: string; version: string | null };
/** A fetch that notes the requests, and may change them before they are sent. */
const noting = (sent: Sent[], change = (message: any) => message) => async (url: string | URL, init?: RequestInit) => {
  const message = typeof init?.body === "string" ? change(JSON.parse(init.body)) : undefined;
  sent.push({ method: message?.method, version: new Headers(init?.headers).get("mcp-protocol-version") });
  return fetch(url, { ...init, ...(message ? { body: JSON.stringify(message) } : {}) });
};

async function newClient(value: string, sent: Sent[] = [], mode: "auto" | "legacy" = "auto") {
  const client = new NewClient({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode } });
  await client.connect(new NewTransport(address, { requestInit: { headers: bearer(value) }, fetch: noting(sent) }));
  return client;
}
async function oldClient(value: string, sent: Sent[] = [], version = OLD.at(-1)!) {
  const client = new OldClient({ name: "test", version: "1.0.0" });
  const opening = (message: any) => (message.method === "initialize" ? { ...message, params: { ...message.params, protocolVersion: version } } : message);
  await client.connect(new OldTransport(address, { requestInit: { headers: bearer(value) }, fetch: noting(sent, opening) }));
  return client;
}

/** A request as a client without any library sends it. */
async function post(value: string | null, message: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(address, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(value ? bearer(value) : {}), ...headers },
    body: JSON.stringify(message),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: () => JSON.parse(text) };
}
const old = (method: string, params: object = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
/** The same as the newer version wants it: each request says which version it is, and who asks. */
const now = (method: string, params: object = {}, version = NEW) =>
  old(method, { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": { name: "test", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} } });
const says = (method: string, name?: string, version = NEW) => ({ "mcp-protocol-version": version, "mcp-method": method, ...(name ? { "mcp-name": name } : {}) });

describe("clients of the older versions", () => {
  it.each(OLD)("are served when they open with %s", async (version) => {
    const sent: Sent[] = [];
    const client = await oldClient(await token(false), sent, version);
    expect(client.getServerVersion()).toMatchObject({ name: "whispmind" });
    expect((await client.listTools()).tools).toHaveLength(90);
    const made = (await client.callTool({ name: "create_page", arguments: { spaceId: personal, title: "Rooms" } })) as { content: { text: string }[] };
    const { id } = JSON.parse(made.content[0]!.text) as { id: string };
    const read = (await client.callTool({ name: "read_page", arguments: { pageId: id } })) as { content: { text: string }[] };
    expect(read.content[0]!.text).toContain("Rooms");
    // The version they agreed on goes with each request after the handshake.
    expect(sent.filter((one) => one.method === "tools/call").map((one) => one.version)).toEqual([version, version]);
    await client.close();
  });

  it("are answered in plain JSON, with or without the handshake", async () => {
    const value = await token(true);
    for (const message of [old("tools/list"), old("tools/call", { name: "whoami", arguments: {} }), old("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } })]) {
      const res = await post(value, message);
      expect([res.status, res.headers.get("content-type"), res.headers.get("mcp-session-id")]).toEqual([200, "application/json", null]);
      // What only the newer version has.
      for (const key of ["resultType", "ttlMs", "cacheScope", "_meta"]) expect(res.json().result, key).not.toHaveProperty(key);
    }
  });

  it("get the handshake also when they ask for a version that has none", async () => {
    const opening = old("initialize", { protocolVersion: NEW, capabilities: {}, clientInfo: { name: "x", version: "1" } });
    for (const headers of [{}, { "mcp-protocol-version": NEW }] as Record<string, string>[]) {
      const res = await post(await token(true), opening, headers);
      expect(res.status).toBe(200);
      expect(res.json().result).toMatchObject({ protocolVersion: "2025-11-25", capabilities: { tools: {} } });
    }
  });

  it("read a tool they don't have as a refusal, with every reason on a line of its own", async () => {
    const client = await oldClient(await token(true));
    expect(await client.callTool({ name: "create_page", arguments: { title: "x" } })).toMatchObject({ isError: true, content: [{ type: "text", text: "Tool create_page not found" }] });
    const { content } = (await client.callTool({ name: "read_page", arguments: { pageId: 3, include: ["x"], colour: "red" } })) as { content: { text: string }[] };
    expect(content[0]!.text.split("\n")).toEqual([expect.stringMatching(/ at pageId$/), expect.stringMatching(/ at include\[0\]$/), expect.stringContaining("Unknown argument colour (known here: pageId")]);
  });
});

describe("clients of version 2026-07-28", () => {
  it("are served without a handshake, by a library that can do both", async () => {
    const sent: Sent[] = [];
    const client = await newClient(await token(false), sent);
    expect(client.getServerVersion()).toMatchObject({ name: "whispmind" });
    expect(client.getInstructions()).toContain("Search first");
    expect((await client.listTools()).tools).toHaveLength(90);
    const made = (await client.callTool({ name: "create_page", arguments: { spaceId: personal, title: "Rooms" } })) as { content: { text: string }[] };
    expect(JSON.parse(made.content[0]!.text)).toMatchObject({ created: true });
    expect(sent.map((one) => one.method)).toEqual(["server/discover", "tools/list", "tools/call"]);
    expect(new Set(sent.map((one) => one.version))).toEqual(new Set([NEW]));
    // The same library, told to stay with the handshake.
    const still: Sent[] = [];
    await newClient(await token(false), still, "legacy");
    expect(still[0]!.method).toBe("initialize");
  });

  it("get the tools that the older ones get, by what the token may do", async () => {
    for (const readOnly of [true, false]) {
      const value = await token(readOnly);
      const shape = (tools: object[]) => tools.map((tool) => JSON.parse(JSON.stringify(tool, (key, part: unknown) => (key === "$schema" ? undefined : part))));
      const [before, after] = [await oldClient(value), await newClient(value)];
      expect(shape((await after.listTools()).tools)).toEqual(shape((await before.listTools()).tools));
      // Only newer ones are asked anything (mcp-ask.test.ts), and are told so.
      expect(after.getInstructions()!.replace(/^Before something that can't be undone.*\n\n/m, "")).toBe(before.getInstructions());
      expect(after.getInstructions() === before.getInstructions()).toBe(readOnly);
    }
    // Each in the dialect it knows: the newer version says that one without a name is the draft of 2020.
    const value = await token(true);
    const dialect = (res: Awaited<ReturnType<typeof post>>) => res.json().result.tools[0].inputSchema.$schema;
    expect(dialect(await post(value, old("tools/list")))).toBe("http://json-schema.org/draft-07/schema#");
    expect(dialect(await post(value, now("tools/list"), says("tools/list")))).toBeUndefined();
  });

  it("are told how long a list holds, and that it is theirs alone", async () => {
    const value = await token(true);
    for (const method of ["server/discover", "tools/list"]) {
      const res = await post(value, now(method), says(method));
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/json");
      expect(res.json().result).toMatchObject({ resultType: "complete", ttlMs: 300_000, cacheScope: "private" });
    }
    expect((await post(value, now("server/discover"), says("server/discover"))).json().result).toMatchObject({ supportedVersions: [NEW], capabilities: { tools: { listChanged: false } } });
    expect((await post(value, now("tools/call", { name: "whoami", arguments: {} }), says("tools/call", "whoami"))).json().result).toMatchObject({ resultType: "complete", content: [{ type: "text" }] });
  });

  it("are told by the status what is wrong with a request", async () => {
    const value = await token(true);
    const wrong = async (message: unknown, headers: Record<string, string>) => {
      const res = await post(value, message, headers);
      return [res.status, res.json().error.code];
    };
    expect(await wrong(now("tasks/list"), says("tasks/list"))).toEqual([404, -32601]);
    // The header says another tool than the body: whoever stands between would have let another one through.
    expect(await wrong(now("tools/call", { name: "whoami", arguments: {} }), says("tools/call", "search"))).toEqual([400, -32020]);
    expect(await wrong(now("tools/list"), { "mcp-protocol-version": NEW })).toEqual([400, -32020]);
    expect(await wrong(old("tools/list"), says("tools/list"))).toEqual([400, -32602]);
    expect(await wrong([now("tools/list")], says("tools/list"))).toEqual([400, -32600]);
    const unknown = await post(value, now("tools/list", {}, "2031-01-01"), says("tools/list", undefined, "2031-01-01"));
    expect([unknown.status, unknown.json().error]).toEqual([400, expect.objectContaining({ code: -32022, data: { supported: [NEW], requested: "2031-01-01" } })]);
  });

  it("have the same limits and no more rights", async () => {
    const value = await token(true);
    // Refused before it is read.
    expect((await post(null, now("tools/list"), says("tools/list"))).status).toBe(401);
    expect((await post("nt_nope", "a".repeat(MCP_MAX_BYTES), says("tools/list"))).status).toBe(401);
    expect((await post(value, "a".repeat(MCP_MAX_BYTES), says("tools/list"))).status).toBe(413);
    const many = Object.fromEntries(Array.from({ length: MCP_MAX_ELEMENTS }, (_, i) => [`k${i}`, 0]));
    const large = await post(value, now("tools/call", { name: "query_database", arguments: many }), says("tools/call", "query_database"));
    expect(large.status).toBe(200);
    expect(large.json().result).toMatchObject({ resultType: "complete", isError: true, structuredContent: { error: "too_many_elements", maxElements: MCP_MAX_ELEMENTS } });
    // A tool it doesn't have is an error of the protocol, as this version wants it.
    const writing = await post(value, now("tools/call", { name: "create_page", arguments: { title: "x" } }), says("tools/call", "create_page"));
    expect(writing.json().error).toMatchObject({ code: -32602, message: "Tool create_page not found" });
    // What is out of reach stays a refusal that agents get to read.
    const team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const away = await post(value, now("tools/call", { name: "list_pages", arguments: { spaceId: team } }), says("tools/call", "list_pages"));
    expect(away.json().result).toMatchObject({ isError: true });
  });

  it("can't hold a connection open to wait for changes, as none are told", async () => {
    const listen = now("subscriptions/listen", { notifications: { toolsListChanged: true } });
    const res = await post(await token(true), listen, says("subscriptions/listen"));
    expect(res.status).toBe(200);
    expect(res.text).toContain('"notifications":{}');
  });
});

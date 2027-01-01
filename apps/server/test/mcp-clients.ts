import { createHash, randomBytes } from "node:crypto";
import { Client as NewClient, StreamableHTTPClientTransport as NewTransport } from "@modelcontextprotocol/client";
import { Client as OldClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as OldTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { FastifyInstance } from "fastify";
import type { Client as Person } from "./helpers.js";

// The MCP server as its clients see it: by the two libraries they are built with, and by none.

const info = { name: "test", version: "1.0.0" };
const sending = (token: string, fetch?: typeof globalThis.fetch) => ({ requestInit: { headers: { authorization: `Bearer ${token}` } }, ...(fetch ? { fetch } : {}) });
export type Fetch = typeof globalThis.fetch;

/** What a tool answered, as both libraries give it. */
export interface Said {
  refused: boolean;
  text: string;
  structured?: any;
}
const said = (result: unknown): Said => {
  const { isError, content, structuredContent } = result as { isError?: boolean; content: { text: string }[]; structuredContent?: unknown };
  return { refused: isError ?? false, text: content[0]!.text, ...(structuredContent === undefined ? {} : { structured: structuredContent }) };
};

/** A client of a version with a handshake (SDK 1.x). */
export async function oldClient(base: string, token: string, fetch?: Fetch) {
  const client = new OldClient(info);
  await client.connect(new OldTransport(new URL("/mcp", base), sending(token, fetch) as never));
  return { client, ask: async (name: string, args: object = {}) => said(await client.callTool({ name, arguments: args as Record<string, unknown> })) };
}

/** A client of version 2026-07-28. With `answer`, it can show a question: `asked` are those it was given. */
export async function newClient(base: string, token: string, answer?: (question: string) => Promise<object> | object, fetch?: Fetch) {
  const client = new NewClient(info, { versionNegotiation: { mode: "auto" }, ...(answer ? { capabilities: { elicitation: { form: {} } } } : {}) });
  const asked: string[] = [];
  if (answer)
    client.setRequestHandler("elicitation/create", async ({ params }) => {
      asked.push(params.message);
      return (await answer(params.message)) as { action: "accept" | "decline" | "cancel" };
    });
  await client.connect(new NewTransport(new URL("/mcp", base), sending(token, fetch) as never));
  return { client, asked, ask: async (name: string, args: object = {}) => said(await client.callTool({ name, arguments: args as Record<string, unknown> })) };
}

/** A client of each of the two, of which the tests need only what they have in common. */
export const bothClients = async (base: string, token: string) => [
  { version: "2025-11-25", ...(await oldClient(base, token)) },
  { version: "2026-07-28", ...(await newClient(base, token)) },
];

/** One request without any library. With a version of 2026 each says by itself who asks, and what the client can do. */
export async function rawRequest(app: FastifyInstance, token: string, method: string, params: Record<string, unknown> = {}, { version, can = {} }: { version?: string; can?: object } = {}) {
  const modern = version !== undefined && version >= "2026";
  const res = await app.inject({
    method: "POST",
    url: "/mcp",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      ...(version ? { "mcp-protocol-version": version } : {}),
      ...(modern ? { "mcp-method": method, ...(typeof (params.name ?? params.uri) === "string" ? { "mcp-name": String(params.name ?? params.uri) } : {}) } : {}),
    },
    payload: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method,
      params: modern
        ? { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": info, "io.modelcontextprotocol/clientCapabilities": can } }
        : params,
    }),
  });
  return res.json() as { result?: any; error?: { code: number; message: string; data?: unknown } };
}

/** The token of an app that a person allowed, which was sent back to this address. */
export async function appToken(app: FastifyInstance, person: Person, redirectUri: string, workspaceIds: string[], readOnly = true) {
  const clientId = (await app.inject({ method: "POST", url: "/api/oauth/register", payload: { client_name: "App", redirect_uris: [redirectUri] } })).json().client_id as string;
  const verifier = randomBytes(32).toString("base64url");
  const allowed = await person.post("/api/oauth/authorize", { clientId, redirectUri, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), workspaceIds, readOnly });
  const code = new URL(allowed.json().redirectUrl).searchParams.get("code")!;
  const res = await app.inject({
    method: "POST",
    url: "/api/oauth/token",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams({ grant_type: "authorization_code", client_id: clientId, redirect_uri: redirectUri, code, code_verifier: verifier }).toString(),
  });
  return res.json().access_token as string;
}

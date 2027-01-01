import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as OldClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as OldTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client as NewClient, StreamableHTTPClientTransport as NewTransport } from "@modelcontextprotocol/client";
import { TOOL_GROUPS, type ToolGroup } from "@whispmind/shared";
import { GROUP_TOOLS, TOOLS_OF_ALL } from "../src/mcp-groups.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Which tools an agent is offered, chosen for each connection: no limit of what its token may do.

let app: FastifyInstance;
let boris: Client;
let personal: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

const make = async (more: object = {}) => {
  const res = await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal], readOnly: false, expiresInDays: null, ...more });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as { token: string; apiToken: { id: string; toolGroups: ToolGroup[] | null } };
};
async function connect(token: string, modern = false) {
  const requestInit = { headers: { authorization: `Bearer ${token}` } };
  const client = modern ? new NewClient({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } }) : new OldClient({ name: "test", version: "1.0.0" });
  await (client as OldClient).connect(new (modern ? NewTransport : OldTransport)(new URL(`${base}/mcp`), { requestInit }) as OldTransport);
  const call = async (name: string, args: object = {}) => {
    const { isError, content } = (await (client as OldClient).callTool({ name, arguments: args as Record<string, unknown> })) as { isError?: boolean; content: { text: string }[] };
    return { refused: isError ?? false, text: content[0]!.text };
  };
  return { client: client as OldClient, call, names: async () => (await (client as OldClient).listTools()).tools.map((tool) => tool.name) };
}

it("puts every tool into a group, or gives it to all", async () => {
  await boris.put("/api/admin/settings", { imageImports: true });
  const grouped = new Set([...Object.values(GROUP_TOOLS).flat(), ...TOOLS_OF_ALL]);
  // A tool that is missing here is offered to every connection: say in mcp-groups.ts what it is for.
  expect((await (await connect((await make()).token)).names()).sort()).toEqual([...grouped].sort());
  for (const tools of Object.values(GROUP_TOOLS)) expect(tools.filter((tool) => TOOLS_OF_ALL.includes(tool))).toEqual([]);
});

describe("a connection with some of the groups", () => {
  it("gets the tools of these, and is told of the others", async () => {
    const { token, apiToken } = await make({ toolGroups: ["pages"] });
    expect(apiToken.toolGroups).toEqual(["pages"]);
    for (const modern of [false, true]) {
      const { client, call, names } = await connect(token, modern);
      expect((await names()).sort()).toEqual([...TOOLS_OF_ALL, ...GROUP_TOOLS.pages].sort());
      const { refused, text } = await call("create_database", { spaceId: personal, title: "Rooms" });
      expect(refused).toBe(true);
      expect(text).toMatch(/^create_database isn't offered to this connection: its group of tools is off \("Building databases"\)\. Nothing was done\. .*My account › API tokens/);
      expect((await call("list_database_views", { databaseId: "x" })).text).toContain('("Building databases", "Dashboards", "Routines")');
      expect(JSON.parse((await call("list_databases")).text)).toEqual([]);
      expect(JSON.parse((await call("whoami")).text).connection).toMatchObject({ readOnly: false, toolsOff: ["databases", "dashboards", "routines", "bulk"] });
      // What it is told at first names none that it doesn't get.
      const instructions = client.getInstructions()!;
      expect(instructions).toContain('Not offered to this connection are the tools for: "Building databases", "Dashboards", "Routines", "Bulk and exchange".');
      const offered = new Set(await names());
      for (const [name] of instructions.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)) expect(offered.has(name), name).toBe(true);
      expect(instructions).toContain("create_page");
      await client.close();
    }
  });

  it("has all that is asked for every day with the first one", async () => {
    const { client, call, names } = await connect((await make({ toolGroups: ["pages"] })).token);
    // "Set these 40 to done" and "remove the cancelled ones" are no calls of one row after the other.
    expect(await names()).toEqual(expect.arrayContaining(["add_database_rows", "update_database_rows", "trash_page", "check_todo"]));
    const instructions = client.getInstructions()!;
    expect(instructions).toContain("Many rows at once: add_database_rows, update_database_rows.");
    expect(instructions).not.toContain("upsert_database_rows");
    expect((await call("import_database", { databaseId: "x", csv: "A\n1" })).text).toContain('its group of tools is off ("Bulk and exchange")');
    expect((await call("set_template_schedule", { templateId: "x", rule: null })).text).toContain('("Routines")');
    expect((await call("set_database_structure", { databaseId: "x", subItems: true })).text).toContain('("Building databases")');
  });

  it("can do over REST what it always could", async () => {
    const { token } = await make({ toolGroups: ["pages"] });
    const res = await app.inject({ method: "POST", url: "/api/databases", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, payload: JSON.stringify({ workspaceId: personal, parentId: null, title: "Rooms" }) });
    expect(res.statusCode, res.body).toBe(200);
  });

  it("is given a list that is much shorter", async () => {
    const size = async (groups: ToolGroup[]) => JSON.stringify((await (await connect((await make({ toolGroups: groups })).token)).client.listTools()).tools).length;
    for (const group of TOOL_GROUPS) expect(await size([group]), group).toBeLessThan(62_000);
  });
});

it("leaves all tools to connections that chose none, and to those that only read", async () => {
  const all = await make();
  expect(all.apiToken.toolGroups).toBeNull();
  // All of them are all, those of a later version too.
  expect((await make({ toolGroups: [...TOOL_GROUPS].reverse() })).apiToken.toolGroups).toBeNull();
  expect((await make({ toolGroups: ["bulk", "pages", "pages"] })).apiToken.toolGroups).toEqual(["pages", "bulk"]);
  const reader = await make({ readOnly: true, toolGroups: ["pages"] });
  expect(reader.apiToken.toolGroups).toBeNull();
  const { names, call, client } = await connect(reader.token);
  expect(await names()).toContain("list_dashboard_widgets");
  expect(JSON.parse((await call("whoami")).text).connection).not.toHaveProperty("toolsOff");
  expect(client.getInstructions()).not.toContain("Not offered");
  for (const toolGroups of [[], ["nope"], "pages"]) expect((await boris.post("/api/tokens", { name: "x", workspaceIds: [personal], readOnly: false, expiresInDays: null, toolGroups })).statusCode).toBe(400);
});

it("lets the person change the groups of a connection, and nobody else", async () => {
  const { token, apiToken } = await make({ toolGroups: ["pages"] });
  const { names, call } = await connect(token);
  expect(await names()).not.toContain("create_dashboard_widget");
  const res = await boris.request("PATCH", `/api/tokens/${apiToken.id}`, { toolGroups: ["dashboards", "pages"] });
  expect(res.json().apiToken).toMatchObject({ id: apiToken.id, toolGroups: ["pages", "dashboards"], readOnly: false });
  // With the next request.
  expect(await names()).toContain("create_dashboard_widget");
  expect(JSON.parse((await call("whoami")).text).connection.toolsOff).toEqual(["databases", "routines", "bulk"]);
  expect((await boris.request("PATCH", `/api/tokens/${apiToken.id}`, { toolGroups: null })).json().apiToken.toolGroups).toBeNull();

  const mia = await inviteUser(app, boris, { name: "Mia", email: "mia@example.com", password: "password-of-mia" });
  expect((await mia.request("PATCH", `/api/tokens/${apiToken.id}`, { toolGroups: ["pages"] })).statusCode).toBe(404);
  // Nor anything else of it, nor with the token itself.
  expect((await boris.request("PATCH", `/api/tokens/${apiToken.id}`, { toolGroups: null, readOnly: false })).statusCode).toBe(400);
  const own = await app.inject({ method: "PATCH", url: `/api/tokens/${apiToken.id}`, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, payload: '{"toolGroups":["pages"]}' });
  expect(own.statusCode).toBe(403);
  expect((await boris.get("/api/tokens")).json().tokens[0].toolGroups).toBeNull();
  const reader = await make({ readOnly: true });
  expect((await boris.request("PATCH", `/api/tokens/${reader.apiToken.id}`, { toolGroups: ["pages"] })).json().apiToken.toolGroups).toBeNull();
});

it("keeps what was chosen on the page where an app is allowed", async () => {
  const redirectUri = "https://app.example.com/callback";
  const clientId = (await app.inject({ method: "POST", url: "/api/oauth/register", payload: { client_name: "Agent", redirect_uris: [redirectUri] } })).json().client_id as string;
  const verifier = randomBytes(32).toString("base64url");
  const allow = (more: object) => boris.post("/api/oauth/authorize", { clientId, redirectUri, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), workspaceIds: [personal], readOnly: false, ...more });
  const exchange = async (form: Record<string, string>) =>
    (await app.inject({ method: "POST", url: "/api/oauth/token", headers: { "content-type": "application/x-www-form-urlencoded" }, payload: new URLSearchParams({ client_id: clientId, ...form }).toString() })).json() as { access_token: string; refresh_token: string };
  const codeOf = (res: { json(): any }) => new URL(res.json().redirectUrl).searchParams.get("code")!;
  const given = await exchange({ grant_type: "authorization_code", code: codeOf(await allow({ toolGroups: ["pages", "routines"] })), redirect_uri: redirectUri, code_verifier: verifier });
  const groups = async (token: string) => {
    const names = await (await connect(token)).names();
    return TOOL_GROUPS.filter((group) => GROUP_TOOLS[group].every((name) => names.includes(name) || name === "import_images_from_urls"));
  };
  expect(await groups(given.access_token)).toEqual(["pages", "routines"]);
  // The app renews its access by itself.
  const renewed = await exchange({ grant_type: "refresh_token", refresh_token: given.refresh_token });
  expect(await groups(renewed.access_token)).toEqual(["pages", "routines"]);
  const whole = await exchange({ grant_type: "authorization_code", code: codeOf(await allow({})), redirect_uri: redirectUri, code_verifier: verifier });
  expect(await groups(whole.access_token)).toEqual([...TOOL_GROUPS]);
});

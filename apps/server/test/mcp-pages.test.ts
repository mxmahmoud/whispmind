import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let personal: string;
let team: string;
let base: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  personal = await boris.personalWorkspace();
  team = (await boris.post("/api/workspaces", { name: "Pool" })).json().workspace.id;
  base = await app.listen({ port: 0, host: "127.0.0.1" });
});
afterEach(async () => {
  await app.close();
});

type Tool = <T = any>(name: string, args?: Record<string, unknown>) => Promise<T>;
const ok = (res: { statusCode: number; body: string; json(): any }) => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res.json();
};
/** An agent with a token of its own; a tool that refuses throws what it said. */
async function agent(workspaceIds: string[], { readOnly = false, client: owner = boris } = {}): Promise<Tool> {
  const { token } = ok(await owner.post("/api/tokens", { name: "Agent", workspaceIds, readOnly, expiresInDays: null })) as { token: string };
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return async (name, args = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    const { text } = res.content[0]!;
    if (res.isError) throw new Error(text);
    // read_page gives the content after an empty line.
    return JSON.parse(name === "read_page" ? text.slice(0, text.indexOf("\n\n")) : text);
  };
}

describe("whoami", () => {
  it("tells whose connection it is and what it reaches, without the address", async () => {
    const tool = await agent([personal], { readOnly: true });
    const me = await tool("whoami");
    expect(me).toEqual({ id: borisId, name: "Boris", role: "admin", places: {}, connection: { name: "Agent", readOnly: true, spaces: [{ id: personal, name: "Personal space", role: "viewer" }] } });
    expect(JSON.stringify(me)).not.toContain("@");
    const page = await boris.createPage(personal, "Mine");
    expect((await tool("search", { author_id: me.id })).results.map((found: { id: string }) => found.id)).toEqual([page]);
  });

  it("doesn't name a space that the person has left", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    ok(await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" }));
    const home = await alice.personalWorkspace();
    const tool = await agent([home, team], { client: alice });
    const names = async () => (await tool("whoami")).connection.spaces.map((space: { name: string }) => space.name);
    expect((await names()).sort()).toEqual(["Personal space", "Pool"]);
    ok(await boris.delete(`/api/workspaces/${team}/members/${aliceId}`));
    expect(await names()).toEqual(["Personal space"]);
  });
});

describe("the settings of a page", () => {
  it("are set and read back", async () => {
    const tool = await agent([team]);
    const { id } = await tool("create_page", { spaceId: team, title: "Lanes", fullWidth: true });
    expect(await tool("read_page", { pageId: id })).toMatchObject({ fullWidth: true });
    await tool("update_page", { pageId: id, fullWidth: false, compact: true, template: true });
    const head = await tool("read_page", { pageId: id });
    expect(head).toMatchObject({ compact: true, template: true });
    expect(head).not.toHaveProperty("fullWidth");
    expect((await tool("list_templates")).templates.map((one: { id: string }) => one.id)).toContain(id);
    const plain = await tool("create_page", { spaceId: team, title: "Plain" });
    const { id: database } = await tool("create_database", { spaceId: team, title: "Shopping" });
    await tool("update_page", { pageId: database, description: "What is missing at home", fullWidth: true });
    expect(await tool("get_database", { databaseId: database })).toMatchObject({ title: "Shopping", description: "What is missing at home", fullWidth: true });
    expect((await tool("list_pages", { spaceId: team })).map(({ kind: _, parentId: __, title: ___, ...page }: Record<string, unknown>) => page)).toEqual([{ id, compact: true }, { id: plain.id }, { id: database, fullWidth: true }]);
  });

  it("refuse a description where there is none, and take a lock that only people open", async () => {
    const tool = await agent([team]);
    const { id } = await tool("create_page", { spaceId: team, title: "Lanes" });
    await expect(tool("update_page", { pageId: id, description: "x" })).rejects.toThrow();
    const { id: database } = await tool("create_database", { spaceId: team, title: "Shopping" });
    await expect(tool("update_page", { pageId: database, template: true })).rejects.toThrow();
    await expect(tool("update_page", { pageId: database, description: "x".repeat(2_001) })).rejects.toThrow("Too big");
    for (const pageId of [id, database]) await tool("update_page", { pageId, locked: true });
    await expect(tool("update_page", { pageId: database, description: "x" })).rejects.toThrow("locked");
    await expect(tool("append_to_page", { pageId: id, markdown: "x" })).rejects.toThrow("locked");
    await expect(tool("update_page", { pageId: id, locked: false })).rejects.toThrow("Invalid");
    expect((await tool("list_pages", { spaceId: team })).map((page: { locked?: boolean }) => page.locked)).toEqual([true, true]);
    ok(await boris.patch(`/api/pages/${id}`, { locked: false }));
    await tool("append_to_page", { pageId: id, markdown: "x" });
  });

  it("stay as they are for a token of another space or one that only reads", async () => {
    const page = await boris.createPage(team, "Lanes");
    await expect((await agent([personal]))("update_page", { pageId: page, fullWidth: true })).rejects.toThrow();
    await expect((await agent([team], { readOnly: true }))("update_page", { pageId: page, fullWidth: true })).rejects.toThrow("not found");
    expect((await boris.get(`/api/pages/${page}`)).json().page.fullWidth).toBe(false);
  });
});

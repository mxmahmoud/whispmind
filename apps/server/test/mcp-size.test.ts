import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { automationConditionsSchema, automationTriggerSchema, BLOCK_ATTRIBUTES, buttonConfigSchema } from "@whispmind/shared";
import { widgetCreate } from "../src/dashboard-widget-contract.js";
import { BLOCK_EXAMPLES, FORMAT_EXAMPLES, FORMAT_KINDS } from "../src/mcp-formats.js";
import { viewSettings } from "../src/view-settings.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

// How much an agent is given before its first word, and that what was left out of it can be asked for and is still checked.

/** In characters of JSON. A tool more, or a longer text, is a decision: what is over this has to be worth it. */
const ALL_TOOLS_MAX = 126_000;
const EVERYDAY_MAX = 20_000;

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

const newToken = async (readOnly = false) => (await boris.post("/api/tokens", { name: "Agent", workspaceIds: [personal], readOnly, expiresInDays: null })).json().token as string;
async function connect(readOnly = false) {
  const client = new McpClient({ name: "test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${await newToken(readOnly)}` } } }));
  return client;
}
const say = async (client: McpClient, name: string, args: object) => {
  const { isError, content } = (await client.callTool({ name, arguments: args as Record<string, unknown> })) as { isError?: boolean; content: { text: string }[] };
  return { refused: isError ?? false, text: content[0]!.text };
};
const agent = async () => {
  const client = await connect();
  // Without the words that the protocol's package begins with.
  const ask = async (name: string, args: object) => {
    const { refused, text } = await say(client, name, args);
    return { refused, text: text.replace(/^Input validation error: Invalid arguments for tool \w+: /, "") };
  };
  const does = async (name: string, args: object) => {
    const { refused, text } = await ask(name, args);
    if (refused) throw new Error(text);
    return JSON.parse(text);
  };
  return { client, ask, does };
};
type Agent = Awaited<ReturnType<typeof agent>>;

/** A database with the columns that the examples name, and a way to put their ids, and its own, where an example has <…>. */
async function plans({ does }: Agent) {
  const { id: databaseId } = await does("create_database", {
    spaceId: personal,
    title: "Plans",
    columns: [{ name: "Status", type: "select", options: ["Open", "Done"] }, { name: "Notes", type: "text" }, { name: "Due", type: "date" }, { name: "Hours", type: "number" }],
  });
  const { properties } = (await does("get_database_schema", { databaseId })) as { properties: { id: string; name: string; config: { options?: { id: string; name: string }[] } }[] };
  const ids: Record<string, string> = { database: databaseId, Done: properties.find((p) => p.name === "Status")!.config.options!.find((o) => o.name === "Done")!.id };
  for (const { id, name } of properties) ids[name === "Status" || !["Notes", "Due", "Hours"].includes(name) ? (name === "Status" ? name : "Name") : name] = id;
  const filled = <T>(example: T): any => JSON.parse(JSON.stringify(example).replace(/<(\w+)>/g, (whole, name: string) => ids[name] ?? whole));
  return { databaseId, ids, filled };
}

describe("the list of tools", () => {
  it("stays small enough to be given at once", async () => {
    await boris.put("/api/admin/settings", { imageImports: true });
    const { tools } = await (await connect()).listTools();
    const size = (list: object[]) => JSON.stringify(list).length;
    expect(size(tools)).toBeLessThan(ALL_TOOLS_MAX);
    // Those that a client with the mark loads at once.
    const everyday = tools.filter((t) => t._meta?.["anthropic/alwaysLoad"] === true);
    expect(everyday.map((t) => t.name).sort()).toEqual(["add_database_row", "append_to_page", "create_page", "get_database", "list_todos", "query_database", "read_page", "search", "update_database_row"]);
    expect(size(everyday)).toBeLessThan(EVERYDAY_MAX);
    expect(size((await (await connect(true)).listTools()).tools)).toBeLessThan(30_000);
  });

  it("names large settings in a line, and where the rest is said", async () => {
    const { tools } = await (await connect()).listTools();
    const inShort: string[] = [];
    for (const { name, inputSchema } of tools)
      for (const [key, part] of Object.entries(inputSchema.properties ?? {})) {
        const { type, description, properties, items } = part as { type?: string; description?: string; properties?: object; items?: { properties?: object } };
        if (description?.includes("describe_format") && key !== "content") {
          expect([type, properties ?? items?.properties], `${name}.${key}`).toEqual(["object", undefined]);
          inShort.push(`${name}.${key}`);
        }
      }
    expect(inShort.sort()).toEqual([
      "add_linked_database_view.config", "create_dashboard_widget.config", "create_database_automation.trigger", "create_database_property.config", "create_database_view.config",
      "create_linked_database_view.config", "update_dashboard_widget.config", "update_database_automation.trigger", "update_database_property.config", "update_database_view.config",
      "update_linked_database_view.config",
    ]);
    // What has to be given still has to.
    const required = (name: string) => tools.find((t) => t.name === name)!.inputSchema.required;
    expect(required("create_database_automation")).toEqual(["databaseId", "trigger", "steps"]);
    expect(required("update_database_automation")).toEqual(["databaseId", "automationId"]);
    expect(required("create_dashboard_widget")).toContain("config");
    expect(required("create_database_view")).not.toContain("config");
  });
});

describe("describe_format", () => {
  it("is there for who may write", async () => {
    const reader = await connect(true);
    expect((await reader.listTools()).tools.map((t) => t.name)).not.toContain("describe_format");
    const { ask } = await agent();
    expect((await ask("describe_format", { kind: "page" })).text).toContain('expected one of "view"|"widget"|"property"|"automation"|"block"');
  });

  it("says each setting and each choice that the tools take", async () => {
    const { ask } = await agent();
    const schemas = { view: viewSettings, widget: widgetCreate.shape.config, automation: z.object({ trigger: automationTriggerSchema, conditions: automationConditionsSchema }) };
    for (const [kind, schema] of Object.entries(schemas)) {
      const { text } = await ask("describe_format", { kind });
      const missing = new Set<string>();
      type Part = { properties?: Record<string, Part>; enum?: unknown[]; const?: unknown; items?: Part; anyOf?: Part[]; oneOf?: Part[]; additionalProperties?: Part | false };
      const look = (part: Part): void => {
        for (const name of [...Object.keys(part.properties ?? {}), ...(part.enum ?? []), part.const ?? ""]) if (!text.includes(String(name))) missing.add(String(name));
        for (const inner of [...Object.values(part.properties ?? {}), ...(part.anyOf ?? part.oneOf ?? []), part.items, part.additionalProperties]) if (inner) look(inner);
      };
      look(z.toJSONSchema(schema, { io: "input" }) as Part);
      expect([...missing], kind).toEqual([]);
    }
    const property = (await ask("describe_format", { kind: "property" })).text;
    for (const line of ["- relation: databaseId\n", "- status: options, default\n", "- formula: expression, formulaFormat, currency, decimals\n", "pageVisibility?: \"always\" | \"hideEmpty\" | \"hide\""]) expect(property).toContain(line);
    // Shorter than what it stands for, each of them.
    for (const kind of FORMAT_KINDS) expect((await ask("describe_format", { kind })).text.length, kind).toBeLessThan(9_000);
  });

  it("gives examples that the tools take", async () => {
    const all = await agent();
    const { ask, does } = all;
    const { databaseId, filled } = await plans(all);
    for (const [kind, examples] of Object.entries(FORMAT_EXAMPLES)) expect((await ask("describe_format", { kind })).text).toContain(JSON.stringify(Array.isArray(examples) ? examples[0] : examples));

    const config = filled(FORMAT_EXAMPLES.view);
    const view = await does("create_database_view", { databaseId, name: "This week", type: "table", config });
    expect(view.config).toMatchObject({ groupBy: config.groupBy, sorts: config.sorts, rowLimit: 50, columns: config.columns });

    const pageId = (await does("create_page", { spaceId: personal, title: "Overview" })).id;
    for (const widget of filled(FORMAT_EXAMPLES.widget)) {
      const { revision } = await does("list_dashboard_widgets", { pageId });
      expect(await does("create_dashboard_widget", { pageId, blockId: randomUUID(), expectedRevision: revision, config: widget })).toMatchObject({ config: widget });
    }

    for (const [i, { type, config }] of filled(FORMAT_EXAMPLES.property).entries()) expect(await does("create_database_property", { databaseId, name: `New ${i}`, type, config })).toMatchObject({ type, config });

    for (const automation of filled(FORMAT_EXAMPLES.automation)) expect((await does("create_database_automation", { databaseId, ...automation })).automation).toMatchObject(automation);
  });

  it("shows blocks that a page takes, with nothing in them that does nothing", async () => {
    const all = await agent();
    const { ask, does } = all;
    const { filled } = await plans(all);
    const { text } = await ask("describe_format", { kind: "block" });
    for (const { about, example } of BLOCK_EXAMPLES) {
      expect(text).toContain(`${about}\n${JSON.stringify(example)}`);
      const block = filled(example);
      const made = await does("create_page", { spaceId: personal, title: "Blocks", content: { type: "doc", content: [block] } });
      expect(made, about).not.toHaveProperty("unknownAttributes");
      const read = (await ask("read_page", { pageId: made.id, format: "json" })).text;
      const [stored] = JSON.parse(read.slice(read.indexOf("\n\n") + 2)).content;
      expect(stored, about).toMatchObject(block);
      if (block.type === "buttonBlock") expect(buttonConfigSchema.parse(block.attrs.config)).toMatchObject(block.attrs.config);
    }
    // Each block by itself that has a name of its own and no other way to be made.
    for (const kind of ["columns", "countdown", "habitTracker", "buttonBlock", "clock", "pomodoro", "weather", "imageCarousel"]) expect(Object.keys(BLOCK_ATTRIBUTES).includes(kind) && text.includes(`"type":"${kind}"`), kind).toBe(true);
  });
});

describe("a refusal", () => {
  it("names the setting that is wrong, and where its form is said", async () => {
    const all = await agent();
    const { ask, does } = all;
    const { databaseId, ids } = await plans(all);
    const view = async (config: object) => (await ask("create_database_view", { databaseId, name: "Mine", config })).text;
    const more = (kind: string) => `\ndescribe_format with kind "${kind}" says all it takes, with examples.`;
    expect(await view({ groupby: ids.Status })).toBe(`Unknown argument groupby (known here: ${Object.keys(viewSettings.shape).join(", ")}) at config${more("view")}`);
    expect(await view({ cardSize: "huge" })).toBe(`Invalid option: expected one of "small"|"medium"|"large" at config.cardSize${more("view")}`);
    // Of what may have one of two forms, the one that was meant.
    expect(await view({ filterGroup: { mode: "and", children: [{ propertyId: ids.Status, operator: "equals", value: "Done" }] } })).toMatch(/^Invalid option: expected one of "contains".* at config\.filterGroup\.children\[0\]\.operator\n/);
    expect(await view({ filterGroup: { mode: "and", children: [{ mode: "or", children: [{ property: ids.Status, operator: "is" }] }] } })).toMatch(/ at config\.filterGroup\.children\[0\]\.children\[0\]/);
    expect(await view({ sorts: [{ propertyId: ids.Due, direction: "asc" }], filters: [{ propertyId: ids.Status, operator: "is", value: ["Done"] }] })).toBe(`Invalid input: expected string or number at config.filters[0].value${more("view")}`);
    // Of the right form, and nothing the database has.
    expect(await view({ groupBy: "status" })).toBe(`A view setting refers to an unknown property. groupBy: "status", whose id is ${ids.Status}.${more("view")}`);
    expect(await view({ sorts: [{ propertyId: "nope", direction: "asc" }] })).toBe(`A view setting refers to an unknown property. sorts: "nope".${more("view")}`);
    expect(await view({ filters: [{ propertyId: ids.Hours, operator: "contains", value: "2" }] })).toContain('contains on "Hours" (number).');
    expect(await view({ dateProperty: ids.Notes })).toContain('dateProperty: "Notes" (text).');
    expect((await does("list_database_views", { databaseId })).map((v: { name: string }) => v.name)).not.toContain("Mine");
    // What has nothing to do with the settings isn't sent there.
    await does("create_database_view", { databaseId, name: "Mine", config: { rowLimit: 5 } });
    expect(await view({ rowLimit: 5 })).toBe("A view with this name already exists.");

    const property = (type: string, config: object) => ask("create_database_property", { databaseId, name: "New", type, config }).then(({ text }) => text);
    expect(await property("text", { decimals: 2 })).toBe(`Unsupported setting for this property type: decimals (type text takes: default, description, pageVisibility).${more("property")}`);

    const automation = (input: object) => ask("create_database_automation", { databaseId, trigger: { type: "row_added" }, steps: [{ type: "update_row", values: {} }], ...input }).then(({ text }) => text);
    expect(await automation({ trigger: { type: "row_created" } })).toMatch(/^Invalid discriminator value\. Expected 'row_added' \| .* at trigger\.type\ndescribe_format with kind "automation"/);
    // Once, whatever else is wrong.
    expect((await automation({ trigger: { type: "x" }, steps: [{ type: "y" }] })).match(/describe_format/g)).toHaveLength(1);

    const pageId = (await does("create_page", { spaceId: personal, title: "Overview" })).id;
    const { revision } = await does("list_dashboard_widgets", { pageId });
    const widget = (config: object) => ask("create_dashboard_widget", { pageId, blockId: randomUUID(), expectedRevision: revision, config }).then(({ text }) => text);
    expect(await widget({ kind: "databaseRows", databaseId, limit: 7 })).toBe(`Invalid input: expected 3 or 5 or 10 or 20 at config.limit${more("widget")}`);
    expect(await widget({ kind: "chart", databaseId: "nope" })).not.toContain("describe_format");

    expect((await ask("append_to_page", { pageId, content: { type: "doc", content: [{ type: "countDown", attrs: {} }] } })).text).toContain('describe_format with kind "block"');
    // A filter of a query keeps the words it has for this.
    expect((await ask("query_database", { databaseId, filters: [{ column: "Status", operator: "is", value: ["Done"] }] })).text).toContain("A filter takes one text or number as its value.");
  });
});

it("says which attributes of a block do nothing, wherever content is taken", async () => {
  const all = await agent();
  const { does } = all;
  const { databaseId } = await plans(all);
  const note = { type: "callout", attrs: { emoji: "💡", colour: "red", color: "red", blockId: "one" }, content: [{ type: "paragraph", attrs: { align: "center" } }, { type: "plugin_map__map", attrs: { any: 1 } }] };
  const content = { type: "doc", content: [note, { ...note, attrs: { icon: "x" } }] };
  const unknownAttributes = [{ block: "callout", unknown: ["colour", "icon"], known: ["emoji", "color"] }, { block: "paragraph", unknown: ["align"], known: ["color"] }];
  const made = await does("create_page", { spaceId: personal, title: "Rules", content });
  expect(made).toMatchObject({ created: true, unknownAttributes });
  expect(await does("append_to_page", { pageId: made.id, content })).toEqual({ ok: true, unknownAttributes });
  expect(await does("replace_page_content", { pageId: made.id, content })).toMatchObject({ unknownAttributes });
  expect(await does("add_database_row", { databaseId, values: {}, content })).toMatchObject({ created: true, unknownAttributes });
  // Nothing is said when there is nothing to say.
  expect(await does("append_to_page", { pageId: made.id, markdown: "Closed at ten." })).toEqual({ ok: true });
});

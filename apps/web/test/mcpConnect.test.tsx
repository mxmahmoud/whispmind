import { readFileSync } from "node:fs";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// How to connect an agent, under My account: the steps of each, and what of it has to be typed.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { t } from "@whispmind/shared";
import { McpConnect } from "../src/components/McpConnect";
import { propsOf } from "./fakeDom";
import { drawApp, find, setup, teardown } from "./liveStandIn";

beforeEach(setup);
afterEach(teardown);

const at = (origin: string) => Object.assign(window.location, { origin, protocol: new URL(origin).protocol });
const choose = (agent: string) => act(async () => (propsOf(find("[data-mcp-agent]")!).onChange as (e: object) => void)({ target: { value: agent } }));
const steps = () => find("[data-mcp-steps]")!;
const snippet = () => steps().all().find((node) => node.nodeName === "PRE")?.textContent;
const reach = () => steps().all().find((node) => propsOf(node)["data-mcp-reach"] !== undefined)?.textContent;

it("says for each agent what to do and what to type, with the address of this server", async () => {
  at("https://notes.example.com");
  await drawApp(<McpConnect />, "/account");
  const agents = find("[data-mcp-agent]")!.all().filter((node) => node.nodeName === "OPTION").map((node) => propsOf(node).value as string);
  expect(agents).toEqual(["claude", "chatgpt", "gemini", "claudeCode", "codex", "geminiCli", "vscode", "cursor", "other"]);

  // The makers' servers have to reach this one; a program on the own computer doesn't ask that.
  expect(steps().textContent).toContain("Add custom connector");
  expect(reach()).toBe(t("mcp.public", { name: "Claude" }));
  await choose("claudeCode");
  expect(snippet()).toBe('claude mcp add --transport http whispmind https://notes.example.com/mcp --header "Authorization: Bearer nt_…"');
  expect(reach()).toBeUndefined();
  await choose("cursor");
  expect(JSON.parse(snippet()!)).toEqual({ mcpServers: { whispmind: { url: "https://notes.example.com/mcp", headers: { Authorization: "Bearer nt_…" } } } });
  await choose("codex");
  expect(snippet()).toBe("codex mcp add whispmind --url https://notes.example.com/mcp");

  // Each leads to its part of the guide, which is there and has the same command.
  const guide = readFileSync(new URL("../../../docs/MCP.md", import.meta.url), "utf8");
  const parts = new Set([...guide.matchAll(/^#+ (.+)$/gm)].map(([, title]) => title!.toLowerCase().replace(/[^\w -]/g, "").replaceAll(" ", "-")));
  for (const agent of agents) {
    await choose(agent);
    const link = steps().all().find((node) => node.nodeName === "A")!;
    expect(parts.has(String(propsOf(link).href).split("#")[1]!), agent).toBe(true);
    const line = snippet();
    if (line && !line.includes("{")) expect(guide, agent).toContain(line.replace("https://notes.example.com", "https://whispmind.example.com"));
  }
});

it("says that an address without HTTPS is out of reach for those", async () => {
  at("http://192.168.1.20:3000");
  await drawApp(<McpConnect />, "/account");
  for (const [agent, name] of [["claude", "Claude"], ["chatgpt", "ChatGPT"], ["gemini", "Gemini"]] as const) {
    await choose(agent);
    expect(reach()).toBe(`${t("mcp.notHttpsLine", { name })} ${t("mcp.notHttps", { name })}`);
  }
  await choose("vscode");
  expect(reach()).toBeUndefined();
});

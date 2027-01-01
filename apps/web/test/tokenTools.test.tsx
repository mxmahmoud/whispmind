import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The groups of tools of the connections there are, under My account.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { t, type ApiToken, type ToolGroup } from "@whispmind/shared";
import { ApiTokens } from "../src/components/ApiTokens";
import { press, propsOf } from "./fakeDom";
import { drawApp, find, pass, setup, teardown } from "./liveStandIn";

let tokens: ApiToken[];
let sent: { url: string; toolGroups: ToolGroup[] }[];
const token = (id: string, more: Partial<ApiToken>): ApiToken => ({ id, name: id, prefix: "nt_1234", workspaceIds: ["s"], readOnly: false, toolGroups: null, app: true, expiresAt: null, lastUsedAt: null, createdAt: "2027-01-04T09:00:00.000Z", ...more });

beforeEach(() => {
  setup();
  sent = [];
  tokens = [token("old", {}), token("new", { toolGroups: ["pages"] }), token("reads", { readOnly: true })];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (answer: object) => new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === "PATCH") {
      const { toolGroups } = JSON.parse(init.body!) as { toolGroups: ToolGroup[] };
      sent.push({ url, toolGroups });
      tokens = tokens.map((one) => (url.endsWith(one.id) ? { ...one, toolGroups } : one));
      return json({});
    }
    if (url.startsWith("/api/tokens")) return json({ tokens });
    return url.startsWith("/api/workspaces") ? json({ workspaces: [{ id: "s", name: "Hotel", kind: "shared", role: "owner" }] }) : others(url, init);
  });
});
afterEach(teardown);

it("says what each offers to an agent, and changes it", async () => {
  await drawApp(<ApiTokens />, "/account");
  await pass(100);
  const tools = (id: string) => find("[data-api-tokens]")!.all().find((node) => propsOf(node)["data-token"] === id)!.all().find((node) => propsOf(node)["data-token-tools"] !== undefined);
  expect(tools("old")!.textContent).toContain(t("tokens.tools.all"));
  expect(tools("new")!.textContent).toMatch(/^Tools for AI agents: Pages and rows /);
  // One that only reads gets all that reads.
  expect(tools("reads")).toBeUndefined();

  const change = tools("new")!.all().find((node) => node.nodeName === "BUTTON")!;
  await act(async () => press(change));
  const boxes = () => tools("new")!.all().filter((node) => propsOf(node)["data-tool-group"]);
  const choose = (at: number, checked: boolean) => act(async () => (propsOf(boxes()[at]).onChange as (e: object) => void)({ target: { checked } }));
  expect(boxes().map((box) => propsOf(box).checked)).toEqual([true, false, false, false, false]);
  expect(tools("new")!.textContent).toContain(t("tokens.tools.changed"));
  await choose(3, true);
  await pass(100);
  expect(sent).toEqual([{ url: "/api/tokens/new", toolGroups: ["pages", "routines"] }]);
  expect(boxes().map((box) => propsOf(box).checked)).toEqual([true, false, false, true, false]);
  // The last one stays: a connection without any would be of no use.
  await choose(3, false);
  await pass(100);
  await choose(0, false);
  await pass(100);
  expect(sent).toHaveLength(2);
  expect(tools("new")!.textContent).toContain(t("tokens.pickTools"));
});

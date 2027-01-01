import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The groups of tools of the connections there are, under My account.

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { t, type ApiToken, type UpdateApiTokenInput } from "@whispmind/shared";
import { ApiTokens } from "../src/components/ApiTokens";
import { press, propsOf } from "./fakeDom";
import { drawApp, find, pass, setup, teardown } from "./liveStandIn";

let tokens: ApiToken[];
let sent: ({ url: string } & UpdateApiTokenInput)[];
const token = (id: string, more: Partial<ApiToken>): ApiToken => ({ id, name: id, prefix: "nt_1234", workspaceIds: ["s"], readOnly: false, toolGroups: null, unattended: false, app: true, expiresAt: null, lastUsedAt: null, createdAt: "2027-01-04T09:00:00.000Z", ...more });

beforeEach(() => {
  setup();
  sent = [];
  tokens = [token("old", {}), token("new", { toolGroups: ["pages"] }), token("reads", { readOnly: true })];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (answer: object) => new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === "PATCH") {
      const change = JSON.parse(init.body!) as UpdateApiTokenInput;
      sent.push({ url, ...change });
      tokens = tokens.map((one) => (url.endsWith(one.id) ? { ...one, ...change } : one));
      return json({});
    }
    if (url.startsWith("/api/tokens")) return json({ tokens });
    return url.startsWith("/api/workspaces") ? json({ workspaces: [{ id: "s", name: "Hotel", kind: "shared", role: "owner" }] }) : others(url, init);
  });
});
afterEach(teardown);

const tools = (id: string) => find("[data-api-tokens]")!.all().find((node) => propsOf(node)["data-token"] === id)!.all().find((node) => propsOf(node)["data-token-tools"] !== undefined);

it("says what each offers to an agent, and changes it", async () => {
  await drawApp(<ApiTokens />, "/account");
  await pass(100);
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

it("says where an app is that names itself by an address, whatever it calls itself", async () => {
  tokens = [token("known", { name: "Agent", appHost: "agent.example.org" }), token("other", { name: "Agent", appHost: "elsewhere.example" }), token("registered", { name: "Agent" })];
  await drawApp(<ApiTokens />, "/account");
  await pass(100);
  const host = (id: string) => find("[data-api-tokens]")!.all().find((node) => propsOf(node)["data-token"] === id)!.all().find((node) => propsOf(node)["data-token-host"] !== undefined)?.textContent;
  expect(["known", "other", "registered"].map(host)).toEqual(["agent.example.org", "elsewhere.example", undefined]);
});

it("says of a connection that it works without the person, once they ticked that", async () => {
  await drawApp(<ApiTokens />, "/account");
  await pass(100);
  await act(async () => press(tools("new")!.all().find((node) => node.nodeName === "BUTTON")!));
  const box = () => tools("new")!.all().find((node) => propsOf(node)["data-token-unattended"] !== undefined)!;
  const tick = (checked: boolean) => act(async () => (propsOf(box()).onChange as (e: object) => void)({ target: { checked } }));
  expect(propsOf(box()).checked).toBe(false);
  // What it does is about things that can't be undone: in full sight, not behind a sign.
  expect(tools("new")!.textContent).toContain(t("tokens.unattendedHelp"));
  await tick(true);
  await pass(100);
  expect(sent).toEqual([{ url: "/api/tokens/new", unattended: true }]);
  expect(propsOf(box()).checked).toBe(true);
  expect(tools("new")!.textContent).toMatch(/^Tools for AI agents: Pages and rows · Works without me /);
  expect(tools("old")!.textContent).not.toContain(t("tokens.unattended"));
  await tick(false);
  await pass(100);
  expect(sent[1]).toEqual({ url: "/api/tokens/new", unattended: false });
  expect(tools("new")!.textContent).not.toContain(" · ");
});

it("keeps what was ticked just before, while the answers take their time", async () => {
  const answers: (() => void)[] = [];
  const now = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init?: { method?: string }) => {
    if (init?.method === "PATCH") await new Promise<void>((resolve) => answers.push(resolve));
    return now(url, init);
  });
  await drawApp(<ApiTokens />, "/account");
  await pass(100);
  await act(async () => press(tools("new")!.all().find((node) => node.nodeName === "BUTTON")!));
  const boxes = () => tools("new")!.all().filter((node) => propsOf(node)["data-tool-group"]);
  const choose = (at: number) => act(async () => (propsOf(boxes()[at]).onChange as (e: object) => void)({ target: { checked: true } }));
  await choose(1);
  // It shows before the server has answered.
  expect(boxes().map((box) => propsOf(box).checked)).toEqual([true, true, false, false, false]);
  await choose(2);
  // One after the other, or the first could be written last.
  expect(answers).toHaveLength(1);
  for (const at of [0, 1]) {
    await act(async () => answers[at]!());
    await pass(100);
    expect(boxes().map((box) => propsOf(box).checked)).toEqual([true, true, true, false, false]);
  }
  expect(sent.map(({ toolGroups }) => toolGroups)).toEqual([["pages", "databases"], ["pages", "databases", "dashboards"]]);
  expect(tokens[1]!.toolGroups).toEqual(["pages", "databases", "dashboards"]);
});

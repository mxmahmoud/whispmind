import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// The page where a person allows an app or agent: what goes back to the app.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { t } from "@whispmind/shared";
import { OauthAuthorizePage } from "../src/pages/OauthAuthorizePage";
import { press, propsOf } from "./fakeDom";
import { drawApp, find, pass, setup, teardown } from "./liveStandIn";

const ISSUER = "https://notes.example.org";
const REDIRECT = "http://localhost:51234/callback";
let sentTo: string[];
/** What the server says of the app, and with which status. */
let asked: { status: number; answer: object };
let askedAt: string;
/** What was sent when the app was allowed. */
let sent: object | undefined;

beforeEach(() => {
  setup();
  sentTo = [];
  sent = undefined;
  asked = { status: 200, answer: { name: "Agent", redirectHost: "localhost:51234", issuer: ISSUER } };
  Object.assign(window.location, { assign: (url: string) => void sentTo.push(url) });
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    if (url.startsWith("/api/oauth/clients")) {
      askedAt = url;
      return new Response(JSON.stringify(asked.answer), { status: asked.status, headers: { "content-type": "application/json" } });
    }
    if (url.startsWith("/api/oauth/authorize")) {
      sent = JSON.parse((init as { body: string }).body);
      return new Response(JSON.stringify({ redirectUrl: REDIRECT }), { headers: { "content-type": "application/json" } });
    }
    const answers: [start: string, answer: object][] = [
      ["/api/workspaces", { workspaces: [{ id: "s", name: "Hotel", kind: "shared", role: "owner" }] }],
      ["/api/branding", { branding: { name: "Whispmind", customName: false, logoUrl: null } }],
    ];
    const answer = answers.find(([start]) => url.startsWith(start))?.[1];
    return answer ? new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } }) : others(url, init);
  });
});
afterEach(teardown);

const open = async (more: Record<string, string>) => {
  const request = { client_id: "c", redirect_uri: REDIRECT, response_type: "code", code_challenge: "x".repeat(43), code_challenge_method: "S256", state: "xyz", ...more };
  await drawApp(<OauthAuthorizePage />, `/oauth/authorize?${new URLSearchParams(request)}`);
  await pass(100);
};
const within = (tag: string) => find("[data-oauth-form]")!.all().filter((node) => node.nodeName === tag);

it("sends a refusal back with the name of the server it is from", async () => {
  await open({ scope: "read" });
  await act(async () => press(within("BUTTON").find((button) => button.textContent === t("oauth.deny"))));
  expect(sentTo).toHaveLength(1);
  const url = new URL(sentTo[0]!);
  expect(url.origin + url.pathname).toBe(REDIRECT);
  expect(Object.fromEntries(url.searchParams)).toEqual({ error: "access_denied", state: "xyz", iss: ISSUER });
});

it("does the same with an error, before anything is asked", async () => {
  await open({ code_challenge_method: "plain" });
  expect(find("[data-oauth-form]")).toBeNull();
  expect(Object.fromEntries(new URL(sentTo[0]!).searchParams)).toEqual({ error: "invalid_request", state: "xyz", iss: ISSUER });
});

it.each([
  ["read offline_access", true],
  ["read write", false],
])("starts with what the app asks for: %s", async (scope, readOnly) => {
  await open({ scope });
  const [reads, writes] = within("INPUT").filter((input) => propsOf(input).name === "access");
  expect([propsOf(reads).checked, propsOf(writes).checked]).toEqual([readOnly, !readOnly]);
});

it("offers the tools of every day at first to an app that may write, and sends what is chosen", async () => {
  const groups = () => within("INPUT").filter((input) => propsOf(input)["data-tool-group"]);
  const ticked = () => groups().filter((input) => propsOf(input).checked).map((input) => propsOf(input)["data-tool-group"]);
  const choose = (input: unknown, checked = true) => act(async () => (propsOf(input as never).onChange as (e: object) => void)({ target: { checked } }));
  const access = (at: number) => within("INPUT").filter((input) => propsOf(input).name === "access")[at];
  const allow = () => act(async () => (propsOf(find("[data-oauth-form]") as never).onSubmit as (e: object) => Promise<void>)({ preventDefault: () => {} }));
  await open({ scope: "read" });
  // One that only reads has all that read.
  expect(groups()).toEqual([]);
  await allow();
  expect(sent).toMatchObject({ readOnly: true, workspaceIds: ["s"] });
  expect(sent).not.toHaveProperty("toolGroups");
  await choose(access(1));
  expect(groups()).toHaveLength(5);
  expect(ticked()).toEqual(["pages"]);
  expect(find("[data-tool-groups]")!.textContent).toContain(t("tokens.toolsHelp"));
  await choose(groups()[2]);
  await allow();
  expect(sent).toMatchObject({ readOnly: false, toolGroups: ["pages", "dashboards"] });
  // Not without any.
  sent = undefined;
  await choose(groups()[0], false);
  await choose(groups()[2], false);
  await allow();
  expect(sent).toBeUndefined();
  expect(find("[data-oauth-form]")!.textContent).toContain(t("tokens.pickTools"));
});

it("names the host of an app that identifies itself by an address, and warns when the access goes to the person's own computer", async () => {
  const id = "https://app.example.org/oauth/client.json?a=1&b=2";
  const own = () => find("[data-oauth-own-computer]");
  await open({});
  expect([find("[data-oauth-host]"), own()]).toEqual([null, null]);
  asked.answer = { ...asked.answer, appHost: "app.example.org", ownComputer: false };
  await open({ client_id: id });
  // In the query: in a path, some proxies change the slashes of an address.
  expect(new URL(askedAt, ISSUER).pathname).toBe("/api/oauth/clients");
  expect(Object.fromEntries(new URL(askedAt, ISSUER).searchParams)).toEqual({ client_id: id, redirect_uri: REDIRECT });
  expect(find("[data-oauth-host]")!.textContent).toBe(t("oauth.appHost", { host: "app.example.org" }));
  expect(own()).toBeNull();
  asked.answer = { ...asked.answer, ownComputer: true };
  await open({ client_id: `${id}&c=3` });
  expect(own()!.textContent).toBe(t("oauth.ownComputer"));
});

it.each([
  ["isn't known", 404, "not_found", "Not found.", t("oauth.invalid")],
  ["couldn't be looked up at its address", 400, "app_document", t("error.appDocument", { host: "app.example.org" }), t("error.appDocument", { host: "app.example.org" })],
])("says so when the app %s", async (_, status, error, message, shown) => {
  asked = { status, answer: { error, message } };
  await open({ client_id: "https://app.example.org/client.json" });
  expect(find("[data-oauth-invalid]")!.textContent).toBe(shown);
});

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

beforeEach(() => {
  setup();
  sentTo = [];
  Object.assign(window.location, { assign: (url: string) => void sentTo.push(url) });
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    const answers: [start: string, answer: object][] = [
      ["/api/oauth/clients/", { name: "Agent", redirectHost: "localhost:51234", issuer: ISSUER }],
      ["/api/workspaces", { workspaces: [{ id: "s", name: "Hotel", kind: "shared", role: "owner" }] }],
      ["/api/branding", { branding: { name: "Whispmind", customName: false, logoUrl: null } }],
    ];
    const answer = answers.find(([start]) => url.startsWith(start))?.[1];
    return answer ? new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } }) : others(url, init);
  });
});
afterEach(teardown);

const open = async (more: Record<string, string>) => {
  const asked = { client_id: "c", redirect_uri: REDIRECT, response_type: "code", code_challenge: "x".repeat(43), code_challenge_method: "S256", state: "xyz", ...more };
  await drawApp(<OauthAuthorizePage />, `/oauth/authorize?${new URLSearchParams(asked)}`);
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

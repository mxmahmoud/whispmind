import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// My account, Appearance: the switch that has new pages start full width.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

// The other sections, each a screen of its own.
vi.mock("../src/ai/AboutMe", async (original) => ({ ...(await original<object>()), useAboutMe: () => ({ shown: false }) }));
vi.mock("../src/ai/AiActivity", async (original) => ({ ...(await original<object>()), useAiActivity: () => ({ shown: false }) }));
vi.mock("../src/components/ApiTokens", () => ({ AgentActivityList: () => null, ApiTokens: () => null }));
vi.mock("../src/components/McpConnect", () => ({ McpConnect: () => null }));
vi.mock("../src/components/ColorThemes", () => ({ ColorThemes: () => null }));
vi.mock("../src/components/ConnectedServices", () => ({ useConnectedServices: () => ({}), ConnectedServices: () => null }));
vi.mock("../src/components/FileImport", () => ({ FileImportSection: () => null }));
vi.mock("../src/components/NotionImport", () => ({ NotionImport: () => null }));
vi.mock("../src/components/Passkeys", () => ({ PasskeysPanel: () => null }));
vi.mock("../src/components/SectionNav", () => ({
  SectionCard: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SectionNav: () => null,
  useCurrentSection: () => [null, () => {}],
  useScrollToHash: () => {},
}));
vi.mock("../src/components/SignIns", () => ({ signInsKey: ["sign-ins"], SignInsPanel: () => null }));

import { t } from "@whispmind/shared";
import { AccountPage } from "../src/pages/AccountPage";
import { inSight, propsOf } from "./fakeDom";
import { drawApp, find, pass, setup, teardown } from "./liveStandIn";

/** The person as the server has them, and the changes that were sent. */
let me: Record<string, unknown>;
let sent: unknown[];

beforeEach(() => {
  setup();
  me = { id: "alex", name: "Alex", email: "alex@example.com", role: "member", locale: "en", fullWidthPages: false };
  sent = [];
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
    if (url !== "/api/auth/me") return others(url, init);
    if (init.method === "PATCH") {
      sent.push(JSON.parse(init.body!));
      Object.assign(me, sent.at(-1));
    }
    return new Response(JSON.stringify({ user: me }), { headers: { "content-type": "application/json" } });
  });
});
afterEach(teardown);

const control = () => find("[data-full-width-pages-setting]");
const set = async (checked: boolean) => {
  await act(async () => void propsOf(control()!).onChange({ target: { checked } }));
  await pass(50);
};

it("shows how new pages start, and keeps what the person chooses", async () => {
  await drawApp(<AccountPage />, "/account");
  // The name says it all: what there is to add waits behind the sign.
  expect(inSight(control()!.parentNode!)).toBe(t("account.fullWidthPages"));
  expect(control()!.parentNode!.textContent).toContain(t("account.fullWidthPagesHelp"));
  expect(propsOf(control()!).checked).toBe(false);
  await set(true);
  expect(propsOf(control()!).checked).toBe(true);
  await set(false);
  expect(propsOf(control()!).checked).toBe(false);
  expect(sent).toEqual([{ fullWidthPages: true }, { fullWidthPages: false }]);
});

it("isn't offered to a guest, who makes no pages of their own", async () => {
  me.role = "guest";
  await drawApp(<AccountPage />, "/account");
  expect(find("[data-name-new-pages-setting]")).not.toBeNull();
  expect(control()).toBeNull();
});

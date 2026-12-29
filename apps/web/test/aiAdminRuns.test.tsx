import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_INSTANCE_SETTINGS } from "@whispmind/shared";
import { FakeDocument, propsOf } from "./fakeDom";
import { settled } from "./settled";

// "Administration › AI" drawn for real, with a server that answers as the real one does: everyone's runs are asked for
// only while AI runs are on.

const server = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { aiRuns: true, asked: [] as string[] };
});
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    api: async (path: string, init?: { method?: string; body?: { aiRuns?: boolean } }) => {
      server.asked.push(`${init?.method ?? "GET"} ${path}`);
      if (path === "/admin/settings") {
        server.aiRuns = init?.body?.aiRuns ?? server.aiRuns;
        return { settings: { ...DEFAULT_INSTANCE_SETTINGS, aiRuns: server.aiRuns } };
      }
      if (path.startsWith("/admin/ai/runs")) {
        if (!server.aiRuns) throw new real.ApiError(404, "ai_runs_off", "AI runs are off");
        return { runs: [] };
      }
      if (path === "/plugins/assistant/usage/all") return { people: [], kept: 35, today: "2027-03-10", price: null };
      return { configured: true, web: null };
    },
  };
});

import { AiAdmin } from "../src/admin/AiAdmin";

let root: { unmount: () => void } | null = null;
let page: FakeDocument;
beforeEach(() => {
  server.aiRuns = true;
  server.asked.length = 0;
  page = new FakeDocument();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function draw() {
  const { createRoot } = await import("react-dom/client");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const box = page.body.appendChild(page.createElement("div"));
  const drawn = createRoot(box as unknown as Element);
  root = drawn;
  await act(async () =>
    drawn.render(
      <QueryClientProvider client={client}>
        {/* The link to the assistant's plugin is one of the router's. */}
        <MemoryRouter>
          <AiAdmin />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await settled();
  return {
    client,
    listed: () => box.querySelectorAll("[data-ai-admin-runs]").length === 1,
    turn: async (on: boolean) => {
      const toggle = box.all().find((n) => n.getAttribute("data-ai-setting") === "aiRuns");
      await act(async () => propsOf(toggle).onChange({ target: { checked: on } }));
      await settled();
    },
  };
}

const runsAsked = () => server.asked.filter((a) => a.startsWith("GET /admin/ai/runs")).length;

describe("Administration › AI, everyone's runs", () => {
  it("aren't asked for while AI runs are off, also right after they were turned off", async () => {
    const admin = await draw();
    expect(admin.listed()).toBe(true);
    expect(runsAsked()).toBe(1);
    await admin.turn(false);
    expect(admin.listed()).toBe(false);
    expect(runsAsked()).toBe(1);
    // Back on, the list is read again.
    await admin.turn(true);
    expect(admin.listed()).toBe(true);
    expect(runsAsked()).toBe(2);
  });

  it("aren't asked for when AI runs are off as the page opens", async () => {
    server.aiRuns = false;
    const admin = await draw();
    expect(admin.listed()).toBe(false);
    expect(runsAsked()).toBe(0);
  });

  it("leave the page once the server says that runs were turned off elsewhere", async () => {
    const admin = await draw();
    server.aiRuns = false;
    await act(async () => void (await admin.client.invalidateQueries({ queryKey: ["admin", "ai", "runs"] })));
    await settled();
    expect(admin.listed()).toBe(false);
    expect(runsAsked()).toBe(2);
  });
});

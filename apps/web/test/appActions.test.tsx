import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});
vi.mock("../src/lib/api", async (original) => ({ ...(await original<object>()), api: async () => ({ workspaces: [], enabled: false, templates: [] }) }));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "guest" }, refresh: () => {} }) }));
vi.mock("../src/lib/theme", () => ({ setTheme: () => {} }));

import { useAppActions } from "../src/components/appActions";
import { currentActions } from "../src/lib/actions";
import { draw, setup, teardown } from "./routineStandIn";

const app = globalThis as { whispmindApp?: unknown };

function Frame() {
  useAppActions({ capture: () => {}, dailyNote: () => {}, newSpace: () => {}, hasSync: false });
  return null;
}

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
});
afterEach(async () => {
  delete app.whispmindApp;
  await teardown();
});

describe("Switch server in the command palette", () => {
  const offered = () => currentActions().find((a) => a.id === "switch-server");

  it("is offered only where the Android app gives the way, for a guest too", async () => {
    await draw(<Frame />, "/");
    expect(currentActions().map((a) => a.id)).toContain("go:home");
    expect(offered()).toBeUndefined();
    // Looked for each time the palette opens: the app may add it after the page was drawn.
    const go = vi.fn();
    app.whispmindApp = { switchServer: go };
    expect(offered()!.title()).toBe("Switch server");
    await offered()!.run();
    expect(go).toHaveBeenCalledTimes(1);
  });
});

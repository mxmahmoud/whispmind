import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, type PageDetail, type PublicLinkInfo, type PublicSitePolicy } from "@whispmind/shared";

// The share dialog saves each change at once, and the texts of a site when their field is left. It asks nothing on the
// way out, so leaving the dialog has to leave the field too.

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

const server = vi.hoisted(() => ({ link: {} as Record<string, unknown>, saved: [] as { path: string; body: unknown }[] }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: object } = {}) => {
    if (init.method) {
      server.saved.push({ path, body: init.body });
      server.link = { ...server.link, site: { ...(server.link.site as object), ...init.body } };
      return { link: server.link };
    }
    if (path.endsWith("/public-link")) return { link: server.link, sitePolicy: { sites: true, domains: false } satisfies PublicSitePolicy };
    return { shares: [], groupShares: [], pendingGuests: [], guestsAllowed: false, users: [], groups: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { ShareDialog } from "../src/components/ShareDialog";
import { pressBeside } from "./fakeDom";
import { does, draw, one, setup, teardown, type } from "./routineStandIn";

const url = "http://app/public/token";
const link: PublicLinkInfo = {
  token: "token",
  includeSubpages: true,
  url,
  hasPassword: false,
  expiresAt: null,
  expired: false,
  site: { enabled: true, title: null, description: null, imageId: null, imageUrl: null, accent: null, domain: null, url },
};
const page = { id: "p1", title: "Ideas", role: "full" } as unknown as PageDetail;

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
  server.link = { ...link };
  server.saved.length = 0;
});
afterEach(teardown);

describe("the texts of a public site", () => {
  it.each([
    ["title", "[data-site-title-input]"],
    ["description", "[data-site-description]"],
  ])("keeps the %s that was typed when the person leaves with a press beside the dialog", async (name, field) => {
    const closed = vi.fn();
    await draw(<ShareDialog page={page} onClose={closed} />);
    one(field).focus();
    await type(one(field), "My garden");
    expect(server.saved).toEqual([]);
    // One step, as in a browser: the field is left as soon as the app has heard of the press.
    await does(() => pressBeside(one("[role='dialog']"))());
    expect(server.saved).toEqual([{ path: "/pages/p1/public-link/site", body: { [name]: "My garden" } }]);
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

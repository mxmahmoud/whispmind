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

const server = vi.hoisted(() => ({ link: {} as Record<string, unknown> | null, saved: [] as { path: string; body: unknown }[] }));
vi.mock("../src/lib/api", async (original) => ({
  ...(await original<object>()),
  api: async (path: string, init: { method?: string; body?: object } = {}) => {
    if (init.method) {
      server.saved.push({ path, body: init.body });
      server.link = { ...server.link, site: { ...(server.link?.site as object), ...init.body } };
      return { link: server.link };
    }
    if (path.endsWith("/public-link")) return { link: server.link, sitePolicy: { sites: true, domains: false } satisfies PublicSitePolicy };
    return { shares: [], groupShares: [], pendingGuests: [], guestsAllowed: false, users: [], groups: [] };
  },
}));
vi.mock("../src/lib/session", () => ({ useSession: () => ({ user: { id: "u1", name: "Alex", role: "member" } }) }));

import { ShareDialog } from "../src/components/ShareDialog";
import { pressBeside } from "./fakeDom";
import { all, does, draw, one, setup, teardown, type } from "./routineStandIn";

const url = "http://app/public/token";
const link: PublicLinkInfo = {
  token: "token",
  includeSubpages: true,
  url,
  hasPassword: false,
  expiresAt: null,
  expired: false,
  site: { enabled: true, title: null, description: null, imageId: null, imageUrl: null, accent: null, domain: null, url },
  leftOut: { author: 0, editors: 0 },
};
const page = { id: "p1", title: "Ideas", role: "full" } as unknown as PageDetail;

beforeEach(() => {
  setup();
  setLocaleResolver(() => "en");
  server.link = { ...link };
  server.saved.length = 0;
});
afterEach(teardown);

it("gives the person to invite a line of their own on a phone", async () => {
  await draw(<ShareDialog page={page} onClose={() => {}} />);
  const form = one("[role='dialog']")!.all().find((n) => n.nodeName === "FORM")!;
  const classes = (node: { getAttribute: (name: string) => string | null }) => node.getAttribute("class")!.split(" ");
  expect(classes(form)).toContain("flex-wrap");
  expect(classes(form.children[0]!)).toContain("max-sm:basis-full");
  expect(form.children[0]!.options[0]!.textContent).toBe("Choose a person…");
});

it("says who can read a public link before it is made", async () => {
  server.link = null;
  await draw(<ShareDialog page={page} onClose={() => {}} />);
  expect(all("[data-public-link-url]")).toHaveLength(0);
  expect(one("[role='dialog']").textContent).toContain("Anyone with the link can read the page.");
});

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

describe("the synced blocks that visitors don't see", () => {
  const said = async (leftOut: PublicLinkInfo["leftOut"] | undefined) => {
    server.link = { ...link, leftOut };
    await draw(<ShareDialog page={page} onClose={() => {}} />);
    // The link's part of the dialog is there, whatever it says of them.
    expect(one("[data-site-title-input]")).toBeDefined();
    return all("[data-left-out]").map((line) => line.textContent);
  };

  it("are counted, with the reason: the right of whoever made the link, or of those who may edit where they are shown", async () => {
    expect(await said({ author: 1, editors: 2 })).toEqual([
      "Synced blocks that visitors don't see: 3 Visitors don't see 1 synced block: whoever turned on this link can't read the page where it lives. Give them access to that page. If their account is disabled or deleted, change a setting of this link instead; if that doesn't help, turn it off and on again, which gives it a new address. Visitors don't see 2 synced blocks: not everyone who can edit the pages or blocks that show them can read the pages where they live. Give them access to those pages, at least to read them.",
    ]);
  });

  it("are named with one reason where there is only one", async () => {
    expect(await said({ author: 0, editors: 1 })).toEqual([expect.stringMatching(/^Synced blocks that visitors don't see: 1 Visitors don't see 1 synced block: not everyone who can edit/)]);
  });

  it.each([
    ["when there are none", { author: 0, editors: 0 }],
    ["in an answer kept from before the update, which doesn't say", undefined],
  ])("aren't mentioned %s", async (_, leftOut) => {
    expect(await said(leftOut)).toEqual([]);
  });
});

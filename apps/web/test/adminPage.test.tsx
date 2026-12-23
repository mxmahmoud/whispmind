import { act, useRef, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@whispmind/shared";
import { FakeDocument, FakeNode, press, propsOf } from "./fakeDom";

// Administration drawn for real: the address says which section is shown, and what was opened keeps what it held. The
// sections are stand-ins that count their clicks, but for the invitations and the plugins, which are the real ones, as
// are the users table and the backup card.

const { server, standIn } = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  /** `moves`: as it is first drawn, it moves the page to a part of itself. */
  const standIn = async (id: string, moves = false) => {
    const { createElement, useEffect, useRef, useState } = await import("react");
    return function StandIn() {
      const [count, setCount] = useState(0);
      const button = useRef<HTMLButtonElement>(null);
      useEffect(() => {
        if (moves) button.current?.scrollIntoView();
      }, []);
      return createElement("button", { ref: button, "data-stand-in": id, onClick: () => setCount((n) => n + 1) }, `${id} ${count}`);
    };
  };
  return { server: { asked: [] as string[] }, standIn };
});

vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  const plugin = (id: string, name: string) => ({ id, name, description: "", version: "1.0.0", builtin: true, enabled: true, settings: [], values: {} });
  return {
    ...real,
    api: async (path: string, init: { method?: string } = {}) => {
      server.asked.push(`${init.method ?? "GET"} ${path}`);
      if (path === "/admin/users") return { users: [] };
      if (path === "/admin/backups/schedule") return { filesBucket: null };
      if (path === "/admin/invitations") return init.method === "POST" ? { url: "http://app/invite/once", emailed: false } : { invitations: [] };
      if (path === "/admin/plugins")
        return { plugins: [plugin("assistant", "Assistant"), plugin("other", "Other")], broken: [], canInstall: false, folder: null, desktop: false };
      return {};
    },
  };
});
vi.mock("../src/lib/session", () => ({
  useSession: () => ({ user: { id: "u1", name: "Alex", role: "admin" }, needsSetup: false, loading: false }),
}));
vi.mock("../src/components/UpdateNotice", () => ({ UpdateBanner: () => null, VersionLine: () => null }));
vi.mock("../src/pages/SetupAssistant", () => ({ SetupAssistantCard: () => null }));
vi.mock("../src/pages/GroupsAdmin", async () => ({ GroupsAdmin: await standIn("groups") }));
vi.mock("../src/pages/GuestsAdmin", async () => ({ GuestsAdmin: await standIn("guests") }));
vi.mock("../src/pages/BackupsAdmin", async () => ({ BackupsAdmin: await standIn("backups") }));
vi.mock("../src/pages/MailAdmin", async () => ({ MailAdmin: await standIn("mail") }));
vi.mock("../src/pages/SsoAdmin", async () => ({ SsoAdmin: await standIn("sso") }));
vi.mock("../src/pages/BrandingAdmin", async () => ({ BrandingAdmin: await standIn("branding") }));
vi.mock("../src/pages/CoverSearchAdmin", async () => ({ CoverSearchAdmin: await standIn("covers") }));
vi.mock("../src/pages/FontsAdmin", async () => ({ FontsAdmin: await standIn("fonts") }));
vi.mock("../src/pages/GalleryAdmin", async () => ({ GalleryAdmin: await standIn("templates") }));
vi.mock("../src/pages/SitesAdmin", async () => ({ SitesAdmin: await standIn("sites") }));
vi.mock("../src/pages/FormsAdmin", async () => ({ FormsAdmin: await standIn("forms") }));
vi.mock("../src/admin/AiAdmin", async (original) => ({ ...(await original<object>()), AiAdmin: await standIn("ai") }));
vi.mock("../src/pages/SecurityAdmin", async () => ({ SecurityAdmin: await standIn("security") }));
vi.mock("../src/pages/AuditLogAdmin", async () => ({ AuditLogAdmin: await standIn("activity", true) }));

import { ADMIN_SECTIONS } from "../src/admin/sections";
import { useScrollMemory } from "../src/lib/scrollMemory";
import { AdminPage } from "../src/pages/AdminPage";

let doc: FakeDocument;
let client: QueryClient;
let root: { unmount: () => void } | null = null;
/** What moved the page, in order: "top" for a jump to the top of the app's scroller, a plugin's id for its row. */
let scrolled: string[];
const { scrollTo } = FakeNode.prototype;

beforeEach(() => {
  doc = new FakeDocument();
  scrolled = [];
  server.asked.length = 0;
  Object.assign(FakeNode.prototype, {
    scrollTo(this: FakeNode, to: ScrollToOptions) {
      if (this.nodeName === "MAIN" && to.top === 0 && to.behavior === "instant") scrolled.push("top");
    },
    scrollIntoView(this: FakeNode) {
      scrolled.push(this.getAttribute("data-plugin") ?? this.nodeName);
    },
  });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  client.clear();
  FakeNode.prototype.scrollTo = scrollTo;
  delete (FakeNode.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.unstubAllGlobals();
});

const settled = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) await new Promise((done) => setTimeout(done, 5));
  });
async function does(fn: () => void) {
  await act(async () => fn());
  await settled();
}

let address = "";
/** Goes to an address of the app, as a link anywhere on the page does. */
let follow: NavigateFunction;
function Where() {
  const { pathname, hash } = useLocation();
  address = pathname + hash;
  follow = useNavigate();
  return null;
}

/** The <main> that scrolls the pages in the app. */
function Frame({ children }: { children: ReactNode }) {
  const main = useRef<HTMLElement>(null);
  useScrollMemory(main);
  return <main ref={main}>{children}</main>;
}

/** Draws Administration at an address, inside the frame of the app. */
async function draw(at: string) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  const drawn = createRoot(box as unknown as Element);
  root = drawn;
  await does(() =>
    drawn.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[at]}>
          <Frame>
            <Routes>
              <Route path="/admin/:section?" element={<AdminPage />} />
            </Routes>
          </Frame>
          <Where />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  const cards = () => doc.body.querySelectorAll("[data-nav-section]");
  const shown = () => cards().filter((card) => !card.hasAttribute("hidden"));
  const card = (id: string) => {
    const found = cards().find((c) => c.getAttribute("data-nav-section") === id);
    if (!found) throw new Error(`there is no card for ${id}`);
    return found;
  };
  return {
    cards,
    card,
    /** The ids of the cards in sight. */
    shown: () => shown().map((c) => c.getAttribute("data-nav-section")),
    go: (to: string) => does(() => void follow(to)),
  };
}

const links = () => doc.body.querySelectorAll("[data-nav-id]");

describe("Administration, a page for each section", () => {
  it("shows Users at /admin, and only Users", async () => {
    const page = await draw("/admin");
    expect(address).toBe("/admin");
    expect(page.shown()).toEqual(["users"]);
    expect(page.card("users").textContent).toContain(t("admin.users"));
    // The wide list and the row of tabs.
    const paths = ADMIN_SECTIONS.map((id) => `/admin/${id}`);
    expect(links().map((a) => a.getAttribute("href"))).toEqual([...paths, ...paths]);
    const marked = links().filter((a) => a.getAttribute("aria-current") === "page");
    expect(marked.map((a) => a.getAttribute("data-nav-id"))).toEqual(["users", "users"]);
  });

  it("has a panel for every section", async () => {
    const headings: Partial<Record<string, string>> = {
      users: t("admin.users"),
      invite: t("admin.invite"),
      backups: t("admin.backup"),
      plugins: t("admin.plugins"),
    };
    const page = await draw("/admin");
    for (const id of ADMIN_SECTIONS) {
      await page.go(`/admin/${id}`);
      expect(page.shown(), id).toEqual([id]);
      const card = page.card(id);
      expect(card.getAttribute("id")).toBe(`admin-${id}`);
      const heading = headings[id];
      if (heading) expect(card.querySelectorAll("h2").map((h) => h.textContent)).toContain(heading);
      // The backup card is followed by the scheduled backups.
      if (!heading || id === "backups") expect(card.querySelector(`[data-stand-in='${id}']`), id).not.toBeNull();
    }
    // All opened by now, each once, in the menu's order.
    expect(page.cards().map((c) => c.getAttribute("data-nav-section"))).toEqual([...ADMIN_SECTIONS]);
  });

  it("leads /admin#sso to /admin/sso and an unknown section to /admin", async () => {
    const page = await draw("/admin#sso");
    expect(address).toBe("/admin/sso");
    expect(page.shown()).toEqual(["sso"]);
    await page.go("/admin/nope");
    expect(address).toBe("/admin");
    expect(page.shown()).toEqual(["users"]);
  });

  it("draws a section only once it is opened", async () => {
    const page = await draw("/admin");
    expect(page.cards().map((c) => c.getAttribute("data-nav-section"))).toEqual(["users"]);
    expect(doc.body.querySelectorAll("[data-stand-in]")).toHaveLength(0);
    expect(server.asked).not.toContain("GET /admin/plugins");
    expect(server.asked).not.toContain("GET /admin/backups/schedule");
  });

  it("keeps what a section held while another is shown", async () => {
    const page = await draw("/admin/mail");
    const mail = () => page.card("mail").querySelector("[data-stand-in]")!;
    await does(() => press(mail()));
    await page.go("/admin/sso");
    expect(page.card("mail").hasAttribute("hidden")).toBe(true);
    expect(page.shown()).toEqual(["sso"]);
    await page.go("/admin/mail");
    expect(page.shown()).toEqual(["mail"]);
    expect(mail().textContent).toBe("mail 1");
  });

  it("keeps a new invitation link while another section is shown", async () => {
    const page = await draw("/admin/invite");
    await does(() => propsOf(page.card("invite").querySelector("form")!).onSubmit({ preventDefault: () => {} }));
    expect(server.asked).toContain("POST /admin/invitations");
    expect(page.card("invite").textContent).toContain("http://app/invite/once");
    await page.go("/admin");
    await page.go("/admin/invite");
    expect(page.shown()).toEqual(["invite"]);
    expect(page.card("invite").textContent).toContain("http://app/invite/once");
  });

  // That each section starts at the top is the frame's doing (scrollMemoryHook.test.tsx). It has to come first: were it an
  // ordinary effect, it would take the page away again from where a section has just moved it.
  it("goes to the top before a section moves to a part of itself as it is first drawn", async () => {
    const page = await draw("/admin/mail");
    scrolled.length = 0;
    await page.go("/admin/activity");
    expect(scrolled).toEqual(["top", "BUTTON"]);
  });

  it("opens the assistant's row after going to the top, also when Plugins was opened before", async () => {
    const page = await draw("/admin/plugins");
    const button = () => page.card("plugins").querySelector("[data-plugin='assistant']")!.querySelector("[aria-expanded]")!;
    expect(button().getAttribute("aria-expanded")).toBe("false");
    await page.go("/admin/users");
    scrolled.length = 0;
    await page.go("/admin/plugins#assistant");
    expect(scrolled).toEqual(["top", "assistant"]);
    expect(button().getAttribute("aria-expanded")).toBe("true");
  });
});

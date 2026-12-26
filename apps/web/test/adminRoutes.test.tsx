import { act } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument } from "./fakeDom";

// Which addresses of the app are Administration, and for whom.

const session = vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  return { role: "admin" };
});
vi.mock("../src/lib/session", () => ({
  useSession: () => ({ user: { id: "u1", name: "Alex", role: session.role }, needsSetup: false, loading: false }),
  useComingBack: () => {},
}));

// Only the routes of the app are of interest here, not what its pages hold.
vi.mock("../src/components/AppShell", async () => {
  const { Outlet } = await import("react-router-dom");
  return { AppShell: () => <Outlet /> };
});
vi.mock("../src/pages/SetupPage", () => ({ SetupPage: () => null }));
vi.mock("../src/pages/PasswordPages", () => ({ ForgotPasswordPage: () => null, ResetPasswordPage: () => null }));
vi.mock("../src/pages/LoginPage", () => ({ LoginPage: () => null }));
vi.mock("../src/pages/InvitePage", () => ({ InvitePage: () => null }));
vi.mock("../src/pages/HomePage", () => ({ HomePage: () => null, GuestHomePage: () => null }));
vi.mock("../src/pages/AdminPage", async () => {
  const { useParams } = await import("react-router-dom");
  return { AdminPage: () => <div data-admin-page={useParams().section ?? ""} /> };
});
vi.mock("../src/pages/SetupAssistant", () => ({ SetupAssistantPage: () => <div data-setup-page /> }));
vi.mock("../src/pages/PagePage", () => ({ PagePage: () => null }));
vi.mock("../src/pages/WorkspacePage", () => ({ WorkspacePage: () => null }));
vi.mock("../src/pages/TrashPage", () => ({ TrashPage: () => null }));
vi.mock("../src/pages/RemindersPage", () => ({ RemindersPage: () => null }));
vi.mock("../src/components/QuickCapture", () => ({ CapturePage: () => null }));
vi.mock("../src/pages/PublicPage", () => ({ PublicPage: () => null }));
vi.mock("../src/lib/site", () => ({ domainSiteToken: () => null }));
vi.mock("../src/pages/AccountPage", () => ({ AccountPage: () => null }));
vi.mock("../src/pages/OauthAuthorizePage", () => ({ OauthAuthorizePage: () => null }));
vi.mock("../src/pages/PublicFormPage", () => ({ PublicFormPage: () => null }));
vi.mock("../src/pages/DatabaseFormPage", () => ({ DatabaseFormPage: () => null }));
vi.mock("../src/pages/LibraryPage", () => ({ LibraryPage: () => null }));
vi.mock("../src/pages/SyncPage", () => ({ SyncPage: () => null }));
vi.mock("../src/tasks/TasksPage", () => ({ TasksPage: () => null }));

import { App } from "../src/App";

let doc: FakeDocument;
let root: { unmount: () => void } | null = null;
let address = "";
function Where() {
  address = useLocation().pathname;
  return null;
}

beforeEach(() => {
  session.role = "admin";
  doc = new FakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: doc }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  vi.unstubAllGlobals();
});

async function open(at: string) {
  const { createRoot } = await import("react-dom/client");
  const box = doc.body.appendChild(doc.createElement("div"));
  const drawn = createRoot(box as unknown as Element);
  root = drawn;
  await act(async () =>
    drawn.render(
      <MemoryRouter initialEntries={[at]}>
        <App />
        <Where />
      </MemoryRouter>,
    ),
  );
  return {
    /** The section Administration was given, or null when it is not drawn. */
    section: () => doc.body.querySelector("[data-admin-page]")?.getAttribute("data-admin-page") ?? null,
    setup: () => !!doc.body.querySelector("[data-setup-page]"),
  };
}

describe("the routes of Administration", () => {
  it.each([
    ["/admin", ""],
    ["/admin/sso", "sso"],
  ])("draws Administration at %s for an administrator", async (at, section) => {
    const page = await open(at);
    expect(address).toBe(at);
    expect(page.section()).toBe(section);
    expect(page.setup()).toBe(false);
  });

  it("draws the setup assistant at /admin/setup, not a section", async () => {
    const page = await open("/admin/setup");
    expect(address).toBe("/admin/setup");
    expect(page.setup()).toBe(true);
    expect(page.section()).toBeNull();
  });

  it.each(["/admin", "/admin/sso", "/admin/setup"])("has neither for a member at %s", async (at) => {
    session.role = "member";
    const page = await open(at);
    expect(address).toBe("/");
    expect(page.section()).toBeNull();
    expect(page.setup()).toBe(false);
  });
});

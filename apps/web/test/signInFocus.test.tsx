import { act, type ReactNode } from "react";
import { useNavigate, type NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atLeast, type PageDetail } from "@whispmind/shared";

// Where the cursor is when the sign-in page appears. The app goes there by itself when the sign-in has ended, out of a
// page somebody may be typing into: what they go on typing must not land in the e-mail field. Whoever comes by
// themselves finds the cursor there.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));

// The app with its frame, its sign-in and one open page. The other pages, and most of what is in the frame, are left out.
vi.mock("../src/pages/PagePage", () => ({ PagePage: () => <OpenPage /> }));
vi.mock("../src/pages/SetupPage", () => ({ SetupPage: () => null }));
vi.mock("../src/pages/PasswordPages", () => ({ ForgotPasswordPage: () => <p>Forgot</p>, ResetPasswordPage: () => null }));
vi.mock("../src/pages/InvitePage", () => ({ InvitePage: () => null }));
vi.mock("../src/pages/HomePage", () => ({ HomePage: () => null, GuestHomePage: () => null }));
vi.mock("../src/pages/AdminPage", () => ({ AdminPage: () => null }));
vi.mock("../src/pages/SetupAssistant", () => ({ SetupAssistantPage: () => null }));
vi.mock("../src/pages/WorkspacePage", () => ({ WorkspacePage: () => null }));
vi.mock("../src/pages/TrashPage", () => ({ TrashPage: () => null }));
vi.mock("../src/pages/RemindersPage", () => ({ RemindersPage: () => null }));
vi.mock("../src/pages/PublicPage", () => ({ PublicPage: () => null }));
vi.mock("../src/pages/AccountPage", () => ({ AccountPage: () => null }));
vi.mock("../src/pages/OauthAuthorizePage", () => ({ OauthAuthorizePage: () => null }));
vi.mock("../src/pages/PublicFormPage", () => ({ PublicFormPage: () => null }));
vi.mock("../src/pages/DatabaseFormPage", () => ({ DatabaseFormPage: () => null }));
vi.mock("../src/pages/LibraryPage", () => ({ LibraryPage: () => null }));
vi.mock("../src/pages/SyncPage", () => ({ SyncPage: () => null, syncErrorText: () => "", useDesktopSync: () => ({}) }));
vi.mock("../src/tasks/TasksPage", () => ({ TasksPage: () => null }));
vi.mock("../src/lib/site", () => ({ domainSiteToken: () => null }));
vi.mock("../src/lib/branding", () => ({ BrandLogo: () => null, useBranding: () => ({}) }));
vi.mock("../src/lib/reminders", async (original) => ({ ...(await original<object>()), useReminderNotifications: () => {}, useReminders: () => ({ data: [] }) }));
vi.mock("../src/comments/queries", () => ({ useCommentNotifications: () => ({ data: [] }) }));
vi.mock("../src/plugins/registry", () => ({ usePlugins: () => {} }));
vi.mock("../src/plugins/PanelHost", () => ({ PanelHost: () => null }));
vi.mock("../src/components/SidebarLayout", () => ({
  MobileBar: () => null,
  SidebarLayout: ({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) => (
    <>
      {sidebar}
      {children}
    </>
  ),
}));
vi.mock("../src/components/SidebarShortcuts", () => ({ SidebarShortcuts: () => null }));
vi.mock("../src/components/Journal", () => ({ journalShortcutLabel: () => "", useDailyNotes: () => ({ enabled: false }), useJournalShortcut: () => {}, useOpenDailyNote: () => async () => {} }));
vi.mock("../src/components/RowPeek", () => ({ PeekProvider: ({ children }: { children: ReactNode }) => <>{children}</>, RowPeek: () => null }));
vi.mock("../src/components/appActions", () => ({ useAppActions: () => {} }));
vi.mock("../src/components/TemplateGallery", () => ({ TemplateGalleryHost: () => null }));
vi.mock("../src/components/OnboardingTour", () => ({ OnboardingTour: () => null }));
vi.mock("../src/components/WhatsNew", () => ({ WhatsNewDialog: () => null }));
vi.mock("../src/components/SearchDialog", () => ({ SearchDialog: () => null, useSearchShortcut: () => {} }));
vi.mock("../src/components/QuickCapture", () => ({ CapturePage: () => null, QuickCaptureDialog: () => null, captureShortcutLabel: () => "", useCaptureShortcut: () => {} }));
vi.mock("../src/components/FileImport", () => ({ FileImportDialog: () => null }));
vi.mock("../src/components/PageTree", () => ({ DRAG_TYPE: "page", FAVORITE_TYPE: "favorite", PageTree: () => null }));
vi.mock("../src/components/TabBar", () => ({ TabBar: () => null, useTabsSync: () => {} }));
vi.mock("../src/components/SpaceMove", () => ({ PendingSpaceMoveDialog: () => null, readDraggedSpace: () => null }));
vi.mock("../src/components/UpdateNotice", () => ({ useUpdateStatus: () => ({}) }));
vi.mock("../src/components/SyncStatus", () => ({ SyncStatus: () => null }));

import { App } from "../src/App";
import { useLiveDocument } from "../src/lib/liveDocument";
import { keys, usePage } from "../src/lib/queries";
import { press, propsOf, type FakeNode } from "./fakeDom";
import { drawApp, find, pass, queries, server, setup, teardown } from "./liveStandIn";

/** A page with its live connection, and a field in the place of its editor. */
function OpenPage() {
  const page = usePage("p1").data;
  return page ? <Editor page={page} /> : null;
}
function Editor({ page }: { page: PageDetail }) {
  useLiveDocument(page.id, { queryKey: keys.page(page.id), read: async (ask) => (await ask<{ page: PageDetail }>("/pages/p1?visit=false")).page, canEdit: atLeast(page.role, "editor") });
  return <textarea data-open-page="" autoFocus />;
}

let go: NavigateFunction;
function Go() {
  go = useNavigate();
  return null;
}
const open = async (at: string) => {
  await drawApp(
    <>
      <App />
      <Go />
    </>,
    at,
  );
};
/** Follows a link. */
const follow = async (to: string) => {
  act(() => void go(to));
  await pass(50);
};
const email = () => find("input");
const cursorIn = (node: FakeNode | null) => !!node && node.ownerDocument.activeElement === node;
const button = (text: string) => find("div")!.ownerDocument.body.querySelectorAll("button").find((b) => b.textContent.includes(text));

/** How one signs in here, and how long after a sign-out the server ends the connections: the stand-in knows neither. */
let signIn: object;
let endsAfter: number;
beforeEach(() => {
  setup();
  signIn = { needsSetup: false };
  endsAfter = 0;
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (body: object) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    if (url === "/api/setup") return json(signIn);
    if (url === "/api/auth/login") return json({ twoFactorRequired: true });
    if (url !== "/api/auth/logout") return others(url, init);
    server.signedIn = null;
    // The server ends the connections of this sign-in, also the one of the tab that signs out.
    setTimeout(() => server.end(), endsAfter);
    return json({});
  });
});
afterEach(teardown);

describe("the sign-in page that appears by itself, out of an open page", () => {
  it.each([
    ["the server ended the page's connection", () => server.end()],
    ["something is read again and finds no sign-in", () => act(() => void queries.invalidateQueries())],
  ])("leaves the cursor alone when %s", async (_, notice) => {
    await open("/page/p1");
    expect(cursorIn(find("[data-open-page]"))).toBe(true);
    server.signedIn = null;
    notice();
    await pass(1000);
    expect(email()).not.toBeNull();
    expect(cursorIn(email())).toBe(false);
    // Until the person turns to it: a link back to it is theirs.
    await follow("/forgot");
    await follow("/login");
    expect(cursorIn(email())).toBe(true);
  });

  it("puts the cursor into the form again when the person goes back to it from the code", async () => {
    await open("/page/p1");
    server.signedIn = null;
    server.end();
    await pass(1000);
    act(() => void propsOf(find("form")!).onSubmit({ preventDefault: () => {} }));
    await pass(100);
    expect(cursorIn(email())).toBe(true);
    act(() => press(button("Sign in with another account")));
    expect(propsOf(email()!).type).toBe("email");
    expect(cursorIn(email())).toBe(true);
  });

  it("puts the cursor into the form that the person asks for there", async () => {
    signIn = { needsSetup: false, sso: { label: "Ideas", passwordLogin: false } };
    await open("/page/p1");
    server.signedIn = null;
    server.end();
    await pass(1000);
    expect(email()).toBeNull();
    act(() => press(button("Sign in with a password")));
    expect(cursorIn(email())).toBe(true);
  });
});

describe("the sign-in page that a person comes to", () => {
  it.each(["/", "/page/p1", "/login"])("has the cursor in its first field on a first visit at %s", async (at) => {
    server.signedIn = null;
    await open(at);
    expect(cursorIn(email())).toBe(true);
  });

  it.each([
    ["before", 0],
    ["after", 500],
  ])("has it there after they signed out, also when the page's connection is ended %s the tab is done with it", async (_, after) => {
    await open("/page/p1");
    endsAfter = after;
    act(() => press(button("Sign out")));
    await pass(2000);
    expect(cursorIn(email())).toBe(true);
  });
});

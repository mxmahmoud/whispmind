import { act, useEffect, useRef, type ReactNode } from "react";
import { useLocation, useNavigate, type Location, type NavigateFunction } from "react-router-dom";
import { MutationObserver, useQuery } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_OPENED_HEADER, atLeast, t, type PageDetail } from "@whispmind/shared";

// Where the cursor is when the sign-in page appears. The app goes there by itself when the sign-in has ended, out of a
// page somebody may be typing into: what they go on typing must not land in the e-mail field. Whoever comes by
// themselves finds the cursor there. And where signing in leads: to the page that was asked for, but not to the one that
// somebody left by signing out, and after the first setup to the setup assistant.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

// A redirect acts a moment after it is drawn, and in a browser it depends on the moment what comes in between. The tests
// say it: `redirects.after` in milliseconds, 0 for at once.
const redirects = vi.hoisted(() => ({ after: 0 }));
vi.mock("react-router-dom", async (original) => {
  const router = await original<typeof import("react-router-dom")>();
  function Navigate({ to, replace, state }: { to: string; replace?: boolean; state?: unknown }) {
    const navigate = router.useNavigate();
    useEffect(() => {
      const leave = () => void navigate(to, { replace, state });
      if (redirects.after) setTimeout(leave, redirects.after);
      else leave();
      // One redirect may take another's place, but drawn again it is still the same one.
    }, [to]);
    return null;
  }
  return { ...router, Navigate };
});
/** What the app says in a box of its own, what it asks there, and what the person answers. */
const alerts = vi.hoisted(() => [] as string[]);
const asks = vi.hoisted(() => ({ questions: [] as string[], yes: false }));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  showAlert: async (message: string) => void alerts.push(message),
  askConfirm: async (message: string) => {
    asks.questions.push(message);
    return asks.yes;
  },
}));
// The device answers for the person when a passkey is asked for.
vi.mock("@simplewebauthn/browser", async (original) => ({ ...(await original<object>()), browserSupportsWebAuthn: () => true, startAuthentication: async () => ({}) }));

vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));

// The app with its frame, its sign-in and one open page. The other pages, and most of what is in the frame, are left out.
vi.mock("../src/pages/PagePage", () => ({ PagePage: () => <OpenPage /> }));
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
/** The element the pages scroll in, as far as the frame remembers where a page was left. */
const scroller = vi.hoisted(() => ({
  scrollTop: 0,
  scrollHeight: 5000,
  heard: new Set<() => void>(),
  scrollTo({ top }: { top: number }) {
    this.scrollTop = top;
  },
  addEventListener(_: string, listener: () => void) {
    this.heard.add(listener);
  },
  removeEventListener(_: string, listener: () => void) {
    this.heard.delete(listener);
  },
}));
vi.mock("../src/components/SidebarLayout", async () => {
  const { useScrollMemory } = await import("../src/lib/scrollMemory");
  function SidebarLayout({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
    useScrollMemory(useRef(scroller as unknown as HTMLElement));
    return (
      <>
        {sidebar}
        {children}
      </>
    );
  }
  return { MobileBar: () => null, SidebarLayout };
});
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
import { api } from "../src/lib/api";
import { useLiveDocument } from "../src/lib/liveDocument";
import { flush, sendOrQueue } from "../src/lib/offline";
import { TextSaver } from "../src/lib/pageText";
import { keys, usePage } from "../src/lib/queries";
import { useSession } from "../src/lib/session";
import { press, propsOf, type FakeNode } from "./fakeDom";
import { drawApp, find, pass, queries, says, server, setup, teardown, watch } from "./liveStandIn";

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
/** Where the app is. */
let here: Location;
let session: ReturnType<typeof useSession>;
function Go() {
  go = useNavigate();
  here = useLocation();
  session = useSession();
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
const submit = async () => {
  act(() => void propsOf(find("form")!).onSubmit({ preventDefault: () => {} }));
  await pass(1000);
};
const button = (text: string) => find("div")!.ownerDocument.body.querySelectorAll("button").find((b) => b.textContent.includes(text));

/** How one signs in here, and how long after a sign-out the server ends the connections: the stand-in knows neither. */
let signIn: object;
let endsAfter: number;
/** Who signs in next, and what they are here. */
let comes: { id: string; role: string };
/** What the password leads to: the code of an authenticator, which may come too late, or straight in. */
let code: "asked" | "late" | "none";
beforeEach(() => {
  setup();
  alerts.length = 0;
  Object.assign(asks, { questions: [], yes: false });
  redirects.after = 0;
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => setTimeout(() => draw(Date.now()), 16));
  vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  signIn = { needsSetup: false };
  endsAfter = 0;
  comes = { id: "alex", role: "member" };
  code = "asked";
  const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
  const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const letIn = () => {
    server.signedIn = comes.id;
    return json({});
  };
  vi.stubGlobal("fetch", async (url: string, init?: object) => {
    if (url === "/api/setup") return json(signIn);
    if (url === "/api/auth/login") return code === "none" ? letIn() : json({ twoFactorRequired: true });
    if (url === "/api/auth/login/2fa") return code === "late" ? json({ error: "challenge_expired", message: "Too late" }, 401) : letIn();
    if (url === "/api/auth/login/passkey/options") return json({ options: {} });
    if (url === "/api/auth/login/passkey") return letIn();
    if (url === "/api/auth/me" && server.signedIn === comes.id) return json({ user: { id: comes.id, name: comes.id, role: comes.role, locale: "en" } });
    // Signing out waits for what the frame asked for, and is therefore done after the app has seen that nobody is signed in.
    if (url === "/api/workspaces" && !server.signedIn) await new Promise((done) => setTimeout(done, 100));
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

  it("puts the cursor into the form again when the code came too late", async () => {
    code = "late";
    await open("/page/p1");
    server.signedIn = null;
    server.end();
    await pass(1000);
    expect(cursorIn(email())).toBe(false);
    await submit();
    expect(find("[data-two-factor-login]")).not.toBeNull();
    await submit();
    expect(find("[data-two-factor-login]")).toBeNull();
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

/** The app's redirect acts at once, or after everything else that a sign-in or a sign-out does. */
const ORDERS: [string, number][] = [
  ["at once", 0],
  ["last of all", 300],
];

describe("signing out by the button", () => {
  it.each(ORDERS)("leaves nothing of the page to whoever signs in next, with the app's redirect acting %s", async (_, after) => {
    await open("/page/p1");
    redirects.after = after;
    act(() => press(button("Sign out")));
    await pass(2000);
    expect(here.pathname).toBe("/login");
    expect(here.state?.from).toBeUndefined();
    expect(cursorIn(email())).toBe(true);
    comes = { id: "sam", role: "member" };
    code = "none";
    await submit();
    expect(find("[data-open-page]")).toBeNull();
    expect(here.pathname).toBe("/");
  });

  it("asks for a page again when the person goes back to it", async () => {
    await open("/tasks");
    await follow("/page/p1");
    act(() => press(button("Sign out")));
    await pass(2000);
    act(() => void go(-1));
    await pass(100);
    // They went there themselves, and are not typing into anything.
    expect(here.state?.from).toBe("/tasks");
    expect(cursorIn(email())).toBe(true);
  });

  it("still leads back when the server can't be reached for it, and the sign-in ends later by itself", async () => {
    await open("/page/p1");
    const others = fetch;
    vi.stubGlobal("fetch", async (url: string, init?: object) => {
      if (url === "/api/auth/logout") throw new TypeError("Failed to fetch");
      return others(url, init);
    });
    act(() => press(button("Sign out")));
    await pass(500);
    expect(here.pathname).toBe("/page/p1");
    server.signedIn = null;
    server.end();
    await pass(1000);
    expect(here.state?.from).toBe("/page/p1");
    expect(cursorIn(email())).toBe(false);
  });

  it("is over with the next sign-in: when that one ends by itself, it leads back", async () => {
    await open("/page/p1");
    act(() => press(button("Sign out")));
    await pass(2000);
    code = "none";
    await submit();
    await follow("/page/p1");
    server.signedIn = null;
    await pass(200);
    server.end();
    await pass(1000);
    expect(here.pathname).toBe("/login");
    expect(here.state?.from).toBe("/page/p1");
    expect(cursorIn(email())).toBe(false);
  });

  /** Whose the data on this device is, if any is kept (lib/offline.ts). */
  const kept = () => localStorage.getItem("whispmind-offline-user");
  const OFFLINE = t("offline.unavailable");
  /** Puts something between the app and the server: `then` is called with how to go on to it. */
  const between = (then: (url: string, method: string, onward: () => Promise<Response>) => Promise<Response>) => {
    const others = fetch as unknown as (url: string, init?: { method?: string }) => Promise<Response>;
    vi.stubGlobal("fetch", (url: string, init?: { method?: string }) => then(url, init?.method ?? "GET", () => others(url, init)));
  };
  const lost = () => {
    throw new TypeError("Failed to fetch");
  };

  it.each([
    ["is lost on its way", lost],
    ["is a proxy's 502", () => new Response("<h1>Bad gateway</h1>", { status: 502, headers: { "content-type": "text/html" } })],
  ])("is done, and leaves nothing on the device, when the server did it and its answer %s", async (_, answer) => {
    await open("/page/p1");
    expect(kept()).toBe("alex");
    between(async (url, _method, onward) => {
      const real = await onward();
      return url === "/api/auth/logout" ? answer() : real;
    });
    act(() => press(button("Sign out")));
    await pass(2000);
    expect(here.pathname).toBe("/login");
    expect(here.state?.from).toBeUndefined();
    expect(cursorIn(email())).toBe(true);
    expect(kept()).toBeNull();
    expect(alerts).toEqual([]);
  });

  it("does the same for an account that is deleted", async () => {
    await open("/page/p1");
    between(async (url, method, onward) => {
      if (url !== "/api/auth/me" || method !== "DELETE") return onward();
      server.signedIn = null;
      return lost();
    });
    act(() => void session.signOut(() => api("/auth/me", { method: "DELETE", body: { password: "x" } })));
    await pass(1000);
    expect(here.pathname).toBe("/login");
    expect(kept()).toBeNull();
  });

  it.each([
    ["the server never heard of it", (url: string, onward: () => Promise<Response>) => (url === "/api/auth/logout" ? lost() : onward())],
    [
      "only the browser's own copy says who is signed in",
      async (url: string, onward: () => Promise<Response>) => {
        if (url === "/api/auth/logout") return lost();
        const real = await onward();
        real.headers.set("x-whispmind-offline", "1");
        return real;
      },
    ],
    ["nothing can be asked at all", lost],
  ])("changes nothing and says so when %s", async (_, answer) => {
    await open("/page/p1");
    const page = find("[data-open-page]");
    between(async (url, _method, onward) => answer(url, onward));
    act(() => press(button("Sign out")));
    await pass(2000);
    expect(here.pathname).toBe("/page/p1");
    expect(find("[data-open-page]")).toBe(page);
    expect(kept()).toBe("alex");
    expect(alerts).toEqual([OFFLINE]);
  });

  it("changes nothing when the server refuses, and asks nothing more", async () => {
    await open("/page/p1");
    const asked = server.requests.length;
    const questions: string[] = [];
    between(async (url, method, onward) => {
      questions.push(`${method} ${url}`);
      return method === "DELETE" ? new Response(JSON.stringify({ error: "invalid_password", message: "Wrong password" }), { status: 400, headers: { "content-type": "application/json" } }) : onward();
    });
    let refused: unknown;
    act(() => void session.signOut(() => api("/auth/me", { method: "DELETE", body: { password: "x" } })).catch((e: unknown) => (refused = e)));
    await pass(1000);
    expect(refused).toMatchObject({ status: 400, message: "Wrong password" });
    expect(questions).toEqual(["DELETE /api/auth/me"]);
    expect(server.requests.length).toBe(asked);
    expect(here.pathname).toBe("/page/p1");
    expect(kept()).toBe("alex");
  });

  describe("with a change under way", () => {
    /** When the server was asked to end the sign-in, in milliseconds from the click. */
    let ended: number[];
    const start = async (answered: () => Promise<unknown>) => {
      await open("/page/p1");
      const clicked = Date.now();
      ended = [];
      between((url, _method, onward) => {
        if (url === "/api/auth/logout") ended.push(Date.now() - clicked);
        return onward();
      });
      void new MutationObserver(queries, { mutationFn: answered }).mutate();
      act(() => press(button("Sign out")));
    };

    it("waits until that is saved", async () => {
      await start(() => new Promise((done) => setTimeout(done, 1200)));
      await pass(1100);
      expect(ended).toEqual([]);
      expect(here.pathname).toBe("/page/p1");
      await pass(1000);
      expect(ended).toHaveLength(1);
      expect(here.pathname).toBe("/login");
    });

    it("waits three seconds at most, and once however often the button is pressed", async () => {
      await start(() => new Promise(() => {}));
      await pass(1000);
      act(() => press(button("Sign out")));
      await pass(1900);
      expect(ended).toEqual([]);
      await pass(2000);
      expect(ended).toHaveLength(1);
      expect(ended[0]).toBeGreaterThanOrEqual(3000);
      expect(ended[0]).toBeLessThan(3200);
      expect(here.pathname).toBe("/login");
    });
  });
});

describe("signing out while changes made without a connection still wait", () => {
  const PAGE = "/api/pages/p1";
  const OUT = "/api/auth/logout";
  /** What comes in place of the server's answer to such a change. */
  let instead: null | (() => Response | Promise<Response>);
  /** The server takes such a change and says nothing, until this is called. */
  let answer: () => void;
  const silent = () => new Promise<Response>((done) => (answer = () => done(json({}, 200))));
  // The app would go on waiting for it in the cases after this.
  afterEach(async () => {
    answer();
    await pass(50);
  });
  /** The changes and the ends of a sign-in that arrived, in their order. */
  let came: string[];
  const waiting = () => (JSON.parse(localStorage.getItem("whispmind-offline-queue") ?? "[]") as { body: object }[]).map(({ body }) => body);
  const json = (body: object, status: number) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  /** On an open page, with a title changed while the server was away. */
  const start = async () => {
    await open("/page/p1");
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    [instead, answer, came] = [null, () => {}, []];
    vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
      if (!server.reachable) throw new TypeError("Failed to fetch");
      if (url === PAGE && init.method === "PATCH") {
        came.push(init.body!);
        return instead ? instead() : json({}, 200);
      }
      if (url === OUT || init.method === "DELETE") came.push(url);
      if (init.method !== "DELETE") return others(url, init);
      server.signedIn = null;
      return json({}, 200);
    });
    server.reachable = false;
    await act(async () => void sendOrQueue("/pages/p1", { title: "On the train" }));
    await pass(50);
    expect(waiting()).toEqual([{ title: "On the train" }]);
  };
  const signOut = async (ms: number) => {
    act(() => press(button("Sign out")));
    await pass(ms);
  };
  /** Still signed in, on the same page, and the change waits as before. */
  const stays = () => {
    expect(here.pathname).toBe("/page/p1");
    expect(came).not.toContain(OUT);
    expect(waiting()).toEqual([{ title: "On the train" }]);
  };
  const isOut = () => {
    expect(here.pathname).toBe("/login");
    expect(waiting()).toEqual([]);
  };

  it("sends them first, and asks nothing", async () => {
    await start();
    server.reachable = true;
    await signOut(500);
    expect(came).toEqual(['{"title":"On the train"}', OUT]);
    expect([asks.questions, alerts]).toEqual([[], []]);
    isOut();
  });

  it("doesn't sign out without a connection, and says why", async () => {
    await start();
    await signOut(500);
    stays();
    expect(asks.questions).toEqual([]);
    expect(alerts).toEqual([t("offline.unavailable")]);
  });

  it("asks after three seconds when the server doesn't answer, and stays when the person would rather keep them", async () => {
    await start();
    server.reachable = true;
    instead = silent;
    await signOut(2900);
    expect(asks.questions).toEqual([]);
    await pass(300);
    expect(asks.questions).toEqual([t("offline.unsent", { count: 1 })]);
    await pass(1000);
    stays();
    expect(alerts).toEqual([]);
  });

  it("signs out without them once the person has agreed", async () => {
    await start();
    server.reachable = true;
    instead = () => new Response("<h1>Sign in to the proxy</h1>", { status: 401, headers: { "content-type": "text/html" } });
    asks.yes = true;
    await signOut(500);
    expect(asks.questions).toEqual([t("offline.unsent", { count: 1 })]);
    expect(came.at(-1)).toBe(OUT);
    isOut();
  });

  it("says which of them the server has refused", async () => {
    await start();
    server.reachable = true;
    instead = () => json({ error: "locked", message: "This page is locked." }, 423);
    await signOut(500);
    expect(alerts).toEqual([`${t("offline.failed", { count: 1 })}\nThis page is locked.`]);
    expect(asks.questions).toEqual([]);
    isOut();
  });

  it("sends also what is changed meanwhile", async () => {
    await start();
    server.reachable = true;
    instead = silent;
    await signOut(100);
    void new MutationObserver(queries, { mutationFn: () => sendOrQueue("/pages/p1", { icon: "A" }) }).mutate();
    await pass(50);
    instead = null;
    answer();
    await pass(500);
    expect(came).toEqual(['{"title":"On the train"}', '{"icon":"A"}', OUT]);
    isOut();
  });

  it("does the same before an account is deleted, which stays when the person would rather keep them", async () => {
    await start();
    server.reachable = true;
    instead = silent;
    const over: boolean[] = [];
    const remove = () => act(() => void session.signOut(() => api("/auth/me", { method: "DELETE" })).then((is) => over.push(is)));
    remove();
    await pass(3500);
    expect(over).toEqual([false]);
    stays();
    asks.yes = true;
    remove();
    await pass(4000);
    expect(over).toEqual([false, true]);
    expect(came.at(-1)).toBe("/api/auth/me");
    isOut();
  });
});

describe("signing in", () => {
  /** Opens an address while signed out. */
  const arrive = async (at: string) => {
    server.signedIn = null;
    await open(at);
    await pass(500);
    expect(here.pathname).toBe("/login");
  };

  describe.each(ORDERS)("with the app's redirect acting %s", (_, after) => {
    beforeEach(() => void (redirects.after = after));

    it.each(["/page/p1", "/page/p1?comment=c1", "/tasks", "/oauth/authorize?client_id=a&state=b"])("opens %s, which was asked for", async (at) => {
      code = "none";
      await arrive(at);
      await submit();
      expect(here.pathname + here.search).toBe(at);
    });

    it("opens it after an authenticator's code", async () => {
      await arrive("/page/p1");
      await submit();
      expect(find("[data-two-factor-login]")).not.toBeNull();
      await submit();
      expect(here.pathname).toBe("/page/p1");
    });

    it("opens it with a passkey", async () => {
      Object.assign(location, { origin: "http://app" });
      signIn = { needsSetup: false, passkeys: "http://app" };
      await arrive("/page/p1");
      act(() => press(button("Sign in with a passkey")));
      await pass(1000);
      expect(here.pathname).toBe("/page/p1");
    });

    it("opens Administration for an administrator", async () => {
      code = "none";
      comes = { id: "alex", role: "admin" };
      await arrive("/admin/sso");
      await submit();
      expect(here.pathname).toBe("/admin/sso");
    });

    it("opens the start page for a member who asked for Administration", async () => {
      code = "none";
      await arrive("/admin/sso");
      await submit();
      expect(here.pathname).toBe("/");
    });

    it("opens the page that was open when the sign-in ended by itself", async () => {
      code = "none";
      await open("/page/p1");
      server.signedIn = null;
      server.end();
      await pass(1000);
      await submit();
      expect(here.pathname).toBe("/page/p1");
    });
  });

  it("shows the same person nothing to type in before what they type can be sent", async () => {
    code = "none";
    await open("/page/p1");
    act(() => press(button("Sign out")));
    await pass(2000);
    // This device forgets what it had of the person before, which takes a moment.
    vi.stubGlobal("indexedDB", { databases: () => new Promise((done) => setTimeout(() => done([]), 200)) });
    act(() => void propsOf(find("form")!).onSubmit({ preventDefault: () => {} }));
    for (let waited = 0; (session.loading || !session.user) && waited < 1000; waited += 5) await pass(5);
    expect(session.user?.id).toBe("alex");
    const sent: string[] = [];
    const title = new TextSaver(
      async (text) => void sent.push(text),
      () => {},
    );
    title.type("Plans");
    await title.flush();
    expect(sent).toEqual(["Plans"]);
  });

  it.each(["//other.example/page/p1", "/\\other.example", "https://other.example/", "javascript:alert(1)", "page/p1", "", "/login", "/login/", "/Login?password", 7, null])(
    "opens the start page when what was asked for is %j",
    async (from) => {
      signIn = { needsSetup: false, sso: { label: "Ideas", passwordLogin: true } };
      code = "none";
      server.signedIn = null;
      await open("/login");
      act(() => void go("/login", { replace: true, state: { from } }));
      await pass(50);
      expect(propsOf(find("[data-sso-login]")!.querySelector("a")!).href).toBe("/api/auth/sso/start?next=%2F");
      await submit();
      expect(here.pathname).toBe("/");
    },
  );

  it("hands the page that was asked for on to a single sign-on, which leads there itself", async () => {
    signIn = { needsSetup: false, sso: { label: "Ideas", passwordLogin: true } };
    await arrive("/page/p1?comment=c1");
    expect(propsOf(find("[data-sso-login]")!.querySelector("a")!).href).toBe("/api/auth/sso/start?next=%2Fpage%2Fp1%3Fcomment%3Dc1");
  });

  describe.each(ORDERS)("from a link to one block, with the app's redirect acting %s", (_, after) => {
    beforeEach(() => {
      redirects.after = after;
      code = "none";
    });

    it.each(["/page/p1#block-b1", "/page/p1?comment=c1#task-3"])("opens %s at that place", async (at) => {
      await arrive(at);
      await submit();
      expect(here.pathname + here.search + here.hash).toBe(at);
    });

    it("leads back there when the sign-in ended by itself", async () => {
      await open("/page/p1#block-b1");
      server.signedIn = null;
      server.end();
      await pass(1000);
      expect(here.pathname).toBe("/login");
      await submit();
      expect(here.pathname + here.hash).toBe("/page/p1#block-b1");
    });
  });

  it("hands the place in the page on to a single sign-on too", async () => {
    signIn = { needsSetup: false, sso: { label: "Ideas", passwordLogin: true } };
    await arrive("/page/p1#block-b1");
    expect(propsOf(find("[data-sso-login]")!.querySelector("a")!).href).toBe("/api/auth/sso/start?next=%2Fpage%2Fp1%23block-b1");
  });

  it.each(["//other.example/page/p1#block-b1", "/\\other.example#block-b1", "https://other.example/#/page/p1", "#block-b1", "/login#block-b1", "/login/#/page/p1"])(
    "opens the start page when what was asked for is %j, whatever comes after the #",
    async (from) => {
      code = "none";
      server.signedIn = null;
      await open("/login");
      act(() => void go("/login", { replace: true, state: { from } }));
      await pass(50);
      await submit();
      expect(here.pathname + here.hash).toBe("/");
    },
  );

  it.each(["//app.invalid/page/p1", "//app.invalid:80//x", "//user@app.invalid/x", "/.//app.invalid/x"])("opens the start page when what was asked for is %j, and hands nothing else on to a single sign-on", async (from) => {
    signIn = { needsSetup: false, sso: { label: "Ideas", passwordLogin: true } };
    code = "none";
    server.signedIn = null;
    await open("/login");
    act(() => void go("/login", { replace: true, state: { from } }));
    await pass(50);
    expect(propsOf(find("[data-sso-login]")!.querySelector("a")!).href).toBe("/api/auth/sso/start?next=%2F");
    await submit();
    expect(here.pathname).toBe("/");
  });
});

describe("the first setup", () => {
  /** Where the app has been since the form was sent. */
  let been: string[];
  /** The name and the logo of the instance, which the form shows too, are read again with the session. */
  function Named() {
    const { pathname } = useLocation();
    useQuery({ queryKey: ["branding"], queryFn: () => api("/branding") });
    if (been.at(-1) !== pathname) been.push(pathname);
    return null;
  }

  // Nobody waits for the name and the logo to draw the app: their answer may come before that or after it.
  describe.each([
    ["early", 5],
    ["late", 60],
  ])("with the instance's name coming %s", (_, late) => {
    it.each(ORDERS)("leads to the setup assistant, and nowhere else before, with the app's redirect acting %s", async (_, after) => {
      signIn = { needsSetup: true };
      server.signedIn = null;
      comes = { id: "alex", role: "admin" };
      const others = fetch as unknown as (url: string, init?: { method?: string }) => Promise<Response>;
      vi.stubGlobal("fetch", async (url: string, init?: { method?: string }) => {
        await new Promise((done) => setTimeout(done, url === "/api/branding" ? late : 5));
        if (url !== "/api/setup" || init?.method !== "POST") return others(url, init);
        // The first account is an administrator, and signed in at once.
        signIn = { needsSetup: false };
        server.signedIn = comes.id;
        return new Response("{}", { headers: { "content-type": "application/json" } });
      });
      been = [];
      await drawApp(
        <>
          <App />
          <Go />
          <Named />
        </>,
      );
      expect(here.pathname).toBe("/setup");
      redirects.after = after;
      been = [];
      await submit();
      expect(here.pathname).toBe("/admin/setup");
      expect(been).toEqual(["/setup", "/admin/setup"]);
    });
  });

  it("is over then: its address leads to the start page once the app is loaded anew", async () => {
    comes = { id: "alex", role: "admin" };
    await open("/setup");
    expect(here.pathname).toBe("/");
  });
});

describe("where the pages were left", () => {
  /** Leaves a page at 2100, and goes on to another. */
  const readOn = async () => {
    await open("/tasks");
    await follow("/page/p1");
    scroller.scrollTop = 2100;
    for (const listener of scroller.heard) listener();
    await follow("/page/p2");
    expect(scroller.scrollTop).toBe(0);
  };
  const byButton = async () => {
    act(() => press(button("Sign out")));
    await pass(2000);
  };
  const byItself = async () => {
    server.signedIn = null;
    server.end();
    await pass(1000);
  };

  it.each([
    ["forgotten once somebody signs out, for the next person", byButton, "sam", 0],
    ["forgotten once somebody signs out, also when the same person comes back", byButton, "alex", 0],
    ["forgotten for another person after a sign-in that ended by itself", byItself, "sam", 0],
    ["kept for the same person after a sign-in that ended by itself", byItself, "alex", 2100],
  ])("is %s", async (_, end, next, height) => {
    await readOn();
    await end();
    expect(here.pathname).toBe("/login");
    comes = { id: next, role: "member" };
    code = "none";
    await submit();
    act(() => void go(-1));
    await pass(1000);
    expect(here.pathname).toBe("/page/p1");
    expect(scroller.scrollTop).toBe(height);
  });
});

describe("a title changed without a connection, before the sign-in ends by itself", () => {
  it.each([
    ["sent once the same person signs in again, and not before", "alex", [{ title: "On the train" }]],
    ["not sent for another person who signs in", "sam", []],
  ])("is %s", async (_, next, arrives) => {
    await open("/page/p1");
    const others = fetch as unknown as (url: string, init?: { method?: string }) => Promise<Response>;
    const came: { body: object; as: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { method?: string; body?: string } = {}) => {
      const answer = await others(url, init);
      if (init.method === "PATCH") came.push({ body: JSON.parse(init.body!) as object, as: server.signedIn });
      return answer;
    });
    server.drop();
    await act(async () => void sendOrQueue("/pages/p1", { title: "On the train" }));
    await pass(100);
    // The connection is back, and the sign-in is over. What waits is tried first (startOfflineSync), and the server asked
    // who is signed in before any of it is sent.
    Object.assign(server, { reachable: true, signedIn: null });
    await act(async () => void flush());
    await pass(100);
    act(() => void queries.invalidateQueries());
    await pass(1000);
    expect(here.pathname).toBe("/login");
    expect(came).toEqual([]);
    comes = { id: next, role: "member" };
    code = "none";
    await submit();
    expect(came).toEqual(arrives.map((body) => ({ body, as: next })));
  });
});

describe("the app says that its person has opened it, which makes the sign-in last", () => {
  /** What was said each time the server was asked who is signed in. */
  let said: boolean[];
  /** The first so many of these get no answer. */
  let lost: number;
  /** The first so many are answered by the service worker, from this device's copy. */
  let copied: number;
  beforeEach(() => {
    said = [];
    lost = 0;
    copied = 0;
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string, init: { headers?: Record<string, string> } = {}) => {
      if (url === "/api/auth/me") {
        said.push(APP_OPENED_HEADER in (init.headers ?? {}));
        if (lost && lost--) throw new TypeError("Failed to fetch");
        if (copied && copied--) {
          const kept = await others(url, init);
          return new Response(kept.body, { headers: { "content-type": "application/json", "x-whispmind-offline": "1" } });
        }
      }
      return others(url, init);
    });
  });

  it("with the page's first question, and not when it asks again by itself", async () => {
    await open("/page/p1");
    expect(said).toEqual([true]);
    // Everything is read anew, as after changes that waited for the connection; and the connection is ended.
    act(() => void queries.invalidateQueries());
    await pass(1000);
    server.end();
    await pass(5000);
    act(() => void session.refresh());
    await pass(1000);
    expect(said.length).toBeGreaterThan(2);
    expect(said.slice(1)).not.toContain(true);
  });

  it("until that is answered, when the server is away at first", async () => {
    lost = 2;
    await open("/page/p1");
    await pass(8000);
    act(() => void queries.invalidateQueries());
    await pass(1000);
    expect(said).toEqual([true, true, true, false]);
  });

  it("until the server itself answers, when this device's copy did so at first", async () => {
    copied = 1;
    await open("/page/p1");
    expect(find("[data-open-page]")).not.toBeNull();
    // The connection comes back, and everything is read anew.
    act(() => void queries.invalidateQueries());
    await pass(1000);
    act(() => void queries.invalidateQueries());
    await pass(1000);
    expect(said).toEqual([true, true, false]);
  });

  it("but not for a page that is loaded out of sight", async () => {
    Object.assign(document, { visibilityState: "hidden" });
    await open("/page/p1");
    expect(find("[data-open-page]")).not.toBeNull();
    expect(said).toEqual([false]);
  });

  it("and not once nobody turned out to be signed in", async () => {
    server.signedIn = null;
    await open("/page/p1");
    code = "none";
    await submit();
    expect(find("[data-open-page]")).not.toBeNull();
    expect(said).toEqual([true, false]);
  });

  /** The window goes out of sight for so many hours, and somebody comes back to it. */
  const away = async (hours: number) => {
    Object.assign(document, { visibilityState: "hidden" });
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    // At once: hours in small steps would take long. The live connections are left out of it.
    vi.setSystemTime(Date.now() + hours * 3_600_000);
    Object.assign(document, { visibilityState: "visible" });
    act(() => void window.dispatchEvent(new Event("visibilitychange")));
    await pass(1000);
  };
  const times = () => said.filter(Boolean).length;

  it("when somebody comes back to a window that was never loaded anew, once a day at most", async () => {
    await open("/page/p1");
    expect(times()).toBe(1);
    await away(23);
    expect(times()).toBe(1);
    await away(2);
    expect(times()).toBe(2);
    await away(1);
    await away(20);
    expect(times()).toBe(2);
    await away(4);
    expect(times()).toBe(3);
    expect(find("[data-open-page]")).not.toBeNull();
  });

  it("again the next time, when the server didn't hear of it", async () => {
    await open("/page/p1");
    lost = 1;
    await away(25);
    expect(times()).toBe(2);
    copied = 1;
    await away(1);
    expect(times()).toBe(3);
    await away(1);
    expect(times()).toBe(4);
    await away(1);
    expect(times()).toBe(4);
  });

  it("when a page that was loaded out of sight is looked at", async () => {
    Object.assign(document, { visibilityState: "hidden" });
    await open("/page/p1");
    expect(times()).toBe(0);
    await away(0);
    expect(times()).toBe(1);
    await away(1);
    expect(times()).toBe(1);
  });

  it("but not while nobody is signed in, nor on a public page", async () => {
    server.signedIn = null;
    await open("/login");
    expect(times()).toBe(1);
    await away(48);
    expect(times()).toBe(1);
    server.signedIn = "alex";
    act(() => void session.refresh());
    await pass(1000);
    for (const path of ["/p/token", "/f/token", "/form/token"]) {
      await follow(path);
      await away(48);
      expect(times()).toBe(1);
    }
    await follow("/page/p1");
    await away(48);
    expect(times()).toBe(2);
  });
});

describe("the app while the server can't say who is signed in", () => {
  const AWAY = t("sync.error.unreachable") + t("editor.reconnecting");
  const json = (status: number, body: object = { error: "internal", message: "Something went wrong" }) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  /** What comes in place of the server's answer, by the address, and how many times. */
  let instead: Record<string, { times: number; answer: () => Response }>;
  /** When each address was asked, in seconds. */
  let asked: Record<string, number[]>;
  beforeEach(() => {
    instead = {};
    asked = {};
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    const start = Date.now();
    vi.stubGlobal("fetch", async (url: string, init?: object) => {
      (asked[url] ??= []).push(Math.round((Date.now() - start) / 1000));
      const other = instead[url];
      if (!other?.times) return others(url, init);
      other.times--;
      await new Promise((done) => setTimeout(done, 30));
      return other.answer();
    });
  });
  const fail = (path: string, times: number, answer = () => json(503)) => void (instead[`/api${path}`] = { times, answer });

  it.each<[string, () => Response]>([
    ["503", () => json(503)],
    ["500", () => json(500)],
    ["429", () => json(429)],
    ["a page of something in between", () => new Response("<h1>Sign in to the proxy</h1>", { headers: { "content-type": "text/html" } })],
    [
      "nothing at all",
      () => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ])("says so, asks again and opens the page that was asked for, after an answer of %s", async (_, answer) => {
    fail("/auth/me", 2, answer);
    await open("/page/p1");
    expect(email()).toBeNull();
    expect(says()).toBe(AWAY);
    expect(find("[role='status']")?.textContent).toBe(t("editor.reconnecting"));
    // Without a word in between that it is loading, also while it asks.
    expect(await watch(5500)).toEqual([AWAY]);
    expect(here.pathname).toBe("/page/p1");
    await pass(1500);
    expect(find("[data-open-page]")).not.toBeNull();
    expect(here.pathname).toBe("/page/p1");
    expect(asked["/api/auth/me"]).toEqual([0, 2, 6]);
  });

  it("asks less and less often, and no more once it knows", async () => {
    fail("/auth/me", 7);
    await open("/page/p1");
    await pass(120_000);
    expect(find("[data-open-page]")).not.toBeNull();
    expect(asked["/api/auth/me"]).toEqual([0, 2, 6, 12, 20, 30, 40, 50]);
    expect(asked["/api/setup"]).toEqual([0]);
  });

  it("goes to the sign-in page once the server says that nobody is, which leads back", async () => {
    server.signedIn = null;
    fail("/auth/me", 1);
    await open("/page/p1?comment=c1");
    expect(says()).toBe(AWAY);
    await pass(2500);
    expect(here.pathname).toBe("/login");
    expect(here.state?.from).toBe("/page/p1?comment=c1");
    expect(email()).not.toBeNull();
  });

  it("goes to the first setup once a server without accounts says so", async () => {
    server.signedIn = null;
    signIn = { needsSetup: true };
    fail("/setup", 1);
    await open("/");
    expect(says()).toBe(AWAY);
    expect(here.pathname).toBe("/");
    await pass(2500);
    expect(here.pathname).toBe("/setup");
  });

  // Some close the address of the first setup once that is done: everything else works.
  it.each([403, 404])("shows the sign-in page, where signing in works, when the setup alone is refused for good (%i)", async (status) => {
    server.signedIn = null;
    code = "none";
    fail("/setup", Infinity, () => json(status));
    await open("/page/p1");
    expect(here.pathname).toBe("/login");
    expect(email()).not.toBeNull();
    const before = asked["/api/setup"]!.length;
    await pass(60_000);
    expect(asked["/api/setup"]).toHaveLength(before);
    await submit();
    expect(here.pathname).toBe("/page/p1");
    expect(find("[data-open-page]")).not.toBeNull();
  });

  it("stays as it is for somebody signed in when only the setup can't be asked about, and doesn't go on asking", async () => {
    fail("/setup", Infinity);
    await open("/page/p1");
    const page = find("[data-open-page]");
    expect(page).not.toBeNull();
    const shown = says();
    expect(await watch(15_000)).toEqual([shown]);
    expect(find("[data-open-page]")).toBe(page);
    expect(asked["/api/setup"]).toEqual([0]);
  });

  it("comes back to the open page when everything is read anew, as after a saved setting", async () => {
    await open("/page/p1");
    fail("/auth/me", 1);
    act(() => void queries.resetQueries());
    await pass(500);
    expect(says()).toBe(AWAY);
    expect(here.pathname).toBe("/page/p1");
    await pass(2500);
    expect(find("[data-open-page]")).not.toBeNull();
    expect(here.pathname).toBe("/page/p1");
  });

  it("keeps the page when it knew the person, and only reads them again", async () => {
    await open("/page/p1");
    const page = find("[data-open-page]");
    fail("/auth/me", 1);
    act(() => void queries.invalidateQueries({ queryKey: ["me"] }));
    await pass(5000);
    expect(find("[data-open-page]")).toBe(page);
    // Read again by that, and by nothing else.
    expect(asked["/api/auth/me"]).toHaveLength(2);
  });

  it("opens from the browser's own copy of the answer, as without a network", async () => {
    fail("/auth/me", Infinity, () => {
      const copy = json(200, { user: { id: "alex", name: "Alex", role: "member", locale: "en" } });
      copy.headers.set("x-whispmind-offline", "1");
      return copy;
    });
    await open("/page/p1");
    expect(find("[data-open-page]")).not.toBeNull();
    await pass(30_000);
    expect(asked["/api/auth/me"]).toEqual([0]);
  });

  it("leaves the way to another server open in the Android app", async () => {
    const go = vi.fn();
    vi.stubGlobal("whispmindApp", { switchServer: go });
    fail("/auth/me", Infinity);
    await open("/page/p1");
    act(() => press(find("[data-switch-server]")!));
    expect(go).toHaveBeenCalledTimes(1);
  });
});

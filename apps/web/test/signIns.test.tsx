import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleResolver, t, type SignIn, type SignIns } from "@whispmind/shared";

vi.hoisted(() => {
  // The shared UI components read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
});

// What the list asks the server, and what this browser holds of its notifications.
const server = vi.hoisted(() => ({
  calls: [] as string[],
  list: { signIns: [], onlyNotified: 0 } as unknown as SignIns,
  /** Whose notifications go to this browser; null: nobody's. */
  notified: null as string | null,
  user: "u1",
  away: false,
  refusal: null as Error | null,
  broken: false,
}));
vi.mock("../src/lib/api", async (original) => {
  const real = await original<typeof import("../src/lib/api")>();
  return {
    ...real,
    api: async (path: string, init: { method?: string } = {}) => {
      const method = init.method ?? "GET";
      server.calls.push(`${method} ${path}`);
      if (server.away) throw new real.ApiError(0, "offline", "You're offline");
      if (server.broken) throw new real.ApiError(500, "internal", "Something went wrong");
      if (method === "DELETE" && server.refusal) throw server.refusal;
      if (path === "/reminders/push-subscriptions/here") return { on: server.notified === server.user, user: server.user };
      if (path === "/reminders/push-subscriptions") return void (server.notified = method === "POST" ? server.user : null);
      if (method === "GET") return server.list;
      const id = path.split("/")[3];
      server.list = { signIns: server.list.signIns.filter((s) => (id ? s.id !== id : s.current)), onlyNotified: id ? server.list.onlyNotified : 0 };
      return { ok: true };
    },
  };
});
vi.mock("../src/lib/session", () => ({ useSession: () => ({ signOut: (end: () => Promise<unknown>) => end() }) }));
vi.mock("../src/lib/confirm", async () => {
  const { standIn } = await import("./routineStandIn");
  return { askConfirm: standIn.confirm, showAlert: standIn.alert };
});

import { deviceName, SignInsPanel } from "../src/components/SignIns";
import { keepPush } from "../src/lib/pushHere";
import { pushState } from "../src/lib/reminders";
import { propsOf } from "./fakeDom";
import { all, button, click, doc, draw, one, setup, standIn, teardown } from "./routineStandIn";

const signIn = (id: string, over: Partial<SignIn> = {}): SignIn => ({
  id,
  device: { app: false, browser: "Chrome", system: "Android" },
  createdAt: "2026-11-02T12:00:00.000Z",
  lastOpenedAt: "2026-12-01T12:00:00.000Z",
  current: false,
  ...over,
});
const LAPTOP = signIn("laptop", { device: { app: false, browser: "Firefox", system: "Linux" }, current: true });
const PHONE = signIn("phone");

/** This browser took part in the server's notifications once, or never. */
function browser(subscribed: boolean) {
  const kept = new Map<string, string>();
  const sub = { endpoint: "https://push.example.com/here", toJSON: () => ({ endpoint: "https://push.example.com/here", keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => true };
  const registration = { pushManager: { getSubscription: async () => (subscribed ? sub : null) } };
  vi.stubGlobal("navigator", { userAgent: "", platform: "Linux", serviceWorker: { getRegistration: async () => registration } });
  vi.stubGlobal("Notification", Object.assign(class {}, { permission: "granted" }));
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  Object.assign(window, { isSecureContext: true, PushManager: {}, Notification: {} });
}

beforeEach(() => {
  setup();
  Object.assign(server, { list: { signIns: [LAPTOP, PHONE], onlyNotified: 0 }, notified: null, user: "u1", away: false, broken: false, refusal: null });
  server.calls.length = 0;
  browser(false);
  setLocaleResolver(() => "en");
});
afterEach(teardown);

const lines = () => all("[data-sign-in]").map((row) => row.textContent);
const signOutOf = (id: string) => one("button", one(`[data-sign-in='${id}']`));
const changes = () => server.calls.filter((c) => c.startsWith("DELETE"));

describe("where one is signed in", () => {
  it("shows each device with its dates, and marks this one", async () => {
    await draw(<SignInsPanel />);
    expect(lines()).toEqual([
      "Firefox on LinuxThis deviceSigned in on Nov 2, 2026 · last opened on Dec 1, 2026Sign out",
      "Chrome on AndroidSigned in on Nov 2, 2026 · last opened on Dec 1, 2026Sign out",
    ]);
    // Which one a button is for is said, not only seen.
    expect(propsOf(signOutOf("phone"))["aria-label"]).toBe("Sign out “Chrome on Android”");
    // Two phones may have the same name: the dates tell them apart.
    const dates = propsOf(signOutOf("phone"))["aria-describedby"];
    expect(all("div").find((el) => propsOf(el).id === dates)?.textContent).toBe("Signed in on Nov 2, 2026 · last opened on Dec 1, 2026");
  });

  it("names a device by what is known of it", () => {
    expect(deviceName({ app: true, browser: null, system: "Android" })).toBe("Whispmind app on Android");
    expect(deviceName({ app: true, browser: null, system: null })).toBe("Whispmind app");
    expect(deviceName({ app: false, browser: null, system: "iPhone" })).toBe("iPhone");
    expect(deviceName({ app: false, browser: "Firefox", system: null })).toBe("Firefox");
    expect(deviceName(null)).toBe("Unknown device");
  });

  it("says nothing of an opening that isn't known", async () => {
    server.list = { signIns: [{ ...LAPTOP, lastOpenedAt: null, device: null }], onlyNotified: 0 };
    await draw(<SignInsPanel />);
    expect(lines()).toEqual(["Unknown deviceThis deviceSigned in on Nov 2, 2026Sign out"]);
  });

  it("signs one device out after a question, and the keyboard stays with the list", async () => {
    await draw(<SignInsPanel />);
    standIn.answers.push(false);
    await click(signOutOf("phone"));
    expect(standIn.questions).toEqual([t("devices.confirm", { name: "Chrome on Android" })]);
    expect(changes()).toEqual([]);
    await click(signOutOf("phone"));
    expect(changes()).toEqual(["DELETE /auth/sessions/phone"]);
    expect(lines()).toHaveLength(1);
    expect(doc.activeElement).toBe(one("[data-sign-ins]"));
  });

  it("offers everywhere else only where there is something else", async () => {
    await draw(<SignInsPanel />);
    await click(one("[data-sign-out-others]"));
    expect(standIn.questions).toEqual([t("devices.confirmOthers")]);
    expect(changes()).toEqual(["DELETE /auth/sessions"]);
    expect(lines()).toHaveLength(1);
    expect(one("[data-sign-out-others]")).toBeUndefined();
  });

  it("offers it too for devices that only get notifications, and says how many", async () => {
    server.list = { signIns: [LAPTOP], onlyNotified: 2 };
    await draw(<SignInsPanel />);
    expect(one("[data-only-notified]").textContent).toBe(`${t("devices.onlyNotifiedLine", { count: 2 })} ${t("devices.onlyNotified", { count: 2 })}`);
    await click(one("[data-sign-out-others]"));
    expect(one("[data-only-notified]")).toBeUndefined();
  });

  it("signs this device out as the button in the sidebar does, its notifications first", async () => {
    browser(true);
    server.notified = "u1";
    await draw(<SignInsPanel />);
    server.calls.length = 0;
    await click(signOutOf("laptop"));
    expect(server.calls).toEqual(["DELETE /reminders/push-subscriptions", "POST /auth/logout"]);
    expect(standIn.questions).toEqual([]);
  });

  it("turns the Android app's own notifications off when it signs this device out there", async () => {
    const asked: { id: number; do: string }[] = [];
    const listeners: ((e: { data: unknown }) => void)[] = [];
    const notices = {
      postMessage: (text: string) => {
        const { id, do: what } = JSON.parse(text);
        asked.push({ id, do: what });
        server.calls.push(`app ${what}`);
        queueMicrotask(() => listeners.forEach((l) => l({ data: JSON.stringify({ id, state: "off" }) })));
      },
      addEventListener: (_: string, l: (e: { data: unknown }) => void) => void listeners.push(l),
    };
    vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, speech: undefined, notices }));
    await draw(<SignInsPanel />);
    server.calls.length = 0;
    await click(signOutOf("laptop"));
    expect(server.calls).toEqual(["app off", "POST /auth/logout"]);
  });

  it("says why it couldn't, and reads the list again", async () => {
    server.refusal = new Error("This device is no longer signed in.");
    await draw(<SignInsPanel />);
    server.calls.length = 0;
    await click(signOutOf("phone"));
    expect(doc.body.textContent).toContain("This device is no longer signed in.");
    expect(server.calls).toEqual(["DELETE /auth/sessions/phone", "GET /auth/sessions"]);
    expect(button("Sign out")).toBeDefined();
  });
});

describe("the notifications of this browser", () => {
  const HERE = "POST /reminders/push-subscriptions/here";
  const ON = "POST /reminders/push-subscriptions";
  let now = Date.now();
  /** How they stand more than a minute later. */
  const later = () => {
    vi.spyOn(Date, "now").mockReturnValue((now += 61_000));
    return pushState();
  };
  afterEach(() => void vi.restoreAllMocks());

  it("are told to the server when the app is opened, and nothing is asked where there are none", async () => {
    await keepPush();
    expect(server.calls).toEqual([]);
    browser(true);
    server.notified = "u1";
    await keepPush();
    expect(server.calls).toEqual([HERE]);
  });

  it("are off once the server has ended them, though the browser still holds its side", async () => {
    browser(true);
    server.notified = "u1";
    expect(await later()).toBe("on");
    server.notified = null;
    expect(await later()).toBe("off");
    // Without an answer, nothing says that they ended.
    server.away = true;
    expect(await later()).toBe("on");
    Object.assign(server, { away: false, broken: true });
    expect(await later()).toBe("on");
  });

  it("are asked about once a minute at most, however often somebody comes back to the page", async () => {
    browser(true);
    server.notified = "u1";
    await later();
    server.calls.length = 0;
    server.notified = null;
    for (let i = 0; i < 5; i++) expect(await pushState()).toBe("on");
    expect(server.calls).toEqual([]);
    expect(await later()).toBe("off");
    expect(await pushState()).toBe("off");
    expect(server.calls).toEqual([HERE]);
    // Not when the server can't be reached either.
    server.away = true;
    await later();
    await pushState();
    expect(server.calls).toEqual([HERE, HERE]);
    // Whoever signs in, or turns them on, hears nothing from before.
    Object.assign(server, { away: false, notified: "u1", user: "u2" });
    await keepPush();
    expect(await pushState()).toBe("off");
  });

  it("come back when the person who had turned them on signs in again, and for nobody else", async () => {
    browser(true);
    server.notified = "u1";
    await keepPush();
    // Signed out from another device; then somebody else signs in here.
    Object.assign(server, { notified: null, user: "u2" });
    server.calls.length = 0;
    await keepPush();
    expect(server.calls).toEqual([HERE]);
    server.user = "u1";
    await keepPush();
    expect(server.calls).toEqual([HERE, HERE, ON]);
    expect(server.notified).toBe("u1");
  });

  it("don't keep the app from opening when the server is away", async () => {
    browser(true);
    server.away = true;
    await expect(keepPush()).resolves.toBeUndefined();
  });
});

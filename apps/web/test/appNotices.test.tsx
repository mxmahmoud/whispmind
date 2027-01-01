import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Notifications on this device: what the page says where there are none, and the Android app's own, which a stand-in takes the
// place of here (apps/desktop/android/Notices.kt): `whispmindApp.notices`, messages in JSON both ways.

vi.hoisted(() => {
  // The language reads the page as it loads.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
const alerts = vi.hoisted(() => [] as string[]);
vi.mock("../src/lib/confirm", async (original) => ({ ...(await original<object>()), showAlert: async (message: string) => void alerts.push(message) }));

import { LOCALES, setLocaleResolver, t, tIn, type CommentNotification, type Reminder } from "@whispmind/shared";
import { appNoticesHere, useAppNotices } from "../src/lib/appNotices";
import { disablePush, enablePush, pushState } from "../src/lib/reminders";
import { PushSwitch } from "../src/pages/RemindersPage";
import { press, propsOf, type FakeNode } from "./fakeDom";
import { draw, find, pass, says, setup, teardown } from "./liveStandIn";

const CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36";
const PHONE = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/150.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15";

/** A browser without notifications, unless `more` has them. */
function browser(userAgent: string, { secure = true, ...more }: Record<string, unknown> = {}) {
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 0, ...more });
  Object.assign(window, { isSecureContext: secure });
}

type Message = { id?: number; do: string; user?: string; of?: string };
/** The app: what it was asked, and what it answers by itself. */
function app(answers: Record<string, string | null> = {}) {
  const asked: Message[] = [];
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const says = (id: number, state: unknown) => listeners.forEach((l) => l({ data: JSON.stringify({ id, state }) }));
  const notices = {
    postMessage: (text: string) => {
      const message = JSON.parse(text) as Message;
      asked.push(message);
      const state = answers[message.do];
      if (state && message.id) queueMicrotask(() => says(message.id!, state));
    },
    addEventListener: (_: string, listener: (e: { data: unknown }) => void) => void listeners.push(listener),
  };
  vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, speech: undefined, notices }));
  return { asked, answers, says, done: () => asked.map((m) => m.do) };
}

beforeEach(setup);
afterEach(teardown);

/** The buttons there are, but for the help sign. */
const buttons = () => [...(find("[data-push]")?.querySelectorAll("button") ?? [])].filter((b) => !b.hasAttribute("data-help-sign"));

describe("where this device has no notifications", () => {
  const shows = async () => {
    await draw(<PushSwitch user="u1" />);
    await pass(5);
    // No button but the help sign, which says what to do.
    expect(buttons()).toEqual([]);
    return says();
  };

  it.each([
    ["in a browser on a computer", CHROME, {}, "unsupported", "reminders.notifyUnsupported"],
    ["in a browser on Android", PHONE, {}, "unsupportedAndroid", "reminders.notifyUnsupportedAndroid"],
    ["on a page without HTTPS", CHROME, { secure: false }, "insecure", "reminders.notifyInsecure"],
    ["on a page without HTTPS on Android", PHONE, { secure: false }, "insecureAndroid", "reminders.notifyInsecureAndroid"],
    ["in a tab on an iPhone", IPHONE, {}, "iphone", "reminders.notifyIphone"],
    ["in a tab on an iPad, which gives itself out as a Mac", MAC, { maxTouchPoints: 5 }, "iphone", "reminders.notifyIphone"],
    ["on a Mac", MAC, {}, "unsupported", "reminders.notifyUnsupported"],
    ["on the home screen of an iPhone that is too old", IPHONE, { standalone: true }, "iphoneOld", "reminders.notifyIphoneOld"],
  ] as const)("says what is true there: %s", async (_, agent, more, state, text) => {
    browser(agent, more);
    expect(await pushState("u1")).toBe(state);
    expect(await shows()).toContain(t(text));
  });

  it("speaks of the home screen of an iPhone nowhere else, and of a browser not in an app", () => {
    const of = (key: Parameters<typeof t>[0]) => t(key);
    for (const key of ["reminders.notifyUnsupported", "reminders.notifyUnsupportedAndroid", "reminders.notifyAppOld", "reminders.notifyAppView"] as const)
      expect(of(key)).not.toMatch(/iPhone|iPad|home screen/i);
    for (const key of ["reminders.notifyAppOld", "reminders.notifyAppView", "reminders.notifyAppDenied"] as const) expect(of(key)).not.toMatch(/browser/i);
  });

  it("says to update an Android app from before it could, or its web view", async () => {
    browser(PHONE, { secure: false });
    vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, speech: undefined }));
    expect(await pushState("u1")).toBe("oldApp");
    expect(await shows()).toContain("Update the Whispmind app");
    vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, speech: undefined, notices: undefined }));
    expect(await pushState("u1")).toBe("oldView");
  });

  // Its web view has no notifications, but the home screen has them, by Safari. Nothing there is Android's or too old.
  it("leads from the app for iPhone and iPad to the home screen", async () => {
    for (const [agent, more] of [[IPHONE, {}], [MAC, { maxTouchPoints: 5 }]] as const) {
      browser(agent, more);
      vi.stubGlobal("__TAURI_INTERNALS__", {});
      vi.stubGlobal("whispmindApp", Object.freeze({ switchServer: () => {}, system: "ios" }));
      expect(await pushState("u1")).toBe("iphone");
      expect(await shows()).toContain(t("reminders.notifyIphone"));
    }
  });

  it("leads from the app for computers to a browser", async () => {
    browser(CHROME, { secure: false });
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    expect(await pushState("u1")).toBe("desktop");
    expect(await shows()).toContain(t("reminders.notifyDesktop"));
  });
});

describe("where the browser refuses to register the device", () => {
  /** A browser that may show notifications, and fails so when it is asked to register. */
  const failing = (error: Error) => {
    const reg = { pushManager: { getSubscription: async () => null, subscribe: () => Promise.reject(error) } };
    browser(CHROME, { serviceWorker: { getRegistration: async () => reg, ready: Promise.resolve(reg) } });
    vi.stubGlobal("Notification", Object.assign(() => {}, { permission: "default", requestPermission: async () => "granted" }));
    Object.assign(window, { PushManager: class {}, Notification });
    const others = fetch;
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) =>
      args[0] === "/api/reminders/push-key" ? new Response('{"publicKey":"BAAA"}', { headers: { "content-type": "application/json" } }) : others(...args),
    );
  };
  const alertAfterPress = async () => {
    alerts.length = 0;
    await draw(<PushSwitch user="u1" />);
    await pass(5);
    await act(async () => press(find("button")!));
    await pass(5);
    return alerts;
  };
  afterEach(() => {
    setLocaleResolver(() => "en");
    for (const name of ["PushManager", "Notification"]) delete (window as unknown as Record<string, unknown>)[name];
  });

  it.each(LOCALES)("says in the person's language what may be the cause and what to do: %s", async (locale) => {
    setLocaleResolver(() => locale);
    for (const name of ["NotAllowedError", "AbortError"]) {
      failing(new DOMException("Registration failed - permission denied", name));
      expect(await alertAfterPress()).toEqual([tIn(locale, "reminders.notifyRefused")]);
      // It can be tried again.
      expect(find("[data-push]")?.getAttribute("data-push")).toBe("off");
      expect(propsOf(find("button")!).disabled).toBe(false);
      await teardown();
      setup();
    }
    if (locale !== "en") expect(tIn(locale, "reminders.notifyRefused")).not.toBe(tIn("en", "reminders.notifyRefused"));
  });

  it("passes any other failure on as it is", async () => {
    failing(new Error("Something else"));
    expect(await alertAfterPress()).toEqual(["Something else"]);
  });
});

describe("in the Android app", () => {
  beforeEach(() => browser(PHONE, { secure: false }));
  const button = (text: string): FakeNode => {
    const found = [find("button")!, ...find("button")!.parentNode!.querySelectorAll("button")].find((b) => b.textContent.includes(text));
    expect(found, text).toBeDefined();
    return found!;
  };

  it("is turned on and off as in a browser, without HTTPS too, and says what to expect", async () => {
    const phone = app({ can: "off", on: "held", off: "off" });
    await draw(<PushSwitch user="u1" />);
    await pass(5);
    expect(phone.asked).toEqual([{ id: expect.any(Number), do: "can", user: "u1" }]);
    expect(says()).toContain(t("reminders.notifyAppExpect"));
    await act(async () => press(button(t("reminders.notifyOn"))));
    await pass(5);
    expect(phone.asked.at(-1)).toMatchObject({ do: "on", user: "u1" });
    expect(says()).toContain(t("reminders.notifyActive"));
    expect(says()).toContain(t("reminders.notifyAppHeld"));
    await act(async () => press(button(t("reminders.notifyAppSettings"))));
    expect(phone.asked.at(-1)).toEqual({ do: "settings", of: "app" });
    await act(async () => press(button(t("reminders.notifyOff"))));
    await pass(5);
    expect(phone.asked.at(-1)!.do).toBe("off");
    expect(says()).toContain(t("reminders.notifyOn"));
  });

  it("says nothing of the battery when Android lets the app run", async () => {
    app({ can: "on" });
    await draw(<PushSwitch user="u1" />);
    await pass(5);
    expect(says()).toContain(t("reminders.notifyAppExpect"));
    expect(says()).not.toContain(t("reminders.notifyAppHeld"));
    expect(find("[data-app-settings]")).toBeNull();
  });

  it("leads to Android's settings after a refusal, and looks again when the person is back from there", async () => {
    const phone = app({ can: "off", on: "denied" });
    let back = () => {};
    Object.assign(document, { visibilityState: "visible", addEventListener: (type: string, does: () => void) => type === "visibilitychange" && (back = does) });
    await draw(<PushSwitch user="u1" />);
    await pass(5);
    await act(async () => press(button(t("reminders.notifyOn"))));
    await pass(5);
    expect(says()).toContain(t("reminders.notifyAppDenied"));
    await act(async () => press(button(t("reminders.notifyAppSettings"))));
    expect(phone.asked.at(-1)).toEqual({ do: "settings", of: "notices" });
    phone.answers.can = "on";
    back();
    await pass(5);
    expect(says()).toContain(t("reminders.notifyActive"));
  });

  it("says what to do where the app doesn't answer, as at an address it doesn't have, and offers no button that does nothing", async () => {
    const phone = app();
    Object.assign(location, { origin: "https://new.example.org" });
    await draw(<PushSwitch user="u1" />);
    await pass(2000);
    expect(find("[data-push]")).toBeNull();
    await pass(1100);
    expect(says()).toContain(t("reminders.notifyAppSilent", { address: "https://new.example.org" }));
    expect(buttons()).toEqual([]);
    // It was only slow to start.
    phone.answers.can = "off";
    await pass(3100);
    expect(says()).toContain(t("reminders.notifyOn"));
    expect(says()).not.toContain("https://new.example.org");
    // Answered once, the app isn't asked again by itself.
    const before = phone.asked.length;
    await pass(20_000);
    expect(phone.asked).toHaveLength(before);
  });

  it("doesn't hold up a sign-out when the app never answers, but waits as long as Android asks the person", async () => {
    const phone = app();
    let off: string | undefined;
    void disablePush().then((state) => (off = state));
    await pass(2900);
    expect(off).toBeUndefined();
    await pass(200);
    expect(off).toBe("appSilent");
    let on: string | undefined;
    void enablePush("u1").then((state) => (on = state));
    await pass(60_000);
    expect(on).toBeUndefined();
    // An answer that is none of those it knows is no answer.
    phone.says(phone.asked.at(-1)!.id!, "yes");
    phone.says(phone.asked.at(-1)!.id!, "on");
    await pass(5);
    expect(on).toBe("on");
  });

  it("is told who is signed in, and to look when a reminder or something unread is new", async () => {
    const phone = app({ can: "on" });
    const reminder = (text: string) => ({ id: "r1", remindAt: "2026-12-01T08:00:00.000Z", snoozedUntil: null, text }) as Reminder;
    const entry = (id: string, read: boolean) => ({ id, read, createdAt: "2026-12-01T08:00:00.000Z" }) as CommentNotification;
    type Given = { user?: string; reminders?: Reminder[]; feed?: CommentNotification[] };
    let give: (now: Given) => void = () => {};
    function Shell() {
      const [{ user, reminders, feed }, set] = useState<Given>({});
      give = set;
      useAppNotices(user, reminders, feed);
      return null;
    }
    await draw(<Shell />);
    expect(phone.asked).toEqual([]);
    /** What the app is told when the page has this. */
    const told = async (now: Given) => {
      const before = phone.asked.length;
      await act(async () => give(now));
      await pass(5);
      return phone.asked.slice(before).map((m) => (m.user ? `${m.do} ${m.user}` : m.do));
    };
    const user = "u1";
    expect(await told({ user })).toEqual(["can u1"]);
    expect(await told({ user, reminders: [], feed: [] })).toEqual(["look"]);
    expect(await told({ user, reminders: [reminder("Call")], feed: [] })).toEqual(["look"]);
    expect(await told({ user, reminders: [reminder("Call")], feed: [entry("n0", true)] })).toEqual([]);
    expect(await told({ user, reminders: [reminder("Call the bank")], feed: [entry("n1", false)] })).toEqual(["look"]);
    // Read here: the app takes it away.
    expect(await told({ user, reminders: [reminder("Call the bank")], feed: [entry("n1", true)] })).toEqual(["look"]);
    // Another account in the same app.
    expect(await told({ user: "u2", reminders: [reminder("Call the bank")], feed: [entry("n1", true)] })).toEqual(["can u2"]);
  });

  it("is told where the server answers, and asks it when the app comes back to the front", async () => {
    const phone = app({ can: "on" });
    const on = new Map<string, () => void>();
    Object.assign(document, { visibilityState: "visible", addEventListener: (type: string, does: () => void) => on.set(type, does), removeEventListener: (type: string) => on.delete(type) });
    const ask = vi.fn();
    function Shell({ user }: { user?: string }) {
      useAppNotices(user, undefined, undefined, ask);
      return null;
    }
    await draw(<Shell />);
    expect(on.has("visibilitychange")).toBe(false);
    await draw(<Shell user="u1" />);
    Object.assign(document, { visibilityState: "hidden" });
    on.get("visibilitychange")!();
    expect(ask).not.toHaveBeenCalled();
    Object.assign(document, { visibilityState: "visible" });
    on.get("visibilitychange")!();
    expect(ask).toHaveBeenCalledTimes(1);
    appNoticesHere();
    expect(phone.asked.at(-1)).toEqual({ do: "here" });
  });
});

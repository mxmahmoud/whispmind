import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Where a browser lacks something, WebKit gives a frame of the page that goes by the same name in its place, also a frame
// of another site (a video block shows one), and reading anything of that throws. Safari on an iPhone has no
// notifications outside an app on the home screen, and no browser has a cache for pages without HTTPS.

vi.hoisted(() => {
  // The language reads the page as it loads.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});

import { clearOfflineData, PAGE_DB_PREFIX } from "../src/lib/offline";
import { pushState, useReminderNotifications } from "../src/lib/reminders";
import { draw, pass, says, setup, teardown } from "./liveStandIn";

const blocked = (): never => {
  throw new DOMException("Blocked a frame from accessing a cross-origin frame.", "SecurityError");
};
const foreignFrame = new Proxy({}, { get: blocked, has: blocked, getOwnPropertyDescriptor: blocked, getPrototypeOf: () => null });

beforeEach(setup);
afterEach(teardown);

describe("a frame of another site under the name of something the browser lacks", () => {
  it("doesn't take the app away when it stands for the notifications", async () => {
    vi.stubGlobal("Notification", foreignFrame);
    const others = fetch as unknown as (url: string, init?: object) => Promise<Response>;
    const due = { id: "r1", due: true, remindAt: new Date().toISOString(), snoozedUntil: null, pageId: "p1", pageTitle: "Ideas", pageIcon: null, text: "Call", date: "2026-12-01" };
    let asked = 0;
    vi.stubGlobal("fetch", async (url: string, init?: object) => {
      if (url !== "/api/reminders") return others(url, init);
      asked++;
      return new Response(JSON.stringify({ reminders: [due] }), { headers: { "content-type": "application/json" } });
    });
    function Shell() {
      useReminderNotifications();
      return <p>The app</p>;
    }
    await draw(<Shell />);
    await pass(500);
    expect(asked).toBeGreaterThan(0);
    expect(says()).toBe("The app");
  });

  it("leaves the reminders of this device as they are on the page that shows them: not there", async () => {
    vi.stubGlobal("Notification", foreignFrame);
    vi.stubGlobal("navigator", { ...navigator, serviceWorker: {} });
    Object.assign(window, { isSecureContext: true, PushManager: foreignFrame });
    expect(await pushState()).toBe("unsupported");
  });

  it("doesn't keep the pages on the device after a sign-out when it stands for the cache", async () => {
    vi.stubGlobal("caches", foreignFrame);
    Object.assign(window, { isSecureContext: false, caches: foreignFrame });
    const deleted: string[] = [];
    vi.stubGlobal("indexedDB", {
      databases: async () => [{ name: `${PAGE_DB_PREFIX}p1` }, { name: "other" }],
      deleteDatabase: (name: string) => {
        deleted.push(name);
        const request: { onsuccess?: () => void } = {};
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    });
    await clearOfflineData();
    expect(deleted).toEqual([`${PAGE_DB_PREFIX}p1`]);
  });
});

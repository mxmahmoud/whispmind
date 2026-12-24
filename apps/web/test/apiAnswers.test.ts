import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the app's requests are sent with.

vi.hoisted(() => {
  // The app listens to the page as it loads.
  (globalThis as Record<string, unknown>).window = new EventTarget();
});

import { api } from "../src/lib/api";

let sent: RequestInit[];
let answer: () => Response;
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(async () => {
  sent = [];
  answer = () => json({ ok: true });
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    sent.push(init);
    return answer();
  });
  // The server can be reached, whatever the test before left.
  await api("/health");
  sent = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.dispatchEvent(new Event("pageshow"));
});

describe("a request sent while the page is being left", () => {
  const change = (body: unknown = { title: "Ideas" }) => api("/pages/p1", { method: "PATCH", body });
  const leave = () => window.dispatchEvent(new Event("pagehide"));

  it("outlives the page when it changes something", async () => {
    await change();
    expect(sent[0]!.keepalive).toBeFalsy();
    leave();
    await change();
    expect(sent[1]).toMatchObject({ method: "PATCH", body: '{"title":"Ideas"}', keepalive: true });
  });

  it("doesn't once the page is shown again", async () => {
    leave();
    window.dispatchEvent(new Event("pageshow"));
    await change();
    expect(sent[0]!.keepalive).toBeFalsy();
  });

  // More than 64 KiB in all is refused by the browsers, and then it would not be sent at all. They count bytes.
  it.each([
    ["is as long as may be", "x".repeat(60_000 - '{"title":""}'.length), true],
    ["is longer", "x".repeat(60_001 - '{"title":""}'.length), false],
    ["has as many letters, but of two bytes each", "é".repeat(40_000), false],
  ])("does so, or not, when what it sends %s", async (_, title, outlives) => {
    leave();
    await change({ title });
    expect(!!sent[0]!.keepalive).toBe(outlives);
  });

  it("doesn't when it only reads, or sends a file", async () => {
    leave();
    await api("/pages/p1");
    await change(new FormData());
    expect(sent.map((init) => !!init.keepalive)).toEqual([false, false]);
  });
});

describe("whoever wants to know that the page is being left", () => {
  // Loaded here, as nothing else in this file needs it.
  const load = () => import("../src/lib/pageLeft");

  it("is called once that can be asked, until it stops", async () => {
    const { isPageLeft, onPageLeft } = await load();
    const heard: boolean[] = [];
    const stops = [1, 2].map(() => onPageLeft(() => heard.push(isPageLeft())));
    expect(isPageLeft()).toBe(false);
    window.dispatchEvent(new Event("pagehide"));
    expect(heard).toEqual([true, true]);
    window.dispatchEvent(new Event("pageshow"));
    expect(isPageLeft()).toBe(false);
    stops[0]!();
    window.dispatchEvent(new Event("pagehide"));
    expect(heard).toEqual([true, true, true]);
    stops[1]!();
  });

  it("hears of the window there is, also of one made after the app was loaded, and of none where there is none", async () => {
    const { isPageLeft, onPageLeft } = await load();
    window.dispatchEvent(new Event("pagehide"));
    vi.stubGlobal("window", new EventTarget());
    expect(isPageLeft()).toBe(false);
    const heard = vi.fn();
    const stop = onPageLeft(heard);
    window.dispatchEvent(new Event("pagehide"));
    expect(heard).toHaveBeenCalledTimes(1);
    expect(isPageLeft()).toBe(true);
    stop();
    vi.stubGlobal("window", undefined);
    expect(() => onPageLeft(heard)()).not.toThrow();
  });
});

describe("a file sent to the server", () => {
  it("goes as the browser packs it, which names the type itself", async () => {
    const form = new FormData();
    form.append("file", new Blob(["Hello"]), "hello.txt");
    await api("/files", { method: "POST", body: form });
    expect(sent[0]!.body).toBe(form);
    expect(sent[0]!.headers).toEqual({});
    await api("/pages/p1", { method: "PATCH", body: { title: "Ideas" } });
    expect(sent[1]!.headers).toEqual({ "content-type": "application/json" });
  });
});

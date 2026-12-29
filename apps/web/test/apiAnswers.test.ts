import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What the app's requests are sent with, and what counts as an answer of the server. A page of something in between, such
// as the sign-in page of a proxy, is none, whatever its status says: taken for one, a change would count as saved.

vi.hoisted(() => {
  // The app listens to the page as it loads.
  (globalThis as Record<string, unknown>).window = new EventTarget();
});

import { api, ApiError, apiIfChanged, isOfflineError, isOnline } from "../src/lib/api";

let sent: RequestInit[];
let answer: () => Response;
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const page = (status: number, type = "text/html; charset=utf-8") => new Response("<h1>Sign in to the proxy</h1>", { status, headers: { "content-type": type } });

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

/** What a request that has to fail says. */
const failure = async (request: Promise<unknown>): Promise<ApiError> => {
  const e = await request.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(e).toBeInstanceOf(ApiError);
  return e as ApiError;
};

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

describe("an answer of something in between", () => {
  it.each([
    ["a page with status 200", () => page(200)],
    ["one that says so in capitals", () => page(200, "Text/HTML")],
    ["a page with another status of success", () => page(203)],
    ["a proxy's 502", () => page(502)],
    // Cloudflare's own: the server, or the tunnel to it, can't be reached.
    ...[521, 522, 523, 525, 526, 530].map((status): [string, () => Response] => [`a tunnel's ${status}`, () => page(status)]),
  ])("is no answer: %s", async (_, one) => {
    answer = one;
    const e = await failure(api("/databases/d1/rows/r1", { method: "PATCH", body: { values: {} } }));
    expect(isOfflineError(e)).toBe(true);
    expect(e.message).toBe("You're offline: this needs a connection to the server.");
    expect(isOnline()).toBe(false);
  });

  it("doesn't say that nothing has changed", async () => {
    answer = () => page(200);
    expect(isOfflineError(await failure(apiIfChanged("/databases/d1", '"1"')))).toBe(true);
  });

  // Waited for as if the server were away, a change that something always refuses would hold up all others for ever.
  // With 520 and 524 the server may have had it.
  it.each([413, 403, 401, 520, 524])("is a refusal when it says %i", async (status) => {
    answer = () => page(status);
    const e = await failure(api("/pages/p1", { method: "PATCH", body: { title: "Ideas" } }));
    expect(e).toMatchObject({ status, message: `Error ${status}` });
    expect(isOnline()).toBe(true);
  });
});

describe("an answer of the server", () => {
  it("may be without a word", async () => {
    answer = () => new Response(null, { status: 204 });
    expect(await api("/favorites/p1", { method: "PUT" })).toBeNull();
    expect(isOnline()).toBe(true);
  });
});

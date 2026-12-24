import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument } from "./fakeDom";

// Changes made while the server can't be reached: each is sent once it can, also one made while another is on its way,
// one that waited while the sign-in ended, and never as somebody else, who may have signed in in another tab. A tab is
// here the app's own queue, loaded anew, over storage that all tabs share.

const QUEUE = "whispmind-offline-queue";
const PERSON = "whispmind-offline-user";
const PAGE = "/pages/p1";
const ROW = "/databases/d1/rows/r1";

/** What the browser keeps for all tabs. `blocked`: it lets nobody at it. */
const storage = { kept: new Map<string, string>(), blocked: false, copiesGone: [] as string[] };
const at = <T>(use: () => T): T => {
  if (storage.blocked) throw new DOMException("The operation is insecure.", "SecurityError");
  return use();
};
const server = {
  reachable: true,
  signedIn: "alex" as string | null,
  /** What it answers in place of an ordinary answer. */
  answers: null as null | ((path: string) => Response | null),
  /** Answers wait for this. */
  held: null as Promise<void> | null,
  /** The changes that reached it, and whose they were then. */
  sent: [] as { path: string; body: object; as: string | null }[],
};
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let page: FakeDocument;
beforeEach(() => {
  Object.assign(storage, { kept: new Map(), blocked: false, copiesGone: [] });
  Object.assign(server, { reachable: true, signedIn: "alex", answers: null, held: null, sent: [] });
  vi.stubGlobal("navigator", { onLine: true, platform: "", userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => at(() => storage.kept.get(key) ?? null),
    setItem: (key: string, value: string) => at(() => void storage.kept.set(key, value)),
    removeItem: (key: string) => at(() => void storage.kept.delete(key)),
  });
  const caches = { delete: async (name: string) => void storage.copiesGone.push(name) };
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("indexedDB", {
    databases: async () => [{ name: "nootion-page-p1" }],
    deleteDatabase: (name: string) => {
      storage.copiesGone.push(name);
      const request: { onsuccess?: () => void } = {};
      setTimeout(() => request.onsuccess?.());
      return request;
    },
  });
  page = new FakeDocument();
  vi.stubGlobal("document", page);
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("window", Object.assign(new EventTarget(), { document: page, caches, isSecureContext: true, matchMedia: () => ({ matches: false, addEventListener: () => {} }) }));
  vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
    const path = url.replace(/^\/api/, "");
    if (!server.reachable) throw new TypeError("Failed to fetch");
    server.sent.push({ path, body: JSON.parse(init.body ?? "{}") as object, as: server.signedIn });
    const answer = server.answers?.(path) ?? (server.signedIn ? json({ ok: true }) : json({ error: "unauthorized", message: "Not signed in" }, 401));
    await server.held;
    return answer;
  });
});
afterEach(async () => {
  for (const leave of tabs.splice(0)) leave();
  await settled();
  vi.unstubAllGlobals();
});

const settled = () => new Promise((done) => setTimeout(done, 5));
/** The changes that reached the server, without whose they were. */
const sent = () => server.sent.map(({ path, body }) => ({ path, body }));
const keptQueue = () => JSON.parse(storage.kept.get(QUEUE) ?? "[]") as object[];
const change = (path: string, body: object) => ({ path, method: "PATCH", body });
/** Holds back the answers from now on; what it returns lets them come. */
function hold() {
  let go = () => {};
  server.held = new Promise((done) => (go = done));
  return () => {
    server.held = null;
    go();
  };
}

const tabs: (() => void)[] = [];
/** Loads the app in a tab. `says`: what it tells a person of the queue. */
async function tab() {
  vi.resetModules();
  const offline = await import("../src/lib/offline");
  const { SyncStatus } = await import("../src/components/SyncStatus");
  const { createRoot } = await import("react-dom/client");
  const place = page.body.appendChild(page.createElement("div"));
  const root = createRoot(place as unknown as Element);
  root.render(createElement(SyncStatus));
  tabs.push(() => root.unmount());
  await settled();
  return { ...offline, says: () => place.textContent.trim() };
}
/** The same with these changes of Alex's made there while the server was away; it is back afterwards. */
async function tabWith(...changes: [path: string, body: Record<string, unknown>][]) {
  const own = await tab();
  await own.claimOfflineData("alex");
  server.reachable = false;
  for (const [path, body] of changes) expect(await own.sendOrQueue(path, body)).toBeNull();
  await own.flush();
  server.reachable = true;
  expect(keptQueue()).toHaveLength(changes.length);
  return own;
}

describe("a change made while the one before it is being sent", () => {
  it.each([
    ["a title", PAGE, { title: "alpha" }, { title: "alpha beta" }],
    ["a cell", ROW, { values: { p_note: "alpha" } }, { values: { p_note: "alpha beta" } }],
  ])("is sent after it: %s", async (_, path, first, second) => {
    const { flush, sendOrQueue, says } = await tabWith([path, first]);
    const go = hold();
    const over = flush();
    await settled();
    expect(await sendOrQueue(path, second)).toBeNull();
    go();
    await over;
    expect(sent()).toEqual([
      { path, body: first },
      { path, body: second },
    ]);
    expect(keptQueue()).toEqual([]);
    expect(says()).toBe("");
  });

  it("makes one request with the others made meanwhile", async () => {
    const { flush, sendOrQueue } = await tabWith([ROW, { values: { p_note: "alpha" } }]);
    const go = hold();
    const over = flush();
    await settled();
    for (const values of [{ p_note: "alpha b" }, { p_num: 5 }, { p_note: "alpha beta" }]) await sendOrQueue(ROW, { values });
    go();
    await over;
    expect(sent()).toEqual([
      { path: ROW, body: { values: { p_note: "alpha" } } },
      { path: ROW, body: { values: { p_note: "alpha beta", p_num: 5 } } },
    ]);
  });

  it("is sent also when that one is refused", async () => {
    const { flush, sendOrQueue, says } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = () => (server.sent.length === 1 ? json({ error: "invalid_input", message: "Too long" }, 400) : null);
    const go = hold();
    const over = flush();
    await settled();
    await sendOrQueue(PAGE, { title: "beta" });
    go();
    await over;
    await settled();
    expect(sent().map(({ body }) => body)).toEqual([{ title: "alpha" }, { title: "beta" }]);
    expect(says()).toContain("1 change couldn't be saved");
    expect(keptQueue()).toEqual([]);
  });

  it("waits with it, in their order, when that one doesn't arrive", async () => {
    const { flush, sendOrQueue } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = () => new Response("Bad Gateway", { status: 502 });
    const go = hold();
    const over = flush();
    await settled();
    await sendOrQueue(PAGE, { title: "beta" });
    go();
    await over;
    expect(keptQueue()).toEqual([change(PAGE, { title: "alpha" }), change(PAGE, { title: "beta" })]);
    server.answers = null;
    server.sent = [];
    await flush();
    expect(sent().map(({ body }) => body)).toEqual([{ title: "alpha" }, { title: "beta" }]);
    expect(keptQueue()).toEqual([]);
  });

  it("joins the one before it as long as that isn't on its way", async () => {
    const { sendOrQueue, flush } = await tabWith([PAGE, { title: "alpha" }]);
    server.reachable = false;
    for (const body of [{ title: "beta" }, { icon: "A" }, { title: "gamma" }]) {
      await sendOrQueue(PAGE, body);
      // It is tried each time, and doesn't arrive.
      await flush();
    }
    expect(keptQueue()).toEqual([change(PAGE, { title: "gamma", icon: "A" })]);
  });
});

describe("a change that waits for the server", () => {
  it("goes on waiting when something in between answers with a page of its own", async () => {
    const { flush } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = () => new Response("<h1>Sign in to the proxy</h1>", { headers: { "content-type": "text/html" } });
    await flush();
    expect(keptQueue()).toEqual([change(PAGE, { title: "alpha" })]);
    server.answers = null;
    server.sent = [];
    await flush();
    expect(sent()).toEqual([{ path: PAGE, body: { title: "alpha" } }]);
  });

  it("is made of one that such a page answered", async () => {
    const { sendOrQueue, flush } = await tab();
    server.answers = () => new Response("<h1>Sign in to the proxy</h1>", { headers: { "content-type": "text/html" } });
    expect(await sendOrQueue(ROW, { values: { p_note: "alpha" } })).toBeNull();
    expect(keptQueue()).toEqual([change(ROW, { values: { p_note: "alpha" } })]);
    server.answers = null;
    await flush();
    expect(keptQueue()).toEqual([]);
  });

  it.each([403, 404, 413])("is dropped, and the person is told, when the server refuses it (%i)", async (status) => {
    const { flush, says } = await tabWith([PAGE, { title: "alpha" }], [ROW, { values: { p_note: "alpha" } }]);
    server.answers = (path) => (path === PAGE ? json({ error: "refused", message: "Refused" }, status) : null);
    await flush();
    await settled();
    expect(sent().map(({ path }) => path)).toEqual([PAGE, ROW]);
    expect(says()).toContain("1 change couldn't be saved");
    expect(keptQueue()).toEqual([]);
  });

  it("is dropped too when a page's own password is what the server asks for", async () => {
    const { flush } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = () => json({ error: "password_required", message: "Password needed" }, 401);
    await flush();
    expect(keptQueue()).toEqual([]);
  });

  it.each<[string, () => Response]>([
    ["a page", () => new Response("<h1>Sign in to the proxy</h1>", { status: 401, headers: { "content-type": "text/html" } })],
    ["nothing more", () => new Response(null, { status: 401 })],
    ["a message of its own", () => json({ message: "Sign in to the proxy" }, 401)],
    ["a code of its own", () => json({ error: "invalid_token", error_description: "Sign in to the proxy" }, 401)],
    ["an error in a form of its own", () => json({ error: { code: 401, message: "Sign in to the proxy" } }, 401)],
  ])("goes on waiting, with those after it, when something in between wants a sign-in of its own (401 with %s)", async (_, answer) => {
    const { flush, says, keptFor } = await tabWith([PAGE, { title: "alpha" }], [ROW, { values: { p_note: "alpha" } }]);
    server.answers = answer;
    await flush();
    await settled();
    // The first answer says it for all of them.
    expect(sent()).toEqual([{ path: PAGE, body: { title: "alpha" } }]);
    expect(keptQueue()).toEqual([change(PAGE, { title: "alpha" }), change(ROW, { values: { p_note: "alpha" } })]);
    expect(says()).toBe("Syncing…");
    expect(keptFor()).toBe("alex");
    server.answers = null;
    server.sent = [];
    await flush();
    expect(sent()).toEqual([
      { path: PAGE, body: { title: "alpha" } },
      { path: ROW, body: { values: { p_note: "alpha" } } },
    ]);
    expect(keptQueue()).toEqual([]);
  });
});

describe("changes that wait while the sign-in ends", () => {
  const TWO: [string, Record<string, unknown>][] = [
    [PAGE, { title: "alpha" }],
    [ROW, { values: { p_note: "alpha" } }],
  ];
  /** They were sent, and the server knew nobody. */
  const ended = async () => {
    const own = await tabWith(...TWO);
    server.signedIn = null;
    await own.flush();
    return own;
  };

  it("are kept, and sent in their order once the same person has signed in again", async () => {
    const { flush, personLeft, claimOfflineData, says } = await ended();
    // The first answer says it for all of them.
    expect(server.sent).toHaveLength(1);
    expect(keptQueue()).toHaveLength(2);
    expect(says()).toBe("Syncing…");
    personLeft();
    server.sent = [];
    await flush();
    server.signedIn = "alex";
    // Who that is isn't known to the app yet.
    await flush();
    expect(server.sent).toEqual([]);
    await claimOfflineData("alex");
    await flush();
    expect(sent()).toEqual(TWO.map(([path, body]) => ({ path, body })));
    await settled();
    expect(says()).toBe("");
  });

  it("are gone once another person has signed in, and none was sent as theirs", async () => {
    const { flush, personLeft, claimOfflineData, keptFor } = await ended();
    personLeft();
    server.signedIn = "robin";
    server.sent = [];
    await flush();
    const claimed = claimOfflineData("robin");
    await flush();
    await claimed;
    await flush();
    expect(server.sent).toEqual([]);
    expect(keptQueue()).toEqual([]);
    expect(keptFor()).toBe("robin");
    expect(storage.copiesGone).toContain("nootion-page-p1");
  });

  it("are gone after a sign-out", async () => {
    const { flush, clearOfflineData, keptFor } = await tabWith(...TWO);
    const cleared = clearOfflineData();
    expect(keptFor()).toBeNull();
    await cleared;
    await flush();
    expect(server.sent).toEqual([]);
    expect([...storage.kept.keys()]).toEqual([]);
  });

  it("don't take the next person's change with them when their answer comes at last", async () => {
    const { flush, claimOfflineData, sendOrQueue, says } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = (path) => (path === PAGE ? json({ error: "forbidden", message: "Refused" }, 403) : null);
    const go = hold();
    const over = flush();
    await settled();
    await claimOfflineData("robin");
    server.signedIn = "robin";
    await sendOrQueue(ROW, { values: { p_note: "beta" } });
    // While they have none of their own there is nothing to wait for: this one went straight to the server.
    server.reachable = false;
    await sendOrQueue(ROW, { values: { p_note: "gamma" } });
    server.reachable = true;
    server.sent = [];
    go();
    await over;
    await flush();
    await settled();
    expect(server.sent).toEqual([{ path: ROW, body: { values: { p_note: "gamma" } }, as: "robin" }]);
    // Nor are they told of a refusal that was not theirs.
    expect(says()).toBe("");
  });
});

describe("changes that wait in one tab while somebody else signs in in another", () => {
  const ROBINS = JSON.stringify([change("/pages/p9", { title: "Robin's" })]);
  /** What the other tab does: it clears what the browser keeps, names the person, and they change a title offline. */
  const elsewhere = () => {
    storage.kept.set(PERSON, "robin");
    storage.kept.set(QUEUE, ROBINS);
    server.signedIn = "robin";
    server.sent = [];
  };
  const robins = () => {
    expect(storage.kept.get(QUEUE)).toBe(ROBINS);
    expect(storage.kept.get(PERSON)).toBe("robin");
    expect(storage.copiesGone).toEqual([]);
  };

  it("are gone when that person signs in here too, and what is kept for them stays", async () => {
    const { flush, personLeft, claimOfflineData, keptFor, says } = await tabWith([PAGE, { title: "alpha" }]);
    storage.copiesGone = [];
    server.signedIn = null;
    await flush();
    personLeft();
    elsewhere();
    await claimOfflineData("robin");
    await flush();
    await settled();
    expect(server.sent).toEqual([]);
    expect(says()).toBe("");
    expect(keptFor()).toBe("robin");
    robins();
  });

  it("are gone too when nobody had signed in here since the tab was loaded", async () => {
    await tabWith([PAGE, { title: "alpha" }]);
    const { flush, claimOfflineData, says } = await tab();
    expect(says()).toBe("Syncing…");
    storage.copiesGone = [];
    elsewhere();
    await flush();
    await claimOfflineData("robin");
    await flush();
    await settled();
    expect(server.sent).toEqual([]);
    expect(says()).toBe("");
    robins();
  });

  it("are not sent, nor kept as that person's, while this tab still takes itself for the first one's", async () => {
    const { flush, sendOrQueue, keptFor } = await tabWith([PAGE, { title: "alpha" }]);
    storage.copiesGone = [];
    expect(keptFor()).toBe("alex");
    elsewhere();
    await flush();
    expect(keptFor()).toBeNull();
    await sendOrQueue(PAGE, { title: "beta" });
    await flush();
    expect(server.sent).toEqual([]);
    robins();
  });

  it("stop where they are when that happens while one is on its way", async () => {
    const { flush } = await tabWith([PAGE, { title: "alpha" }], [ROW, { values: { p_note: "alpha" } }]);
    storage.copiesGone = [];
    const go = hold();
    const over = flush();
    await settled();
    const first = server.sent;
    elsewhere();
    go();
    await over;
    expect(first.map(({ path }) => path)).toEqual([PAGE]);
    expect(server.sent).toEqual([]);
    robins();
  });

  it("go with all that is kept when that person signs out here, in the tab that still takes itself for the first one's", async () => {
    const { clearOfflineData } = await tabWith([PAGE, { title: "alpha" }]);
    elsewhere();
    await clearOfflineData();
    expect([...storage.kept.keys()]).toEqual([]);
    expect(storage.copiesGone).toContain("nootion-page-p1");
  });

  it("wait when the other tab has signed out and nobody is named", async () => {
    const { flush, keptFor } = await tabWith([PAGE, { title: "alpha" }]);
    storage.kept.delete(PERSON);
    await flush();
    expect(server.sent).toEqual([]);
    // An open table is still saved: the server refuses by itself what comes without a sign-in.
    expect(keptFor()).toBe("alex");
  });
});

describe("whose changes are kept", () => {
  it("is unknown until somebody was signed in, and nobody once that is over", async () => {
    const { keptFor, claimOfflineData, personLeft } = await tab();
    expect(keptFor()).toBeUndefined();
    await claimOfflineData("alex");
    expect(keptFor()).toBe("alex");
    personLeft();
    expect(keptFor()).toBeNull();
    // Named already.
    await claimOfflineData("alex");
    expect(keptFor()).toBe("alex");
  });

  it("is known without storage too, and the changes are sent", async () => {
    storage.blocked = true;
    const { keptFor, claimOfflineData, sendOrQueue, flush, says } = await tab();
    await claimOfflineData("alex");
    expect(keptFor()).toBe("alex");
    server.reachable = false;
    await sendOrQueue(PAGE, { title: "alpha" });
    await settled();
    expect(says()).toBe("Offline, 1 change waiting");
    server.reachable = true;
    await flush();
    expect(sent()).toEqual([{ path: PAGE, body: { title: "alpha" } }]);
  });
});

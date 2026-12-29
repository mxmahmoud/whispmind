import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseData } from "@whispmind/shared";
import { FakeDocument } from "./fakeDom";
import { turns } from "./settled";

// Changes made while the server can't be reached: each is sent once it can, also one made while another is on its way,
// one that waited while the sign-in ended, and never as somebody else, who may have signed in in another tab. Nothing of
// them stays behind when the person signs out in another tab. A tab is here the app's own queue, loaded anew, over storage
// that all tabs share.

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
  /** What it answers to a change in place of an ordinary answer. */
  answers: null as null | ((path: string) => Response | null),
  /** The same for the question who is signed in. */
  says: null as null | (() => Response | Promise<Response>),
  /** Answers to changes wait for this. */
  held: null as Promise<void> | null,
  /** The changes that reached it, and whose they were then. */
  sent: [] as { path: string; body: object; as: string | null }[],
  /** Every request the app made, also those that didn't arrive. */
  asked: [] as string[],
};
const ME = "/auth/me";
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let page: FakeDocument;
beforeEach(() => {
  Object.assign(storage, { kept: new Map(), blocked: false, copiesGone: [] });
  Object.assign(server, { reachable: true, signedIn: "alex", answers: null, says: null, held: null, sent: [], asked: [] });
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
  vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout, document: page, caches, isSecureContext: true, matchMedia: () => ({ matches: false, addEventListener: () => {} }) }));
  vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
    const path = url.replace(/^\/api/, "");
    server.asked.push(path);
    if (!server.reachable) throw new TypeError("Failed to fetch");
    if (path === ME) return server.says?.() ?? (server.signedIn ? json({ user: { id: server.signedIn } }) : json({ error: "unauthorized", message: "Not signed in" }, 401));
    server.sent.push({ path, body: JSON.parse(init.body ?? "{}") as object, as: server.signedIn });
    const answer = server.answers?.(path) ?? (server.signedIn ? json({ ok: true }) : json({ error: "unauthorized", message: "Not signed in" }, 401));
    await server.held;
    return answer;
  });
});
afterEach(async () => {
  for (const leave of tabs.splice(0)) leave();
  await turns();
  vi.unstubAllGlobals();
});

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
  await turns();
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
/** Two such changes. */
const TWO: [string, Record<string, unknown>][] = [
  [PAGE, { title: "alpha" }],
  [ROW, { values: { p_note: "alpha" } }],
];

describe("a change made while the one before it is being sent", () => {
  it.each([
    ["a title", PAGE, { title: "alpha" }, { title: "alpha beta" }],
    ["a cell", ROW, { values: { p_note: "alpha" } }, { values: { p_note: "alpha beta" } }],
  ])("is sent after it: %s", async (_, path, first, second) => {
    const { flush, sendOrQueue, says } = await tabWith([path, first]);
    const go = hold();
    const over = flush();
    await turns();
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
    await turns();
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
    await turns();
    await sendOrQueue(PAGE, { title: "beta" });
    go();
    await over;
    await turns();
    expect(sent().map(({ body }) => body)).toEqual([{ title: "alpha" }, { title: "beta" }]);
    expect(says()).toContain("1 change couldn't be saved");
    expect(keptQueue()).toEqual([]);
  });

  it("waits with it, in their order, when that one doesn't arrive", async () => {
    const { flush, sendOrQueue } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = () => new Response("Bad Gateway", { status: 502 });
    const go = hold();
    const over = flush();
    await turns();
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

/** How something in between asks for a sign-in of its own. */
const WANTS_SIGN_IN: [string, () => Response][] = [
  ["a page", () => new Response("<h1>Sign in to the proxy</h1>", { status: 401, headers: { "content-type": "text/html" } })],
  ["nothing more", () => new Response(null, { status: 401 })],
  ["a message of its own", () => json({ message: "Sign in to the proxy" }, 401)],
  ["a code of its own", () => json({ error: "invalid_token", error_description: "Sign in to the proxy" }, 401)],
  ["an error in a form of its own", () => json({ error: { code: 401, message: "Sign in to the proxy" } }, 401)],
];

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

  it.each(WANTS_SIGN_IN)("is made of one for which something in between wants a sign-in of its own (401 with %s)", async (_, answer) => {
    const { claimOfflineData, sendOrQueue, flush, says } = await tab();
    await claimOfflineData("alex");
    server.answers = answer;
    expect(await sendOrQueue(ROW, { values: { p_note: "alpha" } })).toBeNull();
    await turns();
    expect(keptQueue()).toEqual([change(ROW, { values: { p_note: "alpha" } })]);
    expect(says()).toBe("Syncing…");
    server.answers = null;
    server.sent = [];
    await flush();
    expect(sent()).toEqual([{ path: ROW, body: { values: { p_note: "alpha" } } }]);
    expect(keptQueue()).toEqual([]);
  });

  it.each(["unauthorized", "password_required"])("is not made of one that the server itself refuses (401 with %s)", async (error) => {
    const { claimOfflineData, sendOrQueue } = await tab();
    await claimOfflineData("alex");
    server.answers = () => json({ error, message: "Refused" }, 401);
    await expect(sendOrQueue(PAGE, { title: "alpha" })).rejects.toMatchObject({ status: 401, code: error });
    expect(keptQueue()).toEqual([]);
  });

  it.each<[string, () => Response]>([
    ["wants a sign-in", WANTS_SIGN_IN[0]![1]],
    ["says that the server is away", () => new Response("Bad Gateway", { status: 502 })],
  ])("is not made of one whose person has gone, and another come, by the time something in between %s", async (_, answer) => {
    const { claimOfflineData, sendOrQueue, personLeft, flush } = await tab();
    await claimOfflineData("alex");
    server.answers = answer;
    const go = hold();
    const save = sendOrQueue(PAGE, { title: "alpha" });
    await turns();
    personLeft();
    server.signedIn = "robin";
    await claimOfflineData("robin");
    Object.assign(server, { answers: null, sent: [] });
    go();
    expect(await save).toBeNull();
    await flush();
    expect(keptQueue()).toEqual([]);
    expect(server.sent).toEqual([]);
  });

  it.each([403, 404, 413])("is dropped, and the person is told, when the server refuses it (%i)", async (status) => {
    const { flush, says } = await tabWith([PAGE, { title: "alpha" }], [ROW, { values: { p_note: "alpha" } }]);
    server.answers = (path) => (path === PAGE ? json({ error: "refused", message: "Refused" }, status) : null);
    await flush();
    await turns();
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

  it.each([521, 522, 523, 525, 526, 530])("goes on waiting while a tunnel doesn't reach the server (%i)", async (status) => {
    const { flush, says } = await tabWith([PAGE, { title: "alpha" }]);
    server.answers = () => new Response("<h1>Web server is down</h1>", { status, headers: { "content-type": "text/html" } });
    await flush();
    await turns();
    expect(keptQueue()).toEqual([change(PAGE, { title: "alpha" })]);
    expect(says()).toBe("Offline, 1 change waiting");
  });

  it.each(WANTS_SIGN_IN)("goes on waiting, with those after it, when something in between wants a sign-in of its own (401 with %s)", async (_, answer) => {
    const { flush, says, keptFor } = await tabWith([PAGE, { title: "alpha" }], [ROW, { values: { p_note: "alpha" } }]);
    server.answers = answer;
    await flush();
    await turns();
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

describe("a name that waits for the server", () => {
  it("shows in the table too: that of the database, and those of its rows, whether typed on their page or in their cell", async () => {
    const row = (id: string) => ({ id, title: "Before", icon: null, values: { note: "Kept" } });
    const table = { id: "d1", title: "Ideas", icon: null, properties: [{ id: "name", type: "title" }], rows: [row("r1"), row("r2"), row("r3")] } as unknown as DatabaseData;
    const { withQueuedChanges } = await tabWith(
      ["/pages/d1", { title: "Shopping", description: "For the week" }],
      ["/pages/r1", { title: "Bread", icon: "B" }],
      // What was typed last counts.
      ["/databases/d1/rows/r2", { values: { name: "Milk" } }],
      ["/pages/r2", { title: "Oat milk" }],
      ["/databases/d1/rows/r2", { values: { note: "Two" } }],
      ["/pages/d1", { icon: "S" }],
    );
    const shown = withQueuedChanges(table);
    expect(shown).toMatchObject({ title: "Shopping", icon: "S" });
    expect(shown).not.toHaveProperty("description");
    expect(shown.rows.map(({ title, icon, values }) => [title, icon, values.note])).toEqual([
      ["Bread", "B", "Kept"],
      ["Oat milk", null, "Two"],
      ["Before", null, "Kept"],
    ]);
  });
});

describe("changes that wait while the sign-in ends", () => {
  /** They were about to be sent, and the server knew nobody. */
  const ended = async () => {
    const own = await tabWith(...TWO);
    server.signedIn = null;
    server.asked = [];
    await own.flush();
    return own;
  };

  it("are kept, and sent in their order once the same person has signed in again", async () => {
    const { flush, personLeft, claimOfflineData, says } = await ended();
    // One answer says it for all of them, before any is sent.
    expect(server.asked).toEqual([ME]);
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
    await turns();
    expect(says()).toBe("");
  });

  it("are kept too when it ends while they are being sent", async () => {
    const { flush, says } = await tabWith(...TWO);
    server.answers = () => {
      server.signedIn = null;
      return null;
    };
    await flush();
    // The first answer says it for all of them.
    expect(server.sent).toHaveLength(1);
    expect(keptQueue()).toHaveLength(2);
    expect(says()).toBe("Syncing…");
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
    await turns();
    // Only this one is late.
    server.held = null;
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
    await turns();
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
    await turns();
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
    await turns();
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
    await turns();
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

  it("are not followed by a change made there later, which would be taken as that person's", async () => {
    const { flush, sendOrQueue, says } = await tabWith([PAGE, { title: "alpha" }]);
    storage.copiesGone = [];
    elsewhere();
    await flush();
    await turns();
    expect(says()).toBe("Offline");
    // Nothing waits here any more, and the server can be reached.
    expect(await sendOrQueue(PAGE, { icon: "A" })).toBeNull();
    expect(server.sent).toEqual([]);
    robins();
  });
});

describe("changes that wait in one tab while the person signs out in another", () => {
  /** What the other tab does: it removes what the browser keeps, and the name with it. */
  const signedOut = () => {
    storage.kept.clear();
    server.signedIn = null;
  };
  const nothingKept = () => expect([...storage.kept.keys()]).toEqual([]);
  const OFFLINE = { status: 0, message: "You're offline: this needs a connection to the server." };

  it("are gone, and leave nothing behind, when that happens while one is on its way", async () => {
    const { flush, says } = await tabWith([PAGE, { title: "alpha" }], [ROW, { values: { p_note: "alpha" } }], ["/pages/p2", { title: "beta" }]);
    const go = hold();
    const over = flush();
    await turns();
    expect(server.sent).toHaveLength(1);
    signedOut();
    go();
    await over;
    await turns();
    nothingKept();
    expect(server.sent).toHaveLength(1);
    expect(says()).toBe("");
  });

  it("are gone at the next try, also when it is somebody else who could be reached for them", async () => {
    const { flush, keptFor, says } = await tabWith([PAGE, { title: "alpha" }]);
    signedOut();
    // Not named yet.
    server.signedIn = "robin";
    server.asked = [];
    await flush();
    await turns();
    expect(server.asked).toEqual([]);
    expect(says()).toBe("Offline");
    nothingKept();
    // An open table is still saved: the server refuses by itself what comes without a sign-in.
    expect(keptFor()).toBe("alex");
  });

  it("take no further one with them: it is refused, and not promised for later", async () => {
    const { flush, sendOrQueue, says } = await tabWith([PAGE, { title: "alpha" }]);
    signedOut();
    server.reachable = false;
    for (const title of ["beta", "gamma"]) await expect(sendOrQueue(PAGE, { title })).rejects.toMatchObject(OFFLINE);
    await turns();
    expect(says()).toBe("Offline");
    nothingKept();
    Object.assign(server, { reachable: true, signedIn: "robin" });
    await flush();
    expect(server.sent).toEqual([]);
    nothingKept();
  });

  it("don't hold for a save that finds no connection just as the person signs out here", async () => {
    const { sendOrQueue, clearOfflineData, claimOfflineData } = await tab();
    await claimOfflineData("alex");
    server.reachable = false;
    const save = sendOrQueue(PAGE, { title: "alpha" });
    await clearOfflineData();
    // Nobody is told of it at the sign-in page.
    expect(await save).toBeNull();
    nothingKept();
  });
});

describe("before the changes that wait are sent, the server", () => {
  it("is asked who is signed in, once for all of them", async () => {
    const { flush } = await tabWith(...TWO);
    server.asked = [];
    await flush();
    expect(server.asked).toEqual([ME, PAGE, ROW]);
    await flush();
    expect(server.asked).toHaveLength(3);
  });

  it("gets none of them when that is somebody else, whom this browser doesn't name yet", async () => {
    const { flush, claimOfflineData, says } = await tabWith(...TWO);
    server.signedIn = "robin";
    server.asked = [];
    await flush();
    expect(server.asked).toEqual([ME]);
    // They are still Alex's, who may come back.
    expect(keptQueue()).toHaveLength(2);
    expect(says()).toBe("Syncing…");
    server.signedIn = "alex";
    await claimOfflineData("alex");
    await flush();
    expect(server.sent.map(({ path, as }) => [path, as])).toEqual([
      [PAGE, "alex"],
      [ROW, "alex"],
    ]);
  });

  it.each<[string, () => void]>([
    ["can't be reached", () => (server.reachable = false)],
    ["is away behind its proxy", () => (server.says = () => new Response("Bad Gateway", { status: 502 }))],
    ["is hidden behind a page of its proxy", () => (server.says = () => new Response("<h1>Sign in to the proxy</h1>", { headers: { "content-type": "text/html" } }))],
    ["is only known by the browser's own copy of its answer", () => (server.says = () => new Response('{"user":{"id":"alex"}}', { headers: { "content-type": "application/json", "x-whispmind-offline": "1" } }))],
  ])("gets none of them, and one question each time, while it %s", async (_, goes) => {
    const { flush } = await tabWith(...TWO);
    goes();
    server.asked = [];
    await flush();
    await flush();
    expect(server.asked).toEqual([ME, ME]);
    expect(server.sent).toEqual([]);
    expect(keptQueue()).toHaveLength(2);
    Object.assign(server, { reachable: true, says: null });
    await flush();
    expect(sent()).toEqual(TWO.map(([path, body]) => ({ path, body })));
    expect(keptQueue()).toEqual([]);
  });

  it("is asked anew when they are another person's by the time it answers", async () => {
    const { flush, claimOfflineData, sendOrQueue } = await tabWith([PAGE, { title: "alpha" }]);
    let answer = (_: Response) => {};
    server.says = () => new Promise<Response>((done) => (answer = done));
    const over = flush();
    await turns();
    Object.assign(server, { signedIn: "robin", says: null });
    await claimOfflineData("robin");
    server.reachable = false;
    await sendOrQueue(ROW, { values: { p_note: "beta" } });
    server.reachable = true;
    server.asked = [];
    answer(json({ user: { id: "alex" } }));
    await over;
    expect(server.asked).toEqual([ME, ROW]);
    expect(server.sent).toEqual([{ path: ROW, body: { values: { p_note: "beta" } }, as: "robin" }]);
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
    await turns();
    expect(says()).toBe("Offline, 1 change waiting");
    server.reachable = true;
    await flush();
    expect(sent()).toEqual([{ path: PAGE, body: { title: "alpha" } }]);
  });
});

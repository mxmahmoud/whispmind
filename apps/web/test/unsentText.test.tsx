import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { CONTENT_VERSION, t, type PageDetail } from "@whispmind/shared";

// What was written in pages without a connection is kept on the device, and a sign-out deletes it there. So it is sent before,
// also that of pages which were left long ago or in another tab; and the person is asked before any of it is lost.

vi.hoisted(() => {
  // The shared UI components and the language read the page as they load.
  const g = globalThis as Record<string, unknown>;
  g.document = { querySelector: () => null, documentElement: { style: {} }, getElementById: () => null, createElement: () => ({}), head: { appendChild: () => {} } };
  g.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  g.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false, addEventListener: () => {} }) });
});
const asks = vi.hoisted(() => ({ questions: [] as string[], yes: false }));
vi.mock("../src/lib/confirm", async (original) => ({
  ...(await original<object>()),
  askConfirm: async (message: string) => {
    asks.questions.push(message);
    return asks.yes;
  },
}));
vi.mock("y-indexeddb", async () => ({ IndexeddbPersistence: (await import("./liveStandIn")).LocalCopy }));

import { useLiveDocument } from "../src/lib/liveDocument";
import { sendOrQueue } from "../src/lib/offline";
import { keys } from "../src/lib/queries";
import { useSession } from "../src/lib/session";
import { browserStorage, draw, leave, LocalCopy, pass, queries, server, setup, teardown } from "./liveStandIn";

const copy = (id: string) => `nootion-page-v${CONTENT_VERSION}-${id}`;
const write = (into: Y.Doc, line: string) => {
  const p = new Y.XmlElement("paragraph");
  p.insert(0, [new Y.XmlText(line)]);
  into.getXmlFragment("default").push([p]);
};
/** A page that was left with this line in it, which the server lacks. */
const left = (id: string, line: string, name = copy(id)) => {
  const doc = new Y.Doc();
  write(doc, line);
  LocalCopy.stores.set(name, [Y.encodeStateAsUpdate(doc)]);
  LocalCopy.marks.set(`${name} notTaken`, 1);
};
const marks = () => [...LocalCopy.marks.keys()].filter((mark) => mark.endsWith(" notTaken"));

let session: ReturnType<typeof useSession>;
let page: Y.Doc | undefined;
function Page() {
  page = useLiveDocument("p1", { queryKey: keys.page("p1"), read: async (ask) => (await ask<{ page: PageDetail }>("/pages/p1?visit=false")).page, canEdit: true })?.doc;
  return null;
}
function App({ open }: { open: boolean }) {
  session = useSession();
  return open ? <Page /> : null;
}
const type = (line: string) => act(() => write(page!, line));

/** What came of the sign-out: true once it is done, false when the person stays, or why it couldn't be done. */
let over: unknown;
const signOut = async (ms: number) => {
  over = undefined;
  const end = async () => {
    server.signedIn = null;
    server.end();
  };
  act(() => void session.signOut(end).then((is) => (over = is), (e: Error) => (over = e.message)));
  await pass(ms);
};
const question = (count: number, ...names: string[]) => [t("offline.unsentText", { count }), ...names].join("\n");

beforeEach(() => {
  setup();
  vi.stubGlobal("indexedDB", browserStorage());
  // Whose the kept copies are.
  localStorage.setItem("whispmind-offline-user", "alex");
  Object.assign(asks, { questions: [], yes: false });
});
afterEach(teardown);

describe("signing out with text that was written without a connection", () => {
  it("sends that of a page which was left before the connection was back, and asks nothing", async () => {
    left("p2", "On the train");
    left("p3", "In the tunnel");
    await draw(<App open={false} />);
    await signOut(500);
    expect(server.text()).toContain("On the train");
    expect(server.text()).toContain("In the tunnel");
    expect(server.opened.sort()).toEqual(["p2", "p3"]);
    // As the person whose text it is.
    expect(server.tokens).toEqual(["alex", "alex"]);
    expect(asks.questions).toEqual([]);
    expect(over).toBe(true);
    expect([...LocalCopy.stores.keys()]).toEqual([]);
  });

  it("sends that of the open page at once, though its next try to connect is still to come", async () => {
    await draw(<App open />);
    server.drop();
    await pass(8000);
    type("On the train");
    server.reachable = true;
    await signOut(500);
    expect(server.text()).toContain("On the train");
    expect([asks.questions, over]).toEqual([[], true]);
  });

  it("does so also when the browser keeps no copy, and with what is written meanwhile", async () => {
    LocalCopy.blocked = true;
    await draw(<App open />);
    server.drop();
    await pass(8000);
    type("On the train");
    server.reachable = true;
    await signOut(15);
    type("And on");
    await pass(500);
    expect(server.text()).toContain("On the train");
    expect(server.text()).toContain("And on");
    expect([asks.questions, over]).toEqual([[], true]);
  });

  it("asks when a page doesn't take it any more, names the page, and stays when the person would rather keep it", async () => {
    left("p2", "On the train");
    left("p3", "In the tunnel");
    left("p4", "At sea");
    ["p2", "p4"].forEach((id) => server.refuses.add(id));
    await draw(<App open={false} />);
    queries.setQueryData(keys.pages("w1"), [{ id: "p2", title: "Shopping list", icon: null }]);
    await signOut(500);
    // Of the other page nothing is known here.
    expect(asks.questions).toEqual([question(2, "Shopping list")]);
    expect(over).toBe(false);
    expect(server.signedIn).toBe("alex");
    expect(LocalCopy.stores.has(copy("p2"))).toBe(true);
    asks.yes = true;
    await signOut(500);
    expect(asks.questions).toHaveLength(2);
    expect(over).toBe(true);
    expect([...LocalCopy.stores.keys()]).toEqual([]);
  });

  it("asks when the page is only read by now", async () => {
    left("p1", "Too late");
    server.role = "viewer";
    await draw(<App open={false} />);
    await signOut(500);
    expect(asks.questions).toEqual([question(1, "Ideas")]);
    expect(over).toBe(false);
  });

  it("asks once for the text and the changes that wait beside it", async () => {
    left("p1", "Too late");
    await draw(<App open={false} />);
    server.reachable = false;
    await act(async () => void sendOrQueue("/pages/p1", { title: "Plans" }));
    await pass(50);
    Object.assign(server, { reachable: true, role: "viewer" });
    const others = fetch;
    // A proxy in front of the server wants a sign-in of its own for the change.
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (init.method === "PATCH" ? new Response("Sign in", { status: 401 }) : others(url, init)));
    await signOut(500);
    expect(asks.questions).toEqual([`${t("offline.unsent", { count: 1 })}\n\n${question(1, "Plans")}`]);
    expect(over).toBe(false);
  });

  it("isn't tried without a connection", async () => {
    left("p2", "On the train");
    await draw(<App open={false} />);
    server.reachable = false;
    await signOut(500);
    expect(asks.questions).toEqual([]);
    expect(over).toBe(t("offline.unavailable"));
    expect(server.signedIn).toBe("alex");
    expect(marks()).toEqual([`${copy("p2")} notTaken`]);
  });

  it("asks after five seconds when the live connection never opens, however many pages there are", async () => {
    for (const id of ["p2", "p3", "p4", "p5", "p6", "p7"]) left(id, "On the train");
    await draw(<App open={false} />);
    server.deaf = true;
    await signOut(4900);
    expect(asks.questions).toEqual([]);
    await pass(500);
    expect(asks.questions).toEqual([question(6)]);
    expect(over).toBe(false);
  });

  it("sends nothing as somebody else who has signed in in another tab meanwhile, and asks", async () => {
    left("p2", "On the train");
    await draw(<App open={false} />);
    server.signedIn = "sam";
    await signOut(500);
    expect(server.text()).toBe("");
    expect(asks.questions).toEqual([question(1)]);
  });

  it("takes over a copy from before an update, and isn't misled by the mark that stays there", async () => {
    const older = "nootion-page-p2";
    left("p2", "On the train", older);
    server.refuses.add("p9");
    left("p9", "Elsewhere");
    await draw(<App open={false} />);
    await signOut(500);
    expect(server.text()).toContain("On the train");
    expect(asks.questions).toEqual([question(1)]);
    // The page was opened since, and the server has all of it.
    LocalCopy.marks.delete(`${copy("p2")} notTaken`);
    expect(LocalCopy.marks.has(`${older} notTaken`)).toBe(true);
    server.refuses.add("p2");
    await signOut(500);
    expect(asks.questions).toEqual([question(1), question(1)]);
  });

  describe("on a device that keeps many pages", () => {
    /** Its storage looks into one copy after the other, each in `ms`, and into none after `most`. */
    const slowly = (ms: number, most = Infinity) => {
      const storage = browserStorage();
      let opened = 0;
      vi.stubGlobal("indexedDB", {
        ...storage,
        open: (name: string) => {
          const at = ++opened;
          const request: { result: object; onsuccess?: () => void } = { result: storage.open(name).result };
          if (at <= most) setTimeout(() => request.onsuccess?.(), at * ms);
          return request;
        },
      });
    };
    const kept = (count: number) => {
      for (let i = 0; i < count; i++) LocalCopy.stores.set(copy(`q${i}`), []);
    };

    it("finds the one with such text however long that takes, and sends it or asks", async () => {
      kept(300);
      left("p2", "On the train");
      left("p3", "In the tunnel");
      server.refuses.add("p3");
      slowly(30);
      await draw(<App open={false} />);
      await signOut(12_000);
      expect(server.text()).toContain("On the train");
      expect(asks.questions).toEqual([question(1)]);
      expect(over).toBe(false);
      expect(LocalCopy.stores.has(copy("p3"))).toBe(true);
    });

    it("asks when the storage falls silent before all of them were looked at", async () => {
      kept(5);
      left("p2", "On the train");
      slowly(30, 3);
      await draw(<App open={false} />);
      await signOut(2900);
      expect(asks.questions).toEqual([]);
      await pass(500);
      // Three of the six were looked at, and the one with the text is the last.
      expect(asks.questions).toEqual([question(3)]);
      expect([over, LocalCopy.stores.has(copy("p2"))]).toEqual([false, true]);
      asks.yes = true;
      await signOut(3500);
      expect([over, [...LocalCopy.stores.keys()]]).toEqual([true, []]);
    });

    it("asks when it doesn't even say which pages there are", async () => {
      left("p2", "On the train");
      vi.stubGlobal("indexedDB", { ...browserStorage(), databases: () => new Promise(() => {}) });
      await draw(<App open={false} />);
      await signOut(3500);
      expect(asks.questions).toEqual([question(1)]);
      expect([over, LocalCopy.stores.has(copy("p2"))]).toEqual([false, true]);
    });
  });

  it("asks the server nothing more when there is no such text", async () => {
    await draw(<App open />);
    type("At home");
    await pass(100);
    const { length } = server.requests;
    await signOut(500);
    expect(over).toBe(true);
    expect(server.requests.slice(length)).not.toContain("/auth/logout");
    expect(server.opened).toEqual(["p1"]);
  });
});

describe("the mark beside the copy of a page", () => {
  /** On a page whose connection is dead, which nobody has noticed yet. */
  const deaf = async () => {
    await draw(<App open />);
    server.deaf = true;
  };

  it("is there a second after a change that the server doesn't confirm, though the connection seems open", async () => {
    await deaf();
    type("In the lift");
    await pass(900);
    expect(marks()).toEqual([]);
    await pass(200);
    expect(marks()).toEqual([`${copy("p1")} notTaken`]);
  });

  it("is there as soon as the page is left, also when another tab has taken it away meanwhile", async () => {
    await deaf();
    type("In the lift");
    await leave();
    expect(marks()).toEqual([`${copy("p1")} notTaken`]);
    await deaf();
    type("On the stairs");
    await pass(1100);
    LocalCopy.marks.clear();
    await leave();
    expect(marks()).toEqual([`${copy("p1")} notTaken`]);
  });

  it("isn't there for what the server has confirmed", async () => {
    await draw(<App open />);
    type("At home");
    await pass(1500);
    type("Again");
    await pass(50);
    await leave();
    expect(marks()).toEqual([]);
  });
});

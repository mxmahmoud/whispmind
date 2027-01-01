import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { APP_OUTDATED, CONTENT_VERSION, readContentVersion } from "@whispmind/shared";
import { fillY, readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * An app of another version than the server. Its editor would delete from a page the kinds of block that it doesn't know, for everybody:
 * such a page isn't opened for it, nor sent to it. All other pages go on working.
 */

const p = (text: string): ProseMirrorNode => ({ type: "paragraph", content: [{ type: "text", text }] });
const NESTED: ProseMirrorNode = { type: "nestedBlock", content: [p("Above"), p("Under")] };
/** A reference to a block, which apps know since a later version than the one before. */
const REFERENCE: ProseMirrorNode = { type: "paragraph", content: [{ type: "text", text: "Under" }, { type: "blockMention", attrs: { target: "b", pageId: "p" } }] };
const doc = (...content: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content });

let app: FastifyInstance;
let boris: Client;
let space: string;
beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  space = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
});
afterEach(() => app.close());

it("is read as the first one where an app says nothing, or nothing that is a version", () => {
  expect([undefined, "", "x", "0", "-3", "1.5", ["2"], "2", 3].map(readContentVersion)).toEqual([1, 1, 1, 1, 1, 1, 2, 2, 3]);
});

describe("an app that opens a page for live editing", { timeout: 40_000 }, () => {
  const LONG = { timeout: 15_000, interval: 30 };
  const providers: HocuspocusProvider[] = [];
  let base: string;
  beforeEach(async () => {
    await app.listen({ port: 0, host: "127.0.0.1" });
    base = `127.0.0.1:${(app.server.address() as { port: number }).port}`;
  });
  afterEach(() => {
    for (const provider of providers.splice(0)) {
      provider.destroy();
      provider.configuration.websocketProvider.destroy();
    }
  });
  /** An editor of an app that knows `version`; an older one says nothing. */
  function open(page: string, version: number | null, c = boris) {
    const cookie = c.cookie;
    class CookieWebSocket extends WebSocket {
      constructor(url: string, protocols?: string | string[]) {
        super(url, protocols, { headers: { cookie } });
        this.on("error", () => {});
      }
    }
    const document = new Y.Doc();
    const websocketProvider = new HocuspocusProviderWebsocket({ url: `ws://${base}/collab${version === null ? "" : `?contentVersion=${version}`}`, WebSocketPolyfill: CookieWebSocket });
    const refused: string[] = [];
    let closed = 0;
    const provider = new HocuspocusProvider({ websocketProvider, name: page, document, token: "session", onAuthenticationFailed: ({ reason }) => void refused.push(reason) });
    provider.on("close", () => closed++);
    provider.attach();
    providers.push(provider);
    const content = document.getXmlFragment("default");
    return { provider, refused, content, closed: () => closed, isOpen: () => provider.isSynced, text: () => content.toString() };
  }

  it("gets a page without a newer block, also when it is older, and none with one, whether somebody has it open or not", async () => {
    const plain = await boris.createPage(space, "Plain");
    const outline = await boris.createPage(space, "Outline");
    await writeContent(app.collab, app.db, outline, doc(NESTED), null);
    const older = open(plain, null);
    const shut = open(outline, null);
    await vi.waitFor(() => expect([older.isOpen(), shut.refused.length > 0]).toEqual([true, true]), LONG);
    expect(shut.refused[0]).toBe(APP_OUTDATED);
    const today = open(outline, CONTENT_VERSION);
    await vi.waitFor(() => expect(today.text()).toContain("Under"), LONG);
    const before = open(outline, 2);
    await vi.waitFor(() => expect(before.text()).toContain("Under"), LONG);
    const referring = await boris.createPage(space, "Referring");
    await writeContent(app.collab, app.db, referring, doc(REFERENCE), null);
    const late = open(referring, CONTENT_VERSION - 1);
    await vi.waitFor(() => expect(late.refused).toEqual([APP_OUTDATED]), LONG);
    expect([shut.text(), late.text()]).toEqual(["", ""]);
    // A text that only speaks of such a block is no block.
    await writeContent(app.collab, app.db, plain, doc(p('"type":"nestedBlock"')), null);
    const reader = open(plain, null);
    await vi.waitFor(() => expect(reader.text()).toContain("nestedBlock"), LONG);
  });

  it.each(["somebody else's editor", "the server"])("is shut out as such a block comes into the open page from %s, before it gets it", async (from) => {
    const page = await boris.createPage(space, "Notes");
    await writeContent(app.collab, app.db, page, doc(p("First")), null);
    const older = open(page, null);
    const today = open(page, CONTENT_VERSION);
    await vi.waitFor(() => expect([older.text(), today.text()].every((text) => text.includes("First"))).toBe(true), LONG);
    // Whatever the older editor is sent, it would take the block out at once.
    older.content.observeDeep(() => {
      const at = older.content.toArray().findIndex((item) => (item as Y.XmlElement).nodeName === "nestedBlock");
      if (at >= 0) older.content.delete(at, 1);
    });
    // Within another block, too.
    const callout: ProseMirrorNode = { type: "callout", content: [p("Look"), NESTED] };
    if (from === "the server") await boris.post(`/api/pages/${page}/content`, { content: doc(callout, NESTED) });
    else fillY(today.content, [callout, NESTED]);
    await vi.waitFor(() => expect(older.refused[0]).toBe(APP_OUTDATED), LONG);
    expect(older.text()).not.toContain("Under");
    await vi.waitFor(() => expect(today.text()).toContain("Under"), LONG);
    expect(today.closed()).toBe(0);
    // What the older one typed meanwhile is still with it, and comes with the app once that is loaded anew.
    fillY(older.content, [p("Meanwhile")]);
    const newer = open(page, CONTENT_VERSION);
    await vi.waitFor(() => expect(newer.isOpen()).toBe(true), LONG);
    Y.applyUpdate(newer.provider.document, Y.encodeStateAsUpdate(older.provider.document));
    await vi.waitFor(() => expect(today.text()).toContain("Meanwhile"), LONG);
    expect(JSON.stringify(readContent(app.collab, app.db, page)).match(/nestedBlock/g)).toHaveLength(2);
  });
});

describe("an app that syncs a space", () => {
  const PEER = "computer-0001";
  const pull = (version: number | null, c = boris, more = "") => c.get(`/api/sync/${space}/changes?since=0&peer=${PEER}${version === null ? "" : `&contentVersion=${version}`}${more}`);

  it("goes on when it is older, as long as no page has a block that it doesn't know", async () => {
    const page = await boris.createPage(space, "Notes");
    await writeContent(app.collab, app.db, page, doc(p('"type":"nestedBlock"')), null);
    const res = await pull(null);
    expect([res.statusCode, res.json().contentVersion]).toEqual([200, CONTENT_VERSION]);
    const pages = (res.json().changes as { entity: string }[]).filter((c) => c.entity === "page");
    expect((await boris.post(`/api/sync/${space}/push`, { peer: PEER, changes: pages })).statusCode).toBe(200);
  });

  it.each<[string, ProseMirrorNode, number]>([
    ["blocks under another one", NESTED, 1],
    ["a reference to a block", REFERENCE, 2],
  ])("is told to update as a page has %s, before it gets or changes it, and gets everything once it is", async (_, block, version) => {
    const page = await boris.createPage(space, "Outline");
    await writeContent(app.collab, app.db, page, doc(block), null);
    for (const res of [await pull(null), await pull(version), await pull(null, boris, "&only=page")]) {
      expect([res.statusCode, res.json().error]).toEqual([426, APP_OUTDATED]);
      expect(res.body).not.toContain("Under");
    }
    const today = await pull(CONTENT_VERSION);
    expect(today.statusCode).toBe(200);
    const changes = (today.json().changes as { entity: string }[]).filter((c) => c.entity === "page");
    const push = (contentVersion?: number) => boris.post(`/api/sync/${space}/push`, { peer: PEER, changes, contentVersion });
    expect([(await push()).statusCode, (await push(CONTENT_VERSION)).statusCode]).toEqual([426, 200]);
    expect(readContent(app.collab, app.db, page)).toEqual(doc(block));
  });

  it("isn't told of blocks in a space that its person can't open", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const secret = await boris.createPage(space, "Outline");
    await writeContent(app.collab, app.db, secret, doc(NESTED), null);
    expect((await pull(null, alice)).statusCode).toBe(404);
    const own = (await alice.post("/api/workspaces", { name: "Own" })).json().workspace.id;
    const { data } = ((await pull(CONTENT_VERSION)).json().changes as { id: string; data: object }[]).find((c) => c.id === secret)!;
    // A push that names a page of another space: it is left out, as ever.
    const res = await alice.post(`/api/sync/${own}/push`, { peer: PEER, changes: [{ entity: "page", id: secret, data: { ...data, workspaceId: own } }] });
    expect([res.statusCode, res.json().applied]).toEqual([200, 0]);
  });
});

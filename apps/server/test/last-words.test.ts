import path from "node:path";
import fs from "node:fs";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import WebSocket from "ws";
import yauzl from "yauzl";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import type { PageGraph } from "@whispmind/shared";
import { fillY } from "../src/collab.js";
import { pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

/*
 * What people type in an open page is stored a moment later. Whoever asks for an export, a backup or the graph within that
 * moment gets the words all the same: they are stored first, and waited for.
 */

let app: FastifyInstance;
let boris: Client;
let space: string;
let page: string;
let provider: HocuspocusProvider;
let line: HocuspocusProviderWebsocket;

/** For what the test itself waits for, on a busy computer too. */
const LONG = { timeout: 20_000, interval: 20 };
const WORDS = "Typed just now";

beforeEach(async () => {
  app = await makeApp();
  await app.listen({ port: 0, host: "127.0.0.1" });
  boris = await setupAdmin(app);
  space = await boris.personalWorkspace();
  page = await boris.createPage(space, "Ideas");
  class CookieWebSocket extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers: { cookie: boris.cookie } });
      this.on("error", () => {});
    }
  }
  const { port } = app.server.address() as { port: number };
  line = new HocuspocusProviderWebsocket({ url: `ws://127.0.0.1:${port}/collab`, WebSocketPolyfill: CookieWebSocket });
  provider = new HocuspocusProvider({ websocketProvider: line, name: page, document: new Y.Doc(), token: "session" });
  provider.attach();
  await expect.poll(() => provider.isSynced, LONG).toBe(true);
});

afterEach(async () => {
  provider.destroy();
  line.destroy();
  await app.close();
});

const stored = () => app.db.select({ text: pages.contentText }).from(pages).where(eq(pages.id, page)).get()!.text ?? "";
/** Types a line in the open page, and returns as soon as the server has it: it isn't stored yet. */
async function type(...content: Parameters<typeof fillY>[1]) {
  fillY(provider.document.getXmlFragment("default"), [{ type: "paragraph", content: [{ type: "text", text: WORDS }, ...content] }]);
  await expect.poll(() => app.collab.documents.get(page)!.getXmlFragment("default").toString(), LONG).toContain(WORDS);
  expect(stored()).toBe("");
}

/** The files of a zip, by name. */
const unzip = (bytes: Buffer) =>
  new Promise<Record<string, Buffer>>((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      const out: Record<string, Buffer> = {};
      zip.on("end", () => resolve(out));
      zip.on("entry", (entry: yauzl.Entry) =>
        zip.openReadStream(entry, (e, stream) => {
          if (e) return reject(e);
          const chunks: Buffer[] = [];
          stream.on("data", (chunk: Buffer) => chunks.push(chunk));
          stream.on("end", () => {
            out[entry.fileName] = Buffer.concat(chunks);
            zip.readEntry();
          });
        }),
      );
      zip.readEntry();
    }),
  );

describe("what was typed a moment before", { timeout: 40_000 }, () => {
  it.each([
    ["a page", () => `/api/pages/${page}/export`],
    ["a space", () => `/api/workspaces/${space}/export`],
  ])("is in the export of %s", async (_, address) => {
    await type();
    const res = await boris.get(address());
    expect(res.statusCode).toBe(200);
    expect(Object.values(await unzip(res.rawPayload)).join("\n")).toContain(WORDS);
  });

  it("is in a full backup", async () => {
    await type();
    const files = await unzip((await boris.get("/api/admin/backup")).rawPayload);
    const copy = path.join(app.config.dataDir, "copy.db");
    fs.writeFileSync(copy, files["nootion.db"]!);
    const db = new Database(copy, { readonly: true });
    expect(db.prepare("SELECT content_text FROM pages WHERE id = ?").pluck().get(page)).toBe(WORDS);
    db.close();
  });

  it("is in the graph, with a link to another page", async () => {
    const other = await boris.createPage(space, "Appointments");
    await type({ type: "pageLink", attrs: { pageId: other, title: "Appointments" } });
    const res = await boris.get("/api/pages/graph");
    expect(res.statusCode).toBe(200);
    const { links } = res.json() as PageGraph;
    expect(links.filter((link) => link.source === page && link.target === other)).toHaveLength(1);
  });

  it("is waited for also by who asks while it is being stored already", async () => {
    await type();
    // The first one's store has begun, and is held up.
    const letGo = await app.collab.documents.get(page)!.saveMutex.acquire();
    void app.collab.flushPendingStores();
    let answered = false;
    const second = app.collab.flushPendingStores().then(() => (answered = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(answered).toBe(false);
    letGo();
    await second;
    expect(stored()).toBe(WORDS);
  });

  it("holds nobody up when it can't be stored, and is stored later", async () => {
    await type();
    app.db.$client.pragma("query_only = ON");
    const from = performance.now();
    await app.collab.flushPendingStores();
    // Not by the time after which it is no longer waited for.
    expect(performance.now() - from).toBeLessThan(2500);
    expect(stored()).toBe("");
    app.db.$client.pragma("query_only = OFF");
    await expect.poll(stored, LONG).toBe(WORDS);
  });

  it("is waited for no longer than a few seconds when storing it doesn't end", async () => {
    await type();
    const letGo = await app.collab.documents.get(page)!.saveMutex.acquire();
    const from = performance.now();
    await app.collab.flushPendingStores();
    const waited = performance.now() - from;
    letGo();
    expect(waited).toBeGreaterThan(2900);
    expect(waited).toBeLessThan(15_000);
    await expect.poll(stored, LONG).toBe(WORDS);
  }, 30_000);
});

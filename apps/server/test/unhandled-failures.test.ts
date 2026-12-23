import { randomUUID } from "node:crypto";
import type http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { attachments, pages } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { fakeS3Env, startFakeS3, type FakeS3 } from "./s3-fake.js";

// What was started and fails before anything awaits it, or with nothing awaiting it at all: Node ends the process for a
// failure that nothing handles. The request or the message fails, and the server goes on.

let s3: FakeS3;
let app: FastifyInstance;
let robin: Client;
let ws: string;
const unhandled: unknown[] = [];
const note = (reason: unknown) => void unhandled.push(reason);

beforeEach(async () => {
  s3 = await startFakeS3();
  app = await makeApp(undefined, fakeS3Env(s3));
  robin = await setupAdmin(app);
  ws = await robin.personalWorkspace();
  unhandled.length = 0;
  process.on("unhandledRejection", note);
  process.on("uncaughtException", note);
});

afterEach(async () => {
  process.off("unhandledRejection", note);
  process.off("uncaughtException", note);
  vi.restoreAllMocks();
  await app.close();
  await s3.close();
});

/** Waits for what was started to have failed too: Node reports what nothing handled once the microtasks are done. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 500));

async function expectStillServing() {
  await settle();
  expect(unhandled).toEqual([]);
  expect((await robin.get("/api/health")).statusCode).toBe(200);
}

/** Puts files in the bucket, attached to a page. */
function putFiles(pageId: string, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const id = randomUUID();
    const data = Buffer.from(`file ${i}`);
    s3.objects.set(id, { data, type: "text/plain", modified: new Date() });
    app.db.insert(attachments).values({ id, pageId, filename: `${i}.txt`, mimeType: "text/plain", size: data.length }).run();
    return { id, name: `${i}.txt` };
  });
}

describe("an export while the bucket can't be reached", () => {
  it("of a database that names several files answers with an error", async () => {
    const database = (await robin.post("/api/databases", { workspaceId: ws, parentId: null, title: "Ideas" })).json().database.id as string;
    const column = (await robin.post(`/api/databases/${database}/properties`, { name: "File", type: "file", config: {} })).json().property.id as string;
    const row = (await robin.post(`/api/databases/${database}/rows`, { title: "A row", values: {} })).json().row.id as string;
    app.db.update(pages).set({ props: { [column]: putFiles(row, 3) } }).where(eq(pages.id, row)).run();
    const url = `/api/databases/${database}/export?format=whispmind`;
    expect((await robin.get(url)).statusCode).toBe(200);

    await s3.close();
    const res = await robin.get(url);
    expect(res.statusCode).toBe(500);
    expect(res.json().error).toBe("internal");
    await expectStillServing();
  });

  it("of a page with a file breaks off", async () => {
    const page = await robin.createPage(ws, "Ideas");
    putFiles(page, 2);
    const url = `/api/pages/${page}/export`;
    expect((await robin.get(url)).statusCode).toBe(200);

    await s3.close();
    // The zip has begun by the time a file is asked for: the answer is cut short, never a zip that looks whole.
    await expect(robin.get(url)).rejects.toThrow();
    await expectStillServing();
  });

  it("of a page breaks off when a file stops half-way", async () => {
    const page = await robin.createPage(ws, "Ideas");
    putFiles(page, 2);
    s3.getOverride = (_key: string, res: http.ServerResponse) => {
      res.writeHead(200, { "content-type": "text/plain", "content-length": "1000" });
      res.write("the first part", () => res.destroy());
      return true;
    };
    await expect(robin.get(`/api/pages/${page}/export`)).rejects.toThrow();
    await expectStillServing();
  });
});

describe("an e-mail sent in the background", () => {
  it("leaves nothing unhandled when the database can't be read", async () => {
    const id = await robin.id();
    const warn = vi.spyOn(app.log, "warn").mockImplementation(() => {});
    vi.spyOn(app.db, "select").mockImplementationOnce(() => {
      throw new Error("disk I/O error");
    });
    app.mailer.notifyLater(id, "reminders", { title: "Ideas", body: "", url: "/" });
    await expectStillServing();
    expect(warn).toHaveBeenCalledTimes(1);
    await app.mailer.idle();
  });
});

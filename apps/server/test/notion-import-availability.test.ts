import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client, makeApp, setupAdmin } from "./helpers.js";
import { startScaledNotion } from "./notion-scale-fixture.js";

let source: Awaited<ReturnType<typeof startScaledNotion>>;
let app: FastifyInstance;
let boris: Client;
let ws = "";

beforeEach(async () => {
  source = await startScaledNotion([[120, 12, false], [40, 8, true]]);
  app = await makeApp(undefined, { NOTION_API_URL: source.url, NOTION_REQUEST_INTERVAL: "0" });
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
});
afterEach(async () => {
  await app.close();
  app.db.$client.close();
  await source.close();
});

describe("Notion import availability", () => {
  it("keeps serving requests while rows are imported", async () => {
    expect((await boris.post("/api/import/notion", { workspaceId: ws, token: "secret_good_token" })).statusCode).toBe(200);
    // Native storage work is synchronous: unless the importer gives the event loop a turn between rows, no request
    // can be served between the first and the last of them.
    const served = new Map<string, number>();
    for (;;) {
      const { job } = (await boris.get(`/api/import/notion?workspaceId=${ws}`)).json();
      if (job.status !== "running") {
        expect(job.error).toBeNull();
        expect(job.status).toBe("done");
        break;
      }
      served.set(job.phase, (served.get(job.phase) ?? 0) + 1);
      await new Promise((r) => setImmediate(r));
    }
    expect(served.get("rows") ?? 0).toBeGreaterThan(2);
    // The full import takes a few seconds on a small runner, close to the default 5 s limit.
  }, 60_000);
});

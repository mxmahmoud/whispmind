import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { auditEvents, pages, workspaceMembers, workspaces } from "../src/db/schema.js";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
});

/** Synthetic pages, inserted in chunks so that the seeding itself stays quick. */
const seedPages = (workspaceId: string, userId: string, total: number) => {
  for (let offset = 0; offset < total; offset += 500) {
    const rows = Array.from({ length: Math.min(500, total - offset) }, (_, i) => ({
      id: randomUUID(),
      workspaceId,
      title: `Synthetic page ${offset + i}`,
      contentText: `Synthetic content ${offset + i}`,
      createdBy: userId,
    }));
    app.db.insert(pages).values(rows).run();
  }
};

/** The longest time a 50 ms timer was late while `work` ran: the time the event loop was blocked. */
const countPages = (workspaceId: string) => app.db.select().from(pages).where(eq(pages.workspaceId, workspaceId)).all().length;

const maxEventLoopLag = async (work: () => Promise<unknown>) => {
  let last = Date.now();
  let worst = 0;
  const timer = setInterval(() => {
    const now = Date.now();
    worst = Math.max(worst, now - last - 50);
    last = now;
  }, 50);
  try {
    await work();
  } finally {
    clearInterval(timer);
  }
  return worst;
};

describe("deleting a large space", () => {
  it("keeps the server responsive while the space is deleted", async () => {
    const created = await boris.post("/api/workspaces", { name: "Synthetic space" });
    const workspaceId = created.json().workspace.id as string;
    seedPages(workspaceId, await boris.id(), 4000);

    let status = 0;
    const lag = await maxEventLoopLag(async () => {
      status = (await boris.delete(`/api/workspaces/${workspaceId}`)).statusCode;
    });

    expect(status).toBe(200);
    expect(countPages(workspaceId)).toBe(0);
    // The route must give the event loop back often enough for other requests to be served.
    expect(lag).toBeLessThan(500);
  }, 120_000);

  it("empties a space whose page count is a multiple of the batch size", async () => {
    const created = await boris.post("/api/workspaces", { name: "Synthetic space" });
    const workspaceId = created.json().workspace.id as string;
    seedPages(workspaceId, await boris.id(), 40);

    const res = await boris.delete(`/api/workspaces/${workspaceId}/content`);

    expect(res.statusCode).toBe(200);
    expect(res.json().deleted).toBe(40);
    expect(countPages(workspaceId)).toBe(0);
  });

  it("stops when the owner loses the role while the pages are deleted", async () => {
    const created = await boris.post("/api/workspaces", { name: "Synthetic space" });
    const workspaceId = created.json().workspace.id as string;
    const borisId = await boris.id();
    seedPages(workspaceId, borisId, 500);

    const deletion = boris.delete(`/api/workspaces/${workspaceId}`);
    // Once the first batches are gone, the role changes, as another request would do.
    for (let turn = 0; countPages(workspaceId) === 500; turn++) {
      expect(turn).toBeLessThan(10_000);
      await new Promise((resolve) => setImmediate(resolve));
    }
    app.db
      .update(workspaceMembers)
      .set({ role: "editor" })
      .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, borisId)))
      .run();
    const res = await deletion;

    expect(res.statusCode).toBe(404);
    const left = countPages(workspaceId);
    expect(left).toBeGreaterThan(0);
    expect(app.db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).get()).toBeDefined();
    expect(app.db.select().from(auditEvents).where(eq(auditEvents.action, "workspace.deleted")).all()).toEqual([]);
    // The pages already gone are on record.
    const emptied = app.db.select().from(auditEvents).where(eq(auditEvents.action, "workspace.emptied")).all();
    expect(emptied.map((entry) => entry.details)).toEqual([{ pages: 500 - left }]);
  });

  it("records one deletion when two requests delete the same space", async () => {
    const created = await boris.post("/api/workspaces", { name: "Synthetic space" });
    const workspaceId = created.json().workspace.id as string;
    seedPages(workspaceId, await boris.id(), 200);

    const statuses = (await Promise.all([boris.delete(`/api/workspaces/${workspaceId}`), boris.delete(`/api/workspaces/${workspaceId}`)])).map(
      (res) => res.statusCode,
    );

    expect(statuses.sort()).toEqual([200, 404]);
    expect(countPages(workspaceId)).toBe(0);
    expect(app.db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).get()).toBeUndefined();
    const entries = app.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.action, "workspace.deleted"), eq(auditEvents.targetId, workspaceId)))
      .all();
    expect(entries).toHaveLength(1);
  });
});

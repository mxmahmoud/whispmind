import { beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { canReadAs, withReadableRows } from "../src/databases.js";
import { readableChildren } from "../src/permissions.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// Rows are checked together on the paths that must check every row (identity filters, imported views):
// the answer must be the one a page-by-page check gives.
let app: FastifyInstance;
let boris: Client;
let eve: Client;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  eve = await inviteUser(app, boris, { name: "Eve", email: "eve@example.com", password: "eve-password" });
});

async function database(title: string) {
  const res = await boris.post("/api/databases", { workspaceId: await boris.personalWorkspace(), parentId: null, title });
  return res.json().database.id as string;
}
const addRow = async (id: string, title: string) => (await boris.post(`/api/databases/${id}/rows`, { values: {}, title })).json().row.id as string;

describe("rows checked together", () => {
  it("gives the page-by-page answer: live rows of a readable database, a share on one row, nothing else", async () => {
    const tasks = await database("Tasks");
    const other = await database("Other");
    const [kept, trashed, shared] = [await addRow(tasks, "Kept"), await addRow(tasks, "Trashed"), await addRow(tasks, "Shared")];
    const foreign = await addRow(other, "Foreign");
    expect((await boris.delete(`/api/pages/${trashed}`)).statusCode).toBe(200);
    const eveId = await eve.id();
    expect((await boris.put(`/api/pages/${shared}/shares`, { userId: eveId, role: "viewer" })).statusCode).toBe(200);
    const ids = [kept, trashed, shared, foreign];

    for (const [user, expected] of [[await boris.id(), [kept, shared]], [eveId, []]] as const) {
      expect([...readableChildren(app.db, user, tasks, ids)].sort()).toEqual([...expected].sort());
      const one = canReadAs(app.db, user);
      const together = withReadableRows(one, tasks, ids);
      for (const id of ids) expect(together(id), `${user} ${id}`).toBe(one(id));
    }
    // Eve reads the shared row through its own share, not through the database.
    expect(withReadableRows(canReadAs(app.db, eveId), tasks, ids)(shared)).toBe(true);
    expect(readableChildren(app.db, await boris.id(), tasks, [])).toEqual(new Set());
  });
});

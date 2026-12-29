import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq, inArray } from "drizzle-orm";
import type { DatabaseProperty } from "@whispmind/shared";
import { isOutside, noteOutside, type OutsideWay } from "../src/ai-outside.js";
import type { AiProvider } from "../src/ai-types.js";
import { outsidePages, pages, pastPageWriters } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { originHeader } from "../src/origin.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/*
 * That a text isn't from outside, only a person says, in the app: with the tick at an import, and by taking the mark off a page and all
 * below it. Whatever acts for them can't: a text from outside could be behind it.
 */

let app: FastifyInstance;
let alex: Client;
let sam: Client;
let samId: string;
let own: string;
let team: string;

const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  if (res.statusCode >= 300) throw new Error(`${res.statusCode} ${res.body}`);
  return res;
};
const refused = (res: { statusCode: number; json(): { error: string } }) => [res.statusCode, res.json().error];

const service: AiProvider = {
  info: () => ({ available: true, provider: "anthropic", model: "test-model", service: "anthropic", guests: true, efforts: ["default"], runEffort: "medium", search: false, searchHost: null }),
  budget: () => ({ limit: 0, used: 0 }),
  complete: async () => ({ text: "", ended: "ok" }),
};

beforeEach(async () => {
  app = await makeApp();
  alex = await setupAdmin(app);
  ok(await alex.put("/api/admin/settings", { aiRuns: true }));
  app.aiRuns.provide(service);
  sam = await inviteUser(app, alex, { name: "Sam", email: "sam@example.com", password: "sam-password-1", locale: "en" });
  samId = await sam.id();
  own = await alex.personalWorkspace();
  team = ok(await alex.post("/api/workspaces", { name: "Garden" })).json().workspace.id;
  ok(await alex.put(`/api/workspaces/${team}/members`, { userId: samId, role: "editor" }));
});
afterEach(() => app.close());

type Base = { id: string; title: string; name: string };
async function database(title: string, parentId: string | null = null, space = own): Promise<Base> {
  const made = ok(await alex.post("/api/databases", { workspaceId: space, parentId, title })).json().database as { id: string; properties: DatabaseProperty[] };
  const first = made.properties.find((p) => p.type === "title")!;
  return { id: made.id, title: first.id, name: first.name };
}
const newRow = async (base: Base, title: string) => ok(await alex.post(`/api/databases/${base.id}/rows`, { title })).json().row.id as string;
const marks = async (id: string, who = alex) => ok(await who.get(`/api/pages/${id}/outside`)).json() as { marks: number };
const take = (id: string, who = alex) => who.delete(`/api/pages/${id}/outside`);
const outside = (ids: string[]) => ids.map((id) => isOutside(app.db, id));
/** The lines in the activity log: what each is about, and its facts. */
const log = async () =>
  (ok(await alex.get("/api/admin/audit?limit=50")).json().events as { action: string; actor: { name: string }; target: { type: string; id: string; label: string }; details: object }[])
    .filter((e) => e.action === "ai.own_words")
    .map((e) => [e.actor.name, e.target.type, e.target.id, e.target.label, e.details]);
/** Headers of a request as a plugin makes it for Alex, and one that a script makes with a token of theirs. */
const plugin = async () => ({ [ACT_AS_HEADER]: await alex.id(), [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader("integration", "assistant") });
const script = async () => ({ authorization: `Bearer ${ok(await alex.post("/api/tokens", { name: "Script", workspaceIds: [own, team], readOnly: false, expiresInDays: null })).json().token}` });

describe("the mark of a page, taken off", () => {
  it("goes from the page and all below it, but not from what a calendar or a form fills, nor from what lies in the trash", async () => {
    const top = await alex.createPage(own, "Moved in");
    const ways: OutsideWay[] = ["import", "copy", "answer", "routine", "web"];
    const below: string[] = [];
    for (const way of ways) {
      const id = await alex.createPage(own, way, below.at(-1) ?? top);
      noteOutside(app.db, [id], way);
      below.push(id);
    }
    const list = await database("Shopping", top);
    const [row, plain] = [await newRow(list, "Milk"), await newRow(list, "Bread")];
    noteOutside(app.db, [row], "import");
    // A guest could write there once, and Sam, who is a member.
    app.db.insert(pastPageWriters).values([{ pageId: plain, userId: "gone", guest: true }, { pageId: plain, userId: samId, guest: false }]).run();
    const [calendar, answers, trashed, beside] = [await database("Calendar", top), await database("Answers", top), await alex.createPage(own, "Old", top), await alex.createPage(own, "Beside")];
    noteOutside(app.db, [calendar.id]);
    noteOutside(app.db, [answers.id], "form");
    noteOutside(app.db, [trashed, beside], "import");
    ok(await alex.delete(`/api/pages/${trashed}`));

    expect(await marks(top)).toEqual({ marks: 7 });
    expect(ok(await take(top)).json()).toEqual({ marks: 7, still: false });
    expect(outside([top, ...below, list.id, row, plain])).toEqual(Array.from({ length: 9 }, () => false));
    expect(app.db.select().from(outsidePages).all().map((o) => [o.pageId, o.way]).sort()).toEqual([[calendar.id, "synced"], [answers.id, "form"], [trashed, "import"], [beside, "import"]].sort());
    expect(app.db.select().from(pastPageWriters).where(eq(pastPageWriters.pageId, plain)).all()).toEqual([{ pageId: plain, userId: samId, guest: false }]);
    // Restored, the page is as it was.
    ok(await alex.post(`/api/pages/${trashed}/restore`));
    expect(outside([trashed])).toEqual([true]);

    // One line for what was done, none for what wasn't.
    expect(await marks(list.id)).toEqual({ marks: 0 });
    expect(ok(await take(calendar.id)).json()).toEqual({ marks: 0, still: true });
    expect(await log()).toEqual([["Alex", "page", top, "Moved in", { pages: 7 }]].map(([, ...rest]) => [expect.any(String), ...rest]));
  });

  it("says when the page counts as from outside all the same", async () => {
    const top = await alex.createPage(own, "Moved in");
    const page = await alex.createPage(own, "Notes", top);
    noteOutside(app.db, [top, page], "import");
    expect(ok(await take(page)).json()).toEqual({ marks: 1, still: true });
    expect(ok(await take(top)).json()).toEqual({ marks: 1, still: false });
    const calendar = await database("Calendar");
    const event = await newRow(calendar, "Match");
    noteOutside(app.db, [calendar.id]);
    noteOutside(app.db, [event], "routine");
    expect(ok(await take(event)).json()).toEqual({ marks: 1, still: true });
    expect(outside([event])).toEqual([true]);
  });

  it("comes back with the next text from outside", async () => {
    const page = await alex.createPage(own, "Notes");
    noteOutside(app.db, [page], "import");
    ok(await take(page));
    noteOutside(app.db, [page], "routine");
    expect([outside([page]), await marks(page)]).toEqual([[true], { marks: 1 }]);
  });

  it("is counted for whoever can take it off, and for nobody else who can read the page: a menu asks, and is never refused", async () => {
    const page = await alex.createPage(own, "Notes");
    noteOutside(app.db, [page], "import");
    expect((await sam.get(`/api/pages/${page}/outside`)).statusCode).toBe(404);
    for (const role of ["viewer", "commenter", "editor", "full"]) {
      ok(await alex.put(`/api/pages/${page}/shares`, { userId: samId, role }));
      expect(await marks(page, sam), role).toEqual({ marks: role === "full" ? 1 : 0 });
    }
    // Without an assistant the mark means nothing.
    app.aiRuns.withdraw(service);
    expect(await marks(page)).toEqual({ marks: 0 });
    app.aiRuns.provide(service);
    ok(await alex.put("/api/admin/settings", { aiRuns: false }));
    expect(await marks(page)).toEqual({ marks: 0 });
  });

  it("is a person's to take off, in the app and with full access: no script, no plugin, nobody who may only edit or read", async () => {
    const page = await alex.createPage(own, "Notes");
    noteOutside(app.db, [page], "import");
    for (const headers of [await plugin(), await script()])
      for (const method of ["GET", "DELETE"] as const) expect((await app.inject({ method, url: `/api/pages/${page}/outside`, headers })).statusCode, method).toBe(403);
    for (const role of [null, "viewer", "editor"]) {
      if (role) ok(await alex.put(`/api/pages/${page}/shares`, { userId: samId, role }));
      expect((await take(page, sam)).statusCode, String(role)).toBe(404);
    }
    const { url } = ok(await alex.post(`/api/pages/${page}/guests`, { email: "kim@example.com", role: "editor" })).json() as { url: string };
    const kim = new Client(app);
    ok(await kim.post(`/api/invitations/${url.split("/").pop()}/accept`, { name: "Kim", email: "kim@example.com", password: "guest-password", locale: "en" }));
    expect([refused(await take(page, kim)), await marks(page, kim)]).toEqual([[403, "guest_forbidden"], { marks: 0 }]);
    expect((await take(page, new Client(app))).statusCode).toBe(401);
    expect([outside([page]), await log()]).toEqual([[true], []]);
    // Who may do all with it can.
    ok(await alex.put(`/api/pages/${page}/shares`, { userId: samId, role: "full" }));
    expect(ok(await take(page, sam)).json()).toEqual({ marks: 1, still: true });
    expect((await log()).map(([who]) => who)).toEqual(["Sam"]);
  });
});

describe("an import of one's own words", () => {
  const boundary = "----own-words";
  const files = (fields: Record<string, string>, named: Record<string, string>) => ({
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    payload:
      Object.entries(fields).map(([k, v]) => `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`).join("") +
      Object.entries(named).map(([name, text]) => `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n${text}\r\n`).join("") +
      `--${boundary}--\r\n`,
  });
  const sent = (fields: Record<string, string>, named: Record<string, string>, headers: Record<string, string> = { cookie: alex.cookie }) => {
    const form = files(fields, named);
    return app.inject({ method: "POST", url: "/api/import/files", headers: { ...headers, ...form.headers }, payload: form.payload });
  };
  const NAMED = { "Beds.md": "# Beds\n\nTulips", "Plants.csv": "Name,Colour\nRose,red\n" };
  /** Imports the files, and gives what was made: the ids by title. */
  async function imported(fields: Record<string, string>): Promise<Record<string, string>> {
    ok(await sent({ workspaceId: own, ...fields }, NAMED));
    for (let i = 0; i < 300; i++) {
      const { job } = ok(await alex.get(`/api/import/files?workspaceId=${own}`)).json();
      if (job.status !== "running") {
        expect(job).toMatchObject({ status: "done", error: null });
        break;
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    return Object.fromEntries(app.db.select({ id: pages.id, title: pages.title }).from(pages).where(inArray(pages.title, ["Beds", "Plants", "Rose"])).all().map((p) => [p.title, p.id]));
  }

  it("leaves no mark on files that the person says are theirs, and one on all others", async () => {
    const mine = await imported({ own: "true" });
    expect([Object.keys(mine).sort(), outside(Object.values(mine))]).toEqual([["Beds", "Plants", "Rose"], [false, false, false]]);
    const name = app.db.$client.prepare("SELECT name FROM workspaces WHERE id = ?").pluck().get(own);
    expect((await log()).map((line) => line.slice(1))).toEqual([["workspace", own, name, { via: "import" }]]);
    const folder = await alex.createPage(own, "Folder");
    for (const fields of [{}, { own: "false" }] as Record<string, string>[]) {
      app.db.delete(pages).where(inArray(pages.title, ["Beds", "Plants", "Rose"])).run();
      expect(outside(Object.values(await imported({ parentId: folder, ...fields })))).toEqual([true, true, true]);
    }
    expect(await log()).toHaveLength(1);
  });

  it("leaves none either on the rows of a CSV file, nor on the table for its new columns", async () => {
    const list = await database("Shopping");
    const add = async (csv: string, more: object = {}) => ok(await alex.post(`/api/databases/${list.id}/import`, { csv, ...more }));
    const rows = async () => (ok(await alex.post(`/api/databases/${list.id}/query`, {})).json().rows as { id: string }[]).map((r) => r.id);
    await add(`${list.name},Shop\nMilk,Market\n`, { own: true });
    expect(outside([list.id, ...(await rows())])).toEqual([false, false]);
    expect((await log()).map((line) => line.slice(1))).toEqual([["page", list.id, "Shopping", { via: "import" }]]);
    await add(`${list.name}\nBread\n`);
    expect(outside([list.id, ...(await rows())]).sort()).toEqual([false, false, true]);
    await add(`${list.name},Price\nTea,2\n`, { own: false });
    expect(outside([list.id])).toEqual([true]);
    expect(await log()).toHaveLength(1);
  });

  it("is refused to whatever acts for the person, before anything is written", async () => {
    const list = await database("Shopping");
    const csv = `${list.name}\nMilk\n`;
    for (const headers of [await plugin(), await script()]) {
      const table = (own?: boolean) => app.inject({ method: "POST", url: `/api/databases/${list.id}/import`, headers, payload: { csv, ...(own === undefined ? {} : { own }) } });
      expect((await table(true)).statusCode).toBe(403);
      expect(ok(await app.inject({ method: "POST", url: `/api/databases/${list.id}/query`, headers, payload: {} })).json().rows).toEqual([]);
      expect((await sent({ workspaceId: own, own: "true" }, NAMED, headers)).statusCode).toBe(403);
      expect((await app.inject({ method: "POST", url: "/api/import/notion", headers, payload: { workspaceId: own, token: `secret_${randomUUID()}`, own: true } })).statusCode).toBe(403);
      // Without it, the rows come in as before, and are marked.
      ok(await table());
      const [row] = ok(await alex.post(`/api/databases/${list.id}/query`, {})).json().rows as { id: string }[];
      expect(outside([row!.id])).toEqual([true]);
      app.db.delete(pages).where(eq(pages.id, row!.id)).run();
    }
    expect([app.db.select().from(pages).where(inArray(pages.title, ["Beds", "Plants"])).all(), await log()]).toEqual([[], []]);
  });
});

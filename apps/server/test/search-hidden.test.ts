import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import type { SearchResult } from "@whispmind/shared";
import { pagesFor } from "../src/ai-look.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A search among many pages that whoever searches doesn't get: in the trash, or of others. All of these match better than theirs.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let ws: string;
let team: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  ws = await boris.personalWorkspace();
  team = (await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id;
});
afterEach(async () => {
  await app.close();
});

const HIDDEN = 400;
/** The word, once in a long text: what is hidden has it in a title of its own. */
const LONG = `${"The gate opens early on most days of the summer. ".repeat(12)}Ask at the swimming hall.`;

/** Pages written straight into the database, one per title. */
function add(space: string, parentId: string | null, kind: "page" | "row" | "database", titles: string[], text = ""): string[] {
  const insert = app.db.$client.prepare("INSERT INTO pages (id, workspace_id, parent_id, kind, title, content_text) VALUES (?, ?, ?, ?, ?, ?)");
  return app.db.$client.transaction(() =>
    titles.map((title) => {
      const id = randomUUID();
      insert.run(id, space, parentId, kind, title, text);
      return id;
    }),
  )();
}
const many = (title: string, n = HIDDEN) => Array.from({ length: n }, () => title);
const database = async (space: string, title: string, parentId: string | null = null): Promise<string> => {
  const res = await boris.post("/api/databases", { workspaceId: space, title, parentId });
  expect(res.statusCode, res.body).toBe(200);
  return res.json().database.id;
};
const search = async (c: Client, query: string, headers: Record<string, string> = {}): Promise<SearchResult[]> => {
  const res = await c.request("GET", `/api/search?${query}`, undefined, headers);
  expect(res.statusCode, res.body).toBe(200);
  return res.json().results;
};
const ids = (results: { id: string }[]) => results.map((r) => r.id);
const trash = async (id: string) => expect((await boris.delete(`/api/pages/${id}`)).statusCode).toBeLessThan(300);
const share = async (id: string, who: Client) => expect((await boris.put(`/api/pages/${id}/shares`, { userId: await who.id(), role: "viewer" })).statusCode).toBeLessThan(300);

describe("a search finds what the person may read, however much else matches better", () => {
  it("rows of a database, while another one with hundreds of such rows is in the trash", async () => {
    const [kept, gone] = [await database(ws, "Lessons"), await database(ws, "Old lessons")];
    const rows = add(ws, kept, "row", many("Lesson", 20), LONG);
    add(ws, gone, "row", many("Swimming"));
    // As long as it is there, its rows come first.
    const first = await search(boris, "q=swimming&limit=50");
    expect([first.length, first.every((r) => r.path[0] === "Old lessons")]).toEqual([50, true]);

    await trash(gone);
    const results = await search(boris, "q=swimming");
    expect(ids(results)).toEqual(rows);
    expect(results[0]).toMatchObject({ title: "Lesson", kind: "row", path: ["Lessons"], match: "content" });
    expect(results[0]!.snippet).toContain("\u0001swimming\u0002");
    expect(ids(await search(boris, "q=swimm&kind=row&limit=5"))).toEqual(rows.slice(0, 5));
    // Deleted for good, it leaves the same answer.
    expect((await boris.delete(`/api/pages/${gone}/permanent`)).statusCode).toBeLessThan(300);
    expect(await search(boris, "q=swimming")).toEqual(results);
  });

  it("whatever is above the rows in the trash, and pages put there one by one", async () => {
    const [mine] = add(ws, null, "page", ["Notes"], LONG);
    const [old] = add(ws, null, "page", ["Old"]);
    add(ws, await database(ws, "Lessons", old), "row", many("Swimming"));
    for (const id of add(ws, null, "page", many("Swimming"))) app.db.$client.prepare("UPDATE pages SET deleted_at = 1 WHERE id = ?").run(id);
    await trash(old!);
    expect(ids(await search(boris, "q=swimming"))).toEqual([mine]);
  });

  it("their own page, while hundreds of rows of a space they aren't in hold the word", async () => {
    const own = await alice.personalWorkspace();
    const [page] = add(own, null, "page", ["Notes"], LONG);
    const before = await search(alice, "q=swimming");
    expect(ids(before)).toEqual([page]);
    add(team, await database(team, "Lessons"), "row", many("Swimming"));
    add(team, null, "page", many("Swimming"));
    // Nothing in the answer tells of them, and nothing of what others keep to themselves is found.
    for (const query of ["q=swimming", "q=swimm&limit=1", "q=swimming&kind=page", `q=swimming&workspaceId=${own}`]) expect(await search(alice, query), query).toEqual(before);
    for (const query of [`q=swimming&workspaceId=${team}`, "q=swimming&kind=row", "kind=row", `workspaceId=${team}`]) expect(await search(alice, query), query).toEqual([]);
  });

  it("the names and the texts of files", async () => {
    const [kept, gone] = add(ws, null, "page", ["Kept", "Gone"]);
    const [below] = add(ws, gone!, "page", ["Below it"]);
    const file = app.db.$client.prepare("INSERT INTO attachments (id, page_id, filename, mime_type, size, text, text_status) VALUES (?, ?, ?, 'text/plain', 1, ?, 'done')");
    file.run("kept", kept, "hall.txt", LONG);
    for (let i = 0; i < HIDDEN; i++) file.run(`gone ${i}`, below, "swimming.txt", "");
    await trash(gone!);
    for (const query of ["q=swimming", "q=swimming&kind=file"]) {
      const results = await search(boris, query);
      expect(results).toEqual([expect.objectContaining({ id: kept, file: { id: "kept", name: "hall.txt" } })]);
      expect(results[0]!.snippet).toContain("\u0001swimming\u0002");
    }
    expect((await search(boris, "kind=file")).map((r) => r.file!.id)).toEqual(["kept"]);
  });

  it("without words, those changed last", async () => {
    const [kept, gone] = [await database(ws, "Lessons"), await database(ws, "Old lessons")];
    const rows = add(ws, kept, "row", many("Lesson", 3));
    app.db.$client.prepare("UPDATE pages SET updated_at = 1000 WHERE parent_id = ?").run(kept);
    add(ws, gone, "row", many("Lesson"));
    await trash(gone);
    expect(ids(await search(boris, "kind=row"))).toEqual(rows);
  });

  it("the databases to choose from, though thousands of others come before them", async () => {
    const own = await alice.personalWorkspace();
    const [mine] = add(own, null, "database", ["Zoo"]);
    add(team, null, "database", many("A", 2_050));
    expect(ids((await alice.get("/api/search/databases")).json().databases)).toEqual([mine]);
  });
});

describe("a search finds no more than before", () => {
  it("for a guest: the pages shared with them, also below others that aren't, and what is under these", async () => {
    const lessons = await database(team, "Lessons");
    const [one] = add(team, lessons, "row", ["Lesson"], LONG);
    const invited = (await boris.post(`/api/pages/${one}/guests`, { email: "kim@example.com", role: "viewer" })).json() as { url: string };
    const guest = new Client(app);
    const accepted = await guest.post(`/api/invitations/${invited.url.split("/").pop()}/accept`, { name: "Kim", email: "kim@example.com", password: "guest-password", locale: "en" });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const before = await search(guest, "q=swimming");
    // Where it is stays unsaid.
    expect(before).toEqual([expect.objectContaining({ id: one, path: [] })]);

    const others = add(team, lessons, "row", many("Swimming"));
    const [under] = add(team, one!, "page", ["Under it"], `${LONG} And at the hall.`);
    expect(ids(await search(guest, "q=swimming"))).toEqual([one, under]);
    // One more is shared, somewhere among them.
    await share(others[350]!, guest);
    expect(ids(await search(guest, "q=swimming"))).toEqual([others[350], one, under]);
    expect(ids(await search(guest, "q=swimming&kind=row"))).toEqual([others[350], one]);
    // In the trash with their database, none of them is found.
    await trash(lessons);
    expect(await search(guest, "q=swimming")).toEqual([]);
  });

  it("for a token limited to one space: nothing of the person's other spaces", async () => {
    const [mine] = add(ws, null, "page", ["Notes"], LONG);
    const token = (await boris.post("/api/tokens", { name: "Reader", workspaceIds: [ws], readOnly: true, expiresInDays: null })).json().token as string;
    const authorization = `Bearer ${token}`;
    const nobody = new Client(app);
    const before = await search(nobody, "q=swimming", { authorization });
    expect(ids(before)).toEqual([mine]);
    const others = add(team, await database(team, "Lessons"), "row", many("Swimming"));
    expect(await search(nobody, "q=swimming", { authorization })).toEqual(before);
    for (const query of [`q=swimming&workspaceId=${team}`, "q=swimming&kind=row", "kind=row"]) expect(await search(nobody, query, { authorization }), query).toEqual([]);
    // The person themselves finds them.
    expect(others).toContain((await search(boris, "q=swimming"))[0]!.id);
  });
});

describe("the pages and rows that the assistant looks for", () => {
  it("are those the person may read, however many others hold the words", async () => {
    const own = await alice.personalWorkspace();
    const [page, other] = add(own, null, "page", ["Swimming lessons at the hall", "Opening hours"], LONG);
    const gone = await database(ws, "Old lessons");
    add(ws, gone, "row", many("Swimming"));
    const [row] = add(ws, await database(ws, "Lessons"), "row", ["Swimming, and much else that is learned at the hall"]);
    await trash(gone);
    const of = async (who: Client, words: string[], body = false) => ids(pagesFor(app.db, await who.id(), words, { body, most: 24 }));
    expect(await of(boris, ["swimming"])).toEqual([row]);
    expect(await of(alice, ["swimming"])).toEqual([page]);
    // A word in thousands of pages of a space they aren't in still finds theirs, beside a rare one.
    add(team, null, "page", many("Swimming", 2_050));
    expect((await of(alice, ["swimming", "opening"])).sort()).toEqual([page, other].sort());
    expect(await of(alice, ["swimming"], true)).toEqual([page, other]);
  });
});

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import yauzl from "yauzl";
import * as Y from "yjs";
import { cleanOrphanFiles } from "../src/attachments.js";
import { encodeContent, setProsemirrorJSON } from "../src/collab.js";
import { attachments } from "../src/db/schema.js";
import { fileStore, isFileId } from "../src/files.js";
import { AHEAD_KEPT_MS, aheadName, clearFilesAhead, isAheadFile } from "../src/files-ahead.js";
import { parseMarkdown } from "../src/markdown-in.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { fakeS3Env, startFakeS3, type FakeS3 } from "./s3-fake.js";

// Files that a computer sends ahead of the push that adds them (PUT /api/sync/:space/attachments/:id, then
// POST /api/sync/:space/push). Kim is an editor of "Team"; the others send something else under the same id before her push
// comes. They have the id from a page of hers that names the file already, where a test says so (`name`).
let s3: FakeS3;
beforeAll(async () => {
  s3 = await startFakeS3();
});
afterAll(() => s3.close());

it("a file waits under a name that only the server can work out, another one for each space, person and id", () => {
  const [secret, space, person, id] = ["secret-0123456789", randomUUID(), randomUUID(), randomUUID()];
  const name = aheadName(secret, space, person, id);
  expect(name).toBe(aheadName(secret, space, person, id));
  const others = [
    aheadName("another-secret-01", space, person, id),
    aheadName(secret, randomUUID(), person, id),
    aheadName(secret, space, randomUUID(), id),
    aheadName(secret, space, person, randomUUID()),
    aheadName(secret, person, space, id),
  ];
  expect(new Set([name, ...others]).size).toBe(6);
  expect([isAheadFile(name), isFileId(name), isAheadFile(id)]).toEqual([true, true, false]);
});

const OCTETS = { "content-type": "application/octet-stream" };
const PNG = "image/png";

describe.each(["folder", "bucket"] as const)("a file sent ahead of its push, kept in a %s", (kind) => {
  let app: FastifyInstance;
  let admin: Client;
  let kim: Client;
  let team: string;
  let page: string;
  let clock = 0;

  beforeEach(async () => {
    clock = Date.now();
    app = await makeApp(undefined, kind === "bucket" ? fakeS3Env(s3) : {});
    admin = await setupAdmin(app);
    team = (await admin.post("/api/workspaces", { name: "Team" })).json().workspace.id;
    kim = await person("Kim", "editor");
    page = await kim.createPage(team, "Plans");
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
    s3.objects.clear();
  });

  /** Somebody with an account, with this role in Team or with none. */
  async function person(name: string, role?: "editor" | "viewer"): Promise<Client> {
    const c = await inviteUser(app, admin, { name, email: `${name.toLowerCase()}@example.com`, password: `${name}-password`, locale: "en" });
    if (role) expect((await admin.put(`/api/workspaces/${team}/members`, { userId: await c.id(), role })).statusCode).toBe(200);
    return c;
  }
  const put = (c: Client, space: string, id: string, bytes: string) => c.request("PUT", `/api/sync/${space}/attachments/${id}`, Buffer.from(bytes), OCTETS);
  async function send(c: Client, space: string, id: string, bytes: string) {
    const res = await put(c, space, id, bytes);
    expect(res.statusCode, res.body).toBe(200);
  }
  const added = (id: string, pageId: string, filename = "plan.png") => ({
    entity: "attachment",
    id,
    data: { id, pageId, filename, mimeType: PNG, size: 4, createdBy: null, createdAt: ++clock, syncClock: 0 },
  });
  function newPage(id: string, title: string, more: object = {}) {
    const at = ++clock;
    const look = { icon: null, fullWidth: false, cover: null, coverPosition: 50, position: 0, template: false, defaultTemplateId: null };
    const rest = { createdBy: null, createdAt: at, deletedAt: null, deletedBy: null, props: null, content: null };
    return { entity: "page", id, data: { id, workspaceId: team, parentId: null, kind: "page", title, ...look, ...rest, fieldClock: { parentId: at, title: at }, ...more } };
  }
  /** A page's text, as a computer sends it, that shows these files. */
  function showing(...ids: string[]): string {
    const doc = new Y.Doc();
    setProsemirrorJSON(doc, parseMarkdown(["Plans", ...ids.map((id) => `![plan](/api/attachments/${id})`)].join("\n\n")));
    return Buffer.from(encodeContent(doc).state).toString("base64");
  }
  const pushing = (c: Client, space: string, ...changes: object[]) => c.post(`/api/sync/${space}/push`, { peer: "computer-0001", changes });
  /** How many of these changes the server took. */
  async function push(c: Client, space: string, ...changes: object[]): Promise<number> {
    const res = await pushing(c, space, ...changes);
    expect(res.statusCode, res.body).toBe(200);
    return res.json().applied;
  }
  /** Kim's computer sends a page that names these files, some time before the files. */
  const name = async (...ids: string[]) => expect(await push(kim, team, newPage(randomUUID(), "Plans", { content: showing(...ids) }))).toBe(1);
  const read = (id: string) => admin.get(`/api/attachments/${id}`);
  const row = (id: string) => app.db.select().from(attachments).where(eq(attachments.id, id)).get();
  /** The names of all stored files. */
  async function files(): Promise<string[]> {
    const names: string[] = [];
    for await (const f of fileStore(app.config.dataDir).list()) names.push(f.id);
    return names.sort();
  }
  /** How many ids are noted as somebody's. */
  const notes = () => app.db.$client.prepare("SELECT count(*) FROM sync_state WHERE key LIKE 'file:%'").pluck().get();

  type Role = "editor" | "viewer" | undefined;
  const others: [string, Role, "Team" | "their own"][] = [
    ["a viewer of the space, to a space of their own", "viewer", "their own"],
    ["somebody without a role there, to a space of their own", undefined, "their own"],
    ["another editor of the space, to a space of their own", "editor", "their own"],
    ["another editor, to the same space", "editor", "Team"],
  ];
  /** Robin, with a page of his own in the space he sends to, which he shows to Kim and to the administrator. */
  async function other(role: Role, to: "Team" | "their own") {
    const robin = await person("Robin", role);
    const space = to === "Team" ? team : await robin.personalWorkspace();
    const own = await robin.createPage(space, "Robin's page");
    if (to !== "Team")
      for (const c of [kim, admin]) expect((await robin.put(`/api/pages/${own}/shares`, { userId: await c.id(), role: "viewer" })).statusCode).toBe(200);
    return { robin, space, own };
  }

  describe("is the one of the person who brought its id here, whatever others send and push under it", () => {
    const everybodyReads = async (id: string, bytes: string) => {
      for (const c of [kim, admin]) expect((await c.get(`/api/attachments/${id}`)).body).toBe(bytes);
    };

    it.each(others)("%s, once a page names it", async (_, role, to) => {
      const { robin, space, own } = await other(role, to);
      const [first, second] = [randomUUID(), randomUUID()];
      await name(first, second);
      await send(kim, team, first, "Kim's");
      await send(robin, space, first, "Robin's");
      // And the other way round.
      await send(robin, space, second, "Robin's");
      await send(kim, team, second, "Kim's");
      expect(await push(robin, space, added(first, own), added(second, own))).toBe(0);
      expect(await push(kim, team, added(first, page), added(second, page))).toBe(2);
      for (const id of [first, second]) await everybodyReads(id, "Kim's");
      // Once it is there, nothing sent under its id changes it.
      await send(robin, space, first, "Robin's again");
      await send(kim, team, first, "Kim's again");
      expect(await push(robin, space, added(first, own), added(second, own))).toBe(0);
      await everybodyReads(first, "Kim's");
    });

    it.each(others)("%s, also when no page names it yet", async (_, role, to) => {
      const { robin, space, own } = await other(role, to);
      const file = randomUUID();
      await send(kim, team, file, "Kim's");
      await send(robin, space, file, "Robin's");
      // A page of theirs that names it doesn't change that.
      const page2 = newPage(randomUUID(), "Mine too", { workspaceId: space, content: showing(file) });
      expect(await push(robin, space, page2, added(file, own))).toBe(1);
      expect(await push(kim, team, added(file, page))).toBe(1);
      await everybodyReads(file, "Kim's");
    });

    const places: [string, (id: string) => object][] = [
      ["text", (id) => ({ content: showing(id) })],
      ["cover", (id) => ({ cover: `/api/attachments/${id}` })],
      ["cells", (id) => ({ props: { files: [{ id, name: "plan.png" }] } })],
    ];
    it.each(places)("somebody who can only read the page that names it in its %s, before it is sent", async (_, naming) => {
      const { robin, space, own } = await other("viewer", "their own");
      const file = randomUUID();
      // The file isn't there yet, so its attachment is left out.
      expect(await push(kim, team, newPage("trip", "Trip", naming(file)), added(file, "trip"))).toBe(1);
      await send(robin, space, file, "Robin's");
      expect(await push(robin, space, added(file, own))).toBe(0);
      await send(kim, team, file, "Kim's");
      expect(await push(kim, team, added(file, "trip"))).toBe(1);
      await everybodyReads(file, "Kim's");
      expect(notes()).toBe(0);
    });
  });

  it("goes to another space too, when the same person sends it there", async () => {
    const own = await kim.personalWorkspace();
    const mine = await kim.createPage(own, "Mine");
    const [here, there] = [randomUUID(), randomUUID()];
    await name(here, there);
    for (const id of [here, there]) {
      await send(kim, team, id, "for Team");
      await send(kim, own, id, "for herself");
    }
    expect(await push(kim, team, added(here, page))).toBe(1);
    expect((await read(here)).body).toBe("for Team");
    // The page may have moved there on her computer meanwhile.
    expect(await push(kim, own, added(there, mine))).toBe(1);
    expect((await kim.get(`/api/attachments/${there}`)).body).toBe("for herself");
  });

  it("comes from another account of the space, when it is the very same file or the first one sent none", async () => {
    // A computer whose sync broke off, linked to the space anew with another account: it sends everything again.
    const alex = await person("Alex", "editor");
    const [sent, named, changed] = [randomUUID(), randomUUID(), randomUUID()];
    await name(sent, named, changed);
    await send(kim, team, sent, "a plan");
    await send(kim, team, changed, "a plan");
    for (const id of [sent, named]) await send(alex, team, id, "a plan");
    await send(alex, team, changed, "a plot");
    expect(await push(alex, team, added(sent, page), added(named, page), added(changed, page))).toBe(2);
    expect([(await read(sent)).body, (await read(named)).body, (await read(changed)).statusCode]).toEqual(["a plan", "a plan", 404]);
  });

  it("can be added again after it was deleted, whatever others sent under its id meanwhile", async () => {
    const { robin, space } = await other("viewer", "their own");
    const file = randomUUID();
    await send(kim, team, file, "Kim's");
    expect(await push(kim, team, added(file, page))).toBe(1);
    await send(robin, space, file, "Robin's");
    expect(await push(kim, team, { entity: "attachment", id: file, deleted: true })).toBe(1);
    await send(kim, team, file, "Kim's again");
    expect(await push(kim, team, added(file, page))).toBe(1);
    expect((await read(file)).body).toBe("Kim's again");
  });

  it("notes a limited number of ids for one push", async () => {
    const many = Array.from({ length: 1200 }, () => randomUUID());
    expect(await push(kim, team, newPage("many", "Many", { props: { files: many.map((id) => ({ id, name: "a" })) } }))).toBe(1);
    expect(notes()).toBe(1000);
  });

  it("is left out of a push by somebody who didn't send it, and arrives once its file is there", async () => {
    const [robin, alex] = [await person("Robin", "viewer"), await person("Alex", "editor")];
    const file = randomUUID();
    await name(file);
    await send(robin, await robin.personalWorkspace(), file, "Robin's");
    await send(alex, team, file, "Alex's");
    await send(kim, await kim.personalWorkspace(), file, "Kim's, elsewhere");
    // The page beside it is taken.
    expect(await push(kim, team, newPage("beside", "Beside"), added(file, page))).toBe(1);
    expect(row(file)).toBeUndefined();
    expect((await read(file)).statusCode).toBe(404);
    await send(kim, team, file, "Kim's");
    expect(await push(kim, team, added(file, page))).toBe(1);
    expect((await read(file)).body).toBe("Kim's");
  });

  it("is left out when somebody who knew its id beforehand added an attachment with it elsewhere, before anything here named it", async () => {
    const robin = await person("Robin", "viewer");
    const own = await robin.personalWorkspace();
    const file = randomUUID();
    await send(robin, own, file, "Robin's");
    expect(await push(robin, own, added(file, await robin.createPage(own, "Mine")))).toBe(1);
    await send(kim, team, file, "Kim's");
    expect(await push(kim, team, added(file, page))).toBe(0);
    expect((await robin.get(`/api/attachments/${file}`)).body).toBe("Robin's");
    // Those who can't open his page don't get his file for it.
    for (const c of [kim, admin]) expect((await c.get(`/api/attachments/${file}`)).statusCode).toBe(404);
  });

  it("is the file sent last, when the same person sends it again", async () => {
    const file = randomUUID();
    await send(kim, team, file, "half of i");
    await send(kim, team, file, "all of it");
    expect(await push(kim, team, added(file, page))).toBe(1);
    expect((await read(file)).body).toBe("all of it");
    // Nothing is left of what was sent.
    expect(await files()).toEqual([file]);
  });

  it("stays until its page is there, without being sent again", async () => {
    const file = randomUUID();
    await send(kim, team, file, "Kim's");
    expect(await push(kim, team, added(file, "later"))).toBe(0);
    // No file without an attachment stands under an attachment's id meanwhile.
    expect(await files()).not.toContain(file);
    expect(await push(kim, team, newPage("later", "Later"), added(file, "later"))).toBe(2);
    expect((await read(file)).body).toBe("Kim's");
    expect(await files()).toEqual([file]);
  });

  it("belongs to the attachment that is added, when two pushes add the same one at the same moment", async () => {
    const alex = await person("Alex", "editor");
    const own = await kim.personalWorkspace();
    const mine = await kim.createPage(own, "Mine");
    // Another person in the same space, then the same person in another space.
    for (const [c, space, to] of [[alex, team, page], [kim, own, mine]] as const)
      for (let i = 0; i < 25; i++) {
        const file = randomUUID();
        await Promise.all([send(kim, team, file, "one"), send(c, space, file, "two")]);
        const taken = await Promise.all([push(kim, team, added(file, page, "one.png")), push(c, space, added(file, to, "two.png"))]);
        expect(taken.sort()).toEqual([0, 1]);
        expect(`${(await kim.get(`/api/attachments/${file}`)).body}.png`).toBe(row(file)!.filename);
      }
  });

  it("is still there when pages are deleted for good before the push comes", async () => {
    const file = randomUUID();
    const old = await admin.createPage(team, "Old");
    await send(kim, team, file, "Kim's");
    await admin.delete(`/api/pages/${old}`);
    expect((await admin.delete(`/api/pages/${old}/permanent`)).statusCode).toBe(200);
    // From a bucket, removal runs in the background: wait for it.
    await cleanOrphanFiles(app.db, app.config.dataDir);
    expect(await push(kim, team, added(file, page))).toBe(1);
    expect((await read(file)).body).toBe("Kim's");
  });

  it("is there after its push, also when the file of an attachment deleted just before is still being removed", async () => {
    const file = randomUUID();
    await send(kim, team, file, "first");
    expect(await push(kim, team, added(file, page))).toBe(1);
    const store = fileStore(app.config.dataDir);
    const remove = store.remove.bind(store);
    let go!: () => void;
    const slow = new Promise<void>((resolve) => (go = resolve));
    const removing = vi.spyOn(store, "remove").mockImplementation(async (id) => {
      if (id === file) await slow;
      await remove(id);
    });
    const deleted = push(kim, team, { entity: "attachment", id: file, deleted: true });
    await vi.waitFor(() => expect(removing).toHaveBeenCalledWith(file));
    await send(kim, team, file, "second");
    const again = push(kim, team, added(file, page));
    await new Promise((resolve) => setTimeout(resolve, 100));
    go();
    expect([await deleted, await again]).toEqual([1, 1]);
    expect((await read(file)).body).toBe("second");
  });

  it("is there after its push, also when files without an attachment are being removed meanwhile", async () => {
    // Three files that no attachment names. While the first two are removed, the third one gets its attachment.
    const store = fileStore(app.config.dataDir);
    const [first, second, file] = [randomUUID(), randomUUID(), randomUUID()];
    for (const name of [first, second, file]) await store.putBuffer(name, Buffer.from("left over"));
    vi.spyOn(store, "list").mockImplementationOnce(async function* () {
      for (const id of [first, second, file]) yield { id, modified: new Date() };
    });
    const remove = store.remove.bind(store);
    let pushed: Promise<number> | undefined;
    vi.spyOn(store, "remove").mockImplementation(async (id) => {
      const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      if (id === first) {
        await send(kim, team, file, "Kim's");
        // It waits for this removal, and is done before the next one.
        pushed = push(kim, team, added(file, page));
        await pause(200);
      }
      if (id === second) await Promise.race([pushed, pause(5000)]);
      await remove(id);
    });
    await cleanOrphanFiles(app.db, app.config.dataDir);
    expect(await pushed).toBe(1);
    expect((await read(file)).body).toBe("Kim's");
    expect(await files()).toEqual([file]);
  });

  describe("without a push", () => {
    const later = (ms: number) => clearFilesAhead(app.db, app.config.dataDir, Date.now() + ms);

    it("is removed after 7 days, and not before", async () => {
      expect(AHEAD_KEPT_MS).toBe(7 * 86_400_000);
      const [there, waiting, forgotten] = [randomUUID(), randomUUID(), randomUUID()];
      await send(kim, team, there, "is there");
      expect(await push(kim, team, added(there, page))).toBe(1);
      await send(kim, team, waiting, "Kim's");
      await send(kim, team, forgotten, "Kim's");
      expect(await later(0)).toBe(0);
      expect(await later(AHEAD_KEPT_MS - 60_000)).toBe(0);
      // A push on the last day still finds its file.
      expect(await push(kim, team, added(waiting, page))).toBe(1);
      expect(await later(AHEAD_KEPT_MS + 60_000)).toBe(1);
      expect(await files()).toEqual([there, waiting].sort());
      expect([(await read(there)).body, (await read(waiting)).body]).toEqual(["is there", "Kim's"]);
      // Pushed too late, the attachment is left out until its file is sent again.
      expect(await push(kim, team, added(forgotten, page))).toBe(0);
      await send(kim, team, forgotten, "again");
      expect(await push(kim, team, added(forgotten, page))).toBe(1);
      expect((await read(forgotten)).body).toBe("again");
    });

    it("keeps its id for its person as long, counted from when it was sent last", async () => {
      const { robin, space, own } = await other("viewer", "their own");
      const [named, sent] = [randomUUID(), randomUUID()];
      await name(named, sent);
      app.db.$client.prepare("UPDATE sync_state SET value = json_set(value, '$.at', ?) WHERE key LIKE 'file:%'").run(Date.now() - 86_400_000);
      await send(kim, team, sent, "Kim's");
      for (const id of [named, sent]) await send(robin, space, id, "Robin's");
      await later(AHEAD_KEPT_MS - 2 * 86_400_000);
      expect(notes()).toBe(2);
      // Six days later. What Robin sent is still there.
      await later(AHEAD_KEPT_MS - 60_000);
      expect(await push(robin, space, added(named, own), added(sent, own))).toBe(1);
      expect(row(sent)).toBeUndefined();
      expect(await push(kim, team, added(sent, page))).toBe(1);
      expect(notes()).toBe(0);
    });

    it("waits its whole time again when it is sent again, also while old ones are being removed", async () => {
      const file = randomUUID();
      const store = fileStore(app.config.dataDir);
      await send(kim, team, file, "old");
      const list = store.list.bind(store);
      vi.spyOn(store, "list").mockImplementationOnce(async function* () {
        yield* list();
        // Listed as old, then sent anew before its turn to be removed comes.
        await send(kim, team, file, "new");
      });
      expect(await later(AHEAD_KEPT_MS + 60_000)).toBe(0);
      expect(await push(kim, team, added(file, page))).toBe(1);
      expect((await read(file)).body).toBe("new");
    });
  });

  it.runIf(kind === "folder")("arrives also on a disk without hard links", async () => {
    vi.spyOn(fs.promises, "link").mockRejectedValue(Object.assign(new Error("operation not permitted"), { code: "EPERM" }));
    const [file, missing] = [randomUUID(), randomUUID()];
    await send(kim, team, file, "Kim's");
    expect(await push(kim, team, added(file, page), added(missing, page))).toBe(1);
    expect((await read(file)).body).toBe("Kim's");
    expect(await files()).toEqual([file]);
  });

  describe("sent with a token", () => {
    const token = async (c: Client, spaces: string[], readOnly = false) => {
      const res = await c.post("/api/tokens", { name: "Computer", workspaceIds: spaces, readOnly, expiresInDays: null });
      expect(res.statusCode, res.body).toBe(200);
      const authorization = `Bearer ${res.json().token}`;
      return (space: string, id: string, bytes: string) =>
        app.inject({ method: "PUT", url: `/api/sync/${space}/attachments/${id}`, payload: Buffer.from(bytes), headers: { ...OCTETS, authorization } });
    };

    it("belongs to its person and the space, so that a renewed token or a second computer goes on with it", async () => {
      const [one, two] = [await token(kim, [team]), await token(kim, [team])];
      const [first, second] = [randomUUID(), randomUUID()];
      expect((await one(team, first, "Kim's")).statusCode).toBe(200);
      expect((await two(team, second, "Kim's, from there")).statusCode).toBe(200);
      expect(await push(kim, team, added(first, page), added(second, page))).toBe(2);
      expect([(await read(first)).body, (await read(second)).body]).toEqual(["Kim's", "Kim's, from there"]);
    });

    it("limited to other spaces, or one that only reads, changes nothing of it", async () => {
      const own = await kim.personalWorkspace();
      const [elsewhere, reading] = [await token(kim, [own]), await token(kim, [team], true)];
      const file = randomUUID();
      await send(kim, team, file, "Kim's");
      expect((await elsewhere(team, file, "other")).statusCode).toBe(404);
      expect((await reading(team, file, "other")).statusCode).toBe(403);
      expect((await elsewhere(own, file, "other")).statusCode).toBe(200);
      expect(await push(kim, team, added(file, page))).toBe(1);
      expect((await read(file)).body).toBe("Kim's");
    });
  });

  it("gets the same answer whether an attachment with its id exists in a space the person can't open, or nowhere", async () => {
    const jo = await person("Jo");
    const own = await jo.personalWorkspace();
    const there = randomUUID();
    await send(kim, team, there, "Kim's");
    expect(await push(kim, team, added(there, page))).toBe(1);
    const answer = (res: LightMyRequestResponse) => {
      const { date: _, ...headers } = res.headers;
      return { status: res.statusCode, headers, body: res.rawPayload.toString("hex") };
    };
    const before = await files();
    const elsewhere = answer(await put(jo, own, there, "Jo's"));
    const after = await files();
    expect(notes()).toBe(1);
    const nowhere = answer(await put(jo, own, randomUUID(), "Jo's"));
    expect(notes()).toBe(2);
    expect(elsewhere).toEqual(nowhere);
    expect(elsewhere.status).toBe(200);
    // Nor does the time it takes tell: the server does the same for both.
    expect(after.length - before.length).toBe(1);
    expect((await files()).length - after.length).toBe(1);
    expect((await read(there)).body).toBe("Kim's");
  });

  it("isn't stored for an attachment that the space has already", async () => {
    const file = randomUUID();
    await send(kim, team, file, "Kim's");
    expect(await push(kim, team, added(file, page))).toBe(1);
    const before = await files();
    await send(kim, team, file, "again");
    expect(await files()).toEqual(before);
    expect(notes()).toBe(0);
    expect((await read(file)).body).toBe("Kim's");
  });

  // A backup of a server with a bucket holds no attached files at all, so only the folder can show that one is left out.
  it.runIf(kind === "folder")("isn't in a backup or an export, neither of which loses it", async () => {
    const [waiting, there] = [randomUUID(), randomUUID()];
    await send(kim, team, there, "is there");
    expect(await push(kim, team, added(there, page, "there.png"))).toBe(1);
    await send(kim, team, waiting, "on its way");
    const backup = await admin.get("/api/admin/backup");
    expect(backup.statusCode).toBe(200);
    const stored = (await zipNames(backup.rawPayload)).filter((n) => n.startsWith("uploads/"));
    expect(stored).toEqual([`uploads/${there}`]);
    const zip = await kim.get(`/api/pages/${page}/export`);
    expect(zip.statusCode).toBe(200);
    expect((await zipNames(zip.rawPayload)).filter((n) => n.endsWith(".png"))).toHaveLength(1);
    expect(await push(kim, team, added(waiting, page))).toBe(1);
    expect((await read(waiting)).body).toBe("on its way");
  });

  it("arrives as the desktop app sends it: three files of a new page, one of them twice, then the push", async () => {
    // The calls of the app, as release 6.1.0 makes them: with its token, every file in turn, then all changes at once.
    const res = await kim.post("/api/tokens", { name: "Computer", workspaceIds: [team], readOnly: false, expiresInDays: null });
    const authorization = `Bearer ${res.json().token}`;
    const call = (method: "PUT" | "POST", url: string, payload: Buffer | string, type: string) =>
      app.inject({ method, url: `/api/sync/${team}/${url}`, payload, headers: { authorization, "content-type": type } });
    const photos = ["one", "two", "three"].map((name) => ({ id: randomUUID(), name, bytes: `photo ${name}` }));
    const upload = async (f: (typeof photos)[number], bytes = f.bytes) => {
      const put = await call("PUT", `attachments/${f.id}`, Buffer.from(bytes), "application/octet-stream");
      expect([put.statusCode, put.json()]).toEqual([200, { ok: true }]);
    };
    const changes = [newPage("trip", "Trip"), ...photos.map((f) => added(f.id, "trip", `${f.name}.png`))];
    const body = JSON.stringify({ peer: "6d0c7e34-0000-4000-8000-000000000001", changes, relationIdentityFilters: true });
    // The round broke off after the second file, so the next one starts again with the first.
    await upload(photos[0]!);
    await upload(photos[1]!, "photo tw");
    for (const f of photos) await upload(f);
    const pushed = await call("POST", "push", body, "application/json");
    expect(pushed.statusCode, pushed.body).toBe(200);
    expect(pushed.json()).toEqual({ applied: 4, seq: expect.any(Number) });
    for (const f of photos) expect((await read(f.id)).body).toBe(f.bytes);
    // The answer got lost: the app sends all of it once more, and nothing changes.
    for (const f of photos) await upload(f);
    expect((await call("POST", "push", body, "application/json")).json().applied).toBe(0);
    for (const f of photos) expect((await read(f.id)).body).toBe(f.bytes);
    expect(await files()).toEqual(photos.map((f) => f.id).sort());
  });
});

const zipNames = (data: Buffer) =>
  new Promise<string[]>((resolve, reject) => {
    yauzl.fromBuffer(data, { lazyEntries: false }, (err, zip) => {
      if (err || !zip) return reject(err);
      const names: string[] = [];
      zip.on("entry", (e: { fileName: string }) => names.push(e.fileName));
      zip.on("end", () => resolve(names));
      zip.on("error", reject);
    });
  });

import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { appendContent, CONTENT_FIELD, readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { attachments, blockMoves, databaseProperties, databaseViews, pages, syncChanges, workspaceMembers, workspaces } from "../src/db/schema.js";
import { fileStore, holdFileRemovals } from "../src/files.js";
import { applyChanges, BATCH_TEXTS, changesSince, type SyncChange } from "../src/sync.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// "server" is a Whispmind server; "local" the desktop app's own Whispmind, with the same space.
let server: FastifyInstance;
let local: FastifyInstance;
let onServer: Client;
let onLocal: Client;
let ws: string;
let pulled = 0;
let pushed = 0;
const PEER = "local-peer-0001";

async function sync(): Promise<{ pulled: number; pushed: number }> {
  let fromServer = 0;
  for (;;) {
    const res = await onServer.get(`/api/sync/${ws}/changes?since=${pulled}&peer=${PEER}`);
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json() as { seq: number; more: boolean; changes: SyncChange[] };
    fromServer += await applyChanges(local.db, local.collab, ws, "server", body.changes);
    pulled = body.seq;
    if (!body.more) break;
  }
  const mine = changesSince(local.db, ws, pushed, "server", 10_000);
  const res = await onServer.post(`/api/sync/${ws}/push`, { peer: PEER, changes: mine.changes });
  expect(res.statusCode, res.body).toBe(200);
  pushed = mine.seq;
  return { pulled: fromServer, pushed: res.json().applied };
}

const doc = (text: string) => [{ type: "paragraph", content: [{ type: "text", text }] }];
const textOf = (app: FastifyInstance, id: string) => JSON.stringify(readContent(app.collab, app.db, id));

beforeEach(async () => {
  pulled = pushed = 0;
  server = await makeApp();
  onServer = await setupAdmin(server);
  local = await makeApp();
  onLocal = await setupAdmin(local);
  // The space exists on both sides, with the same id (the desktop app creates it when linking).
  const shared = await onServer.post("/api/workspaces", { name: "Famille" });
  ws = shared.json().workspace.id;
  const me = await onLocal.id();
  local.db.insert(workspaces).values({ id: ws, name: "Famille", kind: "shared", createdBy: me }).run();
  local.db.insert(workspaceMembers).values({ workspaceId: ws, userId: me, role: "owner" }).run();
});

describe("sync between a server and the desktop app", () => {
  it("brings pages, content, databases, columns, views and rows from the server", async () => {
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Courses", parentId: null })).json().page.id;
    await onServer.put(`/api/pages/${page}/content`, { markdown: "Lait, œufs" });
    const d = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Factures" })).json().database;
    const amount = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "Montant", type: "number" })).json().property;
    await onServer.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "EDF", [amount.id]: 120 } });

    await sync();

    expect((await onLocal.get(`/api/pages/${page}`)).json().page.title).toBe("Courses");
    expect(textOf(local, page)).toContain("Lait, œufs");
    const there = (await onLocal.get(`/api/databases/${d.id}`)).json().database;
    expect(there.properties.map((p: { name: string }) => p.name)).toContain("Montant");
    expect(there.views).toHaveLength(1);
    expect(there.rows).toEqual([expect.objectContaining({ title: "EDF", values: expect.objectContaining({ [amount.id]: 120 }) })]);
  });

  it("brings long pages in several answers, each with a few of them, and all of them whole", async () => {
    // Texts that a small server couldn't hold in memory all at once.
    const third = Math.ceil(BATCH_TEXTS / 3);
    const long = (letter: string, length: number) => {
      const doc = new Y.Doc();
      const text = new Y.XmlText();
      const block = new Y.XmlElement("paragraph");
      doc.getXmlFragment(CONTENT_FIELD).insert(0, [block]);
      block.insert(0, [text]);
      text.insert(0, letter.repeat(length));
      return Buffer.from(Y.encodeStateAsUpdate(doc));
    };
    const sizes = [third, third, third, 10, 2 * BATCH_TEXTS, third, 10];
    const made: string[] = [];
    for (const [i, size] of sizes.entries()) {
      const id = await onServer.createPage(ws, `Page ${i}`);
      made.push(id);
      server.db.update(pages).set({ contentState: long(String(i), size) }).where(eq(pages.id, id)).run();
    }
    const batches: string[][] = [];
    for (let since = 0, more = true; more; ) {
      const part = changesSince(server.db, ws, since, null);
      expect(part.seq).toBeGreaterThan(since);
      ({ seq: since, more } = part);
      const ids = part.changes.flatMap((c) => (made.includes(c.id) ? [c.id] : []));
      if (ids.length) batches.push(ids);
    }
    // One that is longer than an answer should be comes alone, and is not left out.
    expect([...new Set(batches.flat())]).toEqual(made);
    expect(batches.length).toBeGreaterThanOrEqual(4);
    const sizeOf = (ids: string[]) => ids.reduce((n, id) => n + sizes[made.indexOf(id)]!, 0);
    for (const ids of batches) expect(ids.length === 1 || sizeOf(ids) <= BATCH_TEXTS, String(ids.map((id) => made.indexOf(id)))).toBe(true);
    // What the computer sent itself isn't counted, as it isn't sent back.
    expect(changesSince(server.db, ws, 0, null).more).toBe(true);
    server.db.update(syncChanges).set({ origin: PEER }).run();
    expect(changesSince(server.db, ws, 0, PEER)).toMatchObject({ more: false, changes: [] });
    server.db.update(syncChanges).set({ origin: null }).run();

    await sync();
    for (const [i, id] of made.entries()) expect(JSON.stringify(readContent(local.collab, local.db, id)).split(String(i)).length, `page ${i}`).toBeGreaterThan(sizes[i]!);
  });

  it("merges changes made on both sides while apart", async () => {
    const d = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tâches" })).json().database;
    const a = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "A", type: "text" })).json().property;
    const b = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "B", type: "text" })).json().property;
    const row = (await onServer.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "Ligne" } })).json().row;
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Notes", parentId: null })).json().page.id;
    await sync();

    // Apart: each side changes something different, and both write in the same page.
    await onLocal.patch(`/api/pages/${page}`, { title: "Notes de la maison" });
    await onLocal.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [b.id]: "écrit sur l'ordinateur" } });
    await appendContent(local.collab, local.db, page, doc("Paragraphe de l'ordinateur"), null);
    await onServer.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [a.id]: "écrit sur le serveur" } });
    await appendContent(server.collab, server.db, page, doc("Paragraphe du serveur"), null);

    await sync();
    await sync();

    for (const [client, app] of [
      [onServer, server],
      [onLocal, local],
    ] as const) {
      expect((await client.get(`/api/pages/${page}`)).json().page.title).toBe("Notes de la maison");
      const values = (await client.get(`/api/databases/${d.id}`)).json().database.rows[0].values;
      expect(values[a.id]).toBe("écrit sur le serveur");
      expect(values[b.id]).toBe("écrit sur l'ordinateur");
      expect(textOf(app, page)).toContain("Paragraphe de l'ordinateur");
      expect(textOf(app, page)).toContain("Paragraphe du serveur");
    }
  });

  it("keeps the latest change of a cell edited on both sides", async () => {
    const d = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Budget" })).json().database;
    const row = (await onServer.post(`/api/databases/${d.id}/rows`, { values: { [d.properties[0].id]: "Avant" } })).json().row;
    await sync();
    await onServer.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [d.properties[0].id]: "Serveur" } });
    await new Promise((r) => setTimeout(r, 5));
    await onLocal.patch(`/api/databases/${d.id}/rows/${row.id}`, { values: { [d.properties[0].id]: "Ordinateur, plus tard" } });
    await sync();
    await sync();
    for (const client of [onServer, onLocal]) {
      expect((await client.get(`/api/databases/${d.id}`)).json().database.rows[0].title).toBe("Ordinateur, plus tard");
    }
  });

  it("sends pages made on the computer, and deletions both ways", async () => {
    const mine = (await onLocal.post("/api/pages", { workspaceId: ws, title: "Écrit hors ligne", parentId: null })).json().page.id;
    const theirs = (await onServer.post("/api/pages", { workspaceId: ws, title: "À jeter", parentId: null })).json().page.id;
    await sync();
    expect((await onServer.get(`/api/pages/${mine}`)).json().page.title).toBe("Écrit hors ligne");

    // To the trash, then deleted for good on the server.
    await onServer.delete(`/api/pages/${theirs}`);
    await sync();
    expect((await onLocal.get(`/api/pages/${theirs}`)).statusCode).toBe(404);
    expect((await onServer.delete(`/api/pages/${theirs}/permanent`)).statusCode).toBe(200);
    await sync();
    expect(
      local.db
        .select()
        .from(syncChanges)
        .where(eq(syncChanges.entityId, theirs))
        .all()
        .some((c) => c.deleted),
    ).toBe(true);
  });

  it("doesn't send changes back where they came from", async () => {
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Une page", parentId: null })).json().page.id;
    await onServer.put(`/api/pages/${page}/content`, { markdown: "Texte" });
    await onLocal.post("/api/pages", { workspaceId: ws, title: "Une autre", parentId: null });
    await sync();
    await sync();
    expect(await sync()).toEqual({ pulled: 0, pushed: 0 });
  });

  it("only takes a pusher's own comments on a server", async () => {
    const alice = await inviteUser(server, onServer, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const aliceId = await alice.id();
    await onServer.put(`/api/workspaces/${ws}/members`, { userId: aliceId, role: "editor" });
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Notes", parentId: null })).json().page.id;
    const thread = (await alice.post(`/api/pages/${page}/comments`, { body: "De Alice" })).json().thread;
    const now = Date.now() + 1000;
    const forged: SyncChange[] = [
      {
        entity: "comment",
        id: thread.comments[0].id,
        data: { id: thread.comments[0].id, threadId: thread.id, authorId: aliceId, body: "Changé", editedAt: now, createdAt: now, syncClock: now },
      },
      {
        entity: "comment",
        id: "c-forged-1",
        data: { id: "c-forged-1", threadId: thread.id, authorId: aliceId, body: "Pas Alice", editedAt: null, createdAt: now, syncClock: now },
      },
    ];
    const res = await onServer.post(`/api/sync/${ws}/push`, { peer: PEER, changes: forged });
    expect(res.json().applied).toBe(0);
    const del = await onServer.post(`/api/sync/${ws}/push`, { peer: PEER, changes: [{ entity: "comment", id: thread.comments[0].id, deleted: true }] });
    expect(del.json().applied).toBe(0);
    const after = (await onServer.get(`/api/pages/${page}/comments`)).json().threads[0].comments;
    expect(after.map((c: { body: string }) => c.body)).toEqual(["De Alice"]);
  });

  it("keeps the file of an attachment deleted by a push until the backup being written is done", async () => {
    const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Factures", parentId: null })).json().page.id;
    const boundary = "----whispmind";
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="invoice.png"\r\nContent-Type: image/png\r\n\r\n`),
      fs.readFileSync(path.join(import.meta.dirname, "fixtures", "invoice.png")),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const up = await onServer.request("POST", `/api/pages/${page}/attachments`, body, { "content-type": `multipart/form-data; boundary=${boundary}` });
    expect(up.statusCode, up.body).toBe(200);
    const id = up.json().attachment.id as string;
    const stored = async () => (await fileStore(server.config.dataDir).size(id)) !== null;
    const release = holdFileRemovals();
    try {
      const res = await onServer.post(`/api/sync/${ws}/push`, { peer: PEER, changes: [{ entity: "attachment", id, deleted: true }] });
      expect(res.json().applied).toBe(1);
      expect(server.db.select().from(attachments).where(eq(attachments.id, id)).get()).toBeUndefined();
      expect(await stored()).toBe(true);
    } finally {
      release();
    }
    await vi.waitFor(async () => expect(await stored()).toBe(false));
  });

  it("never takes from a push a button step that notifies people, and keeps the ones the server has", async () => {
    const d = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Demandes" })).json().database;
    const note = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "Note", type: "text" })).json().property.id as string;
    const stamp = { type: "update_row", values: { [note]: "vu" } };
    const tellMe = { type: "notify", to: [{ kind: "runner" }], title: "Vu" };
    const tellAgain = { type: "notify", to: [{ kind: "runner" }], title: "Encore" };
    const made = await onServer.post(`/api/databases/${d.id}/properties`, { name: "Signaler", type: "button", config: { button: { label: "Signaler", steps: [stamp, tellMe] } } });
    expect(made.statusCode, made.body).toBe(200);
    const button = made.json().property.id as string;
    await sync();

    // On the computer: the column renamed and given another notify step, and a new button column that notifies.
    type Column = { id: string; name: string; config: { button: { steps: { type: string; title?: string }[] } } };
    const columns = async (client: Client) => (await client.get(`/api/databases/${d.id}`)).json().database.properties as Column[];
    const there = (await columns(onLocal)).find((p) => p.id === button)!;
    const changed = { ...there.config, button: { ...there.config.button, steps: [...there.config.button.steps, tellAgain] } };
    expect((await onLocal.patch(`/api/databases/${d.id}/properties/${button}`, { name: "Signaler vite", config: changed })).statusCode).toBe(200);
    const added = await onLocal.post(`/api/databases/${d.id}/properties`, { name: "Prévenir", type: "button", config: { button: { label: "Prévenir", steps: [tellAgain, stamp] } } });
    expect(added.statusCode, added.body).toBe(200);
    await sync();

    // The server takes the rest of the changes, and keeps only the notify step it had.
    const here = await columns(onServer);
    const steps = (id: string) => here.find((p) => p.id === id)!.config.button.steps.map((s) => s.title ?? s.type);
    expect(here.find((p) => p.id === button)!.name).toBe("Signaler vite");
    expect(steps(button)).toEqual(["update_row", "Vu"]);
    expect(steps(added.json().property.id)).toEqual(["update_row"]);
  });

  it("keeps a notify step changed on the computer as the server has it, in its place, and takes its removal", async () => {
    const d = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Demandes" })).json().database;
    const note = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "Note", type: "text" })).json().property.id as string;
    const stamp = { type: "update_row", values: { [note]: "vu" } };
    const first = { type: "notify", to: [{ kind: "runner" }], title: "Premier" };
    const second = { type: "notify", to: [{ kind: "runner" }], title: "Second" };
    const made = await onServer.post(`/api/databases/${d.id}/properties`, { name: "Signaler", type: "button", config: { button: { label: "Signaler", steps: [first, stamp, second] } } });
    expect(made.statusCode, made.body).toBe(200);
    const button = made.json().property.id as string;
    await sync();

    type Column = { id: string; config: { button: { steps: { type: string; title?: string }[] } } };
    const column = async (client: Client) => ((await client.get(`/api/databases/${d.id}`)).json().database.properties as Column[]).find((p) => p.id === button)!;
    const there = await column(onLocal);
    const change = (steps: unknown[]) => onLocal.patch(`/api/databases/${d.id}/properties/${button}`, { config: { ...there.config, button: { ...there.config.button, steps } } });
    const onTheServer = async () => (await column(onServer)).config.button.steps.map((s) => s.title ?? s.type);
    // On the computer: the first one changed, and another one added.
    expect((await change([{ ...first, title: "Premier, changé" }, stamp, second, { ...second, title: "Nouveau" }])).statusCode).toBe(200);
    await sync();
    expect(await onTheServer()).toEqual(["Premier", "update_row", "Second"]);
    // Removed on the computer, a notify step goes from the server too.
    expect((await change([stamp, second])).statusCode).toBe(200);
    await sync();
    expect(await onTheServer()).toEqual(["update_row", "Second"]);
  });

  it("follows a column renamed on either side in the other side's automations and button steps", async () => {
    const d = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Factures" })).json().database;
    const due = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "Échéance", type: "date" })).json().property.id as string;
    const note = (await onServer.post(`/api/databases/${d.id}/properties`, { name: "Note", type: "text" })).json().property.id as string;
    const steps = [{ type: "update_row", values: { [note]: '{{= prop("Échéance")}} {{row.Échéance}}' } }];
    const made = await onServer.post(`/api/databases/${d.id}/automations`, { name: "Noter", trigger: { type: "row_added" }, steps });
    expect(made.statusCode, made.body).toBe(200);
    const tell = { type: "notify", to: [{ kind: "runner" }], title: "Pour le {{row.Échéance}}" };
    const button = await onServer.post(`/api/databases/${d.id}/properties`, { name: "Rappeler", type: "button", config: { button: { label: "Rappeler", steps: [tell] } } });
    expect(button.statusCode, button.body).toBe(200);
    await sync();
    // The desktop app's automations are its own: they aren't synced.
    expect((await onLocal.post(`/api/databases/${d.id}/automations`, { name: "Noter ici", trigger: { type: "row_added" }, steps })).statusCode).toBe(200);

    const automationSteps = async (client: Client) =>
      JSON.stringify((await client.get(`/api/databases/${d.id}/automations`)).json().automations.map((a: { steps: unknown }) => a.steps));
    const buttonSteps = async (client: Client) =>
      JSON.stringify((await client.get(`/api/databases/${d.id}`)).json().database.properties.find((p: { id: string }) => p.id === button.json().property.id).config.button.steps);
    // Renamed on the computer, then on the server.
    for (const [client, name] of [
      [onLocal, "Date limite"],
      [onServer, "Butoir"],
    ] as const) {
      expect((await client.patch(`/api/databases/${d.id}/properties/${due}`, { name })).statusCode).toBe(200);
      await sync();
      for (const side of [onServer, onLocal]) {
        expect(await automationSteps(side)).toContain(`prop(\\"${name}\\")}} {{row.${name}}}`);
        expect(await automationSteps(side)).not.toContain("Échéance");
        expect(await buttonSteps(side)).toContain(`Pour le {{row.${name}}}`);
      }
    }
    // A button in a row's page isn't changed: on both sides, the column is known by the names it had.
    for (const side of [onServer, onLocal]) {
      const column = (await side.get(`/api/databases/${d.id}`)).json().database.properties.find((p: { id: string }) => p.id === due);
      expect(column).toMatchObject({ name: "Butoir", formerNames: ["Date limite", "Échéance"] });
    }
  });

  it("leaves a column or a view of another space's database where it is", async () => {
    const alice = await inviteUser(server, onServer, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await onServer.put(`/api/workspaces/${ws}/members`, { userId: await alice.id(), role: "editor" });
    const mine = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Partagée" })).json().database.id as string;
    const other = (await onServer.post("/api/workspaces", { name: "Privé" })).json().workspace.id as string;
    const theirs = (await onServer.post("/api/databases", { workspaceId: other, parentId: null, title: "Comptes" })).json().database.id as string;
    const secret = (await onServer.post(`/api/databases/${theirs}/properties`, { name: "Code", type: "text" })).json().property.id as string;
    type Database = { properties: { id: string; name: string }[]; views: { id: string; name: string }[] };
    const read = async (id: string) => (await onServer.get(`/api/databases/${id}`)).json().database as Database;
    const view = (await read(theirs)).views[0]!;
    const later = Date.now() + 60_000;
    const into = (id: string, type: string) => ({ id, databaseId: mine, name: "Pris", type, config: {}, position: 0, createdAt: later, syncClock: later });
    const res = await alice.post(`/api/sync/${ws}/push`, {
      peer: "alice-peer-1",
      changes: [
        { entity: "property", id: secret, data: into(secret, "text") },
        { entity: "view", id: view.id, data: into(view.id, "table") },
      ],
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().applied).toBe(0);
    const after = await read(theirs);
    expect(after.properties.find((p) => p.id === secret)?.name).toBe("Code");
    expect(after.views.find((v) => v.id === view.id)?.name).toBe(view.name);
    const there = await read(mine);
    expect([...there.properties, ...there.views].map((c) => c.id)).not.toContain(secret);
    expect(there.views.map((v) => v.id)).not.toContain(view.id);
  });

  describe("columns that the app would refuse the person who pushes", () => {
    type Config = Record<string, unknown>;
    type Column = { id: string; name: string; type: string; config: Config };
    let alice: Client;
    /** A database of the synced space, and one of another space, which Alice can't open. */
    let tickets: string;
    let customers: string;
    let clock = 0;

    beforeEach(async () => {
      clock = Date.now() + 60_000;
      alice = await inviteUser(server, onServer, { name: "Alice", email: "alice@example.com", password: "alice-password" });
      await onServer.put(`/api/workspaces/${ws}/members`, { userId: await alice.id(), role: "editor" });
      tickets = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Tickets" })).json().database.id;
      const other = (await onServer.post("/api/workspaces", { name: "Office" })).json().workspace.id as string;
      customers = (await onServer.post("/api/databases", { workspaceId: other, parentId: null, title: "Customers" })).json().database.id;
      expect((await alice.get(`/api/databases/${customers}`)).statusCode).toBe(404);
    });

    const shareCustomers = async (role: string) =>
      expect((await onServer.put(`/api/pages/${customers}/shares`, { userId: await alice.id(), role })).statusCode).toBe(200);
    const makeColumn = async (name: string, type: string, config: Config = {}, more: Config = {}) => {
      const res = await onServer.post(`/api/databases/${tickets}/properties`, { name, type, config, ...more });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().property.id as string;
    };
    const columnOf = async (id: string, database = tickets) =>
      ((await onServer.get(`/api/databases/${database}`)).json().database.properties as Column[]).find((p) => p.id === id);
    /** What Alice's push of a column changes, each push later than the one before. */
    const push = async (id: string, type: string, config: Config, name = "Pushed") => {
      const at = ++clock;
      const data = { id, databaseId: tickets, name, type, config, position: 5, createdAt: at, syncClock: at };
      const res = await alice.post(`/api/sync/${ws}/push`, { peer: "alice-peer-1", changes: [{ entity: "property", id, data }] });
      expect(res.statusCode, res.body).toBe(200);
      return res.json().applied as number;
    };

    it("are no relation into a database they can't open, and are one into a database they can read", async () => {
      expect(await push("new-relation", "relation", { databaseId: customers, twinPropertyId: null })).toBe(0);
      expect(await columnOf("new-relation")).toBeUndefined();
      // The same answer for a database that isn't there, for a page that is none, and for what is no id at all.
      const page = (await onServer.post("/api/pages", { workspaceId: ws, title: "Notes", parentId: null })).json().page.id as string;
      for (const databaseId of ["nowhere", page, [customers]]) {
        expect(await push("new-relation", "relation", { databaseId })).toBe(0);
        expect(await columnOf("new-relation")).toBeUndefined();
      }

      await shareCustomers("viewer");
      expect(await push("new-relation", "relation", { databaseId: customers, twinPropertyId: null })).toBe(1);
      expect(await columnOf("new-relation")).toMatchObject({ name: "Pushed", type: "relation", config: { databaseId: customers } });
      // Into the space itself, as before.
      expect(await push("own-relation", "relation", { databaseId: tickets })).toBe(1);
    });

    it("are measured by what the person can open, not by the spaces of the token they push with", async () => {
      const bearer = (await alice.post("/api/tokens", { name: "Computer", workspaceIds: [ws], readOnly: false, expiresInDays: null })).json().token as string;
      const byToken = (method: "GET" | "POST" | "PATCH", url: string, payload?: object) =>
        server.inject({ method, url, payload, headers: { authorization: `Bearer ${bearer}` } });
      const send = async (config: Config) => {
        const at = ++clock;
        const data = { id: "by-token", databaseId: tickets, name: "Customer", type: "relation", config, position: 5, createdAt: at, syncClock: at };
        const res = await byToken("POST", `/api/sync/${ws}/push`, { peer: "alice-peer-1", changes: [{ entity: "property", id: "by-token", data }] });
        expect(res.statusCode, res.body).toBe(200);
        return res.json().applied as number;
      };
      const twoWay = { databaseId: customers, twinPropertyId: "column-there" };
      expect(await send(twoWay)).toBe(0);
      await shareCustomers("viewer");
      expect(await send(twoWay)).toBe(0);
      await shareCustomers("editor");
      expect(await send(twoWay)).toBe(1);
      expect(await columnOf("by-token")).toMatchObject({ type: "relation", config: twoWay });

      // The token itself reaches no further than before: it reads nothing of that database, and links none of its rows.
      const customer = (await onServer.post(`/api/databases/${customers}/rows`, { title: "Harbour Ltd" })).json().row.id as string;
      const ticket = (await onServer.post(`/api/databases/${tickets}/rows`, { title: "Broken lamp" })).json().row.id as string;
      expect((await byToken("GET", `/api/databases/${customers}`)).statusCode).toBe(404);
      expect((await byToken("PATCH", `/api/databases/${tickets}/rows/${ticket}`, { values: { "by-token": [customer] } })).statusCode).toBe(404);
      expect((await onServer.patch(`/api/databases/${tickets}/rows/${ticket}`, { values: { "by-token": [customer] } })).statusCode).toBe(200);
      expect((await byToken("GET", `/api/databases/${tickets}`)).body).not.toContain("Harbour Ltd");
      expect((await alice.get(`/api/databases/${tickets}`)).body).toContain("Harbour Ltd");
    });

    it("are no two-way relation into a database they can only read", async () => {
      await shareCustomers("viewer");
      const twoWay = { databaseId: customers, twinPropertyId: "column-there" };
      expect(await push("two-way", "relation", twoWay)).toBe(0);
      expect(await columnOf("two-way")).toBeUndefined();
      // Nor does a one-way relation become one.
      const oneWay = await makeColumn("Customer", "relation", { databaseId: customers });
      expect(await push(oneWay, "relation", twoWay)).toBe(0);
      expect(await columnOf(oneWay)).toMatchObject({ name: "Customer", config: { twinPropertyId: null } });

      await shareCustomers("editor");
      expect(await push("two-way", "relation", twoWay)).toBe(1);
      expect(await push(oneWay, "relation", twoWay)).toBe(1);
    });

    it("leave a stored column its type where its settings are of a kind of their own", async () => {
      const amount = await makeColumn("Amount", "number");
      const title = (await columnOf((await onServer.get(`/api/databases/${tickets}`)).json().database.properties[0].id))!;
      expect(title.type).toBe("title");
      const before = await columnOf(amount);
      for (const [type, config] of [
        ["formula", { expression: "1 + 1" }],
        ["relation", { databaseId: tickets }],
        ["rollup", {}],
        ["button", { button: { label: "Go", steps: [] } }],
        ["title", {}],
      ] as const)
        expect(await push(amount, type, config), type).toBe(0);
      expect(await columnOf(amount)).toEqual(before);
      const sum = await makeColumn("Sum", "formula", { expression: "1 + 1" });
      expect(await push(sum, "number", {})).toBe(0);
      expect(await push(title.id, "text", {})).toBe(0);
      expect([(await columnOf(sum))!.type, (await columnOf(title.id))!.type]).toEqual(["formula", "title"]);

      // What the app allows is taken: another type without such settings, and a change of the settings.
      expect(await push(amount, "text", {}, "Words")).toBe(1);
      expect(await columnOf(amount)).toMatchObject({ name: "Words", type: "text" });
      expect(await push(sum, "formula", { expression: "2 + 2" }, "Sum")).toBe(1);
      expect(await columnOf(sum)).toMatchObject({ config: { expression: "2 + 2" } });
    });

    it("leave a stored relation the database it leads to, and take its other changes from someone who can't open that", async () => {
      const ideas = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Ideas" })).json().database.id as string;
      const link = await makeColumn("Customer", "relation", { databaseId: customers });
      const stored = await columnOf(link);
      // Not even to one they can read: the app has no such change.
      for (const databaseId of [ideas, tickets, "nowhere", null]) expect(await push(link, "relation", { ...stored!.config, databaseId })).toBe(0);
      const own = await makeColumn("Idea", "relation", { databaseId: ideas });
      expect(await push(own, "relation", { databaseId: customers })).toBe(0);
      expect(await columnOf(link)).toEqual(stored);
      expect(await columnOf(own)).toMatchObject({ name: "Idea", config: { databaseId: ideas } });

      expect(await push(link, "relation", stored!.config, "Client")).toBe(1);
      expect(await columnOf(link)).toMatchObject({ name: "Client", config: { databaseId: customers } });
      // A two-way one whose other side went, as when that column is deleted on the computer.
      const both = await makeColumn("Partner", "relation", { databaseId: ideas }, { twoWay: true });
      expect((await columnOf(both))!.config.twinPropertyId).toBeTruthy();
      expect(await push(both, "relation", { databaseId: ideas, twinPropertyId: null }, "Partner")).toBe(1);
      expect((await columnOf(both))!.config.twinPropertyId).toBeNull();
    });

    it("don't hinder a relation that comes with its database, also one that went to the trash meanwhile", async () => {
      await sync();
      const made = async (title: string) => (await onLocal.post("/api/databases", { workspaceId: ws, parentId: null, title })).json().database.id as string;
      const [plans, old] = [await made("Plans"), await made("Old plans")];
      const relate = async (databaseId: string, twoWay: boolean) =>
        (await onLocal.post(`/api/databases/${tickets}/properties`, { name: "Plan", type: "relation", config: { databaseId }, twoWay })).json().property.id as string;
      const [toPlans, toOld] = [await relate(plans, true), await relate(old, false)];
      expect((await onLocal.delete(`/api/pages/${old}`)).statusCode).toBe(200);
      await sync();
      expect((await columnOf(toPlans))!.config).toMatchObject({ databaseId: plans, twinPropertyId: expect.any(String) });
      expect(await columnOf((await columnOf(toPlans))!.config.twinPropertyId as string, plans)).toMatchObject({ config: { databaseId: tickets, twinPropertyId: toPlans } });
      expect((await columnOf(toOld))!.config).toMatchObject({ databaseId: old });
    });

    it("stay on the computer as they are there: nothing of them comes back with a pull, until the server's column changes", async () => {
      const amount = await makeColumn("Amount", "number");
      await sync();
      // What only a changed app could do there.
      local.db.update(databaseProperties).set({ type: "formula", config: { expression: "1 + 1" } }).where(eq(databaseProperties.id, amount)).run();
      await sync();
      await sync();
      const there = () => local.db.select().from(databaseProperties).where(eq(databaseProperties.id, amount)).get()!;
      expect([(await columnOf(amount))!.type, there().type]).toEqual(["number", "formula"]);
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect((await onServer.patch(`/api/databases/${tickets}/properties/${amount}`, { name: "Total" })).statusCode).toBe(200);
      await sync();
      expect(there()).toMatchObject({ name: "Total", type: "number" });
    });
  });

  it("takes a file only under an attachment id", async () => {
    const put = (id: string) => onServer.request("PUT", `/api/sync/${ws}/attachments/${id}`, Buffer.from("x"), { "content-type": "application/octet-stream" });
    expect((await put("..%2F..%2Fnootion.db")).statusCode).toBe(400);
    expect((await put("6f1c1f5e-1d2b-4c3a-9e8f-0123456789ab")).statusCode).toBe(200);
  });

  it("is closed to people outside the space", async () => {
    const alice = await inviteUser(server, onServer, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    expect((await alice.get(`/api/sync/${ws}/changes`)).statusCode).toBe(404);
    expect((await alice.post(`/api/sync/${ws}/push`, { peer: "alice-peer-1", changes: [] })).statusCode).toBe(404);
    const put = await alice.request("PUT", `/api/sync/${ws}/attachments/6f1c1f5e-1d2b-4c3a-9e8f-0123456789ab`, Buffer.from("x"), {
      "content-type": "application/octet-stream",
    });
    expect(put.statusCode).toBe(404);
  });
});

describe("blocks that moved to another page, in a sync", () => {
  const sides = () => ({ server: [server, onServer] as const, computer: [local, onLocal] as const });
  const line = (text: string, blockId: string): ProseMirrorNode => ({ type: "paragraph", attrs: { blockId }, content: [{ type: "text", text }] });
  const write = ([app]: readonly [FastifyInstance, Client], page: string, ...content: ProseMirrorNode[]) => writeContent(app.collab, app.db, page, { type: "doc", content }, null);
  const blocks = ([app]: readonly [FastifyInstance, Client], page: string) => readContent(app.collab, app.db, page).content ?? [];
  /** Sends the block with this id to another page, as the editor does, which then takes it off the page. */
  const move = async (side: readonly [FastifyInstance, Client], id: string, from: string, to: string) => {
    const of = (b: ProseMirrorNode) => b.attrs?.blockId === id;
    const res = await side[1].post(`/api/pages/${to}/content`, { content: { type: "doc", content: blocks(side, from).filter(of) }, beforeBlankLine: true, movedFrom: from });
    expect(res.statusCode, res.body).toBe(200);
    await write(side, from, ...blocks(side, from).filter((b) => !of(b)));
  };
  const place = async ([, who]: readonly [FastifyInstance, Client], page: string, block = "keys") => {
    const res = await who.get(`/api/blocks/${block}/place?page=${page}`);
    return res.statusCode === 200 ? (res.json().pageId as string) : res.statusCode;
  };
  let [A, B, C] = ["", "", ""];
  beforeEach(async () => {
    [A, B, C] = [await onServer.createPage(ws, "A"), await onServer.createPage(ws, "B"), await onServer.createPage(ws, "C")];
    for (const page of [A, B, C]) await write(sides().server, page, line("Stays", `own-${page}`));
    await write(sides().server, A, line("Keys", "keys"), line("Stays", "stays"));
    await sync();
  });

  it("are found by links to them on the other side too, wherever they were moved", async () => {
    const { server: there, computer } = sides();
    await move(there, "keys", A, B);
    await sync();
    expect([await place(computer, A), await place(computer, B)]).toEqual([B, B]);
    // On from there, on the computer: what is noted for the first page follows, though that page isn't sent again.
    await move(computer, "keys", B, C);
    await sync();
    for (const page of [A, B, C]) expect([await place(there, page), await place(computer, page)]).toEqual([C, C]);
    // And home again.
    await move(there, "keys", C, A);
    await sync();
    for (const page of [A, C]) expect([await place(there, page), await place(computer, page)]).toEqual([A, A]);
  });

  it("aren't led astray by a side that is behind, nor by what never moved", async () => {
    const { server: there, computer } = sides();
    await move(there, "keys", A, B);
    await sync();
    await move(there, "keys", B, C);
    // The computer, which doesn't know yet, sends the first page with the move it knows.
    await onLocal.patch(`/api/pages/${A}`, { title: "A, renamed" });
    const mine = changesSince(local.db, ws, pushed, "server", 10_000);
    expect(mine.changes.find((c) => c.id === A)).toMatchObject({ data: { moved: [{ blockId: "keys", toPageId: B }] } });
    const push = (changes: object[]) => onServer.post(`/api/sync/${ws}/push`, { peer: PEER, changes });
    expect((await push(mine.changes)).statusCode).toBe(200);
    expect(await place(there, A)).toBe(C);
    // Made up: a block that is still there, one that leads to a page of another space or to none, and what is no id.
    const office = (await onServer.post("/api/workspaces", { name: "Office" })).json().workspace.id;
    const secret = await onServer.createPage(office, "Secret");
    const page = mine.changes.find((c) => c.id === A) as { data: object };
    const made = [{ blockId: "stays", toPageId: B }, { blockId: "a", toPageId: secret }, { blockId: "b", toPageId: "none" }, { blockId: "no id", toPageId: B }, { blockId: "c", toPageId: A }];
    const before = server.db.select().from(blockMoves).all();
    expect((await push([{ ...page, data: { ...page.data, moved: made } }])).statusCode).toBe(200);
    expect(server.db.select().from(blockMoves).all()).toEqual(before);
    expect(await place(there, A, "stays")).toBe(A);
    // Nor is the computer told of a page of another space that a block went to.
    await move(there, "stays", A, secret);
    expect(await place(there, A, "stays")).toBe(secret);
    expect(JSON.stringify(changesSince(server.db, ws, 0, PEER).changes)).not.toContain(secret);
  });

  it("bring the views of a linked database along, which stay those of that block", async () => {
    const { server: there, computer } = sides();
    const rooms = (await onServer.post("/api/databases", { workspaceId: ws, parentId: null, title: "Rooms" })).json().database.id;
    const linked: ProseMirrorNode = { type: "databaseBlock", attrs: { pageId: rooms, linked: true, linkId: "link-1", blockId: "rooms" } };
    await write(there, A, linked, line("Stays", "stays"));
    await sync();
    const views = async ([, who]: readonly [FastifyInstance, Client], page?: string) =>
      (await who.get(`/api/databases/${rooms}${page ? `?page=${page}&block=link-1` : ""}`)).json().database.views.map((v: { name: string }) => v.name);
    const add = await onLocal.post(`/api/databases/${rooms}/views`, { name: "Free rooms", type: "list", owner: { pageId: A, blockId: "link-1" } });
    expect(add.statusCode, add.body).toBe(200);
    const [own, block] = [await views(computer), await views(computer, A)];
    expect(block).toContain("Free rooms");
    await sync();
    // Before, such a view came to be one of the database itself on the server.
    expect([await views(there), await views(there, A)]).toEqual([own, block]);
    await move(computer, "rooms", A, B);
    await sync();
    expect([await views(there), await views(there, B)]).toEqual([own, block]);
    expect(server.db.select({ page: databaseViews.ownerPageId, name: databaseViews.name }).from(databaseViews).all()).toContainEqual({ page: B, name: "Free rooms" });
  });
});

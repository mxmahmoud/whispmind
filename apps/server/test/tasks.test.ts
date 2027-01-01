import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { taskDateGroup, type TaskEntry, type TasksResponse } from "@whispmind/shared";
import { pages, pageTasks } from "../src/db/schema.js";
import { readContent, writeContent, type ProseMirrorNode } from "../src/collab.js";
import { createTaskIndexer, findTasks } from "../src/tasks.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let ws: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

const text = (s: string): ProseMirrorNode => ({ type: "text", text: s });
const todo = (checked: boolean, inline: ProseMirrorNode[], attrs: Record<string, unknown> = {}, nested?: ProseMirrorNode): ProseMirrorNode => ({
  type: "taskItem",
  attrs: { checked, ...attrs },
  content: [{ type: "paragraph", content: inline }, ...(nested ? [nested] : [])],
});
const list = (...items: ProseMirrorNode[]): ProseMirrorNode => ({ type: "taskList", content: items });
const doc = (...blocks: ProseMirrorNode[]): ProseMirrorNode => ({ type: "doc", content: blocks });
const date = (d: string): ProseMirrorNode => ({ type: "dateMention", attrs: { id: `d-${d}`, date: d } });
const person = (userId: string, name: string): ProseMirrorNode => ({ type: "userMention", attrs: { id: `m-${userId}`, userId, name } });

const tasksOf = async (c: Client, query = ""): Promise<TasksResponse> => {
  const res = await c.get(`/api/tasks${query}`);
  expect(res.statusCode).toBe(200);
  return res.json();
};
const check = (c: Client, task: TaskEntry, checked = true) =>
  c.post("/api/tasks/check", { pageId: task.pageId, key: task.key, text: task.text, date: task.date, checked, today: "2026-11-15" });

it("a repeating to-do is open again on its day also when an older version wrote it down", async () => {
  const page = await boris.createPage(ws, "Garden");
  await writeContent(app.collab, app.db, page, doc(list(todo(true, [text("Water")], { repeat: "1d", repeatAt: "2026-11-15" }))), null);
  expect((await tasksOf(boris, "?today=2026-11-15")).tasks).toHaveLength(1);
  // As 6.5.0 writes the row, which knows no such day, when somebody goes back to it for a while.
  app.db.update(pageTasks).set({ repeatAt: null }).run();
  expect((await tasksOf(boris, "?today=2026-11-15")).tasks).toHaveLength(0);
  // The next start of this version.
  const indexer = createTaskIndexer(app.db);
  indexer.wake();
  await vi.waitFor(async () => expect((await tasksOf(boris, "?today=2026-11-15")).tasks.map((task) => task.text)).toEqual(["Water"]));
  indexer.stop();
});

describe("finding to-dos", () => {
  it("reads each to-do's own line, date, mentions and repeat, nested ones after their parent", () => {
    const found = findTasks(
      doc(
        { type: "paragraph", content: [text("Pas une tâche")] },
        list(
          todo(
            false,
            [text("Appeler "), person("u1", "Alice"), text(" "), date("2026-11-20T09:00")],
            { repeat: "1w", blockId: "b1" },
            list(todo(true, [text("Sous-tâche")])),
          ),
          todo(false, [text("Écrire le devis")]),
        ),
      ),
    );
    expect(found).toEqual([
      { position: 0, blockId: "b1", text: "Appeler @Alice", checked: false, date: "2026-11-20T09:00", mentions: ["u1"], repeat: "1w", repeatAt: null },
      { position: 1, blockId: null, text: "Sous-tâche", checked: true, date: null, mentions: [], repeat: null, repeatAt: null },
      { position: 2, blockId: null, text: "Écrire le devis", checked: false, date: null, mentions: [], repeat: null, repeatAt: null },
    ]);
  });

  it("groups by date", () => {
    expect(taskDateGroup(null, "2026-11-15")).toBe("none");
    expect(taskDateGroup("2026-11-14", "2026-11-15")).toBe("overdue");
    expect(taskDateGroup("2026-11-15T18:00", "2026-11-15")).toBe("today");
    expect(taskDateGroup("2026-11-22", "2026-11-15")).toBe("week");
    expect(taskDateGroup("2026-11-23", "2026-11-15")).toBe("later");
  });
});

describe("tasks", () => {
  it("lists the open to-dos of every page, and checks one from the list", async () => {
    const a = await boris.createPage(ws, "Maison");
    const b = await boris.createPage(ws, "Travail");
    await writeContent(app.collab, app.db, a, doc(list(todo(false, [text("Réparer le robinet")]), todo(true, [text("Payer la facture")]))), null);
    await writeContent(app.collab, app.db, b, doc(list(todo(false, [text("Préparer la réunion "), date("2026-11-20")]))), null);

    let res = await tasksOf(boris);
    expect(res.tasks.map((t) => t.text).sort()).toEqual(["Préparer la réunion", "Réparer le robinet"]);
    // A to-do already checked before the list existed isn't "done lately".
    expect(res.done).toEqual([]);
    const robinet = res.tasks.find((t) => t.text === "Réparer le robinet")!;
    expect(robinet).toMatchObject({ pageId: a, pageTitle: "Maison", key: "i:0", canEdit: true, checked: false, date: null });
    expect(res.tasks.find((t) => t.pageId === b)!.date).toBe("2026-11-20");

    expect((await check(boris, robinet)).statusCode).toBe(200);
    // Checked in the page itself.
    const content = readContent(app.collab, app.db, a);
    expect(findTasks(content)[0]!.checked).toBe(true);
    res = await tasksOf(boris);
    expect(res.tasks.map((t) => t.text)).toEqual(["Préparer la réunion"]);
    expect(res.done.map((t) => t.text)).toEqual(["Réparer le robinet"]);

    // Unchecked from "Done lately".
    expect((await check(boris, res.done[0]!, false)).statusCode).toBe(200);
    res = await tasksOf(boris);
    expect(res.tasks.map((t) => t.text).sort()).toEqual(["Préparer la réunion", "Réparer le robinet"]);
    expect(res.done).toEqual([]);
  });

  it("lists only the planned to-dos when asked, and says how many others there are", async () => {
    const shopping = await boris.createPage(ws, "Golden milk");
    const work = await boris.createPage(ws, "Work");
    await writeContent(app.collab, app.db, shopping, doc(list(todo(false, [text("1 clove")]), todo(false, [text("Cinnamon")]), todo(false, [text("Milk")]))), null);
    const group = (await boris.post("/api/admin/groups", { name: "Marketing" })).json().group.id as string;
    expect((await boris.put(`/api/admin/groups/${group}/members`, { userId: borisId })).statusCode).toBe(200);
    await writeContent(
      app.collab,
      app.db,
      work,
      doc(
        list(
          todo(false, [text("Send the quote "), date("2026-11-20")], {}, list(todo(false, [text("Add the prices")]))),
          todo(false, [text("Read again "), person(borisId, "Boris")]),
          todo(false, [text("Meet "), { type: "userMention", attrs: { id: "m-g", userId: null, groupId: group, name: "Marketing" } }]),
          todo(false, [text("Water the plants")], { repeat: "1d" }),
          todo(false, [text("Ask "), person("someone-else", "Alice")]),
        ),
      ),
      null,
    );
    const texts = (r: TasksResponse) => r.tasks.map((t) => t.text).sort();

    // Nothing is left out by itself.
    const all = await tasksOf(boris);
    expect([all.tasks.length, all.hidden]).toEqual([9, 0]);

    const planned = await tasksOf(boris, "?planned=1");
    expect(texts(planned)).toEqual(["Meet @Marketing", "Read again @Boris", "Send the quote", "Water the plants"]);
    // Three to buy, the step below the quote, and the one for somebody else.
    expect(planned.hidden).toBe(5);
    // Among those the other filters leave.
    const dated = await tasksOf(boris, "?planned=true&dated=1");
    expect([texts(dated), dated.hidden]).toEqual([["Send the quote"], 0]);

    // A box ticked by mistake is still found among those done lately, to untick it there.
    expect((await check(boris, all.tasks.find((t) => t.text === "Milk")!)).statusCode).toBe(200);
    const after = await tasksOf(boris, "?planned=1");
    expect(after.done.map((t) => t.text)).toEqual(["Milk"]);
    expect(after.hidden).toBe(4);
  });

  it("notes when a to-do is checked in its page", async () => {
    const page = await boris.createPage(ws, "Courses");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Pain")]), todo(false, [text("Lait")]))), null);
    expect((await tasksOf(boris)).tasks).toHaveLength(2);
    await writeContent(app.collab, app.db, page, doc(list(todo(true, [text("Pain")]), todo(false, [text("Lait")]))), null);
    const res = await tasksOf(boris);
    expect(res.tasks.map((t) => t.text)).toEqual(["Lait"]);
    expect(res.done.map((t) => t.text)).toEqual(["Pain"]);
    expect(res.done[0]!.checkedAt).toBeTruthy();
  });

  it("refuses to check a to-do that changed in its page meanwhile", async () => {
    const page = await boris.createPage(ws, "Liste");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Un")]), todo(false, [text("Deux")]))), null);
    const [one] = (await tasksOf(boris)).tasks;
    // Someone adds a to-do before it: its rank now points at another one.
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Zéro")]), todo(false, [text("Un")]), todo(false, [text("Deux")]))), null);
    const res = await check(boris, one!);
    expect(res.statusCode).toBe(409);
    expect(findTasks(readContent(app.collab, app.db, page)).every((t) => !t.checked)).toBe(true);
  });

  it("tells to-dos with the same text apart by their date", async () => {
    const page = await boris.createPage(ws, "Sport");
    const training = (d: string) => todo(false, [text("Training "), date(d)]);
    await writeContent(app.collab, app.db, page, doc(list(training("2026-12-26"), training("2026-12-28"), training("2026-12-30"))), null);
    const { tasks } = await tasksOf(boris);
    expect(tasks.map((t) => [t.key, t.text, t.date])).toEqual([["i:0", "Training", "2026-12-26"], ["i:1", "Training", "2026-12-28"], ["i:2", "Training", "2026-12-30"]]);
    // The first one goes: the rank of the second now points at the third.
    await writeContent(app.collab, app.db, page, doc(list(training("2026-12-28"), training("2026-12-30"))), null);
    const tick = (date?: string | null) => boris.post("/api/tasks/check", { pageId: page, key: "i:1", text: "Training", ...(date === undefined ? {} : { date }), checked: true, today: "2026-12-26" });
    for (const other of [tasks[1]!.date, null]) {
      const res = await tick(other);
      expect([res.statusCode, res.json().error]).toEqual([409, "task_changed"]);
    }
    const checked = () => findTasks(readContent(app.collab, app.db, page)).map((t) => t.checked);
    expect(checked()).toEqual([false, false]);
    expect((await tick("2026-12-30")).statusCode).toBe(200);
    expect(checked()).toEqual([false, true]);
    // A client from before it sends none, and goes by the text alone as before.
    expect((await tick()).statusCode).toBe(200);
  });

  it("finds a to-do by its block id even when it moved", async () => {
    const page = await boris.createPage(ws, "Liste");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Un")], { blockId: "abc" }))), null);
    const [one] = (await tasksOf(boris)).tasks;
    expect(one!.key).toBe("b:abc");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Avant")]), todo(false, [text("Un")], { blockId: "abc" }))), null);
    expect((await check(boris, one!)).statusCode).toBe(200);
    expect(findTasks(readContent(app.collab, app.db, page)).map((t) => t.checked)).toEqual([false, true]);
  });

  it("gives a repeating to-do the day it unchecks", async () => {
    const page = await boris.createPage(ws, "Routine");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Arroser "), date("2026-11-15")], { repeat: "1w" }))), null);
    const [task] = (await tasksOf(boris)).tasks;
    expect(task!.repeat).toBe("1w");
    await check(boris, task!);
    const item = readContent(app.collab, app.db, page).content![0]!.content![0]!;
    expect(item.attrs).toMatchObject({ checked: true, repeat: "1w", repeatAt: "2026-11-22" });
  });

  it("shows a repeating to-do as open again from its day on, without a word in its page", async () => {
    const page = await boris.createPage(ws, "Routine");
    const at = "2026-11-15T08:00:00.000Z";
    const water = { type: "dateMention", attrs: { id: "d1", date: "2026-11-15T09:00", reminder: 0, remindUser: borisId, remindAt: at } };
    await writeContent(
      app.collab,
      app.db,
      page,
      doc(
        list(
          todo(true, [text("Arroser "), water], { repeat: "1w", repeatAt: "2026-11-22" }, list(todo(true, [text("Balcon")]))),
          todo(true, [text("Respirer")], { repeat: "1d", repeatAt: "2026-11-16" }),
          todo(true, [text("Fini")]),
          todo(true, [text("Bizarre")], { repeat: "1d", repeatAt: "bientôt" }),
        ),
      ),
      null,
    );
    const before = JSON.stringify(readContent(app.collab, app.db, page));
    const open = async (day: string) => (await tasksOf(boris, `?today=${day}`)).tasks.map((t) => [t.text, t.date, t.checked, t.checkedAt]);
    expect(await open("2026-11-15")).toEqual([]);
    expect(await open("2026-11-21")).toEqual([["Respirer", null, false, null]]);
    // With its new date, and the time it had.
    const both = [["Arroser", "2026-11-22T09:00", false, null], ["Respirer", null, false, null]];
    expect(await open("2026-11-22")).toEqual(both);
    // As the app sends it; and what is no day counts for nothing.
    const sent = await boris.request("GET", "/api/tasks", undefined, { "x-whispmind-today": "2026-11-22" });
    expect(sent.json().tasks.map((t: TaskEntry) => t.text)).toEqual(["Arroser", "Respirer"]);
    expect((await boris.get("/api/tasks?today=2026-02-31")).statusCode).toBe(200);
    const [task] = (await tasksOf(boris, "?today=2026-11-23&planned=1")).tasks;
    expect(JSON.stringify(readContent(app.collab, app.db, page))).toBe(before);

    // Ticked off from there, it has the date of this time in its page, and waits for the next one.
    const tick = (body: object) => boris.post("/api/tasks/check", { pageId: page, key: task!.key, text: task!.text, today: "2026-11-23", ...body });
    expect((await tick({ date: "2026-11-15T09:00", checked: true })).statusCode).toBe(409);
    expect((await tick({ date: task!.date, checked: false })).json()).toEqual({ ok: true });
    expect(JSON.stringify(readContent(app.collab, app.db, page))).toBe(before);
    expect((await tick({ date: task!.date, checked: true })).json()).toEqual({ ok: true, repeatAt: "2026-11-30" });
    const item = readContent(app.collab, app.db, page).content![0]!.content![0]!;
    expect(item.attrs).toMatchObject({ checked: true, repeat: "1w", repeatAt: "2026-11-30" });
    // What is done is not reminded of: the time of the reminder is for the editor to move, on the next day.
    expect(item.content![0]!.content![1]!.attrs).toMatchObject({ date: "2026-11-22T09:00", remindAt: at });
    const after = await tasksOf(boris, "?today=2026-11-23");
    expect(after.tasks.map((t) => t.text)).toEqual(["Respirer"]);
    expect(after.done).toMatchObject([{ text: "Arroser", date: "2026-11-22T09:00", checked: true }]);
    expect(await open("2026-11-30")).toEqual([["Arroser", "2026-11-30T09:00", false, null], ["Respirer", null, false, null]]);
    expect((await tasksOf(boris, "?today=2026-11-30")).done).toEqual([]);
  });

  it("filters by space, mentions and dates", async () => {
    const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id as string;
    const mine = await boris.createPage(ws, "Perso");
    const shared = await boris.createPage(team, "Projet");
    await writeContent(app.collab, app.db, mine, doc(list(todo(false, [text("Courses")]))), null);
    await writeContent(
      app.collab,
      app.db,
      shared,
      doc(list(todo(false, [text("Relire "), person(borisId, "Boris")]), todo(false, [text("Livrer "), date("2026-12-01")]))),
      null,
    );
    expect((await tasksOf(boris)).tasks).toHaveLength(3);
    expect((await tasksOf(boris, `?workspaceId=${team}`)).tasks.map((t) => t.text).sort()).toEqual(["Livrer", "Relire @Boris"]);
    const me = await tasksOf(boris, "?mine=1");
    expect(me.tasks.map((t) => t.text)).toEqual(["Relire @Boris"]);
    expect(me.tasks[0]!.mentionsMe).toBe(true);
    expect((await tasksOf(boris, "?dated=1")).tasks.map((t) => t.text)).toEqual(["Livrer"]);
  });

  it("only lists the pages one can read, and checks only those one can edit", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    const priv = await boris.createPage(ws, "Privé");
    const lu = await boris.createPage(ws, "Partagé en lecture");
    await writeContent(app.collab, app.db, priv, doc(list(todo(false, [text("Secret")]))), null);
    await writeContent(app.collab, app.db, lu, doc(list(todo(false, [text("Visible")]))), null);
    expect((await tasksOf(alice)).tasks).toEqual([]);

    await boris.put(`/api/pages/${lu}/shares`, { userId: aliceId, role: "viewer" });
    const [visible] = (await tasksOf(alice)).tasks;
    expect(visible).toMatchObject({ text: "Visible", canEdit: false });
    expect((await check(alice, visible!)).statusCode).toBe(404);
    // A page out of reach can't be checked either.
    expect((await alice.post("/api/tasks/check", { pageId: priv, key: "i:0", text: "Secret", checked: true })).statusCode).toBe(404);
  });

  it("leaves out pages in the trash and templates", async () => {
    const page = await boris.createPage(ws, "Jetée");
    const tpl = await boris.createPage(ws, "Modèle");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("A")]))), null);
    await writeContent(app.collab, app.db, tpl, doc(list(todo(false, [text("B")]))), null);
    app.db.update(pages).set({ template: true }).where(eq(pages.id, tpl)).run();
    expect((await boris.delete(`/api/pages/${page}`)).statusCode).toBe(200);
    expect((await tasksOf(boris)).tasks).toEqual([]);
  });

  it("reads the to-dos of pages written before the upgrade", async () => {
    const page = await boris.createPage(ws, "Ancienne");
    await writeContent(app.collab, app.db, page, doc(list(todo(false, [text("Vieille tâche")]))), null);
    // As after the migration: no rows yet, the page marked to read.
    app.db.delete(pageTasks).run();
    app.db.$client.prepare("INSERT OR IGNORE INTO page_tasks_stale (page_id) VALUES (?)").run(page);
    expect((await tasksOf(boris)).tasks.map((t) => t.text)).toEqual(["Vieille tâche"]);
  });
});

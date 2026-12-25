import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { CUSTOM_REMINDERS_MAX } from "@whispmind/shared";
import { pushSubscriptions, reminders } from "../src/db/schema.js";
import { createNotifier, findReminders, syncReminders } from "../src/reminders.js";
import { writeContent, type ProseMirrorNode } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let borisId: string;
let ws: string;
const sent: { endpoint: string; payload: string }[] = [];
let failWith: number | null = null;
// While set, a push waits for it, as with a slow push service.
let hold: Promise<void> | null = null;
// Every try to reach a device, sent or not.
let tries = 0;
let mails: { to: string; subject: string; text: string }[] = [];

beforeEach(async () => {
  sent.length = 0;
  failWith = null;
  hold = null;
  tries = 0;
  mails = [];
  app = await makeApp(
    undefined,
    {},
    {
      pushSender: async (sub, payload) => {
        tries++;
        if (hold) await hold;
        if (failWith) throw Object.assign(new Error("push failed"), { statusCode: failWith });
        sent.push({ endpoint: sub.endpoint, payload });
      },
      mailSender: async (m) => void mails.push(m),
    },
  );
  boris = await setupAdmin(app);
  borisId = await boris.id();
  ws = await boris.personalWorkspace();
});

afterEach(async () => {
  await app.close();
});

const mention = (id: string, date: string, remindAt: Date | null, userId: string | null = borisId) => ({
  type: "dateMention",
  attrs: { id, date, reminder: remindAt ? 0 : null, remindAt: remindAt?.toISOString() ?? null, remindUser: remindAt ? userId : null },
});
const doc = (...paragraphs: ProseMirrorNode[][]): ProseMirrorNode => ({ type: "doc", content: paragraphs.map((content) => ({ type: "paragraph", content })) });
const soon = new Date(Date.now() + 3600_000);
const past = new Date(Date.now() - 60_000);
const SUB = { endpoint: "https://push.example.com/abc", keys: { p256dh: "key", auth: "secret" } };
const SMTP = {
  provider: "smtp",
  from: "Whispmind <whispmind@example.com>",
  smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: "whispmind", password: "s3cret" },
};
/** A reminder of one's own, about a page or (without one) about a new note in the inbox. */
const custom = (client: Client, pageId: string | undefined, text: string, remindAt: Date, date = "2026-11-05") =>
  client.post("/api/reminders", { text, date, remindAt: remindAt.toISOString(), ...(pageId ? { pageId } : {}) });
const payloads = () => sent.map((p) => JSON.parse(p.payload));

describe("reminders", () => {
  it("follows the dates of a page", async () => {
    const page = await boris.createPage(ws, "Projet");
    await writeContent(
      app.collab,
      app.db,
      page,
      doc([{ type: "text", text: "Appeler le garage " }, mention("m1", "2026-11-02T09:00", soon)], [mention("m2", "2026-11-03", null)]),
      null,
    );
    let list = (await boris.get("/api/reminders")).json().reminders;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ pageId: page, pageTitle: "Projet", date: "2026-11-02T09:00", text: "Appeler le garage", due: false });

    // Search finds the page by its date.
    const found = (await boris.get(`/api/search?q=${encodeURIComponent("2026-11-02")}`)).json();
    expect(JSON.stringify(found)).toContain(page);

    // A date removed from the page takes its reminder away; a changed date starts again.
    await writeContent(app.collab, app.db, page, doc([mention("m2", "2026-11-03", past)]), null);
    list = (await boris.get("/api/reminders")).json().reminders;
    expect(list.map((r: { date: string; due: boolean }) => [r.date, r.due])).toEqual([["2026-11-03", true]]);

    expect((await boris.post(`/api/reminders/${list[0].id}/dismiss`)).statusCode).toBe(200);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([]);
    // Same date, same time: stays done.
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Rendez-vous " }, mention("m2", "2026-11-03", past)]), null);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([]);
    await writeContent(app.collab, app.db, page, doc([mention("m2", "2026-11-04", soon)]), null);
    expect((await boris.get("/api/reminders")).json().reminders).toHaveLength(1);
  });

  it("is private, and follows access to the page", async () => {
    const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    await boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role: "editor" });
    const page = await boris.createPage(team, "Réunion");
    await writeContent(app.collab, app.db, page, doc([mention("a", "2026-11-02", soon, aliceId), mention("b", "2026-11-02", soon)]), null);
    const own = (await alice.get("/api/reminders")).json().reminders;
    expect(own).toHaveLength(1);
    expect((await boris.get("/api/reminders")).json().reminders).toHaveLength(1);
    expect((await boris.post(`/api/reminders/${own[0].id}/dismiss`)).statusCode).toBe(404);

    await boris.request("DELETE", `/api/workspaces/${team}/members/${aliceId}`);
    expect((await alice.get("/api/reminders")).json().reminders).toEqual([]);
    // Trashed pages remind nobody.
    await boris.delete(`/api/pages/${page}`);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([]);
  });

  it("templates and their copies have no reminders", async () => {
    const page = await boris.createPage(ws, "Modèle");
    await writeContent(app.collab, app.db, page, doc([mention("t", "2026-11-02", soon)]), null);
    expect((await boris.get("/api/reminders")).json().reminders).toHaveLength(1);
    await boris.patch(`/api/pages/${page}`, { template: true });
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([]);
    const target = await boris.createPage(ws, "");
    expect((await boris.post(`/api/pages/${target}/apply-template`, { templateId: page })).statusCode).toBe(200);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([]);
    const copied = app.db.select().from(reminders).all();
    expect(copied).toEqual([]);
  });

  it("sends due reminders to the user's devices once", async () => {
    expect((await boris.get("/api/reminders/push-key")).json().publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    const sub = { endpoint: "https://push.example.com/abc", keys: { p256dh: "key", auth: "secret" } };
    expect((await boris.post("/api/reminders/push-subscriptions", sub)).statusCode).toBe(200);
    expect((await boris.post("/api/reminders/push-subscriptions", { endpoint: "not a url", keys: sub.keys })).statusCode).toBe(400);

    const page = await boris.createPage(ws, "Factures");
    await writeContent(
      app.collab,
      app.db,
      page,
      doc([{ type: "text", text: "Payer le loyer " }, mention("p", "2026-11-01", past)], [mention("q", "2026-12-01", soon)]),
      null,
    );
    await app.notifier.tick();
    await app.notifier.tick();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.endpoint).toBe(sub.endpoint);
    expect(JSON.parse(sent[0]!.payload)).toMatchObject({ title: "Factures", body: "Payer le loyer", url: `/page/${page}` });

    // Long overdue (the server was stopped): marked, not sent.
    await writeContent(app.collab, app.db, page, doc([mention("r", "2026-01-01", new Date(Date.now() - 3 * 86400_000))]), null);
    await app.notifier.tick();
    expect(sent).toHaveLength(1);

    // A device that unsubscribed is forgotten.
    failWith = 410;
    await writeContent(app.collab, app.db, page, doc([mention("s", "2026-01-01", past)]), null);
    await app.notifier.tick();
    expect(app.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, sub.endpoint)).all()).toEqual([]);

    expect((await boris.post("/api/reminders/push-subscriptions", sub)).statusCode).toBe(200);
    expect((await boris.request("DELETE", "/api/reminders/push-subscriptions", { endpoint: sub.endpoint })).statusCode).toBe(200);
    expect(app.db.select().from(pushSubscriptions).all()).toEqual([]);
  });

  it("reads a line once, however many dates are in it", () => {
    const readings = (dates: number) => {
      let times = 0;
      const inline = [{ type: "text", text: "Call the garage " }, ...Array.from({ length: dates }, (_, i) => mention(`m${i}`, "2026-11-02", soon))];
      const line = {
        type: "paragraph",
        get content() {
          times++;
          return inline;
        },
      };
      const found = findReminders({ type: "doc", content: [line] });
      expect(found).toHaveLength(dates);
      expect(found.every((f) => f.text === "Call the garage")).toBe(true);
      return times;
    };
    expect(readings(500)).toBe(readings(50));
  });

  it("follows a page that held more dates than a statement takes values, and holds none now", async () => {
    const page = await boris.createPage(ws, "Appointments");
    const kept = () => app.db.$client.prepare("SELECT count(*) FROM reminders").pluck().get();
    syncReminders(app.db, page, doc(...Array.from({ length: 33_000 }, (_, i) => [mention(`m${i}`, "2026-11-02", soon)])), null);
    expect(kept()).toBe(33_000);
    syncReminders(app.db, page, doc([mention("m7", "2026-11-02", soon)]), null);
    expect(app.db.select({ id: reminders.mentionId }).from(reminders).all()).toEqual([{ id: "m7" }]);
    syncReminders(app.db, page, doc(), null);
    expect(kept()).toBe(0);
  }, 30_000);
});

describe("reminders people add themselves", () => {
  it("are left alone when the dates of their page change", async () => {
    const page = await boris.createPage(ws, "Projet");
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Livraison " }, mention("m1", "2026-11-02", soon)]), null);
    const res = await custom(boris, page, "  Relire le contrat ", soon, "2026-11-05T14:30");
    expect(res.statusCode, res.body).toBe(200);
    const mine = res.json().reminder;
    expect(mine).toMatchObject({
      source: "custom",
      pageId: page,
      pageTitle: "Projet",
      date: "2026-11-05T14:30",
      text: "Relire le contrat",
      snoozedUntil: null,
      due: false,
    });
    expect(mine.remindAt).toBe(soon.toISOString());

    // The date leaves the page, and another one takes the custom reminder's id: only the date's reminder goes.
    const { mentionId } = app.db.select().from(reminders).where(eq(reminders.id, mine.id)).get()!;
    expect(mentionId).toMatch(/^custom:/);
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Plus de date " }, mention(mentionId, "2026-11-09", past)]), null);
    let list = (await boris.get("/api/reminders")).json().reminders;
    expect(list.map((r: { source: string; text: string; remindAt: string }) => [r.source, r.text, r.remindAt])).toEqual([
      ["custom", "Relire le contrat", soon.toISOString()],
    ]);

    // A template's dates remind nobody; a reminder about the page itself stays.
    await writeContent(app.collab, app.db, page, doc([mention("m2", "2026-11-03", soon)]), null);
    expect((await boris.get("/api/reminders")).json().reminders).toHaveLength(2);
    await boris.patch(`/api/pages/${page}`, { template: true });
    list = (await boris.get("/api/reminders")).json().reminders;
    expect(list.map((r: { id: string }) => r.id)).toEqual([mine.id]);
  });

  it("can be added about a page one can only read, and are one's own", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    const aliceId = await alice.id();
    const page = await boris.createPage(ws, "Budget");
    // A page one can't read is as if it didn't exist.
    for (const pageId of [page, "no-such-page"]) expect((await custom(alice, pageId, "Relire", soon)).statusCode).toBe(404);
    await boris.put(`/api/pages/${page}/shares`, { userId: aliceId, role: "viewer" });
    const res = await custom(alice, page, "Relire le budget", soon);
    expect(res.statusCode, res.body).toBe(200);
    const mine = res.json().reminder;
    expect((await alice.get("/api/reminders")).json().reminders).toEqual([mine]);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([]);

    // Nobody else sees or changes it.
    expect((await boris.patch(`/api/reminders/${mine.id}`, { text: "Autre" })).statusCode).toBe(404);
    expect((await boris.post(`/api/reminders/${mine.id}/snooze`, { until: soon.toISOString() })).statusCode).toBe(404);
    expect((await boris.delete(`/api/reminders/${mine.id}`)).statusCode).toBe(404);
    expect((await boris.post(`/api/reminders/${mine.id}/dismiss`)).statusCode).toBe(404);

    // Its text changes alone; a new time starts it again.
    app.db.update(reminders).set({ notifiedAt: new Date(), snoozedUntil: soon }).where(eq(reminders.id, mine.id)).run();
    let patched = (await alice.patch(`/api/reminders/${mine.id}`, { text: "Relire le budget 2027" })).json().reminder;
    expect(patched).toMatchObject({ text: "Relire le budget 2027", remindAt: soon.toISOString(), snoozedUntil: soon.toISOString() });
    const later = new Date(soon.getTime() + 86400_000);
    patched = (await alice.patch(`/api/reminders/${mine.id}`, { date: "2026-11-06", remindAt: later.toISOString() })).json().reminder;
    expect(patched).toMatchObject({ text: "Relire le budget 2027", date: "2026-11-06", remindAt: later.toISOString(), snoozedUntil: null });
    expect(app.db.select().from(reminders).where(eq(reminders.id, mine.id)).get()!.notifiedAt).toBeNull();
    expect((await alice.patch(`/api/reminders/${mine.id}`, {})).statusCode).toBe(400);
    expect((await alice.patch(`/api/reminders/${mine.id}`, { date: "2026-13-01" })).statusCode).toBe(400);

    // A date's reminder follows its page: changed or removed there only.
    await writeContent(app.collab, app.db, page, doc([mention("d", "2026-11-02", soon, aliceId)]), null);
    const dated = (await alice.get("/api/reminders")).json().reminders.find((r: { source: string }) => r.source === "mention");
    const refused = await alice.patch(`/api/reminders/${dated.id}`, { text: "Autre" });
    expect([refused.statusCode, refused.json().error]).toEqual([409, "reminder_follows_page"]);
    expect((await alice.delete(`/api/reminders/${dated.id}`)).statusCode).toBe(409);

    // Without access to the page it is hidden and can't be changed, but can still be deleted.
    await boris.delete(`/api/pages/${page}/shares/${aliceId}`);
    expect((await alice.get("/api/reminders")).json().reminders).toEqual([]);
    expect((await alice.patch(`/api/reminders/${mine.id}`, { text: "Autre" })).statusCode).toBe(404);
    expect((await alice.post(`/api/reminders/${mine.id}/snooze`, { until: soon.toISOString() })).statusCode).toBe(404);
    expect((await alice.delete(`/api/reminders/${mine.id}`)).statusCode).toBe(200);
    expect(app.db.select().from(reminders).where(eq(reminders.id, mine.id)).get()).toBeUndefined();
    // Trashed pages too.
    const trashed = await boris.createPage(ws, "Ancien");
    await boris.delete(`/api/pages/${trashed}`);
    expect((await custom(boris, trashed, "Relire", soon)).statusCode).toBe(404);
  });

  it("without a page, puts a note in the inbox; guests must name a page", async () => {
    const empty = await custom(boris, undefined, "   ", soon);
    expect(empty.statusCode).toBe(400);
    const res = await custom(boris, undefined, "Rappeler le plombier", soon);
    expect(res.statusCode, res.body).toBe(200);
    const mine = res.json().reminder;
    expect(mine).toMatchObject({ source: "custom", pageTitle: "Rappeler le plombier", text: "Rappeler le plombier" });
    const inbox = (await boris.get("/api/inbox")).json();
    expect(inbox.items.map((i: { id: string }) => i.id)).toEqual([mine.pageId]);
    // Its push says when, rather than the title again.
    await boris.post("/api/reminders/push-subscriptions", SUB);
    app.db.update(reminders).set({ remindAt: past }).where(eq(reminders.id, mine.id)).run();
    await app.notifier.tick();
    expect(payloads()).toEqual([{ title: "Rappeler le plombier", body: "2026-11-05", url: `/page/${mine.pageId}`, tag: mine.id }]);

    const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
    const shared = await boris.createPage(team, "Projet client");
    const secret = await boris.createPage(team, "Budget interne");
    const invited = await boris.post(`/api/pages/${shared}/guests`, { email: "gina@dehors.fr", role: "viewer" });
    expect(invited.statusCode, invited.body).toBe(200);
    const gina = new Client(app);
    const token = invited.json().url.split("/invite/")[1];
    const accepted = await gina.post(`/api/invitations/${token}/accept`, { name: "Gina", email: "gina@dehors.fr", password: "gina-password", locale: "fr" });
    expect(accepted.json().user.role).toBe("guest");
    const noPage = await custom(gina, undefined, "Relire", soon);
    expect([noPage.statusCode, noPage.json().error]).toEqual([403, "guest_forbidden"]);
    expect((await custom(gina, secret, "Relire", soon)).statusCode).toBe(404);
    expect((await custom(gina, shared, "Relire", soon)).statusCode).toBe(200);
    expect((await gina.get("/api/reminders")).json().reminders).toHaveLength(1);
  });

  it("are limited in number and in pace", async () => {
    const page = await boris.createPage(ws, "Factures");
    const values = Array.from({ length: CUSTOM_REMINDERS_MAX }, (_, i) => ({
      id: `r${i}`,
      pageId: page,
      mentionId: `custom:${i}`,
      userId: borisId,
      source: "custom" as const,
      date: "2026-11-05",
      remindAt: soon,
    }));
    app.db.insert(reminders).values(values).run();
    const full = await custom(boris, page, "Encore un", soon);
    expect([full.statusCode, full.json().error]).toEqual([409, "too_many_reminders"]);
    // Done ones don't count.
    expect((await boris.post("/api/reminders/r0/dismiss")).statusCode).toBe(200);
    expect((await custom(boris, page, "Encore un", soon)).statusCode).toBe(200);

    app.db.delete(reminders).run();
    // Two so far this minute (the refused one counts too); 30 a minute.
    for (let i = 2; i < 30; i++) expect((await custom(boris, page, `Rappel ${i}`, soon)).statusCode).toBe(200);
    expect((await custom(boris, page, "Un de trop", soon)).statusCode).toBe(429);
  });
});

describe("later", () => {
  it("puts a reminder off, and a save of its page keeps it so", async () => {
    await boris.post("/api/reminders/push-subscriptions", SUB);
    const page = await boris.createPage(ws, "Factures");
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Payer le loyer " }, mention("p", "2026-11-01", past)]), null);
    await app.notifier.tick();
    expect(sent).toHaveLength(1);
    const [due] = (await boris.get("/api/reminders")).json().reminders;
    expect(due).toMatchObject({ due: true, snoozedUntil: null });
    await boris.post(`/api/reminders/${due.id}/dismiss`);

    // In the past, or more than a year ahead: refused.
    for (const until of [past, new Date(Date.now() + 367 * 86400_000)]) {
      const res = await boris.post(`/api/reminders/${due.id}/snooze`, { until: until.toISOString() });
      expect([res.statusCode, res.json().error]).toEqual([400, "invalid_input"]);
    }
    expect((await boris.post(`/api/reminders/${due.id}/snooze`, { until: "demain" })).statusCode).toBe(400);
    const until = new Date(Date.now() + 2 * 3600_000);
    const snoozed = (await boris.post(`/api/reminders/${due.id}/snooze`, { until: until.toISOString() })).json().reminder;
    // Done or sent, it comes back for then.
    expect(snoozed).toMatchObject({ id: due.id, source: "mention", snoozedUntil: until.toISOString(), due: false });
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([snoozed]);

    // The page is saved, its text changed but not the date: still put off.
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Payer le loyer de novembre " }, mention("p", "2026-11-01", past)]), null);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([{ ...snoozed, text: "Payer le loyer de novembre" }]);
    await app.notifier.tick();
    expect(sent).toHaveLength(1);

    // Its time comes: sent once.
    await app.notifier.tick(new Date(until.getTime() + 60_000));
    await app.notifier.tick(new Date(until.getTime() + 90_000));
    expect(payloads()).toEqual([
      expect.objectContaining({ body: "Payer le loyer", tag: due.id }),
      expect.objectContaining({ body: "Payer le loyer de novembre", tag: due.id }),
    ]);

    // A new date in the page ends the "Later".
    await writeContent(app.collab, app.db, page, doc([mention("p", "2026-11-02", soon)]), null);
    expect((await boris.get("/api/reminders")).json().reminders).toEqual([expect.objectContaining({ id: due.id, snoozedUntil: null, due: false })]);
  });
});

describe("delivery", () => {
  it("sums up the reminders missed while the server was stopped in one notification", async () => {
    await boris.put("/api/admin/mail", SMTP);
    await boris.post("/api/reminders/push-subscriptions", SUB);
    const page = await boris.createPage(ws, "Factures");
    const texts = ["Payer le loyer", "Appeler la banque", "Résilier l'abonnement", "Envoyer le dossier"];
    for (const [i, text] of texts.entries()) await custom(boris, page, text, new Date(Date.now() - (50 - i) * 3600_000));
    const moved = (await custom(boris, page, "Relancer le client", soon)).json().reminder;
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Rendre les clés " }, mention("m", "2026-11-02", soon)]), null);
    // They were set before their time.
    app.db.update(reminders).set({ createdAt: new Date(Date.now() - 3 * 86400_000) }).run();
    // Moved since to a time long past, by hand or in the page: not missed, only listed.
    const longAgo = new Date(Date.now() - 2 * 86400_000).toISOString();
    expect((await boris.patch(`/api/reminders/${moved.id}`, { remindAt: longAgo })).statusCode).toBe(200);
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Rendre les clés " }, mention("m", "2026-11-02", new Date(longAgo))]), null);
    // One set on a time already long past is only listed; one a few hours late is sent as usual.
    await custom(boris, page, "Déjà passé", new Date(Date.now() - 2 * 86400_000));
    await custom(boris, page, "Arroser les plantes", new Date(Date.now() - 3 * 3600_000));
    await app.notifier.tick();
    await app.notifier.tick();
    await app.mailer.idle();
    expect(payloads()).toEqual([
      expect.objectContaining({ title: "Factures", body: "Arroser les plantes" }),
      {
        title: "4 rappels n'ont pas été envoyés à temps",
        body: "Payer le loyer · Appeler la banque · Résilier l'abonnement …",
        url: "/reminders",
        tag: "late-reminders",
      },
    ]);
    expect(mails.map((m) => m.subject)).toEqual(["Factures", "4 rappels n'ont pas été envoyés à temps"]);
    // They stay listed, as due.
    const list = (await boris.get("/api/reminders")).json().reminders;
    expect(list).toHaveLength(8);
    expect(list.every((r: { due: boolean }) => r.due)).toBe(true);
  });

  it("leaves alone what changed while an earlier push waited on the network", async () => {
    await boris.post("/api/reminders/push-subscriptions", SUB);
    const page = await boris.createPage(ws, "Factures");
    await custom(boris, page, "Payer le loyer", new Date(Date.now() - 3 * 60_000));
    const putOff = (await custom(boris, page, "Appeler la banque", new Date(Date.now() - 2 * 60_000))).json().reminder;
    const deleted = (await custom(boris, page, "Résilier l'abonnement", new Date(Date.now() - 90_000))).json().reminder;
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Envoyer le dossier " }, mention("m", "2026-11-02", past)]), null);
    let release!: () => void;
    hold = new Promise((resolve) => (release = resolve));
    const ticking = app.notifier.tick();
    await vi.waitFor(() => expect(tries).toBe(1));

    // Meanwhile one is put off, one deleted, and the date in the page moves to a later time.
    const until = new Date(Date.now() + 2 * 3600_000);
    expect((await boris.post(`/api/reminders/${putOff.id}/snooze`, { until: until.toISOString() })).statusCode).toBe(200);
    expect((await boris.delete(`/api/reminders/${deleted.id}`)).statusCode).toBe(200);
    await writeContent(app.collab, app.db, page, doc([{ type: "text", text: "Envoyer le dossier " }, mention("m", "2026-11-02", soon)]), null);
    release();
    await ticking;
    expect(payloads().map((p) => p.body)).toEqual(["Payer le loyer"]);
    expect(app.db.select().from(reminders).where(eq(reminders.id, putOff.id)).get()).toMatchObject({ notifiedAt: null, snoozedUntil: until });

    // Each one goes off at its new time.
    await app.notifier.tick(new Date(until.getTime() + 60_000));
    expect(payloads().map((p) => p.body)).toEqual(["Payer le loyer", "Appeler la banque", "Envoyer le dossier"]);
  });

  it("tries a device again, that device alone, and never e-mails twice", async () => {
    await boris.put("/api/admin/mail", SMTP);
    await boris.post("/api/reminders/push-subscriptions", SUB);
    const page = await boris.createPage(ws, "Factures");
    failWith = 500;
    await custom(boris, page, "Payer le loyer", past);
    await app.notifier.tick();
    await app.mailer.idle();
    expect([tries, sent.length, mails.length]).toEqual([1, 0, 1]);
    failWith = null;
    await app.notifier.tick(new Date(Date.now() + 30_000));
    expect(tries).toBe(1);
    await app.notifier.tick(new Date(Date.now() + 61_000));
    await app.notifier.tick(new Date(Date.now() + 5 * 60_000));
    await app.mailer.idle();
    expect([tries, sent.length, mails.length]).toEqual([2, 1, 1]);
    expect(payloads()[0]).toMatchObject({ body: "Payer le loyer" });

    // Three more tries in ten minutes, then it is dropped.
    failWith = 500;
    tries = 0;
    await custom(boris, page, "Appeler la banque", past);
    for (const minutes of [0, 1.1, 2, 4.1, 10.1, 20]) await app.notifier.tick(new Date(Date.now() + minutes * 60_000));
    expect(tries).toBe(4);

    // A device that went to someone else meanwhile doesn't get it.
    tries = 0;
    await custom(boris, page, "Envoyer le dossier", past);
    await app.notifier.tick();
    expect(tries).toBe(1);
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "motdepasse-alice" });
    await alice.post("/api/reminders/push-subscriptions", SUB);
    failWith = null;
    await app.notifier.tick(new Date(Date.now() + 2 * 60_000));
    expect([tries, sent.length]).toEqual([1, 1]);
  });

  it("waits while the clock is behind the last reminder sent, and says so once", async () => {
    const warn = vi.spyOn(app.log, "warn");
    await boris.post("/api/reminders/push-subscriptions", SUB);
    const page = await boris.createPage(ws, "Factures");
    await custom(boris, page, "Payer le loyer", past);
    await app.notifier.tick();
    expect(sent).toHaveLength(1);

    await custom(boris, page, "Appeler la banque", new Date(Date.now() - 30 * 60_000));
    const behind = new Date(Date.now() - 15 * 60_000);
    await app.notifier.tick(behind);
    await app.notifier.tick(behind);
    expect(sent).toHaveLength(1);
    const said = (text: string) => warn.mock.calls.filter(([, msg]) => String(msg).includes(text)).length;
    expect(said("reminders wait")).toBe(1);

    // Not for ever: past half an hour, the time stored was the wrong one, and it is set back.
    const steady = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(steady + 31 * 60_000);
    try {
      await app.notifier.tick(behind);
    } finally {
      clock.mockRestore();
    }
    expect(payloads().map((p) => p.body)).toEqual(["Payer le loyer", "Appeler la banque"]);
    expect([said("reminders wait"), said("reminders go on")]).toEqual([1, 1]);
    expect(app.db.select().from(reminders).all().map((r) => r.notifiedAt)).toEqual([behind, behind]);
  });

  it("after a restart, waits for the clock to pass the last reminder sent, but not again once it gave up", async () => {
    await boris.post("/api/reminders/push-subscriptions", SUB);
    const page = await boris.createPage(ws, "Factures");
    // Sent before the restart, by a clock that was then an hour ahead of this one.
    const before = (await custom(boris, page, "Déjà envoyé", past)).json().reminder;
    app.db.update(reminders).set({ notifiedAt: soon }).where(eq(reminders.id, before.id)).run();
    await custom(boris, page, "Payer le loyer", past);
    await app.notifier.tick();
    expect(sent).toHaveLength(0);
    await app.notifier.tick(new Date(soon.getTime() - 5 * 60_000));
    expect(payloads().map((p) => p.body)).toEqual(["Payer le loyer"]);

    // Sent by a clock that was a year ahead: past half an hour, that time is set back, and the next start doesn't wait.
    app.db.update(reminders).set({ notifiedAt: new Date(Date.now() + 365 * 86400_000) }).where(eq(reminders.id, before.id)).run();
    const start = () =>
      createNotifier(app.db, {
        dataDir: "",
        appUrl: "http://localhost:3000",
        log: app.log,
        send: async (sub, payload) => void sent.push({ endpoint: sub.endpoint, payload }),
      });
    let notifier = start();
    try {
      await custom(boris, page, "Appeler la banque", past);
      await notifier.tick();
      expect(sent).toHaveLength(1);
      const steady = performance.now();
      const clock = vi.spyOn(performance, "now").mockReturnValue(steady + 31 * 60_000);
      try {
        await notifier.tick();
      } finally {
        clock.mockRestore();
      }
      expect(payloads().map((p) => p.body)).toEqual(["Payer le loyer", "Appeler la banque"]);
    } finally {
      notifier.stop();
    }
    expect(app.db.select().from(reminders).all().every((r) => r.notifiedAt && r.notifiedAt.getTime() <= Date.now())).toBe(true);
    notifier = start();
    try {
      await custom(boris, page, "Envoyer le dossier", past);
      await notifier.tick();
      expect(payloads().map((p) => p.body)).toEqual(["Payer le loyer", "Appeler la banque", "Envoyer le dossier"]);
    } finally {
      notifier.stop();
    }
  });
});

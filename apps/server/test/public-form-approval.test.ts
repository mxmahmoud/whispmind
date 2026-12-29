import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { tIn } from "@whispmind/shared";
import { buildApp } from "../src/app.js";
import { publicFormFills } from "../src/buttons.js";
import { pageMentions, publicForms } from "../src/db/schema.js";
import { decideOlderForms } from "../src/routes/buttons.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A button's public form runs with the rights of whoever published it, so it runs what that person approved: a copy, which
// nobody else's change to the button reaches.

let app: FastifyInstance;
let boris: Client;
let alice: Client;
let aliceId: string;
let ws: string;
let page: string;
let token: string;
let open: Db;
let secret: Db;

interface Db {
  id: string;
  title: string;
}

const NOW = "2026-11-02T08:30";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const questions = { title: "Opinion", fields: [{ id: "f1", label: "Note", type: "text", required: true }] };
const adding = (db: Db) => ({ type: "add_row", databaseId: db.id, values: { [db.title]: "{{form.Note}}" } });
const config = (db: Db, over: object = {}) => ({ label: "Send", form: questions, steps: [adding(db)], ...over });
const doc = (button: object) => ({ type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config: button } }] });
const write = async (c: Client, button: object, id = page) => void ok(await c.put(`/api/pages/${id}/content`, { content: doc(button) }));

async function makeDb(c: Client, workspaceId: string, title: string): Promise<Db> {
  const d = ok(await c.post("/api/databases", { workspaceId, parentId: null, title })).json().database;
  return { id: d.id, title: d.properties.find((p: { type: string }) => p.type === "title").id };
}
const rowsOf = async (db: Db, c = boris) => (ok(await c.post(`/api/databases/${db.id}/query`, {})).json().rows as { title: string }[]).map((r) => r.title).sort();
const share = async (id: string, role = "editor") => void ok(await boris.put(`/api/pages/${id}/shares`, { userId: aliceId, role }));

const submit = (note: string, to = token) => new Client(app).post(`/api/forms/${to}`, { now: NOW, form: { f1: note } });
const put = (c: Client, body: object = {}, id = page) => c.put("/api/buttons/public-link", { pageId: id, blockId: "btn-1", ...body });
const seenBy = async (c: Client, id = page) => ok(await c.get(`/api/buttons/public-link?pageId=${id}&blockId=btn-1`)).json();

const noticesOf = async (c: Client) => (ok(await c.get("/api/comments/notifications")).json().notifications as { kind: string; title: string; excerpt: string; pageId: string }[]).filter((n) => n.kind === "system");

async function guestOn(id: string): Promise<Client> {
  const url = ok(await boris.post(`/api/pages/${id}/guests`, { email: "gina@outside.example", role: "editor" })).json().url as string;
  const gina = new Client(app);
  ok(await gina.post(`/api/invitations/${url.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@outside.example", password: "gina-password" }));
  return gina;
}

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
  aliceId = await alice.id();
  ws = await boris.personalWorkspace();
  [open, secret] = [await makeDb(boris, ws, "Opinions"), await makeDb(boris, ws, "Private books")];
  page = await boris.createPage(ws, "Form");
  await write(boris, config(open));
  token = ok(await put(boris)).json().link.token;
  await share(page);
});
afterEach(() => app.close());

describe("a button's public form", () => {
  it("goes on as published when somebody else changes the button, and says so to those who may edit it", async () => {
    expect(await seenBy(boris)).toMatchObject({ link: { token }, mine: true, author: "Boris", changed: false, closed: false });
    expect((await alice.get(`/api/databases/${secret.id}`)).statusCode).toBe(404);
    await write(alice, config(secret, { label: "Other", form: { ...questions, title: "Another" } }));
    ok(await submit("hello"));
    expect([await rowsOf(open), await rowsOf(secret)]).toEqual([["hello"], []]);
    expect(ok(await new Client(app).get(`/api/forms/${token}`)).json()).toMatchObject({ title: "Opinion", submitLabel: "Send" });
    expect(await seenBy(boris)).toMatchObject({ mine: true, changed: true, closed: false });
    expect(await seenBy(alice)).toMatchObject({ mine: false, author: "Boris", changed: true, closed: false });
  });

  it("isn't reached either with an API token that ends at the form's space", async () => {
    const team = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const there = await boris.createPage(team, "Form");
    const here = await makeDb(boris, team, "Opinions here");
    await write(boris, config(here), there);
    const link = ok(await put(boris, {}, there)).json().link.token as string;
    const bearer = ok(await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly: false, expiresInDays: null })).json().token as string;
    const headers = { authorization: `Bearer ${bearer}` };
    const other = await makeDb(boris, team, "Others here");
    const written = (db: Db) => app.inject({ method: "PUT", url: `/api/pages/${there}/content`, payload: { content: doc(config(db)) }, headers });
    expect((await written(secret)).json().error).toBe("button_out_of_scope");
    // Nor by steps that the token may write.
    ok(await written(other));
    ok(await submit("hello", link));
    expect([await rowsOf(here), await rowsOf(other), await rowsOf(secret)]).toEqual([["hello"], [], []]);
    const publish = await app.inject({ method: "PUT", url: "/api/buttons/public-link", payload: { pageId: there, blockId: "btn-1", config: config(secret) }, headers });
    expect(publish.statusCode).toBe(403);
  });

  it("runs its author's new steps once they publish them: those they saw, not what the page holds", async () => {
    await write(boris, config(secret));
    // A tab from before the update saves without a word about the form: it goes on, and says that the button changed.
    ok(await submit("before"));
    expect(await seenBy(boris)).toMatchObject({ changed: true });
    // Saving goes on from what was published. Had somebody else changed the button before, their change would be published with his.
    const saved = await put(boris, { config: config(secret, { label: "Mine" }), after: config(secret) });
    expect([saved.statusCode, saved.json().error]).toEqual([409, "form_changed"]);
    const answer = ok(await put(boris, { config: config(secret), after: config(open) })).json();
    expect(answer).toMatchObject({ link: { token }, mine: true, changed: false, closed: false });
    ok(await submit("after"));
    expect([await rowsOf(open), await rowsOf(secret)]).toEqual([["before"], ["after"]]);

    // Somebody changes them again a moment before he presses: only what he saw is published.
    await write(alice, config(secret));
    ok(await put(boris, { config: config(open) }));
    ok(await submit("seen"));
    expect([await rowsOf(open), await rowsOf(secret)]).toEqual([["before", "seen"], ["after"]]);
    expect(await seenBy(boris)).toMatchObject({ changed: true });
  });

  it("is taken over only on purpose, and then runs with the rights of whoever did", async () => {
    await write(alice, config(secret));
    // Saving the button never does.
    const saved = await put(alice, { config: config(secret), after: config(open) });
    expect([saved.statusCode, saved.json().error]).toEqual([403, "not_form_author"]);
    ok(await submit("first"));
    expect(await rowsOf(open)).toEqual(["first"]);

    expect(ok(await put(alice, { config: config(secret) })).json()).toMatchObject({ link: { token }, mine: true, author: "Alice" });
    expect((await submit("second")).statusCode).not.toBe(200);
    expect(await rowsOf(secret)).toEqual([]);
    expect(await seenBy(boris)).toMatchObject({ mine: false, author: "Alice" });
    const log = ok(await boris.get("/api/admin/audit?limit=5")).json().events as { action: string; actor: { name: string } | null; details: object }[];
    expect(log.find((e) => e.action === "form.public_link_changed")).toMatchObject({ details: { published: true } });
  });

  it("isn't made again by saving the button after somebody took the link away", async () => {
    ok(await put(boris, { password: "club-1234" }));
    ok(await alice.request("DELETE", "/api/buttons/public-link", { pageId: page, blockId: "btn-1" }));
    // His settings were open before that.
    expect(ok(await put(boris, { config: config(secret), after: config(open) })).json()).toEqual({ link: null });
    expect(await seenBy(boris)).toEqual({ link: null });
    expect((await submit("x")).statusCode).toBe(404);
    // Asked for, it is, at an address of its own.
    const made = ok(await put(boris, { config: config(open) })).json().link;
    expect(made).toMatchObject({ hasPassword: false });
    expect(made.token).not.toBe(token);
  });

  it("isn't made again either by a change of the link that is no longer there, and that of another link changes nothing", async () => {
    ok(await alice.request("DELETE", "/api/buttons/public-link", { pageId: page, blockId: "btn-1" }));
    // His settings still show the link.
    for (const change of [{ password: "club-1234" }, { expiresAt: "2099-01-01T00:00:00.000Z" }, { config: config(open) }])
      expect(ok(await put(boris, { token, ...change })).json()).toEqual({ link: null });
    expect(await seenBy(boris)).toEqual({ link: null });
    const made = ok(await put(alice, { config: config(open) })).json().link.token as string;
    expect(ok(await put(boris, { token, config: config(secret) })).json()).toMatchObject({ link: { token: made, hasPassword: false }, mine: false, author: "Alice" });
    expect(await seenBy(alice)).toMatchObject({ link: { token: made }, mine: true, changed: false });
    // With the link that is there, it is changed as before.
    expect(ok(await put(alice, { token: made, password: "club-1234" })).json()).toMatchObject({ link: { token: made, hasPassword: true } });
  });

  it("tells its author when somebody else takes it over, and the activity log says so", async () => {
    const taken = () => noticesOf(boris).then((all) => all.map((n) => [n.title, n.pageId]));
    ok(await put(boris, { config: config(open, { label: "Mine" }) }));
    expect(await taken()).toEqual([]);
    ok(await boris.patch("/api/auth/me", { locale: "en" }));
    ok(await put(alice, { config: config(open) }));
    expect(await taken()).toEqual([[tIn("en", "button.formTakenTitle", { name: "Alice", title: "Opinion" }), page]]);
    // A new version of her own tells nobody.
    ok(await put(alice, { config: config(open, { label: "Hers" }) }));
    expect([(await taken()).length, await noticesOf(alice)]).toEqual([1, []]);
    const log = ok(await boris.get("/api/admin/audit?limit=10")).json().events as { action: string; details: { takenOver?: boolean; published?: boolean } }[];
    expect(log.filter((e) => e.action === "form.public_link_changed").map((e) => [e.details.published, e.details.takenOver])).toEqual([
      [true, undefined],
      [true, true],
      [true, undefined],
    ]);
  });

  it("has its password and its end changed by its author alone", async () => {
    ok(await put(boris, { password: "club-1234" }));
    for (const change of [{ password: null }, { expiresAt: null }, { password: "other-1234" }]) {
      const res = await put(alice, change);
      expect([res.statusCode, res.json().error]).toEqual([403, "not_form_author"]);
    }
    expect((await seenBy(boris)).link.hasPassword).toBe(true);
    // Without a change to make, she is told of the link there is, as before.
    expect(ok(await put(alice)).json()).toMatchObject({ link: { token }, mine: false });
  });

  it("ends with the button, or with all its questions", async () => {
    await write(alice, config(open, { form: null }));
    expect((await submit("x")).statusCode).toBe(404);
    await write(boris, config(open));
    ok(await submit("y"));
    ok(await alice.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "paragraph" }] } }));
    expect((await submit("x")).statusCode).toBe(404);
  });

  it("runs only while its author may edit the page", async () => {
    const team = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
    const member = (role: string) => boris.put(`/api/workspaces/${team}/members`, { userId: aliceId, role });
    ok(await member("editor"));
    const own = await makeDb(alice, await alice.personalWorkspace(), "Alice's own");
    const there = await alice.createPage(team, "Form");
    await write(alice, config(own), there);
    const link = ok(await put(alice, {}, there)).json().link.token as string;
    ok(await submit("while", link));
    ok(await member("viewer"));
    expect((await submit("after", link)).statusCode).toBe(404);
    expect((await new Client(app).get(`/api/forms/${link}`)).statusCode).toBe(404);
    expect(await rowsOf(own, alice)).toEqual(["while"]);
    expect(await seenBy(boris, there)).toMatchObject({ mine: false, author: "Alice", closed: true, changed: false });
    // Whoever may edit the page opens it again, in their own name: her database is out of reach then.
    ok(await put(boris, { config: config(open) }, there));
    ok(await submit("again", link));
    expect([await rowsOf(open), await rowsOf(own, alice)]).toEqual([["again"], ["while"]]);
  });

  it("counts a setting that a later version adds with a default as no change", async () => {
    app.db.update(publicForms).set({ approved: { form: questions, steps: [adding(open)], label: "Send" } as never }).where(eq(publicForms.token, token)).run();
    expect(await seenBy(boris)).toMatchObject({ changed: false, closed: false });
    ok(await submit("z"));
  });

  it("stays published when the button gets another position", async () => {
    // By its author, who saves it: what was published before had none.
    const placed = config(open, { layout: "tile" });
    await write(boris, placed);
    expect(ok(await put(boris, { config: placed, after: config(open) })).json()).toMatchObject({ link: { token }, mine: true, changed: false, closed: false });
    ok(await submit("tile"));
    // By somebody else, and by its author again, back on a line of its own.
    await write(alice, config(open, { layout: "inline" }));
    expect(await seenBy(boris)).toMatchObject({ mine: true, closed: false });
    ok(await submit("beside"));
    await write(boris, config(open));
    ok(await put(boris, { config: config(open), after: placed }));
    expect(await seenBy(boris)).toMatchObject({ changed: false, closed: false });
    ok(await submit("line"));
    expect(await rowsOf(open)).toEqual(["beside", "line", "tile"]);
  });

  it("tells which columns strangers fill in by what it runs, not by what the page holds", async () => {
    const fills = (db: Db) => publicFormFills(app, db.id, db.title);
    await write(alice, config(secret));
    expect([fills(open), fills(secret)]).toEqual([true, false]);
    // Also by way of the title of the row before.
    const passedOn = config(open, { steps: [adding(open), { type: "add_row", databaseId: secret.id, values: { [secret.title]: "{{ created.title }}" } }] });
    ok(await put(boris, { config: passedOn }));
    expect([fills(open), fills(secret)]).toEqual([true, true]);
  });
});

describe("guests and public forms", () => {
  it("may neither make, change nor remove a button's link, and aren't told whose rights it has", async () => {
    const gina = await guestOn(page);
    const link = { pageId: page, blockId: "btn-1" };
    for (const res of [await put(gina), await put(gina, { config: config(open) }), await gina.request("DELETE", "/api/buttons/public-link", link)])
      expect([res.statusCode, res.json().error]).toEqual([403, "guest_forbidden"]);
    expect(await seenBy(gina)).toMatchObject({ link: { token }, mine: false, author: null });
    ok(await submit("still there"));
  });

  it("may not publish a database's form, nor change or remove one", async () => {
    const gina = await guestOn(open.id);
    const made = await gina.put(`/api/databases/${open.id}/form`, {});
    expect([made.statusCode, made.json().error]).toEqual([403, "guest_forbidden"]);
    ok(await boris.put(`/api/databases/${open.id}/form`, {}));
    expect((await gina.put(`/api/databases/${open.id}/form`, { accepting: false })).statusCode).toBe(403);
    expect((await gina.request("DELETE", `/api/databases/${open.id}/form`)).statusCode).toBe(403);
    expect(ok(await gina.get(`/api/databases/${open.id}/form`)).json().form.accepting).toBe(true);
  });

  it("have the forms they made before closed, until a member publishes them", async () => {
    const form = ok(await boris.put(`/api/databases/${open.id}/form`, { password: null })).json().form;
    expect(form).toMatchObject({ stopped: false });
    const answer = () => new Client(app).post(`/api/database-forms/${form.token}`, { now: NOW, answers: { [open.title]: "answer" } });
    ok(await answer());
    ok(await submit("answer"));
    const gina = await guestOn(open.id);
    const ginaId = await gina.id();
    await share(open.id);
    app.db.$client.prepare("UPDATE database_forms SET user_id = ?").run(ginaId);
    app.db.$client.prepare("UPDATE public_forms SET user_id = ?").run(ginaId);

    expect([(await answer()).statusCode, (await submit("x")).statusCode]).toEqual([404, 404]);
    expect((await new Client(app).get(`/api/database-forms/${form.token}`)).statusCode).toBe(404);
    expect(ok(await alice.get(`/api/databases/${open.id}/form`)).json().form).toMatchObject({ token: form.token, stopped: true });
    expect(ok(await boris.get("/api/admin/database-forms")).json().forms).toMatchObject([{ accepting: false }]);
    // Saving a question doesn't make it hers.
    expect(ok(await alice.put(`/api/databases/${open.id}/form`, { accepting: true })).json().form.stopped).toBe(true);
    expect(ok(await alice.put(`/api/databases/${open.id}/form`, { publish: true })).json().form).toMatchObject({ token: form.token, stopped: false });
    ok(await answer());
    expect(await rowsOf(open)).toHaveLength(3);
  });
});

describe("a database's form", () => {
  it("says to visitors that it is closed once its author may not edit the database any more", async () => {
    await share(open.id);
    const { token: address } = ok(await alice.put(`/api/databases/${open.id}/form`, {})).json().form;
    const seen = async () => ok(await new Client(app).get(`/api/database-forms/${address}`)).json().accepting;
    const answer = () => new Client(app).post(`/api/database-forms/${address}`, { now: NOW, answers: { [open.title]: "answer" } });
    expect(await seen()).toBe(true);
    ok(await answer());
    ok(await boris.put(`/api/pages/${open.id}/shares`, { userId: await alice.id(), role: "viewer" }));
    expect((await answer()).json().error).toBe("form_closed");
    expect(await seen()).toBe(false);
  });
});

describe("links from before steps were approved", () => {
  const approved = () => app.db.select().from(publicForms).where(eq(publicForms.token, token)).get()!.approved;
  const older = () => app.db.update(publicForms).set({ approved: null }).where(eq(publicForms.token, token)).run();
  const notices = noticesOf;

  it("are approved once, when all who may edit the page may add those rows themselves", async () => {
    await share(open.id);
    older();
    expect((await submit("undecided")).statusCode).toBe(404);
    decideOlderForms(app);
    expect(approved()).toMatchObject({ label: "Send" });
    ok(await submit("y"));
    // What the page holds later is never taken for approved.
    await write(alice, config(secret));
    decideOlderForms(app);
    ok(await submit("z"));
    expect([(await rowsOf(open)).length, await rowsOf(secret), await notices(boris)]).toEqual([2, [], []]);
  });

  it("are closed else, and their author is told, once", async () => {
    older();
    decideOlderForms(app);
    expect(approved()).toBe(false);
    expect((await submit("x")).statusCode).toBe(404);
    expect(await seenBy(boris)).toMatchObject({ link: { token }, mine: true, closed: true, changed: false });
    const told = await notices(boris);
    expect(told).toMatchObject([{ pageId: page, title: expect.stringContaining("Opinion") }]);
    expect(await notices(alice)).toEqual([]);

    // Decided for good, whatever is shared since.
    await share(open.id);
    app.db.update(pageMentions).set({ readAt: new Date() }).where(and(eq(pageMentions.pageId, page), eq(pageMentions.kind, "system"))).run();
    decideOlderForms(app);
    expect(approved()).toBe(false);
    expect(await notices(boris)).toMatchObject([{ read: true }]);

    // Neither his password nor saving the button opens it: publishing does, with the address it had.
    ok(await put(boris, { password: null }));
    expect((await put(boris, { config: config(open), after: config(open) })).statusCode).toBe(409);
    expect((await submit("x")).statusCode).toBe(404);
    expect(ok(await put(boris, { config: config(open) })).json()).toMatchObject({ link: { token }, closed: false });
    ok(await submit("open again"));
  });

  it("are decided alike while their page is in the trash, from where it may come back", async () => {
    await share(open.id);
    older();
    ok(await boris.delete(`/api/pages/${page}`));
    decideOlderForms(app);
    expect((await submit("x")).statusCode).toBe(404);
    ok(await boris.post(`/api/pages/${page}/restore`));
    ok(await submit("back"));
  });

  it("are decided before the server answers anybody", async () => {
    const db = app.db;
    older();
    const again = await buildApp({ db, config: app.config });
    try {
      await again.ready();
      expect(approved()).toBe(false);
    } finally {
      await again.close();
    }
  });

  it("are told of to a guest as well, and never approved without a button", async () => {
    const gina = await guestOn(page);
    await share(open.id);
    ok(await boris.put(`/api/pages/${open.id}/shares`, { userId: await gina.id(), role: "editor" }));
    older();
    app.db.update(publicForms).set({ userId: await gina.id() }).run();
    decideOlderForms(app);
    expect((await submit("x")).statusCode).toBe(404);
    expect(await notices(gina)).toHaveLength(1);

    app.db.update(publicForms).set({ userId: await boris.id() }).run();
    older();
    ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "paragraph" }] } }));
    decideOlderForms(app);
    expect(approved()).toBe(false);
    await write(alice, config(secret));
    decideOlderForms(app);
    expect((await submit("x")).statusCode).toBe(404);
    expect([await rowsOf(secret), await notices(boris)]).toEqual([[], []]);
  });
});

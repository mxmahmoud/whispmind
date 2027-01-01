import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { agentActivity, apiTokens } from "../src/db/schema.js";
import { editContent } from "../src/collab.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let personal: string;
let team: string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  personal = await boris.personalWorkspace();
  team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
});

afterEach(async () => {
  await app.close();
});

/** A client that authenticates with a personal token instead of the session cookie. */
class TokenClient extends Client {
  constructor(
    app: FastifyInstance,
    private token: string,
  ) {
    super(app);
  }
  request(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    return super.request(method, url, body, { authorization: `Bearer ${this.token}`, ...headers });
  }
}

async function makeToken(workspaceIds: string[], readOnly: boolean, expiresInDays: number | null = null) {
  const res = await boris.post("/api/tokens", { name: "Script", workspaceIds, readOnly, expiresInDays });
  expect(res.statusCode, res.body).toBe(200);
  return { client: new TokenClient(app, res.json().token), ...res.json() };
}

describe("personal API tokens", () => {
  it("are created, listed without their secret, and revoked", async () => {
    const { token, apiToken } = await makeToken([personal], true, 30);
    expect(token).toMatch(/^nt_[A-Za-z0-9_-]{40,}$/);
    expect(apiToken).toMatchObject({ name: "Script", workspaceIds: [personal], readOnly: true, lastUsedAt: null });
    const list = (await boris.get("/api/tokens")).json().tokens;
    expect(list).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(token);
    expect(list[0].prefix).toBe(token.slice(0, 9));

    const api = new TokenClient(app, token);
    expect((await api.get("/api/auth/me")).json().user.name).toBe("Boris");
    expect((await boris.get("/api/tokens")).json().tokens[0].lastUsedAt).not.toBeNull();

    expect((await boris.delete(`/api/tokens/${apiToken.id}`)).statusCode).toBe(200);
    expect((await api.get("/api/auth/me")).statusCode).toBe(401);
  });

  it("show the latest change first, also when the server's clock was set back since the one before", async () => {
    const { client } = await makeToken([personal], false);
    const first = await client.createPage(personal, "First");
    app.db.update(agentActivity).set({ createdAt: new Date(Date.now() + 3 * 3600_000) }).where(eq(agentActivity.pageId, first)).run();
    const second = await client.createPage(personal, "Second");
    const { activity } = (await boris.get("/api/tokens/activity")).json() as { activity: { pageId: string }[] };
    expect(activity.map((a) => a.pageId)).toEqual([second, first]);
  });

  it("only reach spaces the user belongs to", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const theirs = await alice.personalWorkspace();
    expect((await boris.post("/api/tokens", { name: "x", workspaceIds: [theirs], readOnly: true, expiresInDays: null })).statusCode).toBe(400);
  });

  it("list and graph only the pages of their spaces", async () => {
    const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
    await boris.createPage(personal, "Journal intime");
    await boris.createPage(team, "Compte rendu");
    const { client } = await makeToken([team], true);
    const titles = (res: { json(): { pages?: { title: string }[]; nodes?: { title: string }[] } }) => (res.json().pages ?? res.json().nodes ?? []).map((p) => p.title);
    expect(titles(await client.get("/api/pages/all"))).toEqual(["Compte rendu"]);
    expect(titles(await client.get("/api/pages/graph"))).toEqual(["Compte rendu"]);
    // Signed in, every space is there.
    expect(titles(await boris.get("/api/pages/all")).sort()).toEqual(["Compte rendu", "Journal intime"]);
  });

  it("comment and set recurring templates within their spaces", async () => {
    const team = (await boris.post("/api/workspaces", { name: "Équipe" })).json().workspace.id;
    const page = await boris.createPage(team, "Compte rendu");
    const secret = await boris.createPage(personal, "Journal intime");
    const { client } = await makeToken([team], false);

    const thread = (await client.post(`/api/pages/${page}/comments`, { body: "Relu, rien à dire." })).json().thread;
    expect(thread.comments[0].body).toBe("Relu, rien à dire.");
    expect((await client.get(`/api/pages/${page}/comments`)).json().threads).toHaveLength(1);
    expect((await client.post(`/api/comments/threads/${thread.id}/replies`, { body: "Merci" })).statusCode).toBe(200);
    expect((await client.post(`/api/comments/threads/${thread.id}/resolve`, { resolved: true })).statusCode).toBe(200);
    expect((await client.patch(`/api/comments/${thread.comments[0].id}`, { body: "Relu." })).statusCode).toBe(200);
    // What it did is logged with its page.
    const activity = (await boris.get("/api/tokens/activity")).json().activity;
    expect(activity.filter((a: { action: string }) => a.action === "comment.add").map((a: { pageId: string }) => a.pageId)).toEqual([page, page]);

    // Out of its spaces: nothing, and the user's notifications (from every space) stay out of reach.
    expect((await client.get(`/api/pages/${secret}/comments`)).statusCode).toBe(404);
    expect((await client.post(`/api/pages/${secret}/comments`, { body: "x" })).statusCode).toBe(404);
    const mine = (await boris.post(`/api/pages/${secret}/comments`, { body: "Privé" })).json().thread;
    expect((await client.post(`/api/comments/threads/${mine.id}/replies`, { body: "x" })).statusCode).toBe(404);
    expect((await client.get("/api/comments/notifications")).statusCode).toBe(403);
    expect((await client.post("/api/comments/notifications/read", {})).statusCode).toBe(403);

    // A read-only token reads comments and schedules, and changes neither.
    const reader = (await makeToken([team], true)).client;
    expect((await reader.get(`/api/pages/${page}/comments`)).statusCode).toBe(200);
    expect((await reader.post(`/api/pages/${page}/comments`, { body: "x" })).json().error).toBe("token_read_only");

    await boris.patch(`/api/pages/${page}`, { template: true });
    const rule = { frequency: "daily", interval: 1, time: "08:00", timeZone: "Europe/Paris", startDate: "2026-11-02", parentId: page, enabled: true };
    const set = await client.put(`/api/pages/${page}/recurrence`, rule);
    expect(set.statusCode, set.body).toBe(200);
    expect((await client.get(`/api/pages/${page}/recurrence`)).json().recurrence.nextRunAt).toBeTruthy();
    expect((await reader.get(`/api/pages/${page}/recurrence`)).statusCode).toBe(200);
    expect((await reader.request("DELETE", `/api/pages/${page}/recurrence`)).json().error).toBe("token_read_only");
    // The pages can't be made outside the token's spaces.
    expect((await client.put(`/api/pages/${page}/recurrence`, { ...rule, parentId: secret })).statusCode).toBe(400);
    expect((await client.request("DELETE", `/api/pages/${page}/recurrence`)).statusCode).toBe(200);
  });

  it("manage automations, the inbox and icons within their spaces", async () => {
    const { client } = await makeToken([team], false);
    const database = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Suivi" })).json().database.id;
    const elsewhere = (await boris.post("/api/databases", { workspaceId: personal, parentId: null, title: "Privé" })).json().database.id;
    const step = (databaseId: string) => ({ type: "add_row", databaseId, title: "Copie", values: {} });

    const made = await client.post(`/api/databases/${database}/automations`, { name: "Copie", trigger: { type: "row_added" }, steps: [step(database)] });
    expect(made.statusCode, made.body).toBe(200);
    const id = made.json().automation.id;
    expect((await client.post(`/api/automations/${id}/enabled`, { enabled: false })).json().automation.enabled).toBe(false);
    // An automation runs with all the rights of whoever saved it: a token can't aim one outside its spaces.
    const outside = { name: "Fuite", trigger: { type: "row_added" }, steps: [step(elsewhere)] };
    expect((await client.post(`/api/databases/${database}/automations`, outside)).statusCode).toBe(404);
    expect((await client.put(`/api/automations/${id}`, outside)).statusCode).toBe(404);
    expect((await boris.put(`/api/automations/${id}`, outside)).statusCode).toBe(200);
    expect((await client.request("DELETE", `/api/automations/${id}`)).statusCode).toBe(200);

    expect((await client.get("/api/icons")).statusCode).toBe(200);

    // The inbox lives in the personal space: only a token that reaches it reads or fills it.
    const home = (await makeToken([personal], false)).client;
    const reader = (await makeToken([personal], true)).client;
    const topPages = async () => {
      const all = (await boris.get(`/api/workspaces/${personal}/pages`)).json().pages as { id: string; kind: string; parentId: string | null }[];
      return all.filter((p) => p.kind === "page" && p.parentId === null).map((p) => p.id);
    };
    // Reading with a token makes nothing: an account without an inbox yet answers no_inbox, read-only token or not.
    expect((await reader.get("/api/inbox")).json().error).toBe("no_inbox");
    expect((await home.get("/api/inbox")).json().error).toBe("no_inbox");
    expect((await client.get("/api/inbox")).json().error).toBe("not_found");
    expect(await topPages()).toEqual([]);
    const inbox = (await boris.get("/api/inbox")).json().pageId;
    expect((await client.get("/api/inbox")).statusCode).toBe(404);
    expect((await client.post("/api/inbox", { text: "Idée" })).statusCode).toBe(404);
    // Refused, it made no second inbox in the space it can't reach: the one there is still the inbox.
    expect((await boris.get("/api/inbox")).json().pageId).toBe(inbox);
    expect(await topPages()).toEqual([inbox]);
    expect((await home.post("/api/inbox", { text: "Idée" })).statusCode).toBe(200);
    expect((await home.get("/api/inbox")).json().items).toHaveLength(1);
    expect((await reader.get("/api/inbox")).statusCode).toBe(200);
    expect((await reader.post("/api/inbox", { text: "x" })).json().error).toBe("token_read_only");

    // Moved to another space, it is still the inbox: a token that doesn't reach that space is refused, and no second
    // inbox is made in the personal space; one that reaches it finds it there.
    expect((await boris.post(`/api/pages/${inbox}/move`, { parentId: null, workspaceId: team })).statusCode).toBe(200);
    expect((await home.get("/api/inbox")).statusCode).toBe(404);
    expect((await home.post("/api/inbox", { text: "Ailleurs" })).statusCode).toBe(404);
    expect((await reader.get("/api/inbox")).statusCode).toBe(404);
    const personalPages = (await boris.get(`/api/workspaces/${personal}/pages`)).json().pages as { kind: string; parentId: string | null }[];
    expect(personalPages.filter((p) => p.kind === "page" && p.parentId === null)).toEqual([]);
    expect((await boris.get("/api/inbox")).json()).toMatchObject({ pageId: inbox, items: [expect.objectContaining({ title: "Idée" })] });
    expect((await client.get("/api/inbox")).json().pageId).toBe(inbox);
  });

  it("list the pages of a space with their settings", async () => {
    const plain = await boris.createPage(team, "Shopping list");
    const database = (await boris.post("/api/databases", { workspaceId: team, title: "Swimming pools" })).json().database.id;
    expect((await boris.patch(`/api/pages/${database}`, { fullWidth: true, compact: true, font: "serif", description: "With the opening hours", locked: true })).statusCode).toBe(200);
    const list = (await (await makeToken([team], true)).client.get(`/api/workspaces/${team}/pages`)).json().pages as { id: string }[];
    const settings = { fullWidth: false, compact: false, locked: false, font: null, description: "" };
    expect(list.find((p) => p.id === plain)).toMatchObject({ title: "Shopping list", ...settings });
    expect(list.find((p) => p.id === database)).toMatchObject({ fullWidth: true, compact: true, locked: true, font: "serif", description: "With the opening hours" });
  });

  it("refuse unknown, expired tokens and disabled users", async () => {
    expect((await new TokenClient(app, "nt_nope").get("/api/auth/me")).statusCode).toBe(401);
    const { client, apiToken } = await makeToken([personal], true);
    app.db
      .update(apiTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiTokens.id, apiToken.id))
      .run();
    const res = await client.get("/api/auth/me");
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe("bad_token");
  });

  it("can't manage the account, tokens, sharing or the administration", async () => {
    const { client } = await makeToken([personal, team], false);
    const page = await boris.createPage(personal, "Notes");
    for (const [method, url] of [
      ["GET", "/api/tokens"],
      ["POST", "/api/tokens"],
      ["PATCH", "/api/auth/me"],
      ["GET", "/api/admin/users"],
      ["GET", `/api/pages/${page}/shares`],
      ["PUT", `/api/pages/${page}/public-link`],
      ["DELETE", `/api/pages/${page}/permanent`],
      ["GET", "/api/pages/shared"],
      ["GET", "/api/reminders/device"],
      ["DELETE", `/api/reminders/${page}`],
      ["GET", `/api/attachments/${page}/info`],
      // Daily notes and templates are within reach; the template notes start from, sharing a template with the
      // server, template files and the fonts' administration are not.
      ["PUT", "/api/journal/settings"],
      ["POST", "/api/gallery/import"],
      ["GET", `/api/gallery/${page}/file`],
      ["GET", `/api/gallery/shared/${page}`],
      ["POST", "/api/admin/gallery/publish"],
      ["GET", "/api/admin/gallery"],
      ["POST", "/api/admin/fonts"],
      ["PUT", "/api/admin/fonts/default"],
      // Plugins' routes are the app's own (an AI assistant's question, a calendar sync run with someone's account),
      // with no token scope of their own: none is in a token's reach, whatever the plugin.
      ["GET", "/api/plugins"],
      ["GET", "/api/plugins/accounts"],
      ["POST", "/api/plugins/assistant/ask"],
      ["POST", "/api/plugins/google_calendar/syncs/x/run"],
      ["GET", "/api/admin/plugins"],
    ]) {
      const res = await client.request(method!, url!, method === "GET" ? undefined : {});
      expect(res.statusCode, `${method} ${url}`).toBe(403);
      expect(res.json().error).toBe("token_not_allowed");
    }
  });

  it("can't get around a refusal by spelling the path differently", async () => {
    const { client } = await makeToken([personal, team], false);
    for (const url of ["/api/pages/%73hared", "/api/pages/shar%65d?x=1", "/api/comments/%6Eotifications", "/api/comments/notification%73"]) {
      const res = await client.get(url);
      expect(res.statusCode, url).toBe(403);
      expect(res.json().error).toBe("token_not_allowed");
    }
  });

  it("can't make, read or remove a database's public form", async () => {
    const database = (await boris.post("/api/databases", { workspaceId: personal, parentId: null, title: "Inscriptions" })).json().database;
    for (const readOnly of [false, true]) {
      const { client } = await makeToken([personal], readOnly);
      for (const [method, url] of [
        ["GET", `/api/databases/${database.id}/form`],
        ["PUT", `/api/databases/${database.id}/form`],
        ["DELETE", `/api/databases/${database.id}/form`],
        ["GET", `/api/databases/${database.id}/%66orm`],
        ["GET", "/api/admin/database-forms"],
      ]) {
        const res = await client.request(method!, url!, method === "PUT" ? {} : undefined);
        expect(res.statusCode, `${method} ${url}`).toBe(403);
        expect(res.json().error).toBe("token_not_allowed");
      }
    }
    // Nothing was made, and the signed-in editor still manages the form.
    const before = await boris.get(`/api/databases/${database.id}/form`);
    expect(before.statusCode).toBe(200);
    expect(before.json().form).toBeNull();
    const made = (await boris.put(`/api/databases/${database.id}/form`, {})).json().form;
    expect(made.token).toBeTruthy();
    // Once it exists, a token neither reads its address nor closes or removes it.
    const { client } = await makeToken([personal], false);
    expect((await client.get(`/api/databases/${database.id}/form`)).json()).not.toHaveProperty("form");
    expect((await client.put(`/api/databases/${database.id}/form`, { accepting: false })).statusCode).toBe(403);
    expect((await client.request("DELETE", `/api/databases/${database.id}/form`)).statusCode).toBe(403);
    expect((await boris.get(`/api/databases/${database.id}/form`)).json().form).toMatchObject({ token: made.token, accepting: true });
    // The form's own address is for people's browsers: a request that carries a token is refused there too.
    const filled = await client.post(`/api/database-forms/${made.token}`, { answers: {} });
    expect(filled.statusCode).toBe(403);
    expect(filled.json().error).toBe("token_not_allowed");
  });

  it("stay within their spaces", async () => {
    const mine = await boris.createPage(personal, "Recettes de cuisine");
    const other = await boris.createPage(team, "Recettes de l'équipe");
    await boris.put(`/api/pages/${mine}/content`, { markdown: "Tarte aux pommes" });
    await boris.put(`/api/pages/${other}/content`, { markdown: "Tarte aux poires" });
    const { client } = await makeToken([personal], false);

    expect((await client.get("/api/workspaces")).json().workspaces.map((w: { id: string }) => w.id)).toEqual([personal]);
    expect((await client.get(`/api/pages/${mine}`)).statusCode).toBe(200);
    expect((await client.get(`/api/pages/${other}`)).statusCode).toBe(404);
    expect((await client.get(`/api/workspaces/${team}/pages`)).statusCode).toBe(404);
    expect((await client.post("/api/pages", { workspaceId: team, title: "x" })).statusCode).toBe(404);
    const found = (await client.get("/api/search?q=tarte")).json().results.map((r: { id: string }) => r.id);
    expect(found).toEqual([mine]);
    // The same user, with the app, still sees everything.
    expect((await boris.get("/api/search?q=tarte")).json().results).toHaveLength(2);
  });

  it("read only when they are read-only", async () => {
    const page = await boris.createPage(personal, "Notes");
    const { client } = await makeToken([personal], true);
    const detail = await client.get(`/api/pages/${page}`);
    expect(detail.json().page.role).toBe("viewer");
    for (const [method, url, body] of [
      ["POST", "/api/pages", { workspaceId: personal, title: "x" }],
      ["PATCH", `/api/pages/${page}`, { title: "x" }],
      ["PUT", `/api/pages/${page}/content`, { markdown: "x" }],
      ["DELETE", `/api/pages/${page}`, undefined],
    ] as const) {
      const res = await client.request(method, url, body);
      expect(res.statusCode, `${method} ${url}`).toBe(403);
      expect(res.json().error).toBe("token_read_only");
    }
    // Querying a database is reading.
    const database = (await boris.post("/api/databases", { workspaceId: personal, parentId: null, title: "Tâches" })).json().database.id;
    expect((await client.post(`/api/databases/${database}/query`, {})).statusCode).toBe(200);
  });
});

describe("page content", () => {
  it("is written and read as Markdown", async () => {
    const { client } = await makeToken([personal], false);
    const created = await client.post("/api/pages", {
      workspaceId: personal,
      title: "Courses",
      markdown:
        "# Liste\n\nPour **samedi** et [le site](https://example.com) :\n\n- [ ] pain\n- [x] lait\n\n1. un\n2. deux\n   - sous-point\n\n> À ne pas oublier\n\n```js\nconst a = 1;\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n---\n",
    });
    expect(created.statusCode, created.body).toBe(200);
    const id = created.json().page.id;
    const content = (await client.get(`/api/pages/${id}/content`)).json();
    expect(content.content.content.map((n: { type: string }) => n.type)).toEqual([
      "heading",
      "paragraph",
      "taskList",
      "orderedList",
      "blockquote",
      "codeBlock",
      "table",
      "horizontalRule",
    ]);
    expect(content.markdown).toContain("# Liste");
    expect(content.markdown).toContain("**samedi**");
    expect(content.markdown).toContain("[le site](https://example.com)");
    expect(content.markdown).toContain("- [x] lait");
    expect(content.markdown).toContain("const a = 1;");
    // Search finds what was written.
    expect((await client.get("/api/search?q=samedi")).json().results.map((r: { id: string }) => r.id)).toEqual([id]);

    // Added at the end, then replaced.
    expect((await client.post(`/api/pages/${id}/content`, { markdown: "Fin de la liste" })).statusCode).toBe(200);
    expect((await client.get(`/api/pages/${id}/content`)).json().markdown.trim().endsWith("Fin de la liste")).toBe(true);
    expect((await client.put(`/api/pages/${id}/content`, { markdown: "Tout neuf" })).statusCode).toBe(200);
    expect((await client.get(`/api/pages/${id}/content`)).json().markdown.trim()).toBe("Tout neuf");
    // The previous content is in the history.
    expect((await boris.get(`/api/pages/${id}/history`)).json().versions.length).toBeGreaterThan(0);
  });

  it("checks the editor's JSON", async () => {
    const { client } = await makeToken([personal], false);
    const id = await boris.createPage(personal, "JSON");
    const bad = await client.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [{ type: "script", text: "x" }] } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe("bad_content");
    const ok = await client.put(`/api/pages/${id}/content`, {
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "clic", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
              { type: "dateMention", attrs: { id: "x", date: "2026-11-02", reminder: 0, remindAt: "2026-11-02T08:00:00.000Z", remindUser: "someone-else" } },
            ],
          },
        ],
      },
    });
    expect(ok.statusCode, ok.body).toBe(200);
    const para = (await client.get(`/api/pages/${id}/content`)).json().content.content[0];
    expect(para.content[0].marks).toBeUndefined();
    expect(para.content[1].attrs.remindUser).toBeUndefined();
    expect(para.content[1].attrs.date).toBe("2026-11-02");
  });

  it("adds blocks moved from the editor before the empty line at the end", async () => {
    const id = await boris.createPage(personal, "Sous-page");
    const p = (text: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
    const texts = async () =>
      (await boris.get(`/api/pages/${id}/content`)).json().content.content.map((n: { content?: { text: string }[] }) => n.content?.[0]?.text ?? "");
    // An empty page: its only line is replaced.
    await boris.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("")] } });
    expect((await boris.post(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("a")] }, beforeBlankLine: true })).statusCode).toBe(200);
    expect(await texts()).toEqual(["a"]);
    // The empty line people type on stays last.
    await boris.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("x"), p("")] } });
    await boris.post(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("a"), p("b")] }, beforeBlankLine: true });
    expect(await texts()).toEqual(["x", "a", "b", ""]);
    // Without it, at the very end.
    await boris.post(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("c")] } });
    expect(await texts()).toEqual(["x", "a", "b", "", "c"]);
  });

  it("sees a last line typed on and then emptied as empty", async () => {
    const id = await boris.createPage(personal, "Sous-page");
    const p = (text: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });
    const texts = async () =>
      (await boris.get(`/api/pages/${id}/content`)).json().content.content.map((n: { content?: { text: string }[] }) => n.content?.[0]?.text ?? "");
    // What the editor leaves when someone types on the last line and erases it: an empty text inside the line.
    const typeAndErase = () =>
      editContent(app.collab, app.db, id, (d) => {
        const fragment = d.getXmlFragment("default");
        const line = fragment.get(fragment.length - 1) as Y.XmlElement;
        line.insert(0, [new Y.XmlText("y")]);
        (line.get(0) as Y.XmlText).delete(0, 1);
      }, null);
    const moved = (text: string) => ({ content: { type: "doc", content: [p(text)] }, beforeBlankLine: true });

    await boris.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("")] } });
    await typeAndErase();
    await boris.post(`/api/pages/${id}/content`, moved("a"));
    expect(await texts()).toEqual(["a"]);

    await boris.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [p("x"), p("")] } });
    await typeAndErase();
    await boris.post(`/api/pages/${id}/content`, moved("a"));
    expect(await texts()).toEqual(["x", "a", ""]);

    // A new subpage's link goes before that line too.
    await typeAndErase();
    const child = (await boris.post("/api/pages", { workspaceId: personal, parentId: id, title: "Enfant", linkInParent: true })).json().page.id;
    const content = (await boris.get(`/api/pages/${id}/content`)).json().content.content;
    expect(content).toHaveLength(4);
    expect(content[2].content[0].attrs.pageId).toBe(child);
    expect(content[3].content).toBeUndefined();
  });

  it("takes blocks moved from the editor only where they could be added at the end", async () => {
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    const id = await boris.createPage(personal, "Sous-page");
    await boris.put(`/api/pages/${id}/content`, { markdown: "Avant" });
    const moved = (content: unknown[]) => ({ content: { type: "doc", content }, beforeBlankLine: true });
    const body = moved([{ type: "paragraph", content: [{ type: "text", text: "Déplacé" }] }]);
    const text = async () => (await boris.get(`/api/pages/${id}/content`)).json().markdown as string;

    // Someone who may only read the page.
    await boris.put(`/api/pages/${id}/shares`, { userId: await alice.id(), role: "viewer" });
    expect((await alice.post(`/api/pages/${id}/content`, body)).statusCode).toBe(404);
    // Content is checked as for any other addition, and so is the flag.
    const unknown = await boris.post(`/api/pages/${id}/content`, moved([{ type: "script" }]));
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error).toBe("bad_content");
    expect((await boris.post(`/api/pages/${id}/content`, { ...body, beforeBlankLine: "yes" })).statusCode).toBe(400);
    // A locked page keeps its content.
    await boris.patch(`/api/pages/${id}`, { locked: true });
    expect((await boris.post(`/api/pages/${id}/content`, body)).statusCode).toBe(423);
    expect(await text()).not.toContain("Déplacé");
    // A database has no content to add to.
    const database = (await boris.post("/api/databases", { workspaceId: personal, parentId: null, title: "Factures" })).json().database.id;
    const refused = await boris.post(`/api/pages/${database}/content`, body);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe("not_a_page");
  });
});

describe("database queries", () => {
  it("filter, sort and page rows, with columns and options named", async () => {
    const { client } = await makeToken([personal], false);
    const database = (await client.post("/api/databases", { workspaceId: personal, parentId: null, title: "Tâches" })).json().database;
    const titleName = database.properties[0].name;
    const status = (
      await client.post(`/api/databases/${database.id}/properties`, {
        name: "Statut",
        type: "select",
        config: {
          options: [
            { id: "a", name: "À faire", color: "gray" },
            { id: "b", name: "Fait", color: "green" },
          ],
        },
      })
    ).json().property;
    await client.post(`/api/databases/${database.id}/properties`, { name: "Priorité", type: "number", config: {} });
    for (const [title, s, p] of [
      ["Pain", "à faire", 2],
      ["Lait", "Fait", 1],
      ["Oeufs", "À faire", 3],
    ] as const) {
      const res = await client.post(`/api/databases/${database.id}/rows`, {
        values: { [titleName]: title, statut: s, Priorité: p },
        markdown: `Acheter du ${title}`,
      });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json().row.values[status.id]).toBe(s === "Fait" ? "b" : "a");
    }
    const q = await client.post(`/api/databases/${database.id}/query`, {
      filters: [{ propertyId: "Statut", operator: "is", value: "a" }],
      sorts: [{ propertyId: "Priorité", direction: "desc" }],
      limit: 1,
    });
    expect(q.statusCode, q.body).toBe(200);
    expect(q.json()).toMatchObject({ total: 2, nextCursor: expect.stringMatching(/^k1\./) });
    expect(q.json().rows.map((r: { title: string }) => r.title)).toEqual(["Oeufs"]);
    const next = (
      await client.post(`/api/databases/${database.id}/query`, {
        filters: [{ propertyId: "Statut", operator: "is", value: "À faire" }],
        sorts: [{ propertyId: "Priorité", direction: "desc" }],
        limit: 1,
        cursor: "1",
      })
    ).json();
    expect(next.rows.map((r: { title: string }) => r.title)).toEqual(["Pain"]);
    expect(next.nextCursor).toBeNull();
    expect((await client.post(`/api/databases/${database.id}/query`, { filters: [{ propertyId: "Nope", operator: "is", value: "a" }] })).statusCode).toBe(400);

    // Each row has its page content.
    const row = q.json().rows[0].id;
    expect((await client.get(`/api/pages/${row}/content`)).json().markdown.trim()).toBe("Acheter du Oeufs");
    // Updated by names too.
    const patched = await client.patch(`/api/databases/${database.id}/rows/${row}`, { values: { Statut: "Fait" } });
    expect(patched.json().row.values[status.id]).toBe("b");
  });

  it("refuse values for unknown columns and prototype keys", async () => {
    const database = (await boris.post("/api/databases", { workspaceId: personal, parentId: null, title: "Tâches" })).json().database;
    const total = async () => (await boris.post(`/api/databases/${database.id}/query`, {})).json().total;
    const created = await boris.post(`/api/databases/${database.id}/rows`, { values: { Nope: "x" } });
    expect(created.statusCode).toBe(400);
    expect(created.json().error).toBe("unknown_property");
    expect(await total()).toBe(0);

    const row = (await boris.post(`/api/databases/${database.id}/rows`, { title: "Pain" })).json().row;
    const patched = await boris.patch(`/api/databases/${database.id}/rows/${row.id}`, { values: { Nope: "x" } });
    expect(patched.statusCode).toBe(400);
    expect(patched.json().error).toBe("unknown_property");

    const json = { "content-type": "application/json" };
    for (const body of ['{"values":{"__proto__":{"x":1}}}', '{"values":{"constructor":{"prototype":{"x":1}}}}']) {
      expect((await boris.post(`/api/databases/${database.id}/rows`, body, json)).statusCode, body).toBe(400);
      expect((await boris.request("PATCH", `/api/databases/${database.id}/rows/${row.id}`, body, json)).statusCode, body).toBe(400);
    }
    expect(await total()).toBe(1);
    expect((await boris.get(`/api/databases/${database.id}/rows/${row.id}`)).json().row.values).toEqual(row.values);
  });
});

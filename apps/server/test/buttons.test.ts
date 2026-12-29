import { randomUUID } from "node:crypto";
import dns from "node:dns";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { calcVariables, fillTemplate, type ButtonConfigInput } from "@whispmind/shared";
import { webhookAgain } from "../src/buttons.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { automationRuns, automations, instanceSettings, pages, users } from "../src/db/schema.js";

let app: FastifyInstance;
let boris: Client;
let team: string;
let db: string;
let col: Record<string, string>;
const NOW = "2026-11-02T08:30";

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  team = (await boris.post("/api/workspaces", { name: "Maison" })).json().workspace.id;
  const database = (await boris.post("/api/databases", { workspaceId: team, parentId: null, title: "Dépenses" })).json().database;
  db = database.id;
  col = { Nom: database.properties.find((p: { type: string }) => p.type === "title").id };
  for (const [name, type, config] of [
    ["Montant", "number", {}],
    [
      "Statut",
      "select",
      {
        options: [
          { id: "a", name: "À payer" },
          { id: "b", name: "Payé" },
        ],
      },
    ],
    ["Date", "date", {}],
    ["Qui", "person", {}],
    ["Fait", "checkbox", {}],
  ] as const) {
    col[name] = (await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property.id;
  }
});

afterEach(async () => {
  await app.close();
});

/** A page holding one button block. */
async function pageWithButton(config: ButtonConfigInput, title = "Tableau de bord") {
  const page = await boris.createPage(team, title);
  const content = { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config: { label: "Ajouter", ...config } } }] };
  expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
  return page;
}

const run = (c: Client, body: Record<string, unknown>) => c.post("/api/buttons/run", { now: NOW, ...body });

describe("buttons", () => {
  it("add a row from a form's answers, then open it", async () => {
    const page = await pageWithButton({
      form: {
        title: "Nouvelle dépense",
        fields: [
          { id: "f1", label: "Quoi", type: "text", required: true },
          { id: "f2", label: "Montant", type: "number", required: true },
          { id: "f3", label: "Payée", type: "checkbox", required: false },
        ],
      },
      steps: [
        {
          type: "add_row",
          databaseId: db,
          values: {
            [col.Nom!]: "{{form.Quoi}}",
            [col.Montant!]: "{{form.Montant}}",
            [col.Statut!]: "À payer",
            [col.Date!]: "{{today}}",
            [col.Qui!]: "me",
            [col.Fait!]: "{{form.Payée}}",
          },
          content: "Saisie par {{user}} depuis « {{page.title}} ».",
          open: true,
        },
      ],
    });

    const missing = await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" }, form: { f2: 12 } });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().message).toBe("«\u00a0Quoi\u00a0» est obligatoire.");

    const res = await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" }, form: { f1: "Boulangerie", f2: "4,20", f3: true } });
    expect(res.statusCode, res.body).toBe(200);
    const { created, open } = res.json();
    expect(created).toEqual([{ id: expect.any(String), title: "Boulangerie" }]);
    expect(open).toBe(`/page/${created[0].id}`);

    const row = (await boris.get(`/api/databases/${db}/rows/${created[0].id}`)).json().row;
    expect(row.values).toMatchObject({
      [col.Montant!]: 4.2,
      [col.Statut!]: "a",
      [col.Date!]: { start: "2026-11-02", end: null },
      [col.Qui!]: [await boris.id()],
      [col.Fait!]: true,
    });
    expect((await boris.get(`/api/pages/${created[0].id}/content`)).json().markdown).toBe("Saisie par Boris depuis « Tableau de bord ».");
  });

  it("change the current row, create a page and call a webhook from a button column", async () => {
    const received: unknown[] = [];
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        received.push(JSON.parse(body));
        res.end("ok");
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const hook = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
    try {
      // The test server is on this machine: an administrator has to allow the local network first.
      expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ enabled: true, privateNetworks: false, weather: false });
      const blocked = await pageWithButton({ steps: [{ type: "webhook", url: hook }] }, "Bloqué");
      const refused = await run(boris, { source: { kind: "block", pageId: blocked, blockId: "btn-1" } });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().message).toContain("réseau local");
      expect(received).toHaveLength(0);
      expect((await boris.put("/api/admin/settings", { webhookPrivateNetworks: true })).json().settings).toMatchObject({ webhookPrivateNetworks: true, allowGuests: true });
      expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ enabled: true, privateNetworks: true, weather: false });

      const notes = await boris.createPage(team, "Notes");
      const button = (
        await boris.post(`/api/databases/${db}/properties`, {
          name: "Régler",
          type: "button",
          config: {
            button: {
              label: "Payer",
              steps: [
                { type: "update_row", values: { [col.Statut!]: "Payé", [col.Fait!]: "true" } },
                { type: "create_page", parentId: notes, title: "Reçu {{row.Nom}} ({{row.Montant}} €)", content: "Payé le {{today}}." },
                { type: "webhook", url: hook },
                { type: "webhook", url: hook, body: '{"text": "{{row.Nom}} payé par {{user}}"}' },
                { type: "open", url: "{{created.url}}" },
              ],
            },
          },
        })
      ).json().property;
      const row = (await boris.post(`/api/databases/${db}/rows`, { values: { Nom: 'Facture "EDF"', Montant: 80, Statut: "À payer" } })).json().row;

      const res = await run(boris, { source: { kind: "column", databaseId: db, propertyId: button.id, rowId: row.id } });
      expect(res.statusCode, res.body).toBe(200);
      const { created, open } = res.json();
      expect(created[0].title).toBe('Reçu Facture "EDF" (80 €)');
      expect(open).toBe(`/page/${created[0].id}`);
      expect((await boris.get(`/api/databases/${db}/rows/${row.id}`)).json().row.values).toMatchObject({ [col.Statut!]: "b", [col.Fait!]: true });
      expect((await boris.get(`/api/pages/${created[0].id}`)).json().page.parentId).toBe(notes);

      expect(received[0]).toMatchObject({
        button: "Payer",
        user: { name: "Boris" },
        row: { id: row.id, values: { Nom: 'Facture "EDF"', Montant: "80", Statut: "Payé" } },
        created: [{ id: created[0].id }],
      });
      // Values are escaped inside a JSON body.
      expect(received[1]).toEqual({ text: 'Facture "EDF" payé par Boris' });
    } finally {
      server.close();
    }
  });

  it("say which step failed, and run steps with the clicker's rights", async () => {
    const page = await pageWithButton({
      steps: [
        { type: "open", url: "/page/x" },
        { type: "update_row", values: {} },
      ],
    });
    const res = await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/^Étape 2\u00a0: Cette étape modifie la ligne en cours/);

    const adder = await pageWithButton({ steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "Test" } }] }, "Ajouts");
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role: "viewer" });
    const denied = await run(alice, { source: { kind: "block", pageId: adder, blockId: "btn-1" } });
    expect(denied.statusCode).toBe(404);
    expect(denied.json().message).toMatch(/^Étape 1\u00a0: /);
    expect((await boris.post(`/api/databases/${db}/query`, {})).json().total).toBe(0);

    // Someone who can't see the page can't run its buttons.
    const carol = await inviteUser(app, boris, { name: "Carol", email: "carol@example.com", password: "carol-password" });
    expect((await run(carol, { source: { kind: "block", pageId: adder, blockId: "btn-1" } })).statusCode).toBe(404);
    expect((await run(boris, { source: { kind: "block", pageId: adder, blockId: "nope" } })).statusCode).toBe(404);
  });

  it("call a webhook once more for a routine whose service is away for a moment, and only when the first call did nothing", async () => {
    let seen = 0;
    let answers: number[] = [];
    /** What the name of the service leads to, call by call; none: it isn't found. */
    let places: string[][] = [];
    const server = http.createServer((_, res) => {
      seen++;
      res.writeHead(answers.shift() ?? 200, { location: "/next" }).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const { afterMs } = webhookAgain;
    webhookAgain.afterMs = 1;
    vi.spyOn(dns, "lookup").mockImplementation(((_host: string, _options: object, done: (err: Error | null, found?: dns.LookupAddress[]) => void) => {
      const found = places.shift() ?? ["127.0.0.1"];
      if (found.length) done(null, found.map((address) => ({ address, family: 4 })));
      else done(Object.assign(new Error("getaddrinfo EAI_AGAIN"), { code: "EAI_AGAIN", syscall: "getaddrinfo" }));
    }) as never);
    try {
      expect((await boris.put("/api/admin/settings", { webhookPrivateNetworks: true })).statusCode).toBe(200);
      const steps = [{ type: "webhook" as const, url: `http://hook.example:${(server.address() as AddressInfo).port}/hook` }];
      const { id } = (await boris.post("/api/automations", { name: "Hook", enabled: true, trigger: { type: "manual" }, steps })).json().automation;
      const routine = app.db.select().from(automations).where(eq(automations.id, id)).get()!;
      const calls = async (status: number[], found: string[][] = []) => {
        [seen, answers, places] = [0, status, found];
        const line = await app.automations.runNow(routine);
        return [app.db.select().from(automationRuns).where(eq(automationRuns.id, line!)).get()!.status, seen];
      };
      expect(await calls([503])).toEqual(["ok", 2]);
      expect(await calls([429, 503])).toEqual(["error", 2]);
      // Nobody there, at one address or at two, and no address at all.
      expect(await calls([], [["127.0.0.2"]])).toEqual(["ok", 1]);
      expect(await calls([], [["127.0.0.2", "127.0.0.3"]])).toEqual(["ok", 1]);
      expect(await calls([], [[]])).toEqual(["ok", 1]);
      expect(await calls([], [[], []])).toEqual(["error", 0]);
      // It may have done something: it failed over it, or sent the call on to where it was too busy.
      expect(await calls([500])).toEqual(["error", 1]);
      expect(await calls([307, 503])).toEqual(["error", 2]);

      // A person sees that it failed, and presses again.
      const page = await pageWithButton({ steps });
      [seen, answers] = [0, [503]];
      expect((await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } })).statusCode).toBe(502);
      expect(seen).toBe(1);
    } finally {
      webhookAgain.afterMs = afterMs;
      vi.restoreAllMocks();
      server.close();
    }
  });

  it("call no webhook once an administrator turns webhooks off: buttons, automations and public forms", async () => {
    let received = 0;
    const server = http.createServer((req, res) => {
      received++;
      req.resume();
      res.end("ok");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const hook = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
    const settings = (body: Record<string, unknown>) => boris.put("/api/admin/settings", { webhookPrivateNetworks: true, ...body });
    try {
      expect((await settings({})).json().settings).toMatchObject({ webhooks: true });
      const page = await pageWithButton({ steps: [{ type: "webhook", url: hook }] });
      const click = () => run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
      const automation = await boris.post(`/api/databases/${db}/automations`, { name: "Prévenir", enabled: true, trigger: { type: "row_added" }, steps: [{ type: "webhook", url: hook }] });
      expect(automation.statusCode, automation.body).toBe(200);
      const form = await pageWithButton(
        {
          form: { title: "Idée", fields: [{ id: "f1", label: "Idée", type: "text", required: true }] },
          steps: [
            { type: "add_row", databaseId: db, values: { [col.Nom!]: "{{form.Idée}}" } },
            { type: "webhook", url: hook },
          ],
        },
        "Formulaire",
      );
      const { link } = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json();
      const answer = (idea: string) => new Client(app).post(`/api/forms/${link.token}`, { now: NOW, form: { f1: idea } });

      // On (the default): each calls the address.
      expect((await click()).statusCode).toBe(200);
      expect((await answer("Pique-nique")).statusCode).toBe(200);
      await app.automations.idle();
      // The click, the form's step, and the automation set off by the row the form added.
      expect(received).toBe(3);

      // Off: the editors are told, and nothing calls the address.
      expect((await settings({ webhooks: false })).json().settings).toMatchObject({ webhooks: false, webhookPrivateNetworks: true });
      expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ enabled: false, privateNetworks: true, weather: false });
      const clicked = await click();
      expect(clicked.statusCode).toBe(403);
      expect(clicked.json().error).toBe("webhooks_off");
      expect(clicked.json().message).toContain("Administration › Sécurité");
      const answered = await answer("Cinéma");
      expect(answered.statusCode).toBe(403);
      expect(answered.json().error).toBe("webhooks_off");
      await boris.post(`/api/databases/${db}/rows`, { values: { [col.Nom!]: "Ajoutée à la main" } });
      await app.automations.idle();
      expect(received).toBe(3);
      const runs = (await boris.get(`/api/databases/${db}/automations`)).json().automations[0].runs as { rowTitle: string; error: string | null }[];
      expect(runs.find((r) => r.rowTitle === "Ajoutée à la main")?.error).toMatch(/webhooks/i);
      expect(runs.find((r) => r.rowTitle === "Pique-nique")?.error).toBeNull();

      // An unreadable settings row keeps webhooks off when they were off, and on when it doesn't say.
      app.db.update(instanceSettings).set({ config: { webhooks: false, auditRetentionDays: "never" } }).run();
      expect((await boris.get("/api/buttons/webhook-policy")).json().enabled).toBe(false);
      expect((await click()).statusCode).toBe(403);
      app.db.update(instanceSettings).set({ config: { auditRetentionDays: "never" } }).run();
      expect((await boris.get("/api/buttons/webhook-policy")).json().enabled).toBe(true);

      // On again: calls go out once more.
      expect((await settings({ webhooks: true })).statusCode).toBe(200);
      expect((await click()).statusCode).toBe(200);
      expect(received).toBe(4);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });

  it("are published without what they do", async () => {
    const hook = "https://hooks.example.com/secret-123";
    const page = await pageWithButton({ steps: [{ type: "webhook", url: hook }] });
    await boris.post(`/api/databases/${db}/properties`, {
      name: "B",
      type: "button",
      config: { button: { label: "Go", steps: [{ type: "webhook", url: hook }] } },
    });
    await boris.post(`/api/pages/${db}/move`, { parentId: page });
    const link = (await boris.put(`/api/pages/${page}/public-link`, { includeSubpages: true })).json().link;
    const pub = new Client(app);
    const content = (await pub.get(`/api/public/${link.token}/pages/${page}`)).json().page.content;
    expect(content.content[0].attrs.config.label).toBe("Ajouter");
    expect(JSON.stringify(content)).not.toContain("secret-123");
    const database = await pub.get(`/api/public/${link.token}/databases/${db}`);
    expect(database.statusCode).toBe(200);
    expect(database.body).not.toContain("secret-123");
  });

  it("are published with the position they have, and with nothing else that a page holds as one", async () => {
    const published = async (config: unknown) => {
      const page = await boris.createPage(team, "Buttons");
      const content = { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config } }] };
      expect((await boris.put(`/api/pages/${page}/content`, { content })).statusCode).toBe(200);
      const { link } = (await boris.put(`/api/pages/${page}/public-link`, {})).json();
      return (await new Client(app).get(`/api/public/${link.token}/pages/${page}`)).json().page.content.content[0].attrs.config;
    };
    const bare = { label: "Go", steps: [], form: null };
    for (const layout of ["line", "inline", "tile"]) expect(await published({ label: "Go", layout, steps: [{ type: "open", url: "/page/x" }] })).toEqual({ ...bare, layout });
    // As before without one.
    expect(await published({ label: "Go", steps: [] })).toEqual(bare);
    for (const layout of ["circle", "__proto__", 1, null, ["tile"], { note: "secret-123" }]) expect(await published({ label: "Go", layout })).toEqual(bare);
    // Nor a label that is no text, or longer than one can be: what visitors get can always be read.
    expect(await published({ label: { note: "secret-123" }, layout: "tile" })).toEqual({ ...bare, label: "", layout: "tile" });
    expect((await published({ label: "x".repeat(500) })).label).toBe("x".repeat(100));
    for (const config of [null, "secret-123", 7]) expect(await published(config)).toEqual({ ...bare, label: "" });
  });

  it("take answers from people without an account through a public form", async () => {
    const notes = await boris.createPage(team, "Notes");
    const page = await pageWithButton({ steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "x" } }] });
    expect((await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json().message).toBe("Ajoutez d'abord un formulaire au bouton.");

    const form = await pageWithButton(
      {
        label: "Proposer",
        form: { title: "Une idée de sortie ?", fields: [{ id: "f1", label: "Idée", type: "text", required: true }] },
        steps: [
          { type: "add_row", databaseId: db, values: { [col.Nom!]: "{{form.Idée}}", [col.Date!]: "{{today}}", [col.Qui!]: "me" } },
          { type: "create_page", parentId: notes, title: "Ne doit pas être créée" },
        ],
      },
      "Idées",
    );
    const { link } = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json();
    expect(link.url).toBe(`http://localhost:3000/f/${link.token}`);
    expect((await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json().link.token).toBe(link.token);

    const anon = new Client(app);
    expect((await anon.get(`/api/forms/${link.token}`)).json()).toEqual({
      title: "Une idée de sortie ?",
      submitLabel: "Proposer",
      color: "default",
      fields: [{ id: "f1", label: "Idée", type: "text", required: true }],
    });
    expect((await anon.post(`/api/forms/${link.token}`, { now: NOW, form: {} })).statusCode).toBe(400);
    const sent = await anon.post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "Pique-nique" } });
    expect(sent.statusCode, sent.body).toBe(200);
    const rows = (await boris.post(`/api/databases/${db}/query`, {})).json().rows;
    expect(rows).toHaveLength(1);
    // "me" means nobody here: the person column stays empty; only the allowed steps ran.
    expect(rows[0]).toMatchObject({ title: "Pique-nique", createdBy: await boris.id(), values: { [col.Date!]: { start: "2026-11-02" } } });
    expect(rows[0].values[col.Qui!] ?? null).toBeNull();
    expect((await boris.get(`/api/workspaces/${team}/pages`)).json().pages.map((p: { title: string }) => p.title)).not.toContain("Ne doit pas être créée");

    // The internal headers can't be used from outside.
    const spoof = await anon.request("GET", "/api/auth/me", undefined, { "x-whispmind-act-as": await boris.id(), "x-whispmind-internal": "guess" });
    expect(spoof.statusCode).toBe(401);

    // Someone without an account can't choose the server a webhook calls, even with the local network allowed.
    await boris.put("/api/admin/settings", { webhookPrivateNetworks: true });
    const steer = await pageWithButton(
      {
        form: { title: "x", fields: [{ id: "f1", label: "Cible", type: "text", required: true }] },
        steps: [{ type: "webhook", url: "http://{{form.Cible}}/hook" }],
      },
      "Cible",
    );
    const steerLink = (await boris.put("/api/buttons/public-link", { pageId: steer, blockId: "btn-1" })).json().link;
    const steered = await anon.post(`/api/forms/${steerLink.token}`, { now: NOW, form: { f1: "127.0.0.1:1" } });
    expect(steered.statusCode).toBe(400);
    expect(steered.json().error).toBe("bad_url");

    await boris.request("DELETE", "/api/buttons/public-link", { pageId: form, blockId: "btn-1" });
    expect((await anon.get(`/api/forms/${link.token}`)).statusCode).toBe(404);
  });

  it("don't tell someone without an account which row already holds a unique value", async () => {
    const code = (await boris.post(`/api/databases/${db}/properties`, { name: "Code", type: "text" })).json().property.id as string;
    expect((await boris.put(`/api/databases/${db}/unique-constraints`, { constraints: [{ propertyIds: [code] }] })).statusCode).toBe(200);
    const taken = (await boris.post(`/api/databases/${db}/rows`, { values: { [col.Nom!]: "Ligne secrète", [code]: "A-1" } })).json().row;
    const form = await pageWithButton(
      {
        form: { title: "Inscription", fields: [{ id: "f1", label: "Code", type: "text", required: true }] },
        steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "Inscrit", [code]: "{{form.Code}}" } }],
      },
      "Inscriptions",
    );
    const { link } = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json();
    const res = await new Client(app).post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "a-1" } });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe("unique_violation");
    expect(res.body).not.toContain(taken.id);
    expect(res.body).not.toContain("Ligne secrète");
    expect((await new Client(app).post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "B-2" } })).statusCode).toBe(200);
  });

  describe("an id in a step", () => {
    /** A routine of Boris's that he starts by hand, as anyone who may read its database learns its id. */
    const routine = () => {
      const id = randomUUID();
      return boris.id().then((createdBy) => {
        app.db
          .insert(automations)
          .values({ id, databaseId: db, name: "By hand", trigger: { type: "manual" }, steps: [{ type: "add_row", databaseId: db, values: {} }], createdBy })
          .run();
        return id;
      });
    };
    const said = async (page: string) => (await boris.get(`/api/pages/${page}/content`)).json().markdown as string;

    it("never leads to another route: a button column starts nobody's routine", async () => {
      const id = await routine();
      const steps = [{ type: "add_row", databaseId: `../automations/${id}/run?`, values: {} }];
      const column = (await boris.post(`/api/databases/${db}/properties`, { name: "Go", type: "button", config: { button: { label: "Go", steps } } })).json().property.id;
      const row = (await boris.post(`/api/databases/${db}/rows`, { title: "One", values: {} })).json().row.id;
      const res = await run(boris, { source: { kind: "column", databaseId: db, rowId: row, propertyId: column } });
      await app.automations.idle();
      expect(app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).all()).toEqual([]);
      // As for a database that is gone.
      const gone = await run(boris, {
        source: { kind: "block", pageId: await pageWithButton({ steps: [{ type: "add_row", databaseId: randomUUID(), values: {} }] }, "Gone"), blockId: "btn-1" },
      });
      expect([res.statusCode, res.json()]).toEqual([404, gone.json()]);
      // Nothing but a database is one: a page's own id leads nowhere either, and dots are no id.
      const plain = await boris.createPage(team, "Plain");
      for (const databaseId of [plain, ".", "..", "%2e%2e", "a/b?c#d"]) {
        const other = await run(boris, { source: { kind: "block", pageId: await pageWithButton({ steps: [{ type: "add_row", databaseId, values: {} }] }, "Other"), blockId: "btn-1" } });
        expect([other.statusCode, other.json()], databaseId).toEqual([404, gone.json()]);
      }
    });

    it("never leads to another route: a public form writes into no page", async () => {
      const diary = await boris.createPage(team, "Diary");
      await boris.post(`/api/pages/${diary}/content`, { markdown: "Mine." });
      const before = app.db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, diary)).get();
      const form = await pageWithButton(
        {
          form: { title: "Ideas", fields: [{ id: "f1", label: "Idea", type: "text", required: true }] },
          steps: [{ type: "add_row", databaseId: `../pages/${diary}/content?`, values: {}, content: "{{form.Idea}}" }],
        },
        "Ideas",
      );
      const { link } = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json();
      const sent = await new Client(app).post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "From outside" } });
      expect(await said(diary)).toBe("Mine.");
      expect(app.db.select({ json: pages.contentJson }).from(pages).where(eq(pages.id, diary)).get()).toEqual(before);
      expect([sent.statusCode, sent.json().error]).toEqual([404, "not_found"]);
    });

    it("never leads to another route: a page to add to is one page", async () => {
      const diary = await boris.createPage(team, "Diary");
      for (const pageId of [`x/../${diary}`, "..", "."]) {
        const page = await pageWithButton({ steps: [{ type: "append_page", pageId, content: "From a button" }] }, "Adds");
        const res = await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
        expect([res.statusCode, res.json().error], pageId).toEqual([404, "not_found"]);
      }
      expect(await said(diary)).toBe("");
    });
  });

  it("a public form can ask for a password and stop on a date", async () => {
    const form = await pageWithButton(
      {
        label: "Proposer",
        form: { title: "Idée", fields: [{ id: "f1", label: "Idée", type: "text", required: true }] },
        steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "{{form.Idée}}" } }],
      },
      "Idées",
    );
    const { link } = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json();
    expect(link).toMatchObject({ hasPassword: false, expiresAt: null, expired: false });
    const changed = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1", password: "club-1234" })).json().link;
    expect(changed).toMatchObject({ token: link.token, hasPassword: true });

    const anon = new Client(app);
    const locked = await anon.get(`/api/forms/${link.token}`);
    expect(locked.statusCode).toBe(401);
    expect(locked.body).not.toContain("Idée");
    expect((await anon.post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "Sans mot de passe" } })).statusCode).toBe(401);
    expect((await anon.post(`/api/forms/${link.token}/unlock`, { password: "faux-mot" })).statusCode).toBe(403);
    const unlocked = await anon.post(`/api/forms/${link.token}/unlock`, { password: "club-1234" });
    const cookie = unlocked.cookies.find((c) => c.name === "whispmind_unlock")!;
    expect(cookie.path).toBe(`/api/forms/${link.token}`);
    const headers = { cookie: `whispmind_unlock=${cookie.value}` };
    expect((await anon.request("GET", `/api/forms/${link.token}`, undefined, headers)).statusCode).toBe(200);
    expect((await anon.request("POST", `/api/forms/${link.token}`, { now: NOW, form: { f1: "Pique-nique" } }, headers)).statusCode).toBe(200);
    expect((await boris.post(`/api/databases/${db}/query`, {})).json().rows.map((r: { title: string }) => r.title)).toEqual(["Pique-nique"]);

    const past = new Date(Date.now() - 1000).toISOString();
    expect((await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1", expiresAt: past })).json().link.expired).toBe(true);
    const gone = await anon.request("GET", `/api/forms/${link.token}`, undefined, headers);
    expect(gone.statusCode).toBe(410);
    expect(gone.json().error).toBe("link_expired");
    expect((await anon.request("POST", `/api/forms/${link.token}`, { now: NOW, form: { f1: "Trop tard" } }, headers)).statusCode).toBe(410);
  });
});

describe("notify and append_page steps", () => {
  type Notice = { kind: string; pageId: string; title: string | null; excerpt: string; actorName: string; read: boolean };
  const notices = async (c: Client) =>
    ((await c.get("/api/comments/notifications")).json().notifications as Notice[]).filter((n) => n.kind === "automation");
  const automation = (body: Record<string, unknown>) => boris.post(`/api/databases/${db}/automations`, { name: "Prévenir", enabled: true, ...body });
  const addRow = async (c: Client, values: Record<string, unknown>) => {
    const res = await c.post(`/api/databases/${db}/rows`, { values });
    expect(res.statusCode, res.body).toBe(200);
    await app.automations.idle();
    return res.json().row as { id: string };
  };
  const schedule = { type: "schedule", frequency: "weekly", interval: 1, weekdays: [1], time: "08:00", timeZone: "Europe/Paris", startDate: "2026-11-02", endDate: null };
  const member = async (name: string, role: "editor" | "viewer" | null) => {
    const c = await inviteUser(app, boris, { name, email: `${name.toLowerCase()}@example.com`, password: `${name.toLowerCase()}-password` });
    if (role) await boris.put(`/api/workspaces/${team}/members`, { userId: await c.id(), role });
    return { c, id: await c.id() };
  };
  const tokenClient = async (readOnly = false) => {
    const token = (await boris.post("/api/tokens", { name: "Script", workspaceIds: [team], readOnly, expiresInDays: null })).json().token as string;
    return (method: string, url: string, body?: unknown) => new Client(app).request(method, url, body, { authorization: `Bearer ${token}` });
  };

  it("tell the people of a row's column, or the runner when it is empty, never whoever made the change, and only those who can read it", async () => {
    const alice = await member("Alice", "editor");
    const eve = await member("Eve", null);
    const borisId = await boris.id();
    const made = await automation({
      trigger: { type: "row_added" },
      steps: [{ type: "notify", to: [{ kind: "people", propertyId: col.Qui, fallback: "runner" }], title: "Nouvelle dépense : {{row.Nom}}", body: "Montant : {{row.Montant}} €" }],
    });
    expect(made.statusCode, made.body).toBe(200);

    // Alice adds a row naming nobody: the automation's author is told instead.
    await addRow(alice.c, { [col.Nom!]: "Loyer", [col.Montant!]: 700 });
    expect(await notices(boris)).toMatchObject([{ title: "Nouvelle dépense : Loyer", excerpt: "Montant : 700 €", actorName: "Alice", read: false }]);

    // Naming Boris, Alice and Eve: Alice made the change herself and Eve can't read the row, so only Boris is told.
    const courses = await addRow(alice.c, { [col.Nom!]: "Courses", [col.Qui!]: [borisId, alice.id, eve.id] });
    expect((await notices(boris)).map((n) => [n.title, n.pageId])).toEqual([
      ["Nouvelle dépense : Courses", courses.id],
      ["Nouvelle dépense : Loyer", expect.any(String)],
    ]);
    expect(await notices(alice.c)).toEqual([]);
    expect(await notices(eve.c)).toEqual([]);

    // With no fallback, a row naming nobody tells nobody.
    const id = made.json().automation.id as string;
    const steps = [{ type: "notify", to: [{ kind: "people", propertyId: col.Qui, fallback: "none" }], title: "{{row.Nom}}" }];
    expect((await boris.put(`/api/automations/${id}`, { name: "Prévenir", trigger: { type: "row_added" }, steps })).statusCode).toBe(200);
    await addRow(alice.c, { [col.Nom!]: "Personne" });
    expect(await notices(boris)).toHaveLength(2);

    // Only a column of people can be named.
    const wrong = await automation({ trigger: { type: "row_added" }, steps: [{ type: "notify", to: [{ kind: "people", propertyId: col.Montant }], title: "x" }] });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toBe("bad_step");

    // Someone who can't edit the database sees that a step notifies, not whom or what.
    await boris.put(`/api/workspaces/${team}/members`, { userId: alice.id, role: "viewer" });
    const seen = (await alice.c.get(`/api/databases/${db}/automations`)).json().automations[0].steps;
    expect(seen).toEqual([{ type: "notify" }]);
  });

  it("from a button: one entry per row and button, unread again on each click, never for the person clicking", async () => {
    const alice = await member("Alice", "editor");
    const borisId = await boris.id();
    const button = (
      await boris.post(`/api/databases/${db}/properties`, {
        name: "Relancer",
        type: "button",
        config: { button: { label: "Relancer", steps: [{ type: "notify", to: [{ kind: "people", propertyId: col.Qui }], title: "{{user}} relance {{row.Nom}}" }] } },
      })
    ).json().property;
    const row = await addRow(boris, { [col.Nom!]: "Assurance", [col.Qui!]: [borisId, alice.id] });
    const click = (c: Client) => run(c, { source: { kind: "column", databaseId: db, propertyId: button.id, rowId: row.id } });

    expect((await click(alice.c)).statusCode).toBe(200);
    expect(await notices(alice.c)).toEqual([]);
    const [first] = await notices(boris);
    expect(first).toMatchObject({ title: "Alice relance Assurance", pageId: row.id, actorName: "Alice", read: false });

    await boris.post("/api/comments/notifications/read", {});
    expect((await click(alice.c)).statusCode).toBe(200);
    const again = await notices(boris);
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ read: false });

    // Boris clicks: Alice is told, not him.
    expect((await click(boris)).statusCode).toBe(200);
    expect(await notices(alice.c)).toMatchObject([{ title: "Boris relance Assurance", actorName: "Boris" }]);
    expect(await notices(boris)).toHaveLength(1);
  });

  it("skip only a person's own change: a form's answer and an API token's change tell the author", async () => {
    const made = await automation({ trigger: { type: "row_added" }, steps: [{ type: "notify", to: [{ kind: "runner" }], title: "Ajoutée : {{row.Nom}}" }] });
    expect(made.statusCode, made.body).toBe(200);

    // Boris adds a row himself: the automation is his, and he knows.
    await addRow(boris, { [col.Nom!]: "À la main" });
    expect(await notices(boris)).toEqual([]);

    // A public form's answer adds a row as the link's author: he is told.
    const form = await pageWithButton(
      { form: { title: "Idée", fields: [{ id: "f1", label: "Idée", type: "text", required: true }] }, steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "{{form.Idée}}" } }] },
      "Idées",
    );
    const { link } = (await boris.put("/api/buttons/public-link", { pageId: form, blockId: "btn-1" })).json();
    expect((await new Client(app).post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "Pique-nique" } })).statusCode).toBe(200);
    await app.automations.idle();

    // So does a row a script or an agent adds with his API token.
    const api = await tokenClient();
    const byToken = await api("POST", `/api/databases/${db}/rows`, { values: { [col.Nom!]: "Par script" } });
    expect(byToken.statusCode, byToken.body).toBe(200);
    await app.automations.idle();
    expect((await notices(boris)).map((n) => n.title)).toEqual(["Ajoutée : Par script", "Ajoutée : Pique-nique"]);
  });

  it("call a row without a title untitled, in the language of whoever is told", async () => {
    const alice = await member("Alice", "editor");
    app.db.update(users).set({ locale: "de" }).where(eq(users.id, alice.id)).run();
    const borisId = await boris.id();
    app.db.update(users).set({ locale: "en" }).where(eq(users.id, borisId)).run();
    const token = await tokenClient();
    // The title by its variable, by its column's name and by its column's id.
    const made = await automation({
      trigger: { type: "row_added" },
      steps: [{ type: "notify", to: [{ kind: "people", propertyId: col.Qui }], title: "Neu: {{row.title}}", body: `{{row.Nom}} / {{ROW.nom}} / {{row.${col.Nom}}} / {{row.Montant}}.` }],
    });
    expect(made.statusCode, made.body).toBe(200);
    const add = async (values: Record<string, unknown>) => {
      const res = await token("POST", `/api/databases/${db}/rows`, { values });
      expect(res.statusCode, res.body).toBe(200);
      await app.automations.idle();
    };
    await add({ [col.Qui!]: [borisId, alice.id] });
    expect(await notices(alice.c)).toMatchObject([{ title: "Neu: Ohne Titel", excerpt: "Ohne Titel / Ohne Titel / Ohne Titel / ." }]);
    expect(await notices(boris)).toMatchObject([{ title: "Neu: Untitled", excerpt: "Untitled / Untitled / Untitled / ." }]);
    // A title that is there is used as it is.
    await add({ [col.Nom!]: "Kuchen", [col.Qui!]: [alice.id], [col.Montant!]: 3 });
    expect((await notices(alice.c))[0]).toMatchObject({ title: "Neu: Kuchen", excerpt: "Kuchen / Kuchen / Kuchen / 3." });
  });

  it("don't run from a public form", async () => {
    const alice = await member("Alice", "viewer");
    const page = await pageWithButton(
      {
        form: { title: "Idée", fields: [{ id: "f1", label: "Idée", type: "text", required: true }] },
        steps: [
          { type: "add_row", databaseId: db, values: { [col.Nom!]: "{{form.Idée}}" } },
          { type: "notify", to: [{ kind: "users", userIds: [alice.id] }], title: "Nouvelle idée : {{form.Idée}}" },
        ],
      },
      "Idées",
    );
    const { link } = (await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json();
    expect((await new Client(app).post(`/api/forms/${link.token}`, { now: NOW, form: { f1: "Cinéma" } })).statusCode).toBe(200);
    expect((await boris.post(`/api/databases/${db}/query`, {})).json().rows.map((r: { title: string }) => r.title)).toEqual(["Cinéma"]);
    expect(await notices(alice.c)).toEqual([]);

    // Clicked by someone signed in, the same button tells her.
    expect((await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" }, form: { f1: "Musée" } })).statusCode).toBe(200);
    expect(await notices(alice.c)).toMatchObject([{ title: "Nouvelle idée : Musée", pageId: page, actorName: "Boris" }]);
  });

  it("tell a person at most 30 times an hour, and note the others in the run", async () => {
    const alice = await member("Alice", "viewer");
    await automation({ trigger: { type: "row_added" }, steps: [{ type: "notify", to: [{ kind: "users", userIds: [alice.id] }], title: "{{row.Nom}}" }] });
    for (let i = 1; i <= 31; i++) await addRow(boris, { [col.Nom!]: `Ligne ${i}` });
    const list = await notices(alice.c);
    expect(list).toHaveLength(30);
    expect(list[0]!.title).toBe("Ligne 30");
    const [latest, before] = (await boris.get(`/api/databases/${db}/automations`)).json().automations[0].runs;
    expect(latest).toMatchObject({ status: "ok", error: null, note: expect.stringMatching(/^1 personne n'a pas été prévenue\u00a0: au plus 30 notifications par heure/) });
    expect(before).toMatchObject({ status: "ok", error: null, note: null });

    // A button is held back too, and says so.
    const page = await pageWithButton({ steps: [{ type: "notify", to: [{ kind: "users", userIds: [alice.id] }], title: "Encore" }] });
    const res = await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
    expect(res.statusCode).toBe(200);
    expect(res.json().notes).toEqual([expect.stringMatching(/au plus 30 notifications par heure/)]);
    expect(await notices(alice.c)).toHaveLength(30);
  });

  it("from a button: tell about its own page whatever it wrote, and only of something new when they say so", async () => {
    const alice = await member("Alice", "viewer");
    const news = { type: "notify" as const, to: [{ kind: "users" as const, userIds: [alice.id] }], title: "{{result}}", when: "changed" as const };
    const nothing = await pageWithButton({ steps: [news] });
    const click = (page: string) => run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
    expect((await click(nothing)).statusCode).toBe(200);
    expect(await notices(alice.c)).toEqual([]);
    const page = await pageWithButton({ steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "Loyer" } }, news] }, "Dépenses du mois");
    const res = await click(page);
    expect(res.statusCode, res.body).toBe(200);
    expect(await notices(alice.c)).toMatchObject([{ pageId: page, title: "1 nouvelle ligne dans Dépenses" }]);
    // The answer says what it did before: where to go and what was made.
    expect(res.json()).toEqual({ open: null, created: [{ id: expect.any(String), title: "Loyer" }] });
  });

  it("can't be set up with an API token, nor by a guest", async () => {
    const api = await tokenClient();
    const notify = { type: "notify", to: [{ kind: "runner" }], title: "x" };
    const refused = await api("POST", `/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [notify] });
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ error: "notify_token", message: expect.stringContaining("jeton d'API") });
    const plain = await api("POST", `/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [{ type: "update_row", values: {} }] });
    expect(plain.statusCode, plain.body).toBe(200);
    expect((await api("PUT", `/api/automations/${plain.json().automation.id}`, { trigger: { type: "row_added" }, steps: [notify] })).statusCode).toBe(403);
    // One made in the app can't be rewritten with a token either; pausing it, which keeps who it runs as, can.
    const inApp = (await automation({ trigger: { type: "row_added" }, steps: [notify] })).json().automation;
    expect((await api("PUT", `/api/automations/${inApp.id}`, { name: "Renommée", trigger: inApp.trigger, steps: inApp.steps })).statusCode).toBe(403);
    expect((await api("POST", `/api/automations/${inApp.id}/enabled`, { enabled: false })).statusCode).toBe(200);

    // Button columns too.
    const buttonColumn = (steps: unknown[]) => ({ name: "Bouton", type: "button", config: { button: { label: "Go", steps } } });
    expect((await api("POST", `/api/databases/${db}/properties`, buttonColumn([notify]))).statusCode).toBe(403);
    const column = await api("POST", `/api/databases/${db}/properties`, buttonColumn([{ type: "update_row", values: {} }]));
    expect(column.statusCode, column.body).toBe(200);
    const patched = await api("PATCH", `/api/databases/${db}/properties/${column.json().property.id}`, { config: buttonColumn([notify]).config });
    expect(patched.statusCode).toBe(403);
    expect((await api("PATCH", `/api/databases/${db}/properties/${column.json().property.id}`, { name: "Payer" })).statusCode).toBe(200);
    expect((await boris.post(`/api/databases/${db}/properties`, buttonColumn([notify]))).statusCode).toBe(200);

    // An append_page step names only pages the token reaches.
    const elsewhere = await boris.createPage(await boris.personalWorkspace(), "Journal");
    const outside = await api("POST", `/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [{ type: "append_page", pageId: elsewhere, content: "x" }] });
    expect(outside.statusCode).toBe(404);

    // A guest who may edit the database can set up other steps, not this one; one in a page tells nobody when they click it.
    const page = await pageWithButton({ steps: [{ type: "notify", to: [{ kind: "users", userIds: [await boris.id()] }], title: "Clic" }] });
    const invited = await boris.post(`/api/pages/${page}/guests`, { email: "gina@dehors.fr", role: "editor" });
    expect(invited.statusCode, invited.body).toBe(200);
    const gina = new Client(app);
    const accepted = await gina.post(`/api/invitations/${invited.json().url.split("/invite/")[1]}/accept`, {
      name: "Gina",
      email: "gina@dehors.fr",
      password: "gina-password",
      locale: "fr",
    });
    expect(accepted.statusCode).toBe(200);
    expect((await boris.put(`/api/pages/${db}/shares`, { userId: await gina.id(), role: "editor" })).statusCode).toBe(200);
    const byGuest = await gina.post(`/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [notify] });
    expect(byGuest.statusCode).toBe(403);
    expect(byGuest.json().error).toBe("guest_forbidden");
    expect((await gina.post(`/api/databases/${db}/automations`, { trigger: { type: "row_added" }, steps: [{ type: "update_row", values: {} }] })).statusCode).toBe(200);
    const clicked = await run(gina, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
    expect(clicked.statusCode, clicked.body).toBe(200);
    expect(clicked.json().notes).toEqual(["Les invités ne peuvent pas prévenir des personnes\u00a0: personne n'a été prévenu."]);
    expect(await notices(boris)).toEqual([]);
  });

  it("add to a page as the runner, who must be able to edit it", async () => {
    const alice = await member("Alice", "viewer");
    const journal = await boris.createPage(team, "Journal");
    const page = await pageWithButton({
      steps: [
        { type: "append_page", pageId: journal, content: "- {{today}} : {{user}}" },
        { type: "append_page", pageId: null, content: "Cliqué par {{user}}." },
      ],
    });
    expect((await run(boris, { source: { kind: "block", pageId: page, blockId: "btn-1" } })).statusCode).toBe(200);
    expect((await boris.get(`/api/pages/${journal}/content`)).json().markdown).toContain("- 2026-11-02 : Boris");
    expect((await boris.get(`/api/pages/${page}/content`)).json().markdown).toContain("Cliqué par Boris.");

    // Alice can only read: the step fails, and nothing is added.
    const denied = await run(alice.c, { source: { kind: "block", pageId: page, blockId: "btn-1" } });
    expect(denied.statusCode).toBe(404);
    expect(denied.json().message).toMatch(/^Étape 1\u00a0: /);
    expect((await boris.get(`/api/pages/${journal}/content`)).json().markdown).not.toContain("Alice");

    // From an automation, null is the row that set it off.
    await automation({ trigger: { type: "row_added" }, steps: [{ type: "append_page", pageId: null, content: "Ajoutée par l'automatisation." }] });
    const row = await addRow(boris, { [col.Nom!]: "Avec une note" });
    expect((await boris.get(`/api/pages/${row.id}/content`)).json().markdown).toContain("Ajoutée par l'automatisation.");

    // A schedule has no row: neither its page nor its people can be named.
    for (const step of [
      { type: "append_page", pageId: null, content: "x" },
      { type: "notify", to: [{ kind: "people", propertyId: col.Qui }], title: "x" },
    ]) {
      const res = await automation({ trigger: schedule, steps: [step] });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe("bad_step");
    }
    const chosen = await automation({
      trigger: schedule,
      steps: [
        { type: "append_page", pageId: journal, content: "Revue de la semaine" },
        { type: "notify", to: [{ kind: "runner" }], title: "Revue" },
      ],
    });
    expect(chosen.statusCode, chosen.body).toBe(200);
  });
});

describe("step text variables", () => {
  it("are filled by name, any case, spaces around them ignored", () => {
    expect(fillTemplate("{{ Today }}-{{page.title}}-{{}}-{{  }}-{{x}}-{{{x}}}", { today: "T", "page.title": "P", x: "X" })).toBe("T-P-{{}}--X-{X}");
    expect(fillTemplate('{"a":"{{ v }}"}', { v: 'say "hi"' }, (v) => JSON.stringify(v).slice(1, -1))).toBe('{"a":"say \\"hi\\""}');
  });

  it("are read at once from a long text without a closing brace", () => {
    const text = "{{" + " ".repeat(5000);
    const t0 = performance.now();
    expect(fillTemplate(text, {})).toBe(text);
    expect(fillTemplate("{{ x" + " ".repeat(5000) + "}", { x: "X" })).toBe("{{ x" + " ".repeat(5000) + "}");
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it("name the calculations a step needs, spaces around them ignored", () => {
    const step = {
      type: "add_row",
      databaseId: "d",
      values: { a: "{{ calc.v1.p1.sum }}", b: "{{CALC.v2.count_all}} {{today}} {{calc.v1.p1.sum}}", c: "{{ x {{calc.v3.count_all}}" },
    };
    expect(calcVariables(JSON.stringify(step))).toEqual(["calc.v1.p1.sum", "CALC.v2.count_all", "calc.v1.p1.sum", "calc.v3.count_all"]);
  });

  it("find the calculations at once in a step with many long values and no closing brace", () => {
    // The step is read as JSON, with no brace between its values: one "{{calc." at the start reaches all of them.
    const values = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`p${i}`, (i ? "" : "{{calc.x") + " ".repeat(4990)]));
    const t0 = performance.now();
    expect(calcVariables(JSON.stringify({ type: "add_row", databaseId: "d", values, open: false }))).toEqual([]);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

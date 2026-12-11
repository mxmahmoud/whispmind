import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { calcVariables, fillTemplate, type ButtonConfigInput } from "@whispmind/shared";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";
import { instanceSettings } from "../src/db/schema.js";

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
    expect(missing.json().message).toBe("« Quoi » est obligatoire.");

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
      expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ enabled: true, privateNetworks: false });
      const blocked = await pageWithButton({ steps: [{ type: "webhook", url: hook }] }, "Bloqué");
      const refused = await run(boris, { source: { kind: "block", pageId: blocked, blockId: "btn-1" } });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().message).toContain("réseau local");
      expect(received).toHaveLength(0);
      expect((await boris.put("/api/admin/settings", { webhookPrivateNetworks: true })).json().settings).toMatchObject({ webhookPrivateNetworks: true, allowGuests: true });
      expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ enabled: true, privateNetworks: true });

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
    expect(res.json().message).toMatch(/^Étape 2 : Cette étape modifie la ligne en cours/);

    const adder = await pageWithButton({ steps: [{ type: "add_row", databaseId: db, values: { [col.Nom!]: "Test" } }] }, "Ajouts");
    const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
    await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role: "viewer" });
    const denied = await run(alice, { source: { kind: "block", pageId: adder, blockId: "btn-1" } });
    expect(denied.statusCode).toBe(404);
    expect(denied.json().message).toMatch(/^Étape 1 : /);
    expect((await boris.post(`/api/databases/${db}/query`, {})).json().total).toBe(0);

    // Someone who can't see the page can't run its buttons.
    const carol = await inviteUser(app, boris, { name: "Carol", email: "carol@example.com", password: "carol-password" });
    expect((await run(carol, { source: { kind: "block", pageId: adder, blockId: "btn-1" } })).statusCode).toBe(404);
    expect((await run(boris, { source: { kind: "block", pageId: adder, blockId: "nope" } })).statusCode).toBe(404);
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
      const automation = await boris.post(`/api/databases/${db}/automations`, { name: "Prévenir", trigger: { type: "row_added" }, steps: [{ type: "webhook", url: hook }] });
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
      expect((await boris.get("/api/buttons/webhook-policy")).json()).toEqual({ enabled: false, privateNetworks: true });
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

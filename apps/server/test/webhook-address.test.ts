import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { tIn } from "@whispmind/shared";
import { isOutside } from "../src/ai-outside.js";
import { automationRuns, carriedWords } from "../src/db/schema.js";
import { ACT_AS_HEADER, INTERNAL_HEADER, INTERNAL_SECRET } from "../src/internal.js";
import { originHeader } from "../src/origin.js";
import { webhookAddress } from "../src/webhook-address.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

// A webhook goes to the address its author wrote. What somebody without an account typed, also in an invitation that a calendar brought
// in, or an AI worked out, is only ever one part of it: it neither leads to another address of the same server nor to another server.

describe("one part of the address", () => {
  const outside = new Set(["form.note", "ai.text"]);
  const to = (text: string, note = "", more: Record<string, string> = {}) => webhookAddress(text, { "form.Note": note, own: "a/b", ...more }, outside);

  it("is escaped, whatever it holds, and the author's own values stay as they are", () => {
    expect(to("https://example.com/hook/{{form.Note}}", "door bell")).toBe("https://example.com/hook/door%20bell");
    expect(to("https://example.com/hook/{{Form.Note}}/{{own}}", "../x?all=1#y")).toBe("https://example.com/hook/..%2Fx%3Fall%3D1%23y/a/b");
    expect(to("https://example.com/hook?a={{ form.Note }}&b=1", "1&b=2")).toBe("https://example.com/hook?a=1%26b%3D2&b=1");
    expect(to("https://example.com/hook/{{form.Note}}", "%2e%2e")).toBe("https://example.com/hook/%252e%252e");
    expect(to("https://example.com/hook/{{form.Note}}", "half \ud83d")).toBe("https://example.com/hook/half%20");
    expect(to("https://example.com/hook/{{form.Note}}")).toBe("https://example.com/hook/");
    expect(to("{{own}}", "", { own: "https://example.com/a/../b" })).toBe("https://example.com/a/../b");
    expect(to("https://example.com/a/../{{form.Note}}?x=..", "1.5")).toBe("https://example.com/a/../1.5?x=..");
    expect(to("https://example.com/hook?file={{form.Note}}", "..")).toBe("https://example.com/hook?file=..");
  });

  it.each([
    ["https://example.com/hook/{{form.Note}}", ".."],
    ["https://example.com/hook/{{form.Note}}/x", "."],
    ["https://example.com/hook/{{form.Note}}{{ai.text}}", "."],
    ["https://example.com/hook/.{{form.Note}}/x", "."],
    ["https://example.com/hook/%2e{{form.Note}}/x", "."],
    ["https://example.com/hook/%2{{form.Note}}/x", "e"],
    ["https://example.com/hook\\{{form.Note}}\\x", ".."],
  ])("is never a step up: %s with %j", (text, note) => {
    expect(() => to(text, note, { "ai.text": "." })).toThrow(expect.objectContaining({ statusCode: 400, code: "bad_url" }));
  });

  it.each([
    ["{{form.Note}}", "https://example.org/"],
    ["https://{{form.Note}}/hook", "example.org"],
    // Without the answer, the first part of the path would stand for the server.
    ["https://{{form.Note}}/hook", "hook"],
    ["https://example.com{{form.Note}}", ".example.org"],
    ["https://example.com{{form.Note}}", "@example.org"],
    ["https://example.com:{{form.Note}}/hook", "8080"],
    ["https://{{form.Note}}@example.com/hook", "someone"],
    ["{{form.Note}}://example.com/hook", "http"],
  ])("never chooses the server: %s with %j", (text, note) => {
    expect(() => to(text, note)).toThrow(expect.objectContaining({ statusCode: 400, code: "bad_url" }));
  });
});

describe("a webhook set off from outside", () => {
  let app: FastifyInstance;
  let boris: Client;
  let ws: string;
  let server: http.Server;
  let base: string;
  let seen: string[];

  const NOW = "2026-11-02T08:30";
  const UP = "../services/lock/unlock?all=1";
  const UP_ESCAPED = "..%2Fservices%2Flock%2Funlock%3Fall%3D1";
  const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
    expect(res.statusCode, res.body).toBe(200);
    return res;
  };

  beforeEach(async () => {
    app = await makeApp();
    boris = await setupAdmin(app);
    ws = await boris.personalWorkspace();
    seen = [];
    server = http.createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        seen.push(req.url!);
        // Leads on to one of two places only: another server, or this one.
        const asked = decodeURIComponent(/[?&]to=([^&]+)/.exec(req.url!)?.[1] ?? "");
        const to = [`${base.replace("127.0.0.1", "localhost")}/elsewhere`, `${base}/here`].find((place) => place === asked);
        if (to) res.writeHead(307, { location: to });
        res.end("ok");
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    ok(await boris.put("/api/admin/settings", { webhookPrivateNetworks: true }));
  });
  afterEach(async () => {
    await app.close();
    await new Promise<void>((done) => server.close(() => done()));
  });

  async function makeDb(title: string, workspaceId = ws) {
    const d = ok(await boris.post("/api/databases", { workspaceId, parentId: null, title })).json().database;
    return { id: d.id as string, title: d.properties.find((p: { type: string }) => p.type === "title").id as string };
  }
  const column = async (db: string, name: string, type = "text", config: object = {}) =>
    ok(await boris.post(`/api/databases/${db}/properties`, { name, type, config })).json().property.id as string;

  /** A button's public form with one question, "Note"; gives how to answer it. */
  async function buttonForm(steps: object[]) {
    const page = await boris.createPage(ws, "Form");
    const config = { label: "Send", form: { title: "F", fields: [{ id: "f1", label: "Note", type: "text", required: false }] }, steps };
    ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config } }] } }));
    const { token } = ok(await boris.put("/api/buttons/public-link", { pageId: page, blockId: "btn-1" })).json().link;
    return (note: string) => new Client(app).post(`/api/forms/${token}`, { now: NOW, form: { f1: note } });
  }
  const hook = (rest: string) => ({ type: "webhook", url: `${base}/api/webhook/${rest}` });
  /** A routine of a database, and how its last run went. */
  async function routine(db: string, steps: object[], trigger: object = { type: "row_added" }) {
    const { id } = ok(await boris.post(`/api/databases/${db}/automations`, { name: "R", enabled: true, trigger, steps })).json().automation;
    return () => app.db.select().from(automationRuns).where(eq(automationRuns.automationId, id)).all().at(-1);
  }
  async function databaseForm(db: { id: string; title: string }, questions = [db.title]) {
    const config = { questions: questions.map((propertyId) => ({ propertyId })) };
    const { token } = ok(await boris.put(`/api/databases/${db.id}/form`, { config })).json().form;
    return async (answers: Record<string, unknown>) => {
      ok(await new Client(app).post(`/api/database-forms/${token}`, { now: NOW, answers }));
      await app.automations.idle();
    };
  }
  const addRow = async (db: string, title: string, values: object = {}) => {
    ok(await boris.post(`/api/databases/${db}/rows`, { title, values }));
    await app.automations.idle();
  };

  it("takes an answer to a button's public form as one part, spaces included", async () => {
    const answer = await buttonForm([hook("{{form.Note}}")]);
    ok(await answer("door bell"));
    ok(await answer(UP));
    expect(seen).toEqual(["/api/webhook/door%20bell", `/api/webhook/${UP_ESCAPED}`]);
    const refused = await answer("..");
    expect([refused.statusCode, refused.json().error, seen.length]).toEqual([400, "bad_url", 2]);
  });

  it("also by way of the title of the row it made", async () => {
    const db = await makeDb("Orders");
    const answer = await buttonForm([{ type: "add_row", databaseId: db.id, values: { [db.title]: "{{form.Note}}" } }, hook("{{created.title}}")]);
    ok(await answer(UP));
    expect(seen).toEqual([`/api/webhook/${UP_ESCAPED}`]);
  });

  it("leaves the answers of somebody signed in as they are", async () => {
    const page = await boris.createPage(ws, "Own");
    const config = { form: { title: "F", fields: [{ id: "f1", label: "Note", type: "text", required: false }] }, steps: [hook("{{form.Note}}")] };
    ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config } }] } }));
    ok(await boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: "btn-1" }, form: { f1: "a/b" }, now: NOW }));
    expect(seen).toEqual(["/api/webhook/a/b"]);
  });

  it("takes the cells that a public form fills as one part in a routine, whoever set it off", async () => {
    const db = await makeDb("Orders");
    const kind = await column(db.id, "Kind");
    const both = await column(db.id, "Both", "formula", { expression: 'prop("Kind")' });
    const run = await routine(db.id, [
      hook("1/{{row.title}}"),
      hook("2/{{page.title}}"),
      hook("3/{{row.Kind}}"),
      hook(`4/{{row.${kind}}}`),
      hook('5/{{= prop("Kind")}}'),
      hook('6/{{= prop("Both")}}'),
    ]);
    expect(both).toBeTruthy();
    // Nobody asks for these columns yet: they are the author's own.
    await addRow(db.id, "a/b", { [kind]: "c/d" });
    expect(seen.splice(0)).toEqual(["1/a/b", "2/a/b", "3/c/d", "4/c/d", "5/c/d", "6/c/d"].map((rest) => `/api/webhook/${rest}`));

    const answer = await databaseForm(db, [db.title, kind]);
    await answer({ [db.title]: UP, [kind]: "c/d" });
    const escaped = [`1/${UP_ESCAPED}`, `2/${UP_ESCAPED}`, "3/c%2Fd", "4/c%2Fd", "5/c%2Fd", "6/c%2Fd"].map((rest) => `/api/webhook/${rest}`);
    expect(seen.splice(0)).toEqual(escaped);
    // A row that somebody adds by hand may hold a copy of an answer: it can't be told from one.
    await addRow(db.id, UP, { [kind]: "c/d" });
    expect(seen.splice(0)).toEqual(escaped);

    await answer({ [db.title]: "..", [kind]: "x" });
    expect(run()).toMatchObject({ status: "error" });
    expect(seen).toEqual([]);
  });

  it("also by way of a title made of such a cell, and of a related row", async () => {
    const db = await makeDb("Orders");
    const log = await boris.createPage(ws, "Log");
    const other = await makeDb("Deliveries");
    const order = await column(other.id, "Order", "relation", { databaseId: db.id });
    await routine(db.id, [{ type: "create_page", parentId: log, title: "{{row.title}}" }, hook("{{created.title}}")]);
    await routine(other.id, [hook('{{= prop("Order")}}')]);
    const answer = await databaseForm(db);
    await answer({ [db.title]: UP });
    expect(seen.splice(0)).toEqual([`/api/webhook/${UP_ESCAPED}`]);
    const made = (ok(await boris.post(`/api/databases/${db.id}/query`, {})).json().rows as { id: string }[])[0]!;
    await addRow(other.id, "Tuesday", { [order]: [made.id] });
    expect(seen).toEqual([`/api/webhook/${UP_ESCAPED}`]);
  });

  it("also once a step before has copied it to another cell", async () => {
    const db = await makeDb("Orders");
    const copy = await column(db.id, "Copy");
    const both = await column(db.id, "Both");
    const copying = (to: string, text: string) => ({ type: "update_row", values: { [to]: text } });
    const other = `${base.replace("127.0.0.1", "localhost")}/elsewhere`;
    await routine(db.id, [copying(copy, "{{row.title}}"), copying(both, 'of-{{= prop("Copy")}}'), hook("{{row.Copy}}"), hook("{{row.Both}}")]);
    await addRow(db.id, "a/b");
    expect(seen.splice(0)).toEqual(["/api/webhook/a/b", "/api/webhook/of-a/b"]);
    const answer = await databaseForm(db);
    await answer({ [db.title]: UP });
    expect(seen.splice(0)).toEqual([`/api/webhook/${UP_ESCAPED}`, `/api/webhook/of-${UP_ESCAPED}`]);
    // It counts as a stranger's also when somebody of the team sets the steps off: it isn't led on to another server.
    const later = await routine(db.id, [copying(copy, "{{row.title}}"), hook("go?to={{row.Copy}}")]);
    await addRow(db.id, other);
    expect(later()).toMatchObject({ status: "error", error: expect.stringContaining("il renvoie vers un autre serveur") });
    expect(seen.filter((url) => url === "/elsewhere")).toEqual([]);
  });

  it("never lets a form's cell choose the server, while a row of one's own may name the whole address", async () => {
    const db = await makeDb("Orders");
    const run = await routine(db.id, [{ type: "webhook", url: `${base}{{row.title}}` }]);
    const own = await routine(db.id, [{ type: "webhook", url: "{{row.title}}" }]);
    await addRow(db.id, `${base}/api/own/a/b`);
    expect(own()).toMatchObject({ status: "ok" });
    expect(seen.splice(0)).toEqual(["/api/own/a/b"]);
    const answer = await databaseForm(db);
    await answer({ [db.title]: `@localhost:${(server.address() as AddressInfo).port}/other` });
    await answer({ [db.title]: `${base}/other` });
    expect([run()?.status, own()?.status]).toEqual(["error", "error"]);
    expect(own()?.error).toContain(tIn("fr", "button.webhookServer"));
    expect(seen).toEqual([]);
  });

  describe("by way of a calendar, where whoever sends an invitation chooses its words", () => {
    /** As the calendar plugins add a row for an event. */
    const invited = async (db: string, title: string, values: object = {}) => {
      const headers = { [ACT_AS_HEADER]: await boris.id(), [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader("integration", "caldav") };
      ok(await app.inject({ method: "POST", url: `/api/databases/${db}/rows`, headers, payload: { title, values, templateId: null } }));
      await app.automations.idle();
    };

    it("takes what its rows hold as one part, whichever column it stands in", async () => {
      const db = await makeDb("Calendar");
      const place = await column(db.id, "Place");
      await column(db.id, "Both", "formula", { expression: 'prop("Place")' });
      await routine(db.id, [hook("1/{{row.title}}"), hook("2/{{page.title}}"), hook("3/{{row.Place}}"), hook('4/{{= prop("Both")}}')]);
      await addRow(db.id, "a/b", { [place]: "c/d" });
      expect(seen.splice(0)).toEqual(["1/a/b", "2/a/b", "3/c/d", "4/c/d"].map((rest) => `/api/webhook/${rest}`));

      const escaped = [`1/${UP_ESCAPED}`, `2/${UP_ESCAPED}`, "3/c%2Fd", "4/c%2Fd"].map((rest) => `/api/webhook/${rest}`);
      await invited(db.id, UP, { [place]: "c/d" });
      expect(seen.splice(0)).toEqual(escaped);
      // From then on for every row: one that somebody adds by hand may hold a copy of an event.
      await addRow(db.id, UP, { [place]: "c/d" });
      expect(seen).toEqual(escaped);
    });

    it("but not where a person adds the rows by hand in a plugin, on the map say", async () => {
      const db = await makeDb("Places");
      await routine(db.id, [{ type: "webhook", url: "{{row.title}}" }]);
      const headers = { [ACT_AS_HEADER]: await boris.id(), [INTERNAL_HEADER]: INTERNAL_SECRET, ...originHeader("integration", "map") };
      ok(await app.inject({ method: "POST", url: `/api/databases/${db.id}/rows`, headers, payload: { title: "Colosseo", values: {} } }));
      await app.automations.idle();
      seen.splice(0);
      await addRow(db.id, `${base}/api/own/a/b`);
      expect(seen).toEqual(["/api/own/a/b"]);
    });

    it("also in a formula of a row that is linked to an event", async () => {
      const db = await makeDb("Calendar");
      const notes = await makeDb("Notes");
      const event = await column(notes.id, "Event", "relation", { databaseId: db.id });
      await routine(notes.id, [hook('{{= prop("Event")}}/{{row.title}}')]);
      await invited(db.id, UP);
      const made = (ok(await boris.post(`/api/databases/${db.id}/query`, {})).json().rows as { id: string }[])[0]!;
      await addRow(notes.id, "a/b", { [event]: [made.id] });
      // The title of the note is the team's own.
      expect(seen).toEqual([`/api/webhook/${UP_ESCAPED}/a/b`]);
    });

    it("also when one of its rows is chosen in a button's form, while one of a database of one's own goes as it is", async () => {
      const db = await makeDb("Calendar");
      const own = await makeDb("Rooms");
      const notes = await makeDb("Notes");
      const source = async (name: string, databaseId: string) => ({ databaseId: notes.id, propertyId: await column(notes.id, name, "relation", { databaseId }) });
      const fields = [
        { id: "f1", label: "Event", type: "select", required: false, source: await source("Event", db.id) },
        { id: "f2", label: "Room", type: "select", required: false, source: await source("Room", own.id) },
      ];
      const page = await boris.createPage(ws, "Own");
      const press = async (steps: object[], form: object) => {
        ok(await boris.put(`/api/pages/${page}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "btn-1", config: { form: { title: "F", fields }, steps } } }] } }));
        return boris.post("/api/buttons/run", { source: { kind: "block", pageId: page, blockId: "btn-1" }, form, now: NOW });
      };
      const rowOf = async (database: string, title: string) => (ok(await boris.post(`/api/databases/${database}/query`, {})).json().rows as { id: string; title: string }[]).find((r) => r.title === title)!.id;
      const elsewhere = `${base.replace("127.0.0.1", "localhost")}/elsewhere`;
      await invited(db.id, UP);
      await invited(db.id, elsewhere);
      await addRow(own.id, "a/b");
      const chosen = { f1: await rowOf(db.id, UP), f2: await rowOf(own.id, "a/b") };

      ok(await press([hook("{{form.Event}}/on"), hook("{{form.room}}/on")], chosen));
      expect(seen.splice(0)).toEqual([`/api/webhook/${UP_ESCAPED}/on`, "/api/webhook/a/b/on"]);
      // Also as the title of the row that a step makes of it.
      ok(await press([{ type: "add_row", databaseId: own.id, values: { [own.title]: "{{form.event}}" } }, hook("{{created.title}}")], chosen));
      expect(seen.splice(0)).toEqual([`/api/webhook/${UP_ESCAPED}`]);
      // It neither chooses the server nor leads on to another one.
      const other = { f1: await rowOf(db.id, elsewhere) };
      const whole = await press([{ type: "webhook", url: "{{form.Event}}" }], other);
      expect([whole.statusCode, whole.json().error, seen.length]).toEqual([400, "bad_url", 0]);
      expect((await press([hook("go?to={{form.Event}}")], other)).statusCode).toBe(502);
      expect(seen).toEqual([expect.stringMatching(/^\/api\/webhook\/go/)]);
    });

    it("also where the routine copies them out of a space of others, and the copy is noted as both", async () => {
      const alice = await inviteUser(app, boris, { name: "Alice", email: "alice@example.com", password: "alice-password" });
      const team = ok(await boris.post("/api/workspaces", { name: "Team" })).json().workspace.id as string;
      ok(await boris.put(`/api/workspaces/${team}/members`, { userId: await alice.id(), role: "editor" }));
      const db = await makeDb("Meetings", team);
      const mine = await makeDb("Mine");
      await routine(db.id, [
        { type: "add_row", databaseId: mine.id, values: { [mine.title]: "{{row.title}}" } },
        { type: "add_row", databaseId: mine.id, values: { [mine.title]: "Looked at" } },
        hook("{{row.title}}"),
      ]);
      await routine(db.id, [{ type: "add_row", databaseId: mine.id, values: { [mine.title]: "again-{{row.title}}" } }, hook("{{created.title}}")]);
      const marks = async () =>
        Object.fromEntries(
          (ok(await boris.post(`/api/databases/${mine.id}/query`, {})).json().rows as { id: string; title: string }[]).map((r) => [
            r.title,
            [isOutside(app.db, r.id), app.db.select().from(carriedWords).where(eq(carriedWords.pageId, r.id)).all().map((c) => c.workspaceId)],
          ]),
        );
      // Alice's own words are the team's: they go into the address as they are, and stay hers in the copy.
      ok(await alice.post(`/api/databases/${db.id}/rows`, { title: "a/b" }));
      await app.automations.idle();
      expect(seen.splice(0).sort()).toEqual(["/api/webhook/a/b", "/api/webhook/again-a/b"]);
      expect(await marks()).toEqual({ "a/b": [false, [team]], "again-a/b": [false, [team]], "Looked at": [false, []] });

      await invited(db.id, UP);
      expect(seen.sort()).toEqual([`/api/webhook/${UP_ESCAPED}`, `/api/webhook/again-${UP_ESCAPED}`]);
      expect(await marks()).toMatchObject({ [UP]: [true, [team]], [`again-${UP}`]: [true, [team]], "Looked at": [false, []] });
    });

    it("never lets it choose the server, nor lead on to another one", async () => {
      const db = await makeDb("Calendar");
      const whole = await routine(db.id, [{ type: "webhook", url: "{{row.title}}" }]);
      const on = await routine(db.id, [hook("go?to={{row.title}}")]);
      await invited(db.id, `${base.replace("127.0.0.1", "localhost")}/elsewhere`);
      expect(whole()).toMatchObject({ status: "error", error: expect.stringContaining("calendrier") });
      expect(on()).toMatchObject({ status: "error", error: expect.stringContaining("il renvoie vers un autre serveur") });
      expect(seen).toEqual([expect.stringMatching(/^\/api\/webhook\/go/)]);
    });
  });

  describe("and led on to another server", () => {
    const other = () => `${base.replace("127.0.0.1", "localhost")}/elsewhere`;

    it("isn't followed for somebody without an account", async () => {
      const answer = await buttonForm([hook("go?to={{form.Note}}")]);
      expect((await answer(other())).statusCode).toBe(502);
      expect(seen).toHaveLength(1);
      // On the same server it is, as before.
      ok(await answer(`${base}/here`));
      expect(seen.slice(1)).toEqual([expect.stringMatching(/^\/api\/webhook\/go/), "/here"]);
    });

    it("isn't followed for a routine that an answer set off, or that uses one, and is for the author's own", async () => {
      const db = await makeDb("Orders");
      const done = await column(db.id, "Done", "checkbox");
      const to = await column(db.id, "To");
      await routine(db.id, [hook(`go?to=${encodeURIComponent(other())}`)]);
      const later = await routine(db.id, [hook("go?to={{row.To}}")], { type: "property_changed", propertyId: done });
      await addRow(db.id, "Own");
      expect(seen.splice(0)).toEqual([expect.stringMatching(/^\/api\/webhook\/go/), "/elsewhere"]);

      const answer = await databaseForm(db, [db.title, to]);
      await answer({ [db.title]: "Answer", [to]: other() });
      expect(seen.splice(0)).toEqual([expect.stringMatching(/^\/api\/webhook\/go/)]);
      // Somebody of the team changes the row afterwards: the address is still the stranger's.
      const row = (ok(await boris.post(`/api/databases/${db.id}/query`, {})).json().rows as { id: string; title: string }[]).find((r) => r.title === "Answer")!;
      ok(await boris.patch(`/api/databases/${db.id}/rows/${row.id}`, { values: { [done]: true } }));
      await app.automations.idle();
      expect(later()).toMatchObject({ status: "error", error: expect.stringContaining("il renvoie vers un autre serveur") });
      expect(seen).toEqual([expect.stringMatching(/^\/api\/webhook\/go/)]);
    });
  });
});

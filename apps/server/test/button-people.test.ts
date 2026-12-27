import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import type { DatabaseProperty } from "@whispmind/shared";
import { users } from "../src/db/schema.js";
import { Client, inviteUser, makeApp, setupAdmin } from "./helpers.js";

/**
 * Names and addresses that steps write into a person column. Finding somebody by them says who has an account, so it finds no more
 * people than the app shows the person who runs the steps. Boris administers the server. Mia works in the space Team with Tom, and
 * shares a page there with her guest Gina. Nobody of them knows Nora, nor Omar, whose account is disabled.
 */

let app: FastifyInstance;
let boris: Client;
let mia: Client;
let gina: Client;
const ids: Record<string, string> = {};
let team: string;
/** A database in Team that Gina may edit, with a button that writes what its form asks into a person column. */
let list: string;
let col: Record<string, string>;
let page: string;

const NOW = "2026-11-02T08:30";
const ok = <T extends { statusCode: number; body: string }>(res: T): T => {
  expect(res.statusCode, res.body).toBe(200);
  return res;
};
const mail = (name: string) => `${name.toLowerCase()}@example.com`;

beforeAll(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  const member = async (name: string) => {
    const c = await inviteUser(app, boris, { name, email: mail(name), password: "a-long-password", locale: "en" });
    ids[name] = await c.id();
    return c;
  };
  ids.Boris = await boris.id();
  mia = await member("Mia");
  for (const name of ["Tom", "Nora", "Omar"]) await member(name);
  app.db.update(users).set({ disabled: true }).where(eq(users.id, ids.Omar!)).run();
  team = ok(await mia.post("/api/workspaces", { name: "Team" })).json().workspace.id;
  ok(await mia.put(`/api/workspaces/${team}/members`, { userId: ids.Tom, role: "editor" }));

  const { id, properties } = ok(await mia.post("/api/databases", { workspaceId: team, parentId: null, title: "Tasks" })).json().database;
  list = id;
  col = { title: properties.find((p: DatabaseProperty) => p.type === "title").id };
  for (const [name, type] of [["Who", "person"], ["Checked by", "person"], ["Note", "text"]] as const)
    col[name] = ok(await mia.post(`/api/databases/${list}/properties`, { name, type })).json().property.id;
  page = await mia.createPage(team, "Board");
  const invited = ok(await mia.post(`/api/pages/${page}/guests`, { email: "gina@outside.example", role: "editor" })).json().url as string;
  gina = new Client(app);
  ok(await gina.post(`/api/invitations/${invited.split("/invite/")[1]}/accept`, { name: "Gina", email: "gina@outside.example", password: "a-long-password", locale: "en" }));
  ids.Gina = await gina.id();
  ok(await mia.put(`/api/pages/${list}/shares`, { userId: ids.Gina, role: "editor" }));
});
afterAll(() => app.close());

const ask = (type: string, more: object = {}) => ({ id: "f1", label: "Name", type, required: false, ...more });
const adding = (who: string, title = "Added") => ({ type: "add_row", databaseId: list, values: { [col.title!]: title, [col.Who!]: who } });
async function buttonOn(steps: unknown[], fields: unknown[] = [ask("text")], id = page) {
  const config = { label: "Add", steps, form: { title: "Who", fields } };
  ok(await mia.put(`/api/pages/${id}/content`, { content: { type: "doc", content: [{ type: "buttonBlock", attrs: { id: "b1", config } }] } }));
}
/** What a person gets who presses the button and answers this. */
async function press(client: Client, answer: unknown) {
  const res = await client.post("/api/buttons/run", { now: NOW, source: { kind: "block", pageId: page, blockId: "b1" }, form: { f1: answer } });
  return { ...(res.json() as { error?: string; message?: string; created: { id: string }[] }), status: res.statusCode };
}
const cellOf = async (row: string, column = "Who") => (ok(await mia.get(`/api/databases/${list}/rows/${row}`)).json().row.values[col[column]!] ?? []) as string[];
async function found(client: Client, answer: unknown): Promise<string[] | null> {
  const res = await press(client, answer);
  if (res.status === 200) return cellOf(res.created[0]!.id);
  expect(res).toMatchObject({ status: 400, error: "unknown_person" });
  return null;
}

describe("a name that somebody signed in gives", () => {
  it("finds a guest only the people of the pages they share", async () => {
    await buttonOn([adding("{{form.Name}}")]);
    for (const [name, id] of [["Mia", ids.Mia], [mail("Mia"), ids.Mia], ["MIA@example.com", ids.Mia], ["Gina", ids.Gina], ["me", ids.Gina]]) expect(await found(gina, name)).toEqual([id]);
    // One answer, whether there is such an account or not.
    const nobody = await press(gina, "nobody@example.com");
    expect(nobody).toMatchObject({ status: 400, error: "unknown_person", message: "Step 1: No user named “nobody@example.com”." });
    for (const name of ["Nora", mail("Nora"), mail("Tom"), "Tom", mail("Boris"), "Omar", mail("Omar")])
      expect(await press(gina, name)).toEqual({ ...nobody, message: nobody.message!.replace("nobody@example.com", name) });
    // Nor among others, who are known.
    expect(await found(gina, "Mia, Tom")).toBeNull();
    expect((await gina.get(`/api/users/lookup?email=${mail("Nora")}`)).statusCode).toBe(403);
  });

  it("finds a member their directory, and anybody by the exact address, as when they share a page", async () => {
    await buttonOn([adding("{{form.Name}}")]);
    expect(await found(mia, "Tom, Gina")).toEqual([ids.Tom, ids.Gina]);
    expect(await found(mia, "Nora@Example.com")).toEqual([ids.Nora]);
    expect(await found(mia, "Nora")).toBeNull();
    expect(await found(mia, "nora@example")).toBeNull();
    // As the app's own lookup, which leaves out disabled accounts.
    expect(await found(mia, mail("Omar"))).toBeNull();
    expect((await mia.get(`/api/users/lookup?email=${mail("Omar")}`)).statusCode).toBe(404);
  });

  it("finds an administrator everyone", async () => {
    ok(await mia.put(`/api/workspaces/${team}/members`, { userId: ids.Boris, role: "editor" }));
    await buttonOn([adding("{{form.Name}}")]);
    expect(await found(boris, `Nora, ${mail("Omar")}`)).toEqual([ids.Nora, ids.Omar]);
    expect(await found(boris, "Nobody")).toBeNull();
  });

  it("isn't asked for where there is an id: of a person question, of the author, or of the row's people", async () => {
    await buttonOn([adding(`{{form.Name}}, ${ids.Omar}`)], [ask("person")]);
    expect(await found(gina, [ids.Nora])).toEqual([ids.Nora, ids.Omar]);

    // Gina sees Nora's name in the row, but doesn't have her in her directory: her button still passes her on.
    const row = ok(await mia.post(`/api/databases/${list}/rows`, { title: "Task", values: { [col.Who!]: [ids.Nora, ids.Tom] } })).json().row.id as string;
    for (const text of ["{{row.Who}}", `{{ROW.who}}, {{me}}`, `{{row.${col.Who}}}`]) {
      const config = { label: "Hand on", steps: [{ type: "update_row", values: { [col["Checked by"]!]: text, [col.Note!]: "{{row.Who}}" } }], form: null };
      const propertyId = ok(await mia.post(`/api/databases/${list}/properties`, { name: `Hand on ${text}`, type: "button", config: { button: config } })).json().property.id;
      ok(await gina.post("/api/buttons/run", { now: NOW, source: { kind: "column", databaseId: list, rowId: row, propertyId } }));
      expect(await cellOf(row, "Checked by")).toEqual([ids.Nora, ids.Tom, ...(text.includes("me") ? [ids.Gina] : [])]);
      expect(await cellOf(row, "Note")).toBe("Nora, Tom");
    }
  });

  it("isn't asked for either where a formula takes people from the row", async () => {
    // Somebody else of the name of a person whom Gina knows, too.
    const other = await inviteUser(app, boris, { name: "Mia", email: "mia.two@example.com", password: "a-long-password", locale: "en" });
    ids["Mia Two"] = await other.id();
    const next = ok(await mia.post(`/api/databases/${list}/properties`, { name: "Next", type: "formula", config: { expression: 'if(prop("Note") == "x", "", prop("Who"))' } })).json().property.id as string;
    const handOn = async (text: string, who: string[], client = gina) => {
      const row = ok(await mia.post(`/api/databases/${list}/rows`, { title: "Task", values: { [col.Who!]: who.map((one) => ids[one]) } })).json().row.id as string;
      const config = { label: "Hand on", steps: [{ type: "update_row", values: { [col["Checked by"]!]: text } }], form: { title: "Who", fields: [ask("text")] } };
      const propertyId = ok(await mia.post(`/api/databases/${list}/properties`, { name: `Hand on ${text}`, type: "button", config: { button: config } })).json().property.id as string;
      const res = await client.post("/api/buttons/run", { now: NOW, source: { kind: "column", databaseId: list, rowId: row, propertyId }, form: { f1: "Nora" } });
      ok(await mia.delete(`/api/databases/${list}/properties/${propertyId}`));
      return res.statusCode === 200 ? cellOf(row, "Checked by") : (res.json() as { message: string }).message;
    };
    const refusal = "Step 1: No user named “Nora”.";
    for (const text of ['{{= prop("Who")}}', '{{= if(prop("Note") == "x", "", prop("Who"))}}', '{{= prop("Next")}}', '{{= prop("Who")}}, {{me}}'])
      expect(await handOn(text, ["Nora", "Omar"]), text).toEqual([ids.Nora, ids.Omar, ...(text.includes("me}}") ? [ids.Gina] : [])]);
    // The one in the row, not another one of that name.
    expect(await handOn('{{= prop("Who")}}', ["Mia Two"])).toEqual([ids["Mia Two"]]);
    expect(await handOn('{{= prop("Who")}}', ["Mia"])).toEqual([ids.Mia]);
    // Only whom the formula reads there: neither a name that is written, nor one that stands elsewhere in the row.
    for (const text of ['{{= "Nora"}}', "Nora", '{{form.Name}}, {{= prop("Note")}}']) expect(await handOn(text, ["Nora"]), text).toBe(refusal);
    expect(await handOn('{{form.Name}}, {{= prop("Who")}}', ["Tom"])).toBe(refusal);
    // An address is no name, though the name stands in the row.
    expect(await handOn(`${mail("Nora")}, {{= prop("Who")}}`, ["Nora"])).toBe(`Step 1: No user named “${mail("Nora")}”.`);
    ok(await mia.delete(`/api/databases/${list}/properties/${next}`));
  });

  it("counts once however often it is given, and there are at most 100", async () => {
    await buttonOn([adding("{{form.Name}}")]);
    expect(await found(mia, Array(5000).fill("Tom").join(", "))).toEqual([ids.Tom]);
    const many = await press(mia, ["Tom", ...Array.from({ length: 100 }, (_, i) => `Nobody ${i}`)].join(","));
    expect(many).toMatchObject({ status: 400, error: "invalid_value" });
    expect(await press(mia, ["Tom", ...Array.from({ length: 99 }, (_, i) => `Nobody ${i}`)].join(","))).toMatchObject({ error: "unknown_person" });
  });

  it("goes by the directory of the person a routine runs as", async () => {
    const routine = async (who: string) => {
      const steps = [{ type: "add_row", databaseId: list, values: { [col.title!]: `From a routine: ${who}`, [col.Who!]: who } }];
      const made = ok(await mia.post("/api/automations", { name: "Add", trigger: { type: "manual" }, steps, enabled: true })).json().automation.id as string;
      ok(await mia.post(`/api/automations/${made}/run`, {}));
      await app.automations.idle();
      const run = ok(await mia.get(`/api/automations/${made}`)).json().automation.runs[0] as { status: string; error: string | null };
      const rows = ok(await mia.post(`/api/databases/${list}/query`, {})).json().rows as { title: string; values: Record<string, string[] | null> }[];
      return { ...run, who: rows.find((r) => r.title === `From a routine: ${who}`)?.values[col.Who!] };
    };
    expect(await routine("Tom")).toMatchObject({ status: "ok", who: [ids.Tom] });
    expect(await routine(mail("Nora"))).toMatchObject({ status: "ok", who: [ids.Nora] });
    expect(await routine("Nora")).toMatchObject({ status: "error", error: "Step 1: No user named “Nora”.", who: undefined });
  });
});

describe("a name that somebody without an account gives", () => {
  let forms: string;
  let token: string;
  async function publish(steps: unknown[], fields?: unknown[]) {
    forms = await mia.createPage(team, "Form");
    await buttonOn(steps, fields, forms);
    token = ok(await mia.put("/api/buttons/public-link", { pageId: forms, blockId: "b1" })).json().link.token;
  }
  // Each from an address of its own, as answers from one are counted.
  let from = 0;
  const submit = (form: Record<string, unknown>) =>
    app.inject({ method: "POST", url: `/api/forms/${token}`, payload: { now: NOW, form }, remoteAddress: `10.0.0.${++from}` });
  const rowNamed = async (title: string) =>
    (ok(await mia.post(`/api/databases/${list}/query`, {})).json().rows as { id: string; title: string }[]).filter((r) => r.title === title).map((r) => r.id);

  it("finds its author's directory, and leaves the cell empty for anybody else without a word", async () => {
    await publish([adding("{{form.Name}}", "Answer {{form.Name}}"), adding("Tom", "After {{form.Name}}")]);
    const replies = new Set<string>();
    const nowhere = "00000000-0000-4000-8000-000000000000";
    for (const [name, who] of [
      ["Tom", ["Tom"]],
      [mail("Tom"), ["Tom"]],
      // Mia herself could look the address up. A visitor can't.
      [mail("Nora"), []],
      ["Nora", []],
      ["Nobody", []],
      ["nobody@example.com", []],
      ["me", []],
      [nowhere, []],
      ["Nobody, Gina, Nora", ["Gina"]],
    ] as [string, string[]][]) {
      const res = await submit({ f1: name });
      replies.add(`${res.statusCode} ${res.body}`);
      const [row, ...more] = await rowNamed(`Answer ${name}`);
      expect(more).toEqual([]);
      expect(await cellOf(row!), name).toEqual(who.map((one) => ids[one]));
      // And the steps after it run.
      expect(await rowNamed(`After ${name}`)).toHaveLength(1);
    }
    expect([...replies]).toEqual(['200 {"ok":true}']);
  });

  it("is looked up quickly, however many there are", async () => {
    await publish([adding("{{form.Name}}", "Many")]);
    const answer = ["Tom", ...Array.from({ length: 5000 }, (_, i) => `Nobody ${i}`), "Gina"].join(",");
    const began = performance.now();
    ok(await submit({ f1: answer }));
    expect(performance.now() - began).toBeLessThan(2000);
    // Of the first 100.
    expect(await cellOf((await rowNamed("Many"))[0]!)).toEqual([ids.Tom]);
  });

  it("isn't asked for by a question about people, which stays out of the form and doesn't hold it up", async () => {
    await publish([adding("{{form.Person}}", "About {{form.Name}}/{{form.Person}}")], [ask("text"), ask("person", { id: "f2", label: "Person", required: true })]);
    const shown = ok(await new Client(app).get(`/api/forms/${token}`)).json();
    expect(shown.fields.map((f: { id: string }) => f.id)).toEqual(["f1"]);
    ok(await submit({ f1: "x" }));
    // Nor is one listened to that is sent all the same.
    ok(await submit({ f1: "y", f2: [ids.Tom] }));
    for (const title of ["About x/", "About y/"]) expect(await cellOf((await rowNamed(title))[0]!)).toEqual([]);
    // Who is signed in is asked, and has to answer.
    await buttonOn([adding("{{form.Person}}")], [ask("text"), ask("person", { id: "f2", label: "Person", required: true })]);
    expect(await press(mia, "x")).toMatchObject({ status: 400, error: "form_required" });
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { zonedInstant } from "@whispmind/shared";
import { Client, makeApp, setupAdmin } from "./helpers.js";

let app: FastifyInstance;
let boris: Client;
let ws: string;
let base: string;
// A synthetic ledger, and a history database that receives a monthly snapshot of its totals.
let ledger: string;
let amount: string;
let label: string;
let viewId: string;
let history: string;
let historyTotal: string;
let historyCount: string;
let historyDate: string;

const prop = async (databaseId: string, name: string, type: string) => (await boris.post(`/api/databases/${databaseId}/properties`, { name, type, config: {} })).json().property.id as string;

beforeEach(async () => {
  app = await makeApp();
  boris = await setupAdmin(app);
  ws = await boris.personalWorkspace();
  base = await app.listen({ port: 0, host: "127.0.0.1" });
  ledger = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "Ledger" })).json().database.id;
  amount = await prop(ledger, "Amount", "number");
  label = await prop(ledger, "Label", "text");
  // The view only counts rows that have a label.
  viewId = (await boris.get(`/api/databases/${ledger}`)).json().database.views[0].id;
  expect((await boris.patch(`/api/databases/${ledger}/views/${viewId}`, { config: { filters: [{ propertyId: label, operator: "is_not_empty" }] } })).statusCode).toBe(200);
  history = (await boris.post("/api/databases", { workspaceId: ws, parentId: null, title: "History" })).json().database.id;
  historyTotal = await prop(history, "Total", "text");
  historyCount = await prop(history, "Rows", "text");
  historyDate = await prop(history, "Month", "text");
});

afterEach(async () => {
  await app.close();
});

const addLedger = (title: string, values: Record<string, unknown>) => boris.post(`/api/databases/${ledger}/rows`, { title, values });
const historyRows = async () => (await boris.get(`/api/databases/${history}`)).json().database.rows as { title: string; values: Record<string, unknown> }[];
const automationsOf = async (databaseId: string) => (await boris.get(`/api/databases/${databaseId}/automations`)).json().automations as { id: string; enabled: boolean; runs: { status: string; durationMs: number | null; error: string | null }[] }[];
const at = (d: Date, hh: number, mm: number) => zonedInstant(d.getFullYear(), d.getMonth() + 1, d.getDate(), hh, mm, "Europe/Paris");
const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const first = new Date(Date.now() + 10 * 86_400_000);
const monthly = { type: "schedule", frequency: "monthly", monthDay: first.getDate(), time: "08:00", timeZone: "Europe/Paris", startDate: day(first), endDate: null };
const snapshotSteps = (v = viewId) => [
  {
    type: "add_row",
    databaseId: history,
    values: { [historyTotal]: `{{calc.${v}.${amount}.sum}}`, [historyCount]: `{{calc.${v}.count_all}}`, [historyDate]: "{{today}}" },
  },
];

describe("scheduled snapshots of a view's totals", () => {
  it("adds one row with the view's totals per due time, none when paused or deleted", async () => {
    await addLedger("A", { [amount]: 10.1, [label]: "kept" });
    await addLedger("B", { [amount]: 20.2, [label]: "kept" });
    // No label: outside the view.
    await addLedger("C", { [amount]: 1000 });
    const made = await boris.post(`/api/databases/${ledger}/automations`, { name: "Monthly totals", trigger: monthly, steps: snapshotSteps() });
    expect(made.statusCode).toBe(200);
    const id = made.json().automation.id as string;

    await app.automations.tick(at(first, 7, 59));
    expect(await historyRows()).toHaveLength(0);
    await app.automations.tick(at(first, 8, 0));
    // The same due time again, later: nothing more.
    await app.automations.tick(at(first, 9, 30));
    const rows = await historyRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.values[historyTotal]).toBe("30.3");
    expect(rows[0]!.values[historyCount]).toBe("2");
    expect(rows[0]!.values[historyDate]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const run = (await automationsOf(ledger)).find((a) => a.id === id)!.runs[0]!;
    expect(run).toMatchObject({ status: "ok", error: null });
    expect(run.durationMs).toBeGreaterThanOrEqual(0);

    // Paused: the next month adds nothing. Deleted: it is gone.
    expect((await boris.post(`/api/automations/${id}/enabled`, { enabled: false })).statusCode).toBe(200);
    const next = new Date(first.getTime() + 31 * 86_400_000);
    await app.automations.tick(at(next, 8, 5));
    expect(await historyRows()).toHaveLength(1);
    expect((await boris.delete(`/api/automations/${id}`)).statusCode).toBe(200);
    expect(await automationsOf(ledger)).toHaveLength(0);
  });

  it("writes an empty value for a view without rows", async () => {
    await addLedger("only unlabelled", { [amount]: 5 });
    await boris.post(`/api/databases/${ledger}/automations`, { trigger: monthly, steps: snapshotSteps() });
    await app.automations.tick(at(first, 8, 0));
    const rows = await historyRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.values[historyTotal] ?? "").toBe("");
    expect(rows[0]!.values[historyCount] ?? "").toBe("");
  });

  it("fails a step that names a missing view or a calculation the column cannot make, and writes nothing", async () => {
    await addLedger("A", { [amount]: 1, [label]: "kept" });
    const gone = (await boris.post(`/api/databases/${ledger}/automations`, { name: "Gone", trigger: monthly, steps: snapshotSteps("no-such-view") })).json().automation;
    const wrong = (
      await boris.post(`/api/databases/${ledger}/automations`, {
        name: "Wrong",
        trigger: monthly,
        steps: [{ type: "add_row", databaseId: history, values: { [historyTotal]: `{{calc.${viewId}.${label}.sum}}` } }],
      })
    ).json().automation;
    await app.automations.tick(at(first, 8, 0));
    expect(await historyRows()).toHaveLength(0);
    const list = await automationsOf(ledger);
    expect(list.find((a) => a.id === gone.id)!.runs[0]).toMatchObject({ status: "error", error: expect.stringMatching(/no longer exists/) });
    expect(list.find((a) => a.id === wrong.id)!.runs[0]).toMatchObject({ status: "error", error: expect.stringMatching(/^Step 1/) });
  });

  it("answers a calculation over a view's filtered rows through the query route", async () => {
    const empty = await boris.post(`/api/databases/${ledger}/query`, { viewId, calc: { propertyId: amount, fn: "sum" } });
    expect(empty.json()).toMatchObject({ total: 0, calc: null });
    await addLedger("A", { [amount]: 2.5, [label]: "kept" });
    const sum = (await boris.post(`/api/databases/${ledger}/query`, { viewId, calc: { propertyId: amount, fn: "sum" } })).json();
    expect(sum).toMatchObject({ total: 1, calc: { kind: "number", value: 2.5 } });
    expect((await boris.post(`/api/databases/${ledger}/query`, { viewId, calc: { propertyId: label, fn: "sum" } })).statusCode).toBe(400);
    expect((await boris.post(`/api/databases/${ledger}/query`, { viewId, calc: { propertyId: null, fn: "sum" } })).statusCode).toBe(400);
  });

  it("logs a run with nothing left to do as skipped", async () => {
    const link = (await boris.post(`/api/databases/${ledger}/automations`, { trigger: { type: "row_added" }, steps: [{ type: "open", url: "/page/x" }] })).json().automation;
    await addLedger("A", {});
    await app.automations.idle();
    expect((await automationsOf(ledger)).find((a) => a.id === link.id)!.runs[0]).toMatchObject({ status: "skipped", error: null });
  });
});

describe("automations through MCP", () => {
  async function connect(readOnly: boolean) {
    const bearer = (await boris.post("/api/tokens", { name: "Claude", workspaceIds: [ws], readOnly, expiresInDays: null })).json().token as string;
    const client = new McpClient({ name: "test", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${bearer}` } } }));
    return client;
  }
  const call = async (client: McpClient, name: string, args: Record<string, unknown> = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { error: res.isError ?? false, text: res.content[0]!.text, json: () => JSON.parse(res.content[0]!.text) };
  };

  it("creates, lists, pauses, edits and deletes an automation that adds the monthly snapshot", async () => {
    const client = await connect(false);
    try {
      await addLedger("A", { [amount]: 4, [label]: "kept" });
      const created = await call(client, "create_database_automation", { databaseId: ledger, name: "Monthly totals", trigger: monthly, steps: snapshotSteps() });
      expect(created.error, created.text).toBe(false);
      const id = created.json().automation.id as string;
      await app.automations.tick(at(first, 8, 0));
      await app.automations.tick(at(first, 8, 0));
      expect((await historyRows()).map((r) => r.values[historyTotal])).toEqual(["4"]);

      const listed = (await call(client, "list_database_automations", { databaseId: ledger })).json().automations;
      expect(listed).toHaveLength(1);
      expect(listed[0]).toMatchObject({ id, enabled: true, latestRunFailed: false, runs: [{ status: "ok" }] });

      expect((await call(client, "update_database_automation", { databaseId: ledger, automationId: id, enabled: false })).json().automation.enabled).toBe(false);
      const renamed = await call(client, "update_database_automation", { databaseId: ledger, automationId: id, name: "Totals" });
      expect(renamed.json().automation).toMatchObject({ name: "Totals", enabled: false, steps: snapshotSteps() });

      expect((await call(client, "update_database_automation", { databaseId: history, automationId: id, enabled: true })).error).toBe(true);
      expect((await call(client, "delete_database_automation", { databaseId: ledger, automationId: id })).json()).toEqual({ deleted: true, automationId: id });
      expect((await call(client, "list_database_automations", { databaseId: ledger })).json().automations).toEqual([]);
    } finally {
      await client.close();
    }
  });

  it("refuses webhook and open steps, and shows webhooks set up in the app without their address", async () => {
    const client = await connect(false);
    try {
      for (const step of [{ type: "webhook", url: "https://example.org/hook" }, { type: "open", url: "/page/x" }]) {
        const refused = await call(client, "create_database_automation", { databaseId: ledger, trigger: { type: "row_added" }, steps: [step] });
        expect(refused.error).toBe(true);
      }
      const inApp = (await boris.post(`/api/databases/${ledger}/automations`, { name: "Hook", enabled: true, trigger: { type: "row_added" }, steps: [{ type: "webhook", url: "https://example.org/secret-path", body: "{}" }] })).json().automation;
      const listed = (await call(client, "list_database_automations", { databaseId: ledger })).json().automations;
      expect(listed[0].steps).toEqual([{ type: "webhook", url: "[redacted]" }]);
      expect(JSON.stringify(listed)).not.toContain("secret-path");
      // Pausing it keeps the step; the stored address is untouched.
      await call(client, "update_database_automation", { databaseId: ledger, automationId: inApp.id, enabled: false });
      expect((await boris.get(`/api/databases/${ledger}/automations`)).json().automations[0].steps[0].url).toBe("https://example.org/secret-path");
    } finally {
      await client.close();
    }
  });

  it("lets a read-only token list, not write", async () => {
    const client = await connect(true);
    try {
      expect((await call(client, "list_database_automations", { databaseId: ledger })).error).toBe(false);
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names).toContain("list_database_automations");
      expect(names).not.toContain("create_database_automation");
    } finally {
      await client.close();
    }
  });

  it("names the failing view in the log, so an agent sees why a run failed", async () => {
    const client = await connect(false);
    try {
      const created = await call(client, "create_database_automation", { databaseId: ledger, trigger: monthly, steps: snapshotSteps("no-such-view") });
      await app.automations.tick(at(first, 8, 0));
      const [a] = (await call(client, "list_database_automations", { databaseId: ledger })).json().automations;
      expect(a).toMatchObject({ id: created.json().automation.id, latestRunFailed: true });
      expect(a.runs[0].error).toMatch(/no longer exists/);
      expect(await historyRows()).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
});

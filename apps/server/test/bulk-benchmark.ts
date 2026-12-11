import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { makeApp, setupAdmin } from "./helpers.js";

type Mode = "unit" | "bulk" | "guarded";
type Counters = { mcp: number; rest: number; requestBytes: number; responseBytes: number; paceMs: number };
type Phase = Counters & { elapsedMs: number };
type Sample = { setup: Phase; create: Phase; prepare: Phase; update: Phase; verify: Phase; recovery: Phase; total: Phase };

const sizes = [5, 30, 100];
const modes: Mode[] = ["unit", "bulk", "guarded"];
const zero = (): Counters => ({ mcp: 0, rest: 0, requestBytes: 0, responseBytes: 0, paceMs: 0 });
const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");

async function trial(n: number, mode: Mode, creationOnly = false): Promise<Sample> {
  const app = await makeApp();
  const counters = zero();
  const restTimes: number[] = [];
  let bearer = "";
  // Count actual injected API requests with the original benchmark token (including reads and retries).
  app.addHook("onResponse", async req => {
    if (bearer && req.url.startsWith("/api/") && req.headers.authorization === "Bearer " + bearer) {
      counters.rest++;
      restTimes.push(Date.now());
    }
  });
  const admin = await setupAdmin(app);
  const spaceId = await admin.personalWorkspace();
  bearer = (await admin.post("/api/tokens", { name: "Synthetic benchmark", workspaceIds: [spaceId], readOnly: false, expiresInDays: null })).json().token;
  const base = await app.listen({ port: 0, host: "127.0.0.1" });
  const client = new McpClient({ name: "bulk-benchmark", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { authorization: "Bearer " + bearer } } }));
  // The documented default native limiter is 300 requests per sliding minute. Pace, never switch
  // tokens within a workload or bypass the limiter. Every trial is an independent synthetic fixture.
  const rate = Number(process.env.API_RATE_LIMIT ?? 300);
  async function pace(cost: number) {
    if (cost > rate) throw new Error("Benchmark batch exceeds native rate limit");
    while (true) {
      const now = Date.now();
      while (restTimes.length && restTimes[0]! <= now - 60_000) restTimes.shift();
      if (restTimes.length + cost <= rate) return;
      const wait = restTimes[restTimes.length + cost - rate - 1]! + 60_100 - now;
      const started = performance.now();
      await delay(Math.max(1, wait));
      counters.paceMs += performance.now() - started;
    }
  }
  async function invoke(name: string, args: Record<string, unknown>, cost = 1) {
    await pace(cost);
    const request = { name, arguments: args };
    counters.mcp++;
    counters.requestBytes += bytes(request);
    const result = await client.callTool(request) as { isError?: boolean; content: { text: string }[] };
    counters.responseBytes += bytes(result);
    expect(result.isError ?? false, result.content[0]?.text).toBe(false);
    return JSON.parse(result.content[0]!.text);
  }
  async function phase(fn: () => Promise<void>): Promise<Phase> {
    const before = { ...counters };
    const start = performance.now();
    await fn();
    return {
      elapsedMs: performance.now() - start,
      mcp: counters.mcp - before.mcp,
      rest: counters.rest - before.rest,
      requestBytes: counters.requestBytes - before.requestBytes,
      responseBytes: counters.responseBytes - before.responseBytes,
      paceMs: counters.paceMs - before.paceMs,
    };
  }
  const totalStart = performance.now();
  try {
    let sourceId = "", referenceId = "", referenceRowId = "", titleId = "", linkId = "", twinName = "";
    const setup = await phase(async () => {
      if (mode !== "unit") expect((await invoke("list_databases", { includeBulkContract: true })).bulkContract.admissionMode).toBe("v2_only");
      const source = await invoke("create_database", { spaceId, title: "Synthetic source", columns: [{ name: "Score", type: "number" }] }, 6);
      const ref = await invoke("create_database", { spaceId, title: "Synthetic reference", columns: [{ name: "Weight", type: "number" }] }, 6);
      sourceId = source.id; referenceId = ref.id;
      const schema = await invoke("get_database_schema", { databaseId: sourceId }, 2);
      titleId = schema.properties.find((p: { type: string }) => p.type === "title").id;
      const refSchema = await invoke("get_database_schema", { databaseId: referenceId }, 2);
      const weightId = refSchema.properties.find((p: { name: string }) => p.name === "Weight").id;
      referenceRowId = (await invoke("add_database_row", { databaseId: referenceId, values: { Weight: 7 } })).id;
      const link = await invoke("create_database_property", { databaseId: sourceId, name: "Reference", type: "relation", config: { databaseId: referenceId }, twoWay: true }, 5);
      linkId = link.id;
      const twinSchema = await invoke("get_database_schema", { databaseId: referenceId }, 2);
      twinName = twinSchema.properties.find((p: { id: string }) => p.id === link.config.twinPropertyId).name;
      await invoke("create_database_property", { databaseId: sourceId, name: "Weight total", type: "rollup", config: { relationPropertyId: linkId, targetPropertyId: weightId, rollupFunction: "sum" } }, 5);
      await invoke("create_database_property", { databaseId: sourceId, name: "Double", type: "formula", config: { expression: 'prop("Score") * 2' } }, 5);
    });
    const creationItems = Array.from({ length: n }, (_, i) => ({ operationId: randomUUID() as string, values: { [titleId]: "Synthetic " + i, Score: i + 1, [linkId]: [referenceRowId] } }));
    const ids: string[] = [];
    const create = await phase(async () => {
      if (mode === "unit") {
        for (const entry of creationItems) ids.push((await invoke("add_database_row", { databaseId: sourceId, values: entry.values })).id);
      } else {
        for (let i = 0; i < n; i += 30) {
          const items = creationItems.slice(i, i + 30);
          const issued = await invoke("issue_bulk_operation_ids", { databaseId: sourceId, targets: items.map(() => ({ kind: "create" })) });
          items.forEach((entry, index) => { entry.operationId = issued.operationIds[index]; });
          const result = await invoke("add_database_rows", { databaseId: sourceId, items }, items.length);
          expect(result.results.every((r: { status: string }) => r.status === "committed")).toBe(true);
          ids.push(...result.results.map((r: { rowId: string }) => r.rowId));
        }
      }
      expect(new Set(ids).size).toBe(n);
    });
    const queryRows = async (withRevision: boolean) => {
      const rows = [];
      let cursor: string | null = null;
      do {
        const result = await invoke("query_database", { databaseId: sourceId, limit: 200, ...(cursor ? { cursor } : {}), ...(withRevision ? { includeRowRevision: true } : {}) });
        expect(result.total).toBe(n);
        rows.push(...result.rows);
        cursor = result.nextCursor;
      } while (cursor);
      return rows;
    };
    let initial: { id: string; revision?: string; values: Record<string, unknown> }[] = [];
    const prepare = await phase(async () => {
      initial = await queryRows(mode === "guarded");
      expect(initial).toHaveLength(n);
      const byId = new Map(initial.map(r => [r.id, r]));
      for (let i = 0; i < n; i++) {
        const row = byId.get(ids[i]!)!;
        expect(row.values.Score).toBe(i + 1);
        expect(row.values.Double).toEqual({ kind: "number", value: (i + 1) * 2 });
        expect(row.values["Weight total"]).toEqual({ kind: "number", value: 7 });
        expect(row.values.Reference).toEqual([expect.objectContaining({ id: referenceRowId })]);
        if (mode === "guarded") expect(typeof row.revision).toBe("string");
      }
    });
    const update = await phase(async () => {
      if (creationOnly) return;
      const byId = new Map(initial.map(r => [r.id, r]));
      const updates = ids.map((rowId, i) => ({
        operationId: randomUUID() as string, rowId, values: { Score: i + 101, ...(i % 2 ? { [linkId]: null } : {}) },
        ...(mode === "guarded" ? { expectedRevision: byId.get(rowId)!.revision } : {}),
      }));
      if (mode === "unit") {
        for (const row of updates) await invoke("update_database_row", { databaseId: sourceId, rowId: row.rowId, values: row.values });
      } else {
        for (let i = 0; i < n; i += 30) {
          const items = updates.slice(i, i + 30);
          const issued = await invoke("issue_bulk_operation_ids", { databaseId: sourceId, targets: items.map(entry => ({ kind: "update", rowId: entry.rowId })) });
          items.forEach((entry, index) => { entry.operationId = issued.operationIds[index]; });
          const result = await invoke("update_database_rows", { databaseId: sourceId, items, ...(mode === "bulk" ? { conflictPolicy: "unconditional_patch" } : {}) }, items.length);
          expect(result.results.every((r: { status: string }) => r.status === "committed")).toBe(true);
        }
      }
    });
    const verify = await phase(async () => {
      const rows = creationOnly ? initial : await queryRows(false);
      const byId = new Map(rows.map(r => [r.id, r]));
      for (let i = 0; i < n; i++) {
        const row = byId.get(ids[i]!)!;
        const score = creationOnly ? i + 1 : i + 101;
        expect(row.values.Score).toBe(score);
        expect(row.values.Double).toEqual({ kind: "number", value: score * 2 });
        if (creationOnly || i % 2 === 0) expect(row.values["Weight total"]).toEqual({ kind: "number", value: 7 });
        else expect(row.values).not.toHaveProperty("Reference");
      }
      const ref = await invoke("query_database", { databaseId: referenceId });
      expect(ref.rows[0].values[twinName]).toHaveLength(creationOnly ? n : Math.ceil(n / 2));
    });
    const recovery = await phase(async () => {
      // Simulated lost reply: unit tools need reconciliation; bulk has a stable operation key.
      // This is not a claim that arbitrary title-based reconciliation is safe.
      if (mode === "unit") {
        const rows = await queryRows(false);
        expect(rows.some(r => r.id === ids[0])).toBe(true);
      } else {
        const result = await invoke("add_database_rows", { databaseId: sourceId, items: [creationItems[0]!] });
        expect(result.results[0]).toMatchObject({ status: "replayed", rowId: ids[0] });
      }
    });
    return { setup, create, prepare, update, verify, recovery, total: { ...counters, elapsedMs: performance.now() - totalStart } };
  } finally {
    await client.close();
    await app.close();
    if (app.db.$client.open) app.db.$client.close();
  }
}

function report(n: number, mode: Mode, samples: Sample[], creationOnly: boolean) {
  const phases = ["setup", "create", "prepare", "update", "verify", "recovery", "total"] as const;
  const result = Object.fromEntries(phases.map(phase => {
    const values = samples.map(s => s[phase]);
    const sorted = values.map(v => v.elapsedMs).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]!;
    return [phase, { medianMs: Math.round(median * 10) / 10, p95Ms: Math.round(p95 * 10) / 10,
      mcp: values.map(v => v.mcp), rest: values.map(v => v.rest), requestBytes: values.map(v => v.requestBytes),
      responseBytes: values.map(v => v.responseBytes), paceMs: values.map(v => Math.round(v.paceMs)) }];
  }));
  console.log("BULK_BENCH " + JSON.stringify({ n, mode, samples: samples.length, creationOnly, node: process.version, platform: process.platform, arch: process.arch, byteScope: "logical MCP request/result JSON, excluding JSON-RPC and transport framing", percentiles: "descriptive nearest-rank; small samples", result }));
}

it("benchmarks equivalent native validation over 5, 30 and 100 synthetic rows", async () => {
  for (const mode of modes) await trial(5, mode); // warmup, excluded
  for (const n of sizes) {
    const samples = new Map<Mode, Sample[]>(modes.map(mode => [mode, []]));
    // Interleave modes to reduce systematic warm-run bias, not parallel workloads.
    for (let run = 0; run < 5; run++) for (const mode of modes) samples.get(mode)!.push(await trial(n, mode));
    for (const mode of modes) report(n, mode, samples.get(mode)!, false);
  }
}, 240_000);

it("measures a paced 300-row creation fixture without evading the native limiter", async () => {
  for (const mode of ["unit", "bulk"] as const) report(300, mode, [await trial(300, mode, true)], true);
}, 240_000);

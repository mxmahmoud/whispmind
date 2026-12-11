/**
 * Measures event-loop availability during a synthetic Notion import
 * (pnpm --filter @whispmind/server exec tsx bench/import-latency.ts [--existing=5000] [--interval=0]).
 * Serves a deterministic synthetic workspace through the pinned API version, runs a standard import into a
 * file-backed database (WAL, real migrations) and reports, per import phase, the wall time and how long the
 * event loop was unable to run timers. Opt-in only: it is not part of the required checks.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDb } from "../src/db/index.js";
import { pages } from "../src/db/schema.js";
import { startScaledNotion } from "../test/notion-scale-fixture.js";

const arg = (name: string, fallback: number) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split("=")[1]) : fallback;
};
const EXISTING = arg("existing", 5000);
const INTERVAL = arg("interval", 0);

const notion = await startScaledNotion();
const notionUrl = notion.url;

// --- App under test --------------------------------------------------------------------------
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "whispmind-import-bench-"));
const db = openDb(path.join(dataDir, "nootion.db"));
const config = loadConfig({
  APP_SECRET: "bench-secret-0123456789", APP_URL: "http://localhost:3000", DATA_DIR: dataDir, DEMO_PAGE: "false", UPDATE_CHECK: "false",
  NOTION_API_URL: notionUrl, NOTION_REQUEST_INTERVAL: String(INTERVAL),
});
const phaseMarks: { phase: string; at: number }[] = [];
const realWrite = process.stdout.write.bind(process.stdout);
process.stdout.write = ((chunk: string | Uint8Array) => {
  const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString();
  for (const line of text.split("\n")) {
    const hit = /"time":(\d+).*"msg":"Notion import: (\w+)"/.exec(line);
    if (hit) phaseMarks.push({ phase: hit[2], at: Number(hit[1]) });
  }
  return true;
}) as typeof process.stdout.write;
const app = await buildApp({ db, config, logger: true });

let cookie = "";
const call = async (method: string, url: string, body?: unknown) => {
  const res = await app.inject({ method: method as "GET", url, payload: body as object, headers: cookie ? { cookie } : {} });
  const set = res.cookies.find((c) => c.name === "whispmind_session");
  if (set?.value) cookie = `whispmind_session=${set.value}`;
  if (res.statusCode >= 400) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body.slice(0, 200)}`);
  return res;
};
await call("POST", "/api/setup", { name: "Ada", email: "ada@example.org", password: "synthetic-password-1", locale: "en" });
const ws: string = (await call("GET", "/api/workspaces")).json().workspaces.find((w: { kind: string }) => w.kind === "personal").id;
const admin = db.$client.prepare("select id from users limit 1").get() as { id: string };

// An existing, unrelated workspace content: previous imports leave thousands of rows (and full-text entries) behind.
if (EXISTING > 0) {
  const parent = randomUUID();
  db.insert(pages).values({ id: parent, workspaceId: ws, parentId: null, kind: "database", title: "Existing data", createdBy: admin.id }).run();
  db.transaction(() => {
    for (let i = 0; i < EXISTING; i++) {
      db.insert(pages).values({
        id: randomUUID(), workspaceId: ws, parentId: parent, kind: "row", title: `Existing row ${i}`, position: i, createdBy: admin.id,
        props: { a: i, b: "synthetic existing value ".repeat(30), c: ["x", "y"], d: "2024-01-01" },
      }).run();
    }
  });
}

// --- Measurement -----------------------------------------------------------------------------
const histogram = monitorEventLoopDelay({ resolution: 10 });
histogram.enable();
const ticks: { at: number; lag: number }[] = [];
let last = Date.now();
const timer = setInterval(() => {
  const now = Date.now();
  ticks.push({ at: now, lag: now - last - 10 });
  last = now;
}, 10);

const started = Date.now();
await call("POST", "/api/import/notion", { workspaceId: ws, token: "secret_good_token" });
let status: { job: { status: string; error: string | null } };
for (;;) {
  status = (await call("GET", `/api/import/notion?workspaceId=${ws}`)).json();
  if (status.job.status !== "running") break;
  await new Promise((r) => setTimeout(r, 50));
}
const finished = Date.now();
clearInterval(timer);
histogram.disable();
process.stdout.write = realWrite;
fs.rmSync(dataDir, { recursive: true, force: true });

// --- Report ----------------------------------------------------------------------------------
// A stall is only observed when it ends, so attribute each one to the phases it overlaps.
const stalls = ticks.filter((t) => t.lag > 50).map((t) => ({ from: t.at - t.lag, to: t.at }));
const rows = phaseMarks.map((m, i) => {
  const end = phaseMarks[i + 1]?.at ?? finished;
  const overlap = stalls.map((s) => Math.max(0, Math.min(s.to, end) - Math.max(s.from, m.at)));
  return {
    phase: m.phase,
    "wall s": +((end - m.at) / 1000).toFixed(1),
    "blocked s": +(overlap.reduce((a, b) => a + b, 0) / 1000).toFixed(1),
    "blocked %": Math.round((100 * overlap.reduce((a, b) => a + b, 0)) / Math.max(1, end - m.at)),
    "longest stall s": +(Math.max(0, ...stalls.filter((s) => s.to > m.at && s.from < end).map((s) => s.to - s.from)) / 1000).toFixed(1),
  };
});
console.log(`import ${status.job.status}${status.job.error ? ` (${status.job.error})` : ""}; total ${((finished - started) / 1000).toFixed(1)} s; node ${process.version}; ${os.cpus()[0]?.model}`);
console.table(rows);
console.log(`event-loop delay (10 ms resolution): p50 ${(histogram.percentile(50) / 1e6).toFixed(1)} ms, p99 ${(histogram.percentile(99) / 1e6).toFixed(1)} ms, max ${(histogram.max / 1e6).toFixed(1)} ms`);
console.log(`existing rows: ${EXISTING}; request interval: ${INTERVAL} ms`);
await app.close();
await notion.close();
process.exit(status.job.status === "done" ? 0 : 1);
